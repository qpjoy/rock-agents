// 第 03 课 · 结构化输出：外卖差评分析师 📊
import { z } from "zod";
import { getModel } from "../../lib/llm.js";
import { banner, step, user, tip, outro, cyan, dim } from "../../lib/pretty.js";

banner("📊", "第 03 课 · 结构化输出：外卖差评分析师");

const model = getModel({ temperature: 0 }); // 提取类任务用低温，稳定第一

// ─────────────────────────────────────────────
step(1, "用 zod 定义我们想要的数据结构");
// zod = 运行时的类型系统。.describe() 是写给模型看的「字段说明书」。
const ReviewSchema = z.object({
  sentiment: z.enum(["好评", "中评", "差评"]).describe("总体情感倾向"),
  score: z.number().min(1).max(5).describe("推测顾客会打的星级，1-5 的整数"),
  problems: z.array(z.string()).describe("提到的具体问题列表，没有则为空数组"),
  needRefund: z.boolean().describe("问题是否严重到客服应主动介入退款"),
  replyDraft: z.string().describe("给顾客的回复草稿，50 字以内，语气真诚"),
});
console.log(dim("   ReviewSchema = { sentiment, score, problems[], needRefund, replyDraft }"));
tip("schema 描述得越具体，模型输出越准 —— .describe() 不是注释，是提示词的一部分！");

// ─────────────────────────────────────────────
step(2, "绑定 schema，让模型变成「智能解析函数」");
const analyst = model.withStructuredOutput(ReviewSchema);

const reviews = [
  "外卖到的时候汤全洒了，米饭也是凉的，等了一个半小时，再也不点这家了！！",
  "味道还行，就是量有点少，下次可能会再试试别的菜。",
  "老板还记得我不吃香菜，还送了一瓶酸梅汤，这家店我吹爆！",
];

for (const review of reviews) {
  user(review);
  const r = await analyst.invoke(`请分析这条外卖评论：${review}`);
  // r 不是字符串！是校验过的 JS 对象，可以直接进数据库、进 if 判断
  console.log(cyan("   → 解析结果: ") + JSON.stringify({ ...r, replyDraft: undefined }, null, 0));
  console.log(cyan("   → 回复草稿: ") + r.replyDraft);
  if (r.needRefund) console.log(cyan("   → ⚡ 触发业务逻辑：已自动创建退款工单（假装）"));
  console.log("");
}
tip("看到了吗？LLM 的输出直接驱动了 if (r.needRefund) 这样的业务代码 —— 这就是 LLM 接入传统系统的桥梁。");

outro(
  [
    "zod schema 定义结构，.describe() 给模型当说明书",
    "withStructuredOutput() → 输出是校验过的对象，不是散文",
    "非结构化文字 → 结构化数据 = LLM 最值钱的用法之一",
  ],
  "04",
);
