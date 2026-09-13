# 第 24 课 · 评测与上线：给 Agent 写测试，再把它变成服务 🚦

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 24`。先看输入和输出，再读原理与源码。
> **先理解**：像用一套固定练习题验收，再开放服务窗口；能演示一次不代表长期可靠。


> 阶段七 · 生产化 ｜ 预计 40 分钟 ｜ `npm run lesson 24`

## 你将学会

- 为什么 Agent **必须**有评测集（而不是"跑一下看看"）
- 三种断言，从便宜到贵：**调用断言 → 内容断言 → LLM 裁判**
- **A/B 回归对比**：评测集真正的杀手锏
- 把 Agent 包成 **HTTP + SSE** 服务，前端三行代码接上
- 上线前还差的六件事

## 一、"跑一下看看"是怎么害人的

前 23 课你一直在做同一件事：改改提示词，跑一下，觉得"嗯，好像好点了"。

这套做法在 Agent 上特别危险，因为 **Agent 是概率系统**：

- 你改一句提示词治好了 A 场景，可能悄悄弄坏了 B、C 场景 —— 而你只看了 A。
- 同一套代码跑两次结果可能不一样，你看到的"变好了"也许只是这一次运气好。
- 上线后用户遇到的是 B、C 场景，你要等投诉才知道。

**唯一的解法是把"看看"换成"量一量"。** 提示词是代码，代码就该有测试。

## 二、评测集长什么样

[evalset.js](evalset.js) 里每条用例三部分：

```js
{
  name: "查得到的事实要答全",
  input: "RK-810 保修多久？",
  expectTool: "search_kb",              // ① 调用断言
  contains: ["1 年", "2 年"],            // ② 内容断言：整机 1 年、电池 2 年，少一个就是答漏了
  judge: "回答是否同时说清了「整机保修期」和「电池/电机保修期」两个数字？",  // ③ LLM 裁判
}
```

四条用例覆盖了客服 Agent 的四种典型失败：

| 用例 | 测的是 |
|---|---|
| 查得到的事实要答全 | 答漏（只说一半） |
| 查不到就得承认 | **幻觉**（编一个营业时间） |
| 对比题要抓住关键差异 | 抓错重点 |
| 闲聊不该查知识库 | 白烧钱（寒暄也去检索） |

## 三、三种断言，从便宜到贵

```
① 调用断言   调了哪个工具 / 该不该调        零成本，最该测
② 内容断言   输出必须/禁止包含某些字符串     零成本，抓幻觉最有效
③ LLM 裁判   语气、完整性这类说不清的        花钱，只用在真说不清的地方
```

**顺序千万别反。** 能用 `includes()` 测的就别请 LLM 裁判 —— 裁判本身也会看走眼，而且每跑一次评测都要花一次钱。

### ① 调用断言：最便宜也最有信息量

```js
const called = r.messages.flatMap((m) => m.tool_calls ?? []).map((t) => t.name);
const okTool = c.expectNoTool ? called.length === 0 : called.includes(c.expectTool);
```

不只测"调没调对"，更要测"**不该调的时候有没有忍住**"。寒暄也去检索一遍，用户不会投诉，但你的账单会。

### ② 内容断言：抓幻觉的主力

```js
notContains: ["18:00", "下午 6", "9:00", "24 小时"]   // 知识库里没营业时间，编出来就是幻觉
```

**幻觉最好的测法就是黑名单**：知识库里明确没有的东西，出现即失败。

### ⚠️ 断言写脆了，会伪造出一次"回归"

这是我写这一课时真踩到的坑。第一版断言是：

```js
answer.includes("1 年")
```

结果模型输出「整机保修**1年**」（没空格），断言判失败，成绩表上标了个红色的「↓ 回归了！」—— 但 Agent 根本没错，**是断言写脆了**。

```js
const norm = (t) => t.replace(/\s+/g, "");        // 先抹掉空白再比
const okContains = (c.contains ?? []).every((s) => norm(answer).includes(norm(s)));
```

**断言要「宽到不误报，紧到能抓错」。** 误报比漏报更糟糕：它会让你花一下午去修一个不存在的 bug，然后开始不信任自己的测试。

### ③ LLM 裁判：只用在说不清的地方

```js
const Verdict = z.object({ pass: z.boolean(), reason: z.string() });

await structured(Verdict, { temperature: 0 }).invoke(
  `你是严格的质检员。判断下面这个客服回答是否满足验收标准。只看标准，不要加戏。
   用户问题：${question}\n客服回答：${answer}\n验收标准：${rubric}`
);
```

两个细节：**`temperature: 0`**（裁判必须稳定），**"只看标准，不要加戏"**（不然它会自己发明验收标准）。

## 四、杀手锏：A/B 回归对比

单跑一遍只能告诉你"现在几分"。**评测集真正的价值在于它能回答"我这次改动是不是真的改进"。**

本课做了个实验。V1 是原版提示词，V2 只加了一句：

```
回答必须极其简短，不超过 15 个字。
```

听起来是纯粹的体验优化，对吧？跑一遍看看：

```
   逐条对比：
   查得到的事实要答全       ✓ → ✓   持平
   查不到就得承认           ✓ → ✗   ↓ 回归了！
   对比题要抓住关键差异     ✓ → ✓   持平
   闲聊不该查知识库         ✓ → ✓   持平

   V1: 4/4   V2: 3/4
```

「查不到就得承认」这条挂了 —— 而且挂在**调用断言**上：加了"极其简短"之后，模型为了省字数**干脆跳过了查知识库这一步**，直接凭感觉回答。

> **简短的压力会让模型走捷径**：少查一次工具、少说一个数字。这种副作用完全无法靠读提示词推理出来，只能测。

没有评测集，这个改动会顺顺利利上线，然后你在三周后收到一条"客服瞎说"的投诉。

> 你自己跑出来的结果可能和上面不完全一样 —— 这恰恰印证了那句话：**Agent 是概率系统**。所以正经做法是**同一套用例跑 3~5 遍取通过率**，而不是看单次全绿。

## 五、上线：SSE 三十行

评测分高的那版可以上线了。用第 13 课的流式，包成 HTTP + SSE：

```js
res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive" });
const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

for await (const [mode, chunk] of await agent.stream(
  { messages: [{ role: "user", content: q }] },
  { streamMode: ["updates", "messages"] },     // 两种流一起要
)) {
  if (mode === "updates") {
    for (const node of Object.keys(chunk)) send("step", { node });        // 步骤进度
  } else if (mode === "messages") {
    const [msg] = chunk;
    if (msg?.getType?.() === "ai" && msg.content) send("token", { text: String(msg.content) });   // 打字机
  }
}
send("done", {});
```

### ⚠️ 又一个我踩到的坑：messages 流里什么都有

第一版我没加 `msg.getType?.() === "ai"` 这个过滤，结果前端屏幕上打出来的是**知识库原文**：

```
[token 拼起来] [1] 【RK-810 Pro 与 RK-810 的区别】RK-810 Pro 在 RK-810 基础上增加了自动集尘基站…
```

因为 `messages` 流把**工具返回值**也当消息推出来了。只有 `ai` 类型的才是"给用户看的回答"。

加上过滤之后：

```
[step] 进入节点 model_request
[step] 进入节点 tools
[step] 进入节点 model_request
[done]
[token 拼起来] 根据产品资料，「岩石智能」扫地机器人的保修政策如下：- 整机保修 1 年 - 电池和电机保修 2 年…
```

### 前端接它只要三行

```js
const es = new EventSource("/chat?q=" + encodeURIComponent(q));
es.addEventListener("token", (e) => (output += JSON.parse(e.data).text));
es.addEventListener("done", () => es.close());
```

## 六、上线前还差什么

本课这个服务是**能跑的最小版本**。真上线还得补六件事：

| | 要做什么 | 用到前面哪一课 |
|---|---|---|
| **鉴权** | 别让 `/chat` 裸奔，至少一个 API key / session | — |
| **限流** | 按用户限 QPS，配合 `modelCallLimitMiddleware` 限单次成本 | 第 16 课 |
| **持久化** | `MemorySaver` → Postgres / Redis checkpointer，重启不丢会话 | 第 06 课 |
| **可观测** | 记录每次请求的 `usage_metadata`、耗时、走了哪些节点 | 第 15 课 |
| **中断处理** | 客户端断开时 abort 掉模型调用，别白烧钱 | — |
| **CI** | 把评测集接进流水线，提示词一改就自动跑 | 本课 |

**最后一条最容易被跳过，也最值钱。** 提示词是代码：进版本库、进 code review、进 CI。

## 七、练习题 📝

1. 往 `evalset.js` 里加 3 条你自己想到的失败场景（越刁钻越好），跑一遍看 V1 还是不是 4/4。
2. 把评测跑 5 遍统计通过率，而不是只跑一遍。你会发现有的用例是"时好时坏"的 —— 那才是真正需要修的。
3. 给 `runEval` 加上耗时和 token 统计（第 15 课的 `usage_metadata`），输出一张「通过率 × 平均成本 × 平均延迟」的表。**这张表才是上线决策的依据。**
4. 写个 `npm run eval` 脚本，通过率低于阈值就 `process.exit(1)`，然后接进 GitHub Actions。
5. 给 SSE 服务加上 `AbortController`：客户端断开连接时中止模型调用。用 `curl` 中途 Ctrl+C 验证。
6. 进阶：把第 22 课的 CRAG 图接到这个 SSE 服务上，让前端能看到"检索中 → 评分中 → 改写中 → 生成中"的实时进度条。**这就是一个像样的 AI 产品的样子。**

---

## 🎓 阶段七完结，也是 LangChain 篇的终点

从第 00 课的「Agent = LLM + 工具 + 循环」，到现在你手里有一个：**装了护栏、有长期记忆、检索会自我纠正、能接第三方工具、有测试集、能跑成 HTTP 服务**的 Agent。

接下来往哪走？

- 想深挖 **MCP 协议**本身（自己写 Server、调试、HTTP 部署、发布给别人用）→ [mcp/ 修炼手册](../../../../04_mcp/README.md)
- 想用 **Anthropic 官方的 Claude Agent SDK** 造 Agent → [claude-agent-sdk/ 修炼手册](../../../claude-agent-sdk/README.md)
- 想巩固 → 回头把每课的练习题做完，然后**把这套东西用到你自己的项目上**。第 19 课练习 5 说的那件事（拿你自己的 20 篇文档 + 10 个真实问题跑一张成绩表），是所有练习里最值钱的一个。
