// 只把模型名称和可用状态交给浏览器。请求地址、密钥与供应商的原始响应都留在后端。
export function modelInfo(env = process.env) {
  const {BASE_URL, MODEL_NAME, API_KEY} = env;
  if (!["true","1"].includes((env.WEATHER_LIVE_ENABLED ?? "true").trim().toLowerCase())) {
    return {enabled:false, reason:"服务器已关闭真实模式。可在 .env 设置 WEATHER_LIVE_ENABLED=true 后重新加载。"};
  }
  if (!BASE_URL || !MODEL_NAME?.trim() || !API_KEY?.trim() || /^sk-x+$/i.test(API_KEY)) {
    return {enabled:false, reason:"请在服务器 .env 填写 BASE_URL、MODEL_NAME 和 API_KEY，然后运行 bash deploy.sh reload。"};
  }
  let url;
  try { url=new URL(BASE_URL); } catch { /* 下方返回统一提示 */ }
  if (!url || url.username || url.password || url.search || url.hash ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) {
    return {enabled:false, reason:"请填写 HTTPS 模型接口根地址或本机回环地址，去掉凭证、查询参数和片段。"};
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9:/_.@+-]{0,159}$/.test(MODEL_NAME) || MODEL_NAME===API_KEY) {
    return {enabled:false, reason:"请检查 .env 里的 MODEL_NAME。"};
  }
  return {enabled:true, model:MODEL_NAME};
}

export class ModelError extends Error {
  constructor(message, usage) {
    super(message);
    this.usage=usage;
  }
}

export async function askModel(input, send = fetch) {
  const info=modelInfo();
  if (!info.enabled) throw new ModelError(info.reason);
  const url = new URL(process.env.BASE_URL.replace(/\/+$/, "") + "/chat/completions");
  let response;
  try {
    response = await send(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { Authorization: "Bearer " + process.env.API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ model: info.model, stream: false, messages: [
        { role: "system", content: "根据 evidence.rain 判断是否带伞，达到 50 输出建议带伞，低于 50 输出可以不带伞。只输出这两种短语之一。" },
        { role: "user", content: JSON.stringify(input) }
      ] })
    });
  } catch {
    throw new ModelError("模型请求失败，网络异常或超时");
  }
  if (!response.ok) throw new ModelError("模型请求失败 " + response.status);
  const body = await response.json().catch(() => null);
  const { prompt_tokens: a, completion_tokens: b } = body?.usage ?? {};
  const usage = [a,b].every(n => Number.isSafeInteger(n) && n >= 0) ? { input: a, output: b, total: a+b } : undefined;
  const content = body?.choices?.[0]?.message?.content;
  const advice = typeof content==="string" ? content.trim() : "";
  if (!["建议带伞", "可以不带伞"].includes(advice)) throw new ModelError("模型未按要求返回带伞建议，已拒绝该输出",usage);
  return { advice, usage };
}
