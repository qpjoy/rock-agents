# 第 18 课 · 长期记忆与上下文预算：记住你，但别记破产 🐘💰

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 18`。先看输入和输出，再读原理与源码。
> **先理解**：像区分当天谈话记录与长期客户偏好；把什么留下、何时提供给模型都要由程序安排。


> 阶段五 · 中间件与护栏 ｜ 预计 35 分钟 ｜ `npm run lesson 18`

## 你将学会

- **两种记忆**的分工：`checkpointer` 记聊天记录，`store` 记「你这个人」
- 用 `remember` 工具 + `recall` 中间件，手搓一套跨会话长期记忆
- `namespace` 做用户隔离
- 长对话的成本为什么是**三角形增长**，用 `countTokensApproximately` 随时估账
- 两种省钱法：`trimMessages` 硬裁剪 vs `summarizationMiddleware` 自动摘要

## 一、第 06 课的记忆只有一半

第 06 课的 `checkpointer` 解决的是「这次对话里你刚说过什么」。但真实产品要的是：

> 用户三个月前提过一句"我对花生过敏"。今天他新开一个会话问"推荐个下午茶"，你得记得。

`thread_id` 换了，checkpointer 里的聊天记录就清零了。这时候需要第二种记忆：

| | `checkpointer`（第 06 课） | `store`（本课） |
|---|---|---|
| 存什么 | 这次对话说了什么 | 关于这个用户的**事实** |
| 隔离维度 | `thread_id`（一次会话） | `namespace`（通常是 userId） |
| 生命周期 | 换个会话就归零 | 换一百个会话也还在 |
| 谁来写 | 框架自动存，你不用管 | **你得决定「什么值得记」** |

一句话：**checkpointer 记的是「聊天记录」，store 记的是「你这个人」。**

## 二、⚠️ 先避个坑：两个 `InMemoryStore`

```js
import { InMemoryStore } from "langchain";            // ❌ 这是文档键值存储（mget / mset）
import { InMemoryStore } from "@langchain/langgraph"; // ✅ 长期记忆要用这个（put / get / search）
```

同名不同物，导错了会报 `store.put is not a function`。本课用的是后者。

Store 的 API 就三个：

```js
await store.put(["memories", "阿岩"], "fact-1", { text: "用户对花生过敏" });
await store.get(["memories", "阿岩"], "fact-1");
await store.search(["memories", "阿岩"]);   // 拿这个 namespace 下的全部
```

第一个参数 `["memories", userId]` 就是 **namespace** —— 记忆的隔离边界，像文件夹路径。

## 三、长期记忆的两个半：记什么 + 什么时候想起来

框架只给你一个存储。**"记什么"和"什么时候想起来"是你的产品设计**，这才是长期记忆的难点。

### ① 记什么 —— 做成一个工具，让模型自己判断

```js
const remember = tool(
  async ({ fact }, config) => {
    const userId = config.configurable.user_id;
    await store.put(["memories", userId], `fact-${Date.now()}`, { text: fact });
    return "已记住";
  },
  {
    name: "remember",
    description: "把关于用户的重要长期事实记下来（过敏、忌口、口味偏好、家庭情况等）。" +
                 "只记真正长期有效的，别记「今天想喝奶茶」这种。",
    schema: z.object({ fact: z.string() }),
  },
);
```

**那句 description 是本课最值钱的一行。** 它是模型判断"这句话值不值得记一辈子"的唯一依据。写松了，记忆库三天就被"用户今天心情不错"塞满；写紧了，什么都记不住。

> 工具的第二个参数 `config` 里能拿到 `configurable` —— 这就是 `user_id` 传进来的路径。

### ② 什么时候想起来 —— 做成中间件，每次调模型前注入

```js
const recall = createMiddleware({
  name: "recall",
  wrapModelCall: async (request, handler) => {
    const userId = request.runtime.configurable.user_id;
    const memories = await request.runtime.store.search(["memories", userId]);
    if (memories.length === 0) return handler(request);
    const block = memories.map((m) => `- ${m.value.text}`).join("\n");
    return handler({ ...request, systemPrompt: `${request.systemPrompt}\n\n【关于这位用户你已知道】\n${block}` });
  },
});
```

这是第 15 课 `wrapModelCall` 的正经用法：**改请求再放行**。中间件里通过 `request.runtime.store` 拿到 store（前提是 `createAgent({ store })` 挂上去了）。

> 本课把全部记忆一股脑注入。记忆多了以后，这里应该换成**语义检索**（只召回和当前问题相关的那几条）—— 那就是第 19 课的向量检索了，两条线在这里会合。

## 四、跑起来是什么效果

```
🙋 我对花生过敏，而且在减脂。            (user=阿岩, thread=chat-2026-01)
   🧠 已写入长期记忆[阿岩]：用户对花生过敏
   🧠 已写入长期记忆[阿岩]：用户正在减脂

── 三个月后，全新会话（thread 换了，聊天记录清零）──
🙋 推荐个下午茶。                        (user=阿岩, thread=chat-2026-04)
   📖 从长期记忆中召回 2 条
🤖 推荐无糖希腊酸奶配莓果，或一小把杏仁（避开花生）配无糖黑巧……

── 另一位用户，同样的问题 ──
🙋 推荐个下午茶。                        (user=小美, thread=chat-x)
🤖 今天有什么特别想吃或忌口的吗？……      ← 一张白纸，还得问
```

注意阿岩那句回答里的"**避开花生**"和"小美"那句的"**有什么忌口吗**" —— namespace 隔离生效了。

## 五、上下文预算：长对话为什么越聊越贵

LLM 是无状态的（第 06 课讲过）：第 N 轮对话要把前 N−1 轮**全部重发一遍**。所以成本不是线性增长，是**三角形增长**：

```
第 1 轮结束：历史 2 条消息 ≈ 17 tok（下一轮要把这些全部重发）
第 2 轮结束：历史 4 条消息 ≈ 34 tok
第 3 轮结束：历史 6 条消息 ≈ 51 tok
...
第 6 轮结束：历史 12 条消息 ≈ 101 tok
```

看着不多？把每轮 30 字换成真实业务里的几千字工具返回值，再乘以每天十万次会话，账单就很有存在感了。

`countTokensApproximately(messages)` 是**不调 API 的快速估算**，随手就能查。要精确数字，用第 15 课的 `response.usage_metadata`。

## 六、两种省钱法

### ① `trimMessages` —— 硬裁剪

```js
const trimmed = await trimMessages(history, {
  maxTokens: 50,
  strategy: "last",                        // 保留最新的
  tokenCounter: countTokensApproximately,
  startOn: "human",                        // 从一条 human 消息开始，别把工具调用对切断
});
// 12 条 → 4 条（101 tok → 34 tok）
```

零成本、结果完全可预测。缺点也直白：**砍掉的信息就真的没了。**

> 坑：`trimMessages` 要求真正的 Message 实例（`new HumanMessage(...)`），传普通 `{role, content}` 对象会报 `message.getType is not a function`。

### ② `summarizationMiddleware` —— 自动摘要

```js
summarizationMiddleware({
  model: getModel({ temperature: 0 }),
  trigger: { messages: 6 },    // 消息数到 6 就触发压缩（也可用 tokens / fraction）
  keep: { messages: 2 },       // 只保留最近 2 条原文，其余压成一段摘要
})
```

本课连聊 5 轮，观察实际发给模型的消息数：

```
我叫阿岩          → 发 1 条
我养了只猫叫芝麻   → 发 3 条
芝麻今年 3 岁     → 发 5 条
我住在杭州        → 发 3 条    ← 触发压缩！7 条被压成了摘要 + 2 条原文
我的猫叫什么名字？ → 发 5 条
🤖 你的猫叫芝麻。               ← 答对了
```

最后一问是关键：**"芝麻"是在第 2 轮说的，早就被压进摘要里了，但它答对了** —— 信息还在，只是换了个更省的存法。换成 `trimMessages` 硬裁剪，这里大概率就答不上来了。

代价是：摘要本身要花一次模型调用，而且是有损压缩。

### 怎么选

| | `trimMessages` | `summarizationMiddleware` |
|---|---|---|
| 成本 | 免费 | 每次压缩一次模型调用 |
| 信息 | 直接丢弃 | 有损保留 |
| 适合 | 客服问答这类"只看最近几轮"的场景 | 长任务、多轮协作、需要回溯早期结论的场景 |

还有第三条路：`contextEditingMiddleware` + `ClearToolUsesEdit` —— 只清理臃肿的**工具返回内容**，保留对话本身。工具返回大段 JSON 的 Agent 特别适合。

## 七、练习题 📝

1. 给 `recall` 加一条：记忆超过 5 条时只注入最近 5 条（`m.createdAt` 上有时间戳）。
2. 加一个 `forget` 工具（`store.delete`），让用户能说"忘掉我对花生过敏这件事"。
3. 现在 `remember` 可能记下重复的事实。加一个去重：写入前先 `search` 一遍，语义相同就跳过。
4. 把 `summarizationMiddleware` 的 `trigger` 从 `{ messages: 6 }` 改成 `{ tokens: 200 }`，观察触发时机的变化。
5. 进阶：把 store 换成基于文件的实现（继承 `BaseStore`，`put/get/search` 读写一个 JSON 文件），让记忆在进程重启后还在。

---

👉 下一课：`npm run lesson 19` —— RAG 进阶开篇：混合检索。你会亲手写一个 BM25，然后发现向量检索并不总是赢。
