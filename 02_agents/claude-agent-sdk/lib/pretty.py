# lib/pretty.py —— 终端美化小工具（零依赖，纯 ANSI 转义码）。
# 与 lib/pretty.js 一一对应，方便你对照 JS / Python 两个版本。
import json

ESC = "\x1b["


def _wrap(code):
    return lambda s: f"{ESC}{code}m{s}{ESC}0m"


bold = _wrap("1")
dim = _wrap("2")
red = _wrap("31")
green = _wrap("32")
yellow = _wrap("33")
blue = _wrap("34")
magenta = _wrap("35")
cyan = _wrap("36")


def banner(emoji, title):
    """课程大标题横幅"""
    line = "═" * max(10, len(title) * 2 + 8)
    print()
    print(cyan(f"╔{line}╗"))
    print(cyan("║ ") + bold(f"{emoji}  {title}"))
    print(cyan(f"╚{line}╝"))
    print()


def step(n, title):
    """小节标题：step(1, "第一次 query()")"""
    print()
    print(bold(yellow(f"—— 第 {n} 步：{title} " + "—" * 6)))
    print()


def user(text):
    """你（用户）说的话"""
    print(green("🙋 你:     ") + text)


def ai(text):
    """Claude 的回答"""
    print(magenta("🤖 Claude: ") + text)


def tool_use(name, tool_input):
    """Claude 决定调用某个工具"""
    args = dim(" " + json.dumps(tool_input, ensure_ascii=False)) if tool_input else ""
    print(blue(f"🔧 调用工具 {bold(name)}") + args)


def tool_result(text):
    """工具返回的结果（自动截断，避免刷屏）"""
    s = " ".join(str(text or "").split())
    print(blue("   ↳ 结果: ") + dim(s[:300] + " …" if len(s) > 300 else s))


def tip(text):
    """知识点 / 小提示"""
    print(dim(f"💡 {text}"))


def note(text):
    """普通灰色说明"""
    print(dim(text))


def outro(lines=None, nxt=""):
    """课程结尾：总结 + 引导去下一课"""
    lines = lines or []
    print()
    print(bold(green("✅ 本课打卡完成！你刚刚亲眼见证了：")))
    for line in lines:
        print(green(f"   • {line}"))
    if nxt:
        print()
        print(dim(f"👉 下一课：python run.py {nxt}   （JS: npm run lesson {nxt}）"))
    print()
