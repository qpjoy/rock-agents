// 内置模拟工坊：没有 Key 也能跑完整条流水线。
//
// 它假的是「创意」，真的是「形状」：
//   · 分镜是关键词模板拼的，但结构严格满足 contracts.js 的 schema；
//   · 出图是真的 PNG 字节（lib/png.js 画的），能被 ffprobe/ffmpeg 解码；
//   · 出片任务是真的异步：任务状态落盘，按墙钟时间推进，进程杀掉再开也能续查。
// 配好 .env 后文本环节自动换成真实模型（见 lib/model.js），这个文件只剩画面部分。
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { Canvas, encodePNG, hexToRGB, mulberry32 } from "./png.js";

export const FRAME_SIZE = { width: 960, height: 540 };

const seedOf = (text) => parseInt(createHash("sha256").update(String(text)).digest("hex").slice(0, 8), 16);

// ── 分镜模板 ──────────────────────────────────────────────────────────
// 一个四幕小品的骨架：建置 → 相遇 → 交付 → 收束。镜头数变多就在中间加戏。
const ARC = [
  { size: "远景", motion: "push", summary: "雨夜巷口，招牌还亮着", line: "", seconds: 2.5 },
  { size: "中景", motion: "hold", summary: "最后一位客人推门进来", line: "还开着吗？", seconds: 2.5 },
  { size: "近景", motion: "hold", summary: "老板从灶台后抬起头", line: "坐吧，还有一碗的量。", seconds: 2.5 },
  { size: "中景", motion: "hold", summary: "客人没说话，雨水顺着风衣滴下来", line: "", seconds: 2 },
  { size: "近景", motion: "push", summary: "老板下面，蒸汽糊住了镜头", line: "", seconds: 2 },
  { size: "特写", motion: "push", summary: "一碗面推过吧台", line: "趁热。", seconds: 3 },
  { size: "中景", motion: "hold", summary: "客人低头吃面，肩膀松下来", line: "", seconds: 2.5 },
  { size: "远景", motion: "pull", summary: "灯灭了，雨还在下", line: "", seconds: 3 },
];

/** 从 8 幕骨架里挑出 n 幕，保证首尾必选、中间均匀取样 */
function pickArc(n) {
  if (n >= ARC.length) return ARC.slice(0, n);
  const picked = [0];
  for (let i = 1; i < n - 1; i++) picked.push(Math.round((i * (ARC.length - 1)) / (n - 1)));
  picked.push(ARC.length - 1);
  return [...new Set(picked)].slice(0, n).map((i) => ARC[i]);
}

const CAST = [
  { id: "C01", name: "老板", look: "围裙、花白短发、袖子挽到小臂", palette: ["#f0a04b", "#8c3b12", "#ffe6c7"] },
  { id: "C02", name: "客人", look: "湿透的深蓝风衣、低头、手里攥着伞", palette: ["#3c6ea5", "#16243d", "#cfe3ff"] },
];

/** 模拟的「编剧」：关键词决定标题和色调，结构由模板保证 */
export function mockStoryboard(premise) {
  const shots = pickArc(premise.shotCount).map((beat, i) => ({
    id: `S${String(i + 1).padStart(2, "0")}`,
    index: i + 1,
    size: beat.size,
    motion: beat.motion,
    summary: beat.summary,
    line: beat.line,
    characters: beat.size === "远景" ? [] : i % 2 === 0 ? ["C01"] : ["C02"],
    seconds: beat.seconds,
    prompt: `${beat.size}，${beat.summary}，${premise.logline}，雨夜、暖灯、胶片颗粒`,
  }));
  return { title: premise.title, logline: premise.logline, characters: CAST, shots };
}

/** 模拟的「语义评审员」：按画面统计量打分，不懂内容，但打分是稳定可复现的 */
export function mockReview({ shot, stats }) {
  if (stats.variance < 400) return { score: 1, reason: "画面接近纯色，基本是废帧", fixHint: "加强构图与明暗对比" };
  if (!stats.paletteHit) return { score: 2.5, reason: "没有出现角色设定里的主色，跨镜一致性会断", fixHint: "把角色 palette 写进提示词" };
  const base = shot.size === "特写" ? 4.5 : shot.size === "远景" ? 3.8 : 4.2;
  return { score: base, reason: `${shot.size}构图成立，主体清晰`, fixHint: "" };
}

// ── 出图 ──────────────────────────────────────────────────────────────
/** 不同景别画不同构图。defect 用来人为制造废帧，让第 05 课的返工有东西可返。 */
export function mockRenderFrame({ shot, characters, seed, defect = null, size = FRAME_SIZE }) {
  const { width, height } = size;
  const rand = mulberry32(seed);
  const cast = characters.filter((c) => shot.characters.includes(c.id));
  const main = cast[0] ?? characters[0];
  const [warm, dark, light] = main.palette.map(hexToRGB);

  if (defect === "blank") {
    // 「出图服务抽风」的典型形态：一张几乎纯色的图，字节完全合法
    const flat = new Canvas(width, height, dark);
    flat.text(16, height - 36, `${shot.id} BLANK`, light, 2);
    return encodePNG(flat);
  }

  const canvas = new Canvas(width, height, dark);
  const horizon = Math.round(height * (shot.size === "远景" ? 0.55 : 0.72));
  canvas.vgrad(0, 0, width, horizon, defect === "mono" ? [70, 70, 70] : dark, defect === "mono" ? [130, 130, 130] : warm);
  canvas.rect(0, horizon, width, height - horizon, mix(dark, [0, 0, 0], 0.35));

  // 远景多画一排屋檐剪影，近景/特写则把主体放大
  if (shot.size === "远景") {
    let x = -20;
    while (x < width) {
      const w = 40 + Math.round(rand() * 90);
      const h = 50 + Math.round(rand() * 120);
      canvas.rect(x, horizon - h, w, h, mix(dark, [0, 0, 0], 0.55));
      for (let k = 0; k < 3; k++) {
        if (rand() > 0.55) canvas.rect(x + 8 + k * 12, horizon - h + 14, 7, 10, defect === "mono" ? [160, 160, 160] : warm);
      }
      x += w + 8;
    }
  }

  const scale = { 远景: 0.18, 中景: 0.46, 近景: 0.82, 特写: 1.35 }[shot.size];
  cast.forEach((c, i) => {
    const [cw] = c.palette.map(hexToRGB);
    const cx = width * (cast.length === 1 ? 0.42 : 0.3 + i * 0.4);
    const bodyH = height * 0.5 * scale;
    const headR = Math.max(4, bodyH * 0.22);
    canvas.ellipse(cx, horizon - bodyH * 0.45, bodyH * 0.3, bodyH * 0.5, mix(defect === "mono" ? [120, 120, 120] : cw, [0, 0, 0], 0.4));
    canvas.ellipse(cx, horizon - bodyH * 0.95 - headR * 0.4, headR, headR * 1.15, defect === "mono" ? [170, 170, 170] : hexToRGB(c.palette[2]));
  });

  // 特写：桌面上推过来的那只碗
  if (shot.size === "特写") {
    canvas.ellipse(width * 0.5, horizon + 30, width * 0.26, height * 0.14, mix(light, [0, 0, 0], 0.1));
    canvas.ellipse(width * 0.5, horizon + 18, width * 0.23, height * 0.1, defect === "mono" ? [200, 200, 200] : warm);
    for (let i = 0; i < 40; i++) {
      canvas.px(width * (0.38 + rand() * 0.24), horizon - rand() * 90, light, 0.25 + rand() * 0.4);
    }
  }

  if (shot.line) {
    const w = Math.min(width * 0.5, 180 + shot.line.length * 12);
    canvas.bubble(width - w - 40, 34, w, 64, [248, 246, 240]);
  }

  canvas.grain(rand, 7);
  canvas.frame(4, [12, 12, 16]);
  canvas.text(18, height - 40, `${shot.id} ${shot.size === "特写" ? "CU" : shot.size === "近景" ? "MCU" : shot.size === "中景" ? "MS" : "WS"}`, [245, 245, 245], 3);
  return encodePNG(canvas);
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** 给评审用的画面统计量（真实项目里这里会换成 CLIP/VLM 打分） */
export function frameStats(pngBuffer, palette) {
  // 直接统计解码前的字节分布太粗糙，这里重新画一遍太贵 —— 用 IDAT 的压缩率近似「信息量」，
  // 再用调色板命中率近似「一致性」。课程里会说明这是教学近似，不是真实视觉指标。
  const idatStart = pngBuffer.indexOf(Buffer.from("IDAT", "ascii"));
  const compressed = pngBuffer.length - idatStart;
  const declaredPixels = pngBuffer.readUInt32BE(16) * pngBuffer.readUInt32BE(20);
  const ratio = compressed / (declaredPixels * 3);
  return {
    variance: Math.round(ratio * 1_000_000) / 10,
    paletteHit: ratio > 0.02,
    bytes: pngBuffer.length,
  };
}

// ── 异步出片任务：提交 → 轮询 → 落盘 ──────────────────────────────────
/**
 * 真实的视频模型都是异步的：提交拿一个 job id，之后自己轮询。
 * 这里把任务表写进磁盘，所以「提交完把进程杀掉、过一会儿再续查」是真的能跑通的。
 */
export class JobBoard {
  constructor(file) {
    this.file = file;
    this.jobs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.jobs, null, 2));
    fs.renameSync(tmp, this.file);
  }

  submit({ shotId, framePath, seconds, durationMs = Number(process.env.COMIC_JOB_MS ?? 1200) }) {
    const id = `job_${shotId}_${Date.now().toString(36)}`;
    this.jobs[id] = { id, shotId, framePath, seconds, submittedAt: Date.now(), durationMs, status: "queued" };
    this.save();
    return id;
  }

  /** 状态完全由「现在距提交过了多久」算出来，所以跨进程也一致 */
  poll(id) {
    const job = this.jobs[id];
    if (!job) return { status: "not_found" };
    const elapsed = Date.now() - job.submittedAt;
    const progress = Math.min(1, elapsed / job.durationMs);
    const status = progress >= 1 ? "succeeded" : progress > 0.15 ? "running" : "queued";
    if (job.status !== status) { job.status = status; this.save(); }
    return { ...job, status, progress: Math.round(progress * 100) };
  }

  pending() {
    return Object.values(this.jobs).filter((j) => this.poll(j.id).status !== "succeeded");
  }
}
