# 第 08 课 · 三端接入：Claude Code / Agent SDK / LangChain 🔗

> **阅读入口**：[统一起步与凭证](../../../00_start/README.md)。从仓库根目录运行 `npm run lesson -- mcp 08`。先看输入和输出，再读原理与源码。


> 🚀 阶段三 · 上线 ｜ 预计 25 分钟 ｜ `npm run lesson -- mcp 08` / `python run.py 08`

本课不只是贴配置 —— 它会**生成**配置，然后**按配置真的启动一次**，验证你写对了没。

## 你将学会

- 三个客户端各自怎么配，工具在模型眼里叫什么
- `.mcp.json` 的三种作用域
- Agent SDK 那个最容易漏的 `allowedTools`
- 三端通用的四条注意事项

## 一、Server 不认识客户端

你写的 Server 不认识 Claude Code，也不认识 LangChain。**它只会说 MCP。**

所以"接入"这件事，本质上只是换一种写配置的方式：

| 客户端 | 配置在哪 | 工具在模型眼里叫什么 |
|---|---|---|
| **Claude Code** | `.mcp.json` / `claude mcp add` | `mcp__<server>__<tool>` |
| **Claude Agent SDK** | `options.mcpServers` | `mcp__<server>__<tool>` |
| **LangChain** | `MultiServerMCPClient` | **原名**（要自己防重名） |

## 二、Claude Code：`.mcp.json`

```json
{
  "mcpServers": {
    "rock-notes": {
      "command": "/usr/local/bin/node",
      "args": ["/abs/path/to/server.js"],
      "env": {}
    }
  }
}
```

放在项目根目录的 `.mcp.json` 会被 Claude Code **自动发现**，可以进 git 跟团队共享。

也可以用 CLI：

```bash
claude mcp add rock-notes -- node /abs/path/to/server.js
```

三种作用域：

| `--scope` | 存哪 | 谁能用 |
|---|---|---|
| `local`（默认） | 用户级配置，只对当前项目 | 只有你 |
| `project` | 项目根目录的 `.mcp.json` | **团队共享，可进 git** |
| `user` | 用户级配置，所有项目 | 只有你，但到处都能用 |

### Python 侧头号坑：解释器写错了

```json
"command": "python"                              // ❌ 系统 python，没装 mcp，ImportError
"command": "/abs/path/mcp/.venv/bin/python"      // ✅
```

Claude Code 的 PATH 和你终端里的 PATH **不一样**（GUI 应用尤其如此）。**永远写绝对路径。**

## 三、先验证，再接入

「配置写完了但连不上」是最常见的情况。与其去客户端里试，不如在本地先验一遍 —— 本课第 3 步就在干这件事：

```
✅ 配置有效！按它启动成功。
   工具 1 个：add_note
   资源 1 个，提示词 3 个

在 Claude Code 里，这些会变成：
   工具     mcp__rock-notes__add_note
   斜杠命令 /mcp__rock-notes__weekly-report
   @ 提及   notes://all
```

**别拿客户端当调试器。** 客户端里变量太多：是 Server 挂了？配置错了？还是模型压根没选中你的工具？分不清。

## 四、Claude Agent SDK

<table>
<tr><th>JavaScript</th><th>Python</th></tr>
<tr><td>

```js
for await (const msg of query({
  prompt: "帮我记一下明天三点开会",
  options: {
    mcpServers: {
      "rock-notes": { command: "node", args: ["/abs/server.js"] },
    },
    allowedTools: ["mcp__rock-notes__*"],   // ⚠️
  },
})) { }
```

</td><td>

```python
async for msg in query(
    prompt="帮我记一下明天三点开会",
    options=ClaudeAgentOptions(
        mcp_servers={
            "rock-notes": {"command": "python", "args": ["/abs/server.py"]},
        },
        allowed_tools=["mcp__rock-notes__*"],   # ⚠️
    ),
): ...
```

</td></tr>
</table>

> ⚠️ **`allowedTools` / `allowed_tools` 那行最容易漏。** SDK 默认不放行 MCP 工具，症状是"**模型说它没有这个工具**"，而不是报错 —— 又一个现象和原因隔很远的坑。

命名注意：Agent SDK 的 Python 侧是 snake_case（`mcp_servers` / `allowed_tools`），JS 侧是驼峰。本仓库的 [claude-agent-sdk/ 轨道](../../../02_agents/claude-agent-sdk/README.md) 专门讲这个。

## 五、LangChain

```js
const client = new MultiServerMCPClient({
  mcpServers: {
    "rock-notes": { transport: "stdio", command: "node", args: ["/abs/server.js"] },
  },
});
const tools = await client.getTools();          // 变成 LangChain 工具
const agent = createAgent({ model, tools });    // 和自己写的工具完全平等
await client.close();
```

**注意：LangChain 这边工具保留原名，不自动加 `mcp__` 前缀。** 接多个 Server 时同名工具会撞车（[第 04 课](../04-write-client/README.md)那个坑），这里要你自己防。

👉 完整可跑版本在 LangChain 轨道的 [第 23 课](../../../02_agents/langchain/lessons/23-mcp/README.md)。

## 六、三端通用的四条注意事项

| | |
|---|---|
| **绝对路径 + 绝对解释器** | 客户端的工作目录、PATH 都可能和你的终端不一样 |
| **密钥走 `env`** | 别把 API key 写进 Server 代码。配置里用 `env` 传，Server 里读环境变量 |
| **工具名带领域** | 别叫 `search` / `get` / `list`。三个 Server 都有 `search` 时，模型会选错 |
| **先验后接** | 永远先用 Inspector 或本课第 3 步验一遍，再去客户端里配 |

## 七、练习题 📝

1. 真的把第 09 课的毕业设计 Server 加进你的 Claude Code，然后对它说「帮我记一下今天学了 MCP」。
2. 用 `--scope user` 加一次，验证在别的项目目录下也能用。
3. 故意把 `command` 写成 `"python"`（不带路径），看 Claude Code 报什么错，再用 `claude --debug` 定位。
4. 给 Server 加一个需要 API key 的工具，通过配置里的 `env` 传进去，验证 Server 里 `process.env` / `os.environ` 读得到。
5. 同时接入两个 Server，都有一个叫 `search` 的工具，观察 Claude Code 里它们分别叫什么。

---

👉 下一课：`npm run lesson -- mcp 09` / `python run.py 09` —— 毕业设计：把前 8 课合体成一个真能用的 Server。
