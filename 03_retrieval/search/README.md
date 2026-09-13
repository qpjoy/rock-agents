# 🔎 搜索修炼手册 —— 从 LIKE 到 RAG

> Rock Agents 第四条轨道。**16 课 · 零 npm 依赖 · 不装 Docker 也能全跑通 · 每一行代码都真跑过。**
>
> 前三条轨道教你造 Agent（[LangChain 篇](../../README.md) / [Claude Agent SDK 篇](../../02_agents/claude-agent-sdk/README.md)）
> 和造能力（[MCP 篇](../../04_mcp/README.md)），这一条教你**造 Agent 的眼睛** ——
> 检索。Agent 再聪明，看不到正确的资料也只能编。

<p>
  <img alt="lessons" src="https://img.shields.io/badge/%E8%AF%BE%E7%A8%8B-16%20%E8%AF%BE-f59e0b">
  <img alt="deps" src="https://img.shields.io/badge/npm%20%E4%BE%9D%E8%B5%96-0%20%E4%B8%AA-22c55e">
  <img alt="stack" src="https://img.shields.io/badge/Elasticsearch%20%C2%B7%20PostgreSQL%20%C2%B7%20pgvector-38bdf8">
  <img alt="license" src="https://img.shields.io/badge/License-MIT-fbbf24">
</p>

## ✨ 这套教程有什么不一样

- **零依赖，零环境**：整条轨道 `npm install` 都不用跑。ES 是 REST 服务（用 `fetch`），PG 走 `psql`，模型走 `fetch`。
- **不装 Docker 也能学 ES**：内置一个 [400 行的 `MiniES` 模拟器](lib/mines.js)，
  实现了分片、近实时、Query DSL、聚合、kNN……**DSL 和真 ES 完全一致**。
  配上 `ES_URL` 之后，**同一段课程代码原封不动打到真集群上**。
- **原理优先**：倒排索引、BM25、HNSW、RRF、评测指标全是手写的，`lib/` 里每个文件都能读完。
- **一份语料贯穿 16 课**：每课换的是**技术**不是数据，所以你能直接横向比出谁强谁弱。
- **数字说话**：几乎每一课都跑一遍评测集，`Recall / Precision / MRR / nDCG` 直接打在终端上。
- **翻车现场全部保留**：查询改写把效果改坏了、标题加权是负收益、RRF 输给单路、启发式重排倒退 8 个点……
  **这些是真跑出来的，我没有为了「好看」去改数据。**

> 💡 **给正在用 Elasticsearch 的团队**：如果你只想解决「我们这个 ES 项目要不要转 RAG、能不能共存」，
> 可以直接跳到 [**第 13 课**](lessons/13-es-to-rag/README.md)（三种共存架构 + 迁移七步）
> 和 [**第 14 课**](lessons/14-production-arch/README.md)（生产架构、降级、成本）。
> 但强烈建议至少先跑一遍 [第 03 课](lessons/03-evaluation/README.md) —— 没有评测，后面所有决策都是猜的。

## 🚀 一分钟跑起来

```bash
cd 03_retrieval/search
npm run check       # 环境体检（会告诉你哪些课能跑真环境）
npm run lesson 00   # 开始
```

**什么都不用配就能跑完 16 课。** 想要更真实的体验，可选配置写在仓库根目录的 `.env` 里
（和其他三条轨道共用一份）：

| 配置 | 影响哪些课 | 不配会怎样 |
|---|---|---|
| `BASE_URL` / `API_KEY` / `MODEL_NAME` | 11 / 12 / 15 | LLM 环节自动跳过，其余照常 |
| `EMBEDDINGS_*` | 09~13 | 降级为本地玩具嵌入器（**强烈建议配，见下**） |
| `ES_URL` | 04~07 / 13 | 用内置 MiniES 模拟器 |
| `PG_URL` | 08 / 09 | 打印 SQL + JS 等价模拟 |

```bash
# 想跑真环境（可选）
docker compose up -d es db
# 然后在根目录 .env 里加：
#   ES_URL=http://localhost:9200
#   PG_URL=postgres://rock:rock@localhost:5432/rock
```

### 🔬 MiniES 的边界（请一定读一下）

`MiniES` 实现的是真 ES 的一个**子集**，目的是让你没有 Docker 也能看懂原理。它**如实实现**了：
分片路由与 `query_then_fetch` 两阶段、`dfs_query_then_fetch`、近实时（refresh 才可见）、
`match`/`match_phrase`/`multi_match`/`term`/`terms`/`range`/`exists`/`prefix`/`fuzzy`/`bool`/`knn`、
`query` 与 `filter` 的评分差异、`terms`/`stats`/`range` 聚合与**分片聚合的精度误差**、
`sort`/`from`/`size`/`highlight`/`explain`/别名。

它**没有**实现（真集群上会不一样的地方）：

| 差异 | 后果 |
|---|---|
| 分词器用的是本轨道的教学版二元组，不是 Lucene 的 analyzer / IK | **绝对分数和真 ES 不同**，趋势一致 |
| 没有 WAND / Block-Max 剪枝、没有段合并 | 性能特征不同（第 00 课有说明） |
| kNN 是暴力算的，不是 HNSW | 结果**更准**（没有 ANN 的漏召），但慢 |
| 没有副本、集群状态、故障恢复 | 第 06/07 课那些运维话题只能讲不能演 |

所以：**用它学原理和 DSL，用真集群验性能和分数。**
课程里凡是跑在模拟器上的成绩表，都会在下面标一行说明。

顺带一提，仓库里还有个 [`mock-es.js`](mock-es.js) —— 一个「假装成 Elasticsearch 8.15」的 HTTP 服务
（内部还是 MiniES）。它的作用是**验证课程代码走真 ES 那条 REST 链路时是不是真的对**：

```bash
npm run mock:es &                                # 起在 9299
ES_URL=http://localhost:9299 npm run lesson 04   # 课程会以为自己连上了真集群
```

第 04~07、13 课都在这条链路上跑通过（`_bulk` 的 ndjson、`_search`、`_refresh`、
`_aliases` 原子切换、`_cat/shards` 全部真实往返）。

> ⚠️ **关于嵌入模型**：不配的话，向量课会用一个「本地玩具嵌入器」——
> 它的语义是我在 [`lib/vector.js`](lib/vector.js) 里手工列的概念词表**伪造**的，程序里也会红字提醒你。
> 它能演示现象，但**向量那几栏的分数偏乐观**。
> 配一个真模型（SiliconFlow 的 `BAAI/bge-m3` 免费）再跑一遍第 10~13 课，
> 是整条轨道性价比最高的一次实验。

## 🗺️ 修炼路线（16 课 · 5 阶段）

### 🧱 阶段一 · 原理地基（不用任何服务）

| # | 课程 | 你将掌握 |
|---|---|---|
| 00 | [搜索到底在解决什么问题 🔎](lessons/00-why-search/README.md) | `LIKE` 什么时候崩（实测）· 倒排索引**什么时候不快** · 召回/排序/呈现 |
| 01 | [倒排索引与分析器 🧱](lessons/01-inverted-index/README.md) | 分析器四道工序 · 短语查询 · **「搜不到」的头号元凶** |
| 02 | [相关性排序：BM25 ⚖️](lessons/02-relevance-bm25/README.md) | TF 饱和 / IDF / 长度归一化 · **字段加权那个重复计分的坑** |
| 03 | [怎么证明「更好」：评测 📏](lessons/03-evaluation/README.md) | **★ 最重要的一课**：四个指标 · nDCG 手算 · bootstrap 显著性 |

### 🟡 阶段二 · Elasticsearch

| # | 课程 | 你将掌握 |
|---|---|---|
| 04 | [ES 心智模型 🟡](lessons/04-elasticsearch-basics/README.md) | 索引/分片/段 · 复现「写进去了搜不到」· 写入链路五步 |
| 05 | [Query DSL 与 mapping 的坑 🔧](lessons/05-query-dsl/README.md) | **term 查 text 查不到** · bool 四子句 · 一张十坑对照表 |
| 06 | [分布式 ES 🌐](lessons/06-distributed-es/README.md) | **分片数一变排序就变**（实测）· 深分页 · **聚合数字可能是错的** |
| 07 | [ES 调优与运维 🛠️](lessons/07-es-tuning/README.md) | 零停机换 mapping · 慢查询定位 · 数据同步五方案 |

### 🐘 阶段三 · PostgreSQL

| # | 课程 | 你将掌握 |
|---|---|---|
| 08 | [PG 全文检索 🐘](lessons/08-postgres-fts/README.md) | tsvector/GIN/pg_trgm · **中文的头号坑** · 什么时候 PG 就够了 |
| 09 | [pgvector 🧬](lessons/09-pgvector/README.md) | HNSW vs IVFFlat · **过滤+向量这个老大难** · 20 行 SQL 写混合检索 |

### 🧲 阶段四 · 向量与 RAG

| # | 课程 | 你将掌握 |
|---|---|---|
| 10 | [向量检索原理 🧲](lessons/10-vector-search/README.md) | 手写 HNSW · **亲手量出召回率-延迟曲线** · 量化 · 选模型的坑 |
| 11 | [RAG 检索链路 📚](lessons/11-rag-retrieval/README.md) | **RAG 检索 vs 普通搜索** · 切块 · 上下文构造 · 查询改写翻车现场 |
| 12 | [混合检索与重排 🔀](lessons/12-hybrid-rerank/README.md) | RRF 的 k=60 · **RRF 分数不能当置信度**（杀手级演示）· 兜底 |

### 🏗️ 阶段五 · 架构与落地

| # | 课程 | 你将掌握 |
|---|---|---|
| 13 | [**ES 项目要不要转 RAG** 🧭](lessons/13-es-to-rag/README.md) | **三种共存架构** · ES 8.x 自带向量 · 迁移七步 · 成本账 |
| 14 | [分布式 ES + RAG 生产架构 🏗️](lessons/14-production-arch/README.md) | 延迟预算 · 三层缓存 · 多租户 · **降级预案** · 成本控制 |
| 15 | [把搜索接进 Agent 🤖](lessons/15-search-agent/README.md) | 工具设计 · **权限绝不能做成参数** · agentic search · 注入防御 |

## 📁 目录结构

```
search/
├── lessons/                 # 16 课：中文 README 教程 + 可运行 main.js
├── lib/                     # 全部手写，零依赖，每个文件都能读完
│   ├── text.js              #   分析器：char_filter / tokenizer / 停用词 / 同义词
│   ├── invert.js            #   倒排索引 + 布尔检索 + 短语查询 + BM25
│   ├── vector.js            #   嵌入器 + 暴力检索 + 迷你 HNSW + 量化
│   ├── fuse.js              #   RRF / 加权融合 / 重排 / MMR
│   ├── metrics.js           #   Recall / Precision / MRR / nDCG / bootstrap
│   ├── mines.js             #   ⭐ MiniES：400 行的 Elasticsearch 模拟器
│   ├── es.js                #   一个客户端，两种后端（真 ES / MiniES）
│   ├── pg.js                #   打印 SQL + 真跑 或 JS 等价模拟
│   ├── corpus.js            #   「石头电器」语料 + 12 条带标注的评测集
│   ├── llm.js               #   零依赖的 OpenAI 兼容客户端
│   ├── env.js / pretty.js   #   .env 读取 / 终端美化
├── docker-compose.yml       # 可选：真 ES + 带 pgvector 的 PG
├── mock-es.js               # 验证工具：一个「假装成 ES」的 HTTP 服务（见下）
├── doctor.js                # npm run check
└── run.js                   # npm run lesson NN
```

## 🧪 顺手的命令

```bash
npm run check      # 环境体检
npm run lesson     # 列出全部课程
npm run lesson 13  # 跑第 13 课
npm run es:up      # 起真 Elasticsearch
npm run db:up      # 起真 PostgreSQL + pgvector
npm run down       # 全部关掉并删数据
```

## 🎓 四条轨道的关系

| 轨道 | 讲什么 | 你的角色 |
|---|---|---|
| [lessons/](../../README.md) · **LangChain 篇**（25 课） | Agent 的原理与工程化 | 造 **Agent** |
| [claude-agent-sdk/](../../02_agents/claude-agent-sdk/README.md)（12 课） | Anthropic 官方 SDK 实战 | 造 **Agent**（用官方库） |
| [mcp/](../../04_mcp/README.md)（10 课） | MCP 协议本身 | 造 **能力** |
| **search/**（本轨道 · 16 课） | 检索：从倒排索引到 RAG 到生产架构 | 造 **Agent 的眼睛** |

主轨道的第 07/08/19~22 课也讲 RAG，但那是**站在 Agent 的角度**用检索；
这条轨道是**站在检索的角度**，把 ES、PG、向量、评测、架构全部打通。两边互补，不重复。

## 📜 License

MIT
