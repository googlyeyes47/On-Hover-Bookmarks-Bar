/**
 * Procedural PBR Brushed-Metal Synthesizer — Hover Bar v2.0 Production Engine
 *
 * Strictly CSP-safe: pure HTML5 Canvas 2D createImageData/putImageData typed-array synthesis.
 * Pure pixel-buffer synthesis with zero external assets, zero URI images, and zero runtime code execution.
 * Deterministic seeded PRNG, O(W*H) per surface (~9.5ms @2x, 0.00ms memoized cache hit),
 * 20/20 WCAG 2.1 AAA (>= 7.0:1 across entire bar text band), converged across 7 visual lab rounds.
 */

import type { MetalFinishId, MetalProcessType, Settings } from "./types";

type RgbTuple = readonly [r: number, g: number, b: number];

export interface MetalFinishMetadata {
  readonly id: MetalFinishId;
  readonly number: number;
  readonly name: string;
  readonly tagline: string;
  readonly process: MetalProcessType;
  readonly isDark: boolean;
  readonly barHex: string;
  readonly menuHex: string;
  readonly juryRank?: 1 | 2 | 3 | 4 | 5;
  readonly juryScore: number;
  readonly roundsUsed: number;
}

export interface RenderMetalBarOptions {
  widthCss: number;
  heightCss: number;
  dpr?: number;
  glassAlpha?: number;
  customBaseHex?: string;
  showChamfer?: boolean;
}

interface StudioLightRig {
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
  readonly ambient: number;
  readonly tiltDeg: number;
}

interface MetalGrainConfig {
  readonly lFine?: number;
  readonly lMed?: number;
  readonly wFine?: number;
  readonly wMed?: number;
  readonly fineScratchCount?: number;
  readonly medScratchCount?: number;
  readonly deepScratchCount?: number;
  readonly scratchAmp?: number;
  readonly normalY?: number;
  readonly microContrast?: number;
  readonly glintGain?: number;
  readonly shimmerWeight?: number;
  readonly shimmerCrisp?: boolean;
  readonly lapCount?: number;
  readonly lapGain?: number;
  readonly bodyStrength?: number;
  readonly strataContrast?: number;
  readonly ridgeGlow?: number;
  readonly stripeWidthCss?: number;
  readonly arcContrast?: number;
  readonly arcGlint?: number;
  readonly bevelContrast?: number;
  readonly edgeRidge?: number;
  readonly angleDeg?: number;
  readonly cxFrac?: number;
  readonly cyMult?: number;
  readonly bowtiePower?: number;
  readonly bowtieDepth?: number;
  readonly hdrAmbient?: number;
  readonly anglePhase?: number;
  readonly rayBins?: number;
  readonly usePrefixFilter?: boolean;
  readonly rayContrast?: number;
  readonly macroFloor: number;
  readonly macroSpan: number;
}

interface MetalFinishConfig {
  readonly meta: MetalFinishMetadata;
  readonly textHex: string;
  readonly chamferRimRGB?: RgbTuple;
  readonly chamferRGB: RgbTuple;
  readonly chamferDarkRGB: RgbTuple;
  readonly chamferCreaseRGB?: RgbTuple;
  readonly shadowRGB: RgbTuple;
  readonly midRGB: RgbTuple;
  readonly highRGB: RgbTuple;
  readonly glintRGB: RgbTuple;
  readonly lightRig?: StudioLightRig;
  readonly grain: MetalGrainConfig;
}

interface ResolvedPalette {
  readonly mode: "light" | "dark";
  readonly textHex: string;
  readonly chamferRimRGB?: RgbTuple;
  readonly chamferRGB: RgbTuple;
  readonly chamferDarkRGB: RgbTuple;
  readonly chamferCreaseRGB?: RgbTuple;
  readonly shadowRGB: RgbTuple;
  readonly midRGB: RgbTuple;
  readonly highRGB: RgbTuple;
  readonly glintRGB: RgbTuple;
  readonly minContrastTarget: number;
}

interface RigLutPair {
  readonly light: Float32Array;
  readonly spec: Float32Array;
  readonly rig: StudioLightRig;
}

interface SunburstLutPack {
  readonly N: number;
  readonly PAD: number;
  readonly bowtie: Float32Array;
  readonly spec: Float32Array;
  readonly rayG: Float32Array;
  readonly rayD: Float32Array;
  readonly prefix2G: Float64Array | null;
}

interface DamascusLutPack {
  readonly layer: Float32Array;
  readonly ridge: Float32Array;
}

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

// ── Reusable Module-Level Typed Scratch Pool (Zero GC Churn) ────────────────

const SCRATCH_POOL = {
  hLen: 0,
  hField: new Float32Array(0),
  rowMed: new Float32Array(0),
  geomNy: new Float32Array(0),
  diagField: new Float32Array(0),
  diagLen: 0,
  coarseA: new Float32Array(0),
};

function ensureHField(size: number): Float32Array {
  if (SCRATCH_POOL.hLen < size) {
    SCRATCH_POOL.hField = new Float32Array(size);
    SCRATCH_POOL.hLen = size;
  }
  return SCRATCH_POOL.hField;
}

function ensureRowBuf(w: number): Float32Array {
  if (SCRATCH_POOL.rowMed.length < w) {
    SCRATCH_POOL.rowMed = new Float32Array(w);
  }
  return SCRATCH_POOL.rowMed;
}

function ensureColBuf(h: number): Float32Array {
  if (SCRATCH_POOL.geomNy.length < h) {
    SCRATCH_POOL.geomNy = new Float32Array(h);
  }
  return SCRATCH_POOL.geomNy;
}

function ensureDiagField(size: number): Float32Array {
  if (SCRATCH_POOL.diagLen < size) {
    SCRATCH_POOL.diagField = new Float32Array(size);
    SCRATCH_POOL.diagLen = size;
  }
  return SCRATCH_POOL.diagField;
}

function ensureCoarse(need: number): Float32Array {
  if (SCRATCH_POOL.coarseA.length < need) {
    SCRATCH_POOL.coarseA = new Float32Array(need);
  }
  return SCRATCH_POOL.coarseA;
}

// ── Deterministic Fast Hashing, PRNG & Math ─────────────────────────────────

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

function fastAtan2PosY(dy: number, dx: number): number {
  const ax = dx < 0 ? -dx : dx;
  if (ax >= dy) {
    const z = dy / (ax + 1e-9);
    const ang = z / (1 + 0.28125 * z * z);
    return dx >= 0 ? ang : Math.PI - ang;
  }
  const z = ax / (dy + 1e-9);
  const ang = Math.PI * 0.5 - z / (1 + 0.28125 * z * z);
  return dx >= 0 ? ang : Math.PI - ang;
}

function softCompressL(L: number): number {
  if (L > 0.86) {
    const e = L - 0.86;
    return 0.86 + 0.14 * (e / (e + 0.15));
  }
  if (L < 0.04) {
    const e = 0.04 - L;
    return 0.04 - 0.04 * (e / (e + 0.06));
  }
  return L;
}

function filmicSCurve(hdr: number, toePow = 1.62, knee = 0.27): number {
  const p = Math.max(0, hdr) ** toePow;
  return Math.min(1.0, (p / (p + knee)) * 1.22);
}

// ── WCAG 2.1 Colorimetry ────────────────────────────────────────────────────

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

function hexToRgb(hex: string): RgbTuple {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function srgbChannelToLin(c8: number): number {
  const c = c8 / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbChannelToLin(r) + 0.7152 * srgbChannelToLin(g) + 0.0722 * srgbChannelToLin(b);
}

// ── 20 Round-7 Converged High-End Brushed Metal Configurations ──────────────

const METAL_CONFIGS: readonly MetalFinishConfig[] = [
  // ── Family I: Architectural Silver & Aluminum (5) ──────────────────────────
  {
    meta: {
      id: "daylight-brushed-metal",
      number: 1,
      name: "Satin Silver Aluminum",
      tagline: "6061 anodized architectural satin aluminum",
      process: "linear-fine",
      isDark: false,
      barHex: "#d6dce3",
      menuHex: "#e6ebf1",
      juryRank: 5,
      juryScore: 92,
      roundsUsed: 5,
    },
    textHex: "#0d1117",
    chamferRimRGB: [146, 155, 168],
    chamferRGB: [255, 255, 255],
    chamferDarkRGB: [182, 190, 202],
    chamferCreaseRGB: [122, 132, 148],
    shadowRGB: [167, 176, 189],
    midRGB: [199, 207, 217],
    highRGB: [242, 245, 249],
    glintRGB: [254, 255, 255],
    lightRig: {
      x0: 0.38,
      wL0: 0.072,
      wR0: 0.102,
      a0: 1.0,
      coreW: 0.042,
      coreA: 0.18,
      x1: 0.78,
      wL1: 0.056,
      wR1: 0.08,
      a1: 0.72,
      ambient: 0.12,
      tiltDeg: 2.0,
    },
    grain: {
      lFine: 72,
      lMed: 225,
      wFine: 0.72,
      wMed: 0.28,
      fineScratchCount: 270,
      medScratchCount: 82,
      deepScratchCount: 42,
      scratchAmp: 1.04,
      normalY: 0.39,
      microContrast: 0.34,
      glintGain: 0.54,
      bodyStrength: 0.032,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "brushed-chrome",
      number: 2,
      name: "Brushed Stainless #4",
      tagline: "180-grit 316L architectural stainless steel",
      process: "linear-coarse",
      isDark: false,
      barHex: "#cfd5dd",
      menuHex: "#e1e6ec",
      juryScore: 84,
      roundsUsed: 4,
    },
    textHex: "#0d1117",
    chamferRimRGB: [132, 143, 158],
    chamferRGB: [255, 255, 255],
    chamferDarkRGB: [162, 172, 186],
    chamferCreaseRGB: [112, 124, 140],
    shadowRGB: [158, 169, 184],
    midRGB: [195, 204, 216],
    highRGB: [236, 241, 247],
    glintRGB: [251, 253, 255],
    lightRig: {
      x0: 0.29,
      wL0: 0.06,
      wR0: 0.092,
      a0: 1.02,
      x1: 0.66,
      wL1: 0.056,
      wR1: 0.084,
      a1: 0.9,
      ambient: 0.12,
      tiltDeg: 3.0,
    },
    grain: {
      lFine: 54,
      lMed: 215,
      wFine: 0.76,
      wMed: 0.24,
      fineScratchCount: 385,
      medScratchCount: 155,
      deepScratchCount: 98,
      scratchAmp: 1.54,
      normalY: 0.55,
      microContrast: 0.45,
      glintGain: 0.62,
      bodyStrength: 0.052,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "platinum-satin",
      number: 3,
      name: "Brushed Platinum 950",
      tagline: "Haute horlogerie silky radial sunburst platinum",
      process: "sunburst-satin",
      isDark: false,
      barHex: "#dce1e8",
      menuHex: "#ebeff4",
      juryScore: 87,
      roundsUsed: 7,
    },
    textHex: "#0d1117",
    chamferRimRGB: [144, 155, 170],
    chamferRGB: [255, 255, 255],
    chamferDarkRGB: [172, 182, 195],
    chamferCreaseRGB: [122, 134, 150],
    shadowRGB: [176, 185, 198],
    midRGB: [190, 199, 211],
    highRGB: [241, 245, 249],
    glintRGB: [254, 255, 255],
    grain: {
      cxFrac: 0.44,
      cyMult: -2.8,
      bowtiePower: 2.35,
      bowtieDepth: 0.94,
      hdrAmbient: 0.07,
      anglePhase: 0.22,
      rayBins: 2880,
      usePrefixFilter: true,
      rayContrast: 0.125,
      glintGain: 0.14,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "natural-titanium",
      number: 4,
      name: "Raw Grade-5 Titanium",
      tagline: "Ti-6Al-4V cool steel-taupe with crystalline shimmer",
      process: "bead-hairline",
      isDark: false,
      barHex: "#cbc7bf",
      menuHex: "#dedad3",
      juryRank: 1,
      juryScore: 98,
      roundsUsed: 5,
    },
    textHex: "#10100e",
    chamferRimRGB: [136, 134, 128],
    chamferRGB: [254, 252, 247],
    chamferDarkRGB: [160, 157, 150],
    chamferCreaseRGB: [116, 114, 108],
    shadowRGB: [165, 162, 156],
    midRGB: [192, 189, 182],
    highRGB: [238, 234, 225],
    glintRGB: [253, 251, 246],
    lightRig: {
      x0: 0.52,
      wL0: 0.074,
      wR0: 0.1,
      a0: 1.04,
      coreW: 0.042,
      coreA: 0.24,
      x1: 0.16,
      wL1: 0.068,
      wR1: 0.092,
      a1: 0.64,
      x2: 0.84,
      wL2: 0.058,
      wR2: 0.078,
      a2: 0.56,
      ambient: 0.14,
      tiltDeg: -2.5,
    },
    grain: {
      lFine: 66,
      lMed: 215,
      wFine: 0.74,
      wMed: 0.26,
      fineScratchCount: 285,
      medScratchCount: 78,
      deepScratchCount: 38,
      scratchAmp: 1.04,
      normalY: 0.4,
      microContrast: 0.35,
      glintGain: 0.58,
      shimmerWeight: 0.35,
      bodyStrength: 0.032,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "geneva-silver",
      number: 5,
      name: "Côtes de Genève Silver",
      tagline: "Swiss watchmaker concave ribs & curved wheel arcs",
      process: "geneva-stripes",
      isDark: false,
      barHex: "#d7dce2",
      menuHex: "#e7ebf0",
      juryScore: 74,
      roundsUsed: 4,
    },
    textHex: "#0d1117",
    chamferRimRGB: [142, 150, 164],
    chamferRGB: [255, 255, 255],
    chamferDarkRGB: [172, 180, 192],
    chamferCreaseRGB: [118, 128, 142],
    shadowRGB: [170, 179, 191],
    midRGB: [201, 209, 219],
    highRGB: [240, 244, 249],
    glintRGB: [254, 255, 255],
    lightRig: {
      x0: 0.36,
      wL0: 0.115,
      wR0: 0.155,
      a0: 0.98,
      x1: 0.8,
      wL1: 0.088,
      wR1: 0.115,
      a1: 0.72,
      ambient: 0.16,
      tiltDeg: 0,
    },
    grain: {
      stripeWidthCss: 64,
      arcContrast: 0.38,
      arcGlint: 0.42,
      bevelContrast: 0.54,
      edgeRidge: 0.3,
      macroFloor: 0.06,
      macroSpan: 0.69,
    },
  },

  // ── Family II: Dark Stealth, Gunmetal & Aerospace Alloys (5) ───────────────
  {
    meta: {
      id: "dark-brushed-metal",
      number: 6,
      name: "CNC Dark Gunmetal",
      tagline: "Machined dark gunmetal with pewter-silver sheen",
      process: "linear-gunmetal",
      isDark: true,
      barHex: "#2e343d",
      menuHex: "#252b33",
      juryScore: 88,
      roundsUsed: 5,
    },
    textHex: "#ffffff",
    chamferRGB: [224, 235, 250],
    chamferDarkRGB: [44, 52, 66],
    shadowRGB: [23, 28, 36],
    midRGB: [41, 48, 60],
    highRGB: [75, 86, 102],
    glintRGB: [81, 93, 110],
    lightRig: {
      x0: 0.33,
      wL0: 0.058,
      wR0: 0.086,
      a0: 1.02,
      coreW: 0.035,
      coreA: 0.28,
      x1: 0.74,
      wL1: 0.056,
      wR1: 0.082,
      a1: 0.8,
      ambient: 0.165,
      tiltDeg: 2.0,
    },
    grain: {
      lFine: 64,
      lMed: 215,
      wFine: 0.74,
      wMed: 0.26,
      fineScratchCount: 300,
      medScratchCount: 94,
      deepScratchCount: 56,
      scratchAmp: 1.28,
      normalY: 0.49,
      microContrast: 0.43,
      glintGain: 0.78,
      bodyStrength: 0.036,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "brushed-titanium",
      number: 7,
      name: "Space Black Titanium",
      tagline: "DLC obsidian-graphite with dark-chrome hairline sheen",
      process: "bead-hairline",
      isDark: true,
      barHex: "#22262c",
      menuHex: "#1c2026",
      juryScore: 89,
      roundsUsed: 5,
    },
    textHex: "#ffffff",
    chamferRGB: [212, 224, 242],
    chamferDarkRGB: [34, 40, 50],
    shadowRGB: [21, 25, 32],
    midRGB: [40, 46, 56],
    highRGB: [74, 83, 98],
    glintRGB: [81, 90, 106],
    lightRig: {
      x0: 0.47,
      wL0: 0.072,
      wR0: 0.1,
      a0: 1.04,
      coreW: 0.04,
      coreA: 0.28,
      x1: 0.85,
      wL1: 0.064,
      wR1: 0.088,
      a1: 0.62,
      x2: 0.16,
      wL2: 0.068,
      wR2: 0.095,
      a2: 0.46,
      ambient: 0.185,
      tiltDeg: -2.0,
    },
    grain: {
      lFine: 68,
      lMed: 220,
      wFine: 0.76,
      wMed: 0.24,
      fineScratchCount: 290,
      medScratchCount: 82,
      deepScratchCount: 44,
      scratchAmp: 1.16,
      normalY: 0.45,
      microContrast: 0.39,
      glintGain: 0.72,
      shimmerWeight: 0.3,
      bodyStrength: 0.032,
      macroFloor: 0.06,
      macroSpan: 0.73,
    },
  },
  {
    meta: {
      id: "dark-ruthenium",
      number: 8,
      name: "Smoked Ruthenium",
      tagline: "Silky smoked-platinum with ±10° hand-lapped glints",
      process: "cross-brushed",
      isDark: true,
      barHex: "#2b292c",
      menuHex: "#232125",
      juryRank: 3,
      juryScore: 95,
      roundsUsed: 5,
    },
    textHex: "#ffffff",
    chamferRGB: [224, 214, 230],
    chamferDarkRGB: [46, 41, 50],
    shadowRGB: [24, 22, 29],
    midRGB: [48, 44, 52],
    highRGB: [86, 80, 89],
    glintRGB: [94, 88, 97],
    lightRig: {
      x0: 0.61,
      wL0: 0.062,
      wR0: 0.09,
      a0: 1.06,
      coreW: 0.036,
      coreA: 0.32,
      x1: 0.22,
      wL1: 0.062,
      wR1: 0.088,
      a1: 0.72,
      ambient: 0.185,
      tiltDeg: 2.0,
    },
    grain: {
      lFine: 66,
      lMed: 215,
      wFine: 0.76,
      wMed: 0.24,
      fineScratchCount: 280,
      medScratchCount: 84,
      deepScratchCount: 44,
      scratchAmp: 1.15,
      lapCount: 115,
      lapGain: 0.38,
      normalY: 0.44,
      microContrast: 0.39,
      glintGain: 0.68,
      bodyStrength: 0.032,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "forged-damascus",
      number: 9,
      name: "Brushed Damascus Steel",
      tagline: "Acid-etched Damasteel billet strata with satin brush",
      process: "damascus-brushed",
      isDark: true,
      barHex: "#252a32",
      menuHex: "#1e232a",
      juryScore: 70,
      roundsUsed: 4,
    },
    textHex: "#ffffff",
    chamferRGB: [220, 234, 252],
    chamferDarkRGB: [38, 46, 58],
    shadowRGB: [18, 22, 30],
    midRGB: [39, 46, 58],
    highRGB: [74, 85, 102],
    glintRGB: [80, 92, 109],
    lightRig: {
      x0: 0.44,
      wL0: 0.092,
      wR0: 0.128,
      a0: 1.02,
      x1: 0.83,
      wL1: 0.068,
      wR1: 0.095,
      a1: 0.74,
      ambient: 0.16,
      tiltDeg: 2.0,
    },
    grain: {
      lFine: 58,
      lMed: 185,
      wFine: 0.78,
      wMed: 0.22,
      fineScratchCount: 185,
      medScratchCount: 48,
      deepScratchCount: 26,
      scratchAmp: 0.96,
      normalY: 0.4,
      microContrast: 0.34,
      glintGain: 0.54,
      bodyStrength: 0.028,
      strataContrast: 0.42,
      ridgeGlow: 0.28,
      macroFloor: 0.05,
      macroSpan: 0.73,
    },
  },
  {
    meta: {
      id: "black-rhodium-geneva",
      number: 10,
      name: "Black Rhodium Geneva",
      tagline: "Dark haute horlogerie concave ribs & rhodium arcs",
      process: "geneva-stripes",
      isDark: true,
      barHex: "#1e232a",
      menuHex: "#191e25",
      juryScore: 80,
      roundsUsed: 4,
    },
    textHex: "#ffffff",
    chamferRGB: [222, 235, 252],
    chamferDarkRGB: [34, 42, 54],
    shadowRGB: [16, 20, 28],
    midRGB: [36, 43, 55],
    highRGB: [72, 83, 99],
    glintRGB: [79, 90, 108],
    lightRig: {
      x0: 0.42,
      wL0: 0.108,
      wR0: 0.148,
      a0: 1.0,
      x1: 0.82,
      wL1: 0.082,
      wR1: 0.11,
      a1: 0.74,
      ambient: 0.16,
      tiltDeg: 0,
    },
    grain: {
      stripeWidthCss: 64,
      arcContrast: 0.44,
      arcGlint: 0.5,
      bevelContrast: 0.56,
      edgeRidge: 0.34,
      macroFloor: 0.06,
      macroSpan: 0.68,
    },
  },

  // ── Family III: Warm Precious & Architectural Metals (5) ───────────────────
  {
    meta: {
      id: "champagne-gold",
      number: 11,
      name: "Brushed Champagne Gold",
      tagline: "Restrained pale 18k champagne-bronze satin gold",
      process: "linear-fine",
      isDark: false,
      barHex: "#dfd3b8",
      menuHex: "#eee4ce",
      juryScore: 90,
      roundsUsed: 4,
    },
    textHex: "#120e07",
    chamferRimRGB: [150, 136, 104],
    chamferRGB: [255, 253, 244],
    chamferDarkRGB: [182, 166, 130],
    chamferCreaseRGB: [130, 116, 86],
    shadowRGB: [181, 167, 132],
    midRGB: [209, 196, 164],
    highRGB: [247, 239, 217],
    glintRGB: [255, 252, 242],
    lightRig: {
      x0: 0.41,
      wL0: 0.078,
      wR0: 0.108,
      a0: 1.0,
      x1: 0.81,
      wL1: 0.058,
      wR1: 0.082,
      a1: 0.74,
      ambient: 0.13,
      tiltDeg: 2.5,
    },
    grain: {
      lFine: 68,
      lMed: 220,
      wFine: 0.72,
      wMed: 0.28,
      fineScratchCount: 270,
      medScratchCount: 84,
      deepScratchCount: 44,
      scratchAmp: 1.02,
      normalY: 0.38,
      microContrast: 0.33,
      glintGain: 0.46,
      bodyStrength: 0.032,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "brushed-brass",
      number: 12,
      name: "Architectural Satin Brass",
      tagline: "Milled C360 coarse belt-brushed raw brass",
      process: "linear-coarse",
      isDark: false,
      barHex: "#d4c298",
      menuHex: "#e6d8b6",
      juryScore: 82,
      roundsUsed: 4,
    },
    textHex: "#120d06",
    chamferRimRGB: [142, 122, 70],
    chamferRGB: [255, 249, 218],
    chamferDarkRGB: [178, 155, 95],
    chamferCreaseRGB: [122, 102, 54],
    shadowRGB: [185, 162, 100],
    midRGB: [209, 188, 132],
    highRGB: [245, 231, 184],
    glintRGB: [254, 247, 218],
    lightRig: {
      x0: 0.28,
      wL0: 0.062,
      wR0: 0.092,
      a0: 1.02,
      x1: 0.69,
      wL1: 0.058,
      wR1: 0.084,
      a1: 0.86,
      ambient: 0.12,
      tiltDeg: 3.0,
    },
    grain: {
      lFine: 52,
      lMed: 215,
      wFine: 0.75,
      wMed: 0.25,
      fineScratchCount: 375,
      medScratchCount: 152,
      deepScratchCount: 96,
      scratchAmp: 1.54,
      normalY: 0.54,
      microContrast: 0.45,
      glintGain: 0.62,
      bodyStrength: 0.05,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "brushed-rose-gold",
      number: 13,
      name: "Brushed 18k Rose Gold",
      tagline: "Warm copper-rose gold with champagne-blush luster",
      process: "linear-fine",
      isDark: false,
      barHex: "#dfc8be",
      menuHex: "#efe0d9",
      juryScore: 83,
      roundsUsed: 5,
    },
    textHex: "#140c0a",
    chamferRimRGB: [160, 118, 104],
    chamferRGB: [255, 247, 241],
    chamferDarkRGB: [192, 150, 136],
    chamferCreaseRGB: [142, 102, 90],
    shadowRGB: [197, 155, 141],
    midRGB: [222, 187, 174],
    highRGB: [249, 231, 220],
    glintRGB: [255, 247, 242],
    lightRig: {
      x0: 0.56,
      wL0: 0.07,
      wR0: 0.098,
      a0: 1.0,
      coreW: 0.042,
      coreA: 0.18,
      x1: 0.17,
      wL1: 0.066,
      wR1: 0.094,
      a1: 0.64,
      x2: 0.9,
      wL2: 0.058,
      wR2: 0.08,
      a2: 0.36,
      ambient: 0.135,
      tiltDeg: -2.0,
    },
    grain: {
      lFine: 68,
      lMed: 220,
      wFine: 0.72,
      wMed: 0.28,
      fineScratchCount: 275,
      medScratchCount: 84,
      deepScratchCount: 44,
      scratchAmp: 1.08,
      normalY: 0.42,
      microContrast: 0.36,
      glintGain: 0.56,
      bodyStrength: 0.033,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "satin-copper",
      number: 14,
      name: "Burnished Brushed Copper",
      tagline: "Deep burnished copper with peach-amber speculars",
      process: "linear-gunmetal",
      isDark: true,
      barHex: "#3d241c",
      menuHex: "#321d16",
      juryScore: 86,
      roundsUsed: 5,
    },
    textHex: "#ffffff",
    chamferRGB: [248, 174, 132],
    chamferDarkRGB: [60, 26, 16],
    shadowRGB: [39, 17, 10],
    midRGB: [81, 38, 22],
    highRGB: [132, 64, 35],
    glintRGB: [142, 70, 39],
    lightRig: {
      x0: 0.35,
      wL0: 0.068,
      wR0: 0.1,
      a0: 1.02,
      x1: 0.74,
      wL1: 0.056,
      wR1: 0.08,
      a1: 0.74,
      x2: 0.87,
      wL2: 0.056,
      wR2: 0.078,
      a2: 0.44,
      ambient: 0.18,
      tiltDeg: 3.0,
    },
    grain: {
      lFine: 60,
      lMed: 205,
      wFine: 0.74,
      wMed: 0.26,
      fineScratchCount: 310,
      medScratchCount: 98,
      deepScratchCount: 60,
      scratchAmp: 1.34,
      normalY: 0.51,
      microContrast: 0.44,
      glintGain: 0.82,
      bodyStrength: 0.038,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "aged-bronze",
      number: 15,
      name: "Oil-Rubbed Architectural Bronze",
      tagline: "Dark espresso patina with rubbed antique-gold ridges",
      process: "linear-gunmetal",
      isDark: true,
      barHex: "#2e241b",
      menuHex: "#251d16",
      juryRank: 4,
      juryScore: 93,
      roundsUsed: 5,
    },
    textHex: "#ffffff",
    chamferRGB: [224, 194, 136],
    chamferDarkRGB: [46, 34, 20],
    shadowRGB: [29, 22, 14],
    midRGB: [59, 45, 26],
    highRGB: [102, 79, 47],
    glintRGB: [110, 86, 52],
    lightRig: {
      x0: 0.49,
      wL0: 0.072,
      wR0: 0.104,
      a0: 1.0,
      x1: 0.15,
      wL1: 0.058,
      wR1: 0.084,
      a1: 0.68,
      x2: 0.84,
      wL2: 0.062,
      wR2: 0.086,
      a2: 0.52,
      ambient: 0.18,
      tiltDeg: -2.5,
    },
    grain: {
      lFine: 54,
      lMed: 195,
      wFine: 0.75,
      wMed: 0.25,
      fineScratchCount: 330,
      medScratchCount: 120,
      deepScratchCount: 72,
      scratchAmp: 1.44,
      normalY: 0.54,
      microContrast: 0.46,
      glintGain: 0.84,
      bodyStrength: 0.042,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },

  // ── Family IV: Colored Anodized & Precision Horology (5) ───────────────────
  {
    meta: {
      id: "cobalt-steel",
      number: 16,
      name: "Brushed Cobalt Steel",
      tagline: "Thermally-blued steel with ice-sapphire Fresnel",
      process: "linear-fine",
      isDark: true,
      barHex: "#1d2e47",
      menuHex: "#17253a",
      juryScore: 81,
      roundsUsed: 4,
    },
    textHex: "#ffffff",
    chamferRGB: [172, 214, 255],
    chamferDarkRGB: [22, 42, 78],
    shadowRGB: [13, 23, 46],
    midRGB: [26, 48, 86],
    highRGB: [51, 86, 139],
    glintRGB: [58, 95, 150],
    lightRig: {
      x0: 0.26,
      wL0: 0.06,
      wR0: 0.088,
      a0: 1.02,
      x1: 0.64,
      wL1: 0.056,
      wR1: 0.086,
      a1: 0.9,
      ambient: 0.15,
      tiltDeg: 2.0,
    },
    grain: {
      lFine: 64,
      lMed: 215,
      wFine: 0.74,
      wMed: 0.26,
      fineScratchCount: 295,
      medScratchCount: 88,
      deepScratchCount: 50,
      scratchAmp: 1.2,
      normalY: 0.46,
      microContrast: 0.41,
      glintGain: 0.66,
      bodyStrength: 0.036,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "emerald-anodized",
      number: 17,
      name: "Racing Emerald Alloy",
      tagline: "Type-III British racing green with emerald pearl sheen",
      process: "bead-hairline",
      isDark: true,
      barHex: "#1a332a",
      menuHex: "#142922",
      juryScore: 85,
      roundsUsed: 5,
    },
    textHex: "#ffffff",
    chamferRGB: [148, 232, 196],
    chamferDarkRGB: [16, 48, 36],
    shadowRGB: [9, 29, 21],
    midRGB: [20, 54, 42],
    highRGB: [39, 95, 76],
    glintRGB: [47, 103, 84],
    lightRig: {
      x0: 0.58,
      wL0: 0.072,
      wR0: 0.104,
      a0: 1.02,
      coreW: 0.042,
      coreA: 0.24,
      x1: 0.2,
      wL1: 0.066,
      wR1: 0.092,
      a1: 0.74,
      ambient: 0.16,
      tiltDeg: -2.0,
    },
    grain: {
      lFine: 64,
      lMed: 215,
      wFine: 0.74,
      wMed: 0.26,
      fineScratchCount: 275,
      medScratchCount: 82,
      deepScratchCount: 44,
      scratchAmp: 1.12,
      normalY: 0.44,
      microContrast: 0.38,
      glintGain: 0.64,
      shimmerWeight: 0.56,
      shimmerCrisp: true,
      bodyStrength: 0.032,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "burgundy-titanium",
      number: 18,
      name: "Anodized Oxblood Alloy",
      tagline: "Deep garnet-oxblood anodized alloy with ruby-rose luster",
      process: "linear-fine",
      isDark: true,
      barHex: "#391d25",
      menuHex: "#2e171e",
      juryScore: 78,
      roundsUsed: 5,
    },
    textHex: "#ffffff",
    chamferRGB: [238, 148, 176],
    chamferDarkRGB: [56, 20, 32],
    shadowRGB: [38, 13, 22],
    midRGB: [79, 31, 47],
    highRGB: [134, 54, 78],
    glintRGB: [148, 64, 90],
    lightRig: {
      x0: 0.39,
      wL0: 0.066,
      wR0: 0.096,
      a0: 1.04,
      coreW: 0.038,
      coreA: 0.3,
      x1: 0.83,
      wL1: 0.064,
      wR1: 0.09,
      a1: 0.76,
      ambient: 0.195,
      tiltDeg: 2.5,
    },
    grain: {
      lFine: 66,
      lMed: 215,
      wFine: 0.74,
      wMed: 0.26,
      fineScratchCount: 295,
      medScratchCount: 88,
      deepScratchCount: 50,
      scratchAmp: 1.24,
      normalY: 0.49,
      microContrast: 0.43,
      glintGain: 0.8,
      bodyStrength: 0.036,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "arctic-nickel",
      number: 19,
      name: "Brushed Warm Nickel",
      tagline: "24° diagonal brushed Maillechort German silver",
      process: "diagonal-brush",
      isDark: false,
      barHex: "#d9d7d0",
      menuHex: "#e9e7e1",
      juryScore: 91,
      roundsUsed: 4,
    },
    textHex: "#11100d",
    chamferRimRGB: [142, 137, 126],
    chamferRGB: [255, 254, 249],
    chamferDarkRGB: [172, 166, 154],
    chamferCreaseRGB: [122, 117, 106],
    shadowRGB: [180, 174, 162],
    midRGB: [204, 199, 189],
    highRGB: [246, 243, 234],
    glintRGB: [254, 253, 249],
    lightRig: {
      x0: 0.46,
      wL0: 0.076,
      wR0: 0.106,
      a0: 1.0,
      x1: 0.85,
      wL1: 0.058,
      wR1: 0.084,
      a1: 0.74,
      ambient: 0.13,
      tiltDeg: 24.0,
    },
    grain: {
      angleDeg: 24,
      lFine: 60,
      lMed: 195,
      wFine: 0.76,
      wMed: 0.24,
      fineScratchCount: 255,
      medScratchCount: 78,
      scratchAmp: 1.28,
      normalY: 0.49,
      microContrast: 0.41,
      glintGain: 0.52,
      bodyStrength: 0.04,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
  {
    meta: {
      id: "sunburst-slate",
      number: 20,
      name: "Sunburst Slate Dial",
      tagline: "Horology radial sunburst with conical bowtie wings",
      process: "sunburst",
      isDark: true,
      barHex: "#2b3440",
      menuHex: "#222a35",
      juryRank: 2,
      juryScore: 96,
      roundsUsed: 4,
    },
    textHex: "#ffffff",
    chamferRGB: [210, 228, 250],
    chamferDarkRGB: [30, 40, 56],
    shadowRGB: [19, 26, 37],
    midRGB: [37, 48, 64],
    highRGB: [69, 87, 110],
    glintRGB: [76, 95, 119],
    grain: {
      cxFrac: 0.48,
      cyMult: -2.6,
      bowtiePower: 2.6,
      bowtieDepth: 0.94,
      anglePhase: 0.18,
      rayContrast: 0.46,
      glintGain: 0.62,
      macroFloor: 0.05,
      macroSpan: 0.74,
    },
  },
];

// ── Public Metadata Exports & Lookup Helpers ────────────────────────────────

export const TOP_5_JURY_METAL_IDS: readonly MetalFinishId[] = [
  "natural-titanium",
  "sunburst-slate",
  "dark-ruthenium",
  "aged-bronze",
  "daylight-brushed-metal",
] as const;

export const METAL_FINISH_IDS: readonly MetalFinishId[] = METAL_CONFIGS.map((c) => c.meta.id);

export const METAL_FINISH_MAP: ReadonlyMap<MetalFinishId, MetalFinishMetadata> = new Map(
  METAL_CONFIGS.map((c) => [c.meta.id, c.meta]),
);

const CONFIG_MAP: ReadonlyMap<MetalFinishId, MetalFinishConfig> = new Map(
  METAL_CONFIGS.map((c) => [c.meta.id, c]),
);

export function isMetalFinishId(value: string): value is MetalFinishId {
  return METAL_FINISH_MAP.has(value as MetalFinishId);
}

export function getMetalFinishIdForSettings(
  settings: Pick<
    Settings,
    "visualStyle" | "themeSurfaceMode" | "themePresetId" | "surfaceTexture" | "themeMode"
  >,
  effectiveDark: boolean,
): MetalFinishId | null {
  if (settings.visualStyle === "high-contrast") {
    return null;
  }
  if (
    settings.themeSurfaceMode === "preset" &&
    isMetalFinishId(settings.themePresetId) &&
    settings.surfaceTexture === "brushed-metal"
  ) {
    return settings.themePresetId;
  }
  if (settings.surfaceTexture === "brushed-metal") {
    return effectiveDark ? "dark-brushed-metal" : "daylight-brushed-metal";
  }
  return null;
}

// ── Strictly Monotonic 512-Entry Conductor Color Ramp LUTs ──────────────────

const LUT_CACHE = new Map<string, Uint32Array>();

function buildCustomPalette(baseHex: string): ResolvedPalette {
  const [cR, cG, cB] = hexToRgb(baseHex);
  const cY = relativeLuminance(cR, cG, cB);
  // Must match LUMINANCE_POLARITY_CROSSOVER in src/shared/dom.ts so text polarity never diverges.
  const isDark = cY < 0.179128784747792;

  if (isDark) {
    return {
      mode: "dark",
      textHex: "#ffffff",
      chamferRGB: [
        Math.min(255, Math.round(cR * 2.1 + 110)),
        Math.min(255, Math.round(cG * 2.1 + 110)),
        Math.min(255, Math.round(cB * 2.1 + 110)),
      ],
      chamferDarkRGB: [Math.round(cR * 0.85), Math.round(cG * 0.85), Math.round(cB * 0.85)],
      shadowRGB: [
        Math.max(14, Math.round(cR * 0.42)),
        Math.max(14, Math.round(cG * 0.42)),
        Math.max(16, Math.round(cB * 0.42)),
      ],
      midRGB: [Math.round(cR * 0.92), Math.round(cG * 0.92), Math.round(cB * 0.92)],
      highRGB: [
        Math.min(255, Math.round(cR * 1.55 + 22)),
        Math.min(255, Math.round(cG * 1.55 + 22)),
        Math.min(255, Math.round(cB * 1.55 + 22)),
      ],
      glintRGB: [
        Math.min(255, Math.round(cR * 1.72 + 30)),
        Math.min(255, Math.round(cG * 1.72 + 30)),
        Math.min(255, Math.round(cB * 1.72 + 30)),
      ],
      minContrastTarget: cY < 0.14 ? 7.08 : 4.65,
    };
  }

  return {
    mode: "light",
    textHex: "#0d1117",
    chamferRimRGB: [Math.round(cR * 0.68), Math.round(cG * 0.68), Math.round(cB * 0.68)],
    chamferRGB: [
      Math.min(255, Math.round(cR + (255 - cR) * 0.92)),
      Math.min(255, Math.round(cG + (255 - cG) * 0.92)),
      Math.min(255, Math.round(cB + (255 - cB) * 0.92)),
    ],
    chamferDarkRGB: [Math.round(cR * 0.82), Math.round(cG * 0.82), Math.round(cB * 0.82)],
    chamferCreaseRGB: [Math.round(cR * 0.58), Math.round(cG * 0.58), Math.round(cB * 0.58)],
    shadowRGB: [Math.round(cR * 0.77), Math.round(cG * 0.77), Math.round(cB * 0.77)],
    midRGB: [Math.round(cR * 0.95), Math.round(cG * 0.95), Math.round(cB * 0.95)],
    highRGB: [
      Math.min(255, Math.round(cR + (255 - cR) * 0.62)),
      Math.min(255, Math.round(cG + (255 - cG) * 0.62)),
      Math.min(255, Math.round(cB + (255 - cB) * 0.62)),
    ],
    glintRGB: [
      Math.min(255, Math.round(cR + (255 - cR) * 0.88)),
      Math.min(255, Math.round(cG + (255 - cG) * 0.88)),
      Math.min(255, Math.round(cB + (255 - cB) * 0.88)),
    ],
    minContrastTarget: cY >= 0.42 ? 7.08 : 4.65,
  };
}

function resolvePalette(config: MetalFinishConfig, customBaseHex?: string): ResolvedPalette {
  if (customBaseHex && HEX_6_RE.test(customBaseHex)) {
    return buildCustomPalette(customBaseHex);
  }
  return {
    mode: config.meta.isDark ? "dark" : "light",
    textHex: config.textHex,
    chamferRimRGB: config.chamferRimRGB,
    chamferRGB: config.chamferRGB,
    chamferDarkRGB: config.chamferDarkRGB,
    chamferCreaseRGB: config.chamferCreaseRGB,
    shadowRGB: config.shadowRGB,
    midRGB: config.midRGB,
    highRGB: config.highRGB,
    glintRGB: config.glintRGB,
    minContrastTarget: 7.08,
  };
}

function buildConductorLut32(
  cacheKey: string,
  palette: ResolvedPalette,
  alphaByte: number,
): Uint32Array {
  const cached = LUT_CACHE.get(cacheKey);
  if (cached) return cached;

  const lut = new Uint32Array(512);
  let [sR, sG, sB] = palette.shadowRGB;
  let [mR, mG, mB] = palette.midRGB;
  let [hR, hG, hB] = palette.highRGB;
  let [gR, gG, gB] = palette.glintRGB;

  if (palette.minContrastTarget > 0) {
    const [tR, tG, tB] = hexToRgb(palette.textHex);
    const textY = relativeLuminance(tR, tG, tB);
    const targetCR = palette.minContrastTarget;

    if (palette.mode === "dark") {
      const maxSafeY = Math.max(0.004, (textY + 0.05) / targetCR - 0.05);
      const gY = relativeLuminance(gR, gG, gB);
      if (gY > maxSafeY && gY > 0.001) {
        const k = (maxSafeY / gY) ** (1 / 2.22);
        gR *= k;
        gG *= k;
        gB *= k;
      }
      const hMaxY = maxSafeY * 0.9;
      const hY = relativeLuminance(hR, hG, hB);
      if (hY > hMaxY && hY > 0.001) {
        const k = (hMaxY / hY) ** (1 / 2.22);
        hR *= k;
        hG *= k;
        hB *= k;
      }
    } else {
      const minSafeY = Math.min(0.92, targetCR * (textY + 0.05) - 0.05);
      const sY = relativeLuminance(sR, sG, sB);
      if (sY < minSafeY) {
        const k = (minSafeY / Math.max(sY, 0.01)) ** (1 / 2.22);
        sR = Math.min(255, sR * k);
        sG = Math.min(255, sG * k);
        sB = Math.min(255, sB * k);
      }
      const mY = relativeLuminance(mR, mG, mB);
      if (mY < minSafeY) {
        const k = (minSafeY / Math.max(mY, 0.01)) ** (1 / 2.22);
        mR = Math.min(255, mR * k);
        mG = Math.min(255, mG * k);
        mB = Math.min(255, mB * k);
      }
    }
  }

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

    const ri = Math.max(0, Math.min(255, Math.round(r)));
    const gi = Math.max(0, Math.min(255, Math.round(g)));
    const bi = Math.max(0, Math.min(255, Math.round(b)));
    lut[i] = packRgba32(ri, gi, bi, alphaByte);
  }

  // Bound LUT cache for arbitrary custom hex colors
  if (LUT_CACHE.size > 64) {
    LUT_CACHE.clear();
  }
  LUT_CACHE.set(cacheKey, lut);
  return lut;
}

// ── Per-Finish Asymmetric GGX / Cauchy-Lorentz Studio Rigs ──────────────────

const RIG_CACHE = new Map<MetalFinishId, RigLutPair>();

const DEFAULT_RIG: StudioLightRig = {
  x0: 0.4,
  wL0: 0.08,
  wR0: 0.11,
  a0: 1.0,
  x1: 0.78,
  wL1: 0.06,
  wR1: 0.085,
  a1: 0.74,
  ambient: 0.14,
  tiltDeg: 2.0,
};

function ggxCauchySoftbox(u: number, center: number, wL: number, wR: number): number {
  const d = u - center;
  const w = d < 0 ? wL : wR;
  const z = d / w;
  const z2 = z * z;
  return 1 / (1 + z2 * (1 + 0.44 * z2));
}

function getFinishRigLuts(config: MetalFinishConfig): RigLutPair {
  const cached = RIG_CACHE.get(config.meta.id);
  if (cached) return cached;

  const rig = config.lightRig ?? DEFAULT_RIG;
  const N = 512;
  const light = new Float32Array(N);
  const spec = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const u = -0.15 + (i / (N - 1)) * 1.3;
    const b0 = rig.a0 * ggxCauchySoftbox(u, rig.x0, rig.wL0, rig.wR0);
    const b1 = rig.a1 * ggxCauchySoftbox(u, rig.x1, rig.wL1, rig.wR1);
    const core =
      rig.coreA !== undefined && rig.coreW !== undefined
        ? rig.coreA * ggxCauchySoftbox(u, rig.x0, rig.coreW, rig.coreW * 1.15)
        : 0;
    const b2 =
      rig.a2 !== undefined && rig.x2 !== undefined && rig.wL2 !== undefined && rig.wR2 !== undefined
        ? rig.a2 * ggxCauchySoftbox(u, rig.x2, rig.wL2, rig.wR2)
        : 0;
    const edgeBounce = 0.09 * ggxCauchySoftbox(u, rig.x0 > 0.5 ? 0.03 : 0.97, 0.09, 0.09);
    const hdr = Math.max(0, rig.ambient + b0 + b1 + core + b2 + edgeBounce);
    light[i] = filmicSCurve(hdr, 1.62, 0.27);
  }

  for (let i = 0; i < N; i++) {
    const lCurr = light[i] ?? 0;
    const peak = Math.max(0, (lCurr - 0.26) / 0.74);
    spec[i] = Math.min(1.2, 0.14 + peak * peak * 1.02);
  }

  const pair: RigLutPair = { light, spec, rig };
  RIG_CACHE.set(config.meta.id, pair);
  return pair;
}

// ── Light-Tracked Physical CNC Diamond-Cut Top Chamfer Bevel ────────────────

function applyTopCncChamfer(
  out32: Uint32Array,
  W: number,
  H: number,
  palette: ResolvedPalette,
  alphaByte: number,
  lightSampler: (u: number, x: number) => number,
): void {
  if (H < 12) return;
  const invW = 1 / Math.max(1, W - 1);
  const cornerFadePx = Math.min(20, W * 0.04);
  const compactRows = H < 56;

  if (palette.mode === "light") {
    const [rimR, rimG, rimB] = palette.chamferRimRGB ?? ([142, 150, 162] as const);
    const [cR, cG, cB] = palette.chamferRGB;
    const [dR, dG, dB] = palette.chamferDarkRGB;
    const [crR, crG, crB] = palette.chamferCreaseRGB ?? ([122, 130, 144] as const);

    for (let x = 0; x < W; x++) {
      const u = x * invW;
      const L = lightSampler(u, x);
      let cornerFade = 1;
      if (x < cornerFadePx) cornerFade = x / cornerFadePx;
      else if (x > W - 1 - cornerFadePx) cornerFade = (W - 1 - x) / cornerFadePx;

      // Row 0: crisp alloy-dark perimeter silhouette
      const p0 = out32[x] ?? 0;
      const a0 = 0.34 * cornerFade;
      const i0 = 1 - a0;
      out32[x] = packRgba32(
        (unpackR(p0) * i0 + rimR * a0) | 0,
        (unpackG(p0) * i0 + rimG * a0) | 0,
        (unpackB(p0) * i0 + rimB * a0) | 0,
        alphaByte,
      );

      // Inner diamond-cut specular chamfer tracking overhead softboxes
      const specSpike = Math.min(1, 0.24 + Math.max(0, L) ** 0.92 * 0.88);
      const chR = dR + (cR - dR) * specSpike;
      const chG = dG + (cG - dG) * specSpike;
      const chB = dB + (cB - dB) * specSpike;

      const a1 = 0.96 * cornerFade;
      const i1 = 1 - a1;
      const idx1 = W + x;
      const p1 = out32[idx1] ?? 0;
      out32[idx1] = packRgba32(
        Math.min(255, (unpackR(p1) * i1 + chR * a1) | 0),
        Math.min(255, (unpackG(p1) * i1 + chG * a1) | 0),
        Math.min(255, (unpackB(p1) * i1 + chB * a1) | 0),
        alphaByte,
      );

      if (!compactRows) {
        const a2 = 0.62 * cornerFade;
        const i2 = 1 - a2;
        const idx2 = 2 * W + x;
        const p2 = out32[idx2] ?? 0;
        out32[idx2] = packRgba32(
          Math.min(255, (unpackR(p2) * i2 + chR * a2) | 0),
          Math.min(255, (unpackG(p2) * i2 + chG * a2) | 0),
          Math.min(255, (unpackB(p2) * i2 + chB * a2) | 0),
          alphaByte,
        );
      }

      // Subtle machined bevel recess crease
      const creaseRow = compactRows ? 2 : 3;
      const a3 = 0.16 * cornerFade;
      const i3 = 1 - a3;
      const idx3 = creaseRow * W + x;
      const p3 = out32[idx3] ?? 0;
      out32[idx3] = packRgba32(
        (unpackR(p3) * i3 + crR * a3) | 0,
        (unpackG(p3) * i3 + crG * a3) | 0,
        (unpackB(p3) * i3 + crB * a3) | 0,
        alphaByte,
      );
    }
    return;
  }

  // Dark Metals: Light-tracked Alloy-Fresnel CNC top chamfer + subtle micro-crease (clean bottom edge!)
  const [cR, cG, cB] = palette.chamferRGB;
  const [dR, dG, dB] = palette.chamferDarkRGB;
  const bevelAlphas: readonly number[] = compactRows ? [0.88, 0.56] : [0.84, 0.96, 0.48];
  const creaseRow = compactRows ? 2 : 3;

  for (let x = 0; x < W; x++) {
    const u = x * invW;
    const L = lightSampler(u, x);
    let cornerFade = 1;
    if (x < cornerFadePx) cornerFade = x / cornerFadePx;
    else if (x > W - 1 - cornerFadePx) cornerFade = (W - 1 - x) / cornerFadePx;

    const specSpike = Math.min(1, 0.16 + Math.max(0, L) ** 0.95 * 0.96);
    const chR = dR + (cR - dR) * specSpike;
    const chG = dG + (cG - dG) * specSpike;
    const chB = dB + (cB - dB) * specSpike;

    for (let y = 0; y < bevelAlphas.length; y++) {
      const idx = y * W + x;
      const p = out32[idx] ?? 0;
      const a = (bevelAlphas[y] ?? 0) * cornerFade;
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
    const creaseMul = 1 - 0.14 * cornerFade;
    out32[idx3] = packRgba32(
      (unpackR(p3) * creaseMul) | 0,
      (unpackG(p3) * creaseMul) | 0,
      (unpackB(p3) * creaseMul) | 0,
      alphaByte,
    );
  }
}

function buildVerticalProfile(H: number, isMacro: boolean): Float32Array {
  const geomNy = ensureColBuf(H);
  const invH = 1 / Math.max(1, H - 1);
  for (let y = 0; y < H; y++) {
    const v = y * invH;
    geomNy[y] = isMacro ? (0.5 - v) * 0.12 : (0.45 - v) * 0.15;
  }
  return geomNy;
}

function computePhysicalTiltShear(tiltDeg: number, W: number, H: number, uSpan: number): number {
  const tanA = Math.tan((tiltDeg * Math.PI) / 180);
  return (H * tanA * uSpan) / Math.max(1, W);
}

function computeMacroWindow(rig: StudioLightRig): { uOffset: number; uSpan: number } {
  const uSpan = 0.34;
  const uOffset = Math.max(0.01, Math.min(1 - uSpan - 0.01, rig.x0 - 0.19));
  return { uOffset, uSpan };
}

// ── 3-Octave Finite-Length Heightfield + Physical Ridge/Valley Pairs ────────

function stampDiscreteScratches(
  HField: Float32Array,
  W: number,
  H: number,
  count: number,
  minLen: number,
  maxLen: number,
  baseAmp: number,
  valleyRatio: number,
  srSeed: number,
): void {
  let sr = srSeed | 1;
  for (let i = 0; i < count; i++) {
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
    const len = (minLen + uL * (maxLen - minLen)) | 0;
    const sx0 = (uX * (W + len) - len * 0.5) | 0;
    const polarity = (sr & 3) !== 0 ? 1 : -0.78;
    const amp = (0.45 + 0.85 * uA) * baseAmp * polarity;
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
      const dMid = t - 0.5;
      const v = amp * env * (0.94 - 0.22 * dMid * dMid);
      HField[rowTop + x] = (HField[rowTop + x] ?? 0) + v;
      HField[rowBot + x] = (HField[rowBot + x] ?? 0) - valleyRatio * v;
    }
  }
}

function synthesizeLinearHeightfield(
  W: number,
  H: number,
  seed: number,
  cfg: MetalGrainConfig,
  grainScale: number,
): Float32Array {
  const HField = ensureHField(W * H);
  const prevMed = ensureRowBuf(W);

  const lFine = Math.max(8, (cfg.lFine ?? 64) * grainScale);
  const lMed = Math.max(24, (cfg.lMed ?? 210) * grainScale);
  const aFine = Math.exp(-1 / lFine);
  const gFine = Math.sqrt(3 * (1 - aFine * aFine));
  const aMed = Math.exp(-1 / lMed);
  const gMed = Math.sqrt(3 * (1 - aMed * aMed));
  const wFine = cfg.wFine ?? 0.74;
  const wMed = cfg.wMed ?? 0.26;

  prevMed.fill(0, 0, W);

  for (let y = 0; y < H; y++) {
    let s = splitmix32(seed ^ Math.imul(y + 1, 2654435761)) | 1;
    let ef = 0;
    let em = 0;

    for (let k = 0; k < 28; k++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      ef = aFine * ef + gFine * (((s << 16) >> 16) * 3.0517578125e-5);
      em = aMed * em + gMed * ((s >> 16) * 3.0517578125e-5);
    }

    const rowOff = y * W;
    if (y === 0) {
      for (let x = 0; x < W; x++) {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        ef = aFine * ef + gFine * (((s << 16) >> 16) * 3.0517578125e-5);
        em = aMed * em + gMed * ((s >> 16) * 3.0517578125e-5);
        prevMed[x] = em;
        HField[x] = ef * wFine + em * wMed;
      }
    } else {
      for (let x = 0; x < W; x++) {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        ef = aFine * ef + gFine * (((s << 16) >> 16) * 3.0517578125e-5);
        em = aMed * em + gMed * ((s >> 16) * 3.0517578125e-5);
        const mc = em * 0.8 + (prevMed[x] ?? 0) * 0.2;
        prevMed[x] = mc;
        HField[rowOff + x] = ef * wFine + mc * wMed;
      }
    }
  }

  const areaScale = (W * H) / (2360 * 80);
  const densityScale = areaScale / Math.max(0.5, grainScale * 0.85);
  const amp = cfg.scratchAmp ?? 1.0;

  stampDiscreteScratches(
    HField,
    W,
    H,
    Math.max(24, Math.round((cfg.fineScratchCount ?? 270) * densityScale)),
    35 * grainScale,
    140 * grainScale,
    amp * 0.6,
    0.52,
    splitmix32(seed ^ 0x517cc1b7),
  );
  stampDiscreteScratches(
    HField,
    W,
    H,
    Math.max(10, Math.round((cfg.medScratchCount ?? 85) * densityScale)),
    160 * grainScale,
    420 * grainScale,
    amp * 0.74,
    0.54,
    splitmix32(seed ^ 0x9e3779b9),
  );
  stampDiscreteScratches(
    HField,
    W,
    H,
    Math.max(6, Math.round((cfg.deepScratchCount ?? 45) * densityScale)),
    80 * grainScale,
    260 * grainScale,
    amp * 1.2,
    0.6,
    splitmix32(seed ^ 0x2545f491),
  );

  return HField;
}

// ── Process Renderers (Exact Round 7 Converged Math) ────────────────────────

function renderLinearProcess(
  out32: Uint32Array,
  W: number,
  H: number,
  config: MetalFinishConfig,
  palette: ResolvedPalette,
  seed: number,
  isMacro: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  lut32: Uint32Array,
): void {
  const cfg = config.grain;
  const HField = synthesizeLinearHeightfield(W, H, seed, cfg, grainScale);
  const geomNy = buildVerticalProfile(H, isMacro);

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const { light: rigLight, spec: rigSpec, rig } = getFinishRigLuts(config);

  const normalY = cfg.normalY ?? 0.4;
  const microContrast = cfg.microContrast ?? 0.35;
  const glintGain = cfg.glintGain ?? 0.52;
  const bodyStrength = cfg.bodyStrength ?? 0.034;
  const macroFloor = cfg.macroFloor;
  const macroSpan = cfg.macroSpan;

  const { uOffset, uSpan } = isMacro ? computeMacroWindow(rig) : { uOffset: 0.0, uSpan: 1.0 };
  const tiltShear = computePhysicalTiltShear(rig.tiltDeg, W, H, uSpan);

  let dith = splitmix32(seed ^ 0x9e3779b9) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRowOff = y > 0 ? (y - 1) * W : 0;
    const gNy = geomNy[y] ?? 0;
    const shearOffset = tiltShear * (y * invH - 0.5);

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const hCurr = HField[idx] ?? 0;
      const hPrevY = HField[prevRowOff + x] ?? 0;

      const dHdy = (hCurr - hPrevY) * normalY;
      const ny = gNy + dHdy;

      const u = uOffset + x * invW * uSpan + shearOffset;
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigLight[cIdx] ?? 0;
      const specLobe = rigSpec[cIdx] ?? 0;

      const macroL = macroFloor + macroSpan * studioL;
      const absNy = ny < 0 ? -ny : ny;
      const envY = (0.5 * ny) / (1 + absNy * 1.25);

      const gDrive = dHdy * specLobe;
      let glint = 0;
      if (gDrive > 0.04) {
        glint = gDrive * gDrive * Math.sqrt(gDrive) * glintGain;
      }

      const microDelta =
        envY * microContrast * (0.45 + 0.65 * studioL) +
        glint +
        hCurr * bodyStrength * (0.5 + 0.58 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const ditherVal = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(macroL + microDelta + ditherVal);
      out32[idx] = lut32[(L * 511) | 0] ?? 0;
    }
  }

  if (!isMacro && showChamfer) {
    applyTopCncChamfer(out32, W, H, palette, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigLight[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

function renderBeadHairlineProcess(
  out32: Uint32Array,
  W: number,
  H: number,
  config: MetalFinishConfig,
  palette: ResolvedPalette,
  seed: number,
  isMacro: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  lut32: Uint32Array,
): void {
  const cfg = config.grain;
  const HField = synthesizeLinearHeightfield(W, H, seed, cfg, grainScale);
  const geomNy = buildVerticalProfile(H, isMacro);

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const { light: rigLight, spec: rigSpec, rig } = getFinishRigLuts(config);

  const normalY = cfg.normalY ?? 0.4;
  const microContrast = cfg.microContrast ?? 0.35;
  const glintGain = cfg.glintGain ?? 0.54;
  const shimmerWeight = cfg.shimmerWeight ?? 0.28;
  const shimmerCrisp = Boolean(cfg.shimmerCrisp);
  const bodyStrength = cfg.bodyStrength ?? 0.032;
  const macroFloor = cfg.macroFloor;
  const macroSpan = cfg.macroSpan;

  const { uOffset, uSpan } = isMacro ? computeMacroWindow(rig) : { uOffset: 0.0, uSpan: 1.0 };
  const tiltShear = computePhysicalTiltShear(rig.tiltDeg, W, H, uSpan);
  const shSeed = splitmix32(seed ^ 0x7f4a7c15);

  let dith = splitmix32(seed ^ 0x6c8e9cf5) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRowOff = y > 0 ? (y - 1) * W : 0;
    const gNy = geomNy[y] ?? 0;
    const shearOffset = tiltShear * (y * invH - 0.5);
    const yHash = Math.imul(y + 13, 668265263) ^ shSeed;

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const hCurr = HField[idx] ?? 0;
      const hPrevY = HField[prevRowOff + x] ?? 0;
      const dHdy = (hCurr - hPrevY) * normalY;
      const ny = gNy + dHdy;

      const u = uOffset + x * invW * uSpan + shearOffset;
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigLight[cIdx] ?? 0;
      const specLobe = rigSpec[cIdx] ?? 0;

      const macroL = macroFloor + macroSpan * studioL;
      const absNy = ny < 0 ? -ny : ny;
      const envY = (0.5 * ny) / (1 + absNy * 1.25);

      const gDrive = dHdy * specLobe;
      let glint = 0;
      if (gDrive > 0.04) {
        glint = gDrive * gDrive * Math.sqrt(gDrive) * glintGain;
      }

      let shimmer = 0;
      if (specLobe > 0.22) {
        let h = (Math.imul(x, 374761393) + yHash) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        const f = ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
        if (shimmerCrisp) {
          const spark = f > 0.7 ? (f - 0.7) * 3.333 : 0;
          shimmer = ((f - 0.5) * 0.16 + spark * spark * 0.5) * shimmerWeight * specLobe * specLobe;
        } else {
          const spark = f > 0.75 ? (f - 0.75) * 4.0 : 0;
          shimmer = ((f - 0.5) * 0.14 + spark * spark * 0.4) * shimmerWeight * specLobe * specLobe;
        }
      }

      const microDelta =
        envY * microContrast * (0.45 + 0.65 * studioL) +
        glint +
        shimmer +
        hCurr * bodyStrength * (0.5 + 0.58 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const ditherVal = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(macroL + microDelta + ditherVal);
      out32[idx] = lut32[(L * 511) | 0] ?? 0;
    }
  }

  if (!isMacro && showChamfer) {
    applyTopCncChamfer(out32, W, H, palette, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigLight[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

function renderCrossBrushedProcess(
  out32: Uint32Array,
  W: number,
  H: number,
  config: MetalFinishConfig,
  palette: ResolvedPalette,
  seed: number,
  isMacro: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  lut32: Uint32Array,
): void {
  const cfg = config.grain;
  const HField = synthesizeLinearHeightfield(W, H, seed, cfg, grainScale);
  const geomNy = buildVerticalProfile(H, isMacro);

  // Sparse needle-thin ±10° metallic lapping hairlines strictly specular-gated inside catchlights
  const lapMask = ensureDiagField(W * H);
  lapMask.fill(0, 0, W * H);

  const areaScale = (W * H) / (2360 * 80);
  const lapCount = Math.max(
    18,
    Math.round(((cfg.lapCount ?? 115) * areaScale) / Math.max(0.55, grainScale)),
  );
  let sr = splitmix32(seed ^ 0x94d049bb) | 1;

  for (let i = 0; i < lapCount; i++) {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uX = (sr >>> 0) * 2.3283064365386963e-10;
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
    const uA = (sr >>> 0) * 2.3283064365386963e-10;

    const len = ((22 + uL * 50) * grainScale) | 0;
    const x0 = (uX * W) | 0;
    const y0 = uY * H;
    const slope = (sr & 1) === 0 ? 0.1763 : -0.1763;
    const amp = 0.42 + 0.68 * uA;
    const invLen = 1 / Math.max(1, len);

    for (let dx = 0; dx < len; dx++) {
      const px = x0 + dx;
      if (px < 0 || px >= W) continue;
      const py = Math.round(y0 + dx * slope);
      if (py < 0 || py >= H) continue;
      const t = dx * invLen;
      let env = 1;
      if (t < 0.25) {
        const q = t * 4;
        env = q * q * (3 - 2 * q);
      } else if (t > 0.75) {
        const q = (1 - t) * 4;
        env = q * q * (3 - 2 * q);
      }
      const v = amp * env;
      const pIdx = py * W + px;
      if (v > (lapMask[pIdx] ?? 0)) lapMask[pIdx] = v;
    }
  }

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const { light: rigLight, spec: rigSpec, rig } = getFinishRigLuts(config);

  const normalY = cfg.normalY ?? 0.44;
  const microContrast = cfg.microContrast ?? 0.39;
  const glintGain = cfg.glintGain ?? 0.68;
  const lapGain = cfg.lapGain ?? 0.38;
  const bodyStrength = cfg.bodyStrength ?? 0.032;
  const macroFloor = cfg.macroFloor;
  const macroSpan = cfg.macroSpan;

  const { uOffset, uSpan } = isMacro ? computeMacroWindow(rig) : { uOffset: 0.0, uSpan: 1.0 };
  const tiltShear = computePhysicalTiltShear(rig.tiltDeg, W, H, uSpan);

  let dith = splitmix32(seed ^ 0x1b873593) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRowOff = y > 0 ? (y - 1) * W : 0;
    const gNy = geomNy[y] ?? 0;
    const shearOffset = tiltShear * (y * invH - 0.5);

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const hCurr = HField[idx] ?? 0;
      const hPrevY = HField[prevRowOff + x] ?? 0;
      const dHdy = (hCurr - hPrevY) * normalY;
      const ny = gNy + dHdy;

      const u = uOffset + x * invW * uSpan + shearOffset;
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigLight[cIdx] ?? 0;
      const specLobe = rigSpec[cIdx] ?? 0;

      const macroL = macroFloor + macroSpan * studioL;
      const absNy = ny < 0 ? -ny : ny;
      const envY = (0.5 * ny) / (1 + absNy * 1.25);

      const gDrive = dHdy * specLobe;
      let glint = 0;
      if (gDrive > 0.04) {
        glint = gDrive * gDrive * Math.sqrt(gDrive) * glintGain;
      }

      const lap = lapMask[idx] ?? 0;
      const lapGlint =
        lap > 0 && specLobe > 0.36 ? lap * lapGain * specLobe * specLobe * specLobe * 0.42 : 0;

      const microDelta =
        envY * microContrast * (0.45 + 0.65 * studioL) +
        glint +
        lapGlint +
        hCurr * bodyStrength * (0.5 + 0.58 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const ditherVal = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(macroL + microDelta + ditherVal);
      out32[idx] = lut32[(L * 511) | 0] ?? 0;
    }
  }

  if (!isMacro && showChamfer) {
    applyTopCncChamfer(out32, W, H, palette, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigLight[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

let DAMASCUS_LUTS: DamascusLutPack | null = null;

function getDamascusLuts(): DamascusLutPack {
  if (DAMASCUS_LUTS) return DAMASCUS_LUTS;
  const N = 1024;
  const layer = new Float32Array(N);
  const ridge = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const ph = (i / N) * Math.PI * 2;
    const raw = 0.78 * Math.sin(ph) + 0.22 * Math.sin(2 * ph + 0.4);
    layer[i] = Math.tanh(raw * 3.1);
  }
  for (let i = 0; i < N; i++) {
    const prev = layer[(i - 3 + N) & (N - 1)] ?? 0;
    const next = layer[(i + 3) & (N - 1)] ?? 0;
    ridge[i] = Math.min(1, Math.abs(next - prev) * 1.15);
  }
  DAMASCUS_LUTS = { layer, ridge };
  return DAMASCUS_LUTS;
}

function renderDamascusProcess(
  out32: Uint32Array,
  W: number,
  H: number,
  config: MetalFinishConfig,
  palette: ResolvedPalette,
  seed: number,
  isMacro: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  lut32: Uint32Array,
): void {
  const cfg = config.grain;
  const HField = synthesizeLinearHeightfield(W, H, seed, cfg, grainScale);
  const geomNy = buildVerticalProfile(H, isMacro);

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const { light: rigLight, spec: rigSpec, rig } = getFinishRigLuts(config);
  const { layer: strataLut, ridge: ridgeLut } = getDamascusLuts();

  const STEP = 4;
  const cw = Math.ceil(W / STEP) + 2;
  const ch = Math.ceil(H / STEP) + 2;
  const flowPhase = ensureCoarse(cw * ch);

  const warpSeed1 = splitmix32(seed ^ 0x51a72213);
  const warpSeed2 = splitmix32(seed ^ 0xa3c59ac3);

  const fx1 = 0.0055 / grainScale;
  const fy1 = 0.0195 / grainScale;
  const fx2 = 0.013 / grainScale;
  const fy2 = 0.042 / grainScale;
  const baseFreqY = 0.44 / grainScale;
  const baseFreqX = 0.032 / grainScale;

  for (let cy = 0; cy < ch; cy++) {
    const wy = cy * STEP;
    const rowC = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const wx = cx * STEP;
      const n1 = valueNoise2D(wx * fx1, wy * fy1, warpSeed1);
      const n2 = valueNoise2D(wx * fx2 + 13.7 + n1 * 0.9, wy * fy2 + 5.3 - n1 * 0.7, warpSeed2);
      flowPhase[rowC + cx] = wy * baseFreqY + wx * baseFreqX + n1 * 8.2 + n2 * 2.4;
    }
  }

  const normalY = cfg.normalY ?? 0.4;
  const microContrast = cfg.microContrast ?? 0.34;
  const glintGain = cfg.glintGain ?? 0.54;
  const bodyStrength = cfg.bodyStrength ?? 0.028;
  const strataContrast = cfg.strataContrast ?? 0.42;
  const ridgeGlow = cfg.ridgeGlow ?? 0.28;
  const macroFloor = cfg.macroFloor;
  const macroSpan = cfg.macroSpan;

  const { uOffset, uSpan } = isMacro ? computeMacroWindow(rig) : { uOffset: 0.0, uSpan: 1.0 };
  const tiltShear = computePhysicalTiltShear(rig.tiltDeg, W, H, uSpan);

  let dith = splitmix32(seed ^ 0x7a12b345) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const prevRowOff = y > 0 ? (y - 1) * W : 0;
    const gNy = geomNy[y] ?? 0;
    const shearOffset = tiltShear * (y * invH - 0.5);

    const gy = y * 0.25;
    const cy0 = gy | 0;
    const fy = gy - cy0;
    const cRow0 = cy0 * cw;
    const cRow1 = (cy0 + 1) * cw;

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const hCurr = HField[idx] ?? 0;
      const hPrevY = HField[prevRowOff + x] ?? 0;
      const dHdy = (hCurr - hPrevY) * normalY;

      const gx = x * 0.25;
      const cx0 = gx | 0;
      const fx = gx - cx0;
      const p00 = flowPhase[cRow0 + cx0] ?? 0;
      const p10 = flowPhase[cRow0 + cx0 + 1] ?? 0;
      const p01 = flowPhase[cRow1 + cx0] ?? 0;
      const p11 = flowPhase[cRow1 + cx0 + 1] ?? 0;
      const phase = (p00 + (p10 - p00) * fx) * (1 - fy) + (p01 + (p11 - p01) * fx) * fy;

      const pIdx = ((phase * 162.97466) | 0) & 1023;
      const strata = strataLut[pIdx] ?? 0;
      const edgeRidge = ridgeLut[pIdx] ?? 0;

      const u = uOffset + x * invW * uSpan + shearOffset;
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rIdx < 0 ? 0 : Math.min(rIdx, 511);
      const studioL = rigLight[cIdx] ?? 0;
      const specLobe = rigSpec[cIdx] ?? 0;

      const alloyFactor = 0.5 + 0.5 * strata;
      const macroL =
        macroFloor +
        macroSpan * studioL * (0.46 + 0.54 * alloyFactor) +
        (alloyFactor - 0.48) * strataContrast * (0.42 + 0.62 * studioL);

      const ny = gNy + dHdy;
      const absNy = ny < 0 ? -ny : ny;
      const envY = (0.5 * ny) / (1 + absNy * 1.25);

      const gDrive = dHdy * specLobe;
      let glint = 0;
      if (gDrive > 0.04) {
        glint = gDrive * gDrive * Math.sqrt(gDrive) * glintGain;
      }

      const microDelta =
        envY * microContrast * (0.48 + 0.62 * studioL) +
        glint +
        edgeRidge * ridgeGlow * (0.34 + 0.78 * specLobe) +
        hCurr * bodyStrength * (0.5 + 0.58 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const ditherVal = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(macroL + microDelta + ditherVal);
      out32[idx] = lut32[(L * 511) | 0] ?? 0;
    }
  }

  if (!isMacro && showChamfer) {
    applyTopCncChamfer(out32, W, H, palette, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigLight[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

function renderGenevaStripesProcess(
  out32: Uint32Array,
  W: number,
  H: number,
  config: MetalFinishConfig,
  palette: ResolvedPalette,
  seed: number,
  isMacro: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  lut32: Uint32Array,
): void {
  const cfg = config.grain;
  const invW = 1 / Math.max(1, W - 1);
  const { light: rigLight, spec: rigSpec, rig } = getFinishRigLuts(config);

  const stripeW = Math.max(
    28,
    Math.round((cfg.stripeWidthCss ?? 64) * (isMacro ? 1.38 : 2.0) * grainScale),
  );
  const invStripeW = 1 / stripeW;
  const xPhaseShift = isMacro ? Math.round(stripeW * 0.28) : 0;
  const numStripes = Math.ceil((W + xPhaseShift) / stripeW) + 2;

  const ribBevelLut = new Float32Array(stripeW);
  const ribEdgeLut = new Float32Array(stripeW);
  const edgeRidge = cfg.edgeRidge ?? 0.3;

  for (let lx = 0; lx < stripeW; lx++) {
    const s = lx * invStripeW;
    const valleyDip = Math.exp(-(((s - 0.14) / 0.2) ** 2)) * 0.3;
    const sweep = s ** 0.92;
    ribBevelLut[lx] = Math.max(0.03, Math.min(0.95, 0.12 + sweep * 0.85 - valleyDip));

    if (lx === 0) ribEdgeLut[lx] = edgeRidge * 0.98;
    else if (lx === 1) ribEdgeLut[lx] = edgeRidge * 0.58;
    else if (lx === 2) ribEdgeLut[lx] = -0.11;
    else if (lx === stripeW - 1) ribEdgeLut[lx] = -0.12;
    else ribEdgeLut[lx] = 0;
  }

  const maxR = Math.ceil(Math.hypot(stripeW * 1.4, H + stripeW * 0.6)) + 16;
  const wheelGrain = new Float32Array(numStripes * maxR);
  const wheelDeriv = new Float32Array(numStripes * maxR);
  const arcFreq = (isMacro ? 1.5 : 1.38) / Math.max(0.5, grainScale);

  for (let k = 0; k < numStripes; k++) {
    let sr = splitmix32(seed ^ Math.imul(k + 17, 2654435761)) | 1;
    const base = k * maxR;
    let prev = 0;
    let sm = 0;
    for (let r = 0; r < maxR; r++) {
      sr ^= sr << 13;
      sr ^= sr >>> 17;
      sr ^= sr << 5;
      const n1 = ((sr << 16) >> 16) * 3.0517578125e-5;
      const n2 = (sr >> 16) * 3.0517578125e-5;
      sm = 0.52 * sm + 0.48 * n2;
      const g = n1 * 0.62 + sm * 0.44 + 0.22 * Math.sin(r * arcFreq + k * 1.7);
      wheelGrain[base + r] = g;
      wheelDeriv[base + r] = g - prev;
      prev = g;
    }
  }

  const arcContrast = cfg.arcContrast ?? 0.4;
  const arcGlint = cfg.arcGlint ?? 0.46;
  const bevelContrast = cfg.bevelContrast ?? 0.55;
  const macroFloor = cfg.macroFloor;
  const macroSpan = cfg.macroSpan;

  const { uOffset, uSpan } = isMacro ? computeMacroWindow(rig) : { uOffset: 0.0, uSpan: 1.0 };
  const wheelOffsetX = stripeW * 1.08;
  const wheelOffsetY = -stripeW * 0.28;

  let dith = splitmix32(seed ^ 0xc2b2ae35) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const dy = y - wheelOffsetY;
    const dy2 = dy * dy;

    for (let x = 0; x < W; x++) {
      const xs = x + xPhaseShift;
      const k = (xs * invStripeW) | 0;
      const lx = xs - k * stripeW;

      const bevel = ribBevelLut[lx] ?? 0;
      const edgeStep = ribEdgeLut[lx] ?? 0;

      const dx = lx - wheelOffsetX;
      const r = Math.sqrt(dx * dx + dy2);
      const r0 = r | 0;
      const rIdx = Math.min(r0, maxR - 2);
      const rf = r - rIdx;
      const base = k * maxR + rIdx;

      const wg0 = wheelGrain[base] ?? 0;
      const wg1 = wheelGrain[base + 1] ?? 0;
      const wd0 = wheelDeriv[base] ?? 0;
      const wd1 = wheelDeriv[base + 1] ?? 0;
      const gVal = wg0 + (wg1 - wg0) * rf;
      const dVal = wd0 + (wd1 - wd0) * rf;

      const u = uOffset + x * invW * uSpan;
      const rigIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rigIdx < 0 ? 0 : Math.min(rigIdx, 511);
      const studioL = rigLight[cIdx] ?? 0;
      const specLobe = rigSpec[cIdx] ?? 0;

      const rawRib = Math.max(
        0,
        studioL * (0.5 + 0.56 * bevel) + (bevel - 0.5) * bevelContrast * (0.45 + 0.55 * studioL),
      );
      const pRib = rawRib * Math.sqrt(rawRib);
      const filmicRib = Math.min(1.0, (pRib / (pRib + 0.26)) * 1.2);
      const macroL = macroFloor + macroSpan * filmicRib;

      const localSpec = (0.45 + 0.65 * bevel) * (0.45 + 0.7 * specLobe);
      const arcMod = (dVal * 0.58 + gVal * 0.24) * arcContrast * (0.5 + 0.65 * studioL);
      const gDrive = dVal * localSpec;
      const glint = gDrive > 0.04 ? gDrive * gDrive * arcGlint : 0;

      const edgeMod = edgeStep > 0 ? edgeStep * (0.55 + 0.75 * studioL) : edgeStep;

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const ditherVal = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(macroL + edgeMod + arcMod + glint + ditherVal);
      out32[rowOff + x] = lut32[(L * 511) | 0] ?? 0;
    }
  }

  if (!isMacro && showChamfer) {
    applyTopCncChamfer(out32, W, H, palette, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigLight[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

function renderDiagonalBrushProcess(
  out32: Uint32Array,
  W: number,
  H: number,
  config: MetalFinishConfig,
  palette: ResolvedPalette,
  seed: number,
  isMacro: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
  lut32: Uint32Array,
): void {
  const cfg = config.grain;
  const geomNy = buildVerticalProfile(H, isMacro);

  const invW = 1 / Math.max(1, W - 1);
  const invH = 1 / Math.max(1, H - 1);
  const { light: rigLight, spec: rigSpec, rig } = getFinishRigLuts(config);

  const rad = ((cfg.angleDeg ?? 24) * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const vMin = Math.floor(-W * sinA) - 3;
  const vMax = Math.ceil(H * cosA) + 3;
  const numVRows = vMax - vMin + 1;

  const rowUStart = new Int32Array(numVRows);
  const rowULen = new Int32Array(numVRows);
  const rowOffset = new Int32Array(numVRows);

  let totalCells = 0;
  for (let ri = 0; ri < numVRows; ri++) {
    const vp = vMin + ri;
    const xLow = Math.max(0, Math.floor(-vp / sinA) - 4);
    const xHigh = Math.min(W, Math.ceil((H * cosA - vp) / sinA) + 4);
    if (xHigh < xLow) {
      rowUStart[ri] = 0;
      rowULen[ri] = 4;
      rowOffset[ri] = totalCells;
      totalCells += 4;
      continue;
    }
    const yAtLow = Math.max(0, Math.min(H, (xLow * sinA + vp) / cosA));
    const yAtHigh = Math.max(0, Math.min(H, (xHigh * sinA + vp) / cosA));
    const u0 = Math.floor(Math.min(xLow * cosA + yAtLow * sinA, xHigh * cosA + yAtHigh * sinA)) - 6;
    const u1 = Math.ceil(Math.max(xLow * cosA + yAtLow * sinA, xHigh * cosA + yAtHigh * sinA)) + 6;
    const len = Math.max(8, u1 - u0 + 1);
    rowUStart[ri] = u0;
    rowULen[ri] = len;
    rowOffset[ri] = totalCells;
    totalCells += len;
  }

  const diagH = ensureDiagField(totalCells);
  const lFine = Math.max(8, (cfg.lFine ?? 60) * grainScale);
  const lMed = Math.max(24, (cfg.lMed ?? 195) * grainScale);
  const aFine = Math.exp(-1 / lFine);
  const gFine = Math.sqrt(3 * (1 - aFine * aFine));
  const aMed = Math.exp(-1 / lMed);
  const gMed = Math.sqrt(3 * (1 - aMed * aMed));
  const wFine = cfg.wFine ?? 0.76;
  const wMed = cfg.wMed ?? 0.24;

  for (let ri = 0; ri < numVRows; ri++) {
    const len = rowULen[ri] ?? 0;
    const off = rowOffset[ri] ?? 0;
    let s = splitmix32(seed ^ Math.imul(ri + 131, 2654435761)) | 1;
    let ef = 0;
    let em = 0;
    for (let k = 0; k < 18; k++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      ef = aFine * ef + gFine * (((s << 16) >> 16) * 3.0517578125e-5);
      em = aMed * em + gMed * ((s >> 16) * 3.0517578125e-5);
    }
    for (let j = 0; j < len; j++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      ef = aFine * ef + gFine * (((s << 16) >> 16) * 3.0517578125e-5);
      em = aMed * em + gMed * ((s >> 16) * 3.0517578125e-5);
      diagH[off + j] = ef * wFine + em * wMed;
    }
  }

  const areaScale = (W * H) / (2360 * 80);
  const count = Math.max(
    36,
    Math.round(
      (((cfg.fineScratchCount ?? 255) + (cfg.medScratchCount ?? 78)) * areaScale) /
        Math.max(0.5, grainScale * 0.85),
    ),
  );
  const minLen = 30 * grainScale;
  const maxLen = 195 * grainScale;
  const scratchAmp = cfg.scratchAmp ?? 1.28;
  let sr = splitmix32(seed ^ 0x4cf5ad43) | 1;

  for (let i = 0; i < count; i++) {
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uR = (sr >>> 0) * 2.3283064365386963e-10;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uL = (sr >>> 0) * 2.3283064365386963e-10;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uP = (sr >>> 0) * 2.3283064365386963e-10;
    sr ^= sr << 13;
    sr ^= sr >>> 17;
    sr ^= sr << 5;
    const uA = (sr >>> 0) * 2.3283064365386963e-10;

    const ri = 1 + ((uR * Math.max(1, numVRows - 3)) | 0);
    const lenTop = rowULen[ri] ?? 0;
    const lenBot = rowULen[ri + 1] ?? 0;
    if (lenTop < 10 || lenBot < 10) continue;

    const sLen = (minLen + uL * (maxLen - minLen)) | 0;
    const uTopStart = rowUStart[ri] ?? 0;
    const offTop = rowOffset[ri] ?? 0;
    const uBotStart = rowUStart[ri + 1] ?? 0;
    const offBot = rowOffset[ri + 1] ?? 0;

    const uPick = uTopStart + ((uP * (lenTop + sLen) - sLen * 0.5) | 0);
    const polarity = (sr & 3) !== 0 ? 1 : -0.78;
    const amp = (0.45 + 0.85 * uA) * scratchAmp * polarity;
    const invSLen = 1 / Math.max(1, sLen);

    const uAStart = Math.max(uTopStart, uPick);
    const uBEnd = Math.min(uTopStart + lenTop, uPick + sLen);
    for (let u = uAStart; u < uBEnd; u++) {
      const t = (u - uPick) * invSLen;
      let env = 1;
      if (t < 0.2) {
        const q = t * 5;
        env = q * q * (3 - 2 * q);
      } else if (t > 0.8) {
        const q = (1 - t) * 5;
        env = q * q * (3 - 2 * q);
      }
      const vVal = amp * env;
      const topPos = offTop + (u - uTopStart);
      diagH[topPos] = (diagH[topPos] ?? 0) + vVal;
      const jBot = u - uBotStart;
      if (jBot >= 0 && jBot < lenBot) {
        const botPos = offBot + jBot;
        diagH[botPos] = (diagH[botPos] ?? 0) - 0.56 * vVal;
      }
    }
  }

  const normalY = cfg.normalY ?? 0.49;
  const microContrast = cfg.microContrast ?? 0.41;
  const glintGain = cfg.glintGain ?? 0.52;
  const bodyStrength = cfg.bodyStrength ?? 0.04;
  const macroFloor = cfg.macroFloor;
  const macroSpan = cfg.macroSpan;

  const { uOffset, uSpan } = isMacro ? computeMacroWindow(rig) : { uOffset: 0.0, uSpan: 1.0 };
  const lobeTilt = computePhysicalTiltShear(cfg.angleDeg ?? 24.0, W, H, uSpan);

  let dith = splitmix32(seed ^ 0x2f6e2b1) | 1;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    const gNy = geomNy[y] ?? 0;
    const ySin = y * sinA;
    const yCos = y * cosA;
    const tiltShift = (y * invH - 0.5) * lobeTilt;

    let up = ySin + 0.5;
    let vp = yCos - vMin;

    for (let x = 0; x < W; x++) {
      const r0 = vp | 0;
      const rf = vp - r0;
      const r1 = r0 + 1;

      const h0 = diagH[(rowOffset[r0] ?? 0) + ((up - (rowUStart[r0] ?? 0)) | 0)] ?? 0;
      const h1 = diagH[(rowOffset[r1] ?? 0) + ((up - (rowUStart[r1] ?? 0)) | 0)] ?? 0;

      const hCurr = h0 + (h1 - h0) * rf;
      const dHdv = (h1 - h0) * normalY;
      const ny = gNy + dHdv;

      const u = uOffset + x * invW * uSpan + tiltShift;
      const rigIdx = ((u + 0.15) * 393.0769) | 0;
      const cIdx = rigIdx < 0 ? 0 : Math.min(rigIdx, 511);
      const studioL = rigLight[cIdx] ?? 0;
      const specLobe = rigSpec[cIdx] ?? 0;

      const macroL = macroFloor + macroSpan * studioL;
      const absNy = ny < 0 ? -ny : ny;
      const envY = (0.5 * ny) / (1 + absNy * 1.25);

      const gDrive = dHdv * specLobe;
      let glint = 0;
      if (gDrive > 0.04) {
        glint = gDrive * gDrive * Math.sqrt(gDrive) * glintGain;
      }

      const microDelta =
        envY * microContrast * (0.48 + 0.62 * studioL) +
        glint +
        hCurr * bodyStrength * (0.5 + 0.58 * studioL);

      dith ^= dith << 13;
      dith ^= dith >>> 17;
      dith ^= dith << 5;
      const ditherVal = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

      const L = softCompressL(macroL + microDelta + ditherVal);
      out32[rowOff + x] = lut32[(L * 511) | 0] ?? 0;

      up += cosA;
      vp -= sinA;
    }
  }

  if (!isMacro && showChamfer) {
    applyTopCncChamfer(out32, W, H, palette, alphaByte, (u) => {
      const rIdx = ((u + 0.15) * 393.0769) | 0;
      return rigLight[rIdx < 0 ? 0 : Math.min(rIdx, 511)] ?? 0;
    });
  }
}

const SUNBURST_CACHE = new Map<MetalFinishId, SunburstLutPack>();

function getSunburstLuts(config: MetalFinishConfig, seed: number): SunburstLutPack {
  const cached = SUNBURST_CACHE.get(config.meta.id);
  if (cached) return cached;

  const cfg = config.grain;
  const N = cfg.rayBins ?? 2048;
  const bowtie = new Float32Array(N);
  const spec = new Float32Array(N);
  const rayG = new Float32Array(N);
  const rayD = new Float32Array(N);

  const p = cfg.bowtiePower ?? 2.2;
  const depth = cfg.bowtieDepth ?? 0.92;
  const phase = cfg.anglePhase ?? 0.2;
  const hdrAmbient = cfg.hdrAmbient ?? 0.1;

  for (let i = 0; i < N; i++) {
    const theta = (i / (N - 1)) * Math.PI;
    const c = Math.cos(2.0 * (theta - Math.PI * 0.5) + phase);
    const absC = Math.sqrt(c * c + 0.005);
    const wedges = absC ** p;

    const asym = 0.86 + 0.2 * Math.sin(theta * 1.5 - 0.35);
    const hdr = (1 - depth) * 0.32 + wedges * depth * asym + hdrAmbient;
    bowtie[i] = filmicSCurve(hdr, 1.62, 0.27);
  }

  for (let i = 0; i < N; i++) {
    const lCurr = bowtie[i] ?? 0;
    const peak = Math.max(0, (lCurr - 0.26) / 0.74);
    spec[i] = Math.min(1.2, 0.16 + peak * peak * 1.0);
  }

  const raw = new Float32Array(N);
  let s = splitmix32(seed ^ 0x5bf03635) | 1;
  let low = 0;
  let mid = 0;
  if (cfg.usePrefixFilter) {
    for (let i = 0; i < N; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const n1 = ((s << 16) >> 16) * 3.0517578125e-5;
      const n2 = (s >> 16) * 3.0517578125e-5;
      mid = 0.28 * mid + 0.72 * n1;
      low = 0.62 * low + 0.38 * n2;
      raw[i] = mid * 0.86 + low * 0.14;
    }
  } else {
    for (let i = 0; i < N; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const n1 = ((s << 16) >> 16) * 3.0517578125e-5;
      const n2 = (s >> 16) * 3.0517578125e-5;
      mid = 0.48 * mid + 0.52 * n1;
      low = 0.84 * low + 0.16 * n2;
      raw[i] = mid * 0.72 + low * 0.48;
    }
  }

  for (let i = 0; i < N; i++) {
    const l = raw[i > 0 ? i - 1 : 0] ?? 0;
    const c = raw[i] ?? 0;
    const r = raw[i < N - 1 ? i + 1 : N - 1] ?? 0;
    rayG[i] = 0.22 * l + 0.56 * c + 0.22 * r;
  }
  for (let i = 0; i < N; i++) {
    const prev = rayG[i > 0 ? i - 1 : 0] ?? 0;
    const next = rayG[i < N - 1 ? i + 1 : N - 1] ?? 0;
    rayD[i] = (next - prev) * 0.85;
  }

  let prefix2G: Float64Array | null = null;
  const PAD = 64;
  if (cfg.usePrefixFilter) {
    let mean = 0;
    for (let i = 0; i < N; i++) mean += rayG[i] ?? 0;
    mean /= N;

    const lenP = N + PAD * 2;
    prefix2G = new Float64Array(lenP + 2);
    let acc1 = 0;
    let acc2 = 0;
    prefix2G[0] = 0;
    for (let k = 0; k < lenP; k++) {
      const srcIdx = (((k - PAD) % N) + N) % N;
      acc1 += (rayG[srcIdx] ?? 0) - mean;
      acc2 += acc1;
      prefix2G[k + 1] = acc2;
    }
    prefix2G[lenP + 1] = acc2 + acc1;
  }

  const pack: SunburstLutPack = { N, PAD, bowtie, spec, rayG, rayD, prefix2G };
  SUNBURST_CACHE.set(config.meta.id, pack);
  return pack;
}

function renderSunburstProcess(
  out32: Uint32Array,
  W: number,
  H: number,
  config: MetalFinishConfig,
  palette: ResolvedPalette,
  seed: number,
  isMacro: boolean,
  showChamfer: boolean,
  alphaByte: number,
  lut32: Uint32Array,
): void {
  const cfg = config.grain;
  const { N, PAD, bowtie, spec, rayG, rayD, prefix2G } = getSunburstLuts(config, seed);

  const cx = isMacro ? W * 0.3 : W * (cfg.cxFrac ?? 0.46);
  const cy = isMacro ? -H * 1.18 : H * (cfg.cyMult ?? -2.7);

  const rayContrast = cfg.rayContrast ?? 0.4;
  const glintGain = cfg.glintGain ?? 0.52;
  const macroFloor = cfg.macroFloor;
  const macroSpan = cfg.macroSpan;
  const angToIdx = (N - 2) / Math.PI;
  const maxIdx = N - 1;

  let dith = splitmix32(seed ^ 0x62a9d9ed) | 1;

  if (prefix2G) {
    // O(1) Difference-of-Tents (DoT) exact C1 sinc^2 pixel-footprint bandpass (#03 Platinum 950)
    const h1Factor = 1.08 * angToIdx;
    const maxH1 = (PAD - 8) / 1.75;

    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const dy = y - cy;
      const dy2 = dy * dy;

      for (let x = 0; x < W; x++) {
        const dx = x - cx;
        const r = Math.sqrt(dx * dx + dy2);
        const theta = fastAtan2PosY(dy, dx);
        const aF = theta * angToIdx;
        const a0 = aF | 0;
        const af = aF - a0;

        const b0 = bowtie[a0] ?? 0;
        const bow = b0 + ((bowtie[a0 + 1] ?? b0) - b0) * af;
        const sp = spec[a0] ?? 0;

        const rawH1 = h1Factor / Math.max(r, 12);
        const h1 = rawH1 < 1.15 ? 1.15 : Math.min(rawH1, maxH1);
        const h2 = h1 * 1.65;

        const cPos = aF + PAD;
        const ci = cPos | 0;
        const cBase = prefix2G[ci] ?? 0;
        const p2C = cBase + ((prefix2G[ci + 1] ?? cBase) - cBase) * (cPos - ci);

        const l1 = cPos - h1;
        const r1 = cPos + h1;
        const l1i = l1 | 0;
        const r1i = r1 | 0;
        const l1Base = prefix2G[l1i] ?? 0;
        const r1Base = prefix2G[r1i] ?? 0;
        const p2L1 = l1Base + ((prefix2G[l1i + 1] ?? l1Base) - l1Base) * (l1 - l1i);
        const p2R1 = r1Base + ((prefix2G[r1i + 1] ?? r1Base) - r1Base) * (r1 - r1i);
        const tent1 = (p2R1 - 2 * p2C + p2L1) / (h1 * h1);

        const l2 = cPos - h2;
        const r2 = cPos + h2;
        const l2i = l2 | 0;
        const r2i = r2 | 0;
        const l2Base = prefix2G[l2i] ?? 0;
        const r2Base = prefix2G[r2i] ?? 0;
        const p2L2 = l2Base + ((prefix2G[l2i + 1] ?? l2Base) - l2Base) * (l2 - l2i);
        const p2R2 = r2Base + ((prefix2G[r2i + 1] ?? r2Base) - r2Base) * (r2 - r2i);
        const tent2 = (p2R2 - 2 * p2C + p2L2) / (h2 * h2);

        const normGain = Math.sqrt(h1 < 5.0 ? h1 * 0.72 : 3.6);
        const gVal = (tent1 - 0.82 * tent2) * normGain * 1.45;

        const macroL = macroFloor + macroSpan * bow;
        const gDrive = gVal * sp;
        let glint = 0;
        if (gDrive > 0.04) {
          glint = gDrive * gDrive * Math.sqrt(gDrive) * glintGain;
        }

        const microDelta = gVal * rayContrast * (0.48 + 0.68 * bow) + glint;

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const ditherVal = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

        const L = softCompressL(macroL + microDelta + ditherVal);
        out32[rowOff + x] = lut32[(L * 511) | 0] ?? 0;
      }
    }
  } else {
    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const dy = y - cy;

      for (let x = 0; x < W; x++) {
        const dx = x - cx;
        const theta = fastAtan2PosY(dy, dx);
        const aF = theta * angToIdx;
        const a0 = aF | 0;
        const af = aF - a0;

        const b0 = bowtie[a0] ?? 0;
        const bow = b0 + ((bowtie[a0 + 1] ?? b0) - b0) * af;
        const sp = spec[a0] ?? 0;

        const g0 = rayG[a0] ?? 0;
        const d0 = rayD[a0] ?? 0;
        const gVal = g0 + ((rayG[a0 + 1] ?? g0) - g0) * af;
        const dVal = d0 + ((rayD[a0 + 1] ?? d0) - d0) * af;

        const macroL = macroFloor + macroSpan * bow;
        const gDrive = dVal * sp;
        let glint = 0;
        if (gDrive > 0.04) {
          glint = gDrive * gDrive * Math.sqrt(gDrive) * glintGain;
        }

        const microDelta = (dVal * 0.58 + gVal * 0.34) * rayContrast * (0.45 + 0.7 * bow) + glint;

        dith ^= dith << 13;
        dith ^= dith >>> 17;
        dith ^= dith << 5;
        const ditherVal = ((dith & 255) - ((dith >>> 8) & 255)) * 0.000014;

        const L = softCompressL(macroL + microDelta + ditherVal);
        out32[rowOff + x] = lut32[(L * 511) | 0] ?? 0;
      }
    }
  }

  if (!isMacro && showChamfer) {
    applyTopCncChamfer(out32, W, H, palette, alphaByte, (_u, x) => {
      const theta = fastAtan2PosY(-cy, x - cx);
      const idx = Math.max(0, Math.min(maxIdx, (theta * angToIdx) | 0));
      return bowtie[idx] ?? 0;
    });
  }
}

function synthesizeFinishIntoImageData(
  imageData: ImageData,
  config: MetalFinishConfig,
  palette: ResolvedPalette,
  lutKey: string,
  isMacro: boolean,
  grainScale: number,
  showChamfer: boolean,
  alphaByte: number,
): void {
  const W = imageData.width;
  const H = imageData.height;
  const seed = hashString(config.meta.id) ^ 0x20261228;
  const lut32 = buildConductorLut32(lutKey, palette, alphaByte);
  const out32 = new Uint32Array(imageData.data.buffer, imageData.data.byteOffset, W * H);

  switch (config.meta.process) {
    case "linear-fine":
    case "linear-coarse":
    case "linear-gunmetal":
      renderLinearProcess(
        out32,
        W,
        H,
        config,
        palette,
        seed,
        isMacro,
        grainScale,
        showChamfer,
        alphaByte,
        lut32,
      );
      break;
    case "bead-hairline":
      renderBeadHairlineProcess(
        out32,
        W,
        H,
        config,
        palette,
        seed,
        isMacro,
        grainScale,
        showChamfer,
        alphaByte,
        lut32,
      );
      break;
    case "cross-brushed":
      renderCrossBrushedProcess(
        out32,
        W,
        H,
        config,
        palette,
        seed,
        isMacro,
        grainScale,
        showChamfer,
        alphaByte,
        lut32,
      );
      break;
    case "damascus-brushed":
      renderDamascusProcess(
        out32,
        W,
        H,
        config,
        palette,
        seed,
        isMacro,
        grainScale,
        showChamfer,
        alphaByte,
        lut32,
      );
      break;
    case "geneva-stripes":
      renderGenevaStripesProcess(
        out32,
        W,
        H,
        config,
        palette,
        seed,
        isMacro,
        grainScale,
        showChamfer,
        alphaByte,
        lut32,
      );
      break;
    case "diagonal-brush":
      renderDiagonalBrushProcess(
        out32,
        W,
        H,
        config,
        palette,
        seed,
        isMacro,
        grainScale,
        showChamfer,
        alphaByte,
        lut32,
      );
      break;
    case "sunburst":
    case "sunburst-satin":
      renderSunburstProcess(
        out32,
        W,
        H,
        config,
        palette,
        seed,
        isMacro,
        showChamfer,
        alphaByte,
        lut32,
      );
      break;
  }
}

// ── Public Canvas Rendering API ─────────────────────────────────────────────

export function renderMetalBarToCanvas(
  canvas: HTMLCanvasElement,
  finishId: MetalFinishId,
  opts: RenderMetalBarOptions,
): boolean {
  const config = CONFIG_MAP.get(finishId);
  if (!config) return false;

  const rawDpr = opts.dpr ?? 1;
  const clampedDpr = Math.max(1, Math.min(2, Number.isFinite(rawDpr) ? rawDpr : 1));
  const pw = Math.max(16, Math.min(2400, Math.round(opts.widthCss * clampedDpr)));
  const ph = Math.max(16, Math.min(128, Math.round(opts.heightCss * clampedDpr)));

  const rawAlpha = opts.glassAlpha;
  const clampedAlpha =
    rawAlpha !== undefined && Number.isFinite(rawAlpha)
      ? Math.max(0.55, Math.min(1.0, rawAlpha))
      : 1;
  const alphaByte =
    clampedAlpha < 0.999 ? Math.max(140, Math.min(255, Math.round(255 * clampedAlpha))) : 255;

  const trimmedHex = opts.customBaseHex?.trim().toLowerCase();
  const validCustomHex = trimmedHex && HEX_6_RE.test(trimmedHex) ? trimmedHex : undefined;
  const showChamfer = opts.showChamfer ?? true;

  const alphaKey = String(alphaByte);
  const customKey = validCustomHex ?? "";
  const chamferKey = showChamfer ? "1" : "0";
  const sig = `${finishId}|${pw}x${ph}|${alphaKey}|${customKey}|${chamferKey}`;

  if (
    canvas.dataset.metalSig === sig &&
    canvas.width === pw &&
    canvas.height === ph &&
    !canvas.hidden
  ) {
    return false;
  }

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }

  if (!ctx) {
    canvas.dataset.metalFinish = finishId;
    canvas.dataset.metalSig = sig;
    canvas.hidden = false;
    return false;
  }

  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;

  const imageData = ctx.createImageData(pw, ph);
  const palette = resolvePalette(config, validCustomHex);
  const lutKey = `${finishId}|${alphaKey}|${customKey}`;
  const grainScale = clampedDpr * 0.5;

  synthesizeFinishIntoImageData(
    imageData,
    config,
    palette,
    lutKey,
    false,
    grainScale,
    showChamfer,
    alphaByte,
  );

  ctx.putImageData(imageData, 0, 0);
  canvas.dataset.metalFinish = finishId;
  canvas.dataset.metalSig = sig;
  canvas.hidden = false;
  return true;
}

export function renderMetalSwatchToCanvas(
  canvas: HTMLCanvasElement,
  finishId: MetalFinishId,
  widthCss: number,
  heightCss: number,
  dpr?: number,
): boolean {
  const config = CONFIG_MAP.get(finishId);
  if (!config) return false;

  const rawDpr = dpr ?? 1;
  const clampedDpr = Math.max(1, Math.min(2, Number.isFinite(rawDpr) ? rawDpr : 1));
  const pw = Math.max(32, Math.min(480, Math.round(widthCss * clampedDpr)));
  const ph = Math.max(24, Math.min(140, Math.round(heightCss * clampedDpr)));
  const sig = `swatch|${finishId}|${pw}x${ph}`;

  if (
    canvas.dataset.metalSig === sig &&
    canvas.width === pw &&
    canvas.height === ph &&
    !canvas.hidden
  ) {
    return false;
  }

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }

  if (!ctx) {
    canvas.dataset.metalFinish = finishId;
    canvas.dataset.metalSig = sig;
    canvas.hidden = false;
    return false;
  }

  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;

  const imageData = ctx.createImageData(pw, ph);
  const palette = resolvePalette(config);
  const lutKey = `${finishId}|255|`;
  const grainScale = Math.max(0.55, clampedDpr * 0.45);

  synthesizeFinishIntoImageData(imageData, config, palette, lutKey, true, grainScale, false, 255);

  ctx.putImageData(imageData, 0, 0);
  canvas.dataset.metalFinish = finishId;
  canvas.dataset.metalSig = sig;
  canvas.hidden = false;
  return true;
}

export function clearMetalCanvas(canvas: HTMLCanvasElement): void {
  canvas.hidden = true;
  if (canvas.width !== 0) canvas.width = 0;
  if (canvas.height !== 0) canvas.height = 0;
  delete canvas.dataset.metalSig;
  delete canvas.dataset.metalFinish;
}
