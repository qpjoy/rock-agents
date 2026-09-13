# 第 10 课 · 条件路由：客服分诊台 🚦

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 10`。先看输入和输出，再读原理与源码。
> **先理解**：像服务台先问来办什么事，再分到对应窗口；分类结果决定流程分支。


> 阶段三 · LangGraph 编排 ｜ 预计 25 分钟 ｜ `npm run lesson 10`

## 你将学会

- `addConditionalEdges`：让图「看情况走」
- **路由函数**：读状态 → 返回下一个节点的名字
- 经典架构模式：**分诊（triage）**—— 先分类，再分流

## 一、场景：一个客服入口，三种业务

用户发来一句话，可能是：要退款（严肃！走流程）、报 bug（转技术）、纯闲聊（陪聊）。这就是**分诊模式** —— 几乎所有严肃的对话产品第一步都是它：

```
                       ┌─► refund（退款专员：语气正式，按政策办事）
START ─► classify ─────┼─► tech（技术支持：先给排查步骤）
       （LLM 分类）     └─► chat（闲聊陪伴：轻松幽默）
                                └──────► END
```

## 二、条件边怎么写

普通边是写死的一条线，条件边是一个**路由函数**：

```js
const graph = new StateGraph(TicketState)
  .addNode("classify", classify)
  .addNode("refund", refund)
  .addNode("tech", tech)
  .addNode("chat", chat)
  .addEdge(START, "classify")
  .addConditionalEdges(
    "classify",                      // 从这个节点出来后…
    (state) => state.category,       // 路由函数：返回下一个节点的名字
    ["refund", "tech", "chat"],      // 可能去的节点（可选参数，利于画图和类型检查）
  )
  .addEdge("refund", END)
  .addEdge("tech", END)
  .addEdge("chat", END)
  .compile();
```

**路由函数本身不干活、不改状态，只指路。** 干活的是节点。

## 三、点睛之笔：用结构化输出做分类

classify 节点怎么知道类别？用第 03 课的 `withStructuredOutput`：

```js
const Classification = z.object({
  category: z.enum(["refund", "tech", "chat"]).describe("工单类别"),
  urgency: z.number().min(1).max(5).describe("紧急程度"),
});
const res = await model.withStructuredOutput(Classification).invoke(...);
return { category: res.category, urgency: res.urgency };
```

`z.enum` 保证类别只会是三者之一 —— 路由函数永远不会拿到意外值。**第 03 课（结构化输出）+ 本课（条件边）= 「LLM 当裁判，图来分流」**，这个组合你以后会用一百次。

## 四、和 createAgent 的对比（重要的架构直觉）

| | createAgent（自由发挥） | LangGraph 显式路由（本课） |
|---|---|---|
| 流程 | 模型临场决定 | 你画的图说了算 |
| 可预测性 | 低（每次路径可能不同） | 高（分支穷举可测试） |
| 适合 | 开放任务、工具丰富 | 业务流程、合规要求、可控性优先 |

真实系统常常是混合体：**外层用图控大流程，某些节点内部塞一个自由发挥的 Agent。**（第 12 课就是这么干的）

## 五、练习题 📝

1. 加一个 `complaint`（投诉）类别和节点，要求语气「诚恳道歉 + 承诺 24 小时内回复」。
2. 让 urgency ≥ 4 的工单，不管什么类别都先经过一个 `alert` 节点（打印「📟 已通知值班经理」）—— 提示：路由函数里写个 if。
3. 思考：为什么不让一个大提示词「你既是退款专员又是技术支持又是陪聊」一把梭？（提示：提示词互相打架、难测试、难分工维护）

---

👉 下一课：`npm run lesson 11` —— 给流程装上「暂停键」：人工审批。
