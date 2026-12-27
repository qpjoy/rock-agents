// 第 05 课 · 有界质量闭环 🔁
// 运行：npm run lesson -- comic 05
//
// 「不满意就重做」谁都会写。难的是**有界**：保证它一定会停。
// 四道闸，少任何一道这个循环都可能变成无限返工。
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, card, warn, info, finish, green, red } from "../../lib/ui.js";
import { hardRules, judge, BudgetGuard, reworkShot } from "../../lib/quality.js";
import { mockRenderFrame, mockStoryboard, frameStats, FRAME_SIZE } from "../../lib/mockstudio.js";
import { reviewFrame, textBackend } from "../../lib/model.js";
import { sha256, AssetStore } from "../../lib/assets.js";
import { Premise, Budget } from "../../lib/contracts.js";

banner("🔁", "第 05 课 · 有界质量闭环");
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
fs.rmSync(DATA, { recursive: true, force: true });

const board = mockStoryboard(Premise.parse({ title: "最后一碗面", logline: "打烊前最后一位客人。", shotCount: 3 }));
const shot = board.shots[0];

step(1, "第一道闸 · 硬规则：客观、便宜，所以先跑");
const good = mockRenderFrame({ shot, characters: board.characters, seed: 7 });
const blank = mockRenderFrame({ shot, characters: board.characters, seed: 7, defect: "blank" });
const truncated = good.subarray(0, Math.floor(good.length / 2));

for (const [label, bytes] of [["正常出图", good], ["几乎纯色的废帧", blank], ["传输被截断", truncated]]) {
  const stats = frameStats(bytes.length > 50 ? bytes : good);
  const failures = hardRules({ bytes, shot, target: FRAME_SIZE, stats: bytes === blank ? frameStats(blank) : stats });
  console.log(`  ${label.padEnd(8)}  ${failures.length ? red("拦下") : green("放行")}  ${dim(failures.join("；") || "无问题")}`);
}
tip("硬规则全是不花钱就能判的：magic bytes、能不能解码、尺寸对不对、像素方差够不够。它们的价值是——省下后面那道贵的。");

step(2, "第二道闸 · 语义评审：贵，所以只对过了硬规则的帧跑");
info(`评审后端：${textBackend().label}`);
const t0 = Date.now();
const review = await reviewFrame({ shot, stats: frameStats(good), storyboard: board });
console.log(dim(`   正常帧 → ${review.score} 分：${review.reason}（耗时 ${Date.now() - t0} ms）`));
console.log(dim(`   废帧   → 根本不送评审，硬规则已经判死了，省掉一次模型调用`));
warn("顺序反过来写（先评审再查文件）不是慢一点的问题：那是在为一张打不开的图付钱。");

step(3, "第三道闸 · 预算：三个上限");
const budget = new BudgetGuard(Budget.parse({ maxTakesPerShot: 3, maxRenders: 5, maxMs: 60000, minScore: 3 }));
table(["上限", "值", "拦的是哪种失控"], [
  ["maxTakesPerShot", budget.budget.maxTakesPerShot, "某一镜怎么重做都过不了"],
  ["maxRenders", budget.budget.maxRenders, "镜头多 × 每镜重做几次 = 总量爆炸"],
  ["maxMs", `${budget.budget.maxMs} ms`, "单次调用不慢，但累起来跑了一小时"],
  ["minScore", budget.budget.minScore, "及格线。它决定「要不要重做」，不决定「能不能重做」"],
]);
for (let take = 1; take <= 4; take++) {
  const refused = budget.refuse({ take });
  console.log(dim(`   第 ${take} 次重做申请 → ${refused ? red("拒绝：") + refused : green("批准")}`));
}

step(4, "第四道闸 · 指纹停滞：返工没真的改变任何东西");
const v1 = mockRenderFrame({ shot, characters: board.characters, seed: 42 });
const v2 = mockRenderFrame({ shot, characters: board.characters, seed: 42 }); // 什么都没改
const v3 = mockRenderFrame({ shot: reworkShot(shot, { take: 1, fixHint: "加强明暗对比" }), characters: board.characters, seed: 43 });
table(["这一版", "改了什么", "sha256 前 16 位", "结论"], [
  ["take1", "—", sha256(v1).slice(0, 16), "基准"],
  ["take2", "什么都没改", sha256(v2).slice(0, 16), sha256(v1) === sha256(v2) ? red("字节完全相同 → 停滞") : "有变化"],
  ["take3", "改了提示词 + 换 seed", sha256(v3).slice(0, 16), sha256(v1) === sha256(v3) ? "相同" : green("真的变了")],
]);
const stalled = judge({
  shot, take: 2, sha256: sha256(v2), hardFailures: ["信息量不足"],
  semantic: { score: 1, reason: "r", fixHint: "" },
  budget: new BudgetGuard(Budget.parse({})), previousDigests: [sha256(v1)],
});
console.log(dim(`   裁决：${stalled.verdict} —— ${stalled.giveupReason}`));
warn("这一道最容易被忘。没有它，一个「重试时忘了换 seed」的 bug 会让你烧满整个预算，产出三十张一模一样的图。");

step(5, "四道闸合起来，循环才是有界的");
card("lib/quality.js 的 judge()", [
  "1. 硬规则没过 → 分数直接记 0，不送评审",
  "2. 过了硬规则 且 分数 ≥ minScore     → pass",
  "3. 和历史上某一版字节相同            → giveup（指纹停滞）",
  "4. 预算说不能再做了                  → giveup（带上具体原因）",
  "5. 以上都不是                        → rework",
]);
const store = new AssetStore(path.join(DATA, "assets"));
const guard = new BudgetGuard(Budget.parse({ maxTakesPerShot: 3, minScore: 4.9 })); // 及格线故意调到几乎不可能
const digests = [];
let verdict = "rework";
for (let take = 1; verdict === "rework"; take++) {
  const bytes = mockRenderFrame({ shot: reworkShot(shot, { take, fixHint: `第${take}轮` }), characters: board.characters, seed: 500 + take });
  guard.spend();
  const put = store.put({ kind: "frame", shotId: shot.id, bytes });
  const stats = frameStats(bytes);
  const report = judge({
    shot, take, sha256: put.asset.sha256,
    hardFailures: hardRules({ bytes, shot, target: FRAME_SIZE, stats }),
    semantic: await reviewFrame({ shot, stats, storyboard: board }),
    budget: guard, previousDigests: digests,
  });
  digests.push(put.asset.sha256);
  verdict = report.verdict;
  console.log(dim(`   take${take} → ${verdict}${report.giveupReason ? "：" + report.giveupReason : `（${report.semanticScore} 分，及格线 4.9）`}`));
}
info(`循环停了，一共出图 ${guard.renders} 张。注意它不是「满意了」才停的 —— 是预算把它停下来的。`);
tip("「放弃」必须是一个合法结局，而且要带原因。静默停止等于把问题藏到下游。");

finish([
  "硬规则在前、语义评审在后：便宜的先判，贵的只判值得判的。",
  "预算有三个上限（单镜次数 / 总量 / 总时间），它决定「还能不能做」，及格线决定「要不要做」。",
  "指纹停滞是最容易漏的一道闸：产物字节没变，就说明这次返工什么也没发生。",
], "06");
