# 🧩 Claude Agent SDK 修炼手册 —— 从入门到精通（JS / Python 双语对照）

> 一套**边看、边跑、边学**的中文实战教程，带你吃透 **Claude Agent SDK**（Claude Code 的「库化」版本）。
> 每一课都把 **JavaScript 和 Python 并排给你**，看一遍就懂两种。两天，从零到精通。

<p>
  <img alt="lessons" src="https://img.shields.io/badge/%E8%AF%BE%E7%A8%8B-12%20%E8%AF%BE-4ade80">
  <img alt="js" src="https://img.shields.io/badge/JavaScript-Node%2018%2B-f7df1e">
  <img alt="python" src="https://img.shields.io/badge/Python-3.10%2B-3776ab">
  <img alt="sdk" src="https://img.shields.io/badge/Claude%20Agent%20SDK-latest-8b5cf6">
</p>

## ✨ 这套教程有什么不一样

- **双语对照**：同一个案例，`main.js` 和 `main.py` 并排，命名差异一眼看清（驼峰 vs 下划线）。
- **原理优先**：不只是调 API —— 你会看清消息流、亲手写自定义工具、亲手拦截危险操作。
- **案例活泼**：AI 值日生🤖、毒舌审稿官🎭、奶茶店点单机器人🧋、安全守卫🛡️、上线审批官✋、代码审查小队👥……
- **一行配置就能跑**：`.env` 里填一个 `ANTHROPIC_API_KEY` 即可，SDK 自带 Claude Code 运行时，无需单独安装。
- **紧贴官方**：`query()` / `ClaudeSDKClient` / `@tool` / hooks / subagents / 权限，全是官方最新推荐用法。

## 🚀 三分钟跑起来

```bash
cd 02_agents/claude-agent-sdk

# ① JS 依赖
npm install

# ② Python 依赖（建议虚拟环境）
python3 -m venv .venv
# Git Bash 的虚拟环境在 Scripts，Linux 的在 bin
if [ -f .venv/Scripts/activate ]; then
  source .venv/Scripts/activate
else
  source .venv/bin/activate
fi
pip install -r requirements.txt

# ③ 配置 Key：复制模板，填入 ANTHROPIC_API_KEY（https://platform.claude.com/ 领取）
# 配置仓库根目录 .env，参见 ../../00_start/README.md

# ④ 环境体检 + 开始第一课
npm run lesson 00      # JS 版
python run.py 00       # Python 版
```

> 🌏 **想用国产模型 / 三方端点？** 本教程支持任何 **Anthropic 兼容**端点：在 `.env` 里改用 `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_MODEL`（并把 `ANTHROPIC_SMALL_FAST_MODEL` 设成同一个模型）即可。Kimi（`api.moonshot.cn/anthropic`）、智谱 GLM（`open.bigmodel.cn/api/anthropic`）等都行，[统一配置模板](../../.env.example) 里有速查表和坑点说明。
>
> ⚠️ 注意是「**Anthropic 兼容**」而非「OpenAI 兼容」—— 纯 OpenAI 后端需要中间加一层转换代理（如 claude-code-router / LiteLLM）。

## 🗺️ 修炼路线（12 课 · 4 阶段）

> 每课 = 中文教程 README + `main.js` + `main.py` + 练习题，15~40 分钟。
> 运行：`npm run lesson <编号>`（JS）或 `python run.py <编号>`（Python）。

### 🌱 阶段一 · 入门：从一句 query() 到读懂 Agent

| # | 课程 | 你将掌握 |
|---|---|---|
| 00 | [心智模型 + 环境搭建 🧭](lessons/00-setup/README.md) | Agent SDK 是什么、和 Messages API 的分水岭 |
| 01 | [Hello Agent：AI 值日生 🤖](lessons/01-hello-agent/README.md) | 三行 query()、内置工具、allowedTools |
| 02 | [读懂消息流：代码侦探 🔍](lessons/02-message-stream/README.md) | system/assistant/user/result 四种消息，看清 Agent 循环 |
| 03 | [系统提示词 = 人格：毒舌审稿官 🎭](lessons/03-system-prompt/README.md) | systemPrompt、preset+append、settingSources |

### 🧰 阶段二 · 工具与权限

| # | 课程 | 你将掌握 |
|---|---|---|
| 04 | [内置工具 + 权限：AI 脚手架 🏗️](lessons/04-tools-and-permissions/README.md) | permissionMode、acceptEdits、cwd 沙盒 |
| 05 | [★ 自定义工具：奶茶店点单机器人 🧋](lessons/05-custom-tools/README.md) | **核心课**：@tool / tool() + create_sdk_mcp_server |
| 06 | [外部 MCP：即插即用 🔌](lessons/06-external-mcp/README.md) | mcpServers、command/args、连接浏览器等 |

### 🕸️ 阶段三 · 编排与控制

| # | 课程 | 你将掌握 |
|---|---|---|
| 07 | [Hooks：安全守卫 🛡️](lessons/07-hooks/README.md) | PreToolUse 拦截、PostToolUse 审计 |
| 08 | [运行时审批：上线审批官 ✋](lessons/08-approval-canusetool/README.md) | canUseTool、人机协作、allow/deny |
| 09 | [会话与记忆：金鱼 vs 大象 🧠](lessons/09-sessions/README.md) | session_id、resume、跨进程续会话 |
| 10 | [子代理：代码审查小队 👥](lessons/10-subagents/README.md) | agents / AgentDefinition、Agent 工具 |

### 🚀 阶段四 · 实战

| # | 课程 | 你将掌握 |
|---|---|---|
| 11 | [毕业设计：交互式仓库助手 🎓](lessons/11-capstone/README.md) | **大合体**：工具 + hook + 会话 + ClaudeSDKClient |

## 📁 项目结构

```
claude-agent-sdk/
├── lessons/          # 12 课：每课一个目录（README + main.js + main.py）
├── lib/              # 公共库：env 加载 / 终端美化 / 消息轨迹打印（JS + Python 各一份）
├── run.js            # npm run lesson XX 背后的 JS 运行器
├── run.py            # python run.py XX 的 Python 运行器
├── .env.example      # 历史配置示例；实际读取仓库根目录 .env
├── package.json      # JS 依赖：@anthropic-ai/claude-agent-sdk + zod
└── requirements.txt  # Python 依赖：claude-agent-sdk
```

## 💡 学习建议

1. **顺序学**：课程有精心设计的依赖（工具→权限→hook→审批→会话→子代理→合体）。
2. **两种语言对照看**：先看一种跑通，再对照另一种，命名差异会印得很深。
3. **三步一课**：先跑 `npm run lesson XX` 看现象 → 再读 README 懂原理 → 最后做练习题。
4. **动手改**：每个案例都欢迎乱改，跑坏了 `git checkout .` 就复原。

## 🆚 和隔壁 LangChain 教程的关系

本仓库还有一套基于 **LangChain.js** 的 Agent 教程（见[上级 README](../../README.md)）。两者互补：

- **LangChain 教程**：教你**从零搭 Agent 的每个零件**（手写工具循环、向量库、LangGraph 编排）。
- **本 SDK 教程**：教你用**官方 Agent SDK**（Claude Code 库化）**开箱即用地造生产级 Agent**。

先学哪个都行；两个都学完，你对 Agent 的理解会既有「底层原理」又有「上层实战」。

---

⛏️ 现在就开始：`npm run lesson 00` 或 `python run.py 00`
