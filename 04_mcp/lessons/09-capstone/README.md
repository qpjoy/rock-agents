# 🎓 第 09 课 · 毕业设计：石头笔记 Pro

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 09`。先看输入和输出，再读原理与源码。


> 🎓 毕业设计 ｜ 预计 45 分钟 ｜ `npm run lesson -- mcp 09` / `python run.py 09`

前 8 课的全部知识点，装在**一个真能用的 Server** 里。跑完这一课，你手上就有一个可以立刻加进 Claude Code 的笔记工具。

## 这个 Server 用到了什么

| 能力 | 来自 |
|---|---|
| 4 个工具，`description` 写清楚触发场景 | [第 01 课](../01-first-server/README.md) |
| `annotations` 标注只读 / 破坏性 | 第 01 课 |
| 业务失败返回 `isError` 让模型自纠 | 第 01 课 |
| 静态资源 + URI 模板 + `list` 枚举 | [第 02 课](../02-resources/README.md) |
| 提示词模板：现读数据、few-shot、嵌入资源 | [第 03 课](../03-prompts/README.md) |
| 日志走 stderr | [第 05 课](../05-debugging/README.md) |
| stdio / HTTP 两种传输一键切 | [第 06 课](../06-http-transport/README.md) |
| 结构化输出、进度通知、elicitation | [第 07 课](../07-advanced/README.md) |

## 一、main 本身就是一份验收测试

跑 `npm run lesson -- mcp 09`，它不是"演示一遍"，是**逐条验收**：

```
—— 第 1 步：三原语都在 ——
   ✓ 工具  add_note, search_notes, import_notes, delete_note
   ✓ 资源  notes://stats, notes://all
   ✓ 资源模板  notes://note/{id}
   ✓ 提示词  weekly-report, extract-todos
   ✓ 每个工具都有 description
   ✓ 危险工具标了 destructiveHint
   ✓ 只读工具标了 readOnlyHint
...
   🎉 23/23 全部通过
```

**这份验收测试比 Server 本身更值得你抄走。** 写 MCP Server 时照抄一份，每加一个能力就加一条 `check(...)` —— 比在 Claude Code 里手动点快十倍，还能进 CI。

> 对照 LangChain 轨道的 [第 24 课](../../../02_agents/langchain/lessons/24-eval-and-serve/README.md)：那里给 Agent 写评测集，这里给 Server 写验收测试。**同一个道理**：概率系统也好、协议实现也好，靠"跑一下看看"是管不住的。

### 顺便：这个测试真抓到过 bug

写这一课时，`每个工具都有 description`（要求 > 20 字）这条挂了 —— `delete_note` 的描述只写了「按 id 删除一条笔记，不可撤销。」17 个字。

**我没有降低断言的标准，而是把描述写好了**：

```js
description:
  "按 id 永久删除一条笔记，不可撤销。id 必须是 search_notes 或资源列表里真实存在的那个，" +
  "不要凭标题猜 id —— 拿不准就先 search_notes 查一次。",
```

这就是断言的价值：它逼你把第 01 课讲的"description 是提示词不是注释"真正落实，而不是嘴上说说。

## 二、几个值得回看的设计

### ① 空结果 vs 业务失败 vs 协议错误

同一个 Server 里三种情况都有，正好对照：

```js
// 搜不到 → 正常返回（total: 0）
return { content: [{ type: "text", text: `没有找到包含「${query}」的笔记。` }] };

// 删一条不存在的 → isError，让模型自己去 search 拿正确 id
return { content: [{ type: "text", text: `没有 id 为 ${id} 的笔记。可以先用 search_notes 查一下。` }], isError: true };

// 资源读不到 → 直接抛，协议错误，模型看不到
throw new Error(`没有 id 为 ${id} 的笔记`);
```

三种写法对应三种"谁该处理这个问题"。想清楚这个，你的 Server 就不会让模型陷入死循环，也不会让客户端莫名其妙地崩。

### ② elicitation 要写降级路径

```js
const canAsk = extra.sendRequest && server.server.getClientCapabilities?.()?.elicitation;
if (canAsk) { /* 弹确认框 */ }
// 不支持就直接删
```

```python
if ctx.client_capabilities and ctx.client_capabilities.elicitation:
    result = await ctx.elicit(...)
```

**不是所有客户端都支持 elicitation。** 不做这个判断，你的 Server 在一半客户端上会直接失败。

### ③ 存储层分开

`store.js` / `store.py` 只有十几行，但它让"换成 SQLite / Postgres"变成一件跟 MCP 无关的事。写 Server 时，**别把数据库调用直接写进工具函数里**。

## 三、把它用起来

```bash
# stdio 模式（给 Claude Code）
node lessons/09-capstone/server.js
python lessons/09-capstone/server.py

# HTTP 模式（给团队共用）
node lessons/09-capstone/server.js --http
python lessons/09-capstone/server.py --http
```

加进 Claude Code：

```bash
claude mcp add rock-notes-pro -- node /abs/path/lessons/09-capstone/server.js
```

然后在 Claude Code 里试：

```
帮我记一下：明天下午三点和张三对 Q3 目标
我之前记过什么关于 RAG 的？
/mcp__rock-notes-pro__weekly-report
```

## 四、真·毕业练习 📝

前面每课的练习题是学知识点，这几个是**做东西**：

1. **换个领域**：把「笔记」换成你自己每天在用的东西 —— 书签、剪贴板历史、待办、读书笔记、健身记录。业务换掉，架构照抄。
2. **接真数据源**：把 `store.js` 换成你的 Notion / 飞书 / Obsidian 库。**这一步做完，你就有了一个别人也想装的 Server。**
3. **加鉴权 + 部署**：HTTP 模式 + Bearer token + Docker，部署到一台服务器，让同事连你的 URL。
4. **发布出去**：`npm publish` / `uv publish`，让别人能 `npx -y your-server` 一键用上。写好 README，说清楚它能干什么、怎么配。
5. **给它写 CI**：把本课的验收测试接进 GitHub Actions，每次提交自动跑。

## 🎓 三条轨道，到这里会合

本仓库有三条互补的轨道：

| 轨道 | 讲什么 | 你在其中的角色 |
|---|---|---|
| [lessons/](../../../README.md) · LangChain 篇 | Agent 的原理与工程化，25 课 | 造 **Agent** |
| [claude-agent-sdk/](../../../02_agents/claude-agent-sdk/README.md) | Anthropic 官方 SDK 实战，12 课 | 造 **Agent**（用官方库） |
| **mcp/**（本轨道） | MCP 协议本身，10 课 | 造 **能力**（给所有 Agent 用） |

前两条教你**造 Agent**，这一条教你**造能力** —— 而你造的能力，前两条里的 Agent 都能用。

LangChain 轨道的[第 23 课](../../../02_agents/langchain/lessons/23-mcp/README.md)就在接 MCP Server；Agent SDK 轨道的第 06 课也在接 MCP Server。**你在本轨道写的东西，是那两条线的上游。**
