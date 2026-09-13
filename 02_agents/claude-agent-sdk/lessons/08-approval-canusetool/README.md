# 第 08 课 · 运行时审批：让人类拍板 `canUseTool` ✋

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 08`。先看输入和输出，再读原理与源码。


> 🕸️ 阶段三 · 编排与控制 ｜ 预计 25 分钟 ｜ `npm run lesson -- claude 08` / `python run.py 08`

上一课的 Hook 是「代码级硬规则」。这一课的 `canUseTool` 是「运行时逐个审批」—— 每个没被预先放行的工具调用，都可以**交给人拍板**。案例：**上线审批官 ✋**。

## 你将学会

- `canUseTool` 回调：Agent 每个「没被预先放行」的工具调用都来问你
- 返回**批准 `allow`** 或**拒绝 `deny`**
- 怎么把它换成**真人**终端确认

## 一、`canUseTool` = 运行时的「审批官」

当一个工具调用走到权限流程的**最后一关**（没被 `allowedTools` / 权限模式 / hook 解决），SDK 就调用你的 `canUseTool`，把「工具名 + 参数」交给你，你返回批准或拒绝。

> ⚠️ **关键前提**：被 `allowedTools` 预先放行、或被 `bypassPermissions` / `acceptEdits` 放过的工具，**不会**来问你（回顾第 04 课那个「六步闸机」—— `canUseTool` 是最后一步）。所以本课我们**不预放行任何工具**，让每个调用都经过审批官。

## 二、写一个审批官

**JavaScript**（签名 `(toolName, input, options)`）：
```js
async function officer(toolName, input) {
  const cmd = input?.command ?? "";
  if (toolName === "Bash" && /\brm\b|sudo/.test(cmd)) {
    return { behavior: "deny", message: "危险命令，不批。" };   // 拒绝
  }
  return { behavior: "allow", updatedInput: input };           // 批准（可顺便改参数）
}
options: { canUseTool: officer }
```

**Python**（签名 `(tool_name, input_data, context)`）：
```python
from claude_agent_sdk import PermissionResultAllow, PermissionResultDeny

async def officer(tool_name, input_data, context):
    cmd = (input_data or {}).get("command", "")
    if tool_name == "Bash" and ("rm " in cmd or "sudo" in cmd):
        return PermissionResultDeny(message="危险命令，不批。")   # 拒绝
    return PermissionResultAllow()                              # 批准
options = ClaudeAgentOptions(can_use_tool=officer)
```

## 三、跑起来你会看到

Agent 想做三件事：`echo` 问候、列目录（**批准**）、删除所有 `.log`（**拒绝**）。审批官逐条拍板，最后 Agent 只能报告：日志没删成。

## 四、换成「真人」交互（真正的人机协作）

把审批官里的自动规则换成一次终端确认即可：

```js
import { createInterface } from "node:readline/promises";
const rl = createInterface({ input: process.stdin, output: process.stdout });
async function officer(toolName, input) {
  const ans = await rl.question(`批准 ${toolName}? (y/n) `);
  return ans.trim().toLowerCase() === "y"
    ? { behavior: "allow", updatedInput: input }
    : { behavior: "deny", message: "用户拒绝" };
}
```
```python
async def officer(tool_name, input_data, context):
    ans = input(f"批准 {tool_name}? (y/n) ")
    return PermissionResultAllow() if ans.strip().lower() == "y" \
        else PermissionResultDeny(message="用户拒绝")
```

## 五、Hook vs `canUseTool`（别搞混）

| | Hook（第 07 课） | `canUseTool`（本课） |
|---|---|---|
| 何时跑 | 权限流程**第一关** | **最后一关** |
| 覆盖范围 | 所有工具（连 bypass 都拦） | 只有「没被预先放行」的 |
| 典型用途 | 代码级硬规则、审计 | 逐个审批、交给人拍板 |

## 六、练习题 📝

1. 把审批官改成**真人确认**（贴上面的 readline / input 片段）。
2. 用 `allow` 的 `updatedInput` / `updated_input` **改写工具参数**（比如把删除路径强制改到回收站）。
3. `deny` 时加 `interrupt: true` / `interrupt=True`，看它直接中断整个任务。

---

👉 下一课：`npm run lesson -- claude 09` —— 让 Agent 记住上一轮：会话与 `resume`。
