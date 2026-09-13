# 第 03 课 · 提示词 Prompts：把最好的那版提示词变成一键复用 📝

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 03`。先看输入和输出，再读原理与源码。


> 🧭 阶段一 · 认识协议 ｜ 预计 25 分钟 ｜ `npm run lesson -- mcp 03` / `python run.py 03`

三原语的最后一个，也是最容易被忽略的一个 —— 因为它**不参与 Agent 的自动循环**。

## 你将学会

- Prompt 为什么是"给用户用的"，以及它在 Claude Code 里长什么样
- Prompt 的回调是个**函数**，不是死字符串
- 多条消息 + 预置 `assistant` 消息 = few-shot
- 把**资源**直接嵌进 prompt 消息里
- Python 侧一个很难查的坑

## 一、它跟另外两个原语不一样在哪

```
Tools     模型自己决定调不调  → 自动
Resources 应用决定读不读      → 自动
Prompts   用户主动挑一个用    → 手动 ⭐
```

在 Claude Code 里，Server 提供的每个 prompt 会变成一条**斜杠命令**：

```
/mcp__rock-notes__weekly-report
```

**它的价值**：把"团队里写得最好的那版提示词"变成所有人都能一键复用的东西，而不是散落在各人的收藏夹和聊天记录里。

你团队里那个特别会写提示词的人，与其把他的成果贴在群里，不如做成 prompt 发出去。

## 二、最简单的形式

<table>
<tr><th>JavaScript</th><th>Python</th></tr>
<tr><td>

```js
server.registerPrompt(
  "weekly-report",
  { title: "生成周报",
    description: "把本周的笔记整理成一份周报",
    argsSchema: { tone: z.enum(["正式","轻松"]) } },
  async ({ tone }) => {
    const notes = await readNotes();   // ← 现读
    return { messages: [{ role: "user",
      content: { type: "text", text: `…${tone}…` } }] };
  },
);
```

</td><td>

```python
@server.prompt(title="生成周报",
               description="把本周的笔记整理成一份周报")
def weekly_report(
    tone: Annotated[Literal["正式","轻松"], Field(...)]
) -> str:
    notes = read_notes()               # ← 现读
    return f"…{tone}…"
    # 返回 str 时 SDK 自动包成一条 user 消息
```

</td></tr>
</table>

## 三、⭐ Prompt 不是死模板，是一个能现算的函数

这是本课最重要的一点。回调里你可以做**任何事**：

```js
async ({ tone }) => {
  const notes = await readNotes();                    // 查数据库
  const week = getISOWeek(new Date());                // 算日期
  const config = await loadTeamConfig();              // 读配置
  return { messages: [{ role: "user", content: { type: "text", text: `第 ${week} 周……${notes}` } }] };
}
```

跑一下第 3 步，你会看到返回的提示词里**已经拼好了当前所有笔记的内容**。用户敲一条斜杠命令，拿到的是一段自带全部上下文的提示词。

> 这跟"在编辑器里存一段模板文本"完全是两回事。**Prompt 是服务端渲染的。**

## 四、多条消息：用 assistant 消息给模型打样

```js
messages: [
  { role: "user",      content: { type: "text", text: "从笔记里提取待办，输出 Markdown 清单。示例：" } },
  { role: "assistant", content: { type: "text", text: "- [ ] 买西红柿、鸡蛋（来源：《买菜》）" } },   // ⭐
  { role: "user",      content: { type: "text", text: `请按这个格式处理：\n${notes}` } },
]
```

中间那条**预置的 assistant 消息**就是 few-shot。它比在提示词里写十行"请输出 Markdown 清单，每条一行，末尾标注来源……"管用得多 —— **给一个例子，胜过讲十句道理。**

### ⚠️ Python 侧一个很难查的坑

```python
from mcp.server.mcpserver.prompts.base import UserMessage, AssistantMessage   # ✅ 用这两个

return [UserMessage("示例："), AssistantMessage("- [ ] 买菜"), UserMessage(f"…{notes}")]
```

如果你按直觉从 `mcp.types` 里导 `PromptMessage`：

```python
from mcp.types import PromptMessage, TextContent          # ❌
return [PromptMessage(role="user", content=TextContent(...))]
```

**不会报错**，但 SDK 认不出这个类型，会把整个对象 `to_json` 序列化成一坨 JSON 塞进一条 user 消息里：

```
('user', '{\n  "role": "user",\n  "content": {\n    "type": "text",\n    "text": "示例：" …')
```

角色全变成 user，内容全变成 JSON 字符串。**没有任何报错**，只是效果莫名其妙地不对。这类"静默降级"的坑最难查。

## 五、把资源直接嵌进消息里

`content.type` 除了 `"text"`，还可以是 `"resource"` 和 `"image"`：

```js
{ role: "user",
  content: {
    type: "resource",
    resource: { uri: "notes://all", mimeType: "application/json", text: JSON.stringify(notes) },
  } }
```

```python
UserMessage(content=EmbeddedResource(
    type="resource",
    resource=TextResourceContents(
        uri="notes://all",          # ⚠️ 这里要传 str，传 AnyUrl 会校验失败
        mimeType="application/json",
        text=json.dumps(notes),
    ),
))
```

**为什么要这么干？** 因为这样"这条命令自带它需要的全部上下文"—— 用户敲 `/review-notes` 就完事了，不用先手动 `@` 一堆文件。

> 注意 Python 这里的 `uri=` 要传**字符串**。传 `AnyUrl("notes://all")` 会报 `Input should be a valid string` —— 又一个跟直觉相反的地方。

## 六、拿到 messages 之后呢？

`getPrompt` 返回的就是一组标准的对话消息。接下来**完全由客户端决定**：

- **Claude Code**：填进输入框，用户可以再改改再发
- **你的程序**：直接丢给模型 API

注意 MCP 在这里的分工：

> **Server 只负责生成提示词，不负责调模型。**
>
> Server 里通常连模型 API key 都没有 —— 它是个纯粹的「能力提供方」，不是应用。

这个边界很重要。它意味着你的 Server 可以被任何人、用任何模型、在任何客户端里使用。

## 七、练习题 📝

1. 给 `weekly-report` 加一个 `since` 参数（只统计某个日期之后的笔记），在回调里做日期过滤。
2. 写一个 `daily-standup` prompt：读出昨天的笔记，生成站会三件套（昨天做了啥、今天做啥、有什么阻塞）。
3. Python 侧故意用 `mcp.types.PromptMessage` 试一次，亲眼看看那个静默降级的输出。
4. 给 `review-notes` 再嵌一份 `notes://stats` 资源进去，让模型同时看到明细和统计。
5. 想一个你自己团队真实在用的提示词，做成 prompt。**这是本课最值钱的练习。**

---

👉 下一课：`npm run lesson -- mcp 04` / `python run.py 04` —— 手写 Client：把握手的每一步拆开看。
