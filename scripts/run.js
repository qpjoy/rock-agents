// scripts/run.js —— 课程运行器
// 用法:  npm run lesson 05     （运行第 05 课）
//        npm run lesson        （列出全部课程）
import { readdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lessonsDir = path.join(root, "lessons");
const lessons = readdirSync(lessonsDir).filter((d) => /^\d{2}-/.test(d)).sort();

const arg = process.argv[2];

if (!arg) {
  console.log("\n📚 全部课程（npm run lesson <编号> 开始学习）：\n");
  for (const l of lessons) console.log(`   ${l.slice(0, 2)}  ${l.slice(3)}`);
  console.log("\n例如：npm run lesson 01\n");
  process.exit(0);
}

const num = arg.padStart(2, "0");
const match = lessons.find((l) => l.startsWith(num + "-"));
if (!match) {
  console.error(`❌ 找不到第 ${num} 课。运行 npm run lesson 查看全部课程。`);
  process.exit(1);
}

const entry = path.join(lessonsDir, match, "main.js");
console.log(`\n🚀 正在运行 lessons/${match}/main.js ...`);
const child = spawn(process.execPath, [entry], { stdio: "inherit", cwd: root });
child.on("exit", (code) => process.exit(code ?? 0));
