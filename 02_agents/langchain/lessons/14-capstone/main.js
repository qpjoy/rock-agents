// 第 14 课 · 毕业设计：深度研究助理 🎓
// plan(结构化拟大纲) → research(RAG检索) → write(流式撰写+引用) → review(人工审批⏸) → save(存盘)
import { StateGraph, Annotation, START, END, MemorySaver, interrupt, Command } from "@langchain/langgraph";
import { z } from "zod";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import readline from "node:readline/promises";
import { Document } from "@langchain/core/documents";
import { getModel, structured } from "../../../../lib/llm.js";
import { getEmbeddings } from "../../../../lib/embeddings.js";
import { MiniVectorStore } from "../../../../lib/vectorstore.js";
import { NOTES } from "./knowledge.js";
import { banner, step, tip, outro, dim, cyan, yellow, green, magenta } from "../../../../lib/pretty.js";

banner("🎓", "第 14 课 · 毕业设计：深度研究助理");

const topic = "给前端工程师的 AI Agent 入门指南";

// ─────────────────────────────────────────────
step(1, "准备知识库（第 07 课：嵌入 + 向量库）");
const { embeddings } = getEmbeddings();
const docs = NOTES.map((n) => new Document({ pageContent: n.content, metadata: { title: n.title } }));
const store = await MiniVectorStore.fromDocuments(docs, embeddings);
console.log(dim(`   知识库就绪：${docs.length} 篇内部笔记`));

// ─────────────────────────────────────────────
step(2, "定义研究流程图（第 09/10/11 课的合体）");

const ResearchState = Annotation.Root({
  topic: Annotation(),
  outline: Annotation(),   // string[]：大纲条目
  notes: Annotation(),     // string：检索到的资料汇编（带编号）
  report: Annotation(),    // string：报告全文
  feedback: Annotation(),  // 审批意见
});

// ① plan：低温 + 结构化输出（第 03 课），大纲要稳定可编程消费
async function plan(state) {
  const Outline = z.object({
    sections: z.array(z.string()).min(3).max(5).describe("报告大纲，每条是一个要回答的问题"),
  });
  const r = await structured(Outline, { temperature: 0 }) // 兼容层，见第 03 课
    .invoke(`为题为《${state.topic}》的技术报告拟定大纲。读者是有前端基础的初学者。`);
  console.log(cyan("   📋 大纲:"));
  r.sections.forEach((s, i) => console.log(cyan(`      ${i + 1}. ${s}`)));
  return { outline: r.sections };
}

// ② research：确定性检索流程，用普通节点就够 —— 别为了 Agent 而 Agent
async function research(state) {
  let notes = "";
  let refId = 0;
  for (const section of state.outline) {
    const hits = await store.similaritySearch(section, 2);
    console.log(dim(`   🔍 检索「${section.slice(0, 22)}…」 → 命中 ${hits.map((h) => `《${h.metadata.title}》`).join("、")}`));
    for (const h of hits) {
      notes += `[${++refId}]（出自《${h.metadata.title}》）${h.pageContent}\n\n`;
    }
  }
  return { notes };
}

// ③ write：放开温度写作，流式直播（第 13 课），要求标引用（第 08 课）
async function write(state) {
  const fb = state.feedback ? `\n注意：上一稿被打回，审批意见是「${state.feedback}」，请针对性修改。` : "";
  console.log(magenta("\n   ✍️ 开始撰写（流式直播）：\n"));
  const stream = await getModel({ temperature: 0.7 }).stream([
    {
      role: "system",
      content:
        "你是技术专栏作者。根据【大纲】和【资料】撰写一篇 Markdown 报告，语言生动、面向前端初学者。" +
        "引用资料处标注 [编号]。resources 之外的内容不要编造。全文 600 字以内。" + fb,
    },
    { role: "user", content: `题目：${state.topic}\n【大纲】\n${state.outline.join("\n")}\n【资料】\n${state.notes}` },
  ]);
  let report = "";
  for await (const chunk of stream) {
    process.stdout.write(String(chunk.content));
    report += chunk.content;
  }
  console.log("\n");
  return { report };
}

// ④ review：人工审批（第 11 课），落盘前的最后关卡
async function review(state) {
  const answer = interrupt({ question: "报告可以交付吗？", report: state.report });
  return { feedback: answer };
}

// ⑤ save：通过审批才允许的「不可逆」操作
const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "output-report.md");
async function save(state) {
  writeFileSync(outPath, `# ${state.topic}\n\n${state.report}\n\n---\n*由 Rock Agents 毕业设计「深度研究助理」生成*\n`);
  console.log(green(`\n   💾 报告已交付：lessons/14-capstone/output-report.md\n`));
  return {};
}

const graph = new StateGraph(ResearchState)
  .addNode("plan", plan)
  .addNode("research", research)
  .addNode("write", write)
  .addNode("review", review)
  .addNode("save", save)
  .addEdge(START, "plan")
  .addEdge("plan", "research")
  .addEdge("research", "write")
  .addEdge("write", "review")
  .addConditionalEdges(
    "review",
    (s) => (/^(y|同意|好|ok|approve|通过)/i.test(String(s.feedback).trim()) ? "save" : "write"),
    ["save", "write"],
  )
  .addEdge("save", END)
  .compile({ checkpointer: new MemorySaver() });

console.log(dim("   START → plan → research → write → review(⏸) ─同意→ save → END"));
console.log(dim("                              ↑ └────修改意见────┘（环）"));

// ─────────────────────────────────────────────
step(3, `开始研究：《${topic}》`);

const config = { configurable: { thread_id: "research-1" } };
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const interactive = process.stdin.isTTY;

await graph.invoke({ topic }, config);

let rounds = 0;
while (true) {
  const snapshot = await graph.getState(config);
  const pending = snapshot.tasks.flatMap((t) => t.interrupts ?? []);
  if (pending.length === 0) break;

  console.log(yellow(`   ⏸ 等待审批（第 ${++rounds} 稿）`));
  let answer;
  if (interactive && rounds <= 5) {
    answer = await rl.question(green(`   ${pending[0].value.question} 输入 y 交付，或输入修改意见: `));
  } else {
    answer = "y";
    console.log(dim("   （非交互模式，自动通过）"));
  }
  await graph.invoke(new Command({ resume: answer || "y" }), config);
}
rl.close();

tip("回看这次运行：结构化输出、RAG、引用、流式、条件路由、环、interrupt、checkpointer —— 14 课的知识在一张图里全部亮灯。");

outro(
  [
    "你独立读懂并跑通了一个 Deep Research 迷你版",
    "确定性步骤用图编排，创造性步骤才交给模型",
    "落盘前设审批关卡 = 生产级 Agent 的标准姿势",
  ],
  "15",
);
console.log("🎓 本科毕业！第 15~24 课是研究生课程：护栏、长期记忆、RAG 进阶、MCP、评测上线。\n");
