const quizMemoryKey='rock-learning-quizzes-v1';
function refreshDone() {
  done.clear();for(const page of DATA.pages)if(chapterProgress(page,quizRecords).complete)done.add(page.id);
}
function decorateNavigation() {
  for(const link of document.querySelectorAll('#navigation a')) {
    const page=PAGES.get(new URLSearchParams(link.hash.slice(1)).get('page'));
    if(!page)continue;
    const children=page.overview?DATA.pages.filter(p=>p.series===page.series&&p.assessment):[];
    const state=chapterProgress(page,quizRecords);
    const count=children.filter(p=>done.has(p.id)).length;
    if(children.length || state.total) {
      const badge=document.createElement('small');badge.className='nav-progress';
      badge.textContent=children.length?`${count}/${children.length} 章${count===children.length?' ✓':''}`:`${state.passed}/${state.total} 关`;
      link.append(badge);
    }
  }
}
function quizElement(quiz, chapterExam=false) {
  const passed=quizPassed(quiz,quizRecords);
  const box=document.createElement('details');box.className='quiz-box';box.id='quiz-'+quiz.id;
  const summary=document.createElement('summary');summary.textContent=`${passed?'✓ 已通过':'○ 待挑战'} · ${chapterExam?'章末场景测验':'小节随堂核对'}${chapterExam?'':' · '+quiz.title}`;
  box.append(summary);
  const form=document.createElement('form');form.className='quiz-form';
  const fieldset=document.createElement('fieldset');
  const legend=document.createElement('legend');legend.textContent=quiz.question;fieldset.append(legend);
  quiz.options.forEach((option,index)=>{
    const label=document.createElement('label');
    const radio=document.createElement('input');radio.type='radio';radio.name='answer';radio.value=String(index);radio.required=true;
    label.append(radio,document.createTextNode(option));fieldset.append(label);
  });
  const submit=document.createElement('button');submit.type='submit';submit.textContent='提交答案';submit.className='primary';
  const feedback=document.createElement('div');feedback.className='quiz-feedback';feedback.setAttribute('role','status');
  form.append(fieldset,submit,feedback);box.append(form);
  if(chapterExam){const note=document.createElement('p');note.className='muted';note.textContent='章末题与所有小节题全部通过，才会自动点亮本章。可以先做题，也可以回看教材后再试。';box.insertBefore(note,form);}
  form.onsubmit=event=>{
    event.preventDefault();const choice=form.querySelector('input:checked');if(!choice)return;
    const correct=Number(choice.value)===quiz.answer;
    quizRecords=recordAnswer(quiz,Number(choice.value),quizRecords);save(quizMemoryKey,quizRecords);refreshDone();
    const isPassed=quizPassed(quiz,quizRecords);
    summary.textContent=`${isPassed?'✓ 已通过':'○ 待挑战'} · ${chapterExam?'章末场景测验':'小节随堂核对'}${chapterExam?'':' · '+quiz.title}`;
    feedback.replaceChildren();
    const verdict=document.createElement('strong');verdict.textContent=correct?'答对了。':`这次未答对。${isPassed?'此前通过记录仍保留。':'回看解释后可以重试。'}`;
    const explanation=document.createElement('p');explanation.textContent='核对依据：'+quiz.explanation;feedback.append(verdict,explanation);
    if(quiz.reference){const link=document.createElement('a');link.href=href(current.id,{heading:quiz.reference});link.textContent='回看本节';feedback.append(link);}
    updateChapterStatus();navigation();updateSectionMarks();
    if(correct&&done.has(current.id))toast('本章全部测验通过，已自动通关！');
  };
  return box;
}
function updateSectionMarks() {
  if(!current.assessment)return;
  for(const quiz of current.assessment.sections) {
    const heading=document.getElementById(quiz.heading);if(!heading)continue;
    heading.querySelector('.section-check')?.remove();
    const badge=document.createElement('small');badge.className='section-check';badge.textContent=quizPassed(quiz,quizRecords)?' ✓ 小节通过':' ○ 未过关';heading.append(badge);
  }
  for(const link of document.querySelectorAll('.toc a')) {
    const id=new URLSearchParams(link.hash.slice(1)).get('heading');
    const quiz=current.assessment.sections.find(q=>q.heading===id);if(!quiz)continue;
    link.querySelector('.toc-check')?.remove();const badge=document.createElement('span');badge.className='toc-check';badge.textContent=quizPassed(quiz,quizRecords)?' ✓':' ○';link.append(badge);
  }
}
function updateChapterStatus() {
  const holder=$('#chapter-progress');if(!holder)return;
  const state=chapterProgress(current,quizRecords);
  holder.replaceChildren();
  const title=document.createElement('strong');title.textContent=state.complete?'✓ 本章已通关':`本章进度 · ${state.passed} / ${state.total} 关`;
  const bar=document.createElement('progress');bar.max=state.total;bar.value=state.passed;bar.setAttribute('aria-label','本章测验进度');
  const note=document.createElement('p');note.textContent=`小节 ${state.sectionsPassed}/${current.assessment.sections.length} · 章末测验${quizPassed(current.assessment.exam,quizRecords)?'已通过':'待通过'}。答题记录保存在当前浏览器。`;
  const next=[...current.assessment.sections,current.assessment.exam].find(q=>!quizPassed(q,quizRecords));
  holder.append(title,bar,note);
  if(next){const button=document.createElement('button');button.textContent='继续下一关';button.onclick=()=>{const target=document.getElementById('quiz-'+next.id);target.open=true;target.scrollIntoView({block:'center'});target.querySelector('input')?.focus({preventScroll:true});};holder.append(button);}
  const overview=document.createElement('a');overview.href=href('home',{heading:'journey'});overview.textContent='查看总览进度';holder.append(overview);
  if(state.passed){
    const reset=document.createElement('button');reset.className='restart-chapter';reset.textContent='重学本章';
    reset.onclick=()=>{
      if(reset.dataset.confirm!=='yes'){reset.dataset.confirm='yes';reset.textContent='确认清除本章通关记录';return;}
      for(const quiz of [...current.assessment.sections,current.assessment.exam])delete quizRecords[quiz.id];
      save(quizMemoryKey,quizRecords);refreshDone();render();toast('已重置本章；其他章节进度保留。');
    };holder.append(reset);
  }
}
function journeyOverview() {
  const holder=document.createElement('section');holder.id='journey';holder.className='journey';
  const summary=progressSummary(DATA.pages,quizRecords);
  holder.innerHTML=`<div class="eyebrow">LEARNING QUEST · 学习通关地图</div><h2>每过一关，点亮一步。</h2><div class="quest-stats"><strong>${summary.complete} / ${summary.chapters}<small>章节通关</small></strong><strong>${summary.passed} / ${summary.total}<small>测验通过</small></strong><strong>${Math.round(summary.passed/Math.max(1,summary.total)*100)}%<small>总进度</small></strong></div><progress max="${summary.total}" value="${summary.passed}" aria-label="全部测验进度"></progress><p class="muted">小节核对 + 章末场景题全部答对后，章节自动打勾。题目可反复练习，阅读不锁定。通关代表完成本教材自测，不等于独立工程能力认证。</p>`;
  const groups=[['起步与基础',['start','basics','javascript','prompt','skills','agent-loop','agents'].map(id=>PAGES.get(id))],...DATA.series.map(s=>[s.title,DATA.pages.filter(p=>p.assessment&&p.series===s.id)]),['主题与进阶',DATA.pages.filter(p=>['retrieval','advanced'].includes(p.id))]];
  for(const [name,pages] of groups) {
    const cleared=pages.filter(p=>done.has(p.id)).length;
    const group=document.createElement('details');group.className='quest-world';group.open=!pages[0]?.series;
    const label=document.createElement('summary');label.textContent=`${cleared===pages.length?'✓':'◇'} ${name} · ${cleared}/${pages.length} 章`;group.append(label);
    const grid=document.createElement('div');grid.className='quest-levels';
    for(const page of pages) {
      const state=chapterProgress(page,quizRecords),link=document.createElement('a');link.href=href(page.id);link.className='quest-level '+(state.complete?'cleared':state.passed?'started':'');
      const title=document.createElement('strong');title.textContent=`${state.complete?'✓':state.passed?'◐':'○'} ${page.title}`;
      const detail=document.createElement('small');detail.textContent=`${state.passed}/${state.total} 关 · ${page.learning.stage}`;
      link.append(title,detail);grid.append(link);
    }
    group.append(grid);holder.append(group);
  }
  const next=DATA.pages.find(p=>p.assessment&&!done.has(p.id)&&chapterProgress(p,quizRecords).passed>0)||['start','basics','javascript','prompt','skills','agent-loop','agents','scratch-00','langchain-00','enterprise-00','comic-00'].map(id=>PAGES.get(id)).find(p=>!done.has(p.id));
  if(next){const link=document.createElement('a');link.className='primary foundation-next';link.href=href(next.id);link.textContent='继续闯关：'+next.title;holder.append(link);}
  const foot=document.createElement('p');foot.className='muted';foot.textContent='旧版手动完成标记不计入测验通关。记录按当前网址保存，清除浏览器数据或换端口不会自动迁移；内容或题目更新后，受影响的关卡需重新核对。';holder.append(foot);
  return holder;
}
function mountQuizzes() {
  // 清除旧版“手动标记”界面，通关只从答题记录推导。
  $('.finish')?.remove();
  if(new URLSearchParams(location.hash.slice(1)).has('source'))return;
  if(current.id==='home'){$('#page .hero').after(journeyOverview());return;}
  if(!current.assessment)return;
  const article=$('.article');
  const headingNodes=[...article.querySelectorAll('h2,h3,h4,h5,h6')];
  for(const quiz of [...current.assessment.sections].reverse()) {
    const heading=document.getElementById(quiz.heading);if(!heading)continue;
    const end=headingNodes.slice(headingNodes.indexOf(heading)+1).find(h=>Number(h.tagName.slice(1))<=Number(heading.tagName.slice(1)));
    const box=quizElement(quiz);
    if(end)end.before(box);else article.append(box);
  }
  article.after(quizElement(current.assessment.exam,true));
  const status=document.createElement('section');status.id='chapter-progress';status.className='chapter-progress';$('#page h1').after(status);
  updateChapterStatus();updateSectionMarks();
}
window.addEventListener('storage',event=>{if(event.key===quizMemoryKey||event.key===null){quizRecords=stored(quizMemoryKey,{});if(!quizRecords||typeof quizRecords!=='object'||Array.isArray(quizRecords))quizRecords={};refreshDone();render();}});
