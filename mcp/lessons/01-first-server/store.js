// 「石头笔记」的存储层 —— 一个 JSON 文件，够教学用了。
// 真实项目里这里换成数据库，Server 的其他代码一行都不用改。
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "notes.json");

export async function readNotes() {
  try {
    return JSON.parse(await readFile(DATA, "utf8"));
  } catch {
    return [];
  }
}

export async function writeNotes(notes) {
  await mkdir(path.dirname(DATA), { recursive: true });
  await writeFile(DATA, JSON.stringify(notes, null, 2), "utf8");
}
