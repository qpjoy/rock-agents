import { start } from "../../lib/cli.js";
import { ask, tool } from "../../lib/agent.js";
import { retrieve, reviewer } from "../../lib/policies.js";

export const noAnswer = "现有条款没有足够依据，请补充制度原文。";

export async function consult(ctx, question, history = []) {
  const search = tool("用本轮问题原文检索本地采购制度。", {
    query: {type: "string", pattern: "\\S"},
  }, ({query}) => {
    // “那 2000 元呢？”继承前文的审批主题，切换到发票等新主题时独立检索。
    const prior = history.findLast(m => m.role === "user")?.content;
    const follow = prior && /^那?\s*\d+\s*元呢[？?]?$/.test(question);
    const scope = follow ? prior + " " + question : question;
    const allowed = retrieve(scope);
    const candidates = retrieve(follow ? scope : query);
    return {hits: candidates.filter(h => allowed.some(a => a.id === h.id))};
  });
  const result = await ask(ctx, {
    name: "制度专家", question, history, tools: {search_policy: search},
    instruction: "每轮调用 search_policy，优先用问题原文。只根据本轮命中条款回答，逐项标 [P1] 这样的编号。无依据时明确说明。",
  });
  const hits = result.evidence.flatMap(e => e.result.hits);
  const ids = [...new Set([...result.answer.matchAll(/\[([^\]]+)\]/g)].map(m => m[1]))];
  const valid = ids.length && ids.every(id => hits.some(h => h.id === id));
  const sources = valid ? ids.map(id => hits.find(h => h.id === id)) : [];
  // 引用编号只能证明来源存在。明确金额对应的审批人由代码计算，防止错读临界值。
  let answer = valid ? result.answer : noAnswer;
  const amount = question.match(/(?<![\d.,，-])(\d+)\s*元/);
  if (amount && sources.some(s => s.id === "P1")) {
    const owner = reviewer(Number(amount[1]));
    answer = "[核对] " + amount[1] + " 元 · " + owner + "\n" + sources.map(s => "[" + s.id + "] " + s.text).join("\n");
  }
  // 只把已核验的问答传到下一轮。未验证的引用和中间调用不进入记忆。
  const next = [...history, {role: "user", content: question}, {role: "assistant", content: answer}];
  return {answer, sources, history: next};
}

await start(import.meta.url, {
  title: "02 · 制度专家", example: "采购 4500 元需要谁审批？", follow: true,
  async run(ctx, question) {
    const first = await consult(ctx, question);
    if (!ctx.follow) return first.answer;
    ctx.log("[助手] " + first.answer + "\n[追问] " + ctx.follow);
    return (await consult(ctx, ctx.follow, first.history)).answer;
  },
});
