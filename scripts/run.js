import { readdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import "../lib/load-env.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const tracks = {
  start: "00_start", basics: "01_foundations", advanced: "05_advanced",
  scratch: "02_agents/from-scratch/lessons",
  langchain: "02_agents/langchain/lessons", claude: "02_agents/claude-agent-sdk/lessons",
  search: "03_retrieval/search/lessons", mcp: "04_mcp/lessons",
};
let [track, number, ...args] = process.argv.slice(2);
if (track && /^\d+$/.test(track)) { number = track; track = "langchain"; }
if (!track) {
  console.log("学习顺序：start → basics → scratch → langchain / claude → search → mcp → advanced\n示例：npm run lesson -- start\n      npm run lesson -- langchain 01\n列出分支课程：npm run lesson -- search");
  process.exit(0);
}
if (!Object.hasOwn(tracks, track)) {
  console.error(`未知分支：${track}。可选：${Object.keys(tracks).join(', ')}`);
  process.exit(1);
}
let dir = path.join(root, tracks[track]);
if (!["start", "basics", "advanced"].includes(track)) {
  const lessons = readdirSync(dir).filter(d => /^\d{2}-/.test(d)).sort();
  if (!number) { console.log(lessons.join("\n")); process.exit(0); }
  const match = /^\d{1,2}$/.test(number) && lessons.find(d => d.startsWith(number.padStart(2,"0")+"-"));
  if (!match) { console.error(`找不到课程：${track} ${number}`); process.exit(1); }
  dir = path.join(dir, match);
} else if (number) args.unshift(number);
const entry = path.join(dir, "main.js");
console.log(`\n运行 ${path.relative(root, entry)}\n`);
const cwd = ["claude", "search", "mcp"].includes(track) ? path.resolve(dir, "../..") : root;
const child = spawn(process.execPath, [entry, ...args], { stdio: "inherit", cwd });
child.on("error", error => { console.error(error.message); process.exitCode = 1; });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
