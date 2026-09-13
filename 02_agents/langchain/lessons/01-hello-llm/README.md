# 第 01 课 · Hello LLM：日常通知改写助手 📝

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 01`。先看输入和输出，再读原理与源码。
> **先理解**：像请同学把集合信息整理成通知：先给原话，再补上规则，观察信息有没有丢失。


> 阶段一 · 基础 ｜ 预计 20 分钟 ｜ `npm run lesson 01`

## 你将学会

- 用 LangChain 连接**任何** OpenAI 兼容的模型服务（DeepSeek / Kimi / 智谱 / OpenAI……）
- 消息的三种角色：`system` / `user`（human）/ `assistant`（ai）
- `temperature` 参数如何影响模型的「性格」

## 一、为什么换服务商只用改 .env？

各家模型服务商几乎都实现了 OpenAI 定义的接口格式（`/v1/chat/completions`），这叫 **OpenAI 兼容接口**。LangChain 的 `ChatOpenAI` 类允许自定义 `baseURL`，于是：

```js
import { ChatOpenAI } from "@langchain/openai";

const model = new ChatOpenAI({
  model: "deepseek-chat",
  apiKey: "sk-...",
  configuration: { baseURL: "https://api.deepseek.com/v1" }, // ← 换服务商只改这里
});
```

本教程把这段封装在了 [lib/llm.js](../../../../lib/llm.js)，每课直接 `getModel()` 拿模型。**这就是 LangChain 的第一重价值：统一接口，随时换模型。**

## 二、消息的三种角色（重要！）

发给 LLM 的不是一句话，而是一个**消息数组**，每条消息有角色：

| 角色 | 谁说的 | 用途 |
|---|---|---|
| `system` | 开发者（你） | 设定人设、规则、边界。模型会最优先遵守 |
| `user` | 用户 | 用户的输入 |
| `assistant` | 模型自己 | 模型之前的回复（多轮对话时要带上） |

```js
const messages = [
  { role: "system", content: "你是班级通知助手，保留时间地点，不编造信息" },
  { role: "user", content: "请改写：明天下午三点在图书馆门口集合，带借书证。" },
];
const res = await model.invoke(messages);
console.log(res.content);
```

> LangChain 也提供类的写法：`new SystemMessage("...")`、`new HumanMessage("...")`。两种写法完全等价，本教程主要用对象写法（更像原生 API，方便你以后看懂任何代码）。

## 三、temperature：模型的「放飞程度」

- `temperature: 0` → 保守、稳定、每次几乎一样（适合：提取信息、写代码、当裁判）
- `temperature: 1.3` → 天马行空、每次不同（适合：写文案、头脑风暴）

跑一下 `main.js`，你会看到同一个问题在两种温度下的回答对比。

## 四、代码里值得注意的细节

- `model.invoke(...)` 返回的是 `AIMessage` 对象，文字在 `.content` 里，另外还有 `usage_metadata`（本次消耗多少 token —— 费用还取决于模型单价）。
- 传给 `invoke` 的可以是字符串（自动当成 user 消息）、也可以是消息数组。正式写法永远用数组。

## 五、练习题 📝

1. 把系统提示改成「面向家长的通知助手，语气礼貌，信息准确」，观察输出变化 —— 体会 system 角色的威力。
2. 把 temperature 改成 `2` 跑几次（有的服务商上限 2），看看模型会胡言乱语到什么程度。
3. 打印 `res.usage_metadata`，算一算这次对话花了多少 token。

---

👉 下一课：`npm run lesson 02` —— 提示词模板与流式输出（打字机效果）。
