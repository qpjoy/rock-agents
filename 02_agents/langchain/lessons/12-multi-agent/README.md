# 第 12 课 · 多智能体：创业小分队 👥

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- langchain 12`。先看输入和输出，再读原理与源码。
> **先理解**：像小组作业分工：协调者把任务交给不同成员，再汇总结果；分工增加沟通成本。


> 阶段三 · LangGraph 编排 ｜ 预计 30 分钟 ｜ `npm run lesson 12`

## 你将学会

- 为什么要多个 Agent 分工，而不是一个巨型 Agent 包打天下
- **Supervisor（主管）模式**：一个协调者 + 多个专家
- 实现技巧：**把子 Agent 包装成工具**（agent-as-tool）

## 一、为什么要拆成多个 Agent？

理由和「为什么公司要分部门」一模一样：

1. **提示词打架**：「你既是严谨的研究员又是奔放的文案又是挑剔的审稿人」—— 人设互相污染，哪个都做不好。
2. **工具过载**：一个 Agent 挂 30 个工具，选择准确率暴跌。每人 3-5 个工具刚刚好。
3. **可维护性**：市场部换人（改提示词）不影响研发部 —— 单独测试、单独优化。

## 二、Supervisor 模式（多智能体的第一课）

```
                    👑 supervisor（主管：拆解任务、指派、汇总）
                   ╱        │        ╲
            🔬 researcher  ✍️ writer   （每个都是独立的 createAgent，
             （研究员）     （文案）      有自己的人设和工具）
```

主管不亲自干活，它的职责：理解需求 → 拆解 → 指派给合适的专家 → 综合结果。这是最经典也最实用的多智能体架构。

## 三、实现：把子 Agent 包装成工具

优雅到犯规 —— 子 Agent 也有 `invoke`，那就把它包成一个 `tool`：

```js
const researcher = createAgent({ model, tools: [searchKnowledge], systemPrompt: "你是研究员…" });

const askResearcher = tool(
  async ({ task }) => {
    const res = await researcher.invoke({ messages: [{ role: "user", content: task }] });
    return res.messages.at(-1).content; // 子 Agent 的最终回答，作为工具结果返回
  },
  { name: "ask_researcher", description: "把调研类任务交给研究员…", schema: z.object({ task: z.string() }) },
);

const supervisor = createAgent({ model, tools: [askResearcher, askWriter], systemPrompt: "你是项目主管…" });
```

主管调用 `ask_researcher` 的过程，和调用计算器**一模一样** —— 你在第 04 课理解的工具循环，现在撑起了一个多智能体系统。**Agent 的世界里没有新魔法，只有旧积木的新搭法。**

> 另一条路线：**handoff（交接）模式** —— 各 Agent 平级，用 `Command` 互相移交控制权（像接力赛）。适合「流程感」强的场景。Supervisor 适合「中枢调度」场景，先掌握它就够用了。

## 四、代价与忠告

多智能体不是银弹：每多一层转述就多一次 token 消耗、多一点信息损耗（像传话游戏）。**能用一个 Agent 解决的，别拆成三个。** 拆分的信号：提示词开始互相矛盾、工具超过 10 个、不同环节需要不同模型（如便宜模型做分类、贵模型写终稿）。

## 五、练习题 📝

1. 给小分队加一个 🎨 designer（输出「设计建议」文字稿），让主管策划海报文案时调用它。
2. 把 researcher 的模型换成 `temperature: 0`、writer 换成 `1.2` —— 体会「不同岗位用不同配置」。
3. 观察输出里主管调用专家的顺序：先调研后写作，是谁决定的？（没有任何代码规定顺序！）

---

👉 下一课：`npm run lesson 13` —— 流式与用户体验：让 Agent 的思考过程实时可见。
