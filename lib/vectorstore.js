// lib/vectorstore.js —— MiniVectorStore：一个 50 行的教学版内存向量库
//
// 生产中你会用 Chroma / pgvector / Milvus / Pinecone 等真正的向量数据库，
// 但它们的核心原理全在这 50 行里：
//   1. 存入：把每段文档的「向量 + 原文」存成一条记录
//   2. 检索：把问题也变成向量，和库里每条记录算余弦相似度，取最高的 k 条
//
// 我们继承了 LangChain 官方的 VectorStore 基类，所以 .similaritySearch()、
// .asRetriever() 这些标准 API 全部可用 —— 学会它 = 学会所有向量库的用法。

import { VectorStore } from "@langchain/core/vectorstores";

/** 余弦相似度：两个向量方向越接近，值越接近 1 */
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

export class MiniVectorStore extends VectorStore {
  _vectorstoreType() {
    return "mini";
  }

  constructor(embeddings, config = {}) {
    super(embeddings, config);
    /** @type {{ vector: number[], doc: import("@langchain/core/documents").Document }[]} */
    this.memory = [];
  }

  // ---- 存入 ----
  async addVectors(vectors, documents) {
    vectors.forEach((vector, i) => this.memory.push({ vector, doc: documents[i] }));
  }

  async addDocuments(documents) {
    const vectors = await this.embeddings.embedDocuments(documents.map((d) => d.pageContent));
    await this.addVectors(vectors, documents);
  }

  // ---- 检索：这就是「语义搜索」的全部秘密 ----
  async similaritySearchVectorWithScore(queryVector, k) {
    return this.memory
      .map(({ vector, doc }) => [doc, cosine(queryVector, vector)])
      .sort((a, b) => b[1] - a[1])
      .slice(0, k);
  }

  /** 便捷工厂：一行代码从文档建库 */
  static async fromDocuments(docs, embeddings) {
    const store = new this(embeddings);
    await store.addDocuments(docs);
    return store;
  }
}
