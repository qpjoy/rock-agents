# 第 08 课 · 三端接入：让 Claude Code / Agent SDK / LangChain 都用上你的 Server 🔗
# 本课不只是贴配置 —— 它会**生成**配置，然后**按配置真的启动一次**，验证你写对了没。
import asyncio
import json
import pathlib
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from lib.pretty import banner, step, outro, dim, cyan, green, yellow, red, bold  # noqa: E402

banner("🔗", "第 08 课 · 三端接入")

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
# 复用第 03 课那个五脏俱全的 Server（工具 + 资源 + 提示词）
SERVER = ROOT / "lessons" / "03-prompts" / "server.py"


async def main():
    # ─────────────────────────────────────────
    step(1, "同一个 Server，三个客户端")
    print(dim("   你写的 Server 不认识任何具体的客户端。它只会说 MCP。"))
    print(dim("   所以「接入」这件事，本质上只是**换一种写配置的方式**："))
    print()
    print(dim("   ┌──────────────────┬──────────────────────┬────────────────────────────┐"))
    print(dim("   │ 客户端           │ 配置在哪             │ 工具在模型眼里叫什么       │"))
    print(dim("   ├──────────────────┼──────────────────────┼────────────────────────────┤"))
    print(dim("   │ Claude Code      │ .mcp.json / CLI      │ mcp__<server>__<tool>      │"))
    print(dim("   │ Claude Agent SDK │ ClaudeAgentOptions   │ mcp__<server>__<tool>      │"))
    print(dim("   │ LangChain        │ MultiServerMCPClient │ 原名（要自己防重名）       │"))
    print(dim("   └──────────────────┴──────────────────────┴────────────────────────────┘"))

    # ─────────────────────────────────────────
    step(2, "生成 .mcp.json（Claude Code / Cursor 等通用）")
    config = {
        "mcpServers": {
            "rock-notes": {
                # ⚠️ 用**绝对路径**，而且是**虚拟环境里的解释器**。
                # 写 "python" 的话，客户端用的很可能是系统 python，那里没装 mcp。
                "command": sys.executable,
                "args": [str(SERVER)],
                "env": {},
            }
        }
    }
    config_path = ROOT / ".mcp.json"
    config_path.write_text(json.dumps(config, indent=2, ensure_ascii=False) + "\n", "utf-8")
    print(green(f"   ✅ 已写入 {config_path}"))
    print()
    for line in json.dumps(config, indent=2, ensure_ascii=False).split("\n"):
        print(dim("      " + line))
    print()
    print(yellow("   ⚠️ Python 侧最常见的接入失败就是解释器写错了："))
    print(dim(f'      ❌ "command": "python"          → 系统 python，没装 mcp，ImportError'))
    print(dim(f'      ✅ "command": "{sys.executable}"'))
    print()
    print(dim("   也可以用 CLI 加："))
    print(cyan(f"      claude mcp add rock-notes -- {sys.executable} {SERVER}"))
    print(dim("   三种作用域：--scope local（只自己）/ project（.mcp.json，团队共享）/ user（所有项目）"))

    # ─────────────────────────────────────────
    step(3, "按这份配置真的启动一次 —— 验证你写对了没")
    print(dim("   「配置写完了但连不上」是最常见的情况。与其去客户端里试，不如在这儿先验一遍："))
    print()
    entry = config["mcpServers"]["rock-notes"]
    try:
        params = StdioServerParameters(command=entry["command"], args=entry["args"])
        async with stdio_client(params) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = (await session.list_tools()).tools
                prompts = (await session.list_prompts()).prompts
                resources = (await session.list_resources()).resources
                print(green("   ✅ 配置有效！按它启动成功。"))
                print(green(f"      工具 {len(tools)} 个：{', '.join(t.name for t in tools)}"))
                print(green(f"      资源 {len(resources)} 个，提示词 {len(prompts)} 个"))
                print()
                print(dim("   在 Claude Code 里，这些会变成："))
                for t in tools:
                    print(dim(f"      工具     mcp__rock-notes__{t.name}"))
                for p in prompts:
                    print(dim(f"      斜杠命令 /mcp__rock-notes__{p.name}"))
                for r in resources:
                    print(dim(f"      @ 提及   {r.uri}"))
    except Exception as e:
        print(red(f"   ❌ 配置有问题：{str(e)[:100]}"))
        print(dim("      回第 05 课看排查清单。"))

    # ─────────────────────────────────────────
    step(4, "Claude Agent SDK（用代码造 Agent）")
    print(dim("   本仓库另一条轨道 claude-agent-sdk/ 讲的就是它。Python 版写法："))
    print()
    snippet = f'''from claude_agent_sdk import query, ClaudeAgentOptions

async for msg in query(
    prompt="帮我把「明天下午三点开会」记进笔记",
    options=ClaudeAgentOptions(
        mcp_servers={{
            "rock-notes": {{"command": "{sys.executable}", "args": ["{SERVER}"]}},
        }},
        # ⚠️ 必须显式放行，否则模型看得见工具但调不动
        allowed_tools=["mcp__rock-notes__*"],
    ),
):
    ...'''
    for line in snippet.split("\n"):
        print(cyan("      " + line))
    print()
    print(yellow("   ⚠️ allowed_tools 那行最容易漏。SDK 默认不放行 MCP 工具 ——"))
    print(yellow("      症状是「模型说它没有这个工具」，而不是报错。"))
    print(dim("   另注意命名：Agent SDK 的 Python 侧是 snake_case（mcp_servers / allowed_tools），"))
    print(dim("   JS 侧是驼峰（mcpServers / allowedTools）。"))

    # ─────────────────────────────────────────
    step(5, "LangChain（接进 createAgent）")
    print(dim("   本仓库 LangChain 轨道的第 23 课有完整可跑的版本（JS）。写法："))
    print()
    for line in '''const client = new MultiServerMCPClient({
  mcpServers: {
    "rock-notes": { transport: "stdio", command: "node", args: ["/abs/path/server.js"] },
  },
});
const tools = await client.getTools();          // 变成 LangChain 工具
const agent = createAgent({ model, tools });    // 和自己写的工具完全平等'''.split("\n"):
        print(cyan("      " + line))
    print()
    print(dim("   注意：LangChain 这边工具**保留原名**，不自动加 mcp__ 前缀。"))
    print(dim("   接多个 Server 时同名工具会撞车 —— 第 04 课那个坑，这里要你自己防。"))
    print()
    print(green("   👉 完整可跑版本：lessons/23-mcp/（LangChain 轨道）"))

    # ─────────────────────────────────────────
    step(6, "三端通用的四条注意事项")
    for k, v in [
        ("绝对路径 + 绝对解释器", "客户端的工作目录、PATH 都可能和你的终端不一样。Python 尤其要写 .venv/bin/python。"),
        ("密钥走 env", "别把 API key 写进 Server 代码。配置里用 env 传，Server 里读 os.environ。"),
        ("工具名带领域", "别叫 search / get / list。三个 Server 都有 search 时，模型会选错。"),
        ("先验后接", "永远先用 Inspector 或本课第 3 步验一遍，再去客户端里配。"),
    ]:
        print(yellow(f"   ▸ {bold(k)}"))
        print(dim(f"      {v}"))

    outro(
        [
            "Server 不认识客户端，「接入」只是换一种写配置的方式",
            "Python 侧头号坑：command 要写虚拟环境里的解释器绝对路径",
            'Agent SDK 别忘了 allowed_tools=["mcp__<server>__*"]，漏了会「静默没有工具」',
            "LangChain 保留工具原名，多 Server 重名要自己防",
            "配置写完先在本地验一遍，别拿客户端当调试器",
        ],
        "09",
    )


asyncio.run(main())
