import { readFileSync } from 'node:fs';
import { projectStages } from './document-qc.js';

const groups = JSON.parse(readFileSync(new URL('../docs/agent-day/fde.json', import.meta.url), 'utf8'));
const readings = {
  pdf: ['pypdf · 文本提取与 OCR', 'https://pypdf.readthedocs.io/en/stable/user/extract-text.html'],
  word: ['python-docx · 表格结构', 'https://python-docx.readthedocs.io/en/latest/user/tables.html'],
  langgraph: ['LangGraph · 中断与恢复', 'https://docs.langchain.com/oss/python/langgraph/interrupts'],
  llama: ['LlamaIndex · RAG', 'https://developers.llamaindex.ai/python/framework/understanding/rag/'],
  aider: ['Aider · 编码助手', 'https://aider.chat/docs/'],
  qlora: ['QLoRA 论文', 'https://arxiv.org/abs/2305.14314'],
  ollama: ['Ollama · 接口兼容性', 'https://docs.ollama.com/api/openai-compatibility'],
  faq: ['Ollama · 本地部署', 'https://docs.ollama.com/faq'],
  docker: ['Docker Compose · 容器网络', 'https://docs.docker.com/compose/how-tos/networking/'],
  logs: ['Docker · 日志', 'https://docs.docker.com/reference/cli/docker/container/logs/'],
  metrics: ['scikit-learn · 混淆矩阵', 'https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html'],
  owasp: ['OWASP · 大模型应用风险', 'https://owasp.org/www-project-top-10-for-large-language-model-applications/'],
};

const projects = new Map(projectStages.flatMap(stage=>stage.steps.map(s=>[s.interview,s.id])));

function pair(item) {
  const { id, name, q, answer, check, follow, followAnswer, followCheck, code } = item;
  const refs = item.refs?.map(key => readings[key]);
  const common = { name, refs, projectId:projects.get(id) };
  return [
    { ...common, id, label:id+' · '+name+' · 主问', question:q, conclusion:answer, why:check,
      key:answer+'\n得分点　'+check, code },
    { ...common, id:id+'-follow', parent:id, label:id+' · '+name+' · 追问', title:q,
      question:follow, conclusion:followAnswer, why:followCheck, key:followAnswer+'\n得分点　'+followCheck },
  ];
}

export const fdeStages = groups.map(({title, topic, items}) => ({
  title, topic, time:items[0].id+' – '+items.at(-1).id, steps:items.flatMap(pair),
}));

export function fdeHandout() {
  const lines = ['# FDE 前线部署工程师 · 文档质检面试 20 题',
    '根据岗位描述设计的模拟面试。先用 60 到 90 秒回答主问，再试着应对条件变化。经历题请替换成真实分工和证据，练习用的数字均为假设。',
    '运行 `npm run site` 后可点题号进入网页，接受面试官点评或继续向 AI 提问。请勿输入客户原文、身份信息或密钥。',
    '## 题目速览'];
  for (const stage of fdeStages) {
    lines.push('### '+stage.title);
    for (const step of stage.steps.filter(s => !s.parent)) {
      lines.push('['+step.id+' · '+step.name+'](http://localhost:4399/coach.html?set=fde#'+step.id+')　'+step.question);
    }
  }
  for (const stage of fdeStages) {
    lines.push('## '+stage.title+' · 参考回答与追问');
    for (const s of stage.steps) {
      if (!s.parent) lines.push('### '+s.id+' · '+s.name, s.question);
      else lines.push('**面试官追问**　'+s.question);
      lines.push('**参考回答**　'+s.conclusion, '**面试得分点**　'+s.why);
      if (s.code) lines.push('```python\n'+s.code+'\n```');
      if (s.parent && s.refs) lines.push('延伸阅读　'+s.refs.map(([name,url])=>'['+name+']('+url+')').join(' · '));
    }
  }
  return lines.join('\n\n')+'\n';
}
