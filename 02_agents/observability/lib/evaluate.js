// 独立于选日逻辑的测试基准。在线模式只能验算返回内容，无法验证天气预报本身。
const expected = {
  杭州:{今天:10,明天:85}, 上海:{今天:75,明天:15}, 北京:{今天:5,明天:60},
  广州:{今天:95,明天:25}, 成都:{今天:35,明天:75}, 深圳:{今天:65,明天:30}
};
export function evaluate(job, answer, rows) {
  if (job.id === "timeout") return Number(answer.status === "unknown" && answer.rain === undefined);
  if (answer.status !== "ok") return 0;
  const rain = job.id === "online" ? rows?.find(row=>row.day===job.day)?.rain : expected[job.city][job.day];
  return Number(Number.isFinite(rain) && answer.day === job.day && answer.rain === rain &&
    answer.advice === (rain >= 50 ? "建议带伞" : "可以不带伞"));
}
