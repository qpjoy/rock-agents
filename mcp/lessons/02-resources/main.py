# 第 02 课 · 资源 Resources：不是所有东西都该做成工具 📂
import asyncio
import json
import pathlib
import shutil
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.mcpclient import connect_to_server  # noqa: E402
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, red, bold  # noqa: E402

banner("📂", "第 02 课 · 资源 Resources：不是所有东西都该做成工具")

HERE = pathlib.Path(__file__).resolve().parent
shutil.rmtree(HERE / "data", ignore_errors=True)


async def main():
    async with connect_to_server(HERE / "server.py") as client:
        # ─────────────────────────────────────
        step(1, "先塞几条笔记进去")
        for n in [
            {"title": "MCP 三原语", "content": "Tools 模型定、Resources 应用定、Prompts 用户定。", "tags": ["技术", "MCP"]},
            {"title": "周三例会", "content": "讨论 Q3 目标，会后发纪要。", "tags": ["工作"]},
            {"title": "BM25 笔记", "content": "词频 × IDF × 长度归一化。", "tags": ["技术", "RAG"]},
        ]:
            await client.call_tool("add_note", n)
        print(dim("   已写入 3 条笔记"))

        # ─────────────────────────────────────
        step(2, "资源 ≠ 工具：核心区别是「谁做主」")
        print(dim("   ┌──────────┬──────────────┬─────────────────────────────────┐"))
        print(dim("   │ 原语     │ 谁决定用它   │ 类比                            │"))
        print(dim("   ├──────────┼──────────────┼─────────────────────────────────┤"))
        print(dim("   │ Tools    │ 模型         │ 函数调用：要不要调，模型自己想  │"))
        print(dim("   │ Resources│ 应用         │ HTTP GET：应用主动读了塞进上下文│"))
        print(dim("   │ Prompts  │ 用户         │ IDE 代码片段：用户主动选        │"))
        print(dim("   └──────────┴──────────────┴─────────────────────────────────┘"))
        print()
        tip("判断标准很实用：这个数据「每次对话都该在上下文里」→ 资源；「模型偶尔需要时才去拿」→ 工具。")

        # ─────────────────────────────────────
        step(3, "静态资源：固定 URI")
        for r in (await client.list_resources()).resources:
            print(cyan(f"   • {bold(str(r.uri))}  {r.name}  {dim(r.mime_type or '')}"))
        print()
        stats = await client.read_resource("notes://stats")
        print(green("   读 notes://stats："))
        for line in stats.contents[0].text.split("\n"):
            print(dim(f"      {line}"))

        # ─────────────────────────────────────
        step(4, "资源模板：URI 里带参数")
        # ⚠️ 命名差异：Python 是 resource_templates / uri_template（下划线），JS 是驼峰
        for t in (await client.list_resource_templates()).resource_templates:
            print(cyan(f"   • {bold(t.uri_template)}  {t.name}"))
        print()
        print(dim("   一条模板顶一批资源。URI 里的 {id} 会直接作为函数参数传进来："))
        print(dim("      @server.resource(\"notes://note/{id}\")"))
        print(dim("      def one_note(id: str) -> str: ..."))
        print()
        tagged = await client.read_resource("notes://tag/技术")
        items = json.loads(tagged.contents[0].text)
        print(green(f"   读 notes://tag/技术 → {len(items)} 条：{'、'.join(n['title'] for n in items)}"))

        # ─────────────────────────────────────
        step(5, "Python 与 JS 的一处设计差异")
        print(dim("   JS 的 ResourceTemplate 可以配一个 list 回调，把模板下的具体资源枚举出来"))
        print(dim("   （Claude Code 里会变成 @ 提及的候选项）："))
        print(dim("      new ResourceTemplate(\"notes://note/{id}\", { list: async () => ({ resources: [...] }) })"))
        print()
        print(dim("   Python 的 @server.resource 装饰器没有这个参数 —— 模板就只是模板。"))
        print(dim("   需要枚举的话，另外注册一个静态资源（比如 notes://all）把清单吐出来。"))
        print()
        tip("两边 SDK 不是逐字对齐的。写跨语言项目时，以**协议**为准，别假设另一边有同名参数。")

        # ─────────────────────────────────────
        step(6, "⚠️ 资源没有 isError 这回事")
        try:
            await client.read_resource("notes://note/根本不存在")
        except Exception as e:
            print(red("   读一个不存在的资源 → 直接抛协议错误："))
            print(dim(f"      {type(e).__name__}: {str(e)[:100]}"))
        print()
        print(yellow("   对比第 01 课：工具失败返回 isError，资源失败直接抛错。为什么不一样？"))
        print(dim("      因为「谁做主」不同。工具是**模型**调的，失败了要告诉模型让它自己纠正；"))
        print(dim("      资源是**应用**读的，失败了就是应用的 bug（URI 拼错了），该由应用代码处理，"))
        print(dim("      模型压根不该看到这个错误。"))

    outro(
        [
            "三原语的区别在「谁做主」：Tools 模型定 / Resources 应用定 / Prompts 用户定",
            "判断标准：每次对话都该在上下文里 → 资源；模型偶尔要 → 工具",
            "URI 模板让一条定义顶一批资源，{参数} 直接进函数签名",
            "JS 有 list 回调可枚举模板资源，Python 没有 —— 两边 SDK 不是逐字对齐的",
            "资源读失败 = 协议错误（应用的锅），不是 isError（模型的活）",
        ],
        "03",
    )


asyncio.run(main())
