// 第 22 课 · Corrective RAG：会给自己打分的检索 🩺
// 前三课都在「让检索更准」。这一课换个思路：承认检索一定会出错，
// 那就让流程自己发现错误、自己纠正 —— 检索不到就改写，改写还不行就上网，上网也没有就老实承认。
import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { z } from "zod";
import { Document } from "@langchain/core/documents";
import { getModel, structured } from "../../../../lib/llm.js";
import { getEmbeddings } from "../../../../lib/embeddings.js";
import { MiniVectorStore } from "../../../../lib/vectorstore.js";
import { MiniBM25, reciprocalRankFusion } from "../../../../lib/bm25.js";
import { getSearch } from "../../../../lib/websearch.js";
import { DOCS } from "../19-hybrid-search/data.js";
import { banner, step, user, ai, tip, outro, dim, cyan, green, yellow, red, magenta, bold } from "../../../../lib/pretty.js";

banner("🩺", "第 22 课 · Corrective RAG：会给自己打分的检索");

// ─────────────────────────────────────────────
step(1, "搭台：第 19~21 课的三件武器都摆上");

const docs = DOCS.map((d) => new Document({ pageContent: `【${d.title}】${d.content}`, metadata: { title: d.title } }));
const { embeddings } = getEmbeddings();
const vector = await MiniVectorStore.fromDocuments(docs, embeddings);
const bm25 = new MiniBM25();
bm25.addDocuments(docs);
const web = await getSearch();
const model = getModel({ temperature: 0 });

const hybrid = async (q, k = 3) =>
  reciprocalRankFusion([await vector.similaritySearchWithScore(q, k), bm25.search(q, k)], { topK: k }).map((e) => e.doc);

console.log(dim("   ✅ 混合检索（第 19 课） ✅ 查询改写（第 20 课） ✅ 联网兜底（第 21 课）"));

// ─────────────────────────────────────────────
step(2, "画流程图：检索 → 打分 → 分岔");

console.log(dim("   START → retrieve → grade ─┬─ 有用 ─────────────────────→ generate → END"));
console.log(dim("              ↑              ├─ 不够，还没改写过 → rewrite ─┘（回去重查）"));
console.log(dim("              └──────────────┘   └─ 改写过还不行 → websearch → generate"));
console.log("");
tip("这就是 Corrective RAG（CRAG）的骨架：在「检索」和「生成」之间插一个**评分员**，让流程有机会自我纠正。");

const State = Annotation.Root({
  question: Annotation(),
  query: Annotation(),      // 实际用于检索的查询（可能被改写过）
  docs: Annotation(),       // 检索到的文档
  verdict: Annotation(),    // 评分结果：useful / partial / useless
  source: Annotation(),     // 资料最终来自哪：知识库 / 互联网 / 无
  rewrites: Annotation(),   // 已改写次数，防止无限循环
  answer: Annotation(),
});

// ① 检索
async function retrieve(state) {
  const q = state.query ?? state.question;
  const hits = await hybrid(q, 3);
  console.log(cyan(`   🔍 检索「${q.slice(0, 30)}」→ ${hits.map((d) => d.metadata.title).join(" / ")}`));
  return { docs: hits, query: q, source: "知识库" };
}

// ② 评分员 —— 本课的主角
const Grade = z.object({
  verdict: z.enum(["useful", "partial", "useless"]).describe(
    "useful=资料里有回答该问题所需的事实依据；partial=同主题但关键事实缺失；useless=完全答非所问",
  ),
  reason: z.string().describe("一句话说明理由"),
});

async function grade(state) {
  const listing = state.docs.map((d, i) => `[${i + 1}] ${d.pageContent}`).join("\n");
  const g = await structured(Grade, { temperature: 0 }).invoke(
    `判断下面的资料里，有没有回答用户问题所需的**事实依据**。\n` +
      `注意：只看「事实在不在」，不要求资料替用户下结论。\n` +
      `例如问「吵不吵」，资料给出了分贝数 → 就算 useful（分贝就是依据，结论让生成环节去下）。\n` +
      `只有当资料完全没提到相关事实时，才判 partial 或 useless。\n\n` +
      `用户问题：${state.question}\n\n资料：\n${listing}`,
  );
  const color = { useful: green, partial: yellow, useless: red }[g.verdict];
  console.log(color(`   🩺 评分：${g.verdict} —— ${g.reason}`));
  return { verdict: g.verdict };
}

// ③ 改写（第 20 课的招式，这里变成图里的一个节点）
const Rewrite = z.object({ query: z.string().describe("改写后的检索式，用文档里可能出现的措辞") });

async function rewrite(state) {
  const r = await structured(Rewrite, { temperature: 0 }).invoke(
    `下面这个检索式没查到足够的资料。请换一种说法重写它，用产品手册里更可能出现的措辞和关键词。\n\n` +
      `原始问题：${state.question}\n上次检索式：${state.query}`,
  );
  console.log(magenta(`   ✍️  改写检索式：${r.query}`));
  return { query: r.query, rewrites: (state.rewrites ?? 0) + 1 };
}

// ④ 联网兜底（第 21 课）
async function websearch(state) {
  // ⚠️ 用改写后的 query 而不是原始问句 —— 口语问句喂给搜索引擎，召回质量会差很多。
  // （第一版这里写的是 state.question，结果「它突然罢工了」搜回来一篇 1968 年法国大罢工。）
  const results = await web.search(state.query ?? state.question, 3);
  console.log(yellow(`   🌐 知识库不够用，上网补了 ${results.length} 条`));
  const webDocs = results.map(
    (r) => new Document({ pageContent: `${r.title}：${r.snippet}`, metadata: { title: r.title, url: r.url } }),
  );
  // ⚠️ 关键设计：**合并**而不是替换。
  // 之前判的是 partial —— 意思是「沾边但不够」，那这些资料仍然有价值，凭什么扔掉？
  // 只有 useless（完全答非所问）才该整批丢弃。
  const keep = state.verdict === "useless" ? [] : state.docs;
  return {
    docs: [...keep, ...webDocs],
    source: keep.length > 0 ? "知识库 + 互联网" : "互联网",
  };
}

// ⑤ 生成
async function generate(state) {
  if (state.docs.length === 0) {
    return { answer: "抱歉，知识库和联网都没有找到相关资料，我不能给你一个没有依据的答案。建议联系人工客服。" };
  }
  const listing = state.docs.map((d, i) => `[${i + 1}] ${d.pageContent}`).join("\n");
  const r = await model.invoke(
    `只根据下面的资料回答问题，用 [编号] 标注来源。\n` +
      `可以基于资料里的事实做合理推断（例如资料给了分贝数，你可以据此判断吵不吵），但要说明依据。\n` +
      `资料里完全没有涉及的事实，才说「资料中未提及」。绝不补充资料之外你自己知道的内容。\n\n` +
      `问题：${state.question}\n\n资料：\n${listing}`,
  );
  return { answer: String(r.content) };
}

// ─────────────────────────────────────────────
// 路由：评分结果决定下一步去哪
function route(state) {
  if (state.verdict === "useful") return "generate";
  // 还没改写过 → 回去改写重查（这就是图里的那个「环」）。
  // 注意顺序：先在自家知识库里再努力一次，再考虑上网 —— 自家资料更可信也更便宜。
  if ((state.rewrites ?? 0) < 1) return "rewrite";
  return "websearch"; // 改写过一次还是不行 → 上网兜底
}

const graph = new StateGraph(State)
  .addNode("retrieve", retrieve)
  .addNode("grade", grade)
  .addNode("rewrite", rewrite)
  .addNode("websearch", websearch)
  .addNode("generate", generate)
  .addEdge(START, "retrieve")
  .addEdge("retrieve", "grade")
  .addConditionalEdges("grade", route, ["generate", "rewrite", "websearch"])
  .addEdge("rewrite", "retrieve") // ← 环：改写完回去重新检索
  .addEdge("websearch", "generate")
  .addEdge("generate", END)
  .compile();

// ─────────────────────────────────────────────
step(3, "三种问题，走三条不同的路");

const cases = [
  { q: "RK-810 的电池多大？", expect: "资料现成，一次命中直奔 generate" },
  { q: "这机器一次能扫多久不用充电？", expect: "口语说法检索不到 → 改写 → 自我纠正成功" },
  { q: "扫地机器人这个品类最早是哪家公司做出来的？", expect: "知识库压根没有 → 改写也没用 → 转联网" },
];

for (const { q, expect } of cases) {
  console.log("");
  console.log(bold("─".repeat(70)));
  user(q);
  console.log(dim(`   （预期：${expect}）`));
  const out = await graph.invoke({ question: q, rewrites: 0 });
  console.log(dim(`   📚 最终资料来源：${out.source}`));
  ai(String(out.answer).replace(/\n+/g, " ").slice(0, 240));
}

// ─────────────────────────────────────────────
step(4, "为什么「评分员」这一步值这么多钱");

console.log(dim("   普通 RAG：检索 → 塞进提示词 → 生成。检索错了，模型就基于错资料自信地编。"));
console.log(dim("   CRAG   ：检索 → **打分** → 错了就纠正。错误在进入生成之前就被拦住。"));
console.log("");
console.log(cyan("   评分员的提示词里有一句很关键："));
console.log(cyan("     「严格一点：宁可判 partial，也别把『沾边』当成『够用』」"));
console.log(dim("   评分员太宽松 = 形同虚设；太严格 = 每次都改写重查，成本翻倍。这个松紧是要调的。"));
console.log("");
console.log(yellow("   还有一条底线：generate 里 docs 为空时直接返回「我不知道」。"));
console.log(dim("   一个能说「我不知道」的 RAG，比一个什么都敢答的 RAG 有用得多。"));

// ─────────────────────────────────────────────
step(5, "成本账：CRAG 不是免费的");

console.log(dim("   一次问答的模型调用次数："));
console.log(dim("     普通 RAG                     1 次（生成）"));
console.log(dim("     CRAG 一次命中                2 次（评分 + 生成）"));
console.log(dim("     CRAG 改写一次                3 次（评分 + 改写 + 评分 + 生成 = 4 次）"));
console.log(dim("     CRAG 转联网                  3 次 + 一次搜索"));
console.log("");
tip("和第 20 课一个道理：先用成绩表量出你的检索到底有多差，再决定要不要上 CRAG。检索本来就 95% 准，加评分员纯属浪费。");

outro(
  [
    "CRAG = 在检索和生成之间插一个评分员，让流程能自我纠正",
    "三条岔路：够用就生成 / 沾边就改写重查（环）/ 没有就联网兜底",
    "rewrites 计数是必需的护栏 —— 没有它，「改写→重查→还是不行→再改写」会转到天荒地老",
    "联网兜底要**合并**已有资料而不是替换 —— partial 的资料仍然有价值",
    "能说「我不知道」是 RAG 的底线，比什么都敢答有用得多",
    "评分员的松紧、要不要上 CRAG，都得用数字决定，不是凭感觉",
  ],
  "23",
);
