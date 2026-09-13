import { banner, step, tip } from "../lib/pretty.js";
banner("🚌", "春游流程：认识编排（离线模拟）");
const state = { students: 20, budget: 1000, perPerson: process.argv.includes('--over-budget') ? 80 : 40, status: "准备中" };
step(1, "统计预算");
state.cost = state.students * state.perPerson;
console.log(`人数 ${state.students}，每人 ${state.perPerson}，合计 ${state.cost}，预算 ${state.budget}`);
step(2, "按条件决定下一步");
if (state.cost > state.budget) {
  state.status = "退回修改";
  console.log("超出预算 → 修改方案 → 重新核算。本次在此停止。");
} else {
  state.status = "等待老师审批";
  console.log("预算足够 → 等待老师审批。本例不会自动替老师同意。");
}
step(3, "交接状态"); console.log(state);
tip("这是固定流程，不是模型自主规划。真实暂停与恢复请看 LangGraph 第 11 课。");
