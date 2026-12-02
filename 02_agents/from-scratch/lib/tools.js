// lib/tools.js —— 工具箱：说明书（给模型看）+ 实现（程序执行）+ 执行器
//
// 一个工具 = 三样东西：
//   1. 名字和描述          —— 模型靠这个决定「要不要用」
//   2. 参数 JSON Schema    —— 模型靠这个决定「怎么填」，程序靠这个校验
//   3. 真正的函数          —— 只有程序能执行它（模型永远只能「请求」）
// risk 字段不是 OpenAI 协议的一部分，是我们自己加的：第 12 课按它决定要不要审批。

import * as shop from "./shop.js";
import { ToolError } from "./shop.js";
import { validate } from "./validate.js";
import { search } from "./retrieve.js";

export const TOOLBOX = {
  get_order: {
    risk: "low",
    description: "按订单号查询订单状态、商品、实付金额和预计送达时间。",
    parameters: {
      type: "object",
      properties: { order_id: { type: "string", description: "订单号，形如 SR-1024", pattern: "^SR-\\d{4}$" } },
      required: ["order_id"],
      additionalProperties: false,
    },
    run: (args) => shop.getOrder(args),
  },
  search_policy: {
    risk: "low",
    description: "用关键词查售后政策条款（保修、退货、上门、退款、补偿等）。返回条款原文，便于引用。",
    parameters: {
      type: "object",
      properties: { keyword: { type: "string", description: "两个字以上的关键词，如「保修」「退货」" } },
      required: ["keyword"],
      additionalProperties: false,
    },
    run: (args) => shop.searchPolicy(args),
  },
  search_knowledge: {
    risk: "low",
    description: "在政策知识库里做相关性检索，返回最相关的条款及分数。回答必须引用返回的条款编号。",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "用户问题原文" },
        top_k: { type: "integer", description: "返回条数，默认 3", minimum: 1, maximum: 6 },
        min_score: { type: "number", description: "相关度阈值，低于它的命中会被丢掉（默认 0）", minimum: 0 },
      },
      required: ["query"],
      additionalProperties: false,
    },
    // min_score 是「宁可没有依据，也不要错的依据」的开关，第 09 课专门讲它。
    run: ({ query, top_k = 3, min_score = 0 }) => ({
      query, min_score,
      hits: search(query, top_k).filter((h) => h.score >= min_score),
    }),
  },
  quote_refund: {
    risk: "low",
    description: "只计算退款金额和是否符合条件，不会真的退钱。",
    parameters: {
      type: "object",
      properties: { order_id: { type: "string", pattern: "^SR-\\d{4}$" } },
      required: ["order_id"],
      additionalProperties: false,
    },
    run: (args) => shop.quoteRefund(args),
  },
  issue_refund: {
    risk: "high",
    description: "真正提交退款，钱会退回用户。执行前必须先确认订单和政策。",
    parameters: {
      type: "object",
      properties: {
        order_id: { type: "string", pattern: "^SR-\\d{4}$" },
        amount: { type: "number", description: "退款金额，不得超过实付", minimum: 0.01 },
      },
      required: ["order_id", "amount"],
      additionalProperties: false,
    },
    run: (args) => shop.issueRefund(args),
  },
  book_visit: {
    risk: "medium",
    description: "预约上门维修，会占用师傅的时段。",
    parameters: {
      type: "object",
      properties: {
        order_id: { type: "string", pattern: "^SR-\\d{4}$" },
        date: { type: "string", description: "日期 YYYY-MM-DD", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        slot: { type: "string", enum: ["09:00-12:00", "14:00-18:00"] },
      },
      required: ["order_id", "date", "slot"],
      additionalProperties: false,
    },
    run: (args) => shop.bookVisit(args),
  },
  issue_coupon: {
    risk: "high",
    description: "发放补偿优惠券，单笔上限 50 元，同一订单每月一次。",
    parameters: {
      type: "object",
      properties: {
        order_id: { type: "string", pattern: "^SR-\\d{4}$" },
        amount: { type: "number", description: "券面额，单笔不超过 50", minimum: 1 },
        reason: { type: "string", description: "发券原因，会写进工单" },
      },
      required: ["order_id", "amount"],
      additionalProperties: false,
    },
    run: (args) => shop.issueCoupon(args),
  },
};

/** 转成请求体里的 tools 字段。只给模型它这次用得上的工具 —— 工具越多越容易选错。 */
export function schemas(names = Object.keys(TOOLBOX), registry = TOOLBOX) {
  return names.map((name) => {
    const tool = registry[name];
    if (!tool) throw new Error(`工具箱里没有 ${name}`);
    return { type: "function", function: { name, description: tool.description, parameters: tool.parameters } };
  });
}

/** 工具结果统一成一段字符串，再写回消息历史 —— 模型只能看见字符串。 */
export const asContent = (payload) => JSON.stringify(payload);

/**
 * 执行一个工具请求。永远不抛异常：失败也要变成「模型能读到的结果」。
 * @param {string} name 模型请求的工具名
 * @param {object} args 模型写的参数（已 JSON.parse）
 * @param {object} [options] { dryRun, timeoutMs, approve(name,args) => {allow, reason}, registry }
 */
export async function execute(name, args, options = {}) {
  const { dryRun = false, timeoutMs = 5000, approve, registry = TOOLBOX } = options;
  const started = process.hrtime.bigint();
  const ms = () => Number(process.hrtime.bigint() - started) / 1e6;
  const fail = (code, message, hint) => ({ ok: false, name, args, ms: ms(), content: asContent({ error: { code, message, hint } }) });

  const tool = registry[name];
  if (!tool) return fail("unknown_tool", `没有注册名为 ${name} 的工具`, `可用工具：${Object.keys(registry).join(", ")}`);

  const { ok, errors } = validate(tool.parameters, args);
  if (!ok) return fail("invalid_params", errors.join("；"), "请按参数说明修正后重试");

  if (approve) {
    const decision = await approve(name, args, tool);
    if (!decision?.allow) return fail("denied", `审批未通过：${decision?.reason ?? "未说明原因"}`, "可以向用户解释，或转人工处理");
  }
  if (dryRun && tool.risk !== "low") {
    return { ok: true, name, args, ms: ms(), dryRun: true, content: asContent({ dry_run: true, would_call: name, args }) };
  }

  try {
    const result = await withTimeout(Promise.resolve().then(() => tool.run(args)), timeoutMs);
    return { ok: true, name, args, ms: ms(), result, content: asContent(result) };
  } catch (error) {
    if (error instanceof ToolError) return fail(error.code, error.message, error.hint);
    return fail("tool_failed", error.message ?? String(error), "这是程序内部错误，不要重复重试同样的参数");
  }
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`工具执行超过 ${ms} ms，已放弃`)), ms)),
  ]);
}
