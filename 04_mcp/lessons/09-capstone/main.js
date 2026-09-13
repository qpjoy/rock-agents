// 🎓 第 09 课 · 毕业设计：给「石头笔记 Pro」跑一遍验收
// 这个 main.js 本身就是一份**验收测试**：把前 8 课的每个知识点都点一遍。
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { rm } from "node:fs/promises";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, magenta, bold } from "../../lib/pretty.js";

banner("🎓", "第 09 课 · 毕业设计：石头笔记 Pro");

const here = path.dirname(fileURLToPath(import.meta.url));
await rm(path.join(here, "data"), { recursive: true, force: true });

const client = new Client({ name: "acceptance-test", version: "1.0.0" }, { capabilities: { elicitation: {} } });
await client.connect(new StdioClientTransport({
  command: process.execPath, args: [path.join(here, "server.js")], stderr: "inherit",
}));

let passed = 0;
let total = 0;
const check = (name, ok, detail = "") => {
  total++;
  if (ok) passed++;
  console.log(`   ${ok ? green("✓") : red("✗")} ${name}${detail ? dim("  " + detail) : ""}`);
};

// ─────────────────────────────────────────────
step(1, "三原语都在（第 01/02/03 课）");

const tools = (await client.listTools()).tools;
const resources = (await client.listResources()).resources;
const templates = (await client.listResourceTemplates()).resourceTemplates;
const prompts = (await client.listPrompts()).prompts;

check("工具", tools.length === 4, tools.map((t) => t.name).join(", "));
check("资源", resources.length >= 1, resources.map((r) => r.uri).join(", "));
check("资源模板", templates.length >= 1, templates.map((t) => t.uriTemplate).join(", "));
check("提示词", prompts.length === 2, prompts.map((p) => p.name).join(", "));
check("每个工具都有 description", tools.every((t) => (t.description ?? "").length > 20));
check("危险工具标了 destructiveHint", tools.find((t) => t.name === "delete_note")?.annotations?.destructiveHint === true);
check("只读工具标了 readOnlyHint", tools.find((t) => t.name === "search_notes")?.annotations?.readOnlyHint === true);

// ─────────────────────────────────────────────
step(2, "批量导入 + 进度通知（第 07 课）");

const bulk = [
  "MCP 三原语|Tools 模型定、Resources 应用定、Prompts 用户定。|技术,MCP",
  "买菜|西红柿、鸡蛋、一把小葱。|生活,待办",
  "周三例会|Q3 目标定了三个，我负责第二个。|工作",
  "BM25|词频 × IDF × 长度归一化。|技术,RAG",
].join("\n");

let progressSeen = 0;
const imported = await client.callTool({ name: "import_notes", arguments: { text: bulk } }, undefined, {
  onprogress: (p) => {
    progressSeen++;
    const bar = "█".repeat(p.progress * 3) + "░".repeat((p.total - p.progress) * 3);
    console.log(magenta(`   ${bar} ${p.progress}/${p.total}  ${p.message}`));
  },
});
check("导入成功", imported.content[0].text.includes("4"), imported.content[0].text);
check("收到了进度通知", progressSeen === 4, `${progressSeen} 条`);

// ─────────────────────────────────────────────
step(3, "结构化输出（第 07 课）");

const found = await client.callTool({ name: "search_notes", arguments: { query: "技术" } });
check("content 有文本给模型读", (found.content?.[0]?.text ?? "").length > 0);
check("structuredContent 有 JSON 给程序用", typeof found.structuredContent?.total === "number",
  JSON.stringify(found.structuredContent));
console.log(dim(`      → structuredContent.total = ${found.structuredContent.total}（数字，不用正则抠）`));

const empty = await client.callTool({ name: "search_notes", arguments: { query: "量子力学" } });
check("搜不到是正常返回，不是 isError", !empty.isError, empty.content[0].text);

// ─────────────────────────────────────────────
step(4, "资源与模板（第 02 课）");

const stats = await client.readResource({ uri: "notes://stats" });
check("读静态资源", stats.contents[0].text.includes("共 4 条"));
console.log(dim(stats.contents[0].text.split("\n").map((l) => "      " + l).join("\n")));

const listed = (await client.listResources()).resources.filter((r) => r.uri.startsWith("notes://note/"));
check("模板的 list 回调让每条笔记可被 @ 提及", listed.length === 4);

const oneId = found.structuredContent.notes[0].id;
const one = await client.readResource({ uri: `notes://note/${oneId}` });
check("按模板读单条", JSON.parse(one.contents[0].text).id === oneId);

let resourceErrored = false;
try { await client.readResource({ uri: "notes://note/不存在" }); } catch { resourceErrored = true; }
check("读不存在的资源 = 协议错误（不是 isError）", resourceErrored);

// ─────────────────────────────────────────────
step(5, "提示词（第 03 课）");

const report = await client.getPrompt({ name: "weekly-report", arguments: { tone: "轻松" } });
check("weekly-report 现读了笔记内容", report.messages[0].content.text.includes("买菜"));
const todos = await client.getPrompt({ name: "extract-todos", arguments: {} });
check("extract-todos 有 few-shot 的 assistant 消息", todos.messages.some((m) => m.role === "assistant"));
check("extract-todos 嵌了资源", todos.messages.some((m) => m.content.type === "resource"));

// ─────────────────────────────────────────────
step(6, "危险操作：annotations + elicitation 双保险（第 01/07 课）");

let willConfirm = false;
client.setRequestHandler(ElicitRequestSchema, async (req) => {
  console.log(yellow(`   📨 ${req.params.message}`));
  console.log(green(`   👤 用户：${willConfirm ? "确认" : "取消"}`));
  return { action: "accept", content: { confirm: willConfirm } };
});

const bad = await client.callTool({ name: "delete_note", arguments: { id: "n没有这个" } });
check("删不存在的笔记 → isError 让模型自纠", bad.isError === true);

const cancelled = await client.callTool({ name: "delete_note", arguments: { id: oneId } });
check("用户取消 → 没删", cancelled.content[0].text.includes("取消"));

willConfirm = true;
const deleted = await client.callTool({ name: "delete_note", arguments: { id: oneId } });
check("用户确认 → 删掉了", deleted.content[0].text.includes("已删除"));

const after = await client.readResource({ uri: "notes://stats" });
check("统计资源同步更新", after.contents[0].text.includes("共 3 条"));

// ─────────────────────────────────────────────
step(7, "验收结果");

console.log("");
console.log(bold(passed === total ? green(`   🎉 ${passed}/${total} 全部通过`) : yellow(`   ${passed}/${total} 通过`)));
console.log("");
console.log(dim("   这个 main.js 本身就是一份**验收测试**。"));
console.log(dim("   写 MCP Server 时把它照抄一份，每加一个能力就加一条 check —— "));
console.log(dim("   比在 Claude Code 里手动点快十倍，还能进 CI。"));
console.log("");
tip("对照 LangChain 轨道第 24 课：那里给 Agent 写评测集，这里给 Server 写验收测试。同一个道理。");

await client.close();

// ─────────────────────────────────────────────
step(8, "接下来把它用起来");

console.log(dim("   本课的 Server 支持两种传输（第 06 课）："));
console.log(cyan(`      node lessons/09-capstone/server.js           # stdio，给 Claude Code`));
console.log(cyan(`      node lessons/09-capstone/server.js --http    # HTTP，给团队共用`));
console.log("");
console.log(dim("   接进 Claude Code（第 08 课）："));
console.log(cyan(`      claude mcp add rock-notes-pro -- node ${path.join(here, "server.js")}`));
console.log("");
console.log(dim("   然后在 Claude Code 里试试："));
console.log(dim(`      「帮我记一下：明天下午三点和张三对 Q3 目标」`));
console.log(dim(`      「我之前记过什么关于 RAG 的？」`));
console.log(dim(`      /mcp__rock-notes-pro__weekly-report`));

outro(
  [
    "一个及格的 Server：三原语齐全 + description 写清楚 + annotations 标对",
    "结构化输出给程序、文本给模型；空结果是正常返回，业务失败才 isError",
    "长任务发进度，危险操作用 elicitation 二次确认（并写好降级路径）",
    "同一份业务代码，stdio 和 HTTP 两种传输随便切",
    "给 Server 写验收测试 —— 比手动点快十倍，还能进 CI",
  ],
  "",
);
console.log("🎓 恭喜毕业！三条轨道的关系见 mcp/README.md 末尾。\n");
