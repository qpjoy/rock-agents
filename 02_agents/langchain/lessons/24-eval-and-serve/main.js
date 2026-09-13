// 第 24 课 · 评测与上线：给 Agent 写测试，再把它变成服务 🚦
// 前 23 课你一直在「跑一下看看效果」。这一课教你把「看看」换成「量一量」，
// 然后把量合格的 Agent 变成一个真的 HTTP 服务。
import { createAgent, toolCallLimitMiddleware } from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { Document } from "@langchain/core/documents";
import http from "node:http";
import { getModel, structured } from "../../../../lib/llm.js";
import { getEmbeddings } from "../../../../lib/embeddings.js";
import { MiniVectorStore } from "../../../../lib/vectorstore.js";
import { MiniBM25, reciprocalRankFusion } from "../../../../lib/bm25.js";
import { DOCS } from "../19-hybrid-search/data.js";
import { EVALSET } from "./evalset.js";
import { banner, step, tip, outro, dim, cyan, green, yellow, red, bold, padEndWide } from "../../../../lib/pretty.js";

banner("🚦", "第 24 课 · 评测与上线");

// ─────────────────────────────────────────────
step(1, "被测对象：一个普通的客服 Agent");

const docs = DOCS.map((d) => new Document({ pageContent: `【${d.title}】${d.content}`, metadata: { title: d.title } }));
const { embeddings } = getEmbeddings();
const vector = await MiniVectorStore.fromDocuments(docs, embeddings);
const bm25 = new MiniBM25();
bm25.addDocuments(docs);

const searchKB = tool(
  async ({ query }) => {
    const hits = reciprocalRankFusion(
      [await vector.similaritySearchWithScore(query, 3), bm25.search(query, 3)],
      { topK: 3 },
    ).map((e) => e.doc);
    return hits.map((d, i) => `[${i + 1}] ${d.pageContent}`).join("\n");
  },
  {
    name: "search_kb",
    description: "搜索「岩石智能」扫地机器人的产品资料（型号、保修、耗材、故障排查）。产品相关问题必须先查。",
    schema: z.object({ query: z.string() }),
  },
);

/** 同一套工具，换不同的提示词 —— 这就是我们要 A/B 的东西 */
function buildAgent(systemPrompt) {
  return createAgent({
    model: getModel({ temperature: 0 }),
    tools: [searchKB],
    systemPrompt,
    middleware: [toolCallLimitMiddleware({ runLimit: 3 })],
  });
}

const PROMPT_V1 = "你是「岩石智能」客服。产品相关问题先用 search_kb 查资料再回答，资料里没有就说不知道，绝不编造。寒暄不用查。";
const PROMPT_V2 = PROMPT_V1 + "回答必须极其简短，不超过 15 个字。";

console.log(dim(`   V1 提示词：${PROMPT_V1}`));
console.log(dim(`   V2 提示词：V1 + 「回答必须极其简短，不超过 15 个字」`));
tip("我们要验证一件事：加上「简短」这条要求，到底是改进还是灾难？靠感觉猜是猜不出来的。");

// ─────────────────────────────────────────────
step(2, "三种断言，从便宜到贵");

console.log(dim("   ① 调用断言   调了哪个工具 / 该不该调          零成本，最该测"));
console.log(dim("   ② 内容断言   输出必须/禁止包含某些字符串      零成本，抓幻觉最有效"));
console.log(dim("   ③ LLM 裁判   语气、完整性这类说不清的         花钱，只用在真说不清的地方"));
console.log("");
tip("顺序别反了：能用 includes() 测的就别请 LLM 裁判。裁判本身也会看走眼，而且每跑一次都要花钱。");

// ── LLM 裁判 ──
const Verdict = z.object({
  pass: z.boolean(),
  reason: z.string().describe("一句话理由，不超过 30 字"),
});

async function judge(question, answer, rubric) {
  const v = await structured(Verdict, { temperature: 0 }).invoke(
    `你是严格的质检员。判断下面这个客服回答是否满足验收标准。只看标准，不要加戏。\n\n` +
      `用户问题：${question}\n客服回答：${answer}\n\n验收标准：${rubric}`,
  );
  return v;
}

// ── 跑一遍完整评测 ──
async function runEval(label, agent) {
  console.log("");
  console.log(bold(`   ▶ 评测 ${label}`));
  console.log(dim(`   ${padEndWide("用例", 24)} 工具  内容  裁判   说明`));
  console.log(dim("   ──────────────────────────────────────────────────────────────"));

  const rows = [];
  for (const c of EVALSET) {
    const r = await agent.invoke({ messages: [{ role: "user", content: c.input }] });
    const answer = String(r.messages.at(-1).content);
    const called = r.messages.flatMap((m) => m.tool_calls ?? []).map((t) => t.name);

    // ① 调用断言
    const okTool = c.expectNoTool ? called.length === 0 : called.includes(c.expectTool);
    // ② 内容断言
    // ⚠️ 断言要「宽到不误报，紧到能抓错」。第一版直接 answer.includes("1 年")，
    // 结果模型输出「1年」（没空格）就判失败 —— 那不是 Agent 回归，是断言写脆了。
    // 所以先把空白字符抹掉再比。
    const norm = (t) => t.replace(/\s+/g, "");
    const okContains = (c.contains ?? []).every((s) => norm(answer).includes(norm(s)));
    const okNot = (c.notContains ?? []).every((s) => !norm(answer).includes(norm(s)));
    const okContent = okContains && okNot;
    // ③ LLM 裁判
    const v = await judge(c.input, answer, c.judge);

    const mark = (ok) => (ok ? green(" ✓ ") : red(" ✗ "));
    console.log(
      `   ${padEndWide(c.name, 24)}${mark(okTool)}  ${mark(okContent)}  ${mark(v.pass)}   ${dim(v.reason.slice(0, 24))}`,
    );
    rows.push({ name: c.name, okTool, okContent, okJudge: v.pass, answer });
  }

  const pass = rows.filter((r) => r.okTool && r.okContent && r.okJudge).length;
  console.log(dim("   ──────────────────────────────────────────────────────────────"));
  console.log(bold(`   ${label} 全绿通过：${pass}/${rows.length}`));
  return { pass, rows };
}

// ─────────────────────────────────────────────
step(3, "A/B 回归：改一句提示词，会发生什么");

const v1 = await runEval("V1（原版）", buildAgent(PROMPT_V1));
const v2 = await runEval("V2（加了「不超过 15 字」）", buildAgent(PROMPT_V2));

console.log("");
console.log(bold("   逐条对比："));
for (let i = 0; i < v1.rows.length; i++) {
  const a = v1.rows[i];
  const b = v2.rows[i];
  const all = (r) => r.okTool && r.okContent && r.okJudge;
  let tag = dim("持平");
  if (!all(a) && all(b)) tag = green("↑ 修好了");
  if (all(a) && !all(b)) tag = red("↓ 回归了！");
  console.log(`   ${padEndWide(a.name, 24)} ${all(a) ? "✓" : "✗"} → ${all(b) ? "✓" : "✗"}   ${tag}`);
}
console.log("");
console.log(yellow(`   V1: ${v1.pass}/${v1.rows.length}   V2: ${v2.pass}/${v2.rows.length}`));
console.log("");
const allOk = (r) => r.okTool && r.okContent && r.okJudge;
const regressed = v2.rows.find((r, i) => allOk(v1.rows[i]) && !allOk(r));
if (regressed) {
  console.log(dim(`   看一眼 V2 在「${regressed.name}」上的实际回答：`));
  console.log(dim(`      「${regressed.answer.replace(/\n/g, " ").slice(0, 70)}」`));
} else {
  console.log(dim("   这一次 V2 侥幸没翻车 —— 再跑一遍试试，Agent 是概率系统，同一套提示词不同次结果会飘。"));
  console.log(dim("   （这本身就是一课：评测要跑多次取通过率，一次全绿不代表稳。）"));
}
tip("「让回答更简短」听起来是纯改进，但简短的压力会让模型走捷径 —— 少查一次工具、少说一个数字。没有测试集，这种回归你要等用户投诉才知道。");

// ─────────────────────────────────────────────
step(4, "上线：把 Agent 包成 HTTP + SSE 服务");

const prod = buildAgent(PROMPT_V1); // 用评测分高的那版上线

const server = http.createServer(async (req, res) => {
  if (!req.url.startsWith("/chat")) {
    res.writeHead(404).end("Not Found");
    return;
  }
  const q = new URL(req.url, "http://x").searchParams.get("q") ?? "你好";

  // SSE：一个长连接，服务端持续推事件。前端用 EventSource 接。
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    // 第 13 课的两种流：updates 给步骤进度，messages 给 token 打字机
    for await (const [mode, chunk] of await prod.stream(
      { messages: [{ role: "user", content: q }] },
      { streamMode: ["updates", "messages"] },
    )) {
      if (mode === "updates") {
        for (const node of Object.keys(chunk)) send("step", { node });
      } else if (mode === "messages") {
        // ⚠️ messages 流里什么消息都有，包括工具返回值。
        // 只有 ai 类型的才是「给用户看的回答」—— 不过滤的话，前端会把知识库原文打在屏幕上。
        const [msg] = chunk;
        if (msg?.getType?.() === "ai" && msg.content) send("token", { text: String(msg.content) });
      }
    }
    send("done", {});
  } catch (e) {
    send("error", { message: String(e.message) });
  }
  res.end();
});

await new Promise((r) => server.listen(0, r));
const port = server.address().port;
console.log(green(`   ✅ 服务已启动：http://localhost:${port}/chat?q=...`));
console.log("");

// 自己当一次前端，把 SSE 流打出来
console.log(cyan(`   模拟前端请求：GET /chat?q=RK-810 保修多久？`));
const resp = await fetch(`http://localhost:${port}/chat?q=${encodeURIComponent("RK-810 保修多久？")}`);
const reader = resp.body.getReader();
const decoder = new TextDecoder();
let buf = "";
let printed = "";
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  buf += decoder.decode(value, { stream: true });
  const frames = buf.split("\n\n");
  buf = frames.pop();
  for (const f of frames) {
    const event = f.match(/^event: (.+)$/m)?.[1];
    const data = JSON.parse(f.match(/^data: (.+)$/m)?.[1] ?? "{}");
    if (event === "step") console.log(dim(`      [step] 进入节点 ${data.node}`));
    else if (event === "token") printed += data.text;
    else if (event === "done") console.log(dim("      [done]"));
  }
}
console.log(green(`      [token 拼起来] ${printed.replace(/\n/g, " ").slice(0, 120)}`));
server.close();

console.log("");
console.log(dim("   前端接它只要三行："));
console.log(dim(`      const es = new EventSource("/chat?q=" + encodeURIComponent(q));`));
console.log(dim(`      es.addEventListener("token", e => output += JSON.parse(e.data).text);`));
console.log(dim(`      es.addEventListener("done", () => es.close());`));

// ─────────────────────────────────────────────
step(5, "上线前还差什么");

console.log(dim("   本课这个服务是能跑的最小版本。真上线还得补："));
console.log(dim("     • 鉴权：别让 /chat 裸奔（至少一个 API key / session）"));
console.log(dim("     • 限流：按用户限 QPS，配合第 16 课的 modelCallLimit 限单次成本"));
console.log(dim("     • 持久化：MemorySaver → Postgres/Redis checkpointer，进程重启不丢会话"));
console.log(dim("     • 可观测：记录每次请求的 usage_metadata（第 15 课）、耗时、走了哪些节点"));
console.log(dim("     • 中断处理：客户端断开时 abort 掉模型调用，别白烧钱"));
console.log(dim("     • CI：把本课的评测集接进流水线，提示词一改就自动跑"));
console.log("");
tip("最后一条最容易被跳过，也最值钱：提示词是代码，代码就该有测试，测试就该进 CI。");

outro(
  [
    "Agent 是概率系统：改一句提示词可能悄悄弄坏别的场景，只能靠评测集发现",
    "三种断言从便宜到贵：调用断言 → 内容断言 → LLM 裁判，能用便宜的就别用贵的",
    "A/B 回归对比才是评测集的杀手锏 —— 它告诉你「改进」是不是真的改进",
    "SSE 把 Agent 变成服务：updates 推步骤进度，messages 推 token",
    "提示词是代码：进版本库、进 code review、进 CI",
  ],
  "",
);
