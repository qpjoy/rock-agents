# 🪨 Rock Agents — Agent 从零到 Master 修炼手册

> 一套**边看、边跑、边学**的 AI Agent 中文实战教程，基于 **LangChain.js 1.x + LangGraph.js**。
> 专为有 JavaScript / 前端基础的同学设计：不用懂 Python，不用懂机器学习，`.env` 里填 3 行就能跑通全部课程。

<p>
  <img alt="lessons" src="https://img.shields.io/badge/%E8%AF%BE%E7%A8%8B-15%20%E8%AF%BE-4ade80">
  <img alt="langchain" src="https://img.shields.io/badge/LangChain.js-1.x-38bdf8">
  <img alt="langgraph" src="https://img.shields.io/badge/LangGraph.js-1.x-f472b6">
  <img alt="license" src="https://img.shields.io/badge/License-MIT-fbbf24">
</p>

## ✨ 这套教程有什么不一样

- **原理优先**：第 04 课带你**亲手写出 Agent 的核心循环**、向量库只有 [50 行](lib/vectorstore.js)自己实现 —— 学完框架换了你也不慌。
- **国内外模型即插即用**：DeepSeek、Kimi、智谱、SiliconFlow、OpenRouter、OpenAI……任何 OpenAI 兼容接口，改 `.env` 三行即可。
- **案例活泼不枯燥**：海盗翻译官🏴‍☠️、骰子仙人🎲、火锅店客服🍲、发帖审批官✋、创业小分队👥……
- **互动知识图谱**：`npm run site` 打开修炼地图，点亮你学完的每一颗矿石（也可部署到 GitHub Pages）。
- **不教过时 API**：全程 LangChain 1.x 的 `createAgent` + LangGraph 1.x，紧贴官方最新推荐。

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

RAG 课程（07/08）可选配一个嵌入模型（推荐 SiliconFlow 免费的 `BAAI/bge-m3`）；不配也能跑，会自动降级为内置的本地教学嵌入器。详见 [.env.example](.env.example)。

</details>

## 🗺️ 修炼路线（15 课 · 4 阶段）

> 每课 = 中文教程 README + 可运行案例 + 练习题，15~40 分钟。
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

### 🚀 阶段四 · 实战

| # | 课程 | 你将掌握 |
|---|---|---|
| 13 | [流式与用户体验：会直播的 Agent 📡](lessons/13-streaming-ux/README.md) | 步骤级进度 + token 打字机 + SSE 对接前端 |
| 14 | [毕业设计：深度研究助理 🎓](lessons/14-capstone/README.md) | **前 14 课大合体**：Deep Research 迷你版 |

## 📁 项目结构

```
rock-agents/
├── lessons/          # 15 课：每课一个目录（README 教程 + main.js 可运行案例）
├── lib/              # 公共库：模型工厂 / 嵌入器(带本地降级) / 50行教学向量库 / 终端美化
├── scripts/          # npm run lesson|check|site 背后的脚本
├── docs/             # 互动知识图谱（单文件站点，可开 GitHub Pages）
└── .env.example      # 唯一需要配置的东西
```

## 💡 学习建议

1. **顺序学**：课程有精心设计的依赖关系（图谱里的虚线），跳课容易懵。
2. **三步一课**：先 `npm run lesson XX` 看现象 → 再读 README 懂原理 → 最后做练习题。
3. **不用一口气学完**：每天 1~2 课，一周左右毕业；图谱进度存在浏览器里随时回来。
4. **动手改**：每个案例都欢迎乱改 —— 改坏了 `git checkout .` 就复原。

## 🤝 贡献 & 许可证

欢迎 Issue / PR：修错别字、加练习题、贡献新案例都行。[MIT License](LICENSE)。

---

⛏️ 现在就开始：`npm run lesson 00`
