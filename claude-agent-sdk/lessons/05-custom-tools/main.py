# 第 05 课 · ★ 自定义工具：奶茶店点单机器人（Python 版）
import asyncio
import random
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from claude_agent_sdk import query, ClaudeAgentOptions, tool, create_sdk_mcp_server, ResultMessage
from lib.env import MODEL, has_key
from lib.trace import print_message
from lib.pretty import banner, step, user, note, tip, outro, green, red

# —— 你的业务数据（只有你有）——
PRICES = {"珍珠奶茶": 12, "芝士葡萄": 18, "四季春": 8, "杨枝甘露": 20}


def size_add(s):
    return 3 if "大" in str(s) else 0


# —— 工具 ①：查菜单（无参数）——
@tool("get_menu", "查询本店的饮品菜单与单价（大杯 +¥3）", {})
async def get_menu(args):
    menu = "，".join(f"{n} ¥{p}" for n, p in PRICES.items())
    return {"content": [{"type": "text", "text": f"菜单：{menu}。规格：大杯/中杯，大杯加 ¥3。"}]}


# —— 工具 ②：下单（真正干活的是这个函数）——
@tool("place_order", "下单：传入饮品列表(每项含 name/size/qty)，返回订单号与总价", {"items": list})
async def place_order(args):
    items = args["items"]
    total = 0
    lines = []
    for it in items:
        qty = it.get("qty", 1)
        price = (PRICES.get(it.get("name"), 0) + size_add(it.get("size", ""))) * qty
        total += price
        lines.append(f'{qty}× {it.get("size", "")}{it.get("name")} = ¥{price}')
    order_id = random.randint(1000, 9999)
    body = f"订单 #{order_id} 已下单：\n" + "\n".join(lines) + f"\n合计 ¥{total}"
    return {"content": [{"type": "text", "text": body}]}


async def main():
    banner("🧋", "第 05 课 · 自定义工具：奶茶店点单机器人")

    if not has_key():
        print(red("❌ 还没配置 ANTHROPIC_API_KEY，先跑 python run.py 00。"))
        return

    step(1, "把两个函数打包成「进程内 MCP 服务器」")
    shop = create_sdk_mcp_server("milktea", tools=[get_menu, place_order])
    note("工具：get_menu / place_order —— 都是上面你亲手写的函数。")

    step(2, "让 Agent 自己看菜单、算账、下单")
    prompt = "我要一杯大杯珍珠奶茶和一杯中杯芝士葡萄，先告诉我菜单价格，再帮我下单，最后报订单号和总价。"
    user(prompt)
    print("")

    async for message in query(
        prompt=prompt,
        options=ClaudeAgentOptions(
            mcp_servers={"milktea": shop},  # 注册
            allowed_tools=["mcp__milktea__get_menu", "mcp__milktea__place_order"],  # 放行
            setting_sources=[],
            max_turns=12,
            model=MODEL,
        ),
    ):
        print_message(message)
        if isinstance(message, ResultMessage):
            print("")
            print(green("🏁 " + str(message.result)))

    tip("注意轨迹里的 🔧 mcp__milktea__place_order —— 模型只是「决定调用」，真正算账的是你的 Python 函数。")
    outro(
        [
            "@tool 三要素：name / description / schema + 干活的函数",
            "create_sdk_mcp_server 把函数打包成进程内 MCP 服务器",
            "放行名 = mcp__<服务器key>__<工具名>，通配符 mcp__milktea__*",
        ],
        "06",
    )


asyncio.run(main())
