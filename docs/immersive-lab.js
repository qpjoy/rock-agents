function labFlowPicture(title) {
  const route = { '交代任务': 0, '读取配置': 1, '提交消息和工具说明': 2, '模型提出工具请求': 3, '程序执行计算': 4, '检查参数并停止': -1, '工具结果写回消息': 5, '回答并结束': 6 }[title];
  const nodes = [[20,150,'你','提出问题'],[280,150,'Node.js 程序','保管消息、检查与执行'],[560,150,'模型服务','提出请求或回答'],[280,10,'.env 配置','地址、凭证、模型名'],[280,320,'计算工具','真正执行乘法']];
  const wires = [[0,'M190 185H280','问题',226,174],[1,'M365 80V150','配置',385,115],[2,'M450 170H560','消息 + 工具说明',502,149],[3,'M560 204H450','工具请求',502,229],[4,'M325 220V320','参数',300,270],[5,'M405 320V220','结果回传后再请求模型',488,285],[6,'M645 150V110H105V150','最终回答',620,98]];
  return `<svg viewBox="0 0 760 410" role="img" aria-label="Agent 数据流向图，当前：${esc(title)}" class="lab-flow-picture"><defs><marker id="lab-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="context-stroke"/></marker></defs>${wires.map(([id,d,label,x,y])=>`<g class="${route === id || (route === 5 && id === 2) ? 'active' : ''}"><path d="${d}" class="lab-wire" marker-end="url(#lab-arrow)"/><text x="${x}" y="${y}" text-anchor="middle">${label}</text></g>`).join('')}${nodes.map(([x,y,name,note])=>`<g><rect x="${x}" y="${y}" width="170" height="70" rx="12"/><text x="${x+85}" y="${y+27}" text-anchor="middle" class="lab-node-title">${name}</text><text x="${x+85}" y="${y+51}" text-anchor="middle">${note}</text></g>`).join('')}</svg>`;
}
function mountImmersiveLab() {
  if (new URLSearchParams(location.hash.slice(1)).has('source')) return;
  if (['home', 'start', 'agent-loop'].includes(current.id)) {
    const entry = document.createElement('aside'); entry.className = 'study-note lab-entry';
    entry.innerHTML = `<strong>不用编辑器，先在界面里做一次</strong><p>认识项目文件，生成 .env，跟着早餐订单观察 Agent 消息流转。</p><a class="primary" href="${href('lab')}">进入沉浸式实验台 →</a>`;
    ($('#journey') || $('#page h1')).after(entry);
  }
  if (current.id !== 'lab') return;
  const panel = document.createElement('section'); panel.className = 'lab'; panel.id = 'immersive-lab';
  const files = [
    ['docs/index.html', '随身教材', '直接双击即可阅读与离线演练。它不会替你启动 Node.js。', null],
    ['.env', '服务地址簿与钥匙盒', '与 package.json 同级。共用读取位置，各家凭证仍分别填写。Git 忽略此文件。', '.env.example'],
    ['package.json', '命令菜单', 'npm run lesson 查到 scripts.lesson，再启动 scripts/run.js。npm install 按这里的依赖清单安装包。', 'package.json'],
    ['scripts/run.js', '课程引路人', '根据 start、langchain 04 等参数找到对应系列的入口。', 'scripts/run.js'],
    ['lib/load-env.js', '取配置的人', '读取根目录 .env。已有系统环境变量优先；不会加载子目录 .env。', 'lib/load-env.js'],
    ['lib/llm.js', '模型客户端工厂', '兼容聊天接口通过 BASE_URL、API_KEY、MODEL_NAME 创建客户端；发起调用时才访问服务。', 'lib/llm.js'],
    ['02_agents/', '各系列课堂', 'LangChain 与 Claude Agent SDK 保持独立；同名 Tool、MCP 的语法和权限细节不能混用。', null],
  ];
  panel.innerHTML = `<p class="chip">离线交互实验 · 不发送模型请求 · 不执行终端命令</p>
    <nav class="lab-jumps" aria-label="实验步骤"><a href="${href('lab',{heading:'lab-files'})}">① 认识项目</a><a href="${href('lab',{heading:'lab-config'})}">② 填写配置</a><a href="${href('lab',{heading:'lab-flow'})}">③ 跟随消息</a><a href="${href('lab',{heading:'lab-terminal'})}">④ 运行命令</a></nav>
    <section id="lab-files"><h2>① 打开项目，就像走进一间教室</h2><p>点击文件卡，只在此处显示用途与源码，不离开实验台。</p><div class="lab-files">${files.map(([name, label], i) => `<button data-lab-file="${i}" aria-pressed="${i === 0}"><code>${esc(name)}</code><span>${esc(label)}</span></button>`).join('')}</div><div id="lab-file-detail" class="study-note" aria-live="polite"></div><div class="lab-route" aria-label="项目运行关系"><span>终端 npm 命令</span> → <span>package.json / 运行器</span> → <span>所属系列 main.js</span> → <span>模型客户端 ⇄ 服务</span><small>根目录 .env → 配置读取 → 模型客户端；工具在程序授权后执行，结果回到消息列表。</small></div></section>
    <section id="lab-config"><h2>② 填一张表，看懂 .env</h2><p>地址像店铺位置，Key 像服务钥匙，模型名像选用的机器。先用示例；准备真实运行时再替换。这里仅检查格式，不测试凭证和连通性。</p>
    <form id="lab-env-form" autocomplete="off"><div class="lab-fields"><label>服务地址 · BASE_URL<input name="BASE_URL" id="lab-url" type="url" required value="https://model.example/v1" spellcheck="false" maxlength="500"></label><label>服务钥匙 · API_KEY<input name="API_KEY" id="lab-key" type="password" required value="teaching-key-not-real" autocomplete="off" maxlength="500"></label><label>模型名称 · MODEL_NAME<input name="MODEL_NAME" id="lab-model" required value="teaching-model" spellcheck="false" maxlength="200"></label></div><div class="actions"><button class="primary" type="submit">检查并预览配置</button><button type="button" id="lab-env-download">下载 .env（含所填凭证）</button><button type="button" id="lab-env-clear">清空表单</button></div></form>
    <p id="lab-env-status" role="status">当前是不能联网使用的教学示例。真实 Key 只留在本页表单中；不保存到浏览器，不发送给模型。</p><pre id="lab-env-preview" aria-label="隐藏密钥的配置预览"></pre>
    <details><summary>下载以后放哪里？已有 .env 怎么办？</summary><pre>rock-agents/\n  package.json\n  .env             ← 放在这里，确认不是 .env.txt\n  docs/index.html  ← 本教材\n  00_start/\n  02_agents/</pre><p>浏览器会按下载设置保存文件，不能直接修改你的仓库。将文件移动到项目根目录。如果已有 .env，保留旧文件并核对其他系列配置，不要直接覆盖。本表单仅生成兼容聊天接口三项。</p><p>Claude 使用 ANTHROPIC_*；嵌入模型使用 EMBEDDINGS_*。完整模板可在下方展开阅读。不要把下载的凭证文件提交到 Git。</p><details><summary>查看完整 .env.example 模板</summary><pre>${esc(DATA.sources['.env.example'])}</pre></details></details></section>
    <section id="lab-flow"><h2>③ 看一份早餐订单怎样穿过 Agent</h2><p>配置和聊天消息走不同的路。下面使用固定教学策略模拟模型选择，乘法由浏览器实际计算；不是 SDK 的实时轨迹。配置表里的真实值不会进入这段演练。</p><div class="lab-fields"><label>早餐数量（每份 12 元）<input id="lab-quantity" type="number" min="1" max="99" step="1" value="3"></label><label>观察哪种情况<select id="lab-scenario"><option value="normal">正常完成</option><option value="missing">缺少 API_KEY</option><option value="network">模型服务网络失败</option><option value="invalid">工具数量非法（0 份）</option></select></label></div><div id="lab-track" class="case-track" aria-label="Agent 数据流步骤"></div><div id="lab-frame" aria-live="polite" aria-atomic="true"></div><div class="actions"><button id="lab-prev">后退一步</button><button id="lab-next" class="primary">让数据走下一步</button><button id="lab-reset">重新观察</button></div><details open><summary>此刻的消息列表 · messages</summary><pre id="lab-messages"></pre></details><p class="muted">消息形状为协议中立的教学简写。真实 SDK 的字段、序列化和错误处理请对照各系列；Key 不属于 messages。</p></section>
    <section id="lab-terminal"><h2>④ 看懂命令，再去真实运行</h2><p>选择命令卡查看含义与预期现象。这里不会执行命令，也不会声称你的电脑已完成安装或联网检查。</p><div id="lab-commands" class="lab-files"></div><div id="lab-command-detail" class="study-note" aria-live="polite"></div><a href="${href('start')}">查看 nvm 安装与 Node.js 版本切换 →</a></section>`;
  $('#page .read-tools').before(panel);
  // 页内锚点必须沿用阅读器的路由格式，避免触发回到首页。
  panel.querySelectorAll('.lab-jumps a').forEach(a => a.onclick = event => { event.preventDefault(); document.getElementById(new URLSearchParams(a.hash.slice(1)).get('heading')).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  function fileDetail(index) {
    const [name, label, description, source] = files[index];
    $('#lab-file-detail').innerHTML = `<strong>${esc(name)} · ${esc(label)}</strong><p>${esc(description)}</p>${source ? `<details><summary>在这里阅读${name === '.env' ? '配置模板（不是你的 .env）' : '源码'}</summary><pre>${esc(DATA.sources[source])}</pre></details>` : ''}`;
    panel.querySelectorAll('[data-lab-file]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.labFile) === index)));
  }
  panel.querySelectorAll('[data-lab-file]').forEach(b => b.onclick = () => fileDetail(Number(b.dataset.labFile))); fileDetail(0);
  const values = () => Object.fromEntries(new FormData($('#lab-env-form')));
  function preview() {
    try {
      $('#lab-env-preview').textContent = labEnv(values(), true);
      $('#lab-env-status').textContent = '单行格式检查通过；未验证地址、凭证或模型是否可用。教学示例不能用于真实连接。';
      return true;
    } catch (error) { $('#lab-env-preview').textContent = ''; $('#lab-env-status').textContent = error.message; return false; }
  }
  $('#lab-env-preview').textContent = labEnv(values(), true);
  $('#lab-env-form').onsubmit = event => { event.preventDefault(); preview(); };
  $('#lab-env-form').oninput = () => { $('#lab-env-preview').textContent = ''; $('#lab-env-status').textContent = '表单已变更，请重新检查；不会自动保存。'; };
  $('#lab-env-download').onclick = () => {
    if (!preview()) return;
    const url = URL.createObjectURL(new Blob([labEnv(values())], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = '.env'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('#lab-env-status').textContent = '已发起下载，文件包含所填凭证。请检查下载位置，放到项目根目录；不要覆盖已有配置。尚未运行或验证服务。';
  };
  $('#lab-env-clear').onclick = () => { $('#lab-env-form').querySelectorAll('input').forEach(input => input.value = ''); $('#lab-env-preview').textContent = ''; $('#lab-env-status').textContent = '表单已清空。此前已下载的文件仍由你保管。'; };
  let step = 0, frames = [];
  const picture = document.createElement('div'); picture.className = 'diagram-scroll'; $('#lab-track').before(picture);
  function flow(restart = false) {
    if (restart) step = 0;
    const scenario = $('#lab-scenario').value;
    frames = labAgentTrace(scenario === 'invalid' ? 0 : Number($('#lab-quantity').value), scenario);
    step = Math.max(0, Math.min(step, frames.length - 1));
    const frame = frames[step];
    picture.innerHTML = labFlowPicture(frame.title);
    $('#lab-track').innerHTML = frames.map((f, i) => `<button data-lab-step="${i}" aria-current="${step === i ? 'step' : 'false'}">${i + 1} ${esc(f.title)}</button>`).join('<span aria-hidden="true">→</span>');
    $('#lab-frame').innerHTML = `<p class="eyebrow">${step + 1} / ${frames.length} · ${esc(frame.actor)}</p><h3>${esc(frame.title)}</h3><div class="case-io"><div><strong>收到的数据</strong><pre>${esc(caseValue(frame.input))}</pre></div><div><strong>这一步负责什么</strong><p>${esc(frame.action)}</p></div><div><strong>交出的数据</strong><pre>${esc(caseValue(frame.output))}</pre></div></div><p>${step === frames.length - 1 ? '本次流程已停止，可切换情况重新观察。' : '点击下一步，观察谁接到这份数据。'}</p>`;
    $('#lab-messages').textContent = JSON.stringify(frame.messages, null, 2);
    $('#lab-prev').disabled = step === 0; $('#lab-next').disabled = step === frames.length - 1;
  }
  $('#lab-quantity').oninput = () => flow(true); $('#lab-scenario').onchange = () => flow(true);
  $('#lab-next').onclick = () => { step++; flow(); }; $('#lab-prev').onclick = () => { step--; flow(); }; $('#lab-reset').onclick = () => flow(true);
  $('#lab-track').onclick = event => { const button = event.target.closest('[data-lab-step]'); if (button) { step = Number(button.dataset.labStep); flow(); $('#lab-track').querySelector(`[data-lab-step="${step}"]`).focus({ preventScroll: true }); } };
  flow(true);
  const commands = [
    ['node --version', '确认运行工具', '真实终端输出当前 Node.js 版本。本项目要求 20 或更高；若找不到 node，回到起步安装 nvm。'],
    ['node 00_start/hello.js', '第一个离线程序', 'Node.js 执行现有文件；默认计算两份早餐共 24 元，不调用模型，也不需要 npm install。'],
    ['npm run lesson -- start', '检查配置状态', 'npm 查找 package.json 的 lesson 命令，再把 start 交给运行器。只报告配置状态，不测试联网、不显示 Key。'],
    ['node 01_foundations/04_agent_loop/main.js --invalid', '观察参数失败', '数量为 0，工具检查后停止，退出码为 1。原例的模型请求固定；不需要 Key。'],
    ['npm install', '安装项目依赖', '联网安装 package.json 列出的依赖到 node_modules。完成依赖安装不等于模型凭证可用。'],
    ['npm run check', '真实连通检查', '读取根目录配置，实际调用聊天模型和已配置的嵌入服务，可能产生费用。结果以真实终端为准。'],
    ['npm run lesson -- langchain 04', '真实工具调用', '使用 LangChain 系列的实现和根目录凭证请求真实模型，可能产生费用；查看实际工具请求与结果。'],
    ['npm run site', '启动带答疑的学习站', '重新构建 HTML 并启动本地服务。打开终端显示的网址；改 .env 后需重启服务。双击 HTML 无法调用这个本地模型代理。'],
  ];
  $('#lab-commands').innerHTML = commands.map(([command, title], i) => `<button data-lab-command="${i}" aria-pressed="${i === 0}"><code>${esc(command)}</code><span>${esc(title)}</span></button>`).join('');
  function commandDetail(index) {
    const [command, title, description] = commands[index];
    $('#lab-command-detail').innerHTML = `<strong>${esc(title)}</strong><pre>${esc(command)}</pre><p>${esc(description)}</p><button id="lab-copy-command">复制到真实终端使用</button><small> Windows Git Bash / Linux Bash · 项目根目录</small>`;
    $('#lab-copy-command').onclick = () => copy(command);
    panel.querySelectorAll('[data-lab-command]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.labCommand) === index)));
  }
  panel.querySelectorAll('[data-lab-command]').forEach(b => b.onclick = () => commandDetail(Number(b.dataset.labCommand))); commandDetail(0);
}
