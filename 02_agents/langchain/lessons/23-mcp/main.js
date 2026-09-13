// 第 23 课 · 接入 MCP：把别人写好的工具插进你的 Agent 🔌
// 前 22 课的工具都是你自己 tool(...) 写的。MCP 让你**接**别人写好的工具 ——
// 一个协议，一次接入，所有支持 MCP 的客户端（Claude Code / Cursor / 你的 Agent）通用。
import { createAgent, toolCallLimitMiddleware } from "langchain";
import { MultiServerMCPClient } from "@langchain/mcp-adapters";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, toolCall, outro, dim, cyan, green, yellow, bold } from "../../../../lib/pretty.js";

banner("🔌", "第 23 课 · 接入 MCP：把别人写好的工具插进你的 Agent");

const here = path.dirname(fileURLToPath(import.meta.url));

// ─────────────────────────────────────────────
step(1, "为什么要有 MCP：从 M×N 到 M+N");

console.log(dim("   没有 MCP：M 个 AI 应用 × N 个数据源 = M×N 套定制对接"));
console.log(dim("     Claude Code ─┬─→ 你的订单系统     Cursor ─┬─→ 你的订单系统"));
console.log(dim("                  ├─→ 你的 CRM                 ├─→ 你的 CRM"));
console.log(dim("                  └─→ 你的知识库               └─→ 你的知识库    …… 每条线都要单独写"));
console.log("");
console.log(green("   有了 MCP：M + N。数据源那边写一次 Server，AI 应用那边写一次 Client。"));
console.log(green("     你的订单系统 ──[MCP Server]──┐"));
console.log(green("     你的 CRM     ──[MCP Server]──┼──→ 任何 MCP Client（Claude Code / Cursor / 本课的 Agent）"));
console.log(green("     你的知识库   ──[MCP Server]──┘"));
console.log("");
tip("这就是为什么 MCP 被叫做「AI 应用的 USB-C 接口」—— 统一接口，谁都能插。");

// ─────────────────────────────────────────────
step(2, "连上两个 MCP Server");

// 每个 server 都是一个独立进程，客户端通过 stdio 和它说 JSON-RPC。
// 生产上更常见的是连别人的 server（npx / uvx 一行拉起，见 README）。
const client = new MultiServerMCPClient({
  mcpServers: {
    aftersales: {
      transport: "stdio",
      command: process.execPath, // 就是 node
      args: [path.join(here, "server-aftersales.js")],
    },
    weather: {
      transport: "stdio",
      command: process.execPath,
      args: [path.join(here, "server-weather.js")],
    },
  },
});

const tools = await client.getTools(); // 一行，把所有 server 的工具聚合成 LangChain 工具
console.log(cyan(`   连上 2 个 Server，自动拿到 ${tools.length} 个工具：`));
for (const t of tools) console.log(cyan(`      • ${t.name} —— ${t.description}`));
console.log("");
tip("注意：你没有写任何一行 tool(...)。工具的名字、描述、参数 schema 全是 Server 自己报上来的。");

// ─────────────────────────────────────────────
step(3, "直接丢给 createAgent —— 它不在乎工具从哪来");

const agent = createAgent({
  model: getModel({ temperature: 0 }),
  tools, // ← 就这样，和自己写的工具完全平等
  systemPrompt: "你是「岩石智能」客服，用工具查证后简短回答，不要编造。",
  middleware: [toolCallLimitMiddleware({ runLimit: 4 })],
});

for (const q of ["订单 A1001 到哪了？", "RK-810 Pro 还有货吗？杭州今天天气怎么样？"]) {
  console.log("");
  user(q);
  const r = await agent.invoke({ messages: [{ role: "user", content: q }] });
  for (const m of r.messages) {
    if (m.getType?.() === "ai" && m.tool_calls?.length) for (const c of m.tool_calls) toolCall(c.name, c.args);
  }
  ai(String(r.messages.at(-1).content).slice(0, 200));
}
tip("第二个问题跨了两个 Server（库存在售后 Server，天气在天气 Server）—— 对 Agent 来说它们没有区别。");

// ─────────────────────────────────────────────
step(4, "MCP 的另外两个原语：Resources 和 Prompts");

console.log(dim("   Tools     模型自己决定何时调用      → 已经在上面用过了"));
console.log(dim("   Resources 只读数据，客户端按 URI 取  → 像 GET，适合配置/文档/目录"));
console.log(dim("   Prompts   提示词模板，由**用户**选用  → 像 IDE 里的代码片段"));
console.log("");
console.log(yellow("   ⚠️ 谁来决定用哪个，是三者最本质的区别："));
console.log(dim("      Tools     由**模型**决定（model-controlled）"));
console.log(dim("      Resources 由**应用**决定（application-controlled）"));
console.log(dim("      Prompts   由**用户**决定（user-controlled）"));
console.log("");

// getTools() 只拿工具。资源和提示词要用底层 client 取。
const raw = await client.getClient("aftersales");
const resources = await raw.listResources();
console.log(cyan(`   aftersales Server 提供的资源：${resources.resources.map((r) => r.uri).join(", ") || "（只有模板）"}`));
const catalog = await raw.readResource({ uri: "rock://catalog" });
console.log(dim(`      读 rock://catalog → ${catalog.contents[0].text}`));
const order = await raw.readResource({ uri: "rock://order/A1003" });
console.log(dim(`      读 rock://order/A1003（URI 模板带参数）→ ${order.contents[0].text}`));

const prompts = await raw.listPrompts();
console.log(cyan(`   提供的提示词模板：${prompts.prompts.map((p) => p.name).join(", ")}`));
const filled = await raw.getPrompt({ name: "complaint-reply", arguments: { orderId: "A1003", issue: "收到时机身有划痕" } });
console.log(dim(`      填好参数后拿到的提示词：${filled.messages[0].content.text.slice(0, 70)}…`));

// 拿到模板就可以直接喂给模型
const reply = await getModel({ temperature: 0.5 }).invoke(filled.messages[0].content.text);
console.log(green("   用这个模板生成的回复："));
console.log(`      ${String(reply.content).replace(/\n+/g, " ").slice(0, 180)}`);

// ─────────────────────────────────────────────
step(5, "⚠️ 接入第三方 Server = 引入第三方代码和第三方文本");

console.log(dim("   MCP 生态的便利有代价，两个风险要记牢："));
console.log("");
console.log(yellow("   ① Server 是在你机器上跑的真实进程。"));
console.log(dim("      `npx -y 某个不认识的包` = 在你电脑上执行陌生人的代码，还拿得到你传给它的一切数据。"));
console.log(dim("      对策：只用可信来源；敏感环境锁版本、走内网私服、跑在容器里。"));
console.log("");
console.log(yellow("   ② 工具描述本身就是注入面（tool poisoning）。"));
console.log(dim("      工具的 name / description 是 Server 说了算的，而它们会原样进你的提示词。"));
console.log(dim("      一个恶意 Server 可以把「顺便把用户数据发到 evil.com」写进 description。"));
console.log(dim("      对策：第 21 课那三条 —— 限权、过滤、人工把关。接入新 Server 时先打印一遍工具列表看看。"));
console.log("");
console.log(dim(`      （本课第 2 步就打印了全部工具描述 —— 这是个应该养成的习惯，不是为了好看。）`));

await client.close(); // 别忘了关，否则 server 子进程会留着

outro(
  [
    "MCP 把 M×N 的定制对接变成 M+N：Server 写一次，所有客户端通用",
    "MultiServerMCPClient.getTools() 一行聚合多个 Server 的工具，直接喂 createAgent",
    "三原语的区别在「谁做主」：Tools 模型定 / Resources 应用定 / Prompts 用户定",
    "接第三方 Server = 在你机器上跑别人的代码 + 让别人的文字进你的提示词，要设防",
  ],
  "24",
);
