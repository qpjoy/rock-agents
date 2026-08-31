// 第 14 课 · 分布式 ES + RAG 的生产架构
// 运行：npm run lesson 14
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, timer, padEndWide, padAnsi } from "../../lib/pretty.js";
import { QUERIES } from "../../lib/corpus.js";

banner("🏗️", "分布式 ES + RAG 生产架构");

// ─────────────────────────────────────────────────────────────
step(1, "先画出你要守住的那条线：延迟预算");

const budget = [
  ["① 查询预处理（纠错/指代消解）", 5, 30, "能省则省，多轮对话才必须"],
  ["② 查询向量化", 20, 120, "网络往返 + 模型推理，可缓存"],
  ["③ ES 关键词召回", 10, 60, "分片越多越慢（第 06 课）"],
  ["④ 向量 kNN 召回", 15, 80, "ef_search 直接决定它"],
  ["⑤ RRF 融合", 1, 3, "纯 CPU，可忽略"],
  ["⑥ cross-encoder 重排 top-50", 40, 200, "候选条数 × 单条耗时，最容易失控"],
  ["⑦ 组装上下文", 2, 5, "字符串拼接"],
];
const sumMin = budget.reduce((a, r) => a + r[1], 0);
const sumMax = budget.reduce((a, r) => a + r[2], 0);
table(
  ["阶段", "典型 p50", "典型 p99", "备注"],
  budget.map(([n, lo, hi, note]) => [n, `${lo} ms`, hi > 100 ? red(`${hi} ms`) : `${hi} ms`, dim(note)]),
);
console.log(`
  ${bold("检索侧合计：")}p50 ≈ ${green(sumMin + " ms")}   p99 ≈ ${red(sumMax + " ms")}
  ${bold("然后 LLM 首 token 还要 ")}${red("300~2000 ms")}${bold("，完整回答 2~10 秒。")}

  ${yellow(bold("所以第一条架构结论是：检索侧省下的 100 毫秒，用户根本感知不到。"))}
  ${dim("别为了省 20ms 去砍召回质量 —— 在 RAG 场景里，")}${bold("延迟的大头永远是生成，不是检索。")}
  ${dim("真正该优化延迟的是「不带生成的搜索框」场景，那里 200ms 和 400ms 是天壤之别。")}

  ${green("但有两个例外必须盯：")}
    · ${bold("③④ 是串行还是并行")} —— 见下一步
    · ${bold("⑥ 重排的候选数")} —— 它是唯一一个「你不设上限它就会失控」的环节`);

// ─────────────────────────────────────────────────────────────
step(2, "多路召回必须并行 —— 一个真实的耗时对比");

const fakeCall = (ms) => new Promise((r) => setTimeout(r, ms));
const t1 = timer();
await fakeCall(60); await fakeCall(80); await fakeCall(110);   // 串行：ES → 向量化 → kNN
const serial = t1("串行：ES 60ms → 嵌入 80ms → kNN 110ms");
const t2 = timer();
await Promise.all([fakeCall(60), (async () => { await fakeCall(80); await fakeCall(110); })()]);
const par = t2("并行：ES 与「嵌入→kNN」同时跑");
console.log(`
  ${bold("省了 " + (serial - par).toFixed(0) + " ms")}，${dim("而代码差别只是 await 换成 Promise.all。")}

  ${yellow("注意向量那一路内部是有依赖的：")}${dim("必须先把查询向量化，才能做 kNN。")}
  ${green("所以正确的并行结构是：")}${bold("ES 那一路")} ${dim("‖")} ${bold("（嵌入 → kNN）那一路")}，两路各自跑完再融合。
  ${dim("如果你用的是方案 A（向量在 ES 里），ES 会在内部帮你并行 —— 又省一件事。")}`);

// ─────────────────────────────────────────────────────────────
step(3, "三层缓存，省的不只是时间");

// 模拟一天的查询分布：真实搜索的查询分布是长尾的，头部查询会重复很多次
const day = [];
for (let i = 0; i < 5000; i++) {
  const r = Math.random();
  if (r < 0.4) day.push(QUERIES[(Math.random() * 3) | 0].q);           // 40% 是 top3 热词
  else if (r < 0.7) day.push(QUERIES[(Math.random() * QUERIES.length) | 0].q); // 30% 是常见词
  else day.push(`长尾查询 ${(Math.random() * 100000) | 0}`);            // 30% 长尾
}
const seen = new Set();
let miss = 0;
for (const q of day) {
  if (!seen.has(q)) { miss++; seen.add(q); }
}
const hitRate = 1 - miss / day.length;
console.log(`  模拟一天 ${day.length} 次查询（40% 热词 + 30% 常见 + 30% 长尾）：`);
console.log(`    去重后只有 ${bold(miss + " 个不同的查询")} → 嵌入缓存命中率 ${green((hitRate * 100).toFixed(1) + "%")}`);
console.log(`    ${dim(`按 $0.05/百万 token、每条查询 20 token 算：不缓存 $${((day.length * 20) / 1e6 * 0.05).toFixed(4)}/天，缓存后 $${((miss * 20) / 1e6 * 0.05).toFixed(4)}/天`)}`);
console.log(dim(`    金额本身不大，但${bold(`省下的那 ${(hitRate * 100).toFixed(0)}% 是延迟、是配额、是嵌入服务挂掉时的缓冲`)}。`));

table(
  ["缓存层", "key", "TTL", "命中率（典型）", "省什么"],
  [
    ["查询向量缓存", "query 文本的 hash", "长（几天）", green("60~90%"), bold("嵌入 API 的延迟和费用")],
    ["检索结果缓存", "query + filter + 权限的 hash", "短（1~5 分钟）", "20~50%", "整条检索链路"],
    ["重排结果缓存", "query + 候选 id 列表的 hash", "中", "10~30%", "cross-encoder 的钱"],
    ["文档向量", red("不是缓存，是持久化"), "—", "—", dim("别把它当缓存，丢了要重算全量")],
  ],
);
console.log(red(`
  ⚠️ ${bold("检索结果缓存的 key 里必须包含权限/租户信息。")}
     ${bold("忘了这一条 = 甲租户的缓存被乙租户读到 = 数据泄露事故。")}
     ${dim("这是缓存层最经典也最危险的一个 bug，而且测试环境通常测不出来。")}`));

// ─────────────────────────────────────────────────────────────
step(4, "多租户：三种隔离方式");

table(
  ["方式", "怎么做", "隔离强度", "扩展性", "适合"],
  [
    ["filter 字段", "每条文档带 tenant_id，查询加 filter", yellow("逻辑隔离"), green("好"), "租户多、每个都小（SaaS）"],
    [bold("routing"), "写入/查询都带 routing=tenant", yellow("逻辑隔离") + green(" + 只打一个分片"), green("好"), bold("租户多且查询量大 —— 第 06 课那个杀手锏")],
    ["独立索引", "每个租户一个 index", green(bold("物理隔离")), red("差（分片数量爆炸）"), "租户少、数据量大、合规要求高"],
    ["独立集群", "每个大客户一套", green("最强"), red("最贵"), "私有化部署、金融医疗"],
  ],
);
console.log(`
  ${bold("向量那一侧同样要考虑这件事，而且更容易被忽略：")}
    · 方案 A（向量在 ES 里）→ ${green("和关键词共用同一套隔离机制，写一遍就行")}
    · 方案 B（独立向量库）  → ${red("要在向量库里再实现一遍租户隔离，两边逻辑必须一致")}
      ${dim("两边不一致的后果：关键词那路过滤掉了，向量那路漏出来了 —— 融合之后还是泄露。")}

  ${yellow(bold("这是方案 A 相比 B 最被低估的一个优势。"))}`);

// ─────────────────────────────────────────────────────────────
step(5, "容量规划：把 QPS 换算成机器");

const plan = (qps, latencyMs) => Math.ceil((qps * latencyMs) / 1000);
table(
  ["场景", "QPS", "单次检索耗时", "需要的并发数", "备注"],
  [
    ["内部知识库", "5", "200 ms", String(plan(5, 200)), green("一台机器绰绰有余")],
    ["中型 SaaS", "100", "200 ms", String(plan(100, 200)), "ES 3 节点 + 应用若干"],
    ["电商大促", "3000", "150 ms", red(String(plan(3000, 150))), "副本扛读 + 多级缓存 + 限流"],
  ],
);
console.log(`
  ${bold("并发数 = QPS × 单次耗时（秒）")}${dim("，这是 Little's Law，容量规划的第一个公式。")}

  ${bold("向量侧还有一条独立的约束：内存。")}
    ${cyan("HNSW 索引必须常驻内存")}才有意义（掉到磁盘性能会崩）。
    ${dim("按第 09 课那张表：1000 万条 × 1024 维 f32 ≈ 38GB 原始 + 索引开销 → 至少 100GB 内存。")}
    ${green("→ 这时候 halfvec / 量化就不是「优化」了，是「能不能跑」的问题。")}

  ${yellow(bold("一个常见的规划错误：只按数据量规划 ES，忘了向量的内存。"))}
  ${dim("结果就是索引建到一半 OOM，或者上线后查询延迟莫名其妙地抖。")}`);

// ─────────────────────────────────────────────────────────────
step(6, "该盯的指标：检索侧 + RAG 侧");

console.log(bold("  检索侧（这些第 07 课讲过）："));
table(
  ["指标", "健康值", "说明"],
  [
    ["p99 检索延迟", "< 300ms", "抬升先查慢查询和 merge"],
    ["无结果率", green("< 2%"), bold("最有价值的单一指标 —— 它直接对应「用户没找到」")],
    ["改词重搜率", "< 10%", "用户第一次没搜到才会改词"],
    ["ES 堆内存 / 磁盘水位", "< 75% / < 85%", "第 07 课那个静默只读事故"],
  ],
);

console.log(bold("\n  RAG 侧（这些是新增的，很多团队根本没埋）："));
table(
  ["指标", "怎么算", "为什么重要"],
  [
    [bold("拒答率"), "回答里出现「不知道/没有找到」的比例", bold("太高 = 检索不行；太低 = 可能在硬编")],
    [bold("引用率"), "回答里带【序号】引用的比例", "低说明模型没在用你给的上下文"],
    ["上下文命中率", "被引用的段落 / 给出的段落", "低说明给多了，在浪费 token"],
    ["token 消耗 / 请求", "输入 + 输出", bold("成本直接挂钩，也是异常的早期信号")],
    ["首 token 延迟", "TTFT", "用户体感的关键，比总时长更重要"],
    ["人工接管率", "转人工的比例", green("最终业务指标")],
  ],
);
console.log(green(`
  ⭐ ${bold("如果只能埋两个指标：「无结果率」和「拒答率」。")}
     ${dim("前者告诉你检索有没有找到，后者告诉你找到的能不能用。其他都是它们的分解。")}`));

// ─────────────────────────────────────────────────────────────
step(7, "降级预案：每一个依赖都会挂");

table(
  ["挂了的组件", "影响", "降级方案", "用户感知"],
  [
    ["嵌入服务", "新查询无法向量化", green(bold("退回纯 BM25 / ES")), "结果差一点，但能用"],
    ["向量库（方案 B）", "语义召回没了", green("同上"), "同上"],
    ["重排服务", "排序质量下降", green("直接用 RRF 结果"), "几乎无感"],
    ["LLM", "生成不了答案", green(bold("退化成搜索结果列表")), bold("从「问答」变回「搜索」，仍然有用")],
    ["ES", red("全挂"), red("这个没得降级"), red("要靠副本和多可用区避免")],
    ["整体超时", "—", "分阶段超时 + 有多少用多少", "结果不全但不转圈"],
  ],
);
console.log(`
  ${bold("看这张表的规律：")}${green("每一层都能退回它的下一层，最后退回到「一个能用的搜索框」。")}

  ${yellow(bold("这正是「不要把 ES 换掉」的第二个理由 ——"))}
  ${bold("ES 是你整条 RAG 链路的兜底层。")}把它换成向量库，你就失去了这个底。

  ${green("实现上就三件事：")}
    ${dim("① 每一路召回都设独立超时（比如向量那路 300ms 不返回就放弃）")}
    ${dim("② 用 Promise.allSettled 而不是 Promise.all —— 一路挂了不影响另一路")}
    ${dim("③ 降级要记指标，别静默降级：不然你会「一直很稳定」地跑在降级模式下")}`);
code(`const [kwRes, vecRes] = await Promise.allSettled([
  withTimeout(esSearch(q), 300),
  withTimeout(vectorSearch(q), 300),
]);
const lists = [];
if (kwRes.status === "fulfilled") lists.push(kwRes.value);
else metrics.increment("retrieval.keyword.failed");     // ← 别静默
if (vecRes.status === "fulfilled") lists.push(vecRes.value);
else metrics.increment("retrieval.vector.failed");

if (lists.length === 0) return fallbackToRecentDocs();   // 两路全挂的兜底
return rrf(lists, { topK: 50 });`, "降级的骨架代码");

// ─────────────────────────────────────────────────────────────
step(8, "成本控制清单");

table(
  ["成本项", "省钱手段", "能省多少"],
  [
    ["嵌入 API", "查询向量缓存 + 只在文本变化时重算", green("60~90%")],
    ["向量存储", bold("halfvec / 量化 / 降维"), green("50~97%")],
    ["重排", "只重排 top-50，不是 top-500", green("按比例")],
    ["LLM 输入 token", bold("少给几段 + MMR 去重 + 压缩上下文"), green("30~60%")],
    ["LLM 输出 token", "限制 max_tokens、要求简洁", "20~40%"],
    ["ES 存储", "冷热分层 + ILM（第 06 课）", green("60%+")],
    ["整体", cyan(bold("给简单问题走「不带生成」的快路径")), cyan(bold("最大的一笔"))],
  ],
);
console.log(green(`
  ⭐ ${bold("最后一行值得展开：不是每个查询都需要 RAG。")}
     ${dim("「RK-810 多少钱」这种问题，直接返回商品卡片就行，")}
     ${dim("走一遍「向量化 + 混合检索 + 重排 + LLM 生成」纯属浪费。")}
     ${bold("做一个轻量的意图路由，把这类查询分流到快路径 —— 省钱、更快、答案还更准。")}
     ${cyan("这就是下一课要做的事：让 Agent 自己决定怎么搜。")}`));

outro([
  "RAG 场景里延迟大头是生成不是检索，别为省 20ms 砍召回质量",
  "多路召回必须并行，ES 那路 ‖（嵌入 → kNN）那路",
  "三层缓存，其中检索结果缓存的 key 必须含租户 —— 忘了就是数据泄露",
  "方案 A 的隐藏优势：租户隔离只用实现一遍",
  "并发数 = QPS × 耗时；向量侧还要单独算内存",
  "只埋两个指标的话：无结果率 + 拒答率",
  "ES 是整条 RAG 链路的兜底层 —— 这是不该换掉它的第二个理由",
], "15");
