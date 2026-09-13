# 第 04 课 · Elasticsearch 心智模型：索引、分片、段、近实时 🟡

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- search 04`。先看输入和输出，再读原理与源码。


> 阶段二 · Elasticsearch ｜ 预计 35 分钟 ｜ `npm run lesson -- search 04`

## 你将学会

- 三个流传很广的**错误类比**，以及正确的说法
- `mapping` 和 `settings` 里，哪些能改、哪些改了要重建
- 亲手复现「写进去了但搜不到」—— **近实时**到底是什么
- 分片路由公式，以及**主分片数为什么不能改**
- 一个字段可能被存成四份（这解释了 ES 的磁盘占用）
- 写入链路五步，和批量导入提速的三件套

## 〇、不装 Docker 也能学

本轨道内置了一个 400 行的 [`MiniES` 模拟器](../../lib/mines.js)，DSL 和真 ES 完全一致。

想连真集群（推荐学完 04~06 后至少跑一次对照）：

```bash
docker compose -f 03_retrieval/search/docker-compose.yml up -d es
```

然后在仓库根目录 `.env` 里加一行 `ES_URL=http://localhost:9200`，**课程代码一个字都不用改**。

## 一、先纠正三个错误类比

| 你可能听过的 | 对不对 | 真相 |
|---|---|---|
| index ≈ 数据库的「库」 | 过时 | ES 6 之后一个 index 只有一种文档类型，它更像**一张表** |
| shard ≈ 分库分表的分片 | 一半对 | **每个分片是一个完整独立的 Lucene 索引**，能独立完成检索和打分 |
| ES ≈ 能全文检索的数据库 | 危险 | 没有事务、没有 join、默认最终一致 —— 当数据库用会出事 |

> 🪨 **最该记住的一句：每个分片是一个完整独立的 Lucene 索引。**
> 第 06 课你会看到，「独立」这两个字会带来一个非常隐蔽的打分问题。

## 二、mapping 是 schema，settings 是物理规划

```jsonc
PUT /rock-04
{
  "settings": { "number_of_shards": 3, "number_of_replicas": 1 },
  "mappings": {
    "properties": {
      "title":    { "type": "text"    },   // 要分词、要全文检索
      "type":     { "type": "keyword" },   // 不分词，用来精确过滤和聚合
      "price":    { "type": "integer" },
      "updated":  { "type": "date"    }
    }
  }
}
```

| 设置 | 能不能改 | 说明 |
|---|---|---|
| `number_of_shards` | ❌ **不能** | 路由公式依赖它，改了老数据全找不着 |
| `number_of_replicas` | ✅ 能 | 随时加减，用来抗读流量和容灾 |
| mapping 加字段 | ✅ 能 | 新字段随时加 |
| mapping 改类型 | ❌ **不能** | 只能 reindex —— 第 07 课讲怎么零停机做 |

## 三、近实时：写进去了，但搜不到

课程会当场复现：

```
已 bulk 写入 32 条（故意没有 refresh）
立刻搜「滤网」→ 0 条          ← 就是这个
执行 refresh ...
再搜一次     → 3 条
```

**文档写进去后，要等一次 `refresh` 生成新的段（segment），才会被搜到。**
ES 默认每 **1 秒** refresh 一次 —— 所以「1 秒延迟」不是网络慢，是设计如此。

> ⚠️ 写完立刻查、查不到 → 十有八九是没等 refresh，而不是写失败了。
> 生产上别用 `?refresh=true` 硬来（每次都强制生成一个新段，非常贵）。
> 要「写完立刻能读」，用 `GET /index/_doc/{id}`（走 translog，是实时的），而不是 `_search`。

## 四、分片路由

```
shard = hash(_id) % number_of_primary_shards      # 真 ES 用 murmur3
```

```
D01 → 分片 0    D02 → 分片 1    P07 → 分片 0    P08 → 分片 1
```

**改了分母，同一个 `_id` 算出来的分片号就变了**，老数据全都找不着家。
这就是主分片数不能改的全部原因。

## 五、一层层拆开

```
cluster 集群
   └─ index 索引 rock-04
        ├─ shard 0（主）  ← 一个完整的 Lucene 索引
        │     ├─ segment_1   每次 refresh 生成一个，只读、不可改
        │     ├─ segment_2
        │     └─ ...         段太多会拖慢查询 → 后台自动 merge
        ├─ shard 1（主）
        ├─ shard 2（主）
        └─ 各自的 replica 副本（在别的节点上）
```

**段是只读的**，所以「更新一条文档」在 Lucene 里其实是：

1. 把老的那条标记为 `deleted`
2. 写一条新的进新段
3. 等 merge 时才真正物理删除

> ⭐ 这就是为什么 **ES 里频繁更新的代价远高于频繁写入**。
> 如果你的业务是「每条文档每天更新几十次」，先想想是不是选错了工具。

## 六、同一个字段可能被存了四份

| 存储结构 | 存什么 | 干什么用 | 谁需要 |
|---|---|---|---|
| 倒排索引 | 词 → 文档列表 | 全文检索 | `text` |
| doc_values | 文档 → 字段值（列式） | **排序、聚合、脚本** | `keyword`/数值/date |
| BKD 树 | 数值的多维索引 | 范围查询 | 数值/date/geo |
| `_source` | 原始 JSON | 返回结果、reindex | 所有字段（可关但别关） |
| fielddata | 内存里的正排 | text 字段做聚合 | ❌ 默认关闭，打开容易 OOM |

这解释了 ES 的两个「怪现象」：

- 磁盘占用经常是原始数据的 **1.5~3 倍** —— 因为存了好几份
- **`text` 字段不能直接排序/聚合** —— 要么加一个 `keyword` 子字段，要么打开 fielddata（别）

## 七、写入链路

```
① 请求到协调节点          任意节点都能当协调节点
       ↓ 按 _id 路由
② 主分片写入
     ├─ 写内存缓冲区                  此时还搜不到
     └─ 写 translog 事务日志          崩了能重放 —— 持久性的保证
       ↓ 同步给副本，都成功才返回 200
③ refresh（默认 1 秒）    内存缓冲 → 新 segment（在文件系统缓存里）
       ↓                             ✓ 到这一步才能被搜到
④ flush（30 分钟 / translog 满）  段真正落盘 + 清空 translog
       ↓
⑤ merge（后台持续）      小段合并成大段，物理删除标删的文档
```

**批量导入提速三件套：**

| 参数 | 导入时设成 | 效果 |
|---|---|---|
| `refresh_interval` | `-1` | 不生成段，写入吞吐大涨 |
| `number_of_replicas` | `0` | 不用同步副本，导完再加回来 |
| `translog.durability` | `async` | 写入快，代价是崩溃可能丢几秒 |

> 面试高频题：「ES 为什么是近实时的？」
> 答案在第 ③ 步 —— **段是 refresh 时才生成的，而 refresh 默认 1 秒一次。**

## 八、练习题 📝

1. 把 `settings.number_of_shards` 改成 1 和 6，重跑，观察第 4 步的文档分布。
2. 在第 3 步的 `bulk` 和 `search` 之间不调用 `refresh`，改成等 1 秒 —— MiniES 会怎样？真 ES 会怎样？（想想两者的差别，这正是模拟器的边界）
3. 如果你有真 ES：跑 `GET /rock-04/_stats` 看看 `segments.count`，然后多灌几次数据再看。
4. 思考：你手上的索引，`number_of_shards` 是多少？当初是怎么定的？

## 九、下一课

心智模型有了，接下来是**你每天都要写的东西**：Query DSL。

下一课会当场复现 ES 最经典的那个坑 —— **明明有数据，`term` 查询就是查不到**，
以及 `query` 和 `filter` 那个能让你的 QPS 翻几倍的区别。

```bash
npm run lesson -- search 05
```
