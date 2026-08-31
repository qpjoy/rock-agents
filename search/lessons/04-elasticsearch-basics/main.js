// 第 04 课 · Elasticsearch 心智模型：索引、分片、段、近实时
// 运行：npm run lesson 04
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, padEndWide } from "../../lib/pretty.js";
import { ALL } from "../../lib/corpus.js";
import { getES, printHits } from "../../lib/es.js";
import * as P from "../../lib/pretty.js";

banner("🟡", "Elasticsearch 心智模型");

const es = await getES();
const info = await es.info();
console.log(dim(`   后端：${es.mode === "real" ? "真实 Elasticsearch" : "MiniES 模拟器"} ${info.version?.number ?? ""}\n`));

const INDEX = "rock-04";

// ─────────────────────────────────────────────────────────────
step(1, "先纠正三个最常见的错误类比");

table(
  ["你可能听过的类比", "对不对", "真相"],
  [
    ["index ≈ 数据库的库", red("过时"), "ES 6 之后一个 index 只有一种文档类型，它更像一张表"],
    ["shard ≈ 分库分表的分片", yellow("一半对"), bold("每个分片是一个完整独立的 Lucene 索引，能独立完成检索和打分")],
    ["ES ≈ 一个能全文检索的数据库", red("危险"), "它没有事务、没有 join、默认最终一致 —— 当数据库用会出事"],
  ],
);
console.log(`
  ${bold("最该记住的一句：")}${cyan("每个分片是一个完整独立的 Lucene 索引。")}
  第 06 课你会看到，「独立」这两个字会带来一个非常隐蔽的打分问题。`);

// ─────────────────────────────────────────────────────────────
step(2, "建索引：mapping 是 schema，settings 是物理规划");

const mappings = {
  properties: {
    title: { type: "text" },                       // 要分词、要全文检索
    body: { type: "text" },
    type: { type: "keyword" },                     // 不分词，用来精确过滤和聚合
    category: { type: "keyword" },
    price: { type: "integer" },
    rating: { type: "float" },
    stock: { type: "integer" },
    updated: { type: "date" },
  },
};
const settings = { number_of_shards: 3, number_of_replicas: 1 };

code(JSON.stringify({ settings, mappings }, null, 2).split("\n").slice(0, 16).join("\n") + "\n  ...", "PUT /rock-04");

await es.createIndex(INDEX, { mappings, settings });
console.log(green("  ✓ 索引已创建"));

table(
  ["设置", "值", "能不能改", "说明"],
  [
    ["number_of_shards", "3", red("不能"), "路由公式 hash(_id) % 主分片数 依赖它，改了全部数据都找不着"],
    ["number_of_replicas", "1", green("能"), "副本随时加减，用来抗读流量和容灾"],
    ["mapping 加字段", "—", green("能"), "新字段随时加"],
    ["mapping 改类型", "—", red("不能"), bold("要改只能 reindex —— 第 07 课讲怎么零停机做这件事")],
  ],
);

// ─────────────────────────────────────────────────────────────
step(3, "近实时：写进去了，但搜不到");

await es.bulk(INDEX, ALL, { refresh: false });
console.log(dim(`  已 bulk 写入 ${ALL.length} 条（${bold("故意没有 refresh")}）`));

let r = await es.search(INDEX, { query: { match: { body: "滤网" } }, size: 3 });
const immediate = r.hits.hits.length;
console.log(`  立刻搜「滤网」→ ${immediate === 0 ? red("0 条") : yellow(immediate + " 条")}`);
if (immediate > 0) {
  console.log(dim(`     ${bold("咦，居然搜到了？")}说明这中间恰好赶上了集群自己的一次 refresh（默认 1 秒一次）。
     这恰恰说明了「近实时」的含义：${bold("你不能假设写完立刻能搜到，也不能假设一定搜不到。")}
     再跑一次本课，多半就能看到 0 条了。`));
}

await es.refresh(INDEX);
console.log(dim("  执行 refresh ..."));
r = await es.search(INDEX, { query: { match: { body: "滤网" } }, size: 3 });
console.log(`  再搜一次   → ${green(r.hits.hits.length + " 条")}\n`);
printHits(r, P);

console.log(`
  ${bold("这就是「近实时（near real-time）」的真面目：")}
  文档写进去之后，要等一次 ${cyan("refresh")} 生成新的段（segment），才会被搜到。
  ES 默认 ${bold("每 1 秒")} refresh 一次 —— 所以「1 秒延迟」不是网络慢，是设计如此。`);

warn("写完立刻查、查不到 → 十有八九是没等 refresh，而不是写失败了。生产上别用 ?refresh=true 硬来（很贵）。");

// ─────────────────────────────────────────────────────────────
step(4, "分片：数据到底落在哪儿");

const stats = await es.shardStats(INDEX);
table(["分片", "文档数", es.mode === "mini" ? "段数" : "节点"],
  stats.map((s) => [`#${s.shard}`, s.docs, s.segments ?? s.node ?? "-"]));

if (es.mode === "mini") {
  console.log(dim("\n  路由公式（真 ES 用的是 murmur3，思路一样）："));
  code("shard = hash(_id) % number_of_primary_shards", "路由");
  const samples = ["D01", "D02", "P07", "P08"];
  console.log("  " + samples.map((id) => `${id} → 分片 ${cyan(es.route(INDEX, id))}`).join("    "));
}
console.log(`
  ${bold("为什么主分片数不能改？")}
  改了分母，同一个 _id 算出来的分片号就变了，老数据全都「找不着家」。
  这也是为什么${bold("建索引前想清楚分片数")}是 ES 里最重要的一个决定 —— 第 06 课有一张怎么定的表。`);

// ─────────────────────────────────────────────────────────────
step(5, "一层层拆开：cluster → index → shard → segment");

console.log(`
   ${bold("cluster")} 集群
      └─ ${bold("index")} 索引 rock-04
           ├─ ${bold("shard 0")}（主）  ← 一个完整的 Lucene 索引
           │     ├─ segment_1   ${dim("每次 refresh 生成一个，只读、不可改")}
           │     ├─ segment_2
           │     └─ ...         ${dim("段太多会拖慢查询 → 后台自动 merge 合并")}
           ├─ ${bold("shard 1")}（主）
           ├─ ${bold("shard 2")}（主）
           └─ 各自的 ${bold("replica")} 副本（在别的节点上）

   ${yellow("段是只读的")}，所以「更新一条文档」在 Lucene 里其实是：
     ${dim("① 把老的那条标记为 deleted   ② 写一条新的进新段   ③ 等 merge 时才真正物理删除")}
   ${dim("→ 这就是为什么 ES 里频繁更新的代价远高于频繁写入。")}`);

// ─────────────────────────────────────────────────────────────
step(6, "同一个字段，可能被存了三四份");

table(
  ["存储结构", "存什么", "干什么用", "谁需要它"],
  [
    ["倒排索引", "词 → 文档列表", "全文检索", cyan("text 字段")],
    ["doc_values", "文档 → 字段值（列式）", "排序、聚合、脚本", cyan("keyword / 数值 / date")],
    ["BKD 树", "数值的多维索引", "范围查询", cyan("数值 / date / geo")],
    ["_source", "原始 JSON 全文", "返回结果、reindex", "所有字段（可关但别关）"],
    ["fielddata", "内存里的正排", "text 字段做聚合", red("默认关闭 —— 打开容易 OOM")],
  ],
);
console.log(dim(`
  这解释了 ES 的两个「怪现象」：
    · 磁盘占用经常是原始数据的 ${bold("1.5~3 倍")} —— 因为存了好几份
    · ${bold("text 字段不能直接排序/聚合")}，要么额外加一个 keyword 子字段，要么打开 fielddata（别）`));

// ─────────────────────────────────────────────────────────────
step(7, "写入链路：一条文档从 HTTP 到能被搜到");

console.log(`
   ${bold("① 请求到协调节点")}     任意节点都能当协调节点
            ↓  按 _id 路由
   ${bold("② 主分片写入")}
        ├─ 写 ${cyan("内存缓冲区")}                ${dim("此时还搜不到")}
        └─ 写 ${cyan("translog")} 事务日志          ${dim("崩了能重放 —— 这是持久性的保证")}
            ↓  同步给副本，都成功才返回 200
   ${bold("③ refresh")}（默认 1 秒）  内存缓冲 → ${cyan("新 segment")}（在文件系统缓存里）
            ↓                        ${green("✓ 到这一步才能被搜到")}
   ${bold("④ flush")}（默认 30 分钟或 translog 满）  段真正落盘 + 清空 translog
            ↓
   ${bold("⑤ merge")}（后台持续）    小段合并成大段，物理删除标记删除的文档

   ${yellow("三个参数，三种取舍：")}
     ${bold("refresh_interval")}  调大（如 30s）→ 写入吞吐涨、搜索延迟变大   ${dim("批量导数据时设成 -1 最快")}
     ${bold("translog.durability")}  改成 async → 写入快，但崩溃可能丢几秒数据
     ${bold("number_of_replicas")}   导数据时设 0，导完再加回来 ${dim("——「大批量导入提速」的标准套路")}`);

tip("面试高频题：「ES 为什么是近实时的？」答案在 ③ —— 段是 refresh 时才生成的，而 refresh 默认 1 秒一次。");

outro([
  "每个分片是一个完整独立的 Lucene 索引（第 06 课的伏笔）",
  "主分片数定了就不能改 —— 因为路由公式依赖它",
  "近实时 = 写入后要等一次 refresh（默认 1 秒）才能搜到",
  "段是只读的，更新 = 标删 + 新写 + 等 merge",
  "一个字段可能被存成倒排 / doc_values / BKD / _source 四份",
  "批量导入提速三件套：refresh_interval=-1、副本设 0、translog 异步",
], "05");
