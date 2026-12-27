import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { start } from "../../lib/cli.js";
import { example, calculate, summary } from "../../lib/catalog.js";
import { reviewer } from "../../lib/policies.js";
import { planBudget } from "../01-budget/main.js";

// 同一份草稿的 ID 绑定金额、审批人和本次申请。每次重新申请都会产生新编号。
const fingerprint = text => createHash("sha256").update(text).digest("hex").slice(0, 16);

export async function prepare(ctx, question) {
  const { quote } = await planBudget(ctx, question);
  if (!quote.missing) return "库存充足，无需采购。";
  if (quote.balance < 0) return summary(quote) + " 超预算，未生成草稿。";
  const owner = reviewer(quote.total);
  const text = JSON.stringify({ request: randomUUID(), quote, owner }, null, 2);
  const id = fingerprint(text);
  mkdirSync(ctx.dataDir, {recursive: true});
  writeFileSync(join(ctx.dataDir, id + ".draft.json"), text, {flag: "wx", mode: 0o600});
  return [summary(quote), "草稿 " + id + " 等待" + owner + "审批。仅模拟，请核对后选择一条命令。",
    "npm run lesson -- enterprise 03 --approve " + id,
    "npm run lesson -- enterprise 03 --reject " + id].join("\n");
}

// 审批是人输入的独立命令。模型的工具列表里没有 decide。
export function decide(dir, id, approved) {
  if (!/^[0-9a-f]{16}$/.test(id)) throw new Error("请填写草稿显示的 16 位编号。");
  let text;
  try { text = readFileSync(join(dir, id + ".draft.json"), "utf8"); }
  catch (err) { if (err.code === "ENOENT") throw new Error("未找到这份草稿。"); throw err; }
  if (fingerprint(text) !== id) throw new Error("草稿内容变更，请重新申请。");
  const { quote, owner } = JSON.parse(text);
  const file = join(dir, id + ".receipt.json");
  const result = approved ? "批准" : "驳回";
  const receipt = { id, result, owner, quote, at: new Date().toISOString() };
  try {
    if (approved && (JSON.stringify(calculate(quote)) !== JSON.stringify(quote) || reviewer(quote.total) !== owner)) {
      throw new Error("库存、价格或审批规则已变更，请重新申请。");
    }
    // 排他创建，重复点击不能覆盖已有决定。
    writeFileSync(file, JSON.stringify(receipt, null, 2), {flag: "wx", mode: 0o600});
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
    const saved = JSON.parse(readFileSync(file, "utf8"));
    if (saved.result !== result) throw new Error("已有" + saved.result + "回执，不能改判。");
    return id + " 已" + result + "，沿用原回执 " + saved.at + "。未实际下单。";
  }
  return id + " 已" + result + "，" + quote.item + " " + quote.total + " 元。未实际下单。";
}

await start(import.meta.url, {title: "03 · 采购审批助手", example, run: prepare, decide});
