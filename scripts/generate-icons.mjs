/**
 * Pure Node.js zero-dependency PNG icon generator for DevSide.
 * Generates crisp anti-aliased icons at exact pixel dimensions (16, 32, 48, 128)
 * inside public/icons/ and a 300x300 store icon inside store-assets/.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();

// Precompute CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Raw scanlines with filter byte 0 per row
  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + stride)] = 0;
    rgba.copy(raw, y * (1 + stride) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Signed distance to rounded box centered at (cx, cy) with half-extents (hx, hy) and radius r
function sdRoundedBox(x, y, cx, cy, hx, hy, r) {
  const dx = Math.abs(x - cx) - (hx - r);
  const dy = Math.abs(y - cy) - (hy - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

// Distance from point (px, py) to segment (ax, ay)-(bx, by)
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy || 1e-6;
  const t = clamp((wx * vx + wy * vy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function blendPixel(buf, idx, r, g, b, a) {
  const srcA = clamp(a, 0, 1);
  if (srcA <= 0) return;
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

/**
 * Renders the DevSide logo:
 * Dark slate rounded square with a cyan-to-indigo gradient border,
 * a bright cyan right-hand sidebar strip (representing the Side Panel),
 * and crisp white code brackets "< >" on the left pane.
 */
function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.15 / size; // normalized anti-aliasing width

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      // Normalized coords in [0, 1]
      const x = (px + 0.5) / size;
      const y = (py + 0.5) / size;
      const idx = (py * size + px) * 4;

      // Outer rounded square mask
      const dOuter = sdRoundedBox(x, y, 0.5, 0.5, 0.46, 0.46, 0.22);
      const outerAlpha = 1 - smoothstep(-aa, aa, dOuter);
      if (outerAlpha <= 0) continue;

      // Deep indigo-slate gradient background
      const gradT = clamp(0.65 * x + 0.35 * y, 0, 1);
      const bgR = 15 + gradT * 18;
      const bgG = 23 + gradT * 20;
      const bgB = 42 + gradT * 46;
      blendPixel(rgba, idx, bgR, bgG, bgB, outerAlpha);

      // Subtle glowing border
      const borderMask = smoothstep(-0.045 - aa, -0.045 + aa, dOuter) * outerAlpha;
      if (borderMask > 0) {
        const bR = 56 + gradT * 44;
        const bG = 189 - gradT * 87;
        const bB = 248 - gradT * 7;
        blendPixel(rgba, idx, bR, bG, bB, borderMask * 0.55);
      }

      // Right-hand "Side Panel" accent pill
      const dPanel = sdRoundedBox(x, y, 0.725, 0.5, 0.125, 0.31, 0.065);
      const panelAlpha = (1 - smoothstep(-aa, aa, dPanel)) * outerAlpha;
      if (panelAlpha > 0) {
        const pT = clamp((y - 0.19) / 0.62, 0, 1);
        const pR = 6 + pT * 93; // cyan-500 -> indigo-500
        const pG = 182 - pT * 80;
        const pB = 212 + pT * 29;
        blendPixel(rgba, idx, pR, pG, pB, panelAlpha);
      }

      // Three crisp mini-tool dots inside the side panel (visible on >= 32px)
      if (size >= 32) {
        for (const cy of [0.33, 0.5, 0.67]) {
          const dDot = Math.hypot(x - 0.725, y - cy) - 0.042;
          const dotAlpha = (1 - smoothstep(-aa, aa, dDot)) * panelAlpha;
          blendPixel(rgba, idx, 248, 250, 252, dotAlpha * 0.92);
        }
      }

      // Code chevron ">" + slash accent on left side
      const stroke = size <= 16 ? 0.068 : 0.052;
      const d1 = distToSegment(x, y, 0.24, 0.34, 0.44, 0.5);
      const d2 = distToSegment(x, y, 0.44, 0.5, 0.24, 0.66);
      const dChev = Math.min(d1, d2) - stroke;
      const chevAlpha = (1 - smoothstep(-aa, aa, dChev)) * outerAlpha;
      if (chevAlpha > 0) {
        blendPixel(rgba, idx, 248, 250, 252, chevAlpha);
      }

      // Underscore prompt bar below/beside chevron on >= 24px
      if (size >= 24) {
        const dBar = distToSegment(x, y, 0.43, 0.66, 0.53, 0.66) - stroke * 0.85;
        const barAlpha = (1 - smoothstep(-aa, aa, dBar)) * outerAlpha;
        if (barAlpha > 0) {
          blendPixel(rgba, idx, 56, 189, 248, barAlpha);
        }
      }
    }
  }

  return encodePng(size, size, rgba);
}

const iconDir = path.join(ROOT, 'public', 'icons');
const storeDir = path.join(ROOT, 'store-assets');
fs.mkdirSync(iconDir, { recursive: true });
fs.mkdirSync(storeDir, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  const outPath = path.join(iconDir, `icon${size}.png`);
  fs.writeFileSync(outPath, renderIcon(size));
  console.log(`Generated ${path.relative(ROOT, outPath)} (${size}x${size})`);
}

const storeIconPath = path.join(storeDir, 'icon300.png');
fs.writeFileSync(storeIconPath, renderIcon(300));
console.log(`Generated ${path.relative(ROOT, storeIconPath)} (300x300)`);
