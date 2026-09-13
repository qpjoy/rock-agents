// 第 04 课 · 手写 Client：把握手的每一步拆开看 🤝
// 前三课你一直在写 Server。这一课换个身份：Claude Code / Cursor 这些客户端，
// 在你看不见的地方到底替你做了什么。
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, bold } from "../../lib/pretty.js";

banner("🤝", "第 04 课 · 手写 Client：把握手的每一步拆开看");

const here = path.dirname(fileURLToPath(import.meta.url));

// ─────────────────────────────────────────────
step(1, "客户端的三层结构");

console.log(dim("   ┌─────────────────────────────────────────────────────┐"));
console.log(dim("   │ 你的应用（决定何时调工具、怎么把结果给模型）        │"));
console.log(dim("   ├─────────────────────────────────────────────────────┤"));
console.log(cyan("   │ Client   —— 会话：握手、能力协商、请求/响应配对      │"));
console.log(dim("   ├─────────────────────────────────────────────────────┤"));
console.log(cyan("   │ Transport —— 管道：stdio 子进程 / HTTP              │"));
console.log(dim("   └─────────────────────────────────────────────────────┘"));
console.log("");
console.log(dim("   第 00 课我们手搓的那个「客户端」，其实就是把这两层压成了 30 行。"));

// ─────────────────────────────────────────────
step(2, "握手：显式声明你这个客户端有什么能力");

// 客户端也有能力！这决定了 Server 能反过来向你请求什么。
const client = new Client(
  { name: "rock-mcp-lesson04", version: "1.0.0" },
  {
    capabilities: {
      // roots：告诉 Server「你能访问哪些目录」（文件类 Server 会用）
      roots: { listChanged: true },
      // sampling：允许 Server 反过来请求你调模型（第 07 课细讲）
      sampling: {},
    },
  },
);

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(here, "server-a.js")],
  stderr: "inherit",
});
await client.connect(transport); // connect() 里面就做了 initialize + notifications/initialized

console.log(green(`   ✅ 握手完成`));
console.log(dim(`   对面是：${JSON.stringify(client.getServerVersion())}`));
console.log(dim(`   它声明的能力：${JSON.stringify(client.getServerCapabilities())}`));
console.log("");
tip("能力协商是双向的。声明了 sampling，Server 才敢向你请求「帮我调一次模型」；没声明就不会来烦你。");

// ─────────────────────────────────────────────
step(3, "能力协商不是走过场");

console.log(dim("   Server 声明了 prompts 能力，你才该去调 prompts/list；没声明就别调。"));
const caps = client.getServerCapabilities();
for (const cap of ["tools", "resources", "prompts", "logging"]) {
  console.log(caps[cap] ? green(`      ✅ ${cap}`) : dim(`      ✗  ${cap}（没有，别调）`));
}
console.log("");
console.log(dim("   写通用客户端时，这一步决定了你的 UI 要不要显示「资源」「命令」这些入口。"));

// ─────────────────────────────────────────────
step(4, "像 Claude Code 那样：同时连多个 Server，聚合工具");

const clients = new Map();
for (const [key, file] of [["weather", "server-a.js"], ["dict", "server-b.js"]]) {
  const c = new Client({ name: "aggregator", version: "1.0.0" });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, file)], stderr: "inherit" }));
  clients.set(key, c);
}

// ⚠️ 两个 Server 都有一个叫 search 的工具 —— 直接合并会撞车。
// 所有真实客户端的解法都一样：加前缀。Claude Code 用的是 mcp__<server>__<tool>。
const registry = new Map();
for (const [key, c] of clients) {
  for (const t of (await c.listTools()).tools) {
    registry.set(`mcp__${key}__${t.name}`, { serverKey: key, toolName: t.name, description: t.description });
  }
}

console.log(cyan("   聚合后的工具表（这就是模型实际看到的名字）："));
for (const [name, meta] of registry) {
  console.log(cyan(`      ${bold(name)}`) + dim(`  ← ${meta.serverKey} / ${meta.toolName}`));
}
console.log("");
console.log(yellow("   ⚠️ 两个 Server 都有 search —— 不加前缀，后连上的会把先连上的覆盖掉，"));
console.log(yellow("      而且不会有任何报错。这是接多个 Server 时最隐蔽的 bug。"));

// 路由：模型说要调 mcp__dict__search，我们得知道往哪个 Server 转发
async function callAggregated(fullName, args) {
  const meta = registry.get(fullName);
  if (!meta) throw new Error(`没有工具 ${fullName}`);
  const r = await clients.get(meta.serverKey).callTool({ name: meta.toolName, arguments: args });
  return r.content.map((c) => c.text).join("");
}

console.log("");
console.log(green(`   调 mcp__weather__search("杭州") → ${await callAggregated("mcp__weather__search", { q: "杭州" })}`));
console.log(green(`   调 mcp__dict__search("石头")   → ${await callAggregated("mcp__dict__search", { q: "石头" })}`));

// ─────────────────────────────────────────────
step(5, "超时与错误：客户端必须扛住 Server 出事");

// server-a 有个 slow 工具，故意 sleep 3 秒
try {
  await client.callTool({ name: "slow", arguments: {} }, undefined, { timeout: 300 });
  console.log(red("   （没超时？那说明这台机器太快了）"));
} catch (e) {
  console.log(red(`   调用一个 sleep(3s) 的工具，客户端设 300ms 超时 → ${e.constructor.name}: ${String(e.message).slice(0, 60)}`));
}
console.log("");
console.log(dim("   callTool 的第三个参数可以设 timeout / resetTimeoutOnProgress / maxTotalTimeout。"));
console.log(dim("   Server 是别人写的进程，它可能卡死、可能崩溃、可能返回一 MB 的垃圾 ——"));
console.log(dim("   **客户端必须假设 Server 不可靠**，超时和长度限制都得你自己兜。"));

for (const c of clients.values()) await c.close();
await client.close();

outro(
  [
    "客户端三层：应用 / Client（会话）/ Transport（管道）",
    "connect() 内部就是 initialize + notifications/initialized",
    "能力协商是双向的：Server 没声明的能力就别调，你没声明的 Server 也不会用",
    "多 Server 聚合必须加前缀（mcp__<server>__<tool>），否则同名工具静默覆盖",
    "客户端必须假设 Server 不可靠：超时、长度、崩溃都要兜住",
  ],
  "05",
);
