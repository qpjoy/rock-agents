# 02 · Agent：让助手会办事

Agent 像处理一张办事清单的助手：先看需求，再选择工具，看到结果后决定继续还是结束。理解这个共同概念后，**每个技术系列独立学习**，不把同名功能拆散混教。

## 先确认是否适合进入框架

先完成 [四项基础验收](../01_foundations/04_agent_loop/README.md)：运行和修改 JS、看懂模型消息、区分 Skill 与工具、解释执行循环。尚未完成就从 [基础路线](../01_foundations/README.md) 开始；安装好 Node.js 只是准备好运行工具。

## 按阶段进入，不要求一口气读完

| 阶段 | 课程范围 | 阶段验收 |
|---|---|---|
| 手写地基 | 从零手写 00–04 | 自己写出模型请求、工具执行器和带停止条件的循环 |
| 框架入门 | LangChain 00–05 | 用自己的话解释消息、工具、Agent 循环 |
| 记忆与检索 | LangChain 06–08 | 分清会话历史与检索资料，指出回答依据 |
| 编排与协作 | LangChain 09–14 | 画出状态、分支、人工审核与恢复流程 |
| 扩展与工程 | LangChain 15–24 | 解释中间件、限额、评测如何约束可靠性 |
| 观测实战 | Langfuse 01–05 | 自托管、上报、回查错答与延迟、比较修复前后 |
| 项目实战 | 漫剧工坊 00–09 | 独立交付一条带质量闭环、人工审核和断点续跑的生产流水线 |
| 厂商 SDK 对照 | Claude 00–03 → 04–06 → 07–11 | 先会读消息，再接工具，最后处理权限与状态 |

阶段可分多次完成，先用各章自检定位不熟悉的概念。到搜索工程、数据库或分布式课程时，再补对应先修，不用在入门阶段提前学习全部基础设施。

| 系列 | 先看哪里 | 主要阅读路径 |
|---|---|---|
| [从零手写 Agent](from-scratch/README.md) | 00–04：裸 HTTP 请求、工具说明书、执行器与循环 | 循环 → 流式与结构化 → 记忆与检索 → 规划与拆分 → 审批、稳定性、评测 → 自己的框架 |
| [LangChain / LangGraph](langchain/README.md) | 00–05：模型消息、工具调用与第一个 Agent | 手写循环 → 框架封装 → RAG → 编排 → 评测 |
| [企业采购助手](enterprise-lab/README.md) | 00：让模型请求一次真实的本地查询 | 查库存 → 报价 → 检索制度 → 审批 → 并行协作 |
| [Agent 观测 · Langfuse](observability/README.md) | 01：杭州明天要带伞吗 | IP 部署 → SDK 上报 → Observation 分析 → 同题回归 |
| [漫剧工坊（项目实战）](comic-studio/README.md) | 00：一句话跑出一条 MP4 | 数据契约 → 并行与 reducer → 子图 → 质量闭环 → 审核令牌 → 断点续跑 → 成片 |
| [Claude Agent SDK](claude-agent-sdk/README.md) | 00–04：配置、消息流、规则与权限 | 工具 → MCP → hooks → 审批 → 会话 → 子 Agent |

「从零手写」不装任何第三方库，只用 Node.js 自带的 `fetch`，而且**没有模型 Key 也能跑完 17 课**（自动切换到内置模拟模型，并在课程里明确标注）。它和框架系列不是替代关系：先手写一遍，再读框架，你看的就是「框架替我管了什么」，而不是「这个参数是什么意思」。

LangChain 是社区框架系列；Claude SDK 是厂商系列。使用 LangChain 调用某个厂商的模型，不等于学习该厂商的 Agent SDK。当前没有独立 GPT / OpenAI Agent SDK 系列；未来新增时放在这里独立成系列，不能用兼容接口课程冒充。

**系列中的 MCP、RAG、编排课程仍归该系列所有**。例如 LangChain 第 23 课讲自己的 MCP 适配器；Claude 第 06 课讲该 SDK 的 MCP 接入；独立 [MCP 系列](../04_mcp/README.md)讲协议与 Server/Client。主题相同不代表参数、权限和功能完全一样。

从仓库根目录运行：

```bash
npm run lesson -- scratch       # 列出「从零手写」系列
npm run lesson -- scratch 04    # 20 行写出 Agent 循环
npm run lesson -- langchain     # 列出 LangChain 系列
npm run lesson -- langchain 04  # 手写工具循环
npm run lesson -- claude        # 列出 Claude 系列
npm run lesson -- enterprise 00 # 离线查库存，加 --live 调用 DeepSeek
npm run lesson -- observe 01    # 观测课导言，第 3 课起需安装独立依赖
npm run lesson -- comic 00      # 项目实战：一句话做成一条 MP4
```

「漫剧工坊」是**项目实战**，不是又一个框架系列：它用 LangGraph 把一条 AIGC 生产线真的交付出来 —— 数据契约、Send 扇出、子图、有界质量闭环、字节级审核令牌、断点续跑、成片安全校验。建议学完 LangChain 09–12（图编排与人工审核）之后再进来。它同样不需要模型 Key。

想弄清原理的读者先走「从零手写 00–04」，再选一个框架系列；只想尽快搭出产品的读者可以直接从 LangChain 00 开始，遇到「为什么」再回来。完成一条线再比较另一条，避免同时记两套 API。熟悉 Node.js 的读者可以对比两个系列中工具声明、消息事件和权限控制的实现。

完成标准：能区分“模型想调用工具”和“程序真的执行工具”；能解释为何需要限制循环次数、检查参数以及确认高影响操作。

[总路线](../README.md)
