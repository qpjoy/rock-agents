// 第 09 课 · LangGraph 基础：深夜食堂流水线 🍜
// 三大件：State（流经全图的数据）、Node（干活的函数）、Edge（连线）
import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, tip, outro, dim, cyan, ai } from "../../../../lib/pretty.js";

banner("🍜", "第 09 课 · LangGraph 基础：深夜食堂流水线");

// ─────────────────────────────────────────────
step(1, "定义 State：整张图共享的数据结构");

const OrderState = Annotation.Root({
  dish: Annotation(),          // 菜名（默认合并策略：新值覆盖旧值）
  poem: Annotation(),          // 上菜诗（由 LLM 节点生成）
  steps: Annotation({
    // 制作日志：用 reducer 定义合并策略 —— 新数组「拼接」到旧数组后面
    reducer: (prev, next) => prev.concat(next),
    default: () => [],
  }),
});
console.log(dim("   OrderState = { dish, poem, steps[]（reducer: 拼接） }"));
tip("reducer 像 Redux：节点返回增量，框架按 reducer 并入全局状态。消息历史 MessagesAnnotation 就是这么实现的。");

// ─────────────────────────────────────────────
step(2, "定义 Node：每个节点 = (state) => 状态增量");

// 普通函数节点 —— LangGraph 的节点不一定要有 LLM！
async function takeOrder(state) {
  return { steps: [`📝 接单：客人点了「${state.dish}」`] };
}
async function cook(state) {
  return { steps: [`🔥 后厨：${state.dish} 下锅，猛火爆炒 30 秒`] };
}
async function plate(state) {
  return { steps: [`🍽️ 摆盘：撒葱花，擦掉盘边的油点`] };
}

// LLM 节点 —— 大模型只是节点里的一种工具
async function poetServe(state) {
  const model = getModel();
  const res = await model.invoke(`你是深夜食堂的老板，上菜时要念一句 14 字以内的诗意报菜词。菜名：${state.dish}。只输出这句话。`);
  return { poem: res.content.trim(), steps: ["🎤 老板上菜，念了一句报菜词"] };
}

// ─────────────────────────────────────────────
step(3, "连线 → 编译 → 运行");

const graph = new StateGraph(OrderState)
  .addNode("take_order", takeOrder)
  .addNode("cook", cook)
  .addNode("plate", plate)
  .addNode("poet_serve", poetServe)
  .addEdge(START, "take_order")
  .addEdge("take_order", "cook")
  .addEdge("cook", "plate")
  .addEdge("plate", "poet_serve")
  .addEdge("poet_serve", END)
  .compile();

console.log(dim("   图结构: START → take_order → cook → plate → poet_serve → END\n"));

// 用 stream 运行，亲眼看每个节点执行完后的状态更新
for await (const chunk of await graph.stream({ dish: "黯然销魂蛋炒饭" })) {
  const [nodeName, update] = Object.entries(chunk)[0];
  console.log(cyan(`   ▶ 节点 ${nodeName} 完成`) + dim(` → 返回增量: ${JSON.stringify(update).slice(0, 60)}…`));
}

// 再 invoke 一次拿最终状态，展示完整日志
const final = await graph.invoke({ dish: "会打呼噜的皮蛋豆腐" });
console.log("");
console.log(dim("   —— 最终状态 ——"));
for (const s of final.steps) console.log(`   ${s}`);
ai(`「${final.poem}」`);

tip("注意 steps 数组把 4 个节点的日志全攒下来了 —— 这就是 reducer 的功劳。");

outro(
  [
    "State + Node + Edge = LangGraph 三大件",
    "节点是普通函数，LLM 只是节点里的一种工具",
    "compile() 后的图也有 invoke/stream —— 接口全家统一",
  ],
  "10",
);
