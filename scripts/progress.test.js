import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chapterProgress, recordAnswer, quizPassed, progressSummary } from '../docs/progress-core.js';
const html=fs.readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
const data=JSON.parse(html.match(/<script id="course-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
test('所有教学章节和小节都有测验，题目与正文锚点对应',()=>{
  const assessed=data.pages.filter(p=>p.assessment);
  assert.equal(assessed.length,109);
  const ids=new Set();
  for(const page of assessed){
    assert.equal(page.assessment.sections.length,page.toc.length);
    for(const quiz of [...page.assessment.sections,page.assessment.exam]){
      assert.ok(!ids.has(quiz.id));ids.add(quiz.id);
      assert.equal(quiz.options.length,3);assert.equal(new Set(quiz.options).size,3);
      assert.ok(quiz.answer>=0&&quiz.answer<3);assert.ok(quiz.signature);
      assert.ok(quiz.explanation);assert.ok(quiz.question);
      if(quiz.reference)assert.ok(page.toc.some(h=>h.id===quiz.reference));
    }
  }
  assert.ok(!html.includes('id="complete"'));
});
test('答错不点亮，只通过章末也不能通关，全部通过自动完成',()=>{
  const page=data.pages.find(p=>p.id==='skills');let records={};
  const quiz=page.assessment.sections[0];
  records=recordAnswer(quiz,(quiz.answer+1)%3,records);
  assert.equal(chapterProgress(page,records).passed,0);
  records=recordAnswer(page.assessment.exam,page.assessment.exam.answer,records);
  assert.equal(chapterProgress(page,records).complete,false);
  for(const section of page.assessment.sections)records=recordAnswer(section,section.answer,records);
  assert.equal(chapterProgress(page,records).complete,true);
  assert.equal(progressSummary(data.pages,records).complete,1);
});
test('刷新序列化保持进度，内容变动只失效相关关卡，旧手动标记不算通过',()=>{
  const page=data.pages.find(p=>p.id==='skills');let records={};
  for(const quiz of [...page.assessment.sections,page.assessment.exam])records=recordAnswer(quiz,quiz.answer,records);
  records=JSON.parse(JSON.stringify(records));assert.equal(chapterProgress(page,records).complete,true);
  const changed=structuredClone(page);changed.assessment.sections[0].signature='changed';
  assert.equal(chapterProgress(changed,records).complete,false);
  assert.equal(chapterProgress(changed,records).passed,chapterProgress(page,records).total-1);
  assert.equal(chapterProgress(page,{skills:true}).passed,0);
});
test('重试保留已过关记录，拒绝空答案与非法答案索引',()=>{
  const quiz=data.pages.find(p=>p.id==='skills').assessment.exam;
  let records=recordAnswer(quiz,quiz.answer,{});
  records=recordAnswer(quiz,(quiz.answer+1)%3,records);assert.equal(quizPassed(quiz,records),true);
  assert.equal(records[quiz.id].attempts,2);
  for(const value of [null,undefined,'0',-1,3,NaN])assert.throws(()=>recordAnswer(quiz,value,records));
});
