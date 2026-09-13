# 图表设计与 Archify 调研

## 调研结论

本次调研的项目是 [tt-a1i/archify](https://github.com/tt-a1i/archify)，不是同名论文或第三方 Web UI。核对日期：2026-09-12；实际试跑源码提交：`c1443b31b496eebf4a68bf83151816c955ddb796`。

Archify 使用 Node.js 将类型化 JSON 转成独立 HTML/SVG，支持架构、流程、时序、数据流和状态图。它是生成与校验工具，不提供课程目录或 Markdown 阅读器。项目说明它不是 Mermaid 解析器，也不是通用自动布局编辑器。[官方说明](https://github.com/tt-a1i/archify)

## 本项目怎样复用

| 部分 | 做法 | 原因 |
|---|---|---|
| Agent 工具调用大图 | 直接使用 Archify 生成的 HTML，嵌入学习站 | 保留其缩放、主题及图表浏览能力 |
| 每课知识与流程图 | 本地轻量 SVG，根据独立课程数据生成 | 小屏幕可读、节点少、可逐步讲解，避免每课加载一份完整查看器 |
| Markdown 与课程导航 | 本项目实现，构建时使用 markdown-it | 系列归属、阅读状态、源码对照属于教学站功能 |
| 内容维护 | 图表数据与文档均入库，构建出单文件 HTML | 可以审查、修改、重新构建，不依赖在线模型 |

章节图用于解释核心概念与主要路径，不是运行日志或逐行调用图。知识结构中的线表示归属关系，流程图中的箭头才表示顺序；条件分支、回路单独标出。简化没有画出的细节应继续阅读对应源码。

## 实际验证

图表源文件为 [agent-loop.workflow.json](diagrams/agent-loop.workflow.json)。Archify 的 `validate` 与 `deliver` 均成功：showcase 模式 9 项检查通过，布局错误 0、警告 0。通过工具校验不代表事实自动正确，节点语义仍由教材作者根据源码和教学目标审核。

生成器提交、源文件和生成记录见本目录图表说明。成品已经提交到 `docs/diagrams/agent-loop.html`，普通读者无需安装 Archify；构建学习站也直接使用已生成的产物。

## 如何更新 Archify 图

先获取上面固定提交的公开源码。在仓库根目录执行，下面假设源码位于 `.tmp/archify`：

```bash
node .tmp/archify/archify/bin/archify.mjs validate workflow docs/diagrams/agent-loop.workflow.json --quality showcase --json
node .tmp/archify/archify/bin/archify.mjs deliver workflow docs/diagrams/agent-loop.workflow.json docs/diagrams/agent-loop.html --quality showcase --json
npm run site:build
```

需要禁用其可选更新检查时，在执行前设置 `ARCHIFY_UPDATE_CHECK_DISABLED=1`。图表生成不需要模型 API Key。升级生成器时重新检查许可证、图表语义、布局和嵌入效果，不直接跟随 main 的变动。

## 许可证

Archify 使用 [MIT 许可证](https://github.com/tt-a1i/archify/blob/main/LICENSE)。本项目保留上游版权、许可和第三方声明，见 `docs/diagrams/ARCHIFY-LICENSE.txt` 与 `ARCHIFY-THIRD-PARTY-NOTICES.md`。复制生成器或其产物时同时保留这些声明。学习站没有全局安装技能，也不向 Archify 上传课程源码或凭证。
