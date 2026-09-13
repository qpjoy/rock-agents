// lib/trace.js —— 把一条 SDK 消息漂亮地打印出来（第 02 课教你亲手拆，之后几课直接复用）。
import { ai, toolUse, toolResult, dim } from "./pretty.js";

/** 把工具结果的 content（可能是字符串或块数组）取成一段文本 */
export function blockText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => c.text ?? "").join(" ");
  return String(content ?? "");
}

/** 打印一条消息（system / assistant / user 三种；result 交给各课自己处理最终答案） */
export function printMessage(message) {
  if (message.type === "system") {
    if (message.subtype === "init") {
      console.log(dim(`⚙️  会话已初始化（session ${String(message.session_id).slice(0, 8)}…）`));
    }
  } else if (message.type === "assistant") {
    for (const block of message.message?.content ?? []) {
      if (block.type === "text") {
        const t = block.text.trim();
        if (t) ai(t);
      } else if (block.type === "tool_use") {
        toolUse(block.name, block.input);
      }
      // block.type === "thinking" 本教程略过
    }
  } else if (message.type === "user") {
    for (const block of message.message?.content ?? []) {
      if (block.type === "tool_result") toolResult(blockText(block.content));
    }
  }
}
