# 第 00 课 · Agent SDK 的心智模型 + 环境搭建 🧭

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 00`。先看输入和输出，再读原理与源码。


> 🌱 阶段一 · 入门 ｜ 预计 20 分钟 ｜ 几乎不用写代码，但请务必读完 —— 这是全教程最重要的一课。

## 一、Claude Agent SDK 到底是什么？

一句话：**它就是你在终端里用的「Claude Code」那套能力，被打包成了一个能在代码里 `import` 的库。**

- Claude Code 会读文件、跑命令、改代码、搜网页 —— 这些能力，现在你的 JS / Python 程序可以直接调用。
- SDK 里已经内置好了：一整套**工具**（Read / Write / Edit / Bash / Glob / Grep / WebSearch / WebFetch …）、**agent 循环**、上下文管理、权限系统、hooks、子代理、会话记忆。

## 二、和「直接调 API」有什么区别？（本课重点）

还记得那个公式吗：

> **Agent = LLM + 工具 + 循环**

区别就在于这个「工具 + 循环」谁来写：

| | 直接调 Messages API（`@anthropic-ai/sdk`） | **Claude Agent SDK** |
|---|---|---|
| 工具调用循环 | **你自己写** `while (stop_reason === "tool_use") { ... }` | SDK 内置，自动跑 |
| 工具的实现 | 每个工具的执行代码都要你写 | 读写文件 / 跑命令 / 搜网页…**开箱即用** |
| 上下文/权限/子代理 | 全要自己搭 | 内置 |
| 最适合 | 轻量、完全自定义的一次性调用 | 要真正「干活」的自主 Agent |

所以：**这套教程学的不是「怎么和模型聊天」，而是「怎么让 Claude 自己动手把活干完」。**

## 三、一套概念，两种语言

| | JavaScript | Python |
|---|---|---|
| 安装包 | `@anthropic-ai/claude-agent-sdk` | `claude-agent-sdk` |
| 入口函数 | `query({ prompt, options })` | `query(prompt=..., options=...)` |
| 配置项命名 | 驼峰 `allowedTools` | 下划线 `allowed_tools` |
| 运行时 | Node 18+ | Python 3.10+ |

概念完全一样，只是命名风格不同。本教程每一课都会把 **JS 和 Python 并排给你**，看一遍就懂两种。

> 💡 两个 SDK 都**自带了 Claude Code 运行时**，你**不需要**单独安装 Claude Code。

## 四、动手：把环境搭好（JS + Python 都装上）

```bash
cd 02_agents/claude-agent-sdk

# ① 装 JS 依赖
npm install

# ② 装 Python 依赖（建议用虚拟环境）
python3 -m venv .venv
# Git Bash 的虚拟环境在 Scripts，Linux 的在 bin
if [ -f .venv/Scripts/activate ]; then
  source .venv/Scripts/activate
else
  source .venv/bin/activate
fi
pip install -r requirements.txt

# ③ 按统一起步说明，编辑仓库根目录的 .env
# 填写 ANTHROPIC_API_KEY 或服务要求的 ANTHROPIC_AUTH_TOKEN
# 子目录 .env 不再读取；凭证来自所使用的模型服务。
```

跑一次体检（会真实调用一次模型验证连通）：

```bash
npm run lesson -- claude 00       # JS 版体检
```
```bash
python run.py 00        # Python 版体检
```

两个都打印「✅ 连通成功」，就说明环境 OK 了。

> ⏳ 第一次运行会准备内置运行时，可能稍慢，属正常现象。

## 五、练习题 📝

1. JS 和 Python 两个版本都跑通，确认都出现「✅ 连通成功」。
2. 用自己的话回答：Agent SDK 帮你省掉了 Messages API 里**哪一段**代码？（提示：那个 `while` 循环）
3. 打开 [.env.example](../../.env.example)，看看除了 API Key，还能怎么接入模型（Bedrock / Vertex）。

---

👉 下一课：`npm run lesson -- claude 01`（或 `python run.py 01`）—— 让 Claude 帮你打理桌面！
