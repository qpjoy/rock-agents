// lib/retrieve.js —— 政策库检索（第 09 课：把检索做成一个工具）
//
// 零依赖的 BM25：中文按字切，英文数字按词切。够小，看得懂；要上生产请看 03 检索系列。

import { POLICIES } from "./shop.js";

export function tokenize(text) {
  return String(text).toLowerCase().match(/[一-龥]|[a-z0-9]+/g) ?? [];
}

const K1 = 1.2;
const B = 0.75;

function buildIndex(docs) {
  const terms = docs.map((d) => tokenize(`${d.title} ${d.text}`));
  const lengths = terms.map((t) => t.length);
  const avg = lengths.reduce((a, b) => a + b, 0) / docs.length;
  const df = new Map();
  terms.forEach((list) => {
    for (const term of new Set(list)) df.set(term, (df.get(term) ?? 0) + 1);
  });
  const tf = terms.map((list) => {
    const map = new Map();
    for (const term of list) map.set(term, (map.get(term) ?? 0) + 1);
    return map;
  });
  return { docs, tf, lengths, avg, df, n: docs.length };
}

const INDEX = buildIndex(POLICIES);

/** 返回按 BM25 排序的命中，带分数，方便课程里核对“为什么是这一条”。 */
export function search(query, topK = 3, index = INDEX) {
  const queryTerms = [...new Set(tokenize(query))];
  const scored = index.docs.map((doc, i) => {
    let score = 0;
    for (const term of queryTerms) {
      const f = index.tf[i].get(term);
      if (!f) continue;
      const idf = Math.log(1 + (index.n - index.df.get(term) + 0.5) / (index.df.get(term) + 0.5));
      score += idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + B * (index.lengths[i] / index.avg))));
    }
    return { id: doc.id, title: doc.title, text: doc.text, score: Number(score.toFixed(3)) };
  });
  return scored.filter((d) => d.score > 0).sort((a, b) => b.score - a.score).slice(0, topK);
}
