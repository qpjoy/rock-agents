import fs from 'node:fs';
import { captureStock } from './capture-stock.js';
import { buildDay } from './build-day.js';
import { mixedHandout } from './mixed-bank.js';
import { fdeHandout } from './fde-bank.js';
import { buildInterview } from './build-interview.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import { guides, series, lessonVisuals, parseVisual } from '../docs/lesson-visuals.js';
import { learningProfile, sectionTimes } from '../docs/learning-path.js';
import { buildAssessment } from '../docs/assessment-builder.js';
import { caseStudies } from '../docs/case-studies.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const exists = file => fs.existsSync(path.join(root,file));
export const slug = value => value.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu,'').trim().replace(/\s+/g,'-');
const pages = guides.map(g=>({...g,visual:parseVisual(g.visual)}));
pages.push({id:'lab',path:'docs/immersive-lab.md',title:'沉浸式实验台：配置与 Agent 数据流',group:'起步实验'});
for (const s of series) {
  pages.push({id:s.id,path:s.dir+'/README.md',group:s.group,series:s.id,title:s.title,overview:true,visual:parseVisual(lessonVisuals[s.id][0])});
  const dirs=fs.readdirSync(path.join(root,s.dir,'lessons')).filter(d=>/^\d\d-/.test(d)).sort();
  if(dirs.length!==lessonVisuals[s.id].length) throw new Error(`章节图表数量不匹配：${s.id}`);
  for(const [index,dir] of dirs.entries()) {
    const num=dir.slice(0,2), file=`${s.dir}/lessons/${dir}/README.md`;
    const title=read(file).split('\n')[0].replace(/^#\s*/,'').replace(/^第\s*\d+\s*课\s*[·｜|：:]?\s*/,'');
    pages.push({id:`${s.id}-${num}`,path:file,group:s.group,series:s.id,num,title,command:`${s.id} ${num}`,visual:parseVisual(lessonVisuals[s.id][index]),codePath:`${s.dir}/lessons/${dir}/main.js`});
  }
}
pages.push({id:'diagram-notes',path:'docs/archify-research.md',title:'图表设计与 Archify 调研',group:'附录'});
pages.push({id:'teaching',path:'docs/teaching-guide.md',title:'课程内容维护规范',group:'附录'});
pages.push({id:'case-review',path:'docs/case-review.md',title:'生活案例图解与审核记录',group:'附录'});
pages.push({id:'observe-server',path:'02_agents/observability/SERVER.md',group:'02 · Agent',series:'observe',title:'天气助手 · 服务器部署手册'});
const byPath=new Map(pages.map(p=>[p.path,p]));
const sources={};
for (const name of ['compose.yaml','package.json','.env.example','deploy.sh','send.sh','nginx.conf','Dockerfile','ui/index.html','ui/style.css']) {
  const file='02_agents/observability/'+name;
  sources[file]=read(file);
}
function collect(dir) {
  for(const e of fs.readdirSync(path.join(root,dir),{withFileTypes:true})) {
    if(['node_modules','.git','data','.venv','__pycache__'].includes(e.name)) continue;
    const file=path.posix.join(dir,e.name);
    if(e.isDirectory())collect(file);
    else if(/\.(js|py)$/.test(file)) sources[file]=read(file);
  }
}
for(const dir of ['00_start','01_foundations','02_agents','03_retrieval','04_mcp','05_advanced','lib'])collect(dir);
for(const file of ['.env.example','package.json','scripts/run.js','scripts/doctor.js','scripts/serve-site.js','docs/diagrams/agent-loop.workflow.json'])sources[file]=read(file);
for(const g of pages) if(g.command&&!g.codePath)g.codePath=g.path.replace('README.md','main.js');
const md=new MarkdownIt({html:false,linkify:false,typographer:false});
const headingClose = md.renderer.rules.heading_close || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.heading_close = (tokens, idx, options, env, self) => {
  const timing = tokens[idx].meta?.timing;
  return (timing ? ` <small class="section-time">约 ${timing.low}–${timing.high} 分钟${timing.practice ? ' · 含动手' : ' · 理解'}</small>` : '') + headingClose(tokens, idx, options, env, self);
};
const defaultLink=md.renderer.rules.link_open || ((tokens,idx,options,env,self)=>self.renderToken(tokens,idx,options));
md.renderer.rules.link_open=(tokens,idx,options,env,self)=>{
  const token=tokens[idx], href=token.attrGet('href')||'';
  if(/^https?:\/\//.test(href)){token.attrSet('target','_blank');token.attrSet('rel','noopener noreferrer');}
  else if(!/^[a-z]+:/i.test(href)) {
    const [raw,anchor='']=href.split('#');
    let target;
    try {target=raw?path.posix.normalize(path.posix.join(path.posix.dirname(env.page.path),decodeURIComponent(raw))):env.page.path;}catch{target='';}
    const page=byPath.get(target);
    if(page) token.attrSet('href','#'+new URLSearchParams({page:page.id,...(anchor?{heading:decodeURIComponent(anchor)}:{})}));
    else if(Object.hasOwn(sources,target)) token.attrSet('href','#'+new URLSearchParams({page:env.page.id,source:target}));
    else if(raw) {token.attrSet('href','#page='+env.page.id);token.attrSet('title','请在本地仓库查看：'+raw);}
  }
  return defaultLink(tokens,idx,options,env,self);
};
// 离线站不加载徽章和远程图片；教材中的图片保留文字说明及显式链接。
md.renderer.rules.image=(tokens,idx)=>`<span class="image-note">[图片：${md.utils.escapeHtml(tokens[idx].content || '插图')}]</span>`;
for(const page of pages) {
  const markdown=read(page.path).replace(/<p>\s*(?:<img[^>]*>\s*)+<\/p>/g,'').replace(/<\/?details>/g,'').replace(/<summary>(.*?)<\/summary>/g,'\n### $1\n');
  const env={page}, tokens=md.parse(markdown,env), used=new Map(); page.toc=[];
  page.learning = learningProfile(page);
  const timings = sectionTimes(tokens, page.learning.depth);
  const top = timings.filter(t => !timings.some(parent => parent.index < t.index && parent.end > t.index));
  page.learning.minutes = [top.reduce((sum,t)=>sum+t.low,0),top.reduce((sum,t)=>sum+t.high,0)];
  for(let i=0;i<tokens.length;i++)if(tokens[i].type==='heading_open') {
    const text=tokens[i+1].content,base=slug(text),count=used.get(base)||0,id=base+(count?'-'+count:'');used.set(base,count+1);
    const timing = timings.find(t=>t.index===i);
    if(timing)tokens[i+2].meta={timing};
    tokens[i].attrSet('id',id); if(tokens[i].tag!=='h1')page.toc.push({id,text,level:tokens[i].tag,minutes:timing?[timing.low,timing.high]:null});
  }
  page.assessment=buildAssessment(page,tokens,timings);
  page.html=md.renderer.render(tokens,md.options,env);
  page.search=markdown.replace(/[`#*>|]/g,'').slice(0,40000);
}
// 同一份离线图解可独立打开，也可从第 00 课进入。仅打包指定源码和请求正文。
const base = "02_agents/enterprise-lab/";
const stockFiles = ["lessons/00-stock/main.js", "lib/agent.js", "lib/model.js",
  "lib/catalog.js", "lib/cli.js", "lib/simulate.js"];
const stockData = {
  traces: await captureStock(),
  sources: Object.fromEntries(stockFiles.map(file => [path.basename(file), read(base+file)])),
};
const stockLab = read("docs/stock-template.html")
  .replace("/* LAB_CSS */", () => read("docs/stock.css"))
  .replace("/* LAB_DATA */", () => JSON.stringify(stockData).replace(/</g,'\\u003c'))
  .replace("/* LAB_JS */", () => read("docs/stock-lab.js"));
fs.writeFileSync(path.join(root, "docs/stock-lab.html"), stockLab);
const day = buildDay(read);
fs.writeFileSync(path.join(root, 'docs/agent-day.html'), day.html);
fs.writeFileSync(path.join(root, 'docs/agent-day.md'), day.markdown);
fs.writeFileSync(path.join(root, 'docs/agent-100.md'), mixedHandout());
fs.writeFileSync(path.join(root, 'docs/fde-20.md'), fdeHandout());
const interview = buildInterview(read, sources, new Set(pages.map(p => p.id)));
fs.writeFileSync(path.join(root, 'docs/interview.html'), interview);
const data={pages,series,sources,caseStudies,stockLab,archify:read('docs/diagrams/agent-loop.html'),licenses:{archify:read('docs/diagrams/ARCHIFY-LICENSE.txt'),archifyThirdParty:read('docs/diagrams/ARCHIFY-THIRD-PARTY-NOTICES.md')}};
const safeJSON=JSON.stringify(data).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const css=['docs/site.css','docs/progress.css','docs/case-player.css','docs/immersive-lab.css'].map(read).join('\n');
const js=['docs/progress-core.js','docs/lab-core.js'].map(file=>read(file).replace(/^export /gm,'')).join('\n')+'\n'+['docs/site.js','docs/assistant.js','docs/interactions.js','docs/progress-ui.js','docs/case-player.js','docs/immersive-lab.js'].map(read).join('\n')+'\nrender();';
const result=read('docs/site-template.html').replace('/* SITE_CSS */',()=>css).replace('/* SITE_DATA */',()=>safeJSON).replace('/* SITE_JS */',()=>js);
fs.writeFileSync(path.join(root,'docs/index.html'),result);
console.log(`学习站已生成：${pages.length} 篇文档，${pages.filter(p=>p.num).length} 节课程，${Object.keys(sources).length} 份源码。单文件可离线打开。`);
