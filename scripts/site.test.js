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
  assert.equal(lessons.length,100);
  for(const p of lessons){assert.ok(p.html.includes('<h2'));assert.ok(p.visual.concepts.length>=3);assert.ok(p.visual.steps.length>=3);assert.ok(p.visual.question);assert.ok(data.sources[p.codePath]);assert.ok(p.command.startsWith(p.series));}
  assert.equal(new Set(data.pages.map(p=>p.id)).size,data.pages.length);
});
test('观测课从 01 编号，先验收上报再分析，部署密钥不进入学习站',()=>{
  const lessons=data.pages.filter(p=>p.series==='observe'&&p.num);
  assert.deepEqual(lessons.map(p=>p.num),['01','02','03','04','05']);
  for (const [i,p] of lessons.entries()) {
    assert.equal(p.learning.prerequisite,i ? lessons[i-1].id : 'scratch-14');
    assert.ok(p.assessment.exam && p.html.includes('动手改一处'));
  }
  assert.ok(lessons[2].visual.concepts.includes('Observation'));
  assert.ok(data.pages.find(p=>p.id==='observe-server')?.html.includes('bash deploy.sh up'));
  assert.ok(data.sources['02_agents/observability/deploy.sh']);
  assert.ok(data.sources['02_agents/observability/.env.example'].includes('WEATHER_LIVE_ENABLED'));
  assert.ok(data.sources['02_agents/observability/ui/index.html'].includes('真实模型'));
  assert.ok(!Object.keys(data.sources).some(name=>name.endsWith('.env')));
  assert.ok(lessons[0].visual.scenario.includes('杭州'));
  assert.ok(lessons[3].html.includes('select-day'));
  assert.ok(data.sources['02_agents/observability/compose.yaml']);
  assert.doesNotMatch(html,/ROCK_(PASSWORD|SK|ENCRYPTION)=[a-z0-9-]{30}/i);
});
test('企业采购助手按 00–04 衔接，每课可运行并有对应练习',()=>{
  const lessons=data.pages.filter(p=>p.series==='enterprise'&&p.num);
  assert.deepEqual(lessons.map(p=>p.num),['00','01','02','03','04']);
  for(const [i,page] of lessons.entries()){
    assert.equal(page.command,'enterprise '+page.num);
    assert.equal(page.learning.prerequisite,i ? lessons[i-1].id : 'agent-loop');
    assert.ok(page.assessment.exam.question);
    assert.ok(page.toc.some(section=>section.text==='动手改一处'));
  }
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

test('面试练习含独立口述、追问、换题和能回查的源码',async()=>{
  const {buildInterview}=await import('./build-interview.js');
  const page=read('docs/interview.html');
  const ids=new Set(data.pages.map(item=>item.id));
  assert.ok(html.includes('href="interview.html"'));
  assert.equal(page,buildInterview(read,data.sources,ids),'请运行 npm run site:build');
  assert.doesNotMatch(page,/<script[^>]+src=|<link[^>]+href=|<img[^>]+src=/i);
  const questions=JSON.parse(page.match(/<script type="application\/json" id="questions">([\s\S]*?)<\/script>/)[1]);
  assert.equal(questions.length,12);
  assert.equal(new Set(questions.map(q=>q.id)).size,12);
  for(const q of questions){
    assert.ok(q.answer && q.story.length===3 && q.cue.length===3 && q.proof.length===2);
    assert.ok(q.steps.length>=3 && q.follow.length===5 && q.follow.every(([ask,answer])=>ask && answer));
    const [prompt,options,correct,reason,hint]=q.test;
    assert.ok(prompt && new Set(options).size===3 && options[correct] && reason && hint);
    assert.ok(q.flip.length===3 && q.flip.every(Boolean) && q.flip[0]!==prompt);
    assert.ok(q.code.length>=2 && q.refs.every(([title,url])=>title && url.startsWith('https://')));
    for(const {page,file,line,excerpt} of q.code){
      assert.ok(ids.has(page) && Object.hasOwn(data.sources,file));
      assert.deepEqual(excerpt,read(file).split('\n').slice(line-1,line-1+excerpt.length));
    }
  }
});
