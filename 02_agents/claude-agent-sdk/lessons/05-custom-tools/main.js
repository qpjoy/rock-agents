// 第 05 课 · ★ 自定义工具：奶茶店点单机器人（JS 版）
import { query, tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { MODEL, hasKey } from "../../lib/env.js";
import { printMessage } from "../../lib/trace.js";
import { banner, step, user, note, tip, outro, green, red } from "../../lib/pretty.js";

banner("🧋", "第 05 课 · 自定义工具：奶茶店点单机器人");

if (!hasKey()) {
  console.log(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 npm run lesson 00。"));
  process.exit(1);
}

// —— 你的业务数据（只有你有）——
const PRICES = { 珍珠奶茶: 12, 芝士葡萄: 18, 四季春: 8, 杨枝甘露: 20 };
const sizeAdd = (s) => (String(s).includes("大") ? 3 : 0);

// —— 工具 ①：查菜单（无参数）——
const getMenu = tool("get_menu", "查询本店的饮品菜单与单价（大杯 +¥3）", {}, async () => {
  const menu = Object.entries(PRICES)
    .map(([n, p]) => `${n} ¥${p}`)
    .join("，");
  return { content: [{ type: "text", text: `菜单：${menu}。规格：大杯/中杯，大杯加 ¥3。` }] };
});

// —— 工具 ②：下单（真正干活的是这个函数）——
const placeOrder = tool(
  "place_order",
  "下单：传入要买的饮品列表，返回订单号与总价",
  { items: z.array(z.object({ name: z.string(), size: z.string(), qty: z.number() })) },
  async ({ items }) => {
    let total = 0;
    const lines = [];
    for (const it of items) {
      const qty = it.qty ?? 1;
      const price = ((PRICES[it.name] ?? 0) + sizeAdd(it.size)) * qty;
      total += price;
      lines.push(`${qty}× ${it.size ?? ""}${it.name} = ¥${price}`);
    }
    const orderId = 1000 + Math.floor(Math.random() * 9000);
    return { content: [{ type: "text", text: `订单 #${orderId} 已下单：\n${lines.join("\n")}\n合计 ¥${total}` }] };
  },
);

step(1, "把两个函数打包成「进程内 MCP 服务器」");
const shop = createSdkMcpServer({ name: "milktea", version: "1.0.0", tools: [getMenu, placeOrder] });
note("工具：get_menu / place_order —— 都是上面你亲手写的函数。");

step(2, "让 Agent 自己看菜单、算账、下单");
const prompt = "我要一杯大杯珍珠奶茶和一杯中杯芝士葡萄，先告诉我菜单价格，再帮我下单，最后报订单号和总价。";
user(prompt);
console.log("");

for await (const message of query({
  prompt,
  options: {
    mcpServers: { milktea: shop }, // 注册
    allowedTools: ["mcp__milktea__get_menu", "mcp__milktea__place_order"], // 放行：mcp__<服务器>__<工具>
    settingSources: [],
    maxTurns: 12,
    model: MODEL,
  },
})) {
  printMessage(message);
  if ("result" in message) {
    console.log("");
    console.log(green("🏁 " + String(message.result)));
  }
}

tip("注意轨迹里的 🔧 mcp__milktea__place_order —— 模型只是「决定调用」，真正算账的是你的 JS 函数。");
outro(
  [
    "tool() 三要素：name / description / schema + 干活的 handler",
    "createSdkMcpServer 把函数打包成进程内 MCP 服务器",
    "放行名 = mcp__<服务器key>__<工具名>，通配符 mcp__milktea__*",
  ],
  "06",
);
