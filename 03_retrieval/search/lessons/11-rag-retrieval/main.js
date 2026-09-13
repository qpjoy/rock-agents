// 第 11 课 · RAG 检索链路：和普通搜索到底差在哪
// 运行：npm run lesson 11
import { banner, step, tip, outro, table, dim, bold, green, red, yellow, cyan, warn, code, query } from "../../lib/pretty.js";
import { ALL, DOCS, QUERIES, titleOf } from "../../lib/corpus.js";
import { InvertedIndex } from "../../lib/invert.js";
import { getEmbedder, FlatIndex, dot } from "../../lib/vector.js";
import { mmr } from "../../lib/fuse.js";
import { evaluate, report } from "../../lib/metrics.js";
import { llmReady, warnNoLLM, chat, json } from "../../lib/llm.js";
import * as P from "../../lib/pretty.js";

banner("📚", "RAG 检索链路");

// ─────────────────────────────────────────────────────────────
step(1, "同样是检索，目标完全不同");

table(
  ["", "普通搜索（给人看）", "RAG 检索（给模型吃）"],
  [
    ["结果给谁", "人的眼睛", "LLM 的上下文窗口"],
    ["返回什么", "标题 + 摘要 + 链接", bold("完整的正文片段 —— 模型只能看到你给的这些")],
    ["返回多少", "10 条一页，用户会翻页", "3~8 段，多了稀释注意力、烧 token"],
    ["最怕什么", "排第一的不相关（体验差）", red(bold("该给的没给 —— 模型会一本正经地编"))],
    ["核心指标", "nDCG、点击率", bold("Recall@k、忠实度")],
    ["有没有第二次机会", "有，用户会改词重搜", red("基本没有")],
    ["排序重要吗", "非常重要", "重要，但没召回重要"],
    ["结果要不要去重", "不太要（用户会自己跳过）", bold("要 —— 三段一模一样的内容 = 浪费三倍 token")],
  ],
);
console.log(`
  ${bold("一句话：")}${cyan("普通搜索允许你「差不多」，RAG 检索不允许你「漏」。")}

  ${dim("这解释了一个常见困惑：为什么 RAG 的检索调优方向，经常和搜索引擎的调优方向相反？")}
  ${dim("搜索页要「精」，宁可少给；RAG 要「全」，宁可多给（在预算内）。")}`);

// ─────────────────────────────────────────────────────────────
step(2, "切块：RAG 的第一个也是最重要的决定");

/** 按长度切块，带重叠 */
function chunk(docs, size, overlap = 0) {
  const out = [];
  for (const d of docs) {
    const text = d.text;
    if (text.length <= size) {
      out.push({ id: `${d.id}#0`, docId: d.id, title: d.title, body: `${d.title}。${text}` });
      continue;
    }
    let i = 0, n = 0;
    while (i < text.length) {
      const piece = text.slice(i, i + size);
      out.push({ id: `${d.id}#${n}`, docId: d.id, title: d.title, body: `${d.title}。${piece}` });
      i += size - overlap;
      n++;
    }
  }
  return out;
}

const strategies = [
  ["整篇不切", () => chunk(ALL, 100000)],
  ["切 60 字", () => chunk(ALL, 60)],
  ["切 60 字 + 重叠 20", () => chunk(ALL, 60, 20)],
  ["切 120 字 + 重叠 30", () => chunk(ALL, 120, 30)],
];

const embedder = getEmbedder();
const chunkResults = [];
for (const [name, fn] of strategies) {
  const chunks = fn();
  const ix = new FlatIndex(embedder);
  await ix.add(chunks);
  // 评测按「原文档」算命中：chunk 命中了，就算它所属的文档命中
  chunkResults.push({
    count: chunks.length,
    avgLen: Math.round(chunks.reduce((a, c) => a + c.body.length, 0) / chunks.length),
    ...(await evaluate(name, async (q) => {
      const hits = await ix.search(q, { k: 8 });
      return [...new Set(hits.map((h) => h.doc.docId))].slice(0, 5);
    }, QUERIES)),
  });
}
report(chunkResults, P);
table(["切块方案", "块数", "平均块长（含标题）"], chunkResults.map((r) => [r.name, r.count, r.avgLen + " 字"]));

console.log(dim(`
  ⚠️ 本课语料每篇本来就只有 90 字左右（已经差不多是一个 chunk 的大小），所以四种切法差距不大。
     ${bold("别把这几个数字当结论 —— 要带走的是方法：切块方案必须在你自己的语料上用评测跑出来。")}
     真实场景里（几千字的手册、PDF、网页），切块方案的差距经常是 20 个点以上。`));

console.log(`
  ${bold("切块的三个权衡：")}

  ${bold("块太大")} → ${dim("一块里混了好几个主题，向量被「平均」得谁都不像；喂给模型的无关内容也多")}
  ${bold("块太小")} → ${red("上下文被切断")}${dim("：「建议每 3 个月更换」和「高效滤网」被切到了两块里，检索到一块也答不了")}
  ${bold("重叠")}   → ${green("缓解切断问题")}${dim("，代价是块数变多、存储和检索成本上升")}

  ${yellow("生产上的经验值：")}
    · 中文 ${bold("300~600 字")}、英文 ${bold("500~1000 token")}，重叠 ${bold("10%~20%")}
    · ${bold("优先按结构切")}（标题、段落、Markdown 的 ##），实在没结构再按长度切
    · ${bold("每一块都要带上标题/路径")} —— 就像本课代码里那样 ${cyan("`${title}。${piece}`")}
      ${dim("这一步几乎免费，但对检索效果的提升往往比调 chunk size 大得多")}`);

console.log(green(`
  ${bold("还有一招叫「父子块」（small-to-big），值得单独记：")}
    ${dim("① 用小块（几十字）去检索 —— 小块向量更「纯」，命中率高")}
    ${dim("② 命中后，把它所在的大块（或整篇）取出来喂给模型 —— 模型拿到完整上下文")}
    ${dim("→ 检索用小块的精度，生成用大块的完整度。LangChain 里叫 ParentDocumentRetriever。")}`));

// ─────────────────────────────────────────────────────────────
step(3, "元数据：不是可选项");

code(`{
  "id": "D02#1",
  "text": "高效滤网（RK-F1）建议每 3 个月更换一次……",
  "metadata": {
    "doc_id":   "D02",                     // ← 父子块、去重要用
    "title":    "滤网与耗材更换周期",        // ← 拼进正文，也用于引用
    "source":   "help/maintenance/filter",  // ← 给用户看的出处链接
    "category": "保养",                     // ← 过滤（只搜某个分类）
    "updated":  "2026-05-02",              // ← 过滤 + 时效性排序
    "tenant":   "public",                  // ← 权限！多租户必须有
    "version":  3                           // ← 增量更新时判断要不要重算向量
  }
}`, "一个 chunk 应该长这样");

console.log(`
  ${red("没有 metadata 的 RAG 系统会在这四件事上翻车：")}
    ① ${bold("没法引用")} —— 模型答完了，用户问「哪儿看到的？」你答不上来
    ② ${bold("没法过滤")} —— 「只搜 2026 年之后的文档」做不到
    ③ ${red(bold("没法做权限"))} —— 甲租户的问题检索到了乙租户的文档，这是事故不是 bug
    ④ ${bold("没法增量更新")} —— 一篇文档改了，你不知道该删哪些 chunk

  ${green("其中第 ③ 条请务必在第一天就做")}：权限过滤是${bold("硬约束")}，必须放在检索的 filter 里，
  ${dim("绝不能寄希望于「让模型别说不该说的」。第 15 课会再强调一次。")}`);

// ─────────────────────────────────────────────────────────────
step(4, "上下文构造：给几条、按什么顺序");

const flat = new FlatIndex(embedder);
await flat.add(ALL);
const Q = "养猫掉毛严重用哪款主刷";
query(Q);
const qv = await embedder.embedQuery(Q);
const cands = flat.searchVector(qv, 8).map((r) => ({ ...r, vec: flat.items.find((i) => i.id === r.id).vec }));

console.log(bold("  纯按相似度取 top-5："));
cands.slice(0, 5).forEach((r, i) => console.log(`    ${i + 1}. ${r.score.toFixed(3)}  ${r.doc.title}`));

for (const lambda of [0.85, 0.5]) {
  const diverse = mmr(qv, cands, { lambda, topK: 5, sim: dot });
  const kept = diverse.some((r) => r.id === "P08");
  console.log(bold(`\n  MMR 去冗余，λ=${lambda}（λ 越大越看重相关性，越小越看重多样性）：`));
  diverse.forEach((r, i) => console.log(`    ${i + 1}. ${r.doc.title}`));
  console.log(kept
    ? green("    ✓ 正确答案《RK-B2 主刷》还在")
    : red("    ✗ 正确答案《RK-B2 主刷》被挤掉了 —— λ 调太小，多样性压过了相关性"));
}
console.log(`
  ${dim("MMR 每次挑「和查询最像、同时和已选内容最不像」的那条。")}
  ${dim("语料里有大量近似重复（同一篇文档的多个版本、FAQ 的不同问法）时，它能省下大量 token。")}

  ${yellow(bold("但请看上面 λ=0.5 那一栏：多样性给多了，正确答案会被挤出去。"))}
  ${dim("MMR 是「近似重复很多」时才该上的工具。语料本来就干净的话，它只会帮倒忙 —— 先量再上。")}`);

console.log(`
  ${bold("三条上下文构造的实用规则：")}

  ${bold("① Lost in the middle")}：模型对上下文${bold("开头和结尾")}的注意力显著高于中间。
     ${green("→ 把最相关的放最前面和最后面，把次要的夹在中间。")}

  ${bold("② token 预算要倒着算")}：上下文窗口 − 系统提示 − 对话历史 − ${bold("留给回答的空间")} = 能塞多少检索结果。
     ${dim("很多人塞满了窗口，然后发现模型没地方写答案了。")}

  ${bold("③ 每段都要带来源标记")}，像这样：`);
code(`【1】《滤网与耗材更换周期》(help/maintenance/filter)
高效滤网（RK-F1）建议每 3 个月更换一次……

【2】《宠物家庭使用建议》(help/tips/pets)
养猫养狗的家庭建议选择胶毛一体主刷……

—— 回答时请用【序号】标注你引用了哪一段；如果上面的内容不足以回答，请直说。`, "喂给模型的上下文格式");

// ─────────────────────────────────────────────────────────────
step(5, "查询改写：让「人话」变成「文档里的话」");

const hard = "它突然罢工了，按什么都没反应";
console.log(`  用户的原话：${bold(hard)}`);
console.log(dim(`  文档里的话：「如果按任何按键都没有反应、指示灯不亮，请先确认电量……」\n`));

if (!llmReady()) {
  warnNoLLM("查询改写演示");
  console.log(dim(`  没有模型也能理解这一步在干什么 —— 它就是让 LLM 把用户的口语翻译成检索友好的说法。`));
} else {
  console.log(dim("  正在让模型做三种改写（会真实调用一次模型）...\n"));
  try {
    const out = await json([
      { role: "system", content: "你是搜索查询改写助手，服务于一个扫地机器人客服知识库。" },
      { role: "user", content: `用户的问题：「${hard}」

请输出 JSON：
{
  "keywords": "改写成适合关键词检索的说法（用文档里可能出现的书面语，空格分隔）",
  "multi": ["从不同角度改写的3个查询"],
  "hyde": "假装你就是知识库里那篇能回答它的文档，写一段80字以内的正文（不要说'根据'之类的话）"
}` },
    ]);
    console.log(`  ${cyan("① 关键词改写")}  ${out.keywords}`);
    console.log(`  ${cyan("② 多查询扩展")}`);
    for (const m of out.multi ?? []) console.log(`     · ${m}`);
    console.log(`  ${cyan("③ HyDE 假想文档")}  ${dim(String(out.hyde).slice(0, 100))}`);

    const bm = new InvertedIndex().add(ALL);
    const before = bm.search(hard, { k: 3 }).map((r) => r.id);
    const after = bm.search(String(out.keywords), { k: 3 }).map((r) => r.id);
    const rankOf = (list) => list.indexOf("D04");
    const [rb, ra] = [rankOf(before), rankOf(after)];
    console.log(`
  ${bold("BM25 检索效果对比（标准答案是 D04《机器不动了怎么办》）：")}
    改写前：${before.map((id) => (id === "D04" ? green(id) : dim(id))).join(" ")}
    改写后：${after.map((id) => (id === "D04" ? green(id) : dim(id))).join(" ")}`);
    if (ra < 0 && rb >= 0) {
      console.log(red(`
    ${bold("改写把它改坏了。")}这不是我事先安排好的结果 —— 每次跑都可能不一样，模型这次的改写
    加进了「扫地机器人」这种在库里烂大街的词，把 IDF 稀释掉了，正确答案反而被挤出前三。

    ${green(bold("这正是上面那句「先量一量，涨了再上」的现场版。"))}
    ${dim("查询改写在很多项目里是负收益，尤其是当你的 BM25 那一路本来就工作得不错的时候。")}`));
    } else if (ra >= 0 && (rb < 0 || ra < rb)) {
      console.log(green(`
    ${bold("改写有效")}：正确答案的名次前进了。${dim("但别只看这一条 —— 拿整个评测集跑一遍再决定上不上。")}`));
    }
  } catch (e) {
    console.log(yellow(`  模型调用失败（${String(e.message).slice(0, 80)}），跳过这一步。`));
  }
}

table(
  ["改写方式", "做什么", "什么时候特别有效", "代价"],
  [
    ["关键词化", "口语 → 书面语/术语", "BM25 那一路", "一次 LLM 调用"],
    ["多查询（multi-query）", "一个问题拆成 3 个角度", bold("复合问题、模糊问题"), "3 倍检索开销"],
    [bold("HyDE"), "让模型先编一段「假答案」，用它去检索", bold("查询和文档措辞差异极大时"), "编错了会带偏"],
    ["实体/条件抽取", "抽出品牌、价格区间、时间", bold("电商、结构化意图"), "要设计 schema"],
    ["上下文改写", "把「它」「这个」替换成上一轮的实体", bold("多轮对话，必做"), "一次 LLM 调用"],
  ],
);
console.log(yellow(`
  ⚠️ 改写不是免费的：它${bold("加了一次 LLM 调用的延迟")}（几百毫秒到几秒），而且${bold("可能改错")}。
     ${green("先量一量：把改写前后的 Recall 跑一遍评测集，涨了再上。")}
     ${dim("最后一行「多轮对话的指代消解」是例外 —— 那个基本是必做项，不然「它多少钱」永远检索不到东西。")}`));

// ─────────────────────────────────────────────────────────────
step(6, "检索明明是对的，模型还是答错了");

table(
  ["现象", "根因", "怎么查", "解法"],
  [
    ["答案里有库里没有的信息", "模型在用自己的先验知识", "把上下文打出来看有没有", bold('提示词加「只用给定内容回答，没有就说不知道」')],
    ["答案对但引用错", "没有序号标记，模型瞎编来源", "看有没有【序号】", "每段带编号，要求标注"],
    ["长上下文里答错", red("lost in the middle"), "把正确那段挪到最前面再试", "重排 + 减少条数"],
    ["答案自相矛盾", "检索回来的几段本身就冲突", "人工读一遍上下文", bold("加时效性排序，旧文档降权/下线")],
    ["死活不用检索内容", "上下文格式混乱，模型没认出来", "换个清晰的分隔格式", "用【】或 XML 标签包裹每段"],
    ["库里没有却硬编", "没有兜底策略", bold("评测集里的 oos 题"), "第 12 课的「检索质量自检 + 拒答」"],
  ],
);
console.log(green(`
  ⭐ ${bold("排查 RAG 问题的第一步永远是：把喂给模型的上下文原样打印出来。")}
     ${dim("十次里有七次，你会发现问题出在检索，而不是模型 —— 该给的那段压根没在里面。")}`));

outro([
  "普通搜索允许「差不多」，RAG 检索不允许「漏」",
  "切块：中文 300~600 字 + 10~20% 重叠，优先按结构切",
  "每块都拼上标题 —— 几乎免费，收益常常大过调 chunk size",
  "metadata 不是可选项，尤其是权限字段",
  "上下文：MMR 去冗余、重要的放两头、token 预算倒着算",
  "查询改写有效但不免费，上线前先跑评测",
  "排查 RAG 问题第一步：把上下文原样打印出来",
], "12");
