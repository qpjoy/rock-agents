# 第 01 课 · Hello Agent：AI 值日生（Python 版）
import asyncio
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions
from lib.env import MODEL, has_key
from lib.pretty import banner, step, user, ai, tip, note, outro, red


async def main():
    banner("🤖", "第 01 课 · Hello Agent：AI 值日生")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先去跑 python run.py 00 做体检。"))
        return

    step(1, "最小的 Agent：一句话交给它")
    prompt = "看看当前目录里都有些什么文件，用一段话给我一份简短的「值日报告」（中文，别太长）。"
    user(prompt)
    note("（Claude 会自己决定用 Glob / Read 等工具去看目录 —— 你没写一行工具代码）")

    step(2, "遍历消息流，拿到最终报告")
    async for message in query(
        prompt=prompt,
        options=ClaudeAgentOptions(
            allowed_tools=["Glob", "Read", "Grep"],  # 只给「看」的工具，自动放行
            disallowed_tools=["Write", "Edit", "Bash"],  # 值日生只看不改：把「改」的工具拿掉
            max_turns=12,
            model=MODEL,
        ),
    ):
        # 本课只关心最后那条 result（最终答案）；下一课再逐条拆开看
        if hasattr(message, "result"):
            print("")
            ai(str(message.result))

    tip("刚刚这一路，Claude 悄悄调用了内置工具去「看」目录 —— 下一课我们把这些动作全打印出来。")
    outro(
        [
            "query(prompt=..., options=...) 一句话跑起一个 Agent",
            "allowed_tools 放行工具、disallowed_tools 拿走工具",
            "消息流里，最终答案在带 result 的那条消息",
        ],
        "02",
    )


asyncio.run(main())
