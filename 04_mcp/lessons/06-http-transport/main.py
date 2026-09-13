# 第 06 课 · HTTP 传输：从「本机子进程」到「团队共用的服务」🌐
import asyncio
import json
import pathlib
import socket
import subprocess
import sys

import httpx2 as httpx  # ⚠️ mcp 2.0 依赖的是 httpx2（httpx 的 2.x 分支包名）
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, red, bold  # noqa: E402

banner("🌐", "第 06 课 · HTTP 传输：从「本机子进程」到「团队共用的服务」")

HERE = pathlib.Path(__file__).resolve().parent


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


async def wait_until_up(url: str, timeout: float = 20.0):
    """轮询到服务起来为止 —— 子进程起 uvicorn 要一会儿。"""
    async with httpx.AsyncClient() as c:
        for _ in range(int(timeout * 10)):
            try:
                await c.post(url, json={}, timeout=1)
                return True
            except Exception:
                await asyncio.sleep(0.1)
    return False


async def main():
    # ─────────────────────────────────────────
    step(1, "两种传输，各管一段")
    print(dim("   ┌────────────┬──────────────────────┬────────────────────────────┐"))
    print(dim("   │            │ stdio                │ Streamable HTTP            │"))
    print(dim("   ├────────────┼──────────────────────┼────────────────────────────┤"))
    print(dim("   │ Server 在哪│ 客户端拉起的子进程   │ 一个独立的网络服务         │"))
    print(dim("   │ 谁能用     │ 只有本机这个客户端   │ 任何能访问这个 URL 的人    │"))
    print(dim("   │ 装什么     │ 用户得装好运行环境   │ 用户什么都不用装           │"))
    print(dim("   │ 更新       │ 每个用户各自更新     │ 你 deploy 一次，所有人生效 │"))
    print(dim("   │ 鉴权       │ 不需要（本机信任）   │ **必须做**（OAuth / token）│"))
    print(dim("   │ 适合       │ 本地工具、文件、Git  │ SaaS、团队内部服务         │"))
    print(dim("   └────────────┴──────────────────────┴────────────────────────────┘"))
    print()
    tip("选择很简单：要碰用户本机的东西（文件、Git、本地数据库）→ stdio；提供一个大家共用的能力 → HTTP。")

    # ─────────────────────────────────────────
    step(2, "改造成本：业务代码一行不改")
    print(dim('   stdio 版最后一行：  server.run(transport="stdio")'))
    print(green('   HTTP 版换成：       server.run(transport="streamable-http", host="127.0.0.1", port=8931)'))
    print()
    print(dim("   工具、资源、提示词的定义 —— 一个字都不用动。"))
    print(dim("   Python 侧比 JS 还省事：JS 得自己套一层 http.createServer 转发请求，"))
    print(dim("   Python 的 run() 直接把 uvicorn 帮你起好了。"))

    # ─────────────────────────────────────────
    step(3, "起服务，连上去")
    port = free_port()
    url = f"http://127.0.0.1:{port}/mcp"
    proc = subprocess.Popen(
        [sys.executable, str(HERE / "server.py")],
        env={**__import__("os").environ, "PORT": str(port)},
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        if not await wait_until_up(url):
            print(red("   服务没起来，跳过后续步骤"))
            return
        print(green(f"   ✅ HTTP Server 已启动（独立进程）：{url}"))

        # ⚠️ mcp 2.0 的 streamable_http_client 只 yield 两条流（1.x 时代还多返回一个
        #    get_session_id 回调）。网上的旧例子解包成三个会直接 ValueError。
        async with streamable_http_client(url) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                print(green("   ✅ 客户端连上了"))
                print()
                print(dim("   注意那个 session id —— HTTP 本身是无状态的，MCP 靠 Mcp-Session-Id 这个响应头"))
                print(dim("   把多次 HTTP 请求串成一个有状态的会话。stdio 不需要它（一个进程就是一个会话）。"))

                tools = (await session.list_tools()).tools
                print()
                print(cyan(f"   工具：{', '.join(t.name for t in tools)}"))
                await session.call_tool("add_note", {"title": "HTTP 笔记", "content": "从网络上记的"})
                r = await session.call_tool("count_notes", {})
                print(green(f"   调用结果：{r.content[0].text}"))

        # ─────────────────────────────────────
        step(4, "用 curl 看看真实的 HTTP 报文")
        print(dim("   MCP over HTTP 就是普通的 POST + JSON body。你可以直接 curl 它："))
        print()
        print(cyan(f"      curl -i -X POST {url} \\"))
        print(cyan("        -H 'Content-Type: application/json' \\"))
        print(cyan("        -H 'Accept: application/json, text/event-stream' \\"))
        print(cyan("""        -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"""))
        print(cyan("""             "protocolVersion":"2025-06-18","capabilities":{},"""))
        print(cyan("""             "clientInfo":{"name":"curl","version":"1"}}}'"""))
        print()
        async with httpx.AsyncClient() as c:
            resp = await c.post(
                url,
                headers={"content-type": "application/json", "accept": "application/json, text/event-stream"},
                content=json.dumps({
                    "jsonrpc": "2.0", "id": 1, "method": "initialize",
                    "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                               "clientInfo": {"name": "curl", "version": "1"}},
                }),
            )
        print(dim(f"   实际发一次 → HTTP {resp.status_code}"))
        print(dim(f"   Content-Type:   {resp.headers.get('content-type')}"))
        print(dim(f"   Mcp-Session-Id: {resp.headers.get('mcp-session-id')}"))
        print()
        print(dim("   注意 Content-Type 是 text/event-stream ——「Streamable」这个名字就来自这里："))
        print(dim("   同一个端点，简单请求直接返 JSON，需要推送时升级成 SSE 流。"))

        # ─────────────────────────────────────
        step(5, "⚠️ 上网 = 必须做安全")
        print(red("   stdio 时代你可以不管安全（Server 是用户自己机器上的进程）。"))
        print(red("   一旦变成 HTTP，下面几条一个都不能少："))
        print()
        for k, v in [
            ("绑定地址", "开发时绑 127.0.0.1（Python 的默认值就是它）。绑 0.0.0.0 之前先想清楚谁能访问到"),
            ("校验 Origin", "防 DNS rebinding：浏览器里的恶意页面可以偷偷请求你的 localhost 服务"),
            ("鉴权", "MCP 规范推荐 OAuth 2.1；内部服务至少也要一个 Bearer token"),
            ("会话管理", "session id 要够随机、要有过期、要能撤销"),
            ("限流", "Server 的工具后面可能是数据库或第三方 API，别让人打爆"),
            ("HTTPS", "session id 相当于凭证，明文传输等于裸奔"),
        ]:
            print(yellow(f"   ▸ {bold(k)}"))
            print(dim(f"      {v}"))
        print()
        print(dim("   Python 的 run() 还有个 transport_security= 参数可以配 Origin 白名单，"))
        print(dim("   以及 stateless_http=True（每个请求独立，适合无状态部署到 Serverless）。"))
        print(dim("   本课的 server.py 是**教学版**，没有鉴权。别直接拿去上线。"))
    finally:
        proc.terminate()
        proc.wait(timeout=5)

    outro(
        [
            "换传输不用改业务代码：MCP 把协议和传输分得很干净",
            "Python 的 run(transport=\"streamable-http\") 直接起好 uvicorn，比 JS 省事",
            "HTTP 无状态，靠 Mcp-Session-Id 响应头把多次请求串成一个会话",
            "「Streamable」= 同一个端点，简单请求返 JSON，需要推送时升级 SSE",
            "上网就必须做安全：Origin 校验、鉴权、限流、HTTPS，一个都不能少",
        ],
        "07",
    )


asyncio.run(main())
