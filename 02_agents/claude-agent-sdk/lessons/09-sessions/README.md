# 第 09 课 · 会话与记忆：让 Agent 记住上一轮 🧠

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 09`。先看输入和输出，再读原理与源码。


> 🕸️ 阶段三 · 编排与控制 ｜ 预计 20 分钟 ｜ `npm run lesson -- claude 09` / `python run.py 09`

## 你将学会

- `query()` 默认「无记忆」：每次调用都是全新开始
- 捕获 `session_id`，用 `resume` 续上上下文
- 会话存在哪、能续多久

## 一、默认「金鱼记忆」

每次 `query()` 都是一次**独立会话**。你上一轮说的话，它下一轮**完全不记得** —— 就像金鱼。

## 二、捕获 `session_id`

会话的身份证在 `system`（`subtype="init"`）消息里：

```js
if (m.type === "system" && m.subtype === "init") sessionId = m.session_id;   // JavaScript
```
```python
if isinstance(m, SystemMessage) and m.subtype == "init":
    session_id = m.data["session_id"]                                        # Python
```

## 三、`resume`：续上前情

下一轮把它传进去，Agent 就带着**上一轮的完整上下文**继续 —— 变成「大象记忆」：

```js
query({ prompt: "……", options: { resume: sessionId } })          // JavaScript
```
```python
query(prompt="……", options=ClaudeAgentOptions(resume=session_id))  # Python
```

> 💡 JS 还有个便捷写法 `options: { continue: true }`（直接接最近一次会话，不用自己存 id）。Python 端用 `resume` 传上一次的 `session_id` 即可，效果一样。

## 四、本课 demo：金鱼 vs 大象

1. **第一轮**：告诉它一个秘密（名字 + 幸运数字），并记下 `session_id`。
2. **新会话问它**（不 `resume`）→ 一问三不知（证明默认失忆）。
3. **带 `resume` 再问** → 它记得！

## 五、会话存在哪？能续多久？

SDK 把会话以 **JSONL 文件**存在你的文件系统（`.claude` 目录下）。所以 `resume` 甚至能**跨进程、跨天**续上 —— 今天开的会话，明天换个脚本还能接着聊。

## 六、练习题 📝

1. （JS）用 `continue: true` 代替 `resume`，省掉自己存 id 的麻烦。
2. 连续 `resume` 三轮，做一个「Agent 心里想个数、你来猜」的小游戏。
3. 想一想：多用户场景下，怎么用不同的 `session_id` 隔离每个人的对话？

---

👉 下一课：`npm run lesson -- claude 10` —— 主管 Agent 调度一队专家：子代理 Subagents。
