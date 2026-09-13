function calculate({ price, quantity }) {
  if (!Number.isFinite(price) || price < 0 || !Number.isInteger(quantity) || quantity < 1) throw new Error('价格或数量不合法');
  return price * quantity;
}
// --invalid 用数量 0 模拟错误请求，验证程序不会直接执行。
const request = { name: 'calculate', arguments: { price: 12, quantity: process.argv.includes('--invalid') ? 0 : 3 } };
console.log('教学模拟：助手请求是固定的，程序真正执行计算。');
console.log('助手请求工具：', JSON.stringify(request));
try {
  if (request.name !== 'calculate') throw new Error('工具未注册');
  const result = calculate(request.arguments);
  console.log('程序计算，结果交回：', result);
  console.log(`助手回答（固定模板）：三份早餐共 ${result} 元。`);
  console.log('本例停止；真实 Agent 还需设置循环上限。');
} catch (error) {
  console.log(`工具执行失败：${error.message}`);
  process.exitCode = 1;
}
