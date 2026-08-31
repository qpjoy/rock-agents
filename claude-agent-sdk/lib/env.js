// lib/env.js —— 统一加载 .env、读取模型/凭证配置（各课 import 它即可，无论从哪个目录运行都能找到 .env）。
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// override: true —— 让 .env 覆盖已存在的同名环境变量。
// 很多同学本机已经 export 过 ANTHROPIC_*（用官方 Claude Code），不覆盖的话 .env 会被静默忽略。
dotenv.config({ path: path.join(root, ".env"), override: true });

/** 可选的模型（.env 里的 ANTHROPIC_MODEL）。为空时传给 SDK 就是「用默认模型」。 */
export const MODEL = process.env.ANTHROPIC_MODEL || undefined;

/** 自定义端点（三方 Anthropic 兼容端点）。为空即官方 Anthropic。仅用于体检时显示。 */
export const BASE_URL = process.env.ANTHROPIC_BASE_URL || undefined;

/**
 * 凭证是否已配置。
 * 官方用 ANTHROPIC_API_KEY；三方 Anthropic 兼容端点通常用 ANTHROPIC_AUTH_TOKEN（Bearer）。
 * 两者有其一（且不是占位符）即可 —— SDK 会自动从环境变量里读走。
 */
export function hasKey() {
  const k = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || "";
  return k.length > 0 && !k.includes("xxxx") && !k.includes("你的三方Key");
}
