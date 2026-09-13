// 「石头笔记」MCP Server · v1 —— 只有工具
//
// 这个文件是一个**独立进程**。直接 `node server.js` 会看到它安静地等在那儿：
// 它在等标准输入里的 JSON-RPC 消息。这不是卡死，是正常的。
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readNotes, writeNotes } from "./store.js";

const server = new McpServer({ name: "rock-notes", version: "1.0.0" });

// ── 工具一：记一条笔记 ──────────────────────
server.registerTool(
  "add_note",
  {
    title: "记笔记",
    // ⚠️ description 不是注释，是**提示词**：模型全靠它判断该不该调这个工具。
    description:
      "把一条笔记存进「石头笔记」。适用于用户说「记一下」「帮我记下来」「备忘」的时候。" +
      "tags 用来分类，方便以后检索，没有就留空数组。",
    inputSchema: {
      title: z.string().describe("笔记标题，一句话概括"),
      content: z.string().describe("笔记正文"),
      tags: z.array(z.string()).default([]).describe("标签，如 [\"工作\", \"待办\"]"),
    },
  },
  async ({ title, content, tags }) => {
    const notes = await readNotes();
    const note = { id: `n${Date.now()}`, title, content, tags, createdAt: new Date().toISOString() };
    notes.push(note);
    await writeNotes(notes);
    return { content: [{ type: "text", text: `已记下《${title}》（id: ${note.id}）` }] };
  },
);

// ── 工具二：搜笔记 ──────────────────────────
server.registerTool(
  "search_notes",
  {
    title: "搜笔记",
    description: "在「石头笔记」里按关键词搜索。会同时匹配标题、正文和标签。回答用户「我之前记过什么」时用它。",
    inputSchema: {
      query: z.string().describe("搜索关键词"),
      limit: z.number().int().min(1).max(20).default(5).describe("最多返回几条"),
    },
  },
  async ({ query, limit }) => {
    const notes = await readNotes();
    const q = query.toLowerCase();
    const hits = notes.filter((n) =>
      `${n.title} ${n.content} ${n.tags.join(" ")}`.toLowerCase().includes(q),
    );
    if (hits.length === 0) {
      // ⚠️ 「没搜到」不是错误，是一个正常结果。别抛异常。
      return { content: [{ type: "text", text: `没有找到包含「${query}」的笔记。` }] };
    }
    return {
      content: [
        {
          type: "text",
          text: hits
            .slice(0, limit)
            .map((n) => `[${n.id}] ${n.title}（${n.tags.join("/") || "无标签"}）\n  ${n.content}`)
            .join("\n"),
        },
      ],
    };
  },
);

// ── 工具三：删笔记 ──────────────────────────
server.registerTool(
  "delete_note",
  {
    title: "删除笔记",
    description: "按 id 删除一条笔记。这是不可撤销的操作。",
    // annotations 是给客户端看的「元数据」：destructiveHint 会让 Claude Code 这类客户端
    // 在执行前弹出确认框。它不影响模型的判断，是给**人**的一道保险。
    annotations: { destructiveHint: true, idempotentHint: false },
    inputSchema: { id: z.string().describe("笔记 id，形如 n1700000000000") },
  },
  async ({ id }) => {
    const notes = await readNotes();
    const idx = notes.findIndex((n) => n.id === id);
    if (idx < 0) {
      // 业务失败 → isError: true，交给模型自己纠正（比如提示用户 id 不对）
      return { content: [{ type: "text", text: `没有 id 为 ${id} 的笔记。` }], isError: true };
    }
    const [gone] = notes.splice(idx, 1);
    await writeNotes(notes);
    return { content: [{ type: "text", text: `已删除《${gone.title}》。` }] };
  },
);

await server.connect(new StdioServerTransport());
