# 第 01 课 · 你的第一个 Server：石头笔记 📝

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 01`。先看输入和输出，再读原理与源码。


> 🧭 阶段一 · 认识协议 ｜ 预计 30 分钟 ｜ `npm run lesson -- mcp 01` / `python run.py 01`

上一课我们手写报文看清了协议。这一课用 SDK 写一个**真正有用**的 Server —— 一个笔记本。它会一路陪你到第 09 课毕业设计。

## 你将学会

- `McpServer` / `MCPServer`：两种语言的服务端入口
- 一个工具的三要素，以及为什么 `description` 是全场最重要的一行
- 业务失败该怎么返回（`isError`），以及为什么不能抛异常
- `annotations`：给**人**看的保险，不是权限控制
- 两个 JS / Python 差异，跨语言抄代码最容易在这翻车

## 一、⚠️ 先说个命名的坑

```python
# ❌ 网上大量教程（包括不少还在更新的）
from mcp.server.fastmcp import FastMCP
server = FastMCP("my-server")

# ✅ mcp 2.0 起
from mcp.server import MCPServer
server = MCPServer(name="my-server", version="1.0.0")
```

`FastMCP` 是 1.x 时代的名字。搜到的文章十有八九还是旧写法，照抄会 `ModuleNotFoundError`。

JS 那边一直叫 `McpServer`，没变过。

## 二、一个工具的三要素

<table>
<tr><th>JavaScript</th><th>Python</th></tr>
<tr><td>

```js
server.registerTool(
  "add_note",
  {
    title: "记笔记",
    description: "把一条笔记存进「石头笔记」……",
    inputSchema: {
      title: z.string().describe("笔记标题"),
      content: z.string().describe("笔记正文"),
      tags: z.array(z.string()).default([]),
    },
  },
  async ({ title, content, tags }) => ({
    content: [{ type: "text", text: `已记下《${title}》` }],
  }),
);
```

</td><td>

```python
@server.tool(
    title="记笔记",
    description="把一条笔记存进「石头笔记」……",
)
def add_note(
    title: Annotated[str, Field(description="笔记标题")],
    content: Annotated[str, Field(description="笔记正文")],
    tags: Annotated[list[str], Field(description="标签")] = [],
) -> str:
    ...
    return f"已记下《{title}》"
```

</td></tr>
</table>

**Python 版短得多**，因为它直接从函数签名的类型标注生成 JSON Schema，返回值也自动包成 `content`。JS 版要你显式写 zod schema 和返回结构。

两边的**参数说明**都很重要：JS 用 `.describe()`，Python 用 `Annotated[..., Field(description=...)]`。这些说明会进 `inputSchema`，模型靠它们理解每个参数该填什么。

## 三、`description` 是提示词，不是注释

这是整节课最想让你记住的一句话。

```js
description:
  "把一条笔记存进「石头笔记」。适用于用户说「记一下」「帮我记下来」「备忘」的时候。" +
  "tags 用来分类，方便以后检索，没有就留空数组。"
```

对比一下如果写成 `description: "添加笔记"`：模型不知道用户说"帮我记一下"算不算，不知道 tags 该怎么填，也不知道什么时候**不该**用它。

好的 description 通常包含三层：

1. **它是干什么的**（一句话）
2. **什么时候该用**（触发场景，越具体越好，最好带上用户可能说的原话）
3. **参数怎么填**（尤其是有歧义的字段）

如果你的 Server 有多个功能相近的工具，还要加上第四层：**什么时候不该用我，该用哪个**。

## 四、业务失败：返回 isError，别抛异常

搜不到笔记，是**错误**吗？不是，是一个正常结果：

```js
if (hits.length === 0) {
  return { content: [{ type: "text", text: `没有找到包含「${query}」的笔记。` }] };
}
```

删一条不存在的笔记，是**错误**吗？是，但是**业务错误**：

<table>
<tr><th>JavaScript：手动返回</th><th>Python：直接 raise</th></tr>
<tr><td>

```js
return {
  content: [{ type: "text", text: `没有 id 为 ${id} 的笔记。` }],
  isError: true,
};
```

</td><td>

```python
raise ValueError(f"没有 id 为 {id} 的笔记。")
# SDK 自动包成 isError 结果
```

</td></tr>
</table>

跑一下会看到：

```
删一条不存在的笔记 → isError: true
   没有 id 为 n不存在 的笔记。
```

**为什么这很重要？** 因为这条消息会作为工具返回值进模型的上下文，模型看到后可以自己纠正：

> "这个 id 好像不对，我先 `search_notes` 查一下正确的 id。"

如果这里抛的是协议错误，整个请求直接崩掉，模型什么都做不了，用户看到的是一个 500。

**规则：业务上的失败，永远走 isError。**

## 五、annotations：给人看的保险

```js
annotations: { destructiveHint: true, idempotentHint: false }
```

四个提示：

| | 含义 |
|---|---|
| `readOnlyHint` | 只读，不改任何东西 |
| `destructiveHint` | 会造成不可逆的破坏 |
| `idempotentHint` | 重复调用结果一样 |
| `openWorldHint` | 会访问外部世界（网络等） |

**它们不影响模型的判断。** 它们是给客户端看的：Claude Code 看到 `destructiveHint` 会在执行前弹确认框。

> ⚠️ 它是"提示"不是"强制"。**真正的权限控制必须在你的 Server 里做** —— 别指望客户端一定会尊重这个字段，写客户端的人可能压根没读这段规范。

## 六、两个 JS / Python 差异（这一课就撞上了两个）

| | JavaScript | Python |
|---|---|---|
| 业务报错 | 手动 `return { isError: true }` | 直接 `raise`，SDK 自动包 |
| 字段命名 | `result.isError`、`destructiveHint` | `result.is_error`、`destructive_hint` |

**协议报文里永远是驼峰**（`isError`）—— 是两边 SDK 各自向本语言习惯靠拢。跨语言抄代码时，这是第一大翻车点。

Python 那边还有第三个差异：它会根据返回类型标注**自动生成 `structuredContent`**（第 00 课已经看到过），JS 需要你显式声明 `outputSchema`。第 07 课会展开。

## 七、Server 是子进程，记得关

```js
await client.close();     // JS
```
```python
async with connect_to_server(...) as client:   # Python：async with 保证退出时关掉
```

不关的话，你的进程退出了，Server 子进程还留在那儿。跑几十次之后你的机器上会飘着一堆僵尸 node/python 进程。

## 八、练习题 📝

1. 加一个 `update_note` 工具（按 id 改标题/正文/标签）。想清楚：改一条不存在的笔记，该 `isError` 还是正常返回？
2. 把 `search_notes` 的 `description` 改成干巴巴的"搜索笔记"，用第 08 课的方式接进 Claude Code，感受一下模型的选择准确率有什么变化。
3. 给 `search_notes` 加 `readOnlyHint: true`，给 `add_note` 加 `openWorldHint: false`。
4. 现在存储是一个 JSON 文件（[store.js](store.js) / [store.py](store.py)）。换成 SQLite，验证 Server 的其他代码一行都不用改 —— **这就是分层的意义**。
5. 故意在工具函数里 `console.log("debug")`（Python `print`），跑一下，看协议怎么被冲坏的。修法在第 05 课。

---

👉 下一课：`npm run lesson -- mcp 02` / `python run.py 02` —— 资源 Resources：不是所有东西都该做成工具。
