# 第 09 课 · LangGraph 基础：深夜食堂流水线 🍜

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 09`。先看输入和输出，再读原理与源码。
> **先理解**：像食堂出餐：准备食材、烹饪、装盘；编排就是定义步骤、交接的数据和下一步。


> 阶段三 · LangGraph 编排 ｜ 预计 30 分钟 ｜ `npm run lesson 09`

## 你将学会

- LangGraph 的三大件：**State（状态）、Node（节点）、Edge（边）**
- 用 `StateGraph` 画出你的第一张流程图
- 为什么复杂 Agent 系统都用「图」来编排

## 一、为什么需要 LangGraph？

`createAgent` 是「模型自由发挥」—— 适合开放任务。但真实业务常常需要**确定性的流程**：

- 先分类，再根据类别走不同分支
- 某一步必须人工审批
- A 和 B 可以并行，都完成后再做 C

这些用 if/else 面条代码也能写，但很快会失控。LangGraph 把流程建模成**图**：每一步是节点，走向是边，数据是流经全图的状态。**它就是「后端工作流引擎」+「前端 Redux」的合体**：

| LangGraph 概念 | 前端类比 |
|---|---|
| State | Redux 的 store（全局状态） |
| Node | reducer / 处理函数：`(state) => 部分新state` |
| Edge | 路由：决定下一个执行哪个节点 |

## 二、三大件详解

### State：流经全图的数据

```js
import { Annotation } from "@langchain/langgraph";

const OrderState = Annotation.Root({
  dish: Annotation(),        // 菜名
  steps: Annotation({        // 制作日志：数组，每步往里追加
    reducer: (prev, next) => prev.concat(next), // 合并策略（像 Redux 的 reducer！）
    default: () => [],
  }),
});
```

`reducer` 定义「节点返回的新值如何并入旧状态」。默认是覆盖；数组常用拼接 —— 这正是 `MessagesAnnotation` 的实现方式（消息越拼越长，你在第 06 课已经见过它的效果）。

### Node：干活的函数

```js
// 节点 = 接收当前状态，返回「状态的增量」（不用返回完整状态！）
async function cook(state) {
  return { steps: [`🔥 ${state.dish} 下锅爆炒`] };
}
```

节点内部想干嘛都行：调 LLM、查数据库、发 HTTP 请求，或者纯计算。**LLM 只是节点里的一种工具而已** —— 这是 LangGraph 的解放性认知。

### Edge：连线

```js
const graph = new StateGraph(OrderState)
  .addNode("take_order", takeOrder)
  .addNode("cook", cook)
  .addNode("serve", serve)
  .addEdge(START, "take_order")  // 从起点开始
  .addEdge("take_order", "cook")
  .addEdge("cook", "serve")
  .addEdge("serve", END)         // 到终点结束
  .compile();                    // 编译成可执行对象

await graph.invoke({ dish: "蛋炒饭" });
```

`compile()` 之后的图和模型一样有 `.invoke()` / `.stream()` —— LangChain 全家桶的接口是统一的（这个统一接口叫 Runnable）。

## 三、彩蛋：你早就用过 LangGraph 了

第 05 课的 `createAgent` 返回的就是一张编译好的图：`模型节点 ⇄ 工具节点` 的双人舞，加一条条件边（有 tool_calls 去工具节点，没有就 END）。下一课你将亲手画出这种条件边。

## 四、练习题 📝

1. 在 cook 和 serve 之间加一个「尝味道」节点。
2. 把某个节点改成 LLM 节点（参考 main.js 第 3 步的诗人节点）。
3. 用 `graph.stream()` 代替 `invoke()`，观察每个节点执行完的状态快照（提示：`for await (const chunk of await graph.stream(...))`）。

---

👉 下一课：`npm run lesson 10` —— 条件边：让图学会「看情况走」。
