// 第 09 课 · pgvector：把向量装进你已经在用的数据库
// 运行：npm run lesson 09
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, query, hit } from "../../lib/pretty.js";
import { ALL, PRODUCTS, titleOf } from "../../lib/corpus.js";
import { getPG, runSQL } from "../../lib/pg.js";
import { getEmbedder, FlatIndex, dot } from "../../lib/vector.js";
import * as P from "../../lib/pretty.js";

banner("🧬", "pgvector：向量装进 PostgreSQL");

const pg = getPG();
const embedder = getEmbedder();
const flat = new FlatIndex(embedder);
await flat.add(ALL);
console.log(dim(`  向量维度：${flat.items[0].vec.length}\n`));

// ─────────────────────────────────────────────────────────────
step(1, "建表：向量就是一个普通的列");

runSQL(pg, `
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE docs ADD COLUMN embedding vector(1024);   -- 维度必须和你的嵌入模型一致

-- 三种距离操作符，选哪个取决于你的模型
--   <->  L2 欧氏距离       <=>  余弦距离       <#>  负内积
SELECT id, title, 1 - (embedding <=> :qv) AS similarity
FROM   docs
ORDER  BY embedding <=> :qv      -- 注意：ORDER BY 距离，不是 ORDER BY 相似度
LIMIT  5;
`);

table(
  ["操作符", "算的是", "什么时候用"],
  [
    ["<->", "L2 欧氏距离", "模型输出没归一化时"],
    [bold("<=>"), "余弦距离 = 1 - 余弦相似度", bold("绝大多数文本嵌入模型用这个")],
    ["<#>", "负内积", "向量已归一化时最快（和余弦等价）"],
  ],
);
console.log(yellow(`
  ⚠️ 两个新手必踩的坑：
     ① ${bold("ORDER BY 的是「距离」，越小越近")} —— 写成 DESC 就全反了，而且不报错
     ② ${bold("vector(1024) 的维度写死在类型里")}，换嵌入模型 = 改表结构 = 重新灌全量向量
        ${dim("→ 所以模型选型要一次到位，或者一开始就为「重灌」设计好流程（第 13 课）")}`));

// ─────────────────────────────────────────────────────────────
step(2, "索引：HNSW 还是 IVFFlat");

runSQL(pg, `
-- HNSW：建得慢、占内存，但查得快、召回高。默认选它。
CREATE INDEX ON docs USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- IVFFlat：建得快、省内存，但要先有数据才能建（要聚类）
CREATE INDEX ON docs USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);          -- 经验值：行数 / 1000，超过百万用 sqrt(行数)

-- 查询时的旋钮（这才是你真正要调的东西）
SET hnsw.ef_search = 100;      -- 默认 40，调大 → 召回高、更慢
SET ivfflat.probes = 10;       -- 默认 1，调大 → 召回高、更慢
`);

table(
  ["", "HNSW", "IVFFlat"],
  [
    ["建索引速度", red("慢"), green("快")],
    ["内存占用", red("大"), green("小")],
    ["查询速度", green("快"), "中"],
    ["召回率", green("高"), "中（很依赖 probes）"],
    ["能否空表建索引", green("能"), red("不能，要先有数据")],
    ["数据频繁增删", green("表现稳定"), red("要定期 REINDEX 重新聚类")],
    ["什么时候选", bold("默认选它"), "内存紧张 / 数据量特别大 / 建索引时间敏感"],
  ],
);
console.log(dim(`
  ${bold("最重要的一句：向量索引是「近似」的（ANN），它会漏。")}
  ef_search / probes 就是「愿意花多少时间换多少召回」这个旋钮 —— 第 10 课会亲手量一遍这条曲线。`));

// ─────────────────────────────────────────────────────────────
step(3, "⚠️ 所有向量库都躲不掉的难题：过滤 + 向量");

console.log(`
  需求很简单：${bold("在 2000 元以内、有货的扫地机器人里，找和「安静的扫地机」最像的 3 个。")}
  但「先过滤还是先检索」，是向量检索里最经典的一个坑。\n`);

const qv = await embedder.embedQuery("安静的扫地机");
const cheap = (d) => d.category === "扫地机器人" && d.price <= 2000 && d.stock > 0;

// post-filter：先向量检索 top-K，再过滤
const K = 3;
const topK = flat.searchVector(qv, K);
const postFiltered = topK.filter((r) => cheap(r.doc));
// pre-filter：先过滤，再在子集里做暴力检索
const preFiltered = flat.searchVector(qv, 3, cheap);

console.log(bold(`  ① post-filter（先向量 top-${K}，再过滤）`));
topK.forEach((r, i) => console.log(`     ${i + 1}. ${r.score.toFixed(3)} ${cheap(r.doc) ? green("✓ 符合过滤条件") : red("✗ 会被扔掉")}  ${dim(r.doc.title)}`));
console.log(`     ${bold("最终只剩")} ${postFiltered.length === 0 ? red("0 条 —— 用户看到一个空页面，而库里明明是有货的") : green(postFiltered.length + " 条")}\n`);

console.log(bold("  ② pre-filter（先过滤，再在子集里找最近的）"));
preFiltered.forEach((r, i) => console.log(`     ${i + 1}. ${r.score.toFixed(3)}  ${dim(r.doc.title)}  ${dim("¥" + r.doc.price)}`));

console.log(`
  ${red("post-filter 的病")}：过滤条件越严格，剩下的越少，${bold("甚至一条不剩")}。
     ${dim("而且你没法预知要取多大的 K 才够 —— 这就是「向量库 + 业务过滤」最常见的线上事故。")}

  ${yellow("pre-filter 的病")}：先过滤出来的子集可能很大，在子集上就没法用 HNSW 索引了（索引是给全表建的），
     ${dim("退化成暴力扫描 → 过滤条件越宽松越慢。")}

  ${green("现代做法：迭代扫描（iterative scan）")}
     边遍历 HNSW 图边应用过滤条件，凑够 k 条为止 —— ${bold("pgvector 0.8+、Milvus、Qdrant、ES 8.x 都支持。")}`);

runSQL(pg, `
SET hnsw.iterative_scan = relaxed_order;   -- pgvector 0.8+：边走图边过滤，不够就继续走
SET hnsw.max_scan_tuples = 20000;          -- 兜底：最多扫这么多，防止过滤太严时无限扫

SELECT id, title, price, embedding <=> :qv AS distance
FROM   docs
WHERE  type = 'product' AND price <= 2500  -- 过滤条件直接写 WHERE，规划器会配合索引
ORDER  BY embedding <=> :qv
LIMIT  3;
`);
console.log(dim(`
  ${bold("选型时一定要问的一个问题：")}这个向量库对「带过滤的向量检索」是怎么做的？
  很多测评只测纯向量召回，而真实业务里${bold("几乎每个查询都带过滤")}（租户、权限、状态、时间）。`));

// ─────────────────────────────────────────────────────────────
step(4, "在 SQL 里做混合检索（RRF）");

runSQL(pg, `
WITH kw AS (                                   -- 第一路：全文检索
  SELECT id, ROW_NUMBER() OVER (ORDER BY ts_rank(tsv, q) DESC) AS rank
  FROM   docs, websearch_to_tsquery('simple', :kw) q
  WHERE  tsv @@ q
  LIMIT  50
),
vec AS (                                       -- 第二路：向量检索
  SELECT id, ROW_NUMBER() OVER (ORDER BY embedding <=> :qv) AS rank
  FROM   docs
  ORDER  BY embedding <=> :qv
  LIMIT  50
)
SELECT  d.id, d.title,
        COALESCE(1.0 / (60 + kw.rank),  0) +   -- RRF：只看排名，不看分数
        COALESCE(1.0 / (60 + vec.rank), 0) AS score
FROM    docs d
LEFT JOIN kw  ON kw.id  = d.id
LEFT JOIN vec ON vec.id = d.id
WHERE   kw.id IS NOT NULL OR vec.id IS NOT NULL
ORDER   BY score DESC
LIMIT   10;
`);
console.log(`
  ${bold("这 20 行 SQL 就是一个完整的混合检索引擎。")}
  两路召回各取 50 条，用 ${cyan("ROW_NUMBER()")} 拿到排名，再用 RRF 融合 —— 第 12 课会详细讲为什么是 ${bold("1/(60+rank)")}。

  ${green("注意它相比「ES + 向量库」方案的三个优势：")}
    ① 一次数据库往返，没有跨服务调用
    ② 过滤条件（租户、权限、上下架）写一遍，两路都生效
    ③ ${bold("在一个事务里")} —— 数据写进去的那一刻，两路检索都能看到它`);

// ─────────────────────────────────────────────────────────────
step(5, "成本：向量到底占多少空间");

const rows = [
  ["OpenAI text-embedding-3-small", 1536, 4],
  ["BAAI/bge-m3", 1024, 4],
  ["bge-m3 + halfvec（半精度）", 1024, 2],
  ["bge-m3 + 二值量化 bit", 1024, 0.125],
];
table(
  ["方案", "维度", "每条大小", "100 万条", "1 亿条"],
  rows.map(([name, d, b]) => {
    const per = d * b;
    return [name, d, `${(per / 1024).toFixed(1)} KB`, `${((per * 1e6) / 1024 ** 3).toFixed(1)} GB`, `${((per * 1e8) / 1024 ** 3).toFixed(0)} GB`];
  }),
);
console.log(`
  ${bold("这还只是原始向量")} —— HNSW 索引本身还要再占 ${bold("1~2 倍")}。
  ${yellow("所以「先把全部历史数据都向量化」这个决定，成本比大多数人预期的高一个量级。")}

  ${green("三条省钱路子：")}
    ${bold("① 降维")}       很多模型支持 Matryoshka 截断（1536 → 512），效果掉一点点，空间省三分之二
    ${bold("② halfvec")}    pgvector 0.7+ 支持半精度，${bold("空间减半、召回几乎不掉")}
    ${bold("③ 二值量化")}   bit 类型 + 汉明距离，先粗排 100 条，再用原始向量精排 ${dim("（第 10 课那个「粗排+精排」套路）")}`);

// ─────────────────────────────────────────────────────────────
step(6, "pgvector 和专用向量库怎么选");

table(
  ["", "pgvector", "专用向量库（Milvus / Qdrant / Weaviate）"],
  [
    ["数据规模", green("千万级以内很舒服"), green("十亿级")],
    ["和业务数据 join", green(bold("原生 SQL join")), red("要在应用层拼")],
    ["事务一致性", green(bold("强一致，一个事务写完就能查")), red("最终一致，要处理同步")],
    ["过滤 + 向量", "0.8+ 支持迭代扫描", green("原生设计，通常更成熟")],
    ["多副本 / 分片", "靠 PG 自己的方案", green("内置")],
    ["运维成本", green(bold("零 —— 你本来就有 PG")), red("多一套系统")],
    ["生态功能", "基础", "多向量、稀疏向量、多租户、GPU 加速…"],
    [bold("适合谁"), bold("绝大多数业务的起点"), "向量是核心业务、规模上亿"],
  ],
);
console.log(yellow(`
  ⭐ ${bold("和第 08 课同一条建议：先用 pgvector 做到「不行」为止。")}
     千万级以内、又要和业务数据一起查的场景，pgvector 几乎总是更划算的选择。
     ${dim("等你真的撞到瓶颈，那时你对自己的检索需求也理解得更清楚了，选专用库才选得准。")}`));

outro([
  "vector(N) 的维度写死在表结构里 —— 换模型要重灌全量",
  "ORDER BY 的是距离（越小越近），写成 DESC 全反且不报错",
  "HNSW 默认选它；IVFFlat 省内存但要先有数据、要定期重建",
  "过滤+向量是所有向量库的老大难：post-filter 会返回空，pre-filter 会退化成暴力扫",
  "20 行 SQL 就能写出一个混合检索引擎（CTE + RRF）",
  "向量存储成本比想象中高一个量级 —— halfvec 是性价比最高的优化",
], "10");
