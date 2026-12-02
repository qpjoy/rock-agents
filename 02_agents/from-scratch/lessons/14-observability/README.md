# 第 14 课 · 可观测性：trace、落盘与回放

> 阶段：安全与运维 ｜ 先修：[第 13 课](../13-reliability/README.md) ｜ 命令：`npm run lesson -- scratch 14`

## 要解决的日常问题

用户投诉「昨天下午它给我的保修答复是错的」。你打开日志，看到十几行 `console.log("调用工具")`。你答不出三个最基本的问题：

1. 模型当时**看到了什么**（完整上下文）？
2. 它**决定做什么**（哪个工具、什么参数）？
3. 工具**真的返回了什么**？

## 先理解：要结构化事件，不要散装日志

```js
trace.emit("model", { step, decided: "get_order", chars: 0 });
trace.emit("tool",  { name: "get_order", ok: true, ms: 0.2, bytes: 150 });
trace.emit("stop",  { stop: "answer", why: "模型给出了最终回答" });
```

本机实测的一条完整 trace：

```text
at(ms)  事件   细节
1       model  第 1 轮 → get_order
1       tool   get_order ok 0.2ms 150B
1       model  第 2 轮 → quote_refund
2       tool   quote_refund ok 0ms 135B
2       model  第 3 轮 → issue_refund
2       tool   issue_refund ok 0.3ms 70B
2       model  第 4 轮 → answer
2       stop   answer：模型给出了最终回答
```

落盘成 JSONL（一行一个事件），方便 `grep`、导入数据库、接 OpenTelemetry。

## 一次运行要能一眼看出健康状况

| 指标 | 本次 | 该警惕什么 |
|---|---|---|
| 模型轮数 | 4 | 轮数持续变多 = 提示词或工具描述有问题 |
| 工具调用 | 3 | 远多于轮数 = 可能在重复调用 |
| 工具失败 | 0 | 失败率上升 = 参数生成退化或下游故障 |
| 总耗时 | 2 ms | P95 比均值更重要 |
| 输入 tokens | 2,302 | 按会话统计，才能发现「越聊越贵」 |

**日志里不要写 API Key、用户手机号、完整地址。** trace 会被导出、被转发、被截图。需要定位到人时记脱敏 id（`user_7f3a`），订单号这类业务 id 可以记。

## 录像带回放：不花一分钱复现

[`lib/trace.js`](../../lib/trace.js) 里的 `cassette()` 把「请求 → 响应」按哈希存成一个 JSON：

```js
const tape = cassette("data/cassette.json");
await runAgent({ ..., client: tape.recording(complete) });  // 录
await runAgent({ ..., client: tape.replaying() });          // 放（不联网）
```

本机实测对比：

| 对比项 | 录制那次 | 回放这次 |
|---|---|---|
| 最终回答 | 已为订单 SR-1024 办理退款 2399… | 完全一致 |
| 轮数 | 4 | 4 |
| 模型请求数 | 4 | **0** |
| 是否联网 | 是 | 否 |

用途有三个：复现线上问题、给第 15 课的评测当固定样本、在 CI 里跑测试**不花钱**。

第 4 步故意改了一个字的输入，回放直接报错：

```text
盒带里没有这条请求（key=fe3199e32bbfcb7a）：说明输入变了，回放失效
```

这是特性不是 bug：盒带按「消息 + 工具列表」的哈希索引，提示词改了，key 就变了 —— 它在提醒你「你改的东西确实会影响模型输入」。

## 读代码：trace 事件的字段设计

```js
{ runId, step, kind: "model"|"tool"|"stop",
  model, promptTokens, completionTokens,
  toolName, argsHash, ok, ms,
  // 不记：API Key、手机号、完整地址、身份证号
}
```

`argsHash` 而不是 `args` 原文，是一种常见折中：既能判断「是不是同一次调用」，又不把用户数据写进日志。真要排错时，再去有权限的系统里查完整参数。

## 只改一件事

1. 把 `trace.emit("tool", ...)` 里的 `bytes` 换成 `content` 原文，看 JSONL 体积涨多少 —— 然后你就明白为什么生产环境要采样。
2. 删掉 `data/cassette.json` 再跑一次，观察「录 → 放」的完整流程。
3. 把录制时的 `system` 提示改一个字，确认回放失效（key 变了）。

## 检查理解

1. 排查 Agent 问题需要回答哪三个问题？
2. 结构化事件比 `console.log` 多给了你什么？
3. 录像带回放有哪三个用途？它为什么会「失效」？
4. trace 里哪些字段绝对不能记？业务 id 可以记吗？

下一课：[第 15 课 · 评测](../15-evaluation/README.md)。
