# 青禾 QC-017 · 文档质检 Agent 实训

你负责给虚构的青禾测评中心交一套报告复核工具。给你一份 PDF 和一张 Word 表，交回一份能定位到原文的复核单，并说明是否可以交给人签收。所有报告、制度、编号和数字均为教学合成。

## 面试前 60 分钟

在 [六项能力冲刺](http://localhost:4399/sprint.html) 依次讲六道主问，最后用 H24 准备反问。每章另外三题按需要选练。下载包内的 `sprint/24-questions.md` 可脱离网页阅读。课程网页由原仓库的 Node 学习站提供，Python 项目可独立运行。

下面命令在解压后的 document-qc 目录运行。独立冲刺环境使用 Python 3.11，基础版仍可继续用原有的 .venv。H06 需另装 Tesseract 和 chi_sim、eng 两个语言包。H14 首次需要下载 [BGE 中文模型量化版](https://huggingface.co/Xenova/bge-small-zh-v1.5)，安装脚本固定版本并验证文件。可以在准备机下载后转移 sprint/data/bge 文件夹。当前学习站所在机器已完成准备。

```sh
python3.11 -m venv sprint/.venv
source sprint/.venv/bin/activate
python -m pip install -r sprint/requirements.txt
python sprint/setup_model.py
python sprint/run.py H14 --fault
python sprint/run.py H14
python sprint/test_sprint.py
```

H14 把同一个问句在同一机构和版本的三个条款中检索，先跑双字词频，再用 512 维归一化向量点积排序。只验证了本例。H15 的模型指令与 H23 的模型回复来自固定测试输入。工具执行、参数校验、结果核对和拒绝分支使用实际代码。H17 只访问进程自己的本机临时端口。H19 用 [FastAPI 测试客户端](https://fastapi.tiangolo.com/tutorial/testing/) 实际调用合成样本接口。若想看接口文档，在项目目录运行 `python -m uvicorn sprint.api:app --host 127.0.0.1 --port 8017`，打开 [接口调试页](http://127.0.0.1:8017/docs)。H21 只是清单核验，真实的断网容器练习见下文。

## 先跑第一份报告

在本目录使用 Python 3.12 或更新版本。运行只依赖 pypdf。命令行里的 `python` 指下方虚拟环境中的解释器。Windows 可用 `.venv\Scripts\python.exe` 代替。

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python lab.py --step 1
python lab.py --step 13 --case draft
python lab.py --case draft --output draft.md
python lab.py --case fixed --output fixed.md
python -m unittest -v
```

打开 [原稿 PDF](samples/draft/report.pdf) 和 [资产表](samples/draft/assets.docx)。原稿应提示合计不符、同批矛盾、缺少凭证。修订稿应输出“提交人工签收”。`--output` 指定的文件会被改写，请用新路径。第 20 步是默认入口。

在 Rock Agents 仓库根目录运行 `npm run site`，打开[项目实操](http://localhost:4399/coach.html?set=project)。网页只跑固定的教学样本。ZIP 是独立的 Python 工程，内含随课讲义和合成样本，网页陪练由原学习站提供。

## 做一次控制变量实验

```sh
python lab.py --step 8 --case history --policy naive
python lab.py --step 8 --case history --policy scoped
python lab.py --step 18
```

同一份历史附表，第一条会触发冲突，第二条不会。第 18 步从 [gold.json](gold.json) 读取固定标注，比较两种策略在四个文件组、四种告警标签上的输出。16 个二元判断中，旧策略误报 1 次，改进策略本例无误报漏报。若同号数量冲突，合计本身没有执行，测的是“合计不符”标签应不应该出现。四份样本无法估计生产准确率。

| 参数 | 练习目标 |
|---|---|
| draft | 复核三个退回点 |
| history | 看上次整改如何引起误报 |
| fixed | 复验补证后的报告 |
| variant | 换“受检方”模板，找 B 数量冲突 |

`--step 1` 到 `--step 20` 可以跳步。加 `--json` 返回本次结果和主要函数源码。网页按样本、策略、环境分开缓存上一次运行记录，更新代码后应主动重跑。

## 从代码读懂流程

1. [quality.py](quality.py) 的 pdf_fields 和 word_rows 保留页号、原句和行号。normalize 处理甲乙模板。assets 以资产编号为键，保留合法的 0。
2. classify 计算四类提示。agent 根据结果选择查规则、回看两页或定位表格。限步后保留未完成任务。这里用条件分支做可复现的只读工具编排。
3. [rules.json](rules.json) 给了不同机构与版本的条款。retrieve 先过滤再算字面相似度。默认直接列出依据。可选的 [model.py](model.py) 才将相关原句与条款交给本机生成模型，返回的页码、原句和编号要再次校验。
4. [lab.py](lab.py) 串起二十个实验。evaluate 检测回归，handover 分开判断单份报告和规则版本，report 生成 Markdown 交付单。[测试](test_lab.py) 还覆盖模型超时、错误引文、错模板和工具预算。
5. 只想重做教学文件时，另装 `python -m pip install reportlab==4.4.10 python-docx==1.2.0`，在副本中执行 `python make_samples.py`。这会重建四份示例，正常练习无需执行。

## 断网容器演练

先在可联网的准备机从本目录构建，随后用 Docker 的导出、导入命令转移镜像。若就在同一台机器上运行，可以跳过 save 和 load。

```sh
docker build -t rock-document-qc:demo .
docker save -o document-qc.tar rock-document-qc:demo
docker load -i document-qc.tar
docker run --rm --pull=never --network none --read-only --cap-drop ALL --security-opt=no-new-privileges --memory 192m --pids-limit 48 rock-document-qc:demo --step 15
docker run --rm --pull=never --network none --read-only --cap-drop ALL --security-opt=no-new-privileges --memory 192m --pids-limit 48 rock-document-qc:demo --case fixed > container-fixed.md
```

构建时仅复制显式列出的代码、配置与合成样本。容器用非 root 用户运行，不挂载主机目录。第 15 步检查运行环境，断网由启动参数指定。上面的 `>` 由宿主机将标准输出保存为文件。浏览器的“断网容器”使用相同镜像与隔离选项。修改 Python 后要重新构建镜像。

## 选用本地生成模型

如果已自行部署可从本机访问的 Ollama，可以在宿主机用 `ollama list` 查到已安装模型名，替换下方的占位符。命令只会在原稿缺少凭证时请求本机服务。第 14 步的网页实验故意模拟离线，默认不发送请求。

```sh
python lab.py --case draft --ollama-model "替换为本机已安装的模型名"
```

本地接口固定为 `http://127.0.0.1:11434/v1/chat/completions`，不走系统代理，不跟随重定向。需自行核验本机模型服务的数据处理和网络配置。模型稿只作补证建议，不改变硬规则和签收结果。浏览器中的 AI 提问走学习站已有的 OpenAI 兼容配置，可能是外部服务，费用依服务商而定。任何时候都不要将真实客户资料粘贴进陪练对话。

## 练习自备材料

复制一个样本目录，在副本中改 Word 的 B 数量或替换为同格式的文本 PDF，保持文件名不变。仅使用可信的合成副本。

```sh
python lab.py --folder ./my-sample --step 6
python lab.py --folder ./my-sample --step 20
```

自备文件只在本机 CLI 读取，不支持网页上传和模型调用。回归统计仍针对原始四组教学标注。模板限定为两页文本 PDF、单行中文冒号键值、单张顶层 Word 表。未实现扫描页 OCR、任意版面识别、在线审批、真实凭证验证、客户多租户隔离或生产签发。自备文件和解析错误应先人工复核。
