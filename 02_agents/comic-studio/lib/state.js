// 全图共享的 State。
//
// LangGraph 的 State 不是「一个对象」，是「一组带合并策略的通道」。
// 并行节点同时写同一个 key 时，framework 用 reducer 决定怎么合 ——
// 默认策略是「后写覆盖」，而并行场景下谁先谁后是不确定的，所以凡是会被并行写的 key，
// 都必须自己给 reducer。这个文件就是在定义这些策略。
import { StateSchema, ReducedValue } from "@langchain/langgraph";
import { z } from "zod";
import { Asset, QualityReport, ReviewToken, Shot, Storyboard } from "./contracts.js";

/** 资产只增不改：合并 = 按 (kind, shotId, take) 去重后追加，永不覆盖 */
export function appendAssets(left, right) {
  const seen = new Set(left.map((a) => `${a.kind}/${a.shotId}#${a.take}`));
  return left.concat(right.filter((a) => !seen.has(`${a.kind}/${a.shotId}#${a.take}`)));
}

/** 质量报告：同一镜同一 take 只保留一份，按 (shotId, take) 覆盖，其余追加 */
export function mergeReports(left, right) {
  const map = new Map(left.map((r) => [`${r.shotId}#${r.take}`, r]));
  for (const r of right) map.set(`${r.shotId}#${r.take}`, r);
  return [...map.values()].sort((a, b) => (a.shotId === b.shotId ? a.take - b.take : a.shotId.localeCompare(b.shotId)));
}

/** 事件日志：纯追加，用来在终端画进度，也是第 09 课自定义流的素材 */
export const appendLog = (left, right) => left.concat(right);

export const ComicState = new StateSchema({
  // ── 输入 ──
  premise: z.object({ title: z.string(), logline: z.string(), shotCount: z.number() }),

  // ── 阶段产物 ──
  storyboard: Storyboard.nullable().default(() => null),
  /** 待返工的分镜：第 07 课的帧级增量返工靠它，空数组表示全做 */
  pending: new ReducedValue(z.array(Shot).default(() => []), {
    // 返工列表由「汇总节点」整体重写，而不是各个并行分支各追加一点
    reducer: (_left, right) => right,
  }),

  assets: new ReducedValue(z.array(Asset).default(() => []), { reducer: appendAssets }),
  reports: new ReducedValue(z.array(QualityReport).default(() => []), { reducer: mergeReports }),
  log: new ReducedValue(z.array(z.string()).default(() => []), { reducer: appendLog }),

  // ── 审核 ──
  token: ReviewToken.nullable().default(() => null),
  review: z.enum(["pending", "approve", "rework", "reject", "stale"]).default(() => "pending"),

  // ── 异步出片 ──
  jobs: new ReducedValue(
    z.array(z.object({ shotId: z.string(), backend: z.string(), id: z.string() })).default(() => []),
    { reducer: (left, right) => {
      const map = new Map(left.map((j) => [j.shotId, j]));
      for (const j of right) map.set(j.shotId, j);
      return [...map.values()];
    } },
  ),

  // ── 收尾 ──
  film: z.string().nullable().default(() => null),
  stop: z.string().default(() => "running"),
});

/** 取某一镜最新的那张帧（资产只增不改，所以「最新」= take 最大的那条） */
export function latestFrame(assets, shotId) {
  return assets.filter((a) => a.kind === "frame" && a.shotId === shotId).sort((a, b) => a.take - b.take).at(-1) ?? null;
}

/** 某一镜历史上所有 take 的 sha256，用来判断指纹停滞 */
export function digestsOf(assets, shotId) {
  return assets.filter((a) => a.kind === "frame" && a.shotId === shotId).map((a) => a.sha256);
}
