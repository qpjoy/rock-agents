// 第 03 课 · 工具执行器：校验、超时，以及把错误交回去
// 运行：npm run lesson -- scratch 03
import { announce, complete, toolCallsOf, messageOf } from "../../lib/model.js";
import { validate } from "../../lib/validate.js";
import * as shop from "../../lib/shop.js";
import { banner, step, user, ai, toolCall, toolResult, table, tip, warn, fail, code, outro, dim } from "../../lib/pretty.js";

banner("第 03 课 · 工具执行器", "模型写的参数是外部输入，必须当成不可信数据");
announce();

// ── 我们自己的注册表：名字 → {schema, 实现} ──────────────────────────
const REGISTRY = {
  get_order: {
    schema: {
      type: "object",
      properties: { order_id: { type: "string", description: "订单号，形如 SR-1024", pattern: "^SR-\\d{4}$" } },
      required: ["order_id"], additionalProperties: false,
    },
    run: (args) => shop.getOrder(args),
  },
  slow_report: {
    schema: { type: "object", properties: { order_id: { type: "string" } }, required: ["order_id"], additionalProperties: false },
    run: async () => { await new Promise((r) => setTimeout(r, 400)); return { report: "生成完成" }; },
  },
};

const audit = [];

/** 执行器：永远不抛异常，永远返回一段「模型能读懂的字符串」。 */
async function runTool(name, args, { timeoutMs = 150 } = {}) {
  const t0 = Date.now();
  const done = (ok, payload) => {
    const row = { name, args: JSON.stringify(args), ok, ms: Date.now() - t0, content: JSON.stringify(payload) };
    audit.push(row);
    return row;
  };
  const tool = REGISTRY[name];
  // 1) 工具名必须在注册表里 —— 模型可以写任何字符串，这里是第一道闸
  if (!tool) return done(false, { error: { code: "unknown_tool", message: `未注册的工具 ${name}`, hint: `可用：${Object.keys(REGISTRY).join(", ")}` } });
  // 2) 参数必须过 Schema —— 第二道闸
  const check = validate(tool.schema, args);
  if (!check.ok) return done(false, { error: { code: "invalid_params", message: check.errors.join("；"), hint: "请按参数说明修正后重试" } });
  // 3) 执行必须有超时 —— 第三道闸
  try {
    const result = await Promise.race([
      Promise.resolve().then(() => tool.run(args)),
      new Promise((_, reject) => setTimeout(() => reject(new Error(`工具执行超过 ${timeoutMs} ms`)), timeoutMs)),
    ]);
    return done(true, result);
  } catch (error) {
    const payload = error instanceof shop.ToolError
      ? { error: { code: error.code, message: error.message, hint: error.hint } }
      : { error: { code: "tool_failed", message: error.message } };
    return done(false, payload);
  }
}

step(1, "四种结局：成功、参数不合法、工具不存在、超时");
for (const [label, name, args] of [
  ["正常", "get_order", { order_id: "SR-1024" }],
  ["参数不合法", "get_order", { order_id: "1024" }],
  ["业务规则不满足", "get_order", { order_id: "SR-9999" }],
  ["工具不存在", "delete_database", { all: true }],
  ["执行超时", "slow_report", { order_id: "SR-1024" }],
]) {
  const r = await runTool(name, args);
  console.log("");
  toolCall(name, args);
  (r.ok ? toolResult : (t) => fail(t))(r.content.slice(0, 150), r.ms);
  console.log(dim(`   场景：${label} → ${r.ok ? "ok" : "失败但没崩"}`));
}
warn("五种情况里有四种是失败，而程序一次都没有崩 —— 这就是执行器的职责。");

step(2, "把错误交回模型，它会自己改参数");
const messages = [
  { role: "system", content: "你是石头电器售后助手小石。工具报错时要读懂错误并修正参数后重试。" },
  { role: "user", content: "帮我查下订单 1024 的状态" },
];
user(messages[1].content);

// 不要假设「模型一定会先填错」：真实模型经常直接把「1024」补成「SR-1024」。
// 所以这里写成循环：有工具请求就执行、回传，没有就是答案。
let reply = await complete({ messages, tools: toolSchemas(), tool_choice: "auto", temperature: 0 });
let firstCall = null, firstAssistant = null, failedArgs = null, selfCorrected = false;
for (let round = 0; round < 4 && toolCallsOf(reply).length; round++) {
  firstAssistant ??= messageOf(reply);
  messages.push(messageOf(reply));
  for (const call of toolCallsOf(reply)) {
    firstCall ??= call;
    toolCall(call.name, call.args, call.id);
    const r = await runTool(call.name, call.args);
    if (r.ok) {
      toolResult(r.content, r.ms);
      if (failedArgs) selfCorrected = true;
    } else {
      fail(r.content);
      failedArgs ??= JSON.stringify(call.args);
    }
    messages.push({ role: "tool", tool_call_id: call.id, name: call.name, content: r.content });
  }
  reply = await complete({ messages, tools: toolSchemas(), tool_choice: "auto", temperature: 0 });
}
ai(String(messageOf(reply).content));

if (selfCorrected) {
  tip(`它第一次填的是 ${failedArgs}，读完错误自己改对了。错误信息是写给模型看的：写清「哪里错了 + 正确形式是什么」，它才有机会纠正。`);
} else if (failedArgs) {
  tip(`它填的 ${failedArgs} 没过校验，而且没有改对就放弃了。这说明错误文案要给出修正方向，否则模型只会原地重试或敷衍。`);
} else if (firstAssistant?.tool_calls?.length) {
  // 这次没有触发纠错，就改造一条「模型填错了」的历史，让纠错机制仍然看得见。
  // 注意不要凭空手写这条 assistant 消息：有的服务（实测 DeepSeek 思考模型）要求把它
  // 自己返回的 reasoning_content 原样带回来，否则直接 400。改一个字段最安全。
  console.log(dim("   这次它第一次就把订单号补全了，没有产生错误。下面把它那条消息改一个字，看它怎么纠正："));
  const badArgs = { order_id: "1024" };
  const badMessage = structuredClone(firstAssistant);
  badMessage.tool_calls[0].function.arguments = JSON.stringify(badArgs);
  const badId = badMessage.tool_calls[0].id;
  const scripted = [messages[0], messages[1], badMessage];
  toolCall("get_order", badArgs, badId);
  const r = await runTool("get_order", badArgs);
  fail(r.content);
  scripted.push({ role: "tool", tool_call_id: badId, name: "get_order", content: r.content });
  const retry = await complete({ messages: scripted, tools: toolSchemas(), tool_choice: "auto", temperature: 0 });
  const fixed = toolCallsOf(retry)[0];
  if (fixed) {
    toolCall(fixed.name, fixed.args, fixed.id);
    tip("它照着错误里的格式说明改对了参数。错误文案写清「哪里错了 + 正确形式是什么」，模型才有机会自己纠正。");
  } else {
    ai(String(messageOf(retry).content));
    tip("它没有重试，而是回头问用户。模型会不会自己纠错并不保证，所以重试次数和兜底都得你来定（第 13 课）。");
  }
} else {
  warn("这次模型一次工具都没请求，直接回答了。工具描述和 system 约束决定它愿不愿意动手（第 02 课）。");
}

code(
  JSON.stringify({ role: "tool", tool_call_id: firstCall?.id ?? "call_x", name: firstCall?.name ?? "get_order", content: "{\"order_id\":\"SR-1024\",…}" }, null, 2),
  "工具结果就是一条普通消息（role 固定为 tool）",
);

step(3, "执行审计：每一次调用都要留痕");
table(["#", "工具", "参数", "结果", "耗时 ms"], audit.map((r, i) => [i + 1, r.name, r.args.slice(0, 28), r.ok ? "ok" : "失败", r.ms]));
tip("第 14 课会把这张表升级成完整 trace，用来回放和排错。");

function toolSchemas() {
  return Object.entries(REGISTRY).map(([name, t]) => ({
    type: "function",
    function: { name, description: name === "get_order" ? "按订单号查询订单状态。" : "生成订单报告（很慢）。", parameters: t.schema },
  }));
}

outro([
  "执行器的三道闸：工具名在不在注册表、参数过不过 Schema、执行有没有超时。",
  "工具失败不要抛给用户，要变成 role:tool 的消息交回模型，让它自己纠正。",
  "错误文案要给出修正方向；只说「失败了」模型只会原地重试。",
], "04");
