// 第 04 课 · 内置工具 + 权限：让 Agent 动手写文件（JS 版）
import { query } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL, hasKey } from "../../lib/env.js";
import { printMessage } from "../../lib/trace.js";
import { banner, step, user, note, tip, outro, green, red } from "../../lib/pretty.js";

banner("🏗️", "第 04 课 · 内置工具 + 权限：让 Agent 写文件");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

// 准备一个干净的沙盒目录（跑坏了随时删）
const here = path.dirname(fileURLToPath(import.meta.url));
const sandbox = path.join(here, "sandbox");
rmSync(sandbox, { recursive: true, force: true });
mkdirSync(sandbox, { recursive: true });

step(1, "把 Agent 放进「沙盒」，允许它写文件");
note(`工作目录 cwd = ${sandbox}`);
note("permissionMode: 'acceptEdits' → 自动放行 cwd 内的文件读写，不用每步都问。");

const prompt =
  "在当前目录创建一个迷你项目：① greeting.js —— 打印一句中文问候；② README.md —— 说明怎么用 node 运行它。文件要能直接跑。";
user(prompt);
console.log("");

for await (const message of query({
  prompt,
  options: {
    cwd: sandbox, // 关键：把它的手脚限制在沙盒里
    permissionMode: "acceptEdits", // 自动放行文件编辑（只在 cwd 内）
    allowedTools: ["Write", "Edit", "Read", "Glob"],
    disallowedTools: ["Bash"], // 这一课先不给它跑命令
    settingSources: [],
    maxTurns: 15,
    model: MODEL,
  },
})) {
  printMessage(message); // 复用第 02 课的轨迹打印器 —— 你会看到 🔧 Write 调用
  if ("result" in message) {
    console.log("");
    console.log(green("🏁 " + String(message.result)));
  }
}

step(2, "看看它到底建了哪些文件");
for (const f of readdirSync(sandbox)) console.log(green("   📄 " + f));

tip("acceptEdits 只自动放行「cwd 里的文件操作」。想跑命令、访问外部，仍要额外授权 —— 权限是分层的。");
outro(
  [
    "permissionMode 控制「默认放不放行」，acceptEdits 让写文件顺畅",
    "cwd 把 Agent 的文件操作圈进一个安全目录",
    "内置 Write/Edit 工具让 Agent 真正产出文件，你没写任何工具代码",
  ],
  "05",
);
