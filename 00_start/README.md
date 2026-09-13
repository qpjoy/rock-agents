# 00 · 从这里开始

先理解概念，再运行程序，最后读源码。没有开发经验也可以先完成本页和基础体验。

不想先打开编辑器，可以进入[沉浸式实验台](../docs/immersive-lab.md)：在界面认识项目文件、用表单生成 `.env`，再逐步观察 Agent 消息流转。直接双击 `docs/index.html` 即可完成离线演练；以下保留真实终端的实践步骤。

## 先认识三个东西

- **Node.js**：运行 JavaScript 程序的工具，像播放视频需要播放器。终端是输入命令的窗口。
- **demo**：可以运行的小例子。`main.js` 是入口，`README.md` 是说明，`lib` 放多个例子共用的代码。
- **模型服务**：通过网络请模型回答。程序发出请求，服务返回答案；断网、凭证错误或余额不足都可能让请求失败。

## 1 · 打开终端

本项目命令默认在 **Windows 的 Git Bash 或 Linux 的 Bash** 中执行。Windows 可以在项目文件夹右键选择「Open Git Bash here」。除非课程另有说明，命令都从项目根目录执行。

```bash
pwd
ls
```

`pwd` 显示当前位置，`ls` 列出文件。看到 `package.json` 和 `00_start` 就找对了目录。复制代码框里的命令即可，不需要输入终端显示的 `$` 提示符。

## 2 · 安装 nvm：给 Node.js 准备版本管理器

把 JavaScript 文件想成一张乐谱，Node.js 是演奏它的播放器，**nvm 是管理不同版本播放器的工具**。npm 随 Node.js 一起安装，用来安装依赖和运行项目命令。本项目要求 Node.js 20 或更高版本，新安装建议选择当前 LTS（长期支持版）。

Windows 和 Linux 使用的 nvm 是两个不同的项目，**只做适合自己系统的这一组步骤**。

### Windows · nvm-windows + Git Bash

1. 从 [nvm-windows 官方 Releases](https://github.com/coreybutler/nvm-windows/releases) 下载 `nvm-setup.exe`，运行安装程序。
2. 关闭原来的终端，重新打开 Git Bash，让新安装的环境变量生效。安装、切换版本需要创建 Windows 符号链接，通常需要以管理员身份打开终端。
3. 在 Git Bash 中依次执行：

```bash
nvm version
nvm install lts
nvm use lts
nvm list
node --version
npm --version
```

`install` 下载并安装，`use` 切换当前使用的版本，`list` 查看已经安装的版本。以后要切换到其他已安装版本，在 `nvm use` 后填写 `nvm list` 显示的完整版本号；切换后用 `node --version` 确认。`nvm list available` 可以查看可安装版本。

nvm-windows 官方主要支持 Windows 原生终端，Git Bash 的权限提升行为可能因环境而异。如果 `nvm use` 报权限或符号链接错误，或切换后版本没有变化，运行 `nvm debug`，参考 [官方安装与排错说明](https://github.com/coreybutler/nvm-windows#readme)。已有独立安装的 Node.js 可能产生 PATH 冲突，应先按官方说明处理；不要直接删除安装目录。

### Linux · nvm-sh + Bash

按 [nvm 官方安装说明](https://github.com/nvm-sh/nvm#installing-and-updating)，下载并运行安装脚本（需要网络和 `curl`）：

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.7/install.sh | bash
source ~/.bashrc
command -v nvm
nvm install --lts
nvm use --lts
nvm alias default 'lts/*'
node --version
npm --version
```

`command -v nvm` 应输出 `nvm`。若没有输出，重新打开 Bash，再按官方说明检查 shell 配置。`alias default` 设置以后打开终端时默认使用的版本。

需要体验版本切换时，可以安装 Node.js 22，再切回最新已安装的 LTS：

```bash
nvm install 22
nvm use 22
node --version
nvm ls
nvm use --lts
node --version
```

Linux 使用 `--lts`，Windows 使用 `lts`，不要混用两套安装命令。

## 3 · 先用 node 跑通一个小程序

回到项目根目录，先让 Node.js 打印一句话：

```bash
node -e 'console.log("你好，Node.js！")'
```

`-e` 表示直接执行后面的 JavaScript。接着运行已有的 [hello.js](hello.js)：它帮你算买两份早餐要花多少钱，不需要安装依赖，也不需要模型钥匙。

```bash
node 00_start/hello.js
node 00_start/hello.js 小林
```

第二条命令会输出：

```text
你好，小林！
每份早餐 12 元，买 2 份，一共 24 元。
Node.js demo 运行成功。
```

`node` 是运行工具，`00_start/hello.js` 是文件路径，`小林` 是交给程序的参数。打开文件，将 `quantity` 从 `2` 改成 `3`，保存后再运行，应看到总价变成 `36` 元。完成后可改回 `2`。

## 4 · 再运行项目的离线体验

```bash
npm run lesson -- start
npm run lesson -- basics
```

这两个命令不安装依赖也能运行，不发送网络请求。`npm run` 表示执行 `package.json` 中预先写好的命令，`--` 后面是你选择的课程；它最终也会启动 Node.js 程序。

如果提示找不到 node，需要先安装 Node.js；如果找不到 package.json，说明终端不在项目根目录。程序结束后出现新的命令提示符，就是可以输入下一条命令了。

## 5 · 一份配置，分别放好各家的钥匙

**API Key / Auth Token 是钥匙；模型 token 是计量单位。二者不是同一件事。**

把模型服务想成打印店：地址告诉你去哪里，钥匙证明谁付费，模型名称选择哪台机器；token 是店内处理文字时使用的计量单位。输入和输出都会产生 token，用量和费用相关，但不能把一个字固定算成一个 token。

根目录保留一份 `.env`，所有 Node.js 系列都从这里读配置。请先检查是否已经存在，存在就编辑，不要覆盖。

```bash
# 仅在没有 .env 时复制，已有配置会保留
[ -f .env ] || cp .env.example .env
```

`cp` 是复制文件；前面的判断保证已有 `.env` 不会被覆盖。Windows Git Bash 与 Linux 使用同一条命令。

| 课程需要什么 | 根目录配置项 | 说明 |
|---|---|---|
| LangChain 与搜索篇的模型回答 | `BASE_URL`、`API_KEY`、`MODEL_NAME` | 三项来自同一个兼容服务 |
| 文本转语义向量 | `EMBEDDINGS_BASE_URL`、`EMBEDDINGS_API_KEY`、`EMBEDDINGS_MODEL` | 可选；缺省时部分课使用教学模拟器 |
| Claude Agent SDK | `ANTHROPIC_API_KEY` 或 `ANTHROPIC_AUTH_TOKEN` | 按服务要求选择一种认证；可选端点和模型见模板 |
| 搜索引擎 / 数据库 | `ES_URL`、`PG_URL` | 搜索篇可选；不填使用教学模拟器 |
| 独立 MCP 基础课程 | 不需要模型钥匙 | 先练工具协议；接入模型时按对应系列配置 |

这些凭证不能自动互换。统一配置意味着统一存放和读取，不意味着不同厂商协议相同。配置优先级是：**已有系统环境变量 > 根目录 .env**；子目录 `.env` 不再加载。迁移旧配置时，把所需条目合并到根目录，避免重复键。值写在一行，可以加引号；不要把密钥写入源码、截图或提交。

```bash
npm run lesson -- start          # 只显示已配置 / 未配置，不显示钥匙
npm install                     # 安装 LangChain 等根目录依赖
npm run check                   # 真实调用模型和可选嵌入服务，可能产生费用
npm run lesson -- langchain 01  # 日常通知改写，真实模型调用
```

Claude SDK 还需独立安装依赖：在根目录运行 `npm --prefix 02_agents/claude-agent-sdk install`。其他细节见各系列 README。Python 是保留的对照材料，主学习路线使用 Node.js。

## 本页完成标准

能用 nvm 安装和切换 Node.js，用 `node --version` 确认；能用 `node` 运行早餐 demo 并修改数量；能解释 API Key 与模型 token 的区别；能运行离线体验并找到统一配置。

源码阅读：先看 [统一配置读取](../lib/load-env.js)，再看 [模型工厂](../lib/llm.js)。前者负责找配置，后者才负责创建模型客户端。

下一站：[01 · 基础概念](../01_foundations/README.md) · [总路线](../README.md)
