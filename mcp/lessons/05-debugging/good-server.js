// ✅ 同一个 Server，日志写对了地方。
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

// ✅ stdout 是协议专用车道，stderr 才是你的日志车道。
const log = (...a) => console.error("[good-server]", ...a);
log("Server 启动啦！");

const server = new McpServer({ name: "good", version: "1.0.0" });

server.registerTool("ping", { description: "测试", inputSchema: {} }, async () => {
  log("有人调用了 ping");
  return { content: [{ type: "text", text: "pong" }] };
});

await server.connect(new StdioServerTransport());
