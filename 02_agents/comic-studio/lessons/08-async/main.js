// 第 08 课 · 异步任务全链路：提交 → 轮询 → 暂停 → 续查 → 落盘 ⏳
// 运行：npm run lesson -- comic 08
//
// 出视频是分钟级的异步任务。这意味着你的流水线必须能「活过进程」：
// 关掉终端、机器重启、第二天再来，任务还在跑，State 还在，接着跑就行。
// 这一课会真的起三个子进程，中间还会真的把一个进程杀掉。
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { Command } from "@langchain/langgraph";
import { banner, step, dim } from "../../../../lib/pretty.js";
import { table, card, warn, info, finish, green, red } from "../../lib/ui.js";
import { AssetStore } from "../../lib/assets.js";
import { BudgetGuard } from "../../lib/quality.js";
import { JobBoard } from "../../lib/mockstudio.js";
import { FileSaver } from "../../lib/filesaver.js";
import { createComicGraph } from "../../lib/graph.js";
import { Budget } from "../../lib/contracts.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, "data");
const THREAD = path.join(DATA, "thread.jsonl");
const JOBS = path.join(DATA, "jobs.json");
const MANIFEST = path.join(DATA, "manifest.json");
const phase = process.argv.find((a) => a.startsWith("--phase="))?.split("=")[1];

async function openPipeline() {
  const store = new AssetStore(path.join(DATA, "assets"));
  if (fs.existsSync(MANIFEST)) store.records = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const saver = await FileSaver.open(THREAD);
  const graph = createComicGraph({
    store, saver,
    budget: new BudgetGuard(Budget.parse({})),
    jobBoard: new JobBoard(JOBS),
    checkpointer: saver,
  });
  return { store, saver, graph, cfg: { configurable: { thread_id: "async-1" } } };
}
const persist = (store) => fs.writeFileSync(MANIFEST, JSON.stringify(store.records, null, 2));

// ── 子进程的三个阶段 ──────────────────────────────────────────────────
if (phase === "a") {
  const { store, graph, cfg, saver } = await openPipeline();
  const r = await graph.invoke({ premise: { title: "最后一碗面", logline: "打烊前最后一位客人。", shotCount: 3 } }, cfg);
  persist(store);
  console.log(`[进程A] 回放 ${saver.replayed} 条｜跑到审核点停住，指纹 ${r.__interrupt__[0].value.digest.slice(0, 12)}`);
  process.exit(0);
}
if (phase === "b") {
  const { store, graph, cfg, saver } = await openPipeline();
  const snap = await graph.getState(cfg);
  const token = snap.tasks.flatMap((t) => t.interrupts ?? [])[0].value;
  console.log(`[进程B] 回放 ${saver.replayed} 条检查点，认出挂起的 ${snap.tasks[0].name} 节点`);
  // 模拟「人刚放行，任务刚提交出去，终端就被关掉了」
  const bomb = setTimeout(() => {
    persist(store);
    console.log("[进程B] ☠️  被强制终止（模拟关终端 / 机器重启）");
    process.exit(0);
  }, 2500);
  await graph.invoke(new Command({ resume: { decision: "approve", digest: token.digest } }), cfg);
  clearTimeout(bomb);
  persist(store);
  console.log("[进程B] 居然跑完了（任务太快，把 COMIC_JOB_MS 调大些）");
  process.exit(0);
}
if (phase === "c") {
  const { store, graph, cfg, saver } = await openPipeline();
  console.log(`[进程C] 回放 ${saver.replayed} 条检查点，接着跑`);
  const r = await graph.invoke(null, cfg);
  persist(store);
  console.log(`[进程C] stop=${r.stop}｜成片 ${r.film ? path.basename(r.film) : "（无）"}`);
  process.exit(0);
}

// ── 主进程：讲解 + 调度三个子进程 ────────────────────────────────────
banner("⏳", "第 08 课 · 异步任务全链路");
fs.rmSync(DATA, { recursive: true, force: true });

step(1, "异步任务长什么样");
card("真实的视频模型（这里是火山方舟 seedance 的形状）", [
  "POST /contents/generations/tasks   → { id: 'cgt-xxx' }     只拿到一个任务号",
  "GET  /contents/generations/tasks/{id} → { status: 'running' }  自己轮询",
  "                                      → { status: 'succeeded', content: { video_url } }",
  "",
  "一次出片几十秒到几分钟。你不能把进程挂在那儿等 —— 得能走开。",
]);
table(["环节", "谁来存", "存在哪"], [
  ["任务号和它的状态", "JobBoard", "data/jobs.json"],
  ["整张图的 State", "Checkpointer", "data/thread.jsonl"],
  ["已经产出的资产", "AssetStore", "data/assets/ + manifest.json"],
]);
warn("三样都要落盘。少了任何一样，续跑时都会「从头再来一遍」—— 而重跑一次出片是要花钱的。");

const node = process.execPath;
const self = path.join(HERE, "main.js");
const runChild = (p, env = {}) => {
  const r = spawnSync(node, [self, `--phase=${p}`], { encoding: "utf8", env: { ...process.env, ...env } });
  process.stdout.write(r.stdout.split("\n").filter(Boolean).map((l) => `   ${l}\n`).join(""));
  if (r.status !== 0) console.log(red(`   子进程退出码 ${r.status}：${r.stderr.split("\n").slice(-3).join(" ")}`));
  return r;
};

step(2, "进程 A：跑到审核点就停，然后退出");
runChild("a");
const linesAfterA = fs.readFileSync(THREAD, "utf8").split("\n").filter(Boolean).length;
console.log(dim(`   进程已经没了。磁盘上留下：thread.jsonl ${linesAfterA} 行检查点`));

step(3, "进程 B：全新进程，放行并提交出片任务 —— 然后被强制杀掉");
console.log(dim("   把单个任务的耗时调到 6 秒，这样 2.5 秒时它一定还没完成。"));
runChild("b", { COMIC_JOB_MS: "6000" });
const jobs = JSON.parse(fs.readFileSync(JOBS, "utf8"));
table(["任务号", "分镜", "提交时状态"], Object.values(jobs).map((j) => [j.id, j.shotId, j.status]));
console.log(dim(`   thread.jsonl 现在 ${fs.readFileSync(THREAD, "utf8").split("\n").filter(Boolean).length} 行`));
warn("进程没了，但任务还在服务商那边跑。这就是为什么任务号必须落盘：它是你唯一能找回这次生成结果的凭据。");

step(4, "等一会儿，模拟「第二天再来」");
await new Promise((r) => setTimeout(r, 4000));
const board = new JobBoard(JOBS);
table(["任务号", "现在的状态", "进度"], Object.values(jobs).map((j) => {
  const p = board.poll(j.id);
  return [j.id, p.status === "succeeded" ? green(p.status) : p.status, `${p.progress}%`];
}));

step(5, "进程 C：又一个全新进程，续查并落盘");
runChild("c", { COMIC_JOB_MS: "6000" });

step(6, "三个进程，一条流水线");
const store = new AssetStore(path.join(DATA, "assets"));
store.records = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
table(["进程", "干了什么", "退出时的状态"], [
  ["A", "分镜 + 出图 + 停在审核", "interrupt 挂起"],
  ["B", "放行 + 提交 3 个出片任务", "被杀（任务还在跑）"],
  ["C", "续查 + 落盘 + 合成", `成片 ${store.all("film").length} 份`],
]);
info(`资产一共 ${store.records.length} 份，全部来自三个互不相识的进程 —— 它们之间只通过磁盘上的三个文件通信。`);

step(7, "落盘的三个工程要点");
table(["要点", "为什么", "本项目的做法"], [
  ["续跑要幂等", "同一个任务不能落盘两次", "await_clips 先看资产里有没有这一镜的 clip"],
  ["任务号比结果先落盘", "先提交后崩溃 = 钱花了但找不回来", "clips 节点返回 jobs，由 Checkpointer 立刻存下"],
  ["Checkpointer 要能跨进程", "MemorySaver 一退出就没了", "lib/filesaver.js：写入追加成 JSONL，启动回放"],
]);
warn("lib/filesaver.js 是教学实现（够小、看得懂）。生产上换成官方的 SqliteSaver / PostgresSaver，它们还处理并发和清理。");

finish([
  "异步任务的流水线必须「活过进程」：任务号、图的 State、已出资产，三样都要落盘。",
  "续跑的前提是幂等：节点要先检查「这件事是不是已经做过了」，再决定做不做。",
  "MemorySaver 只够单进程演示；真要停机续跑，得换成会落盘的 Checkpointer。",
], "09");
