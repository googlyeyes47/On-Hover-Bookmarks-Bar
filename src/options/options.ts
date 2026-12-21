import HOVER_BAR_CSS from "../content/styles.shadow.css";
import {
  BROWSER_THEME_PRESET_MAP,
  BROWSER_THEME_PRESETS,
  CURATED_VISUAL_PRESETS,
  DEFAULT_SETTINGS,
  MAX_THEME_IMPORT_BYTES,
  matchesSizePreset,
  matchesVisualPreset,
  normalizeHostnameInput,
  parseChromeThemeManifest,
  SIZE_PRESETS,
  sanitizeAccentHex,
  sanitizeOptionalHex,
  sanitizeSettings,
} from "../shared/defaults";
import {
  ACCENT_PRESET_OPTIONS,
  appendQueryHighlightedText,
  applyAccentTokensToElement,
  applyMenuAccentTokensToElement,
  applySurfaceTokensToElement,
  attachTactileTilt,
  clearNode,
  clearSurfaceTokensFromElement,
  createMonogramIcon,
  deriveAccentTokens,
  deriveSurfaceThemeTokens,
  el,
  isEyeDropperSupported,
  resolveEffectiveSurfaceTokens,
  sampleScreenHex,
  svgIcon,
} from "../shared/dom";
import type {
  AccentPreset,
  BgPushEvent,
  BgRequest,
  BookmarkNode,
  BrowserThemeColors,
  BrowserThemePresetId,
  FolderSummary,
  InitStatePayload,
  Settings,
  SettingsWithZoom,
  SiteRuleMode,
} from "../shared/types";

const MAX_IMPORT_BYTES = 256 * 1024;
const MAX_WORKSPACES = 12;

type TabId = "appearance" | "behavior" | "bookmarks" | "workspaces" | "sites" | "backup";
type PreviewBackdrop = "light" | "dark" | "mesh" | "paper";

const TAB_ORDER: readonly TabId[] = [
  "appearance",
  "behavior",
  "bookmarks",
  "workspaces",
  "sites",
  "backup",
];

const SITE_MODE_OPTIONS: ReadonlyArray<readonly [Exclude<SiteRuleMode, "default">, string]> = [
  ["modifier-only", "Modifier + Hover"],
  ["disabled", "Disabled"],
  ["pinned", "Pinned Open"],
];

const SHADOW_LABELS: Record<Settings["shadowPreset"], string> = {
  none: "No Shadow",
  subtle: "Subtle Shadow",
  elevated: "Elevated Shadow",
  floating: "Floating Shadow",
  glow: "Accent Glow",
};

const LAYOUT_LABELS: Record<Settings["barLayout"], string> = {
  edge: "Edge",
  floating: "Floating",
};

const STYLE_LABELS: Record<Settings["visualStyle"], string> = {
  native: "Native",
  glass: "Glass",
  "high-contrast": "High-Contrast",
};

const DEPTH_STAGE_LABELS: Record<Settings["depth3d"], string> = {
  flat: "Flat",
  subtle: "Subtle 3D",
  sculpted: "Sculpted 3D",
};

const MOTION_STAGE_LABELS: Record<Settings["motionStyle"], string> = {
  spring: "Spring",
  smooth: "Smooth",
  crisp: "Crisp",
  off: "Motion Off",
};

const TEXTURE_STAGE_LABELS: Record<Settings["surfaceTexture"], string> = {
  smooth: "Smooth",
  "brushed-metal": "Brushed",
  anodized: "Anodized",
  carbon: "Carbon",
  linen: "Linen",
};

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
}

const SAMPLE_PREVIEW_EXTENSIONS: readonly PreviewSampleExtension[] = [
  {
    id: "preview-ext-ublock",
    name: "uBlock Origin",
    shortName: "uBlock",
    monogram: "U",
    hue: 356,
    enabled: true,
  },
  {
    id: "preview-ext-bitwarden",
    name: "Bitwarden",
    shortName: "Bitwarden",
    monogram: "B",
    hue: 214,
    enabled: true,
  },
  {
    id: "preview-ext-react",
    name: "React DevTools",
    shortName: "React Dev",
    monogram: "R",
    hue: 192,
    enabled: true,
  },
  {
    id: "preview-ext-darkreader",
    name: "Dark Reader",
    shortName: "Dark Reader",
    monogram: "D",
    hue: 248,
    enabled: false,
  },
  {
    id: "preview-ext-json",
    name: "JSON Viewer",
    shortName: "JSON Viewer",
    monogram: "J",
    hue: 152,
    enabled: false,
  },
];

/**
 * Minimal preview positioning helper adopted alongside HOVER_BAR_CSS via Constructable Stylesheets
 * (100% CSP `style-src 'self'` compliant; reuses all real HOVER_BAR_CSS visual tokens & selectors).
 */
const PREVIEW_LAYOUT_CSS = `
:host {
  display: block !important;
  position: relative !important;
  top: auto !important;
  left: auto !important;
  width: 100% !important;
  height: auto !important;
  min-height: 124px !important;
  z-index: auto !important;
  pointer-events: auto !important;
  overflow: visible !important;
}
.hb-root[data-preview="true"] {
  position: relative;
  width: 100%;
  min-height: 124px;
  padding-bottom: 10px;
}
.hb-root[data-preview="true"] .hb-preview-clip {
  position: relative;
  width: 100%;
  overflow: visible;
  clip-path: inset(0 -48px -340px -48px);
}
.hb-root[data-preview="true"] .hb-micro-handle {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  z-index: 3;
}
.hb-root[data-preview="true"][data-has-handle="true"] .hb-bar {
  margin-top: 10px;
}
.hb-root[data-preview="true"][data-layout="floating"][data-has-handle="true"] .hb-bar {
  margin-top: 16px;
}
.hb-root[data-preview="true"] .hb-bar[data-open="false"] {
  opacity: 0;
  visibility: hidden;
  transform: var(--hb-bar-closed-transform);
}
.hb-root[data-preview="true"] .hb-bar[data-open="true"] {
  opacity: 1;
  visibility: visible;
  transform: none;
}
.hb-root[data-preview="true"] .hb-folder-badge[hidden],
.hb-root[data-preview="true"] .hb-actions[hidden],
.hb-root[data-preview="true"] .hb-icon-btn[hidden],
.hb-root[data-preview="true"] .hb-workspace-btn[hidden] {
  display: none;
}
.hb-root[data-preview="true"] .hb-menu {
  position: absolute;
  top: calc(var(--hb-eff-height) + 6px);
  left: var(--hb-preview-menu-left, 12px);
  z-index: 10;
}
.hb-root[data-preview="true"][data-layout="floating"] .hb-menu {
  top: calc(var(--hb-eff-height) + var(--hb-dock-top, 8px) + 6px);
}
.hb-root[data-preview="true"][data-has-handle="true"] .hb-menu {
  top: calc(var(--hb-eff-height) + 16px);
}
.hb-root[data-preview="true"][data-layout="floating"][data-has-handle="true"] .hb-menu {
  top: calc(var(--hb-eff-height) + 22px);
}
.hb-root[data-preview="true"] .hb-menu[hidden] {
  display: none;
}
.hb-root[data-preview="true"] .hb-preview-ctx-icon {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--hb-menu-text-muted);
}
.hb-root[data-preview="true"] .hb-menu-item:is(:hover, :focus-visible) .hb-preview-ctx-icon {
  color: var(--hb-menu-text);
}
.hb-root[data-preview="true"] .hb-preview-ctx-kbd {
  margin-left: auto;
  padding-left: 12px;
  flex-shrink: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: max(10px, calc(var(--hb-font-size) - 2px));
  color: var(--hb-menu-text-muted);
}
.hb-root[data-preview="true"] .hb-menu-item:disabled {
  cursor: default;
  color: var(--hb-menu-text-muted);
  opacity: 0.78;
}
.hb-root[data-preview="true"] .hb-menu-item:disabled:hover,
.hb-root[data-preview="true"] .hb-menu-item:disabled:active {
  background: transparent;
  box-shadow: none;
}
.hb-root[data-preview="true"] .hb-menu[data-extensions="true"] {
  width: 248px;
  min-width: 248px;
  max-width: 276px;
  padding: 6px;
}
.hb-root[data-preview="true"] .hb-menu[data-extensions="true"][data-view="grid"] {
  width: 268px;
  min-width: 268px;
}
.hb-root[data-preview="true"] .hb-preview-ext-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 6px 6px;
  margin-bottom: 4px;
  border-bottom: 1px solid var(--hb-menu-border);
  font-size: max(11px, calc(var(--hb-font-size) - 1px));
  font-weight: 650;
  color: var(--hb-menu-text);
}
.hb-root[data-preview="true"] .hb-preview-ext-count {
  font-size: max(10px, calc(var(--hb-font-size) - 2px));
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--hb-menu-text-muted);
}
.hb-root[data-preview="true"] .hb-preview-ext-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.hb-root[data-preview="true"] .hb-preview-ext-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 5px 7px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--hb-menu-text);
  font: inherit;
  font-size: var(--hb-font-size);
  text-align: left;
  cursor: pointer;
}
.hb-root[data-preview="true"] .hb-preview-ext-row:hover,
.hb-root[data-preview="true"] .hb-preview-ext-row:focus-visible {
  background: var(--hb-menu-hover);
  outline: none;
}
.hb-root[data-preview="true"] .hb-preview-ext-row:focus-visible {
  box-shadow: inset 0 0 0 2px var(--hb-menu-accent, var(--hb-accent));
}
.hb-root[data-preview="true"] .hb-preview-ext-row[data-enabled="false"] .hb-preview-ext-icon,
.hb-root[data-preview="true"] .hb-preview-ext-row[data-enabled="false"] .hb-preview-ext-name {
  opacity: 0.56;
}
.hb-root[data-preview="true"] .hb-preview-ext-icon {
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.hb-root[data-preview="true"] .hb-preview-ext-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hb-root[data-preview="true"] .hb-preview-ext-switch {
  position: relative;
  width: 26px;
  height: 15px;
  border-radius: 999px;
  background: var(--hb-menu-border);
  flex-shrink: 0;
  transition: background-color 120ms ease;
}
.hb-root[data-preview="true"] .hb-preview-ext-switch::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 120ms ease;
}
.hb-root[data-preview="true"] .hb-preview-ext-row[data-enabled="true"] .hb-preview-ext-switch {
  background: var(--hb-menu-accent, var(--hb-accent));
}
.hb-root[data-preview="true"] .hb-preview-ext-row[data-enabled="true"] .hb-preview-ext-switch::after {
  transform: translateX(11px);
}
.hb-root[data-preview="true"] .hb-preview-ext-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}
.hb-root[data-preview="true"] .hb-preview-ext-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 8px 4px 7px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--hb-menu-text);
  font: inherit;
  cursor: pointer;
}
.hb-root[data-preview="true"] .hb-preview-ext-tile:hover,
.hb-root[data-preview="true"] .hb-preview-ext-tile:focus-visible {
  background: var(--hb-menu-hover);
  border-color: var(--hb-menu-border);
  outline: none;
}
.hb-root[data-preview="true"] .hb-preview-ext-tile:focus-visible {
  box-shadow: inset 0 0 0 2px var(--hb-menu-accent, var(--hb-accent));
}
.hb-root[data-preview="true"] .hb-preview-ext-tile[data-enabled="false"] .hb-preview-ext-tile-icon,
.hb-root[data-preview="true"] .hb-preview-ext-tile[data-enabled="false"] .hb-preview-ext-tile-name {
  opacity: 0.5;
}
.hb-root[data-preview="true"] .hb-preview-ext-tile-icon {
  position: relative;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.hb-root[data-preview="true"] .hb-preview-ext-dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1.5px solid var(--hb-menu-bg);
  background: var(--hb-menu-text-muted);
}
.hb-root[data-preview="true"] .hb-preview-ext-tile[data-enabled="true"] .hb-preview-ext-dot {
  background: var(--hb-menu-accent, var(--hb-accent));
}
.hb-root[data-preview="true"] .hb-preview-ext-tile-name {
  max-width: 100%;
  font-size: max(10px, calc(var(--hb-font-size) - 2px));
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hb-root[data-preview="true"] .hb-preview-ext-empty {
  padding: 12px 8px;
  text-align: center;
  font-size: max(11px, calc(var(--hb-font-size) - 1px));
  color: var(--hb-menu-text-muted);
}
.hb-root[data-preview="true"][data-motion="off"] .hb-preview-ext-switch,
.hb-root[data-preview="true"][data-motion="off"] .hb-preview-ext-switch::after {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .hb-root[data-preview="true"] .hb-preview-ext-switch,
  .hb-root[data-preview="true"] .hb-preview-ext-switch::after {
    transition: none;
  }
}
@media (forced-colors: active) {
  .hb-root[data-preview="true"] .hb-menu-item:disabled {
    color: GrayText;
    opacity: 1;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-head {
    border-bottom-color: CanvasText;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-row:hover,
  .hb-root[data-preview="true"] .hb-preview-ext-row:focus-visible,
  .hb-root[data-preview="true"] .hb-preview-ext-tile:hover,
  .hb-root[data-preview="true"] .hb-preview-ext-tile:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: -2px;
    box-shadow: none;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-row[data-enabled="false"] .hb-preview-ext-name,
  .hb-root[data-preview="true"] .hb-preview-ext-tile[data-enabled="false"] .hb-preview-ext-tile-name {
    color: GrayText;
    opacity: 1;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-switch {
    forced-color-adjust: none;
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-switch::after {
    background: CanvasText;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-row[data-enabled="true"] .hb-preview-ext-switch {
    background: Highlight;
    border-color: Highlight;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-row[data-enabled="true"] .hb-preview-ext-switch::after {
    background: HighlightText;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-dot {
    forced-color-adjust: none;
    border-color: Canvas;
    background: GrayText;
  }
  .hb-root[data-preview="true"] .hb-preview-ext-tile[data-enabled="true"] .hb-preview-ext-dot {
    background: Highlight;
  }
}
`;

async function sendBg<T>(req: BgRequest): Promise<T> {
  const res = (await chrome.runtime.sendMessage(req)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!res?.ok) throw new Error(res && "error" in res ? res.error : "RPC error");
  return res.data;
}

function isTabId(raw: string): raw is TabId {
  return (TAB_ORDER as readonly string[]).includes(raw);
}

function selectPreviewItems(rawItems: BookmarkNode[]): BookmarkNode[] {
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

function createPreviewFavicon(node: BookmarkNode): HTMLElement {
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

function makeFolderSvg(size = 15): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z",
          fill: "currentColor",
          "fill-opacity": "0.14",
        },
      },
    ],
    size,
  );
}

function makeBookmarkSvg(size = 14): SVGSVGElement {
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

function makeSearchSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
      { tag: "line", attrs: { x1: "20", y1: "20", x2: "16.65", y2: "16.65" } },
    ],
    size,
  );
}

function makePlusSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "12", y1: "5", x2: "12", y2: "19" } },
      { tag: "line", attrs: { x1: "5", y1: "12", x2: "19", y2: "12" } },
    ],
    size,
  );
}

function makePinOutlineSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z",
        },
      },
    ],
    size,
  );
}

function makePinFilledSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z",
          fill: "currentColor",
        },
      },
    ],
    size,
  );
}

function makeSettingsSvg(size = 14): SVGSVGElement {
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

function makePuzzleSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M9 6a2 2 0 1 1 4 0h4a1 1 0 0 1 1 1v4a2 2 0 1 1 0 4v4a1 1 0 0 1-1 1h-4a2 2 0 1 0-4 0H5a1 1 0 0 1-1-1v-4a2 2 0 1 0 0-4V7a1 1 0 0 1 1-1h4Z",
        },
      },
    ],
    size,
  );
}

function makeCheckSvg(size = 12): SVGSVGElement {
  return svgIcon([{ tag: "polyline", attrs: { points: "20 6 9 17 4 12" } }], size);
}

function makeTabIcon(tabId: TabId): SVGSVGElement {
  switch (tabId) {
    case "appearance":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
          { tag: "circle", attrs: { cx: "9", cy: "10", r: "1" } },
          { tag: "circle", attrs: { cx: "15", cy: "10", r: "1" } },
          { tag: "circle", attrs: { cx: "12", cy: "15", r: "1" } },
        ],
        15,
      );
    case "behavior":
      return svgIcon([{ attrs: { d: "M13 2L3 14h9l-1 8 10-12h-9l1-8z" } }], 15);
    case "bookmarks":
      return svgIcon(
        [
          {
            attrs: {
              d: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
            },
          },
        ],
        15,
      );
    case "workspaces":
      return makeFolderSvg();
    case "sites":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
          { tag: "line", attrs: { x1: "3", y1: "12", x2: "21", y2: "12" } },
          {
            attrs: {
              d: "M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
            },
          },
        ],
        15,
      );
    case "backup":
      return svgIcon(
        [
          { attrs: { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" } },
          { tag: "polyline", attrs: { points: "7 10 12 15 17 10" } },
          { tag: "line", attrs: { x1: "12", y1: "15", x2: "12", y2: "3" } },
        ],
        15,
      );
  }
}

interface SearchableRow {
  panelId: TabId;
  cardEl: HTMLElement;
  rowEl: HTMLElement;
  labelEl: HTMLElement;
  originalLabel: string;
  descEl: HTMLElement | null;
  originalDesc: string;
  keywords: string;
}

interface SearchableCardMeta {
  panelId: TabId;
  cardEl: HTMLElement;
  staticKeywords: string;
}

interface LivePreviewController {
  cardEl: HTMLElement;
  update: (s: Settings) => void;
  replayReveal: (s: Settings) => void;
}

function createLivePreview(
  initialItems: BookmarkNode[],
  getPrefersDark: () => boolean,
  getReducedMotion: () => boolean,
  getCurrentSettings: () => Settings,
  getBrowserTheme: () => BrowserThemeColors | null,
): LivePreviewController {
  let backdrop: PreviewBackdrop = getPrefersDark() ? "dark" : "light";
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
    text: "Live Preview · Edge · Native · Elevated Shadow",
  });

  const stageTagEl = el("span", {
    className: "preview-stage-tag",
    text: "Subtle 3D · Spring",
  });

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
    el("div", { className: "preview-omnibox", text: "hoverbar.app/studio" }),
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

  const actionsCluster = el(
    "div",
    { className: "hb-actions" },
    extensionsBtn,
    searchBtn,
    quickBookmarkBtn,
    pinBtn,
    settingsBtn,
  );
  const barSheen = el("span", {
    className: "hb-bar-sheen",
    attrs: { "aria-hidden": "true" },
  });
  const gripStrip = el("div", { className: "hb-grip-strip", attrs: { "aria-hidden": "true" } });

  const barEl = el(
    "div",
    {
      className: "hb-bar",
      dataset: { open: "true", pinned: "false" },
      attrs: { role: "toolbar", "aria-label": "Live Hover Bar preview" },
    },
    barSheen,
    workspaceBtn,
    itemsTrack,
    actionsCluster,
    gripStrip,
  );

  const dropdownMenu = el("div", {
    className: "hb-menu",
    attrs: { role: "menu", "aria-label": "Preview folder menu", hidden: "" },
  });

  const clipWrap = el("div", { className: "hb-preview-clip" }, microHandle, barEl, dropdownMenu);
  previewRoot.appendChild(clipWrap);
  shadow.appendChild(previewRoot);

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
        if (barEl.dataset.sheen) resetBarSheen();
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
      });
    },
    { passive: true },
  );
  barEl.addEventListener("pointerleave", resetBarSheen, { passive: true });
  barEl.addEventListener("pointercancel", resetBarSheen, { passive: true });

  // Build preview bookmark & folder items
  const previewNodes = selectPreviewItems(initialItems);
  const folderBadges: HTMLElement[] = [];
  const folderButtons = new Map<string, HTMLButtonElement>();
  let defaultMenuFolder: BookmarkNode | null = null;
  let defaultMenuAnchor: HTMLButtonElement | null = null;
  let syncMenuToggleBtn = () => {};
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
    }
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
      const iconWrap =
        child.type === "folder"
          ? el("span", { className: "hb-item-icon", dataset: { folder: "true" } }, makeFolderSvg())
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
      dropdownMenu.appendChild(menuItem);
    }

    // Position dropdown accurately under the clicked folder button in both Edge & Floating layouts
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
        makeCtxRow(makeSearchSvg(13), "Search Bookmarks", "/", dismissIfUnpinned),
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

  const renderPreviewExtensions = (s: Settings) => {
    clearNode(dropdownMenu);
    dropdownMenu.dataset.extensions = "true";
    dropdownMenu.dataset.view = s.extensionsViewMode;
    dropdownMenu.setAttribute("aria-label", "Preview extensions list");

    const enabledCount = previewExtensions.filter((ext) => ext.enabled).length;
    dropdownMenu.appendChild(
      el(
        "div",
        { className: "hb-preview-ext-head" },
        el("span", { text: "Extensions" }),
        el("span", {
          className: "hb-preview-ext-count",
          text: `${enabledCount}/${previewExtensions.length} on`,
        }),
      ),
    );

    const visible = previewExtensions.filter((ext) => s.extensionsShowDisabled || ext.enabled);
    visible.sort((a, b) => {
      if (s.extensionsSortMode === "enabled-first" && a.enabled !== b.enabled) {
        return a.enabled ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });

    if (visible.length === 0) {
      dropdownMenu.appendChild(
        el("div", {
          className: "hb-preview-ext-empty",
          text: "All sample extensions disabled",
        }),
      );
      return;
    }

    if (s.extensionsViewMode === "grid") {
      const grid = el("div", { className: "hb-preview-ext-grid" });
      for (const ext of visible) {
        const tile = el(
          "button",
          {
            className: "hb-preview-ext-tile",
            type: "button",
            title: `${ext.name} (${ext.enabled ? "Enabled" : "Disabled"}) — click to toggle`,
            dataset: { enabled: ext.enabled ? "true" : "false" },
            attrs: {
              role: "menuitemcheckbox",
              "aria-checked": ext.enabled ? "true" : "false",
            },
            on: {
              click: () => {
                ext.enabled = !ext.enabled;
                renderPreviewExtensions(getCurrentSettings());
              },
            },
          },
          el(
            "span",
            { className: "hb-preview-ext-tile-icon" },
            createMonogramIcon(ext.monogram, ext.hue, 20),
            el("span", { className: "hb-preview-ext-dot", attrs: { "aria-hidden": "true" } }),
          ),
          el("span", { className: "hb-preview-ext-tile-name", text: ext.shortName }),
        );
        grid.appendChild(tile);
      }
      dropdownMenu.appendChild(grid);
      return;
    }

    const list = el("div", { className: "hb-preview-ext-list" });
    for (const ext of visible) {
      const row = el(
        "button",
        {
          className: "hb-preview-ext-row",
          type: "button",
          title: `${ext.name} — click to ${ext.enabled ? "disable" : "enable"}`,
          dataset: { enabled: ext.enabled ? "true" : "false" },
          attrs: {
            role: "menuitemcheckbox",
            "aria-checked": ext.enabled ? "true" : "false",
          },
          on: {
            click: () => {
              ext.enabled = !ext.enabled;
              renderPreviewExtensions(getCurrentSettings());
            },
          },
        },
        el(
          "span",
          { className: "hb-preview-ext-icon" },
          createMonogramIcon(ext.monogram, ext.hue, 16),
        ),
        el("span", { className: "hb-preview-ext-name", text: ext.name }),
        el("span", { className: "hb-preview-ext-switch", attrs: { "aria-hidden": "true" } }),
      );
      list.appendChild(row);
    }
    dropdownMenu.appendChild(list);
  };

  const openPreviewExtensions = (pin = false) => {
    clearExtHoverCloseTimer();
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

    renderPreviewExtensions(getCurrentSettings());
    dropdownMenu.hidden = false;
    syncMenuToggleBtn();
    syncCtxToggleBtn(getCurrentSettings());
    syncPreviewMenuOpenAttr();
    requestAnimationFrame(() => {
      positionPreviewExtensionsMenu();
    });
  };

  const openPreviewContextMenu = (clickX: number | null, pin = false) => {
    closePreviewMenu(false);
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

  for (const node of previewNodes) {
    if (node.type === "folder") {
      const childCount =
        node.children && node.children.length > 0
          ? node.children.filter((c) => c.type !== "separator").length
          : 4;
      const badge = el("span", {
        className: "hb-folder-badge",
        text: String(childCount),
      });
      folderBadges.push(badge);

      const folderBtn = el(
        "button",
        {
          className: "hb-item",
          type: "button",
          dataset: { kind: "folder", menuOpen: "false" },
          title: `Click to preview "${node.title}" dropdown & L2 shadow`,
          attrs: { "aria-haspopup": "menu", "aria-expanded": "false" },
        },
        el("span", { className: "hb-item-icon", dataset: { folder: "true" } }, makeFolderSvg()),
        el("span", { className: "hb-item-label", text: node.title || "Folder" }),
        badge,
      );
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
          title: node.url ? `${node.title}\n${node.url}` : node.title,
          on: {
            click: () => {
              if (!menuPinned && !ctxPinned && !extPinned) closePreviewMenu(true);
            },
          },
        },
        createPreviewFavicon(node),
        el("span", { className: "hb-item-label", text: node.title || "Bookmark" }),
      );
      itemsTrack.appendChild(bmBtn);
    }
  }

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
    if (path.includes(shadowHost) || path.includes(menuToggleBtn) || path.includes(ctxToggleBtn)) {
      return;
    }
    closePreviewMenu(true);
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || openMenuKind === "none") return;
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.classList.contains("sidebar-search")) {
      return;
    }
    ev.preventDefault();
    closePreviewMenu(true);
  });

  // Backdrop Switcher radiogroup (4 CSS-only options, zero purple)
  const backdropOpts: ReadonlyArray<readonly [PreviewBackdrop, string]> = [
    ["light", "Light Page"],
    ["dark", "Dark Page"],
    ["mesh", "Soft Mesh"],
    ["paper", "Warm Paper"],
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
    const btn = el("button", {
      className: "backdrop-btn",
      type: "button",
      text: label,
      attrs: {
        role: "radio",
        "aria-checked": selected ? "true" : "false",
        tabindex: selected ? "0" : "-1",
      },
      on: { click: () => setBackdrop(id) },
    });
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
      collapseBtn.textContent = "Collapse";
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
            collapseBtn.textContent = "Collapse";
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
    "Menu",
  );
  syncMenuToggleBtn = () => {
    menuToggleBtn.setAttribute(
      "aria-pressed",
      openMenuKind === "folder" && menuPinned ? "true" : "false",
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
            collapseBtn.textContent = "Collapse";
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
    "Right-Click",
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
    "Test Reveal",
  );

  const collapseBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Collapse",
    attrs: { "aria-expanded": "true", "aria-controls": "hb-preview-stage" },
    on: {
      click: () => {
        collapsed = !collapsed;
        stageWrap.hidden = collapsed;
        previewCard.dataset.collapsed = collapsed ? "true" : "false";
        collapseBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
        collapseBtn.textContent = collapsed ? "Expand" : "Collapse";
        if (collapsed) closePreviewMenu(true);
      },
    },
  });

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
        { className: "preview-meta" },
        el("span", { className: "preview-live-dot" }),
        summaryEl,
      ),
      el(
        "div",
        { className: "preview-controls" },
        backdropGroup,
        menuToggleBtn,
        ctxToggleBtn,
        testRevealBtn,
        collapseBtn,
      ),
    ),
    stageWrap,
  );
  syncPreviewMenuOpenAttr = () => {
    const isOpen = openMenuKind !== "none" && !dropdownMenu.hidden;
    previewCard.dataset.menuOpen = isOpen ? "true" : "false";
    previewCard.dataset.menuKind = isOpen ? openMenuKind : "none";
  };

  const update = (s: Settings) => {
    const surfaceTokens = resolveEffectiveSurfaceTokens(s, getBrowserTheme(), getPrefersDark());
    const isDarkBar = surfaceTokens
      ? surfaceTokens.isDark
      : s.themeMode === "dark" || (s.themeMode === "auto" && getPrefersDark());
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

    // Exact CSS custom property parity with HoverBarUI.applyAppearance()
    const bgAlpha = Math.max(0.55, Math.min(0.98, s.glassOpacityPct / 100));
    const menuAlpha = Math.min(0.98, Math.round((bgAlpha + 0.07) * 100) / 100);
    const fontSize = s.fontSizePx;
    const lineHeight = fontSize + 4;
    const subFontSize = Math.max(10, fontSize - 2);

    previewRoot.style.setProperty("--hb-blur", `${s.glassBlurPx}px`);
    previewRoot.style.setProperty("--hb-bg-alpha", String(bgAlpha));
    previewRoot.style.setProperty("--hb-menu-alpha", String(menuAlpha));
    previewRoot.style.setProperty("--hb-radius", `${s.cornerRadiusPx}px`);
    previewRoot.style.setProperty("--hb-border-w", s.showHairlineBorder ? "1px" : "0px");
    previewRoot.style.setProperty("--hb-height", `${s.barHeightPx}px`);
    previewRoot.style.setProperty("--hb-bar-max-w-pct", `${s.barMaxWidthPct}%`);
    previewRoot.style.setProperty("--hb-bar-pad-x", `${s.barPaddingXPx}px`);
    previewRoot.style.setProperty("--hb-font-size", `${fontSize}px`);
    previewRoot.style.setProperty("--hb-line-height", `${lineHeight}px`);
    previewRoot.style.setProperty("--hb-font-size-sub", `${subFontSize}px`);
    previewRoot.style.setProperty("--hb-icon-size", `${s.iconSizePx}px`);
    previewRoot.style.setProperty("--hb-item-pad-x", `${s.itemPaddingXPx}px`);
    previewRoot.style.setProperty("--hb-item-gap", `${s.itemGapPx}px`);
    previewRoot.style.setProperty("--hb-item-max-w-setting", `${s.itemMaxWidthPx}px`);
    previewRoot.style.setProperty("--hb-anim", `${s.animationMs}ms`);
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

    const activeTexture =
      s.visualStyle !== "high-contrast" && s.surfaceTexture !== "smooth"
        ? `${TEXTURE_STAGE_LABELS[s.surfaceTexture]} · `
        : "";
    stageTagEl.textContent = `${activeTexture}${DEPTH_STAGE_LABELS[s.depth3d]} · ${MOTION_STAGE_LABELS[s.motionStyle]}`;

    const activeThemePreset =
      s.themeSurfaceMode === "preset" ? BROWSER_THEME_PRESET_MAP.get(s.themePresetId) : undefined;
    const themeTag =
      s.visualStyle === "high-contrast"
        ? SHADOW_LABELS[s.shadowPreset]
        : activeThemePreset
          ? activeThemePreset.name
          : s.themeSurfaceMode === "custom"
            ? `Custom ${sanitizeAccentHex(s.customBarHex, DEFAULT_SETTINGS.customBarHex)}`
            : SHADOW_LABELS[s.shadowPreset];
    summaryEl.textContent = `Live Preview · ${LAYOUT_LABELS[s.barLayout]} · ${STYLE_LABELS[s.visualStyle]} · ${themeTag}`;
  };

  return { cardEl: previewCard, update, replayReveal };
}

async function initOptions(): Promise<void> {
  const app = document.getElementById("app");
  if (!app) return;

  const statusEl = el("div", {
    className: "status",
    attrs: { role: "status", "aria-live": "polite", hidden: "" },
  });
  document.body.appendChild(statusEl);
  let statusTimer: number | null = null;
  const flash = (msg: string) => {
    statusEl.textContent = msg;
    statusEl.hidden = false;
    if (statusTimer !== null) window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => {
      statusEl.hidden = true;
    }, 2200);
  };

  let settings: Settings;
  let initState: InitStatePayload;
  let folders: FolderSummary[];
  let currentBrowserTheme: BrowserThemeColors | null = null;
  let confirmResetPending = false;
  let confirmResetTimer: number | null = null;
  let folderFilterText = "";
  let wsSelectedOnly = false;
  let patchQueue: Promise<void> = Promise.resolve();
  let controlCounter = 0;
  let localWriteInFlight = 0;
  let lastLocalSettingsJson = "";

  const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
  const reducedMotionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");

  const runLocalSave = async <T>(fn: () => Promise<T>): Promise<T> => {
    localWriteInFlight++;
    try {
      return await fn();
    } finally {
      window.setTimeout(() => {
        localWriteInFlight = Math.max(0, localWriteInFlight - 1);
      }, 250);
    }
  };

  try {
    const settingsRes = await sendBg<SettingsWithZoom>({ type: "GET_SETTINGS" });
    settings = sanitizeSettings(settingsRes.settings);
    initState = await sendBg<InitStatePayload>({ type: "GET_INIT_STATE", pageUrl: "" });
    currentBrowserTheme = settingsRes.browserTheme ?? initState.browserTheme ?? null;
    folders = await sendBg<FolderSummary[]>({ type: "GET_ALL_FOLDERS" });
  } catch (err) {
    app.appendChild(
      el("div", {
        className: "card",
        text:
          err instanceof Error
            ? `Could not load settings: ${err.message}`
            : "Failed to load settings.",
      }),
    );
    return;
  }

  // Sync the Options UI's own accent tokens so the page reflects the user's chosen accent live
  const syncPageAccent = (s: Settings) => {
    const tokens = deriveAccentTokens(s.accentPreset, s.accentCustomHex, darkMedia.matches);
    applyAccentTokensToElement(document.documentElement, tokens, "--");
  };
  syncPageAccent(settings);

  // Zero-teardown sync registries
  const syncControlFns: Array<(s: Settings, force: boolean) => void> = [];
  const searchableRows: SearchableRow[] = [];
  const searchableCards: SearchableCardMeta[] = [];

  const preview = createLivePreview(
    initState.items,
    () => darkMedia.matches,
    () => reducedMotionMedia.matches,
    () => settings,
    () => currentBrowserTheme,
  );

  let syncAllControls = (_s: Settings, _force = false) => {};
  let syncSizePresetChips = (_s: Settings) => {};
  let refreshExtensionPermissionState = async () => {};
  let focusExtensionsSection = (_animate = true) => {};

  // Serialize patches so rapid interactions never clobber each other
  const patch = (partial: Partial<Settings>, toastMsg = "Saved"): Promise<void> => {
    settings = sanitizeSettings({ ...settings, ...partial });
    syncAllControls(settings, false);

    patchQueue = patchQueue
      .then(async () => {
        settings = sanitizeSettings(
          await runLocalSave(() => sendBg<Settings>({ type: "UPDATE_SETTINGS", patch: partial })),
        );
        lastLocalSettingsJson = JSON.stringify(settings);
        syncAllControls(settings, false);
        flash(toastMsg);
      })
      .catch((err) => {
        flash(err instanceof Error ? err.message : "Could not save settings");
      });
    return patchQueue;
  };

  // Sync UI if settings or browser theme are changed externally without tearing down focus/scroll
  chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
    if (sender.id !== chrome.runtime.id || !msg || typeof msg !== "object") return;
    const push = msg as BgPushEvent;
    if (push.type === "SETTINGS_UPDATED") {
      const next = sanitizeSettings(push.settings);
      const nextJson = JSON.stringify(next);
      if (localWriteInFlight > 0 || nextJson === lastLocalSettingsJson) {
        settings = next;
        return;
      }
      settings = next;
      syncAllControls(settings, false);
    } else if (push.type === "BROWSER_THEME_UPDATED") {
      currentBrowserTheme = push.theme ?? null;
      syncAllControls(settings, false);
    } else if (push.type === "EXTENSIONS_UPDATED") {
      void refreshExtensionPermissionState();
    }
  });

  darkMedia.addEventListener("change", () => {
    syncPageAccent(settings);
    preview.update(settings);
    syncAllControls(settings, false);
  });

  reducedMotionMedia.addEventListener("change", () => {
    syncAllControls(settings, false);
  });

  // ============================================================================
  // 1. Sidebar Shell (Brand, Search, 6 Tabs with Live Badges, Playground Footer)
  // ============================================================================
  const initialHash = window.location.hash.replace(/^#/, "");
  let activeTab: TabId =
    initialHash === "extensions" ? "bookmarks" : isTabId(initialHash) ? initialHash : "appearance";

  const wsTabBadge = el("span", {
    className: "tab-badge",
    text: `${settings.workspaceFolderIds.length}/${MAX_WORKSPACES}`,
  });
  const sitesTabBadge = el("span", {
    className: "tab-badge",
    text: String(Object.keys(settings.siteRules).length),
  });

  const tabDefinitions: ReadonlyArray<{ id: TabId; label: string; badge?: HTMLElement }> = [
    { id: "appearance", label: "Appearance & Shadows" },
    { id: "behavior", label: "Behavior & Triggers" },
    { id: "bookmarks", label: "Bookmarks & Actions" },
    { id: "workspaces", label: "Workspaces & Folders", badge: wsTabBadge },
    { id: "sites", label: "Per-Site Rules", badge: sitesTabBadge },
    { id: "backup", label: "Backup & Shortcuts" },
  ];

  const tabButtons = new Map<TabId, HTMLButtonElement>();
  const tabPanels = new Map<TabId, HTMLElement>();

  const searchInput = el("input", {
    className: "sidebar-search",
    type: "search",
    attrs: {
      placeholder: "Filter settings…",
      "aria-label": "Filter settings",
      autocomplete: "off",
    },
  }) as HTMLInputElement;

  const searchWrap = el(
    "div",
    { className: "sidebar-search-wrap", dataset: { hasValue: "false" } },
    el(
      "span",
      { className: "sidebar-search-icon" },
      svgIcon(
        [
          { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
          { tag: "line", attrs: { x1: "20", y1: "20", x2: "16.65", y2: "16.65" } },
        ],
        14,
      ),
    ),
    searchInput,
    el("span", { className: "sidebar-search-kbd", text: "/", attrs: { "aria-hidden": "true" } }),
  );

  const tabIndicator = el("span", {
    className: "tab-indicator",
    attrs: { "aria-hidden": "true" },
  });

  const tabList = el(
    "div",
    {
      className: "tab-list",
      attrs: { role: "tablist", "aria-label": "Settings categories" },
    },
    tabIndicator,
  );

  let tabInstantRaf: number | null = null;

  const positionTabIndicator = (instant = false) => {
    const activeBtn = tabButtons.get(activeTab);
    if (!activeBtn) return;
    const x = activeBtn.offsetLeft;
    const y = activeBtn.offsetTop;
    const w = activeBtn.offsetWidth;
    const h = activeBtn.offsetHeight;
    if (w <= 0 || h <= 0) return;
    if (tabInstantRaf !== null) {
      cancelAnimationFrame(tabInstantRaf);
      tabInstantRaf = null;
    }
    if (instant) {
      tabIndicator.dataset.instant = "true";
    } else {
      delete tabIndicator.dataset.instant;
    }
    tabIndicator.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    tabIndicator.style.width = `${w}px`;
    tabIndicator.style.height = `${h}px`;
    tabList.dataset.indicatorReady = "true";
    if (instant) {
      tabInstantRaf = requestAnimationFrame(() => {
        tabInstantRaf = requestAnimationFrame(() => {
          tabInstantRaf = null;
          delete tabIndicator.dataset.instant;
        });
      });
    }
  };

  if (typeof ResizeObserver === "function") {
    const tabResizeObserver = new ResizeObserver(() => {
      positionTabIndicator(true);
    });
    tabResizeObserver.observe(tabList);
  }

  const setActiveTab = (tabId: TabId, updateHash = true, animate = true) => {
    const prevTab = activeTab;
    const prevIdx = TAB_ORDER.indexOf(prevTab);
    const nextIdx = TAB_ORDER.indexOf(tabId);
    activeTab = tabId;
    for (const [id, btn] of tabButtons) {
      const selected = id === tabId;
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
    }
    const shouldAnimatePanel =
      animate && prevTab !== tabId && !reducedMotionMedia.matches && settings.motionStyle !== "off";
    for (const [id, panel] of tabPanels) {
      const isTarget = id === tabId;
      panel.hidden = !isTarget;
      panel.classList.remove("opt-panel-in");
      if (isTarget && shouldAnimatePanel) {
        panel.dataset.enterDir = nextIdx >= prevIdx ? "down" : "up";
        panel.classList.add("opt-panel-in");
      } else {
        delete panel.dataset.enterDir;
      }
    }
    positionTabIndicator(!animate);
    if (updateHash && window.location.hash !== `#${tabId}`) {
      window.history.replaceState(null, "", `#${tabId}`);
    }
  };

  window.addEventListener("hashchange", () => {
    const hash = window.location.hash.replace(/^#/, "");
    if (hash === "extensions") {
      focusExtensionsSection(true);
    } else if (isTabId(hash) && hash !== activeTab) {
      setActiveTab(hash, false, true);
    }
  });

  for (const def of tabDefinitions) {
    const selected = def.id === activeTab;
    const btn = el(
      "button",
      {
        className: "tab-btn",
        id: `tab-${def.id}`,
        type: "button",
        attrs: {
          role: "tab",
          "aria-selected": selected ? "true" : "false",
          "aria-controls": `panel-${def.id}`,
          tabindex: selected ? "0" : "-1",
        },
        on: {
          click: () => {
            if (searchInput.value.trim()) {
              searchInput.value = "";
              applySettingsFilter("");
            }
            setActiveTab(def.id, true, true);
          },
        },
      },
      el("span", { className: "tab-btn-icon" }, makeTabIcon(def.id)),
      el("span", { className: "tab-btn-label", text: def.label }),
      def.badge ?? null,
    );

    btn.addEventListener("keydown", (ev) => {
      const idx = TAB_ORDER.indexOf(def.id);
      let nextIdx = -1;
      if (ev.key === "ArrowDown" || ev.key === "ArrowRight") {
        nextIdx = (idx + 1) % TAB_ORDER.length;
      } else if (ev.key === "ArrowUp" || ev.key === "ArrowLeft") {
        nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = TAB_ORDER.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextId = TAB_ORDER[nextIdx];
        if (nextId) {
          if (searchInput.value.trim()) {
            searchInput.value = "";
            applySettingsFilter("");
          }
          setActiveTab(nextId, true, true);
          tabButtons.get(nextId)?.focus();
        }
      }
    });

    tabButtons.set(def.id, btn);
    tabList.appendChild(btn);
  }

  const sidebar = el(
    "aside",
    { className: "sidebar", attrs: { "aria-label": "Settings navigation" } },
    el(
      "header",
      { className: "brand-head" },
      el(
        "div",
        { className: "brand-title-row" },
        el("h1", { text: "Hover Bar" }),
        el("span", {
          className: "version-chip",
          text: `v${chrome.runtime.getManifest().version}`,
        }),
      ),
      el("p", { className: "brand-sub", text: "OnHover Bookmarks Bar" }),
      el(
        "span",
        { className: "pill" },
        el("span", { className: "pill-dot", attrs: { "aria-hidden": "true" } }),
        initState.wasmActive ? "Rust/WASM Background Engine Active" : "TS Fallback Engine Active",
      ),
    ),
    searchWrap,
    tabList,
    el(
      "div",
      { className: "sidebar-footer" },
      el("p", {
        className: "sidebar-hint",
        text: "Press Ctrl+Shift+B (Cmd+Shift+B on Mac) to hide Chrome's native bar.",
      }),
      el(
        "button",
        {
          className: "btn btn-playground",
          type: "button",
          on: {
            click: () => {
              void sendBg<boolean>({ type: "OPEN_WELCOME" }).catch(() => {
                flash("Could not open Playground");
              });
            },
          },
        },
        "Open Playground",
      ),
    ),
  );

  // ============================================================================
  // 2. Reusable Zero-Teardown Control Builders
  // ============================================================================
  const registerCard = (panelId: TabId, cardEl: HTMLElement, staticKeywords = "") => {
    searchableCards.push({ panelId, cardEl, staticKeywords: staticKeywords.toLowerCase() });
  };

  const makeSelectRow = <K extends keyof Settings>(
    panelId: TabId,
    cardEl: HTMLElement,
    label: string,
    desc: string,
    key: K,
    options: ReadonlyArray<readonly [string, string]>,
    opts?: { keywords?: string; isDimmed?: (s: Settings) => boolean },
  ) => {
    const id = `hb-opt-${++controlCounter}`;
    const select = el("select", { id }) as HTMLSelectElement;
    for (const [val, text] of options) {
      select.appendChild(el("option", { text, attrs: { value: val } }));
    }
    select.value = String(settings[key]);
    select.addEventListener("change", () => {
      void patch({ [key]: select.value } as Partial<Settings>);
    });

    const labelEl = el("label", { className: "row-label", text: label, attrs: { for: id } });
    const descEl = el("span", { className: "row-desc", text: desc });
    const rowEl = el(
      "div",
      { className: "row" },
      el("div", { className: "row-info" }, labelEl, descEl),
      select,
    );

    syncControlFns.push((s, force) => {
      if (force || document.activeElement !== select) {
        select.value = String(s[key]);
      }
      if (opts?.isDimmed) {
        rowEl.dataset.dimmed = opts.isDimmed(s) ? "true" : "false";
      }
    });

    searchableRows.push({
      panelId,
      cardEl,
      rowEl,
      labelEl,
      originalLabel: label,
      descEl,
      originalDesc: desc,
      keywords:
        `${label} ${desc} ${options.map((o) => o[1]).join(" ")} ${opts?.keywords ?? ""}`.toLowerCase(),
    });

    return rowEl;
  };

  const makeSegmentedRow = <K extends keyof Settings>(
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
    },
  ) => {
    const labelId = `hb-seg-label-${++controlCounter}`;
    const labelEl = el("span", { id: labelId, className: "row-label", text: label });
    const initialDesc = opts?.dynamicDesc ? opts.dynamicDesc(settings) : desc;
    const descEl = el("span", { className: "row-desc", text: initialDesc });

    const track = el("div", {
      className: "seg-track",
      attrs: { role: "radiogroup", "aria-labelledby": labelId },
    });

    const optBtns = new Map<string, HTMLButtonElement>();
    const selectOption = (val: Settings[K] & string) => {
      void patch({ [key]: val } as Partial<Settings>);
      opts?.onSelect?.(val);
    };

    for (let i = 0; i < options.length; i++) {
      const opt = options[i];
      if (!opt) continue;
      const [val, text] = opt;
      const selected = String(settings[key]) === val;
      const btn = el("button", {
        className: "seg-option",
        type: "button",
        text,
        attrs: {
          role: "radio",
          "aria-checked": selected ? "true" : "false",
          tabindex: selected ? "0" : "-1",
        },
        on: {
          click: () => selectOption(val),
        },
      });

      btn.addEventListener("keydown", (ev) => {
        let nextIdx = -1;
        if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
          nextIdx = (i + 1) % options.length;
        } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
          nextIdx = (i - 1 + options.length) % options.length;
        } else if (ev.key === "Home") {
          nextIdx = 0;
        } else if (ev.key === "End") {
          nextIdx = options.length - 1;
        }
        if (nextIdx >= 0) {
          ev.preventDefault();
          const nextOpt = options[nextIdx];
          if (nextOpt) {
            selectOption(nextOpt[0]);
            optBtns.get(nextOpt[0])?.focus();
          }
        }
      });

      optBtns.set(val, btn);
      track.appendChild(btn);
    }

    const rowEl = el(
      "div",
      { className: "row" },
      el("div", { className: "row-info" }, labelEl, descEl),
      track,
    );

    const searchEntry: SearchableRow = {
      panelId,
      cardEl,
      rowEl,
      labelEl,
      originalLabel: label,
      descEl,
      originalDesc: initialDesc,
      keywords:
        `${label} ${desc} ${options.map((o) => o[1]).join(" ")} ${opts?.keywords ?? ""}`.toLowerCase(),
    };
    searchableRows.push(searchEntry);

    syncControlFns.push((s) => {
      const curVal = String(s[key]);
      let anyChecked = false;
      for (const [val, btn] of optBtns) {
        const checked = curVal === val;
        if (checked) anyChecked = true;
        btn.setAttribute("aria-checked", checked ? "true" : "false");
        btn.tabIndex = checked ? 0 : -1;
      }
      if (!anyChecked) {
        const firstOpt = options[0];
        const firstBtn = firstOpt ? optBtns.get(firstOpt[0]) : undefined;
        if (firstBtn) firstBtn.tabIndex = 0;
      }
      if (opts?.isDimmed) {
        rowEl.dataset.dimmed = opts.isDimmed(s) ? "true" : "false";
      }
      if (opts?.dynamicDesc) {
        const nextDesc = opts.dynamicDesc(s);
        searchEntry.originalDesc = nextDesc;
        if (!searchInput.value.trim()) {
          descEl.textContent = nextDesc;
        }
      }
    });

    return rowEl;
  };

  const makeToggleRow = (
    panelId: TabId,
    cardEl: HTMLElement,
    label: string,
    desc: string,
    key: keyof Settings,
    opts?: {
      keywords?: string;
      isDimmed?: (s: Settings) => boolean;
      dynamicDesc?: (s: Settings) => string;
      icon?: SVGSVGElement;
    },
  ) => {
    const id = `hb-opt-${++controlCounter}`;
    const checkbox = el("input", {
      id,
      className: "switch",
      type: "checkbox",
      attrs: { role: "switch" },
    }) as HTMLInputElement;
    checkbox.checked = Boolean(settings[key]);
    checkbox.addEventListener("change", () => {
      void patch({ [key]: checkbox.checked } as Partial<Settings>);
    });

    const labelEl = el("span", { className: "row-label", text: label });
    const initialDesc = opts?.dynamicDesc ? opts.dynamicDesc(settings) : desc;
    const descEl = el("span", { className: "row-desc", text: initialDesc });
    const iconWell = opts?.icon
      ? el("span", { className: "row-icon-well", attrs: { "aria-hidden": "true" } }, opts.icon)
      : null;
    const rowEl = el(
      "label",
      { className: "row row-toggle", attrs: { for: id } },
      iconWell,
      el("div", { className: "row-info" }, labelEl, descEl),
      checkbox,
    );

    const searchEntry: SearchableRow = {
      panelId,
      cardEl,
      rowEl,
      labelEl,
      originalLabel: label,
      descEl,
      originalDesc: initialDesc,
      keywords: `${label} ${desc} ${opts?.keywords ?? ""}`.toLowerCase(),
    };
    searchableRows.push(searchEntry);

    syncControlFns.push((s, force) => {
      if (force || document.activeElement !== checkbox) {
        checkbox.checked = Boolean(s[key]);
      }
      if (opts?.isDimmed) {
        rowEl.dataset.dimmed = opts.isDimmed(s) ? "true" : "false";
      }
      if (opts?.dynamicDesc) {
        const nextDesc = opts.dynamicDesc(s);
        searchEntry.originalDesc = nextDesc;
        if (!searchInput.value.trim()) {
          descEl.textContent = nextDesc;
        }
      }
    });

    return rowEl;
  };

  const makeRangeRow = (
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
    },
  ) => {
    const id = `hb-opt-${++controlCounter}`;
    const toSlider = opts?.toSlider ?? ((v: number) => v);
    const fromSlider = opts?.fromSlider ?? ((v: number) => v);
    const formatValue = opts?.formatValue ?? ((v: number) => `${v}${unit}`);

    const currentSettingVal = Number(settings[key]);
    const input = el("input", {
      id,
      type: "range",
      attrs: {
        min: String(min),
        max: String(max),
        step: String(step),
        "aria-valuetext": formatValue(currentSettingVal),
      },
    }) as HTMLInputElement;
    input.value = String(toSlider(currentSettingVal));
    const valEl = el("span", { className: "range-val", text: formatValue(currentSettingVal) });

    // 60fps live preview scrubbing on `input` (zero RPC overhead while dragging!)
    input.addEventListener("input", () => {
      const mapped = fromSlider(Number(input.value));
      const formatted = formatValue(mapped);
      valEl.textContent = formatted;
      input.setAttribute("aria-valuetext", formatted);
      const draft: Settings = { ...settings, [key]: mapped };
      preview.update(draft);
      syncPresetCards(draft);
      syncSizePresetChips(draft);
    });

    // Commit persisted setting on `change`
    input.addEventListener("change", () => {
      const mapped = fromSlider(Number(input.value));
      void patch({ [key]: mapped } as Partial<Settings>);
    });

    const labelEl = el("label", { className: "row-label", text: label, attrs: { for: id } });
    const initialDesc = opts?.dynamicDesc ? opts.dynamicDesc(settings) : desc;
    const descEl = el("span", { className: "row-desc", text: initialDesc });
    const rowEl = el(
      "div",
      { className: "row" },
      el("div", { className: "row-info" }, labelEl, descEl),
      el("div", { className: "range-wrap" }, input, valEl),
    );

    const searchEntry: SearchableRow = {
      panelId,
      cardEl,
      rowEl,
      labelEl,
      originalLabel: label,
      descEl,
      originalDesc: initialDesc,
      keywords: `${label} ${desc} ${opts?.keywords ?? ""}`.toLowerCase(),
    };
    searchableRows.push(searchEntry);

    syncControlFns.push((s, force) => {
      const val = Number(s[key]);
      if (force || document.activeElement !== input) {
        input.value = String(toSlider(val));
      }
      const formatted = formatValue(val);
      valEl.textContent = formatted;
      input.setAttribute("aria-valuetext", formatted);
      if (opts?.isDimmed) {
        rowEl.dataset.dimmed = opts.isDimmed(s) ? "true" : "false";
      }
      if (opts?.dynamicDesc) {
        const nextDesc = opts.dynamicDesc(s);
        searchEntry.originalDesc = nextDesc;
        if (!searchInput.value.trim()) {
          descEl.textContent = nextDesc;
        }
      }
    });

    return rowEl;
  };

  // ============================================================================
  // 3. Tab Panel 1: Appearance & Shadows
  // ============================================================================
  const appearancePanel = el("section", {
    className: "tab-panel",
    id: "panel-appearance",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-appearance" },
  });
  tabPanels.set("appearance", appearancePanel);

  // 3A. 6 Curated 1-Click Tactile Visual Presets (3x2 Desktop Grid)
  const presetCardBtns = new Map<string, HTMLButtonElement>();
  const syncPresetCards = (s: Settings) => {
    let anyChecked = false;
    for (const preset of CURATED_VISUAL_PRESETS) {
      const btn = presetCardBtns.get(preset.id);
      if (!btn) continue;
      const active = matchesVisualPreset(s, preset);
      if (active) anyChecked = true;
      btn.setAttribute("aria-checked", active ? "true" : "false");
      btn.tabIndex = active ? 0 : -1;
    }
    if (!anyChecked) {
      const first = CURATED_VISUAL_PRESETS[0];
      const firstBtn = first ? presetCardBtns.get(first.id) : undefined;
      if (firstBtn) firstBtn.tabIndex = 0;
    }
  };

  const presetGrid = el("div", {
    className: "preset-grid",
    attrs: { role: "radiogroup", "aria-label": "Curated visual presets" },
  });

  for (let i = 0; i < CURATED_VISUAL_PRESETS.length; i++) {
    const preset = CURATED_VISUAL_PRESETS[i];
    if (!preset) continue;
    const thumb = el(
      "div",
      {
        className: "preset-thumb",
        dataset: { preset: preset.id },
        attrs: { "aria-hidden": "true" },
      },
      el(
        "div",
        { className: "preset-thumb-bar" },
        el("span", { className: "preset-thumb-dot" }),
        el("span", { className: "preset-thumb-pill" }),
        el("span", { className: "preset-thumb-dot" }),
        el("span", { className: "preset-thumb-pill" }),
        el("span", { className: "preset-thumb-dot" }),
      ),
    );

    const specText = `${DEPTH_STAGE_LABELS[preset.patch.depth3d]} · ${MOTION_STAGE_LABELS[preset.patch.motionStyle]}`;

    const btn = el(
      "button",
      {
        className: "preset-card",
        type: "button",
        attrs: { role: "radio", "aria-checked": "false", tabindex: i === 0 ? "0" : "-1" },
        on: {
          click: () => {
            void patch(preset.patch, `Applied "${preset.name}" preset`);
          },
        },
      },
      el("span", { className: "preset-check", attrs: { "aria-hidden": "true" } }, makeCheckSvg(11)),
      thumb,
      el("span", { className: "preset-name", text: preset.name }),
      el("span", { className: "preset-tag", text: preset.tagline }),
      el("span", { className: "preset-spec", text: specText }),
    );

    attachTactileTilt(btn, 3.0, () => reducedMotionMedia.matches || settings.motionStyle === "off");

    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % CURATED_VISUAL_PRESETS.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + CURATED_VISUAL_PRESETS.length) % CURATED_VISUAL_PRESETS.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = CURATED_VISUAL_PRESETS.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextPreset = CURATED_VISUAL_PRESETS[nextIdx];
        if (nextPreset) {
          void patch(nextPreset.patch, `Applied "${nextPreset.name}" preset`);
          presetCardBtns.get(nextPreset.id)?.focus();
        }
      }
    });

    presetCardBtns.set(preset.id, btn);
    presetGrid.appendChild(btn);
  }

  const presetsCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Curated Visual Presets" }),
      el("span", { className: "card-sub", text: "One-click polished looks" }),
    ),
    presetGrid,
  );
  registerCard(
    "appearance",
    presetsCard,
    `curated presets ${CURATED_VISUAL_PRESETS.map((p) => `${p.name} ${p.tagline} ${DEPTH_STAGE_LABELS[p.patch.depth3d]} ${MOTION_STAGE_LABELS[p.patch.motionStyle]}`).join(" ")}`,
  );
  syncControlFns.push((s) => syncPresetCards(s));
  appearancePanel.appendChild(presetsCard);

  // 3A-2. Match Browser Theme & Surface Material Card (v1.4 Studio)
  const themeMatchCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Match Browser Theme & Surface Material" }),
      el("span", { className: "card-sub", text: "Chrome swatches, eyedropper & procedural grain" }),
    ),
  );
  registerCard("appearance", themeMatchCard);

  // Row 1 — Browser Theme Matching Mode
  themeMatchCard.appendChild(
    makeSegmentedRow(
      "appearance",
      themeMatchCard,
      "Browser Theme Matching",
      "Blend the bar with your browser via auto Light/Dark, a curated theme swatch, or custom/eyedropper color.",
      "themeSurfaceMode",
      [
        ["auto", "Auto Light/Dark"],
        ["preset", "Theme Swatch"],
        ["custom", "Custom / Eyedropper"],
      ],
      {
        keywords:
          "browser theme matching auto light dark swatch preset custom eyedropper toolbar color",
        isDimmed: (s) => s.visualStyle === "high-contrast",
        dynamicDesc: (s) =>
          s.visualStyle === "high-contrast"
            ? "Overridden while High-Contrast visual style is active."
            : "Blend the bar with your browser via auto Light/Dark, a curated theme swatch, or custom/eyedropper color.",
      },
    ),
  );

  // Block 2 — 10 Curated Browser Theme Swatches (2x5 desktop / 2-col <=760px)
  const swatchBlockLabelId = `hb-theme-swatches-${++controlCounter}`;
  const swatchBlockLabel = el("span", {
    id: swatchBlockLabelId,
    className: "row-label",
    text: "Browser Theme Swatches",
  });
  const swatchBlockDesc = el("span", {
    className: "row-desc",
    text: "One-click Chrome & brushed aluminum palettes with paired procedural textures.",
  });
  const themeSwatchGrid = el("div", {
    className: "theme-swatch-grid",
    attrs: { role: "radiogroup", "aria-labelledby": swatchBlockLabelId },
  });
  const themeChipBtns = new Map<BrowserThemePresetId, HTMLButtonElement>();

  for (let i = 0; i < BROWSER_THEME_PRESETS.length; i++) {
    const swatch = BROWSER_THEME_PRESETS[i];
    if (!swatch) continue;

    const previewSwatch = el(
      "div",
      {
        className: "theme-chip-preview",
        dataset: { texture: swatch.surfaceTexture },
        attrs: { "aria-hidden": "true" },
      },
      el(
        "span",
        { className: "theme-chip-dots" },
        el("span", { className: "theme-chip-dot" }),
        el("span", { className: "theme-chip-dot-wide" }),
        el("span", { className: "theme-chip-dot" }),
      ),
      el("span", { className: "theme-chip-menu-lip" }),
    );

    const chipBtn = el(
      "button",
      {
        className: "theme-chip",
        type: "button",
        dataset: {
          themeId: swatch.id,
          texture: swatch.surfaceTexture,
          dark: swatch.isDark ? "true" : "false",
        },
        attrs: {
          role: "radio",
          "aria-checked": "false",
          tabindex: i === 0 ? "0" : "-1",
        },
        on: {
          click: () => {
            void patch(
              {
                themeSurfaceMode: "preset",
                themePresetId: swatch.id,
                surfaceTexture: swatch.surfaceTexture,
              },
              `Matched "${swatch.name}" theme`,
            );
          },
        },
      },
      el(
        "span",
        { className: "theme-chip-check", attrs: { "aria-hidden": "true" } },
        makeCheckSvg(10),
      ),
      previewSwatch,
      el("span", { className: "theme-chip-name", text: swatch.name }),
      el("span", { className: "theme-chip-tag", text: swatch.tagline }),
    );
    chipBtn.style.setProperty("--chip-bar", swatch.barHex);
    chipBtn.style.setProperty("--chip-menu", swatch.menuHex);

    chipBtn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % BROWSER_THEME_PRESETS.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + BROWSER_THEME_PRESETS.length) % BROWSER_THEME_PRESETS.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = BROWSER_THEME_PRESETS.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextSwatch = BROWSER_THEME_PRESETS[nextIdx];
        if (nextSwatch) {
          void patch(
            {
              themeSurfaceMode: "preset",
              themePresetId: nextSwatch.id,
              surfaceTexture: nextSwatch.surfaceTexture,
            },
            `Matched "${nextSwatch.name}" theme`,
          );
          themeChipBtns.get(nextSwatch.id)?.focus();
        }
      }
    });

    themeChipBtns.set(swatch.id, chipBtn);
    themeSwatchGrid.appendChild(chipBtn);
  }

  const swatchBlockRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, swatchBlockLabel, swatchBlockDesc),
    themeSwatchGrid,
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: themeMatchCard,
    rowEl: swatchBlockRow,
    labelEl: swatchBlockLabel,
    originalLabel: "Browser Theme Swatches",
    descEl: swatchBlockDesc,
    originalDesc: "One-click Chrome & brushed aluminum palettes with paired procedural textures.",
    keywords:
      `browser theme swatches palette ${BROWSER_THEME_PRESETS.map((p) => `${p.name} ${p.tagline} ${p.surfaceTexture}`).join(" ")}`.toLowerCase(),
  });
  syncControlFns.push((s) => {
    swatchBlockRow.dataset.dimmed = s.visualStyle === "high-contrast" ? "true" : "false";
    let anyChecked = false;
    for (const swatch of BROWSER_THEME_PRESETS) {
      const btn = themeChipBtns.get(swatch.id);
      if (!btn) continue;
      const checked = s.themeSurfaceMode === "preset" && s.themePresetId === swatch.id;
      if (checked) anyChecked = true;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    if (!anyChecked) {
      const first = BROWSER_THEME_PRESETS[0];
      const firstBtn = first ? themeChipBtns.get(first.id) : undefined;
      if (firstBtn) firstBtn.tabIndex = 0;
    }
  });
  themeMatchCard.appendChild(swatchBlockRow);

  // Block 3 — Toolbar Eyedropper, Chrome Theme manifest.json Importer & Custom Colors
  const barColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom bar base color picker" },
  }) as HTMLInputElement;
  barColorInput.value = sanitizeAccentHex(settings.customBarHex, DEFAULT_SETTINGS.customBarHex);

  const barColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom bar base color",
      dataset: { active: settings.themeSurfaceMode === "custom" ? "true" : "false" },
    },
    barColorInput,
  );

  const barHexInput = el("input", {
    className: "hex-input",
    type: "text",
    attrs: {
      maxlength: "7",
      spellcheck: "false",
      autocomplete: "off",
      placeholder: "#d2d6dc",
      "aria-label": "Custom bar base hex code",
    },
  }) as HTMLInputElement;
  barHexInput.value = sanitizeAccentHex(settings.customBarHex, DEFAULT_SETTINGS.customBarHex);

  const textColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom bar text color picker" },
  }) as HTMLInputElement;
  const textColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom text color",
      dataset: { active: settings.customTextHex ? "true" : "false" },
    },
    textColorInput,
  );
  const textAutoBtn = el("button", {
    className: "chip-toggle chip-toggle-sm",
    type: "button",
    text: "Auto",
    title: "Automatically compute WCAG AAA text contrast from bar color",
    attrs: { "aria-pressed": settings.customTextHex === "" ? "true" : "false" },
  });

  const surfaceContrastBadge = el("span", {
    className: "contrast-badge",
    attrs: { "aria-live": "polite" },
  });

  const menuColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom dropdown menu color picker" },
  }) as HTMLInputElement;
  const menuColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom dropdown menu color",
      dataset: { active: settings.customMenuHex ? "true" : "false" },
    },
    menuColorInput,
  );
  const menuAutoBtn = el("button", {
    className: "chip-toggle chip-toggle-sm",
    type: "button",
    text: "Auto",
    title: "Automatically derive elevated dropdown surface from bar color",
    attrs: { "aria-pressed": settings.customMenuHex === "" ? "true" : "false" },
  });

  const computePanelSurfaceTokens = (s: Settings) => {
    const resolved = resolveEffectiveSurfaceTokens(s, currentBrowserTheme, darkMedia.matches);
    if (resolved) return resolved;
    const fallbackDark = s.themeMode === "dark" || (s.themeMode === "auto" && darkMedia.matches);
    return deriveSurfaceThemeTokens(s.customBarHex, s.customMenuHex, s.customTextHex, fallbackDark);
  };

  const getEffectiveBaseBarHex = (s: Settings): string => {
    if (s.themeSurfaceMode === "preset") {
      const preset = BROWSER_THEME_PRESET_MAP.get(s.themePresetId);
      if (preset) return preset.barHex;
    }
    return sanitizeAccentHex(s.customBarHex, DEFAULT_SETTINGS.customBarHex);
  };

  const syncSurfaceColorIndicators = (s: Settings, force = false) => {
    const tokens = computePanelSurfaceTokens(s);
    const barHex = getEffectiveBaseBarHex(s);
    const customText = sanitizeOptionalHex(s.customTextHex);
    const customMenu = sanitizeOptionalHex(s.customMenuHex);

    barColorWell.dataset.active = s.themeSurfaceMode === "custom" ? "true" : "false";
    if (force || document.activeElement !== barColorInput) {
      barColorInput.value = barHex;
    }
    if (force || document.activeElement !== barHexInput) {
      barHexInput.value = barHex;
    }

    const isTextAuto = customText === "";
    textAutoBtn.setAttribute("aria-pressed", isTextAuto ? "true" : "false");
    textColorWell.dataset.active = !isTextAuto ? "true" : "false";
    if (force || document.activeElement !== textColorInput) {
      textColorInput.value = isTextAuto ? tokens.text : customText;
    }

    const isMenuAuto = customMenu === "";
    menuAutoBtn.setAttribute("aria-pressed", isMenuAuto ? "true" : "false");
    menuColorWell.dataset.active = !isMenuAuto ? "true" : "false";
    if (force || document.activeElement !== menuColorInput) {
      menuColorInput.value = isMenuAuto ? tokens.menuBg : customMenu;
    }

    const ratio = tokens.barTextContrast;
    const grade = ratio >= 7.0 ? "AAA" : "AA";
    surfaceContrastBadge.textContent = tokens.textAutoAdjusted
      ? `${grade} ${ratio.toFixed(1)}:1 · Auto-adjusted`
      : `${grade} ${ratio.toFixed(1)}:1`;
    surfaceContrastBadge.title = `Bar text contrast: ${tokens.barTextContrast.toFixed(1)}:1 · Menu text contrast: ${tokens.menuTextContrast.toFixed(1)}:1${tokens.textAutoAdjusted ? " (custom text color auto-adjusted to meet WCAG contrast)" : ""}`;
  };

  // Button 1: Pick from Chrome Toolbar (Native EyeDropper with AbortController + fallback)
  let activeEyeDropperCtrl: AbortController | null = null;
  window.addEventListener("pagehide", () => {
    if (activeEyeDropperCtrl) {
      activeEyeDropperCtrl.abort();
      activeEyeDropperCtrl = null;
    }
  });

  const eyedropperBtn = el(
    "button",
    {
      className: "btn btn-primary",
      type: "button",
      title: isEyeDropperSupported()
        ? "Sample any color directly from Chrome's toolbar"
        : "Choose a custom toolbar color",
    },
    svgIcon(
      [
        {
          attrs: {
            d: "M19.5 4.5a2.12 2.12 0 0 0-3 0l-2.6 2.6-1.4-1.4-1.4 1.4 1.4 1.4-7.2 7.2a2 2 0 0 0-.5.9l-.8 3.4 3.4-.8a2 2 0 0 0 .9-.5l7.2-7.2 1.4 1.4 1.4-1.4-1.4-1.4 2.6-2.6a2.12 2.12 0 0 0 0-3z",
          },
        },
      ],
      14,
    ),
    "Pick from Chrome Toolbar",
  );

  eyedropperBtn.addEventListener("click", () => {
    if (!isEyeDropperSupported()) {
      barColorInput.click();
      return;
    }
    if (activeEyeDropperCtrl) return;
    const controller = new AbortController();
    activeEyeDropperCtrl = controller;
    eyedropperBtn.disabled = true;
    eyedropperBtn.setAttribute("aria-busy", "true");
    // Invoke synchronously inside the user-gesture click handler before any await
    const samplePromise = sampleScreenHex(controller.signal);
    void samplePromise
      .then((res) => {
        if (res.status === "ok") {
          void patch(
            {
              themeSurfaceMode: "custom",
              customBarHex: res.hex,
              customMenuHex: "",
              customTextHex: "",
            },
            `Sampled toolbar color ${res.hex}`,
          );
        } else if (res.status === "error" || res.status === "unsupported") {
          flash("Color picker unavailable");
        }
        // On status === "aborted", restore silently without an error toast
      })
      .finally(() => {
        if (activeEyeDropperCtrl === controller) {
          activeEyeDropperCtrl = null;
        }
        eyedropperBtn.disabled = false;
        eyedropperBtn.removeAttribute("aria-busy");
      });
  });

  // Button 2: Import Chrome Theme… (local-only manifest.json parser)
  const themeImportInput = el("input", {
    type: "file",
    attrs: { accept: ".json,application/json", hidden: "" },
  }) as HTMLInputElement;

  themeImportInput.addEventListener("change", async () => {
    const file = themeImportInput.files?.[0];
    themeImportInput.value = "";
    if (!file) return;
    if (file.size > MAX_THEME_IMPORT_BYTES) {
      flash("Theme file exceeds the 256 KB size limit.");
      return;
    }
    try {
      const text = await file.text();
      const res = parseChromeThemeManifest(text);
      if ("error" in res) {
        flash(res.error);
        return;
      }
      const toastMsg =
        res.warnings.length > 0
          ? `Imported "${res.name}" (${res.barHex}) — ${res.warnings[0]}`
          : `Imported "${res.name}" (${res.barHex})`;
      void patch(
        {
          themeSurfaceMode: "custom",
          customBarHex: res.barHex,
          customMenuHex: res.menuHex,
          customTextHex: res.textHex,
          surfaceTexture: res.suggestedTexture,
        },
        toastMsg,
      );
    } catch {
      flash("Could not read theme manifest.json file.");
    }
  });

  const importThemeBtn = el(
    "button",
    {
      className: "btn",
      type: "button",
      title: "Import colors from a Chrome theme manifest.json file (parsed 100% locally)",
      on: { click: () => themeImportInput.click() },
    },
    svgIcon(
      [
        { attrs: { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" } },
        { tag: "polyline", attrs: { points: "17 8 12 3 7 8" } },
        { tag: "line", attrs: { x1: "12", y1: "3", x2: "12", y2: "15" } },
      ],
      14,
    ),
    "Import Chrome Theme…",
  );

  // Live 60fps scrubbing & persistence for Bar Base, Text, and Dropdown colors
  barColorInput.addEventListener("input", () => {
    const hex = sanitizeAccentHex(barColorInput.value, DEFAULT_SETTINGS.customBarHex);
    barHexInput.value = hex;
    const draft: Settings = { ...settings, themeSurfaceMode: "custom", customBarHex: hex };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  barColorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(barColorInput.value, DEFAULT_SETTINGS.customBarHex);
    void patch({ themeSurfaceMode: "custom", customBarHex: hex }, "Custom bar color saved");
  });

  const commitBarHex = () => {
    const raw = barHexInput.value.trim();
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    const valid = sanitizeAccentHex(withHash, "");
    if (!valid) {
      barHexInput.value = sanitizeAccentHex(settings.customBarHex, DEFAULT_SETTINGS.customBarHex);
      flash("Enter a valid hex color (e.g., #d2d6dc)");
      return;
    }
    barHexInput.value = valid;
    barColorInput.value = valid;
    void patch({ themeSurfaceMode: "custom", customBarHex: valid }, "Custom bar color saved");
  };
  barHexInput.addEventListener("input", () => {
    const raw = barHexInput.value.trim();
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    const valid = sanitizeAccentHex(withHash, "");
    if (valid) {
      barColorInput.value = valid;
      const draft: Settings = { ...settings, themeSurfaceMode: "custom", customBarHex: valid };
      preview.update(draft);
      syncSurfaceColorIndicators(draft, false);
    }
  });
  barHexInput.addEventListener("change", commitBarHex);
  barHexInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      commitBarHex();
    }
  });

  textAutoBtn.addEventListener("click", () => {
    const baseBarHex = getEffectiveBaseBarHex(settings);
    if (settings.customTextHex === "") {
      const derivedText = computePanelSurfaceTokens(settings).text;
      void patch(
        { themeSurfaceMode: "custom", customBarHex: baseBarHex, customTextHex: derivedText },
        "Switched to custom text color",
      );
    } else {
      void patch(
        { themeSurfaceMode: "custom", customBarHex: baseBarHex, customTextHex: "" },
        "Text color set to Auto",
      );
    }
  });
  textColorInput.addEventListener("input", () => {
    const hex = sanitizeAccentHex(textColorInput.value, "#1f1f1f");
    const baseBarHex = getEffectiveBaseBarHex(settings);
    const draft: Settings = {
      ...settings,
      themeSurfaceMode: "custom",
      customBarHex: baseBarHex,
      customTextHex: hex,
    };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  textColorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(textColorInput.value, "#1f1f1f");
    const baseBarHex = getEffectiveBaseBarHex(settings);
    void patch(
      { themeSurfaceMode: "custom", customBarHex: baseBarHex, customTextHex: hex },
      "Custom text color saved",
    );
  });

  menuAutoBtn.addEventListener("click", () => {
    const baseBarHex = getEffectiveBaseBarHex(settings);
    if (settings.customMenuHex === "") {
      const derivedMenu = computePanelSurfaceTokens(settings).menuBg;
      void patch(
        { themeSurfaceMode: "custom", customBarHex: baseBarHex, customMenuHex: derivedMenu },
        "Switched to custom dropdown color",
      );
    } else {
      void patch(
        { themeSurfaceMode: "custom", customBarHex: baseBarHex, customMenuHex: "" },
        "Dropdown color set to Auto",
      );
    }
  });
  menuColorInput.addEventListener("input", () => {
    const hex = sanitizeAccentHex(menuColorInput.value, "#ffffff");
    const baseBarHex = getEffectiveBaseBarHex(settings);
    const draft: Settings = {
      ...settings,
      themeSurfaceMode: "custom",
      customBarHex: baseBarHex,
      customMenuHex: hex,
    };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  menuColorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(menuColorInput.value, "#ffffff");
    const baseBarHex = getEffectiveBaseBarHex(settings);
    void patch(
      { themeSurfaceMode: "custom", customBarHex: baseBarHex, customMenuHex: hex },
      "Custom dropdown color saved",
    );
  });

  const menuColorField = el(
    "div",
    { className: "theme-color-field" },
    el("span", { className: "theme-color-label", text: "Dropdown Color" }),
    el("div", { className: "theme-color-row" }, menuAutoBtn, menuColorWell),
  );

  const customThemePanel = el(
    "div",
    { className: "theme-custom-panel" },
    el(
      "div",
      { className: "theme-custom-actions" },
      eyedropperBtn,
      importThemeBtn,
      themeImportInput,
    ),
    el(
      "div",
      { className: "theme-color-grid" },
      el(
        "div",
        { className: "theme-color-field" },
        el("span", { className: "theme-color-label", text: "Bar Base Color" }),
        el("div", { className: "theme-color-row" }, barColorWell, barHexInput),
      ),
      el(
        "div",
        { className: "theme-color-field" },
        el("span", { className: "theme-color-label", text: "Text Color" }),
        el(
          "div",
          { className: "theme-color-row" },
          textAutoBtn,
          textColorWell,
          surfaceContrastBadge,
        ),
      ),
      menuColorField,
    ),
  );

  const customBlockLabel = el("span", {
    className: "row-label",
    text: "Toolbar Eyedropper, Chrome Theme Import & Custom Colors",
  });
  const customBlockDesc = el("span", {
    className: "row-desc",
    text: "Sample any pixel from Chrome's toolbar, import a Chrome theme manifest.json, or fine-tune bar, text, and dropdown colors.",
  });
  const customBlockRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, customBlockLabel, customBlockDesc),
    customThemePanel,
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: themeMatchCard,
    rowEl: customBlockRow,
    labelEl: customBlockLabel,
    originalLabel: "Toolbar Eyedropper, Chrome Theme Import & Custom Colors",
    descEl: customBlockDesc,
    originalDesc:
      "Sample any pixel from Chrome's toolbar, import a Chrome theme manifest.json, or fine-tune bar, text, and dropdown colors.",
    keywords:
      "eyedropper pick chrome toolbar color sampler import manifest.json custom bar hex text dropdown wcag contrast",
  });
  syncControlFns.push((s, force) => {
    customBlockRow.dataset.dimmed = s.visualStyle === "high-contrast" ? "true" : "false";
    menuColorField.dataset.dimmed = !s.matchDropdownTheme ? "true" : "false";
    syncSurfaceColorIndicators(s, force);
  });
  themeMatchCard.appendChild(customBlockRow);

  // Row 4 — Surface Material Texture
  themeMatchCard.appendChild(
    makeSegmentedRow(
      "appearance",
      themeMatchCard,
      "Surface Material Texture",
      "Layer a pure-CSS procedural finish such as brushed aluminum, anodized matte, carbon, or linen.",
      "surfaceTexture",
      [
        ["smooth", "Smooth"],
        ["brushed-metal", "Brushed Metal"],
        ["anodized", "Anodized"],
        ["carbon", "Carbon"],
        ["linen", "Linen"],
      ],
      {
        keywords:
          "surface material texture smooth brushed metal aluminum titanium anodized matte carbon fiber linen fabric grain",
        isDimmed: (s) => s.visualStyle === "high-contrast",
        dynamicDesc: (s) =>
          s.visualStyle === "high-contrast"
            ? "Disabled while High-Contrast visual style is active."
            : "Layer a pure-CSS procedural finish such as brushed aluminum, anodized matte, carbon, or linen.",
      },
    ),
  );

  // Row 5 — Match Dropdown Menus & Dialogs
  themeMatchCard.appendChild(
    makeToggleRow(
      "appearance",
      themeMatchCard,
      "Match Dropdown Menus & Dialogs",
      "Extend your matched browser theme palette to folder menus, search results, and dialogs.",
      "matchDropdownTheme",
      {
        keywords: "match dropdown menus dialogs folder popup theme surface",
        isDimmed: (s) =>
          s.visualStyle === "high-contrast" ||
          (s.themeSurfaceMode === "auto" && !currentBrowserTheme && s.surfaceTexture === "smooth"),
        dynamicDesc: (s) =>
          s.visualStyle === "high-contrast"
            ? "Overridden while High-Contrast visual style is active."
            : s.themeSurfaceMode === "auto" && !currentBrowserTheme && s.surfaceTexture === "smooth"
              ? "Applies when a Browser Theme swatch, custom color, or surface texture is active."
              : "Extend your matched browser theme palette and surface material to folder menus, search results, and dialogs.",
      },
    ),
  );

  appearancePanel.appendChild(themeMatchCard);

  // 3B. Layout, Surface & Shadows Card
  const surfaceCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Layout, Surface & Shadows" }),
      el("span", { className: "card-sub", text: "Geometry, material & 3D elevation" }),
    ),
  );
  registerCard("appearance", surfaceCard);
  surfaceCard.appendChild(
    makeSegmentedRow(
      "appearance",
      surfaceCard,
      "Bar Layout",
      "Attach flush to the top viewport edge or float as an inset pill dock.",
      "barLayout",
      [
        ["edge", "Edge"],
        ["floating", "Floating Pill"],
      ],
      { keywords: "dock pill inset edge floating layout" },
    ),
  );
  surfaceCard.appendChild(
    makeSelectRow(
      "appearance",
      surfaceCard,
      "Visual Style",
      "Opaque native chrome, frosted translucent glass, or high-contrast ink.",
      "visualStyle",
      [
        ["native", "Native"],
        ["glass", "Frosted Glass"],
        ["high-contrast", "High-Contrast"],
      ],
      { keywords: "material frosted blur opacity contrast" },
    ),
  );
  surfaceCard.appendChild(
    makeSegmentedRow(
      "appearance",
      surfaceCard,
      "Theme",
      "Follow system Light/Dark preference or lock to a specific theme.",
      "themeMode",
      [
        ["auto", "Auto"],
        ["light", "Light"],
        ["dark", "Dark"],
      ],
      {
        keywords: "color scheme dark mode light mode follow system",
        isDimmed: (s) => s.themeSurfaceMode !== "auto",
        dynamicDesc: (s) =>
          s.themeSurfaceMode !== "auto"
            ? "Polarity is driven automatically by your selected Browser Theme swatch or custom color."
            : "Follow system Light/Dark preference or lock to a specific theme.",
      },
    ),
  );
  surfaceCard.appendChild(
    makeSelectRow(
      "appearance",
      surfaceCard,
      "Drop Shadow Preset",
      "Tune depth and elevation for both the bar and open folder dropdowns.",
      "shadowPreset",
      [
        ["none", "None"],
        ["subtle", "Subtle"],
        ["elevated", "Elevated"],
        ["floating", "Floating"],
        ["glow", "Accent Glow"],
      ],
      { keywords: "elevation depth glow shadow" },
    ),
  );
  surfaceCard.appendChild(
    makeSegmentedRow(
      "appearance",
      surfaceCard,
      "3D Depth Finish",
      "Add specular bevels, perspective unfold, and sculpted tactile elevation.",
      "depth3d",
      [
        ["flat", "Flat"],
        ["subtle", "Subtle"],
        ["sculpted", "Sculpted"],
      ],
      { keywords: "3d depth bevel finish flat subtle sculpted ceramic perspective tilt" },
    ),
  );
  appearancePanel.appendChild(surfaceCard);

  // 3C. Accent Color & Glass Surface Card
  const accentGlassCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Accent Color & Frosted Glass" }),
      el("span", { className: "card-sub", text: "WCAG AA verified tokens & translucency" }),
    ),
  );
  registerCard("appearance", accentGlassCard);

  // Accent Color Picker (7 Swatches + Custom Color + Hex + Live WCAG Contrast Badge)
  const swatchBtns = new Map<Exclude<AccentPreset, "custom">, HTMLButtonElement>();
  const swatchGroup = el("div", {
    className: "swatch-group",
    attrs: { role: "radiogroup", "aria-label": "Accent color presets" },
  });

  for (let i = 0; i < ACCENT_PRESET_OPTIONS.length; i++) {
    const opt = ACCENT_PRESET_OPTIONS[i];
    if (!opt) continue;
    const btn = el(
      "button",
      {
        className: "accent-swatch",
        type: "button",
        title: opt.label,
        attrs: {
          role: "radio",
          "aria-label": opt.label,
          "aria-checked": settings.accentPreset === opt.id ? "true" : "false",
          tabindex: settings.accentPreset === opt.id ? "0" : "-1",
        },
        on: {
          click: () => {
            void patch({ accentPreset: opt.id }, `Accent set to ${opt.label}`);
          },
        },
      },
      makeCheckSvg(13),
    );
    btn.style.setProperty("--swatch", opt.swatchHex);

    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % ACCENT_PRESET_OPTIONS.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + ACCENT_PRESET_OPTIONS.length) % ACCENT_PRESET_OPTIONS.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = ACCENT_PRESET_OPTIONS.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = ACCENT_PRESET_OPTIONS[nextIdx];
        if (nextOpt) {
          void patch({ accentPreset: nextOpt.id }, `Accent set to ${nextOpt.label}`);
          swatchBtns.get(nextOpt.id)?.focus();
        }
      }
    });

    swatchBtns.set(opt.id, btn);
    swatchGroup.appendChild(btn);
  }

  const colorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom accent color picker" },
  }) as HTMLInputElement;
  colorInput.value = sanitizeAccentHex(settings.accentCustomHex);

  const colorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom accent color",
      dataset: { active: settings.accentPreset === "custom" ? "true" : "false" },
    },
    colorInput,
  );

  const hexInput = el("input", {
    className: "hex-input",
    type: "text",
    attrs: {
      maxlength: "7",
      spellcheck: "false",
      autocomplete: "off",
      placeholder: "#1a73e8",
      "aria-label": "Custom accent hex code",
    },
  }) as HTMLInputElement;
  hexInput.value = sanitizeAccentHex(settings.accentCustomHex);

  const contrastBadge = el("span", {
    className: "contrast-badge",
    attrs: { "aria-live": "polite" },
  });

  const updateContrastBadge = (preset: AccentPreset, customHex: string, s: Settings = settings) => {
    const surfaceTokens = resolveEffectiveSurfaceTokens(s, currentBrowserTheme, darkMedia.matches);
    const isDark = surfaceTokens
      ? surfaceTokens.isDark
      : s.themeMode === "dark" || (s.themeMode === "auto" && darkMedia.matches);
    const tokens = deriveAccentTokens(preset, customHex, isDark, surfaceTokens?.barRgbTuple);
    const minRatio = Math.min(tokens.fgContrast, tokens.textContrast);
    const grade = minRatio >= 7.0 ? "AAA" : "AA";
    contrastBadge.textContent = `${grade} ${minRatio.toFixed(1)}:1`;
    contrastBadge.title = `Button contrast: ${tokens.fgContrast.toFixed(1)}:1 · Text contrast: ${tokens.textContrast.toFixed(1)}:1`;
  };

  // 60fps live accent scrubbing on custom color input
  colorInput.addEventListener("input", () => {
    const hex = sanitizeAccentHex(colorInput.value);
    hexInput.value = hex;
    colorWell.dataset.active = "true";
    for (const btn of swatchBtns.values()) {
      btn.setAttribute("aria-checked", "false");
    }
    const draft: Settings = { ...settings, accentPreset: "custom", accentCustomHex: hex };
    syncPageAccent(draft);
    preview.update(draft);
    updateContrastBadge("custom", hex, draft);
  });

  colorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(colorInput.value);
    void patch({ accentPreset: "custom", accentCustomHex: hex }, "Custom accent saved");
  });

  const commitHexInput = () => {
    const raw = hexInput.value.trim();
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    const valid = sanitizeAccentHex(withHash, "");
    if (!valid) {
      hexInput.value = sanitizeAccentHex(settings.accentCustomHex);
      flash("Enter a valid hex color (e.g., #4f46e5)");
      return;
    }
    hexInput.value = valid;
    colorInput.value = valid;
    void patch({ accentPreset: "custom", accentCustomHex: valid }, "Custom accent saved");
  };

  hexInput.addEventListener("input", () => {
    const raw = hexInput.value.trim();
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    const valid = sanitizeAccentHex(withHash, "");
    if (valid) {
      colorInput.value = valid;
      const draft: Settings = { ...settings, accentPreset: "custom", accentCustomHex: valid };
      syncPageAccent(draft);
      preview.update(draft);
      updateContrastBadge("custom", valid, draft);
    }
  });
  hexInput.addEventListener("change", commitHexInput);
  hexInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      commitHexInput();
    }
  });

  const accentLabelEl = el("span", { className: "row-label", text: "Accent Color" });
  const accentDescEl = el("span", {
    className: "row-desc",
    text: "Pick an accessible swatch or any custom hex — contrast is automatically guaranteed.",
  });
  const accentRow = el(
    "div",
    { className: "row row-accent" },
    el("div", { className: "row-info" }, accentLabelEl, accentDescEl),
    el(
      "div",
      { className: "accent-controls" },
      swatchGroup,
      el("div", { className: "custom-accent-wrap" }, colorWell, hexInput, contrastBadge),
    ),
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: accentGlassCard,
    rowEl: accentRow,
    labelEl: accentLabelEl,
    originalLabel: "Accent Color",
    descEl: accentDescEl,
    originalDesc:
      "Pick an accessible swatch or any custom hex — contrast is automatically guaranteed.",
    keywords:
      "accent color swatch custom hex wcag contrast blue indigo emerald violet rose amber slate",
  });

  syncControlFns.push((s, force) => {
    let anySwatchActive = false;
    for (const [id, btn] of swatchBtns) {
      const checked = s.accentPreset === id;
      if (checked) anySwatchActive = true;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    if (!anySwatchActive) {
      const firstSwatch = ACCENT_PRESET_OPTIONS[0];
      const firstBtn = firstSwatch ? swatchBtns.get(firstSwatch.id) : undefined;
      if (firstBtn) firstBtn.tabIndex = 0;
    }
    const cleanHex = sanitizeAccentHex(s.accentCustomHex);
    colorWell.dataset.active = s.accentPreset === "custom" ? "true" : "false";
    if (force || document.activeElement !== colorInput) {
      colorInput.value = cleanHex;
    }
    if (force || document.activeElement !== hexInput) {
      hexInput.value = cleanHex;
    }
    updateContrastBadge(s.accentPreset, cleanHex, s);
  });

  accentGlassCard.appendChild(accentRow);

  const notGlass = (s: Settings) => s.visualStyle !== "glass";
  accentGlassCard.appendChild(
    makeRangeRow(
      "appearance",
      accentGlassCard,
      "Glass Blur",
      "Backdrop blur strength when Frosted Glass visual style is selected.",
      "glassBlurPx",
      0,
      32,
      1,
      "px",
      { keywords: "frosted glass backdrop blur", isDimmed: notGlass },
    ),
  );
  accentGlassCard.appendChild(
    makeRangeRow(
      "appearance",
      accentGlassCard,
      "Glass Opacity",
      "Surface translucency for Frosted Glass bar and dropdown menus.",
      "glassOpacityPct",
      55,
      98,
      1,
      "%",
      { keywords: "frosted glass transparency alpha opacity", isDimmed: notGlass },
    ),
  );
  accentGlassCard.appendChild(
    makeToggleRow(
      "appearance",
      accentGlassCard,
      "Subtle Accent Glass Tint",
      "Infuse the frosted glass surface with a soft sheen of your accent color.",
      "glassTint",
      { keywords: "frosted glass tint sheen accent", isDimmed: notGlass },
    ),
  );
  accentGlassCard.appendChild(
    makeToggleRow(
      "appearance",
      accentGlassCard,
      "Show Hairline Border",
      "Draw a crisp 1px edge border around the bar for clean separation.",
      "showHairlineBorder",
      { keywords: "hairline border outline edge" },
    ),
  );
  accentGlassCard.appendChild(
    makeRangeRow(
      "appearance",
      accentGlassCard,
      "Corner Radius",
      "Roundness of the floating pill dock, bottom bar edges, and menus.",
      "cornerRadiusPx",
      0,
      22,
      1,
      "px",
      { keywords: "rounded corners border radius pill" },
    ),
  );
  appearancePanel.appendChild(accentGlassCard);

  // 3D. Bookmark Bar & Item Sizing Card (v1.4 Complete Sizing & Spacing Studio)
  const sizingCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Bookmark Bar & Item Sizing" }),
      el("span", { className: "card-sub", text: "Scale bar dimensions, labels, icons & spacing" }),
    ),
  );
  registerCard("appearance", sizingCard);

  // Quick Size Presets (4-chip radiogroup synced live on sliders & syncControlFns)
  const sizePresetsLabelId = `hb-size-presets-${++controlCounter}`;
  const sizePresetsLabel = el("span", {
    id: sizePresetsLabelId,
    className: "row-label",
    text: "Quick Size Presets",
  });
  const sizePresetsDesc = el("span", {
    className: "row-desc",
    text: "Scale bar height, typography, icon dimensions, padding, and item spacing in one click.",
  });
  const sizePresetGrid = el("div", {
    className: "size-preset-grid",
    attrs: { role: "radiogroup", "aria-labelledby": sizePresetsLabelId },
  });
  const sizePresetBtns = new Map<string, HTMLButtonElement>();

  syncSizePresetChips = (s: Settings) => {
    let anyChecked = false;
    for (const preset of SIZE_PRESETS) {
      const btn = sizePresetBtns.get(preset.id);
      if (!btn) continue;
      const checked = matchesSizePreset(s, preset);
      if (checked) anyChecked = true;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    if (!anyChecked) {
      const first = SIZE_PRESETS[0];
      const firstBtn = first ? sizePresetBtns.get(first.id) : undefined;
      if (firstBtn) firstBtn.tabIndex = 0;
    }
  };

  for (let i = 0; i < SIZE_PRESETS.length; i++) {
    const preset = SIZE_PRESETS[i];
    if (!preset) continue;
    const btn = el(
      "button",
      {
        className: "size-preset-chip",
        type: "button",
        attrs: { role: "radio", "aria-checked": "false", tabindex: i === 0 ? "0" : "-1" },
        on: {
          click: () => {
            void patch(preset.patch, `Applied "${preset.name}" size preset`);
          },
        },
      },
      el("span", { className: "size-preset-name", text: preset.name }),
      el("span", { className: "size-preset-tag", text: preset.tagline }),
    );
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % SIZE_PRESETS.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + SIZE_PRESETS.length) % SIZE_PRESETS.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = SIZE_PRESETS.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextPreset = SIZE_PRESETS[nextIdx];
        if (nextPreset) {
          void patch(nextPreset.patch, `Applied "${nextPreset.name}" size preset`);
          sizePresetBtns.get(nextPreset.id)?.focus();
        }
      }
    });
    sizePresetBtns.set(preset.id, btn);
    sizePresetGrid.appendChild(btn);
  }

  const sizePresetsRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, sizePresetsLabel, sizePresetsDesc),
    sizePresetGrid,
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: sizingCard,
    rowEl: sizePresetsRow,
    labelEl: sizePresetsLabel,
    originalLabel: "Quick Size Presets",
    descEl: sizePresetsDesc,
    originalDesc:
      "Scale bar height, typography, icon dimensions, padding, and item spacing in one click.",
    keywords:
      "quick size presets compact standard comfortable large scale height padding spacing gap",
  });
  syncControlFns.push((s) => syncSizePresetChips(s));
  sizingCard.appendChild(sizePresetsRow);

  // Group 1: Layout & Density
  sizingCard.appendChild(el("div", { className: "group-label", text: "Layout & Density" }));
  sizingCard.appendChild(
    makeSelectRow(
      "appearance",
      sizingCard,
      "Bookmark Density",
      "Control how many bookmarks fit before overflowing.",
      "density",
      [
        ["native", "Native (Icon + Title)"],
        ["compact", "Compact (Shortened Titles)"],
        ["icon-only", "Icon-Only (Fits 2–3× More)"],
        ["adaptive", "Adaptive (Auto-Shrinks Labels)"],
      ],
      { keywords: "compact icon only adaptive spacing" },
    ),
  );
  sizingCard.appendChild(
    makeSelectRow(
      "appearance",
      sizingCard,
      "Bar Alignment",
      "Horizontal alignment of bookmark items inside the bar.",
      "barAlignment",
      [
        ["left", "Left"],
        ["center", "Center"],
        ["space-between", "Space Between"],
      ],
      { keywords: "align left center justify" },
    ),
  );
  sizingCard.appendChild(
    makeSelectRow(
      "appearance",
      sizingCard,
      "Overflow Mode",
      "Choose how bookmarks beyond the visible width are accessed.",
      "overflowMode",
      [
        ["menu", "Overflow Menu »"],
        ["scroll", "Horizontal Wheel Scroll"],
      ],
      { keywords: "overflow scroll wheel menu chevron" },
    ),
  );

  // Group 2: Bar Size
  sizingCard.appendChild(el("div", { className: "group-label", text: "Bar Size" }));
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Bar Height",
      "Vertical thickness of the bookmarks bar.",
      "barHeightPx",
      24,
      56,
      1,
      "px",
      { keywords: "bar height thickness vertical size" },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Bar Width",
      "Maximum horizontal width of the bar relative to the viewport.",
      "barMaxWidthPct",
      50,
      100,
      1,
      "%",
      { keywords: "bar width max width percentage inset narrow" },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Bar Edge Padding",
      "Horizontal inner padding along the left and right ends of the bar.",
      "barPaddingXPx",
      4,
      24,
      1,
      "px",
      { keywords: "bar padding edge margin horizontal spacing" },
    ),
  );

  // Group 3: Bookmark Size
  sizingCard.appendChild(el("div", { className: "group-label", text: "Bookmark Size" }));
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Font Size",
      "Label typography size for bookmark titles and dropdown menus.",
      "fontSizePx",
      10,
      18,
      1,
      "px",
      { keywords: "font text typography label size" },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Icon Size",
      "Favicon and folder icon dimensions inside the bar and menus.",
      "iconSizePx",
      12,
      24,
      1,
      "px",
      { keywords: "favicon icon size dimensions" },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Bookmark Padding",
      "Horizontal inner padding inside each bookmark and folder button.",
      "itemPaddingXPx",
      2,
      18,
      1,
      "px",
      { keywords: "bookmark item padding horizontal cushion touch target" },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Max Bookmark Width",
      "Maximum width of each bookmark title before truncating with an ellipsis.",
      "itemMaxWidthPx",
      80,
      320,
      4,
      "px",
      {
        keywords: "bookmark max width label truncate length title",
        isDimmed: (s) => s.density === "icon-only",
        dynamicDesc: (s) =>
          s.density === "icon-only"
            ? "Not used while Bookmark Density is set to Icon-Only."
            : "Maximum width of each bookmark title before truncating with an ellipsis.",
      },
    ),
  );

  // Group 4: Spacing & Motion
  sizingCard.appendChild(el("div", { className: "group-label", text: "Spacing & Motion" }));
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Spacing Between Bookmarks",
      "Horizontal gap separating adjacent bookmarks and folders.",
      "itemGapPx",
      0,
      20,
      1,
      "px",
      { keywords: "spacing gap between bookmarks items distance separation" },
    ),
  );
  sizingCard.appendChild(
    makeSegmentedRow(
      "appearance",
      sizingCard,
      "Motion Feel",
      "Choose the reveal curve physics — selecting a style previews it live.",
      "motionStyle",
      [
        ["spring", "Spring"],
        ["smooth", "Smooth"],
        ["crisp", "Crisp"],
        ["off", "Off"],
      ],
      {
        keywords: "motion feel curve spring smooth crisp off physics animation easing",
        isDimmed: () => reducedMotionMedia.matches,
        dynamicDesc: () =>
          reducedMotionMedia.matches
            ? "System Reduce Motion is active — motion curves are disabled automatically."
            : "Choose the reveal curve physics — selecting a style previews it live.",
        onSelect: (val) => {
          if (val !== "off") {
            preview.replayReveal(settings);
          }
        },
      },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Slide Animation Speed",
      "Set to 0ms for instant motion-free reveal.",
      "animationMs",
      0,
      400,
      15,
      "ms",
      {
        keywords: "animation speed slide motion transition",
        isDimmed: (s) => reducedMotionMedia.matches || s.motionStyle === "off",
        dynamicDesc: (s) =>
          reducedMotionMedia.matches
            ? "System Reduce Motion is active — animations are disabled automatically."
            : s.motionStyle === "off"
              ? "Disabled while Motion Feel is set to Off."
              : "Set to 0ms for instant motion-free reveal.",
      },
    ),
  );
  appearancePanel.appendChild(sizingCard);

  // ============================================================================
  // 4. Tab Panel 2: Behavior & Triggers
  // ============================================================================
  const behaviorPanel = el("section", {
    className: "tab-panel",
    id: "panel-behavior",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-behavior" },
  });
  tabPanels.set("behavior", behaviorPanel);

  const triggerCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Reveal, Hover Intent & Pinning" }),
      el("span", { className: "card-sub", text: "Control how & when Hover Bar opens" }),
    ),
  );
  registerCard("behavior", triggerCard);

  triggerCard.appendChild(
    makeSelectRow(
      "behavior",
      triggerCard,
      "Trigger Mode",
      "How Hover Bar reveals at the top edge of web pages.",
      "triggerMode",
      [
        ["smart-dwell", "Smart Dwell (Default — filters tab-bar sweeps)"],
        ["micro-handle", "Micro-Handle Drag Pill (always-visible pull-down pill)"],
        ["edge-bump", "Edge Bump (Instant 0ms reveal)"],
        ["modifier-hover", "Modifier + Hover (Hold modifier key at top edge)"],
      ],
      { keywords: "trigger reveal hover intent smart dwell micro handle edge bump modifier" },
    ),
  );
  triggerCard.appendChild(
    makeToggleRow(
      "behavior",
      triggerCard,
      "Show Micro-Grip Handle",
      "Show a subtle 44px pull-down/double-click handle at the top center when hidden.",
      "showMicroHandle",
      {
        keywords: "micro handle grip pill pull down",
        isDimmed: (s) => s.triggerMode === "micro-handle",
        dynamicDesc: (s) =>
          s.triggerMode === "micro-handle"
            ? "Always visible while Micro-Handle trigger mode is active."
            : "Show a subtle 44px pull-down/double-click handle at the top center when hidden.",
      },
    ),
  );
  triggerCard.appendChild(
    makeToggleRow(
      "behavior",
      triggerCard,
      "Double-Click Pin",
      "Double-click empty bar space or the bottom grip strip to lock it open or tuck it away.",
      "doubleClickPin",
      { keywords: "double click pin lock grip strip" },
    ),
  );
  triggerCard.appendChild(
    makeSelectRow(
      "behavior",
      triggerCard,
      "Pin Scope",
      "Choose whether pinning applies only to the active tab or across all tabs.",
      "pinScope",
      [
        ["tab", "Current Tab Only"],
        ["global", "Global (All Tabs)"],
      ],
      { keywords: "pin scope tab global" },
    ),
  );
  triggerCard.appendChild(
    makeSelectRow(
      "behavior",
      triggerCard,
      "Modifier Key",
      "Used for Modifier + Hover trigger mode and per-site rules.",
      "modifierKey",
      [
        ["alt", "Alt / Option"],
        ["ctrl", "Ctrl"],
        ["shift", "Shift"],
        ["meta", "Cmd / Super"],
      ],
      { keywords: "modifier key alt ctrl shift cmd meta" },
    ),
  );
  triggerCard.appendChild(
    makeRangeRow(
      "behavior",
      triggerCard,
      "Dwell Delay",
      "Time cursor rests at the top edge before revealing.",
      "dwellMs",
      0,
      1000,
      10,
      "ms",
      {
        keywords: "hover dwell delay timing",
        isDimmed: (s) => s.triggerMode === "edge-bump",
        dynamicDesc: (s) =>
          s.triggerMode === "edge-bump"
            ? "Not used in instant Edge Bump mode."
            : "Time cursor rests at the top edge before revealing.",
      },
    ),
  );
  triggerCard.appendChild(
    makeRangeRow(
      "behavior",
      triggerCard,
      "Hide Grace Delay",
      "Delay before tucking away after cursor leaves the bar.",
      "closeDelayMs",
      80,
      1500,
      20,
      "ms",
      { keywords: "close delay grace hide timeout" },
    ),
  );
  triggerCard.appendChild(
    makeRangeRow(
      "behavior",
      triggerCard,
      "Top Trigger Zone",
      "Height of the passive top-edge detection strip.",
      "triggerZonePx",
      2,
      16,
      1,
      "px",
      { keywords: "trigger zone edge strip height" },
    ),
  );
  triggerCard.appendChild(
    makeToggleRow(
      "behavior",
      triggerCard,
      "Suppress in Fullscreen",
      "Never reveal when a video, presentation, or game is fullscreen (even if pinned).",
      "suppressInFullscreen",
      { keywords: "fullscreen video games suppress" },
    ),
  );
  behaviorPanel.appendChild(triggerCard);

  // ============================================================================
  // 5. Tab Panel 3: Bookmarks & Actions
  // ============================================================================
  const bookmarksPanel = el("section", {
    className: "tab-panel",
    id: "panel-bookmarks",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-bookmarks" },
  });
  tabPanels.set("bookmarks", bookmarksPanel);

  const clicksCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Clicks, Tooltips & Search Behavior" }),
      el("span", { className: "card-sub", text: "Customize opening behavior & ranking" }),
    ),
  );
  registerCard("bookmarks", clicksCard);

  clicksCard.appendChild(
    makeSelectRow(
      "bookmarks",
      clicksCard,
      "Default Click Action",
      "Choose how left-clicking a bookmark opens its destination (Ctrl/Cmd smartly inverts).",
      "defaultClickAction",
      [
        ["current", "Current Tab"],
        ["background", "New Background Tab"],
        ["foreground", "New Foreground Tab"],
      ],
      { keywords: "click open tab background foreground disposition" },
    ),
  );
  clicksCard.appendChild(
    makeToggleRow(
      "bookmarks",
      clicksCard,
      "Auto-Hide After Background Open",
      "Tuck the bar away automatically after opening a bookmark in a background tab.",
      "autoHideOnBackgroundOpen",
      { keywords: "auto hide background tab close" },
    ),
  );
  clicksCard.appendChild(
    makeRangeRow(
      "bookmarks",
      clicksCard,
      "Bulk-Open Warning Threshold",
      "Prompt before opening many bookmarks from a folder at once (slide to left for Off).",
      "bulkOpenWarnThreshold",
      2,
      50,
      1,
      " tabs",
      {
        keywords: "bulk open all folder warning threshold confirm tabs",
        toSlider: (val) => (val === 0 ? 2 : Math.max(3, Math.min(50, val))),
        fromSlider: (sliderVal) => (sliderVal <= 2 ? 0 : sliderVal),
        formatValue: (val) => (val === 0 ? "Off" : `${val} tabs`),
      },
    ),
  );
  clicksCard.appendChild(
    makeSelectRow(
      "bookmarks",
      clicksCard,
      "Bookmark Tooltips",
      "Control what appears when hovering a bookmark item.",
      "tooltipMode",
      [
        ["title-and-url", "Title & URL"],
        ["title-only", "Title Only"],
        ["off", "Off"],
      ],
      { keywords: "tooltip hover title url" },
    ),
  );
  clicksCard.appendChild(
    makeSelectRow(
      "bookmarks",
      clicksCard,
      "Quick Bookmark Click Mode",
      "Save immediately to the current folder or prompt to choose a destination folder.",
      "quickBookmarkMode",
      [
        ["instant", "Instant Save"],
        ["choose-folder", "Choose Folder"],
      ],
      { keywords: "quick bookmark save star plus folder" },
    ),
  );
  clicksCard.appendChild(
    makeToggleRow(
      "bookmarks",
      clicksCard,
      "Smart Frecency Search Ranking",
      "Boost frequently and recently opened bookmarks higher in Rust/WASM search results.",
      "frecencyRanking",
      { keywords: "frecency smart ranking search history boost" },
    ),
  );
  bookmarksPanel.appendChild(clicksCard);

  const rightIconsStatusEl = el("span", {
    className: "row-desc",
    attrs: { "aria-live": "polite" },
  });

  const showAllIconsBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Show All",
    on: {
      click: () => {
        void patch(
          {
            showSearchButton: true,
            showQuickBookmarkButton: true,
            showPinButton: true,
            showSettingsButton: true,
          },
          "Showing all right-side bar icons",
        );
      },
    },
  }) as HTMLButtonElement;

  const hideAllIconsBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Hide All",
    on: {
      click: () => {
        void patch(
          {
            showSearchButton: false,
            showQuickBookmarkButton: false,
            showPinButton: false,
            showSettingsButton: false,
          },
          "Moved all right-side icons to right-click menu",
        );
      },
    },
  }) as HTMLButtonElement;

  const rightIconsCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Right-Side Bar Icons" }),
      el("span", {
        className: "card-sub",
        text: "Hidden icons automatically move into the bar's right-click menu",
      }),
    ),
    el(
      "div",
      { className: "right-icons-toolbar" },
      rightIconsStatusEl,
      el("div", { className: "right-icons-actions" }, showAllIconsBtn, hideAllIconsBtn),
    ),
  );
  registerCard(
    "bookmarks",
    rightIconsCard,
    "right side bar icons hide show all context menu right click search plus pin settings",
  );

  syncControlFns.push((s) => {
    const visibleCount =
      Number(s.showSearchButton) +
      Number(s.showQuickBookmarkButton) +
      Number(s.showPinButton) +
      Number(s.showSettingsButton);
    rightIconsStatusEl.textContent =
      visibleCount === 4
        ? "4 of 4 visible on bar"
        : visibleCount === 0
          ? "All 4 icons hidden — available via right-click menu"
          : `${visibleCount} of 4 visible · ${4 - visibleCount} in right-click menu`;
    showAllIconsBtn.disabled = visibleCount === 4;
    hideAllIconsBtn.disabled = visibleCount === 0;
  });

  rightIconsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      rightIconsCard,
      "Search (/)",
      "Search across all bookmarks via the Rust/WASM fuzzy engine.",
      "showSearchButton",
      {
        icon: makeSearchSvg(14),
        dynamicDesc: (s) =>
          s.showSearchButton
            ? "Search across all bookmarks via the Rust/WASM fuzzy engine."
            : "Hidden on the bar — access via right-click menu or press / while the bar is open.",
        keywords:
          "hide show right side bar icons toolbar buttons actions context menu right click search inline slash fuzzy find magnifying glass",
      },
    ),
  );
  rightIconsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      rightIconsCard,
      "Quick-Bookmark (+ / ★)",
      "Bookmark or edit the current page in one click.",
      "showQuickBookmarkButton",
      {
        icon: makePlusSvg(14),
        dynamicDesc: (s) =>
          s.showQuickBookmarkButton
            ? "Bookmark or edit the current page in one click."
            : "Hidden on the bar — access anytime by right-clicking the bar.",
        keywords:
          "hide show right side bar icons toolbar buttons actions context menu right click quick bookmark add plus star save page",
      },
    ),
  );
  rightIconsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      rightIconsCard,
      "Pin",
      "Lock the bookmarks bar open on this tab or globally.",
      "showPinButton",
      {
        icon: makePinOutlineSvg(14),
        dynamicDesc: (s) =>
          s.showPinButton
            ? "Lock the bookmarks bar open on this tab or globally."
            : "Hidden on the bar — access via right-click menu or double-clicking empty bar space.",
        keywords:
          "hide show right side bar icons toolbar buttons actions context menu right click pin unpin lock tack sticky",
      },
    ),
  );
  rightIconsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      rightIconsCard,
      "Settings (⚙)",
      "Open Hover Bar Settings directly from the bar.",
      "showSettingsButton",
      {
        icon: makeSettingsSvg(14),
        dynamicDesc: (s) =>
          s.showSettingsButton
            ? "Open Hover Bar Settings directly from the bar."
            : "Hidden on the bar — open Settings via right-click menu or the extension toolbar popup.",
        keywords:
          "hide show right side bar icons toolbar buttons actions context menu right click settings gear cog options preferences studio",
      },
    ),
  );
  bookmarksPanel.appendChild(rightIconsCard);

  // Dedicated v1.6.0 Hover-Expanding Extensions List Card
  let extPermissionGranted = false;
  let extPermBusy = false;

  const extPermPillLabel = el("span", { text: "Optional Permission Required" });
  const extPermPill = el(
    "span",
    { className: "ext-perm-pill", dataset: { state: "required" } },
    el("span", { className: "ext-perm-dot", attrs: { "aria-hidden": "true" } }),
    extPermPillLabel,
  );
  const extPermSummary = el("span", {
    className: "ext-perm-summary",
    text: "Grant optional Chrome extension access to view and toggle extensions from Hover Bar.",
    attrs: { "aria-live": "polite" },
  });
  const extPermBtn = el("button", {
    className: "btn btn-primary btn-sm",
    type: "button",
    text: "Enable Extensions Access",
  }) as HTMLButtonElement;

  const extPermBanner = el(
    "div",
    { className: "ext-perm-banner", dataset: { state: "required" } },
    el("div", { className: "ext-perm-info" }, extPermPill, extPermSummary),
    el("div", { className: "ext-perm-actions" }, extPermBtn),
  );

  const renderExtensionPermissionUi = (
    granted: boolean,
    counts: { enabled: number; disabled: number } | null,
  ) => {
    extPermissionGranted = granted;
    const state = granted ? "granted" : "required";
    extPermBanner.dataset.state = state;
    extPermPill.dataset.state = state;
    extPermPillLabel.textContent = granted ? "Permission Granted" : "Optional Permission Required";

    if (granted) {
      extPermBtn.className = "btn btn-sm btn-danger";
      extPermBtn.textContent = "Revoke Access";
      if (counts) {
        const total = counts.enabled + counts.disabled;
        extPermSummary.textContent =
          total === 0
            ? "No other extensions installed"
            : `${counts.enabled} enabled · ${counts.disabled} disabled installed extensions`;
      } else {
        extPermSummary.textContent = "Extensions access active";
      }
    } else {
      extPermBtn.className = "btn btn-primary btn-sm";
      extPermBtn.textContent = "Enable Extensions Access";
      extPermSummary.textContent =
        "Grant optional Chrome extension access to view and toggle extensions from Hover Bar.";
    }
  };

  refreshExtensionPermissionState = async () => {
    let granted = false;
    try {
      if (typeof chrome.permissions?.contains === "function") {
        granted = await chrome.permissions.contains({ permissions: ["management"] });
      }
    } catch {
      granted = false;
    }

    if (!granted) {
      renderExtensionPermissionUi(false, null);
      return;
    }

    try {
      if (typeof chrome.management?.getAll === "function") {
        const all = await chrome.management.getAll();
        const others = all.filter(
          (ext) => ext.type === "extension" && ext.id !== chrome.runtime.id,
        );
        const enabled = others.filter((ext) => ext.enabled).length;
        const disabled = others.length - enabled;
        renderExtensionPermissionUi(true, { enabled, disabled });
        return;
      }
    } catch {
      // Fall through to granted status without counts if management API is momentarily unavailable
    }
    renderExtensionPermissionUi(true, null);
  };

  // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request synchronously before any await
  extPermBtn.addEventListener("click", () => {
    if (extPermBusy) return;
    if (!extPermissionGranted) {
      if (typeof chrome.permissions?.request !== "function") {
        flash("Optional permissions API is unavailable");
        return;
      }
      extPermBusy = true;
      extPermBtn.disabled = true;
      const reqPromise = chrome.permissions
        .request({ permissions: ["management", "offscreen"] })
        .catch(() => chrome.permissions.request({ permissions: ["management"] }));
      void reqPromise
        .then(async (granted) => {
          await refreshExtensionPermissionState();
          flash(granted ? "Extensions access granted" : "Extensions permission was not granted");
        })
        .catch(() => {
          flash("Could not request extensions permission");
        })
        .finally(() => {
          extPermBusy = false;
          extPermBtn.disabled = false;
        });
      return;
    }

    if (typeof chrome.permissions?.remove !== "function") {
      flash("Optional permissions API is unavailable");
      return;
    }
    extPermBusy = true;
    extPermBtn.disabled = true;
    const removePromise = chrome.permissions
      .remove({ permissions: ["management", "offscreen"] })
      .then((removed) =>
        removed ? true : chrome.permissions.remove({ permissions: ["management"] }),
      )
      .catch(() => chrome.permissions.remove({ permissions: ["management"] }));
    void removePromise
      .then(async (removed) => {
        await refreshExtensionPermissionState();
        flash(removed ? "Revoked extensions access" : "Extensions access is still active");
      })
      .catch(() => {
        flash("Could not revoke extensions permission");
      })
      .finally(() => {
        extPermBusy = false;
        extPermBtn.disabled = false;
      });
  });

  chrome.permissions?.onAdded?.addListener(() => {
    void refreshExtensionPermissionState();
  });
  chrome.permissions?.onRemoved?.addListener(() => {
    void refreshExtensionPermissionState();
  });
  void refreshExtensionPermissionState();

  const extensionsCard = el(
    "section",
    { className: "card", id: "hb-extensions-card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Hover-Expanding Extensions List" }),
      el("span", {
        className: "card-sub",
        text: "View, filter, and toggle installed Chrome extensions on hover — optional permission, zero install warning",
      }),
    ),
    extPermBanner,
  );
  registerCard(
    "bookmarks",
    extensionsCard,
    "extensions hover expand puzzle addons management enable disable corner permission grant revoke grid list sort",
  );

  extensionsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Show Extensions Icon on Bar",
      "Show the Extensions puzzle button on the right side of Hover Bar.",
      "showExtensionsButton",
      {
        icon: makePuzzleSvg(14),
        dynamicDesc: (s) =>
          s.showExtensionsButton
            ? "Visible on the right side of Hover Bar — hover or click to view installed extensions."
            : "Hidden on the bar — access Extensions anytime via the bar's right-click menu or top-right corner hover.",
        keywords: "extensions hover expand puzzle addons management bar icon right click menu",
      },
    ),
  );
  extensionsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Expand List on Hover",
      "Hovering the Extensions icon expands your installed extensions list automatically (click to pin).",
      "extensionsExpandOnHover",
      {
        isDimmed: (s) => !s.showExtensionsButton,
        dynamicDesc: (s) =>
          s.showExtensionsButton
            ? "Hovering the Extensions icon expands your installed extensions list automatically (click to pin)."
            : 'Enable "Show Extensions Icon on Bar" to hover-expand from the bar button.',
        keywords: "extensions expand list on hover auto open puzzle dropdown",
      },
    ),
  );
  extensionsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Top-Right Corner Hover Trigger",
      "Hovering the top-right corner of any page reveals Hover Bar with the Extensions List expanded immediately.",
      "extensionsCornerHover",
      {
        keywords: "extensions corner hover top right trigger hot corner reveal immediate",
      },
    ),
  );
  extensionsCard.appendChild(
    makeSegmentedRow(
      "bookmarks",
      extensionsCard,
      "Extensions Layout",
      "Choose a detailed list with quick toggles or a compact multi-column icon grid.",
      "extensionsViewMode",
      [
        ["list", "List"],
        ["grid", "Compact Grid"],
      ],
      {
        keywords: "extensions layout view mode list compact grid tiles",
      },
    ),
  );
  extensionsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Show Disabled Extensions",
      "Include disabled extensions in the list so you can re-enable them in one click.",
      "extensionsShowDisabled",
      {
        keywords: "extensions show disabled inactive toggle enable disable",
      },
    ),
  );
  extensionsCard.appendChild(
    makeSegmentedRow(
      "bookmarks",
      extensionsCard,
      "Sort Order",
      "Keep enabled extensions grouped at the top or sort all extensions alphabetically.",
      "extensionsSortMode",
      [
        ["enabled-first", "Enabled First"],
        ["az", "A–Z"],
      ],
      {
        keywords: "extensions sort order enabled first alphabetical a-z",
      },
    ),
  );
  bookmarksPanel.appendChild(extensionsCard);

  focusExtensionsSection = (animate = true) => {
    if (searchInput.value.trim()) {
      searchInput.value = "";
      applySettingsFilter("");
    }
    setActiveTab("bookmarks", false, animate);
    requestAnimationFrame(() => {
      extensionsCard.scrollIntoView({
        behavior: reducedMotionMedia.matches || settings.motionStyle === "off" ? "auto" : "smooth",
        block: "center",
      });
      extPermBtn.focus({ preventScroll: true });
    });
  };

  const indicatorsCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Bar Indicators & Switcher" }),
      el("span", { className: "card-sub", text: "Folder badges & workspace switcher pill" }),
    ),
  );
  registerCard("bookmarks", indicatorsCard);

  indicatorsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      indicatorsCard,
      "Show Folder Item-Count Badges",
      "Display a compact numeric pill next to folders showing how many items are inside.",
      "showFolderBadges",
      { keywords: "folder badges count indicator" },
    ),
  );
  indicatorsCard.appendChild(
    makeToggleRow(
      "bookmarks",
      indicatorsCard,
      "Show Workspace Switcher Pill",
      "Switch between selected workspace folders right on the left side of the bar.",
      "showWorkspaceSwitcher",
      { keywords: "workspace switcher pill folders" },
    ),
  );
  bookmarksPanel.appendChild(indicatorsCard);

  // ============================================================================
  // 6. Tab Panel 4: Workspaces & Folders
  // ============================================================================
  const workspacesPanel = el("section", {
    className: "tab-panel",
    id: "panel-workspaces",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-workspaces" },
  });
  tabPanels.set("workspaces", workspacesPanel);

  const rootFolderCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Primary Bookmarks Bar Folder" }),
      el("span", { className: "card-sub", text: "Choose your root bar source" }),
    ),
  );
  registerCard("workspaces", rootFolderCard);

  const rootOptions: Array<[string, string]> = [
    ["", "Browser Default (Bookmarks Bar)"],
    ...folders.map((f): [string, string] => [f.id, `${f.path} (${f.childCount})`]),
  ];
  rootFolderCard.appendChild(
    makeSelectRow(
      "workspaces",
      rootFolderCard,
      "Primary Bookmarks Bar Folder",
      "Pick a custom root folder (helpful on Vivaldi or multi-profile setups).",
      "rootFolderId",
      rootOptions,
      { keywords: "root folder primary bookmarks bar vivaldi profile" },
    ),
  );
  workspacesPanel.appendChild(rootFolderCard);

  const wsCountEl = el("span", { className: "row-desc" });
  const wsFilterInput = el("input", {
    className: "ws-filter",
    type: "search",
    attrs: {
      placeholder: "Filter folders…",
      "aria-label": "Filter workspace folders",
    },
  }) as HTMLInputElement;

  const wsSelectedOnlyBtn = el("button", {
    className: "chip-toggle",
    type: "button",
    text: "Selected only",
    attrs: { "aria-pressed": "false" },
    on: {
      click: () => {
        wsSelectedOnly = !wsSelectedOnly;
        wsSelectedOnlyBtn.setAttribute("aria-pressed", wsSelectedOnly ? "true" : "false");
        renderWorkspaceGrid();
      },
    },
  });

  const wsClearBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Clear",
    on: {
      click: () => {
        if (settings.workspaceFolderIds.length === 0) return;
        wsSelectedOnly = false;
        wsSelectedOnlyBtn.setAttribute("aria-pressed", "false");
        void patch({ workspaceFolderIds: [] }, "Cleared workspace folders");
      },
    },
  });

  const wsGrid = el("div", { className: "workspace-grid" });

  const renderWorkspaceGrid = () => {
    clearNode(wsGrid);
    const q = folderFilterText.trim().toLowerCase();
    const selectedSet = new Set(settings.workspaceFolderIds);
    const atLimit = selectedSet.size >= MAX_WORKSPACES;
    wsCountEl.textContent = `Selected ${selectedSet.size} / ${MAX_WORKSPACES} workspace folders`;
    wsTabBadge.textContent = `${selectedSet.size}/${MAX_WORKSPACES}`;
    wsClearBtn.disabled = selectedSet.size === 0;

    const filtered = folders.filter((f) => {
      if (wsSelectedOnly && !selectedSet.has(f.id)) return false;
      if (!q) return true;
      return f.title.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      wsGrid.appendChild(
        el("div", {
          className: "row-desc",
          text: wsSelectedOnly
            ? "No workspace folders selected yet."
            : "No bookmark folders match your filter.",
        }),
      );
      return;
    }

    for (const folder of filtered) {
      const checked = selectedSet.has(folder.id);
      const cb = el("input", { type: "checkbox" }) as HTMLInputElement;
      cb.checked = checked;
      cb.disabled = !checked && atLimit;
      cb.addEventListener("change", () => {
        const next = new Set(settings.workspaceFolderIds);
        if (cb.checked) {
          if (next.size < MAX_WORKSPACES) next.add(folder.id);
        } else {
          next.delete(folder.id);
        }
        void patch({ workspaceFolderIds: Array.from(next) });
      });

      wsGrid.appendChild(
        el(
          "label",
          { className: "check-chip", title: folder.path },
          cb,
          el("span", { className: "check-chip-title", text: folder.title }),
          el("span", { className: "check-chip-count", text: String(folder.childCount) }),
        ),
      );
    }
  };

  wsFilterInput.addEventListener("input", () => {
    folderFilterText = wsFilterInput.value;
    renderWorkspaceGrid();
  });

  const wsPickerCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Workspace Folder Picker" }),
      el("span", {
        className: "card-sub",
        text: `Pin up to ${MAX_WORKSPACES} folders to the switcher`,
      }),
    ),
    el(
      "div",
      { className: "ws-toolbar" },
      wsCountEl,
      el("div", { className: "ws-toolbar-actions" }, wsFilterInput, wsSelectedOnlyBtn, wsClearBtn),
    ),
    wsGrid,
  );
  registerCard(
    "workspaces",
    wsPickerCard,
    "workspace folders switcher picker filter selected clear",
  );
  syncControlFns.push(() => renderWorkspaceGrid());
  workspacesPanel.appendChild(wsPickerCard);

  // ============================================================================
  // 7. Tab Panel 5: Per-Site Rules
  // ============================================================================
  const sitesPanel = el("section", {
    className: "tab-panel",
    id: "panel-sites",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-sites" },
  });
  tabPanels.set("sites", sitesPanel);

  const rulesList = el("div", { className: "rules-list" });
  const renderSiteRulesList = () => {
    clearNode(rulesList);
    const entries = Object.entries(settings.siteRules).sort(([a], [b]) => a.localeCompare(b));
    sitesTabBadge.textContent = String(entries.length);

    if (entries.length === 0) {
      rulesList.appendChild(
        el("div", {
          className: "row-desc",
          text: "No per-site overrides yet. Add a domain below (e.g., figma.com) or toggle from the toolbar popup.",
        }),
      );
      return;
    }

    for (const [host, mode] of entries) {
      const inlineModeSelect = el("select", {
        attrs: { "aria-label": `Behavior for ${host}` },
      }) as HTMLSelectElement;
      for (const [val, label] of SITE_MODE_OPTIONS) {
        inlineModeSelect.appendChild(el("option", { text: label, attrs: { value: val } }));
      }
      inlineModeSelect.value = mode;
      inlineModeSelect.addEventListener("change", async () => {
        const nextMode = inlineModeSelect.value as SiteRuleMode;
        try {
          settings = sanitizeSettings(
            await runLocalSave(() =>
              sendBg<Settings>({
                type: "SET_SITE_RULE",
                hostname: host,
                mode: nextMode,
              }),
            ),
          );
          lastLocalSettingsJson = JSON.stringify(settings);
          syncAllControls(settings, false);
          flash(`Updated rule for ${host}`);
        } catch (err) {
          inlineModeSelect.value = mode;
          flash(err instanceof Error ? err.message : "Could not update rule");
        }
      });

      const removeBtn = el("button", {
        className: "btn btn-sm btn-danger",
        type: "button",
        text: "Remove",
        on: {
          click: async () => {
            try {
              settings = sanitizeSettings(
                await runLocalSave(() =>
                  sendBg<Settings>({
                    type: "SET_SITE_RULE",
                    hostname: host,
                    mode: "default",
                  }),
                ),
              );
              lastLocalSettingsJson = JSON.stringify(settings);
              syncAllControls(settings, false);
              flash(`Removed rule for ${host}`);
            } catch (err) {
              flash(err instanceof Error ? err.message : "Could not remove rule");
            }
          },
        },
      });

      rulesList.appendChild(
        el(
          "div",
          { className: "rule-item" },
          el("span", { className: "rule-host", text: host }),
          el("div", { className: "rule-actions" }, inlineModeSelect, removeBtn),
        ),
      );
    }
  };

  const hostInput = el("input", {
    type: "text",
    attrs: {
      placeholder: "e.g., figma.com or docs.google.com",
      "aria-label": "Website domain for per-site rule",
    },
  }) as HTMLInputElement;

  const modeSelect = el("select", {
    attrs: { "aria-label": "Behavior for website domain" },
  }) as HTMLSelectElement;
  for (const [val, label] of SITE_MODE_OPTIONS) {
    modeSelect.appendChild(el("option", { text: label, attrs: { value: val } }));
  }

  const addRuleForm = el(
    "form",
    { className: "add-rule" },
    hostInput,
    modeSelect,
    el("button", { className: "btn btn-primary", type: "submit", text: "Add Rule" }),
  );
  addRuleForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const h = normalizeHostnameInput(hostInput.value);
    if (!h) {
      flash("Enter a valid domain (e.g., figma.com)");
      return;
    }
    try {
      settings = sanitizeSettings(
        await runLocalSave(() =>
          sendBg<Settings>({
            type: "SET_SITE_RULE",
            hostname: h,
            mode: modeSelect.value as SiteRuleMode,
          }),
        ),
      );
      lastLocalSettingsJson = JSON.stringify(settings);
      hostInput.value = "";
      syncAllControls(settings, false);
      flash(`Added rule for ${h}`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not add rule");
    }
  });

  const siteRulesCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Per-Site Behavior Overrides" }),
      el("span", {
        className: "card-sub",
        text: "Pin, require modifier, or disable on specific domains",
      }),
    ),
    addRuleForm,
    rulesList,
  );
  registerCard(
    "sites",
    siteRulesCard,
    "per-site rules domain hostname pinned modifier disabled override",
  );
  syncControlFns.push(() => renderSiteRulesList());
  sitesPanel.appendChild(siteRulesCard);

  // ============================================================================
  // 8. Tab Panel 6: Backup & Shortcuts
  // ============================================================================
  const backupPanel = el("section", {
    className: "tab-panel",
    id: "panel-backup",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-backup" },
  });
  tabPanels.set("backup", backupPanel);

  const shortcutsTable = el("div", { className: "shortcuts-table" });
  const renderShortcutChips = (shortcut: string): HTMLElement => {
    const trimmed = shortcut.trim();
    if (!trimmed) {
      return el("span", { className: "shortcut-unset", text: "Not set" });
    }
    const keysWrap = el("span", { className: "shortcut-keys" });
    const parts = trimmed.includes("+") ? trimmed.split("+") : [trimmed];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]?.trim();
      if (!part) continue;
      if (i > 0) keysWrap.appendChild(document.createTextNode(" + "));
      keysWrap.appendChild(el("kbd", { text: part }));
    }
    return keysWrap;
  };

  const loadShortcuts = async () => {
    clearNode(shortcutsTable);
    try {
      const commands =
        typeof chrome.commands?.getAll === "function" ? await chrome.commands.getAll() : [];
      const visible = commands.filter((c) => c.name && c.name !== "_execute_action");
      if (visible.length === 0) {
        shortcutsTable.appendChild(
          el("div", {
            className: "row-desc",
            text: "No extension keyboard commands registered.",
          }),
        );
        return;
      }
      for (const cmd of visible) {
        shortcutsTable.appendChild(
          el(
            "div",
            { className: "shortcut-row" },
            el("span", {
              className: "shortcut-desc",
              text: cmd.description || cmd.name || "Command",
            }),
            renderShortcutChips(cmd.shortcut || ""),
          ),
        );
      }
    } catch {
      shortcutsTable.appendChild(
        el("div", {
          className: "row-desc",
          text: "Manage shortcuts anytime at chrome://extensions/shortcuts.",
        }),
      );
    }
  };
  void loadShortcuts();

  const shortcutsCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Keyboard Shortcuts" }),
      el("span", { className: "card-sub", text: "Live browser bindings" }),
    ),
    shortcutsTable,
    el("p", {
      className: "row-desc",
      text: "Customize global shortcuts anytime at chrome://extensions/shortcuts. While the bar is open, press / for instant fuzzy search.",
    }),
  );
  registerCard(
    "backup",
    shortcutsCard,
    "keyboard shortcuts keybindings alt+b alt+shift+p commands",
  );
  backupPanel.appendChild(shortcutsCard);

  // Backup, Import, Clear Frecency & Confirmed Reset
  const fileInput = el("input", {
    type: "file",
    attrs: { accept: "application/json", hidden: "" },
  }) as HTMLInputElement;

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      flash("File too large (max 256 KB)");
      return;
    }
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        flash("Invalid settings JSON file (expected a settings object)");
        return;
      }
      const clean = sanitizeSettings(parsed);
      settings = sanitizeSettings(
        await runLocalSave(() => sendBg<Settings>({ type: "UPDATE_SETTINGS", patch: clean })),
      );
      lastLocalSettingsJson = JSON.stringify(settings);
      syncAllControls(settings, true);
      flash("Settings imported");
    } catch {
      flash("Invalid settings JSON file");
    }
  });

  const resetBtn = el("button", {
    className: "btn btn-danger",
    type: "button",
    text: "Reset Defaults",
    on: {
      click: async () => {
        if (!confirmResetPending) {
          confirmResetPending = true;
          resetBtn.textContent = "Click again to confirm reset";
          if (confirmResetTimer !== null) window.clearTimeout(confirmResetTimer);
          confirmResetTimer = window.setTimeout(() => {
            confirmResetPending = false;
            resetBtn.textContent = "Reset Defaults";
          }, 4000);
          return;
        }
        confirmResetPending = false;
        if (confirmResetTimer !== null) window.clearTimeout(confirmResetTimer);
        resetBtn.textContent = "Reset Defaults";
        try {
          settings = sanitizeSettings(
            await runLocalSave(() =>
              sendBg<Settings>({
                type: "UPDATE_SETTINGS",
                patch: DEFAULT_SETTINGS,
              }),
            ),
          );
          lastLocalSettingsJson = JSON.stringify(settings);
          syncAllControls(settings, true);
          flash("Reset to defaults");
        } catch {
          flash("Could not reset settings");
        }
      },
    },
  });

  const clearFrecencyBtn = el("button", {
    className: "btn",
    type: "button",
    text: "Clear Search Usage History",
    on: {
      click: async () => {
        try {
          await sendBg<boolean>({ type: "CLEAR_FRECENCY" });
          flash("Cleared search usage history");
        } catch (err) {
          flash(err instanceof Error ? err.message : "Could not clear search history");
        }
      },
    },
  });

  const backupCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Backup, Privacy & Reset" }),
      el("span", {
        className: "card-sub",
        text: "Export/import JSON or clear local ranking history",
      }),
    ),
    el(
      "div",
      { className: "btn-row" },
      el("button", {
        className: "btn",
        type: "button",
        text: "Export Settings JSON",
        on: {
          click: () => {
            const blob = new Blob([JSON.stringify(settings, null, 2)], {
              type: "application/json",
            });
            const url = URL.createObjectURL(blob);
            const a = el("a", { attrs: { href: url, download: "hover-bar-settings.json" } });
            a.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            flash("Exported hover-bar-settings.json");
          },
        },
      }),
      el("button", {
        className: "btn",
        type: "button",
        text: "Import Settings JSON",
        on: { click: () => fileInput.click() },
      }),
      clearFrecencyBtn,
      resetBtn,
      fileInput,
    ),
  );
  registerCard(
    "backup",
    backupCard,
    "backup export import json clear search usage history frecency reset defaults",
  );
  backupPanel.appendChild(backupCard);

  // ============================================================================
  // 9. Cross-Section Live Settings Filter (with Highlighting)
  // ============================================================================
  const filterBannerText = el("span");
  const filterBanner = el(
    "div",
    { className: "filter-banner", attrs: { hidden: "" } },
    filterBannerText,
    el("button", {
      className: "btn btn-sm",
      type: "button",
      text: "Clear filter",
      on: {
        click: () => {
          searchInput.value = "";
          applySettingsFilter("");
          searchInput.focus();
        },
      },
    }),
  );

  const filterEmptyEl = el("div", {
    className: "filter-empty",
    attrs: { hidden: "" },
  });

  const applySettingsFilter = (rawQuery: string) => {
    const query = rawQuery.trim();
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0);
    searchWrap.dataset.hasValue = query.length > 0 ? "true" : "false";

    if (tokens.length === 0) {
      delete app.dataset.searching;
      filterBanner.hidden = true;
      filterEmptyEl.hidden = true;

      for (const row of searchableRows) {
        row.rowEl.hidden = false;
        clearNode(row.labelEl);
        row.labelEl.textContent = row.originalLabel;
        if (row.descEl) {
          clearNode(row.descEl);
          row.descEl.textContent = row.originalDesc;
        }
      }
      for (const meta of searchableCards) {
        meta.cardEl.hidden = false;
      }
      for (const [id, panel] of tabPanels) {
        delete panel.dataset.searchVisible;
        panel.hidden = id !== activeTab;
      }
      return;
    }

    app.dataset.searching = "true";
    const visibleCards = new Set<HTMLElement>();
    const visiblePanels = new Set<TabId>();
    let matchCount = 0;

    for (const row of searchableRows) {
      const hay = `${row.originalLabel} ${row.originalDesc} ${row.keywords}`.toLowerCase();
      const matched = tokens.every((tok) => hay.includes(tok));
      row.rowEl.hidden = !matched;
      clearNode(row.labelEl);
      if (matched) {
        appendQueryHighlightedText(row.labelEl, row.originalLabel, query, "hb-match");
        if (row.descEl) {
          clearNode(row.descEl);
          appendQueryHighlightedText(row.descEl, row.originalDesc, query, "hb-match");
        }
        visibleCards.add(row.cardEl);
        visiblePanels.add(row.panelId);
        matchCount++;
      } else {
        row.labelEl.textContent = row.originalLabel;
        if (row.descEl) {
          clearNode(row.descEl);
          row.descEl.textContent = row.originalDesc;
        }
      }
    }

    // Also match dedicated non-row cards (presets, workspace picker, site rules, shortcuts, backup)
    for (const meta of searchableCards) {
      if (!visibleCards.has(meta.cardEl) && meta.staticKeywords) {
        const matchedCard = tokens.every((tok) => meta.staticKeywords.includes(tok));
        if (matchedCard) {
          visibleCards.add(meta.cardEl);
          visiblePanels.add(meta.panelId);
          matchCount++;
        }
      }
      meta.cardEl.hidden = !visibleCards.has(meta.cardEl);
    }

    for (const [id, panel] of tabPanels) {
      const hasHits = visiblePanels.has(id);
      panel.dataset.searchVisible = hasHits ? "true" : "false";
      panel.hidden = !hasHits;
    }

    filterBanner.hidden = false;
    filterBannerText.textContent =
      matchCount === 1
        ? `Showing 1 matching setting for "${query}"`
        : `Showing ${matchCount} matching settings across ${visiblePanels.size} section${visiblePanels.size === 1 ? "" : "s"}`;

    if (matchCount === 0) {
      filterEmptyEl.textContent = `No settings match "${query}". Try searching for "extensions", "brushed", "eyedropper", "spacing", "shadow", "glass", or "workspace".`;
      filterEmptyEl.hidden = false;
    } else {
      filterEmptyEl.hidden = true;
    }
  };

  searchInput.addEventListener("input", () => applySettingsFilter(searchInput.value));
  searchInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      if (searchInput.value) {
        searchInput.value = "";
        applySettingsFilter("");
      } else {
        searchInput.blur();
      }
    }
  });

  // `/` focuses settings search when not typing in another field
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "/" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const target = ev.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }
    ev.preventDefault();
    searchInput.focus();
    searchInput.select();
  });

  // ============================================================================
  // 10. Assemble Main Column & Initial Sync
  // ============================================================================
  const mainCol = el(
    "main",
    { className: "main-col" },
    preview.cardEl,
    filterBanner,
    filterEmptyEl,
    appearancePanel,
    behaviorPanel,
    bookmarksPanel,
    workspacesPanel,
    sitesPanel,
    backupPanel,
  );

  for (const panel of tabPanels.values()) {
    panel.addEventListener("animationend", () => {
      panel.classList.remove("opt-panel-in");
    });
  }

  clearNode(app);
  app.appendChild(sidebar);
  app.appendChild(mainCol);

  syncAllControls = (s: Settings, force = false) => {
    document.documentElement.dataset.motionStyle = s.motionStyle;
    document.documentElement.dataset.motion =
      reducedMotionMedia.matches || s.motionStyle === "off" ? "off" : "on";
    syncPageAccent(s);
    preview.update(s);
    for (const fn of syncControlFns) {
      fn(s, force);
    }
    positionTabIndicator(true);
  };

  setActiveTab(activeTab, false, false);
  syncAllControls(settings, true);
  requestAnimationFrame(() => positionTabIndicator(true));
  if (initialHash === "extensions") {
    focusExtensionsSection(false);
  }
}

void initOptions();
