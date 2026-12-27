// 从自己的电脑直连服务器 IP。仅发送合成数据，不读取浏览器登录信息。
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { LangfuseClient } from "@langfuse/client";
import { startActiveObservation, propagateAttributes } from "@langfuse/tracing";

const config=parseEnv(readFileSync(new URL("./client.env",import.meta.url),"utf8"));
const target={baseUrl:config.LANGFUSE_BASE_URL, publicKey:config.LANGFUSE_PUBLIC_KEY, secretKey:config.LANGFUSE_SECRET_KEY};
if(!target.baseUrl || !target.publicKey || !target.secretKey) throw new Error("client.env 配置缺失");
const provider=new NodeTracerProvider({spanProcessors:[new LangfuseSpanProcessor(target)]});
provider.register();
const client=new LangfuseClient(target);
try {
  const sessionId="laptop-"+Date.now();
  const traceId=await propagateAttributes({sessionId,userId:"local-student",environment:"training"},()=>
    startActiveObservation("weather-from-laptop",async root=>{
      root.update({input:"杭州明天要带伞吗？"});
      const rain=await startActiveObservation("weather-api",async tool=>{
        const probability=85; // 修改为 15 再跑，比较两次 Trace
        tool.update({input:{city:"杭州",day:"明天"},output:{rain:probability,source:"fixture"}});
        return probability;
      },{asType:"tool"});
      root.update({output:rain>=50?"建议带伞":"可以不带伞"});
      return root.traceId;
    },{asType:"agent"}));
  await provider.forceFlush();
  console.log("查询服务器",target.baseUrl,"Trace",traceId);
  for(let i=0;i<30;i++) {
    const {data}=await client.api.observations.getMany({traceId,sessionId},{timeoutInSeconds:5,maxRetries:0});
    const root=data.find(r=>r.name==="weather-from-laptop" && r.type==="AGENT");
    if(root && data.some(r=>r.type==="TOOL" && r.parentObservationId===root.id)) {
      console.log("服务器已查回父子步骤",target.baseUrl+"/project/weather-lab/traces/"+traceId);
      break;
    }
    if(i===29) throw new Error("未查回完整的两个步骤");
    await wait(1500);
  }
} catch(e) {
  console.error("回查失败",e.statusCode??"请检查 IP、端口、证书、项目凭证和 Worker");
  process.exitCode=1;
} finally {await Promise.all([provider.shutdown(),client.shutdown()]);}
