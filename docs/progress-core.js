// 纯函数：浏览器与 Node 测试共用；通关由全部有效测验记录推导。
export function quizPassed(quiz, records) {
  const record = records?.[quiz.id];
  return record?.signature === quiz.signature && record.passed === true;
}
export function chapterProgress(page, records) {
  if(!page.assessment)return {passed:0,total:0,complete:false,sectionsPassed:0};
  const quizzes=[...page.assessment.sections,page.assessment.exam];
  const passed=quizzes.filter(q=>quizPassed(q,records)).length;
  return {passed,total:quizzes.length,complete:passed===quizzes.length,sectionsPassed:page.assessment.sections.filter(q=>quizPassed(q,records)).length};
}
export function recordAnswer(quiz, selection, records) {
  if(!Number.isInteger(selection)||selection<0||selection>=quiz.options.length)throw new Error('请选择一个答案');
  const previous=records?.[quiz.id];
  const correct=selection===quiz.answer;
  return {...records,[quiz.id]:{signature:quiz.signature,passed:correct||quizPassed(quiz,records),attempts:(previous?.signature===quiz.signature?previous.attempts||0:0)+1}};
}
export function progressSummary(pages, records) {
  const chapters=pages.filter(p=>p.assessment);
  const states=chapters.map(p=>chapterProgress(p,records));
  return {chapters:chapters.length,complete:states.filter(s=>s.complete).length,passed:states.reduce((n,s)=>n+s.passed,0),total:states.reduce((n,s)=>n+s.total,0)};
}
