// lib/model.js —— 本系列唯一的「模型入口」（零依赖，只用 fetch）
//
// 两个后端，同一套报文：
//   · 真实后端：POST {BASE_URL}/chat/completions —— 任何 OpenAI 兼容服务
//   · 模拟后端：lib/minillm.js —— 没配 .env 时自动启用，离线可跑，明确标注
//
// 课程代码只认 complete() / rawStream()，所以配不配 Key 都能把 17 节课跑完。
// 账本 ledger 会累计请求次数和 token：第 07 课比较记忆策略、第 13 课做预算守卫都要用它。

import { chatEnv, envSummary } from "./env.js";
import { miniChat, miniSSE, MOCK_MODEL } from "./minillm.js";
import { estimateRequest, estimate, fmt } from "./tokens.js";
import { dim, yellow, bold } from "./pretty.js";

export const ledger = { calls: 0, promptTokens: 0, completionTokens: 0, ms: 0, errors: 0 };
export function resetLedger() {
  Object.assign(ledger, { calls: 0, promptTokens: 0, completionTokens: 0, ms: 0, errors: 0 });
}
export const usageLine = () =>
  `${ledger.calls} 次模型请求 · 约 ${fmt(ledger.promptTokens)} 输入 + ${fmt(ledger.completionTokens)} 输出 tokens · ${ledger.ms.toFixed(0)} ms`;

/** 当前用的是哪个后端。课程开头都会打印它，避免把模拟结果当成真模型能力。 */
export function backend() {
  const cfg = chatEnv();
  return cfg
    ? { kind: "real", model: cfg.model, label: `真实模型 ${cfg.model}`, baseURL: cfg.baseURL }
    : { kind: "mock", model: MOCK_MODEL, label: "模拟模型 MiniLLM（关键词状态机，不是真模型）" };
}

/** 课程开头的一行声明。模拟模式下用醒目颜色，防止误读实验结论。 */
export function announce() {
  const b = backend();
  console.log(b.kind === "real" ? dim(`模型后端 ▸ ${envSummary()}`) : yellow(`模型后端 ▸ ${bold("模拟模型 MiniLLM")}：报文形状真实，语言能力是假的。配好根目录 .env 可切换为真实模型。`));
}

/** 只给真实接口发它认识的字段：mock* 前缀是教学用的，要先摘掉。 */
function wireBody(request) {
  const body = {};
  for (const [k, v] of Object.entries(request)) if (!k.startsWith("mock") && v !== undefined) body[k] = v;
  return body;
}

/**
 * 一次非流式请求。返回的就是接口原始 JSON（choices / usage 都在）。
 * @param {object} request OpenAI 请求体：{messages, tools?, tool_choice?, temperature?, response_format?}
 */
export async function complete(request, { timeoutMs = 60000 } = {}) {
  const cfg = chatEnv();
  const started = Date.now();
  try {
    const json = cfg ? await realComplete(cfg, request, timeoutMs) : miniChat(request);
    ledger.calls++;
    ledger.ms += Date.now() - started;
    const usage = json.usage ?? {};
    ledger.promptTokens += usage.prompt_tokens ?? estimateRequest(request);
    ledger.completionTokens += usage.completion_tokens ?? estimate(JSON.stringify(json.choices?.[0]?.message ?? ""));
    return json;
  } catch (error) {
    ledger.errors++;
    ledger.ms += Date.now() - started;
    throw error;
  }
}

async function realComplete(cfg, request, timeoutMs) {
  const res = await fetch(`${cfg.baseURL}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, ...wireBody(request), stream: false }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const raw = await res.text();
    const detail = raw.slice(0, 300);
    const error = new Error(`模型接口 ${res.status}：${detail}`);
    error.status = res.status;
    // 兼容接口的报错通常是 {"error":{"message":"..."}}，课程里只想显示这一句人话
    try {
      error.providerMessage = JSON.parse(raw)?.error?.message ?? detail;
    } catch {
      error.providerMessage = detail;
    }
    throw error;
  }
  return res.json();
}

/**
 * 流式请求，产出**原始 SSE 文本片段**（没有替你解析）。
 * 第 05 课要自己写解析器，所以这里故意保持“生”的状态；之后课程用 lib/sse.js。
 */
export async function* rawStream(request, { timeoutMs = 60000 } = {}) {
  const cfg = chatEnv();
  const started = Date.now();
  ledger.calls++;
  ledger.promptTokens += estimateRequest(request);
  try {
    if (!cfg) {
      for await (const frame of miniSSE(request)) yield frame;
      return;
    }
    const res = await fetch(`${cfg.baseURL}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({ model: cfg.model, ...wireBody(request), stream: true }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`模型接口 ${res.status}：${(await res.text()).slice(0, 300)}`);
    const decoder = new TextDecoder();
    const reader = res.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      yield decoder.decode(value, { stream: true });
    }
  } finally {
    ledger.ms += Date.now() - started;
  }
}

/** 从自由文本里抠出第一个完整 JSON（第 06 课讲它为什么必需）。 */
export function parseJSONish(text) {
  const fenced = String(text).match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : String(text);
  const start = raw.search(/[[{]/);
  if (start < 0) throw new Error(`模型没有返回 JSON：${String(text).slice(0, 120)}`);
  const open = raw[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  for (let i = start; i < raw.length; i++) {
    if (raw[i] === open) depth++;
    else if (raw[i] === close && --depth === 0) return JSON.parse(raw.slice(start, i + 1));
  }
  throw new Error(`JSON 不完整：${String(text).slice(0, 120)}`);
}

/**
 * 要一个 JSON 对象。先试 response_format，服务不支持（或返回的不是 JSON）就降级成
 * 「提示词硬要 + 抠括号」—— 第 06 课会把这三级降级完整讲一遍。
 */
export async function completeJSON(request, options) {
  try {
    const res = await complete({ ...request, response_format: { type: "json_object" } }, options);
    return parseJSONish(messageOf(res).content);
  } catch (error) {
    if (error.status && error.status >= 500) throw error; // 服务端故障不是兼容性问题
    const res = await complete({
      ...request,
      messages: [...request.messages, { role: "system", content: "只输出一个 JSON，不要解释，不要代码块围栏。" }],
    }, options);
    return parseJSONish(messageOf(res).content);
  }
}

/** 从一条完整响应里取出助手消息（真模型和 MiniLLM 的位置完全一致）。 */
export const messageOf = (response) => response.choices[0].message;

/** 取出这一轮模型请求的工具调用，顺手把 JSON 字符串参数解析好。 */
export function toolCallsOf(response) {
  return (messageOf(response).tool_calls ?? []).map((call) => ({
    id: call.id,
    name: call.function.name,
    args: safeParse(call.function.arguments),
    rawArgs: call.function.arguments,
  }));
}

export function safeParse(text) {
  try { return JSON.parse(text || "{}"); } catch { return {}; }
}
