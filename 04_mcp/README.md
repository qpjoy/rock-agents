# 🔌 MCP 协议实战 —— 从看懂报文到发布你自己的 Server

> Rock Agents 第三条轨道。**10 课 · JS / Python 双语对照 · 每一行代码都真跑过。**
>
> 前两条轨道教你**造 Agent**（[LangChain 篇](../02_agents/langchain/README.md) / [Claude Agent SDK 篇](../02_agents/claude-agent-sdk/README.md)），
> 这一条教你**造能力** —— 而你造的能力，那两条线上的 Agent 都能用。

<p>
  <img alt="lessons" src="https://img.shields.io/badge/%E8%AF%BE%E7%A8%8B-10%20%E8%AF%BE-2dd4bf">
  <img alt="bilingual" src="https://img.shields.io/badge/JS%20%2F%20Python-%E5%8F%8C%E8%AF%AD%E5%AF%B9%E7%85%A7-38bdf8">
  <img alt="license" src="https://img.shields.io/badge/License-MIT-fbbf24">
</p>

## ✨ 这套教程有什么不一样

- **从报文开始**：第 00 课**不用任何 SDK**，手写 JSON-RPC 塞进 Server 的 stdin，看完 MCP 就没有神秘感了。
- **一条贯穿的案例**：「石头笔记」Server 从第 01 课的三个工具，一路长到第 09 课的完整产品。
- **双语对照**：同一个能力两种语言并排写，两边 SDK 的差异（命名、抽象层次、贴心程度）全部点出来。
- **讲实测，不讲传说**：第 05 课那个"一句 print 就连不上"的说法，我们**实测推翻**了它，并给出了更准确、更有用的结论。
- **紧跟协议演进**：MCP 变得很快。第 07 课有一份 **2026 年的过时清单**（`sampling` / `logging` / `roots` 已被 SEP-2577 废弃）。
- **代码全部真跑过**：写这套课的过程中撞上了 `FastMCP` 改名、`streamable_http_client` 返回值从 3 个变 2 个、`httpx` 变 `httpx2` 等一堆变化 —— **凭记忆写必错**，所以每一课都是跑通了才写进去的。

## 🚀 三分钟跑起来

MCP Server 不需要模型，**不用配任何 API key**。

```bash
cd 04_mcp

# —— JavaScript ——
npm install
npm run lesson 00

# —— Python ——
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python run.py 00
```

主学习路线使用 Node.js；Python 供需要时对照。

初学者先把 MCP 理解成工具之间的接口规范，像不同教室按同一张借用单领设备。这里学习协议与 Server/Client；LangChain 和 Claude 的 MCP 接入仍在各自系列，不能直接互抄参数。

[统一起步](../00_start/README.md) · [Agent 系列](../02_agents/README.md) · [总路线](../README.md)

## 🗺️ 修炼路线（10 课 · 4 阶段）

### 🧭 阶段一 · 认识协议

| # | 课程 | 你将掌握 |
|---|---|---|
| 00 | [MCP 到底是什么：把协议拆开看 🔌](lessons/00-what-is-mcp/README.md) | 手写 JSON-RPC 报文；三条核心消息；两种错误的本质区别 |
| 01 | [你的第一个 Server：石头笔记 📝](lessons/01-first-server/README.md) | 工具三要素；**description 是提示词不是注释**；`isError` 的用法 |
| 02 | [资源 Resources 📂](lessons/02-resources/README.md) | 「谁做主」这条主线；URI 模板；为什么资源失败是协议错误 |
| 03 | [提示词 Prompts 📝](lessons/03-prompts/README.md) | Prompt 是能现算的函数；few-shot；把资源嵌进消息 |

### 🔧 阶段二 · 客户端与调试

| # | 课程 | 你将掌握 |
|---|---|---|
| 04 | [手写 Client 🤝](lessons/04-write-client/README.md) | 能力协商；**多 Server 聚合那个最隐蔽的重名 bug**；客户端必须假设 Server 不可靠 |
| 05 | [调试：为什么你的 Server 连不上 🔬](lessons/05-debugging/README.md) | stdout 污染的**实测真相**；Inspector；一张排查清单 |

### 🚀 阶段三 · 上线

| # | 课程 | 你将掌握 |
|---|---|---|
| 06 | [HTTP 传输 🌐](lessons/06-http-transport/README.md) | Streamable HTTP；`Mcp-Session-Id`；上网必须做的六件安全事 |
| 07 | [进阶能力 🚀](lessons/07-advanced/README.md) | 结构化输出、进度通知、elicitation；**一份 2026 年的过时清单** |
| 08 | [三端接入 🔗](lessons/08-integrate/README.md) | `.mcp.json`；Agent SDK 最容易漏的那行；先验证再接入 |

### 🎓 毕业设计

| # | 课程 | 你将掌握 |
|---|---|---|
| 09 | [石头笔记 Pro 🎓](lessons/09-capstone/README.md) | 前 8 课合体；**给 Server 写验收测试**；发布出去给别人用 |

## 🧪 顺手的工具

```bash
npm run inspector    # 拉起 MCP Inspector（官方网页版调试台）
npm run lesson       # 列出全部课程
python run.py        # 同上（Python 侧）
```

## 📁 目录结构

```
mcp/
├── lessons/                 # 10 课：README 教程 + main.js/main.py + server.js/server.py
├── lib/
│   ├── pretty.js / .py      # 终端美化（两边一一对应）
│   └── mcpclient.js / .py   # 「连上某个 Server 脚本」的极简助手
├── run.js / run.py          # 课程运行器
└── package.json / requirements.txt
```

## 🔀 JS / Python 差异速查

这是双语对照最值钱的产物 —— 跨语言抄代码时先看这张表：

| | JavaScript | Python (`mcp` 2.0) |
|---|---|---|
| 服务端类 | `McpServer` | `MCPServer`（1.x 叫 `FastMCP`，**网上教程大多还是旧名**） |
| 握手 | `client.connect()` 内含 initialize | `ClientSession` 后要**自己调** `initialize()` |
| 字段命名 | `isError` / `mimeType` / `uriTemplate` | `is_error` / `mime_type` / `uri_template`（协议报文永远是驼峰） |
| 业务报错 | 手动 `return { isError: true }` | 直接 `raise`，SDK 自动包 |
| 输入 schema | 手写 zod | 从类型标注自动生成 |
| 输出 schema | 手写 `outputSchema` + 手动组装 | 返回类型标注成 Pydantic 模型即可 |
| 进度通知 | 要判断 `progressToken` 在不在 | `ctx.report_progress(...)`，SDK 自动判断 |
| 多条 prompt 消息 | 普通对象数组 | 必须用 `UserMessage` / `AssistantMessage`（用错**静默降级**） |
| 模板资源枚举 | `ResourceTemplate` 支持 `list` 回调 | 不支持，另注册一个静态资源代替 |
| HTTP 服务 | 自己套 `http.createServer` | `run(transport="streamable-http")` 直接起 uvicorn |
| HTTP 客户端 | `StreamableHTTPClientTransport` | `streamable_http_client` 只 yield **两个**值（1.x 是三个） |
| HTTP 依赖 | — | 用的是 `httpx2` 不是 `httpx` |

## 🎓 三条轨道的关系

| 轨道 | 讲什么 | 你的角色 |
|---|---|---|
| [lessons/](../README.md) · **LangChain 篇** | Agent 的原理与工程化（25 课） | 造 **Agent** |
| [claude-agent-sdk/](../02_agents/claude-agent-sdk/README.md) | Anthropic 官方 SDK 实战（12 课） | 造 **Agent**（用官方库） |
| **mcp/**（本轨道） | MCP 协议本身（10 课） | 造 **能力** |

三条线在这里交汇：

- LangChain 轨道 [第 23 课](../02_agents/langchain/lessons/23-mcp/README.md) —— 用 `MultiServerMCPClient` 把 MCP 工具接进 `createAgent`
- Agent SDK 轨道第 06 课 —— 用 `mcpServers` 配置接入
- 本轨道 [第 08 课](lessons/08-integrate/README.md) —— **同一个 Server，三端都接一遍**

**你在本轨道写的 Server，是那两条线的上游。**

## 🤝 贡献 & 许可证

欢迎 Issue / PR。[MIT License](../LICENSE)。

---

⛏️ 现在就开始：`npm run lesson 00` 或 `python run.py 00`
