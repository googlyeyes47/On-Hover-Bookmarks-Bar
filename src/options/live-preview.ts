import { HOVER_BAR_CSS } from "../content/shadow-styles";
import {
  BROWSER_THEME_PRESET_MAP,
  type BrowserThemePreset,
  DEFAULT_SETTINGS,
  formatTooltipUrl,
  MIN_PINNED_BAR_COUNT,
  sanitizeAccentHex,
  sanitizeOptionalHex,
} from "../shared/defaults";
import {
  applyAccentTokensToElement,
  applyMenuAccentTokensToElement,
  applySurfaceTokensToElement,
  clearNode,
  clearSurfaceTokensFromElement,
  createMonogramIcon,
  deriveAccentTokens,
  deriveSurfaceThemeTokens,
  el,
  resolveEffectiveSurfaceTokens,
  svgIcon,
} from "../shared/dom";
import {
  makeBookmarkSvg,
  makeFolderSvg,
  makePinFilledSvg,
  makePinOutlineSvg,
  makePlusSvg,
  makeProfileIconSvg,
  makePuzzleSvg,
  makeSearchSvg,
  makeSettingsSvg,
  makeStarSvg,
} from "../shared/icons";
import { isMetalFinishId } from "../shared/metal-renderer";
import {
  detectShortcutPlatform,
  formatShortcutChord,
  parseShortcutChord,
} from "../shared/shortcuts";
import {
  clearSurfaceCanvas,
  getSurfaceFinishForSettings,
  renderSurfaceBarToCanvas,
} from "../shared/surface-renderer";
import { syncThemeEffectsStage } from "../shared/theme-effects";
import type {
  BarBorderStyle,
  BgRequest,
  BookmarkNode,
  BrowserThemeColors,
  ExtensionsStatePayload,
  FolderIconStyle,
  FontWeightMode,
  InstalledExtensionInfo,
  Settings,
} from "../shared/types";
import PREVIEW_LAYOUT_CSS from "./preview.shadow.css";

export const SYNC_STORAGE_BUDGET_BYTES = 8_192;

export type TabId =
  "appearance" | "behavior" | "bookmarks" | "extensions" | "workspaces" | "sites" | "backup";

export type ExtSubTabId = "general" | "pinned" | "profiles" | "bridge";
export type PreviewBackdrop = "light" | "dark" | "mesh" | "paper";

export const FONT_WEIGHT_CSS_VALUES: Record<FontWeightMode, string> = {
  normal: "400",
  medium: "500",
  semibold: "600",
};

export const SHADOW_LABELS: Record<Settings["shadowPreset"], string> = {
  none: "No Shadow",
  subtle: "Subtle Shadow",
  elevated: "Elevated Shadow",
  floating: "Floating Shadow",
  glow: "Accent Glow",
};

export const LAYOUT_LABELS: Record<Settings["barLayout"], string> = {
  edge: "Edge",
  floating: "Floating",
};

export const STYLE_LABELS: Record<Settings["visualStyle"], string> = {
  native: "Native",
  glass: "Glass",
  "high-contrast": "High-Contrast",
};

export const DEPTH_STAGE_LABELS: Record<Settings["depth3d"], string> = {
  flat: "Flat",
  subtle: "Subtle 3D",
  sculpted: "Sculpted 3D",
};

export const MOTION_STAGE_LABELS: Record<Settings["motionStyle"], string> = {
  spring: "Spring",
  smooth: "Smooth",
  crisp: "Crisp",
  off: "Motion Off",
};

export const TEXTURE_STAGE_LABELS: Record<Settings["surfaceTexture"], string> = {
  smooth: "Smooth",
  "brushed-metal": "Brushed",
  anodized: "Anodized",
  carbon: "Carbon",
  linen: "Linen",
  lacquer: "Lacquer",
  "seasonal-spring": "Blossom",
  "seasonal-summer": "Solstice",
  "seasonal-fall": "Harvest",
  "seasonal-winter": "Glacier",
  "rain-glass": "Rain Glass",
  sunlit: "Sunlit",
};

export interface SearchableRow {
  panelId: TabId;
  cardEl: HTMLElement;
  rowEl: HTMLElement;
  labelEl: HTMLElement;
  originalLabel: string;
  descEl: HTMLElement | null;
  originalDesc: string;
  keywords: string;
  extSubPanel?: ExtSubTabId;
}

export interface SearchableCardMeta {
  panelId: TabId;
  cardEl: HTMLElement;
  staticKeywords: string;
}

export type FlashFn = (
  msg: string,
  opts?: { durationMs?: number; actionLabel?: string; onAction?: () => void },
) => void;

export type PatchFn = (
  partial: Partial<Settings>,
  toastMsg?: string,
  toastOpts?: { durationMs?: number; actionLabel?: string; onAction?: () => void },
) => Promise<void>;

export interface OptionsControlBuilders {
  nextControlId: (prefix: string) => string;
  registerCard: (panelId: TabId, cardEl: HTMLElement, staticKeywords?: string) => void;
  makeStudioPageHeader: (tabId: TabId, title: string, subtitle: string) => HTMLElement;
  makeSelectRow: <K extends keyof Settings>(
    panelId: TabId,
    cardEl: HTMLElement,
    label: string,
    desc: string,
    key: K,
    options: ReadonlyArray<readonly [string, string]>,
    opts?: {
      keywords?: string;
      isDimmed?: (s: Settings) => boolean;
      onChange?: (value: string) => void;
    },
  ) => HTMLElement;
  makeSegmentedRow: <K extends keyof Settings>(
    panelId: TabId,
    cardEl: HTMLElement,
    label: string,
    desc: string,
    key: K,
    options: ReadonlyArray<readonly [Settings[K] & string, string]>,
    opts?: {
      keywords?: string;
      isDimmed?: (s: Settings) => boolean;
      dynamicDesc?: (s: Settings) => string;
      onSelect?: (value: Settings[K] & string) => void;
      extSubPanel?: ExtSubTabId;
    },
  ) => HTMLElement;
  makeToggleRow: (
    panelId: TabId,
    cardEl: HTMLElement,
    label: string,
    desc: string,
    key: keyof Settings,
    opts?: {
      inputId?: string;
      keywords?: string;
      isDimmed?: (s: Settings) => boolean;
      dynamicDesc?: (s: Settings) => string;
      icon?: SVGSVGElement;
      extSubPanel?: ExtSubTabId;
      onBeforeChange?: (nextChecked: boolean, checkbox: HTMLInputElement) => boolean;
    },
  ) => HTMLElement;
  makeRangeRow: (
    panelId: TabId,
    cardEl: HTMLElement,
    label: string,
    desc: string,
    key: keyof Settings,
    min: number,
    max: number,
    step: number,
    unit: string,
    opts?: {
      keywords?: string;
      isDimmed?: (s: Settings) => boolean;
      dynamicDesc?: (s: Settings) => string;
      toSlider?: (settingVal: number) => number;
      fromSlider?: (sliderVal: number) => number;
      formatValue?: (settingVal: number) => string;
      extSubPanel?: ExtSubTabId;
    },
  ) => HTMLElement;
}

export function formatThemePresetDisplayName(preset: BrowserThemePreset): string {
  if (preset.editionName && !preset.name.includes(preset.editionName)) {
    return `${preset.name} · ${preset.editionName}`;
  }
  return preset.name;
}

export function uiLabel(text = "", extraClass = ""): HTMLSpanElement {
  return el("span", {
    className: extraClass ? `ui-label ${extraClass}` : "ui-label",
    text,
  });
}

export function setUiLabelText(container: HTMLElement, text: string): void {
  const existing = container.querySelector<HTMLElement>(".ui-label");
  if (existing) {
    existing.textContent = text;
    return;
  }
  clearNode(container);
  container.appendChild(uiLabel(text));
}

export async function sendBg<T>(req: BgRequest): Promise<T> {
  const res = (await chrome.runtime.sendMessage(req)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!res?.ok) throw new Error(res && "error" in res ? res.error : "RPC error");
  return res.data;
}

export function createExtensionIconNode(
  ext: Pick<InstalledExtensionInfo, "name" | "monogram" | "hue" | "iconBase64">,
  size = 20,
  className = "ext-icon-box",
): HTMLElement {
  const wrap = el("span", { className, attrs: { "aria-hidden": "true" } });
  wrap.appendChild(createMonogramIcon(ext.monogram || ext.name || "•", ext.hue ?? 215, size));
  const b64 = ext.iconBase64;
  if (b64 && typeof createImageBitmap === "function") {
    void (async () => {
      try {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        if (!wrap.isConnected || bmp.width === 0) {
          bmp.close();
          return;
        }
        const px = Math.max(32, size * 2);
        const canvas = document.createElement("canvas");
        canvas.width = px;
        canvas.height = px;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(bmp, 0, 0, px, px);
          clearNode(wrap);
          wrap.appendChild(canvas);
        }
        bmp.close();
      } catch {
        // Keep monogram fallback cleanly
      }
    })();
  }
  return wrap;
}

const FALLBACK_PREVIEW_ITEMS: readonly BookmarkNode[] = [
  {
    id: "preview-gh",
    parentId: "preview",
    index: 0,
    title: "GitHub",
    url: "https://github.com/",
    type: "bookmark",
    hue: 222,
    monogram: "G",
  },
  {
    id: "preview-docs",
    parentId: "preview",
    index: 1,
    title: "Docs",
    url: "https://docs.google.com/",
    type: "bookmark",
    hue: 206,
    monogram: "D",
  },
  {
    id: "preview-work",
    parentId: "preview",
    index: 2,
    title: "Work",
    type: "folder",
    children: [
      {
        id: "preview-work-1",
        parentId: "preview-work",
        index: 0,
        title: "Design System",
        url: "https://figma.com/",
        type: "bookmark",
        hue: 278,
        monogram: "F",
      },
      {
        id: "preview-work-2",
        parentId: "preview-work",
        index: 1,
        title: "Linear Sprint Board",
        url: "https://linear.app/",
        type: "bookmark",
        hue: 238,
        monogram: "L",
      },
      {
        id: "preview-work-3",
        parentId: "preview-work",
        index: 2,
        title: "API Reference",
        url: "https://developer.mozilla.org/",
        type: "bookmark",
        hue: 162,
        monogram: "M",
      },
      {
        id: "preview-work-4",
        parentId: "preview-work",
        index: 3,
        title: "Release Notes",
        url: "https://github.com/releases",
        type: "bookmark",
        hue: 32,
        monogram: "R",
      },
    ],
  },
  {
    id: "preview-mail",
    parentId: "preview",
    index: 3,
    title: "Mail",
    url: "https://mail.google.com/",
    type: "bookmark",
    hue: 8,
    monogram: "M",
  },
  {
    id: "preview-cal",
    parentId: "preview",
    index: 4,
    title: "Calendar",
    url: "https://calendar.google.com/",
    type: "bookmark",
    hue: 145,
    monogram: "C",
  },
];

interface PreviewSampleExtension {
  id: string;
  name: string;
  shortName: string;
  monogram: string;
  hue: number;
  enabled: boolean;
  pinned: boolean;
  shortcut?: string;
}

const SAMPLE_PREVIEW_EXTENSIONS: readonly PreviewSampleExtension[] = [
  {
    id: "preview-ext-ublock",
    name: "uBlock Origin",
    shortName: "uBlock",
    monogram: "U",
    hue: 356,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+U",
  },
  {
    id: "preview-ext-bitwarden",
    name: "Bitwarden",
    shortName: "Bitwarden",
    monogram: "B",
    hue: 214,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+L",
  },
  {
    id: "preview-ext-react",
    name: "React DevTools",
    shortName: "React Dev",
    monogram: "R",
    hue: 192,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+R",
  },
  {
    id: "preview-ext-darkreader",
    name: "Dark Reader",
    shortName: "Dark Reader",
    monogram: "D",
    hue: 248,
    enabled: false,
    pinned: true,
    shortcut: "Alt+Shift+D",
  },
  {
    id: "preview-ext-json",
    name: "JSON Viewer",
    shortName: "JSON Viewer",
    monogram: "J",
    hue: 152,
    enabled: true,
    pinned: true,
  },
  {
    id: "preview-ext-colorzilla",
    name: "Color Picker",
    shortName: "Color",
    monogram: "C",
    hue: 32,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+C",
  },
  {
    id: "preview-ext-vimium",
    name: "Vimium",
    shortName: "Vimium",
    monogram: "V",
    hue: 128,
    enabled: true,
    pinned: true,
  },
  {
    id: "preview-ext-refined",
    name: "Refined GitHub",
    shortName: "GitHub+",
    monogram: "G",
    hue: 222,
    enabled: true,
    pinned: true,
  },
  {
    id: "preview-ext-obsidian",
    name: "Web Clipper",
    shortName: "Clipper",
    monogram: "W",
    hue: 274,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+W",
  },
  {
    id: "preview-ext-grammar",
    name: "LanguageTool",
    shortName: "Grammar",
    monogram: "L",
    hue: 200,
    enabled: false,
    pinned: true,
  },
  {
    id: "preview-ext-sponsor",
    name: "SponsorBlock",
    shortName: "Sponsor",
    monogram: "S",
    hue: 6,
    enabled: true,
    pinned: true,
  },
  {
    id: "preview-ext-translate",
    name: "Quick Translate",
    shortName: "Translate",
    monogram: "T",
    hue: 174,
    enabled: true,
    pinned: true,
  },
];

interface PreviewSampleProfile {
  id: string;
  name: string;
  enabledIds: readonly string[] | "all";
}

const SAMPLE_PREVIEW_PROFILES: readonly PreviewSampleProfile[] = [
  { id: "sample-all", name: "All On", enabledIds: "all" },
  {
    id: "sample-focus",
    name: "Focus",
    enabledIds: ["preview-ext-ublock", "preview-ext-bitwarden", "preview-ext-darkreader"],
  },
  {
    id: "sample-dev",
    name: "Dev",
    enabledIds: [
      "preview-ext-ublock",
      "preview-ext-bitwarden",
      "preview-ext-react",
      "preview-ext-json",
      "preview-ext-colorzilla",
      "preview-ext-refined",
    ],
  },
];

export function selectPreviewItems(rawItems: BookmarkNode[]): BookmarkNode[] {
  const clean = rawItems.filter((item) => item.type !== "separator");
  if (clean.length === 0) return Array.from(FALLBACK_PREVIEW_ITEMS);

  const picked = clean.slice(0, 5);
  const hasFolder = picked.some((item) => item.type === "folder");
  if (!hasFolder) {
    const anyFolder = clean.find((item) => item.type === "folder");
    const fallbackFolder = FALLBACK_PREVIEW_ITEMS[2];
    const folderToInclude = anyFolder ?? fallbackFolder;
    if (folderToInclude) {
      if (picked.length >= 5) {
        picked[2] = folderToInclude;
      } else {
        picked.splice(Math.min(2, picked.length), 0, folderToInclude);
      }
    }
  }
  return picked;
}

export function createPreviewFavicon(node: BookmarkNode): HTMLElement {
  const wrap = el("span", { className: "hb-item-icon" });
  wrap.appendChild(createMonogramIcon(node.monogram || node.title || "•", node.hue ?? 215, 16));

  if (node.faviconData && typeof createImageBitmap === "function") {
    void (async () => {
      try {
        const bin = atob(node.faviconData ?? "");
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        if (!wrap.isConnected || bmp.width === 0) {
          bmp.close();
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 48;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(bmp, 0, 0, 48, 48);
          clearNode(wrap);
          wrap.appendChild(canvas);
        }
        bmp.close();
      } catch {
        // Keep monogram fallback cleanly
      }
    })();
  }
  return wrap;
}

export interface LivePreviewController {
  cardEl: HTMLElement;
  update: (s: Settings) => void;
  replayReveal: (s: Settings) => void;
  setExtensionsState: (state: ExtensionsStatePayload | null) => void;
  setItems: (items: BookmarkNode[]) => void;
  setActiveTab: (tabId: TabId) => void;
  flashTooltip: (s: Settings) => void;
  toggleFolderMenu: () => void;
}

export function createLivePreview(
  initialItems: BookmarkNode[],
  getPrefersDark: () => boolean,
  getReducedMotion: () => boolean,
  getCurrentSettings: () => Settings,
  getBrowserTheme: () => BrowserThemeColors | null,
  isRecordingShortcut: () => boolean,
): LivePreviewController {
  let backdrop: PreviewBackdrop = getPrefersDark() ? "dark" : "light";
  let currentTab: TabId = "appearance";
  let collapsed = false;
  let previewPinned = false;
  let menuPinned = false;
  let ctxPinned = false;
  let extPinned = false;
  let extHoverCloseTimer: number | null = null;
  let openMenuKind: "none" | "folder" | "context" | "extensions" = "none";
  const previewExtensions: PreviewSampleExtension[] = SAMPLE_PREVIEW_EXTENSIONS.map((ext) => ({
    ...ext,
  }));
  let liveExtState: ExtensionsStatePayload | null = null;
  let activeSampleProfileId: string | null = "sample-dev";
  let lastPinnedClusterKey = "";
  const previewPlatform = detectShortcutPlatform();
  let openFolderId: string | null = null;
  let openFolderAnchor: HTMLButtonElement | null = null;
  let contextMenuX: number | null = null;
  let contextMenuAnchorRight = false;
  let revealRaf1: number | null = null;
  let revealRaf2: number | null = null;
  let activePillItem: HTMLElement | null = null;
  let pillSnapRaf: number | null = null;
  let sheenRaf: number | null = null;
  let lastSheenX = 0;
  let lastSheenY = 0;

  const summaryEl = el("span", {
    className: "preview-summary",
    text: "Live Preview · Native",
  });

  const stageTagEl = el("span", { className: "preview-stage-tag" }, uiLabel("Subtle 3D · Spring"));

  const browserBar = el(
    "div",
    { className: "preview-browser-bar", attrs: { "aria-hidden": "true" } },
    el(
      "div",
      { className: "preview-win-dots" },
      el("span", { className: "preview-win-dot" }),
      el("span", { className: "preview-win-dot" }),
      el("span", { className: "preview-win-dot" }),
    ),
    el("div", { className: "preview-omnibox" }, uiLabel("hoverbar.app", "ui-label-ellipsis")),
    stageTagEl,
  );

  const stageWrap = el("div", {
    className: "preview-stage-wrap",
    id: "hb-preview-stage",
    dataset: { backdrop },
  });

  // Rich faux webpage header + cards underneath the live Shadow DOM bar
  const fauxBackdrop = el(
    "div",
    { className: "preview-backdrop", attrs: { "aria-hidden": "true" } },
    el(
      "div",
      { className: "faux-nav" },
      el("span", { className: "faux-logo" }),
      el(
        "div",
        { className: "faux-nav-links" },
        el("span", { className: "faux-pill" }),
        el("span", { className: "faux-pill" }),
        el("span", { className: "faux-pill" }),
      ),
    ),
    el(
      "div",
      { className: "faux-cards" },
      el(
        "div",
        { className: "faux-card" },
        el("span", { className: "faux-line" }),
        el("span", { className: "faux-line-short" }),
      ),
      el(
        "div",
        { className: "faux-card" },
        el("span", { className: "faux-line" }),
        el("span", { className: "faux-line-short" }),
      ),
      el(
        "div",
        { className: "faux-card" },
        el("span", { className: "faux-line" }),
        el("span", { className: "faux-line-short" }),
      ),
    ),
  );

  const shadowHost = el("div", { className: "preview-shadow-host" });
  const previewViewport = el("div", { className: "preview-viewport" }, fauxBackdrop, shadowHost);
  stageWrap.appendChild(browserBar);
  stageWrap.appendChild(previewViewport);

  const shadow = shadowHost.attachShadow({ mode: "open" });
  const baseSheet = new CSSStyleSheet();
  baseSheet.replaceSync(HOVER_BAR_CSS);
  const previewSheet = new CSSStyleSheet();
  previewSheet.replaceSync(PREVIEW_LAYOUT_CSS);
  shadow.adoptedStyleSheets = [baseSheet, previewSheet];

  const previewRoot = el("div", {
    className: "hb-root",
    dataset: {
      preview: "true",
      theme: "light",
      layout: "edge",
      style: "native",
      shadow: "elevated",
      depth: "subtle",
      motionStyle: "spring",
      motion: "on",
      barBorder: "subtle",
      cornerResize: "true",
      multiline: "false",
    },
  });

  const microHandle = el("button", {
    className: "hb-micro-handle",
    type: "button",
    title: "Micro-Grip Handle preview",
    attrs: { "aria-label": "Preview micro-grip handle" },
  });

  const workspaceBtn = el(
    "button",
    {
      className: "hb-workspace-btn",
      type: "button",
      attrs: { "aria-label": "Preview workspace switcher" },
    },
    el("span", { text: "Bar" }),
    svgIcon([{ tag: "polyline", attrs: { points: "6 9 12 15 18 9" } }], 11),
  );

  const hoverPill = el("span", {
    className: "hb-hover-pill",
    dataset: { visible: "false" },
    attrs: { "aria-hidden": "true" },
  });

  const itemsTrack = el(
    "div",
    { className: "hb-items", dataset: { pillReady: "true" } },
    hoverPill,
  );

  const extensionsBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Extensions",
      attrs: {
        "aria-label": "Preview extensions button",
        "aria-haspopup": "menu",
        "aria-expanded": "false",
      },
    },
    makePuzzleSvg(14),
  );

  const searchBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Search bookmarks (/)",
      attrs: { "aria-label": "Preview inline search" },
    },
    makeSearchSvg(14),
  );

  const quickBookmarkBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Quick bookmark (+)",
      attrs: { "aria-label": "Preview quick bookmark" },
    },
    makePlusSvg(14),
  );

  const pinOutlineSvg = makePinOutlineSvg(14);
  const pinFilledSvg = makePinFilledSvg(14);

  const pinBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Click to preview Pinned state",
      attrs: { "aria-label": "Toggle preview pin state", "aria-pressed": "false" },
    },
    pinOutlineSvg,
  );

  const settingsBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Hover Bar Settings",
      attrs: { "aria-label": "Preview settings button" },
    },
    makeSettingsSvg(14),
  );

  const pinnedExtCluster = el("div", {
    className: "hb-pinned-ext-cluster",
    attrs: { role: "group", "aria-label": "Preview pinned extensions" },
  });

  const actionsCluster = el(
    "div",
    { className: "hb-actions" },
    extensionsBtn,
    searchBtn,
    quickBookmarkBtn,
    pinBtn,
    settingsBtn,
  );
  const previewMetalCanvas = el("canvas", {
    className: "hb-metal-canvas",
    attrs: { "aria-hidden": "true", hidden: "" },
  });
  const previewFxStage = el("div", {
    className: "hb-fx-stage",
    attrs: { "aria-hidden": "true" },
  });
  const barSheen = el("span", {
    className: "hb-bar-sheen",
    attrs: { "aria-hidden": "true" },
  });
  const gripStrip = el("div", { className: "hb-grip-strip", attrs: { "aria-hidden": "true" } });
  const previewResizeSw = el("span", {
    className: "hb-resize-handle",
    dataset: { corner: "sw", previewHandle: "true" },
    attrs: { "aria-hidden": "true" },
  });
  const previewResizeSe = el("span", {
    className: "hb-resize-handle",
    dataset: { corner: "se", previewHandle: "true" },
    attrs: { "aria-hidden": "true" },
  });

  const barEl = el(
    "div",
    {
      className: "hb-bar",
      dataset: { open: "true", pinned: "false" },
      attrs: { role: "toolbar", "aria-label": "Live Hover Bar preview" },
    },
    previewMetalCanvas,
    previewFxStage,
    barSheen,
    workspaceBtn,
    itemsTrack,
    pinnedExtCluster,
    actionsCluster,
    gripStrip,
    previewResizeSw,
    previewResizeSe,
  );

  const dropdownMenu = el("div", {
    className: "hb-menu",
    attrs: { role: "menu", "aria-label": "Preview folder menu", hidden: "" },
  });

  const tooltipTitleEl = el("span", { className: "hb-tooltip-title" });
  const tooltipKbdLabelEl = el("span");
  const tooltipKbdEl = el(
    "kbd",
    {
      className: "hb-kbd hb-kbd-sm",
      attrs: { hidden: "" },
    },
    tooltipKbdLabelEl,
  );
  const tooltipSubEl = el("span", {
    className: "hb-tooltip-sub",
    attrs: { hidden: "" },
  });
  const previewTooltipEl = el(
    "div",
    {
      id: "hb-preview-tooltip",
      className: "hb-tooltip",
      dataset: { kind: "bookmark", placement: "bottom" },
      attrs: { role: "tooltip", hidden: "" },
    },
    el("div", { className: "hb-tooltip-head" }, tooltipTitleEl, tooltipKbdEl),
    tooltipSubEl,
  );

  const clipWrap = el(
    "div",
    { className: "hb-preview-clip" },
    microHandle,
    barEl,
    dropdownMenu,
    previewTooltipEl,
  );
  previewRoot.appendChild(clipWrap);
  shadow.appendChild(previewRoot);

  // Interactive Chrome-native Shadow DOM tooltip inside Sticky Live Preview
  const TOOLTIP_COLD_DELAY_MS = 400;
  const TOOLTIP_WARM_DELAY_MS = 50;
  const TOOLTIP_WARM_WINDOW_MS = 300;
  const TOOLTIP_FLASH_MS = 2800;

  interface PreviewTooltipTarget {
    anchor: HTMLElement;
    kind: "bookmark" | "folder" | "extension";
    title: string;
    url?: string;
    subtitle?: string;
    shortcutBadge?: string;
    placement?: "bottom" | "side";
  }

  let tooltipShowTimer: number | null = null;
  let tooltipFlashTimer: number | null = null;
  let lastTooltipHideAt = 0;
  let activeTooltipTarget: PreviewTooltipTarget | null = null;
  let tooltipDescribedEl: HTMLElement | null = null;
  let tooltipIsFlashing = false;
  let firstBookmarkTooltipTarget: PreviewTooltipTarget | null = null;
  let firstItemTooltipTarget: PreviewTooltipTarget | null = null;

  const clearTooltipTimers = () => {
    if (tooltipShowTimer !== null) {
      window.clearTimeout(tooltipShowTimer);
      tooltipShowTimer = null;
    }
    if (tooltipFlashTimer !== null) {
      window.clearTimeout(tooltipFlashTimer);
      tooltipFlashTimer = null;
    }
  };

  const clearTooltipDescribedBy = () => {
    if (tooltipDescribedEl) {
      if (tooltipDescribedEl.getAttribute("aria-describedby") === "hb-preview-tooltip") {
        tooltipDescribedEl.removeAttribute("aria-describedby");
      }
      tooltipDescribedEl = null;
    }
  };

  const hidePreviewTooltip = (recordWarm = true) => {
    clearTooltipTimers();
    if (!previewTooltipEl.hidden && recordWarm) {
      lastTooltipHideAt = performance.now();
    }
    previewTooltipEl.hidden = true;
    activeTooltipTarget = null;
    tooltipIsFlashing = false;
    clearTooltipDescribedBy();
  };

  const renderPreviewTooltip = (target: PreviewTooltipTarget, s: Settings) => {
    if (s.tooltipMode === "off" || collapsed || !target.anchor.isConnected) {
      hidePreviewTooltip(false);
      return;
    }
    previewTooltipEl.dataset.kind = target.kind;
    tooltipTitleEl.textContent = target.title;

    if (target.shortcutBadge) {
      tooltipKbdLabelEl.textContent = target.shortcutBadge;
      tooltipKbdEl.hidden = false;
    } else {
      tooltipKbdLabelEl.textContent = "";
      tooltipKbdEl.hidden = true;
    }

    let subText = "";
    if (s.tooltipMode === "title-and-url") {
      if (target.url) {
        subText = formatTooltipUrl(target.url);
      } else if (target.subtitle) {
        subText = target.subtitle;
      }
    }
    if (subText) {
      tooltipSubEl.textContent = subText;
      tooltipSubEl.hidden = false;
    } else {
      tooltipSubEl.textContent = "";
      tooltipSubEl.hidden = true;
    }

    clearTooltipDescribedBy();
    target.anchor.setAttribute("aria-describedby", "hb-preview-tooltip");
    tooltipDescribedEl = target.anchor;

    previewTooltipEl.hidden = false;

    const clipRect = clipWrap.getBoundingClientRect();
    const anchorRect = target.anchor.getBoundingClientRect();
    const tipW = previewTooltipEl.offsetWidth || 180;
    const tipH = previewTooltipEl.offsetHeight || 36;
    const maxLeft = Math.max(8, clipRect.width - tipW - 8);

    if (target.placement === "side") {
      const rightX = anchorRect.right - clipRect.left + 8;
      let left: number;
      let placement: "right" | "left" = "right";
      if (rightX + tipW <= clipRect.width - 8) {
        left = Math.round(rightX);
      } else {
        const leftX = anchorRect.left - clipRect.left - tipW - 8;
        left = Math.max(8, Math.min(Math.round(leftX), maxLeft));
        placement = "left";
      }
      const top = Math.max(
        4,
        Math.round(anchorRect.top - clipRect.top + (anchorRect.height - tipH) / 2),
      );
      previewTooltipEl.dataset.placement = placement;
      previewTooltipEl.style.setProperty("--hb-tip-x", `${left}px`);
      previewTooltipEl.style.setProperty("--hb-tip-y", `${top}px`);
    } else {
      const desiredLeft = anchorRect.left - clipRect.left + (anchorRect.width - tipW) / 2;
      const left = Math.max(8, Math.min(Math.round(desiredLeft), maxLeft));
      const top = Math.round(anchorRect.bottom - clipRect.top + 6);
      previewTooltipEl.dataset.placement = "bottom";
      previewTooltipEl.style.setProperty("--hb-tip-x", `${left}px`);
      previewTooltipEl.style.setProperty("--hb-tip-y", `${top}px`);
    }
  };

  const schedulePreviewTooltip = (target: PreviewTooltipTarget, immediate = false) => {
    clearTooltipTimers();
    tooltipIsFlashing = false;
    const cur = getCurrentSettings();
    if (cur.tooltipMode === "off" || collapsed) {
      hidePreviewTooltip(false);
      return;
    }
    if (immediate) {
      activeTooltipTarget = target;
      renderPreviewTooltip(target, cur);
      return;
    }
    const isWarm =
      !previewTooltipEl.hidden || performance.now() - lastTooltipHideAt <= TOOLTIP_WARM_WINDOW_MS;
    const coldDelay = Number.isFinite(cur.tooltipDelayMs)
      ? cur.tooltipDelayMs
      : TOOLTIP_COLD_DELAY_MS;
    const delay = isWarm ? TOOLTIP_WARM_DELAY_MS : coldDelay;
    tooltipShowTimer = window.setTimeout(() => {
      tooltipShowTimer = null;
      activeTooltipTarget = target;
      renderPreviewTooltip(target, getCurrentSettings());
    }, delay);
  };

  const bindPreviewTooltip = (elBtn: HTMLElement, target: PreviewTooltipTarget) => {
    elBtn.addEventListener("pointerenter", (ev) => {
      if (ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
      schedulePreviewTooltip(target, false);
    });
    elBtn.addEventListener("pointerleave", () => {
      if (activeTooltipTarget?.anchor === elBtn || tooltipShowTimer !== null) {
        hidePreviewTooltip(true);
      }
    });
    elBtn.addEventListener("focus", () => {
      if (elBtn.matches(":focus-visible")) {
        schedulePreviewTooltip(target, true);
      }
    });
    elBtn.addEventListener("blur", () => {
      if (activeTooltipTarget?.anchor === elBtn) {
        hidePreviewTooltip(false);
      }
    });
    elBtn.addEventListener("pointerdown", () => {
      hidePreviewTooltip(false);
    });
    elBtn.addEventListener("click", () => {
      hidePreviewTooltip(false);
    });
  };

  // Interactive sliding hover pill inside preview itemsTrack
  const canUseHoverPill = (s: Settings): boolean =>
    !getReducedMotion() &&
    s.motionStyle !== "off" &&
    s.animationMs > 0 &&
    s.visualStyle !== "high-contrast";

  const clearHoverPill = () => {
    if (pillSnapRaf !== null) {
      cancelAnimationFrame(pillSnapRaf);
      pillSnapRaf = null;
    }
    activePillItem = null;
    hoverPill.dataset.visible = "false";
    hoverPill.style.setProperty("--hb-pill-x", "0px");
    hoverPill.style.setProperty("--hb-pill-y", "0px");
    hoverPill.style.setProperty("--hb-pill-w", "0px");
    hoverPill.style.setProperty("--hb-pill-h", "0px");
    delete hoverPill.dataset.snap;
    delete hoverPill.dataset.pressed;
  };

  const syncHoverPillToItem = (item: HTMLElement, forceSnap = false) => {
    if (!canUseHoverPill(getCurrentSettings())) {
      clearHoverPill();
      return;
    }
    const x = item.offsetLeft;
    const y = item.offsetTop;
    const w = item.offsetWidth;
    const h = item.offsetHeight;
    if (w <= 0 || h <= 0) return;
    if (pillSnapRaf !== null) {
      cancelAnimationFrame(pillSnapRaf);
      pillSnapRaf = null;
    }
    const wasHidden = hoverPill.dataset.visible !== "true";
    if (wasHidden || forceSnap) {
      hoverPill.dataset.snap = "true";
    } else {
      delete hoverPill.dataset.snap;
    }
    hoverPill.style.setProperty("--hb-pill-x", `${x}px`);
    hoverPill.style.setProperty("--hb-pill-y", `${y}px`);
    hoverPill.style.setProperty("--hb-pill-w", `${w}px`);
    hoverPill.style.setProperty("--hb-pill-h", `${h}px`);
    hoverPill.dataset.visible = "true";
    activePillItem = item;
    if (wasHidden || forceSnap) {
      pillSnapRaf = requestAnimationFrame(() => {
        pillSnapRaf = requestAnimationFrame(() => {
          pillSnapRaf = null;
          delete hoverPill.dataset.snap;
        });
      });
    }
  };

  const handleTrackItemTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const item = target.closest<HTMLElement>(".hb-item");
    if (item && itemsTrack.contains(item)) {
      syncHoverPillToItem(item);
    }
  };

  itemsTrack.addEventListener("pointerover", (ev) => handleTrackItemTarget(ev.target));
  itemsTrack.addEventListener("focusin", (ev) => handleTrackItemTarget(ev.target));
  itemsTrack.addEventListener("pointerdown", (ev) => {
    if (
      canUseHoverPill(getCurrentSettings()) &&
      ev.target instanceof Element &&
      ev.target.closest(".hb-item")
    ) {
      hoverPill.dataset.pressed = "true";
    }
  });
  itemsTrack.addEventListener("pointerup", () => delete hoverPill.dataset.pressed);
  itemsTrack.addEventListener("pointercancel", () => delete hoverPill.dataset.pressed);
  itemsTrack.addEventListener("pointerleave", () => clearHoverPill());
  itemsTrack.addEventListener("focusout", (ev) => {
    const next = ev.relatedTarget;
    if (!(next instanceof Node) || !itemsTrack.contains(next)) {
      clearHoverPill();
    }
  });

  // Subtle pointer-tracked sheen inside preview bar (matches HOVER_BAR_CSS --hb-spot-x/y + data-sheen="on")
  const resetBarSheen = () => {
    if (sheenRaf !== null) {
      cancelAnimationFrame(sheenRaf);
      sheenRaf = null;
    }
    delete barEl.dataset.sheen;
    delete barEl.dataset.tilting;
    barEl.style.removeProperty("--hb-tilt-x");
    barEl.style.removeProperty("--hb-tilt-y");
    barEl.style.removeProperty("--hb-tilt-z");
    barEl.style.removeProperty("--hb-tilt-tx");
    barEl.style.removeProperty("--hb-tilt-ty");
  };

  barEl.addEventListener(
    "pointermove",
    (ev) => {
      if (ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
      const cur = getCurrentSettings();
      if (
        getReducedMotion() ||
        cur.motionStyle === "off" ||
        cur.animationMs === 0 ||
        cur.depth3d === "flat" ||
        cur.visualStyle === "high-contrast"
      ) {
        if (barEl.dataset.sheen || barEl.dataset.tilting) resetBarSheen();
        return;
      }
      lastSheenX = ev.clientX;
      lastSheenY = ev.clientY;
      if (sheenRaf !== null) return;
      sheenRaf = requestAnimationFrame(() => {
        sheenRaf = null;
        const rect = barEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = Math.max(0, Math.min(1, (lastSheenX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (lastSheenY - rect.top) / rect.height));
        barEl.style.setProperty("--hb-spot-x", `${(nx * 100).toFixed(1)}%`);
        barEl.style.setProperty("--hb-spot-y", `${(ny * 100).toFixed(1)}%`);
        barEl.dataset.sheen = "on";
        const s = getCurrentSettings();
        if (s.depth3d === "sculpted" && barEl.dataset.hasMenu !== "true") {
          const cx = (nx - 0.5) * 2;
          const cy = (ny - 0.5) * 2;
          const isFloating = s.barLayout === "floating";
          const maxX = isFloating ? 9.0 : 6.0;
          const maxY = isFloating ? 4.8 : 2.8;
          const maxZ = isFloating ? 0.55 : 0.32;
          const maxTx = isFloating ? 3.5 : 1.8;
          const maxTy = isFloating ? 2.4 : 1.4;
          barEl.style.setProperty(
            "--hb-tilt-x",
            `${Math.max(-maxX, Math.min(maxX, -cy * maxX)).toFixed(2)}deg`,
          );
          barEl.style.setProperty(
            "--hb-tilt-y",
            `${Math.max(-maxY, Math.min(maxY, cx * maxY)).toFixed(2)}deg`,
          );
          barEl.style.setProperty(
            "--hb-tilt-z",
            `${Math.max(-maxZ, Math.min(maxZ, cx * maxZ)).toFixed(2)}deg`,
          );
          barEl.style.setProperty(
            "--hb-tilt-tx",
            `${Math.max(-maxTx, Math.min(maxTx, cx * maxTx)).toFixed(2)}px`,
          );
          barEl.style.setProperty(
            "--hb-tilt-ty",
            `${Math.max(-maxTy, Math.min(maxTy, cy * maxTy)).toFixed(2)}px`,
          );
          barEl.dataset.tilting = "true";
        } else {
          delete barEl.dataset.tilting;
          barEl.style.removeProperty("--hb-tilt-x");
          barEl.style.removeProperty("--hb-tilt-y");
          barEl.style.removeProperty("--hb-tilt-z");
          barEl.style.removeProperty("--hb-tilt-tx");
          barEl.style.removeProperty("--hb-tilt-ty");
        }
      });
    },
    { passive: true },
  );
  barEl.addEventListener("pointerleave", resetBarSheen, { passive: true });
  barEl.addEventListener("pointercancel", resetBarSheen, { passive: true });

  // Build preview bookmark & folder items
  const folderBadges: HTMLElement[] = [];
  const folderButtons = new Map<string, HTMLButtonElement>();
  let lastPreviewItemsSig = "";
  let defaultMenuFolder: BookmarkNode | null = null;
  let defaultMenuAnchor: HTMLButtonElement | null = null;
  let syncMenuToggleBtn = () => {};
  let syncExtToggleBtn = () => {};
  let syncCtxToggleBtn = (_s?: Settings) => {};
  let syncPreviewMenuOpenAttr = () => {};

  const countHiddenRightIcons = (s: Settings): number =>
    Number(!s.showExtensionsButton) +
    Number(!s.showSearchButton) +
    Number(!s.showQuickBookmarkButton) +
    Number(!s.showPinButton) +
    Number(!s.showSettingsButton);

  const clearExtHoverCloseTimer = () => {
    if (extHoverCloseTimer !== null) {
      window.clearTimeout(extHoverCloseTimer);
      extHoverCloseTimer = null;
    }
  };

  const positionPreviewMenuAtX = (targetX: number) => {
    const menuWidth = Math.max(dropdownMenu.offsetWidth || 210, 196);
    const maxLeft = Math.max(8, clipWrap.clientWidth - menuWidth - 8);
    const left = Math.max(8, Math.min(Math.round(targetX), maxLeft));
    dropdownMenu.style.setProperty("--hb-preview-menu-left", `${left}px`);
  };

  const positionPreviewMenu = (anchorBtn: HTMLButtonElement) => {
    const clipRect = clipWrap.getBoundingClientRect();
    const anchorRect = anchorBtn.getBoundingClientRect();
    positionPreviewMenuAtX(anchorRect.left - clipRect.left);
  };

  const closePreviewMenu = (resetPin = true) => {
    clearExtHoverCloseTimer();
    hidePreviewTooltip(false);
    openMenuKind = "none";
    openFolderId = null;
    openFolderAnchor = null;
    contextMenuX = null;
    contextMenuAnchorRight = false;
    dropdownMenu.hidden = true;
    delete dropdownMenu.dataset.context;
    delete dropdownMenu.dataset.extensions;
    delete dropdownMenu.dataset.view;
    delete extensionsBtn.dataset.active;
    extensionsBtn.setAttribute("aria-expanded", "false");
    for (const btn of folderButtons.values()) {
      btn.dataset.menuOpen = "false";
      btn.setAttribute("aria-expanded", "false");
    }
    if (resetPin) {
      menuPinned = false;
      ctxPinned = false;
      extPinned = false;
      syncMenuToggleBtn();
      syncExtToggleBtn();
    }
    renderPreviewPinnedCluster(getCurrentSettings(), false);
    syncCtxToggleBtn(getCurrentSettings());
    syncPreviewMenuOpenAttr();
  };

  const scheduleExtHoverClose = () => {
    clearExtHoverCloseTimer();
    if (openMenuKind !== "extensions" || extPinned) return;
    extHoverCloseTimer = window.setTimeout(() => {
      extHoverCloseTimer = null;
      if (openMenuKind === "extensions" && !extPinned) {
        closePreviewMenu(true);
      }
    }, 160);
  };

  const openPreviewFolder = (
    folder: BookmarkNode,
    anchorBtn: HTMLButtonElement,
    keepIfOpen = false,
  ) => {
    if (openMenuKind === "folder" && openFolderId === folder.id && !keepIfOpen) {
      closePreviewMenu(true);
      return;
    }
    closePreviewMenu(false);
    ctxPinned = false;
    extPinned = false;
    openMenuKind = "folder";
    openFolderId = folder.id;
    openFolderAnchor = anchorBtn;
    dropdownMenu.setAttribute("aria-label", "Preview folder menu");
    delete dropdownMenu.dataset.context;
    delete dropdownMenu.dataset.extensions;
    delete dropdownMenu.dataset.view;
    anchorBtn.dataset.menuOpen = "true";
    anchorBtn.setAttribute("aria-expanded", "true");

    clearNode(dropdownMenu);
    const children =
      folder.children && folder.children.length > 0
        ? folder.children.slice(0, 5)
        : (FALLBACK_PREVIEW_ITEMS[2]?.children ?? []);

    for (const child of children) {
      if (child.type === "separator") {
        dropdownMenu.appendChild(el("div", { className: "hb-menu-sep" }));
        continue;
      }
      const activeFolderStyle = getCurrentSettings().folderIconStyle;
      const iconWrap =
        child.type === "folder"
          ? el(
              "span",
              { className: "hb-item-icon", dataset: { folder: "true" } },
              makeFolderSvg(15, activeFolderStyle),
            )
          : createPreviewFavicon(child);

      let hostSub = "";
      if (child.url) {
        try {
          hostSub = new URL(child.url).hostname;
        } catch {
          hostSub = "";
        }
      }

      const menuItem = el(
        "button",
        {
          className: "hb-menu-item",
          type: "button",
          dataset: { kind: child.type === "folder" ? "folder" : "bookmark" },
          attrs: { role: "menuitem" },
          on: { click: () => closePreviewMenu(true) },
        },
        iconWrap,
        el(
          "span",
          { className: "hb-menu-item-text" },
          child.title || "Untitled",
          hostSub ? el("span", { className: "hb-menu-item-sub", text: hostSub }) : null,
        ),
      );
      bindPreviewTooltip(menuItem, {
        anchor: menuItem,
        kind: child.type === "folder" ? "folder" : "bookmark",
        title: child.title || "Untitled",
        url: child.url,
        subtitle: child.type === "folder" ? "Folder" : undefined,
        placement: "side",
      });
      dropdownMenu.appendChild(menuItem);
    }

    // Position dropdown accurately under the clicked folder button in both Edge & Floating layouts
    hidePreviewTooltip(false);
    dropdownMenu.hidden = false;
    syncCtxToggleBtn(getCurrentSettings());
    syncPreviewMenuOpenAttr();
    positionPreviewMenu(anchorBtn);
  };

  let syncPinUi = () => {};

  const renderPreviewContextMenuItems = (s: Settings) => {
    clearNode(dropdownMenu);

    const makeCtxRow = (
      icon: SVGSVGElement,
      label: string,
      hint: string | null,
      onClick: () => void,
    ) =>
      el(
        "button",
        {
          className: "hb-menu-item",
          type: "button",
          attrs: { role: "menuitem" },
          on: { click: onClick },
        },
        el("span", { className: "hb-preview-ctx-icon", attrs: { "aria-hidden": "true" } }, icon),
        el("span", { className: "hb-menu-item-text", text: label }),
        hint ? el("span", { className: "hb-preview-ctx-kbd", text: hint }) : null,
      );

    const dismissIfUnpinned = () => {
      if (!ctxPinned) closePreviewMenu(true);
    };

    dropdownMenu.appendChild(
      makeCtxRow(makeBookmarkSvg(13), "New bookmark…", null, dismissIfUnpinned),
    );
    dropdownMenu.appendChild(makeCtxRow(makeFolderSvg(13), "New folder…", null, dismissIfUnpinned));
    dropdownMenu.appendChild(el("div", { className: "hb-menu-sep", attrs: { role: "separator" } }));

    let hiddenAdded = 0;

    if (!s.showExtensionsButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(makePuzzleSvg(13), "Extensions", null, () => {
          openPreviewExtensions(true);
        }),
      );
    }

    if (!s.showSearchButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(makeSearchSvg(13), "Search Bookmarks", "Alt+/", dismissIfUnpinned),
      );
    }

    if (!s.showQuickBookmarkButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(makePlusSvg(13), "Quick-Bookmark Page", "+", dismissIfUnpinned),
      );
    }

    if (!s.showPinButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(
          previewPinned ? makePinFilledSvg(13) : makePinOutlineSvg(13),
          previewPinned ? "Unpin Bar" : "Pin Bar",
          "2× click",
          () => {
            previewPinned = !previewPinned;
            syncPinUi();
            if (ctxPinned) {
              renderPreviewContextMenuItems(getCurrentSettings());
            } else {
              closePreviewMenu(true);
            }
          },
        ),
      );
    }

    if (!s.showSettingsButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(makeSettingsSvg(13), "Hover Bar Settings…", null, dismissIfUnpinned),
      );
    }

    if (hiddenAdded === 0) {
      dropdownMenu.appendChild(
        el(
          "button",
          {
            className: "hb-menu-item",
            type: "button",
            attrs: { role: "menuitem", disabled: "" },
          },
          el("span", {
            className: "hb-menu-item-text",
            text: "Hidden bar icons appear here",
          }),
        ),
      );
    }
  };

  const positionPreviewExtensionsMenu = () => {
    if (openMenuKind !== "extensions" || dropdownMenu.hidden) return;
    const menuWidth = Math.max(dropdownMenu.offsetWidth || 248, 224);
    if (!extensionsBtn.hidden) {
      const clipRect = clipWrap.getBoundingClientRect();
      const btnRect = extensionsBtn.getBoundingClientRect();
      positionPreviewMenuAtX(btnRect.right - clipRect.left - menuWidth);
    } else {
      positionPreviewMenuAtX(clipWrap.clientWidth - menuWidth - 8);
    }
  };

  interface PreviewExtDisplayItem {
    id: string;
    name: string;
    shortName: string;
    monogram: string;
    hue: number;
    enabled: boolean;
    pinned: boolean;
    shortcut?: string;
    iconBase64?: string;
    sampleRef?: PreviewSampleExtension;
  }

  const getPreviewExtDisplayItems = (): PreviewExtDisplayItem[] => {
    if (liveExtState?.permissionGranted) {
      const realOthers = liveExtState.items.filter((ext) => !ext.isSelf);
      if (realOthers.length > 0) {
        const pinnedSet = new Set(liveExtState.pinnedExtensionIds);
        return realOthers.map((ext) => ({
          id: ext.id,
          name: ext.name,
          shortName: ext.shortName || ext.name,
          monogram: ext.monogram,
          hue: ext.hue,
          enabled: ext.enabled,
          pinned: pinnedSet.has(ext.id) || Boolean(ext.pinned),
          shortcut: liveExtState?.extensionShortcuts[ext.id] ?? ext.shortcut,
          iconBase64: ext.iconBase64,
        }));
      }
    }
    return previewExtensions.map((ext) => ({
      id: ext.id,
      name: ext.name,
      shortName: ext.shortName,
      monogram: ext.monogram,
      hue: ext.hue,
      enabled: ext.enabled,
      pinned: ext.pinned,
      shortcut: ext.shortcut,
      sampleRef: ext,
    }));
  };

  const renderPreviewPinnedCluster = (s: Settings, force = false) => {
    // Reclaim narrow preview bar width for legible bookmark labels on non-Extensions tabs
    const showClusterInPreview =
      s.showPinnedExtensionsOnBar && (currentTab === "extensions" || openMenuKind === "extensions");
    if (!showClusterInPreview) {
      pinnedExtCluster.hidden = true;
      lastPinnedClusterKey = "hidden";
      return;
    }

    const allItems = getPreviewExtDisplayItems();
    const realPinnedOrder =
      liveExtState?.permissionGranted && liveExtState.pinnedExtensionIds.length > 0
        ? liveExtState.pinnedExtensionIds
        : null;

    let orderedPinned: PreviewExtDisplayItem[];
    if (realPinnedOrder) {
      const byId = new Map(allItems.map((it) => [it.id, it]));
      orderedPinned = [];
      for (const id of realPinnedOrder) {
        const match = byId.get(id);
        if (match) orderedPinned.push(match);
      }
      if (orderedPinned.length === 0) {
        orderedPinned = previewExtensions.map((ext) => ({
          id: ext.id,
          name: ext.name,
          shortName: ext.shortName,
          monogram: ext.monogram,
          hue: ext.hue,
          enabled: ext.enabled,
          pinned: true,
          shortcut: ext.shortcut,
          sampleRef: ext,
        }));
      }
    } else {
      orderedPinned = allItems.filter((it) => it.pinned);
      if (orderedPinned.length === 0) {
        orderedPinned = previewExtensions.map((ext) => ({
          id: ext.id,
          name: ext.name,
          shortName: ext.shortName,
          monogram: ext.monogram,
          hue: ext.hue,
          enabled: ext.enabled,
          pinned: true,
          shortcut: ext.shortcut,
          sampleRef: ext,
        }));
      }
    }

    const capped = orderedPinned.slice(0, Math.max(MIN_PINNED_BAR_COUNT, s.pinnedBarMaxCount));
    const sig = `${s.pinnedBarMaxCount}:${s.extensionClickAction}:${capped.map((c) => `${c.id}:${c.enabled ? 1 : 0}:${c.shortcut ?? ""}:${c.iconBase64 ? 1 : 0}`).join("|")}`;
    pinnedExtCluster.hidden = capped.length === 0;
    if (!force && sig === lastPinnedClusterKey) return;
    lastPinnedClusterKey = sig;

    clearNode(pinnedExtCluster);
    for (const ext of capped) {
      const parsedChord = ext.shortcut ? parseShortcutChord(ext.shortcut) : null;
      const badgeChord = parsedChord
        ? formatShortcutChord(parsedChord, { platform: previewPlatform, style: "badge" })
        : "";
      const pill = el(
        "button",
        {
          className: "hb-pinned-ext-pill",
          type: "button",
          dataset: { enabled: ext.enabled ? "true" : "false" },
          attrs: { "aria-label": `${ext.name} pinned extension preview` },
          on: {
            click: () => {
              if (ext.sampleRef) {
                ext.sampleRef.enabled = !ext.sampleRef.enabled;
                renderPreviewPinnedCluster(getCurrentSettings(), true);
                if (openMenuKind === "extensions" && !dropdownMenu.hidden) {
                  renderPreviewExtensions(getCurrentSettings());
                }
              } else {
                openPreviewExtensions(true);
              }
            },
          },
        },
        ext.iconBase64
          ? createExtensionIconNode(ext, 16, "hb-pinned-ext-icon")
          : createMonogramIcon(ext.monogram, ext.hue, 16),
      );
      bindPreviewTooltip(pill, {
        anchor: pill,
        kind: "extension",
        title: ext.name,
        shortcutBadge: badgeChord || undefined,
        subtitle: ext.enabled ? "Enabled · Click to preview" : "Disabled · Click to preview",
        placement: "bottom",
      });
      pinnedExtCluster.appendChild(pill);
    }
  };

  const renderPreviewExtensions = (s: Settings) => {
    clearNode(dropdownMenu);
    dropdownMenu.dataset.extensions = "true";
    dropdownMenu.dataset.view = s.extensionsViewMode;
    dropdownMenu.setAttribute("aria-label", "Preview extensions list");

    const allDisplay = getPreviewExtDisplayItems();
    const usingReal = Boolean(
      liveExtState?.permissionGranted && liveExtState.items.some((it) => !it.isSelf),
    );
    const enabledCount = allDisplay.filter((ext) => ext.enabled).length;
    dropdownMenu.appendChild(
      el(
        "div",
        { className: "hb-preview-ext-head" },
        el("span", { text: "Extensions" }),
        el("span", {
          className: "hb-preview-ext-count",
          text: `${enabledCount}/${allDisplay.length} on`,
        }),
      ),
    );

    // Interactive Profile Chips strip (real profiles when available, otherwise sample All On / Focus / Dev)
    const profilesRow = el("div", {
      className: "hb-preview-ext-profiles",
      attrs: { role: "group", "aria-label": "Preview extension profiles" },
    });
    if (usingReal && liveExtState && liveExtState.extensionProfiles.length > 0) {
      const chips = liveExtState.extensionProfiles.slice(0, 4);
      for (const prof of chips) {
        const isActive = liveExtState.activeExtensionProfileId === prof.id;
        profilesRow.appendChild(
          el(
            "button",
            {
              className: "hb-preview-ext-profile-chip",
              type: "button",
              title: `${prof.name} (${prof.mode === "exact" ? "Exact" : "Additive"})`,
              attrs: { "aria-pressed": isActive ? "true" : "false" },
            },
            makeProfileIconSvg(prof.icon, 10),
            el("span", { text: prof.name }),
          ),
        );
      }
    } else {
      for (const prof of SAMPLE_PREVIEW_PROFILES) {
        const isActive = activeSampleProfileId === prof.id;
        profilesRow.appendChild(
          el(
            "button",
            {
              className: "hb-preview-ext-profile-chip",
              type: "button",
              attrs: { "aria-pressed": isActive ? "true" : "false" },
              on: {
                click: () => {
                  activeSampleProfileId = prof.id;
                  const targetSet =
                    prof.enabledIds === "all" ? null : new Set<string>(prof.enabledIds);
                  for (const ext of previewExtensions) {
                    ext.enabled = targetSet === null ? true : targetSet.has(ext.id);
                  }
                  renderPreviewPinnedCluster(getCurrentSettings(), true);
                  renderPreviewExtensions(getCurrentSettings());
                },
              },
            },
            el("span", { text: prof.name }),
          ),
        );
      }
    }
    dropdownMenu.appendChild(profilesRow);

    const visible = allDisplay.filter((ext) => s.extensionsShowDisabled || ext.enabled).slice(0, 6);
    visible.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (s.extensionsSortMode === "enabled-first" && a.enabled !== b.enabled) {
        return a.enabled ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });

    if (visible.length === 0) {
      dropdownMenu.appendChild(
        el("div", {
          className: "hb-preview-ext-empty",
          text: "All extensions disabled",
        }),
      );
      return;
    }

    if (s.extensionsViewMode === "grid") {
      const grid = el("div", { className: "hb-preview-ext-grid" });
      for (const ext of visible) {
        const parsedChord = ext.shortcut ? parseShortcutChord(ext.shortcut) : null;
        const badgeChord = parsedChord
          ? formatShortcutChord(parsedChord, { platform: previewPlatform, style: "badge" })
          : "";
        const tile = el(
          "button",
          {
            className: "hb-preview-ext-tile",
            type: "button",
            title: `${ext.name} (${ext.enabled ? "Enabled" : "Disabled"})${badgeChord ? ` · ${badgeChord}` : ""}`,
            dataset: { enabled: ext.enabled ? "true" : "false" },
            attrs: {
              role: "menuitemcheckbox",
              "aria-checked": ext.enabled ? "true" : "false",
            },
            on: {
              click: () => {
                if (ext.sampleRef) {
                  ext.sampleRef.enabled = !ext.sampleRef.enabled;
                  activeSampleProfileId = null;
                  renderPreviewPinnedCluster(getCurrentSettings(), true);
                  renderPreviewExtensions(getCurrentSettings());
                }
              },
            },
          },
          ext.pinned
            ? el(
                "span",
                { className: "hb-preview-ext-tile-pin", attrs: { "aria-hidden": "true" } },
                makeStarSvg(true, 9),
              )
            : null,
          el(
            "span",
            { className: "hb-preview-ext-tile-icon" },
            ext.iconBase64
              ? createExtensionIconNode(ext, 20, "hb-preview-ext-tile-img")
              : createMonogramIcon(ext.monogram, ext.hue, 20),
            el("span", { className: "hb-preview-ext-dot", attrs: { "aria-hidden": "true" } }),
          ),
          el("span", { className: "hb-preview-ext-tile-name", text: ext.shortName }),
          badgeChord
            ? el("kbd", { className: "hb-preview-ext-kbd" }, el("span", { text: badgeChord }))
            : null,
        );
        grid.appendChild(tile);
      }
      dropdownMenu.appendChild(grid);
      return;
    }

    const list = el("div", { className: "hb-preview-ext-list" });
    for (const ext of visible) {
      const parsedChord = ext.shortcut ? parseShortcutChord(ext.shortcut) : null;
      const badgeChord = parsedChord
        ? formatShortcutChord(parsedChord, { platform: previewPlatform, style: "badge" })
        : "";
      const row = el(
        "button",
        {
          className: "hb-preview-ext-row",
          type: "button",
          title: `${ext.name}${badgeChord ? ` (${badgeChord})` : ""} — click to preview`,
          dataset: { enabled: ext.enabled ? "true" : "false" },
          attrs: {
            role: "menuitemcheckbox",
            "aria-checked": ext.enabled ? "true" : "false",
          },
          on: {
            click: () => {
              if (ext.sampleRef) {
                ext.sampleRef.enabled = !ext.sampleRef.enabled;
                activeSampleProfileId = null;
                renderPreviewPinnedCluster(getCurrentSettings(), true);
                renderPreviewExtensions(getCurrentSettings());
              }
            },
          },
        },
        el(
          "span",
          { className: "hb-preview-ext-icon" },
          ext.iconBase64
            ? createExtensionIconNode(ext, 16, "hb-preview-ext-img")
            : createMonogramIcon(ext.monogram, ext.hue, 16),
        ),
        el("span", { className: "hb-preview-ext-name", text: ext.name }),
        ext.pinned
          ? el(
              "span",
              { className: "hb-preview-ext-pin-badge", attrs: { "aria-hidden": "true" } },
              makeStarSvg(true, 10),
            )
          : null,
        badgeChord
          ? el("kbd", { className: "hb-preview-ext-kbd" }, el("span", { text: badgeChord }))
          : null,
        el("span", { className: "hb-preview-ext-switch", attrs: { "aria-hidden": "true" } }),
      );
      list.appendChild(row);
    }
    dropdownMenu.appendChild(list);
  };

  const openPreviewExtensions = (pin = false) => {
    clearExtHoverCloseTimer();
    hidePreviewTooltip(false);
    const alreadyOpen = openMenuKind === "extensions" && !dropdownMenu.hidden;
    if (!alreadyOpen) {
      closePreviewMenu(false);
    }
    menuPinned = false;
    ctxPinned = false;
    extPinned = pin || extPinned;
    openMenuKind = "extensions";
    delete dropdownMenu.dataset.context;
    extensionsBtn.dataset.active = "true";
    extensionsBtn.setAttribute("aria-expanded", "true");

    const cur = getCurrentSettings();
    renderPreviewPinnedCluster(cur, false);
    renderPreviewExtensions(cur);
    dropdownMenu.hidden = false;
    syncMenuToggleBtn();
    syncExtToggleBtn();
    syncCtxToggleBtn(cur);
    syncPreviewMenuOpenAttr();
    requestAnimationFrame(() => {
      positionPreviewExtensionsMenu();
    });
  };

  const openPreviewContextMenu = (clickX: number | null, pin = false) => {
    closePreviewMenu(false);
    hidePreviewTooltip(false);
    menuPinned = false;
    extPinned = false;
    ctxPinned = pin;
    openMenuKind = "context";
    contextMenuAnchorRight = clickX === null;
    contextMenuX = clickX;
    dropdownMenu.setAttribute("aria-label", "Preview right-click bar menu");
    dropdownMenu.dataset.context = "true";
    delete dropdownMenu.dataset.extensions;
    delete dropdownMenu.dataset.view;

    renderPreviewContextMenuItems(getCurrentSettings());
    dropdownMenu.hidden = false;
    syncMenuToggleBtn();
    syncCtxToggleBtn(getCurrentSettings());
    syncPreviewMenuOpenAttr();
    requestAnimationFrame(() => {
      if (openMenuKind !== "context" || dropdownMenu.hidden) return;
      positionPreviewMenuAtX(
        contextMenuAnchorRight || contextMenuX === null ? clipWrap.clientWidth : contextMenuX,
      );
    });
  };

  extensionsBtn.addEventListener("pointerenter", () => {
    clearExtHoverCloseTimer();
    if (!getCurrentSettings().extensionsExpandOnHover) return;
    if (openMenuKind === "extensions") return;
    openPreviewExtensions(false);
  });

  extensionsBtn.addEventListener("pointerleave", () => {
    scheduleExtHoverClose();
  });

  extensionsBtn.addEventListener("click", () => {
    clearExtHoverCloseTimer();
    if (openMenuKind === "extensions" && extPinned) {
      closePreviewMenu(true);
    } else {
      openPreviewExtensions(true);
    }
  });

  dropdownMenu.addEventListener("pointerenter", () => {
    if (openMenuKind === "extensions") {
      clearExtHoverCloseTimer();
    }
  });

  dropdownMenu.addEventListener("pointerleave", () => {
    if (openMenuKind === "extensions" && !extPinned) {
      scheduleExtHoverClose();
    }
  });

  const computePreviewItemsSig = (nodes: BookmarkNode[]): string =>
    nodes
      .map(
        (n) =>
          `${n.id}:${n.type}:${n.title}:${n.url ?? ""}:${n.children ? n.children.map((c) => `${c.id}:${c.title}:${c.url ?? ""}`).join(",") : ""}`,
      )
      .join("|");

  const rebuildPreviewItems = (rawItems: BookmarkNode[], force = false) => {
    const nextNodes = selectPreviewItems(rawItems);
    const sig = computePreviewItemsSig(nextNodes);
    if (!force && sig === lastPreviewItemsSig) return;
    lastPreviewItemsSig = sig;

    if (openMenuKind === "folder") {
      closePreviewMenu(true);
    }
    hidePreviewTooltip(false);
    clearHoverPill();

    clearNode(itemsTrack);
    itemsTrack.appendChild(hoverPill);
    folderBadges.length = 0;
    folderButtons.clear();
    defaultMenuFolder = null;
    defaultMenuAnchor = null;
    firstBookmarkTooltipTarget = null;
    firstItemTooltipTarget = null;

    const showBadges = getCurrentSettings().showFolderBadges;

    for (const node of nextNodes) {
      if (node.type === "folder") {
        const childCount =
          node.children && node.children.length > 0
            ? node.children.filter((c) => c.type !== "separator").length
            : 4;
        const badge = el(
          "span",
          { className: "hb-folder-badge" },
          el("span", { text: String(childCount) }),
        );
        badge.hidden = !showBadges;
        folderBadges.push(badge);

        const folderBtn = el(
          "button",
          {
            className: "hb-item",
            type: "button",
            dataset: { kind: "folder", menuOpen: "false" },
            attrs: { "aria-haspopup": "menu", "aria-expanded": "false" },
          },
          el(
            "span",
            { className: "hb-item-icon", dataset: { folder: "true" } },
            makeFolderSvg(15, getCurrentSettings().folderIconStyle),
          ),
          el("span", { className: "hb-item-label", text: node.title || "Folder" }),
          badge,
        );
        const folderTipTarget: PreviewTooltipTarget = {
          anchor: folderBtn,
          kind: "folder",
          title: node.title || "Folder",
          subtitle: `${childCount} ${childCount === 1 ? "item" : "items"} · Click to preview dropdown`,
          placement: "bottom",
        };
        bindPreviewTooltip(folderBtn, folderTipTarget);
        if (!firstItemTooltipTarget) firstItemTooltipTarget = folderTipTarget;

        folderBtn.addEventListener("click", () => {
          if (openMenuKind === "folder" && openFolderId === node.id) {
            closePreviewMenu(true);
          } else {
            openPreviewFolder(node, folderBtn, false);
          }
        });
        folderButtons.set(node.id, folderBtn);
        if (
          !defaultMenuFolder ||
          node.id === "preview-work" ||
          node.title.trim().toLowerCase() === "work"
        ) {
          defaultMenuFolder = node;
          defaultMenuAnchor = folderBtn;
        }
        itemsTrack.appendChild(folderBtn);
      } else {
        const bmBtn = el(
          "button",
          {
            className: "hb-item",
            type: "button",
            dataset: { kind: "bookmark" },
            on: {
              click: () => {
                if (!menuPinned && !ctxPinned && !extPinned) closePreviewMenu(true);
              },
            },
          },
          createPreviewFavicon(node),
          el("span", { className: "hb-item-label", text: node.title || "Bookmark" }),
        );
        const bmTipTarget: PreviewTooltipTarget = {
          anchor: bmBtn,
          kind: "bookmark",
          title: node.title || "Bookmark",
          url: node.url,
          placement: "bottom",
        };
        bindPreviewTooltip(bmBtn, bmTipTarget);
        if (!firstBookmarkTooltipTarget) firstBookmarkTooltipTarget = bmTipTarget;
        if (!firstItemTooltipTarget) firstItemTooltipTarget = bmTipTarget;
        itemsTrack.appendChild(bmBtn);
      }
    }
  };

  rebuildPreviewItems(initialItems, true);

  syncPinUi = () => {
    barEl.dataset.pinned = previewPinned ? "true" : "false";
    pinBtn.dataset.active = previewPinned ? "true" : "false";
    pinBtn.setAttribute("aria-pressed", previewPinned ? "true" : "false");
    clearNode(pinBtn);
    pinBtn.appendChild(previewPinned ? pinFilledSvg : pinOutlineSvg);
  };

  pinBtn.addEventListener("click", () => {
    previewPinned = !previewPinned;
    syncPinUi();
    if (openMenuKind === "context" && !dropdownMenu.hidden) {
      renderPreviewContextMenuItems(getCurrentSettings());
    }
  });

  barEl.addEventListener("dblclick", (ev) => {
    if (ev.target === barEl || ev.target === itemsTrack || ev.target === gripStrip) {
      previewPinned = !previewPinned;
      syncPinUi();
      if (openMenuKind === "context" && !dropdownMenu.hidden) {
        renderPreviewContextMenuItems(getCurrentSettings());
      }
    }
  });

  // Right-clicking anywhere on the preview bar opens the live Right-Click Context Menu preview
  barEl.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    const clipRect = clipWrap.getBoundingClientRect();
    openPreviewContextMenu(ev.clientX - clipRect.left, false);
  });

  // Dismiss an unpinned preview menu when left-clicking elsewhere inside the stage
  shadowHost.addEventListener("pointerdown", (ev) => {
    hidePreviewTooltip(false);
    if (ev.button === 2) return;
    if (openMenuKind === "context" && !ctxPinned) {
      if (!ev.composedPath().includes(dropdownMenu)) {
        closePreviewMenu(true);
      }
    } else if (openMenuKind === "extensions" && !extPinned) {
      const path = ev.composedPath();
      if (!path.includes(dropdownMenu) && !path.includes(extensionsBtn)) {
        closePreviewMenu(true);
      }
    }
  });

  // Close preview dropdown when clicking outside preview host (unless pinned open)
  document.addEventListener("pointerdown", (ev) => {
    if (openMenuKind === "none") return;
    if (openMenuKind === "folder" && menuPinned) return;
    if (openMenuKind === "context" && ctxPinned) return;
    if (openMenuKind === "extensions" && extPinned) return;
    const path = ev.composedPath();
    if (
      path.includes(shadowHost) ||
      path.includes(menuToggleBtn) ||
      path.includes(extToggleBtn) ||
      path.includes(ctxToggleBtn)
    ) {
      return;
    }
    closePreviewMenu(true);
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (isRecordingShortcut()) return;
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.classList.contains("sidebar-search")) {
      return;
    }
    const hadTooltip = !previewTooltipEl.hidden || tooltipShowTimer !== null;
    if (hadTooltip) {
      ev.preventDefault();
      hidePreviewTooltip(false);
      return;
    }
    if (openMenuKind !== "none") {
      ev.preventDefault();
      closePreviewMenu(true);
    }
  });

  // Backdrop Switcher radiogroup (4 CSS-only options, zero purple)
  const backdropOpts: ReadonlyArray<readonly [PreviewBackdrop, string]> = [
    ["light", "Light"],
    ["dark", "Dark"],
    ["mesh", "Photo"],
    ["paper", "Paper"],
  ];
  const backdropBtns = new Map<PreviewBackdrop, HTMLButtonElement>();
  const setBackdrop = (next: PreviewBackdrop) => {
    backdrop = next;
    stageWrap.dataset.backdrop = next;
    for (const [id, btn] of backdropBtns) {
      const selected = id === next;
      btn.setAttribute("aria-checked", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
    }
  };

  const backdropGroup = el("div", {
    className: "backdrop-switcher",
    attrs: { role: "radiogroup", "aria-label": "Preview webpage backdrop" },
  });

  for (const [id, label] of backdropOpts) {
    const selected = id === backdrop;
    const btn = el(
      "button",
      {
        className: "backdrop-btn",
        type: "button",
        attrs: {
          role: "radio",
          "aria-checked": selected ? "true" : "false",
          tabindex: selected ? "0" : "-1",
        },
        on: { click: () => setBackdrop(id) },
      },
      uiLabel(label),
    );
    btn.addEventListener("keydown", (ev) => {
      const idx = backdropOpts.findIndex(([optId]) => optId === id);
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (idx + 1) % backdropOpts.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (idx - 1 + backdropOpts.length) % backdropOpts.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = backdropOpts.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = backdropOpts[nextIdx];
        if (nextOpt) {
          setBackdrop(nextOpt[0]);
          backdropBtns.get(nextOpt[0])?.focus();
        }
      }
    });
    backdropBtns.set(id, btn);
    backdropGroup.appendChild(btn);
  }

  const replayReveal = (s: Settings) => {
    if (collapsed) {
      collapsed = false;
      stageWrap.hidden = false;
      previewCard.dataset.collapsed = "false";
      collapseBtn.setAttribute("aria-expanded", "true");
      setUiLabelText(collapseBtn, "Collapse");
    }
    closePreviewMenu(true);
    if (revealRaf1 !== null) {
      cancelAnimationFrame(revealRaf1);
      revealRaf1 = null;
    }
    if (revealRaf2 !== null) {
      cancelAnimationFrame(revealRaf2);
      revealRaf2 = null;
    }
    if (getReducedMotion() || s.motionStyle === "off" || s.animationMs === 0) {
      barEl.dataset.open = "true";
      return;
    }
    const animMs = Math.max(0, s.animationMs);
    previewRoot.style.setProperty("--hb-anim", "0ms");
    barEl.dataset.open = "false";
    revealRaf1 = requestAnimationFrame(() => {
      revealRaf1 = null;
      revealRaf2 = requestAnimationFrame(() => {
        revealRaf2 = null;
        previewRoot.style.setProperty("--hb-anim", `${animMs}ms`);
        barEl.dataset.open = "true";
      });
    });
  };

  const menuToggleBtn = el(
    "button",
    {
      className: "btn btn-sm preview-menu-btn",
      type: "button",
      title: "Pin the preview folder dropdown open while tuning theme & sizing",
      attrs: { "aria-pressed": "false" },
      on: {
        click: () => {
          if (!defaultMenuFolder || !defaultMenuAnchor) return;
          if (openMenuKind === "folder" && menuPinned) {
            closePreviewMenu(true);
            return;
          }
          if (collapsed) {
            collapsed = false;
            stageWrap.hidden = false;
            previewCard.dataset.collapsed = "false";
            collapseBtn.setAttribute("aria-expanded", "true");
            setUiLabelText(collapseBtn, "Collapse");
          }
          menuPinned = true;
          syncMenuToggleBtn();
          openPreviewFolder(defaultMenuFolder, defaultMenuAnchor, true);
        },
      },
    },
    svgIcon(
      [
        { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "16", rx: "2.5" } },
        { tag: "line", attrs: { x1: "7", y1: "9", x2: "17", y2: "9" } },
        { tag: "line", attrs: { x1: "7", y1: "13", x2: "14", y2: "13" } },
      ],
      12,
    ),
    uiLabel("Menu"),
  );
  syncMenuToggleBtn = () => {
    menuToggleBtn.setAttribute(
      "aria-pressed",
      openMenuKind === "folder" && menuPinned ? "true" : "false",
    );
  };

  const extToggleBtn = el(
    "button",
    {
      className: "btn btn-sm preview-ext-btn",
      type: "button",
      title: "Pin the preview Extensions dropdown open while tuning layout, pills & profiles",
      attrs: { "aria-pressed": "false" },
      on: {
        click: () => {
          if (openMenuKind === "extensions" && extPinned) {
            closePreviewMenu(true);
            return;
          }
          if (collapsed) {
            collapsed = false;
            stageWrap.hidden = false;
            previewCard.dataset.collapsed = "false";
            collapseBtn.setAttribute("aria-expanded", "true");
            setUiLabelText(collapseBtn, "Collapse");
          }
          openPreviewExtensions(true);
        },
      },
    },
    makePuzzleSvg(12),
    uiLabel("Ext"),
  );
  syncExtToggleBtn = () => {
    extToggleBtn.setAttribute(
      "aria-pressed",
      openMenuKind === "extensions" && extPinned ? "true" : "false",
    );
  };

  const ctxToggleBtn = el(
    "button",
    {
      className: "btn btn-sm preview-ctx-btn",
      type: "button",
      title: "Preview hidden bar icons inside the bar's right-click menu",
      attrs: { "aria-pressed": "false", hidden: "" },
      on: {
        click: () => {
          if (openMenuKind === "context" && ctxPinned) {
            closePreviewMenu(true);
            return;
          }
          if (collapsed) {
            collapsed = false;
            stageWrap.hidden = false;
            previewCard.dataset.collapsed = "false";
            collapseBtn.setAttribute("aria-expanded", "true");
            setUiLabelText(collapseBtn, "Collapse");
          }
          openPreviewContextMenu(null, true);
        },
      },
    },
    svgIcon(
      [
        { tag: "rect", attrs: { x: "6", y: "3", width: "12", height: "18", rx: "6" } },
        { tag: "line", attrs: { x1: "12", y1: "3", x2: "12", y2: "10" } },
        { tag: "line", attrs: { x1: "6", y1: "10", x2: "18", y2: "10" } },
      ],
      12,
    ),
    uiLabel("Right-Click"),
  );
  syncCtxToggleBtn = (s = getCurrentSettings()) => {
    const hiddenCount = countHiddenRightIcons(s);
    ctxToggleBtn.hidden = hiddenCount === 0 && openMenuKind !== "context";
    ctxToggleBtn.setAttribute(
      "aria-pressed",
      openMenuKind === "context" && ctxPinned ? "true" : "false",
    );
  };

  const testRevealBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: { click: () => replayReveal(getCurrentSettings()) },
    },
    svgIcon([{ tag: "polygon", attrs: { points: "6 4 20 12 6 20 6 4" } }], 11),
    uiLabel("Test Reveal"),
  );

  const collapseBtn = el(
    "button",
    {
      className: "btn btn-sm preview-collapse-btn",
      type: "button",
      attrs: { "aria-expanded": "true", "aria-controls": "hb-preview-stage" },
      on: {
        click: () => {
          collapsed = !collapsed;
          stageWrap.hidden = collapsed;
          previewCard.dataset.collapsed = collapsed ? "true" : "false";
          collapseBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
          setUiLabelText(collapseBtn, collapsed ? "Expand" : "Collapse");
          if (collapsed) {
            hidePreviewTooltip(false);
            closePreviewMenu(true);
          } else {
            requestAnimationFrame(() => {
              if (!collapsed && barEl.isConnected) {
                syncPreviewMetalCanvas(
                  lastRenderedSettings ?? getCurrentSettings(),
                  lastEffectiveDark,
                  lastSurfaceBarHex,
                );
              }
            });
          }
        },
      },
    },
    uiLabel("Collapse"),
  );

  const telemetryWcagEl = el("span", { className: "telemetry-wcag" }, uiLabel("AAA 12.6:1"));
  const telemetrySpecEl = el("span", {
    className: "telemetry-spec",
    text: "Edge · 34px · 12px · r8",
  });
  const telemetryBudgetValEl = el("span", { text: "0 / 8,192 B" });
  const telemetryBudgetFillEl = el("div", { className: "telemetry-budget-fill" });

  const stageTelemetry = el(
    "div",
    { className: "stage-telemetry", attrs: { "aria-label": "Live preview telemetry" } },
    el("div", { className: "stage-telemetry-row" }, telemetryWcagEl, telemetrySpecEl),
    el(
      "div",
      { className: "telemetry-budget" },
      el(
        "div",
        { className: "telemetry-budget-head" },
        el("span", { text: "storage.sync budget" }),
        telemetryBudgetValEl,
      ),
      el("div", { className: "telemetry-budget-track" }, telemetryBudgetFillEl),
    ),
  );

  const previewCard = el(
    "section",
    {
      className: "preview-card",
      dataset: { collapsed: "false", menuOpen: "false", menuKind: "none" },
      attrs: { "aria-label": "Live interactive Hover Bar preview" },
    },
    el(
      "div",
      { className: "preview-head" },
      el(
        "div",
        { className: "preview-head-top" },
        el(
          "div",
          { className: "preview-meta" },
          el("span", { className: "preview-live-dot" }),
          summaryEl,
        ),
        collapseBtn,
      ),
      el(
        "div",
        { className: "preview-controls" },
        el("div", { className: "preview-toolbar-row" }, backdropGroup, testRevealBtn),
        el(
          "div",
          { className: "preview-toolbar-row preview-toolbar-actions" },
          menuToggleBtn,
          extToggleBtn,
          ctxToggleBtn,
        ),
      ),
    ),
    stageWrap,
    stageTelemetry,
  );
  syncPreviewMenuOpenAttr = () => {
    const isOpen = openMenuKind !== "none" && !dropdownMenu.hidden;
    previewCard.dataset.menuOpen = isOpen ? "true" : "false";
    previewCard.dataset.menuKind = isOpen ? openMenuKind : "none";
  };

  let lastFolderIconStyle: FolderIconStyle = getCurrentSettings().folderIconStyle;
  let lastRenderedSettings: Settings | null = null;
  let lastEffectiveDark = false;
  let lastSurfaceBarHex: string | undefined;
  let metalResizeRaf: number | null = null;

  const syncPreviewMetalCanvas = (s: Settings, effectiveDark: boolean, surfaceBarHex?: string) => {
    if (s.visualStyle === "high-contrast" || previewRoot.dataset.deadZone === "true") {
      clearSurfaceCanvas(previewMetalCanvas);
      return;
    }
    const finish = getSurfaceFinishForSettings(s, effectiveDark);
    if (!finish) {
      clearSurfaceCanvas(previewMetalCanvas);
      return;
    }
    const rect = barEl.getBoundingClientRect();
    const widthCss = Math.round(
      barEl.clientWidth > 16
        ? barEl.clientWidth
        : rect.width > 16
          ? rect.width
          : clipWrap.clientWidth || 360,
    );
    const heightCss = Math.round(
      barEl.clientHeight > 12
        ? barEl.clientHeight
        : rect.height > 12
          ? rect.height
          : Math.min(160, s.barHeightPx || 34),
    );
    const bgAlpha = Math.max(0.55, Math.min(0.98, s.glassOpacityPct / 100));
    const isDirectMetalPreset = s.themeSurfaceMode === "preset" && isMetalFinishId(s.themePresetId);
    const resolvedFallbackHex = surfaceBarHex ?? lastSurfaceBarHex;
    const customBaseHex =
      finish.kind === "metal" && !isDirectMetalPreset
        ? s.themeSurfaceMode === "custom"
          ? sanitizeAccentHex(s.customBarHex, DEFAULT_SETTINGS.customBarHex)
          : resolvedFallbackHex
        : undefined;
    renderSurfaceBarToCanvas(previewMetalCanvas, finish, {
      widthCss,
      heightCss,
      dpr: Math.min(2, Math.max(2, window.devicePixelRatio || 1)),
      glassAlpha: s.visualStyle === "glass" ? bgAlpha : undefined,
      customBaseHex,
      showChamfer: s.depth3d !== "flat",
    });
  };

  let barResizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver === "function") {
    barResizeObserver = new ResizeObserver(() => {
      if (collapsed || !barEl.isConnected) return;
      if (metalResizeRaf !== null) return;
      metalResizeRaf = requestAnimationFrame(() => {
        metalResizeRaf = null;
        if (!collapsed && barEl.isConnected) {
          syncPreviewMetalCanvas(
            lastRenderedSettings ?? getCurrentSettings(),
            lastEffectiveDark,
            lastSurfaceBarHex,
          );
        }
      });
    });
    barResizeObserver.observe(barEl);
    window.addEventListener(
      "pagehide",
      () => {
        if (metalResizeRaf !== null) {
          cancelAnimationFrame(metalResizeRaf);
          metalResizeRaf = null;
        }
        barResizeObserver?.disconnect();
        barResizeObserver = null;
      },
      { once: true },
    );
  }

  const update = (s: Settings) => {
    const surfaceTokens = resolveEffectiveSurfaceTokens(s, getBrowserTheme(), getPrefersDark());
    const isDarkBar = surfaceTokens
      ? surfaceTokens.isDark
      : s.themeMode === "dark" || (s.themeMode === "auto" && getPrefersDark());
    lastRenderedSettings = s;
    lastEffectiveDark = isDarkBar;
    if (surfaceTokens) {
      applySurfaceTokensToElement(previewRoot, surfaceTokens, s.matchDropdownTheme);
    } else {
      clearSurfaceTokensFromElement(previewRoot);
    }
    const accentTokens = deriveAccentTokens(
      s.accentPreset,
      s.accentCustomHex,
      isDarkBar,
      surfaceTokens?.barRgbTuple,
    );

    // Exact attribute parity with HoverBarUI.applyAppearance() in src/content/bar-ui.ts
    previewRoot.dataset.preview = "true";
    previewRoot.dataset.theme = isDarkBar ? "dark" : "light";
    previewRoot.dataset.surfaceMode = surfaceTokens
      ? s.themeSurfaceMode === "auto"
        ? "custom"
        : s.themeSurfaceMode
      : "auto";
    previewRoot.dataset.texture = s.visualStyle === "high-contrast" ? "smooth" : s.surfaceTexture;
    previewRoot.dataset.matchDropdown = String(s.matchDropdownTheme);
    previewRoot.dataset.deadZone = String(Boolean(surfaceTokens?.inDeadZone));
    previewRoot.dataset.menuDeadZone = String(Boolean(surfaceTokens?.menuInDeadZone));
    previewRoot.dataset.barInset = s.barMaxWidthPct < 100 ? "true" : "false";
    previewRoot.dataset.cornerResize = String(s.allowCornerResize);
    previewRoot.dataset.cornerResizeIcon = String(s.showCornerResizeIcon);
    previewRoot.dataset.cornerResizeStyle = s.cornerResizeStyle;
    previewRoot.dataset.multiline = String(s.barHeightPx >= 64);
    previewRoot.dataset.style = s.visualStyle;
    previewRoot.dataset.layout = s.barLayout;
    previewRoot.dataset.shadow = s.shadowPreset;
    previewRoot.dataset.depth = s.depth3d;
    previewRoot.dataset.motionStyle = s.motionStyle;
    previewRoot.dataset.tint = String(s.glassTint);
    previewRoot.dataset.density = s.density;
    previewRoot.dataset.align = s.barAlignment;
    previewRoot.dataset.overflowMode = s.overflowMode;
    previewRoot.dataset.motion = s.motionStyle === "off" || s.animationMs === 0 ? "off" : "on";
    previewRoot.dataset.showFavicons = s.showFavicons ? "true" : "false";
    previewRoot.dataset.menuDensity = s.menuItemDensity;

    if (s.folderIconStyle !== lastFolderIconStyle) {
      lastFolderIconStyle = s.folderIconStyle;
      const folderIcons = previewRoot.querySelectorAll<HTMLElement>(
        '.hb-item-icon[data-folder="true"]',
      );
      for (const iconEl of folderIcons) {
        clearNode(iconEl);
        iconEl.appendChild(makeFolderSvg(15, s.folderIconStyle));
      }
    }

    if (canUseHoverPill(s)) {
      itemsTrack.dataset.pillReady = "true";
    } else {
      delete itemsTrack.dataset.pillReady;
      clearHoverPill();
    }

    if (
      getReducedMotion() ||
      s.motionStyle === "off" ||
      s.animationMs === 0 ||
      s.depth3d === "flat" ||
      s.visualStyle === "high-contrast"
    ) {
      resetBarSheen();
    }

    const showHandle = s.showMicroHandle || s.triggerMode === "micro-handle";
    previewRoot.dataset.hasHandle = showHandle ? "true" : "false";
    microHandle.hidden = !showHandle;

    // Exact CSS custom property parity with HoverBarUI.applyAppearance() + v2.0 tokens
    const bgAlpha = Math.max(0.55, Math.min(0.98, s.glassOpacityPct / 100));
    const menuAlpha = Math.min(0.98, Math.round((bgAlpha + 0.07) * 100) / 100);
    const fontSize = s.fontSizePx;
    const lineHeight = fontSize + 4;
    const subFontSize = Math.max(10, fontSize - 2);
    const isHighContrast = s.visualStyle === "high-contrast";
    const effectiveBorderStyle: BarBorderStyle = isHighContrast
      ? "subtle"
      : s.barBorderStyle === "none" || !s.showHairlineBorder || s.barBorderWidthPx === 0
        ? "none"
        : s.barBorderStyle;
    const effectiveBorderW = isHighContrast
      ? Math.max(2, Math.min(4, s.barBorderWidthPx))
      : effectiveBorderStyle === "none"
        ? 0
        : s.barBorderWidthPx;

    previewRoot.dataset.barBorder = effectiveBorderStyle;
    previewRoot.dataset.bottomOutline = s.showBarBottomOutline ? "true" : "false";
    previewRoot.style.setProperty("--hb-blur", `${s.glassBlurPx}px`);
    previewRoot.style.setProperty("--hb-bg-alpha", String(bgAlpha));
    previewRoot.style.setProperty("--hb-menu-alpha", String(menuAlpha));
    previewRoot.style.setProperty("--hb-radius", `${s.cornerRadiusPx}px`);
    previewRoot.style.setProperty(
      "--hb-item-radius",
      `min(${s.itemRadiusPx}px, calc(var(--hb-item-h) * 0.5))`,
    );
    previewRoot.style.setProperty("--hb-border-width", `${effectiveBorderW}px`);
    previewRoot.style.setProperty("--hb-border-w", `${effectiveBorderW}px`);
    if (isHighContrast) {
      previewRoot.style.removeProperty("--hb-bar-border-color");
    } else if (effectiveBorderStyle === "none") {
      previewRoot.style.setProperty("--hb-bar-border-color", "transparent");
    } else if (effectiveBorderStyle === "accent") {
      previewRoot.style.setProperty("--hb-bar-border-color", accentTokens.accent);
    } else if (effectiveBorderStyle === "custom") {
      const customHex = sanitizeOptionalHex(s.barBorderCustomHex);
      if (customHex) {
        previewRoot.style.setProperty("--hb-bar-border-color", customHex);
      } else {
        previewRoot.style.removeProperty("--hb-bar-border-color");
      }
    } else {
      previewRoot.style.removeProperty("--hb-bar-border-color");
    }
    previewRoot.style.setProperty(
      "--hb-dock-top",
      s.barLayout === "floating" ? `${s.floatingOffsetYPx}px` : "0px",
    );
    previewRoot.style.setProperty("--hb-height", `${s.barHeightPx}px`);
    previewRoot.style.setProperty("--hb-bar-max-w-pct", `${s.barMaxWidthPct}%`);
    previewRoot.style.setProperty("--hb-bar-pad-x", `${s.barPaddingXPx}px`);
    const resizeBaseOpacity = Number(
      (Math.max(0, Math.min(100, s.cornerResizeOpacityPct)) / 100).toFixed(2),
    );
    previewRoot.style.setProperty("--hb-resize-opacity", String(resizeBaseOpacity));
    previewRoot.style.setProperty(
      "--hb-resize-hover-opacity",
      resizeBaseOpacity <= 0
        ? "0"
        : String(Number(Math.min(1, resizeBaseOpacity + 0.35).toFixed(2))),
    );
    previewRoot.style.setProperty(
      "--hb-resize-thickness",
      `${Math.max(1, Math.min(4, s.cornerResizeThicknessPx))}px`,
    );
    previewRoot.style.setProperty("--hb-font-size", `${fontSize}px`);
    previewRoot.style.setProperty("--hb-font-weight", FONT_WEIGHT_CSS_VALUES[s.fontWeight]);
    previewRoot.style.setProperty("--hb-line-height", `${lineHeight}px`);
    previewRoot.style.setProperty("--hb-font-size-sub", `${subFontSize}px`);
    previewRoot.style.setProperty("--hb-icon-size", `${s.iconSizePx}px`);
    previewRoot.style.setProperty("--hb-item-pad-x", `${s.itemPaddingXPx}px`);
    previewRoot.style.setProperty("--hb-item-gap", `${s.itemGapPx}px`);
    previewRoot.style.setProperty("--hb-item-max-w-setting", `${s.itemMaxWidthPx}px`);
    previewRoot.style.setProperty("--hb-menu-max-w", `${s.menuMaxWidthPx}px`);
    previewRoot.style.setProperty("--hb-anim", `${s.animationMs}ms`);
    const shadowScale = Math.max(0.5, Math.min(1.5, s.shadowIntensityPct / 100));
    previewRoot.style.setProperty("--hb-shadow-scale", shadowScale.toFixed(2));
    previewRoot.style.removeProperty("--hb-shadow-bar");
    previewRoot.style.removeProperty("--hb-shadow-menu");

    applyAccentTokensToElement(previewRoot, accentTokens, "--hb-");
    if (surfaceTokens && s.matchDropdownTheme) {
      const menuAccentTokens = deriveAccentTokens(
        s.accentPreset,
        s.accentCustomHex,
        surfaceTokens.menuIsDark,
        surfaceTokens.menuRgbTuple,
      );
      applyMenuAccentTokensToElement(previewRoot, menuAccentTokens);
    } else {
      applyMenuAccentTokensToElement(previewRoot, null);
    }

    syncThemeEffectsStage(previewFxStage, s);
    lastSurfaceBarHex = surfaceTokens?.barBg;
    syncPreviewMetalCanvas(s, isDarkBar, lastSurfaceBarHex);

    workspaceBtn.hidden = !s.showWorkspaceSwitcher;
    extensionsBtn.hidden = !s.showExtensionsButton;
    searchBtn.hidden = !s.showSearchButton;
    quickBookmarkBtn.hidden = !s.showQuickBookmarkButton;
    pinBtn.hidden = !s.showPinButton;
    settingsBtn.hidden = !s.showSettingsButton;
    actionsCluster.hidden =
      !s.showExtensionsButton &&
      !s.showSearchButton &&
      !s.showQuickBookmarkButton &&
      !s.showPinButton &&
      !s.showSettingsButton;
    renderPreviewPinnedCluster(s, false);
    syncCtxToggleBtn(s);

    for (const badge of folderBadges) {
      badge.hidden = !s.showFolderBadges;
    }

    if (activePillItem && hoverPill.dataset.visible === "true") {
      const pillTarget = activePillItem;
      requestAnimationFrame(() => {
        if (activePillItem === pillTarget && pillTarget.isConnected) {
          syncHoverPillToItem(pillTarget, true);
        }
      });
    }

    if (openMenuKind === "context" && !dropdownMenu.hidden) {
      renderPreviewContextMenuItems(s);
      requestAnimationFrame(() => {
        if (openMenuKind === "context" && !dropdownMenu.hidden) {
          positionPreviewMenuAtX(
            contextMenuAnchorRight || contextMenuX === null ? clipWrap.clientWidth : contextMenuX,
          );
        }
      });
    } else if (openMenuKind === "extensions" && !dropdownMenu.hidden) {
      renderPreviewExtensions(s);
      requestAnimationFrame(() => {
        positionPreviewExtensionsMenu();
      });
    } else if (openMenuKind === "folder" && openFolderAnchor && !dropdownMenu.hidden) {
      const anchor = openFolderAnchor;
      requestAnimationFrame(() => {
        if (openMenuKind === "folder" && openFolderAnchor === anchor && !dropdownMenu.hidden) {
          positionPreviewMenu(anchor);
        }
      });
    }

    if (s.tooltipMode === "off") {
      hidePreviewTooltip(false);
    } else if (activeTooltipTarget && !previewTooltipEl.hidden) {
      const liveTarget = activeTooltipTarget;
      renderPreviewTooltip(liveTarget, s);
      requestAnimationFrame(() => {
        if (activeTooltipTarget === liveTarget && !previewTooltipEl.hidden) {
          renderPreviewTooltip(liveTarget, getCurrentSettings());
        }
      });
    }

    // Accurate PBR vs pure-CSS surface finish tag (never shows stale "Linen" for active PBR themes)
    const activeFinish = getSurfaceFinishForSettings(s, isDarkBar);
    const activeSurfaceTag =
      s.visualStyle === "high-contrast"
        ? ""
        : activeFinish?.kind === "metal"
          ? "PBR Metal · "
          : activeFinish?.kind === "pbr"
            ? "PBR Surface · "
            : s.surfaceTexture !== "smooth"
              ? `${TEXTURE_STAGE_LABELS[s.surfaceTexture]} · `
              : "";
    setUiLabelText(
      stageTagEl,
      `${activeSurfaceTag}${DEPTH_STAGE_LABELS[s.depth3d]} · ${MOTION_STAGE_LABELS[s.motionStyle]}`,
    );

    // Concise de-duplicated preview header: "Live Preview · <Active Theme>"
    const activeThemePreset =
      s.themeSurfaceMode === "preset" ? BROWSER_THEME_PRESET_MAP.get(s.themePresetId) : undefined;
    const activeThemeLabel =
      s.visualStyle === "high-contrast"
        ? "High-Contrast"
        : activeThemePreset
          ? activeThemePreset.name
          : s.themeSurfaceMode === "custom"
            ? `Custom ${sanitizeAccentHex(s.customBarHex, DEFAULT_SETTINGS.customBarHex)}`
            : `${STYLE_LABELS[s.visualStyle]} (${isDarkBar ? "Dark" : "Light"})`;
    const summaryText = `Live Preview · ${activeThemeLabel}`;
    const fullSummaryTitle = activeThemePreset
      ? `Live Preview · ${formatThemePresetDisplayName(activeThemePreset)} · ${LAYOUT_LABELS[s.barLayout]} · ${STYLE_LABELS[s.visualStyle]}`
      : `${summaryText} · ${LAYOUT_LABELS[s.barLayout]} · ${STYLE_LABELS[s.visualStyle]}`;
    summaryEl.textContent = summaryText;
    summaryEl.title = fullSummaryTitle;

    // Stage Telemetry Strip: live WCAG contrast, active geometry summary, storage.sync byte budget
    const telemetryTokens =
      surfaceTokens ??
      deriveSurfaceThemeTokens(isDarkBar ? "#292a2d" : "#ffffff", "", "", isDarkBar);
    const barCr = s.visualStyle === "high-contrast" ? 21.0 : telemetryTokens.barTextContrast;
    const wcagGrade = barCr >= 7.0 ? "AAA" : "AA";
    setUiLabelText(telemetryWcagEl, `${wcagGrade} ${barCr.toFixed(1)}:1`);
    telemetryWcagEl.title = `Bar text contrast ${barCr.toFixed(1)}:1 · Menu text ${telemetryTokens.menuTextContrast.toFixed(1)}:1`;

    telemetrySpecEl.textContent = `${LAYOUT_LABELS[s.barLayout]} · ${s.barMaxWidthPct < 100 ? `${s.barMaxWidthPct}% × ` : ""}${s.barHeightPx}px · ${s.fontSizePx}px · r${s.itemRadiusPx}`;

    const syncBytes = JSON.stringify(s).length;
    const pct = Math.min(
      100,
      Math.max(2, Math.round((syncBytes / SYNC_STORAGE_BUDGET_BYTES) * 100)),
    );
    telemetryBudgetValEl.textContent = `${syncBytes.toLocaleString()} / 8,192 B`;
    telemetryBudgetFillEl.style.width = `${pct}%`;
  };

  const setExtensionsState = (state: ExtensionsStatePayload | null) => {
    liveExtState = state;
    const cur = getCurrentSettings();
    renderPreviewPinnedCluster(cur, true);
    if (openMenuKind === "extensions" && !dropdownMenu.hidden) {
      renderPreviewExtensions(cur);
    }
  };

  const setItems = (nextItems: BookmarkNode[]) => {
    rebuildPreviewItems(nextItems, false);
  };

  const setActiveTab = (tabId: TabId) => {
    if (currentTab === tabId) return;
    currentTab = tabId;
    renderPreviewPinnedCluster(getCurrentSettings(), false);
  };

  const toggleFolderMenu = () => {
    menuToggleBtn.click();
  };

  const flashTooltip = (s: Settings) => {
    if (s.tooltipMode === "off") {
      hidePreviewTooltip(false);
      return;
    }
    if (collapsed) {
      collapsed = false;
      stageWrap.hidden = false;
      previewCard.dataset.collapsed = "false";
      collapseBtn.setAttribute("aria-expanded", "true");
      setUiLabelText(collapseBtn, "Collapse");
    }
    closePreviewMenu(true);
    const target = firstBookmarkTooltipTarget ?? firstItemTooltipTarget;
    if (!target) return;
    clearTooltipTimers();
    activeTooltipTarget = target;
    tooltipIsFlashing = true;
    renderPreviewTooltip(target, s);
    requestAnimationFrame(() => {
      if (activeTooltipTarget === target && !previewTooltipEl.hidden) {
        renderPreviewTooltip(target, getCurrentSettings());
      }
    });
    tooltipFlashTimer = window.setTimeout(() => {
      tooltipFlashTimer = null;
      if (tooltipIsFlashing) {
        hidePreviewTooltip(false);
      }
    }, TOOLTIP_FLASH_MS);
  };

  return {
    cardEl: previewCard,
    update,
    replayReveal,
    setExtensionsState,
    setItems,
    setActiveTab,
    flashTooltip,
    toggleFolderMenu,
  };
}
