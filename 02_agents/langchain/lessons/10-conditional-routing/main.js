// 第 10 课 · 条件路由：客服分诊台 🚦
// 分诊模式：先用 LLM 分类（结构化输出），再用条件边分流到不同专员节点。
import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { z } from "zod";
import { getModel, structured } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, outro, dim, cyan, yellow } from "../../../../lib/pretty.js";

banner("🚦", "第 10 课 · 条件路由：客服分诊台");

const model = getModel({ temperature: 0 });

// ─────────────────────────────────────────────
step(1, "State：工单在图里流转时携带的数据");

const TicketState = Annotation.Root({
  input: Annotation(),    // 用户原话
  category: Annotation(), // 分类结果: refund / tech / chat
  urgency: Annotation(),  // 紧急程度 1-5
  reply: Annotation(),    // 最终回复
});

// ─────────────────────────────────────────────
step(2, "分类节点：第 03 课的结构化输出在这里当裁判");

const Classification = z.object({
  category: z.enum(["refund", "tech", "chat"]).describe("refund=退款/退货诉求, tech=技术故障报修, chat=闲聊寒暄"),
  urgency: z.number().min(1).max(5).describe("紧急程度，5 最紧急"),
});

async function classify(state) {
  // 用 lib/llm.js 的兼容层，见第 03 课：不是所有服务商都支持 json_schema
  const r = await structured(Classification, { temperature: 0 }).invoke(`请为这条客服消息分类：${state.input}`);
  console.log(cyan(`   🏷️ 分诊结果: category=${r.category}, urgency=${r.urgency}`));
  return { category: r.category, urgency: r.urgency };
}

// 三个专员节点：同一个模型，不同人设 —— 各自的提示词短小精悍，互不打架
async function refund(state) {
  const r = await model.invoke([
    { role: "system", content: "你是退款专员，语气正式专业。告知用户退款将在 3 个工作日原路退回，并致歉。2 句话以内。" },
    { role: "user", content: state.input },
  ]);
  return { reply: r.content };
}
async function tech(state) {
  const r = await model.invoke([
    { role: "system", content: "你是技术支持工程师。先表示理解，再给出 1-2 步最常见的排查建议。3 句话以内。" },
    { role: "user", content: state.input },
  ]);
  return { reply: r.content };
}
async function chat(state) {
  const r = await model.invoke([
    { role: "system", content: "你是幽默的陪聊客服，轻松接梗。1-2 句话。" },
    { role: "user", content: state.input },
  ]);
  return { reply: r.content };
}

// ─────────────────────────────────────────────
step(3, "条件边：路由函数只指路，不干活");

const graph = new StateGraph(TicketState)
  .addNode("classify", classify)
  .addNode("refund", refund)
  .addNode("tech", tech)
  .addNode("chat", chat)
  .addEdge(START, "classify")
  .addConditionalEdges(
    "classify",
    (state) => {
      if (state.urgency >= 4) console.log(yellow("   📟 紧急工单！已同步通知值班经理（假装）"));
      return state.category; // 返回值 = 下一个节点的名字
    },
    ["refund", "tech", "chat"],
  )
  .addEdge("refund", END)
  .addEdge("tech", END)
  .addEdge("chat", END)
  .compile();

console.log(dim("   START → classify ──┬→ refund → END"));
console.log(dim("                      ├→ tech   → END"));
console.log(dim("                      └→ chat   → END"));

// ─────────────────────────────────────────────
step(4, "实测三条消息，看它们各奔前程");

const tickets = [
  "我三天前买的音箱到手就是坏的！我要退钱！马上！！",
  "你们 App 升级后一打开就闪退，华为手机。",
  "在吗？就是想问问你们机器人今天过得怎么样~",
];

for (const t of tickets) {
  console.log("");
  user(t);
  const res = await graph.invoke({ input: t });
  ai(res.reply);
}

tip("z.enum 保证类别只有三种可能 → 路由函数永远不会拿到意外值。结构化输出 + 条件边，这对组合会伴随你整个 Agent 生涯。");

outro(
  [
    "addConditionalEdges(来源节点, 路由函数, 候选节点列表)",
    "路由函数读状态、返回节点名 —— 只指路不干活",
    "分诊模式：LLM 当裁判分类，图来确定性分流",
  ],
  "11",
);
