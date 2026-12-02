# 第 04 课 · 20 行写出 Agent 循环

> 阶段：手写地基 ｜ 先修：[第 03 课](../03-tool-runtime/README.md) ｜ 命令：`npm run lesson -- scratch 04`

## 要解决的日常问题

查订单要一步，退款要三步：先确认订单、再确认政策、最后提交。用户只说了一句「我要退款」。谁来决定下一步做什么？

答案是：模型决定，程序执行，循环把两者串起来。这一课是整个系列的心脏。

## 先理解：Agent = 模型 + 工具 + 带停止条件的循环

```js
for (let step = 1; ; step++) {
  if (step > maxSteps) return { stop: "max_steps" };          // ① 停止条件
  const response = await complete({ messages: history, tools }); // ② 模型判断
  const calls = toolCallsOf(response);
  history.push(messageOf(response));
  if (!calls.length) return { stop: "answer", answer: ... };  // ③ 没有工具请求 = 说完了
  for (const call of calls) {                                  // ④ 程序执行
    const result = await execute(call.name, call.args);
    history.push({ role: "tool", tool_call_id: call.id, name: call.name, content: result.content });
  }
}
```

就这些。所有 Agent 框架的核心都是这段代码的变体，区别只在于：谁管状态、怎么扩展、怎么恢复。**这三样是框架的价值，循环本身不是。**

## 动手运行

```bash
npm run lesson -- scratch 04
```

任务：「我的扫地机器人老是卡住，订单 1024，我想退款。」本机实测轨迹：

| 轮次 | 谁在动 | 做了什么 | 本轮输入 tokens |
|---|---|---|---|
| 1 | 模型判断 | `get_order({order_id:"1024"})` | 458 |
| | 程序执行 | 参数不合法，错误交回 | — |
| 2 | 模型判断 | `get_order({order_id:"SR-1024"})` | 534 |
| | 程序执行 | ok | — |
| 3 | 模型判断 | `quote_refund` | 624 |
| 4 | 模型判断 | `issue_refund` | 705 |
| 5 | 模型判断 | 给出最终回答 | 773 |

两个必须注意的现象：

**一、成本不是线性的。** 每一轮都要把**全部历史**重发一次，所以输入 token 一路从 458 涨到 773，历史从 2 条长到 11 条。五轮下来累计约 3,000 输入 tokens，而用户只说了一句话。第 07 课专门解决这件事。

**二、这个循环现在很危险。** 第 2 步的输出是：

```text
刚刚这一轮里，程序真的执行了退款：[{"order_id":"SR-1024","amount":2399,...}]
```

模型说退，程序就退了 2399 元，没有任何人确认。**第 12 课会给它加审批门**。在那之前，请不要把这个版本接到任何真实的写接口上。

## 读代码

第 3 步演示上限真的会生效：模拟模型下打开教学开关（`ROCK_STUBBORN`）让它永远重复请求同一个工具，三轮后被 `maxSteps` 截断；真实模型下课程把 `maxSteps` 压到 1，一样会看到停止原因 `max_steps`、而且**没有答案**——被上限截断的任务需要你自己兜底。

> **真实模型上的差异**：DeepSeek 实测时模型自己没提交退款，只报了价、然后反问用户。课程这时会替它调一次 `issue_refund`，证明执行器**一道闸都没有**。别把「这次模型没退」当成安全：换个措辞、换个模型它就退了。安全来自第 12 课的审批门，不是模型的脾气。

```js
if (step > maxSteps) return { stop: "max_steps" };
// 也常见：总 token 上限、总耗时上限、同一工具重复次数上限
```

这一行不能省。模型不会自己保证收敛：提示词写得含糊、工具结果反复失败、或者它就是进了一个「查了又查」的局部循环 —— 没有上限的循环不是 Agent，是事故。第 13 课会把四种上限都补齐。

本课的循环已经抽到 [`lib/loop.js`](../../lib/loop.js)，多了钩子（`onAssistant` / `onToolResult` / `onStop`）、`maxTokens` 预算和可替换的 `client`，后面每一课都用它。

## 只改一件事

1. 把 `maxSteps` 改成 2，看它停在哪里，以及用户会看到什么（答案是：什么都没有 —— 这就是为什么超预算也要给用户一个说法）。
2. 把工具列表里的 `quote_refund` 去掉，观察循环怎么绕过缺失的能力。
3. 在 `onEvent` 里把每一轮的完整 `history` 打出来，亲眼看它怎么变长。

## 检查理解

1. 循环退出的条件有哪些？哪一个是「正常结束」？
2. 为什么轮次越多越贵？贵在输入还是输出？
3. 工具失败之后，循环为什么还能继续？
4. 这一课的实现有什么安全问题，应该在哪一层解决？

下一课：[第 05 课 · 流式输出](../05-streaming/README.md)。
