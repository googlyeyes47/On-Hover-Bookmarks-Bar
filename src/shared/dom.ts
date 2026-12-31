import {
  BROWSER_THEME_PRESET_MAP,
  firstGrapheme,
  normalizeThemeColor,
  sanitizeAccentHex,
  sanitizeOptionalHex,
} from "./defaults";
import type {
  AccentPreset,
  BrowserThemeColors,
  FolderIconStyle,
  HighlightRange,
  ResolvedStudioTheme,
  Settings,
  StudioThemeMode,
} from "./types";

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

/**
 * Returns crisp, vector-exact SVG shape definitions for each configurable Folder Icon Style.
 */
export function folderIconShapes(style: FolderIconStyle): SvgPathSpec[] {
  if (style === "filled") {
    return [
      {
        attrs: {
          d: "M2.5 6.8A2.3 2.3 0 0 1 4.8 4.5h4.3c.55 0 1.07.24 1.43.66l1.17 1.34h7.5a2.3 2.3 0 0 1 2.3 2.3v8.4a2.3 2.3 0 0 1-2.3 2.3H4.8a2.3 2.3 0 0 1-2.3-2.3V6.8z",
          fill: "currentColor",
          "fill-opacity": "0.96",
          stroke: "none",
        },
      },
    ];
  }
  if (style === "minimal") {
    return [
      {
        attrs: {
          d: "M3 7.5A1.5 1.5 0 0 1 4.5 6h4l1.6 1.8h9.4A1.5 1.5 0 0 1 21 9.3v8.2a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-10z",
          fill: "none",
          "stroke-width": "1.2",
        },
      },
    ];
  }
  // Classic two-tone Chrome bookmark folder with distinct upper tab crease line
  return [
    {
      attrs: {
        d: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z",
        fill: "currentColor",
        "fill-opacity": "0.24",
        "stroke-width": "1.75",
      },
    },
    {
      attrs: {
        d: "M3 10 L21 10",
        fill: "none",
        "stroke-width": "1.4",
      },
    },
  ];
}

export interface StudioThemeContext {
  settings?: Settings;
  browserTheme?: BrowserThemeColors | null;
}

const BROWSER_STUDIO_OVERRIDE_PROPS = [
  "--bg",
  "--rail",
  "--bg-subtle",
  "--bg-well",
  "--card",
  "--card-elevated",
  "--surface",
  "--surface-2",
  "--border",
  "--border-strong",
  "--control-border",
  "--text",
  "--ink",
  "--muted",
  "--accent",
  "--accent-hover",
  "--accent-text",
  "--accent-fg",
  "--accent-soft",
  "--accent-glow",
] as const;

/**
 * Resolves a configurable `StudioThemeMode` to a concrete palette key.
 * - `"auto"` (Match OS Theme): tracks OS dark/light (`warm-obsidian` / `warm-paper`).
 * - `"browser"` (Match Browser Theme): tracks browser theme dark/light polarity
 *   (`architectural-dark` / `architectural-light`), paired with live browser surface tokens when available.
 */
export function resolveStudioTheme(
  mode: StudioThemeMode,
  prefersDark: boolean,
  browserIsDark?: boolean | null,
): ResolvedStudioTheme {
  if (mode === "auto") {
    return prefersDark ? "warm-obsidian" : "warm-paper";
  }
  if (mode === "browser") {
    const dark = typeof browserIsDark === "boolean" ? browserIsDark : prefersDark;
    return dark ? "architectural-dark" : "architectural-light";
  }
  return mode;
}

/**
 * Applies the resolved Settings theme (`data-studio-theme`) and native `color-scheme`
 * onto an extension page document (`options.html`, `popup.html`, `welcome.html`).
 * When `mode === "browser"`, harmonizes page surfaces with live `browser.theme` or the
 * user's matched Chrome Theme Swatch / EyeDropper color (with WCAG 2.1 AA guarantees).
 */
export function applyStudioThemeToDocument(
  mode: StudioThemeMode,
  doc: Document = document,
  context?: StudioThemeContext,
): ResolvedStudioTheme {
  const prefersDark =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true;

  let browserTokens: SurfaceThemeTokens | null = null;
  if (mode === "browser") {
    if (context?.settings) {
      browserTokens = resolveEffectiveSurfaceTokens(
        context.settings,
        context.browserTheme,
        prefersDark,
      );
    } else {
      const liveToolbar = context?.browserTheme?.toolbar ?? context?.browserTheme?.frame;
      if (liveToolbar) {
        browserTokens = deriveSurfaceThemeTokens(
          liveToolbar,
          context?.browserTheme?.popup ?? "",
          context?.browserTheme?.bookmarkText ?? "",
          prefersDark,
        );
      }
    }
  }

  const resolved = resolveStudioTheme(mode, prefersDark, browserTokens?.menuIsDark ?? null);
  const isDark = resolved === "warm-obsidian" || resolved === "architectural-dark";
  const rootEl = doc.documentElement;
  rootEl.dataset.studioTheme = resolved;
  rootEl.dataset.studioThemeMode = mode;
  rootEl.style.colorScheme = isDark ? "dark" : "light";

  if (mode === "browser" && browserTokens) {
    const unifyToMenuPolarity =
      browserTokens.isDark !== browserTokens.menuIsDark || browserTokens.inDeadZone;
    const pageBgHex = unifyToMenuPolarity ? browserTokens.menuInputBg : browserTokens.wellBg;
    const pageRailHex = unifyToMenuPolarity ? browserTokens.menuBg : browserTokens.barBg;
    const pageCardHex = browserTokens.menuBg;

    const bgRgb = parseHexRgb(pageBgHex);
    const railRgb = parseHexRgb(pageRailHex);
    const cardRgb = parseHexRgb(pageCardHex);
    const bgLum = relativeLuminance(...bgRgb);
    const railLum = relativeLuminance(...railRgb);
    const cardLum = relativeLuminance(...cardRgb);
    const surfaceCandidates: ReadonlyArray<{ lum: number; rgb: Rgb }> = [
      { lum: bgLum, rgb: bgRgb },
      { lum: railLum, rgb: railRgb },
      { lum: cardLum, rgb: cardRgb },
    ];
    let worstSurface = surfaceCandidates[0] ?? { lum: cardLum, rgb: cardRgb };
    for (const cand of surfaceCandidates) {
      if (browserTokens.menuIsDark ? cand.lum > worstSurface.lum : cand.lum < worstSurface.lum) {
        worstSurface = cand;
      }
    }
    const worstPageLum = worstSurface.lum;
    const worstPageRgb = worstSurface.rgb;
    const [mh, ms] = rgbToHsl(...browserTokens.menuRgbTuple);
    const pagePrimaryInk = solveInkOnSurface(
      worstPageLum,
      browserTokens.menuIsDark,
      mh,
      ms,
      11.5,
      browserTokens.menuText,
      4.5,
      worstPageLum,
    ).hex;
    const pageMutedInk = solveInkOnSurface(
      worstPageLum,
      browserTokens.menuIsDark,
      mh,
      ms,
      5.2,
      browserTokens.menuTextMuted,
      4.6,
      worstPageLum,
    ).hex;

    rootEl.style.setProperty("--bg", pageBgHex);
    rootEl.style.setProperty("--rail", pageRailHex);
    rootEl.style.setProperty("--bg-subtle", pageRailHex);
    rootEl.style.setProperty("--bg-well", pageBgHex);
    rootEl.style.setProperty("--card", pageCardHex);
    rootEl.style.setProperty("--card-elevated", pageRailHex);
    rootEl.style.setProperty("--surface", pageCardHex);
    rootEl.style.setProperty("--surface-2", pageRailHex);
    rootEl.style.setProperty("--border", browserTokens.menuBorder);
    rootEl.style.setProperty("--border-strong", browserTokens.chipBorder);
    rootEl.style.setProperty("--control-border", browserTokens.chipBorder);
    rootEl.style.setProperty("--text", pagePrimaryInk);
    rootEl.style.setProperty("--ink", pagePrimaryInk);
    rootEl.style.setProperty("--muted", pageMutedInk);
    if (context?.settings) {
      const accent = deriveAccentTokens(
        context.settings.accentPreset,
        context.settings.accentCustomHex,
        browserTokens.menuIsDark,
        worstPageRgb,
      );
      applyAccentTokensToElement(rootEl, accent, "--");
    } else {
      rootEl.style.removeProperty("--accent");
      rootEl.style.removeProperty("--accent-hover");
      rootEl.style.removeProperty("--accent-text");
      rootEl.style.removeProperty("--accent-fg");
      rootEl.style.removeProperty("--accent-soft");
      rootEl.style.removeProperty("--accent-glow");
    }
  } else {
    for (const prop of BROWSER_STUDIO_OVERRIDE_PROPS) {
      rootEl.style.removeProperty(prop);
    }
  }

  return resolved;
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
  surfaceBgRgb?: Rgb,
): AccentTokens {
  let baseTokens: AccentTokens | null = null;
  if (preset !== "custom") {
    const found = ACCENT_PRESET_MAP.get(preset);
    if (found) {
      baseTokens = isDark ? found.dark : found.light;
      if (!surfaceBgRgb) return baseTokens;
    }
  }

  const safeHex = baseTokens ? baseTokens.accent : sanitizeAccentHex(customHex);
  const [r, g, b] = parseHexRgb(safeHex);
  const [h, s, l] = rgbToHsl(r, g, b);
  const accentLum = relativeLuminance(r, g, b);

  const crWhite = contrastRatioFromLum(1.0, accentLum);
  const crDark = contrastRatioFromLum(accentLum, DARK_FG_LUM);
  const useWhiteFg = crWhite >= 4.5 || crWhite >= crDark;
  const accentFg = baseTokens ? baseTokens.accentFg : useWhiteFg ? "#ffffff" : DARK_FG_HEX;
  const fgContrast = baseTokens ? baseTokens.fgContrast : useWhiteFg ? crWhite : crDark;

  const hoverL = useWhiteFg ? Math.max(0, l - 0.06) : Math.min(1, l + 0.06);
  const [hr, hg, hb] = hslToRgb(h, s, hoverL);
  const accentHover = baseTokens ? baseTokens.accentHover : rgbToHex(hr, hg, hb);

  const softAlpha = isDark ? 0.2 : 0.14;
  const glowAlpha = isDark ? 0.34 : 0.28;
  const surfLum = surfaceBgRgb ? relativeLuminance(...surfaceBgRgb) : isDark ? 0.025 : 0.9;
  const surfaceInDeadZone = Boolean(surfaceBgRgb && surfLum > 0.1 && surfLum < 0.3);
  const softRgb: Rgb = surfaceInDeadZone
    ? isDark
      ? [0, 0, 0]
      : [255, 255, 255]
    : isDark && accentLum < 0.06
      ? hslToRgb(h, Math.min(s, 0.84), 0.48)
      : [r, g, b];
  const accentSoft =
    baseTokens && !surfaceInDeadZone
      ? baseTokens.accentSoft
      : `rgba(${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}, ${softAlpha})`;
  const accentGlow = baseTokens
    ? baseTokens.accentGlow
    : `rgba(${softRgb[0]}, ${softRgb[1]}, ${softRgb[2]}, ${glowAlpha})`;

  let textHex = baseTokens ? baseTokens.accentText : safeHex;
  const textStartLum = relativeLuminance(...parseHexRgb(textHex));
  let textContrast: number;

  if (!isDark) {
    const baseSurface: Rgb = surfaceBgRgb ?? [241, 243, 244];
    const compWhite = compositeOver(softRgb, softAlpha, [255, 255, 255]);
    const compSurface = compositeOver(softRgb, softAlpha, baseSurface);
    const worstBgLum = Math.min(
      relativeLuminance(compWhite[0], compWhite[1], compWhite[2]),
      relativeLuminance(compSurface[0], compSurface[1], compSurface[2]),
      relativeLuminance(baseSurface[0], baseSurface[1], baseSurface[2]),
    );
    const initialCr = contrastRatioFromLum(textStartLum, worstBgLum);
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
    const baseSurface: Rgb = surfaceBgRgb ?? [41, 42, 45];
    const compDark = compositeOver(softRgb, softAlpha, baseSurface);
    const worstBgLum = Math.max(
      relativeLuminance(compDark[0], compDark[1], compDark[2]),
      relativeLuminance(baseSurface[0], baseSurface[1], baseSurface[2]),
    );
    const initialCr = contrastRatioFromLum(textStartLum, worstBgLum);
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

// ============================================================================
// v1.4 Browser Theme Matching, Surface Contrast Solver & Native EyeDropper
// ============================================================================

export const LUMINANCE_POLARITY_CROSSOVER = 0.179128784747792; // sqrt(1.05 * 0.05) - 0.05

export interface SurfaceThemeTokens {
  isDark: boolean;
  menuIsDark: boolean;
  inDeadZone: boolean;
  menuInDeadZone: boolean;
  barBg: string;
  barRgb: string;
  barRgbTuple: Rgb;
  menuBg: string;
  menuRgb: string;
  menuRgbTuple: Rgb;
  text: string;
  textMuted: string;
  folderColor: string;
  border: string;
  hover: string;
  active: string;
  wellBg: string;
  inputBg: string;
  badgeBg: string;
  badgeText: string;
  danger: string;
  menuText: string;
  menuTextMuted: string;
  menuTextMutedHover: string;
  menuBorder: string;
  menuHover: string;
  menuActive: string;
  menuInputBg: string;
  scrollbarThumb: string;
  handleCore: string;
  handleHalo: string;
  kbdBg: string;
  kbdBorder: string;
  kbdText: string;
  kbdShadow: string;
  chipBorder: string;
  pinIdle: string;
  pinActive: string;
  pinActiveBg: string;
  pillDivider: string;
  barTextContrast: number;
  barMutedContrast: number;
  menuTextContrast: number;
  menuMutedContrast: number;
  textAutoAdjusted: boolean;
}

function solveInkOnSurface(
  bgLum: number,
  isDark: boolean,
  hue: number,
  sat: number,
  targetCr: number,
  preferredHex?: string,
  preferredMinCr = targetCr,
  preferredCheckLum = bgLum,
): { hex: string; contrast: number; adjusted: boolean } {
  let targetHue = hue;
  let targetSat = Math.min(sat * 0.42, 0.14);
  let adjusted = false;

  if (preferredHex) {
    const [pr, pg, pb] = parseHexRgb(preferredHex);
    const pLum = relativeLuminance(pr, pg, pb);
    const pCr = contrastRatioFromLum(pLum, preferredCheckLum);
    if (pCr >= preferredMinCr) {
      return { hex: preferredHex, contrast: pCr, adjusted: false };
    }
    const [ph, ps] = rgbToHsl(pr, pg, pb);
    targetHue = ph;
    targetSat = Math.min(ps, 0.28);
    adjusted = true;
  }

  const poleRgb: Rgb = isDark ? [255, 255, 255] : [0, 0, 0];
  const poleCr = contrastRatioFromLum(isDark ? 1.0 : 0.0, bgLum);
  if (poleCr < targetCr) {
    return { hex: rgbToHex(...poleRgb), contrast: poleCr, adjusted };
  }

  let lo = isDark ? 0.45 : 0.0;
  let hi = isDark ? 1.0 : 0.55;
  let bestRgb: Rgb = poleRgb;
  let bestCr = poleCr;

  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const cand = hslToRgb(targetHue, targetSat, mid);
    const cr = contrastRatioFromLum(relativeLuminance(...cand), bgLum);
    if (cr >= targetCr) {
      bestRgb = cand;
      bestCr = cr;
      if (isDark) hi = mid;
      else lo = mid;
    } else {
      if (isDark) lo = mid;
      else hi = mid;
    }
  }

  return { hex: rgbToHex(...bestRgb), contrast: bestCr, adjusted };
}

function deriveElevatedMenuHex(barRgb: Rgb, barLum: number, isDark: boolean): string {
  const [h, s, l] = rgbToHsl(...barRgb);
  if (!isDark) {
    // Lift dead-zone colors cleanly out of the mid-gray band (L >= 0.38 guarantees >= 7.5:1 AAA)
    let nextL = barLum < 0.3 ? 0.8 : l >= 0.94 ? 0.995 : Math.min(0.985, l + 0.055);
    const nextS = s * 0.76;
    let cand = hslToRgb(h, nextS, nextL);
    while (nextL < 0.98 && relativeLuminance(...cand) < 0.38) {
      nextL = Math.min(0.98, nextL + 0.02);
      cand = hslToRgb(h, nextS, nextL);
    }
    return rgbToHex(...cand);
  }
  if (barLum > 0.1) {
    let targetL = 0.22;
    const nextS = s * 0.85;
    let cand = hslToRgb(h, nextS, targetL);
    while (targetL > 0.04 && relativeLuminance(...cand) > 0.09) {
      targetL = Math.max(0.04, targetL - 0.015);
      cand = hslToRgb(h, nextS, targetL);
    }
    return rgbToHex(...cand);
  }
  let targetL = l < 0.08 ? 0.12 : Math.min(0.32, l + 0.045);
  let cand = hslToRgb(h, s * 0.92, targetL);
  while (targetL > l && relativeLuminance(...cand) > 0.09) {
    targetL -= 0.01;
    cand = hslToRgb(h, s * 0.92, targetL);
  }
  return rgbToHex(...cand);
}

/**
 * Mathematically derives a complete, WCAG-verified bar + dropdown surface token palette from ANY
 * sampled toolbar hex (including Brushed Chrome `#d2d6dc`, Brushed Titanium `#2b2f36`, Forest Pine,
 * or worst-case mid-gray `#767676`), accounting for procedural grain and hover overlays.
 */
export function deriveSurfaceThemeTokens(
  barHex: string,
  menuHexOverride = "",
  textHexOverride = "",
  isDarkFallback = false,
): SurfaceThemeTokens {
  const safeBar = sanitizeAccentHex(barHex, isDarkFallback ? "#292a2d" : "#f1f3f4");
  const barRgbTuple = parseHexRgb(safeBar);
  const barLum = relativeLuminance(...barRgbTuple);
  const [bh, bs, bl] = rgbToHsl(...barRgbTuple);

  const isDark =
    Math.abs(barLum - LUMINANCE_POLARITY_CROSSOVER) < 1e-6
      ? isDarkFallback
      : barLum < LUMINANCE_POLARITY_CROSSOVER;
  const inDeadZone = barLum > 0.1 && barLum < 0.3;

  const cleanMenuOverride = sanitizeOptionalHex(menuHexOverride);
  const menuBg = cleanMenuOverride || deriveElevatedMenuHex(barRgbTuple, barLum, isDark);
  const menuRgbTuple = parseHexRgb(menuBg);
  const menuLum = relativeLuminance(...menuRgbTuple);
  const [mh, ms, ml] = rgbToHsl(...menuRgbTuple);
  const menuIsDark =
    Math.abs(menuLum - LUMINANCE_POLARITY_CROSSOVER) < 1e-6
      ? isDark
      : menuLum < LUMINANCE_POLARITY_CROSSOVER;
  const menuInDeadZone = menuLum > 0.1 && menuLum < 0.3;

  // In the mid-gray dead zone, flip hover direction to INCREASE contrast so hover never dips below AA!
  const barHoverRgba: [Rgb, number] = isDark
    ? inDeadZone
      ? [[0, 0, 0], 0.22]
      : [[255, 255, 255], 0.1]
    : inDeadZone
      ? [[255, 255, 255], 0.18]
      : [[0, 0, 0], 0.075];
  const barActiveAlpha = isDark ? (inDeadZone ? 0.3 : 0.17) : inDeadZone ? 0.26 : 0.13;

  const menuHoverRgba: [Rgb, number] = menuIsDark
    ? menuInDeadZone
      ? [[0, 0, 0], 0.22]
      : [[255, 255, 255], 0.1]
    : menuInDeadZone
      ? [[255, 255, 255], 0.18]
      : [[0, 0, 0], 0.07];
  const menuActiveAlpha = menuIsDark ? (menuInDeadZone ? 0.3 : 0.17) : menuInDeadZone ? 0.26 : 0.13;

  // Model worst-case procedural brushed-metal grain + specular sheen amplitude (dead-zone strips both in CSS)
  const barGrainRgb = inDeadZone
    ? barRgbTuple
    : compositeOver(isDark ? [255, 255, 255] : [0, 0, 0], isDark ? 0.14 : 0.09, barRgbTuple);
  const barGrainLum = relativeLuminance(...barGrainRgb);
  const barHoverLum = relativeLuminance(
    ...compositeOver(barHoverRgba[0], barHoverRgba[1], barRgbTuple),
  );
  const barGrainHoverLum = relativeLuminance(
    ...compositeOver(barHoverRgba[0], barHoverRgba[1], barGrainRgb),
  );
  const worstBarLum = isDark
    ? Math.max(barLum, barHoverLum, barGrainLum, barGrainHoverLum)
    : Math.min(barLum, barHoverLum, barGrainLum, barGrainHoverLum);

  const menuGrainRgb = menuInDeadZone
    ? menuRgbTuple
    : compositeOver(
        menuIsDark ? [255, 255, 255] : [0, 0, 0],
        menuIsDark ? 0.14 : 0.09,
        menuRgbTuple,
      );
  const menuGrainLum = relativeLuminance(...menuGrainRgb);
  const menuHoverLum = relativeLuminance(
    ...compositeOver(menuHoverRgba[0], menuHoverRgba[1], menuRgbTuple),
  );
  const menuGrainHoverLum = relativeLuminance(
    ...compositeOver(menuHoverRgba[0], menuHoverRgba[1], menuGrainRgb),
  );
  const worstMenuLum = menuIsDark
    ? Math.max(menuLum, menuHoverLum, menuGrainLum, menuGrainHoverLum)
    : Math.min(menuLum, menuHoverLum, menuGrainLum, menuGrainHoverLum);

  const cleanTextOverride = sanitizeOptionalHex(textHexOverride);
  // Target crisp high-contrast auto ink (11.5:1 against worst grain+hover), while honoring any
  // user/imported customTextHex that already meets WCAG 2.1 AA (>= 4.5:1 on the bar/menu surface).
  const barPrimary = solveInkOnSurface(
    worstBarLum,
    isDark,
    bh,
    bs,
    11.5,
    cleanTextOverride || undefined,
    4.5,
    barLum,
  );
  const barMuted = solveInkOnSurface(worstBarLum, isDark, bh, bs, 5.2);

  const menuPrimary = solveInkOnSurface(
    worstMenuLum,
    menuIsDark,
    mh,
    ms,
    11.5,
    menuIsDark === isDark ? cleanTextOverride || undefined : undefined,
    4.5,
    menuLum,
  );
  const menuMuted = solveInkOnSurface(worstMenuLum, menuIsDark, mh, ms, 5.2);
  const menuMutedHover = solveInkOnSurface(worstMenuLum, menuIsDark, mh, ms, 5.2);

  // Solve danger color (#d93025 light / #f28b82 dark) against worst menu hover for >= 4.65:1
  const baseDangerHex = menuIsDark ? "#f28b82" : "#d93025";
  const dangerSolved = solveInkOnSurface(worstMenuLum, menuIsDark, 4, 0.72, 4.65, baseDangerHex);

  const wellBg = isDark
    ? rgbToHex(...hslToRgb(bh, bs * 0.85, Math.max(0.06, bl - 0.05)))
    : rgbToHex(...hslToRgb(bh, bs * 0.65, bl > 0.92 ? bl - 0.045 : Math.min(0.96, bl + 0.08)));
  const menuInputBg = menuIsDark
    ? rgbToHex(...hslToRgb(mh, ms * 0.85, Math.max(0.06, ml - 0.055)))
    : rgbToHex(...hslToRgb(mh, ms * 0.65, ml > 0.93 ? ml - 0.045 : Math.min(0.98, ml + 0.05)));

  const badgeOverlay: [Rgb, number] = isDark
    ? inDeadZone
      ? [[0, 0, 0], 0.24]
      : [[255, 255, 255], 0.13]
    : inDeadZone
      ? [[255, 255, 255], 0.2]
      : [[0, 0, 0], 0.09];
  const badgeLum = relativeLuminance(
    ...compositeOver(badgeOverlay[0], badgeOverlay[1], barRgbTuple),
  );
  const badgeText = solveInkOnSurface(badgeLum, isDark, bh, bs, 4.7).hex;

  const rgba = (rgb: Rgb, a: number) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;

  const kbdBg = menuIsDark
    ? rgbToHex(...hslToRgb(mh, ms * 0.72, Math.max(0.05, ml - 0.06)))
    : rgbToHex(...hslToRgb(mh, ms * 0.55, ml > 0.94 ? ml - 0.055 : Math.min(0.985, ml + 0.055)));
  const kbdBgLum = relativeLuminance(...parseHexRgb(kbdBg));
  const kbdBorder = solveInkOnSurface(
    menuIsDark ? Math.max(worstMenuLum, kbdBgLum) : Math.min(worstMenuLum, kbdBgLum),
    menuIsDark,
    mh,
    ms,
    3.6,
  ).hex;
  const kbdText = solveInkOnSurface(kbdBgLum, menuIsDark, mh, ms, 8.5).hex;
  const kbdShadow = `0 1px 0 ${menuIsDark ? "rgba(0, 0, 0, 0.55)" : kbdBorder}`;
  const chipBorder = solveInkOnSurface(worstMenuLum, menuIsDark, mh, ms, 3.6).hex;
  const pinIdle = menuMuted.hex;
  const pinActivePreferred = menuIsDark ? "#fbbc04" : "#9a5800";
  const pinActiveSolved = solveInkOnSurface(
    worstMenuLum,
    menuIsDark,
    menuIsDark ? 44 : 34,
    0.88,
    4.6,
    pinActivePreferred,
  );
  const pinActiveRgb = parseHexRgb(pinActiveSolved.hex);
  const pinActiveBg = rgba(pinActiveRgb, menuIsDark ? 0.17 : 0.13);
  const pillDivider = isDark ? "rgba(255, 255, 255, 0.22)" : "rgba(0, 0, 0, 0.22)";

  return {
    isDark,
    menuIsDark,
    inDeadZone,
    menuInDeadZone,
    barBg: safeBar,
    barRgb: `${barRgbTuple[0]}, ${barRgbTuple[1]}, ${barRgbTuple[2]}`,
    barRgbTuple,
    menuBg,
    menuRgb: `${menuRgbTuple[0]}, ${menuRgbTuple[1]}, ${menuRgbTuple[2]}`,
    menuRgbTuple,
    text: barPrimary.hex,
    textMuted: barMuted.hex,
    folderColor: barMuted.hex,
    border: isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.14)",
    hover: rgba(barHoverRgba[0], barHoverRgba[1]),
    active: rgba(barHoverRgba[0], barActiveAlpha),
    wellBg,
    inputBg: wellBg,
    badgeBg: rgba(badgeOverlay[0], badgeOverlay[1]),
    badgeText,
    danger: dangerSolved.hex,
    menuText: menuPrimary.hex,
    menuTextMuted: menuMuted.hex,
    menuTextMutedHover: menuMutedHover.hex,
    menuBorder: menuIsDark ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.13)",
    menuHover: rgba(menuHoverRgba[0], menuHoverRgba[1]),
    menuActive: rgba(menuHoverRgba[0], menuActiveAlpha),
    menuInputBg,
    scrollbarThumb: menuIsDark ? "rgba(255, 255, 255, 0.30)" : "rgba(0, 0, 0, 0.30)",
    handleCore: isDark ? "rgba(232, 234, 237, 0.80)" : "rgba(32, 33, 36, 0.72)",
    handleHalo: isDark ? "rgba(0, 0, 0, 0.82)" : "rgba(255, 255, 255, 0.92)",
    kbdBg,
    kbdBorder,
    kbdText,
    kbdShadow,
    chipBorder,
    pinIdle,
    pinActive: pinActiveSolved.hex,
    pinActiveBg,
    pillDivider,
    barTextContrast: contrastRatioFromLum(
      relativeLuminance(...parseHexRgb(barPrimary.hex)),
      barLum,
    ),
    barMutedContrast: contrastRatioFromLum(relativeLuminance(...parseHexRgb(barMuted.hex)), barLum),
    menuTextContrast: contrastRatioFromLum(
      relativeLuminance(...parseHexRgb(menuPrimary.hex)),
      menuLum,
    ),
    menuMutedContrast: contrastRatioFromLum(
      relativeLuminance(...parseHexRgb(menuMuted.hex)),
      menuLum,
    ),
    textAutoAdjusted: barPrimary.adjusted,
  };
}

/**
 * Single source of truth for resolving active custom/preset/browser surface tokens across
 * both `HoverBarUI` and the Settings Live Preview. Returns `null` when using native Light/Dark.
 */
export function resolveEffectiveSurfaceTokens(
  settings: Settings,
  browserTheme: BrowserThemeColors | null | undefined,
  prefersDark: boolean,
): SurfaceThemeTokens | null {
  if (settings.visualStyle === "high-contrast") return null;

  const fallbackDark =
    settings.themeMode === "dark" || (settings.themeMode === "auto" && prefersDark);

  if (settings.themeSurfaceMode === "preset") {
    const preset = BROWSER_THEME_PRESET_MAP.get(settings.themePresetId);
    if (preset) {
      return deriveSurfaceThemeTokens(preset.barHex, preset.menuHex, "", preset.isDark);
    }
  }

  if (settings.themeSurfaceMode === "custom") {
    return deriveSurfaceThemeTokens(
      settings.customBarHex,
      settings.customMenuHex,
      settings.customTextHex,
      fallbackDark,
    );
  }

  // themeSurfaceMode === "auto": adopt live browser.theme colors when exposed (Firefox / future Chrome)
  const liveToolbar = browserTheme?.toolbar ?? browserTheme?.frame;
  if (liveToolbar) {
    return deriveSurfaceThemeTokens(
      liveToolbar,
      browserTheme?.popup ?? "",
      browserTheme?.bookmarkText ?? "",
      fallbackDark,
    );
  }

  return null;
}

const SURFACE_BAR_VARS = [
  "--hb-bg",
  "--hb-bg-rgb",
  "--hb-text",
  "--hb-text-muted",
  "--hb-folder-color",
  "--hb-border",
  "--hb-hover",
  "--hb-active",
  "--hb-input-bg",
  "--hb-badge-bg",
  "--hb-badge-text",
  "--hb-grip",
  "--hb-handle-core",
  "--hb-handle-halo",
  "--hb-danger",
  "--hb-pill-divider",
] as const;

const SURFACE_MENU_VARS = [
  "--hb-menu-bg",
  "--hb-menu-rgb",
  "--hb-menu-text",
  "--hb-menu-text-muted",
  "--hb-menu-text-muted-hover",
  "--hb-menu-border",
  "--hb-menu-hover",
  "--hb-menu-active",
  "--hb-menu-input-bg",
  "--hb-menu-scrollbar",
  "--hb-menu-accent-text",
  "--hb-menu-accent-soft",
  "--hb-kbd-bg",
  "--hb-kbd-border",
  "--hb-kbd-text",
  "--hb-kbd-shadow",
  "--hb-chip-border",
  "--hb-pin-idle",
  "--hb-pin-active",
  "--hb-pin-active-bg",
] as const;

export function clearSurfaceTokensFromElement(target: HTMLElement): void {
  for (const prop of SURFACE_BAR_VARS) {
    target.style.removeProperty(prop);
  }
  for (const prop of SURFACE_MENU_VARS) {
    target.style.removeProperty(prop);
  }
}

export function applyMenuAccentTokensToElement(
  target: HTMLElement,
  tokens: AccentTokens | null,
): void {
  if (tokens) {
    target.style.setProperty("--hb-menu-accent-text", tokens.accentText);
    target.style.setProperty("--hb-menu-accent-soft", tokens.accentSoft);
  } else {
    target.style.removeProperty("--hb-menu-accent-text");
    target.style.removeProperty("--hb-menu-accent-soft");
  }
}

export function applySurfaceTokensToElement(
  target: HTMLElement,
  tokens: SurfaceThemeTokens,
  matchDropdownTheme: boolean,
): void {
  target.style.setProperty("--hb-bg", tokens.barBg);
  target.style.setProperty("--hb-bg-rgb", tokens.barRgb);
  target.style.setProperty("--hb-text", tokens.text);
  target.style.setProperty("--hb-text-muted", tokens.textMuted);
  target.style.setProperty("--hb-folder-color", tokens.folderColor);
  target.style.setProperty("--hb-border", tokens.border);
  target.style.setProperty("--hb-hover", tokens.hover);
  target.style.setProperty("--hb-active", tokens.active);
  target.style.setProperty("--hb-input-bg", tokens.inputBg);
  target.style.setProperty("--hb-badge-bg", tokens.badgeBg);
  target.style.setProperty("--hb-badge-text", tokens.badgeText);
  target.style.setProperty("--hb-grip", tokens.scrollbarThumb);
  target.style.setProperty("--hb-handle-core", tokens.handleCore);
  target.style.setProperty("--hb-handle-halo", tokens.handleHalo);
  target.style.setProperty("--hb-danger", tokens.danger);
  target.style.setProperty("--hb-pill-divider", tokens.pillDivider);

  if (matchDropdownTheme) {
    target.style.setProperty("--hb-menu-bg", tokens.menuBg);
    target.style.setProperty("--hb-menu-rgb", tokens.menuRgb);
    target.style.setProperty("--hb-menu-text", tokens.menuText);
    target.style.setProperty("--hb-menu-text-muted", tokens.menuTextMuted);
    target.style.setProperty("--hb-menu-text-muted-hover", tokens.menuTextMutedHover);
    target.style.setProperty("--hb-menu-border", tokens.menuBorder);
    target.style.setProperty("--hb-menu-hover", tokens.menuHover);
    target.style.setProperty("--hb-menu-active", tokens.menuActive);
    target.style.setProperty("--hb-menu-input-bg", tokens.menuInputBg);
    target.style.setProperty("--hb-menu-scrollbar", tokens.scrollbarThumb);
    target.style.setProperty("--hb-kbd-bg", tokens.kbdBg);
    target.style.setProperty("--hb-kbd-border", tokens.kbdBorder);
    target.style.setProperty("--hb-kbd-text", tokens.kbdText);
    target.style.setProperty("--hb-kbd-shadow", tokens.kbdShadow);
    target.style.setProperty("--hb-chip-border", tokens.chipBorder);
    target.style.setProperty("--hb-pin-idle", tokens.pinIdle);
    target.style.setProperty("--hb-pin-active", tokens.pinActive);
    target.style.setProperty("--hb-pin-active-bg", tokens.pinActiveBg);
  } else {
    for (const prop of SURFACE_MENU_VARS) {
      target.style.removeProperty(prop);
    }
  }
}

export function isEyeDropperSupported(): boolean {
  return typeof window !== "undefined" && typeof window.EyeDropper === "function";
}

export async function sampleScreenHex(
  signal?: AbortSignal,
): Promise<
  { status: "ok"; hex: string } | { status: "aborted" } | { status: "unsupported" | "error" }
> {
  if (!isEyeDropperSupported() || !window.EyeDropper) {
    return { status: "unsupported" };
  }
  try {
    const picker = new window.EyeDropper();
    const res = await picker.open(signal ? { signal } : undefined);
    const hex = normalizeThemeColor(res?.sRGBHex);
    if (!hex) return { status: "error" };
    return { status: "ok", hex };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { status: "aborted" };
    }
    return { status: "error" };
  }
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

/**
 * Synchronously paints a deterministic WCAG-AA (>= 4.7:1 across ALL 360 hues) rounded-rect
 * monogram onto a `<canvas>` — 100% immune to strict `img-src 'none'` CSPs and zero-reflow
 * swappable when an offscreen-rasterized `ImageBitmap` resolves.
 */
export function drawMonogramCanvas(canvas: HTMLCanvasElement, label: string, hue: number): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const safeHue = ((Math.round(hue) % 360) + 360) % 360;
  const lightness = accessibleMonogramLightness(safeHue, 64);
  const pad = Math.max(1, Math.round(w * 0.04));
  const r = Math.max(4, Math.round(w * 0.22));

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = `hsl(${safeHue}, 64%, ${lightness}%)`;
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, r);
  } else {
    ctx.rect(pad, pad, w - pad * 2, h - pad * 2);
  }
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${Math.round(w * 0.56)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(firstGrapheme(label), w / 2, h / 2 + Math.round(h * 0.03));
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
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;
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
