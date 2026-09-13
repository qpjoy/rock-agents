# 02 · Agent：让助手会办事

Agent 像处理一张办事清单的助手：先看需求，再选择工具，看到结果后决定继续还是结束。理解这个共同概念后，**每个技术系列独立学习**，不把同名功能拆散混教。

## 先确认是否适合进入框架

先完成 [四项基础验收](../01_foundations/04_agent_loop/README.md)：运行和修改 JS、看懂模型消息、区分 Skill 与工具、解释执行循环。尚未完成就从 [基础路线](../01_foundations/README.md) 开始；安装好 Node.js 只是准备好运行工具。

## 按阶段进入，不要求一口气读完

| 阶段 | 课程范围 | 阶段验收 |
|---|---|---|
| 框架入门 | LangChain 00–05 | 用自己的话解释消息、工具、Agent 循环 |
| 记忆与检索 | LangChain 06–08 | 分清会话历史与检索资料，指出回答依据 |
| 编排与协作 | LangChain 09–14 | 画出状态、分支、人工审核与恢复流程 |
| 扩展与工程 | LangChain 15–24 | 解释中间件、限额、评测如何约束可靠性 |
| 厂商 SDK 对照 | Claude 00–03 → 04–06 → 07–11 | 先会读消息，再接工具，最后处理权限与状态 |

阶段可分多次完成，先用各章自检定位不熟悉的概念。到搜索工程、数据库或分布式课程时，再补对应先修，不用在入门阶段提前学习全部基础设施。

| 系列 | 先看哪里 | 主要阅读路径 |
|---|---|---|
| [LangChain / LangGraph](langchain/README.md) | 00–05：模型消息、工具调用与第一个 Agent | 手写循环 → 框架封装 → RAG → 编排 → 评测 |
| [Claude Agent SDK](claude-agent-sdk/README.md) | 00–04：配置、消息流、规则与权限 | 工具 → MCP → hooks → 审批 → 会话 → 子 Agent |

LangChain 是社区框架系列；Claude SDK 是厂商系列。使用 LangChain 调用某个厂商的模型，不等于学习该厂商的 Agent SDK。当前没有独立 GPT / OpenAI Agent SDK 系列；未来新增时放在这里独立成系列，不能用兼容接口课程冒充。

**系列中的 MCP、RAG、编排课程仍归该系列所有**。例如 LangChain 第 23 课讲自己的 MCP 适配器；Claude 第 06 课讲该 SDK 的 MCP 接入；独立 [MCP 系列](../04_mcp/README.md)讲协议与 Server/Client。主题相同不代表参数、权限和功能完全一样。

从仓库根目录运行：

```bash
npm run lesson -- langchain     # 列出本系列
npm run lesson -- langchain 04  # 手写工具循环
npm run lesson -- claude        # 列出 Claude 系列
```

初学者先选 LangChain，完成一条线再比较另一条，避免同时记两套 API。熟悉 Node.js 的读者可以对比两个系列中工具声明、消息事件和权限控制的实现。

完成标准：能区分“模型想调用工具”和“程序真的执行工具”；能解释为何需要限制循环次数、检查参数以及确认高影响操作。

[总路线](../README.md)
