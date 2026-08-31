// 第 06 课 · 分布式 Elasticsearch：三个会让你线上翻车的细节
// 运行：npm run lesson 06
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, padEndWide } from "../../lib/pretty.js";
import { ALL } from "../../lib/corpus.js";
import { getES } from "../../lib/es.js";
import { MiniES } from "../../lib/mines.js";

banner("🌐", "分布式 Elasticsearch");

const es = await getES();
if (es.mode === "real") {
  console.log(yellow("  注意：你连的是真 ES。本课第 2、4 步会新建不同分片数的索引来做对比实验。\n"));
}

/** 建一个 n 分片的索引，灌同一批数据 */
async function build(n) {
  const client = es.mode === "real" ? es : new MiniES();
  const name = `rock-06-s${n}`;
  await client.createIndex(name, {
    mappings: { properties: { title: { type: "text" }, body: { type: "text" }, category: { type: "keyword" }, type: { type: "keyword" }, price: { type: "integer" } } },
    settings: { number_of_shards: n, number_of_replicas: 0 },
  });
  await client.bulk(name, ALL);
  return { client, name };
}

// ─────────────────────────────────────────────────────────────
step(1, "一次查询到底经历了什么：query_then_fetch 两阶段");

console.log(`
   你发一个 ${bold("size: 10")} 的查询给 3 分片的索引，实际发生的是：

   ${bold("① query 阶段")}
      协调节点 ──┬─→ 分片 0：${dim("我这儿最相关的 10 条是 [id + 分数]")}
                 ├─→ 分片 1：${dim("我这儿最相关的 10 条是 [id + 分数]")}
                 └─→ 分片 2：${dim("我这儿最相关的 10 条是 [id + 分数]")}
                       ${yellow("注意：每个分片都要返回 from + size 条")}

   ${bold("② fetch 阶段")}
      协调节点：把 30 条按分数排序 → 只取最终需要的那 10 条
                 ──→ 回到对应分片，${bold("只对这 10 条")}去取 _source 原文
                 ──→ 拼成结果返回给你

   ${green("为什么要分两阶段？")}因为 _source 很大。先只传 id + 分数（几十字节），
   排完序确定了要哪 10 条，再去取原文 —— 网络传输量能差几个数量级。`);

// ─────────────────────────────────────────────────────────────
step(2, "翻车点一：同一份数据、同一个查询，分片数不同结果不同");

const QUERY = { match: { body: "滤网 保修" } };
console.log(dim(`  查询：{"match": {"body": "滤网 保修"}}\n`));

const rows = [];
let three = null;
for (const n of [1, 3, 6]) {
  const { client, name } = await build(n);
  if (n === 3) three = { client, name };
  const plain = await client.search(name, { query: QUERY, size: 4 });
  const dfs = await client.search(name, { query: QUERY, size: 4 }, { search_type: "dfs_query_then_fetch" });
  rows.push([
    `${n} 分片`,
    plain.hits.hits.map((h) => `${h._id}:${h._score.toFixed(2)}`).join(" "),
    dfs.hits.hits.map((h) => `${h._id}:${h._score.toFixed(2)}`).join(" "),
  ]);
}
table(["索引", "默认 query_then_fetch", "dfs_query_then_fetch"], rows);

console.log(`
  ${red("看第二列：同一份数据、同一个查询，分片数一变，分数和排名全变了。")}

  ${bold("原因")}：${cyan("每个分片是一个完整独立的 Lucene 索引")}（第 04 课那句话）——
  它算 IDF 时用的是${bold("自己这个分片里")}的文档频率，不是全库的。

    ${dim("同一个词，在不同分片上「值钱程度」不一样 → 打分自然对不齐")}

  ${bold("不信？把 3 分片索引里「滤网」的实际分布打出来：")}
${(() => {
  if (three?.client.mode !== "mini") return dim("     （连的是真 ES，这一段看不到内部统计。真集群上用 _search?explain=true 也能看出来）");
  const idx = three.client.indices.get(three.name);
  const total = idx.shards.reduce((a, sh) => a + (sh.textIx.get("body")?.posting("滤网").size ?? 0), 0);
  return idx.shards.map((sh) => {
    const df = sh.textIx.get("body")?.posting("滤网").size ?? 0;
    const N = sh.docs.size;
    const idfLocal = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    return `     分片 ${sh.id}：「滤网」出现在 ${df}/${N} 篇  →  本分片算出的 IDF = ${idfLocal.toFixed(3)}`;
  }).join("\n") + `\n     ${dim(`全局真相：${total}/${idx.shards.reduce((a, sh) => a + sh.docs.size, 0)} 篇 —— 但没有任何一个分片知道这件事`)}`;
})()}

  ${green("看第三列：dfs_query_then_fetch 让分数在不同分片数下几乎一致。")}
  它多了一个 ${bold("DFS 预备阶段")}：先问所有分片要一遍词频统计，加起来算出全局 IDF，再正式打分。`);

warn("代价是多一轮网络往返（延迟涨 30%~100%）。所以它不是默认值，也不该无脑打开。");

console.log(`
  ${bold("什么时候需要担心这件事？")}
    ${green("✓ 不用担心")}：单分片；或者文档数很多（每分片 > 10 万）且分布均匀 —— 大数定律会把差异抹平
    ${red("✗ 要当心")}：分片多但数据少（每分片几千条）、按业务字段自定义了 routing 导致分布极不均匀、
              或者你在做 A/B 对比时两边分片数不一样 ${dim("← 这个坑最阴，会让你得出完全错误的结论")}`);

// ─────────────────────────────────────────────────────────────
step(3, "翻车点二：深分页会把协调节点打爆");

table(
  ["请求", "每个分片要返回", "5 分片时协调节点要排序", "结论"],
  [
    ["from=0    size=10", "10 条", "50 条", green("没问题")],
    ["from=100  size=10", "110 条", "550 条", green("还行")],
    ["from=9990 size=10", bold("10000 条"), red("50000 条"), red("内存和 CPU 都在浪费")],
    ["from=100000", "—", "—", red("ES 直接报错（index.max_result_window 默认 10000）")],
  ],
);
console.log(`
  ${bold("为什么必须这样？")}因为协调节点没法知道「全局第 9991~10000 名」在哪个分片上，
  只能让每个分片都把自己的前 10000 名交上来，再全局排一遍。${bold("代价随 from 线性增长。")}

  ${green("三种正确的翻页方式：")}`);
table(
  ["方式", "适用场景", "限制"],
  [
    [bold("search_after"), "用户翻页、无限滚动", "只能一页页往后翻，不能跳页"],
    ["scroll", "导数据（已不推荐）", "会持有快照，占资源"],
    [bold("PIT + search_after"), "深度导出、离线任务", "ES 7.10+，要显式开关 PIT"],
  ],
);
code(`// 第一页
GET /idx/_search
{ "size": 10, "query": {...}, "sort": [ {"_score":"desc"}, {"_id":"asc"} ] }

// 下一页：把上一页最后一条的 sort 值原样传回去
{ "size": 10, "query": {...}, "sort": [...], "search_after": [1.234, "P07"] }`, "search_after");
console.log(dim(`
  关键点：sort 里${bold("必须有一个唯一字段")}（这里是 _id）来打破平局，否则会漏数据或重复。
  另外，产品上也该问一句：${bold("真的有用户会翻到第 1000 页吗？")}绝大多数场景，这个需求本身就是错的。`));

// ─────────────────────────────────────────────────────────────
step(4, "翻车点三：聚合出来的数字可能是错的");

const { client: c4, name: n4 } = await build(4);
const bad = await c4.search(n4, { query: { match_all: {} }, size: 0, aggs: { c: { terms: { field: "category", size: 3, shard_size: 1 } } } });
const good = await c4.search(n4, { query: { match_all: {} }, size: 0, aggs: { c: { terms: { field: "category", size: 3 } } } });
const truth = new Map();
for (const d of ALL) truth.set(d.category, (truth.get(d.category) ?? 0) + 1);

table(
  ["类目", red("shard_size=1（故意调小）"), green("默认 shard_size"), bold("真实值")],
  [...truth.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => [
    k,
    String(bad.aggregations.c.buckets.find((b) => b.key === k)?.doc_count ?? "—"),
    String(good.aggregations.c.buckets.find((b) => b.key === k)?.doc_count ?? "—"),
    String(v),
  ]),
);
console.log(`
  ${bold("terms 聚合的工作方式：")}每个分片只把${bold("自己 top shard_size 个桶")}报给协调节点，协调节点再合并。
  某个类目如果在每个分片上都排不进前几名，它的一部分计数就${red("永远上不来")} —— 数字就偏小了。

  ${yellow("ES 会在返回里给你两个提示，请务必看：")}
    ${cyan("doc_count_error_upper_bound")}  这次统计最多可能少算多少
    ${cyan("sum_other_doc_count")}          有多少文档落进了「其他」没被统计

  ${green("解法：")}
    · 调大 ${bold("shard_size")}（默认是 size × 1.5 + 10），代价是内存
    · 精确去重用 ${bold("cardinality")}？${red("它也是近似的")}（HyperLogLog++）—— 要精确得自己 group by
    · ${bold("对账类、财务类的数字，别用 ES 聚合")}，用数据库`);

// ─────────────────────────────────────────────────────────────
step(5, "分片数到底怎么定");

table(
  ["经验法则", "数值", "为什么"],
  [
    ["单分片大小", bold("20~50 GB"), "太大恢复慢、迁移慢；太小浪费元数据和打分精度"],
    ["每 GB 堆内存承载分片数", bold("< 20 个"), "分片本身有固定内存开销，太多会把 master 拖垮"],
    ["单节点分片总数", "< 600", "超了集群状态更新会变慢"],
    ["日志类时序数据", "按天/周滚动 + ILM", "老索引直接删，不用 delete_by_query"],
    ["搜索类业务数据", bold("先算总量 ÷ 40GB"), "算出来不到 1 就用 1 个分片 —— 别为了「分布式」而分片"],
  ],
);
console.log(yellow(`
  ⭐ 最常见的错误是${bold("分片开太多")}。「反正以后数据会涨，先开 20 个分片」——
     结果三年后数据才 10GB，20 个分片每个 500MB，
     不但白白吃掉一堆内存，还让第 2 步那个 IDF 偏差问题变得非常明显。

     ${green("对绝大多数中小业务：1 个主分片 + 1~2 个副本，就是最优解。")}`));

// ─────────────────────────────────────────────────────────────
step(6, "两个进阶武器");

console.log(`
  ${bold("① 自定义 routing —— 多租户场景的杀手锏")}`);
code(`PUT /idx/_doc/1?routing=tenant_42     { ... }        // 写入时指定
GET /idx/_search?routing=tenant_42   { ... }        // 查询时指定`, "routing");
console.log(`     同一个租户的数据全落在同一个分片上 → 查询只打 ${bold("1 个分片")}而不是全部。
     ${green("延迟和资源消耗直接降一个数量级。")}
     ${red("代价：大租户会造成数据倾斜")}，得配合 index.routing_partition_size 缓解。

  ${bold("② 冷热架构（hot-warm-cold）")}
     ${dim("热节点")}  SSD + 大内存，放最近 7 天的数据，扛写入和高频查询
     ${dim("温节点")}  普通盘，放 7~30 天，只读
     ${dim("冷节点")}  大容量廉价盘 / 对象存储（searchable snapshot），放归档
     ${green("配合 ILM 索引生命周期管理自动流转，成本能砍掉 60% 以上。")}
     ${dim("这套在日志场景是标配；在搜索业务里，更常见的是「主索引 + 归档索引」两层。")}`);

tip("第 13/14 课会把这些和 RAG 架构拼在一起 —— 分布式 ES 和向量检索怎么共存，那才是重头戏。");

outro([
  "查询走 query_then_fetch 两阶段：先传 id+分数，再取 _source",
  "分片各算各的 IDF → 分片数不同，排序可能不同；dfs_query_then_fetch 能修但有代价",
  "深分页每个分片都要返回 from+size 条 —— 用 search_after",
  "terms 聚合的数字可能偏小，记得看 doc_count_error_upper_bound",
  "分片数：总量 ÷ 40GB，算不到 1 就用 1 个 —— 开太多是最常见的错误",
  "多租户用 routing，冷热分层用 ILM",
], "07");
