// 第 04 课 · 20 行写出 Agent 循环
// 运行：npm run lesson -- scratch 04      （加 --stubborn 看「学不会停」的模型）
import { announce, backend, complete, toolCallsOf, messageOf, ledger, resetLedger } from "../../lib/model.js";
import { execute, schemas } from "../../lib/tools.js";
import { reset, snapshot } from "../../lib/shop.js";
import { fmt } from "../../lib/tokens.js";
import { banner, step, user, ai, toolCall, toolResult, table, tip, warn, outro, dim, code } from "../../lib/pretty.js";

banner("第 04 课 · Agent 循环", "模型判断 → 程序执行 → 结果写回 → 再判断，直到停");
announce();

const TOOLS = ["get_order", "search_policy", "quote_refund", "issue_refund"];

/**
 * 这就是 Agent 的全部。没有魔法，只有一个带停止条件的 while。
 * 每一轮：把完整历史发给模型 → 有 tool_calls 就执行并写回 → 没有就结束。
 */
async function agentLoop(messages, { maxSteps = 6, onEvent = () => {} } = {}) {
  const history = [...messages];
  for (let step = 1; ; step++) {
    if (step > maxSteps) return { stop: "max_steps", history, steps: step - 1 };
    const before = ledger.promptTokens;
    const response = await complete({ messages: history, tools: schemas(TOOLS), tool_choice: "auto", temperature: 0 });
    const assistant = messageOf(response);
    const calls = toolCallsOf(response);
    history.push(assistant);
    onEvent({ step, kind: "model", assistant, calls, promptTokens: ledger.promptTokens - before });
    if (!calls.length) return { stop: "answer", answer: assistant.content ?? "", history, steps: step };
    for (const call of calls) {
      const result = await execute(call.name, call.args);
      history.push({ role: "tool", tool_call_id: call.id, name: call.name, content: result.content });
      onEvent({ step, kind: "tool", call, result });
    }
  }
}

step(1, "跑一遍完整的售后请求");
reset();
resetLedger();
const task = "我的扫地机器人老是卡住，订单 1024，我想退款。";
user(task);

const rows = [];
const run = await agentLoop(
  [
    { role: "system", content: "你是石头电器售后助手小石。处理退款前要先查订单、再查政策。" },
    { role: "user", content: task },
  ],
  {
    maxSteps: 6,
    onEvent(event) {
      if (event.kind === "model") {
        if (event.calls.length) for (const c of event.calls) toolCall(c.name, c.args);
        else ai(String(event.assistant.content));
        rows.push([event.step, "模型判断", event.calls.length ? event.calls.map((c) => c.name).join(",") : "给出回答", fmt(event.promptTokens)]);
      } else {
        (event.result.ok ? toolResult : (t) => warn(t))(event.result.content.slice(0, 110), event.result.ms);
        rows.push(["", "程序执行", `${event.call.name} → ${event.result.ok ? "ok" : "失败"}`, "—"]);
      }
    },
  },
);
console.log("");
table(["轮次", "谁在动", "做了什么", "本轮输入 tokens"], rows);
tip(`停止原因：${run.stop}，共 ${run.steps} 轮模型请求，历史从 2 条长到 ${run.history.length} 条。`);
warn("注意输入 token 的增长：每一轮都要把全部历史重发一次，所以轮次越多越贵 —— 这是第 07 课要解决的问题。");

step(2, "这个循环现在很危险");
if (snapshot().refunds.length) {
  console.log(dim("   刚刚这一轮里，程序真的执行了退款：") + JSON.stringify(snapshot().refunds));
  warn("模型说退，程序就退了 2399 元，没有任何人确认。高风险工具必须加审批门 —— 第 12 课补上。");
} else {
  // 真实模型有时更谨慎，只报价或反问。但危险不在于它这次克不克制。
  console.log(dim("   这次模型比较谨慎，只报了价，没有真的退款。但 issue_refund 就摆在工具箱里 ——"));
  console.log(dim("   我们替它调一次，看执行器会不会拦住："));
  const forced = await execute("issue_refund", { order_id: "SR-1024", amount: 2399 });
  toolResult(forced.content, forced.ms);
  warn(`一次确认都没有，钱就退了：${JSON.stringify(snapshot().refunds)}。危险不是「模型会不会退」，是「它想退的时候没有东西拦得住」—— 第 12 课补上审批门。`);
}

step(3, "停止条件不是装饰：看上限真的生效");
reset();
const mock = backend().kind === "mock";
// ROCK_STUBBORN 是模拟模型的教学开关，对真实模型无效：
// 真实模型这边把 maxSteps 压到 1，同样能看见上限先于模型停下来。
if (mock) process.env.ROCK_STUBBORN = "1";
const stuck = await agentLoop(
  [
    { role: "system", content: "你是石头电器售后助手小石。" },
    { role: "user", content: mock ? "订单 SR-1024 到哪了？" : "订单 SR-1024 到哪了？顺便查一下退货政策，再给我算退款。" },
  ],
  { maxSteps: mock ? 3 : 1, onEvent: (e) => e.kind === "tool" && console.log(dim(`   第 ${e.step} 轮调用了 ${e.call.name}`)) },
);
delete process.env.ROCK_STUBBORN;
table(["项目", "值"], [
  ["本次用的模型", mock ? "模拟模型 + ROCK_STUBBORN：永远重复同一个工具" : `真实模型，maxSteps 压到 1`],
  ["停止原因", stuck.stop],
  ["实际轮数", stuck.steps],
  ["拿到答案了吗", stuck.answer ? "有" : "没有 —— 被上限截断，要自己兜底"],
  ["如果没有上限", "一直烧钱，直到你发现"],
]);
if (!mock) tip("想看「学不会停」的模型：ROCK_MOCK=1 npm run lesson -- scratch 04（ROCK_STUBBORN 只对内置模拟模型有效）。");
code(
  ["if (step > maxSteps) return { stop: 'max_steps' };", "// 也常见：总 token 上限、总耗时上限、同一工具重复次数上限"].join("\n"),
  "三行都不能省",
);

step(4, "整理成可复用的循环");
tip("本课的循环已经抽到 lib/loop.js（加了钩子，方便后面插流式、审批、追踪），后面的课都用它。");
console.log(dim(`   账本：${ledger.calls} 次模型请求 · 约 ${fmt(ledger.promptTokens)} 输入 tokens。`));

outro([
  "Agent = 模型 + 工具 + 带停止条件的循环；三者缺一不可。",
  "每一轮都重发全部历史，所以成本随轮次累加，不是线性那么温柔。",
  "maxSteps 必须有。没有上限的循环不是 Agent，是事故。",
], "05");
