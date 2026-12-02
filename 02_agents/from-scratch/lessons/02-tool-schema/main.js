// 第 02 课 · 工具说明书：模型只会「说要调用」
// 运行：npm run lesson -- scratch 02
import { announce, complete, toolCallsOf, messageOf } from "../../lib/model.js";
import { estimateRequest } from "../../lib/tokens.js";
import { schemas } from "../../lib/tools.js";
import { snapshot } from "../../lib/shop.js";
import { banner, step, user, ai, toolCall, code, table, tip, warn, outro, dim } from "../../lib/pretty.js";

banner("第 02 课 · 工具说明书", "tools 字段怎么写，模型怎么回应，谁来执行");
announce();

// ── 第 1 步：手写一份工具说明书 ───────────────────────────────────────
step(1, "一个工具 = 名字 + 描述 + 参数 Schema");
const getOrderTool = {
  type: "function",
  function: {
    name: "get_order",
    description: "按订单号查询订单状态、商品、实付金额和预计送达时间。",
    parameters: {
      type: "object",
      properties: { order_id: { type: "string", description: "订单号，形如 SR-1024", pattern: "^SR-\\d{4}$" } },
      required: ["order_id"],
      additionalProperties: false,
    },
  },
};
code(JSON.stringify(getOrderTool, null, 2), "请求体里的 tools[0]");
tip("描述是写给模型看的，不是写给同事看的：它决定模型要不要用、什么时候用。");

// ── 第 2 步：带上工具问一句话 ─────────────────────────────────────────
step(2, "模型的回应：content 是 null，tool_calls 才是正文");
const messages = [
  { role: "system", content: "你是石头电器售后助手小石。需要订单信息时必须调用工具，不要猜。" },
  { role: "user", content: "订单 SR-1024 到哪了？" },
];
user(messages[1].content);
const response = await complete({ messages, tools: [getOrderTool], tool_choice: "auto", temperature: 0 });
const assistant = messageOf(response);
const calls = toolCallsOf(response);
code(JSON.stringify(assistant, null, 2), "choices[0].message");
for (const call of calls) toolCall(call.name, call.args, call.id);
table(
  ["观察点", "值", "含义"],
  [
    ["finish_reason", response.choices[0].finish_reason, "tool_calls = 模型想调用工具，这一轮还没结束"],
    ["message.content", String(assistant.content), "请求工具时通常是 null，别拿它当回答"],
    ["tool_calls[0].function.arguments", calls[0]?.rawArgs ?? "—", "注意：是字符串，必须自己 JSON.parse"],
    ["订单表是否发生变化", JSON.stringify(snapshot()), "全空 —— 因为没有任何函数被执行"],
  ],
);
warn("模型没有执行任何东西。它只是返回了一段「我想调用 get_order，参数是这些」的 JSON。");

// ── 第 3 步：不执行会怎样 ─────────────────────────────────────────────
step(3, "如果你不执行，对话就卡在这里");
const follow = [...messages, assistant, { role: "user", content: "我再问一次，订单 SR-1024 到哪了？" }];
try {
  const stalled = await complete({ messages: follow, tools: [getOrderTool], tool_choice: "auto", temperature: 0 });
  const stalledCalls = toolCallsOf(stalled);
  ai(stalledCalls.length ? `又一次请求工具：${stalledCalls[0].name}(${JSON.stringify(stalledCalls[0].args)})` : String(messageOf(stalled).content));
  console.log(dim("   历史里没有工具结果，模型就拿不到事实：要么继续请求，要么开始敷衍。下一课我们真的执行它。"));
} catch (error) {
  // 真实接口比模拟模型严格得多：tool_calls 悬着不给结果，连请求都不收
  if (error.status !== 400) throw error;
  warn(`接口直接拒收（HTTP 400）：${error.providerMessage}`);
  console.log(dim("   这是比「模型敷衍」更硬的规则：每一个 tool_call_id 都必须有一条 role:\"tool\" 的消息回应它。"));
  console.log(dim("   内置模拟模型宽松，会让模型再请求一次；真实接口直接报错。两种都要能处理。下一课我们真的执行它。"));
}

// ── 第 4 步：不给工具，它会怎么答 ─────────────────────────────────────
step(4, "对照组：同一个问题，不给工具");
const noTool = await complete({ messages, temperature: 0 });
ai(String(messageOf(noTool).content));
warn("能不能忍住不编，取决于模型和 system 提示，不能靠运气。禁止编造要靠两件事：system 里写死「不要猜」+ 把事实来源做成工具。");

// ── 第 5 步：工具描述也要花钱 ─────────────────────────────────────────
step(5, "工具不是免费的：每多一个，输入 token 就多一截");
table(
  ["做法", "工具数", "输入 tokens（估算）"],
  [
    ["不给工具", 0, estimateRequest({ messages })],
    ["只给 get_order", 1, estimateRequest({ messages, tools: [getOrderTool] })],
    ["给整个工具箱", schemas().length, estimateRequest({ messages, tools: schemas() })],
  ],
);
tip("工具越多，输入越贵、选错概率越高。按场景只给必要的工具，是性价比最高的优化之一。");

outro([
  "工具 = 给模型的说明书 + 你自己的函数；模型永远只能请求，不能执行。",
  "tool_calls[].function.arguments 是字符串，解析失败要当成模型的错误来处理。",
  "工具描述会计入输入 token：按场景裁剪工具列表，比换模型便宜得多。",
], "03");
