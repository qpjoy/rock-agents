// 仅在临时目录构造本地 Git 源和服务器副本。Docker 和 curl 都使用测试替身。
import test from "node:test";
import assert from "node:assert/strict";
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

test("旧包接入 Git、快进拉取、验收失败重试和停用，全程保留原配置", t=>{
  const root = fileURLToPath(new URL("../",import.meta.url));
  const temp = realpathSync(mkdtempSync(join(tmpdir(),"weather-git-")));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  const app="02_agents/observability";
  const source=join(temp,"origin"),server=join(temp,"server"),old=join(temp,"old weather");
  const data=app+"/data/weather",hook=".git/hooks/post-merge";
  const env={PATH:temp+"/bin:/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",HOME:temp,GIT_CONFIG_NOSYSTEM:"1",
    GIT_CONFIG_GLOBAL:"/dev/null",LOG:temp+"/history",OLD:old,GIT_TERMINAL_PROMPT:"0"};
  const write=(file,content,mode=0o600)=>writeFileSync(file,content,{mode});
  const read=file=>readFileSync(file,"utf8").trim();
  const run=(cwd,cmd,args,ok=true)=>{
    const child=spawnSync(cmd,args,{cwd,env,encoding:"utf8",timeout:20000});
    const result=child.stdout+child.stderr;
    assert.equal(child.status===0,ok,result);
    return cmd==="git" && args[0]!=="pull" ? child.stdout : result;
  };
  const git=(cwd,...args)=>run(cwd,"git",args);
  const deploy=(arg,ok=true)=>run(server,"bash",["deploy.sh",arg,...(arg==="migrate"?[old]:[])],ok);
  for(const dir of [temp+"/bin",source+"/scripts",source+"/"+app,old+"/data/weather/tls"])mkdirSync(dir,{recursive:true});
  write(temp+"/bin/docker",`#!/usr/bin/env bash
set -eu
if [[ $1 == volume ]]; then
  [[ ! -f "$HOME/no-volume" ]] || exit 1
  echo rock-weather
elif [[ $1 == ps ]]; then echo fixture-gateway
elif [[ $1 == inspect ]]; then echo "$OLD"
elif [[ "$*" == *"up -d --build"* ]]; then
  echo up >>"$LOG"
  [[ ! -f "$HOME/fail" ]] || exit 1
fi
`,0o700);
  write(temp+"/bin/curl",'#!/bin/sh\necho \'{"status":"OK"}\'\n',0o700);
  for(const file of ["deploy.sh",".gitignore","scripts/weather-git.sh",...[".gitignore",".env.example","deploy.sh","nginx.conf","compose.yaml"].map(n=>app+"/"+n)])
    copyFileSync(join(root,file),join(source,file));
  git(source,"init","-q");
  git(source,"symbolic-ref","HEAD","refs/heads/main");
  function publish(title){
    write(source+"/"+app+"/version", title);
    git(source,"add",".");
    git(source,"-c","user.name=Fixture","-c","user.email=local@example.org","commit","-qm",title);
  }
  publish("v1");
  git(temp,"clone","-q",source,server);
  const original={".env":"API_KEY=test-only-value","compose.yaml":"name: rock-weather","deploy.sh":"# old",
    "data/weather/stack.env":"ROCK_URL=http://127.0.0.1:18080\nROCK_IP=127.0.0.1\nROCK_PORT=18080\nROCK_SK=test-project-secret",
    "data/weather/tls/server.key":"test-key","data/weather/tls/server.crt":"test-cert","data/weather/login.txt":"test-access"};
  for(const [f,body] of Object.entries(original))write(old+"/"+f,body);
  write(server+"/"+hook,"# custom");
  assert.match(deploy("migrate",false),/已有其他/);
  assert.equal(read(server+"/"+hook),"# custom");
  rmSync(server+"/"+hook);
  write(temp+"/no-volume","yes");
  assert.match(deploy("migrate",false),/未找到/);
  assert.equal(existsSync(server+"/"+data),false);
  rmSync(temp+"/no-volume");
  assert.match(deploy("migrate"),/部署验收通过/);
  assert.match(deploy("migrate",false),/拒绝覆盖/);
  assert.equal(git(server,"status","--porcelain").trim(),"");
  const pull=()=>git(server,"pull","--ff-only");
  publish("v2");
  const second=pull();
  assert.match(second,/部署验收通过/);
  assert.doesNotMatch(second,/test-only-value|test-project-secret/);
  assert.equal(read(env.LOG),"up\nup");
  pull();
  assert.equal(read(env.LOG),"up\nup");
  publish("v3");
  write(temp+"/fail","yes");
  assert.match(pull(),/天气服务部署失败/);
  assert.match(deploy("info"),/版本不同/);
  rmSync(temp+"/fail");
  assert.match(deploy("git-enable"),/部署验收通过/);
  assert.equal(read(server+"/"+data+"/deployed-revision"),git(server,"rev-parse","HEAD").trim());
  for(const [f,body] of Object.entries(original)){
    assert.equal(read(old+"/"+f),body);
    if(f===".env"||f.startsWith("data/"))assert.equal(read(server+"/"+app+"/"+f),body);
  }
  deploy("git-disable");
  publish("v4");
  assert.doesNotMatch(pull(),/部署验收通过/);
  assert.equal(read(env.LOG),"up\nup\nup\nup");
});
