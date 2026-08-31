// 第 00 课 · MCP 到底是什么：把协议拆开看 🔌
// 这一课不用任何 SDK 的客户端。我们手写 JSON-RPC 报文，直接喂给 Server 的标准输入，
// 再读它标准输出里吐出来的东西 —— 看完这一课，MCP 对你就没有神秘感了。
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { banner, step, tip, outro, dim, cyan, green, yellow, bold } from "../../lib/pretty.js";

banner("🔌", "第 00 课 · MCP 到底是什么：把协议拆开看");

const here = path.dirname(fileURLToPath(import.meta.url));

// ─────────────────────────────────────────────
step(1, "一句话：MCP = JSON-RPC 2.0 + 一套约定好的方法名");

console.log(dim("   很多人以为 MCP 是什么高深的 AI 技术。不是。它就是："));
console.log("");
console.log(cyan("     ① 传输层：stdio（子进程的标准输入输出）或 HTTP"));
console.log(cyan("     ② 消息格式：JSON-RPC 2.0，一行一条 JSON"));
console.log(cyan("     ③ 一份方法名清单：initialize / tools/list / tools/call / resources/read / prompts/get ……"));
console.log("");
tip("就这三条。你现在就可以用 cat 和 echo 手动和一个 MCP Server 对话 —— 本课就是这么干的。");

// ─────────────────────────────────────────────
step(2, "启动一个 Server 子进程，直接往它嘴里塞 JSON");

const child = spawn(process.execPath, [path.join(here, "echo-server.js")], {
  stdio: ["pipe", "pipe", "inherit"], // stdin / stdout 我们接管，stderr 直接透传到终端
});

// stdio 传输的分帧规则简单到不能再简单：一条消息一行，\n 结尾。
let buffer = "";
const waiters = new Map();
child.stdout.on("data", (chunk) => {
  buffer += chunk.toString();
  const lines = buffer.split("\n");
  buffer = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    console.log(green("   ◀ Server 回："), dim(JSON.stringify(msg).slice(0, 150)));
    const w = waiters.get(msg.id);
    if (w) {
      waiters.delete(msg.id);
      w(msg);
    }
  }
});

function send(msg, expectReply = true) {
  console.log(yellow("   ▶ 我们发："), dim(JSON.stringify(msg)));
  child.stdin.write(JSON.stringify(msg) + "\n");
  if (!expectReply) return Promise.resolve(null);
  return new Promise((resolve) => waiters.set(msg.id, resolve));
}

// ─────────────────────────────────────────────
step(3, "第一条消息：initialize —— 双方交换名片和能力");

const init = await send({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {}, // 客户端支持什么（sampling / roots / elicitation……），这里啥也不支持
    clientInfo: { name: "手写客户端", version: "0.0.1" },
  },
});
console.log("");
console.log(bold(`   握手成功。对面是：${init.result.serverInfo.name} v${init.result.serverInfo.version}`));
console.log(dim(`   它声明自己有这些能力：${Object.keys(init.result.capabilities).join(", ")}`));
console.log(dim(`   双方敲定的协议版本：${init.result.protocolVersion}`));

// initialize 之后必须发一条通知（没有 id 的消息就是通知，不用回复）
await send({ jsonrpc: "2.0", method: "notifications/initialized" }, false);
console.log(dim("   （notifications/initialized 没有 id —— 没有 id 的消息就是「通知」，对方不回复）"));

// ─────────────────────────────────────────────
step(4, "第二条：tools/list —— 你都会点啥？");

const list = await send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
console.log("");
for (const t of list.result.tools) {
  console.log(bold(`   工具 ${t.name}`));
  console.log(dim(`     description: ${t.description}`));
  console.log(dim(`     inputSchema: ${JSON.stringify(t.inputSchema)}`));
}
console.log("");
tip("看清楚了吗？工具的名字、描述、参数 schema —— 这就是全部。它们会被客户端塞进模型的提示词里，模型据此决定调不调。");

// ─────────────────────────────────────────────
step(5, "第三条：tools/call —— 真的调一下");

const call = await send({
  jsonrpc: "2.0",
  id: 3,
  method: "tools/call",
  params: { name: "echo", arguments: { text: "石头你好" } },
});
console.log("");
console.log(bold(`   返回内容：${JSON.stringify(call.result.content)}`));
console.log(dim("   content 是个数组，因为一个工具可以同时返回文字、图片、甚至嵌入的资源。"));

// ─────────────────────────────────────────────
step(6, "错误长什么样 —— 两种，别搞混");

// ① 协议级错误：连方法名都不认识
const protoErr = await send({ jsonrpc: "2.0", id: 4, method: "完全不存在的/方法", params: {} });
console.log("");
console.log(bold("   ① 协议级错误 —— 回的是 error 字段，没有 result："));
console.log(dim(`      ${JSON.stringify(protoErr.error)}`));
console.log(dim("      -32601 是 JSON-RPC 标准错误码「方法不存在」。这类错误是客户端的锅，模型看不到。"));

// ② 工具级错误：方法认识，但工具执行出了问题
const toolErr = await send({
  jsonrpc: "2.0", id: 5, method: "tools/call",
  params: { name: "不存在的工具", arguments: {} },
});
console.log("");
console.log(bold("   ② 工具级错误 —— 回的是正常 result，但带 isError: true："));
console.log(dim(`      ${JSON.stringify(toolErr.result)}`));
console.log("");
console.log(yellow("   ⚠️ 这个区分是 MCP 设计里很讲究的一点："));
console.log(dim("      error 字段     → 协议坏了，客户端自己处理，**不给模型看**"));
console.log(dim("      isError: true  → 工具执行失败，作为工具返回值**给模型看**"));
console.log("");
console.log(dim("      为什么工具失败要给模型看？因为模型能自己纠正 —— 订单号打错了就换一个再查，"));
console.log(dim("      API 超时了就换个说法重试。这正是 Agent 循环该干的事（LangChain 篇第 16 课同款思路）。"));
console.log("");
console.log(dim("      注意上面 ② 的输出：连「工具压根不存在」这种情况，SDK 也包成了 isError 结果"));
console.log(dim("      而不是协议错误 —— 因为它宁可让模型看到「没这个工具」然后换一个，也不想让整个请求崩掉。"));

child.kill();

// ─────────────────────────────────────────────
step(7, "所以 MCP 解决了什么");

console.log(dim("   没有 MCP：M 个 AI 应用 × N 个数据源 = M×N 套定制对接"));
console.log(green("   有了 MCP：M + N。Server 写一次，所有 MCP 客户端通用。"));
console.log("");
console.log(dim("   现在支持 MCP 的客户端已经有：Claude Code / Claude 桌面版 / Cursor / Windsurf /"));
console.log(dim("   Zed / Cline / 各种 Agent 框架（本仓库 lessons/23 就用 LangChain 接了一个）……"));
console.log("");
console.log(bold("   你写一个 Server，上面这些全都能用 —— 这就是「AI 应用的 USB-C 接口」的含义。"));

outro(
  [
    "MCP = JSON-RPC 2.0 + stdio/HTTP + 一份约定好的方法名清单，没有魔法",
    "stdio 分帧规则：一条消息一行 JSON，\\n 结尾",
    "有 id 的是请求（要回复），没 id 的是通知（不回复）",
    "两种错误：error 字段（协议坏了，模型看不到）vs isError 结果（工具失败了，模型看得到并能自己纠正）",
  ],
  "01",
);
