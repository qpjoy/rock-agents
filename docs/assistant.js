// 阅读辅助只在点击“问模型”时请求本地后端，凭证不会进入浏览器。
let chatHistory = [], questionController = null, assistantReturnFocus = null;
const panel = $('#assistant-panel');
async function openAssistant(selection = '') {
  if (panel.hidden) assistantReturnFocus = document.activeElement;
  panel.hidden = false;
  $('#assistant-toggle').setAttribute('aria-expanded', 'true');
  if (selection) { $('#assistant-selection').value = selection.slice(0,1000); $('#assistant-question').value = '请用生活中的例子解释这个概念。'; }
  $('#assistant-question').focus();
  $('#ask-selection').hidden = true;
  try {
    if (location.protocol === 'file:') throw new Error();
    const response = await fetch('/api/assistant/status', { signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error();
    const state = await response.json();
    $('#assistant-status').textContent = state.configured ? '模型已配置 · 只有提交问题才调用' : '模型未配置 · 可先查教材，配置步骤见“00 起步”';
  } catch { $('#assistant-status').textContent = '当前可查本地教材；模型答疑需在终端运行 npm run site（服务已启动则先重启）。'; }
}
function closeAssistant() {
  panel.hidden = true;
  $('#assistant-toggle').setAttribute('aria-expanded', 'false');
  (assistantReturnFocus?.isConnected ? assistantReturnFocus : $('#assistant-toggle')).focus();
}
$('#assistant-toggle').onclick = () => panel.hidden ? openAssistant() : closeAssistant();
$('#assistant-close').onclick = closeAssistant;
panel.addEventListener('keydown', event => { if (event.key === 'Escape') closeAssistant(); });
function message(label, text) {
  const entry = document.createElement('div'); entry.className = 'assistant-message';
  const title = document.createElement('strong'); title.textContent = label;
  const body = document.createElement('div'); body.textContent = text;
  entry.append(title, body); $('#assistant-messages').append(entry);
  // 保留有限条界面记录，完整内容只在当前会话内使用。
  while ($('#assistant-messages').children.length > 16) $('#assistant-messages').firstElementChild.remove();
  entry.scrollIntoView({ block: 'nearest' }); return entry;
}
let selectedTerm = '';
function captureSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !$('#reading').contains(selection.anchorNode) || !$('#reading').contains(selection.focusNode)) { $('#ask-selection').hidden = true; return; }
  selectedTerm = selection.toString().trim().slice(0,1000);
  $('#ask-selection').hidden = !selectedTerm;
}
document.addEventListener('selectionchange', captureSelection);
$('#ask-selection').addEventListener('pointerdown', event=>event.preventDefault());
$('#ask-selection').onclick = ()=>openAssistant(selectedTerm);
$('#assistant-search').onclick = () => {
  const term = ($('#assistant-selection').value || $('#assistant-question').value).trim();
  if (!term) { $('#assistant-question').focus(); return; }
  const needle = term.toLowerCase();
  const matches = DATA.pages.filter(p=>(p.title+' '+p.search).toLowerCase().includes(needle)).sort((a,b)=>Number(b.title.toLowerCase().includes(needle))-Number(a.title.toLowerCase().includes(needle))).slice(0,5);
  const entry = message('教材搜索', matches.length ? `找到以下相关章节（关键词：${term}）：` : '没有完全匹配的内容。试试较短的词，如 Skill、工具、token，或者问模型。');
  for (const page of matches) {
    const link = document.createElement('a'); link.href = href(page.id); link.textContent = `${page.group} · ${page.title}`; link.onclick = closeAssistant; entry.append(link);
    const excerpt = document.createElement('p'), index = page.search.toLowerCase().indexOf(needle);
    excerpt.textContent = page.search.slice(Math.max(0,index-40),Math.max(0,index)+160); entry.append(excerpt);
  }
};
$('#assistant-clear').onclick = ()=>{ chatHistory=[]; $('#assistant-messages').replaceChildren(); $('#assistant-selection').value=''; $('#assistant-question').value=''; };
$('#assistant-cancel').onclick = ()=>questionController?.abort();
$('#assistant-form').onsubmit = async event => {
  event.preventDefault(); if (questionController) return;
  const question = $('#assistant-question').value.trim(), selection = $('#assistant-selection').value.trim(), chapter = current.title;
  if (!question) return;
  if (location.protocol === 'file:') { message('提示','模型答疑需要本地服务，请运行 npm run site；当前仍可查教材。'); return; }
  const combined = `${selection ? `【${selection}】` : ''}${question}`;
  message('你', combined);
  questionController = new AbortController();
  const timer = setTimeout(()=>questionController?.abort(),50000);
  $('#assistant-send').disabled = true; $('#assistant-clear').disabled = true; $('#assistant-cancel').hidden = false;
  $('#assistant-status').textContent = '正在等待模型回答…';
  try {
    const response = await fetch('/api/assistant', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({question, selection, chapter, history:chatHistory}), signal:questionController.signal });
    if (!(response.headers.get('content-type')||'').includes('application/json')) throw new Error('答疑服务尚未启动，请重启 npm run site。');
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '请求失败，请稍后重试。');
    message('模型回答 · 请核对', result.answer);
    chatHistory = [...chatHistory,{role:'user',content:`章节：${chapter}\n${combined}`.slice(0,1500)},{role:'assistant',content:result.answer.slice(0,1500)}].slice(-6);
    $('#assistant-status').textContent = '已回答 · 可继续追问';
  } catch(error) { message('提示', error.name === 'AbortError' ? '已停止等待。服务可能已处理部分请求；可以查教材或重新提问。' : error.message); $('#assistant-status').textContent='本次未取得答案'; }
  finally { clearTimeout(timer); questionController=null; $('#assistant-send').disabled=false; $('#assistant-clear').disabled=false; $('#assistant-cancel').hidden=true; }
};

function learningDetails() {
  const profile = current.learning;
  if (!profile || new URLSearchParams(location.hash.slice(1)).has('source')) return;
  const block = document.createElement('div'); block.className = 'study-note learning-details';
  const [low,high] = profile.minutes;
  block.innerHTML = `<strong>${esc(profile.stage)}${high ? ` · 本章约 ${low}–${high} 分钟` : ''}</strong>${profile.prerequisite ? `先修：<a href="${href(profile.prerequisite)}">${esc(PAGES.get(profile.prerequisite)?.title || profile.prerequisite)}</a>。` : ''}时间为初次理解与练习的内容估算，不含安装排障和复习；小节时间含下级小节，不能重复相加。掌握以自检和修改实验为准。`;
  const heading = $('#page h1'); heading?.after(block);
  if(profile.preparation) { const note=document.createElement('p'); note.textContent=profile.preparation; block.append(note); }
  if(current.id==='home') {
    const basicsLabel=$('#page .path-map a[href="#page=basics"] small');
    if(basicsLabel)basicsLabel.textContent='JS · 提示词 · Skill · 工具循环';
    const bridge=document.createElement('div'); bridge.className='study-note foundation-steps';
    bridge.innerHTML='<strong>安装 Node.js 后，先走完这四个台阶</strong>'+['javascript','prompt','skills','agent-loop'].map(id=>`<a href="${href(id)}">${esc(PAGES.get(id).title)} · 约 ${PAGES.get(id).learning.minutes.join('–')} 分钟 →</a>`).join('')+'完成四项自检，再选择框架系列；搜索、MCP 和其他 SDK 按需要作为分支学习。';
    $('#page .path-map')?.after(bridge);
  }
  if (profile.next) {
    const next = document.createElement('a'); next.className='primary foundation-next'; next.href=href(profile.next); next.textContent=`下一步：${PAGES.get(profile.next).title} →`; $('#page').append(next);
  }
  document.querySelectorAll('.toc a').forEach((link,index)=>{
    const minutes=current.toc[index]?.minutes;
    if(minutes)link.append(document.createTextNode(` · 约 ${minutes[0]}–${minutes[1]} 分钟`));
  });
  document.querySelectorAll('.lesson-link').forEach(link=>{
    const page=PAGES.get(new URLSearchParams(link.hash.slice(1)).get('page'));
    if(page?.learning) { const timing=document.createElement('small'); timing.textContent=`${page.learning.stage} · ${page.learning.minutes.join('–')} 分钟`; link.append(timing); }
  });
}
