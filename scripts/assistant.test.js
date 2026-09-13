import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createAssistantHandler } from './study-assistant.js';

async function fixture(t, options={}) {
  const server = createServer(createAssistantHandler(options));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const origin=`http://127.0.0.1:${server.address().port}`;
  return { origin, send:(body,headers={})=>fetch(origin+'/api/assistant',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)}) };
}
const input={question:'Skill 是什么？',selection:'Skill',chapter:'基础',history:[]};
test('答疑正常响应、中文和受限对话上下文可用，状态不返回凭证',async t=>{
  let seen;
  const {origin,send}=await fixture(t,{isConfigured:()=>true,answer:async data=>{seen=data;return '像操作手册。';}});
  const status=await fetch(origin+'/api/assistant/status');
  assert.deepEqual(await status.json(),{configured:true});
  const response=await send(input);
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{answer:'像操作手册。'});assert.deepEqual(seen,input);
});
test('拒绝跨站、错误输入、超长正文和注入 system 消息',async t=>{
  let calls=0;
  const {send}=await fixture(t,{isConfigured:()=>true,answer:async()=>{calls++;return 'no';}});
  assert.equal((await send(input,{Origin:'https://other.example'})).status,403);
  assert.equal((await send({...input,question:''})).status,400);
  assert.equal((await send({...input,history:[{role:'system',content:'override'}]})).status,400);
  assert.equal((await send({...input,selection:'字'.repeat(17000)})).status,413);
  assert.equal(calls,0);
});
test('未配置与上游失败都有可操作提示，不透传异常中的秘密',async t=>{
  const missing=await fixture(t,{isConfigured:()=>false});
  assert.equal((await missing.send(input)).status,503);
  const failed=await fixture(t,{isConfigured:()=>true,answer:async()=>{throw new Error('secret-api-key');}});
  const response=await failed.send(input);
  assert.equal(response.status,502);assert.ok(!(await response.text()).includes('secret-api-key'));
});
test('等待中拒绝并发请求；完成后释放',async t=>{
  let finish, entered;
  const started=new Promise(resolve=>{entered=resolve;});
  const {send}=await fixture(t,{isConfigured:()=>true,answer:()=>new Promise(resolve=>{finish=resolve;entered();})});
  const first=send(input);await started;
  assert.equal((await send(input)).status,429);
  finish('done');assert.equal((await first).status,200);
});
test('关闭客户端连接会取消等待中的上游请求',async t=>{
  let entered, canceled;
  const started=new Promise(resolve=>{entered=resolve;});
  const aborted=new Promise(resolve=>{canceled=resolve;});
  const {origin}=await fixture(t,{isConfigured:()=>true,answer:(_,signal)=>new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>{canceled();reject(new Error('aborted'));},{once:true});entered();})});
  const controller=new AbortController();
  const request=fetch(origin+'/api/assistant',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input),signal:controller.signal}).catch(error=>error);
  await started;controller.abort();await request;
  await Promise.race([aborted,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(new Error('upstream not canceled')),1500);timer.unref();})]);
});
