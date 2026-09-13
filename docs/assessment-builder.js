import { createHash } from 'node:crypto';
import { checkpointFor } from './checkpoint-bank.js';
const hash = text => createHash('sha256').update(text).digest('hex').slice(0,16);
const plain = text => text.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*`]/g,'').replace(/\s+/g,' ').trim();
function question(id, title, correct, wrong, reference, content) {
  const choices = [correct,...wrong];
  const rotate = parseInt(hash(id).slice(0,2),16) % choices.length;
  const options = [...choices.slice(rotate),...choices.slice(0,rotate)];
  return {id, question:title, options, answer:options.indexOf(correct), explanation:correct, reference, signature:hash(JSON.stringify({title,options,correct,content}))};
}
export function buildAssessment(page, tokens, timings) {
  if(page.overview || !page.visual || page.id==='home')return null;
  const checkpoint = checkpointFor(page);
  const sections = page.toc.map((heading,index)=>{
    const timing = timings[index];
    const section = tokens.slice(timing.index+3,timing.end);
    const paragraphs = section.flatMap((token,i)=>token.type==='paragraph_open' && section[i+1]?.type==='inline' ? [plain(section[i+1].content)] : []);
    const candidates = paragraphs.flatMap(p=>p.match(/[^。！？]+[。！？]?/g)||[]).map(s=>s.trim()).filter(s=>s.length>=25 && s.length<=220 && !/^https?:|^下一|^返回/.test(s));
    const terms=page.visual.concepts.flatMap(c=>c.toLowerCase().split(/[\s、，,与及/]+/)).filter(t=>t.length>1);
    const score=s=>terms.filter(t=>s.toLowerCase().includes(t)).length*3+Number(/负责|表示|需要|不能|不是|只有|区别|保证|避免|应该|必须|可以|默认/.test(s))-Number(/读懂|下一课|打开文件|你将学会/.test(s))*4;
    const excerpt = candidates.filter(s=>!/^❌|^误区|^错误示例/.test(s)).sort((a,b)=>score(b)-score(a))[0];
    const correct = excerpt || checkpoint.correct;
    const task = excerpt ? `读完「${heading.text}」，哪项说法与本节说明一致？` : `结合「${heading.text}」复习本章：${checkpoint.question}`;
    const q = question(`${page.id}:${heading.id}`,task,correct,checkpoint.wrong,heading.id,section.map(t=>t.content).join('\n'));
    return {...q,heading:heading.id,title:heading.text,level:heading.level,kind:excerpt?'reading':'review'};
  });
  return {sections,exam:question(`${page.id}:chapter`,checkpoint.question,checkpoint.correct,checkpoint.wrong,null,page.visual.question)};
}
