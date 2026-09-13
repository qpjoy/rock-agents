// mock-es.js —— 一个「假装成 Elasticsearch」的 HTTP 服务，内部用 MiniES 干活。
//
// 用途：在没有 Docker 的情况下，验证 lib/es.js 里 ${真 ES} 那条 fetch 链路是不是真的对
// （URL 拼得对不对、_bulk 的 ndjson 格式对不对、别名切换发的报文对不对……）。
//
//   node mock-es.js &                                  # 起在 9299
//   ES_URL=http://localhost:9299 npm run lesson 04     # 课程会以为自己连上了真 ES 8.15
//
// ⚠️ 它只是个验证工具，不是学习材料 —— 想看真 ES 的行为，请起 docker compose 里那个。
import { createServer } from "node:http";
import { MiniES } from "./lib/mines.js";

const es = new MiniES();
const log = [];

const read = (req) => new Promise((res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => res(b)); });

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const path = url.pathname;
  const body = await read(req);
  log.push(`${req.method} ${req.url}`);
  const json = (o, code = 200) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  try {
    if (path === "/" ) return json({ name: "mock", version: { number: "8.15.0" } });
    if (path === "/_bulk") {
      const lines = body.trim().split("\n").map((l) => JSON.parse(l));
      const byIndex = new Map();
      for (let i = 0; i < lines.length; i += 2) {
        const idx = lines[i].index._index;
        if (!byIndex.has(idx)) byIndex.set(idx, []);
        byIndex.get(idx).push(lines[i + 1]);
      }
      const wantRefresh = url.searchParams.get("refresh") === "true";
      for (const [idx, docs] of byIndex) await es.bulk(idx, docs, { refresh: wantRefresh });
      return json({ errors: false, items: [] });
    }
    if (path === "/_aliases") {
      for (const a of JSON.parse(body).actions) if (a.add) await es.putAlias(a.add.alias, a.add.index);
      return json({ acknowledged: true });
    }
    if (path.startsWith("/_alias/")) {
      const target = await es.getAlias(path.slice(8));
      return target ? json({ [target]: { aliases: {} } }) : json({ error: { reason: "missing" } }, 404);
    }
    if (path.startsWith("/_cat/shards/")) {
      const name = path.slice(13);
      return json(es.shardStats(name).map((s) => ({ shard: String(s.shard), prirep: "p", docs: String(s.docs), node: "mock-node" })));
    }
    const [, index, action, id] = path.split("/");
    if (req.method === "PUT" && index && !action) { await es.createIndex(index, JSON.parse(body || "{}")); return json({ acknowledged: true }); }
    if (req.method === "DELETE" && index && !action) { await es.deleteIndex(index); return json({ acknowledged: true }); }
    if (action === "_refresh") return json(await es.refresh(index));
    if (action === "_count") return json(await es.count(index));
    if (action === "_search") {
      const opts = url.searchParams.get("search_type") ? { search_type: url.searchParams.get("search_type") } : {};
      return json(await es.search(index, JSON.parse(body || "{}"), opts));
    }
    if (action === "_explain") return json(await es.explain(index, id, JSON.parse(body).query));
    return json({ error: { reason: "unhandled " + path } }, 400);
  } catch (e) {
    return json({ error: { reason: e.message } }, 500);
  }
}).listen(9299, () => console.error("mock ES on 9299"));

process.on("SIGTERM", () => { console.error("requests:", log.length); process.exit(0); });
