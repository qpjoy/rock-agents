// lessons/23-mcp/server-aftersales.js —— 一个「岩石智能」售后 MCP Server
//
// 这个文件是**独立进程**，不是被 import 的模块。它通过 stdio（标准输入输出）
// 和客户端说 JSON-RPC。你可以直接 `node server-aftersales.js` 启动它（然后它会安静地等输入）。
//
// MCP 三原语，这里三个都有：
//   Tools     —— 模型能调用的函数（有副作用/要计算）
//   Resources —— 只读数据，像 GET 一个 URI
//   Prompts   —— 可复用的提示词模板，由用户主动选用
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const ORDERS = {
  A1001: { product: "RK-810", status: "运输中", eta: "明天 14:00", price: 2699 },
  A1002: { product: "RK-800", status: "已签收", eta: "-", price: 1299 },
  A1003: { product: "RK-810 Pro", status: "已退款", eta: "-", price: 3599 },
};
const STOCK = { "RK-800": 128, "RK-810": 34, "RK-810 Pro": 0 };

const server = new McpServer({ name: "rock-aftersales", version: "1.0.0" });

// ── Tools ──────────────────────────────────
server.registerTool(
  "query_order",
  {
    title: "查询订单",
    description: "根据订单号查询订单的商品、状态、预计送达时间和金额",
    inputSchema: { orderId: z.string().describe("订单号，形如 A1001") },
  },
  async ({ orderId }) => {
    const o = ORDERS[orderId];
    return {
      content: [{ type: "text", text: o ? JSON.stringify({ orderId, ...o }) : `找不到订单 ${orderId}` }],
    };
  },
);

server.registerTool(
  "check_stock",
  {
    title: "查询库存",
    description: "查询某个型号当前的库存数量",
    inputSchema: { model: z.string().describe("产品型号，如 RK-810") },
  },
  async ({ model }) => {
    const n = STOCK[model];
    return {
      content: [{ type: "text", text: n === undefined ? `没有型号 ${model}` : `${model} 当前库存 ${n} 台` }],
    };
  },
);

// ── Resource ───────────────────────────────
// 资源是「只读数据」，客户端用 URI 去取。适合放：配置、文档、目录、日志。
server.registerResource(
  "product-catalog",
  "rock://catalog",
  { title: "产品目录", description: "全部在售型号与价格", mimeType: "application/json" },
  async (uri) => ({
    contents: [{ uri: uri.href, text: JSON.stringify({ "RK-800": 1299, "RK-810": 2699, "RK-810 Pro": 3599 }) }],
  }),
);

// 资源模板：URI 里可以带参数，一条模板顶一批资源
server.registerResource(
  "order-detail",
  new ResourceTemplate("rock://order/{orderId}", { list: undefined }),
  { title: "订单详情", description: "按订单号读取订单原始数据" },
  async (uri, { orderId }) => ({
    contents: [{ uri: uri.href, text: JSON.stringify(ORDERS[orderId] ?? { error: "not found" }) }],
  }),
);

// ── Prompt ─────────────────────────────────
// 提示词模板由**用户**主动选用（像 IDE 里的代码片段），不是模型自己决定调的。
server.registerPrompt(
  "complaint-reply",
  {
    title: "投诉回复模板",
    description: "生成一封安抚客户的投诉回复",
    argsSchema: { orderId: z.string(), issue: z.string() },
  },
  ({ orderId, issue }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `客户订单 ${orderId} 遇到问题：${issue}。请写一封 100 字以内的道歉信，` +
            `先共情、再说明处理方案、最后给补偿。语气真诚不套路。`,
        },
      },
    ],
  }),
);

await server.connect(new StdioServerTransport());
