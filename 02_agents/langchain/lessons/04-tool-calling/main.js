// 第 04 课 · 手写工具调用循环：骰子仙人 🎲
// ★ 全教程最重要的一课：写完这个 while 循环，Agent 对你再无秘密。
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, toolCall, toolResult, outro, dim, yellow } from "../../../../lib/pretty.js";

banner("🎲", "第 04 课 · 手写工具调用循环：骰子仙人");

// ─────────────────────────────────────────────
step(1, "定义工具：name + description + schema + 函数体");

const rollDice = tool(
  async ({ sides }) => {
    const n = 1 + Math.floor(Math.random() * sides);
    return String(n); // 工具返回值必须是字符串（或可序列化内容），它会变成一条 tool 消息
  },
  {
    name: "roll_dice",
    description: "掷一个骰子，返回 1 到 sides 之间的随机整数",
    schema: z.object({ sides: z.number().describe("骰子的面数，例如 6 或 20") }),
  },
);

const getTime = tool(async () => new Date().toLocaleString("zh-CN"), {
  name: "get_time",
  description: "获取当前的日期和时间",
  schema: z.object({}), // 无参数的工具
});

const tools = [rollDice, getTime];
const toolsByName = Object.fromEntries(tools.map((t) => [t.name, t]));
console.log(dim("   已定义工具: roll_dice(sides), get_time()"));
tip("模型没有时钟也没有随机数 —— 这两个工具恰好补上它天生的短板。");

// ─────────────────────────────────────────────
step(2, "bindTools：把工具的「说明书」交给模型");
const model = getModel({ temperature: 0 }).bindTools(tools);
tip("bindTools 只是把工具的 JSON Schema 附在请求里，模型并不能执行它们 —— 执行的是下面这个循环。");

// ─────────────────────────────────────────────
step(3, "Agent 的心脏：手写 while 循环");

const question = "现在几点了？另外帮我掷两个 20 面骰，告诉我总和是多少。";
user(question);
console.log("");

const messages = [
  { role: "system", content: "你是骰子仙人，说话仙风道骨但简洁。需要随机数或时间时必须使用工具。" },
  { role: "user", content: question },
];

let round = 0;
while (true) {
  round++;
  console.log(yellow(`   ┌─ 循环第 ${round} 轮：把 ${messages.length} 条消息发给模型…`));

  const res = await model.invoke(messages);
  messages.push(res); // ① 模型的回复（含工具调用请求）必须留在历史里

  if (!res.tool_calls || res.tool_calls.length === 0) {
    // ② 模型不再要求调用工具 —— 任务完成，退出循环
    console.log(yellow("   └─ 模型没有再要求调用工具 → 循环结束\n"));
    ai(res.content);
    break;
  }

  // ③ 模型要求调用工具（注意：可能一次要求调多个！）
  for (const call of res.tool_calls) {
    toolCall(call.name, call.args);
    const result = await toolsByName[call.name].invoke(call); // ④ 真正执行的是我们的代码
    toolResult(result.content);
    messages.push(result); // ⑤ 把结果（ToolMessage）塞回对话，模型下一轮就能看到
  }
  console.log(yellow("   └─ 工具结果已塞回消息列表，进入下一轮\n"));
}

tip("回看输出：模型全程只是在「说」要调什么工具，真正执行的每一步都是这个循环 —— 这就是 Agent 的全部真相。");

outro(
  [
    "tool() 三要素：name / description / schema",
    "bindTools 只是递说明书，执行工具的永远是你的代码",
    "while + tool_calls + 塞回结果 = 一切 Agent 框架的心脏",
  ],
  "05",
);
