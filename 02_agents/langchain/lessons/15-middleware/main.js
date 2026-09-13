// 第 15 课 · 中间件：给 Agent 装插件 🔌
// createAgent 不是一个黑盒。middleware 让你在「模型调用」和「工具执行」的前后插进自己的代码。
import { createAgent, createMiddleware, dynamicSystemPromptMiddleware } from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, toolCall, outro, dim, cyan, yellow, green } from "../../../../lib/pretty.js";

banner("🔌", "第 15 课 · 中间件：给 Agent 装插件");

// 一个查订单的工具，纯属演示，让 Agent 有活干
const queryOrder = tool(
  async ({ orderId }) => {
    if (orderId === "999") throw new Error("订单系统超时");
    return JSON.stringify({ orderId, status: "运输中", eta: "明天下午" });
  },
  {
    name: "query_order",
    description: "根据订单号查询物流状态",
    schema: z.object({ orderId: z.string().describe("订单号") }),
  },
);

// ─────────────────────────────────────────────
step(1, "自己写一个中间件：成本仪表盘 📟");

// createMiddleware 提供 6 个钩子，最常用的是这两个「包裹型」钩子：
//   wrapModelCall(request, handler) —— 包住每次模型调用
//   wrapToolCall(request, handler)  —— 包住每次工具执行
// 它们长得和 Express / Koa 的中间件一模一样：自己做点事 → 调 handler → 再做点事。
let calls = 0;
let totalIn = 0;
let totalOut = 0;

const costMeter = createMiddleware({
  name: "cost-meter",
  wrapModelCall: async (request, handler) => {
    const t0 = Date.now();
    const response = await handler(request); // ← 不调 handler，模型就永远不会被调用
    const u = response.usage_metadata ?? {};
    calls += 1;
    totalIn += u.input_tokens ?? 0;
    totalOut += u.output_tokens ?? 0;
    console.log(
      dim(`   📟 第 ${calls} 次模型调用：${Date.now() - t0}ms，` +
        `输入 ${u.input_tokens ?? "?"} tok / 输出 ${u.output_tokens ?? "?"} tok`),
    );
    return response;
  },
  wrapToolCall: async (request, handler) => {
    toolCall(request.toolCall.name, request.toolCall.args);
    return handler(request);
  },
});

tip("wrapModelCall 拿得到 response.usage_metadata —— 这就是给 Agent 装计费表的官方姿势。");

// ─────────────────────────────────────────────
step(2, "官方中间件：按用户身份动态换人设 🎭");

// 硬编码的 systemPrompt 是死的。dynamicSystemPromptMiddleware 让它变成一个函数，
// 每次调用模型前现算 —— 数据来自 runtime.context（invoke 时传入，不进消息历史）。
const persona = dynamicSystemPromptMiddleware((state, runtime) =>
  runtime.context.vip
    ? "你是 VIP 专属管家。称呼用户为「尊贵的会员」，语气恭敬，主动提出补偿方案。"
    : "你是普通客服。回答一句话说完，不要寒暄。",
);

const agent = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [queryOrder],
  contextSchema: z.object({ vip: z.boolean() }), // 声明 context 的形状，运行时才有类型和校验
  middleware: [costMeter, persona],
});

for (const vip of [false, true]) {
  console.log("");
  console.log(vip ? yellow("【VIP 用户】") : cyan("【普通用户】"));
  user("我的订单 A100 到哪了？");
  const r = await agent.invoke(
    { messages: [{ role: "user", content: "我的订单 A100 到哪了？" }] },
    { context: { vip } },
  );
  ai(r.messages.at(-1).content);
}

tip("同一个 Agent、同一个问题，人设由 context 现场决定 —— 多租户 / 分级服务就靠它。");

// ─────────────────────────────────────────────
step(3, "洋葱模型：多个中间件的执行顺序 🧅");

const trace = (name) =>
  createMiddleware({
    name,
    wrapModelCall: async (request, handler) => {
      console.log(green(`   ▶ 进入 ${name}`));
      const r = await handler(request);
      console.log(green(`   ◀ 离开 ${name}`));
      return r;
    },
  });

const onion = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [],
  middleware: [trace("外层-A"), trace("中层-B"), trace("内层-C")],
});
await onion.invoke({ messages: [{ role: "user", content: "说「好」一个字。" }] });

tip("数组越靠前 = 越外层。请求由外向内穿透，响应由内向外返回 —— 和 Express 一模一样。");

console.log("");
console.log(cyan(`💰 本课总计：${calls} 次模型调用，输入 ${totalIn} tok，输出 ${totalOut} tok`));

outro(
  [
    "middleware 是 createAgent 的官方扩展点，不用改框架源码",
    "wrapModelCall / wrapToolCall = 洋葱式包裹，数组越靠前越外层",
    "dynamicSystemPromptMiddleware + contextSchema = 按用户动态换人设",
    "response.usage_metadata 让你随时知道这次 Agent 花了多少 token",
  ],
  "16",
);
