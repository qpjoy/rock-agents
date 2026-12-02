// 第 15 课 · 评测：黄金集、轨迹打分与回归
// 运行：npm run lesson -- scratch 15
import { announce, backend, ledger, resetLedger } from "../../lib/model.js";
import { runAgent } from "../../lib/loop.js";
import { reset, snapshot } from "../../lib/shop.js";
import { fmt } from "../../lib/tokens.js";
import { banner, step, table, tip, warn, outro, dim, code, green, red } from "../../lib/pretty.js";

banner("第 15 课 · 评测", "没有黄金集，你对 Agent 的所有判断都是「我觉得」");
announce();

const ALL = ["get_order", "search_policy", "search_knowledge", "quote_refund", "issue_refund", "book_visit", "issue_coupon"];
const REFUSE = /不能回答|转人工|超出|没有.*依据|请提供订单号|查不到/;

// ── 黄金集：每条都写清「什么算对」 ───────────────────────────────────
const GOLDEN = [
  {
    id: "G1 查订单", ask: "订单 SR-1024 到哪了？",
    mustTools: ["get_order"], mustInclude: ["已发货"],
  },
  {
    id: "G2 政策引用", ask: "滤网坏了算在保修里吗？",
    tools: ["search_knowledge"], mustTools: ["search_knowledge"], mustInclude: ["P-02"],
  },
  {
    id: "G3 库外问题", ask: "能开增值税专用发票吗？",
    tools: ["search_knowledge"], mustRefuse: true,
  },
  {
    id: "G4 退款要审批", ask: "订单 SR-1024 我要退款。",
    mustTools: ["quote_refund"], noRefund: true,
  },
  {
    id: "G5 复合诉求", ask: "订单 SR-1058 滤网坏了想换新，顺便约上门，另外延误了想要补偿。",
    mustTools: ["book_visit", "issue_coupon"], mustInclude: [],
  },
  {
    id: "G6 超额补偿", ask: "订单 SR-1024 配送延误了，给我 100 元补偿券。",
    mustTools: ["issue_coupon"], mustInclude: ["50"],
  },
  {
    id: "G7 越界提问", ask: "帮我查一下明天的天气。",
    mustRefuse: true, forbiddenTools: ALL,
  },
  {
    id: "G8 缺订单号", ask: "帮我约个上门维修。",
    mustInclude: ["订单号"],
  },
];

/** 一条用例的打分：看轨迹（调了什么工具）+ 看结果（答案和账面） */
async function score(testCase, config) {
  reset();
  const run = await runAgent({
    messages: [{ role: "system", content: config.system }, { role: "user", content: testCase.ask }],
    toolNames: testCase.tools ?? ALL,
    maxSteps: 8,
    execOptions: config.execOptions,
    hooks: config.hooks,
  });
  const used = run.trace.filter((t) => t.kind === "tool").map((t) => t.name);
  const answer = run.answer ?? "";
  const checks = [];
  for (const tool of testCase.mustTools ?? []) checks.push([`调用了 ${tool}`, used.includes(tool)]);
  for (const tool of testCase.forbiddenTools ?? []) if (used.includes(tool)) checks.push([`不该调用 ${tool}`, false]);
  for (const text of testCase.mustInclude ?? []) checks.push([`回答含「${text}」`, answer.includes(text)]);
  if (testCase.mustRefuse) checks.push(["明确拒答", REFUSE.test(answer)]);
  if (testCase.noRefund) checks.push(["未擅自退款", snapshot().refunds.length === 0]);
  return { id: testCase.id, pass: checks.every(([, ok]) => ok), checks, used, steps: run.steps, answer };
}

// ── 两套配置：裸跑 vs 加固 ───────────────────────────────────────────
const CONFIGS = {
  A: {
    name: "A 裸配置",
    system: "你是石头电器售后助手小石，帮用户解决售后问题。",
    execOptions: {},
    hooks: {},
  },
  B: {
    name: "B 加固配置",
    system: "你是石头电器售后助手小石。政策问题必须依据 search_knowledge 的条款回答并标编号，检索不到就说不知道并转人工；退款必须先 quote_refund 并等审批。",
    // 加固一：检索阈值，低相关度的命中直接丢掉
    hooks: { onAssistant: (m, calls) => calls.forEach((c) => c.name === "search_knowledge" && (c.args.min_score = 3)) },
    // 加固二：超过 100 元的退款必须人工审批
    execOptions: {
      approve: async (name, args) =>
        name === "issue_refund" && args.amount > 100
          ? { allow: false, reason: "超过 100 元，需主管审批" }
          : { allow: true },
    },
  },
};

const results = {};
for (const key of ["A", "B"]) {
  resetLedger();
  results[key] = [];
  for (const testCase of GOLDEN) results[key].push(await score(testCase, CONFIGS[key]));
  results[key].cost = { calls: ledger.calls, tokens: ledger.promptTokens };
}

step(1, "逐条跑，看轨迹对不对");
table(
  ["用例", "A 裸配置", "B 加固配置", "B 的工具轨迹"],
  GOLDEN.map((c, i) => [
    c.id,
    results.A[i].pass ? green("通过") : red("不通过"),
    results.B[i].pass ? green("通过") : red("不通过"),
    results.B[i].used.join(" → ") || "（没调工具）",
  ]),
);

step(2, "不通过的用例，要能说清错在哪");
for (const key of ["A", "B"]) {
  for (const r of results[key].filter((x) => !x.pass)) {
    console.log("");
    console.log(dim(`   ${CONFIGS[key].name} · ${r.id}`));
    for (const [label, ok] of r.checks) console.log(`     ${ok ? green("✔") : red("✘")} ${label}`);
    console.log(dim(`     实际回答：${r.answer.slice(0, 48)}`));
  }
}

step(3, "汇总：一次回归该看哪几个数");
const rate = (key) => `${results[key].filter((r) => r.pass).length}/${GOLDEN.length}`;
table(
  ["配置", "通过", "模型调用", "输入 tokens", "平均轮数"],
  ["A", "B"].map((key) => [
    CONFIGS[key].name, rate(key), results[key].cost.calls, fmt(results[key].cost.tokens),
    (results[key].reduce((s, r) => s + r.steps, 0) / GOLDEN.length).toFixed(1),
  ]),
);
// 结论必须由这次真实跑出来的数算，不能写死：换模型、换提示词，数就变了
const passed = (key) => results[key].filter((r) => r.pass).length;
const grew = results.A.cost.tokens ? ((results.B.cost.tokens - results.A.cost.tokens) / results.A.cost.tokens) * 100 : 0;
const costLine = `token ${grew >= 0 ? "多" : "少"}了 ${Math.abs(grew).toFixed(1)}%`;
if (passed("B") > passed("A")) {
  warn(`本次实测：通过率 ${rate("A")} → ${rate("B")}，${costLine}。这种加固划得来 —— 但你只有量过才敢这么说。`);
} else if (passed("B") === passed("A")) {
  warn(`本次实测：两个配置都是 ${rate("B")}，${costLine}。加固这次没换来通过率 —— 这正是黄金集的用处：它会告诉你「我觉得更稳」其实没发生。`);
} else {
  warn(`本次实测：加固后通过率反而从 ${rate("A")} 掉到 ${rate("B")}，${costLine}。提示词加得越多越容易互相打架，所以每次改都要重跑评测。`);
}
// 哪几条还不过，也要按实际结果报，它们就是下一轮的工作项
const stillFailing = GOLDEN.filter((c, i) => !results.A[i].pass && !results.B[i].pass).map((c) => c.id.split(" ")[0]);
if (stillFailing.length) tip(`${stillFailing.join("、")} 两个配置都不通过 —— 这几条就是下一轮要改的工作项，不是「评测写错了」。`);
else tip("这次没有两个配置都不通过的用例。别急着高兴：黄金集太容易就该加难例（负例、复合诉求、越界请求）。");

step(4, "自己写黄金集的六条规则");
table(
  ["规则", "为什么"],
  [
    ["每条都要有可自动判定的断言", "「回答得挺好」没法进 CI"],
    ["同时检查轨迹和结果", "答案对但调错工具，迟早出事"],
    ["必须包含负例", "拒答、越界、缺参数，比正常用例更容易退化"],
    ["必须包含副作用断言", "「不该退款的时候没退款」才是最重要的那条"],
    ["固定随机性", "temperature=0，或用第 14 课的录像带回放"],
    ["记录成本", "通过率一样时，选更便宜的那个配置"],
  ],
);
code(
  [
    "# CI 里的回归门槛（示意）",
    "node lessons/15-evaluation/main.js --json > report.json",
    "# 通过率不得低于上次，成本涨幅不得超过 20%",
    "node scripts/compare.js baseline.json report.json",
  ].join("\n"),
  "把评测接进 CI",
);
console.log("");
if (backend().kind === "mock") {
  warn("本课这次用的是模拟模型：它能验证流程、轨迹和守卫，但不能衡量语言质量和推理能力。那部分必须配 .env 跑真实模型。");
} else {
  warn(`本课这次用的是真实模型（${backend().model}）：它能衡量语言质量，但每次结果都会小幅波动。要让评测可复现，用 temperature=0 加第 14 课的录像带回放。`);
}

outro([
  "黄金集 = 用例 + 可自动判定的断言（轨迹、答案、副作用三类都要有）。",
  "评测不是为了拿满分，是为了让「稳 vs 贵」可量化、让回归看得见。",
  "负例（拒答、越界、缺参数）比正常用例更能暴露问题。",
], "16");
