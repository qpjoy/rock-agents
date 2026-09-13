// 第 02 课 · 资源 Resources：不是所有东西都该做成工具 📂
import { fileURLToPath } from "node:url";
import path from "node:path";
import { rm } from "node:fs/promises";
import { connectToServer } from "../../lib/mcpclient.js";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, bold } from "../../lib/pretty.js";

banner("📂", "第 02 课 · 资源 Resources：不是所有东西都该做成工具");

const here = path.dirname(fileURLToPath(import.meta.url));
await rm(path.join(here, "data"), { recursive: true, force: true });

const client = await connectToServer(path.join(here, "server.js"));

// ─────────────────────────────────────────────
step(1, "先塞几条笔记进去");

for (const n of [
  { title: "MCP 三原语", content: "Tools 模型定、Resources 应用定、Prompts 用户定。", tags: ["技术", "MCP"] },
  { title: "周三例会", content: "讨论 Q3 目标，会后发纪要。", tags: ["工作"] },
  { title: "BM25 笔记", content: "词频 × IDF × 长度归一化。", tags: ["技术", "RAG"] },
]) {
  await client.callTool({ name: "add_note", arguments: n });
}
console.log(dim("   已写入 3 条笔记"));

// ─────────────────────────────────────────────
step(2, "资源 ≠ 工具：核心区别是「谁做主」");

console.log(dim("   ┌──────────┬──────────────┬────────────────────────────────┐"));
console.log(dim("   │ 原语     │ 谁决定用它   │ 类比                           │"));
console.log(dim("   ├──────────┼──────────────┼────────────────────────────────┤"));
console.log(dim("   │ Tools    │ 模型         │ 函数调用：要不要调，模型自己想 │"));
console.log(dim("   │ Resources│ 应用         │ HTTP GET：应用主动读了塞进上下文│"));
console.log(dim("   │ Prompts  │ 用户         │ IDE 代码片段：用户主动选        │"));
console.log(dim("   └──────────┴──────────────┴────────────────────────────────┘"));
console.log("");
tip("判断标准很实用：这个数据「每次对话都该在上下文里」→ 资源；「模型偶尔需要时才去拿」→ 工具。");

// ─────────────────────────────────────────────
step(3, "静态资源：固定 URI");

const { resources } = await client.listResources();
for (const r of resources) console.log(cyan(`   • ${bold(r.uri)}  ${r.name}  ${dim(r.mimeType ?? "")}`));
console.log("");
const stats = await client.readResource({ uri: "notes://stats" });
console.log(green("   读 notes://stats："));
for (const line of stats.contents[0].text.split("\n")) console.log(dim(`      ${line}`));

// ─────────────────────────────────────────────
step(4, "资源模板：URI 里带参数");

const { resourceTemplates } = await client.listResourceTemplates();
for (const t of resourceTemplates) console.log(cyan(`   • ${bold(t.uriTemplate)}  ${t.name}`));
console.log("");
console.log(dim("   一条模板顶一批资源。参数会作为回调的第二个参数传进来："));
console.log(dim("      async (uri, { id }) => { ... }"));
console.log("");

const tagged = await client.readResource({ uri: "notes://tag/技术" });
const list = JSON.parse(tagged.contents[0].text);
console.log(green(`   读 notes://tag/技术 → ${list.length} 条：${list.map((n) => n.title).join("、")}`));

// ─────────────────────────────────────────────
step(5, "list：让模板下的具体资源可以被枚举");

console.log(dim("   notes://note/{id} 这个模板配了 list 回调，所以客户端能列出每一条笔记的 URI —— "));
console.log(dim("   在 Claude Code 里，这些会变成 @ 提及时的候选项。"));
const all = await client.listResources();
const noteUris = all.resources.filter((r) => r.uri.startsWith("notes://note/"));
for (const r of noteUris) console.log(cyan(`      ${r.uri}  ${dim(r.name)}`));
console.log("");
console.log(dim("   而 notes://tag/{tag} 配的是 list: undefined —— 标签是无穷的，没法枚举，"));
console.log(dim("   所以它只出现在模板列表里，不出现在资源列表里。"));

// ─────────────────────────────────────────────
step(6, "⚠️ 资源没有 isError 这回事");

try {
  await client.readResource({ uri: "notes://note/根本不存在" });
} catch (e) {
  console.log(red(`   读一个不存在的资源 → 直接抛协议错误：`));
  console.log(dim(`      ${String(e.message).slice(0, 100)}`));
}
console.log("");
console.log(dim("   顺带看一眼那条报错里的 %E6%A0%B9%E6%9C%AC… —— URI 模板的参数是**编码过**的，"));
console.log(dim("   中文参数拿到手要 decodeURIComponent(...) 才能用（本课 by-tag 就这么干的）。"));
console.log("");
console.log(yellow("   对比第 01 课：工具失败返回 isError，资源失败直接抛错。为什么不一样？"));
console.log(dim("      因为「谁做主」不同。工具是**模型**调的，失败了要告诉模型让它自己纠正；"));
console.log(dim("      资源是**应用**读的，失败了就是应用的 bug（URI 拼错了），该由应用代码处理，"));
console.log(dim("      模型压根不该看到这个错误。"));

await client.close();

outro(
  [
    "三原语的区别在「谁做主」：Tools 模型定 / Resources 应用定 / Prompts 用户定",
    "判断标准：每次对话都该在上下文里 → 资源；模型偶尔要 → 工具",
    "ResourceTemplate 让 URI 带参数，一条模板顶一批资源",
    "配了 list 回调的模板可以被枚举（Claude Code 里变成 @ 候选项）",
    "资源读失败 = 协议错误（应用的锅），不是 isError（模型的活）",
  ],
  "03",
);
