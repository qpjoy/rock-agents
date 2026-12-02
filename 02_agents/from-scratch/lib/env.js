// lib/env.js —— 读取仓库根目录的统一配置（零依赖，手写 .env 解析）
// 本系列只用一份配置：仓库根目录的 .env。没有配置也能跑完所有课（走内置模拟模型）。
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const TRACK_ROOT = fileURLToPath(new URL("../", import.meta.url));

/** 解析一行 KEY=VALUE：支持 export 前缀、引号、行尾注释。系统环境变量优先。 */
function parseInto(file, env) {
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim().replace(/^export\s+/, "");
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (/^".*"$/.test(value) || /^'.*'$/.test(value)) value = value.slice(1, -1);
    else value = value.split(" #")[0].trim();
    if (!Object.hasOwn(env, key)) env[key] = value; // 已存在的环境变量不被文件覆盖
  }
}
parseInto(path.join(REPO_ROOT, ".env"), process.env);

/**
 * 聊天模型配置。没配齐就返回 null —— 这时课程自动切换到内置模拟模型。
 * BASE_URL 要求是 OpenAI 兼容地址（末尾一般是 /v1）。
 */
export function chatEnv() {
  if (process.env.ROCK_MOCK === "1") return null; // 强制使用模拟模型，便于离线复现
  const { BASE_URL, API_KEY, MODEL_NAME } = process.env;
  if (!BASE_URL || !API_KEY || !MODEL_NAME || API_KEY.includes("xxxx")) return null;
  return { baseURL: BASE_URL.replace(/\/+$/, ""), apiKey: API_KEY, model: MODEL_NAME };
}

/** 课程里用来提示“现在跑的是真模型还是模拟模型”。 */
export function envSummary() {
  const cfg = chatEnv();
  return cfg
    ? `真实模型：${cfg.model} @ ${cfg.baseURL}`
    : "模拟模型：lib/minillm.js（未配置 .env 或设置了 ROCK_MOCK=1）";
}
