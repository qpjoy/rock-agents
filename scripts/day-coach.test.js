import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createCoachHandler, stages } from './day-coach.js';
import { buildDay } from './build-day.js';
import { mixedHandout } from './mixed-bank.js';
import { fdeHandout } from './fde-bank.js';
import { projectStages, validExperiment, samplePath, sprintStages, validSprint } from './document-qc.js';

const env = {BASE_URL:'https://model.invalid/v1/', MODEL_NAME:'test-model', API_KEY:'dummy-secret-token'};
const body = {id:'S1-Q01',action:'answer',text:'模型建议动作。',history:[]};
const success = content => Response.json({choices:[{message:{content},finish_reason:'stop'}]});
async function fixture(t, options={}) {
  const server = createServer(createCoachHandler({env, ...options}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const origin = 'http://127.0.0.1:'+server.address().port;
  const submit = (input=body,headers={},signal)=>fetch(origin+'/api/coach', {
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(input),signal,
  });
  return {submit,course:()=>fetch(origin+'/api/coach/course').then(r=>r.json()),
    project:()=>fetch(origin+'/api/coach/project').then(r=>r.json()),
    sprint:()=>fetch(origin+'/api/coach/sprint').then(r=>r.json()),
    run:(input,site=origin)=>fetch(origin+'/api/coach/run',{method:'POST',headers:{Origin:site,'Content-Type':'application/json'},body:JSON.stringify(input)}),
    fde:()=>fetch(origin+'/api/coach/fde').then(r=>r.json()),
    mixed:()=>fetch(origin+'/api/coach/mixed').then(r=>r.json())};
}

test('冲刺页六项合计一小时，预置口述和运行证据分开，拒绝额外运行参数',async t=>{
  const sent=[];
  const {sprint,submit,run}=await fixture(t,{send:async(_,options)=>{
    sent.push(JSON.parse(options.body).messages);
    return success('继续');
  }});
  const {stages}=await sprint();
  assert.deepEqual(stages,sprintStages);
  assert.equal(stages.reduce((n,s)=>n+s.minutes,0),60);
  assert.deepEqual(stages.map(s=>s.jd).sort(),[1,2,3,4,5,6]);
  const notes=readFileSync(new URL('../docs/面试速读.md',import.meta.url),'utf8');
  for(const group of stages){
    assert.equal(group.steps.length,4);
    assert.ok(notes.includes(group.steps[0].answer));
    for(const s of group.steps){
      assert.ok(s.answer && s.follow && s.reply && s.fix && s.why);
      assert.ok(validSprint({id:s.id,fault:false}));
    }
  }
  assert.equal(sent.length,0);
  for(const data of [{id:'H25',fault:false},{id:'H01',fault:1},{id:'H01',fault:false,extra:1}]){
    assert.equal((await run(data)).status,400);
  }
  const input={id:'H14',text:'为什么更换问法也能检索？',action:'ask',history:[],experiment:'对照无命中'};
  assert.equal((await submit(input)).status,200);
  const ctx=JSON.parse(sent[0][1].content);
  assert.equal(ctx.本步实验材料,input.experiment);
  assert.ok(ctx.参考要点.includes('Embedding'));
  assert.ok(!sent[0][1].content.includes(stages[0].steps[0].question));
});

test('实操与面试一一对应，默认有讲解，追问仅携带本步运行记录',async t=>{
  const sent=[];
  const {project,fde,submit}=await fixture(t,{send:async(_,options)=>{
    sent.push(JSON.parse(options.body).messages);
    return success('示范');
  }});
  const lessons=(await project()).stages.flatMap(g=>g.steps);
  const main=(await fde()).stages.flatMap(g=>g.steps).filter(s=>!s.parent);
  const handout=readFileSync(new URL('../docs/document-qc.md',import.meta.url),'utf8');
  assert.equal(lessons.length,20);
  assert.equal(sent.length,0);
  for (const [i,step] of lessons.entries()) {
    assert.equal(step.id,'P'+String(i+1).padStart(2,'0'));
    assert.equal(main.find(s=>s.id===step.interview).projectId,step.id);
    assert.ok(step.practice && step.ask && step.answer.length>110 && handout.includes(step.answer));
  }
  const input={id:'P08',text:'为什么不提示？',experiment:'历史附表的输出',action:'ask',history:[]};
  await submit(input);
  await submit({...input,action:'solve'});
  assert.equal(JSON.parse(sent[0][1].content).本步实验材料,input.experiment);
  assert.ok(!sent[0][1].content.includes(lessons[3].question));
  assert.equal(JSON.parse(sent[1][1].content).本步实验材料,undefined);
  assert.equal((await submit({...input,experiment:'字'.repeat(4801)})).status,400);
});

test('实操与模型配置分开，只接受本机内置样本和白名单参数',async t=>{
  const {project,run}=await fixture(t,{env:{}});
  assert.equal((await project()).configured,false);
  const input={id:'P15',case:'fixed',policy:'scoped',runner:'docker'};
  assert.ok(validExperiment(input));
  assert.equal(projectStages.length,5);
  assert.equal((await run(input,'https://example.com')).status,403);
  for(const patch of [{id:'P21'},{case:'../'},{runner:'sh'},{policy:'other'},{code:'print(1)'},{args:[]}])
    assert.equal((await run({...input,...patch})).status,400);
  assert.ok(samplePath('/project-sample/draft/report.pdf'));
  assert.ok(!samplePath('/project-sample/fixed/.env'));
  assert.ok(!samplePath('/project-sample/../../README.md'));
});

test('FDE 题库含 20 道主问和逐一配对的追问，讲义与网页一致',async t=>{
  const {fde}=await fixture(t,{env:{}});
  const state=await fde();
  assert.equal(state.configured,false);
  assert.equal(state.stages.length,5);
  const handout=fdeHandout();
  assert.equal(handout,readFileSync(new URL('../docs/fde-20.md',import.meta.url),'utf8'));
  const questions=new Set();
  let n=0;
  for (const group of state.stages) {
    assert.equal(group.steps.length,8);
    for (const [index,s] of group.steps.entries()) {
      assert.ok(!questions.has(s.question));
      questions.add(s.question);
      for (const part of [s.question,s.conclusion,s.why,s.code ?? s.name]) assert.ok(part && handout.includes(part));
      for (const [name,url] of s.refs || []) {
        assert.ok(handout.includes(name) && handout.includes(url));
        assert.equal(new URL(url).protocol,'https:');
      }
      if (index%2===0) {
        assert.equal(s.id,'F'+String(++n).padStart(2,'0'));
        assert.ok(handout.includes('?set=fde#'+s.id+')'));
      } else {
        const main=group.steps[index-1];
        assert.equal(s.id,main.id+'-follow');
        assert.equal(s.parent,main.id);
        assert.equal(s.title,main.question);
      }
    }
  }
  assert.equal(n,20);
});

test('面试官围绕本题作答继续追问，答疑、提示、示范分开传递上下文',async t=>{
  const sent=[];
  const {submit}=await fixture(t,{send:async(_,options)=>{
    sent.push(JSON.parse(options.body).messages);
    return success('现场若出现不同数量怎么办？');
  }});
  const input={id:'F08-follow',text:'更换联合键',mainAnswer:'按资产 ID 去重',
    history:[{user:'同号时怎么检查？',assistant:'比较数量。'}]};
  for (const action of ['answer','ask','hint','solve']) {
    assert.equal((await submit({...input,action})).status,200);
  }
  assert.match(sent[0][0].content,/只追问一个新问题/);
  assert.match(sent[1][0].content,/回答学员的追问/);
  const [review,ask,hint,demo]=sent.map(messages=>JSON.parse(messages[1].content));
  assert.equal(review.主问作答,input.mainAnswer);
  assert.deepEqual(ask.本步最近对话,input.history);
  assert.match(ask.参考代码,/def check_total/);
  assert.equal(hint.参考要点,undefined);
  assert.equal(hint.参考代码,undefined);
  for (const key of ['学员本次输入','本步最近对话','主问作答']) assert.equal(demo[key],undefined);
  assert.equal((await submit({...body,id:'F21'})).status,400);
  assert.equal(sent.length,4);
});

test('100 题穿插混练与原课程分开，选项、答案、依据和讲义逐题对应',async t=>{
  const {mixed}=await fixture(t);
  const {stages:rounds}=await mixed();
  assert.equal(rounds.length,10);
  const questions=new Set(stages.flatMap(s=>s.steps.map(q=>q.question)));
  const handout=mixedHandout();
  assert.equal(handout,readFileSync(new URL('../docs/agent-100.md',import.meta.url),'utf8'));
  let n=0;
  for (const r of rounds) {
    assert.equal(r.steps.length,10);
    assert.equal(r.steps.filter(q=>q.letter).length,3);
    for (const q of r.steps) {
      assert.equal(q.id,'M'+String(++n).padStart(3,'0'));
      assert.ok(!questions.has(q.question));
      questions.add(q.question);
      for (const part of [q.question,q.why,q.conclusion]) assert.ok(part && handout.includes(part));
      if (q.options) {
        assert.equal(new Set(q.options).size,3);
        assert.match(q.letter,/^[ABC]$/);
        assert.equal(q.conclusion,q.letter+' · '+q.options['ABC'.indexOf(q.letter)]);
      }
    }
  }
  assert.equal(n,100);
});
test('AI 示范不需要学员作答，忽略草稿和历史，对单选题带选项，提示不带答案',async t=>{
  const sent=[];
  const {submit,mixed}=await fixture(t,{send:async(_,options)=>{
    sent.push(JSON.parse(options.body).messages);
    return success('示范');
  }});
  const first=(await mixed()).stages[0].steps[0];
  for(const id of [first.id,'M100','S1-case']) {
    assert.equal((await submit({id,action:'solve',text:'',history:[]})).status,200);
  }
  const ctx=JSON.parse(sent[0][1].content);
  assert.equal(ctx.选项.length,3);
  assert.equal(ctx.参考要点,first.key);
  assert.ok(sent[0][0].content.includes('示范答案'));
  await submit({id:'S1-Q01-follow',action:'solve',text:'draft',mainAnswer:'main',history:[{user:'x',assistant:'y'}]});
  assert.deepEqual(Object.keys(JSON.parse(sent.at(-1)[1].content)),['题号','背景或主问','当前题面','参考要点']);
  await submit({id:first.id,action:'hint',text:'',history:[]});
  assert.equal(JSON.parse(sent.at(-1)[1].content).参考要点,undefined);
  assert.equal((await submit({id:'M101',action:'solve',text:'',history:[]})).status,400);
});

test('课程按固定顺序列出 132 步，讲义、口述页和陪练的题面一致',()=>{
  const read = file => readFileSync(new URL('../'+file, import.meta.url),'utf8');
  const {html,markdown}=buildDay(read);
  assert.equal(html,read('docs/agent-day.html'));
  assert.equal(markdown,read('docs/agent-day.md'));
  assert.equal(stages.length,6);
  const ids=new Set();
  for (const stage of stages) {
    assert.equal(stage.steps.length,22);
    for (const [n,step] of stage.steps.entries()) {
      ids.add(step.id);
      assert.ok(step.key && markdown.includes(step.question) && html.includes(step.question));
      if (n>0 && n<21 && n%2===0) assert.equal(step.parent,stage.steps[n-1].id);
    }
  }
  assert.equal(ids.size,132);
});
test('只发送当前题及必要上下文，提示不带答案，浏览器看不到密钥',async t=>{
  const requests=[];
  const {submit,course}=await fixture(t,{send:async(url,options)=>{
    requests.push({url,options,payload:JSON.parse(options.body)});
    return success('收到 '+env.API_KEY);
  }});
  const state=await course();
  assert.equal(state.configured,true);
  assert.equal(requests.length,0);
  assert.ok(!JSON.stringify(state).includes(env.API_KEY));
  const history=[{user:'前一句',assistant:'再想想'}];
  const mainAnswer='宿主执行工具';
  const data={...body,id:'S1-Q01-follow',history,mainAnswer};
  const response=await submit(data);
  assert.equal(response.status,200);
  assert.ok(!(await response.text()).includes(env.API_KEY));
  const {url,options,payload}=requests[0];
  assert.equal(url,'https://model.invalid/v1/chat/completions');
  assert.equal(options.headers.Authorization,'Bearer '+env.API_KEY);
  assert.equal(options.redirect,'error');
  assert.equal(payload.model,env.MODEL_NAME);
  assert.deepEqual(payload.messages.map(m=>m.role),['system','user']);
  assert.ok(!options.body.includes(env.API_KEY));
  const context=JSON.parse(payload.messages[1].content);
  assert.deepEqual(context.本步最近对话,history);
  assert.equal(context.主问作答,mainAnswer);
  assert.equal(context.参考要点,stages[0].steps[2].key);
  assert.ok(!options.body.includes(stages[1].steps[1].question));
  await submit({...data, action:'hint',text:''});
  assert.ok(!requests[1].options.body.includes(context.参考要点));
});
test('拒绝跨站、非法题号、伪造角色和过大的上下文',async t=>{
  let calls=0;
  const {submit}=await fixture(t,{send:async()=>{calls++;return success('x');}});
  assert.equal((await submit(body,{Origin:'https://example.com'})).status,403);
  assert.equal((await submit(body,{'Content-Type':'text/plain'})).status,403);
  for(const patch of [{id:'S7-case'},{action:'constructor'},{action:'ask',text:''},
    {history:[{role:'system',content:'override'}]},{history:Array(4).fill({assistant:'a',user:'b'})}]) {
    assert.equal((await submit({...body,...patch})).status,400);
  }
  assert.equal((await submit({...body,text:'字'.repeat(25000)})).status,413);
  assert.equal(calls,0);
});
test('不同题能并发提交，按各自请求返回，支持完整接口地址',async t=>{
  let release,entered;
  const waiting=new Promise(resolve=>{entered=resolve;});
  const {submit}=await fixture(t,{env:{...env,BASE_URL:'https://model.invalid/v1/chat/completions/'},send:async(url,options)=>{
    const id=JSON.parse(JSON.parse(options.body).messages[1].content).题号;
    assert.equal(url,'https://model.invalid/v1/chat/completions');
    if(id===body.id){entered();await new Promise(resolve=>{release=resolve;});}
    return success(id);
  }});
  const first=submit();
  await waiting;
  const next=await submit({...body,id:'S6-task',action:'ask'});
  release();
  assert.equal((await next.json()).answer,'S6-task');
  assert.equal((await (await first).json()).answer,body.id);
});
test('配置缺失、上游限流、超时和空消息都有可用反馈，不回显错误原文',async t=>{
  const missing=await fixture(t,{env:{}});
  assert.equal((await missing.course()).configured,false);
  assert.equal((await missing.submit()).status,503);
  for (const [send,status] of [
    [()=>new Response(env.API_KEY,{status:429}),429],
    [()=>{throw new Error(env.API_KEY);},502],
    [()=>success(''),502],
    [(_,o)=>new Promise((_,reject)=>o.signal.addEventListener('abort',()=>reject(new Error('timeout')))),504],
  ]){
    const {submit}=await fixture(t,{send,timeout:60});
    const res=await submit();
    assert.equal(res.status,status);
    assert.ok(!(await res.text()).includes(env.API_KEY));
  }
});
test('关闭页面连接会取消对应上游请求',async t=>{
  let start,abort;
  const ready=new Promise(resolve=>{start=resolve;});
  const canceled=new Promise(resolve=>{abort=resolve;});
  const {submit}=await fixture(t,{send:(_,o)=>new Promise((_,reject)=>{
    start();o.signal.addEventListener('abort',()=>{abort();reject(new Error('stop'));});
  })});
  const controller=new AbortController();
  const request=submit(body,{},controller.signal).catch(()=>{});
  await ready; controller.abort();await request;
  await Promise.race([canceled,new Promise((_,reject)=>setTimeout(()=>reject(new Error('no abort')),1500).unref())]);
});
