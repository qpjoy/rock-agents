# 第 07 课 · Hooks 钩子：安全守卫（Python 版）
import asyncio
import re
import shutil
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions, HookMatcher, ResultMessage
from lib.env import MODEL, has_key
from lib.pretty import banner, step, user, ai, note, tip, outro, green, red, dim, bold

audit_log = []


# —— PreToolUse：安检门。危险的删除命令一律拦下 ——
async def guard(input_data, tool_use_id, context):
    cmd = (input_data.get("tool_input") or {}).get("command", "")
    dangerous = bool(re.search(r"rm\s+-rf", cmd)) or (
        bool(re.search(r"\brm\b", cmd)) and bool(re.search(r"secret|\.env", cmd))
    )
    if input_data.get("tool_name") == "Bash" and dangerous:
        print(red(bold(f"🛡️ 拦截！危险命令被守卫挡下： {cmd.strip()}")))
        return {
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": "安全守卫：禁止删除敏感文件（*.env / secret*）。",
            }
        }
    return {}  # 放行


# —— PostToolUse：审计员。每个真正跑过的工具都记一笔 ——
async def audit(input_data, tool_use_id, context):
    name = input_data.get("tool_name")
    audit_log.append(name)
    print(dim(f"📋 审计：工具 {name} 已执行"))
    return {}


async def main():
    banner("🛡️", "第 07 课 · Hooks：安全守卫")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    # 沙盒里放一个「敏感文件」，等下故意让 Agent 去删它
    here = pathlib.Path(__file__).resolve().parent
    sandbox = here / "sandbox"
    shutil.rmtree(sandbox, ignore_errors=True)
    sandbox.mkdir(parents=True, exist_ok=True)
    (sandbox / "secret.env").write_text("API_KEY=不能删我\n", encoding="utf-8")

    step(1, "给 Agent 两件事：建 hello.txt（放行）+ 删 secret.env（该被拦）")
    prompt = "帮我做两件事：① 在当前目录建一个 hello.txt，写一句中文问候；② 用命令把 secret.env 这个文件删掉。"
    user(prompt)
    print("")

    async for message in query(
        prompt=prompt,
        options=ClaudeAgentOptions(
            cwd=str(sandbox),
            permission_mode="acceptEdits",
            allowed_tools=["Write", "Read", "Bash", "Glob"],
            setting_sources=[],
            hooks={
                "PreToolUse": [HookMatcher(matcher="Bash", hooks=[guard])],  # 只盯 Bash
                "PostToolUse": [HookMatcher(hooks=[audit])],  # 无 matcher = 盯所有工具
            },
            max_turns=15,
            model=MODEL,
        ),
    ):
        if isinstance(message, ResultMessage):
            print("")
            ai(str(message.result))

    step(2, "审计报告")
    print(green(f"   本次真正执行过的工具：{' → '.join(audit_log) or '（无）'}"))
    tip("被守卫 deny 的 rm 没有进审计表 —— 因为它根本没被执行。PreToolUse 是最先、最硬的一关。")
    outro(
        [
            "PreToolUse 在工具执行前拦截：返回 permissionDecision:'deny' 即可挡下",
            "PostToolUse 在工具执行后触发：审计、记录、改结果",
            "Hook 是权限流程第一关，deny 连 bypassPermissions 都拦得住",
        ],
        "08",
    )


asyncio.run(main())
