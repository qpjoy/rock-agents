import { start } from "../../lib/cli.js";
import { ask } from "../../lib/agent.js";
import { example, summary } from "../../lib/catalog.js";
import { reviewer } from "../../lib/policies.js";
import { planBudget } from "../01-budget/main.js";
import { consult } from "../02-policy/main.js";

export async function teamReport(ctx, question) {
  // 两位专家共享模型客户端，各自维护消息和工具。制度专家不需要知道具体采购需求。
  const [{quote}, policy] = await Promise.all([
    planBudget(ctx, question),
    consult(ctx, "采购的审批门槛和超预算处理规则是什么？"),
  ]);
  const rule = policy.sources.find(source => source.id === "P1");
  if (!rule) throw new Error("制度专家未交付可核验的 P1，停止生成建议。");

  // 主笔只能拿到报价和命中的条款，不能读两段会话或提交申请。
  const action = !quote.missing ? "直接领用" : quote.balance < 0 ? "调整预算" : "提交审批";
  const {answer} = await ask(ctx, {
    name: "报告主笔",
    instruction: "依据报价与 P1，选择下一步。只输出以下一种原文，直接领用、调整预算、提交审批。",
    question: JSON.stringify({quote, rule}),
  });
  const checked = answer === action;
  ctx.log("[主笔] " + answer + (checked ? " · 复核通过" : " · 与规则不一致，交人工复核"));
  return [
    "采购建议单",
    "[报价] " + summary(quote),
    "[P1] " + rule.text,
    "[建议] " + (checked ? action : "暂停，人工复核") +
      (checked && action === "提交审批" ? "，交" + reviewer(quote.total) + "审批" : "") + "。",
    "本课仅输出报告，不创建草稿或订单。",
  ].join("\n");
}

await start(import.meta.url, {title: "04 · 采购协作组", example, run: teamReport});
