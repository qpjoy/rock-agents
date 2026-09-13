import { loadEnv } from '../../lib/load-env.js';
loadEnv();
const messages = [
  { role: 'system', content: '根据已知事实写通知，不补写未知信息。' },
  { role: 'user', content: '给同学写一份不超过 80 字的通知：周五 15 点在图书馆集合，带借书证。' },
];
if (!process.argv.includes('--live')) {
  console.log(JSON.stringify({ messages }, null, 2));
  console.log('离线预览：只展示输入，没有调用模型。添加 --live 才发送请求。');
} else {
  const { BASE_URL, API_KEY, MODEL_NAME } = process.env;
  if (!BASE_URL || !API_KEY || !MODEL_NAME) {
    console.error('缺少配置：请按 00 起步填写根目录 .env。');
    process.exitCode = 1;
  } else {
    try {
      const response = await fetch(BASE_URL.replace(/\/$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
        body: JSON.stringify({ model: MODEL_NAME, messages }),
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      const answer = result.choices?.[0]?.message?.content;
      if (typeof answer !== 'string') throw new Error('响应不含文本答案');
      console.log(answer);
    } catch (error) {
      console.error(/^HTTP \d+$/.test(error.message) ? error.message : '请求失败：检查网络、地址与响应格式。');
      process.exitCode = 1;
    }
  }
}
