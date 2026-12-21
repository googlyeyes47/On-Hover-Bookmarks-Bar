import type {
  AccentPreset,
  BarAlignment,
  BarLayout,
  DefaultClickAction,
  DensityMode,
  Depth3DMode,
  ModifierKey,
  MotionStyle,
  OpenDisposition,
  OverflowMode,
  PinScope,
  QuickBookmarkMode,
  Settings,
  ShadowPreset,
  SiteRuleMode,
  ThemeMode,
  TooltipMode,
  TriggerMode,
  VisualStyle,
} from "./types";

export const MAX_OPEN_ALL_TABS = 50;
export const MAX_BOOKMARK_ALL_TABS = 100;

export const DEFAULT_SETTINGS: Settings = {
  // Reveal & Pinning
  triggerMode: "smart-dwell",
  showMicroHandle: false,
  dwellMs: 180,
  closeDelayMs: 280,
  triggerZonePx: 4,
  modifierKey: "alt",
  doubleClickPin: true,
  pinScope: "tab",
  globalPinned: false,
  suppressInFullscreen: true,

  // Visual Design, Shadows, 3D Depth & Motion
  visualStyle: "native",
  themeMode: "auto",
  barLayout: "edge",
  shadowPreset: "elevated",
  depth3d: "subtle",
  motionStyle: "spring",
  accentPreset: "blue",
  accentCustomHex: "#1a73e8",
  glassBlurPx: 18,
  glassOpacityPct: 86,
  glassTint: false,
  showHairlineBorder: true,
  cornerRadiusPx: 12,
  density: "native",
  barAlignment: "left",
  overflowMode: "menu",
  barHeightPx: 34,
  fontSizePx: 12,
  iconSizePx: 16,
  animationMs: 150,

  // Folders, Workspaces & Controls
  rootFolderId: "",
  workspaceFolderIds: [],
  showWorkspaceSwitcher: true,
  showSearchButton: true,
  showPinButton: true,
  showQuickBookmarkButton: true,
  showFolderBadges: false,

  // Clicks, Tooltips & Search Behavior
  defaultClickAction: "current",
  autoHideOnBackgroundOpen: false,
  bulkOpenWarnThreshold: 10,
  tooltipMode: "title-and-url",
  frecencyRanking: true,
  quickBookmarkMode: "instant",

  // Per-Site Rules
  siteRules: {},
};

export interface CuratedVisualPreset {
  id: string;
  name: string;
  tagline: string;
  patch: Pick<
    Settings,
    | "barLayout"
    | "visualStyle"
    | "shadowPreset"
    | "depth3d"
    | "motionStyle"
    | "density"
    | "barAlignment"
    | "barHeightPx"
    | "cornerRadiusPx"
    | "glassBlurPx"
    | "glassOpacityPct"
    | "glassTint"
    | "showHairlineBorder"
    | "fontSizePx"
    | "iconSizePx"
    | "showFolderBadges"
  >;
}

export const CURATED_VISUAL_PRESETS: readonly CuratedVisualPreset[] = [
  {
    id: "chrome-native",
    name: "Chrome Native",
    tagline: "Crisp edge bar",
    patch: {
      barLayout: "edge",
      visualStyle: "native",
      shadowPreset: "elevated",
      depth3d: "subtle",
      motionStyle: "spring",
      density: "native",
      barAlignment: "left",
      barHeightPx: 34,
      cornerRadiusPx: 12,
      glassBlurPx: 18,
      glassOpacityPct: 86,
      glassTint: false,
      showHairlineBorder: true,
      fontSizePx: 12,
      iconSizePx: 16,
      showFolderBadges: false,
    },
  },
  {
    id: "tactile-studio",
    name: "Tactile 3D Studio",
    tagline: "Sculpted ceramic dock",
    patch: {
      barLayout: "floating",
      visualStyle: "native",
      shadowPreset: "elevated",
      depth3d: "sculpted",
      motionStyle: "spring",
      density: "native",
      barAlignment: "center",
      barHeightPx: 38,
      cornerRadiusPx: 14,
      glassBlurPx: 16,
      glassOpacityPct: 92,
      glassTint: false,
      showHairlineBorder: true,
      fontSizePx: 12,
      iconSizePx: 16,
      showFolderBadges: true,
    },
  },
  {
    id: "floating-glass",
    name: "Floating Glass",
    tagline: "Frosted 3D capsule",
    patch: {
      barLayout: "floating",
      visualStyle: "glass",
      shadowPreset: "floating",
      depth3d: "sculpted",
      motionStyle: "spring",
      density: "native",
      barAlignment: "center",
      barHeightPx: 38,
      cornerRadiusPx: 16,
      glassBlurPx: 20,
      glassOpacityPct: 84,
      glassTint: true,
      showHairlineBorder: true,
      fontSizePx: 12,
      iconSizePx: 16,
      showFolderBadges: true,
    },
  },
  {
    id: "minimal-dock",
    name: "Minimal Icon Dock",
    tagline: "Icon-only floating pill",
    patch: {
      barLayout: "floating",
      visualStyle: "glass",
      shadowPreset: "floating",
      depth3d: "sculpted",
      motionStyle: "spring",
      density: "icon-only",
      barAlignment: "center",
      barHeightPx: 36,
      cornerRadiusPx: 20,
      glassBlurPx: 16,
      glassOpacityPct: 86,
      glassTint: false,
      showHairlineBorder: true,
      fontSizePx: 12,
      iconSizePx: 18,
      showFolderBadges: false,
    },
  },
  {
    id: "high-contrast",
    name: "Crisp Contrast",
    tagline: "Sharp edges & ink",
    patch: {
      barLayout: "edge",
      visualStyle: "high-contrast",
      shadowPreset: "subtle",
      depth3d: "flat",
      motionStyle: "crisp",
      density: "native",
      barAlignment: "left",
      barHeightPx: 36,
      cornerRadiusPx: 8,
      glassBlurPx: 0,
      glassOpacityPct: 98,
      glassTint: false,
      showHairlineBorder: true,
      fontSizePx: 13,
      iconSizePx: 16,
      showFolderBadges: true,
    },
  },
  {
    id: "compact-power",
    name: "Compact Power",
    tagline: "Dense & fast",
    patch: {
      barLayout: "edge",
      visualStyle: "native",
      shadowPreset: "subtle",
      depth3d: "subtle",
      motionStyle: "crisp",
      density: "compact",
      barAlignment: "left",
      barHeightPx: 30,
      cornerRadiusPx: 8,
      glassBlurPx: 12,
      glassOpacityPct: 90,
      glassTint: false,
      showHairlineBorder: true,
      fontSizePx: 11,
      iconSizePx: 14,
      showFolderBadges: true,
    },
  },
];

export function matchesVisualPreset(settings: Settings, preset: CuratedVisualPreset): boolean {
  for (const [k, v] of Object.entries(preset.patch)) {
    if (settings[k as keyof CuratedVisualPreset["patch"]] !== v) {
      return false;
    }
  }
  return true;
}

const TRIGGER_MODES = new Set<TriggerMode>([
  "smart-dwell",
  "micro-handle",
  "edge-bump",
  "modifier-hover",
]);
const VISUAL_STYLES = new Set<VisualStyle>(["native", "glass", "high-contrast"]);
const THEME_MODES = new Set<ThemeMode>(["auto", "light", "dark"]);
const BAR_LAYOUTS = new Set<BarLayout>(["edge", "floating"]);
const SHADOW_PRESETS = new Set<ShadowPreset>(["none", "subtle", "elevated", "floating", "glow"]);
const DEPTH_3D_MODES = new Set<Depth3DMode>(["flat", "subtle", "sculpted"]);
const MOTION_STYLES = new Set<MotionStyle>(["spring", "smooth", "crisp", "off"]);
const ACCENT_PRESETS = new Set<AccentPreset>([
  "blue",
  "indigo",
  "emerald",
  "violet",
  "rose",
  "amber",
  "slate",
  "custom",
]);
const DENSITY_MODES = new Set<DensityMode>(["native", "compact", "icon-only", "adaptive"]);
const BAR_ALIGNMENTS = new Set<BarAlignment>(["left", "center", "space-between"]);
const OVERFLOW_MODES = new Set<OverflowMode>(["menu", "scroll"]);
const DEFAULT_CLICK_ACTIONS = new Set<DefaultClickAction>(["current", "background", "foreground"]);
const TOOLTIP_MODES = new Set<TooltipMode>(["title-and-url", "title-only", "off"]);
const QUICK_BOOKMARK_MODES = new Set<QuickBookmarkMode>(["instant", "choose-folder"]);
const MODIFIER_KEYS = new Set<ModifierKey>(["alt", "ctrl", "shift", "meta"]);
const PIN_SCOPES = new Set<PinScope>(["tab", "global"]);
const SITE_RULE_MODES = new Set<SiteRuleMode>(["default", "pinned", "modifier-only", "disabled"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_SITE_RULES = 200;
const HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
const IPV6_BRACKETED_RE = /^\[[0-9a-f:]+\]$/;
const HEX6_RE = /^#[0-9a-f]{6}$/;
const HEX3_RE = /^#[0-9a-f]{3}$/;

const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

function isValidIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
  }
  return true;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Strictly validates a hex color into lowercase "#rrggbb" (returns fallback if invalid).
 * Blocks all CSS injection vectors.
 */
export function sanitizeAccentHex(raw: unknown, fallback = "#1a73e8"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (HEX6_RE.test(trimmed)) return trimmed;
  if (HEX3_RE.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

/**
 * Resolves final bookmark open disposition from click/keyboard modifiers + user's defaultClickAction.
 * Smart Ctrl/Cmd inversion: when defaultClickAction is new-tab, Ctrl/Cmd+Click opens in current tab.
 */
export function resolveClickDisposition(
  ev: { button?: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  defaultAction: DefaultClickAction = "current",
): OpenDisposition {
  if (ev.button === 1) return "background";
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod && ev.shiftKey) {
    return defaultAction === "foreground" ? "background" : "foreground";
  }
  if (mod) {
    return defaultAction === "current" ? "background" : "current";
  }
  if (ev.shiftKey) return "window";
  return defaultAction;
}

/**
 * Strict URL scheme allowlist: permits ONLY http:// and https:// URLs.
 * Blocks javascript:, data:, vbscript:, file:, ftp:, blob:, and privileged schemes.
 */
export function isSafeHttpUrl(url: string): boolean {
  if (typeof url !== "string" || url.length === 0 || url.length > 16_384) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeHostnameInput(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return "";
  let host = trimmed;
  if (trimmed.includes("://")) {
    try {
      host = new URL(trimmed).hostname.toLowerCase();
    } catch {
      return "";
    }
  } else {
    host = trimmed.split("/")[0]?.split("?")[0]?.split("#")[0] ?? "";
    if (host.startsWith("[")) {
      const closeIdx = host.indexOf("]");
      if (closeIdx < 0) return "";
      host = host.slice(0, closeIdx + 1);
    } else {
      host = host.split(":")[0] ?? "";
    }
  }
  host = host.replace(/\.+$/, "");
  if (!host || host.length > 253 || FORBIDDEN_KEYS.has(host)) return "";
  if (IPV6_BRACKETED_RE.test(host)) return host;
  if (isValidIpv4(host)) return host;
  // Reject all-numeric dotted strings that aren't valid IPv4 (e.g., 999.999.999.999)
  if (/^\d+(?:\.\d+)*$/.test(host)) return "";
  if (!HOSTNAME_RE.test(host)) return "";
  return host;
}

export function sanitizeSettings(raw: unknown): Settings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const siteRules: Record<string, SiteRuleMode> = Object.create(null);
  if (input.siteRules && typeof input.siteRules === "object") {
    let count = 0;
    for (const [host, mode] of Object.entries(input.siteRules as Record<string, unknown>)) {
      if (count >= MAX_SITE_RULES) break;
      const cleanHost = normalizeHostnameInput(host);
      if (cleanHost && typeof mode === "string" && SITE_RULE_MODES.has(mode as SiteRuleMode)) {
        if (mode !== "default") {
          siteRules[cleanHost] = mode as SiteRuleMode;
          count++;
        }
      }
    }
  }

  const plainSiteRules: Record<string, SiteRuleMode> = {};
  for (const [k, v] of Object.entries(siteRules)) {
    plainSiteRules[k] = v;
  }

  // Trim and deduplicate BEFORE slicing to 12
  const workspaceFolderIds = Array.isArray(input.workspaceFolderIds)
    ? Array.from(
        new Set(
          input.workspaceFolderIds
            .filter((v): v is string => typeof v === "string")
            .map((v) => v.trim())
            .filter((v) => v.length > 0 && v.length <= 64),
        ),
      ).slice(0, 12)
    : DEFAULT_SETTINGS.workspaceFolderIds;

  const rawWarn = input.bulkOpenWarnThreshold;
  const bulkOpenWarnThreshold =
    rawWarn === 0
      ? 0
      : clampInt(rawWarn, 3, MAX_OPEN_ALL_TABS, DEFAULT_SETTINGS.bulkOpenWarnThreshold);

  return {
    triggerMode:
      typeof input.triggerMode === "string" && TRIGGER_MODES.has(input.triggerMode as TriggerMode)
        ? (input.triggerMode as TriggerMode)
        : DEFAULT_SETTINGS.triggerMode,
    showMicroHandle:
      typeof input.showMicroHandle === "boolean"
        ? input.showMicroHandle
        : DEFAULT_SETTINGS.showMicroHandle,
    dwellMs: clampInt(input.dwellMs, 0, 1000, DEFAULT_SETTINGS.dwellMs),
    closeDelayMs: clampInt(input.closeDelayMs, 80, 1500, DEFAULT_SETTINGS.closeDelayMs),
    triggerZonePx: clampInt(input.triggerZonePx, 2, 16, DEFAULT_SETTINGS.triggerZonePx),
    modifierKey:
      typeof input.modifierKey === "string" && MODIFIER_KEYS.has(input.modifierKey as ModifierKey)
        ? (input.modifierKey as ModifierKey)
        : DEFAULT_SETTINGS.modifierKey,
    doubleClickPin:
      typeof input.doubleClickPin === "boolean"
        ? input.doubleClickPin
        : DEFAULT_SETTINGS.doubleClickPin,
    pinScope:
      typeof input.pinScope === "string" && PIN_SCOPES.has(input.pinScope as PinScope)
        ? (input.pinScope as PinScope)
        : DEFAULT_SETTINGS.pinScope,
    globalPinned:
      typeof input.globalPinned === "boolean" ? input.globalPinned : DEFAULT_SETTINGS.globalPinned,
    suppressInFullscreen:
      typeof input.suppressInFullscreen === "boolean"
        ? input.suppressInFullscreen
        : DEFAULT_SETTINGS.suppressInFullscreen,

    visualStyle:
      typeof input.visualStyle === "string" && VISUAL_STYLES.has(input.visualStyle as VisualStyle)
        ? (input.visualStyle as VisualStyle)
        : DEFAULT_SETTINGS.visualStyle,
    themeMode:
      typeof input.themeMode === "string" && THEME_MODES.has(input.themeMode as ThemeMode)
        ? (input.themeMode as ThemeMode)
        : DEFAULT_SETTINGS.themeMode,
    barLayout:
      typeof input.barLayout === "string" && BAR_LAYOUTS.has(input.barLayout as BarLayout)
        ? (input.barLayout as BarLayout)
        : DEFAULT_SETTINGS.barLayout,
    shadowPreset:
      typeof input.shadowPreset === "string" &&
      SHADOW_PRESETS.has(input.shadowPreset as ShadowPreset)
        ? (input.shadowPreset as ShadowPreset)
        : DEFAULT_SETTINGS.shadowPreset,
    depth3d:
      typeof input.depth3d === "string" && DEPTH_3D_MODES.has(input.depth3d as Depth3DMode)
        ? (input.depth3d as Depth3DMode)
        : DEFAULT_SETTINGS.depth3d,
    motionStyle:
      typeof input.motionStyle === "string" && MOTION_STYLES.has(input.motionStyle as MotionStyle)
        ? (input.motionStyle as MotionStyle)
        : DEFAULT_SETTINGS.motionStyle,
    accentPreset:
      typeof input.accentPreset === "string" &&
      ACCENT_PRESETS.has(input.accentPreset as AccentPreset)
        ? (input.accentPreset as AccentPreset)
        : DEFAULT_SETTINGS.accentPreset,
    accentCustomHex: sanitizeAccentHex(input.accentCustomHex, DEFAULT_SETTINGS.accentCustomHex),
    glassBlurPx: clampInt(input.glassBlurPx, 0, 32, DEFAULT_SETTINGS.glassBlurPx),
    glassOpacityPct: clampInt(input.glassOpacityPct, 55, 98, DEFAULT_SETTINGS.glassOpacityPct),
    glassTint: typeof input.glassTint === "boolean" ? input.glassTint : DEFAULT_SETTINGS.glassTint,
    showHairlineBorder:
      typeof input.showHairlineBorder === "boolean"
        ? input.showHairlineBorder
        : DEFAULT_SETTINGS.showHairlineBorder,
    cornerRadiusPx: clampInt(input.cornerRadiusPx, 0, 22, DEFAULT_SETTINGS.cornerRadiusPx),
    density:
      typeof input.density === "string" && DENSITY_MODES.has(input.density as DensityMode)
        ? (input.density as DensityMode)
        : DEFAULT_SETTINGS.density,
    barAlignment:
      typeof input.barAlignment === "string" &&
      BAR_ALIGNMENTS.has(input.barAlignment as BarAlignment)
        ? (input.barAlignment as BarAlignment)
        : DEFAULT_SETTINGS.barAlignment,
    overflowMode:
      typeof input.overflowMode === "string" &&
      OVERFLOW_MODES.has(input.overflowMode as OverflowMode)
        ? (input.overflowMode as OverflowMode)
        : DEFAULT_SETTINGS.overflowMode,
    barHeightPx: clampInt(input.barHeightPx, 28, 44, DEFAULT_SETTINGS.barHeightPx),
    fontSizePx: clampInt(input.fontSizePx, 11, 15, DEFAULT_SETTINGS.fontSizePx),
    iconSizePx: clampInt(input.iconSizePx, 14, 20, DEFAULT_SETTINGS.iconSizePx),
    animationMs: clampInt(input.animationMs, 0, 400, DEFAULT_SETTINGS.animationMs),

    rootFolderId:
      typeof input.rootFolderId === "string" && input.rootFolderId.length <= 64
        ? input.rootFolderId.trim()
        : DEFAULT_SETTINGS.rootFolderId,
    workspaceFolderIds,
    showWorkspaceSwitcher:
      typeof input.showWorkspaceSwitcher === "boolean"
        ? input.showWorkspaceSwitcher
        : DEFAULT_SETTINGS.showWorkspaceSwitcher,
    showSearchButton:
      typeof input.showSearchButton === "boolean"
        ? input.showSearchButton
        : DEFAULT_SETTINGS.showSearchButton,
    showPinButton:
      typeof input.showPinButton === "boolean"
        ? input.showPinButton
        : DEFAULT_SETTINGS.showPinButton,
    showQuickBookmarkButton:
      typeof input.showQuickBookmarkButton === "boolean"
        ? input.showQuickBookmarkButton
        : DEFAULT_SETTINGS.showQuickBookmarkButton,
    showFolderBadges:
      typeof input.showFolderBadges === "boolean"
        ? input.showFolderBadges
        : DEFAULT_SETTINGS.showFolderBadges,

    defaultClickAction:
      typeof input.defaultClickAction === "string" &&
      DEFAULT_CLICK_ACTIONS.has(input.defaultClickAction as DefaultClickAction)
        ? (input.defaultClickAction as DefaultClickAction)
        : DEFAULT_SETTINGS.defaultClickAction,
    autoHideOnBackgroundOpen:
      typeof input.autoHideOnBackgroundOpen === "boolean"
        ? input.autoHideOnBackgroundOpen
        : DEFAULT_SETTINGS.autoHideOnBackgroundOpen,
    bulkOpenWarnThreshold,
    tooltipMode:
      typeof input.tooltipMode === "string" && TOOLTIP_MODES.has(input.tooltipMode as TooltipMode)
        ? (input.tooltipMode as TooltipMode)
        : DEFAULT_SETTINGS.tooltipMode,
    frecencyRanking:
      typeof input.frecencyRanking === "boolean"
        ? input.frecencyRanking
        : DEFAULT_SETTINGS.frecencyRanking,
    quickBookmarkMode:
      typeof input.quickBookmarkMode === "string" &&
      QUICK_BOOKMARK_MODES.has(input.quickBookmarkMode as QuickBookmarkMode)
        ? (input.quickBookmarkMode as QuickBookmarkMode)
        : DEFAULT_SETTINGS.quickBookmarkMode,

    siteRules: plainSiteRules,
  };
}

export function extractHostname(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase().replace(/\.+$/, "");
  } catch {
    return "";
  }
}

export interface SiteRuleResolution {
  mode: SiteRuleMode;
  inheritedFrom: string | null;
}

export function resolveSiteRuleDetailed(
  hostname: string,
  siteRules: Record<string, SiteRuleMode>,
): SiteRuleResolution {
  const clean = hostname.trim().toLowerCase().replace(/\.+$/, "");
  if (!clean || FORBIDDEN_KEYS.has(clean)) {
    return { mode: "default", inheritedFrom: null };
  }
  if (Object.hasOwn(siteRules, clean)) {
    const exact = siteRules[clean];
    if (exact) return { mode: exact, inheritedFrom: null };
  }

  // Never split IPv4 or IPv6 literals into parent domains
  if (isValidIpv4(clean) || clean.includes(":")) {
    return { mode: "default", inheritedFrom: null };
  }

  const parts = clean.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join(".");
    if (!FORBIDDEN_KEYS.has(parent) && Object.hasOwn(siteRules, parent)) {
      const inherited = siteRules[parent];
      if (inherited) return { mode: inherited, inheritedFrom: parent };
    }
  }
  return { mode: "default", inheritedFrom: null };
}

export function resolveSiteRule(
  hostname: string,
  siteRules: Record<string, SiteRuleMode>,
): SiteRuleMode {
  return resolveSiteRuleDetailed(hostname, siteRules).mode;
}

/**
 * Grapheme-cluster-safe first visual character (handles ZWJ family & flag emojis cleanly).
 */
export function firstGrapheme(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "•";
  if (graphemeSegmenter) {
    const iter = graphemeSegmenter.segment(trimmed)[Symbol.iterator]();
    const first = iter.next().value?.segment;
    if (first) return first.toUpperCase();
  }
  const chars = Array.from(trimmed);
  return (chars[0] ?? "•").toUpperCase();
}
