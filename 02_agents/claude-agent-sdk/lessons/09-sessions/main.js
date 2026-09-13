// 第 09 课 · 会话与记忆：金鱼 vs 大象（JS 版）
import { query } from "@anthropic-ai/claude-agent-sdk";
import { MODEL, hasKey } from "../../lib/env.js";
import { banner, step, user, ai, note, tip, outro, dim, green, red } from "../../lib/pretty.js";

banner("🧠", "第 09 课 · 会话与记忆：金鱼 vs 大象");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

// 一个只聊天、不用工具的小助手（专心演示「记忆」）
const chatOptions = { disallowedTools: ["*"], settingSources: [], maxTurns: 1, model: MODEL };

// 跑一轮对话，返回本轮的 session_id
async function say(prompt, extra = {}) {
  user(prompt);
  let sessionId;
  for await (const m of query({ prompt, options: { ...chatOptions, ...extra } })) {
    if (m.type === "system" && m.subtype === "init") sessionId = m.session_id;
    if ("result" in m) ai(String(m.result));
  }
  return sessionId;
}

step(1, "第一轮：告诉它一个秘密，并记下 session_id");
const sessionId = await say("我叫小明，我的幸运数字是 7。请记住，然后跟我打个招呼。");
note(`（已捕获 session_id = ${String(sessionId).slice(0, 8)}…）`);

step(2, "开一个「全新会话」问它 —— 金鱼记忆");
await say("我叫什么名字？幸运数字是几？");
console.log(dim("   ☝️ 全新会话，它当然不知道 —— 这就是默认的「无记忆」。"));

step(3, "带 resume 续上第一轮 —— 大象记忆");
await say("我叫什么名字？幸运数字是几？", { resume: sessionId });
console.log(dim("   ☝️ resume 之后，上一轮的上下文全回来了。"));

tip("会话以 JSONL 存在文件系统里，resume 甚至能跨进程、跨天续上。");
outro(
  [
    "query() 默认无记忆，每次都是新会话",
    "session_id 在 system(init) 消息里；JS 用 m.session_id",
    "options.resume 续上前情，让 Agent 记住上一轮",
  ],
  "10",
);
