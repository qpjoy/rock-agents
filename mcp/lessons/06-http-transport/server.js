// 「石头笔记」MCP Server · HTTP 版
//
// 和 stdio 版的区别只有最后几行：换一个 Transport，套一个 HTTP 服务器。
// 业务代码（工具、资源、提示词）**一行都不用改** —— 这就是分层的价值。
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import http from "node:http";
import { randomUUID } from "node:crypto";

export function createServer() {
  const server = new McpServer({ name: "rock-notes-http", version: "1.0.0" });
  const notes = [];

  server.registerTool(
    "add_note",
    { description: "记一条笔记", inputSchema: { title: z.string(), content: z.string() } },
    async ({ title, content }) => {
      notes.push({ title, content });
      return { content: [{ type: "text", text: `已记下《${title}》，当前共 ${notes.length} 条` }] };
    },
  );

  server.registerTool("count_notes", { description: "统计笔记数量", inputSchema: {} },
    async () => ({ content: [{ type: "text", text: `共 ${notes.length} 条笔记` }] }));

  return server;
}

/** 起一个 HTTP 服务，返回 { url, close } */
export async function startHttpServer(port = 0) {
  // 每个会话一个 transport —— HTTP 是无状态的，得靠 session id 把多次请求串成一个会话
  const sessions = new Map();

  const httpServer = http.createServer(async (req, res) => {
    if (!req.url.startsWith("/mcp")) {
      res.writeHead(404).end();
      return;
    }
    // ⚠️ 安全：绑定 localhost 之外时必须校验 Origin，防 DNS rebinding 攻击
    const sessionId = req.headers["mcp-session-id"];
    let transport = sessions.get(sessionId);

    if (!transport) {
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => sessions.set(id, transport),
      });
      transport.onclose = () => sessions.delete(transport.sessionId);
      await createServer().connect(transport);
    }

    // 读请求体（POST 的 JSON-RPC 消息）
    let body;
    if (req.method === "POST") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    }
    await transport.handleRequest(req, res, body);
  });

  await new Promise((r) => httpServer.listen(port, "127.0.0.1", r));
  const url = `http://127.0.0.1:${httpServer.address().port}/mcp`;
  return { url, close: () => new Promise((r) => httpServer.close(r)) };
}

// 直接 `node server.js` 就当独立服务跑起来
if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startHttpServer(Number(process.env.PORT ?? 8931));
  console.error(`MCP HTTP Server 已启动：${url}`);
}
