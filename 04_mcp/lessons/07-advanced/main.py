# 第 07 课 · 进阶能力，以及一份「已经过时了」的清单 🚀
import asyncio
import json
import pathlib
import sys

import mcp.types as types
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, red, magenta, bold  # noqa: E402

banner("🚀", "第 07 课 · 进阶能力，以及一份「已经过时了」的清单")

HERE = pathlib.Path(__file__).resolve().parent

# 用户会不会点「确认」—— 第 3 步会翻转它
USER_WILL_CONFIRM = False


async def elicitation_callback(context, params):
    """⚠️ 传了这个回调，客户端才会声明 elicitation 能力。真实客户端在这里弹一个表单。"""
    print(yellow(f"   📨 Server 问：{params.message}"))
    print(dim(f"      它想要的字段：{', '.join(params.requested_schema['properties'].keys())}"))
    print(green(f"   👤 用户回答：{'确认删除' if USER_WILL_CONFIRM else '不确认'}"))
    return types.ElicitResult(action="accept", content={"confirm": USER_WILL_CONFIRM, "reason": "演示用"})


async def main():
    global USER_WILL_CONFIRM
    params = StdioServerParameters(command=sys.executable, args=[str(HERE / "server.py")])
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write, elicitation_callback=elicitation_callback) as session:
            await session.initialize()

            # ─────────────────────────────────
            step(1, "结构化输出：别让下游去正则抠字符串")
            tool = next(t for t in (await session.list_tools()).tools if t.name == "get_weather")
            print(dim("   get_weather 的 outputSchema（**没有一行是手写的**）："))
            print(dim(f"      {json.dumps(tool.output_schema, ensure_ascii=False)[:130]}…"))
            print()
            res = await session.call_tool("get_weather", {"city": "杭州"})
            print(cyan("   content（给模型读，也给老客户端兜底）："))
            print(dim(f"      {res.content[0].text[:80]}"))
            print(green("   structured_content（给程序用）："))
            print(green(f"      {res.structured_content}"))
            print(green(f"      → res.structured_content['temp'] = {res.structured_content['temp']}（数字，不是字符串）"))
            print()
            print(yellow("   💡 这是 Python 侧比 JS 舒服的一处："))
            print(dim("      Python：函数返回类型标注成一个 Pydantic 模型 → schema 自动生成"))
            print(dim("              def get_weather(city: str) -> Weather: ..."))
            print(dim("      JS    ：要在 outputSchema 里手写一遍 zod schema，还要手动组装 structuredContent"))
            tip("声明了 outputSchema，SDK 会校验你返回的内容。对不上直接报错 —— 这是给你自己上的保险。")

            # ─────────────────────────────────
            step(2, "进度通知：长任务别让客户端干等")

            async def on_progress(progress, total, message):
                done = int(progress)
                bar = "█" * (done * 4) + "░" * (int(total - progress) * 4)
                print(magenta(f"   {bar} {done}/{int(total)}  {message}"))

            res = await session.call_tool("build_project", {}, progress_callback=on_progress)
            print(green(f"   {res.content[0].text}"))
            print()
            print(dim("   Server 侧就一行：await ctx.report_progress(progress=i, total=n, message=...)"))
            print(dim("   客户端没要进度的话，SDK 会静默跳过 —— 比 JS 省心（JS 要自己判断 progressToken 在不在）。"))
            print(dim("   另一个好处：带进度的请求，客户端可以据此重置超时计时，"))
            print(dim("   这样一个跑十分钟但一直有进度的任务，不会被 60 秒超时掐掉。"))

            # ─────────────────────────────────
            step(3, "Elicitation：Server 反过来问用户")
            print(cyan("   ① 用户不确认："))
            USER_WILL_CONFIRM = False
            r = await session.call_tool("delete_workspace", {"name": "生产环境"})
            print(f"      → {r.content[0].text}")
            print()
            print(cyan("   ② 用户确认："))
            USER_WILL_CONFIRM = True
            r = await session.call_tool("delete_workspace", {"name": "测试环境"})
            print(f"      → {r.content[0].text}")
            print()
            print(dim("   这是 MCP 里少数**反向**的能力：Server → 客户端 → 用户。"))
            print(dim("   前提是客户端给 ClientSession 传了 elicitation_callback，没传就用不了。"))
            print()
            print(yellow("   什么时候用它？"))
            print(dim("     • 危险操作的二次确认（本课这个例子）"))
            print(dim("     • 缺少必要参数时向用户要（而不是让模型瞎猜一个）"))
            print(dim("     • 需要凭证但不该让模型看到（用户直接填进客户端的表单里）"))
            print()
            print(dim("   最后一条特别值得琢磨：elicitation 让敏感数据可以**绕过模型**直接到达 Server。"))

    # ─────────────────────────────────────────
    step(4, "⚠️ 一份「已经过时了」的清单")
    print(red("   MCP 还在快速演进。2026-07-28 的 SEP-2577 一口气废弃了三个能力："))
    print()
    for name, what, note in [
        ("sampling", "Server 反过来请求客户端调模型", "曾是最被津津乐道的特性，教程满天飞 —— 现在已废弃"),
        ("logging", "notifications/message 结构化日志", "用 stderr 代替（第 05 课）"),
        ("roots", "客户端告诉 Server「你能访问哪些目录」", "已废弃"),
    ]:
        print(red(f"   ✗ {bold(name)}") + dim(f" —— {what}"))
        print(dim(f"        {note}"))
    print()
    print(dim("   还有一条：客户端 → 服务端方向的 progress 也在同一天被废弃了"))
    print(dim("   （服务端 → 客户端的进度，也就是本课第 2 步那个，还在）。"))
    print()
    print(bold("   怎么判断你看到的教程过不过时？"))
    print(green("      跑一下，看有没有 DeprecationWarning。"))
    print(dim("      Python SDK 会直接甩 MCPDeprecationWarning 到 stderr，最省事。"))
    print()
    tip("这也是为什么本教程每一课的代码都是真跑过才写进去的 —— MCP 这种演进速度，凭记忆写必错。")

    outro(
        [
            "结构化输出：Python 用返回类型标注自动生成 schema，JS 要手写 outputSchema",
            "进度通知：ctx.report_progress 一行搞定，客户端传 progress_callback 接收",
            "elicitation 是反向能力（Server → 客户端 → 用户），能让敏感数据绕过模型",
            "SEP-2577 废弃了 sampling / logging / roots —— 网上讲 sampling 的教程都过时了",
            "判断教程新旧最省事的办法：跑一下，看有没有 DeprecationWarning",
        ],
        "08",
    )


asyncio.run(main())
