// 火山方舟（Volcengine Ark）适配器：真实出图 / 出片。
//
// ⚠️ 诚实声明：本仓库没有 ARK_API_KEY，这条路径**没有被实际跑通过**。
// 接口形状按火山方舟公开文档写：
//   出图   POST {base}/images/generations          （OpenAI 兼容形状）
//   出片   POST {base}/contents/generations/tasks   → { id }
//          GET  {base}/contents/generations/tasks/{id} → { status, content:{ video_url } }
// 端点和模型 id 都能用环境变量覆盖，文档改了不用改代码。
//
// 之所以把它单独放一个文件：上层（lib/imaging.js）只认一个接口形状，
// 换供应商 = 换这一个文件，图和编排的代码一行都不用动。

const BASE = () => process.env.ARK_BASE_URL ?? "https://ark.cn-beijing.volces.com/api/v3";
const KEY = () => process.env.ARK_API_KEY;

export function arkConfigured() {
  return Boolean(KEY()) && process.env.COMIC_MOCK !== "1";
}

async function call(pathname, { method = "POST", body, timeoutMs = 120000 } = {}) {
  const res = await fetch(`${BASE()}${pathname}`, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${KEY()}` },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) {
    const error = new Error(`火山方舟 ${res.status}：${text.slice(0, 300)}`);
    error.status = res.status;
    throw error;
  }
  return JSON.parse(text);
}

/** 出图：返回 PNG/JPEG 的原始字节，交给 AssetStore 体检后入库 */
export async function arkRenderFrame({ prompt, size = "1024x576", model = process.env.ARK_IMAGE_MODEL ?? "doubao-seedream-4-0" }) {
  const json = await call("/images/generations", {
    body: { model, prompt, size, response_format: "b64_json", watermark: false },
  });
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64) throw new Error("出图响应里没有 b64_json 字段");
  return Buffer.from(b64, "base64");
}

/**
 * 提交出片任务。注意它是**异步**的：这里只拿到一个 id，
 * 真正的等待由第 08 课的轮询节点负责，中间可以暂停、落盘、改天再续查。
 */
export async function arkSubmitClip({ prompt, imageUrl, seconds = 5, ratio = "16:9", model = process.env.ARK_VIDEO_MODEL ?? "doubao-seedance-2-5-260628" }) {
  const content = [{ type: "text", text: prompt }];
  if (imageUrl) content.push({ type: "image_url", image_url: { url: imageUrl } });
  const json = await call("/contents/generations/tasks", {
    body: { model, content, duration: Math.round(seconds), ratio, watermark: false, generate_audio: false },
  });
  if (!json?.id) throw new Error("出片任务响应里没有 id");
  return json.id;
}

/** 轮询出片任务。status: queued / running / succeeded / failed */
export async function arkPollClip(taskId) {
  const json = await call(`/contents/generations/tasks/${encodeURIComponent(taskId)}`, { method: "GET" });
  return {
    id: json.id,
    status: json.status,
    videoUrl: json?.content?.video_url ?? null,
    error: json?.error ?? null,
  };
}

/** 把生成结果下载成字节。下载来的东西同样要过 AssetStore 的体检，不能直接信。 */
export async function arkDownload(url, { timeoutMs = 120000, maxBytes = 64 * 1024 * 1024 } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`下载产物失败 ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error(`产物 ${buf.length} 字节，超过上限`);
  return buf;
}
