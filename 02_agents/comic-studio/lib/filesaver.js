// 落盘版 Checkpointer：把 MemorySaver 的每一次写入追加成一行 JSONL，启动时回放。
//
// MemorySaver 的问题只有一个：进程一退出，线程就没了。
// 而「提交异步任务 → 下班 → 第二天续查」这件事，恰恰要求 State 活得比进程久。
// 这里不自己实现 BaseCheckpointSaver（那要处理 pending writes、版本号、serde 一大堆），
// 只在 MemorySaver 外面包一层「写前先记账、启动先回放」—— 够用，而且看得懂。
//
// 注意 serde 是异步的，所以构造器里没法回放 —— 用 FileSaver.open() 这个异步工厂。
// 生产环境请换成官方的 SqliteSaver / PostgresSaver，它们还处理并发和清理。
import fs from "node:fs";
import path from "node:path";
import { MemorySaver } from "@langchain/langgraph";

export class FileSaver extends MemorySaver {
  constructor(file) {
    super();
    this.file = file;
    this.replaying = false;
    this.replayed = 0;
  }

  /** 打开（并回放）一个落盘线程 */
  static async open(file) {
    const saver = new FileSaver(file);
    if (fs.existsSync(file)) await saver.#replay();
    return saver;
  }

  async #append(kind, payload) {
    if (this.replaying) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    // serde 负责把 Send / Command 这些非普通对象也变回原样，JSON.stringify 做不到
    const [type, bytes] = await this.serde.dumpsTyped(payload);
    fs.appendFileSync(this.file, `${JSON.stringify({ kind, type, data: Buffer.from(bytes).toString("base64") })}\n`);
  }

  async #replay() {
    this.replaying = true;
    try {
      for (const line of fs.readFileSync(this.file, "utf8").split("\n")) {
        if (!line.trim()) continue;
        const entry = JSON.parse(line);
        const p = await this.serde.loadsTyped(entry.type, Buffer.from(entry.data, "base64"));
        if (entry.kind === "put") await super.put(p.config, p.checkpoint, p.metadata, p.newVersions);
        else await super.putWrites(p.config, p.writes, p.taskId);
        this.replayed += 1;
      }
    } finally {
      this.replaying = false;
    }
  }

  async put(config, checkpoint, metadata, newVersions) {
    const result = await super.put(config, checkpoint, metadata, newVersions);
    await this.#append("put", { config: result, checkpoint, metadata, newVersions });
    return result;
  }

  async putWrites(config, writes, taskId) {
    const result = await super.putWrites(config, writes, taskId);
    await this.#append("writes", { config, writes, taskId });
    return result;
  }
}
