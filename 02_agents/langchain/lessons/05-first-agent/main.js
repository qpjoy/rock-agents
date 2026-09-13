// 第 05 课 · 第一个真正的 Agent：全能小助手 🤖
import { createAgent } from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, toolCall, toolResult, outro, dim } from "../../../../lib/pretty.js";

banner("🤖", "第 05 课 · 第一个真正的 Agent");

// ─────────────────────────────────────────────
step(1, "准备三个工具（你已经很熟了）");

const calculator = tool(
  async ({ expression }) => {
    // 教学用的简易计算器：只允许数字和四则运算符，避免执行任意代码
    if (!/^[\d\s+\-*/().%]+$/.test(expression)) return "错误：只支持四则运算表达式";
    try {
      return String(new Function(`return (${expression})`)());
    } catch {
      return "错误：表达式无法计算";
    }
  },
  {
    name: "calculator",
    description: "计算一个四则运算表达式的结果，例如 (3+5)*7",
    schema: z.object({ expression: z.string().describe("合法的数学表达式") }),
  },
);

const rollDice = tool(async ({ sides }) => String(1 + Math.floor(Math.random() * sides)), {
  name: "roll_dice",
  description: "掷一个骰子，返回 1 到 sides 之间的随机整数",
  schema: z.object({ sides: z.number().describe("骰子面数") }),
});

const getTime = tool(async () => new Date().toLocaleString("zh-CN"), {
  name: "get_time",
  description: "获取当前日期和时间",
  schema: z.object({}),
});

console.log(dim("   工具箱: calculator / roll_dice / get_time"));

// ─────────────────────────────────────────────
step(2, "createAgent：一行创建 Agent（内核 = 你第 04 课手写的循环）");

const agent = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [calculator, rollDice, getTime],
  systemPrompt:
    "你是「全能小助手」，靠谱又幽默。凡是涉及计算、随机、时间的问题必须用工具，不许口算。回答简洁。",
});
tip("createAgent 返回的其实是一个编译好的 LangGraph 图 —— 第 09 课你会亲手画这种图。");

// ─────────────────────────────────────────────
step(3, "看它自主规划：一个问题，多次工具调用");

const question = "帮我算 (3+5)*7 等于几；然后掷一个 6 面骰；如果骰子点数是偶数，就告诉我现在几点。";
user(question);
console.log("");

const result = await agent.invoke({
  messages: [{ role: "user", content: question }],
});

// result.messages 是完整轨迹：human → ai(要调工具) → tool(结果) → ... → ai(最终回答)
console.log(dim("   —— Agent 的完整行动轨迹 ——"));
for (const msg of result.messages) {
  const type = msg.getType?.() ?? msg.role;
  if (type === "human") continue;
  if (type === "ai" && msg.tool_calls?.length) {
    for (const c of msg.tool_calls) toolCall(c.name, c.args);
  } else if (type === "tool") {
    toolResult(msg.content);
  } else if (type === "ai") {
    console.log("");
    ai(msg.content);
  }
}

tip("注意「如果是偶数才查时间」—— 这个分支判断是模型临场做的，代码里没有任何 if。这就是 Agent 与传统程序的分水岭。");

outro(
  [
    "createAgent({ model, tools, systemPrompt }) 一行造 Agent",
    "输入输出都是 { messages: [...] }，最终答案在 messages.at(-1)",
    "ReAct：想→做→看 循环，路径由模型临场规划",
  ],
  "06",
);
