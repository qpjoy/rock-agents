// 终端显示的小补丁：根目录 lib/pretty.js 没有表格和告警，这里补上。
// 和全仓库一致：角色用文字标签，不靠颜色传递信息；NO_COLOR=1 或重定向时自动退化。
import { dim, red, yellow, green, cyan, displayWidth, padEndWide } from "../../../lib/pretty.js";

export { dim, red, yellow, green, cyan, padEndWide, displayWidth };

export function warn(text) {
  console.log(`${yellow("注意 ▸ ")}${text}`);
}

export function info(text) {
  console.log(`${cyan("信息 ▸ ")}${text}`);
}

export function fail(text) {
  console.log(`${red("错误 ▸ ")}${text}`);
}

export function table(headers, rows) {
  const all = [headers, ...rows.map((r) => r.map((c) => String(c)))];
  const widths = headers.map((_, i) => Math.max(...all.map((r) => displayWidth(String(r[i] ?? "")))));
  const line = dim("─".repeat(widths.reduce((a, b) => a + b + 2, 0)));
  console.log(line);
  console.log(headers.map((h, i) => padEndWide(h, widths[i])).join("  "));
  console.log(line);
  for (const row of rows) console.log(row.map((c, i) => padEndWide(String(c ?? ""), widths[i])).join("  "));
  console.log(line);
}

export function card(title, lines) {
  const width = Math.max(displayWidth(title) + 4, ...lines.map((l) => displayWidth(l) + 4));
  console.log(dim(`┌─ ${title} ${"─".repeat(Math.max(0, width - displayWidth(title) - 4))}`));
  for (const l of lines) console.log(`${dim("│ ")}${l}`);
  console.log(dim(`└${"─".repeat(width)}`));
}

/** 单行进度条，用来消费自定义流事件 */
export function progress(label, done, total) {
  const width = 24;
  const ratio = total ? Math.min(1, Math.max(0, done / total)) : 0;
  const filled = Math.round(ratio * width);
  const bar = "█".repeat(filled) + "·".repeat(width - filled);
  process.stdout.write(`\r${dim(padEndWide(label, 8))} ${bar} ${Math.min(done, total)}/${total}   `);
  if (done >= total) process.stdout.write("\n");
}

/** 本系列的结尾块：下一课的命令要带 comic 这个系列名 */
export function finish(lines, next) {
  console.log("");
  console.log(green("✅ 本课要点"));
  for (const l of lines) console.log(`   · ${l}`);
  if (next) console.log(`\n${dim("👉 下一课：")}npm run lesson -- comic ${next}`);
  console.log("");
}
