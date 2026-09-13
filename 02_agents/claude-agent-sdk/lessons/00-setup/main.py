# 第 00 课 · 环境体检（Python 版）
# 检查 API Key + 真实调用一次，确认一切就绪。
import asyncio
import sys
import pathlib

# —— 教程样板：让 Python 找到 lib/ 包（各课开头都一样的两行）——
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions
from lib.env import MODEL, BASE_URL, has_key
from lib.pretty import banner, step, ai, tip, note, outro, bold, cyan, green, yellow, red


async def main():
    banner("🧭", "第 00 课 · 心智模型 + 环境体检")

    step(1, "背下这个公式")
    print(bold(cyan("   Agent = LLM + 工具 + 循环")))
    print(
        "\n   Claude Agent SDK 已经把「循环」和「一整套内置工具」都打包好了。"
        "\n   你只要一句 query()，它就会自己「想 → 调工具 → 看结果 → 再想」，直到搞定任务。\n"
    )
    tip("这就是它和「直接调 Messages API」最大的区别：那边要你手写工具循环，这边 SDK 全包了。")

    step(2, "检查凭证与端点")
    if not has_key():
        print(red("   ❌ 还没配置凭证（官方的 ANTHROPIC_API_KEY，或三方的 ANTHROPIC_AUTH_TOKEN）。"))
        print(yellow("   请复制 .env.example 为 .env，按里面的说明填好（官方 / Kimi / 智谱 GLM 都行）。"))
        return
    endpoint = BASE_URL or "官方 Anthropic"
    model_note = f"，模型：{MODEL}" if MODEL else ""
    print(green(f"   ✅ 凭证已就绪 —— 端点：{endpoint}{model_note}"))

    step(3, "真实调用一次，验证连通")
    note("   正在让 Claude 打个招呼（第一次运行会准备内置运行时，稍等片刻）...")
    try:
        async for message in query(
            prompt="只用中文回复四个字：环境就绪",
            options=ClaudeAgentOptions(model=MODEL, max_turns=1, disallowed_tools=["*"], setting_sources=[]),
        ):
            # result 消息里带着 Claude 的最终回答
            if hasattr(message, "result"):
                ai(str(message.result))
        print(green("\n   ✅ 连通成功！一切就绪。"))
    except Exception as e:
        print(red(f"   ❌ 调用失败：{e}"))
        print(yellow("   排查：Key 是否有效？余额是否充足？网络能否访问 api.anthropic.com（可能需要代理）？"))
        return

    outro(
        [
            "Agent SDK = 内置 agent 循环 + 内置工具，一句 query() 起飞",
            "它和 Messages API 的分水岭：工具循环谁来写（SDK 帮你写了）",
            "Python 用 python run.py XX，JS 用 npm run lesson XX",
        ],
        "01",
    )


asyncio.run(main())
