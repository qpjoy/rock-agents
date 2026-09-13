// 「石头笔记」MCP Server · v2 —— 加上资源（Resources）
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readNotes, writeNotes } from "./store.js";

const server = new McpServer({ name: "rock-notes", version: "2.0.0" });

server.registerTool(
  "add_note",
  {
    description: "把一条笔记存进「石头笔记」。用户说「记一下」「备忘」时用。",
    inputSchema: {
      title: z.string().describe("笔记标题"),
      content: z.string().describe("笔记正文"),
      tags: z.array(z.string()).default([]).describe("标签"),
    },
  },
  async ({ title, content, tags }) => {
    const notes = await readNotes();
    notes.push({ id: `n${Date.now()}`, title, content, tags, createdAt: new Date().toISOString() });
    await writeNotes(notes);
    return { content: [{ type: "text", text: `已记下《${title}》` }] };
  },
);

// ── 静态资源：一个固定 URI ────────────────────
// 资源是「只读数据」，由**应用**决定什么时候读，不是模型。
server.registerResource(
  "all-notes",
  "notes://all",
  { title: "全部笔记", description: "当前笔记本里的所有笔记（JSON 数组）", mimeType: "application/json" },
  async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(await readNotes(), null, 2) }],
  }),
);

server.registerResource(
  "stats",
  "notes://stats",
  { title: "笔记统计", description: "笔记数量与标签分布", mimeType: "text/plain" },
  async (uri) => {
    const notes = await readNotes();
    const tags = {};
    for (const n of notes) for (const t of n.tags) tags[t] = (tags[t] ?? 0) + 1;
    const text = [`共 ${notes.length} 条笔记`, ...Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([t, c]) => `  #${t}: ${c} 条`)].join("\n");
    return { contents: [{ uri: uri.href, mimeType: "text/plain", text }] };
  },
);

// ── 资源模板：URI 里带参数，一条模板顶一批资源 ──
// ResourceTemplate 的第二个参数里可以给 list（枚举这个模板下有哪些具体资源）
// 和 complete（URI 参数的自动补全候选）。这里演示 list。
server.registerResource(
  "one-note",
  new ResourceTemplate("notes://note/{id}", {
    list: async () => {
      const notes = await readNotes();
      return { resources: notes.map((n) => ({ uri: `notes://note/${n.id}`, name: n.title, mimeType: "application/json" })) };
    },
  }),
  { title: "单条笔记", description: "按 id 读取一条笔记的原始数据" },
  async (uri, { id }) => {
    const note = (await readNotes()).find((n) => n.id === id);
    if (!note) throw new Error(`没有 id 为 ${id} 的笔记`); // 资源读不到 = 协议错误，不是 isError
    return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(note, null, 2) }] };
  },
);

server.registerResource(
  "by-tag",
  new ResourceTemplate("notes://tag/{tag}", { list: undefined }),
  { title: "按标签筛选", description: "读取某个标签下的全部笔记" },
  async (uri, { tag }) => {
    const hits = (await readNotes()).filter((n) => n.tags.includes(decodeURIComponent(tag)));
    return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(hits, null, 2) }] };
  },
);

await server.connect(new StdioServerTransport());
