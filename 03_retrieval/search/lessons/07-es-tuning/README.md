# 第 07 课 · ES 调优与运维：让集群长期健康地跑下去 🛠️

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- search 07`。先看输入和输出，再读原理与源码。


> 阶段二 · Elasticsearch ｜ 预计 35 分钟 ｜ `npm run lesson -- search 07`

## 你将学会

- 一份长得像样的 mapping，以及**字段爆炸**这个经典事故
- **零停机换 mapping**：别名 + reindex 的完整五步（课程会真跑一遍）
- 慢查询怎么定位（slowlog + profile），八种常见慢因
- 六条免费的查询提速手段
- 数据库 → ES 的五种同步方案对比
- 该盯的七个监控指标，和那个「静默变只读」的事故

## 一、mapping 设计清单

```jsonc
{
  "mappings": {
    "dynamic": "strict",                     // ① 出现没定义的字段直接报错
    "properties": {
      "title":   { "type": "text", "analyzer": "ik_max_word",
                   "fields": { "keyword": { "type": "keyword", "ignore_above": 256 } } },
      "price":   { "type": "scaled_float", "scaling_factor": 100 },  // ② 金额别用 float
      "views":   { "type": "integer", "index": false },              // ③ 只展示不检索
      "raw_log": { "type": "text", "index": false, "doc_values": false }
    }
  }
}
```

| 选项 | 什么时候用 | 省下什么 |
|---|---|---|
| **`"dynamic": "strict"`** | 永远 | 避免字段爆炸和类型被瞎猜 —— **最该开的一个** |
| `"index": false` | 只展示、不搜也不过滤 | 倒排索引的空间 |
| `"doc_values": false` | 不排序、不聚合 | 列存空间（能占总量 20%+） |
| `"ignore_above": 256` | 所有 keyword 字段 | 避免超长串撑爆词典 |
| `scaled_float` | 金额、评分 | 比 float 省一半，还没浮点误差 |
| 禁用 `_source` | ❌ 几乎永远不要 | 省了空间，但 reindex / 高亮 / update 全废 |
| `norms: false` | 不需要长度归一化的字段 | 每字段每文档 1 字节 |

> **字段爆炸（mapping explosion）** 是 ES 最常见的事故之一：
> 有人把 `{ 用户ID: 值 }` 这样的动态 map 直接写进去，几天后 mapping 里多了十万个字段，
> 集群状态几百 MB，master 直接卡死。
> **解法**：`dynamic: strict`，或者把动态 KV 改成 `nested` 的 `[{k, v}]` 数组。

## 二、零停机换 mapping（课程会真跑一遍）

mapping 改不了类型（第 04 课）。要改只能建新索引重灌：

```
① 现状：应用查别名 rock-07 → 实际指向 rock-07-v1
② 建新索引 rock-07-v2（改类型、换分析器、加字段……随你）
③ POST /_reindex 把数据灌过去（可以异步跑）
④ 原子切换别名 → 应用代码一个字没改
⑤ 观察一两天没问题，再删掉 v1
```

```jsonc
POST /_aliases
{ "actions": [
    { "remove": { "index": "rock-07-v1", "alias": "rock-07" } },
    { "add":    { "index": "rock-07-v2", "alias": "rock-07" } }
] }
```

> 🪨 **铁律：应用代码里永远只写别名，绝不写真实索引名。**
> 这是 ES 运维最重要的一条纪律 —— 没有它，任何一次 mapping 变更都得停服。

**reindex 期间的增量怎么办？** 两种做法：

- **双写**：切换前一段时间同时往 v1 和 v2 写
- **追平**：reindex 完成后用 `range: {updated: {gte: reindex开始时间}}` 再补一次

## 三、慢查询：先定位，再优化

```jsonc
// ① 打开慢查询日志
PUT /idx/_settings
{
  "index.search.slowlog.threshold.query.warn": "1s",
  "index.search.slowlog.threshold.fetch.warn": "500ms"
}
```

注意 **query 和 fetch 是分开记的** —— fetch 慢通常意味着 `_source` 太大或深分页。

```jsonc
// ② profile 看每一步花了多少纳秒
GET /idx/_search
{ "profile": true, "query": { ... } }
```

| 慢的原因 | 特征 | 解法 |
|---|---|---|
| 深分页 | `from` 很大，fetch 慢 | `search_after` |
| 前导通配 `*abc` | query 慢，CPU 打满 | edge_ngram / reverse 索引 |
| script 打分/排序 | 每条都执行脚本 | **预计算成字段**，或用 `function_score` 内置函数 |
| 聚合基数太大 | 内存暴涨 | 加 filter 缩小范围、用 `composite` 分批 |
| `_source` 太大 | fetch 慢、网络饱和 | `"_source": ["title","price"]` |
| 过滤放在 `must` | 缓存全失效 | 挪到 `filter` |
| 分片太多 | 每次查询打散到几百分片 | 合并索引 / 减少分片 |
| 单个 text 字段超大 | 打分和高亮都慢 | 拆字段、限制 `fragment_size` |

## 四、六条免费提速

| 手段 | 写法 | 效果 |
|---|---|---|
| 只取需要的字段 | `"_source": ["title","price"]` | fetch 传输量砍掉大半 |
| 不需要总数就关掉 | `"track_total_hits": false` | 凑够 size 条就能提前结束 |
| 提高缓存命中 | `?preference=用户ID` | 同一用户总打同一批分片 |
| 排序用 doc_values | 别对 `text` 排序 | 避免 fielddata |
| 能 filter 就别 must | 第 05 课 | 缓存复用 |
| 只要「有没有」 | `terminate_after` | 够数就停 |

> 反直觉的一条：`track_total_hits` 在 ES 7+ 默认是 **10000** —— 超过 1 万只告诉你「>10000」。
> 很多人以为是 bug，其实是性能优化。

## 五、数据库 → ES 怎么同步

| 方案 | 延迟 | 一致性 | 复杂度 | 什么时候用 |
|---|---|---|---|---|
| 应用双写 | 秒级 | ❌ 弱（可能一边成功一边失败） | 低 | 小项目 |
| **事务 + 本地消息表** | 秒级 | ✅ 最终一致，可靠 | 中 | **绝大多数业务的正解** |
| 定时增量扫描 | 分钟级 | ✅ 最终一致 | 低 | 有 `updated_at`、能接受延迟 |
| **CDC / binlog**（Canal、Debezium） | 秒级 | ✅ 最终一致，不侵入业务 | 高 | 数据量大、不想改业务代码 |
| Logstash / Flink | 秒~分钟 | 取决于实现 | 中高 | 已有数据管道 |

> ⭐ 无论哪种，都要认清一件事：**ES 是索引，不是数据源。**
> 真相永远在数据库里。ES 挂了、索引坏了、mapping 改错了 —— 你要能在几小时内全量重建。
> **能不能一键全量重建，是衡量一个 ES 落地方案是否成熟的第一标准。**
>
> 这条在第 13/14 课讨论「ES 转 RAG」时会再次出现 —— 它同样适用于向量库。

## 六、该盯的监控指标

| 指标 | 健康值 | 不健康意味着 |
|---|---|---|
| cluster health | green | yellow=副本没分配；**red=有主分片丢了，正在丢数据** |
| JVM heap | < 75% | 持续 > 85% 会频繁 Full GC，节点假死 |
| search latency p99 | 看业务 | 突然抬升 → 先查慢查询日志和 merge |
| indexing 拒绝数 | 0 | write 队列满 → 写入超过集群能力 |
| segment count / 分片 | < 50 | merge 跟不上，查询变慢 |
| **磁盘水位** | **< 85%** | 85% 停止分配分片，**95% 索引变只读** |
| cache 命中率 | 越高越好 | 低 → 看看是不是该用 filter |

> ⚠️ 「磁盘 95% 索引自动变只读」是新手最常见的线上事故 ——
> 而且它**不会报错，只会静静地拒绝写入**。等你发现时，可能已经丢了几小时的数据。

## 七、练习题 📝

1. 跑第 2 步时，在切换别名前后各查一次，确认应用侧完全无感知。然后想想：如果你现在的项目要改一个字段类型，需要停服多久？
2. 给你的索引加上 `dynamic: strict`，然后故意写一条带新字段的文档，看报什么错。
3. 如果有真 ES：对一个慢查询跑 `"profile": true`，找出耗时最大的那个 `breakdown` 项。
4. 检查一下：你的 ES 数据能一键全量重建吗？重建一次要多久？

## 八、下一课

ES 篇到此结束。接下来两课换个方向，回答一个很多团队问错的问题：

> **「我们真的需要 ES 吗？PostgreSQL 不行吗？」**

答案比你想的更常是「PG 就够了」。下一课我们用 `tsvector`、`GIN`、`pg_trgm` 把这件事说清楚。

```bash
npm run lesson -- search 08
```
