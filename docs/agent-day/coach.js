import { openProject, experimentContext } from './project.js';
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
function node(tag, text, style) {
  const el = document.createElement(tag);
  if (style) el.className = style;
  if (text != null) el.textContent = text;
  return el;
}
function action(title, run, style) {
  const button = node('button', title, style);
  button.onclick = run;
  return button;
}
const set = new URLSearchParams(location.search).get('set');
const bank = set==='100' ? 'mixed' : ['fde','project'].includes(set) ? set : 'course';
const mixed = bank==='mixed', fde = bank==='fde', project = bank==='project', localCheck = mixed || fde;
const resumeKey = project ? 'lastProject' : fde ? 'lastFde' : mixed ? 'last100' : 'last';
const progressLabel = project ? '已运行' : localCheck ? '已练' : '已点评';
let showProject;
const labels = {answer:'答题', hint:'提示', ask:'提问', solve:'AI 示范作答', local:'本地核对'};
const letters = 'ABC';
const selected = step => step.options ? read('choice.'+step.id) : '';
const choiceText = (s, choice) => choice+' · '+s.options[letters.indexOf(choice)];
const promptFor = s => (s.parent ? '主问　'+s.title+'\n追问　' : '')+s.question+(s.options ? '\n'+s.options.map((o,i)=>letters[i]+' '+o).join('\n') : '');
const prefix = 'rock-coach-v1.';
const drafts = new Map();
let database, stages, steps, current, model, configured;
const answered = new Set(), pending = new Map(), errors = new Map(), temporary = [];
let timer;
function notice(text) {
  clearTimeout(timer);
  $('notice').textContent = text;
  $('notice').hidden = false;
  timer = setTimeout(() => $('notice').hidden = true, 2800);
}
function warnStorage() {
  $('saved').classList.add('warning');
  $('saved').textContent = '本地存储异常，离开前请先导出。';
}
function read(name) {
  if (drafts.has(name)) return drafts.get(name);
  try { return localStorage.getItem(prefix + name) || ''; } catch { warnStorage(); return ''; }
}
function write(name, value) {
  try {
    if (value) localStorage.setItem(prefix + name, value);
    else localStorage.removeItem(prefix + name);
    drafts.delete(name);
  } catch { warnStorage(); drafts.set(name, value); }
}
const flagged = step => !!read('flag.' + step.id);
const draft = step => read('draft.' + step.id);
const historyFor = async id => {
  const rows = temporary.filter(row => !id || row.id === id);
  if (!database) return rows;
  try {
    const store = database.transaction('turns').objectStore('turns');
    const persisted = await requestValue(id ? store.index('step').getAll(id) : store.getAll());
    return persisted.concat(rows);
  } catch { warnStorage(); return rows; }
};
function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function openStore() {
  const open = indexedDB.open('rock-agents-coach-v1', 1);
  open.onupgradeneeded = () => {
    const turns = open.result.createObjectStore('turns', {autoIncrement:true});
    turns.createIndex('step','id');
    turns.createIndex('reviewed','reviewed');
  };
  database = await requestValue(open);
  if (project) return;
  // 只取有正式点评的题号，打开页面时不读取全日对话。
  const index = database.transaction('turns').objectStore('turns').index('reviewed');
  await new Promise((resolve, reject) => {
    const cursor = index.openKeyCursor(null, 'nextunique');
    cursor.onerror = () => reject(cursor.error);
    cursor.onsuccess = () => {
      if (!cursor.result) return resolve();
      if (steps.some(step => step.id === cursor.result.key)) answered.add(cursor.result.key);
      cursor.result.continue();
    };
  });
}
async function append(turn) {
  if (!project && ['answer','local'].includes(turn.action) && !turn.incomplete) turn.reviewed = turn.id;
  try {
    const tx = database.transaction('turns','readwrite');
    tx.objectStore('turns').add(turn);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  } catch { warnStorage(); temporary.push(turn); }
  if (turn.reviewed) {
    answered.add(turn.id);
    write('reviewed.' + turn.id, '1');
  }
}

function modal(title, ...children) {
  $('dialogTitle').textContent = title;
  $('dialogBody').replaceChildren(...children);
  $('dialog').showModal();
}
$('close').onclick = () => $('dialog').close();
$('connection').onclick = () => modal('模型与数据',
  node('p', configured ? '当前模型为 '+model+'。已读取本地配置，首次请求时才能确认服务可用。' : '尚未读取有效的模型配置。'),
  node('p','在项目根目录 .env 中设置 BASE_URL、API_KEY 和 MODEL_NAME，再重启学习站。使用支持 Chat Completions 的服务，地址可填接口根路径或完整聊天端点。'),
  node('p','AI 示范只发送本题材料和参考要点，不发送草稿与历史。点评、提示和提问会使用你的输入及本题最近三轮的节选。追问可附主问作答，提示不带参考要点。核对答案在浏览器内完成。'),
  node('p','密钥由 Node 服务读取。页面不设每日次数限制。不同题可并行，实际额度、速率和费用由服务商决定。取消后服务商仍可能计费。'),
  node('p','回答与草稿只保存在当前浏览器的这个站点。清理网站数据会丢失进度，请定期导出。AI 点评可能有误，请核对参考答案。'));
function jumpList(title, filter) {
  const list = steps.filter(filter);
  const items = list.map(s => action(s.id+'　'+s.question, () => {
    $('dialog').close(); go(s);
  }, 'jump'));
  modal(title+' · '+list.length, ...(items.length ? items : [node('p','当前没有符合条件的步骤。')]));
}
$('catalog').onclick = () => jumpList(project?'项目实操':'FDE 面试主问', s=>!s.parent);
$('missed').onclick = () => jumpList(project?'还未运行':localCheck?'尚未练习':'尚未获得完整点评', s=>!answered.has(s.id));
$('flagged').onclick = () => jumpList('标记重练', flagged);
$('pick').onclick = () => {
  const candidates = steps.filter(s=>!answered.has(s.id) && s!==current);
  const pool = candidates.length ? candidates : steps.filter(s=>s!==current);
  go(pool[Math.floor(Math.random()*pool.length)]);
};
// 收藏只保存本题答案的标识，原文来自题库或本机对应的对话记录。
function favorites(id) {
  const value = read('stars.'+id);
  return value ? value.split(',') : [];
}
function countFavorites() {
  $('stars').textContent = '★ 收藏 '+steps.reduce((sum,s)=>sum+favorites(s.id).length,0);
}
function starButton(id, token='key') {
  const button = action('', () => {
    const list = new Set(favorites(id));
    if (list.has(token)) list.delete(token); else list.add(token);
    write('stars.'+id,[...list].join(','));
    refresh();
    countFavorites();
  },'subtle');
  function refresh() {
    const marked = favorites(id).includes(token);
    button.setAttribute('aria-pressed',marked);
    button.textContent = marked?'★ 已收藏':'☆ 收藏答案';
  }
  refresh();
  return button;
}
$('stars').onclick = async () => {
  const cards = [];
  for (const s of steps) {
    const saved = favorites(s.id);
    if (!saved.length) continue;
    const card = node('section',null,'favorite');
    card.append(action(s.id+'　'+s.question,()=>{ $('dialog').close(); go(s); },'jump'));
    if (saved.includes('key')) card.append(node('b','题库参考答案','accent'),node('p',s.key));
    if (saved.some(k=>k!=='key')) {
      for (const t of await historyFor(s.id)) {
        if (saved.includes(String(t.time))) card.append(node('b','AI · '+t.model,'accent'),node('p',t.answer));
      }
    }
    cards.push(card);
  }
  modal('收藏的答案', ...(cards.length ? cards : [node('p','展开题库答案或得到 AI 回复后，点“☆ 收藏答案”即可在这里复习。')]));
};
$('flag').onclick = () => {
  write('flag.'+current.id, flagged(current) ? '' : '1');
  updateProgress();
};
const mobile = matchMedia('(max-width:820px)');
mobile.addEventListener('change', () => {if (current) updateProgress();});
function updateProgress() {
  $('count').textContent = answered.size + ' / '+steps.length+' '+progressLabel;
  countFavorites();
  $('meter').max = steps.length;
  $('meter').value = answered.size;
  $('flag').textContent = flagged(current) ? '已标记 · 取消' : '标记重练';
  $('flag').setAttribute('aria-pressed', flagged(current));
  $('flagged').textContent = '待重练 '+steps.filter(flagged).length;
  $('missed').textContent = (project?'未运行 ':'未答 ')+(steps.length-answered.size);
  if (fde) {
    const main = steps.filter(s=>!s.parent && answered.has(s.id)).length;
    $('progressHelp').textContent = '主问 '+main+'/20　·　预设追问 '+(answered.size-main)+'/20';
  }
  if (localCheck || project) {
    $('roundSelect').replaceChildren(...stages.map((s,i)=>{
      const count=s.steps.filter(t=>answered.has(t.id)).length;
      return new Option((mixed?s.topic:pad(i+1))+' · '+s.title+'　'+count+'/'+s.steps.length, i, false, i===current.stage);
    }));
  }
  $('stages').replaceChildren(...stages.map((s, i) => {
    const start = s.steps.find(t => !answered.has(t.id)) || s.steps[0];
    const button = action('', () => go(start));
    const title = node('span', mobile.matches ? s.topic : s.title);
    title.append(node('small',s.time));
    const count = s.steps.filter(t => answered.has(t.id)).length;
    button.append(node('b',pad(i+1)),title,node('em', count+'/'+s.steps.length));
    button.setAttribute('aria-label', s.title+' '+progressLabel+' '+count+' 步');
    if (current.stage===i) button.setAttribute('aria-current','step');
    return button;
  }));
  const group = stages[current.stage].steps;
  const groups = group.filter(s => !s.parent).map(s => s.follow ? [s,s.follow] : [s]);
  $('steps').replaceChildren(...groups.map((pair, i) => {
    const name = fde || project ? pair[0].id.slice(1)+' '+pair[0].name
      : mixed ? pad(pair[0].pos+1) : i===0 ? '案例' : i===groups.length-1 ? '实战' : pad(i);
    const target = fde ? pair[0] : pair.find(s => !answered.has(s.id)) || pair[0];
    const button = action(name, () => go(target));
    const marks = node('span',null,'checks');
    marks.setAttribute('aria-hidden','true');
    for (const s of pair) marks.append(node('i',null,flagged(s)?'star':answered.has(s.id)?'done':''));
    button.append(marks);
    button.title = pair.map(s=>s.label+' '+(answered.has(s.id)?progressLabel:project?'未运行':'未答')+(flagged(s)?' · 待重练':'')).join(' / ');
    button.setAttribute('aria-label',button.title);
    if (pair.includes(current)) button.setAttribute('aria-current','step');
    return button;
  }));
}
function turnView(turn) {
  const div = node('div',null,'turn');
  const demo = turn.action==='solve';
  div.append(node('small',(demo?'示范':('我 · '+labels[turn.action]))+'　'+new Date(turn.time).toLocaleString('zh-CN')));
  if (!demo) div.append(node('p',turn.text));
  if (turn.action==='local') {
    div.append(node('strong',turn.answer,'accent'));
    return div;
  }
  const reply = node('div',null,'reply');
  const bar = node('div', null, 'row');
  bar.append(node('strong',(demo?'AI 示范答案':'AI 陪练')+' · '+turn.model,'accent'),starButton(turn.id,String(turn.time)));
  reply.append(bar,node('p',turn.answer));
  if (turn.incomplete) reply.append(node('small','服务商截断了本次回答，本步未计入点评。'));
  div.append(reply);
  return div;
}
let paint=0;
async function showTurns(step) {
  const epoch = ++paint;
  const rows = await historyFor(step.id);
  if (epoch!==paint || current!==step) return;
  $('latest').replaceChildren(...rows.slice(-1).map(turnView));
  $('history').hidden = rows.length<2;
  $('history').firstElementChild.textContent = '此前的 '+(rows.length-1)+' 轮对话';
  $('past').replaceChildren();
  $('history').ontoggle = () => {
    if ($('history').open) $('past').replaceChildren(...rows.slice(0,-1).map(turnView));
  };
  if ($('history').open) $('history').ontoggle();
  $('prompt').textContent = rows.length ? '继续作答或追问' : project?'你的问题或回答':'你的回答';
  if (fde) {
    $('guide').textContent = rows.at(-1)?.action==='answer'
      ? '直接在这里回答面试官的追问，再点「面试官点评」。下方的「预设追问」是另一道练习。'
      : '写下回答，点「面试官点评」接着练。想弄懂某个细节，直接写下问题，点「追问 AI」。';
  }
}
function controls() {
  const running = pending.get(current.id);
  $('pending').hidden = !running;
  $('actions').hidden = !!running;
  $('loading').textContent = running ? '正在等待模型回复，可切到其他题继续练习…' : '';
  $('text').readOnly = !!running;
  $('size').textContent = $('text').value.length+' / '+$('text').maxLength;
  $('answer').disabled = $('ask').disabled = $('hint').disabled = $('solve').disabled = !configured;
  $('options').querySelectorAll('input').forEach(input => input.disabled=!!running);
  const err = errors.get(current.id);
  $('error').hidden = !err;
  $('error').textContent = err?.message || '';
}
$('text').oninput = () => {
  write('draft.'+current.id, $('text').value);
  controls();
};
function displayOptions(step) {
  $('verdict').hidden = true;
  $('options').hidden = !step.options;
  $('options').replaceChildren();
  if (!step.options) return;
  step.options.forEach((text,i)=>{
    const label = node('label');
    const radio = node('input');
    radio.type='radio'; radio.name='choice'; radio.value=letters[i];
    radio.checked = selected(step)===radio.value;
    radio.onchange = () => {
      write('choice.'+step.id, radio.value);
      markOptions();
    };
    label.append(radio,node('span',letters[i]+'　'+text), node('b'));
    $('options').append(label);
  });
}
function markOptions() {
  const visible = $('key').open && current.options;
  const pick = selected(current);
  $('verdict').hidden = !(visible && pick);
  if (visible && pick) $('verdict').textContent = pick===current.letter ? '✓ 选择正确' : '你选了 '+pick+'，正确选项是 '+current.letter+'。';
  for (const label of $('options').children) {
    const input=label.firstElementChild;
    const correct=visible && input.value===current.letter;
    const incorrect=visible && input.checked && !correct;
    label.classList.toggle('correct', !!correct);
    label.classList.toggle('incorrect', !!incorrect);
    label.lastElementChild.textContent=correct?'✓ 正确':incorrect?'你的选择':'';
  }
}
$('key').ontoggle = markOptions;
function reference(step) {
  const header=node('div',null,'row');
  header.append(node('strong',project?'项目讲解':step.letter?'✓ 正确选项':'题库参考答案','accent'), starButton(step.id));
  $('reference').replaceChildren(header,node('p',step.conclusion || step.answer || step.key));
  if (fde) {
    const link=node('a','用 Python 跑这道题对应的项目步骤 '+step.projectId+' →');
    link.href='coach.html?set=project#'+step.projectId;
    $('reference').append(link,node('p',''));
  }
  if (step.why) $('reference').append(node('b',fde?'面试得分点':'关键依据','accent'),node('p',step.why));
  if (step.code) $('reference').append(node('b','Python 自测','accent'),node('pre',step.code));
  if (step.refs) {
    const links = node('div',null,'readings');
    for (const [name,url] of step.refs) {
      const a = node('a',name+' ↗');
      a.href=url;
      a.target='_blank';
      a.rel='noopener noreferrer';
      links.append(a);
    }
    $('reference').append(links);
  }
}
function responseText(step, original) {
  if (!step.options) return original.trim();
  const pick=selected(step);
  return pick ? '我选择 '+pick+(original.trim()?'。'+original.trim():'') : '';
}
$('check').onclick = async () => {
  const step=current;
  const text=responseText(step,$('text').value);
  if (!text) return notice(step.options?'请先选择一个选项。':'请先写下回答，或直接展开下方参考答案。');
  const answer = step.letter ? (selected(step)===step.letter?'✓ 正确':'选项有误')+' · 正确选项 '+step.letter
    : '已记录作答，请对照题库答案自行核对。';
  $('check').disabled=true;
  await append({id:step.id,action:'local',time:Date.now(),text,answer});
  $('check').disabled=false;
  updateProgress();
  if (current!==step) return;
  $('key').open = true;
  markOptions();
  await showTurns(step);
  if (current===step) $('key').scrollIntoView({block:'nearest'});
};
function go(step, scroll=true) {
  current = step;
  write(resumeKey,step.id);
  history.replaceState(null,'','#'+step.id);
  const stage = stages[step.stage];
  $('title').textContent = stage.title;
  const stageNumber = pad(step.stage+1)+' / '+pad(stages.length);
  $('period').textContent = project ? '文档质检 Agent · '+stageNumber : fde ? 'FDE 前线部署工程师 · '+stageNumber
    : (mixed?'混练组 ':'阶段 ')+stageNumber+'　·　'+stage.time;
  $('rest').textContent = mixed ? '3 道单选 · 7 道开放题' : stage.rest?'休息 '+stage.rest:'20:00 结束';
  $('label').textContent = project ? '青禾测评中心 · 合成案例' : fde ? step.label : mixed ? '第 '+(step.pos+1)+' 题　·　'+step.label
    : step.label+'　·　第 '+(step.slot+1)+' / '+stage.steps.length+' 步';
  $('parent').textContent = step.parent?'主问　'+step.title:'';
  $('question').textContent = step.parent ? step.question : step.title || step.question;
  $('case').textContent = step.title && !step.parent ? step.question : '';
  const mainCode = step.parent && steps[step.pos-1].code;
  $('mainCode').open = false;
  $('mainCode').hidden = !mainCode;
  $('mainCode').lastElementChild.textContent = mainCode || '';
  $('key').open = project || fde;
  $('history').open = false;
  if (project) showProject(step);
  $('history').hidden = true;
  $('latest').replaceChildren();
  $('past').replaceChildren();
  displayOptions(step);
  reference(step);
  $('text').maxLength = step.options ? 5980 : 6000;
  $('text').placeholder = step.options ? '可补充选择理由，也可以输入疑问向老师提问。' : '先说你的判断，再给出依据。也可以写下疑问，点击“向老师提问”。';
  if (fde) $('text').placeholder = '先写你的判断，再说具体行动和验证办法。请用脱敏示例。';
  if (project) $('text').placeholder = '例如，能用这次运行结果解释一下这段 Python 吗？';
  $('text').value = draft(step);
  $('back').disabled = !step.pos;
  $('next').textContent = step.follow ? (fde?'预设追问 →':'进入追问 →') : step.pos===steps.length-1 ? '查看遗漏' : localCheck?'下一题 →':'下一步 →';
  $('where').textContent = step.id;
  updateProgress();
  controls();
  void showTurns(step);
  if (scroll) {
    $('study').scrollIntoView({block:'start'});
    $('question').focus({preventScroll:true});
  }
}
$('back').onclick = () => go(steps[current.pos-1]);
$('next').onclick = () => {
  if (current.pos===steps.length-1) return $('missed').click();
  go(steps[current.pos+1]);
};

async function submit(mode) {
  const step = current, {id} = step;
  if (!configured || pending.has(id)) return;
  const original = $('text').value;
  const demo = mode==='solve';
  const experiment = project && !demo ? experimentContext() : undefined;
  const text = demo ? '' : mode==='answer' ? responseText(step,original) :
    original.trim() || (mode==='hint' ? '给我一个提示。' : '');
  if (mode==='answer' && step.options && !selected(step)) return notice('请先选择一个选项。');
  if (!demo && !text) {
    notice(mode==='ask' ? '先写下你的疑问。' : '先写下你的判断和理由。');
    return $('text').focus();
  }
  const controller = new AbortController();
  pending.set(id,{controller,mode});
  errors.delete(id);
  controls();
  try {
    const [past, main] = demo ? [[],[]] : await Promise.all([historyFor(id), step.parent ? historyFor(step.parent) : []]);
    const history = past.slice(-3).map(t=>({user:t.text.slice(0,1200), assistant:t.answer.slice(0,1600)}));
    const mainAnswer = main.findLast(t=>t.action==='answer' || t.action==='local')?.text.slice(0,2000);
    const response = await fetch('/api/coach',{
      method:'POST', signal:controller.signal, headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id,action:mode,text,history,mainAnswer,experiment}),
    });
    const result = await response.json();
    if (!response.ok) {
      errors.set(id,{mode, code:result.upstream || response.status, message:result.error+' 草稿已保留。'});
      return;
    }
    if (controller.signal.aborted) return;
    await append({id,action:mode,time:Date.now(),model,text,answer:result.answer,incomplete:result.incomplete});
    if (!demo && mode!=='hint' && !result.incomplete && draft(step)===original) write('draft.'+id,'');
    updateProgress();
    if (current===step) {
      $('text').value = draft(step);
      await showTurns(step);
      if (current===step) $('latest').scrollIntoView({block:'nearest'});
    } else notice(id+' 已收到反馈');
  } catch {
    errors.set(id,{mode,code:controller.signal.aborted?'cancel':'network',message:controller.signal.aborted ?
      '已取消，草稿已保留。' : '未收到反馈，请确认学习站正在运行。草稿已保留。'});
  } finally {
    pending.delete(id);
    if (current===step) controls();
    else if (errors.has(id)) notice(id+' 请求未完成，草稿已保留。');
  }
}
for (const mode of ['answer','solve','hint','ask']) $(mode).onclick = () => submit(mode);
$('cancel').onclick = () => pending.get(current.id)?.controller.abort();

$('feedback').onclick = () => {
  const problem = errors.get(current.id);
  const field = node('textarea');
  field.rows = 7;
  field.setAttribute('aria-label','反馈内容');
  field.value = [document.title, current.id+' · '+current.question,
    '复现页面 '+location.origin+location.pathname+(localCheck || project?'?set='+set:'')+'#'+current.id,
    problem ? '操作 '+labels[problem.mode]+'，错误 '+problem.code+'，'+problem.message : '操作步骤　',
    '实际现象　','预期结果　'].join('\n');
  const copy = action('复制反馈',async()=>{
    try { await navigator.clipboard.writeText(field.value); copy.textContent='已复制，粘贴到 Codex 即可'; }
    catch { field.select(); copy.textContent='已选中，请手动复制'; }
  },'primary');
  modal('反馈到当前会话',node('p','补充现象后复制到 Codex 对话中。默认不包含密钥、草稿或模型原文。'),field,copy);
};
$('export').onclick = async () => {
  const rows = await historyFor();
  const lines = [project?'# 文档质检项目实操':fde?'# FDE 面试陪练记录':mixed?'# Agent 100 题混练记录':'# Agent 一日陪练记录',new Date().toLocaleString('zh-CN'),
    progressLabel+' '+answered.size+' / '+steps.length+'。进度不代表掌握程度。','上次练习 '+current.id,
    (project?'未运行　':'未答　')+(steps.filter(s=>!answered.has(s.id)).map(s=>s.id).join('、') || '无')];
  for (const s of steps) {
    const turns = rows.filter(t=>t.id===s.id);
    const starred=favorites(s.id);
    if (!project && !turns.length && !draft(s) && !flagged(s) && !starred.length && !selected(s)) continue;
    lines.push('## '+s.id+(flagged(s)?' · 待重练':''),promptFor(s));
    if (selected(s)) lines.push('当前选择　'+choiceText(s,selected(s)));
    if (project || localCheck || starred.includes('key')) lines.push('**'+(starred.includes('key')?'★ ':'')+'题库答案**　'+s.key);
    if (project) lines.push(answered.has(s.id)?'已运行':'未运行');
    for (const t of turns) lines.push('**'+labels[t.action]+'**　'+t.text,
      '**'+(starred.includes(String(t.time))?'★ ':'')+(t.model || '自测')+'**　'+t.answer+(t.incomplete?'（回答被截断）':''));
    if (draft(s)) lines.push('草稿　'+draft(s));
  }
  const a = node('a');
  a.href=URL.createObjectURL(new Blob([lines.join('\n\n')],{type:'text/markdown;charset=utf-8'}));
  a.download=(project?'document-qc-':fde?'fde-20-':mixed?'agent-100-':'agent-coach-')+new Date().toISOString().slice(0,10)+'.md';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};

async function init() {
  const response = await fetch('/api/coach/'+bank);
  if (!response.ok) throw new Error('course');
  ({stages,configured,model} = await response.json());
  $(bank).setAttribute('aria-current','page');
  if (localCheck || project) {
    document.body.classList.add(bank);
    const select=node('select');
    select.id='roundSelect';
    select.setAttribute('aria-label','切换题组');
    select.onchange=()=>{
      const group=stages[select.value].steps;
      go(group.find(s=>!answered.has(s.id)) || group[0]);
    };
    $('stages').before(select);
    $('handout').hidden=false;
    $('check').hidden=!localCheck;
  }
  if (project) {
    document.title='从需求到验收 · 文档质检 Agent 实操';
    $('progressName').textContent='实操进度';
    $('progressHelp').textContent='本机或容器运行成功即记录。可重复试验。';
    $('meter').setAttribute('aria-label','运行成功的步骤数');
    $('rest').hidden=true;
    $('catalog').hidden=$('guide').hidden=false;
    $('catalog').textContent='查看 20 步';
    $('pick').textContent='随机实操';
    $('handout').href='document-qc.zip';
    $('handout').textContent='下载 Python 项目与样本 ↓';
    $('ask').textContent='追问 AI';
    $('ask').classList.add('primary');
    $('answer').classList.remove('primary');
    $('solve').textContent='请 AI 再讲一遍';
    $('privacy').textContent='示范回答与实操无需模型。追问会把本步示例、运行结果与源码节选、你的输入和最近三轮对话节选发送给已配置模型。请勿输入客户资料。';
    $('help').textContent='可直接跳步。每次从选中的样本重新计算。原面试题和本项目分别记录进度。';
    showProject=openProject({read,write,notice,next:()=>$('next').click(),mark:id=>{
      answered.add(id);
      write('ran.'+id,'1');
      updateProgress();
    }});
  }
  if (fde) {
    document.title='FDE 前线部署工程师 · 文档质检面试 20 题';
    $('actions').prepend($('answer'),$('ask'));
    $('progressName').textContent='面试进度';
    $('meter').setAttribute('aria-label','主问与预设追问已练步数');
    $('rest').hidden=true;
    $('catalog').hidden=$('guide').hidden=false;
    $('handout').href='fde-20.md';
    $('handout').textContent='下载 20 题、追问与答案 ↓';
    $('answer').textContent='面试官点评';
    $('ask').textContent='追问 AI';
    $('key').firstElementChild.textContent='查看参考回答与面试得分点';
    $('help').textContent='每题下方两格分别记录主问和预设追问。自己作答后核对或收到完整点评才计入进度。';
    $('privacy').textContent='核对答案在本地完成。AI 操作会把本题相关内容发送给配置的模型，费用按服务商规则计算。请勿输入客户资料。';
  }
  if (mixed) {
    document.title='Agent 开发 · 100 题混练';
    $('progressName').textContent='混练进度';
    $('progressHelp').textContent='自己作答后核对或收取完整点评才计入。';
    $('meter').setAttribute('aria-label','混练已练题数');
    $('back').textContent='← 上一题';
    $('help').textContent='核对答案无需联网。开放题请自行对照关键依据，AI 示范不计入已练。';
  }
  steps = [];
  stages.forEach((stage,i) => {
    stage.steps.forEach((step,slot) => {
      Object.assign(step,{stage:i,slot,pos:steps.length});
      if (step.parent) stage.steps[slot-1].follow = step;
      steps.push(step);
    });
  });
  if (project) for (const s of steps) if (read('ran.'+s.id)) answered.add(s.id);
  try { await openStore(); } catch { warnStorage(); }
  $('connection').textContent = configured ? '已配置 · '+model : '配置模型';
  $('connection').classList.toggle('ok',configured);
  if (!configured) {
    $('warning').hidden = false;
    $('warning').textContent = '尚未配置兼容模型。请点击“配置模型”查看方法，仍可阅读题目和参考答案。';
  }
  $('startup').hidden = true;
  $('layout').hidden = false;
  const locate = () => steps.find(s=>s.id===location.hash.slice(1));
  const last = read(resumeKey);
  go(locate() || steps.find(s=>s.id===last) || steps[0], false);
  window.addEventListener('hashchange',()=>go(locate() || steps[0]));
  window.addEventListener('storage',e=>{
    if (!e.key?.startsWith(prefix)) return;
    if (project && e.key.startsWith(prefix+'ran.')) {
      const id=e.key.slice((prefix+'ran.').length);
      if (steps.some(s=>s.id===id)) answered.add(id);
    }
    const reviewedId = e.key.slice((prefix+'reviewed.').length);
    if (e.key.startsWith(prefix+'reviewed.') && steps.some(s=>s.id===reviewedId)) answered.add(reviewedId);
    updateProgress();
  });
}
init().catch(()=>{
  $('startup').hidden=false;
  $('startup').textContent='无法载入题库。请在项目根目录运行 npm run site，再从终端显示的本地地址打开 coach.html。';
});

