# 第 07 课 · 进阶能力，以及一份「已经过时了」的清单 🚀

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 07`。先看输入和输出，再读原理与源码。


> 🚀 阶段三 · 上线 ｜ 预计 30 分钟 ｜ `npm run lesson -- mcp 07` / `python run.py 07`

## 你将学会

- **结构化输出**：给程序一份 JSON，别让下游正则抠字符串
- **进度通知**：长任务别让客户端干等（还能防超时）
- **Elicitation**：Server 反过来问用户 —— MCP 里少见的反向能力
- ⚠️ 一份 **2026 年的过时清单**：sampling / logging / roots 已被废弃

## 一、结构化输出

工具返回的 `content` 是给**模型**读的文本。但如果调用方是**程序**呢？总不能去正则抠字符串。

`outputSchema` + `structuredContent` 就是给程序准备的那一份：

<table>
<tr><th>JavaScript：手写 schema</th><th>Python：从类型标注自动生成</th></tr>
<tr><td>

```js
server.registerTool("get_weather", {
  inputSchema: { city: z.string() },
  outputSchema: {
    city: z.string(),
    temp: z.number().describe("摄氏度"),
    desc: z.string(),
  },
}, async ({ city }) => {
  const data = { city, temp: 24, desc: "晴" };
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
    structuredContent: data,      // ← 手动组装
  };
});
```

</td><td>

```python
class Weather(BaseModel):
    city: str
    temp: float = Field(description="摄氏度")
    desc: str

@server.tool(description="查询城市天气")
def get_weather(city: str) -> Weather:
    return Weather(city=city, temp=24, desc="晴")
# outputSchema 和 structuredContent 都自动来
```

</td></tr>
</table>

**Python 这里明显舒服**：返回类型标注成一个 Pydantic 模型，schema 和结构化内容全自动。JS 要手写一遍 zod schema，还要手动组装 `structuredContent`。

拿到之后：

```js
w.structuredContent.temp   // 24（数字，不是字符串）
```
```python
res.structured_content["temp"]   # 24.0
```

> **声明了 `outputSchema`，SDK 会校验你返回的内容。** 对不上直接报错 —— 这不是麻烦，是给你自己上的保险：schema 和实现漂移的那一天，你会庆幸有它。

`content` 也别省：不支持结构化输出的老客户端要靠它兜底，模型也要靠它读。

## 二、进度通知

<table>
<tr><th>JavaScript</th><th>Python</th></tr>
<tr><td>

```js
// Server
if (extra._meta?.progressToken !== undefined) {
  await extra.sendNotification({
    method: "notifications/progress",
    params: { progressToken: extra._meta.progressToken,
              progress: i, total: n, message: "编译" },
  });
}

// Client
await client.callTool({ name: "build" }, undefined, {
  onprogress: (p) => console.log(p.progress, p.message),
});
```

</td><td>

```python
# Server
await ctx.report_progress(
    progress=i, total=n, message="编译")
# 客户端没要进度的话 SDK 静默跳过

# Client
async def on_progress(progress, total, message):
    print(progress, message)

await session.call_tool("build_project", {},
    progress_callback=on_progress)
```

</td></tr>
</table>

跑起来是这样：

```
████░░░░░░░░░░░░ 1/4  安装依赖
████████░░░░░░░░ 2/4  编译
████████████░░░░ 3/4  打包
████████████████ 4/4  上传
构建完成 ✅
```

**JS 侧要自己判断 `progressToken` 在不在** —— 客户端没要进度就别发，发了对面也不认。Python 的 SDK 帮你判断了。

> 进度还有一个容易被忽略的好处：**防超时**。带进度的请求，客户端可以用 `resetTimeoutOnProgress` 重置超时计时。这样一个跑十分钟但一直有进度的任务，不会被 60 秒的默认超时掐掉。

## 三、Elicitation：Server 反过来问用户

MCP 里少数**反向**的能力：Server → 客户端 → 用户。

```
工具执行到一半
   ↓
Server 发 elicitation/create 请求
   ↓
客户端弹一个表单给用户
   ↓
用户填完，答案回到 Server
   ↓
工具继续执行
```

<table>
<tr><th>JavaScript</th><th>Python</th></tr>
<tr><td>

```js
// Server
const answer = await extra.sendRequest({
  method: "elicitation/create",
  params: {
    message: `真的要删除「${name}」吗？`,
    requestedSchema: { type: "object",
      properties: { confirm: { type: "boolean" } },
      required: ["confirm"] },
  },
}, z.any());

// Client 必须声明能力 + 注册处理器
new Client(info, { capabilities: { elicitation: {} } });
client.setRequestHandler(ElicitRequestSchema, handler);
```

</td><td>

```python
# Server
result = await ctx.elicit(
    message=f"真的要删除「{name}」吗？",
    schema=Confirm,     # 一个 Pydantic 模型
)
if result.action == "accept" and result.data.confirm:
    ...

# Client 传了回调就自动声明能力
ClientSession(read, write,
    elicitation_callback=my_callback)
```

</td></tr>
</table>

**什么时候用它：**

- 危险操作的二次确认（本课这个例子）
- 缺少必要参数时向用户要 —— **而不是让模型瞎猜一个**
- 需要凭证但不该让模型看到

**最后一条特别值得琢磨**：elicitation 让敏感数据可以**绕过模型**直接到达 Server。用户把 API key 填进客户端的表单，它直接进 Server，全程不进模型的上下文。

> ⚠️ 前提是客户端支持。不支持 elicitation 的客户端上，你这个工具就会直接失败 —— 所以要写降级路径。

## 四、⚠️ 一份「已经过时了」的清单

MCP 还在快速演进。**2026-07-28 的 SEP-2577 一口气废弃了三个能力：**

| 被废弃的 | 原本干什么 | 备注 |
|---|---|---|
| ~~`sampling`~~ | Server 反过来请求客户端调模型 | **曾是最被津津乐道的特性，教程满天飞 —— 现在已废弃** |
| ~~`logging`~~ | `notifications/message` 结构化日志 | 用 stderr 代替（[第 05 课](../05-debugging/README.md)） |
| ~~`roots`~~ | 客户端告诉 Server「你能访问哪些目录」 | 已废弃 |

还有一条：**客户端 → 服务端**方向的 progress 也在同一天被废弃了（服务端 → 客户端的进度，也就是本课第 2 步那个，还在）。

`sampling` 这条尤其值得说：它在 2025 年是 MCP 教程里的明星特性 —— "让 Server 借用客户端的模型"，听起来很优雅。**现在你搜到的所有讲 sampling 的文章都过时了。**

### 怎么判断你看到的教程过不过时？

> **跑一下，看有没有 DeprecationWarning。**

Python SDK 会直接甩一句到 stderr：

```
MCPDeprecationWarning: The logging capability is deprecated as of 2026-07-28 (SEP-2577).
```

这比去翻规范变更日志快得多，也比"看文章发布日期"靠谱得多。

> 这也是为什么本教程每一课的代码都是**真跑过**才写进去的。MCP 这种演进速度，凭记忆写必错 —— 我在写这套课的过程中就撞上了 `FastMCP` 改名、`streamable_http_client` 返回值从 3 个变 2 个、`httpx` 变 `httpx2` 三处。

## 五、练习题 📝

1. 故意让 `get_weather` 返回一个不符合 `outputSchema` 的对象（比如 `temp: "24"`），看 SDK 怎么拦你。
2. 给 `build_project` 加一个真实的耗时操作（比如下载一个文件），用真实进度驱动 `report_progress`。
3. 写一个 `send_email` 工具：如果没传收件人，用 elicitation 向用户要，而不是让模型编一个。
4. 客户端**不声明** elicitation 能力时，`delete_workspace` 会怎样？给它写一个降级路径（比如退回到"必须显式传 `confirm: true` 参数"）。
5. 去搜一篇讲 MCP sampling 的中文文章，照着跑一遍，亲眼看看 DeprecationWarning。**这个练习是关于「怎么对待网上的教程」的。**

---

👉 下一课：`npm run lesson -- mcp 08` / `python run.py 08` —— 三端接入：让 Claude Code、Claude Agent SDK、LangChain 都用上你的 Server。
