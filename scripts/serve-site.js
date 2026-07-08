// scripts/serve-site.js —— 本地预览知识图谱站：npm run site
// （docs/index.html 是单文件站点，直接双击打开也行，这里只是更方便）
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs");
const port = 4399;

createServer((req, res) => {
  const file = req.url === "/" || req.url.startsWith("/?") ? "index.html" : req.url.slice(1).split("?")[0];
  try {
    const body = readFileSync(path.join(docs, file));
    const type = file.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain; charset=utf-8";
    res.writeHead(200, { "content-type": type });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("Not Found");
  }
}).listen(port, () => {
  console.log(`\n🗺️  知识图谱已启动：http://localhost:${port}\n   （Ctrl+C 退出）\n`);
});
