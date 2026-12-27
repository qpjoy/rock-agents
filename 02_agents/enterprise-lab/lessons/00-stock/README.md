# 第 00 课 · 库存助手只查一件事

新团队需要 8 台显示器。仓库有几台能领？如果一个模型只读过这句话，它知道的是需求量 8，对仓库里的可用数量仍一无所知。我们用一个只读工具把缺的事实补上。

网页里点「打开交互图解」，先选择「显示器 · 正常查询」，再逐步切换「对应源码」和「消息 JSON」。也可以从项目根目录直接打开 `docs/stock-lab.html`。图解在构建时执行本课代码，拦截请求并用模拟器代替远程模型。图上展示的库存来自本地查询，模型回复为教学模拟。

## 先跑一遍

在 rock-agents 根目录执行以下命令。默认离线，[系列指南](../../README.md) 说明了如何切换到真实 DeepSeek。

```bash
npm run lesson -- enterprise 00 --trace
```

先找终端里的四行记录。第一行是模型请求调用的工具和参数，第二行是程序实际查出的记录。最后两行分别展示模型的草稿和程序核验后的答复。

```text
[库存助手 · 第 1 轮] stock {"item":"显示器"}
[工具返回] {"item":"显示器","stock":3}
[模型草稿 · 未核验] 显示器可用库存为 3。
[助手] [库存记录] 显示器 · 3 件可用。
```

这次执行包含两轮模拟模型调用和一次本地查询。默认模式不产生网络请求。加 `--live` 时才把问题、工具说明和后续结果发给 DeepSeek，模型可能选择不同的步骤，也会消耗 API 额度。

## 拆开看

**① 谁启动了程序？** [运行器](../../../../scripts/run.js) 根据 `enterprise 00` 定位 [main.js](main.js)。文件最下面的 `start(...)` 把默认问题和 `checkStock` 交给 [cli.js](../../lib/cli.js)。命令行创建模型客户端，执行 `run(ctx, question)`，这里的 `run` 指向 `checkStock`。

**② 模型凭什么知道有库存工具？** 先看 [main.js](main.js) 第 6–13 行。程序定义工具，再把它交给 `ask`。

```js
export const stock = tool("查询一种商品的可用库存。", {item: itemField},
  ({item}) => ({item, stock: catalog[item].stock}));
```

`tool` 接收用途、参数定义和本地函数。`tools: {stock}` 是 JavaScript 对象简写，相当于 `tools: {stock: stock}`。左边这个键就是模型会看到的工具名。若只是定义函数，却没有注册到本轮的工具表，模型就收不到它的说明。

[agent.js](../../lib/agent.js) 第 12–19 行把注册表变成接口要求的 `tools` 数组。每项有名称、用途和参数要求。`run` 函数没有被打包，模型也无法读取 [catalog.js](../../lib/catalog.js) 里的数字。

```json
{
  "type": "function",
  "function": {
    "name": "stock",
    "description": "查询一种商品的可用库存。",
    "parameters": {
      "type": "object",
      "properties": {
        "item": {"type": "string", "enum": ["显示器", "键盘", "耳机"]}
      },
      "required": ["item"],
      "additionalProperties": false
    }
  }
}
```

**③ 模型如何选？** 真实请求同时给模型用户问题、系统指令、历史消息和工具说明。模型据此生成普通回答或工具调用。这里系统指令点名“先调用 stock”，也只提供这一个工具。第 00 课主要演示什么时候应该调用、该填什么参数、何时需要追问。

[model.js](../../lib/model.js) 第 22–31 行没有设置 `tool_choice`。提供工具时 DeepSeek 默认采用 `auto`，指令能引导模型，但不能保证调用成功。离线时 [simulate.js](../../lib/simulate.js) 第 21–25 行使用明确的分支规则模仿这个选择。真实模型不会运行这段模拟器。

**④ 怎么触发本地函数？** 在图解第 3 步点「消息 JSON」。模型提出的请求长这样，注意 `arguments` 是 JSON 字符串。`demo-2` 是模拟器给本次调用的编号。

```json
{
  "role": "assistant",
  "content": null,
  "tool_calls": [{
    "type": "function",
    "id": "demo-2",
    "function": {"name": "stock", "arguments": "{\"item\":\"显示器\"}"}
  }]
}
```

[agent.js](../../lib/agent.js) 第 32–46 行先检查编号有没有用过，检查工具名是否注册，再解析参数并[校验类型和枚举](../../../from-scratch/lib/validate.js)。校验通过才执行 `await spec.run(args)`，对应上面的本地查询函数。函数从库存表读取数字 3。模型如果编造了一个工具名，程序就在白名单检查处停止。

**⑤ 为什么还要问第二次？** 第一轮模型只提出请求。工具是在模型返回以后才执行的，所以程序需要再把结果交给它。执行循环会把助手原来的调用请求和下面的结果一起放回消息列表。

```json
{
  "role": "tool",
  "tool_call_id": "demo-2",
  "content": "{\"item\":\"显示器\",\"stock\":3}"
}
```

两条消息通过相同编号配对。第二轮请求带着 `system → user → assistant(tool_calls) → tool` 四条消息。模型这时才有证据回答库存为 3。图解第 6 步可以查看完整请求体。

**⑥ 什么时候停？** [agent.js](../../lib/agent.js) 第 22–30 行检查 `tool_calls`，如果没有新的工具请求而且正文非空，就返回草稿与已成功执行的工具证据。程序还限制最多 5 轮、6 次工具请求，避免循环失控。

[main.js](main.js) 第 14–19 行最后核对商品与证据。商品明确却缺少对应记录时直接报错。有记录时，最终数字取自 `row.result.stock`。这样即使草稿把 3 写成 8，也不会改变终端显示的库存。

## 动手改一处

```bash
npm run lesson -- enterprise 00 "耳机库存有多少？" --trace
npm run lesson -- enterprise 00 "仓库还有什么？" --trace
```

耳机有库存记录，数值为 0。第二个问题缺少商品名，助手应该先追问。用图解分别切换这两个场景，比较查询次数。再选择「未授权调用」，观察程序如何拒绝本课没有开放的 `quote`。该错误是教学时故意注入的。

**想一想**，用户需要 8 台显示器，尚未查库存时，能直接报价 8 台吗？到 [第 01 课](../01-budget/README.md) 看第二个工具如何依赖第一个工具的结果。

进一步阅读 [DeepSeek 工具调用](https://api-docs.deepseek.com/zh-cn/guides/tool_calls/) 和 [对话补全参数](https://api-docs.deepseek.com/zh-cn/api/create-chat-completion)。
