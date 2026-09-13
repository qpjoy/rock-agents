"""污染方式 ①：启动时往 stdout 打一行**完整的**日志（带换行）"""
from mcp.server import MCPServer

print("Server 启动啦！")  # ⛔️ 写进了 stdout —— 协议专用车道

server = MCPServer(name="dirty-line", version="1.0.0")


@server.tool(description="测试")
def ping() -> str:
    return "pong"


if __name__ == "__main__":
    server.run(transport="stdio")
