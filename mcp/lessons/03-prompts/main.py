# 第 03 课 · 提示词 Prompts：把最好的那版提示词变成一键复用 📝
import asyncio
import pathlib
import shutil
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.mcpclient import connect_to_server  # noqa: E402
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, bold  # noqa: E402

banner("📝", "第 03 课 · 提示词 Prompts：把最好的那版提示词变成一键复用")

HERE = pathlib.Path(__file__).resolve().parent
shutil.rmtree(HERE / "data", ignore_errors=True)


async def main():
    async with connect_to_server(HERE / "server.py") as client:
        for n in [
            {"title": "买菜", "content": "西红柿、鸡蛋、一把小葱。周末去。", "tags": ["生活", "待办"]},
            {"title": "MCP 调研", "content": "看完了三原语，下周试着自己写一个 server。", "tags": ["工作", "待办"]},
            {"title": "会议纪要", "content": "Q3 目标定了三个，我负责第二个。", "tags": ["工作"]},
        ]:
            await client.call_tool("add_note", n)

        # ─────────────────────────────────────
        step(1, "Prompt 是给「用户」用的，不是给模型用的")
        print(dim("   这是三原语里最容易被忽略的一个，因为它不参与 Agent 的自动循环。"))
        print()
        print(cyan("     Tools     模型自己决定调不调  → 自动"))
        print(cyan("     Resources 应用决定读不读      → 自动"))
        print(yellow("     Prompts   用户主动挑一个用    → 手动 ⭐"))
        print()
        print(dim("   在 Claude Code 里，Server 提供的 prompt 会变成一条**斜杠命令**："))
        print(dim("      /mcp__rock-notes__weekly_report"))
        print()
        tip("它的价值：把「团队里写得最好的那版提示词」变成所有人都能一键复用的东西，而不是散落在各人的收藏夹里。")

        # ─────────────────────────────────────
        step(2, "列出这个 Server 提供了哪些模板")
        prompts = (await client.list_prompts()).prompts
        for p in prompts:
            args = ", ".join(f"{a.name}{'' if a.required else '?'}" for a in (p.arguments or []))
            print(cyan(f"   • {bold(p.name)}({args})  {dim(p.description or '')}"))

        # ─────────────────────────────────────
        step(3, "Prompt 不是死模板，是一个能现算的函数")
        report = await client.get_prompt("weekly_report", {"tone": "轻松"})
        print(dim(f'   get_prompt("weekly_report", {{"tone": "轻松"}}) → {len(report.messages)} 条消息'))
        print()
        print(green("   拿到的第一条消息："))
        for line in report.messages[0].content.text.split("\n"):
            print(dim(f"      {line}"))
        print()
        tip("注意：笔记内容是**回调里现读的**。Prompt 的回调可以查数据库、拼上下文、算日期 —— 它是函数，不是字符串。")

        # ─────────────────────────────────────
        step(4, "多条消息：用 assistant 消息给模型打样")
        todos = await client.get_prompt("extract_todos", {})
        print(dim(f"   extract_todos → {len(todos.messages)} 条消息："))
        for m in todos.messages:
            text = getattr(m.content, "text", "(非文本)")
            label = green("user     ") if m.role == "user" else yellow("assistant")
            print(f"      {label} {dim(text.replace(chr(10), ' ')[:70])}…")
        print()
        print(dim("   中间那条预置的 assistant 消息就是 **few-shot**：直接把输出格式钉死，"))
        print(dim("   比在提示词里写十行「请输出 Markdown 清单」管用得多。"))
        print()
        print(dim("   ⚠️ Python 侧构造多条消息要用 UserMessage / AssistantMessage，"))
        print(dim("      它们藏在 mcp.server.mcpserver.prompts.base 里。直接返回 mcp.types.PromptMessage"))
        print(dim("      不会报错，但会被当成未知对象序列化成一坨 JSON 塞进 user 消息 —— 很难查的坑。"))

        # ─────────────────────────────────────
        step(5, "把资源直接嵌进消息里")
        review = await client.get_prompt("review_notes", {})
        first = review.messages[0].content
        print(dim(f"   第一条消息的 content.type = {bold(first.type)}"))
        print(dim(f"   它带着一份资源：{first.resource.uri}（{first.resource.mime_type}）"))
        print(dim(f"   内容前 60 字：{' '.join(first.resource.text.split())[:60]}…"))
        print()
        print(dim('   content.type 除了 "text"，还可以是 "resource" 和 "image"。'))
        print(dim("   把资源嵌进 prompt =「这条命令自带它需要的全部上下文」，用户不用先手动 @ 一堆文件。"))

        # ─────────────────────────────────────
        step(6, "拿到 messages 之后呢？")
        print(dim("   get_prompt 返回的就是一组标准的对话消息。接下来完全由客户端决定："))
        print(dim("     • Claude Code：把它填进输入框，用户可以再改改再发"))
        print(dim("     • 你的程序：直接丢给模型 API"))
        print()
        print(dim("   注意 MCP 在这里的分工：**Server 只负责生成提示词，不负责调模型。**"))
        print(dim("   Server 里通常连模型 API key 都没有 —— 它是个纯粹的「能力提供方」。"))

    outro(
        [
            "Prompts 由用户主动选用，在 Claude Code 里表现为斜杠命令",
            "Prompt 的回调是个函数：能查库、能拼上下文、能算日期，不是死字符串",
            "预置 AssistantMessage = few-shot，钉死输出格式最有效的一招",
            "content.type 可以是 text / resource / image，资源能直接嵌进消息",
            "Server 只生成提示词，不调模型 —— 它是能力提供方，不是应用",
        ],
        "04",
    )


asyncio.run(main())
