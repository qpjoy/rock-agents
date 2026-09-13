// 浏览器与 Node 测试共用的纯函数；没有网络、文件或凭证存储。
export function labEnv(values, masked = false) {
  const keys = ['BASE_URL', 'API_KEY', 'MODEL_NAME'];
  for (const key of keys) {
    const value = String(values[key] || '').trim();
    if (!value) throw new Error(`请填写 ${key}`);
    if (/[\r\n\x00"']/.test(value)) throw new Error(`${key} 请使用不含换行或引号的单行值`);
  }
  let url;
  try { url = new URL(values.BASE_URL.trim()); } catch { throw new Error('BASE_URL 应是完整的 http:// 或 https:// 地址'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('BASE_URL 请填写不含用户名、密码、查询参数或片段的 HTTP 服务地址');
  return '# 保存到项目根目录 .env；已有系统环境变量优先\n' + keys.map(key => `${key}="${key === 'API_KEY' && masked ? '••••••（已隐藏）' : values[key].trim()}"`).join('\n') + '\n';
}

export function labAgentTrace(quantity = 3, scenario = 'normal') {
  const question = `每份早餐 12 元，买 ${quantity} 份，一共多少钱？`;
  const messages = [{ role: 'user', content: question }];
  const frames = [];
  const push = (title, actor, input, action, output) => frames.push(JSON.parse(JSON.stringify({ title, actor, input, action, output, messages })));
  push('交代任务', '用户 → Node.js 程序', question, '建立消息列表。配置与聊天内容分开保存。', messages);
  push('读取配置', '根目录 .env → 模型客户端', ['BASE_URL', 'API_KEY', 'MODEL_NAME'], 'load-env.js 读取配置；lib/env.js 检查必填项。已有环境变量优先。', scenario === 'missing' ? 'API_KEY 未填写：停止，尚未发出请求。' : { baseURL: 'https://model.example/v1', apiKey: '（演练凭证，不放入消息）', model: 'teaching-model' });
  if (scenario === 'missing') return frames;
  push('提交消息和工具说明', 'Node.js 程序 → 模型服务', { messages, tools: [{ name: 'calculate', parameters: { price: 'number ≥ 0', quantity: 'integer ≥ 1' } }] }, '凭证用于服务认证；请求正文包含模型名、消息和工具说明。不是把整个项目或 .env 交给模型。', scenario === 'network' ? '模拟网络失败：停止，没有工具执行，也没有最终答案。' : '模拟服务收到请求。此页面没有联网。');
  if (scenario === 'network') return frames;
  const request = { role: 'assistant', content: '', tool_calls: [{ id: 'call_breakfast', name: 'calculate', arguments: { price: 12, quantity } }] };
  messages.push(request);
  push('模型提出工具请求', '模型服务 → Node.js 程序', '工具说明 + 用户问题', '教学规则固定选择 calculate；真实模型是否调用、参数是什么，由真实响应决定。此时还没有算钱。', request);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    push('检查参数并停止', 'Node.js 程序', request.tool_calls[0], '检查工具名和参数。实验台数量范围为 1–99；原 demo 要求正整数。', '数量不合法：不计算、不追加成功工具结果。');
    return frames;
  }
  const total = 12 * quantity;
  push('程序执行计算', 'Node.js 程序 → calculate 工具', { price: 12, quantity }, '工具被允许且参数通过检查后，程序执行乘法。模型的请求本身不是执行。', total);
  const toolResult = { role: 'tool', tool_call_id: 'call_breakfast', content: String(total) };
  messages.push(toolResult);
  push('工具结果写回消息', '工具 → Node.js 程序 → 模型服务', total, '用 tool_call_id 关联这次工具请求，把结果放回消息列表，再交给模型判断。', toolResult);
  const answer = { role: 'assistant', content: `${quantity} 份早餐共 ${total} 元。` };
  messages.push(answer);
  push('回答并结束', '模型服务 → 用户', toolResult, '本次演练用固定模板回答并停止；真实 Agent 可能继续请求工具，应用应设置循环和费用上限。', answer);
  return frames;
}
