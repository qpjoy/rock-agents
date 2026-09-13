# 第 06 课 · HTTP 传输：从「本机子进程」到「团队共用的服务」🌐

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 06`。先看输入和输出，再读原理与源码。


> 🚀 阶段三 · 上线 ｜ 预计 30 分钟 ｜ `npm run lesson -- mcp 06` / `python run.py 06`

前面五课的 Server 都是**客户端拉起的子进程**。这一课把它变成一个真正的网络服务。

## 你将学会

- stdio vs Streamable HTTP，各自适合什么
- 改造成本（剧透：业务代码一行不用改）
- `Mcp-Session-Id`：HTTP 无状态，会话怎么串起来
- "Streamable" 这个名字的由来
- ⚠️ 上网就必须做的六件安全事

## 一、两种传输，各管一段

| | stdio | Streamable HTTP |
|---|---|---|
| Server 在哪 | 客户端拉起的**子进程** | 一个**独立的网络服务** |
| 谁能用 | 只有本机这个客户端 | 任何能访问这个 URL 的人 |
| 装什么 | 用户得装好运行环境（node/python/依赖） | 用户什么都不用装 |
| 更新 | 每个用户各自更新 | 你 deploy 一次，所有人生效 |
| 鉴权 | 不需要（本机信任） | **必须做** |
| 适合 | 本地工具、文件、Git、本地数据库 | SaaS、团队内部服务 |

**选择标准很简单：**

> 要碰用户本机的东西 → **stdio**；提供一个大家共用的能力 → **HTTP**。

文件系统 Server 只能是 stdio（它得读用户自己的磁盘）。你们公司的工单系统 Server 就该是 HTTP（一次部署，全公司能用，还能统一鉴权和审计）。

## 二、改造成本：业务代码一行不改

<table>
<tr><th>JavaScript</th><th>Python</th></tr>
<tr><td>

```js
// stdio 版
await server.connect(new StdioServerTransport());

// HTTP 版
const transport = new StreamableHTTPServerTransport({
  sessionIdGenerator: () => randomUUID(),
  onsessioninitialized: (id) => sessions.set(id, transport),
});
await server.connect(transport);
// 然后自己套一层 http.createServer 把请求转给它
```

</td><td>

```python
# stdio 版
server.run(transport="stdio")

# HTTP 版
server.run(transport="streamable-http",
           host="127.0.0.1", port=8931)
# uvicorn 已经帮你起好了
```

</td></tr>
</table>

**工具、资源、提示词的定义 —— 一个字都不用动。** MCP 把"协议"和"传输"分得很干净，这是它设计里很舒服的一点。

Python 侧比 JS 省事不少：JS 要自己套 HTTP 服务器并管理 session 表，Python 的 `run()` 直接把 uvicorn 起好了。

## 三、Mcp-Session-Id：HTTP 无状态，会话怎么串

stdio 天然有状态 —— 一个进程就是一个会话，进程活着状态就在。

HTTP 是无状态的，每个请求都是新的。MCP 的解法是一个响应头：

```
Mcp-Session-Id: 2527d02e6cbc43ab8dbab4cd8fbcaad4
```

`initialize` 时服务端分配，之后客户端每个请求都带上它。服务端靠它找回对应的会话。

所以 HTTP 版的 Server 必须维护一张 **session → transport** 的表（JS 版里那个 `sessions` Map）—— 这也意味着你要考虑：**会话什么时候过期？多实例部署时 session 怎么共享？**

> Python 侧有个 `stateless_http=True` 选项：每个请求完全独立，不维护会话。适合部署到 Serverless / 多实例负载均衡的场景，代价是用不了需要跨请求状态的能力。

## 四、"Streamable" 这个名字的由来

```
实际发一次 → HTTP 200
Content-Type:   text/event-stream
Mcp-Session-Id: 2527d02e6cbc43ab8dbab4cd8fbcaad4
```

注意 `Content-Type` 是 `text/event-stream`（SSE），不是 `application/json`。

**同一个端点**：简单请求可以直接返 JSON，需要推送（进度通知、服务端主动发消息）时升级成 SSE 流。这就是"Streamable HTTP"这个名字的来源。

它取代了早期 MCP 的 "HTTP + SSE" 双端点方案（一个端点发消息、另一个端点收推送）—— 那套现在算历史了，你在旧教程里看到 `SSEServerTransport` 就知道是老的。

**你可以直接 curl 它**，因为它就是普通的 POST：

```bash
curl -i -X POST http://127.0.0.1:8931/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'
```

（`Accept` 头两个都要带，服务端据此判断能不能给你返 SSE。）

## 五、⚠️ 上网 = 必须做安全

stdio 时代你可以不管安全 —— Server 是用户自己机器上的进程，跟本地脚本没区别。

一旦变成 HTTP，下面六条一个都不能少：

| | 为什么 |
|---|---|
| **绑定地址** | 开发时绑 `127.0.0.1`。绑 `0.0.0.0` 之前先想清楚谁能访问到 |
| **校验 Origin** | 防 **DNS rebinding**：浏览器里的恶意页面可以偷偷请求你的 localhost 服务 |
| **鉴权** | MCP 规范推荐 OAuth 2.1；内部服务至少也要一个 Bearer token |
| **会话管理** | session id 要够随机、要有过期、要能撤销 |
| **限流** | Server 的工具后面可能是数据库或第三方 API，别让人打爆 |
| **HTTPS** | session id 相当于凭证，明文传输等于裸奔 |

**DNS rebinding 那条最容易被忽略。** 攻击场景是这样的：用户在浏览器里打开一个恶意网页，那个网页的 JS 去请求 `http://127.0.0.1:8931/mcp` —— 如果你不校验 `Origin`，你本机的 MCP Server 就被一个网页控制了，而它能调用你所有的工具。

Python 侧可以用 `run(transport="streamable-http", transport_security=TransportSecuritySettings(...))` 配 Origin 白名单。

> **本课的 server.js / server.py 是教学版**：绑了 127.0.0.1，没有鉴权。别直接拿去上线。

## 六、两个 Python 版本坑（写这课时踩到的）

```python
import httpx    # ❌ ModuleNotFoundError
import httpx2   # ✅ mcp 2.0 依赖的是 httpx2（httpx 的 2.x 分支，包名带 2）
```

```python
async with streamable_http_client(url) as (read, write, get_session_id):   # ❌ ValueError
async with streamable_http_client(url) as (read, write):                   # ✅ mcp 2.0 只 yield 两个
```

第二个尤其阴 —— 1.x 时代确实是三个，网上的例子几乎全是旧写法，直接抄会 `not enough values to unpack`。

## 七、练习题 📝

1. 单独把 Server 跑起来（`node lessons/06-http-transport/server.js`），然后用 Inspector 连它：`npx -y @modelcontextprotocol/inspector`，在界面里填 URL。
2. 加一个 Bearer token 鉴权：请求头里没有正确 token 就返回 401。
3. JS 版：在请求处理里加 `Origin` 白名单校验，然后从浏览器控制台 `fetch` 它，看被拦下来。
4. Python 版：试试 `stateless_http=True`，观察 `Mcp-Session-Id` 还在不在，以及有什么用不了了。
5. 进阶：把第 03 课那个完整的「石头笔记」Server（工具+资源+提示词）改成 HTTP 版，用 Docker 打包，部署到一台服务器上，让你同事在他的 Claude Code 里连你的 URL。

---

👉 下一课：`npm run lesson -- mcp 07` / `python run.py 07` —— 进阶能力：结构化输出、进度通知、向用户提问，以及一份「已经过时了」的清单。
