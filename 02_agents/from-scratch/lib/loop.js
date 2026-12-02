// lib/loop.js —— 教学版 Agent 循环（第 04 课手写一遍后抽到这里）
//
// Agent = 模型 + 工具 + 一个带停止条件的循环。就这三样，没有魔法。
// 这里多出来的只有「钩子」：让后面的课在不改循环的前提下插进流式、审批、追踪、预算。

import { complete, toolCallsOf, messageOf, ledger } from "./model.js";
import { execute, schemas } from "./tools.js";

/**
 * @param {object} options
 *  - messages   起始消息（至少要有一条 system 和一条 user）
 *  - toolNames  这次允许用的工具名
 *  - maxSteps   最多几轮模型请求（必须有：模型不会自己保证收敛）
 *  - maxTokens  token 预算，超了就停（估算值，防失控）
 *  - hooks      { onAssistant(msg, calls), onToolResult(result), onStop(reason) }
 *  - execOptions 透传给工具执行器：{ dryRun, approve, timeoutMs }
 *  - request    透传给模型的额外字段：{ temperature, response_format }
 *  - client     换掉模型调用本身：加重试、加追踪、放录像带回放（第 13~15 课）
 */
export async function runAgent({
  messages, toolNames = [], maxSteps = 6, maxTokens = Infinity,
  hooks = {}, execOptions = {}, request = {}, client = complete,
}) {
  const history = [...messages];
  const trace = [];
  const startTokens = ledger.promptTokens + ledger.completionTokens;
  let steps = 0;

  for (;;) {
    if (steps >= maxSteps) return finish("max_steps", `已达循环上限 ${maxSteps} 轮`);
    const used = ledger.promptTokens + ledger.completionTokens - startTokens;
    if (used > maxTokens) return finish("budget", `已超 token 预算（约 ${used}/${maxTokens}）`);

    steps++;
    const response = await client({
      messages: history,
      ...(toolNames.length ? { tools: schemas(toolNames, execOptions.registry), tool_choice: "auto" } : {}),
      ...request,
    });
    const assistant = messageOf(response);
    const calls = toolCallsOf(response);
    history.push(assistant);
    trace.push({ step: steps, kind: "assistant", content: assistant.content, calls: calls.map((c) => ({ name: c.name, args: c.args })) });
    await hooks.onAssistant?.(assistant, calls, steps);

    if (!calls.length) return finish("answer", "模型给出了最终回答", assistant.content ?? "");

    for (const call of calls) {
      const result = await execute(call.name, call.args, execOptions);
      history.push({ role: "tool", tool_call_id: call.id, name: call.name, content: result.content });
      trace.push({ step: steps, kind: "tool", name: call.name, args: call.args, ok: result.ok, content: result.content, ms: result.ms });
      await hooks.onToolResult?.(result, call, steps);
    }
  }

  function finish(stop, why, answer = "") {
    hooks.onStop?.(stop, why);
    return { stop, why, answer, steps, messages: history, trace };
  }
}
