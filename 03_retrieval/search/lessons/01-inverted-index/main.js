// 第 01 课 · 倒排索引与分析器：搜不到的 bug，十有八九在这儿
// 运行：npm run lesson 01
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, query, warn, padEndWide } from "../../lib/pretty.js";
import { ALL, QUERIES } from "../../lib/corpus.js";
import { InvertedIndex } from "../../lib/invert.js";
import { analyzeSteps, analyze, edgeNgram, editDistance, SYNONYMS } from "../../lib/text.js";
import { evaluate, report } from "../../lib/metrics.js";

banner("🧱", "倒排索引与分析器");

// ─────────────────────────────────────────────────────────────
step(1, "分析器：文本进去，词元出来");

const sample = "RK-810 的滤网多久换一次？";
console.log(bold(`原文：${sample}\n`));
for (const [name, out] of analyzeSteps(sample, { synonyms: true })) {
  console.log(`  ${cyan(name.padEnd(24))} ${out}`);
}

console.log(`
  四道工序，对应 ES 里的四个概念：
    ${bold("char_filter")}   全角转半角、去零宽字符、统一大小写   ${dim("发生在分词之前")}
    ${bold("tokenizer")}     切成词元 —— 中文最难的一步
    ${bold("token_filter")}  去停用词、同义词、词干还原
    ${bold("最终 tokens")}   ${dim("这才是真正被写进索引的东西")}`);

warn("铁律：建索引和查询必须走同一套分析器。存的是 A、查的是 B，永远对不上。");

// ─────────────────────────────────────────────────────────────
step(2, "倒排索引长什么样");

const ix = new InvertedIndex().add(ALL);
const s = ix.stats();
table(
  ["指标", "值", "说明"],
  [
    ["文档数", s.docs, "语料里有多少条"],
    ["词典大小", s.terms, "去重后的词元总数（term dictionary）"],
    ["倒排项总数", s.postings, "所有倒排链加起来有多长"],
    ["平均文档长度", s.avgdl, "BM25 的长度归一化要用它"],
    ["最热的词", s.hottest.join(" "), "括号里是「出现在几篇文档中」"],
  ],
);

console.log(bold("\n  「滤网」这个词的倒排链："));
for (const [id, e] of ix.posting("滤网")) {
  console.log(`    ${cyan(id)}  tf=${e.tf}  pos=[${e.pos.join(", ")}]  ${dim(ix.docs.get(id).title)}`);
}
tip("pos（位置）不是摆设 —— 没有它就没法做短语查询，见第 4 步。");

// ─────────────────────────────────────────────────────────────
step(3, "布尔检索：不打分，只回答「有没有」");

const cases = [
  ["AND 都要有", () => ix.and(analyze("滤网 更换")), "滤网 AND 更换"],
  ["OR 有一个就行", () => ix.or(analyze("滤网 主刷")), "滤网 OR 主刷"],
  ["NOT 排除", () => ix.not(ix.or(analyze("滤网")), analyze("耗材")), "滤网 NOT 耗材"],
];
for (const [name, fn, expr] of cases) {
  const ids = [...fn()];
  console.log(`  ${bold(padEndWide(name, 16))} ${dim(padEndWide(expr, 18))} → ${ids.length} 条  ${dim(ids.slice(0, 6).join(" "))}`);
}
tip("AND 求交集时从最短的倒排链开始 —— 真引擎也是这么优化的（跳表 skip list 还能再快一截）。");

// ─────────────────────────────────────────────────────────────
step(4, "短语查询：为什么必须存位置");

console.log(bold("  ① 原文里连续出现的片段 —— 严格相邻就能命中"));
for (const phrase of ["自清洁基站", "个月更换", "高效滤网"]) {
  const ids = ix.phrase(phrase, 0);
  console.log(`     "${phrase}"  slop=0  →  ${ids.length ? green(ids.join(" ")) : red("0 条")}`);
}

console.log(bold("\n  ② 中间隔了别的词 —— 这才是 slop 的用武之地"));
console.log(dim("     《滤网与耗材更换周期》原文：「高效滤网（RK-F1）建议每 3 个月更换一次」"));
console.log(dim("     「滤网」和「建议」中间隔着 RK-F1，位置差 4"));
for (const slop of [0, 2, 4]) {
  const ids = ix.phrase("滤网 建议", slop);
  console.log(`     "滤网 建议"  slop=${slop}  →  ${ids.length ? green(ids.join(" ")) : red("0 条")}`);
}

console.log(bold("\n  ③ 一个二元组分词绕不过去的坎"));
console.log(`     "滤网更换"  slop=0  →  ${red("0 条")}     "滤网更换"  slop=6  →  ${red("0 条")}`);
console.log(dim(`
     原文里「滤网」和「更换」不挨着，二元组分词切出来的是 滤网 / 网更 / 更换，
     而「网更」这个桥接词元${bold("在索引里根本不存在")} —— 不管 slop 放多宽都救不了。
     写成 "滤网 更换"（中间加空格）才是对的：那样切出来就是两个独立词元，slop 才有意义。

     ⭐ 结论：${bold("二元组分词下，短语查询对「用户连着打出来的词」很敏感。")}
        这也是生产上中文要上真分词库（IK / jieba）的原因之一 —— 第 05 / 08 课会讲。`));

// ─────────────────────────────────────────────────────────────
step(5, "中文分词：三种切法，三种命运");

const modes = [
  ["standard 二元组", { mode: "standard" }, "滤网 → 滤网 / 网多 / 多久"],
  ["cjk1 一元切分", { mode: "cjk1" }, "滤网 → 滤 / 网"],
  ["keyword 不切", { mode: "keyword" }, "整段当一个词"],
];
console.log("  同一句「滤网多久换一次」的切分结果：\n");
for (const [name, opts] of modes) {
  console.log(`  ${bold(padEndWide(name, 20))} ${analyze("滤网多久换一次", opts).join(" / ")}`);
}

const results = [];
for (const [name, opts] of modes) {
  const idx = new InvertedIndex({ analyzer: opts }).add(ALL);
  results.push(await evaluate(name, (q) => idx.search(q, { k: 5, analyzer: opts }).map((r) => r.id), QUERIES));
}
console.log("");
report(results, await import("../../lib/pretty.js"));

console.log(`
  ${bold("一元切分的 Recall 居然是最高的")} —— 这个结果可能和你预期相反，值得说清楚：

  一元切分把「一次」拆成「一」和「次」，${bold("能匹配上的东西变多了")}，所以召回高、MRR 也好看。
  代价写在 Precision 那一列：${red("它是三者里最低的")} —— 捞回来的东西里有很大一部分是噪声。

  ${yellow("而且这个优势是「小语料特供」的：")}
  32 条文档时，噪声再多也就那么几条，排序还能兜住；
  等语料涨到几十万条，「一」「次」这种字会命中${bold("几乎所有文档")}，
  倒排链长得离谱、IDF 几乎为零，一元切分就会彻底失控。

  ${bold("keyword")} 得 0 分很正常：它压根不切词，${dim("但它是精确匹配、聚合、排序的唯一正确选择 —— 用途不同而已")}。

  ⭐ 这一步真正的收获不是「谁赢了」，而是：${cyan("分词方式一改，四个指标全变。")}
     所以第 03 课我们要先把评测搭起来 —— 否则你根本不知道自己是在优化还是在瞎改。
     生产上中文该用什么？${cyan("IK / jieba / zhparser 这类真分词库")}，第 05 课和第 08 课会讲怎么接。`);

// ─────────────────────────────────────────────────────────────
step(6, "复现那个经典 bug：明明有数据，就是搜不到");

const idxA = new InvertedIndex({ analyzer: { mode: "standard" } }).add(ALL); // 索引侧：二元组
console.log(dim("  索引侧用 standard（二元组），查询侧故意用 cjk1（一元）——"));
const wrong = idxA.search("滤网", { k: 3, analyzer: { mode: "cjk1" } });
const right = idxA.search("滤网", { k: 3, analyzer: { mode: "standard" } });
console.log(`  ${red("✗ 分析器不一致")}：查「滤网」→ ${wrong.length ? wrong.map((r) => r.id).join(" ") : red("0 条")}`);
console.log(`  ${green("✓ 分析器一致")}：查「滤网」→ ${right.map((r) => r.id).join(" ")}`);
console.log(dim(`
  索引里存的是「滤网」这个二元组，查询切成了「滤」和「网」两个一元词 —— 词典里根本没有这两个 key。
  在真 ES 里，这个 bug 最常见的形态是：${bold("给 text 字段用了 term 查询")}（第 05 课复现）。`));

// ─────────────────────────────────────────────────────────────
step(7, "三个便宜又好用的召回补丁");

console.log(bold("  ① 同义词展开（查询侧）"));
query("滤芯多久换");
const noSyn = ix.search("滤芯多久换", { k: 3 });
const withSyn = ix.search("滤芯多久换", { k: 3, analyzer: { synonyms: true } });
console.log(`    不展开 → ${noSyn.length ? noSyn.map((r) => r.id).join(" ") : red("0 条")}`);
console.log(`    展开后 → ${green(withSyn.map((r) => r.id).join(" "))}   ${dim(`滤芯 → ${SYNONYMS.get("滤芯").join("/")}`)}`);
console.log(dim("    同义词表是性价比最高的召回手段：一行配置，立刻见效。缺点是要人工维护、会引入噪声。"));

console.log(bold("\n  ② edge_ngram：搜索框的「输入即提示」"));
console.log(`    "扫地机器人" → ${edgeNgram("扫地机器人").map((g) => cyan(g)).join(" ")}`);
console.log(dim("    把这些前缀都写进索引，用户打一个「扫」字就能提示 —— 代价是索引膨胀好几倍。"));

console.log(bold("\n  ③ 编辑距离：拼写纠错 / fuzzy 查询的底层"));
for (const [a, b] of [["rk810", "rk-810"], ["滤网", "滤芯"], ["扫地机", "扫地鸡"]]) {
  console.log(`    ${a} ↔ ${b} = ${editDistance(a, b)}`);
}
console.log(dim("    ES 的 fuzziness:AUTO 大致就是「4 个字符以内允许错 1 个，超过允许错 2 个」。"));

outro([
  "分析器四道工序：char_filter → tokenizer → token_filter → tokens",
  "倒排链里存的是 (docId, tf, pos)，pos 撑起了短语查询",
  "中文三种切法各有用途：二元组稳、一元召回高、keyword 用于精确匹配",
  "「搜不到」的头号原因：索引侧和查询侧分析器不一致",
  "同义词表是性价比最高的召回补丁",
  "换一种分词，四个指标全变 —— 所以必须先有评测（第 03 课）",
], "02");
