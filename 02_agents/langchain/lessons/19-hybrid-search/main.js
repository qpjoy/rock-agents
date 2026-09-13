// 第 19 课 · 混合检索：向量检索也有盲区 🔍
// 本课有个反直觉的结论：手写 60 行的 BM25，很可能打爆你的向量检索。
import { Document } from "@langchain/core/documents";
import { getEmbeddings } from "../../../../lib/embeddings.js";
import { MiniVectorStore } from "../../../../lib/vectorstore.js";
import { MiniBM25, reciprocalRankFusion, tokenize } from "../../../../lib/bm25.js";
import { DOCS, QUESTIONS } from "./data.js";
import { banner, step, tip, outro, dim, cyan, green, yellow, magenta, red, bold, padEndWide } from "../../../../lib/pretty.js";

banner("🔍", "第 19 课 · 混合检索：向量检索也有盲区");

// ─────────────────────────────────────────────
step(1, "建两套索引：一套搜「意思」，一套搜「字面」");

const docs = DOCS.map((d) => new Document({ pageContent: `【${d.title}】${d.content}`, metadata: { title: d.title } }));

const { embeddings, isLocal } = getEmbeddings();
const vector = await MiniVectorStore.fromDocuments(docs, embeddings);

const bm25 = new MiniBM25(); // lib/bm25.js，60 行，读一遍你就懂了 Elasticsearch 的打分逻辑
bm25.addDocuments(docs);

console.log(dim(`   🧲 向量索引：${docs.length} 篇（余弦相似度，搜的是「意思」）`));
console.log(dim(`   🔤 BM25 索引：${docs.length} 篇（词频 × 逆文档频率 × 长度归一化，搜的是「字面」）`));
console.log(dim(`   分词示例："RK-810 滤网多久换" → ${JSON.stringify(tokenize("RK-810 滤网多久换"))}`));
tip("中文分词用的是「相邻两字」这个土办法；英文数字整词保留，这样 RK-810 才不会被切碎。");

// ─────────────────────────────────────────────
step(2, "拿 7 个真实问题当考卷，三路同场竞技");

// 命中排名：标准答案排第几？没进 top-k 就记 "-"
const rankOf = (hits, gold) => {
  const i = hits.findIndex((h) => (h.doc ?? h[0]).metadata.title === gold);
  return i < 0 ? null : i + 1;
};
const fmt = (r) => (r === 1 ? green(" 1 ") : r ? yellow(` ${r} `) : red(" ✗ "));

const score = { vector: 0, bm25: 0, rrf: 0 };
const K = 3;

console.log(dim("   （命中 = 标准答案出现在 top-3 里；绿色 1 = 排第一名）"));
console.log("");
console.log(bold(`   ${padEndWide("问题", 30)} 向量  BM25  RRF   标准答案`));
console.log(dim("   ───────────────────────────────────────────────────────────────────"));

for (const { q, gold } of QUESTIONS) {
  const vHits = await vector.similaritySearchWithScore(q, K);
  const bHits = bm25.search(q, K);
  const fHits = reciprocalRankFusion([vHits, bHits], { topK: K });

  const rv = rankOf(vHits, gold);
  const rb = rankOf(bHits, gold);
  const rf = rankOf(fHits, gold);
  if (rv) score.vector++;
  if (rb) score.bm25++;
  if (rf) score.rrf++;

  console.log(`   ${padEndWide(q, 30)}${fmt(rv)}  ${fmt(rb)}  ${fmt(rf)}   ${dim(gold)}`);
}

console.log(dim("   ───────────────────────────────────────────────────────────────────"));
const pct = (n) => `${n}/${QUESTIONS.length} (${Math.round((n / QUESTIONS.length) * 100)}%)`;
console.log(bold(`   命中率            向量 ${pct(score.vector)}   BM25 ${pct(score.bm25)}   RRF ${pct(score.rrf)}`));

// ─────────────────────────────────────────────
step(3, "结果解读：为什么手写 BM25 打赢了向量检索？");

console.log(cyan("   原因一：你的「向量检索」可能根本没有语义。"));
console.log(dim("      嵌入模型的质量 = 向量检索的天花板。本仓库默认的 LocalHashEmbeddings"));
console.log(dim("      只是把字符二元组哈希进 512 维，它压根不懂「罢工」和「没有反应」是一回事 ——"));
console.log(dim("      它其实是个「没有 IDF 的劣化版 BM25」，输给正版 BM25 一点都不冤。"));
console.log("");
console.log(cyan("   原因二：BM25 的 IDF 是真功夫。"));
console.log(dim("      「主刷」「路由器」「RK-810」这类罕见词，出现一次就足以锁定文档；"));
console.log(dim("      而在向量空间里，它们只是几百个维度里不起眼的几个数字，很容易被淹没。"));
console.log("");
tip("真正的教训不是「向量检索没用」，而是：别一上来就堆向量库。先把 BM25 这个二十年的基线做扎实，它便宜、可解释、还不用 GPU。");

// ─────────────────────────────────────────────
step(4, "RRF：不赌哪一路强，两路都要");

console.log(dim("   score(文档) = Σ 1 / (k + 该路的排名)，k 惯例取 60"));
console.log(dim("   两路都第 1        → 1/61 + 1/61 = 0.0328"));
console.log(dim("   一路第 2、一路第 3 → 1/62 + 1/63 = 0.0320   ← 「两边都还行」"));
console.log(dim("   一路第 1、一路没中 → 1/61 + 0    = 0.0164   ← 输给上面那个"));
console.log("");
console.log(yellow("   为什么不直接把两路分数加起来？"));
console.log(dim("      因为量纲根本不可比：余弦相似度在 0~1 之间，BM25 分数能到 6.7。"));
console.log(dim("      直接相加 = BM25 一家独大，融合成了摆设。RRF 只看排名，对分数分布免疫。"));
console.log("");

// 挑一个两路分歧最大的问题，把细节摊开看
const demo = QUESTIONS.find((x) => x.q.includes("RK-810 的滤网"));
console.log(bold(`   案例拆解：${demo.q}`));
console.log(dim(`   （${demo.why}）`));
const dv = await vector.similaritySearchWithScore(demo.q, K);
const db = bm25.search(demo.q, K);
console.log(cyan("   🧲 向量："));
dv.forEach(([d, s], i) => console.log(cyan(`      ${i + 1}. ${d.metadata.title} ${dim(`(${s.toFixed(3)})`)}`)));
console.log(yellow("   🔤 BM25："));
db.forEach(([d, s], i) => console.log(yellow(`      ${i + 1}. ${d.metadata.title} ${dim(`(${s.toFixed(3)})`)}`)));
console.log(green("   🤝 RRF："));
reciprocalRankFusion([dv, db], { topK: K }).forEach((e, i) =>
  console.log(green(`      ${i + 1}. ${e.doc.metadata.title} ${dim(`(向量第${e.ranks[0] ?? "-"}名 / BM25第${e.ranks[1] ?? "-"}名)`)}`)),
);
console.log("");
tip("向量被型号带偏、全去了规格页；BM25 把「滤网」那篇捞了上来。融合之后正确答案进了 top-3 —— 这就是不赌的价值。");

// ─────────────────────────────────────────────
step(5, "别急着欢呼：这一局 RRF 并没有赢过 BM25");

console.log(yellow(`   成绩表上 RRF 和 BM25 都是 ${pct(score.rrf)}，而且 RRF 的名次普遍比 BM25 低一位。`));
console.log("");
console.log(dim("   原因很朴素：融合的前提是「两路都得有点本事」。"));
console.log(dim("   这里向量那一路只有 " + pct(score.vector) + "，基本是在往锅里倒噪声 ——"));
console.log(dim("   RRF 不但救不了它，还得分一半排名权重给它，把 BM25 的正确答案往下挤。"));
console.log("");
tip("混合检索不是免费的午餐。上它之前先分别测两路的命中率：有一路明显拉胯，先修那一路，别急着融合。");

// ─────────────────────────────────────────────
step(6, "还有三道题，谁都没答对");

for (const { q, gold, why } of QUESTIONS.slice(0, 3)) {
  console.log(red(`   ✗ ${q}`));
  console.log(dim(`     应命中《${gold}》—— ${why}`));
}
console.log("");
console.log(dim("   这三题的共同点：用户的说法和文档的说法，字面上几乎零重合。"));
console.log(dim("   BM25 没词可匹配，玩具嵌入器又没有真语义 —— 死局。"));
console.log("");
tip("破局有两条路：① 换一个真正的嵌入模型（治本）；② 让 LLM 先把问题「翻译」成文档里的说法再去检索 —— 这就是下一课。");

if (isLocal) {
  console.log("");
  console.log(magenta("   📌 强烈建议：配一个真实嵌入模型（.env.example 里有免费的 BAAI/bge-m3）再跑一遍本课，"));
  console.log(magenta("      把上面那张成绩表的前后两版截图对比 —— 这是本课最有价值的一次实验。"));
}

outro(
  [
    "BM25 = 词频 × IDF × 长度归一化，60 行手写完，是二十年不倒的强基线",
    "向量检索的上限 = 嵌入模型的质量，玩具嵌入器等于没有语义",
    "RRF 只看排名不看分数，融合多路检索的行业标准，无需调参",
    "有了标准答案就能算命中率 —— 检索优化必须用数字说话，不能靠感觉",
  ],
  "20",
);
