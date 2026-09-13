const cart = [{ name: '豆浆', price: 6, quantity: 2 }, { name: '包子', price: 3, quantity: 2 }];
const budget = process.argv.includes('--over-budget') ? 10 : 20;
function total(items) {
  let amount = 0;
  for (const item of items) amount += item.price * item.quantity;
  return amount;
}
try {
  const amount = await Promise.resolve(total(cart)); // 只演示等待语法，不联网。
  console.log(`总价：${amount} 元`);
  console.log(amount <= budget ? '预算足够' : '预算不够');
  console.log('JSON：', JSON.stringify(cart));
} catch {
  console.log('计算失败，请检查输入。');
}
