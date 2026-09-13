// 「天气台」Server —— 故意和 server-b 都提供一个叫 search 的工具
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "weather", version: "1.0.0" });

server.registerTool("search", { description: "搜索城市天气", inputSchema: { q: z.string() } },
  async ({ q }) => ({ content: [{ type: "text", text: `${q} today: 晴, 24℃` }] }));

server.registerTool("forecast", { description: "查未来三天预报", inputSchema: { city: z.string() } },
  async ({ city }) => ({ content: [{ type: "text", text: `${city}: 晴 / 多云 / 小雨` }] }));

server.registerTool("slow", { description: "一个故意很慢的工具，用来演示客户端超时", inputSchema: {} },
  async () => {
    await new Promise((r) => setTimeout(r, 3000));
    return { content: [{ type: "text", text: "终于好了" }] };
  });

await server.connect(new StdioServerTransport());
