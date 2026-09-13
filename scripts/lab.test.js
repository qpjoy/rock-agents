import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { labEnv, labAgentTrace } from '../docs/lab-core.js';
const sample = { BASE_URL: 'https://model.example/v1', API_KEY: 'test#key with spaces', MODEL_NAME: 'teaching-model' };

test('下载配置能被项目原有读取器完整读取，已有环境变量优先', () => {
  // 在隔离临时项目运行原读取器，完全不读取工作区 .env。
  const parent = fileURLToPath(new URL('../.tmp/', import.meta.url));
  fs.mkdirSync(parent, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parent, 'rock-lab-test-'));
  try {
    fs.mkdirSync(path.join(dir, 'lib'));
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    fs.writeFileSync(path.join(dir, '.env'), labEnv(sample));
    fs.writeFileSync(path.join(dir, 'lib/load-env.js'), fs.readFileSync(new URL('../lib/load-env.js', import.meta.url)));
    const env = { ...process.env, MODEL_NAME: 'system-model' }; delete env.BASE_URL; delete env.API_KEY;
    const code = `import ${JSON.stringify(pathToFileURL(path.join(dir,'lib/load-env.js')).href)}; console.log(JSON.stringify({BASE_URL:process.env.BASE_URL,API_KEY:process.env.API_KEY,MODEL_NAME:process.env.MODEL_NAME}));`;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env, timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { ...sample, MODEL_NAME: 'system-model' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('配置预览隐藏凭证，拒绝换行注入、含凭证的 URL 和不完整字段', () => {
  assert.ok(!labEnv(sample, true).includes(sample.API_KEY));
  for (const key of Object.keys(sample)) {
    assert.throws(() => labEnv({ ...sample, [key]: '' }));
    assert.throws(() => labEnv({ ...sample, [key]: 'x\nINJECTED=value' }));
    assert.throws(() => labEnv({ ...sample, [key]: 'x"value' }));
  }
  for (const BASE_URL of ['javascript:alert(1)', 'https://user:pass@model.example/v1', 'https://model.example/v1?key=secret']) assert.throws(() => labEnv({ ...sample, BASE_URL }));
});
test('消息逐步增长，工具结果配对且计算结果随输入变化', () => {
  for (const quantity of [1, 3, 9]) {
    const frames = labAgentTrace(quantity);
    assert.equal(frames[0].messages.length, 1);
    assert.equal(frames[0].output.length, 1, '早期步骤不可提前出现未来消息');
    assert.equal(frames[2].input.messages.length, 1);
    assert.equal(frames[3].messages.length, 2);
    const result = frames[5].messages.at(-1);
    assert.equal(result.role, 'tool');
    assert.equal(result.tool_call_id, frames[3].output.tool_calls[0].id);
    assert.equal(result.content, String(quantity * 12));
    assert.equal(frames.at(-1).messages.length, 4);
    assert.ok(frames.at(-1).output.content.includes(String(quantity * 12)));
    assert.ok(!JSON.stringify(frames.at(-1).messages).includes('apiKey'));
  }
});
test('失败分支不伪造成功工具结果或最终回答', () => {
  const missing = labAgentTrace(3, 'missing'); assert.equal(missing.length, 2);
  const network = labAgentTrace(3, 'network'); assert.equal(network.length, 3);
  for (const quantity of [0, -1, 1.5, 100, NaN]) {
    const frames = labAgentTrace(quantity);
    assert.equal(frames.at(-1).title, '检查参数并停止');
    assert.ok(!frames.at(-1).messages.some(m => m.role === 'tool'));
  }
  for (const frames of [missing, network]) assert.equal(frames.at(-1).messages.length, 1);
});
test('实验台、读取说明与依赖菜单随单 HTML 打包', () => {
  const html = fs.readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const data = JSON.parse(html.match(/<script id="course-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.ok(data.pages.find(p => p.id === 'lab').html.includes('Node.js'));
  assert.equal(JSON.parse(data.sources['package.json']).scripts.lesson, 'node scripts/run.js');
  const ui = fs.readFileSync(new URL('../docs/immersive-lab.js', import.meta.url), 'utf8');
  assert.ok(!/\b(fetch|localStorage|sessionStorage|eval)\s*[.(]/.test(ui));
  assert.ok(html.includes('function mountImmersiveLab()'));
});
