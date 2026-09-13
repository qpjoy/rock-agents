// 第 07 课 · 进阶能力，以及一份「已经过时了」的清单 🚀
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, magenta, bold } from "../../lib/pretty.js";

banner("🚀", "第 07 课 · 进阶能力，以及一份「已经过时了」的清单");

const here = path.dirname(fileURLToPath(import.meta.url));

// ⚠️ 想用 elicitation，客户端**必须**在握手时声明这个能力，否则 Server 请求会被拒
const client = new Client({ name: "adv-client", version: "1.0.0" }, { capabilities: { elicitation: {} } });
await client.connect(new StdioClientTransport({
  command: process.execPath, args: [path.join(here, "server.js")], stderr: "inherit",
}));

// ─────────────────────────────────────────────
step(1, "结构化输出：别让下游去正则抠字符串");

const tool = (await client.listTools()).tools.find((t) => t.name === "get_weather");
console.log(dim(`   get_weather 声明了 outputSchema：`));
console.log(dim(`      ${JSON.stringify(tool.outputSchema).slice(0, 130)}…`));
console.log("");

const w = await client.callTool({ name: "get_weather", arguments: { city: "杭州" } });
console.log(cyan("   content（给模型读，也给老客户端兜底）："));
console.log(dim(`      ${w.content[0].text}`));
console.log(green("   structuredContent（给程序用）："));
console.log(green(`      ${JSON.stringify(w.structuredContent)}`));
console.log(green(`      → w.structuredContent.temp = ${w.structuredContent.temp}（数字，不是字符串）`));
console.log("");
tip("声明了 outputSchema，SDK 会**校验**你返回的 structuredContent。对不上直接报错 —— 这是给你自己上的保险。");
console.log(dim("   💡 Python 侧不用手写：函数返回类型标注成一个 Pydantic 模型或 dataclass，SDK 自动生成 schema。"));

// ─────────────────────────────────────────────
step(2, "进度通知：长任务别让客户端干等");

console.log(dim("   客户端在调用时传一个 onprogress 回调，SDK 会自动带上 progressToken："));
console.log("");
const b = await client.callTool({ name: "build_project", arguments: {} }, undefined, {
  onprogress: (p) => {
    const bar = "█".repeat(p.progress * 4) + "░".repeat((p.total - p.progress) * 4);
    console.log(magenta(`   ${bar} ${p.progress}/${p.total}  ${p.message}`));
  },
});
console.log(green(`   ${b.content[0].text}`));
console.log("");
console.log(dim("   Server 侧的关键判断："));
console.log(dim("      if (extra._meta?.progressToken !== undefined) { ...发进度... }"));
console.log(yellow("   ⚠️ 客户端没带 progressToken 就别发 —— 发了对面也不认，纯浪费。"));
console.log(dim("   另一个好处：带进度的请求，客户端可以用 resetTimeoutOnProgress 重置超时计时，"));
console.log(dim("   这样一个跑十分钟但一直有进度的任务，不会被 60 秒超时掐掉。"));

// ─────────────────────────────────────────────
step(3, "Elicitation：Server 反过来问用户");

// 客户端要注册一个处理器来回答这类请求。真实客户端会在这里弹一个表单。
let userWillConfirm = false;
client.setRequestHandler(ElicitRequestSchema, async (req) => {
  console.log(yellow(`   📨 Server 问：${req.params.message}`));
  console.log(dim(`      它想要的字段：${Object.keys(req.params.requestedSchema.properties).join(", ")}`));
  console.log(green(`   👤 用户回答：${userWillConfirm ? "确认删除" : "不确认"}`));
  return { action: "accept", content: { confirm: userWillConfirm, reason: "演示用" } };
});

console.log(cyan("   ① 用户不确认："));
let d = await client.callTool({ name: "delete_workspace", arguments: { name: "生产环境" } });
console.log(`      → ${d.content[0].text}`);

console.log("");
console.log(cyan("   ② 用户确认："));
userWillConfirm = true;
d = await client.callTool({ name: "delete_workspace", arguments: { name: "测试环境" } });
console.log(`      → ${d.content[0].text}`);

console.log("");
console.log(dim("   这是 MCP 里少数**反向**的能力：Server → 客户端 → 用户。"));
console.log(dim("   前提是客户端在握手时声明了 capabilities: { elicitation: {} }，没声明就用不了。"));
console.log("");
console.log(yellow("   什么时候用它？"));
console.log(dim("     • 危险操作的二次确认（本课这个例子）"));
console.log(dim("     • 缺少必要参数时向用户要（而不是让模型瞎猜一个）"));
console.log(dim("     • 需要凭证但不该让模型看到（用户直接填进客户端的表单里）"));
console.log("");
console.log(dim("   最后一条特别值得琢磨：elicitation 让敏感数据可以**绕过模型**直接到达 Server。"));

// ─────────────────────────────────────────────
step(4, "⚠️ 一份「已经过时了」的清单");

console.log(red("   MCP 还在快速演进。2026-07-28 的 SEP-2577 一口气废弃了三个能力："));
console.log("");
const dead = [
  ["sampling", "Server 反过来请求客户端调模型", "曾是最被津津乐道的特性，教程满天飞 —— 现在已废弃"],
  ["logging", "notifications/message 结构化日志", "用 stderr 代替（第 05 课）"],
  ["roots", "客户端告诉 Server「你能访问哪些目录」", "已废弃"],
];
for (const [name, what, note] of dead) {
  console.log(red(`   ✗ ${bold(name)}`) + dim(` —— ${what}`));
  console.log(dim(`        ${note}`));
}
console.log("");
console.log(dim("   还有一条：客户端 → 服务端方向的 progress 也在同一天被废弃了"));
console.log(dim("   （服务端 → 客户端的进度，也就是本课第 2 步那个，还在）。"));
console.log("");
console.log(bold("   怎么判断你看到的教程过不过时？"));
console.log(green("      跑一下，看有没有 DeprecationWarning。"));
console.log(dim("      Python SDK 会直接甩 MCPDeprecationWarning 到 stderr，最省事。"));
console.log("");
tip("这也是为什么本教程每一课的代码都是真跑过才写进去的 —— MCP 这种演进速度，凭记忆写必错。");

await client.close();

outro(
  [
    "outputSchema + structuredContent：给程序一份 JSON，别让下游正则抠字符串",
    "进度通知：客户端传 onprogress，Server 判断 progressToken 存在才发",
    "elicitation 是反向能力（Server → 客户端 → 用户），能让敏感数据绕过模型",
    "SEP-2577 废弃了 sampling / logging / roots —— 网上讲 sampling 的教程都过时了",
    "判断教程新旧最省事的办法：跑一下，看有没有 DeprecationWarning",
  ],
  "08",
);
