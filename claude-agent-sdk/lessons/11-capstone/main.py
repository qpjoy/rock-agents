# 第 11 课 · 毕业设计：交互式仓库助手（Python 版）
# 大合体：内置工具 + 自定义工具 + hook + 多轮会话(ClaudeSDKClient)
import asyncio
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import (
    ClaudeSDKClient,
    ClaudeAgentOptions,
    tool,
    create_sdk_mcp_server,
    HookMatcher,
    ResultMessage,
)
from lib.env import MODEL, has_key
from lib.trace import print_message
from lib.pretty import banner, step, user, note, tip, outro, green, red, dim

# —— 第 05 课：自定义工具「记待办」——
todos = []


@tool("note_todo", "把用户交代的一条待办事项记下来", {"text": str})
async def note_todo(args):
    todos.append(args["text"])
    return {"content": [{"type": "text", "text": f"已记录待办 #{len(todos)}：{args['text']}"}]}


memo = create_sdk_mcp_server("memo", tools=[note_todo])

# —— 第 07 课：审计 hook ——
tool_calls = {"n": 0}


async def audit(input_data, tool_use_id, context):
    tool_calls["n"] += 1
    return {}


async def main():
    banner("🎓", "第 11 课 · 毕业设计：交互式仓库助手")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    # 让助手看「上一级」的教程目录（只读）
    repo_dir = pathlib.Path(__file__).resolve().parents[2]

    options = ClaudeAgentOptions(
        cwd=str(repo_dir),
        system_prompt="你是一个友好、简洁的「仓库助手」，帮用户了解这个项目、记录待办。回答用中文，简短。",
        mcp_servers={"memo": memo},  # 第 05 课
        allowed_tools=["Read", "Glob", "Grep", "mcp__memo__note_todo"],  # 第 01/04/05 课
        disallowed_tools=["Write", "Edit", "Bash"],  # 只读不改的安全边界
        hooks={"PostToolUse": [HookMatcher(hooks=[audit])]},  # 第 07 课
        setting_sources=[],
        max_turns=12,
        model=MODEL,
    )

    turns = [
        "先看一眼这个目录的结构，用一句话告诉我这个项目大概是干嘛的。",
        "帮我把「给 README 加上徽章」记成一条待办。",
        "我刚让你记了哪些待办？直接复述给我。",
    ]

    # —— Python 用 ClaudeSDKClient：一个持续客户端，天然记住多轮上下文（第 09 课）——
    async with ClaudeSDKClient(options=options) as client:
        for i, turn in enumerate(turns, 1):
            step(i, f"第 {i} 轮对话")
            user(turn)
            print("")
            await client.query(turn)
            async for m in client.receive_response():
                print_message(m)
                if isinstance(m, ResultMessage):
                    print(green("🏁 " + str(m.result)))

    print("")
    print(dim(f"📋 审计：本次三轮共发生 {tool_calls['n']} 次工具调用。当前待办：{'；'.join(todos) or '（空）'}"))
    tip("看清了吗——内置工具、你的工具、hook、跨轮记忆，全在这一个程序里协同工作。这就是一个完整的 Agent。")
    outro(
        [
            "一个真正的 Agent = 内置工具 + 自定义工具 + hook + 会话 的合体",
            "Python 多轮用 ClaudeSDKClient，天然有状态",
            "你已经把前 11 课的知识点全用上了 —— 毕业快乐！🎓",
        ],
        "",
    )


asyncio.run(main())
