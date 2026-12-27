# 第 04 课 · 子图：把一个分镜的生命周期装进盒子 📦

> 阶段：项目实战 ｜ 先修：[第 03 课](../03-reducer/README.md) ｜ 命令：`npm run lesson -- comic 04`

## 出图本身就是一张小图

画 → 判 → 要不要重画。把它做成子图有三个好处：父图变干净、这张小图能单独跑单独测、流里能按命名空间分开看。

```bash
npm run lesson -- comic 04
```

## 两种接法，选哪种只看一件事

父子的 State 是不是同一套 key。

```js
// 共享 key：直接塞，不用写胶水
builder.addNode("produce", renderGraph);

// 不共享：自己写转换函数
builder.addNode("produce", async (state) => {
  const out = await renderGraph.invoke({ shots: state.storyboard.shots });
  return { assets: out.frames };
});
```

本项目用第一种：子图和父图共用 `assets` / `reports` / `pending` / `log` 这几个通道，所以一行就接上了。

## 子图内部是一个环

```text
plan ──Send 扇出──▶ render ──▶ triage
  ▲                              │
  └────── pending 非空就再来一轮 ──┘
```

**图里有环，就必须有一个单调递减的量保证它停。** 这里是「剩余预算」，不是「质量」—— 质量不保证单调，重做第三次完全可能比第二次更差。跳出这个环靠的是 `triage` 里预算已经把 `rework` 变成了 `giveup`（第 05 课）。

## `subgraphs: true`：流里能看见是谁在说话

本机实测的流（节选）：

| 来自哪张图 | 节点 | 这一步写了什么 |
|---|---|---|
| produce | render | `assets[1] reports[1] log[1]：S02 take1 → rework（0 分）` |
| produce | render | `assets[1] reports[1] log[1]：S03 take1 → pass（4 分）` |
| produce | triage | `pending[1] log[1]：需要返工：S02` |
| produce | plan | `log[1]：出图这一轮要做 1 镜：S02` |
| produce | render | `assets[1] reports[1] log[1]：S02 take2 → pass（4 分）` |
| produce | triage | `pending[0] log[1]：这一轮全部通过` |
| （父图） | produce | `assets[4] reports[4] log[12]…` |
| （父图） | gate | `token{…} review=approve` |

命名空间 `produce:<uuid>` 就是子图的那次调用。**不开 `subgraphs: true` 的话，上面前六行你一条都看不到** —— 父图只会报告「produce 这个节点跑完了，给了你 4 份资产」。排错时这个开关比加日志有用得多。

## 什么时候该拆子图

| 情况 | 拆不拆 | 理由 |
|---|---|---|
| 一段逻辑自己就是「循环直到满意」 | 拆 | 环关在盒子里，父图只看到「进去、出来」 |
| 这段逻辑要能单独测 | 拆 | 子图 `compile()` 之后能独立 `invoke` |
| 父子共享大部分 State | 拆，直接当节点 | 不用写转换函数 |
| 只是想把三个节点归一组 | 别拆 | 子图有调用开销和命名空间噪音，不值 |
| 需要各自独立的 Checkpointer | 别拆 | 子图跟着父图的线程走，不是独立线程 |

最后一条容易踩：子图不是独立的「任务」，它和父图共享同一个 `thread_id`。想要独立的生命周期（比如子任务单独重试、单独归档），那得是另一张图 + 另一个线程，不是子图。

## 读代码

[`lib/graph.js`](../../lib/graph.js) 里 `renderGraph` 和父图 `builder` 是分开定义的，中间只有一行 `.addNode("produce", renderGraph)` 把它们连起来。把这一行注释掉，父图仍然能编译 —— 子图是真的独立。

## 只改一件事

1. 把 `subgraphs: true` 去掉，重跑，看流里少了什么。
2. 单独 `invoke` 一次 `renderGraph`（给它 `storyboard` 和空 `pending`），验证子图能独立跑。
3. 把 `triage` 的返工判断改成永远返工，看预算几轮之后把环停下来。

## 检查理解

1. 子图能直接当节点用的前提是什么？
2. 子图里的那个环，靠什么保证一定能跳出来？为什么不能靠「质量变好」？
3. 不开 `subgraphs: true` 时，父图的流里关于出图这一段会显示成什么？

下一课：[第 05 课 · 有界质量闭环](../05-quality/README.md)
