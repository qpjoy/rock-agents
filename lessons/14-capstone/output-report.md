# 给前端工程师的 AI Agent 入门指南

# 给前端工程师的 AI Agent 入门指南

**Agent 是什么？**
传统前端是确定性渲染；Agent 是“循环+工具”的不确定系统。LLM 读消息历史，决定直接回答或调用工具；若调用，执行结果作为 tool 消息追加进历史，再问 LLM，直到最终回答 [4]。模型不能执行代码，“调用工具”只是输出 JSON 请求 [4]。

**知识迁移**
`await` 调接口 = LLM 调用；messages 数组 = Agent 状态与记忆；工具函数 = Agent 动作。ReAct（思考→行动→观察）就是带上下文的异步循环。

**最小实现**
核心：LLM API + 工具三要素 name/description/参数 schema [3]。循环伪代码：`while(true){ res=await llm(messages); if(!res.tool_calls) break; messages.push(await execute(res.tool_calls)); }`。工具描述像“简历”，工具少于 10 个 [3]；出错时把错误结果返回给模型重试 [3]。

**展示与体验**
SSE 有两种流式模式：messages 是 token 级打字机，updates 是步骤级进度 [2]。前端展示思考、调用、观察，而非只给答案。上线前加观测、评测集、token 限额、recursionLimit，防提示词注入 [2]。

**改造实战**
私有知识用 RAG：文档切块→转向量→检索相似片段→拼入提示词“开卷作答”，不知道要承认 [1]。Agentic RAG 把检索包装成工具 [1]。选型：自由任务 createAgent，确定性流程 LangGraph [2]。常见陷阱是缺评测集导致回归，先建集再迭代 [2]。

---
*由 Rock Agents 毕业设计「深度研究助理」生成*
