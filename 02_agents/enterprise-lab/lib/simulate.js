// 规则模拟器只认识本系列的练习。它提出工具请求，不能读库存、算报价或直接访问制度库。
import { requestedItem, readOrder, summary } from "./catalog.js";

export function simulate(messages, tools) {
  const last = messages.findLastIndex(m => m.role === "user");
  const question = messages[last].content;
  const seen = messages.slice(last + 1).filter(m => m.role === "tool").map(m => JSON.parse(m.content));
  const has = name => tools.some(t => t.function.name === name);
  const say = content => ({role: "assistant", content});
  const request = (name, args) => ({
    role: "assistant", content: null,
    tool_calls: [{type: "function", id: "demo-" + messages.length,
      function: {name, arguments: JSON.stringify(args)}}],
  });

  if (has("search_policy")) {
    if (!seen.length) return request("search_policy", {query: question});
    const { hits } = seen.at(-1);
    return say(hits?.length ? hits.map(h => "[" + h.id + "] " + h.text).join("\n") : "现有条款没有依据。");
  }
  if (has("stock")) {
    const item = requestedItem(question);
    if (!item) return say("请指定一种商品，显示器、键盘或耳机。");
    if (!seen.length) return request("stock", {item});
    if (!has("quote")) return say(item + "可用库存为 " + seen[0].stock + "。");
    if (seen.length === 1) return request("quote", {quantity: Math.max(0, readOrder(question).need - seen[0].stock)});
    return say(summary(seen.at(-1)));
  }
  // 主笔只看两位专家交付的事实卡片，无法调用专家工具。
  const {quote} = JSON.parse(question);
  if (quote.need <= quote.stock) return say("直接领用");
  return say(quote.total > quote.budget ? "调整预算" : "提交审批");
}
