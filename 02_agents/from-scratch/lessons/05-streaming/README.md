# 第 05 课 · 流式：手写一个 SSE 解析器

> 阶段：体验与协议 ｜ 先修：[第 04 课](../04-agent-loop/README.md) ｜ 命令：`npm run lesson -- scratch 05`

## 要解决的日常问题

用户点了发送，界面转圈 8 秒，然后整段文字「啪」地出现。同样 8 秒，如果文字是一个字一个字出来的，用户的感受完全不同 —— 这就是流式。

它不会让模型变快一毫秒，改变的只是「等待是否可见」。

## 先理解：SSE 只有两条规则

服务端发送事件（Server-Sent Events，SSE）的格式极简：

```text
data: {"choices":[{"delta":{"content":"订单"},"finish_reason":null}]}

data: {"choices":[{"delta":{"content":" SR-1024"},"finish_reason":null}]}

data: [DONE]
```

- 每一帧以 `data:` 开头，以**空行**（`\n\n`）结束。
- 最后一帧是 `data: [DONE]`，它**不是 JSON**，直接 `JSON.parse` 会抛错。

每一帧里是 `delta`（增量），不是完整消息。你要自己把这些增量拼回一条消息。

## 动手运行

```bash
npm run lesson -- scratch 05
```

本机实测（模拟模型，每片 12 ms）：

| 指标 | 值 | 说明 |
|---|---|---|
| 收到帧数 | 9 | 一次回答被切成 9 片 |
| 首字延迟 | 12 ms | 用户感知到的「开始说话」时间 |
| 全部完成 | 90 ms | 非流式请求下用户要等的就是这个 |
| 正文长度 | 37 字 | 拼起来和非流式结果一致 |

**首字延迟才是流式的 KPI**，不是总时长。

> **真实模型上的实测**：同一段代码换成 DeepSeek 思考模型，一次回答被切成 **499 帧**，首字延迟 **2,430 ms**、总时长 4,194 ms。思考模型要先想完再开口，首字延迟比模拟模型高两个数量级 —— 这个数只能自己量，不能照抄别人的。

## 读代码：两个一定会踩的坑

**坑一：不缓冲就解析。** 一个网络包可能把一帧切成两半：

```text
data: {"choices":[{"delta":{"content":"没问"}}]}\n\ndata: {"choices":[{"delt
```

逐块直接 `JSON.parse` 会一个成功、一个抛错。正确做法是先把数据追加到缓冲区，再按空行切出完整帧：

```js
buffer += chunk;
let cut;
while ((cut = buffer.indexOf("\n\n")) >= 0) {
  const line = buffer.slice(0, cut).trim();
  buffer = buffer.slice(cut + 2);
  if (!line.startsWith("data:")) continue;
  const payload = line.slice(5).trim();
  if (payload === "[DONE]") continue;
  handle(JSON.parse(payload));
}
```

**坑二：工具参数是一个字一个字到的。** 本机实测的分片：

```text
arguments 分片："{\"order_" + "id\":\"SR-" + "1024\"}"
拼完才是合法 JSON：{"order_id":"SR-1024"}
```

所以必须**按 `index` 累加字符串**，等 `finish_reason` 到了再解析。中途解析必然失败。聚合逻辑在 [`lib/sse.js`](../../lib/sse.js) 的 `collect()`，后面的课直接用它。

## 关于计费：流式默认拿不到 usage

| 方式 | `usage` | 怎么办 |
|---|---|---|
| 非流式 | 返回 | 直接读 `usage` |
| 流式 | 多数服务默认不返回 | 请求里加 `stream_options:{include_usage:true}`，或本地估算 |

本系列在流式下用 [`lib/tokens.js`](../../lib/tokens.js) 估算，并在课程里标明是估算值。成本统计不能默认「流式和非流式一样」。

## 只改一件事

1. 把缓冲那一行 `buffer += chunk` 改成 `buffer = chunk`，故意制造坑一，看它在哪一帧炸。
2. 设 `ROCK_MOCK_DELAY=100` 再跑一次，体会首字延迟和总时长的区别。
3. 在打字机效果里加一个「按句号断句才输出」的逻辑 —— 这是真实产品里常见的折中（更稳重，但首字延迟变大）。

## 检查理解

1. 解析 SSE 必须处理哪三件事？
2. 流式改善的是哪个指标？它会提高吞吐量吗？
3. 为什么不能在工具参数拼完之前就 `JSON.parse`？
4. 流式下怎么拿到或估算 token 用量？

下一课：[第 06 课 · 结构化输出](../06-structured-output/README.md)。
