// doctor.js —— 搜索篇环境体检：npm run check
// 告诉你「哪些课能跑真环境，哪些课会走模拟器」。注意：**全部 16 课都不需要任何真环境**。
import { execFileSync } from "node:child_process";
import { chatEnv, embedEnv, esEnv, pgEnv } from "./lib/env.js";
import { banner, green, yellow, dim, bold, table } from "./lib/pretty.js";

banner("🩺", "搜索修炼手册 · 环境体检");

const rows = [];
const ok = (name, detail) => rows.push([green("✅ " + name), detail]);
const soft = (name, detail) => rows.push([yellow("○  " + name), detail]);

const major = Number(process.versions.node.split(".")[0]);
if (major >= 20) ok("Node.js", `${process.versions.node}（>= 20）`);
else {
  console.log("❌ Node.js 版本太低，请升级到 20 以上");
  process.exit(1);
}
ok("npm 依赖", "本轨道零依赖，什么都不用装 🎉");

// Elasticsearch
const es = esEnv();
if (es) {
  try {
    const res = await fetch(`${es.url}/`, { signal: AbortSignal.timeout(3000) });
    const info = await res.json();
    ok("Elasticsearch", `${es.url} · ${info.version?.number}`);
  } catch (e) {
    soft("Elasticsearch", `配了 ES_URL 但连不上（${e.message}）→ 走 MiniES 模拟器`);
  }
} else {
  soft("Elasticsearch", "未配 ES_URL → 第 04~07/13/14 课走 MiniES 模拟器（能学会，够用）");
}

// PostgreSQL
const pg = pgEnv();
let psql = false;
try { execFileSync("psql", ["--version"], { stdio: "pipe" }); psql = true; } catch { /* 没装 */ }
if (pg && psql) {
  try {
    execFileSync("psql", [pg, "-Atc", "select version()"], { stdio: "pipe", timeout: 5000 });
    ok("PostgreSQL", pg.replace(/:[^:@]*@/, ":****@"));
  } catch {
    soft("PostgreSQL", "配了 PG_URL 但连不上 → 第 08/09 课打印 SQL + JS 模拟执行");
  }
} else {
  soft("PostgreSQL", `${pg ? "本机没有 psql 命令" : "未配 PG_URL"} → 第 08/09 课打印 SQL + JS 模拟执行`);
}

// 模型
const chat = chatEnv();
chat ? ok("聊天模型", `${chat.model}（第 11/12/15 课用得上）`)
     : soft("聊天模型", "未配 → 第 11/12/15 课的 LLM 环节会自动跳过");

const emb = embedEnv();
emb ? ok("嵌入模型", `${emb.model}（向量课效果会好很多）`)
    : soft("嵌入模型", "未配 → 向量课用本地玩具嵌入器（强烈建议配一个，见 .env.example）");

table(["项目", "状态"], rows);

console.log("");
console.log(bold("👉 现在就可以开始：") + " npm run lesson 00");
console.log(dim("   想跑真 ES / PG：docker compose up -d es db，然后在根目录 .env 里加 ES_URL / PG_URL"));
console.log("");
