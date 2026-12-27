// 本地预览学习手册。npm run site 会先构建；docs/index.html 也可离线打开。
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createAssistantHandler } from './study-assistant.js';
import { createCoachHandler } from './day-coach.js';
import { samplePath } from './document-qc.js';

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs");
const root = path.dirname(docs);
const port = Number(process.env.LEARNING_PORT || 4399);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('LEARNING_PORT 必须是 1024–65535 的整数。');
const assistant = createAssistantHandler();
const coach = createCoachHandler();
const publicDocs = new Set(['index.html', 'stock-lab.html', 'interview.html', 'agent-day.html', 'agent-day.md',
  'coach.html', 'sprint.html', 'agent-day/sprint.css','agent-day/sprint.js', 'agent-100.md', 'fde-20.md', 'document-qc.zip', 'agent-day/project.js',
  'agent-day/coach.css', 'agent-day/coach.js']);

createServer((req, res) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (req.url?.startsWith('/api/coach')) { void coach(req, res); return; }
  if (req.url?.startsWith('/api/assistant')) { void assistant(req, res); return; }
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const sample = samplePath(pathname);
    if (sample) {
      const body = readFileSync(sample);
      res.writeHead(200, {'content-type':sample.endsWith('.pdf') ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
      return res.end(body);
    }
    const file = pathname === "/" ? "index.html" : pathname.slice(1);
    const sitePage = publicDocs.has(file);
    const target = sitePage ? path.join(docs, file) : path.resolve(root, file);
    const allowed = sitePage || file === "docs/teaching-guide.md" || file === "README.md" || /^(00_start|01_foundations|02_agents|03_retrieval|04_mcp|05_advanced)\/(?:[\w-]+\/)*README\.md$/.test(file);
    if (!allowed || !target.startsWith(root + path.sep)) throw new Error("Not public");
    const body = readFileSync(target);
    const mime = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.zip':'application/zip'};
    const type = (mime[path.extname(file)] || 'text/plain')+'; charset=utf-8';
    if (file === 'coach.html' || file === 'sprint.html') res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    res.writeHead(200, { "content-type": type });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("Not Found");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`\n🗺️  知识图谱已启动：http://localhost:${port}\n   （Ctrl+C 退出）\n`);
  console.log(`Agent 一日陪练  http://localhost:${port}/coach.html`);
  console.log(`FDE 面试陪练  http://localhost:${port}/coach.html?set=fde`);
  console.log(`质检项目实操  http://localhost:${port}/coach.html?set=project`);
});
