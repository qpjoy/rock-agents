// 第 11 课 · 人机协作：发帖审批官 ✋
// interrupt() 暂停流程等人类拍板，Command({resume}) 带答复恢复 —— 还有一个「打回重写」的环！
import { StateGraph, Annotation, START, END, MemorySaver, interrupt, Command } from "@langchain/langgraph";
import readline from "node:readline/promises";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, ai, tip, outro, dim, yellow, green } from "../../../../lib/pretty.js";

banner("✋", "第 11 课 · 人机协作：发帖审批官");

const model = getModel();

// ─────────────────────────────────────────────
step(1, "定义带「环」的审批流程图");

const PostState = Annotation.Root({
  topic: Annotation(),    // 帖子主题
  draft: Annotation(),    // 当前草稿
  feedback: Annotation(), // 人类意见（"approve" 或修改意见）
  round: Annotation({ reducer: (a, b) => b, default: () => 0 }),
});

async function draft(state) {
  const fb = state.feedback
    ? `上一版草稿是：「${state.draft}」。审批人的修改意见：「${state.feedback}」。请按意见重写。`
    : "";
  const res = await model.invoke([
    { role: "system", content: "你是社交媒体运营，写一条 60 字以内的微博文案，活泼有梗，带 1-2 个 emoji 和话题标签。只输出文案本身。" },
    { role: "user", content: `主题：${state.topic}。${fb}` },
  ]);
  return { draft: res.content.trim(), round: state.round + 1 };
}

async function review(state) {
  // ⏸ 整张图在这里暂停！状态已由 checkpointer 落盘，等人类答复后才继续。
  const answer = interrupt({
    question: "这条帖子可以发布吗？",
    draft: state.draft,
  });
  return { feedback: answer }; // 恢复时，answer = 人类输入的内容
}

async function publish(state) {
  console.log(green(`\n   📤 已发布（假装调用了微博 API）：${state.draft}\n`));
  return {};
}

// 小坑提示：节点名不能和状态字段重名（状态里已有 draft 字段，节点就叫 write_draft）
const graph = new StateGraph(PostState)
  .addNode("write_draft", draft)
  .addNode("review", review)
  .addNode("publish", publish)
  .addEdge(START, "write_draft")
  .addEdge("write_draft", "review")
  .addConditionalEdges(
    "review",
    (state) => (/^(y|同意|好|ok|approve)/i.test(state.feedback.trim()) ? "publish" : "write_draft"), // 不同意 → 打回重写（环！）
    ["publish", "write_draft"],
  )
  .addEdge("publish", END)
  .compile({ checkpointer: new MemorySaver() }); // interrupt 必须配 checkpointer

console.log(dim("   START → write_draft → review(⏸) ─同意→ publish → END"));
console.log(dim("                     ↑  └──修改意见──┘（环：打回重写）"));

// ─────────────────────────────────────────────
step(2, "跑起来：轮到你当审批官了！");

const config = { configurable: { thread_id: "post-1" } };
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const interactive = process.stdin.isTTY;

// 第一次调用：会跑到 interrupt 处停下
await graph.invoke({ topic: "石头记火锅店开业，转发抽奖送双人火锅套餐" }, config);

let rounds = 0;
while (true) {
  // 查看图当前的暂停点（interrupt 抛出的内容）
  const snapshot = await graph.getState(config);
  const pending = snapshot.tasks.flatMap((t) => t.interrupts ?? []);
  if (pending.length === 0) break; // 没有暂停点了 → 已发布，流程结束

  const { question, draft: currentDraft } = pending[0].value;
  console.log(yellow(`\n   ⏸ 流程已暂停，等待审批（第 ${++rounds} 稿）`));
  ai(currentDraft);

  let answer;
  if (interactive && rounds <= 5) {
    answer = await rl.question(green(`\n   ${question} 输入 y 发布，或直接输入修改意见: `));
  } else {
    answer = rounds >= 2 ? "y" : "太普通了，要玩梗，加点谐音梗"; // 非交互环境自动演示一轮打回
    console.log(dim(`   （非交互模式，自动回复：${answer}）`));
  }
  // 带着人类的答复恢复执行 —— 图会从暂停处继续跑
  await graph.invoke(new Command({ resume: answer || "y" }), config);
}

rl.close();
tip("因为状态在 checkpointer 里，这个「暂停」可以持续几天 —— 审批人明天在手机上点同意，流程照样恢复。");

outro(
  [
    "interrupt(payload) 暂停图，getState 可查看暂停点",
    "new Command({ resume: 答复 }) 恢复执行",
    "条件边 + 环 = 打回重写循环；危险操作前停一下 = 生产级 Agent 的安全带",
  ],
  "12",
);
