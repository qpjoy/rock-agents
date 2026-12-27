// 题库只有一份。离线讲义、自测页和模型陪练使用相同题目及参考答案。
export function buildDay(read) {
  const data=JSON.parse(read('docs/agent-day/course.json'))
  const html=read('docs/agent-day/template.html').replace('/*COURSE*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
  const {parts,refs,schedule,talk,sample,marks,note}=data
  const num=n=>String(n).padStart(2,'0')
  const print=[]
  const add = (...lines)=> print.push(...lines,'')
  add('# Agent 开发一日冲刺 · 口述与案例讲义','',
  '**08:30–20:00　|　6 × 90 分钟学习　|　5 × 30 分钟休息　|　60 道主问 + 60 道追问 + 6 道实战**','',
  '通过本地学习站打开 [AI 逐题陪练](coach.html)，也可用[离线练习页](agent-day.html)计时口述，或直接拿本讲义练。第一部分是题面，第二部分是参考答案。总时长 11 小时 30 分钟，含两次用餐。若换开始时间，整张表平移即可。','',
  '| 时间 | 阶段 | 本节交付 | 随后休息 |','|---|---|---|---|',
  ...parts.map((s,i)=>'| '+s.time+' | '+num(i+1)+' '+s.title+' | '+s.goal+' | '+(s.rest||'20:00 结束')+' '+(s.meal||'')+' |'))
  add('## 每节的 90 分钟怎么用','',...schedule.map(([m,n,d])=>'- **'+m+' 分钟 · '+n+'**　'+d))
  add('**答题方法**　'+talk,'','**示范**　'+sample,'','**自评方法**　'+marks,'',note)
  add('## 陌生题怎么答','','| 问法 | 起手和验证方法 |','|---|---|',...data.patterns.map(([q,a])=>'| '+q+' | '+a+' |'))
  add('## 第一部分　题面','', '盖住后半本的答案。先说主问，再读追问。建议用纸分四列记录题号、自己的结论、证据、还缺什么。')
  parts.forEach((s,i)=>{
  add('### '+num(i+1)+'　'+s.time+'　'+s.title,'','**案例　'+s.hook+'**','',s.problem)
  s.q.forEach(([q,a,f],j)=>add('**'+num(i*10+j+1)+'　'+q+'**','', '追问　'+f))
  add('**换题实战 '+(i+1)+'**　'+s.test)
  if(s.rest)add('休息 '+s.rest+'　'+(s.meal||'离开屏幕，下一节再回想。'))
  })
  add('### 19:50–20:00　六题混抽','', '从每阶段随机抽一道主问，各答 60 秒，不看材料。没有抽题工具时可用 04、18、29、35、44、60。最后 4 分钟核对答案，写下两个最需要重练的判断。','',
  '| 阶段 | 独立讲清 / 10 | 待练题号 | 换题是否独立完成 | 最想复查的证据 |','|---|---|---|---|---|',...parts.map(s=>'| '+s.topic+' | | | | |'))
  add('---','','## 第二部分　案例拆解与参考答案','', '重点比较自己的判断依据和条件变化，不要求逐字背诵。')
  parts.forEach((s,i)=>{
  add('### '+num(i+1)+'　'+s.title+' · 讲解','','**'+s.hook+'**','',...s.steps.map(([h,d])=>'- **'+h+'**　'+d))
  add('可选复现　'+s.see,'','```bash',s.experiment,'```')
  s.q.forEach(([q,a,f,b],j)=>add('**'+num(i*10+j+1)+'　'+q+'**','',a,'','*'+f+'*　'+b))
  add('**换题 '+(i+1)+' 核对**　'+s.solution)
  add('回查　'+['[本地源码](../'+s.source+')','[本库面试题深读](interview.html#'+s.more+')', ...refs.filter(([n])=>n===i).map(([,t,l])=>'['+t+']('+l+')')].join(' · '))
  })
  add('### 复现实验的范围','',note,'','订单与退款另在相邻的 knock-agents 根目录运行 `python3 -B lab/orders.py` 和 `python3 -B lab/refunds.py`，只检查顺序重放。练习方法参考 [knock-teach](../../knock-skills/skills/learning/knock-teach/SKILL.md)。')
  return {html, markdown:print.join('\n')}
}
