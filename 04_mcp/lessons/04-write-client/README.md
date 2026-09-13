# 第 04 课 · 手写 Client：把握手的每一步拆开看 🤝

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 04`。先看输入和输出，再读原理与源码。


> 🔧 阶段二 · 客户端与调试 ｜ 预计 30 分钟 ｜ `npm run lesson -- mcp 04` / `python run.py 04`

前三课你一直在写 Server。这一课换个身份：**Claude Code / Cursor 这些客户端，在你看不见的地方到底替你做了什么。**

搞清楚这个，你写 Server 时才知道对面能接受什么、会怎么用你。

## 你将学会

- 客户端的三层结构
- 能力协商为什么不是走过场
- 多 Server 聚合，以及那个**最隐蔽的同名工具 bug**
- 客户端必须假设 Server 不可靠

## 一、三层结构

```
┌─────────────────────────────────────────────────────┐
│ 你的应用（决定何时调工具、怎么把结果给模型）        │
├─────────────────────────────────────────────────────┤
│ Client / ClientSession —— 会话：握手、能力协商、配对 │
├─────────────────────────────────────────────────────┤
│ Transport —— 管道：stdio 子进程 / HTTP              │
└─────────────────────────────────────────────────────┘
```

第 00 课我们手搓的那个"客户端"，其实就是把下面两层压成了 30 行。

## 二、握手：一处 JS / Python 的关键差异

<table>
<tr><th>JavaScript</th><th>Python</th></tr>
<tr><td>

```js
const client = new Client(
  { name: "my-client", version: "1.0.0" },
  { capabilities: { roots: { listChanged: true }, sampling: {} } },
);
await client.connect(transport);
// ↑ connect() 内部就做了 initialize
//   + notifications/initialized
```

</td><td>

```python
async with stdio_client(params) as (read, write):
    async with ClientSession(read, write) as session:
        init = await session.initialize()   # ⚠️ 要自己调
```

</td></tr>
</table>

**JS 的 `connect()` 顺手把 `initialize` 做掉了；Python 的 `ClientSession` 只建会话，`initialize()` 得你自己调。** 忘了调的话，后面所有请求都会失败，而报错信息不会告诉你原因。

## 三、能力协商不是走过场

握手时双方交换 `capabilities`。这决定了两件事：

**① Server 声明了什么，你才该调什么。**

```
✅ tools
✅ resources
✗  prompts（没有，别调）
✗  logging（没有，别调）
```

写通用客户端时，这一步决定了你的 UI 要不要显示"资源""命令"这些入口。硬调一个 Server 没声明的能力，轻则报错，重则拿到不可预期的行为。

**② 你声明了什么，Server 才敢反过来请求你。**

```js
capabilities: {
  roots: { listChanged: true },   // 我能告诉你我允许访问哪些目录
  sampling: {},                   // 我允许你反过来请求我调模型
}
```

Python 那边是通过给 `ClientSession` 传 `sampling_callback` / `list_roots_callback` 来自动声明的。

**这是 MCP 里最容易被忽略的一点：Server 可以反过来请求客户端。** 第 07 课会展开。

## 四、⚠️ 多 Server 聚合：最隐蔽的那个 bug

真实客户端都同时连多个 Server。本课的两个 Server **都有一个叫 `search` 的工具**：

```
weather / search      搜索城市天气
weather / forecast    查未来三天预报
dictionary / search   查一个词的释义      ← 撞了
```

如果你天真地 `allTools.push(...tools)`，后连上的会**静默覆盖**先连上的。没有报错，没有警告，只是模型有时候会拿到一个完全不相干的结果。

所有真实客户端的解法都一样：**加前缀**。

```js
registry.set(`mcp__${serverKey}__${tool.name}`, { serverKey, toolName: tool.name });
```

```
mcp__weather__search
mcp__weather__forecast
mcp__dict__search
```

这就是你在 Claude Code 里看到的 `mcp__<server>__<tool>` 命名的由来 —— 不是为了好看，是为了**防撞车**。

然后调用时要能路由回去：

```js
async function callAggregated(fullName, args) {
  const { serverKey, toolName } = registry.get(fullName);
  return clients.get(serverKey).callTool({ name: toolName, arguments: args });
}
```

> 顺带一个给 **Server 作者**的提示：给工具起名时别用 `search`、`get`、`list` 这种大路货。前缀能防撞车，但模型面对 `mcp__a__search` 和 `mcp__b__search` 依然容易选错。**名字本身就该自带领域信息**：`search_weather`、`lookup_word`。

## 五、客户端必须假设 Server 不可靠

Server 是**别人写的进程**。它可能卡死、可能崩溃、可能返回一 MB 的垃圾。

```js
await client.callTool({ name: "slow", arguments: {} }, undefined, { timeout: 300 });
// → McpError: MCP error -32001: Request timed out
```

```python
await asyncio.wait_for(session.call_tool("slow", {}), timeout=0.3)
# → TimeoutError
```

JS 的 `callTool` 第三个参数支持 `timeout` / `resetTimeoutOnProgress` / `maxTotalTimeout`。Python 侧可以在 `ClientSession(read_timeout_seconds=...)` 上设全局超时，单次调用用 `asyncio.wait_for` 兜。

除了超时，一个正经客户端还得兜住：

- **返回值长度**：截断超长返回，否则一次工具调用能把上下文窗口撑爆（还很贵）
- **进程崩溃**：Server 挂了要能重连或降级，不能整个应用跟着崩
- **内容安全**：工具返回值是不可信输入（LangChain 篇[第 21 课](../../../02_agents/langchain/lessons/21-web-search/README.md)讲过提示词注入）

## 六、Python 特有：多 Server 用 AsyncExitStack

```python
async with contextlib.AsyncExitStack() as stack:
    read, write = await stack.enter_async_context(stdio_client(params_a))
    session = await stack.enter_async_context(ClientSession(read, write))
    # 再加一个 Server 也只是两行，不用嵌套
    read_b, write_b = await stack.enter_async_context(stdio_client(params_b))
    session_b = await stack.enter_async_context(ClientSession(read_b, write_b))
```

不这么写的话，连 3 个 Server 你就得嵌 6 层 `async with`，既难看又容易漏关。

## 七、练习题 📝

1. 把前缀逻辑去掉，直接用 `tool.name` 当 key，跑一遍。观察 `weather` 的 `search` 是怎么被悄悄覆盖的。
2. 给聚合客户端加一层：调用工具时把返回值截断到 500 字，超出的部分换成 `…（已截断）`。
3. 让 `server-b.js` 启动时直接 `process.exit(1)`，看客户端怎么报错。然后改成"某个 Server 连不上就跳过，其余照常工作"。
4. 用 `client.setNotificationHandler` 监听 `notifications/tools/list_changed`，然后让 Server 运行中动态加一个工具。
5. 进阶：把本课的聚合客户端 + 一个模型 API 拼成一个真正的迷你 Agent —— 你就写出了一个 Claude Code 的雏形。

---

👉 下一课：`npm run lesson -- mcp 05` / `python run.py 05` —— 调试：为什么你的 Server 连不上，以及新手第一大坑。
