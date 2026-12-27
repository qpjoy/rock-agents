import { setTimeout as sleep } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { apiRow } from "./telemetry.js";

const layout = {
  "weather-agent":"AGENT", "locate-city":"RETRIEVER", "weather-api":"TOOL",
  "select-day":"SPAN", "umbrella-advice":"GENERATION", "check-evidence":"EVALUATOR"
};

export function checkBatch({sessionId, environment, turns, rows}) {
  if (!/^weather-[a-f0-9-]{36}$/.test(sessionId)) throw new Error("练习会话编号无效");
  const traces=new Set(turns.map(t=>t.traceId));
  if (!turns.length || traces.size !== turns.length || rows.some(s=>!traces.has(s.traceId))) throw new Error("Trace 集合不匹配");
  for (const turn of turns) {
    const steps=rows.filter(s=>s.traceId===turn.traceId);
    const map=new Map(steps.map(s=>[s.name,s]));
    const failed=turn.answer.status==="unknown";
    const expected=Object.keys(layout).filter(name=>!failed || !["select-day","umbrella-advice"].includes(name));
    if (steps.length !== expected.length || new Set(steps.map(s=>s.id)).size !== expected.length) {
      throw new Error(turn.id+" 步骤数 "+steps.length+"/"+expected.length);
    }
    for (const name of expected) {
      const s=map.get(name);
      if (!s || s.type!==layout[name] || s.parent!==(name==="weather-agent"?null:turn.rootId) ||
          s.sessionId!==sessionId || s.environment!==environment || s.userId!=="weather-learner") throw new Error("步骤或归属错误 "+name);
    }
    const root=map.get("weather-agent");
    if (root.id!==turn.rootId || root.input?.id!==turn.id || root.input.city!==turn.city || root.input.day!==turn.day ||
        !isDeepStrictEqual(root.output,turn.answer) || map.get("check-evidence").output?.value!==turn.score) throw new Error("回查结果不符");
    const gen=map.get("umbrella-advice");
    if (gen && !turn.live && (gen.tokens!==120 || Math.abs((gen.usd ?? -1) - 0.00014)>1e-10)) throw new Error("教学用量或费用缺失");
    if (gen && turn.live && !gen.model) throw new Error("未记录模型名称");
    if (turn.answer.status==="model_error" && (!turn.live || gen?.level!=="ERROR" || turn.score!==0)) throw new Error("模型故障未正确标记");
    if (failed && map.get("weather-api").level!=="ERROR") throw new Error("天气接口故障未标记");
  }
}

const request = { timeoutInSeconds: 6, maxRetries: 0 };
export async function readSession(client, sessionId, traceId) {
  if (!sessionId && !traceId) throw new Error("回查必须提供会话或 Trace ID");
  const rows = [];
  const seen = new Set();
  let cursor;
  do {
    const page = await client.api.observations.getMany({
      sessionId, traceId, fields: "core,basic,io,usage,model", limit: 100, cursor
    }, request);
    rows.push(...page.data.map(apiRow));
    cursor = page.meta.cursor;
    if (rows.length > 500 || seen.has(cursor) || seen.size >= 20) throw new Error("实验会话数据量或分页游标异常");
    seen.add(cursor);
  } while (cursor);
  return rows;
}

export async function verifyRemote(client, batch, attempts = 30) {
  const scored = batch.turns.filter(t => t.scoreId);
  for (let i = 0; i < attempts; i++) {
    try {
      const rows = await readSession(client, batch.sessionId);
      checkBatch({ ...batch, rows });
      for (const step of batch.rows) {
        const hit = rows.find(s => s.traceId === step.traceId && s.id === step.id);
        if (!hit || hit.name !== step.name || hit.level !== step.level) throw new Error("未读到同一 Observation " + step.name);
        if (step.type==="GENERATION" && (hit.model!==step.model || (step.tokens!=null && hit.tokens!==step.tokens))) {
          throw new Error("模型名称或 Token 用量不匹配");
        }
      }
      if (scored.length) {
        const { data } = await client.api.scoresV3.getManyV3({ fields: "subject", id: scored.map(t => t.scoreId).join(",") }, request);
        if (!scored.every(t => data.some(s => s.id === t.scoreId && s.subject?.traceId === t.traceId &&
          s.subject.kind === "observation" && s.subject.id === t.rootId && s.environment === batch.environment &&
          s.value === t.score && s.name === "weather-correct"))) {
          throw new Error("Score 尚未全部读回");
        }
      }
      return rows;
    } catch (error) {
      if (error.statusCode || error.cause || error.name !== "Error") {
        throw new Error("Langfuse API 查询失败 " + (error.statusCode ?? "请检查地址、版本和凭证"));
      }
      if (i === attempts - 1) throw new Error("未通过服务端回查 " + error.message);
      await sleep(1500);
    }
  }
}
