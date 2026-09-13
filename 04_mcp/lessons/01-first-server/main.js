// 第 01 课 · 你的第一个 Server：石头笔记 📝
// 上一课我们手写报文看清了协议。这一课用 SDK 写一个真正有用的 Server —— 一个笔记本。
import { fileURLToPath } from "node:url";
import path from "node:path";
import { rm } from "node:fs/promises";
import { connectToServer, textOf } from "../../lib/mcpclient.js";
import { banner, step, tip, outro, dim, cyan, green, yellow, bold } from "../../lib/pretty.js";

banner("📝", "第 01 课 · 你的第一个 Server：石头笔记");

const here = path.dirname(fileURLToPath(import.meta.url));
await rm(path.join(here, "data"), { recursive: true, force: true }); // 每次跑都从空笔记本开始

// ─────────────────────────────────────────────
step(1, "连上我们自己写的 Server");

const client = await connectToServer(path.join(here, "server.js"));
const { tools } = await client.listTools();
console.log(cyan(`   连上了。它提供 ${tools.length} 个工具：`));
for (const t of tools) {
  console.log(cyan(`      • ${bold(t.name)}${t.annotations?.destructiveHint ? yellow("  ⚠️ 破坏性") : ""}`));
  console.log(dim(`        ${t.description}`));
}
console.log("");
tip("这些 description 就是模型选工具的唯一依据。写得含糊，模型就会选错 —— 它是提示词，不是注释。");

// ─────────────────────────────────────────────
step(2, "记几条笔记");

const seed = [
  { title: "MCP 是什么", content: "JSON-RPC 2.0 + stdio/HTTP + 一份约定好的方法名清单。", tags: ["技术", "MCP"] },
  { title: "买菜", content: "西红柿、鸡蛋、一把小葱。", tags: ["生活", "待办"] },
  { title: "RAG 优化顺序", content: "先把 BM25 基线做扎实，再上向量，最后才考虑混合检索。", tags: ["技术", "RAG"] },
];
for (const n of seed) {
  const r = await client.callTool({ name: "add_note", arguments: n });
  console.log(green(`   ✅ ${textOf(r)}`));
}

// ─────────────────────────────────────────────
step(3, "搜一搜");

for (const q of ["技术", "鸡蛋", "量子力学"]) {
  const r = await client.callTool({ name: "search_notes", arguments: { query: q } });
  console.log(cyan(`   🔍 搜「${q}」`));
  console.log(dim(textOf(r).split("\n").map((l) => "      " + l).join("\n")));
}
console.log("");
tip("注意搜「量子力学」的结果：「没找到」是一条**正常返回**，不是错误。别让业务上的空结果去抛异常。");

// ─────────────────────────────────────────────
step(4, "两种失败的区别，再看一遍");

const bad = await client.callTool({ name: "delete_note", arguments: { id: "n不存在" } });
console.log(yellow(`   删一条不存在的笔记 → isError: ${bad.isError}`));
console.log(dim(`      ${textOf(bad)}`));
console.log("");
console.log(dim("   这条 isError 会作为工具返回值进模型的上下文，模型看到后可以："));
console.log(dim("     「这个 id 好像不对，我先 search_notes 查一下正确的 id」—— 自己就纠正了。"));
console.log(dim("   如果这里抛的是协议错误，整个请求就崩了，模型什么都做不了。"));

// ─────────────────────────────────────────────
step(5, "annotations：给人看的一道保险");

const del = tools.find((t) => t.name === "delete_note");
console.log(dim(`   delete_note 的 annotations: ${JSON.stringify(del.annotations)}`));
console.log("");
console.log(dim("   destructiveHint / readOnlyHint / idempotentHint / openWorldHint 这四个提示"));
console.log(dim("   **不影响模型的判断**，它们是给客户端看的：Claude Code 会据此在执行前弹确认框。"));
console.log(yellow("   ⚠️ 它是「提示」不是「强制」—— 真正的权限控制得在你的 Server 里做，别指望客户端。"));

const r = await client.callTool({ name: "search_notes", arguments: { query: "MCP" } });
const id = textOf(r).match(/\[(n\d+)\]/)?.[1];
if (id) {
  const ok = await client.callTool({ name: "delete_note", arguments: { id } });
  console.log("");
  console.log(green(`   ✅ ${textOf(ok)}`));
}

await client.close(); // ⚠️ 别忘了：Server 是子进程，不关会留着

outro(
  [
    "registerTool(name, {description, inputSchema}, handler) —— 一个工具三要素",
    "description 是提示词不是注释，它决定模型选不选你这个工具",
    "业务失败返回 isError: true 让模型自己纠正，别抛协议错误",
    "annotations 是给人看的保险（客户端弹确认框），不是权限控制",
    "Server 是子进程：用完 client.close()",
  ],
  "02",
);
