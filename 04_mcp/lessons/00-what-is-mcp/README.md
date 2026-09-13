# 第 00 课 · MCP 到底是什么：把协议拆开看 🔌

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 00`。先看输入和输出，再读原理与源码。


> 🧭 阶段一 · 认识协议 ｜ 预计 25 分钟 ｜ `npm run lesson -- mcp 00` / `python run.py 00`

这一课**不用任何 SDK 的客户端**。我们手写 JSON-RPC 报文，直接塞进 Server 的标准输入，再读它标准输出吐出来的东西。跑完这一课，MCP 对你就没有神秘感了。

## 你将学会

- MCP 到底是什么（剧透：没有魔法）
- stdio 传输的分帧规则
- 三条核心消息：`initialize` / `tools/list` / `tools/call`
- 请求 vs 通知的区别
- 两种错误的本质区别，以及为什么这个设计很讲究

## 一、一句话说清 MCP

很多人以为 MCP 是什么高深的 AI 技术。**不是。** 它就三条：

```
① 传输层：stdio（子进程的标准输入输出）或 HTTP
② 消息格式：JSON-RPC 2.0，一行一条 JSON
③ 一份约定好的方法名清单：initialize / tools/list / tools/call / resources/read / prompts/get ……
```

就这样。你现在就能用 `echo` 和管道手动跟一个 MCP Server 对话 —— 本课干的就是这件事。

## 二、分帧规则简单到不能再简单

```
一条消息 = 一行 JSON + \n
```

没有长度头，没有二进制帧，没有握手魔法。所以本课的"客户端"只有十几行：

```js
child.stdout.on("data", (chunk) => {
  buffer += chunk.toString();
  const lines = buffer.split("\n");
  buffer = lines.pop();           // 最后一段可能是半条，留着
  for (const line of lines) handle(JSON.parse(line));
});
```

> ⚠️ 正因为 stdout 被协议占用了，**Server 里绝对不能 `console.log` / `print`** —— 一句调试输出就会把协议流冲坏。日志要走 stderr。这是新手第一大坑，第 05 课会专门讲。

## 三、第一条消息：initialize

```json
→ {"jsonrpc":"2.0","id":1,"method":"initialize","params":{
     "protocolVersion":"2025-06-18",
     "capabilities":{},
     "clientInfo":{"name":"手写客户端","version":"0.0.1"}}}

← {"jsonrpc":"2.0","id":1,"result":{
     "protocolVersion":"2025-06-18",
     "capabilities":{"tools":{...},"resources":{...},"prompts":{...}},
     "serverInfo":{"name":"echo-server","version":"1.0.0"}}}
```

握手做三件事：**对版本**、**交换能力**、**互报名号**。

`capabilities` 是双向的：客户端说"我支持 sampling / roots / elicitation 吗"，Server 说"我有 tools / resources / prompts 吗"。**双方都只用对方声明支持的功能** —— 这是协议能平滑演进的关键。

握手后客户端必须再发一条**通知**：

```json
→ {"jsonrpc":"2.0","method":"notifications/initialized"}
```

**没有 `id` 的消息就是通知，对方不回复。** 这是 JSON-RPC 的规矩，不是 MCP 发明的。

## 四、tools/list：你都会点啥

```json
← {"tools":[{
     "name":"echo",
     "description":"把你说的话原样回给你",
     "inputSchema":{"type":"object","properties":{"text":{"type":"string"}},"required":["text"]}}]}
```

**就这三样：名字、描述、参数 schema。** 客户端会把它们塞进模型的提示词里，模型据此决定调不调、怎么调。

所以 `description` 写得好不好，直接决定你的工具能不能被用对 —— 它不是注释，**它是提示词**。

## 五、tools/call：真的调一下

```json
→ {"method":"tools/call","params":{"name":"echo","arguments":{"text":"石头你好"}}}
← {"result":{"content":[{"type":"text","text":"你说的是：石头你好"}]}}
```

`content` 是个**数组**，因为一个工具可以同时返回文字、图片、甚至嵌入的资源。

### 🔍 顺便看个 JS / Python 的差异

同样一个 echo 工具，Python 版的返回多了一样东西：

```jsonc
// JS
{"content":[{"type":"text","text":"你说的是：石头你好"}]}

// Python
{"content":[{"type":"text","text":"你说的是：石头你好"}],
 "isError":false,
 "structuredContent":{"result":"你说的是：石头你好"}}   // ← 多了这个
```

Python 的 `MCPServer` 会**根据函数的返回类型标注自动生成结构化输出**（`-> str` 就包成 `{"result": ...}`）。JS 那边要你自己在 `outputSchema` 里声明。

这是本教程双语对照的价值：**同一个协议，两边 SDK 的"贴心程度"不一样，不对照根本发现不了。**

## 六、两种错误，别搞混

这是 MCP 设计里很讲究的一点。

### ① 协议级错误 → `error` 字段

```json
→ {"id":4,"method":"完全不存在的/方法"}
← {"id":4,"error":{"code":-32601,"message":"Method not found"}}
```

`-32601` 是 JSON-RPC 的标准错误码。这类错误是**客户端的锅**，模型看不到。

### ② 工具级错误 → 正常 `result` + `isError: true`

```json
→ {"method":"tools/call","params":{"name":"不存在的工具"}}
← {"result":{"content":[{"type":"text","text":"MCP error -32602: Tool 不存在的工具 not found"}],
             "isError":true}}
```

**注意：连"工具压根不存在"这种情况，SDK 也包成了 isError 结果，而不是协议错误。**

为什么？

> 工具失败要**给模型看**，因为模型能自己纠正：订单号打错了就换一个再查，API 超时了就重试。这正是 Agent 循环该干的事。
>
> 反过来，如果包成协议错误，整个请求就崩了 —— 用户看到的是一个 500，而不是"抱歉，没找到这个订单"。

| | 去哪 | 模型看得到吗 | 谁来处理 |
|---|---|---|---|
| 协议级 | `error` 字段 | ❌ | 客户端代码 |
| 工具级 | `result` + `isError` | ✅ | **模型自己** |

写 Server 时记住：**业务上的失败，永远走 isError，别抛异常。**

## 七、所以 MCP 解决了什么

```
没有 MCP：M 个 AI 应用 × N 个数据源 = M×N 套定制对接
有了 MCP：M + N。Server 写一次，所有 MCP 客户端通用。
```

现在支持 MCP 的客户端：Claude Code、Claude 桌面版、Cursor、Windsurf、Zed、Cline，以及各种 Agent 框架（本仓库 [LangChain 篇第 23 课](../../../02_agents/langchain/lessons/23-mcp/README.md) 就接了一个）。

**你写一个 Server，上面这些全都能用。** 这就是"AI 应用的 USB-C 接口"的含义。

## 八、练习题 📝

1. 把 `echo-server.js` 里工具的 `description` 改掉，重跑，观察 `tools/list` 返回的变化。
2. 手动发一条 `resources/list`，看这个只有工具的 Server 怎么回复。
3. 故意发一条**不合法的 JSON**（比如少个引号），看 Server 的反应。想想为什么真实客户端必须能容忍这种情况。
4. 在 `echo` 工具里加一句 `console.log("debug")`（Python 里 `print("debug")`），重跑 —— 亲眼看看它是怎么把协议冲坏的。**这个坑你踩一次就永远记住了。**
5. 对照着看 `main.js` 和 `main.py`：Python 的 `readline()` 是同步阻塞的，JS 是 `on("data")` 回调 —— 同一个协议，两种语言的 IO 模型完全不同。

---

👉 下一课：`npm run lesson -- mcp 01` / `python run.py 01` —— 用 SDK 写你的第一个真正有用的 Server。
