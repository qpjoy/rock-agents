# 第 05 课 · ★ 自定义工具：把你的函数变成 Agent 的超能力 🧋

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 05`。先看输入和输出，再读原理与源码。


> 🧰 阶段二 · 工具与权限 ｜ 预计 30 分钟 ｜ `npm run lesson -- claude 05` / `python run.py 05` ｜ **全教程最重要的一课之一**

内置工具很强，但你的业务逻辑（查你的数据库、调你的 API、下你的订单）只有你自己有。这一课，你把**自己的函数**交给 Agent 调用。案例：**奶茶店点单机器人 🧋**。

## 你将学会

- 用 `@tool` / `tool()` 把一个普通函数变成 Agent 能调用的工具
- 用 `create_sdk_mcp_server` 把工具打包成「**进程内** MCP 服务器」
- `mcp__服务器__工具` 的命名规则，以及如何放行
- 彻底理解：**模型只负责「决定调用」，真正干活的永远是你的代码**

## 一、先破除一个误解

模型**不能**执行任何代码。所谓「模型调用工具」，真相是：

1. 你告诉模型：「你有个工具叫 `place_order`，参数长这样」。
2. 模型觉得需要时，**输出一段 JSON**：「我想调用 `place_order`，参数是 `{...}`」。
3. **SDK 收到后，去调用你注册的那个函数**，把返回值作为工具结果塞回对话。
4. 模型看到结果，继续思考……直到给出最终回答。

模型自始至终只是在**说话**，干活的一直是你的代码。这就是自定义工具的全部真相。

## 二、定义一个工具（三要素）

**JavaScript**（用 zod 描述参数）：
```js
import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const placeOrder = tool(
  "place_order",                              // name：模型点菜用的名字
  "下单：传入饮品列表，返回订单号和总价",       // description：模型靠它判断「何时用」
  { items: z.array(z.object({                 // inputSchema：参数结构
      name: z.string(), size: z.string(), qty: z.number(),
  })) },
  async ({ items }) => {                       // handler：真正干活的函数
    return { content: [{ type: "text", text: "订单 #1234，合计 ¥30" }] };
  },
);
```

**Python**（用 `@tool` 装饰器）：
```python
from claude_agent_sdk import tool

@tool("place_order", "下单：传入饮品列表(每项含 name/size/qty)，返回订单号和总价", {"items": list})
async def place_order(args):
    items = args["items"]
    return {"content": [{"type": "text", "text": "订单 #1234，合计 ¥30"}]}
```

> 三要素：**name**（点菜的名字）、**description**（模型靠它判断何时调用 —— 相当于工具的「简历」）、**schema**（参数结构）。返回值统一是 `{"content": [{"type": "text", "text": ...}]}`。

## 三、打包成「进程内 MCP 服务器」

**MCP**（Model Context Protocol）是工具的标准接口。`create_sdk_mcp_server` 把你的函数们包成一个**就在你程序进程里运行**的 MCP 服务器 —— 不用另起进程、不走网络，函数就是函数。

```js
const shop = createSdkMcpServer({ name: "milktea", version: "1.0.0", tools: [getMenu, placeOrder] });
```
```python
shop = create_sdk_mcp_server("milktea", tools=[get_menu, place_order])
```

## 四、注册 + 放行（命名规则很重要）

```js
options: {
  mcpServers: { milktea: shop },                                   // 注册（key 是服务器名）
  allowedTools: ["mcp__milktea__get_menu", "mcp__milktea__place_order"], // 放行
}
```

放行时的工具名 = **`mcp__<服务器key>__<工具名>`**。想一次放行整个服务器？用通配符 **`mcp__milktea__*`**。

## 五、跑起来你会看到

你说「来杯大杯珍珠奶茶和一杯芝士葡萄，一共多少钱？」，Agent 会**自己**：先调 `get_menu` 看价目 → 再调 `place_order` 下单 → 报给你订单号和总价。这两个工具，都是**你写的函数**。

## 六、练习题 📝

1. 加一个 `apply_coupon` 工具（满 30 减 5），让 Agent 自动用券。
2. 把 `place_order` 故意返回一个「某饮品缺货」的结果，观察 Agent 如何应对（它会看到工具结果并调整策略）。
3. 把 `allowedTools` 改成 `["mcp__milktea__*"]`，用通配符一次放行整个服务器。

---

👉 下一课：`npm run lesson -- claude 06` —— 连接**外部** MCP 服务器，给 Agent 装上浏览器、数据库等即插即用的能力。
