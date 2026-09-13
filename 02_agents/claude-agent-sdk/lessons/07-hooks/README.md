# 第 07 课 · Hooks 钩子：给每次工具调用装上「安检门」🛡️

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 07`。先看输入和输出，再读原理与源码。


> 🕸️ 阶段三 · 编排与控制 ｜ 预计 25 分钟 ｜ `npm run lesson -- claude 07` / `python run.py 07`

Agent 会自主用工具，那怎么保证它不干坏事、还能留下审计记录？答案是 **Hooks** —— 在关键时刻插一脚的回调。案例：**安全守卫 🛡️**。

## 你将学会

- Hooks 是什么、有哪些时机
- 用 `PreToolUse` **拦截**危险操作（deny）
- 用 `PostToolUse` **审计**每次工具调用

## 一、Hook = 在 Agent 生命周期的关键点插一脚

| Hook | 触发时机 | 你能干什么 |
|---|---|---|
| **`PreToolUse`** | 工具执行**前** | 放行 / 拒绝 / 改参数（安检） |
| **`PostToolUse`** | 工具执行**后** | 记录 / 审计 / 改结果 |
| `UserPromptSubmit` | 用户提交提示时 | 注入上下文 |
| `SessionStart` / `SessionEnd` / `Stop` | 会话起止 / 停止 | 日志、清理 |

> Hooks 是权限流程的**第 ① 关，最先跑**。`PreToolUse` 的 deny 连 `bypassPermissions` 都拦得住 —— 它是最硬的护栏。

## 二、写一个「安全守卫」（两个 hook）

- **`PreToolUse`**（只盯 `Bash`）：命令里出现 `rm -rf`，或 `rm` 又碰 `.env / secret` → **deny**，并给出理由。
- **`PostToolUse`**（盯所有工具）：把每次真正跑过的工具记进审计表。

**回调的写法**（JS / Python 并排）：
```js
// JavaScript：签名是 (input, toolUseId, options)
async function guard(input) {
  const cmd = input.tool_input?.command ?? "";
  if (input.tool_name === "Bash" && /rm\s+-rf/.test(cmd)) {
    return { hookSpecificOutput: {           // ← 拦截的返回格式
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "禁止 rm -rf",
    }};
  }
  return {};                                  // ← 放行/无操作
}
```
```python
# Python：签名是 (input_data, tool_use_id, context)
async def guard(input_data, tool_use_id, context):
    cmd = (input_data.get("tool_input") or {}).get("command", "")
    if input_data.get("tool_name") == "Bash" and "rm -rf" in cmd:
        return {"hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": "禁止 rm -rf",
        }}
    return {}
```

**注册**（用 `HookMatcher` 指定盯哪个工具；不写 `matcher` 就是盯所有）：
```js
hooks: {
  PreToolUse:  [{ matcher: "Bash", hooks: [guard] }],
  PostToolUse: [{ hooks: [audit] }],   // 无 matcher = 所有工具
}
```
```python
hooks={
    "PreToolUse":  [HookMatcher(matcher="Bash", hooks=[guard])],
    "PostToolUse": [HookMatcher(hooks=[audit])],
}
```

> `input.tool_name` / `input.tool_input` 告诉你「它想调什么工具、参数是什么」。

## 三、跑起来你会看到

让 Agent 做两件事：① 建 `hello.txt`（放行）② 删 `secret.env`（被守卫**拦下**）。屏幕上会出现 🛡️ 拦截 和 📋 审计记录。

## 四、Hook vs 权限模式 vs canUseTool（三者分工）

| 手段 | 特点 | 适合 |
|---|---|---|
| `permissionMode` / `allowedTools` | 粗粒度、声明式 | 「大方向」放不放行 |
| **Hook**（本课） | 代码级、最先跑、能拦能改能记 | 「所有工具都要过」的规则：审计、硬拦截 |
| `canUseTool`（下一课） | 运行时逐个审批 | 交给**人**拍板 |

## 五、练习题 📝

1. 再加一条规则：禁止 `Write` 写到任何 `.env` 文件。
2. 加一个 `SessionStart` hook，会话开始时打印一句欢迎语。
3. 让 `PostToolUse` 把每次工具调用**写进 `audit.log` 文件**（真·审计日志）。

---

👉 下一课：`npm run lesson -- claude 08` —— 让**人类**在关键操作前拍板：运行时逐个审批的 `canUseTool`。
