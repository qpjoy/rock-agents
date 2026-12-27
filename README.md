# Rock Agents · 用 Node.js 学习 AI

从生活中的问题出发，学习模型、Agent、搜索、RAG、MCP 和多步流程。每个技术系列保持独立，先用简单语言理解问题，再运行案例，最后按需深入源码。

## 选一条适合自己的阅读路线

**想给 Agent 接入 Langfuse**，从[观测实战五课](02_agents/observability/README.md)开始。用“杭州明天要带伞吗”练习上报、回查、定位日期错位和验证修复。[按 IP 部署到服务器](02_agents/observability/SERVER.md)后可直接在浏览器操作。只想在终端练习时，运行 `npm --prefix 02_agents/observability ci` 安装独立依赖，默认离线模拟，无需模型密钥。

**只有一小时准备 FDE 面试**，运行 `npm run site` 后进入 [六项必备能力冲刺](http://localhost:4399/sprint.html)。先讲 6 道主问，再从 18 道延伸题里选薄弱项。也可直接读[六问速读](docs/面试速读.md)。完整实验安装方法见[质检项目说明](02_agents/document-qc/README.md)。

**从零做文档质检 Agent**，运行 `npm run site` 后打开 [20 步项目实操](http://localhost:4399/coach.html?set=project)。每一步都有预置讲解、真实 Python 运行和可选的 AI 追问。首次部署请按[项目说明](02_agents/document-qc/README.md)在项目子目录安装依赖。[下载源码和样本](docs/document-qc.zip)或[阅读讲义](docs/document-qc.md)。更新源码或课程后用 `python3 scripts/package-document-qc.py` 重建这两份文件，更新容器需重新构建镜像。

**准备 FDE 前线部署工程师面试**，运行 `npm run site`，进入 [FDE 面试 20 题](http://localhost:4399/coach.html?set=fde)。从客户调研练到文档解析、质检、Agent 与 RAG、私有部署和验收。每题有参考回答、面试得分点和一道预设追问。写下回答点“面试官点评”，在同一题继续回答面试官的问题。想自己提问时点“追问 AI”。也可以用“核对答案”在本地自评。[题库源文件](docs/agent-day/fde.json)和[完整讲义](docs/fde-20.md)可离线查看。

**想穿插练习 100 道 Agent 题**，运行 `npm run site`，进入 [100 题混练](http://localhost:4399/coach.html?set=100)。每组 3 道单选加 7 道开放题。用“核对答案”在本地查看选项、参考结论和关键依据，用“AI 示范作答”查看模型示范，用“提交点评”评自己的答案。点击星号收藏题库答案或某次 AI 回复，另有“标记重练”。自答后核对或收到完整点评才计入混练进度。原课程记录单独保留。题库维护在 [mixed.json](docs/agent-day/mixed.json)，另有可打印的[题面和答案](docs/agent-100.md)。

**想一天练完 Agent 开发常见问题**，运行 `npm run site` 后进入 [AI 逐题陪练](http://localhost:4399/coach.html)。每阶段按案例、10 组主问与追问、换题实战推进，每次学习 90 分钟，阶段间休息 30 分钟。也可双击[离线自测](docs/agent-day.html)或阅读[讲义](docs/agent-day.md)。

陪练读取根目录 `.env` 的 `BASE_URL`、`API_KEY`、`MODEL_NAME`，接入 [OpenAI Chat Completions 兼容接口](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)。更换模型后重启学习站。打开页面不会调用模型，AI 示范、点评、提示和提问会按服务商规则计费。不同题可并行，同一页面同一步等待回复时防止重复提交。示范只提供当前题及其参考要点。其余请求提供当前题、用户输入和本步最近三轮的节选。追问附最近一次主问作答的节选，点评和答疑还会附当前参考要点。不要输入密钥或敏感材料。

陪练记录保存在当前浏览器的当前站点。保持同一主机名和端口即可续练，清理站点数据前请导出。进度只统计已收到完整点评的步骤。点击“反馈问题”可以复制题号、链接和错误信息，手动粘贴到 Codex 反馈。题库源文件为 [course.json](docs/agent-day/course.json)，修改后重新运行 `npm run site` 生成讲义与自测页并重载陪练服务。

**想动手做企业 Agent**，从 [企业采购助手五次迭代](02_agents/enterprise-lab/README.md) 开始。运行 `npm run lesson -- enterprise 00` 查看库存，一路学到带引用的制度问答、人工审批和多 Agent 分工。默认离线，加 `--live` 才调用 DeepSeek。

**没有开发经验**：从 00 起步，依次完成基础导读 → JavaScript 小练习 → 提示词与模型请求 → Skill 操作说明 → 工具与 Agent 循环。能独立解释输入、执行和结果后，先走 [从零手写 Agent 00–04](02_agents/from-scratch/README.md)（不需要模型 Key），再进入 LangChain 00–05。不必一开始就理解框架源码。

**熟悉 Node.js**：直接从 [从零手写 Agent](02_agents/from-scratch/README.md) 开始，17 课把模型请求、工具执行器、循环、记忆、检索、规划、审批、稳定性、可观测与评测各写一遍，最后装成自己的 `createAgent()` 和命令行智能体；然后按“框架封装 → 检索实现 → 状态编排 → 评测”读其他系列源码。全站共 100 节课程，不需要从术语解释重新学起。想直接看一条完整生产流水线长什么样，从 [漫剧工坊](02_agents/comic-studio/README.md) 开始。

| 顺序 | 学什么 | 日常比方 | 入口 |
|---|---|---|---|
| 00 | 运行环境、统一凭证、token | 服务钥匙与文字计量 | [从这里开始](00_start/README.md) |
| 01 | 模型、工具、搜索与 RAG | 图书馆查规则再回答 | [基础概念与离线体验](01_foundations/README.md) |
| 02 | 各系列的 Agent 实现 | 会选择工具的办事助手 | [Agent 系列](02_agents/README.md)：[从零手写](02_agents/from-scratch/README.md) / LangChain / Claude SDK / [漫剧工坊](02_agents/comic-studio/README.md) |
| 03 | 搜索与 RAG 的学习路径 | 找书、挑资料、开卷答题 | [检索导读](03_retrieval/README.md) |
| 04 | 独立 MCP 协议系列 | 按统一规范借用工具 | [MCP 系列](04_mcp/README.md) |
| 05 | 编排、审核、协作与交付 | 春游安排、岗位交接 | [进阶导读与离线体验](05_advanced/README.md) |

目录编号表示推荐学习顺序，不是难度排名。03 和 05 提供跨系列导读；其中引用的框架课程仍属于原系列。

## 先运行，再看代码

推荐分段学习：基础路线 → 一个系列的入门课程 → 记忆与检索 → 状态与编排 → 评测与工程。搜索、MCP、Claude 是独立分支，按需要进入，不要求按目录把所有课连续学完。每章顶部给出先修与阶段，每个小节标题和目录标注参考学习时间。时间是阅读、理解与练习的规划估算，不含安装排障、服务等待和隔天复习，也不保证在指定分钟内掌握。

默认预览端口是 4399；若已被占用，可在 Git Bash / Linux 使用 `LEARNING_PORT=4400 npm run site`，按终端显示的地址打开。

网页右下角的“学习答疑”支持划词后查教材或提问模型。查教材完全离线；点击“问模型”才发送所选文字、问题、本章标题及少量最近对话，使用根目录的兼容模型配置。新增配置或服务代码变更后，需重新运行 `npm run site`。

所有命令默认使用 **Windows Git Bash 或 Linux Bash**。第一次接触 Node.js，请先按 [00 起步](00_start/README.md) 安装 nvm、切换 Node.js 版本，再用 `node 00_start/hello.js` 跑通早餐小程序。

在项目根目录使用 Node.js 20 或更高版本：

```bash
npm run lesson -- start                  # 不联网：配置状态与 token 说明
npm run lesson -- basics                 # 不联网：图书馆问答模拟
npm run lesson -- advanced               # 不联网：春游流程模拟
npm run lesson -- advanced --over-budget # 看超预算分支
```

调用真实模型之前，按 [00 起步](00_start/README.md) 配置根目录 `.env` 并运行 `npm install`。

```bash
npm run lesson -- scratch         # 列出「从零手写 Agent」课程（无需 Key）
npm run lesson -- scratch 04      # 20 行写出 Agent 循环
npm run lesson -- langchain       # 列出 LangChain 课程
npm run lesson -- langchain 01    # 日常通知改写：真实模型调用
npm run lesson -- observe         # Agent 观测五课，03 先上报，04 再诊断
npm run lesson -- enterprise 00   # 查库存 · 离线模拟，可加 --live
npm run lesson -- comic 00        # 项目实战：一句话做成一条 MP4
npm run lesson -- claude          # 列出 Claude SDK 课程
npm run lesson -- search 00       # 搜索系列第一课
npm run lesson -- mcp 00          # MCP 系列第一课
npm run site                     # 本地学习地图：http://localhost:4399
```

`npm run check` 会真实调用服务，可能产生费用。Claude SDK 需在根目录另运行 `npm --prefix 02_agents/claude-agent-sdk install`；独立 MCP 的依赖见其 README。已有数字命令 `npm run lesson 04` 继续指向 LangChain 第 04 课。

## 目录按系列组织，概念通过导读关联

```text
00_start/                  起步、统一配置说明与离线检查
01_foundations/            基础概念、读代码入门与离线体验
02_agents/
  from-scratch/            从零手写 Agent 完整系列（17 课，零依赖，可离线）
    lib/                   模型入口、模拟模型、工具箱、循环、trace 与 createAgent
    agent.js               结业成果：命令行智能体
  langchain/               LangChain / LangGraph 完整系列（25 课）
    lessons/               包括该系列的 RAG、MCP 和编排
  observability/           Langfuse 实战（5 课，LangGraph JS、OTel 与 Docker Compose）
  enterprise-lab/          企业采购助手（5 课，共用 DeepSeek 与离线模式）
  comic-studio/            漫剧工坊：LangGraph 项目实战（10 课，产出真实 MP4）
    lib/                   数据契约、图、质量闭环、资产库、PNG 编码器、ffmpeg 封装
    studio.js              结业成果：一条命令从一句话到成片
  claude-agent-sdk/        Claude SDK 完整系列（12 课，含 Python 对照）
03_retrieval/
  search/                  独立搜索系列（16 课）
04_mcp/                    独立协议、Server / Client 系列（10 课）
05_advanced/               进阶概念导读、各系列入口与离线流程体验
lib/                       共用模型配置、教学算法和终端显示
scripts/                   统一运行、检查和学习地图
docs/                      学习地图与内容维护规范
.env.example               全项目配置模板
```

从零手写系列不装第三方库，没有配置 `.env` 时自动使用内置模拟模型（`02_agents/from-scratch/lib/minillm.js`）：它的报文结构和真实接口一致，语言能力是模拟的，课程里都有标注。想体验真实模型的不确定性，配好根目录 `.env` 即可，课程代码不用改。17 课也都用真实模型（DeepSeek 兼容接口）跑过一遍，两种后端的差异单独列在[系列说明](02_agents/from-scratch/README.md)里 —— 比如工具调用不给结果会被接口直接拒收、思考模型要求回传 `reasoning_content`、模型不知道今天几号。

**不能因为两课都讲 MCP 就移到一起**：LangChain 适配器与 Claude SDK 在语法、权限和能力上可能不同。未来新增 GPT / OpenAI SDK 或其他社区框架时，在 `02_agents` 下新增独立系列。模型兼容接口不等于厂商 Agent SDK。

## 图文学习站

[沉浸式实验台](docs/immersive-lab.md)把项目文件、`.env` 填写与下载、Agent 消息流转和 npm 命令解释放到同一个界面。无需编辑器即可离线演练；真实执行仍通过 Node.js 与终端完成。

首页的生活案例区可直接进入六个逐步图解：早餐结账、图书馆查规定、通知提示词、Skill 手册、工具调用和春游预算。各案例可以切换情况，并查看每一步的输入、处理者、操作与输出。场景插图使用内嵌 SVG，离线可用；图解是与 demo 核对过的教学重现，不是实时模型轨迹。具体边界与本轮优化见 [案例审核记录](docs/case-review.md)。

`npm run site` 构建并启动完整 HTML 手册。在界面中按系列选择课程、阅读 Markdown 排版的正文、展开本章目录、对照源码。每节系列课都有生活场景、知识结构图、简化流程图与自检问题；图中可悬停或右键打开节点操作、逐步浏览并导出 SVG。

首页包含整体学习路线和项目技术结构。Agent 工具调用完整图直接复用 Archify 的生成产物，支持独立图表浏览；选型、许可证和实际验证见 [Archify 调研](docs/archify-research.md)。

构建后的 `docs/index.html` 包含教材、源码和图表，可直接双击离线阅读，不需要模型 Key 或 CDN。修改 Markdown 或图表数据后运行 `npm run site:build` 更新产物。阅读进度只保存在当前浏览器。

## 每课怎么学

学习站新增通关总览：每个教学小节完成随堂核对，每章再完成场景题，全部通过后自动打勾。答错可看解释再试；阅读不锁定。小节题是开卷检查，章末题核对关键概念，仍需完成下面的修改实验。当前浏览器会保存答题记录；旧版手动标记不直接算通过，内容变更会让受影响的关卡重新核对。

图中节点支持悬停、右键与键盘 Enter 打开操作卡，可以定位本章正文、进入相关课程、查教材或准备模型提问。触屏可点按节点，也可使用“当前节点操作”按钮。选中文字后右键同样能打开操作；悬停和打开菜单不会直接跳转或调用模型。

1. **先理解**：用自己的话说出场景、输入、输出；遇到术语先查基础概念。
2. **再观察**：运行原例，辨认用户输入、工具结果、模型回答和提示文字。模拟输出不等于真实模型能力。
3. **动手改**：只改一个问题或一份资料，对比结果，说明为什么改变。
4. **深入读**：追踪入口 → 共用函数 → SDK 调用；读原课程中的原理、边界与实验。

终端始终保留角色文字标签，不靠颜色判断意义；设置 `NO_COLOR=1` 可以禁用颜色，重定向输出默认不带颜色。

维护课程时遵循 [课程编写规范](docs/teaching-guide.md)，保持生活场景、初学者导读和源码路线一致。

## 旧路径迁移

| 旧路径 | 新路径 |
|---|---|
| `lessons/` | `02_agents/langchain/lessons/` |
| `claude-agent-sdk/` | `02_agents/claude-agent-sdk/` |
| `search/` | `03_retrieval/search/` |
| `mcp/` | `04_mcp/` |

各系列保留课内编号及目录。旧的子目录 `.env` 内容需要合并到根目录 `.env`；系统已有环境变量优先，不会自动被文件覆盖。
