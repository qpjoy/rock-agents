// 第 03 课 · 自定义 reducer 与「只增不改」的资产库 🗄
// 运行：npm run lesson -- comic 03
//
// State 的每个 key 都是一个「通道」，通道上挂着一条合并策略。
// 默认策略是「新值覆盖旧值」—— 这在串行时没问题，在并行时是事故。
import { StateGraph, StateSchema, ReducedValue, Send, START, END } from "@langchain/langgraph";
import { z } from "zod";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, card, warn, info, finish, padEndWide } from "../../lib/ui.js";
import { appendAssets } from "../../lib/state.js";
import { AssetStore } from "../../lib/assets.js";
import { mockRenderFrame, mockStoryboard } from "../../lib/mockstudio.js";
import { Premise } from "../../lib/contracts.js";

banner("🗄", "第 03 课 · reducer 与只增不改的资产库");
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
fs.rmSync(DATA, { recursive: true, force: true });

step(1, "默认策略是覆盖，而并行时「谁最后写」是不确定的");
table(["写法", "合并策略", "并行时的后果"], [
  ["z.string()", "LastValue：只收一个值", "两路同时写 → 直接报错"],
  ["z.array(...)", "LastValue：只收一个值", "两路同时写 → 直接报错"],
  ["ReducedValue(..., {reducer})", "你说了算", "按你的规则合并"],
]);
tip("LangGraph 宁可报错也不替你猜。报错总比「数据悄悄少了一半」强。");

step(2, "三种最常用的 reducer");
const demos = [
  ["拼接 concat", (a, b) => a.concat(b), "日志、事件流 —— 只追加，不关心重复"],
  ["去重追加", appendAssets, "资产 —— 同一个 (kind,shotId,take) 只留一份"],
  ["整体替换", (_a, b) => b, "待办列表 —— 由汇总节点一次性重写"],
];
for (const [name, fn, when] of demos) {
  const left = [{ kind: "frame", shotId: "S01", take: 1 }];
  const right = [{ kind: "frame", shotId: "S01", take: 1 }, { kind: "frame", shotId: "S02", take: 1 }];
  const out = fn(left, right);
  console.log(`  ${padEndWide(name, 14)} ${JSON.stringify(out).slice(0, 92)}`);
  console.log(dim(`               用在：${when}`));
}

step(3, "本项目的资产 reducer：只增不改");
card("lib/state.js", [
  "export function appendAssets(left, right) {",
  "  const seen = new Set(left.map(a => `${a.kind}/${a.shotId}#${a.take}`));",
  "  return left.concat(right.filter(a => !seen.has(`${a.kind}/${a.shotId}#${a.take}`)));",
  "}",
]);
console.log(dim("   为什么不是覆盖：返工产生的是 take2，不是「新版的 take1」。"));
console.log(dim("   旧 take 留着才能做历史对照 —— 出了问题你得能回答「第三版到底比第一版好在哪」。"));

const store = new AssetStore(path.join(DATA, "assets"));
const board = mockStoryboard(Premise.parse({ title: "最后一碗面", logline: "打烊前最后一位客人。", shotCount: 2 }));
const shot = board.shots[0];
for (const take of [1, 2, 3]) {
  const bytes = mockRenderFrame({
    shot: { ...shot, prompt: `${shot.prompt} 第${take}版` },
    characters: board.characters,
    seed: 100 + take,
    defect: take === 1 ? "blank" : null,
  });
  store.put({ kind: "frame", shotId: shot.id, bytes });
}
table(["take", "文件", "字节", "sha256 前 12 位"],
  store.historyOf("frame", shot.id).map((a) => [a.take, path.basename(a.path), a.bytes, a.sha256.slice(0, 12)]));
info(`「最新」= take 最大的那条：take${store.latest("frame", shot.id).take}；前两版还在磁盘上，随时能对照。`);

step(4, "指纹停滞：为什么资产要记 sha256");
const same = mockRenderFrame({ shot, characters: board.characters, seed: 999 });
const sameAgain = mockRenderFrame({ shot, characters: board.characters, seed: 999 });
const { sha256 } = await import("../../lib/assets.js");
console.log(dim(`   同样的 shot + 同样的 seed，两次出图的 sha256：`));
console.log(dim(`     ${sha256(same).slice(0, 32)}…`));
console.log(dim(`     ${sha256(sameAgain).slice(0, 32)}…  → ${sha256(same) === sha256(sameAgain) ? "完全相同" : "不同"}`));
warn("如果「返工」没有真的改变提示词或 seed，产物就会和上一版字节相同。再重做一百次也是同一张 —— 第 05 课会用它当停止条件。");

step(5, "reducer 必须和并行顺序无关");
const State = new StateSchema({
  log: new ReducedValue(z.array(z.string()).default(() => []), { reducer: (a, b) => a.concat(b) }),
});
const g = new StateGraph(State)
  .addNode("plan", () => ({}))
  // 故意让每一路的耗时随机：并行的完成顺序本来就不该由你决定
  .addNode("w", async (i) => {
    await new Promise((r) => setTimeout(r, Math.random() * 40));
    return { log: [i.id] };
  })
  .addEdge(START, "plan")
  .addConditionalEdges("plan", () => ["a", "b", "c", "d"].map((id) => new Send("w", { id })), ["w"])
  .addEdge("w", END)
  .compile();
const runs = [];
for (let i = 0; i < 3; i++) runs.push((await g.invoke({})).log.join(""));
console.log(dim(`   跑三次，每一路耗时随机，到达顺序：${runs.join(" / ")}`));
console.log(dim(`   不管哪种顺序，reducer 是拼接，最终集合都一样 —— 这就是「顺序无关」。`));
table(["性质", "要求", "本项目哪里用到"], [
  ["结合律", "(a⊕b)⊕c 和 a⊕(b⊕c) 要一样", "日志拼接、资产追加"],
  ["幂等", "同一条数据合两次，结果不变", "资产按 (kind,shotId,take) 去重"],
  ["顺序无关", "并行完成顺序不影响最终结果", "报告按 key 覆盖，不按到达顺序"],
]);
warn("最常见的错误是写一个「累加计数」的 reducer，然后在重试场景下数字翻倍 —— 它不幂等。");

finish([
  "State 的每个 key 都是一条带合并策略的通道；默认是覆盖，并行时必须自己给 reducer。",
  "资产只增不改：返工产生新 take，旧 take 留着做历史对照，这比「原地更新」好查得多。",
  "reducer 要满足结合律、幂等、顺序无关 —— 否则它会在重试和并行时给你惊喜。",
], "04");
