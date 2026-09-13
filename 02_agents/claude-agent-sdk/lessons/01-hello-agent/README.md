# 第 01 课 · Hello Agent：AI 值日生 🤖

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 01`。先看输入和输出，再读原理与源码。


> 🌱 阶段一 · 入门 ｜ 预计 15 分钟 ｜ `npm run lesson -- claude 01` / `python run.py 01`

## 你将学会

- 用**三行** `query()` 跑起你的第一个 Agent
- 遍历「消息流」，取到最终结果 `result`
- 亲眼见证：Agent **自己调用内置工具**（你没写一行工具代码）

## 一、最小的 Agent：三行起飞

**JavaScript：**
```js
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({ prompt: "当前目录里有什么文件？" })) {
  if ("result" in message) console.log(message.result);
}
```

**Python：**
```python
import asyncio
from claude_agent_sdk import query

async def main():
    async for message in query(prompt="当前目录里有什么文件？"):
        if hasattr(message, "result"):
            print(message.result)

asyncio.run(main())
```

就这么点代码，Claude 会**自己**去看目录、读文件，然后回答你。对比一下第 00 课说的：直接调 Messages API 的话，这些「看目录、读文件」的工具你全得自己实现。

## 二、`allowedTools`：先给它一副「眼镜」

Agent 的工具默认是要经过权限检查的。本课我们让它当个**只看不改的「值日生」**，所以：

```js
options: {
  allowedTools: ["Glob", "Read", "Grep"],     // ✅ 自动放行这几个「看」的工具
  disallowedTools: ["Write", "Edit", "Bash"], // 🚫 把「改」的工具直接拿掉（眼不见为净）
}
```

- **`allowedTools`**：列进来的工具会被**自动放行**，不用每步都问你。
- **`disallowedTools`**：列进来的工具会被**从 Claude 眼前彻底拿走**，它根本看不到、也就用不了。

> 权限系统还有更多花样（`permissionMode`、运行时审批…），第 04 / 07 / 08 课专门讲。这一课先记住这两个最常用的就够了。

## 三、`query()` 吐出来的是「消息流」

`query()` 是一个**异步生成器**：它不是一次性返回答案，而是像直播弹幕一样，源源不断吐出各种消息 —— 有系统初始化消息、有 Claude 的思考、有工具调用、有工具结果，最后才是那条 `result`（最终答案）。

本课我们只关心**最后那条 `result`**（`if ("result" in message)`）。下一课，我们把弹幕一条条拆开看，你就能看清 Agent 到底「想了什么、做了什么」。

## 四、跑起来你会看到

Claude 自己用 `Glob` 找出文件、`Read` 瞄几眼内容，最后给你一段中文「值日报告」。**整个过程你没有实现任何工具** —— 这就是 Agent SDK 的魔法。

## 五、练习题 📝

1. 把 prompt 改成「找出这个目录里最大的 3 个文件并说说它们是干嘛的」，看它怎么自己想办法。
2. 把 `allowedTools` 改成 `[]`（空数组），再跑一次 —— 体会「没有工具的 Agent」有多无力（它只能靠猜）。
3. 对照 JS 和 Python 两个 `main`，找出**唯一**的写法差异（提示：驼峰 vs 下划线、`for await` vs `async for`）。

---

👉 下一课：`npm run lesson -- claude 02` —— 把消息流一条条拆开，看清 Agent 的完整行动轨迹。
