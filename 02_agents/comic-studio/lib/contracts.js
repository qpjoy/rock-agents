// 数据契约：整条流水线上所有跨节点传递的东西，都必须先在这里有一个 schema。
//
// 为什么值得单独一个文件：LangGraph 的 State 是「全图共享的可变数据」，
// 任何一个节点写错一个字段名，错误都会在三个节点之后才暴露。
// 把契约集中定义 + 在边界处 parse，等于给每条边加了一道运行时类型检查。
import { z } from "zod";

/** 景别：决定构图，也决定出图提示词的措辞 */
export const SHOT_SIZES = ["远景", "中景", "近景", "特写"];

/** 镜头运动：喂给 ffmpeg 的 zoompan，让静帧动起来 */
export const MOTIONS = ["push", "pull", "hold"];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "必须是 #rrggbb");

/** 用户的一句话输入 —— 整条流水线唯一的人类输入 */
export const Premise = z.object({
  title: z.string().min(1).max(24),
  logline: z.string().min(4).max(120),
  shotCount: z.number().int().min(2).max(8).default(4),
});

/**
 * 角色设定表。look/palette 是「一致性锚点」：
 * 每一镜出图都把它原样拼进提示词，角色才不会第二镜就换了张脸。
 */
export const Character = z.object({
  id: z.string().regex(/^C\d{2}$/, "角色 id 形如 C01"),
  name: z.string().min(1).max(10),
  look: z.string().min(2).max(60),
  palette: z.array(hex).length(3),
});

/** 一个分镜 */
export const Shot = z.object({
  id: z.string().regex(/^S\d{2}$/, "分镜 id 形如 S01"),
  index: z.number().int().min(1),
  size: z.enum(SHOT_SIZES),
  motion: z.enum(MOTIONS).default("hold"),
  summary: z.string().min(2).max(50),
  line: z.string().max(40).default(""),
  characters: z.array(z.string().regex(/^C\d{2}$/)).max(3).default([]),
  seconds: z.number().min(1).max(6).default(2.5),
  prompt: z.string().min(4).max(200),
});

/** 分镜脚本 = 模型唯一需要「创作」的结构化产物 */
export const Storyboard = z.object({
  title: z.string().min(1).max(24),
  logline: z.string().min(4).max(120),
  characters: z.array(Character).min(1).max(3),
  shots: z.array(Shot).min(2).max(8),
});

/**
 * 资产记录。注意没有「更新」语义：每次返工都是一条新的 take，
 * 旧的 take 原样留在磁盘和历史里（资产只增不改）。
 */
export const Asset = z.object({
  kind: z.enum(["frame", "clip", "film", "subtitle"]),
  shotId: z.string(),
  take: z.number().int().min(1),
  path: z.string(),
  sha256: z.string().length(64),
  bytes: z.number().int().positive(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  format: z.string(),
  createdAt: z.string(),
  seed: z.number().int().optional(),
});

/** 质量报告：硬规则 + 语义评审合成一个裁决 */
export const QualityReport = z.object({
  shotId: z.string(),
  take: z.number().int().min(1),
  sha256: z.string().length(64),
  hardFailures: z.array(z.string()).default([]),
  semanticScore: z.number().min(0).max(5),
  semanticReason: z.string().default(""),
  verdict: z.enum(["pass", "rework", "giveup"]),
  giveupReason: z.string().default(""),
});

/** 语义评审员的输出（这是要交给 LLM 填的那张表） */
export const SemanticReview = z.object({
  score: z.number().min(0).max(5),
  reason: z.string().min(2).max(80),
  fixHint: z.string().max(80).default(""),
});

/**
 * 审核令牌：人点「通过」的是**某一组确切的字节**，不是「这个分镜」这个抽象概念。
 * digest 由被审对象的 sha256 列表再求一次 sha256 得到；
 * 续跑时重算一遍，对不上就说明资产在审核期间变过，令牌作废。
 */
export const ReviewToken = z.object({
  scope: z.enum(["storyboard", "frames"]),
  digest: z.string().length(64),
  items: z.array(z.object({ key: z.string(), sha256: z.string().length(64) })),
  issuedAt: z.string(),
  decision: z.enum(["approve", "rework", "reject"]),
  note: z.string().default(""),
});

/** 预算：四个上限，缺一个都可能变成无限返工 */
export const Budget = z.object({
  maxTakesPerShot: z.number().int().min(1).default(3),
  maxRenders: z.number().int().min(1).default(24),
  maxMs: z.number().int().min(1000).default(180000),
  minScore: z.number().min(0).max(5).default(3),
});

/** 把 zod 的报错整理成人能读的一行，课程里到处在用 */
export function explain(error) {
  if (!error?.issues) return String(error?.message ?? error);
  return error.issues.map((i) => `${i.path.join(".") || "(根)"}: ${i.message}`).join("；");
}
