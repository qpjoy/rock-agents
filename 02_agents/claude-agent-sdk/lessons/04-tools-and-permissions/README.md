# 第 04 课 · 内置工具 + 权限：让 Agent 动手写文件 🏗️

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 04`。先看输入和输出，再读原理与源码。


> 🧰 阶段二 · 工具与权限 ｜ 预计 25 分钟 ｜ `npm run lesson -- claude 04` / `python run.py 04`

前面几课我们只让 Agent「看」。这一课，让它真正**动手写文件** —— 但要**安全地**写。

## 你将学会

- 让 Agent 使用「写」类内置工具（`Write` / `Edit`）产出真实文件
- `permissionMode` 权限模式（重点：`acceptEdits`）
- `cwd` 沙盒：把 Agent 的手脚限制在一个安全目录里

## 一、权限是「分层」过闸的（先建立心智）

Agent 每次想用工具，SDK 会按顺序过一遍闸机，任一步放行或拒绝就定了：

```
① Hooks（第 07 课）→ ② 拒绝规则 disallowedTools → ③ 询问规则
→ ④ 权限模式 permissionMode → ⑤ 放行规则 allowedTools → ⑥ canUseTool 回调（第 08 课）
```

这一课先掌握第 ④ 层：**权限模式**。

## 二、五种权限模式

| 模式 | 行为 |
|---|---|
| `default` | 标准：没被预先放行的工具会走 `canUseTool` 回调（没配回调 ≈ 拒绝） |
| **`acceptEdits`** | **自动放行「`cwd` 内的文件读写」**，其它工具照常走流程 |
| `bypassPermissions` | 全部放行（⚠️ 危险，仅限可信环境） |
| `plan` | 只探索、只出计划，**不真正改文件** |
| `dontAsk` | 没预先放行的一律拒绝（适合无人值守的固定工具集） |

本课用 **`acceptEdits`**：让 Agent 能顺畅写文件，又不必每一步都来问你。

## 三、`cwd` = 给它划一块「安全区」

`cwd` 指定 Agent 的工作目录。配合 `acceptEdits`，它的文件操作**只在 `cwd`（和 `additionalDirectories`）里自动放行**；越界的写入仍会被拦。

本课把 `cwd` 设成一个 `sandbox/` 文件夹（已 gitignore）。跑坏了？删掉重来即可，绝不会碰你的真实代码。

```js
options: {
  cwd: "/…/sandbox",              // 手脚只能在这个目录里
  permissionMode: "acceptEdits",  // 自动放行 cwd 内的文件读写
  allowedTools: ["Write", "Edit", "Read", "Glob"],
  disallowedTools: ["Bash"],      // 这一课先不给它跑命令的能力
}
```

## 四、跑起来你会看到

Claude 用 `Write` 工具建出 `greeting.js` 和 `README.md`（你会在轨迹里看到 `🔧 调用工具 Write`），然后我们把沙盒目录列出来验证文件真的生成了。

## 五、练习题 📝

1. 让它**再加一个 `package.json`**，观察多出来的一次 `Write` 调用。
2. 把 `permissionMode` 改成 `"plan"`，看它「只给计划、不动手写」。
3. （谨慎）把 `cwd` 去掉，体会为什么「划沙盒」很重要 —— 没有 `cwd` 它会往当前目录写。

---

👉 下一课：`npm run lesson -- claude 05` —— **★ 核心课**：把你自己的函数变成 Agent 的工具！
