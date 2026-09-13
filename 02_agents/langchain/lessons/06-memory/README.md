# 第 06 课 · 记忆：金鱼与大象 🐠🐘

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 06`。先看输入和输出，再读原理与源码。
> **先理解**：像客服接班时查看同一位用户的聊天记录；换一个会话编号应当分开记录。


> 阶段二 · 记忆与知识 ｜ 预计 20 分钟 ｜ `npm run lesson 06`

## 你将学会

- 为什么 LLM 是「金鱼」：每次调用都完全失忆
- 记忆的本质：**把历史消息重新发一遍**
- `checkpointer` + `thread_id`：LangGraph 的官方记忆方案（多用户会话隔离）

## 一、残酷真相：模型根本不记得你

HTTP 是无状态的，LLM API 也是。你上一次调用说过什么，这一次它**完全不知道**。ChatGPT 网页看起来「记得」你，是因为它的后端**每次都把整段历史对话重新发给模型**。

所以「记忆」没有任何魔法，就一句话：

> **所谓多轮对话，就是把 messages 数组越攒越长，每次全量重发。**

`main.js` 第 1 步会先演示「金鱼模式」：告诉模型你叫什么，下一次调用问它「我叫什么」——它一脸懵。

## 二、官方方案：checkpointer + thread_id

手动攒数组当然可以（你完全有能力写出来），但生产中有更体面的方案。给 `createAgent` 加一个 `checkpointer`：

```js
import { MemorySaver } from "@langchain/langgraph";

const agent = createAgent({
  model, tools,
  checkpointer: new MemorySaver(), // 记忆存储器（内存版）
});

// 关键：每次调用带上 thread_id（会话编号）
await agent.invoke(
  { messages: [{ role: "user", content: "我叫阿岩，程序员" }] },
  { configurable: { thread_id: "user-42" } },
);
await agent.invoke(
  { messages: [{ role: "user", content: "我叫什么？做什么的？" }] },
  { configurable: { thread_id: "user-42" } },  // 同一个 thread → 它记得！
);
```

工作原理：每次调用后，checkpointer 把该 `thread_id` 的完整状态（消息历史）存起来；下次同一个 `thread_id` 进来，先取出历史拼在前面。**`thread_id` 就像浏览器里的 session id** —— 换一个 id 就是全新的对话，天然实现多用户隔离。

## 三、生产要点（先知道，用到再深挖）

- `MemorySaver` 存在内存里，进程重启就没了。生产换成数据库版 checkpointer（如 `@langchain/langgraph-checkpoint-postgres`），**代码一行不用改**，换个实现类而已。
- 历史越长 token 越贵、模型也会「分心」。常见对策：裁剪（只留最近 N 条）、摘要（把旧对话总结成一段话）。LangChain 1.x 提供了现成的中间件做这件事。
- 「短期记忆」（本课，会话内）之外还有「长期记忆」（跨会话记住用户偏好），思路是把重要事实存进数据库/向量库 —— 学完下一课 RAG 你就知道怎么做了。

## 四、练习题 📝

1. 在 `main.js` 里再开一个 `thread_id: "user-99"` 问「我叫什么」，验证会话隔离。
2. 用你第 04 课的功力，**不用 checkpointer**，手动攒 messages 数组实现同样效果 —— 你会更深刻理解 checkpointer 帮你省了什么。
3. 思考：如果对话到 1000 轮，每次全量重发有什么问题？你会怎么设计裁剪策略？

---

👉 下一课：`npm run lesson 07` —— RAG：给模型外挂一个知识库。
