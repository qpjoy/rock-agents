# 🎓 第 09 课 · 毕业设计：给「石头笔记 Pro」跑一遍验收
# 这个 main.py 本身就是一份**验收测试**：把前 8 课的每个知识点都点一遍。
import asyncio
import json
import pathlib
import shutil
import sys

import mcp.types as types
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, red, magenta, bold  # noqa: E402

banner("🎓", "第 09 课 · 毕业设计：石头笔记 Pro")

HERE = pathlib.Path(__file__).resolve().parent
shutil.rmtree(HERE / "data", ignore_errors=True)

STATE = {"passed": 0, "total": 0, "confirm": False}


def check(name: str, ok: bool, detail: str = ""):
    STATE["total"] += 1
    if ok:
        STATE["passed"] += 1
    print(f"   {green('✓') if ok else red('✗')} {name}" + (dim("  " + detail) if detail else ""))


async def elicitation_callback(context, params):
    print(yellow(f"   📨 {params.message}"))
    print(green(f"   👤 用户：{'确认' if STATE['confirm'] else '取消'}"))
    return types.ElicitResult(action="accept", content={"confirm": STATE["confirm"]})


async def main():
    params = StdioServerParameters(command=sys.executable, args=[str(HERE / "server.py")])
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write, elicitation_callback=elicitation_callback) as c:
            await c.initialize()

            # ─────────────────────────────────
            step(1, "三原语都在（第 01/02/03 课）")
            tools = (await c.list_tools()).tools
            resources = (await c.list_resources()).resources
            templates = (await c.list_resource_templates()).resource_templates
            prompts = (await c.list_prompts()).prompts

            check("工具", len(tools) == 4, ", ".join(t.name for t in tools))
            check("资源", len(resources) >= 2, ", ".join(str(r.uri) for r in resources))
            check("资源模板", len(templates) >= 1, ", ".join(t.uri_template for t in templates))
            check("提示词", len(prompts) == 2, ", ".join(p.name for p in prompts))
            check("每个工具都有 description", all(len(t.description or "") > 20 for t in tools))
            check("危险工具标了 destructiveHint",
                  next(t for t in tools if t.name == "delete_note").annotations.destructive_hint is True)
            check("只读工具标了 readOnlyHint",
                  next(t for t in tools if t.name == "search_notes").annotations.read_only_hint is True)

            # ─────────────────────────────────
            step(2, "批量导入 + 进度通知（第 07 课）")
            bulk = "\n".join([
                "MCP 三原语|Tools 模型定、Resources 应用定、Prompts 用户定。|技术,MCP",
                "买菜|西红柿、鸡蛋、一把小葱。|生活,待办",
                "周三例会|Q3 目标定了三个，我负责第二个。|工作",
                "BM25|词频 × IDF × 长度归一化。|技术,RAG",
            ])
            seen = {"n": 0}

            async def on_progress(progress, total, message):
                seen["n"] += 1
                done, tot = int(progress), int(total)
                print(magenta(f"   {'█' * (done * 3)}{'░' * ((tot - done) * 3)} {done}/{tot}  {message}"))

            imported = await c.call_tool("import_notes", {"text": bulk}, progress_callback=on_progress)
            check("导入成功", "4" in imported.content[0].text, imported.content[0].text)
            check("收到了进度通知", seen["n"] == 4, f"{seen['n']} 条")

            # ─────────────────────────────────
            step(3, "结构化输出（第 07 课）")
            found = await c.call_tool("search_notes", {"query": "技术"})
            check("content 有文本给模型读", len(found.content[0].text) > 0)
            check("structured_content 有 JSON 给程序用",
                  isinstance(found.structured_content.get("total"), int),
                  json.dumps(found.structured_content, ensure_ascii=False)[:70])
            print(dim(f"      → structured_content['total'] = {found.structured_content['total']}（数字，不用正则抠）"))

            empty = await c.call_tool("search_notes", {"query": "量子力学"})
            check("搜不到是正常返回，不是 isError",
                  not empty.is_error and empty.structured_content["total"] == 0)

            # ─────────────────────────────────
            step(4, "资源与模板（第 02 课）")
            stats = await c.read_resource("notes://stats")
            check("读静态资源", "共 4 条" in stats.contents[0].text)
            for line in stats.contents[0].text.split("\n"):
                print(dim(f"      {line}"))

            one_id = found.structured_content["notes"][0]["id"]
            one = await c.read_resource(f"notes://note/{one_id}")
            check("按模板读单条", json.loads(one.contents[0].text)["id"] == one_id)

            resource_errored = False
            try:
                await c.read_resource("notes://note/不存在")
            except Exception:
                resource_errored = True
            check("读不存在的资源 = 协议错误（不是 isError）", resource_errored)

            # ─────────────────────────────────
            step(5, "提示词（第 03 课）")
            report = await c.get_prompt("weekly_report", {"tone": "轻松"})
            check("weekly_report 现读了笔记内容", "买菜" in report.messages[0].content.text)
            todos = await c.get_prompt("extract_todos", {})
            check("extract_todos 有 few-shot 的 assistant 消息",
                  any(m.role == "assistant" for m in todos.messages))
            check("extract_todos 嵌了资源", any(m.content.type == "resource" for m in todos.messages))

            # ─────────────────────────────────
            step(6, "危险操作：annotations + elicitation 双保险（第 01/07 课）")
            bad = await c.call_tool("delete_note", {"id": "n没有这个"})
            check("删不存在的笔记 → isError 让模型自纠", bad.is_error is True)

            STATE["confirm"] = False
            cancelled = await c.call_tool("delete_note", {"id": one_id})
            check("用户取消 → 没删", "取消" in cancelled.content[0].text)

            STATE["confirm"] = True
            deleted = await c.call_tool("delete_note", {"id": one_id})
            check("用户确认 → 删掉了", "已删除" in deleted.content[0].text)

            after = await c.read_resource("notes://stats")
            check("统计资源同步更新", "共 3 条" in after.contents[0].text)

    # ─────────────────────────────────────────
    step(7, "验收结果")
    p, t = STATE["passed"], STATE["total"]
    print()
    print(bold(green(f"   🎉 {p}/{t} 全部通过") if p == t else yellow(f"   {p}/{t} 通过")))
    print()
    print(dim("   这个 main.py 本身就是一份**验收测试**。"))
    print(dim("   写 MCP Server 时把它照抄一份，每加一个能力就加一条 check ——"))
    print(dim("   比在 Claude Code 里手动点快十倍，还能进 CI。"))
    print()
    tip("对照 LangChain 轨道第 24 课：那里给 Agent 写评测集，这里给 Server 写验收测试。同一个道理。")

    # ─────────────────────────────────────────
    step(8, "接下来把它用起来")
    print(dim("   本课的 Server 支持两种传输（第 06 课）："))
    print(cyan("      python lessons/09-capstone/server.py           # stdio，给 Claude Code"))
    print(cyan("      python lessons/09-capstone/server.py --http    # HTTP，给团队共用"))
    print()
    print(dim("   接进 Claude Code（第 08 课）——注意用虚拟环境里的解释器绝对路径："))
    print(cyan(f"      claude mcp add rock-notes-pro -- {sys.executable} {HERE / 'server.py'}"))
    print()
    print(dim("   然后在 Claude Code 里试试："))
    print(dim("      「帮我记一下：明天下午三点和张三对 Q3 目标」"))
    print(dim("      「我之前记过什么关于 RAG 的？」"))
    print(dim("      /mcp__rock-notes-pro__weekly_report"))

    outro(
        [
            "一个及格的 Server：三原语齐全 + description 写清楚 + annotations 标对",
            "结构化输出给程序、文本给模型；空结果是正常返回，业务失败才 isError",
            "长任务发进度，危险操作用 elicitation 二次确认（并写好降级路径）",
            "同一份业务代码，stdio 和 HTTP 两种传输随便切",
            "给 Server 写验收测试 —— 比手动点快十倍，还能进 CI",
        ],
        "",
    )
    print("🎓 恭喜毕业！三条轨道的关系见 mcp/README.md 末尾。\n")


asyncio.run(main())
