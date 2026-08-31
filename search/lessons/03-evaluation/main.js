// 第 03 课 · 怎么证明「更好」：评测集与四个指标
// 运行：npm run lesson 03
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, padEndWide } from "../../lib/pretty.js";
import { ALL, QUERIES, titleOf } from "../../lib/corpus.js";
import { InvertedIndex } from "../../lib/invert.js";
import { recallAt, precisionAt, reciprocalRank, ndcgAt, evaluate, report, perQuery, bootstrapDiff } from "../../lib/metrics.js";
import * as P from "../../lib/pretty.js";

banner("📏", "怎么证明「更好」：评测");

// ─────────────────────────────────────────────────────────────
step(1, "没有评测的时候，你是怎么做决定的？");

console.log(`
  真实场景：产品说「搜索不准」，你改了分词器。上线前你怎么验证？

    ${red("✗ 自己搜几个词看看")}      → 你搜的永远是你熟悉的词，且你已经知道答案在哪
    ${red("✗ 让同事帮忙试试")}        → 三个人三种感觉，吵一下午
    ${red("✗ 看看有没有报错")}        → 检索质量从来不会报错，它只会静静地变差
    ${green("✓ 跑一遍评测集，看四个数字")}

  上一课我们已经吃过亏了：${bold("「标题加权几乎总是正收益」这句经验之谈，在我们的数据上是错的。")}
  没有评测，你会带着这个错误认知一路优化下去。`);

// ─────────────────────────────────────────────────────────────
step(2, "评测集长什么样");

console.log(dim("  lib/corpus.js 里的 QUERIES，12 条，每条三样东西：\n"));
for (const item of QUERIES.slice(0, 4)) {
  const rel = Object.entries(item.rel).map(([id, g]) => `${id}(${g})`).join(" ");
  console.log(`  ${cyan(padEndWide(item.q, 26))} ${dim(padEndWide(item.kind, 8))} ${rel || dim("（无答案）")}`);
}
console.log(dim("  ...\n"));

console.log(`  ${bold("q")}    用户真会这么问的话
  ${bold("kind")} 这条在考什么本事 —— ${dim("exact 精确串 / typo 错别字 / syn 同义 / oral 口语化 / struct 结构化 / multi 多意图 / oos 库里没有")}
  ${bold("rel")}  人工标注的答案，${bold("分级")}的：2 = 完美命中，1 = 相关但不是最佳，没写 = 不相关`);

console.log(yellow(`
  ⭐ 注意最后一条 ${bold("oos")}（out of scope）：「能不能帮我预约上门维修的师傅」——
     库里根本没有答案。${bold("评测集必须包含这种题")}，否则你永远不知道系统会不会硬编一个答案出来。
     第 12 课的「兜底」和 RAG 的幻觉问题，全靠这类题暴露。`));

// ─────────────────────────────────────────────────────────────
step(3, "四个指标，手算一遍");

const demoQ = QUERIES[0];
const fakeRanking = ["P07", "D05", "D02", "P01", "D17"];
console.log(`  查询：${bold(demoQ.q)}`);
console.log(`  标准答案：${Object.entries(demoQ.rel).map(([id, g]) => `${green(id)}=${g}`).join("  ")}`);
console.log(`  某方案返回：${fakeRanking.map((id) => (demoQ.rel[id] ? green(id) : red(id))).join(" → ")}\n`);

table(
  ["指标", "值", "怎么算出来的", "它回答什么问题"],
  [
    ["Recall@5", (recallAt(fakeRanking, demoQ.rel, 5) * 100).toFixed(1) + "%",
      "3 个答案里找回了 3 个", "该找到的，找回来几成？"],
    ["Precision@5", (precisionAt(fakeRanking, demoQ.rel, 5) * 100).toFixed(1) + "%",
      "返回的 5 条里 3 条是对的", "返回的东西里，几成是对的？"],
    ["MRR", reciprocalRank(fakeRanking, demoQ.rel).toFixed(3),
      "第一个正确答案在第 1 位 → 1/1", "第一个对的排在第几？"],
    ["nDCG@5", (ndcgAt(fakeRanking, demoQ.rel, 5) * 100).toFixed(1) + "%",
      "见下方拆解", "排序质量整体如何？"],
  ],
);

console.log(bold("\n  nDCG 拆开看（名字吓人，其实两步）："));
let dcg = 0;
const rows = fakeRanking.map((id, i) => {
  const g = demoQ.rel[id] ?? 0;
  const d = g / Math.log2(i + 2);
  dcg += d;
  return [`#${i + 1}`, id, g, (1 / Math.log2(i + 2)).toFixed(3), d.toFixed(3), dim(titleOf(id).slice(0, 20))];
});
table(["位置", "文档", "相关度", "位置折扣", "贡献", "标题"], rows);
const ideal = Object.values(demoQ.rel).sort((a, b) => b - a)
  .reduce((a, g, i) => a + g / Math.log2(i + 2), 0);
console.log(`  DCG = ${dcg.toFixed(3)}    理想 DCG（答案全排最前）= ${ideal.toFixed(3)}    nDCG = ${green((dcg / ideal).toFixed(3))}`);
console.log(dim(`
  「折损」= 同样相关的东西，排第 5 只值排第 1 的 ${(1 / Math.log2(6)).toFixed(2)} 倍 —— 因为用户不一定看得到。
  「归一化」= 除以满分，把分数压到 0~1，这样不同查询之间才能求平均。`));

// ─────────────────────────────────────────────────────────────
step(4, "拿它评三个真方案");

const base = new InvertedIndex().add(ALL);
const uni = new InvertedIndex({ analyzer: { mode: "cjk1" } }).add(ALL);
const results = [
  await evaluate("BM25 二元组", (q) => base.search(q, { k: 5 }).map((r) => r.id), QUERIES),
  await evaluate("BM25 + 同义词", (q) => base.search(q, { k: 5, analyzer: { synonyms: true } }).map((r) => r.id), QUERIES),
  await evaluate("BM25 一元切分", (q) => uni.search(q, { k: 5, analyzer: { mode: "cjk1" } }).map((r) => r.id), QUERIES),
];
report(results, P);

console.log(bold("\n  逐题看，比总分有信息量得多："));
perQuery(results, QUERIES, P);
console.log(dim("   （格子里是「第一个正确答案排第几」，✗ = 前 5 名里一个都没有）"));

const baseFail = QUERIES.filter((_, i) => results[0].rows[i].recall !== null && results[0].rows[i].rr === 0);
const savedByUni = baseFail.filter((item) => {
  const i = QUERIES.indexOf(item);
  return results[2].rows[i].rr > 0;
});
console.log(`
  ${red("二元组基线挂掉的题：")}${baseFail.map((w) => `「${w.q}」`).join(" ")}
  ${green("其中被一元切分救回来的：")}${savedByUni.map((w) => `「${w.q}」`).join(" ") || "（没有）"}

  ${dim("一元切分靠「广撒网」把这几题都捞回来了 —— 代价写在 Precision 那一列：")}
  ${dim(`它比二元组低了 ${((results[0].precision - results[2].precision) * 100).toFixed(1)} 个点，返回的东西里噪声明显更多。`)}

  ${bold("这就是检索里永恒的那道权衡：召回 ↔ 精度。")}
  ${cyan("而挂掉的这几题有个共同点：用户的说法和文档的说法字面上几乎零重合。")}
  ${cyan("靠分词做文章只能到这儿了 —— 真正的破局要靠语义检索（第 10 课）或查询改写（第 11 课）。")}`);

// ─────────────────────────────────────────────────────────────
step(5, "最重要的一步：这个差距，是真的吗？");

const boot = bootstrapDiff(results[1], results[0], { metric: "ndcg" });
const gap = (results[1].ndcg - results[0].ndcg) * 100;
console.log(`  「BM25 + 同义词」的 nDCG 比「BM25 二元组」${gap >= 0 ? "高" : "低"}了 ${bold(Math.abs(gap).toFixed(1))} 个点。`);
console.log(`  Bootstrap 重抽 2000 次后的 95% 置信区间：${bold(`[${(boot.lo * 100).toFixed(1)}, ${(boot.hi * 100).toFixed(1)}]`)} 个点`);
console.log(
  boot.significant
    ? green("  → 区间不跨 0，这个差距站得住脚。")
    : red("  → 区间跨过了 0，意思是：这个差距完全可能是运气。样本太少，判不了。"),
);
console.log(dim(`
  做法：把「查询」当样本有放回地重抽 2000 次，每次重算一遍差值，看 95% 的结果落在哪。
  ${bold("12 条评测集能得出的结论非常有限")} —— 这不是本课的缺陷，是想让你亲眼看到这件事。

  生产上的经验值：
    · 想区分 5 个点以上的差距 → 至少 ${bold("200 条")}
    · 想区分 1~2 个点的差距   → 至少 ${bold("1000 条")}，并且要分训练/测试集
    · A/B 实验的线上指标（点击率、无结果率）才是终审 —— 离线评测只是筛选器`));

// ─────────────────────────────────────────────────────────────
step(6, "四个指标，什么时候看哪个");

table(
  ["场景", "主指标", "为什么"],
  [
    ["RAG / 给模型喂上下文", green("Recall@k"), "漏了的东西模型永远看不到，只能编 —— 漏比排错严重得多"],
    ["搜索结果页", "nDCG@10", "用户会扫一眼整页，排序质量最重要"],
    ["「手气不错」/ 语音助手", "MRR", "只给一个答案，就看第一个对不对"],
    ["推荐 / 猜你喜欢", "Precision@k", "位置有限，塞进去的每一条都得像样"],
    ["电商搜索", "nDCG + 转化率", "离线看 nDCG，线上看 GMV，两者经常打架"],
  ],
);

// ─────────────────────────────────────────────────────────────
step(7, "评测集从哪来（按性价比排序）");

console.log(`
  ${bold("① 点击日志（最香）")}
     用户搜了 A，点了第 3 条 → 第 3 条大概率相关。免费、量大、贴合真实分布。
     ${red("坑：位置偏差")} —— 用户点第 1 条只是因为它在第 1 条。要用 debias 方法校正。

  ${bold("② 人工标注（最准）")}
     找 2~3 个人独立标，算一致率（Cohen's kappa）。一致率低说明${bold("你的相关性定义本身没想清楚")}。
     ${dim("先标 100 条，往往就能暴露 80% 的问题。")}

  ${bold("③ LLM 标注（最快）")}
     让模型判「这条文档能不能回答这个问题」。适合${bold("冷启动")}和扩量。
     ${red("坑：模型有自己的偏好")}，和人的判断存在系统性偏差。至少人工抽检 10%。

  ${bold("④ 从 FAQ / 工单里挖（最贴业务）")}
     客服工单标题就是天然的 query，工单里引用的文档就是天然的答案。

  ${yellow("无论哪种，先做这一件事：")}${bold("把线上「无结果」和「搜完立刻改词重搜」的 query 捞出来")}。
  它们是你系统当前最疼的地方，也是评测集里最值钱的样本。`);

warn("最后一条铁律：调参用的评测集和验收用的评测集，必须是两份。否则你只是在给答案抄答案。");

outro([
  "四个指标各回答一个不同的问题，选错了指标等于优化错了方向",
  "nDCG = 位置折损 + 归一化，是综合性最强的主指标",
  "RAG 场景优先看 Recall —— 漏了就没救了",
  "评测集必须包含「库里没答案」的题",
  "小评测集上的「提升」很可能是噪声，用 bootstrap 验一验",
  "调参集和验收集必须分开",
], "04");
