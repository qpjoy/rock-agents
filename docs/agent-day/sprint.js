const $=id=>document.getElementById(id);
const el=(tag,txt)=>{const item=document.createElement(tag);item.textContent=txt;return item;};
const click=(text,fn)=>{const b=el('button',text);b.onclick=fn;return b;};
const cache=new Map();
function get(k,d=''){
  try {return cache.get(k)??JSON.parse(localStorage.getItem('qc-sprint.1.'+k))??d;} catch{return cache.get(k)??d;}
}
function put(k,v){
  cache.set(k,v);
  try{localStorage.setItem('qc-sprint.1.'+k,JSON.stringify(v));}catch{$('msg').textContent='无法保存到浏览器，请先复制需要的内容。';}
}
const {stages,configured}=await fetch('/api/coach/sprint').then(r=>r.json());
let minute=0;
for (const [i,g] of stages.entries()){
  g.start=minute;minute+=g.minutes;
  g.steps.forEach((s,j)=>Object.assign(s,{group:i,pos:j}));
  $('mobile').add(new Option((i+1)+' · '+g.title+'　'+g.minutes+' 分钟',i));
}
const all=stages.flatMap(g=>g.steps), main=stages.map(g=>g.steps[0]);
let active;
const lookup=id=>all.find(s=>s.id===id);
const busy=new Map(), running=new Set(), problems=new Map();
const dialog=document.querySelector('dialog');
const flag=s=>get('star'+s.id,false), spoken=s=>get('said'+s.id,false);
const clock=n=>String(n).padStart(2,'0');
const demo=[
  '运行同一批材料。比较只看数字和先核对批次的两种结果。',
  '对照组只看退回件，改进版加入通过件和历史附表。',
  '演练人天预算。分别加入五种和一种模板，观察缺口。',
  '用合成工时比较 14 条和 3 条提示的总耗时。',
  '读取真实 PDF 与 Word，分别取委托方和被测单位。',
  '对照组模拟仅页眉有文字。改进版把 PDF 首页渲染成图片，调用本机 Tesseract 识别。请核对错字。',
  '比较递归读取所有行和只读顶层资产行，观察合并标题的跨度。',
  '把乙版报告切成只有数字的块，再补回标题、对象与批次。',
  '分别核对原稿与修订稿。看发现数、未关闭数和四条规则。',
  '用示例词典检查“安芯系统已完城检查”。对比是否保护产品名。',
  '比较保留和去掉公共模板的分数。留意真正改变的日期。',
  '对照演算 1000 项面试数据，然后用两个策略实际跑四份文件。',
  '把工具预算从 2 步改到 6 步。观察哪些证据还没取到。这里由 Python 规则选择工具。',
  '同一个问题先做字面检索，再用本机 BGE 中文模型计算语义向量，比较第一名。',
  '模拟一条模型指令。Python 实际校验输入并执行检索。观察多传机构参数时会怎样。',
  '用不存在的第 99 页和真实第 2 页测试引用校验。',
  '仅对本机临时端口做 TCP 测试。比较端口未监听和已监听两种状态。',
  '分别读取乙版冲突行和原稿重复行，注意合法的零。',
  '用 FastAPI 测试客户端分别提交未知和合法样本，观察 422 和 200。',
  '从两组合成日志计算 P95。推理耗时不变，找出排队带来的延迟。',
  '核对两份示例部署清单。需要真跑断网容器，请点关联项目步骤并选择断网容器。',
  '同一身份分别请求其他机构和本机构的条款，核对候选和日志。',
  '模拟 Ollama 离线和格式正确的响应。检查模型不可用时还保留了哪些硬规则结果。',
  '实测四组材料。比较新旧策略，区分程序版本的回归与单份报告的签收。'];
function go(s,scroll=true){
  active=s; put('last',s.id);
  history.replaceState(null,'','#'+s.id);
  const g=stages[s.group];
  $('heading').textContent=g.title;
  $('period').textContent=clock(g.start)+'–'+clock(g.start+g.minutes)+' 分钟 · 必备要求 '+g.jd;
  $('label').textContent=s.id+' · '+(s.pos?'延伸题':'本章主问')+' · 青禾 QC-017';
  for(const k of ['question','answer','why','reply','fix']) $(k).textContent=s[k];
  $('follow').textContent='面试官追问　'+s.follow;
  $('try').textContent=demo[all.indexOf(s)];
  $('lab').href='coach.html?set=project#'+s.lab;
  $('text').value=get('draft'+s.id);
  $('deep').open=$('source').open=false;
  $('answer').hidden=false;$('hide').textContent='遮住答案';
  $('card').hidden=false;
  $('mobile').value=String(s.group);
  $('next').textContent=s.group===5?'六问复盘 →':'下一主问 →';
  nav();outputs();chat();
  if(scroll)document.querySelector('main').scrollIntoView();
}
function nav(){
  const g=stages[active.group];
  $('chapters').replaceChildren(...stages.map((group,i)=>{
    const btn=click('',()=>go(group.steps[0]));
    btn.append(el('b',clock(i+1)),el('span',group.title),el('small',group.minutes+' 分'));
    btn.setAttribute('aria-current',i===active.group);
    return btn;
  }));
  $('units').replaceChildren(...g.steps.map(s=>{
    const btn=click((spoken(s)?'✓ ':'')+(s.pos?'':'主问 · ')+s.label,()=>go(s));
    btn.setAttribute('aria-current',s===active);
    return btn;
  }));
  $('mark').textContent=flag(active)?'★ 已标记':'☆ 标记';
  $('done').setAttribute('aria-pressed',spoken(active));
  $('done').textContent=spoken(active)?'已口述 ✓':'标为已口述';
  $('bar').max=main.length;
  $('bar').value=main.filter(spoken).length;
  $('count').textContent='主问 '+$('bar').value+'/6 · 选练 '+(all.filter(spoken).length-$('bar').value)+'/18';
  $('saved').textContent='标记 '+all.filter(flag).length;
}
function outputs(){
  const id=active.id, pending=running.has(id);
  $('fault').disabled=$('good').disabled=pending;
  $('state').textContent=pending?'正在运行本地 Python…':problems.get('lab'+id)||'';
  const lines=['在 document-qc 目录激活 sprint 环境后执行','python sprint/run.py '+id+' --fault','python sprint/run.py '+id];
  $('results').replaceChildren();
  for (const n of [1,0]){
    const row=get('run'+id+n,null);
    if(!row) continue;
    $('results').append(el('small',(n?'对照':'改进版')+' · 本机运行记录 · '+row.time),el('pre',JSON.stringify(row.data,null,2)));
    if(lines.length===3)lines.push('',row.code);
  }
  if(lines.length===3)lines.push('','运行任一实验后，这里会显示实际执行的函数。');
  $('code').textContent=lines.join('\n');
}
async function run(fault){
  const id=active.id;
  if(running.has(id))return;
  running.add(id);problems.delete('lab'+id);outputs();
  try {
    const r=await fetch('/api/coach/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,fault})});
    const row=await r.json();
    if(!r.ok)throw Error(row.error);
    put('run'+id+Number(fault),{...row,time:new Date().toLocaleTimeString()});
  }catch(e){problems.set('lab'+id,e.message);}
  finally {running.delete(id);if(active.id===id)outputs();}
}
function chat(){
  const id=active.id;
  $('turns').replaceChildren(...get('chat'+id,[]).flatMap(t=>[el('strong','我 · '+t.user),el('p',t.assistant)]));
  $('ask').disabled=$('review').disabled=!configured||busy.has(id);
  $('text').readOnly=busy.has(id);
  $('cancel').hidden=!busy.has(id);
  $('msg').textContent=!configured?'请先在项目根目录 .env 设置 BASE_URL、API_KEY、MODEL_NAME，再重启服务。':busy.has(id)?'AI 正在回答，可先看其他题。':problems.get(id)||'';
}
async function ask(action){
  const id=active.id, text=$('text').value.trim();
  if(!text){$('text').focus();$('msg').textContent='先写下想问的问题或自己的回答。';return;}
  if(busy.has(id)||!configured)return;
  const ctrl=new AbortController();busy.set(id,ctrl);problems.delete(id);chat();
  const turns=get('chat'+id,[]);
  const history=turns.slice(-3).map(t=>({user:t.user.slice(0,1200),assistant:t.assistant.slice(0,1600)}));
  const bad=get('run'+id+1,null),good=get('run'+id+0,null);
  const experiment=JSON.stringify({说明:$('try').textContent,对照:bad?.data,改进:good?.data,代码:(good||bad)?.code?.slice(0,2100)}).slice(0,4800);
  try{
    const r=await fetch('/api/coach',{method:'POST',signal:ctrl.signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id,action,text,experiment,history})});
    const answer=await r.json();
    if(!r.ok)throw Error(answer.error);
    put('chat'+id,[...turns,{user:text,assistant:answer.answer+(answer.incomplete?'（回复被截断）':'')}]);
    if(!answer.incomplete){put('draft'+id,'');if(id===active.id)$('text').value='';}
  }catch(e){problems.set(id,(ctrl.signal.aborted?'已取消':e.message)+'，草稿已保留。');}
  finally{busy.delete(id);if(active.id===id){chat();$('text').scrollIntoView({block:'center'});}}
}
function list(saved){
  $('dialogTitle').textContent=saved?'复习标记':'六问速读 · 每题试讲 45 秒';
  $('list').replaceChildren();
  for(const s of saved?all.filter(flag):main){
    $('list').append(click(s.id+' · '+s.question,()=>{dialog.close();go(s);}),el('p',s.answer));
  }
  if(!$('list').children.length)$('list').textContent='点题目右侧的星号，下次从这里复习。';
  dialog.showModal();dialog.scrollTop=0;
}
$('text').oninput=()=>put('draft'+active.id,$('text').value);
$('ask').onclick=()=>ask('ask');$('review').onclick=()=>ask('answer');
$('cancel').onclick=()=>busy.get(active.id)?.abort();
$('good').onclick=()=>run(false);$('fault').onclick=()=>run(true);
$('mark').onclick=()=>{put('star'+active.id,!flag(active));nav();};
$('done').onclick=()=>{put('said'+active.id,!spoken(active));nav();};
$('hide').onclick=()=>{$('answer').hidden=!$('answer').hidden;$('hide').textContent=$('answer').hidden?'查看示范':'遮住答案';};
$('mobile').onchange=()=>go(main[Number($('mobile').value)]);
$('saved').onclick=()=>list(true);$('quick').onclick=()=>list(false);
$('close').onclick=()=>dialog.close();
$('jump').onclick=()=>{$('text').scrollIntoView({block:'center'});$('text').focus({preventScroll:true});};
$('next').onclick=()=>main[active.group+1]?go(main[active.group+1]):list(false);
const locate=()=>lookup(location.hash.slice(1))||lookup(get('last'))||main[0];
go(locate(),false);
addEventListener('hashchange',()=>go(locate()));
function remaining(){return Math.max(0,get('end')?Math.ceil((get('end')-Date.now())/1000):get('left',3600));}
function tick(){
  const left=remaining();
  $('reset').hidden=left===3600&&!get('end');
  $('timer').textContent=left===0?'时间到 · 复盘':$('reset').hidden?'开始 60 分钟':(get('end')?'暂停 ':'继续 ')+clock(Math.floor(left/60))+':'+clock(left%60);
}
$('timer').onclick=()=>{
  if(!remaining())return list(false);
  if(get('end')){put('left',remaining());put('end',0);}else put('end',Date.now()+remaining()*1000);
  tick();
};
$('reset').onclick=()=>{put('end',0);put('left',3600);tick();};
tick();setInterval(tick,1000);
