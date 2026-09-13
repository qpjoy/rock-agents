import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../lib/load-env.js";
const root = fileURLToPath(new URL("../", import.meta.url));
const run = args => spawnSync(process.execPath,[path.join(root,"scripts/run.js"),...args],{encoding:"utf8",timeout:15000});

test("统一配置支持引号、注释与环境变量优先，不覆盖已有空值",()=>{
  const dir=mkdtempSync(path.join(tmpdir(),"rock-config-"));
  const file=path.join(dir,"fixture.env");
  try {
    writeFileSync(file,'KEEP=file\nEMPTY=file\nPLAIN=value # note\nQUOTED="value#part"\nexport SINGLE=\'hello world\'\n');
    const env={KEEP:"system",EMPTY:""}; loadEnv(file,env);
    assert.deepEqual(env,{KEEP:"system",EMPTY:"",PLAIN:"value",QUOTED:"value#part",SINGLE:"hello world"});
  } finally { unlinkSync(file); rmdirSync(dir); }
});
test("搜索与 Claude 加载器从任意工作目录定位根配置",()=>{
  for(const relative of ['lib/env.js','03_retrieval/search/lib/env.js','02_agents/claude-agent-sdk/lib/env.js']) {
    const module=new URL('../'+relative,import.meta.url).href;
    const script=`import ${JSON.stringify(module)}; if(process.env.ROCK_CONFIG_TEST !== 'system') process.exit(1);`;
    const result=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:tmpdir(),env:{...process.env,ROCK_CONFIG_TEST:'system'},encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
  }
});
test("所有系列可列出课程，未知系列和课号返回失败",()=>{
  for(const track of ['langchain','claude','search','mcp']) {
    const result=run([track]); assert.equal(result.status,0,result.stderr); assert.match(result.stdout,/00-/);
  }
  assert.equal(run(['unknown']).status,1);
  assert.equal(run(['langchain','99']).status,1);
});
test("图书馆体验能回答有依据的问题，并对缺少资料的情况明确拒答",()=>{
  const found=run(['basics']); assert.equal(found.status,0,found.stderr); assert.match(found.stdout,/最多借 3 本/);
  const missing=run(['basics','可以带宠物吗']); assert.equal(missing.status,0,missing.stderr); assert.match(missing.stdout,/现有资料没有答案/);
  assert.ok(!found.stdout.includes('\u001b['),'管道输出应当没有 ANSI 颜色');
});
test("编排体验的预算分支与旧数字入口正常",()=>{
  const normal=run(['advanced']); assert.equal(normal.status,0,normal.stderr); assert.match(normal.stdout,/等待老师审批/);
  const over=run(['advanced','--over-budget']); assert.equal(over.status,0,over.stderr); assert.match(over.stdout,/退回修改/);
  assert.equal(run(['00']).status,0);
});
