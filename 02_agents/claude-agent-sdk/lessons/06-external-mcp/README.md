# 第 06 课 · 外部 MCP 服务器：即插即用别人的能力 🔌

> **阅读入口**：[统一起步与凭证](../../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- claude 06`。先看输入和输出，再读原理与源码。


> 🧰 阶段二 · 工具与权限 ｜ 预计 25 分钟 ｜ `npm run lesson -- claude 06` / `python run.py 06`

第 05 课你把**自己的函数**变成了工具。这一课，你**接入别人写好的**能力 —— 浏览器、数据库、GitHub…… 一行配置即插即用。

## 你将学会

- 用 `command` + `args` 连接一个**外部** MCP 服务器（作为子进程拉起）
- 三种工具来源的区别
- 用 `mcp__<server>__*` 放行外部工具

## 一、三种工具，分别从哪来？

| 来源 | 谁实现的 | 怎么用 | 例子 |
|---|---|---|---|
| **内置工具**（第 04 课） | SDK 自带 | 直接列进 `allowedTools` | `Read` / `Write` / `Bash` / `WebSearch` |
| **自定义工具**（第 05 课） | 你，进程内函数 | `createSdkMcpServer` | `place_order` |
| **外部 MCP**（本课） | 第三方，独立进程 | `mcpServers` 里配 `command`+`args` | 浏览器 / 数据库 / GitHub / 文件系统 |

## 二、连接一个外部 MCP（本课用最轻量的「文件系统」服务器）

`mcpServers` 里给每个服务器起个 key，配上启动命令。SDK 会把它作为**子进程**拉起，通过 MCP 协议和它对话：

```js
options: {
  mcpServers: {
    fs: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/你的/目录"] },
  },
  allowedTools: ["mcp__fs__*"],   // 通配符放行该服务器的所有工具
}
```

> ⏳ 第一次运行，`npx` 会下载这个小包，**需要联网**，稍等片刻。

## 三、进阶：给 Agent 装上一个真浏览器 🕹️

把上面的 `mcpServers` 换成 **Playwright**，Agent 就能真的开浏览器、点页面、读内容：

```js
mcpServers: {
  playwright: { command: "npx", args: ["-y", "@playwright/mcp@latest"] },
},
allowedTools: ["mcp__playwright__*"],
// prompt 换成：「打开 https://example.com，用一句话告诉我页面标题和主要内容」
```

> ⚠️ Playwright 第一次会**下载浏览器内核**（约一两分钟、需联网）。所以本课默认用更轻的文件系统服务器，跑通概念后你再换浏览器玩。

## 四、内置已有 Read/Write，为什么还要文件系统 MCP？

好问题。本课只是拿**最轻量**的服务器演示「怎么接外部 MCP」这件事本身。外部 MCP 的真正价值，是接入 **SDK 没有的能力** —— 浏览器、数据库、GitHub、你公司的内部系统…… [MCP 生态](https://github.com/modelcontextprotocol/servers)有几百个现成服务器，都能这样一行接进来。

## 五、练习题 📝

1. 把服务器换成 **Playwright**，让 Agent 打开一个网页并总结内容。
2. **同时**挂两个 MCP 服务器（`fs` + `playwright`），看 Agent 怎么混着用。
3. 想一想：你手头哪个系统，能包成 MCP 给 Agent 用？

---

👉 下一课：`npm run lesson -- claude 07` —— 用 Hooks 在每次工具调用前后插一脚：审计、拦截危险操作。
