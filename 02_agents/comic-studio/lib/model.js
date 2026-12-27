// 文本环节的后端选择：配了 .env 就用真实模型，没配就用模拟编剧。
// 画面环节在 lib/imaging.js，两者可以分别切换（常见情况就是文本真、出图假）。
import "../../../lib/load-env.js";
import { structured, structuredMethod } from "../../../lib/llm.js";
import { Storyboard, SemanticReview, explain } from "./contracts.js";
import { mockStoryboard, mockReview } from "./mockstudio.js";

export function textBackend() {
  const missing = ["BASE_URL", "API_KEY", "MODEL_NAME"].filter(
    (k) => !process.env[k] || process.env[k].includes("xxxx"),
  );
  if (process.env.COMIC_MOCK === "1" || missing.length > 0) {
    return { kind: "mock", label: "模拟编剧 MockStudio（关键词模板，不是真模型）" };
  }
  return { kind: "real", label: `真实模型 ${process.env.MODEL_NAME}` };
}

/**
 * 分镜：这是整条流水线上唯一需要模型「创作」的一步。
 * 注意两件事：输出必须过 Storyboard.parse，以及模型几乎一定会在第一次把 id 写错。
 */
export async function draftStoryboard(premise) {
  if (textBackend().kind === "mock") return Storyboard.parse(mockStoryboard(premise));

  const prompt = [
    `你是一位漫剧分镜师。请把下面这条故事梗概拆成 ${premise.shotCount} 个分镜。`,
    `标题：${premise.title}`,
    `梗概：${premise.logline}`,
    "",
    "硬性要求：",
    `- characters 1~3 个，id 必须是 C01、C02 这种格式；palette 是 3 个 #rrggbb 颜色。`,
    `- shots 恰好 ${premise.shotCount} 个，id 必须是 S01、S02…，index 从 1 连续递增。`,
    "- size 只能是 远景/中景/近景/特写；motion 只能是 push/pull/hold。",
    "- summary 不超过 50 字，line 是台词（可以为空字符串），seconds 在 1~6 之间。",
    "- prompt 是给出图模型看的画面描述，要把景别、主体、光线、氛围写进去。",
    "- shots[].characters 里的 id 必须在 characters 里出现过。",
  ].join("\n");

  const raw = await structured(Storyboard).invoke(prompt);
  const parsed = Storyboard.safeParse(raw);
  if (!parsed.success) throw new Error(`分镜不满足契约：${explain(parsed.error)}`);
  return repairIndexes(parsed.data);
}

/** 模型常把 index 写乱或和 id 对不上。这类错能自动修就别打扰人。 */
function repairIndexes(board) {
  const shots = board.shots.map((s, i) => ({ ...s, index: i + 1, id: `S${String(i + 1).padStart(2, "0")}` }));
  const known = new Set(board.characters.map((c) => c.id));
  return {
    ...board,
    shots: shots.map((s) => ({ ...s, characters: s.characters.filter((c) => known.has(c)) })),
  };
}

/** 语义评审：硬规则管「是不是废帧」，这一步管「像不像这一镜要的东西」 */
export async function reviewFrame({ shot, stats, storyboard }) {
  if (textBackend().kind === "mock") return SemanticReview.parse(mockReview({ shot, stats }));

  const prompt = [
    "你是漫剧的画面评审。只根据下面的客观信息打分，不要想象画面内容。",
    `这一镜要的是：${shot.size}，${shot.summary}`,
    `提示词：${shot.prompt}`,
    `画面统计：信息量指标 ${stats.variance}（低于 400 基本是废帧），角色主色命中：${stats.paletteHit}，文件 ${stats.bytes} 字节`,
    `全片基调：${storyboard.logline}`,
    "",
    "score 用 0~5 分：低于 3 分表示需要重做。reason 一句话说清为什么。需要重做时在 fixHint 里给出改提示词的方向。",
  ].join("\n");
  return SemanticReview.parse(await structured(SemanticReview).invoke(prompt));
}

export { structuredMethod };
