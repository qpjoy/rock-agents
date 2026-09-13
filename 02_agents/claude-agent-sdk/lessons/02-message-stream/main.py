# 第 02 课 · 读懂 Agent 的行动轨迹（Python 版）—— 亲手把消息流一条条拆开
import asyncio
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import (
    query,
    ClaudeAgentOptions,
    AssistantMessage,
    UserMessage,
    SystemMessage,
    ResultMessage,
    TextBlock,
    ToolUseBlock,
    ToolResultBlock,
)
from lib.env import MODEL, has_key
from lib.pretty import banner, step, user, ai, tool_use, tool_result, tip, note, outro, dim, red


def block_text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(c.get("text", "") if isinstance(c, dict) else getattr(c, "text", "") for c in content)
    return str(content or "")


async def main():
    banner("🔍", "第 02 课 · 读懂 Agent 的行动轨迹")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    step(1, "给它一个需要「动手」的小任务")
    prompt = "数一数当前目录里有几个子文件夹，再读一下 README 的前几行，用一句话告诉我这里放的是什么。"
    user(prompt)

    step(2, "把消息流一条条拆开打印")
    note("query() 是异步生成器，会像弹幕一样吐出不同类型的消息，我们逐条认领：\n")

    async for message in query(
        prompt=prompt,
        options=ClaudeAgentOptions(
            allowed_tools=["Glob", "Read", "Grep"],
            disallowed_tools=["Write", "Edit", "Bash"],
            max_turns=12,
            model=MODEL,
        ),
    ):
        if isinstance(message, SystemMessage):
            if getattr(message, "subtype", None) == "init":
                sid = str((message.data or {}).get("session_id", ""))[:8]
                print(dim(f"⚙️  [system] 会话初始化，session={sid}…"))
        elif isinstance(message, AssistantMessage):
            # ⚠️ Python 里，块直接在 message.content（比 JS 少一层）
            for block in message.content:
                if isinstance(block, TextBlock) and block.text.strip():
                    ai(block.text.strip())
                elif isinstance(block, ToolUseBlock):
                    tool_use(block.name, block.input)  # Claude 决定用哪个工具
        elif isinstance(message, UserMessage):
            # 工具跑完，结果作为 ToolResultBlock 塞回对话
            for block in getattr(message, "content", []) or []:
                if isinstance(block, ToolResultBlock):
                    tool_result(block_text(block.content))
        elif isinstance(message, ResultMessage):
            print("")
            print(dim(f"🏁 [result] 任务结束（{getattr(message, 'subtype', 'done')}）"))

    tip("看清这条链没有：system(初始化) → assistant(要调工具) → user(工具结果) → assistant(再想/答) → result(结束)。这就是 Agent 循环在跑！")
    outro(
        [
            "消息流有四种：system / assistant / user(工具结果) / result",
            "assistant 里是一串「块」：TextBlock 文本 + ToolUseBlock 工具调用",
            "Python 的块直接在 message.content，比 JS 少一层",
        ],
        "03",
    )


asyncio.run(main())
