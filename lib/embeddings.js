// lib/embeddings.js —— 嵌入模型工厂（带本地降级方案）
//
// RAG 需要「嵌入模型」把文字变成向量。但很多聊天模型服务商（比如 DeepSeek）
// 并不提供嵌入接口。所以这里做了两手准备：
//   1. .env 里配置了 EMBEDDINGS_* → 使用真正的嵌入模型（效果好）
//   2. 没配置 → 自动降级为 LocalHashEmbeddings（本地玩具嵌入器，零依赖零费用，
//      基于「字符二元组哈希」，中文也能算出像模样的相似度，足够教学演示）
//
// 顺便，读懂 LocalHashEmbeddings 的 40 行代码，你就理解了嵌入的本质：
// 「把一段文字变成一个固定长度的数字数组，语义越近的文字，数组方向越接近」。

import { OpenAIEmbeddings } from "@langchain/openai";
import { Embeddings } from "@langchain/core/embeddings";
import { optionalEmbeddingsEnv } from "./env.js";
import { dim, yellow } from "./pretty.js";

/** 本地玩具嵌入器：把文本的字符二元组哈希进一个 512 维向量。 */
export class LocalHashEmbeddings extends Embeddings {
  constructor(dim = 512) {
    super({});
    this.dim = dim;
  }

  _embed(text) {
    const v = new Array(this.dim).fill(0);
    const s = text.toLowerCase().replace(/\s+/g, "");
    // 取相邻两个字符作为一个「特征」（对中文特别友好：词大多是两字的）
    for (let i = 0; i < s.length - 1; i++) {
      const gram = s.slice(i, i + 2);
      // 简单的字符串哈希 → 落到向量的某一维上 +1
      let h = 0;
      for (const ch of gram) h = (h * 131 + ch.codePointAt(0)) >>> 0;
      v[h % this.dim] += 1;
    }
    // 归一化成单位向量，这样点积 = 余弦相似度
    const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
    return v.map((x) => x / norm);
  }

  async embedDocuments(texts) {
    return texts.map((t) => this._embed(t));
  }

  async embedQuery(text) {
    return this._embed(text);
  }
}

/**
 * 获取嵌入模型：优先用 .env 里配置的真模型，否则降级为本地玩具嵌入器。
 * @returns {{ embeddings: Embeddings, isLocal: boolean }}
 */
export function getEmbeddings() {
  const cfg = optionalEmbeddingsEnv();
  if (cfg) {
    console.log(dim(`🧲 使用真实嵌入模型: ${cfg.model}`));
    return {
      embeddings: new OpenAIEmbeddings({
        model: cfg.model,
        apiKey: cfg.apiKey,
        configuration: { baseURL: cfg.baseURL },
      }),
      isLocal: false,
    };
  }
  console.log(
    yellow(
      "🧸 未配置 EMBEDDINGS_*，已降级为「本地玩具嵌入器」。能跑通、能学会原理，" +
        "但检索质量一般 —— 想要真实效果，参考 .env.example 配置一个嵌入模型（如 SiliconFlow 免费的 BAAI/bge-m3）。",
    ),
  );
  return { embeddings: new LocalHashEmbeddings(), isLocal: true };
}
