// 保持原来的 npm 课程入口，部署脚本本身不要求宿主机安装 Node。
import { spawnSync } from "node:child_process";
const args = process.argv.slice(2);
// 独立包兼容从完整仓库复制来的部署命令，不依赖仓库的 scripts/run.js。
if (args[0] === "--lesson") {
  if (args[1] !== "observe" || !["02", "2"].includes(args[2])) {
    console.error("独立包的 lesson 只支持 observe 02 部署命令。运行 bash deploy.sh help 查看全部操作。");
    process.exit(1);
  }
  args.splice(0, 3);
}
const child = spawnSync("bash", ["deploy.sh", ...args], {stdio:"inherit",cwd:new URL(".", import.meta.url)});
if (child.error) console.error(child.error.message);
process.exitCode = child.status ?? 1;
