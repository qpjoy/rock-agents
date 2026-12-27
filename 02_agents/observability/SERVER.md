# 天气助手 · 在新服务器上用 IP 部署 Langfuse

服务器只需 Docker Engine、支持多个 --env-file 的 Compose v2、Bash、OpenSSL 1.1.1+、curl、tar，首次安装需访问镜像仓库和 npm。Node 与依赖装在容器里，不要求服务器装 Node 或 Python。按[官方单机部署建议](https://langfuse.com/self-hosting/deployment/docker-compose)预留 4 核、16 GiB 内存和 100 GiB 磁盘较合适。练习栈使用 Langfuse 4.30.0 与 JS SDK 5.14.0。

## 第一次部署

把 `langfuse-weather.tar.gz` 传到服务器。在服务器终端解压，下面的示例 IP 要换成**你在电脑浏览器里实际访问的 IPv4 地址**。不要填 0.0.0.0 或 Docker 容器地址。

```bash
mkdir -p ~/langfuse-weather
tar -xzf langfuse-weather.tar.gz -C ~/langfuse-weather
cd ~/langfuse-weather
bash deploy.sh up 192.168.1.20
cat data/weather/login.txt
```

启动时生成随机凭证、带 IP 的自签名证书和独立数据卷，等待网关与两个服务就绪，发送一次查询并按 ID 回查。看到“服务端核对通过 6 条 Observation”才证明演示路径已经可读。首次拉取、构建和数据库迁移需要一些时间。重复执行 `bash deploy.sh up` 会保留上次地址和凭证。

| 地址 | 用途 |
|---|---|
| `https://192.168.1.20:18080` | Langfuse 控制台，邮箱登录后进入 Rock → Weather Lab |
| `https://192.168.1.20:18080/weather/` | 天气助手，浏览器提示登录时使用 lab 和单独的实验密码 |
| `https://192.168.1.20:18080/api/public/health` | 从另一台电脑确认网络可达 |
| `https://192.168.1.20:18080` | SDK 的 LANGFUSE_BASE_URL，只填站点根地址，不加 /weather/ 或 API 路径 |

**只给自己的电脑或 VPN 网段开放 TCP 18080**。云主机先在安全组限制来源，确认 Docker 发布规则和主机防火墙实际生效。默认远程 HTTPS 绑定宿主全部 IPv4 接口，适用于 NAT 公网地址。脚本不修改防火墙。实验版不要面向整个互联网长期开放。不要额外开放 3000、14317、5432、6379、8123 或 MinIO。参阅 [Docker 发布端口](https://docs.docker.com/engine/network/port-publishing/)。

首次 HTTPS 打开时浏览器会提示自签名证书不受信。执行 `bash deploy.sh info`，用可信服务器终端显示的 SHA-256 指纹与浏览器的证书详情核对，一致后才能信任这个站点。电脑端 SDK 包单独信任此证书，不关闭证书校验。证书有效期 365 天。要使用已有的可信 IP 证书，将匹配的证书链和私钥装入 `data/weather/tls/server.crt` 与 `server.key`，保持私钥权限，仅重启网关即可加载。更换后重新生成客户端包。

**有一台可信局域网主机且想直接用 HTTP**，在上面的 up 命令末尾加 `--lan`，例如 `bash deploy.sh up 192.168.1.20 18080 --lan`。仅限本机或直接分配在网卡上的 RFC1918 私网地址。此时两个地址都改成 http 开头。HTTP 会明文传输登录信息和项目密钥，不适用于公网或共享网络。本机单独试用可执行 `bash deploy.sh up 127.0.0.1`，默认 HTTP，仅本机访问。

## 第一条练习

在天气页保留杭州、明天。先跑正常，再跑日期错位，展开“查询天气”和“选择日期”。这组样本中今天 10%、明天 85%，助手取第一条就会读错。点“用修复版重跑同一道题”，观察两次业务分数。每次页面先显示本次 SDK 的记录，异步查到同一条 Trace 的步骤和分数后才标“已从 Langfuse 查回”。点击“打开这条 Trace”核对。若跳到登录页，登录后再点原链接。

慢接口会额外等 1.2 秒。超时会在约 350 毫秒中止查询，此时不应出现生成步骤。联网预报按选择的城市调用 [Open-Meteo](https://open-meteo.com/)，网络失败时显示无预报。预报来源和生成模型可以各自切换。模拟和真实模式都通过 SDK 发送 Trace 和评分。

## 让天气页调用真实模型

**已有旧版部署**，把新服务端包解压到原目录，保留原有的 data/weather 和 Docker 卷。在该目录执行 `bash deploy.sh up`，会沿用原 IP 和端口，并在缺少 .env 时创建空密钥模板。解压前请先备份自行修改过的源码。服务器包不包含本机 .env，电脑端上报包也无需模型密钥。

**新安装或升级后**，在服务器解压目录编辑 `.env`。只填写模型服务商提供的参数。以下以兼容 Chat Completions 的接口为例，程序会在 BASE_URL 后追加 /chat/completions。密钥和模型名以服务商控制台为准。

```dotenv
BASE_URL=https://api.deepseek.com/v1
MODEL_NAME=deepseek-chat
API_KEY=替换成自己的模型密钥
WEATHER_LIVE_ENABLED=true
```

```bash
chmod 600 .env
bash deploy.sh reload
```

reload 只重建天气助手容器。它会检查配置是否齐全，不向服务商发送请求。之后刷新 /weather/，先选正常和模拟模型，再对同一城市和日期选择真实模型并提交。首次使用建议这样保留一对对照记录。只有实际生成才会请求模型服务，可能计费。查询超时或取不到预报会跳过生成。启动自检、demo、compare 继续用模拟模型。

| 查什么 | 去哪里看 |
|---|---|
| 网页里的模型开关 | 真实模式不可用时，查看下方提示和 `bash deploy.sh info` 显示的配置路径 |
| 哪次调用用了真实模型 | Langfuse 按标签 live-model 或 simulated 筛选，展开 umbrella-advice 的 GENERATION |
| 用量和评分 | 模拟的 120 Token 是教学值。真实模式记录服务商返回的用量，缺失时网页显示未返回用量。费用需在平台正确配置模型价格。weather-correct 评分挂到根步骤 |
| 调用失败 | 查看生成步骤上的 ERROR 与状态码。错误或非约定输出会保留原 Trace 和 0 分，页面可手动切回模拟 |

持有实验账号的使用者都可以触发已启用的模型调用。使用受限额度的测试密钥并限制访问来源。要禁用设为 `WEATHER_LIVE_ENABLED=false`，再次 reload。网页只接收可用状态、模型名称或配置提示。不要分享 .env、容器环境或完整的 docker compose config 输出。部署凭证仍由 data/weather/stack.env 管理，不要用模型密钥覆盖它。

## 从自己的电脑直接上报

天气页在服务器生成 Trace。要再证明自己的电脑也能直接向这个 IP 上报，先在服务器项目目录执行以下命令。

```bash
bash deploy.sh client
```

生成的 `data/weather/weather-client.tar.gz` 含练习项目密钥、证书和最小 JS 示例，没有管理员和数据库密码。通过可信通道只交给有权访问该项目的开发者。**不要分享给访客，不要上传到 Git。** 在安装了 Node.js 22 和 npm 的电脑执行，SSH 地址和路径按实际修改。

```bash
mkdir -p ~/weather-client
cd ~/weather-client
scp user@192.168.1.20:langfuse-weather/data/weather/weather-client.tar.gz .
tar -xzf weather-client.tar.gz
bash send.sh
```

第一次自动安装锁定依赖。看到“服务器已查回父子步骤”后点击终端链接。把 `send.js` 里的 85 改为 15，再执行 `bash send.sh` 对照两个 Trace。接自己的应用时，后端读取包内 `client.env` 的三项设置，自签名 HTTPS 在启动 Node 前设置 `NODE_EXTRA_CA_CERTS=/绝对路径/server.crt`。项目密钥不得打进前端。

## 后续操作都在服务器解压目录执行

| 命令 | 作用 |
|---|---|
| `bash deploy.sh info` | 显示地址、配置位置和 HTTPS 指纹，不打印密码 |
| `bash deploy.sh ps` / `bash deploy.sh logs` | 容器状态 / 近期日志，分享前脱敏 |
| `bash deploy.sh check` | 入口健康检查，再发送并读回一条真实 Trace |
| `bash deploy.sh demo` / `bash deploy.sh inspect` | 写入四个场景 / 回查最近一次 up、check 或 demo 写入的批次，优先展开日期错位 |
| `bash deploy.sh compare` | 两版同题对照，3/4 → 4/4，仍保留慢接口提醒 |
| `bash deploy.sh bridge` | 通过 HTTP 演示两个 Node 进程如何用 traceparent 串成一条 Trace |
| `bash deploy.sh stop` / `bash deploy.sh start` | 停止 / 恢复原容器 |
| `bash deploy.sh down` / `bash deploy.sh up` | 保留卷和配置，移除 / 重建容器 |
| `bash deploy.sh up 192.168.1.21 18081` | 地址或端口变更，重新部署后重新生成客户端包 |

登录信息在 `data/weather/login.txt`。保管好 `data/weather` 目录和 Docker 数据卷。仅备份配置不能恢复业务数据。不要删除 stack.env 后复用原卷。compose 项目名固定为 rock-weather，同机请用同一份目录维护。容器重建会清除 CLI 的临时本地批次，可重新运行 demo，平台中的历史 Trace 仍可查询。

## 不通时按顺序查

1. **脚本提示启动失败**。看 ps 和 logs，检查资源、镜像下载、npm 网络与端口冲突。确认 Docker 用户有权限。不要为了重试清卷。
2. **服务器健康，电脑打不开**。从电脑访问 health，检查 IP、端口、安全组、NAT、绑定地址和证书指纹。服务器本地健康检查不能证明外部网络可达。
3. **网页能开，Trace 不到**。确认 Weather Lab 项目、training 环境和时间范围。看 Worker、Redis、MinIO、ClickHouse。检查 SDK 根地址、证书和项目身份。
4. **只在电脑端失败**。IP、端口或证书变更后重新生成客户端包。若怀疑项目密钥泄露，请在项目中撤销并更换，更新调用方与服务端配置。
5. **准备上线**。本包用于受限网络的单机教学。按[官方部署指南](https://langfuse.com/self-hosting/deployment/docker-compose)和[兼容矩阵](https://langfuse.com/self-hosting/upgrade/versioning)另行验证服务升级、备份恢复、可信证书、容量和访问控制。
