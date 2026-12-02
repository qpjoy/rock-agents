// 第 11 课 · 子 Agent 与主管：什么时候该拆
// 运行：npm run lesson -- scratch 11
import { announce, complete, completeJSON, messageOf, ledger, resetLedger } from "../../lib/model.js";
import { runAgent } from "../../lib/loop.js";
import { schemas } from "../../lib/tools.js";
import { reset, snapshot, TODAY } from "../../lib/shop.js";
import { estimateRequest, fmt } from "../../lib/tokens.js";
import { banner, step, user, ai, table, tip, warn, outro, dim, code, info } from "../../lib/pretty.js";

banner("第 11 课 · 多 Agent", "拆分不是为了酷，是为了缩小每个 Agent 的上下文和权限");
announce();

const TASK = "订单 SR-1058 的净化器滤网坏了，想知道能不能免费换；顺便约个上门；另外上次配送延误了，想要点补偿。";
const ALL_TOOLS = ["get_order", "search_policy", "search_knowledge", "quote_refund", "issue_refund", "book_visit", "issue_coupon"];

// ── 路线一：一个 Agent 拿全部工具 ─────────────────────────────────────
step(1, "路线一 · 一个全能 Agent，七件工具");
reset();
resetLedger();
user(TASK);
const single = await runAgent({
  messages: [
    { role: "system", content: "你是石头电器售后助手小石，可以查订单、查政策、预约上门、发补偿券。" },
    { role: "user", content: TASK },
  ],
  toolNames: ALL_TOOLS,
  maxSteps: 8,
  hooks: { onAssistant: (m, calls) => calls.length && info("调用：" + calls.map((c) => c.name).join(", ")) },
});
ai(single.answer);
const singleCost = { calls: ledger.calls, tokens: ledger.promptTokens, visits: snapshot().visits.length, coupons: snapshot().coupons.length };
table(
  ["观察", "值"],
  [
    ["三个诉求", "换新资格 / 上门 / 补偿券"],
    ["实际完成", `上门 ${singleCost.visits} 个，补偿券 ${singleCost.coupons} 张`],
    ["每轮工具描述开销", `约 ${estimateRequest({ messages: [], tools: schemas(ALL_TOOLS) })} tokens，而且每轮都重发`],
  ],
);
warn("一句话里有三个诉求，全能 Agent 容易只抓住最显眼的那个。工具越多、诉求越杂，漏办和选错就越多。");

// ── 路线二：主管拆解 + 专家执行 ───────────────────────────────────────
step(2, "路线二 · 主管只负责拆解和分派");
reset();
resetLedger();
const split = await completeJSON({
  messages: [
    { role: "system", content: "你是售后主管。把用户诉求拆解成子任务，expert 只能是 policy（政策咨询）或 ops（实际操作）。只输出 JSON：{tasks:[{need, expert}]}。" },
    { role: "user", content: `请拆解这个诉求：${TASK}` },
  ],
  temperature: 0,
});
const tasks = split.tasks ?? [];
table(["子任务", "交给谁"], tasks.map((t) => [t.need, t.expert === "policy" ? "政策专家（只读）" : "操作专家（可写）"]));

// 两个专家：各自的身份、各自的工具、各自独立的上下文
const EXPERTS = {
  policy: {
    system: "你是石头电器的政策专家，只负责解释政策条款。必须调用 search_knowledge 并引用条款编号；不要执行任何写操作。",
    tools: ["search_knowledge"], // 只给一件工具：专家的权限边界越小越好
  },
  ops: {
    // 日期这类事实必须由程序给：模型不知道今天几号，也不该反问用户（第 08 课同一个坑）
    system: `今天是 ${TODAY}（周三）。你是石头电器的操作专家，负责预约上门、发放补偿券、提交退款。`
      + "执行前先用 get_order 确认订单；预约时自己算出具体日期（YYYY-MM-DD）和时段，不要反问用户。",
    tools: ["get_order", "book_visit", "issue_coupon", "quote_refund"],
  },
};

const reports = [];
for (const task of tasks) {
  const expert = EXPERTS[task.expert] ?? EXPERTS.policy;
  // ⚠️ 交接单（brief）是唯一的信息通道：专家看不到主对话。
  const brief = `订单号 SR-1058。用户诉求：${task.need}。上次配送延误过。`;
  const result = await runAgent({
    messages: [{ role: "system", content: expert.system }, { role: "user", content: brief }],
    toolNames: expert.tools,
    maxSteps: 5,
  });
  reports.push([task.expert, task.need, result.steps, result.answer.slice(0, 34)]);
}
table(["专家", "子任务", "轮数", "回报"], reports);
const multiCost = { calls: ledger.calls, tokens: ledger.promptTokens, visits: snapshot().visits.length, coupons: snapshot().coupons.length };
const final = await complete({
  messages: [
    { role: "system", content: "你是售后主管，把专家回报汇总成给用户的一段话。" },
    { role: "user", content: `用户诉求：${TASK}\n专家执行结果：${JSON.stringify(reports)}` },
  ],
  temperature: 0,
});
ai(String(messageOf(final).content));

table(
  ["路线", "模型调用", "输入 tokens", "上门", "补偿券", "每个 Agent 的工具数"],
  [
    ["单 Agent 全工具", singleCost.calls, fmt(singleCost.tokens), singleCost.visits, singleCost.coupons, ALL_TOOLS.length],
    ["主管 + 专家", multiCost.calls, fmt(multiCost.tokens), snapshot().visits.length, snapshot().coupons.length, "2~4"],
  ],
);
// 结论按这次真实跑出来的数字说
const singleDone = singleCost.visits + singleCost.coupons;
const multiDone = multiCost.visits + multiCost.coupons;
if (multiDone > singleDone) {
  warn("诚实结论：拆分多办成了事，但模型调用更多、总 token 更高。拆分是为了「办对」，不是为了省钱。");
} else if (multiDone === singleDone && multiDone > 0) {
  warn("这次两条路线办成的事一样多，而拆分更贵。说明「拆不拆」要先量一量：工具不多、诉求不杂时，单 Agent 更划算。");
} else {
  warn(`这次两条路线都没把写操作办完（上门 ${multiCost.visits}、补偿券 ${multiCost.coupons}）。多诉求长句子本身就容易漏办，拆分能缩小上下文和权限，但不保证办成 —— 要办成得靠第 10 课的计划校验和第 15 课的评测，而不是靠多加几个 Agent。`);
}

// ── 第 3 步：上下文隔离的代价 ─────────────────────────────────────────
step(3, "专家看不到主对话：交接单漏一句，活就干不成");
const rows = [];
const booking = [];
for (const [label, brief] of [
  ["交接单带订单号", "订单号 SR-1058。请预约上门检测。"],
  ["交接单漏了订单号", "请预约上门检测。"],
]) {
  reset();
  const r = await runAgent({
    messages: [{ role: "system", content: EXPERTS.ops.system }, { role: "user", content: brief }],
    toolNames: EXPERTS.ops.tools,
    maxSteps: 4,
  });
  const booked = snapshot().visits[0];
  booking.push(Boolean(booked));
  rows.push([label, booked ? `${booked.date} ${booked.slot}` : "没约上", r.answer.replaceAll("\n", " ").slice(0, 30)]);
}
table(["交接单", "预约结果", "专家的回报"], rows);
if (booking[0] && !booking[1]) tip("同一个专家、同一句指令，差别只在交接单里那个订单号。它不是变笨了，是真的没拿到。");
else if (booking[0] && booking[1]) warn("两次都约上了：说明专家把订单号猜出来了（或编了一个）。猜对比猜错更危险 —— 必须靠参数校验和交接单模板，而不是靠它懂事。");
else tip("这次两次都没约上：专家选择了先反问。隔离的代价就在这里 —— 它看不到主对话，交接单漏一句就只能卡住或者编。");
code(
  [
    "// 把专家包成一个工具，主管就能自己决定什么时候找谁（agent as tool）",
    "register('ask_policy_expert', {",
    "  description: '向政策专家提问，返回带条款编号的解释',",
    "  parameters: { type:'object', properties:{ question:{type:'string'} }, required:['question'] },",
    "  run: async ({ question }) => (await runAgent({",
    "    messages: [{role:'system', content: EXPERTS.policy.system}, {role:'user', content: question}],",
    "    toolNames: EXPERTS.policy.tools, maxSteps: 4,",
    "  })).answer,",
    "});",
  ].join("\n"),
  "agent as tool",
);

step(4, "什么时候拆，什么时候别拆");
table(
  ["情况", "建议"],
  [
    ["工具超过 8~10 个，模型开始选错", "按职责拆成几个专家，每人 3~5 个工具"],
    ["读操作和写操作混在一起", "拆：只读专家可以放开跑，写操作专家单独加审批（第 12 课）"],
    ["两类任务的提示词互相干扰", "拆：各自的 system 更短更准"],
    ["需要不同模型或不同温度", "拆：便宜模型做分类，贵模型做总结"],
    ["任务只有两三步", "别拆：多一次调用就多一次失败点和延迟"],
    ["子 Agent 需要看懂整段对话", "别拆，或者把交接单写全 —— 隔离是优点也是代价"],
  ],
);

outro([
  "拆分的收益是「每个 Agent 的上下文和权限都更小」，代价是调用更多、要写交接单。",
  "主管负责拆解和汇总，专家负责干活；专家之间不共享上下文。",
  "两三步的任务别拆，工具一多再拆 —— 先量一量，再决定。",
], "12");
