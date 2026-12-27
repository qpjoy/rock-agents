# 企业采购助手 · 五次迭代

同事问“新团队要 8 台显示器，预算 5000 元，能配齐吗？”先想想，付款前还缺哪些信息。五课共用一份虚构仓库和三条制度，每课都能单独运行。建议用同一需求走完整条路线，再用另一种商品复测。

## 运行路线

使用 [00 起步](../../00_start/README.md) 里的 Node.js 20+，在 rock-agents 根目录执行。课程运行只需要 Node.js 内置模块与仓库里的教学代码。默认使用离线规则模拟器，工具和文件操作在本机执行。

| 从这里读 | 命令 | 读完能解释什么 |
|---|---|---|
| [00 库存助手](lessons/00-stock/README.md) | `npm run lesson -- enterprise 00` | 模型如何决定查什么，程序在哪里执行 |
| [01 预算专家](lessons/01-budget/README.md) | `npm run lesson -- enterprise 01` | 第二个工具如何利用第一个工具的结果 |
| [02 制度专家](lessons/02-policy/README.md) | `npm run lesson -- enterprise 02` | 怎么查资料、带引用回答、接受追问 |
| [03 采购审批助手](lessons/03-approval/README.md) | `npm run lesson -- enterprise 03` | 如何跨进程暂停，等待人做决定 |
| [04 采购协作组](lessons/04-team/README.md) | `npm run lesson -- enterprise 04` | 如何让专家独立工作，再核对共同结论 |

```
用户问题 → 模型请求工具 → 本地校验和执行 → 结果回到模型 → 回答
                              ↓
                   核验报价、引用或审批决定
```

第一次运行加 `--trace` 看工具返回值。第二次只改一个数字，看下一步的选择是否改变。离线模拟器按规则生成工具请求，不能据此评估真实模型对自由表达的理解能力。

```bash
npm run lesson -- enterprise
npm run lesson -- enterprise 01 "需要 8 台显示器，预算 4000 元" --trace
npm run lesson -- enterprise 02 --follow "那 2000 元呢？"
npm run lesson -- enterprise 04 "需要 16 个键盘，预算 1800 元"
```

## 接入 DeepSeek

五课都支持 `--live`。沿用根目录 `.env` 中的官方 `BASE_URL`、`API_KEY`、`MODEL_NAME` 即可。项目其他课如果使用不同厂商，可仅为本系列设置以下两个变量，专用 Key 优先。保留你的原配置，勿把真实 Key 写进源码或提交到 Git。

```dotenv
DEEPSEEK_API_KEY=在本地填入你的Key
DEEPSEEK_MODEL=deepseek-flash
```

```bash
npm run lesson -- enterprise 01 --live --trace
```

只有显式加 `--live` 才会把问题、工具定义和必要的工具返回发给 DeepSeek，产生 API 用量。请用虚构数据练习。每个角色最多 5 轮、6 次工具调用。第 04 课有 3 个角色，通常比前几课用量大。审批决定在本机执行，不调用模型。认证失败时会报错，程序不会悄悄切回模拟模式。

[模型适配器](lib/model.js) 只连接官方地址，使用非流式 Chat Completions 和非思考模式。模型名可以按账号实际可用项调整。参阅 [DeepSeek 接口说明](https://api-docs.deepseek.com/zh-cn/) 和 [工具调用](https://api-docs.deepseek.com/zh-cn/guides/tool_calls/)。

## 一次只读一层源码

1. 先看每课的 `main.js`，找出角色能请求的工具。再打开 [商品表和核算](lib/catalog.js) 与 [采购制度](lib/policies.js)，观察更改业务数据怎样影响答案。
2. 在 [执行循环](lib/agent.js) 里找出调用模型、执行工具、写回消息和停止的位置。对照 [离线模拟器](lib/simulate.js) 理解相同协议如何接两种模型。
3. 读 [命令行入口](lib/cli.js)，确认本地审批与模型请求走不同分支。`.tmp/enterprise-lab/` 只存本机的草稿与回执，删除练习数据会丢失对应记录。
4. 运行 `node --test scripts/enterprise.test.js scripts/enterprise-api.test.js`。测试注入虚构返回，断言工具顺序、超预算、伪造引用、重复审批和协作异常，无需 Key。

## 对照开源实现

这五课用 JavaScript 展开核心步骤。对照阅读时只跟一个问题，不必先部署 Python 项目。

| 练习 | 在参考仓库里搜索 | 观察重点 |
|---|---|---|
| 00–01 | AgentScope 的 [Agent.reply](https://github.com/agentscope-ai/agentscope/blob/64e1ac65338a71e6f115461d03938d3eca522dbf/src/agentscope/agent/_agent.py#L329) 与 [Toolkit.call_tool](https://github.com/agentscope-ai/agentscope/blob/64e1ac65338a71e6f115461d03938d3eca522dbf/src/agentscope/tool/_toolkit.py#L225) | 模型推理与工具执行如何分工 |
| 02–03 | DeerFlow 的 [记忆中间件](https://github.com/bytedance/deer-flow/blob/0a985246fed8c4e21f1d1b8fddf6124183b42b89/backend/packages/harness/deerflow/agents/middlewares/memory_middleware.py) 和 [子任务检查点](https://github.com/bytedance/deer-flow/blob/0a985246fed8c4e21f1d1b8fddf6124183b42b89/backend/packages/harness/deerflow/subagents/checkpoints.py) | 会话历史和可恢复任务各需要存什么 |
| 04 | DeerFlow 的 [SubagentExecutor](https://github.com/bytedance/deer-flow/blob/0a985246fed8c4e21f1d1b8fddf6124183b42b89/backend/packages/harness/deerflow/subagents/executor.py#L975) | 子任务如何隔离上下文、传递结果和结束 |

业务边界也刻意保持简单。每次只处理一种商品，使用整数元和阿拉伯数字；库存为静态样本。没有接入企业身份、供应商、付款或真实订单系统。
