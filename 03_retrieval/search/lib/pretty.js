// lib/pretty.js —— 终端美化小工具（零依赖，纯 ANSI 转义码）
// 让每一课的输出都有仪式感：分节标题、角色气泡、高亮提示。

const ESC = "[";
const wrap = (code) => (s) => process.stdout.isTTY && !("NO_COLOR" in process.env) ? `${ESC}${code}m${s}${ESC}0m` : String(s);

export const bold = wrap("1");
export const dim = wrap("0");
export const red = wrap("31");
export const green = wrap("32");
export const yellow = wrap("33");
export const blue = wrap("94");
export const magenta = wrap("35");
export const cyan = wrap("36");

/** 课程大标题横幅 */
export function banner(emoji, title) {
  const line = "═".repeat(Math.max(10, title.length * 2 + 8));
  console.log("");
  console.log(cyan(`╔${line}╗`));
  console.log(cyan("║ ") + bold(`${emoji}  ${title}`));
  console.log(cyan(`╚${line}╝`));
  console.log("");
}

/** 小节标题，如 step(1, "先看看没有记忆的对话") */
export function step(n, title) {
  console.log("");
  console.log(bold(yellow(`—— 第 ${n} 步：${title} ` + "—".repeat(6))));
  console.log("");
}

/** 用户发言气泡 */
export function user(text) {
  console.log(green(`🙋 用户: `) + text);
}

/** AI 回复气泡 */
export function ai(text) {
  console.log(magenta(`🤖 AI:  `) + text);
}

/** 工具调用展示 */
export function toolCall(name, args) {
  console.log(blue(`🔧 调用工具 ${bold(name)}(${JSON.stringify(args)})`));
}

/** 工具结果展示 */
export function toolResult(text) {
  console.log(blue(`   ↳ 工具返回: ${text}`));
}

/** 知识点/提示 */
export function tip(text) {
  console.log(dim(`💡 ${text}`));
}

/** 课程结尾：总结 + 引导去下一课 */
export function outro(lines = [], next = "") {
  console.log("");
  console.log(bold(green("✅ 本课打卡完成！你刚刚亲眼见证了：")));
  for (const l of lines) console.log(green(`   • ${l}`));
  if (next) console.log("");
  if (next) console.log(dim(`👉 下一课：npm run lesson -- search ${next}`));
  console.log("");
}

/** 一个字符占几列：中日韩全角算 2 列，其余算 1 列 */
function charWidth(ch) {
  const c = ch.codePointAt(0);
  return (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) ||
    (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) ||
    (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1faff)
    ? 2 : 1;
}

/** 字符串的终端显示宽度（中文一个字占两列，用 String.length 对齐表格会歪） */
export function displayWidth(s) {
  let w = 0;
  for (const ch of s) w += charWidth(ch);
  return w;
}

/** 按显示宽度右侧补空格，超宽则截断 —— 中英混排表格专用 */
export function padEndWide(s, width) {
  let out = "";
  let w = 0;
  for (const ch of s) {
    const cw = charWidth(ch);
    if (w + cw > width) return out + " ".repeat(Math.max(0, width - w));
    out += ch;
    w += cw;
  }
  return out + " ".repeat(width - w);
}

// ───────── 以下是「搜索篇」专用的补充工具 ─────────

/** 去掉 ANSI 颜色码 —— 算宽度时必须先去掉，否则表格会歪。 */
export function stripAnsi(s) {
  // eslint-disable-next-line no-control-regex
  return String(s).replace(/\x1b\[[0-9;]*m/g, "");
}

/** 按显示宽度补齐，但**颜色码不计入宽度**（带颜色的对齐用它，不要用 padEndWide） */
export function padAnsi(s, width) {
  const plain = stripAnsi(s);
  const pad = Math.max(0, width - displayWidth(plain));
  return s + " ".repeat(pad);
}

/** 画一张对齐的表格（中英混排 + 带颜色都安全）。 */
export function table(head, rows) {
  const all = [head, ...rows];
  const widths = head.map((_, c) =>
    Math.max(...all.map((r) => displayWidth(stripAnsi(String(r[c] ?? ""))))),
  );
  const line = () => dim(widths.map((w) => "─".repeat(w + 2)).join(""));
  console.log(line());
  console.log(bold(head.map((h, c) => padAnsi(String(h), widths[c] + 2)).join("")));
  console.log(line());
  for (const r of rows) console.log(r.map((cell, c) => padAnsi(String(cell ?? ""), widths[c] + 2)).join(""));
  console.log(line());
}

/** 一条检索结果：`hit(1, 0.87, "标题", "命中原因")` */
export function hit(rank, score, title, why = "") {
  const s = typeof score === "number" ? score.toFixed(4) : String(score);
  console.log(
    `  ${dim(String(rank).padStart(2))}. ${cyan(s.padStart(8))}  ${title}` +
      (why ? dim(`   ← ${why}`) : ""),
  );
}

/** 查询回显 */
export function query(text) {
  console.log("");
  console.log(green("🔎 查询: ") + bold(text));
}

/** 警告 */
export function warn(text) {
  console.log(yellow(`⚠️  ${text}`));
}

/** 代码/DSL 块回显（会缩进 + 变暗，避免抢戏） */
export function code(text, lang = "") {
  if (lang) console.log(dim(`  ┌─ ${lang} ` + "─".repeat(Math.max(2, 40 - lang.length))));
  for (const l of String(text).split("\n")) console.log(dim("  │ ") + l);
  if (lang) console.log(dim("  └" + "─".repeat(46)));
}

/** 计时器：const t = timer(); ... t("暴力扫描") */
export function timer() {
  const t0 = process.hrtime.bigint();
  return (label) => {
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (label) console.log(dim(`  ⏱  ${label}: ${ms.toFixed(2)} ms`));
    return ms;
  };
}
