// lib/text.js —— 分析器（Analyzer）：搜索引擎的第一道工序
//
// 「查不到」的 bug，十有八九出在这里。所有引擎（Lucene / ES / PG）的分析器
// 都是同一条流水线，只是零件可换：
//
//   原文 → ① 字符过滤 char_filter → ② 分词 tokenizer → ③ 词元过滤 token_filter → 词元 tokens
//                                                        （小写 / 停用词 / 同义词 / 词干）
//
// ⭐ 铁律：**建索引和查询必须走同一套分析器**，否则索引里存的是 A，查询查的是 B，永远对不上。

/** ① 字符过滤：全角转半角、去掉零宽字符、统一大小写。发生在分词之前。 */
export function charFilter(text) {
  return text
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)) // 全角→半角
    .replace(/　/g, " ")
    .replace(/[​-‍﻿]/g, "")
    .toLowerCase();
}

/** 常见中文停用词（真实项目会有几百个，这里够用即可）。 */
export const STOPWORDS = new Set([
  "的", "了", "吗", "呢", "吧", "啊", "是", "在", "和", "与", "或", "有", "我", "你", "他", "它",
  "这", "那", "个", "怎么", "什么", "a", "an", "the", "is", "are", "of", "to", "for", "and", "or",
]);

/** 同义词表：查询侧展开（`扩展 query`），是最便宜的召回提升手段之一。 */
export const SYNONYMS = new Map(Object.entries({
  路由器: ["wifi", "无线", "网络"],
  wifi: ["路由器", "无线", "网络"],
  保修: ["质保", "包修"],
  质保: ["保修"],
  退货: ["退款", "退掉", "不想要"],
  滤网: ["滤芯", "过滤网"],
  滤芯: ["滤网"],
  噪音: ["声音", "分贝", "吵"],
  续航: ["电池", "用多久", "待机"],
  异味: ["臭", "味道", "发臭"],
  主刷: ["滚刷", "刷子"],
}));

/**
 * ② 分词器。三种模式，对应 ES 里最常用的三种：
 *   - "standard"：英文/数字整词 + 中文二元组（近似 ES 的 standard + cjk_bigram）
 *   - "cjk1"    ：中文一元切分（近似 ES 的 standard 对中文的默认行为）—— 召回高、精度低
 *   - "keyword" ：整段不切（对应 ES 的 keyword 类型）—— 精确匹配专用
 */
export function tokenizer(text, mode = "standard") {
  if (mode === "keyword") return [text];
  const out = [];
  // ⭐ 按原文顺序扫一遍，而不是「先抓完英文再抓中文」——
  //    否则词元的位置（position）就乱了，短语查询会得出错误结果。
  const re = /([a-z0-9]+(?:[-_.][a-z0-9]+)*)|([一-龥]+)|([^a-z0-9一-龥]+)/g;
  for (const m of text.matchAll(re)) {
    if (m[1]) {
      out.push(m[1]);                                   // 整词保留："rk-810" 不能切碎
      if (/[-_.]/.test(m[1])) out.push(...m[1].split(/[-_.]/));  // 顺便也存下 "rk" 和 "810"
    } else if (m[2]) {
      const seg = m[2];
      if (mode === "cjk1") {
        out.push(...seg);
      } else if (seg.length === 1) {
        out.push(seg);
      } else {
        for (let i = 0; i < seg.length - 1; i++) out.push(seg.slice(i, i + 2));
      }
    }
  }
  return out;
}

/** ③ 词元过滤：去停用词。 */
export function removeStopwords(tokens) {
  return tokens.filter((t) => !STOPWORDS.has(t));
}

/** ③ 词元过滤：同义词展开（只在**查询侧**用，索引侧展开会把索引撑大且难改）。 */
export function expandSynonyms(tokens) {
  const out = [...tokens];
  for (const t of tokens) for (const s of SYNONYMS.get(t) || []) out.push(...tokenizer(s));
  return [...new Set(out)];
}

/**
 * 完整分析流水线。
 * @param {string} text
 * @param {{mode?: string, stopwords?: boolean, synonyms?: boolean}} [opts]
 */
export function analyze(text, opts = {}) {
  const { mode = "standard", stopwords = true, synonyms = false } = opts;
  let tokens = tokenizer(charFilter(text), mode);
  if (stopwords) tokens = removeStopwords(tokens);
  if (synonyms) tokens = expandSynonyms(tokens);
  return tokens;
}

/** 把每一级的中间结果都返回，用于教学演示（第 01 课）。 */
export function analyzeSteps(text, opts = {}) {
  const { mode = "standard", stopwords = true, synonyms = false } = opts;
  const filtered = charFilter(text);
  const raw = tokenizer(filtered, mode);
  const noStop = stopwords ? removeStopwords(raw) : raw;
  const expanded = synonyms ? expandSynonyms(noStop) : noStop;
  return [
    ["① char_filter 字符过滤", filtered],
    ["② tokenizer 分词", raw.join(" / ")],
    ["③ stopword 去停用词", noStop.join(" / ")],
    ["③ synonym 同义词展开", expanded.join(" / ")],
  ];
}

/** edge_ngram：搜索框「输入即提示」的底层做法。"扫地机" → 扫 / 扫地 / 扫地机 */
export function edgeNgram(text, min = 1, max = 8) {
  const s = charFilter(text).replace(/\s+/g, "");
  const out = [];
  for (let n = min; n <= Math.min(max, s.length); n++) out.push(s.slice(0, n));
  return out;
}

/** 编辑距离（Levenshtein）：ES 的 fuzzy 查询、拼写纠错都靠它。 */
export function editDistance(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
