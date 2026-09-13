import "../lib/load-env.js";
import { banner, step, tip } from "../lib/pretty.js";
banner("🔑", "起步：钥匙与文字用量");
step(1, "认识两种 token");
console.log("API Key / Auth Token：服务钥匙。模型 token：处理文字的计量单位。不能互换。");
step(2, "检查配置是否填写（不联网，也不检查凭证有效性）");
for (const key of ["BASE_URL", "API_KEY", "MODEL_NAME", "EMBEDDINGS_MODEL", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]) {
  const value = process.env[key];
  console.log(`${key}：${value && !value.includes('xxxx') ? '已填写' : '未填写或仍是占位符'}`);
}
tip("所有系列共用根目录 .env，系统环境变量优先。每家服务使用自己的凭证。");
tip("下一步：npm run lesson -- basics；准备好真实调用后再运行 npm run check。");
