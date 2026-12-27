const questions = JSON.parse(document.getElementById('questions').textContent);
const groups = ['Agent 基础','工程与优化','质量与业务落地'];
const tabs = ['参考回答','原理与源码','面试追问','换题自测'];
const $ = s => document.querySelector(s);
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num = i => String(i+1).padStart(2,'0');
const icons = {
  menu:'M3 6h18M3 12h18M3 18h18', close:'M5 5l14 14M19 5 5 19',
  search:'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 5 6 6',
  moon:'M20 14A9 9 0 0 1 10 4a8.5 8.5 0 1 0 10 10Z',
  sun:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5', right:'m9 5 7 7-7 7', left:'m15 5-7 7 7 7',
  mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0Zm-4 5a7 7 0 0 0 14 0M12 18v4m-3 0h6',
  bubble:'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM7 9h10M7 13h6',
  copy:'M9 8h11v13H9zM5 16H3V3h11v2', check:'m4 12 5 5L20 6',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  code:'m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16', mark:'M12 17 5 21V4h14v17Z',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l4 2',
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
const key = 'rock-interview-v1';
let available = true;
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { available = false; return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key,JSON.stringify(value)); }
  catch { available = false; notify('无法保存到浏览器，离开前请导出记录。'); }
}
let records = read(key, {});
if (!records || typeof records !== 'object' || Array.isArray(records)) records = {};
const record = q => records[q.id] ??= {};
function persist() { save(key,records); navigation(); }
let messageTimer;
function notify(message) {
  const box = $('.toast');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => box.hidden = true,3000);
}
let index = 0, tab = 0, oral = false, timer;
const main = $('#main');
const filter = $('.search input');
function navigation() {
  const term = filter.value.trim().toLowerCase();
  const seen = questions.filter(q => record(q).rating).length;
  const due = questions.filter(q => record(q).rating === '再练一次').length;
  $('#progress').innerHTML = `<span>已自评 <b>${seen} / 12</b></span><progress aria-label="口述自评进度" value="${seen}" max="12"></progress>`;
  $('#list').innerHTML = groups.map((name,g) => {
    const links = questions.map((q,i) => {
      if (q.group!==g || !JSON.stringify(q).toLowerCase().includes(term)) return '';
      const r = record(q).rating;
      return `<a href="#${q.id}" ${i===index?'aria-current="page"':''}><span class="no">${num(i)}</span><span>${esc(q.short)}</span>${r?`<span class="flag" title="${r}" aria-label="${r}">${icon(r==='再练一次'?'mark':'check')}</span>`:''}</a>`;
    }).join('');
    return links ? `<h3>${name}</h3>${links}` : '';
  }).join('') || '<p class="muted">没有匹配项，请换个关键词。</p>';
  if (due) $('#list').insertAdjacentHTML('beforeend',`<button data-action="review" class="review">${icon('mark')}复习待练题 · ${due}</button>`);
}
function toggleMenu(open) {
  document.body.classList.toggle('opened',open);
  $('#shade').hidden = !open;
  $('#menu').setAttribute('aria-expanded',String(open));
  main.inert = open;
  $('header').inert = open;
  if (open) $('#close').focus();
  else $('#menu').focus();
}
$('#menu').innerHTML=icon('menu');
$('#close').innerHTML=icon('close');
$('#menu').onclick=()=>toggleMenu(true);
$('#close').onclick=$('#shade').onclick=()=>toggleMenu(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape' && !$('#shade').hidden) toggleMenu(false);});
matchMedia('(min-width: 901px)').addEventListener('change',()=>{if(!$('#shade').hidden)toggleMenu(false);});
$('#lens').innerHTML=icon('search');
filter.oninput=navigation;
function theme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark':'light';
  $('#theme').innerHTML=icon(dark?'sun':'moon');
}
theme(read('rock-learning-theme','light')==='dark');
$('#theme').onclick=()=>{
  theme(document.documentElement.dataset.theme!=='dark');
  save('rock-learning-theme',document.documentElement.dataset.theme);
};
$('#export').innerHTML=icon('download')+'<span>导出记录</span>';
$('#export').onclick=()=>{
  const rows = questions.map((q,i)=>{
    const r = record(q);
    return `## ${num(i)} ${q.title}
口述自评　${r.rating || '未自评'}　　换题　${r.quiz || '未练'}
回想要点　${q.cue.join(' / ')}
笔记　${r.note || '—'}`;
  });
  const link = document.createElement('a');
  link.href=URL.createObjectURL(new Blob([['# Agent 面试练习 · 个人记录',...rows].join('\n\n')],{type:'text/markdown;charset=utf-8'}));
  link.download='rock-agents-interview.md';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
function answer(q) {
  return `<section class="speech">
    <div class="row"><h2>${icon('bubble')}面试时可以这样说</h2><button class="copy" data-action="copy">${icon('copy')}复制回答</button></div>
    <p id="sample">${esc(q.answer)}</p>
    <div class="cues">${q.cue.map((s,i)=>`<span><b>${i+1}</b>${esc(s)}</span>`).join('')}</div>
  </section>
  <section class="story">
    <div class="kicker">${icon('book')}生活里的例子</div>
    <h2>${esc(q.story[0])}</h2>
    <p>${esc(q.story[1])}</p><div class="limit">${esc(q.story[2])}</div>
  </section>`;
}
function principles(q) {
  const steps = q.steps.map(([title,head,body],i)=>`<article class="step"><span>${num(i)}</span><div><h3>${esc(head)}</h3><p>${esc(body)}</p></div></article>`).join('');
  const table = q.table ? `<table>${q.table.map((cells,i)=>`<tr>${cells.map(c=>i?`<td>${esc(c)}</td>`:`<th>${esc(c)}</th>`).join('')}</tr>`).join('')}</table>` : '';
  const sources=q.code.map(s=>`<article class="source"><div class="source-title">
    <code>${esc(s.file)} · L${s.line}–${s.line+s.excerpt.length-1}</code></div>
    <p>${esc(s.note)}</p>
    <details><summary>查看这 ${s.excerpt.length} 行代码</summary><pre tabindex="0"><code>${s.excerpt.map((line,i)=>`<em>${s.line+i}</em>${esc(line)}`).join('\n')}</code></pre></details>
    <div class="links"><a href="index.html#page=${s.page}&amp;source=${encodeURIComponent(s.file)}" target="_blank" rel="noopener">完整源码 ↗</a><a href="index.html#page=${s.page}" target="_blank" rel="noopener">回到原课 ↗</a></div></article>`).join('');
  return `<div class="principles">${steps}</div>
    <section class="proof"><h2>${esc(q.proof[0])}</h2><p>${esc(q.proof[1])}</p>${table}</section>
    <h2 class="section-head">${icon('code')}在项目里找依据</h2>
    <p class="muted">先读每段的解释，代码可按需展开。完整源码与原课需同目录下的学习手册。</p>
    ${sources}
    <section class="commands"><h3>可选 · 在项目根目录离线复现</h3>
    <p>使用 Node.js 20+ 和项目依赖。命令演示原课，网页不执行程序。</p><pre tabindex="0">${esc(q.cmd)}</pre></section>
    ${q.refs.length ? `<div class="links refs">外部资料 ${q.refs.map(([name,url])=>`<a href="${url}" target="_blank" rel="noopener">${name} ↗</a>`).join('')}</div>`:''}`;
}
function follow(q) {
  return `<div class="row"><h2>试着先回答，再展开核对</h2><button data-action="expand">全部展开</button></div>
    <div class="follow">${q.follow.map(([prompt,reply],i)=>`<details><summary><b>${num(i)}</b>${esc(prompt)}</summary><p>${esc(reply)}</p></details>`).join('')}</div>`;
}
function variant(q) {
  const [question,answer,change]=q.flip;
  return `<section class="variant"><div class="kicker">再追问一步 · 先说出哪个条件变了</div>
    <h3>${esc(question)}</h3>
    <details><summary>核对判断依据</summary><p><strong>${esc(change)}</strong> ${esc(answer)}</p></details></section>`;
}
function quiz(q) {
  const [prompt, options] = q.test, r = record(q);
  return `<section class="quiz">
  <div class="kicker">换个场景 · 先说理由，再做选择</div>
  <h2>${esc(prompt)}</h2>
  ${options.map((opt,i)=>`<button class="option" data-opt="${i}"><b>${'ABC'[i]}</b>${esc(opt)}</button>`).join('')}
  <div id="result" role="status"></div>
    <p class="muted">${r.quiz ? '上次记录 · '+esc(r.quiz)+'。可以重新练习。':'选择题与口述自评分别记录。'} 答对后再试一道口头追问。</p></section>
  <div id="transfer"></div>
  ${rating(q)}`;
}
function rating(q) {
  const r=record(q);
  return `<section class="rating"><h3>我能用自己的话讲清吗？</h3>
    <p>能讲清做法、项目依据和一个不适用的场景，再标为独立讲清。</p>
    <div class="row rates">${['再练一次','提示后讲清','独立讲清'].map(label=>`<button data-rate="${label}" aria-pressed="${r.rating===label}">${label}</button>`).join('')}</div>
    <label>留给自己的复习笔记<textarea placeholder="卡在哪个追问？下次要用哪条证据回答？" maxlength="3000">${esc(r.note??'')}</textarea></label>
    <small>${available?'仅保存在当前浏览器和网址，可导出记录。':'浏览器阻止了保存，离开前请导出。'}口述由你自己核对，不录音、不请求模型。</small></section>`;
}
function rehearsal(q) {
  return `<section class="rehearse">
    <div class="kicker">${icon('mic')}闭卷练习</div>
    <p>看着题目说一分钟。尝试给一个项目例子，再说出它的适用边界。</p>
    <div id="time">01:00</div>
    <div class="row"><button data-action="timer">${icon('clock')}开始计时</button><button data-action="hint">给我提示</button><button class="primary" data-action="reveal">说完了，核对答案</button></div>
    <p id="hint" hidden>${q.cue.map(esc).join('　·　')}</p>
    <small>只在本地计时，不录音。计时结束后由你决定何时查看答案。</small></section>
    <div id="revealed"></div>`;
}
function render() {
  clearInterval(timer);
  const q=questions[index];
  navigation();
  document.title=q.short+' · Agent 面试练习';
  const header=`<div class="row controls"><div class="meta">${groups[q.group]}<i></i> 第 ${num(index)} / 12 题</div>
    <button class="primary" data-action="mode">${icon(oral?'book':'mic')}${oral?'返回讲解':'闭卷练习'}</button>
    <button class="square" aria-label="上一题" data-action="prev" ${index===0?'disabled':''}>${icon('left')}</button>
    <button class="square" aria-label="下一题" data-action="next" ${index===11?'disabled':''}>${icon('right')}</button></div>
    <h1 tabindex="-1">${esc(q.title)}</h1>`;
  const bar=`<div class="tabs" aria-label="学习方式">${tabs.map((label,i)=>`<button data-tab="${i}" aria-pressed="${tab===i}">${label}${i===2?'<b>5</b>':''}</button>`).join('')}</div>`;
  main.innerHTML = header+(oral ? rehearsal(q) : `<div class="tags">${esc(q.tags)}</div>${bar}
    <div class="body">${[answer,principles,follow,quiz][tab](q)}</div>`) +
    `<div class="row footer"><span>${record(q).rating?'口述自评 · '+esc(record(q).rating):'尚未自评'}</span>
    ${!oral && tab<3 ? `<button data-tab="${tab+1}">${tabs[tab+1]} ${icon('right')}</button>` :
      index<11 ? `<button data-action="next">下一题 ${icon('right')}</button>` :
      '<button data-action="review">复习待练题</button>'}</div>`;
}
function route() {
  index=Math.max(0, questions.findIndex(q=>q.id===location.hash.slice(1)));
  tab=0;
  render();
  window.scrollTo(0,0);
  $('h1').focus({preventScroll:true});
  const link = $('#list [aria-current]');
  if(link && window.innerWidth>900) {
    const pos=link.getBoundingClientRect();
    if(pos.bottom>innerHeight || pos.top<68) link.scrollIntoView({block:'nearest'});
  }
}
window.addEventListener('hashchange',route);
$('#list').onclick=e=>{
  const link=e.target.closest('a');
  if (!link) return;
  if (!$('#shade').hidden) toggleMenu(false);
  if (link.hash===location.hash) route();
};
main.oninput=e=>{
  if(e.target.matches('textarea')) {
    record(questions[index]).note=e.target.value;
    save(key,records);
  }
};
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');
  if (!b) return;
  const q=questions[index], r=record(q);
  const {action,tab:to,opt,rate}=b.dataset;
  if (to!==undefined) {
    tab=Number(to); render(); window.scrollTo(0,0);
    $('[data-tab="'+tab+'"]').focus({preventScroll:true});
  }
  if (rate) {
    r.rating=rate;
    persist();
    for(const el of document.querySelectorAll('[data-rate]')) el.setAttribute('aria-pressed',String(el===b));
    $('.footer span').textContent='口述自评 · '+rate;
  }
  if (opt!==undefined) {
    const correct=Number(opt)===q.test[2];
    const result=$('#result');
    if (!correct) result.dataset.missed='yes';
    r.quiz=correct?(result.dataset.missed?'提示后答对':'本轮首次答对'):'待重试';
    for(const el of document.querySelectorAll('.option')) {
      el.classList.toggle('picked',el===b);
      el.disabled=correct;
    }
    result.className=correct?'right':'retry';
    if (correct) $('#transfer').innerHTML=variant(q);
    result.innerHTML=`<strong>${r.quiz}</strong>　${esc(q.test[correct?3:4])}${correct?'<button data-action="retry">再做一次</button>':' 换个选项再试。'}`;
    persist();
  }
  if (action==='retry') {render();$('.option').focus();}
  if (action==='next' || action==='prev') location.hash=questions[index+(action==='next'?1:-1)].id;
  if (action==='mode') {oral=!oral;tab=0;route();}
  if (action==='review') {
    const ordered=[...questions.slice(index+1),...questions.slice(0,index+1)];
    const next=ordered.find(item=>record(item).rating==='再练一次') || ordered.find(item=>!record(item).rating);
    if(!next) return notify('已全部自评，没有待练题。可从目录任选一题复习。');
    if(!$('#shade').hidden) toggleMenu(false);
    filter.value=''; oral=true;
    if(location.hash==='#'+next.id)route();else location.hash=next.id;
  }
  if (action==='copy') {
    try { await navigator.clipboard.writeText(q.answer);notify('参考回答已复制'); }
    catch {
      const selection=getSelection();selection.selectAllChildren($('#sample'));
      notify('已选中回答，可按快捷键复制。');
    }
  }
  if(action==='expand'){
    const all=[...document.querySelectorAll('.follow details')];
    const open=all.some(el=>!el.open);
    all.forEach(el=>el.open=open);
    b.textContent=open?'全部收起':'全部展开';
  }
  if(action==='timer'){
    clearInterval(timer);
    const end=Date.now()+60000;
    $('#time').textContent='01:00';
    b.textContent='重新计时';
    timer=setInterval(()=>{
      const n=Math.max(0,Math.ceil((end-Date.now())/1000));
      $('#time').textContent=n===60?'01:00':'00:'+String(n).padStart(2,'0');
      if(!n){clearInterval(timer);notify('一分钟到，可以继续说完再核对。');}
    },250);
  }
  if(action==='hint') {$('#hint').hidden=false;b.disabled=true;}
  if(action==='reveal'){
    clearInterval(timer);
    $('.rehearse').hidden=true;
    const hinted=!$('#hint').hidden;
    $('#revealed').innerHTML=answer(q)+variant(q)+rating(q);
    if (hinted) {
      const independent=$('[data-rate="独立讲清"]');
      independent.disabled=true;
      independent.setAttribute('aria-pressed','false');
      $('.rating p').textContent='本轮看过提示。下次合上答案重新试讲，再判断能否独立讲清。';
    }
    window.scrollTo(0,0);
    $('h1').focus({preventScroll:true});
  }
});
route();
