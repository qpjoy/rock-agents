// 纯 JS 的 PNG 编码器 + 一块很小的画板。
//
// 为什么不直接写个假文件：第 09 课要讲 magic bytes、像素上限、解码校验、原子写入。
// 这些只有在「产物是真的 PNG」时才检验得出来。整个文件只依赖 node:zlib。
import { deflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([head, body, tail]);
}

/** 5×7 点阵字体：只有大写字母、数字和几个符号。画面上的中文走外挂字幕（见 lib/video.js）。 */
const FONT = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31],
  3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14],
  6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14],
  9: [14, 17, 17, 15, 1, 2, 12],
  " ": [0, 0, 0, 0, 0, 0, 0], "#": [10, 10, 31, 10, 31, 10, 10], "-": [0, 0, 0, 31, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 12, 12], ":": [0, 12, 12, 0, 12, 12, 0], "/": [1, 1, 2, 4, 8, 16, 16],
};

/** 确定性随机：同一个 seed 永远画出同一张图 —— 这是第 05 课「指纹停滞」能成立的前提 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRGB(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

export class Canvas {
  constructor(width, height, fill = [0, 0, 0]) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 3);
    this.rect(0, 0, width, height, fill);
  }

  px(x, y, rgb, alpha = 1) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (y * this.width + x) * 3;
    if (alpha >= 1) {
      this.data[i] = rgb[0]; this.data[i + 1] = rgb[1]; this.data[i + 2] = rgb[2];
      return;
    }
    for (let k = 0; k < 3; k++) this.data[i + k] = Math.round(this.data[i + k] * (1 - alpha) + rgb[k] * alpha);
  }

  rect(x, y, w, h, rgb, alpha = 1) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, rgb, alpha);
  }

  /** 竖直渐变，用来当天空/背景 */
  vgrad(x, y, w, h, top, bottom) {
    for (let j = 0; j < h; j++) {
      const c = mix(top, bottom, h <= 1 ? 0 : j / (h - 1));
      for (let i = x; i < x + w; i++) this.px(i, y + j, c);
    }
  }

  ellipse(cx, cy, rx, ry, rgb, alpha = 1) {
    for (let j = Math.floor(cy - ry); j <= cy + ry; j++) {
      for (let i = Math.floor(cx - rx); i <= cx + rx; i++) {
        const dx = (i - cx) / rx, dy = (j - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.px(i, j, rgb, alpha);
      }
    }
  }

  /** 对话气泡：圆角矩形 + 一个小尾巴 */
  bubble(x, y, w, h, rgb) {
    const r = Math.min(18, h / 2);
    this.rect(x + r, y, w - 2 * r, h, rgb);
    this.rect(x, y + r, w, h - 2 * r, rgb);
    for (const [cx, cy] of [[x + r, y + r], [x + w - r, y + r], [x + r, y + h - r], [x + w - r, y + h - r]]) {
      this.ellipse(cx, cy, r, r, rgb);
    }
    for (let j = 0; j < r; j++) this.rect(x + w * 0.2, y + h + j, Math.max(1, r - j * 1.6), 1, rgb);
  }

  /** 画边框（漫画格的黑框） */
  frame(width, rgb) {
    this.rect(0, 0, this.width, width, rgb);
    this.rect(0, this.height - width, this.width, width, rgb);
    this.rect(0, 0, width, this.height, rgb);
    this.rect(this.width - width, 0, width, this.height, rgb);
  }

  /** 只画 ASCII：画面上的标签（S01 TAKE 2），方便肉眼核对资产版本 */
  text(x, y, str, rgb, scale = 2) {
    let cx = x;
    for (const ch of String(str).toUpperCase()) {
      const glyph = FONT[ch] ?? FONT[" "];
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row] & (1 << (4 - col))) this.rect(cx + col * scale, y + row * scale, scale, scale, rgb);
        }
      }
      cx += 6 * scale;
    }
    return cx - x;
  }

  /** 颗粒噪点：让纯色区域有一点质感，也让「空白检测」有东西可测 */
  grain(rand, strength = 6) {
    for (let i = 0; i < this.data.length; i += 3) {
      const d = Math.round((rand() - 0.5) * strength * 2);
      for (let k = 0; k < 3; k++) this.data[i + k] = Math.max(0, Math.min(255, this.data[i + k] + d));
    }
  }

  /** 像素方差：第 05 课的硬规则之一（纯色图 = 出图失败） */
  variance() {
    let sum = 0, sum2 = 0;
    const n = this.data.length;
    for (let i = 0; i < n; i++) { sum += this.data[i]; sum2 += this.data[i] * this.data[i]; }
    return sum2 / n - (sum / n) ** 2;
  }
}

/** Canvas → 真实的 PNG 字节（8 位真彩，无交错） */
export function encodePNG(canvas) {
  const { width, height, data } = canvas;
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // 每行的滤波器类型，0 = 不滤波
    data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 2;  // color type 2 = truecolor RGB
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
