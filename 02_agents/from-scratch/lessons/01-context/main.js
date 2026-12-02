// 第 01 课 · 上下文就是一切：消息、窗口与裁剪
// 运行：npm run lesson -- scratch 01
import { announce, complete } from "../../lib/model.js";
import { estimateRequest, fmt } from "../../lib/tokens.js";
import { banner, step, user, ai, table, tip, warn, outro, dim, code } from "../../lib/pretty.js";

banner("第 01 课 · 上下文就是一切", "同一个问题，带不同的历史，答案完全不同");
announce();

const SYSTEM = { role: "system", content: "你是石头电器的售后助手小石。回答要简洁，不要编造订单信息。" };

// 一段真实长度的客服对话：关键信息（订单号）出现在很早的位置。
const history = [
  { role: "user", content: "你好，我买的扫地机器人有点问题。" },
  { role: "assistant", content: "你好，方便提供订单号吗？" },
  { role: "user", content: "订单号是 SR-1024，上周刚到的。" },
  { role: "assistant", content: "收到，我看到这是扫地机器人 RK-S7。" },
  { role: "user", content: "它在地毯上会卡住，噪音也挺大。" },
  { role: "assistant", content: "地毯模式吸力增强，噪音会上升，这属于正常现象。" },
  { role: "user", content: "我家是长毛地毯，有没有建议的设置？" },
  { role: "assistant", content: "建议关闭地毯增压，并把清扫计划改到白天。" },
  { role: "user", content: "好的，另外发票什么时候能开？" },
  { role: "assistant", content: "发票一般在签收后 3 个工作日内开出。" },
];
const QUESTION = { role: "user", content: "对了，我刚才说的订单号是多少？" };

step(1, "三种上下文策略，问同一个问题");
user(QUESTION.content);

// 策略 A：全带上
const full = [SYSTEM, ...history, QUESTION];
// 策略 B：只留最近 4 条（最常见的“省钱”做法）
const recent = [SYSTEM, ...history.slice(-4), QUESTION];
// 策略 C：留系统提示 + 一句“关键信息摘要” + 最近 2 条
const summary = { role: "system", content: "对话要点：用户林雨，订单 SR-1024，扫地机器人 RK-S7，反馈地毯卡住与噪音。" };
const compact = [SYSTEM, summary, ...history.slice(-2), QUESTION];

const rows = [];
for (const [name, messages, note] of [
  ["A 全历史", full, "最贵，但信息最全"],
  ["B 只留最近 4 条", recent, "最省，但订单号被裁掉了"],
  ["C 摘要 + 最近 2 条", compact, "省钱又保住关键信息"],
]) {
  const res = await complete({ messages, temperature: 0 });
  const answer = res.choices[0].message.content ?? "";
  const tokens = res.usage?.prompt_tokens ?? estimateRequest({ messages });
  rows.push([name, `${messages.length} 条`, fmt(tokens), answer.includes("SR-1024") ? "答对" : "答错", answer.slice(0, 26)]);
  ai(`[${name}] ${answer}`);
}
console.log("");
table(["策略", "消息数", "输入 tokens", "结果", "回答摘要"], rows);
warn("B 并不是“模型变笨了”，而是你把答案从它眼前拿走了。上下文里没有的东西，模型只能猜或承认不知道。");

step(2, "裁剪要按 token 算，不是按条数算");
const budget = 160;
code(
  [
    "function trim(messages, budget) {",
    "  const keep = [messages[0]];                  // system 永远留着",
    "  let used = estimate(messages[0].content);",
    "  for (const m of messages.slice(1).reverse()) {  // 从最新往回收",
    "    const cost = estimate(m.content);",
    "    if (used + cost > budget) break;",
    "    keep.splice(1, 0, m); used += cost;",
    "  }",
    "  return keep;",
    "}",
  ].join("\n"),
  "按预算裁剪（本课 main.js 里的真实实现）",
);
const trimmed = trim([SYSTEM, ...history, QUESTION], budget);
tip(`预算 ${budget} tokens → 实际保留 ${trimmed.length} 条消息，约 ${estimateRequest({ messages: trimmed })} tokens。`);
console.log(dim("   保留顺序：" + trimmed.map((m) => `${m.role}:${String(m.content).slice(0, 8)}…`).join(" | ")));
warn("注意：这里的 token 是本地估算（lib/tokens.js），只能用来比较大小；准确值看接口返回的 usage。");

function trim(messages, budget) {
  const estimateOne = (m) => estimateRequest({ messages: [m] });
  const keep = [messages[0]];
  let used = estimateOne(messages[0]);
  for (const m of messages.slice(1).reverse()) {
    const cost = estimateOne(m);
    if (used + cost > budget) break;
    keep.splice(1, 0, m);
    used += cost;
  }
  return keep;
}

outro([
  "上下文 = 你这次发过去的全部消息。模型的“记忆”完全由你的程序决定。",
  "按条数裁剪会丢关键信息；按 token 预算裁剪 + 关键信息摘要才是可用做法。",
  "system 消息要钉死在第一位，它是整段对话的行为约束。",
], "02");
