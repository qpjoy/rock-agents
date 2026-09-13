# 第 11 课 · 人机协作：发帖审批官 ✋

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 11`。先看输入和输出，再读原理与源码。
> **先理解**：像班级通知发布前交老师审核：先暂停，保留进度，收到批准或修改意见后继续。


> 阶段三 · LangGraph 编排 ｜ 预计 30 分钟 ｜ `npm run lesson 11`（**本课需要你在终端里打字互动！**）

## 你将学会

- `interrupt()`：让流程**暂停**，等人类拍板再继续
- `Command({ resume })`：带着人类的答复恢复执行
- 图的**环**：不满意 → 打回重写 → 再审批（循环边）

## 一、为什么 Agent 需要「暂停键」？

想象 Agent 能替你：发帖、下单、退款、删库（！）。有些操作**错了就收不回**。成熟的做法不是「不让 AI 干」，而是**危险动作前停下来，人类过目**。这就是 Human-in-the-loop（HITL），是 Agent 走向生产的必修课。

## 二、interrupt：图世界的 await 人类

```js
import { interrupt } from "@langchain/langgraph";

async function review(state) {
  // 执行到这里，整张图暂停，把问题抛给外界
  const answer = interrupt({
    question: "这条帖子可以发吗？",
    draft: state.draft,
  });
  // ↑ 恢复执行时，answer = 人类给的答复
  return { feedback: answer };
}
```

要点：

1. **必须配 checkpointer**（第 06 课的老朋友）—— 暂停时状态存进去，恢复时取出来。这意味着**可以暂停几小时、几天**，进程重启都没关系（用数据库版 checkpointer 时）。
2. 恢复时用 `Command`：

```js
// 第一次调用：跑到 interrupt 处停下
await graph.invoke({ topic: "…" }, config);
// 拿到暂停时抛出的问题（getState 查看）
// …给人类看，等人类回复…
// 第二次调用：带着人类的答复恢复
await graph.invoke(new Command({ resume: "同意发布" }), config);
```

前端同学的直觉类比：`interrupt` 像一个 `await confirm()`，只不过这个 confirm 弹窗可以弹在任何地方（网页、钉钉、审批系统），几天后再点确定都行。

## 三、本课的图：带环的审批流

```
START → write_draft(写帖子) → review(⏸ interrupt 等人类)
                                  │
                    ┌─────────────┴─────────────┐
                人类说「好」                 人类给了修改意见
                    ↓                           ↓
                 publish → END        write_draft（带着意见重写，再审）⟲
```

> 小坑：节点名不能和 State 的字段重名（状态里已有 `draft` 字段，所以节点叫 `write_draft`）。

注意那个**环**：LangGraph 的图可以有环 —— 这正是它比简单「链式」框架强大的根本原因（Agent 的工具循环本身就是环）。

## 四、跑起来

`main.js` 会让 AI 写一条「转发抽奖送火锅」的微博草稿，然后**真的在终端里问你**：

- 输入 `y` → 发布
- 输入修改意见（如「太啰嗦了，要有梗」）→ 打回重写 → 再次审批

## 五、练习题 📝

1. 连续打回 3 次，观察它每次都基于你的新意见重写。
2. 给 publish 节点加一个「敏感词检查」，含敏感词直接打回 —— 体会「机器审 + 人审」双保险。
3. 思考：如果审批人 2 天后才回复，这套机制为什么依然能工作？（提示：checkpointer 里存了什么？）

---

👉 下一课：`npm run lesson 12` —— 多智能体：组建你的「创业小分队」。
