"""🎓 毕业设计 ·「石头笔记 Pro」MCP Server

前 8 课的全部知识点，装在一个真能用的 Server 里：
  第 01 课  工具三要素 / 业务失败 / annotations
  第 02 课  资源 + URI 模板
  第 03 课  提示词模板（含 few-shot、嵌入资源）
  第 05 课  日志走 stderr
  第 07 课  结构化输出 / 进度通知 / elicitation

启动：python server.py            （stdio，给 Claude Code 用）
      python server.py --http     （HTTP，给团队共用）
"""
import asyncio
import json
import os
import pathlib
import sys
from datetime import datetime, timezone
from typing import Annotated

from mcp.server import MCPServer
from mcp.server.mcpserver import Context
from mcp.server.mcpserver.prompts.base import AssistantMessage, UserMessage
from mcp.types import EmbeddedResource, TextContent, TextResourceContents, ToolAnnotations
from pydantic import BaseModel, Field

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from store import read_notes, write_notes  # noqa: E402


# 第 05 课：日志走 stderr，stdout 是协议专用车道
def log(*a):
    print("[rock-notes-pro]", *a, file=sys.stderr, flush=True)


server = MCPServer(name="rock-notes-pro", version="1.0.0")


def _new_id(n: int) -> str:
    return f"n{int(datetime.now(timezone.utc).timestamp() * 1000)}{n}"


# ══ 工具 ═══════════════════════════════════════
@server.tool(
    title="记笔记",
    description=(
        "把一条笔记存进「石头笔记」。用户说「记一下」「帮我记」「备忘」时用。"
        "tags 用于分类检索；不确定就留空数组，别硬编。"
    ),
    annotations=ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=False),
)
def add_note(
    title: Annotated[str, Field(description="一句话概括的标题")],
    content: Annotated[str, Field(description="笔记正文")],
    tags: Annotated[list[str], Field(description='标签，如 ["工作","待办"]')] = [],
) -> str:
    notes = read_notes()
    note = {"id": _new_id(len(notes)), "title": title, "content": content, "tags": tags,
            "createdAt": datetime.now(timezone.utc).isoformat()}
    notes.append(note)
    write_notes(notes)
    log("add_note", note["id"], title)
    return f"已记下《{title}》（{note['id']}）"


# 第 07 课：结构化输出 —— 返回类型标注成模型，schema 自动生成
class NoteBrief(BaseModel):
    id: str
    title: str
    tags: list[str]


class SearchResult(BaseModel):
    total: int
    notes: list[NoteBrief]


@server.tool(
    title="搜笔记",
    description="按关键词搜索笔记，匹配标题、正文和标签。回答「我之前记过什么」时用它。",
    annotations=ToolAnnotations(readOnlyHint=True),
)
def search_notes(
    query: Annotated[str, Field(description="搜索关键词")],
    limit: Annotated[int, Field(description="最多返回几条", ge=1, le=20)] = 5,
) -> SearchResult:
    q = query.lower()
    hits = [n for n in read_notes() if q in f"{n['title']} {n['content']} {' '.join(n['tags'])}".lower()]
    # 搜不到是**正常返回**（total=0），不是错误
    return SearchResult(total=len(hits),
                        notes=[NoteBrief(id=n["id"], title=n["title"], tags=n["tags"]) for n in hits[:limit]])


# 第 07 课：进度通知
@server.tool(title="批量导入", description="一次导入多条笔记（每行一条，格式「标题|正文|标签1,标签2」）")
async def import_notes(
    text: Annotated[str, Field(description="多行文本，每行一条笔记")],
    ctx: Context,
) -> str:
    lines = [ln.strip() for ln in text.split("\n") if ln.strip()]
    notes = read_notes()
    for i, line in enumerate(lines, start=1):
        parts = (line.split("|") + ["", ""])[:3]
        title, content, tag_str = (p.strip() for p in parts)
        notes.append({"id": _new_id(len(notes)), "title": title, "content": content,
                      "tags": [t.strip() for t in tag_str.split(",") if t.strip()],
                      "createdAt": datetime.now(timezone.utc).isoformat()})
        await asyncio.sleep(0.06)  # 假装很慢
        await ctx.report_progress(progress=i, total=len(lines), message=title)
    write_notes(notes)
    return f"导入完成，共 {len(lines)} 条"


# 第 01 课 annotations + 第 07 课 elicitation：危险操作双保险
class Confirm(BaseModel):
    confirm: bool = Field(description="确认删除")


@server.tool(
    title="删除笔记",
    description=(
        "按 id 永久删除一条笔记，不可撤销。id 必须是 search_notes 或资源列表里真实存在的那个，"
        "不要凭标题猜 id —— 拿不准就先 search_notes 查一次。"
    ),
    annotations=ToolAnnotations(destructiveHint=True, idempotentHint=False),
)
async def delete_note(id: str, ctx: Context) -> str:
    notes = read_notes()
    note = next((n for n in notes if n["id"] == id), None)
    if note is None:
        # 业务失败 → raise，SDK 包成 isError，让模型自己纠正
        raise ValueError(f"没有 id 为 {id} 的笔记。可以先用 search_notes 查一下。")

    # 客户端支持 elicitation 就问一句；不支持就直接删（降级路径）
    if ctx.client_capabilities and ctx.client_capabilities.elicitation:
        result = await ctx.elicit(message=f"确认删除《{note['title']}》吗？不可撤销。", schema=Confirm)
        if result.action != "accept" or not result.data.confirm:
            return "已取消删除。"

    notes.remove(note)
    write_notes(notes)
    log("delete_note", id)
    return f"已删除《{note['title']}》。"


# ══ 资源（第 02 课）════════════════════════════
@server.resource("notes://stats", name="笔记统计", description="总数与标签分布", mime_type="text/plain")
def stats() -> str:
    notes = read_notes()
    tags: dict[str, int] = {}
    for n in notes:
        for t in n["tags"]:
            tags[t] = tags.get(t, 0) + 1
    return "\n".join([f"共 {len(notes)} 条笔记"] +
                     [f"  #{t}: {c}" for t, c in sorted(tags.items(), key=lambda x: -x[1])])


@server.resource("notes://all", name="全部笔记", description="全部笔记原始数据", mime_type="application/json")
def all_notes() -> str:
    return json.dumps(read_notes(), ensure_ascii=False, indent=2)


@server.resource("notes://note/{id}", name="单条笔记", description="按 id 读取原始数据",
                 mime_type="application/json")
def one_note(id: str) -> str:
    note = next((n for n in read_notes() if n["id"] == id), None)
    if note is None:
        raise ValueError(f"没有 id 为 {id} 的笔记")  # 资源读不到 = 协议错误
    return json.dumps(note, ensure_ascii=False, indent=2)


# ══ 提示词（第 03 课）══════════════════════════
@server.prompt(title="生成周报", description="把笔记整理成一份周报")
def weekly_report(tone: Annotated[str, Field(description="正式 或 轻松")]) -> str:
    listing = "\n".join(f"- 【{'/'.join(n['tags']) or '未分类'}】{n['title']}：{n['content']}"
                        for n in read_notes())
    return f"把下面的笔记整理成一份{tone}风格的周报，按主题归类、突出进展和待办、300 字内。\n\n{listing}"


@server.prompt(title="提取待办", description="把笔记里的待办挑成清单")
def extract_todos() -> list:
    return [
        UserMessage("从笔记里提取待办，输出 Markdown 清单。示例："),
        AssistantMessage("- [ ] 买西红柿、鸡蛋（来源：《买菜》）"),  # few-shot
        UserMessage(content=EmbeddedResource(
            type="resource",
            resource=TextResourceContents(uri="notes://all", mimeType="application/json",
                                          text=json.dumps(read_notes(), ensure_ascii=False, indent=2)),
        )),
        UserMessage(content=TextContent(type="text", text="请按上面的格式处理这些笔记。")),
    ]


# ══ 两种传输（第 06 课）════════════════════════
if __name__ == "__main__":
    if "--http" in sys.argv:
        port = int(os.environ.get("PORT", 8933))
        log(f"HTTP 模式：http://127.0.0.1:{port}/mcp")
        server.run(transport="streamable-http", host="127.0.0.1", port=port)
    else:
        log("stdio 模式启动")
        server.run(transport="stdio")
