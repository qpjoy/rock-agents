# 第 15 课 · 中间件：给 Agent 装插件 🔌

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 15`。先看输入和输出，再读原理与源码。
> **先理解**：像办事窗口前后加登记：执行前检查，执行后记账；中间件把这些共同步骤集中起来。


> 阶段五 · 中间件与护栏 ｜ 预计 30 分钟 ｜ `npm run lesson 15`

## 你将学会

- LangChain 1.x 的 **middleware**：`createAgent` 的官方扩展点
- 六个钩子分别在什么时候触发，最常用的是哪两个
- 用 `createMiddleware` 手写一个「成本仪表盘」，实时看 token 花销
- `dynamicSystemPromptMiddleware` + `contextSchema`：按用户身份动态换人设
- 洋葱模型：多个中间件的执行顺序

## 一、为什么需要中间件？

前 14 课里，`createAgent` 是个黑盒：你给它模型和工具，它跑完给你结果。但真到生产环境，你会立刻想在这个黑盒里插点东西：

- 这次请求花了多少 token？要计费。
- 用户是 VIP，人设得换一套。
- 模型抽风了，能不能自动重试 / 换个模型？
- 用户输入里有手机号，别原样发给模型。
- 这个 Agent 别死循环，最多让它调 5 次模型。

以前的做法是：自己 fork 一份 Agent 循环，把这些逻辑焊进去（第 04 课你已经手写过一遍了）。**LangChain 1.x 给了标准答案：middleware。**

> 如果你写过 Express / Koa / Axios 拦截器 —— 恭喜，你已经会了，是同一套心智模型。

## 二、六个钩子在哪触发

一次 Agent 运行的生命周期，中间件可以插进这些位置：

```
agent.invoke()
   │
   ├─ beforeAgent        ← 整个运行开始前，只跑一次
   │    ┌───────── 循环开始 ─────────┐
   │    ├─ beforeModel               ← 每次调模型前
   │    ├─ wrapModelCall  ⭐          ← 包住模型调用（前后都能做事）
   │    ├─ afterModel                ← 每次调模型后
   │    ├─ wrapToolCall   ⭐          ← 包住每个工具的执行
   │    └───────── 有工具调用就再来一圈 ─┘
   └─ afterAgent         ← 整个运行结束后，只跑一次
```

`beforeXxx / afterXxx` 是**观察 + 改状态**；`wrapXxx` 是**包裹**，能力最强 —— 它拿到一个 `handler`，你可以：

- 调它之前改请求（换模型、换提示词、删工具）
- **不调它**（直接短路返回，比如命中缓存、拒绝执行）
- 调它之后改结果（脱敏、加工、记账）
- 调它失败了再调一次（重试、降级）

## 三、手写第一个中间件：成本仪表盘

```js
const costMeter = createMiddleware({
  name: "cost-meter",
  wrapModelCall: async (request, handler) => {
    const t0 = Date.now();
    const response = await handler(request);   // ← 真正调模型
    const u = response.usage_metadata ?? {};   // ← 真实 token 用量在这里
    console.log(`${Date.now() - t0}ms，输入 ${u.input_tokens} tok / 输出 ${u.output_tokens} tok`);
    return response;
  },
});
```

`usage_metadata` 是模型返回的**真实计费数据**（不是估算）。有了它，"这个 Agent 一次对话成本多少钱" 就从玄学变成了两行代码。

注意本课输出里的一个细节：Agent 回答一个订单问题，**模型被调了 2 次**（第一次决定调工具，第二次根据工具结果作答）。这就是第 04 课那个循环 —— 成本是按循环圈数翻倍的，不是按"一次对话"算的。

## 四、动态人设：把 systemPrompt 变成函数

```js
const persona = dynamicSystemPromptMiddleware((state, runtime) =>
  runtime.context.vip ? "你是 VIP 专属管家……" : "你是普通客服，回答一句话说完。"
);

const agent = createAgent({
  model, tools,
  contextSchema: z.object({ vip: z.boolean() }),   // 声明 context 形状
  middleware: [costMeter, persona],
});

await agent.invoke({ messages: [...] }, { context: { vip: true } });   // 运行时传入
```

**`context` 和 `state` 的区别是本课最容易混的点：**

| | `state`（消息历史等） | `context` |
|---|---|---|
| 存哪 | 进 state，会被 checkpointer 持久化 | 只在这一次 invoke 里有效，不落盘 |
| 谁写 | Agent 自己一轮轮追加 | 你在 invoke 时传进去 |
| 典型用途 | 对话内容 | 用户 ID、租户、权限、语言、VIP 等级 |

一句话：**context 是「这次调用的运行环境」，不是「对话内容」**。用户 ID 不该塞进提示词里让模型看见，塞 context 里最干净。

## 五、洋葱模型 🧅

```js
middleware: [trace("外层-A"), trace("中层-B"), trace("内层-C")]
```

输出是：

```
▶ 进入 外层-A          数组越靠前 = 越外层
  ▶ 进入 中层-B
    ▶ 进入 内层-C
    ◀ 离开 内层-C      请求由外向内穿透
  ◀ 离开 中层-B        响应由内向外返回
◀ 离开 外层-A
```

顺序不是细节，是**功能**。比如：脱敏中间件必须放在日志中间件**里面**（否则日志记的是脱敏前的原文），重试中间件要放在计费中间件**里面**（否则重试的那次不计费）。第 16 课会真的踩到这个坑。

## 六、练习题 📝

1. 在 `costMeter` 里按你的模型单价算出人民币金额（DeepSeek 大约 ¥1/百万输入 tok），让它直接打印"本次对话花了 ¥0.0003"。
2. 写一个**缓存中间件**：`wrapModelCall` 里用 `JSON.stringify(request.messages)` 当 key，命中就**不调 handler**，直接返回上次的 response。连问两个一样的问题验证它生效。
3. 给 `persona` 加一个 `lang` 字段，让同一个 Agent 能按 `context.lang` 切中英文回复。
4. 把 `middleware` 数组的顺序倒过来（`[persona, costMeter]`），观察仪表盘打印的 `request.systemPrompt` 有什么变化 —— 想清楚为什么。

---

👉 下一课：`npm run lesson 16` —— 护栏与容错：脱敏、重试、降级、限额，把玩具 Agent 变成不会半夜炸掉的 Agent。
