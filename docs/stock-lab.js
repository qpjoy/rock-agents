// 整个实验在浏览器里重放构建时的记录，不依赖服务端或外部脚本。
(() => {
  const { traces, sources } = JSON.parse(document.getElementById("payload").textContent);
  const $ = id => document.getElementById(id);
  const escape = s => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const fmt = n => String(n).padStart(2,"0");
  const paths = {
    person: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 5 0 0 1 6-5h4a6 5 0 0 1 6 5v2",
    terminal:"M3 4h18v16H3z M7 9l3 3-3 3m6 0h4",
    model:"M10 4Q10 12 2 12Q10 12 10 21Q10 12 18 12Q10 12 10 4ZM19 2v6m-3-3h6M19 16v5m-2.5-2.5h5",
    db:"M4 6a8 3 0 1 1 16 0 8 3 0 1 1-16 0M4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0",
    moon:"M20 15a9 9 0 0 1-11-11A9 9 0 1 0 20 15Z",
    sun:"M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
    bubble:"M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 2-2zM7 9h10M7 13h6",
    code:"M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18", braces:"M9 3Q5 3 6 8T2 12Q6 12 6 16T9 21M15 3Q19 3 18 8T22 12Q18 12 18 16T15 21",
    expand:"M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
    reset:"M3 3v6h6M3 9a9 9 0 1 1 1 8",play:"M6 3l14 9-14 9z",pause:"M8 4v16m8-16v16",
    prev:"M14 5l-7 7 7 7", next:"M10 5l7 7-7 7",close:"M5 5l14 14M19 5L5 19",
    info:"M12 21a9 9 0 1 1 0-18 9 9 0 1 1 0 18M12 11v5m0-9v.5",
    copy:"M9 9h11v12H9zM15 5V3H4v12h2",ok:"M4 12l5 5L20 6",
  };
  const icon = (key, size=17) => '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
  document.querySelectorAll("[data-icon]").forEach(el => el.innerHTML = icon(el.dataset.icon));
  const actors = [["用户","person","blue"],["Node.js","terminal","teal"],["DeepSeek","model","purple"],["库存表","db","ochre"]];
  $("actors").innerHTML = actors.map(([label,kind,color]) =>
    '<div class="actor"><span style="color:var(--'+color+')">'+icon(kind,23)+'</span><b>'+label+'</b></div>').join("");

  // range 指向打包时读取的课程源码。报文对象取自 captureStock，避免手写两套库存值。
  function steps(t) {
    const [first,second] = t.requests;
    const [decision,draft] = t.replies;
    const call = decision.tool_calls?.[0];
    const item = second && JSON.parse(call.function.arguments).item;
    const receipt = second?.messages.at(-1);
    const row = receipt && JSON.parse(receipt.content);
    const list = [];
    function add(from,to,tag,title,text,file,start,end,caption,body) {
      list.push({from,to,tag,title,text,file,start,end,caption,body});
    }
    add(0,1,"提出问题","入口把问题交给助手",
      "命令行读取问题，调用 <code>checkStock()</code>。它给执行循环传入问题、指令和唯一可用的工具 <code>stock</code>。此时还没有库存数据。",
      "main.js",9,13,"用户消息",first.messages[1]);
    add(1,2,"发送工具说明","模型先读指令和工具说明",
      "程序从工具对象中取出名字、用途、参数规则，连同两条消息一起发送。<code>run</code> 函数和库存表都留在本机。切到「消息 JSON」看本次完整请求体。",
      "agent.js",12,19,"第 1 轮 · 请求正文",first);
    if (t.id === "unclear") {
      add(2,1,"请求澄清","没有商品名，先追问",
        "问题没有指明显示器、键盘或耳机。离线模拟器直接给出澄清问题，没有 <code>tool_calls</code>，循环随即结束。真实模型的措辞可能不同。",
        "simulate.js",21,25,"模拟回复 · assistant",decision);
      add(1,0,"询问商品","没查到和库存为零有区别",
        "程序从原问题找不到唯一商品，因此返回追问。全程没有访问库存表。试试切换到「耳机」，比较两条路径。",
        "main.js",14,17,"终端输出",{answer:t.answer});
      return list;
    }
    if (t.id === "forbidden") {
      add(2,1,"请求 quote","故意制造一个不合法的请求",
        "这里把模拟回复替换成 <code>quote</code>。报价工具属于下一课。即便模型输出了这个名字，本课也没有授权它使用。",
        "agent.js",22,26,"故障注入 · assistant",decision);
      add(1,0,"拒绝执行","程序在调用之前拦截",
        "<code>Object.hasOwn(tools, key)</code> 只认可本轮注册的工具。检查失败立即停止，不会执行报价，也不会读取库存。",
        "agent.js",32,37,"程序抛出的错误",{error:t.error});
      return list;
    }
    add(2,1,"请求 stock","模型写出函数名和参数",
      "指令要求先查库存，工具说明也匹配问题。模拟回复选择 <code>stock</code>，把商品名写入 <code>arguments</code> 字符串。这里还没有执行查询。",
      "agent.js",22,29,"第 1 轮 · 模拟回复",decision);
    add(1,3,"检查参数，查库存","真正执行函数的是 Node.js",
      "程序检查编号、工具白名单，解析参数并验证商品枚举。通过后 <code>spec.run(args)</code> 才读取 <code>catalog[item].stock</code>。参数不合法时会向模型返回错误。",
      "agent.js",32,42,"本地调用 · 参数已解析",{name:call.function.name,args:JSON.parse(call.function.arguments)});
    add(3,1,"返回 "+row.stock+" 件","本地工具给出库存记录",
      "<code>stock</code> 的函数只返回商品名和库存。"+(row.stock===0?"耳机有明确的零库存记录，不能当成查询失败。":"本次查到 "+item+" "+row.stock+" 件。")+"程序保留这条证据，模型尚未看到它。",
      "main.js",5,7,"本地返回值",row);
    add(1,2,"回传查询结果","同一个编号把请求和结果配对",
      "程序追加助手的调用请求，再追加 <code>role: tool</code> 的结果。<code>tool_call_id</code> 等于刚才的 <code>"+escape(call.id)+"</code>。第二轮请求包含这四条历史消息和原工具说明。",
      "agent.js",41,47,"第 2 轮 · 请求正文",second);
    add(2,1,"生成回答草稿","为什么循环停下来了？",
      "模型已看到工具结果，这次只给出文字。<code>tool_calls</code> 为空，执行循环返回草稿和证据。即使模型反复请求，程序也设置了 5 轮、6 次工具调用的上限。",
      "agent.js",22,30,"第 2 轮 · 模拟回复",draft);
    add(1,0,"核验并回答","用证据确认最后的数字",
      "程序按用户指定的商品核对工具证据。没有匹配的记录就报错。有记录时，直接用库存数字拼出最终答复。<br><strong>"+escape(t.answer)+"</strong>",
      "main.js",14,19,"终端输出",{answer:t.answer});
    return list;
  }

  const viewer = $("viewer");
  let trace, flow, index = 0, tab = "src", timer;
  let currentText;
  function syntax(line) {
    const re = /"(?:[^"\\]|\\.)*"|\/\/.*|\b(?:import|export|async|function|await|const|return|if|else|new|throw|for|of|let|try|catch)\b|\b(?:false|true|null|\d+)\b/g;
    let html = "", end = 0;
    for (const match of line.matchAll(re)) {
      const s = match[0];
      html += escape(line.slice(end, match.index));
      end = match.index+s.length;
      const cls = s.startsWith("//") ? "comment" : s[0] === '"' ? (line[end] === ":" ? "property" : "str") : /^(false|true|null|\d)/.test(s) ? "literal" : "keyword";
      html += '<span class="'+cls+'">'+escape(s)+'</span>';
    }
    return html + escape(line.slice(end));
  }
  function lines(text, start = 1, focus) {
    return text.split("\n").map((line,n) =>
      '<span class="src-line'+(focus && start+n >= focus.start && start+n <= focus.end ? " on":"")+'"><span class="no">'+(n+start)+'</span><span>'+syntax(line)+'</span></span>').join("");
  }
  function inspector() {
    const step = flow[index], src = tab === "src";
    $("src").setAttribute("aria-pressed",src);
    $("json").setAttribute("aria-pressed",!src);
    $("file").textContent = src ? step.file+"   ·   L"+step.start+"–"+step.end : step.caption;
    currentText = src ? sources[step.file].split("\n").slice(step.start-1,step.end).join("\n") : JSON.stringify(step.body,null,2);
    $("code").innerHTML = lines(currentText, src ? step.start : 1);
    $("code").scrollTop = 0;
    // 第二轮报文开头重复了历史记录，先把视图移到本轮新增部分。
    const anchor = step.body === trace.requests[1] ? '"tool_call_id"' : step.body.tool_calls ? '"id"' : null;
    if (!src && anchor) {
      const line = [...$("code").children].find(el=>el.textContent.includes(anchor));
      if (line) $("code").scrollTop = line.getBoundingClientRect().top - $("code").getBoundingClientRect().top - 70;
    }
    $("copy").innerHTML = icon("copy",16);
  }
  function paint() {
    const s = flow[index];
    $("explain").innerHTML = '<div class="step-tag"><span>STEP '+fmt(index+1)+'</span>'+actors[s.from][0]+' → '+actors[s.to][0]+'</div><h2>'+s.title+'</h2><p>'+s.text+'</p>';
    [...$("flow").querySelectorAll("button")].forEach((btn,n) => {
      btn.classList.toggle("done",n<index);
      btn.toggleAttribute("data-now",index===n);
      btn.setAttribute("aria-current",n===index?"step":"false");
    });
    $("prev").disabled = index === 0;
    $("next").innerHTML = index+1===flow.length ? "再看一遍"+icon("reset") : "下一步"+icon("next");
    $("count").textContent = fmt(index+1)+" / "+fmt(flow.length);
    $("dots").innerHTML = flow.map((_,i)=>'<i class="'+(i<=index?"past":"")+'"></i>').join("");
    inspector();
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    $("auto").innerHTML = icon("play")+"自动播放";
    $("auto").setAttribute("aria-label","自动播放");
  }
  function stepTo(n) {
    stop();
    index = Math.max(0,Math.min(flow.length-1,n));
    paint();
  }
  function revealStep() {
    // 触摸窄屏时，时序图和解释上下排列，尽量让选中行和说明同时进入视野。
    if (matchMedia("(max-width:870px)").matches && $("explain").getBoundingClientRect().bottom > innerHeight - 75) {
      $("explain").scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});
    }
  }
  function loadCase() {
    trace = traces.find(t=>t.id===$("case").value);
    $("question").textContent = trace.question;
    flow = steps(trace);
    $("flow").innerHTML = actors.map((_,n)=>'<i class="guide" style="left:'+(12.5+n*25)+'%"></i>').join("");
    flow.forEach(({from,to,tag},n) => {
      const btn = document.createElement("button");
      btn.className = "signal";
      btn.setAttribute("aria-label","第 "+(n+1)+" 步，"+actors[from][0]+" 到 "+actors[to][0]+"，"+tag);
      btn.innerHTML = '<span class="n">'+fmt(n+1)+'</span><span class="track"><span class="line '+(from>to?"reverse":"")+'" style="left:'+(12.5+25*Math.min(from,to))+'%;width:'+Math.abs(to-from)*25+'%"><i></i></span><span class="cap" style="left:'+(12.5+12.5*(from+to))+'%">'+tag+'</span></span>';
      btn.onclick = ()=>{ stepTo(n); revealStep(); };
      $("flow").append(btn);
    });
    $("totals").innerHTML = "<span>全程</span><span>模型 <b>"+trace.requests.length+"</b> 轮</span><span>本地查询 <b>"+(trace.requests.length===2?1:0)+"</b> 次</span>";
    stepTo(0);
  }
  $("case").onchange = loadCase;
  $("next").onclick = ()=>{stepTo((index+1)%flow.length);revealStep();};
  $("prev").onclick = ()=>{stepTo(index-1);revealStep();};
  $("reset").onclick = ()=>stepTo(0);
  $("auto").onclick = () => {
    if (timer) return stop();
    if (index===flow.length-1) stepTo(0);
    revealStep();
    $("auto").innerHTML = icon("pause")+"暂停";
    $("auto").setAttribute("aria-label","暂停");
    timer = setInterval(()=>{
      if (index<flow.length-1) { index++; paint(); }
      if (index===flow.length-1) stop();
    },4800);
  };
  for (const name of ["src","json"]) $(name).onclick = ()=>{stop(); tab=name; inspector();};
  document.addEventListener("keydown",e=>{
    if (viewer.open || e.target.matches("select, pre") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key==="ArrowRight" || e.key==="ArrowLeft") {
      e.preventDefault(); stepTo(index+(e.key==="ArrowRight"?1:-1));
    }
  });
  document.addEventListener("visibilitychange",()=>{if (document.hidden) stop();});
function openFile() {
    const filename = $("filepicker").value, step = flow[index];
    $("full").innerHTML = tab==="src" ? lines(sources[filename],1,filename===step.file ? step : null) : lines(currentText);
    $("full").scrollTop = 0;
    const first = $("full").querySelector(".on");
    if (first) $("full").scrollTop = Math.max(0,first.offsetTop - 135);
  }
  $("filepicker").append(...Object.keys(sources).map(file=>new Option(file,file)));
  $("filepicker").onchange = openFile;
  $("expand").onclick = ()=>{
    stop();
    $("dialog-title").textContent = tab==="src" ? "完整源码" : flow[index].caption;
    $("filepicker").hidden = tab!=="src";
    $("filepicker").value=flow[index].file;
    viewer.showModal();
    openFile();
  };
  $("close").onclick = ()=>viewer.close();
  async function copyText(btn, text) {
    const html = btn.innerHTML;
    try {
      await navigator.clipboard.writeText(text);
      btn.innerHTML = icon("ok");
    } catch {
      const tmp = document.createElement("textarea");
      tmp.value = text;
      document.body.append(tmp);
      tmp.select();
      const copied = document.execCommand("copy");
      tmp.remove();
      btn.focus();
      btn.innerHTML = copied ? icon("ok") : "请手动复制";
    }
    btn.disabled = true;
    setTimeout(()=>{btn.innerHTML=html;btn.disabled=false;},1200);
  }
  $("copy").onclick = ()=>copyText($("copy"),currentText);
  const sample = traces[0].requests[0], fn = sample.tools[0].function;
  const fields = [
    ["system","任务指令","先告诉模型该怎么做",sample.messages[0].content,
      "本课直接点名 stock，要求信息不明时追问。这段提示会引导选择。请求体没有强制指定 tool_choice，模型仍有可能直接输出文字。"],
    ["name","工具标识","用名字找到本地函数",fn.name,
      "名字来自工具注册表的键。模型回复中带着这个名字，Node.js 据此查找 tools[key]。模型无法通过这个名字直接访问你的文件。"],
    ["description","工具用途","模型靠什么区分工具？",fn.description,
      "当有多个工具时，模型结合当前任务、上下文和用途说明判断哪一个更合适。清楚区分“查可用数量”和“按缺口算价格”，能减少误选。"],
    ["parameters","参数约束","告诉模型该填写什么",JSON.stringify(fn.parameters,null,2),
      "item 必填，只能从三个商品名里取一个。模式定义让模型看到可用商品名，没告诉它每种商品有多少。程序还会再次校验参数。"],
    ["run","本地实现","这一行没有发给模型",sources["main.js"].split("\n")[6].trim(),
      "序列化工具时，agent.js 只取 description 和 parameters，再补上 name。查询函数在本机执行。第二轮发给模型的是查询结果，包含商品名和库存数。"],
  ];
  function selectField(i) {
    const [, ,title,body,note] = fields[i];
    [...$("fields").children].forEach((btn,n)=>btn.setAttribute("aria-pressed",n===i));
    $("field-info").innerHTML = "<h3>"+title+"</h3><pre>"+escape(body)+"</pre><p>"+note+"</p>";
  }
  fields.forEach(([key,name],i)=>{
    const b=document.createElement("button");
    b.innerHTML="<code>"+key+"</code>"+name;
    b.onclick=()=>selectField(i);
    $("fields").append(b);
  });
  selectField(2);
  const tests = [
    ["需要 8 台显示器，还不知道库存。先做什么？",0,"先查 stock。需求量不能代替采购缺口。"],
    ["已经查到 3 台显示器，需求为 8 台，现在想知道采购金额。",1,"第 01 课允许请求 quote，参数 quantity 填 5。第 00 课没有开放这个工具。"],
    ["同事说“帮我看看还有几台”，没有其他上下文。",2,"缺少 item。先问清商品，避免猜中一个合法却不相关的参数。"],
  ];
  const answers=[["stock","查询可用库存"],["quote","按缺口报价"],["先追问","补齐缺失信息"]];
  let q = 0;
  function showQuiz() {
    $("qnum").textContent=fmt(q+1)+" / "+fmt(tests.length);
    $("prompt").textContent=tests[q][0];
    $("feedback").textContent="先判断已有信息是否足够，再选工具。";
    $("answers").replaceChildren();
    answers.forEach(([name,desc],i)=>{
      const btn=document.createElement("button");
      btn.innerHTML="<code>"+name+"</code>"+desc;
      btn.setAttribute("aria-pressed","false");
      btn.onclick=()=>{
        [...$("answers").children].forEach((el,k)=>{
          el.setAttribute("aria-pressed",i===k);
          el.classList.toggle("wrong",i===k && i!==tests[q][1]);
        });
        $("feedback").textContent=(i===tests[q][1]?"答对了。":"再想想。")+tests[q][2];
      };
      $("answers").append(btn);
    });
  }
  $("another").onclick=()=>{q=(q+1)%tests.length;showQuiz();};
  showQuiz();
  for(const suffix of ["--trace","--live --trace"]) {
    const command = "npm run lesson -- enterprise 00 "+suffix;
    const line=document.createElement("div");
    line.className="snippet";
    line.innerHTML="<code>"+command+"</code><button>复制</button>";
    const button=line.querySelector("button");
    button.onclick=()=>copyText(button,command);
    $("commands").append(line);
  }
  function setTheme(value) {
    document.documentElement.dataset.theme=value;
    $("theme").innerHTML=icon(value==="dark"?"sun":"moon");
  }
  let theme=document.documentElement.dataset.theme || "light";
  try{theme=localStorage.getItem("rock-learning-theme")||"light";}catch{}
  if (window.parent!==window) {
    document.addEventListener("keydown",e=>{
      if (e.key==="Escape" && !viewer.open) parent.postMessage("stock-close","*");
    });
    $("back").onclick=e=>{e.preventDefault();parent.postMessage("stock-close","*");};
  }
  setTheme(theme);
  $("theme").onclick=()=>{
    setTheme(document.documentElement.dataset.theme==="dark"?"light":"dark");
    try{localStorage.setItem("rock-learning-theme",document.documentElement.dataset.theme);}catch{}
  };
  loadCase();
})();
