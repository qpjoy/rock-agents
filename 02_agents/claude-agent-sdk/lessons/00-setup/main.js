// 第 00 课 · 环境体检（JS 版）
// 检查 API Key + 真实调用一次，确认一切就绪。
import { query } from "@anthropic-ai/claude-agent-sdk";
import { MODEL, BASE_URL, hasKey } from "../../lib/env.js";
import { banner, step, ai, tip, note, outro, bold, cyan, green, yellow, red } from "../../lib/pretty.js";

banner("🧭", "第 00 课 · 心智模型 + 环境体检");

step(1, "背下这个公式");
console.log(bold(cyan("   Agent = LLM + 工具 + 循环")));
console.log(`
   Claude Agent SDK 已经把「循环」和「一整套内置工具」都打包好了。
   你只要一句 query()，它就会自己「想 → 调工具 → 看结果 → 再想」，直到搞定任务。
`);
tip("这就是它和「直接调 Messages API」最大的区别：那边要你手写工具循环，这边 SDK 全包了。");

step(2, "检查凭证与端点");
if (!hasKey()) {
  console.log(red("   ❌ 还没配置凭证（官方的 ANTHROPIC_API_KEY，或三方的 ANTHROPIC_AUTH_TOKEN）。"));
  console.log(yellow("   请复制 .env.example 为 .env，按里面的说明填好（官方 / Kimi / 智谱 GLM 都行）。"));
  process.exit(1);
}
console.log(green(`   ✅ 凭证已就绪 —— 端点：${BASE_URL ?? "官方 Anthropic"}${MODEL ? `，模型：${MODEL}` : ""}`));

step(3, "真实调用一次，验证连通");
note("   正在让 Claude 打个招呼（第一次运行会准备内置运行时，稍等片刻）...");
try {
  for await (const message of query({
    prompt: "只用中文回复四个字：环境就绪",
    options: { model: MODEL, maxTurns: 1, disallowedTools: ["*"], settingSources: [] },
  })) {
    // result 消息里带着 Claude 的最终回答
    if ("result" in message) ai(String(message.result));
  }
  console.log(green("\n   ✅ 连通成功！一切就绪。"));
} catch (e) {
  console.log(red(`   ❌ 调用失败：${e.message}`));
  console.log(yellow("   排查：Key 是否有效？余额是否充足？网络能否访问 api.anthropic.com（可能需要代理）？"));
  process.exit(1);
}

outro(
  [
    "Agent SDK = 内置 agent 循环 + 内置工具，一句 query() 起飞",
    "它和 Messages API 的分水岭：工具循环谁来写（SDK 帮你写了）",
    "JS 用 npm run lesson XX，Python 用 python run.py XX",
  ],
  "01",
);
