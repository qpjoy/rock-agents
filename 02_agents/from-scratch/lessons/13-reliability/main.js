// 第 13 课 · 稳：超时、重试、熔断与预算守卫
// 运行：npm run lesson -- scratch 13
import { announce, complete } from "../../lib/model.js";
import { runAgent } from "../../lib/loop.js";
import { execute } from "../../lib/tools.js";
import { reset, snapshot } from "../../lib/shop.js";
import { banner, step, table, tip, warn, fail, outro, dim, code, info, ai } from "../../lib/pretty.js";

banner("第 13 课 · 稳", "模型会超时，接口会 429，工具会失败 —— 这些都不是异常，是日常");
announce();

// ── 一个会坏的模型：前 N 次失败，之后恢复 ─────────────────────────────
function flakyClient({ failures = [], client = complete } = {}) {
  let n = 0;
  return async (request) => {
    const mode = failures[n++];
    if (mode === 429) throw Object.assign(new Error("模型接口 429：Too Many Requests"), { status: 429 });
    if (mode === 500) throw Object.assign(new Error("模型接口 500：Internal Error"), { status: 500 });
    if (mode === 400) throw Object.assign(new Error("模型接口 400：参数 tools[0] 格式不对"), { status: 400 });
    if (mode === "timeout") throw Object.assign(new Error("请求超时（AbortSignal.timeout）"), { name: "TimeoutError" });
    return client(request);
  };
}

/** 能重试的错误：限流、服务端错误、超时、网络中断。参数错重试一万次也是错。 */
const retryable = (error) =>
  error.status === 429 || (error.status >= 500 && error.status < 600) ||
  error.name === "TimeoutError" || /fetch failed|ECONNRESET|socket hang up/i.test(error.message);

/** 指数退避 + 抖动。抖动很重要：否则所有客户端会在同一毫秒一起重试。 */
async function withRetry(fn, { retries = 3, baseMs = 100, onAttempt = () => {} } = {}) {
  let waited = 0;
  for (let attempt = 1; ; attempt++) {
    try {
      const value = await fn();
      return { value, attempts: attempt, waited };
    } catch (error) {
      const canRetry = retryable(error) && attempt <= retries;
      onAttempt(attempt, error, canRetry);
      if (!canRetry) throw error;
      const delay = Math.round(baseMs * 2 ** (attempt - 1) * (0.5 + Math.random()));
      waited += delay;
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

step(1, "可重试与不可重试，要分开对待");
const rows = [];
for (const [label, failures, retries] of [
  ["429 两次后恢复", [429, 429], 3],
  ["超时一次后恢复", ["timeout"], 3],
  ["400 参数错", [400], 3],
  ["一直 500", [500, 500, 500, 500, 500], 2],
]) {
  const client = flakyClient({ failures });
  const attemptsLog = [];
  try {
    const { attempts, waited } = await withRetry(
      () => client({ messages: [{ role: "user", content: "你好" }], temperature: 0 }),
      { retries, baseMs: 60, onAttempt: (n, e, can) => attemptsLog.push(`${n}:${e.status ?? e.name}${can ? "↻" : "✗"}`) },
    );
    rows.push([label, attempts, `${waited} ms`, "最终成功", attemptsLog.join(" ")]);
  } catch (error) {
    rows.push([label, attemptsLog.length, "—", `放弃：${error.message.slice(0, 18)}`, attemptsLog.join(" ")]);
  }
}
table(["场景", "尝试次数", "累计等待", "结果", "过程"], rows);
warn("400 立刻放弃是对的：参数错不会因为再试一次而变对，只会浪费配额和时间。");

step(2, "熔断：连续失败就先别打了");
class Breaker {
  constructor({ threshold = 3, coolDownMs = 500 } = {}) {
    Object.assign(this, { threshold, coolDownMs, failures: 0, openedAt: 0 });
  }
  get open() {
    return this.failures >= this.threshold && Date.now() - this.openedAt < this.coolDownMs;
  }
  async call(fn, fallback) {
    if (this.open) return { degraded: true, value: fallback };
    try {
      const value = await fn();
      this.failures = 0;
      return { degraded: false, value };
    } catch (error) {
      if (++this.failures >= this.threshold) this.openedAt = Date.now();
      return { degraded: true, value: fallback, error };
    }
  }
}
const breaker = new Breaker({ threshold: 2, coolDownMs: 400 });
const broken = flakyClient({ failures: [500, 500, 500, 500] });
const breakerRows = [];
for (let i = 1; i <= 4; i++) {
  const r = await breaker.call(
    () => broken({ messages: [{ role: "user", content: "你好" }] }),
    "系统繁忙，已为你转接人工客服（降级回复）",
  );
  breakerRows.push([i, breaker.failures, breaker.open ? "断开" : "闭合", r.degraded ? "降级回复" : "正常回复", r.error ? "真的发了请求" : r.degraded ? "没发请求，直接降级" : "正常"]);
}
table(["第几次", "累计失败", "熔断器", "返回", "是否打扰了下游"], breakerRows);
tip("熔断的意义：下游已经挂了的时候，别再排队等 30 秒超时，立刻给用户一个可用的降级答复。");

step(3, "预算守卫：钱和时间都要有上限");
reset();
const tight = await runAgent({
  messages: [
    { role: "system", content: "你是石头电器售后助手小石。" },
    { role: "user", content: "订单 SR-1024 想退款，顺便查一下保修政策。" },
  ],
  toolNames: ["get_order", "search_policy", "quote_refund", "issue_refund"],
  maxSteps: 8,
  maxTokens: 900, // 很小的预算，用来演示守卫真的会生效
});
table(
  ["守卫", "本次结果"],
  [
    ["maxTokens=900", `停止原因 ${tight.stop}（${tight.why}）`],
    ["走到第几轮", String(tight.steps)],
    ["账上是否发生退款", snapshot().refunds.length ? "是" : "否"],
  ],
);
code(
  [
    "// 一个任务至少要有这四个上限：",
    "maxSteps:  6        // 最多几轮模型请求",
    "maxTokens: 20_000   // 总 token 预算（估算也比没有好）",
    "maxMs:     60_000   // 总耗时",
    "maxToolRepeat: 2    // 同一个工具最多连续调几次",
  ].join("\n"),
  "预算守卫",
);
warn("超预算要给用户一个说法（转人工 / 稍后重试），不能静默停止 —— 用户看到的只会是「它没反应」。");

step(4, "写操作的重试必须幂等");
reset();
const first = await execute("issue_refund", { order_id: "SR-1024", amount: 2399 });
const again = await execute("issue_refund", { order_id: "SR-1024", amount: 2399 });
info(`第一次：${first.content.slice(0, 60)}`);
fail(`重试一次：${again.content.slice(0, 80)}`);
console.log(dim(`   账上退款记录数：${snapshot().refunds.length}（业务层自己挡住了重复退款）`));
table(
  ["做法", "重试安全吗", "说明"],
  [
    ["只读工具（get_order）", "安全", "重复执行没有副作用"],
    ["写操作 + 业务去重", "安全", "像本课的「已经退过款」检查"],
    ["写操作 + 幂等键", "安全", "同一个 request_id 只生效一次，推荐"],
    ["写操作，什么都没有", "危险", "超时后重试 = 退两次钱，而且你不会知道"],
  ],
);
ai("超时最可怕的地方：你不知道那次请求到底有没有生效。幂等键就是为这件事准备的。");

outro([
  "区分可重试（429/5xx/超时/网络）和不可重试（400/401）；指数退避一定要加抖动。",
  "熔断让系统在下游故障时快速降级，而不是集体排队等超时。",
  "每个任务都要有轮数、token、耗时、重复调用四个上限；写操作必须幂等。",
], "14");
