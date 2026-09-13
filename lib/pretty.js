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
  if (next) console.log(dim(`👉 下一课：npm run lesson ${next}`));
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
