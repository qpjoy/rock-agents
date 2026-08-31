"""「石头笔记」MCP Server · HTTP 版

和 stdio 版的区别只有最后一行：run(transport="streamable-http")。
业务代码（工具、资源、提示词）**一行都不用改** —— 这就是分层的价值。

单独启动：  .venv/bin/python lessons/06-http-transport/server.py
默认地址：  http://127.0.0.1:8931/mcp
"""
import os
import sys

from mcp.server import MCPServer

server = MCPServer(name="rock-notes-http", version="1.0.0")
NOTES: list[dict] = []


@server.tool(description="记一条笔记")
def add_note(title: str, content: str) -> str:
    NOTES.append({"title": title, "content": content})
    return f"已记下《{title}》，当前共 {len(NOTES)} 条"


@server.tool(description="统计笔记数量")
def count_notes() -> str:
    return f"共 {len(NOTES)} 条笔记"


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8931))
    print(f"MCP HTTP Server 启动中：http://127.0.0.1:{port}/mcp", file=sys.stderr, flush=True)
    # ⚠️ host 默认就是 127.0.0.1，别随手改成 0.0.0.0 —— 见本课第 5 步
    server.run(transport="streamable-http", host="127.0.0.1", port=port)
