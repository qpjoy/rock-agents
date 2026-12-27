# Agent 观测实战 · 杭州明天要带伞吗？

先选杭州和明天。教学预报里今天降雨概率 10%，明天 85%。同一个问题，助手有时回答“建议带伞”，有时却说“可以不带伞”。把两条调用记录放在一起，找到它第一次读错日期的位置，再改一处验证。

**自己部署服务器**请打开[单机部署手册](SERVER.md)。已用压缩包部署的服务器可在新克隆的仓库运行一次 `bash deploy.sh migrate /旧版解压目录`，后续本地推送、服务器 `git pull --ff-only` 即可自动构建和验证。登录控制台和用 SDK 直连上报共用一个 IP 和端口。

## 三条使用路线

| 你想做什么 | 从哪里开始 |
|---|---|
| 在新服务器使用 IP 访问 | 上传 `langfuse-weather.tar.gz` 到新主机，解压后运行 `bash deploy.sh up 你的服务器IP`，按[部署手册](SERVER.md)访问 |
| 在 Mac 上看真实平台 | 运行下方 up，打开[天气助手](http://127.0.0.1:18080/weather/) 与 [Langfuse](http://127.0.0.1:18080)，登录信息在 `02_agents/observability/data/weather/login.txt` |
| 只在终端学原理 | 安装子项目 npm 依赖后运行第 3、4、5 课，无 Docker、无模型 Key，使用内存导出器 |

从仓库根目录启动本机服务或重新生成服务器包。

```bash
bash deploy.sh up 127.0.0.1
npm --prefix 02_agents/observability run bundle
```

新包位于 `02_agents/observability/data/langfuse-weather.tar.gz`。只包含部署需要的源码、配置模板、前端、锁文件、说明与测试。它与生成密钥后的私密电脑端上报包是两个文件。新项目与旧实验使用不同的端口、凭证和 Docker 卷。

## 五课路线

| 课 | 本次操作 | 你的验收证据 |
|---|---|---|
| [01 从回答到证据](lessons/01-map/README.md) | 试一次日期错位 | 两份预报与实际使用的日期 |
| [02 用 IP 部署](lessons/02-deploy/README.md) | 在新服务器拉起服务 | 控制台、练习页和单条 Trace |
| [03 数据上报](lessons/03-ingest/README.md) | 从服务器和电脑分别上报 | 两条独立链路的父子 ID |
| [04 Observation](lessons/04-observation/README.md) | 对比正常、慢、超时和错答 | 能解释的步骤、时延和用量 |
| [05 修复和回归](lessons/05-regression/README.md) | 同题比较两个版本 | 结果分数与仍然存在的性能问题 |

前四课按所给课件主题重新组织。第 4 课的九个诊断问题和第 5 课为本仓库设计。只实际接入 Langfuse。使用 [LangGraph JS](https://docs.langchain.com/oss/javascript/langgraph/overview) 编排、OpenTelemetry 串联上下文。读 [LangSmith](https://docs.langchain.com/langsmith/observability) 时可以比较自动记录的子运行，读 [Phoenix](https://arize.com/docs/phoenix) 时可以对照 OpenInference 的字段映射。换平台时先跑相同案例核对父子关系和评分。

## 本地源码练习

```bash
npm --prefix 02_agents/observability ci
npm run lesson -- observe 03
npm run lesson -- observe 04 --case wrong-day
npm run lesson -- observe 05
npm --prefix 02_agents/observability test
```

三课默认离线。如需对照本机平台，在 03、04、05 后统一加 `--local`。也可使用根目录的外部 HTTPS 项目配置并统一改为 `--external`。跨机器自签名 IP 场景首选 `bash deploy.sh client` 导出的专用上报包，无须手动复制数据库配置。

## 网页切换真实模型

仓库里的天气页复用根目录 `.env` 的 BASE_URL、MODEL_NAME、API_KEY，接口需兼容 Chat Completions。若子项目有自己的 `.env`，部署脚本优先用它。独立服务器使用解压目录下的 `.env`，见[配置手册](SERVER.md)。在仓库根目录或独立包解压目录运行 `bash deploy.sh info` 确认配置路径。修改后统一运行 `bash deploy.sh reload`，再刷新对应的天气页。

默认模拟，手动选择真实模型并提交才会请求模型服务，可能计费。设置 `WEATHER_LIVE_ENABLED=false` 可关闭真实调用。天气页上“联网预报”开关单独控制 Open-Meteo 查询。两种模型都会上报到本机部署的 Langfuse，生成步骤分别记录教学用量与模型返回的用量。

使用 Node 22，业务和埋点都用 JavaScript。命令行可用 `npm run lesson -- observe 03 --case normal --live --local`，读取仓库根目录参数调用真实模型并上报本机 Langfuse。
