// 编辑审定的阶段与先修；同一系列内保持原课号，推荐学习顺序可跨主题跳转。
const foundation = ['start', 'basics', 'javascript', 'prompt', 'skills', 'agent-loop', 'agents'];
export function learningProfile(page) {
  const index = foundation.indexOf(page.id);
  if (index >= 0) return { stage: index < 2 ? '起步认知' : index < 6 ? '框架前基础' : '选择分支', prerequisite: index ? foundation[index - 1] : null, next: foundation[index + 1] || 'scratch-00', depth: 1 };
  if (!page.num) return { stage: page.id === 'advanced' ? '进阶导读' : '路线与参考', prerequisite: page.id === 'advanced' ? 'langchain-09' : null, depth: 1 };
  const n = Number(page.num);
  const stages = {
    observe: [null, ['观测导读', 1], ['单机部署', 2], ['上报与回查', 2], ['诊断与核算', 3], ['回归与交接', 3]][n],
    enterprise: [['只读工具', 1], ['预算核验', 1], ['制度检索', 2], ['人工审批', 2], ['专家协作', 3]][n],
    comic: n <= 2 ? ['项目起步', 2] : n <= 4 ? ['并行与状态', 3] : n <= 7 ? ['质量与审核', 3] : ['交付与运维', 3],
    scratch: n <= 4 ? ['手写地基', 2] : n <= 6 ? ['体验与协议', 2] : n <= 9 ? ['记忆与知识', 2] : n <= 11 ? ['编排与协作', 3] : n <= 15 ? ['安全与运维', 3] : ['交付', 3],
    langchain: n <= 5 ? ['框架入门', 1] : n <= 8 ? ['记忆与检索', 2] : n <= 14 ? ['图编排与协作', 3] : ['扩展与工程实践', 3],
    claude: n <= 3 ? ['SDK 入门', 1] : n <= 6 ? ['工具与协议接入', 2] : ['权限与状态进阶', 3],
    search: n <= 3 ? ['搜索基础', 1] : n <= 9 ? ['搜索引擎与数据库', 3] : n <= 12 ? ['向量与混合检索', 2] : ['检索工程与 Agent', 3],
    mcp: n <= 3 ? ['协议入门', 2] : n <= 6 ? ['协议能力实践', 2] : ['连接与应用进阶', 3],
  };
  const [stage, depth] = stages[page.series];
  let prerequisite = n ? `${page.series}-${String(n - 1).padStart(2, '0')}` : 'agent-loop';
  let next, preparation;
  if (page.series === 'observe' && n === 1) prerequisite = 'scratch-14';
  if (page.series === 'scratch' && n === 16) next = 'langchain-00';
  if (page.series === 'langchain' && n === 24) next = 'comic-00';
  // 漫剧工坊是项目实战：先学完 LangGraph 的图编排与人工审核再进来
  if (page.series === 'comic' && n === 0) prerequisite = 'langchain-12';
  if(page.series==='search') {
    if(n===0)prerequisite='javascript';
    if(n===3)next='search-10';
    if(n===10)prerequisite='search-03';
    if(n===9)preparation='还需先理解搜索第 10 课的向量概念；SQL 和数据库连接可在第 08 课补齐。';
    if(n===13||n===14)preparation='还需理解搜索第 04–06 课的索引、分片和分布式概念；这一段属于工程分支。';
    if(n===15)preparation='接入真实 Agent 前还需完成 LangChain 04–05 的工具调用与执行循环。';
  }
  return { stage, depth, prerequisite, next, preparation };
}

// 对每段独占内容估算：父标题的范围含子节，但整章汇总时不重复累计。
export function sectionTimes(tokens, depth = 1) {
  return tokens.flatMap((token, index) => {
    if (token.type !== 'heading_open' || token.tag === 'h1') return [];
    const level = Number(token.tag.slice(1));
    let end = index + 3;
    while (end < tokens.length && !(tokens[end].type === 'heading_open' && Number(tokens[end].tag.slice(1)) <= level)) end++;
    const content = tokens.slice(index + 3, end);
    const words = content.filter(t => t.type === 'inline').map(t => t.content).join('').length;
    const code = content.filter(t => t.type === 'fence').reduce((n, t) => n + t.content.split('\n').length, 0);
    const practice = content.some(t=>t.type==='fence' && /^(bash|sh|js|javascript|python|py|sql|typescript|ts)\b/.test(t.info)) || /练习|验收|动手|实验/.test(tokens[index + 1].content);
    const read = Math.max(2, Math.ceil(words / 220 + code / 8)) * depth;
    const hands = practice ? 5 * depth : 0;
    return [{ index, end, low: read + hands, high: read + hands + 3 * depth, practice, level }];
  });
}
