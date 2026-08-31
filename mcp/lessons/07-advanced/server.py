"""第 07 课的靶子 Server：结构化输出 / 进度通知 / 向用户提问"""
import asyncio

from mcp.server import MCPServer
from mcp.server.mcpserver import Context
from pydantic import BaseModel, Field

server = MCPServer(name="advanced", version="1.0.0")


# ① 结构化输出：Python 侧不用手写 outputSchema —— 返回类型标注成一个模型就行
class Weather(BaseModel):
    city: str
    temp: float = Field(description="摄氏度")
    desc: str
    advice: str


@server.tool(description="查询城市天气")
def get_weather(city: str) -> Weather:
    return Weather(city=city, temp=24, desc="晴", advice="适合出门")


# ② 进度通知：长任务别让客户端干等
@server.tool(description="跑一个耗时的构建任务")
async def build_project(ctx: Context) -> str:
    steps = ["安装依赖", "编译", "打包", "上传"]
    for i, name in enumerate(steps, start=1):
        await asyncio.sleep(0.15)
        # Python 侧不用判断 progressToken 在不在 —— 没有的话 SDK 静默跳过
        await ctx.report_progress(progress=i, total=len(steps), message=name)
    return "构建完成 ✅"


# ③ Elicitation：执行到一半，反过来问用户要信息
class Confirm(BaseModel):
    confirm: bool = Field(description="我确认删除")
    reason: str = Field(default="", description="删除原因（选填）")


@server.tool(description="删除整个工作区（危险）")
async def delete_workspace(name: str, ctx: Context) -> str:
    result = await ctx.elicit(
        message=f"真的要删除工作区「{name}」吗？此操作不可撤销。",
        schema=Confirm,
    )
    if result.action != "accept" or not result.data.confirm:
        why = "未确认" if result.action == "accept" else "拒绝了请求"
        return f"已取消删除（用户{why}）"
    return f"工作区「{name}」已删除。原因：{result.data.reason or '未填写'}"


if __name__ == "__main__":
    server.run(transport="stdio")
