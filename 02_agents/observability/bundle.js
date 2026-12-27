import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { root, data } from "./lib/config.js";

// 仅打包已审阅的源码，不递归本地实验目录，排除环境、回执、依赖和系统元数据。
const files = [
  "deploy.sh", "Dockerfile", ".dockerignore", "nginx.conf", "send.sh", "send.js", ".gitignore", ".env.example",
  "ui/index.html", "ui/style.css", "ui/app.js",
  "SERVER.md", "package.json", "package-lock.json", "compose.yaml", "bundle.js", "stack.js", "lab.js",
  "lib/agent.js", "lib/caller.js", "lib/config.js", "lib/evaluate.js", "lib/model.js",
  "lib/report.js", "lib/server.js", "lib/telemetry.js", "lib/verify.js", "test/lab.test.js", "test/web-model.test.js"
];
mkdirSync(data, { recursive: true, mode: 0o700 });
const file = data + "langfuse-weather.tar.gz";
execFileSync("tar", ["-czf", file, ...files], { cwd: root, env: { ...process.env, COPYFILE_DISABLE: "1", LC_ALL: "C" } });
console.log("独立部署包", file);
