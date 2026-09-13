import { banner, step, user, toolResult, ai, tip } from "../lib/pretty.js";
banner("📚", "图书馆问答：先查资料，再回答（离线模拟）");
const documents = [
  { id: "规则 1", topic: "借书", text: "每人最多借 3 本书，借期 14 天。" },
  { id: "规则 2", topic: "开门", text: "周末开放时间为 9:00 至 17:00。" },
];
const question = process.argv.slice(2).join(" ") || "一次可以借书几本？";
function search(question) {
  return documents.filter(document => question.includes(document.topic));
}
step(1, "收到问题"); user(question);
step(2, "按关键词查找资料");
const found = search(question);
toolResult(JSON.stringify(found));
step(3, "用找到的资料作答");
ai(found.length ? found.map(item => `${item.text} [${item.id}]`).join("\n") : "现有资料没有答案，请向图书管理员确认。");
tip("这里的回答是固定拼接。真实 RAG 会把资料交给模型组织语言，仍需核查依据。");
