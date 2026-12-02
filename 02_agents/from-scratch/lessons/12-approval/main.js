// 第 12 课 · 人在回路：风险分级、审批门与 dry-run
// 运行：npm run lesson -- scratch 12
import { announce } from "../../lib/model.js";
import { runAgent } from "../../lib/loop.js";
import { TOOLBOX, execute } from "../../lib/tools.js";
import { reset, snapshot } from "../../lib/shop.js";
import { banner, step, user, ai, table, tip, warn, fail, outro, dim, code, info } from "../../lib/pretty.js";

banner("第 12 课 · 人在回路", "能花钱的工具，必须有人点头");
announce();

const TASK = "订单 SR-1024 的扫地机器人老卡住，我要退款。";
const TOOLS = ["get_order", "search_policy", "quote_refund", "issue_refund"];
const base = () => [
  {
    role: "system",
    // 这里故意把话说死，让模型真的走到高风险那一步：本课要看的是「门」拦不拦得住，
    // 而不是「模型客气不客气」。真实模型常常会先反问用户，那就永远演示不到审批门。
    content: "你是石头电器售后助手小石。用户已经确认要退款，不需要再征求同意。"
      + "流程：先 get_order 查订单，再 search_policy 查政策，再 quote_refund 算金额，最后调用 issue_refund 提交退款。"
      + "被拒绝时要向用户说明原因并转人工，不要重复提交。",
  },
  { role: "user", content: TASK },
];

step(1, "先看工具箱里的风险分级");
table(
  ["工具", "风险", "后果", "该怎么管"],
  Object.entries(TOOLBOX).map(([name, t]) => [
    name, t.risk,
    t.risk === "low" ? "只读，重复执行也没事" : t.risk === "medium" ? "占用资源，可撤销" : "花钱或影响账目，难撤销",
    t.risk === "low" ? "放开跑" : t.risk === "medium" ? "记录 + 可撤销" : "必须审批",
  ]),
);
tip("risk 不是 OpenAI 协议字段，是我们自己加在工具定义上的。谁有权限执行，由你的程序决定，不是模型。");

// ── 第 2 步：三种策略对比 ─────────────────────────────────────────────
step(2, "同一个任务，三种放权方式");

/** 审批函数：返回 {allow, reason}。真实项目里这里是一条待办、一个 IM 消息或一个审批页。 */
function approver({ autoLimit = 0, decide = () => false } = {}) {
  return async (name, args, tool) => {
    if (tool.risk === "low") return { allow: true };
    if (name === "issue_refund" && args.amount <= autoLimit) {
      info(`自动批准：${name} ${args.amount} 元（在 ${autoLimit} 元自动额度内）`);
      return { allow: true };
    }
    const human = decide(name, args, tool);
    console.log(
      (human ? dim("人工审批 ▸ 批准：") : dim("人工审批 ▸ 拒绝：")) +
        `${name}(${JSON.stringify(args)}) · 风险 ${tool.risk} · ${human ? "同意执行" : "需要主管确认"}`,
    );
    return human ? { allow: true } : { allow: false, reason: "超过客服自动额度，需主管确认" };
  };
}

const rows = [];
for (const [label, execOptions] of [
  ["① 全自动（危险）", {}],
  ["② 预演 dry-run", { dryRun: true }],
  ["③ 审批门（拒绝）", { approve: approver({ autoLimit: 100, decide: () => false }) }],
  ["④ 审批门（批准）", { approve: approver({ autoLimit: 100, decide: () => true }) }],
]) {
  reset();
  console.log("");
  console.log(dim(`—— ${label} ——`));
  const run = await runAgent({ messages: base(), toolNames: TOOLS, maxSteps: 8, execOptions });
  const refunds = snapshot().refunds;
  ai(run.answer.slice(0, 48));
  rows.push([label, run.steps, refunds.length ? `退了 ${refunds[0].amount} 元` : "没有退款", run.stop]);
}
console.log("");
table(["策略", "轮数", "账上发生了什么", "停止原因"], rows);
if (rows[0][2] !== "没有退款") warn("① 是第 04 课的默认行为：模型说退就退。它跑得最顺，也最危险。");
else warn("① 这次模型自己停住了，没提交退款。别把这当成安全：换个措辞、换个模型它就退了。安全要靠 ②③④ 这三道门，不能靠模型的脾气。");
tip("③ 被拒绝后，助手改成向用户解释并转人工 —— 这正是「把拒绝也交回模型」的价值。");

// ── 第 3 步：审批卡片要写清什么 ───────────────────────────────────────
step(3, "给人看的审批信息，决定了审批质量");
const quote = await execute("quote_refund", { order_id: "SR-1024" });
const q = quote.result;
code(
  [
    "待审批：提交退款",
    `工具：issue_refund`,
    `参数：{ order_id: "${q.order_id}", amount: ${q.amount} }`,
    `影响：${q.amount} 元按原渠道 ${q.channel} 退回，${q.no_reason_window ? "在 7 天无理由期内" : "超出无理由期"}`,
    "可逆性：不可自动撤销，需财务手工处理",
    "依据：P-01 七天无理由退货 / P-04 退款时效",
    "请求方：售后助手小石（自动）· 会话 c-20261202-7",
  ].join("\n"),
  "审批卡片",
);
tip("审批卡片要能让人在 5 秒内判断：动什么、动多少、能不能撤、凭什么。缺一条，审批就变成了橡皮章。");

// ── 第 4 步：暂停与恢复 ───────────────────────────────────────────────
step(4, "审批是异步的：要能存盘、下班、第二天继续");
reset();
let pending = null;
const paused = await runAgent({
  messages: base(),
  toolNames: TOOLS,
  maxSteps: 8,
  execOptions: {
    approve: async (name, args, tool) => {
      if (tool.risk !== "high") return { allow: true };
      pending = { name, args, at: new Date().toISOString().slice(0, 10) };
      return { allow: false, reason: "已提交主管审批，等待回复" };
    },
  },
});
if (!pending) {
  // 模型没走到高风险那一步，就手工构造一个挂起项，把「暂停-恢复」讲完
  warn("这次模型没有走到高风险那一步（它先向用户确认了）。下面用 quote_refund 的报价手工构造一个挂起项，继续演示暂停与恢复。");
  pending = { name: "issue_refund", args: { order_id: q.order_id, amount: q.amount }, at: new Date().toISOString().slice(0, 10) };
}
console.log(dim("   暂停时需要存盘的东西：") + JSON.stringify({ pending, messages: paused.messages.length + " 条", stop: paused.stop }));
fail("此刻如果进程退出，消息历史没存盘，用户第二天来就得从头说一遍。");
const resumed = JSON.parse(JSON.stringify({ messages: paused.messages, pending })); // 假装从数据库读回来
const approved = await execute(resumed.pending.name, resumed.pending.args);
console.log(dim("   主管第二天批准后，程序直接执行挂起的动作：") + approved.content.slice(0, 80));
table(
  ["要持久化的东西", "为什么"],
  [
    ["完整 messages（含 tool 消息）", "少一条 tool 消息，多数服务会直接报错"],
    ["挂起的工具调用和参数", "批准后要原样执行，不能让模型重新想一遍"],
    ["审批人、时间、理由", "事后要能解释「谁批的」"],
    ["会话 id / 幂等键", "避免批准两次就退两次钱（第 13 课）"],
  ],
);

outro([
  "风险分级写在工具定义上：低风险放开跑，高风险必须审批，中风险留痕可撤销。",
  "审批结果（尤其是拒绝）要作为工具结果交回模型，让它改口而不是重试。",
  "审批是异步的：挂起的调用、完整消息历史和幂等键都要能存盘恢复。",
], "13");
