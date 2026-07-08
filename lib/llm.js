// lib/llm.js —— 聊天模型工厂
// 整个教程只在这里创建模型实例：任何 OpenAI 兼容接口（DeepSeek / Kimi / 智谱 /
// SiliconFlow / OpenRouter / OpenAI ……）都通过 baseURL + apiKey 接入。
import { ChatOpenAI } from "@langchain/openai";
import { requireEnv } from "./env.js";

/**
 * 创建一个聊天模型实例。
 * @param {object} [options] 想覆盖的参数，如 { temperature: 0 }
 * @returns {ChatOpenAI}
 */
export function getModel(options = {}) {
  const { baseURL, apiKey, modelName } = requireEnv();
  return new ChatOpenAI({
    model: modelName,
    apiKey,
    // configuration 会原样传给底层 OpenAI SDK —— baseURL 就是在这里换成第三方服务的
    configuration: { baseURL },
    temperature: 0.7,
    ...options,
  });
}
