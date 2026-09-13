# 第 02 课 · 读懂 Agent 的行动轨迹 🔍

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 02`。先看输入和输出，再读原理与源码。


> 🌱 阶段一 · 入门 ｜ 预计 20 分钟 ｜ `npm run lesson -- claude 02` / `python run.py 02`

上一课我们只看了最后的 `result`。这一课，我们把「弹幕」一条条拆开，看清 Agent 到底**想了什么、做了什么**。

## 你将学会

- `query()` 吐出的四种主要消息：`system` / `assistant` / `user`（工具结果）/ `result`
- 从 `assistant` 消息里读出「文本块」和「工具调用块」
- 看懂**一次 Agent 循环**的完整链条

## 一、消息流里有哪些「弹幕」？

| 消息 `type` | 里面是什么 | 你通常关心 |
|---|---|---|
| `system`（`subtype="init"`）| 会话初始化：`session_id`、可用工具清单 | 拿 `session_id`（第 09 课用） |
| `assistant` | Claude 这一步的输出，是一串**块**：文本块 `text` / 工具调用块 `tool_use` / 思考块 `thinking` | 它想说什么、想调什么工具 |
| `user` | 工具跑完，结果（`tool_result` 块）被塞回对话 | 工具返回了什么 |
| `result` | 整个任务结束：最终答案、耗时、花费 | 最终答案 `result` |

## 二、从 `assistant` 里挖出「块」

**JavaScript**（块在 `message.message.content`，每块有 `.type`）：
```js
for (const block of message.message.content) {
  if (block.type === "text")     console.log(block.text);
  if (block.type === "tool_use") console.log(block.name, block.input);
}
```

**Python**（块在 `message.content`，用 `isinstance` 判断类型）：
```python
for block in message.content:
    if isinstance(block, TextBlock):    print(block.text)
    if isinstance(block, ToolUseBlock): print(block.name, block.input)
```

> ⚠️ **记住这个不对称**（JS/Python 唯一让人踩坑的地方）：
> - 块的位置：JS 在 `message.message.content`（多一层 `.message`），Python 在 `message.content`。
> - `session_id`：JS 在 `message.session_id`，Python 在 `message.data["session_id"]`。

## 三、这条链，就是「Agent 循环」本尊

跑起来你会看到类似这样的顺序：

```
⚙️  system  会话初始化
🔧 tool_use  Glob({...})        ← Claude 说「我要找文件」
   ↳ 结果    找到了 12 个文件      ← 工具跑完，结果塞回去
🔧 tool_use  Read({...})         ← Claude 说「我再读一下 README」
   ↳ 结果    # Claude Agent ...   ← 结果塞回去
🤖 Claude   这里放的是……          ← Claude 综合信息，给出最终回答
🏁 result   任务结束
```

第 00 课那个 `while` 循环 —— **SDK 就是这么帮你跑的**。现在你亲眼看到了每一步。

## 四、以后不用每次手写

[lib/trace.js](../../lib/trace.js) / [lib/trace.py](../../lib/trace.py) 里封装好了 `printMessage` / `print_message`，后面几课直接 `import` 复用。但这一课请你**亲手拆一遍**，印象最深。

## 五、练习题 📝

1. 把任务换成「找出目录里最大的文件」，观察它调用工具的**顺序**。
2. 试着也打印 `thinking` 块（JS：`block.type === "thinking"` 的 `block.thinking`；Python：`isinstance(block, ThinkingBlock)` 的 `block.thinking`）。
3. 数一数一次任务里，`assistant` 和 `user` 消息**各出现了几次** —— 这就是「多轮」的含义。

---

👉 下一课：`npm run lesson -- claude 03` —— 给 Agent 一个「人格」，让它按你的风格干活。
