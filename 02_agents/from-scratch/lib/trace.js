// lib/trace.js —— 追踪、落盘与「录像带」回放（第 14、15 课）
//
// Agent 出问题时，你需要回答三个问题：模型看到了什么、它决定做什么、工具真的返回了什么。
// 日志散在 console.log 里是答不出来的，所以要有结构化事件 + 可回放的录像带。

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

/** 事件总线：按顺序收事件，可落盘成 JSONL（一行一个事件，方便 grep 和导入）。 */
export function createTrace({ runId = `run-${Date.now().toString(36)}`, file = null } = {}) {
  const events = [];
  const t0 = Date.now();
  return {
    runId,
    events,
    emit(kind, data = {}) {
      events.push({ at: Date.now() - t0, runId, kind, ...data });
      return events.at(-1);
    },
    save() {
      if (!file) return null;
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, events.map((e) => JSON.stringify(e)).join("\n") + "\n");
      return file;
    },
    summary() {
      const tools = events.filter((e) => e.kind === "tool");
      return {
        steps: events.filter((e) => e.kind === "model").length,
        toolCalls: tools.length,
        toolFailures: tools.filter((e) => e.ok === false).length,
        ms: events.at(-1)?.at ?? 0,
      };
    },
  };
}

/**
 * 录像带：把「请求 → 响应」存下来，之后不联网也能跑出一模一样的过程。
 * 用途：复现线上问题、给评测当固定样本、CI 里跑测试不花钱。
 */
export function cassette(file) {
  const tape = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  // 只按「会影响结果的输入」做 key：消息和工具列表。temperature 等参数也可以加进来。
  const keyOf = (request) =>
    createHash("sha256")
      .update(JSON.stringify({ messages: request.messages, tools: request.tools }))
      .digest("hex")
      .slice(0, 16);
  return {
    size: () => Object.keys(tape).length,
    /** 录制模式：真的调用，并把响应存进盒带 */
    recording: (client) => async (request) => {
      const response = await client(request);
      tape[keyOf(request)] = response;
      return response;
    },
    /** 回放模式：不调用模型，直接返回当初记下的响应 */
    replaying: () => async (request) => {
      const hit = tape[keyOf(request)];
      if (!hit) throw new Error(`盒带里没有这条请求（key=${keyOf(request)}）：说明输入变了，回放失效`);
      return hit;
    },
    save() {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(tape, null, 2));
      return file;
    },
  };
}
