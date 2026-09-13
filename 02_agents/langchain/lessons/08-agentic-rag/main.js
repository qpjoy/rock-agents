// 第 08 课 · Agentic RAG：会自己查资料的图书管理员 📚
// 核心思想：把「检索」包装成工具交给 Agent —— 查不查、查什么、查几次，它自己定。
import { createAgent } from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { getModel } from "../../../../lib/llm.js";
import { getEmbeddings } from "../../../../lib/embeddings.js";
import { MiniVectorStore } from "../../../../lib/vectorstore.js";
import { KNOWLEDGE } from "../07-rag-basics/data.js";
import { banner, step, user, ai, tip, toolCall, toolResult, outro, dim } from "../../../../lib/pretty.js";

banner("📚", "第 08 课 · Agentic RAG：会自己查资料的图书管理员");

// ─────────────────────────────────────────────
step(1, "建库（与第 07 课相同：切分 → 嵌入 → 入库）");

const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 150, chunkOverlap: 20 });
const chunks = await splitter.splitDocuments([new Document({ pageContent: KNOWLEDGE })]);
const { embeddings } = getEmbeddings();
const store = await MiniVectorStore.fromDocuments(chunks, embeddings);
console.log(dim(`   知识库就绪：${chunks.length} 块`));

// ─────────────────────────────────────────────
step(2, "把检索包装成工具 —— 本课的点睛之笔");

const searchKnowledge = tool(
  async ({ query }) => {
    const docs = await store.similaritySearch(query, 3);
    // 给每条资料编号，方便模型标注引用来源
    return docs.map((d, i) => `[${i + 1}] ${d.pageContent.replace(/\n/g, " ")}`).join("\n");
  },
  {
    name: "search_knowledge",
    description:
      "在「石头记火锅」知识库中搜索资料（菜单、价格、优惠、营业信息等）。" +
      "query 应是精炼的关键词（如「锅底 价格」），不要用完整句子。可以多次调用换不同关键词。",
    schema: z.object({ query: z.string().describe("搜索关键词") }),
  },
);

const agent = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [searchKnowledge],
  systemPrompt:
    "你是「石头记火锅」的金牌客服。回答店铺相关问题前必须先用 search_knowledge 查资料，" +
    "可多次换关键词检索；回答时用 [编号] 标注信息来自哪条资料；" +
    "资料里查不到就说「需要帮您问下店长」，绝不编造。与店铺无关的寒暄直接回复，不要检索。",
});
tip("第 04 课的工具循环 + 第 07 课的向量检索 = Agentic RAG。两条知识线在这里合流！");

// ─────────────────────────────────────────────
step(3, "实测三种问题，观察它的检索决策");

const questions = [
  "谢谢你呀，再见！", // 不该检索
  "学生周末去吃有折扣吗？", // 该检索，还要注意「周末」这个坑（学生折扣仅工作日）
  "最贵的锅底比最便宜的锅底贵多少钱？", // 需要提炼关键词，甚至多次检索+计算
];

for (const q of questions) {
  console.log("");
  user(q);
  const result = await agent.invoke({ messages: [{ role: "user", content: q }] });
  // 展示它的检索轨迹
  for (const msg of result.messages) {
    const type = msg.getType?.() ?? msg.role;
    if (type === "ai" && msg.tool_calls?.length) {
      for (const c of msg.tool_calls) toolCall(c.name, c.args);
    } else if (type === "tool") {
      toolResult(String(msg.content).slice(0, 70) + "…");
    }
  }
  ai(result.messages.at(-1).content);
}

tip("对比三题：寒暄零检索、普通问题一次检索、对比题自主提炼关键词 —— 检索策略是模型临场定的。");

outro(
  [
    "检索器包装成 tool → Agent 自己决定查不查、查什么、查几次",
    "资料编号 + 要求标注 [编号] = 引用来源，可溯源可信任",
    "Agentic RAG = 工具循环 × 向量检索，前八课知识大合流",
  ],
  "09",
);
