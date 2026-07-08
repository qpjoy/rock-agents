// 第 01 课 · Hello LLM：海盗翻译官 🏴‍☠️
import { getModel } from "../../lib/llm.js";
import { banner, step, user, ai, tip, outro, dim } from "../../lib/pretty.js";

banner("🏴‍☠️", "第 01 课 · Hello LLM：海盗翻译官");

const model = getModel();

// ─────────────────────────────────────────────
step(1, "最简单的调用：一问一答");
// invoke = 「发消息进去，等完整回复出来」
const q1 = "用一句话介绍你自己";
user(q1);
const res1 = await model.invoke(q1);
ai(res1.content);
tip(`这次对话消耗 token：输入 ${res1.usage_metadata?.input_tokens}，输出 ${res1.usage_metadata?.output_tokens}（token ≈ 钱）`);

// ─────────────────────────────────────────────
step(2, "加上 system 角色：模型瞬间变海盗");
const messages = [
  {
    role: "system",
    content:
      "你是一个 18 世纪的海盗船长「黑胡子」。不管用户说什么，都用海盗腔回答，" +
      "多用『咿呀』『伙计』『宝藏』等词，回答保持 2 句话以内。",
  },
  { role: "user", content: "帮我把『今天天气不错，适合出门』翻译成海盗风格" },
];
user(messages[1].content);
const res2 = await model.invoke(messages);
ai(res2.content);
tip("system 消息就是你给模型的「人设+规则」，它的优先级高于用户消息 —— 这是所有 Agent 的地基。");

// ─────────────────────────────────────────────
step(3, "temperature 对比：冷静 vs 放飞");
const q3 = "给一家海盗主题咖啡店起一个名字，只输出名字本身";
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
tip("温度低 → 稳定可复现（提取/判断类任务）；温度高 → 有创意但飘（文案/脑暴类任务）。");

outro(
  [
    "ChatOpenAI + baseURL = 接入任何 OpenAI 兼容服务",
    "messages 数组 + 三种角色（system / user / assistant）",
    "temperature 控制模型的放飞程度",
  ],
  "02",
);
