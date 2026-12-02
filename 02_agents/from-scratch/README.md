# 从零手写 Agent（17 课）

> 不用任何框架，只用 Node.js 自带的 `fetch`，把 Agent 的每一个环节自己写一遍 —— 最后装成你自己的框架和命令行智能体。

## 这个系列解决什么问题

你能用 LangChain 跑通一个 Agent，但说不清：

- 工具调用到底是谁执行的？模型为什么不会自己停？
- 对话越长越贵，贵在哪？裁剪为什么会让它答错？
- 为什么它敢直接退款 2399 元？护栏应该加在哪一层？
- 线上答错了，怎么复现、怎么证明改好了？

这个系列不教框架，教**原理和工程护栏**。17 课，每课一个可运行的实验、一张实测数字表。读完你能自己写一个 Agent 框架，也能读懂任何框架的源码。

## 零配置也能跑完

| 情况 | 行为 |
|---|---|
| 配好了根目录 `.env` | 用真实模型（任何 OpenAI 兼容服务） |
| 没配 `.env`，或设了 `ROCK_MOCK=1` | 自动用内置模拟模型 [`lib/minillm.js`](lib/minillm.js)，课程第一行会标明 |

模拟模型 MiniLLM 是一台按关键词走的状态机：**报文形状是真的**（`tool_calls`、`usage`、SSE 分片都和真实接口一致），**语言能力是假的**。它让你在没有 Key 的时候也能看清每个环节；想体验真实模型的不确定性，按 [00 起步](../../00_start/README.md) 配好 `.env` 即可，课程代码一个字都不用改。

```bash
npm run lesson -- scratch        # 列出全部课程
npm run lesson -- scratch 00     # 第一课
node 02_agents/from-scratch/agent.js "订单 SR-1024 到哪了？"   # 结业成果：命令行智能体
```

## 课程地图

| # | 课程 | 一句话 |
|---|---|---|
| 00 | [一次裸请求](lessons/00-first-call/README.md) | 模型接口就是一次 POST；它不记得任何事 |
| 01 | [上下文就是一切](lessons/01-context/README.md) | 同一个问题，裁剪方式不同，答案不同 |
| 02 | [工具说明书](lessons/02-tool-schema/README.md) | 模型只会「说要调用」，执行永远在你的程序里 |
| 03 | [工具执行器](lessons/03-tool-runtime/README.md) | 三道闸：注册表、Schema、超时；错误要交回模型 |
| 04 | [20 行写出 Agent 循环](lessons/04-agent-loop/README.md) | 模型 + 工具 + 停止条件，就是 Agent |
| 05 | [流式输出](lessons/05-streaming/README.md) | 手写 SSE 解析器，处理分片和 `[DONE]` |
| 06 | [结构化输出](lessons/06-structured-output/README.md) | 三级降级 + 字段校验 + 修复重试 |
| 07 | [短期记忆](lessons/07-short-memory/README.md) | 窗口、摘要与一张 token 账单 |
| 08 | [长期记忆](lessons/08-long-memory/README.md) | 跨会话记事实，不是记聊天记录 |
| 09 | [检索工具](lessons/09-retrieval-tool/README.md) | 有依据才回答；分数高≠能回答 |
| 10 | [规划](lessons/10-planning/README.md) | ReAct、计划-执行与重规划的代价对比 |
| 11 | [子 Agent 与主管](lessons/11-multi-agent/README.md) | 拆分是为了办对，不是为了省钱 |
| 12 | [人在回路](lessons/12-approval/README.md) | 风险分级、审批门、dry-run、暂停恢复 |
| 13 | [稳](lessons/13-reliability/README.md) | 重试、熔断、预算守卫、幂等 |
| 14 | [可观测性](lessons/14-observability/README.md) | trace、落盘、录像带回放 |
| 15 | [评测](lessons/15-evaluation/README.md) | 黄金集、轨迹打分、回归门槛 |
| 16 | [做成你自己的框架](lessons/16-your-framework/README.md) | `createAgent()` + 中间件 + CLI + 毕业项目 |

学习节奏建议：00~04 一口气读完（这是地基），05~09 各自独立可按需，10~16 建议按顺序，因为后面几课都在给前面的循环加护栏。

## 共用代码

| 文件 | 作用 | 第几课开始读 |
|---|---|---|
| [`lib/model.js`](lib/model.js) | 唯一的模型入口：真实后端 / 模拟后端 + token 账本 | 00 |
| [`lib/minillm.js`](lib/minillm.js) | 内置模拟模型（关键词状态机，产出真实报文结构） | 00 |
| [`lib/tokens.js`](lib/tokens.js) | token 粗略估算（只用于比较，不是计费依据） | 01 |
| [`lib/tools.js`](lib/tools.js) | 工具箱：说明书 + 实现 + 执行器（校验/超时/审批/dry-run） | 02 |
| [`lib/validate.js`](lib/validate.js) | 手写 60 行 JSON Schema 校验器 | 03 |
| [`lib/loop.js`](lib/loop.js) | 教学版 Agent 循环（带钩子和预算） | 04 |
| [`lib/sse.js`](lib/sse.js) | SSE 解析与消息聚合 | 05 |
| [`lib/retrieve.js`](lib/retrieve.js) | 零依赖 BM25 检索 | 09 |
| [`lib/trace.js`](lib/trace.js) | 事件总线 + 录像带回放 | 14 |
| [`lib/rockagent.js`](lib/rockagent.js) | 结业成果：`createAgent()` + 六个中间件 | 16 |
| [`lib/shop.js`](lib/shop.js) | 「石头电器」售后业务层（订单、政策、预约、退款） | 全系列 |
| [`agent.js`](agent.js) | 命令行智能体 | 16 |

业务场景贯穿 17 课：石头电器的售后助手「小石」，有 3 个订单、6 条政策条款、7 个工具（其中 2 个高风险）。每课换的是技术，不是数据 —— 这样你能直接横向比较。

## 和其他系列的关系

| 系列 | 它解决什么 | 什么时候去 |
|---|---|---|
| 本系列 | 原理和护栏，自己写一遍 | 想知道「为什么」 |
| [LangChain / LangGraph](../langchain/README.md) | 成熟框架的状态图、检查点、中断恢复 | 想快速搭产品 |
| [Claude Agent SDK](../claude-agent-sdk/README.md) | 厂商 SDK 的会话与权限机制 | 用 Claude 系模型 |
| [MCP 协议](../../04_mcp/README.md) | 把工具做成跨客户端的标准服务 | 工具要给多个客户端用 |
| [搜索与 RAG](../../03_retrieval/search/README.md) | 检索本身的原理与工程 | 第 09 课不够用时 |

**先手写一遍，再用框架** —— 这样你读框架文档时看的是「它替我管了什么」，而不是「这个参数是什么意思」。

## 真实模型上的实测差异

17 课全部用 DeepSeek（思考模型，OpenAI 兼容接口）真实跑过一遍。模拟模型和真实模型的差异本身就是教材，下面这些坑已经写进对应课程：

| 现象 | 哪一课 | 为什么重要 |
|---|---|---|
| `tool_calls` 不给结果，接口直接 **HTTP 400** 拒收 | 02 | 协议规定每个 `tool_call_id` 必须有一条 `role:"tool"` 回应；模拟模型宽松，真实接口不宽松 |
| 手写 assistant 消息被拒：**`reasoning_content` 必须原样回传** | 03 | 历史里的 assistant 消息要用接口返回的那条，别自己拼 |
| `content` 是 `""` 而不是 `null`，还多一个非标准字段 | 02 | 别用 `=== null` 判断「有没有正文」 |
| 模型第一次就把 `1024` 补成 `SR-1024`，纠错演示自然不触发 | 03 | 课程代码不能假设模型一定会犯错 |
| 模型不知道今天几号，于是不预约、改成反问用户 | 08、11 | 日期这类事实必须由程序写进 system |
| 不列出可用工具，重规划就编出七个**不存在的工具名** | 10 | 计划和工具参数一样不可信，执行前必须对注册表校验 |
| 首字延迟 **2.4 秒**（思考模型），模拟模型只有 12 毫秒 | 05 | 流式的 KPI 是首字延迟，不同模型差两个数量级 |
| 本地 token 估算比接口 `usage` 高出三到四成（中文） | 01、07 | 估算只能比大小，计费看 `usage` |
| 模型自己不肯退款，看起来「很安全」 | 04、12 | 安全来自审批门和 dry-run，不是模型的脾气；换个措辞它就退了 |

因为这些差异，课程里的结论**不再写死**：通过率、是否办成、哪条用例不过，都按本次真实跑出来的结果打印。所以你在自己的模型上跑，看到的结论可能和 README 里的数字不同 —— 这是对的，评测的意义就在这里（第 15 课）。

## 诚实边界

- 课程里所有数字都来自真实运行：README 里的表格默认取模拟模型那次（可复现），真实模型的实测结论写在上一节。它们能说明**趋势和量级**，不是你的机器、你的模型上的精确值。
- token 多数是本地估算（[`lib/tokens.js`](lib/tokens.js)），准确值看接口返回的 `usage`。课程里会标明哪个是估算。
- 模拟模型能验证流程、报文、守卫和轨迹，**不能**验证语言质量和推理能力。那部分必须配真实模型。
- 本系列的实现是教学级：够小、够看得懂、能跑。上生产前请换掉手写校验器（用 zod/ajv）、加上真正的持久化和鉴权。
