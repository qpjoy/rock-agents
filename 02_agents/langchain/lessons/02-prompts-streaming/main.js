// 第 02 课 · 提示词模板与流式输出：夸夸生成器 ✨
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { getModel } from "../../../../lib/llm.js";
import { banner, step, user, ai, tip, outro, dim, magenta } from "../../../../lib/pretty.js";

banner("✨", "第 02 课 · 提示词模板与流式输出");

const model = getModel();

// ─────────────────────────────────────────────
step(1, "提示词模板：一个模板，无限用法");
const kuakua = ChatPromptTemplate.fromMessages([
  ["system", "你是夸夸大师。请用{style}的风格夸人，只输出 1 句话，要具体、有画面感。"],
  ["user", "请夸一夸这件事：{thing}"],
]);

// 同一个模板，喂不同参数
const cases = [
  { style: "武侠小说", thing: "我今天只写了 3 行代码" },
  { style: "熊猫饲养员", thing: "我周末睡到了下午两点" },
];
for (const c of cases) {
  const messages = await kuakua.invoke(c); // 模板 + 参数 → 消息数组
  const res = await model.invoke(messages);
  user(`(${c.style}风) ${c.thing}`);
  ai(res.content.trim());
}
tip("模板 = 提示词的「组件化」。占位符 {xxx} 由 invoke 时传入 —— 和前端模板引擎一个思路。");

// ─────────────────────────────────────────────
step(2, "Few-shot：给例子，胜过讲道理");
const fewshot = [
  { role: "system", content: "把菜名翻译成四个字的文艺名字，只输出名字" },
  { role: "user", content: "番茄炒蛋" },
  { role: "assistant", content: "落日熔金" },
  { role: "user", content: "麻婆豆腐" },
  { role: "assistant", content: "红尘烈焰" },
  { role: "user", content: "黄瓜拌木耳" }, // ← 真正的问题：模型会自动跟随上面的模式
];
user("黄瓜拌木耳（前面塞了 2 个示例问答）");
const res2 = await model.invoke(fewshot);
ai(res2.content.trim());
tip("模型是模式补全机：把示例伪装成历史对话，它就会乖乖延续这个模式。");

// ─────────────────────────────────────────────
step(3, "流式输出：打字机效果");
const q = "写一首关于程序员改 bug 的五言绝句，带标题";
user(q);
process.stdout.write(magenta("🤖 AI:  "));
const stream = await model.stream(q);
for await (const chunk of stream) {
  process.stdout.write(String(chunk.content)); // 每个 chunk 是几个字，边到边打
  await new Promise((r) => setTimeout(r, 15)); // 稍微放慢，让你看清打字机效果
}
console.log("\n");
tip("invoke = 等全文；stream = 异步迭代器逐块拿。真实产品几乎都用 stream 提升体感速度。");

outro(
  [
    "ChatPromptTemplate 把提示词组件化（占位符 + 参数）",
    "few-shot：塞几个示例问答，模型自动模仿",
    "stream() + for await = 打字机效果",
  ],
  "03",
);
