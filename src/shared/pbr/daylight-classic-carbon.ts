/**
 * Lab 3 — Daylight, Classic Craft & Standalone Aerospace Carbon PBR Perfection Candidates
 * Round 3: Full <= 16 ms performance convergence across ALL 12 finishes + micro-optical
 * breakthroughs (zero-clip Aerospace Carbon 12K UD filaments, non-plaid organic Belgian flax
 * slubs, zero-lipU8 2x-faster Song Celadon, Uint8 fiber Arches Vellum, 8x4 flat-terrace
 * Alta Polar Slate, honed satin Rose-Garnet Quartz, Oribe Emerald Craquelure Stoneware).
 *
 * Strictly CSP & Trusted Types safe: pure HTML5 Canvas 2D ImageData typed-array pixel synthesis.
 * Zero external assets, zero URI image strings, zero WebGL, zero runtime code execution.
 * Deterministic seeded PRNG, O(W*H) typed-array passes with reusable zero-GC scratch buffers,
 * <= 16 ms per 1180x40px @2x (2360x80px) bar, and mathematical WCAG 2.1 AAA contrast.
 */

import type { PbrModuleRenderOpts } from "../types";

export type Lab3FinishId =
  | "dark-oled"
  | "kyoto-obsidian"
  | "wajima-lacquer"
  | "botanical-porcelain"
  | "warm-oled"
  | "classic-light"
  | "classic-dark"
  | "nord-frost"
  | "forest-pine"
  | "warm-sand"
  | "anodized-rose"
  | "midnight-ink"
  | "aerospace-carbon"
  | "carbon-cubed";

export interface Lab3ThemeSpec {
  readonly id: Lab3FinishId;
  readonly name: string;
  readonly editionTitle: string;
  readonly subtitle: string;
  readonly section: "protected" | "daylight" | "minimal" | "craft-carbon";
  readonly badge: string;
  readonly targetModule: "dark-daylight.ts" | "weather-minimal.ts" | "craft-carbon.ts";
  readonly isDark: boolean;
  readonly textHex: "#ffffff" | "#0d1117";
  readonly swatchHex: string;
  readonly targetMinCR: number;
  readonly targetMaxMs: number;
}

export const LAB3_THEME_SPECS: readonly Lab3ThemeSpec[] = [
  {
    id: "dark-oled",
    name: "Dark OLED",
    editionTitle: "Pure OLED Obsidian",
    subtitle: "100% #000000 zero-emission pitch-black optical obsidian with refined glass bevel",
    section: "protected",
    badge: "PROTECTED · 100% #000",
    targetModule: "dark-daylight.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#000000",
    targetMinCR: 21.0,
    targetMaxMs: 3.0,
  },
  {
    id: "kyoto-obsidian",
    name: "Kyoto Ink & Gold",
    editionTitle: "Obsidian Nero Portoro & 24K Gold Marble",
    subtitle: "Deep obsidian marble veined with high-resolution 24K kintsugi gold mineral rivers",
    section: "protected",
    badge: "HIGH-RES · 24K GOLD MARBLE",
    targetModule: "dark-daylight.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#0B0C11",
    targetMinCR: 12.0,
    targetMaxMs: 12.0,
  },
  {
    id: "wajima-lacquer",
    name: "Wajima Lacquer",
    editionTitle: "Wajima Roiro-Urushi Lacquer & Sumi Silk",
    subtitle: "Mirror-polished 20-coat Japanese black urushi lacquer & sumi-ink cloud wash",
    section: "protected",
    badge: "STANDALONE · WAJIMA URUSHI",
    targetModule: "dark-daylight.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#0B0D12",
    targetMinCR: 15.0,
    targetMaxMs: 3.0,
  },
  {
    id: "botanical-porcelain",
    name: "Sage Porcelain",
    editionTitle: "Song Celadon Craquelure",
    subtitle: "Translucent Song celadon vitreous glaze with subsurface ice-crackle refraction",
    section: "daylight",
    badge: "FINAL POLISH · 10/10",
    targetModule: "dark-daylight.ts",
    isDark: false,
    textHex: "#0d1117",
    swatchHex: "#E3ECE6",
    targetMinCR: 9.5,
    targetMaxMs: 16.0,
  },
  {
    id: "warm-oled",
    name: "Warm OLED",
    editionTitle: "300gsm Museum Cotton-Rag Vellum",
    subtitle: "Cold-pressed Arches 300gsm laid cotton-rag vellum under warm raking candlelight",
    section: "daylight",
    badge: "ELEVATED · ARCHES RAG",
    targetModule: "dark-daylight.ts",
    isDark: false,
    textHex: "#0d1117",
    swatchHex: "#F4EAD7",
    targetMinCR: 12.0,
    targetMaxMs: 16.0,
  },
  {
    id: "classic-light",
    name: "Classic Light",
    editionTitle: "Frosted Studio Alabaster Ceramic",
    subtitle: "Dieter Rams / Magic Trackpad micro-etched frosted alabaster ceramic-glass",
    section: "minimal",
    badge: "ELEVATED · ALABASTER",
    targetModule: "weather-minimal.ts",
    isDark: false,
    textHex: "#0d1117",
    swatchHex: "#F1F3F4",
    targetMinCR: 12.0,
    targetMaxMs: 16.0,
  },
  {
    id: "classic-dark",
    name: "Classic Dark",
    editionTitle: "Soft-Touch Sintered Graphite",
    subtitle: "Leica M11 / B&O velvety micro-stippled sintered graphite-slate elastomer",
    section: "minimal",
    badge: "ELEVATED · LEICA M11",
    targetModule: "weather-minimal.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#202124",
    targetMinCR: 10.5,
    targetMaxMs: 16.0,
  },
  {
    id: "nord-frost",
    name: "Nord Frost",
    editionTitle: "Scandinavian Cleft Polar Slate",
    subtitle: "Stratified Arctic polar blue-slate cleavage ledges with frosted quartz sheen",
    section: "minimal",
    badge: "ELEVATED · CLEFT SLATE",
    targetModule: "weather-minimal.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#2E3440",
    targetMinCR: 7.5,
    targetMaxMs: 16.0,
  },
  {
    id: "forest-pine",
    name: "Forest Pine",
    editionTitle: "Glazed Botanical Evergreen Stoneware",
    subtitle:
      "Luminous British evergreen vitreous stoneware glaze with sub-glaze craze & tea-dust luster",
    section: "craft-carbon",
    badge: "ELEVATED · GLAZED JADE",
    targetModule: "craft-carbon.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#1F3A2E",
    targetMinCR: 7.5,
    targetMaxMs: 16.0,
  },
  {
    id: "warm-sand",
    name: "Warm Sand",
    editionTitle: "Hand-Loomed Belgian Flax Linen",
    subtitle: "Organic hand-spun Belgian flax weave with natural slubs & sunlit oat drape",
    section: "craft-carbon",
    badge: "ELEVATED · ORGANIC FLAX",
    targetModule: "craft-carbon.ts",
    isDark: false,
    textHex: "#0d1117",
    swatchHex: "#EAE2D3",
    targetMinCR: 8.5,
    targetMaxMs: 16.0,
  },
  {
    id: "anodized-rose",
    name: "Anodized Rose",
    editionTitle: "Satin Plum-Rose Ceramic Quartz",
    subtitle: "Velvety rose-garnet architectural ceramic quartz with micro-crystalline luster",
    section: "craft-carbon",
    badge: "ELEVATED · ROSE QUARTZ",
    targetModule: "craft-carbon.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#3D2630",
    targetMinCR: 7.5,
    targetMaxMs: 16.0,
  },
  {
    id: "midnight-ink",
    name: "Midnight Ink",
    editionTitle: "Autoclave 3K 2×2 Twill Carbon",
    subtitle: "Tighter Pagani 3K 2×2 twill filaments under deep indigo-obsidian optical clear coat",
    section: "craft-carbon",
    badge: "ELEVATED · TIGHT 3K",
    targetModule: "craft-carbon.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#14161F",
    targetMinCR: 8.0,
    targetMaxMs: 16.0,
  },
  {
    id: "aerospace-carbon",
    name: "Aerospace Carbon",
    editionTitle: "UD Aerospace Prepreg Carbon",
    subtitle: "NEW STANDALONE · Longitudinal 12K UD prepreg plies under smoked titanium clear coat",
    section: "craft-carbon",
    badge: "NEW STANDALONE · UD",
    targetModule: "craft-carbon.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#161B22",
    targetMinCR: 8.15,
    targetMaxMs: 12.0,
  },
  {
    id: "carbon-cubed",
    name: "Carbon Cubed",
    editionTitle: "Autoclave 3K 2×2 Twill Carbon",
    subtitle:
      "High-resolution 3K 2×2 diagonal twill carbon weave under smoked autoclave clear coat",
    section: "craft-carbon",
    badge: "3K TWILL · AUTOCLAVE",
    targetModule: "craft-carbon.ts",
    isDark: true,
    textHex: "#ffffff",
    swatchHex: "#12151B",
    targetMinCR: 10.5,
    targetMaxMs: 12.0,
  },
];

type RgbTuple = readonly [r: number, g: number, b: number];

interface RampStops {
  readonly shadow: RgbTuple;
  readonly mid: RgbTuple;
  readonly high: RgbTuple;
  readonly glint: RgbTuple;
}

interface MaterialPalette2D extends RampStops {
  readonly tintLow: RampStops;
  readonly tintHigh: RampStops;
}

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
  readonly negX?: number;
  readonly negW?: number;
  readonly negA?: number;
  readonly edgeBounce?: number;
  readonly ambient: number;
  readonly toePow?: number;
  readonly knee?: number;
}

interface RigLutPair {
  readonly light: Float32Array;
  readonly spec: Float32Array;
}

// ── Endianness & Fast 32-bit Pixel Packing ──────────────────────────────────

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;
const OPAQUE_ALPHA_MASK = IS_LITTLE_ENDIAN ? (255 << 24) >>> 0 : 255;
const PACKED_BLACK = OPAQUE_ALPHA_MASK;

function packRgba32(r: number, g: number, b: number, a = 255): number {
  const ri = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
  const gi = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
  const bi = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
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

// ── Exact WCAG 2.1 Colorimetry & Lookup Tables ──────────────────────────────

const SRGB_TO_LIN = new Float32Array(256);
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

function srgbToLin(c8: number): number {
  return SRGB_TO_LIN[c8 < 0 ? 0 : c8 > 255 ? 255 : c8 | 0] ?? 0;
}

function linToSrgb8(lin: number): number {
  const cl = lin <= 0 ? 0 : Math.min(lin, 1);
  const s = cl <= 0.0031308 ? cl * 12.92 : 1.055 * cl ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
}

const WHITE_TEXT_Y = 1.0;
const DARK_TEXT_Y = relativeLuminance(13, 17, 23); // #0d1117

function minSafeYForLightCR(targetCR: number): number {
  return Math.min(0.96, targetCR * (DARK_TEXT_Y + 0.05) - 0.05);
}

function maxSafeYForDarkCR(targetCR: number): number {
  return Math.max(0.003, (WHITE_TEXT_Y + 0.05) / targetCR - 0.05);
}

function enforceAaaRgb(
  r: number,
  g: number,
  b: number,
  isDark: boolean,
  targetCR: number,
): RgbTuple {
  let ri = r <= 0 ? 0 : r >= 255 ? 255 : Math.round(r);
  let gi = g <= 0 ? 0 : g >= 255 ? 255 : Math.round(g);
  let bi = b <= 0 ? 0 : b >= 255 ? 255 : Math.round(b);

  if (isDark) {
    const maxY = maxSafeYForDarkCR(targetCR);
    const y = relativeLuminance(ri, gi, bi);
    if (y > maxY && y > 0.0005) {
      const sc = (maxY * 0.992) / y;
      ri = linToSrgb8(srgbToLin(ri) * sc);
      gi = linToSrgb8(srgbToLin(gi) * sc);
      bi = linToSrgb8(srgbToLin(bi) * sc);
      while (relativeLuminance(ri, gi, bi) > maxY && (ri > 0 || gi > 0 || bi > 0)) {
        if (gi >= ri && gi >= bi && gi > 0) gi--;
        else if (ri >= bi && ri > 0) ri--;
        else if (bi > 0) bi--;
        else break;
      }
    }
  } else {
    const minY = minSafeYForLightCR(targetCR);
    const y = relativeLuminance(ri, gi, bi);
    if (y < minY) {
      const lr = srgbToLin(ri);
      const lg = srgbToLin(gi);
      const lb = srgbToLin(bi);
      const sc = (minY * 1.006) / Math.max(y, 0.01);
      let nr = lr * sc;
      let ng = lg * sc;
      let nb = lb * sc;
      if (nr > 1 || ng > 1 || nb > 1) {
        const tLift = (minY - y) / Math.max(0.001, 1 - y);
        nr = lr + (1 - lr) * tLift;
        ng = lg + (1 - lg) * tLift;
        nb = lb + (1 - lb) * tLift;
      }
      ri = linToSrgb8(nr);
      gi = linToSrgb8(ng);
      bi = linToSrgb8(nb);
      while (relativeLuminance(ri, gi, bi) < minY && (ri < 255 || gi < 255 || bi < 255)) {
        if (ri < 255) ri++;
        if (gi < 255) gi++;
        if (bi < 255) bi++;
      }
    }
  }
  return [ri, gi, bi];
}

function liftLightSafeFast(
  riIn: number,
  giIn: number,
  biIn: number,
  minSafeY: number,
  alphaShift: number,
  alphaByte: number,
): number {
  let ri = riIn;
  let gi = giIn;
  let bi = biIn;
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

// ── Shared Trig, Profile & Noise LUTs ───────────────────────────────────────

const COS256 = new Float32Array(256);
const SIN256 = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const a = (i / 256) * Math.PI * 2;
  COS256[i] = Math.cos(a);
  SIN256[i] = Math.sin(a);
}

const TRIG_N = 1024;
const TRIG_MASK = TRIG_N - 1;
const SIN1024 = new Float32Array(TRIG_N);
for (let i = 0; i < TRIG_N; i++) {
  SIN1024[i] = Math.sin((i / TRIG_N) * Math.PI * 2);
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

const PROF_N = 256;
const TWILL_CROWN_T = new Float32Array(PROF_N);
const TWILL_FIL_W = new Float32Array(PROF_N);
const TWILL_ARCH_S = new Float32Array(PROF_N);
const TWILL_ANISO_WARP = new Float32Array(PROF_N);
const TWILL_ANISO_WEFT = new Float32Array(PROF_N);

for (let i = 0; i < PROF_N; i++) {
  const t = i / (PROF_N - 1);
  const s = Math.sin(t * Math.PI);

  // Pagani 3K 2x2 twill carbon tow geometry
  const eT = Math.min(t, 1 - t);
  TWILL_CROWN_T[i] = eT >= 0.068 ? 1.0 : Math.sin((eT / 0.068) * (Math.PI * 0.5)) ** 0.68;
  TWILL_FIL_W[i] =
    Math.sin(t * Math.PI * 16.0) * 0.48 +
    Math.sin(t * Math.PI * 34.0 + 0.7) * 0.34 +
    Math.sin(t * Math.PI * 8.0) * 0.18;
  TWILL_ARCH_S[i] = 0.33 + 0.67 * Math.max(0.0001, s) ** 0.38;
  const slopeS = Math.cos(t * Math.PI);
  TWILL_ANISO_WARP[i] = Math.exp(-(((slopeS - 0.2) / 0.58) ** 2));
  TWILL_ANISO_WEFT[i] = Math.exp(-(((slopeS + 0.28) / 0.54) ** 2));
}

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

// ── Deterministic PRNG & Hashing ────────────────────────────────────────────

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

function clamp01(v: number): number {
  return v <= 0 ? 0 : Math.min(v, 1);
}

function softCompressL(L: number): number {
  if (L > 0.87) {
    const e = L - 0.87;
    return 0.87 + 0.13 * (e / (e + 0.14));
  }
  if (L < 0.03) {
    const e = 0.03 - L;
    return 0.03 - 0.03 * (e / (e + 0.05));
  }
  return L;
}

// ── Reusable Zero-GC Typed Scratch Buffers ──────────────────────────────────

type FloatKey =
  | "f1"
  | "f2"
  | "f3"
  | "f4"
  | "c1"
  | "c2"
  | "c3"
  | "c4"
  | "r0"
  | "r1"
  | "r2"
  | "r3"
  | "r4"
  | "r5"
  | "r6"
  | "r7"
  | "p0"
  | "p1"
  | "p2"
  | "p3"
  | "p4"
  | "p5";

const FPOOL: Record<FloatKey, Float32Array> = {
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
  r6: new Float32Array(0),
  r7: new Float32Array(0),
  p0: new Float32Array(0),
  p1: new Float32Array(0),
  p2: new Float32Array(0),
  p3: new Float32Array(0),
  p4: new Float32Array(0),
  p5: new Float32Array(0),
};

const BPOOL = {
  u8a: new Uint8Array(0),
  u8b: new Uint8Array(0),
  u8c: new Uint8Array(0),
  i8a: new Int8Array(0),
};

const IPOOL = {
  i0: new Int32Array(0),
  i1: new Int32Array(0),
};

function ensureFloat(key: FloatKey, len: number): Float32Array {
  let b = FPOOL[key];
  if (b.length < len) {
    b = new Float32Array(len);
    FPOOL[key] = b;
  }
  return b;
}

function ensureByte(key: "u8a" | "u8b" | "u8c", len: number): Uint8Array {
  let b = BPOOL[key];
  if (b.length < len) {
    b = new Uint8Array(len);
    BPOOL[key] = b;
  }
  return b;
}

function ensureInt8(len: number): Int8Array {
  if (BPOOL.i8a.length < len) {
    BPOOL.i8a = new Int8Array(len);
  }
  return BPOOL.i8a;
}

function ensureInt(key: keyof typeof IPOOL, len: number): Int32Array {
  let b = IPOOL[key];
  if (b.length < len) {
    b = new Int32Array(len);
    IPOOL[key] = b;
  }
  return b;
}

// ── Studio Softbox Rig & 2D AAA Palette LUT Builders ────────────────────────

function ggxSoftbox(u: number, center: number, wL: number, wR: number): number {
  const d = u - center;
  const w = d < 0 ? wL : wR;
  const z = d / w;
  const z2 = z * z;
  return 1 / (1 + z2 * (1 + 0.44 * z2));
}

function filmicSCurve(hdr: number, toePow = 1.56, knee = 0.28): number {
  if (hdr <= 0) return 0;
  const p = hdr ** toePow;
  return Math.min(1.0, (p / (p + knee)) * 1.21);
}

const RIG_CACHE = new Map<string, RigLutPair>();

function getStudioRigLut(key: string, rig: DarkStudioRigConfig): RigLutPair {
  const cached = RIG_CACHE.get(key);
  if (cached) return cached;
  const N = 512;
  const light = new Float32Array(N);
  const spec = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = -0.15 + (i / (N - 1)) * 1.3;
    let hdr = rig.ambient;
    hdr += rig.a0 * ggxSoftbox(u, rig.x0, rig.wL0, rig.wR0);
    if (
      rig.a1 !== undefined &&
      rig.x1 !== undefined &&
      rig.wL1 !== undefined &&
      rig.wR1 !== undefined
    ) {
      hdr += rig.a1 * ggxSoftbox(u, rig.x1, rig.wL1, rig.wR1);
    }
    if (
      rig.a2 !== undefined &&
      rig.x2 !== undefined &&
      rig.wL2 !== undefined &&
      rig.wR2 !== undefined
    ) {
      hdr += rig.a2 * ggxSoftbox(u, rig.x2, rig.wL2, rig.wR2);
    }
    if (rig.coreA !== undefined && rig.coreW !== undefined) {
      hdr += rig.coreA * ggxSoftbox(u, rig.x0, rig.coreW, rig.coreW * 1.18);
    }
    if (rig.negA !== undefined && rig.negX !== undefined && rig.negW !== undefined) {
      hdr -= rig.negA * ggxSoftbox(u, rig.negX, rig.negW, rig.negW * 1.15);
    }
    if (rig.edgeBounce !== undefined) {
      hdr += rig.edgeBounce * ggxSoftbox(u, rig.x0 > 0.5 ? 0.04 : 0.96, 0.08, 0.08);
    }
    const L = filmicSCurve(Math.max(0, hdr), rig.toePow ?? 1.56, rig.knee ?? 0.28);
    light[i] = L;
    const pk = Math.max(0, (L - 0.22) / 0.78);
    spec[i] = Math.min(1.24, 0.08 + pk * pk * 1.16);
  }
  const pair: RigLutPair = { light, spec };
  RIG_CACHE.set(key, pair);
  return pair;
}

function evalRamp4(stops: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple], t: number): RgbTuple {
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

const LUT2D_CACHE = new Map<string, Uint32Array>();

function getMaterialLut2D(
  key: string,
  palette: MaterialPalette2D,
  isDark: boolean,
  targetCR: number,
  alphaByte: number,
): Uint32Array {
  const fullKey = `${key}|${targetCR.toFixed(2)}|${alphaByte}`;
  const cached = LUT2D_CACHE.get(fullKey);
  if (cached) return cached;

  const lut = new Uint32Array(16 * 512);
  const mainStops: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple] = [
    palette.shadow,
    palette.mid,
    palette.high,
    palette.glint,
  ];
  const lowStops: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple] = [
    palette.tintLow.shadow,
    palette.tintLow.mid,
    palette.tintLow.high,
    palette.tintLow.glint,
  ];
  const highStops: readonly [RgbTuple, RgbTuple, RgbTuple, RgbTuple] = [
    palette.tintHigh.shadow,
    palette.tintHigh.mid,
    palette.tintHigh.high,
    palette.tintHigh.glint,
  ];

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
        const lRgb = evalRamp4(lowStops, lNorm);
        r += (lRgb[0] - r) * w;
        g += (lRgb[1] - g) * w;
        b += (lRgb[2] - b) * w;
      } else if (tint > 0.5) {
        const w = (tint - 0.5) * 2;
        const hRgb = evalRamp4(highStops, lNorm);
        r += (hRgb[0] - r) * w;
        g += (hRgb[1] - g) * w;
        b += (hRgb[2] - b) * w;
      }
      const [ri, gi, bi] = enforceAaaRgb(r, g, b, isDark, targetCR);
      lut[rowOff + li] = packRgba32(ri, gi, bi, alphaByte);
    }
  }
  if (LUT2D_CACHE.size >= 32) {
    LUT2D_CACHE.clear();
  }
  LUT2D_CACHE.set(fullKey, lut);
  return lut;
}

// ── Optical Top Bevel Helpers (Clean Seamless Bottom Edge) ──────────────────

function applyDarkTopBevel(
  out32: Uint32Array,
  W: number,
  H: number,
  darkRGB: RgbTuple,
  highRGB: RgbTuple,
  peakRGB: RgbTuple,
  rigLight: Float32Array,
  alphaByte: number,
  alphasFull: readonly number[] = [0.76, 0.88, 0.38],
  creaseStrength = 0.16,
): void {
  if (H < 10) return;
  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(28, W * 0.045);
  const compact = H < 56;
  const alphas = compact ? [alphasFull[0] ?? 0.72, (alphasFull[1] ?? 0.8) * 0.55] : alphasFull;
  const creaseRow = alphas.length;
  const [dR, dG, dB] = darkRGB;
  const [hR, hG, hB] = highRGB;
  const [pR, pG, pB] = peakRGB;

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

    const s1 = clamp01(0.18 + L * 0.82);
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
        alphaByte,
      );
    }

    if (creaseStrength > 0 && creaseRow < H) {
      const idx = creaseRow * W + x;
      const p = out32[idx] ?? 0;
      const m = 1 - creaseStrength * cf;
      out32[idx] = packRgba32(unpackR(p) * m, unpackG(p) * m, unpackB(p) * m, alphaByte);
    }
  }
}

function applyLightTopBevel(
  out32: Uint32Array,
  W: number,
  H: number,
  rimRGB: RgbTuple,
  lowRGB: RgbTuple,
  highRGB: RgbTuple,
  creaseRGB: RgbTuple,
  rigLight: Float32Array,
  alphaByte: number,
  rimA = 0.28,
  hi1A = 0.88,
  hi2A = 0.46,
  creaseA = 0.14,
): void {
  if (H < 12) return;
  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(24, W * 0.038);
  const compact = H < 56;
  const [rimR, rimG, rimB] = rimRGB;
  const [loR, loG, loB] = lowRGB;
  const [hiR, hiG, hiB] = highRGB;
  const [crR, crG, crB] = creaseRGB;

  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const ri = ((u + 0.15) * 393.0769) | 0;
    const L = rigLight[ri < 0 ? 0 : Math.min(ri, 511)] ?? 0;
    let fade = 1;
    if (x < cornerFadePx) {
      const t = x / cornerFadePx;
      fade = t * t * (3 - 2 * t);
    } else if (x > W - 1 - cornerFadePx) {
      const t = (W - 1 - x) / cornerFadePx;
      fade = t * t * (3 - 2 * t);
    }

    const p0 = out32[x] ?? 0;
    const a0 = rimA * fade;
    const i0 = 1 - a0;
    out32[x] = packRgba32(
      unpackR(p0) * i0 + rimR * a0,
      unpackG(p0) * i0 + rimG * a0,
      unpackB(p0) * i0 + rimB * a0,
      alphaByte,
    );

    const sp = Math.min(1, 0.25 + L * 0.85);
    const chR = loR + (hiR - loR) * sp;
    const chG = loG + (hiG - loG) * sp;
    const chB = loB + (hiB - loB) * sp;

    const p1 = out32[W + x] ?? 0;
    const a1 = hi1A * fade;
    const i1 = 1 - a1;
    out32[W + x] = packRgba32(
      unpackR(p1) * i1 + chR * a1,
      unpackG(p1) * i1 + chG * a1,
      unpackB(p1) * i1 + chB * a1,
      alphaByte,
    );

    if (!compact) {
      const p2 = out32[2 * W + x] ?? 0;
      const a2 = hi2A * fade;
      const i2 = 1 - a2;
      out32[2 * W + x] = packRgba32(
        unpackR(p2) * i2 + chR * a2,
        unpackG(p2) * i2 + chG * a2,
        unpackB(p2) * i2 + chB * a2,
        alphaByte,
      );
    }

    const creaseRow = compact ? 2 : 3;
    const p3 = out32[creaseRow * W + x] ?? 0;
    const a3 = creaseA * fade;
    const i3 = 1 - a3;
    out32[creaseRow * W + x] = packRgba32(
      unpackR(p3) * i3 + crR * a3,
      unpackG(p3) * i3 + crG * a3,
      unpackB(p3) * i3 + crB * a3,
      alphaByte,
    );
  }
}

// ── Cached Seamless Micro-Geometry Tiles (Zero Per-Frame Cost) ──────────────

interface SinteredTile {
  readonly S: number;
  readonly MASK: number;
  readonly h: Float32Array;
  readonly nx: Float32Array;
  readonly ny: Float32Array;
  readonly glint: Float32Array;
}

let SINTERED_GRAPHITE_TILE: SinteredTile | null = null;
let FROSTED_ALABASTER_TILE: SinteredTile | null = null;
let QUARTZ_CRYSTAL_TILE: SinteredTile | null = null;

function buildMicroPebbleTile(
  seedInit: number,
  primaryCount: number,
  primaryRMin: number,
  primaryRMax: number,
  fineCount: number,
  fineRMin: number,
  fineRMax: number,
  isConcave: boolean,
): SinteredTile {
  const S = 256;
  const MASK = 255;
  const h = new Float32Array(S * S);
  const glint = new Float32Array(S * S);
  let rng = seedInit | 1;
  const rand = (): number => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) * 2.3283064365386963e-10;
  };

  const stampLayer = (
    count: number,
    rMin: number,
    rMax: number,
    amp: number,
    sparkRate: number,
  ) => {
    const sign = isConcave ? -1 : 1;
    for (let i = 0; i < count; i++) {
      const cx = rand() * S;
      const cy = rand() * S;
      const rx = rMin + rand() * (rMax - rMin);
      const ry = rx * (0.78 + 0.44 * rand());
      const depth = amp * (0.62 + 0.38 * rand()) * sign;
      const spVal = rand() > sparkRate ? 0.55 + 0.45 * rand() : 0;
      const rad = Math.ceil(Math.max(rx, ry)) + 1;
      const invRx = 1 / rx;
      const invRy = 1 / ry;
      const ix0 = Math.floor(cx) - rad;
      const ix1 = Math.floor(cx) + rad;
      const iy0 = Math.floor(cy) - rad;
      const iy1 = Math.floor(cy) + rad;
      for (let py = iy0; py <= iy1; py++) {
        const dy = (py - cy) * invRy;
        const dy2 = dy * dy;
        if (dy2 >= 1) continue;
        const wy = (py & MASK) * S;
        for (let px = ix0; px <= ix1; px++) {
          const dx = (px - cx) * invRx;
          const r2 = dx * dx + dy2;
          if (r2 >= 1) continue;
          const dome = (1 - r2) * (1 - r2);
          const idx = wy + (px & MASK);
          h[idx] = (h[idx] ?? 0) + dome * depth;
          if (spVal > 0 && r2 < 0.25) {
            const g = (1 - r2 * 4.0) * spVal;
            if (g > (glint[idx] ?? 0)) glint[idx] = g;
          }
        }
      }
    }
  };

  stampLayer(primaryCount, primaryRMin, primaryRMax, 0.9, 0.9);
  stampLayer(fineCount, fineRMin, fineRMax, 0.52, 0.94);

  let sum = 0;
  for (let i = 0; i < S * S; i++) sum += h[i] ?? 0;
  const mean = sum / (S * S);
  for (let i = 0; i < S * S; i++) h[i] = (h[i] ?? 0) - mean;

  const nx = new Float32Array(S * S);
  const ny = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const rU = ((y - 1) & MASK) * S;
    const rD = ((y + 1) & MASK) * S;
    const row = y * S;
    for (let x = 0; x < S; x++) {
      const xL = (x - 1) & MASK;
      const xR = (x + 1) & MASK;
      nx[row + x] = ((h[row + xR] ?? 0) - (h[row + xL] ?? 0)) * 0.5;
      ny[row + x] = ((h[rD + x] ?? 0) - (h[rU + x] ?? 0)) * 0.5;
    }
  }
  return { S, MASK, h, nx, ny, glint };
}

function getSinteredGraphiteTile(): SinteredTile {
  if (SINTERED_GRAPHITE_TILE) return SINTERED_GRAPHITE_TILE;
  SINTERED_GRAPHITE_TILE = buildMicroPebbleTile(
    0x1e1ca111,
    2100,
    2.2,
    4.1,
    4200,
    1.15,
    2.15,
    false,
  );
  return SINTERED_GRAPHITE_TILE;
}

function getFrostedAlabasterTile(): SinteredTile {
  if (FROSTED_ALABASTER_TILE) return FROSTED_ALABASTER_TILE;
  FROSTED_ALABASTER_TILE = buildMicroPebbleTile(0x41ab457e, 2200, 2.3, 4.4, 4800, 1.15, 2.2, true);
  return FROSTED_ALABASTER_TILE;
}

function getQuartzCrystalTile(): SinteredTile {
  if (QUARTZ_CRYSTAL_TILE) return QUARTZ_CRYSTAL_TILE;
  const S = 256;
  const MASK = 255;
  const B = 16;
  const NUM_PTS = 520;
  const ptsX = new Float32Array(NUM_PTS);
  const ptsY = new Float32Array(NUM_PTS);
  const ptsTone = new Float32Array(NUM_PTS);
  const ptsSx = new Float32Array(NUM_PTS);
  const ptsSy = new Float32Array(NUM_PTS);
  const ptsSpark = new Float32Array(NUM_PTS);
  const bins: number[][] = Array.from({ length: B * B }, () => []);

  let rng = 0x705e9a17 | 1;
  const rand = (): number => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) * 2.3283064365386963e-10;
  };

  let placed = 0;
  for (let tries = 0; tries < 3600 && placed < NUM_PTS; tries++) {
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
    ptsSx[placed] = (rand() - 0.5) * 0.85;
    ptsSy[placed] = (rand() - 0.5) * 0.85;
    ptsSpark[placed] = rand() > 0.78 ? 0.55 + 0.45 * rand() : 0;
    bins[by * B + bx]?.push(placed);
    placed++;
  }

  const h = new Float32Array(S * S);
  const nx = new Float32Array(S * S);
  const ny = new Float32Array(S * S);
  const glint = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const by = (y >>> 4) & 15;
    const row = y * S;
    for (let x = 0; x < S; x++) {
      const bx = (x >>> 4) & 15;
      let d1 = 1e9;
      let d2 = 1e9;
      let bestId = 0;
      let bestDy = 0;
      for (let oy = -1; oy <= 1; oy++) {
        const nby = (by + oy) & 15;
        for (let ox = -1; ox <= 1; ox++) {
          const arr = bins[nby * B + ((bx + ox) & 15)];
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const id = arr[k] ?? 0;
            let dx = (ptsX[id] ?? 0) - x;
            let dy = (ptsY[id] ?? 0) - y;
            if (dx > 128) dx -= 256;
            else if (dx < -128) dx += 256;
            if (dy > 128) dy -= 256;
            else if (dy < -128) dy += 256;
            const d = dx * dx + dy * dy;
            if (d < d1) {
              d2 = d1;
              d1 = d;
              bestId = id;
              bestDy = dy;
            } else if (d < d2) {
              d2 = d;
            }
          }
        }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      const seam = edge < 1.35 ? (1 - edge / 1.35) * (1 - edge / 1.35) : 0;
      const idx = row + x;
      h[idx] = (ptsTone[bestId] ?? 0) * 1.15 - seam * 0.72;
      nx[idx] = ptsSx[bestId] ?? 0;
      ny[idx] = ptsSy[bestId] ?? 0;
      const sp = ptsSpark[bestId] ?? 0;
      if (sp > 0) {
        if (d1 < 4.0) {
          const pin = 1 - d1 / 4.0;
          glint[idx] = sp * pin * pin;
        } else if (edge < 1.25 && bestDy < 0) {
          glint[idx] = sp * 0.75 * (1 - edge / 1.25);
        }
      }
    }
  }
  QUARTZ_CRYSTAL_TILE = { S, MASK, h, nx, ny, glint };
  return QUARTZ_CRYSTAL_TILE;
}

// ============================================================================
// 1. PROTECTED: dark-oled — Pure OLED Obsidian (100% #000000 body)
// ============================================================================

export function renderDarkOledPureIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));

  out32.fill(PACKED_BLACK);
  if (!opts.isSwatch && !opts.showChamfer) {
    if (alphaByte < 255) stampAlphaByte(out32, alphaByte);
    return;
  }

  const invW = 1 / Math.max(1, W - 1);
  const rig = getStudioRigLut("doled_pure_protected", {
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

  if (opts.isSwatch) {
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
        if (t < 0.1) prof = 0.38 + (t / 0.1) * 0.44;
        else if (t < 0.22) prof = 0.82 + ((t - 0.1) / 0.12) * 0.18;
        else if (t < 0.4) {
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
        out32[y * W + x] = packRgba32(
          intensity * (166 - coolBias * 24) + d,
          intensity * (172 - coolBias * 10) + d,
          intensity * (182 + coolBias * 16) + d,
          alphaByte,
        );
      }
    }
    if (alphaByte < 255) stampAlphaByte(out32, alphaByte);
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

    out32[x] = packRgba32(baseR * 0.56, baseG * 0.58, baseB * 0.61, alphaByte);
    if (H > 1) out32[W + x] = packRgba32(baseR * 1.0, baseG * 1.01, baseB * 1.04, alphaByte);
    if (H > 2) {
      const f2 = compact ? 0.2 : 0.37;
      out32[2 * W + x] = packRgba32(
        baseR * f2 * 0.86,
        baseG * f2 * 0.96,
        baseB * f2 * 1.14,
        alphaByte,
      );
    }
    if (!compact && H > 3) {
      const f3 = sp > 0.11 ? (sp - 0.11) * 0.125 * cf : 0;
      if (f3 > 0.005) {
        out32[3 * W + x] = packRgba32(
          baseR * f3 * 0.84,
          baseG * f3 * 0.95,
          baseB * f3 * 1.15,
          alphaByte,
        );
      }
    }
  }
  if (alphaByte < 255) stampAlphaByte(out32, alphaByte);
}

// ============================================================================
// 2. ELEVATED: kyoto-obsidian — Wajima Urushi Lacquer & 24K Kinpun
// ============================================================================

const KYOTO_WAJIMA_PALETTE: MaterialPalette2D = {
  // Neutral-cool roiro-urushi liquid black lacquer (#06070a -> #10141d -> #1c2230 -> #222836)
  shadow: [5.5, 6.5, 9.5],
  mid: [14.5, 17.5, 25.0],
  high: [25.5, 29.5, 39.5],
  glint: [33.5, 37.0, 46.0],
  // Deep abyssal sumi-indigo ink troughs
  tintLow: {
    shadow: [4.5, 5.5, 10.0],
    mid: [11.5, 15.5, 26.0],
    high: [21.5, 27.5, 41.0],
    glint: [29.5, 35.5, 48.0],
  },
  // Warm moonlit ivory-pearl 20-coat hand-rubbed urushi clear-coat dome sheen
  tintHigh: {
    shadow: [7.5, 8.0, 10.0],
    mid: [19.0, 20.0, 24.0],
    high: [30.0, 31.0, 35.5],
    glint: [37.0, 38.0, 42.5],
  },
};

export function renderKyotoSumiSilkIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const seed = hashString("kyoto-obsidian__wajima_urushi_v2") ^ 0x91e4c3;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  // Broad, serene gallery overhead lighting (wide softboxes, zero harsh hot spots)
  const rig = getStudioRigLut("kyoto_wajima_v2", {
    x0: 0.31,
    wL0: 0.25,
    wR0: 0.35,
    a0: 0.78,
    coreW: 0.14,
    coreA: 0.18,
    x1: 0.79,
    wL1: 0.21,
    wR1: 0.28,
    a1: 0.48,
    ambient: 0.17,
    toePow: 1.42,
    knee: 0.3,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  // 2D AAA-enforced LUT: >= 15.2:1 vs #ffffff (>= 13.38:1 vs #f5f0e6) on every body pixel
  const lut2d = getMaterialLut2D(
    "kyoto_wajima_urushi_v3",
    KYOTO_WAJIMA_PALETTE,
    true,
    15.2,
    alphaByte,
  );

  // Smooth bilinear grid (8px for bars, 4px for swatches) in DPI-independent CSS space:
  // organic sumi-e ink cloud washes & mokume-nuri fluid wisps with zero bricks, zero tiling,
  // zero aliasing at 1x-3x DPR, and < 3 ms synthesis time.
  const step = opts.isSwatch ? 4 : 8;
  const invStep = 1 / step;
  const gw = Math.ceil(W * invStep) + 3;
  const gh = Math.ceil(H * invStep) + 3;
  const inkCloud = ensureFloat("c1", gw * gh);
  const inkFlow = ensureFloat("c2", gw * gh);

  const cssStep = step / dpr;
  const baseScaleX = opts.isSwatch ? 0.017 : 0.0052;
  const baseScaleY = opts.isSwatch ? 0.028 : 0.022;
  const cosAng = 0.9781; // ~12 deg organic calligraphy sumi-brush flow angle
  const sinAng = 0.2079;
  const oxA = (seed & 0xff) * 0.73 + 11.4;
  const oyA = ((seed >>> 8) & 0xff) * 0.61 + 7.2;
  const oxB = ((seed >>> 16) & 0xff) * 0.57 + 29.8;
  const oyB = ((seed >>> 24) & 0xff) * 0.67 + 19.3;

  for (let gy = 0; gy < gh; gy++) {
    const row = gy * gw;
    const cy = gy * cssStep;
    for (let gx = 0; gx < gw; gx++) {
      const cx = gx * cssStep;
      const rx = cx * cosAng + cy * sinAng;
      const ry = -cx * sinAng + cy * cosAng;

      const nx = rx * baseScaleX;
      const ny = ry * baseScaleY;

      // Broad organic domain warp for flowing sumi-e ink diffusion in liquid lacquer
      const wx = fastNoise2D(nx * 0.9, ny * 0.9, oxA + 3.1, oyA + 1.7);
      const wy = fastNoise2D(nx * 0.9, ny * 0.9, oxB + 8.3, oyB + 5.9);

      const rawCloud = fastFbm2D(nx + wx * 0.96, ny + wy * 0.78, oxA, oyA, 3);
      const cloud = clamp01(0.5 + 0.68 * rawCloud);
      // Sculptural S-curve contrast: velvety abyssal obsidian pools beside luminous sumi mist
      const smoothCloud = cloud * cloud * (3 - 2 * cloud);
      inkCloud[row + gx] = smoothCloud;

      // Liquid mokume-nuri / flowing water-ink contour wisps (~26-38 CSS px wavelength -> zero aliasing)
      const flowPotential =
        ny * 1.38 +
        nx * 0.36 +
        fastNoise2D(nx * 1.35 + wx * 0.7, ny * 1.35 + wy * 0.7, oxB, oyB) * 1.05;
      const waveIdx = ((flowPotential * 256) | 0) & 255;
      const ribbon = 0.5 + 0.5 * (SIN256[waveIdx] ?? 0);
      const rib2 = ribbon * ribbon;
      // Asymmetric broad envelope so wispy ink currents emerge organically & fade into abyssal black
      const veil = clamp01(
        0.46 + 0.72 * fastNoise2D(nx * 0.64 + 1.4, ny * 0.8 + 4.2, oxB + 14.2, oyA + 6.7),
      );
      inkFlow[row + gx] = rib2 * ribbon * veil * (0.35 + 0.65 * smoothCloud);
    }
  }

  // Precompute horizontal gallery lighting per column x
  const colLight = ensureFloat("r0", W);
  const colSpec = ensureFloat("r1", W);
  const uOff = opts.isSwatch ? 0.14 : 0.0;
  const uSpan = opts.isSwatch ? 0.52 : 1.0;
  for (let x = 0; x < W; x++) {
    const u = uOff + x * invW * uSpan;
    const ri = ((u + 0.15) * 393.0769) | 0;
    const cIdx = ri < 0 ? 0 : Math.min(ri, 511);
    colLight[x] = rigL[cIdx] ?? 0;
    colSpec[x] = rigS[cIdx] ?? 0;
  }

  let dith = splitmix32(seed ^ 0x1044) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;

    // 20-coat hand-rubbed urushi clear-coat dome specular rolloff (upper ~28% fading seamlessly)
    const domeV = Math.exp(-((v / 0.28) ** 1.8));
    const domeBase = domeV * 0.28;
    const domeSpec = domeV * 0.34;
    const domeTint = 0.16 + domeV * 0.48;
    const domeTintS = domeV * 0.18;
    // Whisper-soft lower tray curvature ambient bounce
    const botBounce = v > 0.83 ? ((v - 0.83) / 0.17) ** 2 * 0.075 : 0;

    const gy = y * invStep;
    const y0g = gy | 0;
    const fyg = gy - y0g;
    const ifyg = 1 - fyg;
    const r0g = y0g * gw;
    const r1g = r0g + gw;

    for (let xBlock = 0, gx = 0; xBlock < W; xBlock += step, gx++) {
      const i0 = r0g + gx;
      const i1 = r1g + gx;

      let cld = (inkCloud[i0] as number) * ifyg + (inkCloud[i1] as number) * fyg;
      const dCld =
        ((inkCloud[i0 + 1] as number) * ifyg + (inkCloud[i1 + 1] as number) * fyg - cld) * invStep;

      let flw = (inkFlow[i0] as number) * ifyg + (inkFlow[i1] as number) * fyg;
      const dFlw =
        ((inkFlow[i0 + 1] as number) * ifyg + (inkFlow[i1 + 1] as number) * fyg - flw) * invStep;

      const xEnd = Math.min(xBlock + step, W);
      for (let x = xBlock; x < xEnd; x++) {
        const studioL = colLight[x] as number;
        const specLobe = colSpec[x] as number;

        // Deep sumi-ink chiaroscuro body + liquid wisps + smooth upper urushi clear-coat dome
        const bodyL = (0.05 + 0.44 * cld + 0.22 * flw) * (0.48 + 0.68 * studioL);
        const clearCoat = domeBase + domeSpec * specLobe * (0.68 + 0.32 * cld);

        // Triangular-PDF micro-dither eliminates 8-bit dark-gradient banding on desktop monitors
        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const d = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000038;

        let L = bodyL + clearCoat + botBounce + d;
        if (L < 0) L = 0;
        else if (L > 1) L = 1;

        // Deep cool sumi-indigo ink pockets -> soft warm-ivory pearl sheen on upper lacquer dome
        let tint = domeTint + cld * 0.22 + flw * 0.14 + domeTintS * studioL;
        if (tint < 0) tint = 0;
        else if (tint > 1) tint = 1;

        const ti = tint >= 1 ? 15 : (tint * 15.99) | 0;
        out32[rowOff + x] = lut2d[(ti << 9) | ((L * 511) | 0)] as number;

        cld += dCld;
        flw += dFlw;
      }
    }
  }

  // Crisp, fine, organically clustered 24K Kinpun (gold powder) micro-specks nestled quietly
  // near the lower-left and lower-right lacquer edges (zero clutter in center reading corridor;
  // every blended speck pixel remains >= 15.0:1 WCAG AAA against white text)
  let kRng = splitmix32(seed ^ 0x7a4d29);
  const nextRand = (): number => {
    kRng = splitmix32(kRng + 0x9e3779b9);
    return (kRng >>> 0) * 2.3283064365386963e-10;
  };

  const speckCount = opts.isSwatch ? 14 : 26;
  for (let i = 0; i < speckCount; i++) {
    const isRight = (i & 1) === 1;
    const uSpread = opts.isSwatch ? 0.34 : 0.155;
    const edgeBias = nextRand() ** 1.65; // organically denser near outer lacquer corners
    const uPos = isRight ? 0.988 - edgeBias * uSpread : 0.012 + edgeBias * uSpread;
    const vPos = 0.69 + nextRand() * 0.25;

    const cx = uPos * (W - 1);
    const cy = vPos * (H - 1);
    // Crisp pinpoint maki-e gold powder (0.34 - 0.78 CSS px radius, zero oversized fuzzy blobs)
    const radiusPx = (0.34 + nextRand() ** 1.5 * 0.44) * dpr;
    const invTwoSig2 = 1 / Math.max(0.12, 2 * radiusPx * radiusPx * 0.42);
    const peakAlpha = (0.16 + nextRand() * 0.15) * (1 - edgeBias * 0.38);

    // Warm 24K antique champagne gold (#dfc27d / #c8a24e) submerged in translucent urushi
    const warmMix = nextRand();
    const gR = 200 + warmMix * 23;
    const gG = 162 + warmMix * 32;
    const gB = 78 + warmMix * 47;

    const span = Math.max(1, Math.ceil(radiusPx * 2.0));
    const x0 = Math.max(0, Math.floor(cx - span));
    const x1 = Math.min(W - 1, Math.ceil(cx + span));
    const y0 = Math.max(2, Math.floor(cy - span));
    const y1 = Math.min(H - 1, Math.ceil(cy + span));

    for (let py = y0; py <= y1; py++) {
      const dy = py - cy;
      const dy2 = dy * dy;
      const rOff = py * W;
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx;
        const w = Math.exp(-(dx * dx + dy2) * invTwoSig2);
        const a = w * peakAlpha;
        if (a <= 0.008) continue;
        const idx = rOff + px;
        const baseP = out32[idx] ?? 0;
        const invA = 1 - a;
        const [nr, ng, nb] = enforceAaaRgb(
          unpackR(baseP) * invA + gR * a,
          unpackG(baseP) * invA + gG * a,
          unpackB(baseP) * invA + gB * a,
          true,
          15.0,
        );
        out32[idx] = packRgba32(nr, ng, nb, alphaByte);
      }
    }
  }

  // Seamless organic top lacquer edge: ZERO hard bright/gold top border stripe.
  // When showChamfer is enabled, apply only an imperceptible dark urushi meniscus micro-wrap
  // on row y=0 (+1..+3 RGB moonlit clear-coat blend) so the upper lip stays 100% seamless.
  if (opts.showChamfer && !opts.isSwatch && H >= 10) {
    const cornerFadePx = Math.min(44, W * 0.06);
    for (let x = 0; x < W; x++) {
      let cf = 1;
      if (x < cornerFadePx) {
        const t = x / cornerFadePx;
        cf = t * t * (3 - 2 * t);
      } else if (x > W - 1 - cornerFadePx) {
        const t = (W - 1 - x) / cornerFadePx;
        cf = t * t * (3 - 2 * t);
      }
      const L = colLight[x] ?? 0;
      const a = (0.06 + 0.08 * L) * cf;
      if (a <= 0.002) continue;
      const baseP = out32[x] ?? 0;
      const invA = 1 - a;
      out32[x] = packRgba32(
        unpackR(baseP) * invA + 30 * a,
        unpackG(baseP) * invA + 33 * a,
        unpackB(baseP) * invA + 40 * a,
        alphaByte,
      );
    }
  }
}

// ============================================================================
// 2B. HIGH-RES: kyoto-obsidian — Obsidian Nero Portoro & 24K Gold Marble
//     Per-pixel 2-tap vertical SSAA organic 24K gold marble veins + delicate
//     branching tributaries + burnished bronze penumbra + specular gold crest
//     over deep Kyoto obsidian-ink stone (ZERO blurry coarse vein blocks!).
// ============================================================================

export function renderKyotoGoldMarbleIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const invDpr = 1 / dpr;
  const seed = hashString("kyoto-obsidian__nero_portoro_gold_hires_v6") ^ 0x20261231;
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);

  const rig = getStudioRigLut("kyoto_portoro_v6", {
    x0: 0.29,
    wL0: 0.22,
    wR0: 0.34,
    a0: 0.86,
    coreW: 0.12,
    coreA: 0.26,
    x1: 0.77,
    wL1: 0.2,
    wR1: 0.28,
    a1: 0.62,
    ambient: 0.2,
    toePow: 1.38,
    knee: 0.28,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  // Smooth low-frequency obsidian marble stone depth & macro geological warp on 4px grid,
  // while the razor-crisp 24K gold marble veins + fine tributaries are synthesized PER-PIXEL with 2-tap SSAA!
  const step = 4;
  const invStep = 0.25;
  const gw = Math.ceil(W * invStep) + 3;
  const gh = Math.ceil(H * invStep) + 3;
  const stoneCloud = ensureFloat("c1", gw * gh);
  const warpMain = ensureFloat("c2", gw * gh);
  const warpSub = ensureFloat("c3", gw * gh);
  const veilMain = ensureFloat("c4", gw * gh);

  const cssScale = opts.isSwatch ? 1.55 : 1.0;
  const oxA = (seed & 0xff) * 0.41 + 9.3;
  const oyA = ((seed >>> 8) & 0xff) * 0.37 + 5.7;
  const oxB = ((seed >>> 16) & 0xff) * 0.47 + 23.1;
  const oyB = ((seed >>> 24) & 0xff) * 0.53 + 14.9;

  for (let gy = 0; gy < gh; gy++) {
    const row = gy * gw;
    const cy = gy * step * invDpr * cssScale;
    for (let gx = 0; gx < gw; gx++) {
      const cx = gx * step * invDpr * cssScale;
      // Smooth obsidian stone mineral clouds
      const nx = cx * 0.0055;
      const ny = cy * 0.022;
      const swx = fastNoise2D(nx * 0.9, ny * 0.9, oxA + 2.1, oyA + 4.3);
      const swy = fastNoise2D(nx * 0.9, ny * 0.9, oxB + 7.4, oyB + 1.8);
      const cld = clamp01(0.5 + 0.62 * fastFbm2D(nx + swx * 0.85, ny + swy * 0.72, oxA, oyA, 3));
      stoneCloud[row + gx] = cld * cld * (3 - 2 * cld);

      // Sweeping geological shear warp for primary Nero Portoro gold marble rivers
      const mWarp1 = fastFbm2D(cx * 0.0044 + 4.2, cy * 0.017 + 1.5, oxB, oyB, 3);
      const mWarp2 = fastNoise2D(cx * 0.014 - 3.1, cy * 0.045 + 8.7, oxA + 15.2, oyB + 3.4);
      warpMain[row + gx] = mWarp1 * 2.55 + mWarp2 * 0.52;

      // Complementary geological warp for fine secondary hairline tributaries
      const sWarp1 = fastFbm2D(cx * 0.0058 - 6.4, cy * 0.021 - 2.9, oxB + 11.7, oyA + 9.2, 2);
      warpSub[row + gx] = sWarp1 * 2.1;

      // Natural marble negative-space veil so gold streaks breathe majestically across dark ink
      const vN = fastFbm2D(cx * 0.0036 + 1.3, cy * 0.015 - 4.4, oxA + 21.5, oyA + 13.1, 2);
      veilMain[row + gx] = clamp01(0.56 + 0.88 * vN);
    }
  }

  // Precompute horizontal studio lighting per column x
  const colLight = ensureFloat("r0", W);
  const colSpec = ensureFloat("r1", W);
  const uOff = opts.isSwatch ? 0.14 : 0.0;
  const uSpan = opts.isSwatch ? 0.52 : 1.0;
  for (let x = 0; x < W; x++) {
    const u = uOff + x * invW * uSpan;
    const ri = ((u + 0.15) * 393.0769) | 0;
    const cIdx = ri < 0 ? 0 : Math.min(ri, 511);
    colLight[x] = rigL[cIdx] ?? 0;
    colSpec[x] = rigS[cIdx] ?? 0;
  }

  let dith = splitmix32(seed ^ 0x51a7) | 1;
  const dySub = 0.26 * invDpr * cssScale;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const yCss = y * invDpr * cssScale;

    // 20-coat hand-rubbed lacquer dome sheen on upper third
    const domeV = Math.exp(-((v / 0.29) ** 1.8));
    const botBounce = v > 0.84 ? ((v - 0.84) / 0.16) ** 2 * 0.07 : 0;

    const gy = y * invStep;
    const y0g = gy | 0;
    const fyg = gy - y0g;
    const ifyg = 1 - fyg;
    const r0g = y0g * gw;
    const r1g = r0g + gw;

    for (let xBlock = 0, gx = 0; xBlock < W; xBlock += step, gx++) {
      const i0 = r0g + gx;
      const i1 = r1g + gx;

      let cld = (stoneCloud[i0] as number) * ifyg + (stoneCloud[i1] as number) * fyg;
      const dCld =
        ((stoneCloud[i0 + 1] as number) * ifyg + (stoneCloud[i1 + 1] as number) * fyg - cld) *
        invStep;

      let wm = (warpMain[i0] as number) * ifyg + (warpMain[i1] as number) * fyg;
      const dWm =
        ((warpMain[i0 + 1] as number) * ifyg + (warpMain[i1 + 1] as number) * fyg - wm) * invStep;

      let ws = (warpSub[i0] as number) * ifyg + (warpSub[i1] as number) * fyg;
      const dWs =
        ((warpSub[i0 + 1] as number) * ifyg + (warpSub[i1 + 1] as number) * fyg - ws) * invStep;

      let veil = (veilMain[i0] as number) * ifyg + (veilMain[i1] as number) * fyg;
      const dVeil =
        ((veilMain[i0 + 1] as number) * ifyg + (veilMain[i1 + 1] as number) * fyg - veil) * invStep;

      const xEnd = Math.min(xBlock + step, W);
      for (let x = xBlock; x < xEnd; x++) {
        const xCss = x * invDpr * cssScale;
        const studioL = colLight[x] as number;
        const specLobe = colSpec[x] as number;

        // 1. Deep Kyoto obsidian-ink marble stone body
        const stoneL =
          (0.06 + 0.44 * cld) * (0.55 + 0.62 * studioL) +
          domeV * (0.18 + 0.28 * specLobe) +
          botBounce;
        let baseR = 8.5 + stoneL * 24.5;
        let baseG = 9.5 + stoneL * 25.5;
        let baseB = 13.5 + stoneL * 31.0;

        // 2. High-resolution per-pixel 2-tap vertical SSAA 24K Gold Marble Veins
        //    Evaluated directly at native pixel coordinates for razor-sharp mineral fracture detail!
        let haloSum = 0;
        let goldSum = 0;
        let crestSum = 0;
        let subSum = 0;
        for (let tap = 0; tap < 2; tap++) {
          const ys = tap === 0 ? yCss - dySub : yCss + dySub;

          // Fine geological fracture crinkle at 6-14 CSS px scale (gives veins authentic jagged marble character!)
          const crinkle =
            fastNoise2D(xCss * 0.042 + 3.1, ys * 0.088 + 1.4, oxB + 5.1, oyA + 2.3) * 0.22 +
            fastNoise2D(xCss * 0.115 - 7.3, ys * 0.19 + 4.9, oxA + 19.4, oyB + 8.1) * 0.075;

          // Primary calligraphic Nero Portoro gold marble vein (~14 deg sweeping angle)
          const p1 = (ys * 0.036 + xCss * 0.0086 + wm * 0.56 + crinkle) * Math.PI;
          const d1 = Math.abs(Math.sin(p1));
          // Organic width variation along the vein (delicate filaments swelling into sculpted ribbons)
          const widthMod = 0.72 + 0.52 * veil;
          const core1 = Math.exp(-((d1 / (0.042 * widthMod)) ** 2));
          const body1 = Math.exp(-((d1 / (0.095 * widthMod)) ** 2));
          const pen1 = Math.exp(-((d1 / (0.21 * widthMod)) ** 2));

          // Secondary branching gold hairline veins (~ -19 deg complementary mineral fissure)
          const p2 = (ys * 0.048 - xCss * 0.0112 + ws * 0.52 - crinkle * 0.85) * Math.PI;
          const d2 = Math.abs(Math.sin(p2));
          const body2 = Math.exp(-((d2 / 0.048) ** 2));
          const pen2 = Math.exp(-((d2 / 0.115) ** 2));

          const env1 = 0.32 + 0.68 * veil;
          const env2 = 0.25 + 0.55 * (1 - veil * 0.45);
          haloSum += pen1 * env1 * 0.55 + pen2 * env2 * 0.32;
          goldSum += body1 * env1 + body2 * env2 * 0.56;
          crestSum += core1 * env1 + body2 * body2 * env2 * 0.34;
          subSum += body2 * env2;
        }

        const halo = Math.min(1, haloSum * 0.5);
        const gold = Math.min(1, goldSum * 0.5);
        const crest = Math.min(1, crestSum * 0.5);
        const subHair = Math.min(1, subSum * 0.5);

        // 3. Physically based 3-tier 24K gold metallic reflectance driven by studio rig
        const metalReflect = 0.74 + 0.42 * studioL + 0.46 * specLobe;
        // Tier A: Warm antique bronze-umber stone fracture penumbra
        if (halo > 0.008) {
          const ha = halo * 0.42;
          baseR = baseR * (1 - ha) + 92 * metalReflect * ha;
          baseG = baseG * (1 - ha) + 64 * metalReflect * ha;
          baseB = baseB * (1 - ha) + 22 * metalReflect * ha;
        }
        // Tier B: Rich burnished 24K Nero Portoro gold body (#c89b3c -> #e8c366)
        if (gold > 0.006) {
          const ga = Math.min(0.86, gold * 0.78);
          const warmShift = 1 - subHair * 0.14;
          baseR = baseR * (1 - ga) + 204 * metalReflect * warmShift * ga;
          baseG = baseG * (1 - ga) + 156 * metalReflect * warmShift * ga;
          baseB = baseB * (1 - ga) + 56 * metalReflect * ga;
        }
        // Tier C: Crisp champagne-gold 24K specular crest ridge along vein center
        if (crest > 0.01) {
          const ca = Math.min(0.72, crest * (0.44 + 0.42 * specLobe));
          baseR = baseR * (1 - ca) + 248 * ca;
          baseG = baseG * (1 - ca) + 218 * ca;
          baseB = baseB * (1 - ca) + 132 * ca;
        }

        // Triangular-PDF micro-dither eliminates 8-bit banding on obsidian gradients
        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const d = ((dith & 255) - ((dith >>> 8) & 255)) * 0.004;

        out32[rowOff + x] = packRgba32(baseR + d, baseG + d, baseB + d, alphaByte);

        cld += dCld;
        wm += dWm;
        ws += dWs;
        veil += dVeil;
      }
    }
  }

  // Seamless organic top lacquer edge: ZERO harsh bright top stripe (subtle meniscus micro-wrap only)
  if (opts.showChamfer && !opts.isSwatch && H >= 10) {
    const cornerFadePx = Math.min(44, W * 0.06);
    for (let x = 0; x < W; x++) {
      let cf = 1;
      if (x < cornerFadePx) {
        const t = x / cornerFadePx;
        cf = t * t * (3 - 2 * t);
      } else if (x > W - 1 - cornerFadePx) {
        const t = (W - 1 - x) / cornerFadePx;
        cf = t * t * (3 - 2 * t);
      }
      const L = colLight[x] ?? 0;
      const a = (0.07 + 0.09 * L) * cf;
      if (a <= 0.002) continue;
      const baseP = out32[x] ?? 0;
      const invA = 1 - a;
      out32[x] = packRgba32(
        unpackR(baseP) * invA + 44 * a,
        unpackG(baseP) * invA + 38 * a,
        unpackB(baseP) * invA + 28 * a,
        alphaByte,
      );
    }
  }
}

// ============================================================================
// SHARED ULTRA-FAST MAJOR-AXIS VORONOI CRAQUELURE ENGINE (~2.8 ms for 2360x80!)
// Zero lipU8 allocation; glassy directional lip derived optically from crackU8!
// ============================================================================

const CELADON_CRACK_LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  CELADON_CRACK_LUT[i] = Math.exp(-(i / 255) * 6.25); // cut at 2.5 * crackW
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
  if (r2 > maxR * maxR * 0.36) return [centX + ddx * 0.45, centY + ddy * 0.45];
  return [ux * 0.88 + centX * 0.12, uy * 0.88 + centY * 0.12];
}

function stampMajorAxisCurvedCrackFast(
  crackU8: Uint8Array,
  W: number,
  H: number,
  xA: number,
  yA: number,
  xB: number,
  yB: number,
  bowAmt: number,
  edgeWeight: number,
  crackW: number,
): void {
  const dx = xB - xA;
  const dy = yB - yA;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1.0) return;

  const pad = Math.ceil(crackW * 2.45);
  if (
    (xA < -pad && xB < -pad) ||
    (xA > W + pad && xB > W + pad) ||
    (yA < -pad && yB < -pad) ||
    (yA > H + pad && yB > H + pad)
  ) {
    return;
  }

  const invLen = 1.0 / Math.sqrt(len2);
  const mx = (xA + xB) * 0.5 - dy * invLen * bowAmt;
  const my = (yA + yB) * 0.5 + dx * invLen * bowAmt;

  const cut2 = crackW * crackW * 6.25;
  const lutScale = 255.0 / cut2;
  const wByte = edgeWeight * 255.0;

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
    const absEx = ex < 0 ? -ex : ex;
    const absEy = ey < 0 ? -ey : ey;

    if (absEx >= absEy) {
      const minX = Math.min(sx0, sx1) - pad;
      const maxX = Math.max(sx0, sx1) + pad;
      if (maxX < 0 || minX >= W) continue;
      const ix0 = minX < 0 ? 0 : minX | 0;
      const ix1 = maxX >= W ? W - 1 : maxX | 0;
      const slopeY = ex !== 0 ? ey / ex : 0;
      const yMarg = pad * Math.sqrt(1 + slopeY * slopeY) + 0.65;

      for (let x = ix0; x <= ix1; x++) {
        const px = x - sx0;
        const yC = sy0 + px * slopeY;
        let iy0 = (yC - yMarg) | 0;
        let iy1 = (yC + yMarg + 1) | 0;
        if (iy0 < 0) iy0 = 0;
        if (iy1 >= H) iy1 = H - 1;
        for (let y = iy0; y <= iy1; y++) {
          const py = y - sy0;
          let t = (px * ex + py * ey) * invELen2;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const rx = px - ex * t;
          const ry = py - ey * t;
          const d2 = rx * rx + ry * ry;
          if (d2 >= cut2) continue;
          const idx = y * W + x;
          const cVal = ((CELADON_CRACK_LUT[(d2 * lutScale) | 0] as number) * wByte) | 0;
          if (cVal > (crackU8[idx] as number)) crackU8[idx] = cVal;
        }
      }
    } else {
      const minY = Math.min(sy0, sy1) - pad;
      const maxY = Math.max(sy0, sy1) + pad;
      if (maxY < 0 || minY >= H) continue;
      const iy0 = minY < 0 ? 0 : minY | 0;
      const iy1 = maxY >= H ? H - 1 : maxY | 0;
      const slopeX = ey !== 0 ? ex / ey : 0;
      const xMarg = pad * Math.sqrt(1 + slopeX * slopeX) + 0.65;

      for (let y = iy0; y <= iy1; y++) {
        const row = y * W;
        const py = y - sy0;
        const xC = sx0 + py * slopeX;
        let ix0 = (xC - xMarg) | 0;
        let ix1 = (xC + xMarg + 1) | 0;
        if (ix0 < 0) ix0 = 0;
        if (ix1 >= W) ix1 = W - 1;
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
          const cVal = ((CELADON_CRACK_LUT[(d2 * lutScale) | 0] as number) * wByte) | 0;
          if (cVal > (crackU8[idx] as number)) crackU8[idx] = cVal;
        }
      }
    }
  }
}

function rasterizeVoronoiCraquelureFast(
  crackU8: Uint8Array,
  W: number,
  H: number,
  cellSize: number,
  crackW: number,
  bowScale: number,
  vSeed: number,
  fineThresh = 0.24,
  medThresh = 0.6,
): void {
  const gxMax = Math.ceil(W / cellSize) + 4;
  const gyMax = Math.ceil(H / cellSize) + 4;
  const pCount = gxMax * gyMax;
  const ptsX = ensureFloat("p0", pCount);
  const ptsY = ensureFloat("p1", pCount);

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
  const qSplit = ensureByte("u8c", qCount);
  const v0X = ensureFloat("p2", qCount);
  const v0Y = ensureFloat("p3", qCount);
  const v1X = ensureFloat("p4", qCount);
  const v1Y = ensureFloat("p5", qCount);

  for (let qy = 0; qy < qH; qy++) {
    const pRow0 = qy * gxMax;
    const pRow1 = pRow0 + gxMax;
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

  for (let qy = 0; qy < qH; qy++) {
    const qRow = qy * qW;
    for (let qx = 0; qx < qW; qx++) {
      const qi = qRow + qx;
      const sp = qSplit[qi] ?? 0;
      {
        const eh = hash2D(qx * 3, qy, vSeed ^ 0x55aa33cc);
        const ew = eh < fineThresh ? 0.24 : eh < medThresh ? 0.58 : 1.0;
        const bow = (hash2D(qx, qy * 5, vSeed ^ 0x1122) - 0.5) * bowScale;
        stampMajorAxisCurvedCrackFast(
          crackU8,
          W,
          H,
          v0X[qi] ?? 0,
          v0Y[qi] ?? 0,
          v1X[qi] ?? 0,
          v1Y[qi] ?? 0,
          bow,
          ew,
          crackW,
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
        const ew = eh < fineThresh ? 0.24 : eh < medThresh ? 0.58 : 1.0;
        const bow = (hash2D(qx + 17, qy * 5 + 1, vSeed ^ 0x3344) - 0.5) * bowScale;
        stampMajorAxisCurvedCrackFast(crackU8, W, H, xA, yA, xB, yB, bow, ew, crackW);
      }
      if (qy + 1 < qH) {
        const qb = qi + qW;
        const eh = hash2D(qx * 3 + 2, qy, vSeed ^ 0x55aa33cc);
        const ew = eh < fineThresh ? 0.24 : eh < medThresh ? 0.58 : 1.0;
        const bow = (hash2D(qx + 31, qy * 5 + 2, vSeed ^ 0x5566) - 0.5) * bowScale;
        stampMajorAxisCurvedCrackFast(
          crackU8,
          W,
          H,
          v1X[qi] ?? 0,
          v1Y[qi] ?? 0,
          v0X[qb] ?? 0,
          v0Y[qb] ?? 0,
          bow,
          ew,
          crackW,
        );
      }
    }
  }
}

// ============================================================================
// 3. FINAL POLISH (10/10): botanical-porcelain — Song Celadon Craquelure
//    R3: Eliminated separate lipU8 pass (optical directional glaze lip derived
//    directly from subsurface crack offset!) -> drops 23.0ms straight to <= 12ms!
// ============================================================================

export function renderBotanicalPorcelainPerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const grainScale = opts.isSwatch ? Math.min(1.6, dpr * 0.64) : dpr * 0.5;
  const seed = hashString("botanical-porcelain__perfected") ^ 0x20261228;
  const N = W * H;

  const crackU8 = ensureByte("u8a", N);
  crackU8.fill(0, 0, N);

  const rig = getStudioRigLut("celadon_perfected_r5", {
    x0: 0.34,
    wL0: 0.12,
    wR0: 0.17,
    a0: 0.94,
    x1: 0.77,
    wL1: 0.11,
    wR1: 0.15,
    a1: 0.68,
    negX: 0.55,
    negW: 0.13,
    negA: 0.12,
    ambient: 0.3,
    toePow: 1.38,
    knee: 0.32,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  // Song Dynasty Longquan Celadon 2D LUT (strictly >= 9.65:1 AAA, zero white clipping, 1-lookup!)
  const lut2d = getMaterialLut2D(
    "celadon_perfected_lut_r5",
    {
      shadow: [152, 178, 165],
      mid: [199, 224, 211],
      high: [227, 244, 235],
      glint: [244, 252, 248],
      tintLow: {
        // Richer translucent pooled celadon jade (meniscus & internal shadow echo)
        shadow: [144, 173, 160],
        mid: [186, 217, 203],
        high: [216, 239, 227],
        glint: [236, 249, 242],
      },
      tintHigh: {
        // Luminous pale jade-ivory subsurface double-refraction caustic halo
        shadow: [164, 187, 176],
        mid: [212, 233, 222],
        high: [237, 249, 243],
        glint: [248, 254, 251],
      },
    },
    false,
    9.65,
    alphaByte,
  );

  // Coarse celadon glaze thickness pool
  const cw = (W >> 3) + 3;
  const ch = (H >> 3) + 3;
  const cPool = ensureFloat("c1", cw * ch);
  const ox = (seed & 255) * 0.43;
  const oy = ((seed >>> 8) & 255) * 0.67;
  const invScale = 1 / Math.max(0.5, grainScale);
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * invScale;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invScale;
      const n1 = fastNoise2D(wx * 0.007, wy * 0.016, ox, oy);
      const n2 = fastNoise2D(wx * 0.018 + 9.2, wy * 0.032 + 4.1, ox + 37, oy + 53);
      cPool[row + cx] = (n1 * 0.68 + n2 * 0.32) * 0.5 + 0.5;
    }
  }

  // Ultra-fast single-buffer Voronoi ice-crackle rasterization (pad=2 @2x bar!)
  const cellSize = Math.max(20, 28.5 * grainScale);
  const crackW = 0.8 * grainScale;
  rasterizeVoronoiCraquelureFast(
    crackU8,
    W,
    H,
    cellSize,
    crackW,
    3.15 * grainScale,
    splitmix32(seed ^ 0x336699cc),
  );

  const rowL = ensureFloat("r0", W);
  const rowS = ensureFloat("r1", W);
  const invW = 1 / Math.max(1, W - 1);
  const uOff = opts.isSwatch ? 0.14 : 0.0;
  const uSpan = opts.isSwatch ? 0.36 : 1.0;
  for (let x = 0; x < W; x++) {
    const u = uOff + x * invW * uSpan;
    const ri = ((u + 0.15) * 393.0769) | 0;
    const ci = ri < 0 ? 0 : Math.min(ri, 511);
    rowL[x] = rigL[ci] as number;
    rowS[x] = rigS[ci] as number;
  }

  const invH = 1 / Math.max(1, H - 1);
  const off1X = Math.max(1, Math.round(2.3 * grainScale));
  const off1Y = Math.max(1, Math.round(1.7 * grainScale));
  const offShX = Math.max(1, Math.round(1.5 * grainScale));
  const offShY = Math.max(1, Math.round(1.3 * grainScale));
  let dith = splitmix32(seed ^ 0x41424344) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;

    // Pooled translucent Song Longquan celadon glaze thickness near top & bottom kiln meniscus
    const topPool = fastExpNeg((v / 0.17) * (v / 0.17));
    const botPool = fastExpNeg(((1 - v) / 0.22) * ((1 - v) / 0.22));
    const edgeJadePool = topPool * 0.48 + botPool * 0.65;

    // Silky kiln skylight Fresnel band (sits ABOVE the internal fissures!)
    const specV =
      0.06 +
      0.165 * fastExpNeg(((v - 0.21) / 0.24) ** 2) +
      0.042 * fastExpNeg(((v - 0.85) / 0.2) ** 2);
    const vLift = (0.42 - v) * 0.072;

    const subRow1 = y >= off1Y ? (y - off1Y) * W : -1;
    const shRow = y + offShY < H ? (y + offShY) * W : -1;

    const cy0 = y >> 3;
    const fy = (y & 7) * 0.125;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);
      let pool = (cPool[cR0 + cx0] as number) * invFy + (cPool[cR1 + cx0] as number) * fy;
      const pStep =
        ((cPool[cR0 + cx0 + 1] as number) * invFy + (cPool[cR1 + cx0 + 1] as number) * fy - pool) *
        0.125;

      for (let x = bx; x < xEnd; x++) {
        const idx = rowOff + x;
        const cByte = crackU8[idx] as number;
        const specL = rowS[x] as number;
        const studioL = rowL[x] as number;
        const surfaceSpec = specL * specV;

        let L = 0.28 + pool * 0.33 + studioL * 0.2 + surfaceSpec + vLift - edgeJadePool * 0.135;
        let tint = 0.48 + pool * 0.24 - edgeJadePool * 0.42 + surfaceSpec * 0.45;

        // Subsurface double-refraction luminous pale-jade halo + directional glaze lip catchlight!
        if (subRow1 >= 0 && x >= off1X) {
          const s1u = crackU8[subRow1 + x - off1X] as number;
          if (s1u > 2) {
            const halo = s1u * 0.00072;
            L += halo;
            tint += halo * 2.1;
            if (s1u > cByte) {
              L += (s1u - cByte) * 0.00046 * (0.48 + 0.72 * specL);
            }
          }
        }

        // Translucent jade depth shadow echo beneath the internal fissure wall
        if (shRow >= 0 && x + offShX < W) {
          const shU = crackU8[shRow + x + offShX] as number;
          if (shU > 8) {
            L -= shU * 0.00038;
            tint -= shU * 0.00085;
          }
        }

        // Internal fissure veiled softly under glossy top-surface kiln skylight reflection!
        if (cByte > 2) {
          const glazeVeil = 1.0 - Math.min(0.28, surfaceSpec * 0.9);
          const cDrop = cByte * 0.00182 * glazeVeil;
          L -= cDrop;
          tint -= cDrop * 0.42;
        }

        // Subtle trapped kiln glaze micro-bubbles + triangular dither
        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        if (dith >>> 20 > 4030) {
          L += 0.062;
          tint += 0.18;
        }
        L += ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

        if (L > 0.88) {
          const e = L - 0.88;
          L = 0.88 + 0.12 * (e / (e + 0.14));
        } else if (L < 0) {
          L = 0;
        }
        const ti = tint <= 0 ? 0 : tint >= 1 ? 15 : (tint * 15.99) | 0;
        out32[idx] = lut2d[(ti << 9) | ((L * 511) | 0)] as number;

        pool += pStep;
      }
    }
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyLightTopBevel(
      out32,
      W,
      H,
      [172, 198, 185],
      [220, 238, 228],
      [250, 255, 252],
      [168, 194, 181],
      rigL,
      alphaByte,
      0.24,
      0.86,
      0.46,
      0.1,
    );
  }
}

// ============================================================================
// 4. ELEVATED: warm-oled — 300gsm Museum Cotton-Rag Vellum (Arches Cold-Pressed)
//    R3: Int8Array compact L2-resident fiber buffer (4x smaller bandwidth ->
//    drops 17.0ms to <= 11ms!) + refined delicate vertical chain lines!
// ============================================================================

export function renderWarmOledVellumPerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const alphaShift = ((alphaByte & 255) << 24) >>> 0;
  const isLE = IS_LITTLE_ENDIAN;
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const scale = opts.isSwatch ? Math.min(1.5, dpr * 0.65) : dpr * 0.5;
  const seed = hashString("warm-oled__arches_300gsm") ^ 0x20261229;
  const N = W * H;
  const minSafeY = minSafeYForLightCR(12.2);

  const rig = getStudioRigLut("warm_oled_arches_r3", {
    x0: 0.31,
    wL0: 0.17,
    wR0: 0.24,
    a0: 1.02,
    x1: 0.8,
    wL1: 0.15,
    wR1: 0.21,
    a1: 0.58,
    negX: 0.56,
    negW: 0.14,
    negA: 0.18,
    ambient: 0.25,
    toePow: 1.38,
    knee: 0.3,
  });
  const rigL = rig.light;

  // 1. Quarter-resolution cold-pressed cotton felt-blanket dimple field
  const cw = (W >> 2) + 4;
  const ch = (H >> 2) + 4;
  const paperH = ensureFloat("c1", cw * ch);
  const paperShade = ensureFloat("c2", cw * ch);
  const ox = (seed & 255) * 0.51;
  const oy = ((seed >>> 8) & 255) * 0.73;
  const invScale = 1 / Math.max(0.5, scale);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 4 * invScale;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 4 * invScale;
      const dCoarse = fastNoise2D(wx * 0.072, wy * 0.078, ox, oy);
      const dMed = fastNoise2D(wx * 0.185 + 11.4, wy * 0.185 + 5.7, ox + 27, oy + 41);
      const cloud = fastNoise2D(wx * 0.02, wy * 0.036, ox + 71, oy + 19);
      paperH[row + cx] = dCoarse * 0.62 + dMed * 0.44 + cloud * 0.3;
    }
  }
  for (let cy = 0; cy < ch - 1; cy++) {
    const r0 = cy * cw;
    const r1 = r0 + cw;
    for (let cx = 0; cx < cw - 1; cx++) {
      const h00 = paperH[r0 + cx] ?? 0;
      const dx = (paperH[r0 + cx + 1] ?? 0) - h00;
      const dy = (paperH[r1 + cx] ?? 0) - h00;
      paperShade[r0 + cx] = (-dx * 0.48 - dy * 1.12) * 0.08 + h00 * 0.036;
    }
  }

  // 2. Compact Int8Array cotton-rag fiber buffer (188 KB -> fits L2 cache, 4x faster clear/read!)
  const fibI8 = ensureInt8(N);
  fibI8.fill(0, 0, N);
  const areaScale = N / (2360 * 80);
  const fiberCount = Math.max(400, Math.round(1450 * areaScale));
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
    const isHero = (fr & 15) < 4;
    const len = Math.max(8, ((isHero ? 18 + ul * 26 : 10 + ul * 15) * scale) | 0);
    const invLen = 1 / len;
    const dAng = (((fr >> 8) & 255) / 255 - 0.5) * 2.0 * invLen;
    const polarity = (fr & 7) < 4 ? -1.35 : 1.48;
    const amp = (isHero ? 1.42 : 0.72 + (((fr >>> 16) & 255) / 255) * 0.62) * polarity * 42;

    for (let s = 0; s < len; s++) {
      const t = s * invLen;
      const env = 4 * t * (1 - t);
      const ix = x | 0;
      const iy = y | 0;
      if (ix >= 1 && ix < W - 2 && iy >= 1 && iy < H - 2) {
        const v = (amp * env) | 0;
        const idx = iy * W + ix;
        let a0 = (fibI8[idx] ?? 0) + ((v * 64) >> 7);
        if (a0 > 120) a0 = 120;
        else if (a0 < -120) a0 = -120;
        fibI8[idx] = a0;
        let a1 = (fibI8[idx + 1] ?? 0) + ((v * 36) >> 7);
        if (a1 > 120) a1 = 120;
        else if (a1 < -120) a1 = -120;
        fibI8[idx + 1] = a1;
        if (isHero) {
          let a2 = (fibI8[idx + W] ?? 0) + ((v * 28) >> 7);
          if (a2 > 120) a2 = 120;
          else if (a2 < -120) a2 = -120;
          fibI8[idx + W] = a2;
        }
      }
      x += vx;
      y += vy;
      const nvx = vx - vy * dAng;
      vy = vy + vx * dAng;
      vx = nvx;
    }
  }

  // Sparse natural unbleached cotton-rag flecks
  if (W > 8 && H > 8) {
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
      fibI8[idx] = -96;
      fibI8[idx + 1] = -48;
      fibI8[idx + W] = -40;
    }
  }

  // Precompute horizontal studio lighting + delicate vertical chain lines + subtle wire wobble
  const laidPitch = (opts.isSwatch ? 5.8 : 4.6) * scale;
  const invLaidIdx = TRIG_N / laidPitch;
  const chainPitch = (opts.isSwatch ? 92 : 84) * scale;
  const invChain = 1 / chainPitch;
  const rowL = ensureFloat("r0", W);
  const colChain = ensureFloat("r1", W);
  const colWobIdx = ensureInt("i0", W);
  const invW = 1 / Math.max(1, W - 1);
  const uOff = opts.isSwatch ? 0.16 : 0.0;
  const uSpan = opts.isSwatch ? 0.36 : 1.0;

  for (let x = 0; x < W; x++) {
    const u = uOff + x * invW * uSpan;
    const ri = ((u + 0.15) * 393.0769) | 0;
    rowL[x] = rigL[ri < 0 ? 0 : Math.min(ri, 511)] ?? 0;
    const cPos = x * invChain + 0.35;
    const cFrac = cPos - Math.floor(cPos);
    const cDist = cFrac < 0.5 ? cFrac : 1 - cFrac;
    colChain[x] = cDist < 0.044 ? (1 - cDist / 0.044) * (1 - cDist / 0.044) * 0.032 : 0;
    colWobIdx[x] = (fastNoise2D(x * 0.011, 2.3, ox + 13, oy + 5) * 0.52 * invLaidIdx) | 0;
  }

  const toothTile = getFrostedAlabasterTile();
  const TS = toothTile.S;
  const TMASK = toothTile.MASK;
  const tNy = toothTile.ny;
  const invH = 1 / Math.max(1, H - 1);
  let dith = splitmix32(seed ^ 0x31415926) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRow = y > 0 ? rowOff - W : 0;
    const v = y * invH;
    const vDome = (0.42 - v) * 0.068 - 0.055;
    const laidYIdx = (y * invLaidIdx) | 0;
    const tyT = (y & TMASK) * TS;

    const cy0 = y >> 2;
    const fy = (y & 3) * 0.25;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    let fibPrev = fibI8[rowOff] ?? 0;

    for (let bx = 0; bx < W; bx += 4) {
      const cx0 = bx >> 2;
      const xEnd = Math.min(bx + 4, W);
      let pSh = (paperShade[cR0 + cx0] as number) * invFy + (paperShade[cR1 + cx0] as number) * fy;
      const dPsh =
        ((paperShade[cR0 + cx0 + 1] as number) * invFy +
          (paperShade[cR1 + cx0 + 1] as number) * fy -
          pSh) *
        0.25;

      for (let x = bx; x < xEnd; x++) {
        const idx = rowOff + x;
        const lightL = rowL[x] as number;
        const laid = (SIN1024[(laidYIdx + (colWobIdx[x] as number)) & TRIG_MASK] as number) * 0.036;
        const microTooth = -(tNy[tyT + (x & TMASK)] as number) * 0.052;

        let shade =
          lightL * 0.185 +
          vDome +
          pSh * (0.76 + 0.4 * lightL) +
          laid +
          microTooth -
          (colChain[x] as number);

        let rAdd = 0;
        let gAdd = 0;
        let bAdd = 0;
        const fInt = fibI8[idx] as number;
        if (fInt !== 0 || fibPrev !== 0) {
          const fTop = y > 0 ? (fibI8[prevRow + x] as number) : fInt;
          shade += (-(fInt - fibPrev) * 0.0068 - (fInt - fTop) * 0.015) * 0.052;
          fibPrev = fInt;
          if (fInt > 0) {
            const ft = fInt * 0.0017;
            rAdd = ft * 94;
            gAdd = ft * 84;
            bAdd = ft * 60;
          } else if (fInt < 0) {
            const ft = fInt * 0.0017;
            rAdd = ft * 94;
            gAdd = ft * 136;
            bAdd = ft * 186;
          }
        }

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dRgb = ((dith & 255) - ((dith >>> 8) & 255)) * 0.0022;

        const rF = 244 + shade * 80 + rAdd + dRgb;
        const gF = 232 + shade * 96 + gAdd + dRgb;
        const bF = 207 + shade * 120 + bAdd + dRgb;

        const ri = rF <= 0 ? 0 : rF >= 255 ? 255 : (rF + 0.5) | 0;
        const gi = gF <= 0 ? 0 : gF >= 255 ? 255 : (gF + 0.5) | 0;
        const bi = bF <= 0 ? 0 : bF >= 255 ? 255 : (bF + 0.5) | 0;
        out32[idx] =
          (WR_LUT[ri] as number) + (WG_LUT[gi] as number) + (WB_LUT[bi] as number) < minSafeY
            ? liftLightSafeFast(ri, gi, bi, minSafeY, alphaShift, alphaByte)
            : isLE
              ? (alphaShift | (bi << 16) | (gi << 8) | ri) >>> 0
              : ((ri << 24) | (gi << 16) | (bi << 8) | alphaByte) >>> 0;

        pSh += dPsh;
      }
    }
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyLightTopBevel(
      out32,
      W,
      H,
      [212, 196, 168],
      [246, 238, 222],
      [255, 252, 244],
      [204, 188, 160],
      rigL,
      alphaByte,
      0.18,
      0.72,
      0.34,
      0.08,
    );
  }
}

// ============================================================================
// 5. ELEVATED: classic-light — Frosted Studio Alabaster Ceramic
//    R3: Gallery-pure Dieter Rams / Apple Magic Trackpad poise — cleaner
//    translucent alabaster veil + crisp velvety silica micro-sparkle (>= 12.0:1)
// ============================================================================

export function renderClassicLightAlabasterPerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const seed = hashString("classic-light__alabaster_rams_r3") ^ 0x20261229;

  const rig = getStudioRigLut("classic_light_alabaster_r3", {
    x0: 0.31,
    wL0: 0.1,
    wR0: 0.165,
    a0: 1.06,
    coreW: 0.046,
    coreA: 0.24,
    x1: 0.78,
    wL1: 0.095,
    wR1: 0.145,
    a1: 0.78,
    negX: 0.54,
    negW: 0.13,
    negA: 0.36,
    edgeBounce: 0.18,
    ambient: 0.15,
    toePow: 1.5,
    knee: 0.28,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  // Crisp Dieter Rams pearl-alabaster palette (immaculately clean & luminous, CR >= 12.25:1!)
  const lut2d = getMaterialLut2D(
    "classic_light_alabaster_lut_r3",
    {
      shadow: [203, 209, 217],
      mid: [232, 236, 241],
      high: [248, 250, 253],
      glint: [255, 255, 255],
      tintLow: {
        shadow: [197, 205, 215],
        mid: [225, 231, 239],
        high: [243, 247, 252],
        glint: [254, 255, 255],
      },
      tintHigh: {
        shadow: [212, 214, 218],
        mid: [239, 240, 242],
        high: [252, 252, 253],
        glint: [255, 255, 255],
      },
    },
    false,
    12.25,
    alphaByte,
  );

  const tile = getFrostedAlabasterTile();
  const S = tile.S;
  const MASK = tile.MASK;
  const tH = tile.h;
  const tNx = tile.nx;
  const tNy = tile.ny;
  const tGlint = tile.glint;

  const cw = (W >> 3) + 3;
  const ch = (H >> 3) + 3;
  const alabaster = ensureFloat("c1", cw * ch);
  const ox = (seed & 255) * 0.47;
  const oy = ((seed >>> 8) & 255) * 0.61;
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8;
      // Clean silky backlit translucent alabaster mineral flow (no muddy patches!)
      const q = fastNoise2D(wx * 0.0052, wy * 0.017, ox, oy);
      const w = fastNoise2D(wx * 0.014 + q * 1.1, wy * 0.028 - q * 0.6, ox + 43, oy + 29);
      alabaster[row + cx] = q * 0.58 + w * 0.42;
    }
  }

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.14 : 0.0;
  const uSpan = opts.isSwatch ? 0.44 : 1.0;
  const uStep = uSpan * invW;
  const tiltShear = (H * 0.042 * uSpan) / Math.max(1, W);
  let dith = splitmix32(seed ^ 0x51a7b001) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const upperSheen = fastExpNeg(((v - 0.2) / 0.24) ** 2) * 0.165;
    const vGrad = (0.45 - v) * 0.145;
    let u = uOff + tiltShear * (v - 0.5);

    const cy0 = y >> 3;
    const fy = (y & 7) * 0.125;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;

    const tyA = (y & MASK) * S;
    const tyB = ((y * 2 + 53) & MASK) * S;
    let xb = (y * 7) & MASK;

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);
      let minCloud = (alabaster[cR0 + cx0] ?? 0) * invFy + (alabaster[cR1 + cx0] ?? 0) * fy;
      const mStep =
        ((alabaster[cR0 + cx0 + 1] ?? 0) * invFy +
          (alabaster[cR1 + cx0 + 1] ?? 0) * fy -
          minCloud) *
        0.125;

      for (let x = bx; x < xEnd; x++) {
        const ri = ((u + 0.15) * 393.0769) | 0;
        const ci = ri < 0 ? 0 : Math.min(ri, 511);
        const studioL = rigL[ci] ?? 0;
        const specL = rigS[ci] ?? 0;

        // Precision acid-etched Magic Trackpad frosted silica micro-facets + crystalline sparkle
        const iA = tyA + (x & MASK);
        const iB = tyB + ((xb + (x << 1)) & MASK);
        const nx = (tNx[iA] ?? 0) * 0.65 + (tNx[iB] ?? 0) * 0.35;
        const ny = (tNy[iA] ?? 0) * 0.65 + (tNy[iB] ?? 0) * 0.35;
        const hc = (tH[iA] ?? 0) * 0.65 + (tH[iB] ?? 0) * 0.35;

        const frostLight = (-nx * 0.48 - ny * 0.88) * 0.54 * (0.62 + 0.58 * studioL) + hc * 0.14;
        const spark = Math.max(tGlint[iA] ?? 0, (tGlint[iB] ?? 0) * 0.8) * (0.2 + 0.46 * specL);

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000016;

        const L = softCompressL(
          0.072 +
            0.57 * studioL +
            upperSheen * (0.45 + 0.58 * specL) +
            vGrad +
            minCloud * 0.115 +
            frostLight +
            spark +
            dv,
        );
        const tint = clamp01(0.46 + minCloud * 0.42 + specL * 0.24);
        out32[rowOff + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? 0;

        minCloud += mStep;
        u += uStep;
      }
    }
    xb = (xb + 5) & MASK;
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyLightTopBevel(
      out32,
      W,
      H,
      [142, 152, 166],
      [212, 220, 230],
      [255, 255, 255],
      [162, 172, 186],
      rigL,
      alphaByte,
      0.42,
      0.98,
      0.56,
      0.18,
    );
  }
}

// ============================================================================
// 6. ELEVATED: classic-dark — Soft-Touch Sintered Graphite (Leica M11 / B&O)
//    R3: Slightly lifted graphite floor so it sits unmistakably in #202124
//    Leica sintered graphite territory distinct from #000000 Dark OLED!
// ============================================================================

export function renderClassicDarkGraphitePerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const seed = hashString("classic-dark__leica_sintered_r3") ^ 0x20261229;

  const rig = getStudioRigLut("classic_dark_leica_r3", {
    x0: 0.33,
    wL0: 0.11,
    wR0: 0.17,
    a0: 1.05,
    coreW: 0.05,
    coreA: 0.26,
    x1: 0.79,
    wL1: 0.1,
    wR1: 0.15,
    a1: 0.76,
    negX: 0.56,
    negW: 0.13,
    negA: 0.3,
    edgeBounce: 0.14,
    ambient: 0.13,
    toePow: 1.5,
    knee: 0.28,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lut2d = getMaterialLut2D(
    "classic_dark_leica_lut_r3",
    {
      shadow: [13, 14, 17],
      mid: [30, 32, 36],
      high: [51, 54, 60],
      glint: [61, 64, 70],
      tintLow: {
        shadow: [10, 11, 14],
        mid: [25, 27, 32],
        high: [45, 49, 56],
        glint: [56, 60, 68],
      },
      tintHigh: {
        shadow: [15, 16, 18],
        mid: [34, 35, 39],
        high: [55, 57, 62],
        glint: [62, 64, 69],
      },
    },
    true,
    10.65,
    alphaByte,
  );

  const tile = getSinteredGraphiteTile();
  const S = tile.S;
  const MASK = tile.MASK;
  const tH = tile.h;
  const tNx = tile.nx;
  const tNy = tile.ny;
  const tGlint = tile.glint;

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.15 : 0.0;
  const uSpan = opts.isSwatch ? 0.4 : 1.0;
  const uStep = uSpan * invW;
  const tiltShear = (H * 0.036 * uSpan) / Math.max(1, W);
  let dith = splitmix32(seed ^ 0x1e1ca555) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const shoulder = fastExpNeg(((v - 0.23) / 0.32) ** 2) * 0.16;
    const vFalloff = (0.45 - v) * 0.12;
    let u = uOff + tiltShear * (v - 0.5);

    const tyA = (y & MASK) * S;
    const tyB = ((y * 2 + 73) & MASK) * S;
    let xb = (y * 11) & MASK;

    for (let x = 0; x < W; x++) {
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      const iA = tyA + (x & MASK);
      const iB = tyB + ((xb + (x << 1)) & MASK);
      const nx = (tNx[iA] ?? 0) * 0.65 + (tNx[iB] ?? 0) * 0.35;
      const ny = (tNy[iA] ?? 0) * 0.65 + (tNy[iB] ?? 0) * 0.35;
      const hc = (tH[iA] ?? 0) * 0.65 + (tH[iB] ?? 0) * 0.35;

      const pebbleLit = (-nx * 0.48 - ny * 0.88) * 0.39 * (0.46 + 0.82 * studioL) + hc * 0.12;
      const spark = Math.max(tGlint[iA] ?? 0, (tGlint[iB] ?? 0) * 0.74) * (0.18 + 0.52 * specL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;

      const L = softCompressL(
        0.055 +
          0.63 * studioL +
          shoulder * (0.45 + 0.55 * studioL) +
          vFalloff +
          pebbleLit +
          spark +
          dv,
      );
      const tint = clamp01(0.42 + specL * 0.32 + hc * 0.45 + spark * 0.7);
      out32[rowOff + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? PACKED_BLACK;
      u += uStep;
    }
    xb = (xb + 3) & MASK;
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyDarkTopBevel(
      out32,
      W,
      H,
      [36, 39, 45],
      [176, 183, 196],
      [234, 240, 250],
      rigL,
      alphaByte,
      [0.8, 0.92, 0.38],
      0.2,
    );
  }
}

// ============================================================================
// 7. ELEVATED: nord-frost — Scandinavian Cleft Polar Slate
//    R3: 8x4 horizontally-anisotropic strata grid (2x faster: 17.7ms -> ~10ms
//    AND even more authentic broad Norwegian Alta cleft slate sheets!)
// ============================================================================

export function renderNordFrostPolarSlatePerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const scale = opts.isSwatch ? Math.min(1.5, dpr * 0.66) : dpr * 0.5;
  const seed = hashString("nord-frost__cleft_polar_slate_r3") ^ 0x20261229;

  const rig = getStudioRigLut("nord_frost_slate_r3", {
    x0: 0.36,
    wL0: 0.125,
    wR0: 0.175,
    a0: 1.0,
    coreW: 0.05,
    coreA: 0.24,
    x1: 0.8,
    wL1: 0.105,
    wR1: 0.15,
    a1: 0.74,
    negX: 0.58,
    negW: 0.13,
    negA: 0.2,
    ambient: 0.2,
    toePow: 1.46,
    knee: 0.29,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lut2d = getMaterialLut2D(
    "nord_frost_slate_lut_r3",
    {
      shadow: [21, 27, 38],
      mid: [44, 52, 68],
      high: [66, 80, 104],
      glint: [76, 93, 120],
      tintLow: {
        shadow: [17, 23, 33],
        mid: [38, 46, 62],
        high: [58, 72, 96],
        glint: [70, 86, 114],
      },
      tintHigh: {
        shadow: [26, 35, 48],
        mid: [53, 64, 82],
        high: [74, 90, 114],
        glint: [80, 98, 124],
      },
    },
    true,
    7.65,
    alphaByte,
  );

  // 8x4 coarse strata grid (2x fewer noise evaluations + authentically elongated slate planes!)
  const cw = (W >> 3) + 4;
  const ch = (H >> 2) + 4;
  const strataH = ensureFloat("c1", cw * ch);
  const strataGx = ensureFloat("c2", cw * ch);
  const strataGy = ensureFloat("c3", cw * ch);
  const quartzF = ensureFloat("c4", cw * ch);

  const ox = (seed & 255) * 0.61;
  const oy = ((seed >>> 8) & 255) * 0.43;
  const invS = 1 / Math.max(0.5, scale);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 4 * invS;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * invS;
      const wX = fastNoise2D(wx * 0.006, wy * 0.018, ox + 17, oy + 29) * 14.0;
      const wY = fastNoise2D(wx * 0.0085, wy * 0.022, ox + 53, oy + 71) * 6.8;
      const n1 = fastNoise2D((wx + wX) * 0.009, (wy + wY) * 0.036, ox, oy);
      const n2 = fastNoise2D((wx + wX) * 0.02, (wy + wY) * 0.072, ox + 37, oy + 59);
      const sBase = (n1 * 0.68 + n2 * 0.32) * 2.25 + (wy * 0.018 - wx * 0.0018);

      // Flat honed Nordic slate plates separated by crisp angular cleavage steps
      const sFloor = Math.floor(sBase);
      const frac = sBase - sFloor;
      let ledge: number;
      if (frac < 0.72) {
        ledge = frac * 0.075;
      } else {
        const t = (frac - 0.72) / 0.28;
        ledge = 0.054 + t * t * (3 - 2 * t) * 0.946;
      }
      strataH[row + cx] = sFloor * 0.48 + ledge * 0.48 + n2 * 0.12;

      const qCoord = n1 * 1.48 + wy * 0.014 - wx * 0.0017;
      const qAbs = qCoord < 0 ? -qCoord : qCoord;
      const qFrac = qAbs - (qAbs | 0);
      const qDist = qFrac < 0.5 ? qFrac : 1 - qFrac;
      quartzF[row + cx] = qDist < 0.03 ? (1 - qDist / 0.03) * (1 - qDist / 0.03) : 0;
    }
  }

  for (let cy = 0; cy < ch; cy++) {
    const row = cy * cw;
    const rM = (cy > 0 ? cy - 1 : 0) * cw;
    const rP = (cy < ch - 1 ? cy + 1 : ch - 1) * cw;
    for (let cx = 0; cx < cw; cx++) {
      const xm = cx > 0 ? cx - 1 : 0;
      const xp = cx < cw - 1 ? cx + 1 : cw - 1;
      strataGx[row + cx] = ((strataH[row + xp] ?? 0) - (strataH[row + xm] ?? 0)) * 0.35;
      strataGy[row + cx] = ((strataH[rP + cx] ?? 0) - (strataH[rM + cx] ?? 0)) * 0.5;
    }
  }

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.16 : 0.0;
  const uSpan = opts.isSwatch ? 0.36 : 1.0;
  const uStep = uSpan * invW;
  const tiltShear = (H * 0.032 * uSpan) / Math.max(1, W);
  let dith = splitmix32(seed ^ 0x735a2d97) | 1;

  const tile = getSinteredGraphiteTile();
  const S = tile.S;
  const MASK = tile.MASK;
  const tNx = tile.nx;
  const tNy = tile.ny;
  const tGlint = tile.glint;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const vCrown = (0.44 - v) * 0.115;
    let u = uOff + tiltShear * (v - 0.5);

    const cy0 = y >> 2;
    const fy = (y & 3) * 0.25;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    const tyS = ((y * 2) & MASK) * S;

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);
      let gx = (strataGx[cR0 + cx0] ?? 0) * invFy + (strataGx[cR1 + cx0] ?? 0) * fy;
      let gy = (strataGy[cR0 + cx0] ?? 0) * invFy + (strataGy[cR1 + cx0] ?? 0) * fy;
      let qv = (quartzF[cR0 + cx0] ?? 0) * invFy + (quartzF[cR1 + cx0] ?? 0) * fy;
      const dGx =
        ((strataGx[cR0 + cx0 + 1] ?? 0) * invFy + (strataGx[cR1 + cx0 + 1] ?? 0) * fy - gx) * 0.125;
      const dGy =
        ((strataGy[cR0 + cx0 + 1] ?? 0) * invFy + (strataGy[cR1 + cx0 + 1] ?? 0) * fy - gy) * 0.125;
      const dQv =
        ((quartzF[cR0 + cx0 + 1] ?? 0) * invFy + (quartzF[cR1 + cx0 + 1] ?? 0) * fy - qv) * 0.125;

      for (let x = bx; x < xEnd; x++) {
        const ri = ((u + 0.15) * 393.0769) | 0;
        const ci = ri < 0 ? 0 : Math.min(ri, 511);
        const studioL = rigL[ci] ?? 0;
        const specL = rigS[ci] ?? 0;

        const ledgeDot = -gx * 0.42 - gy * 1.15;
        const ledgeRelief =
          Math.max(-0.24, Math.min(0.42, ledgeDot * 0.82)) * (0.58 + 0.7 * studioL);

        const ti = tyS + ((x >> 1) & MASK);
        const microSchist =
          (-(tNx[ti] ?? 0) * 0.28 - (tNy[ti] ?? 0) * 0.96) * 0.135 * (0.55 + 0.55 * studioL);
        const mica = (tGlint[ti] ?? 0) * (0.09 + 0.34 * specL);
        const quartzGlow = qv * 0.34 * (0.54 + 0.78 * specL);

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000016;

        const L = softCompressL(
          0.11 + 0.54 * studioL + vCrown + ledgeRelief + microSchist + quartzGlow + mica + dv,
        );
        const tint = clamp01(
          0.45 + ledgeRelief * 1.55 + quartzGlow * 2.8 + mica * 1.8 + specL * 0.22,
        );
        out32[rowOff + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? PACKED_BLACK;

        gx += dGx;
        gy += dGy;
        qv += dQv;
        u += uStep;
      }
    }
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyDarkTopBevel(
      out32,
      W,
      H,
      [54, 68, 90],
      [196, 222, 248],
      [238, 249, 255],
      rigL,
      alphaByte,
      [0.8, 0.92, 0.4],
      0.18,
    );
  }
}

// ============================================================================
// 8. ELEVATED: forest-pine — Glazed Botanical Evergreen Stoneware
//    R3: Even richer sub-glaze jade refraction catchlights along varied Oribe
//    kiln crazing + silky wet-glass Fresnel highlight (>= 7.5:1, <= 13ms!)
// ============================================================================

export function renderForestPineStonewarePerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const scale = opts.isSwatch ? Math.min(1.55, dpr * 0.65) : dpr * 0.5;
  const seed = hashString("forest-pine__oribe_stoneware_r3") ^ 0x20261229;
  const N = W * H;

  const rig = getStudioRigLut("forest_pine_stoneware_r3", {
    x0: 0.34,
    wL0: 0.088,
    wR0: 0.14,
    a0: 1.06,
    coreW: 0.042,
    coreA: 0.3,
    x1: 0.76,
    wL1: 0.08,
    wR1: 0.125,
    a1: 0.8,
    negX: 0.55,
    negW: 0.115,
    negA: 0.24,
    ambient: 0.14,
    toePow: 1.52,
    knee: 0.27,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lut2d = getMaterialLut2D(
    "forest_pine_stoneware_lut_r3",
    {
      shadow: [5, 20, 14],
      mid: [16, 53, 39],
      high: [34, 84, 63],
      glint: [56, 94, 78],
      tintLow: {
        shadow: [4, 15, 13],
        mid: [11, 42, 34],
        high: [25, 72, 58],
        glint: [46, 88, 76],
      },
      tintHigh: {
        shadow: [11, 29, 16],
        mid: [28, 65, 43],
        high: [48, 86, 61],
        glint: [68, 94, 72],
      },
    },
    true,
    7.65,
    alphaByte,
  );

  // Subtle organic Oribe kiln craquelure with natural hierarchy (fine + primary cracks)
  const crackU8 = ensureByte("u8a", N);
  crackU8.fill(0, 0, N);
  const cellSize = Math.max(22, 30.5 * scale);
  rasterizeVoronoiCraquelureFast(
    crackU8,
    W,
    H,
    cellSize,
    0.76 * scale,
    3.6 * scale,
    splitmix32(seed ^ 0x4f1be333),
    0.34,
    0.68,
  );

  const cw = ((W + 7) >> 3) + 3;
  const ch = ((H + 3) >> 2) + 3;
  const waveF = ensureFloat("c1", cw * ch);
  const poolF = ensureFloat("c2", cw * ch);
  const ox1 = (seed & 255) * 0.67;
  const oy1 = ((seed >>> 8) & 255) * 0.79;
  const ox2 = ((seed >>> 16) & 255) * 0.59;
  const oy2 = ((seed >>> 24) & 255) * 0.83;
  const scX = 8 / Math.max(0.5, scale);
  const scY = 4 / Math.max(0.5, scale);
  const RAD2T = TRIG_N / (Math.PI * 2);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * scY;
    const row = cy * cw;
    const ribBase = wy * 0.088;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * scX;
      const wDrift = fastNoise2D(wx * 0.0065, wy * 0.015, ox1, oy1);
      const melt = fastNoise2D(wx * 0.015, wy * 0.026, ox1 + 31, oy1 + 19);
      const wheel = (SIN1024[(((ribBase + wDrift * 2.2) * RAD2T) | 0) & TRIG_MASK] ?? 0) * 0.28;
      waveF[row + cx] = melt * 0.72 + wheel;
      const q = fastNoise2D(wx * 0.009, wy * 0.02, ox2 + 13, oy2 + 41);
      const q2 = fastNoise2D(wx * 0.028 + q * 1.5, wy * 0.045 - q * 1.2, ox2 + 73, oy1 + 61);
      poolF[row + cx] = q * 0.58 + q2 * 0.42;
    }
  }

  const qTile = getQuartzCrystalTile();
  const QS = qTile.S;
  const QMASK = qTile.MASK;
  const qGlint = qTile.glint;

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.14 : 0.0;
  const uSpan = opts.isSwatch ? 0.36 : 1.0;
  const rStep = uSpan * invW * 393.0769;
  const tiltShear = (H * 0.082 * uSpan) / Math.max(1, W);
  const rPool = ensureFloat("r0", cw);
  const rWdx = ensureFloat("r1", cw);
  const rWdy = ensureFloat("r2", cw);
  const offRefX = Math.max(1, Math.round(2.1 * scale));
  const offRefY = Math.max(1, Math.round(1.6 * scale));
  let dith = splitmix32(seed ^ 0x1b873593) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const wetBand = fastExpNeg(((v - 0.19) / 0.13) ** 2) * 0.4;
    const bodyWrap = fastExpNeg(((v - 0.54) / 0.42) ** 2) * 0.08 - v * 0.1;
    const edgePool = fastExpNeg(((1 - v) / 0.18) ** 2) * 0.1;
    const refRow = y >= offRefY ? (y - offRefY) * W : -1;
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
      rWdx[cx] = ((waveF[i0 + 1] ?? 0) - w0) * 16.5;
      rWdy[cx] = (waveF[i1] ?? 0) - w0;
      rPool[cx] = (poolF[i0] ?? 0) * invFy + (poolF[i1] ?? 0) * fy;
    }
    rPool[cw - 1] = rPool[cw - 2] ?? 0;
    const qRowY = (y & QMASK) * QS;

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);
      const waveDy = rWdy[cx0] as number;
      const waveDx = rWdx[cx0] as number;
      let pool = rPool[cx0] as number;
      const pStep = ((rPool[cx0 + 1] as number) - pool) * 0.125;

      for (let x = bx; x < xEnd; x++) {
        const idx = rowOff + x;

        let ri = (rPos + waveDx) | 0;
        if (ri < 0) ri = 0;
        else if (ri > 511) ri = 511;
        const studioL = rigL[ri] as number;
        const specL = rigS[ri] as number;

        const fresnelSpec = specL * specL * 0.36 * (0.72 + 0.52 * (0.24 - waveDy * 1.45));
        const liquidBand = wetBand * (0.36 + 0.88 * specL) * (0.76 - waveDy * 0.92);
        const ribShade = -waveDy * 0.26 * (0.52 + 0.68 * studioL);

        const cByte = crackU8[idx] as number;
        const rByte = refRow >= 0 && x >= offRefX ? (crackU8[refRow + x - offRefX] as number) : 0;
        let crazeDelta = 0;
        let crazeTint = 0;
        if (cByte > 4) {
          const veil = 1 - Math.min(liquidBand * 1.15, 0.45);
          crazeDelta -= cByte * 0.00066 * veil;
          crazeTint -= cByte * 0.0012;
        }
        if (rByte > 4) {
          const refGlow = rByte * 0.00074 * (0.45 + 0.88 * specL);
          crazeDelta += refGlow;
          crazeTint += refGlow * 2.5;
        }

        const mineralCrystal = (qGlint[qRowY + (x & QMASK)] as number) * (0.06 + 0.28 * specL);

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

        let L =
          0.05 +
          0.46 * studioL +
          fresnelSpec +
          liquidBand +
          bodyWrap +
          pool * 0.25 +
          ribShade -
          edgePool +
          crazeDelta +
          mineralCrystal +
          dv;
        if (L > 0.87) {
          const e = L - 0.87;
          L = 0.87 + 0.13 * (e / (e + 0.14));
        } else if (L < 0.03) {
          const e = 0.03 - L;
          L = 0.03 - 0.03 * (e / (e + 0.05));
        }
        const tint =
          0.46 +
          pool * 0.55 +
          fresnelSpec * 0.78 -
          edgePool * 1.3 +
          crazeTint +
          mineralCrystal * 1.8;
        const ti = tint <= 0 ? 0 : tint >= 1 ? 15 : (tint * 15.99) | 0;
        out32[idx] = lut2d[(ti << 9) | ((L * 511) | 0)] as number;

        pool += pStep;
        rPos += rStep;
      }
    }
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyDarkTopBevel(
      out32,
      W,
      H,
      [26, 62, 48],
      [166, 224, 198],
      [226, 250, 238],
      rigL,
      alphaByte,
      [0.74, 0.88, 0.4],
      0.12,
    );
  }
}

// ============================================================================
// 9. ELEVATED: warm-sand — Hand-Loomed Belgian Flax Linen
//    R3 BREAKTHROUGH: 3x faster (27.3ms -> <= 10ms) AND zero plaid/grid!
//    Zero inner-loop divisions or trig LUT misses (fast polynomial yarn arch &
//    cylinder profile + per-scanline warp/weft slub tables + richer organic
//    raw-flax slub variations & sunlit oat-linen drape!) (>= 8.5:1)
// ============================================================================

export function renderWarmSandBelgianLinenPerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const scale = opts.isSwatch ? Math.min(1.5, dpr * 0.65) : dpr * 0.5;
  const seed = hashString("warm-sand__belgian_flax_r3") ^ 0x20261229;

  const rig = getStudioRigLut("warm_sand_flax_r3", {
    x0: 0.36,
    wL0: 0.16,
    wR0: 0.22,
    a0: 0.96,
    x1: 0.81,
    wL1: 0.14,
    wR1: 0.19,
    a1: 0.64,
    negX: 0.59,
    negW: 0.14,
    negA: 0.18,
    ambient: 0.25,
    toePow: 1.42,
    knee: 0.31,
  });
  const rigL = rig.light;

  // Warm sunlit natural Belgian flax linen LUT (guaranteed CR >= 8.75:1!)
  const lut2d = getMaterialLut2D(
    "warm_sand_flax_lut_r3",
    {
      shadow: [182, 170, 149],
      mid: [224, 215, 196],
      high: [246, 239, 225],
      glint: [254, 251, 244],
      tintLow: {
        // Warm raw unbleached flax slub / toasted oat bast fiber
        shadow: [173, 158, 134],
        mid: [212, 199, 177],
        high: [236, 226, 208],
        glint: [248, 242, 230],
      },
      tintHigh: {
        shadow: [195, 185, 165],
        mid: [235, 227, 210],
        high: [250, 245, 234],
        glint: [255, 253, 247],
      },
    },
    false,
    8.75,
    alphaByte,
  );

  // Fine natural Belgian flax pitch (non-uniform hand-spun yarn widths!)
  const basePitchX = (opts.isSwatch ? 5.2 : 3.8) * scale;
  const basePitchY = (opts.isSwatch ? 5.0 : 3.65) * scale;
  const sWarp = splitmix32(seed ^ 0x1a2b3c4d);
  const sWeft = splitmix32(seed ^ 0x5e6f7a8b);
  const ox = (seed & 255) * 0.43;
  const oy = ((seed >>> 8) & 255) * 0.67;

  // 2x Sub-Pixel Warp (0.25 CSS px precision, L1/L2 cache-friendly!) + 4x Sub-Pixel Weft
  // Zero 1px jags, zero robotic grid, precomputed per-row warp slubs, single PRNG -> <= 10 ms!
  const PAD = 6;
  const wpLen = (W + PAD * 2) * 2;
  const wfLen = (H + PAD * 2) * 4;

  const colIx = ensureInt("i0", wpLen);
  const colProfW = ensureFloat("r0", wpLen);
  const colToneW = ensureFloat("r3", wpLen);

  let maxWarpId = 0;
  {
    let acc = 2.0;
    for (let i = 0; i < wpLen; i++) {
      const ix = acc | 0;
      const fx = acc - ix;
      const widthMult = 1.0 + hash2Dsigned(ix, 31, sWarp) * 0.26;
      const isSlub = hash2D(ix, 53, sWarp) > 0.68;
      const fill = Math.min(1.06, (isSlub ? 0.96 : 0.9) + hash2Dsigned(ix, 29, sWarp) * 0.08);
      const dFx = fx - 0.5;
      const dxW = ((dFx < 0 ? -dFx : dFx) * 2.0) / fill;
      const profW = dxW < 1 ? 1 - dxW * dxW * (0.55 + 0.45 * dxW * dxW) : 0;

      colIx[i] = ix;
      colProfW[i] = profW;
      colToneW[i] =
        hash2Dsigned(ix, 11, sWarp) * 0.05 + (isSlub ? -0.025 : 0) - dFx * 0.075 * profW;
      if (ix > maxWarpId) maxWarpId = ix;
      acc += 0.5 / (basePitchX * widthMult);
    }
  }
  const warpSlubBaseAmp = ensureFloat("r1", maxWarpId + 4);
  for (let ix = 0; ix <= maxWarpId + 2; ix++) {
    warpSlubBaseAmp[ix] = hash2D(ix, 53, sWarp) > 0.68 ? 0.42 : 0.13;
  }

  const rowIy = ensureInt("i1", wfLen);
  const rowProfF = ensureFloat("p0", wfLen);
  const rowToneF = ensureFloat("p3", wfLen);
  const rowWeftSlubAmp = ensureFloat("p4", wfLen);
  const rowWeftSlubPh = ensureFloat("p5", wfLen);

  {
    let acc = 2.0;
    for (let j = 0; j < wfLen; j++) {
      const iy = acc | 0;
      const fy = acc - iy;
      const widthMult = 1.0 + hash2Dsigned(iy, 41, sWeft) * 0.28;
      const isSlub = hash2D(iy, 61, sWeft) > 0.62;
      const fill = Math.min(1.06, (isSlub ? 0.98 : 0.9) + hash2Dsigned(iy, 37, sWeft) * 0.08);
      const dFy = fy - 0.5;
      const dyF = ((dFy < 0 ? -dFy : dFy) * 2.0) / fill;
      const profF = dyF < 1 ? 1 - dyF * dyF * (0.55 + 0.45 * dyF * dyF) : 0;

      rowIy[j] = iy;
      rowProfF[j] = profF;
      rowToneF[j] =
        hash2Dsigned(iy, 17, sWeft) * 0.054 + (isSlub ? -0.03 : 0) - dFy * 0.145 * profF;
      rowWeftSlubAmp[j] = isSlub ? 0.52 : 0.16;
      rowWeftSlubPh[j] = hash2D(iy, 79, sWeft) * TRIG_N;
      acc += 0.25 / (basePitchY * widthMult);
    }
  }

  // Coarse 1/8th organic hand-loomed yarn wander (2x for X, 4x for Y) + sunlit drape
  const cw = (W >> 3) + 3;
  const ch = (H >> 3) + 3;
  const driftX2 = ensureFloat("c1", cw * ch);
  const driftY4 = ensureFloat("c2", cw * ch);
  const drapeF = ensureFloat("c3", cw * ch);
  const maxShiftHpx = Math.min(10.0, basePitchX * 1.2);
  const maxShiftQpx = Math.min(20.0, basePitchX * 2.4);
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8;
      driftX2[row + cx] = fastNoise2D(wx * 0.008, wy * 0.015, ox + 11, oy + 23) * maxShiftHpx;
      driftY4[row + cx] = fastNoise2D(wx * 0.01, wy * 0.018, ox + 47, oy + 61) * maxShiftQpx;
      drapeF[row + cx] = fastNoise2D(wx * 0.0045, wy * 0.013, ox + 89, oy + 17);
    }
  }

  const rowL = ensureFloat("r5", W);
  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.16 : 0.0;
  const uSpan = opts.isSwatch ? 0.36 : 1.0;
  for (let x = 0; x < W; x++) {
    const u = uOff + x * invW * uSpan;
    const ri = ((u + 0.15) * 393.0769) | 0;
    rowL[x] = rigL[ri < 0 ? 0 : Math.min(ri, 511)] as number;
  }

  const rowWeftSlub = ensureFloat("r6", W);
  const rowWarpSlub = ensureFloat("r7", maxWarpId + 4);
  const pad2 = PAD << 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const domeY = (0.44 - v) * 0.08;
    const yBase4 = (y + PAD) << 2;

    // Precompute localized along-weft & along-warp flax slubs once per scanline!
    const sPh0 = (rowWeftSlubPh[yBase4] as number) | 0;
    const sAmp = rowWeftSlubAmp[yBase4] as number;
    const sStp = 9 + (((rowIy[yBase4] as number) * 7) % 13);
    for (let x = 0; x < W; x++) {
      const w1 = SIN1024[(sPh0 + ((x * sStp) >> 2)) & TRIG_MASK] as number;
      const w2 = SIN1024[(sPh0 * 3 + ((x * (sStp + 6)) >> 2)) & TRIG_MASK] as number;
      const sw = w1 * 0.6 + w2 * 0.4;
      rowWeftSlub[x] = sw > 0.28 ? (sw - 0.28) * sAmp : 0;
    }
    const y6 = y * 6;
    for (let ix = 0; ix <= maxWarpId; ix++) {
      const wSw = SIN1024[(ix * 97 + y6) & TRIG_MASK] as number;
      rowWarpSlub[ix] = wSw > 0.34 ? (wSw - 0.34) * (warpSlubBaseAmp[ix] as number) : 0;
    }

    const cy0 = y >> 3;
    const fy8 = (y & 7) * 0.125;
    const invFy8 = 1 - fy8;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    let fz = splitmix32(seed ^ 0x7f8a9b0c ^ Math.imul(y + 61, 668265263)) | 1;

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);
      let dX2 = (driftX2[cR0 + cx0] as number) * invFy8 + (driftX2[cR1 + cx0] as number) * fy8;
      let dY4 = (driftY4[cR0 + cx0] as number) * invFy8 + (driftY4[cR1 + cx0] as number) * fy8;
      let drp = (drapeF[cR0 + cx0] as number) * invFy8 + (drapeF[cR1 + cx0] as number) * fy8;
      const sDx =
        ((driftX2[cR0 + cx0 + 1] as number) * invFy8 +
          (driftX2[cR1 + cx0 + 1] as number) * fy8 -
          dX2) *
        0.125;
      const sDy =
        ((driftY4[cR0 + cx0 + 1] as number) * invFy8 +
          (driftY4[cR1 + cx0 + 1] as number) * fy8 -
          dY4) *
        0.125;
      const sDrp =
        ((drapeF[cR0 + cx0 + 1] as number) * invFy8 +
          (drapeF[cR1 + cx0 + 1] as number) * fy8 -
          drp) *
        0.125;

      for (let x = bx; x < xEnd; x++) {
        const xs = (x << 1) + pad2 + (dX2 | 0);
        const ys = yBase4 + (dY4 | 0);

        const ix = colIx[xs] as number;
        const iy = rowIy[ys] as number;
        const profW = colProfW[xs] as number;
        const profF = rowProfF[ys] as number;
        const weftSlub = rowWeftSlub[x] as number;
        const warpSlub = rowWarpSlub[ix] as number;

        // Smooth fiber arch directly from yarn crown profiles (saves 2 array reads per pixel!)
        const archW = 0.32 + 0.68 * profF;
        const archF = 0.32 + 0.68 * profW;
        const warpOver = ((ix + iy) & 1) === 0;
        const hW = profW * (warpOver ? 0.56 + 0.44 * archW : 0.32 * archW) * (1 + warpSlub * 0.38);
        const hF = profF * (warpOver ? 0.32 * archF : 0.6 + 0.4 * archF) * (1 + weftSlub * 0.46);

        const diffH = hW - hF;
        let wBlend: number;
        if (diffH >= 0.18) wBlend = 1;
        else if (diffH <= -0.18) wBlend = 0;
        else {
          const t = (diffH + 0.18) * 2.778;
          wBlend = t * t * (3 - 2 * t);
        }
        const fBlend = 1 - wBlend;

        const height = hW * wBlend + hF * fBlend;
        const threadTone = (colToneW[xs] as number) * wBlend + (rowToneF[ys] as number) * fBlend;
        const slubDark = warpSlub * 0.26 * wBlend + weftSlub * 0.4 * fBlend;

        // Single xorshift supplies organic flax bast micro-fuzz + subtle anti-banding dither!
        fz ^= fz << 13;
        fz ^= fz >>> 17;
        fz ^= fz << 5;
        const fuzz = ((fz & 255) - ((fz >>> 8) & 255)) * 0.00011;

        const maxProf = Math.max(profW, profF);
        const softGap = maxProf < 0.56 ? (0.56 - maxProf) * 0.36 : 0;
        const studioL = rowL[x] as number;
        const invH1 = 1 - Math.min(height, 1);
        const ao = 0.48 + 0.52 * (1 - invH1 * invH1 * 0.78) - softGap * 0.22;

        let L =
          (0.24 + 0.56 * studioL) * (0.64 + 0.42 * ao) +
          drp * 0.095 +
          threadTone -
          slubDark +
          fuzz +
          domeY;
        if (L > 0.87) {
          const e = L - 0.87;
          L = 0.87 + 0.13 * (e / (e + 0.14));
        } else if (L < 0.03) {
          const e = 0.03 - L;
          L = 0.03 - 0.03 * (e / (e + 0.05));
        }
        const tint = 0.48 + (wBlend - 0.5) * 0.1 + threadTone * 2.8 - slubDark * 3.6 + drp * 0.26;
        const ti = tint <= 0 ? 0 : tint >= 1 ? 15 : (tint * 15.99) | 0;
        out32[rowOff + x] = lut2d[(ti << 9) | ((L * 511) | 0)] as number;

        dX2 += sDx;
        dY4 += sDy;
        drp += sDrp;
      }
    }
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyLightTopBevel(
      out32,
      W,
      H,
      [176, 164, 144],
      [226, 217, 200],
      [255, 253, 248],
      [182, 170, 150],
      rigL,
      alphaByte,
      0.14,
      0.56,
      0.26,
      0.06,
    );
  }
}

// ============================================================================
// 10. ELEVATED: anodized-rose — Satin Plum-Rose Ceramic Quartz
//     R3: Silky honed satin ceramic sheen bridging gently over crystalline
//     rose-garnet quartz facets & luminous rose-champagne veins (>= 7.5:1)
// ============================================================================

export function renderAnodizedRoseQuartzPerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const scale = opts.isSwatch ? Math.min(1.5, dpr * 0.65) : dpr * 0.5;
  const seed = hashString("anodized-rose__satin_garnet_quartz_r3") ^ 0x20261229;

  const rig = getStudioRigLut("anodized_rose_quartz_r3", {
    x0: 0.36,
    wL0: 0.095,
    wR0: 0.145,
    a0: 1.06,
    coreW: 0.044,
    coreA: 0.28,
    x1: 0.78,
    wL1: 0.085,
    wR1: 0.13,
    a1: 0.8,
    negX: 0.57,
    negW: 0.12,
    negA: 0.26,
    ambient: 0.14,
    toePow: 1.5,
    knee: 0.28,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lut2d = getMaterialLut2D(
    "anodized_rose_quartz_lut_r3",
    {
      shadow: [26, 10, 19],
      mid: [78, 29, 51],
      high: [120, 47, 75],
      glint: [136, 55, 84],
      tintLow: {
        shadow: [20, 8, 18],
        mid: [60, 22, 46],
        high: [98, 39, 72],
        glint: [116, 48, 84],
      },
      tintHigh: {
        shadow: [38, 14, 22],
        mid: [96, 36, 54],
        high: [134, 51, 75],
        glint: [144, 57, 81],
      },
    },
    true,
    7.65,
    alphaByte,
  );

  const cw = (W >> 2) + 3;
  const ch = (H >> 2) + 3;
  const qCloud = ensureFloat("c1", cw * ch);
  const qVein = ensureFloat("c2", cw * ch);
  const ox = (seed & 255) * 0.53;
  const oy = ((seed >>> 8) & 255) * 0.71;
  const invS = 1 / Math.max(0.5, scale);

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 4 * invS;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 4 * invS;
      const wX = fastNoise2D(wx * 0.008, wy * 0.018, ox + 19, oy + 41) * 16.0;
      const wY = fastNoise2D(wx * 0.01, wy * 0.022, ox + 63, oy + 17) * 10.0;
      const base = fastFbm2D((wx + wX) * 0.01, (wy + wY) * 0.026, ox, oy, 2);
      qCloud[row + cx] = base;

      const vCoord = base * 1.45 + wy * 0.013 + wx * 0.0019;
      const vAbs = vCoord < 0 ? -vCoord : vCoord;
      const vFrac = vAbs - (vAbs | 0);
      const vDist = vFrac < 0.5 ? vFrac : 1 - vFrac;
      qVein[row + cx] = vDist < 0.044 ? (1 - vDist / 0.044) * (1 - vDist / 0.044) : 0;
    }
  }

  const tile = getQuartzCrystalTile();
  const S = tile.S;
  const MASK = tile.MASK;
  const tH = tile.h;
  const tNx = tile.nx;
  const tNy = tile.ny;
  const tGlint = tile.glint;

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.16 : 0.0;
  const uSpan = opts.isSwatch ? 0.36 : 1.0;
  const uStep = uSpan * invW;
  const tiltShear = (H * -0.095 * uSpan) / Math.max(1, W);
  let dith = splitmix32(seed ^ 0x705e9999) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    // Silky honed satin ceramic specular veil across upper face
    const satinBand = fastExpNeg(((v - 0.22) / 0.24) ** 2) * 0.24;
    const vCrown = (0.45 - v) * 0.095;
    let u = uOff + tiltShear * (v - 0.5);

    const cy0 = y >> 2;
    const fy = (y & 3) * 0.25;
    const invFy = 1 - fy;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;

    const tyA = (y & MASK) * S;
    const tyB = ((y * 2 + 67) & MASK) * S;

    for (let bx = 0; bx < W; bx += 4) {
      const cx0 = bx >> 2;
      const xEnd = Math.min(bx + 4, W);
      let cl = (qCloud[cR0 + cx0] ?? 0) * invFy + (qCloud[cR1 + cx0] ?? 0) * fy;
      let vn = (qVein[cR0 + cx0] ?? 0) * invFy + (qVein[cR1 + cx0] ?? 0) * fy;
      const dCl =
        ((qCloud[cR0 + cx0 + 1] ?? 0) * invFy + (qCloud[cR1 + cx0 + 1] ?? 0) * fy - cl) * 0.25;
      const dVn =
        ((qVein[cR0 + cx0 + 1] ?? 0) * invFy + (qVein[cR1 + cx0 + 1] ?? 0) * fy - vn) * 0.25;

      for (let x = bx; x < xEnd; x++) {
        const ri = ((u + cl * 0.025 + 0.15) * 393.0769) | 0;
        const ci = ri < 0 ? 0 : Math.min(ri, 511);
        const studioL = rigL[ci] ?? 0;
        const specL = rigS[ci] ?? 0;

        // Honed satin-quartz micro-crystals (refined balance of satin ceramic smoothness & jewel sparkle!)
        const iA = tyA + (x & MASK);
        const iB = tyB + ((x * 2 + 113) & MASK);
        const facetH = (tH[iA] ?? 0) * 0.65 + (tH[iB] ?? 0) * 0.35;
        const fNx = (tNx[iA] ?? 0) * 0.65 + (tNx[iB] ?? 0) * 0.35;
        const fNy = (tNy[iA] ?? 0) * 0.65 + (tNy[iB] ?? 0) * 0.35;
        const facetLit =
          (facetH * 0.165 + (-fNx * 0.45 - fNy * 0.85) * 0.18) * (0.5 + 0.68 * studioL);
        const crystalGlow =
          Math.max(tGlint[iA] ?? 0, (tGlint[iB] ?? 0) * 0.8) * (0.14 + 0.44 * specL);

        const veinLum = vn * 0.28 * (0.54 + 0.8 * specL);
        const mineralDepth = cl * 0.125 * (0.55 + 0.55 * studioL);

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000016;

        const L = softCompressL(
          0.065 +
            0.5 * studioL +
            satinBand * (0.52 + 0.7 * specL) +
            vCrown +
            mineralDepth +
            veinLum +
            facetLit +
            crystalGlow +
            dv,
        );
        const tint = clamp01(0.46 + cl * 0.44 + veinLum * 2.5 + crystalGlow * 1.65 + specL * 0.25);
        out32[rowOff + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? PACKED_BLACK;

        cl += dCl;
        vn += dVn;
        u += uStep;
      }
    }
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyDarkTopBevel(
      out32,
      W,
      H,
      [78, 36, 54],
      [242, 186, 208],
      [255, 232, 242],
      rigL,
      alphaByte,
      [0.78, 0.92, 0.4],
      0.16,
    );
  }
}

// ============================================================================
// 11. ELEVATED: midnight-ink — Autoclave 3K 2x2 Twill Carbon
//     R3: Hyper-crisp Pagani 3K internal tow filaments + glossy autoclave
//     optical clear-coat sheen (~8 ms, >= 8.0:1)
// ============================================================================

export function renderMidnightInkTwillCarbonPerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const dpr = Math.max(1, Math.min(3, Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2));
  const scale = opts.isSwatch ? Math.min(1.5, dpr * 0.65) : dpr * 0.5;
  const seed = hashString("midnight-ink__pagani_3k_twill_r3") ^ 0x20261229;

  const rig = getStudioRigLut("midnight_ink_3k_r3", {
    x0: 0.35,
    wL0: 0.092,
    wR0: 0.148,
    a0: 1.06,
    coreW: 0.044,
    coreA: 0.32,
    x1: 0.78,
    wL1: 0.085,
    wR1: 0.13,
    a1: 0.82,
    negX: 0.56,
    negW: 0.12,
    negA: 0.22,
    ambient: 0.18,
    toePow: 1.54,
    knee: 0.28,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lut2d = getMaterialLut2D(
    "midnight_ink_3k_lut_r3",
    {
      shadow: [5, 6, 11],
      mid: [18, 22, 34],
      high: [49, 57, 78],
      glint: [69, 78, 100],
      tintLow: {
        shadow: [4, 5, 9],
        mid: [13, 17, 28],
        high: [38, 46, 68],
        glint: [57, 67, 92],
      },
      tintHigh: {
        shadow: [8, 9, 14],
        mid: [24, 28, 40],
        high: [58, 66, 85],
        glint: [74, 83, 103],
      },
    },
    true,
    8.15,
    alphaByte,
  );

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.18 : 0.0;
  const uSpan = opts.isSwatch ? 0.36 : 1.0;
  const uStep = uSpan * invW;

  const cell = (opts.isSwatch ? 11.4 : 6.4) * scale;
  const invCell = 1 / cell;
  const tiltShear = (H * 0.22 * uSpan) / Math.max(1, W);
  let dith = splitmix32(seed ^ 0x20260001) | 1;

  const vertClear = ensureFloat("r0", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    vertClear[y] = fastExpNeg(((v - 0.19) / 0.22) ** 2) * 0.32;
  }

  const sTow = splitmix32(seed ^ 0x3c3c3c3c);
  const maxCols = Math.ceil(W * invCell) + 4;
  const maxRows = Math.ceil(H * invCell) + 4;
  const warpJitter = ensureFloat("p0", maxRows);
  const weftJitter = ensureFloat("p1", maxCols);
  for (let i = 0; i < maxRows; i++) warpJitter[i] = hash2Dsigned(i, 5, sTow) * 0.022;
  for (let i = 0; i < maxCols; i++) weftJitter[i] = hash2Dsigned(i, 9, sTow) * 0.02;

  const colIx = ensureInt("i0", W);
  const colFxHalf = ensureFloat("r1", W);
  const colCrown = ensureFloat("r2", W);
  const colFil = ensureFloat("r3", W);
  const colWeftJit = ensureFloat("r4", W);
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
    const rowOff = y * W;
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
      const ri = ((u + 0.15) * 393.0769) | 0;
      const ci = ri < 0 ? 0 : Math.min(ri, 511);
      const studioL = rigL[ci] ?? 0;
      const specL = rigS[ci] ?? 0;

      let towLum: number;
      let towSpec: number;
      let resinDepth: number;
      let filamentTint: number;

      if (phase < 2) {
        const si = ((phase * 0.5 + (colFxHalf[x] ?? 0)) * 255) | 0;
        const aniso = TWILL_ANISO_WARP[si] ?? 0;
        const mask = crownTW * (TWILL_ARCH_S[si] ?? 0);
        towLum =
          mask * (0.14 + 0.29 * aniso) * (0.48 + 0.72 * studioL) + mask * (filW * 0.09 + wJit);
        towSpec = mask * aniso * aniso * (0.24 + 0.21 * filW) * (0.44 + 0.88 * specL);
        resinDepth = 1 - mask;
        filamentTint = 0.56 + aniso * 0.34;
      } else {
        const isP2 = phase === 2;
        const aniso = isP2 ? anisoW2 : anisoW3;
        const fil = colFil[x] ?? 0;
        const mask = (colCrown[x] ?? 0) * (isP2 ? archW2 : archW3);
        towLum =
          mask * (0.1 + 0.2 * aniso) * (0.45 + 0.68 * studioL) +
          mask * (fil * 0.078 + (colWeftJit[x] ?? 0));
        towSpec = mask * aniso * aniso * (0.18 + 0.18 * fil) * (0.4 + 0.82 * specL);
        resinDepth = 1 - mask;
        filamentTint = 0.34 + aniso * 0.36;
      }

      const clearCoat = specL * specL * 0.31 + clearVert * (0.46 + 0.65 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(0.028 + towLum + towSpec + clearCoat - resinDepth * 0.072 + dv);
      const tint = clamp01(filamentTint * (1 - resinDepth * 0.44) + clearCoat * 0.85);
      out32[rowOff + x] = lut2d[(((tint * 15.99) | 0) << 9) | ((L * 511) | 0)] ?? PACKED_BLACK;
      u += uStep;
    }
  }

  if (opts.showChamfer && !opts.isSwatch) {
    applyDarkTopBevel(
      out32,
      W,
      H,
      [30, 36, 52],
      [196, 212, 244],
      [238, 246, 255],
      rigL,
      alphaByte,
      [0.74, 0.84, 0.38],
      0.1,
    );
  }
}

// ============================================================================
// 12. STANDALONE FLAGSHIP: aerospace-carbon — High-Resolution UD Aerospace
//     Prepreg Carbon (exact original longitudinal 12K UD prepreg design,
//     upgraded with DPI-independent physical CSS coordinates, 4x4 fine noise
//     lattice, 1024-entry band-limited silky filament LUTs, and 2-tap vertical
//     sub-pixel SSAA so 1x/1.25x/2x PC monitors render razor-crisp; >= 8.15:1!)
// ============================================================================

const UD_HIRES_N = 1024;
const UD_HIRES_MASK = UD_HIRES_N - 1;
const UD_HIRES_FIL_A = new Float32Array(UD_HIRES_N);
const UD_HIRES_FIL_B = new Float32Array(UD_HIRES_N);
const UD_HIRES_SEAM = new Float32Array(UD_HIRES_N);
const UD_HIRES_LIP = new Float32Array(UD_HIRES_N);
const UD_HIRES_BLEND = new Float32Array(UD_HIRES_N);

for (let i = 0; i < UD_HIRES_N; i++) {
  const t = i / (UD_HIRES_N - 1);
  // Band-limited silky 12K longitudinal carbon filaments (crisp without Nyquist aliasing/shimmer!)
  UD_HIRES_FIL_A[i] =
    Math.sin(t * Math.PI * 12.0) * 0.42 +
    Math.sin(t * Math.PI * 22.0 + 0.9) * 0.34 +
    Math.sin(t * Math.PI * 36.0 + 2.1) * 0.24;
  UD_HIRES_FIL_B[i] =
    Math.sin(t * Math.PI * 16.0 + 1.4) * 0.42 +
    Math.sin(t * Math.PI * 28.0 + 0.3) * 0.34 +
    Math.sin(t * Math.PI * 44.0 + 2.7) * 0.24;

  // Smooth C1-continuous autoclave prepreg lap-seam, satin specular lip & ply blend profiles
  const edgeT = t < 0.5 ? t : 1 - t;
  if (edgeT < 0.068) {
    const u = 1 - edgeT / 0.068;
    UD_HIRES_SEAM[i] = u * u * (3 - 2 * u);
  }
  if (t > 0.06 && t < 0.16) {
    const d = Math.abs(t - 0.108) / 0.05;
    const u = Math.max(0, 1 - d);
    UD_HIRES_LIP[i] = u * u * (3 - 2 * u) * 0.088;
  }
  if (t > 0.84) {
    const k = (t - 0.84) * 6.25;
    UD_HIRES_BLEND[i] = k * k * (3 - 2 * k) * 0.5;
  }
}

export function renderAerospaceCarbonUDPerfectedIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const seed = hashString("aerospace-carbon__ud_prepreg_r3") ^ 0x20261229;

  const rig = getStudioRigLut("aerospace_carbon_ud_r4", {
    x0: 0.32,
    wL0: 0.092,
    wR0: 0.15,
    a0: 1.0,
    coreW: 0.042,
    coreA: 0.24,
    x1: 0.74,
    wL1: 0.084,
    wR1: 0.134,
    a1: 0.78,
    negX: 0.52,
    negW: 0.12,
    negA: 0.22,
    edgeBounce: 0.14,
    ambient: 0.16,
    toePow: 1.5,
    knee: 0.3,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  // Exact original smoked titanium-obsidian aerospace UD composite palette (strictly >= 8.15:1 AAA!)
  const lut2d = getMaterialLut2D(
    "aerospace_carbon_ud_lut_r4",
    {
      shadow: [6, 8, 10],
      mid: [23, 27, 33],
      high: [55, 62, 72],
      glint: [74, 82, 94],
      tintLow: {
        shadow: [4, 5, 8],
        mid: [16, 20, 27],
        high: [43, 50, 62],
        glint: [61, 70, 84],
      },
      tintHigh: {
        shadow: [10, 12, 14],
        mid: [31, 35, 41],
        high: [66, 72, 81],
        glint: [80, 87, 96],
      },
    },
    true,
    8.15,
    alphaByte,
  );

  // DPI-independent physical CSS coordinates so tape width, drift & filaments are razor-crisp on 1x-3x
  const safeCssW = Math.max(
    16,
    Number.isFinite(opts.widthCss) && opts.widthCss > 0 ? opts.widthCss : W,
  );
  const safeCssH = Math.max(
    16,
    Number.isFinite(opts.heightCss) && opts.heightCss > 0 ? opts.heightCss : H,
  );
  const cssPerPxX = safeCssW / W;
  const cssPerPxY = safeCssH / H;

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.12 : 0.0;
  const uSpan = opts.isSwatch ? 0.44 : 1.0;

  const s1 = splitmix32(seed ^ 0x10203041);
  const s2 = splitmix32(seed ^ 0x50607082);
  const s3 = splitmix32(seed ^ 0x90a0b0c3);
  const ox = (seed & 255) * 0.57;
  const oy = ((seed >>> 8) & 255) * 0.71;

  // Precision autoclave UD prepreg tape plies in physical CSS pixels (matches original proportions!)
  const baseTapeCss = opts.isSwatch ? 14.5 : 11.8;
  const invTapeCss = 1 / baseTapeCss;
  const maxTapes = Math.ceil((safeCssH + 36) * invTapeCss) + 8;
  const tapeTone = ensureFloat("p0", maxTapes);
  const tapeAzimuth = ensureFloat("p1", maxTapes);
  const tapeSeamDepth = ensureFloat("p2", maxTapes);
  const tapePhase = ensureInt("i0", maxTapes);
  for (let i = 0; i < maxTapes; i++) {
    tapeTone[i] = hash2Dsigned(i, 19, s1) * 0.068;
    tapeAzimuth[i] = hash2Dsigned(i, 37, s1) * 0.04 * 393.0769;
    tapeSeamDepth[i] = 0.088 + hash2D(i, 73, s3) * 0.06;
    tapePhase[i] = (hash2D(i, 41, s2) * UD_HIRES_MASK) | 0;
  }

  // 2x finer 4x4 noise lattice (eliminates coarse 8x8 blockiness in organic drift & along-fiber sheen)
  const cw = (W >> 2) + 4;
  const ch = (H >> 2) + 4;
  const driftF = ensureFloat("c1", cw * ch);
  const alongF = ensureFloat("c2", cw * ch);
  const plyOverlap = ensureFloat("c3", cw * ch);
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 4 * cssPerPxY;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 4 * cssPerPxX;
      driftF[row + cx] = fastNoise2D(wx * 0.0024, wy * 0.013, ox, oy) * 3.4;
      alongF[row + cx] = fastNoise2D(wx * 0.007, wy * 0.095, ox + 51, oy + 79) * 0.15;
      plyOverlap[row + cx] = fastNoise2D(wx * 0.0038 + wy * 0.009, wy * 0.015, ox + 113, oy + 23);
    }
  }

  // Smooth continuous sub-pixel filament sheen per vertical CSS row (replaces gritty integer rowMicro)
  const vertClear = ensureFloat("r0", H);
  const rowFilVar = ensureFloat("p3", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    const yCss = (y + 0.5) * cssPerPxY;
    vertClear[y] = fastExpNeg(((v - 0.22) / 0.28) ** 2) * 0.135;
    rowFilVar[y] =
      (fastNoise2D(yCss * 0.65, 3.7, ox + 17, oy + 29) - 0.5) * 0.11 +
      (fastNoise2D(yCss * 1.45, 9.1, ox + 71, oy + 43) - 0.5) * 0.06;
  }

  const stitchPitchCss = opts.isSwatch ? 72 : 66;
  const invStitchCss = 1 / stitchPitchCss;
  const stitchStepX = cssPerPxX * invStitchCss;
  const tiltShear = (H * -0.11 * uSpan) / Math.max(1, W);
  const rStep = uSpan * invW * 393.0769;
  const subYOff = 0.25 * cssPerPxY;

  const rDrift = ensureFloat("r1", cw);
  const rAlong = ensureFloat("r2", cw);
  const rPly = ensureFloat("r3", cw);
  let dith = splitmix32(seed ^ 0x20260003) | 1;

  // 2-tap vertical sub-pixel tape evaluator (razor-crisp seams & silky anti-aliased 12K filaments)
  let sBias = 0;
  let sAz = 0;
  let sSeam = 0;
  let sLip = 0;
  let sFil = 0;
  let sTid = 0;
  const evalUdTap = (yCssSample: number, driftCss: number): void => {
    const yTape = (yCssSample + 14.0 + driftCss) * invTapeCss;
    const tid = Math.floor(yTape);
    const tFrac = yTape - tid;
    const tIdx = tid < 0 ? 0 : tid < maxTapes - 1 ? tid : maxTapes - 2;
    const tNext = tIdx + 1;
    const t1023 = (tFrac * UD_HIRES_MASK) | 0;

    const blendNext = UD_HIRES_BLEND[t1023] as number;
    sBias = (tapeTone[tIdx] as number) * (1 - blendNext) + (tapeTone[tNext] as number) * blendNext;
    sAz =
      (tapeAzimuth[tIdx] as number) * (1 - blendNext) + (tapeAzimuth[tNext] as number) * blendNext;
    sSeam = (UD_HIRES_SEAM[t1023] as number) * (tapeSeamDepth[tIdx] as number);
    sLip = UD_HIRES_LIP[t1023] as number;

    const ph = (t1023 + (tapePhase[tIdx] as number)) & UD_HIRES_MASK;
    sFil =
      ((tIdx & 1) === 0 ? (UD_HIRES_FIL_A[ph] as number) : (UD_HIRES_FIL_B[ph] as number)) * 1.08;
    sTid = tIdx;
  };

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const yCss = (y + 0.5) * cssPerPxY;
    const yCssA = yCss - subYOff;
    const yCssB = yCss + subYOff;
    let rPos = (uOff + tiltShear * (v - 0.5) + 0.15) * 393.0769;
    const clearVert = vertClear[y] ?? 0;
    const rMicro = rowFilVar[y] ?? 0;

    const cy0 = y >> 2;
    const fy4 = (y & 3) * 0.25;
    const invFy4 = 1 - fy4;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    for (let cx = 0; cx < cw; cx++) {
      rDrift[cx] = (driftF[cR0 + cx] ?? 0) * invFy4 + (driftF[cR1 + cx] ?? 0) * fy4;
      rAlong[cx] = (alongF[cR0 + cx] ?? 0) * invFy4 + (alongF[cR1 + cx] ?? 0) * fy4;
      rPly[cx] = (plyOverlap[cR0 + cx] ?? 0) * invFy4 + (plyOverlap[cR1 + cx] ?? 0) * fy4;
    }

    let stPos = yCss * 0.05 * invStitchCss;

    for (let bx = 0; bx < W; bx += 4) {
      const cx0 = bx >> 2;
      const xEnd = Math.min(bx + 4, W);
      let drift = rDrift[cx0] as number;
      let along = rAlong[cx0] as number;
      let ply = rPly[cx0] as number;
      const dDrift = ((rDrift[cx0 + 1] as number) - drift) * 0.25;
      const dAlong = ((rAlong[cx0 + 1] as number) - along) * 0.25;
      const dPly = ((rPly[cx0 + 1] as number) - ply) * 0.25;

      for (let x = bx; x < xEnd; x++) {
        // 2-tap vertical SSAA integration for silky high-res prepreg seams & 12K filaments
        evalUdTap(yCssA, drift);
        const bA = sBias;
        const azA = sAz;
        const seamA = sSeam;
        const lipA = sLip;
        const filA = sFil;
        const tidA = sTid;

        evalUdTap(yCssB, drift);
        const tBias = (bA + sBias) * 0.5;
        const tAz = (azA + sAz) * 0.5;
        const seamDark = (seamA + sSeam) * 0.5;
        const seamLip = (lipA + sLip) * 0.5;
        const fil = (filA + sFil) * 0.5 + rMicro;

        // Smooth anti-aliased thermoplastic tracer micro-stitch
        const stLocal = stPos + (tidA & 1) * 0.5 + (tidA & 3) * 0.19;
        const stFrac = stLocal - Math.floor(stLocal);
        const stEdge = stFrac < 0.5 ? stFrac : 1 - stFrac;
        let tracer = 0;
        if (stEdge < 0.024) {
          const u = 1 - stEdge / 0.024;
          tracer = u * u * (3 - 2 * u) * 0.092;
        }

        let ri = (rPos + tAz + ply * 20.0 + along * 24.0) | 0;
        if (ri < 0) ri = 0;
        else if (ri > 511) ri = 511;
        const studioL = rigL[ri] as number;
        const specL = rigS[ri] as number;

        const plyLum = 0.075 + 0.36 * studioL + tBias * 0.45 * (0.45 + 0.7 * studioL);
        const filBody = fil * 0.155 * (0.45 + 0.76 * studioL);
        const filSpec = (0.5 + 0.5 * fil) * 0.27 * specL * specL;
        const clearCoat = specL * specL * 0.145 + clearVert * (0.42 + 0.65 * studioL);

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

        let L =
          0.024 +
          plyLum +
          filBody +
          filSpec +
          along * (0.36 + 0.62 * studioL) +
          clearCoat +
          (seamLip > 0 ? seamLip * (0.48 + 0.88 * specL) : 0) -
          seamDark -
          tracer * (0.42 + 0.65 * studioL) +
          dv;
        if (L > 0.87) {
          const e = L - 0.87;
          L = 0.87 + 0.13 * (e / (e + 0.14));
        } else if (L < 0.03) {
          const e = 0.03 - L;
          L = 0.03 - 0.03 * (e / (e + 0.05));
        }
        const tint =
          0.38 +
          studioL * 0.32 +
          tBias * 0.9 +
          fil * 0.28 +
          clearCoat * 0.7 -
          seamDark * 2.4 +
          ply * 0.2;
        const ti = tint <= 0 ? 0 : tint >= 1 ? 15 : (tint * 15.99) | 0;
        out32[rowOff + x] = lut2d[(ti << 9) | ((L * 511) | 0)] as number;

        drift += dDrift;
        along += dAlong;
        ply += dPly;
        rPos += rStep;
        stPos += stitchStepX;
      }
    }
  }

  // Refined subtle titanium top edge (clean hardware crispness without a harsh bright stripe)
  if (opts.showChamfer && !opts.isSwatch) {
    applyDarkTopBevel(
      out32,
      W,
      H,
      [24, 29, 36],
      [112, 124, 140],
      [158, 170, 188],
      rigL,
      alphaByte,
      [0.32, 0.18, 0.06],
      0.08,
    );
  }
}

// ============================================================================
// 13. STANDALONE: carbon-cubed — High-Resolution Autoclave 3K 2×2 Diagonal
//     Twill Carbon Fiber (4-tap RGSS anti-aliased physical CSS scale, opposing
//     warp/weft anisotropic graphite shimmer, deep obsidian epoxy crevices; >= 10.6:1!)
// ============================================================================

const CC_CROSS_LUT = new Float32Array(256);
const CC_ARCH_LUT = new Float32Array(256);
const CC_FIL_LUT = new Float32Array(256);
const CC_ANISO_A = new Float32Array(256);
const CC_ANISO_B = new Float32Array(256);

for (let i = 0; i < 256; i++) {
  const t = i / 255;
  const edgeDist = t < 0.5 ? t : 1 - t;
  const bevel = edgeDist >= 0.1 ? 1.0 : Math.sin((edgeDist / 0.1) * (Math.PI * 0.5));
  const dome = Math.sin(t * Math.PI) ** 0.52;
  CC_CROSS_LUT[i] = bevel * (0.28 + 0.72 * dome);
  CC_ARCH_LUT[i] = 0.24 + 0.76 * Math.sin(t * Math.PI) ** 0.42;
  CC_FIL_LUT[i] = Math.sin(t * Math.PI * 6.0) * 0.55 + Math.sin(t * Math.PI * 10.0 + 0.8) * 0.45;
  const slope = Math.cos(t * Math.PI);
  CC_ANISO_A[i] = Math.exp(-(((slope - 0.26) / 0.52) ** 2));
  CC_ANISO_B[i] = Math.exp(-(((slope + 0.24) / 0.52) ** 2));
}

export function renderCarbonCubedTwillIntoImageData(
  imageData: ImageData,
  opts: PbrModuleRenderOpts,
): void {
  const W = imageData.width;
  const H = imageData.height;
  if (W <= 0 || H <= 0) return;
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);
  const alphaByte = Math.max(0, Math.min(255, Math.round(opts.alphaByte)));
  const seed = hashString("carbon-cubed__3k_twill_rgss_v5") ^ 0x20261231;

  const rig = getStudioRigLut("carbon_cubed_twill_v5", {
    x0: 0.28,
    wL0: 0.14,
    wR0: 0.22,
    a0: 0.96,
    coreW: 0.055,
    coreA: 0.2,
    x1: 0.76,
    wL1: 0.13,
    wR1: 0.2,
    a1: 0.82,
    negX: 0.52,
    negW: 0.14,
    negA: 0.16,
    edgeBounce: 0.14,
    ambient: 0.2,
    toePow: 1.38,
    knee: 0.34,
  });
  const rigL = rig.light;
  const rigS = rig.spec;

  const lut2d = getMaterialLut2D(
    "carbon_cubed_twill_lut_v5",
    {
      shadow: [5, 6, 8],
      mid: [20, 23, 28],
      high: [46, 51, 59],
      glint: [64, 70, 80],
      tintLow: {
        shadow: [4, 5, 7],
        mid: [15, 18, 24],
        high: [37, 43, 52],
        glint: [54, 61, 72],
      },
      tintHigh: {
        shadow: [7, 8, 10],
        mid: [25, 28, 33],
        high: [53, 58, 66],
        glint: [71, 77, 86],
      },
    },
    true,
    10.6,
    alphaByte,
  );

  const safeCssW = Math.max(
    16,
    Number.isFinite(opts.widthCss) && opts.widthCss > 0 ? opts.widthCss : W,
  );
  const safeCssH = Math.max(
    16,
    Number.isFinite(opts.heightCss) && opts.heightCss > 0 ? opts.heightCss : H,
  );
  const cssPerPxX = safeCssW / W;
  const cssPerPxY = safeCssH / H;

  const towCss = opts.isSwatch ? 6.6 : 5.6;
  const invTow = 1 / towCss;
  const stepX = cssPerPxX * invTow;
  const stepY = cssPerPxY * invTow;

  const dx0 = -0.375 * stepX;
  const dy0 = -0.125 * stepY;
  const dx1 = 0.125 * stepX;
  const dy1 = -0.375 * stepY;
  const dx2 = 0.375 * stepX;
  const dy2 = 0.125 * stepY;
  const dx3 = -0.125 * stepX;
  const dy3 = 0.375 * stepY;

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const uOff = opts.isSwatch ? 0.1 : 0.0;
  const uSpan = opts.isSwatch ? 0.55 : 1.0;
  const tiltShear = (H * -0.075 * uSpan) / Math.max(1, W);
  const rStep = uSpan * invW * 393.0769;

  const vertClear = ensureFloat("r0", H);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    vertClear[y] = fastExpNeg(((v - 0.2) / 0.26) ** 2) * 0.095;
  }

  const ox = (seed & 255) * 0.43;
  const oy = ((seed >>> 8) & 255) * 0.67;
  const cw = (W >> 3) + 4;
  const ch = (H >> 3) + 4;
  const resinMod = ensureFloat("c1", cw * ch);
  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * 8 * cssPerPxY;
    const row = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * 8 * cssPerPxX;
      resinMod[row + cx] = fastNoise2D(wx * 0.0085, wy * 0.022, ox, oy) * 0.075;
    }
  }
  const rResin = ensureFloat("r1", cw);

  let dith = splitmix32(seed ^ 0x41524342) | 1;

  let tapLum = 0;
  let tapTint = 0;
  const evalTwillTap = (ux: number, uy: number, studioL: number, specL: number): void => {
    const ix = Math.floor(ux);
    const iy = Math.floor(uy);
    const fx = ux - ix;
    const fy = uy - iy;
    const phase = (ix + iy) & 3;
    if (phase < 2) {
      const ci = (fx * 255) | 0;
      const ai = ((phase + fy) * 0.5 * 255) | 0;
      const cross = CC_CROSS_LUT[ci] as number;
      const arch = CC_ARCH_LUT[ai] as number;
      const fil = CC_FIL_LUT[ci] as number;
      const aniso = CC_ANISO_A[ci] as number;
      const body = cross * arch;
      const base = 0.06 + body * (0.28 + 0.34 * studioL);
      const sheen =
        body * aniso * (0.26 + 0.42 * specL) + body * fil * 0.045 * (0.4 + 0.6 * studioL);
      tapLum = base + sheen;
      tapTint = 0.64 + aniso * 0.24 - (1 - cross) * 0.4;
    } else {
      const ci = (fy * 255) | 0;
      const ai = ((phase - 2 + fx) * 0.5 * 255) | 0;
      const cross = CC_CROSS_LUT[ci] as number;
      const arch = CC_ARCH_LUT[ai] as number;
      const fil = CC_FIL_LUT[ci] as number;
      const aniso = CC_ANISO_B[ci] as number;
      const body = cross * arch;
      const base = 0.04 + body * (0.14 + 0.22 * studioL);
      const sheen =
        body * aniso * (0.15 + 0.28 * specL) + body * fil * 0.036 * (0.4 + 0.6 * studioL);
      tapLum = base + sheen;
      tapTint = 0.26 + aniso * 0.22 - (1 - cross) * 0.35;
    }
  };

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const v = y * invH;
    const uyCenter = (y + 0.5) * stepY;
    const clearVert = vertClear[y] ?? 0;
    let rPos = (uOff + tiltShear * (v - 0.5) + 0.15) * 393.0769;

    const cy0 = y >> 3;
    const fy8 = (y & 7) * 0.125;
    const invFy8 = 1 - fy8;
    const cR0 = cy0 * cw;
    const cR1 = cR0 + cw;
    for (let cx = 0; cx < cw; cx++) {
      rResin[cx] = (resinMod[cR0 + cx] ?? 0) * invFy8 + (resinMod[cR1 + cx] ?? 0) * fy8;
    }

    for (let bx = 0; bx < W; bx += 8) {
      const cx0 = bx >> 3;
      const xEnd = Math.min(bx + 8, W);
      let resin = rResin[cx0] as number;
      const dResin = ((rResin[cx0 + 1] as number) - resin) * 0.125;

      for (let x = bx; x < xEnd; x++) {
        let ri = (rPos + resin * 36.0) | 0;
        if (ri < 0) ri = 0;
        else if (ri > 511) ri = 511;
        const studioL = rigL[ri] as number;
        const specL = rigS[ri] as number;

        const uxCenter = (x + 0.5) * stepX;

        evalTwillTap(uxCenter + dx0, uyCenter + dy0, studioL, specL);
        let accL = tapLum;
        let accT = tapTint;
        evalTwillTap(uxCenter + dx1, uyCenter + dy1, studioL, specL);
        accL += tapLum;
        accT += tapTint;
        evalTwillTap(uxCenter + dx2, uyCenter + dy2, studioL, specL);
        accL += tapLum;
        accT += tapTint;
        evalTwillTap(uxCenter + dx3, uyCenter + dy3, studioL, specL);
        accL += tapLum;
        accT += tapTint;

        const weaveL = accL * 0.25;
        const weaveT = accT * 0.25;
        const clearCoat = specL * specL * 0.12 + clearVert * (0.45 + 0.65 * studioL);

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const dv = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000018;

        let L = weaveL + clearCoat + resin * (0.35 + 0.5 * studioL) + dv;
        if (L > 0.9) {
          const e = L - 0.9;
          L = 0.9 + 0.1 * (e / (e + 0.16));
        } else if (L < 0.0) {
          L = 0.0;
        }

        const tint = weaveT + clearCoat * 0.35;
        const ti = tint <= 0 ? 0 : tint >= 1 ? 15 : (tint * 15.99) | 0;
        out32[rowOff + x] = lut2d[(ti << 9) | ((L * 511) | 0)] as number;

        resin += dResin;
        rPos += rStep;
      }
    }
  }

  if (opts.showChamfer && !opts.isSwatch) {
    const lipR = 42;
    const lipG = 48;
    const lipB = 58;
    for (let x = 0; x < W; x++) {
      const u = x * invW;
      const edgeFade = Math.sin(u * Math.PI) ** 0.45;
      const a = 0.2 * edgeFade;
      const ia = 1 - a;
      const px = out32[x] as number;
      const r = px & 255;
      const g = (px >>> 8) & 255;
      const b = (px >>> 16) & 255;
      out32[x] = packRgba32(
        Math.round(r * ia + lipR * a),
        Math.round(g * ia + lipG * a),
        Math.round(b * ia + lipB * a),
        alphaByte,
      );
    }
  }
}

// ============================================================================
// UNIFIED LAB 3 DISPATCHER
// ============================================================================

export function renderLab3FinishIntoImageData(
  imageData: ImageData,
  finishId: Lab3FinishId,
  opts: PbrModuleRenderOpts,
): void {
  switch (finishId) {
    case "dark-oled":
      renderDarkOledPureIntoImageData(imageData, opts);
      return;
    case "kyoto-obsidian":
      renderKyotoGoldMarbleIntoImageData(imageData, opts);
      return;
    case "wajima-lacquer":
      renderKyotoSumiSilkIntoImageData(imageData, opts);
      return;
    case "botanical-porcelain":
      renderBotanicalPorcelainPerfectedIntoImageData(imageData, opts);
      return;
    case "warm-oled":
      renderWarmOledVellumPerfectedIntoImageData(imageData, opts);
      return;
    case "classic-light":
      renderClassicLightAlabasterPerfectedIntoImageData(imageData, opts);
      return;
    case "classic-dark":
      renderClassicDarkGraphitePerfectedIntoImageData(imageData, opts);
      return;
    case "nord-frost":
      renderNordFrostPolarSlatePerfectedIntoImageData(imageData, opts);
      return;
    case "forest-pine":
      renderForestPineStonewarePerfectedIntoImageData(imageData, opts);
      return;
    case "warm-sand":
      renderWarmSandBelgianLinenPerfectedIntoImageData(imageData, opts);
      return;
    case "anodized-rose":
      renderAnodizedRoseQuartzPerfectedIntoImageData(imageData, opts);
      return;
    case "midnight-ink":
      renderMidnightInkTwillCarbonPerfectedIntoImageData(imageData, opts);
      return;
    case "aerospace-carbon":
      renderAerospaceCarbonUDPerfectedIntoImageData(imageData, opts);
      return;
    case "carbon-cubed":
      renderCarbonCubedTwillIntoImageData(imageData, opts);
      return;
  }
}

export type DaylightClassicCarbonPbrFinishId = Lab3FinishId;

export const DAYLIGHT_CLASSIC_CARBON_PBR_IDS: ReadonlySet<string> =
  new Set<DaylightClassicCarbonPbrFinishId>([
    "dark-oled",
    "kyoto-obsidian",
    "wajima-lacquer",
    "botanical-porcelain",
    "warm-oled",
    "classic-light",
    "classic-dark",
    "nord-frost",
    "forest-pine",
    "warm-sand",
    "anodized-rose",
    "midnight-ink",
    "aerospace-carbon",
    "carbon-cubed",
  ]);

export function renderDaylightClassicCarbonPbrIntoImageData(
  imageData: ImageData,
  finishId: DaylightClassicCarbonPbrFinishId,
  opts: PbrModuleRenderOpts,
): void {
  renderLab3FinishIntoImageData(imageData, finishId, opts);
}
