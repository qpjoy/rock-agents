// 第 05 课 · 流式：手写一个 SSE 解析器
// 运行：npm run lesson -- scratch 05
import { announce, rawStream, complete } from "../../lib/model.js";
import { collect } from "../../lib/sse.js";
import { schemas } from "../../lib/tools.js";
import { banner, step, user, table, tip, warn, outro, dim, code, magenta, timer } from "../../lib/pretty.js";

banner("第 05 课 · 流式输出", "SSE 只有两行规则，坑都在缓冲和分片里");
announce();

const messages = [
  { role: "system", content: "你是石头电器售后助手小石。" },
  { role: "user", content: "介绍一下你能帮我处理哪些售后问题。" },
];

// ── 第 1 步：先看原始报文 ─────────────────────────────────────────────
step(1, "服务端发过来的到底是什么");
const peek = [];
for await (const chunk of rawStream({ messages, temperature: 0 })) {
  peek.push(chunk);
  if (peek.length >= 4) break;
}
code(peek.join("").trimEnd(), "原始 SSE 片段（前 4 块）");
tip("规则只有两条：每帧以 data: 开头、以空行结束；最后一帧是 data: [DONE]。");

// ── 第 2 步：手写解析器 ───────────────────────────────────────────────
step(2, "自己写 20 行解析器，顺手做出打字机效果");
user(messages[1].content);
process.stdout.write(magenta("AI   ▸ "));
const t = timer();
let firstByte = null;
let frames = 0;
let text = "";
let buffer = "";
for await (const chunk of rawStream({ messages, temperature: 0 })) {
  buffer += chunk; // ① 必须缓冲：一个网络包可能把一帧切成两半
  let cut;
  while ((cut = buffer.indexOf("\n\n")) >= 0) {
    const line = buffer.slice(0, cut).trim();
    buffer = buffer.slice(cut + 2);
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (payload === "[DONE]") continue; // ② 结束标记不是 JSON，直接 parse 会抛错
    frames++;
    const delta = JSON.parse(payload).choices?.[0]?.delta ?? {};
    if (delta.content) {
      firstByte ??= t();
      text += delta.content;
      process.stdout.write(delta.content);
    }
  }
}
const total = t();
console.log("");
table(
  ["指标", "值", "说明"],
  [
    ["收到帧数", frames, "一次回答被切成这么多片"],
    ["首字延迟", `${(firstByte ?? 0).toFixed(0)} ms`, "用户感知到的「开始说话」时间"],
    ["全部完成", `${total.toFixed(0)} ms`, "非流式请求下，用户要等的就是这个"],
    ["正文长度", `${text.length} 字`, "拼起来和非流式结果一致"],
  ],
);
warn("流式不会让模型更快，只是让等待变得可见。它改变的是体验，不是吞吐。");

// ── 第 3 步：分片会在任何位置断开 ─────────────────────────────────────
step(3, "最常见的 bug：没缓冲，半帧就 JSON.parse");
const sample = 'data: {"choices":[{"delta":{"content":"没问"}}]}\n\ndata: {"choices":[{"delt';
code(sample.replaceAll("\n", "\\n"), "一个真实网络包可能长这样（第二帧被截断）");
let naive = 0;
let naiveErr = 0;
for (const line of sample.split("\n\n")) {
  if (!line.startsWith("data:")) continue;
  try { JSON.parse(line.slice(5)); naive++; } catch { naiveErr++; }
}
table(["做法", "成功", "抛错"], [["逐块直接 parse（错）", naive, naiveErr], ["先缓冲再按空行切（对）", 1, 0]]);
tip("本课的解析器已经抽到 lib/sse.js，后面的课直接用 collect()。");

// ── 第 4 步：工具调用也是流式拼出来的 ─────────────────────────────────
step(4, "流式下的工具调用：参数一个字一个字到");
const toolMessages = [
  { role: "system", content: "你是石头电器售后助手小石，需要事实就调用工具。" },
  { role: "user", content: "订单 SR-1024 到哪了？" },
];
// 只发一次请求：一边看分片，一边交给 lib/sse.js 的聚合器。
const pieces = [];
async function* watch(source) {
  for await (const chunk of source) {
    const fragment = chunk.match(/"arguments":"((?:[^"\\]|\\.)*)"/)?.[1];
    if (fragment) pieces.push(fragment);
    yield chunk;
  }
}
const { message, finish } = await collect(
  watch(rawStream({ messages: toolMessages, tools: schemas(["get_order"]), tool_choice: "auto", temperature: 0 })),
);
console.log(dim("   arguments 分片：") + pieces.filter(Boolean).map((p) => JSON.stringify(p)).join(" + "));
console.log(dim("   拼完才是合法 JSON：") + message.tool_calls?.[0]?.function.arguments);
table(["观察点", "值"], [["finish_reason", String(finish)], ["工具数", String(message.tool_calls?.length ?? 0)], ["content", String(message.content)]]);
warn("别在参数拼完之前解析：中途 JSON.parse 必然失败。按 index 累加字符串，收到 finish_reason 再解析。");

step(5, "流式拿不到 usage，怎么算钱");
const nonStream = await complete({ messages, temperature: 0 });
table(
  ["方式", "usage 是否返回", "怎么办"],
  [
    ["非流式", nonStream.usage ? "返回" : "未返回", "直接读 usage"],
    ["流式", "多数服务默认不返回", "请求里加 stream_options:{include_usage:true}，或本地估算"],
  ],
);
tip("本系列的 lib/model.js 在流式下用 lib/tokens.js 估算，并在课程里标明是估算值。");

outro([
  "SSE 解析三件事：缓冲到空行、跳过 [DONE]、按 index 累加工具参数。",
  "流式改善的是「等待可见」，不是速度；首字延迟才是它的 KPI。",
  "流式默认没有 usage，成本统计要单独处理。",
], "06");
