import "../../../lib/load-env.js";
import { fileURLToPath } from "node:url";
const trackRoot = fileURLToPath(new URL("../", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
export const PATHS = { trackRoot, repoRoot };

/** 聊天模型配置（第 11/13/15 课用），没配返回 null —— 那些课会自动跳过 LLM 环节。 */
export function chatEnv() {
  const { BASE_URL, API_KEY, MODEL_NAME } = process.env;
  if (!BASE_URL || !API_KEY || !MODEL_NAME || API_KEY.includes("xxxx")) return null;
  return { baseURL: BASE_URL.replace(/\/$/, ""), apiKey: API_KEY, model: MODEL_NAME };
}

/** 嵌入模型配置（向量课用），没配就降级成本地玩具嵌入器。 */
export function embedEnv() {
  const { EMBEDDINGS_BASE_URL, EMBEDDINGS_API_KEY, EMBEDDINGS_MODEL } = process.env;
  if (!EMBEDDINGS_BASE_URL || !EMBEDDINGS_API_KEY || !EMBEDDINGS_MODEL) return null;
  return {
    baseURL: EMBEDDINGS_BASE_URL.replace(/\/$/, ""),
    apiKey: EMBEDDINGS_API_KEY,
    model: EMBEDDINGS_MODEL,
  };
}

/** Elasticsearch 地址（第 04~07、13、14 课）。没配 → 用内置 MiniES 模拟器。 */
export function esEnv() {
  const url = process.env.ES_URL;
  if (!url) return null;
  return {
    url: url.replace(/\/$/, ""),
    username: process.env.ES_USERNAME,
    password: process.env.ES_PASSWORD,
    apiKey: process.env.ES_API_KEY,
  };
}

/** PostgreSQL 连接串（第 08/09 课）。没配 → 用内置 MiniPG 模拟器。 */
export function pgEnv() {
  return process.env.PG_URL || null;
}
