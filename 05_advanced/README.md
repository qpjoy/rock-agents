# 05 · 进阶：把多步工作安排清楚

**编排就是安排步骤与交接规则**。像筹备一次班级春游：收集人数 → 判断预算 → 征求老师批准 → 确认方案。有人负责哪一步，资料怎样交接，超预算走哪条路，失败后从哪里继续，都属于编排。

先运行 `npm run lesson -- advanced`。这是纯函数与固定数据的离线流程，不调用模型、不提交订单。再运行 `npm run lesson -- advanced --over-budget`，观察分支怎样改变。

| 术语 | 春游中的对应 | 熟悉 Node.js 后如何理解 |
|---|---|---|
| State（状态） | 人数、预算和审批结果的登记表 | 多步骤共享的数据对象 |
| Node（节点） | 统计人数、制定方案的一步 | 输入状态、输出更新的函数 |
| Edge（边） | 做完这步轮到谁 | 执行顺序或条件分支 |
| Human in the loop（人在流程中） | 老师批准后才继续 | 暂停、保存状态、获得授权后恢复 |
| Multi-agent（多智能体） | 不同岗位分工合作 | 多个独立 Agent 的协调与交接 |

一个固定流程可以不用 Agent；一个 Agent 可以使用多个工具，也不等于多个 Agent。**先用简单函数完成任务，确实需要模型自主选择步骤时再引入 Agent。**

## 在所属技术系列中深入

| 目标 | LangChain / LangGraph 路线 | Claude SDK 路线 |
|---|---|---|
| 多步流程、分支 | [09 图式流程](../02_agents/langchain/lessons/09-langgraph-basics/README.md)、10 条件路由 | SDK 自带执行循环；不把它当作同一套 StateGraph API |
| 人工审核 | [11 暂停与恢复](../02_agents/langchain/lessons/11-human-in-the-loop/README.md)、17 审批中间件 | [08 工具授权](../02_agents/claude-agent-sdk/lessons/08-approval-canusetool/README.md) |
| 多人分工 | [12 多 Agent](../02_agents/langchain/lessons/12-multi-agent/README.md) | [10 子 Agent](../02_agents/claude-agent-sdk/lessons/10-subagents/README.md) |
| 稳定性与交付 | 15–18 中间件、护栏、记忆；[24 评测与服务](../02_agents/langchain/lessons/24-eval-and-serve/README.md) | 07 hooks、09 会话；[11 综合案例](../02_agents/claude-agent-sdk/lessons/11-capstone/README.md) |

表格用于对照概念，不承诺两套技术拥有等价功能。实际参数和行为以各系列源码及所安装版本为准。

完成标准：画出一个工作流程，并说明超预算、被拒绝、执行失败分别怎么处理；能解释谁有权恢复流程。源码练习：比较本目录的固定分支与 LangGraph 的状态更新，再比较 Claude 工具授权回调；不要直接互抄 API。

[总路线](../README.md)
