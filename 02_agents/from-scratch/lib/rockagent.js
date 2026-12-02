// lib/rockagent.js —— 你自己的 Agent 框架（第 16 课）
//
// 把前 15 课的零件装成一个能用的 API：
//   createAgent({ system, tools, middlewares, maxSteps, maxTokens }).run("用户的话")
//
// 设计原则（也是读任何框架源码时该问的问题）：
//   1. 循环、工具、停止条件三件事必须显式可见，不藏在配置里。
//   2. 扩展点只有一个：中间件。日志、审批、预算、追踪、重试都用它实现。
//   3. 工具注册表按 Agent 隔离，不污染全局 —— 两个 Agent 可以有不同权限。
//   4. 库里不打印东西。要展示就通过事件回调，交给调用方决定怎么显示。

import { complete, toolCallsOf, messageOf, ledger } from "./model.js";
import { execute, schemas, TOOLBOX } from "./tools.js";
import { estimateRequest } from "./tokens.js";

/**
 * @param {object} options
 *  - system        系统提示（Agent 的身份和底线）
 *  - tools         工具名数组（取自内置工具箱），或完整工具定义 {name, description, parameters, run, risk}
 *  - middlewares   中间件数组，洋葱式包裹每一次模型调用和工具执行
 *  - maxSteps      轮数上限（必填项，默认 6）
 *  - maxTokens     token 预算（估算值）
 *  - client        模型调用函数，默认 lib/model.js 的 complete（可换成录像带回放）
 *  - onEvent       事件回调：{kind:'model'|'tool'|'stop', ...}
 */
export function createAgent(options = {}) {
  const {
    name = "agent", system = "你是一个助手。", tools = [], middlewares = [],
    maxSteps = 6, maxTokens = Infinity, client = complete, onEvent = () => {},
    request: requestExtras = {}, execOptions = {},
  } = options;

  // 工具注册表：字符串取内置工具，对象是自带实现的新工具
  const registry = {};
  for (const tool of tools) {
    if (typeof tool === "string") {
      if (!TOOLBOX[tool]) throw new Error(`内置工具箱里没有 ${tool}`);
      registry[tool] = TOOLBOX[tool];
    } else {
      const { name: toolName, ...rest } = tool;
      if (!toolName || typeof rest.run !== "function") throw new Error("自定义工具需要 name 和 run");
      registry[toolName] = { risk: "low", ...rest };
    }
  }
  const toolNames = Object.keys(registry);
  const chain = [...middlewares];

  /** 洋葱模型：中间件先执行「进入」逻辑，调用 next() 继续，再执行「退出」逻辑。 */
  async function dispatch(ctx) {
    let index = -1;
    const step = async (i) => {
      if (i <= index) throw new Error("同一个中间件调用了两次 next()");
      index = i;
      const middleware = chain[i];
      if (!middleware) return ctx.kind === "model" ? client(ctx.request) : execute(ctx.name, ctx.args, ctx.execOptions);
      return middleware(ctx, () => step(i + 1));
    };
    return step(0);
  }

  async function run(input, { messages: initial = null, sessionId = null } = {}) {
    const history = initial ?? [
      { role: "system", content: system },
      { role: "user", content: typeof input === "string" ? input : JSON.stringify(input) },
    ];
    if (initial && input) history.push({ role: "user", content: String(input) });

    const trace = [];
    const startedTokens = ledger.promptTokens + ledger.completionTokens;
    const emit = (event) => {
      trace.push(event);
      onEvent({ agent: name, sessionId, ...event });
    };

    for (let step = 1; ; step++) {
      if (step > maxSteps) return done("max_steps", `已达轮数上限 ${maxSteps}`);
      const used = ledger.promptTokens + ledger.completionTokens - startedTokens;
      if (used > maxTokens) return done("budget", `已超 token 预算（约 ${used}/${maxTokens}）`);

      const request = {
        messages: history,
        ...(toolNames.length ? { tools: schemas(toolNames, registry), tool_choice: "auto" } : {}),
        temperature: 0,
        ...requestExtras,
      };
      const response = await dispatch({ kind: "model", agent: name, step, request, estimate: estimateRequest(request) });
      const assistant = messageOf(response);
      const calls = toolCallsOf(response);
      history.push(assistant);
      emit({ kind: "model", step, content: assistant.content, calls: calls.map((c) => ({ name: c.name, args: c.args })) });

      if (!calls.length) return done("answer", "模型给出了最终回答", assistant.content ?? "");

      for (const call of calls) {
        const result = await dispatch({
          kind: "tool", agent: name, step, name: call.name, args: call.args,
          risk: registry[call.name]?.risk ?? "unknown",
          execOptions: { ...execOptions, registry },
        });
        history.push({ role: "tool", tool_call_id: call.id, name: call.name, content: result.content });
        emit({ kind: "tool", step, name: call.name, args: call.args, ok: result.ok, ms: result.ms, content: result.content });
      }
    }

    function done(stop, why, answer = "") {
      emit({ kind: "stop", stop, why });
      return { stop, why, answer, messages: history, trace, steps: trace.filter((e) => e.kind === "model").length };
    }
  }

  return { name, run, toolNames, registry, use: (middleware) => (chain.push(middleware), undefined) };
}

// ───────────────────────── 自带的中间件 ─────────────────────────

/** 日志：把每一步交给你的回调，库本身不打印。 */
export const withLogging = (log) => async (ctx, next) => {
  const started = Date.now();
  const out = await next();
  log({
    kind: ctx.kind, step: ctx.step, name: ctx.name,
    ms: Date.now() - started,
    detail: ctx.kind === "model" ? `${ctx.estimate} tokens 输入` : `${ctx.name} ${out.ok ? "ok" : "失败"}`,
  });
  return out;
};

/** 审批：高风险工具必须过策略函数（第 12 课）。 */
export const withApproval = (policy) => async (ctx, next) => {
  if (ctx.kind !== "tool") return next();
  const decision = await policy(ctx);
  if (decision?.allow === false) {
    return { ok: false, name: ctx.name, args: ctx.args, ms: 0, content: JSON.stringify({ error: { code: "denied", message: `审批未通过：${decision.reason}` } }) };
  }
  return next();
};

/** 预演：高风险工具只报告「将要做什么」，不真的执行（第 12 课）。 */
export const withDryRun = (enabled = true) => async (ctx, next) => {
  if (!enabled || ctx.kind !== "tool" || ctx.risk === "low") return next();
  return { ok: true, name: ctx.name, args: ctx.args, ms: 0, dryRun: true, content: JSON.stringify({ dry_run: true, would_call: ctx.name, args: ctx.args }) };
};

/** 重试：只重试模型调用里可重试的错误（第 13 课）。 */
export const withRetry = ({ retries = 2, baseMs = 200 } = {}) => async (ctx, next) => {
  if (ctx.kind !== "model") return next();
  for (let attempt = 1; ; attempt++) {
    try {
      return await next();
    } catch (error) {
      const canRetry = (error.status === 429 || error.status >= 500 || error.name === "TimeoutError") && attempt <= retries;
      if (!canRetry) throw error;
      await new Promise((r) => setTimeout(r, baseMs * 2 ** (attempt - 1)));
    }
  }
};

/** 只读工具的结果缓存：同样的参数不必查两次。 */
export const withToolCache = () => {
  const cache = new Map();
  return async (ctx, next) => {
    if (ctx.kind !== "tool" || ctx.risk !== "low") return next();
    const key = `${ctx.name}:${JSON.stringify(ctx.args)}`;
    if (cache.has(key)) return { ...cache.get(key), cached: true };
    const out = await next();
    if (out.ok) cache.set(key, out);
    return out;
  };
};

/** 追踪：把事件写进 lib/trace.js 的事件总线（第 14 课）。 */
export const withTrace = (trace) => async (ctx, next) => {
  const out = await next();
  trace.emit(ctx.kind, ctx.kind === "model" ? { step: ctx.step, estimate: ctx.estimate } : { step: ctx.step, name: ctx.name, ok: out.ok });
  return out;
};
