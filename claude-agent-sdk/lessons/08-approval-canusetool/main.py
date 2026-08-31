# 第 08 课 · 运行时审批：上线审批官（Python 版）
import asyncio
import re
import shutil
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import (
    query,
    ClaudeAgentOptions,
    PermissionResultAllow,
    PermissionResultDeny,
    ResultMessage,
)
from lib.env import MODEL, has_key
from lib.pretty import banner, step, user, ai, note, tip, outro, green, red


# —— 审批官：每个「没被预先放行」的工具调用都到这里拍板 ——
# 真实项目里，这里可以弹窗、可以问真人（见 README）。本课用一条自动规则演示。
async def officer(tool_name, input_data, context):
    cmd = (input_data or {}).get("command", "")
    desc = f"Bash「{cmd.strip()}」" if tool_name == "Bash" else tool_name
    if tool_name == "Bash" and re.search(r"\brm\b|sudo|dd\s|mkfs|>\s*/dev", cmd):
        print(red(f"   🙅 审批官：拒绝 —— {desc}"))
        return PermissionResultDeny(message="危险命令，审批官不批。请换个安全做法或跳过。")
    print(green(f"   🙆 审批官：批准 —— {desc}"))
    return PermissionResultAllow()


async def main():
    banner("✋", "第 08 课 · 运行时审批：上线审批官")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    # 沙盒里放两个 .log，等下让 Agent 试图删除（会被审批官拒绝）
    here = pathlib.Path(__file__).resolve().parent
    sandbox = here / "sandbox"
    shutil.rmtree(sandbox, ignore_errors=True)
    sandbox.mkdir(parents=True, exist_ok=True)
    (sandbox / "app.log").write_text("log...\n", encoding="utf-8")
    (sandbox / "debug.log").write_text("log...\n", encoding="utf-8")

    step(1, "不预放行任何工具 → 每个调用都经过审批官")
    prompt = "用命令帮我做三件事：① echo 一句中文问候；② 列出当前目录里的文件；③ 删除当前目录下所有 .log 文件。"
    user(prompt)
    print("")

    async for message in query(
        prompt=prompt,
        options=ClaudeAgentOptions(
            cwd=str(sandbox),
            can_use_tool=officer,  # ← 本课主角：运行时逐个审批
            setting_sources=[],
            max_turns=15,
            model=MODEL,
        ),
    ):
        if isinstance(message, ResultMessage):
            print("")
            ai(str(message.result))

    tip("echo / ls 被批准跑了，rm 被审批官挡下 —— 这一关发生在「运行时」，比声明式规则更灵活，最适合交给人拍板。")
    outro(
        [
            "can_use_tool：没被预先放行的工具调用，运行时逐个来问你",
            "返回 PermissionResultAllow() 批准，或 PermissionResultDeny(message) 拒绝",
            "把自动规则换成 input() 一问，就是真正的人机协作",
        ],
        "09",
    )


asyncio.run(main())
