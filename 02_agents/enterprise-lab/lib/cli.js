import { parseArgs } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createModel } from "./model.js";

const dataDir = fileURLToPath(new URL("../../../.tmp/enterprise-lab/", import.meta.url));

export async function start(url, { title, example, run, decide, follow = false }) {
  // 后面的课程引用本课函数时，不触发命令行入口。
  if (!process.argv[1] || pathToFileURL(process.argv[1]).href !== url) return;
  try {
    const options = { live: {type: "boolean"}, trace: {type: "boolean"}, help: {type: "boolean"} };
    if (follow) options.follow = {type: "string"};
    if (decide) Object.assign(options, {approve: {type: "string"}, reject: {type: "string"}});
    const {values, positionals} = parseArgs({ options, allowPositionals: true });
    console.log("【" + title + "】");
    if (values.help) {
      console.log("默认问题 " + example + "\n可传入自定义问题。--trace 展示工具返回，--live 启用 DeepSeek。");
      if (follow) console.log('--follow "追问" 在同一会话继续问。');
      if (decide) console.log("--approve ID 或 --reject ID 仅记录本地决定。");
      return;
    }
    if (values.approve !== undefined || values.reject !== undefined) {
      if ((values.approve !== undefined && values.reject !== undefined) || positionals.length || values.live) {
        throw new Error("每次只能指定一个本地审批动作，不能附带新需求或 --live。");
      }
      console.log("[本地回执] " + decide(dataDir, values.approve ?? values.reject, values.approve !== undefined));
      return;
    }
    const question = positionals.join(" ").trim() || example;
    const model = createModel(values);
    const ctx = { model, dataDir, trace: values.trace, log: console.log, follow: values.follow };
    console.log("[模式] " + model.label + "\n[用户] " + question);
    const answer = await run(ctx, question);
    console.log("[助手] " + answer);
    console.log("[统计] " + model.stats.calls + (values.live
      ? " 次模型请求 · 共 " + model.stats.tokens + " tokens" : " 次模拟推理 · 0 次网络请求"));
  } catch (err) {
    console.error("[错误] " + (err.name === "TimeoutError" ? "模型请求超时，请稍后重试。" : err.message));
    process.exitCode = 1;
  }
}
