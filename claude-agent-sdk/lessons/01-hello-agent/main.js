// 第 01 课 · Hello Agent：AI 值日生（JS 版）
import { query } from "@anthropic-ai/claude-agent-sdk";
import { MODEL, hasKey } from "../../lib/env.js";
import { banner, step, user, ai, tip, note, outro, red, yellow } from "../../lib/pretty.js";

banner("🤖", "第 01 课 · Hello Agent：AI 值日生");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先去跑 npm run lesson 00 做体检。"));
  process.exit(1);
}

step(1, "最小的 Agent：一句话交给它");
const prompt = "看看当前目录里都有些什么文件，用一段话给我一份简短的「值日报告」（中文，别太长）。";
user(prompt);
note("（Claude 会自己决定用 Glob / Read 等工具去看目录 —— 你没写一行工具代码）");

step(2, "遍历消息流，拿到最终报告");
for await (const message of query({
  prompt,
  options: {
    allowedTools: ["Glob", "Read", "Grep"], // 只给「看」的工具，自动放行
    disallowedTools: ["Write", "Edit", "Bash"], // 值日生只看不改：把「改」的工具拿掉
    maxTurns: 12,
    model: MODEL,
  },
})) {
  // 本课只关心最后那条 result（最终答案）；下一课再逐条拆开看
  if ("result" in message) {
    console.log("");
    ai(String(message.result));
  }
}

tip("刚刚这一路，Claude 悄悄调用了内置工具去「看」目录 —— 下一课我们把这些动作全打印出来。");
outro(
  [
    "query({ prompt, options }) 一句话跑起一个 Agent",
    "allowedTools 放行工具、disallowedTools 拿走工具",
    "消息流里，最终答案在带 result 的那条消息",
  ],
  "02",
);
