// lib/llm.js —— 零依赖的 LLM 客户端（OpenAI 兼容接口，纯 fetch）
//
// 搜索轨道里 LLM 只在三个地方出场，都是「配了就更好玩，没配也能跑」：
//   · 查询改写 / 意图识别（第 11 课）
//   · LLM 重排、生成答案（第 12 课）
//   · 把搜索包成工具给 Agent 用（第 15 课）

import { chatEnv } from "./env.js";
import { dim, yellow } from "./pretty.js";

export function llmReady() {
  return chatEnv() !== null;
}

/** 没配模型时，课程会打印这句然后跳过 LLM 环节，不会崩。 */
export function warnNoLLM(what = "本环节") {
  console.log(yellow(`⏭️  未配置 BASE_URL / API_KEY / MODEL_NAME，${what}已跳过。`));
  console.log(dim("   在仓库根目录的 .env 里配好即可（和其他三条轨道共用一份配置）。"));
}

async function call(body) {
  const cfg = chatEnv();
  if (!cfg) throw new Error("未配置模型");
  const res = await fetch(`${cfg.baseURL}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, ...body }),
  });
  if (!res.ok) throw new Error(`模型接口 ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

/** 最简单的一问一答。 */
export async function chat(messages, opts = {}) {
  const json = await call({ messages, temperature: opts.temperature ?? 0, ...opts });
  return json.choices[0].message.content ?? "";
}

/**
 * 要求模型返回 JSON。
 * 不用 response_format，改用「提示词 + 抠花括号」—— 因为各家兼容性差异太大
 * （详见主轨道 lib/llm.js 里那张实测表：DeepSeek 的 json_schema 会 400）。
 */
export async function json(messages, opts = {}) {
  const text = await chat(
    [...messages, { role: "system", content: "只输出一个 JSON，不要解释，不要代码块围栏。" }],
    opts,
  );
  const m = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) throw new Error(`模型没返回 JSON：${text.slice(0, 200)}`);
  return JSON.parse(m[0]);
}

/**
 * 带工具调用的一轮对话（第 15 课的 Agent 循环靠它）。
 * @returns {{message: object, toolCalls: {id, name, args}[]}}
 */
export async function chatWithTools(messages, tools, opts = {}) {
  const res = await call({ messages, tools, tool_choice: opts.toolChoice ?? "auto", temperature: 0 });
  const msg = res.choices[0].message;
  const toolCalls = (msg.tool_calls ?? []).map((tc) => ({
    id: tc.id,
    name: tc.function.name,
    args: safeParse(tc.function.arguments),
  }));
  return { message: msg, toolCalls };
}

function safeParse(s) {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
}
