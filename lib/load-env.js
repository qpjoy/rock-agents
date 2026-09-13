// 所有 Node.js demo 共用根目录配置；环境变量优先。配置值写在一行。
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export const envPath = fileURLToPath(new URL("../.env", import.meta.url));
export function loadEnv(file = envPath, target = process.env) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match || target[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if (value.startsWith('"') || value.startsWith("'")) {
      const end = value.indexOf(value[0], 1);
      if (end < 0) continue;
      value = value.slice(1, end);
    } else value = value.split("#")[0].trim();
    target[match[1]] = value;
  }
}
loadEnv();
