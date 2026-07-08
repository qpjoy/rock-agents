// lib/env.js —— 统一加载 .env 并做友好检查
// 所有课程的第一行都是 import 这个文件，保证环境变量已就绪。
import "dotenv/config";

const GUIDE = `
❌ 还没有配置模型服务！两步搞定：

   1. 复制根目录的 .env.example 为 .env
      （Windows:  copy .env.example .env  /  Mac & Linux:  cp .env.example .env）
   2. 打开 .env，填入你的 BASE_URL / API_KEY / MODEL_NAME
      （DeepSeek、Kimi、智谱、SiliconFlow、OpenRouter…… 任何 OpenAI 兼容接口都行）

   然后重新运行本课即可。配置说明见 .env.example 里的注释。
`;

/** 校验必需的环境变量，缺失时打印友好指引并退出。 */
export function requireEnv() {
  const missing = ["BASE_URL", "API_KEY", "MODEL_NAME"].filter(
    (k) => !process.env[k] || process.env[k].includes("xxxx"),
  );
  if (missing.length > 0) {
    console.error(GUIDE);
    console.error(`   （缺少或未填写：${missing.join(", ")}）\n`);
    process.exit(1);
  }
  return {
    baseURL: process.env.BASE_URL,
    apiKey: process.env.API_KEY,
    modelName: process.env.MODEL_NAME,
  };
}

/** 读取可选的嵌入模型配置；没配则返回 null（RAG 课会自动降级）。 */
export function optionalEmbeddingsEnv() {
  const { EMBEDDINGS_BASE_URL, EMBEDDINGS_API_KEY, EMBEDDINGS_MODEL } = process.env;
  if (!EMBEDDINGS_BASE_URL || !EMBEDDINGS_API_KEY || !EMBEDDINGS_MODEL) return null;
  return {
    baseURL: EMBEDDINGS_BASE_URL,
    apiKey: EMBEDDINGS_API_KEY,
    model: EMBEDDINGS_MODEL,
  };
}
