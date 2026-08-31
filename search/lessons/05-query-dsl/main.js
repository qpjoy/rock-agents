// 第 05 课 · Query DSL 与 mapping 的坑
// 运行：npm run lesson 05
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, query } from "../../lib/pretty.js";
import { ALL } from "../../lib/corpus.js";
import { getES, printHits } from "../../lib/es.js";
import * as P from "../../lib/pretty.js";

banner("🔧", "Query DSL 与 mapping 的坑");

const es = await getES();
const INDEX = "rock-05";
await es.createIndex(INDEX, {
  mappings: {
    properties: {
      title: { type: "text" }, body: { type: "text" },
      type: { type: "keyword" }, category: { type: "keyword" }, brand: { type: "keyword" },
      price: { type: "integer" }, rating: { type: "float" }, stock: { type: "integer" },
      updated: { type: "date" },
    },
  },
  settings: { number_of_shards: 1 },
});
await es.bulk(INDEX, ALL);
console.log(dim(`  索引就绪：${ALL.length} 条\n`));

const ids = (r) => r.hits.hits.map((h) => h._id).join(" ") || red("（空）");

// ─────────────────────────────────────────────────────────────
step(1, "ES 第一大坑：term 查 text 字段，查不到");

code(`{ "query": { "term":  { "category": "扫地机器人" } } }    ← category 是 keyword
{ "query": { "term":  { "body":     "扫地机器人" } } }    ← body 是 text
{ "query": { "match": { "body":     "扫地机器人" } } }`, "三个查询，只差一点点");

const t1 = await es.search(INDEX, { query: { term: { category: "扫地机器人" } }, size: 5 });
const t2 = await es.search(INDEX, { query: { term: { body: "扫地机器人" } }, size: 5 });
const t3 = await es.search(INDEX, { query: { match: { body: "扫地机器人" } }, size: 5 });
table(
  ["查询", "字段类型", "走分析器吗", "结果"],
  [
    ["term  category", "keyword", red("不走"), green(`${t1.hits.hits.length} 条`) + dim("  ✓ 正确用法")],
    ["term  body", "text", red("不走"), (t2.hits.hits.length ? green(t2.hits.hits.length + " 条") : red("0 条")) + dim("  ← 就是这个坑")],
    ["match body", "text", green("走"), green(`${t3.hits.hits.length} 条`) + dim("  ✓ 正确用法")],
  ],
);
console.log(`
  ${bold("原因")}：${cyan("term 不走分析器")}，它拿你给的字符串原样去词典里找。
  而 body 是 text 字段，索引时被切成了 ${dim("扫地 / 地机 / 机器 / 器人")}……
  词典里压根没有「扫地机器人」这个 key。

  ${bold("记住这条对照表：")}`);
table(
  ["你想做什么", "字段该是", "查询该用"],
  [
    ["全文检索（分词匹配）", "text", green("match / match_phrase / multi_match")],
    ["精确匹配（状态、类目、ID）", "keyword", green("term / terms")],
    ["排序 / 聚合 / 去重", "keyword 或数值", green("sort / aggs")],
    ["两样都要", bold("同时建两个：title + title.keyword"), "各用各的"],
  ],
);
console.log(dim(`
  最后一行就是 ES 的 ${bold("multi-field")}：一个字段同时索引成 text 和 keyword，
  这也是为什么 ES 默认给字符串字段生成 ${cyan("xxx")} 和 ${cyan("xxx.keyword")} 两份。`));

// ─────────────────────────────────────────────────────────────
step(2, "bool：四个子句，四种语义");

table(
  ["子句", "必须命中吗", "参与打分吗", "能被缓存吗", "什么时候用"],
  [
    [green("must"), "是", green("是"), red("否"), "用户的搜索词"],
    [cyan("filter"), "是", red("否"), green("是"), bold("状态、类目、价格区间、权限 —— 一切「非黑即白」的条件")],
    [yellow("should"), "不一定", green("是"), red("否"), "加分项（命中了更好）"],
    [red("must_not"), "不能命中", red("否"), green("是"), "排除（下架商品、已删除）"],
  ],
);

const withMust = await es.search(INDEX, {
  query: { bool: { must: [{ match: { body: "扫地机器人" } }, { term: { type: "product" } }] } }, size: 3,
});
const withFilter = await es.search(INDEX, {
  query: { bool: { must: [{ match: { body: "扫地机器人" } }], filter: [{ term: { type: "product" } }] } }, size: 3,
});
console.log(`
  ${bold("同样的条件，放 must 和放 filter 的区别：")}
    must   下的 term  → 第一名得分 ${bold(withMust.hits.hits[0]?._score.toFixed(3))}
    filter 下的 term  → 第一名得分 ${bold(withFilter.hits.hits[0]?._score.toFixed(3))}
    ${dim("结果集完全一样，但 filter 不给分 —— 分数只由用户真正搜的那个词决定，更干净。")}`);

console.log(green(`
  ⭐ 性能上这条更重要：${bold("filter 的结果可以被 ES 缓存成 bitset 复用。")}
     「type=product」这种条件在你的系统里每秒可能被查几千次，
     从 must 挪到 filter，往往是一次${bold("零风险、见效最快")}的优化。`));

// ─────────────────────────────────────────────────────────────
step(3, "常用查询类型速查");

const demos = [
  ["match", { match: { body: "滤网更换" } }, "分词后 OR 匹配，最常用"],
  ["match + and", { match: { body: { query: "滤网 耗材", operator: "and" } } }, "所有词都要有"],
  ["match_phrase", { match_phrase: { body: "自清洁基站" } }, "必须相邻（第 01 课那个 slop）"],
  ["multi_match", { multi_match: { query: "滤网", fields: ["title^3", "body"] } }, "多字段 + 加权"],
  ["term", { term: { brand: "石头电器" } }, "精确匹配 keyword"],
  ["terms", { terms: { category: ["耗材", "配件"] } }, "IN (...)"],
  ["range", { range: { price: { gte: 1000, lte: 2500 } } }, "区间，走 BKD 树"],
  ["exists", { exists: { field: "price" } }, "字段存在（不是 null）"],
  ["prefix", { prefix: { title: "RK-8" } }, dim("前缀，慢！生产用 edge_ngram 代替")],
  ["fuzzy", { fuzzy: { body: { value: "滤网", fuzziness: 1 } } }, "编辑距离容错"],
];
for (const [name, q, note] of demos) {
  const r = await es.search(INDEX, { query: q, size: 3 });
  console.log(`  ${cyan(name.padEnd(14))} ${String(r.hits.total.value).padStart(3)} 条  ${dim(ids(r).slice(0, 26).padEnd(28))} ${dim(note)}`);
}

// ─────────────────────────────────────────────────────────────
step(4, "组合实战：一个真实的商品搜索请求");

const real = {
  query: {
    bool: {
      must: [{ multi_match: { query: "扫地机器人", fields: ["title^3", "body"] } }],
      filter: [
        { term: { type: "product" } },
        { range: { price: { lte: 2500 } } },
        { range: { stock: { gt: 0 } } },
      ],
      must_not: [{ term: { brand: "极风" } }],
      should: [{ term: { brand: "石头电器" } }],
    },
  },
  aggs: {
    按类目: { terms: { field: "category", size: 5 } },
    价格分布: { range: { field: "price", ranges: [{ to: 1500 }, { from: 1500, to: 3000 }, { from: 3000 }] } },
    价格统计: { stats: { field: "price" } },
  },
  sort: [{ _score: { order: "desc" } }],
  size: 5,
  highlight: { fields: { body: {} } },
};
code(`{
  "query": { "bool": {
    "must":     [ { "multi_match": { "query": "扫地机器人", "fields": ["title^3", "body"] } } ],
    "filter":   [ { "term":  { "type": "product" } },
                  { "range": { "price": { "lte": 2500 } } },
                  { "range": { "stock": { "gt": 0 } } } ],
    "must_not": [ { "term":  { "brand": "极风" } } ],
    "should":   [ { "term":  { "brand": "石头电器" } } ]
  } },
  "aggs": {
    "按类目":   { "terms": { "field": "category", "size": 5 } },
    "价格分布": { "range": { "field": "price",
                            "ranges": [ { "to": 1500 }, { "from": 1500, "to": 3000 }, { "from": 3000 } ] } },
    "价格统计": { "stats": { "field": "price" } }
  },
  "sort": [ { "_score": { "order": "desc" } } ],
  "size": 5,
  "highlight": { "fields": { "body": {} } }
}`, "POST /rock-05/_search");
console.log(dim(`  翻译成人话：${bold("搜「扫地机器人」")}，${bold("限定")}商品、2500 以内、有货，${bold("排除")}极风品牌，石头电器${bold("加分")}\n`));
const rr = await es.search(INDEX, real);
printHits(rr, P);

console.log(bold("\n  顺便把左侧筛选面板（facets）也一次算出来了："));
for (const [name, agg] of Object.entries(rr.aggregations ?? {})) {
  if (agg.buckets) console.log(`    ${cyan(name)}: ${agg.buckets.map((b) => `${b.key}(${b.doc_count})`).join("  ")}`);
  else console.log(`    ${cyan(name)}: 最低 ${agg.min} / 最高 ${agg.max} / 平均 ${agg.avg?.toFixed(0)}`);
}
tip("聚合和检索是同一个请求算出来的 —— 这是 ES 相比「数据库 + 搜索引擎」双写方案最大的优势之一。");

// ─────────────────────────────────────────────────────────────
step(5, "中文分析器要在 mapping 里配");

code(`PUT /my-index
{
  "settings": {
    "analysis": {
      "analyzer": {
        "my_cn": {
          "tokenizer": "ik_max_word",       // 装了 IK 插件才有
          "filter": ["lowercase", "my_syn"]
        }
      },
      "filter": {
        "my_syn": { "type": "synonym_graph", "synonyms": ["滤芯, 滤网", "wifi, 路由器, 无线"] }
      }
    }
  },
  "mappings": {
    "properties": {
      "title": {
        "type": "text",
        "analyzer": "my_cn",                 // 建索引时用
        "search_analyzer": "my_cn",          // 查询时用（可以不同！）
        "fields": { "keyword": { "type": "keyword", "ignore_above": 256 } }
      }
    }
  }
}`, "真 ES 的写法");

console.log(`
  ${bold("三个必须知道的点：")}

  ① ${cyan("analyzer")} 和 ${cyan("search_analyzer")} 可以不同 —— 这不是 bug，是常规操作。
     典型用法：索引侧 ${bold("ik_max_word")}（切得细，召回高），查询侧 ${bold("ik_smart")}（切得粗，精度高）。

  ② ${cyan("synonym_graph")} 放在 ${bold("查询侧")}最灵活：改词表不用重建索引。
     ${dim("放索引侧的话，每次改同义词都要 reindex 全量数据。")}

  ③ 用 ${cyan("_analyze")} API 随时验证你的分析器切成了什么：`);
code(`GET /my-index/_analyze
{ "analyzer": "my_cn", "text": "RK-810 的滤网多久换一次" }`, "调试神器");
console.log(dim(`
  ${bold("「为什么搜不到」的排查第一步，永远是先跑一遍 _analyze")} ——
  看看索引侧和查询侧到底切出了什么。第 01 课那个 bug，用它 30 秒就能定位。`));

// ─────────────────────────────────────────────────────────────
step(6, "十个常见坑，对照检查一遍");

table(
  ["坑", "症状", "解法"],
  [
    ["term 查 text 字段", "0 条结果", "用 match，或查 xxx.keyword"],
    ["没建 mapping 就灌数据", "字段类型被瞎猜", bold("永远显式建 mapping，关掉 dynamic")],
    ["过滤条件放在 must 里", "分数被污染、缓存失效", "挪到 filter"],
    ["用 text 字段排序/聚合", "报错或 OOM", "加 .keyword 子字段"],
    ["prefix / wildcard 前导通配", "慢到超时", "edge_ngram 或 reverse 索引"],
    ["from + size 深分页", "10000 条之后报错", "search_after（第 06 课）"],
    ["copy_to + 加权同时用", "重复计分，排序变差", bold("第 02 课那个坑")],
    ["索引侧配同义词", "改词表要重建全量", "挪到 search_analyzer"],
    ["把 ES 当唯一数据源", "丢数据没法恢复", "ES 只做索引，真相在数据库里"],
    ["ignore_above 忘了设", "超长字符串撑爆 keyword", "keyword 加 ignore_above: 256"],
  ],
);

outro([
  "term 不走分析器 —— 这是 ES 第一大坑",
  "text 用 match，keyword 用 term，两样都要就建 multi-field",
  "过滤条件放 filter：分数干净 + 能缓存，零风险的性能优化",
  "检索和聚合是同一个请求算出来的",
  "analyzer 和 search_analyzer 可以不同，同义词放查询侧",
  "「搜不到」的排查第一步永远是 _analyze",
], "06");
