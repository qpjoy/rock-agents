"""污染方式 ②：工具执行中往 stdout 写一段**不带换行**的输出

这是最真实的场景：第三方库的进度条、print(..., end="")、tqdm……
"""
import sys

from mcp.server import MCPServer

server = MCPServer(name="dirty-partial", version="1.0.0")


@server.tool(description="测试")
def ping() -> str:
    sys.stdout.write("处理中...")  # ⛔️ 没有换行！
    sys.stdout.flush()
    return "pong"


if __name__ == "__main__":
    server.run(transport="stdio")
