// lib/fuse.js —— 多路召回的融合与重排
//
// 混合检索 = 多路召回（BM25 / 向量 / 结构化…）→ 融合成一个列表 → 重排 → 截断。
// 融合有两派：
//   ① 看分数（加权求和）—— 必须先归一化，能调权重，但**分数分布一变就得重调**
//   ② 看排名（RRF）    —— 免调参、对分布免疫，业界默认。ES 8.x 的 rrf retriever 就是它。

/** 归一化到 0~1（min-max）。加权融合前的必修课。 */
export function minMax(list) {
  const scores = list.map((r) => r.score);
  const lo = Math.min(...scores), hi = Math.max(...scores);
  const span = hi - lo || 1;
  return list.map((r) => ({ ...r, score: (r.score - lo) / span }));
}

/**
 * RRF 倒数排名融合。
 *   score(doc) = Σ weight_i / (k + rank_i)      k 惯例取 60
 * 排名从 1 开始。某一路没召回到，那一路就不贡献分数。
 */
export function rrf(lists, { k = 60, topK = 10, weights } = {}) {
  const table = new Map();
  lists.forEach((list, li) => {
    const w = weights?.[li] ?? 1;
    list.forEach((item, i) => {
      const e = table.get(item.id) ?? { id: item.id, doc: item.doc, score: 0, ranks: {} };
      e.score += w / (k + i + 1);
      e.ranks[li] = i + 1;
      table.set(item.id, e);
    });
  });
  return [...table.values()].sort((a, b) => b.score - a.score).slice(0, topK);
}

/** 加权分数融合。要先各自归一化，否则 BM25 的 12.7 会把余弦的 0.83 按在地上摩擦。 */
export function weightedSum(lists, { weights = [], topK = 10 } = {}) {
  const table = new Map();
  lists.forEach((list, li) => {
    const w = weights[li] ?? 1;
    for (const item of minMax(list)) {
      const e = table.get(item.id) ?? { id: item.id, doc: item.doc, score: 0, parts: {} };
      e.score += w * item.score;
      e.parts[li] = +item.score.toFixed(3);
      table.set(item.id, e);
    }
  });
  return [...table.values()].sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * 重排（rerank）：召回要「宽」，重排要「准」。
 * 生产里这一步用 cross-encoder（bge-reranker / Cohere Rerank）：把 query 和文档
 * **拼在一起**过一遍模型，比双塔向量准得多，但慢得多 —— 所以只对 top-50 做。
 *
 * 这里给一个零依赖的启发式重排器，演示「重排能改变什么」：
 *   · 查询词在标题里命中 → 强加分（标题是最强信号）
 *   · 查询词覆盖率      → 覆盖得越全越靠前
 *   · 文档太长          → 轻微降权（信息密度低）
 */
export function heuristicRerank(query, candidates, { analyze, topK = 5 } = {}) {
  const qt = new Set(analyze(query));
  return candidates
    .map((c) => {
      const title = new Set(analyze(c.doc.title ?? ""));
      const body = new Set(analyze(c.doc.body ?? c.doc.text ?? ""));
      let hitTitle = 0, hitBody = 0;
      for (const t of qt) {
        if (title.has(t)) hitTitle++;
        if (body.has(t)) hitBody++;
      }
      const coverage = qt.size ? hitBody / qt.size : 0;
      const lenPenalty = Math.min(1, 200 / ((c.doc.body ?? "").length || 200));
      const score = hitTitle * 1.5 + coverage * 2 + lenPenalty * 0.3;
      return { ...c, score, why: `标题命中${hitTitle} 覆盖率${(coverage * 100).toFixed(0)}%` };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/** MMR 最大边际相关：在「相关」和「不重复」之间找平衡，喂给 LLM 前特别有用。 */
export function mmr(queryVec, candidates, { lambda = 0.7, topK = 5, sim } = {}) {
  const picked = [];
  const pool = [...candidates];
  while (picked.length < topK && pool.length) {
    let bestI = 0, bestScore = -Infinity;
    pool.forEach((c, i) => {
      const rel = sim(queryVec, c.vec);
      const red = picked.length ? Math.max(...picked.map((p) => sim(p.vec, c.vec))) : 0;
      const s = lambda * rel - (1 - lambda) * red; // 相关性 减去 与已选内容的重复度
      if (s > bestScore) { bestScore = s; bestI = i; }
    });
    picked.push({ ...pool[bestI], score: bestScore });
    pool.splice(bestI, 1);
  }
  return picked;
}
