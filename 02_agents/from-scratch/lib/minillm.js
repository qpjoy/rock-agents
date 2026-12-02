// lib/minillm.js —— 内置「模拟模型」MiniLLM（零依赖，离线可跑）
//
// ⚠️ 它不是模型，是一台按关键词走的状态机。
//    它存在的唯一理由：让你在没有 API Key 的时候，也能看到**真实的报文形状**
//    —— tool_calls 怎么长、usage 怎么回、流式分片怎么切。
//    真实模型的不确定性、推理能力、胡说八道，必须配好根目录 .env 才能体验。
//
// 它严格产出 OpenAI 兼容的响应结构，所以课程代码对真模型和它**一字不改**。
// 读完本文件，你就懂了「模型到底返回了什么」这件事的全部细节。

import { estimate, estimateRequest } from "./tokens.js";

// ───────────────── 意图表：关键词 → 需要依次完成的工具 ─────────────────
const INTENTS = [
  { id: "refund", test: /退款|退钱|退货|不想要了/, plan: ["get_order", "quote_refund", "issue_refund"] },
  { id: "visit", test: /上门|维修|师傅|预约|修一下/, plan: ["get_order", "book_visit"] },
  { id: "coupon", test: /优惠券|补偿|赔|券/, plan: ["issue_coupon"] },
  { id: "order", test: /订单|物流|发货|什么时候到|到哪/, plan: ["get_order"] },
  { id: "policy", test: /保修|政策|规定|能不能退|易损件|噪音|分贝|时段/, plan: ["search_policy"] },
];
const KEYWORDS = [
  [/保修|质保|电机|电池/, "保修"], [/退货|无理由/, "退货"], [/上门|维修|时段|预约/, "上门"],
  [/退款|到账|几天/, "退款"], [/优惠券|补偿|券/, "补偿"], [/噪音|分贝|吵/, "噪音"],
];
const RECALL = /刚才|我说过|还记得|我的订单号是多少|之前说的/;
const OUT_OF_SCOPE = /天气|股票|彩票|写诗|编程题|汇率/;

export const MOCK_MODEL = "minillm-1";
let callSeq = 1; // 工具调用 id 必须每次不同，真实接口也是这样

/** 一次完整的「模型响应」。参数就是 OpenAI 的请求体。 */
export function miniChat(request) {
  const decision = decide(request);
  const prompt_tokens = estimateRequest(request);
  const message = { role: "assistant", content: decision.content ?? null };
  if (decision.toolCalls) {
    message.tool_calls = decision.toolCalls.map((tc, i) => ({
      id: `call_mini_${(callSeq++).toString().padStart(3, "0")}_${i}`,
      type: "function",
      function: { name: tc.name, arguments: JSON.stringify(tc.args) },
    }));
  }
  const completion_tokens = estimate(JSON.stringify(message));
  return {
    id: `chatcmpl-mini-${Math.random().toString(36).slice(2, 10)}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: MOCK_MODEL,
    system_fingerprint: "mock-minillm",
    choices: [{ index: 0, message, finish_reason: decision.toolCalls ? "tool_calls" : "stop", logprobs: null }],
    usage: { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens },
  };
}

/**
 * 同一个决定，改用流式分片发出来 —— 真实接口就是这样一片片吐的。
 * 产出的是**原始 SSE 文本**，所以第 05 课写的解析器对真模型同样有效。
 */
export async function* miniSSE(request) {
  const full = miniChat(request);
  const msg = full.choices[0].message;
  const head = { id: full.id, object: "chat.completion.chunk", created: full.created, model: full.model };
  const frame = (delta, finish = null) =>
    `data: ${JSON.stringify({ ...head, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;

  yield frame({ role: "assistant", content: "" });
  if (msg.tool_calls) {
    // 工具调用也是分片的：名字先到，参数一个字一个字拼。这就是流式最容易踩的坑。
    for (const [index, call] of msg.tool_calls.entries()) {
      yield frame({ tool_calls: [{ index, id: call.id, type: "function", function: { name: call.function.name, arguments: "" } }] });
      for (const piece of chunkString(call.function.arguments, 8)) {
        await tick();
        yield frame({ tool_calls: [{ index, function: { arguments: piece } }] });
      }
    }
    yield frame({}, "tool_calls");
  } else {
    for (const piece of chunkString(String(msg.content ?? ""), 6)) {
      await tick();
      yield frame({ content: piece });
    }
    yield frame({}, "stop");
  }
  yield "data: [DONE]\n\n";
}

const tick = () => new Promise((r) => setTimeout(r, Number(process.env.ROCK_MOCK_DELAY ?? 12)));
function* chunkString(text, size) {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}

// ───────────────── 决策：这一轮是请求工具，还是直接回答 ─────────────────
function decide(request) {
  const messages = request.messages ?? [];
  const allText = messages.map((m) => textOf(m)).join("\n");
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const ask = textOf(lastUser);
  const available = new Set((request.tools ?? []).map((t) => t.function?.name).filter(Boolean));
  const done = toolResults(messages);
  const wantsJSON = request.response_format?.type?.startsWith("json") || /只输出.*JSON|输出一个 JSON|JSON Schema/i.test(allText);

  if (wantsJSON) return { content: jsonAnswer(ask, allText, done) };

  // 只有「这次真的给了对应工具」时才认业务意图：没给工具就老实说话，不假装办成了事。
  const intent = INTENTS.find((i) => i.test.test(ask) && i.plan.some((n) => available.has(n)));

  // 教学开关：模拟「模型学不会停」的场景，用来验证循环上限真的有用。
  if (process.env.ROCK_STUBBORN === "1" && intent) {
    const name = intent.plan.find((n) => available.has(n));
    if (name) return { toolCalls: [{ name, args: argsFor(name, { ask, allText, done }) }] };
  }

  // 工具报错了：模型应该看懂错误并自己改参数（这才是把错误交回去的意义）。
  const lastError = done.at(-1)?.isError ? done.at(-1) : null;
  if (lastError) {
    const fixed = repair(lastError, { ask, allText, done, available });
    if (fixed) return fixed;
  }

  // 「刚才说的是什么」这类回忆型问题，答案只能来自上下文，不该去调工具。
  if (RECALL.test(ask)) return { content: chat(ask, allText, done, messages) };

  if (intent) {
    for (const name of intent.plan) {
      if (!available.has(name)) continue; // 没给我这个工具，就跳过这一步
      if (done.some((d) => d.name === name && !d.isError)) continue; // 这一步已经有结果了
      // 被审批拒绝的动作不重试：换成向用户解释（第 12 课）。
      if (done.some((d) => d.name === name && d.isError && /审批未通过|denied/.test(d.text))) continue;
      return { toolCalls: [{ name, args: argsFor(name, { ask, allText, done }) }] };
    }
    return { content: answerFor(intent.id, done, { ask, allText, messages }) };
  }

  // 只给了一个「提交型」工具，又要求整理结构化结果：把字段填进工具参数里（真模型也常这么做）。
  if (available.size === 1 && /工单|整理|分类|提取|submit/i.test(ask)) {
    const name = [...available][0];
    if (!done.some((d) => d.name === name)) return { toolCalls: [{ name, args: ticketPayload(allText, ask) }] };
  }

  // 没匹配到业务意图：检索工具优先（第 09 课的知识库问答）
  if (available.has("search_knowledge") && !done.some((d) => d.name === "search_knowledge")) {
    return { toolCalls: [{ name: "search_knowledge", args: { query: coreQuestion(ask) } }] };
  }
  return { content: chat(ask, allText, done, messages) };
}

function textOf(message) {
  if (!message) return "";
  if (typeof message.content === "string") return message.content;
  if (Array.isArray(message.content)) return message.content.map((p) => p.text ?? "").join("");
  return "";
}

/** 把历史里的工具结果整理成 [{name, text, parsed, isError}]，顺序即执行顺序。 */
function toolResults(messages) {
  const nameById = new Map();
  for (const m of messages) for (const call of m.tool_calls ?? []) nameById.set(call.id, call.function.name);
  return messages
    .filter((m) => m.role === "tool")
    .map((m) => {
      const text = textOf(m);
      let parsed = null;
      try { parsed = JSON.parse(text); } catch { parsed = null; }
      return {
        name: m.name ?? nameById.get(m.tool_call_id) ?? "unknown",
        text, parsed,
        // 失败的标志只有一个：结果里有 error 字段（执行器统一这么写）。
        // 别用关键词猜 —— 政策原文里就带着「超过」「上限」这些词。
        isError: parsed ? Object.hasOwn(parsed, "error") : /\berror\b/i.test(text),
      };
    });
}

/** 从对话里找订单号；找不到返回 null（第 01/07/08 课就靠这个区分「记住了」和「忘了」）。 */
const findOrderId = (text) => text.match(/SR-?\d{4}/i)?.[0].toUpperCase().replace(/^SR(?!-)/, "SR-") ?? null;

/** 从一段交接单/问题里取出真正要检索的那句话（去掉订单号和「用户诉求：」这类前缀）。 */
function coreQuestion(ask) {
  const cleaned = ask.replace(/订单号\s*SR-?\d{4}[。．.，,]?/g, "").replace(/用户诉求[:：]/g, "");
  const parts = cleaned.split(/[。\n]/).map((t) => t.trim()).filter(Boolean);
  return (parts[0] ?? cleaned).slice(0, 40);
}

function argsFor(name, ctx) {
  const { ask, allText, done } = ctx;
  // 上下文里没有订单号就不要编一个：留空让执行器报错，比假装查到更安全。
  const id = findOrderId(allText) ?? "";
  switch (name) {
    case "get_order": {
      // 用户只报了 4 位数字（没有 SR- 前缀）时，这里故意照原样传 —— 让你看见工具报错与自我纠正。
      const bare = ask.match(/(?<![\w-])(\d{4})(?![\w-])/);
      return { order_id: bare && !/SR-?\d{4}/i.test(ask) ? bare[1] : id };
    }
    case "search_policy": return { keyword: (KEYWORDS.find(([re]) => re.test(ask)) ?? [null, "保修"])[1] };
    case "search_knowledge": return { query: coreQuestion(ask) };
    case "quote_refund": return { order_id: id };
    case "issue_refund": {
      const quote = done.find((d) => d.name === "quote_refund")?.parsed;
      const order = done.find((d) => d.name === "get_order")?.parsed;
      return { order_id: id, amount: quote?.amount ?? order?.amount ?? 0 };
    }
    case "book_visit": {
      const weekend = /周末|周六|周日|休息日/.test(allText);
      const morning = /上午|早上/.test(ask);
      return { order_id: id, date: weekend ? "2026-12-06" : "2026-12-04", slot: morning ? "09:00-12:00" : "14:00-18:00" };
    }
    case "issue_coupon": {
      const want = Number(ask.match(/(\d+)\s*元/)?.[1] ?? 30);
      return { order_id: id, amount: want, reason: "配送延误补偿" };
    }
    default: return {};
  }
}

/** 看到错误之后怎么补救。只补救「能从上下文推出正确值」的情况，其余交回用户。 */
function repair(lastError, { ask, allText, available, done }) {
  const text = lastError.text;
  // 订单号写错或没写：能从上下文补就补，补不出来就问用户（而不是一直重试）。
  if (/order_id/.test(text) && /不符合格式|必填|格式不对/.test(text)) {
    const bare = allText.match(/(?<![\w-])(\d{4})(?![\w-])/);
    const fixed = findOrderId(allText) ?? (bare ? `SR-${bare[1]}` : null);
    if (fixed && available.has(lastError.name)) {
      return { toolCalls: [{ name: lastError.name, args: { ...argsFor(lastError.name, { ask, allText, done }), order_id: fixed } }] };
    }
    return { content: "我这边没有订单号，查不到对应订单。请提供订单号（形如 SR-1024），我再继续处理。" };
  }
  if (lastError.name === "issue_coupon" && /上限/.test(text)) {
    if (available.has("issue_coupon") && !done.some((d) => d.name === "issue_coupon" && !d.isError)) {
      return { toolCalls: [{ name: "issue_coupon", args: { order_id: findOrderId(allText) ?? "SR-1024", amount: 50, reason: "配送延误补偿（按上限）" } }] };
    }
  }
  if (/没有找到|not_found/.test(text)) return { content: "我按这个订单号查不到记录，能帮我核对一下订单号吗？格式形如 SR-1024。" };
  return null;
}

/** 有了工具结果之后，把结果说成人话。模板是固定的 —— 真模型这里会自由组织语言。 */
function answerFor(intent, done, { ask, messages = [] }) {
  const get = (name) => done.find((d) => d.name === name && !d.isError)?.parsed;
  const order = get("get_order");
  const refund = get("issue_refund");
  const quote = get("quote_refund");
  const visit = get("book_visit");
  const coupon = get("issue_coupon");
  const policy = get("search_policy");
  const blocked = done.find((d) => d.isError && /审批|approval|拒绝/.test(d.text));
  const blockedWhy = blocked?.parsed?.error?.message ?? blocked?.text?.slice(0, 60);
  // dry-run：只说「将要做什么」，绝不说成已经做了。
  const dry = done.find((d) => d.parsed?.dry_run);
  if (dry) {
    return `（预演）按计划将执行 ${dry.parsed.would_call}，参数 ${JSON.stringify(dry.parsed.args)}。本次没有真正执行，确认后再提交。`;
  }

  if (intent === "refund") {
    if (refund) return `已为订单 ${refund.order_id} 办理退款 ${refund.amount} 元，按原渠道 ${refund.channel} 退回，${refund.eta}到账。`;
    if (blocked) return `退款还没有执行：${blockedWhy}。我已经把工单转给主管，请稍等人工确认。`;
    if (quote) return `订单 ${quote.order_id} 实付 ${quote.amount} 元，${quote.reason}。是否需要我现在提交退款？`;
    return "我需要先查到订单才能算退款，能提供订单号吗？";
  }
  if (intent === "visit") {
    if (visit) return `已预约 ${visit.date} ${visit.slot} 上门，工单号 ${visit.ticket}，${visit.engineer}会提前联系你。`;
    return order ? `订单 ${order.order_id}（${order.product}）可以安排上门，你方便哪天？` : "请提供订单号，我来安排上门。";
  }
  if (intent === "coupon") {
    if (coupon) return `已发放 ${coupon.amount} 元补偿券，券码 ${coupon.code}，可在下次下单时使用。`;
    return "补偿券需要先确认订单和原因，能说明一下情况吗？";
  }
  if (intent === "order") {
    if (order) return `订单 ${order.order_id}（${order.product}）当前状态：${order.status}，预计${order.eta}。`;
    return "我没查到这个订单，麻烦核对订单号（形如 SR-1024）。";
  }
  if (intent === "policy") {
    const hit = policy?.hits?.[0];
    if (hit) return `按《${hit.title}》（${hit.id}）：${hit.text.slice(0, 80)}。需要我帮你走流程吗？`;
    return `政策库里没有查到和「${ask.slice(0, 12)}」相关的条款，我不能凭印象回答，建议转人工确认。`;
  }
  return chat(ask, "", done, messages);
}

/** 没有工具时的纯聊天回复。recall 分支完全依赖上下文：裁剪掉了就答不出来。 */
function chat(ask, allText, done, messages = []) {
  // 「请总结以上对话」：压缩记忆时会用到（第 07 课）。只保留能决定后续行为的事实。
  if (/总结|摘要|概括|summar/i.test(ask)) {
    const id = findOrderId(allText);
    const product = allText.match(/(扫地机器人|空气净化器|洗地机)\s*[A-Z]{2}-[A-Z0-9]+/)?.[0];
    const needs = ["退款", "维修", "投诉", "发票", "噪音", "地毯", "保修"].filter((k) => allText.includes(k));
    const parts = [id && `订单 ${id}`, product, needs.length ? `诉求涉及 ${needs.join("/")}` : null].filter(Boolean);
    return `对话要点：${parts.join("；") || "暂无关键信息"}。`;
  }
  // 「按执行结果给用户一句话答复」：计划-执行模式的收尾（第 10 课）。
  if (/执行结果|处理结果|汇总结果/.test(ask)) {
    const id = findOrderId(allText) ?? "该订单";
    const amount = allText.match(/"amount":\s*(\d+)/)?.[1];
    const eta = allText.match(/"eta":\s*"([^"]+)"/)?.[1];
    const visit = allText.match(/"ticket":\s*"([^"]+)"/)?.[1];
    if (amount && eta) return `订单 ${id} 的退款 ${amount} 元已提交，预计${eta}到账。`;
    if (visit) return `订单 ${id} 的上门工单 ${visit} 已创建，师傅会提前联系你。`;
    return `订单 ${id} 已处理完成，我把结果同步给你了。`;
  }
  // 自定义工具（第 16 课）返回了工单号这类结果：直接报告，不要绕回寒暄。
  const created = done.filter((d) => !d.isError).map((d) => d.parsed).find((p) => p?.ticket);
  if (created) return `工单 ${created.ticket} 已创建（${created.status ?? "已提交"}），我会继续跟进处理进度。`;
  const knowledge = done.find((d) => d.name === "search_knowledge" && !d.isError)?.parsed;
  if (knowledge?.hits?.length) {
    const top = knowledge.hits[0];
    return `根据《${top.title}》（${top.id}）：${String(top.text).slice(0, 80)}。以上来自站内政策库。`;
  }
  if (knowledge && !knowledge.hits?.length) return "资料库里没有能支持答案的内容，这个问题我不能回答，建议转人工。";
  if (RECALL.test(ask)) {
    const askedAboutOrder = /订单号|订单/.test(ask);
    const id = findOrderId(allText);
    if (askedAboutOrder) return id ? `你刚才说的订单号是 ${id}。` : "抱歉，我现在的上下文里没有订单号，能再说一次吗？";
    const previous = messages.filter((m) => m.role === "user").at(-2);
    const text = textOf(previous);
    return text ? `你刚才问的是：「${text.slice(0, 30)}」。` : "抱歉，我这边没有上一轮的内容，上下文里找不到。";
  }
  if (OUT_OF_SCOPE.test(ask)) return "这个问题超出了石头电器售后的范围，我只能帮你处理订单、保修、退换和上门维修。";
  if (/你能做什么|你是谁|介绍|你好|在吗/.test(ask)) {
    return "我是石头电器的售后助手小石，可以查订单、查保修政策、算退款、预约上门维修。";
  }
  if (/计划|步骤|怎么处理|流程/.test(ask)) {
    return "处理思路：1) 查订单确认状态；2) 查政策确认是否符合条件；3) 按政策执行退款或预约上门；4) 回复用户并留痕。";
  }
  return `我记下了：「${ask.slice(0, 30)}」。需要我查订单、查政策，还是安排上门？`;
}

/** 工单字段：第 06 课的结构化输出、第 11 课的专家 Agent 都用它。 */
export function ticketPayload(allText, topic = allText, id = null) {
  return {
    order_id: id ?? findOrderId(allText) ?? "SR-1024",
    category: /投诉/.test(allText) && !/退款|退货/.test(allText) ? "投诉"
      : /退款|退货/.test(allText) ? "退款" : /上门|维修/.test(allText) ? "维修" : "咨询",
    urgency: /急|马上|投诉/.test(allText) ? "高" : "中",
    summary: (allText.match(/订单 SR-\d{4}[^\n。]{0,30}/) ?? [topic])[0].slice(0, 36),
  };
}

/** 从对话里抽取「值得长期记住的事实」（第 08 课）。真模型这一步靠理解，这里靠正则。 */
export function factsFrom(allText) {
  const facts = [];
  const id = findOrderId(allText);
  const product = allText.match(/(扫地机器人|空气净化器|洗地机)\s*[A-Z]{2}-[A-Z0-9]+/)?.[0];
  if (/周末|周六|周日|只有周末/.test(allText)) facts.push({ key: "上门时间偏好", value: "只能周末在家" });
  if (/上午|早上/.test(allText)) facts.push({ key: "上门时段偏好", value: "上午 09:00-12:00" });
  if (product) facts.push({ key: "拥有产品", value: product });
  if (id) facts.push({ key: "最近订单", value: id });
  if (/公司名称|公司发票|专用发票/.test(allText)) facts.push({ key: "发票要求", value: "需要公司发票" });
  return facts;
}

/** 把一句话里的多个诉求拆成子任务，并指派给专家（第 11 课）。 */
export function splitPayload(allText) {
  const tasks = [];
  if (/保修|换新|易损件|政策|规定/.test(allText)) tasks.push({ need: "确认滤网是否在保修范围", expert: "policy" });
  if (/上门|维修|师傅|预约/.test(allText)) tasks.push({ need: "预约上门检测", expert: "ops" });
  if (/补偿|优惠券|延误|赔/.test(allText)) tasks.push({ need: "按延误发放补偿券", expert: "ops" });
  if (/退款|退货/.test(allText)) tasks.push({ need: "评估并执行退款", expert: "ops" });
  return tasks.length ? tasks : [{ need: "回答用户问题", expert: "policy" }];
}

/** 计划：撞墙重规划时会给出不同的步骤（第 10 课）。 */
const planPayload = (allText = "") =>
  /超出|不符合|不满足|走保修|协商/.test(allText)
    ? {
        goal: "超出无理由期，改走保修路径",
        steps: [
          { tool: "search_policy", why: "确认保修范围与易损件规则" },
          { tool: "get_order", why: "核对付款日期，判断是否还在保修期" },
          { tool: "book_visit", why: "安排上门检测，而不是直接退款" },
        ],
      }
    : {
        goal: "处理用户的售后诉求",
        steps: [
          { tool: "get_order", why: "确认订单状态" },
          { tool: "search_policy", why: "确认是否符合政策" },
          { tool: "issue_refund", why: "按政策执行退款" },
        ],
      };

/** 被要求输出 JSON 时的回复（第 06 课）。ROCK_SLOPPY=1 会故意加代码围栏和多余解释。 */
function jsonAnswer(ask, allText, done) {
  const id = findOrderId(allText) ?? "SR-1024";
  // 被要求「按错误修正」时，题目在历史里，不在这一句话里。
  const repairing = /不符合|修正|修复|改正|重新输出/.test(ask);
  const topic = repairing ? allText : ask;
  let payload;
  if (/拆解|子任务|分派|分工/.test(topic)) payload = { tasks: splitPayload(allText) };
  else if (/计划|步骤|plan/i.test(topic)) payload = planPayload(allText);
  else if (/事实|记忆|偏好|memory/i.test(topic)) payload = { facts: factsFrom(allText) };
  else if (/情绪|分类|工单|intent/i.test(topic)) payload = ticketPayload(allText, topic, id);
  else payload = { answer: chat(ask, allText, done), confident: true };
  const json = JSON.stringify(payload, null, 2);
  if (process.env.ROCK_SLOPPY === "1") return `好的，这是结果：\n\`\`\`json\n${json}\n\`\`\`\n如需调整请告诉我。`;
  return json;
}
