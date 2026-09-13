let caseStep=0,caseVariant=0;
function caseScene(kind) {
  const shapes={
    breakfast:'<path d="M65 115h115l-12 43H80Z"/><path d="M82 99c-10-18 10-16 0-34m33 34c-10-18 10-16 0-34m33 34c-10-18 10-16 0-34" fill="none"/><rect x="205" y="56" width="72" height="105" rx="7"/><path d="M219 78h43m-43 20h43m-43 20h24m-24 20h43" fill="none"/>',
    library:'<rect x="55" y="47" width="225" height="119" rx="8"/><path d="M65 106h205" fill="none"/><path d="M77 97V60h22v37m12 0V60h22v37m12 0V60h22v37m33 0-14-37 22-8 14 37M77 157v-38h22v38m12 0v-38h22v38m12 0v-38h22v38" fill="none"/><circle cx="235" cy="137" r="19"/><path d="m248 151 21 22" fill="none"/>',
    notice:'<rect x="80" y="42" width="175" height="135" rx="9"/><rect x="130" y="33" width="72" height="23" rx="6"/><path d="m99 81 6 6 11-12m-17 33 6 6 11-12m-17 33 6 6 11-12m19-49h92m-92 27h92m-92 27h59" fill="none"/>',
    trip:'<rect x="53" y="65" width="188" height="89" rx="15"/><path d="M64 78h158v35H64Z"/><path d="M103 78v35m40-35v35m40-35v35" fill="none"/><circle cx="95" cy="158" r="16"/><circle cx="204" cy="158" r="16"/><path d="M277 163V49l36 21-36 21M43 182h280" fill="none"/>',
  };
  return `<svg class="case-scene" viewBox="0 0 340 210" role="img" aria-label="${esc({breakfast:'早餐与小票',library:'图书馆规则查询',notice:'通知检查清单',trip:'春游计划'}[kind])}"><rect class="scene-bg" x="10" y="12" width="320" height="188" rx="24"/><g class="scene-shapes" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${shapes[kind]}</g></svg>`;
}
function caseValue(value){return typeof value==='string'?value:JSON.stringify(value,null,2);}
function drawCase() {
  const lesson=DATA.caseStudies[current.id];if(!lesson)return;
  const frames=lesson.variants[caseVariant].frames;caseStep=Math.min(caseStep,frames.length-1);
  const frame=frames[caseStep];
  $('#case-track').innerHTML=frames.map((f,i)=>`<button type="button" data-case-step="${i}" aria-current="${i===caseStep?'step':'false'}"><span>${i<caseStep?'✓':i+1}</span>${esc(f.title)}</button>`).join('<span class="case-arrow" aria-hidden="true">→</span>');
  $('#case-detail').innerHTML=`<div class="eyebrow">${caseStep+1} / ${frames.length} · ${esc(frame.actor)}</div><h3>${esc(frame.title)}</h3><div class="case-io"><div><strong>收到什么 · 输入</strong><pre>${esc(caseValue(frame.input))}</pre></div><div><strong>做了什么 · 处理</strong><p>${esc(frame.action)}</p></div><div><strong>交出什么 · 输出</strong><pre>${esc(caseValue(frame.output))}</pre></div></div>`;
  $('#case-prev').disabled=caseStep===0;$('#case-next').disabled=caseStep===frames.length-1;
  $('#case-counter').textContent=caseStep===frames.length-1?'本次流程已停止，可换个情况重新观察。':`当前第 ${caseStep+1} 步，共 ${frames.length} 步。`;
}
function mountCasePlayer() {
  if(new URLSearchParams(location.hash.slice(1)).has('source'))return;
  const lesson=DATA.caseStudies[current.id];
  if(current.id==='home') {
    const gallery=document.createElement('section');gallery.className='case-gallery';
    gallery.innerHTML='<h2>先看一个生活案例怎样运行</h2><p class="muted">切换情况，逐步观察输入、处理与输出。全部是离线教学图解。</p><div class="cards">'+Object.entries(DATA.caseStudies).map(([id,c])=>`<a class="card" href="${href(id,{heading:'case-player'})}">${caseScene(c.scene)}<h3>${esc(c.title)}</h3><p>${esc(c.analogy)}</p></a>`).join('')+'</div>';
    $('#journey')?.after(gallery);return;
  }
  if(!lesson)return;
  caseStep=0;caseVariant=0;
  const section=document.createElement('section');section.id='case-player';section.className='case-player';
  section.innerHTML=`<div class="case-intro"><div>${caseScene(lesson.scene)}</div><div><div class="eyebrow">生活场景 → 技术过程</div><h2>${esc(lesson.title)}</h2><p>${esc(lesson.analogy)}</p><span class="chip">离线教学重现 · 不调用模型</span></div></div><label for="case-variant">换一种情况，比较结果</label><select id="case-variant">${lesson.variants.map((v,i)=>`<option value="${i}">${esc(v.name)}</option>`).join('')}</select><div id="case-track" class="case-track" aria-label="案例执行步骤"></div><div id="case-detail" aria-live="polite" aria-atomic="true"></div><div class="actions"><button id="case-prev">上一步</button><button id="case-next" class="primary">下一步</button><button id="case-restart">从头观察</button><span id="case-counter" class="muted"></span></div><p class="case-boundary"><strong>这个比方的边界：</strong>${esc(lesson.boundary)}</p><details><summary>案例审核：为什么这样画</summary><p>${esc(lesson.review)}</p><a href="${href(current.id,{source:lesson.source})}">对照本案例源码</a> · <a href="${href('case-review')}">查看本轮案例审核记录</a></details>`;
  $('.visual-panel')?.before(section);
  $('#case-variant').onchange=event=>{caseVariant=Number(event.target.value);caseStep=0;drawCase();};
  $('#case-next').onclick=()=>{caseStep++;drawCase();};$('#case-prev').onclick=()=>{caseStep--;drawCase();};$('#case-restart').onclick=()=>{caseStep=0;drawCase();};
  $('#case-track').onclick=event=>{const button=event.target.closest('[data-case-step]');if(button){caseStep=Number(button.dataset.caseStep);drawCase();$('#case-track').querySelector(`[data-case-step="${caseStep}"]`).focus({preventScroll:true});}};
  drawCase();
}
