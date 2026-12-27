// 构建时离线运行第 00 课。用正式的请求序列化逻辑，在发送前拦截，只保留 JSON 正文。
import { checkStock } from "../02_agents/enterprise-lab/lessons/00-stock/main.js";
import { createModel } from "../02_agents/enterprise-lab/lib/model.js";
import { simulate } from "../02_agents/enterprise-lab/lib/simulate.js";

const cases = [
  ["monitor", "新团队需要 8 台显示器，现在有多少库存？"],
  ["keyboard", "键盘库存有多少？"],
  ["headphone", "耳机库存有多少？"],
  ["unclear", "仓库还有什么？"],
  ["forbidden", "显示器的采购报价是多少？"],
];

async function captureCase([id, question]) {
  const requests = [], replies = [];
  const model = createModel({
    live: true,
    env: {DEEPSEEK_API_KEY: "offline-placeholder", DEEPSEEK_MODEL: "deepseek-flash"},
    async send(_url, {body}) {
      const request = JSON.parse(body);
      requests.push(request);
      const message = simulate(request.messages, request.tools);
      // 唯一的故障注入，测试本地白名单会不会执行未注册的报价工具。
      if (id === "forbidden") {
        message.tool_calls[0].function = {name: "quote", arguments: '{"quantity":1}'};
      }
      replies.push(message);
      return Response.json({choices: [{message}]});
    },
  });
  const trace = {id, question, requests, replies, answer: "", error: ""};
  try {
    trace.answer = await checkStock({model, log() {}}, question);
  } catch (err) {
    if (id !== "forbidden" || err.message !== "库存助手 无权调用工具 quote") throw err;
    trace.error = err.message;
  }
  return trace;
}

export async function captureStock() {
  return Promise.all(cases.map(captureCase));
}
