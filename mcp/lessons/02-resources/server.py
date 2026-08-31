"""「石头笔记」MCP Server · v2 —— 加上资源（Resources）"""
import json
import pathlib
import sys
from datetime import datetime, timezone
from typing import Annotated

from mcp.server import MCPServer
from pydantic import Field

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from store import read_notes, write_notes  # noqa: E402

server = MCPServer(name="rock-notes", version="2.0.0")


@server.tool(description="把一条笔记存进「石头笔记」。用户说「记一下」「备忘」时用。")
def add_note(
    title: Annotated[str, Field(description="笔记标题")],
    content: Annotated[str, Field(description="笔记正文")],
    tags: Annotated[list[str], Field(description="标签")] = [],
) -> str:
    notes = read_notes()
    notes.append({
        "id": f"n{int(datetime.now(timezone.utc).timestamp() * 1000)}",
        "title": title, "content": content, "tags": tags,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    })
    write_notes(notes)
    return f"已记下《{title}》"


# ── 静态资源：一个固定 URI ────────────────────
# 资源是「只读数据」，由**应用**决定什么时候读，不是模型。
@server.resource(
    "notes://all",
    name="全部笔记",
    description="当前笔记本里的所有笔记（JSON 数组）",
    mime_type="application/json",
)
def all_notes() -> str:
    return json.dumps(read_notes(), ensure_ascii=False, indent=2)


@server.resource(
    "notes://stats",
    name="笔记统计",
    description="笔记数量与标签分布",
    mime_type="text/plain",
)
def stats() -> str:
    notes = read_notes()
    tags: dict[str, int] = {}
    for n in notes:
        for t in n["tags"]:
            tags[t] = tags.get(t, 0) + 1
    lines = [f"共 {len(notes)} 条笔记"]
    lines += [f"  #{t}: {c} 条" for t, c in sorted(tags.items(), key=lambda x: -x[1])]
    return "\n".join(lines)


# ── 资源模板：URI 里带参数，一条模板顶一批资源 ──
# {id} 会作为函数参数传进来。
@server.resource(
    "notes://note/{id}",
    name="单条笔记",
    description="按 id 读取一条笔记的原始数据",
    mime_type="application/json",
)
def one_note(id: str) -> str:
    note = next((n for n in read_notes() if n["id"] == id), None)
    if note is None:
        raise ValueError(f"没有 id 为 {id} 的笔记")
    return json.dumps(note, ensure_ascii=False, indent=2)


@server.resource(
    "notes://tag/{tag}",
    name="按标签筛选",
    description="读取某个标签下的全部笔记",
    mime_type="application/json",
)
def by_tag(tag: str) -> str:
    hits = [n for n in read_notes() if tag in n["tags"]]
    return json.dumps(hits, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    server.run(transport="stdio")
