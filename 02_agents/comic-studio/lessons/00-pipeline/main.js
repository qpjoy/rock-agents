// 第 00 课 · 先把片子跑出来 🎬
// 运行：npm run lesson -- comic 00
//
// 这一课不讲原理，只做一件事：让你看见「一句话 → MP4」真的发生了。
// 后面九课会把这条流水线拆开，一个零件一个零件地讲。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, info, warn, card, finish } from "../../lib/ui.js";
import { AssetStore } from "../../lib/assets.js";
import { BudgetGuard } from "../../lib/quality.js";
import { JobBoard } from "../../lib/mockstudio.js";
import { createComicGraph } from "../../lib/graph.js";
import { Budget } from "../../lib/contracts.js";
import { textBackend } from "../../lib/model.js";
import { imageBackend } from "../../lib/imaging.js";
import { hasFFmpeg, probe } from "../../lib/video.js";

banner("🎬", "第 00 课 · 先把片子跑出来");

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");

step(1, "这条流水线由谁组成");
table(["环节", "后端", "这一环在做什么"], [
  ["文本", textBackend().label, "把一句话拆成分镜脚本，并给每一帧打分"],
  ["画面", imageBackend().label, "按分镜出图，再把静帧做成带运镜的片段"],
  ["合成", hasFFmpeg() ? "ffmpeg 已就绪" : "没找到 ffmpeg（出片会跳过）", "把片段拼成一条 MP4，外加 .srt 字幕"],
]);
tip("三个环节各自可换：没有模型 Key 就用内置模拟后端，报文形状一样，课程代码一个字都不用改。");

step(2, "跑一次完整流水线（3 镜，其中 S02 的第一次出图故意是废帧）");
const store = new AssetStore(path.join(DATA, "assets"));
const budget = new BudgetGuard(Budget.parse({ maxTakesPerShot: 3 }));
const jobBoard = new JobBoard(path.join(DATA, "jobs.json"));

const graph = createComicGraph({
  store, budget, jobBoard,
  defects: new Set(["S02"]),
  // 这一课不停下来等人；第 06 课会把这个 approver 换成真正的 interrupt
  approver: async (payload) => ({ decision: "approve", digest: payload.digest, note: "第 00 课自动放行" }),
});

const started = Date.now();
const seen = [];
let state = {};
for await (const [ns, mode, chunk] of await graph.stream(
  { premise: { title: "最后一碗面", logline: "打烊前最后一位客人，点了一碗不在菜单上的面。", shotCount: 3 } },
  // values 模式每一步给一份完整 State 快照；没有 Checkpointer 时这是拿最终状态的办法
  { streamMode: ["custom", "values"], subgraphs: true },
)) {
  if (mode === "values" && ns.length === 0) state = chunk;
  if (mode !== "custom") continue;
  const where = ns.length ? `[子图] ` : "";
  if (chunk.type === "phase") console.log(dim(`  ${where}阶段 ▸ ${chunk.name}`));
  if (chunk.type === "round") console.log(dim(`  ${where}出图 ▸ ${chunk.reason}：${chunk.shots.join(" ")}`));
  if (chunk.type === "judged") console.log(`  ${where}${dim("判定 ▸ ")}${chunk.shotId} take${chunk.take} → ${chunk.verdict}（${chunk.score} 分）`);
  if (chunk.type === "gate") console.log(dim(`  审核 ▸ 指纹 ${chunk.digest}`));
  if (chunk.type === "submitted") console.log(dim(`  出片 ▸ ${chunk.shotId} 任务 ${chunk.jobId}`));
  if (chunk.type === "compose") console.log(dim(`  合成 ▸ ${chunk.clips} 个片段`));
  seen.push(chunk.type);
}
step(3, "产出了什么");
const film = store.all("film")[0];
table(["资产类型", "份数", "说明"], [
  ["frame（静帧）", store.all("frame").length, "比分镜数多 —— 多出来的就是返工的那几张"],
  ["clip（片段）", store.all("clip").length, "每镜一段，带运镜"],
  ["film（成片）", store.all("film").length, "拼接结果"],
  ["subtitle（字幕）", store.all("subtitle").length, "中文走外挂 .srt，不烧进画面"],
]);

if (film) {
  const meta = await probe(film.path);
  info(`成片 ${film.path}`);
  info(`${meta.seconds.toFixed(1)} 秒 · ${meta.width}×${meta.height} · ${meta.codec} · ${(film.bytes / 1024).toFixed(0)} KB · 用时 ${((Date.now() - started) / 1000).toFixed(1)} 秒`);
} else {
  warn(`没有成片，停止原因：${state.stop}`);
}

step(4, "这一路上，LangGraph 替你做了什么");
card("十个能力，后面九课逐个拆开", [
  "StateGraph      一张图，节点之间只通过 State 通信        → 第 01 课",
  "zod 契约        每条边上的数据都先过 schema             → 第 01 课",
  "固定并行        互不依赖的节点同时跑                     → 第 02 课",
  "Send 动态扇出   分镜有几个就并行几路，运行时才知道        → 第 02 课",
  "自定义 reducer  并行写同一个 key 时怎么合                → 第 03 课",
  "子图            一个分镜的生命周期封装成可复用的图         → 第 04 课",
  "有界质量闭环    硬规则 + 语义评审 + 预算 + 指纹停滞        → 第 05 课",
  "interrupt       跑到一半停下来等人                       → 第 06 课",
  "Command         审核结果直接决定下一个节点                → 第 07 课",
  "Checkpointer    关掉进程、第二天接着跑                    → 第 08 课",
]);
console.log(dim(`   这次一共收到 ${seen.length} 条自定义流事件，它们全都来自节点里的 config.writer（第 09 课）。`));

finish([
  "Agent 工作流的产物可以是真东西：这条流水线出的是能播放的 MP4，不是截图 demo。",
  "返工是常态：3 镜出了 4 张图，多出来的那张就是被硬规则拦下来重做的。",
  "每个环节的后端都可替换，图本身不变 —— 这是「编排」和「调用模型」的区别。",
], "01");
