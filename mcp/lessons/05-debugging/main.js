// 第 05 课 · 调试：为什么你的 Server 连不上 🔬
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, bold } from "../../lib/pretty.js";

banner("🔬", "第 05 课 · 调试：为什么你的 Server 连不上");

const here = path.dirname(fileURLToPath(import.meta.url));
const connect = async (file, opts = {}) => {
  const c = new Client({ name: "debugger", version: "1.0.0" });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, file)], ...opts }));
  return c;
};

// ─────────────────────────────────────────────
step(1, "第一大坑：stdout 是协议专用车道");

console.log(dim("   还记得第 00 课吗：stdio 传输里，**stdout 一行一条 JSON-RPC**。"));
console.log(dim("   往里塞一句人话，会发生什么？流传的说法是「Server 直接连不上」。"));
console.log(yellow("   我们来实测一下 —— 结果比传说更值得记住。"));
console.log("");

const cases = [
  ["good-server.js", "干净：日志走 stderr", green],
  ["dirty-line.js", "污染①：启动时 console.log（带换行）", yellow],
  ["dirty-partial.js", "污染②：工具中 stdout.write（不带换行）", red],
];

for (const [file, label, color] of cases) {
  let verdict;
  const c = new Client({ name: "debugger", version: "1.0.0" });
  try {
    await c.connect(new StdioClientTransport({
      command: process.execPath, args: [path.join(here, file)], stderr: "ignore",
    }));
    const r = await c.callTool({ name: "ping", arguments: {} }, undefined, { timeout: 2500 });
    verdict = `✅ 连上了，调用也成功 → ${r.content[0].text}`;
  } catch (e) {
    verdict = `❌ ${e.constructor.name}: ${String(e.message).split("\n")[0].slice(0, 55)}`;
  }
  try { await c.close(); } catch {}
  console.log(color(`   ${label}`));
  console.log(`      ${verdict}`);
}

console.log("");
console.log(bold("   结论（和流传的说法不一样，值得记牢）："));
console.log(dim("     • 打**完整的一行**垃圾 → SDK 的解析器会跳过解析失败的行，居然扛住了"));
console.log(dim("     • 写**不带换行的半行** → 它粘在下一条真消息前面，那条消息就废了 → 超时"));
console.log("");
console.log(yellow("   ⚠️ 但「扛住了」不等于「可以这么写」。三个理由："));
console.log(dim("      ① 容错程度**因 SDK 和版本而异**。同样这三个场景，Python SDK 三个都扛住了，"));
console.log(dim("         JS 挂了一个 —— 你的 Server 面对的客户端是谁写的，你根本不知道。"));
console.log(dim("      ② 真实世界里最常见的污染恰恰是第二种：第三方库的进度条、"));
console.log(dim("         process.stdout.write、Python 的 print(..., end='')，全都不带换行。"));
console.log(dim("      ③ 报错信息是「Request timed out」或「Connection closed」，"));
console.log(dim("         **完全不会提 stdout**。现象和原因隔着十万八千里。"));
console.log("");
tip("规矩很简单，没有例外：写 MCP Server 时，stdout 只属于协议。日志一律走 stderr。");

// ─────────────────────────────────────────────
step(2, "日志往哪写：一条路，外加一条正在消失的路");

const good = await connect("good-server.js", { stderr: "inherit" });
console.log(green("   ✅ good-server.js 连上了（上面那行 [good-server] … 就是它打的 stderr 日志）"));
console.log("");
console.log(bold("   ✅ 唯一推荐：写 stderr"));
console.log(dim('      const log = (...a) => console.error("[my-server]", ...a);'));
console.log(dim("      零成本、任何时候都能用、不会污染协议。"));
console.log(dim("      Claude Code 里 `claude --debug` 就能看到；Inspector 里也有一栏专门显示它。"));
console.log("");
console.log(yellow("   ⚠️ 协议里原本还有一条 logging 通道（notifications/message），"));
console.log(yellow("      能让日志带 level、显示在客户端 UI 里。但它在 2026-07-28 的 SEP-2577 里"));
console.log(yellow("      被**废弃**了 —— 和它一起被废弃的还有 sampling 和 roots。"));
console.log(dim("      现在用它，Python SDK 会直接给你一个 MCPDeprecationWarning。"));
console.log("");
console.log(dim("      这件事本身值得记住：MCP 是个**还在快速演进**的协议。"));
console.log(dim("      你在网上搜到的教程（包括讲 sampling 的那些）很可能已经过时了。"));
console.log(dim("      判断方法很实用：**跑一下，看有没有 DeprecationWarning。**"));

const r = await good.callTool({ name: "ping", arguments: {} });
console.log("");
console.log(green(`   调用 ping → ${r.content[0].text}`));
await good.close();

// ─────────────────────────────────────────────
step(3, "MCP Inspector：官方调试器");

console.log(dim("   写 Server 时最顺手的工具，一条命令拉起一个网页版调试台："));
console.log("");
console.log(cyan("      npx -y @modelcontextprotocol/inspector node lessons/05-debugging/good-server.js"));
console.log("");
console.log(dim("   （本轨道的 package.json 里配了 `npm run inspector`）"));
console.log("");
console.log(dim("   它能干什么："));
console.log(dim("     • 列出并**手动调用**每一个工具/资源/提示词，不用写客户端代码"));
console.log(dim("     • 看到每一条收发的 JSON-RPC 原始报文"));
console.log(dim("     • 看 Server 的 stderr 输出"));
console.log(dim("     • 测 HTTP 传输的 Server（第 06 课）"));
console.log("");
tip("写 Server 的正确节奏：先用 Inspector 手动点通，再去接客户端。别一上来就在 Claude Code 里调 —— 变量太多。");

// ─────────────────────────────────────────────
step(4, "「Server 连不上」排查清单");

const checklist = [
  ["stdout 被污染", "Server 里有 console.log / print / 第三方库的输出 → 全改 stderr"],
  ["路径不对", "客户端配的是相对路径，但客户端的工作目录不是你以为的那个 → 用绝对路径"],
  ["命令不对", "配了 `node server.js` 但 node 不在 PATH 里（GUI 应用的 PATH 和终端不一样）→ 写绝对路径"],
  ["依赖没装", "Server 目录下没 node_modules / 没进虚拟环境 → 先单独跑一次 Server 看会不会崩"],
  ["启动就崩了", "先手动跑 `node server.js`，看 stderr 有没有异常栈"],
  ["版本不匹配", "协议版本对不上 → 看 initialize 的返回，升级 SDK"],
  ["环境变量缺失", "Server 需要 API key 但客户端没通过 env 传进去"],
];
for (const [name, how] of checklist) {
  console.log(yellow(`   ▸ ${bold(name)}`));
  console.log(dim(`      ${how}`));
}
console.log("");
console.log(bold("   万能第一步：脱离客户端，直接手动跑一次 Server。"));
console.log(dim("      node server.js       ← 应该安静地挂着（在等 stdin），不该立刻退出或报错"));
console.log(dim("      然后粘一条 initialize 报文进去回车（第 00 课那条），看它回什么。"));

// ─────────────────────────────────────────────
step(5, "两条实用的排查命令");

console.log(dim("   ① 一行命令测握手（不用写任何代码）："));
console.log(cyan(`      echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}' \\`));
console.log(cyan(`        | node lessons/05-debugging/good-server.js`));
console.log("");
console.log(dim("   ② 在 Claude Code 里看 MCP 的详细日志："));
console.log(cyan(`      claude --debug`));
console.log(dim("      再用 /mcp 查看每个 Server 的连接状态和错误。"));

outro(
  [
    "stdout 是协议专用车道 —— 一句 console.log/print 就能让 Server「连不上」",
    "日志只有一条路：stderr。协议里的 logging 通道已被 SEP-2577 废弃",
    "MCP Inspector 是写 Server 时最该常开的工具：手动点、看原始报文",
    "排查第一步永远是：脱离客户端，手动跑一次 Server",
    "报错信息通常不会指向真正的原因 —— 靠清单，别靠猜",
  ],
  "06",
);
