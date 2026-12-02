// 第 10 课 · 规划：ReAct、计划-执行与重规划
// 运行：npm run lesson -- scratch 10
import { announce, complete, completeJSON, messageOf, ledger, resetLedger } from "../../lib/model.js";
import { runAgent } from "../../lib/loop.js";
import { execute, TOOLBOX } from "../../lib/tools.js";
import { reset } from "../../lib/shop.js";
import { fmt } from "../../lib/tokens.js";
import { banner, step, user, ai, table, tip, warn, outro, dim, code, toolCall } from "../../lib/pretty.js";

banner("第 10 课 · 规划", "边走边想，还是先画路线图？两种都要会，也都有代价");
announce();

const TASK = "订单 SR-1024 的扫地机器人老卡住，我要退款。";
const TOOLS = ["get_order", "search_policy", "quote_refund", "issue_refund"];

// ── 路线一：ReAct（第 04 课那个循环） ─────────────────────────────────
step(1, "路线一 · ReAct：每做一步，再问一次模型");
reset();
resetLedger();
user(TASK);
const react = await runAgent({
  messages: [
    { role: "system", content: "你是石头电器售后助手小石。退款前先查订单、再查政策。" },
    { role: "user", content: TASK },
  ],
  toolNames: TOOLS,
  maxSteps: 8,
  hooks: { onAssistant: (m, calls) => calls.forEach((c) => toolCall(c.name, c.args)) },
});
ai(react.answer);
const reactCost = { calls: ledger.calls, tokens: ledger.promptTokens };
tip(`ReAct：${react.steps} 轮模型请求，约 ${fmt(reactCost.tokens)} 输入 tokens。每一步的决定都是「看完上一步结果」才做的。`);

// ── 路线二：计划-执行 ─────────────────────────────────────────────────
step(2, "路线二 · 先要一份计划，再按计划执行");
reset();
resetLedger();
const plan = await completeJSON({
  messages: [
    { role: "system", content: `你是售后流程规划器。可用工具：${TOOLS.join("、")}。只输出 JSON：{goal, steps:[{tool, why}]}。` },
    { role: "user", content: `请为这个任务制定计划：${TASK}` },
  ],
  temperature: 0,
});
table(["#", "工具", "为什么要做这一步"], plan.steps.map((s, i) => [i + 1, s.tool, s.why]));
tip("计划是可以先给人看的：审批、预估成本、提前拦掉危险步骤，都在这一步最便宜。");

// 程序按计划执行；参数由上一步的结果推出来（这部分是你的代码，不是模型的自由发挥）
const facts = { order_id: "SR-1024" };
const planRows = [];
for (const s of plan.steps) {
  const args = resolveArgs(s.tool, facts);
  const result = await execute(s.tool, args);
  Object.assign(facts, result.ok ? result.result : {});
  planRows.push([s.tool, JSON.stringify(args), result.ok ? "ok" : "失败", result.content.slice(0, 40)]);
  if (!result.ok) break; // 计划撞墙了 → 第 3 步讲怎么办
}
table(["执行", "参数（程序填的）", "结果", "返回摘要"], planRows);
const summary = await complete({
  messages: [
    { role: "system", content: "你是石头电器售后助手小石。根据执行结果给用户一句话答复。" },
    { role: "user", content: `任务：${TASK}\n执行结果：${JSON.stringify(facts)}` },
  ],
  temperature: 0,
});
ai(String(messageOf(summary).content));
const planCost = { calls: ledger.calls, tokens: ledger.promptTokens };

table(
  ["路线", "模型调用", "输入 tokens", "优点", "代价"],
  [
    ["ReAct", reactCost.calls, fmt(reactCost.tokens), "每步都基于最新结果，适应变化", "贵、轮次多、难预估"],
    ["计划-执行", planCost.calls, fmt(planCost.tokens), "可预览、可审批、可并行、便宜", "计划可能一开始就是错的"],
  ],
);
warn("本例里计划-执行更省，是因为任务路径固定。任务一旦有分叉（查到不符合政策怎么办？），计划就需要修。");

// ── 第 3 步：重规划 ───────────────────────────────────────────────────
step(3, "计划撞墙了：什么时候必须重新规划");
reset();
const quote = await execute("quote_refund", { order_id: "SR-1058" }); // 这单超出 7 天无理由期
const q = quote.result;
console.log(dim(`   quote_refund(SR-1058) → 距付款 ${q.days_since_paid} 天，无理由期内：${q.no_reason_window}，判定：${q.reason}`));
if (!q.no_reason_window) {
  warn("原计划的下一步是 issue_refund，但事实变了 —— 这时候照计划执行就是错的。");
  const replan = await completeJSON({
    messages: [
      // 不列出可用工具，模型就会编出一串漂亮但不存在的工具名 —— 实测必然发生
      { role: "system", content: `你是售后流程规划器。只能使用这些工具：${Object.keys(TOOLBOX).join("、")}。只输出 JSON：{goal, steps:[{tool, why}]}。` },
      { role: "user", content: `原计划第 3 步是直接退款，但事实是：${q.reason}。请重新制定计划。` },
    ],
    temperature: 0,
  });
  const steps = replan.steps ?? [];
  console.log(dim("   重规划结果：") + steps.map((s) => s.tool).join(" → "));
  // 计划是模型写的文本，和工具参数一样不可信：每一步都要对着注册表校验
  const unknown = steps.filter((s) => !Object.hasOwn(TOOLBOX, s.tool)).map((s) => s.tool);
  if (unknown.length) {
    warn(`计划里有 ${unknown.length} 个不存在的工具：${unknown.join("、")} —— 这就是为什么计划必须先过注册表校验，再执行。`);
  } else {
    tip("这次每一步都是注册过的工具。但校验不能省：模型编工具名是常见故障，execute() 的 unknown_tool 是最后一道闸。");
  }
}
table(
  ["触发重规划的信号", "处理"],
  [
    ["工具报错或返回「不符合条件」", "把事实写进上下文，重新要一份计划"],
    ["发现新事实（订单状态和用户说的不一样）", "先更新事实，再决定是否改计划"],
    ["用户中途插话改诉求", "放弃旧计划，保留已完成的步骤"],
    ["同一步骤连续失败 2 次", "停止自动执行，转人工（第 12 课）"],
  ],
);

step(4, "第三种：TODO 清单（长任务专用）");
code(
  [
    "// 把清单放进上下文，每轮让模型更新它。适合十几步、跨多轮的长任务。",
    "const todo = [",
    "  { id: 1, task: '查订单', status: 'done', note: '已发货' },",
    "  { id: 2, task: '查退货政策', status: 'doing' },",
    "  { id: 3, task: '提交退款', status: 'todo' },",
    "];",
    "// 好处：进度可见、可中断续跑、模型不容易忘事",
    "// 代价：清单本身每轮都要重发，也要花 token",
  ].join("\n"),
  "TODO 清单模式",
);
table(
  ["任务规模", "推荐做法"],
  [
    ["1~3 步（查个订单）", "直接 ReAct，别规划，规划比干活还贵"],
    ["4~8 步、路径较固定", "计划-执行 + 失败时重规划"],
    ["十几步、要中断续跑", "TODO 清单 + 持久化（第 14、16 课）"],
    ["步骤之间互不依赖", "计划里标出来，并行执行"],
  ],
);

/** 按已知事实填参数。这是「程序的职责」：模型负责决定做什么，参数要可追溯。 */
function resolveArgs(tool, facts) {
  switch (tool) {
    case "get_order": case "quote_refund": return { order_id: facts.order_id };
    case "search_policy": return { keyword: "退货" };
    case "issue_refund": return { order_id: facts.order_id, amount: facts.amount };
    case "book_visit": return { order_id: facts.order_id, date: "2026-12-04", slot: "14:00-18:00" };
    default: return {};
  }
}

outro([
  "ReAct 适应变化但贵；计划-执行便宜可审批但怕变化；长任务用 TODO 清单。",
  "计划是最便宜的审批点：在执行前就能看到要动哪些高风险工具。",
  "重规划要有明确触发条件和失败上限，否则就是换了个花样的死循环。",
], "11");
