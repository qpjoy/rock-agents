# 漫剧工坊：用 LangGraph 做一条 AI 生产流水线（10 课）

> 阶段：项目实战 ｜ 先修：[LangChain 09–12](../langchain/README.md)（StateGraph 基础、条件路由、人工审核）｜ 命令：`npm run lesson -- comic`

## 这个系列解决什么问题

前面的系列教你**写出一个 Agent**。这个系列教你**交付一条生产流水线**。

区别在于，当一个任务要跑十分钟、花真金白银、产出会被人看到的东西时，下面这些问题会同时压过来：

- 模型把分镜格式写错了，错误会在三个节点之后才炸 —— 谁来拦？
- 出图失败了要重做，重做几次算够？重做出来和上一版一模一样怎么办？
- 人点了「通过」，可他看的到底是哪一版？他看完之后有人偷偷重跑了吗？
- 视频模型要跑三分钟，终端关了怎么办？机器重启了怎么办？
- 模型和外部进程都可能给你一段垃圾字节，直接落盘吗？

这条流水线把一句话变成一条能播放的 MP4，顺路把上面每个问题都回答一遍。

```bash
npm run lesson -- comic           # 列出全部课程
npm run lesson -- comic 00        # 先把片子跑出来
node 02_agents/comic-studio/studio.js "打烊前最后一位客人，点了一碗不在菜单上的面。"
```

## 零配置也能跑完

| 情况 | 行为 |
|---|---|
| 配好了根目录 `.env` | 分镜和语义评审用真实模型（任何 OpenAI 兼容服务） |
| 配了 `ARK_API_KEY` | 出图走火山方舟 seedream、出片走 seedance |
| 什么都没配，或 `COMIC_MOCK=1` | 全部走内置模拟后端，课程照样跑完，照样出 MP4 |

模拟后端假的是**创意**，真的是**形状**：分镜严格满足 schema，出图是 [`lib/png.js`](lib/png.js) 手写编码器产出的真 PNG 字节（ffprobe 能解码），出片是 ffmpeg 真的在做运镜和拼接。所以「magic bytes 校验」「像素上限」「解码校验」这些课讲的都是真东西，不是演的。

## 课程地图

| # | 课程 | LangGraph 能力 | 工程主题 |
|---|---|---|---|
| [00](lessons/00-pipeline/README.md) | 先把片子跑出来 | 全流程总览 | 端到端真产物 |
| [01](lessons/01-storyboard/README.md) | 剧本 → 分镜 | StateSchema + zod | 数据契约、三级降级 |
| [02](lessons/02-parallel/README.md) | 两种并行 | 固定并行 / Send 扇出 | 并行的收益上限 |
| [03](lessons/03-reducer/README.md) | reducer 与资产库 | 自定义 reducer | 只增不改、帧级寻址 |
| [04](lessons/04-subgraph/README.md) | 子图 | 子图、命名空间 | 把环关进盒子 |
| [05](lessons/05-quality/README.md) | 有界质量闭环 | 图里的环 | 硬规则 / 语义 / 预算 / 指纹停滞 |
| [06](lessons/06-review/README.md) | interrupt 与审核令牌 | interrupt、Checkpointer | 字节级版本一致性 |
| [07](lessons/07-command/README.md) | Command 驱动路由 | Command、ends | 帧级增量返工 |
| [08](lessons/08-async/README.md) | 异步任务全链路 | Thread、落盘 Checkpointer | 提交-轮询-暂停-续查-落盘 |
| [09](lessons/09-compose/README.md) | 成片与安全卫生 | 自定义流 | 原子写入 / magic bytes / 像素上限 |

## 共用代码

| 文件 | 作用 |
|---|---|
| [`lib/contracts.js`](lib/contracts.js) | 所有跨节点数据的 zod 契约 |
| [`lib/state.js`](lib/state.js) | `StateSchema` 与三个自定义 reducer |
| [`lib/graph.js`](lib/graph.js) | 整条流水线（父图 + 出图子图），工厂函数形式 |
| [`lib/quality.js`](lib/quality.js) | 硬规则、预算守卫、裁决、返工提示词 |
| [`lib/assets.js`](lib/assets.js) | 资产库：体检、原子写入、sha256、审核指纹 |
| [`lib/png.js`](lib/png.js) | 纯 JS 的 PNG 编码器 + 一块小画板 |
| [`lib/mockstudio.js`](lib/mockstudio.js) | 模拟编剧、模拟出图、异步任务板 |
| [`lib/ark.js`](lib/ark.js) | 火山方舟适配器（seedream / seedance） |
| [`lib/video.js`](lib/video.js) | ffmpeg 封装：运镜、拼接、字幕、回读核对 |
| [`lib/filesaver.js`](lib/filesaver.js) | 落盘版 Checkpointer，让线程活过进程 |
| [`studio.js`](studio.js) | 结业成果：一条命令出片 |

## 结业成果

```bash
# 一条命令，从一句话到 MP4（默认会停在人工审核点）
node 02_agents/comic-studio/studio.js "末班地铁上，有人把一把伞落在了座位上。" --shots 4

# 看质量闭环返工
node 02_agents/comic-studio/studio.js "……" --defect S02

# 无人值守
node 02_agents/comic-studio/studio.js "……" --yes

# 停在审核点之后，换一个进程继续
node 02_agents/comic-studio/studio.js --approve rework --shots-redo S02
node 02_agents/comic-studio/studio.js --approve approve
```

## 诚实边界

- 课程里的数字都来自真实运行，默认是模拟后端（可复现）。换成你的模型，数字会变 —— 这正常。
- **火山方舟那条路径没有被实际验证过**：本仓库没有 `ARK_API_KEY`，[`lib/ark.js`](lib/ark.js) 的接口形状按公开文档写，端点和模型 id 都能用环境变量覆盖。
- 模拟出图画的是几何合成的画面，不是真实绘画能力。它能验证流水线、校验和编排，**不能**验证画面质量。
- [`lib/filesaver.js`](lib/filesaver.js) 是教学级 Checkpointer：够小、看得懂，但不处理并发和清理。生产上换官方的 SqliteSaver / PostgresSaver。
- 本机 ffmpeg 没有编 freetype，所以中文字幕走外挂 `.srt` 而不是烧进画面。

[返回 Agent 系列](../README.md)
