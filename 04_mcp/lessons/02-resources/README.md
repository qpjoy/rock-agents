# 第 02 课 · 资源 Resources：不是所有东西都该做成工具 📂

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 02`。先看输入和输出，再读原理与源码。


> 🧭 阶段一 · 认识协议 ｜ 预计 25 分钟 ｜ `npm run lesson -- mcp 02` / `python run.py 02`

## 你将学会

- 三原语的本质区别：**谁做主**
- 一个很实用的判断标准：什么该做成资源，什么该做成工具
- 静态资源 vs **资源模板**（URI 里带参数）
- 为什么资源读失败是**协议错误**，而工具失败是 `isError`
- 一处 JS / Python 的设计差异，和一个 URI 编码的坑

## 一、判断标准：谁做主

| 原语 | 谁决定用它 | 类比 |
|---|---|---|
| **Tools** | **模型** | 函数调用：要不要调，模型自己想 |
| **Resources** | **应用** | HTTP GET：应用主动读了塞进上下文 |
| **Prompts** | **用户** | IDE 代码片段：用户主动选 |

新手最常问的是"我这个东西该做工具还是资源"。有个很实用的判断标准：

> **这个数据「每次对话都该在上下文里」→ 资源；「模型偶尔需要时才去拿」→ 工具。**

举例：

| 东西 | 做成什么 | 为什么 |
|---|---|---|
| 用户当前打开的文件 | **资源** | 每轮对话都该知道，别指望模型想起来查 |
| 项目的配置文件 | **资源** | 同上 |
| 数据库里某条订单 | **工具** | 只有问到才查，全塞进去太贵 |
| 发一封邮件 | **工具** | 有副作用，必须模型决定 |
| 笔记本的统计概览 | **资源** | 便宜、常用、每次都想让模型知道 |
| 在笔记里搜关键词 | **工具** | 参数由模型现场决定 |

## 二、静态资源

<table>
<tr><th>JavaScript</th><th>Python</th></tr>
<tr><td>

```js
server.registerResource(
  "stats",                    // 内部名
  "notes://stats",            // URI
  { title: "笔记统计",
    description: "笔记数量与标签分布",
    mimeType: "text/plain" },
  async (uri) => ({
    contents: [{ uri: uri.href,
                 mimeType: "text/plain",
                 text: "共 3 条笔记…" }],
  }),
);
```

</td><td>

```python
@server.resource(
    "notes://stats",
    name="笔记统计",
    description="笔记数量与标签分布",
    mime_type="text/plain",
)
def stats() -> str:
    return "共 3 条笔记…"
```

</td></tr>
</table>

URI scheme 你自己定（`notes://`、`file://`、`db://`……），只要在你的 Server 内部一致就行。

## 三、资源模板：一条顶一批

```js
// JS
new ResourceTemplate("notes://note/{id}", { list: ... })
async (uri, { id }) => { ... }          // 参数从第二个形参进来
```

```python
# Python
@server.resource("notes://note/{id}")
def one_note(id: str) -> str: ...        # 参数直接进函数签名
```

`notes://note/{id}` 一条定义就覆盖了所有笔记。客户端拿 `resources/templates/list` 看到模板，拿 `resources/read` 带具体 URI 来取。

### ⚠️ 坑：模板参数是 URL 编码过的

本课的报错里能看到这个：

```
MCP error -32603: 没有 id 为 %E6%A0%B9%E6%9C%AC%E4%B8%8D%E5%AD%98%E5%9C%A8 的笔记
```

中文参数传进来是**百分号编码**的。JS 那边要自己 `decodeURIComponent(tag)`（本课的 `by-tag` 就这么干的），Python 的 SDK 帮你解好了。**又一个不对照就发现不了的差异。**

## 四、一处 JS / Python 的设计差异

JS 的 `ResourceTemplate` 可以配一个 `list` 回调，把模板下的具体资源**枚举**出来：

```js
new ResourceTemplate("notes://note/{id}", {
  list: async () => ({
    resources: notes.map((n) => ({ uri: `notes://note/${n.id}`, name: n.title })),
  }),
})
```

配了之后，`resources/list` 里会多出每一条笔记 —— 在 Claude Code 里，这些会变成你打 `@` 时的候选项：

```
notes://note/n1787477054029  MCP 三原语
notes://note/n1787477054031  周三例会
notes://note/n1787477054032  BM25 笔记
```

而 `notes://tag/{tag}` 配的是 `list: undefined`（标签是无穷的，没法枚举），所以它只出现在**模板列表**里，不出现在**资源列表**里。

**Python 的 `@server.resource` 没有这个参数** —— 模板就只是模板。需要枚举的话，另外注册一个静态资源（比如 `notes://all`）把清单吐出来。

> 教训：**两边 SDK 不是逐字对齐的。** 写跨语言项目时以**协议**为准，别假设另一边有同名参数。

## 五、⚠️ 资源没有 isError 这回事

```js
async (uri, { id }) => {
  const note = notes.find((n) => n.id === id);
  if (!note) throw new Error(`没有 id 为 ${id} 的笔记`);   // 直接抛，不是 isError
  ...
}
```

读一个不存在的资源，客户端拿到的是**协议错误**：

```
MCP error -32603: 没有 id 为 ... 的笔记
```

对比第 01 课的工具 —— 失败了返回 `isError: true`。为什么不一样？

> **因为「谁做主」不同。**
>
> 工具是**模型**调的，失败了要告诉模型，让它自己纠正（换个 id 重试）。
>
> 资源是**应用**读的，失败了就是应用的 bug（URI 拼错了），该由应用代码处理 —— **模型压根不该看到这个错误**。

"谁做主"这个原则不只是概念区分，它一路决定了错误怎么传、谁来处理。

## 六、Python 命名速查（本轨道会反复用到）

`mcp` 2.0 的 Python SDK 全面 snake_case，JS 全面 camelCase，而**协议报文永远是 camelCase**：

| 协议 / JS | Python |
|---|---|
| `result.isError` | `result.is_error` |
| `result.structuredContent` | `result.structured_content` |
| `resource.mimeType` | `resource.mime_type` |
| `template.uriTemplate` | `template.uri_template` |
| `listResourceTemplates().resourceTemplates` | `list_resource_templates().resource_templates` |
| `annotations.destructiveHint` | `annotations.destructive_hint` |

跨语言抄代码时，这张表能省你不少 `AttributeError`。

## 七、练习题 📝

1. 加一个 `notes://recent/{n}` 模板，返回最近 n 条笔记。
2. 给 `notes://all` 换个 `mimeType`（比如 `text/markdown`），把笔记渲染成 Markdown。想想客户端会怎么用这个字段。
3. JS 版：给 `notes://tag/{tag}` 也加上 `list` 回调，枚举出当前实际存在的所有标签。
4. 把第 01 课的 `search_notes` **工具**改成 `notes://search/{query}` **资源**。跑一下，然后想清楚：为什么这是个坏主意？（提示：谁来决定 query 的内容？）
5. 对照 `main.js` 和 `main.py` 第 5 步，把 JS 的 `list` 能力在 Python 侧用另一种方式实现出来。

---

👉 下一课：`npm run lesson -- mcp 03` / `python run.py 03` —— 提示词 Prompts：把团队里写得最好的那版提示词变成一键复用的东西。
