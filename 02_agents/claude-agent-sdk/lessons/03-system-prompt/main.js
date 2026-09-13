// 第 03 课 · 系统提示词 = Agent 的人格（JS 版）
import { query } from "@anthropic-ai/claude-agent-sdk";
import { MODEL, hasKey } from "../../lib/env.js";
import { banner, step, note, ai, tip, outro, bold, magenta, red } from "../../lib/pretty.js";

banner("🎭", "第 03 课 · 系统提示词 = Agent 的人格");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

// 一段故意留了 bug 的代码，交给不同「人格」去审
const CODE = `
function getUser(id) {
  var users = fetchAllUsers();
  for (var i = 0; i <= users.length; i++) {   // 循环边界
    if (users[i].id == id) return users[i];    // == 还是 ===？
  }
  // 找不到时返回什么？
}
`;

async function reviewWith(title, systemPrompt) {
  console.log(bold(magenta(`\n———————— ${title} ————————`)));
  for await (const message of query({
    prompt: `帮我审查这段 JavaScript 代码，指出问题：\n${CODE}`,
    options: {
      systemPrompt, // ← 本课主角：它决定了 Agent 的角色与风格
      disallowedTools: ["*"], // 拿掉所有工具 → 变成纯聊天，专心体会「人格」的作用
      settingSources: [], // 不加载本机 .claude 配置，人格只由 systemPrompt 决定
      maxTurns: 1,
      model: MODEL,
    },
  })) {
    if (message.type === "assistant") {
      for (const b of message.message?.content ?? []) {
        if (b.type === "text" && b.text.trim()) ai(b.text.trim());
      }
    }
  }
}

step(1, "同一段烂代码，两种人格来审");
note("代码故意留了 bug：i <= users.length 越界、== 该用 ===、没处理「找不到」的情况。");

await reviewWith(
  "🌶️ 毒舌审稿官",
  "你是一位毒舌、犀利、但每句吐槽都一针见血的资深代码审稿官。用中文，简短，先开炮吐槽，再给出正确改法。",
);
await reviewWith(
  "🍵 温柔学姐",
  "你是一位耐心温柔的编程学姐。用中文，先肯定优点，再委婉指出问题，鼓励式教学，最后给出改法。",
);

tip("同样的输入、同样的模型，只因为 systemPrompt 不同，风格就天差地别 —— 这就是「人格」。");
outro(
  [
    "systemPrompt 决定 Agent 的角色、风格与规矩",
    "两种写法：自定义字符串 / preset:claude_code + append",
    "settingSources:[] 让行为只由你的 options 决定，学习期很好用",
  ],
  "04",
);
