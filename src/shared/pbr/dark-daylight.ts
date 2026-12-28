/**
 * Procedural PBR Surface Synthesizer — Dark & Daylight Curated Finishes (Hover Bar v2.0)
 *
 * Strictly CSP-safe: pure HTML5 Canvas 2D ImageData typed-array pixel synthesis.
 * Zero external assets, zero URI image strings, zero WebGL, and zero runtime code execution.
 * Deterministic seeded PRNG, O(W*H) typed-array passes with reusable zero-GC scratch buffers,
 * and mathematical WCAG 2.1 AAA contrast (>= 7.0:1 across bar text band).
 *
 * 12 Jury-Selected Converged Finishes (Lab B R8 + Lab C R10):
 * - dark-oled / dark-oled-e2 / dark-oled-e3
 * - kyoto-obsidian / kyoto-obsidian-e2 / kyoto-obsidian-e3
 * - warm-oled / warm-oled-e2 / warm-oled-e3
 * - botanical-porcelain / botanical-porcelain-e2 / botanical-porcelain-e3
 */

import type { PbrModuleRenderOpts } from "../types";

export type DarkDaylightPbrFinishId =
  | "dark-oled"
  | "dark-oled-e2"
  | "dark-oled-e3"
  | "kyoto-obsidian"
  | "kyoto-obsidian-e2"
  | "kyoto-obsidian-e3"
  | "warm-oled"
  | "warm-oled-e2"
  | "warm-oled-e3"
  | "botanical-porcelain"
  | "botanical-porcelain-e2"
  | "botanical-porcelain-e3";

export const DARK_DAYLIGHT_PBR_IDS: ReadonlySet<string> = new Set<DarkDaylightPbrFinishId>([
  "dark-oled",
  "dark-oled-e2",
  "dark-oled-e3",
  "kyoto-obsidian",
  "kyoto-obsidian-e2",
  "kyoto-obsidian-e3",
  "warm-oled",
  "warm-oled-e2",
  "warm-oled-e3",
  "botanical-porcelain",
  "botanical-porcelain-e2",
  "botanical-porcelain-e3",
]);

type RgbTuple = readonly [r: number, g: number, b: number];

interface DarkStudioRigConfig {
  readonly x0: number;
  readonly wL0: number;
  readonly wR0: number;
  readonly a0: number;
  readonly coreW?: number;
  readonly coreA?: number;
  readonly x1?: number;
  readonly wL1?: number;
  readonly wR1?: number;
  readonly a1?: number;
  readonly x2?: number;
  readonly wL2?: number;
  readonly wR2?: number;
  readonly a2?: number;
  readonly edgeBounce?: number;
  readonly ambient: number;
  readonly toePow?: number;
  readonly knee?: number;
}

interface DarkStudioRigLut {
  readonly light: Float32Array;
  readonly spec: Float32Array;
}

interface DarkOpticalBevelOpts {
  readonly darkRGB: RgbTuple;
  readonly highRGB: RgbTuple;
  readonly peakRGB?: RgbTuple;
  readonly baseBias: number;
  readonly gain: number;
  readonly gamma?: number;
  readonly compactAlphas: readonly number[];
  readonly fullAlphas: readonly number[];
  readonly creaseStrength?: number;
}

interface LightStudioRigConfig {
  readonly x0: number;
  readonly wL0: number;
  readonly wR0: number;
  readonly a0: number;
  readonly x1: number;
  readonly wL1: number;
  readonly wR1: number;
  readonly a1: number;
  readonly ambient: number;
  readonly toePow?: number;
  readonly knee?: number;
  readonly specPow?: number;
}

interface LightStudioRigLut {
  readonly diffuse: Float32Array;
  readonly spec: Float32Array;
}

type LightBevelStyle = "vellum" | "stone" | "ceramic-matte" | "ceramic-gloss";

interface KintsugiBranch {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly width: number;
  readonly amp: number;
  readonly freq: number;
  readonly phase: number;
  readonly s: number;
}

interface KintsugiPool {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

// ── Endianness & Fast Pixel Packing ─────────────────────────────────────────

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;
const OPAQUE_ALPHA_MASK = IS_LITTLE_ENDIAN ? (255 << 24) >>> 0 : 255;
const PACKED_BLACK = OPAQUE_ALPHA_MASK;

function packRgba32(r: number, g: number, b: number, a = 255): number {
  const ri = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  const gi = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  const bi = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  const ai = a & 255;
  if (IS_LITTLE_ENDIAN) {
    return ((ai << 24) | (bi << 16) | (gi << 8) | ri) >>> 0;
  }
  return ((ri << 24) | (gi << 16) | (bi << 8) | ai) >>> 0;
}

function unpackR(p: number): number {
  return IS_LITTLE_ENDIAN ? p & 255 : (p >>> 24) & 255;
}

function unpackG(p: number): number {
  return IS_LITTLE_ENDIAN ? (p >>> 8) & 255 : (p >>> 16) & 255;
}

function unpackB(p: number): number {
  return IS_LITTLE_ENDIAN ? (p >>> 16) & 255 : (p >>> 8) & 255;
}

function stampAlphaByte(out32: Uint32Array, alphaByte: number): void {
  const len = out32.length;
  if (IS_LITTLE_ENDIAN) {
    const aShift = ((alphaByte & 0xff) << 24) >>> 0;
    for (let i = 0; i < len; i++) {
      out32[i] = (((out32[i] ?? 0) & 0x00ffffff) | aShift) >>> 0;
    }
  } else {
    const aLow = alphaByte & 0xff;
    for (let i = 0; i < len; i++) {
      out32[i] = (((out32[i] ?? 0) & 0xffffff00) | aLow) >>> 0;
    }
  }
}

// ── Precomputed Math, Trig & WCAG 2.1 AAA Lookup Tables ─────────────────────

const SRGB_TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LIN[i] = c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

// Dark theme WCAG AAA ceiling against #ffffff (>= 7.15:1)
const DARK_AAA_MAX_Y = 0.0968;
const DARK_AAA_SCALE_LUT = new Float32Array(1025);
for (let i = 0; i <= 1024; i++) {
  const y = i / 1024;
  DARK_AAA_SCALE_LUT[i] = y <= DARK_AAA_MAX_Y ? 1.0 : (DARK_AAA_MAX_Y / y) ** 0.448 * 0.992;
}

// Light theme WCAG AAA floor against #0d1117 (rgb 13, 17, 23; target >= 7.20:1)
const LIGHT_TEXT_Y =
  0.2126 * (SRGB_TO_LIN[13] ?? 0) +
  0.7152 * (SRGB_TO_LIN[17] ?? 0) +
  0.0722 * (SRGB_TO_LIN[23] ?? 0);
const LIGHT_MIN_SAFE_Y = 7.2 * (LIGHT_TEXT_Y + 0.05) - 0.05;

const COS256 = new Float32Array(256);
const SIN256 = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const a = (i / 256) * Math.PI * 2;
  COS256[i] = Math.cos(a);
  SIN256[i] = Math.sin(a);
}

const EXP_NEG_LUT = new Float32Array(1025);
for (let i = 0; i <= 1024; i++) {
  EXP_NEG_LUT[i] = Math.exp(-(i / 1024) * 8.0);
}

function fastExpNeg(x: number): number {
  if (x <= 0) return 1.0;
  if (x >= 8.0) return 0.0;
  return EXP_NEG_LUT[(x * 128.0) | 0] ?? 0.0;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : Math.min(v, 1);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = x <= edge0 ? 0 : x >= edge1 ? 1 : (x - edge0) / (edge1 - edge0);
  return t * t * (3 - 2 * t);
}

function clampDarkAaaRgb(rF: number, gF: number, bF: number): number {
  let ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
  let gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
  let bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
  if (ri > 86 || gi > 86 || bi > 86) {
    const y =
      0.2126 * (SRGB_TO_LIN[ri] ?? 0) +
      0.7152 * (SRGB_TO_LIN[gi] ?? 0) +
      0.0722 * (SRGB_TO_LIN[bi] ?? 0);
    if (y > DARK_AAA_MAX_Y) {
      const idx = (y * 1024) | 0;
      const k = DARK_AAA_SCALE_LUT[Math.min(idx, 1024)] ?? 1.0;
      ri = (ri * k) | 0;
      gi = (gi * k) | 0;
      bi = (bi * k) | 0;
      if (
        0.2126 * (SRGB_TO_LIN[ri] ?? 0) +
          0.7152 * (SRGB_TO_LIN[gi] ?? 0) +
          0.0722 * (SRGB_TO_LIN[bi] ?? 0) >
        DARK_AAA_MAX_Y
      ) {
        if (ri > 0) ri--;
        if (gi > 0) gi--;
        if (bi > 0) bi--;
      }
    }
  }
  return IS_LITTLE_ENDIAN
    ? (OPAQUE_ALPHA_MASK | (bi << 16) | (gi << 8) | ri) >>> 0
    : ((ri << 24) | (gi << 16) | (bi << 8) | 255) >>> 0;
}

function liftLightSafe(
  rIn: number,
  gIn: number,
  bIn: number,
  minSafeY: number,
  alphaShift: number,
  alphaByte: number,
): number {
  let ri = rIn;
  let gi = gIn;
  let bi = bIn;
  const y =
    0.2126 * (SRGB_TO_LIN[ri] ?? 0) +
    0.7152 * (SRGB_TO_LIN[gi] ?? 0) +
    0.0722 * (SRGB_TO_LIN[bi] ?? 0);
  if (y < minSafeY) {
    const scale = (minSafeY / Math.max(y, 0.01)) ** 0.4545;
    ri = Math.min(255, Math.ceil(ri * scale));
    gi = Math.min(255, Math.ceil(gi * scale));
    bi = Math.min(255, Math.ceil(bi * scale));
    while (
      0.2126 * (SRGB_TO_LIN[ri] ?? 0) +
        0.7152 * (SRGB_TO_LIN[gi] ?? 0) +
        0.0722 * (SRGB_TO_LIN[bi] ?? 0) <
        minSafeY &&
      (ri < 255 || gi < 255 || bi < 255)
    ) {
      if (ri < 255) ri++;
      if (gi < 255) gi++;
      if (bi < 255) bi++;
    }
  }
  return IS_LITTLE_ENDIAN
    ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
    : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;
}

// ── Cached Dark Palette & Studio Softbox Rig LUTs ───────────────────────────

const DARK_PALETTE_LUT_CACHE = new Map<string, Uint32Array>();

function buildDarkAaaRampLut(
  key: string,
  sRGB: RgbTuple,
  mRGB: RgbTuple,
  hRGB: RgbTuple,
  gRGB: RgbTuple,
): Uint32Array {
  const cached = DARK_PALETTE_LUT_CACHE.get(key);
  if (cached) return cached;
  const lut = new Uint32Array(512);
  const [sR, sG, sB] = sRGB;
  const [mR, mG, mB] = mRGB;
  const [hR, hG, hB] = hRGB;
  const [gR, gG, gB] = gRGB;
  for (let i = 0; i < 512; i++) {
    const t = i / 511;
    let r: number;
    let g: number;
    let b: number;
    if (t < 0.42) {
      const k = t / 0.42;
      const e = k * 0.85 + k * k * (3 - 2 * k) * 0.15;
      r = sR + (mR - sR) * e;
      g = sG + (mG - sG) * e;
      b = sB + (mB - sB) * e;
    } else if (t < 0.84) {
      const k = (t - 0.42) / 0.42;
      const e = k * 0.82 + k * k * (3 - 2 * k) * 0.18;
      r = mR + (hR - mR) * e;
      g = mG + (hG - mG) * e;
      b = mB + (hB - mB) * e;
    } else {
      const k = (t - 0.84) / 0.16;
      r = hR + (gR - hR) * k;
      g = hG + (gG - hG) * k;
      b = hB + (gB - hB) * k;
    }
    lut[i] = clampDarkAaaRgb(r, g, b);
  }
  DARK_PALETTE_LUT_CACHE.set(key, lut);
  return lut;
}

function ggxSoftboxDark(u: number, center: number, wL: number, wR: number): number {
  const d = u - center;
  const w = d < 0 ? wL : wR;
  const z = d / w;
  const z2 = z * z;
  return 1 / (1 + z2 * (1 + 0.45 * z2));
}

function filmicCurveDark(hdr: number, toePow = 1.58, knee = 0.28): number {
  if (hdr <= 0) return 0;
  const p = hdr ** toePow;
  return Math.min(1, (p / (p + knee)) * 1.22);
}

const DARK_RIG_LUT_CACHE = new Map<string, DarkStudioRigLut>();

function buildDarkStudioRigLut(key: string, rig: DarkStudioRigConfig): DarkStudioRigLut {
  const cached = DARK_RIG_LUT_CACHE.get(key);
  if (cached) return cached;
  const N = 512;
  const light = new Float32Array(N);
  const spec = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = -0.15 + (i / (N - 1)) * 1.3;
    let hdr = rig.ambient;
    hdr += rig.a0 * ggxSoftboxDark(u, rig.x0, rig.wL0, rig.wR0);
    if (
      rig.a1 !== undefined &&
      rig.x1 !== undefined &&
      rig.wL1 !== undefined &&
      rig.wR1 !== undefined
    ) {
      hdr += rig.a1 * ggxSoftboxDark(u, rig.x1, rig.wL1, rig.wR1);
    }
    if (
      rig.a2 !== undefined &&
      rig.x2 !== undefined &&
      rig.wL2 !== undefined &&
      rig.wR2 !== undefined
    ) {
      hdr += rig.a2 * ggxSoftboxDark(u, rig.x2, rig.wL2, rig.wR2);
    }
    if (rig.coreA !== undefined && rig.coreW !== undefined) {
      hdr += rig.coreA * ggxSoftboxDark(u, rig.x0, rig.coreW, rig.coreW * 1.18);
    }
    if (rig.edgeBounce !== undefined) {
      hdr += rig.edgeBounce * ggxSoftboxDark(u, rig.x0 > 0.5 ? 0.04 : 0.96, 0.08, 0.08);
    }
    const L = filmicCurveDark(hdr, rig.toePow ?? 1.58, rig.knee ?? 0.28);
    light[i] = L;
    const pk = Math.max(0, (L - 0.22) / 0.78);
    spec[i] = Math.min(1.25, 0.08 + pk * pk * 1.16);
  }
  const pair: DarkStudioRigLut = { light, spec };
  DARK_RIG_LUT_CACHE.set(key, pair);
  return pair;
}

function ggxSoftboxLight(u: number, center: number, wL: number, wR: number): number {
  const d = u - center;
  const w = d < 0 ? wL : wR;
  const z = d / w;
  const z2 = z * z;
  return 1 / (1 + z2 * (1 + 0.42 * z2));
}

function filmicCurveLight(x: number, toePow = 1.45, knee = 0.32): number {
  const p = Math.max(0, x) ** toePow;
  return Math.min(1.0, (p / (p + knee)) * 1.18);
}

const LIGHT_RIG_LUT_CACHE = new Map<string, LightStudioRigLut>();

function getLightRigLut(id: string, rig: LightStudioRigConfig): LightStudioRigLut {
  const cached = LIGHT_RIG_LUT_CACHE.get(id);
  if (cached) return cached;
  const N = 512;
  const diffuse = new Float32Array(N);
  const spec = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = -0.15 + (i / (N - 1)) * 1.3;
    const b0 = rig.a0 * ggxSoftboxLight(u, rig.x0, rig.wL0, rig.wR0);
    const b1 = rig.a1 * ggxSoftboxLight(u, rig.x1, rig.wL1, rig.wR1);
    const raw = rig.ambient + b0 + b1;
    diffuse[i] = filmicCurveLight(raw, rig.toePow ?? 1.35, rig.knee ?? 0.35);
    const sRaw = b0 * 1.0 + b1 * 0.65;
    spec[i] = Math.min(1.0, Math.max(0, sRaw ** (rig.specPow ?? 2.2)));
  }
  const out: LightStudioRigLut = { diffuse, spec };
  LIGHT_RIG_LUT_CACHE.set(id, out);
  return out;
}

// ── Reusable Zero-GC Typed Scratch Pool ─────────────────────────────────────

type FloatScratchKey =
  "f1" | "f2" | "f3" | "f4" | "c1" | "c2" | "c3" | "c4" | "r0" | "r1" | "r2" | "r3" | "r4" | "r5";

type ByteScratchKey = "u8a" | "u8b";

const FLOAT_POOL: Record<FloatScratchKey, Float32Array> = {
  f1: new Float32Array(0),
  f2: new Float32Array(0),
  f3: new Float32Array(0),
  f4: new Float32Array(0),
  c1: new Float32Array(0),
  c2: new Float32Array(0),
  c3: new Float32Array(0),
  c4: new Float32Array(0),
  r0: new Float32Array(0),
  r1: new Float32Array(0),
  r2: new Float32Array(0),
  r3: new Float32Array(0),
  r4: new Float32Array(0),
  r5: new Float32Array(0),
};

const BYTE_POOL: Record<ByteScratchKey, Uint8Array> = {
  u8a: new Uint8Array(0),
  u8b: new Uint8Array(0),
};

function ensureFloatBuf(key: FloatScratchKey, len: number): Float32Array {
  let buf = FLOAT_POOL[key];
  if (buf.length < len) {
    buf = new Float32Array(len);
    FLOAT_POOL[key] = buf;
  }
  return buf;
}

function ensureByteBuf(key: ByteScratchKey, len: number): Uint8Array {
  let buf = BYTE_POOL[key];
  if (buf.length < len) {
    buf = new Uint8Array(len);
    BYTE_POOL[key] = buf;
  }
  return buf;
}

// ── Deterministic Fast Hashing, PRNG & Procedural Noise ─────────────────────

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function splitmix32(seed: number): number {
  const a = (seed + 0x9e3779b9) | 0;
  let t = Math.imul(a ^ (a >>> 16), 0x21f0aaad);
  t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
  return (t ^ (t >>> 15)) >>> 0;
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  const ab = a + (b - a) * u;
  const cd = c + (d - c) * u;
  return (ab + (cd - ab) * v) * 2 - 1;
}

function fbm2D(x: number, y: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + o * 1013);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

function fbm2(x: number, y: number, seed: number): number {
  return (
    valueNoise2D(x, y, seed) * 0.65 +
    valueNoise2D(x * 2.05 + 13.7, y * 2.03 + 7.9, seed ^ 0x3c6ef372) * 0.35
  );
}

// ── Shared Grid, Streaming Row & Optical Bevel Helpers ──────────────────────

function buildCoarseGridWithGradients(
  gw: number,
  gh: number,
  scaleX: number,
  scaleY: number,
  seed: number,
  octaves: number,
  warp: number,
): { readonly h: Float32Array; readonly gx: Float32Array; readonly gy: Float32Array } {
  const n = gw * gh;
  const hBuf = ensureFloatBuf("c1", n);
  const gxBuf = ensureFloatBuf("c2", n);
  const gyBuf = ensureFloatBuf("c3", n);

  for (let gy = 0; gy < gh; gy++) {
    const row = gy * gw;
    const ny = gy * scaleY;
    for (let gx = 0; gx < gw; gx++) {
      let nx = gx * scaleX;
      let py = ny;
      if (warp > 0) {
        const wx = valueNoise2D(nx * 0.68 + 3.1, py * 0.68 + 1.7, seed ^ 0x51a3);
        const wy = valueNoise2D(nx * 0.68 + 8.3, py * 0.68 + 5.9, seed ^ 0x9c21);
        nx += wx * warp;
        py += wy * warp;
      }
      hBuf[row + gx] = fbm2D(nx, py, seed, octaves);
    }
  }

  for (let gy = 0; gy < gh; gy++) {
    const row = gy * gw;
    const rowM = (gy > 0 ? gy - 1 : 0) * gw;
    const rowP = (gy < gh - 1 ? gy + 1 : gh - 1) * gw;
    for (let gx = 0; gx < gw; gx++) {
      const xm = gx > 0 ? gx - 1 : 0;
      const xp = gx < gw - 1 ? gx + 1 : gw - 1;
      gxBuf[row + gx] = ((hBuf[row + xp] ?? 0) - (hBuf[row + xm] ?? 0)) * 0.5;
      gyBuf[row + gx] = ((hBuf[rowP + gx] ?? 0) - (hBuf[rowM + gx] ?? 0)) * 0.5;
    }
  }

  return { h: hBuf, gx: gxBuf, gy: gyBuf };
}

function buildCoarseScalarGrid(
  gw: number,
  gh: number,
  scaleX: number,
  scaleY: number,
  seed: number,
  octaves = 3,
  warp = 0,
): Float32Array {
  const buf = ensureFloatBuf("c1", gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    const row = gy * gw;
    const ny = gy * scaleY;
    for (let gx = 0; gx < gw; gx++) {
      let nx = gx * scaleX;
      let py = ny;
      if (warp > 0) {
        const wx = valueNoise2D(nx * 0.68 + 3.1, py * 0.68 + 1.7, seed ^ 0x51a3);
        const wy = valueNoise2D(nx * 0.68 + 8.3, py * 0.68 + 5.9, seed ^ 0x9c21);
        nx += wx * warp;
        py += wy * warp;
      }
      buf[row + gx] = fbm2D(nx, py, seed, octaves);
    }
  }
  return buf;
}

function fillCeramicBeadRow(
  dest: Float32Array,
  gDest: Float32Array,
  rTmp: Float32Array,
  W: number,
  seed: number,
  rowY: number,
): void {
  let pr = splitmix32(seed ^ Math.imul(rowY + 17, 2654435761)) | 1;
  for (let x = 0; x < W; x++) {
    pr ^= pr << 13;
    pr ^= pr >>> 17;
    pr ^= pr << 5;
    const u1 = (pr & 65535) * 1.52587890625e-5;
    const u2 = (pr >>> 16) * 1.52587890625e-5;
    rTmp[x] = u1 * u1 * 1.35 - 0.42;
    gDest[x] = u2 > 0.956 ? (u2 - 0.956) * 22.727 * ((u2 - 0.956) * 22.727) : 0;
  }
  if (W === 1) {
    dest[0] = rTmp[0] ?? 0;
    return;
  }
  dest[0] = (rTmp[0] ?? 0) * 0.75 + (rTmp[1] ?? 0) * 0.25;
  for (let x = 1; x < W - 1; x++) {
    dest[x] = ((rTmp[x - 1] ?? 0) + (rTmp[x] ?? 0) * 2 + (rTmp[x + 1] ?? 0)) * 0.25;
  }
  dest[W - 1] = (rTmp[W - 1] ?? 0) * 0.75 + (rTmp[W - 2] ?? 0) * 0.25;
}

function applyDarkOpticalTopBevel(
  out32: Uint32Array,
  W: number,
  H: number,
  opts: DarkOpticalBevelOpts,
  rigLight: Float32Array,
): void {
  if (H < 10) return;
  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(28, W * 0.045);
  const compact = H < 56;
  const alphas = compact ? opts.compactAlphas : opts.fullAlphas;
  const creaseRow = alphas.length;
  const [dR, dG, dB] = opts.darkRGB;
  const [hR, hG, hB] = opts.highRGB;
  const [pR, pG, pB] = opts.peakRGB ?? opts.highRGB;
  const creaseStrength = opts.creaseStrength ?? 0.16;
  const gamma = opts.gamma ?? 1.02;

  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const ri = ((u + 0.15) * 393.0769) | 0;
    const L = rigLight[ri < 0 ? 0 : Math.min(ri, 511)] ?? 0;
    let cf = 1;
    if (x < cornerFadePx) {
      const t = x / cornerFadePx;
      cf = t * t * (3 - 2 * t);
    } else if (x > W - 1 - cornerFadePx) {
      const t = (W - 1 - x) / cornerFadePx;
      cf = t * t * (3 - 2 * t);
    }

    const s1 = clamp01(opts.baseBias + (gamma === 1 ? L : L ** gamma) * opts.gain);
    const sp = L > 0.55 ? (L - 0.55) / 0.45 : 0;
    const s2 = sp * sp;

    const cR = dR + (hR - dR) * s1 + (pR - hR) * s2 * 0.72;
    const cG = dG + (hG - dG) * s1 + (pG - hG) * s2 * 0.72;
    const cB = dB + (hB - dB) * s1 + (pB - hB) * s2 * 0.72;

    for (let y = 0; y < alphas.length; y++) {
      const a = (alphas[y] ?? 0) * cf;
      if (a <= 0.001) continue;
      const idx = y * W + x;
      const p = out32[idx] ?? 0;
      const invA = 1 - a;
      out32[idx] = packRgba32(
        unpackR(p) * invA + cR * a,
        unpackG(p) * invA + cG * a,
        unpackB(p) * invA + cB * a,
        255,
      );
    }

    if (creaseStrength > 0 && creaseRow < H) {
      const idx = creaseRow * W + x;
      const p = out32[idx] ?? 0;
      const m = 1 - creaseStrength * cf;
      out32[idx] = packRgba32(unpackR(p) * m, unpackG(p) * m, unpackB(p) * m, 255);
    }
  }
}

function buildScanlineLight(
  W: number,
  rigL: Float32Array,
  rigS: Float32Array,
  uOffset: number,
  uSpan: number,
): { readonly rowL: Float32Array; readonly rowS: Float32Array } {
  const rowL = ensureFloatBuf("r2", W);
  const rowS = ensureFloatBuf("r3", W);
  const invW = 1 / Math.max(1, W - 1);
  for (let x = 0; x < W; x++) {
    const u = uOffset + x * invW * uSpan;
    const rIdx = ((u + 0.15) * 393.0769) | 0;
    const ci = rIdx < 0 ? 0 : Math.min(rIdx, 511);
    rowL[x] = rigL[ci] ?? 0;
    rowS[x] = rigS[ci] ?? 0;
  }
  return { rowL, rowS };
}

function buildMicroToothHalfRes(
  buf: Float32Array,
  W: number,
  H: number,
  seed: number,
  amp: number,
  blendW = 0.25,
): { readonly hw: number; readonly hh: number } {
  const hw = (W >> 1) + 3;
  const hh = (H >> 1) + 3;
  let rng = splitmix32(seed) | 1;
  const total = hw * hh;
  for (let i = 0; i < total; i++) {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    buf[i] = ((rng << 16) >> 16) * 3.0517578125e-5 * amp;
  }
  if (blendW > 0) {
    const cSelf = 1 - blendW;
    const cNbr = blendW * 0.25;
    for (let y = 1; y < hh - 1; y++) {
      const r = y * hw;
      for (let x = 1; x < hw - 1; x++) {
        buf[r + x] =
          (buf[r + x] ?? 0) * cSelf +
          ((buf[r + x - 1] ?? 0) +
            (buf[r + x + 1] ?? 0) +
            (buf[r - hw + x] ?? 0) +
            (buf[r + hw + x] ?? 0)) *
            cNbr;
      }
    }
  }
  return { hw, hh };
}

function applyLightMaterialTopBevel(
  out32: Uint32Array,
  W: number,
  H: number,
  lightLut: Float32Array,
  specLut: Float32Array,
  style: LightBevelStyle,
  tintRGB: RgbTuple,
  alphaByte: number,
): void {
  if (H < 12) return;
  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(24, W * 0.035);
  const [tR, tG, tB] = tintRGB;

  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const rIdx = Math.max(0, Math.min(511, ((u + 0.15) * 393.0769) | 0));
    const L = lightLut[rIdx] ?? 0;
    const S = specLut[rIdx] ?? 0;

    let cornerFade = 1;
    if (x < cornerFadePx) cornerFade = x / cornerFadePx;
    else if (x > W - 1 - cornerFadePx) cornerFade = (W - 1 - x) / cornerFadePx;

    if (style === "vellum") {
      const a0 = (0.48 + 0.34 * L) * cornerFade;
      const a1 = (0.26 + 0.24 * L) * cornerFade;
      const p0 = out32[x] ?? 0;
      const p1 = out32[W + x] ?? 0;
      out32[x] = packRgba32(
        Math.min(255, (unpackR(p0) * (1 - a0) + tR * a0) | 0),
        Math.min(255, (unpackG(p0) * (1 - a0) + tG * a0) | 0),
        Math.min(255, (unpackB(p0) * (1 - a0) + tB * a0) | 0),
        alphaByte,
      );
      out32[W + x] = packRgba32(
        Math.min(255, (unpackR(p1) * (1 - a1) + tR * a1) | 0),
        Math.min(255, (unpackG(p1) * (1 - a1) + tG * a1) | 0),
        Math.min(255, (unpackB(p1) * (1 - a1) + tB * a1) | 0),
        alphaByte,
      );
    } else if (style === "stone") {
      const p0 = out32[x] ?? 0;
      const a0 = 0.16 * cornerFade;
      out32[x] = packRgba32(
        (unpackR(p0) * (1 - a0) + tR * 0.76 * a0) | 0,
        (unpackG(p0) * (1 - a0) + tG * 0.74 * a0) | 0,
        (unpackB(p0) * (1 - a0) + tB * 0.7 * a0) | 0,
        alphaByte,
      );
      const specBoost = Math.min(1, 0.45 + 0.44 * L + 0.42 * S);
      const a1 = 0.9 * specBoost * cornerFade;
      const a2 = 0.54 * specBoost * cornerFade;
      const p1 = out32[W + x] ?? 0;
      const p2 = out32[2 * W + x] ?? 0;
      out32[W + x] = packRgba32(
        Math.min(255, (unpackR(p1) * (1 - a1) + 255 * a1) | 0),
        Math.min(255, (unpackG(p1) * (1 - a1) + Math.min(255, tG + 11) * a1) | 0),
        Math.min(255, (unpackB(p1) * (1 - a1) + Math.min(255, tB + 12) * a1) | 0),
        alphaByte,
      );
      out32[2 * W + x] = packRgba32(
        Math.min(255, (unpackR(p2) * (1 - a2) + tR * a2) | 0),
        Math.min(255, (unpackG(p2) * (1 - a2) + tG * a2) | 0),
        Math.min(255, (unpackB(p2) * (1 - a2) + tB * a2) | 0),
        alphaByte,
      );
      const p3 = out32[3 * W + x] ?? 0;
      const cA = 0.08 * cornerFade;
      out32[3 * W + x] = packRgba32(
        (unpackR(p3) * (1 - cA) + tR * 0.72 * cA) | 0,
        (unpackG(p3) * (1 - cA) + tG * 0.69 * cA) | 0,
        (unpackB(p3) * (1 - cA) + tB * 0.64 * cA) | 0,
        alphaByte,
      );
    } else if (style === "ceramic-matte") {
      const a0 = 0.16 * cornerFade;
      const p0 = out32[x] ?? 0;
      out32[x] = packRgba32(
        (unpackR(p0) * (1 - a0) + tR * 0.78 * a0) | 0,
        (unpackG(p0) * (1 - a0) + tG * 0.76 * a0) | 0,
        (unpackB(p0) * (1 - a0) + tB * 0.74 * a0) | 0,
        alphaByte,
      );
      const roll = 0.54 + 0.44 * L;
      const a1 = 0.86 * roll * cornerFade;
      const a2 = 0.58 * roll * cornerFade;
      const a3 = 0.26 * roll * cornerFade;
      const p1 = out32[W + x] ?? 0;
      const p2 = out32[2 * W + x] ?? 0;
      const p3 = out32[3 * W + x] ?? 0;
      out32[W + x] = packRgba32(
        Math.min(255, (unpackR(p1) * (1 - a1) + tR * a1) | 0),
        Math.min(255, (unpackG(p1) * (1 - a1) + tG * a1) | 0),
        Math.min(255, (unpackB(p1) * (1 - a1) + tB * a1) | 0),
        alphaByte,
      );
      out32[2 * W + x] = packRgba32(
        Math.min(255, (unpackR(p2) * (1 - a2) + tR * a2) | 0),
        Math.min(255, (unpackG(p2) * (1 - a2) + tG * a2) | 0),
        Math.min(255, (unpackB(p2) * (1 - a2) + tB * a2) | 0),
        alphaByte,
      );
      out32[3 * W + x] = packRgba32(
        Math.min(255, (unpackR(p3) * (1 - a3) + tR * a3) | 0),
        Math.min(255, (unpackG(p3) * (1 - a3) + tG * a3) | 0),
        Math.min(255, (unpackB(p3) * (1 - a3) + tB * a3) | 0),
        alphaByte,
      );
    } else {
      // ceramic-gloss
      const spec = Math.min(1, 0.52 + 0.5 * S + 0.24 * L);
      const a0 = 0.66 * spec * cornerFade;
      const a1 = 0.96 * spec * cornerFade;
      const a2 = 0.5 * spec * cornerFade;
      const p0 = out32[x] ?? 0;
      const p1 = out32[W + x] ?? 0;
      const p2 = out32[2 * W + x] ?? 0;
      out32[x] = packRgba32(
        Math.min(255, (unpackR(p0) * (1 - a0) + 250 * a0) | 0),
        Math.min(255, (unpackG(p0) * (1 - a0) + 255 * a0) | 0),
        Math.min(255, (unpackB(p0) * (1 - a0) + 252 * a0) | 0),
        alphaByte,
      );
      out32[W + x] = packRgba32(
        Math.min(255, (unpackR(p1) * (1 - a1) + 255 * a1) | 0),
        Math.min(255, (unpackG(p1) * (1 - a1) + 255 * a1) | 0),
        Math.min(255, (unpackB(p1) * (1 - a1) + 255 * a1) | 0),
        alphaByte,
      );
      out32[2 * W + x] = packRgba32(
        Math.min(255, (unpackR(p2) * (1 - a2) + tR * a2) | 0),
        Math.min(255, (unpackG(p2) * (1 - a2) + tG * a2) | 0),
        Math.min(255, (unpackB(p2) * (1 - a2) + tB * a2) | 0),
        alphaByte,
      );
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. dark-oled — Pure Zero-Emission Optical Obsidian (Lab B C1)
//    100% literal #000000 OLED interior across y >= 4..H-1!
// ═════════════════════════════════════════════════════════════════════════════

function renderDarkOledPure(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
): void {
  out32.fill(PACKED_BLACK);
  if (!isSwatch && !showChamfer) return;

  const invW = 1 / Math.max(1, W - 1);
  const rig = buildDarkStudioRigLut("doled_c1_r5", {
    x0: 0.3,
    wL0: 0.06,
    wR0: 0.11,
    a0: 1.0,
    coreW: 0.022,
    coreA: 0.46,
    x1: 0.77,
    wL1: 0.046,
    wR1: 0.08,
    a1: 0.76,
    x2: 0.085,
    wL2: 0.044,
    wR2: 0.064,
    a2: 0.4,
    ambient: 0.15,
    toePow: 1.6,
    knee: 0.27,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  if (isSwatch) {
    const crownH = Math.min(H, Math.max(10, Math.round(H * 0.28)));
    let dith = 0x13579bdf | 1;
    for (let x = 0; x < W; x++) {
      const u = 0.13 + x * invW * 0.36;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const cIdx = ri < 0 ? 0 : Math.min(ri, 511);
      const L = rigL[cIdx] ?? 0;
      const sp = rigS[cIdx] ?? 0;

      for (let y = 0; y < crownH; y++) {
        const t = y / Math.max(1, crownH - 1);
        let prof = 0;
        let coolBias = 0;
        if (t < 0.1) {
          prof = 0.38 + (t / 0.1) * 0.44;
        } else if (t < 0.22) {
          prof = 0.82 + ((t - 0.1) / 0.12) * 0.18;
        } else if (t < 0.4) {
          const k = 1 - (t - 0.22) / 0.18;
          prof = 0.1 + 0.9 * k * k;
          coolBias = 0.4 * (1 - k);
        } else {
          const k = 1 - (t - 0.4) / 0.6;
          const echoT = (t - 0.5) / 0.08;
          const echo = Math.exp(-(echoT * echoT)) * 0.24;
          prof = 0.1 * k * k * k + echo * sp;
          coolBias = 0.6;
        }

        const intensity = prof * (0.22 + 0.72 * L + 0.36 * sp * (t < 0.32 ? 1 : 0.35));
        if (intensity < 0.008) continue;
        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const d = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0022;
        const r = intensity * (166 - coolBias * 24) + d;
        const g = intensity * (172 - coolBias * 10) + d;
        const b = intensity * (182 + coolBias * 16) + d;
        out32[y * W + x] = packRgba32(r, g, b, 255);
      }
    }
    return;
  }

  const cornerFadePx = Math.min(34, W * 0.04);
  const compact = H < 56;

  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const ri = ((u + 0.15) * 393.0769) | 0;
    const cIdx = ri < 0 ? 0 : Math.min(ri, 511);
    const L = rigL[cIdx] ?? 0;
    const sp = rigS[cIdx] ?? 0;

    let cf = 1;
    if (x < cornerFadePx) {
      const t = x / cornerFadePx;
      cf = t * t * (3 - 2 * t);
    } else if (x > W - 1 - cornerFadePx) {
      const t = (W - 1 - x) / cornerFadePx;
      cf = t * t * (3 - 2 * t);
    }

    const rim = (0.19 + 0.57 * L) * cf;
    const peak = sp * sp * 0.46 * cf;

    const baseR = 132 * rim + 80 * peak;
    const baseG = 138 * rim + 83 * peak;
    const baseB = 148 * rim + 88 * peak;

    out32[x] = packRgba32(baseR * 0.56, baseG * 0.58, baseB * 0.61, 255);
    if (H > 1) {
      out32[W + x] = packRgba32(baseR * 1.0, baseG * 1.01, baseB * 1.04, 255);
    }
    if (H > 2) {
      const f2 = compact ? 0.2 : 0.37;
      out32[2 * W + x] = packRgba32(baseR * f2 * 0.86, baseG * f2 * 0.96, baseB * f2 * 1.14, 255);
    }
    if (!compact && H > 3) {
      const f3 = sp > 0.11 ? (sp - 0.11) * 0.125 * cf : 0;
      if (f3 > 0.005) {
        out32[3 * W + x] = packRgba32(baseR * f3 * 0.84, baseG * f3 * 0.95, baseB * f3 * 1.15, 255);
      }
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 2. dark-oled-e2 — Bead-Blasted Matte Ceramic Micro-Bead (Lab B C4)
// ═════════════════════════════════════════════════════════════════════════════

function renderDarkOledCeramic(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
): void {
  const seed = hashString("dark-oled__c4_r5") ^ 0x8e4c19a3;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  const rig = buildDarkStudioRigLut("doled_c4_r5", {
    x0: 0.43,
    wL0: 0.12,
    wR0: 0.16,
    a0: 0.98,
    coreW: 0.058,
    coreA: 0.18,
    x1: 0.81,
    wL1: 0.09,
    wR1: 0.13,
    a1: 0.64,
    x2: 0.14,
    wL2: 0.085,
    wR2: 0.115,
    a2: 0.44,
    ambient: 0.11,
    toePow: 1.54,
    knee: 0.3,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lut32 = buildDarkAaaRampLut(
    "ceramic_c4_r5",
    [3.5, 4.0, 5.0],
    [22, 23.5, 26.5],
    [50, 53, 58],
    [82, 86, 94],
  );

  let rowM = ensureFloatBuf("r0", W);
  let row0 = ensureFloatBuf("r1", W);
  let rowP = ensureFloatBuf("r2", W);
  const rTmp = ensureFloatBuf("r3", W);
  let gl0 = ensureFloatBuf("r4", W);
  let glP = ensureFloatBuf("r5", W);

  fillCeramicBeadRow(rowM, glP, rTmp, W, seed, -1);
  fillCeramicBeadRow(row0, gl0, rTmp, W, seed, 0);

  const uOff = isSwatch ? 0.24 : 0.0;
  const uSpan = isSwatch ? 0.36 : 1.0;
  const duX = invW * uSpan;
  const reliefGain = isSwatch ? 0.34 : 0.36;
  let dith = splitmix32(seed ^ 0x7133) | 1;

  for (let y = 0; y < H; y++) {
    fillCeramicBeadRow(rowP, glP, rTmp, W, seed, y + 1);

    const rowOff = y * W;
    const v = y * invH;
    const velvetV = 1.05 - 0.28 * v;
    let uPix = uOff + (v - 0.5) * 0.022;

    let hL = ((rowM[0] ?? 0) + (row0[0] ?? 0) * 2 + (rowP[0] ?? 0)) * 0.25;
    let hC = hL;

    for (let x = 0; x < W; x++) {
      const xp = x < W - 1 ? x + 1 : W - 1;
      const hR = ((rowM[xp] ?? 0) + (row0[xp] ?? 0) * 2 + (rowP[xp] ?? 0)) * 0.25;

      const nx = (hR - hL) * 2.0;
      const ny = ((rowP[x] ?? 0) - (rowM[x] ?? 0)) * 1.42;
      const beadLit = -ny * 0.72 - nx * 0.28 + hC * 0.52;

      const ri = ((uPix + 0.15) * 393.0769) | 0;
      const cIdx = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specLobe = rigS[cIdx] ?? 0;

      const velvetBase = (0.12 + 0.54 * studioL) * velvetV;
      const relief = beadLit * reliefGain * (0.4 + 0.78 * studioL);
      const spk = (gl0[x] ?? 0) * (0.28 + 0.96 * specLobe) * 0.52;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const d = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000038;

      let L = velvetBase + relief + spk + d;
      if (L < 0) L = 0;
      else if (L > 1) L = 1;

      out32[rowOff + x] = lut32[(L * 511) | 0] ?? PACKED_BLACK;

      hL = hC;
      hC = hR;
      uPix += duX;
    }

    const tmp = rowM;
    rowM = row0;
    row0 = rowP;
    rowP = tmp;
    const tmpG = gl0;
    gl0 = glP;
    glP = tmpG;
  }

  if (showChamfer && !isSwatch) {
    applyDarkOpticalTopBevel(
      out32,
      W,
      H,
      {
        darkRGB: [32, 35, 41],
        highRGB: [178, 184, 194],
        peakRGB: [240, 244, 250],
        baseBias: 0.16,
        gain: 0.84,
        gamma: 1.0,
        compactAlphas: [0.85, 0.52],
        fullAlphas: [0.8, 0.94, 0.42],
        creaseStrength: 0.28,
      },
      rigL,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 3. dark-oled-e3 — Smoked Sapphire OLED Prism (Lab B C3)
// ═════════════════════════════════════════════════════════════════════════════

function renderDarkOledSapphire(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
): void {
  const seed = hashString("dark-oled__c3_r5") ^ 0x77b12c;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  const rig = buildDarkStudioRigLut("doled_c3_r5", {
    x0: 0.36,
    wL0: 0.052,
    wR0: 0.094,
    a0: 1.05,
    coreW: 0.022,
    coreA: 0.4,
    x1: 0.78,
    wL1: 0.044,
    wR1: 0.075,
    a1: 0.74,
    ambient: 0.008,
    toePow: 1.96,
    knee: 0.25,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const domeTopArr = ensureFloatBuf("r0", H);
  const internalArcArr = ensureFloatBuf("r1", H);
  const slantArr = ensureFloatBuf("r2", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    const dt = (v - 0.19) / 0.32;
    domeTopArr[y] = 0.16 + 0.84 * Math.exp(-(dt * dt));
    const ia = (v - 0.115) / 0.045;
    internalArcArr[y] = Math.exp(-(ia * ia));
    slantArr[y] = (v - 0.42) * (isSwatch ? 0.25 : 0.108);
  }

  const uOff = isSwatch ? 0.19 : 0.0;
  const uSpan = isSwatch ? 0.38 : 1.0;
  const duX = invW * uSpan;
  let dith = splitmix32(seed) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const bodyV = domeTopArr[y] ?? 0;
    const intArc = internalArcArr[y] ?? 0;
    const vFade = 1 - v * 0.55;
    let uBase = uOff + (slantArr[y] ?? 0);

    for (let x = 0; x < W; x++) {
      const mDist = (uBase - 0.384) * 72;
      const mullion = 1 - 0.3 / (1 + mDist * mDist);

      const uF = (uBase + 0.15) * 393.0769;
      const iG = uF | 0;
      const rf = uF - iG;
      const cG = iG < 0 ? 0 : Math.min(iG, 510);
      const cV = Math.min(cG + 2, 510);
      const cB = Math.max(cG - 2, 0);

      const lV0 = rigL[cV] ?? 0;
      const lG0 = rigL[cG] ?? 0;
      const lB0 = rigL[cB] ?? 0;
      const sp0 = rigS[cG] ?? 0;
      const lV = lV0 + ((rigL[cV + 1] ?? lV0) - lV0) * rf;
      const lG = lG0 + ((rigL[cG + 1] ?? lG0) - lG0) * rf;
      const lB = lB0 + ((rigL[cB + 1] ?? lB0) - lB0) * rf;
      const sp = sp0 + ((rigS[cG + 1] ?? sp0) - sp0) * rf;

      const bvM = bodyV * mullion;
      const pV = lV * lV * bvM;
      const pG = lG * lG * bvM;
      const pB = lB * lB * bvM;
      const sp2 = sp * sp * bvM;

      const intCaustic = intArc * (0.1 + 0.9 * sp) * 0.42;

      const eu = (uBase > 0.5 ? uBase - 0.5 : 0.5 - uBase) * 1.75;
      const edgeF = eu > 0.64 ? (eu - 0.64) * (eu - 0.64) * 0.4 * vFade : 0;

      const r = pV * 27 + pG * 8 + intCaustic * 28 + edgeF * 15 + sp2 * 20;
      const g = pG * 42 + intCaustic * 39 + edgeF * 22 + sp2 * 23;
      const b = pB * 62 + pV * 8 + intCaustic * 58 + edgeF * 38 + sp2 * 30;

      if (r < 0.32 && g < 0.32 && b < 0.45) {
        out32[rowOff + x] = PACKED_BLACK;
      } else {
        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const d = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0038;
        const ri8 = r + d <= 0 ? 0 : (r + d + 0.5) | 0;
        const gi8 = g + d <= 0 ? 0 : (g + d + 0.5) | 0;
        const bi8 = b + d <= 0 ? 0 : (b + d + 0.5) | 0;
        if (ri8 > 86 || gi8 > 86 || bi8 > 86) {
          out32[rowOff + x] = clampDarkAaaRgb(r + d, g + d, b + d);
        } else {
          out32[rowOff + x] = IS_LITTLE_ENDIAN
            ? (OPAQUE_ALPHA_MASK | (bi8 << 16) | (gi8 << 8) | ri8) >>> 0
            : ((ri8 << 24) | (gi8 << 16) | (bi8 << 8) | 255) >>> 0;
        }
      }
      uBase += duX;
    }
  }

  if (showChamfer && !isSwatch) {
    applyDarkOpticalTopBevel(
      out32,
      W,
      H,
      {
        darkRGB: [16, 22, 36],
        highRGB: [128, 154, 204],
        peakRGB: [218, 232, 255],
        baseBias: 0.12,
        gain: 0.88,
        gamma: 1.0,
        compactAlphas: [0.82, 0.52],
        fullAlphas: [0.76, 0.94, 0.44],
        creaseStrength: 0.16,
      },
      rigL,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 4. kyoto-obsidian — Sumi-e Ink Silk & Gold Horizon (Lab B C4 — Grand Jury #3)
// ═════════════════════════════════════════════════════════════════════════════

function renderKyotoSumiSilk(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  dpr: number,
): void {
  const seed = hashString("kyoto-obsidian__c4_r5") ^ 0x91e4c3;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  const rig = buildDarkStudioRigLut("kyoto_c4_r5", {
    x0: 0.37,
    wL0: 0.11,
    wR0: 0.155,
    a0: 1.02,
    coreW: 0.052,
    coreA: 0.24,
    x1: 0.78,
    wL1: 0.086,
    wR1: 0.122,
    a1: 0.78,
    ambient: 0.145,
    toePow: 1.5,
    knee: 0.29,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lut32 = buildDarkAaaRampLut(
    "sumi_silk_r5",
    [5.5, 9.5, 14.5],
    [19, 29, 40],
    [40, 57, 72],
    [62, 82, 99],
  );

  const invStep = 0.125;
  const gw = Math.ceil(W * invStep) + 3;
  const gh = Math.ceil(H * invStep) + 3;
  const inkWash = buildCoarseScalarGrid(
    gw,
    gh,
    isSwatch ? 0.035 : 0.02,
    isSwatch ? 0.082 : 0.095,
    seed ^ 0x229,
    3,
    1.25,
  );

  const scale = dpr * 0.5;
  const weftPitch = Math.max(2.0, (isSwatch ? 3.2 : 2.35) * scale);
  const warpPitch = Math.max(1.8, (isSwatch ? 2.8 : 2.05) * scale);
  const invWeft = 1 / weftPitch;
  const invWarp = 1 / warpPitch;

  const warpWave = ensureFloatBuf("r0", W);
  const warpPhaseX = ensureFloatBuf("r1", W);
  const warpTone = ensureFloatBuf("r2", W);
  for (let x = 0; x < W; x++) {
    const xf = x * invWarp;
    warpWave[x] = 0.5 + 0.5 * Math.cos(xf * Math.PI * 2);
    warpPhaseX[x] = (xf / 3.0) * 256;
    warpTone[x] = (hash2D(Math.floor(xf), 53, seed) - 0.5) * 0.11;
  }

  const numWeft = Math.ceil(H * invWeft) + 4;
  const weftTone = new Float32Array(numWeft);
  const weftSlubGain = new Float32Array(numWeft);
  const weftSlubFreq = new Float32Array(numWeft);
  const weftSlubPhase = new Float32Array(numWeft);
  for (let i = 0; i < numWeft; i++) {
    weftTone[i] = (hash2D(i, 11, seed) - 0.5) * 0.18;
    const hs = hash2D(i, 37, seed);
    weftSlubGain[i] = hs > 0.68 ? ((hs - 0.68) / 0.32) * 0.66 : 0.06;
    weftSlubFreq[i] = (0.009 + hash2D(i, 41, seed) * 0.015) * 40.74366;
    weftSlubPhase[i] = hash2D(i, 23, seed) * 256;
  }

  const uOff = isSwatch ? 0.22 : 0.0;
  const uSpan = isSwatch ? 0.36 : 1.0;
  const duX = invW * uSpan;
  let dith = splitmix32(seed ^ 0x1044) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const yf = y * invWeft;
    const iy = Math.floor(yf);
    const weftArch = 0.5 + 0.5 * Math.cos(yf * Math.PI * 2);
    const twillY = yf * 0.6667 * 256;

    const wTone = weftTone[iy] ?? 0;
    const wSlubG = weftSlubGain[iy] ?? 0;
    const wSlubF = weftSlubFreq[iy] ?? 0.5;
    let sPh = weftSlubPhase[iy] ?? 0;

    const gy = y * invStep;
    const y0g = gy | 0;
    const fyg = gy - y0g;
    const ifyg = 1 - fyg;
    const r0g = y0g * gw;
    const r1g = r0g + gw;

    let uPix = uOff + (v - 0.5) * 0.032;

    for (let xBlock = 0, gx = 0; xBlock < W; xBlock += 8, gx++) {
      const i0 = r0g + gx;
      const i1 = r1g + gx;
      let ink = (inkWash[i0] ?? 0) * ifyg + (inkWash[i1] ?? 0) * fyg;
      const dInk = ((inkWash[i0 + 1] ?? 0) * ifyg + (inkWash[i1 + 1] ?? 0) * fyg - ink) * 0.125;

      const xEnd = Math.min(xBlock + 8, W);
      for (let x = xBlock; x < xEnd; x++) {
        const twIdx = (((warpPhaseX[x] ?? 0) + twillY) | 0) & 255;
        const twill = 0.5 + 0.5 * (COS256[twIdx] ?? 0);
        const weftOver = 0.36 + 0.48 * twill;
        const warpOver = 1 - weftOver;

        const sWave = 0.5 + 0.5 * (SIN256[(sPh | 0) & 255] ?? 0);
        const slub = wSlubG * sWave * sWave;

        const wA = weftArch * weftOver * (1 + slub * 0.85);
        const kpA = (warpWave[x] ?? 0) * warpOver;
        const weaveAO = 0.78 + 0.22 * (wA + kpA);

        const inkFactor = 0.58 + 0.56 * ink;

        const ri = ((uPix + ink * 0.04 + 0.15) * 393.0769) | 0;
        const cIdx = ri < 0 ? 0 : Math.min(ri, 511);
        const studioL = rigL[cIdx] ?? 0;
        const specLobe = rigS[cIdx] ?? 0;

        const silkSheen =
          (wA * 0.88 + kpA * 0.28 + slub * 0.72 * weftArch) * (0.3 + 0.86 * specLobe);
        const yarnVar =
          (wTone * weftOver + (warpTone[x] ?? 0) * warpOver) * (0.45 + 0.65 * studioL);

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const d = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000036;

        let L = ((0.16 + 0.6 * studioL) * inkFactor + silkSheen * 0.42 + yarnVar) * weaveAO + d;
        if (L < 0) L = 0;
        else if (L > 1) L = 1;

        out32[rowOff + x] = lut32[(L * 511) | 0] ?? PACKED_BLACK;

        ink += dInk;
        uPix += duX;
        sPh += wSlubF;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyDarkOpticalTopBevel(
      out32,
      W,
      H,
      {
        darkRGB: [64, 49, 22],
        highRGB: [216, 178, 96],
        peakRGB: [255, 234, 162],
        baseBias: 0.24,
        gain: 0.76,
        gamma: 0.96,
        compactAlphas: [0.88, 0.56],
        fullAlphas: [0.82, 0.96, 0.46],
        creaseStrength: 0.22,
      },
      rigL,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 5. kyoto-obsidian-e2 — Kuro-Raku Hand-Glazed Stoneware (Lab B C3)
// ═════════════════════════════════════════════════════════════════════════════

function renderKyotoKuroRaku(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  dpr: number,
): void {
  const seed = hashString("kyoto-obsidian__c3_r5") ^ 0x3b72e9;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  const rig = buildDarkStudioRigLut("kyoto_c3_r5", {
    x0: 0.34,
    wL0: 0.088,
    wR0: 0.128,
    a0: 1.04,
    coreW: 0.038,
    coreA: 0.36,
    x1: 0.74,
    wL1: 0.072,
    wR1: 0.106,
    a1: 0.8,
    x2: 0.11,
    wL2: 0.062,
    wR2: 0.088,
    a2: 0.38,
    ambient: 0.085,
    toePow: 1.7,
    knee: 0.28,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const invStep = 0.125;
  const gw = Math.ceil(W * invStep) + 3;
  const gh = Math.ceil(H * invStep) + 3;
  const sMod = isSwatch ? 1.4 : 1.0;
  const dScale = (0.082 / Math.max(1, dpr * 0.5)) * sMod;
  const clay = buildCoarseGridWithGradients(
    gw,
    gh,
    dScale * 0.62,
    dScale * 1.25,
    seed ^ 0x101,
    3,
    0.52,
  );

  const n = W * H;
  const pitField = ensureFloatBuf("f1", n);
  pitField.fill(0, 0, n);
  const scale = dpr * 0.5;
  const areaScale = n / (2360 * 80);
  const featCount = Math.max(140, Math.round((isSwatch ? 320 : 820) * Math.max(0.32, areaScale)));
  let pr = splitmix32(seed ^ 0x7a21) | 1;

  if (W > 6 && H > 6) {
    for (let i = 0; i < featCount; i++) {
      pr ^= pr << 13;
      pr ^= pr >>> 17;
      pr ^= pr << 5;
      const ux = (pr >>> 0) * 2.3283064365386963e-10;
      pr ^= pr << 13;
      pr ^= pr >>> 17;
      pr ^= pr << 5;
      const uy = (pr >>> 0) * 2.3283064365386963e-10;
      pr ^= pr << 13;
      pr ^= pr >>> 17;
      pr ^= pr << 5;
      const ut = (pr >>> 0) * 2.3283064365386963e-10;

      const px = ux * (W - 6) + 3;
      const py = uy * (H - 6) + 3;

      if (ut < 0.65) {
        const ix = px | 0;
        const iy = py | 0;
        const fx = px - ix;
        const fy = py - iy;
        const val = 0.45 + 0.55 * (ut / 0.65);
        const b = iy * W + ix;
        const v00 = (1 - fx) * (1 - fy) * val;
        const v10 = fx * (1 - fy) * val;
        const v01 = (1 - fx) * fy * val;
        const v11 = fx * fy * val;
        if (v00 > (pitField[b] ?? 0)) pitField[b] = v00;
        if (v10 > (pitField[b + 1] ?? 0)) pitField[b + 1] = v10;
        if (v01 > (pitField[b + W] ?? 0)) pitField[b + W] = v01;
        if (v11 > (pitField[b + W + 1] ?? 0)) pitField[b + W + 1] = v11;
      } else {
        const rad = (1.35 + ((ut - 0.65) / 0.35) * 1.1) * scale;
        const invR = 1 / rad;
        const rI = Math.ceil(rad + 0.45);
        const x0 = Math.max(0, Math.floor(px - rI));
        const x1 = Math.min(W - 1, Math.ceil(px + rI));
        const y0 = Math.max(0, Math.floor(py - rI));
        const y1 = Math.min(H - 1, Math.ceil(py + rI));
        for (let y = y0; y <= y1; y++) {
          const row = y * W;
          const dy = (y - py) * invR;
          for (let x = x0; x <= x1; x++) {
            const dx = (x - px) * invR;
            const d2 = dx * dx + dy * dy;
            if (d2 >= 1) continue;
            const fall = (1 - d2) * (1 - d2);
            const shade = (-0.54 + dy * 0.5) * fall;
            const idx = row + x;
            if (Math.abs(shade) > Math.abs(pitField[idx] ?? 0)) {
              pitField[idx] = shade;
            }
          }
        }
      }
    }
  }

  const rimWarmArr = ensureFloatBuf("r0", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    const t = (v - 0.05) / 0.14;
    rimWarmArr[y] = Math.exp(-(t * t));
  }

  const clH = clay.h;
  const clGx = clay.gx;
  const clGy = clay.gy;
  const uOff = isSwatch ? 0.2 : 0.0;
  const uSpan = isSwatch ? 0.36 : 1.0;
  const duX = invW * uSpan;
  let dith = splitmix32(seed ^ 0x8231) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const rimW = rimWarmArr[y] ?? 0;
    const geomNy = (0.42 - v) * 0.16;

    const gy = y * invStep;
    const y0g = gy | 0;
    const fyg = gy - y0g;
    const ifyg = 1 - fyg;
    const r0g = y0g * gw;
    const r1g = r0g + gw;

    let uPix = uOff;
    for (let xBlock = 0, gx = 0; xBlock < W; xBlock += 8, gx++) {
      const i0 = r0g + gx;
      const i1 = r1g + gx;
      let hClay = (clH[i0] ?? 0) * ifyg + (clH[i1] ?? 0) * fyg;
      const dhClay = ((clH[i0 + 1] ?? 0) * ifyg + (clH[i1 + 1] ?? 0) * fyg - hClay) * 0.125;

      let cDx = (clGx[i0] ?? 0) * ifyg + (clGx[i1] ?? 0) * fyg;
      const dcDx = ((clGx[i0 + 1] ?? 0) * ifyg + (clGx[i1 + 1] ?? 0) * fyg - cDx) * 0.125;

      let cDy = (clGy[i0] ?? 0) * ifyg + (clGy[i1] ?? 0) * fyg;
      const dcDy = ((clGy[i0 + 1] ?? 0) * ifyg + (clGy[i1 + 1] ?? 0) * fyg - cDy) * 0.125;

      const xEnd = Math.min(xBlock + 8, W);
      for (let x = xBlock; x < xEnd; x++) {
        const idx = rowOff + x;

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const tooth = ((dith >>> 16) * 1.52587890625e-5 - 0.5) * 0.22;

        const nx = cDx * 2.55 + tooth * 0.68;
        const ny = cDy * 2.4 + geomNy + tooth * 0.68;

        const ri = ((uPix + nx * 0.044 + 0.15) * 393.0769) | 0;
        const cIdx = ri < 0 ? 0 : Math.min(ri, 511);
        const studioL = rigL[cIdx] ?? 0;
        const specLobe = rigS[cIdx] ?? 0;

        const glzD = 1 - nx * nx * 0.92 - (ny - 0.16) * (ny - 0.16) * 1.3;
        const glzC = Math.max(glzD, 0);
        const g2 = glzC * glzC;
        const glazeSpec = g2 * g2 * g2 * (0.28 + 1.12 * specLobe);

        const pf = pitField[idx] ?? 0;
        const pitAO = pf < 0 ? 1 + pf * 0.52 : 1;
        const ironF = Math.max(pf, 0);

        let thinGlaze = (hClay - 0.14) * 1.45 + rimW * 0.58;
        if (thinGlaze < 0) thinGlaze = 0;
        else if (thinGlaze > 1) thinGlaze = 1;

        let bodyL =
          (0.08 + 0.45 * studioL * studioL) * (0.72 + 0.34 * hClay) + tooth * 0.32 * studioL;
        if (bodyL < 0) bodyL = 0;
        else if (bodyL > 1) bodyL = 1;

        const r =
          (3.8 +
            bodyL * 20 +
            thinGlaze * (15 + 29 * studioL) +
            ironF * (26 + 32 * studioL) +
            glazeSpec * 39) *
          pitAO;
        const g =
          (5.4 +
            bodyL * 24 +
            thinGlaze * (9.2 + 18 * studioL) +
            ironF * (15 + 20 * studioL) +
            glazeSpec * 41) *
          pitAO;
        const b =
          (6.4 +
            bodyL * 27 +
            thinGlaze * (2.2 + 5.2 * studioL) +
            ironF * (4 + 6 * studioL) +
            glazeSpec * 42) *
          pitAO;

        const d = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0034;
        const ri8 = r + d <= 0 ? 0 : (r + d + 0.5) | 0;
        const gi8 = g + d <= 0 ? 0 : (g + d + 0.5) | 0;
        const bi8 = b + d <= 0 ? 0 : (b + d + 0.5) | 0;
        if (ri8 > 86 || gi8 > 86 || bi8 > 86) {
          out32[idx] = clampDarkAaaRgb(r + d, g + d, b + d);
        } else {
          out32[idx] = IS_LITTLE_ENDIAN
            ? (OPAQUE_ALPHA_MASK | (bi8 << 16) | (gi8 << 8) | ri8) >>> 0
            : ((ri8 << 24) | (gi8 << 16) | (bi8 << 8) | 255) >>> 0;
        }

        hClay += dhClay;
        cDx += dcDx;
        cDy += dcDy;
        uPix += duX;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyDarkOpticalTopBevel(
      out32,
      W,
      H,
      {
        darkRGB: [46, 34, 22],
        highRGB: [188, 142, 82],
        peakRGB: [246, 204, 136],
        baseBias: 0.2,
        gain: 0.8,
        gamma: 1.0,
        compactAlphas: [0.82, 0.5],
        fullAlphas: [0.76, 0.9, 0.44],
        creaseStrength: 0.24,
      },
      rigL,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 6. kyoto-obsidian-e3 — Urushi Lacquer & Gold Kintsugi (Lab B C1)
// ═════════════════════════════════════════════════════════════════════════════

function buildKintsugiFields(
  W: number,
  H: number,
  seed: number,
  isSwatch: boolean,
  dpr: number,
): {
  readonly goldMask: Float32Array;
  readonly seamRelief: Float32Array;
  readonly seamNx: Float32Array;
  readonly seamAlong: Float32Array;
} {
  const n = W * H;
  const goldMask = ensureFloatBuf("f1", n);
  const seamRelief = ensureFloatBuf("f2", n);
  const seamNx = ensureFloatBuf("f3", n);
  const seamAlong = ensureFloatBuf("f4", n);
  goldMask.fill(0, 0, n);
  seamRelief.fill(0, 0, n);

  const scale = dpr * 0.5;
  const branches: KintsugiBranch[] = [];
  const pools: KintsugiPool[] = [];

  if (isSwatch) {
    branches.push(
      {
        x0: -0.04,
        y0: 0.74,
        x1: 1.04,
        y1: 0.22,
        width: 4.8 * scale,
        amp: 0.17,
        freq: 2.3,
        phase: 0.6,
        s: seed ^ 0x101,
      },
      {
        x0: 0.38,
        y0: 0.5,
        x1: 0.76,
        y1: 0.98,
        width: 2.9 * scale,
        amp: 0.13,
        freq: 3.1,
        phase: 1.9,
        s: seed ^ 0x202,
      },
      {
        x0: 0.6,
        y0: 0.37,
        x1: 0.89,
        y1: 0.02,
        width: 2.3 * scale,
        amp: 0.1,
        freq: 3.7,
        phase: 0.4,
        s: seed ^ 0x303,
      },
    );
    pools.push({ x: 0.38, y: 0.5, r: 6.4 * scale }, { x: 0.6, y: 0.37, r: 5.0 * scale });
  } else {
    branches.push(
      {
        x0: 0.05,
        y0: 1.06,
        x1: 0.23,
        y1: -0.06,
        width: 3.5 * scale,
        amp: 0.12,
        freq: 2.7,
        phase: 0.4,
        s: seed ^ 0x111,
      },
      {
        x0: 0.14,
        y0: 0.52,
        x1: 0.29,
        y1: 0.94,
        width: 2.2 * scale,
        amp: 0.09,
        freq: 3.6,
        phase: 1.7,
        s: seed ^ 0x112,
      },
      {
        x0: 0.31,
        y0: -0.06,
        x1: 0.56,
        y1: 1.06,
        width: 4.0 * scale,
        amp: 0.14,
        freq: 2.5,
        phase: 2.1,
        s: seed ^ 0x221,
      },
      {
        x0: 0.38,
        y0: 0.38,
        x1: 0.62,
        y1: 0.04,
        width: 2.4 * scale,
        amp: 0.1,
        freq: 3.8,
        phase: 0.9,
        s: seed ^ 0x222,
      },
      {
        x0: 0.44,
        y0: 0.56,
        x1: 0.34,
        y1: 0.96,
        width: 1.8 * scale,
        amp: 0.08,
        freq: 4.1,
        phase: 2.8,
        s: seed ^ 0x223,
      },
      {
        x0: 0.71,
        y0: 1.06,
        x1: 0.93,
        y1: -0.06,
        width: 3.5 * scale,
        amp: 0.13,
        freq: 2.8,
        phase: 1.2,
        s: seed ^ 0x331,
      },
      {
        x0: 0.81,
        y0: 0.54,
        x1: 0.96,
        y1: 0.86,
        width: 2.0 * scale,
        amp: 0.08,
        freq: 3.5,
        phase: 0.2,
        s: seed ^ 0x332,
      },
    );
    pools.push(
      { x: 0.14, y: 0.52, r: 4.6 * scale },
      { x: 0.38, y: 0.38, r: 5.5 * scale },
      { x: 0.44, y: 0.56, r: 4.3 * scale },
      { x: 0.81, y: 0.54, r: 4.6 * scale },
    );
  }

  for (let bi = 0; bi < branches.length; bi++) {
    const br = branches[bi];
    if (!br) continue;
    const px0 = br.x0 * W;
    const py0 = br.y0 * H;
    const px1 = br.x1 * W;
    const py1 = br.y1 * H;
    const lenEst = Math.sqrt((px1 - px0) * (px1 - px0) + (py1 - py0) * (py1 - py0));
    const steps = Math.max(26, Math.ceil(lenEst * 0.22));

    const vx = new Float32Array(steps + 1);
    const vy = new Float32Array(steps + 1);
    const vw = new Float32Array(steps + 1);

    const dxAll = px1 - px0;
    const dyAll = py1 - py0;
    const invLenAll = 1 / (lenEst || 1);
    const perpX = -dyAll * invLenAll;
    const perpY = dxAll * invLenAll;

    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const env = Math.sin(t * Math.PI);
      const n1 = valueNoise2D(t * br.freq * 2.1, br.phase, br.s);
      const n2 = valueNoise2D(t * br.freq * 6.2 + 4.1, br.phase * 1.7, br.s ^ 0x55a);
      const n3 = valueNoise2D(t * br.freq * 14.0 + 9.2, br.phase * 2.3, br.s ^ 0x99f);
      const disp = (n1 * 0.58 + n2 * 0.3 + n3 * 0.12) * br.amp * H * (0.2 + 0.8 * env);

      vx[k] = px0 + dxAll * t + perpX * disp;
      vy[k] = py0 + dyAll * t + perpY * disp;

      const wMod = 0.58 + 0.68 * (0.5 + 0.5 * valueNoise2D(t * 7.2, br.phase + 2.3, br.s ^ 0x77b));
      const taper = 0.42 + 0.58 * Math.sqrt(Math.sin(Math.min(1, t * 1.05) * Math.PI));
      vw[k] = Math.max(1.0, br.width * wMod * taper);
    }

    for (let k = 0; k < steps; k++) {
      const ax = vx[k] ?? 0;
      const ay = vy[k] ?? 0;
      const bx = vx[k + 1] ?? 0;
      const by = vy[k + 1] ?? 0;
      const sdx = bx - ax;
      const sdy = by - ay;
      const sLen2 = sdx * sdx + sdy * sdy + 1e-6;
      const invSLen2 = 1 / sLen2;
      const invSLen = Math.sqrt(invSLen2);
      const nxSeg = -sdy * invSLen;
      const halfW = ((vw[k] ?? 1) + (vw[k + 1] ?? 1)) * 0.5;
      const invHalfW = 1 / Math.max(0.5, halfW);
      const reach = halfW + 2.4;
      const reach2 = reach * reach;
      const goldLim = halfW + 0.95;

      const xMin = Math.max(0, Math.floor(Math.min(ax, bx) - reach));
      const xMax = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach));
      const yMin = Math.max(0, Math.floor(Math.min(ay, by) - reach));
      const yMax = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach));

      for (let y = yMin; y <= yMax; y++) {
        const row = y * W;
        const apy = y - ay;
        for (let x = xMin; x <= xMax; x++) {
          const apx = x - ax;
          let proj = (apx * sdx + apy * sdy) * invSLen2;
          if (proj < 0) proj = 0;
          else if (proj > 1) proj = 1;
          const ddx = x - (ax + sdx * proj);
          const ddy = y - (ay + sdy * proj);
          const dist2 = ddx * ddx + ddy * ddy;
          if (dist2 > reach2) continue;

          const dist = Math.sqrt(dist2);
          const idx = row + x;

          if (dist <= goldLim) {
            const side = ddx * nxSeg * 0.35 - ddy * 0.92;
            const e0 = halfW * 0.6;
            const e1 = halfW + 0.88;
            let tt = (dist - e0) / (e1 - e0);
            tt = tt < 0 ? 0 : Math.min(tt, 1);
            const m = 1 - tt * tt * (3 - 2 * tt);
            if (m > (goldMask[idx] ?? 0)) {
              goldMask[idx] = m;
              const nr = dist * invHalfW;
              const nrCl = Math.min(nr, 1);
              seamRelief[idx] = Math.sqrt(1 - nrCl * nrCl);
              const sn = side * invHalfW;
              seamNx[idx] = sn < -1 ? -1 : Math.min(sn, 1);
              seamAlong[idx] = (k + proj) * 0.72 + bi * 7.1;
            }
          } else if ((goldMask[idx] ?? 0) < 0.05) {
            let tt = (dist - (halfW + 0.35)) / (reach - (halfW + 0.35));
            tt = tt < 0 ? 0 : Math.min(tt, 1);
            const groove = 1 - tt * tt * (3 - 2 * tt);
            const gVal = groove * (ddy > 0 ? -0.72 : 0.28);
            if (Math.abs(gVal) > Math.abs(seamRelief[idx] ?? 0)) {
              seamRelief[idx] = gVal;
            }
          }
        }
      }
    }
  }

  for (let pi = 0; pi < pools.length; pi++) {
    const p = pools[pi];
    if (!p) continue;
    const cx = p.x * W;
    const cy = p.y * H;
    const rad = p.r;
    const invRad = 1 / rad;
    const xMin = Math.max(0, Math.floor(cx - rad - 1));
    const xMax = Math.min(W - 1, Math.ceil(cx + rad + 1));
    const yMin = Math.max(0, Math.floor(cy - rad - 1));
    const yMax = Math.min(H - 1, Math.ceil(cy + rad + 1));
    for (let y = yMin; y <= yMax; y++) {
      const row = y * W;
      const dy = y - cy;
      for (let x = xMin; x <= xMax; x++) {
        const dx = x - cx;
        const dist = Math.sqrt(dx * dx * 0.72 + dy * dy * 1.28);
        if (dist > rad) continue;
        let tt = (dist - rad * 0.5) / (rad * 0.5);
        tt = tt < 0 ? 0 : Math.min(tt, 1);
        const m = 1 - tt * tt * (3 - 2 * tt);
        const idx = row + x;
        if (m > (goldMask[idx] ?? 0)) {
          goldMask[idx] = m;
          const nr = dist * invRad;
          seamRelief[idx] = Math.sqrt(Math.max(0, 1 - nr * nr));
          seamNx[idx] = (-dy * 0.85 + dx * 0.35) * invRad;
          seamAlong[idx] = (dx + dy) * 0.15;
        }
      }
    }
  }

  return { goldMask, seamRelief, seamNx, seamAlong };
}

function renderKyotoUrushiKintsugi(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  dpr: number,
): void {
  const seed = hashString("kyoto-obsidian__c1_r5") ^ 0x5c81a2;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  const rig = buildDarkStudioRigLut("kyoto_c1_r5", {
    x0: 0.36,
    wL0: 0.088,
    wR0: 0.138,
    a0: 1.05,
    coreW: 0.036,
    coreA: 0.34,
    x1: 0.77,
    wL1: 0.068,
    wR1: 0.106,
    a1: 0.82,
    ambient: 0.11,
    toePow: 1.62,
    knee: 0.28,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lacLut32 = buildDarkAaaRampLut(
    "roiro_lacquer_r5",
    [4.2, 9.2, 11.5],
    [14.5, 26.5, 31.5],
    [32, 52, 60],
    [46, 70, 80],
  );

  const { goldMask, seamRelief, seamNx, seamAlong } = buildKintsugiFields(
    W,
    H,
    seed,
    isSwatch,
    dpr,
  );

  const lacVArr = ensureFloatBuf("r0", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    const t = (v - 0.19) / 0.46;
    lacVArr[y] = 0.36 + 0.64 * Math.exp(-(t * t));
  }

  const uOff = isSwatch ? 0.18 : 0.0;
  const uSpan = isSwatch ? 0.38 : 1.0;
  const duX = invW * uSpan;
  let dith = splitmix32(seed ^ 0x6211) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const lacV = lacVArr[y] ?? 0;
    const vFade = 1 - v * 0.55;
    let uBase = uOff + (v - 0.38) * (isSwatch ? 0.15 : 0.068);
    let ph = y * 1.15;

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const i0 = ph | 0;
      const pf = ph - i0;
      const s0 = SIN256[i0 & 255] ?? 0;
      const flow = (s0 + ((SIN256[(i0 + 1) & 255] ?? s0) - s0) * pf) * 0.0065;

      const ri = ((uBase + flow + 0.15) * 393.0769) | 0;
      const cIdx = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specLobe = rigS[cIdx] ?? 0;

      const gm = goldMask[idx] ?? 0;
      const sr = seamRelief[idx] ?? 0;

      if (gm <= 0.004) {
        let lac = (0.11 + 0.68 * studioL) * lacV + specLobe * 0.25 * vFade;
        if (sr < 0) {
          lac *= 1 + sr * 0.88;
        } else if (sr > 0) {
          lac += sr * (0.14 + 0.34 * specLobe);
        }
        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        lac += ((dith & 255) - ((dith >>> 8) & 255)) * 0.000038;
        if (lac < 0) lac = 0;
        else if (lac > 1) lac = 1;
        out32[idx] = lacLut32[(lac * 511) | 0] ?? PACKED_BLACK;
      } else {
        const lac = clamp01((0.11 + 0.68 * studioL) * lacV + specLobe * 0.25 * vFade);
        const lacR = 4.2 + lac * 38;
        const lacG = 9.2 + lac * 57;
        const lacB = 11.5 + lac * 66;

        const crown = Math.max(sr, 0);
        const sideN = seamNx[idx] ?? 0;

        const along = seamAlong[idx] ?? 0;
        const burnishWave = 0.5 + 0.5 * (COS256[((along * 54) | 0) & 255] ?? 0);
        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const gRand = (dith >>> 16) * 1.52587890625e-5;

        const upperRidge = sideN > 0.02 ? (sideN - 0.02) * crown : 0;
        const specFlash =
          upperRidge * upperRidge * (0.86 + 1.38 * specLobe) * (0.72 + 0.52 * burnishWave);
        const lowerShadow = sideN < -0.08 ? (-sideN - 0.08) * 0.8 : 0;
        const powderSpark = gRand > 0.85 ? (gRand - 0.85) * 3.1 * (0.35 + 0.85 * specLobe) : 0;

        const bodyG = clamp01(
          (0.18 + 0.62 * studioL) * (0.52 + 0.48 * crown - lowerShadow * 0.62) +
            (burnishWave - 0.5) * 0.16 +
            (gRand - 0.5) * 0.12,
        );

        const goldR = 18 + bodyG * 76 + specFlash * 64 + powderSpark * 34;
        const goldG = 10 + bodyG * 53 + specFlash * 51 + powderSpark * 27;
        const goldB = 2 + bodyG * 13 + specFlash * 29 + powderSpark * 15;

        const invM = 1 - gm;
        const d = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0034;
        out32[idx] = clampDarkAaaRgb(
          lacR * invM + goldR * gm + d,
          lacG * invM + goldG * gm + d,
          lacB * invM + goldB * gm + d,
        );
      }

      uBase += duX;
      ph += 0.22;
    }
  }

  if (showChamfer && !isSwatch) {
    applyDarkOpticalTopBevel(
      out32,
      W,
      H,
      {
        darkRGB: [20, 32, 36],
        highRGB: [186, 156, 98],
        peakRGB: [252, 222, 154],
        baseBias: 0.14,
        gain: 0.86,
        gamma: 1.04,
        compactAlphas: [0.8, 0.48],
        fullAlphas: [0.74, 0.92, 0.42],
        creaseStrength: 0.18,
      },
      rigL,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 7. warm-oled — Museum Cotton-Rag Vellum (Lab C C1)
// ═════════════════════════════════════════════════════════════════════════════

function renderCottonRagVellum(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  grainScale: number,
  alphaByte: number,
): void {
  const seed = hashString("warm-oled__c1") ^ 0x20261228;
  const N = W * H;
  const fiberBuf = ensureFloatBuf("f1", N);
  fiberBuf.fill(0, 0, N);
  const alphaShift = ((alphaByte & 255) << 24) >>> 0;
  const isLE = IS_LITTLE_ENDIAN;

  const { diffuse: rigL, spec: rigS } = getLightRigLut("warm-oled__c1", {
    x0: 0.34,
    wL0: 0.2,
    wR0: 0.26,
    a0: 0.9,
    x1: 0.79,
    wL1: 0.18,
    wR1: 0.24,
    a1: 0.42,
    ambient: 0.3,
    toePow: 1.28,
    knee: 0.34,
    specPow: 3.0,
  });

  const hw = (W >> 1) + 3;
  const hh = (H >> 1) + 3;
  const paperH = ensureFloatBuf("f2", hw * hh);
  const paperShade = ensureFloatBuf("f3", hw * hh);
  const s1 = splitmix32(seed ^ 0x1a2b3c4d);
  const s2 = splitmix32(seed ^ 0x5e6f7a8b);
  let rng = splitmix32(seed ^ 0x9e3779b9) | 1;
  const invScale = 1 / Math.max(0.5, grainScale);

  const cw = (W >> 2) + 3;
  const ch = (H >> 2) + 3;
  const cDimple = ensureFloatBuf("c1", cw * ch);
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 4 * invScale;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 4 * invScale;
      cDimple[row + cx] =
        valueNoise2D(wx * 0.125, wy * 0.125, s1) * 0.6 +
        valueNoise2D(wx * 0.29 + 11.4, wy * 0.29 + 5.7, s2) * 0.4;
    }
  }
  for (let hy = 0; hy < hh; hy++) {
    const cy0 = hy >> 1;
    const fy = (hy & 1) * 0.5;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const hRow = hy * hw;
    for (let hx = 0; hx < hw; hx++) {
      const cx0 = hx >> 1;
      const fx = (hx & 1) * 0.5;
      const d00 = cDimple[cR0 + cx0] ?? 0;
      const d10 = cDimple[cR0 + cx0 + 1] ?? 0;
      const d01 = cDimple[cR1 + cx0] ?? 0;
      const d11 = cDimple[cR1 + cx0 + 1] ?? 0;
      const d = (d00 + (d10 - d00) * fx) * (1 - fy) + (d01 + (d11 - d01) * fx) * fy;
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      paperH[hRow + hx] = d * 1.24 + ((rng << 16) >> 16) * 3.0517578125e-5 * 0.72;
    }
  }
  for (let hy = 0; hy < hh - 1; hy++) {
    const r0 = hy * hw;
    const r1 = (hy + 1) * hw;
    for (let hx = 0; hx < hw - 1; hx++) {
      const h00 = paperH[r0 + hx] ?? 0;
      const tDx = (paperH[r0 + hx + 1] ?? 0) - h00;
      const tDy = (paperH[r1 + hx] ?? 0) - h00;
      paperShade[r0 + hx] = (-tDx * 0.529 - tDy * 1.228) * 0.044 + h00 * 0.022;
    }
  }

  const areaScale = N / (2360 * 80);
  const fiberCount = Math.max(
    460,
    Math.round((1900 * areaScale) / Math.max(0.65, grainScale * 0.75)),
  );
  let fr = splitmix32(seed ^ 0x71f2a9c3) | 1;

  for (let i = 0; i < fiberCount; i++) {
    fr ^= fr << 13;
    fr ^= fr >>> 17;
    fr ^= fr << 5;
    const ux = (fr >>> 0) * 2.3283064365386963e-10;
    fr ^= fr << 13;
    fr ^= fr >>> 17;
    fr ^= fr << 5;
    const uy = (fr >>> 0) * 2.3283064365386963e-10;
    fr ^= fr << 13;
    fr ^= fr >>> 17;
    fr ^= fr << 5;
    const ua = (fr >>> 0) * 2.3283064365386963e-10;
    fr ^= fr << 13;
    fr ^= fr >>> 17;
    fr ^= fr << 5;
    const ul = (fr >>> 0) * 2.3283064365386963e-10;

    let x = ux * W;
    let y = uy * H;
    const ang0 = ua * Math.PI * 2;
    let vx = Math.cos(ang0);
    let vy = Math.sin(ang0);
    const isHero = (fr & 15) < 3;
    const len = Math.max(7, ((isHero ? 17 + ul * 25 : 9 + ul * 15) * grainScale) | 0);
    const invLen = 1 / len;
    const dAng = (((fr >> 8) & 255) / 255 - 0.5) * 1.85 * invLen;
    const polarity = (fr & 7) < 3 ? -1.24 : 1.38;
    const amp = (isHero ? 1.25 : 0.65 + (((fr >>> 16) & 255) / 255) * 0.65) * polarity;

    for (let s = 0; s < len; s++) {
      const t = s * invLen;
      const env = 4 * t * (1 - t);
      const ix = x | 0;
      const iy = y | 0;
      if (ix >= 1 && ix < W - 1 && iy >= 1 && iy < H - 1) {
        const v = amp * env;
        const idx = iy * W + ix;
        fiberBuf[idx] = (fiberBuf[idx] ?? 0) + v * 0.74;
        fiberBuf[idx + 1] = (fiberBuf[idx + 1] ?? 0) + v * 0.26;
      }
      x += vx;
      y += vy;
      const nvx = vx - vy * dAng;
      vy = vy + vx * dAng;
      vx = nvx;
    }
  }

  if (W > 6 && H > 6) {
    const speckCount = Math.max(20, Math.round(76 * areaScale));
    for (let i = 0; i < speckCount; i++) {
      fr ^= fr << 13;
      fr ^= fr >>> 17;
      fr ^= fr << 5;
      const sx = ((fr >>> 0) * 2.3283064365386963e-10 * (W - 6) + 3) | 0;
      fr ^= fr << 13;
      fr ^= fr >>> 17;
      fr ^= fr << 5;
      const sy = ((fr >>> 0) * 2.3283064365386963e-10 * (H - 6) + 3) | 0;
      const idx = sy * W + sx;
      fiberBuf[idx] = (fiberBuf[idx] ?? 0) - 2.35;
      fiberBuf[idx + 1] = (fiberBuf[idx + 1] ?? 0) - 0.95;
      fiberBuf[idx + W] = (fiberBuf[idx + W] ?? 0) - 0.85;
    }
  }

  const uOffset = isSwatch ? 0.18 : 0.0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const { rowL } = buildScanlineLight(W, rigL, rigS, uOffset, uSpan);
  const invH = 1 / Math.max(1, H - 1);
  let dith = splitmix32(seed ^ 0x31415926) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const vDome = (0.42 - y * invH) * 0.048 - 0.0825;
    const tR0 = (y >> 1) * hw;
    let fibPrev = fiberBuf[rowOff] ?? 0;

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      let shade = (rowL[x] ?? 0) * 0.165 + vDome + (paperShade[tR0 + (x >> 1)] ?? 0);
      let rAdd = 0;
      let gAdd = 0;
      let bAdd = 0;

      const fib = fiberBuf[idx] ?? 0;
      if (fib !== 0 || fibPrev !== 0) {
        const fibT = y > 0 ? (fiberBuf[prevRow + x] ?? fib) : fib;
        shade += (-(fib - fibPrev) * 0.23 - (fib - fibT) * 0.516) * 0.044;
        fibPrev = fib;
        if (fib > 0) {
          const ft = fib > 2.4 ? 0.115 : fib * 0.052;
          rAdd = ft * 102;
          gAdd = ft * 90;
          bAdd = ft * 72;
        } else if (fib < 0) {
          const ft = fib < -2.5 ? -0.135 : fib * 0.052;
          rAdd = ft * 88;
          gAdd = ft * 128;
          bAdd = ft * 172;
        }
      }

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dRgb = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0024;

      const rF = 245 + shade * 82 + rAdd + dRgb;
      const gF = 235 + shade * 95 + gAdd + dRgb;
      const bF = 215 + shade * 112 + bAdd + dRgb;

      const ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
      const gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
      const bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
      out32[idx] =
        ri * 54 + gi * 183 + bi * 19 < 43008
          ? liftLightSafe(ri, gi, bi, LIGHT_MIN_SAFE_Y, alphaShift, alphaByte)
          : isLE
            ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
            : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;
    }
  }

  if (showChamfer && !isSwatch) {
    applyLightMaterialTopBevel(out32, W, H, rigL, rigS, "vellum", [255, 251, 241], alphaByte);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 8. warm-oled-e2 — Raw Bisque Stoneware (Lab C C4)
// ═════════════════════════════════════════════════════════════════════════════

function renderBisqueStoneware(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  grainScale: number,
  alphaByte: number,
): void {
  const seed = hashString("warm-oled__c4") ^ 0x20261228;
  const N = W * H;
  const grogBuf = ensureFloatBuf("f1", N);
  grogBuf.fill(0, 0, N);
  const alphaShift = ((alphaByte & 255) << 24) >>> 0;
  const isLE = IS_LITTLE_ENDIAN;

  const { diffuse: rigL, spec: rigS } = getLightRigLut("warm-oled__c4", {
    x0: 0.32,
    wL0: 0.17,
    wR0: 0.23,
    a0: 0.86,
    x1: 0.76,
    wL1: 0.15,
    wR1: 0.21,
    a1: 0.48,
    ambient: 0.34,
    toePow: 1.24,
    knee: 0.34,
    specPow: 2.6,
  });

  const hw = (W >> 1) + 3;
  const hh = (H >> 1) + 3;
  const clayH = ensureFloatBuf("f2", hw * hh);

  const cw = (W >> 3) + 3;
  const ch = (H >> 3) + 3;
  const cUndul = ensureFloatBuf("c1", cw * ch);
  const s1 = splitmix32(seed ^ 0x33445566);
  const s2 = splitmix32(seed ^ 0x778899aa);
  const invScale = 1 / Math.max(0.5, grainScale);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invScale;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invScale;
      cUndul[row + cx] =
        valueNoise2D(wx * 0.032, wy * 0.068, s1) * 0.56 +
        valueNoise2D(wx * 0.11 + 5.2, wy * 0.16 + 8.7, s2) * 0.44;
    }
  }

  let rng = splitmix32(seed ^ 0xabcdef01) | 1;
  for (let hy = 0; hy < hh; hy++) {
    const cy0 = hy >> 2;
    const fy = (hy & 3) * 0.25;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const hRow = hy * hw;
    for (let hx = 0; hx < hw; hx++) {
      const cx0 = hx >> 2;
      const fx = (hx & 3) * 0.25;
      const u00 = cUndul[cR0 + cx0] ?? 0;
      const u10 = cUndul[cR0 + cx0 + 1] ?? 0;
      const u01 = cUndul[cR1 + cx0] ?? 0;
      const u11 = cUndul[cR1 + cx0 + 1] ?? 0;
      const und = (u00 + (u10 - u00) * fx) * (1 - fy) + (u01 + (u11 - u01) * fx) * fy;
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      clayH[hRow + hx] = und * 0.65 + ((rng << 16) >> 16) * 3.0517578125e-5 * 0.96;
    }
  }
  for (let hy = 1; hy < hh - 1; hy++) {
    const r = hy * hw;
    for (let hx = 1; hx < hw - 1; hx++) {
      clayH[r + hx] =
        (clayH[r + hx] ?? 0) * 0.66 +
        ((clayH[r + hx - 1] ?? 0) +
          (clayH[r + hx + 1] ?? 0) +
          (clayH[r - hw + hx] ?? 0) +
          (clayH[r + hw + hx] ?? 0)) *
          0.085;
    }
  }

  if (W > 10 && H > 10) {
    const areaScale = N / (2360 * 80);
    const speckCount = Math.max(
      145,
      Math.round((660 * areaScale) / Math.max(0.7, grainScale * 0.82)),
    );
    rng = splitmix32(seed ^ 0x98765432) | 1;

    for (let i = 0; i < speckCount; i++) {
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const sx = ((rng >>> 0) * 2.3283064365386963e-10 * (W - 10) + 5) | 0;
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const sy = ((rng >>> 0) * 2.3283064365386963e-10 * (H - 10) + 5) | 0;
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const uSize = (rng >>> 0) * 2.3283064365386963e-10;
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const uAng = (rng >>> 0) * 2.3283064365386963e-10 * Math.PI;

      const isIron = (rng & 15) < 11;
      const rx = Math.max(0.8, (0.58 + uSize * uSize * 1.95) * grainScale);
      const ry = rx * (0.45 + (((rng >>> 8) & 127) / 127) * 0.45);
      const cosA = Math.cos(uAng);
      const sinA = Math.sin(uAng);
      const bound = Math.ceil(rx + 1.4);
      const invRx2 = 1 / (rx * rx + 0.15);
      const invRy2 = 1 / (ry * ry + 0.15);
      const strength = (isIron ? -1.0 : 0.92) * (0.34 + uSize * 0.66);

      for (let dy = -bound; dy <= bound; dy++) {
        const py = sy + dy;
        if (py < 0 || py >= H) continue;
        const row = py * W;
        for (let dx = -bound; dx <= bound; dx++) {
          const px = sx + dx;
          if (px < 0 || px >= W) continue;
          const ex = dx * cosA + dy * sinA;
          const ey = -dx * sinA + dy * cosA;
          const d2 = ex * ex * invRx2 + ey * ey * invRy2;
          if (d2 >= 2.2) continue;
          const core = d2 < 1.0 ? (1 - d2) * (1 - d2) : 0;
          const halo = isIron ? fastExpNeg(d2 * 1.45) * 0.28 : 0;
          grogBuf[row + px] = (grogBuf[row + px] ?? 0) + strength * (core + halo);
        }
      }
    }
  }

  const uOffset = isSwatch ? 0.16 : 0.0;
  const uSpan = isSwatch ? 0.35 : 1.0;
  const { rowL } = buildScanlineLight(W, rigL, rigS, uOffset, uSpan);
  const invH = 1 / Math.max(1, H - 1);
  let dith = splitmix32(seed ^ 0xfedcba98) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const v = y * invH;
    const sculptY = (0.38 - v) * 0.17 + fastExpNeg(((v - 0.1) / 0.09) ** 2) * 0.072;
    const baseTonal = 0.912 + sculptY * 0.21;

    const ty0 = y >> 1;
    const tfy = (y & 1) * 0.5;
    const invTfy = 1 - tfy;
    const tR0 = ty0 * hw;
    const tR1 = (ty0 + 1) * hw;

    for (let x = 0; x < W; x += 2) {
      const tx0 = x >> 1;
      const h00 = clayH[tR0 + tx0] ?? 0;
      const h10 = clayH[tR0 + tx0 + 1] ?? 0;
      const h01 = clayH[tR1 + tx0] ?? 0;
      const h11 = clayH[tR1 + tx0 + 1] ?? 0;
      const hL = h00 * invTfy + h01 * tfy;
      const hR = h10 * invTfy + h11 * tfy;
      const tDx = hR - hL;
      const tDy0 = h01 - h00;
      const tDy1 = (tDy0 + (h11 - h10)) * 0.5;

      for (let sub = 0; sub < 2; sub++) {
        const px = x + sub;
        if (px >= W) break;
        const idx = rowOff + px;
        const grog = grogBuf[idx] ?? 0;
        const gDy = y > 0 ? (grog - (grogBuf[prevRow + px] ?? 0)) * 0.65 : 0;
        const tDy = sub === 0 ? tDy0 : tDy1;
        const hVal = sub === 0 ? hL : (hL + hR) * 0.5;
        const tonal =
          baseTonal +
          (rowL[px] ?? 0) * 0.108 +
          (-tDx * 0.46 - (tDy * 1.18 + gDy) * 0.85) * 0.056 +
          hVal * 0.02;

        let r = 244 * tonal;
        let g = 233 * tonal;
        let b = 213 * tonal;
        if (grog < -0.02) {
          const k = Math.min(-grog * 0.5, 0.56);
          r = r * (1 - k) + 182 * k;
          g = g * (1 - k) + 149 * k;
          b = b * (1 - k) + 116 * k;
        } else if (grog > 0.02) {
          const k = Math.min(grog * 0.4, 0.48);
          r = r * (1 - k) + 255 * k;
          g = g * (1 - k) + 251 * k;
          b = b * (1 - k) + 241 * k;
        }
        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dRgb = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0024;
        const rF = r + dRgb;
        const gF = g + dRgb;
        const bF = b + dRgb;
        const ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
        const gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
        const bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
        out32[idx] =
          ri * 54 + gi * 183 + bi * 19 < 43008
            ? liftLightSafe(ri, gi, bi, LIGHT_MIN_SAFE_Y, alphaShift, alphaByte)
            : isLE
              ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
              : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyLightMaterialTopBevel(
      out32,
      W,
      H,
      rigL,
      rigS,
      "ceramic-matte",
      [255, 250, 240],
      alphaByte,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 9. warm-oled-e3 — Honed Warm Alabaster Stone (Lab C C2)
// ═════════════════════════════════════════════════════════════════════════════

function renderHonedAlabaster(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  grainScale: number,
  alphaByte: number,
): void {
  const seed = hashString("warm-oled__c2") ^ 0x20261228;
  const N = W * H;
  const alphaShift = ((alphaByte & 255) << 24) >>> 0;
  const isLE = IS_LITTLE_ENDIAN;

  const { diffuse: rigL, spec: rigS } = getLightRigLut("warm-oled__c2", {
    x0: 0.36,
    wL0: 0.12,
    wR0: 0.16,
    a0: 0.96,
    x1: 0.78,
    wL1: 0.1,
    wR1: 0.14,
    a1: 0.64,
    ambient: 0.28,
    toePow: 1.4,
    knee: 0.3,
    specPow: 2.2,
  });

  const STEP = 8;
  const cw = (W >> 3) + 3;
  const ch = (H >> 3) + 3;
  const cCloud = ensureFloatBuf("c1", cw * ch);
  const cWarmPot = ensureFloatBuf("c2", cw * ch);
  const cWarmMask = ensureFloatBuf("c3", cw * ch);
  const cWhitePot = ensureFloatBuf("c4", cw * ch);

  const sW1 = splitmix32(seed ^ 0x22334455);
  const sW2 = splitmix32(seed ^ 0x66778899);
  const sC1 = splitmix32(seed ^ 0xaabbccdd);
  const sV1 = splitmix32(seed ^ 0x13579bdf);
  const sV2 = splitmix32(seed ^ 0x2468ace0);
  const invScale = 1 / Math.max(0.5, grainScale);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP * invScale;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP * invScale;

      const qx = valueNoise2D(wx * 0.0038, wy * 0.0105, sW1);
      const qy = valueNoise2D(wx * 0.0038 + 19.3, wy * 0.0105 + 7.1, sW2);
      const kink = valueNoise2D(wx * 0.044, wy * 0.064, sV2) * 0.18;

      const rx = wx * 0.0062 + qx * 2.25 + kink;
      const ry = wy * 0.0155 + qy * 1.95 - kink * 0.8;

      const rawCl = fbm2(rx, ry, sC1) * 0.5 + 0.5;
      cCloud[row + cx] = smoothstep(0.15, 0.86, rawCl);
      cWarmPot[row + cx] = fbm2(rx * 1.42 + wy * 0.0072, ry * 1.7 - wx * 0.0028, sV1);
      cWarmMask[row + cx] = smoothstep(
        -0.14,
        0.46,
        valueNoise2D(wx * 0.0048 + 3.2, wy * 0.012, sW2),
      );
      cWhitePot[row + cx] = fbm2(rx * 1.15 - wy * 0.0055 + 8.4, ry * 1.35 + wx * 0.0022 + 4.1, sV2);
    }
  }

  const toothBuf = ensureFloatBuf("f1", ((W >> 1) + 4) * ((H >> 1) + 4));
  const toothShade = ensureFloatBuf("f2", ((W >> 1) + 4) * ((H >> 1) + 4));
  const { hw, hh } = buildMicroToothHalfRes(toothBuf, W, H, seed ^ 0x55aa55aa, 0.78, 0.36);

  if (hw > 5 && hh > 5) {
    let rng = splitmix32(seed ^ 0xaa55cc33) | 1;
    const poreCount = Math.max(28, Math.round((130 * N) / (2360 * 80)));
    for (let i = 0; i < poreCount; i++) {
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const px = 2 + (((rng >>> 0) * 2.3283064365386963e-10 * (hw - 5)) | 0);
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const py = 2 + (((rng >>> 0) * 2.3283064365386963e-10 * (hh - 5)) | 0);
      const d = 0.65 + (((rng >>> 8) & 255) / 255) * 0.55;
      toothBuf[py * hw + px] = (toothBuf[py * hw + px] ?? 0) - d;
      toothBuf[py * hw + px + 1] = (toothBuf[py * hw + px + 1] ?? 0) - d * 0.4;
    }
  }
  for (let hy = 0; hy < hh - 1; hy++) {
    const r0 = hy * hw;
    const r1 = (hy + 1) * hw;
    for (let hx = 0; hx < hw - 1; hx++) {
      const h00 = toothBuf[r0 + hx] ?? 0;
      const dx = (toothBuf[r0 + hx + 1] ?? 0) - h00;
      const dy = (toothBuf[r1 + hx] ?? 0) - h00;
      toothShade[r0 + hx] = (-dx * 0.45 - dy * 0.78) * 0.048 + h00 * 0.0085;
    }
  }

  const uOffset = isSwatch ? 0.16 : 0.0;
  const uSpan = isSwatch ? 0.36 : 1.0;
  const { rowL, rowS } = buildScanlineLight(W, rigL, rigS, uOffset, uSpan);
  const invH = 1 / Math.max(1, H - 1);
  let dith = splitmix32(seed ^ 0x89abcdef) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const baseShade = 0.912 - (0.4 - v) * 0.11 * 0.78 * 0.048;
    const upperSpec = 0.032 + 0.046 * fastExpNeg(((v - 0.22) / 0.28) ** 2);

    const cy0 = y >> 3;
    const fy = (y & 7) * 0.125;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const tR0 = (y >> 1) * hw;

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);

      let cl = (cCloud[cR0 + cx0] ?? 0) * invFy + (cCloud[cR1 + cx0] ?? 0) * fy;
      const clR = (cCloud[cR0 + cx0 + 1] ?? 0) * invFy + (cCloud[cR1 + cx0 + 1] ?? 0) * fy;
      const clStep = (clR - cl) * 0.125;

      let wp = (cWarmPot[cR0 + cx0] ?? 0) * invFy + (cWarmPot[cR1 + cx0] ?? 0) * fy;
      const wpR = (cWarmPot[cR0 + cx0 + 1] ?? 0) * invFy + (cWarmPot[cR1 + cx0 + 1] ?? 0) * fy;
      let cp = (cWhitePot[cR0 + cx0] ?? 0) * invFy + (cWhitePot[cR1 + cx0] ?? 0) * fy;
      const cpR = (cWhitePot[cR0 + cx0 + 1] ?? 0) * invFy + (cWhitePot[cR1 + cx0 + 1] ?? 0) * fy;

      const hasWarm = !((wp > 0.125 && wpR > 0.125) || (wp < -0.125 && wpR < -0.125));
      const hasWhite = !((cp > 0.17 && cpR > 0.17) || (cp < -0.17 && cpR < -0.17));

      if (!hasWarm && !hasWhite) {
        for (let x = bx; x < xEnd; x++) {
          const studioL = rowL[x] ?? 0;
          const specL = rowS[x] ?? 0;
          const shade = baseShade + studioL * 0.1 + (toothShade[tR0 + (x >> 1)] ?? 0);
          const sSpec = specL * upperSpec;

          dith ^= dith << 13;
          dith ^= dith >>> 17;
          dith ^= dith << 5;
          const dRgb = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0024;
          const cByte = (dith >>> 16) & 255;
          const spark = cByte > 224 ? (cByte - 224) * 0.1 * (0.35 + 0.65 * specL) : 0;

          const rF = (233 + cl * 19) * shade + sSpec * 255 + spark + dRgb;
          const gF = (215 + cl * 30) * shade + sSpec * 248 + spark * 0.96 + dRgb;
          const bF = (186 + cl * 43) * shade + sSpec * 234 + spark * 0.88 + dRgb;

          const ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
          const gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
          const bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
          out32[rowOff + x] =
            ri * 54 + gi * 183 + bi * 19 < 43008
              ? liftLightSafe(ri, gi, bi, LIGHT_MIN_SAFE_Y, alphaShift, alphaByte)
              : isLE
                ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
                : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;

          cl += clStep;
        }
        continue;
      }

      const wpStep = (wpR - wp) * 0.125;
      let wm = (cWarmMask[cR0 + cx0] ?? 0) * invFy + (cWarmMask[cR1 + cx0] ?? 0) * fy;
      const wmStep =
        ((cWarmMask[cR0 + cx0 + 1] ?? 0) * invFy + (cWarmMask[cR1 + cx0 + 1] ?? 0) * fy - wm) *
        0.125;
      const cpStep = (cpR - cp) * 0.125;

      for (let x = bx; x < xEnd; x++) {
        const studioL = rowL[x] ?? 0;
        const specL = rowS[x] ?? 0;
        let r = 233 + cl * 19;
        let g = 215 + cl * 30;
        let b = 186 + cl * 43;

        let wv = 0;
        if (hasWarm && wp > -0.125 && wp < 0.125) {
          const r1 = 1.0 - (wp < 0 ? -wp : wp) * 8.0;
          wv = r1 * r1 * r1 * wm;
          if (wv > 0.004) {
            const k = wv > 0.68 ? 0.68 : wv * 0.84;
            r = r * (1 - k) + 206 * k;
            g = g * (1 - k) + 177 * k;
            b = b * (1 - k) + 139 * k;
          }
        }
        if (hasWhite && cp > -0.17 && cp < 0.17) {
          const r2 = 1.0 - (cp < 0 ? -cp : cp) * 5.88;
          let kc = r2 * r2 * (0.38 + 0.34 * studioL);
          if (kc > 0.58) kc = 0.58;
          r = r * (1 - kc) + 255 * kc;
          g = g * (1 - kc) + 250 * kc;
          b = b * (1 - kc) + 239 * kc;
        }

        const shade = baseShade + studioL * 0.1 + (toothShade[tR0 + (x >> 1)] ?? 0);
        const sSpec = specL * upperSpec * (1 - wv * 0.45);

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dRgb = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0024;
        const cByte = (dith >>> 16) & 255;
        const spark = cByte > 224 ? (cByte - 224) * 0.1 * (0.35 + 0.65 * specL) : 0;

        const rF = r * shade + sSpec * 255 + spark + dRgb;
        const gF = g * shade + sSpec * 248 + spark * 0.96 + dRgb;
        const bF = b * shade + sSpec * 234 + spark * 0.88 + dRgb;

        const ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
        const gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
        const bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
        out32[rowOff + x] =
          ri * 54 + gi * 183 + bi * 19 < 43008
            ? liftLightSafe(ri, gi, bi, LIGHT_MIN_SAFE_Y, alphaShift, alphaByte)
            : isLE
              ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
              : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;

        cl += clStep;
        wp += wpStep;
        wm += wmStep;
        cp += cpStep;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyLightMaterialTopBevel(out32, W, H, rigL, rigS, "stone", [254, 246, 230], alphaByte);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 10. botanical-porcelain — Song Celadon Glaze Craquelure (Lab C C1 — Grand Jury #1)
//     Delaunay-dual watertight Voronoi Ge-yao / Bing-lie ice-crack optics!
// ═════════════════════════════════════════════════════════════════════════════

function stampCurvedCrackEdge(
  crackU8: Uint8Array,
  lipU8: Uint8Array,
  W: number,
  H: number,
  xA: number,
  yA: number,
  xB: number,
  yB: number,
  bowAmt: number,
  edgeWeight: number,
  crackW: number,
  invCrackW2: number,
  lipLo: number,
  lipHi: number,
  lipPeakOff: number,
  invLipW: number,
): void {
  const dx = xB - xA;
  const dy = yB - yA;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1.0) return;

  const pad = Math.ceil(crackW * 3.1) + 1;
  if (
    (xA < -pad && xB < -pad) ||
    (xA > W + pad && xB > W + pad) ||
    (yA < -pad && yB < -pad) ||
    (yA > H + pad && yB > H + pad)
  ) {
    return;
  }

  const invLen = 1.0 / len;
  const mx = (xA + xB) * 0.5 - dy * invLen * bowAmt;
  const my = (yA + yB) * 0.5 + dx * invLen * bowAmt;

  const cut2 = crackW * 3.05 * (crackW * 3.05);
  const lipLo2 = lipLo * lipLo;
  const lipHi2 = lipHi * lipHi;
  const wByte = edgeWeight * 255.0;
  const lipSignBase = (0.45 + 0.55 * edgeWeight) * 255.0;

  for (let seg = 0; seg < 2; seg++) {
    const sx0 = seg === 0 ? xA : mx;
    const sy0 = seg === 0 ? yA : my;
    const sx1 = seg === 0 ? mx : xB;
    const sy1 = seg === 0 ? my : yB;

    const ex = sx1 - sx0;
    const ey = sy1 - sy0;
    const eLen2 = ex * ex + ey * ey;
    if (eLen2 < 0.25) continue;
    const invELen2 = 1.0 / eLen2;
    const invELen = Math.sqrt(invELen2);
    const snx = -ey * invELen;
    const sny = ex * invELen;
    const gPos = -sny * 0.68 + 0.34;
    const gNeg = sny * 0.68 + 0.34;

    const segMinX = Math.min(sx0, sx1) - pad;
    const segMaxX = Math.max(sx0, sx1) + pad;
    const minY = Math.min(sy0, sy1) - pad;
    const maxY = Math.max(sy0, sy1) + pad;
    if (segMaxX < 0 || segMinX >= W || maxY < 0 || minY >= H) continue;
    const iy0 = minY < 0 ? 0 : minY | 0;
    const iy1 = maxY >= H ? H - 1 : maxY | 0;
    const segIx0 = segMinX < 0 ? 0 : segMinX | 0;
    const segIx1 = segMaxX >= W ? W - 1 : segMaxX | 0;

    const absEy = ey < 0 ? -ey : ey;
    const useSlope = absEy > 1.5;
    const slope = useSlope ? ex / ey : 0;
    const xMargin = useSlope ? pad * Math.sqrt(1 + slope * slope) + 1.0 : 0;

    for (let y = iy0; y <= iy1; y++) {
      const row = y * W;
      const py = y - sy0;
      let ix0 = segIx0;
      let ix1 = segIx1;
      if (useSlope) {
        const xC = sx0 + py * slope;
        const rL = (xC - xMargin) | 0;
        const rR = (xC + xMargin + 1) | 0;
        if (rL > ix0) ix0 = rL;
        if (rR < ix1) ix1 = rR;
      }

      for (let x = ix0; x <= ix1; x++) {
        const px = x - sx0;
        let t = (px * ex + py * ey) * invELen2;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const rx = px - ex * t;
        const ry = py - ey * t;
        const d2 = rx * rx + ry * ry;
        if (d2 >= cut2) continue;

        const idx = row + x;
        const cVal = (fastExpNeg(d2 * invCrackW2) * wByte) | 0;
        if (cVal > (crackU8[idx] ?? 0)) crackU8[idx] = cVal;

        if (d2 > lipLo2 && d2 < lipHi2) {
          const gAlign = rx * snx + ry * sny >= 0 ? gPos : gNeg;
          if (gAlign > 0) {
            const lp = (Math.sqrt(d2) - lipPeakOff) * invLipW;
            const lVal = (fastExpNeg(lp * lp) * gAlign * lipSignBase) | 0;
            if (lVal > (lipU8[idx] ?? 0)) lipU8[idx] = lVal;
          }
        }
      }
    }
  }
}

function triangleVoronoiCenter(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): readonly [number, number] {
  const d = 2.0 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const centX = (ax + bx + cx) * 0.3333333;
  const centY = (ay + by + cy) * 0.3333333;
  if (Math.abs(d) < 1e-4) return [centX, centY];
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const ddx = ux - centX;
  const ddy = uy - centY;
  const r2 = ddx * ddx + ddy * ddy;
  const maxR = Math.hypot(bx - ax, by - ay) + Math.hypot(cx - ax, cy - ay);
  if (r2 > maxR * maxR * 0.36) {
    return [centX + ddx * 0.45, centY + ddy * 0.45];
  }
  return [ux * 0.88 + centX * 0.12, uy * 0.88 + centY * 0.12];
}

function renderCeladonCraquelure(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  grainScale: number,
  alphaByte: number,
): void {
  const seed = hashString("botanical-porcelain__c1") ^ 0x20261228;
  const N = W * H;
  const crackU8 = ensureByteBuf("u8a", N);
  const lipU8 = ensureByteBuf("u8b", N);
  crackU8.fill(0, 0, N);
  lipU8.fill(0, 0, N);
  const alphaShift = ((alphaByte & 255) << 24) >>> 0;
  const isLE = IS_LITTLE_ENDIAN;

  const { diffuse: rigL, spec: rigS } = getLightRigLut("botanical-porcelain__c1", {
    x0: 0.34,
    wL0: 0.11,
    wR0: 0.15,
    a0: 1.08,
    x1: 0.77,
    wL1: 0.1,
    wR1: 0.14,
    a1: 0.76,
    ambient: 0.27,
    toePow: 1.48,
    knee: 0.28,
    specPow: 2.3,
  });

  const STEP = 8;
  const cw = (W >> 3) + 3;
  const ch = (H >> 3) + 3;
  const cPool = ensureFloatBuf("c1", cw * ch);
  const sP1 = splitmix32(seed ^ 0x91827364);
  const invScale = 1 / Math.max(0.5, grainScale);
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP * invScale;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP * invScale;
      cPool[row + cx] = fbm2(wx * 0.0068, wy * 0.0155, sP1) * 0.5 + 0.5;
    }
  }

  const cellSize = Math.max(18, 25.5 * grainScale);
  const gxMax = Math.ceil(W / cellSize) + 4;
  const gyMax = Math.ceil(H / cellSize) + 4;
  const pCount = gxMax * gyMax;
  const ptsX = new Float32Array(pCount);
  const ptsY = new Float32Array(pCount);
  const vSeed = splitmix32(seed ^ 0x336699cc);

  for (let gy = 0; gy < gyMax; gy++) {
    for (let gx = 0; gx < gxMax; gx++) {
      const gi = gy * gxMax + gx;
      ptsX[gi] = (gx - 1.5 + 0.14 + hash2D(gx, gy, vSeed) * 0.72) * cellSize;
      ptsY[gi] = (gy - 1.5 + 0.14 + hash2D(gx + 97, gy + 53, vSeed ^ 0x5511aa22) * 0.72) * cellSize;
    }
  }

  const qW = gxMax - 1;
  const qH = gyMax - 1;
  const qCount = qW * qH;
  const qSplit = new Uint8Array(qCount);
  const v0X = new Float32Array(qCount);
  const v0Y = new Float32Array(qCount);
  const v1X = new Float32Array(qCount);
  const v1Y = new Float32Array(qCount);

  for (let qy = 0; qy < qH; qy++) {
    const pRow0 = qy * gxMax;
    const pRow1 = (qy + 1) * gxMax;
    const qRow = qy * qW;
    for (let qx = 0; qx < qW; qx++) {
      const iA = pRow0 + qx;
      const iB = iA + 1;
      const iC = pRow1 + qx;
      const iD = iC + 1;
      const ax = ptsX[iA] ?? 0;
      const ay = ptsY[iA] ?? 0;
      const bx = ptsX[iB] ?? 0;
      const by = ptsY[iB] ?? 0;
      const cx = ptsX[iC] ?? 0;
      const cy = ptsY[iC] ?? 0;
      const dx = ptsX[iD] ?? 0;
      const dy = ptsY[iD] ?? 0;
      const dAD = (dx - ax) * (dx - ax) + (dy - ay) * (dy - ay);
      const dBC = (cx - bx) * (cx - bx) + (cy - by) * (cy - by);
      const qi = qRow + qx;

      if (dAD <= dBC) {
        qSplit[qi] = 0;
        const c0 = triangleVoronoiCenter(ax, ay, bx, by, dx, dy);
        const c1 = triangleVoronoiCenter(ax, ay, dx, dy, cx, cy);
        v0X[qi] = c0[0];
        v0Y[qi] = c0[1];
        v1X[qi] = c1[0];
        v1Y[qi] = c1[1];
      } else {
        qSplit[qi] = 1;
        const c0 = triangleVoronoiCenter(ax, ay, bx, by, cx, cy);
        const c1 = triangleVoronoiCenter(bx, by, dx, dy, cx, cy);
        v0X[qi] = c0[0];
        v0Y[qi] = c0[1];
        v1X[qi] = c1[0];
        v1Y[qi] = c1[1];
      }
    }
  }

  const crackW = 0.86 * grainScale;
  const invCrackW2 = 1 / (crackW * crackW);
  const invLipW = 1 / (crackW * 0.88);
  const lipPeakOff = crackW * 1.4;
  const lipLo = crackW * 0.42;
  const lipHi = crackW * 2.95;

  for (let qy = 0; qy < qH; qy++) {
    const qRow = qy * qW;
    for (let qx = 0; qx < qW; qx++) {
      const qi = qRow + qx;
      const sp = qSplit[qi] ?? 0;

      {
        const eh = hash2D(qx * 3, qy, vSeed ^ 0x55aa33cc);
        const ew = eh < 0.2 ? 0.18 : eh < 0.58 ? 0.52 : 1.0;
        const bow = (hash2D(qx, qy * 5, vSeed ^ 0x1122) - 0.5) * 3.0 * grainScale;
        stampCurvedCrackEdge(
          crackU8,
          lipU8,
          W,
          H,
          v0X[qi] ?? 0,
          v0Y[qi] ?? 0,
          v1X[qi] ?? 0,
          v1Y[qi] ?? 0,
          bow,
          ew,
          crackW,
          invCrackW2,
          lipLo,
          lipHi,
          lipPeakOff,
          invLipW,
        );
      }

      if (qx + 1 < qW) {
        const qr = qi + 1;
        const spR = qSplit[qr] ?? 0;
        const xA = sp === 0 ? (v0X[qi] ?? 0) : (v1X[qi] ?? 0);
        const yA = sp === 0 ? (v0Y[qi] ?? 0) : (v1Y[qi] ?? 0);
        const xB = spR === 0 ? (v1X[qr] ?? 0) : (v0X[qr] ?? 0);
        const yB = spR === 0 ? (v1Y[qr] ?? 0) : (v0Y[qr] ?? 0);
        const eh = hash2D(qx * 3 + 1, qy, vSeed ^ 0x55aa33cc);
        const ew = eh < 0.2 ? 0.18 : eh < 0.58 ? 0.52 : 1.0;
        const bow = (hash2D(qx + 17, qy * 5 + 1, vSeed ^ 0x3344) - 0.5) * 3.0 * grainScale;
        stampCurvedCrackEdge(
          crackU8,
          lipU8,
          W,
          H,
          xA,
          yA,
          xB,
          yB,
          bow,
          ew,
          crackW,
          invCrackW2,
          lipLo,
          lipHi,
          lipPeakOff,
          invLipW,
        );
      }

      if (qy + 1 < qH) {
        const qb = qi + qW;
        const eh = hash2D(qx * 3 + 2, qy, vSeed ^ 0x55aa33cc);
        const ew = eh < 0.2 ? 0.18 : eh < 0.58 ? 0.52 : 1.0;
        const bow = (hash2D(qx + 31, qy * 5 + 2, vSeed ^ 0x5566) - 0.5) * 3.0 * grainScale;
        stampCurvedCrackEdge(
          crackU8,
          lipU8,
          W,
          H,
          v1X[qi] ?? 0,
          v1Y[qi] ?? 0,
          v0X[qb] ?? 0,
          v0Y[qb] ?? 0,
          bow,
          ew,
          crackW,
          invCrackW2,
          lipLo,
          lipHi,
          lipPeakOff,
          invLipW,
        );
      }
    }
  }

  const uOffset = isSwatch ? 0.14 : 0.0;
  const uSpan = isSwatch ? 0.36 : 1.0;
  const { rowL, rowS } = buildScanlineLight(W, rigL, rigS, uOffset, uSpan);
  const invH = 1 / Math.max(1, H - 1);
  const off1X = Math.max(1, Math.round(2.3 * grainScale));
  const off1Y = Math.max(1, Math.round(1.7 * grainScale));
  const off2X = Math.max(2, Math.round(4.8 * grainScale));
  const off2Y = Math.max(2, Math.round(3.5 * grainScale));
  let dith = splitmix32(seed ^ 0x41424344) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const specV =
      0.044 +
      0.09 * fastExpNeg(((v - 0.21) / 0.26) ** 2) +
      0.02 * fastExpNeg(((v - 0.84) / 0.22) ** 2);
    const diffV = 0.916 + (0.42 - v) * 0.025;
    const subRow1 = y >= off1Y ? (y - off1Y) * W : -1;
    const subRow2 = y >= off2Y ? (y - off2Y) * W : -1;

    const cy0 = y >> 3;
    const fy = (y & 7) * 0.125;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);
      let pool = (cPool[cR0 + cx0] ?? 0) * invFy + (cPool[cR1 + cx0] ?? 0) * fy;
      const pStep =
        ((cPool[cR0 + cx0 + 1] ?? 0) * invFy + (cPool[cR1 + cx0 + 1] ?? 0) * fy - pool) * 0.125;

      for (let x = bx; x < xEnd; x++) {
        const idx = rowOff + x;
        const cByte = crackU8[idx] ?? 0;
        const lByte = lipU8[idx] ?? 0;

        let r = 208 + pool * 31;
        let g = 226 + pool * 21;
        let b = 216 + pool * 25;

        const s1u = subRow1 >= 0 && x >= off1X ? (crackU8[subRow1 + x - off1X] ?? 0) : 0;
        const s2u = subRow2 >= 0 && x >= off2X ? (crackU8[subRow2 + x - off2X] ?? 0) : 0;
        if (s1u | s2u) {
          const iceGlow = s1u * 0.002 + s2u * 0.001;
          r += iceGlow * 16;
          g += iceGlow * 18;
          b += iceGlow * 16;
        }

        if (cByte > 2) {
          const crack = cByte * 0.00392157;
          const cMix = crack > 0.95 ? 0.56 : crack * 0.58;
          const isFine = cByte < 134;
          r = r * (1 - cMix) + (isFine ? 174 : 154) * cMix;
          g = g * (1 - cMix) + (isFine ? 186 : 171) * cMix;
          b = b * (1 - cMix) + (isFine ? 172 : 161) * cMix;
        }

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dRgb = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0024;
        if (dith >>> 20 > 4015) {
          r += 4.5;
          g += 5.0;
          b += 4.5;
        }

        const specL = rowS[x] ?? 0;
        const diff = diffV + (rowL[x] ?? 0) * 0.095;
        const lipAdd = lByte > 0 ? lByte * 0.00392157 * (0.048 + 0.075 * specL) : 0;
        const specAdd = (specL * specV + lipAdd) * 255 + dRgb;

        const rF = r * diff + specAdd;
        const gF = g * diff + specAdd;
        const bF = b * diff + specAdd * 0.996;

        const ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
        const gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
        const bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
        out32[idx] =
          ri * 54 + gi * 183 + bi * 19 < 43008
            ? liftLightSafe(ri, gi, bi, LIGHT_MIN_SAFE_Y, alphaShift, alphaByte)
            : isLE
              ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
              : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;

        pool += pStep;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyLightMaterialTopBevel(
      out32,
      W,
      H,
      rigL,
      rigS,
      "ceramic-gloss",
      [247, 253, 249],
      alphaByte,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 11. botanical-porcelain-e2 — Matte Jadeite Porcelain Bisque (Lab C C2)
// ═════════════════════════════════════════════════════════════════════════════

function renderJadeiteBisque(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  grainScale: number,
  alphaByte: number,
): void {
  const seed = hashString("botanical-porcelain__c2") ^ 0x20261228;
  const alphaShift = ((alphaByte & 255) << 24) >>> 0;
  const isLE = IS_LITTLE_ENDIAN;

  const { diffuse: rigL, spec: rigS } = getLightRigLut("botanical-porcelain__c2", {
    x0: 0.36,
    wL0: 0.19,
    wR0: 0.25,
    a0: 0.78,
    x1: 0.78,
    wL1: 0.17,
    wR1: 0.23,
    a1: 0.46,
    ambient: 0.36,
    toePow: 1.22,
    knee: 0.34,
    specPow: 2.6,
  });

  const STEP = 8;
  const cw = (W >> 3) + 3;
  const ch = (H >> 3) + 3;
  const cBloom = ensureFloatBuf("c1", cw * ch);
  const cWisp = ensureFloatBuf("c2", cw * ch);

  const s1 = splitmix32(seed ^ 0x24681357);
  const s2 = splitmix32(seed ^ 0x13572468);
  const s3 = splitmix32(seed ^ 0x97531864);
  const invScale = 1 / Math.max(0.5, grainScale);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP * invScale;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP * invScale;
      const wxW = valueNoise2D(wx * 0.008, wy * 0.016, s1) * 1.5;
      const wyW = valueNoise2D(wx * 0.008 + 9.2, wy * 0.016 + 4.5, s2) * 1.5;
      const b = fbm2(wx * 0.011 + wxW, wy * 0.022 + wyW, s3) * 0.5 + 0.5;
      cBloom[row + cx] = smoothstep(0.18, 0.84, b);
      const wRaw = valueNoise2D(wx * 0.016 + wxW * 1.3, wy * 0.028 + wyW * 1.2, s1 ^ 0x44aa);
      const wr = Math.max(0, 1 - Math.abs(wRaw) * 5.2);
      cWisp[row + cx] = wr * wr;
    }
  }

  const toothBuf = ensureFloatBuf("f1", ((W >> 1) + 4) * ((H >> 1) + 4));
  const { hw } = buildMicroToothHalfRes(toothBuf, W, H, seed ^ 0x65432109, 0.8, 0.38);

  const uOffset = isSwatch ? 0.18 : 0.0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const { rowL, rowS } = buildScanlineLight(W, rigL, rigS, uOffset, uSpan);
  const invH = 1 / Math.max(1, H - 1);
  let dith = splitmix32(seed ^ 0x369cf258) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const baseShade =
      0.916 + ((0.42 - v) * 0.14 + fastExpNeg(((v - 0.1) / 0.095) ** 2) * 0.056) * 0.21;

    const cy0 = y >> 3;
    const fy = (y & 7) * 0.125;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;

    const ty0 = y >> 1;
    const tR0 = ty0 * hw;
    const tR1 = (ty0 + 1) * hw;

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);

      let bloom = (cBloom[cR0 + cx0] ?? 0) * invFy + (cBloom[cR1 + cx0] ?? 0) * fy;
      const bStep =
        ((cBloom[cR0 + cx0 + 1] ?? 0) * invFy + (cBloom[cR1 + cx0 + 1] ?? 0) * fy - bloom) * 0.125;
      let wisp = (cWisp[cR0 + cx0] ?? 0) * invFy + (cWisp[cR1 + cx0] ?? 0) * fy;
      const wStep =
        ((cWisp[cR0 + cx0 + 1] ?? 0) * invFy + (cWisp[cR1 + cx0 + 1] ?? 0) * fy - wisp) * 0.125;

      for (let x = bx; x < xEnd; x++) {
        const tx0 = x >> 1;
        const h00 = toothBuf[tR0 + tx0] ?? 0;
        const tDx = (toothBuf[tR0 + tx0 + 1] ?? 0) - h00;
        const tDy = (toothBuf[tR1 + tx0] ?? 0) - h00;

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dRgb = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0024;
        const cByte = (dith >>> 16) & 255;
        const velvetSpark =
          cByte > 210
            ? (cByte - 210) * 0.07 * (0.35 + 0.65 * (rowS[x] ?? 0))
            : (cByte - 128) * 0.0075;

        const shade = baseShade + (rowL[x] ?? 0) * 0.1 + (-tDx * 0.48 - tDy * 0.84) * 0.05;
        const add = velvetSpark + dRgb;
        const h2 = h00 * 2.2;

        const rF = (213 + bloom * 23 - wisp * 6.5 + h2) * shade + add;
        const gF = (227 + bloom * 17 - wisp * 2.5 + h2) * shade + add;
        const bF = (219 + bloom * 19 - wisp * 4.5 + h2) * shade + add;

        const ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
        const gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
        const bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
        out32[rowOff + x] =
          ri * 54 + gi * 183 + bi * 19 < 43008
            ? liftLightSafe(ri, gi, bi, LIGHT_MIN_SAFE_Y, alphaShift, alphaByte)
            : isLE
              ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
              : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;

        bloom += bStep;
        wisp += wStep;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyLightMaterialTopBevel(
      out32,
      W,
      H,
      rigL,
      rigS,
      "ceramic-matte",
      [248, 253, 250],
      alphaByte,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 12. botanical-porcelain-e3 — Wheel-Thrown Sage Stoneware (Lab C C3)
// ═════════════════════════════════════════════════════════════════════════════

function renderWheelThrownCeladon(
  out32: Uint32Array,
  W: number,
  H: number,
  isSwatch: boolean,
  showChamfer: boolean,
  grainScale: number,
  alphaByte: number,
): void {
  const seed = hashString("botanical-porcelain__c3") ^ 0x20261228;
  const N = W * H;
  const speckBuf = ensureFloatBuf("f1", N);
  speckBuf.fill(0, 0, N);
  const prevStrRow = ensureFloatBuf("r4", W);
  prevStrRow.fill(0, 0, W);
  const alphaShift = ((alphaByte & 255) << 24) >>> 0;
  const isLE = IS_LITTLE_ENDIAN;

  const { diffuse: rigL, spec: rigS } = getLightRigLut("botanical-porcelain__c3", {
    x0: 0.35,
    wL0: 0.12,
    wR0: 0.16,
    a0: 0.98,
    x1: 0.78,
    wL1: 0.1,
    wR1: 0.14,
    a1: 0.68,
    ambient: 0.28,
    toePow: 1.42,
    knee: 0.3,
    specPow: 2.25,
  });

  if (W > 8 && H > 8) {
    const areaScale = N / (2360 * 80);
    const fleckCount = Math.max(
      85,
      Math.round((400 * areaScale) / Math.max(0.7, grainScale * 0.85)),
    );
    let rng = splitmix32(seed ^ 0x87654321) | 1;
    for (let i = 0; i < fleckCount; i++) {
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const fx = ((rng >>> 0) * 2.3283064365386963e-10 * (W - 8) + 4) | 0;
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const fy = ((rng >>> 0) * 2.3283064365386963e-10 * (H - 8) + 4) | 0;
      const idx = fy * W + fx;
      const v = 0.42 + (((rng >>> 8) & 255) / 255) * 0.65;
      speckBuf[idx] = (speckBuf[idx] ?? 0) + v;
      speckBuf[idx + 1] = (speckBuf[idx + 1] ?? 0) + v * 0.55;
      speckBuf[idx - 1] = (speckBuf[idx - 1] ?? 0) + v * 0.35;
      speckBuf[idx + W] = (speckBuf[idx + W] ?? 0) + v * 0.4;
    }
  }

  const xDrift = ensureFloatBuf("r1", W);
  const xBreakMod = ensureFloatBuf("c1", W);
  const sDrift = splitmix32(seed ^ 0x2b3c4d5e);
  const invScale = 1 / Math.max(0.5, grainScale);
  for (let x = 0; x < W; x++) {
    const wx = x * invScale;
    xDrift[x] =
      (valueNoise2D(wx * 0.0042, 3.1, sDrift) * 2.6 +
        valueNoise2D(wx * 0.015, 7.9, sDrift ^ 0x5151) * 0.85) *
        4.0 +
      48.0;
    xBreakMod[x] = 0.72 + (valueNoise2D(wx * 0.0085, 5.2, sDrift ^ 0x9933) * 0.5 + 0.5) * 0.52;
  }

  const ribLutLen = 2048;
  const ribH = new Float32Array(ribLutLen);
  const ribDy = new Float32Array(ribLutLen);
  const sRib = splitmix32(seed ^ 0x99887766);
  for (let i = 0; i < ribLutLen; i++) {
    const t = i * 0.25;
    const warp = valueNoise2D(t * 0.036, 1.3, sRib) * 2.4;
    const ph = t * 0.31 + warp;
    const belly = Math.sin(ph) + 0.24 * Math.sin(ph * 2.0 - 0.55);
    const microChatter =
      Math.sin(t * 1.15 + warp * 1.8) * 0.16 + valueNoise2D(t * 0.22, 4.7, sRib ^ 0x33) * 0.22;
    ribH[i] = belly * 0.72 + microChatter;
  }
  for (let i = 0; i < ribLutLen; i++) {
    const p = ribH[i > 0 ? i - 1 : 0] ?? 0;
    const n = ribH[i < ribLutLen - 1 ? i + 1 : ribLutLen - 1] ?? 0;
    ribDy[i] = (n - p) * 2.2;
  }

  const uOffset = isSwatch ? 0.15 : 0.0;
  const uSpan = isSwatch ? 0.35 : 1.0;
  const { rowL, rowS } = buildScanlineLight(W, rigL, rigS, uOffset, uSpan);
  const invH = 1 / Math.max(1, H - 1);
  const lTurn = Math.max(26, 115 * grainScale);
  const aT = Math.exp(-1 / lTurn);
  const gT = Math.sqrt(3 * (1 - aT * aT));
  const yScale4 = invScale * 4.0;
  let dith = splitmix32(seed ^ 0x19283746) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const yBase = y * yScale4;
    const vesselCurv255 = (0.55 + 0.45 * fastExpNeg(((v - 0.26) / 0.34) ** 2)) * 255;

    let s = splitmix32(seed ^ Math.imul(y + 19, 2654435761)) | 1;
    let strC = 0;
    for (let k = 0; k < 6; k++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      strC = aT * strC + gT * (((s << 16) >> 16) * 3.0517578125e-5);
    }

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      strC = aT * strC + gT * (((s << 16) >> 16) * 3.0517578125e-5);
      const strDy = (strC - (prevStrRow[x] ?? 0)) * 0.36;
      prevStrRow[x] = strC;

      const yThrown = yBase + (xDrift[x] ?? 0);
      const ri0 = yThrown < 0 ? 0 : yThrown >= ribLutLen - 2 ? ribLutLen - 2 : yThrown | 0;
      const rf = yThrown - ri0;

      const rH0 = ribH[ri0] ?? 0;
      const rNy0 = ribDy[ri0] ?? 0;
      const rH = rH0 + ((ribH[ri0 + 1] ?? rH0) - rH0) * rf;
      const rNy = rNy0 + ((ribDy[ri0 + 1] ?? rNy0) - rNy0) * rf;

      let tB = (rH + 0.85) * 0.5714;
      tB = tB <= 0 ? 0 : tB >= 1 ? 1 : tB * tB * (3 - 2 * tB);
      let bt = tB * (xBreakMod[x] ?? 1);
      if (bt > 1) bt = 1;

      let r = 205 + bt * 34;
      let g = 224 + bt * 18;
      let b = 213 + bt * 20;

      const sp = speckBuf[idx] ?? 0;
      if (sp > 0.02) {
        const k = sp > 1.2 ? 0.4 : sp * 0.34;
        r = r * (1 - k) + 154 * k;
        g = g * (1 - k) + 157 * k;
        b = b * (1 - k) + 141 * k;
      }

      const ny = rNy * 0.6 + strDy;
      const ribShade = 0.912 + (rowL[x] ?? 0) * 0.096 - ny * 0.056 + strC * 0.011;
      const shoulder = ny < 0.22 ? 0.22 - ny : 0;
      const ribSpec = (rowS[x] ?? 0) * (0.022 + shoulder * shoulder * 0.082) * vesselCurv255;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dRgb = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0024;

      const rF = r * ribShade + ribSpec + dRgb;
      const gF = g * ribShade + ribSpec + dRgb;
      const bF = b * ribShade + ribSpec * 0.988 + dRgb;

      const ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
      const gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
      const bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
      out32[idx] =
        ri * 54 + gi * 183 + bi * 19 < 43008
          ? liftLightSafe(ri, gi, bi, LIGHT_MIN_SAFE_Y, alphaShift, alphaByte)
          : isLE
            ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
            : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;
    }
  }

  if (showChamfer && !isSwatch) {
    applyLightMaterialTopBevel(
      out32,
      W,
      H,
      rigL,
      rigS,
      "ceramic-gloss",
      [245, 251, 247],
      alphaByte,
    );
  }
}

// ── Public Production Entry Point ───────────────────────────────────────────

export function renderDarkDaylightPbrIntoImageData(
  imageData: ImageData,
  finishId: DarkDaylightPbrFinishId,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;

  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const clampedDpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) ? opts.dpr : 2));
  const rawAlpha = Number.isFinite(opts.alphaByte) ? opts.alphaByte : 255;
  const alphaByte = Math.max(0, Math.min(255, Math.round(rawAlpha))) & 0xff;
  const showChamfer = Boolean(opts.showChamfer);
  const isSwatch = Boolean(opts.isSwatch);
  const heightCss =
    Number.isFinite(opts.heightCss) && opts.heightCss > 0 ? opts.heightCss : H / clampedDpr;
  const swatchRatio = Math.min(1, Math.max(0.72, heightCss / 66));
  const lightGrainScale = isSwatch ? 2.1 * swatchRatio * (clampedDpr * 0.5) : clampedDpr * 0.5;

  switch (finishId) {
    case "dark-oled":
      renderDarkOledPure(out32, W, H, isSwatch, showChamfer);
      if (alphaByte !== 255) stampAlphaByte(out32, alphaByte);
      break;
    case "dark-oled-e2":
      renderDarkOledCeramic(out32, W, H, isSwatch, showChamfer);
      if (alphaByte !== 255) stampAlphaByte(out32, alphaByte);
      break;
    case "dark-oled-e3":
      renderDarkOledSapphire(out32, W, H, isSwatch, showChamfer);
      if (alphaByte !== 255) stampAlphaByte(out32, alphaByte);
      break;
    case "kyoto-obsidian":
      renderKyotoSumiSilk(out32, W, H, isSwatch, showChamfer, clampedDpr);
      if (alphaByte !== 255) stampAlphaByte(out32, alphaByte);
      break;
    case "kyoto-obsidian-e2":
      renderKyotoKuroRaku(out32, W, H, isSwatch, showChamfer, clampedDpr);
      if (alphaByte !== 255) stampAlphaByte(out32, alphaByte);
      break;
    case "kyoto-obsidian-e3":
      renderKyotoUrushiKintsugi(out32, W, H, isSwatch, showChamfer, clampedDpr);
      if (alphaByte !== 255) stampAlphaByte(out32, alphaByte);
      break;
    case "warm-oled":
      renderCottonRagVellum(out32, W, H, isSwatch, showChamfer, lightGrainScale, alphaByte);
      break;
    case "warm-oled-e2":
      renderBisqueStoneware(out32, W, H, isSwatch, showChamfer, lightGrainScale, alphaByte);
      break;
    case "warm-oled-e3":
      renderHonedAlabaster(out32, W, H, isSwatch, showChamfer, lightGrainScale, alphaByte);
      break;
    case "botanical-porcelain":
      renderCeladonCraquelure(out32, W, H, isSwatch, showChamfer, lightGrainScale, alphaByte);
      break;
    case "botanical-porcelain-e2":
      renderJadeiteBisque(out32, W, H, isSwatch, showChamfer, lightGrainScale, alphaByte);
      break;
    case "botanical-porcelain-e3":
      renderWheelThrownCeladon(out32, W, H, isSwatch, showChamfer, lightGrainScale, alphaByte);
      break;
  }
}
