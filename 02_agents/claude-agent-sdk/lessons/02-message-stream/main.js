// 第 02 课 · 读懂 Agent 的行动轨迹（JS 版）—— 亲手把消息流一条条拆开
import { query } from "@anthropic-ai/claude-agent-sdk";
import { MODEL, hasKey } from "../../lib/env.js";
import { banner, step, user, ai, toolUse, toolResult, tip, note, outro, dim, red } from "../../lib/pretty.js";

banner("🔍", "第 02 课 · 读懂 Agent 的行动轨迹");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

step(1, "给它一个需要「动手」的小任务");
const prompt = "数一数当前目录里有几个子文件夹，再读一下 README 的前几行，用一句话告诉我这里放的是什么。";
user(prompt);

step(2, "把消息流一条条拆开打印");
note("query() 是异步生成器，会像弹幕一样吐出不同类型的消息，我们逐条认领：\n");

// 把工具结果的 content 取成一段文本
const blockText = (c) =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => x.text ?? "").join(" ") : String(c ?? "");

for await (const message of query({
  prompt,
  options: {
    allowedTools: ["Glob", "Read", "Grep"],
    disallowedTools: ["Write", "Edit", "Bash"],
    maxTurns: 12,
    model: MODEL,
  },
})) {
  switch (message.type) {
    case "system":
      if (message.subtype === "init") {
        console.log(dim(`⚙️  [system] 会话初始化，session=${String(message.session_id).slice(0, 8)}…`));
      }
      break;
    case "assistant":
      // ⚠️ JS 里，块在 message.message.content（多一层 .message）
      for (const block of message.message?.content ?? []) {
        if (block.type === "text" && block.text.trim()) ai(block.text.trim());
        else if (block.type === "tool_use") toolUse(block.name, block.input); // Claude 决定用哪个工具
      }
      break;
    case "user":
      // 工具跑完，结果作为 tool_result 块塞回对话
      for (const block of message.message?.content ?? []) {
        if (block.type === "tool_result") toolResult(blockText(block.content));
      }
      break;
    case "result":
      console.log("");
      console.log(dim(`🏁 [result] 任务结束（${message.subtype ?? "done"}）`));
      break;
  }
}

tip("看清这条链没有：system(初始化) → assistant(要调工具) → user(工具结果) → assistant(再想/答) → result(结束)。这就是 Agent 循环在跑！");
outro(
  [
    "消息流有四种：system / assistant / user(工具结果) / result",
    "assistant 里是一串「块」：text 文本 + tool_use 工具调用",
    "JS 的块在 message.message.content，别忘了那层 .message",
  ],
  "03",
);
