# 第 07 课 · Command：审核结果直接决定下一步 🎚

> 阶段：项目实战 ｜ 先修：[第 06 课](../06-review/README.md) ｜ 命令：`npm run lesson -- comic 07`

## 条件边回答「去哪」，Command 回答「去哪 + 顺便改什么」

| 做法 | 能跳转 | 能改 State | 适合 |
|---|---|---|---|
| `addConditionalEdges` | 能 | 不能 | 纯路由：看一眼 State 决定走哪条 |
| `return new Command({ goto, update })` | 能 | 能 | 决定走哪条的同时，还要记下为什么 |
| `new Command({ resume })` | — | — | 调用方用的：把值送回挂起的 `interrupt` |

审核这种场景两件事必须一起做：既要跳转，又要把「谁要返工、依据哪张票」写进 State。拆成两步就会出现「跳转了但没记」的中间态。

```bash
npm run lesson -- comic 07
```

## 本项目 gate 节点的三个出口

```js
approve → new Command({ goto: "clips",   update: { token, review: "approve" } })
rework  → new Command({ goto: "produce", update: { token, pending: [要返工的分镜] } })
reject  → new Command({ goto: "stale",   update: { token, review: "reject" } })
```

**节点里用 Command 跳转，`addNode` 必须声明 `{ ends: [...] }`**，否则图里根本没有这些边。这是最常见的报错来源。

## 帧级增量返工

审核说「老板的脸太暗了，S02 重做」。本机实测，4 个分镜：

| 分镜 | 审核前 | 返工后 | 重画了吗 |
|---|---|---|---|
| S01 | take1 | take1 | 没有（资产原样复用） |
| S02 | take1 | **take2** | 重画了 |
| S03 | take1 | take1 | 没有 |
| S04 | take1 | take1 | 没有 |

**一共只多出图 1 张，而不是把 4 镜全部重跑。**

这是第 03 课「资产只增不改 + 帧级寻址」换来的：返工的粒度 = 你给资产编址的粒度。如果资产是「整部片子的一个版本」，那一句「S02 不行」就只能整片重来。

## gate → produce → gate 是个环

返工之后，图自己又回到了审核点，指纹也变了（因为 S02 换了一版）：

```text
新的待审指纹：f130434e0a13228f  → 和上一次不同
```

**这个环的出口在人身上，不在代码里。** 和第 05 课那个靠预算跳出的环不一样：这里只要人一直点「返工」，它就会一直转。所以真实系统里还要给它加一个「同一张票最多返工几次」的上限 —— 人也会陷入死循环。

## 三个容易踩的点

| 坑 | 现象 | 怎么办 |
|---|---|---|
| 忘了写 `ends` | 报错说节点不可达 / 跳转无效 | `addNode` 第三个参数声明所有可能的 `goto` |
| `update` 里改了没有 reducer 的 key | 并行场景下被覆盖 | `update` 的 key 同样走 reducer |
| 把 resume 的值当成「下一步指令」 | — | resume 只是 `interrupt()` 的返回值，路由仍由节点代码决定 |

第三条值得多说一句：`new Command({ resume: { decision: "rework" } })` 并不会让图「跳到返工节点」。它只是让挂起的 `interrupt()` 返回这个对象，接下来怎么走，仍然是 `gate` 节点里那几行 `if` 决定的。**权限在你的代码里，不在调用方传的数据里** —— 这和工具调用的参数要校验是同一个道理。

## 读代码

[`lib/graph.js`](../../lib/graph.js) 的 `gate` 节点，连同它的 `{ ends: [...] }`。再看 `triage` 节点怎么把 `pending` 整体重写（第 03 课那个「整体替换」的 reducer 在这里起作用）。

## 只改一件事

1. 删掉 `gate` 的 `{ ends: [...] }`，看报什么错。
2. 把 `reply.shots` 改成 `["S01","S03"]`，看两镜同时返工、其余两镜原样复用。
3. 在 `gate` 里加一个「同一张票最多返工 2 次」的计数，给那个环加上限。

## 检查理解

1. 什么时候该用 Command 而不是条件边？
2. 只多出图 1 张是靠什么做到的？如果资产按「整片一个版本」存，会变成什么样？
3. `Command({ resume: { decision: "rework" } })` 是不是直接指定了下一个节点？为什么？

下一课：[第 08 课 · 异步任务全链路](../08-async/README.md)
