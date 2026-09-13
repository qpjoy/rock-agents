# 第 03 课 · 系统提示词 = Agent 的人格（Python 版）
import asyncio
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions, AssistantMessage, TextBlock
from lib.env import MODEL, has_key
from lib.pretty import banner, step, note, ai, tip, outro, bold, magenta, red

# 一段故意留了 bug 的代码，交给不同「人格」去审
CODE = """
function getUser(id) {
  var users = fetchAllUsers();
  for (var i = 0; i <= users.length; i++) {   // 循环边界
    if (users[i].id == id) return users[i];    // == 还是 ===？
  }
  // 找不到时返回什么？
}
"""


async def review_with(title, system_prompt):
    print(bold(magenta(f"\n———————— {title} ————————")))
    async for message in query(
        prompt=f"帮我审查这段 JavaScript 代码，指出问题：\n{CODE}",
        options=ClaudeAgentOptions(
            system_prompt=system_prompt,  # ← 本课主角：它决定了 Agent 的角色与风格
            disallowed_tools=["*"],  # 拿掉所有工具 → 变成纯聊天，专心体会「人格」的作用
            setting_sources=[],  # 不加载本机 .claude 配置，人格只由 system_prompt 决定
            max_turns=1,
            model=MODEL,
        ),
    ):
        if isinstance(message, AssistantMessage):
            for b in message.content:
                if isinstance(b, TextBlock) and b.text.strip():
                    ai(b.text.strip())


async def main():
    banner("🎭", "第 03 课 · 系统提示词 = Agent 的人格")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    step(1, "同一段烂代码，两种人格来审")
    note("代码故意留了 bug：i <= users.length 越界、== 该用 ===、没处理「找不到」的情况。")

    await review_with(
        "🌶️ 毒舌审稿官",
        "你是一位毒舌、犀利、但每句吐槽都一针见血的资深代码审稿官。用中文，简短，先开炮吐槽，再给出正确改法。",
    )
    await review_with(
        "🍵 温柔学姐",
        "你是一位耐心温柔的编程学姐。用中文，先肯定优点，再委婉指出问题，鼓励式教学，最后给出改法。",
    )

    tip("同样的输入、同样的模型，只因为 system_prompt 不同，风格就天差地别 —— 这就是「人格」。")
    outro(
        [
            "system_prompt 决定 Agent 的角色、风格与规矩",
            "两种写法：自定义字符串 / preset:claude_code + append",
            "setting_sources=[] 让行为只由你的 options 决定，学习期很好用",
        ],
        "04",
    )


asyncio.run(main())
