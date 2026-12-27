// 资产库：所有落盘的东西都从这里过一遍。
//
// 三条规矩，后面每一课都在依赖它们：
//   1. 只增不改 —— 返工产出 take+1，旧 take 原样留着，随时能做历史对照。
//   2. 写入是原子的 —— 先写临时文件、fsync、再 rename。半个文件比没有文件更难查。
//   3. 进库先体检 —— magic bytes、像素上限、能不能解码。模型和外部进程都可能给你垃圾。
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Asset } from "./contracts.js";

/** 单张图的像素上限：解码炸弹（一张声称 60000×60000 的 PNG）在这里被挡住 */
export const MAX_PIXELS = 16_000_000;
/** 单个文件的字节上限 */
export const MAX_BYTES = 64 * 1024 * 1024;

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const MAGIC = [
  { format: "png", test: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { format: "mp4", test: (b) => b.length > 12 && b.subarray(4, 8).toString("ascii") === "ftyp" },
  { format: "srt", test: (b) => /^﻿?1\r?\n\d{2}:/.test(b.subarray(0, 24).toString("utf8")) },
];

/** 看字节，不看扩展名。扩展名是调用方说的，字节是文件自己说的。 */
export function sniff(buf) {
  return MAGIC.find((m) => m.test(buf))?.format ?? "unknown";
}

/**
 * 真的去解析 PNG 的 IHDR，并校验它的 CRC、确认有 IEND。
 * 只看前 8 个 magic byte 是不够的：那只能证明「开头像 PNG」。
 */
export function inspectPNG(buf) {
  if (sniff(buf) !== "png") throw new Error("不是 PNG：magic bytes 对不上");
  if (buf.length < 45) throw new Error("PNG 太短，不可能是完整文件");
  const length = buf.readUInt32BE(8);
  const type = buf.subarray(12, 16).toString("ascii");
  if (type !== "IHDR" || length !== 13) throw new Error("第一个块不是合法的 IHDR");
  const crcGiven = buf.readUInt32BE(29);
  const crcCalc = crc32(buf.subarray(12, 29));
  if (crcGiven !== crcCalc) throw new Error("IHDR 的 CRC 校验失败，文件已损坏");
  // IEND 块固定 12 字节：长度(4) + "IEND"(4) + CRC(4)
  if (buf.subarray(buf.length - 8, buf.length - 4).toString("ascii") !== "IEND") {
    throw new Error("缺少 IEND，文件被截断了");
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25],
  };
}

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
/** PNG 块用的 CRC-32。导出是为了让课程能手工伪造一个「CRC 正确但内容有害」的文件。 */
export function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/** 体检：返回失败原因列表，空数组表示通过。永远不抛异常。 */
export function screen(buf, { expect, maxPixels = MAX_PIXELS } = {}) {
  const failures = [];
  if (!Buffer.isBuffer(buf) || buf.length === 0) return ["文件是空的"];
  if (buf.length > MAX_BYTES) failures.push(`文件 ${buf.length} 字节，超过上限 ${MAX_BYTES}`);
  const got = sniff(buf);
  if (expect && got !== expect) failures.push(`magic bytes 说这是 ${got}，但声明的是 ${expect}`);
  if (got === "png") {
    try {
      const info = inspectPNG(buf);
      if (info.width * info.height > maxPixels) {
        failures.push(`${info.width}×${info.height} = ${info.width * info.height} 像素，超过上限 ${maxPixels}`);
      }
    } catch (error) {
      failures.push(`解码校验失败：${error.message}`);
    }
  }
  return failures;
}

/**
 * 原子写入。直接 writeFileSync 的问题是：进程在写一半时被杀掉，
 * 磁盘上会留下一个长度不对、却看起来存在的文件，下一次运行会把它当成好资产。
 */
export function atomicWrite(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now().toString(36)}`;
  const fd = fs.openSync(tmp, "wx");
  try {
    fs.writeSync(fd, buf);
    fs.fsyncSync(fd); // 让字节真的落到盘上，再去改目录项
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file); // 同一文件系统上的 rename 是原子的
  return file;
}

const EXT = { frame: "png", clip: "mp4", film: "mp4", subtitle: "srt" };

export class AssetStore {
  constructor(root) {
    this.root = root;
    this.records = [];
    fs.mkdirSync(root, { recursive: true });
  }

  /** 下一个 take 号（资产只增不改，所以永远是「现有最大 + 1」） */
  nextTake(kind, shotId) {
    return this.historyOf(kind, shotId).length + 1;
  }

  /**
   * 入库。失败时返回 {ok:false, failures}，不抛、不落盘 —— 坏资产连进库的机会都没有。
   */
  put({ kind, shotId, bytes, seed, expect }) {
    const failures = screen(bytes, { expect: expect ?? EXT[kind] });
    if (failures.length) return { ok: false, failures };

    const take = this.nextTake(kind, shotId);
    const file = path.join(this.root, kind, `${shotId}-take${String(take).padStart(2, "0")}.${EXT[kind]}`);
    if (fs.existsSync(file)) return { ok: false, failures: [`${file} 已存在：资产只增不改，不允许覆盖`] };

    atomicWrite(file, bytes);
    const record = {
      kind, shotId, take, path: file,
      sha256: sha256(bytes),
      bytes: bytes.length,
      format: EXT[kind],
      createdAt: new Date().toISOString(),
      ...(seed === undefined ? {} : { seed }),
      ...(EXT[kind] === "png" ? pick(inspectPNG(bytes), ["width", "height"]) : {}),
    };
    const asset = Asset.parse(record);
    this.records.push(asset);
    return { ok: true, asset };
  }

  historyOf(kind, shotId) {
    return this.records.filter((r) => r.kind === kind && r.shotId === shotId);
  }

  latest(kind, shotId) {
    return this.historyOf(kind, shotId).at(-1) ?? null;
  }

  all(kind) {
    return kind ? this.records.filter((r) => r.kind === kind) : [...this.records];
  }
}

const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));

/**
 * 审核令牌的指纹：把一组资产的 sha256 按 key 排序后再求一次 sha256。
 * 人批准的是这一组确切的字节；任何一个 take 变了，指纹就变了。
 */
export function digestOf(items) {
  const sorted = [...items].sort((a, b) => a.key.localeCompare(b.key));
  const payload = sorted.map((i) => `${i.key}:${i.sha256}`).join("\n");
  return { digest: sha256(Buffer.from(payload, "utf8")), items: sorted };
}
