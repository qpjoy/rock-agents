const conceptCard=$('#concept-actions');
let hoverTimer, hideConceptTimer, conceptTerm='', conceptOrigin=null;
const conceptDestinations = [
  [/库存|采购|报价|审批条款|专家协作/,'enterprise'],
  [/skill|操作说明|操作手册/i,'skills'],[/javascript|json|promise|函数/i,'javascript'],[/prompt|提示词|上下文|token|模型|消息/i,'prompt'],
  [/工具|agent|智能体|循环|停止/i,'agent-loop'],[/rag|检索|搜索|向量|依据/i,'retrieval'],[/mcp|协议/i,'mcp'],[/编排|状态|审核|分支|协作/i,'advanced'],
  [/langchain|langgraph/i,'langchain'],[/claude/i,'claude'],[/漫剧|分镜|出片|ffmpeg|子图|审核令牌/i,'comic'],[/手写|从零|中间件|minillm/i,'scratch'],[/配置|凭证|nvm|node\.js|api key/i,'start'],
];
function hideConceptCard(restore=false) {
  clearTimeout(hoverTimer);clearTimeout(hideConceptTimer);conceptCard.hidden=true;
  if(restore && conceptOrigin?.isConnected)conceptOrigin.focus();
}
function showConceptCard(term, origin, focus=false, point=null) {
  clearTimeout(hoverTimer);clearTimeout(hideConceptTimer);
  conceptTerm=term.trim().slice(0,1000);conceptOrigin=origin;
  if(!conceptTerm)return;
  $('#concept-title').textContent=conceptTerm.length>75?conceptTerm.slice(0,75)+'…':conceptTerm;
  $('#concept-description').textContent='把图上的概念接到正文和学习操作。';
  $('#concept-links').replaceChildren();
  const tokens=conceptTerm.toLowerCase().split(/[\s、，,与及/]+/).filter(s=>s.length>1);
  const local=current.toc?.map(h=>({h,score:tokens.filter(t=>(h.text+' '+(current.assessment?.sections.find(q=>q.heading===h.id)?.explanation||'')).toLowerCase().includes(t)).length})).sort((a,b)=>b.score-a.score)[0];
  const addLink=(id,label,heading)=>{const link=document.createElement('a');link.href=href(id,heading?{heading}:{});link.textContent=label;link.onclick=()=>hideConceptCard();$('#concept-links').append(link);};
  if(local) {
    addLink(current.id,local.score?`定位本节：${local.h.text}`:'打开本章正文',local.h.id);
    const quiz=current.assessment?.sections.find(q=>q.heading===local.h.id);
    if(quiz&&local.score)addLink(current.id,'挑战本节测验','quiz-'+quiz.id);
  }
  const destinations=[...new Set(conceptDestinations.filter(([pattern])=>pattern.test(conceptTerm)).map(([,id])=>id))];
  // 具体实现优先留在当前系列，通用概念另提供基础入口。
  const sameSeries=DATA.pages.filter(p=>p.num && p.series===current.series && p.id!==current.id && tokens.some(t=>p.title.toLowerCase().includes(t))).slice(0,2);
  for(const page of sameSeries)addLink(page.id,`本系列：${page.title}`);
  for(const id of destinations.filter(id=>id!==current.id).slice(0,3))addLink(id,`相关课程：${PAGES.get(id).title}`);
  if(!local && !destinations.length)$('#concept-description').textContent='可以查找教材里的同名内容，或带着选中文字提问。';
  conceptCard.hidden=false;
  const rect=origin?.getBoundingClientRect() || {left:20,top:90,bottom:90};
  const width=conceptCard.offsetWidth,height=conceptCard.offsetHeight;
  let left=point?.x??rect.left,top=point?.y??rect.bottom+6;
  if(top+height>innerHeight-12)top=Math.max(12,(point?.y??rect.top)-height-6);
  conceptCard.style.left=Math.max(12,Math.min(left,innerWidth-width-12))+'px';
  conceptCard.style.top=Math.max(12,top)+'px';
  if(focus)conceptCard.querySelector('a,button').focus();
}
$('#concept-close').onclick=()=>hideConceptCard(true);
conceptCard.addEventListener('pointerenter',()=>clearTimeout(hideConceptTimer));
conceptCard.addEventListener('pointerleave',()=>{if(!conceptCard.contains(document.activeElement))hideConceptTimer=setTimeout(()=>hideConceptCard(),450);});
$('#concept-search').onclick=()=>{const term=conceptTerm;hideConceptCard();openAssistant(term);$('#assistant-search').click();};
$('#concept-ask').onclick=()=>{const term=conceptTerm;hideConceptCard();openAssistant(term);};
document.addEventListener('pointerdown',event=>{if(!conceptCard.contains(event.target)&&!event.target.closest('[data-node],#node-actions-button'))hideConceptCard();});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!conceptCard.hidden){event.preventDefault();hideConceptCard(true);}});
window.addEventListener('resize',()=>hideConceptCard());
document.addEventListener('scroll',event=>{if(!conceptCard.contains(event.target))hideConceptCard();},true);
window.addEventListener('hashchange',()=>hideConceptCard());
function bindConceptActions() {
  hideConceptCard();
  const graph=$('#graph');
  if(!graph)return;
  const label=node=>diagramModel().labels[Number(node.dataset.node)];
  graph.addEventListener('pointerover',event=>{
    const node=event.target.closest('[data-node]');if(!node || event.pointerType==='touch')return;
    if(node.contains(event.relatedTarget))return;
    clearTimeout(hideConceptTimer);clearTimeout(hoverTimer);
    hoverTimer=setTimeout(()=>showConceptCard(label(node),node),450);
  });
  graph.addEventListener('pointerout',event=>{
    const node=event.target.closest('[data-node]');if(!node||node.contains(event.relatedTarget))return;
    clearTimeout(hoverTimer);hideConceptTimer=setTimeout(()=>{if(!conceptCard.matches(':hover')&&!conceptCard.contains(document.activeElement))hideConceptCard();},450);
  });
  graph.addEventListener('contextmenu',event=>{const node=event.target.closest('[data-node]');if(!node)return;event.preventDefault();showConceptCard(label(node),node,true,{x:event.clientX,y:event.clientY});});
  graph.addEventListener('keydown',event=>{const node=event.target.closest('[data-node]');if(node&&(['Enter',' '].includes(event.key)||(event.shiftKey&&event.key==='F10'))){event.preventDefault();showConceptCard(label(node),node,true);}});
  graph.addEventListener('pointerup',event=>{const node=event.target.closest('[data-node]');if(node&&event.pointerType==='touch')showConceptCard(label(node),node,true);});
  const button=document.createElement('button');button.id='node-actions-button';button.textContent='当前节点操作';
  button.onclick=()=>showConceptCard(diagramModel().labels[selected],button,true);
  $('.step-controls')?.append(button);
  const help=document.createElement('p');help.className='diagram-note';help.textContent='悬停节点查看操作，右键 / Enter 打开菜单。触屏可点按节点；选择菜单项才跳转。正文选中文字后也可右键操作。';$('.visual-panel')?.append(help);
}
$('#reading').addEventListener('contextmenu',event=>{
  if(event.target.closest('[data-node]'))return;
  const selection=window.getSelection();
  if(selection&&!selection.isCollapsed&&$('#reading').contains(selection.anchorNode)&&$('#reading').contains(selection.focusNode)){
    event.preventDefault();showConceptCard(selection.toString(),event.target,true,{x:event.clientX,y:event.clientY});
  }
});
