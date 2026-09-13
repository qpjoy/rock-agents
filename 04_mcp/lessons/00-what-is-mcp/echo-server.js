// 一个「什么都不会」的最小 MCP Server —— 只有一个 echo 工具。
// 本课要用它当靶子，看清楚客户端和它之间到底传了些什么。
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "echo-server", version: "1.0.0" });

server.registerTool(
  "echo",
  { description: "把你说的话原样回给你", inputSchema: { text: z.string() } },
  async ({ text }) => ({ content: [{ type: "text", text: `你说的是：${text}` }] }),
);

await server.connect(new StdioServerTransport());
