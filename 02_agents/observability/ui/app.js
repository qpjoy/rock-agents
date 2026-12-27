const $ = id => document.getElementById(id);
const form=$("params");
const names={"weather-agent":"整个请求","locate-city":"定位城市","weather-api":"查询天气",
  "select-day":"选择日期","umbrella-advice":"生成建议","check-evidence":"核对结果"};
const tips={
  normal:["正常","使用固定预报。先检查查询的日期和结果中的日期是否一致。"],
  slow:["慢接口","天气接口额外等待 1.2 秒。看看最慢的子步骤是哪一个。"],
  timeout:["超时","等待超过 350 毫秒就停止查询。没有预报时，还应该生成建议吗？"],
  "wrong-day":["日期错位","天气接口把两天的返回顺序颠倒。先用原版查询，再试修复版。"],
  online:["联网预报","查询 Open-Meteo 的逐日最高降雨概率。外部服务不可用时会明确提示。"]
};
const states={checking:"等待平台回查",verified:"已从 Langfuse 查回",failed:"回查失败",offline:"仅离线记录"};
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
let generation=0;
let capability={enabled:false,reason:"正在读取模型配置…"};
const values=()=>Object.fromEntries(new FormData(form));
function modelNote(){
  const live=$("live").checked;
  $("model-note").classList.toggle("billable",live && form.elements.id.value!=="timeout");
  $("model-note").textContent=!capability.enabled ? capability.reason :
    form.elements.id.value==="timeout" ? "超时会提前结束查询，不调用模型。" :
    live ? capability.model+" · 每次生成会请求模型服务，可能计费。" :
    "按固定规则生成，不消耗模型额度。";
}
async function loadModel(){
  try{
    const response=await fetch("./model",{cache:"no-store",signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw new Error();
    capability=await response.json();
  }catch{
    capability={enabled:false,reason:"无法读取模型配置，可先使用模拟模型或刷新页面。"};
  }
  $("live").disabled=!capability.enabled || $("submit").disabled;
  modelNote();
}
function update(){
  const {id,city,day}=values();
  $("tip").textContent=tips[id][1];
  $("version").hidden=id!=="wrong-day";
  $("submit").textContent="问问助手 · "+city+day+"要带伞吗？";
  $("fix").hidden=true;
  modelNote();
}
form.onchange=update;
form.elements.mode.value="mock";
update();
loadModel();

function status(state) {
  $("status").textContent=states[state];
  $("status").className=state==="failed"?"bad":"";
  if(state==="failed") $("summary").textContent="未确认平台记录，请检查 Worker 和项目密钥。";
}
async function verify(id,n){
  for(let i=0;i<55 && n===generation;i++) {
    await new Promise(resolve=>setTimeout(resolve,1200));
    try {
      const res=await fetch("./check/"+id);
      const {state}=await res.json();
      if(n!==generation) return;
      if(state!=="checking") {status(state || "failed");return;}
    } catch { /* 网络抖动时继续查询同一条记录 */ }
  }
  if(n===generation) status("failed");
}
function render({turn:t,rows,sessionId,state}){
  const root=rows.find(s=>s.id===t.rootId);
  const missing=t.answer.status==="unknown", modelError=t.answer.status==="model_error";
  const mismatch=t.answer.status==="ok" && !t.score;
  const wrongDay=mismatch && t.answer.day!==t.day;
  const gen=rows.find(s=>s.type==="GENERATION");
  const mode=t.live?"真实模型":"模拟模型";
  const elapsed=Math.round(root.ms)+" ms";
  const sample=t.id==="online"?"联网预报":"教学数据";
  $("reply").textContent=t.answer.text;
  $("answer").dataset.state=(missing||mismatch||modelError)?"bad":"ok";
  $("reason").textContent=sample+" · "+(missing ? "天气接口失败，未生成带伞建议。" :
    modelError ? "真实模型调用失败。展开「生成建议」查看错误，或切换到模拟模型。" :
    wrongDay ? "问的是"+t.day+"，用的却是"+t.answer.day+"的数据。展开「选择日期」核对。" :
    mismatch ? "带伞建议与预报规则不符。请核对「生成建议」的输入与输出。" :
    "所用预报与请求的日期一致，建议符合规则。");
  $("fix").hidden=!wrongDay || t.id!=="wrong-day" || t.version!=="v1";
  $("fix").textContent=t.live?"用修复版重跑 · 再次调用真实模型 →":"用修复版重跑同一道题 →";
  $("summary").textContent=rows.length+" 个步骤 · 总耗时 "+elapsed+" · 业务评分 "+t.score+" / 1";
  $("usage").hidden=false;
  $("usage").textContent=!gen ? mode+" · 未执行生成" : !t.live ? mode+" · "+gen.tokens+" Token（教学值）" :
    mode+" · "+gen.model+" · "+(gen.tokens==null?"未返回用量":gen.tokens+" Token");
  $("steps").replaceChildren();
  for(const row of [root,...rows.filter(r=>r.id!==root.id)]) {
    const detail=document.createElement("details");
    const summary=document.createElement("summary");
    const label=node("span",names[row.name]);
    label.append(node("small",row.name));
    const bar=document.createElement("i");
    bar.style.setProperty("--len",Math.max(2,Math.min(100,100*row.ms/Math.max(root.ms,0.01)))+"%");
    summary.append(label,bar,node("em",row.ms.toFixed(row.ms>=100?0:1)+" ms"));
    const bad=row.level==="ERROR" || (mismatch && row.name===(wrongDay?"select-day":"umbrella-advice"));
    if(bad) {detail.className="bad";label.prepend("! ");}
    const body=node("pre",row.type+" · "+row.level+"\n输入\n"+JSON.stringify(row.input,null,2)+"\n输出\n"+JSON.stringify(row.output,null,2));
    detail.append(summary,body);
    $("steps").append(detail);
  }
  status(state);
  const online=state!=="offline";
  const trace="/project/weather-lab/traces/"+t.traceId;
  $("receipt").hidden=false;
  $("traceId").textContent="Trace ID  "+t.traceId;
  $("link").href=trace;
  $("session").href="/project/weather-lab/sessions/"+sessionId;
  $("link").hidden=$("session").hidden=$("console").hidden=!online;
  $("recent").hidden=false;
  const entry=document.createElement(online?"a":"div");
  if(online) {entry.href=trace;entry.target="_blank";entry.rel="noopener";}
  entry.append(node("span",t.city+" · "+t.day+" / "+tips[t.id][0]+" · "+t.version+" · "+mode),
    node("span",t.answer.advice??(modelError?"模型失败":"无预报")),node("span",elapsed+" · "+t.score+" 分"+(online?" ↗":"")));
  $("history").prepend(entry);
  if($("history").children.length>8) $("history").lastElementChild.remove();
  if(online) verify(t.traceId,generation);
}
$("fix").onclick=()=>{form.elements.version.value="v2";form.requestSubmit();};
form.onsubmit=async event=>{
  event.preventDefault();
  if($("submit").disabled)return;
  const job=values();
  if(job.id!=="wrong-day") job.version="v2";
  generation++;
  for(const el of form.elements)el.disabled=true;
  $("submit").textContent="正在查询…";
  $("answer").dataset.state="";
  $("reply").textContent=job.city+job.day+"要带伞吗？";
  $("reason").textContent=job.mode==="live" && job.id!=="timeout"?"正在获取预报并等待模型回复…":"等待天气接口返回…";
  $("status").textContent="执行中";
  $("summary").textContent="正在记录调用步骤";
  $("steps").replaceChildren();
  $("receipt").hidden=$("fix").hidden=$("usage").hidden=true;
  try {
    const response=await fetch("./run",{method:"POST",headers:{"content-type":"application/json","x-rock-lab":"1"},
      body:JSON.stringify(job),signal:AbortSignal.timeout(55000)});
    const result=await response.json();
    if(!response.ok) throw new Error(result.error);
    render(result);
  }catch(e) {
    $("status").textContent="未完成";
    $("summary").textContent="请重试，或检查服务器日志。";
    $("reply").textContent="查询失败";
    $("reason").textContent=e.message;
  }finally{
    for(const el of form.elements)el.disabled=false;
    $("live").disabled=!capability.enabled;
    $("submit").textContent="问问助手 · "+job.city+job.day+"要带伞吗？";
  }
};

