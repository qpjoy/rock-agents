# 第 04 课 · 手写 Client：把握手的每一步拆开看 🤝
# 前三课你一直在写 Server。这一课换个身份：Claude Code / Cursor 这些客户端，
# 在你看不见的地方到底替你做了什么。
import asyncio
import contextlib
import json
import pathlib
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, red, bold  # noqa: E402

banner("🤝", "第 04 课 · 手写 Client：把握手的每一步拆开看")

HERE = pathlib.Path(__file__).resolve().parent


async def main():
    # ─────────────────────────────────────────
    step(1, "客户端的三层结构")
    print(dim("   ┌─────────────────────────────────────────────────────┐"))
    print(dim("   │ 你的应用（决定何时调工具、怎么把结果给模型）        │"))
    print(dim("   ├─────────────────────────────────────────────────────┤"))
    print(cyan("   │ ClientSession —— 会话：握手、能力协商、请求/响应配对 │"))
    print(dim("   ├─────────────────────────────────────────────────────┤"))
    print(cyan("   │ stdio_client  —— 管道：拉起子进程，给你两条流       │"))
    print(dim("   └─────────────────────────────────────────────────────┘"))
    print()
    print(dim("   第 00 课我们手搓的那个「客户端」，其实就是把这两层压成了 30 行。"))

    # ─────────────────────────────────────────
    step(2, "握手：initialize 是要你自己调的")

    params_a = StdioServerParameters(command=sys.executable, args=[str(HERE / "server_a.py")])
    async with contextlib.AsyncExitStack() as stack:
        read, write = await stack.enter_async_context(stdio_client(params_a))
        session = await stack.enter_async_context(ClientSession(read, write))

        # ⚠️ JS 的 client.connect() 会顺手把 initialize 做掉；
        #    Python 这边 ClientSession 只建会话，initialize() 得你自己调。
        init = await session.initialize()
        print(green("   ✅ 握手完成"))
        print(dim(f"   对面是：{init.server_info.name} v{init.server_info.version}"))
        print(dim(f"   协议版本：{init.protocol_version}"))
        print()
        tip("能力协商是双向的。ClientSession 的 sampling_callback / list_roots_callback 参数一旦传了，"
            "客户端就会声明对应能力，Server 才敢反过来请求你（第 07 课细讲）。")

        # ─────────────────────────────────────
        step(3, "能力协商不是走过场")
        print(dim("   Server 声明了 prompts 能力，你才该去调 prompts/list；没声明就别调。"))
        caps = init.capabilities
        for name in ["tools", "resources", "prompts", "logging"]:
            has = getattr(caps, name, None)
            print(green(f"      ✅ {name}") if has else dim(f"      ✗  {name}（没有，别调）"))
        print()
        print(dim("   写通用客户端时，这一步决定了你的 UI 要不要显示「资源」「命令」这些入口。"))

        # ─────────────────────────────────────
        step(4, "像 Claude Code 那样：同时连多个 Server，聚合工具")

        sessions = {"weather": session}
        params_b = StdioServerParameters(command=sys.executable, args=[str(HERE / "server_b.py")])
        read_b, write_b = await stack.enter_async_context(stdio_client(params_b))
        session_b = await stack.enter_async_context(ClientSession(read_b, write_b))
        await session_b.initialize()
        sessions["dict"] = session_b

        # ⚠️ 两个 Server 都有一个叫 search 的工具 —— 直接合并会撞车。
        # 所有真实客户端的解法都一样：加前缀。Claude Code 用的是 mcp__<server>__<tool>。
        registry = {}
        for key, s in sessions.items():
            for t in (await s.list_tools()).tools:
                registry[f"mcp__{key}__{t.name}"] = (key, t.name)

        print(cyan("   聚合后的工具表（这就是模型实际看到的名字）："))
        for full, (key, tool) in registry.items():
            print(cyan(f"      {bold(full)}") + dim(f"  ← {key} / {tool}"))
        print()
        print(yellow("   ⚠️ 两个 Server 都有 search —— 不加前缀，后连上的会把先连上的覆盖掉，"))
        print(yellow("      而且不会有任何报错。这是接多个 Server 时最隐蔽的 bug。"))

        async def call_aggregated(full_name, args):
            key, tool = registry[full_name]
            r = await sessions[key].call_tool(tool, args)
            return "".join(c.text for c in r.content if getattr(c, "type", None) == "text")

        print()
        print(green(f'   调 mcp__weather__search("杭州") → {await call_aggregated("mcp__weather__search", {"q": "杭州"})}'))
        print(green(f'   调 mcp__dict__search("石头")   → {await call_aggregated("mcp__dict__search", {"q": "石头"})}'))

        # ─────────────────────────────────────
        step(5, "超时与错误：客户端必须扛住 Server 出事")
        # server_a 有个 slow 工具，故意 sleep 3 秒
        try:
            await asyncio.wait_for(session.call_tool("slow", {}), timeout=0.3)
            print(red("   （没超时？那说明这台机器太快了）"))
        except (asyncio.TimeoutError, TimeoutError):
            print(red("   调用一个 sleep(3) 的工具，客户端设 0.3s 超时 → TimeoutError，及时脱身"))
        print()
        print(dim("   ClientSession 构造时可以传 read_timeout_seconds；单次调用也能用 asyncio.wait_for 兜。"))
        print(dim("   Server 是别人写的进程，它可能卡死、可能崩溃、可能返回一 MB 的垃圾 ——"))
        print(dim("   **客户端必须假设 Server 不可靠**，超时和长度限制都得你自己兜。"))
        print()
        print(dim("   💡 顺带一个 Python 特有的坑：多个 Server 要用 contextlib.AsyncExitStack 管理，"))
        print(dim("      嵌套一堆 async with 既难看又容易漏关。本课就是这么写的。"))

    outro(
        [
            "客户端三层：应用 / ClientSession（会话）/ stdio_client（管道）",
            "Python 的 initialize() 要自己调，JS 的 connect() 帮你做了",
            "能力协商是双向的：Server 没声明的能力就别调",
            "多 Server 聚合必须加前缀（mcp__<server>__<tool>），否则同名工具静默覆盖",
            "多 Server 用 AsyncExitStack 管理生命周期，别嵌套一堆 async with",
        ],
        "05",
    )


asyncio.run(main())
