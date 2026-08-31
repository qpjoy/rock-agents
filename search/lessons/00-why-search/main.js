// 第 00 课 · 搜索到底在解决什么问题
// 运行：npm run lesson 00
import { banner, step, tip, outro, table, timer, dim, bold, green, red, yellow, cyan, query, hit } from "../../lib/pretty.js";
import { ALL, DOCS } from "../../lib/corpus.js";
import { InvertedIndex, likeScan } from "../../lib/invert.js";

banner("🔎", "搜索到底在解决什么问题");

// ─────────────────────────────────────────────────────────────
step(1, "先用最朴素的办法：LIKE '%关键词%'");

console.log(dim("语料：「石头电器」帮助中心 18 篇 + 商品 14 条，一共 " + ALL.length + " 条。"));
query("滤网");
const t1 = timer();
const likeHits = likeScan(ALL, "滤网");
t1("LIKE 全表扫描");
likeHits.slice(0, 5).forEach((d, i) => hit(i + 1, "—", d.title, d.id));
console.log(dim(`  共 ${likeHits.length} 条`));

tip("32 条数据，LIKE 完全够用。**别急着上 Elasticsearch** —— 这是本课第一个结论。");

// ─────────────────────────────────────────────────────────────
step(2, "把数据放大 1000 倍，看它什么时候崩");

// 造 3.6 万条合成文档：把真语料复制多份并加版本号（模拟一个真实规模的知识库）
const BIG = [];
for (let i = 0; i < 2000; i++) {
  for (const d of DOCS) {
    BIG.push({ id: `${d.id}-${i}`, title: d.title, body: `第 ${i} 版。${d.text}` });
  }
}
console.log(dim(`合成语料：${BIG.length.toLocaleString()} 条文档`));

const tBuild = timer();
const ix = new InvertedIndex().add(BIG);
const msBuild = tBuild("建倒排索引（一次性成本）");

/** 同一个查询各跑 20 次取平均，避免被 JIT 和抖动骗了 */
function bench(fn) {
  fn();
  const t = timer();
  for (let i = 0; i < 20; i++) fn();
  return t() / 20;
}

const probes = [
  { q: "5200mAh", note: "罕见词（型号、编号、专有名词）" },
  { q: "滤网", note: "常见词（三分之一的文档都有）" },
  { q: "zhparser", note: "库里根本没有的词" },
];

console.log("");
table(
  ["查询", "LIKE 扫描", "倒排索引", "快了", "这个词的特点"],
  probes.map(({ q, note }) => {
    const scan = bench(() => likeScan(BIG, q, "body"));
    const idx = bench(() => ix.search(q, { k: 5 }));
    const n = likeScan(BIG, q, "body").length;
    const ratio = scan / Math.max(idx, 0.001);
    return [
      q,
      `${scan.toFixed(1)} ms`,
      `${idx.toFixed(2)} ms`,
      ratio > 2 ? green(`${ratio.toFixed(0)}×`) : yellow(`${ratio.toFixed(1)}×`),
      dim(`${note}，命中 ${n.toLocaleString()} 条`),
    ];
  }),
);
console.log(dim(`  （建索引花了 ${msBuild.toFixed(0)} ms —— 一次性成本，之后每次查询都在吃这份红利）`));

console.log(`
  读懂这张表，你就懂了倒排索引的**性价比曲线**：

  ${bold("LIKE 的耗时只跟「库有多大」有关")}，跟你查什么完全无关 —— 它每次都得把 3.6 万条读一遍。
  ${bold("倒排索引的耗时只跟「命中多少」有关")}，跟库有多大几乎无关 —— 它直接翻到索引页那一行。

  所以：查得越精准，倒排索引赢得越多；查一个烂大街的词，优势就没那么夸张了。`);

console.log(yellow(`
  ⚠️ 一个反直觉的现实：把查询换成「滤网 更换 周期」这种多词长查询，
     我们这个朴素实现反而会${bold("比 LIKE 更慢")} —— 因为它老老实实给每个词的每条命中都打了一遍分。
     真正的 Lucene 用 ${cyan("WAND / Block-Max")} 提前剪枝：分数不可能进前 10 的文档，连读都不读。
     第 02 课讲打分，第 07 课讲这类工程优化。`));

tip("这就是搜索引擎存在的第一个理由：**把「每次都算」变成「提前算好」**。");

// ─────────────────────────────────────────────────────────────
step(3, "但慢只是最小的问题");

console.log("LIKE 还有两个更致命的毛病，看三个查询就懂了：\n");

const cases = [
  { q: "滤网", why: "字面完全一致" },
  { q: "滤芯多久换", why: "用户说「滤芯」，文档写「滤网」" },
  { q: "半夜用会不会吵到孩子", why: "一个字都没重合" },
];

const ix32 = new InvertedIndex().add(ALL);
table(
  ["用户输入", "LIKE 命中", "倒排+BM25 第一名", "难点"],
  cases.map(({ q, why }) => {
    const l = likeScan(ALL, q);
    const b = ix32.search(q, { k: 1 })[0];
    return [
      q,
      l.length ? green(`${l.length} 条`) : red("0 条"),
      b ? `${b.doc.title}` : red("—"),
      dim(why),
    ];
  }),
);

console.log(red("  ① LIKE 没有排序") + dim("：命中 30 条，哪条最相关？它不知道，只能按主键顺序给你。"));
console.log(red("  ② LIKE 不认识同义词") + dim("：「滤芯」和「滤网」在它眼里毫无关系。"));
console.log(red("  ③ LIKE 不理解意思") + dim("：「吵到孩子」和「52 分贝」之间隔着一整个语义鸿沟。"));

// ─────────────────────────────────────────────────────────────
step(4, "于是搜索被拆成了三件事");

console.log(`
   用户输入
      │
      ├─① ${bold("理解")}   把人话变成机器能查的东西（分词、纠错、改写、向量化）
      │
      ├─② ${bold("召回")}   从百万条里捞出几十条候选     ${dim("要快、要全 —— 漏了就再也回不来")}
      │       ├─ 关键词召回（倒排索引 / BM25）
      │       ├─ 向量召回（语义相似）
      │       └─ 结构化召回（价格、库存、类目）
      │
      ├─③ ${bold("排序")}   把这几十条排出个先后           ${dim("要准 —— 可以慢一点，因为只有几十条")}
      │       └─ BM25 打分 → 业务加权 → 重排模型
      │
      └─④ ${bold("呈现")}   给人看（高亮、分页、聚合筛选）
                 或者 ${cyan("给模型吃（RAG）")} ← 这两者的要求很不一样，第 11 课细讲
`);

tip("「召回要宽、排序要准」是整条轨道最重要的一句话，后面每一课都在为它服务。");

// ─────────────────────────────────────────────────────────────
step(5, "本轨道的地图");

table(
  ["阶段", "课", "解决什么"],
  [
    ["原理", "00~03", "倒排索引、BM25、以及最重要的：怎么用数字证明「更好」"],
    ["Elasticsearch", "04~07", "心智模型、Query DSL、分布式、调优"],
    ["PostgreSQL", "08~09", "tsvector / GIN / pg_trgm / pgvector —— 什么时候 PG 就够了"],
    ["向量与 RAG", "10~12", "嵌入、ANN、RAG 检索链路、混合检索 + 重排"],
    ["架构与落地", "13~15", yellow("ES 项目要不要转 RAG · 共存架构 · 接进 Agent")],
  ],
);

outro([
  "32 条数据用 LIKE 完全够用 —— 技术选型先看规模",
  "3.6 万条时倒排索引比 LIKE 快几倍到几千倍 —— 差多少，取决于你查的词有多罕见",
  "LIKE 真正的死穴不是慢，是「不排序、不认同义词、不懂意思」",
  "搜索 = 理解 → 召回 → 排序 → 呈现",
], "01");
