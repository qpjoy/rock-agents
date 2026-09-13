"""「词典」Server —— 也提供一个叫 search 的工具，用来演示命名冲突"""
from mcp.server import MCPServer

server = MCPServer(name="dictionary", version="1.0.0")


@server.tool(description="查一个词的释义")
def search(q: str) -> str:
    return f"{q}：一个用来演示的词。"


if __name__ == "__main__":
    server.run(transport="stdio")
