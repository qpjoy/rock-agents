// lib/sse.js —— SSE 解析器（第 05 课手写一遍之后，抽到这里给后面的课复用）
//
// 服务端发送事件（Server-Sent Events）的格式极简：
//   data: {...}\n\n      一帧
//   data: [DONE]\n\n     结束
// 两个坑：① 一个 TCP 包可能切断一帧，必须自己缓冲；② 工具参数是一片片拼出来的。

/** 把原始文本片段流，解析成一个个 JSON 帧。 */
export async function* frames(rawChunks) {
  let buffer = "";
  for await (const chunk of rawChunks) {
    buffer += chunk;
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      for (const line of block.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") return;
        try { yield JSON.parse(payload); } catch { /* 忽略心跳或非法帧 */ }
      }
    }
  }
}

/**
 * 把帧流聚合成一条完整的助手消息（内容 + 工具调用），同时把文字增量交给回调。
 * @param {AsyncIterable<string>} rawChunks model.rawStream() 的产物
 * @param {(piece:string)=>void} [onText] 每来一小段文字就回调一次，用来做“边说边显示”
 */
export async function collect(rawChunks, onText) {
  const message = { role: "assistant", content: "" };
  const calls = [];
  let finish = null;
  for await (const frame of frames(rawChunks)) {
    const choice = frame.choices?.[0];
    if (!choice) continue;
    if (choice.finish_reason) finish = choice.finish_reason;
    const delta = choice.delta ?? {};
    if (delta.content) {
      message.content += delta.content;
      onText?.(delta.content);
    }
    for (const part of delta.tool_calls ?? []) {
      const slot = (calls[part.index] ??= { id: "", name: "", arguments: "" });
      if (part.id) slot.id = part.id;
      if (part.function?.name) slot.name = part.function.name;
      if (part.function?.arguments) slot.arguments += part.function.arguments;
    }
  }
  if (calls.length) {
    message.tool_calls = calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments } }));
    message.content = message.content || null;
  }
  return { message, finish };
}
