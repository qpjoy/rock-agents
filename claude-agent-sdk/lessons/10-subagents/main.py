# 第 10 课 · 子代理 Subagents：代码审查小队（Python 版）
import asyncio
import shutil
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions, AgentDefinition, ResultMessage
from lib.env import MODEL, has_key
from lib.trace import print_message
from lib.pretty import banner, step, user, note, tip, outro, green, red

TARGET = """function login(user, pass) {
  var q = "SELECT * FROM users WHERE name='" + user + "'";  // 拼接 SQL
  if (pass == "admin123") return true;                       // 硬编码密码 + ==
  eval("audit('" + user + "')");                             // eval
  return false;
}
"""


async def main():
    banner("👥", "第 10 课 · 子代理：代码审查小队")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    # 准备一段「有故事」的代码给小队审
    here = pathlib.Path(__file__).resolve().parent
    sandbox = here / "sandbox"
    shutil.rmtree(sandbox, ignore_errors=True)
    sandbox.mkdir(parents=True, exist_ok=True)
    (sandbox / "target.js").write_text(TARGET, encoding="utf-8")

    step(1, "给主管配两名专家（子代理）")
    note("security-reviewer（查安全）+ style-reviewer（查风格），各有独立上下文与工具。")

    step(2, "让主管派活、汇总")
    prompt = "请分别用 security-reviewer 和 style-reviewer 两个子代理审查 target.js，然后把两份意见汇总成一段简短的中文报告给我。"
    user(prompt)
    print("")

    async for message in query(
        prompt=prompt,
        options=ClaudeAgentOptions(
            cwd=str(sandbox),
            allowed_tools=["Read", "Glob", "Grep", "Agent"],  # 注意 "Agent"：主管靠它派活
            disallowed_tools=["Write", "Edit", "Bash"],
            setting_sources=[],
            agents={
                "security-reviewer": AgentDefinition(
                    description="从安全角度审查代码：注入、eval、硬编码密钥等",
                    prompt="你是安全审查专家。只从安全角度找问题，简短列出并给修复建议。用中文。",
                    tools=["Read", "Grep"],
                ),
                "style-reviewer": AgentDefinition(
                    description="从代码风格与可读性角度审查：命名、==/===、var/let 等",
                    prompt="你是代码风格审查专家。只从风格/可读性角度找问题，简短列出。用中文。",
                    tools=["Read", "Grep"],
                ),
            },
            max_turns=25,
            model=MODEL,
        ),
    ):
        print_message(message)
        if isinstance(message, ResultMessage):
            print("")
            print(green("🏁 汇总报告：\n" + str(message.result)))

    tip("轨迹里的 🔧 Agent(...) 就是主管在派活；子代理各自读代码、回报，主管最后汇总。分工让上下文更干净。")
    outro(
        [
            "agents 定义专家：description(何时派) + prompt(人格) + tools(能力)",
            "子代理通过内置 Agent 工具调用 → allowed_tools 要含 'Agent'",
            "每个子代理上下文独立，干完汇报，主管只看结论",
        ],
        "11",
    )


asyncio.run(main())
