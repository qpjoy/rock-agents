// 第 07 课 · ES 调优与运维：让集群长期健康地跑下去
// 运行：npm run lesson 07
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code } from "../../lib/pretty.js";
import { ALL } from "../../lib/corpus.js";
import { getES } from "../../lib/es.js";

banner("🛠️", "ES 调优与运维");

const es = await getES();

// ─────────────────────────────────────────────────────────────
step(1, "mapping 设计清单：写索引前花十分钟，省三个月");

code(`{
  "mappings": {
    "dynamic": "strict",                      // ① 出现没定义的字段直接报错，而不是瞎猜
    "properties": {
      "title":   { "type": "text", "analyzer": "ik_max_word",
                   "fields": { "keyword": { "type": "keyword", "ignore_above": 256 } } },
      "body":    { "type": "text", "analyzer": "ik_max_word" },
      "status":  { "type": "keyword" },
      "price":   { "type": "scaled_float", "scaling_factor": 100 },   // ② 金额别用 float
      "views":   { "type": "integer", "index": false },               // ③ 只展示不检索 → 不建索引
      "raw_log": { "type": "text", "index": false, "doc_values": false },
      "tags":    { "type": "keyword" },
      "created": { "type": "date", "format": "strict_date_optional_time||epoch_millis" }
    }
  }
}`, "一份长得像样的 mapping");

table(
  ["选项", "什么时候用", "省下什么"],
  [
    [bold('"dynamic": "strict"'), "永远", green("避免字段爆炸和类型被瞎猜 —— 最该开的一个")],
    ['"index": false', "只展示、不搜也不过滤的字段", "倒排索引的空间"],
    ['"doc_values": false', "不排序、不聚合的字段", "列存的空间（能占总量 20%+）"],
    ['"ignore_above": 256', "所有 keyword 字段", "避免超长串把词典撑爆"],
    ["scaled_float", "金额、评分", "比 float 省一半，还没浮点误差"],
    ["禁用 _source", red("几乎永远不要"), red("省了空间，但 reindex / 高亮 / update 全废")],
    ["norms: false", "keyword 类、不需要长度归一化的 text", "每字段每文档 1 字节"],
  ],
);
console.log(dim(`
  ${bold("字段爆炸（mapping explosion）")}是 ES 最常见的事故之一：
  有人把一个 ${cyan("{ 用户ID: 值 }")} 这样的动态 map 直接写进去，
  几天后 mapping 里多了十万个字段，集群状态几百 MB，master 节点直接卡死。
  ${green("解法：dynamic: strict，或者把动态 KV 改成 nested 的 [{k, v}] 数组。")}`));

// ─────────────────────────────────────────────────────────────
step(2, "零停机换 mapping：别名 + reindex");

console.log(dim("  mapping 改不了类型（第 04 课）。要改只能建新索引重灌。全过程业务无感知：\n"));

const V1 = "rock-07-v1", V2 = "rock-07-v2", ALIAS = "rock-07";

await es.createIndex(V1, { mappings: { properties: { title: { type: "text" }, body: { type: "text" }, category: { type: "keyword" } } } });
await es.bulk(V1, ALL);
await es.putAlias(ALIAS, V1);
console.log(`  ① 现状：应用查的是别名 ${cyan(ALIAS)} → 实际指向 ${bold(V1)}，${(await es.count(ALIAS)).count} 条`);

await es.createIndex(V2, { mappings: { properties: { title: { type: "text" }, body: { type: "text" }, category: { type: "keyword" }, price: { type: "integer" } } } });
console.log(`  ② 建新索引 ${bold(V2)}（这次加了 price 字段、换了分析器……随你改）`);

await es.bulk(V2, ALL);
console.log(`  ③ reindex 把数据灌过去，${(await es.count(V2)).count} 条 ${dim("（真 ES 用 POST /_reindex，可以异步跑）")}`);

const before = (await es.search(ALIAS, { query: { match: { body: "滤网" } }, size: 1 })).hits.hits[0];
await es.putAlias(ALIAS, V2);
const after = (await es.search(ALIAS, { query: { match: { body: "滤网" } }, size: 1 })).hits.hits[0];
console.log(`  ④ ${green("原子切换别名")} → 应用代码一个字没改，下一个请求就落到新索引上了`);
console.log(`     切换前查「滤网」：${dim(before._id)}   切换后：${dim(after._id)}`);
console.log(`  ⑤ 观察一两天没问题，再删掉 ${V1}\n`);

code(`POST /_aliases
{ "actions": [
    { "remove": { "index": "rock-07-v1", "alias": "rock-07" } },
    { "add":    { "index": "rock-07-v2", "alias": "rock-07" } }
] }`, "真 ES 的原子切换");

warn("铁律：应用代码里永远只写别名，绝不写真实索引名。这是 ES 运维最重要的一条纪律。");
console.log(dim(`
  ${bold("增量怎么办？")}reindex 期间的新数据会漏。两种做法：
    · 双写：切换前一段时间同时往 v1 和 v2 写
    · 追平：reindex 完成后，用 ${cyan("range: {updated: {gte: reindex开始时间}}")} 再补一次`));

// ─────────────────────────────────────────────────────────────
step(3, "慢查询：先定位，再优化");

code(`PUT /rock-07/_settings
{
  "index.search.slowlog.threshold.query.warn": "1s",
  "index.search.slowlog.threshold.query.info": "500ms",
  "index.search.slowlog.threshold.fetch.warn": "500ms"
}`, "① 打开慢查询日志");
console.log(dim("     注意 query 和 fetch 是分开记的 —— fetch 慢通常意味着 _source 太大或深分页。\n"));

code(`GET /rock-07/_search
{ "profile": true, "query": { ... } }`, "② profile 看每一步花了多少");
console.log(dim("     返回里 breakdown 会告诉你 build_scorer / next_doc / score 各花了多少纳秒。\n"));

table(
  ["慢的原因", "特征", "解法"],
  [
    ["深分页", "from 很大，fetch 阶段慢", "search_after"],
    ["前导通配 *abc", "query 阶段慢，CPU 打满", "edge_ngram / reverse 索引"],
    ["script 打分/排序", "每条文档都执行脚本", bold("预计算成字段，或用 function_score 的内置函数")],
    ["聚合基数太大", "内存暴涨", "加 filter 缩小范围、用 composite 分批"],
    ["返回 _source 太大", "fetch 慢、网络饱和", cyan('"_source": ["title","price"] 只取要的字段')],
    ["过滤条件放在 must", "缓存全部失效", "挪到 filter（第 05 课）"],
    ["分片太多", "每次查询都要打散到几百个分片", "合并索引 / 减少分片"],
    ["单个 text 字段超大", "打分和高亮都慢", "拆字段、限制 highlight 的 fragment_size"],
  ],
);

// ─────────────────────────────────────────────────────────────
step(4, "查询侧的免费加速清单");

console.log(`
  ${green("① 只取需要的字段")}      ${cyan('"_source": ["title", "price"]')}   ${dim("fetch 阶段的传输量直接砍掉大半")}
  ${green("② 不需要总数就关掉")}    ${cyan('"track_total_hits": false')}      ${dim("ES 就能在凑够 size 条之后提前结束")}
  ${green("③ 用 preference 提缓存命中")} ${cyan("?preference=_local 或用户 ID")}  ${dim("同一用户的请求总打同一批分片，缓存更热")}
  ${green("④ 排序字段用 doc_values")}  ${dim("别对 text 排序")}
  ${green("⑤ 能 filter 就别 must")}   ${dim("第 05 课")}
  ${green("⑥ 大批量取数用 terminate_after")} ${dim("只要「有没有」不要「有多少」时特别有用")}

  ${bold("④ 之外还有个反直觉的：")}${cyan("track_total_hits")} 默认在 ES 7+ 是 ${bold("10000")}，
  意思是超过 1 万它只告诉你「>10000」。${dim("很多人以为是 bug，其实是性能优化。")}`);

// ─────────────────────────────────────────────────────────────
step(5, "数据怎么从数据库同步到 ES");

table(
  ["方案", "延迟", "一致性", "复杂度", "什么时候用"],
  [
    ["应用双写", "秒级", red("弱（可能一边成功一边失败）"), "低", "小项目、能接受偶尔不一致"],
    ["事务 + 本地消息表", "秒级", green("最终一致，可靠"), "中", bold("绝大多数业务的正解")],
    ["定时增量扫描", "分钟级", green("最终一致"), "低", "字段有 updated_at、能接受延迟"],
    [bold("CDC / binlog（Canal、Debezium）"), "秒级", green("最终一致，不侵入业务"), "高", bold("数据量大、不想改业务代码")],
    ["Logstash / Flink", "秒级~分钟", "取决于实现", "中高", "已有数据管道"],
  ],
);
console.log(yellow(`
  ⭐ 无论哪种，都要认清一件事：${bold("ES 是索引，不是数据源。")}
     真相永远在数据库里。ES 挂了、索引坏了、mapping 改错了 —— 你要能在几小时内全量重建。
     ${green("能不能一键全量重建，是衡量一个 ES 落地方案是否成熟的第一标准。")}`));

// ─────────────────────────────────────────────────────────────
step(6, "该盯的监控指标");

table(
  ["指标", "健康值", "不健康意味着"],
  [
    ["cluster health", "green", "yellow=副本没分配；red=有主分片丢了，正在丢数据"],
    ["JVM heap 使用率", "< 75%", "持续 > 85% 会频繁 Full GC，节点假死"],
    ["search latency p99", "看业务", "突然抬升 → 先查慢查询日志和 merge"],
    ["indexing rate / 拒绝数", "拒绝数 = 0", "write 队列满 → 写入压力超过集群能力"],
    ["segment count / 分片", "< 50", "太多说明 merge 跟不上，查询会变慢"],
    ["磁盘水位", "< 85%", "到 85% ES 会停止往该节点分配分片，到 95% 索引变只读"],
    ["field data / query cache 命中率", "越高越好", "命中率低 → 看看是不是该用 filter"],
  ],
);
tip("最后那条「磁盘 95% 索引自动变只读」是新手最常见的线上事故 —— 而且它不会报错，只会静静地拒绝写入。");

outro([
  "mapping 三件套：dynamic strict、index:false、ignore_above",
  "应用代码里永远只写别名，换索引靠原子切换别名",
  "慢查询先 slowlog 定位，再 profile 拆解",
  "免费提速：_source 裁剪、track_total_hits: false、filter 替代 must",
  "ES 是索引不是数据源 —— 能不能一键全量重建是成熟度第一标准",
  "磁盘到 95% 索引会静默变只读，这是最常见的线上事故",
], "08");
