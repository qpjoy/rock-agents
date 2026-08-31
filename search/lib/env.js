// lib/env.js —— 零依赖的 .env 读取器
//
// 「搜索篇」整条轨道**不装任何 npm 包**：
//   · Elasticsearch 是 REST 服务 → 用内置 fetch 就够了
//   · PostgreSQL 用命令行 psql   → 用 child_process
//   · 大模型是 OpenAI 兼容接口   → 还是 fetch
// 所以连 dotenv 都不需要，自己读 20 行。
//
// 读取顺序：先读仓库根目录的 .env（和其他三条轨道共用一份配置），
// 再读 search/.env（如果你想给搜索篇单独配 ES_URL / PG_URL）。后者覆盖前者。

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const trackRoot = path.resolve(here, "..");
const repoRoot = path.resolve(trackRoot, "..");

function loadFile(file) {
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val) process.env[key] = val; // 空值不覆盖，避免把真配置擦掉
  }
}

loadFile(path.join(repoRoot, ".env"));
loadFile(path.join(trackRoot, ".env"));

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
