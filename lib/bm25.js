// lib/bm25.js —— MiniBM25：一个 60 行的教学版关键词检索器
//
// 和 lib/vectorstore.js（语义检索）配成一对：
//   向量检索  搜的是「意思」—— "汤底的价格" 能命中 "锅底多少钱"
//   BM25     搜的是「字面」—— "RK-810" 只命中真的写了 RK-810 的那段
//
// BM25 是 Elasticsearch / Lucene 默认的打分算法，工业界用了二十年。核心就三件事：
//   ① 词频 TF：这个词在文档里出现得越多，越相关（但有上限，不能无限加分）
//   ② 逆文档频率 IDF：这个词在整个库里越罕见，命中它越值钱（"的" 不值钱，"RK-810" 很值钱）
//   ③ 长度归一化：长文档天然更容易撞上词，要打个折
//
// ⭐ IDF 是 BM25 打赢向量检索的关键武器：型号、编号、专有名词这类「罕见但精确」的词，
//    在向量空间里往往被淹没，在 BM25 里却能一击必中。

/**
 * 中英混合分词器（教学版）。
 * - 英文/数字：按整词切（"RK-810" → "rk", "810"），保证型号能被完整匹配
 * - 中文：切成相邻两字的二元组（"锅底价格" → "锅底","底价","价格"），这是中文检索的经典土办法
 */
export function tokenize(text) {
  const s = text.toLowerCase();
  const tokens = [];
  for (const m of s.matchAll(/[a-z0-9]+/g)) tokens.push(m[0]);
  const han = s.replace(/[^一-龥]+/g, " ");
  for (const seg of han.split(" ")) {
    if (seg.length === 1) tokens.push(seg);
    for (let i = 0; i < seg.length - 1; i++) tokens.push(seg.slice(i, i + 2));
  }
  return tokens;
}

export class MiniBM25 {
  /** @param {{k1?: number, b?: number}} [opts] k1 控制词频饱和速度，b 控制长度归一化强度 */
  constructor(opts = {}) {
    this.k1 = opts.k1 ?? 1.5;
    this.b = opts.b ?? 0.75;
    this.docs = [];        // 原始文档
    this.tfs = [];         // 每篇文档的词频表
    this.df = new Map();   // 每个词出现在多少篇文档里
    this.avgdl = 0;
  }

  /** @param {import("@langchain/core/documents").Document[]} documents */
  addDocuments(documents) {
    for (const doc of documents) {
      const tokens = tokenize(doc.pageContent);
      const tf = new Map();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      this.docs.push(doc);
      this.tfs.push({ tf, len: tokens.length });
    }
    this.avgdl = this.tfs.reduce((a, d) => a + d.len, 0) / (this.tfs.length || 1);
  }

  /** 检索 top-k，返回 [文档, 分数] —— 和 MiniVectorStore 的返回格式对齐，方便融合 */
  search(query, k = 3) {
    const N = this.docs.length;
    const qTokens = [...new Set(tokenize(query))];
    const scored = this.tfs.map(({ tf, len }, i) => {
      let score = 0;
      for (const t of qTokens) {
        const f = tf.get(t);
        if (!f) continue;
        const n = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));           // ② 越罕见越值钱
        score += idf * (f * (this.k1 + 1)) /                            // ① 词频，但会饱和
          (f + this.k1 * (1 - this.b + this.b * (len / this.avgdl)));   // ③ 长文档打折
      }
      return [this.docs[i], score];
    });
    return scored.filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, k);
  }
}

/**
 * RRF（Reciprocal Rank Fusion，倒数排名融合）—— 融合多路检索结果的行业标准做法。
 *
 * 为什么不直接把分数加起来？因为**两路的分数根本不可比**：
 * 余弦相似度在 0~1 之间，BM25 分数可以是 12.7，直接相加等于 BM25 说了算。
 * RRF 干脆不看分数，**只看排名**：每一路里排第 r 名，就贡献 1/(k+r) 分。
 * 简单、无需调参、对分数分布免疫 —— 这就是它成为默认方案的原因。
 *
 * @param {Array<Array<[import("@langchain/core/documents").Document, number]>>} rankings 多路结果
 * @param {{k?: number, topK?: number}} [opts] k 是平滑常数，业界惯例取 60
 */
export function reciprocalRankFusion(rankings, opts = {}) {
  const k = opts.k ?? 60;
  const table = new Map(); // pageContent → { doc, score, ranks }
  rankings.forEach((list, listIdx) => {
    list.forEach(([doc], rank) => {
      const key = doc.pageContent;
      const entry = table.get(key) ?? { doc, score: 0, ranks: {} };
      entry.score += 1 / (k + rank + 1);
      entry.ranks[listIdx] = rank + 1;
      table.set(key, entry);
    });
  });
  return [...table.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.topK ?? 3);
}
