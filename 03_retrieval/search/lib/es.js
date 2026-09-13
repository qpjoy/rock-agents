// lib/es.js —— 一个客户端，两种后端
//
//   配了 ES_URL 且连得上  → 真 Elasticsearch（纯 fetch，不装任何 npm 包，ES 本来就是 REST 服务）
//   没配 / 连不上         → 内置的 MiniES 模拟器（lib/mines.js）
//
// 两边**方法名和 DSL 完全一致**，所以每一课的代码你都可以：
//   先用模拟器跑通看懂 → 起个 docker ES → 一个字不改再跑一遍，验证「我学的是真的」。

import { MiniES } from "./mines.js";
import { esEnv } from "./env.js";
import { dim, yellow, green } from "./pretty.js";

class RealES {
  constructor(cfg) {
    this.cfg = cfg;
    this.mode = "real";
  }

  headers() {
    const h = { "content-type": "application/json" };
    if (this.cfg.apiKey) h.authorization = `ApiKey ${this.cfg.apiKey}`;
    else if (this.cfg.username) {
      h.authorization = "Basic " + Buffer.from(`${this.cfg.username}:${this.cfg.password ?? ""}`).toString("base64");
    }
    return h;
  }

  async req(method, path, body, { ndjson = false } = {}) {
    const res = await fetch(`${this.cfg.url}${path}`, {
      method,
      headers: ndjson ? { ...this.headers(), "content-type": "application/x-ndjson" } : this.headers(),
      body: body == null ? undefined : ndjson ? body : JSON.stringify(body),
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : {};
    if (!res.ok) {
      const reason = json?.error?.reason ?? text.slice(0, 300);
      throw new Error(`ES ${method} ${path} → ${res.status}: ${reason}`);
    }
    return json;
  }

  info() { return this.req("GET", "/"); }

  async createIndex(name, body = {}) {
    await this.req("DELETE", `/${name}`).catch(() => {});
    return this.req("PUT", `/${name}`, body);
  }

  deleteIndex(name) { return this.req("DELETE", `/${name}`).catch(() => ({ acknowledged: true })); }

  async bulk(name, docs, { refresh = true } = {}) {
    const lines = docs.flatMap((d) => [
      JSON.stringify({ index: { _index: name, _id: d.id } }),
      JSON.stringify(d),
    ]).join("\n") + "\n";
    const r = await this.req("POST", `/_bulk${refresh ? "?refresh=true" : ""}`, lines, { ndjson: true });
    if (r.errors) {
      const first = r.items.find((i) => Object.values(i)[0].error);
      throw new Error(`bulk 写入报错：${JSON.stringify(Object.values(first)[0].error).slice(0, 300)}`);
    }
    return { errors: false, items: docs.length };
  }

  refresh(name) { return this.req("POST", `/${name}/_refresh`); }

  /** 原子地把别名指向新索引（顺便摘掉它在别的索引上的绑定）。 */
  async putAlias(alias, index) {
    const current = await this.getAlias(alias);
    const actions = [];
    if (current && current !== index) actions.push({ remove: { index: current, alias } });
    actions.push({ add: { index, alias } });
    return this.req("POST", "/_aliases", { actions });
  }

  async getAlias(alias) {
    try {
      const r = await this.req("GET", `/_alias/${alias}`);
      return Object.keys(r)[0] ?? null;
    } catch {
      return null;
    }
  }
  count(name) { return this.req("GET", `/${name}/_count`); }

  search(name, body = {}, opts = {}) {
    const qs = opts.search_type ? `?search_type=${opts.search_type}` : "";
    return this.req("POST", `/${name}/_search${qs}`, body);
  }

  explain(name, id, query) { return this.req("POST", `/${name}/_explain/${id}`, { query }); }

  async shardStats(name) {
    const rows = await this.req("GET", `/_cat/shards/${name}?format=json`);
    return rows.filter((r) => r.prirep === "p").map((r) => ({ shard: Number(r.shard), docs: Number(r.docs ?? 0), node: r.node }));
  }
}

let _client = null;

/**
 * 拿一个 ES 客户端。
 * @param {{quiet?: boolean}} [opts]
 * @returns {Promise<MiniES|RealES>}
 */
export async function getES({ quiet = false } = {}) {
  if (_client) return _client;
  const cfg = esEnv();
  if (cfg) {
    const real = new RealES(cfg);
    try {
      const info = await Promise.race([
        real.info(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("连接超时（3 秒）")), 3000)),
      ]);
      if (!quiet) console.log(green(`🟢 已连上真实 Elasticsearch ${info.version?.number}（${cfg.url}）`));
      return (_client = real);
    } catch (e) {
      if (!quiet) console.log(yellow(`⚠️  连不上 ${cfg.url}（${e.message}），改用内置 MiniES 模拟器`));
    }
  } else if (!quiet) {
    console.log(yellow("🧪 未配置 ES_URL，使用内置 MiniES 模拟器（lib/mines.js）"));
    console.log(dim("   想连真集群：docker compose -f 03_retrieval/search/docker-compose.yml up -d，然后在 .env 里写 ES_URL=http://localhost:9200"));
  }
  return (_client = new MiniES());
}

/** 每节课开头都会调它：建索引 + 灌数据。 */
export async function setupIndex(es, name, { mappings, settings, docs, refresh = true }) {
  await es.deleteIndex?.(name).catch?.(() => {});
  await es.createIndex(name, { mappings, settings });
  if (docs?.length) await es.bulk(name, docs, { refresh });
  return es;
}

/** 打印一份检索结果（两种后端返回结构相同）。 */
export function printHits(res, { hit, dim: d } = {}) {
  res.hits.hits.forEach((h, i) => {
    const src = h._source ?? {};
    hit(i + 1, h._score ?? 0, src.title ?? h._id, `${h._id}${h._shard != null ? ` · 分片${h._shard}` : ""}`);
    if (h.highlight) {
      for (const frag of Object.values(h.highlight).flat()) console.log(d("      " + frag.slice(0, 120)));
    }
  });
}
