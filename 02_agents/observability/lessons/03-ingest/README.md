# 第 03 课 · 从电脑向服务器上报第一条 Trace

## 要解决的日常问题

服务器里的天气助手能上报，自己的 Node 项目能不能直接发？这两条路径需要分开验证。先按[部署手册](../../SERVER.md)完成一次启动并进入 Weather Lab 项目。

## 第一轮，服务器自己发送

在服务器解压目录执行。demo 发四次查询，inspect 只读这批记录。两次输出的 Session ID 应相同。

```bash
bash deploy.sh demo
bash deploy.sh inspect
```

终端会给出会话和 Trace 链接。三个完整请求各六步，超时请求只有四步，共 22 条 Observation。检查项目、training 环境和时间窗口。页面显示发送成功还不够，要能按原编号查出正确的父子关系。

## 选做，在网页比较两种生成方式

按[配置手册](../../SERVER.md)给天气助手接入模型。在正常场景里先用模拟模型，再用真实模型问同一道题。真实模型可能计费。两次分别等到“已从 Langfuse 查回”，打开 Trace，核对根步骤的 weather-correct 分数与 umbrella-advice 的模型名和用量。在 Langfuse 中可以用 simulated 和 live-model 标签筛选。没有模型密钥也能用模拟完成其余练习。

## 第二轮，从电脑直连 IP

在服务器执行 `bash deploy.sh client`。用可信通道将 `data/weather/weather-client.tar.gz` 复制到自己的电脑，解压后在该目录执行下列命令。电脑端装 Node.js 22 即可，首次自动 npm ci。

```bash
bash send.sh
```

打开服务器控制台，查找 weather-from-laptop。应有一个 AGENT 和一个 TOOL，子步骤的 parentObservationId 与根步骤的 id 相等。此时客户端经网关写入，能验证自己电脑到服务器的网络、证书、密钥和读取权限。仅有管理员账号无法代替项目 API Key。

[最小 JS 示例](../../send.js)只读 client.env 中的 LANGFUSE_BASE_URL、LANGFUSE_PUBLIC_KEY 和 LANGFUSE_SECRET_KEY。[启动命令](../../send.sh)用 NODE_EXTRA_CA_CERTS 信任随包带回的服务器证书。不要把 secretKey 写进网页。改成自己的项目时，保留 SDK 初始化、业务包裹和退出刷新三段，把天气工具替换为你的业务函数。

## 四个编号怎么分

| 编号 | 在本课代表什么 | 常见错误 |
|---|---|---|
| User ID | 演示用户 weather-learner，电脑端为 local-student | 用真实姓名或密钥当标识 |
| Session ID | demo 的四次练习共用一个会话，页面每次独立查询新建一个 | 把会话等同于模型记忆或授权 |
| Trace ID | 一次天气请求，跨服务仍可延续 | 每个步骤创建新 Trace |
| Observation ID | 本次请求中的一步 | 只有 Trace ID，无法辨认父子关系 |

## 先看埋点，再看回查

打开[采集代码](../../lib/telemetry.js)。注册 NodeTracerProvider 和 LangfuseSpanProcessor，调用 propagateAttributes 绑定用户、会话、环境、版本、标签。startActiveObservation 建立当前步骤，异步子步骤自动继承调用上下文。本实验显式命名步骤，并在实验进程内关闭 LangSmith 自动追踪，避免同一条记录重复采集。引入框架回调后应先检查它已经覆盖哪些动作。

短进程需要等待 provider.forceFlush，评分另等 client.flush，最后 shutdown。传输完成后仍有服务端异步处理。[回查程序](../../lib/verify.js)按 Session 拉取 Observations v2，跟随游标，按 Trace、步骤 ID、身份、类型、父节点和输出校验。等待有上限，失败会明确提示。参考[官方 SDK](https://langfuse.com/docs/observability/sdk/instrumentation)和[查询 API](https://langfuse.com/docs/api-and-data-platform/features/public-api)。

## 跨进程练习

运行 `bash deploy.sh bridge`。一个独立的[门户进程](../../lib/caller.js)创建 weather-portal，把 W3C traceparent 注入 HTTP 请求。[接收进程](../../lib/server.js)提取上游上下文后执行天气图。验证两个进程共享 traceId，并且 weather-agent 的父 ID 等于门户步骤 ID。链路编号不能用来认证用户，敏感信息也不应放入传播上下文。参考 [OpenTelemetry JS](https://opentelemetry.io/docs/languages/js/propagation/)。

## 只有仓库时怎么练

在仓库根目录安装子项目依赖并运行第 3 课。以下命令默认离线，不请求真实模型，也不发平台。已有本机实验栈时加 --local，外部可信 HTTPS 项目可按根目录 .env.example 设三项凭证后加 --external。两种参数互斥。

```bash
npm --prefix 02_agents/observability ci
npm run lesson -- observe 03
npm run lesson -- observe 04 --case wrong-day
```

## 动手改一处

只把电脑端 send.js 里的雨量概率从 85 改为 15，重新执行 send.sh，核对新旧 Trace ID、工具输出和带伞建议。另一个练习是 `npm run lesson -- observe 03 --local --env staging`，观察为什么 training 过滤器看不到这一批。环境标签便于筛选，项目权限仍需单独配置。

## 检查理解

终端打印一条 Trace ID，能证明所有步骤已上报吗？用控制台或 API 查回这条记录，核对工具节点与上游父 ID。确认后进入 [Observation 诊断](../04-observation/README.md)。
