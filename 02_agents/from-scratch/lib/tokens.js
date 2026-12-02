// lib/tokens.js —— token 粗略估算（教学用）
//
// 真实 token 数由模型服务的分词器决定，只有接口返回的 usage 字段才是准确值。
// 这里的估算只用来在离线课程里比较“哪种做法更省”，误差可能 ±30%。
// 经验规则：英文/数字约 4 个字符 1 token，中日韩文字约 1 个字 1 token。

const CJK = /[　-鿿＀-￯]/;

/** 估算一段文本的 token 数 */
export function estimate(text) {
  const s = String(text ?? "");
  let cjk = 0;
  let other = 0;
  for (const ch of s) (CJK.test(ch) ? cjk++ : other++);
  return cjk + Math.ceil(other / 4);
}

/** 估算一整个请求体（消息 + 工具描述都要算钱） */
export function estimateRequest({ messages = [], tools = [] } = {}) {
  const text = messages.map((m) => `${m.role}${m.content ?? ""}${JSON.stringify(m.tool_calls ?? "")}`).join("");
  return estimate(text) + estimate(JSON.stringify(tools)) + messages.length * 3;
}

/** 便于打印：1234 → "1,234" */
export const fmt = (n) => Number(n).toLocaleString("en-US");
