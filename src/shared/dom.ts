import { firstGrapheme, sanitizeAccentHex } from "./defaults";
import type { AccentPreset, HighlightRange } from "./types";

/**
 * Zero-innerHTML, 100% Trusted-Types-safe DOM, SVG, highlight & WCAG 2.1 color utilities.
 * Never uses innerHTML, outerHTML, or insertAdjacentHTML anywhere.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

export interface ElOptions {
  className?: string;
  id?: string;
  text?: string;
  title?: string;
  type?: string;
  attrs?: Record<string, string>;
  dataset?: Record<string, string>;
  on?: Partial<Record<keyof HTMLElementEventMap, (ev: Event) => void>>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts?: ElOptions,
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts) {
    if (opts.className) node.className = opts.className;
    if (opts.id) node.id = opts.id;
    if (opts.text !== undefined) node.textContent = opts.text;
    if (opts.title !== undefined) node.title = opts.title;
    if (opts.type && "type" in node) {
      (node as HTMLButtonElement | HTMLInputElement).type = opts.type;
    }
    if (opts.attrs) {
      for (const [k, v] of Object.entries(opts.attrs)) {
        node.setAttribute(k, v);
      }
    }
    if (opts.dataset) {
      for (const [k, v] of Object.entries(opts.dataset)) {
        node.dataset[k] = v;
      }
    }
    if (opts.on) {
      for (const [eventName, handler] of Object.entries(opts.on)) {
        if (handler) {
          node.addEventListener(eventName, handler);
        }
      }
    }
  }
  for (const child of children) {
    if (!child) continue;
    if (typeof child === "string") {
      node.appendChild(document.createTextNode(child));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

export interface SvgPathSpec {
  tag?: "path" | "circle" | "rect" | "line" | "polyline" | "polygon";
  attrs: Record<string, string>;
}

export function svgIcon(
  shapes: SvgPathSpec[],
  size = 16,
  viewBox = "0 0 24 24",
  className?: string,
): SVGSVGElement {
  const root = document.createElementNS(SVG_NS, "svg");
  root.setAttribute("width", String(size));
  root.setAttribute("height", String(size));
  root.setAttribute("viewBox", viewBox);
  root.setAttribute("fill", "none");
  root.setAttribute("stroke", "currentColor");
  root.setAttribute("stroke-width", "1.9");
  root.setAttribute("stroke-linecap", "round");
  root.setAttribute("stroke-linejoin", "round");
  root.setAttribute("aria-hidden", "true");
  if (className) root.setAttribute("class", className);

  for (const shape of shapes) {
    const child = document.createElementNS(SVG_NS, shape.tag ?? "path");
    for (const [k, v] of Object.entries(shape.attrs)) {
      child.setAttribute(k, v);
    }
    root.appendChild(child);
  }
  return root;
}

// ============================================================================
// Exact WCAG 2.1 Color Math & Mathematically Guaranteed Accent Token Solver
// ============================================================================

type Rgb = readonly [number, number, number];

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(r: number, g: number, b: number): number {
  return (
    0.2126 * srgbToLinear(r / 255) + 0.7152 * srgbToLinear(g / 255) + 0.0722 * srgbToLinear(b / 255)
  );
}

export function contrastRatioFromLum(l1: number, l2: number): number {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function parseHexRgb(hex: string): Rgb {
  const clean = sanitizeAccentHex(hex);
  return [
    Number.parseInt(clean.slice(1, 3), 16),
    Number.parseInt(clean.slice(3, 5), 16),
    Number.parseInt(clean.slice(5, 7), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r255: number, g255: number, b255: number): [number, number, number] {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(hueDeg: number, s: number, l: number): Rgb {
  const h = ((hueDeg % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function compositeOver(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  return [
    Math.round(alpha * fg[0] + (1 - alpha) * bg[0]),
    Math.round(alpha * fg[1] + (1 - alpha) * bg[1]),
    Math.round(alpha * fg[2] + (1 - alpha) * bg[2]),
  ];
}

export interface AccentTokens {
  accent: string;
  accentHover: string;
  accentText: string;
  accentFg: string;
  accentSoft: string;
  accentGlow: string;
  fgContrast: number;
  textContrast: number;
}

export interface AccentPresetOption {
  id: Exclude<AccentPreset, "custom">;
  label: string;
  swatchHex: string;
  light: AccentTokens;
  dark: AccentTokens;
}

const DARK_FG_HEX = "#050507";
const DARK_FG_LUM = relativeLuminance(5, 5, 7);

function buildPresetTokens(
  accent: string,
  accentHover: string,
  accentText: string,
  accentFg: string,
  accentSoft: string,
  accentGlow: string,
  isDark: boolean,
): AccentTokens {
  const [ar, ag, ab] = parseHexRgb(accent);
  const [fr, fg, fb] = parseHexRgb(accentFg);
  const [tr, tg, tb] = parseHexRgb(accentText);
  const bgLum = isDark ? relativeLuminance(41, 42, 45) : relativeLuminance(241, 243, 244);
  return {
    accent,
    accentHover,
    accentText,
    accentFg,
    accentSoft,
    accentGlow,
    fgContrast: contrastRatioFromLum(relativeLuminance(ar, ag, ab), relativeLuminance(fr, fg, fb)),
    textContrast: contrastRatioFromLum(relativeLuminance(tr, tg, tb), bgLum),
  };
}

export const ACCENT_PRESET_OPTIONS: readonly AccentPresetOption[] = [
  {
    id: "blue",
    label: "Chrome Blue",
    swatchHex: "#1a73e8",
    light: buildPresetTokens(
      "#1a73e8",
      "#1765cc",
      "#1558b0",
      "#ffffff",
      "rgba(26, 115, 232, 0.13)",
      "rgba(26, 115, 232, 0.28)",
      false,
    ),
    dark: buildPresetTokens(
      "#8ab4f8",
      "#aecbfa",
      "#a8c7fa",
      "#202124",
      "rgba(138, 180, 248, 0.18)",
      "rgba(138, 180, 248, 0.34)",
      true,
    ),
  },
  {
    id: "indigo",
    label: "Indigo",
    swatchHex: "#4f46e5",
    light: buildPresetTokens(
      "#4f46e5",
      "#4338ca",
      "#3730a3",
      "#ffffff",
      "rgba(79, 70, 229, 0.12)",
      "rgba(79, 70, 229, 0.28)",
      false,
    ),
    dark: buildPresetTokens(
      "#a5b4fc",
      "#c7d2fe",
      "#c7d2fe",
      "#18191c",
      "rgba(165, 180, 252, 0.18)",
      "rgba(165, 180, 252, 0.34)",
      true,
    ),
  },
  {
    id: "emerald",
    label: "Emerald",
    swatchHex: "#047857",
    light: buildPresetTokens(
      "#047857",
      "#065f46",
      "#065f46",
      "#ffffff",
      "rgba(4, 120, 87, 0.12)",
      "rgba(4, 120, 87, 0.26)",
      false,
    ),
    dark: buildPresetTokens(
      "#6ee7b7",
      "#a7f3d0",
      "#6ee7b7",
      "#18191c",
      "rgba(110, 231, 183, 0.17)",
      "rgba(110, 231, 183, 0.32)",
      true,
    ),
  },
  {
    id: "violet",
    label: "Violet",
    swatchHex: "#7c3aed",
    light: buildPresetTokens(
      "#7c3aed",
      "#6d28d9",
      "#5b21b6",
      "#ffffff",
      "rgba(124, 58, 237, 0.12)",
      "rgba(124, 58, 237, 0.28)",
      false,
    ),
    dark: buildPresetTokens(
      "#c4b5fd",
      "#ddd6fe",
      "#d8b4fe",
      "#18191c",
      "rgba(196, 181, 253, 0.18)",
      "rgba(196, 181, 253, 0.34)",
      true,
    ),
  },
  {
    id: "rose",
    label: "Rose",
    swatchHex: "#e11d48",
    light: buildPresetTokens(
      "#e11d48",
      "#be123c",
      "#be123c",
      "#ffffff",
      "rgba(225, 29, 72, 0.12)",
      "rgba(225, 29, 72, 0.26)",
      false,
    ),
    dark: buildPresetTokens(
      "#fda4af",
      "#fecdd3",
      "#fda4af",
      "#18191c",
      "rgba(253, 164, 175, 0.18)",
      "rgba(253, 164, 175, 0.34)",
      true,
    ),
  },
  {
    id: "amber",
    label: "Amber",
    swatchHex: "#b45309",
    light: buildPresetTokens(
      "#b45309",
      "#92400e",
      "#92400e",
      "#ffffff",
      "rgba(180, 83, 9, 0.12)",
      "rgba(180, 83, 9, 0.26)",
      false,
    ),
    dark: buildPresetTokens(
      "#fbbf24",
      "#fcd34d",
      "#fcd34d",
      "#18191c",
      "rgba(251, 191, 36, 0.17)",
      "rgba(251, 191, 36, 0.32)",
      true,
    ),
  },
  {
    id: "slate",
    label: "Slate",
    swatchHex: "#334155",
    light: buildPresetTokens(
      "#334155",
      "#1e293b",
      "#334155",
      "#ffffff",
      "rgba(51, 65, 85, 0.11)",
      "rgba(51, 65, 85, 0.24)",
      false,
    ),
    dark: buildPresetTokens(
      "#cbd5e1",
      "#e2e8f0",
      "#cbd5e1",
      "#18191c",
      "rgba(203, 213, 225, 0.16)",
      "rgba(203, 213, 225, 0.30)",
      true,
    ),
  },
];

const ACCENT_PRESET_MAP = new Map<string, AccentPresetOption>(
  ACCENT_PRESET_OPTIONS.map((p) => [p.id, p]),
);

/**
 * Derives mathematically guaranteed WCAG 2.1 AA accent tokens for any preset OR any of 16.7M custom #rrggbb hexes.
 * - accentFg strictly >= 4.50:1 on accent (via #ffffff vs #050507 crossover at L = 0.1833)
 * - accentText strictly >= 4.70:1 on surface AND accent-soft in both light & dark themes
 */
export function deriveAccentTokens(
  preset: AccentPreset,
  customHex: string,
  isDark: boolean,
): AccentTokens {
  if (preset !== "custom") {
    const found = ACCENT_PRESET_MAP.get(preset);
    if (found) return isDark ? found.dark : found.light;
  }

  const safeHex = sanitizeAccentHex(customHex);
  const [r, g, b] = parseHexRgb(safeHex);
  const [h, s, l] = rgbToHsl(r, g, b);
  const accentLum = relativeLuminance(r, g, b);

  const crWhite = contrastRatioFromLum(1.0, accentLum);
  const crDark = contrastRatioFromLum(accentLum, DARK_FG_LUM);
  const useWhiteFg = crWhite >= 4.5 || crWhite >= crDark;
  const accentFg = useWhiteFg ? "#ffffff" : DARK_FG_HEX;
  const fgContrast = useWhiteFg ? crWhite : crDark;

  const hoverL = useWhiteFg ? Math.max(0, l - 0.06) : Math.min(1, l + 0.06);
  const [hr, hg, hb] = hslToRgb(h, s, hoverL);
  const accentHover = rgbToHex(hr, hg, hb);

  const softAlpha = isDark ? 0.2 : 0.14;
  const glowAlpha = isDark ? 0.34 : 0.28;
  const softRgb: Rgb =
    isDark && accentLum < 0.06 ? hslToRgb(h, Math.min(s, 0.84), 0.48) : [r, g, b];
  const accentSoft = `rgba(${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}, ${softAlpha})`;
  const accentGlow = `rgba(${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}, ${glowAlpha})`;

  let textHex = safeHex;
  let textContrast: number;

  if (!isDark) {
    const compWhite = compositeOver(softRgb, softAlpha, [255, 255, 255]);
    const compMuted = compositeOver(softRgb, softAlpha, [241, 243, 244]);
    const worstBgLum = Math.min(
      relativeLuminance(compWhite[0], compWhite[1], compWhite[2]),
      relativeLuminance(compMuted[0], compMuted[1], compMuted[2]),
      relativeLuminance(241, 243, 244),
    );
    const initialCr = contrastRatioFromLum(accentLum, worstBgLum);
    if (initialCr >= 4.7) {
      textContrast = initialCr;
    } else {
      let lo = 0;
      let hi = l;
      let bestL = 0;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        const [mr, mg, mb] = hslToRgb(h, s, mid);
        const cr = contrastRatioFromLum(relativeLuminance(mr, mg, mb), worstBgLum);
        if (cr >= 4.7) {
          bestL = mid;
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const [tr, tg, tb] = hslToRgb(h, s, bestL);
      textHex = rgbToHex(tr, tg, tb);
      textContrast = contrastRatioFromLum(relativeLuminance(tr, tg, tb), worstBgLum);
    }
  } else {
    const compDark = compositeOver(softRgb, softAlpha, [41, 42, 45]);
    const worstBgLum = Math.max(
      relativeLuminance(compDark[0], compDark[1], compDark[2]),
      relativeLuminance(41, 42, 45),
    );
    const initialCr = contrastRatioFromLum(accentLum, worstBgLum);
    if (initialCr >= 4.7) {
      textContrast = initialCr;
    } else {
      const darkS = Math.min(s, 0.84);
      let lo = l;
      let hi = 1;
      let bestL = 1;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        const [mr, mg, mb] = hslToRgb(h, darkS, mid);
        const cr = contrastRatioFromLum(relativeLuminance(mr, mg, mb), worstBgLum);
        if (cr >= 4.7) {
          bestL = mid;
          hi = mid;
        } else {
          lo = mid;
        }
      }
      const [tr, tg, tb] = hslToRgb(h, darkS, bestL);
      textHex = rgbToHex(tr, tg, tb);
      textContrast = contrastRatioFromLum(relativeLuminance(tr, tg, tb), worstBgLum);
    }
  }

  return {
    accent: safeHex,
    accentHover,
    accentText: textHex,
    accentFg,
    accentSoft,
    accentGlow,
    fgContrast,
    textContrast,
  };
}

export function applyAccentTokensToElement(
  target: HTMLElement,
  tokens: AccentTokens,
  prefix: "--hb-" | "--" = "--hb-",
): void {
  target.style.setProperty(`${prefix}accent`, tokens.accent);
  target.style.setProperty(`${prefix}accent-hover`, tokens.accentHover);
  target.style.setProperty(`${prefix}accent-text`, tokens.accentText);
  target.style.setProperty(`${prefix}accent-fg`, tokens.accentFg);
  target.style.setProperty(`${prefix}accent-soft`, tokens.accentSoft);
  target.style.setProperty(`${prefix}accent-glow`, tokens.accentGlow);
}

/**
 * Exact WCAG 2.1 contrast ratio of white (#ffffff) over hsl(h, s%, l%).
 */
export function whiteContrastOnHsl(hueDeg: number, satPct: number, lightPct: number): number {
  const [r, g, b] = hslToRgb(hueDeg, satPct / 100, lightPct / 100);
  return 1.05 / (relativeLuminance(r, g, b) + 0.05);
}

/**
 * Compute an HSL lightness for `hue` mathematically guaranteed to achieve >= 4.7:1 contrast with white.
 */
export function accessibleMonogramLightness(hue: number, satPct = 64): number {
  let l = 44;
  while (l > 20 && whiteContrastOnHsl(hue, satPct, l) < 4.7) {
    l -= 2;
  }
  return l;
}

/**
 * Mathematically guaranteed WCAG AA (>= 4.7:1 across ALL 360 hues) SVG monogram badge.
 */
export function createMonogramIcon(letter: string, hue: number, size = 16): SVGSVGElement {
  const safeHue = ((Math.round(hue) % 360) + 360) % 360;
  const lightness = accessibleMonogramLightness(safeHue, 64);

  const root = document.createElementNS(SVG_NS, "svg");
  root.setAttribute("width", String(size));
  root.setAttribute("height", String(size));
  root.setAttribute("viewBox", "0 0 16 16");
  root.setAttribute("aria-hidden", "true");

  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", "0.5");
  bg.setAttribute("y", "0.5");
  bg.setAttribute("width", "15");
  bg.setAttribute("height", "15");
  bg.setAttribute("rx", "3.5");
  bg.setAttribute("fill", `hsl(${safeHue}, 64%, ${lightness}%)`);
  root.appendChild(bg);

  const label = document.createElementNS(SVG_NS, "text");
  label.setAttribute("x", "8");
  label.setAttribute("y", "11.5");
  label.setAttribute("text-anchor", "middle");
  label.setAttribute("fill", "#ffffff");
  label.setAttribute("font-size", "9.5");
  label.setAttribute("font-weight", "700");
  label.setAttribute("font-family", "system-ui, -apple-system, sans-serif");
  label.textContent = firstGrapheme(letter);
  root.appendChild(label);

  return root;
}

// ============================================================================
// Zero-innerHTML Search Highlight Renderers (100% Trusted Types Safe)
// ============================================================================

/**
 * Appends `text` into `parent`, wrapping UTF-16 half-open `[start, end)` ranges in `<mark>`.
 * Zero `innerHTML`; resilient to empty, out-of-bounds, or overlapping ranges.
 */
export function appendHighlightedText(
  parent: HTMLElement,
  text: string,
  ranges?: ReadonlyArray<HighlightRange>,
  markClass = "hb-match",
): void {
  if (!ranges || ranges.length === 0) {
    parent.appendChild(document.createTextNode(text));
    return;
  }
  let cursor = 0;
  const len = text.length;
  for (const [rawStart, rawEnd] of ranges) {
    const start = Math.max(cursor, Math.min(len, rawStart));
    const end = Math.max(start, Math.min(len, rawEnd));
    if (start > cursor) {
      parent.appendChild(document.createTextNode(text.slice(cursor, start)));
    }
    if (end > start) {
      const mark = document.createElement("mark");
      mark.className = markClass;
      mark.textContent = text.slice(start, end);
      parent.appendChild(mark);
      cursor = end;
    }
  }
  if (cursor < len) {
    parent.appendChild(document.createTextNode(text.slice(cursor)));
  }
}

/**
 * Highlights whitespace-delimited query tokens directly in `text` (used in Options live filter
 * and as a pure-DOM fallback when precomputed WASM spans aren't supplied).
 */
export function appendQueryHighlightedText(
  parent: HTMLElement,
  text: string,
  query: string,
  markClass = "hb-match",
): void {
  const tokens = Array.from(
    new Set(
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 0),
    ),
  ).slice(0, 16);
  if (tokens.length === 0 || !text) {
    parent.appendChild(document.createTextNode(text));
    return;
  }

  // Length-preserving lowercase mapping so UTF-16 slice offsets stay 1:1 with `text`
  const lower = text.toLowerCase();
  const safeLower =
    lower.length === text.length
      ? lower
      : Array.from(text, (ch) => {
          const l = ch.toLowerCase();
          return l.length === ch.length ? l : ch;
        }).join("");

  const rawRanges: Array<[number, number]> = [];
  for (const tok of tokens) {
    let from = 0;
    let foundAny = false;
    let hits = 0;
    while (from < safeLower.length && hits < 8) {
      const idx = safeLower.indexOf(tok, from);
      if (idx < 0) break;
      rawRanges.push([idx, idx + tok.length]);
      from = idx + tok.length;
      foundAny = true;
      hits++;
    }
    if (!foundAny) {
      // Greedy subsequence fallback
      let pos = 0;
      const sub: Array<[number, number]> = [];
      let allMatched = true;
      for (const ch of tok) {
        const idx = safeLower.indexOf(ch, pos);
        if (idx < 0) {
          allMatched = false;
          break;
        }
        sub.push([idx, idx + ch.length]);
        pos = idx + ch.length;
      }
      if (allMatched) {
        for (const r of sub) rawRanges.push(r);
      }
    }
  }

  if (rawRanges.length === 0) {
    parent.appendChild(document.createTextNode(text));
    return;
  }

  rawRanges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [];
  for (const r of rawRanges) {
    const prev = merged[merged.length - 1];
    if (prev && r[0] <= prev[1]) {
      if (r[1] > prev[1]) prev[1] = r[1];
    } else {
      merged.push([r[0], r[1]]);
    }
  }
  appendHighlightedText(parent, text, merged, markClass);
}

export function clearNode(node: Element | DocumentFragment): void {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function isActiveElementInShadow(target: Element): boolean {
  const root = target.getRootNode();
  if (root instanceof ShadowRoot || root instanceof Document) {
    return root.activeElement === target;
  }
  return document.activeElement === target;
}

/**
 * Attaches unobtrusive, GPU-composited pointer-tracked 3D micro-tilt and directional specular
 * sheen coordinates (`--rx`, `--ry`, `--sx`, `--sy`, `data-tilting="true"`) to an interactive card.
 * Skips touch pointers and reduced-motion automatically; zero idle rAF loops; resets to crisp
 * resting state (`transform: none`) on pointer leave, cancel, or window blur.
 */
export function attachTactileTilt(
  card: HTMLElement,
  maxDeg = 2.8,
  isDisabled: () => boolean = () => false,
): () => void {
  const safeMax = Math.max(0.5, Math.min(4, maxDeg));
  let rafId: number | null = null;
  let lastX = 0;
  let lastY = 0;
  let rect: DOMRect | null = null;

  const canTilt = (e?: PointerEvent): boolean => {
    if (isDisabled()) return false;
    if (e && e.pointerType !== "mouse" && e.pointerType !== "pen") return false;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    }
    return true;
  };

  const reset = (): void => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    rect = null;
    delete card.dataset.tilting;
    card.style.removeProperty("--rx");
    card.style.removeProperty("--ry");
  };

  const onEnter = (e: PointerEvent): void => {
    if (!canTilt(e)) return;
    rect = card.getBoundingClientRect();
  };

  const onMove = (e: PointerEvent): void => {
    if (!canTilt(e)) {
      if (card.dataset.tilting) reset();
      return;
    }
    lastX = e.clientX;
    lastY = e.clientY;
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      const r = rect ?? card.getBoundingClientRect();
      rect = r;
      if (r.width <= 0 || r.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (lastX - r.left) / r.width));
      const ny = Math.max(0, Math.min(1, (lastY - r.top) / r.height));
      const rx = ((0.5 - ny) * (safeMax * 2)).toFixed(2);
      const ry = ((nx - 0.5) * (safeMax * 2)).toFixed(2);
      card.style.setProperty("--rx", `${rx}deg`);
      card.style.setProperty("--ry", `${ry}deg`);
      card.style.setProperty("--sx", `${(nx * 100).toFixed(1)}%`);
      card.style.setProperty("--sy", `${(ny * 100).toFixed(1)}%`);
      card.dataset.tilting = "true";
    });
  };

  card.addEventListener("pointerenter", onEnter, { passive: true });
  card.addEventListener("pointermove", onMove, { passive: true });
  card.addEventListener("pointerleave", reset, { passive: true });
  card.addEventListener("pointercancel", reset, { passive: true });
  window.addEventListener("blur", reset, { passive: true });

  return () => {
    reset();
    card.removeEventListener("pointerenter", onEnter);
    card.removeEventListener("pointermove", onMove);
    card.removeEventListener("pointerleave", reset);
    card.removeEventListener("pointercancel", reset);
    window.removeEventListener("blur", reset);
  };
}
