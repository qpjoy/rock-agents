import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, appendFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createModel, deepSeekConfig } from "../02_agents/enterprise-lab/lib/model.js";
import { readOrder, example } from "../02_agents/enterprise-lab/lib/catalog.js";
import { simulate } from "../02_agents/enterprise-lab/lib/simulate.js";
import { checkStock } from "../02_agents/enterprise-lab/lessons/00-stock/main.js";
import { planBudget, answerBudget } from "../02_agents/enterprise-lab/lessons/01-budget/main.js";
import { consult, noAnswer } from "../02_agents/enterprise-lab/lessons/02-policy/main.js";
import { prepare, decide } from "../02_agents/enterprise-lab/lessons/03-approval/main.js";
import { teamReport } from "../02_agents/enterprise-lab/lessons/04-team/main.js";

function offline() {
  return { model: createModel({send: () => assert.fail("离线模式不得联网")}), log: () => {} };
}
function sandbox(t) {
  const dataDir = mkdtempSync(join(tmpdir(), "rock-approval-"));
  t.after(() => rmSync(dataDir, {recursive: true, force: true}));
  return {...offline(), dataDir};
}
const idOf = text => text.match(/--approve ([0-9a-f]{16})/)[1];
const reply = content => ({role: "assistant", content});

test("课程运行器列出五课，默认离线，可在任意工作目录运行", () => {
  const cli = fileURLToPath(new URL("./run.js", import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli, "enterprise", ...args],
    {encoding: "utf8", cwd: tmpdir(), timeout: 8000, env: {...process.env, DEEPSEEK_API_KEY: "dummy"}});
  assert.deepEqual(run().stdout.trim().split("\n"), ["00-stock","01-budget","02-policy","03-approval","04-team"]);
  assert.match(run("01", "--trace").stdout, /预算足够。[\s\S]*结余 500 元[\s\S]*0 次网络请求/);
  assert.match(run("02", "--follow", "那 2000 元呢？").stdout, /追问[\s\S]+2000 元 · 组长/);
  assert.equal(run("03", "--approve", "abc", "--reject", "abc").status, 1);
  assert.equal(run("04", "--approve", "fake").status, 1);
});

test("只在显式 live 时读凭证，兼容原有官方根配置和专用配置", () => {
  assert.equal(deepSeekConfig({DEEPSEEK_API_KEY: "test"}).model, "deepseek-flash");
  assert.deepEqual(deepSeekConfig({API_KEY: "test", BASE_URL: "https://api.deepseek.com/v1/", MODEL_NAME: "custom"}),
    {key: "test", model: "custom"});
  assert.throws(() => deepSeekConfig({API_KEY:"test", BASE_URL:"https://api.deepseek.com.other.invalid"}));
});

test("00 区分库存为零和商品不明确，不接受没有库存依据的回答", async () => {
  assert.match(await checkStock(offline(), "耳机"), /库存记录.*0/);
  assert.match(await checkStock(offline(), "看看吧"), /请指定/);
  await assert.rejects(checkStock({model: {chat: () => reply("还有 100 台")}}, "显示器"), /不能确认库存/);
});

test("01 只采购缺口，验证余额与输入，不把模型结论作为核算结果", async () => {
  const ctx = offline();
  const steps = [];
  ctx.log = line => steps.push(line);
  assert.equal((await planBudget(ctx, example)).quote.balance, 500);
  assert.match(steps[0], /stock/);
  assert.match(steps[1], /quote.*"quantity":5/);
  assert.equal((await planBudget(ctx, "8 台显示器，预算 4000 元")).quote.balance, -500);
  assert.equal((await planBudget(ctx, "3 台显示器，预算 0 元")).quote.total, 0);
  for (const q of ["2台", "1.5台显示器，预算 0 元","-5台显示器，预算 1 元", "显示器和键盘各 8 台，预算 9000 元"]) {
    assert.throws(() => readOrder(q));
  }
  ctx.model.chat = (messages, tools) => {
    const output = simulate(messages, tools);
    return output.tool_calls ? output : reply("不够，但够用。");
  };
  const verified = await answerBudget(ctx, example);
  assert.match(verified, /^预算足够。/);
  assert.doesNotMatch(verified, /不够/);
});

test("02 审批边界、追问、引用和无依据拒答", async () => {
  const ctx = offline();
  const first = await consult(ctx, "采购 3000 元需要谁审批？");
  assert.match(first.answer, /3000 元 · 部门负责人/);
  assert.match((await consult(ctx, "那 2999 元呢？", first.history)).answer, /2999 元 · 组长/);
  assert.equal((await consult(ctx, "发票抬头写什么？")).sources[0].id, "P2");
  assert.equal((await consult(ctx, "谁负责验收入库？")).sources[0].id, "P3");
  assert.equal((await consult(ctx, "供应商退货期限？", first.history)).answer, noAnswer);
  ctx.model.chat = (messages, tools) => {
    const out = simulate(messages, tools);
    return out.tool_calls ? out : reply("[P9] 不需要审批");
  };
  assert.equal((await consult(ctx, "谁审批？")).answer, noAnswer);
  await assert.rejects(teamReport(ctx, example), /P1/);
});

test("03 超预算或库存足够不写草稿，批准幂等，改判和篡改均被拦截", async t => {
  const ctx = sandbox(t), dir = ctx.dataDir;
  await prepare(ctx, "8 台显示器，预算 1000 元");
  await prepare(ctx, "2 台显示器，预算 0 元");
  assert.deepEqual(readdirSync(dir), []);
  const id = idOf(await prepare(ctx, example));
  assert.match(decide(dir, id, true), /已批准/);
  assert.match(decide(dir, id, true), /沿用/);
  assert.equal(readdirSync(dir).length, 2);
  assert.throws(() => decide(dir, id, false), /不能改判/);
  const next = idOf(await prepare(ctx, example));
  assert.notEqual(next, id);
  assert.match(decide(dir, next, false), /已驳回/);
  assert.throws(() => decide(dir, "../xx", false), /16 位/);
  const edited = idOf(await prepare(ctx, example));
  appendFileSync(join(dir, edited + ".draft.json"), " ");
  assert.throws(() => decide(dir, edited, true), /内容变更/);
});

test("04 两位专家交回独立证据，主笔意见与规则冲突时暂停", async t => {
  const ctx = sandbox(t);
  assert.match(await teamReport(ctx, example), /4500 元[\s\S]+P1[\s\S]+交部门负责人审批/);
  assert.match(await teamReport(ctx, "8 台显示器，预算 4000 元"), /建议. 调整预算/);
  assert.match(await teamReport(ctx, "2 台显示器，预算 0 元"), /建议. 直接领用/);
  assert.match(await teamReport(ctx, "16 个键盘，预算 1800 元"), /交组长审批/);
  ctx.model.chat = (messages, tools) => tools.length ? simulate(messages, tools) : reply("直接领用");
  assert.match(await teamReport(ctx, example), /暂停，人工复核/);
  assert.deepEqual(readdirSync(ctx.dataDir), []);
});
