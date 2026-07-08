// lib/pretty.js —— 终端美化小工具（零依赖，纯 ANSI 转义码）
// 让每一课的输出都有仪式感：分节标题、角色气泡、高亮提示。

const ESC = "[";
const wrap = (code) => (s) => `${ESC}${code}m${s}${ESC}0m`;

export const bold = wrap("1");
export const dim = wrap("2");
export const red = wrap("31");
export const green = wrap("32");
export const yellow = wrap("33");
export const blue = wrap("34");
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
