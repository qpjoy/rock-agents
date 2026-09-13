// 本地预览学习手册。npm run site 会先构建；docs/index.html 也可离线打开。
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createAssistantHandler } from './study-assistant.js';

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs");
const root = path.dirname(docs);
const port = Number(process.env.LEARNING_PORT || 4399);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('LEARNING_PORT 必须是 1024–65535 的整数。');
const assistant = createAssistantHandler();

createServer((req, res) => {
  if (req.url?.startsWith('/api/assistant')) { void assistant(req, res); return; }
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const file = pathname === "/" ? "index.html" : pathname.slice(1);
    const target = file === "index.html" ? path.join(docs, file) : path.resolve(root, file);
    const allowed = file === "index.html" || file === "docs/teaching-guide.md" || file === "README.md" || /^(00_start|01_foundations|02_agents|03_retrieval|04_mcp|05_advanced)\/(?:[\w-]+\/)*README\.md$/.test(file);
    if (!allowed || !target.startsWith(root + path.sep)) throw new Error("Not public");
    const body = readFileSync(target);
    const type = file.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain; charset=utf-8";
    res.writeHead(200, { "content-type": type });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("Not Found");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`\n🗺️  知识图谱已启动：http://localhost:${port}\n   （Ctrl+C 退出）\n`);
});
