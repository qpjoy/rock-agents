// 第 02 课 · 相关性排序：BM25 到底在算什么
// 运行：npm run lesson 02
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, query, hit, warn, padEndWide, padAnsi } from "../../lib/pretty.js";
import { ALL, QUERIES } from "../../lib/corpus.js";
import { InvertedIndex } from "../../lib/invert.js";
import { analyze } from "../../lib/text.js";
import { evaluate, report } from "../../lib/metrics.js";
import * as P from "../../lib/pretty.js";

banner("⚖️", "相关性排序：BM25");

const ix = new InvertedIndex().add(ALL);

// ─────────────────────────────────────────────────────────────
step(1, "把一次打分拆开看");

query("滤网多久换一次");
const hits = ix.search("滤网多久换一次", { k: 3, explain: true });
for (const [i, r] of hits.entries()) {
  hit(i + 1, r.score, r.doc.title, r.id);
  const rows = r.detail.filter((d) => d.contrib > 0).map((d) => [d.term, d.tf, d.idf, d.contrib]);
  if (rows.length) table(["词元", "tf 词频", "idf 稀有度", "得分贡献"], rows);
}
console.log(dim(`  （「换一」这种看着莫名其妙的词元是二元组分词的产物。它恰恰很罕见 → IDF 高 → 贡献大，
   这既是二元组的运气，也是它的隐患：切出来的「词」不受你控制。）`));

console.log(`
  ${bold("总分 = 每个命中词元的贡献之和")}，而每个词元的贡献是：

    contrib = ${cyan("IDF(词)")} × ${green("(tf × (k1+1)) / (tf + k1 × (1 - b + b × 文档长度/平均长度))")}
              └ 越罕见越值钱 ┘   └────── 词频，但会饱和 ──────┘   └── 长文档打折 ──┘
`);

// ─────────────────────────────────────────────────────────────
step(2, "① TF 饱和：出现 100 次，不该是出现 1 次的 100 倍");

const k1 = 1.2;
console.log("  同一个词在文档里出现 n 次，两种算法给的分：\n");
console.log(`  ${padEndWide("n（词频）", 12)}${padEndWide("TF-IDF（线性）", 22)}BM25（饱和）`);
for (const n of [1, 2, 3, 5, 10, 20, 50, 100]) {
  const linear = n;
  const sat = (n * (k1 + 1)) / (n + k1);
  const bar = (v, max) => "█".repeat(Math.round((v / max) * 18));
  console.log(
    `  ${padEndWide(String(n), 12)}${padAnsi(red(bar(linear, 100)) + " " + linear.toFixed(2), 26)}` +
      `${green(bar(sat, 2.5))} ${sat.toFixed(2)}`,
  );
}
console.log(`
  BM25 的饱和上限是 ${bold("k1 + 1 = " + (k1 + 1).toFixed(1))}，怎么刷词频都突破不了。

  ${yellow("为什么这很重要？")}因为 TF-IDF 的线性词频是可以被${bold("刷")}的：
  在页面底部塞一百遍「扫地机器人」，TF-IDF 就把你排到第一 —— 这是 2005 年之前 SEO 的标准操作。
  BM25 一句「够了就行」，直接把这条路堵死了。`);

// ─────────────────────────────────────────────────────────────
step(3, "② IDF：罕见词才是硬通货");

const probes = ["rk-810", "滤网", "机器", "清洁", "保修", "zhparser"];
table(
  ["词元", "出现在几篇文档", "IDF", "含义"],
  probes.map((t) => {
    const df = ix.posting(t).size;
    const idf = ix.idf(t);
    return [
      t, `${df} / ${ix.size}`, idf.toFixed(3),
      df === 0 ? dim("库里没有") : idf > 1.7 ? green("相对罕见 → 命中它几乎锁定答案") : dim(yellow("这个库里挺常见 → 命中了说明不了太多")),
    ];
  }),
);
console.log(yellow(`
  注意 ${bold("rk-810")}：在真实的百万级商品库里它是个罕见得不得了的词，
  但在这个只有 32 条、每条都在聊 RK 系列的小库里，它出现在 10/32 篇文档中 —— 反而算常见。

  ⭐ ${bold("IDF 永远是相对于「你这个库」而言的。")}
     同一个词在不同索引里价值完全不同，这也是为什么第 06 课里
     「分片各算各的 IDF」会成为一个真实存在的线上问题。`));
tip("IDF 是关键词检索最锋利的武器，也是向量检索最难对付的对手 —— 第 12 课会看到这场对决。");

// ─────────────────────────────────────────────────────────────
step(4, "③ b：长文档要不要打折");

const short = ix.docs.get("P09");   // 短文档
const long = ix.docs.get("D03");    // 长文档
console.log(dim(`  短文档 P09《${short.title}》 ${analyze(short.body).length} 个词元`));
console.log(dim(`  长文档 D03《${long.title}》 ${analyze(long.body).length} 个词元`));
console.log(dim(`  平均文档长度 avgdl = ${ix.avgdl.toFixed(1)}\n`));

table(
  ["b 取值", "含义", "查「更换」时 P09 得分", "D03 得分", "谁排前面"],
  [0, 0.5, 0.75, 1].map((b) => {
    const t = new InvertedIndex({ b }).add(ALL);
    const s = t.scoreTerms(analyze("更换"));
    const a = s.get("P09") ?? 0, c = s.get("D03") ?? 0;
    return [
      String(b),
      dim(b === 0 ? "完全不看长度" : b === 1 ? "完全按长度打折" : b === 0.75 ? "ES 默认" : "折中"),
      a.toFixed(3), c.toFixed(3),
      Math.abs(a - c) < 1e-6 ? dim("平手") : a > c ? green("短文档 P09") : yellow("长文档 D03"),
    ];
  }),
);
console.log(dim(`
  直觉：长文档天然更容易撞上词，如果不打折，一篇什么都聊两句的长文会在所有查询里都冒头。
  b=0.75 是 Lucene 二十年跑出来的经验值。`));

// ─────────────────────────────────────────────────────────────
step(5, "那我把 k1 和 b 调一调，是不是能更好？");

const grid = [];
for (const k of [0.5, 1.2, 2.0, 3.0]) {
  for (const b of [0, 0.4, 0.75, 1]) {
    const t = new InvertedIndex({ k1: k, b }).add(ALL);
    const r = await evaluate(`k1=${k} b=${b}`, (q) => t.search(q, { k: 5 }).map((x) => x.id), QUERIES);
    grid.push({ k1v: k, bv: b, ...r });
  }
}
const best = grid.reduce((a, x) => (x.ndcg > a.ndcg ? x : a));
const dflt = grid.find((x) => x.k1v === 1.2 && x.bv === 0.75);
table(
  ["k1 \\ b", "b=0", "b=0.4", "b=0.75", "b=1"],
  [0.5, 1.2, 2.0, 3.0].map((k) => [
    `k1=${k}`,
    ...[0, 0.4, 0.75, 1].map((b) => {
      const g = grid.find((x) => x.k1v === k && x.bv === b);
      const s = (g.ndcg * 100).toFixed(1) + "%";
      return g === best ? green(bold(s)) : k === 1.2 && b === 0.75 ? cyan(s) : s;
    }),
  ]),
);
console.log(dim(`   （格子里是 nDCG@5；${cyan("青色")} = ES 默认值 k1=1.2/b=0.75；${green("绿色")} = 本次最优）`));
console.log(`
  最优 ${bold(best.name)} → nDCG ${(best.ndcg * 100).toFixed(1)}%
  默认 ${bold("k1=1.2 b=0.75")} → nDCG ${(dflt.ndcg * 100).toFixed(1)}%
  差距：${bold(((best.ndcg - dflt.ndcg) * 100).toFixed(1) + " 个点")}`);

warn("别为这点差距高兴 —— 12 个查询的评测集，这个「最优」大概率是过拟合出来的噪声。");
console.log(dim(`
  ⭐ 生产建议：${bold("k1 / b 是最不值得调的两个参数。")}
     它们的收益是个位数百分点，而且极易过拟合；同样的精力花在
     「换个分词器」「加同义词」「上混合检索」上，收益是几十个点。
     真要调，评测集至少几百条，而且要留出测试集。`));

// ─────────────────────────────────────────────────────────────
step(6, "④ 字段加权：标题命中比正文命中值钱（但有个大坑）");

// 语料里的 body 字段本来就是「标题。正文」拼出来的 —— 这一步我们把两种拼法都试一遍
const withTitle = ALL;
const noTitle = ALL.map((d) => ({ ...d, body: `${d.text ?? ""} ${(d.tags ?? []).join(" ")}` }));

function build(docs) {
  return { ti: new InvertedIndex().add(docs, "title"), bi: new InvertedIndex().add(docs, "body") };
}
function runner(idx, boost) {
  return (q) => {
    const terms = analyze(q);
    const merged = new Map(idx.bi.scoreTerms(terms, 1));
    for (const [id, v] of idx.ti.scoreTerms(terms, boost)) merged.set(id, (merged.get(id) ?? 0) + v);
    return [...merged].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => id);
  };
}

const A = build(withTitle), B = build(noTitle);
const res = [];
for (const b of [0, 1, 3, 10]) res.push(await evaluate(`body 含标题 · title^${b}`, runner(A, b), QUERIES));
for (const b of [0, 1, 3, 10]) res.push(await evaluate(`body 不含标题 · title^${b}`, runner(B, b), QUERIES));
report(res, P);

console.log(`
  ${bold("看下半张表：body 不含标题时，title^0 → title^3 把 nDCG 从 55.7% 拉到了 62.5%，涨了近 7 个点。")}
  标题是作者亲手写的「这段在讲什么」，信息密度远高于正文，加权当然有用。

  ${red("再看上半张表：body 已经含标题时，加权不但没用，还越加越差。")}

  ⭐ 这就是那个大坑：${bold("字段重叠时，加权 = 重复计分。")}
     标题里的词已经在 body 里算过一次分了，再单独加权等于把它算了两遍 ——
     结果就是「标题短、恰好撞上一个词」的文档被顶到前面，真正对的答案被挤下去。

  ${yellow("在真 ES 里，这个坑长这样：")}
     mapping 里用 ${cyan("copy_to")} 把 title 拷进了一个 all 字段，
     查询又写 ${cyan('multi_match: fields: ["title^3", "all"]')} —— 恭喜，重复计分了。

  ${green("正确姿势：先想清楚字段之间有没有重叠，再决定要不要加权，最后用评测验证。")}
     ${dim("——「加权几乎总是正收益」这种经验之谈，在你自己的数据上不一定成立。这就是第 03 课存在的意义。")}`);

// ─────────────────────────────────────────────────────────────
step(7, "最后一个坑：BM25 分数不能当阈值用");

const q1 = ix.search("滤网", { k: 1 })[0];
const q2 = ix.search("保修政策", { k: 1 })[0];
console.log(`  查「滤网」    第一名得分 ${bold(q1.score.toFixed(3))}  ${dim(q1.doc.title)}`);
console.log(`  查「保修政策」 第一名得分 ${bold(q2.score.toFixed(3))}  ${dim(q2.doc.title)}`);
console.log(red(`
  这两个分数${bold("完全不可比")}。BM25 分数没有上限、没有量纲，取决于查询有几个词、词有多罕见、库有多大。

  所以下面这些做法都是错的：
    ✗ "score < 5 就算没搜到"        → 换个查询这个阈值就废了
    ✗ 把 ES 分数直接和余弦相似度相加  → 量纲不同，等于让 BM25 一家独大（第 12 课细讲）
    ✗ 拿今天的分数和上周的比          → 库变了，IDF 就变了

  正确做法：${green("只比较同一次查询内部的相对排名")}，或者用 RRF 这种只看排名的融合方式。`));

outro([
  "BM25 = IDF × 饱和词频 × 长度归一化，三项各司其职",
  "TF 饱和堵死了「堆关键词刷排名」这条路",
  "IDF 让罕见词成为硬通货 —— 这是关键词检索最锋利的武器",
  "k1 / b 是最不值得调的参数，别在这上面浪费时间",
  "字段加权有没有用，取决于字段之间有没有重叠 —— 重叠就是重复计分",
  "BM25 分数不可比，永远不要拿它当阈值",
], "03");
