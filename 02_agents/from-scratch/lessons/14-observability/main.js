// 第 14 课 · 可观测性：trace、落盘与回放
// 运行：npm run lesson -- scratch 14
import path from "node:path";
import { fileURLToPath } from "node:url";
import { announce, complete, ledger, resetLedger } from "../../lib/model.js";
import { runAgent } from "../../lib/loop.js";
import { createTrace, cassette } from "../../lib/trace.js";
import { reset } from "../../lib/shop.js";
import { fmt } from "../../lib/tokens.js";
import { banner, step, user, ai, table, tip, warn, outro, dim, code, fail } from "../../lib/pretty.js";

banner("第 14 课 · 可观测性", "出了问题，你要能回答：模型看到了什么、它决定做什么、工具返回了什么");
announce();

const DATA = path.join(fileURLToPath(new URL("./", import.meta.url)), "data");
const TASK = "订单 SR-1024 想退款，顺便问下退款几天到账。";
const TOOLS = ["get_order", "search_policy", "quote_refund", "issue_refund"];

step(1, "给循环接上事件总线");
reset();
resetLedger();
user(TASK);
const trace = createTrace({ file: path.join(DATA, "trace.jsonl") });
const tape = cassette(path.join(DATA, "cassette.json"));

const run = await runAgent({
  messages: [
    { role: "system", content: "你是石头电器售后助手小石。退款前先查订单和政策。" },
    { role: "user", content: TASK },
  ],
  toolNames: TOOLS,
  maxSteps: 8,
  client: tape.recording(complete), // 一边跑一边录像，第 3 步要用
  hooks: {
    onAssistant: (assistant, calls, step) =>
      trace.emit("model", { step, decided: calls.length ? calls.map((c) => c.name).join(",") : "answer", chars: (assistant.content ?? "").length }),
    onToolResult: (result) => trace.emit("tool", { name: result.name, ok: result.ok, ms: Number(result.ms.toFixed(1)), bytes: result.content.length }),
    onStop: (stop, why) => trace.emit("stop", { stop, why }),
  },
});
ai(run.answer);
table(
  ["at(ms)", "事件", "细节"],
  trace.events.map((e) => [e.at, e.kind, e.kind === "model" ? `第 ${e.step} 轮 → ${e.decided}` : e.kind === "tool" ? `${e.name} ${e.ok ? "ok" : "失败"} ${e.ms}ms ${e.bytes}B` : `${e.stop}：${e.why}`]),
);
console.log(dim(`   已落盘：${path.relative(process.cwd(), trace.save())}（JSONL，一行一个事件）`));

step(2, "一次运行要能一眼看出健康状况");
const s = trace.summary();
table(
  ["指标", "本次", "该警惕什么"],
  [
    ["模型轮数", s.steps, "轮数持续变多 = 提示词或工具描述有问题"],
    ["工具调用", s.toolCalls, "远多于轮数 = 可能在重复调用"],
    ["工具失败", s.toolFailures, "失败率上升 = 参数生成退化或下游故障"],
    ["总耗时", `${s.ms} ms`, "P95 比均值更重要"],
    ["输入 tokens", fmt(ledger.promptTokens), "按会话统计，才能发现「越聊越贵」"],
  ],
);
warn("日志里不要写 API Key、用户手机号、完整地址。trace 是会被导出、被转发、被截图的。");

step(3, "录像带回放：不花一分钱复现刚才那一次");
console.log(dim(`   盒带里存了 ${tape.size()} 条「请求 → 响应」，已保存到 ${path.relative(process.cwd(), tape.save())}`));
reset();
resetLedger();
const replayed = await runAgent({
  messages: [
    { role: "system", content: "你是石头电器售后助手小石。退款前先查订单和政策。" },
    { role: "user", content: TASK },
  ],
  toolNames: TOOLS,
  maxSteps: 8,
  client: tape.replaying(), // 不联网，不调用模型
});
table(
  ["对比项", "录制那次", "回放这次"],
  [
    ["最终回答", run.answer.slice(0, 22), replayed.answer.slice(0, 22)],
    ["轮数", run.steps, replayed.steps],
    ["模型请求数（账本）", "见第 1 步", ledger.calls],
    ["是否联网", "是", "否"],
  ],
);
tip("回放是排错和测试的基础：线上一条 trace 存成盒带，就能在本机一遍遍重放，直到找出问题。");

step(4, "输入变了，回放就会失效 —— 这是特性，不是 bug");
try {
  await runAgent({
    messages: [
      { role: "system", content: "你是石头电器售后助手小石。退款前先查订单和政策。" },
      { role: "user", content: TASK + "（多了一句话）" },
    ],
    toolNames: TOOLS,
    maxSteps: 4,
    client: tape.replaying(),
  });
} catch (error) {
  fail(error.message);
}
console.log(dim("   盒带按「消息 + 工具列表」的哈希索引。提示词改了一个字，key 就变了。"));
code(
  [
    "// 建议记录的字段（够用又不越界）：",
    "{ runId, step, kind: 'model'|'tool'|'stop',",
    "  model, promptTokens, completionTokens,",
    "  toolName, argsHash, ok, ms,",
    "  // 不记：API Key、手机号、完整地址、身份证号",
    "  // 需要时记脱敏后的摘要：order_id 可以记，用户姓名改成 user_7f3a",
    "}",
  ].join("\n"),
  "trace 事件的字段设计",
);

outro([
  "结构化事件（而不是 console.log）才能统计轮数、失败率和成本。",
  "录像带回放让问题可复现、测试不花钱，也是第 15 课评测的基础。",
  "trace 会外传：脱敏是设计要求，不是事后补救。",
], "15");
