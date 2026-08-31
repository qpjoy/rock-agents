// 第 12 课 · 混合检索 + 重排：把分数打上去
// 运行：npm run lesson 12
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, query, padEndWide } from "../../lib/pretty.js";
import { ALL, QUERIES, titleOf } from "../../lib/corpus.js";
import { InvertedIndex } from "../../lib/invert.js";
import { getEmbedder, FlatIndex } from "../../lib/vector.js";
import { rrf, weightedSum, minMax, heuristicRerank } from "../../lib/fuse.js";
import { analyze } from "../../lib/text.js";
import { evaluate, report, perQuery, bootstrapDiff } from "../../lib/metrics.js";
import { llmReady, warnNoLLM, json } from "../../lib/llm.js";
import * as P from "../../lib/pretty.js";

banner("🔀", "混合检索与重排");

const embedder = getEmbedder();
const bm25 = new InvertedIndex().add(ALL);
const flat = new FlatIndex(embedder);
await flat.add(ALL);

const kw = (q, k = 20) => bm25.search(q, { k }).map((r) => ({ id: r.id, doc: r.doc, score: r.score }));
const vec = async (q, k = 20) => (await flat.search(q, { k })).map((r) => ({ id: r.id, doc: r.doc, score: r.score }));

// ─────────────────────────────────────────────────────────────
step(1, "第一个坑：两路分数根本不可比");

const Q = "滤网多久换一次";
query(Q);
const a = kw(Q, 5), b = await vec(Q, 5);
table(
  ["排名", "BM25 结果", "BM25 分数", "向量结果", "余弦分数"],
  a.map((r, i) => [`#${i + 1}`, r.doc.title.slice(0, 16), r.score.toFixed(3), b[i]?.doc.title.slice(0, 16) ?? "", b[i]?.score.toFixed(3) ?? ""]),
);
console.log(`
  ${red("BM25 分数能到 " + a[0].score.toFixed(1) + "，余弦相似度最大只有 1。直接相加会发生什么？")}`);

const naive = new Map();
for (const r of [...a, ...b]) naive.set(r.id, (naive.get(r.id) ?? 0) + r.score);
const naiveTop = [...naive].sort((x, y) => y[1] - x[1]).slice(0, 3);
console.log(`  直接相加的 top3：${naiveTop.map(([id, s]) => `${id}(${s.toFixed(2)})`).join("  ")}`);
console.log(dim(`  → 排序几乎完全由 BM25 决定，向量那一路等于没参与。${bold("融合成了摆设。")}\n`));

console.log(bold("  两种正确做法："));
const wsum = weightedSum([a, b], { weights: [0.5, 0.5], topK: 3 });
const rrfTop = rrf([a, b], { topK: 3 });
table(
  ["方法", "怎么做", "top3", "优点", "缺点"],
  [
    ["加权归一化", "各自 min-max 到 0~1 再加权", wsum.map((r) => r.id).join(" "), "能调权重", red("分数分布一变就要重调")],
    [bold("RRF"), "只看排名：Σ 1/(60+rank)", green(rrfTop.map((r) => r.id).join(" ")), green("免调参、对分布免疫"), "丢掉了分数里的信息"],
  ],
);
console.log(`
  ${bold("RRF 的算式：")}  score(doc) = Σ  ${cyan("1 / (k + rank)")}     ${dim("k 惯例取 60，rank 从 1 开始")}

    ${dim("两路都第 1        → 1/61 + 1/61 = 0.0328")}
    ${dim("一路第 2、一路第 3 → 1/62 + 1/63 = 0.0320   ← 「两边都还行」")}
    ${dim("一路第 1、一路没中 → 1/61 + 0    = 0.0164   ← 输给上面那个")}

  ${green("k=60 的作用是压平头部差距")}：让「第 1 名」和「第 2 名」的差别没那么悬殊，
  ${dim("这样一路的绝对第一，压不过另一路两个稳定的前几名 —— 这正是我们想要的「共识」行为。")}
  ${bold("ES 8.x 的 rrf retriever、pgvector 的那段 CTE SQL（第 09 课），用的都是这个公式。")}`);

// ─────────────────────────────────────────────────────────────
step(2, "逐级加料：看每一步到底涨了多少");

const rerankLLM = async (q, cands) => {
  const listed = cands.map((c, i) => `[${i}] 《${c.doc.title}》${(c.doc.body ?? "").slice(0, 60)}`).join("\n");
  const out = await json([
    { role: "system", content: "你是检索重排器。只输出 JSON。" },
    { role: "user", content: `用户问题：「${q}」\n\n候选片段：\n${listed}\n\n把最能回答这个问题的片段排在前面，输出 {"order": [序号数组]}，只保留最相关的 5 个。` },
  ]);
  const order = (out.order ?? []).filter((i) => Number.isInteger(i) && cands[i]);
  const picked = order.map((i) => cands[i]);
  for (const c of cands) if (!picked.includes(c)) picked.push(c);
  return picked.slice(0, 5);
};

const runs = [
  ["① 只有 BM25", (q) => kw(q, 5).map((r) => r.id)],
  ["② 只有向量", async (q) => (await vec(q, 5)).map((r) => r.id)],
  ["③ RRF 融合", async (q) => rrf([kw(q, 20), await vec(q, 20)], { topK: 5 }).map((r) => r.id)],
  ["④ RRF + 启发式重排", async (q) => {
    const fused = rrf([kw(q, 20), await vec(q, 20)], { topK: 20 });
    return heuristicRerank(q, fused, { analyze, topK: 5 }).map((r) => r.id);
  }],
];

const results = [];
for (const [name, fn] of runs) results.push(await evaluate(name, fn, QUERIES));

if (llmReady()) {
  console.log(dim("  正在跑 LLM 重排（12 个查询并发调用模型，约 10~40 秒）...\n"));
  try {
    // 并发跑完所有查询，再喂给 evaluate —— 否则 12 次串行调用要等很久
    const cache = new Map();
    await Promise.all(QUERIES.map(async (item) => {
      const fused = rrf([kw(item.q, 20), await vec(item.q, 20)], { topK: 10 });
      cache.set(item.q, (await rerankLLM(item.q, fused)).map((r) => r.id));
    }));
    results.push(await evaluate("⑤ RRF + LLM 重排", (q) => cache.get(q) ?? [], QUERIES));
  } catch (e) {
    console.log(yellow(`  LLM 重排失败，跳过这一栏（${String(e.message).slice(0, 80)}）\n`));
  }
} else {
  warnNoLLM("LLM 重排这一栏");
}

report(results, P);
perQuery(results, QUERIES, P);

// 诚实地读一遍成绩表：赢了就说赢了，输了也要说清为什么
const [bmR, vecR, rrfR, heurR] = results;
if (rrfR.ndcg < vecR.ndcg) {
  console.log(yellow(`
  ${bold("先别急着庆祝：RRF 的 nDCG 反而比纯向量低了 " + ((vecR.ndcg - rrfR.ndcg) * 100).toFixed(1) + " 个点。")}
  ${dim("这是真跑出来的结果，不是我安排的。原因是本轨道默认的玩具嵌入器「作弊」太强（第 10 课有红字说明），")}
  ${dim("向量那一路强得不真实，融合进一个更弱的 BM25 反而拖了后腿 —— 这恰好就是下一节要讲的现象。")}
  ${green("配上真实嵌入模型跑一遍，两路实力接近时，RRF 通常就会稳定地赢过任何一路。")}`));
}
if (heurR.ndcg < rrfR.ndcg) {
  console.log(red(`
  ${bold("启发式重排也倒退了 " + ((rrfR.ndcg - heurR.ndcg) * 100).toFixed(1) + " 个点。")}
  ${dim("它那几条规则（标题命中、词覆盖率、长度惩罚）是通用启发式，并不适配这份语料。")}
  ${bold("这说明一件很重要的事：重排不是「加上去就变好」的魔法，规则型重排必须按业务调、按评测调。")}`));
}

const boot = bootstrapDiff(results[2], results[0], { metric: "recall" });
console.log(`
  ${bold("RRF 相比纯 BM25，Recall 的差距：")}${((results[2].recall - results[0].recall) * 100).toFixed(1)} 个点
  95% 置信区间 ${bold(`[${(boot.lo * 100).toFixed(1)}, ${(boot.hi * 100).toFixed(1)}]`)} → ${boot.significant ? green("差距显著") : yellow("样本太少，判不了（第 03 课那件事）")}`);

// ─────────────────────────────────────────────────────────────
step(3, "⚠️ 混合检索不是免费的午餐");

console.log(`
  ${bold("融合的前提是「两路都得有点本事」。")}

  如果有一路明显拉胯（比如你的嵌入模型不行、或者语料是纯型号表格），
  RRF ${red("不但救不了它，还得分一半排名权重给它")} —— 把好的那一路的正确答案往下挤。

  ${green("正确的上线顺序：")}
    ${bold("① 先分别测两路的 Recall")}
    ${bold("② 有一路明显差 → 先修那一路")}${dim("（换嵌入模型、改分词、调 chunk）")}
    ${bold("③ 两路都还行了 → 再上 RRF，通常能再涨几个点")}
    ${bold("④ 最后才是重排")}

  ${yellow(bold("「别人都在用混合检索所以我也上」，是最容易踩进去的坑。"))}`);

// ─────────────────────────────────────────────────────────────
step(4, "召回要多宽：一个必须自己量的参数");

const widths = [3, 5, 10, 20, 50];
const widthRows = [];
for (const w of widths) {
  const r = await evaluate(`每路取 ${w}`, async (q) => rrf([kw(q, w), await vec(q, w)], { topK: 5 }).map((x) => x.id), QUERIES);
  widthRows.push([`每路召回 ${w} 条`, (r.recall * 100).toFixed(1) + "%", (r.ndcg * 100).toFixed(1) + "%"]);
}
table(["召回宽度", "Recall@5", "nDCG@5"], widthRows);
console.log(`
  ${bold("规律：召回宽度涨到某个点之后就不再涨了")} —— 因为该找到的都找到了，再宽只是多花时间。
  ${dim("生产上的常见配置：每路召回 50~100 条 → RRF → 重排 top-50 → 最终返回 5~10 条。")}

  ${green("这个数必须自己量")}：语料越杂、查询越难，需要的召回宽度越大。
  ${dim("而它直接决定了你的重排成本 —— cross-encoder 重排 100 条和 20 条，延迟差 5 倍。")}`);

// ─────────────────────────────────────────────────────────────
step(5, "重排：三个档次");

table(
  ["档次", "怎么做", "延迟", "效果", "什么时候用"],
  [
    ["启发式", "标题命中、覆盖率、时效性、业务权重", green("~0ms"), "小幅提升", bold("永远该有 —— 业务规则只能放这儿")],
    [bold("cross-encoder"), "query 和文档拼在一起过模型", "50~200ms", green(bold("提升最大")), bold("生产标配（bge-reranker / Cohere Rerank）")],
    ["LLM 重排", "让大模型给候选排序", red("500ms~几秒"), "好，但不稳定", "候选很少、或需要复杂推理时"],
  ],
);
console.log(`
  ${bold("为什么 cross-encoder 比向量准？")}

    ${dim("向量检索是「双塔」：query 和文档各自独立编码成向量，最后只比一个余弦值。")}
    ${dim("→ 快（文档向量能提前算好），但 query 和文档之间没有任何交互。")}

    ${dim("cross-encoder 把 query 和文档")}${bold("拼成一句话")}${dim("送进模型，每个词都能互相看到。")}
    ${dim("→ 准得多，但没法预计算 —— 每个 (query, 文档) 对都要现算一次。")}

  ${green("所以标准架构就是「先用双塔宽召回，再用 cross-encoder 精排少量」")} ——
  ${dim("和第 10 课那个「二值量化粗排 + 原始向量精排」是同一个思想：便宜的手段管数量，贵的手段管质量。")}`);

// ─────────────────────────────────────────────────────────────
step(6, "兜底：库里没有答案的时候");

const oos = QUERIES.find((x) => x.kind === "oos");
query(oos.q);
const oosHits = rrf([kw(oos.q, 20), await vec(oos.q, 20)], { topK: 3 });
oosHits.forEach((r, i) => console.log(`  ${i + 1}. ${r.score.toFixed(4)}  ${r.doc.title}`));
console.log(red(`
  ${bold("检索系统永远会返回「最像的那几个」，哪怕它们跟问题毫无关系。")}
  上面这三条没有一条能回答「预约上门维修」—— 但 RAG 系统会把它们喂给模型，
  模型很可能就顺着编出一个不存在的预约流程。\n`));

const normal = rrf([kw("滤网多久换一次", 20), await vec("滤网多久换一次", 20)], { topK: 3 });
console.log(`  ${bold("对比一下两次检索的分数：")}`);
console.log(`    有答案的查询   top1=${normal[0].score.toFixed(4)}  top3=${normal[2].score.toFixed(4)}`);
console.log(`    没答案的查询   top1=${oosHits[0].score.toFixed(4)}  top3=${oosHits[2].score.toFixed(4)}`);
const rawOos = (await vec(oos.q, 1))[0], rawOk = (await vec("滤网多久换一次", 1))[0];
console.log(`    ${dim("（同一次检索的原始余弦分）")}   有答案 ${bold(rawOk.score.toFixed(3))}   没答案 ${bold(rawOos.score.toFixed(3))}`);
console.log(yellow(`
  ${bold("看出来了吗？两次的 RRF top1 分数一模一样。")}因为 RRF 只看排名 —— 排第一就是排第一，
  它${bold("根本不知道")}这个第一名到底像不像。${red("所以「RRF 分数低于阈值就拒答」这条路，是走不通的。")}

  ${green("而原始余弦分那一行是有区分度的（" + rawOk.score.toFixed(3) + " vs " + rawOos.score.toFixed(3) + "）。")}
  ${bold("所以要做阈值兜底，必须回头去看某一路的原始分数，而不是融合后的分数。")}
  ${dim("（但原始分的阈值也很脆：换个嵌入模型、换批语料就得重调。所以下面那张表里它只排「一般」。）")}`));

table(
  ["兜底手段", "怎么做", "可靠性", "代价"],
  [
    ["原始相似度阈值", "看向量那一路的余弦分（不是 RRF 分）", yellow("一般"), "阈值要按语料调，换模型就得重调"],
    ["分数落差", "top1 和 top5 的差距很小 → 可能都不相关", yellow("一般"), "免费"],
    [bold("LLM 自检"), '让模型先判断「这些内容能不能回答问题」', green("好"), "一次额外调用"],
    ["提示词兜底", '「内容不足以回答就说不知道」', green(bold("必做，且免费")), "模型不一定听话"],
    ["检索质量分级", "corrective RAG：不够好就改写重搜 / 转联网", green("最好"), "延迟和复杂度都上去了"],
  ],
);
console.log(green(`
  ⭐ ${bold("最低配的兜底组合（几乎零成本，强烈建议默认就有）：")}
     ${bold("① 提示词里写死「只用给定内容回答，不足就说不知道」")}
     ${bold("② 评测集里放几条 oos 题，每次改动都跑一遍")}
     ${dim("光这两条就能挡掉大部分「一本正经地胡说」。")}`));

// ─────────────────────────────────────────────────────────────
step(7, "一条完整的生产检索链路");

console.log(`
   用户查询
      ↓
   ${bold("① 预处理")}      纠错 · 多轮指代消解 · 意图识别（要不要走检索）
      ↓
   ${bold("② 多路召回")}    ${dim("并行发出，各取 50~100 条")}
      ├─ BM25 / ES         ${dim("← 精确串、型号、专有名词")}
      ├─ 向量 / ANN         ${dim("← 语义、口语化说法")}
      └─ 结构化过滤         ${red("← 权限、租户、上下架：这一路是硬约束，必须在召回层生效")}
      ↓
   ${bold("③ 融合")}        RRF（k=60）
      ↓
   ${bold("④ 重排")}        cross-encoder 精排 top-50 → top-10
      ↓
   ${bold("⑤ 业务调整")}    ${dim("时效性、置顶、降权、去重（MMR）")}
      ↓
   ${bold("⑥ 兜底判断")}    ${dim("够不够好？不够 → 改写重搜 / 拒答 / 转人工")}
      ↓
   ${bold("⑦ 组装上下文")}  ${dim("带序号、带来源、重要的放两头、卡 token 预算")}
      ↓
    交给 LLM

  ${yellow(bold("注意 ② 里那条红色的：权限过滤必须在召回层，不能在重排层，更不能靠提示词。"))}`);

outro([
  "两路分数不可比，直接相加 = 让 BM25 一家独大",
  "RRF 只看排名：Σ 1/(60+rank)，免调参、对分布免疫",
  "融合的前提是两路都有本事 —— 先修弱的那一路，再谈融合",
  "召回宽度涨到某个点就不再涨，这个数必须自己量",
  "cross-encoder 准是因为 query 和文档有交互，代价是没法预计算",
  "RRF 分数不能当置信度用 —— 它不知道第一名到底像不像",
  "权限过滤必须在召回层生效",
], "13");
