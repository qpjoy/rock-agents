// 第 06 课 · interrupt 与审核令牌 🛂
// 运行：npm run lesson -- comic 06
//
// 人工审核的难点不是「停下来」，是**人批准的到底是什么**。
// 「S02 这一镜通过了」是一句含糊的话：通过的是哪一版？审核期间它被人重跑过吗？
// 所以本项目让人签的是一组确切字节的指纹（sha256），不是一个抽象的「镜头」。
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { Command, MemorySaver } from "@langchain/langgraph";
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, card, warn, finish, green, red, cyan } from "../../lib/ui.js";
import { AssetStore, digestOf, sha256 } from "../../lib/assets.js";
import { BudgetGuard } from "../../lib/quality.js";
import { JobBoard, mockRenderFrame } from "../../lib/mockstudio.js";
import { createComicGraph } from "../../lib/graph.js";
import { Budget } from "../../lib/contracts.js";
import { latestFrame } from "../../lib/state.js";

banner("🛂", "第 06 课 · interrupt 与审核令牌");
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
fs.rmSync(DATA, { recursive: true, force: true });

const make = (dir) => {
  const store = new AssetStore(path.join(DATA, dir, "assets"));
  return {
    store,
    graph: createComicGraph({
      store,
      budget: new BudgetGuard(Budget.parse({})),
      jobBoard: new JobBoard(path.join(DATA, dir, "jobs.json")),
      checkpointer: new MemorySaver(),
    }),
  };
};
const premise = { premise: { title: "最后一碗面", logline: "打烊前最后一位客人。", shotCount: 3 } };

step(1, "interrupt：节点中间停下来，整张图挂起");
const a = make("run-a");
const cfgA = { configurable: { thread_id: "review-a" } };
const first = await a.graph.invoke(premise, cfgA);
const paused = first.__interrupt__[0];
console.log(dim(`   图停在了 gate 节点，__interrupt__ 里带出来的东西：`));
card("交给审核人的那张卡", [
  `问题：${paused.value.question}`,
  `指纹：${paused.value.digest}`,
  ...paused.value.items.map((i) => `  ${i.key}  ${i.sha256.slice(0, 24)}…`),
]);
const snapA = await a.graph.getState(cfgA);
console.log(dim(`   此刻挂起的任务：${snapA.tasks.map((t) => t.name).join(", ")}；State 已经存进 Checkpointer`));
warn("没有 Checkpointer 就没有 interrupt：挂起的本质是「把 State 存下来，然后退出」。");

step(2, "审核令牌：人签的是这一组确切的字节");
card("lib/assets.js 的 digestOf()", [
  "把每份资产的 (key, sha256) 按 key 排序，拼成一段文本，再求一次 sha256。",
  "key 是 S02#2 这样的「哪一镜、第几版」，所以：",
  "  · 换了一版    → sha256 变 → 指纹变",
  "  · 多了一镜    → 条目变   → 指纹变",
  "  · 什么都没动  → 指纹一定一样",
]);
const frames = snapA.values.storyboard.shots.map((s) => latestFrame(snapA.values.assets, s.id)).filter(Boolean);
const recomputed = digestOf(frames.map((f) => ({ key: `${f.shotId}#${f.take}`, sha256: f.sha256 }))).digest;
console.log(dim(`   人看到的指纹：${paused.value.digest.slice(0, 32)}…`));
console.log(dim(`   现在重算一遍：${recomputed.slice(0, 32)}…  → ${recomputed === paused.value.digest ? green("一致，令牌有效") : red("不一致")}`));

step(3, "令牌作废：审核期间资产变了");
console.log(dim("   模拟一个很常见的事故：审核人还在看，另一条链路把 S02 重跑了一版。"));
const s02 = snapA.values.storyboard.shots[1];
const newBytes = mockRenderFrame({ shot: { ...s02, prompt: s02.prompt + " 偷偷改的版本" }, characters: snapA.values.storyboard.characters, seed: 31337 });
const sneaked = a.store.put({ kind: "frame", shotId: s02.id, bytes: newBytes });
// updateState 直接往挂起的线程里写 State —— 真实场景里这是另一个进程干的
await a.graph.updateState(cfgA, { assets: [sneaked.asset] });

const afterFrames = (await a.graph.getState(cfgA)).values;
const nowDigest = digestOf(
  afterFrames.storyboard.shots.map((s) => latestFrame(afterFrames.assets, s.id)).filter(Boolean)
    .map((f) => ({ key: `${f.shotId}#${f.take}`, sha256: f.sha256 })),
).digest;
table(["时刻", "S02 用的是哪一版", "整组指纹"], [
  ["审核人看到时", `take${frames[1].take}`, paused.value.digest.slice(0, 16)],
  ["他点通过时", `take${sneaked.asset.take}`, nowDigest.slice(0, 16)],
]);

// 审核人拿着旧指纹来放行
const stale = await a.graph.invoke(
  new Command({ resume: { decision: "approve", digest: paused.value.digest, note: "我看的是上一版" } }),
  cfgA,
);
console.log(dim(`   结果：review=${red(stale.review)}，stop=${stale.stop}`));
console.log(dim(`   ${stale.log.find((l) => l.includes("令牌作废")) ?? ""}`));
warn("没有这道校验，这条片子会带着一版「没人看过的 S02」直接出片 —— 而且事后完全查不出来。");

step(4, "一个必须知道的语义：resume 之后，整个节点从头重跑");
card("gate 节点的结构", [
  "const digest = 重新算一遍指纹;        ← resume 后这一行会再执行一次",
  "const reply  = interrupt({ digest }); ← 第一次在这里挂起；resume 时它返回人给的值",
  "if (reply.digest !== digest) 作废;    ← 所以比较的是「人签的」和「此刻的」",
]);
console.log(dim("   正因为节点整段重跑，指纹才是「此刻重新算出来的」，而不是挂起时的缓存。"));
warn("反过来说：interrupt 之前不要做有副作用的事（写库、扣款、发消息），它们会在每次 resume 时重新发生一遍。");

step(5, "正常路径：指纹对得上，放行");
const b = make("run-b");
const cfgB = { configurable: { thread_id: "review-b" } };
const pausedB = (await b.graph.invoke(premise, cfgB)).__interrupt__[0].value;
const okB = await b.graph.invoke(
  new Command({ resume: { decision: "approve", digest: pausedB.digest, note: "逐帧看过" } }),
  cfgB,
);
console.log(dim(`   review=${green(okB.review)}，成片：${okB.film ?? "（无）"}`));
console.log(dim(`   留痕的令牌：scope=${okB.token.scope} decision=${okB.token.decision} 指纹=${cyan(okB.token.digest.slice(0, 16))} 时间=${okB.token.issuedAt}`));
tip("令牌要连同成片一起归档。「这条片子是谁、在什么时候、对哪一组字节点的头」—— 这是出事时唯一能自证的东西。");

finish([
  "interrupt 的本质是「存 State 然后退出」，所以它离不开 Checkpointer。",
  "审核对象要精确到字节：人签的是一组 sha256 的指纹，不是「这个镜头」这种抽象说法。",
  "resume 之后节点整段重跑 —— 指纹因此是实时重算的，但也意味着 interrupt 之前不能有副作用。",
], "07");
