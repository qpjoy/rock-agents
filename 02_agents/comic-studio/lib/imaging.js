// 画面环节的后端选择。上层只看见四个动作：出图、提交出片、轮询、取产物。
// 配了 ARK_API_KEY 走火山方舟，否则走内置模拟工坊。
import path from "node:path";
import fs from "node:fs";
import { arkConfigured, arkRenderFrame, arkSubmitClip, arkPollClip, arkDownload } from "./ark.js";
import { mockRenderFrame, frameStats, JobBoard, FRAME_SIZE } from "./mockstudio.js";
import { clipFromFrame } from "./video.js";

export function imageBackend() {
  return arkConfigured()
    ? { kind: "ark", label: `火山方舟 ${process.env.ARK_IMAGE_MODEL ?? "seedream"} / ${process.env.ARK_VIDEO_MODEL ?? "seedance"}（未在本仓库验证）` }
    : { kind: "mock", label: "模拟工坊 MockStudio（真 PNG 字节，画面是几何合成的）" };
}

/**
 * 出一帧。defect 只在模拟后端生效 —— 课程用它人为制造废帧，
 * 好让第 05 课的质量闭环有东西可拦。
 */
export async function renderFrame({ shot, storyboard, seed, defect = null }) {
  if (imageBackend().kind === "ark") {
    const anchors = storyboard.characters
      .filter((c) => shot.characters.includes(c.id))
      .map((c) => `${c.name}（${c.look}，主色 ${c.palette.join("/")}）`)
      .join("；");
    return arkRenderFrame({
      prompt: `${shot.prompt}${anchors ? `。出场角色：${anchors}` : ""}。保持角色外观与前几镜一致。`,
      size: `${FRAME_SIZE.width}x${FRAME_SIZE.height}`,
    });
  }
  return mockRenderFrame({ shot, characters: storyboard.characters, seed, defect });
}

/** 提交出片任务，返回 { backend, id }。两种后端的 id 都只是个字符串。 */
export async function submitClip({ shot, frame, jobBoard }) {
  if (imageBackend().kind === "ark") {
    // 真实服务要的是一个可访问的图片 URL；上传步骤取决于你用的对象存储，这里留作接入点。
    const id = await arkSubmitClip({ prompt: shot.prompt, imageUrl: process.env.ARK_IMAGE_URL_PREFIX ? `${process.env.ARK_IMAGE_URL_PREFIX}/${path.basename(frame.path)}` : null, seconds: shot.seconds });
    return { backend: "ark", id };
  }
  return { backend: "mock", id: jobBoard.submit({ shotId: shot.shotId ?? shot.id, framePath: frame.path, seconds: shot.seconds }) };
}

/** 轮询。返回 { status, progress, bytes? }；succeeded 时 bytes 就是成片字节。 */
export async function pollClip({ handle, jobBoard, shot }) {
  if (handle.backend === "ark") {
    const r = await arkPollClip(handle.id);
    if (r.status !== "succeeded") return { status: r.status, progress: null };
    return { status: "succeeded", progress: 100, bytes: await arkDownload(r.videoUrl) };
  }
  const job = jobBoard.poll(handle.id);
  if (job.status !== "succeeded") return { status: job.status, progress: job.progress };
  // 模拟后端的「出片」= 本地用 ffmpeg 把静帧做成有运镜的短片，是真的 MP4
  const bytes = await clipFromFrame({ framePath: job.framePath, seconds: job.seconds, motion: shot?.motion ?? "hold" });
  return { status: "succeeded", progress: 100, bytes };
}

export { frameStats, JobBoard, FRAME_SIZE };
