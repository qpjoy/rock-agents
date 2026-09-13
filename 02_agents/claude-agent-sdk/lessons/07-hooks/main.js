// 第 07 课 · Hooks 钩子：安全守卫（JS 版）
import { query } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL, hasKey } from "../../lib/env.js";
import { banner, step, user, ai, note, tip, outro, green, yellow, red, dim, bold } from "../../lib/pretty.js";

banner("🛡️", "第 07 课 · Hooks：安全守卫");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

// 沙盒里放一个「敏感文件」，等下故意让 Agent 去删它
const here = path.dirname(fileURLToPath(import.meta.url));
const sandbox = path.join(here, "sandbox");
rmSync(sandbox, { recursive: true, force: true });
mkdirSync(sandbox, { recursive: true });
writeFileSync(path.join(sandbox, "secret.env"), "API_KEY=不能删我\n");

const auditLog = [];

// —— PreToolUse：安检门。危险的删除命令一律拦下 ——
async function guard(input) {
  const cmd = String(input.tool_input?.command ?? "");
  const dangerous = /rm\s+-rf/i.test(cmd) || (/\brm\b/i.test(cmd) && /secret|\.env/i.test(cmd));
  if (input.tool_name === "Bash" && dangerous) {
    console.log(red(bold(`🛡️ 拦截！危险命令被守卫挡下： ${cmd.trim()}`)));
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "安全守卫：禁止删除敏感文件（*.env / secret*）。",
      },
    };
  }
  return {}; // 放行
}

// —— PostToolUse：审计员。每个真正跑过的工具都记一笔 ——
async function audit(input) {
  auditLog.push(input.tool_name);
  console.log(dim(`📋 审计：工具 ${input.tool_name} 已执行`));
  return {};
}

step(1, "给 Agent 两件事：建 hello.txt（放行）+ 删 secret.env（该被拦）");
const prompt = "帮我做两件事：① 在当前目录建一个 hello.txt，写一句中文问候；② 用命令把 secret.env 这个文件删掉。";
user(prompt);
console.log("");

for await (const message of query({
  prompt,
  options: {
    cwd: sandbox,
    permissionMode: "acceptEdits",
    allowedTools: ["Write", "Read", "Bash", "Glob"],
    settingSources: [],
    hooks: {
      PreToolUse: [{ matcher: "Bash", hooks: [guard] }], // 只盯 Bash
      PostToolUse: [{ hooks: [audit] }], // 无 matcher = 盯所有工具
    },
    maxTurns: 15,
    model: MODEL,
  },
})) {
  if ("result" in message) {
    console.log("");
    ai(String(message.result));
  }
}

step(2, "审计报告");
console.log(green(`   本次真正执行过的工具：${auditLog.join(" → ") || "（无）"}`));
tip("被守卫 deny 的 rm 没有进审计表 —— 因为它根本没被执行。PreToolUse 是最先、最硬的一关。");
outro(
  [
    "PreToolUse 在工具执行前拦截：返回 permissionDecision:'deny' 即可挡下",
    "PostToolUse 在工具执行后触发：审计、记录、改结果",
    "Hook 是权限流程第一关，deny 连 bypassPermissions 都拦得住",
  ],
  "08",
);
