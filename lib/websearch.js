// lib/websearch.js —— 联网搜索工厂（多提供商 + 免 key 兜底 + 离线兜底）
//
// 和 lib/embeddings.js 一个套路：配了就用真的，没配就自动降级，保证课程在任何环境都跑得起来。
// 优先级：
//   ① .env 配了 SEARCH_PROVIDER  → 用真正的搜索 API（Tavily / 博查 / SearXNG）
//   ② 没配但能连上维基百科        → 用维基百科开放 API（免 key，但国内可能连不上）
//   ③ 都不行                      → 内置离线语料（能跑通流程、能学会原理）
//
// 生产上你会选 ①。教学上 ②③ 保证你不用先去注册账号就能开始学。

import { dim, yellow } from "./pretty.js";

const TIMEOUT = 10_000;

async function fetchJSON(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

// ─────────────────────────────────────────────
// ① 真正的搜索 API
// 统一返回格式：[{ title, url, snippet }]

/** Tavily —— 专为 LLM 设计的搜索 API，返回的是清洗过的正文而不是网页 */
async function tavily(query, k, { apiKey }) {
  const data = await fetchJSON("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ api_key: apiKey, query, max_results: k, search_depth: "basic" }),
  });
  return (data.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.content }));
}

/** 博查 Bocha —— 国内可直连的搜索 API */
async function bocha(query, k, { apiKey }) {
  const data = await fetchJSON("https://api.bochaai.com/v1/web-search", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ query, count: k, summary: true }),
  });
  return (data.data?.webPages?.value ?? []).map((r) => ({ title: r.name, url: r.url, snippet: r.summary ?? r.snippet }));
}

/** SearXNG —— 开源元搜索引擎，自己部署一个就完全免费且可控 */
async function searxng(query, k, { baseURL }) {
  const data = await fetchJSON(`${baseURL.replace(/\/$/, "")}/search?q=${encodeURIComponent(query)}&format=json`);
  return (data.results ?? []).slice(0, k).map((r) => ({ title: r.title, url: r.url, snippet: r.content }));
}

// ─────────────────────────────────────────────
// ② 维基百科开放 API —— 免 key，但国内直连通常失败

async function wikipedia(query, k) {
  const base = "https://zh.wikipedia.org/w/api.php";
  const s = await fetchJSON(
    `${base}?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=${k}&origin=*`,
  );
  const hits = s.query?.search ?? [];
  if (hits.length === 0) return [];
  const ids = hits.map((h) => h.pageid).join("|");
  const e = await fetchJSON(
    `${base}?action=query&prop=extracts&exintro&explaintext&pageids=${ids}&format=json&origin=*`,
  );
  return hits.map((h) => ({
    title: h.title,
    url: `https://zh.wikipedia.org/?curid=${h.pageid}`,
    snippet: (e.query?.pages?.[h.pageid]?.extract ?? h.snippet.replace(/<[^>]+>/g, "")).slice(0, 400),
  }));
}

// ─────────────────────────────────────────────
// ③ 离线兜底语料 —— 断网也能学

const OFFLINE = [
  { title: "Model Context Protocol (MCP)", url: "offline://mcp",
    snippet: "MCP 是 Anthropic 于 2024 年 11 月开源的协议，用统一方式把工具、资源、提示词暴露给 LLM 应用，被称为「AI 应用的 USB-C 接口」。" },
  { title: "RAG 检索增强生成", url: "offline://rag",
    snippet: "RAG 在生成前先从外部知识库检索相关片段拼入提示词，成本远低于微调，且知识可实时更新。" },
  { title: "BM25 排序算法", url: "offline://bm25",
    snippet: "BM25 基于词频、逆文档频率和文档长度归一化打分，是 Lucene 与 Elasticsearch 的默认相关度算法。" },
  { title: "LangGraph", url: "offline://langgraph",
    snippet: "LangGraph 用图（State/Node/Edge）编排有状态、可中断、可持久化的 Agent 工作流，支持环与人机协作。" },
  { title: "HyDE 假设性文档嵌入", url: "offline://hyde",
    snippet: "HyDE 先让模型生成一段假设性答案，再用这段答案去检索，缓解问句与文档语言空间不一致的问题。" },
];

function offline(query, k) {
  const q = query.toLowerCase();
  const scored = OFFLINE.map((d) => {
    const text = `${d.title} ${d.snippet}`.toLowerCase();
    let score = 0;
    for (let i = 0; i < q.length - 1; i++) if (text.includes(q.slice(i, i + 2))) score++;
    return { d, score };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, k).map((x) => x.d);
}

// ─────────────────────────────────────────────

let cached = null;

/**
 * 拿到一个可用的搜索器。
 * @returns {Promise<{ name: string, isReal: boolean, search: (q: string, k?: number) => Promise<{title:string,url:string,snippet:string}[]> }>}
 */
export async function getSearch() {
  if (cached) return cached;

  const { SEARCH_PROVIDER, SEARCH_API_KEY, SEARXNG_URL } = process.env;

  if (SEARCH_PROVIDER === "tavily" && SEARCH_API_KEY) {
    console.log(dim("🌐 搜索提供商：Tavily"));
    cached = { name: "Tavily", isReal: true, search: (q, k = 3) => tavily(q, k, { apiKey: SEARCH_API_KEY }) };
  } else if (SEARCH_PROVIDER === "bocha" && SEARCH_API_KEY) {
    console.log(dim("🌐 搜索提供商：博查 Bocha"));
    cached = { name: "博查", isReal: true, search: (q, k = 3) => bocha(q, k, { apiKey: SEARCH_API_KEY }) };
  } else if (SEARCH_PROVIDER === "searxng" && SEARXNG_URL) {
    console.log(dim(`🌐 搜索提供商：SearXNG (${SEARXNG_URL})`));
    cached = { name: "SearXNG", isReal: true, search: (q, k = 3) => searxng(q, k, { baseURL: SEARXNG_URL }) };
  } else {
    // 没配就试试免 key 的维基百科，连不上再退到离线语料
    try {
      await wikipedia("测试", 1);
      console.log(dim("🌐 搜索提供商：维基百科开放 API（免 key）"));
      cached = { name: "维基百科", isReal: true, search: (q, k = 3) => wikipedia(q, k) };
    } catch {
      console.log(
        yellow(
          "📦 连不上外网搜索，已降级为「内置离线语料」。流程能跑通、原理能学会，" +
            "但搜不到真实网页 —— 想要真实效果，在 .env 里配 SEARCH_PROVIDER（见 .env.example）。",
        ),
      );
      cached = { name: "离线语料", isReal: false, search: async (q, k = 3) => offline(q, k) };
    }
  }
  return cached;
}
