#!/usr/bin/env node
// agent.js —— 用自己的框架做成的命令行智能体（第 16 课的成果）
//
// 用法（在仓库根目录执行）：
//   node 02_agents/from-scratch/agent.js "订单 SR-1024 到哪了？"
//   node 02_agents/from-scratch/agent.js "订单 SR-1024 我要退款" --dry-run
//   node 02_agents/from-scratch/agent.js "订单 SR-1024 我要退款" --auto-limit 100
//   node 02_agents/from-scratch/agent.js "滤网保修吗" --trace .tmp/trace.jsonl
//
// 没配 .env 时自动使用模拟模型（会在第一行标明）。

import { createAgent, withLogging, withApproval, withDryRun, withToolCache, withTrace } from "./lib/rockagent.js";
import { announce, usageLine, ledger } from "./lib/model.js";
import { createTrace } from "./lib/trace.js";
import { user, ai, toolCall, toolResult, info, warn, dim, banner } from "./lib/pretty.js";

const argv = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const next = argv[i + 1];
  return next && !next.startsWith("--") ? next : true;
};
// 取参数：跳过 --flag，以及带值的 flag 后面那个值（按位置判断，不用 indexOf —— 问题文本和某个值相同时 indexOf 会认错）
const VALUE_FLAGS = new Set(["--auto-limit", "--max-steps", "--trace"]);
const words = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    if (VALUE_FLAGS.has(argv[i]) && argv[i + 1] && !argv[i + 1].startsWith("--")) i++;
    continue;
  }
  words.push(argv[i]);
}
const task = words.join(" ");

if (!task) {
  console.log(`用法：node 02_agents/from-scratch/agent.js "你的问题" [--dry-run] [--auto-limit 100] [--max-steps 6] [--trace 文件] [--quiet]`);
  process.exit(0);
}

const quiet = Boolean(flag("quiet", false));
const autoLimit = Number(flag("auto-limit", 0));
const traceFile = flag("trace", null);
const trace = typeof traceFile === "string" ? createTrace({ file: traceFile }) : null;

if (!quiet) {
  banner("石头电器售后助手 · 小石", "用 lib/rockagent.js 组装，零第三方依赖");
  announce();
}

const agent = createAgent({
  name: "小石",
  system: [
    "你是石头电器的售后助手小石。",
    "规则：需要事实时必须调用工具，不要凭印象回答；",
    "政策问题要引用条款编号；检索不到依据就说不知道并建议转人工；",
    "退款前必须先 quote_refund 确认金额。",
  ].join("\n"),
  tools: ["get_order", "search_knowledge", "quote_refund", "issue_refund", "book_visit", "issue_coupon"],
  maxSteps: Number(flag("max-steps", 6)),
  maxTokens: 20000,
  middlewares: [
    ...(quiet ? [] : [withLogging((e) => e.kind === "model" && info(`第 ${e.step} 轮 · ${e.detail} · ${e.ms} ms`))]),
    ...(trace ? [withTrace(trace)] : []),
    // 顺序有讲究：预演在审批之前 —— 只是演练，就不该打扰审批人。
    withDryRun(Boolean(flag("dry-run", false))),
    withApproval(async ({ risk, name, args }) => {
      if (risk === "low") return { allow: true };
      const amount = Number(args.amount ?? 0);
      if (amount && amount <= autoLimit) return { allow: true };
      // 真实项目里这里是一条待办、一个审批页或一条 IM 消息。命令行版本直接拒绝并说明。
      return { allow: false, reason: `${name} 属于 ${risk} 风险，金额 ${amount || "未知"}，超出自动额度 ${autoLimit}` };
    }),
    withToolCache(),
  ],
  onEvent: (event) => {
    if (quiet) return;
    if (event.kind === "tool") {
      toolCall(event.name, event.args);
      (event.ok ? toolResult : warn)(event.content.slice(0, 140), event.ms);
    }
  },
});

if (!quiet) user(task);
const result = await agent.run(task);
ai(result.answer || "（没有最终回答）");
const savedTrace = trace ? trace.save() : null; // --quiet 也要落盘：trace 是给机器看的，不是给终端看的
if (!quiet) {
  console.log("");
  console.log(dim(`停止原因：${result.stop}（${result.why}）· ${result.steps} 轮 · ${usageLine()}`));
  if (savedTrace) console.log(dim(`trace 已写入：${savedTrace}`));
}
process.exitCode = result.stop === "answer" ? 0 : 1;
if (ledger.errors) process.exitCode = 1;
