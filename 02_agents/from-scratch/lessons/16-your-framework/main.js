// 第 16 课 · 做成你自己的框架（结业课）
// 运行：npm run lesson -- scratch 16
import { announce, ledger, resetLedger } from "../../lib/model.js";
import { createAgent, withLogging, withApproval, withDryRun, withToolCache } from "../../lib/rockagent.js";
import { reset, snapshot, POLICIES } from "../../lib/shop.js";
import { fmt } from "../../lib/tokens.js";
import { banner, step, user, ai, table, tip, warn, outro, dim, code, info, toolCall } from "../../lib/pretty.js";

banner("第 16 课 · 你自己的框架", "前 15 课的零件，装成一个 170 行的 createAgent");
announce();

step(1, "五行代码跑一个 Agent");
reset();
resetLedger();
code(
  [
    "const agent = createAgent({",
    "  system: '你是石头电器售后助手小石。',",
    "  tools: ['get_order', 'search_knowledge'],",
    "  maxSteps: 6,",
    "});",
    "const { answer } = await agent.run('订单 SR-1024 到哪了？');",
  ].join("\n"),
  "lib/rockagent.js 的用法",
);
const simple = createAgent({
  system: "你是石头电器售后助手小石。需要事实就调用工具。",
  tools: ["get_order", "search_knowledge"],
  maxSteps: 6,
});
user("订单 SR-1024 到哪了？");
const r1 = await simple.run("订单 SR-1024 到哪了？");
ai(r1.answer);
table(["项目", "值"], [["停止原因", r1.stop], ["轮数", r1.steps], ["可用工具", simple.toolNames.join(", ")], ["输入 tokens", fmt(ledger.promptTokens)]]);
tip("和第 04 课手写的循环一模一样 —— 只是把参数、停止条件和扩展点整理成了一个 API。");

step(2, "扩展点只有一个：中间件（洋葱模型）");
const order = [];
const probe = (tag) => async (ctx, next) => {
  order.push(`${tag} 进入(${ctx.kind})`);
  const out = await next();
  order.push(`${tag} 退出(${ctx.kind})`);
  return out;
};
reset();
const layered = createAgent({
  system: "你是石头电器售后助手小石。",
  tools: ["get_order"],
  maxSteps: 3,
  middlewares: [probe("A"), probe("B")],
});
await layered.run("订单 SR-1024 到哪了？");
code(order.slice(0, 8).join("\n"), "中间件的执行顺序（前 8 条）");
console.log(dim("   A 包着 B，B 包着真正的调用：进入时 A→B，退出时 B→A。日志、审批、预算、缓存都靠这一个机制。"));

step(3, "把第 12~14 课的能力装回来");
reset();
resetLedger();
const hardened = createAgent({
  name: "小石（加固版）",
  system: "你是石头电器售后助手小石。退款前先用 quote_refund 确认金额。",
  tools: ["get_order", "quote_refund", "issue_refund", "issue_coupon"],
  maxSteps: 8,
  maxTokens: 30000,
  middlewares: [
    withLogging((e) => e.kind === "tool" && info(`中间件日志：${e.name} · ${e.ms} ms · ${e.detail}`)),
    withApproval(async ({ risk, args }) => (risk === "high" && Number(args.amount) > 100
      ? { allow: false, reason: "超过 100 元需主管审批" }
      : { allow: true })),
    withDryRun(false),
    withToolCache(),
  ],
  onEvent: (e) => e.kind === "tool" && e.name === "issue_refund" && toolCall(e.name, e.args),
});
user("订单 SR-1024 我要退款。");
const r3 = await hardened.run("订单 SR-1024 我要退款。");
ai(r3.answer);
table(
  ["加固项", "来自哪一课", "本次效果"],
  [
    ["withLogging", "第 14 课", "每次工具执行都有耗时记录"],
    ["withApproval", "第 12 课", snapshot().refunds.length ? "放行了退款" : "拦住了 2399 元退款"],
    ["withToolCache", "第 07 课", "只读工具重复调用不再花钱"],
    ["maxSteps / maxTokens", "第 13 课", `停止原因 ${r3.stop}`],
  ],
);

step(4, "注册你自己的工具：框架真正的价值");
reset();
const tickets = [];
const custom = createAgent({
  system: "你是售后工单助手。把用户的投诉整理成工单并提交。",
  tools: [
    {
      name: "submit_ticket",
      risk: "medium",
      description: "提交一条售后工单。",
      parameters: {
        type: "object",
        properties: {
          order_id: { type: "string", pattern: "^SR-\\d{4}$" },
          category: { type: "string", enum: ["退款", "维修", "咨询", "投诉"] },
          urgency: { type: "string", enum: ["高", "中", "低"] },
          summary: { type: "string" },
        },
        required: ["order_id", "category", "urgency", "summary"],
        additionalProperties: false,
      },
      run: (args) => {
        tickets.push({ ...args, id: `T-${2000 + tickets.length}` });
        return { ticket: tickets.at(-1).id, status: "已创建" };
      },
    },
  ],
  maxSteps: 4,
});
const complaint = "订单 SR-1024 的扫地机器人老卡住，我已经投诉过一次了，很急，帮我整理成工单。";
user(complaint);
const r4 = await custom.run(complaint);
ai(r4.answer);
table(["字段", "值"], Object.entries(tickets[0] ?? { 说明: "本次没有创建工单" }));
tip("自定义工具和内置工具走同一套校验、审批、追踪 —— 这就是「有框架」和「每次重写一遍」的区别。");

step(5, "命令行智能体：把它交给同事用");
code(
  [
    '# 直接问（没配 .env 就用模拟模型，第一行会标明）',
    'node 02_agents/from-scratch/agent.js "订单 SR-1024 到哪了？"',
    "",
    "# 高风险动作先预演，不落库",
    'node 02_agents/from-scratch/agent.js "订单 SR-1024 我要退款" --dry-run',
    "",
    "# 100 元以内自动批，超过就拦住",
    'node 02_agents/from-scratch/agent.js "延误了给我 30 元补偿券" --auto-limit 100',
    "",
    "# 记录 trace，事后回放排错",
    'node 02_agents/from-scratch/agent.js "滤网保修吗" --trace .tmp/trace.jsonl',
  ].join("\n"),
  "agent.js",
);
console.log(dim(`   知识库里现在有 ${POLICIES.length} 条政策；把它换成你自己的数据，这个助手就是你的了。`));

step(6, "结业清单：你自己的智能体要补齐什么");
table(
  ["环节", "最小可用", "本系列对应"],
  [
    ["模型调用", "一个 complete() + 超时", "第 00、13 课"],
    ["上下文", "按 token 预算裁剪 + 关键事实摘要", "第 01、07 课"],
    ["工具", "Schema + 校验 + 错误回传 + 风险分级", "第 02、03、12 课"],
    ["循环", "停止条件（轮数 / token / 时间 / 重复）", "第 04、13 课"],
    ["体验", "流式输出 + 结构化结果", "第 05、06 课"],
    ["记忆", "短期压缩 + 长期事实表", "第 07、08 课"],
    ["知识", "检索工具 + 引用 + 没依据就拒答", "第 09 课"],
    ["编排", "ReAct / 计划-执行 / 拆分专家", "第 10、11 课"],
    ["安全", "审批门 + dry-run + 幂等", "第 12、13 课"],
    ["运维", "trace + 回放 + 黄金集回归", "第 14、15 课"],
  ],
);
warn("别一开始就全上。先把「工具 + 循环 + 停止条件 + 审批」做对，再按线上问题逐项加，这个顺序能救你很多时间。");

outro([
  "框架 = 把循环、工具注册、停止条件和扩展点整理成一个 API，扩展点只留中间件。",
  "自定义工具和内置工具必须走同一套校验、审批和追踪，否则安全就是碰运气。",
  "结业标准不是「能跑通」，而是能说清每个环节出问题时你怎么发现、怎么兜底。",
]);
console.log(dim("  全系列完成。把 lib/shop.js 换成你自己的业务，agent.js 就是你的第一个智能体。\n"));
