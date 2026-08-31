// 「石头笔记」MCP Server · v3 —— 加上提示词模板（Prompts）
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readNotes, writeNotes } from "./store.js";

const server = new McpServer({ name: "rock-notes", version: "3.0.0" });

server.registerTool(
  "add_note",
  {
    description: "把一条笔记存进「石头笔记」",
    inputSchema: { title: z.string(), content: z.string(), tags: z.array(z.string()).default([]) },
  },
  async ({ title, content, tags }) => {
    const notes = await readNotes();
    notes.push({ id: `n${Date.now()}`, title, content, tags, createdAt: new Date().toISOString() });
    await writeNotes(notes);
    return { content: [{ type: "text", text: `已记下《${title}》` }] };
  },
);

server.registerResource(
  "all-notes",
  "notes://all",
  { title: "全部笔记", mimeType: "application/json" },
  async (uri) => ({ contents: [{ uri: uri.href, text: JSON.stringify(await readNotes(), null, 2) }] }),
);

// ── Prompt 一：最简单的形式，一条 user 消息 ──
// Prompt 由**用户**主动选用。在 Claude Code 里，它会变成一条斜杠命令。
server.registerPrompt(
  "weekly-report",
  {
    title: "生成周报",
    description: "把本周的笔记整理成一份周报",
    argsSchema: {
      tone: z.enum(["正式", "轻松"]).describe("周报的语气"),
    },
  },
  async ({ tone }) => {
    // Prompt 的回调可以做任何事 —— 包括去读数据、拼上下文。
    // 这一点很关键：Prompt 不是一段死模板，是一个**能现算的函数**。
    const notes = await readNotes();
    const list = notes.map((n) => `- 【${n.tags.join("/") || "未分类"}】${n.title}：${n.content}`).join("\n");
    return {
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `下面是我这周记的全部笔记，请整理成一份${tone}风格的周报。\n` +
              `要求：按主题归类、突出进展和待办、控制在 300 字内。\n\n${list}`,
          },
        },
      ],
    };
  },
);

// ── Prompt 二：多条消息，用 assistant 消息给模型「打样」──
server.registerPrompt(
  "extract-todos",
  {
    title: "提取待办",
    description: "从笔记里把所有待办事项挑出来，输出成清单",
    argsSchema: {},
  },
  async () => {
    const notes = await readNotes();
    return {
      messages: [
        { role: "user", content: { type: "text", text: "从笔记里提取待办，输出 Markdown 清单，每条一行。示例：" } },
        // 预置一轮 assistant 回复 = few-shot，直接把输出格式钉死
        { role: "assistant", content: { type: "text", text: "- [ ] 买西红柿、鸡蛋（来源：《买菜》）" } },
        { role: "user", content: { type: "text", text: `明白了，请按这个格式处理下面的笔记：\n\n${JSON.stringify(notes, null, 2)}` } },
      ],
    };
  },
);

// ── Prompt 三：把资源直接嵌进消息里 ──
// content.type 除了 "text"，还可以是 "resource" —— 把 Server 自己的资源塞进对话。
server.registerPrompt(
  "review-notes",
  {
    title: "审阅笔记",
    description: "让模型通读全部笔记并提出改进建议（演示把资源嵌进 prompt）",
    argsSchema: {},
  },
  async () => {
    const notes = await readNotes();
    return {
      messages: [
        {
          role: "user",
          content: {
            type: "resource", // ← 不是 text，是一份资源
            resource: {
              uri: "notes://all",
              mimeType: "application/json",
              text: JSON.stringify(notes, null, 2),
            },
          },
        },
        { role: "user", content: { type: "text", text: "通读上面这些笔记，指出哪些记得太潦草、以后自己会看不懂。" } },
      ],
    };
  },
);

await server.connect(new StdioServerTransport());
