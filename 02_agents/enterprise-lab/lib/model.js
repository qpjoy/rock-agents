// 两种模式都走同一个 messages → assistant 协议。只有显式 --live 会联网。
import "../../../lib/load-env.js";
import { simulate } from "./simulate.js";

export function deepSeekConfig(env) {
  const dedicated = env.DEEPSEEK_API_KEY?.trim();
  // 不能拿项目中其他服务商的 API_KEY 去请求 DeepSeek，也不把专用 Key 交给第三方。
  const official = /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(env.BASE_URL?.trim());
  const key = dedicated || (official && env.API_KEY?.trim());
  if (!key || !/^[!-~]+$/.test(key) || /xxxx|your[-_ ]?key/i.test(key)) {
    throw new Error("请在根目录 .env 设置 DEEPSEEK_API_KEY，或配置官方 BASE_URL 和 API_KEY。去掉 --live 可离线练习。");
  }
  const model = env.DEEPSEEK_MODEL?.trim() || (official && env.MODEL_NAME?.trim()) || "deepseek-flash";
  return { key, model };
}

export function createModel({ live = false, env = process.env, send = fetch } = {}) {
  const cfg = live ? deepSeekConfig(env) : null;
  const stats = { calls: 0, tokens: 0 };
  return {
    stats, label: live ? "DeepSeek · " + cfg.model : "离线演练 · 规则模拟模型，工具在本机运行",
    async chat(messages, tools) {
      stats.calls++;
      if (!live) return simulate(messages, tools);
      const response = await send("https://api.deepseek.com/chat/completions", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(45000),
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.key },
        body: JSON.stringify({
          model: cfg.model, messages, max_tokens: 750, thinking: { type: "disabled" },
          ...(tools.length ? { tools } : {}),
        }),
      });
      if (!response.ok) {
        const hint = {401: "请检查 Key", 402: "请检查余额", 429: "请求过快，请稍后再试"}[response.status];
        throw new Error("DeepSeek HTTP " + response.status + "，" + (hint ?? "请检查模型名和服务状态"));
      }
      const data = await response.json();
      stats.tokens += data.usage?.total_tokens || 0;
      const choice = data.choices?.[0];
      if (choice?.finish_reason === "length") throw new Error("模型输出被截断，请缩短问题。");
      if (choice?.message?.role !== "assistant") throw new Error("DeepSeek 缺少有效的 assistant 消息。");
      return choice.message;
    },
  };
}
