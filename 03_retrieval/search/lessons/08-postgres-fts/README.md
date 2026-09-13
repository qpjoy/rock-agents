# 第 08 课 · PostgreSQL 全文检索：很多团队其实不需要 ES 🐘

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- search 08`。先看输入和输出，再读原理与源码。


> 阶段三 · PostgreSQL ｜ 预计 40 分钟 ｜ `npm run lesson -- search 08`

## 你将学会

- `tsvector` / `tsquery` / `GIN`：PG 的全文检索是怎么工作的
- **中文项目 90% 的坑**：PG 内置词典根本不切中文，以及三条出路
- `pg_trgm`：拼写容错、相似度、以及**让 `ILIKE '%x%'` 走索引**
- 一条 SQL 搞定「搜索 + 过滤 + 排序 + 分页」，强一致、可事务
- 实测：PG 全文检索的分数**和第 03 课的 BM25 基线在同一水平线上**
- 一张选型表：什么时候 PG 够用，什么时候该上 ES

## 〇、没装 PG 也能学

课程会**完整打印每一条 SQL**，执行分两种：

- 配了 `PG_URL` 且本机有 `psql` → 真的打到 PostgreSQL 上
- 否则 → 跑一段行为等价的 JS，并明确标注「JS 等价模拟」

```bash
docker compose -f 03_retrieval/search/docker-compose.yml up -d db
# 然后在根目录 .env 里加：PG_URL=postgres://rock:rock@localhost:5432/rock
```

## 一、你真的需要 ES 吗

很多团队的搜索需求其实是：几万到几百万条、按关键词搜标题正文、能按价格状态过滤排序、
要点模糊容错、**数据本来就在 PostgreSQL 里**。

这些 PG 全都能做。而引入 ES 意味着额外承担：

1. 一套要运维的集群（第 07 课那七个监控指标）
2. 一条会出问题的同步链路（双写不一致、binlog 延迟、重建索引）
3. 两份数据的一致性心智负担 —— 「为什么列表页有这条、搜索搜不到？」

> 本课的目标不是让你放弃 ES，而是**让你在选型会上能说清楚这笔账**。

## 二、PG 的三条检索路线

| 路线 | 扩展 | 解决什么 | 索引 |
|---|---|---|---|
| **全文检索 `tsvector`** | 内置 | 分词后的关键词检索 + 相关性排序 | GIN |
| **模糊匹配 `pg_trgm`** | `CREATE EXTENSION` | 拼写容错、ILIKE 加速 | GIN / GiST |
| **向量检索 `pgvector`** | `CREATE EXTENSION` | 语义相似（第 09 课） | HNSW / IVFFlat |

三条路线能在**同一张表、同一条 SQL** 里组合 —— 这是 PG 相比 ES 最舒服的地方。

## 三、全文检索

```sql
CREATE TABLE docs (
  id    text PRIMARY KEY,
  title text NOT NULL,
  body  text NOT NULL,
  tsv   tsvector GENERATED ALWAYS AS (
          setweight(to_tsvector('simple', title), 'A') ||
          setweight(to_tsvector('simple', body),  'B')
        ) STORED
);
CREATE INDEX docs_tsv_idx ON docs USING GIN (tsv);
```

| 关键点 | 说明 |
|---|---|
| `GENERATED ALWAYS AS … STORED` | 生成列，插入/更新时 PG 自动重算。**不用写触发器，不会忘记更新** |
| `setweight(…, 'A')` | PG 的字段加权只有四档 **A > B > C > D**（权重 1 / 0.4 / 0.2 / 0.1）。这就是第 02 课的 `title^3` |
| `USING GIN` | GIN 就是倒排索引 |

```sql
SELECT id, title, ts_rank(tsv, q) AS rank
FROM   docs, to_tsquery('simple', '滤网 & 更换') q
WHERE  tsv @@ q                      -- @@ 就是「匹配」
ORDER  BY rank DESC LIMIT 5;
```

### tsquery 语法速查

| 写法 | 含义 |
|---|---|
| `滤网 & 更换` | AND |
| `滤网 \| 滤芯` | OR |
| `滤网 & !耗材` | NOT |
| `滤网 <-> 更换` | 短语（必须相邻） |
| `滤网 <3> 更换` | 距离 3 以内（≈ ES 的 slop） |
| `plainto_tsquery` | 用户输入全部按 AND 连 |
| **`websearch_to_tsquery`** | **支持 `"引号短语"` 和 `-排除`，最接近搜索框直觉** |

> 面向用户的搜索框请用 `websearch_to_tsquery` —— 它不会因为用户输入一个引号就报语法错误。

## 四、⚠️ 中文的头号坑

```sql
SELECT to_tsvector('simple', '滤网多久换一次');
-- → '滤网多久换一次':1          ← 整句变成了一个词位！

SELECT to_tsvector('simple', '滤网多久换一次') @@ to_tsquery('simple', '滤网');
-- → false                      ← 所以什么都搜不到
```

PG 自带词典分词靠的是**空格和标点**。中文没有空格，于是整句变成一个词位。

| 方案 | 优点 | 缺点 |
|---|---|---|
| `zhparser`（SCWS） | 真分词，效果好 | 要在服务器装 C 扩展，云数据库不一定支持 |
| `pg_jieba` | 真分词，词库好维护 | 同上 |
| **应用层分词** | **零扩展、云 RDS 也能用、分词器随便换** | 多一列，多一步 |
| 自己造二元组 | 同上，且是第 01 课那套 | 索引变大 |

> ⭐ **「应用层分词」这条路被严重低估了。**
> 在 Node / Python 里用现成分词库切好词，拼成 `"滤网 多久 更换 一次"` 存进一个 text 列，
> 再 `to_tsvector('simple', ...)` —— PG 按空格切，正好切成你想要的词。
>
> 分词器随时能换（不用改数据库），云 RDS 也能用，而且和第 01 课学的东西完全对得上。

## 五、pg_trgm

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX docs_title_trgm ON docs USING GIN (title gin_trgm_ops);

SELECT title, similarity(title, 'RK810 滤网') AS sim
FROM   docs
WHERE  title % 'RK810 滤网'          -- % 是「相似」操作符，阈值默认 0.3
ORDER  BY sim DESC LIMIT 5;
```

三元组切法：`"rk-810"` → `"  r"` `" rk"` `"rk-"` `"k-8"` `"-81"` `"810"` `"10 "`

| a | b | similarity |
|---|---|---|
| `rk810` | `rk-810` | 0.444 ✅ 拼写差异照样匹配 |
| `滤网` | `滤芯` | 0.200 ⚠️ 中文效果一般 |
| `扫地机` | `扫地机器人` | 0.429 |

> **pg_trgm 最被低估的用途：让 `ILIKE '%关键词%'` 走索引。**
> 建了 `gin_trgm_ops` 之后，PG 的计划器会自动用它加速 `ILIKE`。
> 对「只有几十万行、就想模糊搜一下」的场景，这一行 `CREATE INDEX` 常常就够了 ——
> 第 00 课那个「别急着上 ES」的结论在这里落地。
>
> ⚠️ 中文注意：三元组对中文效果比英文差（中文信息密度高，3 个字已经是一个词组）。
> 中文更适合把 pg_trgm 用在**型号、编号、人名**这类短串上做容错。

## 六、一条 SQL 搞定一切

```sql
SELECT d.id, d.title, d.price,
       ts_rank(d.tsv, q) * 2 + similarity(d.title, :kw) AS score
FROM   docs d, websearch_to_tsquery('simple', :kw) q
WHERE  (d.tsv @@ q OR d.title % :kw)      -- 全文 或 模糊
  AND  d.category = '扫地机器人'           -- 结构化过滤，走 B-tree
  AND  d.price <= 2500
ORDER  BY score DESC LIMIT 10 OFFSET 0;
```

同样的需求在「ES + 数据库双写」方案里要做的事：

1. 在 ES 里查一遍拿 id 列表
2. 回数据库按 id 查详情（价格库存以数据库为准）
3. 处理「ES 有但数据库已删」的不一致
4. 维护同步链路

**PG 方案：一条 SQL，一次往返，强一致，还能放进事务里。**

## 七、实测成绩

| 方案（@5） | Recall | Precision | MRR | nDCG |
|---|---|---|---|---|
| tsvector（应用层分词） | 66.7% | **37.9%** | 68.2% | 63.6% |
| pg_trgm 相似度 | 53.0% | 20.0% | **72.3%** | 54.0% |
| 两者 RRF 融合 | **72.7%** | 29.1% | 71.8% | **64.5%** |

对照第 03 课的 BM25 基线：Recall 66.7%、nDCG 64.3% —— **几乎一模一样**。

> ⭐ 因为它们做的是同一件事：分词 + 倒排 + 相关性打分。
> **PG 不是「弱化版 ES」，它就是一个全文检索引擎。**
> 差别在工程能力（分布式、聚合、生态），不在检索原理。

## 八、选型表

| 信号 | 选 PG | 选 ES |
|---|---|---|
| 数据量 | < 1000 万行 | 上亿，要横向扩 |
| 写入量 | 普通 OLTP | 每秒几万条日志 |
| 查询 QPS | < 几百 | 几千以上，需要副本扛读 |
| 聚合需求 | 简单 group by | 复杂多维分面 |
| 数据来源 | **本来就在 PG 里** | 多源汇聚 |
| 一致性 | **要强一致 / 要事务** | 能接受最终一致 |
| 中文分词 | 要装扩展或应用层分词 | IK 插件成熟 |
| 团队 | **没有专职运维** | 有 SRE / DBA |

> 🪨 **先用 PG 做到「不行」为止，再换 ES。**
> 「不行」是可以量出来的 —— 慢查询日志、p99 延迟、CPU 水位。
> 凭「以后数据会很大」就上 ES，是最常见的过度设计。
>
> 而且这两者不是二选一 —— 第 13 课会讲第三种可能：**PG 存真相，ES 做检索，向量库做语义。**

## 九、练习题 📝

1. 起一个真 PG（`docker compose up -d db`），把课程里的 SQL 全跑一遍，尤其是第 4 步那两条 —— 亲眼看看中文变成一个词位。
2. 用应用层分词的思路：给 `docs` 加一列 `body_tokens`，用 `lib/text.js` 的 `analyze()` 切好词写进去，再建 GIN 索引，对比效果。
3. 对一个几十万行的表建 `gin_trgm_ops` 索引，用 `EXPLAIN ANALYZE` 对比建索引前后的 `ILIKE '%xxx%'` 耗时。
4. 拿第 8 步那张表，给你手上的项目打个分。结论是什么？

## 十、下一课

PG 还有最后一张牌 —— **`pgvector`**。

它让「一个数据库同时装下结构化字段、全文索引和向量」成为可能，
也是很多团队做 RAG 时最省事的起点。下一课还会讲一个所有向量库都躲不掉的难题：**过滤和向量检索怎么配合**。

```bash
npm run lesson -- search 09
```
