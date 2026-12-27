// 第 09 课 · 成片、自定义流与安全卫生 🎞
// 运行：npm run lesson -- comic 09
//
// 最后一公里：把片段拼成 MP4，把进度喂给界面，以及——
// 对所有「别人给你的字节」保持怀疑。模型会给你垃圾，ffmpeg 也会。
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, card, warn, info, finish, green, red, progress, padEndWide } from "../../lib/ui.js";
import { AssetStore, atomicWrite, screen, sha256, crc32, MAX_PIXELS } from "../../lib/assets.js";
import { BudgetGuard } from "../../lib/quality.js";
import { JobBoard, mockRenderFrame, mockStoryboard } from "../../lib/mockstudio.js";
import { createComicGraph } from "../../lib/graph.js";
import { Budget, Premise } from "../../lib/contracts.js";
import { hasFFmpeg, probe } from "../../lib/video.js";

banner("🎞", "第 09 课 · 成片、自定义流与安全卫生");
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
fs.rmSync(DATA, { recursive: true, force: true });

step(1, "自定义流：进度不该靠 console.log");
card("节点里写事件，调用方自己决定怎么显示", [
  "// 节点内（lib/graph.js）",
  "config.writer?.({ type: 'render', shotId: shot.id, take });",
  "",
  "// 调用方（studio.js / 你的 Web 后端）",
  "for await (const [ns, mode, chunk] of await graph.stream(input, {",
  "  streamMode: ['custom', 'updates'],   // 至少要有 custom",
  "  subgraphs: true,                      // 否则看不见子图里的事件",
  "})) { ... }",
]);
warn("库代码里不要 console.log。节点不知道自己是跑在终端、Web 后端还是单元测试里 —— 它只负责说「发生了什么」。");

step(2, "跑一次，用事件画进度");
const store = new AssetStore(path.join(DATA, "assets"));
const graph = createComicGraph({
  store,
  budget: new BudgetGuard(Budget.parse({})),
  jobBoard: new JobBoard(path.join(DATA, "jobs.json")),
  defects: new Set(["S02"]),
  approver: async (p) => ({ decision: "approve", digest: p.digest }),
});
const SHOTS = 3;
const tally = {};
let total = 0;
let clipsDone = 0;
for await (const [, mode, chunk] of await graph.stream(
  { premise: { title: "最后一碗面", logline: "打烊前最后一位客人。", shotCount: SHOTS } },
  { streamMode: ["custom"], subgraphs: true },
)) {
  if (mode !== "custom") continue;
  tally[chunk.type] = (tally[chunk.type] ?? 0) + 1;
  total += 1;
  if (chunk.type === "judged") progress("出图", tally.judged, SHOTS + 1);
  // poll 事件每镜会来好几条（queued/running/succeeded），只有成功那条算进度
  if (chunk.type === "poll" && chunk.status === "succeeded") progress("出片", ++clipsDone, SHOTS);
}
table(["事件", "条数", "这类事件适合用来做什么"], [
  ["phase", tally.phase ?? 0, "大阶段切换：界面上换一页"],
  ["round", tally.round ?? 0, "开始新一轮出图：显示「第 N 轮返工」"],
  ["render / judged", `${tally.render ?? 0} / ${tally.judged ?? 0}`, "逐帧进度条"],
  ["gate", tally.gate ?? 0, "弹出审核卡片"],
  ["submitted / poll", `${tally.submitted ?? 0} / ${tally.poll ?? 0}`, "异步任务进度"],
  ["compose", tally.compose ?? 0, "最后一步，可以开始转圈"],
]);
console.log(dim(`   一共 ${total} 条事件，全部来自 config.writer，没有一行 console.log 在库里。`));

step(3, "合成：静帧怎么变成有呼吸感的片子");
table(["做法", "ffmpeg 怎么写", "为什么"], [
  ["先放大再缩放", "scale=1920:1080 → zoompan", "直接 zoompan 会抖，因为逐帧取整"],
  ["推/拉镜", "zoompan=z='1+0.0012*on'", "on 是输出帧号，所以缩放随时间线性变化"],
  ["拼接不重编码", "-f concat -c copy", "片段参数一致时，拼接是纯字节操作，秒级完成"],
  ["字幕外挂", "另写 .srt", "这台机器的 ffmpeg 没编 freetype，drawtext 用不了"],
]);
const film = store.all("film")[0];
if (film) {
  const meta = await probe(film.path);
  info(`成片 ${path.basename(film.path)}：${meta.seconds.toFixed(1)} 秒 · ${meta.width}×${meta.height} · ${meta.codec}`);
  const srt = store.all("subtitle")[0];
  if (srt) console.log(dim(`   字幕 ${path.basename(srt.path)}：\n${fs.readFileSync(srt.path, "utf8").split("\n").slice(0, 4).map((l) => "     " + l).join("\n")}`));
} else {
  warn(`没有成片（${hasFFmpeg() ? "ffmpeg 在，但合成失败了" : "这台机器没有 ffmpeg"}）`);
}
tip("中文烧进画面需要 ffmpeg 编了 freetype 且有 CJK 字体。外挂 .srt 没有这个依赖，播放器挂上就能看 —— 能不依赖就不依赖。");

step(4, "安全卫生：别人给的字节，一律先体检");
const board = mockStoryboard(Premise.parse({ title: "x", logline: "打烊前最后一位客人。", shotCount: 2 }));
const real = mockRenderFrame({ shot: board.shots[0], characters: board.characters, seed: 1 });
const cases = [
  ["正常的 PNG", real, { expect: "png" }],
  ["声称是 MP4，其实是 PNG", real, { expect: "mp4" }],
  ["传输中被截断", real.subarray(0, real.length - 30), { expect: "png" }],
  ["字节被改过一位", (() => { const b = Buffer.from(real); b[25] ^= 0x01; return b; })(), { expect: "png" }],
  ["改了宽高但忘了修 CRC", (() => { const b = Buffer.from(real); b.writeUInt32BE(20000, 16); b.writeUInt32BE(20000, 20); return b; })(), { expect: "png" }],
  // 这个用例是「合法但有害」：宽高改成 2 万见方，CRC 也一并改对了，只有像素上限拦得住
  ["4 亿像素的解码炸弹（CRC 正确）", (() => {
    const b = Buffer.from(real);
    b.writeUInt32BE(20000, 16);
    b.writeUInt32BE(20000, 20);
    b.writeUInt32BE(crc32(b.subarray(12, 29)), 29);
    return b;
  })(), { expect: "png" }],
  ["空文件", Buffer.alloc(0), { expect: "png" }],
];
for (const [label, bytes, opts] of cases) {
  const failures = screen(bytes, opts);
  console.log(`  ${padEndWide(label, 30)}${failures.length ? red("拦下") : green("放行")}  ${dim(failures[0] ?? "")}`);
}
table(["检查", "挡住的是什么", "代价"], [
  ["magic bytes", "扩展名骗人 / 返回的是一段 HTML 错误页", "读 8 个字节"],
  ["解码校验（IHDR + CRC + IEND）", "半个文件、损坏的文件", "读几十个字节"],
  ["像素上限", "解码炸弹：声称 20000×20000，一解码就吃光内存", "一次乘法"],
  ["字节上限", "塞爆磁盘", "一次比较"],
]);
warn(`最后那个用例值得看两眼：magic bytes 正确、CRC 也正确、文件结构完全合法，唯一的问题是它声称自己有 4 亿像素（上限 ${(MAX_PIXELS / 1e6).toFixed(0)} 百万）。只检查「是不是 PNG」的代码会把它原样交给解码器，然后内存就没了。`);

step(5, "原子写入：半个文件比没有文件更难查");
const target = path.join(DATA, "demo.bin");
atomicWrite(target, Buffer.from("完整内容"));
console.log(dim(`   atomicWrite 的三步：写临时文件 → fsync → rename`));
console.log(dim(`   rename 在同一个文件系统上是原子的：读者要么看到旧文件，要么看到新文件，不会看到「写了一半」的`));
console.log(dim(`   目录里现在：${fs.readdirSync(DATA).filter((f) => f.startsWith("demo")).join(", ")}（没有残留的 .tmp-*）`));
card("写入路径上的四道关（lib/assets.js 的 put()）", [
  "1. screen(bytes)      体检不过 → 连磁盘都不碰，返回失败原因",
  "2. 文件已存在？        → 拒绝覆盖（资产只增不改）",
  "3. atomicWrite        临时文件 + fsync + rename",
  "4. 记录 sha256/尺寸    进资产台账，供审核令牌和历史对照使用",
]);

step(6, "外部进程的输出也是不可信输入");
if (film) {
  const back = await probe(film.path);
  console.log(dim(`   刚写出去的成片，用 ffprobe 读回来核对：${back.seconds.toFixed(1)} 秒 / ${back.width}×${back.height} / ${back.codec}`));
  console.log(dim(`   sha256 ${sha256(fs.readFileSync(film.path)).slice(0, 24)}… 和台账${sha256(fs.readFileSync(film.path)) === film.sha256 ? green(" 一致") : red(" 不一致")}`));
}
warn("ffmpeg 退出码 0 不代表产物是对的：参数不兼容时它可能产出一个 0.04 秒的空壳。写完一定要读回来核对。");

finish([
  "进度走自定义流（config.writer + streamMode custom），库代码里不要 console.log。",
  "安全卫生是四件独立的事：magic bytes、解码校验、像素上限、原子写入 —— 少一件就漏一类问题。",
  "凡是别人给的字节都要体检，包括你自己刚调起来的那个外部进程给的。",
], "");
