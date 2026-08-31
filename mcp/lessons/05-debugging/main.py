# 第 05 课 · 调试：为什么你的 Server 连不上 🔬
import asyncio
import pathlib
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, red, bold  # noqa: E402

banner("🔬", "第 05 课 · 调试：为什么你的 Server 连不上")

HERE = pathlib.Path(__file__).resolve().parent


async def try_server(file: str, quiet: bool = True) -> str:
    """连上某个 server 并调一次 ping，返回一句话结论。"""
    params = StdioServerParameters(
        command=sys.executable,
        args=[str(HERE / file)],
        # errlog 指向 devnull，免得 server 的 stderr 刷屏
        errlog=open("/dev/null", "w") if quiet else sys.stderr,
    )
    try:
        async with stdio_client(params) as (r, w):
            async with ClientSession(r, w) as s:
                await asyncio.wait_for(s.initialize(), 5)
                res = await asyncio.wait_for(s.call_tool("ping", {}), 5)
                return f"✅ 连上了，调用也成功 → {res.content[0].text}"
    except Exception as e:
        return f"❌ {type(e).__name__}: {str(e).splitlines()[0][:55]}"


async def main():
    # ─────────────────────────────────────────
    step(1, "第一大坑：stdout 是协议专用车道")
    print(dim("   还记得第 00 课吗：stdio 传输里，**stdout 一行一条 JSON-RPC**。"))
    print(dim("   往里塞一句人话，会发生什么？流传的说法是「Server 直接连不上」。"))
    print(yellow("   我们来实测一下 —— 结果比传说更值得记住。"))
    print()

    for file, label, color in [
        ("good_server.py", "干净：日志走 stderr", green),
        ("dirty_line.py", "污染①：启动时 print（带换行）", yellow),
        ("dirty_partial.py", "污染②：工具中 stdout.write（不带换行）", red),
    ]:
        print(color(f"   {label}"))
        print(f"      {await try_server(file)}")

    print()
    print(bold("   Python 侧的结论：三个全扛住了。"))
    print(dim("     解析器逐行校验，解析失败的行会记一条 ValidationError 到日志然后跳过。"))
    print()
    print(red("   ⚠️ 但请务必去跑一遍 JS 版（npm run lesson 05）——"))
    print(red("      **同样这三个场景，JS SDK 在「污染②」上直接超时挂掉了。**"))
    print()
    print(dim("   这才是这一课真正的重点："))
    print(dim("     • 容错程度**因 SDK、因版本、因语言而异**。你的 Server 面对的客户端是谁写的、"))
    print(dim("       用什么语言、什么版本，你根本不知道。在自己机器上「跑通了」证明不了任何事。"))
    print(dim("     • 真实世界里最常见的污染恰恰是第二种：第三方库的进度条、tqdm、"))
    print(dim("       print(..., end='')，全都不带换行。"))
    print(dim("     • 报错信息是「Request timed out」或「Connection closed」，**完全不会提 stdout**。"))
    print()
    tip("规矩很简单，没有例外：写 MCP Server 时，stdout 只属于协议。日志一律走 stderr。")

    # ─────────────────────────────────────────
    step(2, "日志往哪写：一条路，外加一条正在消失的路")
    print(bold("   ✅ 唯一推荐：写 stderr"))
    print(dim('      print("[my-server]", *a, file=sys.stderr, flush=True)'))
    print(dim("      零成本、任何时候都能用、不会污染协议。"))
    print(dim("      Claude Code 里 `claude --debug` 就能看到；Inspector 里也有一栏专门显示它。"))
    print()
    print(yellow("   ⚠️ 协议里原本还有一条 logging 通道（notifications/message），"))
    print(yellow("      能让日志带 level、显示在客户端 UI 里。但它在 2026-07-28 的 SEP-2577 里"))
    print(yellow("      被**废弃**了 —— 和它一起被废弃的还有 sampling 和 roots。"))
    print(dim("      现在调 ctx.log(...)，Python SDK 会直接甩你一个 MCPDeprecationWarning。"))
    print()
    print(dim("      这件事本身值得记住：MCP 是个**还在快速演进**的协议。"))
    print(dim("      你在网上搜到的教程（尤其是讲 sampling 的那些）很可能已经过时了。"))
    print(dim("      判断方法很实用：**跑一下，看有没有 DeprecationWarning。**"))

    # ─────────────────────────────────────────
    step(3, "MCP Inspector：官方调试器")
    print(dim("   写 Server 时最顺手的工具，一条命令拉起一个网页版调试台："))
    print()
    print(cyan("      npx -y @modelcontextprotocol/inspector \\"))
    print(cyan("        .venv/bin/python lessons/05-debugging/good_server.py"))
    print()
    print(dim("   它能干什么："))
    print(dim("     • 列出并**手动调用**每一个工具/资源/提示词，不用写客户端代码"))
    print(dim("     • 看到每一条收发的 JSON-RPC 原始报文"))
    print(dim("     • 看 Server 的 stderr 输出"))
    print(dim("     • 测 HTTP 传输的 Server（第 06 课）"))
    print()
    tip("写 Server 的正确节奏：先用 Inspector 手动点通，再去接客户端。别一上来就在 Claude Code 里调 —— 变量太多。")

    # ─────────────────────────────────────────
    step(4, "「Server 连不上」排查清单")
    checklist = [
        ("stdout 被污染", "Server 里有 print / 第三方库输出 → 全改 stderr"),
        ("路径不对", "客户端配的相对路径，但它的工作目录不是你以为的那个 → 用绝对路径"),
        ("解释器不对", "配了 `python server.py` 但那个 python 不是虚拟环境里的 → 写 .venv/bin/python 绝对路径"),
        ("依赖没装", "先单独跑一次 Server，看会不会 ImportError"),
        ("启动就崩了", "手动跑一次，看 stderr 有没有异常栈"),
        ("环境变量缺失", "Server 需要 API key 但客户端没通过 env 传进去"),
    ]
    for name, how in checklist:
        print(yellow(f"   ▸ {bold(name)}"))
        print(dim(f"      {how}"))
    print()
    print(bold("   万能第一步：脱离客户端，直接手动跑一次 Server。"))
    print(dim("      python server.py     ← 应该安静地挂着（在等 stdin），不该立刻退出或报错"))

    # ─────────────────────────────────────────
    step(5, "两条实用的排查命令")
    print(dim("   ① 一行命令测握手（不用写任何代码）："))
    print(cyan("""      echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}' \\"""))
    print(cyan("        | .venv/bin/python lessons/05-debugging/good_server.py"))
    print()
    print(dim("   ② 在 Claude Code 里看 MCP 的详细日志："))
    print(cyan("      claude --debug"))
    print(dim("      再用 /mcp 查看每个 Server 的连接状态和错误。"))

    outro(
        [
            "stdout 是协议专用车道 —— 日志一律走 stderr，没有例外",
            "容错程度因 SDK 因语言而异：同一个错误 Python 扛住了，JS 挂了",
            "日志只有一条路：stderr。协议里的 logging/sampling/roots 已被 SEP-2577 废弃",
            "MCP Inspector 是写 Server 时最该常开的工具",
            "排查第一步永远是：脱离客户端，手动跑一次 Server",
        ],
        "06",
    )


asyncio.run(main())
