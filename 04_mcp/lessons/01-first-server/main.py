# 第 01 课 · 你的第一个 Server：石头笔记 📝
# 上一课我们手写报文看清了协议。这一课用 SDK 写一个真正有用的 Server —— 一个笔记本。
import asyncio
import json
import pathlib
import re
import shutil
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.mcpclient import connect_to_server, text_of  # noqa: E402
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, bold  # noqa: E402

banner("📝", "第 01 课 · 你的第一个 Server：石头笔记")

HERE = pathlib.Path(__file__).resolve().parent
shutil.rmtree(HERE / "data", ignore_errors=True)  # 每次跑都从空笔记本开始


async def main():
    # ─────────────────────────────────────────
    step(1, "连上我们自己写的 Server")

    async with connect_to_server(HERE / "server.py") as client:
        tools = (await client.list_tools()).tools
        print(cyan(f"   连上了。它提供 {len(tools)} 个工具："))
        for t in tools:
            # ⚠️ 命名差异：Python SDK 全是 snake_case，JS SDK 全是 camelCase（destructiveHint）
            destructive = getattr(t.annotations, "destructive_hint", None) if t.annotations else None
            print(cyan(f"      • {bold(t.name)}" + (yellow("  ⚠️ 破坏性") if destructive else "")))
            print(dim(f"        {t.description}"))
        print()
        tip("这些 description 就是模型选工具的唯一依据。写得含糊，模型就会选错 —— 它是提示词，不是注释。")

        # ─────────────────────────────────────
        step(2, "记几条笔记")

        seed = [
            {"title": "MCP 是什么", "content": "JSON-RPC 2.0 + stdio/HTTP + 一份约定好的方法名清单。", "tags": ["技术", "MCP"]},
            {"title": "买菜", "content": "西红柿、鸡蛋、一把小葱。", "tags": ["生活", "待办"]},
            {"title": "RAG 优化顺序", "content": "先把 BM25 基线做扎实，再上向量，最后才考虑混合检索。", "tags": ["技术", "RAG"]},
        ]
        for n in seed:
            r = await client.call_tool("add_note", n)
            print(green(f"   ✅ {text_of(r)}"))

        # ─────────────────────────────────────
        step(3, "搜一搜")

        for q in ["技术", "鸡蛋", "量子力学"]:
            r = await client.call_tool("search_notes", {"query": q})
            print(cyan(f"   🔍 搜「{q}」"))
            print(dim("\n".join("      " + line for line in text_of(r).split("\n"))))
        print()
        tip("注意搜「量子力学」的结果：「没找到」是一条**正常返回**，不是错误。别让业务上的空结果去抛异常。")

        # ─────────────────────────────────────
        step(4, "两种失败的区别，再看一遍")

        bad = await client.call_tool("delete_note", {"id": "n不存在"})
        print(yellow(f"   删一条不存在的笔记 → isError: {bad.is_error}"))
        print(dim(f"      {text_of(bad)}"))
        print()
        print(dim("   这条 isError 会作为工具返回值进模型的上下文，模型看到后可以："))
        print(dim("     「这个 id 好像不对，我先 search_notes 查一下正确的 id」—— 自己就纠正了。"))
        print(dim("   如果这里抛的是协议错误，整个请求就崩了，模型什么都做不了。"))
        print()
        print(dim("   💡 两处 JS / Python 差异，这一课就撞上了两个："))
        print(dim("      ① 抛错方式：JS 手动 return { isError: true }；Python 直接 raise，SDK 自动包。"))
        print(dim("      ② 字段命名：JS 是 result.isError / destructiveHint（驼峰），"))
        print(dim("                  Python 是 result.is_error / destructive_hint（下划线）。"))
        print(dim("      协议报文本身永远是驼峰，是两边 SDK 各自向本语言习惯靠拢。跨语言抄代码时最容易在这里翻车。"))

        # ─────────────────────────────────────
        step(5, "annotations：给人看的一道保险")

        delete_tool = next(t for t in tools if t.name == "delete_note")
        print(dim(f"   delete_note 的 annotations: {json.dumps(delete_tool.annotations.model_dump(exclude_none=True), ensure_ascii=False)}"))
        print()
        print(dim("   destructiveHint / readOnlyHint / idempotentHint / openWorldHint 这四个提示"))
        print(dim("   **不影响模型的判断**，它们是给客户端看的：Claude Code 会据此在执行前弹确认框。"))
        print(yellow("   ⚠️ 它是「提示」不是「强制」—— 真正的权限控制得在你的 Server 里做，别指望客户端。"))

        r = await client.call_tool("search_notes", {"query": "MCP"})
        m = re.search(r"\[(n\d+)\]", text_of(r))
        if m:
            ok = await client.call_tool("delete_note", {"id": m.group(1)})
            print()
            print(green(f"   ✅ {text_of(ok)}"))

    outro(
        [
            "@server.tool(description=...) + 类型标注 —— 一个工具三要素",
            "description 是提示词不是注释，它决定模型选不选你这个工具",
            "业务失败让模型看到并自己纠正（Python 直接 raise，SDK 包成 isError）",
            "annotations 是给人看的保险（客户端弹确认框），不是权限控制",
            "Server 是子进程：用 async with 保证退出时关掉",
        ],
        "02",
    )


asyncio.run(main())
