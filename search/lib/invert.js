// lib/invert.js —— 倒排索引 + BM25 打分（约 150 行，Lucene 的核心就是这套东西）
//
// 正排（forward）：文档 → 有哪些词。这是「翻书」。
// 倒排（inverted）：词 → 出现在哪些文档的第几个位置。这是「查书后面的索引页」。
//
//   "滤网" → [ (D02, tf=2, pos=[3,17]), (P07, tf=1, pos=[1]) ]
//              └────────── posting list 倒排链 ──────────┘
//
// 有了它，查询代价从「扫全库」变成「读几条链再求交集」—— 这就是搜索引擎的全部魔法。

import { analyze } from "./text.js";

export class InvertedIndex {
  /**
   * @param {{k1?: number, b?: number, analyzer?: object}} [opts]
   *   k1 控制词频饱和速度（ES 默认 1.2），b 控制长度归一化强度（ES 默认 0.75）
   */
  constructor(opts = {}) {
    this.k1 = opts.k1 ?? 1.2;
    this.b = opts.b ?? 0.75;
    this.analyzerOpts = opts.analyzer ?? {};
    /** term → Map(docId → {tf, pos[]})，这就是倒排链 */
    this.postings = new Map();
    /** docId → 原始文档 */
    this.docs = new Map();
    /** docId → 词元数（长度归一化要用） */
    this.lengths = new Map();
    this.avgdl = 0;
    this.termCount = 0;
    /** 全局词频统计（分布式场景用）。设了它，IDF 就按全库算而不是按本分片算 —— 见第 06 课。 */
    this.globalStats = null; // 统计用：写入时总共处理了多少个词元
  }

  /** 建索引。field 指定拿文档的哪个字段做全文。 */
  add(documents, field = "body") {
    for (const doc of documents) {
      const tokens = analyze(doc[field] ?? "", this.analyzerOpts);
      this.docs.set(doc.id, doc);
      this.lengths.set(doc.id, tokens.length);
      this.termCount += tokens.length;
      tokens.forEach((t, i) => {
        let chain = this.postings.get(t);
        if (!chain) this.postings.set(t, (chain = new Map()));
        const e = chain.get(doc.id) ?? { tf: 0, pos: [] };
        e.tf++;
        e.pos.push(i);
        chain.set(doc.id, e);
      });
    }
    this.avgdl = this.termCount / (this.docs.size || 1);
    return this;
  }

  get size() {
    return this.docs.size;
  }

  /** 某个词的倒排链（教学展示用） */
  posting(term) {
    return this.postings.get(term) ?? new Map();
  }

  /** IDF：越罕见的词越值钱。这是 BM25 里最重要的一项。 */
  idf(term) {
    const N = this.globalStats?.N ?? this.docs.size;
    const n = this.globalStats ? (this.globalStats.df.get(term) ?? 0) : (this.postings.get(term)?.size ?? 0);
    return Math.log(1 + (N - n + 0.5) / (n + 0.5));
  }

  // ───────── 布尔检索：不打分，只回答「有没有」 ─────────

  /** AND：所有词都要出现。返回 docId 集合。 */
  and(terms) {
    if (!terms.length) return new Set();
    // 小优化：从最短的倒排链开始求交集 —— 真实引擎也是这么干的
    const chains = terms.map((t) => this.posting(t)).sort((a, b) => a.size - b.size);
    let acc = new Set(chains[0].keys());
    for (const c of chains.slice(1)) acc = new Set([...acc].filter((id) => c.has(id)));
    return acc;
  }

  /** OR：任意一个词出现即可。 */
  or(terms) {
    const acc = new Set();
    for (const t of terms) for (const id of this.posting(t).keys()) acc.add(id);
    return acc;
  }

  /** NOT：从候选集里剔除含某些词的文档。 */
  not(candidates, terms) {
    const bad = this.or(terms);
    return new Set([...candidates].filter((id) => !bad.has(id)));
  }

  /** 短语查询："自清洁 基站" 必须**相邻**才算命中 —— 靠倒排链里存的 pos 实现。 */
  phrase(text, slop = 0) {
    const terms = analyze(text, this.analyzerOpts);
    const hits = [];
    for (const id of this.and(terms)) {
      const posLists = terms.map((t) => this.posting(t).get(id).pos);
      // 以第一个词的每个位置为锚点，看后面的词能不能按顺序在 slop 容差内接上
      const ok = posLists[0].some((start) =>
        posLists.every((list, i) => list.some((p) => Math.abs(p - (start + i)) <= slop)),
      );
      if (ok) hits.push(id);
    }
    return hits;
  }

  // ───────── 打分（给上层的 bool 查询组合用） ─────────

  /**
   * 给一组词元打 BM25 分，返回 Map(docId → score)。
   * bool 查询里的每个子句都调它，最后把分数加起来 —— ES 的 should 就是这么算的。
   */
  scoreTerms(terms, boost = 1) {
    const out = new Map();
    for (const t of new Set(terms)) {
      const idf = this.idf(t);
      for (const [id, { tf }] of this.posting(t)) {
        const len = this.lengths.get(id);
        const s = idf * (tf * (this.k1 + 1)) /
          (tf + this.k1 * (1 - this.b + this.b * (len / this.avgdl)));
        out.set(id, (out.get(id) ?? 0) + s * boost);
      }
    }
    return out;
  }

  // ───────── BM25 打分检索 ─────────

  /**
   * @param {string} query
   * @param {{k?: number, explain?: boolean, boost?: object, filter?: (doc)=>boolean}} [opts]
   * @returns {{id, score, doc, detail?}[]}
   */
  search(query, opts = {}) {
    const { k = 5, explain = false, filter } = opts;
    const terms = [...new Set(analyze(query, { ...this.analyzerOpts, ...(opts.analyzer ?? {}) }))];
    const scores = new Map(); // docId → {score, detail[]}

    for (const t of terms) {
      const idf = this.idf(t);
      for (const [id, { tf }] of this.posting(t)) {
        const len = this.lengths.get(id);
        //         ┌─ 越罕见越值钱 ─┐   ┌──── 词频，但会饱和 ────┐
        const s = idf * (tf * (this.k1 + 1)) /
          (tf + this.k1 * (1 - this.b + this.b * (len / this.avgdl)));
        //                        └──── 长文档打折 ────┘
        const e = scores.get(id) ?? { score: 0, detail: [] };
        e.score += s;
        if (explain) e.detail.push({ term: t, tf, idf: +idf.toFixed(3), contrib: +s.toFixed(3) });
        scores.set(id, e);
      }
    }

    let out = [...scores.entries()].map(([id, e]) => ({
      id,
      score: e.score,
      doc: this.docs.get(id),
      detail: explain ? e.detail.sort((a, b) => b.contrib - a.contrib) : undefined,
    }));
    if (filter) out = out.filter((r) => filter(r.doc));
    return out.sort((a, b) => b.score - a.score).slice(0, k);
  }

  /** 索引的体检报告（第 01 课用）。 */
  stats() {
    const chains = [...this.postings.values()];
    return {
      docs: this.docs.size,
      terms: this.postings.size,
      postings: chains.reduce((a, c) => a + c.size, 0),
      avgdl: +this.avgdl.toFixed(1),
      hottest: [...this.postings.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 5)
        .map(([t, c]) => `${t}(${c.size})`),
    };
  }
}

/** 最朴素的对照组：`LIKE '%x%'` 全表扫描。第 00 课用它当反面教材。 */
export function likeScan(documents, query, field = "body") {
  const q = query.toLowerCase();
  return documents.filter((d) => String(d[field] ?? "").toLowerCase().includes(q));
}
