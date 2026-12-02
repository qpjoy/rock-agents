// 第 08 课 · 长期记忆：记住偏好，而不是记住全部
// 运行：npm run lesson -- scratch 08      （加 --forget 清空记忆库重新开始）
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { announce, completeJSON } from "../../lib/model.js";
import { runAgent } from "../../lib/loop.js";
import { reset, snapshot, TODAY } from "../../lib/shop.js";
import { tokenize } from "../../lib/retrieve.js";
import { banner, step, user, ai, table, tip, warn, outro, dim, code, toolCall } from "../../lib/pretty.js";

banner("第 08 课 · 长期记忆", "跨会话记住的是事实，不是聊天记录");
announce();

// ── 一个 30 行的记忆库：JSON 文件就够用了 ─────────────────────────────
const DIR = path.join(fileURLToPath(new URL("./", import.meta.url)), "data");
const FILE = path.join(DIR, "memory.json");
if (process.argv.includes("--forget") && existsSync(FILE)) rmSync(FILE);

function load() {
  if (!existsSync(FILE)) return [];
  try { return JSON.parse(readFileSync(FILE, "utf8")); } catch { return []; }
}
function save(items) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify(items, null, 2));
}
/** 写入一条事实：同 key 覆盖（取最新），并记录来源和时间 —— 这两个字段将来救命。 */
function remember(items, { key, value, source }) {
  const next = items.filter((m) => m.key !== key);
  next.push({ key, value, source, at: TODAY });
  save(next);
  return next;
}
/** 召回：按关键词相关度挑最相关的几条，而不是把记忆全塞进 system。 */
function recall(items, query, topK = 2) {
  const terms = new Set(tokenize(query));
  return items
    .map((m) => ({ ...m, hit: tokenize(`${m.key}${m.value}`).filter((t) => terms.has(t)).length }))
    .filter((m) => m.hit > 0)
    .sort((a, b) => b.hit - a.hit)
    .slice(0, topK);
}

// ── 第 1 步：第一通电话，抽取事实 ─────────────────────────────────────
step(1, "第一通电话：从对话里抽取「值得长期记住的事实」");
const call1 = "我是林雨，订单 SR-1024 的扫地机器人 RK-S7 老卡住。我平时上班，只有周末在家。";
user(call1);
// completeJSON 会先试 response_format，服务不支持就自动降级成提示词 + 抠 JSON（第 06 课细讲）。
const extraction = await completeJSON({
  messages: [
    { role: "system", content: "你负责从客服对话里抽取可长期复用的事实。只输出 JSON：{facts:[{key,value}]}。不要抽取一次性信息。" },
    { role: "user", content: `请抽取事实：${call1}` },
  ],
  temperature: 0,
});
const facts = extraction.facts ?? [];
let memory = load();
for (const f of facts) memory = remember(memory, { ...f, source: "2026-12-02 客服通话" });
table(["key", "value", "来源", "写入时间"], memory.map((m) => [m.key, m.value, m.source, m.at]));
tip(`已落盘：${path.relative(process.cwd(), FILE)}（目录已在 .gitignore 里，不会提交）。`);
warn("不要把整段对话存成记忆。记忆是「下次还用得上的事实」，聊天记录属于短期记忆（第 07 课）。");

// ── 第 2 步：第二通电话（全新会话），对比有无记忆 ─────────────────────
step(2, "第二通电话：全新会话，零历史");
const call2 = "我要预约上门修一下，帮我安排吧。";
user(call2);
const rows = [];
const fits = [];
for (const [label, withMemory] of [["不带记忆", false], ["带记忆", true]]) {
  reset();
  const hits = withMemory ? recall(memory, "上门 预约 时间 周末") : [];
  // 模型不知道今天几号，也不会自己查日历：日期这类事实必须由程序给。
  const system = [
    `今天是 ${TODAY}（周三）。你是石头电器售后助手小石。`,
    "需要预约上门时直接调用 book_visit，自己算出具体日期（YYYY-MM-DD）和时段，不要反问用户。",
    hits.length ? `已知这位用户的长期信息：${hits.map((h) => `${h.key}=${h.value}`).join("；")}` : "",
  ].filter(Boolean).join("\n");
  const run = await runAgent({
    messages: [{ role: "system", content: system }, { role: "user", content: `订单 SR-1024。${call2}` }],
    toolNames: ["get_order", "book_visit"],
    maxSteps: 5,
    hooks: { onAssistant: (m, calls) => calls.forEach((c) => c.name === "book_visit" && toolCall(c.name, c.args)) },
  });
  const booked = snapshot().visits[0];
  const weekday = booked ? new Date(`${booked.date}T00:00:00Z`).getUTCDay() : null;
  const weekend = weekday === 0 || weekday === 6;
  rows.push([
    label,
    hits.length ? hits.map((h) => h.key).join(",") : "—",
    booked ? `${booked.date} ${booked.slot}` : "未预约",
    booked ? (weekend ? "周末 ✓" : "工作日 ✗") : "没约上 ✗",
  ]);
  fits.push(booked ? weekend : null);
  ai(run.answer.slice(0, 60));
}
console.log("");
table(["本次会话", "注入的记忆", "实际预约", "是否符合用户习惯"], rows);
// 结论要按这次真实跑出来的结果说，不能写死
if (fits[1] === true && fits[0] !== true) tip("同一句「帮我安排吧」，带记忆的那次直接约到了周末 —— 用户不需要第二次解释自己。");
else if (fits[1] === true && fits[0] === true) warn("这次两边都约到了周末：模型可能自己猜对了。想看出差别，把记忆里的偏好改成「只有工作日上午在家」再跑一次。");
else if (fits[1] === null) warn("这次带记忆的那轮没有成功预约（模型选择了先反问）。记忆只能提高命中概率，不能保证模型照着做 —— 真正的约束要写在 system 和工具参数校验里。");
else warn("这次带记忆也没约到周末。模型不保证照着记忆做：记忆是提示，不是规则；硬约束要写在 system 或工具参数里。");

// ── 第 3 步：记忆会过期，也会互相冲突 ─────────────────────────────────
step(3, "记忆的三个坑：过期、冲突、污染");
memory = remember(memory, { key: "上门时间偏好", value: "换了班，周三也在家", source: "2026-12-10 客服通话" });
table(
  ["坑", "现象", "本课的处理"],
  [
    ["过期", "用户换了工作，旧偏好还在生效", "同 key 覆盖 + 记 at 时间；读取时按时间排序"],
    ["冲突", "两条记忆互相矛盾，模型随机选一条", "写入时去重，取最新；重要事实让用户确认"],
    ["污染", "把用户的抱怨、模型的猜测当成事实存下来", "只存抽取出的字段，标 source；不存模型推断"],
    ["无限膨胀", "记忆越多，注入越贵、越容易误用", "按相关度召回 top-K，不要全量注入"],
  ],
);
console.log(dim("   覆盖后：") + JSON.stringify(memory.find((m) => m.key === "上门时间偏好")));
code(
  ["// 召回：只注入相关的 2 条，而不是全部", "const hits = recall(memory, userQuestion, 2);", "system += hits.map(h => `${h.key}=${h.value}`).join('；');"].join("\n"),
  "选择性注入",
);
warn("长期记忆是功能，也是风险：它会让模型「自信地用错信息」。一定要能查、能改、能删（本课的 --forget）。");

outro([
  "长期记忆 = 跨会话的事实表；key/value + 来源 + 时间，比存聊天记录可靠得多。",
  "召回要按相关度挑 top-K 注入，全量注入既贵又容易误用。",
  "必须支持覆盖和删除：记忆错了比没有记忆更危险。",
], "09");
