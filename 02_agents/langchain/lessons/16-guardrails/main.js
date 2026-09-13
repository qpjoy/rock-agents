// 第 16 课 · 护栏与容错：不会半夜炸掉的 Agent 🛡️
// 生产环境的四道保险：脱敏、重试、降级、刹车。全部是官方中间件，一行一道。
import {
  createAgent,
  createMiddleware,
  piiMiddleware,
  toolRetryMiddleware,
  toolErrorMiddleware,
  modelFallbackMiddleware,
  modelCallLimitMiddleware,
} from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, toolCall, outro, dim, red, green, yellow, cyan } from "../../../../lib/pretty.js";

banner("🛡️", "第 16 课 · 护栏与容错：不会半夜炸掉的 Agent");

// 一个「偷窥中间件」：打印真正送到模型手上的那句话，用来验证脱敏是否生效
const spy = createMiddleware({
  name: "spy",
  wrapModelCall: async (request, handler) => {
    const last = request.messages.at(-1);
    if (last?.getType?.() === "human") {
      console.log(yellow(`   👁️  模型实际收到的是：「${last.content}」`));
    }
    return handler(request);
  },
});

// ─────────────────────────────────────────────
step(1, "第一道保险：PII 脱敏 —— 别把用户隐私原样发给模型 🕵️");

const desensitized = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [],
  systemPrompt: "你是客服，收到用户信息后简短确认「已收到，将尽快联系您」即可，不要复述任何号码。",
  middleware: [
    // 内置类型：email / credit_card / ip / mac_address / url
    piiMiddleware("email", { strategy: "redact" }),
    // 自定义类型：给个正则就行。这里匹配中国大陆手机号
    piiMiddleware("phone_cn", { detector: "1[3-9]\\d{9}", strategy: "mask" }),
    spy,
  ],
});

const secret = "我的邮箱是 shitou@example.com，手机 13812345678，请尽快联系我。";
user(secret);
const r1 = await desensitized.invoke({ messages: [{ role: "user", content: secret }] });
ai(r1.messages.at(-1).content);
tip("redact = 整段抹掉换成占位符；mask = 只留尾号（客服场景常用）；还有 block（直接抛错）和 hash（可关联但不可还原）。");

// ─────────────────────────────────────────────
step(2, "第二道保险：工具会抽风 —— 自动重试 + 把错误交回模型 🔁");

// 一个前两次必然失败的「抽风 API」，模拟真实世界的网络毛刺
let attempts = 0;
const flakyWeather = tool(
  async ({ city }) => {
    attempts += 1;
    console.log(dim(`   🌐 天气 API 第 ${attempts} 次尝试...`));
    if (attempts < 3) throw new Error("ETIMEDOUT: 上游网关超时");
    return `${city} 今天晴，26℃`;
  },
  { name: "get_weather", description: "查询城市天气", schema: z.object({ city: z.string() }) },
);

// 一个永远修不好的工具：重试也没用，只能优雅认输
const brokenStock = tool(
  async () => {
    throw new Error("StockAPIError: 数据源已下线");
  },
  { name: "get_stock", description: "查询股票行情", schema: z.object({ code: z.string() }) },
);

const resilient = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [flakyWeather, brokenStock],
  systemPrompt: "你是生活助手。工具失败时不要瞎编数据，如实告诉用户这项服务暂时不可用。",
  middleware: [
    // 注意顺序：toolError 在外，toolRetry 在内 —— 先重试，重试光了才交给 onError
    toolErrorMiddleware({
      tools: ["get_stock"],
      onError: (error, request) => {
        console.log(red(`   ❌ ${request.toolCall.name} 彻底失败，把错误信息交回给模型自己处理`));
        return `工具 ${request.toolCall.name} 暂时不可用（数据源维护中）。请告知用户，不要编造数据。`;
      },
    }),
    toolRetryMiddleware({ tools: ["get_weather"], maxRetries: 3, initialDelayMs: 200 }),
    createMiddleware({
      name: "tool-log",
      wrapToolCall: async (request, handler) => {
        toolCall(request.toolCall.name, request.toolCall.args);
        return handler(request);
      },
    }),
  ],
});

user("帮我查一下杭州天气，顺便看看 600519 的股价。");
const r2 = await resilient.invoke({
  messages: [{ role: "user", content: "帮我查一下杭州天气，顺便看看 600519 的股价。" }],
});
ai(r2.messages.at(-1).content);
tip("抽风工具重试到成功；坏掉的工具把错误「翻译」成人话交回模型 —— Agent 没有崩，只是诚实地说了句抱歉。");

// ─────────────────────────────────────────────
step(3, "第三道保险：主模型挂了 —— 自动降级到备用模型 🪂");

// 故意配一个不存在的模型名当主模型（maxRetries: 0 让它立刻失败，别在这儿干等）
const brokenModel = getModel({ model: "gpt-does-not-exist-9000", maxRetries: 0 });

const failover = createAgent({
  model: brokenModel,
  tools: [],
  middleware: [modelFallbackMiddleware(getModel({ temperature: 0 }))], // 备用模型可以配多个，按顺序试
});

user("用一句话解释什么是 Agent。");
const r3 = await failover.invoke({ messages: [{ role: "user", content: "用一句话解释什么是 Agent。" }] });
console.log(dim("   （主模型 gpt-does-not-exist-9000 调用失败，已自动切到备用模型）"));
ai(r3.messages.at(-1).content);
tip("生产上典型配法：主用便宜快的小模型，备用大模型；或者主用 A 家、备用 B 家，防单点故障。");

// ─────────────────────────────────────────────
step(4, "第四道保险：成本刹车 —— 别让 Agent 无限循环烧钱 💸");

// 一个「寻宝」工具：每次只给下一条线索，逼着 Agent 一圈一圈地转
const CLUES = ["线索1：去老槐树下", "线索2：数三块石头", "线索3：往东走十步", "宝藏就在你脚下！"];
const nextClue = tool(async ({ step: s }) => CLUES[s] ?? "没有更多线索了", {
  name: "next_clue",
  description: "获取第 step 条藏宝线索（从 0 开始）。必须一条一条按顺序取，直到找到宝藏。",
  schema: z.object({ step: z.number() }),
});

// 默认 exitBehavior: "end" —— 到点就优雅收工，把「我被限流了」作为回答返回
const braked = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [nextClue],
  systemPrompt: "你是寻宝猎人。必须一条一条调用 next_clue，直到拿到宝藏为止。",
  middleware: [modelCallLimitMiddleware({ runLimit: 3 })], // 一次运行最多调 3 次模型
});

user("帮我按线索找到宝藏。");
const r4 = await braked.invoke({ messages: [{ role: "user", content: "帮我按线索找到宝藏。" }] });
console.log(yellow(`   🛑 刹车生效（exitBehavior 默认 "end"，优雅收工）：`));
console.log(yellow(`      ${r4.messages.at(-1).content}`));
tip('找齐 4 条线索要 5 次模型调用，runLimit=3 在第 3 次就把它停了 —— 宝藏没找到，但你的信用卡还在。');

// 想让它「炸得响一点」就换成 "error"，抛异常由你的上层代码兜底
const strict = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [nextClue],
  systemPrompt: "你是寻宝猎人。必须一条一条调用 next_clue，直到拿到宝藏为止。",
  middleware: [modelCallLimitMiddleware({ runLimit: 3, exitBehavior: "error" })],
});
try {
  await strict.invoke({ messages: [{ role: "user", content: "帮我按线索找到宝藏。" }] });
} catch (e) {
  console.log(red(`   🚨 exitBehavior: "error" → 抛异常：${e.constructor.name}`));
  console.log(red(`      ${String(e.message).slice(0, 90)}`));
}
tip('"end" 适合面向用户的产品（起码有个回复）；"error" 适合后台任务（宁可失败也别交半成品）。');
console.log(dim("   还有 toolCallLimitMiddleware（限工具调用次数）、threadLimit（限整个会话累计次数）。"));

outro(
  [
    "piiMiddleware：内置 5 种 PII + 自定义正则，四种策略 redact/mask/block/hash",
    "toolRetryMiddleware：指数退避自动重试，专治网络毛刺",
    "toolErrorMiddleware：把异常翻译成模型看得懂的话，Agent 不崩只道歉",
    "modelFallbackMiddleware：主模型挂了自动换备胎，防单点故障",
    "modelCallLimitMiddleware：循环次数硬上限，防止烧钱",
  ],
  "17",
);
