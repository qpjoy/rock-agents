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

// ─────────────────────────────────────────────────────────────
// 结构化输出兼容层
//
// 背景：model.withStructuredOutput(schema) 默认走 OpenAI 的 json_schema 响应格式，
// 但「OpenAI 兼容」只是兼容接口形状，不代表兼容所有特性。实测：
//   OpenAI / 部分网关     json_schema ✅
//   DeepSeek deepseek-chat  json_schema ❌，functionCalling ✅
//   DeepSeek 思考模型       两者都 ❌（不支持强制 tool_choice）
//
// 所以这里做三级降级：json_schema → functionCalling → 提示词硬编 JSON。
// 第三级不依赖任何特殊能力，只要模型会说话就能用 —— 保证所有课在任何服务商上都跑得起来。

import { z } from "zod";

/** 记住这个服务商能用哪一招，避免每次调用都重新试探 */
let workingMethod = null;

/** 从模型的自由回复里抠出 JSON（可能被 ```json 包着，也可能夹在解释文字里） */
function extractJSON(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.search(/[[{]/);
  if (start < 0) throw new Error(`模型没有返回 JSON：${text.slice(0, 120)}`);
  // 从第一个 { 或 [ 开始，找配对的收尾括号
  const open = raw[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  for (let i = start; i < raw.length; i++) {
    if (raw[i] === open) depth++;
    else if (raw[i] === close && --depth === 0) return JSON.parse(raw.slice(start, i + 1));
  }
  throw new Error(`JSON 不完整：${text.slice(0, 120)}`);
}

/**
 * 要一个「保证吐出合法对象」的模型调用，用法和 withStructuredOutput 一样：
 *
 *   const r = await structured(MySchema).invoke("请分析这条评价……");
 *
 * @param {import("zod").ZodTypeAny} schema zod schema
 * @param {object} [options] 传给 getModel 的参数，如 { temperature: 0 }
 */
export function structured(schema, options = {}) {
  const model = getModel({ temperature: 0, ...options });

  const viaPrompt = async (prompt) => {
    const jsonSchema = JSON.stringify(z.toJSONSchema(schema));
    const res = await model.invoke(
      `${prompt}\n\n` +
        `请严格按下面的 JSON Schema 输出一个 JSON 对象，只输出 JSON 本身，不要任何解释文字：\n${jsonSchema}`,
    );
    return schema.parse(extractJSON(String(res.content)));
  };

  const attempts = {
    jsonSchema: (p) => model.withStructuredOutput(schema, { method: "jsonSchema" }).invoke(p),
    functionCalling: (p) => model.withStructuredOutput(schema, { method: "functionCalling" }).invoke(p),
    prompt: viaPrompt,
  };

  return {
    async invoke(prompt) {
      if (workingMethod) return attempts[workingMethod](prompt);
      let lastError;
      for (const method of ["jsonSchema", "functionCalling", "prompt"]) {
        try {
          const out = await attempts[method](prompt);
          workingMethod = method; // 记住，后面直接走这条路
          return out;
        } catch (e) {
          lastError = e;
        }
      }
      throw lastError;
    },
  };
}

/** 当前服务商实际用上了哪一招（课程里用来打印说明，纯教学用途） */
export function structuredMethod() {
  return workingMethod;
}
