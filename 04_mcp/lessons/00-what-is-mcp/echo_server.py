# 一个「什么都不会」的最小 MCP Server —— 只有一个 echo 工具。
# 和同目录的 echo-server.js 完全等价，用来对照两种语言。
#
# ⚠️ mcp 2.0 起，这个类叫 MCPServer；网上大量教程写的还是 FastMCP（1.x 的旧名字）。
from mcp.server import MCPServer

server = MCPServer(name="echo-server", version="1.0.0")


@server.tool(description="把你说的话原样回给你")
def echo(text: str) -> str:
    return f"你说的是：{text}"


if __name__ == "__main__":
    server.run(transport="stdio")
