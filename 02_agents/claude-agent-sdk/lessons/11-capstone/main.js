// 第 11 课 · 毕业设计：交互式仓库助手（JS 版）
// 大合体：内置工具 + 自定义工具 + hook + 多轮会话(resume)
import { query, tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL, hasKey } from "../../lib/env.js";
import { printMessage } from "../../lib/trace.js";
import { banner, step, user, note, tip, outro, green, red, dim } from "../../lib/pretty.js";

banner("🎓", "第 11 课 · 毕业设计：交互式仓库助手");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

// —— 第 05 课：自定义工具「记待办」——
const todos = [];
const noteTodo = tool("note_todo", "把用户交代的一条待办事项记下来", { text: z.string() }, async ({ text }) => {
  todos.push(text);
  return { content: [{ type: "text", text: `已记录待办 #${todos.length}：${text}` }] };
});
const memo = createSdkMcpServer({ name: "memo", version: "1.0.0", tools: [noteTodo] });

// —— 第 07 课：审计 hook ——
let toolCalls = 0;
async function audit() {
  toolCalls++;
  return {};
}

// 让助手看「上一级」的教程目录（只读）
const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "..", "..");

const baseOptions = {
  cwd: repoDir,
  systemPrompt: "你是一个友好、简洁的「仓库助手」，帮用户了解这个项目、记录待办。回答用中文，简短。",
  mcpServers: { memo }, // 第 05 课
  allowedTools: ["Read", "Glob", "Grep", "mcp__memo__note_todo"], // 第 01/04/05 课
  disallowedTools: ["Write", "Edit", "Bash"], // 只读不改的安全边界
  hooks: { PostToolUse: [{ hooks: [audit] }] }, // 第 07 课
  settingSources: [],
  maxTurns: 12,
  model: MODEL,
};

// —— 三轮剧本（JS 用 resume 串起多轮，见第 09 课）——
const turns = [
  "先看一眼这个目录的结构，用一句话告诉我这个项目大概是干嘛的。",
  "帮我把「给 README 加上徽章」记成一条待办。",
  "我刚让你记了哪些待办？直接复述给我。",
];

let sessionId;
for (const [i, turn] of turns.entries()) {
  step(i + 1, `第 ${i + 1} 轮对话`);
  user(turn);
  console.log("");
  for await (const m of query({ prompt: turn, options: { ...baseOptions, resume: sessionId } })) {
    if (m.type === "system" && m.subtype === "init") sessionId = m.session_id; // 记住会话 id，下一轮 resume
    printMessage(m);
    if ("result" in m) console.log(green("🏁 " + String(m.result)));
  }
}

console.log("");
console.log(dim(`📋 审计：本次三轮共发生 ${toolCalls} 次工具调用。当前待办：${todos.join("；") || "（空）"}`));
tip("看清了吗——内置工具、你的工具、hook、跨轮记忆，全在这一个程序里协同工作。这就是一个完整的 Agent。");
outro(
  [
    "一个真正的 Agent = 内置工具 + 自定义工具 + hook + 会话 的合体",
    "JS 多轮靠 query() + resume 串起来",
    "你已经把前 11 课的知识点全用上了 —— 毕业快乐！🎓",
  ],
  "",
);
