// 第 03 课 · 提示词 Prompts：把最好的那版提示词变成一键复用 📝
import { fileURLToPath } from "node:url";
import path from "node:path";
import { rm } from "node:fs/promises";
import { connectToServer } from "../../lib/mcpclient.js";
import { banner, step, tip, outro, dim, cyan, green, yellow, bold } from "../../lib/pretty.js";

banner("📝", "第 03 课 · 提示词 Prompts：把最好的那版提示词变成一键复用");

const here = path.dirname(fileURLToPath(import.meta.url));
await rm(path.join(here, "data"), { recursive: true, force: true });

const client = await connectToServer(path.join(here, "server.js"));

for (const n of [
  { title: "买菜", content: "西红柿、鸡蛋、一把小葱。周末去。", tags: ["生活", "待办"] },
  { title: "MCP 调研", content: "看完了三原语，下周试着自己写一个 server。", tags: ["工作", "待办"] },
  { title: "会议纪要", content: "Q3 目标定了三个，我负责第二个。", tags: ["工作"] },
]) await client.callTool({ name: "add_note", arguments: n });

// ─────────────────────────────────────────────
step(1, "Prompt 是给「用户」用的，不是给模型用的");

console.log(dim("   这是三原语里最容易被忽略的一个，因为它不参与 Agent 的自动循环。"));
console.log("");
console.log(cyan("     Tools     模型自己决定调不调  → 自动"));
console.log(cyan("     Resources 应用决定读不读      → 自动"));
console.log(yellow("     Prompts   用户主动挑一个用    → 手动 ⭐"));
console.log("");
console.log(dim("   在 Claude Code 里，Server 提供的 prompt 会变成一条**斜杠命令**："));
console.log(dim("      /mcp__rock-notes__weekly-report"));
console.log("");
tip("它的价值：把「团队里写得最好的那版提示词」变成所有人都能一键复用的东西，而不是散落在各人的收藏夹里。");

// ─────────────────────────────────────────────
step(2, "列出这个 Server 提供了哪些模板");

const { prompts } = await client.listPrompts();
for (const p of prompts) {
  const args = (p.arguments ?? []).map((a) => `${a.name}${a.required ? "" : "?"}`).join(", ");
  console.log(cyan(`   • ${bold(p.name)}(${args})  ${dim(p.description ?? "")}`));
}

// ─────────────────────────────────────────────
step(3, "Prompt 不是死模板，是一个能现算的函数");

const report = await client.getPrompt({ name: "weekly-report", arguments: { tone: "轻松" } });
console.log(dim(`   getPrompt("weekly-report", { tone: "轻松" }) → ${report.messages.length} 条消息`));
console.log("");
console.log(green("   拿到的第一条消息："));
for (const line of report.messages[0].content.text.split("\n")) console.log(dim(`      ${line}`));
console.log("");
tip("注意：笔记内容是**回调里现读的**。Prompt 的回调可以查数据库、拼上下文、算日期 —— 它是函数，不是字符串。");

// ─────────────────────────────────────────────
step(4, "多条消息：用 assistant 消息给模型打样");

const todos = await client.getPrompt({ name: "extract-todos", arguments: {} });
console.log(dim(`   extract-todos → ${todos.messages.length} 条消息：`));
for (const m of todos.messages) {
  const text = m.content.text ?? "(非文本)";
  console.log(`      ${m.role === "user" ? green("user     ") : yellow("assistant")} ${dim(text.replace(/\n/g, " ").slice(0, 70))}…`);
}
console.log("");
console.log(dim("   中间那条预置的 assistant 消息就是 **few-shot**：直接把输出格式钉死，"));
console.log(dim("   比在提示词里写十行「请输出 Markdown 清单」管用得多。"));

// ─────────────────────────────────────────────
step(5, "把资源直接嵌进消息里");

const review = await client.getPrompt({ name: "review-notes", arguments: {} });
const first = review.messages[0].content;
console.log(dim(`   第一条消息的 content.type = ${bold(first.type)}`));
console.log(dim(`   它带着一份资源：${first.resource.uri}（${first.resource.mimeType}）`));
console.log(dim(`   内容前 60 字：${first.resource.text.replace(/\s+/g, " ").slice(0, 60)}…`));
console.log("");
console.log(dim("   content.type 除了 \"text\"，还可以是 \"resource\" 和 \"image\"。"));
console.log(dim("   把资源嵌进 prompt = 「这条命令自带它需要的全部上下文」，用户不用先手动 @ 一堆文件。"));

// ─────────────────────────────────────────────
step(6, "拿到 messages 之后呢？");

console.log(dim("   getPrompt 返回的就是一组标准的对话消息。接下来完全由客户端决定："));
console.log(dim("     • Claude Code：把它填进输入框，用户可以再改改再发"));
console.log(dim("     • 你的程序：直接丢给模型 API"));
console.log("");
console.log(dim("   注意 MCP 在这里的分工：**Server 只负责生成提示词，不负责调模型。**"));
console.log(dim("   Server 里通常连模型 API key 都没有 —— 它是个纯粹的「能力提供方」。"));

await client.close();

outro(
  [
    "Prompts 由用户主动选用，在 Claude Code 里表现为斜杠命令",
    "Prompt 的回调是个函数：能查库、能拼上下文、能算日期，不是死字符串",
    "预置 assistant 消息 = few-shot，钉死输出格式最有效的一招",
    "content.type 可以是 text / resource / image，资源能直接嵌进消息",
    "Server 只生成提示词，不调模型 —— 它是能力提供方，不是应用",
  ],
  "04",
);
