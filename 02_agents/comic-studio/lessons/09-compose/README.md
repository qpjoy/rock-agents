# 第 09 课 · 成片、自定义流与安全卫生 🎞

> 阶段：项目实战 ｜ 先修：[第 08 课](../08-async/README.md) ｜ 命令：`npm run lesson -- comic 09`

## 最后一公里

把片段拼成 MP4，把进度喂给界面，以及 —— 对所有「别人给你的字节」保持怀疑。模型会给你垃圾，ffmpeg 也会。

```bash
npm run lesson -- comic 09
```

## 自定义流：进度不该靠 console.log

```js
// 节点内（lib/graph.js）
config.writer?.({ type: "render", shotId: shot.id, take });

// 调用方（studio.js / 你的 Web 后端）
for await (const [ns, mode, chunk] of await graph.stream(input, {
  streamMode: ["custom", "updates"],   // 至少要有 custom
  subgraphs: true,                      // 否则看不见子图里的事件
})) { ... }
```

**库代码里不要 `console.log`。** 节点不知道自己跑在终端、Web 后端还是单元测试里 —— 它只负责说「发生了什么」，怎么显示是调用方的事。本机实测一次 3 镜的运行，共 26 条事件：

| 事件 | 条数 | 适合用来做什么 |
|---|---|---|
| `phase` | 1 | 大阶段切换：界面上换一页 |
| `round` | 2 | 开始新一轮出图：显示「第 N 轮返工」 |
| `render` / `judged` | 4 / 4 | 逐帧进度条 |
| `gate` | 1 | 弹出审核卡片 |
| `submitted` / `poll` | 3 / 3 | 异步任务进度 |
| `compose` | 1 | 最后一步，可以开始转圈 |

## 合成：静帧怎么变成有呼吸感的片子

| 做法 | ffmpeg 怎么写 | 为什么 |
|---|---|---|
| 先放大再缩放 | `scale=1920:1080` → `zoompan` | 直接 zoompan 会抖，因为逐帧取整 |
| 推/拉镜 | `zoompan=z='1+0.0012*on'` | `on` 是输出帧号，所以缩放随时间线性变化 |
| 拼接不重编码 | `-f concat -c copy` | 片段参数一致时是纯字节操作，秒级完成 |
| 字幕外挂 | 另写 `.srt` | 这台机器的 ffmpeg 没编 freetype，`drawtext` 用不了 |

最后一条是个真实的环境约束，不是偷懒。中文烧进画面需要 ffmpeg 编了 freetype 且系统有 CJK 字体；外挂 `.srt` 没有这个依赖，播放器挂上就能看。**能不依赖就不依赖** —— 这条流水线要在别人的机器上也能跑。

## 安全卫生：别人给的字节，一律先体检

本机实测七个用例：

| 输入 | 结果 | 被哪道闸拦下 |
|---|---|---|
| 正常的 PNG | 放行 | — |
| 声称是 MP4，其实是 PNG | 拦下 | magic bytes |
| 传输中被截断 | 拦下 | 缺少 IEND |
| 字节被改过一位 | 拦下 | IHDR 的 CRC 校验失败 |
| 改了宽高但忘了修 CRC | 拦下 | IHDR 的 CRC 校验失败 |
| **4 亿像素的解码炸弹（CRC 正确）** | 拦下 | 像素上限 |
| 空文件 | 拦下 | 文件是空的 |

倒数第二个用例值得看两眼：**magic bytes 正确、CRC 也正确、文件结构完全合法**，唯一的问题是它声称自己有 20000×20000 = 4 亿像素。只检查「是不是 PNG」的代码会把它原样交给解码器，然后内存就没了。

| 检查 | 挡住的是什么 | 代价 |
|---|---|---|
| magic bytes | 扩展名骗人 / 返回的是一段 HTML 错误页 | 读 8 个字节 |
| 解码校验（IHDR + CRC + IEND） | 半个文件、损坏的文件 | 读几十个字节 |
| 像素上限 | 解码炸弹 | 一次乘法 |
| 字节上限 | 塞爆磁盘 | 一次比较 |

四件事互相不能替代。**少一件就漏一类问题。**

## 原子写入：半个文件比没有文件更难查

```js
const tmp = `${file}.tmp-${process.pid}-${Date.now().toString(36)}`;
fs.writeSync(fd, buf);
fs.fsyncSync(fd);     // 让字节真的落到盘上，再去改目录项
fs.renameSync(tmp, file);  // 同一文件系统上的 rename 是原子的
```

读者要么看到旧文件，要么看到新文件，不会看到「写了一半」的。直接 `writeFileSync` 的问题是：进程在写一半时被杀掉，磁盘上会留下一个长度不对、却看起来存在的文件，下一次运行会把它当成好资产。

资产入库的四道关：

```text
1. screen(bytes)   体检不过 → 连磁盘都不碰，返回失败原因
2. 文件已存在？     → 拒绝覆盖（资产只增不改）
3. atomicWrite     临时文件 + fsync + rename
4. 记录 sha256/尺寸 进资产台账，供审核令牌和历史对照使用
```

## 外部进程的输出也是不可信输入

```text
刚写出去的成片，用 ffprobe 读回来核对：7.5 秒 / 960×540 / h264
sha256 53d48c9919a802104db907d4… 和台账 一致
```

**ffmpeg 退出码 0 不代表产物是对的。** 参数不兼容时它可能产出一个 0.04 秒的空壳，退出码照样是 0。写完一定要读回来核对。

## 读代码

- [`lib/assets.js`](../../lib/assets.js)：`screen()` / `inspectPNG()` / `atomicWrite()` / `digestOf()`，整套卫生就这一个文件。
- [`lib/png.js`](../../lib/png.js)：手写的 PNG 编码器。知道 IHDR、IDAT、IEND 怎么拼出来的，才知道校验该校什么。
- [`lib/video.js`](../../lib/video.js)：ffmpeg 封装，注意 `run()` 失败时把 stderr 的最后四行带出来 —— 这是排错唯一有用的东西。

## 只改一件事

1. 把 `MAX_PIXELS` 调到 100，看正常的图也被拦下。
2. 在 `atomicWrite` 里把 `rename` 换成直接写目标文件，中途 Ctrl-C，看残留文件。
3. 把 `zoompan` 的系数从 `0.0012` 改成 `0.01`，看推镜快到什么程度就开始糊。

## 检查理解

1. 为什么只检查 magic bytes 不够？举一个它放行、但实际有害的例子。
2. 原子写入的三步分别防住了什么？去掉 `fsync` 会怎样？
3. 为什么说「ffmpeg 退出码 0」不能证明产物是对的？

回到[系列说明](../../README.md)，或用 [`studio.js`](../../studio.js) 做你自己的片子。
