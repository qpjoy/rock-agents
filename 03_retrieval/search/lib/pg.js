// lib/pg.js —— PostgreSQL 搜索：能连真库就连，连不上就用等价的 JS 实现演示
//
// 设计上和 lib/es.js 有意不同：
//   ES 的 DSL 是 JSON，模拟一份很划算；SQL 是一门语言，模拟等于写数据库。
// 所以 PG 这两课的**主角永远是 SQL 本身**（一定会完整打印出来），执行分两种：
//   · 配了 PG_URL 且本机有 psql → 真的把 SQL 打到 PostgreSQL 上，看真实结果
//   · 否则                       → 跑一段**行为等价的 JS**，并明确标注「这是模拟」
//
// 这样即使你没装 PG，也能看懂 tsvector / GIN / pg_trgm / pgvector 到底在干什么。

import { execFileSync } from "node:child_process";
import { pgEnv } from "./env.js";
import { analyze, charFilter } from "./text.js";
import { dim, yellow, green, cyan, code } from "./pretty.js";

function hasPsql() {
  try {
    execFileSync("psql", ["--version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

export function getPG({ quiet = false } = {}) {
  const url = pgEnv();
  if (url && hasPsql()) {
    try {
      execFileSync("psql", [url, "-Atc", "select 1"], { stdio: "pipe", timeout: 5000 });
      if (!quiet) console.log(green(`🟢 已连上真实 PostgreSQL（${url.replace(/:[^:@]*@/, ":****@")}）`));
      return {
        mode: "real",
        query(sql) {
          const out = execFileSync("psql", [url, "-X", "-A", "-F\t", "-P", "footer=off", "-c", sql],
            { encoding: "utf8", timeout: 20000 });
          const lines = out.trim().split("\n").filter(Boolean);
          const head = lines.shift()?.split("\t") ?? [];
          return lines.map((l) => Object.fromEntries(l.split("\t").map((v, i) => [head[i], v])));
        },
      };
    } catch (e) {
      if (!quiet) console.log(yellow(`⚠️  psql 连接失败（${String(e.message).split("\n")[0]}），改用 JS 模拟`));
    }
  } else if (!quiet) {
    if (!url) console.log(yellow("🧪 未配置 PG_URL，本课的 SQL 会打印出来但用 JS 模拟执行"));
    else console.log(yellow("🧪 找不到 psql 命令，本课的 SQL 会打印出来但用 JS 模拟执行"));
    console.log(dim("   想连真库：docker compose -f 03_retrieval/search/docker-compose.yml up -d db"));
  }
  return { mode: "sim", query: null };
}

/** 打印 SQL；能真跑就真跑，否则调 simFn() 返回模拟结果。 */
export function runSQL(pg, sql, simFn) {
  code(sql.trim(), "SQL");
  if (pg.mode === "real") {
    try {
      return { rows: pg.query(sql), real: true };
    } catch (e) {
      console.log(yellow(`   ⚠️ 真库执行失败，退回 JS 模拟：${String(e.message).split("\n").slice(0, 2).join(" ")}`));
    }
  }
  console.log(dim("   ↳ （JS 等价模拟）"));
  return { rows: simFn ? simFn() : [], real: false };
}

// ───────── PG 全文检索的 JS 等价实现 ─────────

/**
 * to_tsvector 的模拟：文本 → 词位（lexeme）+ 位置。
 * 真 PG 会做词干还原（english 词典把 running→run），中文要装 zhparser / pg_jieba，
 * 否则 PG 自带的 'simple' 词典对中文只会**按空格切**，等于没切 —— 这是中文用 PG 全文检索的头号坑。
 */
export function toTsvector(text) {
  const tokens = analyze(text, {});
  const map = new Map();
  tokens.forEach((t, i) => {
    if (!map.has(t)) map.set(t, []);
    map.get(t).push(i + 1);
  });
  return map;
}

/** ts_rank 的模拟：命中词数 × 词频，再按文档长度打折（真 PG 的公式更细，思路一致）。 */
export function tsRank(tsv, queryTerms) {
  let hits = 0, freq = 0;
  for (const t of new Set(queryTerms)) {
    const pos = tsv.get(t);
    if (pos) { hits++; freq += pos.length; }
  }
  if (!hits) return 0;
  const len = [...tsv.values()].reduce((a, p) => a + p.length, 0) || 1;
  return (hits + Math.log(1 + freq)) / Math.log(len + 10);
}

/** @@ 操作符：tsvector 匹配 tsquery（这里只支持 & 和 |）。 */
export function tsMatch(tsv, query) {
  const or = query.split("|").map((s) => s.trim());
  return or.some((clause) =>
    clause.split("&").map((s) => s.trim()).every((term) => tsv.has(term)),
  );
}

// ───────── pg_trgm 的 JS 等价实现 ─────────

/** 三元组切分：pg_trgm 会给字符串前后补空格再切三个字符一组。 */
export function trigrams(s) {
  const t = "  " + charFilter(s).replace(/\s+/g, " ").trim() + " ";
  const out = new Set();
  for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3));
  return out;
}

/** similarity(a, b)：两个字符串三元组集合的 Jaccard 相似度。模糊匹配、拼写纠错全靠它。 */
export function similarity(a, b) {
  const A = trigrams(a), B = trigrams(b);
  let inter = 0;
  for (const g of A) if (B.has(g)) inter++;
  return inter / (A.size + B.size - inter || 1);
}

/** 打印一张查询计划的示意（真库上请用 EXPLAIN ANALYZE 看真的）。 */
export function fakePlan(lines) {
  console.log(cyan("  QUERY PLAN（示意）"));
  for (const l of lines) console.log(dim("   " + l));
}
