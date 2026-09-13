// lib/mines.js —— MiniES：一个 400 行的「Elasticsearch 模拟器」
//
// 为什么要写它？因为本轨道想让你**不装 Docker 也能学 ES**，而且更重要的是：
// 把 ES 那些让人困惑的行为（近实时、分片打分偏差、聚合精度、query 与 filter 的区别）
// 变成你能一行行读懂的代码。
//
// 它实现了 ES 的一个真子集，DSL 语法和真 ES 完全一致 —— 所以你在 .env 里配上 ES_URL，
// 同一段课程代码会原封不动打到真集群上（见 lib/es.js）。
//
// 已实现：mappings(text/keyword/数值/date/dense_vector) · analyzer · refresh 近实时 ·
//         match/match_phrase/multi_match/term/terms/range/exists/prefix/fuzzy/bool/knn ·
//         query 与 filter 的评分差异 · 多分片 + 协调节点两阶段 · dfs_query_then_fetch ·
//         aggs(terms/stats/range) + 分片聚合的精度误差 · sort/from/size/highlight/explain
// 没实现：真正的倒排文件格式、段合并、副本一致性、集群状态机……那些请去看真 ES。

import { InvertedIndex } from "./invert.js";
import { analyze, editDistance } from "./text.js";
import { cosine } from "./vector.js";

/** 一个分片 = 一个独立、完整的 Lucene 索引。这句话是理解 ES 分布式的全部基础。 */
class Shard {
  constructor(mappings, id) {
    this.id = id;
    this.mappings = mappings;
    this.docs = new Map();      // 已 refresh、可被搜到的
    this.pending = [];          // 写进来了但还没 refresh —— 这就是「近实时」的那 1 秒
    this.textIx = new Map();    // field → InvertedIndex
    this.segments = 0;          // 每次 refresh 生成一个「段」
    for (const [f, m] of Object.entries(mappings)) {
      if (m.type === "text") {
        this.textIx.set(f, new InvertedIndex({ analyzer: m.analyzer ?? {} }));
      }
    }
  }

  add(doc) {
    this.pending.push(doc);
  }

  refresh() {
    if (!this.pending.length) return 0;
    for (const [f, ix] of this.textIx) {
      ix.add(this.pending.map((d) => ({ id: d.id, [f]: d[f] ?? "" })), f);
    }
    for (const d of this.pending) this.docs.set(d.id, d);
    const n = this.pending.length;
    this.pending = [];
    this.segments++;
    return n;
  }

  /** 本分片的词频统计，协调节点会把各分片的加起来算全局 IDF（dfs 阶段）。 */
  termStats(field, terms) {
    const ix = this.textIx.get(field);
    const df = new Map();
    for (const t of terms) df.set(t, ix?.posting(t).size ?? 0);
    return { N: this.docs.size, df };
  }

  fieldValue(doc, field) {
    return field.split(".").reduce((o, k) => (o == null ? o : o[k]), doc);
  }

  allIds() {
    return new Set(this.docs.keys());
  }

  // ───────── 查询执行：返回 Map(docId → 分数) ─────────

  execute(node, scoring = true) {
    const [type, body] = Object.entries(node)[0];
    const fn = this[`_${type}`];
    if (!fn) throw new Error(`MiniES 暂不支持的查询类型：${type}（真 ES 支持，欢迎自己加）`);
    return fn.call(this, body, scoring);
  }

  _match_all() {
    return new Map([...this.docs.keys()].map((id) => [id, 1]));
  }

  _match(body, scoring) {
    const [field, raw] = Object.entries(body)[0];
    const opts = typeof raw === "object" ? raw : { query: raw };
    const ix = this.textIx.get(field);
    if (!ix) return this._term({ [field]: opts.query }, scoring); // 不是 text 字段 → 退化成精确匹配
    let terms = analyze(String(opts.query), this.mappings[field]?.analyzer ?? {});
    if (opts.fuzziness) terms = this._fuzzyExpand(ix, terms, opts.fuzziness);
    const scores = ix.scoreTerms(terms, opts.boost ?? 1);
    if ((opts.operator ?? "or").toLowerCase() === "and") {
      const need = ix.and(terms);
      for (const id of [...scores.keys()]) if (!need.has(id)) scores.delete(id);
    }
    return scoring ? scores : new Map([...scores.keys()].map((id) => [id, 0]));
  }

  _fuzzyExpand(ix, terms, fuzziness) {
    const maxD = fuzziness === "AUTO" ? 1 : Number(fuzziness);
    const out = new Set(terms);
    for (const t of terms) {
      if (t.length < 3) continue;
      for (const cand of ix.postings.keys()) {
        if (Math.abs(cand.length - t.length) <= maxD && editDistance(t, cand) <= maxD) out.add(cand);
      }
    }
    return [...out];
  }

  _match_phrase(body) {
    const [field, raw] = Object.entries(body)[0];
    const opts = typeof raw === "object" ? raw : { query: raw };
    const ix = this.textIx.get(field);
    if (!ix) return new Map();
    const ids = ix.phrase(String(opts.query), opts.slop ?? 0);
    const scores = ix.scoreTerms(analyze(String(opts.query), this.mappings[field]?.analyzer ?? {}));
    return new Map(ids.map((id) => [id, (scores.get(id) ?? 1) * 1.5])); // 短语命中额外加权
  }

  _multi_match(body) {
    const out = new Map();
    for (const spec of body.fields) {
      const [field, boost] = spec.split("^");
      const sub = this._match({ [field]: { query: body.query, boost: Number(boost || 1), operator: body.operator } }, true);
      for (const [id, s] of sub) {
        // best_fields（ES 默认）：取最高分的那个字段；most_fields：各字段加起来
        out.set(id, body.type === "most_fields" ? (out.get(id) ?? 0) + s : Math.max(out.get(id) ?? 0, s));
      }
    }
    return out;
  }

  _term(body) {
    const [field, raw] = Object.entries(body)[0];
    const want = typeof raw === "object" ? raw.value : raw;
    const out = new Map();
    for (const [id, doc] of this.docs) {
      const v = this.fieldValue(doc, field);
      const hit = Array.isArray(v) ? v.includes(want) : v === want;
      if (hit) out.set(id, 1);
    }
    return out;
  }

  _terms(body) {
    const [field, wants] = Object.entries(body)[0];
    const out = new Map();
    for (const w of wants) for (const [id, s] of this._term({ [field]: w })) out.set(id, s);
    return out;
  }

  _range(body) {
    const [field, cond] = Object.entries(body)[0];
    const out = new Map();
    for (const [id, doc] of this.docs) {
      const v = this.fieldValue(doc, field);
      if (v == null) continue;
      const x = typeof v === "string" && /^\d{4}-/.test(v) ? Date.parse(v) : v;
      const c = (k) => (typeof cond[k] === "string" && /^\d{4}-/.test(cond[k]) ? Date.parse(cond[k]) : cond[k]);
      if (cond.gte != null && !(x >= c("gte"))) continue;
      if (cond.gt != null && !(x > c("gt"))) continue;
      if (cond.lte != null && !(x <= c("lte"))) continue;
      if (cond.lt != null && !(x < c("lt"))) continue;
      out.set(id, 1);
    }
    return out;
  }

  _exists(body) {
    const out = new Map();
    for (const [id, doc] of this.docs) if (this.fieldValue(doc, body.field) != null) out.set(id, 1);
    return out;
  }

  _prefix(body) {
    const [field, raw] = Object.entries(body)[0];
    const p = String(typeof raw === "object" ? raw.value : raw).toLowerCase();
    const out = new Map();
    for (const [id, doc] of this.docs) {
      const v = String(this.fieldValue(doc, field) ?? "").toLowerCase();
      if (v.startsWith(p)) out.set(id, 1);
    }
    return out;
  }

  _fuzzy(body) {
    const [field, raw] = Object.entries(body)[0];
    const opts = typeof raw === "object" ? raw : { value: raw };
    return this._match({ [field]: { query: opts.value, fuzziness: opts.fuzziness ?? "AUTO" } }, true);
  }

  /** bool —— ES 里最重要的一个查询。四个子句的语义差别是必考题。 */
  _bool(body, scoring) {
    const asArr = (x) => (x ? (Array.isArray(x) ? x : [x]) : []);
    let acc = null; // null 表示「还没有任何约束」
    const scores = new Map();
    const intersect = (ids) => {
      acc = acc === null ? new Set(ids) : new Set([...acc].filter((id) => ids.has(id)));
    };

    for (const clause of asArr(body.must)) {            // must：必须命中，**参与打分**
      const r = this.execute(clause, scoring);
      intersect(new Set(r.keys()));
      for (const [id, s] of r) scores.set(id, (scores.get(id) ?? 0) + s);
    }
    for (const clause of asArr(body.filter)) {          // filter：必须命中，**不打分**（可缓存）
      const r = this.execute(clause, false);
      intersect(new Set(r.keys()));
    }

    const shoulds = asArr(body.should);
    if (shoulds.length) {
      const shouldHits = new Map();
      for (const clause of shoulds) {                   // should：命中就加分
        const r = this.execute(clause, scoring);
        for (const [id, s] of r) {
          const e = shouldHits.get(id) ?? { n: 0, s: 0 };
          e.n++; e.s += s;
          shouldHits.set(id, e);
        }
      }
      // 没有 must/filter 时，should 至少要命中 minimum_should_match 条（默认 1）
      const msm = body.minimum_should_match ?? (acc === null ? 1 : 0);
      if (acc === null) {
        acc = new Set([...shouldHits].filter(([, e]) => e.n >= msm).map(([id]) => id));
      } else if (msm > 0) {
        acc = new Set([...acc].filter((id) => (shouldHits.get(id)?.n ?? 0) >= msm));
      }
      for (const [id, e] of shouldHits) scores.set(id, (scores.get(id) ?? 0) + e.s);
    }

    if (acc === null) acc = this.allIds();
    for (const clause of asArr(body.must_not)) {        // must_not：命中就排除，不打分
      for (const id of this.execute(clause, false).keys()) acc.delete(id);
    }
    return new Map([...acc].map((id) => [id, scores.get(id) ?? 0]));
  }

  /** kNN 向量检索。真 ES 用 HNSW，这里用暴力 —— 语义一致，只是慢。 */
  _knn(body) {
    const out = new Map();
    const allow = body.filter ? new Set(this.execute(body.filter, false).keys()) : null;
    for (const [id, doc] of this.docs) {
      if (allow && !allow.has(id)) continue;
      const v = this.fieldValue(doc, body.field);
      if (!v) continue;
      out.set(id, (cosine(body.query_vector, v) + 1) / 2); // ES 的 cosine 打分也做了这个平移
    }
    return new Map([...out].sort((a, b) => b[1] - a[1]).slice(0, body.k ?? 10));
  }
}

/** 聚合（在分片上算，协调节点再合并）。 */
function aggregate(shard, ids, aggs) {
  const out = {};
  const docs = [...ids].map((id) => shard.docs.get(id)).filter(Boolean);
  for (const [name, spec] of Object.entries(aggs ?? {})) {
    const [kind, cfg] = Object.entries(spec).filter(([k]) => k !== "aggs")[0];
    if (kind === "terms") {
      const counts = new Map();
      for (const d of docs) {
        const v = shard.fieldValue(d, cfg.field);
        for (const one of Array.isArray(v) ? v : [v]) {
          if (one == null) continue;
          counts.set(one, (counts.get(one) ?? 0) + 1);
        }
      }
      // ⭐ 关键：分片只把 top shard_size 个桶报上去，这就是聚合数字可能不准的根源
      const shardSize = cfg.shard_size ?? (cfg.size ?? 10) * 1.5 + 10;
      out[name] = {
        buckets: [...counts].sort((a, b) => b[1] - a[1]).slice(0, shardSize)
          .map(([key, doc_count]) => ({ key, doc_count })),
      };
    } else if (kind === "stats" || kind === "avg" || kind === "sum" || kind === "max" || kind === "min") {
      const vals = docs.map((d) => Number(shard.fieldValue(d, cfg.field))).filter((x) => !Number.isNaN(x));
      out[name] = {
        count: vals.length,
        sum: vals.reduce((a, b) => a + b, 0),
        min: vals.length ? Math.min(...vals) : null,
        max: vals.length ? Math.max(...vals) : null,
        avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
      };
    } else if (kind === "range") {
      out[name] = {
        buckets: cfg.ranges.map((r) => ({
          key: r.key ?? `${r.from ?? "*"}-${r.to ?? "*"}`,
          doc_count: docs.filter((d) => {
            const v = Number(shard.fieldValue(d, cfg.field));
            return (r.from == null || v >= r.from) && (r.to == null || v < r.to);
          }).length,
        })),
      };
    }
  }
  return out;
}

function mergeAggs(perShard, aggs) {
  const out = {};
  for (const [name, spec] of Object.entries(aggs ?? {})) {
    const kind = Object.keys(spec)[0];
    if (kind === "terms" || kind === "range") {
      const counts = new Map();
      for (const s of perShard) for (const b of s[name]?.buckets ?? []) counts.set(b.key, (counts.get(b.key) ?? 0) + b.doc_count);
      const size = spec[kind].size ?? 10;
      out[name] = { buckets: [...counts].sort((a, b) => b[1] - a[1]).slice(0, size).map(([key, doc_count]) => ({ key, doc_count })) };
    } else {
      const parts = perShard.map((s) => s[name]).filter((p) => p && p.count > 0);
      const count = parts.reduce((a, p) => a + p.count, 0);
      const sum = parts.reduce((a, p) => a + p.sum, 0);
      out[name] = {
        count, sum,
        min: count ? Math.min(...parts.map((p) => p.min)) : null,
        max: count ? Math.max(...parts.map((p) => p.max)) : null,
        avg: count ? sum / count : null,
      };
    }
  }
  return out;
}

export class MiniES {
  constructor() {
    this.indices = new Map();
    this.aliases = new Map(); // alias → index name
    this.mode = "mini";
  }

  /** 别名：零停机切换索引的关键（第 07 课）。原子地把 alias 指向新索引。 */
  async putAlias(alias, index) {
    if (!this.indices.has(index)) throw new Error(`索引不存在：${index}`);
    this.aliases.set(alias, index);
    return { acknowledged: true };
  }

  async getAlias(alias) {
    return this.aliases.get(alias) ?? null;
  }

  async info() {
    return { name: "MiniES", version: { number: "0.1.0-teaching" } };
  }

  async createIndex(name, { mappings = {}, settings = {} } = {}) {
    const props = mappings.properties ?? mappings;
    const shards = settings.number_of_shards ?? 1;
    this.indices.set(name, {
      props,
      settings: { number_of_shards: shards, number_of_replicas: settings.number_of_replicas ?? 1 },
      shards: Array.from({ length: shards }, (_, i) => new Shard(props, i)),
      autoRefresh: settings.refresh_interval !== "-1",
    });
    return { acknowledged: true };
  }

  async deleteIndex(name) {
    this.indices.delete(name);
    return { acknowledged: true };
  }

  _idx(name) {
    const real = this.aliases.get(name) ?? name;
    const idx = this.indices.get(real);
    if (!idx) throw new Error(`索引不存在：${name}（真 ES 会返回 index_not_found_exception）`);
    idx.name = real;
    return idx;
  }

  /** 路由：shard = hash(_id) % 主分片数。**主分片数定了就不能改**，就是因为这个公式。 */
  route(name, id) {
    const idx = this._idx(name);
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h % idx.settings.number_of_shards;
  }

  async bulk(name, docs, { refresh = true } = {}) {
    const idx = this._idx(name);
    for (const d of docs) idx.shards[this.route(name, d.id)].add(d);
    if (refresh) await this.refresh(name);
    return { errors: false, items: docs.length };
  }

  async refresh(name) {
    const idx = this._idx(name);
    return { refreshed: idx.shards.reduce((a, s) => a + s.refresh(), 0) };
  }

  async count(name) {
    const idx = this._idx(name);
    return { count: idx.shards.reduce((a, s) => a + s.docs.size, 0) };
  }

  /** 分片分布情况（第 06 课用） */
  shardStats(name) {
    return this._idx(name).shards.map((s) => ({
      shard: s.id, docs: s.docs.size, pending: s.pending.length, segments: s.segments,
    }));
  }

  /**
   * 搜索。走的是真 ES 的 **query_then_fetch** 两阶段：
   *   ① query 阶段：每个分片各自打分，各返回自己的 top (from+size) 个 **id + 分数**
   *   ② fetch 阶段：协调节点合并排序，只对最终这一页去取 _source
   */
  async search(name, body = {}, opts = {}) {
    const t0 = Date.now();
    const idx = this._idx(name);
    const size = body.size ?? 10;
    const from = body.from ?? 0;
    const query = body.query ?? (body.knn ? { knn: body.knn } : { match_all: {} });

    // dfs_query_then_fetch：先跑一轮，把各分片的词频加起来算全局 IDF，再正式打分
    if (opts.search_type === "dfs_query_then_fetch") {
      // 先收集「哪个字段上要查哪些词」——注意 df 是按 (字段, 词) 统计的，不能混在一起
      const wanted = new Map(); // field → Set(term)
      const collect = (n) => {
        for (const [k, v] of Object.entries(n)) {
          if (k === "match" || k === "match_phrase") {
            const [f, raw] = Object.entries(v)[0];
            const text = String(typeof raw === "object" ? raw.query : raw);
            if (!wanted.has(f)) wanted.set(f, new Set());
            for (const t of analyze(text, idx.props[f]?.analyzer ?? {})) wanted.get(f).add(t);
          } else if (typeof v === "object" && v) {
            for (const sub of Array.isArray(v) ? v : [v]) if (typeof sub === "object") collect(sub);
          }
        }
      };
      collect(query);
      const N = idx.shards.reduce((a, s) => a + s.docs.size, 0);
      for (const [field, terms] of wanted) {
        const df = new Map();
        for (const s of idx.shards) {
          const ix = s.textIx.get(field);
          if (!ix) continue;
          for (const t of terms) df.set(t, (df.get(t) ?? 0) + ix.posting(t).size);
        }
        for (const s of idx.shards) {
          const ix = s.textIx.get(field);
          if (ix) ix.globalStats = { N, df };
        }
      }
    } else {
      for (const s of idx.shards) for (const ix of s.textIx.values()) ix.globalStats = null;
    }

    // ① query 阶段
    const perShardHits = [];
    const perShardAggs = [];
    let total = 0;
    for (const shard of idx.shards) {
      const scored = shard.execute(query, true);
      total += scored.size;
      if (body.aggs) perShardAggs.push(aggregate(shard, scored.keys(), body.aggs));
      let list = [...scored].map(([id, score]) => ({ id, score, shard: shard.id }));
      if (body.sort) {
        const [[f, dir]] = body.sort.map((s) => (typeof s === "string" ? [s, "asc"] : Object.entries(s)[0]));
        const order = (typeof dir === "object" ? dir.order : dir) === "desc" ? -1 : 1;
        list.sort((a, b) => {
          if (f === "_score") return (b.score - a.score) * (order === 1 ? -1 : 1);
          const va = shard.fieldValue(shard.docs.get(a.id), f);
          const vb = shard.fieldValue(shard.docs.get(b.id), f);
          return va > vb ? order : va < vb ? -order : 0;
        });
      } else {
        list.sort((a, b) => b.score - a.score);
      }
      perShardHits.push(list.slice(0, from + size)); // ⭐ 每个分片都要取 from+size —— 深分页爆炸的根源
    }

    // ② fetch 阶段
    let merged = perShardHits.flat();
    if (!body.sort) merged.sort((a, b) => b.score - a.score);
    const page = merged.slice(from, from + size);
    const hits = page.map((h) => {
      const shard = idx.shards[h.shard];
      const src = shard.docs.get(h.id);
      const out = { _id: h.id, _score: h.score, _shard: h.shard, _source: pickSource(src, body._source) };
      if (body.highlight) out.highlight = highlight(src, body, idx.props);
      return out;
    });

    return {
      took: Date.now() - t0,
      _shards: { total: idx.shards.length, successful: idx.shards.length },
      hits: {
        total: { value: total, relation: "eq" },
        max_score: page[0]?.score ?? null,
        hits,
      },
      ...(body.aggs ? { aggregations: mergeAggs(perShardAggs, body.aggs) } : {}),
    };
  }

  /** explain：这条文档为什么是这个分数（第 02/05 课用）。 */
  async explain(name, id, query) {
    const idx = this._idx(name);
    const shard = idx.shards[this.route(name, id)];
    const [type, body] = Object.entries(query)[0];
    if (type !== "match") return { note: "MiniES 的 explain 只支持 match 查询" };
    const [field, raw] = Object.entries(body)[0];
    const ix = shard.textIx.get(field);
    const terms = analyze(String(typeof raw === "object" ? raw.query : raw), idx.props[field]?.analyzer ?? {});
    return {
      _id: id,
      details: terms.map((t) => {
        const e = ix?.posting(t).get(id);
        return { term: t, tf: e?.tf ?? 0, df: ix?.posting(t).size ?? 0, idf: +(ix?.idf(t) ?? 0).toFixed(3),
                 contrib: +(e ? ix.scoreTerms([t]).get(id) : 0).toFixed(3) };
      }).sort((a, b) => b.contrib - a.contrib),
    };
  }
}

function pickSource(src, spec) {
  if (!spec || spec === true) return src;
  if (spec === false) return {};
  const fields = Array.isArray(spec) ? spec : spec.includes ?? [];
  return Object.fromEntries(fields.map((f) => [f, src[f]]));
}

/** 高亮：把查询词在原文里的位置标出来。真 ES 的 highlighter 复杂得多，思路是一样的。 */
function collectQueryStrings(node, out = []) {
  if (node == null) return out;
  if (typeof node === "string") { out.push(node); return out; }
  if (Array.isArray(node)) { for (const x of node) collectQueryStrings(x, out); return out; }
  if (typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "query" || k === "value") collectQueryStrings(v, out);
      else if (typeof v === "object") collectQueryStrings(v, out);
      else if (typeof v === "string" && !["operator", "type", "fuzziness", "order"].includes(k)) out.push(v);
    }
  }
  return out;
}

function highlight(src, body, props) {
  const out = {};
  for (const field of Object.keys(body.highlight.fields ?? {})) {
    const text = String(src[field] ?? "");
    const terms = [...new Set(
      collectQueryStrings(body.query).flatMap((q) => analyze(q, props[field]?.analyzer ?? {})),
    )].filter((t) => t.length >= 2);
    // 先把命中的字符位置全标上，再把连续的一段合并成一个 <em> —— 避免嵌套标签
    const mark = new Array(text.length).fill(false);
    const lower = text.toLowerCase();
    for (const t of terms) {
      let from = 0, at;
      while ((at = lower.indexOf(t, from)) >= 0) {
        for (let i = at; i < at + t.length; i++) mark[i] = true;
        from = at + 1;
      }
    }
    if (!mark.includes(true)) continue;
    let s = "", open = false;
    for (let i = 0; i < text.length; i++) {
      if (mark[i] && !open) { s += "<em>"; open = true; }
      if (!mark[i] && open) { s += "</em>"; open = false; }
      s += text[i];
    }
    if (open) s += "</em>";
    out[field] = [s.slice(0, 260)];
  }
  return out;
}
