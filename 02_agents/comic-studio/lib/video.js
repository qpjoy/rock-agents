// ffmpeg 封装：静帧 → 带运镜的短片 → 拼成成片，外加一份 .srt 字幕。
//
// 两个现实约束，课程里都会讲：
//   · ffmpeg 是外部进程，它的输出必须当成不可信输入（第 09 课会体检这些 MP4）。
//   · 很多 ffmpeg 构建没编 freetype，drawtext 用不了，所以中文字幕走外挂 .srt，不烧进画面。
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** ffmpeg 是外部依赖：没装也要能把前面的环节跑完，只是出不了片。 */
export function hasFFmpeg() {
  return spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0;
}

/** 跑一条 ffmpeg 命令。失败时把 stderr 的最后几行带出来 —— 这是排错唯一有用的东西。 */
export function run(bin, args, { timeoutMs = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let stdout = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error(`${bin} 超时`)); }, timeoutMs);
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d.toString().slice(-4000); });
    child.on("error", (e) => { clearTimeout(timer); reject(new Error(`${bin} 启动失败：${e.message}`)); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve({ stdout, stderr });
      reject(new Error(`${bin} 退出码 ${code}：${stderr.split("\n").filter(Boolean).slice(-4).join(" / ")}`));
    });
  });
}

const FPS = 24;

/** 运镜表达式：zoompan 的 on 是输出帧序号，所以缩放随时间线性变化 */
const ZOOM = {
  push: "1+0.0012*on",
  pull: "1.16-0.0012*on",
  hold: "1",
};

function workFile(ext) {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "comic-")), `out.${ext}`);
}

/** 一张静帧 → 一段有运镜的 MP4，返回字节 */
export async function clipFromFrame({ framePath, seconds = 2.5, motion = "hold", width = 960, height = 540 }) {
  const out = workFile("mp4");
  const z = ZOOM[motion] ?? ZOOM.hold;
  const filter = [
    `scale=${width * 2}:${height * 2}`, // 先放大再 zoompan，缩放时不会抖
    `zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=${FPS}`,
    "format=yuv420p",
  ].join(",");
  await run("ffmpeg", [
    "-y", "-loglevel", "error",
    "-loop", "1", "-i", framePath,
    "-t", String(seconds),
    "-vf", filter,
    "-r", String(FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-movflags", "+faststart",
    out,
  ]);
  const bytes = fs.readFileSync(out);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
  return bytes;
}

/** 多段 MP4 → 一条成片。用 concat demuxer，不重编码。 */
export async function concatClips(clipPaths) {
  if (clipPaths.length === 0) throw new Error("没有可拼接的片段");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comic-"));
  const list = path.join(dir, "list.txt");
  // concat demuxer 的路径要转义单引号，否则带空格/引号的路径会把列表格式搞坏
  fs.writeFileSync(list, clipPaths.map((p) => `file '${path.resolve(p).replaceAll("'", "'\\''")}'`).join("\n"));
  const out = path.join(dir, "film.mp4");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", out]);
  const bytes = fs.readFileSync(out);
  fs.rmSync(dir, { recursive: true, force: true });
  return bytes;
}

const stamp = (sec) => {
  const ms = Math.round(sec * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, "0");
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, "0");
  return `${h}:${m}:${s},${String(ms % 1000).padStart(3, "0")}`;
};

/** 按分镜时长累加生成 .srt。没有台词的镜头用 summary 当旁白。 */
export function buildSrt(shots) {
  let t = 0;
  const blocks = [];
  shots.forEach((shot, i) => {
    const text = shot.line || `（${shot.summary}）`;
    blocks.push(`${i + 1}\n${stamp(t)} --> ${stamp(t + shot.seconds)}\n${text}\n`);
    t += shot.seconds;
  });
  return Buffer.from(blocks.join("\n"), "utf8");
}

/** 读回成片的真实时长和分辨率 —— 不要相信「我刚写出去的东西一定对」 */
export async function probe(file) {
  const { stdout } = await run("ffprobe", [
    "-v", "error", "-show_entries", "format=duration:stream=width,height,codec_name",
    "-of", "json", file,
  ]);
  const json = JSON.parse(stdout);
  const stream = json.streams?.[0] ?? {};
  return {
    seconds: Number(json.format?.duration ?? 0),
    width: stream.width ?? 0,
    height: stream.height ?? 0,
    codec: stream.codec_name ?? "",
  };
}
