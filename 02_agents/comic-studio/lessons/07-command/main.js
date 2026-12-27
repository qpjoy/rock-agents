// 第 07 课 · Command：审核结果直接决定下一步 🎚
// 运行：npm run lesson -- comic 07
//
// 条件边回答「下一步去哪」，Command 回答「下一步去哪 + 顺便改什么」。
// 审核这种场景两件事必须一起做：既要跳转，又要把「谁要返工」写进 State。
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { StateGraph, StateSchema, Command, MemorySaver, START, END } from "@langchain/langgraph";
import { z } from "zod";
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, card, warn, info, finish, green } from "../../lib/ui.js";
import { AssetStore } from "../../lib/assets.js";
import { BudgetGuard } from "../../lib/quality.js";
import { JobBoard } from "../../lib/mockstudio.js";
import { createComicGraph } from "../../lib/graph.js";
import { Budget } from "../../lib/contracts.js";

banner("🎚", "第 07 课 · Command 与帧级增量返工");
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
fs.rmSync(DATA, { recursive: true, force: true });

step(1, "条件边 vs Command：差在「能不能顺手改 State」");
table(["做法", "能跳转", "能改 State", "适合"], [
  ["addConditionalEdges", "能", "不能", "纯路由：看一眼 State 决定走哪条"],
  ["return new Command({goto})", "能", "能（配 update）", "决定走哪条的同时，还要记下为什么"],
  ["return new Command({resume})", "—", "—", "调用方用的：把值送回挂起的 interrupt"],
]);
card("本项目 gate 节点的三个出口", [
  'approve → new Command({ goto: "clips",   update: { token, review: "approve" } })',
  'rework  → new Command({ goto: "produce", update: { token, pending: [要返工的分镜] } })',
  'reject  → new Command({ goto: "stale",   update: { token, review: "reject" } })',
  "",
  "⚠️ 节点里用 Command 跳转，addNode 时必须声明 { ends: [...] }，否则图不知道有这些边。",
]);

step(2, "一个 20 行的最小例子");
const S = new StateSchema({ score: z.number(), path: z.array(z.string()).default(() => []), result: z.string().default(() => "") });
const mini = new StateGraph(S)
  .addNode("judge", (s) => new Command({
    goto: s.score >= 60 ? "pass" : "redo",
    update: { path: [`judge(${s.score})`] },   // 跳转的同时留下痕迹
  }), { ends: ["pass", "redo"] })
  .addNode("pass", (s) => ({ result: "通过", path: [...s.path, "pass"] }))
  .addNode("redo", (s) => ({ result: "打回", path: [...s.path, "redo"] }))
  .addEdge(START, "judge").addEdge("pass", END).addEdge("redo", END)
  .compile();
for (const score of [80, 40]) {
  const r = await mini.invoke({ score });
  console.log(dim(`   score=${score} → ${r.path.join(" → ")} → ${r.result}`));
}

step(3, "帧级增量返工：审核说哪一镜不行，就只重做哪一镜");
const store = new AssetStore(path.join(DATA, "assets"));
const graph = createComicGraph({
  store,
  budget: new BudgetGuard(Budget.parse({ maxTakesPerShot: 4 })),
  jobBoard: new JobBoard(path.join(DATA, "jobs.json")),
  checkpointer: new MemorySaver(),
});
const cfg = { configurable: { thread_id: "cmd-1" } };
const first = await graph.invoke({ premise: { title: "最后一碗面", logline: "打烊前最后一位客人。", shotCount: 4 } }, cfg);
const token = first.__interrupt__[0].value;
console.log(dim(`   首轮完成，4 镜各一张。待审指纹 ${token.digest.slice(0, 16)}`));

const before = Object.fromEntries(store.all("frame").map((a) => [a.shotId, a.take]));
const second = await graph.invoke(
  new Command({ resume: { decision: "rework", digest: token.digest, shots: ["S02"], note: "老板的脸太暗了" } }),
  cfg,
);
const after = Object.fromEntries(store.all("frame").map((a) => [a.shotId, a.take]));

table(["分镜", "审核前", "返工后", "这一镜重画了吗"], Object.keys(before).map((id) => [
  id, `take${before[id]}`, `take${after[id]}`, before[id] === after[id] ? "没有（资产原样复用）" : green("重画了"),
]));
info(`一共只多出图 ${store.all("frame").length - 4} 张 —— 而不是把 4 镜全部重跑一遍。`);
tip("这是「资产只增不改 + 帧级寻址」换来的：返工的粒度 = 你给资产编址的粒度。");

step(4, "返工后，图自己又回到了审核点");
const token2 = second.__interrupt__?.[0]?.value;
console.log(dim(`   新的待审指纹：${token2?.digest.slice(0, 16)}  → 和上一次${token2?.digest === token.digest ? "相同" : "不同（因为 S02 换了一版）"}`));
warn("注意这是个环：gate → produce → gate。能跳出去是因为「返工」这条路必须由人来选，人不选就一直停着 —— 环的出口在人身上，不在代码里。");

const done = await graph.invoke(
  new Command({ resume: { decision: "approve", digest: token2.digest, note: "这版可以" } }),
  cfg,
);
console.log(dim(`   放行 → stop=${done.stop}，成片 ${path.basename(done.film ?? "（无）")}`));

step(5, "三个容易踩的点");
table(["坑", "现象", "怎么办"], [
  ["忘了写 ends", "报错说节点不可达 / 跳转无效", "addNode 第三个参数声明所有可能的 goto"],
  ["Command 里改了没有 reducer 的 key", "并行场景下被覆盖", "update 里的 key 同样走 reducer"],
  ["把 resume 的值当成「下一步指令」", "resume 只是 interrupt() 的返回值", "路由仍然由节点里的代码决定"],
]);

finish([
  "Command = 跳转 + 改 State 一次做完；只跳转用条件边就够了。",
  "节点里 Command 跳转，addNode 必须声明 ends，否则这些边在图里不存在。",
  "返工粒度等于资产编址粒度：能按 (镜头, take) 寻址，就能只重做一镜。",
], "08");
