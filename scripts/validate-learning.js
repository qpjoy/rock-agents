// 检查目录迁移：本地文档链接、相对模块路径、JS 语法。
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
function walk(dir) {
  return readdirSync(dir, {withFileTypes:true}).flatMap(e => ['node_modules','.git','.claude','.tmp','.venv','__pycache__'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(dir,e.name)) : [path.join(dir,e.name)]);
}
let count = 0;
const errors=[];
for (const file of walk(root)) {
  if (!/\.(js|md|html)$/.test(file)) continue;
  const source=readFileSync(file,'utf8');
  // HTML 内的 JSON 包含展示用源码；其相对 import 应按原文件检查，不能相对 docs 重算。
  const links=file.endsWith('.md') ? [...source.matchAll(/\]\(([^\s)]+)\)/g)].map(m=>m[1]) : file.endsWith('.js') ? [...source.matchAll(/(?:from\s*|import\s*\(?\s*)["'](\.[^"']+)["']/g)].map(m=>m[1]) : [];
  for(const link of links) {
    if (/^(?:[a-z]+:|#|\/)/i.test(link) || link.includes('${')) continue;
    const target=link.split('#')[0];
    if(!existsSync(path.resolve(path.dirname(file),target))) errors.push(`${path.relative(root,file)} → ${link}`);
  }
  if(file.endsWith('.js')) {
    count++;
    const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
    if(result.status!==0)errors.push(result.stderr || String(result.error));
  }
  if(file.endsWith('.html')) for(const match of source.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    const result=spawnSync(process.execPath,['--check','--input-type=module'],{input:match[1],encoding:'utf8'});
    if(result.status!==0) errors.push(result.stderr);
  }
}
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}
else console.log(`通过：${count} 个 JavaScript 文件语法、内联页面脚本、相对模块路径和本地文档链接。`);
