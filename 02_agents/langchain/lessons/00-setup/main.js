// 第 00 课 · 出发前的热身
// 本课没有 LLM 调用，只是帮你确认心智模型 + 检查环境。
import "../../../../lib/load-env.js";
import { banner, step, tip, bold, green, yellow, cyan } from "../../../../lib/pretty.js";

banner("🧭", "第 00 课 · Agent 的心智模型");

step(1, "背下这个公式");
console.log(bold(cyan("   Agent = LLM + 工具 + 循环")));
console.log(`
   while (true) {
     const 回复 = await LLM(消息列表);
     if (回复.没有要调用的工具) return 回复;   // 完成！
     const 结果 = 执行工具(回复.想调用的工具);
     消息列表.push(回复, 结果);               // 塞回去，继续
   }
`);
tip("第 04 课你会亲手写出这个循环 —— 那一刻 Agent 的魔法就消失了，只剩工程。");

step(2, "检查你的环境");
const { BASE_URL, API_KEY, MODEL_NAME } = process.env;
if (BASE_URL && API_KEY && MODEL_NAME && !API_KEY.includes("xxxx")) {
  console.log(green(`   ✅ .env 已配置：${BASE_URL} / ${MODEL_NAME}`));
  console.log(green("   建议再跑一次 npm run check 做完整体检（会真实调用一次模型）"));
} else {
  console.log(yellow("   ⚠️  还没配置 .env —— 复制 .env.example 为 .env 并填入 3 行配置。"));
  console.log(yellow("   （不配置的话，从第 01 课开始就跑不动了哦）"));
}

step(3, "浏览知识图谱（强烈推荐）");
console.log("   npm run site   然后打开 http://localhost:4399");
console.log("   全部 25 课的知识地图都在那里，点节点可以看每课讲什么。");

console.log("");
console.log(bold(green("✅ 心智模型加载完毕。出发：npm run lesson 01 —— 让助手改写一条通知！")));
console.log("");
