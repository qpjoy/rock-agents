import { start } from "../../lib/cli.js";
import { ask, tool } from "../../lib/agent.js";
import { catalog, itemField, requestedItem } from "../../lib/catalog.js";

// 工具说明给模型看，库存表留在本地。给后续课程传回同一份查询工具。
export const stock = tool("查询一种商品的可用库存。", {item: itemField},
  ({item}) => ({item, stock: catalog[item].stock}));

export async function checkStock(ctx, question) {
  const {answer, evidence} = await ask(ctx, {
    name: "库存助手", question, tools: {stock},
    instruction: "先调用 stock，再用一句话回答库存。商品不明确时请追问。",
  });
  const item = requestedItem(question);
  if (!item) return "请指定一种商品，显示器、键盘或耳机。";
  const row = evidence.find(e => e.result.item === item);
  if (!row) throw new Error("还没查到目标商品，不能确认库存。");
  if (ctx.trace) ctx.log("[模型草稿 · 未核验] " + answer);
  return "[库存记录] " + item + " · " + row.result.stock + " 件可用。";
}

await start(import.meta.url, {
  title: "00 · 库存助手", example: "新团队需要 8 台显示器，现在有多少库存？", run: checkStock,
});
