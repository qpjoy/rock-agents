import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('docs/index.html');
const data=JSON.parse(html.match(/<script id="course-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
test('框架前基础路线连续，所有小节有时间与有效先修',()=>{
  const route=['start','basics','javascript','prompt','skills','agent-loop','agents'];
  for(let i=0;i<route.length-1;i++)assert.equal(data.pages.find(p=>p.id===route[i]).learning.next,route[i+1]);
  for(const page of data.pages){
    assert.ok(page.learning.stage);
    if(page.learning.prerequisite)assert.ok(data.pages.some(p=>p.id===page.learning.prerequisite));
    for(const heading of page.toc){assert.ok(heading.minutes[0]>0);assert.ok(heading.minutes[1]>=heading.minutes[0]);}
  }
  assert.ok(data.pages.find(p=>p.id==='skills').html.includes('SKILL.md'));
  assert.ok(html.includes('assistant-panel'));
});
test('全部系列课程都有独立章节、渲染正文、源码和图表数据',()=>{
  const lessons=data.pages.filter(p=>p.num);
  assert.equal(lessons.length,63);
  for(const p of lessons){assert.ok(p.html.includes('<h2'));assert.ok(p.visual.concepts.length>=3);assert.ok(p.visual.steps.length>=3);assert.ok(p.visual.question);assert.ok(data.sources[p.codePath]);assert.ok(p.command.startsWith(p.series));}
  assert.equal(new Set(data.pages.map(p=>p.id)).size,data.pages.length);
});
test('Markdown 的内部文档及源码链接指向站内有效内容',()=>{
  const ids=new Set(data.pages.map(p=>p.id));let count=0;
  for(const p of data.pages)for(const m of p.html.matchAll(/href="#([^"<>]+)"/g)){
    const params=new URLSearchParams(m[1].replaceAll('&amp;','&'));
    assert.ok(ids.has(params.get('page')),`${p.id}: ${m[1]}`);
    if(params.has('source'))assert.ok(Object.hasOwn(data.sources,params.get('source')));
    count++;
  }
  assert.ok(count>100);
});
test('单文件包含 Archify 产物且没有外部脚本或图片依赖',()=>{
  assert.ok(data.archify.includes('<svg'));
  assert.ok(data.licenses.archify.includes('Copyright (c) 2026 tt-a1i'));
  assert.ok(!/<script[^>]+src=/i.test(html));
  assert.ok(!/<link[^>]+href=/i.test(html));
  assert.ok(!/<img[^>]+src=/i.test(html));
  assert.ok(!html.includes('/* SITE_'));
});
test('仅打包明确的教材源码，不打包 .env 或生成的数据目录',()=>{
  assert.ok(Object.hasOwn(data.sources,'.env.example'));
  assert.ok(!Object.hasOwn(data.sources,'.env'));
  for(const key of Object.keys(data.sources)){assert.ok(!key.split('/').includes('data'));assert.ok(!key.includes('node_modules'));assert.ok(!key.includes('..'));}
});
test('保留的 Archify 生成记录与实际源文件、产物一致',()=>{
  const receipt=JSON.parse(read('docs/diagrams/generation.json'));
  const hash=p=>createHash('sha256').update(fs.readFileSync(new URL('../docs/diagrams/'+p,import.meta.url))).digest('hex');
  assert.equal(hash(receipt.input),receipt.inputSha256);assert.equal(hash(receipt.output),receipt.outputSha256);
  assert.equal(receipt.validation.checksPassed,9);
});
