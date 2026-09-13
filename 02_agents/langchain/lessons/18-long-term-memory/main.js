// 第 18 课 · 长期记忆与上下文预算：记住你，但别记破产 🐘💰
// 第 06 课的记忆只活在一个 thread 里。真实产品需要「三个月后你回来，它还记得你」。
import {
  createAgent, createMiddleware, summarizationMiddleware,
  countTokensApproximately, trimMessages, HumanMessage, AIMessage,
} from "langchain";
import { InMemoryStore, MemorySaver } from "@langchain/langgraph";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, outro, dim, cyan, green, yellow, magenta } from "../../../../lib/pretty.js";

banner("🐘", "第 18 课 · 长期记忆与上下文预算");

// ⚠️ 注意：InMemoryStore 有两个同名的类！
//    从 "langchain" 导入的是文档键值存储（mget/mset），不是这个。
//    长期记忆要用 "@langchain/langgraph" 的这个（put/get/search）。
const store = new InMemoryStore();

// ─────────────────────────────────────────────
step(1, "两种记忆：短期（thread）vs 长期（store）");

console.log(dim("   checkpointer（第 06 课）        store（本课）"));
console.log(dim("   ──────────────────────────────────────────────────────"));
console.log(dim("   存「这次对话说了什么」          存「关于这个用户的事实」"));
console.log(dim("   按 thread_id 隔离               按 namespace 隔离（通常是 userId）"));
console.log(dim("   换个会话就归零                  换一百个会话也还在"));
console.log(dim("   自动存，你不用管                你得决定「什么值得记」"));
console.log("");
tip("一句话：checkpointer 记的是「聊天记录」，store 记的是「你这个人」。");

// ─────────────────────────────────────────────
step(2, "给 Agent 装一个「记事本」");

// 工具：让模型自己决定什么值得长期记住
const remember = tool(
  async ({ fact }, config) => {
    const userId = config.configurable.user_id;
    await store.put(["memories", userId], `fact-${Date.now()}`, { text: fact });
    console.log(magenta(`   🧠 已写入长期记忆[${userId}]：${fact}`));
    return "已记住";
  },
  {
    name: "remember",
    description: "把关于用户的重要长期事实记下来（过敏、忌口、口味偏好、家庭情况等）。只记真正长期有效的，别记「今天想喝奶茶」这种。",
    schema: z.object({ fact: z.string().describe("一句话事实，如「用户对花生过敏」") }),
  },
);

// 中间件：每次调模型前，把该用户的记忆捞出来拼进 systemPrompt
const recall = createMiddleware({
  name: "recall",
  wrapModelCall: async (request, handler) => {
    const userId = request.runtime.configurable.user_id;
    const memories = await request.runtime.store.search(["memories", userId]);
    if (memories.length === 0) return handler(request);
    const block = memories.map((m) => `- ${m.value.text}`).join("\n");
    console.log(cyan(`   📖 从长期记忆中召回 ${memories.length} 条`));
    return handler({ ...request, systemPrompt: `${request.systemPrompt}\n\n【关于这位用户你已知道】\n${block}` });
  },
});

const nutritionist = createAgent({
  model: getModel({ temperature: 0.3 }),
  tools: [remember],
  systemPrompt: "你是私人营养师，回答简短（两句话内）。遇到用户透露的长期事实（过敏、忌口、目标），先调 remember 记下来。",
  middleware: [recall],
  checkpointer: new MemorySaver(),
  store, // ← 挂上去，中间件和工具才拿得到
});

const ask = async (text, userId, threadId) => {
  user(`${text}  ${dim(`(user=${userId}, thread=${threadId})`)}`);
  const r = await nutritionist.invoke(
    { messages: [{ role: "user", content: text }] },
    { configurable: { thread_id: threadId, user_id: userId } },
  );
  ai(r.messages.at(-1).content);
  console.log("");
};

// ─────────────────────────────────────────────
step(3, "实测：换个会话，它还记得你");

await ask("我对花生过敏，而且在减脂。", "阿岩", "chat-2026-01");
console.log(yellow("   ── 三个月后，全新会话（thread 换了，聊天记录清零）──"));
await ask("推荐个下午茶。", "阿岩", "chat-2026-04");

console.log(yellow("   ── 另一位用户，同样的问题 ──"));
await ask("推荐个下午茶。", "小美", "chat-x");
tip("namespace ['memories', userId] 就是记忆的隔离边界 —— 换个用户，一张白纸。生产上换成数据库版 store 即可持久化。");

// ─────────────────────────────────────────────
step(4, "上下文预算：聊得越久，每一句话越贵 💸");

// LLM 是无状态的：第 N 轮对话要把前 N-1 轮全部重发一遍。
// 所以成本不是线性增长，是「三角形」增长 —— 这是长对话最容易被忽视的账。
const history = [];
for (let i = 1; i <= 6; i++) {
  // ⚠️ trimMessages 要求真正的 Message 实例，普通 {role, content} 对象会报 getType is not a function
  history.push(new HumanMessage(`这是第 ${i} 轮提问，我要问一个大概三十个字左右的、不长不短的日常问题。`));
  history.push(new AIMessage(`这是第 ${i} 轮回答，同样大概三十个字，用来把上下文撑起来一点点。`));
  const tokens = countTokensApproximately(history);
  console.log(dim(`   第 ${i} 轮结束：历史 ${history.length} 条消息 ≈ ${tokens} tok（下一轮要把这些全部重发）`));
}
tip("countTokensApproximately 是快速估算（不调 API）。要精确数字用第 15 课的 response.usage_metadata。");

// ─────────────────────────────────────────────
step(5, "两种省钱法：硬裁剪 vs 自动摘要");

// ① trimMessages：简单粗暴，按 token 预算砍掉最老的
const trimmed = await trimMessages(history, {
  maxTokens: 50, // 预算 50 tok，装不下的老消息直接砍掉
  strategy: "last",
  tokenCounter: countTokensApproximately,
  startOn: "human",
});
console.log(green(`   ✂️  trimMessages：${history.length} 条 → ${trimmed.length} 条（${countTokensApproximately(history)} tok → ${countTokensApproximately(trimmed)} tok）`));
console.log(dim("      优点：零成本、可预测。缺点：砍掉的信息就真的没了。"));

// ② summarizationMiddleware：超过阈值就让模型把老对话压成一段摘要
const chatty = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [],
  systemPrompt: "你是闲聊助手，每次回答不超过 20 字。",
  middleware: [
    summarizationMiddleware({
      model: getModel({ temperature: 0 }),
      trigger: { messages: 6 }, // 消息数到 6 就触发压缩
      keep: { messages: 2 }, // 只保留最近 2 条原文，其余压成摘要
    }),
    createMiddleware({
      name: "watch",
      wrapModelCall: async (request, handler) => {
        console.log(dim(`      → 本次实际发给模型：${request.messages.length} 条消息`));
        return handler(request);
      },
    }),
  ],
  checkpointer: new MemorySaver(),
});

console.log("");
console.log(green("   🗜️  summarizationMiddleware：连聊 5 轮，观察发给模型的消息数"));
const cfg = { configurable: { thread_id: "chatty-1" } };
for (const q of ["我叫阿岩", "我养了只猫叫芝麻", "芝麻今年 3 岁", "我住在杭州", "我的猫叫什么名字？"]) {
  const r = await chatty.invoke({ messages: [{ role: "user", content: q }] }, cfg);
  console.log(`   ${green("🙋")} ${q} → ${magenta("🤖")} ${r.messages.at(-1).content}`);
}
tip("最后一问答对了 —— 说明「芝麻」这个信息被摘要保留了下来，没有被裁剪丢掉。这就是摘要相对硬裁剪的价值。");

outro(
  [
    "checkpointer 记聊天记录（短期，按 thread）；store 记用户事实（长期，按 namespace）",
    "长期记忆 = remember 工具（决定记什么）+ recall 中间件（决定何时想起来）",
    "LLM 无状态导致长对话成本呈三角形增长，countTokensApproximately 随时估账",
    "trimMessages 硬裁剪省钱但会丢信息；summarizationMiddleware 压成摘要，信息还在",
  ],
  "19",
);
