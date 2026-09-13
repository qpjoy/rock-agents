# 第 05 课 · 调试：为什么你的 Server 连不上 🔬

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 05`。先看输入和输出，再读原理与源码。


> 🔧 阶段二 · 客户端与调试 ｜ 预计 25 分钟 ｜ `npm run lesson -- mcp 05` / `python run.py 05`

## 你将学会

- MCP 第一大坑的**真实行为**（和网上流传的说法不一样，本课实测给你看）
- 日志到底该往哪写（2026 年的答案和 2025 年不一样了）
- MCP Inspector 怎么用
- 一张「Server 连不上」排查清单
- 两条不用写代码的排查命令

## 一、实测：一句 `console.log` 到底会怎样

流传的说法是"往 stdout 打日志，Server 直接连不上"。本课准备了三个只差一行的 Server，实测跑给你看：

| | JS SDK | Python SDK |
|---|---|---|
| 干净（日志走 stderr） | ✅ | ✅ |
| 污染①：启动时 `console.log` / `print`（**带换行**） | ✅ 居然扛住了 | ✅ |
| 污染②：工具中 `stdout.write` / `print(end="")`（**不带换行**） | ❌ **Request timed out** | ✅ |

**真相比传说更值得记住：**

- 打**完整的一行**垃圾 → 解析器会跳过解析失败的行，扛住了。
- 写**不带换行的半行** → 它粘在下一条真消息前面，那条消息就废了。

### ⚠️ 但"扛住了"不等于"可以这么写"

三个理由：

1. **容错程度因 SDK、因版本、因语言而异。** 同样这三个场景，Python 三个全过，JS 挂了一个。你的 Server 面对的客户端是谁写的、用什么语言、什么版本，**你根本不知道**。在自己机器上"跑通了"证明不了任何事。
2. **真实世界里最常见的污染恰恰是第二种**：第三方库的进度条、`tqdm`、`process.stdout.write`、`print(..., end="")` —— 全都不带换行。
3. **报错信息完全不会提 stdout。** 你看到的是 `Request timed out` 或 `Connection closed`，现象和原因隔着十万八千里。

> **规矩很简单，没有例外：写 MCP Server 时，stdout 只属于协议。日志一律走 stderr。**

## 二、日志往哪写（2026 年版答案）

### ✅ 唯一推荐：stderr

```js
const log = (...a) => console.error("[my-server]", ...a);
```
```python
def log(*a): print("[my-server]", *a, file=sys.stderr, flush=True)
```

零成本、任何时候都能用、不会污染协议。Claude Code 里 `claude --debug` 就能看到；Inspector 里也有一栏专门显示它。

### ⚠️ 协议里那条 logging 通道：已被废弃

MCP 原本有 `notifications/message`，能让日志带 `level`、显示在客户端 UI 里。**但它在 2026-07-28 的 SEP-2577 里被废弃了** —— 和它一起被废弃的还有 **`sampling`** 和 **`roots`**。

现在调用它，Python SDK 会直接甩你一个 `MCPDeprecationWarning`：

```
MCPDeprecationWarning: The logging capability is deprecated as of 2026-07-28 (SEP-2577).
```

**这件事本身值得记住：MCP 是个还在快速演进的协议。** 你在网上搜到的教程（尤其是讲 sampling 的那些）很可能已经过时了。

判断方法很实用：**跑一下，看有没有 DeprecationWarning。**

## 三、MCP Inspector：官方调试器

```bash
npx -y @modelcontextprotocol/inspector node lessons/05-debugging/good-server.js
```

（本轨道的 `package.json` 里配了 `npm run inspector`）

它能干什么：

- 列出并**手动调用**每一个工具 / 资源 / 提示词，不用写客户端代码
- 看到每一条收发的 JSON-RPC 原始报文
- 看 Server 的 stderr 输出
- 测 HTTP 传输的 Server（第 06 课）

> **写 Server 的正确节奏：先用 Inspector 手动点通，再去接客户端。**
>
> 一上来就在 Claude Code 里调，变量太多 —— 是 Server 的问题？配置的问题？还是模型没选中你的工具？分不清。

## 四、「Server 连不上」排查清单

| 症状/原因 | 怎么查 |
|---|---|
| **stdout 被污染** | Server 里有 `console.log` / `print` / 第三方库输出 → 全改 stderr |
| **路径不对** | 客户端配的相对路径，但它的工作目录不是你以为的那个 → **用绝对路径** |
| **命令不对** | 配了 `node server.js` 但 node 不在 PATH 里（GUI 应用的 PATH 和终端**不一样**）→ 写绝对路径 |
| **解释器不对** | Python 侧配了 `python server.py` 但那个 python 不是虚拟环境里的 → 写 `.venv/bin/python` |
| **依赖没装** | 先单独跑一次 Server，看会不会 `MODULE_NOT_FOUND` / `ImportError` |
| **启动就崩了** | 手动跑一次，看 stderr 有没有异常栈 |
| **环境变量缺失** | Server 需要 API key 但客户端没通过 `env` 传进去 |
| **版本不匹配** | 看 `initialize` 的返回，升级 SDK |

> **万能第一步：脱离客户端，直接手动跑一次 Server。**
>
> ```bash
> node server.js      # 应该安静地挂着（在等 stdin），不该立刻退出或报错
> ```

## 五、两条不用写代码的排查命令

**① 一行命令测握手：**

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}' | node lessons/05-debugging/good-server.js
```

能回一条 `initialize` 结果，说明 Server 本身是好的，问题在客户端配置那边。

**② 在 Claude Code 里看详细日志：**

```bash
claude --debug
```

再用 `/mcp` 查看每个 Server 的连接状态和错误。

## 六、⚠️ 一个 JS 侧的静默失效

写这一课时我自己踩到的：

```js
// ❌ capabilities 写进第一个参数 —— 不报错，但静默失效
new McpServer({ name: "good", version: "1.0.0", capabilities: { logging: {} } });

// ✅ McpServer 是两个参数：new McpServer(serverInfo, options)
new McpServer({ name: "good", version: "1.0.0" }, { capabilities: { logging: {} } });
```

错误写法完全不报错，直到你真的去用那个能力，才收到一句 `Server does not support logging`。**跟前面 stdout 那个坑一样：现象和原因离得很远。**

## 七、练习题 📝

1. 在 `good-server.js` 里加一句 `console.log("hi")`，跑第 1 步，看它从 ✅ 变成什么。
2. 把 `dirty-partial.js` 的 `process.stdout.write("处理中...")` 加上 `\n`，重跑 —— 一个换行符的差别。
3. 用 Inspector 打开第 03 课的 `server.js`，手动点一遍它的三个 prompt。
4. 故意把 Server 路径写错，看客户端报什么错。对照排查清单，你能几秒钟定位吗？
5. 给你自己的 Server 写一个 `--debug` 开关：打开时把每一次工具调用的参数和耗时打到 stderr。

---

👉 下一课：`npm run lesson -- mcp 06` / `python run.py 06` —— HTTP 传输：把 Server 从「本机子进程」变成「团队共用的服务」。
