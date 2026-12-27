// 仅作用于本次实验的 Node 进程。旧版 LANGCHAIN_TRACING 连非空字符串 "false" 都可能视作已启用。
delete process.env.LANGCHAIN_TRACING;
for (const key of ["LANGSMITH_TRACING", "LANGSMITH_TRACING_V2", "LANGCHAIN_TRACING_V2"]) process.env[key] = "false";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { data, destination } from "./lib/config.js";
import { report, regression } from "./lib/report.js";

async function main() {
  const action = process.argv[2];
  const { values } = parseArgs({ args: process.argv.slice(3), options: {
    local: { type: "boolean" }, external: { type: "boolean" }, live: { type: "boolean" },
    case: { type: "string" }, env: { type: "string" }
  }});
  if (values.local && values.external) throw new Error("请只选一个上报目的地");
  const mode = values.local ? "local" : values.external ? "external" : "offline";
  if (values.live && (action !== "03" || !["normal", "slow", "wrong-day"].includes(values.case))) {
    throw new Error("--live 只支持第 3 课单个天气案例，例如 --case normal --live");
  }
  if (values.live) {
    const { modelInfo } = await import("./lib/model.js");
    const info=modelInfo();
    if(!info.enabled) throw new Error(info.reason);
  }
  const ids = ["normal", "slow", "wrong-day", "timeout"];
  if (values.case && ![...ids,"online"].includes(values.case)) throw new Error("可选案例 " + ids.join(" / "));
  if (!["03","04"].includes(action) && values.case) throw new Error("只有第 3 和 4 课可选案例");
  const target = destination(mode);
  const file = data + "weather-03-" + mode + ".json";
  if (action === "04" && !existsSync(file)) throw new Error("请先完成相同模式的第 3 课，尚无记录 " + file);
  if (action === "04" && values.env) throw new Error("第 4 课沿用第 3 课记录里的环境");
  const { setup, collect } = await import("./lib/telemetry.js");
  const { checkBatch, verifyRemote } = await import("./lib/verify.js");
  const environment = values.env ?? process.env.LANGFUSE_TRACING_ENVIRONMENT ?? "training";
  const runtime = setup(target, environment);
  try {
    if (action === "call") {
      const { call } = await import("./lib/caller.js");
      return await call(runtime);
    }
    if (action === "serve") {
      const { serve } = await import("./lib/server.js");
      return await serve(runtime);
    }
    if (!["03","04","05"].includes(action)) throw new Error("请选择 03、04、05、serve 或 call");
    const batch = action === "04" ? JSON.parse(readFileSync(file,"utf8")) :
      await collect(runtime, values.case ? [values.case] : ids, action === "05" ? ["v1","v2"] : ["v1"], {live:!!values.live});
    checkBatch(batch);
    console.log(batch.turns[0].live ? "真实模型，按服务商计费" : "规则模拟，生成用量与价格为教学样本");
    console.log("Session", batch.sessionId, "环境", batch.environment);
    if (target) {
      console.log("回查", process.env.ROCK_URL ?? target.baseUrl);
      batch.rows = await verifyRemote(runtime.client, batch);
      console.log("服务端核对通过", batch.rows.length, "条 Observation，", batch.turns.filter(t => t.scoreId).length, "条 Score");
      if (mode === "local") {
        const project = (process.env.ROCK_URL ?? target.baseUrl) + "/project/weather-lab";
        console.log("本次会话", project + "/sessions/" + batch.sessionId);
        const example = batch.turns.find(t => t.id === (values.case ?? "wrong-day")) ?? batch.turns[0];
        console.log("查看步骤", project + "/traces/" + example.traceId);
      }
    } else console.log("离线 SDK 记录，未上报", batch.rows.length, "条 Observation");
    if (action !== "04") {
      mkdirSync(data, { recursive: true, mode: 0o700 });
      const out = data + "weather-" + action + "-" + mode + ".json";
      const tmp = out + "." + process.pid;
      writeFileSync(tmp, JSON.stringify(batch, null, 2) + "\n", { mode: 0o600 });
      renameSync(tmp, out);
      console.log("本批记录", out);
    }
    if (action === "03") {
      for (const t of batch.turns) console.log("Trace", t.traceId, t.id, JSON.stringify(t.answer));
      if (batch.turns.some(t=>t.answer.status==="model_error")) process.exitCode=1;
      if (process.env.ROCK_INSIDE === "1") console.log("在天气实验页运行一次查询，然后展开每一步。");
      else console.log("下一步 npm run lesson -- observe 04" + (target ? " --" + mode : ""));
    } else if (action === "04") {
      report(batch, values.case ?? batch.turns.find(t => t.id === "wrong-day")?.id ?? batch.turns[0].id);
    } else {
      const result = regression(batch, ids);
      if (result.v2.length) throw new Error("候选版回归未通过");
    }
  } finally { await runtime.close(); }
}
await main().catch(error => {
  console.error("实验失败", error.code === "ERR_MODULE_NOT_FOUND" ? "请先 npm --prefix 02_agents/observability ci" : error.message);
  process.exitCode = 1;
});
