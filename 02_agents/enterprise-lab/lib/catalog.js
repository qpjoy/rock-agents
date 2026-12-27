// 虚构的仓库盘点和合同价。金额全部用整数元，库存查询不会锁货。
export const catalog = {
  显示器: { stock: 3, price: 900 },
  键盘: { stock: 6, price: 150 },
  耳机: { stock: 0, price: 300 },
};
export const itemField = { type: "string", enum: Object.keys(catalog) };
export const example = "给新同事准备 8 台显示器，预算 5000 元，够吗？";

export function requestedItem(text) {
  const items = Object.keys(catalog).filter(item => text.includes(item));
  return items.length === 1 ? items[0] : undefined;
}

// 只接收一项明确的采购需求。报价和审批都依据原始输入，模型不能改数量或预算。
export function readOrder(text) {
  const item = requestedItem(text);
  const counts = [...text.matchAll(/([+-]?\d+(?:\.\d+)?)\s*(?:台|副|个|套|把|件)/g)];
  const limits = [...text.matchAll(/预算(?:为|是|有|共|上限)?\s*([+-]?\d+(?:\.\d+)?)\s*元/g)];
  const need = Number(counts[0]?.[1]), budget = Number(limits[0]?.[1]);
  if (!item || counts.length !== 1 || limits.length !== 1 || /[\d][,，]\d/.test(text)
      || !Number.isSafeInteger(need) || need < 1 || need > 1000
      || !Number.isSafeInteger(budget) || budget < 0 || budget > 1e8) {
    throw new Error("请指定一种商品、1–1000 的整数数量和整数元预算。例如「8 台显示器，预算 5000 元」。可选显示器、键盘、耳机。");
  }
  return { item, need, budget };
}

export function calculate({ item, need, budget }) {
  const { stock, price } = catalog[item];
  const missing = Math.max(0, need - stock);
  const total = missing * price;
  return { item, need, stock, missing, price, total, budget, balance: budget - total };
}

export function summary(q) {
  const budget = q.balance < 0 ? "超预算 " + -q.balance : "结余 " + q.balance;
  return q.item + " 需求 " + q.need + "，库存 " + q.stock + "，需补 " + q.missing
    + " × " + q.price + " 元 = " + q.total + " 元。预算 " + q.budget + " 元，" + budget + " 元。";
}
