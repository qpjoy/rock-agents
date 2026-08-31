# 第 06 课 · 外部 MCP 服务器：文件系统（Python 版）
import asyncio
import shutil
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions, ResultMessage
from lib.env import MODEL, has_key
from lib.trace import print_message
from lib.pretty import banner, step, user, note, tip, outro, green, yellow, red


async def main():
    banner("🔌", "第 06 课 · 外部 MCP 服务器：即插即用")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    # 准备一个沙盒目录，放两个文件让 Agent 去读
    here = pathlib.Path(__file__).resolve().parent
    sandbox = here / "sandbox"
    shutil.rmtree(sandbox, ignore_errors=True)
    sandbox.mkdir(parents=True, exist_ok=True)
    (sandbox / "note.txt").write_text("今天的暗号是：奶茶自由 🧋\n（第二行随便写点什么）\n", encoding="utf-8")
    (sandbox / "todo.md").write_text("- [ ] 学完 12 课\n- [ ] 写个自己的 Agent\n", encoding="utf-8")

    step(1, "连接一个外部 MCP 服务器（文件系统）")
    note("mcp_servers 里用 command + args 声明，SDK 会把它作为子进程拉起。")
    note("⏳ 第一次运行 npx 会下载这个小包，需要联网，请稍等。")

    prompt = "用文件系统工具看看这个目录里有哪些文件，然后读出 note.txt 里的「暗号」告诉我。"
    user(prompt)
    print("")

    try:
        async for message in query(
            prompt=prompt,
            options=ClaudeAgentOptions(
                mcp_servers={
                    "fs": {"command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", str(sandbox)]},
                },
                allowed_tools=["mcp__fs__*"],  # 通配符放行该服务器的所有工具
                setting_sources=[],
                max_turns=12,
                model=MODEL,
            ),
        ):
            print_message(message)
            if isinstance(message, ResultMessage):
                print("")
                print(green("🏁 " + str(message.result)))
    except Exception as e:
        print(yellow(f"\n⚠️ 外部 MCP 启动失败：{e}"))
        print(yellow("   多半是 npx 下载包时网络不通。确认能联网后重试，或换个网络环境。"))

    tip("同样的写法可以接 Playwright(浏览器)、数据库、GitHub…… 把 fs 换成对应的 command/args 即可（见 README）。")
    outro(
        [
            "外部 MCP：mcp_servers 里配 command+args，SDK 作为子进程拉起",
            "三种工具来源：内置 / 你的进程内函数 / 外部 MCP 服务器",
            "放行外部工具：mcp__<服务器key>__*",
        ],
        "07",
    )


asyncio.run(main())
