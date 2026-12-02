// 第 00 课 · 一次裸请求：模型到底返回了什么
// 运行：npm run lesson -- scratch 00     （加 --raw 打印完整响应 JSON）
import { announce, complete, backend, ledger, usageLine } from "../../lib/model.js";
import { estimateRequest } from "../../lib/tokens.js";
import { banner, step, user, ai, code, table, tip, outro, dim } from "../../lib/pretty.js";

banner("第 00 课 · 一次裸请求", "没有 SDK，没有框架，只有 fetch + 一个 JSON");
announce();

// ── 第 1 步：请求体长什么样 ───────────────────────────────────────────
step(1, "请求体：三个角色 + 一个数组");
const messages = [
  { role: "system", content: "你是石头电器的售后助手小石，只回答售后相关问题，语气简洁。" },
  { role: "user", content: "你能做什么？" },
];
code(JSON.stringify({ model: backend().model, messages, temperature: 0 }, null, 2), "POST {BASE_URL}/chat/completions");
tip(`整个请求里没有任何“记忆”：模型只看见这个数组。估算输入约 ${estimateRequest({ messages })} tokens。`);

// ── 第 2 步：真的发出去 ──────────────────────────────────────────────
step(2, "发出去，看响应");
user(messages[1].content);
const response = await complete({ messages, temperature: 0 });
const message = response.choices[0].message;
ai(message.content);

table(
  ["字段", "这次的值", "它表示什么"],
  [
    ["model", response.model, "服务端真正用的模型"],
    ["choices[0].message.role", message.role, "这条消息的角色，固定是 assistant"],
    ["choices[0].finish_reason", response.choices[0].finish_reason, "stop = 说完了；tool_calls = 想调用工具"],
    ["usage.prompt_tokens", response.usage?.prompt_tokens ?? "（未返回）", "输入计费量"],
    ["usage.completion_tokens", response.usage?.completion_tokens ?? "（未返回）", "输出计费量"],
  ],
);
if (process.argv.includes("--raw")) code(JSON.stringify(response, null, 2), "完整响应");

// ── 第 3 步：同一个请求发两次，模型不会记得第一次 ─────────────────────
step(3, "无状态：第二次请求必须自己把历史带上");
user("刚才我问的是什么？");
const forgot = await complete({ messages: [messages[0], { role: "user", content: "刚才我问的是什么？" }], temperature: 0 });
ai(forgot.choices[0].message.content);
console.log(dim("   ↑ 没带历史，所以它无从得知。"));

const withHistory = await complete({ messages: [...messages, message, { role: "user", content: "刚才我问的是什么？" }], temperature: 0 });
ai(withHistory.choices[0].message.content);
console.log(dim("   ↑ 把上一轮的问答原样塞回数组，它才“记得”。所谓多轮对话，就是你在重发历史。"));

console.log("");
console.log(dim(`本次累计：${usageLine()}（失败 ${ledger.errors} 次）`));
outro([
  "模型接口就是一次 HTTP POST：请求体里是消息数组，响应里是 choices + usage。",
  "模型是无状态的：历史由你的程序保存并重发，它不会自己记住任何事。",
  "finish_reason 是后面所有课的分叉点：stop 结束，tool_calls 说明它想动手。",
], "01");
