// 第 09 课 · 把检索做成工具：有依据才回答
// 运行：npm run lesson -- scratch 09
import { announce, complete, messageOf } from "../../lib/model.js";
import { runAgent } from "../../lib/loop.js";
import { search, tokenize } from "../../lib/retrieve.js";
import { POLICIES } from "../../lib/shop.js";
import { banner, step, user, ai, table, tip, warn, outro, dim, code, toolCall } from "../../lib/pretty.js";

banner("第 09 课 · 检索工具", "RAG 不是一种模型，是「先查再答」这件事");
announce();

const QUESTION = "滤网坏了算在保修里吗？";

step(1, "对照组：不给检索工具");
user(QUESTION);
const blind = await complete({
  messages: [{ role: "system", content: "你是石头电器售后助手小石。" }, { role: "user", content: QUESTION }],
  temperature: 0,
});
ai(String(messageOf(blind).content));
warn("真实模型在这里通常会给一个「听起来很专业」的答案 —— 但它没看过石头电器的政策，那是生成，不是事实。");

step(2, "把政策库变成一个工具");
console.log(dim(`   知识库：${POLICIES.length} 条政策条款，检索用零依赖 BM25（lib/retrieve.js，约 40 行）。`));
const run = await runAgent({
  messages: [
    { role: "system", content: "你是石头电器售后助手小石。回答政策问题前必须调用 search_knowledge，并在回答里引用条款编号；检索不到就说不知道。" },
    { role: "user", content: QUESTION },
  ],
  toolNames: ["search_knowledge"],
  maxSteps: 4,
  hooks: {
    onAssistant: (m, calls) => calls.forEach((c) => toolCall(c.name, c.args)),
    onToolResult: (r) => {
      const hits = JSON.parse(r.content).hits ?? [];
      table(["排名", "条款", "标题", "BM25 分数"], hits.map((h, i) => [i + 1, h.id, h.title, h.score]));
    },
  },
});
ai(run.answer);
tip("回答里带条款编号，用户和客服主管都能去核对原文 —— 引用是可验证性，不是礼貌用语。");

step(3, "最危险的情况：问了库里没有的东西");
const OFF = "能开增值税专用发票吗？";
user(OFF);
const rows = [];
for (const [label, minScore] of [["只取 top-1（没有阈值）", 0], ["设阈值 min_score=3", 3]]) {
  const r = await runAgent({
    messages: [
      { role: "system", content: "你是石头电器售后助手小石。只能依据 search_knowledge 返回的条款回答；没有依据必须说不知道并建议转人工。" },
      { role: "user", content: OFF },
    ],
    toolNames: ["search_knowledge"],
    maxSteps: 4,
    request: { temperature: 0 },
    execOptions: {},
    hooks: {
      onAssistant: (m, calls) => calls.forEach((c) => (c.args.min_score = minScore)),
    },
  });
  const hits = r.trace.filter((t) => t.kind === "tool").map((t) => JSON.parse(t.content).hits ?? []).at(-1) ?? [];
  rows.push([label, hits.length, hits[0] ? `${hits[0].id} ${hits[0].score}` : "—", r.answer.slice(0, 28)]);
}
table(["策略", "命中数", "top-1", "最终回答"], rows);
warn("注意 top-1：《补偿优惠券发放规则》拿到了 2.4 分，因为它和「能/用/发」这些字重合。分数高不等于能回答问题。");

step(4, "中文单字切分的召回噪声");
table(
  ["查询", "top-3（条款:分数）", "top-1 真的能回答吗"],
  [
    ["滤网要保修吗", fmtHits("滤网要保修吗"), "能：P-02 明确写了易损件"],
    ["退款几天到账", fmtHits("退款几天到账"), "能：P-04 写了到账时效"],
    ["夜里用会不会吵到孩子", fmtHits("夜里用会不会吵到孩子"), "能：P-06 写了分贝"],
    ["能开增值税专用发票吗", fmtHits("能开增值税专用发票吗"), "不能：分数来自单字重合"],
  ],
);
console.log(dim(`   分词示例："${OFF}" → ${tokenize(OFF).join(" / ")}`));
tip("阈值是经验值，必须用自己的问题集量出来（第 15 课的黄金集就是干这个的）。更强的切词、向量和重排，见 03 检索系列。");

step(5, "固定 RAG 与检索工具的区别");
table(
  ["做法", "什么时候检索", "适合"],
  [
    ["固定 RAG", "每次提问都先检索一次", "问答场景，输入稳定"],
    ["检索当工具", "模型自己判断要不要查、查几次", "Agent 场景，任务多样"],
    ["两者混用", "先强制检索一次，之后允许模型追加查询", "客服、工单这类既要快又要准的场景"],
  ],
);
code(
  ["// 让模型自己决定检索，但用 system 提示把底线钉住：", "// 1) 回答政策问题必须先调用 search_knowledge", "// 2) 必须引用条款编号", "// 3) 检索不到就说不知道，不许猜"].join("\n"),
  "三条约束",
);

function fmtHits(q) {
  return search(q, 3).map((h) => `${h.id}:${h.score}`).join("  ");
}

outro([
  "检索做成工具，模型才能自己决定什么时候查、查几次。",
  "必须要求引用编号：能核对的答案才算有依据。",
  "相关度分数高 ≠ 能支持答案；阈值和「没有依据就拒答」是两道必要防线。",
], "10");
