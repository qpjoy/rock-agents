# lib/env.py —— 统一加载 .env、读取模型/凭证配置（各课 import 它即可，无论从哪个目录运行都能找到 .env）。
import os
import pathlib

from dotenv import load_dotenv

_root = pathlib.Path(__file__).resolve().parent.parent
# override=True —— 让 .env 覆盖已存在的同名环境变量。
# 很多同学本机已经 export 过 ANTHROPIC_*（用官方 Claude Code），不覆盖的话 .env 会被静默忽略。
load_dotenv(_root / ".env", override=True)

# 可选的模型（.env 里的 ANTHROPIC_MODEL）。为 None 时传给 SDK 就是「用默认模型」。
MODEL = os.environ.get("ANTHROPIC_MODEL") or None

# 自定义端点（三方 Anthropic 兼容端点）。为 None 即官方 Anthropic。仅用于体检时显示。
BASE_URL = os.environ.get("ANTHROPIC_BASE_URL") or None


def has_key() -> bool:
    """凭证是否已配置。

    官方用 ANTHROPIC_API_KEY；三方 Anthropic 兼容端点通常用 ANTHROPIC_AUTH_TOKEN（Bearer）。
    两者有其一（且不是占位符）即可 —— SDK 会自动从环境变量里读走。
    """
    k = os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN") or ""
    return len(k) > 0 and "xxxx" not in k and "你的三方Key" not in k
