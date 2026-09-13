// 毕业设计的知识库：一套关于 Agent 工程实践的内部笔记
// （相当于你公司积累的技术 wiki —— 模型的训练数据里没有这些原文）
export const NOTES = [
  {
    title: "Agent 的本质",
    content: `Agent 的本质是一个循环：LLM 阅读消息历史，决定是直接回答还是调用工具；
若调用工具，程序执行后把结果作为 tool 消息追加回历史，再次询问 LLM，直到它给出最终回答。
模型本身不能执行任何代码，所谓"调用工具"只是模型输出了一段结构化的调用请求 JSON。
经典模式称为 ReAct（Reason 思考 + Act 行动 + Observe 观察）。`,
  },
  {
    title: "工具设计的最佳实践",
    content: `工具由 name、description、参数 schema 三要素构成，description 相当于工具的简历，
直接决定模型能否在正确时机选中它。工具数量建议控制在 10 个以内，过多会显著降低选择准确率。
工具执行出错时，应把错误信息作为结果返回给模型，让模型自行调整重试，而非直接抛异常中断。`,
  },
  {
    title: "RAG 检索增强生成",
    content: `RAG 是让模型回答私有知识的主流方案，成本远低于微调。流程：文档切分为语义完整的小块，
用嵌入模型转为向量存入向量库；提问时将问题同样转为向量，以余弦相似度检索最相关的片段，
拼入提示词让模型"开卷作答"。提示词中必须声明"资料中没有的内容要承认不知道"以抑制幻觉。
进阶形态 Agentic RAG 把检索包装成工具，由 Agent 自主决定是否检索、检索什么、检索几次，并标注引用来源。`,
  },
  {
    title: "记忆与状态",
    content: `LLM API 是无状态的，多轮对话的原理是每次把完整历史重新发送。
LangGraph 用 checkpointer 自动保存与恢复状态，thread_id 用于区分会话，实现多用户隔离。
生产环境将内存版 MemorySaver 替换为数据库版（如 Postgres checkpointer）即可持久化，业务代码无需改动。
长对话需要裁剪或摘要历史以控制成本。`,
  },
  {
    title: "LangGraph 编排与人机协作",
    content: `复杂 Agent 系统应使用图来编排：State 承载数据（reducer 定义合并策略），Node 是干活的函数，
Edge 决定走向，条件边实现分支路由，图允许有环。需要人工审批的危险操作（发布、退款、删除）
使用 interrupt() 暂停流程，人类通过 Command({resume}) 恢复，状态由 checkpointer 落盘，可暂停任意时长。
多智能体常用 Supervisor 模式：主管拆解任务并调度专家，实现上可将子 Agent 包装成工具。`,
  },
  {
    title: "生产化要点",
    content: `流式输出是产品体验的关键：updates 模式提供步骤级进度，messages 模式提供 token 级打字机效果，
后端经 SSE 推送给前端。上线前需要：可观测性（LangSmith 等追踪每次调用）、评测集（防止改提示词引发回归）、
成本护栏（token 限额、递归深度限制 recursionLimit）、以及针对提示词注入的安全审查。
选型建议：单 Agent 自由任务用 createAgent，确定性业务流程用 LangGraph 显式建图。`,
  },
];
