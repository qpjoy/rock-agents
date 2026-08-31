# 第 00 课 · MCP 到底是什么：把协议拆开看 🔌
# 这一课不用任何 SDK 的客户端。我们手写 JSON-RPC 报文，直接喂给 Server 的标准输入，
# 再读它标准输出里吐出来的东西 —— 看完这一课，MCP 对你就没有神秘感了。
import json
import pathlib
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.pretty import banner, step, tip, outro, dim, cyan, green, yellow, bold  # noqa: E402

banner("🔌", "第 00 课 · MCP 到底是什么：把协议拆开看")

HERE = pathlib.Path(__file__).resolve().parent

# ─────────────────────────────────────────────
step(1, "一句话：MCP = JSON-RPC 2.0 + 一套约定好的方法名")

print(dim("   很多人以为 MCP 是什么高深的 AI 技术。不是。它就是："))
print()
print(cyan("     ① 传输层：stdio（子进程的标准输入输出）或 HTTP"))
print(cyan("     ② 消息格式：JSON-RPC 2.0，一行一条 JSON"))
print(cyan("     ③ 一份方法名清单：initialize / tools/list / tools/call / resources/read / prompts/get ……"))
print()
tip("就这三条。你现在就可以用 cat 和 echo 手动和一个 MCP Server 对话 —— 本课就是这么干的。")

# ─────────────────────────────────────────────
step(2, "启动一个 Server 子进程，直接往它嘴里塞 JSON")

child = subprocess.Popen(
    [sys.executable, str(HERE / "echo_server.py")],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    text=True,
    encoding="utf-8",
    bufsize=1,  # 行缓冲：stdio 传输就是一行一条消息
)


def send(msg, expect_reply=True):
    """发一条 JSON-RPC 消息；有 id 的等回复，没 id 的（通知）发完就走。"""
    print(yellow("   ▶ 我们发：") + dim(json.dumps(msg, ensure_ascii=False)))
    child.stdin.write(json.dumps(msg, ensure_ascii=False) + "\n")
    child.stdin.flush()
    if not expect_reply:
        return None
    while True:
        line = child.stdout.readline()
        if not line:
            raise RuntimeError("Server 没了")
        if not line.strip():
            continue
        reply = json.loads(line)
        print(green("   ◀ Server 回：") + dim(json.dumps(reply, ensure_ascii=False)[:150]))
        if reply.get("id") == msg.get("id"):
            return reply


# ─────────────────────────────────────────────
step(3, "第一条消息：initialize —— 双方交换名片和能力")

init = send({
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
        "protocolVersion": "2025-06-18",
        "capabilities": {},  # 客户端支持什么（sampling / roots / elicitation……），这里啥也不支持
        "clientInfo": {"name": "手写客户端", "version": "0.0.1"},
    },
})
info = init["result"]["serverInfo"]
print()
print(bold(f"   握手成功。对面是：{info['name']} v{info['version']}"))
print(dim(f"   它声明自己有这些能力：{', '.join(init['result']['capabilities'].keys())}"))
print(dim(f"   双方敲定的协议版本：{init['result']['protocolVersion']}"))

send({"jsonrpc": "2.0", "method": "notifications/initialized"}, expect_reply=False)
print(dim("   （notifications/initialized 没有 id —— 没有 id 的消息就是「通知」，对方不回复）"))

# ─────────────────────────────────────────────
step(4, "第二条：tools/list —— 你都会点啥？")

lst = send({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
print()
for t in lst["result"]["tools"]:
    print(bold(f"   工具 {t['name']}"))
    print(dim(f"     description: {t.get('description')}"))
    print(dim(f"     inputSchema: {json.dumps(t['inputSchema'], ensure_ascii=False)}"))
print()
tip("看清楚了吗？工具的名字、描述、参数 schema —— 这就是全部。它们会被客户端塞进模型的提示词里，模型据此决定调不调。")

# ─────────────────────────────────────────────
step(5, "第三条：tools/call —— 真的调一下")

call = send({
    "jsonrpc": "2.0", "id": 3, "method": "tools/call",
    "params": {"name": "echo", "arguments": {"text": "石头你好"}},
})
print()
print(bold(f"   返回内容：{json.dumps(call['result']['content'], ensure_ascii=False)}"))
print(dim("   content 是个数组，因为一个工具可以同时返回文字、图片、甚至嵌入的资源。"))

# ─────────────────────────────────────────────
step(6, "错误长什么样 —— 两种，别搞混")

proto_err = send({"jsonrpc": "2.0", "id": 4, "method": "完全不存在的/方法", "params": {}})
print()
print(bold("   ① 协议级错误 —— 回的是 error 字段，没有 result："))
print(dim(f"      {json.dumps(proto_err.get('error'), ensure_ascii=False)}"))
print(dim("      -32601 是 JSON-RPC 标准错误码「方法不存在」。这类错误是客户端的锅，模型看不到。"))

tool_err = send({
    "jsonrpc": "2.0", "id": 5, "method": "tools/call",
    "params": {"name": "不存在的工具", "arguments": {}},
})
print()
print(bold("   ② 工具级错误 —— 回的是正常 result，但带 isError: true："))
print(dim(f"      {json.dumps(tool_err.get('result'), ensure_ascii=False)}"))
print()
print(yellow("   ⚠️ 这个区分是 MCP 设计里很讲究的一点："))
print(dim("      error 字段     → 协议坏了，客户端自己处理，**不给模型看**"))
print(dim("      isError: true  → 工具执行失败，作为工具返回值**给模型看**"))
print()
print(dim("      为什么工具失败要给模型看？因为模型能自己纠正 —— 订单号打错了就换一个再查，"))
print(dim("      API 超时了就换个说法重试。这正是 Agent 循环该干的事。"))

child.terminate()

# ─────────────────────────────────────────────
step(7, "所以 MCP 解决了什么")

print(dim("   没有 MCP：M 个 AI 应用 × N 个数据源 = M×N 套定制对接"))
print(green("   有了 MCP：M + N。Server 写一次，所有 MCP 客户端通用。"))
print()
print(dim("   现在支持 MCP 的客户端已经有：Claude Code / Claude 桌面版 / Cursor / Windsurf /"))
print(dim("   Zed / Cline / 各种 Agent 框架（本仓库 lessons/23 就用 LangChain 接了一个）……"))
print()
print(bold("   你写一个 Server，上面这些全都能用 —— 这就是「AI 应用的 USB-C 接口」的含义。"))

outro(
    [
        "MCP = JSON-RPC 2.0 + stdio/HTTP + 一份约定好的方法名清单，没有魔法",
        "stdio 分帧规则：一条消息一行 JSON，\\n 结尾",
        "有 id 的是请求（要回复），没 id 的是通知（不回复）",
        "两种错误：error 字段（协议坏了，模型看不到）vs isError 结果（工具失败了，模型看得到并能自己纠正）",
    ],
    "01",
)
