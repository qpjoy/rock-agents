#!/usr/bin/env node
// 漫剧工坊 · 命令行一键出片（本系列的结业成果）
//
//   node 02_agents/comic-studio/studio.js "打烊前最后一位客人，点了一碗不在菜单上的面。"
//   node 02_agents/comic-studio/studio.js "……" --shots 5 --defect S02      # 人为制造废帧，看返工
//   node 02_agents/comic-studio/studio.js "……" --ask                        # 停在审核点，等你下一条命令
//   node 02_agents/comic-studio/studio.js --approve approve                  # 续跑同一个线程
//   node 02_agents/comic-studio/studio.js --approve rework --shots-redo S02  # 只重做这一镜
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "@langchain/langgraph";
import { banner, step, tip, outro, dim } from "../../lib/pretty.js";
import { table, card, warn, info, fail, green, red, cyan } from "./lib/ui.js";
import { AssetStore } from "./lib/assets.js";
import { BudgetGuard } from "./lib/quality.js";
import { JobBoard } from "./lib/mockstudio.js";
import { FileSaver } from "./lib/filesaver.js";
import { createComicGraph } from "./lib/graph.js";
import { textBackend } from "./lib/model.js";
import { imageBackend } from "./lib/imaging.js";
import { hasFFmpeg, probe } from "./lib/video.js";
import { Budget } from "./lib/contracts.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const VALUE_FLAGS = new Set(["--shots", "--title", "--out", "--thread", "--defect", "--approve", "--shots-redo", "--max-takes"]);
const flag = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const next = argv[i + 1];
  return next && !next.startsWith("--") ? next : true;
};
const words = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    if (VALUE_FLAGS.has(argv[i]) && argv[i + 1] && !argv[i + 1].startsWith("--")) i++;
    continue;
  }
  words.push(argv[i]);
}

if (argv.includes("--help") || (!words.length && !flag("approve"))) {
  console.log(`用法：node 02_agents/comic-studio/studio.js "一句话梗概" [选项]

  --title 名字        片名（默认取梗概前 8 个字）
  --shots 4           分镜数量 2~8
  --defect S02        人为让这一镜第一次出图是废帧，用来看质量闭环返工
  --max-takes 3       单镜最多重做几次
  --yes               无人值守：到了审核点自动放行（默认会停下来等你）
  --approve 决定      续跑一个停住的线程：approve / rework / reject
  --shots-redo S02    配合 --approve rework 使用，指定要返工的分镜
  --out 目录          产物目录（默认 02_agents/comic-studio/data/film）
  --thread 名字       线程名，换一个就是另一部片子
  --quiet             只打印结果`);
  process.exit(0);
}

const quiet = argv.includes("--quiet");
const outDir = String(flag("out", path.join(HERE, "data", "film")));
const threadId = String(flag("thread", "film-1"));
const decision = flag("approve", null);

if (!quiet) {
  banner("🎬", "漫剧工坊 · LangGraph 全流程");
  table(["环节", "后端"], [
    ["文本（分镜 / 评审）", textBackend().label],
    ["画面（出图 / 出片）", imageBackend().label],
    ["合成（MP4）", hasFFmpeg() ? "ffmpeg 已就绪" : "没找到 ffmpeg，出片会跳过"],
  ]);
}

const store = new AssetStore(path.join(outDir, "assets"));
const budget = new BudgetGuard(Budget.parse({ maxTakesPerShot: Number(flag("max-takes", 3)) }));
const jobBoard = new JobBoard(path.join(outDir, "jobs.json"));
const saver = await FileSaver.open(path.join(outDir, "thread.jsonl"));
const defects = new Set(String(flag("defect", "") || "").split(",").filter(Boolean));

// 已经入库的资产要先读回 store，否则续跑时 take 号会从 1 重来
const manifest = path.join(outDir, "manifest.json");
if (fs.existsSync(manifest)) store.records = JSON.parse(fs.readFileSync(manifest, "utf8"));

// 默认会停在审核点等人 —— 这正是本项目的主张。--yes 才是无人值守。
const autoApprove = argv.includes("--yes");
const graph = createComicGraph({
  store, budget, jobBoard, defects, checkpointer: saver,
  approver: autoApprove ? async (payload) => ({ decision: "approve", digest: payload.digest, note: "--yes 自动放行" }) : null,
});
const config = { configurable: { thread_id: threadId } };

const premise = {
  title: String(flag("title", words.join(" ").slice(0, 8) || "无题")),
  logline: words.join(" ") || "打烊前最后一位客人，点了一碗不在菜单上的面。",
  shotCount: Number(flag("shots", 4)),
};

let input;
if (decision) {
  const snapshot = await graph.getState(config);
  if (!snapshot.tasks?.length) {
    fail(`线程 ${threadId} 没有停在审核点，没什么可续的。`);
    process.exit(1);
  }
  const pendingToken = snapshot.tasks.flatMap((t) => t.interrupts ?? [])[0]?.value;
  input = new Command({
    resume: {
      decision: String(decision),
      digest: pendingToken?.digest,
      shots: String(flag("shots-redo", "") || "").split(",").filter(Boolean),
      note: "命令行审核",
    },
  });
  if (!quiet) info(`续跑线程 ${threadId}（回放了 ${saver.replayed} 条检查点），决定：${decision}`);
} else {
  input = { premise };
  if (!quiet) step(1, `开工：《${premise.title}》 ${premise.shotCount} 镜`);
}

// 自定义流：进度全部来自节点里的 config.writer，不是 console.log
const counts = { render: 0, judged: 0, poll: 0 };
let interrupted = null;
let finalState = null;

for await (const [ns, mode, chunk] of await graph.stream(input, {
  ...config,
  streamMode: ["custom", "updates"],
  subgraphs: true,
})) {
  if (mode === "custom" && !quiet) {
    const where = ns.length ? dim(`[${ns[0].split(":")[0]}] `) : "";
    if (chunk.type === "phase") step(2, `阶段：${chunk.name}`);
    if (chunk.type === "round") console.log(`${where}${dim("出图轮次 ▸ ")}${chunk.reason}：${chunk.shots.join(" ")}`);
    if (chunk.type === "render") counts.render += 1;
    if (chunk.type === "judged") {
      counts.judged += 1;
      const mark = chunk.verdict === "pass" ? green("通过") : chunk.verdict === "rework" ? "返工" : red("放弃");
      console.log(`${where}${dim("出图 ▸ ")}${chunk.shotId} take${chunk.take} → ${mark}（${chunk.score} 分）`);
    }
    if (chunk.type === "triage" && chunk.rework.length) {
      console.log(`${where}${dim("汇总 ▸ ")}需要返工：${chunk.rework.join(" ")}（已出图 ${chunk.budget.renders} 张）`);
    }
    if (chunk.type === "gate") console.log(`${dim("审核 ▸ ")}${chunk.frames} 镜待审，指纹 ${cyan(chunk.digest)}`);
    if (chunk.type === "submitted") console.log(`${dim("出片 ▸ ")}${chunk.shotId} 已提交 ${chunk.jobId}`);
    if (chunk.type === "poll" && chunk.status === "succeeded") console.log(`${dim("出片 ▸ ")}${chunk.shotId} 完成`);
    if (chunk.type === "compose") console.log(`${dim("合成 ▸ ")}拼接 ${chunk.clips} 个片段`);
  }
  if (mode === "updates" && ns.length === 0) {
    if (chunk.__interrupt__) interrupted = chunk.__interrupt__[0].value;
  }
}

fs.writeFileSync(manifest, JSON.stringify(store.records, null, 2));

if (interrupted) {
  console.log("");
  // 片名要从恢复出来的 State 里读：续跑时命令行上并没有再给一次梗概
  const paused = (await graph.getState(config)).values;
  card("待审核", [
    `片名：${paused.storyboard?.title ?? premise.title}`,
    `指纹：${interrupted.digest}`,
    ...interrupted.items.map((i) => `  ${i.key}  ${i.sha256.slice(0, 16)}…`),
    ...(interrupted.giveups.length ? ["放弃的镜头："] : []),
    ...interrupted.giveups.map((g) => `  ${g}`),
  ]);
  tip(`放行：node 02_agents/comic-studio/studio.js --approve approve --out ${outDir} --thread ${threadId}`);
  tip(`返工：node 02_agents/comic-studio/studio.js --approve rework --shots-redo S02 --out ${outDir} --thread ${threadId}`);
  process.exit(0);
}

finalState = (await graph.getState(config)).values;

console.log("");
table(["分镜", "景别", "最终 take", "评分", "裁决"], (finalState.storyboard?.shots ?? []).map((s) => {
  const r = finalState.reports.filter((x) => x.shotId === s.id).at(-1);
  return [s.id, s.size, r?.take ?? "—", r?.semanticScore ?? "—", r?.verdict === "pass" ? "通过" : r?.verdict ?? "—"];
}));

const film = finalState.assets.find((a) => a.kind === "film");
if (film) {
  const meta = await probe(film.path);
  info(`成片：${film.path}`);
  info(`${meta.seconds.toFixed(1)} 秒 · ${meta.width}×${meta.height} · ${meta.codec} · ${(film.bytes / 1024).toFixed(0)} KB`);
  const srt = finalState.assets.find((a) => a.kind === "subtitle");
  if (srt) info(`字幕：${srt.path}（播放器里挂上就有中文台词）`);
} else {
  warn(`没有成片，停止原因：${finalState.stop}`);
}

outro([
  `出图 ${budget.renders} 张 · 资产 ${store.records.length} 份 · 用时 ${(budget.elapsedMs / 1000).toFixed(1)} 秒`,
  `所有中间产物都在 ${outDir}，资产只增不改，历史 take 都留着`,
]);
