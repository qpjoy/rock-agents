// 第 04 课 · 子图：把一个分镜的生命周期装进盒子 📦
// 运行：npm run lesson -- comic 04
//
// 出图这件事本身就是一张小图：画 → 判 → 要不要重画。
// 把它做成子图有三个好处：父图变干净、这张小图能单独跑单独测、流里能按命名空间分开看。
import { Send } from "@langchain/langgraph";
import { z } from "zod";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, card, warn, info, finish } from "../../lib/ui.js";
import { AssetStore } from "../../lib/assets.js";
import { BudgetGuard } from "../../lib/quality.js";
import { JobBoard } from "../../lib/mockstudio.js";
import { createComicGraph } from "../../lib/graph.js";
import { Budget } from "../../lib/contracts.js";

banner("📦", "第 04 课 · 子图");
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
fs.rmSync(DATA, { recursive: true, force: true });

step(1, "共享 State 的子图，可以直接当成一个节点");
card("两种接法，选哪种只看一件事：父子的 State 是不是同一套 key", [
  "共享 key   builder.addNode('produce', renderGraph)     直接塞，不用写胶水",
  "不共享     builder.addNode('produce', async (state) => {  自己写转换函数",
  "             const out = await renderGraph.invoke({ ... });",
  "             return { assets: out.frames };",
  "           })",
]);
tip("本项目用第一种：子图和父图共用 assets / reports / pending / log 这几个通道，所以一行就接上了。");

step(2, "子图内部是一个环：画 → 判 → 还要不要再画");
card("lib/graph.js 里的 renderGraph", [
  "plan    ──Send 扇出──▶ render ──▶ triage",
  "  ▲                                 │",
  "  └────── pending 非空就再来一轮 ────┘",
  "",
  "跳出这个环靠的不是「判断够好了」，是 triage 里预算已经把 rework 变成了 giveup（第 05 课）。",
]);
warn("图里有环，就必须有一个单调递减的量保证它停。这里是「剩余预算」，不是「质量」—— 质量不保证单调。");

step(3, "subgraphs: true：流里能看见是谁在说话");
const store = new AssetStore(path.join(DATA, "assets"));
const graph = createComicGraph({
  store,
  budget: new BudgetGuard(Budget.parse({ maxTakesPerShot: 2 })),
  jobBoard: new JobBoard(path.join(DATA, "jobs.json")),
  defects: new Set(["S02"]),
  approver: async (p) => ({ decision: "approve", digest: p.digest }),
});

const rows = [];
for await (const [ns, mode, chunk] of await graph.stream(
  { premise: { title: "最后一碗面", logline: "打烊前最后一位客人。", shotCount: 3 } },
  { streamMode: ["updates"], subgraphs: true },
)) {
  if (mode !== "updates") continue;
  const node = Object.keys(chunk)[0];
  rows.push([ns.length ? ns[0].split(":")[0] : "（父图）", node, summarize(chunk[node])]);
}
table(["来自哪张图", "节点", "这一步写了什么"], rows.slice(0, 14));
if (rows.length > 14) console.log(dim(`   …… 还有 ${rows.length - 14} 条`));
info("命名空间 produce:<uuid> 就是子图的那次调用。不开 subgraphs:true 的话，子图里发生的一切你都看不见。");

function summarize(update) {
  if (!update || typeof update !== "object") return String(update);
  const parts = [];
  for (const [k, v] of Object.entries(update)) {
    if (Array.isArray(v)) parts.push(`${k}[${v.length}]${k === "log" ? `：${String(v[0]).slice(0, 28)}` : ""}`);
    else if (v && typeof v === "object") parts.push(`${k}{…}`);
    else if (v !== undefined && v !== null) parts.push(`${k}=${String(v).slice(0, 20)}`);
  }
  return parts.join(" ") || "（无）";
}

step(4, "什么时候该拆子图");
table(["情况", "拆不拆", "理由"], [
  ["一段逻辑自己就是「循环直到满意」", "拆", "环关在盒子里，父图只看到「进去、出来」"],
  ["这段逻辑要能单独测", "拆", "子图能 compile 之后独立 invoke"],
  ["父子共享大部分 State", "拆，直接当节点", "不用写转换函数"],
  ["只是想把三个节点归一组", "别拆", "子图有调用开销和命名空间噪音，不值"],
  ["需要各自独立的 Checkpointer", "别拆", "子图跟着父图的线程走，不是独立线程"],
]);

finish([
  "共享 State key 的子图可以直接当节点用，不用写一行胶水代码。",
  "环要关在子图里，而且必须有一个单调递减的量（这里是预算）保证跳得出来。",
  "subgraphs: true 才能在流里看见子图；排错时这个开关比加日志有用得多。",
], "05");
