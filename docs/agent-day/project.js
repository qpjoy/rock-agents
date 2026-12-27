// 课程只发送预先定义的参数。网页没有执行用户代码的入口。
const $ = id => document.getElementById(id);
const inputs = ['sample','policy','runner'];
const selected = () => ({case:$('sample').value,policy:$('policy').value,runner:$('runner').value});
const key = (id, params) => 'lab.v1.'+[id,params.case,params.policy,params.runner].join('.');
const inflight = new Set();
const errors = new Map();
let step, result;

function describe(value) {
  if (value===null) return 'null · 未计算';
  if (Array.isArray(value)) return value.length ? value.map(describe).join('  /  ') : '无';
  if (typeof value==='object') return Object.entries(value).map(([k,v])=>k+'　'+describe(v)).join('\n');
  return String(value);
}

function paintResult(row) {
  result = row;
  $('runOutput').hidden = !row;
  $('source').open = false;
  $('runData').replaceChildren();
  if (!row) return;
  $('runTitle').textContent = row.title;
  $('downloadReport').hidden = !row.report;
  for (const [k,v] of Object.entries(row.data)) {
    const line = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = Array.isArray(row.data) ? '第 '+(Number(k)+1)+' 条' : k;
    const value = document.createElement('span');
    value.textContent = describe(v);
    line.append(name,value);
    $('runData').append(line);
  }
  $('source').querySelector('pre').textContent=row.code;
}

export function experimentContext() {
  return JSON.stringify({参数:selected(),本步结果:result?.data ?? '当前参数尚未运行',
    本步源码节选:result?.code.slice(0,2400)}).slice(0,4800);
}

export function openProject({read,write,mark,notice,next}) {
  $('lab').hidden=$('suggestion').hidden=false;
  $('lab').before($('key'));
  const tools=$('missed').parentElement;
  const toggle=document.createElement('button');
  toggle.id='projectTools';
  toggle.setAttribute('aria-expanded','false');
  toggle.textContent='进度与收藏';
  toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'));
  tools.before(toggle);
  $('answer').before($('ask'));
  $('key').querySelector('summary').textContent='AI 示范回答 · 预先写好，可直接阅读';
  for (const id of inputs) {
    const saved=read('lab.'+id);
    if ([...$(id).options].some(o=>o.value===saved)) $(id).value=saved;
    $(id).onchange=()=>{write('lab.'+id,$(id).value); refresh();};
  }
  $('suggestion').onclick=()=>{
    if (!$('text').value.trim()) {
      $('text').value=step.ask;
      $('text').dispatchEvent(new Event('input'));
    } else notice('已保留你正在写的问题。');
    $('text').focus();
  };
  $('downloadReport').onclick=()=>{
    if (!result?.report) return;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([result.report],{type:'text/markdown;charset=utf-8'}));
    a.download='QC-017-'+selected().case+'-'+selected().policy+'.md';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  };

  const nav=document.createElement('div');
  nav.className='labNav';
  const jump=document.createElement('button');
  jump.textContent='追问 AI ↓';
  jump.onclick=()=>{ $('text').scrollIntoView({block:'center'}); $('text').focus({preventScroll:true}); };
  const advance=document.createElement('button');
  advance.onclick=next;
  const current=document.createElement('b');
  nav.append(current,jump,advance);
  $('steps').after(nav);

  function refresh(fresh=false) {
    const params=selected(), token=key(step.id,params);
    const running=inflight.has(token);
    $('pdf').href='/project-sample/'+params.case+'/report.pdf';
    $('docx').href='/project-sample/'+params.case+'/assets.docx';
    const cmd=params.runner==='docker'
      ? 'docker run --rm --pull=never --network none --read-only --cap-drop ALL --security-opt=no-new-privileges --memory 192m --pids-limit 48 rock-document-qc:demo'
      : 'python lab.py';
    $('localCommand').querySelector('pre').textContent=cmd+' --step '+Number(step.id.slice(1))+' --case '+params.case+' --policy '+params.policy;
    $('runLab').disabled=running;
    $('runLab').textContent=running?'运行中…':'运行本步';
    const saved=read(token);
    let row=null;
    try { if (saved) row=JSON.parse(saved); } catch { write(token,''); }
    $('runState').textContent=errors.get(token) || (running?'正在运行，之前的结果会保留。'
      :row?(fresh?'本次运行':'上次运行记录')+' · '+row.time+' · '+inputs.map(id=>$(id).selectedOptions[0].textContent).join(' / '):'');
    $('runState').classList.toggle('warning', errors.has(token));
    paintResult(row);
  }

  $('runLab').onclick=async()=>{
    const id=step.id, params=selected(), token=key(id,params);
    if (inflight.has(token)) return;
    inflight.add(token);
    errors.delete(token);
    refresh();
    try {
      const response=await fetch('/api/coach/run',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id,...params})});
      const row=await response.json();
      if (!response.ok) { errors.set(token,row.error); return; }
      row.time=new Date().toLocaleString('zh-CN');
      write(token,JSON.stringify(row));
      mark(id);
    } catch { errors.set(token,'没有收到运行结果，请确认本地学习站正在运行。'); }
    finally {
      inflight.delete(token);
      if (key(step.id,selected())===token) {
        refresh(true);
        $('runState').scrollIntoView({block:'center'});
      } else notice(id+(errors.has(token)?' 运行失败':' 运行完成'));
    }
  };
  return s=>{
    step=s;
    current.textContent=s.id+' · '+s.name;
    advance.textContent=s.id==='P20'?'未运行步骤':'下一步 →';
    $('experiment').textContent=s.practice;
    $('interviewLink').href='coach.html?set=fde#'+s.interview;
    $('interviewLink').textContent='面试题 '+s.interview+' ↗';
    $('suggestion').textContent='试着问　'+s.ask;
    $('localCommand').open=false;
    $('guide').textContent='可以直接提问，也可以写下自己的回答，请 AI 点评。';
    refresh();
  };
}
