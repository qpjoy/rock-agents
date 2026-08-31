// 第 08 课 · 三端接入：让 Claude Code / Agent SDK / LangChain 都用上你的 Server 🔗
// 本课不只是贴配置 —— 它会**生成**配置，然后**按配置真的启动一次**，验证你写对了没。
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, bold } from "../../lib/pretty.js";

banner("🔗", "第 08 课 · 三端接入");

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
// 复用第 03 课那个五脏俱全的 Server（工具 + 资源 + 提示词）
const serverPath = path.join(root, "lessons", "03-prompts", "server.js");

// ─────────────────────────────────────────────
step(1, "同一个 Server，三个客户端");

console.log(dim("   你写的 Server 不认识任何具体的客户端。它只会说 MCP。"));
console.log(dim("   所以「接入」这件事，本质上只是**换一种写配置的方式**："));
console.log("");
console.log(dim("   ┌──────────────────┬──────────────────────┬────────────────────────────┐"));
console.log(dim("   │ 客户端           │ 配置在哪             │ 工具在模型眼里叫什么       │"));
console.log(dim("   ├──────────────────┼──────────────────────┼────────────────────────────┤"));
console.log(dim("   │ Claude Code      │ .mcp.json / CLI      │ mcp__<server>__<tool>      │"));
console.log(dim("   │ Claude Agent SDK │ options.mcpServers   │ mcp__<server>__<tool>      │"));
console.log(dim("   │ LangChain        │ MultiServerMCPClient │ 原名（要自己防重名）       │"));
console.log(dim("   └──────────────────┴──────────────────────┴────────────────────────────┘"));

// ─────────────────────────────────────────────
step(2, "生成 .mcp.json（Claude Code / Cursor 等通用）");

const config = {
  mcpServers: {
    "rock-notes": {
      // ⚠️ 用**绝对路径**。客户端的工作目录不是你以为的那个。
      command: process.execPath,
      args: [serverPath],
      env: {},
    },
  },
};
const configPath = path.join(root, ".mcp.json");
writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf8");
console.log(green(`   ✅ 已写入 ${configPath}`));
console.log("");
console.log(dim(JSON.stringify(config, null, 2).split("\n").map((l) => "      " + l).join("\n")));
console.log("");
console.log(dim("   放在项目根目录的 .mcp.json 会被 Claude Code 自动发现（团队共享，可以进 git）。"));
console.log(dim("   也可以用 CLI 加："));
console.log(cyan(`      claude mcp add rock-notes -- node ${serverPath}`));
console.log(dim("   三种作用域：--scope local（只自己）/ project（.mcp.json，团队共享）/ user（所有项目）"));

// ─────────────────────────────────────────────
step(3, "按这份配置真的启动一次 —— 验证你写对了没");

console.log(dim("   「配置写完了但连不上」是最常见的情况。与其去客户端里试，不如在这儿先验一遍："));
console.log("");
const entry = config.mcpServers["rock-notes"];
const client = new Client({ name: "config-verifier", version: "1.0.0" });
try {
  await client.connect(new StdioClientTransport({
    command: entry.command, args: entry.args, env: { ...process.env, ...entry.env }, stderr: "inherit",
  }));
  const tools = (await client.listTools()).tools;
  const prompts = await client.listPrompts().then((r) => r.prompts).catch(() => []);
  const resources = await client.listResources().then((r) => r.resources).catch(() => []);
  console.log(green(`   ✅ 配置有效！按它启动成功。`));
  console.log(green(`      工具 ${tools.length} 个：${tools.map((t) => t.name).join(", ")}`));
  console.log(green(`      资源 ${resources.length} 个，提示词 ${prompts.length} 个`));
  console.log("");
  console.log(dim("   在 Claude Code 里，这些会变成："));
  for (const t of tools) console.log(dim(`      工具    mcp__rock-notes__${t.name}`));
  for (const p of prompts) console.log(dim(`      斜杠命令 /mcp__rock-notes__${p.name}`));
  for (const r of resources) console.log(dim(`      @ 提及   ${r.uri}`));
  await client.close();
} catch (e) {
  console.log(red(`   ❌ 配置有问题：${String(e.message).slice(0, 100)}`));
  console.log(dim("      回第 05 课看排查清单。"));
}

// ─────────────────────────────────────────────
step(4, "Claude Agent SDK（用代码造 Agent）");

console.log(dim("   本仓库另一条轨道 claude-agent-sdk/ 讲的就是它。接 MCP 的写法："));
console.log("");
const sdkSnippet = `import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const msg of query({
  prompt: "帮我把「明天下午三点开会」记进笔记",
  options: {
    mcpServers: {
      "rock-notes": { command: "node", args: ["${serverPath}"] },
    },
    // ⚠️ 必须显式放行，否则模型看得见工具但调不动
    allowedTools: ["mcp__rock-notes__*"],
  },
})) { /* ... */ }`;
console.log(cyan(sdkSnippet.split("\n").map((l) => "      " + l).join("\n")));
console.log("");
console.log(yellow("   ⚠️ allowedTools 那行最容易漏。SDK 默认不放行 MCP 工具 ——"));
console.log(yellow("      症状是「模型说它没有这个工具」，而不是报错。"));

// ─────────────────────────────────────────────
step(5, "LangChain（接进 createAgent）");

console.log(dim("   本仓库 LangChain 轨道的第 23 课有完整可跑的版本。写法："));
console.log("");
const lcSnippet = `import { MultiServerMCPClient } from "@langchain/mcp-adapters";

const client = new MultiServerMCPClient({
  mcpServers: {
    "rock-notes": { transport: "stdio", command: "node", args: ["${serverPath}"] },
  },
});
const tools = await client.getTools();          // 变成 LangChain 工具
const agent = createAgent({ model, tools });    // 和自己写的工具完全平等
await client.close();`;
console.log(cyan(lcSnippet.split("\n").map((l) => "      " + l).join("\n")));
console.log("");
console.log(dim("   注意：LangChain 这边工具**保留原名**，不自动加 mcp__ 前缀。"));
console.log(dim("   接多个 Server 时同名工具会撞车 —— 第 04 课那个坑，这里要你自己防。"));
console.log("");
console.log(green(`   👉 完整可跑版本：lessons/23-mcp/（LangChain 轨道）`));

// ─────────────────────────────────────────────
step(6, "三端通用的四条注意事项");

const notes = [
  ["绝对路径", "客户端的工作目录、PATH 都可能和你的终端不一样。GUI 应用尤其如此。"],
  ["密钥走 env", "别把 API key 写进 Server 代码。配置里用 env 传，Server 里读 process.env。"],
  ["工具名带领域", "别叫 search / get / list。三个 Server 都有 search 时，模型会选错。"],
  ["先验后接", "永远先用 Inspector 或本课第 3 步验一遍，再去客户端里配。"],
];
for (const [k, v] of notes) {
  console.log(yellow(`   ▸ ${bold(k)}`));
  console.log(dim(`      ${v}`));
}

outro(
  [
    "Server 不认识客户端，「接入」只是换一种写配置的方式",
    ".mcp.json 放项目根目录，Claude Code 自动发现，可进 git 团队共享",
    "Agent SDK 别忘了 allowedTools: [\"mcp__<server>__*\"]，漏了会「静默没有工具」",
    "LangChain 保留工具原名，多 Server 重名要自己防",
    "配置写完先在本地验一遍，别拿客户端当调试器",
  ],
  "09",
);
