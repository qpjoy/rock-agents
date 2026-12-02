// scripts/doctor.js —— 环境体检：npm run check
// 逐项检查你的环境是否就绪，并真实调用一次模型验证连通性。
import "../lib/load-env.js";
import { existsSync } from "node:fs";

const ok = (m) => console.log(`  ✅ ${m}`);
const bad = (m) => console.log(`  ❌ ${m}`);
const warn = (m) => console.log(`  ⚠️  ${m}`);

console.log("\n🩺 Rock Agents 环境体检\n");

// 1. Node 版本
const major = Number(process.versions.node.split(".")[0]);
if (major >= 20) ok(`Node.js ${process.versions.node}（>= 20，没问题）`);
else {
  bad(`Node.js ${process.versions.node} 太旧了，请升级到 20 或更高`);
  process.exit(1);
}

// 2. 依赖
if (existsSync(new URL("../node_modules/langchain", import.meta.url))) ok("依赖已安装（node_modules 就绪）");
else {
  bad("依赖未安装，请先运行：npm install");
  process.exit(1);
}

// 3. .env
const { BASE_URL, API_KEY, MODEL_NAME } = process.env;
if (!BASE_URL || !API_KEY || !MODEL_NAME || API_KEY.includes("xxxx")) {
  bad(".env 未配置。请复制 .env.example 为 .env 并填入你的模型服务信息");
  warn("想先不配置就上手：『从零手写 Agent』系列（npm run lesson -- scratch 00）会自动使用内置模拟模型，17 课都能跑完。");
  process.exit(1);
}
ok(`.env 已配置（${BASE_URL} / ${MODEL_NAME}）`);

// 4. 真实调用一次模型
console.log("\n  ⏳ 正在真实调用一次模型（说「你好」）...");
try {
  const { ChatOpenAI } = await import("@langchain/openai");
  const model = new ChatOpenAI({
    model: MODEL_NAME,
    apiKey: API_KEY,
    configuration: { baseURL: BASE_URL },
    maxRetries: 1,
    timeout: 30000,
  });
  const res = await model.invoke("请只回复两个字：就绪");
  ok(`模型连通！它说：「${res.content}」`);
} catch (e) {
  bad(`模型调用失败：${e.message}`);
  console.log(
    "\n  排查建议：\n" +
      "    · BASE_URL 是否以 /v1 结尾（大多数服务需要）？\n" +
      "    · API_KEY 是否有效、余额是否充足？\n" +
      "    · MODEL_NAME 是否拼写正确（见 .env.example 速查表）？\n" +
      "    · 网络是否可以访问该服务（部分海外服务需要代理）？\n",
  );
  process.exit(1);
}

// 5. 嵌入模型（可选）
const { EMBEDDINGS_BASE_URL, EMBEDDINGS_API_KEY, EMBEDDINGS_MODEL } = process.env;
if (EMBEDDINGS_BASE_URL && EMBEDDINGS_API_KEY && EMBEDDINGS_MODEL) {
  try {
    const { OpenAIEmbeddings } = await import("@langchain/openai");
    const emb = new OpenAIEmbeddings({
      model: EMBEDDINGS_MODEL,
      apiKey: EMBEDDINGS_API_KEY,
      configuration: { baseURL: EMBEDDINGS_BASE_URL },
      maxRetries: 1,
    });
    const v = await emb.embedQuery("测试");
    ok(`嵌入模型连通（${EMBEDDINGS_MODEL}，${v.length} 维）—— RAG 课程将使用真实嵌入`);
  } catch (e) {
    warn(`嵌入模型配置了但调用失败：${e.message}（RAG 课会降级为本地玩具嵌入器）`);
  }
} else {
  warn("未配置嵌入模型（可选）。RAG 课程（07/08）会用本地玩具嵌入器，照样能学。");
}

console.log("\n🎉 体检通过！开始你的修炼之旅：npm run lesson 00\n");
