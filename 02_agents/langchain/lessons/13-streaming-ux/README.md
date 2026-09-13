# 第 13 课 · 流式与用户体验：会直播的 Agent 📡

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 13`。先看输入和输出，再读原理与源码。
> **先理解**：像看外卖进度：知道正在接单还是配送；步骤进度与逐字输出是两种不同的信息。


> 阶段四 · 实战 ｜ 预计 25 分钟 ｜ `npm run lesson 13`

## 你将学会

- Agent/图 的三种流式模式：`values` / `updates` / `messages`
- 怎么做出「正在调用工具…✓ 完成」这种**过程可见**的产品体验
- 前端同学的主场：把这些流对接到你的 UI

## 一、Agent 最大的产品问题：黑盒等待

一个 Agent 任务可能要跑 30 秒（调 3 次工具 + 生成长文）。用户盯着转圈 30 秒 = 用户流失。看看优秀产品怎么做的（ChatGPT / Perplexity / Claude）：

- 「🔍 正在搜索…」「📖 正在阅读 3 个网页…」—— **步骤级进度**
- 最终回答一个字一个字蹦出来 —— **token 级流式**

这两种体验，分别对应 LangGraph 的两种流式模式。

## 二、三种 streamMode

```js
const stream = await agent.stream({ messages: [...] }, { streamMode: "updates" });
for await (const chunk of stream) { ... }
```

| 模式 | 每个 chunk 是什么 | 拿来做什么 |
|---|---|---|
| `values` | 每步之后的**完整状态** | 调试、想随时看全量的场景 |
| `updates` | 每个节点完成后的**增量** | **步骤级进度条**（「工具调用中…」） |
| `messages` | LLM 吐出的 **token 碎片** `[chunk, metadata]` | **打字机效果** |

可以同时要多种：`streamMode: ["updates", "messages"]`，chunk 会带上模式标签。

## 三、对接前端（你的主场）

Node 后端拿到这些异步迭代器后，转成 **SSE** 推给浏览器就行：

```js
// Express 伪代码
app.post("/chat", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  const stream = await agent.stream(input, { streamMode: ["updates", "messages"] });
  for await (const [mode, chunk] of stream) {
    res.write(`data: ${JSON.stringify({ mode, chunk })}\n\n`);
  }
  res.end();
});
```

前端用 `EventSource` 或 `fetch` + `ReadableStream` 消费 —— 你现有的前端技能直接复用。**「Agent 后端 + 流式前端」是当下最抢手的全栈技能组合。**

## 四、练习题 📝

1. 把 `main.js` 的 streamMode 换成 `values`，对比输出，理解「全量 vs 增量」。
2. 统计一次 Agent 运行总共流出了多少个 token 碎片。
3. 大作业（强烈推荐）：用 Express + SSE 把第 08 课的火锅客服做成网页版 —— 检索时显示「翻菜单中…」，回答打字机输出。做完这个你就是全栈 AI 工程师了。

---

👉 下一课：`npm run lesson 14` —— 毕业设计：深度研究助理（全部知识大合体）。
