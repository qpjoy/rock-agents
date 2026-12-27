import { readFileSync } from 'node:fs';

const bank = JSON.parse(readFileSync(new URL('../docs/agent-day/mixed.json', import.meta.url), 'utf8'));
const letters = 'ABC';
export const rounds = bank.map(({name,questions}, index) => ({
  title: name,
  topic: '第'+(index+1)+'组',
  time: questions[0].id+' – '+questions.at(-1).id,
  steps: questions.map(({id, topic, type, question, options, letter, answer, why}) => {
    const conclusion = letter ? letter+' · '+answer : answer;
    return {id, label:topic+' · '+type, question, options, letter, conclusion, why,
      key:(letter?'正确选项':'参考结论')+'　'+conclusion+'\n\n关键依据　'+why};
  }),
}));

export function mixedHandout() {
  const lines = ['# Agent 开发 · 100 题混练', '',
    '共 10 组，每组 3 道单选、7 道开放题。先独立答题，再翻到后半部分核对。案例数据为教学设定，开放题可有其他合理解法。', '',
    '本机启动 npm run site 后可进入 [AI 混练](http://localhost:4399/coach.html?set=100)。', ''];
  for (const [i,round] of rounds.entries()) {
    lines.push('## 第 '+(i+1)+' 组 · '+round.title,'');
    for (const s of round.steps) {
      lines.push('**'+s.id+'　'+s.label+'**　'+s.question,'');
      if (s.options) lines.push(...s.options.map((t,n)=>'- '+letters[n]+'　'+t),'');
    }
  }
  lines.push('---','','# 答案与依据','');
  for (const [i,round] of rounds.entries()) {
    lines.push('## 第 '+(i+1)+' 组 · '+round.title+' · 核对','');
    for (const s of round.steps) {
      lines.push('**'+s.id+'　'+(s.letter?'✓ 正确选项':'参考结论')+'**　'+s.conclusion,'','**关键依据**　'+s.why,'');
    }
  }
  return lines.join('\n');
}
