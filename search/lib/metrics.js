// lib/metrics.js —— 检索评测：把「我觉得这样更好」变成一个数字
//
// 这是整条轨道最重要的一个文件。没有评测，调参就是玄学，换模型就是赌博。
//
// 四个指标，各回答一个不同的问题：
//   Recall@k   该找到的，找回来了几成？        —— RAG 最看重（漏了就没救了）
//   Precision@k 找回来的，有几成是对的？        —— 搜索结果页看重（用户不想翻垃圾）
//   MRR        第一个正确答案排在第几位？       —— 「手气不错」型场景看重
//   nDCG@k     排序质量（考虑分级相关性 + 位置）—— 综合性最强，业界主指标

/** 命中集合：rel 里分数 > 0 的都算相关 */
function relevantSet(rel) {
  return new Set(Object.entries(rel).filter(([, g]) => g > 0).map(([id]) => id));
}

export function recallAt(ids, rel, k) {
  const want = relevantSet(rel);
  if (!want.size) return null; // 没有标准答案（比如故意放的 out-of-scope 题）不参与算分
  const got = ids.slice(0, k).filter((id) => want.has(id)).length;
  return got / want.size;
}

export function precisionAt(ids, rel, k) {
  const want = relevantSet(rel);
  if (!ids.length) return 0;
  return ids.slice(0, k).filter((id) => want.has(id)).length / Math.min(k, ids.length);
}

export function reciprocalRank(ids, rel) {
  const want = relevantSet(rel);
  const i = ids.findIndex((id) => want.has(id));
  return i < 0 ? 0 : 1 / (i + 1);
}

/**
 * nDCG@k —— 归一化折损累计增益。名字吓人，其实两步：
 *   DCG  = Σ 相关度 / log2(位置+1)     位置越靠后，同样的相关度贡献越少（「折损」）
 *   nDCG = DCG / 理想排序的 DCG        除以满分，得到 0~1 的分数（「归一化」）
 */
export function ndcgAt(ids, rel, k) {
  const gain = (id) => rel[id] ?? 0;
  const dcg = ids.slice(0, k).reduce((a, id, i) => a + gain(id) / Math.log2(i + 2), 0);
  const ideal = Object.values(rel).sort((a, b) => b - a).slice(0, k)
    .reduce((a, g, i) => a + g / Math.log2(i + 2), 0);
  return ideal === 0 ? null : dcg / ideal;
}

/**
 * 跑一整套评测。
 * @param {string} name 方案名（会显示在成绩表里）
 * @param {(q:string)=>Promise<string[]>|string[]} run 给它一个查询，还我一串 docId（已排序）
 * @param {Array<{q:string, kind?:string, rel:object}>} queries 评测集
 * @param {{k?: number}} [opts]
 */
export async function evaluate(name, run, queries, opts = {}) {
  const k = opts.k ?? 5;
  const rows = [];
  for (const item of queries) {
    const ids = await run(item.q);
    rows.push({
      q: item.q,
      kind: item.kind,
      ids: ids.slice(0, k),
      recall: recallAt(ids, item.rel, k),
      precision: precisionAt(ids, item.rel, k),
      rr: reciprocalRank(ids, item.rel),
      ndcg: ndcgAt(ids, item.rel, k),
      top1: ids[0],
      hitTop1: (item.rel[ids[0]] ?? 0) > 0,
    });
  }
  const scored = rows.filter((r) => r.recall !== null);
  const avg = (f) => scored.reduce((a, r) => a + f(r), 0) / (scored.length || 1);
  return {
    name,
    k,
    rows,
    recall: avg((r) => r.recall),
    precision: avg((r) => r.precision),
    mrr: avg((r) => r.rr),
    ndcg: avg((r) => r.ndcg ?? 0),
    n: scored.length,
  };
}

/** 把多份评测结果排成一张成绩表打印出来。 */
export function report(results, { table, bold, green, dim }) {
  const best = {};
  for (const m of ["recall", "precision", "mrr", "ndcg"]) {
    best[m] = Math.max(...results.map((r) => r[m]));
  }
  const fmt = (v, m) => {
    const s = (v * 100).toFixed(1) + "%";
    return Math.abs(v - best[m]) < 1e-9 ? green(bold(s)) : s;
  };
  table(
    [`方案（@${results[0]?.k ?? 5}）`, "Recall", "Precision", "MRR", "nDCG"],
    results.map((r) => [r.name, fmt(r.recall, "recall"), fmt(r.precision, "precision"), fmt(r.mrr, "mrr"), fmt(r.ndcg, "ndcg")]),
  );
  console.log(dim(`   （${results[0]?.n ?? 0} 个有标准答案的查询参与打分，绿色=该列最优）`));
}

/** 逐题对比：看清「谁在哪类问题上强」，比总分更有信息量。 */
export function perQuery(results, queries, { table, green, red, dim }) {
  const head = ["查询", "类型", ...results.map((r) => r.name)];
  const rows = queries.map((item, i) => [
    item.q.length > 16 ? item.q.slice(0, 15) + "…" : item.q,
    item.kind ?? "",
    ...results.map((r) => {
      const row = r.rows[i];
      if (row.recall === null) return dim("—");
      const want = Object.entries(item.rel).filter(([, g]) => g > 0).map(([id]) => id);
      const rank = row.ids.findIndex((id) => want.includes(id));
      return rank < 0 ? red("✗") : green(`#${rank + 1}`);
    }),
  ]);
  table(head, rows);
}

/**
 * Bootstrap 置信区间：两个方案的差距，到底是真本事还是运气？
 *
 * 做法：把「查询」当成样本，有放回地重抽 N 次，每次都重算一遍两边的平均分之差。
 * 如果 95% 的重抽结果里差值都 > 0，才敢说 A 真的比 B 好。
 * ⭐ 评测集小的时候，这个区间会宽得吓人 —— 这正是你需要知道的事实。
 */
export function bootstrapDiff(resA, resB, { metric = "ndcg", rounds = 2000 } = {}) {
  const key = { ndcg: "ndcg", recall: "recall", mrr: "rr", precision: "precision" }[metric];
  const pairs = resA.rows
    .map((r, i) => [r[key] ?? 0, resB.rows[i][key] ?? 0])
    .filter((_, i) => resA.rows[i].recall !== null);
  const n = pairs.length;
  const diffs = [];
  for (let r = 0; r < rounds; r++) {
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const p = pairs[(Math.random() * n) | 0];
      a += p[0]; b += p[1];
    }
    diffs.push((a - b) / n);
  }
  diffs.sort((x, y) => x - y);
  return {
    n,
    mean: diffs.reduce((a, b) => a + b, 0) / rounds,
    lo: diffs[Math.floor(rounds * 0.025)],
    hi: diffs[Math.floor(rounds * 0.975)],
    significant: diffs[Math.floor(rounds * 0.025)] > 0 || diffs[Math.floor(rounds * 0.975)] < 0,
  };
}
