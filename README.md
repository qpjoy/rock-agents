# 🪨 Rock Agents — Agent 从零到 Master 修炼手册

> 一套**边看、边跑、边学**的 AI Agent 中文实战教程，基于 **LangChain.js 1.x + LangGraph.js**。
> 专为有 JavaScript / 前端基础的同学设计：不用懂 Python，不用懂机器学习，`.env` 里填 3 行就能跑通全部课程。

<p>
  <img alt="lessons" src="https://img.shields.io/badge/%E8%AF%BE%E7%A8%8B-25%20%E8%AF%BE-4ade80">
  <img alt="langchain" src="https://img.shields.io/badge/LangChain.js-1.x-38bdf8">
  <img alt="langgraph" src="https://img.shields.io/badge/LangGraph.js-1.x-f472b6">
  <img alt="license" src="https://img.shields.io/badge/License-MIT-fbbf24">
</p>

## ✨ 这套教程有什么不一样

- **原理优先**：第 04 课带你**亲手写出 Agent 的核心循环**，向量库 [50 行](lib/vectorstore.js)、BM25 [60 行](lib/bm25.js)全是自己实现 —— 学完框架换了你也不慌。
- **国内外模型即插即用**：DeepSeek、Kimi、智谱、SiliconFlow、OpenRouter、OpenAI……任何 OpenAI 兼容接口，改 `.env` 三行即可。
- **案例活泼不枯燥**：海盗翻译官🏴‍☠️、骰子仙人🎲、火锅店客服🍲、发帖审批官✋、创业小分队👥……
- **互动知识图谱**：`npm run site` 打开修炼地图，点亮你学完的每一颗矿石（也可部署到 GitHub Pages）。
- **不教过时 API**：全程 LangChain 1.x 的 `createAgent` + **middleware 全家桶** + LangGraph 1.x，紧贴官方最新推荐。
- **一路讲坑**：每节课都写下了实际跑出来的翻车现场（无限循环、提示词注入、断言写脆了伪造回归……）—— 这些是教程里最少见、也最省你时间的部分。

> 🧩 **本仓库还有另外三条轨道**：[**Claude Agent SDK 修炼手册**](claude-agent-sdk/README.md)（12 课 · 官方库实战）、[**MCP 协议实战**](mcp/README.md)（10 课 · 造给所有 Agent 用的能力）和 [**搜索修炼手册**](search/README.md)（16 课 · 从 LIKE 到 RAG，零依赖）。四条线互补，见文末[「四条轨道」](#-四条轨道)。

## 🚀 三分钟跑起来

```bash
# 1. 安装依赖
npm install

# 2. 配置模型（复制模板，填 3 行：BASE_URL / API_KEY / MODEL_NAME）
cp .env.example .env        # Windows: copy .env.example .env

# 3. 环境体检（会真实调用一次模型验证连通）
npm run check

# 4. 开始修炼！
npm run lesson 00
```

<details>
<summary>📦 .env 怎么填？（点开看常见服务商速查表）</summary>

| 服务商 | BASE_URL | MODEL_NAME |
|---|---|---|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| Kimi 月之暗面 | `https://api.moonshot.cn/v1` | `kimi-k2-0905-preview` |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `glm-4.7` |
| SiliconFlow | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V3` |
| OpenRouter | `https://openrouter.ai/api/v1` | `deepseek/deepseek-chat` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |

RAG 课程（07/08、19~22）**强烈建议**配一个嵌入模型（推荐 SiliconFlow 免费的 `BAAI/bge-m3`）；不配也能跑，会自动降级为内置的本地教学嵌入器。

> 第 19 课会让你亲眼看到这个差别有多大：用玩具嵌入器时，手写 60 行的 BM25 能把向量检索打成 **4:1**。配好嵌入模型前后各跑一遍第 19 课，是整套 RAG 阶段最值钱的一次实验。

联网搜索课程（21/22）可选配 Tavily / 博查 / SearXNG；不配会自动尝试免 key 的维基百科，再不行就用内置离线语料。全部配置详见 [.env.example](.env.example)。

</details>

## 🗺️ 修炼路线（25 课 · 7 阶段）

> 每课 = 中文教程 README + 可运行案例 + 练习题，15~40 分钟。**每一课的代码都是真跑通过才写进教程的。**
> 完整互动版：`npm run site` → http://localhost:4399

### 🌱 阶段一 · 基础：从 LLM 到第一个 Agent

| # | 课程 | 你将掌握 |
|---|---|---|
| 00 | [Agent 的心智模型 🧭](lessons/00-setup/README.md) | Agent = LLM + 工具 + 循环（全教程最重要的公式） |
| 01 | [Hello LLM：海盗翻译官 🏴‍☠️](lessons/01-hello-llm/README.md) | 接入任何兼容服务、消息三角色、temperature |
| 02 | [提示词模板与流式：夸夸生成器 ✨](lessons/02-prompts-streaming/README.md) | 提示词组件化、few-shot、打字机效果 |
| 03 | [结构化输出：外卖差评分析师 📊](lessons/03-structured-output/README.md) | zod + withStructuredOutput，LLM 接入现有系统的桥梁 |
| 04 | [手写工具调用循环：骰子仙人 🎲](lessons/04-tool-calling/README.md) | **★ 核心课**：亲手写出 Agent 的心脏 |
| 05 | [第一个 Agent：全能小助手 🤖](lessons/05-first-agent/README.md) | createAgent、ReAct 模式 |

### 🧠 阶段二 · 记忆与知识（RAG）

| # | 课程 | 你将掌握 |
|---|---|---|
| 06 | [记忆：金鱼与大象 🐠🐘](lessons/06-memory/README.md) | checkpointer、thread_id、多用户会话隔离 |
| 07 | [RAG 基础：火锅店知识库客服 🍲](lessons/07-rag-basics/README.md) | 切分→嵌入→检索→生成，50 行读懂向量库 |
| 08 | [Agentic RAG：图书管理员 📚](lessons/08-agentic-rag/README.md) | 检索变工具、查询改写、引用来源 |

### 🕸️ 阶段三 · LangGraph 编排

| # | 课程 | 你将掌握 |
|---|---|---|
| 09 | [LangGraph 基础：深夜食堂流水线 🍜](lessons/09-langgraph-basics/README.md) | State / Node / Edge，图式思维 |
| 10 | [条件路由：客服分诊台 🚦](lessons/10-conditional-routing/README.md) | 条件边、分诊模式（LLM 当裁判，图来分流） |
| 11 | [人机协作：发帖审批官 ✋](lessons/11-human-in-the-loop/README.md) | interrupt 暂停审批、Command 恢复、打回重写的环 |
| 12 | [多智能体：创业小分队 👥](lessons/12-multi-agent/README.md) | Supervisor 模式、agent-as-tool |

### 🚀 阶段四 · 实战（本科毕业）

| # | 课程 | 你将掌握 |
|---|---|---|
| 13 | [流式与用户体验：会直播的 Agent 📡](lessons/13-streaming-ux/README.md) | 步骤级进度 + token 打字机 + SSE 对接前端 |
| 14 | [毕业设计：深度研究助理 🎓](lessons/14-capstone/README.md) | **前 14 课大合体**：Deep Research 迷你版 |

> 👆 到这里你能做出一个**跑得起来的** Agent。下面 10 课是研究生课程：把它做成一个**能上生产的** Agent。

### 🔌 阶段五 · 中间件与护栏

| # | 课程 | 你将掌握 |
|---|---|---|
| 15 | [中间件：给 Agent 装插件 🔌](lessons/15-middleware/README.md) | LangChain 1.x 旗舰特性，洋葱模型，手写成本仪表盘 |
| 16 | [护栏与容错 🛡️](lessons/16-guardrails/README.md) | PII 脱敏、自动重试、模型降级、成本刹车 |
| 17 | [官方版人机协作：运维值班室 🚨](lessons/17-hitl-middleware/README.md) | 一行中间件干掉第 11 课的 100 行审批图 |
| 18 | [长期记忆与上下文预算 🐘](lessons/18-long-term-memory/README.md) | 跨会话记住用户，长对话不烧钱 |

### 🔍 阶段六 · RAG 进阶

| # | 课程 | 你将掌握 |
|---|---|---|
| 19 | [混合检索：向量也有盲区 🔍](lessons/19-hybrid-search/README.md) | **手写 BM25 打赢向量检索**，RRF 融合，命中率评测 |
| 20 | [查询改写与重排 ✍️](lessons/20-query-rewrite-rerank/README.md) | 改写 / 多查询 / HyDE / 重排，实测 57% → 100% |
| 21 | [联网搜索 📡](lessons/21-web-search/README.md) | 检索源换成整个互联网 + **提示词注入防御** |
| 22 | [Corrective RAG 🩺](lessons/22-corrective-rag/README.md) | 检索完先打分，不合格就改写、上网、承认不知道 |

### 🚦 阶段七 · 生产化

| # | 课程 | 你将掌握 |
|---|---|---|
| 23 | [接入 MCP 🔌](lessons/23-mcp/README.md) | 把别人写好的工具插进你的 Agent |
| 24 | [评测与上线 🚦](lessons/24-eval-and-serve/README.md) | 给 Agent 写测试集、A/B 回归、包成 HTTP+SSE 服务 |

## 📁 项目结构

```
rock-agents/
├── lessons/          # 25 课：每课一个目录（README 教程 + main.js 可运行案例）
├── lib/              # 公共库，全部零依赖手写、可读：
│   ├── llm.js            # 模型工厂 + 结构化输出三级降级（json_schema→工具调用→提示词）
│   ├── embeddings.js     # 嵌入器工厂（带本地玩具降级）
│   ├── vectorstore.js    # 50 行教学向量库
│   ├── bm25.js           # 60 行 BM25 + RRF 融合
│   ├── websearch.js      # 联网搜索（Tavily/博查/SearXNG/维基/离线兜底）
│   └── pretty.js         # 终端美化
├── scripts/          # npm run lesson|check|site 背后的脚本
├── docs/             # 互动知识图谱（单文件站点，可开 GitHub Pages）
├── .env.example      # 唯一需要配置的东西
│
├── claude-agent-sdk/ # 姊妹篇：Claude Agent SDK 12 课（JS/Python 双语，独立依赖）
├── search/           # 姊妹篇：搜索修炼手册 16 课（零 npm 依赖，内置 MiniES 模拟器）
└── mcp/              # 姊妹篇：MCP 协议实战 10 课（JS/Python 双语，独立依赖，无需 API key）
```

## 💡 学习建议

1. **顺序学**：课程有精心设计的依赖关系（图谱里的虚线），跳课容易懵。
2. **三步一课**：先 `npm run lesson XX` 看现象 → 再读 README 懂原理 → 最后做练习题。
3. **不用一口气学完**：每天 1~2 课，一周左右毕业；图谱进度存在浏览器里随时回来。
4. **动手改**：每个案例都欢迎乱改 —— 改坏了 `git checkout .` 就复原。

## 🧩 四条轨道

本仓库有四套互补的中文实战教程，**每一课的代码都是真跑通了才写进教程的**。

| 轨道 | 讲什么 | 规模 | 你的角色 |
|---|---|---|---|
| **lessons/**（本篇） | LangChain.js + LangGraph：Agent 的原理与工程化 | 25 课 | 造 **Agent**（懂原理） |
| [**claude-agent-sdk/**](claude-agent-sdk/README.md) | Anthropic 官方 Claude Agent SDK | 12 课 · JS/Python 双语 | 造 **Agent**（用官方库） |
| [**mcp/**](mcp/README.md) | MCP 协议本身：手写 Server / Client、调试、部署、发布 | 10 课 · JS/Python 双语 | 造 **能力**（给所有 Agent 用） |
| [**search/**](search/README.md) | 检索：倒排索引 / BM25 / Elasticsearch / PostgreSQL / 向量 / RAG / 架构 | 16 课 · **零 npm 依赖** | 造 **Agent 的眼睛** |

### 🤖 Claude Agent SDK 修炼手册

想用 **Anthropic 官方的 Claude Agent SDK**（Claude Code 的库化版本）造 Agent？

- **12 课，JS / Python 双语对照** —— 同一个案例两种语言并排，看一遍懂两种。
- 从 `query()` 三行起步，一路到自定义工具、外部 MCP、hooks、运行时审批、子代理、多轮会话。
- 案例活泼：AI 值日生🤖、毒舌审稿官🎭、奶茶店点单机器人🧋、安全守卫🛡️、代码审查小队👥……

```bash
cd claude-agent-sdk && npm install && npm run lesson 00
```

### 🔌 MCP 协议实战

前两条教你**造 Agent**，这一条教你**造能力** —— 你写的 MCP Server，Claude Code、Cursor、LangChain、Agent SDK **全都能插上用**。

- **第 00 课不用任何 SDK**：手写 JSON-RPC 报文塞进 Server 的 stdin，看完 MCP 就没有神秘感了。
- 一条贯穿的案例：「石头笔记」Server 从三个工具，一路长到能发布的完整产品。
- **讲实测不讲传说**：那个流传的"一句 `print` 就连不上"，第 05 课实测推翻了它，给出更准确的结论。
- **紧跟协议演进**：第 07 课有一份 2026 年的过时清单（`sampling` / `logging` / `roots` 已被 SEP-2577 废弃）。
- 不需要模型，**不用配任何 API key** 就能全部跑完。

```bash
cd mcp && npm install && npm run lesson 00
# Python: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/python run.py 00
```

### 🔎 搜索修炼手册

Agent 再聪明，**看不到正确的资料也只能编**。这条轨道专治检索。

- **零依赖、零环境**：`npm install` 都不用跑。ES 是 REST 服务（`fetch` 就够），PG 走 `psql`。
- **不装 Docker 也能学 ES**：内置一个 [400 行的 `MiniES` 模拟器](search/lib/mines.js)，
  分片、近实时、Query DSL、聚合、kNN 全有，**DSL 和真 ES 完全一致** —— 配上 `ES_URL` 后同一段代码直接打到真集群。
- **数字说话**：几乎每课都跑一遍评测集，`Recall / Precision / MRR / nDCG` 直接打在终端上。
- **翻车现场全部保留**：查询改写把效果改坏了、标题加权是负收益、RRF 输给单路…… 都是真跑出来的。
- 专门为「**手上有个重度依赖 ES 的项目**」写了两课：
  [第 13 课](search/lessons/13-es-to-rag/README.md) 三种 ES + RAG 共存架构 + 迁移七步，
  [第 14 课](search/lessons/14-production-arch/README.md) 生产架构、降级预案、成本控制。

```bash
cd search && npm run check && npm run lesson 00
```

### 四条线怎么交汇

- LangChain 篇[第 23 课](lessons/23-mcp/README.md) 用 `MultiServerMCPClient` 把 MCP 工具接进 `createAgent`
- Agent SDK 篇第 06 课用 `mcpServers` 配置接入
- MCP 篇[第 08 课](mcp/lessons/08-integrate/README.md) **同一个 Server，三端各接一遍**
- 搜索篇[第 15 课](search/lessons/15-search-agent/README.md) 把混合检索包成 Agent 工具，
  和 LangChain 篇[第 19~22 课](lessons/19-hybrid-search/README.md)的 RAG 进阶正好对上：
  **那边站在 Agent 的角度用检索，这边站在检索的角度把 ES / PG / 向量全部打通。**

建议顺序：**LangChain 篇（懂原理）→ MCP 篇（造能力）→ Agent SDK 篇（用官方库落地）**，
搜索篇随时可以插进来 —— 它零依赖、不依赖前面任何一课，做 RAG 卡住的时候来看效果最好。

## 🤝 贡献 & 许可证

欢迎 Issue / PR：修错别字、加练习题、贡献新案例都行。[MIT License](LICENSE)。

---

⛏️ 现在就开始：`npm run lesson 00`
