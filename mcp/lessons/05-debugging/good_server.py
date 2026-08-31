"""✅ 一个日志写对了地方的 Server。"""
import sys

from mcp.server import MCPServer


# ✅ stdout 是协议专用车道，stderr 才是你的日志车道。
def log(*a):
    print("[good-server]", *a, file=sys.stderr, flush=True)


log("Server 启动啦！")

server = MCPServer(name="good", version="1.0.0")


@server.tool(description="测试")
def ping() -> str:
    log("有人调用了 ping")
    return "pong"


if __name__ == "__main__":
    server.run(transport="stdio")
