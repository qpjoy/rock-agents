// 第 17 课 · 官方版人机协作：运维值班室 🚨
// 第 11 课你手写了 100 行 LangGraph 审批图。这一课，一行中间件干掉它。
import { createAgent, humanInTheLoopMiddleware } from "langchain";
import { MemorySaver, Command } from "@langchain/langgraph";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, outro, dim, red, green, yellow, cyan, bold } from "../../../../lib/pretty.js";

banner("🚨", "第 17 课 · 官方版人机协作：运维值班室");

// ─────────────────────────────────────────────
// 三个运维工具，危险程度递增
const readLogs = tool(async ({ service }) => `[${service}] 最近 3 条日志：OOM ×2, 健康检查失败 ×1`, {
  name: "read_logs",
  description: "读取某个服务的最近日志",
  schema: z.object({ service: z.string() }),
});

const restartService = tool(
  async ({ service, env }) => `✅ 已重启 ${env} 环境的 ${service}`,
  {
    name: "restart_service",
    description: "重启服务。env 只能是 prod 或 staging",
    schema: z.object({ service: z.string(), env: z.enum(["prod", "staging"]) }),
  },
);

const dropDatabase = tool(async ({ name }) => `💀 数据库 ${name} 已删除`, {
  name: "drop_database",
  description: "删除数据库（极度危险）",
  schema: z.object({ name: z.string() }),
});

// ─────────────────────────────────────────────
step(1, "一行配置，声明「哪些工具要人来点头」");

const hitl = humanInTheLoopMiddleware({
  interruptOn: {
    read_logs: false, // false = 自动放行，看日志不用审批
    restart_service: {
      allowedDecisions: ["approve", "edit", "reject"], // 允许改参数
      // when 是本课的精髓：只有 prod 才拦，staging 随便重启
      when: (request) => request.toolCall.args.env === "prod",
      description: (toolCall) =>
        `⚠️  即将重启【${toolCall.args.env}】环境的 ${toolCall.args.service}，会有 30 秒不可用`,
    },
    drop_database: {
      allowedDecisions: ["approve", "reject"], // 删库不许改参数，只能同意或拒绝
      description: "⛔ 删库操作，请再看一眼你的简历",
    },
  },
});

const agent = createAgent({
  model: getModel({ temperature: 0 }),
  tools: [readLogs, restartService, dropDatabase],
  systemPrompt: "你是运维值班助手。用户让你干什么就调对应的工具，别啰嗦。",
  middleware: [hitl],
  checkpointer: new MemorySaver(), // ⚠️ 必须有 checkpointer，暂停的现场才存得住
});

tip("interruptOn 里 false = 自动放行；对象 = 要审批。没列出来的工具默认也是自动放行。");

// ─────────────────────────────────────────────
// 一个小工具函数：跑一轮对话，把中断亮出来，然后用给定的决定恢复
let threadNo = 0;
async function runWithDecision(prompt, decide) {
  const config = { configurable: { thread_id: `oncall-${++threadNo}` } };
  user(prompt);
  let result = await agent.invoke({ messages: [{ role: "user", content: prompt }] }, config);

  let rounds = 0;
  while (result.__interrupt__ && ++rounds <= 3) {
    const req = result.__interrupt__[0].value;
    console.log(red(bold("   ⏸  Agent 已暂停，等待人类审批：")));
    for (const action of req.actionRequests) {
      console.log(red(`      ${action.description ?? action.name}`));
      console.log(dim(`      调用：${action.name}(${JSON.stringify(action.args)})`));
    }
    const decisions = req.actionRequests.map((a) => decide(a));
    for (const d of decisions) console.log(green(`   👤 人类决定：${JSON.stringify(d)}`));
    result = await agent.invoke(new Command({ resume: { decisions } }), config);
  }
  if (result.__interrupt__) {
    console.log(yellow("   ⚠️  模型仍在反复请求审批，本演示到此为止（见 README 第四节的坑）"));
    console.log("");
    return;
  }
  ai(result.messages.at(-1).content);
  console.log("");
}

// ─────────────────────────────────────────────
step(2, "三种决定：approve / edit / reject");

console.log(cyan("① approve —— 直接放行"));
await runWithDecision("prod 的 order-service 挂了，重启它。", () => ({ type: "approve" }));

console.log(cyan("② edit —— 模型默认选了 prod，人类把它改成 staging 再放行"));
await runWithDecision("payment-service 有点卡，帮我重启一下。", (action) => ({
  type: "edit",
  editedAction: { name: action.name, args: { ...action.args, env: "staging" } },
}));

console.log(cyan("③ reject —— 不执行，还要把理由告诉模型"));
await runWithDecision("把 user_db 这个库删掉。", () => ({
  type: "reject",
  message: "拒绝：删库需要走工单审批流程，请引导用户去提工单，不要再尝试删除。",
}));

// ─────────────────────────────────────────────
step(3, "when 谓词：staging 环境自动放行，压根不打扰人");

console.log(cyan("④ 同样是重启，环境是 staging —— 观察它没有暂停"));
await runWithDecision("重启 staging 的 order-service。", () => {
  throw new Error("不该走到这里：staging 应该被 when 自动放行");
});

tip("when 让审批变得「有的放矢」：真正危险的才拦。全都拦 = 用户疲劳 = 闭眼点同意 = 审批形同虚设。");

// ─────────────────────────────────────────────
step(4, "和第 11 课手写版对比");

console.log(dim("   第 11 课（手写 LangGraph 图）              第 17 课（中间件）"));
console.log(dim("   ─────────────────────────────────────────────────────────"));
console.log(dim("   自己定义 State / Node / 条件边            createAgent 原样不动"));
console.log(dim("   自己调 interrupt() 抛出暂停               中间件在 afterModel 阶段自动抛"));
console.log(dim("   自己拼 Command({ resume }) 的数据结构     标准 { decisions: [...] } 协议"));
console.log(dim("   ~100 行                                   ~10 行配置"));
console.log(dim("   完全自由                                  approve / edit / reject 三选一"));
console.log("");
tip("手写版没白学：中间件干的就是那件事，只是替你写好了。要做「打回重写再来一轮」这种自定义环，还得回去写图。");

outro(
  [
    "humanInTheLoopMiddleware：几行配置换掉手写审批图",
    "三种决定：approve 放行 / edit 改参数再执行 / reject 不执行并把理由回给模型",
    "when 谓词按参数决定拦不拦 —— 只拦真正危险的那一次",
    "必须配 checkpointer：暂停的现场要存得住，人类可以隔几天再来点头",
  ],
  "18",
);
