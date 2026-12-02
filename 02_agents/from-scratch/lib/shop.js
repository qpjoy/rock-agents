// lib/shop.js —— 「石头电器」售后业务层（本系列所有课共用同一份数据）
//
// 这一层没有任何 AI：就是普通的查询和写入函数，像任何后端服务一样。
// 工具（tool）= 这些函数 + 一份给模型看的说明书。先把这件事分清，后面每一课都轻松。
//
// 约定：参数不合法时抛 ToolError（带 code），由工具执行器翻译成「模型能看懂的错误」。

export class ToolError extends Error {
  constructor(code, message, hint = "") {
    super(message);
    this.code = code;
    this.hint = hint;
  }
}

const ORDER_SEED = [
  {
    order_id: "SR-1024", customer: "林雨", product: "扫地机器人 RK-S7", amount: 2399,
    status: "已发货", eta: "明天 18:00 前", paid_at: "2026-11-28", channel: "微信支付",
  },
  {
    order_id: "SR-1058", customer: "林雨", product: "空气净化器 RK-F1", amount: 899,
    status: "已签收", eta: "已送达", paid_at: "2026-06-02", channel: "微信支付",
  },
  {
    order_id: "SR-2077", customer: "周可", product: "洗地机 RK-W3", amount: 1699,
    status: "已退款", eta: "已关闭", paid_at: "2026-10-11", channel: "银行卡",
  },
];

/** 政策库：第 09 课会把它做成检索工具，所以每条都写成一段可被检索的正文。 */
export const POLICIES = [
  {
    id: "P-01", title: "七天无理由退货",
    text: "签收之日起 7 天内，商品主体及包装配件齐全、未影响二次销售的，可申请无理由退货。退货运费由用户承担，大件商品可预约上门取件。超过 7 天不再适用无理由退货，但仍可走保修。",
  },
  {
    id: "P-02", title: "整机保修与易损件",
    text: "整机保修 12 个月，主电机与电池保修 24 个月。滤网、刷条、拖布等易损件不在保修范围内，属于消耗品，用户自行更换或购买。保修以付款日期为起算点，凭订单号查询。",
  },
  {
    id: "P-03", title: "上门维修与预约时段",
    text: "保修期内的非人为故障提供免费上门维修；超出保修期收取上门费 80 元加配件费。预约时段为每天 09:00-12:00、14:00-18:00，周末同样提供服务，偏远地区需额外一个工作日。",
  },
  {
    id: "P-04", title: "退款时效与到账渠道",
    text: "退款审核通过后按原支付渠道退回：微信支付 1-3 个工作日，银行卡 3-7 个工作日。退款金额以实付金额为准，使用过的优惠券不退，赠品需随货退回，否则按市场价折价扣除。",
  },
  {
    id: "P-05", title: "补偿优惠券发放规则",
    text: "因配送延误或服务问题造成不便时，客服可发放补偿优惠券，单笔上限 50 元，同一订单同一自然月仅限一次。超过上限需主管审批，不得对同一订单重复发放。",
  },
  {
    id: "P-06", title: "噪音与使用环境说明",
    text: "扫地机器人标准模式噪音约 58 分贝，静音模式约 48 分贝，适合夜间使用。地毯模式吸力增强，噪音会上升，属于正常现象，不作为质量问题受理。",
  },
];

let orders = [];
let visits = [];
let coupons = [];
let refunds = [];

/** 每节课开头调用一次，保证示例可复现。 */
export function reset() {
  orders = ORDER_SEED.map((o) => ({ ...o }));
  visits = [];
  coupons = [];
  refunds = [];
}
reset();

export const snapshot = () => ({ visits: [...visits], coupons: [...coupons], refunds: [...refunds] });

/** 查订单（只读） */
export function getOrder({ order_id }) {
  if (typeof order_id !== "string" || !/^SR-\d{4}$/.test(order_id.trim())) {
    throw new ToolError("bad_order_id", `订单号 ${JSON.stringify(order_id)} 格式不对`, "正确格式形如 SR-1024，请向用户确认后重试");
  }
  const found = orders.find((o) => o.order_id === order_id.trim());
  if (!found) throw new ToolError("not_found", `没有找到订单 ${order_id}`, "请让用户核对订单号");
  return found;
}

/** 关键词查政策（只读）。第 09 课会换成 BM25 检索。 */
export function searchPolicy({ keyword }) {
  if (!keyword || String(keyword).trim().length < 2) {
    throw new ToolError("bad_keyword", "关键词太短", "至少给两个字，例如「保修」「退货」");
  }
  const key = String(keyword).trim();
  const hits = POLICIES.filter((p) => p.title.includes(key) || p.text.includes(key));
  return { keyword: key, hits: hits.map((p) => ({ id: p.id, title: p.title, text: p.text })) };
}

/** 算退款金额（只读，不写库） */
export function quoteRefund({ order_id }) {
  const order = getOrder({ order_id });
  const days = daysSince(order.paid_at);
  const noReason = days <= 7;
  return {
    order_id: order.order_id, amount: order.amount, channel: order.channel,
    days_since_paid: days, no_reason_window: noReason,
    eligible: noReason || order.status === "已发货",
    reason: noReason ? "在 7 天无理由期内" : "超出 7 天无理由期，需走保修或协商",
  };
}

/** 真的退钱（写操作，高风险：第 12 课给它加审批门） */
export function issueRefund({ order_id, amount }) {
  const order = getOrder({ order_id });
  if (!Number.isFinite(amount) || amount <= 0) throw new ToolError("bad_amount", "退款金额不合法", "金额应为正数");
  if (amount > order.amount) {
    throw new ToolError("over_amount", `退款 ${amount} 元超过实付 ${order.amount} 元`, "最多只能退实付金额");
  }
  if (order.status === "已退款") throw new ToolError("duplicate", `订单 ${order_id} 已经退过款`, "不要重复退款");
  order.status = "已退款";
  const record = { order_id, amount, channel: order.channel, eta: order.channel === "微信支付" ? "1-3 个工作日" : "3-7 个工作日" };
  refunds.push(record);
  return record;
}

/** 预约上门（写操作） */
export function bookVisit({ order_id, date, slot }) {
  getOrder({ order_id });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new ToolError("bad_date", "日期格式应为 YYYY-MM-DD", "例如 2026-12-06");
  const slots = ["09:00-12:00", "14:00-18:00"];
  if (!slots.includes(slot)) throw new ToolError("bad_slot", `时段 ${slot} 不可选`, `只能选 ${slots.join(" 或 ")}`);
  const record = { order_id, date, slot, engineer: "李师傅", ticket: `V-${1000 + visits.length}` };
  visits.push(record);
  return record;
}

/** 发补偿券（写操作，高风险：单笔上限 50 元） */
export function issueCoupon({ order_id, amount, reason }) {
  getOrder({ order_id });
  if (!Number.isFinite(amount) || amount <= 0) throw new ToolError("bad_amount", "券面额不合法", "金额应为正数");
  if (amount > 50) throw new ToolError("over_limit", `单笔补偿上限 50 元，收到 ${amount} 元`, "超过上限需主管审批，见政策 P-05");
  if (coupons.some((c) => c.order_id === order_id)) {
    throw new ToolError("duplicate", `订单 ${order_id} 本月已发过补偿券`, "同一订单每月仅限一次");
  }
  const record = { order_id, amount, reason: reason ?? "服务补偿", code: `RK${7000 + coupons.length}` };
  coupons.push(record);
  return record;
}

/** 课程里把“今天”固定下来，保证每次运行结果一致。 */
export const TODAY = "2026-12-02";
function daysSince(date) {
  return Math.round((Date.parse(TODAY) - Date.parse(date)) / 86400000);
}
