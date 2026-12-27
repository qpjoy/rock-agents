import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('../02_agents/document-qc/', import.meta.url));
export const sprintStages = JSON.parse(readFileSync(join(root,'sprint/course.json'),'utf8'));
for (const group of sprintStages) for (const s of group.steps) {
  s.key=[s.why,s.answer,s.fix,s.follow,s.reply].join('\n');
}
export const validSprint = input => input && /^H(0[1-9]|1\d|2[0-4])$/.test(input.id) &&
  typeof input.id==='string' && typeof input.fault==='boolean' && Object.keys(input).length===2;
const course = JSON.parse(readFileSync(join(root, 'course.json'), 'utf8'));
export const projectStages = course.map(({title, steps}) => ({
  title, topic: title, time: steps[0].id+' – '+steps.at(-1).id,
  steps: steps.map(step => ({...step, label:step.id+' · '+step.name, key:step.answer+'\n实操　'+step.practice})),
}));
const numbers = new Map(projectStages.flatMap(s=>s.steps).map((s,i)=>[s.id, String(i+1)]));
const samples = ['draft','history','fixed','variant'];
export function samplePath(url) {
  const m = /^\/project-sample\/(\w+)\/(report\.pdf|assets\.docx)$/.exec(url);
  return m && samples.includes(m[1]) ? join(root, 'samples', m[1], m[2]) : null;
}
export function validExperiment(input) {
  return input && numbers.has(input.id) && samples.includes(input.case)
    && ['naive','scoped'].includes(input.policy) && ['python','docker'].includes(input.runner)
    && Object.keys(input).length===4;
}

const execute = promisify(execFile);
const localPython = join(root,'.venv',process.platform==='win32' ? 'Scripts/python.exe' : 'bin/python');
const sandbox = ['run','--pull=never','--rm','--network','none','--read-only','--cap-drop','ALL',
  '--security-opt=no-new-privileges','--memory','192m','--pids-limit','48','rock-document-qc:demo'];
let running=0;

// 只运行课程内置的固定入口。拒绝脚本、路径、自定义镜像、环境变量或任意参数。
export async function runExperiment(input, reply) {
  const sprint=validSprint(input);
  if (!sprint && !validExperiment(input)) return reply(400,{error:'请从实操页选择题号、样本、策略和运行环境。'});
  if (running >= 3) return reply(429,{error:'同时运行中的实验较多，请稍后再试。'});
  const docker = input.runner==='docker';
  const venv = sprint ? join(root,'sprint/.venv',process.platform==='win32' ? 'Scripts/python.exe':'bin/python') : localPython;
  const binary = docker ? 'docker' : existsSync(venv) ? venv : 'python3';
  const args = sprint ? ['-B','-E','-s','sprint/run.py',input.id,...(input.fault?['--fault']:[])] :
    [...(docker ? sandbox : ['-B','-E','-s','lab.py']),
    '--step', numbers.get(input.id), '--case',input.case, '--policy',input.policy,'--json'];
  const env={PATH:process.env.PATH, HOME:process.env.HOME, LANG:'en_US.UTF-8'};
  running++;
  try {
    const {stdout} = await execute(binary,args,{cwd:root,env,timeout:25000,maxBuffer:256*1024});
    const result=JSON.parse(stdout);
    if ((!sprint && !result.title) || !result.code || !result.data) throw new Error('bad output');
    return reply(200,result);
  } catch (err) {
    const error = err.killed ? '运行超时，请先用本机 Python 重试。' : sprint
      ? '实验未完成。请检查 sprint/.venv 与本地依赖，OCR 需要 Tesseract，语义检索需要先下载 BGE。可按页面命令单独复现。' : docker
      ? '容器未运行成功。请启动 Docker 并在项目目录执行 docker build -t rock-document-qc:demo .，或切回本机 Python。'
      : 'Python 运行失败。请检查项目的 .venv、pypdf 和样本文件。可在项目目录按页面命令复现。';
    return reply(503,{error});
  } finally { running--; }
}
