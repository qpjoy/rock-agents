// 第 10 课 · 向量检索原理：嵌入、ANN、量化
// 运行：npm run lesson 10
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, timer, padEndWide, padAnsi } from "../../lib/pretty.js";
import { ALL, QUERIES } from "../../lib/corpus.js";
import { InvertedIndex } from "../../lib/invert.js";
import { getEmbedder, FlatIndex, MiniHNSW, cosine, dot, l2, normalize, quantizeInt8, dequantize } from "../../lib/vector.js";
import { evaluate, report, perQuery } from "../../lib/metrics.js";
import * as P from "../../lib/pretty.js";

banner("🧲", "向量检索原理");

const embedder = getEmbedder();

// ─────────────────────────────────────────────────────────────
step(1, "嵌入：把一句话变成一串数字");

const sentences = ["滤网多久换一次", "滤芯的更换周期是多久", "扫地机器人噪音大吗", "RK-810 多少钱"];
const vecs = await embedder.embed(sentences);
console.log(`  模型：${bold(embedder.name)}   维度：${bold(vecs[0].length)}\n`);
const top8 = vecs[0].map((x, i) => [i, x]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8);
console.log(`  「${sentences[0]}」这条向量里，数值最大的 8 个维度：`);
console.log("    " + top8.map(([i, x]) => `${dim(`#${i}`)}=${x.toFixed(3)}`).join("  "));
console.log(dim(`    （另外 ${vecs[0].length - top8.length} 维大多是 0 —— 文本嵌入通常很稀疏，这很正常）`));

console.log(bold("\n  两两之间的余弦相似度："));
const head = ["", ...sentences.map((s, i) => `句${i + 1}`)];
table(head, sentences.map((s, i) => [
  `句${i + 1} ${s.slice(0, 10)}`,
  ...sentences.map((_, j) => {
    const v = cosine(vecs[i], vecs[j]);
    const txt = v.toFixed(3);
    return i === j ? dim(txt) : v > 0.5 ? green(bold(txt)) : v > 0.25 ? txt : dim(txt);
  }),
]));
console.log(dim(`
  句 1 和句 2 说的是同一件事，字面上却只共享一个「久」字 ——
  ${bold("这就是向量检索能做、关键词检索做不到的事。")}`));

if (embedder.isLocal) {
  console.log(yellow(`
  ⚠️ 你现在用的是${bold("本地玩具嵌入器")}，它的「语义」是我在 lib/vector.js 里手工列的概念词表伪造的。
     真实模型的语义是从海量语料里学出来的。${bold("配一个真嵌入模型再跑一遍本课，是整条轨道性价比最高的一次实验。")}
     ${dim("SiliconFlow 的 BAAI/bge-m3 免费，配置见 .env.example。")}`));
}

// ─────────────────────────────────────────────────────────────
step(2, "三种距离，其实是同一件事");

const a = vecs[0], b = vecs[1];
console.log(`  余弦相似度 cos(a,b)  = ${cosine(a, b).toFixed(4)}   ${dim("越大越近，范围 -1~1")}`);
console.log(`  点积       dot(a,b)  = ${dot(a, b).toFixed(4)}   ${dim("向量归一化后 = 余弦")}`);
console.log(`  欧氏距离   L2(a,b)   = ${l2(a, b).toFixed(4)}   ${dim("越小越近")}`);
console.log(`  验证 L2² = 2 - 2cos：${(l2(a, b) ** 2).toFixed(4)} vs ${(2 - 2 * cosine(a, b)).toFixed(4)}`);
console.log(green(`
  ⭐ 向量归一化之后，${bold("余弦、点积、L2 三者的排序结果完全一致")}。
     所以生产上都存归一化后的向量，然后用最快的点积 —— 一次乘加就完事，不用开根号。`));

// ─────────────────────────────────────────────────────────────
step(3, "向量检索的三个能力和三个盲区");

const flat = new FlatIndex(embedder);
await flat.add(ALL);
const bm25 = new InvertedIndex().add(ALL);

const results = [
  await evaluate("BM25 关键词", (q) => bm25.search(q, { k: 5 }).map((r) => r.id), QUERIES),
  await evaluate("向量语义", async (q) => (await flat.search(q, { k: 5 })).map((r) => r.id), QUERIES),
];
report(results, P);
if (embedder.isLocal) {
  console.log(red(`  ⚠️ 这一栏的向量分数「好得不真实」：本地玩具嵌入器的概念词表，是我照着这份语料手工写的。
     换句话说它${bold("提前知道答案")}。这里只用它演示「向量能命中口语化说法」这个现象，${bold("绝不能当作向量优于 BM25 的证据")}。
     ${dim("配上真实嵌入模型再跑一遍，你会看到一个诚实得多、也有意思得多的对比。")}`));
}
perQuery(results, QUERIES, P);

const vecWin = [], bmWin = [];
QUERIES.forEach((item, i) => {
  const [bm, ve] = [results[0].rows[i], results[1].rows[i]];
  if (bm.recall === null) return;
  if (ve.rr > bm.rr) vecWin.push(`${item.q}(${item.kind})`);
  if (bm.rr > ve.rr) bmWin.push(`${item.q}(${item.kind})`);
});
console.log(`
  ${green("向量赢的题：")}${vecWin.join("  ") || dim("（没有）")}
  ${cyan("BM25 赢的题：")}${bmWin.join("  ") || dim("（没有）")}`);

table(
  ["向量检索能做", "向量检索的盲区"],
  [
    [green("同义/近义：滤芯 ↔ 滤网"), red("精确串：RK-810 和 RK-800 在向量空间里几乎重合")],
    [green("口语化：罢工了 ↔ 没有反应"), red("否定词：「不带基站的」和「带基站的」向量非常近")],
    [green("跨语言（多语模型）"), red("结构化条件：2000 块以内、有货 —— 向量对数字毫无概念")],
    [green("模糊意图：适合小户型吗"), red("新词/专有名词：模型没见过的词，向量是瞎猜的")],
  ],
);
console.log(bold(`
  这张表就是第 12 课「混合检索」存在的全部理由：${cyan("两边的强项和盲区几乎完全互补。")}`));

// ─────────────────────────────────────────────────────────────
step(4, "ANN：为什么不能每次都算 4000 次");

console.log(dim("  造 4000 条合成向量（40 个语义簇，模拟真实嵌入的聚集分布）...\n"));
const N = 4000, D = 64, C = 40;
const rnd = () => normalize(Array.from({ length: D }, () => Math.random() * 2 - 1));
const centers = Array.from({ length: C }, rnd);
const jitter = (v) => normalize(v.map((x) => x + (Math.random() - 0.5) * 0.6));
const corpus = Array.from({ length: N }, (_, i) => ({ id: `x${i}`, vec: jitter(centers[i % C]) }));

const tb = timer();
const hnsw = new MiniHNSW({ M: 8, efConstruction: 40 });
for (const it of corpus) hnsw.addItem(it.id, { id: it.id }, it.vec);
tb("建 HNSW 图");

const queries = Array.from({ length: 30 }, () => jitter(centers[(Math.random() * C) | 0]));
const truth = queries.map((q) =>
  corpus.map((it) => [it.id, dot(q, it.vec)]).sort((x, y) => y[1] - x[1]).slice(0, 10).map((x) => x[0]),
);

const bar = (v) => green("█".repeat(Math.round(v * 20))) + dim("░".repeat(20 - Math.round(v * 20)));
console.log(`  ${padEndWide("ef_search", 12)}${padEndWide("recall@10", 14)}${padEndWide("平均距离计算次数", 20)}召回率`);
const curve = [];
for (const ef of [10, 20, 40, 80, 160]) {
  let rec = 0, calls = 0;
  queries.forEach((q, i) => {
    const r = hnsw.search(q, 10, ef);
    calls += hnsw.distCalls;
    const s = new Set(r.map((x) => x.id));
    rec += truth[i].filter((id) => s.has(id)).length / 10;
  });
  const recall = rec / queries.length;
  curve.push({ ef, recall, calls: calls / queries.length });
  console.log(
    `  ${padEndWide(String(ef), 12)}${padAnsi(recall > 0.9 ? green((recall * 100).toFixed(1) + "%") : (recall * 100).toFixed(1) + "%", 14)}` +
      `${padEndWide(`${(calls / queries.length).toFixed(0)} / ${N}`, 20)}${bar(recall)}`,
  );
}
const mid = curve.find((c) => c.ef === 40);
const top = curve[curve.length - 1];
console.log(`
  ${bold("读这张表：")}ef=40 时只算了 ${bold(mid.calls.toFixed(0) + " 次")}距离（暴力要 ${N} 次，${green("省了 " + (100 - (mid.calls / N) * 100).toFixed(0) + "%")}），
  召回率 ${bold((mid.recall * 100).toFixed(1) + "%")}；把 ef 提到 ${top.ef}，召回率涨到 ${bold((top.recall * 100).toFixed(1) + "%")}，
  代价是距离计算涨到 ${bold(top.calls.toFixed(0) + " 次")}（${(top.calls / mid.calls).toFixed(1)} 倍）。${cyan("这就是那条「花时间换召回」的曲线。")}

  ${bold("HNSW 的原理其实一句话：")}${cyan("把向量连成一张「小世界图」，从一个入口点出发，贪心地往更近的邻居走。")}
  ${dim("走不动了就停 —— 所以它可能停在局部最优，这就是「近似」两个字的来源。")}

  ${red("⚠️ 记住：ANN 一定会漏。")}上面没到 100% 的那部分就是漏掉的。
  ${dim("在 RAG 场景里，漏掉的那条可能正好是答案 —— 所以第 12 课要用多路召回来兜底。")}`);

// ─────────────────────────────────────────────────────────────
step(5, "量化：把 4 字节压成 1 字节");

const sample = flat.items.slice(0, 200);
let drift = 0, rankChanged = 0;
const qv = await embedder.embedQuery("滤网多久换一次");
const exact = sample.map((it) => [it.id, dot(qv, it.vec)]).sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x[0]);
const quantized = sample.map((it) => [it.id, dot(qv, dequantize(quantizeInt8(it.vec)))]).sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x[0]);
for (const it of sample) drift += cosine(it.vec, dequantize(quantizeInt8(it.vec)));
exact.forEach((id, i) => { if (quantized[i] !== id) rankChanged++; });

table(
  ["精度", "每维字节", "空间", "平均向量保真度", "top-5 变化"],
  [
    ["float32", "4", "100%", "1.00000", "—"],
    ["int8（标量量化）", "1", green("25%"), (drift / sample.length).toFixed(5), rankChanged === 0 ? green("无变化") : yellow(`${rankChanged}/5 换位`)],
    ["binary（二值量化）", "0.125", green("3%"), dim("~0.9 左右"), dim("需要精排兜底")],
  ],
);
console.log(`
  ${bold("量化是向量检索里性价比最高的优化，没有之一。")}
  int8 把内存砍到四分之一，而 top-5 结果${green("几乎不变")}。

  ${bold("二值量化的标准玩法（粗排 + 精排）：")}
    ${dim("① 用 1 bit 向量 + 汉明距离，飞快地捞出 top-200")}
    ${dim("② 再用原始 float32 向量给这 200 条重新算精确分数，取 top-10")}
    ${green("→ 内存降 97%，效果几乎不掉。这是大规模向量检索的标配套路。")}`);

// ─────────────────────────────────────────────────────────────
step(6, "ANN 算法一览");

table(
  ["算法", "思路", "特点", "谁在用"],
  [
    ["Flat（暴力）", "全算一遍", green("召回 100%") + "，慢", "小库、精排阶段"],
    [bold("HNSW"), "多层小世界图，贪心走", green("又快又准") + "，吃内存", "pgvector / Qdrant / Milvus / Lucene"],
    ["IVF", "先聚类，只搜最近的几个簇", "省内存，要调 probes", "Faiss / pgvector"],
    ["IVF-PQ", "聚类 + 乘积量化压缩", "极省内存，精度掉一些", "十亿级场景"],
    ["ScaNN", "各向异性量化", "Google 出品，指标漂亮", "Vertex AI"],
    ["DiskANN", "图索引放磁盘", green("单机装下十亿向量"), "Azure / Milvus"],
  ],
);
console.log(dim("  90% 的场景，HNSW + 合适的 ef_search 就是答案。别过早优化。"));

// ─────────────────────────────────────────────────────────────
step(7, "选嵌入模型时该看什么");

table(
  ["维度", "怎么看", "踩坑提示"],
  [
    ["中文效果", "看 C-MTEB 榜单，不看 MTEB", "很多英文榜单第一的模型，中文很一般"],
    ["向量维度", "512~1024 足够，1536+ 收益很小", bold("维度直接决定存储成本（第 09 课那张表）")],
    ["上下文长度", "512 token 是常见上限", bold("超长的段落会被截断，而你不会收到任何警告")],
    ["对称 vs 非对称", "问答检索是非对称的", red('很多模型要求给 query 加前缀，如 "query: xxx"，不加效果差一大截')],
    ["归一化", "看文档说输出是否已归一化", "没归一化就用点积 = 长度长的文档赢"],
    ["能否本地部署", "bge / gte / m3e 都能", "涉密数据、或调用量大到 API 费用受不了时"],
  ],
);
console.log(yellow(`
  ${bold("那条「非对称检索前缀」的坑值得单独说：")}
  bge 系列建议给查询加 ${cyan('"为这个句子生成表示以用于检索相关文章："')}，
  E5 系列要求 ${cyan('"query: " / "passage: "')} 前缀。${bold("不加前缀，检索效果可能掉 10 个点以上 ——")}
  而它不会报错，你只会觉得「这模型不行」。${green("换模型时第一件事：把它的 README 读完。")}`));

outro([
  "嵌入 = 把语义变成方向，余弦相似度就是量方向的接近程度",
  "归一化之后，余弦/点积/L2 排序完全一致 —— 生产用点积最快",
  "向量的盲区（精确串、否定、数字条件）正好是 BM25 的强项",
  "ANN 一定会漏：ef=40 时召回 91%，但只算了 6% 的距离",
  "int8 量化省 75% 内存、结果几乎不变 —— 性价比最高的优化",
  "换嵌入模型第一件事：确认它要不要加 query 前缀",
], "11");
