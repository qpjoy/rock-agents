// 第 06 课 · 外部 MCP 服务器：文件系统（JS 版）
import { query } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL, hasKey } from "../../lib/env.js";
import { printMessage } from "../../lib/trace.js";
import { banner, step, user, note, tip, outro, green, yellow, red } from "../../lib/pretty.js";

banner("🔌", "第 06 课 · 外部 MCP 服务器：即插即用");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

// 准备一个沙盒目录，放两个文件让 Agent 去读
const here = path.dirname(fileURLToPath(import.meta.url));
const sandbox = path.join(here, "sandbox");
rmSync(sandbox, { recursive: true, force: true });
mkdirSync(sandbox, { recursive: true });
writeFileSync(path.join(sandbox, "note.txt"), "今天的暗号是：奶茶自由 🧋\n（第二行随便写点什么）\n");
writeFileSync(path.join(sandbox, "todo.md"), "- [ ] 学完 12 课\n- [ ] 写个自己的 Agent\n");

step(1, "连接一个外部 MCP 服务器（文件系统）");
note("mcpServers 里用 command + args 声明，SDK 会把它作为子进程拉起。");
note("⏳ 第一次运行 npx 会下载这个小包，需要联网，请稍等。");

const prompt = "用文件系统工具看看这个目录里有哪些文件，然后读出 note.txt 里的「暗号」告诉我。";
user(prompt);
console.log("");

try {
  for await (const message of query({
    prompt,
    options: {
      mcpServers: {
        fs: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", sandbox] },
      },
      allowedTools: ["mcp__fs__*"], // 通配符放行该服务器的所有工具
      settingSources: [],
      maxTurns: 12,
      model: MODEL,
    },
  })) {
    printMessage(message);
    if ("result" in message) {
      console.log("");
      console.log(green("🏁 " + String(message.result)));
    }
  }
} catch (e) {
  console.log(yellow(`\n⚠️ 外部 MCP 启动失败：${e.message}`));
  console.log(yellow("   多半是 npx 下载包时网络不通。确认能联网后重试，或换个网络环境。"));
}

tip("同样的写法可以接 Playwright(浏览器)、数据库、GitHub…… 把 fs 换成对应的 command/args 即可（见 README）。");
outro(
  [
    "外部 MCP：mcpServers 里配 command+args，SDK 作为子进程拉起",
    "三种工具来源：内置 / 你的进程内函数 / 外部 MCP 服务器",
    "放行外部工具：mcp__<服务器key>__*",
  ],
  "07",
);
