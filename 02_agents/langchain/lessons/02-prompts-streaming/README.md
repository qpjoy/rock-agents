# 第 02 课 · 提示词模板与流式输出：夸夸生成器 ✨

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 02`。先看输入和输出，再读原理与源码。
> **先理解**：像填写一张可重复使用的通知模板；流式输出是答案边生成边显示，不必等全文完成。


> 阶段一 · 基础 ｜ 预计 20 分钟 ｜ `npm run lesson 02`

## 你将学会

- 用 `ChatPromptTemplate` 把提示词做成**可复用的模板**（像前端的组件一样）
- Few-shot（少样本示例）：给模型看几个例子，比说一百句要求都管用
- `stream()` 流式输出：ChatGPT 那种打字机效果的原理

## 一、为什么需要提示词模板？

硬拼字符串写提示词，就像用 `innerHTML` 拼页面 —— 能跑，但很快会失控。模板把「固定的结构」和「变化的参数」分开：

```js
import { ChatPromptTemplate } from "@langchain/core/prompts";

const prompt = ChatPromptTemplate.fromMessages([
  ["system", "你是夸夸大师，请用{style}的风格夸人，输出 1 句话。"],
  ["user", "请夸一夸：{thing}"],
]);

// 模板 + 参数 → 真正的消息数组
const messages = await prompt.invoke({ style: "武侠小说", thing: "我今天写了 3 行代码" });
const res = await model.invoke(messages);
```

`{style}`、`{thing}` 是占位符 —— 和前端模板引擎一个思路。**一个模板，无限种用法。**

> 管道写法：LangChain 支持 `prompt.pipe(model)` 把模板和模型连成链（LCEL 表达式）。本教程点到为止 —— 因为 1.x 时代复杂流程都推荐用 LangGraph（第 09 课）编排，LCEL 只需要看得懂即可。

## 二、Few-shot：例子胜过千言万语

想让模型输出特定格式/风格，与其写长篇规则，不如**直接给它看 2~3 个例子**（放在 messages 里假装是历史对话）：

```js
const messages = [
  { role: "system", content: "把菜名翻译成文艺范" },
  { role: "user", content: "番茄炒蛋" },          // 例子1：问
  { role: "assistant", content: "落日熔金" },      // 例子1：答
  { role: "user", content: "麻婆豆腐" },          // 例子2：问
  { role: "assistant", content: "红尘烈焰" },      // 例子2：答
  { role: "user", content: "黄瓜拌木耳" },        // 真正的问题
];
```

模型是超强的模式补全机 —— 它会自动接着这个模式往下写。这个技巧在实际工作中的性价比极高。

## 三、流式输出：别让用户干等

`invoke()` 要等模型全部说完才返回，长回答会让用户盯着空屏幕十几秒。`stream()` 则**边生成边吐字**：

```js
const stream = await model.stream("写一首关于程序员的五言绝句");
for await (const chunk of stream) {
  process.stdout.write(chunk.content); // 一小块一小块地打出来
}
```

底层是 SSE（Server-Sent Events）—— 你做前端时如果对接过 ChatGPT 类接口，对这个一定不陌生。LangChain 把它抽象成了 JS 的异步迭代器，`for await` 就能消费。

## 四、练习题 📝

1. 给夸夸模板加第三个参数 `{length}`（如「50 字以内」），体会模板的扩展性。
2. 把 few-shot 的例子换成「把网络用语翻译成古文」，测试 3 个新词。
3. 思考：流式输出时，`usage_metadata` 什么时候才能拿到？（跑跑代码验证你的猜想）

---

👉 下一课：`npm run lesson 03` —— 让模型输出 JSON 而不是散文（前端狂喜）。
