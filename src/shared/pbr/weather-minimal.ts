/**
 * Procedural PBR Weather & Minimalist Surface Synthesizer — Hover Bar v2.0 Production Engine
 *
 * Ports the 15 jury-selected winning finishes from converged Lab D (Weather & Optical Glass, R8)
 * and Lab E1 (Classic Minimalist & Polar Slate, R5):
 *   - Rainy Day (3): Storm-Mist Condensed Glass, Overcast Rain-Streak Glass, Harbor Fog Frosted Sea-Glass
 *   - Sunny Day (3): Golden-Hour Architectural Travertine, Sun-Bleached Coastal Quartz, Morning Skylight Prismatic Caustics
 *   - Classic Light (3): Precision Native Satin Polymer, Micro-Milled Anodized Pearl, Frosted Architectural Quartz Glass
 *   - Classic Dark (3): Soft-Touch Graphite Elastomer, Micro-Knurled Bead-Blasted Graphite, Honed Dark Basalt Matte Stone
 *   - Nord Frost (3): Bead-Blasted Anodized Polar Slate, Nordic Frosted Blue-Steel Grain, Arctic Slate & Glacier Quartz
 *
 * Strictly CSP & Trusted Types safe: pure HTML5 Canvas 2D typed-array pixel synthesis with zero
 * external assets, zero URI images, zero WebGL, and zero dynamic code execution.
 * 100% WCAG 2.1 AAA (>= 7.0:1 across entire bar text band), full glass-mode alphaByte support,
 * flat-depth showChamfer toggling, and miniature swatch framing.
 */

import type { PbrModuleRenderOpts } from "../types";

export type WeatherMinimalPbrFinishId =
  | "rainy-day"
  | "rainy-day-e2"
  | "rainy-day-e3"
  | "sunny-day"
  | "sunny-day-e2"
  | "sunny-day-e3"
  | "classic-light"
  | "classic-light-e2"
  | "classic-light-e3"
  | "classic-dark"
  | "classic-dark-e2"
  | "classic-dark-e3"
  | "nord-frost"
  | "nord-frost-e2"
  | "nord-frost-e3";

export const WEATHER_MINIMAL_PBR_IDS: ReadonlySet<string> = new Set<WeatherMinimalPbrFinishId>([
  "rainy-day",
  "rainy-day-e2",
  "rainy-day-e3",
  "sunny-day",
  "sunny-day-e2",
  "sunny-day-e3",
  "classic-light",
  "classic-light-e2",
  "classic-light-e3",
  "classic-dark",
  "classic-dark-e2",
  "classic-dark-e3",
  "nord-frost",
  "nord-frost-e2",
  "nord-frost-e3",
]);

type RgbTuple = readonly [r: number, g: number, b: number];

// ── Endianness & Fast 32-bit Pixel Packing ──────────────────────────────────

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

function packRgba32(r: number, g: number, b: number, a: number): number {
  if (IS_LITTLE_ENDIAN) {
    return ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
  }
  return ((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255);
}

function packRgb24(r: number, g: number, b: number): number {
  if (IS_LITTLE_ENDIAN) {
    return ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
  }
  return ((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8);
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

// ── Exact WCAG 2.1 Colorimetry LUTs ─────────────────────────────────────────

const SRGB_TO_LIN = new Float64Array(256);
const WR_LUT = new Float32Array(256);
const WG_LUT = new Float32Array(256);
const WB_LUT = new Float32Array(256);

for (let i = 0; i < 256; i++) {
  const c = i / 255;
  const lin = c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  SRGB_TO_LIN[i] = lin;
  WR_LUT[i] = 0.2126 * lin;
  WG_LUT[i] = 0.7152 * lin;
  WB_LUT[i] = 0.0722 * lin;
}

const WHITE_Y = 1.0;
const DARK_TEXT_Y = (WR_LUT[13] ?? 0) + (WG_LUT[17] ?? 0) + (WB_LUT[23] ?? 0); // #0d1117
const MAX_SAFE_DARK_Y = (WHITE_Y + 0.05) / 7.12 - 0.05; // CR >= 7.12:1
const MIN_SAFE_LIGHT_Y = 7.12 * (DARK_TEXT_Y + 0.05) - 0.05; // CR >= 7.12:1

function relativeLuminance8(r: number, g: number, b: number): number {
  return (
    0.2126 * (SRGB_TO_LIN[r] ?? 0) + 0.7152 * (SRGB_TO_LIN[g] ?? 0) + 0.0722 * (SRGB_TO_LIN[b] ?? 0)
  );
}

function hexToRgb(hex: string): RgbTuple {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampDarkExact(riIn: number, giIn: number, biIn: number, alphaShift: number): number {
  let ri = riIn;
  let gi = giIn;
  let bi = biIn;
  const y = (WR_LUT[ri] ?? 0) + (WG_LUT[gi] ?? 0) + (WB_LUT[bi] ?? 0);
  if (y > MAX_SAFE_DARK_Y) {
    const k = Math.sqrt(MAX_SAFE_DARK_Y / y) * 0.992;
    ri = (ri * k) | 0;
    gi = (gi * k) | 0;
    bi = (bi * k) | 0;
    while (
      (WR_LUT[ri] ?? 0) + (WG_LUT[gi] ?? 0) + (WB_LUT[bi] ?? 0) > MAX_SAFE_DARK_Y &&
      (ri | gi | bi) > 0
    ) {
      if (gi > 0) gi--;
      if (ri > 0 && (WR_LUT[ri] ?? 0) + (WG_LUT[gi] ?? 0) + (WB_LUT[bi] ?? 0) > MAX_SAFE_DARK_Y)
        ri--;
      if (bi > 0 && (WR_LUT[ri] ?? 0) + (WG_LUT[gi] ?? 0) + (WB_LUT[bi] ?? 0) > MAX_SAFE_DARK_Y)
        bi--;
    }
  }
  return IS_LITTLE_ENDIAN
    ? alphaShift | (bi << 16) | (gi << 8) | ri
    : (ri << 24) | (gi << 16) | (bi << 8) | (alphaShift >>> 24);
}

function clampLightExact(riIn: number, giIn: number, biIn: number, alphaShift: number): number {
  let ri = riIn;
  let gi = giIn;
  let bi = biIn;
  const y = (WR_LUT[ri] ?? 0) + (WG_LUT[gi] ?? 0) + (WB_LUT[bi] ?? 0);
  if (y < MIN_SAFE_LIGHT_Y) {
    const k = Math.sqrt(MIN_SAFE_LIGHT_Y / Math.max(y, 0.005)) * 1.008;
    ri = Math.min(255, Math.ceil(ri * k));
    gi = Math.min(255, Math.ceil(gi * k));
    bi = Math.min(255, Math.ceil(bi * k));
    while (
      (WR_LUT[ri] ?? 0) + (WG_LUT[gi] ?? 0) + (WB_LUT[bi] ?? 0) < MIN_SAFE_LIGHT_Y &&
      (ri < 255 || gi < 255 || bi < 255)
    ) {
      if (gi < 255) gi++;
      if (ri < 255) ri++;
      if (bi < 255 && (WR_LUT[ri] ?? 0) + (WG_LUT[gi] ?? 0) + (WB_LUT[bi] ?? 0) < MIN_SAFE_LIGHT_Y)
        bi++;
    }
  }
  return IS_LITTLE_ENDIAN
    ? alphaShift | (bi << 16) | (gi << 8) | ri
    : (ri << 24) | (gi << 16) | (bi << 8) | (alphaShift >>> 24);
}

// ── Shared Deterministic PRNG, Hashing, LUTs & Noise ────────────────────────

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

function periodicNoise2D(
  x: number,
  y: number,
  periodX: number,
  periodY: number,
  seed: number,
): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const mx = periodX - 1;
  const my = periodY - 1;
  const x0 = ix & mx;
  const x1 = (ix + 1) & mx;
  const y0 = iy & my;
  const y1 = (iy + 1) & my;
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);
  const ab = a + (b - a) * u;
  const cd = c + (d - c) * u;
  return (ab + (cd - ab) * v) * 2 - 1;
}

function fbm2D(x: number, y: number, seed: number, octaves = 2): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1.0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + o * 1013);
    norm += amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return sum / norm;
}

function ggxSoftbox(u: number, center: number, wL: number, wR: number): number {
  const d = u - center;
  const w = d < 0 ? wL : wR;
  const z = d / w;
  const z2 = z * z;
  return 1 / (1 + z2 * (1 + 0.42 * z2));
}

function ggxCauchySoftbox(u: number, center: number, wL: number, wR: number): number {
  const d = u - center;
  const w = d < 0 ? wL : wR;
  const z = d / w;
  const z2 = z * z;
  return 1 / (1 + z2 * (1 + 0.44 * z2));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = (x - e0) / (e1 - e0);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function clamp01(x: number): number {
  return x < 0 ? 0 : Math.min(x, 1);
}

function softCompressL(L: number): number {
  if (L > 0.88) {
    const e = L - 0.88;
    return 0.88 + 0.12 * (e / (e + 0.14));
  }
  if (L < 0.04) {
    const e = 0.04 - L;
    return 0.04 - 0.04 * (e / (e + 0.06));
  }
  return L;
}

function filmicSCurve(hdr: number, toePow = 1.56, knee = 0.28): number {
  const p = Math.max(0, hdr) ** toePow;
  return Math.min(1.0, (p / (p + knee)) * 1.21);
}

const SIN_N = 4096;
const SIN_MASK = SIN_N - 1;
const SIN_LUT = new Float32Array(SIN_N);
const COS_LUT = new Float32Array(SIN_N);
const RAD_TO_LUT = SIN_N / (Math.PI * 2);
for (let i = 0; i < SIN_N; i++) {
  const a = (i / SIN_N) * Math.PI * 2;
  SIN_LUT[i] = Math.sin(a);
  COS_LUT[i] = Math.cos(a);
}

function fastSin(rad: number): number {
  return SIN_LUT[((rad * RAD_TO_LUT) | 0) & SIN_MASK] ?? 0;
}

function fastCos(rad: number): number {
  return COS_LUT[((rad * RAD_TO_LUT) | 0) & SIN_MASK] ?? 0;
}

/** Exact 1024-step phase parity with Lab E1 using the shared 4096-entry table. */
function fastSin1024(rad: number): number {
  return SIN_LUT[(((rad * 162.97466172610083) | 0) & 1023) << 2] ?? 0;
}

const EXP_N = 512;
const EXP_MAX = 8.0;
const EXP_NEG_LUT = new Float32Array(EXP_N);
for (let i = 0; i < EXP_N; i++) {
  EXP_NEG_LUT[i] = Math.exp(-(i / (EXP_N - 1)) * EXP_MAX);
}
const EXP_SCALE = (EXP_N - 1) / EXP_MAX;

function fastExpNeg(x: number): number {
  if (x <= 0) return 1;
  if (x >= EXP_MAX) return 0;
  return EXP_NEG_LUT[(x * EXP_SCALE) | 0] ?? 0;
}

// Precomputed 256x256 deterministic white-noise grain & triangular dither LUTs (Lab D)
const GRAIN_TILE = new Float32Array(65536);
const DITH_TILE = new Float32Array(65536);
{
  let s = 0x20261228 | 1;
  for (let i = 0; i < 65536; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const u1 = ((s >>> 0) & 65535) * 1.52587890625e-5;
    const u2 = ((s >>> 16) & 65535) * 1.52587890625e-5;
    GRAIN_TILE[i] = u1 - 0.5;
    DITH_TILE[i] = (u1 - u2) * 0.52;
  }
}

// ── Reusable Module-Level Typed Scratch Buffers (Zero GC Churn) ─────────────

type WeatherPoolKey = "f1" | "f2" | "f3" | "c1" | "c2" | "c3" | "c4" | "c5" | "c6" | "rowRig";

const WEATHER_POOL: Record<WeatherPoolKey, Float32Array> = {
  f1: new Float32Array(0),
  f2: new Float32Array(0),
  f3: new Float32Array(0),
  c1: new Float32Array(0),
  c2: new Float32Array(0),
  c3: new Float32Array(0),
  c4: new Float32Array(0),
  c5: new Float32Array(0),
  c6: new Float32Array(0),
  rowRig: new Float32Array(0),
};

function ensureWeatherPool(key: WeatherPoolKey, size: number): Float32Array {
  if (WEATHER_POOL[key].length < size) {
    WEATHER_POOL[key] = new Float32Array(size);
  }
  return WEATHER_POOL[key];
}

const MINIMAL_SCRATCH = {
  size: 0,
  h1: new Float32Array(0),
  rowW: 0,
  rowBuf: new Float32Array(0),
  rowN1: new Float32Array(0),
  rowN2: new Float32Array(0),
  rowN3: new Float32Array(0),
  colBuf: new Float32Array(0),
};

function ensureH1(size: number): Float32Array {
  if (MINIMAL_SCRATCH.size < size) {
    MINIMAL_SCRATCH.h1 = new Float32Array(size);
    MINIMAL_SCRATCH.size = size;
  }
  return MINIMAL_SCRATCH.h1;
}

function ensureRows(w: number): {
  rowBuf: Float32Array;
  rowN1: Float32Array;
  rowN2: Float32Array;
  rowN3: Float32Array;
} {
  if (MINIMAL_SCRATCH.rowW < w) {
    MINIMAL_SCRATCH.rowBuf = new Float32Array(w);
    MINIMAL_SCRATCH.rowN1 = new Float32Array(w);
    MINIMAL_SCRATCH.rowN2 = new Float32Array(w);
    MINIMAL_SCRATCH.rowN3 = new Float32Array(w);
    MINIMAL_SCRATCH.rowW = w;
  }
  return MINIMAL_SCRATCH;
}

function ensureCol(h: number): Float32Array {
  if (MINIMAL_SCRATCH.colBuf.length < h) {
    MINIMAL_SCRATCH.colBuf = new Float32Array(h);
  }
  return MINIMAL_SCRATCH.colBuf;
}

// ============================================================================
// PART 1: LAB D WEATHER & OPTICAL GLASS (6 WINNERS)
// ============================================================================

interface FrostTile {
  readonly S: number;
  readonly MASK: number;
  readonly shade: Float32Array;
  readonly spark: Float32Array;
}

interface CausticTile {
  readonly S: number;
  readonly MASK: number;
  readonly caust: Float32Array;
}

interface QuartzTile {
  readonly S: number;
  readonly MASK: number;
  readonly facetDelta: Float32Array;
  readonly glint: Float32Array;
}

let FROST_TILE: FrostTile | null = null;
let CAUSTIC_TILE: CausticTile | null = null;
let QUARTZ_TILE: QuartzTile | null = null;

function getFrostTile(): FrostTile {
  if (FROST_TILE) return FROST_TILE;
  const S = 256;
  const MASK = 255;
  const h = new Float32Array(S * S);
  const rim = new Float32Array(S * S);
  const spark = new Float32Array(S * S);

  let rng = 0x5ea91a55 | 1;
  const rand = (): number => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) * 2.3283064365386963e-10;
  };

  const layers = [
    { count: 2500, rMin: 1.15, rMax: 2.2, amp: 0.58 },
    { count: 1050, rMin: 2.2, rMax: 3.9, amp: 0.84 },
    { count: 260, rMin: 3.8, rMax: 5.8, amp: 0.72 },
  ] as const;

  for (const ly of layers) {
    for (let i = 0; i < ly.count; i++) {
      const cx = rand() * S;
      const cy = rand() * S;
      const rx = ly.rMin + rand() * (ly.rMax - ly.rMin);
      const ry = rx * (0.7 + 0.58 * rand());
      const ang = rand() * Math.PI;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const depth = ly.amp * (0.58 + 0.42 * rand());
      const isSpark = rand() > 0.94 ? 0.55 + 0.45 * rand() : 0;

      const rad = Math.ceil(Math.max(rx, ry)) + 1;
      const ix0 = Math.floor(cx) - rad;
      const ix1 = Math.floor(cx) + rad;
      const iy0 = Math.floor(cy) - rad;
      const iy1 = Math.floor(cy) + rad;
      const invRx = 1 / rx;
      const invRy = 1 / ry;

      for (let py = iy0; py <= iy1; py++) {
        const dy = py - cy;
        const wy = (py & MASK) * S;
        for (let px = ix0; px <= ix1; px++) {
          const dx = px - cx;
          const u = (dx * ca + dy * sa) * invRx;
          const v = (-dx * sa + dy * ca) * invRy;
          const r2 = u * u + v * v;
          if (r2 >= 1.0) continue;
          const idx = wy + (px & MASK);
          const bowl = 1.0 - r2;
          h[idx] = (h[idx] ?? 0) - bowl * bowl * depth * 0.5;
          if (r2 > 0.52) {
            const rEdge = 1.0 - Math.abs(r2 - 0.78) * 4.5;
            if (rEdge > 0) {
              rim[idx] = (rim[idx] ?? 0) + rEdge * depth * 0.32;
            }
          }
          if (isSpark > 0 && r2 < 0.16) {
            const sp = (1 - r2 * 6.25) * isSpark;
            if (sp > (spark[idx] ?? 0)) spark[idx] = sp;
          }
        }
      }
    }
  }

  const shade = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const yU = ((y - 1) & MASK) * S;
    const yD = ((y + 1) & MASK) * S;
    const row = y * S;
    for (let x = 0; x < S; x++) {
      const xL = (x - 1) & MASK;
      const xR = (x + 1) & MASK;
      const gx = (h[row + xR] ?? 0) - (h[row + xL] ?? 0);
      const gy = (h[yD + x] ?? 0) - (h[yU + x] ?? 0);
      const velvet = (rand() - 0.5) * 0.32;
      shade[row + x] = (-gy * 1.1 - gx * 0.5) * 1.75 + (rim[row + x] ?? 0) * 0.52 + velvet;
    }
  }

  FROST_TILE = { S, MASK, shade, spark };
  return FROST_TILE;
}

function getCausticTile(): CausticTile {
  if (CAUSTIC_TILE) return CAUSTIC_TILE;
  const S = 256;
  const MASK = 255;
  const phi = new Float32Array(S * S);
  const caust = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const row = y * S;
    for (let x = 0; x < S; x++) {
      const u1 = x * 0.03125;
      const v1 = y * 0.03125;
      const w1 = periodicNoise2D(u1, v1, 8, 8, 0x112233);
      const w2 = periodicNoise2D(u1 + 2.7, v1 + 5.1, 8, 8, 0x445566);

      const p1 = periodicNoise2D(x * 0.03125 + w1 * 1.15, y * 0.0625 + w2 * 1.05, 8, 16, 0x778899);
      const p2 = periodicNoise2D(x * 0.0625 - w2 * 0.85, y * 0.03125 + w1 * 0.95, 16, 8, 0xaabbcc);
      const p3 = periodicNoise2D(x * 0.0625 + w1 * 0.5, y * 0.0625 - w2 * 0.5, 16, 16, 0xddeeff);
      phi[row + x] = p1 * 0.58 + p2 * 0.42 + p3 * 0.22;
    }
  }

  const K = 3;
  for (let y = 0; y < S; y++) {
    const row = y * S;
    const rU = ((y - K) & MASK) * S;
    const rD = ((y + K) & MASK) * S;
    for (let x = 0; x < S; x++) {
      const xL = (x - K) & MASK;
      const xR = (x + K) & MASK;
      const c = phi[row + x] ?? 0;
      const dxx = (phi[row + xL] ?? 0) - 2 * c + (phi[row + xR] ?? 0);
      const dyy = (phi[rU + x] ?? 0) - 2 * c + (phi[rD + x] ?? 0);
      const dxy =
        0.25 *
        ((phi[rD + xR] ?? 0) - (phi[rD + xL] ?? 0) - (phi[rU + xR] ?? 0) + (phi[rU + xL] ?? 0));
      const tr = -(dxx + dyy);
      const diff = dxx - dyy;
      const ridge = Math.max(0, (tr + Math.sqrt(diff * diff + 4 * dxy * dxy)) * 0.5);
      const trough = Math.max(0, -tr * 0.5);
      const raw = ridge * 3.85;
      const sharp = raw * raw * 0.9 + raw * 0.55;
      caust[row + x] = clamp01(0.3 + sharp - trough * 1.08);
    }
  }

  CAUSTIC_TILE = { S, MASK, caust };
  return CAUSTIC_TILE;
}

function getQuartzTile(): QuartzTile {
  if (QUARTZ_TILE) return QUARTZ_TILE;
  const S = 256;
  const MASK = 255;

  const NUM_PTS = 520;
  const ptsX = new Float32Array(NUM_PTS);
  const ptsY = new Float32Array(NUM_PTS);
  const ptsTone = new Float32Array(NUM_PTS);
  const ptsSpark = new Float32Array(NUM_PTS);
  const ptsSlopeX = new Float32Array(NUM_PTS);
  const ptsSlopeY = new Float32Array(NUM_PTS);

  let rng = 0x90a27c11 | 1;
  const rand = (): number => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) * 2.3283064365386963e-10;
  };

  const B = 16;
  const bins: number[][] = Array.from({ length: B * B }, () => []);
  let placed = 0;
  for (let tries = 0; tries < 3400 && placed < NUM_PTS; tries++) {
    const x = rand() * S;
    const y = rand() * S;
    const bx = (x >>> 4) & 15;
    const by = (y >>> 4) & 15;
    let tooClose = false;
    for (let oy = -1; oy <= 1 && !tooClose; oy++) {
      const nby = (by + oy) & 15;
      for (let ox = -1; ox <= 1; ox++) {
        const arr = bins[nby * B + ((bx + ox) & 15)];
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const id = arr[k] ?? 0;
          let dx = x - (ptsX[id] ?? 0);
          let dy = y - (ptsY[id] ?? 0);
          if (dx > 128) dx -= 256;
          else if (dx < -128) dx += 256;
          if (dy > 128) dy -= 256;
          else if (dy < -128) dy += 256;
          if (dx * dx + dy * dy < 48) {
            tooClose = true;
            break;
          }
        }
      }
    }
    if (tooClose) continue;
    ptsX[placed] = x;
    ptsY[placed] = y;
    ptsTone[placed] = rand() - 0.5;
    ptsSpark[placed] = rand() > 0.84 ? 0.55 + 0.45 * rand() : 0;
    ptsSlopeX[placed] = (rand() - 0.5) * 0.16;
    ptsSlopeY[placed] = (rand() - 0.5) * 0.16;
    bins[by * B + bx]?.push(placed);
    placed++;
  }

  const rawFacet = new Float32Array(S * S);
  const rawGlint = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const by = (y >>> 4) & 15;
    const row = y * S;
    for (let x = 0; x < S; x++) {
      const bx = (x >>> 4) & 15;
      const wx = x + fastSin(y * 0.172 + x * 0.049) * 1.3;
      const wy = y + fastCos(x * 0.172 - y * 0.049) * 1.3;

      let d1 = 1e9;
      let d2 = 1e9;
      let bestId = 0;
      let bestDx = 0;
      let bestDy = 0;

      for (let oy = -1; oy <= 1; oy++) {
        const nby = (by + oy) & 15;
        for (let ox = -1; ox <= 1; ox++) {
          const arr = bins[nby * B + ((bx + ox) & 15)];
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const id = arr[k] ?? 0;
            let dx = (ptsX[id] ?? 0) - wx;
            let dy = (ptsY[id] ?? 0) - wy;
            if (dx > 128) dx -= 256;
            else if (dx < -128) dx += 256;
            if (dy > 128) dy -= 256;
            else if (dy < -128) dy += 256;
            const d = dx * dx + dy * dy;
            if (d < d1) {
              d2 = d1;
              d1 = d;
              bestId = id;
              bestDx = dx;
              bestDy = dy;
            } else if (d < d2) {
              d2 = d;
            }
          }
        }
      }

      const sd1 = Math.sqrt(d1);
      const sd2 = Math.sqrt(d2);
      const edgeDist = sd2 - sd1;
      const seam = edgeDist < 1.35 ? (1 - edgeDist / 1.35) * (1 - edgeDist / 1.35) : 0;
      const idx = row + x;
      rawFacet[idx] =
        ((ptsTone[bestId] ?? 0) * 0.85 +
          (bestDx * (ptsSlopeX[bestId] ?? 0) + bestDy * (ptsSlopeY[bestId] ?? 0)) * 0.52 +
          (rand() - 0.5) * 0.14) *
          9.5 -
        seam * 5.2;

      const sp = ptsSpark[bestId] ?? 0;
      if (sp > 0) {
        if (d1 < 3.4) {
          const pin = 1.0 - d1 / 3.4;
          rawGlint[idx] = sp * pin * pin;
        } else if (edgeDist < 1.15 && bestDy < 0 && bestDx < 1.5) {
          rawGlint[idx] = sp * 0.72 * (1.0 - edgeDist / 1.15);
        }
      }
    }
  }

  const facetDelta = new Float32Array(S * S);
  const glint = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const row = y * S;
    const sy2 = ((y * 2 + 61) & MASK) * S;
    for (let x = 0; x < S; x++) {
      const idx1 = row + x;
      const idx2 = sy2 + ((x * 2 + 113) & MASK);
      facetDelta[idx1] = (rawFacet[idx1] ?? 0) * 0.68 + (rawFacet[idx2] ?? 0) * 0.32;
      const g1 = rawGlint[idx1] ?? 0;
      const g2 = (rawGlint[idx2] ?? 0) * 0.82;
      glint[idx1] = Math.max(g1, g2);
    }
  }

  QUARTZ_TILE = { S, MASK, facetDelta, glint };
  return QUARTZ_TILE;
}

const WEATHER_RIG_LUT_CACHE = new Map<string, Float32Array>();

function getWeatherRigLut(key: string, fn: (u: number) => number): Float32Array {
  let lut = WEATHER_RIG_LUT_CACHE.get(key);
  if (lut) return lut;
  lut = new Float32Array(512);
  for (let i = 0; i < 512; i++) {
    const u = -0.2 + (i / 511) * 1.4;
    lut[i] = fn(u);
  }
  WEATHER_RIG_LUT_CACHE.set(key, lut);
  return lut;
}

function sampleWeatherRig(lut: Float32Array, u: number): number {
  const idx = ((u + 0.2) * 365.0) | 0;
  return lut[idx < 0 ? 0 : Math.min(idx, 511)] ?? 0;
}

function fillRowRigPadded(
  lut: Float32Array,
  W: number,
  uOff: number,
  uSpan: number,
  pad: number,
): Float32Array {
  const arr = ensureWeatherPool("rowRig", W + pad * 2);
  const invW = 1 / Math.max(1, W - 1);
  for (let i = 0; i < W + pad * 2; i++) {
    const x = i - pad;
    const u = uOff + x * invW * uSpan;
    const rIdx = ((u + 0.2) * 365.0) | 0;
    arr[i] = lut[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
  }
  return arr;
}

interface WeatherBevelOpts {
  readonly isDark: boolean;
  readonly rimRGB?: RgbTuple;
  readonly specRGB: RgbTuple;
  readonly baseRGB: RgbTuple;
  readonly creaseRGB?: RgbTuple;
  readonly lightLut: Float32Array;
  readonly softFrosted?: boolean;
  readonly alphaByte: number;
}

function applyWeatherTopBevel(
  out32: Uint32Array,
  W: number,
  H: number,
  opts: WeatherBevelOpts,
): void {
  if (H < 12) return;
  const {
    isDark,
    rimRGB,
    specRGB,
    baseRGB,
    creaseRGB,
    lightLut,
    softFrosted = false,
    alphaByte,
  } = opts;

  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(24, W * 0.04);
  const compact = H < 56;

  if (!isDark) {
    const [rimR, rimG, rimB] = rimRGB ?? baseRGB;
    const [spR, spG, spB] = specRGB;
    const [bR, bG, bB] = baseRGB;
    const [crR, crG, crB] = creaseRGB ?? baseRGB;

    for (let x = 0; x < W; x++) {
      const u = x * invW;
      const L = sampleWeatherRig(lightLut, u);
      let cf = 1;
      if (x < cornerFadePx) cf = x / cornerFadePx;
      else if (x > W - 1 - cornerFadePx) cf = (W - 1 - x) / cornerFadePx;

      const p0 = out32[x] ?? 0;
      const a0 = (softFrosted ? 0.26 : 0.36) * cf;
      const i0 = 1 - a0;
      out32[x] = packRgba32(
        (unpackR(p0) * i0 + rimR * a0) | 0,
        (unpackG(p0) * i0 + rimG * a0) | 0,
        (unpackB(p0) * i0 + rimB * a0) | 0,
        alphaByte,
      );

      const spike = Math.min(1, (softFrosted ? 0.42 : 0.32) + Math.max(0, L) * 0.78);
      const chR = bR + (spR - bR) * spike;
      const chG = bG + (spG - bG) * spike;
      const chB = bB + (spB - bB) * spike;

      const a1 = (softFrosted ? 0.8 : 0.95) * cf;
      const i1 = 1 - a1;
      const p1 = out32[W + x] ?? 0;
      out32[W + x] = packRgba32(
        Math.min(255, (unpackR(p1) * i1 + chR * a1) | 0),
        Math.min(255, (unpackG(p1) * i1 + chG * a1) | 0),
        Math.min(255, (unpackB(p1) * i1 + chB * a1) | 0),
        alphaByte,
      );

      if (!compact) {
        const a2 = (softFrosted ? 0.56 : 0.6) * cf;
        const i2 = 1 - a2;
        const p2 = out32[2 * W + x] ?? 0;
        out32[2 * W + x] = packRgba32(
          Math.min(255, (unpackR(p2) * i2 + chR * a2) | 0),
          Math.min(255, (unpackG(p2) * i2 + chG * a2) | 0),
          Math.min(255, (unpackB(p2) * i2 + chB * a2) | 0),
          alphaByte,
        );
      }

      const creaseRow = compact ? 2 : 3;
      const a3 = (softFrosted ? 0.09 : 0.16) * cf;
      const i3 = 1 - a3;
      const p3 = out32[creaseRow * W + x] ?? 0;
      out32[creaseRow * W + x] = packRgba32(
        (unpackR(p3) * i3 + crR * a3) | 0,
        (unpackG(p3) * i3 + crG * a3) | 0,
        (unpackB(p3) * i3 + crB * a3) | 0,
        alphaByte,
      );
    }
    return;
  }

  const [spR, spG, spB] = specRGB;
  const [bR, bG, bB] = baseRGB;
  const alphas = compact
    ? softFrosted
      ? [0.6, 0.4]
      : [0.76, 0.48]
    : softFrosted
      ? [0.56, 0.72, 0.34]
      : [0.76, 0.92, 0.44];
  const creaseRow = compact ? 2 : 3;

  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const L = sampleWeatherRig(lightLut, u);
    let cf = 1;
    if (x < cornerFadePx) cf = x / cornerFadePx;
    else if (x > W - 1 - cornerFadePx) cf = (W - 1 - x) / cornerFadePx;

    const spike = Math.min(1, (softFrosted ? 0.24 : 0.16) + Math.max(0, L) * 0.88);
    const chR = bR + (spR - bR) * spike;
    const chG = bG + (spG - bG) * spike;
    const chB = bB + (spB - bB) * spike;

    for (let y = 0; y < alphas.length; y++) {
      const idx = y * W + x;
      const p = out32[idx] ?? 0;
      const a = (alphas[y] ?? 0) * cf;
      const invA = 1 - a;
      out32[idx] = packRgba32(
        Math.min(255, (unpackR(p) * invA + chR * a) | 0),
        Math.min(255, (unpackG(p) * invA + chG * a) | 0),
        Math.min(255, (unpackB(p) * invA + chB * a) | 0),
        alphaByte,
      );
    }

    const p3 = out32[creaseRow * W + x] ?? 0;
    const mul = 1 - (softFrosted ? 0.09 : 0.16) * cf;
    out32[creaseRow * W + x] = packRgba32(
      (unpackR(p3) * mul) | 0,
      (unpackG(p3) * mul) | 0,
      (unpackB(p3) * mul) | 0,
      alphaByte,
    );
  }
}

// ── Rainy Day Winners (Lab D R8) ────────────────────────────────────────────

interface RainDroplet {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly aspectY: number;
  readonly p2: number;
  readonly cosP2: number;
  readonly sinP2: number;
  readonly a2: number;
  readonly intensity: number;
  readonly trailLen: number;
}

const DROPLET_CACHE = new Map<string, RainDroplet[]>();

function getDropletsForSize(
  W: number,
  H: number,
  seed: number,
  isSwatch: boolean,
  scale: number,
): RainDroplet[] {
  const key = `${W}x${H}|${isSwatch ? 1 : 0}|${scale.toFixed(2)}`;
  const cached = DROPLET_CACHE.get(key);
  if (cached) return cached;

  let rng = splitmix32(seed ^ 0x9e3779b9) | 1;
  const rand = (): number => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) * 2.3283064365386963e-10;
  };

  const dScale = isSwatch ? scale * 1.38 : scale;
  const cellSp = Math.max(12, Math.round(18 * dScale));
  const spW = Math.ceil(W / cellSp) + 1;
  const spH = Math.ceil(H / cellSp) + 1;
  const spatial: number[][] = Array.from({ length: spW * spH }, () => []);
  const droplets: RainDroplet[] = [];

  function spawnLayer(
    cellX: number,
    cellY: number,
    prob: number,
    rMin: number,
    rMax: number,
    slumpAmt: number,
    intensity: number,
    allowTrail: boolean,
  ): void {
    const nx = Math.ceil(W / cellX);
    const ny = Math.ceil(H / cellY);
    for (let gy = 0; gy < ny; gy++) {
      for (let gx = 0; gx < nx; gx++) {
        if (rand() > prob) continue;
        const cx = (gx + 0.16 + 0.68 * rand()) * cellX;
        const cy = (gy + 0.16 + 0.68 * rand()) * cellY;
        const r = (rMin + rand() * (rMax - rMin)) * dScale;
        if (cy < 4 + r * 0.5 || cy > H - 2 - r * 0.5) continue;

        const sbx = Math.min(spW - 1, Math.max(0, (cx / cellSp) | 0));
        const sby = Math.min(spH - 1, Math.max(0, (cy / cellSp) | 0));
        let hit = false;
        for (let oy = -1; oy <= 1 && !hit; oy++) {
          const nyb = sby + oy;
          if (nyb < 0 || nyb >= spH) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nxb = sbx + ox;
            if (nxb < 0 || nxb >= spW) continue;
            const bucket = spatial[nyb * spW + nxb];
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const d = droplets[bucket[k] ?? 0];
              if (!d) continue;
              const dx = cx - d.cx;
              const dy = cy - d.cy;
              const minDist = (r + d.r) * 1.12;
              if (dx * dx + dy * dy < minDist * minDist) {
                hit = true;
                break;
              }
            }
          }
        }
        if (hit) continue;
        const idx = droplets.length;
        const hasTrail = allowTrail && rand() < 0.36 && cy > 14 * dScale;
        const p2 = rand() * Math.PI * 2;
        droplets.push({
          cx,
          cy,
          r,
          aspectY: 1.03 + slumpAmt * rand(),
          p2,
          cosP2: Math.cos(p2),
          sinP2: Math.sin(p2),
          a2: (0.028 + 0.042 * rand()) * (r > 3.2 ? 1 : 0),
          intensity,
          trailLen: hasTrail ? (15 + rand() * 28) * dScale : 0,
        });
        spatial[sby * spW + sbx]?.push(idx);
      }
    }
  }

  spawnLayer(108 * dScale, 36 * dScale, 0.58, 6.0, 9.8, 0.16, 1.0, true);
  spawnLayer(42 * dScale, 20 * dScale, 0.52, 2.9, 5.1, 0.1, 0.92, false);
  spawnLayer(16 * dScale, 11 * dScale, 0.5, 1.3, 2.4, 0.04, 0.82, false);

  if (DROPLET_CACHE.size > 12) DROPLET_CACHE.clear();
  DROPLET_CACHE.set(key, droplets);
  return droplets;
}

/**
 * rainy-day (Lab D rainy-day__c1): Storm-Mist Condensed Window Glass
 */
function renderRainyStormMistGlass(
  out32: Uint32Array,
  W: number,
  H: number,
  seed: number,
  isSwatch: boolean,
  scale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaShift: number,
): void {
  const N = W * H;
  const STEP = 8;
  const cw = Math.ceil(W / STEP) + 2;
  const ch = Math.ceil(H / STEP) + 2;
  const cloudGrid = ensureWeatherPool("c1", cw * ch);
  const mistGrid = ensureWeatherPool("c2", cw * ch);

  const rigLut = getWeatherRigLut(
    "rainy_c1_r5",
    (u) =>
      0.88 * ggxSoftbox(u, 0.3, 0.17, 0.25) +
      0.64 * ggxSoftbox(u, 0.74, 0.15, 0.21) +
      0.34 * ggxSoftbox(u, 0.06, 0.14, 0.17),
  );

  const sCloud = splitmix32(seed ^ 0x1a2b3c4d);
  const sMist = splitmix32(seed ^ 0x5e6f7a8b);
  const uOff = isSwatch ? 0.22 : 0.0;
  const uSpan = isSwatch ? 0.32 : 1.0;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP;
    const v = wy * invH;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP;
      const u = uOff + wx * invW * uSpan;
      const skySoft = sampleWeatherRig(rigLut, u);
      const cloudN = fbm2D((wx * 0.0022) / scale, (wy * 0.009) / scale, sCloud, 2);
      const skyGrad = 0.64 - 0.36 * v + 0.16 * cloudN;
      cloudGrid[row + cx] = clamp01(0.11 + skySoft * 0.42 + skyGrad * 0.36);

      const m1 = fbm2D((wx * 0.0048) / scale + 7.1, (wy * 0.015) / scale + 3.4, sMist, 2);
      const m2 = valueNoise2D((wx * 0.022) / scale, (wy * 0.028) / scale, sMist ^ 0x33);
      mistGrid[row + cx] = smoothstep(-0.35, 0.55, m1 * 0.78 + m2 * 0.28);
    }
  }

  const dropLight = ensureWeatherPool("f1", N);
  const dropDepl = ensureWeatherPool("f2", N);
  dropLight.fill(0, 0, N);
  dropDepl.fill(0, 0, N);

  const droplets = getDropletsForSize(W, H, seed, isSwatch, scale);

  for (let i = 0; i < droplets.length; i++) {
    const d = droplets[i];
    if (!d) continue;
    const rx = d.r;
    const ry = d.r * d.aspectY;
    const isTiny = rx < 2.6;

    if (d.trailLen > 0) {
      const yTop = Math.max(4, Math.floor(d.cy - d.trailLen));
      const yBot = Math.min(H - 1, Math.floor(d.cy - ry * 0.4));
      const tw = rx * 0.7;
      let tx = d.cx;
      for (let ty = yBot; ty >= yTop; ty--) {
        const prog = (yBot - ty) / Math.max(1, yBot - yTop);
        tx += (SIN_LUT[(((ty * 0.22 + d.p2) * RAD_TO_LUT) | 0) & SIN_MASK] ?? 0) * 0.18;
        const hw = tw * (1 - prog * 0.42);
        const invHw = 1 / Math.max(0.8, hw);
        const x0 = Math.max(0, Math.floor(tx - hw - 1));
        const x1 = Math.min(W - 1, Math.ceil(tx + hw + 1));
        const rowOff = ty * W;
        const fade = 1 - prog * 0.68;
        for (let px = x0; px <= x1; px++) {
          const adx = (px > tx ? px - tx : tx - px) * invHw;
          if (adx > 1.25) continue;
          const idx = rowOff + px;
          const tC = adx <= 0.65 ? 0 : (adx - 0.65) * 1.667;
          const clear = (1 - tC * tC * (3 - 2 * tC)) * fade;
          if (clear > (dropDepl[idx] ?? 0)) dropDepl[idx] = clear;
          if (adx > 0.62 && adx < 1.08) {
            const ae = adx > 0.85 ? adx - 0.85 : 0.85 - adx;
            dropLight[idx] = (dropLight[idx] ?? 0) + (1 - ae * 4.5) * 0.09 * fade;
          }
        }
      }
    }

    const rMult = isTiny ? 1.2 : 1.48;
    const x0 = Math.max(0, Math.floor(d.cx - rx * rMult - 1));
    const x1 = Math.min(W - 1, Math.ceil(d.cx + rx * rMult + 1));
    const y0 = Math.max(0, Math.floor(d.cy - ry * 1.25 - 1));
    const y1 = Math.min(H - 1, Math.ceil(d.cy + ry * (isTiny ? 1.32 : 1.54) + 1));
    const invRx = 1 / rx;
    const invRy = 1 / ry;
    const deplR2 = 1.48 * 1.48;
    const maxR2 = isTiny ? 1.45 * 1.45 : deplR2 * 1.12;
    const aaWidth = 1.1 / Math.max(1.2, rx);
    const invAa2 = 1 / (2 * aaWidth);
    const cosP2 = d.cosP2;
    const sinP2 = d.sinP2;
    const a2 = d.a2;
    const inten = d.intensity;
    const specGain = isTiny ? 1.35 : 1.25;

    for (let y = y0; y <= y1; y++) {
      const vNorm = (y - d.cy) * invRy;
      const slumpW = 1.0 + 0.09 * (vNorm < -1 ? -1 : Math.min(vNorm, 1));
      const invRxSlump = invRx / slumpW;
      const rowOff = y * W;

      for (let x = x0; x <= x1; x++) {
        const uNorm = (x - d.cx) * invRxSlump;
        const r2 = uNorm * uNorm + vNorm * vNorm;
        if (r2 > maxR2) continue;

        const idx = rowOff + x;
        const rRaw = Math.sqrt(r2);

        if (!isTiny && r2 < deplR2) {
          const tH = rRaw <= 0.95 ? 0 : (rRaw - 0.95) * 1.887;
          const halo = (1 - tH * tH * (3 - 2 * tH)) * 0.88;
          if (halo > (dropDepl[idx] ?? 0)) dropDepl[idx] = halo;
        }

        if (vNorm > 0.2 && rRaw > 0.86) {
          const shU = uNorm * 0.88 - 0.04;
          const shV = (vNorm - 0.34) * 1.15;
          const expArg = (shU * shU + shV * shV) * 2.2;
          if (expArg < EXP_MAX) {
            const tO = rRaw >= 1.06 ? 1 : (rRaw - 0.86) * 5.0;
            dropLight[idx] =
              (dropLight[idx] ?? 0) -
              (EXP_NEG_LUT[(expArg * EXP_SCALE) | 0] ?? 0) * tO * tO * (3 - 2 * tO) * 0.26 * inten;
          }
        }

        let rEff = rRaw;
        if (a2 > 0 && rRaw > 0.05) {
          const invR2 = 1 / r2;
          const cos2 = (uNorm * uNorm - vNorm * vNorm) * invR2;
          const sin2 = 2 * uNorm * vNorm * invR2;
          rEff /= 1.0 + a2 * (cos2 * cosP2 - sin2 * sinP2);
        }

        if (rEff >= 1.0 + aaWidth) continue;
        let cov = 1.0;
        if (rEff > 1.0 - aaWidth) {
          const tc = (rEff - (1.0 - aaWidth)) * invAa2;
          cov = 1.0 - tc * tc * (3 - 2 * tc);
        }

        const nx = uNorm * 0.88;
        const ny = vNorm * 0.88;
        const nr2 = nx * nx + ny * ny;
        const nz = nr2 >= 0.96 ? 0.2 : 1.0 - nr2 * (0.5 + 0.135 * nr2);

        let tDU = (0.28 - vNorm) * 0.98;
        tDU = tDU <= 0 ? 0 : tDU >= 1 ? 1 : tDU * tDU * (3 - 2 * tDU);
        let tDI = (0.99 - rEff) * 4.35;
        tDI = tDI <= 0 ? 0 : Math.min(tDI, 1);
        let delta = -0.32 * tDU * tDI;

        let lowerDir = (vNorm + uNorm * 0.14 - 0.24) * 1.5625;
        lowerDir = lowerDir <= 0 ? 0 : lowerDir >= 1 ? 1 : lowerDir * lowerDir * (3 - 2 * lowerDir);
        if (lowerDir > 0 && rEff > 0.56) {
          const a1 = rEff >= 0.82 ? 1 : (rEff - 0.56) * 3.846;
          const a2c = rEff <= 0.88 ? 1 : rEff >= 1.0 ? 0 : (1.0 - rEff) * 8.333;
          delta += lowerDir * a1 * a2c * 1.04;
        }

        const ndoth = nx * -0.24 + ny * -0.54 + nz * 0.807;
        if (ndoth > 0.89) {
          const s = (ndoth - 0.89) * 9.09;
          delta += s * s * s * specGain;
        } else if (ndoth > 0.75) {
          const s = (ndoth - 0.75) * 7.14;
          const s2 = s * s;
          delta += s2 * s2 * 0.22;
        }

        if (rEff > 0.68 && vNorm < -0.25) {
          let uRim = (-0.35 - (vNorm + uNorm * 0.25)) * 2.128;
          if (uRim > 0) {
            if (uRim > 1) uRim = 1;
            const rIn = rEff >= 0.86 ? 1 : (rEff - 0.68) * 5.556;
            const rOut = rEff <= 0.88 ? 1 : rEff >= 0.99 ? 0 : (0.99 - rEff) * 9.09;
            delta += uRim * rIn * rOut * 0.36;
          }
        }

        if (rEff > 0.82) {
          const tE = rEff >= 0.98 ? 1 : (rEff - 0.82) * 6.25;
          delta -= tE * (1.0 - lowerDir * 0.84) * 0.26;
        }

        dropLight[idx] = (dropLight[idx] ?? 0) + delta * cov * inten;
        if (cov > (dropDepl[idx] ?? 0)) dropDepl[idx] = cov;
      }
    }
  }

  const isLE = IS_LITTLE_ENDIAN;
  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const ify = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    const gRow = (y & 255) << 8;

    for (let bx = 0, cx0 = 0; bx < W; bx += 8, cx0++) {
      const clL = (cloudGrid[cR0 + cx0] ?? 0) * ify + (cloudGrid[cR1 + cx0] ?? 0) * fy;
      const dCl =
        ((cloudGrid[cR0 + cx0 + 1] ?? 0) * ify + (cloudGrid[cR1 + cx0 + 1] ?? 0) * fy - clL) *
        0.125;

      const mL = (mistGrid[cR0 + cx0] ?? 0) * ify + (mistGrid[cR1 + cx0] ?? 0) * fy;
      const dM =
        ((mistGrid[cR0 + cx0 + 1] ?? 0) * ify + (mistGrid[cR1 + cx0 + 1] ?? 0) * fy - mL) * 0.125;

      let cloud = clL;
      let mistMacro = mL;
      const xEnd = Math.min(bx + 8, W);

      for (let x = bx; x < xEnd; x++) {
        const idx = rowOff + x;
        const gIdx = gRow | (x & 255);
        const microGrain = GRAIN_TILE[gIdx] ?? 0;
        const d = DITH_TILE[gIdx] ?? 0;

        const depl = dropDepl[idx] ?? 0;
        const dL = dropLight[idx] ?? 0;
        let mist = 0.16 + 0.84 * mistMacro;
        if (depl !== 0) mist *= 1 - depl * 0.92;

        let r = 15 + cloud * 31 + mist * (8.5 + microGrain * 5.8) + d;
        let g = 21 + cloud * 39 + mist * (10.5 + microGrain * 6.6) + d;
        let b = 29 + cloud * 51 + mist * (13.2 + microGrain * 7.8) + d;

        if (dL !== 0) {
          if (dL > 0) {
            const gain = dL * (0.78 + 0.54 * cloud);
            r += gain * 52;
            g += gain * 64;
            b += gain * 92;
          } else {
            const dark = dL < -0.5 ? 0.55 : 1 + dL * 0.9;
            r *= dark;
            g *= dark;
            b *= dark;
          }
        }

        const ri = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
        const gi = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
        const bi = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
        if (gi > 82 || ri > 74 || bi > 112) {
          out32[idx] = clampDarkExact(ri, gi, bi, alphaShift);
        } else {
          out32[idx] = isLE
            ? alphaShift | (bi << 16) | (gi << 8) | ri
            : (ri << 24) | (gi << 16) | (bi << 8) | (alphaShift >>> 24);
        }

        cloud += dCl;
        mistMacro += dM;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyWeatherTopBevel(out32, W, H, {
      isDark: true,
      specRGB: [182, 210, 240],
      baseRGB: [40, 54, 72],
      lightLut: rigLut,
      alphaByte,
    });
  }
}

/**
 * rainy-day-e2 (Lab D rainy-day__c3): Overcast Rain-Streak Glass
 */
function renderRainyStreakGlass(
  out32: Uint32Array,
  W: number,
  H: number,
  seed: number,
  isSwatch: boolean,
  scale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaShift: number,
): void {
  const N = W * H;
  const streakNx = ensureWeatherPool("f1", N);
  const streakClear = ensureWeatherPool("f2", N);
  const streakSpec = ensureWeatherPool("f3", N);
  streakNx.fill(0, 0, N);
  streakClear.fill(0, 0, N);
  streakSpec.fill(0, 0, N);

  let rng = splitmix32(seed ^ 0x61c88647) | 1;
  const rand = (): number => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) * 2.3283064365386963e-10;
  };

  const dScale = isSwatch ? scale * 1.32 : scale;
  const windSlope = 0.19;

  function stampTrailDrop(cx: number, cy: number, r: number, str: number): void {
    const ry = r * 1.16;
    const x0 = Math.max(0, Math.floor(cx - r - 2));
    const x1 = Math.min(W - 1, Math.ceil(cx + r + 2));
    const y0 = Math.max(0, Math.floor(cy - ry - 2));
    const y1 = Math.min(H - 1, Math.ceil(cy + ry + 2));
    const invR = 1 / r;
    const invRy = 1 / ry;
    for (let py = y0; py <= y1; py++) {
      const vn = (py - cy) * invRy;
      const rowOff = py * W;
      for (let px = x0; px <= x1; px++) {
        const un = (px - cx) * invR;
        const dist = Math.sqrt(un * un + vn * vn);
        if (dist > 1.15) continue;
        const cov = 1 - smoothstep(0.8, 1.15, dist);
        const idx = rowOff + px;
        const lowerC =
          smoothstep(0.2, 0.85, vn) *
          smoothstep(0.45, 0.84, dist) *
          (1 - smoothstep(0.86, 1.0, dist)) *
          0.98;
        const upperS =
          smoothstep(-0.22, -0.78, vn + un * 0.35) * (1 - smoothstep(0.62, 0.96, dist)) * 0.85;
        const darkU = smoothstep(0.18, -0.68, vn) * (1 - smoothstep(0.65, 0.95, dist)) * -0.28;
        streakSpec[idx] = (streakSpec[idx] ?? 0) + (lowerC + upperS + darkU) * cov * str;
        streakNx[idx] = (streakNx[idx] ?? 0) + un * 0.8 * cov;
        if (cov > (streakClear[idx] ?? 0)) streakClear[idx] = cov;
      }
    }
  }

  const numRivulets = isSwatch ? 9 : 32;
  for (let i = 0; i < numRivulets; i++) {
    const cluster = i / numRivulets + (rand() - 0.5) * 0.078;
    let x = cluster * (W + H * windSlope) - H * windSlope * 0.3;
    const yStart = rand() < 0.62 ? 0 : Math.floor(rand() * H * 0.38);
    const endsMid = rand() < 0.56;
    const yEnd = endsMid ? Math.min(H - 6, yStart + Math.floor((0.36 + 0.52 * rand()) * H)) : H - 1;
    const baseW = (1.3 + rand() * 1.9) * dScale;
    const str = 0.68 + 0.32 * rand();
    let vx = windSlope + (rand() - 0.5) * 0.06;
    const f1 = 0.09 + rand() * 0.11;
    const p1 = rand() * Math.PI * 2;
    const f2 = 0.21 + rand() * 0.15;
    const p2 = rand() * Math.PI * 2;

    for (let y = yStart; y <= yEnd; y++) {
      const targetVx = windSlope + 0.22 * fastSin(y * f1 + p1) + 0.1 * fastSin(y * f2 + p2);
      vx = vx * 0.84 + targetVx * 0.16;
      x += vx;

      const swell = 0.72 + 0.34 * fastSin(y * 0.26 + p2);
      const hw = baseW * swell;
      const x0 = Math.max(0, Math.floor(x - hw * 1.7 - 1));
      const x1 = Math.min(W - 1, Math.ceil(x + hw * 1.7 + 1));
      const rowOff = y * W;
      const topFade = y - yStart < 6 ? (y - yStart + 1) / 6 : 1.0;

      for (let px = x0; px <= x1; px++) {
        const dx = (px - x) / Math.max(0.75, hw);
        const adx = dx < 0 ? -dx : dx;
        if (adx >= 1.65) continue;
        const idx = rowOff + px;
        const clr = (1 - smoothstep(0.75, 1.65, adx)) * topFade;
        if (clr > (streakClear[idx] ?? 0)) streakClear[idx] = clr;

        if (adx < 1.12) {
          const cov = (1 - smoothstep(0.8, 1.12, adx)) * topFade;
          streakNx[idx] = (streakNx[idx] ?? 0) + dx * 0.88 * cov * str;
          const lEdge = fastExpNeg((dx + 0.58) * (dx + 0.58) * 10.5) * 0.86;
          const rEdge = fastExpNeg((dx - 0.6) * (dx - 0.6) * 11.5) * 0.56;
          const coreDark = fastExpNeg(dx * dx * 4.2) * -0.22;
          streakSpec[idx] = (streakSpec[idx] ?? 0) + (lEdge + rEdge + coreDark) * cov * str;
        }
      }

      if (y > yStart + 6 && y < yEnd - 8 && rand() < 0.045) {
        stampTrailDrop(x + (rand() - 0.5) * hw * 0.4, y, baseW * (0.95 + 0.35 * rand()), str * 0.9);
      }
    }

    if (endsMid && yEnd >= 0 && yEnd < H) {
      stampTrailDrop(x, yEnd, baseW * 1.65, str);
    }
  }

  if (H > 8) {
    const numMistBeads = isSwatch ? 24 : 110;
    for (let i = 0; i < numMistBeads; i++) {
      const bx = rand() * W;
      const by = 5 + rand() * (H - 8);
      const bxI = Math.min(W - 1, Math.max(0, bx | 0));
      const byI = Math.min(H - 1, Math.max(0, by | 0));
      if ((streakClear[byI * W + bxI] ?? 0) > 0.35) continue;
      stampTrailDrop(bx, by, (1.1 + rand() * 1.7) * dScale, 0.65);
    }
  }

  const bokeh = [
    { u: 0.2, v: 0.36, rx: 0.09, ry: 0.5, r: 16, g: 24, b: 38 },
    { u: 0.46, v: 0.34, rx: 0.12, ry: 0.6, r: 19, g: 27, b: 42 },
    { u: 0.74, v: 0.44, rx: 0.1, ry: 0.54, r: 16, g: 24, b: 38 },
    { u: 0.34, v: 0.54, rx: 0.036, ry: 0.36, r: 22, g: 18, b: 13 },
    { u: 0.58, v: 0.44, rx: 0.032, ry: 0.34, r: 19, g: 26, b: 37 },
    { u: 0.84, v: 0.52, rx: 0.034, ry: 0.36, r: 20, g: 16, b: 12 },
  ] as const;

  const STEP = 4;
  const cw = Math.ceil(W / STEP) + 2;
  const ch = Math.ceil(H / STEP) + 2;
  const bgR = ensureWeatherPool("c1", cw * ch);
  const bgG = ensureWeatherPool("c2", cw * ch);
  const bgB = ensureWeatherPool("c3", cw * ch);
  const sharpR = ensureWeatherPool("c4", cw * ch);
  const sharpG = ensureWeatherPool("c5", cw * ch);
  const sharpB = ensureWeatherPool("c6", cw * ch);

  const sMist = splitmix32(seed ^ 0x89abcdef);
  const uOff = isSwatch ? 0.22 : 0.0;
  const uSpan = isSwatch ? 0.36 : 1.0;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP;
    const v = wy * invH;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP;
      const u = uOff + wx * invW * uSpan;
      const cloud = fbm2D((wx * 0.0024) / scale, (wy * 0.01) / scale, sMist, 2);
      const sky = 0.21 + 0.29 * (1 - v) + 0.12 * cloud;

      let r = 11 + sky * 20;
      let g = 16 + sky * 26;
      let b = 23 + sky * 36;
      let sr = r;
      let sg = g;
      let sb = b;

      for (let k = 0; k < bokeh.length; k++) {
        const bk = bokeh[k];
        if (!bk) continue;
        const du = (u - bk.u) / bk.rx;
        const dv = (v - bk.v) / bk.ry;
        const d2 = du * du + dv * dv;
        if (d2 < 8.0) {
          const wSoft = 1 / (1 + d2 * 0.65 + d2 * d2 * 0.22);
          r += bk.r * wSoft * 0.88;
          g += bk.g * wSoft * 0.88;
          b += bk.b * wSoft * 0.88;
          const wSharp = d2 < 1.55 ? 1.0 - smoothstep(0.42, 1.55, d2) : 0;
          sr += bk.r * wSharp * 1.25;
          sg += bk.g * wSharp * 1.25;
          sb += bk.b * wSharp * 1.25;
        }
      }
      bgR[row + cx] = r;
      bgG[row + cx] = g;
      bgB[row + cx] = b;
      sharpR[row + cx] = sr;
      sharpG[row + cx] = sg;
      sharpB[row + cx] = sb;
    }
  }

  const rigLut = getWeatherRigLut(
    "rainy_c3_r5",
    (u) => 0.24 + 0.72 * ggxSoftbox(u, 0.46, 0.18, 0.24) + 0.5 * ggxSoftbox(u, 0.2, 0.14, 0.18),
  );
  const isLE = IS_LITTLE_ENDIAN;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const gy = y * 0.25;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const ify = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    const gRow = (y & 255) << 8;

    for (let bx = 0, cx0 = 0; bx < W; bx += 4, cx0++) {
      const rL = (bgR[cR0 + cx0] ?? 0) * ify + (bgR[cR1 + cx0] ?? 0) * fy;
      const gL = (bgG[cR0 + cx0] ?? 0) * ify + (bgG[cR1 + cx0] ?? 0) * fy;
      const bL = (bgB[cR0 + cx0] ?? 0) * ify + (bgB[cR1 + cx0] ?? 0) * fy;
      const dr = ((bgR[cR0 + cx0 + 1] ?? 0) * ify + (bgR[cR1 + cx0 + 1] ?? 0) * fy - rL) * 0.25;
      const dg = ((bgG[cR0 + cx0 + 1] ?? 0) * ify + (bgG[cR1 + cx0 + 1] ?? 0) * fy - gL) * 0.25;
      const db = ((bgB[cR0 + cx0 + 1] ?? 0) * ify + (bgB[cR1 + cx0 + 1] ?? 0) * fy - bL) * 0.25;

      let br = rL;
      let bg = gL;
      let bb = bL;
      const xEnd = Math.min(bx + 4, W);

      for (let x = bx; x < xEnd; x++) {
        const idx = rowOff + x;
        const clr = streakClear[idx] ?? 0;
        const gIdx = gRow | (x & 255);
        const grain = GRAIN_TILE[gIdx] ?? 0;
        const d = DITH_TILE[gIdx] ?? 0;

        let r = br;
        let g = bg;
        let b = bb;

        if (clr > 0.04) {
          const rx = x + (streakNx[idx] ?? 0) * 7.5;
          const rcx = rx < 0 ? 0 : rx * 0.25 >= cw - 2 ? cw - 2 : (rx * 0.25) | 0;
          const sr = (sharpR[cR0 + rcx] ?? 0) * ify + (sharpR[cR1 + rcx] ?? 0) * fy;
          const sg = (sharpG[cR0 + rcx] ?? 0) * ify + (sharpG[cR1 + rcx] ?? 0) * fy;
          const sb = (sharpB[cR0 + rcx] ?? 0) * ify + (sharpB[cR1 + rcx] ?? 0) * fy;
          const blend = clr * 0.74;
          r += (sr - r) * blend;
          g += (sg - g) * blend;
          b += (sb - b) * blend;
        }

        const mist = 1.0 - clr * 0.92;
        r += mist * (6.2 + grain * 4.6) - clr * 2.2 + d;
        g += mist * (7.8 + grain * 5.2) - clr * 2.8 + d;
        b += mist * (10.0 + grain * 6.2) - clr * 3.4 + d;

        const sc = streakSpec[idx] ?? 0;
        if (sc !== 0) {
          if (sc > 0) {
            r += sc * 46;
            g += sc * 56;
            b += sc * 70;
          } else {
            const dk = sc < -0.4 ? 0.66 : 1 + sc * 0.85;
            r *= dk;
            g *= dk;
            b *= dk;
          }
        }

        const ri = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
        const gi = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
        const bi = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
        if (gi > 82 || ri > 74 || bi > 112) {
          out32[idx] = clampDarkExact(ri, gi, bi, alphaShift);
        } else {
          out32[idx] = isLE
            ? alphaShift | (bi << 16) | (gi << 8) | ri
            : (ri << 24) | (gi << 16) | (bi << 8) | (alphaShift >>> 24);
        }

        br += dr;
        bg += dg;
        bb += db;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyWeatherTopBevel(out32, W, H, {
      isDark: true,
      specRGB: [178, 208, 240],
      baseRGB: [36, 50, 68],
      lightLut: rigLut,
      alphaByte,
    });
  }
}

/**
 * rainy-day-e3 (Lab D rainy-day__c4): Harbor Fog Frosted Sea-Glass
 */
function renderRainyHarborSeaGlass(
  out32: Uint32Array,
  W: number,
  H: number,
  seed: number,
  isSwatch: boolean,
  scale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaShift: number,
): void {
  const tile = getFrostTile();
  const tShade = tile.shade;
  const tSpark = tile.spark;
  const MASK = tile.MASK;

  const STEP = 4;
  const cw = Math.ceil(W / STEP) + 2;
  const ch = Math.ceil(H / STEP) + 2;
  const fogGrid = ensureWeatherPool("c1", cw * ch);
  const thickGrid = ensureWeatherPool("c2", cw * ch);
  const warpXGrid = ensureWeatherPool("c3", cw * ch);
  const warpYGrid = ensureWeatherPool("c4", cw * ch);

  const rigLut = getWeatherRigLut(
    "rainy_c4_r5",
    (u) =>
      1.08 * ggxSoftbox(u, 0.36, 0.18, 0.25) +
      0.74 * ggxSoftbox(u, 0.79, 0.16, 0.22) +
      0.22 * ggxSoftbox(u, 0.05, 0.13, 0.16),
  );

  const sFog = splitmix32(seed ^ 0x10203040);
  const sThick = splitmix32(seed ^ 0x50607080);
  const uOff = isSwatch ? 0.26 : 0.0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP;
    const v = wy * invH;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP;
      const u = uOff + wx * invW * uSpan;
      const soft = sampleWeatherRig(rigLut, u - (v - 0.5) * 0.055);
      const fogN = fbm2D((wx * 0.0022) / scale, (wy * 0.0085) / scale, sFog, 2);
      const vGlow = 0.62 - 0.38 * v;
      fogGrid[row + cx] = clamp01(0.03 + soft * 0.56 + vGlow * 0.28 + fogN * 0.15);

      const th = fbm2D((wx * 0.006) / scale + 4.2, (wy * 0.016) / scale + 1.9, sThick, 2);
      thickGrid[row + cx] = clamp01(0.5 + 0.48 * th);

      warpXGrid[row + cx] = th * 18.0;
      warpYGrid[row + cx] = fogN * 18.0;
    }
  }

  const tScale = isSwatch ? 1.0 : 1.25;
  const tScale2 = tScale * 1.73;
  const isLE = IS_LITTLE_ENDIAN;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const gy = y * 0.25;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const ify = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    const tyBase = y * tScale;
    const tyBase2 = y * tScale2 + 47;
    const gRow = (y & 255) << 8;

    for (let bx = 0, cx0 = 0; bx < W; bx += 4, cx0++) {
      const fL = (fogGrid[cR0 + cx0] ?? 0) * ify + (fogGrid[cR1 + cx0] ?? 0) * fy;
      const dF =
        ((fogGrid[cR0 + cx0 + 1] ?? 0) * ify + (fogGrid[cR1 + cx0 + 1] ?? 0) * fy - fL) * 0.25;

      const tL = (thickGrid[cR0 + cx0] ?? 0) * ify + (thickGrid[cR1 + cx0] ?? 0) * fy;
      const dT =
        ((thickGrid[cR0 + cx0 + 1] ?? 0) * ify + (thickGrid[cR1 + cx0 + 1] ?? 0) * fy - tL) * 0.25;

      const wxO = warpXGrid[cR0 + cx0] ?? 0;
      const wyO = warpYGrid[cR0 + cx0] ?? 0;
      const row1 = (((tyBase + wyO) | 0) & MASK) << 8;
      const row2 = (((tyBase2 + wxO) | 0) & MASK) << 8;
      const off2 = 91 - wyO;

      let fog = fL;
      let thick = tL;
      const xEnd = Math.min(bx + 4, W);

      for (let x = bx; x < xEnd; x++) {
        const idx1 = row1 + (((x * tScale + wxO) | 0) & MASK);
        const idx2 = row2 + (((x * tScale2 + off2) | 0) & MASK);
        const frostVal = (tShade[idx1] ?? 0) * 0.68 + (tShade[idx2] ?? 0) * 0.32;
        const sparkVal = tSpark[idx1] ?? 0;

        const micro = (frostVal * 0.22 + sparkVal * 0.32 * fog) * (0.55 + 0.68 * fog);
        const rawL = fog * (0.78 + 0.3 * thick) + micro;
        const L = rawL < 0 ? 0 : Math.min(rawL, 1);

        const d = DITH_TILE[gRow | (x & 255)] ?? 0;
        const r = 12 + L * 48 + (1 - thick) * 3.5 + d;
        const g = 21 + L * 61 + (1 - thick) * 5.2 + d;
        const b = 30 + L * 75 + thick * 5.2 + d;

        const ri = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
        const gi = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
        const bi = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
        if (gi > 82 || ri > 74 || bi > 112) {
          out32[rowOff + x] = clampDarkExact(ri, gi, bi, alphaShift);
        } else {
          out32[rowOff + x] = isLE
            ? alphaShift | (bi << 16) | (gi << 8) | ri
            : (ri << 24) | (gi << 16) | (bi << 8) | (alphaShift >>> 24);
        }

        fog += dF;
        thick += dT;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyWeatherTopBevel(out32, W, H, {
      isDark: true,
      softFrosted: true,
      specRGB: [176, 212, 236],
      baseRGB: [38, 56, 72],
      lightLut: rigLut,
      alphaByte,
    });
  }
}

// ── Sunny Day Winners (Lab D R8) ────────────────────────────────────────────

/**
 * sunny-day-e3 (Lab D sunny-day__c1): Morning Skylight Prismatic Caustics
 */
function renderSunnyPrismaticCaustics(
  out32: Uint32Array,
  W: number,
  H: number,
  seed: number,
  isSwatch: boolean,
  scale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaShift: number,
): void {
  const tile = getCausticTile();
  const cMap = tile.caust;
  const MASK = tile.MASK;

  const STEP = 4;
  const cw = Math.ceil(W / STEP) + 2;
  const ch = Math.ceil(H / STEP) + 2;
  const warpX = ensureWeatherPool("c1", cw * ch);
  const warpY = ensureWeatherPool("c2", cw * ch);

  const sW1 = splitmix32(seed ^ 0x11223344);
  const sW2 = splitmix32(seed ^ 0x55667788);
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP;
      warpX[row + cx] = valueNoise2D((wx * 0.0032) / scale, (wy * 0.011) / scale, sW1) * 18.0;
      warpY[row + cx] =
        valueNoise2D((wx * 0.0038) / scale + 7.2, (wy * 0.013) / scale + 3.1, sW2) * 16.0;
    }
  }

  const rigLut = getWeatherRigLut(
    "sunny_c1_r5",
    (u) =>
      0.98 * ggxSoftbox(u, 0.3, 0.13, 0.19) +
      0.82 * ggxSoftbox(u, 0.68, 0.12, 0.18) +
      0.46 * ggxSoftbox(u, 0.95, 0.1, 0.13) +
      0.16,
  );

  const uOff = isSwatch ? 0.22 : 0.0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const pad = Math.max(180, Math.ceil((0.06 * W) / uSpan) + 8);
  const rowRig = fillRowRigPadded(rigLut, W, uOff, uSpan, pad);
  const rigLen = W + pad * 2;
  const invH = 1 / Math.max(1, H - 1);

  const tScale = isSwatch ? 0.86 : 0.92;
  const cosA = 0.927 * tScale;
  const sinA = 0.375 * tScale;
  const cosFix1 = Math.round(cosA * 65536);
  const sinFix1 = Math.round(sinA * 1.25 * 65536);
  const cosFix2 = Math.round(cosA * 1.62 * 65536);
  const sinFix2 = Math.round(sinA * 1.85 * 65536);
  const dX = 2;
  const dY = 1;
  const isLE = IS_LITTLE_ENDIAN;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const gy = y * 0.25;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const ify = 1 - fy;
    const r0 = cy0 * cw;
    const r1 = r0 + cw;
    const beamShiftPx = pad - Math.round(((v - 0.5) * 0.115 * W) / uSpan);
    const ySin = y * sinA;
    const yCos = y * cosA * 1.45;
    const ySin2 = y * sinA * 1.62 + 83;
    const yCos2 = y * cosA * 1.45 * 1.62 + 41;
    const vFade = v * 4.0;
    const gRow = (y & 255) << 8;

    for (let bx = 0, cx0 = 0; bx < W; bx += 4, cx0++) {
      const wxL = (warpX[r0 + cx0] ?? 0) * ify + (warpX[r1 + cx0] ?? 0) * fy;
      const wyL = (warpY[r0 + cx0] ?? 0) * ify + (warpY[r1 + cx0] ?? 0) * fy;
      let tx1F = (bx * cosFix1 + (((ySin + wxL) * 65536) | 0)) | 0;
      let ty1F = ((((yCos + wyL) * 65536) | 0) - bx * sinFix1) | 0;
      let tx2F = (bx * cosFix2 + (((ySin2 - wyL * 0.6) * 65536) | 0)) | 0;
      let ty2F = ((((yCos2 + wxL * 0.6) * 65536) | 0) - bx * sinFix2) | 0;
      const xEnd = Math.min(bx + 4, W);

      for (let x = bx; x < xEnd; x++) {
        const rigP = x + beamShiftPx;
        const sunRaw = (rowRig[rigP < 0 ? 0 : rigP >= rigLen ? rigLen - 1 : rigP] ?? 0) * 0.8;
        const sunBeam = Math.min(sunRaw, 1);

        const tx = (tx1F >>> 16) & MASK;
        const ty = (ty1F >>> 16) & MASK;
        tx1F = (tx1F + cosFix1) | 0;
        ty1F = (ty1F - sinFix1) | 0;

        const cG = cMap[(ty << 8) | tx] ?? 0;
        const cR = cMap[(((ty - dY) & MASK) << 8) | ((tx - dX) & MASK)] ?? 0;
        const cB = cMap[(((ty + dY) & MASK) << 8) | ((tx + dX) & MASK)] ?? 0;

        const c2 = cMap[(((ty2F >>> 16) & MASK) << 8) | ((tx2F >>> 16) & MASK)] ?? 0;
        tx2F = (tx2F + cosFix2) | 0;
        ty2F = (ty2F - sinFix2) | 0;

        const cMix = cG * 0.76 + c2 * 0.24;
        const spine = cMix > 0.34 ? cMix - 0.34 : 0;
        const peak = (spine * spine * 1.32 + spine * 0.6) * (0.55 + 0.72 * sunBeam);
        const trough = cMix < 0.34 ? (0.34 - cMix) * 0.92 : 0;

        const dispMod = 0.5 + 0.68 * sunBeam;
        const dispR = (cR - cG) * 24 * dispMod;
        const dispB = (cB - cG) * 28 * dispMod;

        const gIdx = gRow | (x & 255);
        const micro = (GRAIN_TILE[gIdx] ?? 0) * 2.2 + (DITH_TILE[gIdx] ?? 0);

        const r = 236 + sunBeam * 16 - trough * 13 + peak * 30 + dispR - vFade + micro;
        const g = 225 + sunBeam * 20 - trough * 17 + peak * 36 - vFade * 1.1 + micro;
        const b = 199 + sunBeam * 24 - trough * 23 + peak * 47 + dispB - vFade * 1.3 + micro;

        const ri = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
        const gi = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
        const bi = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
        if (gi < 166 || ri < 166 || bi < 140) {
          out32[rowOff + x] = clampLightExact(ri, gi, bi, alphaShift);
        } else {
          out32[rowOff + x] = isLE
            ? alphaShift | (bi << 16) | (gi << 8) | ri
            : (ri << 24) | (gi << 16) | (bi << 8) | (alphaShift >>> 24);
        }
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyWeatherTopBevel(out32, W, H, {
      isDark: false,
      rimRGB: [186, 172, 140],
      specRGB: [255, 255, 250],
      baseRGB: [242, 232, 206],
      creaseRGB: [172, 156, 124],
      lightLut: rigLut,
      alphaByte,
    });
  }
}

/**
 * sunny-day-e2 (Lab D sunny-day__c2): Sun-Bleached Coastal Quartz
 */
function renderSunnyCoastalQuartz(
  out32: Uint32Array,
  W: number,
  H: number,
  seed: number,
  isSwatch: boolean,
  scale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaShift: number,
): void {
  const tile = getQuartzTile();
  const qFacet = tile.facetDelta;
  const qGlint = tile.glint;
  const MASK = tile.MASK;

  const STEP = 4;
  const cw = Math.ceil(W / STEP) + 2;
  const ch = Math.ceil(H / STEP) + 2;
  const cloudGrid = ensureWeatherPool("c1", cw * ch);
  const veinGrid = ensureWeatherPool("c2", cw * ch);
  const warpGrid = ensureWeatherPool("c3", cw * ch);

  const sCloud = splitmix32(seed ^ 0x22334455);
  const sVein = splitmix32(seed ^ 0x66778899);
  const sWarp = splitmix32(seed ^ 0xaabbccdd);
  const fScale = (isSwatch ? 1.15 : 1.0) / scale;

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP;
      const wX = fbm2D(wx * 0.0036 * fScale, wy * 0.013 * fScale, sWarp, 2);
      const wY = valueNoise2D(wx * 0.005 * fScale + 9.2, wy * 0.017 * fScale + 3.7, sWarp ^ 0x77);

      const cl = fbm2D(wx * 0.0068 * fScale + wX * 1.1, wy * 0.02 * fScale + wY * 0.9, sCloud, 2);
      cloudGrid[row + cx] = clamp01(0.5 + 0.48 * cl);

      const vn = fbm2D(
        (wx * 0.0044 + wy * 0.009) * fScale + wX * 1.65,
        (wy * 0.024 - wx * 0.0018) * fScale + wY * 1.35,
        sVein,
        2,
      );
      const av = vn < 0 ? -vn : vn;
      const v1 = Math.max(0, 1.0 - av * 9.0);
      const vHalo = Math.max(0, 1.0 - av * 3.5) * 0.24;
      veinGrid[row + cx] = v1 * v1 * 0.78 + vHalo;
      warpGrid[row + cx] = wX * 16.0;
    }
  }

  const rigLut = getWeatherRigLut(
    "sunny_c2_r5",
    (u) => 0.96 * ggxSoftbox(u, 0.4, 0.18, 0.25) + 0.7 * ggxSoftbox(u, 0.81, 0.15, 0.21) + 0.24,
  );

  const uOff = isSwatch ? 0.25 : 0.0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const pad = Math.max(80, Math.ceil((0.025 * W) / uSpan) + 8);
  const rowRig = fillRowRigPadded(rigLut, W, uOff, uSpan, pad);
  const rigLen = W + pad * 2;
  const invH = 1 / Math.max(1, H - 1);
  const tScale = isSwatch ? 1.0 : 1.25;
  const txStep = Math.round(tScale * 65536);
  const isLE = IS_LITTLE_ENDIAN;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const gy = y * 0.25;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const ify = 1 - fy;
    const r0 = cy0 * cw;
    const r1 = r0 + cw;
    const tyBase = y * tScale;
    const tiltShiftPx = pad - Math.round(((y * invH - 0.5) * 0.045 * W) / uSpan);
    const gRow = (y & 255) << 8;

    for (let bx = 0, cx0 = 0; bx < W; bx += 4, cx0++) {
      const cL = (cloudGrid[r0 + cx0] ?? 0) * ify + (cloudGrid[r1 + cx0] ?? 0) * fy;
      const dC =
        ((cloudGrid[r0 + cx0 + 1] ?? 0) * ify + (cloudGrid[r1 + cx0 + 1] ?? 0) * fy - cL) * 0.25;

      const vL = (veinGrid[r0 + cx0] ?? 0) * ify + (veinGrid[r1 + cx0] ?? 0) * fy;
      const dV =
        ((veinGrid[r0 + cx0 + 1] ?? 0) * ify + (veinGrid[r1 + cx0 + 1] ?? 0) * fy - vL) * 0.25;

      const wp = warpGrid[r0 + cx0] ?? 0;
      const row1 = (((tyBase + wp * 0.65) | 0) & MASK) << 8;
      let txFix = (bx * txStep + ((wp * 65536) | 0)) | 0;

      let cl = cL;
      let vein = vL;
      const xEnd = Math.min(bx + 4, W);

      for (let x = bx; x < xEnd; x++) {
        const idx1 = row1 | ((txFix >>> 16) & MASK);
        txFix = (txFix + txStep) | 0;

        const fDelta = qFacet[idx1] ?? 0;
        const glint = qGlint[idx1] ?? 0;
        const rigP = x + tiltShiftPx;
        const sunRaw = (rowRig[rigP < 0 ? 0 : rigP >= rigLen ? rigLen - 1 : rigP] ?? 0) * 0.78;
        const sunNorm = Math.min(sunRaw, 1);

        const spark = glint * (0.52 + 1.08 * sunNorm);
        const baseL = 0.26 + 0.48 * sunNorm + 0.26 * cl;
        const d = DITH_TILE[gRow | (x & 255)] ?? 0;

        const r = 236 + baseL * 18 + fDelta - vein * 16.5 + spark * 40 + d;
        const g = 227 + baseL * 21 + fDelta * 0.94 - vein * 23.5 + spark * 40 + d;
        const b = 205 + baseL * 26 + fDelta * 0.88 - vein * 33.0 + spark * 46 + d;

        const ri = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
        const gi = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
        const bi = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
        if (gi < 166 || ri < 166 || bi < 140) {
          out32[rowOff + x] = clampLightExact(ri, gi, bi, alphaShift);
        } else {
          out32[rowOff + x] = isLE
            ? alphaShift | (bi << 16) | (gi << 8) | ri
            : (ri << 24) | (gi << 16) | (bi << 8) | (alphaShift >>> 24);
        }

        cl += dC;
        vein += dV;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyWeatherTopBevel(out32, W, H, {
      isDark: false,
      rimRGB: [182, 170, 145],
      specRGB: [255, 255, 251],
      baseRGB: [240, 231, 209],
      creaseRGB: [172, 158, 132],
      lightLut: rigLut,
      alphaByte,
    });
  }
}

/**
 * sunny-day (Lab D sunny-day__c4): Golden-Hour Architectural Travertine
 */
function renderSunnyTravertine(
  out32: Uint32Array,
  W: number,
  H: number,
  seed: number,
  isSwatch: boolean,
  scale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaShift: number,
): void {
  const N = W * H;
  const poreLight = ensureWeatherPool("f1", N);
  poreLight.fill(0, 0, N);

  const STEP = 4;
  const cw = Math.ceil(W / STEP) + 2;
  const ch = Math.ceil(H / STEP) + 2;
  const strataTone = ensureWeatherPool("c1", cw * ch);
  const strataEdge = ensureWeatherPool("c2", cw * ch);

  const sWarp = splitmix32(seed ^ 0x55112233);
  const sBand = splitmix32(seed ^ 0x77334455);
  const fScale = (isSwatch ? 1.1 : 1.0) / scale;

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP;
      const undul = fbm2D(wx * 0.0026 * fScale, wy * 0.015 * fScale, sWarp, 2);
      const yBed = wy * 0.13 * fScale + undul * 2.5;

      const b1 =
        fastSin(yBed * 1.45) * 0.38 +
        fastSin(yBed * 3.4 + 1.1) * 0.28 +
        fastSin(yBed * 7.6 + 0.4) * 0.2;
      const bNoise = valueNoise2D(wx * 0.012 * fScale, yBed * 0.72, sBand);
      strataTone[row + cx] = clamp01(0.5 + b1 * 0.34 + bNoise * 0.26);
      strataEdge[row + cx] = b1 * 0.6 + bNoise * 0.3;
    }
  }

  let rng = splitmix32(seed ^ 0x41424344) | 1;
  const rand = (): number => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) * 2.3283064365386963e-10;
  };

  const dScale = isSwatch ? scale * 1.25 : scale;
  const numChains = Math.max(22, Math.round((isSwatch ? 30 : 108) * (W / (isSwatch ? 440 : 2360))));
  const minCy = H >= 10 ? 5 : 0;
  const maxCy = H >= 10 ? H - 4 : Math.max(0, H - 1);

  for (let c = 0; c < numChains; c++) {
    let cx = rand() * W;
    const seamBand = ((rand() * 5) | 0) * (H / 5.1) + 6 + (rand() - 0.5) * 8;
    let cy = Math.max(minCy, Math.min(maxCy, seamBand));
    const links = 2 + ((rand() * 3) | 0);

    for (let k = 0; k < links; k++) {
      const rx = (2.2 + rand() * 8.4) * dScale;
      const ry = (0.65 + rand() * 1.4) * dScale;
      const depth = 0.42 + 0.58 * rand();
      const tilt = (rand() - 0.5) * 0.045;
      const ph = rand() * 6.28;

      const x0 = Math.max(0, Math.floor(cx - rx * 1.12 - 1));
      const x1 = Math.min(W - 1, Math.ceil(cx + rx * 1.12 + 1));
      const y0 = Math.max(0, Math.floor(cy - ry * 1.25 - 1));
      const y1 = Math.min(H - 1, Math.ceil(cy + ry * 1.45 + 1));
      const invRx = 1 / rx;
      const invRy = 1 / ry;

      for (let y = y0; y <= y1; y++) {
        const rowOff = y * W;
        const gRow = (y & 255) << 8;
        for (let x = x0; x <= x1; x++) {
          const dx = (x - cx) * invRx;
          const dy = (y - cy - (x - cx) * tilt) * invRy;
          const rag =
            0.28 * (SIN_LUT[(((x * 0.68 + y * 1.45 + ph) * RAD_TO_LUT) | 0) & SIN_MASK] ?? 0) +
            0.2 * (GRAIN_TILE[gRow | ((x >> 1) & 255)] ?? 0);
          const r2 = dx * dx + dy * dy + rag * 0.44;
          if (r2 >= 1.18) continue;

          const idx = rowOff + x;
          if (r2 < 0.94) {
            const t = r2 <= 0.42 ? 0 : (r2 - 0.42) * 1.923;
            const pit = (1.0 - t * t * (3 - 2 * t)) * depth;
            const lipShade = dy < 0 ? -0.42 * -dy : 0.24 * dy;
            const val = -(pit * (0.95 - lipShade));
            if (val < (poreLight[idx] ?? 0)) poreLight[idx] = val;
          } else if (dy > 0.15) {
            const rim = (1.0 - (r2 - 0.94) * 4.167) * Math.min(dy, 1) * depth * 0.52;
            if (rim > (poreLight[idx] ?? 0)) poreLight[idx] = rim;
          }
        }
      }
      cx += rx * (1.7 + rand() * 1.4);
      cy = Math.max(minCy, Math.min(maxCy, cy + (rand() - 0.5) * 2.2));
      if (cx > W + 8) break;
    }
  }

  const rigLut = getWeatherRigLut(
    "sunny_c4_r6",
    (u) => 1.12 * ggxSoftbox(u, 0.3, 0.115, 0.185) + 0.78 * ggxSoftbox(u, 0.74, 0.11, 0.17) + 0.14,
  );

  const uOff = isSwatch ? 0.22 : 0.0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const pad = Math.max(220, Math.ceil((0.08 * W) / uSpan) + 8);
  const rowRig = fillRowRigPadded(rigLut, W, uOff, uSpan, pad);
  const rigLen = W + pad * 2;
  const invH = 1 / Math.max(1, H - 1);
  const isLE = IS_LITTLE_ENDIAN;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const gy = y * 0.25;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const ify = 1 - fy;
    const r0 = cy0 * cw;
    const r1 = r0 + cw;
    const diagShiftPx = pad - Math.round(((y * invH - 0.5) * 0.15 * W) / uSpan);
    const gRow = (y & 255) << 8;

    for (let bx = 0, cx0 = 0; bx < W; bx += 4, cx0++) {
      const sL = (strataTone[r0 + cx0] ?? 0) * ify + (strataTone[r1 + cx0] ?? 0) * fy;
      const dS =
        ((strataTone[r0 + cx0 + 1] ?? 0) * ify + (strataTone[r1 + cx0 + 1] ?? 0) * fy - sL) * 0.25;
      const stRel = ((strataEdge[r0 + cx0] ?? 0) - (strataEdge[r1 + cx0] ?? 0)) * 7.2;

      let st = sL;
      const xEnd = Math.min(bx + 4, W);

      for (let x = bx; x < xEnd; x++) {
        const idx = rowOff + x;
        const rigP = x + diagShiftPx;
        const sunRaw = (rowRig[rigP < 0 ? 0 : rigP >= rigLen ? rigLen - 1 : rigP] ?? 0) * 0.8;
        const sunNorm = Math.min(sunRaw, 1);

        const gIdx = gRow | (x & 255);
        const hN = GRAIN_TILE[gIdx] ?? 0;
        const tooth = hN * 5.6 + (DITH_TILE[gIdx] ?? 0);
        const calciteSpark = hN > 0.492 && sunNorm > 0.5 ? (hN - 0.492) * 1400 * sunNorm : 0;

        const pm = poreLight[idx] ?? 0;
        let r = 224 + st * 21 + sunNorm * 20 + stRel + tooth + calciteSpark;
        let g = 209 + st * 25 + sunNorm * 22 + stRel * 0.92 + tooth * 0.94 + calciteSpark;
        let b = 177 + st * 30 + sunNorm * 23 + stRel * 0.82 + tooth * 0.84 + calciteSpark * 0.9;

        if (pm !== 0) {
          if (pm < 0) {
            r += pm * 20.5;
            g += pm * 25.0;
            b += pm * 30.5;
          } else {
            const lift = pm * (14 + 14 * sunNorm);
            r += lift;
            g += lift * 0.95;
            b += lift * 0.85;
          }
        }

        const ri = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
        const gi = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
        const bi = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
        if (gi < 166 || ri < 166 || bi < 140) {
          out32[idx] = clampLightExact(ri, gi, bi, alphaShift);
        } else {
          out32[idx] = isLE
            ? alphaShift | (bi << 16) | (gi << 8) | ri
            : (ri << 24) | (gi << 16) | (bi << 8) | (alphaShift >>> 24);
        }

        st += dS;
      }
    }
  }

  if (showChamfer && !isSwatch) {
    applyWeatherTopBevel(out32, W, H, {
      isDark: false,
      rimRGB: [176, 158, 126],
      specRGB: [255, 253, 242],
      baseRGB: [236, 222, 192],
      creaseRGB: [160, 142, 110],
      lightLut: rigLut,
      alphaByte,
    });
  }
}

// ============================================================================
// PART 2: LAB E1 CLASSIC MINIMALIST & POLAR SLATE (9 WINNERS)
// ============================================================================

type MinimalProcess =
  | "satin-polymer"
  | "bead-blasted"
  | "frosted-quartz"
  | "micro-milled"
  | "micro-knurled"
  | "honed-basalt"
  | "frosted-directional"
  | "arctic-slate";

interface MinimalColorStops {
  readonly shadowRGB: RgbTuple;
  readonly midRGB: RgbTuple;
  readonly highRGB: RgbTuple;
  readonly glintRGB: RgbTuple;
}

interface MinimalBevelConfig {
  readonly style: "light-satin" | "light-ceramic" | "light-glass" | "dark-satin" | "dark-chamfer";
  readonly rimRGB?: RgbTuple;
  readonly darkRGB: RgbTuple;
  readonly brightRGB: RgbTuple;
  readonly creaseRGB?: RgbTuple;
  readonly rimAlpha?: number;
  readonly row0Alpha?: number;
  readonly row1Alpha?: number;
  readonly row2Alpha?: number;
  readonly creaseAlpha?: number;
  readonly baseSpec?: number;
  readonly specPow?: number;
  readonly specGain?: number;
}

interface MinimalLightRig {
  readonly x0: number;
  readonly wL0: number;
  readonly wR0: number;
  readonly a0: number;
  readonly coreW?: number;
  readonly coreA?: number;
  readonly x1: number;
  readonly wL1: number;
  readonly wR1: number;
  readonly a1: number;
  readonly x2?: number;
  readonly wL2?: number;
  readonly wR2?: number;
  readonly a2?: number;
  readonly negX?: number;
  readonly negW?: number;
  readonly negA?: number;
  readonly edgeBounce?: number;
  readonly ambient: number;
  readonly tiltDeg: number;
  readonly toePow: number;
  readonly knee: number;
}

interface MinimalParams {
  readonly cell1?: number;
  readonly depth1?: number;
  readonly cell2?: number;
  readonly depth2?: number;
  readonly normalGain?: number;
  readonly microContrast?: number;
  readonly fineTooth?: number;
  readonly velvetSheen?: number;
  readonly crownGain?: number;
  readonly crownCurve?: number;
  readonly rimSpecGain?: number;
  readonly cavityAO?: number;
  readonly sparkleGain?: number;
  readonly sparkleThresh?: number;
  readonly stepPitch?: number;
  readonly grooveContrast?: number;
  readonly knurlCell?: number;
  readonly knurlContrast?: number;
  readonly grooveAO?: number;
  readonly glintGain?: number;
  readonly lFine?: number;
  readonly lMed?: number;
  readonly wFine?: number;
  readonly wMed?: number;
  readonly scratchAmp?: number;
  readonly fineCount?: number;
  readonly medCount?: number;
  readonly normalY?: number;
  readonly frostWeight?: number;
  readonly bodyStrength?: number;
  readonly macroFloor: number;
  readonly macroSpan: number;
}

interface MinimalFinishConfig {
  readonly finishId: WeatherMinimalPbrFinishId;
  /** Exact converged Lab E1 source candidate ID used for deterministic seed parity. */
  readonly sourceId: string;
  readonly isDark: boolean;
  readonly textHex: string;
  readonly process: MinimalProcess;
  readonly stops: MinimalColorStops;
  readonly bevel: MinimalBevelConfig;
  readonly lightRig: MinimalLightRig;
  readonly params: MinimalParams;
}

interface ToroidalNormalTile {
  readonly tw: number;
  readonly th: number;
  readonly h: Float32Array;
  readonly nx: Float32Array;
  readonly ny: Float32Array;
}

interface DualPrimeTilePack {
  readonly tileA: ToroidalNormalTile;
  readonly tileB: ToroidalNormalTile;
}

interface KnurlTile {
  readonly tw: number;
  readonly th: number;
  readonly knx: Float32Array;
  readonly kny: Float32Array;
  readonly pyr: Float32Array;
  readonly crn: Float32Array;
}

interface MinimalRigLutPack {
  readonly light: Float32Array;
  readonly spec: Float32Array;
  readonly shaft: Float32Array;
  readonly rig: MinimalLightRig;
}

const COARSE_CACHE = new Map<string, Float32Array>();

function getCachedCoarseGrid(
  key: string,
  cW: number,
  cH: number,
  freqX: number,
  freqY: number,
  seed: number,
): Float32Array {
  const cached = COARSE_CACHE.get(key);
  if (cached && cached.length === cW * cH) return cached;
  const out = new Float32Array(cW * cH);
  for (let gy = 0; gy < cH; gy++) {
    const ny = gy * freqY;
    const rowOff = gy * cW;
    for (let gx = 0; gx < cW; gx++) {
      out[rowOff + gx] = valueNoise2D(gx * freqX, ny, seed);
    }
  }
  if (COARSE_CACHE.size > 48) COARSE_CACHE.clear();
  COARSE_CACHE.set(key, out);
  return out;
}

function upsampleCoarseRow4(
  grid: Float32Array,
  cW: number,
  cH: number,
  y: number,
  W: number,
  outRow: Float32Array,
): void {
  const gy = y * 0.25;
  const y0 = gy >= cH - 1 ? cH - 2 : gy | 0;
  const fy = gy - y0;
  const r0 = y0 * cW;
  const r1 = r0 + cW;

  let x = 0;
  const g00 = grid[r0] ?? 0;
  let vCurr = g00 + ((grid[r1] ?? 0) - g00) * fy;
  const maxGx = cW - 1;
  for (let gx = 0; gx < maxGx && x < W; gx++) {
    const nextIdx0 = r0 + gx + 1;
    const nextIdx1 = r1 + gx + 1;
    const g10 = grid[nextIdx0] ?? 0;
    const vNext = g10 + ((grid[nextIdx1] ?? 0) - g10) * fy;
    const dv = (vNext - vCurr) * 0.25;
    outRow[x] = vCurr;
    if (x + 1 < W) outRow[x + 1] = vCurr + dv;
    if (x + 2 < W) outRow[x + 2] = vCurr + dv * 2;
    if (x + 3 < W) outRow[x + 3] = vCurr + dv * 3;
    vCurr = vNext;
    x += 4;
  }
}

const MINIMAL_LUT_CACHE = new Map<string, Uint32Array>();

/** Builds a 512-entry AAA-clamped RGB LUT with alpha byte cleared for fast OR with alphaMask. */
function buildAaaLutRgb24(
  cacheKey: string,
  stops: MinimalColorStops,
  isDark: boolean,
  textHex: string,
  targetCR = 7.12,
): Uint32Array {
  const cached = MINIMAL_LUT_CACHE.get(cacheKey);
  if (cached) return cached;

  const [tR, tG, tB] = hexToRgb(textHex);
  const textY = relativeLuminance8(tR, tG, tB);
  const maxSafeYDark = Math.max(0.004, (textY + 0.05) / targetCR - 0.05);
  const minSafeYLight = Math.min(0.92, targetCR * (textY + 0.05) - 0.05);

  const [sR, sG, sB] = stops.shadowRGB;
  const [mR, mG, mB] = stops.midRGB;
  const [hR, hG, hB] = stops.highRGB;
  const [gR, gG, gB] = stops.glintRGB;

  const lut = new Uint32Array(512);
  for (let i = 0; i < 512; i++) {
    const t = i / 511;
    let r: number;
    let g: number;
    let b: number;
    if (t < 0.42) {
      const k = t / 0.42;
      const e = k * 0.86 + k * k * (3 - 2 * k) * 0.14;
      r = sR + (mR - sR) * e;
      g = sG + (mG - sG) * e;
      b = sB + (mB - sB) * e;
    } else if (t < 0.84) {
      const k = (t - 0.42) / 0.42;
      const e = k * 0.84 + k * k * (3 - 2 * k) * 0.16;
      r = mR + (hR - mR) * e;
      g = mG + (hG - mG) * e;
      b = mB + (hB - mB) * e;
    } else {
      const k = (t - 0.84) / 0.16;
      r = hR + (gR - hR) * k;
      g = hG + (gG - hG) * k;
      b = hB + (gB - hB) * k;
    }

    let ri = Math.max(0, Math.min(255, Math.round(r)));
    let gi = Math.max(0, Math.min(255, Math.round(g)));
    let bi = Math.max(0, Math.min(255, Math.round(b)));

    if (isDark) {
      while (relativeLuminance8(ri, gi, bi) > maxSafeYDark && (ri > 0 || gi > 0 || bi > 0)) {
        ri = Math.max(0, Math.floor(ri * 0.985));
        gi = Math.max(0, Math.floor(gi * 0.985));
        bi = Math.max(0, Math.floor(bi * 0.985));
      }
    } else {
      while (relativeLuminance8(ri, gi, bi) < minSafeYLight && (ri < 255 || gi < 255 || bi < 255)) {
        ri = Math.min(255, Math.ceil(ri + 1));
        gi = Math.min(255, Math.ceil(gi + 1));
        bi = Math.min(255, Math.ceil(bi + 1));
      }
    }

    lut[i] = packRgb24(ri, gi, bi);
  }

  MINIMAL_LUT_CACHE.set(cacheKey, lut);
  return lut;
}

const MINIMAL_RIG_CACHE = new Map<string, MinimalRigLutPack>();

function getMinimalRigLuts(id: string, rig: MinimalLightRig): MinimalRigLutPack {
  const cached = MINIMAL_RIG_CACHE.get(id);
  if (cached) return cached;

  const N = 512;
  const light = new Float32Array(N);
  const spec = new Float32Array(N);
  const shaft = new Float32Array(N);

  const toePow = rig.toePow;
  const knee = rig.knee;

  for (let i = 0; i < N; i++) {
    const u = -0.15 + (i / (N - 1)) * 1.3;
    const b0 = rig.a0 * ggxCauchySoftbox(u, rig.x0, rig.wL0, rig.wR0);
    const b1 = rig.a1 * ggxCauchySoftbox(u, rig.x1, rig.wL1, rig.wR1);
    const core =
      rig.coreA && rig.coreW
        ? rig.coreA * ggxCauchySoftbox(u, rig.x0, rig.coreW, rig.coreW * 1.18)
        : 0;
    const b2 =
      rig.a2 && rig.x2 !== undefined && rig.wL2 !== undefined && rig.wR2 !== undefined
        ? rig.a2 * ggxCauchySoftbox(u, rig.x2, rig.wL2, rig.wR2)
        : 0;
    const negFill =
      rig.negA && rig.negX !== undefined && rig.negW !== undefined
        ? rig.negA * ggxCauchySoftbox(u, rig.negX, rig.negW, rig.negW)
        : 0;
    const edgeBounce =
      (rig.edgeBounce ?? 0.05) * ggxCauchySoftbox(u, rig.x0 > 0.5 ? 0.03 : 0.97, 0.1, 0.1);
    const hdr = Math.max(0.01, rig.ambient + b0 + b1 + core + b2 + edgeBounce - negFill);
    light[i] = filmicSCurve(hdr, toePow, knee);

    const ds1 = (u - 0.3) * 19.2;
    const ds12 = ds1 * ds1;
    const s1 = 1 / (1 + ds12 * (1 + 1.8 * ds12));
    const ds2 = (u - 0.72) * 24.4;
    const ds22 = ds2 * ds2;
    const s2 = 1 / (1 + ds22 * (1 + 1.8 * ds22));
    shaft[i] = s1 * 0.18 + s2 * 0.13;
  }

  for (let i = 0; i < N; i++) {
    const lCurr = light[i] ?? 0;
    const peak = Math.max(0, (lCurr - 0.22) / 0.78);
    spec[i] = Math.min(1.25, 0.12 + peak * peak * 1.08);
  }

  const pair: MinimalRigLutPack = { light, spec, shaft, rig };
  MINIMAL_RIG_CACHE.set(id, pair);
  return pair;
}

function applyMinimalTopBevel(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  alphaByte: number,
  lightSampler: (u: number) => number,
): void {
  if (H < 12) return;
  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(20, W * 0.04);
  const compact = H < 56;
  const b = cfg.bevel;

  const [cR, cG, cB] = b.brightRGB;
  const [dR, dG, dB] = b.darkRGB;
  const [rimR, rimG, rimB] = b.rimRGB ?? b.darkRGB;
  const [crR, crG, crB] = b.creaseRGB ?? b.darkRGB;
  const isLightBevel = b.style.startsWith("light-");

  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const L = lightSampler(u);
    let cornerFade = 1;
    if (x < cornerFadePx) cornerFade = x / cornerFadePx;
    else if (x > W - 1 - cornerFadePx) cornerFade = (W - 1 - x) / cornerFadePx;

    const specSpike = Math.min(
      1,
      (b.baseSpec ?? 0.2) + Math.max(0, L) ** (b.specPow ?? 0.95) * (b.specGain ?? 0.88),
    );
    const chR = dR + (cR - dR) * specSpike;
    const chG = dG + (cG - dG) * specSpike;
    const chB = dB + (cB - dB) * specSpike;

    if (isLightBevel) {
      const a0 = (b.rimAlpha ?? 0.26) * cornerFade;
      const i0 = 1 - a0;
      const p0 = out32[x] ?? 0;
      out32[x] = packRgba32(
        (unpackR(p0) * i0 + rimR * a0) | 0,
        (unpackG(p0) * i0 + rimG * a0) | 0,
        (unpackB(p0) * i0 + rimB * a0) | 0,
        alphaByte,
      );

      const a1 = (b.row1Alpha ?? 0.92) * cornerFade;
      const i1 = 1 - a1;
      const p1 = out32[W + x] ?? 0;
      out32[W + x] = packRgba32(
        Math.min(255, (unpackR(p1) * i1 + chR * a1) | 0),
        Math.min(255, (unpackG(p1) * i1 + chG * a1) | 0),
        Math.min(255, (unpackB(p1) * i1 + chB * a1) | 0),
        alphaByte,
      );

      if (!compact && (b.row2Alpha ?? 0.5) > 0.01) {
        const a2 = (b.row2Alpha ?? 0.5) * cornerFade;
        const i2 = 1 - a2;
        const p2 = out32[2 * W + x] ?? 0;
        out32[2 * W + x] = packRgba32(
          Math.min(255, (unpackR(p2) * i2 + chR * a2) | 0),
          Math.min(255, (unpackG(p2) * i2 + chG * a2) | 0),
          Math.min(255, (unpackB(p2) * i2 + chB * a2) | 0),
          alphaByte,
        );
      }

      const creaseRow = compact ? 2 : 3;
      const a3 = (b.creaseAlpha ?? 0.14) * cornerFade;
      if (a3 > 0.005) {
        const i3 = 1 - a3;
        const p3 = out32[creaseRow * W + x] ?? 0;
        out32[creaseRow * W + x] = packRgba32(
          (unpackR(p3) * i3 + crR * a3) | 0,
          (unpackG(p3) * i3 + crG * a3) | 0,
          (unpackB(p3) * i3 + crB * a3) | 0,
          alphaByte,
        );
      }
    } else {
      const alphas = compact
        ? [b.row0Alpha ?? 0.78, b.row1Alpha ?? 0.45]
        : [b.row0Alpha ?? 0.76, b.row1Alpha ?? 0.92, b.row2Alpha ?? 0.38];

      for (let y = 0; y < alphas.length; y++) {
        const a = (alphas[y] ?? 0) * cornerFade;
        if (a <= 0.005) continue;
        const invA = 1 - a;
        const idx = y * W + x;
        const p = out32[idx] ?? 0;
        out32[idx] = packRgba32(
          Math.min(255, (unpackR(p) * invA + chR * a) | 0),
          Math.min(255, (unpackG(p) * invA + chG * a) | 0),
          Math.min(255, (unpackB(p) * invA + chB * a) | 0),
          alphaByte,
        );
      }

      const creaseRow = compact ? 2 : 3;
      const creaseMul = 1 - (b.creaseAlpha ?? 0.14) * cornerFade;
      if (creaseMul < 0.998) {
        const idx3 = creaseRow * W + x;
        const p3 = out32[idx3] ?? 0;
        out32[idx3] = packRgba32(
          (unpackR(p3) * creaseMul) | 0,
          (unpackG(p3) * creaseMul) | 0,
          (unpackB(p3) * creaseMul) | 0,
          alphaByte,
        );
      }
    }
  }
}

// ── Cached Dual-Prime Toroidal Micro-Geometry Packs ─────────────────────────

const BEAD_PACK_CACHE = new Map<string, DualPrimeTilePack>();

function buildToroidalBeadTile(
  tw: number,
  th: number,
  seed: number,
  cellSize: number,
  depth: number,
  subCell: number,
  subDepth: number,
): ToroidalNormalTile {
  const h = new Float32Array(tw * th);
  const nx = new Float32Array(tw * th);
  const ny = new Float32Array(tw * th);

  const stampLayer = (cs: number, amp: number, lSeed: number, useMin: boolean): void => {
    if (cs <= 0 || amp <= 0) return;
    const cols = Math.max(4, Math.round(tw / cs));
    const rows = Math.max(4, Math.round(th / cs));
    const sx = tw / cols;
    const sy = th / rows;
    const radBase = Math.min(sx, sy) * 0.84;

    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        let hs =
          (Math.imul(gx + 17, 374761393) +
            Math.imul(gy + 31, 668265263) +
            Math.imul(lSeed, 1442695041)) |
          0;
        hs = Math.imul(hs ^ (hs >>> 13), 1274126177);
        const u1 = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
        hs = Math.imul(hs ^ 0x9e3779b9, 1274126177);
        const u2 = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
        hs = Math.imul(hs ^ 0x85ebca6b, 1274126177);
        const u3 = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;

        const cx = (gx + 0.1 + 0.8 * u1) * sx;
        const cy = (gy + 0.1 + 0.8 * u2) * sy;
        const rad = radBase * (0.76 + 0.44 * u3);
        const invR2 = 1 / (rad * rad);
        const dAmp = amp * (0.68 + 0.54 * u3);

        const ix0 = Math.floor(cx - rad);
        const ix1 = Math.ceil(cx + rad);
        const iy0 = Math.floor(cy - rad);
        const iy1 = Math.ceil(cy + rad);

        for (let py = iy0; py <= iy1; py++) {
          const dy = py - cy;
          const dy2 = dy * dy;
          const wy = ((py % th) + th) % th;
          const rowOff = wy * tw;
          for (let px = ix0; px <= ix1; px++) {
            const dx = px - cx;
            const r2 = (dx * dx + dy2) * invR2;
            if (r2 < 1.0) {
              const wx = ((px % tw) + tw) % tw;
              const idx = rowOff + wx;
              const om = 1 - r2;
              const bowl = -(om * Math.sqrt(om)) * dAmp;
              if (useMin) {
                if (bowl < (h[idx] ?? 0)) h[idx] = bowl;
              } else {
                h[idx] = (h[idx] ?? 0) + bowl;
              }
            }
          }
        }
      }
    }
  };

  stampLayer(cellSize, depth, seed, true);
  stampLayer(subCell, subDepth, splitmix32(seed ^ 0x517cc1b7), false);

  for (let y = 0; y < th; y++) {
    const ym = y > 0 ? y - 1 : th - 1;
    const yp = y < th - 1 ? y + 1 : 0;
    const rowOff = y * tw;
    const rowM = ym * tw;
    const rowP = yp * tw;
    for (let x = 0; x < tw; x++) {
      const xm = x > 0 ? x - 1 : tw - 1;
      const xp = x < tw - 1 ? x + 1 : 0;
      nx[rowOff + x] = (h[rowOff + xp] ?? 0) - (h[rowOff + xm] ?? 0);
      ny[rowOff + x] = (h[rowP + x] ?? 0) - (h[rowM + x] ?? 0);
    }
  }
  return { tw, th, h, nx, ny };
}

function getDualPrimeBeadPack(
  key: string,
  seed: number,
  cell1: number,
  depth1: number,
  cell2: number,
  depth2: number,
): DualPrimeTilePack {
  const cached = BEAD_PACK_CACHE.get(key);
  if (cached) return cached;
  const tileA = buildToroidalBeadTile(251, 97, seed, cell1, depth1, cell2, depth2);
  const tileB = buildToroidalBeadTile(
    199,
    83,
    splitmix32(seed ^ 0x94d049bb),
    cell1 * 1.07,
    depth1 * 0.94,
    cell2 * 1.04,
    depth2 * 0.92,
  );
  const pack: DualPrimeTilePack = { tileA, tileB };
  if (BEAD_PACK_CACHE.size > 32) BEAD_PACK_CACHE.clear();
  BEAD_PACK_CACHE.set(key, pack);
  return pack;
}

const KNURL_TILE_CACHE = new Map<string, KnurlTile>();

function getCachedKnurlTile(key: string, seed: number, cell: number): KnurlTile {
  const cached = KNURL_TILE_CACHE.get(key);
  if (cached) return cached;

  const repsX = Math.max(24, Math.round(230 / cell));
  const repsY = Math.max(14, Math.round(92 / cell));
  const tw = Math.round(repsX * cell);
  const th = Math.round(repsY * cell);
  const invCellX = repsX / tw;
  const invCellY = repsY / th;

  const knxArr = new Float32Array(tw * th);
  const knyArr = new Float32Array(tw * th);
  const pyrArr = new Float32Array(tw * th);
  const crnArr = new Float32Array(tw * th);

  for (let y = 0; y < th; y++) {
    const rowOff = y * tw;
    for (let x = 0; x < tw; x++) {
      const uK = x * invCellX + y * invCellY;
      const vK = x * invCellX - y * invCellY + repsY + 8;
      const cellIdU = uK | 0;
      const cellIdV = vK | 0;
      const fu = uK - cellIdU;
      const fv = vK - cellIdV;

      const du = fu < 0.5 ? fu * 2 : (1 - fu) * 2;
      const dv = fv < 0.5 ? fv * 2 : (1 - fv) * 2;
      const su = fu < 0.5 ? 1 : -1;
      const sv = fv < 0.5 ? 1 : -1;

      const diff = du - dv;
      const blendV = diff > 0.14 ? 1 : diff < -0.14 ? 0 : (diff + 0.14) * 3.5714;
      const pyramidH = Math.min(du, dv);
      const slopeMask = pyramidH < 0.74 ? 1 : pyramidH > 0.88 ? 0 : (0.88 - pyramidH) * 7.1428;
      const crownMask = 1 - slopeMask;

      const cUWrap = ((cellIdU % repsX) + repsX) % repsX;
      const cVWrap = ((cellIdV % repsX) + repsX) % repsX;
      const cellVar = 0.84 + 0.32 * hash2D(cUWrap, cVWrap, seed);

      const idx = rowOff + x;
      knxArr[idx] = (su * (1 - blendV) + sv * blendV) * Math.SQRT1_2 * slopeMask * cellVar;
      knyArr[idx] = (su * (1 - blendV) - sv * blendV) * Math.SQRT1_2 * slopeMask * cellVar;
      pyrArr[idx] = pyramidH - 0.5;
      crnArr[idx] = crownMask * (0.72 + 0.56 * cellVar);
    }
  }

  const tile: KnurlTile = { tw, th, knx: knxArr, kny: knyArr, pyr: pyrArr, crn: crnArr };
  if (KNURL_TILE_CACHE.size > 16) KNURL_TILE_CACHE.clear();
  KNURL_TILE_CACHE.set(key, tile);
  return tile;
}

const PORE_PACK_CACHE = new Map<string, DualPrimeTilePack>();

function buildToroidalBasaltPoreTile(
  tw: number,
  th: number,
  seed: number,
  poreCount: number,
  scale: number,
): ToroidalNormalTile {
  const h = new Float32Array(tw * th);
  const nx = new Float32Array(tw * th);
  const ny = new Float32Array(tw * th);

  let sr = splitmix32(seed ^ 0x517cc1b7) | 1;
  for (let i = 0; i < tw * th; i++) {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    h[i] = ((sr >>> 0) * 2.3283064365386963e-10 - 0.5) * 0.14;
  }

  for (let i = 0; i < poreCount; i++) {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const cx = (sr >>> 0) * 2.3283064365386963e-10 * tw;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const cy = (sr >>> 0) * 2.3283064365386963e-10 * th;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uR = (sr >>> 0) * 2.3283064365386963e-10;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uA = (sr >>> 0) * 2.3283064365386963e-10;

    const rx = (0.72 + uR * uR * 2.05) * scale;
    const ry = rx * (0.44 + 0.48 * uA);
    const depth = 0.48 + 0.78 * uR;
    const invRx2 = 1 / (rx * rx);
    const invRy2 = 1 / (ry * ry);

    for (let py = Math.floor(cy - ry); py <= Math.ceil(cy + ry); py++) {
      const dy = py - cy;
      const dy2 = dy * dy * invRy2;
      const wy = ((py % th) + th) % th;
      const rowOff = wy * tw;
      for (let px = Math.floor(cx - rx); px <= Math.ceil(cx + rx); px++) {
        const dx = px - cx;
        const r2 = dx * dx * invRx2 + dy2;
        if (r2 < 1.0) {
          const wx = ((px % tw) + tw) % tw;
          const idx = rowOff + wx;
          const pit = -(1 - r2 * r2) * depth;
          if (pit < (h[idx] ?? 0)) h[idx] = pit;
        }
      }
    }
  }

  for (let y = 0; y < th; y++) {
    const ym = y > 0 ? y - 1 : th - 1;
    const yp = y < th - 1 ? y + 1 : 0;
    const rowOff = y * tw;
    const rowM = ym * tw;
    const rowP = yp * tw;
    for (let x = 0; x < tw; x++) {
      const xm = x > 0 ? x - 1 : tw - 1;
      const xp = x < tw - 1 ? x + 1 : 0;
      nx[rowOff + x] = (h[rowOff + xp] ?? 0) - (h[rowOff + xm] ?? 0);
      ny[rowOff + x] = (h[rowP + x] ?? 0) - (h[rowM + x] ?? 0);
    }
  }
  return { tw, th, h, nx, ny };
}

function getDualPrimeBasaltPack(
  key: string,
  seed: number,
  density: number,
  scale: number,
): DualPrimeTilePack {
  const cached = PORE_PACK_CACHE.get(key);
  if (cached) return cached;
  const tileA = buildToroidalBasaltPoreTile(251, 97, seed, Math.round(density * 1.0), scale);
  const tileB = buildToroidalBasaltPoreTile(
    199,
    83,
    splitmix32(seed ^ 0x37476139),
    Math.round(density * 0.72),
    scale,
  );
  const pack: DualPrimeTilePack = { tileA, tileB };
  if (PORE_PACK_CACHE.size > 16) PORE_PACK_CACHE.clear();
  PORE_PACK_CACHE.set(key, pack);
  return pack;
}

const SLATE_PACK_CACHE = new Map<string, DualPrimeTilePack>();

function buildToroidalSlateMicroTile(
  tw: number,
  th: number,
  seed: number,
  scale: number,
): ToroidalNormalTile {
  const h = new Float32Array(tw * th);
  const nx = new Float32Array(tw * th);
  const ny = new Float32Array(tw * th);

  let sr = splitmix32(seed ^ 0x4cf5ad43) | 1;
  const streakCount = Math.round(520 / Math.max(0.7, scale * 0.65));
  for (let i = 0; i < streakCount; i++) {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const x0 = (sr >>> 0) * 2.3283064365386963e-10 * tw;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const y0 = (sr >>> 0) * 2.3283064365386963e-10 * th;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uL = (sr >>> 0) * 2.3283064365386963e-10;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uA = (sr >>> 0) * 2.3283064365386963e-10;

    const slope = 0.07 + uA * 0.11;
    const len = ((14 + uL * 38) * scale) | 0;
    const amp = (sr & 1 ? 0.42 : -0.34) * (0.55 + 0.7 * uA);
    const invLen = 1 / Math.max(1, len);

    for (let dx = 0; dx < len; dx++) {
      const env = fastSin1024(dx * invLen * Math.PI);
      const wx = ((Math.round(x0 + dx) % tw) + tw) % tw;
      const wy = ((Math.round(y0 + dx * slope) % th) + th) % th;
      const v = amp * env;
      const idx0 = wy * tw + wx;
      const idx1 = ((wy + 1) % th) * tw + wx;
      h[idx0] = (h[idx0] ?? 0) + v;
      h[idx1] = (h[idx1] ?? 0) - v * 0.58;
    }
  }

  for (let y = 0; y < th; y++) {
    const ym = y > 0 ? y - 1 : th - 1;
    const yp = y < th - 1 ? y + 1 : 0;
    const rowOff = y * tw;
    const rowM = ym * tw;
    const rowP = yp * tw;
    for (let x = 0; x < tw; x++) {
      const xm = x > 0 ? x - 1 : tw - 1;
      const xp = x < tw - 1 ? x + 1 : 0;
      nx[rowOff + x] = (h[rowOff + xp] ?? 0) - (h[rowOff + xm] ?? 0);
      ny[rowOff + x] = (h[rowP + x] ?? 0) - (h[rowM + x] ?? 0);
    }
  }
  return { tw, th, h, nx, ny };
}

function getDualPrimeSlatePack(key: string, seed: number, scale: number): DualPrimeTilePack {
  const cached = SLATE_PACK_CACHE.get(key);
  if (cached) return cached;
  const tileA = buildToroidalSlateMicroTile(251, 97, seed, scale);
  const tileB = buildToroidalSlateMicroTile(199, 83, splitmix32(seed ^ 0x85ebca6b), scale);
  const pack: DualPrimeTilePack = { tileA, tileB };
  if (SLATE_PACK_CACHE.size > 16) SLATE_PACK_CACHE.clear();
  SLATE_PACK_CACHE.set(key, pack);
  return pack;
}

function synthesizeLinearGrainField(
  W: number,
  H: number,
  seed: number,
  lFine: number,
  lMed: number,
  wFine: number,
  wMed: number,
  scratchAmp: number,
  fineCount: number,
  medCount: number,
  grainScale: number,
  outH: Float32Array,
): void {
  const { rowBuf: prevMed } = ensureRows(W);
  const lf = Math.max(6, lFine * grainScale);
  const lm = Math.max(20, lMed * grainScale);
  const aF = Math.exp(-1 / lf);
  const gF = Math.sqrt(3 * (1 - aF * aF));
  const aM = Math.exp(-1 / lm);
  const gM = Math.sqrt(3 * (1 - aM * aM));
  prevMed.fill(0, 0, W);

  for (let y = 0; y < H; y++) {
    let s = splitmix32(seed ^ Math.imul(y + 1, 2654435761)) | 1;
    let ef = 0;
    let em = 0;
    for (let k = 0; k < 20; k++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      ef = aF * ef + gF * (((s << 16) >> 16) * 3.0517578125e-5);
      em = aM * em + gM * ((s >> 16) * 3.0517578125e-5);
    }
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      ef = aF * ef + gF * (((s << 16) >> 16) * 3.0517578125e-5);
      em = aM * em + gM * ((s >> 16) * 3.0517578125e-5);
      const mc = y === 0 ? em : em * 0.8 + (prevMed[x] ?? 0) * 0.2;
      prevMed[x] = mc;
      outH[rowOff + x] = ef * wFine + mc * wMed;
    }
  }

  const areaScale = (W * H) / (2360 * 80);
  const stamps = [
    {
      count: Math.max(14, Math.round(fineCount * areaScale)),
      minL: 28 * grainScale,
      maxL: 115 * grainScale,
      amp: scratchAmp * 0.56,
      seed: seed ^ 0x517cc1b7,
    },
    {
      count: Math.max(6, Math.round(medCount * areaScale)),
      minL: 105 * grainScale,
      maxL: 295 * grainScale,
      amp: scratchAmp * 0.74,
      seed: seed ^ 0x9e3779b9,
    },
  ] as const;

  if (H < 3) return;
  for (const st of stamps) {
    let sr = splitmix32(st.seed) | 1;
    for (let i = 0; i < st.count; i++) {
      sr ^= sr << 13;
      sr ^= sr >>> 17;
      sr ^= sr << 5;
      const uY = (sr >>> 0) * 2.3283064365386963e-10;
      sr ^= sr << 13;
      sr ^= sr >>> 17;
      sr ^= sr << 5;
      const uL = (sr >>> 0) * 2.3283064365386963e-10;
      sr ^= sr << 13;
      sr ^= sr >>> 17;
      sr ^= sr << 5;
      const uX = (sr >>> 0) * 2.3283064365386963e-10;
      sr ^= sr << 13;
      sr ^= sr >>> 17;
      sr ^= sr << 5;
      const uA = (sr >>> 0) * 2.3283064365386963e-10;

      const sy = 1 + ((uY * Math.max(1, H - 3)) | 0);
      const len = (st.minL + uL * (st.maxL - st.minL)) | 0;
      const sx0 = (uX * (W + len) - len * 0.5) | 0;
      const amp = (0.45 + 0.8 * uA) * st.amp * ((sr & 3) !== 0 ? 1 : -0.75);
      const invLen = 1 / Math.max(1, len);
      const rowTop = sy * W;
      const rowBot = (sy + 1) * W;
      const xStart = Math.max(sx0, 0);
      const xEnd = Math.min(sx0 + len, W);
      for (let x = xStart; x < xEnd; x++) {
        const t = (x - sx0) * invLen;
        let env = 1;
        if (t < 0.2) {
          const q = t * 5;
          env = q * q * (3 - 2 * q);
        } else if (t > 0.8) {
          const q = (1 - t) * 5;
          env = q * q * (3 - 2 * q);
        }
        const v = amp * env;
        outH[rowTop + x] = (outH[rowTop + x] ?? 0) + v;
        outH[rowBot + x] = (outH[rowBot + x] ?? 0) - 0.52 * v;
      }
    }
  }
}

// ── 8 Physical Material Process Renderers (Lab E1 R5 Winners) ───────────────

/**
 * PROCESS 1: Precision Injection-Molded Satin Polymer / Soft-Touch Elastomer
 * classic-light (c1) & classic-dark (c1)
 */
function renderSatinPolymer(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  lutRgb24: Uint32Array,
  seed: number,
  isSwatch: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaMask: number,
): void {
  const p = cfg.params;
  const scale = isSwatch ? 1.4 : grainScale;
  const pack = getDualPrimeBeadPack(
    `${cfg.sourceId}|r4|${isSwatch ? "m" : "b"}|${scale.toFixed(2)}`,
    seed,
    (p.cell1 ?? 2.0) * scale,
    p.depth1 ?? 0.44,
    (p.cell2 ?? 1.1) * scale,
    p.depth2 ?? 0.2,
  );
  const { tileA, tileB } = pack;
  const twA = tileA.tw;
  const thA = tileA.th;
  const hA = tileA.h;
  const nxA = tileA.nx;
  const nyA = tileA.ny;
  const twB = tileB.tw;
  const thB = tileB.th;
  const hB = tileB.h;
  const nxB = tileB.nx;
  const nyB = tileB.ny;

  const { light: rigL, spec: rigS, rig } = getMinimalRigLuts(cfg.sourceId, cfg.lightRig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOffset = isSwatch ? Math.max(0.02, rig.x0 - 0.17) : 0;
  const uSpan = isSwatch ? 0.36 : 1.0;
  const uStep = invW * uSpan;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);

  const vProfile = ensureCol(H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    vProfile[y] = isSwatch
      ? (0.48 - v) * 0.1
      : (0.42 - v) * (p.crownGain ?? 0.18) - (v - 0.5) * (v - 0.5) * (p.crownCurve ?? 0.14);
  }

  const normalGain = p.normalGain ?? 0.72;
  const microContrast = p.microContrast ?? 0.18;
  const velvetSheen = p.velvetSheen ?? 0.08;
  const fineTooth = p.fineTooth ?? 0.034;
  const macroFloor = p.macroFloor;
  const macroSpan = p.macroSpan;
  const shSeed = splitmix32(seed ^ 0x62a9d9ed);
  let dith = splitmix32(seed ^ 0x1b873593) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const vCrown = vProfile[y] ?? 0;
    let u = uOffset + tiltShear * (y * invH - 0.5);
    const yHash = Math.imul(y + 19, 668265263) ^ shSeed;
    const rowA = (y % thA) * twA;
    const rowB = ((y + 37) % thB) * twB;
    let xa = 0;
    let xb = (y * 7) % twB;

    for (let x = 0; x < W; x++) {
      const iA = rowA + xa;
      const iB = rowB + xb;
      if (++xa === twA) xa = 0;
      if (++xb === twB) xb = 0;

      let nx: number;
      let ny: number;
      if ((hA[iA] ?? 0) < (hB[iB] ?? 0)) {
        nx = (nxA[iA] ?? 0) * normalGain;
        ny = (nyA[iA] ?? 0) * normalGain;
      } else {
        nx = (nxB[iB] ?? 0) * normalGain;
        ny = (nyB[iB] ?? 0) * normalGain;
      }

      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specL = rigS[cIdx] ?? 0;
      u += uStep;

      const nDotL = -nx * 0.48 - ny * 0.88;
      const absNDL = nDotL < 0 ? -nDotL : nDotL;
      const microTone = (nDotL / (1 + absNDL * 1.25)) * microContrast * (0.58 + 0.52 * studioL);

      let hv = (Math.imul(x, 374761393) + yHash) | 0;
      hv = Math.imul(hv ^ (hv >>> 13), 1274126177);
      const f = ((hv ^ (hv >>> 16)) >>> 0) * 2.3283064365386963e-10 - 0.5;
      const tooth = f * fineTooth * (0.65 + 0.5 * studioL);

      const sumN = nx + ny;
      const sheen = specL * velvetSheen * (0.72 + 0.28 * (1 - (sumN < 0 ? -sumN : sumN)));

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dither = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000016;

      const L = softCompressL(
        macroFloor + macroSpan * studioL + vCrown + sheen + microTone + tooth + dither,
      );
      out32[rowOff + x] = (lutRgb24[(L * 511) | 0] ?? 0) | alphaMask;
    }
  }

  if (showChamfer && !isSwatch) {
    applyMinimalTopBevel(out32, W, H, cfg, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigL[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

/**
 * PROCESS 2: Precision Glass-Bead-Blasted Anodized Polar Slate
 * nord-frost (c1)
 */
function renderBeadBlasted(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  lutRgb24: Uint32Array,
  seed: number,
  isSwatch: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaMask: number,
): void {
  const p = cfg.params;
  const scale = isSwatch ? 1.48 : grainScale;
  const pack = getDualPrimeBeadPack(
    `${cfg.sourceId}|r4|${isSwatch ? "m" : "b"}|${scale.toFixed(2)}`,
    seed,
    (p.cell1 ?? 2.35) * scale,
    p.depth1 ?? 0.78,
    (p.cell2 ?? 1.25) * scale,
    p.depth2 ?? 0.3,
  );
  const { tileA, tileB } = pack;
  const twA = tileA.tw;
  const thA = tileA.th;
  const hA = tileA.h;
  const nxA = tileA.nx;
  const nyA = tileA.ny;
  const twB = tileB.tw;
  const thB = tileB.th;
  const hB = tileB.h;
  const nxB = tileB.nx;
  const nyB = tileB.ny;

  const { light: rigL, spec: rigS, rig } = getMinimalRigLuts(cfg.sourceId, cfg.lightRig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOffset = isSwatch ? Math.max(0.02, rig.x0 - 0.17) : 0;
  const uSpan = isSwatch ? 0.35 : 1.0;
  const uStep = invW * uSpan;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);

  const vProfile = ensureCol(H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    vProfile[y] = isSwatch ? (0.5 - v) * 0.08 : (0.45 - v) * (p.crownGain ?? 0.14);
  }

  const normalGain = p.normalGain ?? 1.25;
  const microContrast = p.microContrast ?? 0.36;
  const rimSpecGain = p.rimSpecGain ?? 0.52;
  const cavityAO = p.cavityAO ?? 0.1;
  const sparkleGain = p.sparkleGain ?? 0.4;
  const sparkleThresh = p.sparkleThresh ?? 0.77;
  const invSparkRange = 1 / (1 - sparkleThresh);
  const macroFloor = p.macroFloor;
  const macroSpan = p.macroSpan;
  const spSeed = splitmix32(seed ^ 0x7f4a7c15);
  let dith = splitmix32(seed ^ 0x6c8e9cf5) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const vCrown = vProfile[y] ?? 0;
    let u = uOffset + tiltShear * (y * invH - 0.5);
    const yHash = Math.imul(y + 13, 668265263) ^ spSeed;
    const rowA = (y % thA) * twA;
    const rowB = ((y + 41) % thB) * twB;
    let xa = 0;
    let xb = (y * 11) % twB;

    for (let x = 0; x < W; x++) {
      const iA = rowA + xa;
      const iB = rowB + xb;
      if (++xa === twA) xa = 0;
      if (++xb === twB) xb = 0;

      const ha = hA[iA] ?? 0;
      const hb = hB[iB] ?? 0;
      let hc: number;
      let nx: number;
      let ny: number;
      if (ha < hb) {
        hc = ha;
        nx = (nxA[iA] ?? 0) * normalGain;
        ny = (nyA[iA] ?? 0) * normalGain;
      } else {
        hc = hb;
        nx = (nxB[iB] ?? 0) * normalGain;
        ny = (nyB[iB] ?? 0) * normalGain;
      }

      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specL = rigS[cIdx] ?? 0;
      u += uStep;

      const nDotL = -nx * 0.5 - ny * 0.866;
      const absNDL = nDotL < 0 ? -nDotL : nDotL;
      const microTone = (nDotL / (1 + absNDL * 0.9)) * microContrast * (0.52 + 0.62 * studioL);
      const rimSpec = nDotL > 0.12 ? (nDotL - 0.12) * (nDotL - 0.12) * rimSpecGain * specL : 0;
      const ao = hc * cavityAO * (0.85 - 0.25 * studioL);

      let spark = 0;
      if (specL > 0.14) {
        let hs = (Math.imul(x, 374761393) + yHash) | 0;
        hs = Math.imul(hs ^ (hs >>> 13), 1274126177);
        const f = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
        if (f > sparkleThresh) {
          const sNorm = (f - sparkleThresh) * invSparkRange;
          spark = sNorm * sNorm * sparkleGain * specL * (0.58 + 0.65 * studioL);
        } else {
          spark = (f - 0.5) * 0.042 * (0.5 + 0.5 * studioL);
        }
      }

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dither = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(
        macroFloor + macroSpan * studioL + vCrown + microTone + rimSpec + ao + spark + dither,
      );
      out32[rowOff + x] = (lutRgb24[(L * 511) | 0] ?? 0) | alphaMask;
    }
  }

  if (showChamfer && !isSwatch) {
    applyMinimalTopBevel(out32, W, H, cfg, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigL[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

/**
 * PROCESS 3: Frosted Architectural Quartz Glass
 * classic-light-e3 (c3)
 */
function renderFrostedQuartz(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  lutRgb24: Uint32Array,
  seed: number,
  isSwatch: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaMask: number,
): void {
  const p = cfg.params;
  const scale = isSwatch ? 1.42 : grainScale;
  const pack = getDualPrimeBeadPack(
    `${cfg.sourceId}|r4|${isSwatch ? "m" : "b"}|${scale.toFixed(2)}`,
    seed,
    (p.cell1 ?? 2.15) * scale,
    p.depth1 ?? 0.68,
    (p.cell2 ?? 1.2) * scale,
    p.depth2 ?? 0.28,
  );
  const { tileA, tileB } = pack;
  const twA = tileA.tw;
  const thA = tileA.th;
  const hA = tileA.h;
  const nxA = tileA.nx;
  const nyA = tileA.ny;
  const twB = tileB.tw;
  const thB = tileB.th;
  const hB = tileB.h;
  const nxB = tileB.nx;
  const nyB = tileB.ny;

  const cW = Math.ceil(W * 0.25) + 2;
  const cH = Math.ceil(H * 0.25) + 2;
  const coarse = getCachedCoarseGrid(
    `${cfg.sourceId}|c1|${cW}x${cH}`,
    cW,
    cH,
    0.036,
    0.12,
    splitmix32(seed ^ 0x3c6ef372),
  );
  const { rowN1 } = ensureRows(W);

  const {
    light: rigL,
    spec: rigS,
    shaft: rigShaft,
    rig,
  } = getMinimalRigLuts(cfg.sourceId, cfg.lightRig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOffset = isSwatch ? Math.max(0.02, rig.x0 - 0.17) : 0;
  const uSpan = isSwatch ? 0.35 : 1.0;
  const uStep = invW * uSpan;

  const refractShear = (H * Math.tan((22 * Math.PI) / 180) * uSpan) / Math.max(1, W);
  const macroFloor = p.macroFloor;
  const macroSpan = p.macroSpan;
  const spSeed = splitmix32(seed ^ 0x94d049bb);
  let dith = splitmix32(seed ^ 0x5bf03635) | 1;

  for (let y = 0; y < H; y++) {
    upsampleCoarseRow4(coarse, cW, cH, y, W, rowN1);
    const rowOff = y * W;
    const v = y * invH;
    let uSurf = uOffset + refractShear * (v - 0.5);
    const yHash = Math.imul(y + 29, 668265263) ^ spSeed;
    const rowA = (y % thA) * twA;
    const rowB = ((y + 23) % thB) * twB;
    let xa = 0;
    let xb = (y * 5) % twB;

    const topEdgeGlow = !isSwatch && y >= 4 && y <= 10 ? (1 - (y - 4) / 7) * 0.09 : 0;
    const glassDepth =
      (isSwatch
        ? (0.45 - v) * 0.09 + Math.sin(v * Math.PI) * 0.05
        : (0.36 - v) * 0.125 + Math.sin(v * Math.PI) * 0.068) + topEdgeGlow;
    const vLift = 0.72 + 0.44 * (1 - v);

    for (let x = 0; x < W; x++) {
      const iA = rowA + xa;
      const iB = rowB + xb;
      if (++xa === twA) xa = 0;
      if (++xb === twB) xb = 0;

      const pickA = (hA[iA] ?? 0) < (hB[iB] ?? 0);
      const nx = (pickA ? (nxA[iA] ?? 0) : (nxB[iB] ?? 0)) * 1.12;
      const ny = (pickA ? (nyA[iA] ?? 0) : (nyB[iB] ?? 0)) * 1.12;

      const rIdx0 = ((uSurf + 0.15) * 393.0769) | 0;
      const cIdx0 = rIdx0 < 0 ? 0 : Math.min(rIdx0, 511);
      const studioL = rigL[cIdx0] ?? 0;
      const specL = rigS[cIdx0] ?? 0;
      const internalShaft = (rigShaft[cIdx0] ?? 0) * vLift;
      uSurf += uStep;

      const sssCloud = (rowN1[x] ?? 0) * 0.048;

      const nDotL = -nx * 0.45 - ny * 0.89;
      const absNDL = nDotL < 0 ? -nDotL : nDotL;
      const frostRelief = (nDotL / (1 + absNDL)) * 0.29 * (0.72 + 0.35 * (1 - studioL * 0.4));

      let hs = (Math.imul(x, 374761393) + yHash) | 0;
      hs = Math.imul(hs ^ (hs >>> 13), 1274126177);
      const f = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
      let hfSpark: number;
      if (f > 0.79 && specL > 0.14) {
        const q = (f - 0.79) * 4.76;
        hfSpark = q * q * 0.32 * specL;
      } else {
        hfSpark = (f - 0.5) * 0.05;
      }

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dither = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(
        macroFloor +
          macroSpan * studioL +
          internalShaft +
          glassDepth +
          sssCloud +
          frostRelief +
          hfSpark +
          dither,
      );
      out32[rowOff + x] = (lutRgb24[(L * 511) | 0] ?? 0) | alphaMask;
    }
  }

  if (showChamfer && !isSwatch) {
    applyMinimalTopBevel(out32, W, H, cfg, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigL[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

/**
 * PROCESS 4: Micro-Milled Anodized Pearl (3-Light Studio CNC Pearl)
 * classic-light-e2 (c4)
 */
function renderMicroMilled(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  lutRgb24: Uint32Array,
  seed: number,
  isSwatch: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaMask: number,
): void {
  const h1 = ensureH1(W * H);
  const p = cfg.params;
  const scale = isSwatch ? 1.42 : grainScale;
  const pitch = (p.stepPitch ?? 2.35) * scale;
  const invPitch = 1 / pitch;

  synthesizeLinearGrainField(W, H, seed, 42, 145, 0.72, 0.28, 0.82, 165, 50, scale, h1);

  const { light: rigL, spec: rigS, rig } = getMinimalRigLuts(cfg.sourceId, cfg.lightRig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOffset = isSwatch ? Math.max(0.02, rig.x0 - 0.16) : 0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const uStep = invW * uSpan;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);

  const numGrooves = Math.ceil(H * invPitch) + 4;
  const grooveAmp = new Float32Array(numGrooves);
  for (let g = 0; g < numGrooves; g++) {
    grooveAmp[g] = 0.76 + 0.48 * hash2D(g, 7, seed);
  }

  const macroFloor = p.macroFloor;
  const macroSpan = p.macroSpan;
  const grooveContrast = p.grooveContrast ?? 0.34;
  const feedFreq = 0.055 / scale;
  const spSeed = splitmix32(seed ^ 0x3b873593);
  let dith = splitmix32(seed ^ 0x2f6e2b1) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRow = (y > 0 ? y - 1 : 0) * W;
    let u = uOffset + tiltShear * (y * invH - 0.5);
    const vCrown = isSwatch ? (0.5 - y * invH) * 0.09 : (0.45 - y * invH) * 0.13;

    const gPos = y * invPitch;
    const gIdx = gPos | 0;
    const gFrac = gPos - gIdx;
    const gScale = grooveAmp[gIdx] ?? 1.0;
    const cuspEdge = gFrac < 0.14 ? (0.14 - gFrac) * 4.4 : gFrac > 0.86 ? -(gFrac - 0.86) * 4.4 : 0;
    const grooveNy = ((gFrac - 0.5) * 1.72 + cuspEdge * 0.46) * gScale;
    const groovePhase = gIdx * 1.7;
    const yHash = Math.imul(y + 41, 668265263) ^ spSeed;

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const hCurr = h1[idx] ?? 0;
      const dHdyTool = (hCurr - (h1[prevRow + x] ?? 0)) * 0.38;

      const feedWave = fastSin1024(x * feedFreq + groovePhase) * 0.09;
      const ny = grooveNy * (1 + feedWave) + dHdyTool;

      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specL = rigS[cIdx] ?? 0;
      u += uStep;

      const absNy = ny < 0 ? -ny : ny;
      const slopeTone = (ny / (1 + absNy * 0.82)) * grooveContrast * (0.5 + 0.64 * studioL);
      const gDrive = ny > 0 ? ny * specL : 0;
      const ridgeGlint = gDrive > 0.16 ? (gDrive - 0.16) * (gDrive - 0.16) * 0.42 : 0;

      let hs = (Math.imul(x, 374761393) + yHash) | 0;
      hs = Math.imul(hs ^ (hs >>> 13), 1274126177);
      const f = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
      const oxideSpark = f > 0.76 ? (f - 0.76) * 0.48 * specL : (f - 0.5) * 0.058;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dither = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(
        macroFloor +
          macroSpan * studioL +
          vCrown +
          slopeTone +
          ridgeGlint +
          oxideSpark +
          hCurr * 0.022 +
          dither,
      );
      out32[idx] = (lutRgb24[(L * 511) | 0] ?? 0) | alphaMask;
    }
  }

  if (showChamfer && !isSwatch) {
    applyMinimalTopBevel(out32, W, H, cfg, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigL[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

/**
 * PROCESS 5: Micro-Knurled Bead-Blasted Graphite (Leica AA Diamond Knurl)
 * classic-dark-e2 (c2)
 */
function renderMicroKnurled(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  lutRgb24: Uint32Array,
  seed: number,
  isSwatch: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaMask: number,
): void {
  const p = cfg.params;
  const scale = isSwatch ? 1.55 : grainScale;
  const cell = (p.knurlCell ?? 4.6) * scale;

  const kTile = getCachedKnurlTile(
    `${cfg.sourceId}|r4|${isSwatch ? "m" : "b"}|${scale.toFixed(2)}`,
    seed,
    cell,
  );
  const ktw = kTile.tw;
  const kth = kTile.th;
  const kNx = kTile.knx;
  const kNy = kTile.kny;
  const kPyr = kTile.pyr;
  const kCrn = kTile.crn;

  const pack = getDualPrimeBeadPack(
    `${cfg.sourceId}|r4|bead|${isSwatch ? "m" : "b"}|${scale.toFixed(2)}`,
    seed,
    2.25 * scale,
    0.52,
    1.2 * scale,
    0.24,
  );
  const tileB = pack.tileB;
  const twB = tileB.tw;
  const thB = tileB.th;
  const nxB = tileB.nx;
  const nyB = tileB.ny;

  const { light: rigL, spec: rigS, rig } = getMinimalRigLuts(cfg.sourceId, cfg.lightRig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOffset = isSwatch ? Math.max(0.02, rig.x0 - 0.16) : 0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const uStep = invW * uSpan;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);
  const macroFloor = p.macroFloor;
  const macroSpan = p.macroSpan;
  const knurlContrast = p.knurlContrast ?? 0.38;
  const grooveAO = p.grooveAO ?? 0.26;
  const glintGain = p.glintGain ?? 0.58;
  const spSeed = splitmix32(seed ^ 0x85ebca6b);
  let dith = splitmix32(seed ^ 0x4cf5ad43) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const vCrown = isSwatch ? (0.5 - y * invH) * 0.08 : (0.45 - y * invH) * 0.14;
    let u = uOffset + tiltShear * (y * invH - 0.5);
    const yHash = Math.imul(y + 11, 668265263) ^ spSeed;
    const rowK = (y % kth) * ktw;
    const rowB = ((y + 17) % thB) * twB;
    let xk = 0;
    let xb = (y * 13) % twB;

    for (let x = 0; x < W; x++) {
      const ik = rowK + xk;
      const ib = rowB + xb;
      if (++xk === ktw) xk = 0;
      if (++xb === twB) xb = 0;

      const nx = (kNx[ik] ?? 0) * 0.68 + (nxB[ib] ?? 0) * 0.78;
      const ny = (kNy[ik] ?? 0) * 0.68 + (nyB[ib] ?? 0) * 0.78;

      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specL = rigS[cIdx] ?? 0;
      u += uStep;

      const nDotL = -nx * 0.45 - ny * 0.89;
      const absNDL = nDotL < 0 ? -nDotL : nDotL;
      const facetShade = (nDotL / (1 + absNDL * 0.76)) * knurlContrast * (0.44 + 0.74 * studioL);
      const grooveShade = (kPyr[ik] ?? 0) * grooveAO * (0.65 + 0.45 * studioL);

      let crownGlint = (kCrn[ik] ?? 0) * 0.17 * specL;
      if (nDotL > 0.24 && specL > 0.15) {
        const g = (nDotL - 0.24) * specL;
        crownGlint += g * g * glintGain;
      }

      let hs = (Math.imul(x, 374761393) + yHash) | 0;
      hs = Math.imul(hs ^ (hs >>> 13), 1274126177);
      const f = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
      const spark = f > 0.79 && specL > 0.18 ? (f - 0.79) * 1.2 * specL : (f - 0.5) * 0.05;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dither = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(
        macroFloor +
          macroSpan * studioL +
          vCrown +
          facetShade +
          grooveShade +
          crownGlint +
          spark +
          dither,
      );
      out32[rowOff + x] = (lutRgb24[(L * 511) | 0] ?? 0) | alphaMask;
    }
  }

  if (showChamfer && !isSwatch) {
    applyMinimalTopBevel(out32, W, H, cfg, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigL[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

/**
 * PROCESS 6: Honed Dark Volcanic Basalt Matte Stone
 * classic-dark-e3 (c4)
 */
function renderHonedBasalt(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  lutRgb24: Uint32Array,
  seed: number,
  isSwatch: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaMask: number,
): void {
  const p = cfg.params;
  const scale = isSwatch ? 1.45 : grainScale;
  const pack = getDualPrimeBasaltPack(
    `${cfg.sourceId}|r4|${isSwatch ? "m" : "b"}|${scale.toFixed(2)}`,
    seed,
    210,
    scale,
  );
  const { tileA, tileB } = pack;
  const twA = tileA.tw;
  const thA = tileA.th;
  const hA = tileA.h;
  const nxA = tileA.nx;
  const nyA = tileA.ny;
  const twB = tileB.tw;
  const thB = tileB.th;
  const hB = tileB.h;
  const nxB = tileB.nx;
  const nyB = tileB.ny;

  const cW = Math.ceil(W * 0.25) + 2;
  const cH = Math.ceil(H * 0.25) + 2;
  const coarse = getCachedCoarseGrid(
    `${cfg.sourceId}|c1|${cW}x${cH}|${isSwatch ? 1 : 0}|${scale.toFixed(2)}`,
    cW,
    cH,
    0.025 / scale,
    0.048 / scale,
    splitmix32(seed ^ 0x11223344),
  );
  const coarse2 = getCachedCoarseGrid(
    `${cfg.sourceId}|c2|${cW}x${cH}|${isSwatch ? 1 : 0}|${scale.toFixed(2)}`,
    cW,
    cH,
    0.082 / scale,
    0.115 / scale,
    splitmix32(seed ^ 0x55667788),
  );
  const { rowN1, rowN2 } = ensureRows(W);

  const { light: rigL, spec: rigS, rig } = getMinimalRigLuts(cfg.sourceId, cfg.lightRig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOffset = isSwatch ? Math.max(0.02, rig.x0 - 0.16) : 0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const uStep = invW * uSpan;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);
  const macroFloor = p.macroFloor;
  const macroSpan = p.macroSpan;
  const spSeed = splitmix32(seed ^ 0x37476139);
  let dith = splitmix32(seed ^ 0x1b873593) | 1;

  for (let y = 0; y < H; y++) {
    upsampleCoarseRow4(coarse, cW, cH, y, W, rowN1);
    upsampleCoarseRow4(coarse2, cW, cH, y, W, rowN2);

    const rowOff = y * W;
    const vCrown = isSwatch ? (0.5 - y * invH) * 0.06 : (0.45 - y * invH) * 0.12;
    let u = uOffset + tiltShear * (y * invH - 0.5);
    const yHash = Math.imul(y + 37, 668265263) ^ spSeed;
    const rowA = (y % thA) * twA;
    const rowB = ((y + 33) % thB) * twB;
    let xa = 0;
    let xb = (y * 11) % twB;
    const yVeinOff = y * 0.0072;

    for (let x = 0; x < W; x++) {
      const n1 = rowN1[x] ?? 0;
      const n2 = rowN2[x] ?? 0;

      const iA = rowA + xa;
      const iB = rowB + xb;
      if (++xa === twA) xa = 0;
      if (++xb === twB) xb = 0;

      const ha = hA[iA] ?? 0;
      const hb = hB[iB] ?? 0;
      const pickA = ha < hb;
      const hc = pickA ? ha : hb;
      const nx = pickA ? (nxA[iA] ?? 0) : (nxB[iB] ?? 0);
      const ny = pickA ? (nyA[iA] ?? 0) : (nyB[iB] ?? 0);

      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specL = rigS[cIdx] ?? 0;
      u += uStep;

      const mineralBody = (n1 * 0.09 + n2 * 0.055) * (0.65 + 0.5 * studioL);

      const poreCluster = n1 > -0.25 ? (n1 + 0.25) * 0.92 : 0.16;
      const poreRim = (-nx * 0.44 - ny * 0.9) * 0.26 * poreCluster * (0.5 + 0.65 * studioL);
      const porePit = hc * 0.19 * poreCluster;

      const rVal = n1 * 1.15 + n2 * 0.28 + yVeinOff - x * 0.0012;
      const absR = rVal < 0 ? -rVal : rVal;
      const fm = absR - (absR | 0);
      const dv = fm < 0.5 ? fm : 1 - fm;
      const vein =
        dv < 0.017 ? (1 - dv * 58.8) * (1 - dv * 58.8) * 0.14 * (0.55 + 0.65 * studioL) : 0;

      let hs = (Math.imul(x, 374761393) + yHash) | 0;
      hs = Math.imul(hs ^ (hs >>> 13), 1274126177);
      const f = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
      const crystal = (f - 0.5) * 0.052 + (f > 0.92 && specL > 0.2 ? (f - 0.92) * 1.5 * specL : 0);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dither = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(
        macroFloor +
          macroSpan * studioL +
          vCrown +
          mineralBody +
          vein +
          poreRim +
          porePit +
          crystal +
          dither,
      );
      out32[rowOff + x] = (lutRgb24[(L * 511) | 0] ?? 0) | alphaMask;
    }
  }

  if (showChamfer && !isSwatch) {
    applyMinimalTopBevel(out32, W, H, cfg, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigL[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

/**
 * PROCESS 7: Cold-Rolled Frosted Blue-Steel Grain
 * nord-frost-e2 (c2)
 */
function renderFrostedDirectional(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  lutRgb24: Uint32Array,
  seed: number,
  isSwatch: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaMask: number,
): void {
  const h1 = ensureH1(W * H);
  const p = cfg.params;
  const scale = isSwatch ? 1.5 : grainScale;

  synthesizeLinearGrainField(
    W,
    H,
    seed,
    p.lFine ?? 48,
    p.lMed ?? 155,
    p.wFine ?? 0.76,
    p.wMed ?? 0.24,
    p.scratchAmp ?? 0.92,
    p.fineCount ?? 220,
    p.medCount ?? 64,
    scale,
    h1,
  );

  const { light: rigL, spec: rigS, rig } = getMinimalRigLuts(cfg.sourceId, cfg.lightRig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOffset = isSwatch ? Math.max(0.02, rig.x0 - 0.16) : 0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const uStep = invW * uSpan;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);
  const normalY = p.normalY ?? 0.42;
  const microContrast = p.microContrast ?? 0.34;
  const glintGain = p.glintGain ?? 0.46;
  const frostWeight = p.frostWeight ?? 0.28;
  const bodyStrength = p.bodyStrength ?? 0.032;
  const macroFloor = p.macroFloor;
  const macroSpan = p.macroSpan;
  const shSeed = splitmix32(seed ^ 0x517cc1b7);
  let dith = splitmix32(seed ^ 0x62a9d9ed) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRow = (y > 0 ? y - 1 : 0) * W;
    const vCrown = isSwatch ? (0.5 - y * invH) * 0.08 : (0.45 - y * invH) * (p.crownGain ?? 0.14);
    let u = uOffset + tiltShear * (y * invH - 0.5);
    const yHash = Math.imul(y + 17, 668265263) ^ shSeed;

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const hc = h1[idx] ?? 0;
      const dHdy = (hc - (h1[prevRow + x] ?? 0)) * normalY;
      const ny = vCrown + dHdy;

      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specL = rigS[cIdx] ?? 0;
      u += uStep;

      const absNy = ny < 0 ? -ny : ny;
      const envY = (0.52 * ny) / (1 + absNy * 1.2);
      const gDrive = dHdy * specL;
      const glint = gDrive > 0.05 ? gDrive * gDrive * Math.sqrt(gDrive) * glintGain : 0;

      let frost = 0;
      if (frostWeight > 0.01) {
        let hs = (Math.imul(x, 374761393) + yHash) | 0;
        hs = Math.imul(hs ^ (hs >>> 13), 1274126177);
        const f = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
        const spark = f > 0.75 ? (f - 0.75) * 4.0 : 0;
        frost =
          ((f - 0.5) * 0.14 + spark * spark * 0.46 * specL) * frostWeight * (0.45 + 0.65 * studioL);
      }

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dither = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(
        macroFloor +
          macroSpan * studioL +
          envY * microContrast * (0.48 + 0.64 * studioL) +
          glint +
          frost +
          hc * bodyStrength * (0.5 + 0.55 * studioL) +
          dither,
      );
      out32[idx] = (lutRgb24[(L * 511) | 0] ?? 0) | alphaMask;
    }
  }

  if (showChamfer && !isSwatch) {
    applyMinimalTopBevel(out32, W, H, cfg, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigL[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

/**
 * PROCESS 8: Arctic Slate & Glacier Quartz (Cleaved Norwegian Fjord Slate)
 * nord-frost-e3 (c3)
 */
function renderArcticSlate(
  out32: Uint32Array,
  W: number,
  H: number,
  cfg: MinimalFinishConfig,
  lutRgb24: Uint32Array,
  seed: number,
  isSwatch: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  alphaMask: number,
): void {
  const p = cfg.params;
  const scale = isSwatch ? 1.45 : grainScale;
  const pack = getDualPrimeSlatePack(
    `${cfg.sourceId}|r4|${isSwatch ? "m" : "b"}|${scale.toFixed(2)}`,
    seed,
    scale,
  );
  const { tileA, tileB } = pack;
  const twA = tileA.tw;
  const thA = tileA.th;
  const hA = tileA.h;
  const nxA = tileA.nx;
  const nyA = tileA.ny;
  const twB = tileB.tw;
  const thB = tileB.th;
  const hB = tileB.h;
  const nxB = tileB.nx;
  const nyB = tileB.ny;

  const cW = Math.ceil(W * 0.25) + 2;
  const cH = Math.ceil(H * 0.25) + 2;
  const coarse = getCachedCoarseGrid(
    `${cfg.sourceId}|c1|${cW}x${cH}|${isSwatch ? 1 : 0}|${scale.toFixed(2)}`,
    cW,
    cH,
    0.015 / scale,
    0.095 / scale,
    splitmix32(seed ^ 0x2468ace0),
  );
  const coarse2 = getCachedCoarseGrid(
    `${cfg.sourceId}|c2|${cW}x${cH}|${isSwatch ? 1 : 0}|${scale.toFixed(2)}`,
    cW,
    cH,
    0.036 / scale,
    0.36 / scale,
    splitmix32(seed ^ 0x13579bdf),
  );
  const coarse3 = getCachedCoarseGrid(
    `${cfg.sourceId}|c3|${cW}x${cH}|${isSwatch ? 1 : 0}|${scale.toFixed(2)}`,
    cW,
    cH,
    0.11 / scale,
    0.38 / scale,
    splitmix32(seed ^ 0x97531fdb),
  );
  const { rowN1, rowN2, rowN3 } = ensureRows(W);

  const { light: rigL, spec: rigS, rig } = getMinimalRigLuts(cfg.sourceId, cfg.lightRig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOffset = isSwatch ? Math.max(0.02, rig.x0 - 0.16) : 0;
  const uSpan = isSwatch ? 0.34 : 1.0;
  const uStep = invW * uSpan;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);
  const macroFloor = p.macroFloor;
  const macroSpan = p.macroSpan;
  const spSeed = splitmix32(seed ^ 0x62a9d9ed);
  let dith = splitmix32(seed ^ 0x735a2d97) | 1;

  for (let y = 0; y < H; y++) {
    upsampleCoarseRow4(coarse, cW, cH, y, W, rowN1);
    upsampleCoarseRow4(coarse2, cW, cH, y, W, rowN2);
    upsampleCoarseRow4(coarse3, cW, cH, y, W, rowN3);

    const rowOff = y * W;
    const vCrown = isSwatch ? (0.5 - y * invH) * 0.06 : (0.45 - y * invH) * 0.12;
    let u = uOffset + tiltShear * (y * invH - 0.5);
    const yHash = Math.imul(y + 43, 668265263) ^ spSeed;
    const rowA = (y % thA) * twA;
    const rowB = ((y + 27) % thB) * twB;
    let xa = 0;
    let xb = (y * 9) % twB;
    const yQuartzOff = y * 0.011;

    for (let x = 0; x < W; x++) {
      const n1 = rowN1[x] ?? 0;
      const n2 = rowN2[x] ?? 0;
      const n3 = rowN3[x] ?? 0;

      const iA = rowA + xa;
      const iB = rowB + xb;
      if (++xa === twA) xa = 0;
      if (++xb === twB) xb = 0;

      const hc = (hA[iA] ?? 0) * 0.58 + (hB[iB] ?? 0) * 0.42;
      const nx = (nxA[iA] ?? 0) * 0.58 + (nxB[iB] ?? 0) * 0.42;
      const ny = (nyA[iA] ?? 0) * 0.58 + (nyB[iB] ?? 0) * 0.42;

      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigL[cIdx] ?? 0;
      const specL = rigS[cIdx] ?? 0;
      u += uStep;

      const slateBody = (n1 * 0.11 + n2 * 0.105 + n3 * 0.044) * (0.62 + 0.54 * studioL);

      const qCoord = n1 * 0.9 + n2 * 0.25 + yQuartzOff - x * 0.0018;
      const qAbs = qCoord < 0 ? -qCoord : qCoord;
      const qFrac = qAbs - (qAbs | 0);
      const qDist = qFrac < 0.5 ? qFrac : 1 - qFrac;
      const quartzVein =
        qDist < 0.026
          ? (1 - qDist * 38.46) * (1 - qDist * 38.46) * 0.2 * (0.55 + 0.68 * studioL)
          : 0;

      const microRelief = (-nx * 0.36 - ny * 0.93) * 0.26 * (0.5 + 0.65 * studioL) + hc * 0.07;

      let hs = (Math.imul(x, 374761393) + yHash) | 0;
      hs = Math.imul(hs ^ (hs >>> 13), 1274126177);
      const f = ((hs ^ (hs >>> 16)) >>> 0) * 2.3283064365386963e-10;
      let mica = (f - 0.5) * 0.048;
      if (n3 > 0.08 && f > 0.84 && specL > 0.14) {
        const q = (f - 0.84) * 6.25;
        mica += q * q * 0.3 * specL * (0.45 + n3);
      }

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dither = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(
        macroFloor +
          macroSpan * studioL +
          vCrown +
          slateBody +
          quartzVein +
          microRelief +
          mica +
          dither,
      );
      out32[rowOff + x] = (lutRgb24[(L * 511) | 0] ?? 0) | alphaMask;
    }
  }

  if (showChamfer && !isSwatch) {
    applyMinimalTopBevel(out32, W, H, cfg, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigL[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

// ── 9 Jury-Selected Classic Minimalist & Nord Frost Configurations ──────────

const MINIMAL_CONFIGS: readonly MinimalFinishConfig[] = [
  // Classic Light (#f1f3f4, text #0d1117, AAA >= 7.0:1)
  {
    finishId: "classic-light",
    sourceId: "classic-light__c1",
    isDark: false,
    textHex: "#0d1117",
    process: "satin-polymer",
    stops: {
      shadowRGB: [210, 214, 220],
      midRGB: [234, 237, 240],
      highRGB: [247, 249, 251],
      glintRGB: [255, 255, 255],
    },
    bevel: {
      style: "light-satin",
      rimRGB: [154, 162, 172],
      darkRGB: [216, 222, 229],
      brightRGB: [255, 255, 255],
      creaseRGB: [174, 181, 192],
      rimAlpha: 0.36,
      row1Alpha: 0.96,
      row2Alpha: 0.5,
      creaseAlpha: 0.16,
      baseSpec: 0.3,
      specGain: 0.8,
    },
    lightRig: {
      x0: 0.34,
      wL0: 0.13,
      wR0: 0.19,
      a0: 0.99,
      x1: 0.78,
      wL1: 0.12,
      wR1: 0.165,
      a1: 0.58,
      negX: 0.04,
      negW: 0.16,
      negA: 0.24,
      ambient: 0.15,
      tiltDeg: 1.8,
      toePow: 1.52,
      knee: 0.3,
    },
    params: {
      cell1: 2.1,
      depth1: 0.46,
      cell2: 1.15,
      depth2: 0.22,
      normalGain: 0.9,
      microContrast: 0.27,
      fineTooth: 0.038,
      velvetSheen: 0.095,
      crownGain: 0.2,
      crownCurve: 0.14,
      macroFloor: 0.08,
      macroSpan: 0.67,
    },
  },
  {
    finishId: "classic-light-e2",
    sourceId: "classic-light__c4",
    isDark: false,
    textHex: "#0d1117",
    process: "micro-milled",
    stops: {
      shadowRGB: [206, 211, 218],
      midRGB: [233, 236, 241],
      highRGB: [247, 249, 252],
      glintRGB: [255, 255, 255],
    },
    bevel: {
      style: "light-ceramic",
      rimRGB: [138, 147, 160],
      darkRGB: [204, 211, 222],
      brightRGB: [255, 255, 255],
      creaseRGB: [142, 152, 166],
      rimAlpha: 0.42,
      row1Alpha: 0.98,
      row2Alpha: 0.64,
      creaseAlpha: 0.24,
      baseSpec: 0.24,
      specGain: 0.88,
    },
    lightRig: {
      x0: 0.37,
      wL0: 0.082,
      wR0: 0.118,
      a0: 1.02,
      coreW: 0.044,
      coreA: 0.2,
      x1: 0.77,
      wL1: 0.072,
      wR1: 0.1,
      a1: 0.74,
      x2: 0.08,
      wL2: 0.07,
      wR2: 0.1,
      a2: 0.42,
      ambient: 0.15,
      tiltDeg: 2.4,
      toePow: 1.56,
      knee: 0.29,
    },
    params: {
      stepPitch: 2.35,
      grooveContrast: 0.34,
      macroFloor: 0.08,
      macroSpan: 0.65,
    },
  },
  {
    finishId: "classic-light-e3",
    sourceId: "classic-light__c3",
    isDark: false,
    textHex: "#0d1117",
    process: "frosted-quartz",
    stops: {
      shadowRGB: [204, 214, 220],
      midRGB: [231, 238, 242],
      highRGB: [246, 250, 252],
      glintRGB: [255, 255, 255],
    },
    bevel: {
      style: "light-glass",
      rimRGB: [134, 164, 178],
      darkRGB: [204, 222, 232],
      brightRGB: [255, 255, 255],
      creaseRGB: [158, 184, 198],
      rimAlpha: 0.42,
      row1Alpha: 0.98,
      row2Alpha: 0.58,
      creaseAlpha: 0.2,
      baseSpec: 0.3,
      specGain: 0.84,
    },
    lightRig: {
      x0: 0.3,
      wL0: 0.095,
      wR0: 0.14,
      a0: 1.0,
      x1: 0.72,
      wL1: 0.09,
      wR1: 0.13,
      a1: 0.72,
      negX: 0.52,
      negW: 0.13,
      negA: 0.16,
      ambient: 0.14,
      tiltDeg: 0,
      toePow: 1.52,
      knee: 0.29,
    },
    params: {
      cell1: 2.15,
      depth1: 0.68,
      cell2: 1.2,
      depth2: 0.28,
      macroFloor: 0.07,
      macroSpan: 0.62,
    },
  },

  // Classic Dark (#202124, text #ffffff, AAA >= 7.0:1)
  {
    finishId: "classic-dark",
    sourceId: "classic-dark__c1",
    isDark: true,
    textHex: "#ffffff",
    process: "satin-polymer",
    stops: {
      shadowRGB: [18, 19, 22],
      midRGB: [28, 29, 33],
      highRGB: [47, 49, 55],
      glintRGB: [64, 67, 74],
    },
    bevel: {
      style: "dark-satin",
      darkRGB: [42, 44, 50],
      brightRGB: [176, 182, 194],
      row0Alpha: 0.74,
      row1Alpha: 0.86,
      row2Alpha: 0.32,
      creaseAlpha: 0.16,
      baseSpec: 0.16,
      specGain: 0.88,
    },
    lightRig: {
      x0: 0.35,
      wL0: 0.13,
      wR0: 0.19,
      a0: 0.99,
      x1: 0.8,
      wL1: 0.125,
      wR1: 0.175,
      a1: 0.56,
      negX: 0.04,
      negW: 0.16,
      negA: 0.22,
      ambient: 0.14,
      tiltDeg: 1.6,
      toePow: 1.54,
      knee: 0.28,
    },
    params: {
      cell1: 1.9,
      depth1: 0.42,
      cell2: 1.1,
      depth2: 0.18,
      normalGain: 0.86,
      microContrast: 0.22,
      fineTooth: 0.036,
      velvetSheen: 0.095,
      crownGain: 0.19,
      crownCurve: 0.13,
      macroFloor: 0.05,
      macroSpan: 0.72,
    },
  },
  {
    finishId: "classic-dark-e2",
    sourceId: "classic-dark__c2",
    isDark: true,
    textHex: "#ffffff",
    process: "micro-knurled",
    stops: {
      shadowRGB: [15, 16, 18],
      midRGB: [28, 30, 34],
      highRGB: [62, 65, 72],
      glintRGB: [84, 87, 93],
    },
    bevel: {
      style: "dark-chamfer",
      darkRGB: [40, 42, 48],
      brightRGB: [220, 226, 236],
      row0Alpha: 0.86,
      row1Alpha: 0.96,
      row2Alpha: 0.46,
      creaseAlpha: 0.22,
      baseSpec: 0.15,
      specGain: 0.95,
    },
    lightRig: {
      x0: 0.38,
      wL0: 0.088,
      wR0: 0.128,
      a0: 1.04,
      coreW: 0.044,
      coreA: 0.26,
      x1: 0.78,
      wL1: 0.078,
      wR1: 0.108,
      a1: 0.78,
      ambient: 0.14,
      tiltDeg: 2.2,
      toePow: 1.58,
      knee: 0.27,
    },
    params: {
      knurlCell: 4.6,
      knurlContrast: 0.38,
      grooveAO: 0.26,
      glintGain: 0.58,
      macroFloor: 0.05,
      macroSpan: 0.73,
    },
  },
  {
    finishId: "classic-dark-e3",
    sourceId: "classic-dark__c4",
    isDark: true,
    textHex: "#ffffff",
    process: "honed-basalt",
    stops: {
      shadowRGB: [17, 18, 20],
      midRGB: [30, 31, 34],
      highRGB: [55, 57, 61],
      glintRGB: [75, 77, 81],
    },
    bevel: {
      style: "dark-chamfer",
      darkRGB: [42, 43, 46],
      brightRGB: [178, 181, 188],
      row0Alpha: 0.74,
      row1Alpha: 0.84,
      row2Alpha: 0.36,
      creaseAlpha: 0.18,
      baseSpec: 0.2,
      specGain: 0.82,
    },
    lightRig: {
      x0: 0.34,
      wL0: 0.115,
      wR0: 0.165,
      a0: 0.98,
      x1: 0.76,
      wL1: 0.105,
      wR1: 0.145,
      a1: 0.68,
      ambient: 0.16,
      tiltDeg: 1.5,
      toePow: 1.52,
      knee: 0.28,
    },
    params: {
      macroFloor: 0.06,
      macroSpan: 0.71,
    },
  },

  // Nord Frost (#2e3440, text #ffffff, AAA >= 7.0:1)
  {
    finishId: "nord-frost",
    sourceId: "nord-frost__c1",
    isDark: true,
    textHex: "#ffffff",
    process: "bead-blasted",
    stops: {
      shadowRGB: [27, 33, 44],
      midRGB: [44, 51, 64],
      highRGB: [64, 76, 95],
      glintRGB: [75, 91, 113],
    },
    bevel: {
      style: "dark-chamfer",
      darkRGB: [62, 76, 96],
      brightRGB: [220, 240, 254],
      row0Alpha: 0.86,
      row1Alpha: 0.96,
      row2Alpha: 0.46,
      creaseAlpha: 0.2,
      baseSpec: 0.18,
      specGain: 0.92,
    },
    lightRig: {
      x0: 0.38,
      wL0: 0.098,
      wR0: 0.14,
      a0: 1.02,
      coreW: 0.044,
      coreA: 0.24,
      x1: 0.79,
      wL1: 0.088,
      wR1: 0.12,
      a1: 0.74,
      ambient: 0.15,
      tiltDeg: 2.0,
      toePow: 1.56,
      knee: 0.28,
    },
    params: {
      cell1: 2.35,
      depth1: 0.78,
      cell2: 1.25,
      depth2: 0.3,
      normalGain: 1.28,
      microContrast: 0.33,
      rimSpecGain: 0.56,
      cavityAO: 0.06,
      sparkleGain: 0.5,
      sparkleThresh: 0.76,
      crownGain: 0.14,
      macroFloor: 0.06,
      macroSpan: 0.72,
    },
  },
  {
    finishId: "nord-frost-e2",
    sourceId: "nord-frost__c2",
    isDark: true,
    textHex: "#ffffff",
    process: "frosted-directional",
    stops: {
      shadowRGB: [26, 32, 44],
      midRGB: [43, 52, 67],
      highRGB: [67, 80, 100],
      glintRGB: [76, 93, 115],
    },
    bevel: {
      style: "dark-chamfer",
      darkRGB: [60, 76, 98],
      brightRGB: [230, 244, 255],
      row0Alpha: 0.88,
      row1Alpha: 0.98,
      row2Alpha: 0.44,
      creaseAlpha: 0.2,
      baseSpec: 0.16,
      specGain: 0.95,
    },
    lightRig: {
      x0: 0.3,
      wL0: 0.066,
      wR0: 0.098,
      a0: 1.05,
      coreW: 0.036,
      coreA: 0.3,
      x1: 0.73,
      wL1: 0.065,
      wR1: 0.094,
      a1: 0.82,
      ambient: 0.15,
      tiltDeg: 2.5,
      toePow: 1.62,
      knee: 0.27,
    },
    params: {
      lFine: 44,
      lMed: 150,
      wFine: 0.76,
      wMed: 0.24,
      scratchAmp: 1.2,
      fineCount: 285,
      medCount: 86,
      normalY: 0.49,
      microContrast: 0.41,
      glintGain: 0.68,
      frostWeight: 0.4,
      bodyStrength: 0.036,
      crownGain: 0.14,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    finishId: "nord-frost-e3",
    sourceId: "nord-frost__c3",
    isDark: true,
    textHex: "#ffffff",
    process: "arctic-slate",
    stops: {
      shadowRGB: [25, 31, 42],
      midRGB: [44, 51, 65],
      highRGB: [64, 77, 96],
      glintRGB: [75, 92, 114],
    },
    bevel: {
      style: "dark-chamfer",
      darkRGB: [60, 73, 92],
      brightRGB: [206, 226, 244],
      row0Alpha: 0.78,
      row1Alpha: 0.88,
      row2Alpha: 0.38,
      creaseAlpha: 0.18,
      baseSpec: 0.2,
      specGain: 0.84,
    },
    lightRig: {
      x0: 0.42,
      wL0: 0.11,
      wR0: 0.16,
      a0: 1.0,
      x1: 0.82,
      wL1: 0.098,
      wR1: 0.138,
      a1: 0.7,
      ambient: 0.16,
      tiltDeg: 1.8,
      toePow: 1.54,
      knee: 0.28,
    },
    params: {
      macroFloor: 0.06,
      macroSpan: 0.71,
    },
  },
];

const MINIMAL_CONFIG_MAP = new Map<WeatherMinimalPbrFinishId, MinimalFinishConfig>(
  MINIMAL_CONFIGS.map((c) => [c.finishId, c]),
);

// ============================================================================
// UNIFIED PRODUCTION ENTRYPOINT
// ============================================================================

export function renderWeatherMinimalPbrIntoImageData(
  imageData: ImageData,
  finishId: WeatherMinimalPbrFinishId,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;

  const clampedDpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) ? opts.dpr : 2));
  const alphaByte = Math.max(
    0,
    Math.min(255, Math.round(Number.isFinite(opts.alphaByte) ? opts.alphaByte : 255)),
  );
  const showChamfer = opts.showChamfer;
  const isSwatch = opts.isSwatch;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);

  // ── Weather Finishes (Lab D R8 — 6 Winners) ───────────────────────────────
  const weatherScale = isSwatch ? Math.max(0.65, clampedDpr * 0.5) : clampedDpr * 0.5;
  const alphaShift = alphaByte << 24;

  switch (finishId) {
    case "rainy-day":
      renderRainyStormMistGlass(
        out32,
        W,
        H,
        hashString("rainy-day__c1") ^ 0x20261228,
        isSwatch,
        weatherScale,
        showChamfer,
        alphaByte,
        alphaShift,
      );
      return;
    case "rainy-day-e2":
      renderRainyStreakGlass(
        out32,
        W,
        H,
        hashString("rainy-day__c3") ^ 0x20261228,
        isSwatch,
        weatherScale,
        showChamfer,
        alphaByte,
        alphaShift,
      );
      return;
    case "rainy-day-e3":
      renderRainyHarborSeaGlass(
        out32,
        W,
        H,
        hashString("rainy-day__c4") ^ 0x20261228,
        isSwatch,
        weatherScale,
        showChamfer,
        alphaByte,
        alphaShift,
      );
      return;
    case "sunny-day":
      renderSunnyTravertine(
        out32,
        W,
        H,
        hashString("sunny-day__c4") ^ 0x20261228,
        isSwatch,
        weatherScale,
        showChamfer,
        alphaByte,
        alphaShift,
      );
      return;
    case "sunny-day-e2":
      renderSunnyCoastalQuartz(
        out32,
        W,
        H,
        hashString("sunny-day__c2") ^ 0x20261228,
        isSwatch,
        weatherScale,
        showChamfer,
        alphaByte,
        alphaShift,
      );
      return;
    case "sunny-day-e3":
      renderSunnyPrismaticCaustics(
        out32,
        W,
        H,
        hashString("sunny-day__c1") ^ 0x20261228,
        isSwatch,
        weatherScale,
        showChamfer,
        alphaByte,
        alphaShift,
      );
      return;
    default:
      break;
  }

  // ── Classic Minimalist & Polar Slate Finishes (Lab E1 R5 — 9 Winners) ────
  const cfg = MINIMAL_CONFIG_MAP.get(finishId);
  if (!cfg) return;

  const seed = hashString(cfg.sourceId) ^ 0x20261228;
  const lutRgb24 = buildAaaLutRgb24(
    `${cfg.sourceId}|r4|lut`,
    cfg.stops,
    cfg.isDark,
    cfg.textHex,
    7.12,
  );
  const grainScale = isSwatch ? Math.max(0.65, clampedDpr * 0.52) : clampedDpr * 0.5;
  const alphaMask = IS_LITTLE_ENDIAN ? alphaByte << 24 : alphaByte;

  switch (cfg.process) {
    case "satin-polymer":
      renderSatinPolymer(
        out32,
        W,
        H,
        cfg,
        lutRgb24,
        seed,
        isSwatch,
        grainScale,
        showChamfer,
        alphaByte,
        alphaMask,
      );
      return;
    case "bead-blasted":
      renderBeadBlasted(
        out32,
        W,
        H,
        cfg,
        lutRgb24,
        seed,
        isSwatch,
        grainScale,
        showChamfer,
        alphaByte,
        alphaMask,
      );
      return;
    case "frosted-quartz":
      renderFrostedQuartz(
        out32,
        W,
        H,
        cfg,
        lutRgb24,
        seed,
        isSwatch,
        grainScale,
        showChamfer,
        alphaByte,
        alphaMask,
      );
      return;
    case "micro-milled":
      renderMicroMilled(
        out32,
        W,
        H,
        cfg,
        lutRgb24,
        seed,
        isSwatch,
        grainScale,
        showChamfer,
        alphaByte,
        alphaMask,
      );
      return;
    case "micro-knurled":
      renderMicroKnurled(
        out32,
        W,
        H,
        cfg,
        lutRgb24,
        seed,
        isSwatch,
        grainScale,
        showChamfer,
        alphaByte,
        alphaMask,
      );
      return;
    case "honed-basalt":
      renderHonedBasalt(
        out32,
        W,
        H,
        cfg,
        lutRgb24,
        seed,
        isSwatch,
        grainScale,
        showChamfer,
        alphaByte,
        alphaMask,
      );
      return;
    case "frosted-directional":
      renderFrostedDirectional(
        out32,
        W,
        H,
        cfg,
        lutRgb24,
        seed,
        isSwatch,
        grainScale,
        showChamfer,
        alphaByte,
        alphaMask,
      );
      return;
    case "arctic-slate":
      renderArcticSlate(
        out32,
        W,
        H,
        cfg,
        lutRgb24,
        seed,
        isSwatch,
        grainScale,
        showChamfer,
        alphaByte,
        alphaMask,
      );
      return;
  }
}
