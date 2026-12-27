# 第 08 课 · 异步任务全链路：提交 → 轮询 → 暂停 → 续查 → 落盘 ⏳

> 阶段：项目实战 ｜ 先修：[第 07 课](../07-command/README.md) ｜ 命令：`npm run lesson -- comic 08`

## 出视频是分钟级的异步任务

```text
POST /contents/generations/tasks      → { id: "cgt-xxx" }          只拿到一个任务号
GET  /contents/generations/tasks/{id} → { status: "running" }      自己轮询
                                      → { status: "succeeded", content: { video_url } }
```

一次出片几十秒到几分钟。你不能把进程挂在那儿等 —— **流水线必须能活过进程**。

这一课会真的起三个子进程，中间还会真的把一个进程杀掉。

```bash
npm run lesson -- comic 08
```

## 三样东西都要落盘

| 环节 | 谁来存 | 存在哪 |
|---|---|---|
| 任务号和它的状态 | `JobBoard` | `data/jobs.json` |
| 整张图的 State | Checkpointer | `data/thread.jsonl` |
| 已经产出的资产 | `AssetStore` | `data/assets/` + `manifest.json` |

少了任何一样，续跑时都会「从头再来一遍」—— 而重跑一次出片是要花钱的。

## 本机实测：三个进程，一条流水线

| 进程 | 干了什么 | 退出时的状态 |
|---|---|---|
| A | 分镜 + 出图 + 停在审核 | `interrupt` 挂起 |
| B | 放行 + 提交 3 个出片任务 | **被强制杀掉**（任务还在跑） |
| C | 续查 + 落盘 + 合成 | 成片 1 份 |

进程 B 被杀之后，磁盘上是这样的：

```text
任务号              分镜   提交时状态
job_S01_mxe7gdo7    S01    running
job_S02_mxe7gdo7    S02    running
job_S03_mxe7gdo7    S03    running
```

**进程没了，但任务还在服务商那边跑。** 这就是为什么任务号必须落盘：它是你唯一能找回这次生成结果的凭据。四秒之后再查，三个都是 `succeeded`。

进程 C 是一个全新的 node 进程，它回放 29 条检查点、认出流水线停在哪，然后接着跑完。最终 8 份资产全部来自三个互不相识的进程 —— 它们之间只通过磁盘上的三个文件通信。

## 落盘的三个工程要点

| 要点 | 为什么 | 本项目的做法 |
|---|---|---|
| 续跑要幂等 | 同一个任务不能落盘两次 | `await_clips` 先看资产里有没有这一镜的 clip |
| 任务号比结果先落盘 | 先提交后崩溃 = 钱花了但找不回来 | `clips` 节点返回 `jobs`，Checkpointer 立刻存下 |
| Checkpointer 要能跨进程 | `MemorySaver` 一退出就没了 | `lib/filesaver.js`：写入追加成 JSONL，启动回放 |

第二条最容易写反。很自然的写法是「提交 → 等结果 → 把结果写进 State」，但这中间如果崩了，任务号就永远丢了。正确顺序是**提交完立刻把任务号交给 State**，让 Checkpointer 存下来，然后才去等。

## 落盘版 Checkpointer

```js
export class FileSaver extends MemorySaver {
  static async open(file) { /* 回放 JSONL */ }
  async put(...)       { await super.put(...);       await this.#append("put", ...); }
  async putWrites(...) { await super.putWrites(...); await this.#append("writes", ...); }
}
```

思路是「写前先记账、启动先回放」，不自己实现 `BaseCheckpointSaver`（那要处理 pending writes、版本号、serde 一大堆）。两个实现细节值得注意：

- 用 saver 自带的 `serde` 而不是 `JSON.stringify` —— `Send` / `Command` 这类对象 JSON 化之后就不是原来的类了。
- `serde` 是异步的，所以构造器里没法回放，用 `FileSaver.open()` 这个异步工厂。

**这是教学实现**：够小、看得懂，但不处理并发和清理。生产上换官方的 `SqliteSaver` / `PostgresSaver`。

## 读代码

- [`lib/filesaver.js`](../../lib/filesaver.js)：50 行的落盘 Checkpointer。
- [`lib/mockstudio.js`](../../lib/mockstudio.js) 的 `JobBoard`：任务状态完全由「现在距提交过了多久」算出来，所以跨进程也一致。
- [`lib/graph.js`](../../lib/graph.js) 的 `await_clips`：第一行就是幂等检查。

## 只改一件事

1. 把 `COMIC_JOB_MS` 调到 20000，看进程 B 被杀时任务还在 `queued`。
2. 删掉 `await_clips` 开头的幂等检查，跑两遍进程 C，看资产怎么变成两份。
3. 把 `FileSaver` 换回 `MemorySaver`，看进程 C 报什么错。

## 检查理解

1. 为什么「提交任务 → 存任务号」必须在「等待结果」之前？
2. 续跑时 `await_clips` 怎么知道哪些镜头已经做完了？
3. `FileSaver` 为什么要用 saver 的 `serde` 而不是 `JSON.stringify`？

下一课：[第 09 课 · 成片与安全卫生](../09-compose/README.md)
