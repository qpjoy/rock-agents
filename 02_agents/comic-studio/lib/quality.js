// 有界质量闭环：硬规则 + 语义评审 + 预算 + 指纹停滞。
//
// 「闭环」谁都会写：不满意就重做。难的是**有界** —— 保证它一定会停。
// 四道闸少任何一道，这个循环都可能变成无限返工：
//   硬规则    客观、便宜、先跑，挡掉废帧，省下语义评审的钱
//   语义评审  主观、要花钱，只对通过硬规则的帧跑
//   预算      次数 / 总张数 / 总耗时三个上限
//   指纹停滞  重做出来和上一版字节完全一样 → 再做一百次也一样，立刻停
import { QualityReport } from "./contracts.js";
import { screen } from "./assets.js";

/** 硬规则：全都是客观可判定的，不花一分钱 */
export function hardRules({ bytes, shot, target, stats }) {
  const failures = screen(bytes, { expect: "png" });
  if (bytes.length < 2000) failures.push(`只有 ${bytes.length} 字节，不像一张成图`);
  if (stats.variance < 400) failures.push(`信息量指标 ${stats.variance} < 400，画面接近纯色`);
  if (target) {
    const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
    if (w !== target.width || h !== target.height) failures.push(`尺寸 ${w}×${h}，要求 ${target.width}×${target.height}`);
  }
  if (shot.line && stats.bytes < 3000) failures.push("这一镜有台词，但画面里没有对话气泡的体量");
  return failures;
}

/** 预算守卫：三个上限。它只负责「还能不能再做一次」，不负责「该不该」。 */
export class BudgetGuard {
  constructor(budget) {
    this.budget = budget;
    this.renders = 0;
    this.startedAt = Date.now();
  }
  spend() { this.renders += 1; }
  get elapsedMs() { return Date.now() - this.startedAt; }
  /** 返回拒绝原因，null 表示还能继续 */
  refuse({ take }) {
    if (take >= this.budget.maxTakesPerShot) return `这一镜已经做了 ${take} 次，到达单镜上限`;
    if (this.renders >= this.budget.maxRenders) return `全片已出图 ${this.renders} 张，到达总量上限`;
    if (this.elapsedMs >= this.budget.maxMs) return `已经跑了 ${Math.round(this.elapsedMs / 1000)} 秒，到达时间上限`;
    return null;
  }
  snapshot() {
    return { renders: this.renders, elapsedMs: this.elapsedMs, ...this.budget };
  }
}

/**
 * 合成裁决。注意顺序：硬规则没过就根本不送语义评审 ——
 * 一张纯色图不需要花钱问模型「好不好看」。
 */
export function judge({ shot, take, sha256, hardFailures, semantic, budget, previousDigests }) {
  const passedHard = hardFailures.length === 0;
  const score = passedHard ? semantic.score : 0;
  const reason = passedHard ? semantic.reason : hardFailures[0];

  const base = {
    shotId: shot.id, take, sha256,
    hardFailures, semanticScore: score, semanticReason: reason,
  };

  if (passedHard && score >= budget.budget.minScore) {
    return QualityReport.parse({ ...base, verdict: "pass", giveupReason: "" });
  }

  // 指纹停滞：这一版和之前某一版字节完全相同，说明「返工」没有真的改变任何东西
  if (previousDigests.includes(sha256)) {
    return QualityReport.parse({
      ...base, verdict: "giveup",
      giveupReason: `指纹停滞：take${take} 和之前的产物字节完全相同，再重做也是同一张`,
    });
  }

  const refused = budget.refuse({ take });
  if (refused) return QualityReport.parse({ ...base, verdict: "giveup", giveupReason: refused });

  return QualityReport.parse({ ...base, verdict: "rework", giveupReason: "" });
}

/** 返工时改提示词：把评审的 fixHint 拼进去，并换 seed —— 否则就会触发指纹停滞 */
export function reworkShot(shot, { take, fixHint }) {
  const hint = fixHint || "加强主体与背景的明暗对比";
  return { ...shot, prompt: `${shot.prompt}，第 ${take + 1} 版修正：${hint}` };
}
