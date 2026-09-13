// 第 01 课 · Hello LLM：日常通知改写助手 📝
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, outro, dim } from "../../../../lib/pretty.js";

banner("📝", "第 01 课 · Hello LLM：日常通知改写助手");

const model = getModel();

// ─────────────────────────────────────────────
step(1, "最简单的调用：一问一答");
// invoke = 「发消息进去，等完整回复出来」
const q1 = "用一句话介绍你自己";
user(q1);
const res1 = await model.invoke(q1);
ai(res1.content);
tip(`这次对话消耗 token：输入 ${res1.usage_metadata?.input_tokens}，输出 ${res1.usage_metadata?.output_tokens}（token 是文字计量单位；费用还取决于模型单价）`);

// ─────────────────────────────────────────────
step(2, "加上 system 角色：请助手把通知写清楚");
const messages = [
  {
    role: "system",
    content:
      "你是班级通知助手。请把用户提供的信息改写成简短、清楚的通知，" +
      "保留时间、地点和要做的事，不编造未提供的信息，最多 2 句话。",
  },
  { role: "user", content: "请改写：明天下午三点，在学校图书馆门口集合，记得带借书证。" },
];
user(messages[1].content);
const res2 = await model.invoke(messages);
ai(res2.content);
tip("system 消息就是你给模型的「人设+规则」，它的优先级高于用户消息 —— 这是所有 Agent 的地基。");

// ─────────────────────────────────────────────
step(3, "temperature 对比：冷静 vs 放飞");
const q3 = "给一家社区咖啡店起一个名字，只输出名字本身";
user(q3 + dim("（同一个问题，各问 2 次）"));

const calm = getModel({ temperature: 0 });
const wild = getModel({ temperature: 1.3 });

for (let i = 1; i <= 2; i++) {
  const r = await calm.invoke(q3);
  console.log(dim(`   🧊 temperature=0    第${i}次: `) + r.content.trim());
}
for (let i = 1; i <= 2; i++) {
  const r = await wild.invoke(q3);
  console.log(dim(`   🔥 temperature=1.3  第${i}次: `) + r.content.trim());
}
tip("温度低 → 通常更稳定，但不保证逐字复现（提取/判断类任务）；温度高 → 有创意但飘（文案/脑暴类任务）。");

outro(
  [
    "ChatOpenAI + baseURL = 接入任何 OpenAI 兼容服务",
    "messages 数组 + 三种角色（system / user / assistant）",
    "temperature 控制模型的放飞程度",
  ],
  "02",
);
