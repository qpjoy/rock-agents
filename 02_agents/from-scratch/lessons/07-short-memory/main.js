// 第 07 课 · 短期记忆：窗口、摘要与一张 token 账单
// 运行：npm run lesson -- scratch 07
import { announce, complete, messageOf, ledger, resetLedger } from "../../lib/model.js";
import { estimate, estimateRequest, fmt } from "../../lib/tokens.js";
import { banner, step, user, ai, table, tip, warn, outro, dim, code } from "../../lib/pretty.js";

banner("第 07 课 · 短期记忆", "历史不是免费的：同一段对话，三种记法，账单差一倍");
announce();

const SYSTEM = { role: "system", content: "你是石头电器售后助手小石，回答简洁，不编造订单信息。" };
// 一段 10 轮的真实客服对话：关键信息（订单号）出现在第 2 轮。
const TURNS = [
  "你好，我买的扫地机器人有点问题。",
  "订单号是 SR-1024，上周刚到的。",
  "它在长毛地毯上会卡住。",
  "噪音也比我想的大一些。",
  "我家小孩晚上睡觉，想夜里打扫。",
  "静音模式大概多少分贝？",
  "另外发票什么时候能开？",
  "发票需要公司名称，可以改吗？",
  "好的，那地毯的问题有办法吗？",
  "我刚才说的订单号是多少？", // ← 最后这一问，专门用来检查“记忆”有没有丢
];

/** 策略 A：全带上 */
const keepAll = (history) => history;
/** 策略 B：滑动窗口，只留最近 6 条 */
const keepWindow = (history) => history.slice(-6);
/** 策略 C：窗口 + 滚动摘要（摘要本身也要花一次模型调用） */
function makeSummarizer() {
  let summary = null;
  let since = 0;
  return async (history) => {
    since++;
    if (history.length > 8 && since >= 4) {
      const res = await complete({
        messages: [
          { role: "system", content: "你负责压缩对话。只保留订单号、型号和用户诉求，两句话以内。" },
          { role: "user", content: `请总结以下对话：\n${history.map((m) => `${m.role}: ${m.content}`).join("\n")}` },
        ],
        temperature: 0,
      });
      summary = String(messageOf(res).content);
      since = 0;
    }
    return summary ? [{ role: "system", content: summary }, ...history.slice(-4)] : history.slice(-6);
  };
}

step(1, "三种策略各跑一遍 10 轮对话");
const results = [];
for (const [name, strategy, note] of [
  ["A 全历史", keepAll, "每轮重发全部"],
  ["B 窗口 6 条", keepWindow, "固定只看最近"],
  ["C 窗口 + 摘要", makeSummarizer(), "多花调用换记忆"],
]) {
  resetLedger();
  const history = [];
  let last = "";
  for (const turn of TURNS) {
    history.push({ role: "user", content: turn });
    const context = [SYSTEM, ...(await strategy(history))];
    const res = await complete({ messages: context, temperature: 0 });
    last = String(messageOf(res).content);
    history.push({ role: "assistant", content: last });
  }
  results.push([name, note, ledger.calls, fmt(ledger.promptTokens), last.includes("SR-1024") ? "答对" : "答错", last.slice(0, 20)]);
}
user(TURNS.at(-1));
for (const r of results) ai(`[${r[0]}] ${r[5]}…`);
console.log("");
table(["策略", "做法", "模型调用", "累计输入 tokens", "最后一问", "回答摘要"], results);
warn("窗口法最便宜，但它丢掉的恰好是最重要的那一句。记忆不是「留多少条」，是「留哪些事实」。");
tip("摘要法多了几次模型调用，但把 10 轮压到一句话，长对话越往后越划算。");

step(2, "最肥的不是对话，是工具结果");
const fullOrder = {
  order_id: "SR-1024", customer: "林雨", product: "扫地机器人 RK-S7", amount: 2399,
  status: "已发货", eta: "明天 18:00 前", paid_at: "2026-11-28", channel: "微信支付",
};
const slim = { order_id: fullOrder.order_id, status: fullOrder.status, eta: fullOrder.eta };
table(
  ["写回历史的内容", "tokens（估算）", "后面还用得上吗"],
  [
    ["工具原始返回（全字段）", estimate(JSON.stringify(fullOrder)), "多数字段这轮之后再也没用"],
    ["只留这轮要用的字段", estimate(JSON.stringify(slim)), "回答够用"],
  ],
);
code(
  ["// 工具结果写回历史前先瘦身：", "const slim = pick(result, ['order_id', 'status', 'eta']);", "history.push({ role: 'tool', tool_call_id: id, content: JSON.stringify(slim) });"].join("\n"),
  "压缩工具结果",
);
tip("检索类工具最容易爆：一次返回 5 段文档，三轮之后历史里就有 15 段没人看的文字。");

step(3, "什么时候压缩，压缩留什么");
table(
  ["规则", "做法"],
  [
    ["触发条件", "输入 token 超过模型窗口的 60%，或历史超过 N 轮"],
    ["永远不压", "system 提示、最新一条用户消息、尚未响应的工具调用"],
    ["必须保留", "订单号、金额、日期、用户明确的决定（这些是后续动作的依据）"],
    ["可以丢", "寒暄、重复确认、已经解决的话题、工具返回里没用到的字段"],
    ["危险做法", "把工具调用和它的结果拆开（有 tool_calls 却没有对应 tool 消息，多数服务会直接报错）"],
  ],
);
console.log(dim(`   提醒：本课 token 为本地估算（lib/tokens.js），用于比较趋势；准确值看接口返回的 usage。`));
console.log(dim(`   当前一次完整历史的输入约 ${estimateRequest({ messages: [SYSTEM, ...TURNS.map((t) => ({ role: "user", content: t }))] })} tokens。`));

outro([
  "短期记忆 = 你每轮重新组装的上下文；它决定成本，也决定答案对不对。",
  "按 token 预算裁剪，而不是按条数；摘要要显式保留 id、金额、日期这类事实。",
  "工具结果是历史里最肥的部分，写回之前先挑字段。",
], "08");
