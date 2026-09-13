# 第 05 课 · Query DSL 与 mapping 的坑 🔧

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- search 05`。先看输入和输出，再读原理与源码。


> 阶段二 · Elasticsearch ｜ 预计 40 分钟 ｜ `npm run lesson -- search 05`

## 你将学会

- 当场复现 **ES 第一大坑**：`term` 查 `text` 字段，永远 0 条
- `bool` 四个子句的语义差异，以及那个**零风险、见效最快**的性能优化
- 十种常用查询类型速查
- 一个真实商品搜索请求长什么样（检索 + 过滤 + 排除 + 加分 + 聚合 + 高亮，一次搞定）
- 中文分析器怎么配，以及 `_analyze` 这个调试神器
- 一张**十坑对照表**，拿去检查你手上的项目

## 一、ES 第一大坑

```jsonc
{ "query": { "term":  { "category": "扫地机器人" } } }   // category 是 keyword → 4 条 ✓
{ "query": { "term":  { "body":     "扫地机器人" } } }   // body 是 text     → 0 条 ✗
{ "query": { "match": { "body":     "扫地机器人" } } }   // body 是 text     → 5 条 ✓
```

**原因：`term` 不走分析器。** 它拿你给的字符串原样去词典里找。
而 `body` 是 `text` 字段，索引时被切成了 `扫地 / 地机 / 机器 / 器人`……
词典里压根没有「扫地机器人」这个 key。

### 记住这张对照表

| 你想做什么 | 字段该是 | 查询该用 |
|---|---|---|
| 全文检索（分词匹配） | `text` | `match` / `match_phrase` / `multi_match` |
| 精确匹配（状态、类目、ID） | `keyword` | `term` / `terms` |
| 排序 / 聚合 / 去重 | `keyword` 或数值 | `sort` / `aggs` |
| 两样都要 | **multi-field**：`title` + `title.keyword` | 各用各的 |

最后一行就是 ES 默认给字符串字段生成 `xxx` 和 `xxx.keyword` 两份的原因。

## 二、bool 的四个子句

| 子句 | 必须命中 | 参与打分 | 能缓存 | 什么时候用 |
|---|---|---|---|---|
| `must` | 是 | ✅ | ❌ | 用户的搜索词 |
| `filter` | 是 | ❌ | ✅ | **状态、类目、价格区间、权限 —— 一切「非黑即白」的条件** |
| `should` | 不一定 | ✅ | ❌ | 加分项（命中了更好） |
| `must_not` | 不能命中 | ❌ | ✅ | 排除（下架、已删除） |

课程会实测同一个条件放两处的差别：

```
must   下的 term → 第一名得分 8.590
filter 下的 term → 第一名得分 7.590     结果集完全一样，但分数更干净
```

> ⭐ **性能上这条更重要：`filter` 的结果会被 ES 缓存成 bitset 复用。**
> 「type=product」这种条件每秒可能被查几千次。
> 把它从 `must` 挪到 `filter`，往往是一次**零风险、见效最快**的优化。

`should` 还有一条容易忘的规则：**当 bool 里没有 `must` 也没有 `filter` 时，`should` 至少要命中一条**
（`minimum_should_match` 默认 1）；一旦有了 `must`/`filter`，`should` 就退化成纯加分项，命不命中都行。

## 三、十种常用查询

| 查询 | 用途 |
|---|---|
| `match` | 分词后 OR 匹配，最常用 |
| `match` + `operator: and` | 所有词都要有 |
| `match_phrase` | 必须相邻（第 01 课那个 slop） |
| `multi_match` | 多字段 + 加权 `["title^3", "body"]` |
| `term` / `terms` | 精确匹配 / `IN (...)` |
| `range` | 区间，走 BKD 树 |
| `exists` | 字段存在（不是 null） |
| `prefix` | 前缀 —— **慢**，生产用 edge_ngram 代替 |
| `fuzzy` | 编辑距离容错 |

## 四、一个真实的商品搜索请求

```jsonc
{
  "query": { "bool": {
    "must":     [ { "multi_match": { "query": "扫地机器人", "fields": ["title^3", "body"] } } ],
    "filter":   [ { "term":  { "type": "product" } },
                  { "range": { "price": { "lte": 2500 } } },
                  { "range": { "stock": { "gt": 0 } } } ],
    "must_not": [ { "term":  { "brand": "极风" } } ],
    "should":   [ { "term":  { "brand": "石头电器" } } ]
  } },
  "aggs": {
    "按类目":   { "terms": { "field": "category", "size": 5 } },
    "价格分布": { "range": { "field": "price",
                            "ranges": [ {"to":1500}, {"from":1500,"to":3000}, {"from":3000} ] } },
    "价格统计": { "stats": { "field": "price" } }
  },
  "sort": [ { "_score": { "order": "desc" } } ],
  "size": 5,
  "highlight": { "fields": { "body": {} } }
}
```

翻译成人话：**搜「扫地机器人」**，限定商品、2500 以内、有货，排除极风品牌，石头电器加分。

一次请求同时拿到：结果列表 + 高亮片段 + 左侧筛选面板的三组聚合。

> 这是 ES 相比「数据库 + 搜索引擎」双写方案最大的优势之一：**检索和聚合是同一次扫描算出来的。**

## 五、中文分析器怎么配

```jsonc
PUT /my-index
{
  "settings": { "analysis": {
    "analyzer": { "my_cn": { "tokenizer": "ik_max_word", "filter": ["lowercase", "my_syn"] } },
    "filter":   { "my_syn": { "type": "synonym_graph",
                              "synonyms": ["滤芯, 滤网", "wifi, 路由器, 无线"] } }
  } },
  "mappings": { "properties": {
    "title": {
      "type": "text",
      "analyzer": "my_cn",              // 建索引时用
      "search_analyzer": "my_cn",       // 查询时用（可以不同！）
      "fields": { "keyword": { "type": "keyword", "ignore_above": 256 } }
    }
  } }
}
```

三个必须知道的点：

1. **`analyzer` 和 `search_analyzer` 可以不同**，这不是 bug 是常规操作。
   典型配法：索引侧 `ik_max_word`（切得细，召回高），查询侧 `ik_smart`（切得粗，精度高）。
2. **`synonym_graph` 放查询侧最灵活** —— 改词表不用重建索引。放索引侧则每次改都要 reindex 全量。
3. 用 `_analyze` 随时验证切成了什么：

```jsonc
GET /my-index/_analyze
{ "analyzer": "my_cn", "text": "RK-810 的滤网多久换一次" }
```

> 🪨 **「为什么搜不到」的排查第一步，永远是先跑一遍 `_analyze`**，
> 看看索引侧和查询侧到底切出了什么。第 01 课那个 bug，用它 30 秒就能定位。

## 六、十坑对照表

| 坑 | 症状 | 解法 |
|---|---|---|
| `term` 查 `text` | 0 条结果 | 用 `match`，或查 `xxx.keyword` |
| 没建 mapping 就灌数据 | 字段类型被瞎猜 | **永远显式建 mapping，关掉 dynamic** |
| 过滤条件放 `must` | 分数被污染、缓存失效 | 挪到 `filter` |
| 用 `text` 排序/聚合 | 报错或 OOM | 加 `.keyword` 子字段 |
| `prefix`/`wildcard` 前导通配 | 慢到超时 | edge_ngram 或 reverse 索引 |
| `from + size` 深分页 | 10000 条之后报错 | `search_after`（第 06 课） |
| `copy_to` + 加权同时用 | 重复计分，排序变差 | 第 02 课那个坑 |
| 索引侧配同义词 | 改词表要重建全量 | 挪到 `search_analyzer` |
| 把 ES 当唯一数据源 | 丢数据没法恢复 | **ES 只做索引，真相在数据库里** |
| 忘了 `ignore_above` | 超长字符串撑爆 keyword | `keyword` 加 `ignore_above: 256` |

## 七、练习题 📝

1. 把第 4 步的 `filter` 里的 `stock > 0` 去掉，看看多出来哪条（提示：RK-Mini 库存是 0）。
2. 把 `should` 的品牌换成「极风」，同时删掉 `must_not`，观察排序变化 —— 你能解释吗？
3. 给第 3 步的速查表加一个 `wildcard` 查询，试试 `*机器人` 和 `机器人*`，想想为什么前者危险。
4. 拿第 6 步的表，逐条检查你手上的 ES 项目。**大概率能中两条以上。**

## 八、下一课

到这里你已经能写出像样的查询了。但有一件事一直没提：

**你的查询其实是发给了 3 个分片，每个分片各算各的，然后有个协调节点把结果拼起来。**

这个「拼」的过程里藏着三个会让你线上翻车的问题：分数不一致、深分页爆炸、聚合数字不准。

```bash
npm run lesson -- search 06
```
