// 第 13 课 · 流式与用户体验：会直播的 Agent 📡
import { createAgent } from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, tip, outro, dim, cyan, magenta, yellow } from "../../../../lib/pretty.js";

banner("📡", "第 13 课 · 流式与用户体验");

// 一个「慢工具」：模拟真实世界的耗时操作（查库、爬网页……）
const slowLookup = tool(
  async ({ city }) => {
    await new Promise((r) => setTimeout(r, 1500)); // 故意慢 1.5 秒
    const db = { 重庆: "晴，28°C，适合吃火锅出一身汗", 北京: "多云，22°C", 广州: "雷阵雨，30°C，湿热" };
    return db[city] ?? "晴，25°C";
  },
  {
    name: "weather_lookup",
    description: "查询城市今天的天气",
    schema: z.object({ city: z.string().describe("城市名") }),
  },
);

const agent = createAgent({
  model: getModel(),
  tools: [slowLookup],
  systemPrompt: "你是本地生活助手。查天气必须用工具。回答有趣、80 字以内。",
});

const question = "重庆和广州今天天气怎么样？哪边更适合吃火锅？";

// ─────────────────────────────────────────────
step(1, "updates 模式：做「步骤级进度条」");
user(question);
console.log("");

const stream1 = await agent.stream(
  { messages: [{ role: "user", content: question }] },
  { streamMode: "updates" },
);
for await (const chunk of stream1) {
  // chunk 形如 { 节点名: 增量 } —— Agent 的内部节点主要是 model 和 tools
  for (const [node, update] of Object.entries(chunk)) {
    const msgs = update?.messages ?? [];
    const last = msgs.at(-1);
    if (node === "model" && last?.tool_calls?.length) {
      for (const c of last.tool_calls) console.log(yellow(`   ⏳ 正在调用 ${c.name}(${JSON.stringify(c.args)}) …`));
    } else if (node === "tools") {
      console.log(cyan(`   ✓ 工具返回：${last?.content}`));
    } else if (node === "model") {
      console.log(dim(`   ✓ 模型生成了最终回答（${String(last?.content).length} 字）`));
    }
  }
}
tip("每个节点完成 → 吐一个增量 chunk → 前端更新进度条。「正在搜索…」的体验就是这么做的。");

// ─────────────────────────────────────────────
step(2, "messages 模式：token 级打字机（连工具阶段也直播）");
user(question);
console.log("");
process.stdout.write(magenta("🤖 AI:  "));

const stream2 = await agent.stream(
  { messages: [{ role: "user", content: question }] },
  { streamMode: "messages" }, // 每个 chunk = [token碎片, 元数据]
);
let tokenCount = 0;
for await (const [msgChunk] of stream2) {
  if (msgChunk.content) {
    process.stdout.write(String(msgChunk.content));
    tokenCount++;
  }
}
console.log("\n");
tip(`这次共流出 ${tokenCount} 个碎片。后端把它们转成 SSE 推给浏览器，就是 ChatGPT 的打字机效果 —— 前端是你的主场！`);

outro(
  [
    "updates 模式 → 步骤级进度（正在调用工具…）",
    "messages 模式 → token 级打字机",
    "异步迭代器 → SSE → 前端 EventSource，全栈打通",
  ],
  "14",
);
