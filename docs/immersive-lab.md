# 沉浸式实验台：从配置到 Agent 数据流

直接打开项目中的 `docs/index.html`，进入本实验台，不用安装 Node.js 或打开编辑器就能完成界面演练。建议顺序：认识文件 → 填配置 → 跟随消息 → 到终端实践。演练不计入章节通关；学完后回到对应章节完成测验。

## 1 · 认识项目与运行环境

HTML 是随身教材，Node.js 才负责运行项目里的 JavaScript。浏览器实验台会计算并展示教学数据，但不会启动 Node.js、安装 npm 包或自动写入仓库。真实 SDK 接入仍沿用各系列代码。

在上方文件卡片中查看 `.env`、`package.json`、运行器、配置读取器、模型工厂与课程之间的关系。先用日常语言理解，再按需展开源码。

## 2 · 不用编辑器生成配置文件

表单的三个字段只用于 **OpenAI 兼容聊天接口**。地址、凭证、模型名称必须来自你使用的同一个服务；是否支持工具调用，还取决于该服务和模型。示例地址是保留的教学域名，不能真实连接。

先用示例练习。需要运行真实模型时，替换成服务控制台提供的值，再点击“下载 .env（含所填凭证）”。预览隐藏密钥，下载文件包含所填写的完整值。表单不发送、不写入浏览器存储；离开实验台后需要重新填写。

下载只生成文件，不代表已经配置成功：把下载文件放在项目根目录，与 `package.json` 同级，确认文件名是 `.env`，不是 `.env.txt` 或 `.env (1)`。如果已有 `.env`，先保留旧文件并核对其中的其他配置；本表单只生成三项，不能直接覆盖已有的 Claude、嵌入或搜索配置。

Claude Agent SDK 使用独立的 `ANTHROPIC_*` 配置，不要把本表单的 Key 当成 Claude 凭证。RAG、搜索和数据库的可选配置见[完整模板](../.env.example)及[起步说明](../00_start/README.md)。可以在界面阅读、复制模板，不需要打开编辑器。

## 3 · 观察 Agent 里的消息怎样往返

改变早餐数量，逐步看用户消息、助手工具请求、工具结果和最终回答。切换缺配置、网络失败或非法参数，对照流程在哪里停止。每一步都显示当前消息列表，而非只画一个箭头。

实验台借鉴[手写工具循环](../01_foundations/04_agent_loop/main.js)的参数校验与乘法，以及 [LangChain 工具调用课](../02_agents/langchain/lessons/04-tool-calling/README.md)的往返过程，使用简化的协议中立消息结构。它不是任何 SDK 的逐字请求日志：例如 LangChain 内部消息对象和 HTTP 的序列化格式并不完全相同。

配置凭证属于认证信息，不属于聊天消息。模型获得的是请求里的消息、工具说明和必要上下文，不会仅因为配置了 Key 就自动读到项目文件。工具结果回传后，模型才有机会据此回答；有请求不等于已执行。

## 4 · 把界面理解迁移到终端

下面命令在项目根目录的 Windows Git Bash / Linux Bash 中执行。安装 nvm、切换 Node.js 版本的完整步骤见[起步章节](../00_start/README.md)。本页命令卡只解释命令，不执行它们。

```bash
node --version
node 00_start/hello.js
npm run lesson -- start
node 01_foundations/04_agent_loop/main.js
node 01_foundations/04_agent_loop/main.js --invalid
```

这组离线命令不需要模型凭证。`--invalid` 会以非零退出码结束，这是参数校验生效，不是安装失败。

需要真实调用时，放好 `.env`，然后执行：

```bash
npm install
npm run check
npm run lesson -- langchain 04
npm run site
```

`npm install` 会联网安装依赖；`npm run check` 和 LangChain 04 会真实请求服务，可能产生费用。`npm run site` 启动学习站后，打开终端显示的本地地址才能使用模型答疑；双击 HTML 保留离线阅读、演练、查教材与测验。

改变 `.env` 后重启已有本地服务；命令行 demo 则重新执行。文件存在或格式正确，只表示完成配置步骤，实际连通性由真实运行结果判断。

## 本页自检

能解释为什么 `.env` 与 `package.json` 放在根目录、哪个程序读取配置、Key 为什么不出现在消息里；能指出工具请求和工具结果的区别；能预测失败分支在哪里结束，再回到[起步](../00_start/README.md)和[工具循环](../01_foundations/04_agent_loop/README.md)完成章节测验。
