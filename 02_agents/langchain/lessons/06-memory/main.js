// 第 06 课 · 记忆：金鱼与大象 🐠🐘
import { createAgent } from "langchain";
import { MemorySaver } from "@langchain/langgraph";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, outro, dim } from "../../../../lib/pretty.js";

banner("🐠", "第 06 课 · 记忆：金鱼与大象");

const model = getModel({ temperature: 0.3 });

// ─────────────────────────────────────────────
step(1, "金鱼模式：没有记忆的两次调用");

user("你好！我叫阿岩，是个前端程序员。");
const r1 = await model.invoke([{ role: "user", content: "你好！我叫阿岩，是个前端程序员。" }]);
ai(r1.content.slice(0, 80) + "…");

user("我叫什么名字？做什么工作的？");
const r2 = await model.invoke([{ role: "user", content: "我叫什么名字？做什么工作的？" }]);
ai(r2.content.slice(0, 100));
tip("看，它完全不记得 —— 每次 API 调用都是一张白纸。HTTP 无状态，LLM 也无状态。");

// ─────────────────────────────────────────────
step(2, "大象模式：checkpointer + thread_id");

const agent = createAgent({
  model,
  tools: [],
  systemPrompt: "你是贴心的助手，回答简洁。",
  checkpointer: new MemorySaver(), // 记忆存储器：自动保存/恢复每个 thread 的消息历史
});

const threadA = { configurable: { thread_id: "user-42" } }; // 会话编号，像 session id

user("你好！我叫阿岩，是个前端程序员。 " + dim("(thread: user-42)"));
const a1 = await agent.invoke({ messages: [{ role: "user", content: "你好！我叫阿岩，是个前端程序员。" }] }, threadA);
ai(a1.messages.at(-1).content.slice(0, 80));

user("我叫什么名字？做什么工作的？ " + dim("(thread: user-42)"));
const a2 = await agent.invoke({ messages: [{ role: "user", content: "我叫什么名字？做什么工作的？" }] }, threadA);
ai(a2.messages.at(-1).content);
tip("同一个 thread_id → checkpointer 自动把历史拼回去 → 它记得！");

// ─────────────────────────────────────────────
step(3, "会话隔离：换个 thread_id 就是陌生人");

const threadB = { configurable: { thread_id: "user-99" } };
user("我叫什么名字？ " + dim("(thread: user-99，新会话)"));
const b1 = await agent.invoke({ messages: [{ role: "user", content: "我叫什么名字？" }] }, threadB);
ai(b1.messages.at(-1).content.slice(0, 100));
tip("user-99 是全新会话，什么都不知道 —— 多用户隔离就这么简单。生产中把 MemorySaver 换成数据库版即可持久化。");

outro(
  [
    "LLM 天生失忆：记忆 = 每次全量重发历史消息",
    "checkpointer 自动存取历史，thread_id 区分会话",
    "换数据库版 checkpointer 即可上生产，业务代码零改动",
  ],
  "07",
);
