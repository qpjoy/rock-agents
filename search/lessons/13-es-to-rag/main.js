// 第 13 课 · 已经在用 Elasticsearch，要不要转 RAG？怎么共存？
// 运行：npm run lesson 13
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, query, padEndWide } from "../../lib/pretty.js";
import { ALL, QUERIES } from "../../lib/corpus.js";
import { getES } from "../../lib/es.js";
import { getEmbedder } from "../../lib/vector.js";
import { rrf } from "../../lib/fuse.js";
import { evaluate, report } from "../../lib/metrics.js";
import * as P from "../../lib/pretty.js";

banner("🧭", "ES 项目要不要转 RAG");

// ─────────────────────────────────────────────────────────────
step(1, "先拆掉一个误解");

console.log(`
  ${red(bold("误解：「转 RAG」= 把 Elasticsearch 换成向量数据库。"))}

  ${green(bold("真相：RAG 里的 R 就是 Retrieval —— 检索。而 ES 本来就是检索引擎。"))}

  ${bold("RAG = 检索 + 生成")}。你已经有了检索这一半，缺的只是：
    ${dim("① 把检索结果组装成上下文")}       ${dim("← 几十行代码（第 11 课）")}
    ${dim("② 调一次 LLM")}                   ${dim("← 几行代码")}
    ${dim("③ 也许再补一路语义召回")}          ${dim("← 这才是真正要决策的部分")}

  ${yellow("所以正确的问题不是「要不要把 ES 换掉」，而是：")}
     ${bold("「我现有的 ES 召回，够不够喂给模型？不够的话，缺的那部分该加在哪儿？」")}

  ${cyan("本课就回答这个问题。剧透：绝大多数情况下答案是「ES 留着，往上加，不要换。」")}`);

// ─────────────────────────────────────────────────────────────
step(2, "你的项目真的需要向量吗：一张自检表");

table(
  ["症状", "说明真正缺的是", "先做这个"],
  [
    ["用户搜不到，但换个词就搜到了", "同义词 / 分词", green("同义词表 + 换分词器（第 01/05 课，几天）")],
    ["搜索结果排序不合理", "排序策略", green("字段加权 + 业务加权 + 评测（第 02/03 课）")],
    ["用户用口语提问，一个词都对不上", cyan(bold("语义召回")), cyan(bold("→ 这才是真正需要向量的信号"))],
    ["问题是「XX 和 YY 有什么区别」这种", cyan(bold("语义 + 生成")), cyan("→ 需要 RAG，不只是需要向量")],
    ["用户想要「答案」而不是「结果列表」", cyan(bold("生成")), cyan("→ 加 LLM，检索可以先不动")],
    ["运营天天来提「这个词要排第一」", "人工干预能力", green("加置顶/加权配置，别指望向量")],
    ["数据太多找不着", "过滤和分面", green("先把 filter 和 aggs 做好")],
  ],
);
console.log(yellow(`
  ⭐ ${bold("前两行和后两行加起来，占了我见过的「搜索不好用」投诉的一大半 ——")}
     ${bold("而它们全都不需要向量。")}
     ${dim("先把第 01~07 课那些便宜的手段做完，再谈向量。这不是保守，这是性价比。")}`));

// ─────────────────────────────────────────────────────────────
step(3, "好消息：ES 8.x 自己就能做向量和混合检索");

console.log(dim("  很多人以为「上向量」= 引入一个新数据库。其实 ES 8.x 早就自带了：\n"));

code(`PUT /docs
{ "mappings": { "properties": {
    "title":     { "type": "text" },
    "body":      { "type": "text" },
    "embedding": { "type": "dense_vector", "dims": 1024,
                   "index": true, "similarity": "cosine" }   // ← HNSW 索引
} } }`, "① dense_vector 字段");

code(`POST /docs/_search
{
  "knn": {
    "field": "embedding",
    "query_vector": [...],
    "k": 10,
    "num_candidates": 100,
    "filter": { "term": { "tenant": "acme" } }    // ← 过滤在图遍历时就生效（第 09 课那个难题）
  }
}`, "② kNN 检索");

code(`POST /docs/_search
{
  "retriever": {
    "rrf": {                                       // ← ES 8.14+ 原生 RRF
      "retrievers": [
        { "standard": { "query": { "match": { "body": "滤网多久换" } } } },
        { "knn": { "field": "embedding", "query_vector": [...], "k": 50, "num_candidates": 200 } }
      ],
      "rank_window_size": 50,
      "rank_constant": 60                          // ← 就是第 12 课那个 k=60
    }
  }
}`, "③ 原生混合检索：rrf retriever");

table(
  ["ES 版本", "能力"],
  [
    ["7.x", "有 dense_vector 但只能用 script_score 暴力算 —— 慢，不实用"],
    ["8.0+", green("kNN 检索（HNSW），带 filter")],
    ["8.8+", cyan("ELSER 稀疏向量（学习型稀疏检索，不用自己选嵌入模型）")],
    ["8.14+", green(bold("retriever 语法 + 原生 rrf 融合"))],
    ["8.15+", "语义检索 semantic_text 字段：写入时自动向量化"],
    ["9.x", "继续强化 retriever / 重排 / 稀疏检索生态"],
  ],
);
console.log(green(`
  ⭐ ${bold("如果你的 ES 是 8.14 以上，「加向量」很可能不需要引入任何新组件 ——")}
     ${bold("加一个字段、加一条 retriever 查询就完事了。")}
     ${dim("这是本课最省钱的一条建议。先去 GET / 看看你的版本号。")}`));

// ─────────────────────────────────────────────────────────────
step(4, "在 ES 里跑一次真正的混合检索");

const es = await getES();
const embedder = getEmbedder();
const INDEX = "rock-13";

const vecs = await embedder.embed(ALL.map((d) => d.body));
const docsWithVec = ALL.map((d, i) => ({ ...d, embedding: vecs[i] }));

await es.createIndex(INDEX, {
  mappings: {
    properties: {
      title: { type: "text" }, body: { type: "text" },
      type: { type: "keyword" }, category: { type: "keyword" }, price: { type: "integer" },
      embedding: { type: "dense_vector", dims: vecs[0].length, index: true, similarity: "cosine" },
    },
  },
  settings: { number_of_shards: 1 },
});
await es.bulk(INDEX, docsWithVec);
console.log(dim(`  已写入 ${ALL.length} 条（含 ${vecs[0].length} 维向量）\n`));

const esKw = async (q, k) => (await es.search(INDEX, { query: { match: { body: q } }, size: k, _source: ["title"] }))
  .hits.hits.map((h) => ({ id: h._id, doc: h._source, score: h._score }));
const esKnn = async (q, k) => {
  const qv = await embedder.embedQuery(q);
  const r = await es.search(INDEX, { knn: { field: "embedding", query_vector: qv, k, num_candidates: k * 4 }, size: k, _source: ["title"] });
  return r.hits.hits.map((h) => ({ id: h._id, doc: h._source, score: h._score }));
};

const Q = "半夜开会不会把孩子吵醒";
query(Q);
console.log(bold("  ① 只用 match（你现在的 ES 大概就是这样）"));
const kwHits = await esKw(Q, 3);
if (!kwHits.length) console.log(`     ${red("0 条")} ${dim("—— 用户的说法和文档一个词都不重合，纯关键词检索在这里是死局")}`);
kwHits.forEach((r, i) => console.log(`     ${i + 1}. ${r.score.toFixed(3)}  ${r.doc.title}`));
console.log(bold("\n  ② 只用 knn"));
(await esKnn(Q, 3)).forEach((r, i) => console.log(`     ${i + 1}. ${r.score.toFixed(3)}  ${r.doc.title}`));
console.log(bold("\n  ③ rrf 融合（ES 8.14+ 原生支持，这里手动融合，效果一样）"));
rrf([await esKw(Q, 20), await esKnn(Q, 20)], { topK: 3 }).forEach((r, i) =>
  console.log(`     ${i + 1}. ${r.score.toFixed(4)}  ${r.doc.title}`));

const esResults = [
  await evaluate("ES match（现状）", async (q) => (await esKw(q, 5)).map((r) => r.id), QUERIES),
  await evaluate("ES knn（加向量）", async (q) => (await esKnn(q, 5)).map((r) => r.id), QUERIES),
  await evaluate("ES rrf（混合）", async (q) => rrf([await esKw(q, 20), await esKnn(q, 20)], { topK: 5 }).map((r) => r.id), QUERIES),
];
console.log("");
report(esResults, P);
console.log(dim(`  ${es.mode === "mini" ? "（跑在 MiniES 模拟器上；真 ES 上把 knn/rrf 换成上面那两段 DSL，结果结构完全一样）" : "（跑在真 Elasticsearch 上）"}`));

// ─────────────────────────────────────────────────────────────
step(5, "三种共存架构");

console.log(`
  ${bold(cyan("方案 A · 单库：把向量放进 ES"))}
  ${dim("┌────────────┐        ┌──────────────────────────┐")}
  ${dim("│  你的应用   │ ─────→ │  Elasticsearch            │")}
  ${dim("└────────────┘        │   text 字段 → BM25        │")}
  ${dim("                      │   dense_vector → kNN      │")}
  ${dim("                      │   rrf retriever 一次融合   │")}
  ${dim("                      └──────────────────────────┘")}
    ${green("优点")}：一套系统、一次查询、过滤和权限只写一遍、没有同步问题
    ${red("缺点")}：向量能力不如专用库丰富；向量占 ES 堆内存；ES 要 8.14+
    ${bold("适合")}：${bold("绝大多数已经重度依赖 ES 的团队 —— 这应该是你的默认选项")}

  ${bold(cyan("方案 B · 双库：ES 管关键词，向量库管语义"))}
  ${dim("┌────────────┐   ┌→ Elasticsearch  ─┐")}
  ${dim("│  你的应用   │ ──┤                  ├→ 应用层 RRF 融合 → 重排")}
  ${dim("└────────────┘   └→ 向量库(Qdrant…) ─┘")}
    ${green("优点")}：各用各的最强项；向量侧能独立扩容、独立换模型
    ${red("缺点")}：${bold("两套系统、两条同步链路、两份过滤逻辑")}、跨库一致性、两次网络往返
    ${bold("适合")}：向量规模上亿、或对向量特性（多向量、稀疏+稠密混合）有硬需求

  ${bold(cyan("方案 C · 分层：ES 宽召回，向量只做重排"))}
  ${dim("┌────────────┐    ┌→ ES 召回 100 条 →┐")}
  ${dim("│  你的应用   │ ───┤                   ├→ 用向量/cross-encoder 重排 → top 5")}
  ${dim("└────────────┘    └───────────────────┘")}
    ${green("优点")}：${bold("不用给全量数据建向量索引")} —— 只对召回的 100 条现算或查缓存，${bold("成本最低")}
    ${red("缺点")}：ES 召回不到的东西，重排也救不回来（${dim("第 00 课那句「召回要宽」")}）
    ${bold("适合")}：${bold("预算有限、想先试水的团队 —— 也是最容易两周内上线的方案")}`);

table(
  ["", "方案 A 单库", "方案 B 双库", "方案 C 分层重排"],
  [
    ["改动量", green("小"), red("大"), green(bold("最小"))],
    ["新增组件", green("无"), red("向量库"), "重排服务（或直接调 API）"],
    ["全量向量化成本", red("要"), red("要"), green(bold("不要"))],
    ["数据一致性", green("天然一致"), red("要做同步"), green("天然一致")],
    ["能不能提升召回", green("能"), green("能"), red(bold("不能 —— 只改排序"))],
    ["查询延迟", "一次往返", "两次往返 + 融合", "一次往返 + 重排"],
    ["ES 版本要求", "8.14+ 最舒服", "任意", "任意"],
    ["回滚难度", green("改一行查询"), red("要停双写、清数据"), green("关掉重排即可")],
  ],
);
console.log(green(`
  ⭐ ${bold("一条务实的路线：C → A → B。")}
     ${dim("先用 C 两周内验证「语义这一路到底有没有用、值不值」；")}
     ${dim("确认有用了，再升级到 A 把召回也补上；")}
     ${dim("真的撞到 ES 向量能力的天花板了，才考虑 B。")}
     ${red("直接从 B 开始，是我见过失败率最高的路径。")}`));

// ─────────────────────────────────────────────────────────────
step(6, "迁移怎么做才不出事");

console.log(`
  ${bold("① 影子索引")}    建 ${cyan("docs-v2")}（带向量），别名先不切，${bold("线上流量完全不受影响")}
  ${bold("② 双写")}        新数据同时写 v1 和 v2；${dim("老数据用 _reindex + 批量嵌入回填")}
  ${bold("③ 离线评测")}    ${bold("用第 03 课那套评测集，在 v2 上跑一遍")} —— ${red("这一步不做就往下走，等于闭着眼睛上线")}
  ${bold("④ 影子流量")}    线上查询同时打到 v1 和 v2，${bold("只用 v1 的结果")}，把两边结果记下来离线对比
  ${bold("⑤ 灰度")}        1% → 5% → 20% → 100%，每一档观察点击率 / 无结果率 / 延迟
  ${bold("⑥ 切换")}        原子切别名（第 07 课）
  ${bold("⑦ 留后路")}      ${bold("v1 至少留两周")}，回滚就是把别名切回去 —— 一条命令

  ${yellow(bold("其中 ④ 影子流量是最被低估的一步："))}
  ${dim("它能在零风险的情况下告诉你「新方案在真实查询分布上表现如何」——")}
  ${dim("而真实查询分布，永远和你手写的评测集不一样。")}`);

// ─────────────────────────────────────────────────────────────
step(7, "向量的一致性：比你想的麻烦");

table(
  ["问题", "为什么麻烦", "怎么办"],
  [
    ["文档改了要重算向量", "嵌入是花钱的 API 调用", bold("存 content_hash，只有文本真变了才重算")],
    ["嵌入服务挂了", "文档写进去了但没向量 → 语义召回漏它", bold("向量入队异步补，并加「缺向量」监控")],
    ["换嵌入模型", red("全量重算 + 全量重灌"), "走影子索引流程，别原地改"],
    ["新旧向量混在一个索引", red(bold("灾难 —— 不同模型的向量根本不在一个空间")), bold("绝对不要。要换就整索引换")],
    ["删除文档", "向量库里的残留会被检索到", "删除走同一条链路，或用 tombstone 定期清理"],
  ],
);
console.log(red(`
  ${bold("第 4 行值得单独拿出来说：")}
  「我们先给新文档用新模型，老文档慢慢换」—— ${bold("这个想法每隔一段时间就会有人提，它是错的。")}
  不同模型产出的向量在不同的空间里，余弦相似度${bold("毫无意义")}，
  ${red("检索结果会变成一半正常一半随机，而且不会报任何错。")}`));

// ─────────────────────────────────────────────────────────────
step(8, "算一笔账");

const scenarios = [
  ["10 万条文档（内部知识库）", 1e5],
  ["500 万条（中型电商商品）", 5e6],
  ["1 亿条（日志 / 大平台）", 1e8],
];
table(
  ["规模", "首次嵌入费用*", "向量存储（1024 维 f32）", "+HNSW 索引", "建议方案"],
  scenarios.map(([name, n]) => {
    const tokens = n * 300;                     // 每条约 300 token
    const cost = (tokens / 1e6) * 0.05;         // 约 $0.05 / 百万 token（开源模型自建更便宜）
    const gb = (n * 1024 * 4) / 1024 ** 3;
    return [
      name,
      cost < 1 ? green("< $1") : `$${cost.toFixed(0)}`,
      `${gb.toFixed(1)} GB`,
      `${(gb * 2.5).toFixed(1)} GB`,
      n <= 1e6 ? green("方案 A，随便上") : n <= 1e7 ? cyan("A 或 C，先评测") : yellow("C 起步，或 B"),
    ];
  }),
);
console.log(dim(`  * 按每条约 300 token、$0.05/百万 token 估算；自建开源模型（bge-m3）只有电费和 GPU 时间。
    真正的大头往往不是首次嵌入，而是${bold("增量更新的长期成本")}和${bold("内存")} —— 别只算第一笔。`));

// ─────────────────────────────────────────────────────────────
step(9, "别做这五件事");

console.log(`
  ${red("✗ ① 把 ES 拆掉换成向量库。")}
     ${dim("你会失去：精确匹配、聚合分面、结构化过滤、成熟运维体系。第 10 课那张盲区表还在那儿。")}

  ${red("✗ ② 没有评测就开始改。")}
     ${dim("「上了向量感觉好了一些」不是结论。第 03 课。")}

  ${red("✗ ③ 一上来就给全量历史数据做嵌入。")}
     ${dim("先用方案 C 或者只嵌入热门的 10% 验证价值。")}

  ${red("✗ ④ 把权限过滤挪到重排层或提示词里。")}
     ${dim("硬约束必须在召回层。第 11/12 课都强调过。")}

  ${red("✗ ⑤ 为了「上 RAG」而上 RAG。")}
     ${dim("如果用户要的是「一个能点进去看的结果列表」，那就给列表 —— 生成式回答不总是更好。")}

  ${green(bold("✓ 该做的只有一件：把你的真实查询捞 200 条出来，标好答案，然后让数据说话。"))}`);

outro([
  "「转 RAG」不是「换掉 ES」—— ES 本来就是 RAG 里的 R",
  "一半的「搜索不好用」根本不需要向量，先做完便宜的手段",
  "ES 8.14+ 自带 dense_vector + knn + rrf retriever，很可能不用引入新组件",
  "三种共存架构：A 单库（默认）、B 双库（规模够大再说）、C 分层重排（最容易上线）",
  "务实路线：C → A → B，直接从 B 开始失败率最高",
  "迁移七步，其中「影子流量」最被低估",
  "绝对不要让两个模型的向量混在同一个索引里",
], "14");
