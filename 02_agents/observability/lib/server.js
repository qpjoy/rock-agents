import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { context, propagation, ROOT_CONTEXT } from "@opentelemetry/api";
import { collect, runTurn } from "./telemetry.js";
import { checkBatch, verifyRemote } from "./verify.js";
import { cities, days, cases } from "./agent.js";
import { modelInfo } from "./model.js";

const files = new Map([["","text/html"],["app.js","text/javascript"],["style.css","text/css"]]
  .map(([name,type]) => ["/weather/"+name,{type,body:readFileSync(new URL("../ui/"+(name||"index.html"),import.meta.url))}]));
function authorized(header, password) {
  if (!password) return true;
  const expected=Buffer.from("Basic "+Buffer.from("lab:"+password).toString("base64"));
  const actual=Buffer.from(header??"");
  return actual.length===expected.length && timingSafeEqual(actual,expected);
}

export function createAgentServer(runtime, password) {
  let busy=false;
  const checks=new Map();
  return createServer(async (req,res)=>{
    const reply=(code,body)=>{
      res.writeHead(code,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});
      res.end(JSON.stringify(body));
    };
    if (req.url==="/weather/health") return reply(200,{status:"OK"});
    if (!authorized(req.headers.authorization,password)) {
      res.setHeader("WWW-Authenticate",'Basic realm="Weather Lab"');
      return reply(401,{error:"请使用服务器 login.txt 里的实验账号"});
    }
    if(req.method==="GET" && req.url==="/weather/model") return reply(200,modelInfo());
    const asset=files.get(req.url);
    if(req.method==="GET" && asset) {
      res.writeHead(200,{"Content-Type":asset.type+"; charset=utf-8","Cache-Control":"no-cache",
        "Content-Security-Policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"});
      return res.end(asset.body);
    }
    if(req.method==="GET" && req.url.startsWith("/weather/check/")) {
      const state=checks.get(req.url.slice(15));
      return state ? reply(200,{state}) : reply(404,{error:"记录已过期，请去 Langfuse 查询"});
    }
    if(req.method!=="POST" || !["/weather/run","/weather/bridge"].includes(req.url)) return reply(404,{error:"无此入口"});
    if(req.headers["x-rock-lab"]!=="1") return reply(403,{error:"缺少实验请求头"});
    if(busy) return reply(429,{error:"正在处理另一次查询，请稍后重试"});
    busy=true;
    try {
      if(req.url==="/weather/bridge") {
        const parent=propagation.extract(ROOT_CONTEXT,{traceparent:req.headers.traceparent});
        const turn=await context.with(parent,()=>runTurn({id:"normal",sessionId:"weather-"+randomUUID(),
          version:"v2",environment:runtime.environment}));
        const rows=await runtime.flush();
        return reply(200,{...turn,parent:rows.find(r=>r.id===turn.rootId)?.parent});
      }
      let raw="";
      for await (const chunk of req) {
        raw+=chunk;
        if(raw.length>512) return reply(413,{error:"请求太长"});
      }
      let job;
      try {job=JSON.parse(raw);} catch {return reply(400,{error:"无效请求"});}
      const {id,version,city,day,mode="mock"}=job??{};
      if(!cases.includes(id) || !["v1","v2"].includes(version) || typeof city!=="string" || !Object.hasOwn(cities,city) || !days.includes(day)) {
        return reply(400,{error:"请选择支持的城市、日期和实验"});
      }
      if(!["mock","live"].includes(mode) || Object.keys(job).some(key=>!["id","version","city","day","mode"].includes(key))) {
        return reply(400,{error:"只接受预设场景与模型模式"});
      }
      const live=mode==="live";
      if(live) {
        const info=modelInfo();
        if(!info.enabled) return reply(403,{error:info.reason});
        const origin=req.headers.origin;
        const site=process.env.ROCK_INSIDE==="1" ? new URL(process.env.ROCK_URL).origin : undefined;
        const allowed=site ? [site] : ["http://"+req.headers.host,"https://"+req.headers.host];
        if(site && new URL(site).hostname==="127.0.0.1") allowed.push(site.replace("127.0.0.1","localhost"));
        if(origin && !allowed.includes(origin)) {
          return reply(403,{error:"请从天气助手页面发起查询"});
        }
      }
      const batch=await collect(runtime,[id],[version],{city,day,live,score:true});
      checkBatch(batch);
      const turn=batch.turns[0];
      if(runtime.client) {
        if(checks.size>=64) checks.delete(checks.keys().next().value);
        checks.set(turn.traceId,"checking");
        verifyRemote(runtime.client,batch).then(()=> "verified",()=> "failed").then(state=>{
          if(checks.has(turn.traceId)) checks.set(turn.traceId,state);
        });
      }
      return reply(200,{turn,rows:batch.rows,sessionId:batch.sessionId,state:runtime.client?"checking":"offline"});
    } catch {
      return reply(500,{error:"实验执行失败，请查看 weather 服务日志与项目设置"});
    } finally {busy=false;}
  });
}

export async function serve(runtime) {
  const inside=process.env.ROCK_INSIDE==="1";
  const secureDemo=inside && new URL(process.env.ROCK_URL).hostname!=="127.0.0.1";
  if(secureDemo && !process.env.ROCK_DEMO_PASS) throw new Error("缺少实验密码");
  const server=createAgentServer(runtime,secureDemo ? process.env.ROCK_DEMO_PASS : undefined);
  server.listen(14317,inside?"0.0.0.0":"127.0.0.1");
  await once(server,"listening");
  console.log("天气练习", (process.env.ROCK_URL??"http://127.0.0.1:14317")+"/weather/");
  process.once("SIGINT",()=>server.close());
  process.once("SIGTERM",()=>server.close());
  await once(server,"close");
}
