// lib/mcpclient.js —— 一个极简的「连上某个 Server 脚本」助手
// 课程里反复要做同一件事：把某个 server.js 作为子进程拉起来并连上它。
// 第 04 课会把这层拆开，手写握手的每一步；在那之前先用这个省点篇幅。
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

/**
 * 连接一个本地 MCP Server 脚本（以子进程方式拉起）。
 * @param {string} serverPath server.js 的绝对路径
 * @param {{name?: string}} [opts]
 * @returns {Promise<Client>} 记得用完 await client.close()
 */
export async function connectToServer(serverPath, opts = {}) {
  const client = new Client({ name: opts.name ?? "rock-mcp-lesson", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
      // Server 的 stderr 直接透到我们的终端 —— 这样它打的日志你能看见（第 05 课重点）
      stderr: "inherit",
    }),
  );
  return client;
}

/** 把 callTool 的返回压成一段纯文本，方便打印 */
export function textOf(result) {
  return (result.content ?? [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
}
