# 第 03 课 · 系统提示词 = Agent 的人格 🎭

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 03`。先看输入和输出，再读原理与源码。


> 🌱 阶段一 · 入门 ｜ 预计 20 分钟 ｜ `npm run lesson -- claude 03` / `python run.py 03`

## 你将学会

- 用 `systemPrompt` 给 Agent 设定角色 / 风格 / 规矩
- 两种写法：**自定义字符串** vs **继承 Claude Code 预设再追加**
- `settingSources`：控制是否加载本机 `.claude` 配置（顺便隔离干扰）

## 一、`systemPrompt`：一句话决定「它是谁」

本课的 demo 很直观：**同一段烂代码、同一个模型**，只换 `systemPrompt`，得到两种完全不同的审查风格：

- 🌶️ **毒舌审稿官** —— 先开炮，再给正确改法。
- 🍵 **温柔学姐** —— 先肯定，再委婉纠错。

跑一下就懂了。这就是「人格」的力量。

## 二、两种写法，各有用途

**① 自定义字符串**（从零定义人格，最常用）：
```js
options: { systemPrompt: "你是一位毒舌但一针见血的资深代码审稿官…" }
```

**② 继承 Claude Code 预设 + 追加**（保留它「会写代码的助手」的能力，只加你的规矩）：
```js
// JavaScript
options: {
  systemPrompt: {
    type: "preset",
    preset: "claude_code",
    append: "额外规则：所有回答用中文；git 提交信息以 emoji 开头。",
  },
}
```
```python
# Python
options = ClaudeAgentOptions(
    system_prompt={"type": "preset", "preset": "claude_code",
                   "append": "额外规则：所有回答用中文；git 提交信息以 emoji 开头。"},
)
```

> 🤔 **什么时候用哪种？**
> - 纯风格 / 角色扮演 / 特定任务 → 用**字符串**，完全由你掌控。
> - 要它当「一个会读写代码、会用工具的编码助手」，但加上你的规矩 → 用 **preset + append**（第 04 课起的实战型 Agent 常用这个）。

## 三、`settingSources`：别让本机配置乱入

默认情况下，SDK 会加载你电脑上的 `.claude` 配置（项目里的 + `~/.claude` 的：`CLAUDE.md`、技能、权限规则…）。真实项目里这很有用，但**学习时**可能让你困惑「为什么它的行为和我写的不一样」。

- `settingSources: []` → 谁都不加载，行为**只**由你的 `options` 决定。**本课用这个**，保证人格纯净。
- `settingSources: ["project"]` → 加载项目的 `.claude/settings.json` 和 `CLAUDE.md`。
- 可选值：`"user"`（`~/.claude`）、`"project"`（项目 `.claude`）、`"local"`（本地覆盖）。

## 四、练习题 📝

1. 给毒舌审稿官加一条规矩「**必须用一个比喻收尾**」，看它怎么执行。
2. 把写法换成 **preset + append**，`append` 里写「所有代码块必须带中文注释」，让它审同一段代码。
3. 把 `settingSources` 从 `[]` 改成 `["project"]`（若你项目里有 `CLAUDE.md`），观察行为变化。

---

👉 下一课：`npm run lesson -- claude 04` —— 解锁「写文件 / 跑命令」的内置工具 + 权限系统，让 Agent 真正动手干活。
