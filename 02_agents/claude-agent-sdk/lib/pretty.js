// lib/pretty.js —— 终端美化小工具（零依赖，纯 ANSI 转义码）。
// 与 lib/pretty.py 一一对应，方便你对照 JS / Python 两个版本。
const ESC = "\x1b[";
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

/** 小节标题：step(1, "第一次 query()") */
export function step(n, title) {
  console.log("");
  console.log(bold(yellow(`—— 第 ${n} 步：${title} ` + "—".repeat(6))));
  console.log("");
}

/** 你（用户）说的话 */
export function user(text) {
  console.log(green("🙋 你:     ") + text);
}

/** Claude 的回答 */
export function ai(text) {
  console.log(magenta("🤖 Claude: ") + text);
}

/** Claude 决定调用某个工具 */
export function toolUse(name, input) {
  const args = input && Object.keys(input).length ? dim(" " + JSON.stringify(input)) : "";
  console.log(blue(`🔧 调用工具 ${bold(name)}`) + args);
}

/** 工具返回的结果（自动截断，避免刷屏） */
export function toolResult(text) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  console.log(blue("   ↳ 结果: ") + dim(s.length > 300 ? s.slice(0, 300) + " …" : s));
}

/** 知识点 / 小提示 */
export function tip(text) {
  console.log(dim(`💡 ${text}`));
}

/** 普通灰色说明 */
export function note(text) {
  console.log(dim(text));
}

/** 课程结尾：总结 + 引导去下一课 */
export function outro(lines = [], next = "") {
  console.log("");
  console.log(bold(green("✅ 本课打卡完成！你刚刚亲眼见证了：")));
  for (const l of lines) console.log(green(`   • ${l}`));
  if (next) {
    console.log("");
    console.log(dim(`👉 下一课：npm run lesson -- claude ${next}   （Python: python run.py ${next}）`));
  }
  console.log("");
}
