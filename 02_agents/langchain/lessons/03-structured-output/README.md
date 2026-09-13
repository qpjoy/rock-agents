# 第 03 课 · 结构化输出：外卖差评分析师 📊

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 03`。先看输入和输出，再读原理与源码。
> **先理解**：像把外卖评价整理进表格：自由文字变成规定字段，程序才能检查和处理。


> 阶段一 · 基础 ｜ 预计 20 分钟 ｜ `npm run lesson 03`

## 你将学会

- 用 `zod` 定义数据结构（前端同学：它就是「运行时的 TypeScript 类型」）
- `withStructuredOutput()`：让模型输出**保证合法的 JSON 对象**，而不是散文
- 为什么这是「让 LLM 接入你现有系统」的关键一步

## 一、痛点：模型爱写散文，程序要吃 JSON

你让模型分析一条差评，它回你一大段话。可你的代码需要的是：

```json
{ "sentiment": "负面", "score": 1, "problems": ["配送慢", "洒了"], "needRefund": true }
```

自己写提示词说「请输出 JSON」？模型时不时会：加一句「好的，以下是JSON：」、丢字段、格式错。**在玩具项目里是小事，在生产里是事故。**

## 二、解法：zod schema + withStructuredOutput

第一步，用 zod 描述你想要的结构（**`.describe()` 是给模型看的说明书，写得越清楚效果越好**）：

```js
import { z } from "zod";

const ReviewSchema = z.object({
  sentiment: z.enum(["好评", "中评", "差评"]).describe("总体情感"),
  score: z.number().min(1).max(5).describe("推测的星级，1-5"),
  problems: z.array(z.string()).describe("提到的具体问题，没有则为空数组"),
  needRefund: z.boolean().describe("是否需要客服主动介入退款"),
});
```

第二步，把 schema 绑到模型上：

```js
const analyst = model.withStructuredOutput(ReviewSchema);
const result = await analyst.invoke("外卖凉了还洒了一半，再也不点了！");
// result 直接就是一个 JS 对象，字段类型全部有保障 ✅
console.log(result.problems); // ["外卖凉了", "洒了一半"]
```

**底层原理**（重要，面试常问）：`withStructuredOutput` 把你的 zod schema 转成 JSON Schema，通过接口的 **tool calling / json mode** 能力强制模型按 schema 生成，再帮你 `JSON.parse` + 校验。你得到的不是「大概率对的字符串」，而是**校验过的对象**。

## 三、这一步为什么关键？

结构化输出是 LLM 和传统系统之间的**桥梁**：

- 表单自动填写、简历解析、工单分类、内容审核……本质都是「非结构化文字 → 结构化数据」
- 下一课的**工具调用**，底层就是同一个机制（模型按 schema 生成「调用参数」）

学会这一课，你就能把 LLM 当成一个「智能解析函数」嵌进任何 Node.js 项目。

## 四、练习题 📝

1. 给 schema 加一个 `replyDraft: z.string().describe("给顾客的道歉回复草稿")`，一次调用同时完成「分析+写回复」。
2. 试试解析简历：定义 `{ name, skills[], yearsOfExperience }`，输入一段自我介绍。
3. 思考：如果用户输入是「今天天气不错」这种和外卖无关的话，模型会输出什么？怎么在 schema 层面兜底？（提示：加一个 `isRelevant: z.boolean()` 字段）

---

👉 下一课：`npm run lesson 04` —— 亲手写工具调用循环，揭开 Agent 的全部魔法！
