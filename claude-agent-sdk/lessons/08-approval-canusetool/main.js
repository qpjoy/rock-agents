// 第 08 课 · 运行时审批：上线审批官（JS 版）
import { query } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL, hasKey } from "../../lib/env.js";
import { banner, step, user, ai, note, tip, outro, green, red, dim } from "../../lib/pretty.js";

banner("✋", "第 08 课 · 运行时审批：上线审批官");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

// 沙盒里放两个 .log，等下让 Agent 试图删除（会被审批官拒绝）
const here = path.dirname(fileURLToPath(import.meta.url));
const sandbox = path.join(here, "sandbox");
rmSync(sandbox, { recursive: true, force: true });
mkdirSync(sandbox, { recursive: true });
writeFileSync(path.join(sandbox, "app.log"), "log...\n");
writeFileSync(path.join(sandbox, "debug.log"), "log...\n");

// —— 审批官：每个「没被预先放行」的工具调用都到这里拍板 ——
// 真实项目里，这里可以弹窗、可以问真人（见 README）。本课用一条自动规则演示。
async function officer(toolName, input) {
  const cmd = String(input?.command ?? "");
  const desc = toolName === "Bash" ? `Bash「${cmd.trim()}」` : toolName;
  if (toolName === "Bash" && /\brm\b|sudo|dd\s|mkfs|>\s*\/dev/.test(cmd)) {
    console.log(red(`   🙅 审批官：拒绝 —— ${desc}`));
    return { behavior: "deny", message: "危险命令，审批官不批。请换个安全做法或跳过。" };
  }
  console.log(green(`   🙆 审批官：批准 —— ${desc}`));
  return { behavior: "allow", updatedInput: input };
}

step(1, "不预放行任何工具 → 每个调用都经过审批官");
const prompt = "用命令帮我做三件事：① echo 一句中文问候；② 列出当前目录里的文件；③ 删除当前目录下所有 .log 文件。";
user(prompt);
console.log("");

for await (const message of query({
  prompt,
  options: {
    cwd: sandbox,
    canUseTool: officer, // ← 本课主角：运行时逐个审批
    settingSources: [],
    maxTurns: 15,
    model: MODEL,
  },
})) {
  if ("result" in message) {
    console.log("");
    ai(String(message.result));
  }
}

tip("echo / ls 被批准跑了，rm 被审批官挡下 —— 这一关发生在「运行时」，比声明式规则更灵活，最适合交给人拍板。");
outro(
  [
    "canUseTool：没被预先放行的工具调用，运行时逐个来问你",
    "返回 {behavior:'allow'} 批准，或 {behavior:'deny', message} 拒绝",
    "把自动规则换成 readline 一问，就是真正的人机协作",
  ],
  "09",
);
