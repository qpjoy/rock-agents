# 第 02 课 · 固定并行与 Send 动态扇出 ⚡

> 阶段：项目实战 ｜ 先修：[第 01 课](../01-storyboard/README.md) ｜ 命令：`npm run lesson -- comic 02`

## 「并行」在 LangGraph 里是两件事

| | 固定并行 | Send 扇出 |
|---|---|---|
| 几路 | 建图时就知道 | 运行时才知道 |
| 写法 | 一个节点连出多条边 | 条件边返回一组 `Send` |
| 本项目用在 | 角色设定 / 场景基调 | 每个分镜一路出图 |

用错了会很别扭：固定并行写不出「按数据量扇出」，Send 也没必要用在只有两路的地方。

```bash
npm run lesson -- comic 02
```

## 固定并行：边是连死的

```js
builder.addEdge("script", "cast");    // 角色设定
builder.addEdge("script", "scene");   // 场景基调
builder.addEdge("cast", "prep");      // 两条都到齐，prep 才会跑
builder.addEdge("scene", "prep");
```

本机实测（两个节点各 120 ms）：

| 拓扑 | 耗时 |
|---|---|
| 串行 `script→cast→scene` | 258 ms |
| 并行 `script→(cast,scene)→prep` | 139 ms |

**并行的收益上限 = 最慢的那一路。** 四路里有一路要 10 秒，总时间就是 10 秒，不是 10/4。这句话在真实流水线上很重要：把一个 30 秒的出图任务和三个 1 秒的任务并行，你省下的是 3 秒，不是 3/4 的时间。

## Send：有几个分镜就几路

```js
builder.addConditionalEdges("plan", (state) =>
  state.shots.map((shot) => new Send("render", { shot })),
  ["render"]);
```

本机实测，同一张图：

| 分镜数 | 耗时 | 收到结果 |
|---|---|---|
| 3 | 138 ms | 3 条 |
| 6 | 133 ms | 6 条 |

分镜数翻倍，耗时几乎不变。**这是 Send 唯一能做、固定并行做不到的事。**

## 头号坑：worker 看不见父图 State

课程里打印了 worker 实际收到的 state：

```text
render 收到的 state 是 {"shot":"S01"}
```

里面没有 `shots`、没有 `notes` —— **只有 `Send` 第二个参数给的东西**。需要什么就得显式塞进载荷。本项目真实的那一行：

```js
new Send("render", {
  shot,                           // 这一镜
  storyboard: state.storyboard,   // 出图提示词要拼角色锚点
  take,                           // 第几次重做
  knownAssets: state.assets,      // 判断指纹停滞要看历史
})
```

写 Send 时问自己一句：这个 worker 要干活，需要知道哪些事？漏一个，它要么报 `undefined`，要么默默用了错的默认值。

## 并行写同一个 key，必须有 reducer

没有 reducer 时 LangGraph 直接报错，不替你猜：

```text
Invalid update for channel "done" with values [["S01"],["S02"],["S03"]]:
LastValue can only receive one value per step.
```

**报错总比「数据悄悄少了一半」强。** 下一课专门讲 reducer。

## 读代码

[`lib/graph.js`](../../lib/graph.js) 里两种并行都有：父图用固定并行跑 `cast`/`scene`，出图子图用 Send 按分镜扇出。对照着看一遍，两种写法的差别一眼就清楚。

## 只改一件事

1. 把 `WORK_MS` 从 120 改成 500，看串行/并行的差距怎么放大。
2. 给 `cast` 节点加 `await sleep(1000)`，验证「并行的收益上限 = 最慢的那一路」。
3. 在 worker 里打印 `state.storyboard`，看它为什么是 `undefined`。

## 检查理解

1. 什么场景必须用 Send，固定并行无论如何都写不出来？
2. Send 的 worker 收到的 state 是什么？为什么是这样设计的？
3. 四路并行，其中一路要 10 秒、其余三路各 1 秒，总耗时大约多少？

下一课：[第 03 课 · reducer 与资产库](../03-reducer/README.md)
