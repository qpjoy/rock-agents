"""「天气台」Server —— 故意和 server_b 都提供一个叫 search 的工具"""
from mcp.server import MCPServer

server = MCPServer(name="weather", version="1.0.0")


@server.tool(description="搜索城市天气")
def search(q: str) -> str:
    return f"{q} today: 晴, 24℃"


@server.tool(description="查未来三天预报")
def forecast(city: str) -> str:
    return f"{city}: 晴 / 多云 / 小雨"


@server.tool(description="一个故意很慢的工具，用来演示客户端超时")
async def slow() -> str:
    import asyncio
    await asyncio.sleep(3)
    return "终于好了"


if __name__ == "__main__":
    server.run(transport="stdio")
