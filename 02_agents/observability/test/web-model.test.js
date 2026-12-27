import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { modelInfo } from "../lib/model.js";
import { createAgentServer } from "../lib/server.js";
import { setup } from "../lib/telemetry.js";

const env = { BASE_URL:"https://example.org/v1", API_KEY:"test-only-secret", MODEL_NAME:"test/chat-1" };
test("模型能力只暴露已校验的名称，关闭开关、占位密钥和错误端点不可用",()=>{
  assert.deepEqual(modelInfo(env),{enabled:true,model:env.MODEL_NAME});
  for (const bad of [{API_KEY:""},{API_KEY:"sk-xxxx"},{WEATHER_LIVE_ENABLED:"false"},{MODEL_NAME:env.API_KEY},
    {BASE_URL:"http://example.org"},{BASE_URL:"https://key@example.org"},{BASE_URL:"https://example.org/?token=secret"}]) {
    assert.equal(modelInfo({...env,...bad}).enabled,false);
  }
});

async function listen(server, t) {
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  return "http://127.0.0.1:"+server.address().port;
}

test("网页两种模式共用链路，模型失败要有记录，模拟和天气超时不调用模型",async t=>{
  const requests=[];
  let behavior="ok";
  const base=await listen(createServer(async(req,res)=>{
    let raw="";
    for await (const chunk of req) raw+=chunk;
    requests.push({url:req.url,authorized:req.headers.authorization==="Bearer "+env.API_KEY,body:JSON.parse(raw)});
    res.setHeader("content-type","application/json");
    if(behavior==="fail"){res.statusCode=429;res.end(env.API_KEY);return;}
    const content=behavior==="reject"? env.API_KEY : "建议带伞";
    const usage=behavior==="no-usage"?undefined:{prompt_tokens:34,completion_tokens:5};
    res.end(JSON.stringify({choices:[{message:{content}}],usage}));
  }),t);
  const prior={...process.env};
  Object.assign(process.env,env,{BASE_URL:base+"/v1",WEATHER_LIVE_ENABLED:"false"});
  t.after(()=>{
    for(const name of [...Object.keys(env),"WEATHER_LIVE_ENABLED"]){
      if(name in prior) process.env[name]=prior[name];
      else delete process.env[name];
    }
  });
  const runtime=setup(null,"web-test");
  t.after(()=>runtime.close());
  const host=await listen(createAgentServer(runtime,"lab-secret"),t);
  const auth={authorization:"Basic "+Buffer.from("lab:lab-secret").toString("base64")};
  const query=async (extra={},status=200,headers=auth)=>{
    const response=await fetch(host+"/weather/run",{
      method:"POST",headers:{...headers,"x-rock-lab":"1","content-type":"application/json"},
      body:JSON.stringify({id:"normal",city:"杭州",day:"明天",version:"v2",...extra})
    });
    const text=await response.text();
    assert.equal(text.includes(env.API_KEY),false);
    assert.equal(text.includes(base),false);
    assert.equal(response.status,status);
    return JSON.parse(text);
  };
  assert.equal((await fetch(host+"/weather/model")).status,401);
  await query({mode:"live"},403);
  process.env.WEATHER_LIVE_ENABLED="true";
  const capabilities=await fetch(host+"/weather/model",{headers:auth});
  assert.deepEqual(await capabilities.json(),{enabled:true,model:env.MODEL_NAME});
  await query({mode:"live"},401,{});
  await query({mode:"live"},403,{...auth,origin:"https://unrelated.example.org"});
  await query({mode:"bad"},400);
  await query({mode:"live",BASE_URL:"https://unrelated.example.org"},400);
  const mock=await query();
  assert.equal(mock.turn.live,false);
  assert.equal(mock.rows.find(s=>s.type==="GENERATION").tokens,120);
  const timeout=await query({mode:"live",id:"timeout"});
  assert.equal(timeout.rows.length,4);
  assert.equal(timeout.turn.score,1);
  assert.equal(requests.length,0);
  const live=await query({mode:"live"});
  const gen=live.rows.find(s=>s.type==="GENERATION");
  assert.equal(live.turn.live,true);
  assert.equal(live.turn.score,1);
  assert.equal(gen.model,env.MODEL_NAME);
  assert.equal(gen.tokens,39);
  assert.equal(gen.usd,undefined);
  assert.equal(requests.length,1);
  assert.equal(requests[0].url,"/v1/chat/completions");
  assert.equal(requests[0].authorized,true);
  assert.equal(requests[0].body.model,env.MODEL_NAME);
  assert.equal(JSON.parse(requests[0].body.messages[1].content).evidence.rain,85);
  behavior="no-usage";
  assert.equal((await query({mode:"live"})).rows.find(s=>s.type==="GENERATION").tokens,undefined);
  for (behavior of ["fail","reject"]){
    const failed=await query({mode:"live"});
    const step=failed.rows.find(s=>s.type==="GENERATION");
    assert.equal(step.level,"ERROR");
    assert.equal(step.tokens,behavior==="fail"?undefined:39);
    assert.equal(failed.turn.answer.status,"model_error");
    assert.equal(failed.turn.score,0);
    assert.equal(failed.rows.length,6);
  }
  assert.equal((await query({mode:"mock"})).turn.score,1);
  assert.equal(requests.length,4);
});
