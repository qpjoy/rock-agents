import test from "node:test";
import assert from "node:assert/strict";
import { captureStock } from "./capture-stock.js";

test("第 00 课离线抓取只保留正文，第一轮发送工具说明，不传库存、函数或凭证", async t => {
  t.mock.method(globalThis, "fetch", () => assert.fail("构建回放不应联网"));
  const traces = await captureStock();
  assert.deepEqual(traces.map(t => t.id), ["monitor", "keyboard", "headphone", "unclear", "forbidden"]);
  assert.doesNotMatch(JSON.stringify(traces), /offline-placeholder|authorization|bearer|api_key/i);
  for (const {question, requests, replies} of traces) {
    assert.equal(requests.length, replies.length);
    const first = requests[0];
    assert.deepEqual(first.messages.map(m => m.role), ["system", "user"]);
    assert.match(first.messages[0].content, /先调用 stock/);
    assert.equal(first.messages[1].content, question);
    assert.equal(first.tools.length, 1);
    const spec = first.tools[0].function;
    assert.equal(spec.name, "stock");
    assert.deepEqual(spec.parameters.properties.item.enum, ["显示器", "键盘", "耳机"]);
    assert.deepEqual(spec.parameters.required, ["item"]);
    assert.doesNotMatch(JSON.stringify(first), /"stock":|"price":|"run":|catalog\[/);
  }
});

test("第 00 课三种商品均由工具回传库存，保留调用编号与第二轮消息", async () => {
  const traces = await captureStock();
  for (const [i, item, stock] of [[0, "显示器", 3], [1, "键盘", 6], [2, "耳机", 0]]) {
    const {requests, replies, answer, error} = traces[i];
    const [first, second] = requests;
    assert.equal(requests.length, 2);
    assert.deepEqual(first.tools, second.tools);
    const [call] = replies[0].tool_calls;
    assert.equal(call.function.name, "stock");
    assert.deepEqual(JSON.parse(call.function.arguments), {item});
    assert.deepEqual(second.messages, [...first.messages, replies[0],
      {role: "tool", tool_call_id: call.id, content: JSON.stringify({item, stock})}]);
    assert.equal(replies[1].tool_calls, undefined);
    assert.equal(answer, "[库存记录] " + item + " · " + stock + " 件可用。");
    assert.equal(error, "");
  }
});

test("第 00 课遇到商品不明确先追问，故障注入的 quote 请求被白名单拒绝", async () => {
  const [,,, unclear, forbidden] = await captureStock();
  assert.equal(unclear.requests.length, 1);
  assert.equal(unclear.replies[0].tool_calls, undefined);
  assert.match(unclear.answer, /请指定一种商品/);
  assert.equal(unclear.error, "");
  assert.equal(forbidden.requests.length, 1);
  assert.equal(forbidden.replies[0].tool_calls[0].function.name, "quote");
  assert.equal(forbidden.answer, "");
  assert.match(forbidden.error, /无权调用工具 quote/);
});

test("独立图解与学习站同源，内嵌报文与五个案例一致，源码对应当前版本", async () => {
  const {readFileSync} = await import("node:fs");
  const read = file => readFileSync(new URL("../"+file, import.meta.url), "utf8");
  const lab = read("docs/stock-lab.html");
  const course = JSON.parse(read("docs/index.html").match(/<script id="course-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(course.stockLab, lab);
  const payload = JSON.parse(lab.match(/<script id="payload" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(payload.traces, await captureStock());
  assert.equal(Object.keys(payload.sources).length, 6);
  for (const [name, source] of Object.entries(payload.sources)) {
    const dir = name==="main.js" ? "lessons/00-stock" : "lib";
    assert.equal(source,read("02_agents/enterprise-lab/"+dir+"/"+name));
  }
  assert.doesNotMatch(lab,/offline-placeholder|<script[^>]+src=|<link[^>]+href=|\/\* LAB_/i);
});
