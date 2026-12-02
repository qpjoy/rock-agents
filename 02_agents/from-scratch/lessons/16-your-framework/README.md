# 第 16 课 · 做成你自己的框架（结业课）

> 阶段：交付 ｜ 先修：[第 15 课](../15-evaluation/README.md) ｜ 命令：`npm run lesson -- scratch 16`

## 要解决的日常问题

前 15 课的零件散在各个 `main.js` 里。现在要把它们装成一个能交给同事用的东西：一个 API、一个命令行工具，以及一份「还缺什么」的清单。

## 先理解：框架的价值不在循环，在三件事

循环本身只有 20 行（第 04 课）。框架真正提供的是：

1. **状态管理**：消息历史、停止条件、预算，谁来记。
2. **扩展点**：日志、审批、追踪、缓存怎么加进去而不改循环。
3. **隔离**：两个 Agent 可以有不同的工具权限，互不污染。

[`lib/rockagent.js`](../../lib/rockagent.js) 一共约 170 行，做的就是这三件事。它有四条设计原则：

- 循环、工具、停止条件必须显式可见，不藏在配置里。
- **扩展点只有一个：中间件。** 日志、审批、预算、追踪、重试全部用它实现。
- 工具注册表按 Agent 隔离，不污染全局。
- **库里不打印东西。** 要展示就通过事件回调，交给调用方决定怎么显示。

最后一条是很多教学项目做不到的：一旦库里有 `console.log`，它就只能用在终端里，没法接 Web、没法接 IM。

## 动手运行

```bash
npm run lesson -- scratch 16
```

五行代码一个 Agent：

```js
const agent = createAgent({
  system: "你是石头电器售后助手小石。",
  tools: ["get_order", "search_knowledge"],
  maxSteps: 6,
});
const { answer } = await agent.run("订单 SR-1024 到哪了？");
```

## 中间件：洋葱模型

```text
A 进入(model)
B 进入(model)
B 退出(model)
A 退出(model)
A 进入(tool)
B 进入(tool)
B 退出(tool)
A 退出(tool)
```

A 包着 B，B 包着真正的调用：进入时 A→B，退出时 B→A。同一套机制同时作用于**模型调用**和**工具执行**（看 `ctx.kind`），所以一个 `withLogging` 就能同时统计两者。

自带的中间件都是前面课程的成果：

| 中间件 | 来自 | 作用 |
|---|---|---|
| `withLogging(log)` | 第 14 课 | 每步耗时和摘要交给你的回调 |
| `withApproval(policy)` | 第 12 课 | 高风险工具过审批，拒绝时返回 `denied` 结果 |
| `withDryRun(enabled)` | 第 12 课 | 非只读工具只报告「将要做什么」 |
| `withRetry({retries})` | 第 13 课 | 只重试模型调用里可重试的错误 |
| `withToolCache()` | 第 07 课 | 只读工具同参数不重复执行 |
| `withTrace(trace)` | 第 14 课 | 写入事件总线，可落盘可回放 |

本机实测：加固版 Agent 在 `issue_refund` 这一步被审批拦住（金额 2399 > 100 元额度），账上没有产生退款，助手改口说「已转主管」。

## 注册你自己的工具

```js
const agent = createAgent({
  system: "你是售后工单助手。",
  tools: [{
    name: "submit_ticket",
    risk: "medium",
    description: "提交一条售后工单。",
    parameters: { /* JSON Schema */ },
    run: (args) => { tickets.push(args); return { ticket: "T-2000", status: "已创建" }; },
  }],
  maxSteps: 4,
});
```

自定义工具和内置工具走**同一套**校验、审批、追踪。这就是「有框架」和「每次重写一遍」的区别 —— 不然你的新工具很容易漏掉参数校验或者绕过审批门。

## 命令行智能体

```bash
node 02_agents/from-scratch/agent.js "订单 SR-1024 到哪了？"
```

```bash
node 02_agents/from-scratch/agent.js "订单 SR-1024 我要退款" --dry-run
```

```bash
node 02_agents/from-scratch/agent.js "订单 SR-1058 延误了给我 30 元补偿券" --auto-limit 100
```

```bash
node 02_agents/from-scratch/agent.js "滤网保修吗" --trace .tmp/trace.jsonl
```

[`agent.js`](../../agent.js) 只有 80 行，把中间件按「预演 → 审批 → 缓存」的顺序串起来，再把事件渲染成终端输出。没配 `.env` 时自动用模拟模型，第一行会标明。

## 结业清单：你自己的智能体还缺什么

| 环节 | 最小可用 | 本系列对应 |
|---|---|---|
| 模型调用 | 一个 `complete()` + 超时 | 第 00、13 课 |
| 上下文 | 按 token 预算裁剪 + 关键事实摘要 | 第 01、07 课 |
| 工具 | Schema + 校验 + 错误回传 + 风险分级 | 第 02、03、12 课 |
| 循环 | 停止条件（轮数 / token / 时间 / 重复） | 第 04、13 课 |
| 体验 | 流式输出 + 结构化结果 | 第 05、06 课 |
| 记忆 | 短期压缩 + 长期事实表 | 第 07、08 课 |
| 知识 | 检索工具 + 引用 + 没依据就拒答 | 第 09 课 |
| 编排 | ReAct / 计划-执行 / 拆分专家 | 第 10、11 课 |
| 安全 | 审批门 + dry-run + 幂等 | 第 12、13 课 |
| 运维 | trace + 回放 + 黄金集回归 | 第 14、15 课 |

**别一开始就全上。** 先把「工具 + 循环 + 停止条件 + 审批」做对，再按线上真实问题逐项加。这个顺序能省掉很多重写。

## 毕业项目：做一个你自己的智能体

1. 把 [`lib/shop.js`](../../lib/shop.js) 换成你自己的业务数据（订单、库存、课程表、服务器列表……随便什么）。
2. 定义 3~5 个工具，其中至少一个是写操作，给它标上 `risk: "high"`。
3. 把知识库换成你自己的文档，确认「问库外问题会拒答」。
4. 写 8 条黄金集用例，其中至少 2 条负例、1 条副作用断言，跑到至少 6 条通过。
5. 用 `--trace` 跑一遍，把 trace 存下来，再用录像带回放一次。

做完这五步，你手上就有一个能解释、能回归、有护栏的智能体 —— 而不是一个「跑起来了」的 demo。

## 接下来去哪

- 想看成熟框架怎么解决同样的问题：[LangChain / LangGraph 系列](../../../langchain/README.md)（状态图、检查点、中断恢复）。
- 想用厂商 SDK 和它的权限机制：[Claude Agent SDK 系列](../../../claude-agent-sdk/README.md)。
- 想把工具做成跨客户端的标准服务：[MCP 系列](../../../../04_mcp/README.md)。
- 想把检索做扎实：[搜索与 RAG 系列](../../../../03_retrieval/search/README.md)。

## 检查理解

1. 框架在循环之外提供了哪三样东西？
2. 中间件为什么能同时作用于模型调用和工具执行？
3. 为什么库代码里不应该有 `console.log`？
4. 上线一个新智能体，你会按什么顺序补齐十个环节？
