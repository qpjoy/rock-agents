// 污染方式 ①：启动时往 stdout 打一行**完整的**日志（带换行）
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

console.log("Server 启动啦！"); // ⛔️ 写进了 stdout —— 协议专用车道

const server = new McpServer({ name: "dirty-line", version: "1.0.0" });
server.registerTool("ping", { description: "测试", inputSchema: {} },
  async () => ({ content: [{ type: "text", text: "pong" }] }));
await server.connect(new StdioServerTransport());
