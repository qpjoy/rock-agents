# 第 16 课 · 护栏与容错：不会半夜炸掉的 Agent 🛡️

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 16`。先看输入和输出，再读原理与源码。
> **先理解**：像设备设定限额与故障处理：先限制影响，出错后重试或换方案，不能无限继续。


> 阶段五 · 中间件与护栏 ｜ 预计 35 分钟 ｜ `npm run lesson 16`

## 你将学会

- **脱敏**：`piiMiddleware` —— 别把用户手机号原样发给第三方模型
- **重试**：`toolRetryMiddleware` —— 指数退避，专治网络毛刺
- **兜底**：`toolErrorMiddleware` —— 把异常翻译成模型看得懂的话，Agent 不崩只道歉
- **降级**：`modelFallbackMiddleware` —— 主模型挂了自动换备胎
- **刹车**：`modelCallLimitMiddleware` —— 循环次数硬上限，防止烧钱

## 零、先想清楚：Demo 和生产的距离

前 15 课的 Agent 都有一个隐含前提：**网络永远通、模型永远在、用户永远不发身份证号、循环永远会停**。

真上线第一周，这四条会挨个被打破。本课就是这四个洞的官方补丁，每个洞一行代码。

## 一、脱敏：模型是第三方，用户隐私不是你的

```js
middleware: [
  piiMiddleware("email", { strategy: "redact" }),
  piiMiddleware("phone_cn", { detector: "1[3-9]\\d{9}", strategy: "mask" }),
]
```

内置类型有 `email` / `credit_card` / `ip` / `mac_address` / `url`；不够用就像上面第二行那样**自己给个正则**，`piiType` 随便起名。

跑一下本课，你会看到用户原话和模型实际收到的内容不一样：

```
🙋 用户: 我的邮箱是 shitou@example.com，手机 13812345678，请尽快联系我。
👁️  模型实际收到的是：「我的邮箱是 [REDACTED_EMAIL]，手机 *******5678，请尽快联系我。」
```

四种策略怎么选：

| 策略 | 效果 | 什么时候用 |
|---|---|---|
| `redact` | 整段换成 `[REDACTED_EMAIL]` | 默认选它，合规最稳 |
| `mask` | `*******5678`，保留尾号 | 客服场景，人类还得认得出是哪个号 |
| `block` | 直接抛 `PIIDetectionError` | 这类数据**绝对不允许**流入模型 |
| `hash` | `<email_hash:a1b2c3d4>` | 要做分析统计：同一个人能关联，但还原不出来 |

还有三个开关决定「在哪一环检查」：`applyToInput`（用户输入，默认开）、`applyToOutput`（模型输出，默认关）、`applyToToolResults`（工具返回，默认关）。**从数据库查出来的用户资料要脱敏，就得手动打开第三个。**

## 二、重试 + 兜底：工具一定会失败

本课准备了两个坏工具：`get_weather` 前两次必然超时（模拟网络毛刺），`get_stock` 永远坏（模拟上游下线）。

```js
middleware: [
  // 外层：重试都救不回来时，把错误变成给模型看的话
  toolErrorMiddleware({
    tools: ["get_stock"],
    onError: (error, request) => `工具 ${request.toolCall.name} 暂时不可用。请告知用户，不要编造数据。`,
  }),
  // 内层：先重试三次，指数退避
  toolRetryMiddleware({ tools: ["get_weather"], maxRetries: 3, initialDelayMs: 200 }),
]
```

**顺序是有讲究的**（还记得第 15 课的洋葱吗）：`toolError` 在外、`toolRetry` 在内 —— 请求先进 toolError，再进 toolRetry 去重试；重试全失败了，异常往外冒到 toolError 手里，才被翻译成人话。反过来放，重试还没开始错误就被吞了。

结果是这样的：

```
🔧 get_weather({"city":"杭州"})    🌐 第 1 次尝试...  ❌
🔧 get_weather({"city":"杭州"})    🌐 第 2 次尝试...  ❌
🔧 get_weather({"city":"杭州"})    🌐 第 3 次尝试...  ✅
❌ get_stock 彻底失败，把错误信息交回给模型自己处理

🤖 杭州今天晴，26℃。抱歉，股价查询服务暂时不可用……
```

注意最后那句：**模型没有编造股价**。`onError` 返回的那句"不要编造数据"直接进了模型的上下文 —— 兜底不只是不崩溃，还得引导模型诚实。

`toolRetryMiddleware` 还有 `retryOn`（只重试特定异常类型，比如超时重试、参数错误就别重试了）、`backoffFactor`、`jitter`、`onFailure`（`"continue"` / `"error"` / 自定义函数）可调。

## 三、降级：主模型挂了怎么办

```js
const agent = createAgent({
  model: brokenModel,                                        // 主模型
  middleware: [modelFallbackMiddleware(backupModel)],        // 备胎，可以传多个，按顺序试
});
```

本课故意把主模型配成 `gpt-does-not-exist-9000`，你会看到它静悄悄地切到备用模型，用户完全无感。

生产上两种典型配法：

- **省钱型**：主用便宜的小模型，它答不动了（报错/超限）再上大模型。
- **保命型**：主用 A 家、备用 B 家。某家 API 大规模故障时你还活着 —— 这种事一年总要发生几次。

> 小技巧：本课给主模型加了 `maxRetries: 0`。因为 ChatOpenAI 自己默认还会重试 2 次，不关掉的话你得干等好几秒才看到降级发生。

## 四、刹车：Agent 会无限循环

Agent 的循环是**模型自己决定什么时候停**的。模型一旦犯轴（工具老是返回它不满意的结果），它能转到天荒地老 —— 每一圈都是真金白银。

```js
middleware: [modelCallLimitMiddleware({ runLimit: 3 })]
```

本课的"寻宝"工具每次只给一条线索，找齐 4 条得调 5 次模型，但 `runLimit: 3` 在第 3 次就把它停了。

`exitBehavior` 决定停的姿势，这个默认值值得记住：

| | 行为 | 适合 |
|---|---|---|
| `"end"`（**默认**） | 优雅收工，把"我被限流了"作为最终回答返回，**不抛异常** | 面向用户的产品：起码得有个回复 |
| `"error"` | 抛 `ModelCallLimitMiddlewareError` | 后台任务：宁可失败告警，也别交半成品 |

配套的还有：

- `threadLimit` —— 限**整个会话**累计调用数（跨多次 invoke，配合 checkpointer）
- `toolCallLimitMiddleware` —— 限**工具**调用次数，还能按 `toolName` 单独限（"搜索工具一次运行最多调 5 次"）

## 五、四道保险的完整配方

真实项目里，一个 Agent 的 middleware 数组大概长这样（顺序即语义）：

```js
middleware: [
  costMeter,                                   // 最外层：记账，什么都要记
  piiMiddleware("email", { strategy: "redact" }),  // 脱敏要在日志之内、模型之外
  modelCallLimitMiddleware({ runLimit: 10 }),  // 刹车
  modelFallbackMiddleware(backupModel),        // 降级
  toolErrorMiddleware({ onError }),            // 工具兜底
  toolRetryMiddleware({ maxRetries: 3 }),      // 最内层：贴着工具重试
]
```

## 六、练习题 📝

1. 把 `piiMiddleware("phone_cn", …)` 的策略从 `mask` 改成 `block`，重跑，观察抛出的 `PIIDetectionError`。想想什么业务该用 block。
2. 给 `get_stock` 也加上 `toolRetryMiddleware`，把 `initialDelayMs` 打印出来，验证"指数退避"（200ms → 400ms → 800ms）。
3. 把 `toolErrorMiddleware` 和 `toolRetryMiddleware` 在数组里的**顺序对调**，重跑，解释为什么重试不生效了。
4. 把第 4 步的 `runLimit` 从 3 改成 6，让寻宝猎人真的找到宝藏。再改成 `threadLimit: 6` 配合 `checkpointer` 连问两次，体会 run 和 thread 的区别。
5. 进阶：用第 15 课的 `createMiddleware` 自己实现一个"敏感词拦截"中间件 —— 检测到黑名单词就**不调 handler**，直接返回一句固定的拒绝语。

---

👉 下一课：`npm run lesson 17` —— 官方版人机协作：一行中间件干掉你在第 11 课手写的 100 行审批图。
