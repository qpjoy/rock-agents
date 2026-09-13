# 第 09 课 · pgvector：把向量装进你已经在用的数据库 🧬

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- search 09`。先看输入和输出，再读原理与源码。


> 阶段三 · PostgreSQL ｜ 预计 35 分钟 ｜ `npm run lesson -- search 09`

## 你将学会

- 三种距离操作符怎么选，以及两个**不报错但全错**的新手坑
- HNSW vs IVFFlat 对照表，以及那个真正该调的旋钮
- **所有向量库都躲不掉的难题**：过滤 + 向量（课程会当场演示「返回空页面」的事故）
- 20 行 SQL 写出一个完整的混合检索引擎
- 向量存储的真实成本，和三条省钱路子
- pgvector vs 专用向量库的选型表

## 一、向量就是一个普通的列

```sql
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE docs ADD COLUMN embedding vector(1024);   -- 维度必须和嵌入模型一致

SELECT id, title, 1 - (embedding <=> :qv) AS similarity
FROM   docs
ORDER  BY embedding <=> :qv      -- 注意：ORDER BY 距离，不是相似度
LIMIT  5;
```

| 操作符 | 算的是 | 什么时候用 |
|---|---|---|
| `<->` | L2 欧氏距离 | 模型输出没归一化时 |
| **`<=>`** | 余弦距离 = 1 − 余弦相似度 | **绝大多数文本嵌入模型** |
| `<#>` | 负内积 | 向量已归一化时最快（和余弦等价） |

> ⚠️ 两个新手必踩的坑：
> 1. **`ORDER BY` 的是「距离」，越小越近** —— 写成 `DESC` 就全反了，**而且不报错**，
>    你只会觉得「这个模型效果好差」。
> 2. **`vector(1024)` 的维度写死在类型里** —— 换嵌入模型 = 改表结构 = 重新灌全量向量。
>    所以模型选型要一次到位，或者一开始就为「重灌」设计好流程（第 13 课会讲怎么设计）。

## 二、HNSW 还是 IVFFlat

```sql
-- 默认选它
CREATE INDEX ON docs USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- 省内存，但要先有数据（要聚类）
CREATE INDEX ON docs USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);       -- 经验值：行数/1000，超百万用 sqrt(行数)

SET hnsw.ef_search = 100;   -- 默认 40，调大 → 召回高、更慢   ← 真正该调的旋钮
SET ivfflat.probes = 10;    -- 默认 1
```

| | HNSW | IVFFlat |
|---|---|---|
| 建索引速度 | 慢 | 快 |
| 内存占用 | 大 | 小 |
| 查询速度 | 快 | 中 |
| 召回率 | 高 | 中（很依赖 probes） |
| 空表能否建索引 | ✅ | ❌ 要先有数据 |
| 数据频繁增删 | 稳定 | 要定期 REINDEX 重新聚类 |
| 选谁 | **默认选它** | 内存紧张 / 数据量特别大 |

> **向量索引是「近似」的（ANN），它会漏。** `ef_search` / `probes` 就是
> 「愿意花多少时间换多少召回」这个旋钮 —— 第 10 课会亲手把这条曲线量出来。

## 三、⚠️ 过滤 + 向量：所有向量库的老大难

需求：**在 2000 元以内、有货的扫地机器人里，找和「安静的扫地机」最像的 3 个。**

课程实测：

```
① post-filter（先向量 top-3，再过滤）
   1. 0.415 ✗ 会被扔掉  噪音与清扫模式
   2. 0.386 ✗ 会被扔掉  RK-Mini 小户型扫地机器人      ← 库存是 0
   3. 0.285 ✗ 会被扔掉  A-1 空气净化器
   最终只剩 0 条 —— 用户看到一个空页面，而库里明明是有货的

② pre-filter（先过滤，再在子集里找最近的）
   1. 0.134  极风 X9 扫地机器人  ¥1899                ← 正确答案
```

| 做法 | 病在哪 |
|---|---|
| **post-filter** | 过滤越严格剩得越少，甚至一条不剩。而且你**没法预知 K 该取多大** |
| **pre-filter** | 子集上用不了 HNSW 索引（索引是给全表建的），退化成暴力扫描 |

**现代做法：迭代扫描（iterative scan）** —— 边遍历 HNSW 图边应用过滤条件，凑够 k 条为止。
pgvector 0.8+、Milvus、Qdrant、ES 8.x 都支持。

```sql
SET hnsw.iterative_scan = relaxed_order;   -- pgvector 0.8+
SET hnsw.max_scan_tuples = 20000;          -- 兜底，防止过滤太严时无限扫

SELECT id, title, price, embedding <=> :qv AS distance
FROM   docs
WHERE  type = 'product' AND price <= 2000 AND stock > 0
ORDER  BY embedding <=> :qv
LIMIT  3;
```

> 🪨 **选型时一定要问的一个问题：这个向量库对「带过滤的向量检索」是怎么做的？**
> 很多测评只测纯向量召回，而真实业务里**几乎每个查询都带过滤**（租户、权限、状态、时间）。

## 四、20 行 SQL = 一个混合检索引擎

```sql
WITH kw AS (                                   -- 第一路：全文检索
  SELECT id, ROW_NUMBER() OVER (ORDER BY ts_rank(tsv, q) DESC) AS rank
  FROM   docs, websearch_to_tsquery('simple', :kw) q
  WHERE  tsv @@ q LIMIT 50
),
vec AS (                                       -- 第二路：向量检索
  SELECT id, ROW_NUMBER() OVER (ORDER BY embedding <=> :qv) AS rank
  FROM   docs ORDER BY embedding <=> :qv LIMIT 50
)
SELECT  d.id, d.title,
        COALESCE(1.0 / (60 + kw.rank),  0) +   -- RRF：只看排名，不看分数
        COALESCE(1.0 / (60 + vec.rank), 0) AS score
FROM    docs d
LEFT JOIN kw ON kw.id = d.id
LEFT JOIN vec ON vec.id = d.id
WHERE   kw.id IS NOT NULL OR vec.id IS NOT NULL
ORDER   BY score DESC LIMIT 10;
```

相比「ES + 向量库」方案的三个优势：

1. **一次数据库往返**，没有跨服务调用
2. **过滤条件写一遍，两路都生效**（租户、权限、上下架）
3. **在一个事务里** —— 数据写进去的那一刻，两路检索都能看到它

## 五、成本：向量到底占多少空间

| 方案 | 维度 | 每条 | 100 万条 | 1 亿条 |
|---|---|---|---|---|
| OpenAI text-embedding-3-small | 1536 | 6.0 KB | 5.7 GB | 572 GB |
| BAAI/bge-m3 | 1024 | 4.0 KB | 3.8 GB | 381 GB |
| bge-m3 + **halfvec** | 1024 | 2.0 KB | 1.9 GB | 191 GB |
| bge-m3 + **二值量化** | 1024 | 0.125 KB | 0.1 GB | 12 GB |

**这还只是原始向量** —— HNSW 索引本身还要再占 1~2 倍。

> ⚠️ 所以「先把全部历史数据都向量化」这个决定，**成本比大多数人预期的高一个量级**。
> 第 13 课讨论 ES 项目转 RAG 时，这会是一个关键的成本项。

三条省钱路子：

1. **降维** —— 很多模型支持 Matryoshka 截断（1536 → 512），效果掉一点点，空间省三分之二
2. **halfvec** —— pgvector 0.7+ 支持半精度，**空间减半、召回几乎不掉**（性价比最高）
3. **二值量化** —— bit 类型 + 汉明距离先粗排 100 条，再用原始向量精排

## 六、pgvector vs 专用向量库

| | pgvector | Milvus / Qdrant / Weaviate |
|---|---|---|
| 数据规模 | 千万级以内很舒服 | 十亿级 |
| 和业务数据 join | ✅ 原生 SQL join | ❌ 应用层拼 |
| 事务一致性 | ✅ **强一致，写完就能查** | ❌ 最终一致 |
| 过滤 + 向量 | 0.8+ 迭代扫描 | ✅ 原生设计，通常更成熟 |
| 多副本 / 分片 | 靠 PG 自己的方案 | ✅ 内置 |
| 运维成本 | ✅ **零 —— 你本来就有 PG** | ❌ 多一套系统 |
| 生态功能 | 基础 | 多向量、稀疏向量、GPU 加速… |
| **适合谁** | **绝大多数业务的起点** | 向量是核心业务、规模上亿 |

> ⭐ 和第 08 课同一条建议：**先用 pgvector 做到「不行」为止。**
> 等你真的撞到瓶颈，那时你对自己的检索需求也理解得更清楚了，选专用库才选得准。

## 七、练习题 📝

1. 把第 3 步的过滤条件改成 `price <= 4000`（很宽松），观察 post-filter 还会不会返回空。**过滤越松越安全**这个规律你能解释吗？
2. 把 `K` 从 3 改成 10、20，找出「要取多大 K 才够」—— 然后想想：线上你怎么提前知道这个数？
3. 起一个真 PG，把第 4 步那条混合检索 SQL 跑通（需要先灌向量）。
4. 按第 5 步的表算一下：你的项目要向量化多少条数据？总共多少 GB？这笔钱花得值吗？

## 八、下一课

我们已经用了三课的向量检索，但一直没打开看：

**「把文字变成数字数组」到底是怎么回事？ANN 索引凭什么能又快又准？它到底会漏多少？**

下一课手写一个迷你 HNSW，把召回率-延迟这条曲线亲手量出来。

```bash
npm run lesson -- search 10
```
