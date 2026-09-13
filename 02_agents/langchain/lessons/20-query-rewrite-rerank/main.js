// 第 20 课 · 查询改写与重排：让 LLM 出手救检索 ✍️
// 第 19 课留下三道死局题：用户的说法和文档的说法字面零重合，两路检索全灭。
// 这一课不换嵌入模型，只在「问题」和「排序」两端动手，把它们救回来。
import { z } from "zod";
import { Document } from "@langchain/core/documents";
import { getModel, structured } from "../../../../lib/llm.js";
import { getEmbeddings } from "../../../../lib/embeddings.js";
import { MiniVectorStore } from "../../../../lib/vectorstore.js";
import { MiniBM25, reciprocalRankFusion } from "../../../../lib/bm25.js";
import { DOCS, QUESTIONS } from "../19-hybrid-search/data.js";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, bold, padEndWide } from "../../../../lib/pretty.js";

banner("✍️", "第 20 课 · 查询改写与重排：让 LLM 出手救检索");

// ─────────────────────────────────────────────
// 复用第 19 课的知识库和两路索引
const docs = DOCS.map((d) => new Document({ pageContent: `【${d.title}】${d.content}`, metadata: { title: d.title } }));
const { embeddings } = getEmbeddings();
const vector = await MiniVectorStore.fromDocuments(docs, embeddings);
const bm25 = new MiniBM25();
bm25.addDocuments(docs);
const model = getModel({ temperature: 0 });

/** 基线检索：向量 + BM25 + RRF（第 19 课的成果） */
async function hybrid(query, k = 3) {
  const v = await vector.similaritySearchWithScore(query, k);
  const b = bm25.search(query, k);
  return reciprocalRankFusion([v, b], { topK: k }).map((e) => e.doc);
}
const titles = (ds) => ds.map((d) => d.metadata.title);
const hit = (ds, gold) => titles(ds).includes(gold);

// ─────────────────────────────────────────────
step(1, "先看看死局长什么样");

const HARD = QUESTIONS.slice(0, 3);
for (const { q, gold } of HARD) {
  const r = await hybrid(q);
  console.log(red(`   ✗ ${q}`));
  console.log(dim(`     检索到：${titles(r).join(" / ")}`));
  console.log(dim(`     应命中：《${gold}》`));
}
tip("问题出在「问句」和「文档」是两种语言：用户说「罢工」，文档写「没有反应」。检索器只能干瞪眼。");

// ─────────────────────────────────────────────
step(2, "招式一：查询改写 —— 把用户的话翻译成文档的话");

const Rewrite = z.object({
  keywords: z.array(z.string()).min(2).max(5).describe("文档里最可能出现的专业词，如「续航」「分贝」"),
  rephrased: z.string().describe("用产品手册的书面语重写这个问题"),
});

async function rewrite(q) {
  return structured(Rewrite, { temperature: 0 }).invoke(
    `这是一个扫地机器人的售后知识库检索系统。用户的口语提问往往和手册用词对不上。\n` +
      `请把下面的问题改写成手册里可能出现的措辞，并提取检索关键词。\n\n用户问题：${q}`,
  );
}

for (const { q, gold } of HARD) {
  const r = await rewrite(q);
  console.log(cyan(`   原问题：${q}`));
  console.log(green(`   改写后：${r.rephrased}`));
  console.log(green(`   关键词：${r.keywords.join("、")}`));
  const hits = await hybrid(`${r.rephrased} ${r.keywords.join(" ")}`);
  console.log(`   检索到：${hit(hits, gold) ? green(titles(hits).join(" / ")) : red(titles(hits).join(" / "))}`);
  console.log("");
}
tip("改写的本质：把检索从「问句 vs 文档」变成「文档语言 vs 文档」。关键词单独抽出来是为了喂 BM25 —— 它只认字面。");

// ─────────────────────────────────────────────
step(3, "招式二：多查询 —— 一个问题拆成三个角度，一起检索再融合");

const MultiQuery = z.object({
  queries: z.array(z.string()).length(3).describe("从三个不同角度改写的检索式，用词尽量不重复"),
});

const mqDemo = HARD[2]; // 「半夜开会不会把孩子吵醒」
const mq = await structured(MultiQuery, { temperature: 0 }).invoke(
  `把下面这个扫地机器人的问题，改写成 3 条角度不同的检索式（针对产品手册）：${mqDemo.q}`,
);
console.log(cyan(`   原问题：${mqDemo.q}`));
mq.queries.forEach((x, i) => console.log(green(`   查询 ${i + 1}：${x}`)));

const rankings = [];
for (const q of mq.queries) {
  rankings.push(await vector.similaritySearchWithScore(q, 3), bm25.search(q, 3));
}
const fused = reciprocalRankFusion(rankings, { topK: 3 });
console.log(`   六路融合结果：${hit(fused.map((e) => e.doc), mqDemo.gold) ? green(titles(fused.map((e) => e.doc)).join(" / ")) : red(titles(fused.map((e) => e.doc)).join(" / "))}`);
tip("3 条查询 × 2 路检索 = 6 个排名一起 RRF。单条查询可能瞎，三条一起瞎的概率就低多了 —— 这是「多样性换召回率」。");

// ─────────────────────────────────────────────
step(4, "招式三：HyDE —— 先编一个假答案，拿假答案去检索");

// HyDE = Hypothetical Document Embeddings。反直觉但极有效：
// 问题和文档不在同一个「语言空间」（一个是疑问句，一个是陈述句），
// 但「假答案」和「真文档」在同一个空间 —— 用假的去找真的，反而更准。
const hydeDemo = HARD[1]; // 「它突然罢工了，按什么都没用」
const fake = await model.invoke(
  `你在写一份扫地机器人用户手册。请针对下面这个问题，写一段 60 字左右的手册风格答案。` +
    `不知道具体参数就编一个合理的，重点是**用词要像手册**。\n\n问题：${hydeDemo.q}`,
);
console.log(cyan(`   原问题：${hydeDemo.q}`));
console.log(yellow(`   LLM 编的假答案：${String(fake.content).replace(/\n/g, " ").slice(0, 90)}…`));
const hydeHits = await hybrid(String(fake.content));
console.log(`   拿假答案去检索：${hit(hydeHits, hydeDemo.gold) ? green(titles(hydeHits).join(" / ")) : red(titles(hydeHits).join(" / "))}`);
tip("假答案里的内容可能全是错的，没关系 —— 我们要的不是它的事实，是它的「用词」。检索完还是拿真文档去生成答案。");

// ─────────────────────────────────────────────
step(5, "招式四：重排（Rerank）—— 先多捞一点，再让 LLM 挑");

// 前面三招都在优化「召回」（把对的捞进来），重排优化的是「精排」（把对的排到最前面）。
const Rerank = z.object({
  ranking: z.array(z.object({
    index: z.number().describe("候选文档的编号"),
    score: z.number().min(0).max(10).describe("与问题的相关度，0~10"),
  })).describe("按相关度从高到低排列"),
});

const rrDemo = QUESTIONS[5]; // 「RK-810 的滤网多久换一次？」—— 第 19 课里正确答案只排到第 3
console.log(cyan(`   问题：${rrDemo.q}`));

// ① 召回阶段：宽进，捞 6 篇（宁可多捞，别漏）
const candidates = reciprocalRankFusion(
  [await vector.similaritySearchWithScore(rrDemo.q, 6), bm25.search(rrDemo.q, 6)],
  { topK: 6 },
).map((e) => e.doc);
console.log(dim(`   ① 召回 6 篇：${titles(candidates).join(" / ")}`));

// ② 精排阶段：严出，让 LLM 逐篇打分
const listing = candidates.map((d, i) => `[${i}] ${d.pageContent}`).join("\n");
const ranked = await structured(Rerank, { temperature: 0 }).invoke(
  `给下面每篇候选资料打一个 0~10 的相关度分（能否直接回答用户问题），然后从高到低排序。\n\n` +
    `用户问题：${rrDemo.q}\n\n候选资料：\n${listing}`,
);
const top3 = ranked.ranking.slice(0, 3).map((r) => candidates[r.index]).filter(Boolean);
ranked.ranking.slice(0, 4).forEach((r) =>
  console.log(dim(`      [${r.index}] ${r.score}/10  ${candidates[r.index]?.metadata.title}`)),
);
console.log(`   ② 重排后 top-3：${hit(top3, rrDemo.gold) ? green(titles(top3).join(" / ")) : red(titles(top3).join(" / "))}`);
tip("召回宽进（k=6）+ 精排严出（LLM 打分取 3）是工业界标准两段式。生产上第二段常用专门的 rerank 模型（bge-reranker / Cohere Rerank），比 LLM 便宜快十倍。");

// ─────────────────────────────────────────────
step(6, "总成绩：改写 + 重排 vs 第 19 课的基线");

console.log(dim("   （对全部 7 题各跑一遍，命中 = 标准答案进 top-3）"));
console.log("");
console.log(bold(`   ${padEndWide("问题", 30)} 基线  改写+重排`));
console.log(dim("   ────────────────────────────────────────────────"));

let base = 0;
let boosted = 0;
for (const { q, gold } of QUESTIONS) {
  const b = await hybrid(q);
  if (hit(b, gold)) base++;

  const rw = await rewrite(q);
  const cands = reciprocalRankFusion(
    [
      await vector.similaritySearchWithScore(`${rw.rephrased} ${rw.keywords.join(" ")}`, 6),
      bm25.search(`${rw.rephrased} ${rw.keywords.join(" ")}`, 6),
    ],
    { topK: 6 },
  ).map((e) => e.doc);
  const rk = await structured(Rerank, { temperature: 0 }).invoke(
    `给下面每篇候选资料打一个 0~10 的相关度分，然后从高到低排序。\n\n用户问题：${q}\n\n候选资料：\n` +
      cands.map((d, i) => `[${i}] ${d.pageContent}`).join("\n"),
  );
  const t3 = rk.ranking.slice(0, 3).map((r) => cands[r.index]).filter(Boolean);
  if (hit(t3, gold)) boosted++;

  const mark = (ok) => (ok ? green(" ✓ ") : red(" ✗ "));
  console.log(`   ${padEndWide(q, 30)}${mark(hit(b, gold))}    ${mark(hit(t3, gold))}`);
}
console.log(dim("   ────────────────────────────────────────────────"));
const pct = (n) => `${n}/${QUESTIONS.length} (${Math.round((n / QUESTIONS.length) * 100)}%)`;
console.log(bold(`   命中率                          ${pct(base)}  →  ${pct(boosted)}`));
console.log("");
console.log(dim("   代价：每个问题多了 2 次模型调用（改写 1 次 + 重排 1 次），延迟和成本都涨了。"));
tip("RAG 优化永远是「效果 vs 成本/延迟」的权衡。先用第 19 课的成绩表量出差距，再决定值不值得加这两次调用。");

outro(
  [
    "查询改写：把「用户的话」翻译成「文档的话」，同时抽关键词喂 BM25",
    "多查询：一问拆三问，多路 RRF 融合，用多样性换召回率",
    "HyDE：先让 LLM 编个假答案，用假答案去检索 —— 要的是用词不是事实",
    "重排：召回宽进（k=6）+ 精排严出（LLM 打分取 3），工业界标准两段式",
    "每一招都要加钱加延迟 —— 用成绩表决定值不值，别凭感觉堆",
  ],
  "21",
);
