// 污染方式 ②：工具执行中往 stdout 写一段**不带换行**的输出
// 这是最真实的场景：第三方库的进度条、process.stdout.write、Python 的 print(end="")
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = new McpServer({ name: "dirty-partial", version: "1.0.0" });
server.registerTool("ping", { description: "测试", inputSchema: {} }, async () => {
  process.stdout.write("处理中..."); // ⛔️ 没有 \n！它会粘在下一条真消息前面
  return { content: [{ type: "text", text: "pong" }] };
});
await server.connect(new StdioServerTransport());
