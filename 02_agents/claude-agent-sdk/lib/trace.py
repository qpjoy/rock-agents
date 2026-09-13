# lib/trace.py —— 把一条 SDK 消息漂亮地打印出来（第 02 课教你亲手拆，之后几课直接复用）。
from claude_agent_sdk import (
    AssistantMessage,
    UserMessage,
    SystemMessage,
    TextBlock,
    ToolUseBlock,
    ToolResultBlock,
)

from .pretty import ai, tool_use, tool_result, dim


def block_text(content):
    """把工具结果的 content（可能是字符串或块列表）取成一段文本"""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for c in content:
            parts.append(c.get("text", "") if isinstance(c, dict) else getattr(c, "text", ""))
        return " ".join(parts)
    return str(content or "")


def print_message(message):
    """打印一条消息（system / assistant / user 三种；result 交给各课自己处理最终答案）"""
    if isinstance(message, SystemMessage):
        if getattr(message, "subtype", None) == "init":
            sid = str((message.data or {}).get("session_id", ""))[:8]
            print(dim(f"⚙️  会话已初始化（session {sid}…）"))
    elif isinstance(message, AssistantMessage):
        for block in message.content:
            if isinstance(block, TextBlock):
                t = block.text.strip()
                if t:
                    ai(t)
            elif isinstance(block, ToolUseBlock):
                tool_use(block.name, block.input)
            # ThinkingBlock 本教程略过
    elif isinstance(message, UserMessage):
        for block in getattr(message, "content", []) or []:
            if isinstance(block, ToolResultBlock):
                tool_result(block_text(block.content))
