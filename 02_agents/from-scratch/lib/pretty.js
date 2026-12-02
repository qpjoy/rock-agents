// lib/pretty.js —— 终端显示（零依赖，纯 ANSI）
// 规则：每一行都带文字角色标签（用户 / AI / 工具 / 提示 / 错误），颜色只是辅助。
// 重定向输出或设置 NO_COLOR=1 时自动退化为纯文本，CI 与无色终端都能读。

const ESC = "\u001b[";
const wrap = (code) => (s) =>
  process.stdout.isTTY && !("NO_COLOR" in process.env) ? `${ESC}${code}m${s}${ESC}0m` : String(s);

export const bold = wrap("1");
export const dim = wrap("2");
export const red = wrap("31");
export const green = wrap("32");
export const yellow = wrap("33");
export const blue = wrap("94");
export const magenta = wrap("35");
export const cyan = wrap("36");

/** 课程标题 */
export function banner(title, subtitle = "") {
  console.log("");
  console.log(cyan("══════════════════════════════════════════════════════════"));
  console.log(bold(` ${title}`));
  if (subtitle) console.log(dim(` ${subtitle}`));
  console.log(cyan("══════════════════════════════════════════════════════════"));
}

/** 小节标题 */
export function step(n, title) {
  console.log("");
  console.log(bold(yellow(`—— 第 ${n} 步 · ${title} ${"—".repeat(Math.max(2, 34 - title.length * 2))}`)));
}

export const user = (text) => console.log(green("用户 ▸ ") + text);
export const ai = (text) => console.log(magenta("AI   ▸ ") + text);
export const sys = (text) => console.log(dim("系统 ▸ " + text));
export const tip = (text) => console.log(dim("提示 ▸ " + text));
export const warn = (text) => console.log(yellow("注意 ▸ " + text));
export const fail = (text) => console.log(red("错误 ▸ " + text));
export const info = (text) => console.log(blue("信息 ▸ ") + text);

/** 模型请求工具（注意：这一步只是“说要调用”，还没执行） */
export function toolCall(name, args, id = "") {
  console.log(blue("工具 ▸ ") + `模型请求 ${bold(name)}(${JSON.stringify(args)})` + (id ? dim(` #${id}`) : ""));
}

/** 工具真正执行后的返回值 */
export function toolResult(text, ms) {
  const t = typeof ms === "number" ? dim(` （${ms.toFixed(1)} ms）`) : "";
  console.log(blue("工具 ▸ ") + dim("程序执行结果: ") + String(text).slice(0, 300) + t);
}

/** 课程结尾 */
export function outro(points = [], next = "") {
  console.log("");
  console.log(bold(green("本课要点")));
  for (const p of points) console.log(green("  · ") + p);
  if (next) console.log("\n" + dim(`下一课：npm run lesson -- scratch ${next}`));
  console.log("");
}

const WIDE = [[0x1100, 0x115f], [0x2e80, 0xa4cf], [0xac00, 0xd7a3], [0xf900, 0xfaff],
  [0xfe30, 0xfe6f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x1f300, 0x1faff]];
const charWidth = (ch) => {
  const c = ch.codePointAt(0);
  return WIDE.some(([a, b]) => c >= a && c <= b) ? 2 : 1;
};
export const stripAnsi = (s) => String(s).replace(/\u001b\[[0-9;]*m/g, "");
export function displayWidth(s) {
  let w = 0;
  for (const ch of stripAnsi(s)) w += charWidth(ch);
  return w;
}
const padAnsi = (s, width) => s + " ".repeat(Math.max(0, width - displayWidth(s)));

/** 中英混排也能对齐的表格 */
export function table(head, rows) {
  const all = [head, ...rows].map((r) => r.map((c) => String(c ?? "")));
  const widths = head.map((_, c) => Math.max(...all.map((r) => displayWidth(r[c]))));
  const line = () => dim(widths.map((w) => "─".repeat(w + 2)).join(""));
  console.log(line());
  console.log(bold(head.map((h, c) => padAnsi(String(h), widths[c] + 2)).join("")));
  console.log(line());
  for (const r of rows) console.log(r.map((cell, c) => padAnsi(String(cell ?? ""), widths[c] + 2)).join(""));
  console.log(line());
}

/** 代码 / 报文回显 */
export function code(text, label = "") {
  if (label) console.log(dim(`  ┌─ ${label} ${"─".repeat(Math.max(2, 46 - displayWidth(label)))}`));
  for (const l of String(text).split("\n")) console.log(dim("  │ ") + l);
  if (label) console.log(dim("  └" + "─".repeat(50)));
}

/** 计时器：const t = timer(); ... t("一次模型请求") */
export function timer() {
  const t0 = process.hrtime.bigint();
  return (label) => {
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (label) console.log(dim(`  计时 ${label}: ${ms.toFixed(2)} ms`));
    return ms;
  };
}
