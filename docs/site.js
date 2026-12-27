// 独立 HTML 的阅读器；正文离线读取，答疑模块仅在用户提交时连接本地模型代理。
const DATA=JSON.parse(document.getElementById('course-data').textContent);
const PAGES=new Map(DATA.pages.map(p=>[p.id,p]));
const $=s=>document.querySelector(s);
$('.skip').onclick=e=>{e.preventDefault();$('#reading').focus();$('#reading').scrollIntoView();};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const href=(id,more={})=>'#'+new URLSearchParams({page:id,...more});
function stored(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{toast('浏览器未允许保存；本次阅读仍可继续。');}}
const validLessons=new Set(DATA.pages.filter(p=>p.assessment).map(p=>p.id));
let quizRecords=stored('rock-learning-quizzes-v1',{});
if(!quizRecords || typeof quizRecords!=='object' || Array.isArray(quizRecords))quizRecords={};
const done=new Set(DATA.pages.filter(p=>chapterProgress(p,quizRecords).complete).map(p=>p.id));
let current=PAGES.get('home'),diagramMode='knowledge',selected=0;
let theme=stored('rock-learning-theme','light');
document.documentElement.dataset.theme=theme==='dark'?'dark':'light';
$('#theme').textContent=theme==='dark'?'浅色':'深色';
$('#theme').onclick=()=>{theme=theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;$('#theme').textContent=theme==='dark'?'浅色':'深色';save('rock-learning-theme',theme);};
$('#menu').onclick=()=>{const open=document.body.classList.toggle('menu-open');$('#menu').setAttribute('aria-expanded',String(open));};
let noticeTimer;
function toast(text){$('#notice').textContent=text;$('#notice').style.display='block';clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').style.display='none',2600);}
async function copy(text){try{await navigator.clipboard.writeText(text);toast('已复制');}catch{toast('无法自动复制，请选中文字后复制。');}}
function navLink(page){const origin=$('#search').value.trim()?(DATA.series.find(s=>s.id===page.series)?.title||page.group):'';return `<a href="${href(page.id)}" class="${page.id===current.id?'active':''}" ${page.id===current.id?'aria-current="page"':''}><span class="num">${page.num??'—'}</span><span>${origin?`<small style="display:block;font-size:10px">${esc(origin)}</small>`:''}${esc(page.title)}</span>${done.has(page.id)?'<span class="check" aria-label="已学完">✓</span>':''}</a>`;}
function navigation(){
  const term=$('#search').value.trim().toLowerCase();
  if(term){const matches=DATA.pages.filter(p=>(p.title+' '+(p.search||'')+' '+p.series).toLowerCase().includes(term)).sort((a,b)=>Number(b.title.toLowerCase().includes(term))-Number(a.title.toLowerCase().includes(term)));$('#navigation').innerHTML=matches.map(navLink).join('')||'<p class="empty">没有找到。可以试试中文名称或另一个关键词。</p>';$('#search-status').textContent=`找到 ${matches.length} 篇`;}
  else{
    $('#search-status').textContent='';
    const sections=[['起步与框架前基础',['home','start','lab','basics','javascript','prompt','skills','agent-loop','agents']],...DATA.series.map(s=>[s.title,DATA.pages.filter(p=>p.series===s.id).map(p=>p.id)]),['主题导读与进阶',['retrieval','advanced']],['内容与图表维护',['diagram-notes','case-review','teaching']]];
    $('#navigation').innerHTML=sections.map(([label,ids],i)=>`<details ${i===0||ids.includes(current.id)?'open':''}><summary>${esc(label)}</summary>${ids.map(id=>navLink(PAGES.get(id))).join('')}</details>`).join('');
  }
  $('#progress-text').textContent=`通关 ${done.size}/${validLessons.size}`;
  decorateNavigation();
}
$('#search').addEventListener('input',navigation);

function card(id,number,title,text){return `<a class="card" href="${href(id)}"><small>${esc(number)}</small><span class="arrow">↗</span><h3>${esc(title)}</h3><p>${esc(text)}</p></a>`;}
function home(){
  return `<section class="hero"><div class="eyebrow">LEARN BY SEEING · 看懂，再动手</div><h1>从一个日常问题，<br>看懂 AI 怎样工作。</h1><p class="lede">模型怎么回答，助手怎么调用工具，资料怎么变成依据？先看图理解，再阅读教程、运行 Node.js 案例。零基础和源码阅读，都有清楚的入口。</p><div class="hero-actions"><a class="primary" href="${href('start')}">从零开始学习 →</a><a class="card-link" href="${href('scratch-04')}">已有 Node.js 基础，直接手写 Agent 循环</a><a class="card-link" href="${location.protocol==='file:'?'agent-day.html':'coach.html'}">Agent 一日冲刺 · 逐题陪练 →</a><a class="card-link" href="interview.html">Agent 面试练习 · 12 题 →</a></div><div class="chips"><span class="chip">${DATA.pages.filter(page=>page.num).length} 节系列课程</span><span class="chip">每课配知识图与流程图</span><span class="chip">本地阅读 · 无需 API Key</span></div></section><div class="section-title"><h2>先走一遍整体路线</h2><span>主题导读关联知识，系列保留各自实现</span></div><div class="path-map">${[['start','00 起步','环境、钥匙与 token'],['basics','01 基础','从图书馆问答理解 AI'],['agents','02 Agent','选择一个技术系列'],['retrieval','03 检索','找到资料，再据此回答'],['mcp','04 MCP','认识工具之间的协议'],['advanced','05 进阶','编排、审核与协作']].map(([id,title,sub])=>`<a href="${href(id)}">${title}<small>${sub}</small></a>`).join('')}</div>${visualPanel()}<div class="section-title"><h2>进入一个完整技术系列</h2><span>同名功能不混用 API</span></div><div class="cards">${DATA.series.map((s,i)=>card(s.id,'系列 0'+(i+1),s.title,s.subtitle)).join('')}</div><div class="study-note"><strong>这三个概念先分开</strong>搜索负责找资料；RAG 让模型参考资料回答；Agent 根据结果决定下一步。MCP 是连接工具的协议，编排是安排工作步骤。它们会配合，但不是同一个东西。</div>${archifyPanel()}${reader()}`;
}

function architectureGraph(){return {labels:['命令与问题','Node.js 运行器','根目录配置','所属技术系列','工具与资料','外部模型服务'],positions:[[35,25],[285,25],[535,25],[285,185],[35,345],[535,345]],edges:[[0,1,'输入'],[1,3,'启动'],[2,3,'读取'],[3,4,'按需使用'],[3,5,'按需调用']],width:770,height:460,caption:'结构示意：配置共用，LangChain、Claude SDK、搜索、MCP 的实现与依赖独立。离线体验不需要外部模型。'};}
function workflowGraph(page){
  const labels=page.visual.steps;
  if(page.id==='enterprise-00')return {
    labels,positions:[[25,35],[285,35],[535,35],[535,225],[25,225]],
    edges:[[0,1,'需求'],[1,2,'查询'],[2,3,'库存记录'],[3,1,'继续判断'],[1,4,'已有依据']],
    width:770,height:365,caption:'用户提出的 8 台是需求量。助手收到只读工具查到的 3 台库存后，才有依据回答。'
  };
  if(page.id==='enterprise-02'||page.id==='enterprise-03'){
    const policy=page.id==='enterprise-02';
    return {
      labels,positions:[[285,20],[285,155],[35,310],[535,310]],
      edges:[[0,1,''],[1,2,policy?'有依据':'--approve ID'],[1,3,policy?'无依据':'--reject ID']],
      width:770,height:430,caption:policy?'检索只提供候选条款。核对条款内容后，选择引用或说明缺少依据。':'同一个草稿只记录一项决定，重复批准沿用本地回执。练习不会向供应商下单。'
    };
  }
  if(page.id==='enterprise-04')return {
    labels,positions:[[285,20],[35,160],[535,160],[285,300],[285,440]],
    edges:[[0,1,'查数量和价格'],[0,2,'查审批条件'],[1,3,'报价'],[2,3,'条款'],[3,4,'复核']],
    width:770,height:545,caption:'两位专家各自处理一份任务，可以同时开始。主笔等两份结果到齐，再将报价与审批条款放进同一份报告。'
  };
  if(page.id==='langchain-10')return {labels:['用户诉求','模型分类','对应窗口处理','整合最终结果'],positions:[[35,20],[285,20],[535,195],[35,195]],edges:[[0,1,'提交'],[1,2,'分类决定路由'],[2,3,'返回']],width:770,height:325,caption:'分类会选择一个处理窗口，而非依次执行所有窗口。具体分类枚举和窗口节点见本课源码。'};
  if(page.id==='langchain-04')return {labels:['用户问题','模型判断','执行工具','结果写回','最终回答'],positions:[[25,35],[285,35],[535,35],[535,225],[25,225]],edges:[[0,1,'消息'],[1,2,'需要工具'],[2,3,'执行结果'],[3,1,'继续判断'],[1,4,'无需工具']],width:770,height:365,caption:'实际工具循环的简化图：模型决定请求，程序执行；结果回到模型。仍需设置循环上限。'};
  if(page.id==='advanced')return {labels:['登记人数与单价','核算预算','等待老师审批','退回修改方案'],positions:[[285,20],[285,145],[35,300],[535,300]],edges:[[0,1,'计算'],[1,2,'预算足够'],[1,3,'超出预算']],width:770,height:420,caption:'两个结果是互斥分支。离线 demo 在等待审批或退回修改处结束，没有替老师批准。'};
  if(page.id==='langchain-11'||page.id==='claude-08')return {labels:['准备草稿或动作','暂停等待决定','批准后继续','拒绝或要求修改'],positions:[[285,20],[285,145],[35,300],[535,300]],edges:[[0,1,'请求审核'],[1,2,'批准'],[1,3,'拒绝 / 修改']],width:770,height:420,caption:page.id==='langchain-11'?'LangGraph 使用 interrupt 和 Command 恢复；修改后的草稿需要重新审核。':'Claude SDK 使用 canUseTool 处理实际工具请求，不是 LangGraph 的状态恢复 API。'};
  const positions=labels.map((_,i)=>[35+(i<3?i:5-i)*250,25+Math.floor(i/3)*175]);
  return {labels,positions,edges:labels.slice(1).map((_,i)=>[i,i+1,'']),width:770,height:labels.length>3?335:160,caption:'这是本课的简化学习主线，不是逐行调用图。具体分支、错误处理和数据结构请对照下方教程与源码。'};
}
function knowledgeGraph(page){
  const labels=[page.num?`第 ${page.num} 课的知识`:'核心知识',...page.visual.concepts];
  const positions=[[35,30+(page.visual.concepts.length-1)*50],...page.visual.concepts.map((_,i)=>[430,30+i*100])];
  return {labels,positions,edges:labels.slice(1).map((_,i)=>[0,i+1,'']),width:690,height:page.visual.concepts.length*100+35,caption:'连线表示本课涉及哪些知识，不表示执行顺序。悬停或右键节点查看阅读与答疑入口；切换到流程图理解先后关系。',noArrow:true};
}
function diagramModel(){return diagramMode==='architecture'?architectureGraph():diagramMode==='workflow'?workflowGraph(current):knowledgeGraph(current);}
function wrapLabel(label){
  const chunks=label.match(/[A-Za-z0-9_.-]+|./gu)||[],lines=[''];let width=0;
  for(const chunk of chunks){const units=[...chunk].reduce((n,c)=>n+(/[\x00-\x7f]/.test(c)?0.5:1),0);if(width+units>10.5&&lines.at(-1)){lines.push('');width=0;}lines[lines.length-1]+=chunk;width+=units;}
  return lines.slice(0,2).map((line,i)=>line.trim()+(i===1&&lines.length>2?'…':''));
}
function svgGraph(model){
  const w=195,h=78;
  const edgeSvg=model.edges.map(([from,to,label])=>{
    const [ax,ay]=model.positions[from],[bx,by]=model.positions[to];
    let x1=ax+w/2,y1=ay+h,x2=bx+w/2,y2=by;
    if(ay===by){x1=ax<bx?ax+w:ax;y1=ay+h/2;x2=ax<bx?bx:bx+w;y2=by+h/2;}
    else if(by<ay){x1=ax;y1=ay+h/2;x2=bx+w;y2=by+h/2;}
    if(model.noArrow){x1=ax+w;y1=ay+h/2;x2=bx;y2=by+h/2;}
    const mid=(y1+y2)/2,d=model.noArrow?`M${x1},${y1} H330 V${y2} H${x2}`:ay===by?`M${x1},${y1} H${x2}`:`M${x1},${y1} V${mid} H${x2} V${y2}`;
    return `<path class="wire" d="${d}" ${model.noArrow?'':'marker-end="url(#arrowhead)"'}/>${label?`<text class="edge-label" x="${(x1+x2)/2}" y="${ay===by?y1-10:mid-9}" text-anchor="middle">${esc(label)}</text>`:''}`;
  }).join('');
  return `<svg class="diagram" viewBox="0 0 ${model.width} ${model.height}" role="group" aria-label="${diagramMode==='knowledge'?'知识结构图':diagramMode==='workflow'?'流程图':'技术架构图'}"><defs><marker id="arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="arrow" d="M0 0 L10 5 L0 10z"/></marker></defs>${edgeSvg}${model.labels.map((label,i)=>{const [x,y]=model.positions[i];const lines=wrapLabel(label);return `<g class="node ${i===selected?'selected':''}" data-node="${i}" tabindex="0" role="button" aria-label="${esc(label)}" aria-pressed="${i===selected}"><rect class="box ${i===0&&model.noArrow?'core':''}" x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/><text class="node-number" x="${x+14}" y="${y+23}">${model.noArrow?(i===0?'主题':'概念 '+i):String(i+1).padStart(2,'0')}</text><text class="node-title" x="${x+14}" y="${y+48}">${lines.map((line,j)=>`<tspan x="${x+14}" dy="${j?20:0}">${esc(line)}</tspan>`).join('')}</text></g>`;}).join('')}</svg>`;
}
function visualPanel(){if(!current.visual)return '';return `<section class="visual-panel" aria-labelledby="visual-title"><div class="visual-heading"><div><h2 id="visual-title">先用图理解</h2><p>${esc(current.visual.scenario)}</p></div><button id="download-svg">下载 SVG</button></div><div class="tabs" aria-label="选择图表"><button data-mode="knowledge" aria-pressed="${diagramMode==='knowledge'}">知识结构</button><button data-mode="workflow" aria-pressed="${diagramMode==='workflow'}">${current.id==='home'?'学习路线':'流程图'}</button>${['home','agents'].includes(current.id)?`<button data-mode="architecture" aria-pressed="${diagramMode==='architecture'}">项目技术架构</button>`:''}</div><div class="diagram-scroll" id="graph"></div><p class="diagram-note" id="graph-caption"></p><div class="step-controls"><button id="previous-step" aria-label="上一个图表节点">← 上一步</button><button id="next-step" aria-label="下一个图表节点">下一步 →</button><span class="step-detail" id="step-detail" aria-live="polite"></span></div></section>`;}
function draw(){if(!current.visual)return;const model=diagramModel();selected=Math.min(selected,model.labels.length-1);$('#graph').innerHTML=svgGraph(model);$('#graph-caption').textContent=model.caption+' 小屏可横向滚动查看。';$('#step-detail').textContent=`${selected+1} / ${model.labels.length} · ${model.labels[selected]}`;$('#previous-step').disabled=selected===0;$('#next-step').disabled=selected===model.labels.length-1;}
function archifyPanel(){return `<details class="archify-details"><summary>打开完整 Agent 工具调用图 · Archify 实际生成</summary><p class="muted">按参与者分成泳道，显示工具结果返回模型的回路。可在图内缩放、切换主题或导出；图表已离线嵌入。<a href="${href('diagram-notes')}">查看调研与生成依据</a></p><iframe class="archify-frame" title="Archify 生成的 Agent 工具调用流程图" sandbox="allow-scripts allow-downloads" loading="lazy"></iframe></details>`;}
function reader(){return `<div class="read-tools"><h2>完整教程</h2><div class="actions">${current.codePath?'<button id="show-source">对照源码</button>':''}<button id="print">打印本章</button></div></div>${current.toc?.length?`<details class="toc"><summary>本章目录 · ${current.toc.length} 个小节</summary>${current.toc.map(h=>`<a href="${href(current.id,{heading:h.id})}">${esc(h.text)}</a>`).join('')}</details>`:''}<article class="article">${current.html}</article>`;}
function chapter(){
  const s=DATA.series.find(s=>s.id===current.series);
  const family=DATA.pages.filter(p=>p.series===current.series&&p.num);
  const index=family.findIndex(p=>p.id===current.id);
  return `<div class="breadcrumb"><a href="${href('home')}">学习手册</a><span>/</span>${s?`<a href="${href(s.id)}">${esc(s.title)}</a><span>/</span>`:''}<span>${esc(current.num?'第 '+current.num+' 课':current.group)}</span></div><div class="eyebrow">${esc(current.group)}${current.num?' · LESSON '+current.num:''}</div><h1>${esc(current.title)}</h1>${current.visual?`<p class="lede">${esc(current.visual.scenario)}</p>`:''}${current.command?`<div class="actions"><code id="run-command">npm run lesson -- ${esc(current.command)}</code><button id="copy-command">复制运行命令</button></div><p class="muted" style="font-size:12px">在仓库根目录执行课程命令；右下角答疑只有主动提交后才调用模型。</p>`:''}${current.id==='enterprise-00'?`<button class="primary stock-open" id="stock-open" aria-haspopup="dialog">打开交互图解 · 跟着消息读源码 →</button>`:''}${current.overview?`<div class="study-note"><strong>完整系列，独立实现</strong>${esc(s.subtitle)}。本系列的 MCP、RAG 和权限细节均在本系列内学习。</div><div class="series-list">${family.map(p=>`<a class="lesson-link" href="${href(p.id)}"><span class="num">${p.num}</span>${esc(p.title)}${done.has(p.id)?' ✓':''}</a>`).join('')}</div>`:''}${visualPanel()}${['langchain-04','agents'].includes(current.id)?archifyPanel():''}${current.visual?`<div class="study-note"><strong>带着这个问题往下读</strong>${esc(current.visual.question)}</div>`:''}${reader()}${current.num?`<div class="pager">${index>0?`<a href="${href(family[index-1].id)}">← ${esc(family[index-1].title)}</a>`:'<span></span>'}${index<family.length-1?`<a href="${href(family[index+1].id)}">${esc(family[index+1].title)} →</a>`:''}</div>`:''}`;
}
function openStockLesson(){
  const modal=document.createElement('dialog');
  modal.className='stock-lesson';
  modal.setAttribute('aria-label','库存助手交互图解');
  const frame=document.createElement('iframe');
  frame.title='第 00 课 · 交互式消息时序图';
  frame.sandbox='allow-scripts allow-popups allow-popups-to-escape-sandbox';
  const close=e=>{if(e.source===frame.contentWindow&&e.data==='stock-close')modal.close();};
  window.addEventListener('message',close);
  modal.addEventListener('close',()=>{window.removeEventListener('message',close);modal.remove();},{once:true});
  modal.append(frame);
  document.body.append(modal);
  frame.srcdoc=DATA.stockLab.replace('<html lang="zh-CN">','<html lang="zh-CN" data-theme="'+document.documentElement.dataset.theme+'">');
  modal.showModal();
  frame.focus();
}
function render(){
  const params=new URLSearchParams(location.hash.slice(1)),id=params.get('page')||'home';
  if(!PAGES.has(id)){$('#page').innerHTML=`<h1>没有找到这一章</h1><p>目录可能已经调整。</p><a href="${href('home')}">回到完整学习路线</a>`;return;}
  const changed=current.id!==id; current=PAGES.get(id);
  if(changed){diagramMode='knowledge';selected=0;}
  if(!['home','agents'].includes(current.id)&&diagramMode==='architecture')diagramMode='knowledge';
  document.title=current.title+' · Rock Agents';
  const source=params.get('source');
  if(source){$('#page').innerHTML=Object.hasOwn(DATA.sources,source)?`<div class="source-head"><a href="${href(current.id)}">← 返回本章</a><h2>${esc(source)}</h2><button id="copy-source">复制源码</button></div><p class="muted">源码只用于阅读，不在浏览器执行。</p><pre><code>${esc(DATA.sources[source])}</code></pre>`:`<h1>源码未包含在教材中</h1><a href="${href(current.id)}">返回本章</a>`;$('#copy-source')?.addEventListener('click',()=>copy(DATA.sources[source]));}
  else{
    $('#page').innerHTML=current.id==='home'?home():chapter();draw();
    $('#stock-open')?.addEventListener('click',openStockLesson);
    $('#show-source')?.addEventListener('click',()=>location.hash=href(current.id,{source:current.codePath}));
    $('#copy-command')?.addEventListener('click',()=>copy('npm run lesson -- '+current.command));
    $('#print')?.addEventListener('click',()=>window.print());
    $('#previous-step')?.addEventListener('click',()=>{selected=Math.max(0,selected-1);draw();});
    $('#next-step')?.addEventListener('click',()=>{selected++;draw();});
    document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{diagramMode=b.dataset.mode;selected=0;document.querySelectorAll('[data-mode]').forEach(t=>t.setAttribute('aria-pressed',String(t===b)));draw();});
    $('#download-svg')?.addEventListener('click',()=>{
      const clone=$('#graph svg').cloneNode(true),style=document.createElementNS('http://www.w3.org/2000/svg','style');
      clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
      style.textContent='.box{fill:#fff;stroke:#b9cbd0;stroke-width:1.5}.core,.selected .box{fill:#e9f5f2;stroke:#076b65}.wire{fill:none;stroke:#566773;stroke-width:1.6}.arrow{fill:#566773}text{fill:#182b36;font-family:Microsoft YaHei,sans-serif}.node-title{font-size:16px;font-weight:650}.node-number{font-size:12px;fill:#076b65}.edge-label{font-size:12px;paint-order:stroke;stroke:white;stroke-width:6px}';
      clone.prepend(style);const blob=new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=current.id+'-'+diagramMode+'.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    document.querySelectorAll('.article pre').forEach(pre=>{const wrap=document.createElement('div');wrap.className='code-wrap';pre.replaceWith(wrap);wrap.append(pre);const button=document.createElement('button');button.className='copy-code';button.textContent='复制';button.onclick=()=>copy(pre.textContent);wrap.append(button);});
    document.querySelectorAll('.archify-details').forEach(details=>details.addEventListener('toggle',()=>{const frame=details.querySelector('iframe');if(details.open&&!frame.srcdoc)frame.srcdoc=DATA.archify;}));
  }
  navigation();document.body.classList.remove('menu-open');$('#menu').setAttribute('aria-expanded','false');
  learningDetails();
  mountQuizzes();
  bindConceptActions();
  mountCasePlayer();
  mountImmersiveLab();
  const heading=params.get('heading');
  if(heading)requestAnimationFrame(()=>{const target=document.getElementById(heading);if(target){if(target.classList.contains('quiz-box'))target.open=true;target.scrollIntoView();}else toast('本节标题已调整，请通过本章目录定位。');});
  else if(changed||source)window.scrollTo({top:0,behavior:'instant'});
}
window.addEventListener('hashchange',render);
