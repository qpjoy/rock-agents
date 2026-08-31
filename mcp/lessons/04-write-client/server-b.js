// 「词典」Server —— 也提供一个叫 search 的工具，用来演示命名冲突
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "dictionary", version: "1.0.0" });

server.registerTool("search", { description: "查一个词的释义", inputSchema: { q: z.string() } },
  async ({ q }) => ({ content: [{ type: "text", text: `${q}：一个用来演示的词。` }] }));

await server.connect(new StdioServerTransport());
