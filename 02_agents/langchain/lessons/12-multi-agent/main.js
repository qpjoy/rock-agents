// 第 12 课 · 多智能体：创业小分队 👥
// Supervisor 模式：主管 Agent 通过「把子 Agent 包装成工具」来调度专家们。
import { createAgent } from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, toolCall, outro, dim, cyan } from "../../../../lib/pretty.js";

banner("👥", "第 12 课 · 多智能体：创业小分队");

// ─────────────────────────────────────────────
step(1, "组建专家：研究员 & 文案（各有各的人设和工具）");

// 研究员的工具：市场情报库（教学用假数据）
const marketData = tool(
  async ({ keyword }) => {
    const db = {
      火锅: "2025年火锅市场规模约6000亿元，年轻客群偏好『社交型就餐』，人均消费80-120元，差异化主题店增速最快。",
      咖啡: "咖啡市场竞争白热化，9.9元价格战持续，精品化与平价化两极分化。",
      奶茶: "新茶饮进入存量竞争，联名营销是主要获客手段，健康化（低糖/真果）是新趋势。",
    };
    const hit = Object.keys(db).find((k) => keyword.includes(k));
    return hit ? db[hit] : "情报库暂无该关键词数据，请基于常识谨慎推断。";
  },
  {
    name: "market_data",
    description: "查询某个行业关键词的市场情报",
    schema: z.object({ keyword: z.string().describe("行业关键词，如「火锅」") }),
  },
);

const researcher = createAgent({
  model: getModel({ temperature: 0 }), // 研究员：冷静客观
  tools: [marketData],
  systemPrompt: "你是严谨的市场研究员。先查 market_data，再输出 3 条要点式调研结论，只讲事实和数据。",
});

const writer = createAgent({
  model: getModel({ temperature: 1.1 }), // 文案：热情奔放
  tools: [],
  systemPrompt: "你是才华横溢的广告文案。根据给到的素材写作，风格活泼有网感，善用比喻和梗。",
});

console.log(dim("   🔬 researcher: 低温模型 + market_data 工具，人设「只讲事实」"));
console.log(dim("   ✍️ writer:     高温模型 + 无工具，人设「放飞创意」"));

// ─────────────────────────────────────────────
step(2, "把子 Agent 包装成工具 —— 多智能体的胶水");

const askResearcher = tool(
  async ({ task }) => {
    console.log(cyan(`\n      ┌─[主管 → 研究员] ${task.slice(0, 40)}…`));
    const res = await researcher.invoke({ messages: [{ role: "user", content: task }] });
    const answer = res.messages.at(-1).content;
    console.log(cyan(`      └─[研究员完成] ${String(answer).slice(0, 40)}…`));
    return answer;
  },
  {
    name: "ask_researcher",
    description: "把市场调研类任务交给研究员，返回要点式调研结论",
    schema: z.object({ task: z.string().describe("清晰的调研任务描述") }),
  },
);

const askWriter = tool(
  async ({ task }) => {
    console.log(cyan(`\n      ┌─[主管 → 文案] ${task.slice(0, 40)}…`));
    const res = await writer.invoke({ messages: [{ role: "user", content: task }] });
    const answer = res.messages.at(-1).content;
    console.log(cyan(`      └─[文案完成] ${String(answer).slice(0, 40)}…`));
    return answer;
  },
  {
    name: "ask_writer",
    description: "把文案创作任务交给广告文案，把调研素材一并写进 task 里",
    schema: z.object({ task: z.string().describe("创作任务 + 可参考的素材") }),
  },
);

tip("子 Agent 也有 invoke → 包成 tool → 主管调用它和调用计算器没有任何区别。没有新魔法，只有旧积木的新搭法。");

// ─────────────────────────────────────────────
step(3, "任命主管，下达任务");

const supervisor = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [askResearcher, askWriter],
  systemPrompt:
    "你是项目主管，自己不做具体执行。收到任务后：先拆解，调研类交给 ask_researcher，" +
    "创作类交给 ask_writer（记得把调研结论作为素材传给文案）。最后把成果汇总交付，注明分工。",
});

const mission = "我们要开一家岩石主题火锅店「石头记火锅」，帮我做一份简短的开业宣传方案：要有市场依据 + 一句主打广告语 + 一段开业文案。";
user(mission);

const result = await supervisor.invoke(
  { messages: [{ role: "user", content: mission }] },
  { recursionLimit: 50 },
);

// 展示主管的调度轨迹
console.log("");
console.log(dim("   —— 主管的调度记录 ——"));
for (const msg of result.messages) {
  const type = msg.getType?.() ?? msg.role;
  if (type === "ai" && msg.tool_calls?.length) {
    for (const c of msg.tool_calls) toolCall(c.name, { task: String(c.args.task).slice(0, 30) + "…" });
  }
}
console.log("");
ai(result.messages.at(-1).content);

tip("「先调研后写作」的顺序没有任何代码规定 —— 是主管从任务语义中自己推理出来的。");

outro(
  [
    "Supervisor 模式：主管拆解指派，专家各司其职",
    "agent-as-tool：把子 Agent 的 invoke 包成 tool",
    "不同岗位不同配置（温度/工具/模型），提示词不再打架",
  ],
  "13",
);
