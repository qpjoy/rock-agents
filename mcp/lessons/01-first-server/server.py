"""「石头笔记」MCP Server · v1 —— 只有工具

这个文件是一个**独立进程**。直接 `python server.py` 会看到它安静地等在那儿：
它在等标准输入里的 JSON-RPC 消息。这不是卡死，是正常的。

⚠️ mcp 2.0 起这个类叫 MCPServer（1.x 时代叫 FastMCP，网上教程大多还是旧名字）。
"""
import pathlib
import sys
from datetime import datetime, timezone
from typing import Annotated

from mcp.server import MCPServer
from pydantic import Field

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from store import read_notes, write_notes  # noqa: E402

server = MCPServer(name="rock-notes", version="1.0.0")


# ── 工具一：记一条笔记 ──────────────────────
# ⚠️ description 不是注释，是**提示词**：模型全靠它判断该不该调这个工具。
# Python 版的参数说明写在 Annotated[..., Field(description=...)] 里，
# 对应 JS 版的 z.string().describe(...)。
@server.tool(
    title="记笔记",
    description=(
        "把一条笔记存进「石头笔记」。适用于用户说「记一下」「帮我记下来」「备忘」的时候。"
        "tags 用来分类，方便以后检索，没有就留空数组。"
    ),
)
def add_note(
    title: Annotated[str, Field(description="笔记标题，一句话概括")],
    content: Annotated[str, Field(description="笔记正文")],
    tags: Annotated[list[str], Field(description='标签，如 ["工作", "待办"]')] = [],
) -> str:
    notes = read_notes()
    note = {
        "id": f"n{int(datetime.now(timezone.utc).timestamp() * 1000)}",
        "title": title,
        "content": content,
        "tags": tags,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    notes.append(note)
    write_notes(notes)
    return f"已记下《{title}》（id: {note['id']}）"


# ── 工具二：搜笔记 ──────────────────────────
@server.tool(
    title="搜笔记",
    description="在「石头笔记」里按关键词搜索。会同时匹配标题、正文和标签。回答用户「我之前记过什么」时用它。",
)
def search_notes(
    query: Annotated[str, Field(description="搜索关键词")],
    limit: Annotated[int, Field(description="最多返回几条", ge=1, le=20)] = 5,
) -> str:
    notes = read_notes()
    q = query.lower()
    hits = [n for n in notes if q in f"{n['title']} {n['content']} {' '.join(n['tags'])}".lower()]
    if not hits:
        # ⚠️「没搜到」不是错误，是一个正常结果。别抛异常。
        return f"没有找到包含「{query}」的笔记。"
    return "\n".join(
        f"[{n['id']}] {n['title']}（{'/'.join(n['tags']) or '无标签'}）\n  {n['content']}"
        for n in hits[:limit]
    )


# ── 工具三：删笔记 ──────────────────────────
# annotations 是给客户端看的「元数据」：destructive_hint 会让 Claude Code 这类客户端
# 在执行前弹出确认框。它不影响模型的判断，是给**人**的一道保险。
from mcp.types import ToolAnnotations  # noqa: E402


@server.tool(
    title="删除笔记",
    description="按 id 删除一条笔记。这是不可撤销的操作。",
    annotations=ToolAnnotations(destructiveHint=True, idempotentHint=False),
)
def delete_note(id: Annotated[str, Field(description="笔记 id，形如 n1700000000000")]) -> str:
    notes = read_notes()
    hit = next((n for n in notes if n["id"] == id), None)
    if hit is None:
        # 业务失败 → 抛异常，SDK 会包成 isError: true 交给模型自己纠正
        raise ValueError(f"没有 id 为 {id} 的笔记。")
    notes.remove(hit)
    write_notes(notes)
    return f"已删除《{hit['title']}》。"


if __name__ == "__main__":
    server.run(transport="stdio")
