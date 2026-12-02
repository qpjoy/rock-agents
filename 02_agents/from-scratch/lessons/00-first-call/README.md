# 第 00 课 · 一次裸请求：模型到底返回了什么

> 阶段：手写地基 ｜ 先修：[01.4 从一个工具到 Agent 循环](../../../../01_foundations/04_agent_loop/README.md) ｜ 命令：`npm run lesson -- scratch 00`
>
> 本系列不装任何第三方库，只用 Node.js 自带的 `fetch`。没有配 `.env` 也能跑完全部 17 课：会自动切到内置模拟模型，并在第一行标明。配置方式见 [00 起步](../../../../00_start/README.md)。

## 要解决的日常问题

你想让程序「问一下 AI」。网上的教程第一句就是 `pip install` 或 `npm install some-sdk`，然后你照着抄，程序跑起来了，但你并不知道刚才发生了什么：谁在等网络？钱花在哪？为什么第二次提问它就不记得第一次了？

这一课把 SDK 拿掉，只留一次 HTTP 请求。看懂这一个 JSON，后面十六课都是在它上面加东西。

## 先理解：一次模型调用就是一次 POST

模型服务是一个普通的 HTTP 接口。你往 `{BASE_URL}/chat/completions` 发一个 JSON，它回一个 JSON。请求体里最重要的是 `messages` 数组，每条消息有 `role` 和 `content` 两个字段：

| role | 谁在说话 | 典型内容 |
|---|---|---|
| `system` | 你给助手定的规矩 | 「你是石头电器的售后助手，只回答售后问题」 |
| `user` | 用户 | 「订单 SR-1024 到哪了？」 |
| `assistant` | 模型自己之前说过的话 | 「你好，方便提供订单号吗？」 |
| `tool` | 工具执行结果（第 03 课） | `{"status":"已发货"}` |

模型**不保存**任何东西。它只看这一次请求里的数组，回答完就忘干净。所谓「多轮对话」，是你的程序把历史消息原样重发一遍。这一点是后面记忆、成本、上下文裁剪所有话题的根。

## 动手运行

```bash
npm run lesson -- scratch 00
```

```bash
npm run lesson -- scratch 00 --raw   # 顺便打印完整响应 JSON
```

你会看到三步：打印请求体 → 发出去并解剖响应 → 验证「它真的不记得」。响应里要盯住这几个字段：

| 字段 | 含义 |
|---|---|
| `choices[0].message.content` | 这次的回答正文 |
| `choices[0].finish_reason` | `stop` 说完了；`tool_calls` 表示它想调用工具（第 02 课） |
| `usage.prompt_tokens` | 输入计费量，由你发过去的内容决定 |
| `usage.completion_tokens` | 输出计费量 |
| `model` | 服务端实际使用的模型，和你请求里写的可能不同 |

第 3 步会连发两次同样的问题「刚才我问的是什么？」：不带历史时模型回答「上下文里找不到」，把上一轮问答塞回数组后它才答得出来。这不是记忆力问题，是你有没有把历史带上的问题。

## 读代码

先读 [`lessons/00-first-call/main.js`](main.js)：它只做三件事 —— 组装 `messages`、调用 `complete()`、打印字段。

再读 [`lib/model.js`](../../lib/model.js)。这是整个系列唯一的模型入口，一共不到 120 行，核心就是这段：

```js
const res = await fetch(`${cfg.baseURL}/chat/completions`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
  body: JSON.stringify({ model: cfg.model, ...request, stream: false }),
  signal: AbortSignal.timeout(timeoutMs),
});
```

没有配 `.env` 时，它会换成 [`lib/minillm.js`](../../lib/minillm.js) —— 一台按关键词走的状态机，产出的报文结构和真实接口完全一致。它的语言能力是假的，但 `tool_calls`、`usage`、流式分片这些形状是真的。读它的源码，你会非常清楚「模型返回了什么」这件事。

## 只改一件事

1. 把 `system` 消息删掉，再跑一次：回答的语气和边界有什么变化？
2. 在 `messages` 里加一条假的 `assistant` 消息（比如「你的订单已经退款了」），然后问「我的订单状态怎么样」。你会发现模型会顺着这条假历史往下说 —— **历史是可以被伪造的，这就是上下文注入风险的来源**。
3. 把 `temperature` 从 0 改成 1，连跑三次。真实模型的回答会不一样；模拟模型不会，因为它不是模型。

## 检查理解

1. 模型是如何「记住」上一轮对话的？如果不带历史会怎样？
2. `usage.prompt_tokens` 由什么决定？为什么对话越长它越大？
3. `finish_reason` 可能有哪些值，分别意味着程序下一步该做什么？
4. 为什么说「请求成功」不等于「回答正确」？

下一课：[第 01 课 · 上下文就是一切](../01-context/README.md)。
