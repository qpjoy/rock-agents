# 第 09 课 · 会话与记忆：金鱼 vs 大象（Python 版）
import asyncio
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions, SystemMessage, ResultMessage
from lib.env import MODEL, has_key
from lib.pretty import banner, step, user, ai, note, tip, outro, dim, red


async def say(prompt, resume=None):
    """跑一轮对话，返回本轮的 session_id"""
    user(prompt)
    session_id = None
    async for m in query(
        prompt=prompt,
        options=ClaudeAgentOptions(
            disallowed_tools=["*"],  # 只聊天、不用工具，专心演示「记忆」
            setting_sources=[],
            max_turns=1,
            model=MODEL,
            resume=resume,
        ),
    ):
        if isinstance(m, SystemMessage) and getattr(m, "subtype", None) == "init":
            session_id = (m.data or {}).get("session_id")
        if isinstance(m, ResultMessage):
            ai(str(m.result))
    return session_id


async def main():
    banner("🧠", "第 09 课 · 会话与记忆：金鱼 vs 大象")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    step(1, "第一轮：告诉它一个秘密，并记下 session_id")
    session_id = await say("我叫小明，我的幸运数字是 7。请记住，然后跟我打个招呼。")
    note(f"（已捕获 session_id = {str(session_id)[:8]}…）")

    step(2, "开一个「全新会话」问它 —— 金鱼记忆")
    await say("我叫什么名字？幸运数字是几？")
    print(dim("   ☝️ 全新会话，它当然不知道 —— 这就是默认的「无记忆」。"))

    step(3, "带 resume 续上第一轮 —— 大象记忆")
    await say("我叫什么名字？幸运数字是几？", resume=session_id)
    print(dim("   ☝️ resume 之后，上一轮的上下文全回来了。"))

    tip("会话以 JSONL 存在文件系统里，resume 甚至能跨进程、跨天续上。")
    outro(
        [
            "query() 默认无记忆，每次都是新会话",
            "session_id 在 system(init) 消息里；Python 用 m.data['session_id']",
            "options.resume 续上前情，让 Agent 记住上一轮",
        ],
        "10",
    )


asyncio.run(main())
