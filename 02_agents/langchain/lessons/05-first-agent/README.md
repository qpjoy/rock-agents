# 第 05 课 · 第一个真正的 Agent：全能小助手 🤖

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 05`。先看输入和输出，再读原理与源码。
> **先理解**：像给办事助手一组工具，让它根据当前需求选择；观察每一步是否确实需要工具。


> 阶段一 · 基础 ｜ 预计 20 分钟 ｜ `npm run lesson 05`

## 你将学会

- 用 `createAgent`（LangChain 1.x 的旗舰 API）一行创建 Agent
- ReAct 模式：Reason（想）→ Act（做）→ Observe（看）的循环
- Agent 的输入输出约定：`{ messages: [...] }`

## 一、从 12 行循环到 1 行 API

上一课你手写的循环，官方帮你封装好了：

```js
import { createAgent } from "langchain";

const agent = createAgent({
  model,                                   // 哪个模型当大脑
  tools: [rollDice, getTime, calculator],  // 有哪些手脚
  systemPrompt: "你是全能小助手……",         // 人设与规则
});

const result = await agent.invoke({
  messages: [{ role: "user", content: "帮我算 (3+5)*7 再掷个骰子" }],
});
console.log(result.messages.at(-1).content); // 最后一条 = 最终回答
```

因为你亲手写过第 04 课的循环，现在你**确切地知道** `createAgent` 内部在干什么：还是那个 while 循环，只是加上了生产级配菜（状态管理、流式、持久化、中间件……它底层就是一个 LangGraph 图）。

## 二、ReAct：Agent 的思考模式

`createAgent` 实现的是经典的 **ReAct**（Reason + Act）模式：

```
用户问题
   ↓
🧠 Reason：我需要先算数学 → 🔧 Act：调 calculator → 👀 Observe：得到 56
   ↓
🧠 Reason：还要掷骰子 → 🔧 Act：调 roll_dice → 👀 Observe：得到 13
   ↓
🧠 Reason：信息齐了 → ✅ 输出最终回答
```

关键点：**每一步做什么，是模型自己临场决定的**，不是你写死的流程。这是 Agent 和传统程序的本质区别 —— 你给能力和目标，它自己规划路径。

## 三、输入输出约定（记住这个形状）

Agent 的输入输出都是 `{ messages: [...] }`：

- 输入：至少一条 user 消息
- 输出：**完整的消息历史**（含中间的工具调用轨迹），最终回答在 `result.messages.at(-1).content`

`main.js` 里我们把整条轨迹打印了出来 —— 你会看到和第 04 课手写循环一模一样的过程，验证「里面就是那个循环」。

## 四、什么时候手写循环，什么时候用 createAgent？

| 场景 | 选择 |
|---|---|
| 单个 Agent + 一堆工具，自由发挥 | `createAgent`，别重复造轮子 |
| 需要精确控制流程（先 A 后 B，条件分支，人工审批） | LangGraph 自己画图（第 09 课起） |
| 学习/调试/魔改 | 手写循环，一切透明 |

## 五、练习题 📝

1. 给 Agent 加一个 `search_menu` 工具（返回写死的菜单字符串），问它「有什么适合减肥的菜？」—— 恭喜，你做出了一个最小客服 Agent。
2. 故意问一个不需要任何工具的问题（如「你好」），观察 Agent 直接回答、一次工具都不调 —— 体会「模型自己决定」。
3. 把 `systemPrompt` 里加一条「回答前必须先报当前时间」，观察行为变化。

---

👉 下一课：`npm run lesson 06` —— 给 Agent 装上记忆，让它记住你是谁。
