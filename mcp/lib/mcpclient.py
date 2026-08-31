"""lib/mcpclient.py —— 一个极简的「连上某个 Server 脚本」助手

课程里反复要做同一件事：把某个 server.py 作为子进程拉起来并连上它。
第 04 课会把这层拆开，手写握手的每一步；在那之前先用这个省点篇幅。
"""
import sys
from contextlib import asynccontextmanager

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


@asynccontextmanager
async def connect_to_server(server_path: str):
    """连接一个本地 MCP Server 脚本（以子进程方式拉起），yield 一个已初始化的 ClientSession。"""
    params = StdioServerParameters(command=sys.executable, args=[str(server_path)])
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            yield session


def text_of(result) -> str:
    """把 call_tool 的返回压成一段纯文本，方便打印"""
    return "\n".join(c.text for c in result.content if getattr(c, "type", None) == "text")
