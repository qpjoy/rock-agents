import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModel } from "../02_agents/enterprise-lab/lib/model.js";
import { simulate } from "../02_agents/enterprise-lab/lib/simulate.js";
import { example } from "../02_agents/enterprise-lab/lib/catalog.js";
import { checkStock } from "../02_agents/enterprise-lab/lessons/00-stock/main.js";
import { planBudget } from "../02_agents/enterprise-lab/lessons/01-budget/main.js";
import { consult } from "../02_agents/enterprise-lab/lessons/02-policy/main.js";
import { prepare } from "../02_agents/enterprise-lab/lessons/03-approval/main.js";
import { teamReport } from "../02_agents/enterprise-lab/lessons/04-team/main.js";

const env = { DEEPSEEK_API_KEY: "fake-dedicated-token", DEEPSEEK_MODEL: "demo-model",
  BASE_URL: "https://other.invalid", API_KEY: "fake-other-token" };
const secrets = /fake-dedicated-token|fake-other-token/;
const ok = message => Response.json({choices: [{message}], usage: {total_tokens: 12}});

// 注入本地响应，真实走 --live 的请求组装、工具消息循环与响应解析。
function mock(reply = body => ok(simulate(body.messages, body.tools ?? []))) {
  const requests = [], logs = [];
  const send = async (url, options) => {
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    const headers = new Headers(options.headers);
    assert.equal(headers.get("authorization"), "Bearer " + env.DEEPSEEK_API_KEY);
    assert.equal(headers.get("content-type"), "application/json");
    assert.doesNotMatch(options.body, secrets);
    const body = JSON.parse(options.body);
    assert.equal(body.model, env.DEEPSEEK_MODEL);
    assert.equal(body.thinking.type, "disabled");
    requests.push(body);
    return reply(body, requests.length);
  };
  const model = createModel({live: true, env, send});
  return {model, requests, logs, trace: true, log: line => logs.push(line)};
}

test("五课通过 DeepSeek 消息协议串联，工具回执配对，密钥不进入日志或草稿", async t => {
  const ctx = mock();
  ctx.dataDir = mkdtempSync(join(tmpdir(), "enterprise-api-"));
  t.after(() => rmSync(ctx.dataDir, {recursive: true, force: true}));
  const outputs = [
    await checkStock(ctx, example), await planBudget(ctx, example),
    await consult(ctx, "采购要谁审批？"), await prepare(ctx, example), await teamReport(ctx, example),
  ];
  assert.match(outputs[0], /3/);
  assert.equal(outputs[1].quote.total, 4500);
  assert.equal(outputs[2].sources[0].id, "P1");
  assert.match(outputs[3], /--approve/);
  assert.match(outputs[4], /提交审批/);
  assert.deepEqual(ctx.model.stats, {calls: 16, tokens: 16 * 12});
  const drafts = readdirSync(ctx.dataDir).map(file => readFileSync(join(ctx.dataDir, file), "utf8"));
  assert.equal(drafts.length, 1);
  assert.doesNotMatch(JSON.stringify([outputs, ctx.logs, drafts, ctx.model.label]), secrets);
  const writer = ctx.requests.at(-1);
  assert.equal(writer.tools, undefined);
  assert.deepEqual(writer.messages.map(m => m.role), ["system", "user"]);
  for (const {messages, tools} of ctx.requests) {
    const calls = messages.flatMap(m => m.tool_calls ?? []);
    const receipts = messages.filter(m => m.role === "tool");
    assert.deepEqual(receipts.map(m => m.tool_call_id), calls.map(c => c.id));
    for (const c of calls) assert.ok(tools.some(tool => tool.function.name === c.function.name));
  }
});

test("拒绝第三方通用凭证，HTTP 错误不回显服务端正文，异常响应不产生结论", async () => {
  assert.throws(() => createModel({live: true, env: {...env, DEEPSEEK_API_KEY: ""}}), /DEEPSEEK_API_KEY/);
  for (const status of [401, 402, 429, 503]) {
    const ctx = mock(() => new Response(env.DEEPSEEK_API_KEY, {status}));
    await assert.rejects(checkStock(ctx, example), err => err.message.includes(String(status)) && !secrets.test(err.message));
  }
  const cases = [
    [{}, /assistant/], [{choices: [{finish_reason: "length"}]}, /截断/],
    [{choices: [{message: {role: "user", content: "3 台"}}]}, /assistant/],
    [{choices: [{message: {role: "assistant", content: ""}}]}, /没有返回答案/],
  ];
  for (const [body, reason] of cases) {
    await assert.rejects(checkStock(mock(() => Response.json(body)), example), reason);
  }
});

test("拦截越权工具、重复调用编号和损坏参数，持续索取工具时按上限停止", async () => {
  const call = (id, name = "stock", args = '{"item":"显示器"}') =>
    ({id, type: "function", function: {name, arguments: args}});
  const run = factory => mock((_, n) => ok({role: "assistant", tool_calls: factory(n)}));
  await assert.rejects(checkStock(run(() => [call("1", "approve")]), example), /无权调用/);
  await assert.rejects(checkStock(run(() => [call("1", "stock", "{")]), example), /有效 JSON/);
  await assert.rejects(checkStock(run(() => [call("dup")]), example), /编号缺失或重复/);
  await assert.rejects(checkStock(run(() => Array.from({length: 7}, (_, i) => call(String(i)))), example), /过多/);
  const ctx = run(n => [call(String(n))]);
  await assert.rejects(checkStock(ctx, example), /5 轮上限/);
  assert.equal(ctx.requests.length, 5);
});
