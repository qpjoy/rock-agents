# 第 04 课 · 手写工具调用循环：骰子仙人 🎲

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 04`。先看输入和输出，再读原理与源码。
> **先理解**：像让助手使用计算器：助手说出要做的运算，真正按键的是程序，结果还要交回助手。


> 阶段一 · 基础 ｜ 预计 30 分钟 ｜ `npm run lesson 04` ｜ **全教程最重要的一课**

## 你将学会

- 用 `tool()` 定义一个模型可调用的工具
- **亲手写出 Agent 的核心循环**（while + 调工具 + 塞结果）
- 彻底理解：模型「调用工具」时到底发生了什么

## 一、先破除一个误解

模型**不能**执行任何代码。所谓「模型调用工具」，真相是：

1. 你告诉模型：「你有这些工具可用，这是它们的参数说明」（就是上一课的 JSON Schema！）
2. 模型觉得需要时，**输出一段 JSON**：「我想调用 `roll_dice`，参数是 `{sides: 20}`」
3. **你的代码**看到这段 JSON，真正去执行函数，把结果作为一条 `tool` 消息塞回对话
4. 模型看到结果，继续思考……直到它不再要求调用工具，输出最终回答

模型自始至终只是在**说话**，干活的一直是你的代码。这就是 tool calling 的全部真相。

## 二、定义一个工具

```js
import { tool } from "@langchain/core/tools";
import { z } from "zod";

const rollDice = tool(
  async ({ sides }) => String(1 + Math.floor(Math.random() * sides)), // 真正干活的函数
  {
    name: "roll_dice",
    description: "掷一个骰子，返回 1 到 sides 之间的随机整数", // 给模型看的说明
    schema: z.object({ sides: z.number().describe("骰子的面数，如 6 或 20") }),
  },
);
```

三要素：**name**（模型用名字点菜）、**description**（模型靠它判断何时用）、**schema**（参数结构，还是 zod！）。

## 三、绑定工具 + 手写循环（本课核心）

```js
const modelWithTools = model.bindTools([rollDice]);

const messages = [{ role: "user", content: "掷 2 个 20 面骰，告诉我总和" }];

while (true) {
  const res = await modelWithTools.invoke(messages);
  messages.push(res);                                  // 模型的回复要留在历史里
  if (!res.tool_calls || res.tool_calls.length === 0) {
    break;                                             // 不调工具了 = 任务完成
  }
  for (const call of res.tool_calls) {
    const result = await rollDice.invoke(call);        // 真正执行！
    messages.push(result);                             // 结果塞回对话（ToolMessage）
  }
}
```

**这 12 行就是所有 Agent 框架的心脏。** LangChain 的 `createAgent`、各种酷炫的 Agent 产品，内核都是这个循环 —— 区别只在于状态管理、错误重试、流式、持久化这些工程配菜。

## 四、跑起来你会看到什么

`main.js` 打印了循环的每一轮：模型先要求掷第一个骰子 → 拿到结果 → 又要求掷第二个 → 拿到结果 → 心算总和 → 输出最终回答。（有的模型会一次并行要求掷两个 —— 注意 `tool_calls` 是个**数组**！）

## 五、练习题 📝

1. 加一个 `get_time` 工具（返回 `new Date().toLocaleString()`），问模型「现在几点？掷个骰子决定我今晚吃什么，1=火锅 2=烧烤…」，观察它连续调用两个工具。
2. 把工具的 `description` 改成模糊的「一个工具」，看看模型还会正确使用吗？—— 体会 description 就是工具的「简历」。
3. 思考：如果工具执行报错了怎么办？试着把错误信息作为工具结果塞回去，看模型如何应对。（生产级 Agent 都这么做：让模型自己看到错误并重试）

---

👉 下一课：`npm run lesson 05` —— 用官方 `createAgent` 一行搞定这个循环。你已经知道它肚子里是什么了！
