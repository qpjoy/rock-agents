import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { caseStudies } from '../docs/case-studies.js';
const run=(source,args=[])=>spawnSync(process.execPath,[fileURLToPath(new URL('../'+source,import.meta.url)),...args],{encoding:'utf8',timeout:10000,env:{...process.env,NO_COLOR:'1'}});
const last=variant=>variant.frames.at(-1).output;
test('六个场景包含明确边界、来源和完整的步骤数据，已嵌入离线站',()=>{
  assert.equal(Object.keys(caseStudies).length,6);
  const html=fs.readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
  const data=JSON.parse(html.match(/<script id="course-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(data.caseStudies,caseStudies);
  for(const [id,study] of Object.entries(caseStudies)){
    assert.ok(data.pages.some(p=>p.id===id));assert.ok(data.sources[study.source]);assert.ok(study.boundary&&study.review);
    for(const variant of study.variants)for(const frame of variant.frames){assert.ok(frame.actor&&frame.action&&frame.title);assert.notEqual(frame.input,undefined);assert.notEqual(frame.output,undefined);}
  }
});
test('早餐图解与 demo 对预算的判断一致，变预算不改变总价',()=>{
  caseStudies.javascript.variants.forEach((variant,index)=>{
    const result=run(caseStudies.javascript.source,index?['--over-budget']:[]);
    assert.equal(result.status,0,result.stderr);assert.ok(result.stdout.includes(last(variant)));
    assert.equal(variant.frames[1].output,18);
  });
});
test('图书馆命中、无资料和同义问法均与关键词程序一致',()=>{
  for(const variant of caseStudies.basics.variants){
    const result=run(caseStudies.basics.source,[variant.frames[0].input]);
    assert.equal(result.status,0,result.stderr);assert.ok(result.stdout.includes(last(variant)));
  }
});
test('Skill 三种路径不会自动发送；参数错误时工具停止且非零退出',()=>{
  const skill=caseStudies.skills;
  for(const [index,args] of [[],['--complete'],['问天气']].entries()){
    const result=run(skill.source,args);assert.equal(result.status,0,result.stderr);
    assert.ok(result.stdout.includes(last(skill.variants[index])));
    if(index===0)assert.ok(result.stdout.includes('地点：待确认'));
    if(index===1)assert.ok(result.stdout.includes('地点：图书馆'));
  }
  const tool=caseStudies['agent-loop'];const good=run(tool.source),bad=run(tool.source,['--invalid']);
  assert.equal(good.status,0);assert.ok(good.stdout.includes(tool.variants[0].frames[3].output));
  assert.equal(bad.status,1);assert.ok(bad.stdout.includes(last(tool.variants[1])));assert.ok(!bad.stdout.includes('程序计算，结果交回'));
});
test('春游图解最终状态与实际预算分支一致，未画出自动批准',()=>{
  for(const [index,variant] of caseStudies.advanced.variants.entries()){
    const result=run(caseStudies.advanced.source,index?['--over-budget']:[]);assert.equal(result.status,0);
    const state=last(variant);assert.equal(state.cost,state.students*state.perPerson);assert.ok(result.stdout.includes(state.status));assert.ok(result.stdout.includes(`cost: ${state.cost}`));
    assert.ok(!['已批准','已完成'].includes(state.status));
  }
});
test('提示词图解仅演示输入，默认 demo 不调用模型',()=>{
  const result=run(caseStudies.prompt.source);assert.equal(result.status,0);assert.ok(result.stdout.includes('离线预览：只展示输入，没有调用模型'));
  const preview=JSON.parse(result.stdout.slice(0,result.stdout.lastIndexOf('}')+1));
  assert.equal(preview.messages[0].content,caseStudies.prompt.variants[0].frames[1].input.system);
  assert.equal(preview.messages[1].content,caseStudies.prompt.variants[0].frames[1].input.user);
});
