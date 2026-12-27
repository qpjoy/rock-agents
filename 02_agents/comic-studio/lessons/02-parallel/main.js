// 第 02 课 · 两种并行：固定并行 vs Send 动态扇出 ⚡
// 运行：npm run lesson -- comic 02
//
// 「并行」在 LangGraph 里是两件完全不同的事：
//   固定并行    建图时就知道有几路 —— 从一个节点连出多条边
//   Send 扇出   运行时才知道有几路 —— 分镜有 3 个就 3 路，有 8 个就 8 路
// 用错了会很别扭：固定并行写不出「按数据量扇出」，Send 也没必要用在只有两路的地方。
import { StateGraph, StateSchema, ReducedValue, Send, START, END } from "@langchain/langgraph";
import { z } from "zod";
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, card, warn, finish } from "../../lib/ui.js";

banner("⚡", "第 02 课 · 固定并行与 Send 动态扇出");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WORK_MS = 120; // 假装每个节点都要干 120 毫秒的活

const State = new StateSchema({
  shots: z.array(z.string()).default(() => []),
  // 并行分支会同时写这个 key：没有 reducer 的话，谁后写谁赢，而顺序是不确定的
  done: new ReducedValue(z.array(z.string()).default(() => []), { reducer: (a, b) => a.concat(b) }),
  notes: new ReducedValue(z.array(z.string()).default(() => []), { reducer: (a, b) => a.concat(b) }),
});

step(1, "固定并行：建图时就知道有几路");
card("写法就是「一个节点连出多条边」", [
  'builder.addEdge("script", "cast")    // 角色设定',
  'builder.addEdge("script", "scene")   // 场景基调',
  'builder.addEdge("cast", "prep")      // 两条都到齐，prep 才会跑',
  'builder.addEdge("scene", "prep")',
]);

const fixed = new StateGraph(State)
  .addNode("script", () => ({ notes: ["分镜完成"] }))
  .addNode("cast", async () => { await sleep(WORK_MS); return { notes: ["角色设定完成"] }; })
  .addNode("scene", async () => { await sleep(WORK_MS); return { notes: ["场景基调完成"] }; })
  .addNode("prep", (s) => ({ notes: [`汇合，此时已完成 ${s.notes.length} 件事`] }))
  .addEdge(START, "script")
  .addEdge("script", "cast")
  .addEdge("script", "scene")
  .addEdge("cast", "prep")
  .addEdge("scene", "prep")
  .addEdge("prep", END)
  .compile();

let t = Date.now();
const r1 = await fixed.invoke({});
const parallelMs = Date.now() - t;
console.log(dim(`   执行顺序：${r1.notes.join(" → ")}`));
console.log(dim(`   耗时 ${parallelMs} ms（两个 ${WORK_MS} ms 的节点真的是同时跑的）`));

// 同样的活，串起来做
const serial = new StateGraph(State)
  .addNode("script", () => ({ notes: ["分镜完成"] }))
  .addNode("cast", async () => { await sleep(WORK_MS); return { notes: ["角色设定完成"] }; })
  .addNode("scene", async () => { await sleep(WORK_MS); return { notes: ["场景基调完成"] }; })
  .addEdge(START, "script").addEdge("script", "cast").addEdge("cast", "scene").addEdge("scene", END)
  .compile();
t = Date.now();
await serial.invoke({});
const serialMs = Date.now() - t;
table(["拓扑", "耗时", "说明"], [
  ["串行 script→cast→scene", `${serialMs} ms`, "两个节点排队"],
  ["并行 script→(cast,scene)→prep", `${parallelMs} ms`, "汇合点等最慢的那一路"],
]);
tip("并行的收益上限 = 最慢的那一路。四路里有一路要 10 秒，总时间就是 10 秒，不是 10/4。");

step(2, "Send 扇出：有几个分镜就几路，建图时根本不知道");
warn("固定并行写不出这个：边是建图时连死的，而分镜数是模型运行时才决定的。");
card("写法是「从条件边返回一组 Send」", [
  'builder.addConditionalEdges("plan", (state) =>',
  '  state.shots.map((shot) => new Send("render", { shot })),  // 第二个参数是这一路的输入',
  '  ["render"]);',
  "",
  "⚠️ Send 的载荷**就是** worker 看到的全部 state —— 它看不见父图的其他字段。",
]);

const fanout = new StateGraph(State)
  .addNode("plan", (s) => ({ shots: s.shots }))
  .addNode("render", async (input) => {
    await sleep(WORK_MS);
    // input 里只有 Send 塞进来的东西
    return { done: [input.shot], notes: [`render 收到的 state 是 ${JSON.stringify(input)}`] };
  })
  .addNode("gather", (s) => ({ notes: [`汇总到 ${s.done.length} 张：${s.done.join(" ")}`] }))
  .addEdge(START, "plan")
  .addConditionalEdges("plan", (s) => s.shots.map((shot) => new Send("render", { shot })), ["render"])
  .addEdge("render", "gather")
  .addEdge("gather", END)
  .compile();

for (const n of [3, 6]) {
  const shots = Array.from({ length: n }, (_, i) => `S${String(i + 1).padStart(2, "0")}`);
  t = Date.now();
  const r = await fanout.invoke({ shots });
  console.log(dim(`   ${n} 镜 → ${Date.now() - t} ms，收到 ${r.done.length} 条结果：${r.done.join(" ")}`));
}
tip("同一张图，3 镜就 3 路、6 镜就 6 路，耗时几乎不变 —— 这是 Send 唯一能做、固定并行做不到的事。");

step(3, "Send 的头号坑：worker 看不见父图 State");
const r3 = await fanout.invoke({ shots: ["S01"] });
console.log(dim(`   ${r3.notes.find((n) => n.startsWith("render 收到"))}`));
warn("注意里面没有 shots、没有 notes —— 只有 Send 第二个参数给的东西。需要什么就得显式塞进载荷。");
card("本项目 lib/graph.js 里真实的那一行", [
  "new Send('render', {",
  "  shot,                      // 这一镜",
  "  storyboard: state.storyboard,  // 出图提示词要拼角色锚点",
  "  take,                      // 第几次重做",
  "  knownAssets: state.assets, // 判断指纹停滞要看历史",
  "})",
]);

step(4, "并行写同一个 key，必须有 reducer");
const NoReducer = new StateSchema({ done: z.array(z.string()).default(() => []) });
const racy = new StateGraph(NoReducer)
  .addNode("plan", () => ({}))
  .addNode("w", (input) => ({ done: [input.shot] }))
  .addEdge(START, "plan")
  .addConditionalEdges("plan", () => ["S01", "S02", "S03"].map((shot) => new Send("w", { shot })), ["w"])
  .addEdge("w", END)
  .compile();
try {
  const r4 = await racy.invoke({});
  console.log(dim(`   没有 reducer 的结果：${JSON.stringify(r4.done)} —— 三路只剩下一路的数据`));
} catch (error) {
  console.log(dim(`   没有 reducer 直接报错：${String(error.message).split("\n")[0]}`));
}
console.log(dim(`   有 reducer 的结果：${JSON.stringify((await fanout.invoke({ shots: ["S01", "S02", "S03"] })).done)}`));
tip("凡是会被并行节点写到的 key，都必须自己给合并策略。下一课专门讲 reducer。");

finish([
  "固定并行解决「两件互不依赖的事」，Send 解决「数量运行时才知道的一组事」。",
  "Send 的第二个参数就是 worker 的全部输入，父图 State 它一个字段都看不见。",
  "并行 + 共享 key = 必须有 reducer，否则要么丢数据，要么直接报错。",
], "03");
