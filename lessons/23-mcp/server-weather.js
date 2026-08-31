// lessons/23-mcp/server-weather.js —— 一个「三行就写完」的天气 MCP Server
// 放在这里是为了演示：客户端可以同时连多个 server，工具会自动聚合。
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "toy-weather", version: "1.0.0" });

server.registerTool(
  "get_weather",
  {
    title: "查天气",
    description: "查询某个城市今天的天气（演示用的假数据）",
    inputSchema: { city: z.string().describe("城市名") },
  },
  async ({ city }) => ({
    content: [{ type: "text", text: `${city} 今天多云转晴，18~26℃，适合开窗通风。` }],
  }),
);

await server.connect(new StdioServerTransport());
