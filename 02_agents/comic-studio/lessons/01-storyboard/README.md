# 第 01 课 · 剧本 → 分镜：让模型填一张表 📝

> 阶段：项目实战 ｜ 先修：[第 00 课](../00-pipeline/README.md) ｜ 命令：`npm run lesson -- comic 01`

## 整条流水线上，模型只创作一次

一句话 → 分镜脚本。这一步之后全是工程：出图按脚本出，评审按脚本评，字幕按脚本的时长排。**所以这一步的输出质量，决定了后面九步的上限。**

保证它的手段不是祈祷，是**数据契约**。

```bash
npm run lesson -- comic 01
```

## 契约不是文档，是会执行的检查

```js
export const Shot = z.object({
  id: z.string().regex(/^S\d{2}$/, "分镜 id 形如 S01"),
  size: z.enum(["远景", "中景", "近景", "特写"]),
  motion: z.enum(["push", "pull", "hold"]).default("hold"),
  seconds: z.number().min(1).max(6),
  line: z.string().max(40).default(""),
  characters: z.array(z.string().regex(/^C\d{2}$/)).max(3).default([]),
  prompt: z.string().min(4).max(200),
});
```

每个约束都对应下游一个具体的环节：`motion` 会变成 ffmpeg 的 `zoompan` 表达式，`seconds` 会变成字幕时间轴，`characters` 会被用来查角色的外观锚点。写得松一点，炸的地方就远一点。

本机实测，模型最常见的四种写法都被挡在了这一层：

| 模型写的 | 契约的反应 |
|---|---|
| `id: "Shot1"` | `id: 分镜 id 形如 S01` |
| `size: "大特写"` | `size: Invalid option: expected one of "远景"｜"中景"｜"近景"｜"特写"` |
| `seconds: 45` | `seconds: Too big: expected number to be <=6` |
| 60 个字的台词 | `line: Too big: expected string to have <=40 characters` |

没有这一层的话，「大特写」会一路流到出图提示词里，到第 05 课评分低了你才发现，而且根本查不出是哪一步错的。

## 格式错误要分三类处理

| 类型 | 例子 | 做法 |
|---|---|---|
| 确定性可修 | id 编号乱、index 不连续、引用了不存在的角色 | 直接修，别打扰人 |
| 影响语义 | 景别自己发明、台词超长 | 打回重新生成 |
| 修不了 | 整个 shots 数组缺失 | 报错，让人来看 |

课程里演示的自动修：模型给的 `id=S3,S4,S5,S6`、`index` 全是 99、还引用了不存在的 `C99`，修完变成 `S01..S04`、index 连续、`C99` 被剔除，契约校验通过。

把这三类混成一种处理，要么过度严格（一点小毛病就重跑，烧钱），要么过度宽容（把语义错误也「修」了，产出一堆没人要的东西）。

## 角色锚点：跨镜一致性的全部秘密

```json
{ "id": "C01", "name": "老板", "look": "围裙、花白短发、袖子挽到小臂", "palette": ["#f0a04b", "#8c3b12", "#ffe6c7"] }
```

`look` 和 `palette` 每一镜出图都原样拼进提示词。不这么做，角色第二镜就换了张脸 —— 这是图像生成流水线最常见的翻车点，而解决它靠的是**数据结构**，不是更好的提示词。

## 「结构化输出」在不同服务商上不是一回事

| 做法 | 原理 | 兼容性 |
|---|---|---|
| `json_schema` | 服务端按 schema 约束解码 | OpenAI 可以；DeepSeek 思考模型不行 |
| `functionCalling` | 伪装成一次工具调用，参数就是结果 | 多数服务可以；强制 `tool_choice` 有的不支持 |
| 提示词 + 抠 JSON | 把 schema 写进提示词，从回复里抠出来 | 任何会说话的模型都行 |

仓库根目录 [`lib/llm.js`](../../../../lib/llm.js) 的 `structured()` 就是这三级降级，课程会打印本次实际用上的是哪一级。**三级都要有**，否则换个模型课程就跑不起来了。

## 读代码

- [`lib/contracts.js`](../../lib/contracts.js)：所有契约集中在一处。契约散落在各个节点里，等于没有契约。
- [`lib/model.js`](../../lib/model.js) 的 `repairIndexes()`：第一类错误的自动修复。

## 只改一件事

1. 把 `Shot.size` 的 enum 去掉一项，重跑，看错误信息怎么变。
2. 配好 `.env` 用真实模型跑一次，对比它写的分镜和模拟编剧的差别。
3. 把角色的 `palette` 从 3 个颜色改成 2 个，看契约在哪一层拦住。

## 检查理解

1. 为什么契约要集中定义，而不是在每个节点里各写各的校验？
2. 模型把 `index` 全写成 99，该自动修还是该打回？判断依据是什么？
3. 角色的 `look` 字段如果不往每一镜的提示词里拼，会出什么问题？

下一课：[第 02 课 · 两种并行](../02-parallel/README.md)
