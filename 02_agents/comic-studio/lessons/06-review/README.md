# 第 06 课 · interrupt 与审核令牌 🛂

> 阶段：项目实战 ｜ 先修：[第 05 课](../05-quality/README.md) ｜ 命令：`npm run lesson -- comic 06`

## 人工审核的难点不是「停下来」

是**人批准的到底是什么**。

「S02 这一镜通过了」是一句含糊的话：通过的是哪一版？他看完之后有人重跑过吗？所以本项目让人签的是**一组确切字节的指纹**，不是一个抽象的「镜头」。

```bash
npm run lesson -- comic 06
```

## interrupt 的本质是「存 State 然后退出」

```js
const reply = interrupt({ question, digest, items });
```

调用它，整张图挂起，State 进 Checkpointer，`invoke` 返回的对象里带一个 `__interrupt__`。**没有 Checkpointer 就没有 interrupt** —— 挂起就是把状态存下来，存哪儿都没有的话，也就无处可挂。

## 审核令牌：把「这一组字节」变成一个数

```js
// lib/assets.js
export function digestOf(items) {
  const sorted = [...items].sort((a, b) => a.key.localeCompare(b.key));
  return { digest: sha256(sorted.map(i => `${i.key}:${i.sha256}`).join("\n")), items: sorted };
}
```

`key` 是 `S02#2` 这样的「哪一镜、第几版」，所以：

- 换了一版 → 那一项的 sha256 变 → 整组指纹变
- 多了一镜 → 条目数变 → 整组指纹变
- 什么都没动 → 指纹一定一样

## 令牌作废：本机实测的那个事故

模拟一个很常见的情况：审核人还在看，另一条链路把 S02 重跑了一版。

| 时刻 | S02 用的是哪一版 | 整组指纹 |
|---|---|---|
| 审核人看到时 | take1 | `9ee3e15942498e4a` |
| 他点「通过」时 | take2 | `ed12c447f009c418` |

审核人拿着旧指纹来放行，结果：

```text
review=stale，stop=stale
审核令牌作废：签的是 9ee3e1594249，现在是 ed12c447f009
```

**没有这道校验，这条片子会带着一版「没人看过的 S02」直接出片，而且事后完全查不出来。**

## 一个必须知道的语义：resume 之后，整个节点从头重跑

```js
const digest = 重新算一遍指纹;         // ← resume 后这一行会再执行一次
const reply  = interrupt({ digest });  // ← 第一次在这里挂起；resume 时它返回人给的值
if (reply.digest !== digest) 作废;     // ← 比较的是「人签的」和「此刻的」
```

正因为节点整段重跑，指纹才是**此刻重新算出来的**，而不是挂起时的缓存 —— 作废检测能成立，全靠这个语义。

反过来说：**`interrupt` 之前不要做有副作用的事**（写库、扣款、发消息），它们会在每次 resume 时重新发生一遍。这是 LangGraph 人工审核最容易踩的坑。

## 正常路径：令牌连同成片一起归档

```text
review=approve，成片 …/FILM-take01.mp4
留痕的令牌：scope=frames decision=approve 指纹=9ee3e15942498e4a 时间=2026-12-08T04:32:24.949Z
```

「这条片子是谁、在什么时候、对哪一组字节点的头」—— 这是出事时唯一能自证的东西。只记「某某批准了」而不记指纹，等于没记。

## 读代码

[`lib/graph.js`](../../lib/graph.js) 的 `gate` 节点。注意它返回的是 `Command`（下一课的主题），而且 `addNode` 的第三个参数声明了 `{ ends: ["produce", "clips", "stale"] }`。

课程里用 `graph.updateState()` 模拟「另一个进程偷偷改了资产」—— 这个 API 本身也值得知道：它能往挂起的线程里写 State，常用于人工修正。

## 只改一件事

1. 把 `reply.digest !== digest` 这行判断注释掉，重跑第 3 步，看那一版「没人看过的 S02」怎么混进成片。
2. 在 `interrupt()` 之前加一行 `console.log("发邮件通知审核人")`，resume 一次，数一数它打印了几遍。
3. 把 `digestOf` 里的排序去掉，看资产顺序变化时指纹怎么变得不稳定。

## 检查理解

1. 为什么 `interrupt` 必须配 Checkpointer？
2. 审核令牌为什么要签 sha256，而不是记「S02 已通过」？
3. resume 之后节点整段重跑，这个语义带来了什么好处、又带来了什么限制？

下一课：[第 07 课 · Command 驱动路由](../07-command/README.md)
