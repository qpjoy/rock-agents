// 第 08 课 · PostgreSQL 全文检索：很多团队其实不需要 ES
// 运行：npm run lesson 08
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, query } from "../../lib/pretty.js";
import { ALL, DOCS, QUERIES } from "../../lib/corpus.js";
import { getPG, runSQL, toTsvector, tsRank, tsMatch, similarity, trigrams } from "../../lib/pg.js";
import { analyze } from "../../lib/text.js";
import { evaluate, report } from "../../lib/metrics.js";
import * as P from "../../lib/pretty.js";

banner("🐘", "PostgreSQL 全文检索");

const pg = getPG();
console.log(dim(`  模式：${pg.mode === "real" ? "真实 PostgreSQL" : "打印 SQL + JS 等价模拟"}\n`));

// ─────────────────────────────────────────────────────────────
step(1, "先问一个问题：你真的需要 ES 吗？");

console.log(`
  很多团队的搜索需求其实是这样的：

    ${dim("· 几万到几百万条数据")}
    ${dim("· 要按关键词搜标题和正文")}
    ${dim("· 要能按价格、状态、时间过滤和排序")}
    ${dim("· 要一点点模糊匹配和拼写容错")}
    ${dim("· 数据本来就在 PostgreSQL 里")}

  ${bold("这些 PostgreSQL 全都能做。")}而引入 ES 意味着你要额外承担：
    ${red("① 一套要运维的集群")}（第 07 课那七个监控指标）
    ${red("② 一条会出问题的同步链路")}（双写不一致、binlog 延迟、重建索引）
    ${red("③ 两份数据的一致性心智负担")}${dim("（「为什么列表页有这条、搜索搜不到？」）")}

  ${green("本课的目标不是教你放弃 ES，而是让你在选型会上能说清楚这笔账。")}`);

// ─────────────────────────────────────────────────────────────
step(2, "PostgreSQL 的三条检索路线");

table(
  ["路线", "扩展", "解决什么", "索引类型"],
  [
    [bold("全文检索 tsvector"), "内置", "分词后的关键词检索 + 相关性排序", "GIN"],
    [bold("模糊匹配 pg_trgm"), "CREATE EXTENSION", "拼写容错、ILIKE 加速、相似度", "GIN / GiST"],
    [bold("向量检索 pgvector"), "CREATE EXTENSION", "语义相似（下一课）", "HNSW / IVFFlat"],
  ],
);
console.log(dim("  三条路线可以在同一张表、同一条 SQL 里组合使用 —— 这是 PG 相比 ES 最舒服的地方。\n"));

// ─────────────────────────────────────────────────────────────
step(3, "全文检索：tsvector / tsquery / GIN");

runSQL(pg, `
-- 建表时直接加一个生成列，PG 会自动维护它
CREATE TABLE docs (
  id       text PRIMARY KEY,
  title    text NOT NULL,
  body     text NOT NULL,
  category text,
  price    integer,
  tsv      tsvector GENERATED ALWAYS AS (
             setweight(to_tsvector('simple', title), 'A') ||
             setweight(to_tsvector('simple', body),  'B')
           ) STORED
);

CREATE INDEX docs_tsv_idx ON docs USING GIN (tsv);   -- ← 倒排索引，就是它让检索变快
`);

console.log(`
  ${bold("三个关键点：")}

  ① ${cyan("GENERATED ALWAYS AS ... STORED")}
     生成列，插入/更新时 PG 自动重算 tsvector。${green("不用写触发器，不会忘记更新。")}

  ② ${cyan("setweight(..., 'A')")}
     PG 的字段加权只有四档 ${bold("A > B > C > D")}（默认权重 1, 0.4, 0.2, 0.1）。
     标题给 A、正文给 B —— 这就是第 02 课那个 ${dim("title^3")}。

  ③ ${cyan("USING GIN")}
     GIN 就是倒排索引。${dim("GiST 也能建但更适合模糊/几何，全文检索用 GIN。")}`);

const tsv = toTsvector(DOCS[1].text);
console.log(bold(`\n  《${DOCS[1].title}》的 tsvector（前 8 个词位）：`));
console.log("    " + [...tsv].slice(0, 8).map(([t, pos]) => `${cyan(t)}:${pos.join(",")}`).join("  "));
console.log(dim("    格式是 词位:出现位置 —— 和第 01 课的倒排链是同一个东西"));

runSQL(pg, `
SELECT id, title, ts_rank(tsv, q) AS rank
FROM   docs, to_tsquery('simple', '滤网 & 更换') q
WHERE  tsv @@ q                      -- @@ 就是「匹配」
ORDER  BY rank DESC
LIMIT  5;
`, () => {
  const terms = analyze("滤网 更换");
  return ALL.map((d) => ({ id: d.id, title: d.title, tsv: toTsvector(d.body) }))
    .filter((r) => tsMatch(r.tsv, terms.join(" & ")))
    .map((r) => ({ ...r, rank: tsRank(r.tsv, terms) }))
    .sort((a, b) => b.rank - a.rank).slice(0, 5);
}).rows.forEach((r, i) => console.log(`  ${dim(String(i + 1))}. ${Number(r.rank).toFixed(4)}  ${r.title}`));

table(
  ["tsquery 写法", "含义"],
  [
    ["`滤网 & 更换`", "AND"],
    ["`滤网 | 滤芯`", "OR"],
    ["`滤网 & !耗材`", "NOT"],
    ["`滤网 <-> 更换`", "短语（必须相邻）"],
    ["`滤网 <3> 更换`", "距离 3 以内（相当于 ES 的 slop）"],
    ["plainto_tsquery('a b')", "把用户输入的自然语言全部按 AND 连接"],
    [bold("websearch_to_tsquery"), bold('支持 "引号短语" 和 -排除，最接近搜索框的直觉')],
  ],
);
tip("面向用户的搜索框请用 websearch_to_tsquery —— 它不会因为用户输入一个引号就报语法错误。");

// ─────────────────────────────────────────────────────────────
step(4, "⚠️ 中文的头号坑：PG 内置词典根本不切中文");

console.log(`
  ${red("这是中文项目用 PG 全文检索时 90% 的坑所在。")}

  PG 自带的词典（simple / english / …）分词靠的是${bold("空格和标点")}。
  喂给它一句中文，它会原样吐回来：`);
code(`SELECT to_tsvector('simple', '滤网多久换一次');
-- → '滤网多久换一次':1          ← 整句变成了一个词位！
--
SELECT to_tsvector('simple', '滤网多久换一次') @@ to_tsquery('simple', '滤网');
-- → false                      ← 所以什么都搜不到`, "在真 PG 上跑一下就知道了");

console.log(`
  ${bold("三条出路：")}`);
table(
  ["方案", "怎么做", "优点", "缺点"],
  [
    [bold("zhparser"), "装 C 扩展（基于 SCWS）", "真分词，效果好", red("要在 PG 服务器上装扩展，云数据库不一定支持")],
    [bold("pg_jieba"), "装 C 扩展（基于结巴）", "真分词，词库好维护", red("同上")],
    [bold("应用层分词"), "在代码里切好词，写成空格分隔的字符串存进另一列", green("零扩展、云数据库也能用、分词器随便换"), "多一列，多一步"],
    ["pg_bigram / 自己造二元组", "应用层切二元组存进去", "同上，且是第 01 课那套", "索引变大"],
  ],
);
console.log(green(`
  ⭐ ${bold("「应用层分词」这条路被严重低估了。")}
     你在 Node / Python 里用现成的分词库切好词，拼成 ${cyan('"滤网 多久 更换 一次"')} 存进一个 text 列，
     再对它 ${cyan("to_tsvector('simple', ...)")} —— PG 按空格切，正好切成你想要的词。
     ${dim("分词器随时能换（不用改数据库），云 RDS 也能用，而且和第 01 课学的东西完全对得上。")}`));

// ─────────────────────────────────────────────────────────────
step(5, "pg_trgm：拼写容错和 ILIKE 加速");

runSQL(pg, `
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 三元组索引：既能加速 ILIKE '%xxx%'，也能做相似度检索
CREATE INDEX docs_title_trgm ON docs USING GIN (title gin_trgm_ops);

SELECT title, similarity(title, 'RK810 滤网') AS sim
FROM   docs
WHERE  title % 'RK810 滤网'          -- % 是「相似」操作符，阈值默认 0.3
ORDER  BY sim DESC LIMIT 5;
`);

console.log(bold("  三元组是怎么切的："));
console.log(`    "rk-810" → ${[...trigrams("rk-810")].map((g) => cyan(`"${g}"`)).join(" ")}`);
console.log(dim(`    （前后补空格再每 3 个字符切一刀）\n`));

table(
  ["a", "b", "similarity", "说明"],
  [
    ["rk810", "rk-810", similarity("rk810", "rk-810").toFixed(3), green("拼写差异照样能匹配")],
    ["滤网", "滤芯", similarity("滤网", "滤芯").toFixed(3), yellow("中文三元组效果一般")],
    ["扫地机", "扫地机器人", similarity("扫地机", "扫地机器人").toFixed(3), "前缀关系"],
    ["滤网", "保修", similarity("滤网", "保修").toFixed(3), dim("完全无关")],
  ],
);
console.log(`
  ${bold("pg_trgm 最被低估的用途：")}${green("让 ILIKE '%关键词%' 走索引。")}
  ${dim("建了 gin_trgm_ops 索引之后，PG 的查询计划器会自动用它来加速 ILIKE ——")}
  ${dim("对「只有几十万行、就想模糊搜一下」的场景，这一行 CREATE INDEX 常常就够了，第 00 课那个「别急着上 ES」的结论在这里落地。")}

  ${red("中文注意")}：三元组对中文效果比英文差不少（中文信息密度高，3 个字已经是一个词组了）。
  ${dim("中文更适合把 pg_trgm 用在「型号、编号、人名」这类短串上做容错。")}`);

// ─────────────────────────────────────────────────────────────
step(6, "组合起来：一条 SQL 搞定「搜索 + 过滤 + 排序 + 分页」");

runSQL(pg, `
SELECT d.id, d.title, d.price,
       ts_rank(d.tsv, q) * 2                       AS text_score,
       similarity(d.title, :kw)                    AS fuzzy_score,
       ts_rank(d.tsv, q) * 2 + similarity(d.title, :kw) AS score
FROM   docs d, websearch_to_tsquery('simple', :kw) q
WHERE  (d.tsv @@ q OR d.title % :kw)               -- 全文 或 模糊，任一命中
  AND  d.category = '扫地机器人'                    -- 结构化过滤，走 B-tree
  AND  d.price <= 2500
ORDER  BY score DESC
LIMIT  10 OFFSET 0;
`);

console.log(`
  ${bold("对比一下同样的需求在 ES + 数据库双写方案里要做什么：")}
    ${dim("① 在 ES 里查一遍，拿到 id 列表")}
    ${dim("② 回数据库按 id 查详情（因为价格库存以数据库为准）")}
    ${dim("③ 处理「ES 有但数据库已删」的不一致")}
    ${dim("④ 维护同步链路")}

  ${green("PG 方案：一条 SQL，一次往返，强一致，还能放进事务里。")}`);

// ─────────────────────────────────────────────────────────────
step(7, "实测：PG 的三种检索方式打个分");

const results = [
  await evaluate("tsvector（应用层分词）", (q) => {
    const terms = analyze(q);
    return ALL.map((d) => ({ id: d.id, tsv: toTsvector(d.body) }))
      .map((r) => ({ id: r.id, rank: tsRank(r.tsv, terms) }))
      .filter((r) => r.rank > 0).sort((a, b) => b.rank - a.rank).slice(0, 5).map((r) => r.id);
  }, QUERIES),
  await evaluate("pg_trgm 相似度", (q) =>
    ALL.map((d) => ({ id: d.id, s: similarity(d.body.slice(0, 120), q) }))
      .sort((a, b) => b.s - a.s).slice(0, 5).map((r) => r.id), QUERIES),
  await evaluate("两者取并集（RRF 融合）", (q) => {
    const terms = analyze(q);
    const a = ALL.map((d) => ({ id: d.id, s: tsRank(toTsvector(d.body), terms) }))
      .filter((r) => r.s > 0).sort((x, y) => y.s - x.s).slice(0, 10);
    const b = ALL.map((d) => ({ id: d.id, s: similarity(d.body.slice(0, 120), q) }))
      .sort((x, y) => y.s - x.s).slice(0, 10);
    const t = new Map();
    [a, b].forEach((list) => list.forEach((r, i) => t.set(r.id, (t.get(r.id) ?? 0) + 1 / (60 + i + 1))));
    return [...t].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([id]) => id);
  }, QUERIES),
];
report(results, P);
console.log(dim(`
  ${bold("tsvector 这一路的分数，和第 03 课的 BM25 基线在同一个水平线上")} ——
  因为它们做的是同一件事：分词 + 倒排 + 相关性打分。${bold("PG 不是「弱化版 ES」，它就是一个全文检索引擎。")}
  差别在工程能力（分布式、聚合、生态），不在检索原理。`));

// ─────────────────────────────────────────────────────────────
step(8, "什么时候 PG 够用，什么时候该上 ES");

table(
  ["信号", "选 PG", "选 ES"],
  [
    ["数据量", green("< 1000 万行"), "上亿，且要横向扩"],
    ["写入量", green("普通 OLTP"), "每秒几万条日志"],
    ["查询 QPS", green("< 几百"), "几千以上，需要副本扛读"],
    ["聚合需求", "简单 group by", "复杂多维分面、实时统计"],
    ["数据来源", green(bold("本来就在 PG 里")), "多源汇聚"],
    ["一致性要求", green(bold("要强一致 / 要事务")), "能接受最终一致"],
    ["中文分词", "要装扩展或应用层分词", green("IK 插件成熟")],
    ["团队规模", green(bold("没有专职运维")), "有 SRE / DBA"],
    ["其他能力", "要 join、要外键", "要 ILM、冷热分层、跨集群"],
  ],
);
console.log(yellow(`
  ⭐ 一条实用的经验：${bold("先用 PG 做到「不行」为止，再换 ES。")}
     「不行」是可以量出来的 —— 慢查询日志、p99 延迟、CPU 水位。
     ${dim("凭「以后数据会很大」就上 ES，是我见过最常见的过度设计。")}

  ${green("而且这两者不是二选一")} —— 第 13 课会讲第三种可能：${bold("PG 存真相，ES 做检索，向量库做语义")}，
  各司其职。`));

outro([
  "PG 的三条路：tsvector 全文、pg_trgm 模糊、pgvector 语义",
  "生成列 + GIN 索引 = 零维护成本的全文检索",
  "中文的头号坑：PG 内置词典不切中文 —— 应用层分词是被低估的解法",
  "pg_trgm 能让 ILIKE '%x%' 走索引，一行 CREATE INDEX 常常就够了",
  "一条 SQL 搞定搜索+过滤+排序，强一致、可事务、无同步延迟",
  "先用 PG 做到「不行」为止，再换 ES —— 「不行」是能量出来的",
], "09");
