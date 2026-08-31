// 第 07 课的靶子 Server：结构化输出 / 进度通知 / 向用户提问
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "advanced", version: "1.0.0" });

// ① 结构化输出：除了给人看的 text，再给一份给程序用的 JSON
server.registerTool(
  "get_weather",
  {
    description: "查询城市天气",
    inputSchema: { city: z.string() },
    // outputSchema 一旦声明，SDK 会**校验**你的 structuredContent，对不上直接报错
    outputSchema: {
      city: z.string(),
      temp: z.number().describe("摄氏度"),
      desc: z.string(),
      advice: z.string(),
    },
  },
  async ({ city }) => {
    const data = { city, temp: 24, desc: "晴", advice: "适合出门" };
    return {
      // content 给模型读（也给不支持结构化输出的老客户端兜底）
      content: [{ type: "text", text: JSON.stringify(data) }],
      // structuredContent 给程序用：不用再去正则抠字符串
      structuredContent: data,
    };
  },
);

// ② 进度通知：长任务别让客户端干等
server.registerTool(
  "build_project",
  { description: "跑一个耗时的构建任务", inputSchema: {} },
  async (_args, extra) => {
    const steps = ["安装依赖", "编译", "打包", "上传"];
    for (let i = 0; i < steps.length; i++) {
      await new Promise((r) => setTimeout(r, 150));
      // ⚠️ 只有客户端在请求里带了 progressToken，才该发进度 —— 没带就别发。
      if (extra._meta?.progressToken !== undefined) {
        await extra.sendNotification({
          method: "notifications/progress",
          params: {
            progressToken: extra._meta.progressToken,
            progress: i + 1,
            total: steps.length,
            message: steps[i],
          },
        });
      }
    }
    return { content: [{ type: "text", text: "构建完成 ✅" }] };
  },
);

// ③ Elicitation：执行到一半，反过来问用户要信息
server.registerTool(
  "delete_workspace",
  { description: "删除整个工作区（危险）", inputSchema: { name: z.string() } },
  async ({ name }, extra) => {
    const answer = await extra.sendRequest(
      {
        method: "elicitation/create",
        params: {
          message: `真的要删除工作区「${name}」吗？此操作不可撤销。`,
          requestedSchema: {
            type: "object",
            properties: {
              confirm: { type: "boolean", title: "我确认删除" },
              reason: { type: "string", title: "删除原因（选填）" },
            },
            required: ["confirm"],
          },
        },
      },
      z.any(),
    );

    if (answer.action !== "accept" || !answer.content?.confirm) {
      return { content: [{ type: "text", text: `已取消删除（用户${answer.action === "accept" ? "未确认" : "拒绝了请求"}）` }] };
    }
    return { content: [{ type: "text", text: `工作区「${name}」已删除。原因：${answer.content.reason || "未填写"}` }] };
  },
);

await server.connect(new StdioServerTransport());
