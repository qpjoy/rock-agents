// 保持原来的 npm 课程入口，部署脚本本身不要求宿主机安装 Node。
import { spawnSync } from "node:child_process";
import { root } from "./lib/config.js";
const child = spawnSync("bash", ["deploy.sh", ...process.argv.slice(2)], {stdio:"inherit",cwd:root});
process.exitCode = child.status ?? 1;
