import type {
  DensityMode,
  ModifierKey,
  PinScope,
  Settings,
  SiteRuleMode,
  ThemeMode,
  TriggerMode,
  VisualStyle,
} from "./types";

export const DEFAULT_SETTINGS: Settings = {
  // User Decision A2: Smart Dwell default, with Micro-Handle, Edge-Bump & Modifier Hover all configurable
  triggerMode: "smart-dwell",
  showMicroHandle: false,
  dwellMs: 180,
  closeDelayMs: 280,
  triggerZonePx: 4,
  modifierKey: "alt",
  doubleClickPin: true,
  pinScope: "tab",
  globalPinned: false,
  // User Decision A3: Native Chrome/Firefox match default, with Compact/Icon-Only/Adaptive/Glass configurable
  visualStyle: "native",
  themeMode: "auto",
  density: "native",
  barHeightPx: 34,
  animationMs: 150,
  rootFolderId: "",
  workspaceFolderIds: [],
  showWorkspaceSwitcher: true,
  showSearchButton: true,
  showPinButton: true,
  showQuickBookmarkButton: true,
  suppressInFullscreen: true,
  siteRules: {},
};

const TRIGGER_MODES = new Set<TriggerMode>([
  "smart-dwell",
  "micro-handle",
  "edge-bump",
  "modifier-hover",
]);
const VISUAL_STYLES = new Set<VisualStyle>(["native", "glass"]);
const THEME_MODES = new Set<ThemeMode>(["auto", "light", "dark"]);
const DENSITY_MODES = new Set<DensityMode>(["native", "compact", "icon-only", "adaptive"]);
const MODIFIER_KEYS = new Set<ModifierKey>(["alt", "ctrl", "shift", "meta"]);
const PIN_SCOPES = new Set<PinScope>(["tab", "global"]);
const SITE_RULE_MODES = new Set<SiteRuleMode>(["default", "pinned", "modifier-only", "disabled"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_SITE_RULES = 200;
const HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
const IPV6_BRACKETED_RE = /^\[[0-9a-f:]+\]$/;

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
    visualStyle:
      typeof input.visualStyle === "string" && VISUAL_STYLES.has(input.visualStyle as VisualStyle)
        ? (input.visualStyle as VisualStyle)
        : DEFAULT_SETTINGS.visualStyle,
    themeMode:
      typeof input.themeMode === "string" && THEME_MODES.has(input.themeMode as ThemeMode)
        ? (input.themeMode as ThemeMode)
        : DEFAULT_SETTINGS.themeMode,
    density:
      typeof input.density === "string" && DENSITY_MODES.has(input.density as DensityMode)
        ? (input.density as DensityMode)
        : DEFAULT_SETTINGS.density,
    barHeightPx: clampInt(input.barHeightPx, 28, 44, DEFAULT_SETTINGS.barHeightPx),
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
    suppressInFullscreen:
      typeof input.suppressInFullscreen === "boolean"
        ? input.suppressInFullscreen
        : DEFAULT_SETTINGS.suppressInFullscreen,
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
