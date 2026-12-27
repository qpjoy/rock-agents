import { Annotation, START, END, StateGraph } from "@langchain/langgraph";
import { startActiveObservation as step } from "@langfuse/tracing";
import { setTimeout as wait } from "node:timers/promises";

// 固定样本可在断网时复现。最后两列为今天和明天的教学降雨概率。
export const cities = {
  杭州: [30.27,120.15,10,85], 上海: [31.23,121.47,75,15],
  北京: [39.90,116.41,5,60], 广州: [23.13,113.26,95,25],
  成都: [30.57,104.07,35,75], 深圳: [22.54,114.06,65,30]
};
export const cases = ["normal", "slow", "timeout", "wrong-day", "online"];
export const days = ["今天","明天"];

export async function realForecast([latitude,longitude], send = fetch) {
  const query = new URLSearchParams({ latitude, longitude, daily:"precipitation_probability_max",
    timezone:"Asia/Shanghai", forecast_days:"2" });
  const res = await send("https://api.open-meteo.com/v1/forecast?" + query,
    {signal: AbortSignal.timeout(5000), redirect:"error"});
  if (!res.ok) throw new Error("weather unavailable");
  const {daily} = await res.json();
  return days.map((day,i) => {
    const rain = daily.precipitation_probability_max[i];
    if (!Number.isFinite(rain) || rain < 0 || rain > 100) throw new Error("missing probability");
    return {day, date:daily.time[i], rain};
  });
}

async function lookup({job}) {
  const city = await step("locate-city", async s => {
    const pair = cities[job.city].slice(0,2);
    s.update({input:job.city, output:pair});
    return pair;
  }, {asType:"retriever"});
  return step("weather-api", async s => {
    s.update({input:{city:job.city, days, source:job.id === "online" ? "Open-Meteo" : "fixture"}});
    let rows;
    try {
      if (job.id === "slow") await wait(1200);
      if (job.id === "timeout") await wait(1500, undefined, {signal:AbortSignal.timeout(350)});
      rows = job.id === "online" ? await realForecast(city) :
        days.map((day,i) => ({day, rain:cities[job.city][i+2]}));
    } catch {
      const code = job.id === "timeout" ? "DEADLINE_EXCEEDED" : "WEATHER_UNAVAILABLE";
      s.update({level:"ERROR",statusMessage:code,output:{code}});
      return {answer:{status:"unknown", text:"暂时查不到预报，请稍后重试。"}};
    }
    // 上游没有承诺第一条就是所问的那一天。
    const ordered = rows.sort((a,b)=>Number(b.day===job.day)-Number(a.day===job.day));
    if (job.id === "wrong-day") ordered.reverse();
    s.update({output:ordered});
    return {rows:ordered};
  }, {asType:"tool"});
}

async function respond({job,rows,version,live}) {
  const selected = await step("select-day", async s => {
    const hit = version === "v1" ? rows[0] : rows.find(r => r.day === job.day);
    s.update({input:{requested:job.day,rows},output:hit});
    return hit;
  }, {asType:"span"});
  return step("umbrella-advice", async s => {
    const input = {city:job.city, requested:job.day, evidence:selected};
    s.update({input, model:live ? process.env.MODEL_NAME : "weather-simulator"});
    let advice;
    if (live) {
      const { askModel, ModelError } = await import("./model.js");
      try {
        const response = await askModel(input);
        advice=response.advice;
        if (response.usage) s.update({usageDetails:response.usage});
      } catch (error) {
        if (!(error instanceof ModelError)) throw error;
        // 保留本轮生成、评分和错误记录，不把供应商响应带入 Trace。
        const answer={status:"model_error",text:error.message};
        if (error.usage) s.update({usageDetails:error.usage});
        s.update({level:"ERROR",statusMessage:error.message,output:answer});
        return {answer};
      }
    } else {
      advice = selected.rain >= 50 ? "建议带伞" : "可以不带伞";
      // 演示账单，不是真实消耗。
      s.update({usageDetails:{input:100,output:20,total:120},costDetails:{input:0.0001,output:0.00004,total:0.00014}});
    }
    const answer = {status:"ok", day:selected.day, rain:selected.rain, advice,
      text:job.city+job.day+"降雨概率 "+selected.rain+"%，"+advice+"。"};
    s.update({output:answer});
    return {answer};
  }, {asType:"generation"});
}

const state = Annotation.Root({job:Annotation(),version:Annotation(),live:Annotation(),rows:Annotation(),answer:Annotation()});
const graph = new StateGraph(state).addNode("lookup",lookup).addNode("respond",respond)
  .addEdge(START,"lookup").addConditionalEdges("lookup",s=>s.answer ? END : "respond", [END,"respond"])
  .addEdge("respond",END).compile();

export function advise(job, version, live) {
  return graph.invoke({job,version,live},{recursionLimit:5});
}
