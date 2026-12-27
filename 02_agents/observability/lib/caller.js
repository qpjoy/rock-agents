// 第二个 Node 进程。由 SDK 创建真正的上游 span，并把 W3C traceparent 传给 Agent 服务。
import { context, propagation } from "@opentelemetry/api";
import { startActiveObservation } from "@langfuse/tracing";
import { setTimeout as sleep } from "node:timers/promises";
import { readSession } from "./verify.js";

export async function call(runtime) {
  const result = await startActiveObservation("weather-portal", async portal => {
    const headers = { "x-rock-lab": "1" };
    if (process.env.ROCK_DEMO_PASS) headers.Authorization = "Basic " + Buffer.from("lab:" + process.env.ROCK_DEMO_PASS).toString("base64");
    propagation.inject(context.active(), headers);
    const response = await fetch("http://127.0.0.1:14317/weather/bridge", {
      method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error("服务响应 " + response.status);
    const turn = await response.json();
    if (portal.traceId !== turn.traceId || portal.id !== turn.parent) throw new Error("服务端 Trace 或父节点断开");
    portal.update({ output: { scenario: turn.id, score: turn.score } });
    console.log("父节点", portal.id, "→ 子节点", turn.rootId, "Trace", turn.traceId);
    return turn;
  });
  await runtime.flush();
  if (!runtime.client) return;
  for (let i = 0; i < 25; i++) {
    const rows = await readSession(runtime.client, undefined, result.traceId);
    if (rows.some(s => s.id === result.parent && s.name === "weather-portal") &&
        rows.some(s => s.id === result.rootId && s.parent === result.parent)) {
      console.log("已从 Langfuse 读回两进程的父子关系");
      return;
    }
    await sleep(1500);
  }
  throw new Error("未读到跨进程父子关系，请检查两端是否使用相同项目");
}
