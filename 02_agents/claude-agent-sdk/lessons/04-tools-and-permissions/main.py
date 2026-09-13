# 第 04 课 · 内置工具 + 权限：让 Agent 动手写文件（Python 版）
import asyncio
import shutil
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions, ResultMessage
from lib.env import MODEL, has_key
from lib.trace import print_message
from lib.pretty import banner, step, user, note, tip, outro, green, red


async def main():
    banner("🏗️", "第 04 课 · 内置工具 + 权限：让 Agent 写文件")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    # 准备一个干净的沙盒目录（跑坏了随时删）
    here = pathlib.Path(__file__).resolve().parent
    sandbox = here / "sandbox"
    shutil.rmtree(sandbox, ignore_errors=True)
    sandbox.mkdir(parents=True, exist_ok=True)

    step(1, "把 Agent 放进「沙盒」，允许它写文件")
    note(f"工作目录 cwd = {sandbox}")
    note("permission_mode='acceptEdits' → 自动放行 cwd 内的文件读写，不用每步都问。")

    prompt = "在当前目录创建一个迷你项目：① greeting.js —— 打印一句中文问候；② README.md —— 说明怎么用 node 运行它。文件要能直接跑。"
    user(prompt)
    print("")

    async for message in query(
        prompt=prompt,
        options=ClaudeAgentOptions(
            cwd=str(sandbox),  # 关键：把它的手脚限制在沙盒里
            permission_mode="acceptEdits",  # 自动放行文件编辑（只在 cwd 内）
            allowed_tools=["Write", "Edit", "Read", "Glob"],
            disallowed_tools=["Bash"],  # 这一课先不给它跑命令
            setting_sources=[],
            max_turns=15,
            model=MODEL,
        ),
    ):
        print_message(message)  # 复用第 02 课的轨迹打印器 —— 你会看到 🔧 Write 调用
        if isinstance(message, ResultMessage):
            print("")
            print(green("🏁 " + str(message.result)))

    step(2, "看看它到底建了哪些文件")
    for f in sorted(p.name for p in sandbox.iterdir()):
        print(green("   📄 " + f))

    tip("acceptEdits 只自动放行「cwd 里的文件操作」。想跑命令、访问外部，仍要额外授权 —— 权限是分层的。")
    outro(
        [
            "permission_mode 控制「默认放不放行」，acceptEdits 让写文件顺畅",
            "cwd 把 Agent 的文件操作圈进一个安全目录",
            "内置 Write/Edit 工具让 Agent 真正产出文件，你没写任何工具代码",
        ],
        "05",
    )


asyncio.run(main())
