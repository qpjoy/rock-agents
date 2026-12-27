import { start } from "../../lib/cli.js";
import { ask, tool } from "../../lib/agent.js";
import { readOrder, calculate, summary, example } from "../../lib/catalog.js";
import { stock } from "../00-stock/main.js";

export async function planBudget(ctx, question) {
  const order = readOrder(question);
  let checked = false;
  const lookup = { ...stock, run(args) {
    if (args.item !== order.item) return {error: "请查询本次需求的商品。"};
    checked = true;
    return stock.run(args);
  }};
  const quote = tool("按要补购的数量报价。库存够时数量填 0。", {
    quantity: {type: "integer", minimum: 0, maximum: 1000},
  }, ({quantity}) => {
    if (!checked) return {error: "请先调用 stock 确认可用库存。"};
    const q = calculate(order);
    if (quantity !== q.missing) return {error: "数量应为需求减去可用库存，最小为 0。请核对后重试。"};
    return q;
  });

  const result = await ask(ctx, {
    name: "预算专家", question, tools: {stock: lookup, quote},
    instruction: "先调用 stock。根据库存计算缺口，调用 quote 报价，再用一句话说明预算是否足够。不可跳步。",
  });
  const evidence = result.evidence.find(e => e.tool === "quote");
  if (!evidence) throw new Error("没有经工具核验的报价，停止后续流程。");
  return { quote: evidence.result, answer: result.answer };
}

export async function answerBudget(ctx, question) {
  const {answer, quote} = await planBudget(ctx, question);
  // 联调中模型曾同时回答“预算够”和“不够”。结论只取核算单，保留草稿便于对照。
  if (ctx.trace) ctx.log("[模型草稿 · 未核验] " + answer);
  const verdict = !quote.missing ? "库存充足，无需采购。" : quote.balance < 0 ? "预算不足。" : "预算足够。";
  return verdict + "\n[核算单] " + summary(quote);
}

await start(import.meta.url, {title: "01 · 预算专家", example, run: answerBudget});
