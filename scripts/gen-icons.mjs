// 零依赖图标生成：紫色圆角底 + 三条积木横条（主干/修饰/负向三色）
// 用法：node scripts/gen-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icon');
const SIZES = [16, 32, 48, 128];

const BG = [0x53, 0x4a, 0xb7, 255];
const BARS = [
  [0xee, 0xed, 0xfe, 255],
  [0x5d, 0xca, 0xa5, 255],
  [0xf0, 0x99, 0x7b, 255],
];

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buf) {
  let c = -1;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function insideRoundedRect(px, py, x, y, w, h, r) {
  if (px < x || px >= x + w || py < y || py >= y + h) return false;
  const cx = Math.max(x + r, Math.min(px, x + w - r));
  const cy = Math.max(y + r, Math.min(py, y + h - r));
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r || (px >= x + r && px < x + w - r) || (py >= y + r && py < y + h - r);
}

function renderIcon(size) {
  const SS = 4; // 4x 超采样抗锯齿
  const R = size * SS;
  const hi = Buffer.alloc(R * R * 4);

  const shapes = [];
  shapes.push({ x: 0, y: 0, w: R, h: R, r: R * 0.22, color: BG });
  const m = R * 0.2;
  const full = R - 2 * m;
  const barH = R * 0.135;
  const widths = [1, 0.72, 0.5];
  const centers = [0.32, 0.5, 0.68];
  for (let i = 0; i < 3; i++) {
    shapes.push({
      x: m,
      y: centers[i] * R - barH / 2,
      w: full * widths[i],
      h: barH,
      r: barH / 2,
      color: BARS[i],
    });
  }

  for (let py = 0; py < R; py++) {
    for (let px = 0; px < R; px++) {
      let color = [0, 0, 0, 0];
      for (const s of shapes) {
        if (insideRoundedRect(px + 0.5, py + 0.5, s.x, s.y, s.w, s.h, s.r)) {
          color = s.color;
        }
      }
      const o = (py * R + px) * 4;
      hi[o] = color[0];
      hi[o + 1] = color[1];
      hi[o + 2] = color[2];
      hi[o + 3] = color[3];
    }
  }

  // 盒式降采样
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const o = ((y * SS + sy) * R + (x * SS + sx)) * 4;
          acc[0] += hi[o];
          acc[1] += hi[o + 1];
          acc[2] += hi[o + 2];
          acc[3] += hi[o + 3];
        }
      }
      const o = (y * size + x) * 4;
      const n = SS * SS;
      out[o] = Math.round(acc[0] / n);
      out[o + 1] = Math.round(acc[1] / n);
      out[o + 2] = Math.round(acc[2] / n);
      out[o + 3] = Math.round(acc[3] / n);
    }
  }
  return encodePng(size, size, out);
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  writeFileSync(join(OUT_DIR, `${size}.png`), renderIcon(size));
  console.log(`icon/${size}.png written`);
}
