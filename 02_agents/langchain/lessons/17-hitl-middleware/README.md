# 第 17 课 · 官方版人机协作：运维值班室 🚨

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 17`。先看输入和输出，再读原理与源码。
> **先理解**：像值班操作先走审批单：理解谁能批准，再读本系列的审批中间件写法。


> 阶段五 · 中间件与护栏 ｜ 预计 30 分钟 ｜ `npm run lesson 17`

## 你将学会

- `humanInTheLoopMiddleware`：几行配置换掉第 11 课手写的 100 行审批图
- 三种决定：`approve` / `edit` / `reject`，以及 `reject` 的理由怎么回到模型脑子里
- `when` 谓词：只拦真正危险的那一次调用
- 一个真实的坑：**人类改了参数，模型可能会再试一次**

> 建议先复习第 11 课。这一课不是取代它，是告诉你"原来官方已经封装好了"。

## 一、场景：你在值夜班

Agent 手里有三个运维工具，危险程度递增：

| 工具 | 危险度 | 审批策略 |
|---|---|---|
| `read_logs` | 😀 无害 | 自动放行 |
| `restart_service` | 😰 看环境 | **prod 要审批，staging 放行** |
| `drop_database` | 💀 要命 | 必须审批，且不许改参数 |

## 二、一份配置声明全部策略

```js
const hitl = humanInTheLoopMiddleware({
  interruptOn: {
    read_logs: false,                                   // false = 自动放行
    restart_service: {
      allowedDecisions: ["approve", "edit", "reject"],
      when: (request) => request.toolCall.args.env === "prod",   // ⭐ 只拦 prod
      description: (toolCall) => `⚠️  即将重启【${toolCall.args.env}】环境的 ${toolCall.args.service}`,
    },
    drop_database: {
      allowedDecisions: ["approve", "reject"],          // 删库不许改参数
      description: "⛔ 删库操作，请再看一眼你的简历",
    },
  },
});

const agent = createAgent({
  model, tools,
  middleware: [hitl],
  checkpointer: new MemorySaver(),   // ⚠️ 必须有，否则暂停的现场存不住
});
```

三件事值得单独记：

1. **`interruptOn` 里没列出来的工具，默认自动放行**。这是「白名单式拦截」，加新工具时要留神。
2. **`description` 可以是函数**，拿得到 `toolCall`、`state`、`runtime` —— 审批界面上给人看的那句话，应该包含足够的决策信息（改哪个环境、影响多少用户），而不是干巴巴一句"请审批"。
3. **必须有 checkpointer**。中断的本质是把整个执行现场落盘，人类可以下班回家，明天早上再来点"同意"。没有 checkpointer 就没地方存。

## 三、暂停长什么样，怎么恢复

```js
const result = await agent.invoke({ messages: [...] }, config);

if (result.__interrupt__) {
  const req = result.__interrupt__[0].value;
  req.actionRequests;          // [{ name, args, description }, ...] ← 给人看的
  req.reviewConfigs;           // 每个动作允许哪些决定

  // 人点完了，用 Command 恢复
  await agent.invoke(new Command({ resume: { decisions: [ /* 见下 */ ] } }), config);
}
```

三种决定的数据结构：

```js
{ type: "approve" }                                          // 原样执行

{ type: "edit",                                              // 改完再执行
  editedAction: { name: "restart_service", args: { service: "payment-service", env: "staging" } } }

{ type: "reject",                                            // 不执行
  message: "删库需要走工单审批流程，请引导用户去提工单，不要再尝试删除。" }
```

`reject` 的 `message` 不是给人看的日志，**是塞进模型上下文的一条消息**。所以别写"no"，要写清楚"为什么不行 + 接下来该干嘛"。本课的效果：

```
👤 人类决定：{"type":"reject","message":"拒绝：删库需要走工单审批流程，请引导用户去提工单，不要再尝试删除。"}
🤖 AI: 操作被拒绝了：删除数据库需要走工单审批流程，不能直接删。麻烦你去提一个删库工单，审批通过后再来执行。
```

模型顺着你的理由，把话转达给了用户 —— 这就是把人类意志注入 Agent 的正确姿势。

## 四、⚠️ 一个真实的坑：edit 之后模型可能会再试一次

我们最早的演示是这样写的：

- 用户："重启 **prod** 的 payment-service。"
- 人类 edit：把 `env` 改成 `staging` 放行。
- 工具返回："已重启 **staging** 的 payment-service"。
- 模型一看：用户要的是 prod，我干的是 staging，**没完成任务** → 再调一次 `restart_service({env: "prod"})`
- → 又被拦 → 又被 edit → **无限循环**，最后撞上 LangGraph 的 `recursionLimit` 报错。

这不是 bug，是 Agent 循环的正常语义：**模型会一直努力完成用户的原始意图**。`edit` 只改了这一次调用，没改用户的要求。

三种解法，看你的产品要什么：

1. **别让它冲突**（本课采用）：用户没指定 prod，模型自己默认选了 prod，人类改成 staging —— 不违背用户意图，模型收工。
2. **用 reject 代替 edit**：连人带话一起回给模型（"prod 不让动，改用 staging 重新调用"），让模型自己重新决策。语义最干净。
3. **加护栏**：上第 16 课的 `toolCallLimitMiddleware({ toolName: "restart_service", runLimit: 1 })`，物理上不给它第二次机会。

本课的驱动函数里也加了一个 `rounds <= 3` 的上限 —— **任何驱动 HITL 的循环都该有这么一道保险**，不然一个犟脾气的模型能把你的审批队列刷爆。

## 五、when：审批疲劳是审批制度的头号杀手

```js
when: (request) => request.toolCall.args.env === "prod"
```

如果每次调用都弹审批，人类三天后就会闭着眼睛点"同意" —— 审批制度形同虚设，还不如没有。

`when` 让你按**参数内容**决定拦不拦：金额 > 1000 才审批、路径在 `/etc` 下才审批、收件人是外部邮箱才审批。本课第 ④ 个场景里，重启 staging 压根没暂停，人类完全没被打扰。

## 六、和第 11 课手写版对比

| | 第 11 课（手写 LangGraph 图） | 第 17 课（中间件） |
|---|---|---|
| 图结构 | 自己定义 State / Node / 条件边 | `createAgent` 原样不动 |
| 抛暂停 | 自己在节点里调 `interrupt()` | 中间件在 `afterModel` 阶段自动抛 |
| 恢复协议 | 自己拼 `Command({ resume })` 的数据结构 | 标准 `{ decisions: [...] }` |
| 代码量 | ~100 行 | ~10 行配置 |
| 自由度 | 无限 | approve / edit / reject 三选一 |

**手写版没白学。** 中间件干的就是那件事，只是替你写好了。而且一旦你要做"打回重写、改完再审、审批人分级"这种自定义流程，还是得回到第 11 课去画图。

选择标准很简单：**「执行前让人点个头」用中间件；「流程本身要分叉、有环、多人参与」用图。**

## 七、练习题 📝

1. 给 `drop_database` 加一个 `when`，只有库名以 `prod_` 开头才拦截，其余自动放行。
2. 把第 ② 个演示改回"用户明确要求重启 prod"，观察那个无限循环真的发生（`rounds <= 3` 会兜住它），然后用上面的**解法 2（reject 代替 edit）**把它修好。
3. 用 `readline` 把决定改成真人现场输入（参考第 11 课的写法），做一个真能用的值班审批终端。
4. 让模型在一轮里同时请求重启两个 prod 服务，观察 `actionRequests` 数组里有两个元素 —— 多个待审批动作是**打包成一次中断**的，`decisions` 数组要按顺序一一对应。
5. 进阶：加上第 16 课的 `piiMiddleware` 和 `modelCallLimitMiddleware`，把这个值班助手变成一个五脏俱全的生产级 Agent。

---

👉 下一课：`npm run lesson 18` —— 长期记忆与上下文预算：让 Agent 记住你三个月前说的话，同时不让 token 账单失控。
