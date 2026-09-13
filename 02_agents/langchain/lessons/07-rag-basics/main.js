// 第 07 课 · RAG 基础：火锅店知识库客服 🍲
// RAG 四部曲：① 切分 → ② 嵌入 → ③ 检索 → ④ 生成
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { getModel } from "../../../../lib/llm.js";
import { getEmbeddings } from "../../../../lib/embeddings.js";
import { MiniVectorStore } from "../../../../lib/vectorstore.js";
import { KNOWLEDGE } from "./data.js";
import { banner, step, user, ai, tip, outro, dim, cyan } from "../../../../lib/pretty.js";

banner("🍲", "第 07 课 · RAG：火锅店知识库客服");

// ─────────────────────────────────────────────
step(1, "① 切分：把长文档切成语义完整的小块");

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 150,   // 每块最多约 150 字符
  chunkOverlap: 20, // 相邻块重叠 20 字符，防止句子被拦腰斩断
});
const chunks = await splitter.splitDocuments([
  new Document({ pageContent: KNOWLEDGE, metadata: { source: "店铺手册" } }),
]);
console.log(dim(`   整本店铺手册被切成了 ${chunks.length} 块，比如：`));
console.log(dim(`   [块3] ${chunks[3]?.pageContent.replace(/\n/g, " ").slice(0, 60)}…`));

// ─────────────────────────────────────────────
step(2, "② 嵌入 + 建库：把每块文字变成「语义坐标」");

const { embeddings, isLocal } = getEmbeddings(); // 没配 EMBEDDINGS_* 会自动降级为本地玩具嵌入器
const store = await MiniVectorStore.fromDocuments(chunks, embeddings);
console.log(dim(`   ${chunks.length} 块文本已全部变成向量，存入 MiniVectorStore（lib/vectorstore.js，仅 50 行，值得一读）`));

// 直观感受一下「嵌入」长什么样
const demoVec = await embeddings.embedQuery("毛肚多少钱");
console.log(dim(`   例如「毛肚多少钱」→ [${demoVec.slice(0, 5).map((x) => x.toFixed(3)).join(", ")}, …] 共 ${demoVec.length} 维`));
tip("语义越接近的文字，向量方向越接近 —— 这就是语义搜索的全部秘密。");

// ─────────────────────────────────────────────
step(3, "③ 检索：看看『语义搜索』搜到了什么");

const question = "学生党想省钱，什么时候去吃最划算？";
user(question);
const hits = await store.similaritySearchWithScore(question, 3); // 取最相关的 3 块
console.log(dim("   检索到的资料块（余弦相似度）："));
for (const [doc, score] of hits) {
  console.log(cyan(`   ${score.toFixed(3)} | `) + dim(doc.pageContent.replace(/\n/g, " ").slice(0, 55) + "…"));
}
if (isLocal) tip("玩具嵌入器只看字面重合，配置真实嵌入模型后（.env.example 有教程）检索会准得多。");

// ─────────────────────────────────────────────
step(4, "④ 生成：把检索结果塞进提示词，开卷考试");

const model = getModel({ temperature: 0 });
const context = hits.map(([d]) => d.pageContent).join("\n---\n");
const res = await model.invoke([
  {
    role: "system",
    content:
      "你是「石头记火锅」的客服。只根据【资料】回答问题；资料里没有的信息，" +
      "老老实实说「这个我需要帮您问下店长」，绝不编造。回答亲切简洁。",
  },
  { role: "user", content: `【资料】\n${context}\n\n【问题】${question}` },
]);
ai(res.content);

// 再来一个资料里没有的问题，验证防幻觉
console.log("");
const offTopic = "你们家送外卖吗？";
user(offTopic + dim("（资料里没写 —— 看它会不会编）"));
const hits2 = await store.similaritySearch(offTopic, 3);
const res2 = await model.invoke([
  { role: "system", content: "你是「石头记火锅」的客服。只根据【资料】回答；资料里没有就说需要问店长，绝不编造。" },
  { role: "user", content: `【资料】\n${hits2.map((d) => d.pageContent).join("\n---\n")}\n\n【问题】${offTopic}` },
]);
ai(res2.content);
tip("「资料里没有就说不知道」是抑制幻觉的第一道防线 —— RAG 系统必须这么写提示词。");

outro(
  [
    "RAG = 开卷考试：切分 → 嵌入 → 检索 → 生成",
    "嵌入 = 语义坐标，余弦相似度 = 语义距离",
    "向量库原理只有 50 行（lib/vectorstore.js），生产换 Chroma/pgvector 即可",
  ],
  "08",
);
