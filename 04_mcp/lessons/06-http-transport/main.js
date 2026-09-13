// 第 06 课 · HTTP 传输：从「本机子进程」到「团队共用的服务」🌐
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { startHttpServer } from "./server.js";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, bold } from "../../lib/pretty.js";

banner("🌐", "第 06 课 · HTTP 传输：从「本机子进程」到「团队共用的服务」");

// ─────────────────────────────────────────────
step(1, "两种传输，各管一段");

console.log(dim("   ┌────────────┬──────────────────────┬────────────────────────────┐"));
console.log(dim("   │            │ stdio                │ Streamable HTTP            │"));
console.log(dim("   ├────────────┼──────────────────────┼────────────────────────────┤"));
console.log(dim("   │ Server 在哪│ 客户端拉起的子进程   │ 一个独立的网络服务         │"));
console.log(dim("   │ 谁能用     │ 只有本机这个客户端   │ 任何能访问这个 URL 的人    │"));
console.log(dim("   │ 装什么     │ 用户得装好运行环境   │ 用户什么都不用装           │"));
console.log(dim("   │ 更新       │ 每个用户各自更新     │ 你 deploy 一次，所有人生效 │"));
console.log(dim("   │ 鉴权       │ 不需要（本机信任）   │ **必须做**（OAuth / token）│"));
console.log(dim("   │ 适合       │ 本地工具、文件、Git  │ SaaS、团队内部服务         │"));
console.log(dim("   └────────────┴──────────────────────┴────────────────────────────┘"));
console.log("");
tip("选择很简单：要碰用户本机的东西（文件、Git、本地数据库）→ stdio；提供一个大家共用的能力 → HTTP。");

// ─────────────────────────────────────────────
step(2, "改造成本：业务代码一行不改");

console.log(dim("   stdio 版的最后一行：       await server.connect(new StdioServerTransport());"));
console.log(green("   HTTP 版换成：              await server.connect(new StreamableHTTPServerTransport({...}));"));
console.log(dim("                              然后套一个 http.createServer 把请求转给它。"));
console.log("");
console.log(dim("   工具、资源、提示词的定义 —— 一个字都不用动。"));
console.log(dim("   MCP 把「协议」和「传输」分得很干净，这是它设计里很舒服的一点。"));

// ─────────────────────────────────────────────
step(3, "起服务，连上去");

const { url, close } = await startHttpServer(0); // 0 = 随便找个空闲端口
console.log(green(`   ✅ HTTP Server 已启动：${url}`));

const client = new Client({ name: "http-client", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(new URL(url));
await client.connect(transport);
console.log(green(`   ✅ 客户端连上了，session id = ${dim(transport.sessionId ?? "(无)")}`));
console.log("");
console.log(dim("   注意那个 session id —— HTTP 本身是无状态的，MCP 靠 Mcp-Session-Id 这个响应头"));
console.log(dim("   把多次 HTTP 请求串成一个有状态的会话。stdio 不需要它（一个进程就是一个会话）。"));

const { tools } = await client.listTools();
console.log("");
console.log(cyan(`   工具：${tools.map((t) => t.name).join(", ")}`));
await client.callTool({ name: "add_note", arguments: { title: "HTTP 笔记", content: "从网络上记的" } });
const r = await client.callTool({ name: "count_notes", arguments: {} });
console.log(green(`   调用结果：${r.content[0].text}`));

// ─────────────────────────────────────────────
step(4, "用 curl 看看真实的 HTTP 报文");

console.log(dim("   MCP over HTTP 就是普通的 POST + JSON body。你可以直接 curl 它："));
console.log("");
console.log(cyan(`      curl -i -X POST ${url} \\`));
console.log(cyan(`        -H 'Content-Type: application/json' \\`));
console.log(cyan(`        -H 'Accept: application/json, text/event-stream' \\`));
console.log(cyan(`        -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{`));
console.log(cyan(`             "protocolVersion":"2025-06-18","capabilities":{},`));
console.log(cyan(`             "clientInfo":{"name":"curl","version":"1"}}}'`));
console.log("");

// 真的发一次，把响应头打出来
const resp = await fetch(url, {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "curl", version: "1" } },
  }),
});
console.log(dim(`   实际发一次 → HTTP ${resp.status}`));
console.log(dim(`   Content-Type:   ${resp.headers.get("content-type")}`));
console.log(dim(`   Mcp-Session-Id: ${resp.headers.get("mcp-session-id")}`));
console.log("");
console.log(dim("   注意 Content-Type 是 text/event-stream —— 「Streamable」这个名字就来自这里："));
console.log(dim("   同一个端点，简单请求直接返 JSON，需要推送时升级成 SSE 流。"));

// ─────────────────────────────────────────────
step(5, "⚠️ 上网 = 必须做安全");

console.log(red("   stdio 时代你可以不管安全（Server 是用户自己机器上的进程）。"));
console.log(red("   一旦变成 HTTP，下面几条一个都不能少："));
console.log("");
const musts = [
  ["绑定地址", "开发时绑 127.0.0.1。绑 0.0.0.0 之前先想清楚谁能访问到"],
  ["校验 Origin", "防 DNS rebinding：浏览器里的恶意页面可以偷偷请求你的 localhost 服务"],
  ["鉴权", "MCP 规范推荐 OAuth 2.1；内部服务至少也要一个 Bearer token"],
  ["会话管理", "session id 要够随机、要有过期、要能撤销"],
  ["限流", "Server 的工具后面可能是数据库或第三方 API，别让人打爆"],
  ["HTTPS", "session id 相当于凭证，明文传输等于裸奔"],
];
for (const [k, v] of musts) {
  console.log(yellow(`   ▸ ${bold(k)}`));
  console.log(dim(`      ${v}`));
}
console.log("");
console.log(dim("   本课的 server.js 是**教学版**：绑了 127.0.0.1，没有鉴权。别直接拿去上线。"));

await client.close();
await close();

outro(
  [
    "换传输不用改业务代码：MCP 把协议和传输分得很干净",
    "stdio 适合碰本机资源；HTTP 适合团队共用、用户零安装、你一次部署",
    "HTTP 无状态，靠 Mcp-Session-Id 响应头把多次请求串成一个会话",
    "「Streamable」= 同一个端点，简单请求返 JSON，需要推送时升级 SSE",
    "上网就必须做安全：Origin 校验、鉴权、限流、HTTPS，一个都不能少",
  ],
  "07",
);
