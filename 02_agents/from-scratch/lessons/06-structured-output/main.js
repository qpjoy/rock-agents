// 第 06 课 · 结构化输出：让模型的话能被程序消费
// 运行：npm run lesson -- scratch 06      （加 --sloppy 看模型加了代码围栏的情况）
import { announce, complete, messageOf, toolCallsOf } from "../../lib/model.js";
import { validate } from "../../lib/validate.js";
import { banner, step, user, ai, table, tip, warn, fail, code, outro, dim } from "../../lib/pretty.js";

banner("第 06 课 · 结构化输出", "三级降级 + 校验 + 修复重试，一个都不能少");
announce();
if (process.argv.includes("--sloppy")) process.env.ROCK_SLOPPY = "1";

// 我们要的不是一段话，而是这四个字段。
const TICKET_SCHEMA = {
  type: "object",
  properties: {
    order_id: { type: "string", pattern: "^SR-\\d{4}$" },
    category: { type: "string", enum: ["退款", "维修", "咨询", "投诉"] },
    urgency: { type: "string", enum: ["高", "中", "低"] },
    summary: { type: "string" },
  },
  required: ["order_id", "category", "urgency", "summary"],
  additionalProperties: false,
};

const complaint = "订单 SR-1024 的扫地机器人老是卡住，我已经投诉过一次了，现在想退款，很急。";
const prompt = [
  { role: "system", content: "你是售后工单系统。把用户描述整理成工单字段，分类 category 只能是 退款/维修/咨询/投诉。" },
  { role: "user", content: `请把下面这段描述整理成工单 JSON：${complaint}` },
];

/**
 * 第一级：请求里带 response_format。
 * 真实服务可能直接 400（本仓库实测 DeepSeek 的 json_schema 就会），所以这里自己兜底，
 * 并把降级这件事明确打印出来 —— 这就是本课要讲的三级降级。
 */
let usedTier = "response_format";
async function askJSON(messages) {
  try {
    const res = await complete({ messages, response_format: { type: "json_object" }, temperature: 0 });
    return String(messageOf(res).content);
  } catch (error) {
    usedTier = "提示词 + 抠 JSON";
    warn(`你的服务不接受 response_format（${String(error.message).slice(0, 60)}），自动降到第三级。`);
    const res = await complete({
      messages: [...messages, { role: "system", content: "只输出一个 JSON，不要解释，不要代码块围栏。" }],
      temperature: 0,
    });
    return String(messageOf(res).content);
  }
}

step(1, "第一级：请求里直接要 JSON");
user(complaint);
const rawText = await askJSON(prompt);
code(rawText, "模型原样返回的文本");
tip(`本次实际走的是：${usedTier}。`);
tip("response_format 是 OpenAI 的字段。各家兼容程度差别很大：本仓库实测 DeepSeek 的 json_schema 会报 400，functionCalling 才行（见根目录 lib/llm.js 的注释表）。");

step(2, "直接 JSON.parse 为什么会炸");
const samples = [
  ["干净 JSON", rawText],
  ["带代码围栏", "```json\n{\"order_id\":\"SR-1024\",\"category\":\"退款\",\"urgency\":\"高\",\"summary\":\"卡住\"}\n```"],
  ["前后有解释", "好的，这是结果：{\"order_id\":\"SR-1024\",\"category\":\"退款\",\"urgency\":\"高\",\"summary\":\"卡住\"}，如需调整请说。"],
];
const rows = [];
for (const [label, text] of samples) {
  let naive = "成功";
  try { JSON.parse(text); } catch (e) { naive = "抛错"; }
  let robust = "成功";
  try { extractJSON(text); } catch { robust = "抛错"; }
  rows.push([label, naive, robust]);
}
table(["模型实际返回", "JSON.parse", "extractJSON"], rows);

/** 从自由文本里抠出第一个完整 JSON：去围栏 → 找括号 → 配对收尾。 */
function extractJSON(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.search(/[[{]/);
  if (start < 0) throw new Error("没有找到 JSON");
  const open = raw[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  for (let i = start; i < raw.length; i++) {
    if (raw[i] === open) depth++;
    else if (raw[i] === close && --depth === 0) return JSON.parse(raw.slice(start, i + 1));
  }
  throw new Error("JSON 不完整");
}

step(3, "合法 JSON ≠ 正确字段：必须校验");
const good = extractJSON(rawText);
const bad = { order_id: "1024", category: "退单", urgency: "非常急", summary: "卡住" }; // 手工构造的坏样本
for (const [label, payload] of [["模型这次的输出", good], ["手工构造的坏样本", bad]]) {
  const result = validate(TICKET_SCHEMA, payload);
  console.log("");
  console.log(dim(`   ${label}: ${JSON.stringify(payload)}`));
  result.ok ? tip("校验通过，可以入库") : fail(result.errors.join("；"));
}
warn("分类字段尤其危险：模型写「退单」而不是「退款」，JSON 完全合法，但你的 switch 会静默走进 default。");

step(4, "第三级：校验失败就把错误发回去，让它改");
const sloppyPrompt = [
  ...prompt,
  { role: "assistant", content: JSON.stringify(bad) },
  { role: "user", content: `上面的 JSON 不符合要求：${validate(TICKET_SCHEMA, bad).errors.join("；")}。请只输出修正后的 JSON。` },
];
const fixed = extractJSON(await askJSON(sloppyPrompt));
const check = validate(TICKET_SCHEMA, fixed);
ai(JSON.stringify(fixed));
console.log(dim(`   重试后校验：${check.ok ? "通过" : "仍失败 → " + check.errors.join("；")}`));
tip("修复重试必须有次数上限（一般 1~2 次）；一直失败就降级成人工处理，不要无限循环。");

step(5, "另一条路：用工具调用拿结构化结果");
const submitTool = {
  type: "function",
  function: { name: "submit_ticket", description: "提交整理好的工单。", parameters: TICKET_SCHEMA },
};
const viaTool = await complete({ messages: prompt, tools: [submitTool], tool_choice: "auto", temperature: 0 });
const call = toolCallsOf(viaTool)[0];
table(
  ["路线", "拿到的东西", "优点", "代价"],
  [
    ["response_format", "一段必须自己解析的文本", "简单", "各家兼容性不一"],
    ["工具调用参数", call ? JSON.stringify(call.args).slice(0, 46) + "…" : "（本次模型选择直接回答）", "参数天生是结构化的", "多一层概念，仍要校验"],
    ["提示词 + 抠 JSON", "文本", "任何模型都能用", "最啰嗦，必须配校验"],
  ],
);

outro([
  "三级降级：response_format → 工具调用 → 提示词抠 JSON；最后一级永远可用。",
  "解析成功只是第一关，字段校验才是真正的关卡（枚举值最容易出错）。",
  "校验失败把错误原文发回模型，让它改；重试要有上限并能降级。",
], "07");
