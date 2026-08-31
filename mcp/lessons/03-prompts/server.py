"""「石头笔记」MCP Server · v3 —— 加上提示词模板（Prompts）"""
import json
import pathlib
import sys
from datetime import datetime, timezone
from typing import Annotated, Literal

from mcp.server import MCPServer
# ⚠️ Python 端构造多条消息要用这两个类，藏得比较深：
from mcp.server.mcpserver.prompts.base import AssistantMessage, UserMessage
from mcp.types import EmbeddedResource, TextContent, TextResourceContents
from pydantic import Field

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from store import read_notes, write_notes  # noqa: E402

server = MCPServer(name="rock-notes", version="3.0.0")


@server.tool(description="把一条笔记存进「石头笔记」")
def add_note(title: str, content: str, tags: list[str] = []) -> str:
    notes = read_notes()
    notes.append({
        "id": f"n{int(datetime.now(timezone.utc).timestamp() * 1000)}",
        "title": title, "content": content, "tags": tags,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    })
    write_notes(notes)
    return f"已记下《{title}》"


@server.resource("notes://all", name="全部笔记", mime_type="application/json")
def all_notes() -> str:
    return json.dumps(read_notes(), ensure_ascii=False, indent=2)


# ── Prompt 一：最简单的形式 —— 直接返回一个字符串 ──
# 返回 str 时 SDK 自动包成一条 user 消息。
# Prompt 由**用户**主动选用；在 Claude Code 里它会变成一条斜杠命令。
@server.prompt(title="生成周报", description="把本周的笔记整理成一份周报")
def weekly_report(
    tone: Annotated[Literal["正式", "轻松"], Field(description="周报的语气")],
) -> str:
    # Prompt 的回调可以做任何事 —— 包括去读数据、拼上下文。
    # 这一点很关键：Prompt 不是一段死模板，是一个**能现算的函数**。
    notes = read_notes()
    listing = "\n".join(
        f"- 【{'/'.join(n['tags']) or '未分类'}】{n['title']}：{n['content']}" for n in notes
    )
    return (
        f"下面是我这周记的全部笔记，请整理成一份{tone}风格的周报。\n"
        f"要求：按主题归类、突出进展和待办、控制在 300 字内。\n\n{listing}"
    )


# ── Prompt 二：多条消息，用 assistant 消息给模型「打样」──
@server.prompt(title="提取待办", description="从笔记里把所有待办事项挑出来，输出成清单")
def extract_todos() -> list:
    notes = read_notes()
    return [
        UserMessage("从笔记里提取待办，输出 Markdown 清单，每条一行。示例："),
        # 预置一轮 assistant 回复 = few-shot，直接把输出格式钉死
        AssistantMessage("- [ ] 买西红柿、鸡蛋（来源：《买菜》）"),
        UserMessage(f"明白了，请按这个格式处理下面的笔记：\n\n{json.dumps(notes, ensure_ascii=False, indent=2)}"),
    ]


# ── Prompt 三：把资源直接嵌进消息里 ──
@server.prompt(title="审阅笔记", description="让模型通读全部笔记并提出改进建议（演示把资源嵌进 prompt）")
def review_notes() -> list:
    return [
        UserMessage(content=EmbeddedResource(
            type="resource",  # ← 不是 text，是一份资源
            resource=TextResourceContents(
                uri="notes://all",  # ⚠️ 这里要传 str，传 AnyUrl 会校验失败
                mimeType="application/json",
                text=json.dumps(read_notes(), ensure_ascii=False, indent=2),
            ),
        )),
        UserMessage(content=TextContent(type="text", text="通读上面这些笔记，指出哪些记得太潦草、以后自己会看不懂。")),
    ]


if __name__ == "__main__":
    server.run(transport="stdio")
