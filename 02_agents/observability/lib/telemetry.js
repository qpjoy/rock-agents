import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { LangfuseClient } from "@langfuse/client";
import { propagateAttributes, startActiveObservation } from "@langfuse/tracing";
import { randomUUID } from "node:crypto";
import { advise, cases, cities, days } from "./agent.js";
import { evaluate } from "./evaluate.js";

function parse(value) {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return value; }
}

// 只保留课堂需要的字段。离线记录和 API 返回统一成相同的毫秒、美元口径。
function memoryRow(span) {
  const a = span.attributes;
  const field = key => parse(a["langfuse.observation." + key]);
  return {
    id: span.spanContext().spanId, traceId: span.spanContext().traceId, parent: span.parentSpanContext?.spanId ?? null,
    sessionId: a["session.id"], userId: a["user.id"], environment: a["langfuse.environment"],
    type: field("type").toUpperCase(), name: span.name, level: field("level") ?? "DEFAULT",
    ms: span.duration[0] * 1000 + span.duration[1] / 1e6, input: field("input"), output: field("output"),
    model: field("model.name"), tokens: field("usage_details")?.total, usd: field("cost_details")?.total
  };
}
export function apiRow(o) {
  return {
    id: o.id, traceId: o.traceId, parent: o.parentObservationId ?? null,
    sessionId: o.sessionId, userId: o.userId, environment: o.environment,
    type: o.type, name: o.name, level: o.level, ms: o.endTime ? Date.parse(o.endTime) - Date.parse(o.startTime) : 0,
    input: parse(o.input), output: parse(o.output), model: o.model,
    tokens: o.usageDetails?.total, usd: o.totalCost ?? o.costDetails?.total
  };
}

export function setup(target, environment) {
  if (!/^(?!langfuse)[a-z0-9_-]{1,40}$/.test(environment)) throw new Error("环境名无效");
  const memory = new InMemorySpanExporter();
  const processor = new LangfuseSpanProcessor({
    ...(target ?? { exporter: memory }), environment, mediaUploadEnabled: false
  });
  const provider = new NodeTracerProvider({
    spanProcessors: target ? [processor, new SimpleSpanProcessor(memory)] : [processor]
  });
  provider.register();
  const client = target ? new LangfuseClient(target) : null;
  return {
    client, environment,
    async flush() {
      await provider.forceFlush();
      await client?.flush();
      const rows = memory.getFinishedSpans().map(memoryRow);
      memory.reset();
      return rows;
    },
    async close() { await Promise.all([provider.shutdown(), client?.shutdown()]); }
  };
}

export async function runTurn({ id, sessionId, environment, version, live=false, city="杭州", day="明天" }) {
  if (!cases.includes(id) || !["v1","v2"].includes(version) || !Object.hasOwn(cities, city) || !days.includes(day)) {
    throw new Error("案例、城市、日期或版本无效");
  }
  const attrs = { userId:"weather-learner", sessionId, environment, version, traceName:"weather-agent",
    tags:["weather",version,live?"live-model":"simulated",id],metadata:{city,day} };
  return propagateAttributes(attrs, () => startActiveObservation("weather-agent", async root => {
    const job = {id,city,day};
    root.update({input:{...job, question:city+day+"要带伞吗？"}});
    const { answer, rows } = await advise(job,version,live);
    const score = await startActiveObservation("check-evidence", async judge => {
      const value = evaluate(job,answer,rows);
      judge.update({input:{requested:day,answer},output:{value}});
      return value;
    },{asType:"evaluator"});
    root.update({output:answer});
    return {...job,version,live,traceId:root.traceId,rootId:root.id,answer,score};
  },{asType:"agent"}));
}

export async function collect(runtime, ids, versions, options={}) {
  const sessionId = "weather-" + randomUUID();
  const {environment,client} = runtime;
  const turns=[];
  for (const version of versions) {
    for (const id of ids) {
      const turn=await runTurn({...options,id,sessionId,environment,version});
      turns.push(turn);
      if (client && (versions.length > 1 || options.score)) {
        turn.scoreId=randomUUID();
        client.score.create({id:turn.scoreId, name:"weather-correct", dataType:"NUMERIC",
          value:turn.score, traceId:turn.traceId, observationId:turn.rootId, environment});
      }
    }
  }
  return {sessionId,environment,turns,rows:await runtime.flush()};
}
