/**
 * Procedural PBR Seasonal Organic & Glacial Surface Synthesizer — Hover Bar v2.0
 *
 * Strictly CSP-safe: pure HTML5 Canvas 2D typed-array pixel-buffer synthesis into ImageData.
 * Pure procedural math with zero external assets, zero URI images, and zero runtime code execution.
 * Deterministic seeded PRNG, O(W*H) per surface (<= 14 ms @ 2360x80px @2x),
 * 2D Chromatic-Luminance L1-cached LUT (32x256 = 8192 entries) with 100% WCAG 2.1 AAA (>= 7.0:1).
 *
 * Contains the 12 jury-selected Round 8 Lab A winning finishes across Spring Blossom,
 * Summer Solstice, Autumn Ember, and Winter Frost (3 editions per theme).
 */

import type { PbrModuleRenderOpts } from "../types";

export type SeasonsPbrFinishId =
  | "spring-blossom"
  | "spring-blossom-e2"
  | "spring-blossom-e3"
  | "summer-solstice"
  | "summer-solstice-e2"
  | "summer-solstice-e3"
  | "autumn-ember"
  | "autumn-ember-e2"
  | "autumn-ember-e3"
  | "winter-frost"
  | "winter-frost-e2"
  | "winter-frost-e3";

export const SEASONS_PBR_IDS: ReadonlySet<string> = new Set<SeasonsPbrFinishId>([
  "spring-blossom",
  "spring-blossom-e2",
  "spring-blossom-e3",
  "summer-solstice",
  "summer-solstice-e2",
  "summer-solstice-e3",
  "autumn-ember",
  "autumn-ember-e2",
  "autumn-ember-e3",
  "winter-frost",
  "winter-frost-e2",
  "winter-frost-e3",
]);

type RgbTuple = readonly [r: number, g: number, b: number];
type ColorRamp4 = readonly [shadow: RgbTuple, mid: RgbTuple, high: RgbTuple, glint: RgbTuple];
type EdgeStyle = "paper" | "textile" | "stone" | "wood" | "lacquer" | "glacial";

interface StudioLightRig {
  readonly x0: number;
  readonly wL0: number;
  readonly wR0: number;
  readonly a0: number;
  readonly x1: number;
  readonly wL1: number;
  readonly wR1: number;
  readonly a1: number;
  readonly ambient: number;
}

interface SeasonsFinishBase {
  readonly id: SeasonsPbrFinishId;
  readonly seedId: string;
  readonly mode: "light" | "dark";
  readonly textHex: string;
  readonly edgeStyle: EdgeStyle;
  readonly edgeHiRGB: RgbTuple;
  readonly edgeRimRGB: RgbTuple;
  readonly rampA: ColorRamp4;
  readonly rampB: ColorRamp4;
  readonly lightRig: StudioLightRig;
}

interface WashiFiberParams {
  readonly fiberCount: number;
  readonly pulpContrast: number;
  readonly fiberRelief: number;
}

interface SilkLinenParams {
  readonly pitchX: number;
  readonly pitchY: number;
  readonly weaveDepth: number;
  readonly slubAmp: number;
  readonly silkSheen: number;
}

interface AlabasterQuartzParams {
  readonly cloudAmp: number;
  readonly veinContrast: number;
  readonly pearlSpec: number;
  readonly crystalSparkle: number;
}

interface LimePlasterParams {
  readonly trowelCount: number;
  readonly burnishGain: number;
  readonly cloudAmp: number;
  readonly limeGrit: number;
}

interface TravertineParams {
  readonly poreClusters: number;
  readonly strataAmp: number;
  readonly poreDepth: number;
  readonly gritAmp: number;
}

interface LimestoneCausticsParams {
  readonly causticGain: number;
  readonly stoneGrain: number;
}

interface CurlyMapleParams {
  readonly curlFreq: number;
  readonly chatoyance: number;
  readonly woodFiber: number;
  readonly rayFleck: number;
}

interface ShouSugiBanParams {
  readonly ridgeScale: number;
  readonly charCheck: number;
  readonly emberGlow: number;
  readonly brushRelief: number;
}

interface AmberLacquerParams {
  readonly fiberDepth: number;
  readonly amberGlow: number;
  readonly clearcoatSharp: number;
}

interface FrostedQuartzParams {
  readonly etchGrain: number;
  readonly sparkleGain: number;
  readonly glassSheen: number;
}

interface GlacialIceParams {
  readonly planeCount: number;
  readonly fractureCrisp: number;
  readonly subsurfaceDepth: number;
}

interface PolarSlateParams {
  readonly cleftFreq: number;
  readonly ledgeSharp: number;
  readonly micaSparkle: number;
  readonly tiltSlope: number;
}

type SeasonsFinishSpec =
  | (SeasonsFinishBase & { readonly process: "washi-fiber"; readonly params: WashiFiberParams })
  | (SeasonsFinishBase & { readonly process: "silk-linen"; readonly params: SilkLinenParams })
  | (SeasonsFinishBase & {
      readonly process: "alabaster-quartz";
      readonly params: AlabasterQuartzParams;
    })
  | (SeasonsFinishBase & { readonly process: "lime-plaster"; readonly params: LimePlasterParams })
  | (SeasonsFinishBase & { readonly process: "travertine"; readonly params: TravertineParams })
  | (SeasonsFinishBase & {
      readonly process: "limestone-caustics";
      readonly params: LimestoneCausticsParams;
    })
  | (SeasonsFinishBase & { readonly process: "curly-maple"; readonly params: CurlyMapleParams })
  | (SeasonsFinishBase & { readonly process: "shou-sugi-ban"; readonly params: ShouSugiBanParams })
  | (SeasonsFinishBase & { readonly process: "amber-lacquer"; readonly params: AmberLacquerParams })
  | (SeasonsFinishBase & {
      readonly process: "frosted-quartz";
      readonly params: FrostedQuartzParams;
    })
  | (SeasonsFinishBase & { readonly process: "glacial-ice"; readonly params: GlacialIceParams })
  | (SeasonsFinishBase & { readonly process: "polar-slate"; readonly params: PolarSlateParams });

interface RigLutPack {
  readonly light: Float32Array;
  readonly spec: Float32Array;
  readonly spec15: Float32Array;
  readonly rig: StudioLightRig;
}

interface MicroTables {
  readonly smooth: Float32Array;
  readonly fine: Float32Array;
  readonly spark: Float32Array;
}

interface AlabasterVeinPack {
  readonly packed: Float32Array;
}

interface CausticPack {
  readonly waveA: Float32Array;
  readonly waveB: Float32Array;
}

// ── Endianness & RGBA32 Packing ──────────────────────────────────────────────

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

function packRgba32(r: number, g: number, b: number, a = 255): number {
  if (IS_LITTLE_ENDIAN) {
    return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  }
  return (((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255)) >>> 0;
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

function applyAlphaByte(out32: Uint32Array, len: number, alphaByte: number): void {
  if (IS_LITTLE_ENDIAN) {
    const aMask = (alphaByte << 24) >>> 0;
    for (let i = 0; i < len; i++) {
      out32[i] = (((out32[i] ?? 0) & 0x00ffffff) | aMask) >>> 0;
    }
  } else {
    const aMask = alphaByte & 0xff;
    for (let i = 0; i < len; i++) {
      out32[i] = (((out32[i] ?? 0) & 0xffffff00) | aMask) >>> 0;
    }
  }
}

// ── Precomputed Math LUTs ────────────────────────────────────────────────────

const TRIG_N = 2048;
const TRIG_MASK = TRIG_N - 1;
const RAD_TO_LUT = TRIG_N / (Math.PI * 2);
const SIN_LUT = new Float32Array(TRIG_N);
const COS_LUT = new Float32Array(TRIG_N);
for (let i = 0; i < TRIG_N; i++) {
  const a = (i / TRIG_N) * Math.PI * 2;
  SIN_LUT[i] = Math.sin(a);
  COS_LUT[i] = Math.cos(a);
}

const LIP_N = 256;
const LIP_LUT = new Float32Array(LIP_N);
for (let i = 0; i < LIP_N; i++) {
  const r = Math.sqrt(i / (LIP_N - 1));
  const dr = (r - 0.88) * 9.5;
  LIP_LUT[i] = Math.exp(-dr * dr);
}

const YARN_ENV = new Float32Array(64);
const YARN_NORM = new Float32Array(64);
for (let k = 0; k < 64; k++) {
  const t = (k / 63) * Math.PI;
  YARN_ENV[k] = Math.sin(t);
  YARN_NORM[k] = Math.cos(t);
}

const LEDGE_LUT = new Float32Array(256);
const EDGE_LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const f = i / 255;
  LEDGE_LUT[i] = f ** 0.48 - f ** 4.5 * 0.4;
  EDGE_LUT[i] = f < 0.15 ? (0.15 - f) * 2.6 : 0;
}

// ── Deterministic Hashing & PRNG ─────────────────────────────────────────────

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

function periodicValue2D(x: number, y: number, px: number, py: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % px) + px) % px;
  const x1 = (x0 + 1) % px;
  const y0 = ((iy % py) + py) % py;
  const y1 = (y0 + 1) % py;
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);
  return (a + (b - a) * u + (c + (d - c) * u - (a + (b - a) * u)) * v) * 2 - 1;
}

// ── Lazy Seamless Micro-Physics Tables (Zero Cold Import Cost) ───────────────

const MICRO_W = 256;
const MICRO_H = 128;
const MICRO_WM = MICRO_W - 1;
const MICRO_HM = MICRO_H - 1;
let microTablesCache: MicroTables | null = null;

function getMicroTables(): MicroTables {
  if (microTablesCache) return microTablesCache;
  const smooth = new Float32Array(MICRO_W * MICRO_H);
  const fine = new Float32Array(MICRO_W * MICRO_H);
  const spark = new Float32Array(MICRO_W * MICRO_H);
  for (let y = 0; y < MICRO_H; y++) {
    const row = y * MICRO_W;
    for (let x = 0; x < MICRO_W; x++) {
      const m1 = periodicValue2D(x * 0.25, y * 0.25, 64, 32, 0x13579bdf);
      const m2 = periodicValue2D(x * 0.5, y * 0.5, 128, 64, 0x2468ace0);
      smooth[row + x] = m1 * 0.65 + m2 * 0.35;
      fine[row + x] = m2 * 0.6 + (hash2D(x, y, 0x9e3779b9) * 2 - 1) * 0.4;
      spark[row + x] = hash2D(x, y, 0x7f4a7c15);
    }
  }
  microTablesCache = { smooth, fine, spark };
  return microTablesCache;
}

const TILE_S = 256;
const TILE_M = TILE_S - 1;

let alabasterVeinPackCache: AlabasterVeinPack | null = null;

function getAlabasterVeinPack(): AlabasterVeinPack {
  if (alabasterVeinPackCache) return alabasterVeinPackCache;
  const val = new Float32Array(TILE_S * TILE_S);
  const packed = new Float32Array(TILE_S * TILE_S * 2);
  for (let y = 0; y < TILE_S; y++) {
    const row = y * TILE_S;
    for (let x = 0; x < TILE_S; x++) {
      const wx = x * (8 / TILE_S);
      const wy = y * (8 / TILE_S);
      const qx = periodicValue2D(wx, wy, 8, 8, 0x1234abcd) * 0.95;
      const qy = periodicValue2D(wx + 3.1, wy - 2.2, 8, 8, 0x5678ef01) * 0.85;
      const n = Math.abs(periodicValue2D(wx * 2 + qx * 2.2, wy * 2 + qy * 2.2, 16, 16, 0x9abc1234));
      const t = 1 - n * 6.5;
      const s1 = t > 0 ? t * t * t * t : 0;
      const n2 = Math.abs(
        periodicValue2D(wx * 4 - qy * 2.4, wy * 4 + qx * 2.4, 32, 32, 0xdef05678),
      );
      const t2 = 1 - n2 * 7.2;
      const s2 = t2 > 0 ? t2 * t2 * t2 * t2 * 0.55 : 0;
      val[row + x] = Math.max(s1, s2);
    }
  }
  for (let y = 0; y < TILE_S; y++) {
    const r0 = ((y - 1) & TILE_M) * TILE_S;
    const r1 = ((y + 1) & TILE_M) * TILE_S;
    const row = y * TILE_S;
    for (let x = 0; x < TILE_S; x++) {
      const idx = row + x;
      const pIdx = idx << 1;
      packed[pIdx] = val[idx] ?? 0;
      packed[pIdx + 1] = ((val[r1 + x] ?? 0) - (val[r0 + x] ?? 0)) * 0.5;
    }
  }
  alabasterVeinPackCache = { packed };
  return alabasterVeinPackCache;
}

let causticPackCache: CausticPack | null = null;

function buildCausticTile(
  cellsX: number,
  cellsY: number,
  seed: number,
  sharp: number,
): Float32Array {
  const out = new Float32Array(TILE_S * TILE_S);
  const px = new Float32Array(cellsX * cellsY);
  const py = new Float32Array(cellsX * cellsY);
  for (let cy = 0; cy < cellsY; cy++) {
    for (let cx = 0; cx < cellsX; cx++) {
      const i = cy * cellsX + cx;
      px[i] = cx + 0.5 + (hash2D(cx, cy, seed) - 0.5) * 0.86;
      py[i] = cy + 0.5 + (hash2D(cx, cy, seed ^ 0x517cc1b7) - 0.5) * 0.86;
    }
  }
  const sx = cellsX / TILE_S;
  const sy = cellsY / TILE_S;
  for (let y = 0; y < TILE_S; y++) {
    const fy = y * sy;
    const cy0 = Math.floor(fy);
    const row = y * TILE_S;
    for (let x = 0; x < TILE_S; x++) {
      const fx = x * sx;
      const cx0 = Math.floor(fx);
      let d1 = 1e9;
      let d2 = 1e9;
      for (let oy = -1; oy <= 1; oy++) {
        const ny = (((cy0 + oy) % cellsY) + cellsY) % cellsY;
        const wrapY = cy0 + oy - ny;
        for (let ox = -1; ox <= 1; ox++) {
          const nx = (((cx0 + ox) % cellsX) + cellsX) % cellsX;
          const wrapX = cx0 + ox - nx;
          const id = ny * cellsX + nx;
          const dx = (fx - ((px[id] ?? 0) + wrapX)) * 0.86;
          const dy = (fy - ((py[id] ?? 0) + wrapY)) * 1.18;
          const d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      out[row + x] = Math.exp(-sharp * edge);
    }
  }
  return out;
}

function getCausticPack(): CausticPack {
  if (causticPackCache) return causticPackCache;
  causticPackCache = {
    waveA: buildCausticTile(5, 6, 0x1010101, 5.2),
    waveB: buildCausticTile(7, 8, 0x2020202, 4.4),
  };
  return causticPackCache;
}

// ── Reusable Module-Level Scratch Pool (Zero GC Churn) ───────────────────────

type PoolKey = "fA" | "cA" | "cB" | "cC" | "cD";

const POOL: Record<PoolKey, Float32Array> = {
  fA: new Float32Array(0),
  cA: new Float32Array(0),
  cB: new Float32Array(0),
  cC: new Float32Array(0),
  cD: new Float32Array(0),
};

function ensureBuf(key: PoolKey, size: number): Float32Array {
  if (POOL[key].length < size) {
    POOL[key] = new Float32Array(size);
  }
  return POOL[key];
}

// ── Fast Deterministic Coarse-Grid Noise & Fiber Synthesis ───────────────────

function fastNoise2D(x: number, y: number, seed: number): number {
  const ix = x >= 0 ? x | 0 : (x | 0) - 1;
  const iy = y >= 0 ? y | 0 : (y | 0) - 1;
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const s = Math.imul(seed, 1442695041);
  const y0 = Math.imul(iy, 668265263) + s;
  const y1 = Math.imul(iy + 1, 668265263) + s;
  const x0 = Math.imul(ix, 374761393);
  const x1 = Math.imul(ix + 1, 374761393);

  let h = (x0 + y0) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const a = ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
  h = (x1 + y0) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const b = ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
  h = (x0 + y1) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c = ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
  h = (x1 + y1) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const d = ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;

  const ab = a + (b - a) * u;
  const cd = c + (d - c) * u;
  return (ab + (cd - ab) * v) * 2 - 1;
}

function fbm2D(x: number, y: number, seed: number, octaves = 2): number {
  let sum = fastNoise2D(x, y, seed) * 0.62;
  let norm = 0.62;
  if (octaves >= 2) {
    const x2 = x * 1.72 - y * 1.08 + 13.7;
    const y2 = x * 1.08 + y * 1.72 + 7.3;
    sum += fastNoise2D(x2, y2, seed ^ 0x9e3779b9) * 0.31;
    norm += 0.31;
  }
  return sum / norm;
}

function filmicSCurve(hdr: number, toePow = 1.48, knee = 0.3): number {
  const p = Math.max(0, hdr) ** toePow;
  return Math.min(1.0, (p / (p + knee)) * 1.18);
}

function synthHorizFibers(
  buf: Float32Array,
  W: number,
  H: number,
  lenPx: number,
  seed: number,
): void {
  const aF = Math.exp(-1 / Math.max(4, lenPx));
  const gF = Math.sqrt(3 * (1 - aF * aF));
  for (let y = 0; y < H; y++) {
    let s = splitmix32(seed ^ Math.imul(y + 17, 2654435761)) | 1;
    let e = 0;
    for (let k = 0; k < 10; k++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      e = aF * e + gF * (((s << 16) >> 16) * 3.0517578125e-5);
    }
    const row = y * W;
    for (let x = 0; x < W; x++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      e = aF * e + gF * (((s << 16) >> 16) * 3.0517578125e-5);
      buf[row + x] = e;
    }
  }
}

// ── WCAG 2.1 Colorimetry ─────────────────────────────────────────────────────

function hexToRgb(hex: string): RgbTuple {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function srgbToLin(c8: number): number {
  const c = c8 / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
}

function contrastRatioFromY(y1: number, y2: number): number {
  const hi = Math.max(y1, y2);
  const lo = Math.min(y1, y2);
  return (hi + 0.05) / (lo + 0.05);
}

// ── 12 Jury-Selected Round 8 Winning Seasonal Finishes ───────────────────────

const SEASONS_FINISHES: readonly SeasonsFinishSpec[] = [
  // THEME 1: spring-blossom (Light, #f5ede8, text #0d1117, AAA >= 7.0:1)
  {
    id: "spring-blossom",
    seedId: "spring-blossom__c1",
    process: "washi-fiber",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "paper",
    edgeHiRGB: [255, 252, 249],
    edgeRimRGB: [204, 179, 173],
    rampA: [
      [205, 186, 176],
      [231, 217, 208],
      [248, 241, 235],
      [255, 251, 247],
    ],
    rampB: [
      [194, 158, 156],
      [225, 194, 192],
      [245, 226, 224],
      [253, 245, 244],
    ],
    lightRig: {
      x0: 0.34,
      wL0: 0.13,
      wR0: 0.21,
      a0: 0.96,
      x1: 0.78,
      wL1: 0.11,
      wR1: 0.17,
      a1: 0.62,
      ambient: 0.23,
    },
    params: { fiberCount: 225, pulpContrast: 0.36, fiberRelief: 0.56 },
  },
  {
    id: "spring-blossom-e2",
    seedId: "spring-blossom__c3",
    process: "silk-linen",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "textile",
    edgeHiRGB: [255, 252, 249],
    edgeRimRGB: [204, 184, 179],
    rampA: [
      [210, 196, 188],
      [234, 223, 216],
      [249, 243, 237],
      [255, 252, 249],
    ],
    rampB: [
      [196, 165, 164],
      [227, 200, 198],
      [246, 229, 227],
      [254, 247, 246],
    ],
    lightRig: {
      x0: 0.37,
      wL0: 0.11,
      wR0: 0.17,
      a0: 0.98,
      x1: 0.77,
      wL1: 0.1,
      wR1: 0.15,
      a1: 0.66,
      ambient: 0.22,
    },
    params: { pitchX: 3.3, pitchY: 3.9, weaveDepth: 0.26, slubAmp: 0.64, silkSheen: 0.48 },
  },
  {
    id: "spring-blossom-e3",
    seedId: "spring-blossom__c2",
    process: "alabaster-quartz",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "stone",
    edgeHiRGB: [255, 253, 251],
    edgeRimRGB: [192, 172, 168],
    rampA: [
      [210, 197, 190],
      [234, 224, 217],
      [249, 244, 239],
      [255, 252, 250],
    ],
    rampB: [
      [192, 162, 160],
      [223, 198, 196],
      [244, 227, 225],
      [253, 246, 245],
    ],
    lightRig: {
      x0: 0.41,
      wL0: 0.1,
      wR0: 0.15,
      a0: 0.98,
      x1: 0.81,
      wL1: 0.09,
      wR1: 0.13,
      a1: 0.68,
      ambient: 0.22,
    },
    params: { cloudAmp: 0.36, veinContrast: 0.36, pearlSpec: 0.44, crystalSparkle: 0.32 },
  },

  // THEME 2: summer-solstice (Light, #f4e8d1, text #0d1117, AAA >= 7.0:1)
  {
    id: "summer-solstice",
    seedId: "summer-solstice__c4",
    process: "lime-plaster",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "stone",
    edgeHiRGB: [255, 251, 241],
    edgeRimRGB: [194, 172, 136],
    rampA: [
      [200, 184, 155],
      [228, 215, 190],
      [247, 239, 222],
      [254, 250, 240],
    ],
    rampB: [
      [186, 160, 122],
      [222, 201, 164],
      [245, 231, 202],
      [254, 247, 228],
    ],
    lightRig: {
      x0: 0.42,
      wL0: 0.13,
      wR0: 0.19,
      a0: 0.95,
      x1: 0.83,
      wL1: 0.11,
      wR1: 0.15,
      a1: 0.66,
      ambient: 0.22,
    },
    params: { trowelCount: 44, burnishGain: 0.58, cloudAmp: 0.34, limeGrit: 0.24 },
  },
  {
    id: "summer-solstice-e2",
    seedId: "summer-solstice__c1",
    process: "travertine",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "stone",
    edgeHiRGB: [255, 251, 240],
    edgeRimRGB: [188, 166, 130],
    rampA: [
      [206, 188, 158],
      [233, 220, 194],
      [249, 241, 222],
      [255, 250, 238],
    ],
    rampB: [
      [188, 162, 124],
      [221, 199, 162],
      [244, 230, 199],
      [253, 245, 226],
    ],
    lightRig: {
      x0: 0.38,
      wL0: 0.12,
      wR0: 0.18,
      a0: 0.96,
      x1: 0.79,
      wL1: 0.1,
      wR1: 0.15,
      a1: 0.68,
      ambient: 0.23,
    },
    params: { poreClusters: 155, strataAmp: 0.4, poreDepth: 0.48, gritAmp: 0.22 },
  },
  {
    id: "summer-solstice-e3",
    seedId: "summer-solstice__c2",
    process: "limestone-caustics",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "stone",
    edgeHiRGB: [255, 252, 242],
    edgeRimRGB: [190, 172, 140],
    rampA: [
      [196, 181, 152],
      [223, 210, 184],
      [243, 234, 215],
      [252, 248, 236],
    ],
    rampB: [
      [222, 200, 154],
      [246, 232, 195],
      [254, 248, 226],
      [255, 254, 244],
    ],
    lightRig: {
      x0: 0.44,
      wL0: 0.16,
      wR0: 0.22,
      a0: 0.9,
      x1: 0.16,
      wL1: 0.12,
      wR1: 0.17,
      a1: 0.58,
      ambient: 0.24,
    },
    params: { causticGain: 0.56, stoneGrain: 0.3 },
  },

  // THEME 3: autumn-ember (Dark, #2a1d16, text #ffffff, AAA >= 7.0:1)
  {
    id: "autumn-ember",
    seedId: "autumn-ember__c1",
    process: "curly-maple",
    mode: "dark",
    textHex: "#ffffff",
    edgeStyle: "wood",
    edgeHiRGB: [246, 166, 98],
    edgeRimRGB: [52, 28, 16],
    rampA: [
      [20, 12, 9],
      [44, 26, 16],
      [82, 49, 28],
      [102, 62, 36],
    ],
    rampB: [
      [34, 16, 9],
      [74, 37, 17],
      [126, 65, 29],
      [142, 74, 34],
    ],
    lightRig: {
      x0: 0.35,
      wL0: 0.1,
      wR0: 0.15,
      a0: 1.02,
      x1: 0.76,
      wL1: 0.09,
      wR1: 0.13,
      a1: 0.78,
      ambient: 0.2,
    },
    params: { curlFreq: 0.105, chatoyance: 0.68, woodFiber: 0.4, rayFleck: 0.38 },
  },
  {
    id: "autumn-ember-e2",
    seedId: "autumn-ember__c2",
    process: "shou-sugi-ban",
    mode: "dark",
    textHex: "#ffffff",
    edgeStyle: "wood",
    edgeHiRGB: [224, 152, 108],
    edgeRimRGB: [38, 25, 20],
    rampA: [
      [16, 14, 14],
      [38, 34, 32],
      [75, 68, 64],
      [94, 86, 81],
    ],
    rampB: [
      [36, 15, 9],
      [76, 33, 16],
      [128, 57, 26],
      [142, 67, 32],
    ],
    lightRig: {
      x0: 0.44,
      wL0: 0.1,
      wR0: 0.14,
      a0: 1.02,
      x1: 0.82,
      wL1: 0.08,
      wR1: 0.12,
      a1: 0.74,
      ambient: 0.18,
    },
    params: { ridgeScale: 0.34, charCheck: 0.56, emberGlow: 0.64, brushRelief: 0.58 },
  },
  {
    id: "autumn-ember-e3",
    seedId: "autumn-ember__c5",
    process: "amber-lacquer",
    mode: "dark",
    textHex: "#ffffff",
    edgeStyle: "lacquer",
    edgeHiRGB: [252, 184, 118],
    edgeRimRGB: [52, 24, 12],
    rampA: [
      [18, 10, 8],
      [43, 23, 13],
      [86, 47, 25],
      [108, 63, 35],
    ],
    rampB: [
      [36, 15, 8],
      [82, 37, 15],
      [136, 66, 26],
      [150, 77, 33],
    ],
    lightRig: {
      x0: 0.38,
      wL0: 0.075,
      wR0: 0.115,
      a0: 1.06,
      x1: 0.77,
      wL1: 0.068,
      wR1: 0.102,
      a1: 0.8,
      ambient: 0.16,
    },
    params: { fiberDepth: 0.52, amberGlow: 0.74, clearcoatSharp: 0.7 },
  },

  // THEME 4: winter-frost (Light, #e2edf6, text #0d1117, AAA >= 7.0:1)
  {
    id: "winter-frost",
    seedId: "winter-frost__c2",
    process: "frosted-quartz",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "glacial",
    edgeHiRGB: [255, 255, 255],
    edgeRimRGB: [140, 176, 208],
    rampA: [
      [178, 204, 226],
      [213, 231, 245],
      [241, 248, 254],
      [254, 255, 255],
    ],
    rampB: [
      [154, 189, 220],
      [194, 220, 241],
      [228, 242, 253],
      [249, 253, 255],
    ],
    lightRig: {
      x0: 0.39,
      wL0: 0.09,
      wR0: 0.14,
      a0: 1.02,
      x1: 0.79,
      wL1: 0.08,
      wR1: 0.12,
      a1: 0.74,
      ambient: 0.18,
    },
    params: { etchGrain: 0.38, sparkleGain: 0.56, glassSheen: 0.56 },
  },
  {
    id: "winter-frost-e2",
    seedId: "winter-frost__c1",
    process: "glacial-ice",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "glacial",
    edgeHiRGB: [255, 255, 255],
    edgeRimRGB: [130, 174, 210],
    rampA: [
      [180, 208, 232],
      [216, 234, 247],
      [242, 249, 254],
      [255, 255, 255],
    ],
    rampB: [
      [142, 188, 224],
      [184, 217, 242],
      [221, 239, 252],
      [246, 252, 255],
    ],
    lightRig: {
      x0: 0.36,
      wL0: 0.11,
      wR0: 0.16,
      a0: 0.98,
      x1: 0.78,
      wL1: 0.09,
      wR1: 0.14,
      a1: 0.74,
      ambient: 0.22,
    },
    params: { planeCount: 42, fractureCrisp: 0.64, subsurfaceDepth: 0.8 },
  },
  {
    id: "winter-frost-e3",
    seedId: "winter-frost__c3",
    process: "polar-slate",
    mode: "light",
    textHex: "#0d1117",
    edgeStyle: "glacial",
    edgeHiRGB: [254, 255, 255],
    edgeRimRGB: [136, 170, 204],
    rampA: [
      [174, 198, 221],
      [211, 229, 244],
      [240, 248, 254],
      [254, 255, 255],
    ],
    rampB: [
      [146, 181, 215],
      [186, 215, 238],
      [223, 240, 252],
      [247, 253, 255],
    ],
    lightRig: {
      x0: 0.34,
      wL0: 0.105,
      wR0: 0.155,
      a0: 0.98,
      x1: 0.74,
      wL1: 0.095,
      wR1: 0.145,
      a1: 0.76,
      ambient: 0.21,
    },
    params: { cleftFreq: 0.34, ledgeSharp: 0.56, micaSparkle: 0.46, tiltSlope: 0.07 },
  },
];

const SEASONS_FINISH_MAP = new Map<SeasonsPbrFinishId, SeasonsFinishSpec>(
  SEASONS_FINISHES.map((spec) => [spec.id, spec]),
);

// ── 2D Chromatic-Luminance L1-Cached LUT (32 chroma x 256 luminance = 8192) ──

const LUT2D_CACHE = new Map<SeasonsPbrFinishId, Uint32Array>();

function clampColorToWCAG(
  r: number,
  g: number,
  b: number,
  mode: "light" | "dark",
  textY: number,
  targetCR: number,
): RgbTuple {
  let cr = r;
  let cg = g;
  let cb = b;
  if (mode === "dark") {
    const maxY = (textY + 0.05) / targetCR - 0.05;
    const y = relativeLuminance(cr, cg, cb);
    if (y > maxY && y > 0.0005) {
      const k = (maxY / y) ** (1 / 2.25);
      cr *= k;
      cg *= k;
      cb *= k;
    }
    let ri = Math.max(0, Math.min(255, Math.round(cr)));
    let gi = Math.max(0, Math.min(255, Math.round(cg)));
    let bi = Math.max(0, Math.min(255, Math.round(cb)));
    while (
      contrastRatioFromY(textY, relativeLuminance(ri, gi, bi)) < targetCR &&
      (ri > 0 || gi > 0 || bi > 0)
    ) {
      if (gi > 0) gi--;
      if (ri > 0) ri--;
      if (bi > 0) bi--;
    }
    return [ri, gi, bi];
  }

  const minY = targetCR * (textY + 0.05) - 0.05;
  const y = relativeLuminance(cr, cg, cb);
  if (y < minY) {
    const alpha = Math.min(1, (minY - y) / Math.max(0.01, 1.0 - y));
    const lift = alpha ** 0.55;
    cr += (255 - cr) * lift;
    cg += (255 - cg) * lift;
    cb += (255 - cb) * lift;
  }
  let ri = Math.max(0, Math.min(255, Math.round(cr)));
  let gi = Math.max(0, Math.min(255, Math.round(cg)));
  let bi = Math.max(0, Math.min(255, Math.round(cb)));
  while (
    contrastRatioFromY(textY, relativeLuminance(ri, gi, bi)) < targetCR &&
    (ri < 255 || gi < 255 || bi < 255)
  ) {
    if (gi < 255) gi++;
    if (ri < 255) ri++;
    if (bi < 255) bi++;
  }
  return [ri, gi, bi];
}

function buildChromaticLut2D(spec: SeasonsFinishSpec): Uint32Array {
  const cached = LUT2D_CACHE.get(spec.id);
  if (cached) return cached;

  const lut = new Uint32Array(32 * 256);
  const [tR, tG, tB] = hexToRgb(spec.textHex);
  const textY = relativeLuminance(tR, tG, tB);
  const targetCR = spec.mode === "dark" ? 7.12 : 7.8;

  const [sA, mA, hA, gA] = spec.rampA;
  const [sB, mB, hB, gB] = spec.rampB;

  for (let c = 0; c < 32; c++) {
    const u = c / 31;
    const sR = sA[0] + (sB[0] - sA[0]) * u;
    const sG = sA[1] + (sB[1] - sA[1]) * u;
    const sB2 = sA[2] + (sB[2] - sA[2]) * u;

    const mR = mA[0] + (mB[0] - mA[0]) * u;
    const mG = mA[1] + (mB[1] - mA[1]) * u;
    const mB2 = mA[2] + (mB[2] - mA[2]) * u;

    let hR = hA[0] + (hB[0] - hA[0]) * u;
    let hG = hA[1] + (hB[1] - hA[1]) * u;
    let hB2 = hA[2] + (hB[2] - hA[2]) * u;

    let gR = gA[0] + (gB[0] - gA[0]) * u;
    let gG = gA[1] + (gB[1] - gA[1]) * u;
    let gB2 = gA[2] + (gB[2] - gA[2]) * u;

    if (spec.mode === "dark") {
      const maxSafeY = (textY + 0.05) / targetCR - 0.05;
      const gY = relativeLuminance(gR, gG, gB2);
      if (gY > maxSafeY && gY > 0.001) {
        const k = (maxSafeY / gY) ** (1 / 2.24);
        gR *= k;
        gG *= k;
        gB2 *= k;
      }
      const hY = relativeLuminance(hR, hG, hB2);
      if (hY > maxSafeY * 0.9 && hY > 0.001) {
        const k = ((maxSafeY * 0.9) / hY) ** (1 / 2.24);
        hR *= k;
        hG *= k;
        hB2 *= k;
      }
    }

    const rowBase = c << 8;
    for (let l = 0; l < 256; l++) {
      const t = l / 255;
      let r: number;
      let g: number;
      let b: number;
      if (t < 0.42) {
        const k = t / 0.42;
        const e = k * 0.86 + k * k * (3 - 2 * k) * 0.14;
        r = sR + (mR - sR) * e;
        g = sG + (mG - sG) * e;
        b = sB2 + (mB2 - sB2) * e;
      } else if (t < 0.84) {
        const k = (t - 0.42) / 0.42;
        const e = k * 0.84 + k * k * (3 - 2 * k) * 0.16;
        r = mR + (hR - mR) * e;
        g = mG + (hG - mG) * e;
        b = mB2 + (hB2 - mB2) * e;
      } else {
        const k = (t - 0.84) / 0.16;
        r = hR + (gR - hR) * k;
        g = hG + (gG - hG) * k;
        b = hB2 + (gB2 - hB2) * k;
      }

      const [ri, gi, bi] = clampColorToWCAG(r, g, b, spec.mode, textY, targetCR);
      lut[rowBase + l] = packRgba32(ri, gi, bi, 255);
    }
  }

  LUT2D_CACHE.set(spec.id, lut);
  return lut;
}

// ── Studio Softbox Rig LUT ───────────────────────────────────────────────────

const RIG_CACHE = new Map<SeasonsPbrFinishId, RigLutPack>();

function softboxLobe(u: number, center: number, wL: number, wR: number): number {
  const d = u - center;
  const w = d < 0 ? wL : wR;
  const z = d / w;
  const z2 = z * z;
  return 1 / (1 + z2 * (1 + 0.36 * z2));
}

function getRigLut(spec: SeasonsFinishSpec): RigLutPack {
  const cached = RIG_CACHE.get(spec.id);
  if (cached) return cached;

  const rig = spec.lightRig;
  const N = 512;
  const light = new Float32Array(N);
  const specArr = new Float32Array(N);
  const spec15 = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const u = -0.15 + (i / (N - 1)) * 1.3;
    const b0 = rig.a0 * softboxLobe(u, rig.x0, rig.wL0, rig.wR0);
    const b1 = rig.a1 * softboxLobe(u, rig.x1, rig.wL1, rig.wR1);
    const edgeFill = 0.08 * softboxLobe(u, rig.x0 > 0.5 ? 0.04 : 0.96, 0.12, 0.12);
    const hdr = Math.max(0, rig.ambient + b0 + b1 + edgeFill);
    const lv = Math.fround(filmicSCurve(hdr, 1.46, 0.3));
    light[i] = lv;
    const pk = Math.max(0, (lv - 0.25) / 0.75);
    const sp = Math.min(1.15, 0.15 + pk * pk * 0.98);
    specArr[i] = sp;
    spec15[i] = sp * Math.sqrt(sp);
  }

  const pack: RigLutPack = { light, spec: specArr, spec15, rig };
  RIG_CACHE.set(spec.id, pack);
  return pack;
}

// ── Material-Aware Top Optical Edge Bevel (Strictly y=0..3, Clean Bottom) ────

function applyMaterialTopEdge(
  out32: Uint32Array,
  W: number,
  H: number,
  spec: SeasonsFinishBase,
  lightArr: Float32Array,
): void {
  if (H < 10) return;
  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(20, W * 0.04);
  const [hiR, hiG, hiB] = spec.edgeHiRGB;
  const [rimR, rimG, rimB] = spec.edgeRimRGB;
  const style = spec.edgeStyle;

  let a0: number;
  let a1: number;
  let a2: number;
  let a3: number;
  if (style === "paper" || style === "textile") {
    a0 = 0.18;
    a1 = 0.52;
    a2 = 0.25;
    a3 = 0.05;
  } else if (style === "glacial") {
    a0 = 0.36;
    a1 = 0.95;
    a2 = 0.58;
    a3 = 0.14;
  } else if (style === "lacquer") {
    a0 = 0.78;
    a1 = 0.95;
    a2 = 0.45;
    a3 = 0.14;
  } else {
    a0 = spec.mode === "dark" ? 0.65 : 0.27;
    a1 = spec.mode === "dark" ? 0.85 : 0.79;
    a2 = spec.mode === "dark" ? 0.39 : 0.43;
    a3 = spec.mode === "dark" ? 0.11 : 0.09;
  }

  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const ri = ((u + 0.15) * 393.0769) | 0;
    const L = lightArr[ri < 0 ? 0 : Math.min(ri, 511)] ?? 0;
    let cf = 1;
    if (x < cornerFadePx) cf = x / cornerFadePx;
    else if (x > W - 1 - cornerFadePx) cf = (W - 1 - x) / cornerFadePx;

    const specStrength = Math.min(1, 0.24 + L * 0.86);

    if (spec.mode === "light") {
      {
        const p = out32[x] ?? 0;
        const a = a0 * cf;
        const ia = 1 - a;
        out32[x] = packRgba32(
          (unpackR(p) * ia + rimR * a) | 0,
          (unpackG(p) * ia + rimG * a) | 0,
          (unpackB(p) * ia + rimB * a) | 0,
        );
      }
      const cR = rimR + (hiR - rimR) * (0.45 + 0.55 * specStrength);
      const cG = rimG + (hiG - rimG) * (0.45 + 0.55 * specStrength);
      const cB = rimB + (hiB - rimB) * (0.45 + 0.55 * specStrength);
      for (let y = 1; y <= 2; y++) {
        const idx = y * W + x;
        const p = out32[idx] ?? 0;
        const a = (y === 1 ? a1 : a2) * cf * (0.65 + 0.35 * specStrength);
        const ia = 1 - a;
        out32[idx] = packRgba32(
          Math.min(255, (unpackR(p) * ia + cR * a) | 0),
          Math.min(255, (unpackG(p) * ia + cG * a) | 0),
          Math.min(255, (unpackB(p) * ia + cB * a) | 0),
        );
      }
      if (a3 > 0) {
        const idx = 3 * W + x;
        const p = out32[idx] ?? 0;
        const a = a3 * cf;
        const ia = 1 - a;
        out32[idx] = packRgba32(
          (unpackR(p) * ia + rimR * a) | 0,
          (unpackG(p) * ia + rimG * a) | 0,
          (unpackB(p) * ia + rimB * a) | 0,
        );
      }
    } else {
      const cR = rimR + (hiR - rimR) * specStrength;
      const cG = rimG + (hiG - rimG) * specStrength;
      const cB = rimB + (hiB - rimB) * specStrength;
      for (let y = 0; y < 3; y++) {
        const idx = y * W + x;
        const p = out32[idx] ?? 0;
        const a = (y === 0 ? a0 : y === 1 ? a1 : a2) * cf;
        const ia = 1 - a;
        out32[idx] = packRgba32(
          Math.min(255, (unpackR(p) * ia + cR * a) | 0),
          Math.min(255, (unpackG(p) * ia + cG * a) | 0),
          Math.min(255, (unpackB(p) * ia + cB * a) | 0),
        );
      }
      const idx3 = 3 * W + x;
      const p3 = out32[idx3] ?? 0;
      const mul = 1 - a3 * cf;
      out32[idx3] = packRgba32(
        (unpackR(p3) * mul) | 0,
        (unpackG(p3) * mul) | 0,
        (unpackB(p3) * mul) | 0,
      );
    }
  }
}

function computeMacroSpan(
  rig: StudioLightRig,
  isMacro: boolean,
): { readonly uOff: number; readonly uSpan: number } {
  if (!isMacro) return { uOff: 0, uSpan: 1 };
  const uSpan = 0.42;
  const uOff = Math.max(0.02, Math.min(1 - uSpan - 0.02, rig.x0 - 0.21));
  return { uOff, uSpan };
}

// ═════════════════════════════════════════════════════════════════════════════
// THEME 1 PROCESS RENDERERS: SPRING BLOSSOM
// ═════════════════════════════════════════════════════════════════════════════

// 1. Echizen Sakura Washi ("spring-blossom")
function renderWashiFiber(
  out32: Uint32Array,
  W: number,
  H: number,
  params: WashiFiberParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { smooth: microSmooth, fine: microFine, spark: microSpark } = getMicroTables();
  const N = W * H;
  const hBuf = ensureBuf("fA", N);
  hBuf.fill(0, 0, N);

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const pulpC = ensureBuf("cA", cw * ch);
  const petalC = ensureBuf("cB", cw * ch);
  const s1 = splitmix32(seed ^ 0x11223344);
  const s2 = splitmix32(seed ^ 0x55667788);
  const invZ = 1 / zoom;

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      pulpC[rOff + cx] = fbm2D(wx * 0.024, wy * 0.036, s1, 2);
      petalC[rOff + cx] = 0.28 + fbm2D(wx * 0.0056 + 4.1, wy * 0.015 - 2.3, s2, 2) * 0.3;
    }
  }

  let sr = splitmix32(seed ^ 0x9e3779b9) | 1;
  const rnd = (): number => {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    return (sr >>> 0) * 2.3283064365386963e-10;
  };

  const petalCount = isMacro ? 11 : 32;
  for (let i = 0; i < petalCount; i++) {
    const cx = rnd() * cw;
    const cy = rnd() * ch;
    const rx = (1.8 + rnd() * 3.2) * zoom;
    const ry = (0.9 + rnd() * 1.6) * zoom;
    const ang = (rnd() - 0.5) * 1.4;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const rad = Math.max(rx, ry);
    const x0 = Math.max(0, Math.floor(cx - rad - 1));
    const x1 = Math.min(cw - 1, Math.ceil(cx + rad + 1));
    const y0 = Math.max(0, Math.floor(cy - rad - 1));
    const y1 = Math.min(ch - 1, Math.ceil(cy + rad + 1));
    const invRx = 1 / rx;
    const invRy = 1 / ry;
    const amp = 0.44 + rnd() * 0.44;
    for (let py = y0; py <= y1; py++) {
      const pRow = py * cw;
      const dy0 = py - cy;
      for (let px = x0; px <= x1; px++) {
        const dx0 = px - cx;
        const u = (dx0 * ca + dy0 * sa) * invRx;
        const v = (-dx0 * sa + dy0 * ca) * invRy;
        const d2 = u * u + v * v;
        if (d2 < 1) {
          petalC[pRow + px] = (petalC[pRow + px] ?? 0) + (1 - d2) * (1 - d2) * amp;
        }
      }
    }
  }

  const areaScale = (W * H) / (2360 * 80);
  const fCount = Math.max(50, Math.round(params.fiberCount * (isMacro ? 0.54 : areaScale * 0.85)));
  for (let i = 0; i < fCount; i++) {
    const x0 = rnd() * (W + 100) - 50;
    const y0 = rnd() * (H + 24) - 12;
    const isBroad = i < fCount * 0.28;
    const len = (isBroad ? 52 + rnd() * 98 : 26 + rnd() * 82) * zoom;
    const ang = (rnd() - 0.5) * 1.45 + (rnd() > 0.72 ? 1.12 : 0);
    const curve = (rnd() - 0.5) * 0.72;
    const wiggleAmp = (1.2 + rnd() * 2.5) * zoom;
    const wiggleFreq = 5.5 + rnd() * 10.5;
    const wigglePhase = rnd() * 6.28;
    const x2 = x0 + Math.cos(ang) * len;
    const y2 = y0 + Math.sin(ang) * len;
    const x1 = (x0 + x2) * 0.5 - Math.sin(ang) * len * curve * 0.48;
    const y1 = (y0 + y2) * 0.5 + Math.cos(ang) * len * curve * 0.48;
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);

    const amp = (isBroad ? 0.72 : 0.46) + rnd() * 0.46;
    const steps = Math.max(12, Math.ceil(len * 0.8));
    const invSteps = 1 / steps;

    for (let st = 0; st <= steps; st++) {
      const t = st * invSteps;
      const omt = 1 - t;
      const wOff =
        (SIN_LUT[((t * wiggleFreq + wigglePhase) * RAD_TO_LUT) & TRIG_MASK] ?? 0) * wiggleAmp;
      const px = omt * omt * x0 + 2 * omt * t * x1 + t * t * x2 + nx * wOff;
      const py = omt * omt * y0 + 2 * omt * t * y1 + t * t * y2 + ny * wOff;
      const ix = px | 0;
      const iy = py | 0;
      if (ix < 2 || ix >= W - 2 || iy < 2 || iy >= H - 2) continue;

      const env = SIN_LUT[(t * Math.PI * RAD_TO_LUT) & TRIG_MASK] ?? 0;
      const val = amp * env;
      const idx = iy * W + ix;
      hBuf[idx] = (hBuf[idx] ?? 0) + val * 0.76;
      if (isBroad) {
        hBuf[idx + 1] = (hBuf[idx + 1] ?? 0) + val * 0.48;
        hBuf[idx + W] = (hBuf[idx + W] ?? 0) + val * 0.5;
        hBuf[idx - W] = (hBuf[idx - W] ?? 0) + val * 0.34;
      } else {
        hBuf[idx + W] = (hBuf[idx + W] ?? 0) + val * 0.36;
      }
    }
  }

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const pulpCst = params.pulpContrast;
  const fRel = params.fiberRelief;
  let dith = splitmix32(seed ^ 0x4cf5ad43) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const vShear = (y * invH - 0.5) * 0.04;
    const mRow = ((y * invZ) & MICRO_HM) * MICRO_W;
    const mShift = (y * 19) & MICRO_WM;

    let pulp = 0;
    let dPulp = 0;
    let petal = 0;
    let dPetal = 0;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      if ((x & 7) === 0) {
        const cx0 = x >> 3;
        const i0 = cR0 + cx0;
        const i1 = cR1 + cx0;
        pulp = (pulpC[i0] ?? 0) * omfy + (pulpC[i1] ?? 0) * fy;
        dPulp = ((pulpC[i0 + 1] ?? 0) * omfy + (pulpC[i1 + 1] ?? 0) * fy - pulp) * 0.125;
        petal = (petalC[i0] ?? 0) * omfy + (petalC[i1] ?? 0) * fy;
        dPetal = ((petalC[i0 + 1] ?? 0) * omfy + (petalC[i1 + 1] ?? 0) * fy - petal) * 0.125;
      }

      const mx = (((x * invZ) | 0) + mShift) & MICRO_WM;
      const micro = (microSmooth[mRow + mx] ?? 0) * 0.072 + (microFine[mRow + mx] ?? 0) * 0.04;
      const bark = (microSpark[mRow + ((mx + 113) & MICRO_WM)] ?? 0) > 0.992 ? -0.14 : 0;

      const fh = hBuf[idx] ?? 0;
      const dHdy = fh - (hBuf[prevRow + x] ?? 0);
      const dHdx = x > 0 ? fh - (hBuf[idx - 1] ?? 0) : 0;

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const studioL = rigL[ri < 0 ? 0 : Math.min(ri, 511)] ?? 0;

      const fhCap = Math.min(fh, 1.3);
      const fiberLight = fhCap * 0.12 + (dHdy * 0.3 + dHdx * 0.1) * fRel;
      const rawL = 0.22 + 0.56 * studioL + pulp * pulpCst * 0.56 + micro + fiberLight + bark;
      let C = petal - fhCap * 0.16 + (1 - studioL) * 0.14;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[idx] = lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      pulp += dPulp;
      petal += dPetal;
    }
  }
}

// 2. Morning Dew Silk-Linen ("spring-blossom-e2")
function renderSilkLinen(
  out32: Uint32Array,
  W: number,
  H: number,
  params: SilkLinenParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  const pitchX = params.pitchX * zoom;
  const pitchY = params.pitchY * zoom;
  const invPX = 1 / pitchX;
  const invPY = 1 / pitchY;

  const numCols = Math.ceil(W * invPX) + 4;
  const numRows = Math.ceil(H * invPY) + 4;
  const colTone = ensureBuf("cA", numCols);
  const rowSlub = ensureBuf("cB", numRows);
  const s1 = splitmix32(seed ^ 0x3c6ef372);
  const s2 = splitmix32(seed ^ 0xa54ff53a);

  for (let i = 0; i < numCols; i++) colTone[i] = (hash2D(i, 1, s1) - 0.5) * 2;
  for (let j = 0; j < numRows; j++) rowSlub[j] = (hash2D(1, j, s2) - 0.5) * 2;

  const N = W * H;
  const slubField = ensureBuf("fA", N);
  synthHorizFibers(slubField, W, H, 115 * zoom, seed ^ 0x445566);

  if (H >= 4) {
    let sr = splitmix32(seed ^ 0x77119933) | 1;
    const rnd = (): number => {
      sr ^= sr << 13;
      sr ^= sr >>> 17;
      sr ^= sr << 5;
      return (sr >>> 0) * 2.3283064365386963e-10;
    };
    const slubCount = isMacro ? 55 : 210;
    for (let i = 0; i < slubCount; i++) {
      const sy = 1 + ((rnd() * (H - 3)) | 0);
      const sLen = ((28 + rnd() * 140) * zoom) | 0;
      const sx0 = (rnd() * (W + sLen) - sLen * 0.5) | 0;
      const amp = (0.65 + rnd() * 0.95) * (rnd() > 0.35 ? 1 : -0.55);
      const xStart = Math.max(sx0, 0);
      const xEnd = Math.min(sx0 + sLen, W);
      const invL = 1 / Math.max(1, sLen);
      const r0 = sy * W;
      const r1 = (sy + 1) * W;
      for (let x = xStart; x < xEnd; x++) {
        const t = (x - sx0) * invL;
        const env = SIN_LUT[(t * Math.PI * RAD_TO_LUT) & TRIG_MASK] ?? 0;
        const v = amp * env * env;
        slubField[r0 + x] = (slubField[r0 + x] ?? 0) + v;
        slubField[r1 + x] = (slubField[r1 + x] ?? 0) + v * 0.48;
      }
    }
  }

  const weaveD = params.weaveDepth;
  const slubA = params.slubAmp;
  const silkS = params.silkSheen;
  let dith = splitmix32(seed ^ 0x510e527f) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const vShear = (y * invH - 0.5) * 0.04;
    const wyF = y * invPY;
    const rIdx = wyF | 0;
    const fyIdx = ((wyF - rIdx) * 63) | 0;
    const wEnvY = YARN_ENV[fyIdx] ?? 0;
    const wNormY = YARN_NORM[fyIdx] ?? 0;
    const rSlub = rowSlub[rIdx] ?? 0;

    for (let x = 0; x < W; x++) {
      const idx = row + x;
      const wxF = x * invPX + 1.0;
      const cIdx = wxF | 0;
      const fxIdx = ((wxF - cIdx) * 63) | 0;
      const wEnvX = YARN_ENV[fxIdx] ?? 0;
      const wNormX = YARN_NORM[fxIdx] ?? 0;
      const cTone = colTone[cIdx] ?? 0;

      const slub = slubField[idx] ?? 0;
      const dSlubY = slub - (slubField[prevRow + x] ?? 0);

      const warpUp = ((cIdx + rIdx) & 1) === 0;
      const fineWeave = warpUp
        ? (wEnvX * 0.55 + wEnvY * 0.45 - 0.54) * 0.42 + wNormX * 0.14
        : (wEnvY * 0.65 + wEnvX * 0.35 - 0.54) * 0.48 + wNormY * 0.24;

      const slubRelief = slub * 0.16 * slubA + dSlubY * 0.32 * slubA;
      const aniso = (0.55 + 0.45 * wEnvY) * (0.85 + (slub > 0 ? slub * 0.38 : 0));

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const rawL =
        0.22 +
        0.54 * studioL +
        (fineWeave * weaveD + slubRelief) * (0.55 + 0.55 * studioL) +
        aniso * specL * silkS * 0.24;

      const baseC = warpUp ? 0.34 + cTone * 0.12 : 0.62 + rSlub * 0.16;
      let C = baseC + slub * 0.18 - aniso * specL * 0.22 + (1 - studioL) * 0.14;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[idx] = lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;
    }
  }
}

// 3. Blossom Honed Alabaster ("spring-blossom-e3")
function renderAlabasterQuartz(
  out32: Uint32Array,
  W: number,
  H: number,
  params: AlabasterQuartzParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { packed: veinPacked } = getAlabasterVeinPack();
  const { smooth: microSmooth, spark: microSpark } = getMicroTables();
  const invZ = 1 / zoom;

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const cloudC = ensureBuf("cA", cw * ch);
  const deepVeinC = ensureBuf("cB", cw * ch);
  const warpXC = ensureBuf("cC", cw * ch);
  const warpYC = ensureBuf("cD", cw * ch);

  const s1 = splitmix32(seed ^ 0x243f6a88);
  const s2 = splitmix32(seed ^ 0x85a308d3);
  const s3 = splitmix32(seed ^ 0x13198a2e);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      const qx = fbm2D(wx * 0.0048, wy * 0.014, s1, 2);
      const qy = fbm2D(wx * 0.0048 + 8.4, wy * 0.014 + 3.7, s2, 2);
      cloudC[rOff + cx] = fbm2D(wx * 0.0072 + qx * 2.2, wy * 0.02 + qy * 1.5, s3, 2);
      const vDeep = Math.abs(
        fbm2D(wx * 0.0062 + qx * 3.1, wy * 0.024 + qy * 2.0 + 5.2, s1 ^ 0x777, 2),
      );
      const d1 = 1 - vDeep * 2.9;
      deepVeinC[rOff + cx] = d1 > 0 ? d1 * d1 * d1 : 0;
      warpXC[rOff + cx] = wx * 0.36 + wy * 0.16 + qx * 46.0;
      warpYC[rOff + cx] = wy * 0.92 + wx * 0.14 + qy * 44.0;
    }
  }

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const cloudAmp = params.cloudAmp;
  const veinCst = params.veinContrast;
  const pearlSpec = params.pearlSpec;
  const spkGain = params.crystalSparkle;
  let dith = splitmix32(seed ^ 0x62a9d9ed) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const vShear = (y * invH - 0.5) * 0.05;
    const mRow = ((y * invZ) & MICRO_HM) * MICRO_W;

    let cloud = 0;
    let dCloud = 0;
    let dVein = 0;
    let dDVein = 0;
    let txF = 0;
    let dTxF = 0;
    let tyF = 0;
    let dTyF = 0;
    for (let x = 0; x < W; x++) {
      if ((x & 7) === 0) {
        const cx0 = x >> 3;
        const i0 = cR0 + cx0;
        const i1 = cR1 + cx0;
        cloud = (cloudC[i0] ?? 0) * omfy + (cloudC[i1] ?? 0) * fy;
        dCloud = ((cloudC[i0 + 1] ?? 0) * omfy + (cloudC[i1 + 1] ?? 0) * fy - cloud) * 0.125;
        dVein = (deepVeinC[i0] ?? 0) * omfy + (deepVeinC[i1] ?? 0) * fy;
        dDVein = ((deepVeinC[i0 + 1] ?? 0) * omfy + (deepVeinC[i1 + 1] ?? 0) * fy - dVein) * 0.125;
        txF = (warpXC[i0] ?? 0) * omfy + (warpXC[i1] ?? 0) * fy;
        dTxF = ((warpXC[i0 + 1] ?? 0) * omfy + (warpXC[i1 + 1] ?? 0) * fy - txF) * 0.125;
        tyF = (warpYC[i0] ?? 0) * omfy + (warpYC[i1] ?? 0) * fy;
        dTyF = ((warpYC[i0 + 1] ?? 0) * omfy + (warpYC[i1 + 1] ?? 0) * fy - tyF) * 0.125;
      }

      const pIdx = ((((tyF | 0) & TILE_M) << 8) | ((txF | 0) & TILE_M)) << 1;
      const veinMask = 0.45 + 0.55 * (cloud > -0.5 ? (cloud + 0.5) * 0.65 : 0);
      const sVein = (veinPacked[pIdx] ?? 0) * veinMask;
      const dSVy = (veinPacked[pIdx + 1] ?? 0) * veinMask;

      const mx = ((x * invZ) | 0) & MICRO_WM;
      const microStone = (microSmooth[mRow + mx] ?? 0) * 0.036;
      const spH = microSpark[mRow + ((mx + 41) & MICRO_WM)] ?? 0;

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const sparkle = spH > 0.966 ? (spH - 0.966) * 6.2 * specL * spkGain : 0;
      const pearlHighlight = specL * specL * pearlSpec * (0.45 + 0.55 * (0.5 + 0.5 * cloud));

      const rawL =
        0.21 +
        0.56 * studioL +
        cloud * cloudAmp * 0.54 -
        dVein * veinCst * 0.52 -
        sVein * 0.11 +
        dSVy * 0.42 +
        sVein * specL * 0.34 +
        pearlHighlight * 0.27 +
        microStone +
        sparkle;

      let C =
        0.28 +
        dVein * 0.68 +
        sVein * 0.3 -
        cloud * 0.3 +
        (1 - studioL) * 0.18 -
        pearlHighlight * 0.25;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[row + x] =
        lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      cloud += dCloud;
      dVein += dDVein;
      txF += dTxF;
      tyF += dTyF;
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// THEME 2 PROCESS RENDERERS: SUMMER SOLSTICE
// ═════════════════════════════════════════════════════════════════════════════

// 4. Mediterranean Lime Plaster ("summer-solstice")
function renderLimePlaster(
  out32: Uint32Array,
  W: number,
  H: number,
  params: LimePlasterParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { smooth: microSmooth, fine: microFine, spark: microSpark } = getMicroTables();
  const invZ = 1 / zoom;

  const cw = Math.ceil(W * 0.25) + 2;
  const ch = Math.ceil(H * 0.25) + 2;
  const trowelH = ensureBuf("cA", cw * ch);
  const burnishC = ensureBuf("cB", cw * ch);
  const cloudC = ensureBuf("cC", cw * ch);
  trowelH.fill(0, 0, cw * ch);
  burnishC.fill(0, 0, cw * ch);

  const s1 = splitmix32(seed ^ 0x31415926);
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 4 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 4 * invZ;
      cloudC[rOff + cx] = fastNoise2D(wx * 0.0075, wy * 0.017, s1);
    }
  }

  const tCount = Math.max(18, Math.round(params.trowelCount * (isMacro ? 0.5 : 1.0)));
  let sr = splitmix32(seed ^ 0xdeadbeef) | 1;
  const rnd = (): number => {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    return (sr >>> 0) * 2.3283064365386963e-10;
  };

  for (let i = 0; i < tCount; i++) {
    const cx = rnd() * cw;
    const cy = rnd() * ch;
    const radX = (26 + rnd() * 44) * zoom;
    const radY = (5.0 + rnd() * 10.5) * zoom;
    const ang = (rnd() - 0.5) * 0.42;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const tone = rnd() * 0.65 + 0.35;
    const sign = rnd() > 0.44 ? 1 : -1;

    const minX = Math.max(0, Math.floor(cx - radX - 2));
    const maxX = Math.min(cw - 1, Math.ceil(cx + radX + 2));
    const minY = Math.max(0, Math.floor(cy - radY - 4));
    const maxY = Math.min(ch - 1, Math.ceil(cy + radY + 4));
    const invRX = 1 / radX;
    const invRY = 1 / radY;

    for (let py = minY; py <= maxY; py++) {
      const pRow = py * cw;
      const dy0 = py - cy;
      for (let px = minX; px <= maxX; px++) {
        const dx0 = px - cx;
        const rx = (dx0 * cosA + dy0 * sinA) * invRX;
        const ry = (-dx0 * sinA + dy0 * cosA) * invRY;
        const r2 = rx * rx + ry * ry;
        if (r2 >= 1) continue;
        const w = 1 - r2;
        const arcMask = rx * 0.45 - ry * 0.55 + 0.75;
        const lip = (LIP_LUT[(r2 * 255) | 0] ?? 0) * 0.9 * Math.max(arcMask, 0);
        const idx = pRow + px;
        trowelH[idx] = (trowelH[idx] ?? 0) * 0.52 + (w * 0.44 * sign + lip) * 0.74;
        const bVal = w * tone;
        const curBurn = burnishC[idx] ?? 0;
        if (bVal > curBurn) burnishC[idx] = curBurn * 0.3 + bVal * 0.7;
      }
    }
  }

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const burnGain = params.burnishGain;
  const cloudAmp = params.cloudAmp;
  const limeGrit = params.limeGrit;
  let dith = splitmix32(seed ^ 0x55aa55aa) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const gy = y * 0.25;
    const y0 = gy | 0;
    const fy = gy - y0;
    const omfy = 1 - fy;
    const r0 = y0 * cw;
    const r1 = (y0 + 1) * cw;
    const vShear = (y * invH - 0.5) * 0.04;
    const mRow = ((y * invZ) & MICRO_HM) * MICRO_W;
    const mShift = (y * 11) & MICRO_WM;

    let trowel = 0;
    let dTrowel = 0;
    let dTx = 0;
    let dTy = 0;
    let dDTy = 0;
    let burn = 0;
    let dBurn = 0;
    let cloud = 0;
    let dCloud = 0;
    for (let x = 0; x < W; x++) {
      if ((x & 3) === 0) {
        const x0 = x >> 2;
        const i0 = r0 + x0;
        const i1 = r1 + x0;
        const t00 = trowelH[i0] ?? 0;
        const t10 = trowelH[i0 + 1] ?? 0;
        const t01 = trowelH[i1] ?? 0;
        const t11 = trowelH[i1 + 1] ?? 0;
        trowel = t00 * omfy + t01 * fy;
        const tNext = t10 * omfy + t11 * fy;
        dTrowel = (tNext - trowel) * 0.25;
        dTx = tNext - trowel;
        dTy = t01 - t00;
        dDTy = (t11 - t10 - dTy) * 0.25;

        burn = (burnishC[i0] ?? 0) * omfy + (burnishC[i1] ?? 0) * fy;
        dBurn = ((burnishC[i0 + 1] ?? 0) * omfy + (burnishC[i1 + 1] ?? 0) * fy - burn) * 0.25;
        cloud = (cloudC[i0] ?? 0) * omfy + (cloudC[i1] ?? 0) * fy;
        dCloud = ((cloudC[i0 + 1] ?? 0) * omfy + (cloudC[i1 + 1] ?? 0) * fy - cloud) * 0.25;
      }

      const mx = (((x * invZ) | 0) + mShift) & MICRO_WM;
      const grit =
        (microSmooth[mRow + mx] ?? 0) * limeGrit * 0.25 + (microFine[mRow + mx] ?? 0) * 0.044;
      const pit = (microSpark[mRow + ((mx + 137) & MICRO_WM)] ?? 0) > 0.992 ? -0.1 : 0;

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const trowelRelief = dTx * 0.44 + dTy * 0.64 + trowel * 0.18;
      const satinSheen = burn * specL * burnGain * 0.48;
      const rawL =
        0.2 + 0.51 * studioL + cloud * cloudAmp * 0.42 + trowelRelief + satinSheen + grit + pit;
      let C = 0.24 + burn * 0.66 + cloud * 0.22 - dTy * 0.54 - satinSheen * 0.3;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[row + x] =
        lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      trowel += dTrowel;
      dTy += dDTy;
      burn += dBurn;
      cloud += dCloud;
    }
  }
}

// 5. Honed Coastal Travertine ("summer-solstice-e2")
function renderTravertine(
  out32: Uint32Array,
  W: number,
  H: number,
  params: TravertineParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { smooth: microSmooth, fine: microFine } = getMicroTables();
  const N = W * H;
  const poreH = ensureBuf("fA", N);
  poreH.fill(0, 0, N);

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const strataC = ensureBuf("cA", cw * ch);
  const bandChromaC = ensureBuf("cB", cw * ch);
  const calciteC = ensureBuf("cC", cw * ch);
  const s1 = splitmix32(seed ^ 0x1a2b3c4d);
  const s2 = splitmix32(seed ^ 0x5e6f7a8b);
  const invZ = 1 / zoom;

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      const w1 = fbm2D(wx * 0.0026, wy * 0.022, s1, 2);
      const w2 = fastNoise2D(wx * 0.011 + 4.3, wy * 0.062, s2);
      const bedY = wy * 0.145 + w1 * 3.9 + w2 * 0.78;
      strataC[rOff + cx] =
        Math.sin(bedY) * 0.48 +
        Math.sin(bedY * 2.7 + 1.1) * 0.3 +
        Math.sin(bedY * 5.6 - 0.6) * 0.22;
      bandChromaC[rOff + cx] = fbm2D(wx * 0.004, wy * 0.032 + w1 * 1.6, s2 ^ 0x333, 2);
      const cRaw = Math.abs(Math.sin(bedY * 1.35 + 0.4));
      calciteC[rOff + cx] = cRaw < 0.14 ? 1 - cRaw / 0.14 : 0;
    }
  }

  const areaScale = (W * H) / (2360 * 80);
  const clCount = Math.max(30, Math.round(params.poreClusters * (isMacro ? 0.55 : areaScale)));
  let sr = splitmix32(seed ^ 0x99887766) | 1;
  const rnd = (): number => {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    return (sr >>> 0) * 2.3283064365386963e-10;
  };

  for (let i = 0; i < clCount; i++) {
    const baseX = rnd() * W;
    const baseY = rnd() * H;
    const lobes = 2 + ((rnd() * 3) | 0);
    for (let lb = 0; lb < lobes; lb++) {
      const cx = baseX + (rnd() - 0.5) * 14 * zoom;
      const cy = baseY + (rnd() - 0.5) * 2.2 * zoom;
      const rx = (2.8 + rnd() * rnd() * 16.0) * zoom;
      const ry = (0.7 + rnd() * rnd() * 2.3) * zoom;
      const depth = 0.32 + rnd() * 0.68;
      const x0 = Math.max(1, Math.floor(cx - rx - 1));
      const x1 = Math.min(W - 2, Math.ceil(cx + rx + 1));
      const y0 = Math.max(1, Math.floor(cy - ry - 1));
      const y1 = Math.min(H - 2, Math.ceil(cy + ry + 1));
      const invRx = 1 / rx;
      const invRy = 1 / ry;

      for (let py = y0; py <= y1; py++) {
        const dy = (py - cy) * invRy;
        const dy2 = dy * dy;
        if (dy2 >= 1.15) continue;
        const pRow = py * W;
        const mRow = (py & MICRO_HM) * MICRO_W;
        for (let px = x0; px <= x1; px++) {
          const dx = (px - cx) * invRx;
          const jag = (microFine[mRow + (px & MICRO_WM)] ?? 0) * 0.34;
          const d2 = dx * dx + dy2 + jag;
          if (d2 < 1) {
            const c = (1 - d2) * depth;
            const cav = c * (1.2 - 0.2 * c);
            if (cav > (poreH[pRow + px] ?? 0)) poreH[pRow + px] = cav;
          }
        }
      }
    }
  }

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const sAmp = params.strataAmp;
  const pDepth = params.poreDepth;
  const gritAmp = params.gritAmp;
  let dith = splitmix32(seed ^ 0x1122aabb) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const vShear = (y * invH - 0.5) * 0.03;
    const mRow = ((y * invZ) & MICRO_HM) * MICRO_W;

    let strata = 0;
    let dStrata = 0;
    let bChroma = 0;
    let dBChroma = 0;
    let calc = 0;
    let dCalc = 0;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      if ((x & 7) === 0) {
        const cx0 = x >> 3;
        const i0 = cR0 + cx0;
        const i1 = cR1 + cx0;
        strata = (strataC[i0] ?? 0) * omfy + (strataC[i1] ?? 0) * fy;
        dStrata = ((strataC[i0 + 1] ?? 0) * omfy + (strataC[i1 + 1] ?? 0) * fy - strata) * 0.125;
        bChroma = (bandChromaC[i0] ?? 0) * omfy + (bandChromaC[i1] ?? 0) * fy;
        dBChroma =
          ((bandChromaC[i0 + 1] ?? 0) * omfy + (bandChromaC[i1 + 1] ?? 0) * fy - bChroma) * 0.125;
        calc = (calciteC[i0] ?? 0) * omfy + (calciteC[i1] ?? 0) * fy;
        dCalc = ((calciteC[i0 + 1] ?? 0) * omfy + (calciteC[i1 + 1] ?? 0) * fy - calc) * 0.125;
      }

      const pCurr = poreH[idx] ?? 0;
      const dPdy = pCurr - (poreH[prevRow + x] ?? 0);
      const mx = ((x * invZ) | 0) & MICRO_WM;
      const grit =
        (microSmooth[mRow + mx] ?? 0) * gritAmp * 0.24 + (microFine[mRow + mx] ?? 0) * 0.036;

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const poreShade = -pCurr * pDepth * 0.56 - dPdy * 0.42 * (0.6 + 0.5 * studioL);
      const rawL =
        0.22 +
        0.55 * studioL +
        strata * sAmp * 0.36 +
        calc * 0.13 +
        poreShade +
        grit +
        specL * 0.12 * (1 - pCurr);
      let C = 0.36 + bChroma * 0.34 - strata * 0.24 - calc * 0.38 + pCurr * 0.56;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[idx] = lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      strata += dStrata;
      bChroma += dBChroma;
      calc += dCalc;
    }
  }
}

// 6. Sunlit Limestone Caustics ("summer-solstice-e3")
function renderLimestoneCaustics(
  out32: Uint32Array,
  W: number,
  H: number,
  params: LimestoneCausticsParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { waveA, waveB } = getCausticPack();
  const { smooth: microSmooth, fine: microFine, spark: microSpark } = getMicroTables();
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const invZ = 1 / zoom;

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const wxC = ensureBuf("cA", cw * ch);
  const wyC = ensureBuf("cB", cw * ch);
  const stoneC = ensureBuf("cC", cw * ch);
  const sWarp = splitmix32(seed ^ 0x44332211);
  const sStone = splitmix32(seed ^ 0x77112233);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      const n1 = fbm2D(wx * 0.01, wy * 0.02, sWarp, 2);
      const n2 = fbm2D(wx * 0.01 + 7.1, wy * 0.02 + 3.4, sWarp ^ 0x555, 2);
      wxC[rOff + cx] = n1 * 21.0 + n2 * 7.0;
      wyC[rOff + cx] = n2 * 16.0 - n1 * 6.0;
      stoneC[rOff + cx] = fastNoise2D(wx * 0.011, wy * 0.019, sStone);
    }
  }

  const cGain = params.causticGain;
  const sGrain = params.stoneGrain;
  const cosR = 0.891 * invZ;
  const sinR = 0.454 * invZ;
  let dith = splitmix32(seed ^ 0x456789ab) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const gy = y * 0.125;
    const y0 = gy | 0;
    const fy = gy - y0;
    const omfy = 1 - fy;
    const r0 = y0 * cw;
    const r1 = (y0 + 1) * cw;
    const vShear = (y * invH - 0.5) * 0.04;
    const mRow = ((y * invZ) & MICRO_HM) * MICRO_W;
    const mShift = (y * 13) & MICRO_WM;
    const baseY1 = y * invZ;
    const baseRotX = -y * sinR + 47.0;
    const baseRotY = y * cosR + 23.0;

    let dxW = 0;
    let dDxW = 0;
    let dyW = 0;
    let dDyW = 0;
    let sCloud = 0;
    let dSCloud = 0;
    for (let x = 0; x < W; x++) {
      if ((x & 7) === 0) {
        const x0 = x >> 3;
        const i0 = r0 + x0;
        const i1 = r1 + x0;
        dxW = (wxC[i0] ?? 0) * omfy + (wxC[i1] ?? 0) * fy;
        dDxW = ((wxC[i0 + 1] ?? 0) * omfy + (wxC[i1 + 1] ?? 0) * fy - dxW) * 0.125;
        dyW = (wyC[i0] ?? 0) * omfy + (wyC[i1] ?? 0) * fy;
        dDyW = ((wyC[i0 + 1] ?? 0) * omfy + (wyC[i1 + 1] ?? 0) * fy - dyW) * 0.125;
        sCloud = (stoneC[i0] ?? 0) * omfy + (stoneC[i1] ?? 0) * fy;
        dSCloud = ((stoneC[i0 + 1] ?? 0) * omfy + (stoneC[i1 + 1] ?? 0) * fy - sCloud) * 0.125;
      }

      const tx1 = ((x * invZ + dxW) | 0) & TILE_M;
      const ty1 = ((baseY1 + dyW) | 0) & TILE_M;
      const c1 = waveA[(ty1 << 8) | tx1] ?? 0;

      const tx2 = ((x * cosR + baseRotX - dyW * 0.85) | 0) & TILE_M;
      const ty2 = ((x * sinR + baseRotY + dxW * 0.72) | 0) & TILE_M;
      const c2 = waveB[(ty2 << 8) | tx2] ?? 0;

      const rawC = c1 * 0.62 + c2 * 0.34 + c1 * c2 * 0.58;
      const caust = rawC * (0.74 + 0.42 * rawC);

      const mx = (((x * invZ) | 0) + mShift) & MICRO_WM;
      const micro =
        (microSmooth[mRow + mx] ?? 0) * sGrain * 0.25 + (microFine[mRow + mx] ?? 0) * 0.062;
      const shell = (microSpark[mRow + ((mx + 89) & MICRO_WM)] ?? 0) > 0.985 ? -0.055 : 0;

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const studioL = rigL[ri < 0 ? 0 : Math.min(ri, 511)] ?? 0;

      const rawL =
        0.2 +
        0.35 * studioL +
        caust * cGain * (0.62 + 0.45 * studioL) +
        sCloud * 0.09 +
        micro +
        shell;
      let C = 0.14 + caust * 0.9 + studioL * 0.12;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[row + x] =
        lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      dxW += dDxW;
      dyW += dDyW;
      sCloud += dSCloud;
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// THEME 3 PROCESS RENDERERS: AUTUMN EMBER (Dark, #2a1d16, text #ffffff)
// ═════════════════════════════════════════════════════════════════════════════

// 7. Smoked Curly Maple ("autumn-ember")
function renderCurlyMaple(
  out32: Uint32Array,
  W: number,
  H: number,
  params: CurlyMapleParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const invZ = 1 / zoom;

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const curlC = ensureBuf("cA", cw * ch);
  const grainC = ensureBuf("cB", cw * ch);
  const rayC = ensureBuf("cC", cw * ch);
  const s1 = splitmix32(seed ^ 0x41424344);
  const s2 = splitmix32(seed ^ 0x51525354);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      const curlWarp = fbm2D(wx * 0.0036, wy * 0.015, s1, 2);
      const spacingMod = 1.0 + 0.22 * fastNoise2D(wx * 0.0022, wy * 0.009 + 4.1, s2);
      const curlMod = 0.66 + 0.34 * fbm2D(wx * 0.003 + 6.1, wy * 0.009, s2, 2);
      const ph = wx * params.curlFreq * spacingMod + wy * 0.011 + curlWarp * 6.0;
      curlC[rOff + cx] = (Math.sin(ph) + 0.18 * Math.sin(ph * 2.0 + 0.5)) * curlMod;

      const gWarp = fbm2D(wx * 0.0024, wy * 0.018, s2 ^ 0x333, 2);
      grainC[rOff + cx] = wy * 0.28 + wx * 0.006 + gWarp * 4.2;

      const rv = fastNoise2D(wx * 0.07, wy * 0.34, s2);
      rayC[rOff + cx] = rv > 0.38 ? (rv - 0.38) * 0.72 : 0;
    }
  }

  const N = W * H;
  const fib = ensureBuf("fA", N);
  synthHorizFibers(fib, W, H, 56 * zoom, seed ^ 0x443322);

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const chatoy = params.chatoyance;
  const wFib = params.woodFiber;
  const rayF = params.rayFleck;
  let dith = splitmix32(seed ^ 0x61626364) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const vShear = (y * invH - 0.5) * 0.04;

    let curl = 0;
    let dCurl = 0;
    let gPhase = 0;
    let dGPhase = 0;
    let rayShine = 0;
    let dRayShine = 0;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      if ((x & 7) === 0) {
        const cx0 = x >> 3;
        const i0 = cR0 + cx0;
        const i1 = cR1 + cx0;
        curl = (curlC[i0] ?? 0) * omfy + (curlC[i1] ?? 0) * fy;
        dCurl = ((curlC[i0 + 1] ?? 0) * omfy + (curlC[i1 + 1] ?? 0) * fy - curl) * 0.125;
        gPhase = (grainC[i0] ?? 0) * omfy + (grainC[i1] ?? 0) * fy;
        dGPhase = ((grainC[i0 + 1] ?? 0) * omfy + (grainC[i1 + 1] ?? 0) * fy - gPhase) * 0.125;
        rayShine = (rayC[i0] ?? 0) * omfy + (rayC[i1] ?? 0) * fy;
        dRayShine = ((rayC[i0 + 1] ?? 0) * omfy + (rayC[i1 + 1] ?? 0) * fy - rayShine) * 0.125;
      }

      const ringS = 0.5 + 0.5 * (SIN_LUT[(gPhase * 2.4 * RAD_TO_LUT) & TRIG_MASK] ?? 0);
      const poreBand = ringS * ringS * ringS * 0.22;

      const fCurr = fib[idx] ?? 0;
      const dFdy = fCurr - (fib[prevRow + x] ?? 0);

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const curlPos = Math.max(curl, 0);
      const curlNeg = curl < 0 ? -curl : 0;
      const sharpFlame = curlPos * (0.44 + 0.56 * curlPos);
      const chatoyLight = sharpFlame * chatoy * (0.46 + 0.72 * studioL) - curlNeg * chatoy * 0.42;

      const rawL =
        0.1 +
        0.52 * studioL +
        chatoyLight -
        poreBand +
        (dFdy * 0.25 + fCurr * 0.1) * wFib * (0.6 + 0.6 * studioL) +
        rayShine * rayF * (0.45 + 0.85 * specL);

      let C = 0.22 + sharpFlame * 0.84 * (0.5 + 0.5 * studioL) + rayShine * 0.75 - curlNeg * 0.2;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[idx] = lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      curl += dCurl;
      gPhase += dGPhase;
      rayShine += dRayShine;
    }
  }
}

// 8. Shou Sugi Ban Cedar ("autumn-ember-e2")
function renderShouSugiBan(
  out32: Uint32Array,
  W: number,
  H: number,
  params: ShouSugiBanParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { smooth: microSmooth } = getMicroTables();
  const invZ = 1 / zoom;

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const grainC = ensureBuf("cA", cw * ch);
  const emberC = ensureBuf("cB", cw * ch);
  const s1 = splitmix32(seed ^ 0x71727374);
  const s2 = splitmix32(seed ^ 0x81828384);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      const warp = fbm2D(wx * 0.0024, wy * 0.022, s1, 2);
      const fine = fastNoise2D(wx * 0.012, wy * 0.055, s2);
      grainC[rOff + cx] = wy * params.ridgeScale + wx * 0.008 + warp * 5.4 + fine * 0.85;
      emberC[rOff + cx] = fbm2D(wx * 0.005 + 3.2, wy * 0.018 - 1.7, s2 ^ 0x555, 2);
    }
  }

  const N = W * H;
  const brush = ensureBuf("fA", N);
  synthHorizFibers(brush, W, H, 68 * zoom, seed ^ 0x776655);

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const brushRel = params.brushRelief;
  const charChk = params.charCheck;
  const emberG = params.emberGlow;
  let dith = splitmix32(seed ^ 0x91929394) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const vShear = (y * invH - 0.5) * 0.03;
    const mRow = ((y * 0.5 * invZ) & MICRO_HM) * MICRO_W;

    let ph = 0;
    let dPh = 0;
    let dPhY = 0;
    let dDPhY = 0;
    let eCloud = 0;
    let dECloud = 0;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      if ((x & 7) === 0) {
        const cx0 = x >> 3;
        const i0 = cR0 + cx0;
        const i1 = cR1 + cx0;
        const p00 = grainC[i0] ?? 0;
        const p10 = grainC[i0 + 1] ?? 0;
        const p01 = grainC[i1] ?? 0;
        const p11 = grainC[i1 + 1] ?? 0;
        ph = p00 * omfy + p01 * fy;
        dPh = (p10 * omfy + p11 * fy - ph) * 0.125;
        dPhY = p01 - p00;
        dDPhY = (p11 - p10 - dPhY) * 0.125;
        eCloud = (emberC[i0] ?? 0) * omfy + (emberC[i1] ?? 0) * fy;
        dECloud = ((emberC[i0 + 1] ?? 0) * omfy + (emberC[i1 + 1] ?? 0) * fy - eCloud) * 0.125;
      }

      const pLut = (ph * RAD_TO_LUT) & TRIG_MASK;
      const ridgeBase = 0.5 + 0.5 * (SIN_LUT[pLut] ?? 0);
      const ridgeCrest = ridgeBase * ridgeBase * (0.65 + 0.35 * ridgeBase);
      const slopeY = (COS_LUT[pLut] ?? 0) * dPhY;

      const chkU = ((x * 0.72 * invZ) | 0) & MICRO_WM;
      const chkVal = Math.abs(microSmooth[mRow + chkU] ?? 0);
      const charCrack = chkVal < 0.095 ? (0.095 - chkVal) * 5.0 * ridgeCrest * charChk : 0;

      const bCurr = brush[idx] ?? 0;
      const dBdy = bCurr - (brush[prevRow + x] ?? 0);

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const ridgeSpec =
        ridgeCrest * specL * 0.36 +
        (slopeY > 0 ? slopeY * 0.18 * (0.45 + 0.7 * studioL) : slopeY * 0.05);
      const valleyDepth = (1 - ridgeCrest) * 0.24;
      const rawL =
        0.08 +
        0.52 * studioL +
        ridgeSpec -
        valleyDepth +
        (dBdy * 0.28 + bCurr * 0.1) * brushRel * (0.5 + 0.65 * studioL) -
        charCrack;

      let C =
        0.12 +
        (1 - ridgeCrest) * emberG * 0.96 +
        eCloud * 0.22 +
        charCrack * 0.72 -
        ridgeSpec * 0.22;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[idx] = lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      ph += dPh;
      dPhY += dDPhY;
      eCloud += dECloud;
    }
  }
}

// 9. Hearth Smoked Amber Lacquer ("autumn-ember-e3")
function renderAmberLacquer(
  out32: Uint32Array,
  W: number,
  H: number,
  params: AmberLacquerParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const invZ = 1 / zoom;

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const depthC = ensureBuf("cA", cw * ch);
  const woodC = ensureBuf("cB", cw * ch);
  const s1 = splitmix32(seed ^ 0xaa11bb22);
  const s2 = splitmix32(seed ^ 0xcc33dd44);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      const warp = fbm2D(wx * 0.0026, wy * 0.018, s1, 2);
      woodC[rOff + cx] = wy * 0.28 + wx * 0.007 + warp * 5.6;
      depthC[rOff + cx] = fbm2D(wx * 0.0045 + 5.2, wy * 0.015 - 2.1, s2, 2);
    }
  }

  const N = W * H;
  const fib = ensureBuf("fA", N);
  synthHorizFibers(fib, W, H, 74 * zoom, seed ^ 0xaa22cc);

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const fibD = params.fiberDepth;
  const ambGlow = params.amberGlow;
  const coatSharp = params.clearcoatSharp;
  let dith = splitmix32(seed ^ 0xee55ff66) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const vNorm = y * invH;
    const vShear = (vNorm - 0.5) * 0.095;
    const coatCurve =
      (SIN_LUT[(vNorm * Math.PI * RAD_TO_LUT) & TRIG_MASK] ?? 0) * 0.14 + (0.38 - vNorm) * 0.18;

    let wPh = 0;
    let dWPh = 0;
    let depth = 0;
    let dDepth = 0;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      if ((x & 7) === 0) {
        const cx0 = x >> 3;
        const i0 = cR0 + cx0;
        const i1 = cR1 + cx0;
        wPh = (woodC[i0] ?? 0) * omfy + (woodC[i1] ?? 0) * fy;
        dWPh = ((woodC[i0 + 1] ?? 0) * omfy + (woodC[i1 + 1] ?? 0) * fy - wPh) * 0.125;
        depth = (depthC[i0] ?? 0) * omfy + (depthC[i1] ?? 0) * fy;
        dDepth = ((depthC[i0 + 1] ?? 0) * omfy + (depthC[i1 + 1] ?? 0) * fy - depth) * 0.125;
      }

      const p1 = (wPh * RAD_TO_LUT) & TRIG_MASK;
      const p2 = ((wPh * 2.4 + 0.9) * RAD_TO_LUT) & TRIG_MASK;
      const underRing = ((SIN_LUT[p1] ?? 0) * 0.58 + (SIN_LUT[p2] ?? 0) * 0.34) * 0.5 + 0.5;

      const fCurr = fib[idx] ?? 0;
      const dFdy = fCurr - (fib[prevRow + x] ?? 0);

      const uBase = uOff + x * invW * uSpan;
      const riSub = ((uBase + 0.15) * 393.0769) | 0;
      const studioSub = rigL[riSub < 0 ? 0 : Math.min(riSub, 511)] ?? 0;

      const riCoat = ((uBase + vShear + 0.15) * 393.0769) | 0;
      const specCoat = rigS[riCoat < 0 ? 0 : Math.min(riCoat, 511)] ?? 0;
      const clearcoatSpec = specCoat * specCoat * specCoat * coatSharp * 0.44;

      const subsurface = (0.3 + 0.7 * underRing) * (0.55 + 0.45 * depth) * studioSub;
      const fineUnderFiber = (dFdy * 0.2 + fCurr * 0.11) * fibD * (0.3 + 0.92 * studioSub);

      const rawL =
        0.07 +
        0.46 * studioSub +
        subsurface * 0.25 +
        clearcoatSpec +
        coatCurve * 0.28 +
        fineUnderFiber;
      let C =
        0.15 + studioSub * ambGlow * 0.96 + depth * 0.22 + underRing * 0.26 - clearcoatSpec * 0.45;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[idx] = lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      wPh += dWPh;
      depth += dDepth;
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// THEME 4 PROCESS RENDERERS: WINTER FROST (Light, #e2edf6, text #0d1117)
// ═════════════════════════════════════════════════════════════════════════════

// 10. Etched Frosted Quartz Pane ("winter-frost")
function renderFrostedQuartz(
  out32: Uint32Array,
  W: number,
  H: number,
  params: FrostedQuartzParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, spec15: rigS15, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { smooth: microSmooth, fine: microFine, spark: microSpark } = getMicroTables();
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const invZ = 1 / zoom;

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const diffC = ensureBuf("cA", cw * ch);
  const s1 = splitmix32(seed ^ 0x13579bdf);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      diffC[rOff + cx] = fbm2D(wx * 0.0055 + wy * 0.006, wy * 0.013, s1, 2);
    }
  }

  const etchG = params.etchGrain;
  const spkG = params.sparkleGain;
  const gSheen = params.glassSheen;
  let dith = splitmix32(seed ^ 0x98765432) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const vNorm = y * invH;
    const vShear = (vNorm - 0.5) * 0.14;
    const skyVert = (0.45 - vNorm) * 0.2;
    const mRow = ((y * invZ) & MICRO_HM) * MICRO_W;
    const mShift = (y * 29) & MICRO_WM;

    for (let x = 0; x < W; x++) {
      const gx = x * 0.125;
      const cx0 = gx | 0;
      const fx = gx - cx0;
      const d00 = diffC[cR0 + cx0] ?? 0;
      const d10 = diffC[cR0 + cx0 + 1] ?? 0;
      const d01 = diffC[cR1 + cx0] ?? 0;
      const d11 = diffC[cR1 + cx0 + 1] ?? 0;
      const diff = (d00 + (d10 - d00) * fx) * omfy + (d01 + (d11 - d01) * fx) * fy;

      const mx = (((x * invZ) | 0) + mShift) & MICRO_WM;
      const etchNorm =
        ((microFine[mRow + mx] ?? 0) * 0.68 + (microSmooth[mRow + mx] ?? 0) * 0.32) * etchG * 0.36;
      const microCrystal = microSpark[mRow + ((mx + 97) & MICRO_WM)] ?? 0;

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const sparkle = microCrystal > 0.932 ? (microCrystal - 0.932) * 5.8 * specL * spkG : 0;
      const sheen = (rigS15[ci] ?? 0) * gSheen * 0.3;

      const rawL = 0.18 + 0.56 * studioL + skyVert + diff * 0.1 + etchNorm + sheen + sparkle;
      let C = 0.46 + (1 - studioL) * 0.44 - sheen * 0.54 + diff * 0.18 - sparkle * 1.4;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[row + x] =
        lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;
    }
  }
}

// 11. Glacial Subsurface Ice ("winter-frost-e2")
function renderGlacialIce(
  out32: Uint32Array,
  W: number,
  H: number,
  params: GlacialIceParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { smooth: microSmooth } = getMicroTables();
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const invZ = 1 / zoom;

  const N = W * H;
  const crackH = ensureBuf("fA", N);
  crackH.fill(0, 0, N);

  const hw = Math.ceil(W * 0.25) + 2;
  const hh = Math.ceil(H * 0.25) + 2;
  const subFade = ensureBuf("cC", hw * hh);
  subFade.fill(0, 0, hw * hh);

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const deepBlue = ensureBuf("cA", cw * ch);
  const facetMap = ensureBuf("cB", cw * ch);
  const sIce = splitmix32(seed ^ 0x336699cc);
  const sIce2 = splitmix32(seed ^ 0x114488cc);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      const qx = fbm2D(wx * 0.006, wy * 0.016, sIce, 2);
      deepBlue[rOff + cx] = 0.5 + 0.5 * fbm2D(wx * 0.007 + qx * 1.4, wy * 0.018, sIce2, 2);
      const f1 = fastNoise2D(wx * 0.014 + wy * 0.01, wy * 0.026 - wx * 0.007, sIce ^ 0x777);
      const f2 = fastNoise2D(wx * 0.02 - wy * 0.014, wy * 0.03 + wx * 0.011, sIce2 ^ 0x333);
      facetMap[rOff + cx] =
        (f1 > 0 ? 0.55 : -0.45) * Math.abs(f1) + (f2 > 0 ? 0.45 : -0.55) * Math.abs(f2);
    }
  }

  let sr = splitmix32(seed ^ 0xabcdef12) | 1;
  const rnd = (): number => {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    return (sr >>> 0) * 2.3283064365386963e-10;
  };
  const pCount = isMacro ? 16 : params.planeCount;

  for (let i = 0; i < pCount; i++) {
    let xA = rnd() * (W + 100) - 50;
    let yA = rnd() * (H + 20) - 10;
    let ang = (rnd() > 0.5 ? 0.42 : -0.42) + (rnd() - 0.5) * 0.58;
    const segs = 2 + ((rnd() * 3) | 0);
    const isDeep = rnd() > 0.46;
    const strength = (isDeep ? 0.56 : 0.98) * (0.68 + rnd() * 0.32);
    const depthWidth = (2.2 + rnd() * 4.2) * zoom;

    for (let sg = 0; sg < segs; sg++) {
      const segLen = (22 + rnd() * 48) * zoom;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const nx = -sinA;
      const ny = cosA;
      const xB = xA + cosA * segLen;
      const yB = yA + sinA * segLen;
      const steps = Math.max(10, Math.ceil(segLen * 0.88));
      const invS = 1 / steps;
      const dSteps = Math.min(4, Math.ceil(depthWidth));

      for (let s = 0; s <= steps; s++) {
        const t = s * invS;
        const px = xA + (xB - xA) * t;
        const py = yA + (yB - yA) * t;
        const globalT = (sg + t) / segs;
        const env = SIN_LUT[(globalT * Math.PI * RAD_TO_LUT) & TRIG_MASK] ?? 0;

        const ix = px | 0;
        const iy = py | 0;
        if (ix >= 1 && ix < W - 1 && iy >= 1 && iy < H - 1) {
          const rim = strength * env;
          const idx = iy * W + ix;
          if (rim > (crackH[idx] ?? 0)) crackH[idx] = rim;
          const rim2 = rim * (isDeep ? 0.48 : 0.32);
          if (rim2 > (crackH[idx + 1] ?? 0)) crackH[idx + 1] = rim2;
          if (rim2 > (crackH[idx + W] ?? 0)) crackH[idx + W] = rim2;
        }

        if ((s & 3) === 0) {
          const hpx = px * 0.25;
          const hpy = py * 0.25;
          for (let d = 1; d <= dSteps; d++) {
            const df = d / dSteps;
            const sx = (hpx + nx * d * 1.15) | 0;
            const sy = (hpy + ny * d * 1.15) | 0;
            if (sx >= 0 && sx < hw && sy >= 0 && sy < hh) {
              const sv = (1 - df) * (1 - df) * strength * env * 0.96;
              const sIdx = sy * hw + sx;
              if (sv > (subFade[sIdx] ?? 0)) subFade[sIdx] = sv;
            }
          }
        }
      }

      xA = xB;
      yA = yB;
      ang += (rnd() > 0.5 ? 1 : -1) * (0.28 + rnd() * 0.45);
    }
  }

  const bClusters = isMacro ? 15 : 46;
  for (let b = 0; b < bClusters; b++) {
    const bx = rnd() * W;
    const by = rnd() * H;
    const count = 3 + ((rnd() * 5) | 0);
    for (let k = 0; k < count; k++) {
      const px = (bx + (rnd() - 0.5) * 18 * zoom) | 0;
      const py = (by + (rnd() - 0.5) * 12 * zoom) | 0;
      if (px >= 1 && px < W - 1 && py >= 1 && py < H - 1) {
        const idx = py * W + px;
        if (0.76 > (crackH[idx] ?? 0)) crackH[idx] = 0.76;
        if (0.36 > (crackH[idx + 1] ?? 0)) crackH[idx + 1] = 0.36;
      }
    }
  }

  const fCrisp = params.fractureCrisp;
  const subD = params.subsurfaceDepth;
  let dith = splitmix32(seed ^ 0x4488cc00) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const hy = y * 0.25;
    const hy0 = hy | 0;
    const hfy = hy - hy0;
    const omhfy = 1 - hfy;
    const hR0 = hy0 * hw;
    const hR1 = (hy0 + 1) * hw;
    const vShear = (y * invH - 0.5) * 0.05;
    const mRow = ((y * invZ) & MICRO_HM) * MICRO_W;

    let dBlue = 0;
    let dDBlue = 0;
    let facet = 0;
    let dFacet = 0;
    let sf = 0;
    let dSf = 0;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      if ((x & 7) === 0) {
        const cx0 = x >> 3;
        const i0 = cR0 + cx0;
        const i1 = cR1 + cx0;
        dBlue = (deepBlue[i0] ?? 0) * omfy + (deepBlue[i1] ?? 0) * fy;
        dDBlue = ((deepBlue[i0 + 1] ?? 0) * omfy + (deepBlue[i1 + 1] ?? 0) * fy - dBlue) * 0.125;
        facet = (facetMap[i0] ?? 0) * omfy + (facetMap[i1] ?? 0) * fy;
        dFacet = ((facetMap[i0 + 1] ?? 0) * omfy + (facetMap[i1 + 1] ?? 0) * fy - facet) * 0.125;
      }
      if ((x & 3) === 0) {
        const hx0 = x >> 2;
        const j0 = hR0 + hx0;
        const j1 = hR1 + hx0;
        sf = (subFade[j0] ?? 0) * omhfy + (subFade[j1] ?? 0) * hfy;
        dSf = ((subFade[j0 + 1] ?? 0) * omhfy + (subFade[j1 + 1] ?? 0) * hfy - sf) * 0.25;
      }

      const cr = crackH[idx] ?? 0;
      const mx = ((x * invZ) | 0) & MICRO_WM;
      const microIce = (microSmooth[mRow + mx] ?? 0) * 0.03;

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const rawL =
        0.19 +
        0.48 * studioL +
        facet * 0.28 * (0.5 + 0.5 * studioL) +
        cr * fCrisp * (0.62 + 0.52 * specL) -
        sf * 0.28 +
        microIce;

      let C = 0.28 + dBlue * subD * 0.72 + sf * 0.76 - cr * 0.9 - facet * 0.34;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[idx] = lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      dBlue += dDBlue;
      facet += dFacet;
      sf += dSf;
    }
  }
}

// 12. Polar Blue-Ice Slate ("winter-frost-e3")
function renderPolarSlate(
  out32: Uint32Array,
  W: number,
  H: number,
  params: PolarSlateParams,
  rigPack: RigLutPack,
  seed: number,
  isMacro: boolean,
  zoom: number,
  lut2D: Uint32Array,
): void {
  const { light: rigL, spec: rigS, rig } = rigPack;
  const { uOff, uSpan } = computeMacroSpan(rig, isMacro);
  const { spark: microSpark } = getMicroTables();
  const invZ = 1 / zoom;

  const cw = Math.ceil(W * 0.125) + 2;
  const ch = Math.ceil(H * 0.125) + 2;
  const cleftC = ensureBuf("cA", cw * ch);
  const tintC = ensureBuf("cB", cw * ch);
  const s1 = splitmix32(seed ^ 0x114477aa);
  const s2 = splitmix32(seed ^ 0x225588bb);
  const tilt = params.tiltSlope;

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invZ;
    const rOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invZ;
      const warp = fbm2D(wx * 0.0038, wy * 0.022, s1, 2);
      const microW = fastNoise2D(wx * 0.016, wy * 0.06, s2);
      cleftC[rOff + cx] = (wy + wx * tilt) * params.cleftFreq + warp * 4.6 + microW * 0.98;
      tintC[rOff + cx] = fbm2D(wx * 0.006 + 6.4, wy * 0.028, s2 ^ 0x777, 2);
    }
  }

  const N = W * H;
  const stria = ensureBuf("fA", N);
  synthHorizFibers(stria, W, H, 54 * zoom, seed ^ 0x335577);

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const ledgeS = params.ledgeSharp;
  const micaS = params.micaSparkle;
  let dith = splitmix32(seed ^ 0x336699cc) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const prevRow = y > 0 ? (y - 1) * W : 0;
    const gy = y * 0.125;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const omfy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    const vShear = (y * invH - 0.5) * 0.04;
    const mRow = ((y * invZ) & MICRO_HM) * MICRO_W;

    let ph = 0;
    let dPh = 0;
    let tint = 0;
    let dTint = 0;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      if ((x & 7) === 0) {
        const cx0 = x >> 3;
        const i0 = cR0 + cx0;
        const i1 = cR1 + cx0;
        ph = (cleftC[i0] ?? 0) * omfy + (cleftC[i1] ?? 0) * fy;
        dPh = ((cleftC[i0 + 1] ?? 0) * omfy + (cleftC[i1 + 1] ?? 0) * fy - ph) * 0.125;
        tint = (tintC[i0] ?? 0) * omfy + (tintC[i1] ?? 0) * fy;
        dTint = ((tintC[i0 + 1] ?? 0) * omfy + (tintC[i1 + 1] ?? 0) * fy - tint) * 0.125;
      }

      const lIdx = ((ph * 256) | 0) & 255;
      const ledgeStep = LEDGE_LUT[lIdx] ?? 0;
      const crispEdge = EDGE_LUT[lIdx] ?? 0;

      const sCurr = stria[idx] ?? 0;
      const dSdy = sCurr - (stria[prevRow + x] ?? 0);
      const mx = ((x * invZ) | 0) & MICRO_WM;
      const mHash = microSpark[mRow + ((mx + 53) & MICRO_WM)] ?? 0;

      const u = uOff + x * invW * uSpan + vShear;
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;
      const mica = mHash > 0.955 ? (mHash - 0.955) * 6.2 * specL * micaS : 0;

      const rawL =
        0.18 +
        0.55 * studioL +
        (ledgeStep - 0.44) * ledgeS * (0.58 + 0.54 * studioL) +
        crispEdge * (0.28 + 0.4 * specL) +
        dSdy * 0.16 +
        sCurr * 0.048 +
        mica;

      let C = 0.38 + tint * 0.36 + (1 - ledgeStep) * 0.48 - crispEdge * 0.76 - mica * 1.4;
      if (C < 0) C = 0;
      else if (C > 1) C = 1;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      let L = rawL + ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;
      if (L > 0.88) {
        const e = L - 0.88;
        L = 0.88 + 0.12 * (e / (e + 0.14));
      } else if (L < 0.04) {
        const e = 0.04 - L;
        L = 0.04 - 0.04 * (e / (e + 0.06));
      }
      out32[idx] = lut2D[(((C * 31) | 0) << 8) | (L <= 0 ? 0 : L >= 1 ? 255 : (L * 255) | 0)] ?? 0;

      ph += dPh;
      tint += dTint;
    }
  }
}

// ── Public Production Synthesis API ──────────────────────────────────────────

export function renderSeasonsPbrIntoImageData(
  imageData: ImageData,
  finishId: SeasonsPbrFinishId,
  opts: PbrModuleRenderOpts,
): void {
  const spec = SEASONS_FINISH_MAP.get(finishId);
  if (!spec) return;

  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;

  const safeDpr =
    Number.isFinite(opts.dpr) && opts.dpr > 0 ? Math.max(0.5, Math.min(4, opts.dpr)) : 1;
  const isMacro = opts.isSwatch;
  const zoom = isMacro ? 1.65 * (safeDpr * 0.5) : safeDpr * 0.5;
  const seed = hashString(spec.seedId) ^ 0x20261228;

  const lut2D = buildChromaticLut2D(spec);
  const rigPack = getRigLut(spec);
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);

  switch (spec.process) {
    case "washi-fiber":
      renderWashiFiber(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "silk-linen":
      renderSilkLinen(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "alabaster-quartz":
      renderAlabasterQuartz(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "lime-plaster":
      renderLimePlaster(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "travertine":
      renderTravertine(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "limestone-caustics":
      renderLimestoneCaustics(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "curly-maple":
      renderCurlyMaple(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "shou-sugi-ban":
      renderShouSugiBan(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "amber-lacquer":
      renderAmberLacquer(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "frosted-quartz":
      renderFrostedQuartz(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "glacial-ice":
      renderGlacialIce(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
    case "polar-slate":
      renderPolarSlate(out32, W, H, spec.params, rigPack, seed, isMacro, zoom, lut2D);
      break;
  }

  if (opts.showChamfer && !isMacro) {
    applyMaterialTopEdge(out32, W, H, spec, rigPack.light);
  }

  const alphaByte = Number.isFinite(opts.alphaByte)
    ? Math.max(0, Math.min(255, Math.round(opts.alphaByte)))
    : 255;
  if (alphaByte < 255) {
    applyAlphaByte(out32, W * H, alphaByte);
  }
}
