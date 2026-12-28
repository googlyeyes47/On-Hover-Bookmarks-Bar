/**
 * Procedural PBR Craft & Carbon Surface Synthesizer — Hover Bar v2.0 Production Engine
 *
 * Covers the 12 jury-selected finishes across 4 themes:
 * - Forest Pine: Bead-Blasted Evergreen Anodized, Acoustic Wool Twill, Dark Emerald Glazed Ceramic
 * - Warm Sand: Cross-Woven Belgian Sunlit Linen, Raw Cashmere Herringbone, Champagne Travertine
 * - Anodized Rose: Ceramic Bead-Blasted Rose-Slate, Satin Bordeaux Micro-Grain, Velvet Plum Suede
 * - Midnight Ink: 3K 2x2 Twill Carbon, Unidirectional Aerospace Prepreg, Hexagonal Stealth Carbon
 *
 * Pure Canvas 2D ImageData typed-array synthesis: zero external assets, zero URI images,
 * zero WebGL, zero dynamic code execution, deterministic PRNG, O(W*H) L1-fused passes,
 * and strict WCAG 2.1 AAA (>= 7.0:1 across entire bar text band).
 */

import type { PbrModuleRenderOpts } from "../types";

export type CraftCarbonPbrFinishId =
  | "forest-pine"
  | "forest-pine-e2"
  | "forest-pine-e3"
  | "warm-sand"
  | "warm-sand-e2"
  | "warm-sand-e3"
  | "anodized-rose"
  | "anodized-rose-e2"
  | "anodized-rose-e3"
  | "midnight-ink"
  | "midnight-ink-e2"
  | "midnight-ink-e3";

export const CRAFT_CARBON_PBR_IDS: ReadonlySet<string> = new Set<CraftCarbonPbrFinishId>([
  "forest-pine",
  "forest-pine-e2",
  "forest-pine-e3",
  "warm-sand",
  "warm-sand-e2",
  "warm-sand-e3",
  "anodized-rose",
  "anodized-rose-e2",
  "anodized-rose-e3",
  "midnight-ink",
  "midnight-ink-e2",
  "midnight-ink-e3",
]);

type RgbTuple = readonly [r: number, g: number, b: number];

interface RampStops {
  readonly shadow: RgbTuple;
  readonly mid: RgbTuple;
  readonly high: RgbTuple;
  readonly glint: RgbTuple;
}

interface MaterialPalette extends RampStops {
  readonly tintLow: RampStops;
  readonly tintHigh: RampStops;
}

interface StudioRig {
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
  readonly ambient: number;
  readonly tiltDeg: number;
}

interface LightBevel {
  readonly rim: RgbTuple;
  readonly high: RgbTuple;
  readonly low: RgbTuple;
  readonly crease: RgbTuple;
}

interface DarkBevel {
  readonly high: RgbTuple;
  readonly low: RgbTuple;
}

interface BeadAnodizedParams {
  readonly fineW: number;
  readonly macroFloor: number;
  readonly macroSpan: number;
  readonly microAmp: number;
  readonly sparkleGain: number;
  readonly sparkThresh: number;
}

interface GlazedCeramicParams {
  readonly macroFloor: number;
  readonly macroSpan: number;
  readonly specGain: number;
  readonly poolAmp: number;
  readonly ribFreq: number;
  readonly ribAmp: number;
  readonly craquelure: number;
  readonly crCell: number;
  readonly speckRate: number;
}

type CraftCarbonProcess =
  | "bead-anodized"
  | "twill-felt"
  | "glazed-ceramic"
  | "belgian-linen"
  | "cashmere-herringbone"
  | "champagne-travertine"
  | "velvet-suede"
  | "satin-micro-alloy"
  | "carbon-twill-3k"
  | "ud-prepreg-carbon"
  | "hex-stealth-carbon";

type BevelStyle = "anodized" | "cnc" | "clearcoat" | "ceramic" | "stone" | "textile";

interface BaseFinishConfig {
  readonly id: CraftCarbonPbrFinishId;
  readonly seedKey: string;
  readonly process: CraftCarbonProcess;
  readonly bevelStyle: BevelStyle;
  readonly textHex: string;
  readonly palette: MaterialPalette;
  readonly rig: StudioRig;
  readonly beadParams?: BeadAnodizedParams;
  readonly ceramicParams?: GlazedCeramicParams;
}

interface DarkFinishConfig extends BaseFinishConfig {
  readonly isDark: true;
  readonly bevel: DarkBevel;
}

interface LightFinishConfig extends BaseFinishConfig {
  readonly isDark: false;
  readonly bevel: LightBevel;
}

type CraftCarbonFinishConfig = DarkFinishConfig | LightFinishConfig;

interface RigLutPair {
  readonly light: Float32Array;
  readonly spec: Float32Array;
  readonly rig: StudioRig;
}

type FloatScratchKey =
  "f1" | "f2" | "f3" | "row1" | "row2" | "row3" | "row4" | "row5" | "row6" | "rigX1" | "rigX2";

type IntScratchKey = "iRow1" | "iRow2";

const LAB_DIR_SEED = 0x20261228;
const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

function packRgba32(r: number, g: number, b: number, a: number): number {
  if (IS_LITTLE_ENDIAN) {
    return ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
  }
  return ((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255);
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

// ── Precomputed Math & Noise Tables (Zero inner-loop trig/hash) ─────────────

const TRIG_N = 1024;
const TRIG_MASK = TRIG_N - 1;
const SIN_LUT = new Float32Array(TRIG_N);
const COS_LUT = new Float32Array(TRIG_N);
for (let i = 0; i < TRIG_N; i++) {
  const a = (i / TRIG_N) * Math.PI * 2;
  SIN_LUT[i] = Math.sin(a);
  COS_LUT[i] = Math.cos(a);
}

const PROF_N = 256;
const SIN_HALF_LUT = new Float32Array(PROF_N);
const COS_HALF_LUT = new Float32Array(PROF_N);
const SQRT_LUT = new Float32Array(PROF_N);
const SQRT_SIN_LUT = new Float32Array(PROF_N);
const POW62_SIN_LUT = new Float32Array(PROF_N);
const CIRCLE_PROF_LUT = new Float32Array(PROF_N);
const UD_FIL_LUT = new Float32Array(PROF_N);
for (let i = 0; i < PROF_N; i++) {
  const t = i / (PROF_N - 1);
  const s = Math.sin(t * Math.PI);
  SIN_HALF_LUT[i] = s;
  COS_HALF_LUT[i] = Math.cos(t * Math.PI);
  SQRT_LUT[i] = Math.sqrt(t);
  SQRT_SIN_LUT[i] = Math.sqrt(Math.max(0, s));
  POW62_SIN_LUT[i] = Math.max(0.0001, s) ** 0.62;
  const d = t * 2 - 1;
  CIRCLE_PROF_LUT[i] = Math.sqrt(Math.max(0, 1 - d * d));
  UD_FIL_LUT[i] =
    Math.sin(t * Math.PI * 18.0) * 0.44 +
    Math.sin(t * Math.PI * 42.0 + 0.8) * 0.34 +
    Math.sin(t * Math.PI * 86.0 + 1.9) * 0.22;
}

const TWILL_LUT_N = 256;
const TWILL_CROWN_T = new Float32Array(TWILL_LUT_N);
const TWILL_FIL_W = new Float32Array(TWILL_LUT_N);
const TWILL_ARCH_S = new Float32Array(TWILL_LUT_N);
const TWILL_ANISO_WARP = new Float32Array(TWILL_LUT_N);
const TWILL_ANISO_WEFT = new Float32Array(TWILL_LUT_N);
for (let i = 0; i < TWILL_LUT_N; i++) {
  const t = i / (TWILL_LUT_N - 1);
  const eT = Math.min(t, 1 - t);
  TWILL_CROWN_T[i] = eT >= 0.055 ? 1.0 : Math.sin((eT / 0.055) * (Math.PI * 0.5)) ** 0.65;
  TWILL_FIL_W[i] =
    Math.sin(t * Math.PI * 16.0) * 0.52 +
    Math.sin(t * Math.PI * 32.0 + 0.7) * 0.28 +
    Math.sin(t * Math.PI * 6.0) * 0.2;
  const sinS = Math.sin(t * Math.PI);
  TWILL_ARCH_S[i] = 0.28 + 0.72 * Math.max(0.0001, sinS) ** 0.36;
  const slopeS = Math.cos(t * Math.PI);
  TWILL_ANISO_WARP[i] = Math.exp(-(((slopeS - 0.22) / 0.56) ** 2));
  TWILL_ANISO_WEFT[i] = Math.exp(-(((slopeS + 0.32) / 0.52) ** 2));
}

// Deterministic 256x256 smooth noise lattice (zero tiling across bar widths)
const NT_SIZE = 256;
const NT_MASK = NT_SIZE - 1;
const NOISE_GRID = new Float32Array(NT_SIZE * NT_SIZE);
{
  let ns = 0x9e3779b9;
  for (let i = 0; i < NOISE_GRID.length; i++) {
    ns ^= ns << 13;
    ns ^= ns >>> 17;
    ns ^= ns << 5;
    NOISE_GRID[i] = (ns >>> 0) * 2.3283064365386963e-10 * 2 - 1;
  }
}

function fastNoise2D(x: number, y: number, ox: number, oy: number): number {
  const sx = x + ox + 65536;
  const sy = y + oy + 65536;
  const ix = sx | 0;
  const iy = sy | 0;
  const fx = sx - ix;
  const fy = sy - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const x0 = ix & NT_MASK;
  const x1 = (x0 + 1) & NT_MASK;
  const y0 = (iy & NT_MASK) << 8;
  const y1 = ((iy + 1) & NT_MASK) << 8;
  const a = NOISE_GRID[y0 | x0] ?? 0;
  const b = NOISE_GRID[y0 | x1] ?? 0;
  const c = NOISE_GRID[y1 | x0] ?? 0;
  const d = NOISE_GRID[y1 | x1] ?? 0;
  const ab = a + (b - a) * u;
  return ab + (c + (d - c) * u - ab) * v;
}

function fastFbm2D(x: number, y: number, ox: number, oy: number, octaves = 3): number {
  let val = 0;
  let amp = 0.56;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    val += amp * fastNoise2D(x * freq, y * freq, ox + o * 37.3, oy + o * 59.7);
    norm += amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return val / norm;
}

// ── Reusable Module-Level Typed Scratch Buffers (Zero GC Churn) ─────────────

const FLOAT_SCRATCH: Record<FloatScratchKey, Float32Array> = {
  f1: new Float32Array(0),
  f2: new Float32Array(0),
  f3: new Float32Array(0),
  row1: new Float32Array(0),
  row2: new Float32Array(0),
  row3: new Float32Array(0),
  row4: new Float32Array(0),
  row5: new Float32Array(0),
  row6: new Float32Array(0),
  rigX1: new Float32Array(0),
  rigX2: new Float32Array(0),
};

const INT_SCRATCH: Record<IntScratchKey, Int32Array> = {
  iRow1: new Int32Array(0),
  iRow2: new Int32Array(0),
};

function ensureBuf(key: FloatScratchKey, size: number): Float32Array {
  if (FLOAT_SCRATCH[key].length < size) {
    FLOAT_SCRATCH[key] = new Float32Array(size);
  }
  return FLOAT_SCRATCH[key];
}

function ensureIntBuf(key: IntScratchKey, size: number): Int32Array {
  if (INT_SCRATCH[key].length < size) {
    INT_SCRATCH[key] = new Int32Array(size);
  }
  return INT_SCRATCH[key];
}

// ── Deterministic Fast Hashing & Tone-Mapping ───────────────────────────────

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

function hash2Dsigned(ix: number, iy: number, seed: number): number {
  return hash2D(ix, iy, seed) * 2 - 1;
}

function filmicSCurve(hdr: number, toePow = 1.58, knee = 0.28): number {
  const p = Math.max(0, hdr) ** toePow;
  return Math.min(1.0, (p / (p + knee)) * 1.21);
}

// ── Exact WCAG 2.1 Colorimetry & Per-Entry 2D LUT AAA Clamping ──────────────

function hexToRgb(hex: string): RgbTuple {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function srgbToLin(c8: number): number {
  const c = c8 / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linToSrgb8(lin: number): number {
  const cl = Math.max(0, Math.min(1, lin));
  const s = cl <= 0.0031308 ? cl * 12.92 : 1.055 * cl ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
}

function enforceAaaRgb(
  r: number,
  g: number,
  b: number,
  isDark: boolean,
  textY: number,
  targetCR = 7.12,
): RgbTuple {
  let ri = Math.max(0, Math.min(255, Math.round(r)));
  let gi = Math.max(0, Math.min(255, Math.round(g)));
  let bi = Math.max(0, Math.min(255, Math.round(b)));

  if (isDark) {
    const maxSafeY = Math.max(0.004, (textY + 0.05) / targetCR - 0.05);
    const y = relativeLuminance(ri, gi, bi);
    if (y > maxSafeY && y > 0.0005) {
      const scale = (maxSafeY * 0.992) / y;
      ri = linToSrgb8(srgbToLin(ri) * scale);
      gi = linToSrgb8(srgbToLin(gi) * scale);
      bi = linToSrgb8(srgbToLin(bi) * scale);
      while (relativeLuminance(ri, gi, bi) > maxSafeY && (ri > 0 || gi > 0 || bi > 0)) {
        if (gi >= ri && gi >= bi && gi > 0) gi--;
        else if (ri >= bi && ri > 0) ri--;
        else if (bi > 0) bi--;
        else break;
      }
    }
  } else {
    const minSafeY = Math.min(0.95, targetCR * (textY + 0.05) - 0.05);
    const y = relativeLuminance(ri, gi, bi);
    if (y < minSafeY) {
      const lr = srgbToLin(ri);
      const lg = srgbToLin(gi);
      const lb = srgbToLin(bi);
      const denom = Math.max(y, 0.01);
      const scale = (minSafeY * 1.008) / denom;
      let nr = lr * scale;
      let ng = lg * scale;
      let nb = lb * scale;
      if (nr > 1 || ng > 1 || nb > 1) {
        const tLift = (minSafeY - y) / Math.max(0.001, 1 - y);
        nr = lr + (1 - lr) * tLift;
        ng = lg + (1 - lg) * tLift;
        nb = lb + (1 - lb) * tLift;
      }
      ri = linToSrgb8(nr);
      gi = linToSrgb8(ng);
      bi = linToSrgb8(nb);
      while (relativeLuminance(ri, gi, bi) < minSafeY && (ri < 255 || gi < 255 || bi < 255)) {
        if (ri < 255) ri++;
        if (gi < 255) gi++;
        if (bi < 255) bi++;
      }
    }
  }
  return [ri, gi, bi];
}

// 2D Material LUT: 16 tint rows x 512 luminance columns (32KB, L1 cache resident)
const LUT2D_CACHE = new Map<string, Uint32Array>();

type FourStops = readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple];

function scaleStopY(rgb: RgbTuple, maxY: number): RgbTuple {
  const y = relativeLuminance(rgb[0], rgb[1], rgb[2]);
  if (y <= maxY || y <= 0.0005) return rgb;
  const sc = maxY / y;
  return [
    linToSrgb8(srgbToLin(rgb[0]) * sc),
    linToSrgb8(srgbToLin(rgb[1]) * sc),
    linToSrgb8(srgbToLin(rgb[2]) * sc),
  ];
}

function normalizeDarkStops(stops: FourStops, maxSafeY: number): FourStops {
  return [
    stops[0],
    scaleStopY(stops[1], maxSafeY * 0.45),
    scaleStopY(stops[2], maxSafeY * 0.78),
    scaleStopY(stops[3], maxSafeY * 0.99),
  ];
}

function evalRamp4(stops: FourStops, t: number): RgbTuple {
  const [s, m, h, g] = stops;
  if (t < 0.42) {
    const k = t / 0.42;
    const e = k * 0.85 + k * k * (3 - 2 * k) * 0.15;
    return [s[0] + (m[0] - s[0]) * e, s[1] + (m[1] - s[1]) * e, s[2] + (m[2] - s[2]) * e];
  }
  if (t < 0.82) {
    const k = (t - 0.42) / 0.4;
    const e = k * 0.82 + k * k * (3 - 2 * k) * 0.18;
    return [m[0] + (h[0] - m[0]) * e, m[1] + (h[1] - m[1]) * e, m[2] + (h[2] - m[2]) * e];
  }
  const k = (t - 0.82) / 0.18;
  return [h[0] + (g[0] - h[0]) * k, h[1] + (g[1] - h[1]) * k, h[2] + (g[2] - h[2]) * k];
}

function getMaterialLut2D(config: CraftCarbonFinishConfig, alphaByte: number): Uint32Array {
  const key = `${config.id}|${alphaByte}`;
  const cached = LUT2D_CACHE.get(key);
  if (cached) return cached;

  const lut = new Uint32Array(16 * 512);
  const [tR, tG, tB] = hexToRgb(config.textHex);
  const textY = relativeLuminance(tR, tG, tB);
  const p = config.palette;

  let mainStops: FourStops = [p.shadow, p.mid, p.high, p.glint];
  let lowTintStops: FourStops = [p.tintLow.shadow, p.tintLow.mid, p.tintLow.high, p.tintLow.glint];
  let highTintStops: FourStops = [
    p.tintHigh.shadow,
    p.tintHigh.mid,
    p.tintHigh.high,
    p.tintHigh.glint,
  ];

  if (config.isDark) {
    const maxSafeY = Math.max(0.004, (textY + 0.05) / 7.14 - 0.05);
    mainStops = normalizeDarkStops(mainStops, maxSafeY);
    lowTintStops = normalizeDarkStops(lowTintStops, maxSafeY);
    highTintStops = normalizeDarkStops(highTintStops, maxSafeY);
  }

  for (let ti = 0; ti < 16; ti++) {
    const tint = ti / 15;
    const rowOff = ti << 9;
    for (let li = 0; li < 512; li++) {
      const lNorm = li / 511;
      const mRgb = evalRamp4(mainStops, lNorm);
      let r = mRgb[0];
      let g = mRgb[1];
      let b = mRgb[2];
      if (tint < 0.5) {
        const w = (0.5 - tint) * 2;
        const lRgb = evalRamp4(lowTintStops, lNorm);
        r += (lRgb[0] - r) * w;
        g += (lRgb[1] - g) * w;
        b += (lRgb[2] - b) * w;
      } else if (tint > 0.5) {
        const w = (tint - 0.5) * 2;
        const hRgb = evalRamp4(highTintStops, lNorm);
        r += (hRgb[0] - r) * w;
        g += (hRgb[1] - g) * w;
        b += (hRgb[2] - b) * w;
      }
      const [ri, gi, bi] = enforceAaaRgb(r, g, b, config.isDark, textY, 7.12);
      lut[rowOff + li] = packRgba32(ri, gi, bi, alphaByte);
    }
  }

  if (LUT2D_CACHE.size >= 48) {
    LUT2D_CACHE.clear();
  }
  LUT2D_CACHE.set(key, lut);
  return lut;
}

// ── Asymmetric GGX / Cauchy Studio Softbox Rig LUTs ─────────────────────────

const RIG_CACHE = new Map<CraftCarbonPbrFinishId, RigLutPair>();

function ggxCauchySoftbox(u: number, center: number, wL: number, wR: number): number {
  const d = u - center;
  const w = d < 0 ? wL : wR;
  const z = d / w;
  const z2 = z * z;
  return 1 / (1 + z2 * (1 + 0.44 * z2));
}

function getRigLuts(id: CraftCarbonPbrFinishId, rig: StudioRig): RigLutPair {
  const cached = RIG_CACHE.get(id);
  if (cached) return cached;

  const N = 512;
  const light = new Float32Array(N);
  const spec = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const u = -0.15 + (i / (N - 1)) * 1.3;
    const b0 = rig.a0 * ggxCauchySoftbox(u, rig.x0, rig.wL0, rig.wR0);
    const b1 = rig.a1 * ggxCauchySoftbox(u, rig.x1, rig.wL1, rig.wR1);
    const core =
      rig.coreA !== undefined && rig.coreW !== undefined
        ? rig.coreA * ggxCauchySoftbox(u, rig.x0, rig.coreW, rig.coreW * 1.18)
        : 0;
    const edgeBounce = 0.08 * ggxCauchySoftbox(u, rig.x0 > 0.5 ? 0.04 : 0.96, 0.1, 0.1);
    const hdr = Math.max(0, rig.ambient + b0 + b1 + core + edgeBounce);
    light[i] = filmicSCurve(hdr, 1.58, 0.28);
  }
  for (let i = 0; i < N; i++) {
    const lCurr = light[i] ?? 0;
    const peak = Math.max(0, (lCurr - 0.24) / 0.76);
    spec[i] = Math.min(1.22, 0.12 + peak * peak * 1.05);
  }

  const pair: RigLutPair = { light, spec, rig };
  RIG_CACHE.set(id, pair);
  return pair;
}

function precomputeRowRig(
  W: number,
  rigLight: Float32Array,
  rigSpec: Float32Array,
  uOff: number,
  uSpan: number,
): { rxL: Float32Array; rxS: Float32Array } {
  const rxL = ensureBuf("rigX1", W);
  const rxS = ensureBuf("rigX2", W);
  const stepU = uSpan / Math.max(1, W - 1);
  for (let x = 0; x < W; x++) {
    const u = uOff + x * stepU;
    let ri = ((u + 0.15) * 393.0769) | 0;
    if (ri < 0) ri = 0;
    else if (ri > 511) ri = 511;
    rxL[x] = rigLight[ri] ?? 0;
    rxS[x] = rigSpec[ri] ?? 0;
  }
  return { rxL, rxS };
}

function sampleRig(arr: Float32Array, u: number): number {
  let ri = ((u + 0.15) * 393.0769) | 0;
  if (ri < 0) ri = 0;
  else if (ri > 511) ri = 511;
  return arr[ri] ?? 0;
}

// ── Material-Appropriate Top Optical Bevel (Clean Seamless Bottom Edge) ─────

function applyTopOpticalBevel(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  alphaByte: number,
  lightSampler: (u: number) => number,
): void {
  if (H < 12) return;
  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(22, W * 0.035);
  const compact = H < 56;
  const style = config.bevelStyle;

  if (!config.isDark) {
    const [rimR, rimG, rimB] = config.bevel.rim;
    const [hiR, hiG, hiB] = config.bevel.high;
    const [loR, loG, loB] = config.bevel.low;
    const [crR, crG, crB] = config.bevel.crease;
    const rimAlpha = style === "textile" ? 0.14 : 0.24;
    const hiAlpha1 = style === "textile" ? 0.55 : 0.82;
    const hiAlpha2 = style === "textile" ? 0.28 : 0.44;
    const creaseAlpha = style === "textile" ? 0.06 : 0.11;

    for (let x = 0; x < W; x++) {
      const u = x * invW;
      const L = lightSampler(u);
      let fade = 1;
      if (x < cornerFadePx) fade = x / cornerFadePx;
      else if (x > W - 1 - cornerFadePx) fade = (W - 1 - x) / cornerFadePx;

      const p0 = out32[x] ?? 0;
      const a0 = rimAlpha * fade;
      const i0 = 1 - a0;
      out32[x] = packRgba32(
        (unpackR(p0) * i0 + rimR * a0) | 0,
        (unpackG(p0) * i0 + rimG * a0) | 0,
        (unpackB(p0) * i0 + rimB * a0) | 0,
        alphaByte,
      );

      const sp = Math.min(1, 0.28 + Math.max(0, L) * 0.82);
      const chR = loR + (hiR - loR) * sp;
      const chG = loG + (hiG - loG) * sp;
      const chB = loB + (hiB - loB) * sp;

      const idx1 = W + x;
      const p1 = out32[idx1] ?? 0;
      const a1 = hiAlpha1 * fade;
      const i1 = 1 - a1;
      out32[idx1] = packRgba32(
        Math.min(255, (unpackR(p1) * i1 + chR * a1) | 0),
        Math.min(255, (unpackG(p1) * i1 + chG * a1) | 0),
        Math.min(255, (unpackB(p1) * i1 + chB * a1) | 0),
        alphaByte,
      );

      if (!compact) {
        const idx2 = 2 * W + x;
        const p2 = out32[idx2] ?? 0;
        const a2 = hiAlpha2 * fade;
        const i2 = 1 - a2;
        out32[idx2] = packRgba32(
          Math.min(255, (unpackR(p2) * i2 + chR * a2) | 0),
          Math.min(255, (unpackG(p2) * i2 + chG * a2) | 0),
          Math.min(255, (unpackB(p2) * i2 + chB * a2) | 0),
          alphaByte,
        );
      }

      const creaseRow = compact ? 2 : 3;
      const idx3 = creaseRow * W + x;
      const p3 = out32[idx3] ?? 0;
      const a3 = creaseAlpha * fade;
      const i3 = 1 - a3;
      out32[idx3] = packRgba32(
        (unpackR(p3) * i3 + crR * a3) | 0,
        (unpackG(p3) * i3 + crG * a3) | 0,
        (unpackB(p3) * i3 + crB * a3) | 0,
        alphaByte,
      );
    }
    return;
  }

  const [hiR, hiG, hiB] = config.bevel.high;
  const [loR, loG, loB] = config.bevel.low;
  let alphas: readonly number[];
  let creaseDark: number;
  if (style === "cnc" || style === "anodized") {
    alphas = compact ? [0.78, 0.44] : [0.8, 0.9, 0.42];
    creaseDark = 0.14;
  } else if (style === "clearcoat" || style === "ceramic") {
    alphas = compact ? [0.68, 0.36] : [0.72, 0.78, 0.36];
    creaseDark = 0.08;
  } else {
    alphas = compact ? [0.34, 0.16] : [0.34, 0.38, 0.16];
    creaseDark = 0.06;
  }

  const creaseRow = compact ? 2 : 3;
  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const L = lightSampler(u);
    let fade = 1;
    if (x < cornerFadePx) fade = x / cornerFadePx;
    else if (x > W - 1 - cornerFadePx) fade = (W - 1 - x) / cornerFadePx;

    const sp = Math.min(1, 0.18 + Math.max(0, L) * 0.94);
    const chR = loR + (hiR - loR) * sp;
    const chG = loG + (hiG - loG) * sp;
    const chB = loB + (hiB - loB) * sp;

    for (let y = 0; y < alphas.length; y++) {
      const idx = y * W + x;
      const p = out32[idx] ?? 0;
      const a = (alphas[y] ?? 0) * fade;
      const invA = 1 - a;
      out32[idx] = packRgba32(
        Math.min(255, (unpackR(p) * invA + chR * a) | 0),
        Math.min(255, (unpackG(p) * invA + chG * a) | 0),
        Math.min(255, (unpackB(p) * invA + chB * a) | 0),
        alphaByte,
      );
    }

    const idx3 = creaseRow * W + x;
    const p3 = out32[idx3] ?? 0;
    const cm = 1 - creaseDark * fade;
    out32[idx3] = packRgba32(
      (unpackR(p3) * cm) | 0,
      (unpackG(p3) * cm) | 0,
      (unpackB(p3) * cm) | 0,
      alphaByte,
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// L1-CACHE FUSED PBR SURFACE SYNTHESIZERS (11 PROCESSES / 12 FINISHES)
// ═══════════════════════════════════════════════════════════════════════════

// 1. BEAD-BLASTED ANODIZED MATTE (forest-pine, anodized-rose)
function renderBeadBlastedAnodized(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const p = config.beadParams;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;
  const uStep = uSpan * invW;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);

  const prevSmooth = ensureBuf("row1", W);
  const prevH = ensureBuf("row2", W);
  prevSmooth.fill(0, 0, W);
  prevH.fill(0, 0, W);

  const fineW = p?.fineW ?? 0.56;
  const smoothW = 1 - fineW;
  const macroFloor = p?.macroFloor ?? 0.075;
  const macroSpan = p?.macroSpan ?? 0.68;
  const microAmp = p?.microAmp ?? 0.4;
  const sparkleGain = p?.sparkleGain ?? 0.72;
  const sparkThresh = p?.sparkThresh ?? 0.83;
  const invSparkRange = 1 / (1 - sparkThresh);
  let dith = splitmix32(seed ^ 0x517cc1b7) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const v = y * invH;
    const domeY = (0.44 - v) * 0.135;
    let u = uOff + tiltShear * (v - 0.5);
    let s = splitmix32(seed ^ Math.imul(y + 19, 2654435761)) | 1;
    let sp = splitmix32(seed ^ 0x9e3779b9 ^ Math.imul(y + 109, 668265263)) | 1;
    let hx = 0;
    let hLeft = 0;

    for (let x = 0; x < W; x++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const r1 = ((s << 16) >> 16) * 3.0517578125e-5;
      const r2 = (s >> 16) * 3.0517578125e-5;
      hx = hx * 0.44 + r2 * 0.56;
      const hy = hx * 0.62 + (prevSmooth[x] ?? 0) * 0.38;
      prevSmooth[x] = hy;
      const hC = r1 * fineW + hy * smoothW;

      const dx = x > 0 ? hC - hLeft : 0;
      const dy = y > 0 ? hC - (prevH[x] ?? 0) : 0;
      hLeft = hC;
      prevH[x] = hC;

      let ri = ((u + 0.15) * 393.0769) | 0;
      if (ri < 0) ri = 0;
      else if (ri > 511) ri = 511;
      const studioL = rigLight[ri] ?? 0;
      const specL = rigSpec[ri] ?? 0;

      const adx = dx < 0 ? -dx : dx;
      const ady = dy < 0 ? -dy : dy;
      const ndl = (dx * 0.48 + dy * 0.94 + domeY) / (1 + adx + ady);

      sp ^= sp << 13;
      sp ^= sp >>> 17;
      sp ^= sp << 5;
      const rf = (sp >>> 0) * 2.3283064365386963e-10;
      let sparkle = 0;
      if (rf > sparkThresh && specL > 0.18) {
        const k = (rf - sparkThresh) * invSparkRange;
        sparkle = k * k * k * sparkleGain * specL;
      }

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        macroFloor +
        macroSpan * studioL +
        ndl * microAmp * (0.45 + 0.68 * studioL) +
        hC * 0.07 * (0.48 + 0.56 * studioL) +
        sparkle +
        dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = 0.48 + sparkle * 1.75 + hC * 0.24;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
      u += uStep;
    }
  }
}

// 2. PINE-CANOPY ACOUSTIC WOOL TWILL (forest-pine-e2)
function renderTwillFelt(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;

  const cell = (isMacro ? 7.2 : 5.0) * scale;
  const invCell = 1 / cell;
  const sMel = splitmix32(seed ^ 0x31415926);
  const ox = (seed & 255) * 0.5;
  const oy = ((seed >>> 8) & 255) * 0.5;

  const maxC = Math.ceil(W * invCell) + 6;
  const maxR = Math.ceil(H * invCell) + 6;
  const warpTone = new Float32Array(maxR);
  const weftTone = new Float32Array(maxC);
  for (let i = 0; i < maxR; i++) warpTone[i] = hash2Dsigned(i, 11, sMel) * 0.105;
  for (let i = 0; i < maxC; i++) weftTone[i] = hash2Dsigned(i, 23, sMel) * 0.105;

  const colIx = ensureIntBuf("iRow1", W);
  const colCrown = ensureBuf("row1", W);
  const colCos = ensureBuf("row2", W);
  const colWeftTone = ensureBuf("row3", W);
  const colFxHalf = ensureBuf("row4", W);
  for (let x = 0; x < W; x++) {
    const wob = fastNoise2D(x * 0.015, 2.3, ox, oy) * 0.34;
    const gx = (x + wob) * invCell + 2;
    const ix = gx | 0;
    const fx = gx - ix;
    const fxi = (fx * 255) | 0;
    const cIdx = ix < 0 ? 0 : ix < maxC ? ix : maxC - 1;
    colIx[x] = ix;
    colFxHalf[x] = fx * 0.5;
    colCrown[x] = POW62_SIN_LUT[fxi] ?? 0;
    colCos[x] = COS_HALF_LUT[fxi] ?? 0;
    colWeftTone[x] = weftTone[cIdx] ?? 0;
  }

  // Organic felted merino wool surface hairs
  const fuzzLayer = ensureBuf("f3", W * H);
  fuzzLayer.fill(0, 0, W * H);
  const areaScale = (W * H) / (2360 * 80);
  const hairCount = Math.max(220, Math.round(1100 * areaScale));
  let sr = splitmix32(seed ^ 0x426f6f74) | 1;
  for (let i = 0; i < hairCount; i++) {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    let px = (sr >>> 0) * 2.3283064365386963e-10 * W;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    let py = (sr >>> 0) * 2.3283064365386963e-10 * H;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const angIdx = (sr >>> 22) & TRIG_MASK;
    const dx = (COS_LUT[angIdx] ?? 0) * 0.9;
    const dy = (SIN_LUT[angIdx] ?? 0) * 0.9;
    const len = ((6 + (sr & 15)) * scale) | 0;
    const sign = sr & 16 ? 1 : -0.55;
    const invLen = 255 / Math.max(1, len);
    for (let k = 0; k < len; k++) {
      const ix = px | 0;
      const iy = py | 0;
      if (ix >= 0 && ix < W && iy >= 0 && iy < H) {
        const fIdx = iy * W + ix;
        fuzzLayer[fIdx] =
          (fuzzLayer[fIdx] ?? 0) + sign * (SIN_HALF_LUT[(k * invLen) | 0] ?? 0) * 0.115;
      }
      px += dx;
      py += dy;
    }
  }

  const { rxL } = precomputeRowRig(W, rigLight, rigSpec, uOff, uSpan);
  let dith = splitmix32(seed ^ 0x517cc1b7) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const domeY = (0.42 - y * invH) * 0.075;
    const wY = fastNoise2D(4.1, y * 0.028, ox + 17, oy + 29) * 0.34;
    const gy = (y + wY) * invCell + 2;
    const iy = gy | 0;
    const fy = gy - iy;
    const fyi = (fy * 255) | 0;
    const crownY = POW62_SIN_LUT[fyi] ?? 0;
    const cosY = COS_HALF_LUT[fyi] ?? 0;
    const rIdx = iy < 0 ? 0 : iy < maxR ? iy : maxR - 1;
    const wToneY = warpTone[rIdx] ?? 0;
    const fyHalf = fy * 0.5;
    const siWeft2 = (fyHalf * 255) | 0;
    const siWeft3 = ((0.5 + fyHalf) * 255) | 0;
    const archW2 = SQRT_SIN_LUT[siWeft2] ?? 0;
    const archW3 = SQRT_SIN_LUT[siWeft3] ?? 0;
    const cosW2 = COS_HALF_LUT[siWeft2] ?? 0;
    const cosW3 = COS_HALF_LUT[siWeft3] ?? 0;

    let fz = splitmix32(seed ^ 0x27182818 ^ Math.imul(y + 43, 668265263)) | 1;

    for (let x = 0; x < W; x++) {
      const ix = colIx[x] ?? 0;
      const phase = (ix + iy) & 3;
      const isWarp = phase < 2;

      let hYarn: number;
      let slopeX: number;
      let slopeY: number;
      let yTone: number;
      if (isWarp) {
        const si = ((phase * 0.5 + (colFxHalf[x] ?? 0)) * 255) | 0;
        const archS = SQRT_SIN_LUT[si] ?? 0;
        hYarn = (0.56 + 0.44 * archS) * (0.52 + 0.48 * crownY);
        slopeX = (COS_HALF_LUT[si] ?? 0) * crownY;
        slopeY = cosY * archS;
        yTone = wToneY;
      } else {
        const archS = phase === 2 ? archW2 : archW3;
        const crownX = colCrown[x] ?? 0;
        hYarn = (0.54 + 0.46 * archS) * (0.5 + 0.5 * crownX);
        slopeX = (colCos[x] ?? 0) * archS;
        slopeY = (phase === 2 ? cosW2 : cosW3) * crownX;
        yTone = colWeftTone[x] ?? 0;
      }

      fz ^= fz << 13;
      fz ^= fz >>> 17;
      fz ^= fz << 5;
      const fuzz = ((fz >>> 0) * 2.3283064365386963e-10 - 0.5) * 0.115;
      const surfaceHair = fuzzLayer[row + x] ?? 0;

      const studioL = rxL[x] ?? 0;
      const ndl = (slopeX * 0.34 + slopeY * 0.56) * 0.12;
      const ao = 0.52 + 0.48 * hYarn;
      const dirBias = isWarp ? 0.052 : -0.044;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        (0.14 + 0.52 * studioL) * ao +
        ndl * (0.55 + 0.45 * studioL) +
        dirBias * (0.58 + 0.42 * studioL) +
        yTone +
        fuzz +
        surfaceHair +
        domeY +
        dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = 0.48 + (isWarp ? 0.22 : -0.18) + yTone * 3.4 + surfaceHair * 1.5;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
    }
  }
}

// 3. DARK EMERALD GLAZED CERAMIC WITH 1PX CRAQUELURE (forest-pine-e3)
function renderGlazedCeramic(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
  alphaByte: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const p = config.ceramicParams;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;

  const ox1 = (seed & 255) * 0.67;
  const oy1 = ((seed >>> 8) & 255) * 0.79;
  const ox2 = ((seed >>> 16) & 255) * 0.59;
  const oy2 = ((seed >>> 24) & 255) * 0.83;

  const cw = ((W + 7) >> 3) + 2;
  const ch = ((H + 3) >> 2) + 2;
  const waveF = ensureBuf("f1", cw * ch);
  const poolF = ensureBuf("f2", cw * ch);
  const scX = 8 / scale;
  const scY = 4 / scale;

  const RAD2T = TRIG_N / (Math.PI * 2);
  const ribFreq = p?.ribFreq ?? 0.085;
  const ribAmp = p?.ribAmp ?? 0.14;
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * scY;
    const row = cy * cw;
    const ribBase = wy * ribFreq;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * scX;
      const wDrift = fastNoise2D(wx * 0.006, wy * 0.012, ox1, oy1);
      const melt = fastFbm2D(wx * 0.014, wy * 0.018, ox1 + 31, oy1 + 19, 2);
      const wheel = (SIN_LUT[(((ribBase + wDrift * 2.2) * RAD2T) | 0) & TRIG_MASK] ?? 0) * ribAmp;
      waveF[row + cx] = melt * 0.74 + wheel;
      const q = fastFbm2D(wx * 0.009, wy * 0.015, ox2 + 13, oy2 + 41, 2);
      const microPool =
        fastNoise2D(wx * 0.036 + q * 1.2, wy * 0.042 - q, ox2 + 73, oy1 + 61) * 0.35;
      poolF[row + cx] = q * 0.72 + microPool;
    }
  }

  const crStr = p?.craquelure ?? 0;
  const hasCraquelure = crStr > 0;
  const vertGlaze = ensureBuf("row1", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    const specularBand = Math.exp(-(((v - 0.2) / 0.17) ** 2)) * 0.24;
    const bodyWrap = Math.exp(-(((v - 0.52) / 0.45) ** 2)) * 0.06;
    vertGlaze[y] = specularBand + bodyWrap - v * 0.1;
  }

  let dith = splitmix32(seed ^ 0x1b873593) | 1;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);
  const rStep = uSpan * invW * 393.0769;
  const macroFloor = p?.macroFloor ?? 0.06;
  const macroSpan = p?.macroSpan ?? 0.48;
  const specGain = p?.specGain ?? 0.32;
  const poolAmp = p?.poolAmp ?? 0.17;
  const speckRate = p?.speckRate ?? 0.015;
  const hiSpeck = 1 - speckRate;
  const loSpeck = speckRate * 1.15;

  const rPool = ensureBuf("row2", cw);
  const rWdx = ensureBuf("row4", cw);
  const rWdy = ensureBuf("row5", cw);

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const v = y * invH;
    const vGlaze = vertGlaze[y] ?? 0;
    let rPos = (uOff + tiltShear * (v - 0.5) + 0.15) * 393.0769;

    const cy0 = y >> 2;
    const fy = (y & 3) * 0.25;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;

    for (let cx = 0; cx < cw - 1; cx++) {
      const i0 = cR0 + cx;
      const i1 = cR1 + cx;
      const w0 = waveF[i0] ?? 0;
      rWdx[cx] = ((waveF[i0 + 1] ?? 0) - w0) * 7.8615;
      rWdy[cx] = (waveF[i1] ?? 0) - w0;
      rPool[cx] = (poolF[i0] ?? 0) * invFy + (poolF[i1] ?? 0) * fy;
    }
    rPool[cw - 1] = rPool[cw - 2] ?? 0;

    let sp = splitmix32(seed ^ 0xbb67ae85 ^ Math.imul(y + 53, 668265263)) | 1;

    for (let x = 0; x < W; x++) {
      const cx0 = x >> 3;
      const fx = (x & 7) * 0.125;
      const waveDy = rWdy[cx0] ?? 0;
      const p0 = rPool[cx0] ?? 0;
      const pool = p0 + ((rPool[cx0 + 1] ?? 0) - p0) * fx;

      let ri = (rPos + (rWdx[cx0] ?? 0)) | 0;
      if (ri < 0) ri = 0;
      else if (ri > 511) ri = 511;
      const studioL = rigLight[ri] ?? 0;
      const specL = rigSpec[ri] ?? 0;

      const fresnelSpec = specL * specL * specGain * (0.76 + 0.42 * (0.28 - waveDy * 1.15));
      const ribShade = waveDy * 0.16 * (0.45 + 0.65 * studioL);

      sp ^= sp << 13;
      sp ^= sp >>> 17;
      sp ^= sp << 5;
      const rn = (sp >>> 0) * 2.3283064365386963e-10;
      let stonewareSpeck = (rn - 0.5) * 0.028;
      let speckTint = 0;
      if (rn > hiSpeck) {
        stonewareSpeck = -0.22;
        speckTint = -0.28;
      } else if (rn < loSpeck) {
        stonewareSpeck = 0.2 * (0.45 + 0.65 * studioL);
        speckTint = 0.38;
      }

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        macroFloor +
        macroSpan * studioL +
        fresnelSpec +
        vGlaze * (0.48 + 0.58 * studioL) +
        pool * poolAmp +
        ribShade +
        stonewareSpeck +
        dv;
      if (L > 0.82) {
        const e = L - 0.82;
        L = 0.82 + 0.18 * (e / (e + 0.22));
      } else if (L < 0.03) {
        const e = 0.03 - L;
        L = 0.03 - 0.03 * (e / (e + 0.05));
      }
      let tint = 0.42 + pool * 0.4 + fresnelSpec * 1.55 + speckTint;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
      rPos += rStep;
    }
  }

  // 1px Kyoto Celadon Kiln-Craquelure Hairline Pass (100% AAA via lut2d)
  if (hasCraquelure) {
    const sCr = splitmix32(seed ^ 0xa54ff53a);
    const cCell = (p?.crCell ?? 30) * scale * (isMacro ? 1.12 : 1.0);
    const gxN = Math.ceil(W / cCell) + 2;
    const gyN = Math.ceil(H / cCell) + 2;
    const vx = new Float32Array(gxN * gyN);
    const vy = new Float32Array(gxN * gyN);
    for (let gy = 0; gy < gyN; gy++) {
      for (let gx = 0; gx < gxN; gx++) {
        const id = gy * gxN + gx;
        const stag = (gy & 1) * 0.45;
        vx[id] = (gx - 0.5 + stag + (hash2D(gx, gy, sCr) - 0.5) * 0.68) * cCell;
        vy[id] = (gy - 0.5 + (hash2D(gx, gy, sCr + 701) - 0.5) * 0.68) * cCell;
      }
    }

    const drawCrazeSegment = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      bend: number,
      strength: number,
    ): void => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const steps = Math.max(4, Math.ceil(dist * 1.15));
      const invS = 1 / steps;
      const nx = -dy / Math.max(1, dist);
      const ny = dx / Math.max(1, dist);
      for (let s = 0; s <= steps; s++) {
        const t = s * invS;
        const arc = (SIN_HALF_LUT[(t * 255) | 0] ?? 0) * bend;
        const px = (x0 + dx * t + nx * arc) | 0;
        const py = (y0 + dy * t + ny * arc) | 0;
        if (px < 1 || px >= W - 1 || py < 4 || py >= H - 1) continue;
        const u = uOff + px * invW * uSpan + tiltShear * (py * invH - 0.5);
        let ri = ((u + 0.15) * 393.0769) | 0;
        if (ri < 0) ri = 0;
        else if (ri > 511) ri = 511;
        const studioL = rigLight[ri] ?? 0;
        const specL = rigSpec[ri] ?? 0;

        const idx = py * W + px;
        const baseP = out32[idx] ?? 0;
        const darkLut = lut2d[(4 << 9) | Math.max(18, ((0.06 + 0.28 * studioL) * 511) | 0)] ?? 0;
        const a = (0.28 + 0.24 * strength) * crStr;
        const ia = 1 - a;
        out32[idx] = packRgba32(
          (unpackR(baseP) * ia + unpackR(darkLut) * a) | 0,
          (unpackG(baseP) * ia + unpackG(darkLut) * a) | 0,
          (unpackB(baseP) * ia + unpackB(darkLut) * a) | 0,
          alphaByte,
        );
        if (specL > 0.22) {
          const idxR = idx + 1;
          const rimP = out32[idxR] ?? 0;
          const hiL = Math.min(508, ((0.38 + 0.54 * specL) * 511) | 0);
          const rimLut = lut2d[(14 << 9) | hiL] ?? 0;
          const ar = Math.min(0.42, (0.14 + 0.28 * specL) * strength * crStr);
          const iar = 1 - ar;
          out32[idxR] = packRgba32(
            (unpackR(rimP) * iar + unpackR(rimLut) * ar) | 0,
            (unpackG(rimP) * iar + unpackG(rimLut) * ar) | 0,
            (unpackB(rimP) * iar + unpackB(rimLut) * ar) | 0,
            alphaByte,
          );
        }
      }
    };

    for (let gy = 0; gy < gyN; gy++) {
      for (let gx = 0; gx < gxN; gx++) {
        const id = gy * gxN + gx;
        const x0 = vx[id] ?? 0;
        const y0 = vy[id] ?? 0;
        const hEdge = hash2D(gx, gy, sCr + 1301);
        if (gx + 1 < gxN && hEdge > 0.14) {
          const idR = id + 1;
          drawCrazeSegment(
            x0,
            y0,
            vx[idR] ?? 0,
            vy[idR] ?? 0,
            (hEdge - 0.55) * 6.0,
            0.55 + hEdge * 0.45,
          );
        }
        const hDown = hash2D(gx, gy, sCr + 1907);
        if (gy + 1 < gyN && hDown > 0.12) {
          const idD = id + gxN;
          drawCrazeSegment(
            x0,
            y0,
            vx[idD] ?? 0,
            vy[idD] ?? 0,
            (hDown - 0.55) * 5.5,
            0.55 + hDown * 0.45,
          );
        }
        if (gx + 1 < gxN && gy + 1 < gyN && hEdge > 0.66) {
          const idDiag = id + gxN + 1;
          drawCrazeSegment(
            x0,
            y0,
            vx[idDiag] ?? 0,
            vy[idDiag] ?? 0,
            (hDown - 0.5) * 4.5,
            0.42 + hDown * 0.35,
          );
        }
      }
    }
  }
}

// 4. CROSS-WOVEN BELGIAN SUNLIT LINEN (warm-sand)
function renderBelgianLinen(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;

  const pitchX = (isMacro ? 7.8 : 5.6) * scale;
  const pitchY = (isMacro ? 7.5 : 5.4) * scale;
  const invPX = 1 / pitchX;
  const invPY = 1 / pitchY;

  const sWarp = splitmix32(seed ^ 0x1a2b3c4d);
  const sWeft = splitmix32(seed ^ 0x5e6f7a8b);
  const ox = (seed & 255) * 0.43;
  const oy = ((seed >>> 8) & 255) * 0.67;

  const maxCols = Math.ceil(W * invPX) + 6;
  const maxRows = Math.ceil(H * invPY) + 6;
  const warpTone = new Float32Array(maxCols);
  const warpInvWidth = new Float32Array(maxCols);
  const weftTone = new Float32Array(maxRows);
  const weftInvWidth = new Float32Array(maxRows);

  for (let i = 0; i < maxCols; i++) {
    const r1 = hash2Dsigned(i, 11, sWarp);
    const r2 = hash2Dsigned(i, 29, sWarp);
    const isSlub = hash2D(i, 53, sWarp) > 0.85;
    warpTone[i] = r1 * 0.105 + (isSlub ? -0.075 : 0);
    const w = Math.min(1.03, (isSlub ? 0.94 : 0.84) + r2 * 0.12);
    warpInvWidth[i] = 2 / w;
  }
  for (let j = 0; j < maxRows; j++) {
    const r1 = hash2Dsigned(j, 17, sWeft);
    const r2 = hash2Dsigned(j, 37, sWeft);
    const isSlub = hash2D(j, 61, sWeft) > 0.84;
    weftTone[j] = r1 * 0.11 + (isSlub ? -0.08 : 0);
    const w = Math.min(1.03, (isSlub ? 0.94 : 0.84) + r2 * 0.12);
    weftInvWidth[j] = 2 / w;
  }

  const colIx = ensureIntBuf("iRow1", W);
  const colProfW = ensureBuf("row1", W);
  const colNxW = ensureBuf("row2", W);
  const colArchFOver = ensureBuf("row3", W);
  const colArchFUnder = ensureBuf("row4", W);
  const colCosFx = ensureBuf("row5", W);
  const colWTone = ensureBuf("row6", W);

  for (let x = 0; x < W; x++) {
    const wob = fastNoise2D(x * 0.014, 1.7, ox, oy) * 0.34;
    const gx = (x + wob) * invPX + 2;
    const ix = gx | 0;
    const fx = gx - ix;
    const fxi = (fx * 255) | 0;
    const dFx = fx - 0.5;
    const cIdx = ix < 0 ? 0 : ix < maxCols ? ix : maxCols - 1;
    const dxW = (dFx < 0 ? -dFx : dFx) * (warpInvWidth[cIdx] ?? 2);
    const profW = dxW < 1 ? (CIRCLE_PROF_LUT[((dxW * 0.5 + 0.5) * 255) | 0] ?? 0) : 0;
    const sinFx = SIN_HALF_LUT[fxi] ?? 0;

    colIx[x] = ix;
    colProfW[x] = profW;
    colNxW[x] = dFx * 1.6 * profW;
    colArchFOver[x] = 0.52 + 0.48 * sinFx;
    colArchFUnder[x] = 0.22 * sinFx;
    colCosFx[x] = (COS_HALF_LUT[fxi] ?? 0) * 0.8;
    colWTone[x] = warpTone[cIdx] ?? 0;
  }

  const { rxL } = precomputeRowRig(W, rigLight, rigSpec, uOff, uSpan);
  let dith = splitmix32(seed ^ 0x4f3e2d1c) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const domeY = (0.45 - y * invH) * 0.065;
    const wobY = fastNoise2D(3.9, y * 0.025, ox + 29, oy + 53) * 0.34;
    const gy = (y + wobY) * invPY + 2;
    const iy = gy | 0;
    const fy = gy - iy;
    const fyi = (fy * 255) | 0;
    const dFy = fy - 0.5;
    const rIdx = iy < 0 ? 0 : iy < maxRows ? iy : maxRows - 1;
    const dyF = (dFy < 0 ? -dFy : dFy) * (weftInvWidth[rIdx] ?? 2);
    const profF = dyF < 1 ? (CIRCLE_PROF_LUT[((dyF * 0.5 + 0.5) * 255) | 0] ?? 0) : 0;
    const sinFy = SIN_HALF_LUT[fyi] ?? 0;
    const archWOver = 0.52 + 0.48 * sinFy;
    const archWUnder = 0.22 * sinFy;
    const cosFy = (COS_HALF_LUT[fyi] ?? 0) * 0.8;
    const nyF = dFy * 1.6 * profF;
    const fToneY = weftTone[rIdx] ?? 0;

    let fz = splitmix32(seed ^ 0x7f8a9b0c ^ Math.imul(y + 61, 668265263)) | 1;

    for (let x = 0; x < W; x++) {
      const warpOver = (((colIx[x] ?? 0) + iy) & 1) === 0;
      const profW = colProfW[x] ?? 0;
      const hW = profW * (warpOver ? archWOver : archWUnder);
      const hF = profF * (warpOver ? (colArchFUnder[x] ?? 0) : (colArchFOver[x] ?? 0));

      let height: number;
      let nx: number;
      let ny: number;
      let threadTone: number;
      let isWarpTop: number;
      if (hW >= hF) {
        height = hW;
        nx = colNxW[x] ?? 0;
        ny = warpOver ? cosFy * profW : 0;
        threadTone = colWTone[x] ?? 0;
        isWarpTop = 1;
      } else {
        height = hF;
        nx = !warpOver ? (colCosFx[x] ?? 0) * profF : 0;
        ny = nyF;
        threadTone = fToneY;
        isWarpTop = 0;
      }

      const maxProf = Math.max(profW, profF);
      const interstice = maxProf < 0.72 ? (0.72 - maxProf) * 1.2 : 0;

      fz ^= fz << 13;
      fz ^= fz >>> 17;
      fz ^= fz << 5;
      const fuzz = ((fz >>> 0) * 2.3283064365386963e-10 - 0.5) * 0.052;

      const studioL = rxL[x] ?? 0;
      const ndl = (-nx * 0.36 - ny * 0.68) * 0.19;
      const hIdx = height > 0.996 ? 255 : (height * 255) | 0;
      const ao = 0.24 + 0.76 * (SQRT_LUT[hIdx] ?? 0) - interstice * 0.29;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        (0.2 + 0.6 * studioL) * (0.5 + 0.58 * ao) +
        ndl * (0.65 + 0.35 * studioL) +
        threadTone +
        fuzz +
        domeY +
        dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = 0.48 + (isWarpTop ? 0.16 : -0.14) + threadTone * 3.5 - interstice * 0.34;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
    }
  }
}

// 5. RAW CASHMERE HERRINGBONE CANVAS (warm-sand-e2)
function renderCashmereHerringbone(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;

  const cell = (isMacro ? 6.2 : 4.4) * scale;
  const invCell = 1 / cell;
  const chevronCells = 8;
  const sYarn = splitmix32(seed ^ 0x89abcdef);

  const maxY = Math.ceil(H * invCell) + 4;
  const maxX = Math.ceil(W * invCell) + 4;
  const weftVar = new Float32Array(maxY);
  const warpVar = new Float32Array(maxX);
  for (let i = 0; i < maxY; i++) weftVar[i] = hash2Dsigned(i, 3, sYarn) * 0.072;
  for (let i = 0; i < maxX; i++) warpVar[i] = hash2Dsigned(i, 7, sYarn) * 0.072;

  const colDiagBase = ensureIntBuf("iRow1", W);
  const colDir = ensureIntBuf("iRow2", W);
  const colFxHalf = ensureBuf("row1", W);
  const colCrown = ensureBuf("row2", W);
  const colCos = ensureBuf("row3", W);
  const colSeam = ensureBuf("row4", W);
  const colVar = ensureBuf("row5", W);

  for (let x = 0; x < W; x++) {
    const gx = x * invCell;
    const ix = gx | 0;
    const fx = gx - ix;
    const fxi = (fx * 255) | 0;
    const band = (ix / chevronCells) | 0;
    const lx = ix - band * chevronCells;
    const dir = (band & 1) === 0 ? 1 : -1;

    colDiagBase[x] = dir > 0 ? lx : chevronCells - 1 - lx + 2;
    colDir[x] = dir;
    colFxHalf[x] = fx * 0.5;
    colCrown[x] = POW62_SIN_LUT[fxi] ?? 0;
    colCos[x] = (COS_HALF_LUT[fxi] ?? 0) * dir;
    const pos = lx + fx;
    const ed = pos < chevronCells * 0.5 ? pos : chevronCells - pos;
    colSeam[x] = ed < 0.3 ? -(1 - ed / 0.3) * 0.048 : 0;
    colVar[x] = warpVar[ix < maxX ? ix : maxX - 1] ?? 0;
  }

  const { rxL } = precomputeRowRig(W, rigLight, rigSpec, uOff, uSpan);
  let dith = splitmix32(seed ^ 0x10203040) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const domeY = (0.46 - y * invH) * 0.055;
    let fz = splitmix32(seed ^ 0xfedcba98 ^ Math.imul(y + 73, 668265263)) | 1;

    const gy = y * invCell;
    const iy = gy | 0;
    const fy = gy - iy;
    const fyi = (fy * 255) | 0;
    const crownY = POW62_SIN_LUT[fyi] ?? 0;
    const cosY = COS_HALF_LUT[fyi] ?? 0;
    const wv = weftVar[iy < maxY ? iy : maxY - 1] ?? 0;
    const fyHalf = fy * 0.5;
    const siW2 = (fyHalf * 255) | 0;
    const siW3 = ((0.5 + fyHalf) * 255) | 0;
    const archW2 = SQRT_SIN_LUT[siW2] ?? 0;
    const archW3 = SQRT_SIN_LUT[siW3] ?? 0;
    const cosW2 = COS_HALF_LUT[siW2] ?? 0;
    const cosW3 = COS_HALF_LUT[siW3] ?? 0;

    for (let x = 0; x < W; x++) {
      const phase = ((colDiagBase[x] ?? 0) + iy) & 3;
      const dir = colDir[x] ?? 1;
      const isWarp = phase < 2;

      let hYarn: number;
      let slopeX: number;
      let slopeY: number;
      let yTone: number;
      if (isWarp) {
        const si = ((phase * 0.5 + (colFxHalf[x] ?? 0)) * 255) | 0;
        const archS = SQRT_SIN_LUT[si] ?? 0;
        hYarn = (0.36 + 0.64 * archS) * (0.34 + 0.66 * crownY);
        slopeX = (COS_HALF_LUT[si] ?? 0) * crownY * dir;
        slopeY = cosY * archS;
        yTone = wv;
      } else {
        const archS = phase === 2 ? archW2 : archW3;
        const crownX = colCrown[x] ?? 0;
        hYarn = (0.34 + 0.66 * archS) * (0.32 + 0.68 * crownX);
        slopeX = (colCos[x] ?? 0) * archS;
        slopeY = (phase === 2 ? cosW2 : cosW3) * crownX;
        yTone = colVar[x] ?? 0;
      }

      fz ^= fz << 13;
      fz ^= fz >>> 17;
      fz ^= fz << 5;
      const fuzz = ((fz >>> 0) * 2.3283064365386963e-10 - 0.5) * 0.074;

      const studioL = rxL[x] ?? 0;
      const anisoChevron = dir * 0.032 * (0.55 + 0.45 * studioL);
      const twillRib = (isWarp ? 0.105 : -0.1) * (0.62 + 0.38 * studioL);
      const ndl = (slopeX * 0.4 + slopeY * 0.64) * 0.18;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        0.21 +
        0.54 * studioL +
        (hYarn - 0.54) * 0.34 +
        anisoChevron +
        twillRib +
        ndl +
        (colSeam[x] ?? 0) +
        yTone +
        fuzz +
        domeY +
        dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = 0.48 + dir * 0.08 + (isWarp ? 0.26 : -0.24) + yTone * 2.6;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
    }
  }
}

// 6. HONED CHAMPAGNE TRAVERTINE MATTE (warm-sand-e3)
function renderChampagneTravertine(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;

  const ox1 = (seed & 255) * 0.61;
  const oy1 = ((seed >>> 8) & 255) * 0.49;
  const ox2 = ((seed >>> 16) & 255) * 0.73;
  const oy2 = ((seed >>> 24) & 255) * 0.89;

  const cw = ((W + 3) >> 2) + 2;
  const ch = ((H + 1) >> 1) + 2;
  const veinF = ensureBuf("f1", cw * ch);
  const poreF = ensureBuf("f2", cw * ch);
  const scX = 4 / scale;
  const scY = 2 / scale;
  const RAD2T = TRIG_N / (Math.PI * 2);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * scY;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * scX;
      const drift = fastFbm2D(wx * 0.0038, wy * 0.014, ox1, oy1, 2);
      const yWarp = wy * 0.105 + drift * 4.0;
      const t1 = (yWarp * RAD2T) | 0;
      const band1 =
        (SIN_LUT[t1 & TRIG_MASK] ?? 0) * 0.44 +
        (SIN_LUT[(((yWarp * 2.4 + 1.1) * RAD2T) | 0) & TRIG_MASK] ?? 0) * 0.32 +
        (SIN_LUT[(((yWarp * 5.2 + 0.4) * RAD2T) | 0) & TRIG_MASK] ?? 0) * 0.18;
      const band2 = fastNoise2D(wx * 0.0085, yWarp * 0.36, ox2 + 17, oy2 + 31);
      veinF[row + cx] = band1 * 0.64 + band2 * 0.46;

      const p1 = fastNoise2D(wx * 0.042 + drift * 1.4, wy * 0.28 + drift * 2.2, ox1 + 73, oy2 + 19);
      const p2 = fastNoise2D(
        wx * 0.115 - drift * 0.8,
        wy * 0.58 + drift * 1.6,
        ox2 + 131,
        oy1 + 67,
      );
      const sBand = SIN_LUT[(((yWarp * 1.35 + 0.7) * RAD2T) | 0) & TRIG_MASK] ?? 0;
      const pBand = 0.42 + (sBand > 0 ? 0.58 * sBand : 0);
      const rawP = (p1 * 0.6 + p2 * 0.4) * pBand;
      poreF[row + cx] = rawP > 0.32 ? (rawP > 0.547 ? 1 : (rawP - 0.32) * 4.4) : 0;
    }
  }

  const { rxL, rxS } = precomputeRowRig(W, rigLight, rigSpec, uOff, uSpan);
  let dith = splitmix32(seed ^ 0xdeadbeef) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const domeY = (0.45 - y * invH) * 0.05;
    const cy0 = y >> 1;
    const fy = (y & 1) * 0.5;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    let gr = splitmix32(seed ^ 0x1234abcd ^ Math.imul(y + 37, 668265263)) | 1;

    for (let x = 0; x < W; x++) {
      const cx0 = x >> 2;
      const fx = (x & 3) * 0.25;
      const i00 = cR0 + cx0;
      const i01 = cR1 + cx0;

      const v00 = veinF[i00] ?? 0;
      const v01 = veinF[i01] ?? 0;
      const vein =
        (v00 + ((veinF[i00 + 1] ?? 0) - v00) * fx) * invFy +
        (v01 + ((veinF[i01 + 1] ?? 0) - v01) * fx) * fy;

      const p00 = poreF[i00] ?? 0;
      const p01 = poreF[i01] ?? 0;
      const pore =
        (p00 + ((poreF[i00 + 1] ?? 0) - p00) * fx) * invFy +
        (p01 + ((poreF[i01 + 1] ?? 0) - p01) * fx) * fy;

      gr ^= gr << 13;
      gr ^= gr >>> 17;
      gr ^= gr << 5;
      const rn = (gr >>> 0) * 2.3283064365386963e-10 - 0.5;
      const fineChalk = rn * 0.044;

      const studioL = rxL[x] ?? 0;
      const specL = rxS[x] ?? 0;

      const satinPolish = (1 - pore) * specL * 0.088;
      const poreShadow = -pore * (0.35 + rn * 0.08) + (p01 - p00) * 0.34;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        0.24 + 0.52 * studioL + vein * 0.145 + satinPolish + poreShadow + fineChalk + domeY + dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = 0.48 + vein * 0.42 - pore * 0.56;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
    }
  }
}

// 7. VELVET PLUM MICRO-SUEDE MATTE (anodized-rose-e3)
function renderVelvetMicroSuede(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;

  const ox1 = (seed & 255) * 0.71;
  const oy1 = ((seed >>> 8) & 255) * 0.53;
  const ox2 = ((seed >>> 16) & 255) * 0.43;
  const oy2 = ((seed >>> 24) & 255) * 0.87;

  const cw = Math.ceil(W / 4) + 2;
  const ch = Math.ceil(H / 4) + 2;
  const napF = ensureBuf("f1", cw * ch);
  const sc = 1 / scale;

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 4 * sc;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 4 * sc;
      const qx = fastFbm2D(wx * 0.0032, wy * 0.0065, ox1, oy1, 2);
      const qy = fastFbm2D(wx * 0.0036, wy * 0.0072, ox2 + 19, oy2 + 37, 2);
      napF[row + cx] = fastFbm2D(
        wx * 0.0056 + qx * 1.1,
        wy * 0.0115 + qy * 0.9,
        ox1 + 73,
        oy2 + 23,
        3,
      );
    }
  }

  const { rxL } = precomputeRowRig(W, rigLight, rigSpec, uOff, uSpan);
  const prevClump = ensureBuf("row1", W);
  const prevPile = ensureBuf("row2", W);
  prevClump.fill(0, 0, W);
  prevPile.fill(0, 0, W);
  const sMicro = splitmix32(seed ^ 0x9955dd77);
  let dith = splitmix32(seed ^ 0x31337001) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const v = y * invH;
    const velvetEdge = 0.08 * (1 - 4 * (v - 0.5) * (v - 0.5));
    const gy = y * 0.25;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = (cy0 + 1) * cw;
    let s = splitmix32(sMicro ^ Math.imul(y + 13, 2654435761)) | 1;
    let ema = 0;

    for (let x = 0; x < W; x++) {
      const gx = x * 0.25;
      const cx0 = gx | 0;
      const fx = gx - cx0;
      const i00 = cR0 + cx0;
      const i01 = cR1 + cx0;
      const n00 = napF[i00] ?? 0;
      const n01 = napF[i01] ?? 0;
      const nap =
        (n00 + ((napF[i00 + 1] ?? 0) - n00) * fx) * invFy +
        (n01 + ((napF[i01 + 1] ?? 0) - n01) * fx) * fy;

      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const raw1 = ((s << 16) >> 16) * 3.0517578125e-5;
      const raw2 = (s >> 16) * 3.0517578125e-5;
      ema = 0.56 * ema + 0.44 * raw1;
      const clump = ema * 0.65 + (prevClump[x] ?? 0) * 0.35;
      prevClump[x] = clump;
      const pile = clump * 0.54 + raw2 * 0.46;
      const dPile = y > 0 ? (pile - (prevPile[x] ?? 0)) * 0.16 : 0;
      prevPile[x] = pile;

      const studioL = rxL[x] ?? 0;
      const napBloom = nap * 0.185 * (0.48 + 0.64 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        0.11 +
        0.52 * studioL +
        napBloom +
        pile * 0.18 * (0.62 + 0.42 * studioL) +
        dPile +
        velvetEdge +
        dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = 0.46 + nap * 0.62 + pile * 0.32;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
    }
  }
}

// 8. SATIN BORDEAUX ANODIZED MICRO-GRAIN (anodized-rose-e2)
function renderSatinMicroGrainAlloy(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;
  const rStep = uSpan * invW * 393.0769;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);

  const prevMed = ensureBuf("row1", W);
  const prevH = ensureBuf("row2", W);
  prevMed.fill(0, 0, W);
  prevH.fill(0, 0, W);

  const lFine = Math.max(10, 52 * scale);
  const lMed = Math.max(24, 165 * scale);
  const aFine = Math.exp(-1 / lFine);
  const gFine = Math.sqrt(3 * (1 - aFine * aFine));
  const aMed = Math.exp(-1 / lMed);
  const gMed = Math.sqrt(3 * (1 - aMed * aMed));
  let dith = splitmix32(seed ^ 0x77771111) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const v = y * invH;
    const domeY = (0.45 - v) * 0.14;
    let rPos = (uOff + tiltShear * (v - 0.5) + 0.15) * 393.0769;

    let s = splitmix32(seed ^ Math.imul(y + 7, 2654435761)) | 1;
    let sp = splitmix32(seed ^ 0x33339999 ^ Math.imul(y + 19, 668265263)) | 1;
    let ef = 0;
    let em = 0;
    for (let k = 0; k < 12; k++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      ef = aFine * ef + gFine * (((s << 16) >> 16) * 3.0517578125e-5);
      em = aMed * em + gMed * ((s >> 16) * 3.0517578125e-5);
    }

    const hasGroove = (sp & 3) !== 0;
    const gStart = ((sp >>> 4) % Math.max(1, W - 40)) | 0;
    const gLen = ((55 + ((sp >>> 14) & 127)) * scale) | 0;
    const gEnd = gStart + gLen;
    const gAmp = sp & 4 ? 0.58 : -0.44;
    const invGLen = 255 / Math.max(1, gLen);

    for (let x = 0; x < W; x++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const raw = ((s << 16) >> 16) * 3.0517578125e-5;
      ef = aFine * ef + gFine * raw;
      em = aMed * em + gMed * ((s >> 16) * 3.0517578125e-5);
      const mc = y === 0 ? em : em * 0.78 + (prevMed[x] ?? 0) * 0.22;
      prevMed[x] = mc;
      let hC = ef * 0.58 + mc * 0.22 + raw * 0.26;
      if (hasGroove && x >= gStart && x < gEnd) {
        hC += gAmp * (SIN_HALF_LUT[((x - gStart) * invGLen) | 0] ?? 0);
      }

      const dHdy = y > 0 ? (hC - (prevH[x] ?? 0)) * 0.46 : 0;
      prevH[x] = hC;
      const ny = domeY + dHdy;

      let ri = rPos | 0;
      if (ri < 0) ri = 0;
      else if (ri > 511) ri = 511;
      const studioL = rigLight[ri] ?? 0;
      const specL = rigSpec[ri] ?? 0;

      const any = ny < 0 ? -ny : ny;
      const envY = (0.5 * ny) / (1 + any * 1.25);
      const gDrive = dHdy * specL;
      const glint = gDrive > 0.035 ? gDrive * gDrive * 0.74 : 0;

      sp ^= sp << 13;
      sp ^= sp >>> 17;
      sp ^= sp << 5;
      const rf = (sp >>> 0) * 2.3283064365386963e-10;
      let beadSpark = 0;
      if (rf > 0.8 && specL > 0.22) {
        const k = (rf - 0.8) * 5.0;
        beadSpark = k * k * 0.24 * specL;
      }

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        0.055 +
        0.68 * studioL +
        envY * 0.38 * (0.45 + 0.65 * studioL) +
        glint +
        beadSpark +
        hC * 0.048 * (0.5 + 0.55 * studioL) +
        dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = 0.42 + studioL * 0.42 + glint * 1.6 + beadSpark * 1.4;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
      rPos += rStep;
    }
  }
}

// 9. 3K 2x2 TWILL CLEAR-COAT CARBON FIBER (midnight-ink)
function renderCarbonTwill3K(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;
  const uStep = uSpan * invW;

  const cell = (isMacro ? 15.5 : 10.0) * scale;
  const invCell = 1 / cell;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);
  let dith = splitmix32(seed ^ 0x20260001) | 1;

  const vertClear = ensureBuf("row1", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    vertClear[y] = Math.exp(-(((v - 0.23) / 0.31) ** 2)) * 0.2;
  }

  const sTow = splitmix32(seed ^ 0x3c3c3c3c);
  const maxCols = Math.ceil(W * invCell) + 4;
  const maxRows = Math.ceil(H * invCell) + 4;
  const warpJitter = new Float32Array(maxRows);
  const weftJitter = new Float32Array(maxCols);
  for (let i = 0; i < maxRows; i++) warpJitter[i] = hash2Dsigned(i, 5, sTow) * 0.03;
  for (let i = 0; i < maxCols; i++) weftJitter[i] = hash2Dsigned(i, 9, sTow) * 0.028;

  const colIx = ensureIntBuf("iRow1", W);
  const colFxHalf = ensureBuf("row2", W);
  const colCrown = ensureBuf("row3", W);
  const colFil = ensureBuf("row4", W);
  const colWeftJit = ensureBuf("row5", W);
  for (let x = 0; x < W; x++) {
    const gx = x * invCell;
    const ix = gx | 0;
    const fx = gx - ix;
    const fxi = (fx * 255) | 0;
    colIx[x] = ix;
    colFxHalf[x] = fx * 0.5;
    colCrown[x] = TWILL_CROWN_T[fxi] ?? 0;
    colFil[x] = TWILL_FIL_W[fxi] ?? 0;
    colWeftJit[x] = weftJitter[ix < maxCols ? ix : maxCols - 1] ?? 0;
  }

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const v = y * invH;
    let u = uOff + tiltShear * (v - 0.5);
    const clearVert = vertClear[y] ?? 0;

    const gy = y * invCell;
    const iy = gy | 0;
    const fy = gy - iy;
    const fyi = (fy * 255) | 0;
    const wJit = warpJitter[iy < maxRows ? iy : maxRows - 1] ?? 0;
    const crownTW = TWILL_CROWN_T[fyi] ?? 0;
    const filW = TWILL_FIL_W[fyi] ?? 0;
    const siWeft2 = (fy * 0.5 * 255) | 0;
    const siWeft3 = ((0.5 + fy * 0.5) * 255) | 0;
    const archW2 = TWILL_ARCH_S[siWeft2] ?? 0;
    const archW3 = TWILL_ARCH_S[siWeft3] ?? 0;
    const anisoW2 = TWILL_ANISO_WEFT[siWeft2] ?? 0;
    const anisoW3 = TWILL_ANISO_WEFT[siWeft3] ?? 0;

    for (let x = 0; x < W; x++) {
      const phase = ((colIx[x] ?? 0) + iy) & 3;

      let ri = ((u + 0.15) * 393.0769) | 0;
      if (ri < 0) ri = 0;
      else if (ri > 511) ri = 511;
      const studioL = rigLight[ri] ?? 0;
      const specL = rigSpec[ri] ?? 0;

      let towLum: number;
      let towSpec: number;
      let resinDepth: number;
      let filamentTint: number;

      if (phase < 2) {
        const si = ((phase * 0.5 + (colFxHalf[x] ?? 0)) * 255) | 0;
        const aniso = TWILL_ANISO_WARP[si] ?? 0;
        const mask = crownTW * (TWILL_ARCH_S[si] ?? 0);

        towLum =
          mask * (0.16 + 0.44 * aniso) * (0.48 + 0.78 * studioL) + mask * (filW * 0.052 + wJit);
        towSpec = mask * aniso * aniso * (0.34 + 0.15 * filW) * (0.46 + 0.88 * specL);
        resinDepth = 1 - mask;
        filamentTint = 0.58 + aniso * 0.34;
      } else {
        const isP2 = phase === 2;
        const aniso = isP2 ? anisoW2 : anisoW3;
        const fil = colFil[x] ?? 0;
        const mask = (colCrown[x] ?? 0) * (isP2 ? archW2 : archW3);

        towLum =
          mask * (0.11 + 0.31 * aniso) * (0.44 + 0.74 * studioL) +
          mask * (fil * 0.044 + (colWeftJit[x] ?? 0));
        towSpec = mask * aniso * aniso * (0.26 + 0.12 * fil) * (0.42 + 0.82 * specL);
        resinDepth = 1 - mask;
        filamentTint = 0.36 + aniso * 0.38;
      }

      const clearCoat = specL * specL * 0.24 + clearVert * (0.4 + 0.6 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L = 0.02 + towLum + towSpec + clearCoat - resinDepth * 0.085 + dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = filamentTint * (1 - resinDepth * 0.48) + clearCoat * 0.88;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
      u += uStep;
    }
  }
}

// 10. UNIDIRECTIONAL AEROSPACE PREPREG CARBON (midnight-ink-e2)
function renderUDPrepregCarbon(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;

  const s1 = splitmix32(seed ^ 0x10203041);
  const s2 = splitmix32(seed ^ 0x50607082);
  const s3 = splitmix32(seed ^ 0x90a0b0c3);
  const ox = (seed & 255) * 0.57;
  const oy = ((seed >>> 8) & 255) * 0.71;

  const towW = (isMacro ? 14.5 : 10.0) * scale;
  const invTowW = 1 / towW;
  const maxTows = Math.ceil((H + 24) * invTowW) + 4;
  const towTone = new Float32Array(maxTows);
  const towPhase = new Int32Array(maxTows);
  const towSeamDepth = new Float32Array(maxTows);
  for (let i = 0; i < maxTows; i++) {
    towTone[i] = hash2Dsigned(i, 19, s1) * 0.2;
    towPhase[i] = (hash2D(i, 41, s2) * 255) | 0;
    towSeamDepth[i] = 0.038 + hash2D(i, 73, s3) * 0.08;
  }

  const cw = Math.ceil(W / 8) + 2;
  const ch = Math.ceil(H / 8) + 2;
  const driftF = ensureBuf("f1", cw * ch);
  const alongF = ensureBuf("f2", cw * ch);
  const sc = 1 / scale;
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * sc;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * sc;
      driftF[row + cx] = fastNoise2D(wx * 0.0028, wy * 0.016, ox, oy) * 2.5 * scale;
      alongF[row + cx] = fastNoise2D(wx * 0.009, wy * 0.068, ox + 51, oy + 79) * 0.19;
    }
  }

  const vertClear = ensureBuf("row1", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    vertClear[y] = Math.exp(-(((v - 0.25) / 0.36) ** 2)) * 0.16;
  }

  const stitchPitch = (isMacro ? 82 : 64) * scale;
  const invStitch = 1 / stitchPitch;
  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);
  const rStep = uSpan * invW * 393.0769;
  const rDrift = ensureBuf("row2", cw);
  const rAlong = ensureBuf("row3", cw);
  let dith = splitmix32(seed ^ 0x20260003) | 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const v = y * invH;
    let rPos = (uOff + tiltShear * (v - 0.5) + 0.15) * 393.0769;
    const clearVert = vertClear[y] ?? 0;
    const cy0 = y >> 3;
    const fy8 = (y & 7) * 0.125;
    const invFy8 = 1 - fy8;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    for (let cx = 0; cx < cw; cx++) {
      rDrift[cx] = (driftF[cR0 + cx] ?? 0) * invFy8 + (driftF[cR1 + cx] ?? 0) * fy8;
      rAlong[cx] = alongF[cR0 + cx] ?? 0;
    }
    const yBase = y + 10;
    let stPos = y * 0.1 * invStitch;

    for (let x = 0; x < W; x++) {
      const cx0 = x >> 3;
      const fx8 = (x & 7) * 0.125;
      const d0 = rDrift[cx0] ?? 0;
      const drift = d0 + ((rDrift[cx0 + 1] ?? 0) - d0) * fx8;
      const along = rAlong[cx0] ?? 0;

      const yTow = (yBase + drift) * invTowW;
      const tid = yTow | 0;
      const ty = yTow - tid;
      const tIdx = tid < 0 ? 0 : tid < maxTows ? tid : maxTows - 1;

      const edgeT = ty < 0.5 ? ty : 1 - ty;
      const seam = edgeT < 0.055 ? (1 - edgeT * 18.18) * (towSeamDepth[tIdx] ?? 0) : 0;

      const fil = UD_FIL_LUT[(((ty * 255) | 0) + (towPhase[tIdx] ?? 0)) & 255] ?? 0;
      const tBias = towTone[tIdx] ?? 0;

      const stFrac = stPos - (stPos | 0);
      const stitch = stFrac < 0.018 ? (1 - stFrac * 55.55) * 0.055 : 0;

      let ri = (rPos + tBias * 35.37) | 0;
      if (ri < 0) ri = 0;
      else if (ri > 511) ri = 511;
      const studioL = rigLight[ri] ?? 0;
      const specL = rigSpec[ri] ?? 0;

      const towLum = 0.13 + 0.44 * studioL + tBias * 0.34 * (0.42 + 0.64 * studioL);
      const filSpec = (0.5 + 0.5 * fil) * 0.28 * specL * specL;
      const filBody = fil * 0.082 * (0.48 + 0.65 * studioL);
      const clearCoat = specL * specL * 0.19 + clearVert * (0.4 + 0.6 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L =
        0.022 +
        towLum +
        filSpec +
        filBody +
        along * studioL +
        clearCoat -
        seam -
        stitch * (0.4 + 0.6 * studioL) +
        dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint = 0.36 + studioL * 0.35 + tBias * 0.85 + clearCoat * 0.8 - seam * 2.2;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
      rPos += rStep;
      stPos += invStitch;
    }
  }
}

// 11. HEXAGONAL MICRO-LATTICE STEALTH CARBON (midnight-ink-e3)
function renderHexStealthCarbon(
  out32: Uint32Array,
  W: number,
  H: number,
  config: CraftCarbonFinishConfig,
  lut2d: Uint32Array,
  seed: number,
  isMacro: boolean,
  scale: number,
): void {
  const { light: rigLight, spec: rigSpec, rig } = getRigLuts(config.id, config.rig);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = isMacro ? Math.max(0.02, rig.x0 - 0.18) : 0;
  const uSpan = isMacro ? 0.36 : 1.0;
  const uStep = uSpan * invW;

  const hexR = (isMacro ? 15.0 : 9.6) * scale;
  const invR = 1 / hexR;
  const SQRT3 = 1.7320508075688772;
  const INV_SQRT3 = 1 / SQRT3;
  const HALF_SQRT3 = 0.8660254037844386;
  const INV_1_5 = 1 / 1.5;

  const tiltShear = (H * Math.tan((rig.tiltDeg * Math.PI) / 180) * uSpan) / Math.max(1, W);
  let dith = splitmix32(seed ^ 0x20260004) | 1;

  const vertClear = ensureBuf("row1", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    vertClear[y] = Math.exp(-(((v - 0.26) / 0.4) ** 2)) * 0.12;
  }

  const colDxA = ensureBuf("row2", W);
  const colDxB = ensureBuf("row3", W);
  const colDxA2 = ensureBuf("row4", W);
  const colDxB2 = ensureBuf("row5", W);
  for (let x = 0; x < W; x++) {
    const px = x * invR;
    const ax = px * INV_SQRT3;
    const dxA = px - Math.round(ax) * SQRT3;
    const dxB = px - (Math.round(ax - 0.5) + 0.5) * SQRT3;
    colDxA[x] = dxA;
    colDxB[x] = dxB;
    colDxA2[x] = dxA * dxA;
    colDxB2[x] = dxB * dxB;
  }

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const v = y * invH;
    let u = uOff + tiltShear * (v - 0.5);
    const clearVert = vertClear[y] ?? 0;
    const py = y * invR;
    const ay = py * INV_1_5;
    const gay = Math.round(ay * 0.5) * 2;
    const gby = Math.round((ay - 1) * 0.5) * 2 + 1;
    const dyA = py - gay * 1.5;
    const dyB = py - gby * 1.5;
    const dyA2 = dyA * dyA;
    const dyB2 = dyB * dyB;

    for (let x = 0; x < W; x++) {
      const useA = (colDxA2[x] ?? 0) + dyA2 < (colDxB2[x] ?? 0) + dyB2;
      const lx = useA ? (colDxA[x] ?? 0) : (colDxB[x] ?? 0);
      const ly = useA ? dyA : dyB;
      const axAbs = lx < 0 ? -lx : lx;
      const ayAbs = ly < 0 ? -ly : ly;

      const dEdge1 = axAbs;
      const dEdge2 = 0.5 * axAbs + HALF_SQRT3 * ayAbs;
      const hexDist = Math.max(dEdge1, dEdge2);
      const fromWall = HALF_SQRT3 - hexDist;

      let bevelNdl: number;
      let strutAngleId: number;
      if (dEdge1 >= dEdge2) {
        bevelNdl = lx > 0 ? -0.45 : 0.9;
        strutAngleId = 0;
      } else {
        const sx = lx >= 0 ? 1 : -1;
        const sy = ly >= 0 ? 1 : -1;
        bevelNdl = -sx * 0.36 - sy * 0.82;
        strutAngleId = sx * sy > 0 ? 1 : 2;
      }

      let strutMask: number;
      let coreMicro: number;
      if (fromWall < 0.25) {
        const t = fromWall * 4.0;
        strutMask = 1 - t * t * (3 - 2 * t);
        const coord =
          strutAngleId === 0
            ? ly
            : strutAngleId === 1
              ? lx * 0.5 + ly * HALF_SQRT3
              : lx * 0.5 - ly * HALF_SQRT3;
        coreMicro = (SIN_LUT[((coord * 2600) | 0) & TRIG_MASK] ?? 0) * 0.062;
      } else {
        strutMask = 0;
        const w1 = SIN_LUT[((lx * 1800 + ly * 1800) | 0) & TRIG_MASK] ?? 0;
        const w2 = SIN_LUT[((lx * 1800 - ly * 1800) | 0) & TRIG_MASK] ?? 0;
        coreMicro = (w1 * 0.52 + w2 * 0.38) * 0.048 + (0.6 - hexDist * 0.45) * 0.058;
      }

      let ri = ((u + 0.15) * 393.0769) | 0;
      if (ri < 0) ri = 0;
      else if (ri > 511) ri = 511;
      const studioL = rigLight[ri] ?? 0;
      const specL = rigSpec[ri] ?? 0;

      const bevelBand =
        fromWall > 0.045 && fromWall < 0.265
          ? (SIN_HALF_LUT[((fromWall - 0.045) * 4.545 * 255) | 0] ?? 0)
          : 0;
      const facetLight = bevelBand * bevelNdl * 0.38 * (0.46 + 0.85 * specL);
      const strutAniso = strutAngleId === 0 ? 0.38 : strutAngleId === 1 ? 0.26 : 0.16;
      const ridgeGleam = strutMask * strutAniso * (0.48 + 0.78 * studioL);
      const pocketLum = (1 - strutMask) * (0.1 + 0.32 * studioL);
      const clearCoat = specL * specL * 0.15 + clearVert * (0.35 + 0.65 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      let L = 0.02 + pocketLum + ridgeGleam + facetLight + coreMicro + clearCoat + dv;
      if (L > 0.87) {
        const e = L - 0.87;
        L = 0.87 + 0.13 * (e / (e + 0.14));
      } else if (L < 0.032) {
        const e = 0.032 - L;
        L = 0.032 - 0.032 * (e / (e + 0.052));
      }
      let tint =
        0.32 + strutMask * 0.38 + (facetLight > 0 ? facetLight * 1.95 : 0) + clearCoat * 0.72;
      if (tint < 0) tint = 0;
      else if (tint > 1) tint = 1;
      out32[row + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;
      u += uStep;
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 12 JURY-SELECTED CRAFT & CARBON PRODUCTION CONFIGURATIONS
// ═══════════════════════════════════════════════════════════════════════════

const FINISH_CONFIGS: readonly CraftCarbonFinishConfig[] = [
  // ── THEME 1: forest-pine (Dark, text #ffffff, AAA >= 7.0:1) ───────────────
  {
    id: "forest-pine",
    seedKey: "forest-pine__c1",
    process: "bead-anodized",
    bevelStyle: "anodized",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [11, 25, 19],
      mid: [29, 55, 44],
      high: [52, 87, 71],
      glint: [68, 106, 88],
      tintLow: { shadow: [9, 21, 16], mid: [23, 47, 38], high: [44, 78, 64], glint: [58, 96, 80] },
      tintHigh: {
        shadow: [15, 31, 22],
        mid: [35, 64, 49],
        high: [58, 94, 76],
        glint: [76, 112, 92],
      },
    },
    bevel: { high: [172, 224, 198], low: [38, 70, 56] },
    rig: {
      x0: 0.36,
      wL0: 0.078,
      wR0: 0.115,
      a0: 1.05,
      coreW: 0.04,
      coreA: 0.3,
      x1: 0.78,
      wL1: 0.066,
      wR1: 0.095,
      a1: 0.74,
      ambient: 0.145,
      tiltDeg: 2.0,
    },
    beadParams: {
      fineW: 0.56,
      macroFloor: 0.075,
      macroSpan: 0.67,
      microAmp: 0.4,
      sparkleGain: 0.72,
      sparkThresh: 0.825,
    },
  },
  {
    id: "forest-pine-e2",
    seedKey: "forest-pine__c3",
    process: "twill-felt",
    bevelStyle: "textile",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [13, 27, 21],
      mid: [30, 56, 44],
      high: [51, 85, 69],
      glint: [66, 101, 83],
      tintLow: { shadow: [10, 23, 19], mid: [25, 48, 39], high: [44, 76, 63], glint: [56, 90, 76] },
      tintHigh: {
        shadow: [18, 33, 23],
        mid: [38, 65, 48],
        high: [60, 93, 71],
        glint: [74, 108, 85],
      },
    },
    bevel: { high: [122, 168, 144], low: [34, 58, 46] },
    rig: {
      x0: 0.45,
      wL0: 0.18,
      wR0: 0.22,
      a0: 0.85,
      x1: 0.84,
      wL1: 0.14,
      wR1: 0.18,
      a1: 0.5,
      ambient: 0.28,
      tiltDeg: 0,
    },
  },
  {
    id: "forest-pine-e3",
    seedKey: "forest-pine__c4",
    process: "glazed-ceramic",
    bevelStyle: "ceramic",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [7, 20, 15],
      mid: [22, 50, 38],
      high: [44, 83, 68],
      glint: [68, 106, 92],
      tintLow: { shadow: [5, 15, 12], mid: [16, 40, 30], high: [34, 70, 57], glint: [54, 92, 76] },
      tintHigh: {
        shadow: [16, 36, 30],
        mid: [38, 70, 58],
        high: [60, 95, 84],
        glint: [78, 110, 100],
      },
    },
    bevel: { high: [182, 238, 216], low: [28, 60, 48] },
    rig: {
      x0: 0.34,
      wL0: 0.082,
      wR0: 0.125,
      a0: 1.02,
      coreW: 0.04,
      coreA: 0.24,
      x1: 0.76,
      wL1: 0.072,
      wR1: 0.108,
      a1: 0.72,
      ambient: 0.145,
      tiltDeg: 5.0,
    },
    ceramicParams: {
      macroFloor: 0.055,
      macroSpan: 0.48,
      specGain: 0.33,
      poolAmp: 0.17,
      ribFreq: 0.075,
      ribAmp: 0.13,
      craquelure: 0.96,
      crCell: 29,
      speckRate: 0.014,
    },
  },

  // ── THEME 2: warm-sand (Light, text #0d1117, AAA >= 7.0:1) ────────────────
  {
    id: "warm-sand",
    seedKey: "warm-sand__c1",
    process: "belgian-linen",
    bevelStyle: "textile",
    isDark: false,
    textHex: "#0d1117",
    palette: {
      shadow: [178, 165, 143],
      mid: [220, 210, 192],
      high: [243, 237, 224],
      glint: [252, 249, 242],
      tintLow: {
        shadow: [172, 156, 134],
        mid: [212, 200, 180],
        high: [236, 228, 214],
        glint: [248, 243, 234],
      },
      tintHigh: {
        shadow: [188, 175, 151],
        mid: [229, 219, 199],
        high: [248, 242, 229],
        glint: [255, 252, 244],
      },
    },
    bevel: {
      rim: [170, 158, 138],
      high: [255, 253, 248],
      low: [224, 215, 198],
      crease: [176, 164, 144],
    },
    rig: {
      x0: 0.4,
      wL0: 0.18,
      wR0: 0.22,
      a0: 0.86,
      x1: 0.82,
      wL1: 0.14,
      wR1: 0.18,
      a1: 0.56,
      ambient: 0.28,
      tiltDeg: 0,
    },
  },
  {
    id: "warm-sand-e2",
    seedKey: "warm-sand__c3",
    process: "cashmere-herringbone",
    bevelStyle: "textile",
    isDark: false,
    textHex: "#0d1117",
    palette: {
      shadow: [178, 166, 146],
      mid: [220, 211, 195],
      high: [244, 238, 227],
      glint: [253, 250, 244],
      tintLow: {
        shadow: [172, 158, 138],
        mid: [213, 202, 185],
        high: [237, 230, 217],
        glint: [249, 245, 236],
      },
      tintHigh: {
        shadow: [192, 181, 162],
        mid: [231, 223, 208],
        high: [248, 243, 234],
        glint: [255, 253, 248],
      },
    },
    bevel: {
      rim: [174, 164, 146],
      high: [255, 253, 249],
      low: [226, 218, 204],
      crease: [180, 170, 152],
    },
    rig: {
      x0: 0.44,
      wL0: 0.18,
      wR0: 0.22,
      a0: 0.84,
      x1: 0.84,
      wL1: 0.15,
      wR1: 0.18,
      a1: 0.54,
      ambient: 0.28,
      tiltDeg: 0,
    },
  },
  {
    id: "warm-sand-e3",
    seedKey: "warm-sand__c4",
    process: "champagne-travertine",
    bevelStyle: "stone",
    isDark: false,
    textHex: "#0d1117",
    palette: {
      shadow: [176, 162, 142],
      mid: [221, 211, 193],
      high: [243, 237, 225],
      glint: [253, 250, 244],
      tintLow: {
        shadow: [174, 154, 129],
        mid: [212, 196, 174],
        high: [236, 224, 206],
        glint: [247, 240, 228],
      },
      tintHigh: {
        shadow: [195, 187, 173],
        mid: [234, 228, 217],
        high: [249, 246, 239],
        glint: [255, 254, 250],
      },
    },
    bevel: {
      rim: [160, 148, 132],
      high: [255, 254, 250],
      low: [216, 207, 193],
      crease: [162, 150, 134],
    },
    rig: {
      x0: 0.38,
      wL0: 0.15,
      wR0: 0.19,
      a0: 0.92,
      x1: 0.8,
      wL1: 0.12,
      wR1: 0.15,
      a1: 0.64,
      ambient: 0.26,
      tiltDeg: 0,
    },
  },

  // ── THEME 3: anodized-rose (Dark, text #ffffff, AAA >= 7.0:1) ─────────────
  {
    id: "anodized-rose",
    seedKey: "anodized-rose__c1",
    process: "bead-anodized",
    bevelStyle: "cnc",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [28, 14, 20],
      mid: [62, 37, 48],
      high: [104, 62, 81],
      glint: [126, 76, 97],
      tintLow: {
        shadow: [22, 12, 19],
        mid: [52, 31, 44],
        high: [88, 54, 73],
        glint: [112, 68, 91],
      },
      tintHigh: {
        shadow: [35, 18, 23],
        mid: [73, 44, 54],
        high: [114, 68, 84],
        glint: [136, 84, 100],
      },
    },
    bevel: { high: [248, 206, 224], low: [76, 44, 58] },
    rig: {
      x0: 0.38,
      wL0: 0.078,
      wR0: 0.112,
      a0: 1.05,
      coreW: 0.038,
      coreA: 0.3,
      x1: 0.77,
      wL1: 0.066,
      wR1: 0.092,
      a1: 0.76,
      ambient: 0.145,
      tiltDeg: 2.0,
    },
    beadParams: {
      fineW: 0.56,
      macroFloor: 0.075,
      macroSpan: 0.67,
      microAmp: 0.38,
      sparkleGain: 0.72,
      sparkThresh: 0.825,
    },
  },
  {
    id: "anodized-rose-e2",
    seedKey: "anodized-rose__c4",
    process: "satin-micro-alloy",
    bevelStyle: "cnc",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [24, 11, 17],
      mid: [60, 32, 44],
      high: [106, 59, 78],
      glint: [128, 75, 95],
      tintLow: {
        shadow: [19, 9, 15],
        mid: [49, 24, 35],
        high: [90, 48, 66],
        glint: [112, 62, 82],
      },
      tintHigh: {
        shadow: [34, 16, 21],
        mid: [73, 41, 51],
        high: [118, 68, 85],
        glint: [136, 83, 99],
      },
    },
    bevel: { high: [250, 208, 224], low: [72, 38, 52] },
    rig: {
      x0: 0.44,
      wL0: 0.072,
      wR0: 0.108,
      a0: 1.06,
      coreW: 0.038,
      coreA: 0.32,
      x1: 0.82,
      wL1: 0.064,
      wR1: 0.092,
      a1: 0.8,
      ambient: 0.145,
      tiltDeg: -2.2,
    },
  },
  {
    id: "anodized-rose-e3",
    seedKey: "anodized-rose__c2",
    process: "velvet-suede",
    bevelStyle: "textile",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [28, 15, 21],
      mid: [63, 38, 49],
      high: [102, 63, 81],
      glint: [122, 76, 95],
      tintLow: {
        shadow: [23, 11, 17],
        mid: [50, 27, 38],
        high: [84, 49, 65],
        glint: [102, 62, 80],
      },
      tintHigh: {
        shadow: [38, 22, 28],
        mid: [78, 49, 60],
        high: [114, 73, 89],
        glint: [132, 87, 103],
      },
    },
    bevel: { high: [196, 150, 170], low: [64, 38, 50] },
    rig: {
      x0: 0.44,
      wL0: 0.16,
      wR0: 0.2,
      a0: 0.86,
      x1: 0.83,
      wL1: 0.13,
      wR1: 0.17,
      a1: 0.56,
      ambient: 0.23,
      tiltDeg: 0,
    },
  },

  // ── THEME 4: midnight-ink (Dark, text #ffffff, AAA >= 7.0:1) ──────────────
  {
    id: "midnight-ink",
    seedKey: "midnight-ink__c1",
    process: "carbon-twill-3k",
    bevelStyle: "clearcoat",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [6, 7, 12],
      mid: [22, 25, 35],
      high: [62, 70, 88],
      glint: [84, 93, 112],
      tintLow: {
        shadow: [4, 5, 10],
        mid: [16, 19, 28],
        high: [48, 56, 74],
        glint: [70, 79, 100],
      },
      tintHigh: {
        shadow: [10, 11, 16],
        mid: [30, 34, 45],
        high: [72, 80, 96],
        glint: [90, 98, 114],
      },
    },
    bevel: { high: [206, 220, 248], low: [32, 38, 52] },
    rig: {
      x0: 0.36,
      wL0: 0.088,
      wR0: 0.138,
      a0: 1.06,
      coreW: 0.042,
      coreA: 0.3,
      x1: 0.78,
      wL1: 0.08,
      wR1: 0.12,
      a1: 0.8,
      ambient: 0.2,
      tiltDeg: 12.5,
    },
  },
  {
    id: "midnight-ink-e2",
    seedKey: "midnight-ink__c3",
    process: "ud-prepreg-carbon",
    bevelStyle: "clearcoat",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [7, 8, 13],
      mid: [21, 24, 36],
      high: [58, 66, 88],
      glint: [80, 89, 112],
      tintLow: {
        shadow: [5, 6, 11],
        mid: [15, 18, 30],
        high: [45, 53, 76],
        glint: [64, 74, 100],
      },
      tintHigh: {
        shadow: [10, 12, 18],
        mid: [28, 33, 47],
        high: [69, 78, 96],
        glint: [87, 95, 114],
      },
    },
    bevel: { high: [198, 214, 244], low: [28, 34, 48] },
    rig: {
      x0: 0.34,
      wL0: 0.082,
      wR0: 0.125,
      a0: 1.04,
      coreW: 0.04,
      coreA: 0.26,
      x1: 0.75,
      wL1: 0.072,
      wR1: 0.108,
      a1: 0.78,
      ambient: 0.16,
      tiltDeg: -4.0,
    },
  },
  {
    id: "midnight-ink-e3",
    seedKey: "midnight-ink__c4",
    process: "hex-stealth-carbon",
    bevelStyle: "cnc",
    isDark: true,
    textHex: "#ffffff",
    palette: {
      shadow: [6, 7, 12],
      mid: [21, 24, 35],
      high: [60, 68, 86],
      glint: [82, 91, 110],
      tintLow: {
        shadow: [4, 5, 10],
        mid: [15, 18, 28],
        high: [46, 54, 74],
        glint: [66, 76, 98],
      },
      tintHigh: {
        shadow: [10, 11, 16],
        mid: [29, 33, 45],
        high: [72, 80, 96],
        glint: [90, 98, 114],
      },
    },
    bevel: { high: [202, 218, 248], low: [30, 36, 50] },
    rig: {
      x0: 0.4,
      wL0: 0.105,
      wR0: 0.145,
      a0: 1.04,
      x1: 0.8,
      wL1: 0.085,
      wR1: 0.12,
      a1: 0.76,
      ambient: 0.2,
      tiltDeg: 5.5,
    },
  },
];

const FINISH_CONFIG_MAP = new Map<CraftCarbonPbrFinishId, CraftCarbonFinishConfig>(
  FINISH_CONFIGS.map((c) => [c.id, c]),
);

// ── Public Production Renderer Entrypoint ───────────────────────────────────

export function renderCraftCarbonPbrIntoImageData(
  imageData: ImageData,
  finishId: CraftCarbonPbrFinishId,
  opts: PbrModuleRenderOpts,
): void {
  const config = FINISH_CONFIG_MAP.get(finishId);
  if (!config) return;

  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;

  const rawDpr =
    Number.isFinite(opts.dpr) && opts.dpr > 0
      ? opts.dpr
      : opts.widthCss > 0
        ? W / opts.widthCss
        : 2;
  const clampedDpr = Math.max(1, Math.min(3, rawDpr));
  const rawAlpha = Number.isFinite(opts.alphaByte) ? Math.round(opts.alphaByte) : 255;
  const alphaByte = Math.max(0, Math.min(255, rawAlpha));
  const isMacro = opts.isSwatch;
  const scale = isMacro ? clampedDpr * 0.55 : clampedDpr * 0.5;

  const seed = hashString(config.seedKey) ^ LAB_DIR_SEED;
  const lut2d = getMaterialLut2D(config, alphaByte);
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);

  switch (config.process) {
    case "bead-anodized":
      renderBeadBlastedAnodized(out32, W, H, config, lut2d, seed, isMacro);
      break;
    case "twill-felt":
      renderTwillFelt(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
    case "glazed-ceramic":
      renderGlazedCeramic(out32, W, H, config, lut2d, seed, isMacro, scale, alphaByte);
      break;
    case "belgian-linen":
      renderBelgianLinen(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
    case "cashmere-herringbone":
      renderCashmereHerringbone(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
    case "champagne-travertine":
      renderChampagneTravertine(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
    case "velvet-suede":
      renderVelvetMicroSuede(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
    case "satin-micro-alloy":
      renderSatinMicroGrainAlloy(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
    case "carbon-twill-3k":
      renderCarbonTwill3K(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
    case "ud-prepreg-carbon":
      renderUDPrepregCarbon(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
    case "hex-stealth-carbon":
      renderHexStealthCarbon(out32, W, H, config, lut2d, seed, isMacro, scale);
      break;
  }

  if (opts.showChamfer && !isMacro) {
    const { light: rigLight } = getRigLuts(config.id, config.rig);
    applyTopOpticalBevel(out32, W, H, config, alphaByte, (u) => sampleRig(rigLight, u));
  }
}
