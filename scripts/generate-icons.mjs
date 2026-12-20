import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "public/icons");
mkdirSync(outDir, { recursive: true });

// Precompute CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const r = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Rounded-rect SDF
      const px = x + 0.5;
      const py = y + 0.5;
      const dx = Math.max(Math.abs(px - size / 2) - (size / 2 - r), 0);
      const dy = Math.max(Math.abs(py - size / 2) - (size / 2 - r), 0);
      const dist = Math.hypot(dx, dy) - r;
      const alpha = Math.max(0, Math.min(1, 0.5 - dist));
      if (alpha <= 0) continue;

      const u = px / size;
      const v = py / size;

      // Deep indigo-to-blue sleek gradient background
      let cr = Math.round(37 + (99 - 37) * u);
      let cg = Math.round(99 + (102 - 99) * u + 20 * (1 - v));
      let cb = Math.round(235 + (241 - 235) * u);

      // Top hovering bar strip (bright crisp pill across upper third)
      const inBar = u >= 0.14 && u <= 0.86 && v >= 0.18 && v <= 0.36;
      // Bookmark ribbon dropping cleanly below center
      const inRibbonX = u >= 0.34 && u <= 0.66;
      const notchY = 0.84 - Math.abs(u - 0.5) * 0.68;
      const inRibbon = inRibbonX && v >= 0.44 && v <= notchY;

      if (inBar || inRibbon) {
        cr = 255;
        cg = 255;
        cb = 255;
      }

      buf[idx] = cr;
      buf[idx + 1] = cg;
      buf[idx + 2] = cb;
      buf[idx + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(size, size, buf);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(resolve(outDir, `icon-${size}.png`), renderIcon(size));
}
console.log("[hover-bar] Generated PNG icons (16, 32, 48, 128)");
