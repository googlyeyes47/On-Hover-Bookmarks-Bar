import {
  BROWSER_THEME_PRESET_MAP,
  extractHostname,
  getThemeFamilyId,
  isBookmarkUpdateNewer,
  isLegacyThemePresetId,
  resolveClickDisposition,
  resolveSiteRuleDetailed,
  sanitizeAccentHex,
  sanitizeSettings,
  UPGRADED_THEME_FAMILIES,
} from "../shared/defaults";
import {
  ACCENT_PRESET_OPTIONS,
  appendHighlightedText,
  appendQueryHighlightedText,
  applyStudioThemeToDocument,
  clearNode,
  createMonogramIcon,
  el,
  folderIconShapes,
  svgIcon,
} from "../shared/dom";
import { formatShortcutChord } from "../shared/shortcuts";
import { MAX_EFFECTS_PER_THEME, resolveActiveThemeEffectIds } from "../shared/theme-effects";
import type {
  ApplyExtensionProfileResult,
  BarLayout,
  BaseNonMetalThemeId,
  BgPushEvent,
  BgRequest,
  BookmarkNode,
  BrowserThemeColors,
  BrowserThemePresetId,
  CustomStylePreset,
  Depth3DMode,
  ExtensionProfile,
  ExtensionProfileIcon,
  ExtensionsSortMode,
  ExtensionsStatePayload,
  FolderIconStyle,
  FolderSummary,
  HighlightRange,
  InitStatePayload,
  InstalledExtensionInfo,
  OpenDisposition,
  SearchResultItem,
  Settings,
  ShadowPreset,
  SiteRuleMode,
  SurfaceTexture,
  ThemeEditionRank,
  ThemeMode,
  TriggerExtensionShortcutResult,
  UndoExtensionProfileResult,
  VisualStyle,
} from "../shared/types";

async function sendBg<T>(req: BgRequest): Promise<T> {
  const res = (await chrome.runtime.sendMessage(req)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!res?.ok) throw new Error(res && "error" in res ? res.error : "RPC error");
  return res.data;
}

function brandSvg(): SVGSVGElement {
  return svgIcon(
    [
      { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "5", rx: "2" } },
      { tag: "path", attrs: { d: "M6 14h12" } },
      { tag: "path", attrs: { d: "M9 18h6" } },
    ],
    16,
    "0 0 24 24",
    "brand-mark",
  );
}

function slidersSvg(): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "4", y1: "6", x2: "20", y2: "6" } },
      { tag: "line", attrs: { x1: "4", y1: "12", x2: "20", y2: "12" } },
      { tag: "line", attrs: { x1: "4", y1: "18", x2: "20", y2: "18" } },
      { tag: "circle", attrs: { cx: "9", cy: "6", r: "2", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "15", cy: "12", r: "2", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "11", cy: "18", r: "2", fill: "currentColor" } },
    ],
    14,
  );
}

function pinSvg(): SVGSVGElement {
  return svgIcon(
    [
      { tag: "path", attrs: { d: "M12 17v5" } },
      {
        tag: "path",
        attrs: {
          d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 0-2H8a1 1 0 0 0 0 2h1v4.76z",
        },
      },
    ],
    14,
  );
}

function searchSvg(): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
      { tag: "line", attrs: { x1: "20", y1: "20", x2: "16.65", y2: "16.65" } },
    ],
    14,
    "0 0 24 24",
    "search-icon",
  );
}

function infoSvg(): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
      { tag: "line", attrs: { x1: "12", y1: "16", x2: "12", y2: "12" } },
      { tag: "line", attrs: { x1: "12", y1: "8", x2: "12.01", y2: "8" } },
    ],
    16,
    "0 0 24 24",
    "info-banner-icon",
  );
}

function folderSvg(style: FolderIconStyle = "chrome"): SVGSVGElement {
  return svgIcon(folderIconShapes(style), 16);
}

function bookmarkManagerSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
        },
      },
    ],
    size,
  );
}

function puzzleSvg(size = 20): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.404 2.404 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z",
          fill: "currentColor",
          "fill-opacity": "0.12",
        },
      },
    ],
    size,
  );
}

function gearSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
      {
        attrs: {
          d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
        },
      },
    ],
    size,
  );
}

function starSvg(filled: boolean, size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        tag: "polygon",
        attrs: {
          points:
            "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2",
          fill: filled ? "currentColor" : "none",
        },
      },
    ],
    size,
  );
}

function profileIconSvg(icon: ExtensionProfileIcon, size = 12): SVGSVGElement {
  switch (icon) {
    case "code":
      return svgIcon(
        [
          { tag: "polyline", attrs: { points: "16 18 22 12 16 6" } },
          { tag: "polyline", attrs: { points: "8 6 2 12 8 18" } },
        ],
        size,
      );
    case "briefcase":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "2", y: "7", width: "20", height: "14", rx: "2" } },
          { attrs: { d: "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" } },
        ],
        size,
      );
    case "shield":
      return svgIcon([{ attrs: { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" } }], size);
    case "sparkles":
      return svgIcon(
        [
          { attrs: { d: "M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z" } },
          { attrs: { d: "M5 17l.9 2.1L8 20l-2.1.9L5 23l-.9-2.1L2 20l2.1-.9L5 17z" } },
        ],
        size,
      );
    case "book":
      return svgIcon(
        [
          { attrs: { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" } },
          { attrs: { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" } },
        ],
        size,
      );
    case "gamepad":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "2", y: "6", width: "20", height: "12", rx: "4" } },
          { tag: "line", attrs: { x1: "6", y1: "12", x2: "10", y2: "12" } },
          { tag: "line", attrs: { x1: "8", y1: "10", x2: "8", y2: "14" } },
          { tag: "circle", attrs: { cx: "16", cy: "11", r: "1", fill: "currentColor" } },
          { tag: "circle", attrs: { cx: "18", cy: "13", r: "1", fill: "currentColor" } },
        ],
        size,
      );
    case "palette":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 2a10 10 0 0 0 0 20h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4a6 6 0 0 0 6-6 5 5 0 0 0-5-5h-5z",
            },
          },
        ],
        size,
      );
    case "globe":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
          { tag: "line", attrs: { x1: "3", y1: "12", x2: "21", y2: "12" } },
          { attrs: { d: "M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z" } },
        ],
        size,
      );
    case "zap":
      return svgIcon(
        [{ tag: "polygon", attrs: { points: "13 2 3 14 12 14 11 22 21 10 12 10 13 2" } }],
        size,
      );
    case "wrench":
      return svgIcon(
        [
          {
            attrs: {
              d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
            },
          },
        ],
        size,
      );
    case "focus":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "7" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "2.5" } },
        ],
        size,
      );
    default:
      return svgIcon(
        [
          { tag: "polygon", attrs: { points: "12 2 2 7 12 12 22 7 12 2" } },
          { tag: "polyline", attrs: { points: "2 17 12 22 22 17" } },
          { tag: "polyline", attrs: { points: "2 12 12 17 22 12" } },
        ],
        size,
      );
  }
}

function faviconNode(faviconData?: string, monogram?: string, hue?: number): HTMLElement {
  const wrap = el("span", { className: "row-icon" });
  const fallback = () => {
    clearNode(wrap);
    wrap.appendChild(createMonogramIcon(monogram || "•", hue ?? 215, 16));
  };
  if (faviconData) {
    const img = el("img", {
      attrs: {
        src: `data:image/png;base64,${faviconData}`,
        alt: "",
        width: "16",
        height: "16",
      },
    });
    img.addEventListener("error", fallback, { once: true });
    wrap.appendChild(img);
  } else {
    fallback();
  }
  return wrap;
}

function extIconNode(iconBase64?: string, monogram?: string, hue?: number): HTMLElement {
  const wrap = el("span", { className: "row-icon ext-row-icon" });
  const fallback = () => {
    clearNode(wrap);
    wrap.appendChild(createMonogramIcon(monogram || "•", hue ?? 215, 18));
  };
  if (iconBase64) {
    const img = el("img", {
      attrs: {
        src: `data:image/png;base64,${iconBase64}`,
        alt: "",
        width: "18",
        height: "18",
      },
    });
    img.addEventListener("error", fallback, { once: true });
    wrap.appendChild(img);
  } else {
    fallback();
  }
  return wrap;
}

function matchesExtensionQuery(ext: InstalledExtensionInfo, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const nameLower = ext.name.toLowerCase();
  const shortLower = ext.shortName.toLowerCase();
  const descLower = ext.description.toLowerCase();
  return tokens.every(
    (tok) => nameLower.includes(tok) || shortLower.includes(tok) || descLower.includes(tok),
  );
}

function sortExtensions(
  items: readonly InstalledExtensionInfo[],
  mode: ExtensionsSortMode,
): InstalledExtensionInfo[] {
  return [...items].sort((a, b) => {
    if (mode === "enabled-first" && a.enabled !== b.enabled) {
      return a.enabled ? -1 : 1;
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

function appendMatchText(
  target: HTMLElement,
  text: string,
  ranges: ReadonlyArray<HighlightRange> | undefined,
  query: string,
): void {
  if (ranges && ranges.length > 0) {
    appendHighlightedText(target, text, ranges, "hb-match");
  } else {
    appendQueryHighlightedText(target, text, query, "hb-match");
  }
}

async function getToggleShortcutLabel(): Promise<string> {
  try {
    const commands = await chrome.commands.getAll();
    const toggle = commands.find((c) => c.name === "toggle-bar");
    return toggle?.shortcut || "Alt+B";
  } catch {
    return "Alt+B";
  }
}

interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  dataset?: Record<string, string>;
}

interface QuickThemeEntry {
  id: BrowserThemePresetId;
  shortLabel: string;
}

const POPUP_QUICK_THEMES: readonly QuickThemeEntry[] = [
  // Top 5 Jury Brushed Metals (#1–#4)
  { id: "natural-titanium", shortLabel: "Titanium" },
  { id: "sunburst-slate", shortLabel: "Sunburst" },
  { id: "dark-ruthenium", shortLabel: "Ruthenium" },
  { id: "aged-bronze", shortLabel: "Bronze" },
  // Jury #5 + Classic Dark Curated
  { id: "daylight-brushed-metal", shortLabel: "Silver Metal" },
  { id: "dark-brushed-metal", shortLabel: "Dark Metal" },
  { id: "dark-oled", shortLabel: "Dark OLED" },
  { id: "kyoto-obsidian", shortLabel: "Kyoto Ink" },
  // 4 Seasons
  { id: "spring-blossom", shortLabel: "Spring" },
  { id: "summer-solstice", shortLabel: "Summer" },
  { id: "autumn-ember", shortLabel: "Fall" },
  { id: "winter-frost", shortLabel: "Winter" },
  // Daylight & Weather
  { id: "warm-oled", shortLabel: "Warm OLED" },
  { id: "botanical-porcelain", shortLabel: "Porcelain" },
  { id: "rainy-day", shortLabel: "Rainy" },
  { id: "sunny-day", shortLabel: "Sunny" },
];

function shortEditionWord(editionName?: string): string {
  if (!editionName) return "";
  const words = editionName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const last = words[words.length - 1] ?? "";
  if (last === "Stone" && words.length >= 2) {
    return words[words.length - 2] ?? last;
  }
  return last;
}

function isQuickThemeActive(settings: Settings, quickThemeId: BrowserThemePresetId): boolean {
  return (
    settings.themeSurfaceMode === "preset" &&
    !isLegacyThemePresetId(settings.themePresetId) &&
    getThemeFamilyId(settings.themePresetId) === quickThemeId
  );
}

function matchesCustomPreset(settings: Settings, preset: CustomStylePreset): boolean {
  const entries = Object.entries(preset.patch) as Array<[keyof Settings, unknown]>;
  if (entries.length === 0) return false;
  for (const [k, v] of entries) {
    if (settings[k] !== v) return false;
  }
  return true;
}

function resolveLookSwatchHex(preset: CustomStylePreset): string | null {
  const { patch } = preset;
  if (patch.themeSurfaceMode === "preset" && patch.themePresetId) {
    const found = BROWSER_THEME_PRESET_MAP.get(patch.themePresetId);
    if (found) return found.barHex;
  }
  if (patch.themeSurfaceMode === "custom" && patch.customBarHex) {
    return sanitizeAccentHex(patch.customBarHex, "");
  }
  if (patch.accentPreset === "custom" && patch.accentCustomHex) {
    return sanitizeAccentHex(patch.accentCustomHex, "");
  }
  if (patch.accentPreset && patch.accentPreset !== "custom") {
    const opt = ACCENT_PRESET_OPTIONS.find((item) => item.id === patch.accentPreset);
    if (opt) return opt.swatchHex;
  }
  return null;
}

function buildSegmentedRow<V extends string>(
  label: string,
  options: ReadonlyArray<SegmentedOption<V>>,
  initialValue: V,
  onSelect: (value: V) => void,
  allowReselect?: () => boolean,
  ariaLabel?: string,
): { row: HTMLElement; sync: (activeValue: V) => void } {
  const buttons = new Map<V, HTMLButtonElement>();
  const group = el("div", {
    className: "seg-group",
    attrs: { role: "group", "aria-label": ariaLabel ?? label },
  });

  for (const opt of options) {
    const btn = el("button", {
      className: "seg-btn",
      type: "button",
      text: opt.label,
      attrs: { "aria-pressed": String(opt.value === initialValue) },
      dataset: opt.dataset,
      on: {
        click: () => {
          if (btn.getAttribute("aria-pressed") === "true" && !allowReselect?.()) return;
          onSelect(opt.value);
        },
      },
    });
    buttons.set(opt.value, btn);
    group.appendChild(btn);
  }

  const row = el(
    "div",
    { className: "drawer-row" },
    el("span", { className: "drawer-label", text: label }),
    group,
  );

  const sync = (activeValue: V) => {
    for (const [val, btn] of buttons.entries()) {
      btn.setAttribute("aria-pressed", String(val === activeValue));
    }
  };

  return { row, sync };
}

interface FolderStackEntry {
  id: string;
  title: string;
  items: BookmarkNode[];
}

function findFolderInTree(nodes: BookmarkNode[], folderId: string): BookmarkNode | null {
  for (const node of nodes) {
    if (node.type === "folder") {
      if (node.id === folderId) return node;
      if (node.children) {
        const found = findFolderInTree(node.children, folderId);
        if (found) return found;
      }
    }
  }
  return null;
}

async function initPopup(): Promise<void> {
  const container = document.getElementById("app");
  if (!container) return;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const tabId = tab?.id;
    const isIncognito = Boolean(tab?.incognito);
    const tabUrl = tab?.url ?? "";
    const tabTitle = tab?.title?.trim() ?? "";
    const hostname = extractHostname(tabUrl);
    const isWebPage = tabUrl.startsWith("http://") || tabUrl.startsWith("https://");

    const [shortcutLabel, init, initialPinState, initialCustomPresets] = await Promise.all([
      getToggleShortcutLabel(),
      sendBg<InitStatePayload>({ type: "GET_INIT_STATE", pageUrl: tabUrl }),
      isWebPage && typeof tabId === "number"
        ? sendBg<{ pinned: boolean; supported: boolean }>({
            type: "GET_TAB_PIN_STATE",
            tabId,
          }).catch(() => ({ pinned: false, supported: false }))
        : Promise.resolve({ pinned: false, supported: false }),
      sendBg<CustomStylePreset[]>({ type: "GET_CUSTOM_PRESETS" }).catch(() => []),
    ]);

    let currentSettings: Settings = init.settings;
    let currentBrowserTheme: BrowserThemeColors | null = init.browserTheme ?? null;
    let customPresets: CustomStylePreset[] = Array.isArray(initialCustomPresets)
      ? initialCustomPresets
      : [];
    let currentBookmark = init.currentPageBookmark;
    let activeFolderId = init.activeFolderId;
    let activeFolderTitle = init.activeFolderTitle;
    let lastBookmarkRevision = init.revision;
    let lastBookmarkEpoch = init.swEpoch;
    let bmRefreshSeq = 0;
    let bmRefreshTimer: number | null = null;
    let bmSyncPulseActive = false;
    let bmSyncPulseTimer: number | null = null;
    let foldersCache: FolderSummary[] | null = null;
    let syncBookmarkUi: (() => void) | null = null;

    const darkMql = window.matchMedia("(prefers-color-scheme: dark)");
    const syncAppearance = (settings: Settings) => {
      applyStudioThemeToDocument(settings.studioTheme, document, {
        settings,
        browserTheme: currentBrowserTheme,
      });
      document.documentElement.dataset.motion = settings.motionStyle;
    };
    const handleColorSchemeChange = () => {
      syncAppearance(currentSettings);
    };

    syncAppearance(currentSettings);
    darkMql.addEventListener("change", handleColorSchemeChange);

    const drawerSyncFns: Array<(s: Settings) => void> = [];
    const applySettingPatch = async (patch: Partial<Settings>) => {
      try {
        const prevFolderIconStyle = currentSettings.folderIconStyle;
        const prevShowFolderBadges = currentSettings.showFolderBadges;
        const updated = await sendBg<Settings>({ type: "UPDATE_SETTINGS", patch });
        currentSettings = updated;
        syncAppearance(currentSettings);
        for (const fn of drawerSyncFns) fn(currentSettings);
        if (
          activeMode === "bookmarks" &&
          !searchInput.value.trim() &&
          (prevFolderIconStyle !== currentSettings.folderIconStyle ||
            prevShowFolderBadges !== currentSettings.showFolderBadges)
        ) {
          renderFolder(true);
        }
      } catch {
        // Ignore transient RPC error
      }
    };

    const folderStack: FolderStackEntry[] = [
      { id: init.activeFolderId, title: init.activeFolderTitle, items: init.items },
    ];

    const listEl = el("div", {
      id: "hb-pop-listbox",
      className: "list",
      attrs: { role: "listbox", "aria-label": "Bookmarks" },
    });
    const crumbEl = el("div", { className: "crumb", attrs: { "aria-live": "polite" } });
    const profilesStripEl = el("div", {
      id: "hb-pop-ext-profiles",
      className: "ext-profiles-strip",
      attrs: { role: "group", "aria-label": "Extension profiles" },
    });
    profilesStripEl.hidden = true;
    const tabPanelEl = el(
      "div",
      {
        id: "hb-pop-tabpanel",
        className: "browser-tabpanel",
        attrs: {
          role: "tabpanel",
          "aria-labelledby": "hb-pop-tab-bookmarks",
        },
      },
      crumbEl,
      profilesStripEl,
      listEl,
    );

    const toastMsgEl = el("span", { className: "pop-toast-msg" });
    const toastActionsEl = el("div", { className: "pop-toast-actions" });
    const toastEl = el(
      "div",
      {
        id: "hb-pop-toast",
        className: "pop-toast",
        attrs: { role: "status", "aria-live": "polite" },
      },
      toastMsgEl,
      toastActionsEl,
    );
    toastEl.hidden = true;

    const searchInput = el("input", {
      type: "search",
      attrs: {
        role: "combobox",
        "aria-expanded": "true",
        "aria-controls": "hb-pop-listbox",
        "aria-autocomplete": "list",
        placeholder: "Search all bookmarks…",
        "aria-label": "Search all bookmarks",
        autocomplete: "off",
      },
    });

    type PopupMode = "bookmarks" | "extensions";
    let activeMode: PopupMode = "bookmarks";
    let extensionsLoaded = false;
    let extensionsPermissionGranted = false;
    let extensionsNativeBridgePermissionGranted = false;
    let extensionsItems: InstalledExtensionInfo[] = [];
    let pinnedExtensionIds: string[] = [];
    let extensionProfiles: ExtensionProfile[] = [];
    let activeExtensionProfileId: string | null = null;
    let extLoadSeq = 0;
    let permRequestPending = false;
    let pendingProfileId: string | null = null;
    let undoInFlight = false;
    let closingForShortcut = false;
    const pendingToggleIds = new Set<string>();
    const pendingPinIds = new Set<string>();

    let toastTimer: number | null = null;
    let toastRemainingMs = 0;
    let toastStartedAt = 0;
    let toastHovered = false;
    let toastFocused = false;

    const clearToastTimer = () => {
      if (toastTimer !== null) {
        window.clearTimeout(toastTimer);
        toastTimer = null;
      }
    };

    const hideToast = () => {
      clearToastTimer();
      toastRemainingMs = 0;
      toastEl.hidden = true;
      toastMsgEl.textContent = "";
      clearNode(toastActionsEl);
    };

    const scheduleToastDismiss = (delayMs: number) => {
      clearToastTimer();
      toastRemainingMs = delayMs;
      if (toastHovered || toastFocused) return;
      toastStartedAt = Date.now();
      toastTimer = window.setTimeout(
        () => {
          toastTimer = null;
          hideToast();
        },
        Math.max(0, delayMs),
      );
    };

    const pauseToastTimer = () => {
      if (toastTimer !== null) {
        const elapsed = Date.now() - toastStartedAt;
        toastRemainingMs = Math.max(800, toastRemainingMs - elapsed);
        clearToastTimer();
      }
    };

    const resumeToastTimer = () => {
      if (!toastEl.hidden && !toastHovered && !toastFocused && toastRemainingMs > 0) {
        scheduleToastDismiss(toastRemainingMs);
      }
    };

    toastEl.addEventListener("pointerenter", () => {
      toastHovered = true;
      pauseToastTimer();
    });
    toastEl.addEventListener("pointerleave", () => {
      toastHovered = false;
      resumeToastTimer();
    });
    toastEl.addEventListener("focusin", () => {
      toastFocused = true;
      pauseToastTimer();
    });
    toastEl.addEventListener("focusout", () => {
      window.setTimeout(() => {
        if (!toastEl.contains(document.activeElement)) {
          toastFocused = false;
          resumeToastTimer();
        }
      }, 0);
    });
    toastEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        hideToast();
        searchInput.focus();
      }
    });

    interface ToastActionSpec {
      label: string;
      onClick: () => void | Promise<void>;
    }

    const showToast = (message: string, action?: ToastActionSpec, durationMs = 5000) => {
      clearToastTimer();
      toastHovered = false;
      toastFocused = false;
      clearNode(toastActionsEl);
      toastEl.hidden = false;
      toastMsgEl.textContent = message;
      if (action) {
        toastActionsEl.appendChild(
          el("button", {
            className: "pop-toast-undo",
            type: "button",
            text: action.label,
            on: {
              click: () => {
                void action.onClick();
              },
            },
          }),
        );
      }
      scheduleToastDismiss(durationMs);
    };

    const extCountBadge = el("span", { className: "mode-count" });
    extCountBadge.hidden = true;

    const tabBookmarksBtn = el("button", {
      id: "hb-pop-tab-bookmarks",
      className: "mode-tab",
      type: "button",
      text: "Bookmarks",
      attrs: {
        role: "tab",
        "aria-selected": "true",
        "aria-controls": "hb-pop-tabpanel",
        tabindex: "0",
      },
    });

    const tabExtensionsBtn = el(
      "button",
      {
        id: "hb-pop-tab-extensions",
        className: "mode-tab",
        type: "button",
        attrs: {
          role: "tab",
          "aria-selected": "false",
          "aria-controls": "hb-pop-tabpanel",
          tabindex: "-1",
        },
      },
      el("span", { text: "Extensions" }),
      extCountBadge,
    );

    const modeTabs = el(
      "div",
      { className: "mode-tabs", attrs: { role: "presentation" } },
      tabBookmarksBtn,
      tabExtensionsBtn,
    );
    const modeBar = el(
      "div",
      {
        className: "mode-bar",
        attrs: { role: "tablist", "aria-label": "Popup view mode" },
      },
      modeTabs,
    );

    let searchSeq = 0;
    let selectedIdx = 0;
    let visibleRows: Array<{ el: HTMLElement; activate: (disp: OpenDisposition) => void }> = [];

    const syncActiveDescendant = () => {
      const current = activeMode === "bookmarks" ? visibleRows[selectedIdx] : undefined;
      if (current) {
        searchInput.setAttribute("aria-activedescendant", current.el.id);
      } else {
        searchInput.removeAttribute("aria-activedescendant");
      }
    };

    const updateSelection = (nextIdx: number) => {
      if (visibleRows.length === 0) {
        syncActiveDescendant();
        return;
      }
      const prev = visibleRows[selectedIdx];
      if (prev) {
        prev.el.dataset.selected = "false";
        if (activeMode === "bookmarks") {
          prev.el.setAttribute("aria-selected", "false");
        }
      }
      selectedIdx = (nextIdx + visibleRows.length) % visibleRows.length;
      const next = visibleRows[selectedIdx];
      if (next) {
        next.el.dataset.selected = "true";
        if (activeMode === "bookmarks") {
          next.el.setAttribute("aria-selected", "true");
        }
        next.el.scrollIntoView({ block: "nearest" });
      }
      syncActiveDescendant();
    };

    const syncExtCountBadge = () => {
      if (!extensionsPermissionGranted) {
        extCountBadge.hidden = true;
        extCountBadge.textContent = "";
        return;
      }
      const enabledCount = extensionsItems.filter((ext) => !ext.isSelf && ext.enabled).length;
      extCountBadge.textContent = String(enabledCount);
      extCountBadge.hidden = false;
    };

    const openUrlAndMaybeClose = async (
      url: string,
      disp: OpenDisposition,
      bookmarkId?: string,
    ) => {
      try {
        const shouldRecordFrecency = Boolean(bookmarkId) && !isIncognito && disp !== "incognito";
        await sendBg({
          type: "OPEN_URL",
          url,
          disposition: disp,
          tabId,
          ...(shouldRecordFrecency ? { bookmarkId } : {}),
        });
        if (disp === "current") window.close();
      } catch {
        // Ignore transient RPC error
      }
    };

    interface BookmarkFocusSnapshot {
      wasInSearch: boolean;
      focusedRowId?: string;
      focusedRowIdx: number;
      focusedCrumbBtnId?: string;
      prevSelectedId?: string;
    }

    const captureBookmarkFocus = (): BookmarkFocusSnapshot => {
      const activeEl = document.activeElement;
      const wasInSearch = activeEl === searchInput;
      let focusedRowId: string | undefined;
      let focusedRowIdx = -1;
      let focusedCrumbBtnId: string | undefined;

      if (activeEl instanceof HTMLElement) {
        if (listEl.contains(activeEl)) {
          const rowEl = activeEl.closest<HTMLElement>(".row[data-id]");
          if (rowEl) {
            focusedRowId = rowEl.dataset.id;
            focusedRowIdx = visibleRows.findIndex((r) => r.el === rowEl);
          }
        } else if (crumbEl.contains(activeEl) && activeEl.id) {
          focusedCrumbBtnId = activeEl.id;
        }
      }

      const prevSelectedId = visibleRows[selectedIdx]?.el.dataset.id;
      return { wasInSearch, focusedRowId, focusedRowIdx, focusedCrumbBtnId, prevSelectedId };
    };

    const resolveTargetSelectedIdx = (
      ids: readonly string[],
      snap: BookmarkFocusSnapshot,
      isRefresh: boolean,
    ): number => {
      if (ids.length === 0) return 0;
      if (isRefresh && snap.focusedRowId) {
        const idx = ids.indexOf(snap.focusedRowId);
        if (idx >= 0) return idx;
        if (snap.focusedRowIdx >= 0) return Math.min(snap.focusedRowIdx, ids.length - 1);
      }
      if (isRefresh && snap.prevSelectedId) {
        const idx = ids.indexOf(snap.prevSelectedId);
        if (idx >= 0) return idx;
      }
      return 0;
    };

    const restoreBookmarkFocus = (snap: BookmarkFocusSnapshot, isRefresh: boolean) => {
      if (snap.focusedRowId) {
        if (isRefresh) {
          const nextRow = listEl.querySelector<HTMLElement>(
            `.row[data-id="${CSS.escape(snap.focusedRowId)}"]`,
          );
          if (nextRow) {
            nextRow.focus({ preventScroll: true });
            return;
          }
          if (visibleRows.length > 0) {
            const fallbackIdx =
              snap.focusedRowIdx >= 0 ? Math.min(snap.focusedRowIdx, visibleRows.length - 1) : 0;
            visibleRows[fallbackIdx]?.el.focus({ preventScroll: true });
            return;
          }
        } else if (visibleRows.length > 0) {
          visibleRows[0]?.el.focus({ preventScroll: true });
          return;
        }
        searchInput.focus();
        return;
      }

      if (snap.focusedCrumbBtnId) {
        const nextBtn = crumbEl.querySelector<HTMLElement>(
          `#${CSS.escape(snap.focusedCrumbBtnId)}`,
        );
        if (nextBtn) {
          nextBtn.focus({ preventScroll: true });
          return;
        }
        const mgrBtn = crumbEl.querySelector<HTMLElement>("#hb-popup-bm-manager-btn");
        (mgrBtn ?? searchInput).focus();
        return;
      }

      if (snap.wasInSearch && document.activeElement !== searchInput) {
        searchInput.focus();
      }
    };

    const updateSyncCueDom = () => {
      const cue = crumbEl.querySelector<HTMLElement>(".bm-sync-cue");
      if (!cue) return;
      cue.dataset.synced = String(bmSyncPulseActive);
      cue.title = bmSyncPulseActive
        ? "Synced with Chrome Bookmarks"
        : "2-way live sync with Chrome Bookmarks";
    };

    const triggerBmSyncCue = () => {
      bmSyncPulseActive = true;
      if (bmSyncPulseTimer !== null) {
        window.clearTimeout(bmSyncPulseTimer);
      }
      updateSyncCueDom();
      bmSyncPulseTimer = window.setTimeout(() => {
        bmSyncPulseTimer = null;
        bmSyncPulseActive = false;
        updateSyncCueDom();
      }, 1600);
    };

    const renderBookmarksCrumb = (titleText: string, showBack: boolean, folderId: string) => {
      crumbEl.classList.remove("ext-crumb");
      crumbEl.classList.add("bm-crumb");
      clearNode(crumbEl);

      const mainWrap = el("div", { className: "bm-crumb-main" });
      if (showBack) {
        mainWrap.appendChild(
          el("button", {
            id: "hb-popup-bm-back-btn",
            className: "btn-small bm-crumb-back",
            type: "button",
            text: "← Back",
            on: {
              click: () => {
                folderStack.pop();
                renderFolder();
              },
            },
          }),
        );
      }
      mainWrap.appendChild(
        el("span", {
          className: "bm-crumb-title",
          text: titleText,
          title: titleText,
        }),
      );

      const syncCue = el(
        "span",
        {
          className: "bm-sync-cue",
          title: bmSyncPulseActive
            ? "Synced with Chrome Bookmarks"
            : "2-way live sync with Chrome Bookmarks",
          dataset: { synced: String(bmSyncPulseActive) },
        },
        el("span", { className: "bm-sync-dot", attrs: { "aria-hidden": "true" } }),
        el("span", { className: "bm-sync-label", text: "Live" }),
      );

      const managerBtn = el(
        "button",
        {
          id: "hb-popup-bm-manager-btn",
          className: "btn-small bm-manager-btn",
          type: "button",
          title: "Open Chrome Bookmark Manager (chrome://bookmarks)",
          on: {
            click: async () => {
              try {
                await sendBg({ type: "OPEN_BOOKMARK_MANAGER", folderId });
                window.close();
              } catch {
                // Ignore transient RPC failure
              }
            },
          },
        },
        bookmarkManagerSvg(12),
        el("span", { text: "Bookmark Manager" }),
      );

      crumbEl.appendChild(mainWrap);
      crumbEl.appendChild(el("div", { className: "bm-crumb-actions" }, syncCue, managerBtn));
    };

    const renderFolder = (isRefresh = false) => {
      const current = folderStack.at(-1);
      if (!current) return;
      const focusSnap = captureBookmarkFocus();
      const items = current.items.filter((i) => i.type !== "separator");
      const targetSelectedIdx = resolveTargetSelectedIdx(
        items.map((item) => item.id),
        focusSnap,
        isRefresh,
      );

      visibleRows = [];
      selectedIdx = targetSelectedIdx;
      renderBookmarksCrumb(current.title, folderStack.length > 1, current.id);

      clearNode(listEl);
      if (items.length === 0) {
        listEl.appendChild(el("div", { className: "empty", text: "This folder is empty." }));
        syncActiveDescendant();
        restoreBookmarkFocus(focusSnap, isRefresh);
        return;
      }

      for (const item of items) {
        const isFolder = item.type === "folder";
        const rowIdx = visibleRows.length;
        const isSelected = rowIdx === targetSelectedIdx;
        const childCount = isFolder
          ? (item.children ?? []).filter((c) => c.type !== "separator").length
          : 0;

        const row = el(
          "button",
          {
            id: `hb-pop-opt-${rowIdx}`,
            className: "row",
            type: "button",
            title: item.url ?? item.title,
            attrs: { role: "option", "aria-selected": String(isSelected) },
            dataset: { selected: String(isSelected), id: item.id },
          },
          isFolder
            ? el("span", { className: "row-icon" }, folderSvg(currentSettings.folderIconStyle))
            : faviconNode(item.faviconData, item.monogram, item.hue),
          el(
            "span",
            { className: "row-text" },
            el("span", { className: "row-title", text: item.title }),
            item.url ? el("span", { className: "row-sub", text: item.url }) : null,
          ),
          isFolder && currentSettings.showFolderBadges
            ? el("span", {
                className: "row-badge",
                text: String(childCount),
                attrs: { "aria-label": `${childCount} items` },
              })
            : null,
          isFolder
            ? el("span", {
                className: "row-chevron",
                text: "›",
                attrs: { "aria-hidden": "true" },
              })
            : null,
        );

        const activate = (disp: OpenDisposition) => {
          if (isFolder) {
            folderStack.push({ id: item.id, title: item.title, items: item.children ?? [] });
            renderFolder();
          } else if (item.url) {
            void openUrlAndMaybeClose(item.url, disp, item.id);
          }
        };

        row.addEventListener("click", (e) => {
          activate(resolveClickDisposition(e, currentSettings.defaultClickAction));
        });
        row.addEventListener("auxclick", (e) => {
          if (e.button === 1 && !isFolder && item.url) {
            e.preventDefault();
            void openUrlAndMaybeClose(
              item.url,
              resolveClickDisposition(e, currentSettings.defaultClickAction),
              item.id,
            );
          }
        });

        visibleRows.push({ el: row, activate });
        listEl.appendChild(row);
      }
      syncActiveDescendant();
      restoreBookmarkFocus(focusSnap, isRefresh);
    };

    const renderSearch = async (query: string, isRefresh = false) => {
      const seq = ++searchSeq;
      try {
        const hits = await sendBg<SearchResultItem[]>({
          type: "SEARCH_BOOKMARKS",
          query,
          limit: 25,
        });
        if (activeMode !== "bookmarks" || seq !== searchSeq || searchInput.value.trim() !== query) {
          return;
        }
        const focusSnap = captureBookmarkFocus();
        const targetSelectedIdx = resolveTargetSelectedIdx(
          hits.map((hit) => hit.id),
          focusSnap,
          isRefresh,
        );
        visibleRows = [];
        selectedIdx = targetSelectedIdx;
        const currentFolderId = folderStack.at(-1)?.id ?? activeFolderId;
        renderBookmarksCrumb(
          `${hits.length} ${hits.length === 1 ? "result" : "results"} for "${query}"`,
          false,
          currentFolderId,
        );
        clearNode(listEl);

        if (hits.length === 0) {
          listEl.appendChild(el("div", { className: "empty", text: "No matching bookmarks." }));
          syncActiveDescendant();
          restoreBookmarkFocus(focusSnap, isRefresh);
          return;
        }
        for (const hit of hits) {
          const rowIdx = visibleRows.length;
          const isSelected = rowIdx === targetSelectedIdx;
          const titleSpan = el("span", { className: "row-title" });
          appendMatchText(titleSpan, hit.title, hit.titleMatches, query);

          const subSpan = el("span", { className: "row-sub" });
          if (hit.folderPath) {
            appendMatchText(subSpan, hit.folderPath, hit.folderMatches, query);
            subSpan.appendChild(document.createTextNode(" · "));
          }
          appendMatchText(subSpan, hit.url, hit.urlMatches, query);

          const row = el(
            "button",
            {
              id: `hb-pop-opt-${rowIdx}`,
              className: "row",
              type: "button",
              title: hit.url,
              attrs: { role: "option", "aria-selected": String(isSelected) },
              dataset: { selected: String(isSelected), id: hit.id },
            },
            faviconNode(hit.faviconData, hit.monogram, hit.hue),
            el("span", { className: "row-text" }, titleSpan, subSpan),
          );

          const activate = (disp: OpenDisposition) =>
            void openUrlAndMaybeClose(hit.url, disp, hit.id);

          row.addEventListener("click", (e) => {
            activate(resolveClickDisposition(e, currentSettings.defaultClickAction));
          });
          row.addEventListener("auxclick", (e) => {
            if (e.button === 1) {
              e.preventDefault();
              void openUrlAndMaybeClose(
                hit.url,
                resolveClickDisposition(e, currentSettings.defaultClickAction),
                hit.id,
              );
            }
          });
          visibleRows.push({ el: row, activate });
          listEl.appendChild(row);
        }
        syncActiveDescendant();
        restoreBookmarkFocus(focusSnap, isRefresh);
      } catch {
        // Ignore stale error
      }
    };

    const loadExtensionsState = async (
      force = false,
      preserveSelectedId?: string,
    ): Promise<void> => {
      if (extensionsLoaded && !force) return;
      const seq = ++extLoadSeq;
      try {
        const state = await sendBg<ExtensionsStatePayload>({ type: "GET_EXTENSIONS_STATE" });
        if (seq !== extLoadSeq) return;
        extensionsLoaded = true;
        extensionsPermissionGranted = Boolean(state.permissionGranted);
        extensionsNativeBridgePermissionGranted = Boolean(state.nativeBridgePermissionGranted);
        extensionsItems = Array.isArray(state.items) ? state.items : [];
        pinnedExtensionIds = Array.isArray(state.pinnedExtensionIds)
          ? state.pinnedExtensionIds
          : [];
        extensionProfiles = Array.isArray(state.extensionProfiles) ? state.extensionProfiles : [];
        activeExtensionProfileId = state.activeExtensionProfileId ?? null;
        syncExtCountBadge();
        if (activeMode === "extensions") {
          renderExtensions(preserveSelectedId);
        }
      } catch {
        if (seq !== extLoadSeq) return;
        extensionsLoaded = true;
        extensionsPermissionGranted = false;
        extensionsNativeBridgePermissionGranted = false;
        extensionsItems = [];
        pinnedExtensionIds = [];
        extensionProfiles = [];
        activeExtensionProfileId = null;
        syncExtCountBadge();
        if (activeMode === "extensions") {
          renderExtensions();
        }
      }
    };

    const toggleExtension = async (ext: InstalledExtensionInfo) => {
      const canToggle = !ext.isSelf && ext.mayDisable && (ext.enabled || ext.mayEnable);
      if (!canToggle || pendingToggleIds.has(ext.id)) return;
      const prevEnabled = ext.enabled;
      const prevHasOptions = ext.hasOptions;
      const nextEnabled = !prevEnabled;
      pendingToggleIds.add(ext.id);
      ext.enabled = nextEnabled;
      if (!nextEnabled) {
        ext.hasOptions = false;
      }
      syncExtCountBadge();
      renderExtensions(ext.id);
      try {
        await sendBg<{ ok: boolean; id: string; enabled: boolean }>({
          type: "SET_EXTENSION_ENABLED",
          id: ext.id,
          enabled: nextEnabled,
        });
        pendingToggleIds.delete(ext.id);
        await loadExtensionsState(true, ext.id);
      } catch {
        ext.enabled = prevEnabled;
        ext.hasOptions = prevHasOptions;
        pendingToggleIds.delete(ext.id);
        syncExtCountBadge();
        renderExtensions(ext.id);
      }
    };

    const togglePinExtension = async (ext: InstalledExtensionInfo) => {
      if (ext.isSelf || pendingPinIds.has(ext.id)) return;
      const prevPinnedIds = [...pinnedExtensionIds];
      const wasPinned = pinnedExtensionIds.includes(ext.id);
      pendingPinIds.add(ext.id);
      if (wasPinned) {
        pinnedExtensionIds = pinnedExtensionIds.filter((id) => id !== ext.id);
        ext.pinned = false;
      } else {
        pinnedExtensionIds = [...pinnedExtensionIds, ext.id];
        ext.pinned = true;
      }
      renderExtensions(ext.id);
      try {
        const res = await sendBg<{
          ok: true;
          id: string;
          pinned: boolean;
          pinnedExtensionIds: string[];
        }>({
          type: "TOGGLE_PIN_EXTENSION",
          id: ext.id,
        });
        pendingPinIds.delete(ext.id);
        pinnedExtensionIds = Array.isArray(res.pinnedExtensionIds)
          ? res.pinnedExtensionIds
          : pinnedExtensionIds;
        await loadExtensionsState(true, ext.id);
      } catch (err) {
        pinnedExtensionIds = prevPinnedIds;
        ext.pinned = wasPinned;
        pendingPinIds.delete(ext.id);
        renderExtensions(ext.id);
        const msg = err instanceof Error ? err.message : "Could not update favorite pin";
        showToast(msg, undefined, 4000);
      }
    };

    const handleUndoProfile = async (undoId: string) => {
      if (undoInFlight) return;
      undoInFlight = true;
      try {
        const undoRes = await sendBg<UndoExtensionProfileResult>({
          type: "UNDO_EXTENSION_PROFILE",
          undoId,
        });
        await loadExtensionsState(true);
        if (undoRes.ok) {
          showToast(
            `Restored ${undoRes.restoredCount} ${undoRes.restoredCount === 1 ? "extension" : "extensions"}`,
            undefined,
            3000,
          );
        } else if (undoRes.expired) {
          showToast("Undo window expired", undefined, 3000);
        } else {
          hideToast();
        }
      } catch {
        showToast("Could not undo profile change", undefined, 3000);
      } finally {
        undoInFlight = false;
      }
    };

    const applyExtensionProfile = async (profile: ExtensionProfile) => {
      if (pendingProfileId !== null) return;
      pendingProfileId = profile.id;
      renderProfilesStrip();
      try {
        const res = await sendBg<ApplyExtensionProfileResult>({
          type: "APPLY_EXTENSION_PROFILE",
          profileId: profile.id,
        });
        pendingProfileId = null;
        await loadExtensionsState(true);
        if (res.changedCount > 0 && res.undoId) {
          const undoId = res.undoId;
          showToast(
            `Applied "${res.profileName}" (${res.changedCount} updated)`,
            {
              label: "Undo",
              onClick: () => void handleUndoProfile(undoId),
            },
            5000,
          );
        } else {
          showToast(`"${res.profileName}" is already active`, undefined, 3000);
        }
      } catch (err) {
        pendingProfileId = null;
        renderProfilesStrip();
        const msg = err instanceof Error ? err.message : "Could not apply profile";
        showToast(msg, undefined, 4000);
      }
    };

    const activateExtension = (ext: InstalledExtensionInfo) => {
      const action = currentSettings.extensionClickAction;
      if (action === "toggle") {
        void toggleExtension(ext);
        return;
      }
      if (action === "options") {
        const req: BgRequest = ext.hasOptions
          ? { type: "OPEN_EXTENSION_OPTIONS", id: ext.id }
          : { type: "OPEN_EXTENSION_DETAILS", id: ext.id };
        void sendBg(req)
          .then(() => window.close())
          .catch(() => {});
        return;
      }

      // Smart Launch mode
      if (ext.enabled && ext.shortcut) {
        if (currentSettings.nativeBridgeEnabled && extensionsNativeBridgePermissionGranted) {
          if (closingForShortcut) return;
          closingForShortcut = true;
          void sendBg<TriggerExtensionShortcutResult>({
            type: "TRIGGER_EXTENSION_SHORTCUT",
            id: ext.id,
            delayMs: 120,
          }).catch(() => {});
          window.setTimeout(() => window.close(), 25);
          return;
        }
        const badgeChord = formatShortcutChord(ext.shortcut, { style: "badge" });
        showToast(
          `Press ${badgeChord} — or enable Native Bridge`,
          {
            label: "Setup",
            onClick: async () => {
              try {
                await sendBg({ type: "OPEN_OPTIONS_SECTION", hash: "#extensions-bridge" });
                window.close();
              } catch {
                // Ignore transient RPC failure
              }
            },
          },
          5000,
        );
        return;
      }

      if (!ext.enabled && ext.shortcut) {
        showToast(
          `${ext.shortName || ext.name} is disabled`,
          ext.mayEnable
            ? {
                label: "Enable",
                onClick: () => {
                  hideToast();
                  const latest = extensionsItems.find((item) => item.id === ext.id) ?? ext;
                  if (!latest.enabled) {
                    void toggleExtension(latest);
                  }
                },
              }
            : undefined,
          5000,
        );
        return;
      }

      if (ext.enabled && ext.hasOptions) {
        void sendBg({ type: "OPEN_EXTENSION_OPTIONS", id: ext.id })
          .then(() => window.close())
          .catch(() => {});
        return;
      }

      const canToggle = !ext.isSelf && ext.mayDisable && (ext.enabled || ext.mayEnable);
      if (canToggle) {
        void toggleExtension(ext);
        return;
      }

      void sendBg({ type: "OPEN_EXTENSION_DETAILS", id: ext.id })
        .then(() => window.close())
        .catch(() => {});
    };

    const renderProfilesStrip = () => {
      const activeEl = document.activeElement;
      const focusedProfileId =
        activeEl instanceof HTMLButtonElement && activeEl.classList.contains("ext-profile-pill")
          ? activeEl.dataset.profileId
          : undefined;

      clearNode(profilesStripEl);
      const shouldShow =
        activeMode === "extensions" && extensionsPermissionGranted && extensionProfiles.length > 0;
      profilesStripEl.hidden = !shouldShow;
      if (!shouldShow) return;

      for (const profile of extensionProfiles) {
        const isActive = activeExtensionProfileId === profile.id;
        const isPending = pendingProfileId === profile.id;
        const attrs: Record<string, string> = {
          "aria-pressed": String(isActive),
        };
        if (isPending) {
          attrs["aria-disabled"] = "true";
        }
        const dataset: Record<string, string> = { profileId: profile.id };
        if (isPending) {
          dataset.pending = "true";
        }
        const pill = el(
          "button",
          {
            className: "ext-profile-pill",
            type: "button",
            title: `${profile.name} (${profile.mode === "exact" ? "Exact" : "Additive"} · ${profile.extensionIds.length})`,
            attrs,
            dataset,
            on: {
              click: () => {
                void applyExtensionProfile(profile);
              },
            },
          },
          profileIconSvg(profile.icon, 12),
          el("span", { className: "ext-profile-pill-label", text: profile.name }),
        );
        profilesStripEl.appendChild(pill);
      }

      const managePill = el(
        "button",
        {
          className: "ext-profile-manage-pill",
          type: "button",
          title: "Manage extension profiles in Settings",
          attrs: { "aria-label": "Manage extension profiles" },
          on: {
            click: async () => {
              try {
                await sendBg({ type: "OPEN_OPTIONS_SECTION", hash: "#extensions-profiles" });
                window.close();
              } catch {
                // Ignore transient RPC failure
              }
            },
          },
        },
        gearSvg(12),
        el("span", { text: "Manage" }),
      );
      profilesStripEl.appendChild(managePill);

      if (focusedProfileId) {
        const nextPill = profilesStripEl.querySelector<HTMLButtonElement>(
          `.ext-profile-pill[data-profile-id="${CSS.escape(focusedProfileId)}"]`,
        );
        nextPill?.focus();
      }
    };

    const renderExtensions = (preserveSelectedId?: string) => {
      const activeEl = document.activeElement;
      let focusedControl: { kind: "switch" | "pin" | "trigger" | "opt"; extId: string } | undefined;
      if (activeEl instanceof HTMLElement && listEl.contains(activeEl)) {
        const extId = activeEl.dataset.extId;
        if (extId) {
          if (activeEl instanceof HTMLInputElement && activeEl.classList.contains("ext-switch")) {
            focusedControl = { kind: "switch", extId };
          } else if (activeEl.classList.contains("ext-pin-btn")) {
            focusedControl = { kind: "pin", extId };
          } else if (activeEl.classList.contains("ext-row-trigger")) {
            focusedControl = { kind: "trigger", extId };
          } else if (activeEl.classList.contains("ext-opt-btn")) {
            focusedControl = { kind: "opt", extId };
          }
        }
      }

      visibleRows = [];
      selectedIdx = 0;
      crumbEl.classList.remove("bm-crumb");
      clearNode(crumbEl);
      clearNode(listEl);
      renderProfilesStrip();

      if (!extensionsLoaded) {
        crumbEl.classList.remove("ext-crumb");
        crumbEl.appendChild(el("span", { text: "Extensions" }));
        listEl.appendChild(el("div", { className: "empty", text: "Loading extensions…" }));
        syncActiveDescendant();
        return;
      }

      if (!extensionsPermissionGranted) {
        crumbEl.classList.remove("ext-crumb");
        crumbEl.appendChild(el("span", { text: "Extensions · Optional access required" }));

        const enableBtn = el("button", {
          className: "btn-primary ext-perm-primary",
          type: "button",
          text: "Enable Extensions Access",
        });
        enableBtn.addEventListener("click", () => {
          if (permRequestPending) return;
          permRequestPending = true;
          enableBtn.disabled = true;
          let requestPromise: Promise<boolean>;
          try {
            requestPromise = chrome.permissions
              .request({ permissions: ["management", "offscreen"] })
              .catch(() => chrome.permissions.request({ permissions: ["management"] }));
          } catch {
            permRequestPending = false;
            enableBtn.disabled = false;
            return;
          }
          void requestPromise
            .then(async (granted) => {
              if (granted) {
                extensionsPermissionGranted = true;
                await loadExtensionsState(true);
              } else {
                enableBtn.disabled = false;
              }
            })
            .catch(() => {
              enableBtn.disabled = false;
            })
            .finally(() => {
              permRequestPending = false;
            });
        });

        const settingsBtn = el("button", {
          className: "btn-small",
          type: "button",
          text: "Extensions Settings →",
          on: {
            click: async () => {
              try {
                await sendBg({ type: "OPEN_OPTIONS_SECTION", hash: "#extensions" });
                window.close();
              } catch {
                // Ignore transient RPC failure
              }
            },
          },
        });

        const permCard = el(
          "div",
          { className: "ext-perm-card" },
          el(
            "div",
            { className: "ext-perm-badge", attrs: { "aria-hidden": "true" } },
            puzzleSvg(20),
          ),
          el("h2", { className: "ext-perm-title", text: "Manage Extensions Anywhere" }),
          el("p", {
            className: "ext-perm-copy",
            text: "Grant optional access to toggle extensions and open their settings — works even on chrome:// and New Tab pages.",
          }),
          el("div", { className: "ext-perm-actions" }, enableBtn, settingsBtn),
        );

        listEl.appendChild(permCard);
        syncActiveDescendant();
        return;
      }

      crumbEl.classList.add("ext-crumb");
      const otherExtensions = extensionsItems.filter((ext) => !ext.isSelf);
      const enabledCount = otherExtensions.filter((ext) => ext.enabled).length;
      const disabledCount = otherExtensions.length - enabledCount;
      const query = searchInput.value.trim();
      const tokens = query ? query.toLowerCase().split(/\s+/).filter(Boolean) : [];
      const visibilityFiltered = currentSettings.extensionsShowDisabled
        ? otherExtensions
        : otherExtensions.filter((ext) => ext.enabled);
      const matched =
        tokens.length > 0
          ? visibilityFiltered.filter((ext) => matchesExtensionQuery(ext, tokens))
          : visibilityFiltered;

      const matchedById = new Map<string, InstalledExtensionInfo>();
      for (const ext of matched) {
        matchedById.set(ext.id, ext);
      }
      const pinnedMatched: InstalledExtensionInfo[] = [];
      const pinnedMatchedSet = new Set<string>();
      for (const pinId of pinnedExtensionIds) {
        const hit = matchedById.get(pinId);
        if (hit && !pinnedMatchedSet.has(pinId)) {
          pinnedMatchedSet.add(pinId);
          pinnedMatched.push(hit);
        }
      }
      const unpinnedMatched = sortExtensions(
        matched.filter((ext) => !pinnedMatchedSet.has(ext.id)),
        currentSettings.extensionsSortMode,
      );
      const ordered = [...pinnedMatched, ...unpinnedMatched];

      const summaryText = query
        ? `${ordered.length} matching ${ordered.length === 1 ? "extension" : "extensions"}`
        : `${enabledCount} enabled · ${disabledCount} disabled`;

      const showDisabledChip = el("button", {
        className: "ext-crumb-chip",
        type: "button",
        text: "Show disabled",
        attrs: { "aria-pressed": String(currentSettings.extensionsShowDisabled) },
        on: {
          click: () => {
            const next = !currentSettings.extensionsShowDisabled;
            currentSettings = { ...currentSettings, extensionsShowDisabled: next };
            renderExtensions();
            void applySettingPatch({ extensionsShowDisabled: next }).then(() => {
              if (activeMode === "extensions") renderExtensions();
            });
          },
        },
      });

      const manageAllBtn = el("button", {
        className: "btn-small ext-manage-btn",
        type: "button",
        text: "Manage All",
        title: "Open chrome://extensions",
        on: {
          click: async () => {
            try {
              await sendBg({ type: "OPEN_EXTENSIONS_PAGE", tab: "extensions" });
              window.close();
            } catch {
              // Ignore transient RPC failure
            }
          },
        },
      });

      crumbEl.appendChild(el("span", { className: "ext-crumb-summary", text: summaryText }));
      crumbEl.appendChild(
        el("div", { className: "ext-crumb-actions" }, showDisabledChip, manageAllBtn),
      );

      if (otherExtensions.length === 0) {
        listEl.appendChild(
          el(
            "div",
            { className: "ext-empty" },
            el("span", { text: "No other extensions installed." }),
            el("button", {
              className: "btn-small",
              type: "button",
              text: "Manage in Chrome",
              on: {
                click: async () => {
                  try {
                    await sendBg({ type: "OPEN_EXTENSIONS_PAGE", tab: "extensions" });
                    window.close();
                  } catch {
                    // Ignore transient RPC failure
                  }
                },
              },
            }),
          ),
        );
        syncActiveDescendant();
        return;
      }

      if (ordered.length === 0) {
        const emptyWrap = el(
          "div",
          { className: "ext-empty" },
          el("span", {
            text: query ? "No matching extensions." : "All other extensions are disabled.",
          }),
          !currentSettings.extensionsShowDisabled && disabledCount > 0
            ? el("button", {
                className: "btn-small",
                type: "button",
                text: "Show disabled",
                on: {
                  click: () => {
                    currentSettings = { ...currentSettings, extensionsShowDisabled: true };
                    renderExtensions();
                    void applySettingPatch({ extensionsShowDisabled: true });
                  },
                },
              })
            : null,
        );
        listEl.appendChild(emptyWrap);
        syncActiveDescendant();
        return;
      }

      if (preserveSelectedId) {
        const foundIdx = ordered.findIndex((ext) => ext.id === preserveSelectedId);
        selectedIdx = Math.max(foundIdx, 0);
      }

      const appendExtensionRow = (ext: InstalledExtensionInfo, targetList: HTMLElement) => {
        const rowIdx = visibleRows.length;
        const isSelected = rowIdx === selectedIdx;
        const canToggle = !ext.isSelf && ext.mayDisable && (ext.enabled || ext.mayEnable);
        const isPinned = pinnedExtensionIds.includes(ext.id);

        const titleSpan = el("span", { className: "row-title" });
        if (query) {
          appendQueryHighlightedText(titleSpan, ext.name, query, "hb-match");
        } else {
          titleSpan.textContent = ext.name;
        }

        const statusLabel = !ext.mayDisable
          ? "Managed by policy"
          : ext.enabled
            ? "Enabled"
            : "Disabled";
        const metaPrefix = ext.version ? `v${ext.version} · ${statusLabel}` : statusLabel;
        const subSpan = el("span", { className: "row-sub" });
        subSpan.appendChild(document.createTextNode(metaPrefix));
        if (
          query &&
          ext.description &&
          tokens.some((tok) => ext.description.toLowerCase().includes(tok))
        ) {
          subSpan.appendChild(document.createTextNode(" · "));
          appendQueryHighlightedText(subSpan, ext.description, query, "hb-match");
        }

        const kbdEl = ext.shortcut
          ? el("kbd", {
              className: "ext-row-kbd",
              text: formatShortcutChord(ext.shortcut, { style: "badge" }),
              title: `Shortcut: ${formatShortcutChord(ext.shortcut, { style: "full" })}`,
              attrs: {
                "aria-label": formatShortcutChord(ext.shortcut, { style: "aria" }),
              },
            })
          : null;

        const metaLine = el("span", { className: "row-meta-line" }, kbdEl, subSpan);

        const triggerTitle = ext.shortcut
          ? `${ext.name} (${formatShortcutChord(ext.shortcut, { style: "full" })})`
          : ext.description || ext.name;

        const triggerBtn = el(
          "button",
          {
            className: "ext-row-trigger",
            type: "button",
            title: triggerTitle,
            dataset: { extId: ext.id },
            on: {
              click: () => {
                updateSelection(rowIdx);
                activateExtension(ext);
              },
            },
          },
          extIconNode(ext.iconBase64, ext.monogram, ext.hue),
          el("span", { className: "row-text" }, titleSpan, metaLine),
        );

        const isPinPending = pendingPinIds.has(ext.id);
        const pinAttrs: Record<string, string> = {
          "aria-pressed": String(isPinned),
          "aria-label": isPinned
            ? `Unpin ${ext.name} from favorites`
            : `Pin ${ext.name} to favorites`,
        };
        if (isPinPending) {
          pinAttrs["aria-disabled"] = "true";
        }
        const pinDataset: Record<string, string> = { extId: ext.id };
        if (isPinPending) {
          pinDataset.pending = "true";
        }
        const pinBtn = !ext.isSelf
          ? el(
              "button",
              {
                className: "ext-pin-btn",
                type: "button",
                title: isPinned ? `Unpin ${ext.name}` : `Pin ${ext.name} to favorites`,
                attrs: pinAttrs,
                dataset: pinDataset,
                on: {
                  click: (e) => {
                    e.stopPropagation();
                    void togglePinExtension(ext);
                  },
                },
              },
              starSvg(isPinned, 14),
            )
          : null;

        const optBtn = ext.hasOptions
          ? el(
              "button",
              {
                className: "ext-opt-btn",
                type: "button",
                title: `Open options for ${ext.name}`,
                attrs: { "aria-label": `Open options for ${ext.name}` },
                dataset: { extId: ext.id },
                on: {
                  click: (e) => {
                    e.stopPropagation();
                    void sendBg({ type: "OPEN_EXTENSION_OPTIONS", id: ext.id })
                      .then(() => window.close())
                      .catch(() => {});
                  },
                },
              },
              gearSvg(14),
            )
          : null;

        const isPending = pendingToggleIds.has(ext.id);
        const switchAttrs: Record<string, string> = {
          role: "switch",
          "aria-label": `${ext.enabled ? "Disable" : "Enable"} ${ext.name}`,
        };
        if (isPending) {
          switchAttrs["aria-disabled"] = "true";
        }
        const switchDataset: Record<string, string> = { extId: ext.id };
        if (isPending) {
          switchDataset.pending = "true";
        }
        const switchInput = el("input", {
          className: "ext-switch",
          type: "checkbox",
          title: !ext.mayDisable
            ? "Managed by policy"
            : ext.enabled
              ? `Disable ${ext.name}`
              : `Enable ${ext.name}`,
          attrs: switchAttrs,
          dataset: switchDataset,
        });
        switchInput.checked = ext.enabled;
        switchInput.disabled = !canToggle;
        switchInput.addEventListener("click", (e) => {
          e.stopPropagation();
          if (pendingToggleIds.has(ext.id)) {
            e.preventDefault();
          }
        });
        switchInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (!pendingToggleIds.has(ext.id)) {
              void toggleExtension(ext);
            }
          }
        });
        switchInput.addEventListener("change", () => {
          if (pendingToggleIds.has(ext.id)) {
            switchInput.checked = ext.enabled;
            return;
          }
          void toggleExtension(ext);
        });

        const row = el(
          "div",
          {
            id: `hb-pop-opt-${rowIdx}`,
            className: "row ext-row",
            attrs: { role: "listitem" },
            dataset: { selected: String(isSelected), enabled: String(ext.enabled) },
          },
          triggerBtn,
          el("div", { className: "ext-row-actions" }, pinBtn, optBtn, switchInput),
        );

        const activate = () => {
          activateExtension(ext);
        };

        visibleRows.push({ el: row, activate });
        targetList.appendChild(row);
      };

      const appendSectionHead = (label: string, count: number) => {
        listEl.appendChild(
          el(
            "div",
            { className: "ext-section-head" },
            el("span", { text: label }),
            el("span", { className: "ext-section-count", text: String(count) }),
          ),
        );
      };

      const appendExtensionGroup = (label: string, items: readonly InstalledExtensionInfo[]) => {
        const groupEl = el("div", {
          className: "ext-list-group",
          attrs: { role: "list", "aria-label": label },
        });
        for (const ext of items) {
          appendExtensionRow(ext, groupEl);
        }
        listEl.appendChild(groupEl);
      };

      if (pinnedMatched.length > 0) {
        appendSectionHead("Pinned Favorites", pinnedMatched.length);
        appendExtensionGroup("Pinned Favorites", pinnedMatched);
        if (unpinnedMatched.length > 0) {
          appendSectionHead("Other Extensions", unpinnedMatched.length);
          appendExtensionGroup("Other Extensions", unpinnedMatched);
        }
      } else {
        appendExtensionGroup("Installed extensions", unpinnedMatched);
      }

      syncActiveDescendant();

      if (focusedControl) {
        const escapedId = CSS.escape(focusedControl.extId);
        const selectorMap = {
          switch: `.ext-switch[data-ext-id="${escapedId}"]`,
          pin: `.ext-pin-btn[data-ext-id="${escapedId}"]`,
          trigger: `.ext-row-trigger[data-ext-id="${escapedId}"]`,
          opt: `.ext-opt-btn[data-ext-id="${escapedId}"]`,
        } as const;
        const nextEl = listEl.querySelector<HTMLElement>(selectorMap[focusedControl.kind]);
        if (
          nextEl &&
          !(nextEl instanceof HTMLInputElement && nextEl.disabled) &&
          !(nextEl instanceof HTMLButtonElement && nextEl.disabled)
        ) {
          nextEl.focus();
        } else {
          const fallbackEl =
            listEl.querySelector<HTMLElement>(
              `.ext-switch[data-ext-id="${escapedId}"]:not(:disabled)`,
            ) ?? listEl.querySelector<HTMLElement>(".ext-switch:not(:disabled)");
          if (fallbackEl) {
            fallbackEl.focus();
          } else {
            searchInput.focus();
          }
        }
      }
    };

    const setActiveMode = (mode: PopupMode, focusSearch: boolean) => {
      if (activeMode === mode) {
        if (focusSearch) searchInput.focus();
        return;
      }
      activeMode = mode;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      searchSeq++;
      searchInput.value = "";

      const isBookmarks = mode === "bookmarks";
      tabBookmarksBtn.setAttribute("aria-selected", String(isBookmarks));
      tabBookmarksBtn.setAttribute("tabindex", isBookmarks ? "0" : "-1");
      tabExtensionsBtn.setAttribute("aria-selected", String(!isBookmarks));
      tabExtensionsBtn.setAttribute("tabindex", isBookmarks ? "-1" : "0");

      searchInput.placeholder = isBookmarks ? "Search all bookmarks…" : "Filter extensions…";
      searchInput.setAttribute(
        "aria-label",
        isBookmarks ? "Search all bookmarks" : "Filter extensions",
      );
      if (isBookmarks) {
        searchInput.setAttribute("role", "combobox");
        searchInput.setAttribute("aria-expanded", "true");
        searchInput.setAttribute("aria-autocomplete", "list");
      } else {
        searchInput.removeAttribute("role");
        searchInput.removeAttribute("aria-expanded");
        searchInput.removeAttribute("aria-autocomplete");
        searchInput.removeAttribute("aria-activedescendant");
      }
      tabPanelEl.setAttribute(
        "aria-labelledby",
        isBookmarks ? "hb-pop-tab-bookmarks" : "hb-pop-tab-extensions",
      );
      listEl.setAttribute("role", isBookmarks ? "listbox" : "region");
      listEl.setAttribute("aria-label", isBookmarks ? "Bookmarks" : "Installed extensions");

      if (isBookmarks) {
        profilesStripEl.hidden = true;
        renderFolder();
      } else {
        renderExtensions();
        if (!extensionsLoaded) {
          void loadExtensionsState(false);
        }
      }

      if (focusSearch) {
        searchInput.focus();
      }
    };

    tabBookmarksBtn.addEventListener("click", () => setActiveMode("bookmarks", true));
    tabExtensionsBtn.addEventListener("click", () => setActiveMode("extensions", true));
    modeBar.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") {
        e.preventDefault();
        const nextMode: PopupMode =
          e.key === "Home"
            ? "bookmarks"
            : e.key === "End"
              ? "extensions"
              : activeMode === "bookmarks"
                ? "extensions"
                : "bookmarks";
        setActiveMode(nextMode, false);
        (nextMode === "bookmarks" ? tabBookmarksBtn : tabExtensionsBtn).focus();
      }
    });

    const refreshBookmarksView = async (fromLivePush = false) => {
      if (bmRefreshTimer !== null) {
        window.clearTimeout(bmRefreshTimer);
        bmRefreshTimer = null;
      }
      const seq = ++bmRefreshSeq;
      try {
        const refreshed = await sendBg<InitStatePayload>({
          type: "GET_INIT_STATE",
          pageUrl: tabUrl,
        });
        if (seq !== bmRefreshSeq) return;

        if (refreshed.browserTheme !== undefined) {
          currentBrowserTheme = refreshed.browserTheme ?? null;
          if (currentSettings.studioTheme === "browser") {
            syncAppearance(currentSettings);
          }
        }
        lastBookmarkRevision = refreshed.revision;
        lastBookmarkEpoch = refreshed.swEpoch;
        activeFolderId = refreshed.activeFolderId;
        activeFolderTitle = refreshed.activeFolderTitle;
        currentBookmark = refreshed.currentPageBookmark;
        foldersCache = null;
        syncBookmarkUi?.();

        folderStack[0] = {
          id: refreshed.activeFolderId,
          title: refreshed.activeFolderTitle,
          items: refreshed.items,
        };
        let parentItems = refreshed.items;
        let validDepth = 1;
        for (let i = 1; i < folderStack.length; i++) {
          const entry = folderStack[i];
          if (!entry) break;
          const found = findFolderInTree(parentItems, entry.id);
          if (!found) break;
          entry.title = found.title;
          entry.items = found.children ?? [];
          parentItems = entry.items;
          validDepth = i + 1;
        }
        folderStack.length = validDepth;

        if (fromLivePush) {
          triggerBmSyncCue();
        }

        if (activeMode !== "bookmarks") return;
        const q = searchInput.value.trim();
        if (q) {
          if (timer !== null) {
            window.clearTimeout(timer);
            timer = null;
          }
          void renderSearch(q, true);
        } else {
          renderFolder(true);
        }
      } catch {
        // Ignore transient refresh failure
      }
    };

    const scheduleBookmarksRefresh = (fromLivePush = true) => {
      if (bmRefreshTimer !== null) {
        window.clearTimeout(bmRefreshTimer);
      }
      bmRefreshTimer = window.setTimeout(() => {
        bmRefreshTimer = null;
        void refreshBookmarksView(fromLivePush);
      }, 40);
    };

    let timer: number | null = null;
    searchInput.addEventListener("input", () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (activeMode === "extensions") {
        renderExtensions();
        return;
      }
      const q = searchInput.value.trim();
      if (!q) {
        searchSeq++;
        renderFolder();
        return;
      }
      timer = window.setTimeout(() => void renderSearch(q), 40);
    });

    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        updateSelection(selectedIdx + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        updateSelection(selectedIdx - 1);
      } else if (e.key === "Enter") {
        const active = visibleRows[selectedIdx];
        if (active) {
          e.preventDefault();
          active.activate(resolveClickDisposition(e, currentSettings.defaultClickAction));
        }
      } else if (e.key === "Escape" && searchInput.value) {
        e.preventDefault();
        searchInput.value = "";
        searchSeq++;
        if (activeMode === "bookmarks") {
          renderFolder();
        } else {
          renderExtensions();
        }
      } else if (
        activeMode === "bookmarks" &&
        e.key === "Backspace" &&
        !searchInput.value &&
        folderStack.length > 1
      ) {
        folderStack.pop();
        renderFolder();
      }
    });

    // Quick Appearance Drawer
    const styleDrawer = el("section", {
      id: "hb-pop-style-drawer",
      className: "card drawer",
      attrs: { "aria-label": "Quick appearance settings" },
    });
    const drawerCollapse = el(
      "div",
      {
        className: "collapse-shell",
        dataset: { open: "false" },
      },
      el("div", { className: "collapse-inner" }, styleDrawer),
    );
    drawerCollapse.inert = true;
    let styleDrawerOpen = false;

    const themeDot = el("span", {
      className: "drawer-theme-dot",
      attrs: { "aria-hidden": "true" },
    });
    const themeStripLabel = el("span", { className: "drawer-theme-label" });

    const editionRanks: readonly ThemeEditionRank[] = [1, 2, 3];
    const editionButtons = new Map<ThemeEditionRank, HTMLButtonElement>();
    const editionSwitcher = el("div", {
      id: "hb-pop-edition-switcher",
      className: "pop-edition-switcher",
      attrs: { role: "group", "aria-label": "Theme surface edition" },
    });
    editionSwitcher.hidden = true;

    for (const rank of editionRanks) {
      const btn = el("button", {
        className: "pop-edition-btn",
        type: "button",
        text: `#${rank}`,
        attrs: { "aria-pressed": "false" },
        dataset: { popEdition: String(rank) },
        on: {
          click: () => {
            if (
              currentSettings.themeSurfaceMode !== "preset" ||
              isLegacyThemePresetId(currentSettings.themePresetId)
            ) {
              return;
            }
            const familyId = getThemeFamilyId(currentSettings.themePresetId);
            const family = UPGRADED_THEME_FAMILIES.get(familyId as BaseNonMetalThemeId);
            const target = family?.[rank - 1];
            if (!target || currentSettings.themePresetId === target.id) return;
            void applySettingPatch({
              themeSurfaceMode: "preset",
              themePresetId: target.id,
              surfaceTexture: target.surfaceTexture,
            });
          },
        },
      });
      editionButtons.set(rank, btn);
      editionSwitcher.appendChild(btn);
    }

    editionSwitcher.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") {
        return;
      }
      const active = document.activeElement;
      if (!(active instanceof HTMLButtonElement)) return;
      const curRank = Number(active.dataset.popEdition);
      if (curRank !== 1 && curRank !== 2 && curRank !== 3) return;
      e.preventDefault();
      const nextRank: ThemeEditionRank =
        e.key === "Home"
          ? 1
          : e.key === "End"
            ? 3
            : e.key === "ArrowRight"
              ? curRank === 3
                ? 1
                : ((curRank + 1) as ThemeEditionRank)
              : curRank === 1
                ? 3
                : ((curRank - 1) as ThemeEditionRank);
      editionButtons.get(nextRank)?.focus();
    });

    const themeResetBtn = el("button", {
      className: "drawer-theme-reset",
      type: "button",
      text: "Auto",
      title: "Return bar surface to automatic Light / Dark theme",
      attrs: { "aria-label": "Reset theme match to Auto" },
    });
    const themeStripActions = el(
      "div",
      { className: "drawer-theme-actions" },
      editionSwitcher,
      themeResetBtn,
    );
    const themeStrip = el(
      "div",
      { className: "drawer-theme-strip" },
      el("div", { className: "drawer-theme-info" }, themeDot, themeStripLabel),
      themeStripActions,
    );

    const syncThemeStrip = (s: Settings) => {
      if (s.themeSurfaceMode === "auto") {
        themeStrip.hidden = true;
        editionSwitcher.hidden = true;
        return;
      }
      themeStrip.hidden = false;
      let hex: string;
      let labelText: string;
      let titleText: string;
      let showEditionSwitcher = false;

      if (s.themeSurfaceMode === "preset") {
        const preset = BROWSER_THEME_PRESET_MAP.get(s.themePresetId);
        hex = preset ? preset.barHex : sanitizeAccentHex(s.customBarHex, "#d2d6dc");
        const isLegacy = isLegacyThemePresetId(s.themePresetId) || Boolean(preset?.isLegacy);
        const familyId = getThemeFamilyId(s.themePresetId);
        const family = !isLegacy
          ? UPGRADED_THEME_FAMILIES.get(familyId as BaseNonMetalThemeId)
          : undefined;

        if (preset && family) {
          showEditionSwitcher = true;
          const baseName = family[0].name;
          const activeRank: ThemeEditionRank = preset.editionRank ?? 1;
          if (activeRank === 1) {
            labelText = `Theme: ${baseName} · #1`;
          } else {
            const shortEdition = shortEditionWord(preset.editionName);
            labelText = shortEdition
              ? `Theme: ${baseName} · #${activeRank} ${shortEdition}`
              : `Theme: ${baseName} · #${activeRank}`;
          }
          titleText = preset.editionName
            ? `Theme: ${baseName} · #${activeRank} ${preset.editionName}`
            : labelText;
          for (const rank of editionRanks) {
            const btn = editionButtons.get(rank);
            const edPreset = family[rank - 1];
            if (!btn || !edPreset) continue;
            const edName = edPreset.editionName ?? edPreset.name;
            btn.setAttribute("aria-pressed", String(rank === activeRank));
            btn.title = `#${rank} ${edName} — ${edPreset.tagline}`;
            btn.setAttribute("aria-label", `${baseName} Edition #${rank}: ${edName}`);
          }
        } else {
          labelText = preset ? `Theme: ${preset.name}` : "Theme: Preset";
          titleText = preset ? `Theme: ${preset.name} — ${preset.tagline}` : labelText;
        }

        if (
          preset &&
          (Boolean(preset.metalFinishId) || preset.surfaceTexture === "brushed-metal")
        ) {
          themeDot.dataset.metallic = preset.isDark ? "dark" : "light";
        } else {
          delete themeDot.dataset.metallic;
        }
      } else {
        hex = sanitizeAccentHex(s.customBarHex, "#d2d6dc");
        labelText = `Theme: Custom ${hex}`;
        titleText = labelText;
        delete themeDot.dataset.metallic;
      }

      if (!showEditionSwitcher) {
        const hadEditionFocus = editionSwitcher.contains(document.activeElement);
        editionSwitcher.hidden = true;
        for (const btn of editionButtons.values()) {
          btn.setAttribute("aria-pressed", "false");
        }
        if (hadEditionFocus) {
          themeResetBtn.focus();
        }
      } else {
        editionSwitcher.hidden = false;
      }

      themeDot.style.setProperty("--dot-bg", hex);
      themeStripLabel.textContent = labelText;
      themeStripLabel.title = titleText;
    };
    syncThemeStrip(currentSettings);
    drawerSyncFns.push(syncThemeStrip);

    const themeRow = buildSegmentedRow<ThemeMode>(
      "Theme",
      [
        { value: "auto", label: "Auto" },
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
      ],
      currentSettings.themeMode,
      (value) => void applySettingPatch({ themeSurfaceMode: "auto", themeMode: value }),
      () => currentSettings.themeSurfaceMode !== "auto",
    );
    const syncThemeRow = (s: Settings) => {
      themeRow.sync(s.themeMode);
      const isThemeMatched = s.themeSurfaceMode !== "auto";
      themeRow.row.dataset.dimmed = String(isThemeMatched);
      if (isThemeMatched) {
        themeRow.row.title = "Theme match is active — click any option to switch back";
      } else {
        themeRow.row.removeAttribute("title");
      }
    };
    syncThemeRow(currentSettings);
    drawerSyncFns.push(syncThemeRow);

    themeResetBtn.addEventListener("click", async () => {
      const hadFocus = document.activeElement === themeResetBtn;
      await applySettingPatch({ themeSurfaceMode: "auto" });
      if (hadFocus) {
        themeRow.row.querySelector<HTMLButtonElement>('.seg-btn[aria-pressed="true"]')?.focus();
      }
    });

    const quickThemeButtons = new Map<BrowserThemePresetId, HTMLButtonElement>();
    const quickThemesStrip = el("div", {
      id: "hb-pop-quick-themes",
      className: "pop-quick-themes",
      attrs: { role: "group", "aria-label": "Quick themes" },
    });

    for (const entry of POPUP_QUICK_THEMES) {
      const preset = BROWSER_THEME_PRESET_MAP.get(entry.id);
      if (!preset) continue;
      const isActive = isQuickThemeActive(currentSettings, entry.id);
      const isMetallic = Boolean(preset.metalFinishId);
      const metallicTone = preset.isDark ? "dark" : "light";
      const chipDot = el("span", {
        className: "pop-theme-chip-dot",
        attrs: { "aria-hidden": "true" },
        dataset: isMetallic ? { metallic: metallicTone } : undefined,
      });
      chipDot.style.setProperty("--chip-bg", preset.barHex);
      chipDot.style.setProperty(
        "--chip-border",
        preset.isDark ? "rgba(255, 255, 255, 0.36)" : "rgba(21, 24, 30, 0.3)",
      );
      const chipDataset: Record<string, string> = { popThemeId: preset.id };
      if (isMetallic) {
        chipDataset.metallic = metallicTone;
      }
      if (preset.juryRank !== undefined) {
        chipDataset.juryRank = String(preset.juryRank);
      }
      const chipTitle =
        preset.juryRank !== undefined
          ? `Top 5 Jury #${preset.juryRank} — ${preset.name}: ${preset.tagline}`
          : preset.nonMetalJuryRank !== undefined
            ? `Top 5 Studio #${preset.nonMetalJuryRank} — ${preset.name}: ${preset.tagline}`
            : `${preset.name} — ${preset.tagline}`;
      const chip = el(
        "button",
        {
          className: "pop-theme-chip",
          type: "button",
          title: chipTitle,
          attrs: { "aria-pressed": String(isActive) },
          dataset: chipDataset,
          on: {
            click: () => {
              void applySettingPatch({
                themeSurfaceMode: "preset",
                themePresetId: preset.id,
                surfaceTexture: preset.surfaceTexture,
                accentPreset: preset.suggestedAccent,
              });
            },
          },
        },
        chipDot,
        el("span", { className: "pop-theme-chip-label", text: entry.shortLabel }),
      );
      quickThemeButtons.set(preset.id, chip);
      quickThemesStrip.appendChild(chip);
    }

    type PopupEffectsMode = "animated" | "static" | "off";

    const resolvePopupEffectsMode = (s: Settings): PopupEffectsMode => {
      if (!s.themeEffectsEnabled) return "off";
      if (s.motionStyle === "off") return "static";
      return s.themeEffectsAnimated ? "animated" : "static";
    };

    const effectsCountBadge = el("span", {
      className: "pop-fx-count",
      attrs: { "aria-live": "polite" },
    });

    const effectsModeButtons = new Map<PopupEffectsMode, HTMLButtonElement>();
    const effectsModeSpecs: ReadonlyArray<{
      mode: PopupEffectsMode;
      label: string;
      patch: Partial<Settings>;
    }> = [
      {
        mode: "animated",
        label: "Animated",
        patch: { themeEffectsEnabled: true, themeEffectsAnimated: true },
      },
      {
        mode: "static",
        label: "Static",
        patch: { themeEffectsEnabled: true, themeEffectsAnimated: false },
      },
      {
        mode: "off",
        label: "Off",
        patch: { themeEffectsEnabled: false },
      },
    ];

    const effectsModeGroup = el("div", {
      id: "hb-pop-effects-mode",
      className: "seg-group pop-fx-group",
      attrs: { role: "group", "aria-label": "Theme effects mode" },
    });

    for (const spec of effectsModeSpecs) {
      const btn = el("button", {
        className: "seg-btn pop-fx-btn",
        type: "button",
        text: spec.label,
        attrs: { "aria-pressed": String(resolvePopupEffectsMode(currentSettings) === spec.mode) },
        dataset: { popFxMode: spec.mode },
        on: {
          click: () => {
            if (btn.disabled || btn.getAttribute("aria-pressed") === "true") return;
            void applySettingPatch(spec.patch);
          },
        },
      });
      effectsModeButtons.set(spec.mode, btn);
      effectsModeGroup.appendChild(btn);
    }

    const effectsRow = el(
      "div",
      { className: "drawer-row drawer-effects-row" },
      el(
        "div",
        { className: "drawer-effects-meta" },
        el("span", { className: "drawer-effects-label", text: "Theme Effects" }),
        effectsCountBadge,
      ),
      effectsModeGroup,
    );

    const syncEffectsRow = (s: Settings) => {
      const activeFxMode = resolvePopupEffectsMode(s);
      const isMotionOff = s.motionStyle === "off";
      for (const [mode, btn] of effectsModeButtons.entries()) {
        btn.setAttribute("aria-pressed", String(mode === activeFxMode));
        if (mode === "animated") {
          btn.disabled = isMotionOff;
          if (isMotionOff) {
            btn.title = "Global Motion Style is Off — effects render in Static mode";
          } else {
            btn.removeAttribute("title");
          }
        }
      }
      const isPreset = s.themeSurfaceMode === "preset";
      const isHighContrast = s.visualStyle === "high-contrast";
      const activeCount = resolveActiveThemeEffectIds(s).length;

      effectsCountBadge.hidden = !isPreset;
      if (isPreset) {
        effectsCountBadge.textContent = `${activeCount}/${MAX_EFFECTS_PER_THEME}`;
        effectsCountBadge.dataset.active = String(activeCount > 0);
        effectsCountBadge.title = `${activeCount} of ${MAX_EFFECTS_PER_THEME} theme effects active`;
      } else {
        effectsCountBadge.textContent = "";
        effectsCountBadge.dataset.active = "false";
        effectsCountBadge.removeAttribute("title");
      }

      const isDimmed = !isPreset || isHighContrast;
      effectsRow.dataset.dimmed = String(isDimmed);
      if (!isPreset) {
        effectsRow.title = "Select a preset theme above to activate Theme Effects";
      } else if (isHighContrast) {
        effectsRow.title = "Theme effects are paused in Contrast style";
      } else {
        effectsRow.removeAttribute("title");
      }
    };
    syncEffectsRow(currentSettings);
    drawerSyncFns.push(syncEffectsRow);

    const quickThemesSection = el(
      "div",
      { className: "drawer-themes" },
      el(
        "div",
        { className: "drawer-themes-head" },
        el("span", { className: "drawer-themes-label", text: "Quick Themes" }),
        el("span", { className: "drawer-themes-meta", text: "Top 5 Metals · 16" }),
      ),
      quickThemesStrip,
      effectsRow,
    );

    const syncQuickThemes = (s: Settings) => {
      for (const [presetId, btn] of quickThemeButtons.entries()) {
        btn.setAttribute("aria-pressed", String(isQuickThemeActive(s, presetId)));
      }
    };
    syncQuickThemes(currentSettings);
    drawerSyncFns.push(syncQuickThemes);

    const layoutRow = buildSegmentedRow<BarLayout>(
      "Layout",
      [
        { value: "edge", label: "Edge" },
        { value: "floating", label: "Floating Pill" },
      ],
      currentSettings.barLayout,
      (value) => void applySettingPatch({ barLayout: value }),
    );
    drawerSyncFns.push((s) => layoutRow.sync(s.barLayout));

    const styleRow = buildSegmentedRow<VisualStyle>(
      "Style",
      [
        { value: "native", label: "Native" },
        { value: "glass", label: "Glass" },
        { value: "high-contrast", label: "Contrast" },
      ],
      currentSettings.visualStyle,
      (value) => void applySettingPatch({ visualStyle: value }),
    );
    drawerSyncFns.push((s) => styleRow.sync(s.visualStyle));

    const materialRow = buildSegmentedRow<SurfaceTexture>(
      "Material",
      [
        { value: "smooth", label: "Smooth" },
        { value: "brushed-metal", label: "Brushed" },
        { value: "anodized", label: "Anodized" },
        { value: "carbon", label: "Carbon" },
      ],
      currentSettings.surfaceTexture,
      (value) => void applySettingPatch({ surfaceTexture: value }),
    );
    const syncMaterialRow = (s: Settings) => {
      materialRow.sync(s.surfaceTexture);
      const isHighContrast = s.visualStyle === "high-contrast";
      materialRow.row.dataset.dimmed = String(isHighContrast);
      if (isHighContrast) {
        materialRow.row.title = "Surface material is paused in Contrast style";
      } else {
        materialRow.row.removeAttribute("title");
      }
    };
    syncMaterialRow(currentSettings);
    drawerSyncFns.push(syncMaterialRow);

    const shadowRow = buildSegmentedRow<ShadowPreset>(
      "Shadow",
      [
        { value: "none", label: "None" },
        { value: "subtle", label: "Subtle" },
        { value: "elevated", label: "Elevated" },
        { value: "floating", label: "Floating" },
      ],
      currentSettings.shadowPreset,
      (value) => void applySettingPatch({ shadowPreset: value }),
    );
    drawerSyncFns.push((s) => shadowRow.sync(s.shadowPreset));

    const depthRow = buildSegmentedRow<Depth3DMode>(
      "Depth",
      [
        { value: "flat", label: "Flat" },
        { value: "subtle", label: "Subtle" },
        { value: "sculpted", label: "Sculpted" },
      ],
      currentSettings.depth3d,
      (value) => void applySettingPatch({ depth3d: value }),
    );
    drawerSyncFns.push((s) => depthRow.sync(s.depth3d));

    const folderStyleRow = buildSegmentedRow<FolderIconStyle>(
      "Folders",
      [
        { value: "chrome", label: "Chrome", dataset: { popFolderStyle: "chrome" } },
        { value: "filled", label: "Filled", dataset: { popFolderStyle: "filled" } },
        { value: "minimal", label: "Minimal", dataset: { popFolderStyle: "minimal" } },
      ],
      currentSettings.folderIconStyle,
      (value) => void applySettingPatch({ folderIconStyle: value }),
      undefined,
      "Folder Style",
    );
    drawerSyncFns.push((s) => folderStyleRow.sync(s.folderIconStyle));

    const openOptions = async () => {
      try {
        await chrome.runtime.openOptionsPage();
        window.close();
      } catch {
        // Ignore transient runtime failure
      }
    };

    const openOptionsSection = async (hash: string) => {
      try {
        await sendBg({ type: "OPEN_OPTIONS_SECTION", hash });
        window.close();
      } catch {
        // Ignore transient RPC failure
      }
    };

    const savedLooksSection = el("div", {
      id: "hb-pop-saved-looks",
      className: "drawer-looks",
      attrs: { "aria-label": "Saved looks" },
    });

    const renderSavedLooks = () => {
      const activeEl = document.activeElement;
      const focusedLookId =
        activeEl instanceof HTMLButtonElement && activeEl.classList.contains("pop-look-chip")
          ? activeEl.dataset.popLookId
          : undefined;

      clearNode(savedLooksSection);

      const head = el(
        "div",
        { className: "drawer-looks-head" },
        el("span", { className: "drawer-looks-label", text: "Saved Looks" }),
        customPresets.length > 0
          ? el("button", {
              className: "drawer-looks-manage",
              type: "button",
              text: "Settings →",
              title: "Manage saved looks in Settings",
              on: { click: () => void openOptionsSection("#appearance") },
            })
          : null,
      );
      savedLooksSection.appendChild(head);

      if (customPresets.length === 0) {
        savedLooksSection.appendChild(
          el(
            "div",
            { className: "pop-looks-empty" },
            el("span", { className: "pop-looks-hint", text: "No saved looks yet." }),
            el("button", {
              className: "pop-looks-studio-btn",
              type: "button",
              text: "Create in Settings →",
              on: { click: () => void openOptionsSection("#appearance") },
            }),
          ),
        );
        return;
      }

      const grid = el("div", {
        className: "pop-looks-grid",
        attrs: { role: "group", "aria-label": "Saved looks" },
      });

      for (const preset of customPresets) {
        const isActive = matchesCustomPreset(currentSettings, preset);
        const swatchHex = resolveLookSwatchHex(preset);
        let swatchDot: HTMLElement | null = null;
        if (swatchHex) {
          swatchDot = el("span", {
            className: "pop-look-chip-dot",
            attrs: { "aria-hidden": "true" },
          });
          swatchDot.style.setProperty("--look-dot", swatchHex);
        }
        const chip = el(
          "button",
          {
            className: "pop-look-chip",
            type: "button",
            title: `Apply saved look "${preset.name}"`,
            attrs: { "aria-pressed": String(isActive) },
            dataset: { popLookId: preset.id },
            on: {
              click: () => {
                void applySettingPatch(preset.patch);
              },
            },
          },
          swatchDot,
          el("span", { className: "pop-look-chip-label", text: preset.name }),
        );
        grid.appendChild(chip);
      }

      savedLooksSection.appendChild(grid);

      if (focusedLookId) {
        const nextChip = savedLooksSection.querySelector<HTMLButtonElement>(
          `.pop-look-chip[data-pop-look-id="${CSS.escape(focusedLookId)}"]`,
        );
        nextChip?.focus();
      }
    };

    renderSavedLooks();
    drawerSyncFns.push(() => renderSavedLooks());

    styleDrawer.appendChild(themeStrip);
    styleDrawer.appendChild(themeRow.row);
    styleDrawer.appendChild(quickThemesSection);
    styleDrawer.appendChild(layoutRow.row);
    styleDrawer.appendChild(styleRow.row);
    styleDrawer.appendChild(materialRow.row);
    styleDrawer.appendChild(shadowRow.row);
    styleDrawer.appendChild(depthRow.row);
    styleDrawer.appendChild(folderStyleRow.row);
    styleDrawer.appendChild(savedLooksSection);
    styleDrawer.appendChild(
      el("button", {
        className: "drawer-footer-btn",
        type: "button",
        text: "Theme matcher, sizing & live preview →",
        on: { click: () => void openOptionsSection("#appearance") },
      }),
    );

    const styleToggleBtn = el(
      "button",
      {
        className: "btn-small",
        type: "button",
        title: "Quick appearance presets",
        attrs: {
          "aria-expanded": "false",
          "aria-controls": "hb-pop-style-drawer",
        },
        on: {
          click: () => {
            setStyleDrawerOpen(!styleDrawerOpen);
          },
        },
      },
      slidersSvg(),
      el("span", { text: "Style" }),
    );

    const setStyleDrawerOpen = (open: boolean) => {
      styleDrawerOpen = open;
      drawerCollapse.inert = !open;
      drawerCollapse.dataset.open = String(open);
      styleToggleBtn.setAttribute("aria-expanded", String(open));
    };

    styleDrawer.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setStyleDrawerOpen(false);
        styleToggleBtn.focus();
      }
    });

    const header = el(
      "header",
      { className: "header" },
      el(
        "div",
        { className: "brand" },
        brandSvg(),
        el("span", { text: "Hover Bar" }),
        el("span", {
          className: "badge",
          text: init.wasmActive ? "Rust WASM" : "TS Engine",
        }),
      ),
      el(
        "div",
        { className: "header-actions" },
        styleToggleBtn,
        el("button", {
          className: "btn-small",
          type: "button",
          text: "Try",
          title: "Open interactive Welcome playground",
          on: {
            click: async () => {
              try {
                await sendBg({ type: "OPEN_WELCOME" });
                window.close();
              } catch {
                // Ignore transient RPC failure
              }
            },
          },
        }),
        el("button", {
          className: "btn-small",
          type: "button",
          text: "Settings",
          on: { click: () => void openOptions() },
        }),
      ),
    );

    // Quick Page Actions Card or Restricted Page Banner
    let pageSection: HTMLElement;
    if (isWebPage && hostname) {
      const pageCard = el("section", {
        className: "card page-card",
        attrs: { "aria-label": "Active page actions" },
      });

      // 1. Pin / Unpin Active Tab Button
      const resolved = resolveSiteRuleDetailed(hostname, currentSettings.siteRules);
      let currentSiteMode: SiteRuleMode = resolved.mode;
      let currentInheritedFrom = resolved.inheritedFrom;
      let isPinned = initialPinState.pinned;
      let pinSupported = initialPinState.supported;
      let pinBusy = false;
      let pinRefreshSeq = 0;

      const pinLabelEl = el("span", { text: isPinned ? "Pinned" : "Pin Bar" });
      const pinBtn = el(
        "button",
        {
          className: "action-btn",
          type: "button",
          attrs: { "aria-pressed": String(isPinned) },
        },
        pinSvg(),
        pinLabelEl,
      );

      const syncPinUi = () => {
        const isSiteDisabled = currentSiteMode === "disabled";
        const canPin = !isSiteDisabled && pinSupported && typeof tabId === "number";
        const effectivePinned = canPin && isPinned;
        pinBtn.setAttribute("aria-pressed", String(effectivePinned));
        pinLabelEl.textContent = effectivePinned ? "Pinned" : "Pin Bar";
        pinBtn.disabled = !canPin || pinBusy;
        pinBtn.title = isSiteDisabled
          ? "Hover Bar is disabled on this site"
          : pinSupported
            ? effectivePinned
              ? "Unpin Hover Bar on this tab"
              : "Pin Hover Bar open on this tab"
            : "Reload this tab to pin Hover Bar";
      };

      const refreshPinState = async () => {
        const seq = ++pinRefreshSeq;
        if (!isWebPage || typeof tabId !== "number") {
          isPinned = false;
          pinSupported = false;
          syncPinUi();
          return;
        }
        try {
          const next = await sendBg<{ pinned: boolean; supported: boolean }>({
            type: "GET_TAB_PIN_STATE",
            tabId,
          });
          if (seq !== pinRefreshSeq) return;
          isPinned = next.pinned;
          pinSupported = next.supported;
        } catch {
          if (seq !== pinRefreshSeq) return;
          isPinned = false;
          pinSupported = false;
        }
        syncPinUi();
      };

      syncPinUi();

      pinBtn.addEventListener("click", async () => {
        if (
          pinBusy ||
          currentSiteMode === "disabled" ||
          !pinSupported ||
          typeof tabId !== "number"
        ) {
          return;
        }
        pinBusy = true;
        syncPinUi();
        try {
          const next = await sendBg<{ pinned: boolean; supported: boolean }>({
            type: "TOGGLE_TAB_PIN",
            tabId,
          });
          isPinned = next.pinned;
          pinSupported = next.supported;
        } catch {
          // Ignore transient failure
        } finally {
          pinBusy = false;
          syncPinUi();
        }
      });

      // 2. Bookmark / Edit Current Page Button + Inline Quick Bookmark Editor
      let bookmarkBusy = false;

      const bmEditor = el("form", {
        id: "hb-pop-bm-editor",
        className: "bm-editor",
        attrs: { "aria-label": "Edit bookmark" },
      });
      const bmEditorCollapse = el(
        "div",
        {
          className: "collapse-shell",
          dataset: { open: "false" },
        },
        el("div", { className: "collapse-inner" }, bmEditor),
      );
      bmEditorCollapse.inert = true;
      let bmEditorOpen = false;

      const setBmEditorOpen = (open: boolean) => {
        if (!open && bmEditor.contains(document.activeElement)) {
          bookmarkBtn.focus();
        }
        bmEditorOpen = open;
        bmEditorCollapse.inert = !open;
        bmEditorCollapse.dataset.open = String(open);
      };

      const bmTitleInput = el("input", {
        id: "hb-pop-bm-title",
        className: "bm-input",
        type: "text",
        attrs: { autocomplete: "off", placeholder: "Bookmark title" },
      });

      const bmFolderSelect = el("select", {
        id: "hb-pop-bm-folder",
        className: "bm-select",
      });

      const bmRemoveBtn = el("button", {
        className: "btn-danger",
        type: "button",
        text: "Remove",
      });
      const bmSaveBtn = el("button", {
        className: "btn-primary",
        type: "submit",
        text: "Save",
      });

      bmEditor.appendChild(
        el(
          "label",
          { className: "bm-field", attrs: { for: "hb-pop-bm-title" } },
          el("span", { className: "bm-field-label", text: "Title" }),
          bmTitleInput,
        ),
      );
      bmEditor.appendChild(
        el(
          "label",
          { className: "bm-field", attrs: { for: "hb-pop-bm-folder" } },
          el("span", { className: "bm-field-label", text: "Folder" }),
          bmFolderSelect,
        ),
      );
      bmEditor.appendChild(el("div", { className: "bm-editor-actions" }, bmRemoveBtn, bmSaveBtn));

      const bookmarkBtn = el("button", {
        className: "action-btn",
        type: "button",
      });

      const syncBookmarkUiLocal = () => {
        const isBookmarked = currentBookmark !== null;
        bookmarkBtn.textContent = isBookmarked ? "★ Edit Bookmark" : "☆ Bookmark Page";
        bookmarkBtn.classList.toggle("is-active", isBookmarked);
        bookmarkBtn.disabled = bookmarkBusy;
        if (isBookmarked) {
          bookmarkBtn.setAttribute("aria-controls", "hb-pop-bm-editor");
          bookmarkBtn.setAttribute("aria-expanded", String(bmEditorOpen));
          bookmarkBtn.title = "Edit or remove this page's bookmark";
        } else {
          setBmEditorOpen(false);
          bookmarkBtn.removeAttribute("aria-controls");
          bookmarkBtn.removeAttribute("aria-expanded");
          bookmarkBtn.title = `Save this page to ${activeFolderTitle}`;
        }
        bmSaveBtn.disabled = bookmarkBusy;
        bmRemoveBtn.disabled = bookmarkBusy;
      };
      syncBookmarkUi = syncBookmarkUiLocal;

      const populateFoldersSelect = async (selectedParentId: string) => {
        if (!foldersCache) {
          clearNode(bmFolderSelect);
          const loadingOpt = el("option", { text: "Loading folders…", attrs: { value: "" } });
          loadingOpt.disabled = true;
          bmFolderSelect.appendChild(loadingOpt);
          try {
            foldersCache = await sendBg<FolderSummary[]>({ type: "GET_ALL_FOLDERS" });
          } catch {
            foldersCache = [];
          }
        }
        clearNode(bmFolderSelect);
        let hasSelected = false;
        for (const folder of foldersCache) {
          const opt = el("option", {
            text: folder.path || folder.title,
            attrs: { value: folder.id },
          });
          if (folder.id === selectedParentId) hasSelected = true;
          bmFolderSelect.appendChild(opt);
        }
        if (!hasSelected && selectedParentId) {
          bmFolderSelect.appendChild(
            el("option", {
              text: activeFolderTitle || "Current Folder",
              attrs: { value: selectedParentId },
            }),
          );
        }
        bmFolderSelect.value = selectedParentId;
      };

      syncBookmarkUiLocal();

      bookmarkBtn.addEventListener("click", async () => {
        if (bookmarkBusy) return;
        if (!currentBookmark) {
          bookmarkBusy = true;
          syncBookmarkUiLocal();
          try {
            const created = await sendBg<BookmarkNode>({
              type: "CREATE_BOOKMARK",
              title: tabTitle || hostname || tabUrl,
              url: tabUrl,
              parentId: activeFolderId,
            });
            currentBookmark = {
              id: created.id,
              title: created.title,
              url: created.url ?? tabUrl,
              parentId: created.parentId || activeFolderId,
            };
            void refreshBookmarksView();
          } catch {
            // Ignore transient failure
          } finally {
            bookmarkBusy = false;
            syncBookmarkUiLocal();
          }
          return;
        }

        const opening = !bmEditorOpen;
        setBmEditorOpen(opening);
        syncBookmarkUiLocal();
        if (opening) {
          bmTitleInput.value = currentBookmark.title;
          await populateFoldersSelect(currentBookmark.parentId);
          if (bmEditorOpen) {
            bmTitleInput.focus();
            bmTitleInput.select();
          }
        }
      });

      bmEditor.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setBmEditorOpen(false);
          syncBookmarkUiLocal();
          bookmarkBtn.focus();
        }
      });

      bmEditor.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (bookmarkBusy || !currentBookmark) return;
        const targetBookmark = currentBookmark;
        const nextTitle = bmTitleInput.value.trim();
        const nextParentId = bmFolderSelect.value || targetBookmark.parentId;
        bookmarkBusy = true;
        syncBookmarkUiLocal();
        try {
          if (nextTitle !== targetBookmark.title) {
            await sendBg<BookmarkNode>({
              type: "UPDATE_BOOKMARK",
              id: targetBookmark.id,
              title: nextTitle,
            });
          }
          if (nextParentId && nextParentId !== targetBookmark.parentId) {
            await sendBg<BookmarkNode>({
              type: "MOVE_BOOKMARK",
              id: targetBookmark.id,
              parentId: nextParentId,
            });
          }
          currentBookmark = {
            ...targetBookmark,
            title: nextTitle,
            parentId: nextParentId,
          };
          setBmEditorOpen(false);
          void refreshBookmarksView();
        } catch {
          // Ignore transient failure
        } finally {
          bookmarkBusy = false;
          syncBookmarkUiLocal();
          bookmarkBtn.focus();
        }
      });

      bmRemoveBtn.addEventListener("click", async () => {
        if (bookmarkBusy || !currentBookmark) return;
        const targetId = currentBookmark.id;
        bookmarkBusy = true;
        syncBookmarkUiLocal();
        try {
          await sendBg<{ ok: boolean }>({ type: "DELETE_BOOKMARK", id: targetId });
          currentBookmark = null;
          setBmEditorOpen(false);
          void refreshBookmarksView();
        } catch {
          // Ignore transient failure
        } finally {
          bookmarkBusy = false;
          syncBookmarkUiLocal();
          bookmarkBtn.focus();
        }
      });

      // 3. Per-Site Rule Row (preserves exact parent-domain inheritance semantics)
      const siteSelect = el(
        "select",
        { className: "site-select", attrs: { "aria-label": `Rule for ${hostname}` } },
        el("option", { text: "Default", attrs: { value: "default" } }),
        el("option", { text: "Pinned Open", attrs: { value: "pinned" } }),
        el("option", { text: "Modifier + Hover", attrs: { value: "modifier-only" } }),
        el("option", { text: "Disabled", attrs: { value: "disabled" } }),
      );
      siteSelect.value = resolved.mode;

      const inheritedLabel = el("span", {
        className: "site-inherited",
        text: currentInheritedFrom ? `Inherited from ${currentInheritedFrom}` : "",
      });

      siteSelect.addEventListener("change", async () => {
        const nextMode = siteSelect.value as SiteRuleMode;
        const targetHost =
          nextMode === "default" && currentInheritedFrom ? currentInheritedFrom : hostname;
        try {
          const updated = await sendBg<Settings>({
            type: "SET_SITE_RULE",
            hostname: targetHost,
            mode: nextMode,
          });
          currentSettings = updated;
          const nextResolved = resolveSiteRuleDetailed(hostname, updated.siteRules);
          currentSiteMode = nextResolved.mode;
          currentInheritedFrom = nextResolved.inheritedFrom;
          siteSelect.value = nextResolved.mode;
          inheritedLabel.textContent = currentInheritedFrom
            ? `Inherited from ${currentInheritedFrom}`
            : "";
          syncPinUi();
          await new Promise<void>((resolve) => window.setTimeout(resolve, 60));
          await refreshPinState();
        } catch {
          // Ignore transient failure
        }
      });

      const siteRow = el(
        "div",
        { className: "site-row" },
        el(
          "div",
          { className: "site-meta" },
          el("span", { className: "site-host", text: hostname }),
          inheritedLabel,
        ),
        siteSelect,
      );

      const actionsStack = el(
        "div",
        { className: "actions-stack" },
        el("div", { className: "page-actions" }, pinBtn, bookmarkBtn),
        bmEditorCollapse,
      );
      pageCard.appendChild(actionsStack);
      pageCard.appendChild(siteRow);
      pageSection = pageCard;
    } else {
      pageSection = el(
        "div",
        { className: "card info-banner", attrs: { role: "status" } },
        infoSvg(),
        el(
          "span",
          undefined,
          "Restricted browser page — press ",
          el("kbd", { className: "kbd", text: shortcutLabel }),
          " anytime to open this popup.",
        ),
      );
    }

    const browserCard = el(
      "main",
      { className: "card browser-card" },
      el("div", { className: "search-box" }, searchSvg(), searchInput),
      modeBar,
      tabPanelEl,
    );

    const headerStack = el("div", { className: "header-stack" }, header, drawerCollapse);
    container.appendChild(headerStack);
    container.appendChild(pageSection);
    container.appendChild(browserCard);
    container.appendChild(toastEl);

    const handlePermissionsAdded = (perms: chrome.permissions.Permissions) => {
      if (
        perms.permissions?.includes("management") ||
        perms.permissions?.includes("nativeMessaging")
      ) {
        if (perms.permissions?.includes("management")) {
          extensionsPermissionGranted = true;
        }
        if (perms.permissions?.includes("nativeMessaging")) {
          extensionsNativeBridgePermissionGranted = true;
        }
        void loadExtensionsState(true);
      }
    };
    const handlePermissionsRemoved = (perms: chrome.permissions.Permissions) => {
      if (perms.permissions?.includes("management")) {
        extensionsPermissionGranted = false;
        extensionsItems = [];
        pinnedExtensionIds = [];
        extensionProfiles = [];
        activeExtensionProfileId = null;
        syncExtCountBadge();
        if (activeMode === "extensions") {
          renderExtensions();
        }
      } else if (perms.permissions?.includes("nativeMessaging")) {
        extensionsNativeBridgePermissionGranted = false;
        void loadExtensionsState(true);
      }
    };
    chrome.permissions?.onAdded?.addListener(handlePermissionsAdded);
    chrome.permissions?.onRemoved?.addListener(handlePermissionsRemoved);

    const handleRuntimeMessage = (message: unknown, sender: chrome.runtime.MessageSender) => {
      if (sender.id !== chrome.runtime.id || !message || typeof message !== "object") return;
      const ev = message as BgPushEvent;
      if (ev.type === "BOOKMARKS_UPDATED") {
        if (
          !isBookmarkUpdateNewer(ev.revision, ev.swEpoch, lastBookmarkRevision, lastBookmarkEpoch)
        ) {
          return;
        }
        scheduleBookmarksRefresh(true);
      } else if (ev.type === "EXTENSIONS_UPDATED") {
        extensionsPermissionGranted = Boolean(ev.permissionGranted);
        if (!extensionsPermissionGranted) {
          extensionsItems = [];
          pinnedExtensionIds = [];
          extensionProfiles = [];
          activeExtensionProfileId = null;
          syncExtCountBadge();
          if (activeMode === "extensions") {
            renderExtensions();
          }
        } else {
          void loadExtensionsState(true);
        }
      } else if (ev.type === "SETTINGS_UPDATED" && ev.settings) {
        const prevRootFolderId = currentSettings.rootFolderId;
        const prevShowFolderBadges = currentSettings.showFolderBadges;
        const prevFolderIconStyle = currentSettings.folderIconStyle;
        currentSettings = sanitizeSettings(ev.settings);
        syncAppearance(currentSettings);
        for (const fn of drawerSyncFns) fn(currentSettings);
        if (activeMode === "extensions") {
          renderExtensions();
        } else if (prevRootFolderId !== currentSettings.rootFolderId) {
          void refreshBookmarksView();
        } else if (
          (prevShowFolderBadges !== currentSettings.showFolderBadges ||
            prevFolderIconStyle !== currentSettings.folderIconStyle) &&
          !searchInput.value.trim()
        ) {
          renderFolder(true);
        }
      } else if (ev.type === "CUSTOM_PRESETS_UPDATED" && Array.isArray(ev.presets)) {
        customPresets = ev.presets;
        renderSavedLooks();
      } else if (ev.type === "BROWSER_THEME_UPDATED") {
        currentBrowserTheme = ev.theme ?? null;
        syncAppearance(currentSettings);
      }
    };
    chrome.runtime.onMessage.addListener(handleRuntimeMessage);

    window.addEventListener(
      "pagehide",
      () => {
        clearToastTimer();
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
        if (bmRefreshTimer !== null) {
          window.clearTimeout(bmRefreshTimer);
          bmRefreshTimer = null;
        }
        if (bmSyncPulseTimer !== null) {
          window.clearTimeout(bmSyncPulseTimer);
          bmSyncPulseTimer = null;
        }
        darkMql.removeEventListener("change", handleColorSchemeChange);
        chrome.permissions?.onAdded?.removeListener(handlePermissionsAdded);
        chrome.permissions?.onRemoved?.removeListener(handlePermissionsRemoved);
        chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      },
      { once: true },
    );

    renderFolder();
    void loadExtensionsState(false);
    searchInput.focus();
  } catch (err) {
    clearNode(container);
    container.appendChild(
      el("div", {
        className: "card empty",
        text:
          err instanceof Error
            ? `Error loading Hover Bar: ${err.message}`
            : "Failed to load bookmarks.",
      }),
    );
  }
}

void initPopup();
