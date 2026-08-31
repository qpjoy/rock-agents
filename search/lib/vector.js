// lib/vector.js —— 向量检索：嵌入 + 暴力检索 + 迷你 HNSW + 量化
//
// 关键词检索比的是「字面」，向量检索比的是「方向」：
//   把每段文字变成一个几百维的数字数组，语义越接近，两个数组的夹角越小。
//
// 本文件零依赖，用 fetch 调真实嵌入模型；没配 key 就降级成「教学用玩具嵌入器」。

import { embedEnv } from "./env.js";
import { charFilter } from "./text.js";
import { dim, yellow } from "./pretty.js";

// ───────── 相似度 ─────────

export function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function norm(v) {
  return Math.sqrt(dot(v, v)) || 1;
}

/** 余弦相似度。若向量已归一化，它就等于点积 —— 所以生产里都存归一化后的向量。 */
export function cosine(a, b) {
  return dot(a, b) / (norm(a) * norm(b));
}

/** 欧氏距离（L2）。和余弦在归一化后是单调等价的：L2² = 2 - 2·cos */
export function l2(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
}

export function normalize(v) {
  const n = norm(v);
  return v.map((x) => x / n);
}

// ───────── 嵌入器 ─────────

/**
 * 教学用玩具嵌入器（零依赖、零费用、离线可跑）。
 *
 * 它做两件事：
 *   ① 把字符二元组哈希进 256 维 —— 这部分**只有字面，没有语义**
 *   ② 额外挂 32 个「概念维」：命中概念词表就点亮对应维度 —— 这是**手工伪造的语义**
 *
 * ⚠️ 真实嵌入模型的语义是从海量语料里学出来的，不是查表查出来的。
 *    这里造概念维，只是为了让你没有 API key 也能看到「语义检索能命中同义说法」这件事。
 *    想看真实效果，去 .env 配一个嵌入模型（SiliconFlow 的 BAAI/bge-m3 免费）。
 */
const CONCEPTS = [
  ["续航", "能扫多久", "不用充电", "电池", "多少分钟", "待机", "mah", "充满电"],
  ["故障", "罢工", "没反应", "不动", "按什么都", "指示灯不亮", "重启", "主板"],
  ["噪音", "吵", "分贝", "安静", "静音", "吵醒", "午睡", "夜间"],
  ["联网", "路由器", "wifi", "连不上", "配网", "2.4g", "网络"],
  ["保修", "质保", "免费修", "拆机", "维修", "不予保修", "付费"],
  ["退货", "退款", "不想要", "换货", "7天", "无理由"],
  ["耗材", "滤网", "滤芯", "主刷", "边刷", "拖布", "集尘袋", "更换", "多久换"],
  ["异味", "臭", "味道", "发臭", "清洗", "污水箱"],
  ["宠物", "养猫", "养狗", "掉毛", "长毛", "缠绕"],
  ["价格", "多少钱", "预算", "块以内", "便宜", "元"],
  ["选购", "怎么选", "推荐", "哪款", "适合"],
  ["地图", "建图", "楼层", "禁区", "虚拟墙", "卡住", "被困"],
];

export class ToyEmbeddings {
  constructor(hashDim = 256) {
    this.hashDim = hashDim;
    this.dim = hashDim + CONCEPTS.length;
    this.name = "ToyEmbeddings(本地玩具)";
    this.isLocal = true;
  }

  _one(text) {
    const v = new Array(this.dim).fill(0);
    const s = charFilter(text).replace(/\s+/g, "");
    for (let i = 0; i < s.length - 1; i++) {
      let h = 0;
      for (const ch of s.slice(i, i + 2)) h = (h * 131 + ch.codePointAt(0)) >>> 0;
      v[h % this.hashDim] += 1;
    }
    CONCEPTS.forEach((words, ci) => {
      const hits = words.filter((w) => s.includes(w)).length;
      if (hits) v[this.hashDim + ci] += 3 * Math.sqrt(hits); // 概念维权重更高，否则会被字面淹没
    });
    return normalize(v);
  }

  async embed(texts) {
    return texts.map((t) => this._one(t));
  }

  async embedQuery(text) {
    return this._one(text);
  }
}

/** 走 OpenAI 兼容 /embeddings 接口的真实嵌入模型。 */
export class ApiEmbeddings {
  constructor(cfg) {
    this.cfg = cfg;
    this.name = cfg.model;
    this.isLocal = false;
    this.cache = new Map();
  }

  async embed(texts) {
    const todo = texts.filter((t) => !this.cache.has(t));
    for (let i = 0; i < todo.length; i += 32) {
      const batch = todo.slice(i, i + 32);
      const res = await fetch(`${this.cfg.baseURL}/embeddings`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.cfg.apiKey}` },
        body: JSON.stringify({ model: this.cfg.model, input: batch }),
      });
      if (!res.ok) throw new Error(`嵌入接口报错 ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const json = await res.json();
      json.data.forEach((d, j) => this.cache.set(batch[j], normalize(d.embedding)));
    }
    return texts.map((t) => this.cache.get(t));
  }

  async embedQuery(text) {
    return (await this.embed([text]))[0];
  }
}

let _embedder = null;

/** 拿一个嵌入器：配了 EMBEDDINGS_* 用真的，否则用玩具的。整个进程只建一次。 */
export function getEmbedder({ quiet = false } = {}) {
  if (_embedder) return _embedder;
  const cfg = embedEnv();
  if (cfg) {
    if (!quiet) console.log(dim(`🧲 使用真实嵌入模型：${cfg.model}`));
    _embedder = new ApiEmbeddings(cfg);
  } else {
    if (!quiet) {
      console.log(yellow("🧸 未配置 EMBEDDINGS_*，已降级为「本地玩具嵌入器」。"));
      console.log(dim("   能跑通、能学原理，但语义是查表伪造的。配一个真模型再跑一遍，差别很大。"));
    }
    _embedder = new ToyEmbeddings();
  }
  return _embedder;
}

// ───────── 检索结构 ─────────

/** 暴力检索（Flat）：和每一条都算一遍。召回率 100%，代价 O(N)。小库就该用它。 */
export class FlatIndex {
  constructor(embedder) {
    this.embedder = embedder;
    this.items = [];
  }

  async add(documents, field = "body") {
    const vecs = await this.embedder.embed(documents.map((d) => d[field] ?? ""));
    documents.forEach((doc, i) => this.items.push({ id: doc.id, doc, vec: vecs[i] }));
    return this;
  }

  /** 已知查询向量时直接搜（避免重复调嵌入接口） */
  searchVector(qv, k = 5, filter) {
    let pool = this.items;
    if (filter) pool = pool.filter((it) => filter(it.doc));
    return pool
      .map((it) => ({ id: it.id, doc: it.doc, score: dot(qv, it.vec) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }

  async search(query, opts = {}) {
    const qv = await this.embedder.embedQuery(query);
    return this.searchVector(qv, opts.k ?? 5, opts.filter);
  }
}

/**
 * 迷你 HNSW（单层近似版）：ANN（近似最近邻）的核心思想。
 *
 *   建图：每个点连 M 个「比较近」的邻居 → 形成一张小世界图
 *   查询：从入口点出发，**贪心地往更近的邻居走**，走不动了就停
 *
 * 它不保证找到真正的 top-k（所以叫「近似」），但代价从 O(N) 降到大约 O(log N)。
 * efSearch 越大 → 搜得越细 → 召回率越高、越慢。这就是向量库最重要的那个旋钮。
 */
export class MiniHNSW {
  constructor({ M = 8, efConstruction = 32 } = {}) {
    this.M = M;
    this.efConstruction = efConstruction;
    this.nodes = []; // { id, doc, vec, neighbors: number[] }
    this.distCalls = 0; // 统计算了多少次距离 —— 这才是真正的成本
  }

  _sim(a, b) {
    this.distCalls++;
    return dot(a, b);
  }

  addItem(id, doc, vec) {
    const idx = this.nodes.length;
    const node = { id, doc, vec, neighbors: [] };
    this.nodes.push(node);
    if (idx === 0) return;
    // 用当前图找一批近邻，双向连边
    const cands = this._searchInternal(vec, this.efConstruction).slice(0, this.M);
    for (const c of cands) {
      node.neighbors.push(c.idx);
      const other = this.nodes[c.idx];
      other.neighbors.push(idx);
      if (other.neighbors.length > this.M * 2) {
        // 邻居太多要剪枝，只留最近的（真 HNSW 这里用的是更聪明的启发式）
        other.neighbors = other.neighbors
          .map((n) => ({ n, s: this._sim(other.vec, this.nodes[n].vec) }))
          .sort((a, b) => b.s - a.s)
          .slice(0, this.M * 2)
          .map((x) => x.n);
      }
    }
  }

  /**
   * 图上的「最佳优先搜索」：
   *   candidates 是「还想去看看的点」，result 是「目前找到的最好的 ef 个」。
   *   每次挑最有希望的候选点走过去，看它的邻居；当最有希望的候选都不如
   *   result 里最差的那个时，说明再走也没意义了，停。
   */
  _searchInternal(qv, ef) {
    const entry = 0;
    const visited = new Set([entry]);
    const first = { idx: entry, s: this._sim(qv, this.nodes[entry].vec) };
    let candidates = [first];   // 待探索（按相似度从高到低取）
    let result = [first];       // 当前最好的 ef 个

    while (candidates.length) {
      candidates.sort((a, b) => b.s - a.s);
      const cur = candidates.shift();
      const worst = result[result.length - 1];
      if (result.length >= ef && cur.s < worst.s) break;   // 走不动了

      for (const nb of this.nodes[cur.idx].neighbors) {
        if (visited.has(nb)) continue;
        visited.add(nb);
        const cand = { idx: nb, s: this._sim(qv, this.nodes[nb].vec) };
        if (result.length < ef || cand.s > result[result.length - 1].s) {
          candidates.push(cand);
          result.push(cand);
          result.sort((a, b) => b.s - a.s);
          if (result.length > ef) result.pop();
        }
      }
    }
    return result;
  }

  search(qv, k = 5, ef = 32) {
    this.distCalls = 0;
    return this._searchInternal(qv, Math.max(ef, k))
      .slice(0, k)
      .map(({ idx, s }) => ({ id: this.nodes[idx].id, doc: this.nodes[idx].doc, score: s }));
  }
}

/** 标量量化：float32 → int8，体积砍到 1/4。精度损失很小，是省内存的第一招。 */
export function quantizeInt8(vec) {
  const max = Math.max(...vec.map(Math.abs)) || 1;
  const q = vec.map((x) => Math.round((x / max) * 127));
  return { q, scale: max / 127 };
}

export function dequantize({ q, scale }) {
  return q.map((x) => x * scale);
}
