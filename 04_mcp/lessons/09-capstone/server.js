// 🎓 毕业设计 · 「石头笔记 Pro」MCP Server
//
// 前 8 课的全部知识点，装在一个真能用的 Server 里：
//   第 01 课  工具三要素 / isError / annotations
//   第 02 课  资源 + URI 模板
//   第 03 课  提示词模板（含 few-shot、嵌入资源）
//   第 05 课  日志走 stderr
//   第 07 课  结构化输出 / 进度通知 / elicitation
//
// 启动：node server.js            （stdio，给 Claude Code 用）
//       node server.js --http     （HTTP，给团队共用）
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { readNotes, writeNotes } from "./store.js";

// 第 05 课：日志走 stderr，stdout 是协议专用车道
const log = (...a) => console.error("[rock-notes-pro]", ...a);

export function buildServer() {
  const server = new McpServer({ name: "rock-notes-pro", version: "1.0.0" });

  // ══ 工具 ═══════════════════════════════════
  server.registerTool(
    "add_note",
    {
      title: "记笔记",
      description:
        "把一条笔记存进「石头笔记」。用户说「记一下」「帮我记」「备忘」时用。" +
        "tags 用于分类检索；不确定就留空数组，别硬编。",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
      inputSchema: {
        title: z.string().describe("一句话概括的标题"),
        content: z.string().describe("笔记正文"),
        tags: z.array(z.string()).default([]).describe('标签，如 ["工作","待办"]'),
      },
    },
    async ({ title, content, tags }) => {
      const notes = await readNotes();
      const note = { id: `n${Date.now()}${notes.length}`, title, content, tags, createdAt: new Date().toISOString() };
      notes.push(note);
      await writeNotes(notes);
      log("add_note", note.id, title);
      return { content: [{ type: "text", text: `已记下《${title}》（${note.id}）` }] };
    },
  );

  // 第 07 课：结构化输出 —— 同时给模型一份文本、给程序一份 JSON
  server.registerTool(
    "search_notes",
    {
      title: "搜笔记",
      description: "按关键词搜索笔记，匹配标题、正文和标签。回答「我之前记过什么」时用它。",
      annotations: { readOnlyHint: true },
      inputSchema: { query: z.string().describe("搜索关键词"), limit: z.number().int().min(1).max(20).default(5) },
      outputSchema: {
        total: z.number(),
        notes: z.array(z.object({ id: z.string(), title: z.string(), tags: z.array(z.string()) })),
      },
    },
    async ({ query, limit }) => {
      const q = query.toLowerCase();
      const hits = (await readNotes()).filter((n) =>
        `${n.title} ${n.content} ${n.tags.join(" ")}`.toLowerCase().includes(q),
      );
      const picked = hits.slice(0, limit);
      const structured = { total: hits.length, notes: picked.map(({ id, title, tags }) => ({ id, title, tags })) };
      const text = picked.length
        ? picked.map((n) => `[${n.id}] ${n.title}（${n.tags.join("/") || "无标签"}）\n  ${n.content}`).join("\n")
        : `没有找到包含「${query}」的笔记。`; // 空结果是正常返回，不是错误
      return { content: [{ type: "text", text }], structuredContent: structured };
    },
  );

  // 第 07 课：进度通知 —— 长任务别让客户端干等
  server.registerTool(
    "import_notes",
    {
      title: "批量导入",
      description: "一次导入多条笔记（每行一条，格式「标题|正文|标签1,标签2」）",
      inputSchema: { text: z.string().describe("多行文本，每行一条笔记") },
    },
    async ({ text }, extra) => {
      const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
      const notes = await readNotes();
      for (let i = 0; i < lines.length; i++) {
        const [title, content = "", tagStr = ""] = lines[i].split("|");
        notes.push({
          id: `n${Date.now()}${notes.length}`,
          title: title.trim(),
          content: content.trim(),
          tags: tagStr.split(",").map((t) => t.trim()).filter(Boolean),
          createdAt: new Date().toISOString(),
        });
        await new Promise((r) => setTimeout(r, 60)); // 假装很慢
        if (extra._meta?.progressToken !== undefined) {
          await extra.sendNotification({
            method: "notifications/progress",
            params: { progressToken: extra._meta.progressToken, progress: i + 1, total: lines.length, message: title.trim() },
          });
        }
      }
      await writeNotes(notes);
      return { content: [{ type: "text", text: `导入完成，共 ${lines.length} 条` }] };
    },
  );

  // 第 01 课 annotations + 第 07 课 elicitation：危险操作双保险
  server.registerTool(
    "delete_note",
    {
      title: "删除笔记",
      description:
        "按 id 永久删除一条笔记，不可撤销。id 必须是 search_notes 或资源列表里真实存在的那个，" +
        "不要凭标题猜 id —— 拿不准就先 search_notes 查一次。",
      annotations: { destructiveHint: true, idempotentHint: false },
      inputSchema: { id: z.string() },
    },
    async ({ id }, extra) => {
      const notes = await readNotes();
      const note = notes.find((n) => n.id === id);
      if (!note) {
        // 业务失败 → isError，让模型自己纠正（先 search 拿正确 id）
        return { content: [{ type: "text", text: `没有 id 为 ${id} 的笔记。可以先用 search_notes 查一下。` }], isError: true };
      }

      // 客户端支持 elicitation 的话，问一句；不支持就直接删（降级路径）
      const canAsk = extra.sendRequest && server.server.getClientCapabilities?.()?.elicitation;
      if (canAsk) {
        const ans = await extra.sendRequest(
          {
            method: "elicitation/create",
            params: {
              message: `确认删除《${note.title}》吗？不可撤销。`,
              requestedSchema: { type: "object", properties: { confirm: { type: "boolean", title: "确认删除" } }, required: ["confirm"] },
            },
          },
          z.any(),
        );
        if (ans.action !== "accept" || !ans.content?.confirm) {
          return { content: [{ type: "text", text: "已取消删除。" }] };
        }
      }

      notes.splice(notes.indexOf(note), 1);
      await writeNotes(notes);
      log("delete_note", id);
      return { content: [{ type: "text", text: `已删除《${note.title}》。` }] };
    },
  );

  // ══ 资源（第 02 课）═════════════════════════
  server.registerResource(
    "stats", "notes://stats",
    { title: "笔记统计", description: "总数与标签分布", mimeType: "text/plain" },
    async (uri) => {
      const notes = await readNotes();
      const tags = {};
      for (const n of notes) for (const t of n.tags) tags[t] = (tags[t] ?? 0) + 1;
      const text = [`共 ${notes.length} 条笔记`, ...Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([t, c]) => `  #${t}: ${c}`)].join("\n");
      return { contents: [{ uri: uri.href, mimeType: "text/plain", text }] };
    },
  );

  server.registerResource(
    "one-note",
    new ResourceTemplate("notes://note/{id}", {
      list: async () => ({
        resources: (await readNotes()).map((n) => ({ uri: `notes://note/${n.id}`, name: n.title, mimeType: "application/json" })),
      }),
    }),
    { title: "单条笔记", description: "按 id 读取原始数据" },
    async (uri, { id }) => {
      const note = (await readNotes()).find((n) => n.id === id);
      if (!note) throw new Error(`没有 id 为 ${id} 的笔记`); // 资源读不到 = 协议错误
      return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(note, null, 2) }] };
    },
  );

  // ══ 提示词（第 03 课）═══════════════════════
  server.registerPrompt(
    "weekly-report",
    { title: "生成周报", description: "把笔记整理成一份周报", argsSchema: { tone: z.enum(["正式", "轻松"]) } },
    async ({ tone }) => {
      const notes = await readNotes();
      const listing = notes.map((n) => `- 【${n.tags.join("/") || "未分类"}】${n.title}：${n.content}`).join("\n");
      return {
        messages: [{
          role: "user",
          content: { type: "text", text: `把下面的笔记整理成一份${tone}风格的周报，按主题归类、突出进展和待办、300 字内。\n\n${listing}` },
        }],
      };
    },
  );

  server.registerPrompt(
    "extract-todos",
    { title: "提取待办", description: "把笔记里的待办挑成清单", argsSchema: {} },
    async () => {
      const notes = await readNotes();
      return {
        messages: [
          { role: "user", content: { type: "text", text: "从笔记里提取待办，输出 Markdown 清单。示例：" } },
          { role: "assistant", content: { type: "text", text: "- [ ] 买西红柿、鸡蛋（来源：《买菜》）" } }, // few-shot
          { role: "user", content: { type: "resource", resource: { uri: "notes://all", mimeType: "application/json", text: JSON.stringify(notes, null, 2) } } },
        ],
      };
    },
  );

  return server;
}

// ══ 两种传输（第 06 课）══════════════════════
if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes("--http")) {
    const port = Number(process.env.PORT ?? 8932);
    const sessions = new Map();
    http.createServer(async (req, res) => {
      if (!req.url.startsWith("/mcp")) return res.writeHead(404).end();
      let transport = sessions.get(req.headers["mcp-session-id"]);
      if (!transport) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => sessions.set(id, transport),
        });
        transport.onclose = () => sessions.delete(transport.sessionId);
        await buildServer().connect(transport);
      }
      let body;
      if (req.method === "POST") {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
      }
      await transport.handleRequest(req, res, body);
    }).listen(port, "127.0.0.1", () => log(`HTTP 模式：http://127.0.0.1:${port}/mcp`));
  } else {
    log("stdio 模式启动");
    await buildServer().connect(new StdioServerTransport());
  }
}
