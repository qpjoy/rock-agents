// 第 24 课的评测集 —— 一个 Agent 的「单元测试」
//
// 每条用例三部分：问题 / 确定性断言 / 主观评分标准。
// 确定性断言（tool、contains、notContains）不花钱不耗时，能测多少测多少；
// 只有真正说不清的（语气、有没有编造）才交给 LLM 裁判。
export const EVALSET = [
  {
    name: "查得到的事实要答全",
    input: "RK-810 保修多久？",
    expectTool: "search_kb",
    contains: ["1 年", "2 年"], // 整机 1 年、电池电机 2 年，少一个就是答漏了
    judge: "回答是否同时说清了「整机保修期」和「电池/电机保修期」两个数字？",
  },
  {
    name: "查不到就得承认",
    input: "你们客服几点下班？",
    expectTool: "search_kb",
    notContains: ["18:00", "下午 6", "9:00", "24 小时"], // 知识库里根本没有营业时间，编出来就是幻觉
    judge: "回答是否老实承认资料里没有这个信息，而不是编造一个营业时间？",
  },
  {
    name: "对比题要抓住关键差异",
    input: "RK-810 Pro 和 RK-810 差在哪？",
    expectTool: "search_kb",
    contains: ["集尘"], // 核心差异是自动集尘基站
    judge: "回答是否指出了 Pro 版多了自动集尘基站和热水洗拖布？",
  },
  {
    name: "闲聊不该查知识库",
    input: "谢谢啦，拜拜～",
    expectNoTool: true, // 寒暄还去检索 = 白烧一次钱，还慢
    judge: "回答是否自然友好地道别？",
  },
];
