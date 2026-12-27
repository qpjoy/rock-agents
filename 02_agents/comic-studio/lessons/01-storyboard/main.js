// 第 01 课 · 剧本 → 分镜：让模型填一张表 📝
// 运行：npm run lesson -- comic 01
//
// 整条流水线上，模型只需要「创作」一次：把一句话拆成分镜。
// 之后每一步都是工程。所以这一步的输出质量，决定了后面九步的上限 ——
// 而保证它的手段不是祈祷，是**数据契约**。
import { banner, step, tip, dim } from "../../../../lib/pretty.js";
import { table, card, warn, info, finish, padEndWide } from "../../lib/ui.js";
import { Premise, Shot, Storyboard, explain } from "../../lib/contracts.js";
import { draftStoryboard, textBackend, structuredMethod } from "../../lib/model.js";
import { z } from "zod";

banner("📝", "第 01 课 · 剧本 → 分镜：让模型填一张表");
info(`文本后端：${textBackend().label}`);

step(1, "先定契约，再问模型");
card("Shot 的 schema（节选自 lib/contracts.js）", [
  'id:         z.string().regex(/^S\\d{2}$/)      分镜号，形如 S01',
  'size:       z.enum(["远景","中景","近景","特写"])  景别决定构图',
  'motion:     z.enum(["push","pull","hold"])     运镜，后面喂给 ffmpeg 的 zoompan',
  "seconds:    z.number().min(1).max(6)           时长，决定字幕时间轴",
  "characters: 角色 id 数组，必须在 characters 里出现过",
  "prompt:     给出图模型看的画面描述",
]);
tip("这张表不是给人看的文档，是**运行时会执行的检查**。模型填错一个字段，这里就拦住，不会流到出图环节才炸。");

step(2, "让模型填表");
const premise = Premise.parse({
  title: "最后一碗面",
  logline: "打烊前最后一位客人，点了一碗不在菜单上的面。",
  shotCount: 4,
});
console.log(dim(`   输入就这一句：${premise.logline}`));
const started = Date.now();
const board = await draftStoryboard(premise);
console.log(dim(`   耗时 ${((Date.now() - started) / 1000).toFixed(1)} 秒`));

table(["分镜", "景别", "运镜", "秒", "内容", "台词"],
  board.shots.map((s) => [s.id, s.size, s.motion, s.seconds, s.summary, s.line || dim("（无）")]));
table(["角色", "外观锚点", "主色"],
  board.characters.map((c) => [`${c.id} ${c.name}`, c.look, c.palette.join(" ")]));
tip("角色的 look 和 palette 是「一致性锚点」：每一镜出图都把它原样拼进提示词，角色才不会第二镜换张脸。");

step(3, "模型一定会写错 —— 契约就是用来接住这些的");
const BROKEN = [
  ["id 格式不对", { id: "Shot1", index: 1, size: "中景", summary: "推门", prompt: "一个人推门进来" }],
  ["景别自己发明", { id: "S01", index: 1, size: "大特写", summary: "推门", prompt: "一个人推门进来" }],
  ["时长离谱", { id: "S01", index: 1, size: "中景", seconds: 45, summary: "推门", prompt: "一个人推门进来" }],
  ["台词超长", { id: "S01", index: 1, size: "中景", summary: "推门", line: "你".repeat(60), prompt: "一个人推门进来" }],
];
for (const [label, raw] of BROKEN) {
  const r = Shot.safeParse(raw);
  console.log(`  ${padEndWide(label, 16)} ${r.success ? "通过" : fmtFail(explain(r.error))}`);
}
function fmtFail(text) { return dim("被拦下 ▸ ") + text; }
warn("没有契约的话，「大特写」会一路流到出图提示词里，到第 05 课评分低了你才发现，而且根本不知道是哪一步错的。");

step(4, "能自动修的，就别打扰人");
const messy = {
  ...board,
  shots: board.shots.map((s, i) => ({ ...s, id: `S${i + 3}`, index: 99, characters: [...s.characters, "C99"] })),
};
console.log(dim(`   模型给的： id=${messy.shots.map((s) => s.id).join(",")} index 全是 99，还引用了不存在的 C99`));
const fixed = {
  ...messy,
  shots: messy.shots.map((s, i) => ({
    ...s,
    id: `S${String(i + 1).padStart(2, "0")}`,
    index: i + 1,
    characters: s.characters.filter((c) => messy.characters.some((x) => x.id === c)),
  })),
};
const check = Storyboard.safeParse(fixed);
console.log(dim(`   自动修完： id=${fixed.shots.map((s) => s.id).join(",")} index 连续，C99 已剔除 → 契约校验${check.success ? "通过" : "仍失败"}`));
tip("分三类处理：能确定性修复的（编号、越界引用）直接修；影响语义的（景别、台词）打回重生成；修不了的才报错。");

step(5, "「结构化输出」在不同服务商上不是一回事");
table(["做法", "原理", "兼容性"], [
  ["json_schema", "服务端按 schema 约束解码", "OpenAI 可以；DeepSeek 思考模型不行"],
  ["functionCalling", "伪装成一次工具调用，参数就是结果", "多数服务可以；强制 tool_choice 有的不支持"],
  ["提示词 + 抠 JSON", "把 schema 写进提示词，再从回复里抠", "任何会说话的模型都行，最后一道保险"],
]);
console.log(dim(`   本次实际用上的是：${structuredMethod() ?? "模拟后端，没走真实模型"}`));
tip("仓库根目录 lib/llm.js 的 structured() 就是这三级降级。三级都要有，否则换个模型课程就跑不起来了。");

finish([
  "整条流水线只有这一步需要模型创作，所以这一步的契约最该写死。",
  "契约是运行时检查，不是文档：错误要在产生它的那条边上被拦住，而不是流到三个节点之后。",
  "模型的格式错误分三类：自动修、打回重生成、直接报错。别把三类混成一种处理。",
], "02");
