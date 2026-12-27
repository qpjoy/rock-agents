import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
export const root = fileURLToPath(new URL("../",import.meta.url));
export const data = root + "data/";
export function destination(mode, env=process.env) {
  if (mode === "offline") return null;
  if (mode === "local" && env.ROCK_INSIDE === "1") {
    return {baseUrl:"http://web:3000", publicKey:env.LANGFUSE_PUBLIC_KEY, secretKey:env.LANGFUSE_SECRET_KEY};
  }
  if (mode === "local") {
    let config;
    try { config=parseEnv(readFileSync(data+"weather/stack.env","utf8")); }
    catch { throw new Error("请先运行 bash deploy.sh up 127.0.0.1，远程电脑端请用上报包"); }
    return {baseUrl:config.ROCK_URL, publicKey:config.ROCK_PK,secretKey:config.ROCK_SK};
  }
  if (mode !== "external") throw new Error("未知上报模式");
  const {LANGFUSE_BASE_URL:address,LANGFUSE_PUBLIC_KEY:publicKey,LANGFUSE_SECRET_KEY:secretKey}=env;
  if (!address || !publicKey || !secretKey) throw new Error("需要 LANGFUSE_BASE_URL、LANGFUSE_PUBLIC_KEY、LANGFUSE_SECRET_KEY");
  const url=new URL(address);
  if (address.replace(/\/$/,"")!==url.origin || (url.protocol!=="https:" &&
    !(url.protocol==="http:" && ["127.0.0.1","localhost"].includes(url.hostname)))) throw new Error("仅支持 HTTPS 根地址或回环地址，内网 HTTP 请使用服务器生成的专用上报包");
  return {baseUrl:url.origin,publicKey,secretKey};
}
