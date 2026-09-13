const task = process.argv.slice(2).find(arg => !arg.startsWith('--')) || '整理通知';
console.log('教学模拟：关键词匹配，不调用模型，不加载客户端 Skill。');
if (!task.includes('通知')) {
  console.log('不匹配：通知整理手册不能用于这个任务。');
} else {
  console.log('选择说明：检查时间、地点、携带物品；缺少的标记为待确认。');
  const notice = { 时间: '周五 15 点', 地点: process.argv.includes('--complete') ? '图书馆' : '', 携带物品: '借书证' };
  for (const [field, value] of Object.entries(notice)) console.log(`${field}：${value || '待确认'}`);
  console.log('交给用户核对，不自动发送通知。');
}
