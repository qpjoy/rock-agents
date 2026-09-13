# 第 11 课 · 毕业设计：交互式仓库助手 🎓

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 11`。先看输入和输出，再读原理与源码。


> 🚀 阶段四 · 实战 ｜ 预计 40 分钟 ｜ `npm run lesson -- claude 11` / `python run.py 11` ｜ **前 11 课大合体**

恭喜你走到这里！这一课不教新概念，而是把学过的**全部串成一个完整 Agent**。

## 这个助手会什么（每样都来自前面某一课）

| 能力 | 来自 |
|---|---|
| 看仓库（读目录、读文件） | 内置工具 `Read`/`Glob`/`Grep`（第 04 课） |
| 记待办 | 你自定义的 `note_todo` 工具（第 05 课） |
| 全程审计 | `PostToolUse` hook 数工具调用（第 07 课） |
| 只读不改的安全边界 | `allowedTools` / `disallowedTools`（第 01/04 课） |
| **记得住上下文（多轮）** | 会话（第 09 课） |

## 一、两种「多轮交互」写法（JS/Python 少见的一处真差异）

**Python：`ClaudeSDKClient`** —— 一个**有状态的持续客户端**，`async with` 起一次，反复 `query()` + `receive_response()`，天然记住上下文：
```python
async with ClaudeSDKClient(options=options) as client:
    await client.query("第一轮问题")
    async for m in client.receive_response(): ...
    await client.query("第二轮问题")      # 自动记得第一轮
    async for m in client.receive_response(): ...
```

**JavaScript：`query()` + `resume`** —— `query()` 是无状态的，用第 09 课学的 `resume` 把每轮串起来：
```js
let sessionId;
for (const turn of turns) {
  for await (const m of query({ prompt: turn, options: { ...opts, resume: sessionId } })) {
    if (m.type === "system" && m.subtype === "init") sessionId = m.session_id;
  }
}
```

> 记住这个差异：**Python 有专门的交互类 `ClaudeSDKClient`；JS 靠 `resume` 串多轮**。两者效果一样。

## 二、三轮剧本

1. 「这个项目大概是干嘛的？」→ 它**读目录**回答（内置工具）。
2. 「把『给 README 加徽章』记成一条待办。」→ 它调用**你的 `note_todo` 工具**。
3. 「我刚让你记了哪些待办？」→ 它凭**会话记忆**复述（跨轮）。

全程 `PostToolUse` hook 在背后数着它用了几次工具。

## 三、跑起来

你会看到它一路：用内置工具看仓库 → 调你的工具记待办 → 被 hook 审计 → 跨轮记住上下文。**你这两天学的，全在这一个程序里。**

## 四、毕业啦 🎉，然后呢？

把这个助手往真实方向再推一步：

- 让 `note_todo` 真的写进 `sandbox/todos.md` / 数据库（加 `Write` + `acceptEdits`）。
- 把三轮剧本换成**真人交互循环**（Node `readline` / Python `input`）。
- 给它接一个外部 MCP（浏览器 / GitHub，第 06 课）。
- 加子代理做多专家协作（第 10 课）。

更多进阶（streaming、plugins、skills、更多 hook…）见官方文档：<https://code.claude.com/docs/en/agent-sdk>

## 五、毕业挑战 📝

1. 让助手能真的把待办**写进 `sandbox/todos.md`**（提示：加 `Write` 权限 + `acceptEdits`）。
2. 把三轮剧本改成**真人交互循环**（每轮从终端读一行）。
3. 综合前面所有课，做一个**属于你自己**的 Agent！

---

🎓 **修炼完成！** 你已经掌握 Claude Agent SDK 的入门到进阶。回到 [总目录](../../README.md) 看看你点亮了多少颗矿石。
