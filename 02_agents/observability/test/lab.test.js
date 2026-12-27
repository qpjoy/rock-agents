import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { destination, root } from "../lib/config.js";
import { metrics, regression } from "../lib/report.js";
import { realForecast } from "../lib/agent.js";
import { evaluate } from "../lib/evaluate.js";
import { askModel } from "../lib/model.js";

for (const key of ["LANGCHAIN_TRACING","LANGCHAIN_TRACING_V2","LANGSMITH_TRACING","LANGSMITH_TRACING_V2"]) delete process.env[key];
const { collect, setup } = await import("../lib/telemetry.js");
const { checkBatch, readSession, verifyRemote } = await import("../lib/verify.js");
const ids = ["normal","slow","wrong-day","timeout"];
let runtime, batch;
before(async () => {
  runtime = setup(null,"training");
  batch = await collect(runtime,ids,["v1","v2"]);
});
after(async () => runtime?.close());

test("两版同题，技术错误和业务错误各自统计", () => {
  checkBatch(batch);
  assert.deepEqual(regression(batch,ids), { v1: ["wrong-day"], v2: [] });
  assert.equal(batch.rows.length,44);
  assert.equal(new Set(batch.rows.map(r => r.type)).size,6);
  const rows = metrics(batch).slice(0,4);
  assert.deepEqual(rows.map(r=>r.steps),[6,6,6,4]);
  assert.equal(rows[1].weatherMs >= 1150,true);
  assert.equal(rows[2].errors,0);
  assert.equal(rows[2].evidenceDay,"今天");
  assert.equal(rows[3].errors,1);
  assert.equal(rows[3].score,1);
  assert.equal(rows.reduce((sum,s)=>sum+s.tokens,0),360);
  assert.equal(rows.reduce((sum,s)=>sum+Math.round(s.usd*1e6),0),420);
});

test("日期或概率不符，即便伞的建议碰巧正确也要失败", () => {
  const job={city:"杭州",day:"明天",id:"normal"};
  const correct=batch.turns[0].answer;
  assert.equal(evaluate(job,{...correct,day:"今天"}),0);
  assert.equal(evaluate(job,{...correct,rain:90}),0);
  assert.equal(evaluate(job,correct),1);
});

test("在线数据缺失不能伪装成无雨",async()=>{
  const fake=values=>async()=>Response.json({daily:{time:["2026-01-01","2026-01-02"],precipitation_probability_max:values}});
  assert.equal((await realForecast([30,120],fake([0,90])))[0].rain,0);
  await assert.rejects(realForecast([30,120],fake([null,90])));
});

test("漏记、串号、重复、价格缺失和同数量换题都能发现", () => {
  for (const change of [
    steps=>steps.pop(),
    steps=>steps[0].sessionId = "wrong",
    steps=>steps[0].parent = steps[0].id,
    steps=>steps[0] = steps[1],
    steps=>delete steps.find(r=>r.type==="GENERATION").usd,
    steps=>steps[0].environment = "wrong",
    steps=>steps.find(r=>r.level==="ERROR").level = "DEFAULT"
  ]) {
    const copy = structuredClone(batch);
    change(copy.rows);
    assert.throws(()=>checkBatch(copy));
  }
  const copy = structuredClone(batch);
  copy.turns[0].id = "timeout";
  assert.throws(()=>regression(copy,ids),/缺题/);
});

test("读取所有页，即使首个空页仍有游标", async () => {
  let counter=0;
  const client={api:{observations:{getMany: async ({cursor}) => {
    counter++;
    return cursor ? {data:[{id:"hit"}],meta:{}} : {data:[],meta:{cursor:"next"}};
  }}}};
  assert.equal((await readSession(client,"lab"))[0].id,"hit");
  assert.equal(counter,2);
  await assert.rejects(readSession(client),/必须提供/);
});

test("查回相同分数值但挂错根节点也要失败", async () => {
  const copy=structuredClone(batch);
  const scores=copy.turns.map((t,i)=>{
    t.scoreId = "score-" + i;
    return {id:t.scoreId,name:"weather-correct",environment:copy.environment,value:t.score,
      subject:{kind:"observation",traceId:t.traceId,id:t.rootId}};
  });
  const rows=copy.rows.map(r=>({...r, parentObservationId:r.parent,usageDetails:{total:r.tokens},totalCost:r.usd}));
  const client={api:{
    observations:{getMany:async()=>({data:rows,meta:{}})},
    scoresV3:{getManyV3:async()=>({data:scores})}
  }};
  await verifyRemote(client,copy,1);
  [scores[0].subject.id,scores[1].subject.id]=[scores[1].subject.id,scores[0].subject.id];
  await assert.rejects(verifyRemote(client,copy,1),/Score/);
  client.api.observations.getMany=async()=>{throw Object.assign(new Error("sensitive"),{statusCode:401});};
  await assert.rejects(verifyRemote(client,copy,1),err=>/401/.test(err.message)&&!err.message.includes("sensitive"));
});

test("未明确指定项目不外发，地址必须是受支持的站点根地址", () => {
  const env={LANGFUSE_BASE_URL:"https://example.org",LANGFUSE_PUBLIC_KEY:"fake",LANGFUSE_SECRET_KEY:"fake"};
  assert.equal(destination("offline",env),null);
  assert.throws(()=>destination("external",{}));
  assert.equal(destination("external",env).baseUrl,"https://example.org");
  for (const url of ["http://example.org","https://example.org/api","https://name@example.org"]) {
    assert.throws(()=>destination("external",{...env,LANGFUSE_BASE_URL:url}));
  }
});

test("真实模型适配器用假响应核验字段、空用量和错误脱敏", async t => {
  for (const [key,value] of Object.entries({BASE_URL:"https://example.org/v1",MODEL_NAME:"sample",API_KEY:"dummy",WEATHER_LIVE_ENABLED:"true"})){
    const old = process.env[key];
    process.env[key]=value;
    t.after(()=>{ if(old===undefined) delete process.env[key]; else process.env[key]=old; });
  }
  const fake = (content,usage) => async (url,init) => {
    assert.equal(url.pathname,"/v1/chat/completions");
    assert.ok(!init.body.includes("dummy"));
    return Response.json({choices:[{message:{content}}],usage});
  };
  const answer=await askModel({},fake("建议带伞",{prompt_tokens:8,completion_tokens:2}));
  assert.deepEqual(answer.usage,{input:8,output:2,total:10});
  assert.equal((await askModel({},fake("建议带伞"))).usage,undefined);
  await assert.rejects(askModel({},fake("越权")),/拒绝/);
  await assert.rejects(askModel({},async()=>new Response("dummy",{status:403})), /^Error: 模型请求失败 403$/);
});

test("第 4 课禁止主动发起模型请求，两个目的地不能混用", () => {
  for (const args of [["04","--live"],["03","--local","--external"],["03","--case","unknown"],["05","--case","normal"]]) {
    const result=spawnSync(process.execPath,["lab.js",...args],{cwd:root,encoding:"utf8"});
    assert.equal(result.status,1);
    assert.match(result.stderr,/实验失败/);
  }
});

test("镜像锁定，只有单入口网关发布一个端口", () => {
  const yaml = readFileSync(root+"compose.yaml","utf8");
  assert.equal((yaml.match(/image: .*@sha256:[0-9a-f]{64}/g)??[]).length,7);
  assert.equal((yaml.match(/ports:/g)??[]).length,1);
  assert.match(yaml,/ROCK_BIND/);
  assert.doesNotMatch(yaml,/:5432:5432|:6379:6379|:8123:8123/);
});

test("独立部署包的 npm 课程命令和 Bash 使用同一份部署脚本", () => {
  const run = (command, args) => spawnSync(command, args, {cwd:root,encoding:"utf8"});
  const direct = run("bash", ["deploy.sh","help"]);
  const lesson = run("npm", ["--silent","run","lesson","--","observe","02","help"]);
  assert.equal(direct.status,0);
  assert.equal(lesson.status,0,lesson.stderr);
  assert.equal(lesson.stdout,direct.stdout);
  assert.match(lesson.stdout,/bash deploy\.sh reload/);
  assert.equal(run("node", ["stack.js","--lesson","observe","03","help"]).status,1);
});

test("只允许选定城市和场景，拒绝任意上游地址", async ()=>{
  await assert.rejects(collect(runtime,["normal"],["v2"],{city:"https://example.org"}),/无效/);
  await assert.rejects(collect(runtime,["other"],["v2"]),/无效/);
});

test("受保护的实验页要求独立凭证，健康检查不读取凭证",async()=>{
  const {createAgentServer}=await import("../lib/server.js");
  const server=createAgentServer(runtime,"test-only");
  async function request(url,authorization) {
    return new Promise(resolve=>{
      const res={setHeader(){},writeHead(code){this.code=code;},end(){resolve(this.code);}};
      server.emit("request",{method:"GET",url,headers:{authorization}},res);
    });
  }
  assert.equal(await request("/weather/health"),200);
  assert.equal(await request("/weather/"),401);
  const header="Basic "+Buffer.from("lab:test-only").toString("base64");
  assert.equal(await request("/weather/",header),200);
  assert.equal(await request("/weather/../data/weather/stack.env",header),404);
});
