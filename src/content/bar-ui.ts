// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

import {
  formatTooltipUrl,
  isBookmarkUpdateNewer,
  isSafeHttpUrl,
  MAX_OPEN_ALL_TABS,
  resolveClickDisposition,
  sanitizeOptionalHex,
  stripControlChars,
} from "../shared/defaults";
import {
  appendHighlightedText,
  appendQueryHighlightedText,
  applyAccentTokensToElement,
  applyMenuAccentTokensToElement,
  applySurfaceTokensToElement,
  clearNode,
  clearSurfaceTokensFromElement,
  createMonogramIcon,
  deriveAccentTokens,
  drawMonogramCanvas,
  el,
  folderIconShapes,
  isActiveElementInShadow,
  resolveEffectiveSurfaceTokens,
  svgIcon,
} from "../shared/dom";
import { isMetalFinishId } from "../shared/metal-renderer";
import { detectShortcutPlatform, formatShortcutChord } from "../shared/shortcuts";
import {
  clearSurfaceCanvas,
  getSurfaceFinishForSettings,
  renderSurfaceBarToCanvas,
} from "../shared/surface-renderer";
import { syncThemeEffectsStage } from "../shared/theme-effects";
import type {
  ApplyExtensionProfileResult,
  BarLayout,
  BgRequest,
  BookmarkClipboardSummary,
  BookmarkNode,
  BrowserThemeColors,
  Depth3DMode,
  ExtensionProfile,
  ExtensionProfileMode,
  ExtensionsStatePayload,
  FolderIconStyle,
  FolderSummary,
  InitStatePayload,
  InstalledExtensionInfo,
  OpenDisposition,
  PasteBookmarkResult,
  SearchResultItem,
  Settings,
  ThemeMode,
  TriggerExtensionShortcutResult,
  UndoExtensionProfileResult,
} from "../shared/types";
import { HOVER_BAR_CSS } from "./shadow-styles";

const HOST_TAG = "hoverbar-root";

export interface BarUIHooks {
  onBarEnter: () => void;
  onBarLeave: () => void;
  onLockChange: (reason: string, active: boolean) => void;
  onTogglePin: () => void;
  onMicroHandleHover: () => void;
  onMicroHandlePullDown: () => void;
  onMicroHandleDoubleClick: () => void;
  onRequestHide: () => void;
  onGeometryChange?: (patch: { barHeightPx: number; barMaxWidthPct: number }) => void;
}

async function sendBg<T>(req: BgRequest): Promise<T> {
  const res = (await chrome.runtime.sendMessage(req)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!res?.ok) {
    throw new Error(res && "error" in res ? res.error : "Hover Bar RPC failed");
  }
  return res.data;
}

function countFolderUrls(node: BookmarkNode): number {
  let total = node.url ? 1 : 0;
  if (node.children) {
    for (const child of node.children) {
      total += countFolderUrls(child);
    }
  }
  return total;
}

function countDirectChildren(node: BookmarkNode): number {
  if (!node.children) return 0;
  let total = 0;
  for (const child of node.children) {
    if (child.type !== "separator") total++;
  }
  return total;
}

function normalizePageUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    parsed.hash = "";
    const normalizedPath =
      parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, "") : parsed.pathname;
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${normalizedPath}${parsed.search}`;
  } catch {
    return "";
  }
}

function pointInTriangle(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

// Pre-built SVG template cache (cloned with cloneNode(true) — avoids repeated NS DOM creation)
const FOLDER_ICON_TEMPLATES: Record<FolderIconStyle, SVGSVGElement> = {
  chrome: svgIcon(folderIconShapes("chrome"), 15),
  filled: svgIcon(folderIconShapes("filled"), 15),
  minimal: svgIcon(folderIconShapes("minimal"), 15),
};

function cloneFolderIcon(style: FolderIconStyle): SVGSVGElement {
  return (FOLDER_ICON_TEMPLATES[style] ?? FOLDER_ICON_TEMPLATES.chrome).cloneNode(
    true,
  ) as SVGSVGElement;
}

const ICON_TEMPLATES = {
  folder: svgIcon(folderIconShapes("chrome"), 15),
  search: svgIcon(
    [
      { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
      { tag: "line", attrs: { x1: "20", y1: "20", x2: "16.65", y2: "16.65" } },
    ],
    14,
  ),
  pinOutline: svgIcon(
    [
      {
        attrs: {
          d: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z",
        },
      },
    ],
    14,
  ),
  pinFilled: svgIcon(
    [
      {
        attrs: {
          d: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z",
          fill: "currentColor",
        },
      },
    ],
    14,
  ),
  starOutline: svgIcon(
    [
      {
        attrs: {
          d: "M12 2.6l2.9 5.88 6.49.94-4.7 4.58 1.11 6.46L12 17.4l-5.8 3.06 1.11-6.46-4.7-4.58 6.49-.94L12 2.6z",
        },
      },
    ],
    14,
  ),
  starFilled: svgIcon(
    [
      {
        attrs: {
          d: "M12 2.6l2.9 5.88 6.49.94-4.7 4.58 1.11 6.46L12 17.4l-5.8 3.06 1.11-6.46-4.7-4.58 6.49-.94L12 2.6z",
          fill: "currentColor",
        },
      },
    ],
    14,
  ),
  plus: svgIcon(
    [
      { tag: "line", attrs: { x1: "12", y1: "5", x2: "12", y2: "19" } },
      { tag: "line", attrs: { x1: "5", y1: "12", x2: "19", y2: "12" } },
    ],
    15,
  ),
  chevronDoubleRight: svgIcon(
    [
      { tag: "polyline", attrs: { points: "6 17 11 12 6 7" } },
      { tag: "polyline", attrs: { points: "13 17 18 12 13 7" } },
    ],
    14,
  ),
  chevronRight: svgIcon([{ tag: "polyline", attrs: { points: "9 18 15 12 9 6" } }], 13),
  chevronDown: svgIcon([{ tag: "polyline", attrs: { points: "6 9 12 15 18 9" } }], 12),
  settings: svgIcon(
    [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
      {
        attrs: {
          d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
        },
      },
    ],
    14,
  ),
  puzzle: svgIcon(
    [
      {
        attrs: {
          d: "M5.5 6H9a2 2 0 1 1 4 0h3.5A1.5 1.5 0 0 1 18 7.5V11a2 2 0 1 1 0 4v3.5a1.5 1.5 0 0 1-1.5 1.5H13a2 2 0 1 0-4 0H5.5A1.5 1.5 0 0 1 4 18.5V15a2 2 0 1 0 0-4V7.5A1.5 1.5 0 0 1 5.5 6z",
        },
      },
    ],
    14,
  ),
  listView: svgIcon(
    [
      { tag: "line", attrs: { x1: "8", y1: "6", x2: "20", y2: "6" } },
      { tag: "line", attrs: { x1: "8", y1: "12", x2: "20", y2: "12" } },
      { tag: "line", attrs: { x1: "8", y1: "18", x2: "20", y2: "18" } },
      {
        tag: "circle",
        attrs: { cx: "4.5", cy: "6", r: "1", fill: "currentColor", stroke: "none" },
      },
      {
        tag: "circle",
        attrs: { cx: "4.5", cy: "12", r: "1", fill: "currentColor", stroke: "none" },
      },
      {
        tag: "circle",
        attrs: { cx: "4.5", cy: "18", r: "1", fill: "currentColor", stroke: "none" },
      },
    ],
    13,
  ),
  gridView: svgIcon(
    [
      { tag: "rect", attrs: { x: "3", y: "3", width: "7", height: "7", rx: "1.5" } },
      { tag: "rect", attrs: { x: "14", y: "3", width: "7", height: "7", rx: "1.5" } },
      { tag: "rect", attrs: { x: "3", y: "14", width: "7", height: "7", rx: "1.5" } },
      { tag: "rect", attrs: { x: "14", y: "14", width: "7", height: "7", rx: "1.5" } },
    ],
    13,
  ),
  shortcuts: svgIcon(
    [
      { tag: "rect", attrs: { x: "2", y: "5", width: "20", height: "14", rx: "2.5" } },
      { tag: "line", attrs: { x1: "6", y1: "9", x2: "6.01", y2: "9" } },
      { tag: "line", attrs: { x1: "10", y1: "9", x2: "10.01", y2: "9" } },
      { tag: "line", attrs: { x1: "14", y1: "9", x2: "14.01", y2: "9" } },
      { tag: "line", attrs: { x1: "18", y1: "9", x2: "18.01", y2: "9" } },
      { tag: "line", attrs: { x1: "8", y1: "15", x2: "16", y2: "15" } },
    ],
    13,
  ),
};

function cloneIcon(key: keyof typeof ICON_TEMPLATES): SVGSVGElement {
  return ICON_TEMPLATES[key].cloneNode(true) as SVGSVGElement;
}

// Local decoded ImageBitmap cache (bounded true LRU) for CSP-proof <canvas> favicon rendering
const bitmapCache = new Map<string, Promise<ImageBitmap | null>>();

function decodeFaviconBitmap(base64: string): Promise<ImageBitmap | null> {
  const cached = bitmapCache.get(base64);
  if (cached) {
    // Refresh recency for true LRU eviction
    bitmapCache.delete(base64);
    bitmapCache.set(base64, cached);
    return cached;
  }
  if (bitmapCache.size >= 160) {
    const oldest = bitmapCache.keys().next().value;
    if (oldest !== undefined) {
      const evicted = bitmapCache.get(oldest);
      bitmapCache.delete(oldest);
      void evicted?.then((bmp) => bmp?.close());
    }
  }
  const promise = (async (): Promise<ImageBitmap | null> => {
    try {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "image/png" });
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  })();
  bitmapCache.set(base64, promise);
  return promise;
}

/**
 * Renders origin-proxied favicon bytes onto a Retina <canvas> (100% immune to host img-src 'none' CSP
 * and requires zero web_accessible_resources), with instant WCAG-AA SVG monogram fallback.
 */
function renderFaviconEl(
  faviconData: string | undefined,
  monogram: string | undefined,
  hue: number | undefined,
): HTMLElement {
  const wrap = el("span", { className: "hb-item-icon" });
  wrap.appendChild(createMonogramIcon(monogram || "•", hue ?? 215, 16));

  if (faviconData && typeof createImageBitmap === "function") {
    void decodeFaviconBitmap(faviconData).then((bitmap) => {
      if (!bitmap || bitmap.width === 0 || !wrap.isConnected) return;
      const canvas = document.createElement("canvas");
      canvas.width = 48;
      canvas.height = 48;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      try {
        ctx.drawImage(bitmap, 0, 0, 48, 48);
      } catch {
        return;
      }
      clearNode(wrap);
      wrap.appendChild(canvas);
    });
  }
  return wrap;
}

// Separate bounded true-LRU ImageBitmap cache for extension icons (strict-CSP <canvas>, zero <img>)
const EXT_BITMAP_CACHE_MAX = 128;
const extBitmapCache = new Map<string, ImageBitmap>();
const extBitmapInflight = new Map<string, Promise<ImageBitmap | null>>();

function getCachedExtensionBitmap(base64: string): ImageBitmap | undefined {
  const hit = extBitmapCache.get(base64);
  if (!hit) return undefined;
  if (hit.width === 0) {
    extBitmapCache.delete(base64);
    return undefined;
  }
  // Refresh recency for true LRU eviction
  extBitmapCache.delete(base64);
  extBitmapCache.set(base64, hit);
  return hit;
}

function storeCachedExtensionBitmap(base64: string, bmp: ImageBitmap): void {
  if (extBitmapCache.has(base64)) {
    extBitmapCache.delete(base64);
  }
  extBitmapCache.set(base64, bmp);
  if (extBitmapCache.size > EXT_BITMAP_CACHE_MAX) {
    const oldest = extBitmapCache.keys().next().value;
    if (oldest !== undefined) {
      const evicted = extBitmapCache.get(oldest);
      extBitmapCache.delete(oldest);
      evicted?.close();
    }
  }
}

function decodeExtensionBitmap(base64: string): Promise<ImageBitmap | null> {
  const ready = getCachedExtensionBitmap(base64);
  if (ready) return Promise.resolve(ready);
  const inflight = extBitmapInflight.get(base64);
  if (inflight) return inflight;

  const promise = (async (): Promise<ImageBitmap | null> => {
    try {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "image/png" });
      const bmp = await createImageBitmap(blob);
      if (bmp && bmp.width > 0) {
        storeCachedExtensionBitmap(base64, bmp);
        return bmp;
      }
      return null;
    } catch {
      return null;
    } finally {
      extBitmapInflight.delete(base64);
    }
  })();
  extBitmapInflight.set(base64, promise);
  return promise;
}

/**
 * Synchronously paints a cached extension ImageBitmap (zero monogram flash on filter/toggle!) or
 * a deterministic WCAG-AA monogram onto a 48×48 <canvas>, then upgrades in-place when decoded.
 */
function createExtensionIconCanvas(ext: InstalledExtensionInfo): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "hb-ext-icon";
  canvas.width = 48;
  canvas.height = 48;
  canvas.setAttribute("aria-hidden", "true");

  const cachedBmp = ext.iconBase64 ? getCachedExtensionBitmap(ext.iconBase64) : undefined;
  if (cachedBmp) {
    const ctx = canvas.getContext("2d");
    if (ctx) {
      try {
        ctx.drawImage(cachedBmp, 0, 0, 48, 48);
        return canvas;
      } catch {
        // Fall through to monogram + fresh decode if bitmap was invalidated
      }
    }
  }

  drawMonogramCanvas(canvas, ext.monogram || ext.shortName || ext.name, ext.hue);

  if (ext.iconBase64 && typeof createImageBitmap === "function") {
    void decodeExtensionBitmap(ext.iconBase64).then((bitmap) => {
      if (!bitmap || bitmap.width === 0 || !canvas.isConnected) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      try {
        ctx.clearRect(0, 0, 48, 48);
        ctx.drawImage(bitmap, 0, 0, 48, 48);
      } catch {
        // Keep monogram fallback if bitmap was evicted/closed
      }
    });
  }
  return canvas;
}

interface OpenMenuEntry {
  level: number;
  folderId: string;
  element: HTMLElement;
  anchorEl: HTMLElement;
}

interface ContextMenuAction {
  label: string;
  icon?: keyof typeof ICON_TEMPLATES;
  iconActive?: boolean;
  shortcut?: string;
  ariaKeyshortcuts?: string;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  sep?: boolean;
  submenu?: ContextMenuAction[];
  run?: () => void;
}

interface TooltipSpec {
  kind: "bookmark" | "folder" | "extension";
  title: string;
  sub?: string;
  kbd?: string;
  preferredPlacement: "bottom" | "side";
  coldDelayMs: number;
}

/**
 * Full-featured, closed Shadow DOM + Top-Layer (popover="manual") Hover Bar UI.
 * Zero innerHTML, zero web_accessible_resources, px-only CSS, batched reflow-free layout,
 * safe-triangle submenus, full keyboard/ARIA navigation, and bubble-phase event firewall.
 */
export class HoverBarUI {
  private host: HTMLElement;
  private shadow: ShadowRoot;
  private root: HTMLElement;
  private layer: HTMLElement;
  private stage: HTMLElement;
  private microHandle: HTMLButtonElement;
  private bar: HTMLElement;
  private metalCanvasEl: HTMLCanvasElement;
  private lastSurfaceBarHex: string | undefined = undefined;
  private fxStageEl: HTMLElement;
  private barSheenEl: HTMLElement;
  private workspaceBtn: HTMLButtonElement;
  private itemsEl: HTMLElement;
  private hoverPillEl: HTMLElement;
  private dropLineEl: HTMLElement;
  private actionsEl: HTMLElement;
  private overflowBtn: HTMLButtonElement;
  private pinnedExtStripEl: HTMLElement;
  private tooltipEl: HTMLElement;
  private tooltipTitleEl: HTMLElement;
  private tooltipKbdEl: HTMLElement;
  private tooltipKbdLabelEl: HTMLElement;
  private tooltipSubEl: HTMLElement;
  private liveStatusEl: HTMLElement;
  private extensionsBtn: HTMLButtonElement;
  private searchWrap: HTMLElement;
  private searchInput: HTMLInputElement;
  private searchBtn: HTMLButtonElement;
  private quickBookmarkBtn: HTMLButtonElement;
  private actionDividerEl: HTMLElement;
  private pinBtn: HTMLButtonElement;
  private settingsBtn: HTMLButtonElement;
  private resizeHandleSw: HTMLButtonElement;
  private resizeHandleSe: HTMLButtonElement;
  private resizeHudEl: HTMLElement;
  private toastEl: HTMLElement;
  private dialogEl: HTMLDialogElement;

  private hooks: BarUIHooks;
  private state: InitStatePayload | null = null;
  private settings: Settings;
  private browserTheme: BrowserThemeColors | null = null;
  private activeFolderId = "";
  private isOpen = false;
  private isPinned = false;
  private disabledOrSuppressed = false;
  private effectiveDark = false;
  private zoom = 1;
  private stateRevision = 0;
  private stateEpoch: string | undefined = undefined;
  private stateDirty = false;
  private clipboardSummary: BookmarkClipboardSummary | null = null;
  private lastFetchedUrl = "";
  private refreshSeq = 0;
  private searchSeq = 0;
  private lastSearchQuery = "";
  private dialogFolderSeq = 0;
  private lastLayoutWidth = -1;
  private lastLayoutMultiline = false;
  private lastLayoutWheelScroll = false;
  private wheelScrollActive = false;
  private lastAdaptiveMax = "";
  private layoutRafId: number | null = null;
  private scrollOverflowRafId: number | null = null;
  private spatialRafId: number | null = null;
  private resizeMetalRafId: number | null = null;
  private activeCornerResize: {
    corner: "sw" | "se";
    pointerId: number;
    handleEl: HTMLElement;
    barTop: number;
    minWidthPx: number;
    maxHeightPx: number;
    viewportW: number;
    currentHeightPx: number;
    currentWidthPct: number;
    moved: boolean;
  } | null = null;
  private pillRafId: number | null = null;
  private pillSnapClearRafId: number | null = null;
  private hidePopoverTimer: number | null = null;
  private microHoverTimer: number | null = null;
  private barHoverSwitchTimer: number | null = null;
  private suppressHoverSwitchUntil = 0;
  private lastBarPtrX = Number.NaN;
  private lastBarPtrY = Number.NaN;
  private submenuHoverTimer: number | null = null;
  private dragHoverFolderTimer: number | null = null;
  private pillHideTimer: number | null = null;
  private starPopTimer: number | null = null;
  private pinAnimTimer: number | null = null;
  private searchTimer: number | null = null;
  private toastTimer: number | null = null;
  private toastLeaveTimer: number | null = null;
  private toastRemainingMs = 0;
  private toastStartedAt = 0;
  private toastForceBottom = false;

  // v1.6–v1.7 Extensions Drawer, Profiles & Pinned Quick-Pills state
  private extensionsPanelEl: HTMLElement | null = null;
  private extensionsShellEl: HTMLElement | null = null;
  private extensionsBodyEl: HTMLElement | null = null;
  private extensionsSearchInput: HTMLInputElement | null = null;
  private extensionsProfilesEl: HTMLElement | null = null;
  private extensionsSaveInlineBtn: HTMLButtonElement | null = null;
  private extensionsTabsEl: HTMLElement | null = null;
  private extensionsPreviewEl: HTMLElement | null = null;
  private extensionsViewBtn: HTMLButtonElement | null = null;
  private extensionsCache: ExtensionsStatePayload | null = null;
  private extensionsFetchSeq = 0;
  private extensionsBarFetchInFlight = false;
  private extensionsFilterTab: "all" | "enabled" | "disabled" = "all";
  private extensionsFilterQuery = "";
  private extensionsOpenedByHover = false;
  private extensionsOpenedAt = 0;
  private extensionsCornerGrace = false;
  private extensionsPointerInside = false;
  private extensionsOpenTimer: number | null = null;
  private extensionsCloseTimer: number | null = null;
  private extensionsCornerRafId: number | null = null;
  private lastExtLeaveX = Number.NaN;
  private lastExtLeaveY = Number.NaN;
  private lastExtPanelRect: DOMRect | null = null;
  private extensionsAnchorPoint: { x: number; y: number } | null = null;
  private extensionsPendingToggleIds = new Set<string>();
  private extensionsPreviewId: string | null = null;
  private tooltipAnchorEl: HTMLElement | null = null;
  private tooltipTimer: number | null = null;
  private tooltipVisible = false;
  private tooltipLastHiddenAt = 0;
  private pinnedStripActiveExtId: string | null = null;
  private lastPinnedStripKey = "";

  private barRect: DOMRect | null = null;
  private barDragRectCache: {
    scrollLeft: number;
    count: number;
    ts: number;
    rects: DOMRect[];
  } | null = null;
  private menuDragRectCache: {
    menu: HTMLElement;
    scrollTop: number;
    count: number;
    ts: number;
    rects: DOMRect[];
  } | null = null;
  private pendingPtrX = 0;
  private pendingPtrY = 0;
  private activePillTarget: HTMLElement | null = null;
  private pillVisible = false;
  private pendingStarPop = false;
  private starPopCleanup: (() => void) | null = null;
  private pinAnimCleanup: (() => void) | null = null;

  private nodeById = new Map<string, BookmarkNode>();
  private submenuRowMeta = new WeakMap<HTMLElement, { node: BookmarkNode; nextLevel: number }>();
  private overflowItems: BookmarkNode[] = [];
  private openMenus: OpenMenuEntry[] = [];
  private contextMenuEl: HTMLElement | null = null;
  private contextSubMenuEl: HTMLElement | null = null;
  private contextSubAnchorEl: HTMLElement | null = null;
  private contextSubTimer: number | null = null;
  private contextPrevFocusEl: HTMLElement | null = null;
  private searchMenuEl: HTMLElement | null = null;
  private quickSettingsMenuEl: HTMLElement | null = null;
  private searchResults: SearchResultItem[] = [];
  private searchSelectedIdx = 0;
  private activeDrag: {
    id: string;
    node: BookmarkNode;
    sourceEl: HTMLElement | null;
    fromMenu: boolean;
  } | null = null;
  private dragStartRafId: number | null = null;
  private dragHoverFolderId: string | null = null;
  private dragSpringTargetEl: HTMLElement | null = null;
  private dragEdgeScrollRafId: number | null = null;
  private dragEdgeScrollTarget: HTMLElement | null = null;
  private dragEdgeScrollDir: -1 | 0 | 1 = 0;
  private dragEdgeScrollAxis: "x" | "y" = "x";
  private externalDragCloseTimer: number | null = null;
  private externalDragLockActive = false;
  private dropLineVisible = false;
  private dropLineSnapClearRafId: number | null = null;
  private dropOccurredInside = false;
  private reorderInFlight = false;
  private activeDragOverEl: HTMLElement | null = null;
  private activeDragOverPos: string | null = null;
  private lastMenuPtrX = 0;
  private lastMenuPtrY = 0;
  private prevFocusEl: Element | null = null;
  private resizeObserver: ResizeObserver;
  private themeMedia: MediaQueryList;
  private reducedMotionMedia: MediaQueryList;

  constructor(initialSettings: Settings, hooks: BarUIHooks) {
    this.settings = initialSettings;
    this.hooks = hooks;

    this.host = document.createElement(HOST_TAG);
    this.shadow = this.host.attachShadow({ mode: "closed" });

    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(HOVER_BAR_CSS);
      this.shadow.adoptedStyleSheets = [sheet];
    } catch {
      const styleTag = document.createElement("style");
      styleTag.textContent = HOVER_BAR_CSS;
      this.shadow.appendChild(styleTag);
    }

    this.root = el("div", { className: "hb-root" });
    this.layer = el("div", { className: "hb-layer", attrs: { popover: "manual" } });
    this.stage = el("div", { className: "hb-zoom-stage" });

    // Bubble-phase firewall (SEC-05): never leak shadow keystrokes/input/IME/drag events to host page JS
    const stopBubble = (e: Event) => e.stopPropagation();
    for (const evName of [
      "keydown",
      "keyup",
      "keypress",
      "input",
      "beforeinput",
      "compositionstart",
      "compositionupdate",
      "compositionend",
      "textInput",
      "paste",
      "copy",
      "cut",
      "dragstart",
      "dragend",
    ]) {
      this.root.addEventListener(evName, stopBubble);
    }
    // Handle Escape & "/" inside Shadow DOM cleanly even though keydown bubbling is stopped at this.root
    this.root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        this.handleEscapeKey(e);
        return;
      }
      if (
        e.key === "/" &&
        this.isOpen &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !this.dialogEl.open
      ) {
        const active = this.shadow.activeElement;
        const inEditable =
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          active instanceof HTMLSelectElement ||
          (active instanceof HTMLElement && active.isContentEditable);
        if (!inEditable) {
          if (this.extensionsPanelEl && this.extensionsSearchInput) {
            e.preventDefault();
            this.extensionsSearchInput.focus();
            this.extensionsSearchInput.select();
            return;
          }
          if (this.searchWrap.hidden) {
            e.preventDefault();
            this.openSearch();
          }
        }
      }
    });

    // Accessible Micro-Grip Pull-Down Handle (<button>)
    this.microHandle = el("button", {
      className: "hb-micro-handle",
      type: "button",
      title: "Hover, pull down, or double-click to show/pin Hover Bar",
      attrs: { "aria-label": "Reveal Hover Bar", hidden: "" },
    });
    this.setupMicroHandleGestures();

    // Workspace Switcher
    this.workspaceBtn = el("button", {
      className: "hb-workspace-btn",
      type: "button",
      title: "Switch bookmark bar folder",
      attrs: { "aria-haspopup": "menu", "aria-expanded": "false", hidden: "" },
    });
    this.workspaceBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleWorkspaceMenu(false);
    });
    this.workspaceBtn.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "touch") return;
      if (this.openMenus.length > 0 && this.openMenus[0]?.folderId !== "__workspace__") {
        this.scheduleBarHoverSwitch(() => this.openWorkspaceMenu(false));
      }
    });
    this.workspaceBtn.addEventListener("pointerleave", () => {
      this.clearBarHoverSwitchTimer();
    });

    // Main items track (event delegation — minimal listeners regardless of bookmark count!)
    this.hoverPillEl = el("span", {
      className: "hb-hover-pill",
      attrs: { "aria-hidden": "true" },
    });
    this.dropLineEl = el("span", {
      className: "hb-drop-line",
      attrs: { "aria-hidden": "true" },
    });
    this.itemsEl = el("div", {
      className: "hb-items",
      attrs: { role: "menubar", "aria-label": "Bookmarks" },
    });
    this.setupBarItemsDelegation();

    // Overflow » button
    this.overflowBtn = el(
      "button",
      {
        className: "hb-icon-btn",
        type: "button",
        title: "More bookmarks",
        attrs: {
          "aria-label": "More bookmarks",
          "aria-haspopup": "menu",
          "aria-expanded": "false",
          hidden: "",
        },
      },
      cloneIcon("chevronDoubleRight"),
    );
    this.overflowBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleOverflowMenu(false);
    });
    this.overflowBtn.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "touch") return;
      if (
        this.openMenus.length > 0 &&
        this.openMenus[0]?.folderId !== "__overflow__" &&
        this.overflowItems.length > 0
      ) {
        this.scheduleBarHoverSwitch(() => this.openOverflowMenu(false));
      }
    });
    this.overflowBtn.addEventListener("pointerleave", () => {
      this.clearBarHoverSwitchTimer();
    });
    this.overflowBtn.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.activeDrag) {
        this.touchExternalDragKeepalive();
      }
      if (
        this.activeDrag &&
        this.isInvalidMoveTarget(this.activeDrag.node, null, this.activeFolderId)
      ) {
        this.clearDragHighlight();
        this.cancelDragHoverFolder();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
        return;
      }
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = this.activeDrag ? "move" : "copy";
      }
      if (this.activeDragOverEl !== this.overflowBtn || this.activeDragOverPos !== "into") {
        this.clearDragHighlight();
        this.overflowBtn.dataset.dragOver = "into";
        this.activeDragOverEl = this.overflowBtn;
        this.activeDragOverPos = "into";
      }
      if (this.overflowItems.length > 0 && this.openMenus[0]?.folderId !== "__overflow__") {
        this.scheduleDragSpringLoad("__overflow__", this.overflowBtn, 350, () => {
          this.openOverflowMenu(false);
        });
      }
    });
    this.overflowBtn.addEventListener("dragleave", (e) => {
      const related = e.relatedTarget as Node | null;
      if (related && this.overflowBtn.contains(related)) return;
      if (this.activeDragOverEl === this.overflowBtn) {
        this.clearDragHighlight();
      }
      if (this.dragHoverFolderId === "__overflow__") {
        this.cancelDragHoverFolder();
      }
    });
    this.overflowBtn.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cancelDragHoverFolder();
      this.clearDragHighlight();
      this.dropOccurredInside = true;
      void this.handleDropTarget(e.dataTransfer, null, null, this.activeFolderId);
    });

    // Extensions Puzzle Button (hover-to-expand + sticky click/keyboard trigger)
    this.extensionsBtn = el(
      "button",
      {
        className: "hb-icon-btn hb-ext-btn",
        type: "button",
        title: "Extensions",
        attrs: {
          "aria-label": "Extensions",
          "aria-haspopup": "dialog",
          "aria-expanded": "false",
        },
      },
      cloneIcon("puzzle"),
    );
    this.extensionsBtn.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "touch") return;
      this.extensionsPointerInside = true;
      this.clearExtensionsCloseTimer();
      this.extensionsCornerGrace = false;
      this.lastExtLeaveX = Number.NaN;
      this.lastExtLeaveY = Number.NaN;
      this.lastExtPanelRect = null;
      if (!this.settings.extensionsExpandOnHover) return;
      if (this.extensionsPanelEl !== null) return;
      this.clearExtensionsOpenTimer();
      const otherMenuOpen = this.openMenus.length > 0 || this.searchMenuEl !== null;
      const delay = otherMenuOpen ? 45 : 95;
      this.extensionsOpenTimer = window.setTimeout(() => {
        this.extensionsOpenTimer = null;
        if (!this.isOpen || this.extensionsPanelEl !== null || this.extensionsBtn.hidden) return;
        void this.openExtensionsPanel({ trigger: "hover" });
      }, delay);
    });
    this.extensionsBtn.addEventListener("pointerleave", (e) => {
      this.clearExtensionsOpenTimer();
      const related = e.relatedTarget as Node | null;
      const movingIntoPanel = Boolean(related && this.extensionsPanelEl?.contains(related));
      if (!movingIntoPanel) {
        this.extensionsPointerInside = false;
      }
      if (this.extensionsPanelEl && this.extensionsOpenedByHover) {
        if (movingIntoPanel) {
          return;
        }
        this.lastExtLeaveX = e.clientX;
        this.lastExtLeaveY = e.clientY;
        this.lastExtPanelRect = this.extensionsPanelEl.getBoundingClientRect();
        this.scheduleExtensionsHoverClose(180);
      }
    });
    this.extensionsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.clearExtensionsOpenTimer();
      this.clearExtensionsCloseTimer();
      const fromKeyboard = e.detail === 0;
      if (!this.extensionsPanelEl) {
        void this.openExtensionsPanel({ trigger: "click", focusFirst: fromKeyboard });
        return;
      }
      if (this.extensionsOpenedByHover && performance.now() - this.extensionsOpenedAt < 350) {
        this.extensionsOpenedByHover = false;
        this.extensionsCornerGrace = false;
        this.lastExtLeaveX = Number.NaN;
        this.lastExtLeaveY = Number.NaN;
        this.lastExtPanelRect = null;
        if (fromKeyboard) {
          this.focusExtensionsPanelFirst();
        }
        return;
      }
      this.closeExtensionsPanel(fromKeyboard);
    });

    // Inline Search Box with Combobox ARIA
    this.searchInput = el("input", {
      className: "hb-search-input",
      type: "search",
      attrs: {
        role: "combobox",
        "aria-expanded": "false",
        "aria-autocomplete": "list",
        "aria-controls": "hb-search-listbox",
        "aria-label": "Search all bookmarks",
        placeholder: "Search all bookmarks…",
        autocomplete: "off",
        spellcheck: "false",
      },
    });
    this.searchWrap = el(
      "div",
      { className: "hb-search-wrap", attrs: { hidden: "" } },
      this.searchInput,
    );
    this.setupSearchHandlers();

    this.searchBtn = el(
      "button",
      {
        className: "hb-icon-btn",
        type: "button",
        title: "Search all bookmarks (/)",
        attrs: { "aria-label": "Search all bookmarks" },
      },
      cloneIcon("search"),
    );
    this.searchBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openSearch();
    });

    this.quickBookmarkBtn = el(
      "button",
      {
        className: "hb-icon-btn",
        type: "button",
        title: "Bookmark this page",
        attrs: {
          "aria-label": "Bookmark this page",
          "aria-haspopup": "menu",
          "aria-expanded": "false",
        },
      },
      cloneIcon("plus"),
    );
    this.quickBookmarkBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.handleQuickBookmarkClick();
    });
    this.quickBookmarkBtn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.openQuickBookmarkFolderPicker(false, undefined, false);
    });

    this.pinBtn = el(
      "button",
      {
        className: "hb-icon-btn hb-pin-btn",
        type: "button",
        title: "Pin / Unpin bar (or double-click bar)",
        attrs: { "aria-label": "Pin Hover Bar open", "aria-pressed": "false" },
      },
      cloneIcon("pinOutline"),
    );
    this.pinBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.hooks.onTogglePin();
    });

    this.settingsBtn = el(
      "button",
      {
        className: "hb-icon-btn hb-settings-btn",
        type: "button",
        title: "Quick Settings",
        attrs: {
          "aria-label": "Hover Bar Settings",
          "aria-haspopup": "menu",
          "aria-expanded": "false",
        },
      },
      cloneIcon("settings"),
    );
    this.settingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleQuickSettingsMenu(e.detail === 0);
    });

    this.pinnedExtStripEl = el("div", {
      className: "hb-pinned-ext-strip",
      attrs: { role: "group", "aria-label": "Pinned extensions", hidden: "" },
    });
    this.setupPinnedExtensionsStripDelegation();

    this.tooltipTitleEl = el("span", { className: "hb-tooltip-title" });
    this.tooltipKbdLabelEl = el("span", { className: "hb-kbd-label" });
    this.tooltipKbdEl = el(
      "kbd",
      {
        className: "hb-kbd hb-kbd-sm",
        attrs: { hidden: "" },
      },
      this.tooltipKbdLabelEl,
    );
    const tooltipHead = el(
      "div",
      { className: "hb-tooltip-head" },
      this.tooltipTitleEl,
      this.tooltipKbdEl,
    );
    this.tooltipSubEl = el("div", {
      className: "hb-tooltip-sub",
      attrs: { dir: "ltr", hidden: "" },
    });
    this.tooltipEl = el(
      "div",
      {
        id: "hb-tooltip",
        className: "hb-tooltip",
        dataset: { kind: "bookmark", placement: "bottom" },
        attrs: { role: "tooltip", hidden: "" },
      },
      tooltipHead,
      this.tooltipSubEl,
    );

    this.liveStatusEl = el("div", {
      className: "hb-sr-only",
      attrs: { role: "status", "aria-live": "polite", "aria-atomic": "true" },
    });

    this.actionDividerEl = el("span", {
      className: "hb-action-divider",
      attrs: { "aria-hidden": "true", hidden: "" },
    });

    this.actionsEl = el(
      "div",
      { className: "hb-actions" },
      this.extensionsBtn,
      this.searchWrap,
      this.searchBtn,
      this.quickBookmarkBtn,
      this.actionDividerEl,
      this.pinBtn,
      this.settingsBtn,
    );

    const gripStrip = el("div", {
      className: "hb-grip-strip",
      title: "Double-click to pin or auto-hide Hover Bar",
    });
    gripStrip.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      if (this.settings.doubleClickPin) {
        this.hooks.onTogglePin();
      }
    });

    this.metalCanvasEl = el("canvas", {
      className: "hb-metal-canvas",
      attrs: { "aria-hidden": "true" },
    });
    this.metalCanvasEl.hidden = true;

    this.fxStageEl = el("div", {
      className: "hb-fx-stage",
      attrs: { "aria-hidden": "true" },
    });

    this.barSheenEl = el("div", {
      className: "hb-bar-sheen",
      attrs: { "aria-hidden": "true" },
    });

    this.resizeHandleSw = el("button", {
      className: "hb-resize-handle",
      type: "button",
      title: "Drag corner to resize · Double-click to reset",
      dataset: { corner: "sw" },
      attrs: {
        "aria-label": "Drag bottom-left corner to resize bookmarks bar (double-click to reset)",
        tabindex: "-1",
      },
    });
    this.resizeHandleSe = el("button", {
      className: "hb-resize-handle",
      type: "button",
      title: "Drag corner to resize · Double-click to reset",
      dataset: { corner: "se" },
      attrs: {
        "aria-label": "Drag bottom-right corner to resize bookmarks bar (double-click to reset)",
        tabindex: "-1",
      },
    });
    this.resizeHudEl = el("div", {
      className: "hb-resize-hud",
      attrs: { "aria-hidden": "true", hidden: "" },
    });
    this.setupCornerResizeHandle(this.resizeHandleSw, "sw");
    this.setupCornerResizeHandle(this.resizeHandleSe, "se");

    this.bar = el(
      "div",
      {
        className: "hb-bar",
        attrs: {
          role: "toolbar",
          "aria-label": "Hover Bar Bookmarks",
          "data-open": "false",
          tabindex: "-1",
        },
      },
      this.metalCanvasEl,
      this.fxStageEl,
      this.barSheenEl,
      this.workspaceBtn,
      this.itemsEl,
      this.overflowBtn,
      this.pinnedExtStripEl,
      this.actionsEl,
      gripStrip,
      this.resizeHandleSw,
      this.resizeHandleSe,
      this.resizeHudEl,
    );

    this.bar.addEventListener("keydown", (e) => this.handleBarKeyDown(e));

    this.bar.addEventListener("dblclick", (e) => {
      const target = e.target as HTMLElement | null;
      if (!this.settings.doubleClickPin || !target) return;
      if (target === this.bar || target === this.itemsEl) {
        e.stopPropagation();
        this.hooks.onTogglePin();
      }
    });

    this.bar.addEventListener("contextmenu", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      // Preserve native Cut/Copy/Paste context menu inside the search box
      if (target?.closest(".hb-search-wrap")) return;
      // Bookmark/folder items & pinned extension pills handle their own contextmenu
      if (target?.closest(".hb-item") || target?.closest(".hb-pinned-ext-pill")) return;
      e.preventDefault();
      e.stopPropagation();
      let x = e.clientX;
      let y = e.clientY;
      if (x === 0 && y === 0) {
        const rect = (target ?? this.bar).getBoundingClientRect();
        x = rect.left;
        y = rect.bottom + 4;
      }
      this.openBarBackgroundContextMenu(x, y, target instanceof HTMLElement ? target : this.bar);
    });

    this.bar.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "touch") {
        this.barRect = null;
      }
      if (this.extensionsCornerGrace && this.extensionsPanelEl) {
        this.extensionsCornerGrace = false;
        this.lastExtLeaveX = e.clientX;
        this.lastExtLeaveY = e.clientY;
        this.lastExtPanelRect = this.extensionsPanelEl.getBoundingClientRect();
        if (this.extensionsCloseTimer !== null) {
          this.scheduleExtensionsHoverClose(180);
        }
      }
      this.hooks.onBarEnter();
    });
    this.bar.addEventListener("pointermove", (e) => this.handleBarPointerMove(e), {
      passive: true,
    });
    this.bar.addEventListener("pointerleave", (e) => {
      this.resetBarSpatialEffects();
      if (this.extensionsPanelEl && this.extensionsOpenedByHover) {
        const related = e.relatedTarget as Node | null;
        if (!related || !this.extensionsPanelEl.contains(related)) {
          if (this.extensionsCloseTimer === null) {
            this.scheduleExtensionsHoverClose(180);
          }
        }
      }
      this.handlePointerLeaveSurface(e);
    });
    this.bar.addEventListener(
      "wheel",
      (e) => {
        if (!this.isOpen || this.isResizing() || this.root.dataset.multiline === "true") return;
        const target = e.target instanceof Element ? e.target : null;
        if (target?.closest(".hb-menu, .hb-dialog, .hb-search-input")) return;

        const barRect = this.bar.getBoundingClientRect();
        const inRightThird =
          barRect.width > 0 && e.clientX >= barRect.left + barRect.width * (2 / 3);
        if (!inRightThird) return;

        const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (rawDelta === 0) return;

        // Avoid double-scrolling if itemsEl's own scroll-mode wheel handler already handled it
        if (e.defaultPrevented) return;

        this.hideTooltip(false);

        if (this.settings.overflowMode === "menu" && !this.wheelScrollActive) {
          const hasOverflow =
            this.overflowItems.length > 0 ||
            this.itemsEl.scrollWidth > this.itemsEl.clientWidth + 1;
          if (!hasOverflow || rawDelta <= 0) return;
          this.wheelScrollActive = true;
          this.root.dataset.wheelScroll = "true";
          const children = this.getFlowItemChildren();
          for (const child of children) {
            if (child.hidden) child.hidden = false;
          }
          this.overflowBtn.hidden = true;
          this.syncActionsVisibility();
        }

        if (this.settings.overflowMode === "scroll" || this.wheelScrollActive) {
          const maxScroll = Math.max(0, this.itemsEl.scrollWidth - this.itemsEl.clientWidth);
          if (maxScroll <= 0 && !this.wheelScrollActive) return;
          e.preventDefault();
          const nextLeft = Math.max(0, Math.min(maxScroll, this.itemsEl.scrollLeft + rawDelta));
          this.itemsEl.scrollLeft = nextLeft;
          this.hideHoverPill(false);
          if (this.openMenus.length > 0 || this.contextMenuEl || this.quickSettingsMenuEl) {
            this.closeAllMenus();
          }

          if (this.wheelScrollActive && rawDelta < 0 && this.itemsEl.scrollLeft <= 1) {
            this.itemsEl.scrollLeft = 0;
            this.wheelScrollActive = false;
            delete this.root.dataset.wheelScroll;
            this.layoutItemsAndOverflow(true);
            return;
          }

          this.updateScrollOverflowState();
        }
      },
      { passive: false },
    );
    this.bar.addEventListener("transitionend", (e) => {
      if (
        e.target === this.bar &&
        e.propertyName === "transform" &&
        this.bar.dataset.tilting !== "true"
      ) {
        this.barRect = null;
      }
    });

    this.toastEl = el("div", {
      className: "hb-toast",
      attrs: { role: "status", "aria-live": "polite", "aria-atomic": "true", hidden: "" },
    });
    this.toastEl.addEventListener("pointerenter", () => {
      this.pauseToastTimer();
      this.hooks.onBarEnter();
    });
    this.toastEl.addEventListener("pointerleave", (e) => {
      if (!this.toastEl.contains(this.shadow.activeElement)) {
        this.resumeToastTimer();
      }
      this.handlePointerLeaveSurface(e);
    });
    this.toastEl.addEventListener("focusin", () => this.pauseToastTimer());
    this.toastEl.addEventListener("focusout", (e) => {
      const next = e.relatedTarget as Node | null;
      if (!next || !this.toastEl.contains(next)) {
        this.resumeToastTimer();
      }
    });

    this.dialogEl = document.createElement("dialog");
    this.dialogEl.className = "hb-dialog";
    this.dialogEl.addEventListener("close", () => {
      this.hooks.onLockChange("modal", false);
      this.restorePreviousFocus();
    });

    this.stage.appendChild(this.microHandle);
    this.stage.appendChild(this.bar);
    this.stage.appendChild(this.toastEl);
    this.stage.appendChild(this.tooltipEl);
    this.stage.appendChild(this.liveStatusEl);
    this.layer.appendChild(this.stage);
    this.root.appendChild(this.layer);
    this.root.appendChild(this.dialogEl);
    this.shadow.appendChild(this.root);

    document.documentElement.appendChild(this.host);

    this.themeMedia = window.matchMedia("(prefers-color-scheme: dark)");
    this.themeMedia.addEventListener("change", this.handleThemeChange);
    this.reducedMotionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.reducedMotionMedia.addEventListener("change", this.handleReducedMotionChange);

    this.resizeObserver = new ResizeObserver(() => {
      this.barRect = null;
      if (this.activeCornerResize !== null) return;
      if (this.isOpen && this.state) {
        this.scheduleLayout(false);
      }
      if (this.isOpen) {
        this.syncMetalCanvas();
      }
    });
    this.resizeObserver.observe(this.bar);
    this.resizeObserver.observe(this.itemsEl);
    this.resizeObserver.observe(this.stage);

    window.addEventListener("pointerdown", this.handleGlobalPointerDown, {
      capture: true,
      passive: true,
    });
    window.addEventListener("dragend", this.handleGlobalDragEnd, { capture: true });
    window.addEventListener("keydown", this.handleGlobalKeyDown, { capture: false });
    window.addEventListener("keydown", this.handleGlobalAltSlashCapture, { capture: true });
    window.addEventListener("blur", this.handleWindowBlur);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);

    this.applyAppearance();
    this.syncMicroHandleVisibility();
  }

  public isResizing(): boolean {
    return this.activeCornerResize !== null;
  }

  public resetBarScroll(announce = false): void {
    this.itemsEl.scrollLeft = 0;
    this.itemsEl.scrollTop = 0;
    this.wheelScrollActive = false;
    delete this.root.dataset.wheelScroll;
    delete this.itemsEl.dataset.scrollLeft;
    delete this.itemsEl.dataset.scrollRight;
    this.layoutItemsAndOverflow(true);
    if (this.settings.overflowMode === "scroll" && this.root.dataset.multiline !== "true") {
      this.updateScrollOverflowState();
    }
    if (announce) {
      this.showToast("Bookmarks bar scroll reset", undefined, 1800);
    }
  }

  private scheduleResizeMetalCanvasSync(): void {
    if (this.resizeMetalRafId !== null) return;
    this.resizeMetalRafId = window.requestAnimationFrame(() => {
      this.resizeMetalRafId = null;
      if (this.isOpen) {
        this.syncMetalCanvas();
      }
    });
  }

  private setupCornerResizeHandle(handleEl: HTMLButtonElement, corner: "sw" | "se"): void {
    handleEl.addEventListener("pointerdown", (e) => {
      if (
        !this.settings.allowCornerResize ||
        e.button !== 0 ||
        !this.isOpen ||
        this.disabledOrSuppressed ||
        this.dialogEl.open ||
        this.activeDrag !== null ||
        this.root.dataset.preview === "true"
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();

      if (this.activeCornerResize !== null) {
        this.endCornerResize(false);
      }

      // Lock HoverIntentController before closing open menus so the bar never closes mid-drag
      this.hooks.onLockChange("resize", true);
      this.hideTooltip(false);
      this.hideHoverPill(true);
      this.closeAllMenus();
      this.closeContextMenu();
      this.resetBarSpatialEffects();

      const zoom = Math.max(0.25, this.zoom);
      const viewportW = Math.max(1, window.innerWidth);
      const stageW = Math.max(1, viewportW * zoom);
      const barRect = this.bar.getBoundingClientRect();
      const firstItem = this.itemsEl.querySelector<HTMLElement>(".hb-item");
      const firstItemW = firstItem && firstItem.offsetWidth > 0 ? firstItem.offsetWidth : 88;
      const actionsW =
        !this.actionsEl.hidden && this.actionsEl.offsetWidth > 0 ? this.actionsEl.offsetWidth : 44;
      const minWidthPx = Math.max(
        148,
        Math.min(Math.min(320, stageW), Math.ceil(firstItemW + actionsW + 28)),
      );
      const maxHeightPx = Math.max(48, Math.min(540, Math.floor(window.innerHeight * 0.5 * zoom)));
      const currentHeightPx = Math.max(24, Math.min(maxHeightPx, this.settings.barHeightPx));
      const currentWidthPct = Math.max(10, Math.min(100, this.settings.barMaxWidthPct));

      this.activeCornerResize = {
        corner,
        pointerId: e.pointerId,
        handleEl,
        barTop: barRect.top,
        minWidthPx,
        maxHeightPx,
        viewportW,
        currentHeightPx,
        currentWidthPct,
        moved: false,
      };

      try {
        handleEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture errors on synthetic or unsupported events
      }
      window.addEventListener("pointermove", this.handleCornerResizePointerMove, { capture: true });
      window.addEventListener("pointerup", this.handleCornerResizePointerUp, { capture: true });
      window.addEventListener("pointercancel", this.handleCornerResizePointerCancel, {
        capture: true,
      });

      this.bar.dataset.resizing = "true";
      this.resizeHudEl.textContent =
        currentWidthPct === 100
          ? `Full width × ${currentHeightPx}px`
          : `${currentWidthPct}% × ${currentHeightPx}px`;
      this.resizeHudEl.hidden = false;
    });

    handleEl.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.settings.allowCornerResize || this.root.dataset.preview === "true") return;
      if (this.activeCornerResize !== null) {
        this.endCornerResize(false);
      }
      const nextHeightPx = 34;
      const nextWidthPct = 100;
      this.settings = {
        ...this.settings,
        barHeightPx: nextHeightPx,
        barMaxWidthPct: nextWidthPct,
      };
      this.root.style.setProperty("--hb-height", `${nextHeightPx}px`);
      this.root.style.setProperty("--hb-bar-max-w-pct", `${nextWidthPct}%`);
      this.root.dataset.barInset = "false";
      this.root.dataset.multiline = "false";
      this.hooks.onGeometryChange?.({
        barHeightPx: nextHeightPx,
        barMaxWidthPct: nextWidthPct,
      });
      this.lastLayoutWidth = -1;
      this.layoutItemsAndOverflow();
      this.syncMetalCanvas();
      this.showToast("Bar size reset to default", undefined, 1800);
      void sendBg<Settings>({
        type: "SET_BAR_GEOMETRY",
        barHeightPx: nextHeightPx,
        barMaxWidthPct: nextWidthPct,
      }).catch(() => {});
    });
  }

  private handleCornerResizePointerMove = (e: PointerEvent): void => {
    const st = this.activeCornerResize;
    if (!st || st.pointerId !== e.pointerId) return;
    if (e.buttons === 0) {
      this.endCornerResize(st.moved, e);
      return;
    }

    const zoom = Math.max(0.25, this.zoom);
    const stageW = Math.max(1, st.viewportW * zoom);
    const rawH = Math.round((e.clientY - st.barTop) * zoom);
    const nextH = Math.max(24, Math.min(st.maxHeightPx, rawH));

    const centerX = st.viewportW / 2;
    const distFromCenter =
      st.corner === "se" ? Math.max(0, e.clientX - centerX) : Math.max(0, centerX - e.clientX);
    const rawW = Math.round(distFromCenter * 2 * zoom);
    let nextPct: number;
    if (rawW >= stageW - 16 * zoom) {
      nextPct = 100;
    } else {
      const clampedW = Math.max(st.minWidthPx, Math.min(stageW, rawW));
      nextPct = Math.max(10, Math.min(100, Math.round((clampedW / stageW) * 100)));
    }

    if (nextH !== st.currentHeightPx || nextPct !== st.currentWidthPct) {
      st.moved = true;
      st.currentHeightPx = nextH;
      st.currentWidthPct = nextPct;
    }

    this.root.style.setProperty("--hb-height", `${nextH}px`);
    this.root.style.setProperty("--hb-bar-max-w-pct", `${nextPct}%`);
    this.root.dataset.barInset = String(nextPct < 100);
    this.root.dataset.multiline = String(nextH >= 64);
    this.resizeHudEl.textContent =
      nextPct === 100 ? `Full width × ${nextH}px` : `${nextPct}% × ${nextH}px`;

    this.layoutItemsAndOverflow();
    this.barRect = this.bar.getBoundingClientRect();
    this.scheduleResizeMetalCanvasSync();
  };

  private handleCornerResizePointerUp = (e: PointerEvent): void => {
    const st = this.activeCornerResize;
    if (!st || st.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    this.endCornerResize(true, e);
  };

  private handleCornerResizePointerCancel = (e: PointerEvent): void => {
    const st = this.activeCornerResize;
    if (!st || st.pointerId !== e.pointerId) return;
    this.endCornerResize(false, e);
  };

  private endCornerResize(commit: boolean, pointerEvent?: PointerEvent): void {
    const st = this.activeCornerResize;
    if (!st) return;
    this.activeCornerResize = null;
    window.removeEventListener("pointermove", this.handleCornerResizePointerMove, {
      capture: true,
    });
    window.removeEventListener("pointerup", this.handleCornerResizePointerUp, { capture: true });
    window.removeEventListener("pointercancel", this.handleCornerResizePointerCancel, {
      capture: true,
    });
    if (this.resizeMetalRafId !== null) {
      window.cancelAnimationFrame(this.resizeMetalRafId);
      this.resizeMetalRafId = null;
    }
    try {
      if (st.handleEl.hasPointerCapture(st.pointerId)) {
        st.handleEl.releasePointerCapture(st.pointerId);
      }
    } catch {
      // Ignore release errors when pointer is already detached
    }
    delete this.bar.dataset.resizing;
    this.resizeHudEl.hidden = true;
    this.barRect = null;

    if (commit && st.moved) {
      const nextHeightPx = Math.max(24, Math.min(540, Math.round(st.currentHeightPx)));
      const nextWidthPct = Math.max(10, Math.min(100, Math.round(st.currentWidthPct)));
      this.settings = {
        ...this.settings,
        barHeightPx: nextHeightPx,
        barMaxWidthPct: nextWidthPct,
      };
      this.root.style.setProperty("--hb-height", `${nextHeightPx}px`);
      this.root.style.setProperty("--hb-bar-max-w-pct", `${nextWidthPct}%`);
      this.root.dataset.barInset = String(nextWidthPct < 100);
      this.root.dataset.multiline = String(nextHeightPx >= 64);
      this.hooks.onGeometryChange?.({
        barHeightPx: nextHeightPx,
        barMaxWidthPct: nextWidthPct,
      });
      this.lastLayoutWidth = -1;
      this.layoutItemsAndOverflow();
      this.syncMetalCanvas();
      void sendBg<Settings>({
        type: "SET_BAR_GEOMETRY",
        barHeightPx: nextHeightPx,
        barMaxWidthPct: nextWidthPct,
      }).catch(() => {});
    } else if (!commit) {
      this.root.style.setProperty("--hb-height", `${this.settings.barHeightPx}px`);
      this.root.style.setProperty("--hb-bar-max-w-pct", `${this.settings.barMaxWidthPct}%`);
      this.root.dataset.barInset = String(this.settings.barMaxWidthPct < 100);
      this.root.dataset.multiline = String(this.settings.barHeightPx >= 64);
      this.lastLayoutWidth = -1;
      this.layoutItemsAndOverflow();
      this.syncMetalCanvas();
    }

    if (pointerEvent && this.isOpen) {
      const rect = this.bar.getBoundingClientRect();
      if (
        pointerEvent.clientX >= rect.left &&
        pointerEvent.clientX <= rect.right &&
        pointerEvent.clientY >= rect.top &&
        pointerEvent.clientY <= rect.bottom
      ) {
        this.hooks.onBarEnter();
      }
    }
    this.hooks.onLockChange("resize", false);
  }

  private handleThemeChange = (): void => {
    this.applyAppearance();
  };

  private handleReducedMotionChange = (): void => {
    this.syncMotionSensitiveState();
  };

  private handleWindowBlur = (): void => {
    this.endCornerResize(false);
    this.resetBarSpatialEffects();
    this.hideHoverPill(false);
    this.hideTooltip(false);
    this.endInternalDrag(false);
    this.clearExternalDragWatchdog();
    this.clearExtensionsOpenTimer();
    this.clearExtensionsCornerRaf();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.endCornerResize(false);
      this.resetBarSpatialEffects();
      this.hideHoverPill(true);
      this.hideDropLine();
      this.hideTooltip(false);
      this.endInternalDrag(false);
      this.clearExternalDragWatchdog();
      this.clearExtensionsOpenTimer();
      this.clearExtensionsCloseTimer();
      this.clearExtensionsCornerRaf();
      if (this.isOpen && !this.isPinned) {
        this.hooks.onRequestHide();
      }
    } else if (this.isOpen && this.stateDirty && this.activeDrag === null) {
      void this.refreshState();
    }
  };

  private handleGlobalDragEnd = (): void => {
    if (this.activeDrag !== null) {
      this.endInternalDrag(this.dropOccurredInside);
    }
    this.clearExternalDragWatchdog();
  };

  private announceStatus(msg: string): void {
    this.liveStatusEl.textContent = "";
    window.requestAnimationFrame(() => {
      if (this.liveStatusEl.isConnected) {
        this.liveStatusEl.textContent = msg;
      }
    });
  }

  private isMotionDisabled(): boolean {
    return (
      this.reducedMotionMedia.matches ||
      this.settings.motionStyle === "off" ||
      this.settings.animationMs <= 0
    );
  }

  private getEffectiveDismissMs(): number {
    if (this.isMotionDisabled()) return 0;
    const scale =
      this.settings.motionStyle === "smooth"
        ? 1.15
        : this.settings.motionStyle === "crisp"
          ? 0.72
          : 1;
    return Math.ceil(this.settings.animationMs * 0.75 * scale);
  }

  private syncMotionSensitiveState(): void {
    const motionOff = this.isMotionDisabled();
    const highContrast = this.settings.visualStyle === "high-contrast";
    if (motionOff || highContrast || this.settings.depth3d === "flat") {
      this.resetBarSpatialEffects();
    }
    if (motionOff || highContrast) {
      delete this.itemsEl.dataset.pillReady;
      this.hideHoverPill(true);
    } else if (this.state && this.state.items.length > 0) {
      this.itemsEl.dataset.pillReady = "true";
    }
  }

  private canRunBarSpatialEffects(): boolean {
    return (
      this.isOpen &&
      this.activeDrag === null &&
      this.activeCornerResize === null &&
      this.quickSettingsMenuEl === null &&
      !this.isMotionDisabled() &&
      this.settings.depth3d !== "flat" &&
      this.settings.visualStyle !== "high-contrast"
    );
  }

  private handleBarPointerMove(e: PointerEvent): void {
    if (this.activeDrag !== null && e.buttons === 0) {
      this.endInternalDrag(false);
    }
    if (e.pointerType !== "touch") {
      this.updateExtensionsSafeTriangle(e.clientX, e.clientY);
    }
    if (e.target instanceof Element && e.target.closest(".hb-resize-handle")) {
      if (this.spatialRafId !== null) {
        window.cancelAnimationFrame(this.spatialRafId);
        this.spatialRafId = null;
      }
      this.clearBarTilt();
      return;
    }
    if (e.pointerType === "touch" || !this.canRunBarSpatialEffects()) return;
    this.pendingPtrX = e.clientX;
    this.pendingPtrY = e.clientY;
    if (this.spatialRafId !== null) return;
    this.spatialRafId = window.requestAnimationFrame(() => {
      this.spatialRafId = null;
      this.applyBarSpatialFrame();
    });
  }

  private applyBarSpatialFrame(): void {
    if (!this.canRunBarSpatialEffects()) {
      this.resetBarSpatialEffects();
      return;
    }
    const minSettledTop =
      this.settings.barLayout === "floating"
        ? Math.max(0, this.settings.floatingOffsetYPx / Math.max(0.5, this.zoom) - 1.5)
        : 0;
    if (
      !this.barRect ||
      this.barRect.width <= 0 ||
      this.barRect.height <= 0 ||
      this.barRect.top < minSettledTop
    ) {
      const measured = this.bar.getBoundingClientRect();
      // Only cache settled geometry (never freeze a mid-reveal rect before reaching dock position)
      this.barRect = measured.top >= minSettledTop ? measured : null;
      if (measured.width <= 0 || measured.height <= 0) return;
      if (!this.barRect) {
        // Still settling — compute sheen from live rect without locking stale bounds
        const nxLive = Math.max(
          0,
          Math.min(1, (this.pendingPtrX - measured.left) / measured.width),
        );
        const nyLive = Math.max(
          0,
          Math.min(1, (this.pendingPtrY - measured.top) / measured.height),
        );
        this.bar.style.setProperty("--hb-spot-x", `${(nxLive * 100).toFixed(1)}%`);
        this.bar.style.setProperty("--hb-spot-y", `${(nyLive * 100).toFixed(1)}%`);
        this.bar.dataset.sheen = "on";
        return;
      }
    }
    const rect = this.barRect;
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(0, Math.min(1, (this.pendingPtrX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (this.pendingPtrY - rect.top) / rect.height));
    this.bar.style.setProperty("--hb-spot-x", `${(nx * 100).toFixed(1)}%`);
    this.bar.style.setProperty("--hb-spot-y", `${(ny * 100).toFixed(1)}%`);
    this.bar.dataset.sheen = "on";

    const canTilt =
      this.activeDrag === null &&
      this.activeCornerResize === null &&
      this.settings.depth3d === "sculpted" &&
      this.openMenus.length === 0 &&
      this.extensionsPanelEl === null &&
      this.quickSettingsMenuEl === null &&
      this.searchMenuEl === null &&
      this.contextMenuEl === null &&
      this.searchWrap.hidden &&
      !this.dialogEl.open;

    if (canTilt) {
      const cx = (nx - 0.5) * 2;
      const cy = (ny - 0.5) * 2;
      const isFloating = this.settings.barLayout === "floating";
      const maxX = isFloating ? 9.0 : 6.0;
      const maxY = isFloating ? 4.8 : 2.8;
      const maxZ = isFloating ? 0.55 : 0.32;
      const maxTx = isFloating ? 3.5 : 1.8;
      const maxTy = isFloating ? 2.4 : 1.4;
      const tiltX = Math.max(-maxX, Math.min(maxX, -cy * maxX));
      const tiltY = Math.max(-maxY, Math.min(maxY, cx * maxY));
      const tiltZ = Math.max(-maxZ, Math.min(maxZ, cx * maxZ));
      const tiltTx = Math.max(-maxTx, Math.min(maxTx, cx * maxTx));
      const tiltTy = Math.max(-maxTy, Math.min(maxTy, cy * maxTy));
      this.bar.style.setProperty("--hb-tilt-x", `${tiltX.toFixed(2)}deg`);
      this.bar.style.setProperty("--hb-tilt-y", `${tiltY.toFixed(2)}deg`);
      this.bar.style.setProperty("--hb-tilt-z", `${tiltZ.toFixed(2)}deg`);
      this.bar.style.setProperty("--hb-tilt-tx", `${tiltTx.toFixed(2)}px`);
      this.bar.style.setProperty("--hb-tilt-ty", `${tiltTy.toFixed(2)}px`);
      this.bar.dataset.tilting = "true";
    } else {
      this.clearBarTilt();
    }
  }

  private clearBarTilt(): void {
    delete this.bar.dataset.tilting;
    this.bar.style.removeProperty("--hb-tilt-x");
    this.bar.style.removeProperty("--hb-tilt-y");
    this.bar.style.removeProperty("--hb-tilt-z");
    this.bar.style.removeProperty("--hb-tilt-tx");
    this.bar.style.removeProperty("--hb-tilt-ty");
  }

  private resetBarSpatialEffects(): void {
    if (this.spatialRafId !== null) {
      window.cancelAnimationFrame(this.spatialRafId);
      this.spatialRafId = null;
    }
    this.barRect = null;
    delete this.bar.dataset.sheen;
    this.clearBarTilt();
  }

  private canUseHoverPill(): boolean {
    return (
      this.isOpen &&
      !this.isMotionDisabled() &&
      this.settings.visualStyle !== "high-contrast" &&
      this.activeDrag === null &&
      this.activeCornerResize === null &&
      this.hoverPillEl.isConnected
    );
  }

  private moveHoverPillTo(target: HTMLElement): void {
    if (!this.canUseHoverPill() || !target.isConnected || target.hidden) return;
    if (this.pillHideTimer !== null) {
      window.clearTimeout(this.pillHideTimer);
      this.pillHideTimer = null;
    }
    this.activePillTarget = target;
    if (this.pillRafId !== null) return;
    this.pillRafId = window.requestAnimationFrame(() => {
      this.pillRafId = null;
      this.commitHoverPillGeometry();
    });
  }

  private commitHoverPillGeometry(): void {
    const target = this.activePillTarget;
    if (!target?.isConnected || target.hidden || !this.canUseHoverPill()) {
      this.hideHoverPill(true);
      return;
    }
    const x = target.offsetLeft;
    const y = target.offsetTop;
    const w = target.offsetWidth;
    const h = target.offsetHeight;
    if (w <= 0 || h <= 0) return;

    if (!this.pillVisible) {
      this.hoverPillEl.dataset.snap = "true";
      this.hoverPillEl.style.setProperty("--hb-pill-x", `${x}px`);
      this.hoverPillEl.style.setProperty("--hb-pill-y", `${y}px`);
      this.hoverPillEl.style.setProperty("--hb-pill-w", `${w}px`);
      this.hoverPillEl.style.setProperty("--hb-pill-h", `${h}px`);
      this.hoverPillEl.dataset.visible = "true";
      this.pillVisible = true;
      if (this.pillSnapClearRafId !== null) {
        window.cancelAnimationFrame(this.pillSnapClearRafId);
      }
      this.pillSnapClearRafId = window.requestAnimationFrame(() => {
        this.pillSnapClearRafId = null;
        delete this.hoverPillEl.dataset.snap;
      });
      return;
    }

    if (this.pillSnapClearRafId !== null) {
      window.cancelAnimationFrame(this.pillSnapClearRafId);
      this.pillSnapClearRafId = null;
    }
    delete this.hoverPillEl.dataset.snap;
    this.hoverPillEl.style.setProperty("--hb-pill-x", `${x}px`);
    this.hoverPillEl.style.setProperty("--hb-pill-y", `${y}px`);
    this.hoverPillEl.style.setProperty("--hb-pill-w", `${w}px`);
    this.hoverPillEl.style.setProperty("--hb-pill-h", `${h}px`);
    this.hoverPillEl.dataset.visible = "true";
  }

  private scheduleHideHoverPill(): void {
    if (this.pillHideTimer !== null) {
      window.clearTimeout(this.pillHideTimer);
    }
    const graceMs = Math.max(65, 55 + this.settings.itemGapPx * 2);
    this.pillHideTimer = window.setTimeout(() => {
      this.pillHideTimer = null;
      this.hideHoverPill(false);
    }, graceMs);
  }

  private hideHoverPill(immediate: boolean): void {
    if (this.pillHideTimer !== null) {
      window.clearTimeout(this.pillHideTimer);
      this.pillHideTimer = null;
    }
    if (this.pillRafId !== null) {
      window.cancelAnimationFrame(this.pillRafId);
      this.pillRafId = null;
    }
    if (this.pillSnapClearRafId !== null) {
      window.cancelAnimationFrame(this.pillSnapClearRafId);
      this.pillSnapClearRafId = null;
    }
    this.activePillTarget = null;
    this.pillVisible = false;
    delete this.hoverPillEl.dataset.visible;
    delete this.hoverPillEl.dataset.pressed;
    if (immediate) {
      this.hoverPillEl.dataset.snap = "true";
      this.hoverPillEl.style.setProperty("--hb-pill-x", "0px");
      this.hoverPillEl.style.setProperty("--hb-pill-y", "0px");
      this.hoverPillEl.style.setProperty("--hb-pill-w", "0px");
      this.hoverPillEl.style.setProperty("--hb-pill-h", "0px");
    }
  }

  private showDropLine(targetEl: HTMLElement, pos: "before" | "after"): void {
    if (!this.dropLineEl.isConnected) {
      this.hideDropLine();
      return;
    }
    const visibleFlow = this.getFlowItemChildren().filter((c) => !c.hidden);
    const idx = visibleFlow.indexOf(targetEl);
    const isRtl = getComputedStyle(this.itemsEl).direction === "rtl";
    let rawX: number;
    if (isRtl) {
      if (pos === "before") {
        const prev = idx > 0 ? visibleFlow[idx - 1] : undefined;
        rawX = prev
          ? Math.round((targetEl.offsetLeft + targetEl.offsetWidth + prev.offsetLeft) / 2) - 1
          : targetEl.offsetLeft + targetEl.offsetWidth - 1;
      } else {
        const next = idx >= 0 && idx + 1 < visibleFlow.length ? visibleFlow[idx + 1] : undefined;
        rawX = next
          ? Math.round((next.offsetLeft + next.offsetWidth + targetEl.offsetLeft) / 2) - 1
          : Math.max(0, targetEl.offsetLeft - 1);
      }
    } else if (pos === "before") {
      const prev = idx > 0 ? visibleFlow[idx - 1] : undefined;
      if (prev) {
        rawX = Math.round((prev.offsetLeft + prev.offsetWidth + targetEl.offsetLeft) / 2) - 1;
      } else {
        rawX = Math.max(0, targetEl.offsetLeft - 1);
      }
    } else {
      const next = idx >= 0 && idx + 1 < visibleFlow.length ? visibleFlow[idx + 1] : undefined;
      if (next) {
        rawX = Math.round((targetEl.offsetLeft + targetEl.offsetWidth + next.offsetLeft) / 2) - 1;
      } else {
        rawX =
          targetEl.offsetLeft +
          targetEl.offsetWidth +
          Math.min(2, Math.round(this.settings.itemGapPx / 2)) -
          1;
      }
    }
    const maxX = Math.max(0, this.itemsEl.scrollWidth - 2);
    const x = Math.max(0, Math.min(maxX, Math.round(rawX)));

    if (!this.dropLineVisible) {
      this.dropLineEl.dataset.snap = "true";
      this.dropLineEl.style.setProperty("--hb-drop-x", `${x}px`);
      this.dropLineEl.dataset.visible = "true";
      this.itemsEl.dataset.dropLine = "true";
      this.dropLineVisible = true;
      if (this.dropLineSnapClearRafId !== null) {
        window.cancelAnimationFrame(this.dropLineSnapClearRafId);
      }
      this.dropLineSnapClearRafId = window.requestAnimationFrame(() => {
        this.dropLineSnapClearRafId = null;
        delete this.dropLineEl.dataset.snap;
      });
      return;
    }

    if (this.dropLineSnapClearRafId !== null) {
      window.cancelAnimationFrame(this.dropLineSnapClearRafId);
      this.dropLineSnapClearRafId = null;
    }
    delete this.dropLineEl.dataset.snap;
    this.dropLineEl.style.setProperty("--hb-drop-x", `${x}px`);
    this.dropLineEl.dataset.visible = "true";
    this.itemsEl.dataset.dropLine = "true";
  }

  private hideDropLine(): void {
    if (this.dropLineSnapClearRafId !== null) {
      window.cancelAnimationFrame(this.dropLineSnapClearRafId);
      this.dropLineSnapClearRafId = null;
    }
    this.dropLineVisible = false;
    delete this.dropLineEl.dataset.visible;
    delete this.dropLineEl.dataset.snap;
    delete this.itemsEl.dataset.dropLine;
    this.dropLineEl.style.setProperty("--hb-drop-x", "0px");
  }

  private getFlowItemChildren(): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const child of Array.from(this.itemsEl.children)) {
      if (child === this.hoverPillEl || child === this.dropLineEl) continue;
      out.push(child as HTMLElement);
    }
    return out;
  }

  private isFocusableTarget(el: unknown): el is HTMLElement {
    return (
      el instanceof HTMLElement &&
      el.isConnected &&
      el !== this.host &&
      el !== document.body &&
      el !== document.documentElement &&
      !el.hidden &&
      !el.closest("[hidden]") &&
      !(el as HTMLButtonElement).disabled
    );
  }

  private focusBarFallback(): void {
    const activeItem = this.itemsEl.querySelector<HTMLElement>('.hb-item[tabindex="0"]');
    if (this.isFocusableTarget(activeItem)) {
      activeItem.focus({ preventScroll: true });
      return;
    }
    const firstFocusable = this.getBarFocusables()[0];
    if (this.isFocusableTarget(firstFocusable)) {
      firstFocusable.focus({ preventScroll: true });
      return;
    }
    this.bar.focus({ preventScroll: true });
  }

  private captureCurrentFocus(): void {
    this.prevFocusEl = this.shadow.activeElement ?? document.activeElement;
  }

  private restorePreviousFocus(): void {
    const prev = this.prevFocusEl;
    this.prevFocusEl = null;
    if (this.isOpen) {
      if (this.isFocusableTarget(prev) && this.shadow.contains(prev)) {
        prev.focus({ preventScroll: true });
        return;
      }
      this.focusBarFallback();
      return;
    }
    if (this.isFocusableTarget(prev)) {
      prev.focus({ preventScroll: true });
    }
  }

  private setupMicroHandleGestures(): void {
    let startY: number | null = null;
    let pulled = false;

    const cancelHoverTimer = () => {
      if (this.microHoverTimer !== null) {
        window.clearTimeout(this.microHoverTimer);
        this.microHoverTimer = null;
      }
    };

    // Delay hover-reveal on micro-handle so pull-down drag & double-click are always reachable!
    this.microHandle.addEventListener("pointerenter", () => {
      if (this.settings.triggerMode === "micro-handle" || this.settings.showMicroHandle) {
        cancelHoverTimer();
        const delay = Math.max(this.settings.dwellMs, 240);
        this.microHoverTimer = window.setTimeout(() => {
          this.microHoverTimer = null;
          if (startY === null && !this.isOpen) {
            this.hooks.onMicroHandleHover();
          }
        }, delay);
      }
    });

    this.microHandle.addEventListener("pointerleave", () => {
      cancelHoverTimer();
    });

    this.microHandle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      cancelHoverTimer();
      startY = e.clientY;
      pulled = false;
      this.microHandle.dataset.pulling = "true";
      this.microHandle.style.setProperty("--hb-pull-y", "0px");
      try {
        this.microHandle.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
    });

    this.microHandle.addEventListener("pointermove", (e) => {
      if (startY === null || pulled) return;
      const dy = Math.max(0, e.clientY - startY);
      const pullY = Math.min(6, dy * 0.3);
      this.microHandle.style.setProperty("--hb-pull-y", `${pullY.toFixed(1)}px`);
      if (dy > 18) {
        pulled = true;
        delete this.microHandle.dataset.pulling;
        this.microHandle.style.removeProperty("--hb-pull-y");
        this.hooks.onMicroHandlePullDown();
      }
    });

    const endDrag = () => {
      startY = null;
      pulled = false;
      delete this.microHandle.dataset.pulling;
      this.microHandle.style.removeProperty("--hb-pull-y");
    };
    this.microHandle.addEventListener("pointerup", endDrag);
    this.microHandle.addEventListener("pointercancel", endDrag);

    this.microHandle.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      cancelHoverTimer();
      this.hooks.onMicroHandleDoubleClick();
    });

    this.microHandle.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        cancelHoverTimer();
        this.hooks.onMicroHandleHover();
      }
    });
  }

  private ensureHostConnected(): void {
    if (!this.host.isConnected && document.documentElement) {
      document.documentElement.appendChild(this.host);
    }
  }

  private ensureTopLayerOpen(repromote = false): void {
    this.ensureHostConnected();
    if (this.hidePopoverTimer !== null) {
      window.clearTimeout(this.hidePopoverTimer);
      this.hidePopoverTimer = null;
    }
    try {
      if (repromote && this.layer.matches(":popover-open")) {
        this.layer.hidePopover();
      }
      if (!this.layer.matches(":popover-open")) {
        this.layer.showPopover();
      }
    } catch {
      // Fallback: position:fixed + z-index:2147483647 still works
    }
  }

  private closeTopLayerIfIdle(deferForAnimation = false): void {
    const needsMicro = this.shouldShowMicroHandle();
    if (this.isOpen || needsMicro || !this.toastEl.hidden) return;

    const doClose = () => {
      this.hidePopoverTimer = null;
      if (this.isOpen || this.shouldShowMicroHandle() || !this.toastEl.hidden) return;
      try {
        if (this.layer.matches(":popover-open")) {
          this.layer.hidePopover();
        }
      } catch {
        // Ignore
      }
    };

    if (this.hidePopoverTimer !== null) {
      window.clearTimeout(this.hidePopoverTimer);
      this.hidePopoverTimer = null;
    }

    const dismissMs = this.getEffectiveDismissMs();
    if (deferForAnimation && dismissMs > 0) {
      this.hidePopoverTimer = window.setTimeout(doClose, dismissMs + 24);
    } else {
      doClose();
    }
  }

  setDisabledOrSuppressed(disabledOrSuppressed: boolean): void {
    if (this.disabledOrSuppressed === disabledOrSuppressed) return;
    this.disabledOrSuppressed = disabledOrSuppressed;
    this.syncMicroHandleVisibility(false);
  }

  private shouldShowMicroHandle(): boolean {
    return (
      !this.disabledOrSuppressed &&
      !this.isOpen &&
      (this.settings.triggerMode === "micro-handle" || this.settings.showMicroHandle)
    );
  }

  private syncMicroHandleVisibility(deferHide = false): void {
    const show = this.shouldShowMicroHandle();
    this.microHandle.hidden = !show;
    if (show) {
      this.ensureTopLayerOpen(false);
    } else {
      this.closeTopLayerIfIdle(deferHide);
    }
  }

  markBookmarksDirty(revision: number, swEpoch?: string): void {
    if (!isBookmarkUpdateNewer(revision, swEpoch, this.stateRevision, this.stateEpoch)) return;
    this.stateDirty = true;
    if (this.activeDrag !== null) return; // Defer rehydration until drag ends
    // Only refresh immediately if visible and tab is foregrounded (avoids 50-tab IPC storms!)
    if (this.isOpen && !document.hidden) {
      void this.refreshState();
    }
  }

  updateBookmarkClipboard(clip: BookmarkClipboardSummary | null): void {
    this.clipboardSummary = clip;
    if (this.state) {
      this.state.clipboard = clip;
    }
    this.syncCutStateIndicators();
  }

  private isNodeCut(nodeId: string): boolean {
    return this.clipboardSummary?.mode === "cut" && this.clipboardSummary.sourceId === nodeId;
  }

  private syncCutStateIndicators(): void {
    const cutId = this.clipboardSummary?.mode === "cut" ? this.clipboardSummary.sourceId : null;
    for (const item of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
      if (cutId && item.dataset.id === cutId) {
        item.dataset.cut = "true";
      } else {
        delete item.dataset.cut;
      }
    }
    for (const entry of this.openMenus) {
      for (const row of entry.element.querySelectorAll<HTMLElement>(".hb-menu-item")) {
        if (cutId && row.dataset.nodeId === cutId) {
          row.dataset.cut = "true";
        } else {
          delete row.dataset.cut;
        }
      }
    }
    if (this.searchMenuEl) {
      for (const row of this.searchMenuEl.querySelectorAll<HTMLElement>(".hb-menu-item")) {
        if (cutId && row.dataset.nodeId === cutId) {
          row.dataset.cut = "true";
        } else {
          delete row.dataset.cut;
        }
      }
    }
  }

  applySettings(settings: Settings): void {
    const prevActive = this.shadow.activeElement;
    const hadShadowFocus = prevActive instanceof HTMLElement;
    const prevItemId =
      prevActive instanceof HTMLElement
        ? (prevActive.closest<HTMLElement>(".hb-item")?.dataset.id ?? null)
        : null;

    const prev = this.settings;
    const prevWorkspaces = prev.workspaceFolderIds.join(",");
    const nextWorkspaces = settings.workspaceFolderIds.join(",");
    const folderConfigChanged =
      prev.rootFolderId !== settings.rootFolderId || prevWorkspaces !== nextWorkspaces;
    const needsItemRebuild =
      prev.showWorkspaceSwitcher !== settings.showWorkspaceSwitcher ||
      prev.showFolderBadges !== settings.showFolderBadges ||
      prev.density !== settings.density ||
      prev.showFavicons !== settings.showFavicons ||
      prev.folderIconStyle !== settings.folderIconStyle;

    this.settings = settings;
    if (prev.rootFolderId !== settings.rootFolderId) {
      this.activeFolderId = settings.rootFolderId;
    }
    if (settings.tooltipMode === "off") {
      this.hideTooltip(false);
    }

    this.applyAppearance();
    this.syncMicroHandleVisibility(false);
    if (!settings.extensionsExpandOnHover) {
      this.clearExtensionsOpenTimer();
    }
    if (
      this.extensionsPanelEl &&
      (prev.extensionsViewMode !== settings.extensionsViewMode ||
        prev.extensionsShowDisabled !== settings.extensionsShowDisabled ||
        prev.extensionsSortMode !== settings.extensionsSortMode ||
        prev.extensionClickAction !== settings.extensionClickAction)
    ) {
      this.syncExtensionsPanelControlsAndBody();
    }
    if (!settings.showPinnedExtensionsOnBar) {
      this.clearPinnedExtensionsStrip();
    } else if (
      prev.showPinnedExtensionsOnBar !== settings.showPinnedExtensionsOnBar ||
      prev.pinnedBarMaxCount !== settings.pinnedBarMaxCount ||
      prev.extensionClickAction !== settings.extensionClickAction
    ) {
      this.lastPinnedStripKey = "";
      if (this.isOpen) {
        void this.ensureExtensionsStateForBar();
      }
    }
    this.lastLayoutWidth = -1;
    if (folderConfigChanged) {
      this.stateDirty = true;
      if (this.isOpen) {
        void this.refreshState(this.activeFolderId || undefined);
      }
      return;
    }
    if (this.isOpen && this.state) {
      if (needsItemRebuild) {
        this.renderBarContents();
      } else {
        this.closeContextMenu();
        if (
          (this.quickBookmarkBtn.hidden ||
            prev.showQuickBookmarkButton !== settings.showQuickBookmarkButton) &&
          this.openMenus.some((m) => m.folderId === "__quick_folder_picker__")
        ) {
          this.closeMenusFromLevel(0);
        }
        if (prev.quickBookmarkMode !== settings.quickBookmarkMode) {
          this.syncCurrentPageIndicators(window.location.href);
        }
        const menuGeometryChanged =
          prev.barLayout !== settings.barLayout ||
          prev.floatingOffsetYPx !== settings.floatingOffsetYPx ||
          prev.barHeightPx !== settings.barHeightPx ||
          prev.barMaxWidthPct !== settings.barMaxWidthPct ||
          prev.barBorderStyle !== settings.barBorderStyle ||
          prev.barBorderWidthPx !== settings.barBorderWidthPx ||
          prev.barBorderCustomHex !== settings.barBorderCustomHex ||
          prev.showHairlineBorder !== settings.showHairlineBorder ||
          prev.showBarBottomOutline !== settings.showBarBottomOutline ||
          prev.menuItemDensity !== settings.menuItemDensity ||
          prev.menuMaxWidthPx !== settings.menuMaxWidthPx;
        if (menuGeometryChanged) {
          for (const entry of this.openMenus) {
            if (entry.folderId === "__quick_folder_picker__" && this.quickBookmarkBtn.hidden) {
              this.positionMenuFromPoint(entry.element);
            } else {
              this.positionMenu(entry.element, entry.anchorEl, entry.level > 0);
            }
          }
          if (this.searchMenuEl) {
            this.positionMenu(this.searchMenuEl, this.searchWrap, false);
          }
          if (this.quickSettingsMenuEl) {
            this.positionQuickSettingsMenu(this.quickSettingsMenuEl);
          }
          if (this.tooltipVisible && this.tooltipAnchorEl) {
            const fromMenu = this.openMenus.some((m) => m.element.contains(this.tooltipAnchorEl));
            this.positionTooltip(this.tooltipAnchorEl, fromMenu ? "side" : "bottom");
          }
        }
        if (
          this.extensionsPanelEl &&
          (prev.showExtensionsButton !== settings.showExtensionsButton || menuGeometryChanged)
        ) {
          this.positionExtensionsPanel(this.extensionsPanelEl, this.extensionsAnchorPoint);
        }
        this.scheduleLayout(true);
      }
      if (this.quickSettingsMenuEl) {
        if (this.settingsBtn.hidden) {
          this.closeQuickSettingsMenu(false);
        } else {
          this.syncQuickSettingsValues();
          this.positionQuickSettingsMenu(this.quickSettingsMenuEl);
        }
      }
      if (hadShadowFocus && !this.isFocusableTarget(this.shadow.activeElement)) {
        if (prevItemId) {
          let rebuilt: HTMLElement | null = null;
          for (const item of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
            if (item.dataset.id === prevItemId) {
              rebuilt = item;
              break;
            }
          }
          if (this.isFocusableTarget(rebuilt)) {
            for (const item of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
              item.tabIndex = item === rebuilt ? 0 : -1;
            }
            rebuilt.focus({ preventScroll: true });
            return;
          }
        }
        this.focusBarFallback();
      }
    } else if (needsItemRebuild && this.state && this.activeDrag === null) {
      this.renderBarContents();
    } else if (needsItemRebuild) {
      this.stateDirty = true;
    }
  }

  setBrowserTheme(theme: BrowserThemeColors | null): void {
    this.browserTheme = theme ?? null;
    this.applyAppearance();
  }

  setZoom(zoom: number, triggerLayout = true): void {
    const next = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
    if (next === this.zoom) return;
    this.zoom = next;
    this.barRect = null;
    this.root.style.setProperty("--hb-zoom", String(this.zoom));
    this.root.dataset.zoomed = String(Math.abs(this.zoom - 1) > 0.005);
    this.syncMetalCanvas();
    if (triggerLayout && this.isOpen && this.state) {
      this.scheduleLayout(true);
    }
  }

  private clearPinAnim(): void {
    if (this.pinAnimCleanup) {
      this.pinAnimCleanup();
      this.pinAnimCleanup = null;
    }
    if (this.pinAnimTimer !== null) {
      window.clearTimeout(this.pinAnimTimer);
      this.pinAnimTimer = null;
    }
    delete this.pinBtn.dataset.pinAnim;
  }

  private triggerPinAnim(anim: "lock" | "unlock"): void {
    this.clearPinAnim();
    if (this.isMotionDisabled() || this.pinBtn.hidden) return;
    this.pinBtn.dataset.pinAnim = anim;
    const onEnd = (e: AnimationEvent) => {
      if (e.animationName !== "hb-pin-lock" && e.animationName !== "hb-pin-unlock") return;
      this.clearPinAnim();
    };
    this.pinBtn.addEventListener("animationend", onEnd);
    this.pinAnimCleanup = () => {
      this.pinBtn.removeEventListener("animationend", onEnd);
    };
    const fallbackMs = Math.max(360, Math.ceil(this.settings.animationMs * 3));
    this.pinAnimTimer = window.setTimeout(() => {
      this.clearPinAnim();
    }, fallbackMs);
  }

  setPinned(pinned: boolean, announce = false): void {
    const changed = this.isPinned !== pinned;
    this.isPinned = pinned;
    this.bar.dataset.pinned = String(pinned);
    clearNode(this.pinBtn);
    this.pinBtn.appendChild(cloneIcon(pinned ? "pinFilled" : "pinOutline"));
    this.pinBtn.dataset.active = String(pinned);
    this.pinBtn.setAttribute("aria-pressed", String(pinned));
    const label = pinned
      ? "Unpin Hover Bar (re-enable auto-hide)"
      : "Pin Hover Bar open (or double-click bar)";
    this.pinBtn.title = label;
    this.pinBtn.setAttribute("aria-label", label);
    if (this.quickSettingsMenuEl) {
      this.syncQuickSettingsValues();
    }
    if (changed) {
      this.triggerPinAnim(pinned ? "lock" : "unlock");
    }
    if (announce && changed) {
      this.showToast(pinned ? "Hover Bar pinned open" : "Auto-hide enabled", undefined, 1800);
    }
  }

  updateCurrentPageBookmark(
    url: string,
    currentPageBookmark: InitStatePayload["currentPageBookmark"],
  ): void {
    this.lastFetchedUrl = url;
    if (!this.state) return;
    this.state.currentPageBookmark = currentPageBookmark;
    this.syncCurrentPageIndicators(url);
  }

  private clearStarPop(): void {
    if (this.starPopCleanup) {
      this.starPopCleanup();
      this.starPopCleanup = null;
    }
    if (this.starPopTimer !== null) {
      window.clearTimeout(this.starPopTimer);
      this.starPopTimer = null;
    }
    delete this.quickBookmarkBtn.dataset.pop;
  }

  private triggerStarPop(): void {
    this.clearStarPop();
    if (
      this.isMotionDisabled() ||
      this.settings.visualStyle === "high-contrast" ||
      this.quickBookmarkBtn.hidden
    ) {
      return;
    }
    this.quickBookmarkBtn.dataset.pop = "star";
    const onEnd = (e: AnimationEvent) => {
      if (e.animationName !== "hb-star-ring") return;
      this.clearStarPop();
    };
    this.quickBookmarkBtn.addEventListener("animationend", onEnd);
    this.starPopCleanup = () => {
      this.quickBookmarkBtn.removeEventListener("animationend", onEnd);
    };
    const fallbackMs = Math.max(420, Math.ceil(this.settings.animationMs * 3.5));
    this.starPopTimer = window.setTimeout(() => {
      this.clearStarPop();
    }, fallbackMs);
  }

  private syncCurrentPageIndicators(pageUrl: string): void {
    if (!this.state) return;

    clearNode(this.quickBookmarkBtn);
    const isBookmarked = this.state.currentPageBookmark !== null;
    this.quickBookmarkBtn.appendChild(cloneIcon(isBookmarked ? "starFilled" : "plus"));
    this.quickBookmarkBtn.dataset.active = String(isBookmarked);
    if (isBookmarked && this.pendingStarPop) {
      this.pendingStarPop = false;
      this.triggerStarPop();
    } else if (!isBookmarked) {
      this.pendingStarPop = false;
    }
    const qbLabel = isBookmarked
      ? "Edit bookmark for this page (right-click to choose folder)"
      : this.settings.quickBookmarkMode === "choose-folder"
        ? "Bookmark this page (choose folder…)"
        : `Bookmark this page to "${stripControlChars(this.state.activeFolderTitle)}" (right-click to choose folder)`;
    this.quickBookmarkBtn.title = qbLabel;
    this.quickBookmarkBtn.setAttribute("aria-label", qbLabel);

    const bookmarkedId = this.state.currentPageBookmark?.id ?? null;
    const normCurrent = normalizePageUrl(pageUrl);
    for (const btn of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
      const id = btn.dataset.id;
      const node = id ? this.nodeById.get(id) : undefined;
      const isMatch =
        node !== undefined &&
        node.type === "bookmark" &&
        ((bookmarkedId !== null && node.id === bookmarkedId) ||
          (normCurrent.length > 0 &&
            typeof node.url === "string" &&
            normalizePageUrl(node.url) === normCurrent));
      if (isMatch) {
        btn.dataset.currentPage = "true";
      } else {
        delete btn.dataset.currentPage;
      }
    }
  }

  private applyAppearance(): void {
    const surfaceTokens = resolveEffectiveSurfaceTokens(
      this.settings,
      this.browserTheme,
      this.themeMedia.matches,
    );
    const isDark = surfaceTokens
      ? surfaceTokens.isDark
      : this.settings.themeMode === "dark" ||
        (this.settings.themeMode === "auto" && this.themeMedia.matches);
    this.effectiveDark = isDark;
    this.lastSurfaceBarHex = surfaceTokens?.barBg;

    this.root.dataset.theme = isDark ? "dark" : "light";
    this.root.dataset.style = this.settings.visualStyle;
    this.root.dataset.surfaceMode = surfaceTokens ? "custom" : "auto";
    this.root.dataset.texture =
      this.settings.visualStyle === "high-contrast" ? "smooth" : this.settings.surfaceTexture;
    this.root.dataset.deadZone = String(Boolean(surfaceTokens?.inDeadZone));
    this.root.dataset.menuDeadZone = String(Boolean(surfaceTokens?.menuInDeadZone));
    this.root.dataset.matchDropdown = String(this.settings.matchDropdownTheme);
    this.root.dataset.barInset = String(this.settings.barMaxWidthPct < 100);
    this.root.dataset.cornerResize = String(this.settings.allowCornerResize);
    this.root.dataset.cornerResizeIcon = String(this.settings.showCornerResizeIcon);
    this.root.dataset.cornerResizeStyle = this.settings.cornerResizeStyle;
    this.root.dataset.multiline = String(this.settings.barHeightPx >= 64);
    this.root.dataset.layout = this.settings.barLayout;
    this.root.dataset.shadow = this.settings.shadowPreset;
    this.root.dataset.depth = this.settings.depth3d;
    this.root.dataset.motionStyle = this.settings.motionStyle;
    this.root.dataset.tint = String(this.settings.glassTint);
    this.root.dataset.density = this.settings.density;
    this.root.dataset.showFavicons = this.settings.showFavicons ? "true" : "false";
    this.root.dataset.menuDensity = this.settings.menuItemDensity;
    this.root.dataset.align = this.settings.barAlignment;
    this.root.dataset.overflowMode = this.settings.overflowMode;
    this.root.dataset.motion =
      this.settings.motionStyle === "off" || this.settings.animationMs === 0 ? "off" : "on";
    this.root.dataset.zoomed = String(Math.abs(this.zoom - 1) > 0.005);

    if (surfaceTokens) {
      applySurfaceTokensToElement(this.root, surfaceTokens, this.settings.matchDropdownTheme);
    } else {
      clearSurfaceTokensFromElement(this.root);
    }

    const accentTokens = deriveAccentTokens(
      this.settings.accentPreset,
      this.settings.accentCustomHex,
      isDark,
      surfaceTokens?.barRgbTuple,
    );
    applyAccentTokensToElement(this.root, accentTokens, "--hb-");

    if (surfaceTokens && this.settings.matchDropdownTheme) {
      const menuAccentTokens = deriveAccentTokens(
        this.settings.accentPreset,
        this.settings.accentCustomHex,
        surfaceTokens.menuIsDark,
        surfaceTokens.menuRgbTuple,
      );
      applyMenuAccentTokensToElement(this.root, menuAccentTokens);
    } else {
      applyMenuAccentTokensToElement(this.root, null);
    }

    const bgAlpha = Math.max(0.55, Math.min(0.98, this.settings.glassOpacityPct / 100));
    const menuAlpha = Math.min(0.98, Math.round((bgAlpha + 0.07) * 100) / 100);
    const fontSize = this.settings.fontSizePx;
    const lineHeight = fontSize + 4;
    const subFontSize = Math.max(10, fontSize - 2);
    const fontWeightValue =
      this.settings.fontWeight === "semibold"
        ? "600"
        : this.settings.fontWeight === "medium"
          ? "500"
          : "400";
    const isHighContrast = this.settings.visualStyle === "high-contrast";
    const effectiveBorderWidth = isHighContrast
      ? Math.max(2, Math.min(4, this.settings.barBorderWidthPx))
      : !this.settings.showHairlineBorder || this.settings.barBorderStyle === "none"
        ? 0
        : Math.max(0, Math.min(4, this.settings.barBorderWidthPx));
    const shadowScale = Math.max(0.5, Math.min(1.5, this.settings.shadowIntensityPct / 100));
    const resizeBaseOpacity = Number(
      (Math.max(0, Math.min(100, this.settings.cornerResizeOpacityPct)) / 100).toFixed(2),
    );
    const resizeHoverOpacity =
      resizeBaseOpacity <= 0 ? 0 : Number(Math.min(1, resizeBaseOpacity + 0.35).toFixed(2));
    const resizeThicknessPx = Math.max(1, Math.min(4, this.settings.cornerResizeThicknessPx));

    this.root.dataset.barBorder = isHighContrast
      ? "subtle"
      : effectiveBorderWidth === 0
        ? "none"
        : this.settings.barBorderStyle;
    this.root.dataset.bottomOutline = this.settings.showBarBottomOutline ? "true" : "false";

    this.root.style.setProperty("--hb-blur", `${this.settings.glassBlurPx}px`);
    this.root.style.setProperty("--hb-bg-alpha", String(bgAlpha));
    this.root.style.setProperty("--hb-menu-alpha", String(menuAlpha));
    this.root.style.setProperty("--hb-radius", `${this.settings.cornerRadiusPx}px`);
    this.root.style.setProperty("--hb-item-radius", `${this.settings.itemRadiusPx}px`);
    this.root.style.setProperty("--hb-border-width", `${effectiveBorderWidth}px`);
    this.root.style.setProperty("--hb-border-w", `${effectiveBorderWidth}px`);
    const customBorderHex = sanitizeOptionalHex(this.settings.barBorderCustomHex);
    if (isHighContrast || effectiveBorderWidth === 0 || this.settings.barBorderStyle === "none") {
      this.root.style.removeProperty("--hb-bar-border-color");
    } else if (this.settings.barBorderStyle === "accent") {
      this.root.style.setProperty("--hb-bar-border-color", "var(--hb-accent)");
    } else if (this.settings.barBorderStyle === "custom" && customBorderHex) {
      this.root.style.setProperty("--hb-bar-border-color", customBorderHex);
    } else {
      this.root.style.removeProperty("--hb-bar-border-color");
    }
    this.root.style.setProperty("--hb-float-y", `${this.settings.floatingOffsetYPx}px`);
    this.root.style.setProperty("--hb-shadow-scale", String(shadowScale));
    this.root.style.setProperty("--hb-menu-max-w", `${this.settings.menuMaxWidthPx}px`);
    this.root.style.setProperty("--hb-height", `${this.settings.barHeightPx}px`);
    this.root.style.setProperty("--hb-bar-max-w-pct", `${this.settings.barMaxWidthPct}%`);
    this.root.style.setProperty("--hb-bar-pad-x", `${this.settings.barPaddingXPx}px`);
    this.root.style.setProperty("--hb-resize-opacity", String(resizeBaseOpacity));
    this.root.style.setProperty("--hb-resize-hover-opacity", String(resizeHoverOpacity));
    this.root.style.setProperty("--hb-resize-thickness", `${resizeThicknessPx}px`);
    this.root.style.setProperty("--hb-font-size", `${fontSize}px`);
    this.root.style.setProperty("--hb-font-weight", fontWeightValue);
    this.root.style.setProperty("--hb-line-height", `${lineHeight}px`);
    this.root.style.setProperty("--hb-font-size-sub", `${subFontSize}px`);
    this.root.style.setProperty("--hb-icon-size", `${this.settings.iconSizePx}px`);
    this.root.style.setProperty("--hb-item-pad-x", `${this.settings.itemPaddingXPx}px`);
    this.root.style.setProperty("--hb-item-gap", `${this.settings.itemGapPx}px`);
    this.root.style.setProperty("--hb-item-max-w-setting", `${this.settings.itemMaxWidthPx}px`);
    this.root.style.setProperty("--hb-anim", `${this.settings.animationMs}ms`);
    this.root.style.setProperty("--hb-zoom", String(this.zoom));
    this.barRect = null;

    this.extensionsBtn.hidden = !this.settings.showExtensionsButton;
    this.searchBtn.hidden = !this.settings.showSearchButton || !this.searchWrap.hidden;
    this.pinBtn.hidden = !this.settings.showPinButton;
    this.quickBookmarkBtn.hidden = !this.settings.showQuickBookmarkButton;
    this.settingsBtn.hidden = !this.settings.showSettingsButton;
    this.resizeHandleSw.hidden = !this.settings.allowCornerResize;
    this.resizeHandleSe.hidden = !this.settings.allowCornerResize;
    if (!this.settings.allowCornerResize && this.activeCornerResize !== null) {
      this.endCornerResize(false);
    }
    if (this.extensionsBtn.hidden) this.clearExtensionsOpenTimer();
    if (this.pinBtn.hidden) this.clearPinAnim();
    if (this.quickBookmarkBtn.hidden) this.clearStarPop();
    this.syncActionsVisibility();

    syncThemeEffectsStage(this.fxStageEl, this.settings);
    this.syncMetalCanvas(isDark);
    this.syncMotionSensitiveState();
  }

  private syncMetalCanvas(effectiveDarkOverride?: boolean): void {
    const effectiveDark = effectiveDarkOverride ?? this.effectiveDark;
    if (this.settings.visualStyle === "high-contrast" || this.root.dataset.deadZone === "true") {
      clearSurfaceCanvas(this.metalCanvasEl);
      return;
    }
    const finish = getSurfaceFinishForSettings(this.settings, effectiveDark);
    if (finish === null) {
      clearSurfaceCanvas(this.metalCanvasEl);
      return;
    }
    // Defer expensive pixel synthesis & scratch allocation until the bar is actually open.
    // show() always invokes syncMetalCanvas() immediately after revealing and laying out `.hb-bar`.
    if (!this.isOpen) {
      return;
    }

    // `.hb-zoom-stage` has CSS width `100% * var(--hb-zoom)` with `transform: scale(1 / var(--hb-zoom))`,
    // so `.hb-bar`'s actual CSS layout box is in stage CSS px (`clientWidth`/`clientHeight`, or
    // `rect * zoom` if client box is 0, falling back to `window.innerWidth * zoom`).
    const zoom = Math.max(0.25, this.zoom);
    const rect = this.bar.getBoundingClientRect();
    const layoutW =
      this.bar.clientWidth > 0
        ? this.bar.clientWidth
        : rect.width > 0
          ? rect.width * zoom
          : window.innerWidth * zoom;
    const layoutH =
      this.bar.clientHeight > 0
        ? this.bar.clientHeight
        : rect.height > 0
          ? rect.height * zoom
          : this.settings.barHeightPx;
    const widthCss = Math.max(120, Math.round(layoutW));
    const heightCss = Math.max(24, Math.round(layoutH));
    // Always synthesize at 2x supersampled resolution so fine PBR textures (such as
    // Kyoto lacquer & brushed metals) stay crisp and aliasing-free on 1x/1.25x PC displays.
    const dpr = Math.min(2, Math.max(2, (window.devicePixelRatio || 1) / zoom));
    const glassAlpha =
      this.settings.visualStyle === "glass" ? this.settings.glassOpacityPct / 100 : undefined;
    const isDirectMetalPreset =
      this.settings.themeSurfaceMode === "preset" && isMetalFinishId(this.settings.themePresetId);
    const customBaseHex =
      finish.kind === "metal" && !isDirectMetalPreset
        ? this.settings.themeSurfaceMode === "custom"
          ? this.settings.customBarHex
          : this.lastSurfaceBarHex
        : undefined;

    renderSurfaceBarToCanvas(this.metalCanvasEl, finish, {
      widthCss,
      heightCss,
      dpr,
      glassAlpha,
      customBaseHex,
      showChamfer: this.settings.depth3d !== "flat",
    });
  }

  private hasAnyVisibleNonOverflowAction(): boolean {
    return (
      !this.extensionsBtn.hidden ||
      !this.searchWrap.hidden ||
      !this.searchBtn.hidden ||
      !this.quickBookmarkBtn.hidden ||
      !this.pinBtn.hidden ||
      !this.settingsBtn.hidden
    );
  }

  private syncActionsVisibility(): void {
    const visibleContentActions =
      Number(!this.extensionsBtn.hidden) +
      Number(!this.searchBtn.hidden) +
      Number(!this.quickBookmarkBtn.hidden);
    const visibleChromeActions = Number(!this.pinBtn.hidden) + Number(!this.settingsBtn.hidden);
    const totalVisibleActionButtons = visibleContentActions + visibleChromeActions;

    this.actionDividerEl.hidden = !(
      visibleContentActions >= 1 &&
      visibleChromeActions >= 1 &&
      totalVisibleActionButtons >= 4
    );
    this.actionsEl.hidden = !this.hasAnyVisibleNonOverflowAction();
  }

  async show(
    focusFirst = false,
    autoOpenExtensions = false,
    autoOpenSearch = false,
  ): Promise<void> {
    this.ensureHostConnected();
    this.isOpen = true;
    this.microHandle.hidden = true;
    // Always re-promote to top of Top Layer when revealing so we beat newer host popovers
    this.ensureTopLayerOpen(true);
    this.bar.dataset.open = "true";
    this.syncMetalCanvas();

    if (autoOpenSearch) {
      this.openSearch();
    }

    if (this.settings.showPinnedExtensionsOnBar) {
      void this.ensureExtensionsStateForBar();
    }

    const urlChanged = window.location.href !== this.lastFetchedUrl;
    if (!this.state || this.stateDirty || urlChanged) {
      await this.refreshState();
    } else {
      this.scheduleLayout(true);
    }

    if (!this.isOpen) return;

    if (autoOpenSearch && !this.searchWrap.hidden) {
      this.searchInput.focus();
      return;
    }

    if (autoOpenExtensions) {
      this.scheduleCornerExtensionsOpen();
    }

    if (focusFirst) {
      this.captureCurrentFocus();
      const firstFocusable = this.getBarFocusables()[0];
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        this.bar.focus({ preventScroll: true });
      }
    }
  }

  hide(): void {
    const hadShadowFocus = this.shadow.activeElement !== null;
    this.isOpen = false;
    this.endCornerResize(false);
    this.resetBarSpatialEffects();
    this.hideHoverPill(true);
    this.hideDropLine();
    this.hideTooltip(false);
    this.endInternalDrag(false);
    this.clearExternalDragWatchdog();
    this.closeAllMenus();
    this.closeSearch(false);
    this.bar.dataset.open = "false";
    this.syncMicroHandleVisibility(true);
    if (hadShadowFocus) {
      this.restorePreviousFocus();
    }
  }

  async refreshState(folderIdOverride?: string): Promise<void> {
    if (this.activeDrag !== null && !folderIdOverride) {
      this.stateDirty = true;
      return;
    }
    const seq = ++this.refreshSeq;
    try {
      const data = await sendBg<InitStatePayload>({
        type: "GET_INIT_STATE",
        pageUrl: window.location.href,
        folderId: folderIdOverride ?? (this.activeFolderId || undefined),
      });
      if (seq !== this.refreshSeq) return; // Discard stale response
      this.state = data;
      this.stateRevision = data.revision;
      this.stateEpoch = data.swEpoch;
      this.stateDirty = false;
      this.clipboardSummary = data.clipboard ?? null;
      this.lastFetchedUrl = window.location.href;
      this.settings = data.settings;
      if (data.browserTheme !== undefined) {
        this.browserTheme = data.browserTheme ?? null;
      }
      this.activeFolderId = data.activeFolderId;
      // Assign zoom without intermediate layout pass (renderBarContents triggers one pass below)
      this.setZoom(data.zoom, false);
      this.applyAppearance();
      this.renderBarContents();
      if (this.settings.showPinnedExtensionsOnBar && !this.extensionsCache) {
        void this.ensureExtensionsStateForBar();
      }
    } catch {
      // Extension context may be reloading
    }
  }

  private findNodeInTree(id: string): BookmarkNode | null {
    if (!id || !this.state) return null;
    const direct = this.nodeById.get(id);
    if (direct) return direct;
    const stack: BookmarkNode[] = [...this.state.items];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (!cur) continue;
      if (cur.id === id) return cur;
      if (cur.children) {
        for (const child of cur.children) {
          stack.push(child);
        }
      }
    }
    return null;
  }

  private containsNodeId(root: BookmarkNode, targetId: string): boolean {
    if (root.id === targetId) return true;
    if (!root.children) return false;
    for (const child of root.children) {
      if (this.containsNodeId(child, targetId)) return true;
    }
    return false;
  }

  private isInvalidMoveTarget(
    dragged: BookmarkNode,
    targetNode: BookmarkNode | null,
    destParentId: string,
  ): boolean {
    if (targetNode && dragged.id === targetNode.id) return true;
    if (dragged.type === "folder") {
      if (dragged.id === destParentId) return true;
      if (this.containsNodeId(dragged, destParentId)) return true;
      const fresh = this.findNodeInTree(dragged.id);
      if (fresh && this.containsNodeId(fresh, destParentId)) return true;
    }
    return false;
  }

  private isPasteBlockedIntoFolder(folderId: string): boolean {
    const clip = this.clipboardSummary;
    if (!clip) return true;
    if (clip.mode === "cut" && clip.nodeType === "folder") {
      if (clip.sourceId === folderId) return true;
      const sourceNode = this.findNodeInTree(clip.sourceId);
      if (sourceNode && this.containsNodeId(sourceNode, folderId)) return true;
    }
    return false;
  }

  private renderBarContents(): void {
    if (!this.state) return;

    this.hideTooltip(false);
    this.barDragRectCache = null;
    this.menuDragRectCache = null;
    this.suppressHoverSwitchUntil = performance.now() + 200;

    // Snapshot open bookmark menu chain & focus BEFORE rebuilding (NEVER closes extensions drawer!)
    const openMenuSnapshot = this.openMenus.map((m) => ({
      level: m.level,
      folderId: m.folderId,
      scrollTop: m.element.scrollTop,
    }));
    const prevActive = this.shadow.activeElement;
    const prevFocusedInExt =
      prevActive instanceof HTMLElement &&
      this.extensionsPanelEl !== null &&
      this.extensionsPanelEl.contains(prevActive);
    const prevFocusedInSearch =
      prevActive instanceof HTMLElement &&
      (prevActive === this.searchInput || Boolean(this.searchMenuEl?.contains(prevActive)));
    const prevFocusedInBarId =
      !prevFocusedInExt &&
      !prevFocusedInSearch &&
      prevActive instanceof HTMLElement &&
      this.itemsEl.contains(prevActive)
        ? (prevActive.closest<HTMLElement>(".hb-item")?.dataset.id ?? null)
        : null;
    const prevFocusedInMenuId =
      !prevFocusedInExt &&
      !prevFocusedInSearch &&
      prevActive instanceof HTMLElement &&
      !this.itemsEl.contains(prevActive)
        ? (prevActive.closest<HTMLElement>(".hb-menu-item")?.dataset.nodeId ?? null)
        : null;
    const prevItemsScrollLeft = this.itemsEl.scrollLeft;

    // Close only bookmark menus + context menu (preserve open Extensions drawer!)
    this.closeMenusFromLevel(0);
    this.closeContextMenu();

    const showWorkspace = this.settings.showWorkspaceSwitcher && this.state.workspaces.length > 1;
    this.workspaceBtn.hidden = !showWorkspace;
    if (showWorkspace) {
      clearNode(this.workspaceBtn);
      this.workspaceBtn.appendChild(
        el("span", {
          className: "hb-pill-label",
          text: stripControlChars(this.state.activeFolderTitle),
        }),
      );
      this.workspaceBtn.appendChild(cloneIcon("chevronDown"));
    }

    this.nodeById.clear();
    const frag = document.createDocumentFragment();

    if (this.state.items.length === 0) {
      const addBtn = el(
        "button",
        {
          className: "hb-empty-cta-btn",
          type: "button",
          on: {
            click: () => {
              const rect = addBtn.getBoundingClientRect();
              void this.handleQuickBookmarkClick({ x: rect.left, y: rect.bottom });
            },
          },
        },
        el("span", { className: "hb-pill-label", text: "+ Bookmark this page" }),
      );
      frag.appendChild(
        el(
          "div",
          { className: "hb-empty-cta" },
          el("span", { text: "Empty folder — drag links here or" }),
          addBtn,
        ),
      );
      this.hideHoverPill(true);
      this.hideDropLine();
      delete this.itemsEl.dataset.pillReady;
      this.itemsEl.replaceChildren(frag);
      this.overflowItems = [];
      this.overflowBtn.hidden = true;
      this.syncActionsVisibility();
      this.syncPinnedStripBudget();
      delete this.itemsEl.dataset.overflowing;
      delete this.itemsEl.dataset.scrollLeft;
      delete this.itemsEl.dataset.scrollRight;
      this.syncCurrentPageIndicators(window.location.href);
    } else {
      let firstButtonAssigned = false;
      for (const item of this.state.items) {
        if (item.type === "separator") {
          frag.appendChild(
            el("div", {
              className: "hb-item-separator",
              attrs: { role: "separator", "aria-orientation": "vertical" },
            }),
          );
          continue;
        }
        this.nodeById.set(item.id, item);
        const itemEl = this.createBarItemEl(item, !firstButtonAssigned);
        firstButtonAssigned = true;
        frag.appendChild(itemEl);
      }

      this.hideHoverPill(true);
      this.hideDropLine();
      this.itemsEl.replaceChildren(this.hoverPillEl, this.dropLineEl, frag);
      if (!this.isMotionDisabled() && this.settings.visualStyle !== "high-contrast") {
        this.itemsEl.dataset.pillReady = "true";
      } else {
        delete this.itemsEl.dataset.pillReady;
      }
      this.syncCurrentPageIndicators(window.location.href);
      this.lastLayoutWidth = -1;
      this.layoutItemsAndOverflow();
      if (this.settings.overflowMode === "scroll" && prevItemsScrollLeft > 0) {
        this.itemsEl.scrollLeft = prevItemsScrollLeft;
        this.updateScrollOverflowState();
      }
    }

    // Rehydrate previously open bookmark menus seamlessly (zero animation flicker)
    if (openMenuSnapshot.length > 0 && this.isOpen) {
      for (const snap of openMenuSnapshot) {
        if (snap.folderId === "__quick_folder_picker__") {
          // Close picker automatically if the page became bookmarked externally
          if (this.state.currentPageBookmark !== null) {
            break;
          }
          continue;
        }
        if (snap.folderId === "__workspace__") {
          if (!this.workspaceBtn.hidden) {
            this.openWorkspaceMenu(false, false, true);
            const reopened = this.openMenus[this.openMenus.length - 1];
            if (reopened) reopened.element.scrollTop = snap.scrollTop;
          }
          break;
        }
        if (snap.folderId === "__overflow__") {
          if (!this.overflowBtn.hidden && this.overflowItems.length > 0) {
            this.openOverflowMenu(false, false, true);
            const reopened = this.openMenus[this.openMenus.length - 1];
            if (reopened) reopened.element.scrollTop = snap.scrollTop;
            continue;
          }
          break;
        }
        const folderNode = this.findNodeInTree(snap.folderId);
        if (folderNode?.type !== "folder") break;
        let anchor: HTMLElement | null = null;
        if (snap.level === 0) {
          for (const itemEl of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
            if (itemEl.dataset.id === snap.folderId && !itemEl.hidden) {
              anchor = itemEl;
              break;
            }
          }
        } else {
          const parentEntry = this.openMenus[this.openMenus.length - 1];
          if (parentEntry) {
            for (const rowEl of parentEntry.element.querySelectorAll<HTMLElement>(
              ".hb-menu-item",
            )) {
              if (rowEl.dataset.folderId === snap.folderId) {
                anchor = rowEl;
                break;
              }
            }
          }
        }
        if (!anchor) break;
        this.openFolderMenu(folderNode, anchor, snap.level, false, false, true);
        const reopened = this.openMenus[this.openMenus.length - 1];
        if (reopened) {
          reopened.element.scrollTop = snap.scrollTop;
        }
      }
    }

    // Restore focus cleanly without stealing focus from Extensions drawer, Search, or Dialog
    if (!prevFocusedInExt && !prevFocusedInSearch && !this.dialogEl.open) {
      if (prevFocusedInMenuId && this.openMenus.length > 0) {
        let restoredRow: HTMLElement | null = null;
        for (let i = this.openMenus.length - 1; i >= 0; i--) {
          const entry = this.openMenus[i];
          if (!entry) continue;
          for (const row of entry.element.querySelectorAll<HTMLElement>(".hb-menu-item")) {
            if (row.dataset.nodeId === prevFocusedInMenuId) {
              restoredRow = row;
              break;
            }
          }
          if (restoredRow) break;
        }
        if (this.isFocusableTarget(restoredRow)) {
          restoredRow.focus({ preventScroll: true });
          restoredRow.scrollIntoView({ block: "nearest" });
        }
      } else if (prevFocusedInBarId) {
        let restoredItem: HTMLElement | null = null;
        for (const item of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
          if (item.dataset.id === prevFocusedInBarId && !item.hidden) {
            restoredItem = item;
            break;
          }
        }
        if (this.isFocusableTarget(restoredItem)) {
          for (const item of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
            item.tabIndex = item === restoredItem ? 0 : -1;
          }
          restoredItem.focus({ preventScroll: true });
          restoredItem.scrollIntoView({ block: "nearest", inline: "nearest" });
        } else if (
          this.overflowItems.some((item) => item.id === prevFocusedInBarId) &&
          this.isFocusableTarget(this.overflowBtn)
        ) {
          this.overflowBtn.focus({ preventScroll: true });
        } else {
          this.focusBarFallback();
        }
      }
    }

    // Live-refresh open search results in place
    if (!this.searchWrap.hidden) {
      const q = this.searchInput.value.trim();
      if (q) {
        void this.executeSearch(q);
      }
    }
  }

  private createBarItemEl(node: BookmarkNode, initialTabStop: boolean): HTMLElement {
    const isFolder = node.type === "folder";
    const directCount = isFolder ? countDirectChildren(node) : 0;
    const showBadge = isFolder && this.settings.showFolderBadges && directCount > 0;
    const icon = isFolder
      ? el(
          "span",
          { className: "hb-item-icon", dataset: { folder: "true" } },
          cloneFolderIcon(this.settings.folderIconStyle),
        )
      : this.settings.showFavicons
        ? renderFaviconEl(node.faviconData, node.monogram, node.hue)
        : null;

    const attrs: Record<string, string> = {
      draggable: "true",
      role: "menuitem",
      tabindex: initialTabStop ? "0" : "-1",
    };
    if (isFolder) {
      attrs["aria-haspopup"] = "menu";
      attrs["aria-expanded"] = "false";
    }
    const safeTitle = stripControlChars(node.title);
    const accessibleTitle = safeTitle || (node.url ? formatTooltipUrl(node.url, 64) : "Untitled");
    if (showBadge) {
      attrs["aria-label"] =
        `${accessibleTitle} (${directCount} ${directCount === 1 ? "item" : "items"})`;
    } else if (this.settings.density === "icon-only" || !safeTitle) {
      attrs["aria-label"] = accessibleTitle;
    }

    const dataset: Record<string, string> = { id: node.id, kind: node.type };
    if (this.isNodeCut(node.id)) {
      dataset.cut = "true";
    }

    const labelText =
      safeTitle || (!this.settings.showFavicons && !isFolder ? accessibleTitle : "");

    return el(
      "button",
      {
        className: "hb-item",
        type: "button",
        dataset,
        attrs,
      },
      icon,
      el("span", { className: "hb-item-label", text: labelText }),
      showBadge
        ? el(
            "span",
            {
              className: "hb-folder-badge",
              attrs: { "aria-hidden": "true" },
            },
            el("span", {
              className: "hb-badge-label",
              text: directCount > 99 ? "99+" : String(directCount),
            }),
          )
        : null,
    );
  }

  private findItemButton(
    target: EventTarget | null,
  ): { el: HTMLElement; node: BookmarkNode } | null {
    if (!(target instanceof Element)) return null;
    const btn = target.closest<HTMLElement>(".hb-item");
    if (!btn) return null;
    const id = btn.dataset.id;
    if (!id) return null;
    const node = this.nodeById.get(id);
    if (!node) return null;
    return { el: btn, node };
  }

  private clearBarHoverSwitchTimer(): void {
    if (this.barHoverSwitchTimer !== null) {
      window.clearTimeout(this.barHoverSwitchTimer);
      this.barHoverSwitchTimer = null;
    }
  }

  private scheduleBarHoverSwitch(fn: () => void): void {
    this.clearBarHoverSwitchTimer();
    this.barHoverSwitchTimer = window.setTimeout(() => {
      this.barHoverSwitchTimer = null;
      if (!this.isOpen) return;
      fn();
    }, 45);
  }

  /**
   * Event delegation on itemsEl: minimal listeners regardless of bookmark count!
   */
  private setupBarItemsDelegation(): void {
    this.itemsEl.addEventListener("click", (e) => {
      this.hideTooltip(false);
      const hit = this.findItemButton(e.target);
      if (!hit) return;
      e.stopPropagation();
      if (hit.node.type === "folder") {
        this.clearBarHoverSwitchTimer();
        this.toggleFolderMenu(hit.node, hit.el, 0, false);
      } else if (hit.node.url) {
        const disp = resolveClickDisposition(e, this.settings.defaultClickAction);
        void this.openBookmarkUrl(hit.node.url, disp, hit.node.id);
        this.handlePostOpenHide(disp, false);
      }
    });

    this.itemsEl.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      this.hideTooltip(false);
      const hit = this.findItemButton(e.target);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      if (hit.node.type === "folder") {
        void this.confirmAndOpenAll(hit.node, false, false);
      } else if (hit.node.url) {
        void this.openBookmarkUrl(hit.node.url, "background", hit.node.id);
        this.handlePostOpenHide("background", false);
      }
    });

    // Debounced hover-switch between top-level folders + sliding hover pill + unified tooltip
    this.itemsEl.addEventListener("pointerover", (e) => {
      if (e.pointerType === "touch") return;
      const pointerMoved =
        Number.isNaN(this.lastBarPtrX) ||
        Math.hypot(e.clientX - this.lastBarPtrX, e.clientY - this.lastBarPtrY) >= 2;
      this.lastBarPtrX = e.clientX;
      this.lastBarPtrY = e.clientY;
      const hit = this.findItemButton(e.target);
      if (hit) {
        this.moveHoverPillTo(hit.el);
        this.scheduleTooltip(hit.el, this.buildBookmarkTooltipSpec(hit.node, false));
      } else {
        this.scheduleHideHoverPill();
        this.hideTooltip(true);
      }
      if (hit?.node.type !== "folder") {
        this.clearBarHoverSwitchTimer();
        return;
      }
      if (!pointerMoved && performance.now() < this.suppressHoverSwitchUntil) {
        return;
      }
      if (this.openMenus.length > 0 && this.openMenus[0]?.folderId !== hit.node.id) {
        this.scheduleBarHoverSwitch(() => {
          if (hit.el.isConnected) {
            this.openFolderMenu(hit.node, hit.el, 0, false);
          }
        });
      }
    });

    this.itemsEl.addEventListener("pointerleave", () => {
      this.clearBarHoverSwitchTimer();
      this.hideTooltip(true);
      delete this.hoverPillEl.dataset.pressed;
      const active = this.shadow.activeElement;
      if (
        active instanceof HTMLElement &&
        active.classList.contains("hb-item") &&
        this.itemsEl.contains(active) &&
        active.matches(":focus-visible")
      ) {
        this.moveHoverPillTo(active);
      } else {
        this.scheduleHideHoverPill();
      }
    });

    this.itemsEl.addEventListener("focusin", (e) => {
      const hit = this.findItemButton(e.target);
      if (hit) {
        this.moveHoverPillTo(hit.el);
        if (hit.el.matches(":focus-visible")) {
          this.scheduleTooltip(hit.el, this.buildBookmarkTooltipSpec(hit.node, false), true);
        }
      }
    });

    this.itemsEl.addEventListener("focusout", (e) => {
      this.hideTooltip(false);
      const next = e.relatedTarget as Node | null;
      if (!next || !this.itemsEl.contains(next)) {
        this.scheduleHideHoverPill();
      }
    });

    this.itemsEl.addEventListener("pointerdown", (e) => {
      this.hideTooltip(false);
      if (e.button !== 0) return;
      const hit = this.findItemButton(e.target);
      if (hit && this.canUseHoverPill()) {
        this.moveHoverPillTo(hit.el);
        this.hoverPillEl.dataset.pressed = "true";
      }
    });

    const clearPillPressed = () => {
      delete this.hoverPillEl.dataset.pressed;
    };
    this.itemsEl.addEventListener("pointerup", clearPillPressed);
    this.itemsEl.addEventListener("pointercancel", clearPillPressed);

    this.itemsEl.addEventListener(
      "wheel",
      (e) => {
        this.hideTooltip(false);
        if (this.settings.overflowMode !== "scroll") return;
        if (this.itemsEl.scrollWidth <= this.itemsEl.clientWidth + 1) return;
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (delta === 0) return;
        e.preventDefault();
        this.itemsEl.scrollLeft += delta;
        if (this.openMenus.length > 0 || this.contextMenuEl) {
          this.closeMenusFromLevel(0);
          this.closeContextMenu();
        }
      },
      { passive: false },
    );

    this.itemsEl.addEventListener(
      "scroll",
      () => {
        this.hideTooltip(false);
        if (this.settings.overflowMode !== "scroll" && !this.wheelScrollActive) return;
        this.hideHoverPill(false);
        if (this.openMenus.length > 0 || this.contextMenuEl || this.quickSettingsMenuEl) {
          this.closeAllMenus();
        }
        this.scheduleScrollOverflowSync();
      },
      { passive: true },
    );

    this.itemsEl.addEventListener("contextmenu", (e) => {
      this.hideTooltip(false);
      const hit = this.findItemButton(e.target);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      let x = e.clientX;
      let y = e.clientY;
      if (x === 0 && y === 0) {
        const rect = hit.el.getBoundingClientRect();
        x = rect.left;
        y = rect.bottom + 4;
      }
      this.openItemContextMenu(hit.node, x, y, true, hit.el);
    });

    // SEC-04: Private closure `this.activeDrag` ONLY (zero DataTransfer ID/URL leakage!)
    this.itemsEl.addEventListener("dragstart", (e) => {
      const hit = this.findItemButton(e.target);
      if (!hit) return;
      e.stopPropagation();
      this.startInternalDrag(hit.node, hit.el, false, e);
    });

    this.itemsEl.addEventListener("dragend", (e) => {
      e.stopPropagation();
      this.endInternalDrag(this.dropOccurredInside);
    });

    this.itemsEl.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.activeDrag) {
        this.touchExternalDragKeepalive();
      }
      if (this.settings.overflowMode === "scroll") {
        this.updateDragEdgeScroll(this.itemsEl, "x", e.clientX);
      }

      const resolved = this.resolveBarDropTarget(e.clientX, e.target);
      if (resolved.kind === "invalid") {
        this.clearDragHighlight();
        this.cancelDragHoverFolder();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
        return;
      }
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = this.activeDrag ? "move" : "copy";
      }
      if (resolved.kind === "empty") {
        this.cancelDragHoverFolder();
        if (this.activeDragOverEl !== this.itemsEl || this.activeDragOverPos !== "empty") {
          this.clearDragHighlight();
          this.itemsEl.dataset.dragOver = "empty";
          this.activeDragOverEl = this.itemsEl;
          this.activeDragOverPos = "empty";
        }
        return;
      }

      const { el: targetEl, node: targetNode, pos: nextPos } = resolved;
      if (!targetEl || !targetNode || !nextPos) return;

      if (nextPos === "into" && targetNode.type === "folder") {
        if (this.openMenus[0]?.folderId !== targetNode.id) {
          this.scheduleDragSpringLoad(targetNode.id, targetEl, 400, () => {
            this.openFolderMenu(targetNode, targetEl, 0, false);
          });
        }
      } else {
        this.cancelDragHoverFolder();
      }

      if (this.activeDragOverEl !== targetEl || this.activeDragOverPos !== nextPos) {
        this.clearDragHighlight();
        targetEl.dataset.dragOver = nextPos;
        this.activeDragOverEl = targetEl;
        this.activeDragOverPos = nextPos;
      }
      if (nextPos === "before" || nextPos === "after") {
        this.showDropLine(targetEl, nextPos);
      } else {
        this.hideDropLine();
      }
    });

    this.itemsEl.addEventListener("dragleave", (e) => {
      const related = e.relatedTarget as Node | null;
      if (related && this.itemsEl.contains(related)) return;
      this.clearDragHighlight();
      this.cancelDragHoverFolder();
      if (this.dragEdgeScrollTarget === this.itemsEl) {
        this.stopDragEdgeScroll();
      }
    });

    this.itemsEl.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cancelDragHoverFolder();
      this.stopDragEdgeScroll();
      const resolved = this.resolveBarDropTarget(e.clientX, e.target);
      this.clearDragHighlight();
      this.dropOccurredInside = true;
      if (resolved.kind === "invalid") {
        this.endInternalDrag(true);
        return;
      }
      if (resolved.kind === "empty") {
        void this.handleDropTarget(e.dataTransfer, null, null, this.activeFolderId);
        return;
      }
      void this.handleDropTarget(
        e.dataTransfer,
        resolved.node ?? null,
        resolved.pos ?? null,
        this.activeFolderId,
      );
    });
  }

  private startInternalDrag(
    node: BookmarkNode,
    sourceEl: HTMLElement,
    fromMenu: boolean,
    e: DragEvent,
  ): void {
    this.hideTooltip(false);
    this.hideHoverPill(true);
    this.clearBarTilt();
    this.dropOccurredInside = false;
    this.activeDrag = { id: node.id, node, sourceEl, fromMenu };
    this.root.dataset.dragging = "true";
    // Defer opacity dimming by 1 rAF so Chromium captures a crisp 100%-opacity drag ghost
    if (this.dragStartRafId !== null) {
      window.cancelAnimationFrame(this.dragStartRafId);
    }
    this.dragStartRafId = window.requestAnimationFrame(() => {
      this.dragStartRafId = null;
      if (this.activeDrag?.id === node.id && sourceEl.isConnected) {
        sourceEl.dataset.dragging = "true";
      }
    });
    this.hooks.onLockChange("drag", true);
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      // Minimal opaque payload required by Chromium to start drag without leaking URLs or IDs
      e.dataTransfer.setData("text/plain", "");
    }
  }

  private endInternalDrag(droppedInside = false): void {
    const hadDrag = this.activeDrag !== null;
    if (this.dragStartRafId !== null) {
      window.cancelAnimationFrame(this.dragStartRafId);
      this.dragStartRafId = null;
    }
    this.activeDrag = null;
    this.barDragRectCache = null;
    this.menuDragRectCache = null;
    delete this.root.dataset.dragging;
    this.clearDragHighlight();
    this.cancelDragHoverFolder();
    this.stopDragEdgeScroll();
    this.clearExternalDragWatchdog();
    for (const elNode of this.stage.querySelectorAll<HTMLElement>(
      "[data-dragging], [data-spring-loading], [data-drag-over]",
    )) {
      delete elNode.dataset.dragging;
      delete elNode.dataset.springLoading;
      delete elNode.dataset.dragOver;
    }
    if (hadDrag) {
      const inside = droppedInside || this.dropOccurredInside;
      this.dropOccurredInside = false;
      if (inside) {
        this.hooks.onBarEnter();
      }
      this.hooks.onLockChange("drag", false);
      if (!inside) {
        this.hooks.onBarLeave();
      }
      if (this.stateDirty && this.isOpen && !document.hidden) {
        void this.refreshState();
      }
    }
  }

  private touchExternalDragKeepalive(): void {
    if (this.activeDrag !== null) return;
    if (!this.externalDragLockActive) {
      this.externalDragLockActive = true;
      this.hooks.onLockChange("ext-drag", true);
    }
    if (this.externalDragCloseTimer !== null) {
      window.clearTimeout(this.externalDragCloseTimer);
    }
    this.externalDragCloseTimer = window.setTimeout(() => {
      this.externalDragCloseTimer = null;
      this.clearDragHighlight();
      this.cancelDragHoverFolder();
      this.stopDragEdgeScroll();
      if (this.externalDragLockActive) {
        this.externalDragLockActive = false;
        this.hooks.onLockChange("ext-drag", false);
      }
    }, 350);
  }

  private clearExternalDragWatchdog(): void {
    if (this.externalDragCloseTimer !== null) {
      window.clearTimeout(this.externalDragCloseTimer);
      this.externalDragCloseTimer = null;
    }
    if (this.externalDragLockActive) {
      this.externalDragLockActive = false;
      this.hooks.onLockChange("ext-drag", false);
    }
  }

  private resolveBarDropTarget(
    clientX: number,
    target: EventTarget | null,
  ): {
    kind: "empty" | "item" | "invalid";
    el?: HTMLElement;
    node?: BookmarkNode;
    pos?: "into" | "before" | "after";
  } {
    const visibleItems: HTMLElement[] = [];
    for (const item of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
      if (!item.hidden) visibleItems.push(item);
    }
    if (visibleItems.length === 0) {
      if (
        this.activeDrag &&
        this.isInvalidMoveTarget(this.activeDrag.node, null, this.activeFolderId)
      ) {
        return { kind: "invalid" };
      }
      return { kind: "empty" };
    }

    const isRtl = getComputedStyle(this.itemsEl).direction === "rtl";
    const directHit = this.findItemButton(target);
    if (directHit && !directHit.el.hidden) {
      const rect = directHit.el.getBoundingClientRect();
      const relX = (clientX - rect.left) / Math.max(rect.width, 1);
      const isBeforeHalf = isRtl ? relX > 0.5 : relX < 0.5;
      const pos: "into" | "before" | "after" =
        directHit.node.type === "folder" && relX > 0.25 && relX < 0.75
          ? "into"
          : isBeforeHalf
            ? "before"
            : "after";
      if (this.activeDrag) {
        if (this.activeDrag.id === directHit.node.id) return { kind: "invalid" };
        const destParent = pos === "into" ? directHit.node.id : directHit.node.parentId;
        if (
          this.isInvalidMoveTarget(
            this.activeDrag.node,
            pos === "into" ? directHit.node : null,
            destParent,
          )
        ) {
          return { kind: "invalid" };
        }
      }
      return { kind: "item", el: directHit.el, node: directHit.node, pos };
    }

    // Gap / separator / center or space-between margin resolution (RTL-aware & cached briefly)
    let resolvedEl: HTMLElement | null = null;
    let resolvedPos: "before" | "after" = "before";
    const now = performance.now();
    let rects: DOMRect[];
    if (
      this.barDragRectCache &&
      this.barDragRectCache.scrollLeft === this.itemsEl.scrollLeft &&
      this.barDragRectCache.count === visibleItems.length &&
      now - this.barDragRectCache.ts < 45
    ) {
      rects = this.barDragRectCache.rects;
    } else {
      rects = visibleItems.map((elItem) => elItem.getBoundingClientRect());
      this.barDragRectCache = {
        scrollLeft: this.itemsEl.scrollLeft,
        count: visibleItems.length,
        ts: now,
        rects,
      };
    }
    const firstRect = rects[0];
    const lastRect = rects[rects.length - 1];
    if (isRtl) {
      if (firstRect && clientX >= firstRect.right) {
        resolvedEl = visibleItems[0] ?? null;
        resolvedPos = "before";
      } else if (lastRect && clientX <= lastRect.left) {
        resolvedEl = visibleItems[visibleItems.length - 1] ?? null;
        resolvedPos = "after";
      } else {
        for (let i = 0; i < rects.length; i++) {
          const cur = rects[i];
          if (!cur) continue;
          if (clientX >= cur.left && clientX <= cur.right) {
            resolvedEl = visibleItems[i] ?? null;
            resolvedPos = clientX > (cur.left + cur.right) / 2 ? "before" : "after";
            break;
          }
          const next = rects[i + 1];
          if (next && clientX < cur.left && clientX > next.right) {
            const mid = (cur.left + next.right) / 2;
            if (clientX > mid) {
              resolvedEl = visibleItems[i] ?? null;
              resolvedPos = "after";
            } else {
              resolvedEl = visibleItems[i + 1] ?? null;
              resolvedPos = "before";
            }
            break;
          }
        }
      }
    } else if (firstRect && clientX <= firstRect.left) {
      resolvedEl = visibleItems[0] ?? null;
      resolvedPos = "before";
    } else if (lastRect && clientX >= lastRect.right) {
      resolvedEl = visibleItems[visibleItems.length - 1] ?? null;
      resolvedPos = "after";
    } else {
      for (let i = 0; i < rects.length; i++) {
        const cur = rects[i];
        if (!cur) continue;
        if (clientX >= cur.left && clientX <= cur.right) {
          resolvedEl = visibleItems[i] ?? null;
          resolvedPos = clientX < (cur.left + cur.right) / 2 ? "before" : "after";
          break;
        }
        const next = rects[i + 1];
        if (next && clientX > cur.right && clientX < next.left) {
          const mid = (cur.right + next.left) / 2;
          if (clientX < mid) {
            resolvedEl = visibleItems[i] ?? null;
            resolvedPos = "after";
          } else {
            resolvedEl = visibleItems[i + 1] ?? null;
            resolvedPos = "before";
          }
          break;
        }
      }
    }

    if (!resolvedEl) {
      resolvedEl = visibleItems[visibleItems.length - 1] ?? null;
      resolvedPos = "after";
    }
    const id = resolvedEl?.dataset.id;
    const node = id ? this.nodeById.get(id) : undefined;
    if (!resolvedEl || !node) return { kind: "empty" };
    if (this.activeDrag) {
      if (this.activeDrag.id === node.id) return { kind: "invalid" };
      if (this.isInvalidMoveTarget(this.activeDrag.node, null, node.parentId)) {
        return { kind: "invalid" };
      }
    }
    return { kind: "item", el: resolvedEl, node, pos: resolvedPos };
  }

  private updateDragEdgeScroll(container: HTMLElement, axis: "x" | "y", clientPos: number): void {
    const canScroll =
      axis === "x"
        ? container.scrollWidth > container.clientWidth + 2
        : container.scrollHeight > container.clientHeight + 2;
    if (!canScroll) {
      if (this.dragEdgeScrollTarget === container) this.stopDragEdgeScroll();
      return;
    }
    const rect = container.getBoundingClientRect();
    const start = axis === "x" ? rect.left : rect.top;
    const end = axis === "x" ? rect.right : rect.bottom;
    const zone = 28;
    let dir: -1 | 0 | 1 = 0;
    if (clientPos < start + zone) dir = -1;
    else if (clientPos > end - zone) dir = 1;

    if (dir === 0) {
      if (this.dragEdgeScrollTarget === container) this.stopDragEdgeScroll();
      return;
    }
    this.dragEdgeScrollTarget = container;
    this.dragEdgeScrollAxis = axis;
    this.dragEdgeScrollDir = dir;
    if (this.dragEdgeScrollRafId !== null) return;

    const step = () => {
      if (!this.dragEdgeScrollTarget?.isConnected || this.dragEdgeScrollDir === 0) {
        this.dragEdgeScrollRafId = null;
        return;
      }
      if (this.dragEdgeScrollAxis === "x") {
        this.dragEdgeScrollTarget.scrollLeft += this.dragEdgeScrollDir * 8;
      } else {
        this.dragEdgeScrollTarget.scrollTop += this.dragEdgeScrollDir * 6;
      }
      this.dragEdgeScrollRafId = window.requestAnimationFrame(step);
    };
    this.dragEdgeScrollRafId = window.requestAnimationFrame(step);
  }

  private stopDragEdgeScroll(): void {
    if (this.dragEdgeScrollRafId !== null) {
      window.cancelAnimationFrame(this.dragEdgeScrollRafId);
      this.dragEdgeScrollRafId = null;
    }
    this.dragEdgeScrollTarget = null;
    this.dragEdgeScrollDir = 0;
  }

  private scheduleDragSpringLoad(
    folderId: string,
    targetEl: HTMLElement,
    delayMs: number,
    onOpen: () => void,
  ): void {
    if (this.dragHoverFolderId === folderId && this.dragHoverFolderTimer !== null) {
      return;
    }
    this.cancelDragHoverFolder();
    this.dragHoverFolderId = folderId;
    this.dragSpringTargetEl = targetEl;
    targetEl.dataset.springLoading = "true";
    this.dragHoverFolderTimer = window.setTimeout(() => {
      this.dragHoverFolderTimer = null;
      this.dragHoverFolderId = null;
      if (this.dragSpringTargetEl) {
        delete this.dragSpringTargetEl.dataset.springLoading;
        this.dragSpringTargetEl = null;
      }
      if (this.isOpen && targetEl.isConnected) {
        onOpen();
      }
    }, delayMs);
  }

  private async handleDropTarget(
    dt: DataTransfer | null,
    targetNode: BookmarkNode | null,
    dropPos: string | null,
    fallbackParentId?: string,
  ): Promise<void> {
    const dragged = this.activeDrag;
    this.endInternalDrag(true);

    try {
      const destFallbackParent = fallbackParentId || this.activeFolderId;
      // C4 + SEC-04: Internal drags NEVER fall through to external URL bookmark creation
      if (dragged) {
        if (!targetNode) {
          if (
            destFallbackParent &&
            !this.isInvalidMoveTarget(dragged.node, null, destFallbackParent)
          ) {
            await sendBg({
              type: "MOVE_BOOKMARK",
              id: dragged.id,
              parentId: destFallbackParent,
            });
            await this.refreshState();
          }
          return;
        }
        if (dragged.id === targetNode.id) return; // Self-drop is a safe no-op!

        if (dropPos === "into" && targetNode.type === "folder") {
          if (this.isInvalidMoveTarget(dragged.node, targetNode, targetNode.id)) return;
          await sendBg({ type: "MOVE_BOOKMARK", id: dragged.id, parentId: targetNode.id });
        } else {
          if (this.isInvalidMoveTarget(dragged.node, null, targetNode.parentId)) return;
          const pos: "before" | "after" = dropPos === "after" ? "after" : "before";
          const targetIndex = pos === "after" ? targetNode.index + 1 : targetNode.index;
          await sendBg({
            type: "MOVE_BOOKMARK",
            id: dragged.id,
            parentId: targetNode.parentId,
            index: Math.max(0, targetIndex),
            relativeTo: { id: targetNode.id, position: pos },
          });
        }
        await this.refreshState();
        return;
      }

      // External webpage link dropped onto bar / folder / submenu!
      const externalUrl = this.extractDroppedUrl(dt);
      if (!externalUrl) return;
      const title = this.extractDroppedTitle(dt, externalUrl);
      const isNewCurrentPage =
        !this.state?.currentPageBookmark &&
        normalizePageUrl(externalUrl) === normalizePageUrl(window.location.href);
      if (targetNode) {
        const isIntoFolder = dropPos === "into" && targetNode.type === "folder";
        const parentId = isIntoFolder ? targetNode.id : targetNode.parentId;
        const isAfter = !isIntoFolder && dropPos === "after";
        const index = isIntoFolder ? undefined : isAfter ? targetNode.index + 1 : targetNode.index;
        await sendBg({
          type: "CREATE_BOOKMARK",
          parentId,
          ...(index !== undefined ? { index } : {}),
          ...(isAfter ? { afterNodeId: targetNode.id } : {}),
          title,
          url: externalUrl,
        });
      } else if (destFallbackParent) {
        await sendBg({
          type: "CREATE_BOOKMARK",
          parentId: destFallbackParent,
          title,
          url: externalUrl,
        });
      }
      if (isNewCurrentPage) {
        this.pendingStarPop = true;
      }
      this.showToast(`Saved "${title}"`);
      await this.refreshState();
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not move bookmark");
    }
  }

  private extractDroppedUrl(dt: DataTransfer | null): string | null {
    if (!dt) return null;
    const mozUrl = dt.getData("text/x-moz-url")?.trim() ?? "";
    if (mozUrl) {
      const firstMozLine = mozUrl.split(/\r?\n/)[0]?.trim() ?? "";
      if (isSafeHttpUrl(firstMozLine)) return firstMozLine;
    }
    const raw = (dt.getData("text/uri-list") || dt.getData("text/plain") || "").trim();
    const firstLine = raw.split(/\r?\n/).find((l) => l && !l.startsWith("#")) ?? "";
    return isSafeHttpUrl(firstLine) ? firstLine : null;
  }

  private decodeBasicHtmlEntities(raw: string): string {
    const decodeSafeCodePoint = (cp: number): string => {
      if (
        !Number.isInteger(cp) ||
        cp < 0x20 ||
        cp === 0x7f ||
        (cp >= 0x80 && cp <= 0x9f) ||
        (cp >= 0xd800 && cp <= 0xdfff) ||
        cp === 0x061c ||
        cp === 0x200e ||
        cp === 0x200f ||
        (cp >= 0x202a && cp <= 0x202e) ||
        (cp >= 0x2066 && cp <= 0x2069) ||
        cp > 0x10ffff
      ) {
        return "";
      }
      return String.fromCodePoint(cp);
    };
    return raw.replace(
      /&(?:#x([0-9a-fA-F]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos|nbsp));/gi,
      (full, hex?: string, dec?: string, named?: string) => {
        if (hex) {
          return decodeSafeCodePoint(Number.parseInt(hex, 16));
        }
        if (dec) {
          return decodeSafeCodePoint(Number.parseInt(dec, 10));
        }
        switch (named?.toLowerCase()) {
          case "amp":
            return "&";
          case "lt":
            return "<";
          case "gt":
            return ">";
          case "quot":
            return '"';
          case "apos":
            return "'";
          case "nbsp":
            return " ";
          default:
            return full;
        }
      },
    );
  }

  private extractDroppedTitle(dt: DataTransfer | null, fallbackUrl: string): string {
    if (dt) {
      const html = dt.getData("text/html")?.slice(0, 16_384).trim() ?? "";
      if (html) {
        // Pure string extraction (never calls DOMParser — zero Trusted Types CSP violations!)
        const match = /<a\b[^>]*>([\s\S]{1,4096}?)<\/a>/i.exec(html);
        if (match?.[1]) {
          const stripped = match[1].replace(/<[^>]*>/g, " ");
          const anchorText = stripControlChars(this.decodeBasicHtmlEntities(stripped))
            .replace(/\s+/g, " ")
            .trim();
          if (anchorText && !/^https?:\/\//i.test(anchorText)) {
            return anchorText.slice(0, 120);
          }
        }
      }
      const mozUrl = dt.getData("text/x-moz-url")?.trim() ?? "";
      if (mozUrl) {
        const lines = mozUrl.split(/\r?\n/);
        const mozTitle = stripControlChars(lines[1] ?? "")
          .replace(/\s+/g, " ")
          .trim();
        if (mozTitle && !/^https?:\/\//i.test(mozTitle)) {
          return mozTitle.slice(0, 120);
        }
      }
      const plain = stripControlChars(dt.getData("text/plain") ?? "")
        .replace(/\s+/g, " ")
        .trim();
      if (plain && !/^https?:\/\//i.test(plain)) {
        return plain.slice(0, 120);
      }
    }
    try {
      return stripControlChars(new URL(fallbackUrl).hostname.replace(/^www\./, ""));
    } catch {
      return stripControlChars(fallbackUrl);
    }
  }

  private clearDragHighlight(): void {
    this.hideDropLine();
    if (this.activeDragOverEl) {
      delete this.activeDragOverEl.dataset.dragOver;
      this.activeDragOverEl = null;
      this.activeDragOverPos = null;
    }
  }

  private cancelDragHoverFolder(): void {
    if (this.dragHoverFolderTimer !== null) {
      window.clearTimeout(this.dragHoverFolderTimer);
      this.dragHoverFolderTimer = null;
    }
    this.dragHoverFolderId = null;
    if (this.dragSpringTargetEl) {
      delete this.dragSpringTargetEl.dataset.springLoading;
      this.dragSpringTargetEl = null;
    }
  }

  private scheduleLayout(force: boolean): void {
    if (force) this.lastLayoutWidth = -1;
    if (this.layoutRafId !== null) return;
    this.layoutRafId = window.requestAnimationFrame(() => {
      this.layoutRafId = null;
      this.layoutItemsAndOverflow();
    });
  }

  private getActionBtnSizePx(): number {
    const lineH = this.settings.fontSizePx + 4;
    const contentH = Math.max(this.settings.iconSizePx, lineH);
    const effH = Math.max(this.settings.barHeightPx, contentH + 10);
    const itemH = Math.min(effH - 6, Math.max(contentH + 6, effH - 8));
    return Math.ceil(Math.max(18, Math.min(40, Math.min(itemH, this.settings.iconSizePx + 14))));
  }

  private getOverflowBtnReservePx(): number {
    return this.getActionBtnSizePx() + 2;
  }

  /**
   * Single batched Read -> Single batched Write overflow calculation.
   * Deterministic pinned-strip budget runs first using `bar.clientWidth` only (never `itemsEl`),
   * always reserving `overflowReserve`, guaranteeing zero ResizeObserver oscillation.
   */
  private layoutItemsAndOverflow(force = false): void {
    if (force) this.lastLayoutWidth = -1;
    this.syncPinnedStripBudget();
    if (!this.state || this.state.items.length === 0) return;
    const isMultiline = this.root.dataset.multiline === "true";
    const isWheelScroll = !isMultiline && this.wheelScrollActive;
    const avail = this.itemsEl.clientWidth;
    if (avail <= 0) return;
    if (
      avail === this.lastLayoutWidth &&
      isMultiline === this.lastLayoutMultiline &&
      isWheelScroll === this.lastLayoutWheelScroll
    ) {
      return;
    }
    this.lastLayoutWidth = avail;
    this.lastLayoutMultiline = isMultiline;
    this.lastLayoutWheelScroll = isWheelScroll;

    const children = this.getFlowItemChildren();
    if (children.length === 0) return;

    const gap = this.settings.itemGapPx;
    const maxSetting = this.settings.itemMaxWidthPx;
    const minAdaptive = Math.min(
      maxSetting,
      Math.max(54, this.settings.iconSizePx + this.settings.itemPaddingXPx * 2 + 16),
    );
    const perItemAvail = Math.floor(
      (avail - gap * Math.max(0, children.length - 1)) / children.length,
    );

    // 1. Update adaptive max-width on itemsEl ONLY if changed (keep natural width when multi-row wrapped)
    const nextMax =
      this.settings.density === "adaptive" && !isMultiline
        ? `${Math.max(minAdaptive, Math.min(maxSetting, perItemAvail))}px`
        : `${maxSetting}px`;
    if (nextMax !== this.lastAdaptiveMax) {
      this.itemsEl.style.setProperty("--hb-item-max-w", nextMax);
      this.lastAdaptiveMax = nextMax;
    }

    // 2. Unhide any hidden items so all widths can be measured in ONE layout pass
    for (const child of children) {
      if (child.hidden) child.hidden = false;
    }

    // Multi-row tall bar (>= 64px): let .hb-items wrap across scrollable rows instead of hiding in overflow chevron
    if (isMultiline) {
      if (this.wheelScrollActive) {
        this.wheelScrollActive = false;
        delete this.root.dataset.wheelScroll;
      }
      if (this.itemsEl.scrollLeft !== 0) {
        this.itemsEl.scrollLeft = 0;
      }
      delete this.itemsEl.dataset.scrollLeft;
      delete this.itemsEl.dataset.scrollRight;
      this.itemsEl.dataset.overflowing = "false";
      this.overflowItems = [];
      this.overflowBtn.hidden = true;
      this.syncActionsVisibility();
      this.ensureVisibleTabStop(children);
      this.resyncHoverPillAfterLayout();
      return;
    }

    if (this.settings.overflowMode === "scroll" || this.wheelScrollActive) {
      if (this.wheelScrollActive) {
        this.overflowBtn.hidden = true;
      }
      this.updateScrollOverflowState();
      this.ensureVisibleTabStop(children);
      this.resyncHoverPillAfterLayout();
      return;
    }

    // Menu overflow mode: reset horizontal scroll state
    if (this.itemsEl.scrollLeft !== 0) {
      this.itemsEl.scrollLeft = 0;
    }
    delete this.itemsEl.dataset.scrollLeft;
    delete this.itemsEl.dataset.scrollRight;

    // 3. Single READ phase (zero DOM writes inside this loop!)
    const widths = new Uint16Array(children.length);
    let totalWidth = 0;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const w = child ? child.offsetWidth : 0;
      widths[i] = w;
      totalWidth += w + (i > 0 ? gap : 0);
    }

    // Reserve exact overflowBtn (and .hb-actions if sole child) width when overflowing,
    // and reclaim it immediately when all items fit within avail + overflowFootprint.
    const overflowFootprint = this.getOverflowBtnReservePx();
    let budget: number;
    if (this.overflowBtn.hidden) {
      budget = totalWidth > avail ? Math.max(0, avail - overflowFootprint) : avail;
    } else {
      budget = totalWidth <= avail + overflowFootprint ? avail + overflowFootprint : avail;
    }

    // 4. Single WRITE phase (zero DOM reads inside this loop!)
    const overflow: BookmarkNode[] = [];
    let used = 0;
    let visibleCount = 0;
    let overflowing = false;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const w = widths[i] ?? 0;
      const itemData = this.state.items[i];
      const nextUsed = used + (visibleCount > 0 ? gap : 0) + w;
      if (!overflowing && nextUsed <= budget) {
        used = nextUsed;
        visibleCount++;
      } else {
        overflowing = true;
        if (child) child.hidden = true;
        if (itemData && itemData.type !== "separator") {
          overflow.push(itemData);
        }
      }
    }

    this.itemsEl.dataset.overflowing = String(overflowing);
    this.overflowItems = overflow;
    this.overflowBtn.hidden = overflow.length === 0;
    this.syncActionsVisibility();
    this.ensureVisibleTabStop(children);
    this.resyncHoverPillAfterLayout();
  }

  private resyncHoverPillAfterLayout(): void {
    if (!this.activePillTarget) return;
    if (!this.activePillTarget.isConnected || this.activePillTarget.hidden) {
      this.hideHoverPill(true);
    } else {
      this.moveHoverPillTo(this.activePillTarget);
    }
  }

  private scheduleScrollOverflowSync(): void {
    if (this.scrollOverflowRafId !== null) return;
    this.scrollOverflowRafId = window.requestAnimationFrame(() => {
      this.scrollOverflowRafId = null;
      this.updateScrollOverflowState();
    });
  }

  private updateScrollOverflowState(): void {
    if (!this.state) return;
    const clientW = this.itemsEl.clientWidth;
    const scrollW = this.itemsEl.scrollWidth;
    const scrollL = this.itemsEl.scrollLeft;
    const rightEdge = scrollL + clientW;
    const isOverflowing = scrollW > clientW + 2;

    const children = this.getFlowItemChildren();
    const clipped: BookmarkNode[] = [];
    if (isOverflowing) {
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const itemData = this.state.items[i];
        if (!child || !itemData || itemData.type === "separator") continue;
        if (child.offsetLeft + child.offsetWidth > rightEdge + 2) {
          clipped.push(itemData);
        }
      }
    }

    this.itemsEl.dataset.overflowing = String(isOverflowing);
    this.itemsEl.dataset.scrollLeft = String(isOverflowing && scrollL > 2);
    this.itemsEl.dataset.scrollRight = String(isOverflowing && rightEdge < scrollW - 2);
    this.overflowItems = clipped;
    this.overflowBtn.hidden = this.wheelScrollActive || clipped.length === 0;
    this.syncActionsVisibility();
  }

  private ensureVisibleTabStop(children: HTMLElement[]): void {
    let firstVisibleItem: HTMLElement | null = null;
    let hasVisibleTabStop = false;
    for (const child of children) {
      if (!child.classList.contains("hb-item")) continue;
      if (child.hidden) {
        child.tabIndex = -1;
      } else {
        if (!firstVisibleItem) firstVisibleItem = child;
        if (child.tabIndex === 0) hasVisibleTabStop = true;
      }
    }
    if (!hasVisibleTabStop && firstVisibleItem) {
      firstVisibleItem.tabIndex = 0;
    }
  }

  // =========================================================================
  // Keyboard Navigation (Bar Roving Tabindex + Full Menu Arrow Navigation)
  // =========================================================================

  private getBarFocusables(): HTMLElement[] {
    const out: HTMLElement[] = [];
    if (this.isFocusableTarget(this.workspaceBtn)) out.push(this.workspaceBtn);
    for (const child of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
      if (this.isFocusableTarget(child)) out.push(child);
    }
    const emptyCtaBtn = this.itemsEl.querySelector<HTMLElement>(".hb-empty-cta-btn");
    if (this.isFocusableTarget(emptyCtaBtn)) out.push(emptyCtaBtn);
    if (this.isFocusableTarget(this.overflowBtn)) out.push(this.overflowBtn);
    if (!this.pinnedExtStripEl.hidden) {
      for (const pill of this.pinnedExtStripEl.querySelectorAll<HTMLElement>(
        ".hb-pinned-ext-pill",
      )) {
        if (this.isFocusableTarget(pill)) out.push(pill);
      }
    }
    if (this.isFocusableTarget(this.extensionsBtn)) out.push(this.extensionsBtn);
    if (this.isFocusableTarget(this.searchBtn)) out.push(this.searchBtn);
    if (this.isFocusableTarget(this.quickBookmarkBtn)) out.push(this.quickBookmarkBtn);
    if (this.isFocusableTarget(this.pinBtn)) out.push(this.pinBtn);
    if (this.isFocusableTarget(this.settingsBtn)) out.push(this.settingsBtn);
    return out;
  }

  private async keyboardReorderNode(
    node: BookmarkNode,
    delta: -1 | 1,
    _context: "bar" | "menu",
  ): Promise<void> {
    if (this.reorderInFlight || !this.state) return;
    const rawChildren =
      node.parentId === this.activeFolderId
        ? this.state.items
        : (this.findNodeInTree(node.parentId)?.children ?? []);
    const siblings = rawChildren.filter((c) => c.type !== "separator");
    const curPos = siblings.findIndex((s) => s.id === node.id);
    if (curPos < 0) return;

    const nextPos = curPos + delta;
    const label = node.title || "Bookmark";
    if (nextPos < 0) {
      this.announceStatus(`"${label}" is already first`);
      return;
    }
    if (nextPos >= siblings.length) {
      this.announceStatus(`"${label}" is already last`);
      return;
    }
    const neighbor = siblings[nextPos];
    if (!neighbor) return;

    this.reorderInFlight = true;
    try {
      // Forward move accounts for Chromium's pre-removal index gap (neighbor.index + 1)
      const destIndex = delta === 1 ? neighbor.index + 1 : neighbor.index;
      await sendBg({
        type: "MOVE_BOOKMARK",
        id: node.id,
        parentId: node.parentId,
        index: Math.max(0, destIndex),
        relativeTo: { id: neighbor.id, position: delta === 1 ? "after" : "before" },
      });
      await this.refreshState();
      this.announceStatus(`Moved "${label}" to position ${nextPos + 1} of ${siblings.length}`);
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not reorder bookmark");
    } finally {
      this.reorderInFlight = false;
    }
  }

  private handleDirectBookmarkShortcut(e: KeyboardEvent, node: BookmarkNode): boolean {
    const isMac = detectShortcutPlatform() === "mac";
    const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (mod && !e.altKey && !e.shiftKey) {
      const k = e.key.toLowerCase();
      if (k === "x") {
        e.preventDefault();
        e.stopPropagation();
        void this.setBookmarkClipboard("cut", node);
        return true;
      }
      if (k === "c") {
        e.preventDefault();
        e.stopPropagation();
        void this.setBookmarkClipboard("copy", node);
        return true;
      }
      if (k === "v") {
        e.preventDefault();
        e.stopPropagation();
        const targetFolderId = node.type === "folder" ? node.id : node.parentId;
        if (!this.isPasteBlockedIntoFolder(targetFolderId)) {
          void this.pasteBookmarkInto(
            node.type === "folder"
              ? { parentId: node.id }
              : { parentId: node.parentId, index: node.index + 1, afterNodeId: node.id },
          );
        }
        return true;
      }
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (e.key === "F2") {
        e.preventDefault();
        e.stopPropagation();
        if (node.type === "folder") {
          this.openEditDialog({
            mode: "edit-folder",
            id: node.id,
            title: node.rawTitle ?? node.title,
          });
        } else {
          this.openEditDialog({
            mode: "edit-bookmark",
            id: node.id,
            title: node.rawTitle ?? node.title,
            url: node.url ?? "",
            parentId: node.parentId,
          });
        }
        return true;
      }
      if (e.key === "Delete" || (isMac && e.key === "Backspace")) {
        e.preventDefault();
        e.stopPropagation();
        void this.deleteWithUndo(node.id);
        return true;
      }
    }
    return false;
  }

  private handleBarKeyDown(e: KeyboardEvent): void {
    const active = this.shadow.activeElement;
    if (!(active instanceof HTMLElement)) return;
    if (active === this.searchInput) return;

    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      e.stopPropagation();
      this.hideTooltip(false);
      const rect = active.getBoundingClientRect();
      const x = rect.left;
      const y = rect.bottom + 4;
      if (active.classList.contains("hb-pinned-ext-pill")) {
        const extId = active.dataset.extId;
        const ext = extId ? this.extensionsCache?.items.find((i) => i.id === extId) : undefined;
        if (ext) {
          this.openExtensionContextMenu(ext, x, y, active);
          return;
        }
      }
      const hit = this.findItemButton(active);
      if (hit) {
        this.openItemContextMenu(hit.node, x, y, true, hit.el);
      } else {
        this.openBarBackgroundContextMenu(x, y, active);
      }
      return;
    }

    const activeHit = this.findItemButton(active);
    // Accessible Alt+ArrowLeft / Alt+ArrowRight bar reorder (MUST precede regular arrow nav!)
    if (
      activeHit &&
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight")
    ) {
      e.preventDefault();
      e.stopPropagation();
      this.hideTooltip(false);
      void this.keyboardReorderNode(activeHit.node, e.key === "ArrowLeft" ? -1 : 1, "bar");
      return;
    }

    if (activeHit && this.handleDirectBookmarkShortcut(e, activeHit.node)) {
      return;
    }

    // Paste onto empty bar / bar background with Ctrl/Cmd+V
    if (!activeHit) {
      const isMac = detectShortcutPlatform() === "mac";
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (
        mod &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "v" &&
        this.activeFolderId &&
        !this.isPasteBlockedIntoFolder(this.activeFolderId)
      ) {
        e.preventDefault();
        e.stopPropagation();
        void this.pasteBookmarkInto({ parentId: this.activeFolderId });
        return;
      }
    }

    const focusables = this.getBarFocusables();
    const idx = focusables.indexOf(active);
    if (idx < 0) return;

    if (
      !e.altKey &&
      (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End")
    ) {
      e.preventDefault();
      let nextIdx = idx;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % focusables.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + focusables.length) % focusables.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = focusables.length - 1;

      const nextEl = focusables[nextIdx];
      if (nextEl) {
        if (active.classList.contains("hb-item") && nextEl.classList.contains("hb-item")) {
          active.tabIndex = -1;
          nextEl.tabIndex = 0;
        } else if (nextEl.classList.contains("hb-item")) {
          for (const item of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
            item.tabIndex = item === nextEl ? 0 : -1;
          }
        }
        if (nextEl.classList.contains("hb-pinned-ext-pill")) {
          this.pinnedStripActiveExtId = nextEl.dataset.extId ?? null;
          for (const pill of this.pinnedExtStripEl.querySelectorAll<HTMLElement>(
            ".hb-pinned-ext-pill",
          )) {
            pill.tabIndex = pill === nextEl ? 0 : -1;
          }
        }
        nextEl.focus();
      }
      return;
    }

    if (e.key === "ArrowDown" && !e.altKey) {
      if (active === this.workspaceBtn) {
        e.preventDefault();
        this.toggleWorkspaceMenu(true);
      } else if (active === this.overflowBtn) {
        e.preventDefault();
        this.toggleOverflowMenu(true);
      } else if (active === this.extensionsBtn) {
        e.preventDefault();
        void this.openExtensionsPanel({ trigger: "click", focusFirst: true });
      } else if (active.dataset.kind === "folder" && active.dataset.id) {
        const node = this.nodeById.get(active.dataset.id);
        if (node) {
          e.preventDefault();
          this.openFolderMenu(node, active, 0, true);
        }
      }
    }
  }

  private getTopLevelMenuTriggers(): HTMLElement[] {
    const out: HTMLElement[] = [];
    if (!this.workspaceBtn.hidden) out.push(this.workspaceBtn);
    for (const item of this.itemsEl.querySelectorAll<HTMLElement>('.hb-item[data-kind="folder"]')) {
      if (!item.hidden) out.push(item);
    }
    if (!this.overflowBtn.hidden && this.overflowItems.length > 0) {
      out.push(this.overflowBtn);
    }
    return out;
  }

  private switchAdjacentTopLevelMenu(delta: -1 | 1): void {
    const currentAnchor = this.openMenus[0]?.anchorEl;
    if (!currentAnchor) return;
    const triggers = this.getTopLevelMenuTriggers();
    if (triggers.length <= 1) return;
    const idx = triggers.indexOf(currentAnchor);
    if (idx < 0) return;
    const nextEl = triggers[(idx + delta + triggers.length) % triggers.length];
    if (!nextEl) return;

    if (nextEl === this.workspaceBtn) {
      this.openWorkspaceMenu(true);
    } else if (nextEl === this.overflowBtn) {
      this.openOverflowMenu(true);
    } else if (nextEl.dataset.id) {
      const node = this.nodeById.get(nextEl.dataset.id);
      if (node) {
        this.openFolderMenu(node, nextEl, 0, true);
      }
    }
  }

  private attachMenuKeyboard(
    menu: HTMLElement,
    level: number,
    onCloseOneLevel: () => void,
    switchTopLevel = false,
  ): void {
    let typeaheadBuf = "";
    let typeaheadAt = 0;

    menu.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        if (menu === this.contextMenuEl || menu === this.contextSubMenuEl) {
          this.closeContextMenu();
          this.restoreContextFocus();
        } else {
          const rootAnchor = this.openMenus[0]?.anchorEl;
          this.closeAllMenus();
          if (rootAnchor && rootAnchor !== this.bar && this.isFocusableTarget(rootAnchor)) {
            rootAnchor.focus({ preventScroll: true });
          } else {
            this.restorePreviousFocus();
          }
        }
        return;
      }

      const items = Array.from(
        menu.querySelectorAll<HTMLButtonElement>(".hb-menu-item:not(:disabled)"),
      );
      if (items.length === 0) return;
      const active = this.shadow.activeElement as HTMLButtonElement | null;
      const idx = active ? items.indexOf(active) : -1;
      const isContextMenu = menu === this.contextMenuEl || menu === this.contextSubMenuEl;
      const activeMeta = active ? this.submenuRowMeta.get(active) : undefined;

      // Accessible Alt+ArrowUp / Alt+ArrowDown submenu & overflow reorder
      if (
        !isContextMenu &&
        activeMeta &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.key === "ArrowUp" || e.key === "ArrowDown")
      ) {
        e.preventDefault();
        e.stopPropagation();
        this.hideTooltip(false);
        void this.keyboardReorderNode(activeMeta.node, e.key === "ArrowUp" ? -1 : 1, "menu");
        return;
      }

      // ContextMenu / Shift+F10 on submenu/overflow rows
      if (
        !isContextMenu &&
        active &&
        activeMeta &&
        (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))
      ) {
        e.preventDefault();
        e.stopPropagation();
        this.hideTooltip(false);
        const rect = active.getBoundingClientRect();
        this.openItemContextMenu(activeMeta.node, rect.left, rect.bottom + 4, false, active);
        return;
      }

      // Direct clipboard/rename/delete shortcuts on submenu/overflow rows
      if (!isContextMenu && activeMeta && this.handleDirectBookmarkShortcut(e, activeMeta.node)) {
        return;
      }

      if (e.key === "ArrowDown" && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        items[(idx + 1) % items.length]?.focus();
      } else if (e.key === "ArrowUp" && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        items[(idx - 1 + items.length) % items.length]?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        items[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        items[items.length - 1]?.focus();
      } else if (e.key === "ArrowRight") {
        if (active?.dataset.contextSubTrigger === "true") {
          e.preventDefault();
          e.stopPropagation();
          active.click();
        } else if (active?.dataset.folderId) {
          e.preventDefault();
          e.stopPropagation();
          active.click();
        } else if (level === 0 && switchTopLevel) {
          e.preventDefault();
          e.stopPropagation();
          this.switchAdjacentTopLevelMenu(1);
        }
      } else if (e.key === "ArrowLeft") {
        if (level > 0) {
          e.preventDefault();
          e.stopPropagation();
          onCloseOneLevel();
        } else if (switchTopLevel) {
          e.preventDefault();
          e.stopPropagation();
          this.switchAdjacentTopLevelMenu(-1);
        }
      } else if (
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.trim().length > 0
      ) {
        // WAI-ARIA 1.2 500ms typeahead buffer
        const now = performance.now();
        if (now - typeaheadAt > 500) {
          typeaheadBuf = "";
        }
        typeaheadAt = now;
        typeaheadBuf += e.key.toLowerCase();
        const startOffset = idx >= 0 ? idx + 1 : 0;
        let match: HTMLButtonElement | null = null;
        for (let step = 0; step < items.length; step++) {
          const candidate = items[(startOffset + step) % items.length];
          const text = (
            candidate?.querySelector<HTMLElement>(".hb-menu-item-text")?.textContent ??
            candidate?.textContent ??
            ""
          )
            .trim()
            .toLowerCase();
          if (text.startsWith(typeaheadBuf)) {
            match = candidate ?? null;
            break;
          }
        }
        if (match) {
          e.preventDefault();
          e.stopPropagation();
          match.focus();
        }
      }
    });
  }

  // =========================================================================
  // Cascading Folder Menus + Safe-Triangle Submenu Tolerance + Submenu Drop
  // =========================================================================

  private clearSubmenuHoverTimer(): void {
    if (this.submenuHoverTimer !== null) {
      window.clearTimeout(this.submenuHoverTimer);
      this.submenuHoverTimer = null;
    }
  }

  private isAimingAtChildSubmenu(nextLevel: number, curX: number, curY: number): boolean {
    const childMenu = this.openMenus.find((m) => m.level === nextLevel);
    if (!childMenu) return false;
    const rect = childMenu.element.getBoundingClientRect();
    const nearX = this.lastMenuPtrX < rect.left ? rect.left : rect.right;
    return pointInTriangle(
      curX,
      curY,
      this.lastMenuPtrX,
      this.lastMenuPtrY,
      nearX,
      rect.top - 12,
      nearX,
      rect.bottom + 12,
    );
  }

  private toggleFolderMenu(
    folder: BookmarkNode,
    anchor: HTMLElement,
    level: number,
    focusFirst: boolean,
  ): void {
    const existing = this.openMenus.find((m) => m.level === level && m.folderId === folder.id);
    if (existing) {
      this.closeMenusFromLevel(level);
      return;
    }
    this.openFolderMenu(folder, anchor, level, focusFirst);
  }

  private openFolderMenu(
    folder: BookmarkNode,
    anchor: HTMLElement,
    level: number,
    focusFirst: boolean,
    animate = true,
    preserveExtensions = false,
  ): void {
    this.hideTooltip(false);
    this.closeContextMenu();
    this.closeSearchMenu();
    if (level === 0) {
      this.closeQuickSettingsMenu(false);
      if (!preserveExtensions) this.closeExtensionsPanel(false);
    }
    this.closeMenusFromLevel(level);

    const menu = el("div", {
      className: "hb-menu",
      dataset: {
        level: level === 0 ? "0" : "sub",
        ...(animate ? {} : { animate: "false" }),
      },
      attrs: { role: "menu", "aria-label": `${stripControlChars(folder.title)} folder` },
    });
    if (level > 0) {
      menu.style.setProperty("--hb-sub-level", String(level));
    }
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));
    menu.addEventListener("pointermove", (e) => {
      this.lastMenuPtrX = e.clientX;
      this.lastMenuPtrY = e.clientY;
    });
    this.attachSubmenuDelegation(menu, folder.id, folder.title);

    const children = folder.children ?? [];
    if (children.length === 0) {
      menu.appendChild(el("div", { className: "hb-menu-empty", text: "(Empty folder)" }));
    } else {
      for (const child of children) {
        menu.appendChild(this.createMenuItemEl(child, level + 1));
      }
    }

    this.attachMenuKeyboard(
      menu,
      level,
      () => {
        const parentAnchor = anchor;
        this.closeMenusFromLevel(level);
        parentAnchor.focus();
      },
      level === 0,
    );

    this.bar.dataset.hasMenu = "true";
    this.clearBarTilt();
    this.stage.appendChild(menu);
    this.positionMenu(menu, anchor, level > 0);

    anchor.dataset.menuOpen = "true";
    anchor.setAttribute("aria-expanded", "true");
    this.openMenus.push({ level, folderId: folder.id, element: menu, anchorEl: anchor });
    this.syncBarMenuState();
    this.hooks.onLockChange("menu", true);

    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>(".hb-menu-item")?.focus();
    }
  }

  private resolveSubmenuDropTarget(
    menu: HTMLElement,
    clientY: number,
    target: EventTarget | null,
    containerFolderId: string,
  ): {
    kind: "empty" | "row" | "invalid";
    row?: HTMLElement;
    meta?: { node: BookmarkNode; nextLevel: number };
    pos?: "into" | "before" | "after";
  } {
    const resolveRow = (t: EventTarget | null): HTMLElement | null =>
      t instanceof Element ? t.closest<HTMLElement>(".hb-menu-item") : null;

    const directRow = resolveRow(target);
    const directMeta = directRow ? this.submenuRowMeta.get(directRow) : undefined;
    if (directRow && directMeta) {
      const rect = directRow.getBoundingClientRect();
      const relY = (clientY - rect.top) / Math.max(rect.height, 1);
      const isFolder = directMeta.node.type === "folder";
      const pos: "into" | "before" | "after" =
        isFolder && relY > 0.25 && relY < 0.75 ? "into" : relY < 0.5 ? "before" : "after";
      if (this.activeDrag) {
        if (this.activeDrag.id === directMeta.node.id) return { kind: "invalid" };
        const destParent = pos === "into" ? directMeta.node.id : directMeta.node.parentId;
        if (
          this.isInvalidMoveTarget(
            this.activeDrag.node,
            pos === "into" ? directMeta.node : null,
            destParent,
          )
        ) {
          return { kind: "invalid" };
        }
      }
      return { kind: "row", row: directRow, meta: directMeta, pos };
    }

    const rows: Array<{ row: HTMLElement; meta: { node: BookmarkNode; nextLevel: number } }> = [];
    for (const rowEl of menu.querySelectorAll<HTMLElement>(".hb-menu-item")) {
      const meta = this.submenuRowMeta.get(rowEl);
      if (meta) rows.push({ row: rowEl, meta });
    }
    if (rows.length === 0) {
      if (
        this.activeDrag &&
        this.isInvalidMoveTarget(this.activeDrag.node, null, containerFolderId)
      ) {
        return { kind: "invalid" };
      }
      return { kind: "empty" };
    }

    // Nearest row fallback for separators / menu padding (cached briefly per scroll position)
    let chosen = rows[rows.length - 1];
    let pos: "before" | "after" = "after";
    const now = performance.now();
    let rects: DOMRect[];
    if (
      this.menuDragRectCache &&
      this.menuDragRectCache.menu === menu &&
      this.menuDragRectCache.scrollTop === menu.scrollTop &&
      this.menuDragRectCache.count === rows.length &&
      now - this.menuDragRectCache.ts < 45
    ) {
      rects = this.menuDragRectCache.rects;
    } else {
      rects = rows.map((r) => r.row.getBoundingClientRect());
      this.menuDragRectCache = {
        menu,
        scrollTop: menu.scrollTop,
        count: rows.length,
        ts: now,
        rects,
      };
    }
    const firstRect = rects[0];
    const lastRect = rects[rects.length - 1];
    if (firstRect && clientY <= firstRect.top) {
      chosen = rows[0];
      pos = "before";
    } else if (lastRect && clientY >= lastRect.bottom) {
      chosen = rows[rows.length - 1];
      pos = "after";
    } else {
      for (let i = 0; i < rects.length; i++) {
        const cur = rects[i];
        if (!cur) continue;
        if (clientY >= cur.top && clientY <= cur.bottom) {
          chosen = rows[i];
          pos = clientY < (cur.top + cur.bottom) / 2 ? "before" : "after";
          break;
        }
        const next = rects[i + 1];
        if (next && clientY > cur.bottom && clientY < next.top) {
          const mid = (cur.bottom + next.top) / 2;
          if (clientY < mid) {
            chosen = rows[i];
            pos = "after";
          } else {
            chosen = rows[i + 1];
            pos = "before";
          }
          break;
        }
      }
    }

    if (!chosen) return { kind: "empty" };
    if (this.activeDrag) {
      if (this.activeDrag.id === chosen.meta.node.id) return { kind: "invalid" };
      if (this.isInvalidMoveTarget(this.activeDrag.node, null, chosen.meta.node.parentId)) {
        return { kind: "invalid" };
      }
    }
    return { kind: "row", row: chosen.row, meta: chosen.meta, pos };
  }

  private attachSubmenuDelegation(
    menu: HTMLElement,
    containerFolderId: string,
    containerFolderTitle: string,
  ): void {
    let lastHoveredRow: HTMLElement | null = null;
    const resolveRow = (target: EventTarget | null): HTMLElement | null =>
      target instanceof Element ? target.closest<HTMLElement>(".hb-menu-item") : null;

    menu.addEventListener("pointerover", (e) => {
      if (e.pointerType === "touch") return;
      const row = resolveRow(e.target);
      if (!row) {
        lastHoveredRow = null;
        this.hideTooltip(true);
        return;
      }
      if (row === lastHoveredRow) return;
      lastHoveredRow = row;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;

      this.scheduleTooltip(row, this.buildBookmarkTooltipSpec(meta.node, true));

      const { node, nextLevel } = meta;
      const isFolder = node.type === "folder";
      this.clearSubmenuHoverTimer();
      const aimingAtChild = this.isAimingAtChildSubmenu(nextLevel, e.clientX, e.clientY);
      const delay = aimingAtChild ? 260 : isFolder ? 110 : 120;

      if (isFolder) {
        this.submenuHoverTimer = window.setTimeout(() => {
          this.submenuHoverTimer = null;
          if (!this.isOpen || !row.isConnected) return;
          this.openFolderMenu(node, row, nextLevel, false);
        }, delay);
      } else if (this.openMenus.some((m) => m.level >= nextLevel)) {
        // Close stale child submenu when hovering a sibling non-folder item
        this.submenuHoverTimer = window.setTimeout(() => {
          this.submenuHoverTimer = null;
          if (!this.isOpen || !row.isConnected) return;
          this.closeMenusFromLevel(nextLevel);
        }, delay);
      }
    });

    menu.addEventListener("pointerleave", () => {
      lastHoveredRow = null;
      this.hideTooltip(true);
    });

    menu.addEventListener("pointerdown", () => {
      this.hideTooltip(false);
    });

    menu.addEventListener("focusin", (e) => {
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (meta && row.matches(":focus-visible")) {
        this.scheduleTooltip(row, this.buildBookmarkTooltipSpec(meta.node, true), true);
      }
    });

    menu.addEventListener("focusout", () => {
      this.hideTooltip(false);
    });

    menu.addEventListener(
      "wheel",
      () => {
        this.hideTooltip(false);
      },
      { passive: true },
    );

    menu.addEventListener(
      "scroll",
      () => {
        this.hideTooltip(false);
      },
      { passive: true },
    );

    menu.addEventListener("click", (e) => {
      this.hideTooltip(false);
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;
      e.stopPropagation();
      const { node, nextLevel } = meta;
      if (node.type === "folder") {
        this.clearSubmenuHoverTimer();
        this.openFolderMenu(node, row, nextLevel, e.detail === 0);
      } else if (node.url) {
        const disp = resolveClickDisposition(e, this.settings.defaultClickAction);
        void this.openBookmarkUrl(node.url, disp, node.id);
        this.handlePostOpenHide(disp, false);
      }
    });

    menu.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      this.hideTooltip(false);
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;
      e.preventDefault();
      e.stopPropagation();
      if (meta.node.type === "folder") {
        void this.confirmAndOpenAll(meta.node, false, false);
      } else if (meta.node.url) {
        void this.openBookmarkUrl(meta.node.url, "background", meta.node.id);
        this.handlePostOpenHide("background", false);
      }
    });

    menu.addEventListener("contextmenu", (e) => {
      this.hideTooltip(false);
      e.preventDefault();
      e.stopPropagation();
      const row = resolveRow(e.target);
      const meta = row ? this.submenuRowMeta.get(row) : undefined;
      let x = e.clientX;
      let y = e.clientY;
      if (row && meta) {
        if (x === 0 && y === 0) {
          const rect = row.getBoundingClientRect();
          x = rect.left;
          y = rect.bottom + 4;
        }
        this.openItemContextMenu(meta.node, x, y, false, row);
        return;
      }
      // Empty folder submenu space or .hb-menu-empty background right-click
      if (containerFolderId) {
        if (x === 0 && y === 0) {
          const rect = menu.getBoundingClientRect();
          x = rect.left + 12;
          y = rect.top + 12;
        }
        this.openFolderBackgroundContextMenu(containerFolderId, containerFolderTitle, x, y, menu);
      }
    });

    menu.addEventListener("dragstart", (e) => {
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;
      e.stopPropagation();
      this.startInternalDrag(meta.node, row, true, e);
    });

    menu.addEventListener("dragend", (e) => {
      e.stopPropagation();
      this.endInternalDrag(this.dropOccurredInside);
    });

    menu.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.activeDrag) {
        this.touchExternalDragKeepalive();
      }
      this.updateDragEdgeScroll(menu, "y", e.clientY);

      const resolved = this.resolveSubmenuDropTarget(menu, e.clientY, e.target, containerFolderId);
      if (resolved.kind === "invalid") {
        this.clearDragHighlight();
        this.cancelDragHoverFolder();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
        return;
      }
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = this.activeDrag ? "move" : "copy";
      }
      if (resolved.kind === "empty") {
        this.cancelDragHoverFolder();
        if (this.activeDragOverEl !== menu || this.activeDragOverPos !== "empty") {
          this.clearDragHighlight();
          menu.dataset.dragOver = "empty";
          this.activeDragOverEl = menu;
          this.activeDragOverPos = "empty";
        }
        return;
      }

      const { row, meta, pos: nextPos } = resolved;
      if (!row || !meta || !nextPos) return;

      if (nextPos === "into" && meta.node.type === "folder") {
        if (
          !this.openMenus.some((m) => m.level === meta.nextLevel && m.folderId === meta.node.id)
        ) {
          this.scheduleDragSpringLoad(meta.node.id, row, 400, () => {
            this.openFolderMenu(meta.node, row, meta.nextLevel, false);
          });
        }
      } else {
        this.cancelDragHoverFolder();
      }

      if (this.activeDragOverEl !== row || this.activeDragOverPos !== nextPos) {
        this.clearDragHighlight();
        row.dataset.dragOver = nextPos;
        this.activeDragOverEl = row;
        this.activeDragOverPos = nextPos;
      }
    });

    menu.addEventListener("dragleave", (e) => {
      const related = e.relatedTarget as Node | null;
      if (related && menu.contains(related)) return;
      if (
        this.activeDragOverEl === menu ||
        (this.activeDragOverEl && menu.contains(this.activeDragOverEl))
      ) {
        this.clearDragHighlight();
      }
      if (this.dragSpringTargetEl && menu.contains(this.dragSpringTargetEl)) {
        this.cancelDragHoverFolder();
      }
      if (this.dragEdgeScrollTarget === menu) {
        this.stopDragEdgeScroll();
      }
    });

    menu.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cancelDragHoverFolder();
      this.stopDragEdgeScroll();
      const resolved = this.resolveSubmenuDropTarget(menu, e.clientY, e.target, containerFolderId);
      this.clearDragHighlight();
      this.dropOccurredInside = true;
      if (resolved.kind === "invalid") {
        this.endInternalDrag(true);
        return;
      }
      if (resolved.kind === "empty") {
        void this.handleDropTarget(e.dataTransfer, null, null, containerFolderId);
        return;
      }
      void this.handleDropTarget(
        e.dataTransfer,
        resolved.meta?.node ?? null,
        resolved.pos ?? null,
        containerFolderId,
      );
    });
  }

  private createMenuItemEl(node: BookmarkNode, nextLevel: number): HTMLElement {
    if (node.type === "separator") {
      return el("div", { className: "hb-menu-sep", attrs: { role: "separator" } });
    }
    const isFolder = node.type === "folder";
    const directCount = isFolder ? countDirectChildren(node) : 0;
    const showBadge = isFolder && this.settings.showFolderBadges && directCount > 0;
    const icon = isFolder
      ? el(
          "span",
          { className: "hb-item-icon", dataset: { folder: "true" } },
          cloneFolderIcon(this.settings.folderIconStyle),
        )
      : this.settings.showFavicons
        ? renderFaviconEl(node.faviconData, node.monogram, node.hue)
        : null;

    const attrs: Record<string, string> = { role: "menuitem", draggable: "true" };
    if (isFolder) {
      attrs["aria-haspopup"] = "menu";
      attrs["aria-expanded"] = "false";
    }
    const safeTitle = stripControlChars(node.title);
    const accessibleTitle = safeTitle || (node.url ? formatTooltipUrl(node.url, 64) : "Untitled");
    if (showBadge) {
      attrs["aria-label"] =
        `${accessibleTitle} (${directCount} ${directCount === 1 ? "item" : "items"})`;
    } else if (!safeTitle) {
      attrs["aria-label"] = accessibleTitle;
    }

    const dataset: Record<string, string> = { nodeId: node.id };
    if (isFolder) {
      dataset.folderId = node.id;
    }
    if (this.isNodeCut(node.id)) {
      dataset.cut = "true";
    }

    const labelText =
      safeTitle || (!this.settings.showFavicons && !isFolder ? accessibleTitle : "");

    const row = el(
      "button",
      {
        className: "hb-menu-item",
        type: "button",
        dataset,
        attrs,
      },
      icon,
      el("span", { className: "hb-menu-item-text", text: labelText }),
      showBadge
        ? el(
            "span",
            {
              className: "hb-folder-badge",
              attrs: { "aria-hidden": "true" },
            },
            el("span", {
              className: "hb-badge-label",
              text: directCount > 99 ? "99+" : String(directCount),
            }),
          )
        : null,
      isFolder ? el("span", { className: "hb-menu-chevron" }, cloneIcon("chevronRight")) : null,
    );

    this.submenuRowMeta.set(row, { node, nextLevel });
    return row;
  }

  private toggleOverflowMenu(focusFirst: boolean): void {
    const existing = this.openMenus.find((m) => m.folderId === "__overflow__");
    if (existing) {
      this.closeAllMenus();
      return;
    }
    this.openOverflowMenu(focusFirst);
  }

  private openOverflowMenu(focusFirst: boolean, animate = true, preserveExtensions = false): void {
    this.hideTooltip(false);
    if (preserveExtensions) {
      this.closeMenusFromLevel(0);
      this.closeContextMenu();
    } else {
      this.closeAllMenus();
    }
    this.closeSearchMenu();
    const menu = el("div", {
      className: "hb-menu",
      dataset: { level: "0", ...(animate ? {} : { animate: "false" }) },
      attrs: { role: "menu", "aria-label": "Overflow bookmarks" },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));
    menu.addEventListener("pointermove", (e) => {
      this.lastMenuPtrX = e.clientX;
      this.lastMenuPtrY = e.clientY;
    });
    this.attachSubmenuDelegation(
      menu,
      this.activeFolderId,
      this.state?.activeFolderTitle ?? "Bookmarks Bar",
    );

    for (const item of this.overflowItems) {
      menu.appendChild(this.createMenuItemEl(item, 1));
    }

    this.attachMenuKeyboard(
      menu,
      0,
      () => {
        this.closeAllMenus();
        this.overflowBtn.focus();
      },
      true,
    );

    this.bar.dataset.hasMenu = "true";
    this.clearBarTilt();
    this.stage.appendChild(menu);
    this.positionMenu(menu, this.overflowBtn, false);
    this.overflowBtn.setAttribute("aria-expanded", "true");
    this.openMenus.push({
      level: 0,
      folderId: "__overflow__",
      element: menu,
      anchorEl: this.overflowBtn,
    });
    this.syncBarMenuState();
    this.hooks.onLockChange("menu", true);
    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>(".hb-menu-item")?.focus();
    }
  }

  private toggleWorkspaceMenu(focusFirst: boolean): void {
    const existing = this.openMenus.find((m) => m.folderId === "__workspace__");
    if (existing) {
      this.closeAllMenus();
      return;
    }
    this.openWorkspaceMenu(focusFirst);
  }

  private openWorkspaceMenu(focusFirst: boolean, animate = true, preserveExtensions = false): void {
    if (!this.state) return;
    this.hideTooltip(false);
    if (preserveExtensions) {
      this.closeMenusFromLevel(0);
      this.closeContextMenu();
    } else {
      this.closeAllMenus();
    }
    this.closeSearchMenu();

    const menu = el("div", {
      className: "hb-menu",
      dataset: { level: "0", ...(animate ? {} : { animate: "false" }) },
      attrs: { role: "menu", "aria-label": "Switch bookmark bar folder" },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));

    for (const ws of this.state.workspaces) {
      const active = ws.id === this.activeFolderId;
      const row = el(
        "button",
        {
          className: "hb-menu-item",
          type: "button",
          dataset: { selected: String(active) },
          attrs: { role: "menuitemradio", "aria-checked": String(active) },
        },
        el(
          "span",
          { className: "hb-item-icon", dataset: { folder: "true" } },
          cloneFolderIcon(this.settings.folderIconStyle),
        ),
        el(
          "span",
          { className: "hb-menu-item-text" },
          el("span", { text: stripControlChars(ws.title) }),
          el("span", { className: "hb-menu-item-sub", text: `${ws.childCount} items` }),
        ),
      );
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        this.activeFolderId = ws.id;
        this.closeAllMenus();
        void this.refreshState(ws.id);
      });
      menu.appendChild(row);
    }

    this.attachMenuKeyboard(
      menu,
      0,
      () => {
        this.closeAllMenus();
        this.workspaceBtn.focus();
      },
      true,
    );

    this.bar.dataset.hasMenu = "true";
    this.clearBarTilt();
    this.stage.appendChild(menu);
    this.positionMenu(menu, this.workspaceBtn, false);
    this.workspaceBtn.setAttribute("aria-expanded", "true");
    this.openMenus.push({
      level: 0,
      folderId: "__workspace__",
      element: menu,
      anchorEl: this.workspaceBtn,
    });
    this.syncBarMenuState();
    this.hooks.onLockChange("menu", true);
    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>(".hb-menu-item")?.focus();
    }
  }

  private async openQuickBookmarkFolderPicker(
    preservePrevFocus = false,
    anchorPoint?: { x: number; y: number },
    focusFirst = true,
  ): Promise<void> {
    const existing = this.openMenus.find((m) => m.folderId === "__quick_folder_picker__");
    if (existing) {
      this.closeAllMenus();
      return;
    }
    const existingPrev = this.contextPrevFocusEl ?? this.prevFocusEl;
    if (!this.state) await this.refreshState();
    if (!this.state) return;
    if (!isSafeHttpUrl(window.location.href)) {
      this.showToast("Only http:// and https:// web pages can be bookmarked");
      return;
    }

    this.hideTooltip(false);
    this.closeAllMenus();
    this.closeSearchMenu();
    const activeInShadow = this.shadow.activeElement;
    if (
      (preservePrevFocus || this.quickBookmarkBtn.hidden) &&
      !this.isFocusableTarget(activeInShadow) &&
      this.isFocusableTarget(existingPrev)
    ) {
      this.prevFocusEl = existingPrev;
    } else {
      this.captureCurrentFocus();
    }

    const menu = el("div", {
      className: "hb-menu",
      dataset: { level: "0" },
      attrs: { role: "menu", "aria-label": "Save bookmark to folder" },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));

    const seen = new Set<string>();
    const addFolderChoice = (id: string, title: string, subtitle?: string) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      const row = el(
        "button",
        {
          className: "hb-menu-item",
          type: "button",
          attrs: { role: "menuitem" },
        },
        el(
          "span",
          { className: "hb-item-icon", dataset: { folder: "true" } },
          cloneFolderIcon(this.settings.folderIconStyle),
        ),
        el(
          "span",
          { className: "hb-menu-item-text" },
          el("span", { text: stripControlChars(title) }),
          subtitle
            ? el("span", { className: "hb-menu-item-sub", text: stripControlChars(subtitle) })
            : null,
        ),
      );
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closeAllMenus();
        void this.bookmarkCurrentPageInto(id, title);
      });
      menu.appendChild(row);
    };

    // 1. Active folder
    addFolderChoice(this.activeFolderId, this.state.activeFolderTitle, "Current bar folder");

    // 2. Direct subfolders inside active folder
    let subCount = 0;
    for (const item of this.state.items) {
      if (item.type === "folder" && subCount < 12) {
        addFolderChoice(item.id, item.title);
        subCount++;
      }
    }

    // 3. Workspaces
    for (const ws of this.state.workspaces) {
      addFolderChoice(ws.id, ws.title, ws.path !== ws.title ? ws.path : undefined);
    }

    menu.appendChild(el("div", { className: "hb-menu-sep", attrs: { role: "separator" } }));
    const chooseAnyBtn = el(
      "button",
      {
        className: "hb-menu-item",
        type: "button",
        attrs: { role: "menuitem" },
      },
      el("span", { className: "hb-menu-item-text", text: "Choose any folder…" }),
    );
    chooseAnyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.closeAllMenus();
      this.openEditDialog({
        mode: "create-bookmark",
        parentId: this.activeFolderId,
        title: stripControlChars(document.title).trim() || window.location.hostname || "",
        url: window.location.href,
      });
    });
    menu.appendChild(chooseAnyBtn);

    const useVisibleAnchor = !this.quickBookmarkBtn.hidden;
    const menuAnchorEl = useVisibleAnchor ? this.quickBookmarkBtn : this.bar;

    this.attachMenuKeyboard(menu, 0, () => {
      this.closeAllMenus();
      if (useVisibleAnchor && this.isFocusableTarget(this.quickBookmarkBtn)) {
        this.quickBookmarkBtn.focus();
      } else {
        this.restorePreviousFocus();
      }
    });

    this.bar.dataset.hasMenu = "true";
    this.clearBarTilt();
    this.stage.appendChild(menu);
    if (useVisibleAnchor) {
      this.positionMenu(menu, this.quickBookmarkBtn, false);
      this.quickBookmarkBtn.dataset.menuOpen = "true";
      this.quickBookmarkBtn.setAttribute("aria-expanded", "true");
    } else {
      this.positionMenuFromPoint(menu, anchorPoint);
    }
    this.openMenus.push({
      level: 0,
      folderId: "__quick_folder_picker__",
      element: menu,
      anchorEl: menuAnchorEl,
    });
    this.syncBarMenuState();
    this.hooks.onLockChange("menu", true);
    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>(".hb-menu-item:not(:disabled)")?.focus();
    }
  }

  private getFloatingTopOffsetPx(): number {
    return this.settings.barLayout === "floating" ? this.settings.floatingOffsetYPx : 0;
  }

  private getBarBottomStagePx(): number {
    const barRect = this.bar.getBoundingClientRect();
    const restingBottom = this.getFloatingTopOffsetPx() + this.bar.offsetHeight;
    return Math.max(barRect.bottom * this.zoom, restingBottom);
  }

  private positionMenuFromPoint(menu: HTMLElement, anchorPoint?: { x: number; y: number }): void {
    const zoom = this.zoom;
    const stageW = this.stage.clientWidth || window.innerWidth * zoom;
    const stageH = this.stage.clientHeight || window.innerHeight * zoom;
    const barRect = this.bar.getBoundingClientRect();
    const barBottom = this.getBarBottomStagePx();
    const mW = menu.offsetWidth;
    const mH = menu.offsetHeight;

    const rawLeft = anchorPoint ? anchorPoint.x * zoom : barRect.right * zoom - mW - 8;
    const left = Math.max(8, Math.min(rawLeft, Math.max(8, stageW - mW - 8)));
    const rawTop = this.settings.barLayout === "floating" ? barBottom + 4 : barBottom - 1;
    const top = Math.max(8, Math.min(rawTop, Math.max(8, stageH - mH - 8)));

    menu.style.setProperty("left", `${Math.round(left)}px`);
    menu.style.setProperty("top", `${Math.round(top)}px`);
    menu.dataset.unfold = "down";
    const anchorCenterX = anchorPoint ? anchorPoint.x * zoom : barRect.right * zoom - 16;
    const relX = Math.max(12, Math.min(Math.max(12, mW - 12), anchorCenterX - left));
    menu.style.setProperty("--hb-origin-x", `${Math.round(relX)}px`);
    menu.style.setProperty("--hb-origin-y", "0px");
  }

  private positionMenu(menu: HTMLElement, anchor: HTMLElement, side: boolean): void {
    const aRect = anchor.getBoundingClientRect();
    const zoom = this.zoom;
    const stageW = this.stage.clientWidth || window.innerWidth * zoom;
    const stageH = this.stage.clientHeight || window.innerHeight * zoom;

    const aLeft = aRect.left * zoom;
    const aRight = aRect.right * zoom;
    const aTop = aRect.top * zoom;
    const aBottom = aRect.bottom * zoom;
    const barBottom = !side ? this.getBarBottomStagePx() : aBottom;

    const mW = menu.offsetWidth;
    const mH = menu.offsetHeight;

    // Overlap by -2px horizontally; level-0 anchors to bar bottom so tall bars never overlap menus
    let unfold: "down" | "right" | "left" = side ? "right" : "down";
    let left = side ? aRight - 2 : aLeft;
    let top = side
      ? aTop - 4
      : this.settings.barLayout === "floating"
        ? barBottom + 4
        : barBottom - 1;

    if (left + mW > stageW - 8) {
      if (side) {
        left = Math.max(8, aLeft - mW + 2);
        unfold = "left";
      } else {
        left = Math.max(8, stageW - mW - 8);
      }
    }
    left = Math.max(8, left);
    if (top + mH > stageH - 8) {
      top = Math.max(8, stageH - mH - 8);
    }
    top = Math.max(8, top);

    menu.style.setProperty("left", `${Math.round(left)}px`);
    menu.style.setProperty("top", `${Math.round(top)}px`);
    menu.dataset.unfold = unfold;
    if (menu.dataset.panel !== "quick-settings" && menu.dataset.panel !== "extensions") {
      const barRect = this.bar.getBoundingClientRect();
      const barMidStageX = (barRect.left + barRect.width / 2) * zoom;
      const refX = side ? left + mW / 2 : (aLeft + aRight) / 2;
      menu.dataset.scrollbarSide = refX < barMidStageX ? "left" : "right";
    }

    let originX: string;
    let originY: string;
    if (unfold === "right") {
      originX = "0px";
      const relY = Math.max(0, Math.min(mH, (aTop + aBottom) / 2 - top));
      originY = `${Math.round(relY)}px`;
    } else if (unfold === "left") {
      originX = "100%";
      const relY = Math.max(0, Math.min(mH, (aTop + aBottom) / 2 - top));
      originY = `${Math.round(relY)}px`;
    } else {
      const relX = Math.max(12, Math.min(Math.max(12, mW - 12), (aLeft + aRight) / 2 - left));
      originX = `${Math.round(relX)}px`;
      originY = "0px";
    }
    menu.style.setProperty("--hb-origin-x", originX);
    menu.style.setProperty("--hb-origin-y", originY);
  }

  private syncBarMenuState(): void {
    const hasMenu =
      this.openMenus.length > 0 ||
      this.extensionsPanelEl !== null ||
      this.quickSettingsMenuEl !== null ||
      this.searchMenuEl !== null ||
      this.contextMenuEl !== null ||
      !this.searchWrap.hidden;
    if (hasMenu) {
      this.bar.dataset.hasMenu = "true";
      this.clearBarTilt();
    } else {
      delete this.bar.dataset.hasMenu;
    }
  }

  private closeMenusFromLevel(level: number): void {
    this.clearSubmenuHoverTimer();
    if (level === 0) this.clearBarHoverSwitchTimer();
    const remaining: OpenMenuEntry[] = [];
    for (const entry of this.openMenus) {
      if (entry.level >= level) {
        entry.element.remove();
        delete entry.anchorEl.dataset.menuOpen;
        if (entry.anchorEl.hasAttribute("aria-expanded")) {
          entry.anchorEl.setAttribute("aria-expanded", "false");
        }
      } else {
        remaining.push(entry);
      }
    }
    this.openMenus = remaining;
    this.syncBarMenuState();
    if (this.openMenus.length === 0) {
      this.hooks.onLockChange("menu", false);
    }
  }

  private closeAllMenus(): void {
    this.closeMenusFromLevel(0);
    this.closeContextMenu();
    this.closeExtensionsPanel(false);
    this.closeQuickSettingsMenu(false);
  }

  // =========================================================================
  // Quick Settings Dropdown Menu (.hb-settings-btn)
  // =========================================================================

  private toggleQuickSettingsMenu(focusFirst = false): void {
    if (this.quickSettingsMenuEl !== null) {
      this.closeQuickSettingsMenu(focusFirst);
      return;
    }
    this.openQuickSettingsMenu(focusFirst);
  }

  private openQuickSettingsMenu(focusFirst = false): void {
    if (!this.isOpen) return;
    this.hooks.onLockChange("quickSettings", true);
    this.hideTooltip(false);
    this.closeMenusFromLevel(0);
    this.closeContextMenu();
    this.closeExtensionsPanel(false);
    if (!this.searchWrap.hidden) {
      this.closeSearch(false);
    }

    const menu = el("div", {
      className: "hb-menu hb-qs-menu",
      dataset: { level: "0", panel: "quick-settings" },
      attrs: { role: "menu", "aria-label": "Quick settings" },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));
    menu.addEventListener("click", (e) => e.stopPropagation());

    const makeRow = (
      action: string,
      label: string,
      opts: { icon?: keyof typeof ICON_TEMPLATES; subtleValue?: boolean; onRun: () => void },
    ): HTMLButtonElement => {
      const valueEl = el("span", {
        className: "hb-qs-value",
        dataset: opts.subtleValue ? { variant: "subtle" } : undefined,
      });
      const textEl = el("span", { className: "hb-menu-item-text" }, label);
      const children: HTMLElement[] = [];
      if (opts.icon) {
        children.push(el("span", { className: "hb-menu-action-icon" }, cloneIcon(opts.icon)));
      }
      children.push(textEl, valueEl);
      const btn = el(
        "button",
        {
          className: "hb-menu-item",
          type: "button",
          dataset: { quickAction: action },
          attrs: { role: "menuitem" },
        },
        ...children,
      );
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        opts.onRun();
      });
      return btn;
    };

    menu.appendChild(
      makeRow("reset-scroll", "Reset Bar Scroll", {
        onRun: () => {
          this.resetBarScroll(true);
          this.closeQuickSettingsMenu(false);
        },
      }),
    );

    menu.appendChild(
      makeRow("reset-size", "Reset Bar Size", {
        onRun: () => {
          const nextHeightPx = 34;
          const nextWidthPct = 100;
          this.settings = {
            ...this.settings,
            barHeightPx: nextHeightPx,
            barMaxWidthPct: nextWidthPct,
          };
          this.root.style.setProperty("--hb-height", `${nextHeightPx}px`);
          this.root.style.setProperty("--hb-bar-max-w-pct", `${nextWidthPct}%`);
          this.root.dataset.barInset = "false";
          this.root.dataset.multiline = "false";
          this.hooks.onGeometryChange?.({
            barHeightPx: nextHeightPx,
            barMaxWidthPct: nextWidthPct,
          });
          this.layoutItemsAndOverflow(true);
          this.syncMetalCanvas();
          this.showToast("Bar size reset to default", undefined, 1800);
          this.closeQuickSettingsMenu(false);
          void sendBg<Settings>({
            type: "SET_BAR_GEOMETRY",
            barHeightPx: nextHeightPx,
            barMaxWidthPct: nextWidthPct,
          }).catch(() => {});
        },
      }),
    );

    menu.appendChild(el("div", { className: "hb-menu-sep", attrs: { role: "separator" } }));

    menu.appendChild(
      makeRow("toggle-pin", "Pin Bar Open", {
        onRun: () => {
          this.hooks.onTogglePin();
          this.syncQuickSettingsValues();
        },
      }),
    );

    menu.appendChild(
      makeRow("cycle-layout", "Bar Layout", {
        onRun: () => {
          const nextLayout: BarLayout =
            this.settings.barLayout === "floating" ? "edge" : "floating";
          this.applyQuickBarPref({ barLayout: nextLayout });
        },
      }),
    );

    menu.appendChild(
      makeRow("cycle-depth", "3D Depth", {
        onRun: () => {
          const nextDepth: Depth3DMode =
            this.settings.depth3d === "flat"
              ? "subtle"
              : this.settings.depth3d === "subtle"
                ? "sculpted"
                : "flat";
          this.applyQuickBarPref({ depth3d: nextDepth });
        },
      }),
    );

    menu.appendChild(
      makeRow("toggle-corner-resize", "Corner Resize", {
        onRun: () => {
          this.applyQuickBarPref({ allowCornerResize: !this.settings.allowCornerResize });
        },
      }),
    );

    menu.appendChild(
      makeRow("cycle-folder-style", "Folder Icons", {
        onRun: () => {
          const nextStyle: FolderIconStyle =
            this.settings.folderIconStyle === "chrome"
              ? "filled"
              : this.settings.folderIconStyle === "filled"
                ? "minimal"
                : "chrome";
          this.applyQuickBarPref({ folderIconStyle: nextStyle });
        },
      }),
    );

    menu.appendChild(
      makeRow("cycle-theme-mode", "Theme Mode", {
        onRun: () => {
          const nextTheme: ThemeMode =
            this.settings.themeMode === "auto"
              ? "light"
              : this.settings.themeMode === "light"
                ? "dark"
                : "auto";
          this.applyQuickBarPref({ themeMode: nextTheme });
        },
      }),
    );

    menu.appendChild(el("div", { className: "hb-menu-sep", attrs: { role: "separator" } }));

    menu.appendChild(
      makeRow("open-settings", "Settings", {
        icon: "settings",
        subtleValue: true,
        onRun: () => {
          this.closeQuickSettingsMenu(false);
          void sendBg({ type: "OPEN_OPTIONS" }).catch(() => {});
        },
      }),
    );

    menu.addEventListener("keydown", (e) => {
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>(".hb-menu-item"));
      if (items.length === 0) return;
      const curIdx = items.indexOf(this.shadow.activeElement as HTMLButtonElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        items[(curIdx + 1) % items.length]?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        items[(curIdx - 1 + items.length) % items.length]?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        items[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        items[items.length - 1]?.focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.closeQuickSettingsMenu(true);
      }
    });

    this.quickSettingsMenuEl = menu;
    this.syncQuickSettingsValues();
    this.stage.appendChild(menu);
    this.positionQuickSettingsMenu(menu);
    this.settingsBtn.setAttribute("aria-expanded", "true");
    this.settingsBtn.dataset.menuOpen = "true";
    this.syncBarMenuState();

    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>(".hb-menu-item")?.focus();
    }
  }

  private positionQuickSettingsMenu(menu: HTMLElement): void {
    const aRect = this.settingsBtn.getBoundingClientRect();
    const zoom = this.zoom;
    const stageW = this.stage.clientWidth || window.innerWidth * zoom;
    const stageH = this.stage.clientHeight || window.innerHeight * zoom;
    const aLeft = aRect.left * zoom;
    const aRight = aRect.right * zoom;
    const barBottom = this.getBarBottomStagePx();
    const mW = menu.offsetWidth;
    const mH = menu.offsetHeight;

    let left = aRight - mW;
    if (left < 8) left = 8;
    if (left + mW > stageW - 8) left = Math.max(8, stageW - mW - 8);
    let top = this.settings.barLayout === "floating" ? barBottom + 4 : barBottom - 1;
    if (top + mH > stageH - 8) {
      top = Math.max(8, stageH - mH - 8);
    }
    top = Math.max(8, top);

    menu.style.setProperty("left", `${Math.round(left)}px`);
    menu.style.setProperty("top", `${Math.round(top)}px`);
    menu.dataset.unfold = "down";
    const relX = Math.max(12, Math.min(Math.max(12, mW - 12), (aLeft + aRight) / 2 - left));
    menu.style.setProperty("--hb-origin-x", `${Math.round(relX)}px`);
    menu.style.setProperty("--hb-origin-y", "0px");
  }

  private syncQuickSettingsValues(): void {
    const menu = this.quickSettingsMenuEl;
    if (!menu) return;
    const setPill = (action: string, text: string, active?: boolean) => {
      const valueEl = menu.querySelector<HTMLElement>(
        `[data-quick-action="${action}"] .hb-qs-value`,
      );
      if (!valueEl) return;
      valueEl.textContent = text;
      if (active === undefined) {
        delete valueEl.dataset.active;
      } else {
        valueEl.dataset.active = String(active);
      }
    };

    const isScrolled =
      this.wheelScrollActive || this.itemsEl.scrollLeft > 0 || this.itemsEl.scrollTop > 0;
    setPill("reset-scroll", isScrolled ? "Reset" : "Normal", isScrolled ? true : undefined);
    setPill("reset-size", `${this.settings.barMaxWidthPct}% × ${this.settings.barHeightPx}px`);
    setPill("toggle-pin", this.isPinned ? "On" : "Off", this.isPinned);
    setPill(
      "cycle-layout",
      this.settings.barLayout === "floating" ? "Floating" : "Edge",
      this.settings.barLayout === "floating",
    );
    setPill(
      "cycle-depth",
      this.settings.depth3d === "sculpted"
        ? "Sculpted"
        : this.settings.depth3d === "subtle"
          ? "Subtle"
          : "Flat",
      this.settings.depth3d !== "flat",
    );
    setPill(
      "toggle-corner-resize",
      this.settings.allowCornerResize ? "On" : "Off",
      this.settings.allowCornerResize,
    );
    setPill(
      "cycle-folder-style",
      this.settings.folderIconStyle === "filled"
        ? "Filled"
        : this.settings.folderIconStyle === "minimal"
          ? "Minimal"
          : "Chrome",
    );
    setPill(
      "cycle-theme-mode",
      this.settings.themeMode === "light"
        ? "Light"
        : this.settings.themeMode === "dark"
          ? "Dark"
          : "Auto",
    );
    setPill("open-settings", "Full page");
  }

  private applyQuickBarPref(patch: {
    barLayout?: BarLayout;
    depth3d?: Depth3DMode;
    allowCornerResize?: boolean;
    folderIconStyle?: FolderIconStyle;
    themeMode?: ThemeMode;
  }): void {
    const nextSettings: Settings = { ...this.settings, ...patch };
    this.applySettings(nextSettings);
    this.syncQuickSettingsValues();
    if (this.quickSettingsMenuEl) {
      this.positionQuickSettingsMenu(this.quickSettingsMenuEl);
    }
    void sendBg<Settings>({ type: "SET_QUICK_BAR_PREF", ...patch })
      .then((confirmed) => {
        if (confirmed) {
          this.applySettings(confirmed);
        }
      })
      .catch(() => {});
  }

  private closeQuickSettingsMenu(restoreFocus = false): void {
    if (!this.quickSettingsMenuEl) return;
    this.quickSettingsMenuEl.remove();
    this.quickSettingsMenuEl = null;
    this.settingsBtn.setAttribute("aria-expanded", "false");
    delete this.settingsBtn.dataset.menuOpen;
    this.syncBarMenuState();
    this.hooks.onLockChange("quickSettings", false);
    if (restoreFocus && this.isFocusableTarget(this.settingsBtn)) {
      this.settingsBtn.focus({ preventScroll: true });
    }
  }

  // =========================================================================
  // Right-Click Context Menus, Post-Open Hide & Bulk Open Confirmation
  // =========================================================================

  private handlePostOpenHide(disposition: OpenDisposition, closeSearchToo = false): void {
    const shouldHide =
      disposition === "current" ||
      disposition === "foreground" ||
      disposition === "window" ||
      disposition === "incognito" ||
      (disposition === "background" && this.settings.autoHideOnBackgroundOpen);
    if (shouldHide) {
      this.closeAllMenus();
      if (closeSearchToo) this.closeSearch(false);
      if (!this.isPinned) {
        this.hooks.onRequestHide();
      }
    }
  }

  private showIncognitoOrErrorToast(err: unknown, fallbackMessage: string): void {
    const message = err instanceof Error ? err.message : fallbackMessage;
    if (message.includes("INCOGNITO_NOT_ALLOWED") || message.includes("Allow in Incognito")) {
      this.showToast("Enable 'Allow in Incognito' in Chrome extension settings", {
        label: "Open Settings",
        onClick: () => {
          void sendBg({ type: "OPEN_SELF_EXTENSION_DETAILS" }).catch(() => {});
        },
      });
      return;
    }
    this.showToast(message);
  }

  private async openBookmarkUrl(
    url: string,
    disposition: OpenDisposition,
    bookmarkId?: string,
  ): Promise<boolean> {
    try {
      await sendBg({
        type: "OPEN_URL",
        url,
        disposition,
        ...(bookmarkId ? { bookmarkId } : {}),
      });
      return true;
    } catch (err) {
      this.showIncognitoOrErrorToast(err, "Could not open bookmark");
      return false;
    }
  }

  private async confirmAndOpenAll(
    folder: BookmarkNode,
    inNewWindow: boolean,
    incognito = false,
  ): Promise<void> {
    const count = countFolderUrls(folder);
    if (count === 0) {
      this.showToast(`"${folder.title}" has no bookmarks to open`);
      return;
    }
    const runOpen = async () => {
      try {
        const res = await sendBg<{ ok: boolean; count: number; truncated?: boolean }>({
          type: "OPEN_ALL",
          folderId: folder.id,
          inNewWindow: inNewWindow || incognito,
          ...(incognito ? { incognito: true } : {}),
        });
        if (res.truncated) {
          this.showToast(`Opened first ${res.count} bookmarks (safety cap)`);
        }
        if (incognito) {
          this.handlePostOpenHide("incognito", false);
        } else if (inNewWindow) {
          this.handlePostOpenHide("window", false);
        }
      } catch (err) {
        this.showIncognitoOrErrorToast(err, "Could not open bookmarks");
      }
    };

    const threshold = this.settings.bulkOpenWarnThreshold;
    if (threshold === 0 || count <= threshold) {
      await runOpen();
      return;
    }

    const capped = Math.min(count, MAX_OPEN_ALL_TABS);
    const targetDesc = incognito
      ? "an Incognito window"
      : inNewWindow
        ? "a new window"
        : "background tabs";
    const safeFolderTitle = stripControlChars(folder.title);
    this.openConfirmDialog(
      `Open ${capped} tabs?`,
      count > MAX_OPEN_ALL_TABS
        ? `"${safeFolderTitle}" contains ${count} bookmarks. Open the first ${capped} in ${targetDesc}?`
        : `Are you sure you want to open all ${count} bookmarks from "${safeFolderTitle}" in ${targetDesc}?`,
      `Open ${capped} tabs`,
      () => void runOpen(),
    );
  }

  private async sortFolderWithUndo(folderId: string): Promise<void> {
    if (!folderId) return;
    this.closeContextMenu();
    try {
      const res = await sendBg<{
        ok: boolean;
        moved: number;
        alreadySorted?: boolean;
        undoToken?: string;
        label?: string;
      }>({
        type: "SORT_FOLDER",
        folderId,
        mode: "folders-first-az",
      });
      if (res.alreadySorted) {
        this.showToast(`"${res.label ?? "Folder"}" is already sorted`);
        return;
      }
      const token = res.undoToken;
      if (res.ok && token) {
        this.showToast(`Sorted "${res.label ?? "Folder"}" A–Z`, {
          label: "Undo",
          onClick: async () => {
            try {
              const undoRes = await sendBg<{ ok: boolean }>({ type: "UNDO_DELETE", token });
              if (!undoRes.ok) {
                this.showToast("Undo expired");
              } else {
                await this.refreshState();
              }
            } catch {
              this.showToast("Could not undo sort");
            }
          },
        });
        await this.refreshState();
      }
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not sort folder");
    }
  }

  private openBookmarkAllTabsDialog(parentId: string, parentTitle: string): void {
    this.prepareDialogFocus();
    clearNode(this.dialogEl);

    const headingId = "hb-bookmark-tabs-heading";
    const folderInputId = "hb-bookmark-tabs-folder";
    this.dialogEl.setAttribute("aria-labelledby", headingId);

    const today = new Date().toISOString().slice(0, 10);
    const titleInput = el("input", {
      id: folderInputId,
      type: "text",
      attrs: { placeholder: `Saved Tabs (${today})`, required: "" },
    });
    titleInput.value = `Saved Tabs (${today})`;

    const errorEl = el("div", {
      className: "hb-dialog-error",
      attrs: { role: "alert", hidden: "" },
    });

    const form = el(
      "form",
      {},
      el("h2", { className: "hb-dialog-title", id: headingId, text: "Bookmark All Open Tabs" }),
      el("p", {
        className: "hb-dialog-body",
        text: `Save all open http:// and https:// tabs in this window into a new subfolder inside "${stripControlChars(parentTitle)}".`,
      }),
      el(
        "div",
        { className: "hb-field" },
        el("label", { text: "New folder name", attrs: { for: folderInputId } }),
        titleInput,
      ),
      errorEl,
      el(
        "div",
        { className: "hb-dialog-actions" },
        el(
          "button",
          {
            className: "hb-btn",
            type: "button",
            on: { click: () => this.dialogEl.close() },
          },
          el("span", { className: "hb-btn-label", text: "Cancel" }),
        ),
        el(
          "button",
          {
            className: "hb-btn hb-btn-primary",
            type: "submit",
          },
          el("span", { className: "hb-btn-label", text: "Save Tabs" }),
        ),
      ),
    );

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      errorEl.textContent = "";
      const folderTitle = titleInput.value.trim();
      if (!folderTitle) return;

      try {
        const res = await sendBg<{
          ok: boolean;
          folderId: string;
          folderTitle: string;
          createdCount: number;
          skippedCount: number;
          undoToken?: string;
        }>({
          type: "BOOKMARK_ALL_TABS",
          parentId: parentId || undefined,
          folderTitle,
        });
        this.dialogEl.close();
        const tabWord = res.createdCount === 1 ? "tab" : "tabs";
        const skippedSuffix = res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : "";
        const msg = `Saved ${res.createdCount} ${tabWord} to "${res.folderTitle}"${skippedSuffix}`;
        const token = res.undoToken;
        if (token) {
          this.showToast(msg, {
            label: "Undo",
            onClick: async () => {
              try {
                const undoRes = await sendBg<{ ok: boolean }>({ type: "UNDO_DELETE", token });
                if (!undoRes.ok) {
                  this.showToast("Undo expired");
                } else {
                  await this.refreshState();
                }
              } catch {
                this.showToast("Could not undo bookmarking tabs");
              }
            },
          });
        } else {
          this.showToast(msg);
        }
        await this.refreshState();
      } catch (err) {
        errorEl.textContent = err instanceof Error ? err.message : "Could not bookmark open tabs";
        errorEl.hidden = false;
      }
    });

    this.ensureHostConnected();
    this.dialogEl.appendChild(form);
    this.hooks.onLockChange("modal", true);
    this.dialogEl.showModal();
    titleInput.focus();
    if (isActiveElementInShadow(titleInput)) {
      titleInput.select();
    }
  }

  private async copyTextSafely(text: string, successToast: string): Promise<void> {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        this.showToast(successToast);
        return;
      } catch {
        // Fail closed: never fall back to document.execCommand("copy"), which dispatches a
        // host-interceptable composed `copy` event on the page.
      }
    }
    this.showToast("Clipboard write blocked by page policy");
  }

  private async copyUrlSafely(url: string): Promise<void> {
    await this.copyTextSafely(url, "URL copied");
  }

  private buildHiddenBarActionItems(clientX: number, clientY: number): ContextMenuAction[] {
    const items: ContextMenuAction[] = [];

    if (!this.settings.showExtensionsButton) {
      items.push({
        icon: "puzzle",
        iconActive: this.extensionsPanelEl !== null,
        label: "Extensions list…",
        run: () =>
          void this.openExtensionsPanel({
            trigger: "click",
            focusFirst: true,
            anchorPoint: { x: clientX, y: clientY },
          }),
      });
    }

    if (!this.settings.showSearchButton) {
      items.push({
        icon: "search",
        label: "Search bookmarks",
        shortcut: "Alt+/",
        run: () => this.openSearch(),
      });
    }

    if (!this.settings.showQuickBookmarkButton) {
      const isBookmarked = this.state?.currentPageBookmark != null;
      const canBookmark = isSafeHttpUrl(window.location.href);
      const disabled = !isBookmarked && !canBookmark;
      items.push({
        icon: isBookmarked ? "starFilled" : "plus",
        iconActive: isBookmarked,
        label: isBookmarked
          ? "Edit page bookmark…"
          : this.settings.quickBookmarkMode === "choose-folder"
            ? "Bookmark this page…"
            : "Bookmark this page",
        disabled,
        ...(disabled
          ? { title: "Only http:// and https:// web pages can be bookmarked" }
          : { run: () => void this.handleQuickBookmarkClick({ x: clientX, y: clientY }) }),
      });
    }

    if (!this.settings.showPinButton) {
      const isGlobal = this.settings.pinScope === "global";
      items.push({
        icon: this.isPinned ? "pinFilled" : "pinOutline",
        iconActive: this.isPinned,
        label: this.isPinned
          ? isGlobal
            ? "Unpin bar (all tabs)"
            : "Unpin bar"
          : isGlobal
            ? "Pin bar open (all tabs)"
            : "Pin bar open",
        shortcut: "Alt+Shift+L",
        run: () => this.hooks.onTogglePin(),
      });
    }

    if (!this.settings.showSettingsButton) {
      items.push({
        icon: "settings",
        label: "Hover Bar Settings…",
        run: () => void sendBg({ type: "OPEN_OPTIONS" }).catch(() => {}),
      });
    }

    return items;
  }

  private async setBookmarkClipboard(
    mode: "cut" | "copy",
    node: BookmarkNode,
    fromSearch = false,
  ): Promise<void> {
    try {
      const res = await sendBg<{ ok: true; clipboard: BookmarkClipboardSummary }>({
        type: "SET_BOOKMARK_CLIPBOARD",
        mode,
        id: node.id,
      });
      this.updateBookmarkClipboard(res.clipboard);
      const verb = mode === "cut" ? "Cut" : "Copied";
      const suffix = res.clipboard.truncated ? " (capped at 500 items)" : "";
      const msg = `${verb} "${res.clipboard.title}"${suffix}`;
      this.showToast(msg, undefined, 2600);
      this.announceStatus(msg);
      if (fromSearch && !this.searchWrap.hidden && this.searchInput.value.trim()) {
        void this.executeSearch(this.searchInput.value.trim());
      }
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : `Could not ${mode} bookmark`);
    }
  }

  private async pasteBookmarkInto(opts: {
    parentId: string;
    index?: number;
    afterNodeId?: string;
  }): Promise<void> {
    if (!opts.parentId) return;
    try {
      const res = await sendBg<PasteBookmarkResult>({
        type: "PASTE_BOOKMARK",
        parentId: opts.parentId,
        ...(opts.index !== undefined ? { index: opts.index } : {}),
        ...(opts.afterNodeId ? { afterNodeId: opts.afterNodeId } : {}),
      });
      if (res.mode === "cut") {
        this.updateBookmarkClipboard(null);
      }
      const baseMsg =
        res.mode === "cut"
          ? `Moved "${res.label}"`
          : res.pastedCount > 1
            ? `Pasted "${res.label}" (${res.pastedCount} items)`
            : `Pasted "${res.label}"`;
      const msg = res.truncated ? `${baseMsg} (safety cap)` : baseMsg;
      const token = res.undoToken;
      if (token) {
        this.showToast(msg, {
          label: "Undo",
          onClick: async () => {
            try {
              const undoRes = await sendBg<{ ok: boolean }>({ type: "UNDO_DELETE", token });
              if (!undoRes.ok) {
                this.showToast("Undo expired");
              } else {
                await this.refreshState();
              }
            } catch {
              this.showToast("Could not undo paste");
            }
          },
        });
      } else {
        this.showToast(msg);
      }
      this.announceStatus(msg);
      await this.refreshState();
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not paste bookmark");
    }
  }

  private async openBookmarkManager(folderId?: string): Promise<void> {
    try {
      await sendBg({
        type: "OPEN_BOOKMARK_MANAGER",
        ...(folderId ? { folderId } : {}),
      });
      this.handlePostOpenHide("foreground", true);
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not open Bookmark Manager");
    }
  }

  private getCurrentPagePrefill(): { title: string; url: string } {
    const safeUrl = isSafeHttpUrl(window.location.href) ? window.location.href : "";
    const title = safeUrl
      ? stripControlChars(document.title).trim() || window.location.hostname || ""
      : "";
    return { title, url: safeUrl };
  }

  private getPlatformShortcutLabels(): {
    cut: string;
    cutAria: string;
    copy: string;
    copyAria: string;
    paste: string;
    pasteAria: string;
    del: string;
    delAria: string;
  } {
    const isMac = detectShortcutPlatform() === "mac";
    return {
      cut: isMac ? "⌘X" : "Ctrl+X",
      cutAria: isMac ? "Meta+X" : "Control+X",
      copy: isMac ? "⌘C" : "Ctrl+C",
      copyAria: isMac ? "Meta+C" : "Control+C",
      paste: isMac ? "⌘V" : "Ctrl+V",
      pasteAria: isMac ? "Meta+V" : "Control+V",
      del: isMac ? "⌫" : "Del",
      delAria: isMac ? "Backspace Delete" : "Delete",
    };
  }

  private openItemContextMenu(
    node: BookmarkNode,
    clientX: number,
    clientY: number,
    fromBar = false,
    returnFocusEl?: HTMLElement | null,
  ): void {
    this.closeContextMenu();
    const isFolder = node.type === "folder";
    const folderUrlCount = isFolder ? countFolderUrls(node) : 0;
    const sc = this.getPlatformShortcutLabels();
    const pagePrefill = this.getCurrentPagePrefill();

    const pasteIntoBlocked = isFolder
      ? this.isPasteBlockedIntoFolder(node.id)
      : this.isPasteBlockedIntoFolder(node.parentId);

    const actions: ContextMenuAction[] = isFolder
      ? [
          ...(folderUrlCount > 0
            ? [
                {
                  label: `Open all (${folderUrlCount}) in tabs`,
                  run: () => void this.confirmAndOpenAll(node, false, false),
                },
                {
                  label: `Open all (${folderUrlCount}) in new window`,
                  run: () => void this.confirmAndOpenAll(node, true, false),
                },
                {
                  label: `Open all (${folderUrlCount}) in Incognito window`,
                  run: () => void this.confirmAndOpenAll(node, true, true),
                },
                { label: "", sep: true },
              ]
            : []),
          {
            label: "Rename…",
            shortcut: "F2",
            ariaKeyshortcuts: "F2",
            run: () =>
              this.openEditDialog({
                mode: "edit-folder",
                id: node.id,
                title: node.rawTitle ?? node.title,
              }),
          },
          {
            label: "Cut",
            shortcut: sc.cut,
            ariaKeyshortcuts: sc.cutAria,
            run: () => void this.setBookmarkClipboard("cut", node),
          },
          {
            label: "Copy",
            shortcut: sc.copy,
            ariaKeyshortcuts: sc.copyAria,
            run: () => void this.setBookmarkClipboard("copy", node),
          },
          {
            label: "Paste",
            shortcut: sc.paste,
            ariaKeyshortcuts: sc.pasteAria,
            disabled: pasteIntoBlocked,
            ...(pasteIntoBlocked
              ? {
                  title: this.clipboardSummary
                    ? "Cannot paste a cut folder into itself"
                    : "Clipboard is empty",
                }
              : { run: () => void this.pasteBookmarkInto({ parentId: node.id }) }),
          },
          { label: "", sep: true },
          {
            label: "Delete",
            shortcut: sc.del,
            ariaKeyshortcuts: sc.delAria,
            danger: true,
            run: () => void this.deleteWithUndo(node.id),
          },
          { label: "", sep: true },
          {
            label: "Add page…",
            run: () =>
              this.openEditDialog({
                mode: "create-bookmark",
                parentId: node.id,
                title: pagePrefill.title,
                url: pagePrefill.url,
              }),
          },
          {
            label: "Add folder…",
            run: () => this.openEditDialog({ mode: "create-folder", parentId: node.id }),
          },
          {
            label: "Bookmark all open tabs…",
            run: () => this.openBookmarkAllTabsDialog(node.id, node.title),
          },
          {
            label: "Sort A–Z (Folders first)",
            run: () => void this.sortFolderWithUndo(node.id),
          },
          { label: "", sep: true },
          {
            label: "Bookmark manager",
            run: () => void this.openBookmarkManager(node.id),
          },
        ]
      : [
          ...(this.settings.defaultClickAction !== "current"
            ? [
                {
                  label: "Open in current tab",
                  run: () => {
                    if (node.url) {
                      void this.openBookmarkUrl(node.url, "current", node.id);
                      this.handlePostOpenHide("current", true);
                    }
                  },
                },
              ]
            : []),
          {
            label: "Open in new tab",
            run: () => {
              if (node.url) {
                void this.openBookmarkUrl(node.url, "background", node.id);
                this.handlePostOpenHide("background", true);
              }
            },
          },
          {
            label: "Open in new window",
            run: () => {
              if (node.url) {
                void this.openBookmarkUrl(node.url, "window", node.id);
                this.handlePostOpenHide("window", true);
              }
            },
          },
          {
            label: "Open in Incognito window",
            run: () => {
              if (node.url) {
                void this.openBookmarkUrl(node.url, "incognito", node.id).then((ok) => {
                  if (ok) this.handlePostOpenHide("incognito", true);
                });
              }
            },
          },
          { label: "", sep: true },
          {
            label: "Edit…",
            shortcut: "F2",
            ariaKeyshortcuts: "F2",
            run: () =>
              this.openEditDialog({
                mode: "edit-bookmark",
                id: node.id,
                title: node.rawTitle ?? node.title,
                url: node.url ?? "",
                parentId: node.parentId,
              }),
          },
          {
            label: "Cut",
            shortcut: sc.cut,
            ariaKeyshortcuts: sc.cutAria,
            run: () => void this.setBookmarkClipboard("cut", node),
          },
          {
            label: "Copy",
            shortcut: sc.copy,
            ariaKeyshortcuts: sc.copyAria,
            run: () => void this.setBookmarkClipboard("copy", node),
          },
          {
            label: "Copy URL",
            run: () => {
              if (node.url) void this.copyUrlSafely(node.url);
            },
          },
          {
            label: "Paste",
            shortcut: sc.paste,
            ariaKeyshortcuts: sc.pasteAria,
            disabled: pasteIntoBlocked,
            ...(pasteIntoBlocked
              ? {
                  title: this.clipboardSummary
                    ? "Cannot paste a cut folder into its descendant"
                    : "Clipboard is empty",
                }
              : {
                  run: () =>
                    void this.pasteBookmarkInto({
                      parentId: node.parentId,
                      index: node.index + 1,
                      afterNodeId: node.id,
                    }),
                }),
          },
          { label: "", sep: true },
          {
            label: "Delete",
            shortcut: sc.del,
            ariaKeyshortcuts: sc.delAria,
            danger: true,
            run: () => void this.deleteWithUndo(node.id),
          },
          { label: "", sep: true },
          {
            label: "Add page…",
            run: () =>
              this.openEditDialog({
                mode: "create-bookmark",
                parentId: node.parentId,
                index: node.index + 1,
                afterNodeId: node.id,
                title: pagePrefill.title,
                url: pagePrefill.url,
              }),
          },
          {
            label: "Add folder…",
            run: () =>
              this.openEditDialog({
                mode: "create-folder",
                parentId: node.parentId,
                index: node.index + 1,
                afterNodeId: node.id,
              }),
          },
          { label: "", sep: true },
          {
            label: "Bookmark manager",
            run: () => void this.openBookmarkManager(node.parentId),
          },
        ];

    // Adaptive v1.5 hidden bar icons anti-lockout: 1-2 inline, >= 3 cascading submenu
    if (fromBar) {
      const hiddenActions = this.buildHiddenBarActionItems(clientX, clientY);
      if (hiddenActions.length === 1 || hiddenActions.length === 2) {
        actions.push({ label: "", sep: true }, ...hiddenActions);
      } else if (hiddenActions.length >= 3) {
        actions.push(
          { label: "", sep: true },
          {
            label: "Bar controls",
            icon: "settings",
            submenu: hiddenActions,
          },
        );
      }
    }

    this.renderContextMenu(
      actions,
      clientX,
      clientY,
      isFolder ? "Folder actions" : "Bookmark actions",
      returnFocusEl,
    );
  }

  private openSearchResultContextMenu(
    hit: SearchResultItem,
    clientX: number,
    clientY: number,
    returnFocusEl?: HTMLElement | null,
  ): void {
    this.closeContextMenu();
    const sc = this.getPlatformShortcutLabels();
    const asNode: BookmarkNode = {
      id: hit.id,
      parentId: hit.parentId,
      index: 0,
      title: hit.title,
      rawTitle: hit.rawTitle ?? hit.title,
      url: hit.url,
      type: "bookmark",
      faviconData: hit.faviconData,
      hue: hit.hue,
      monogram: hit.monogram,
    };

    const actions: ContextMenuAction[] = [
      ...(this.settings.defaultClickAction !== "current"
        ? [
            {
              label: "Open in current tab",
              run: () => {
                void this.openBookmarkUrl(hit.url, "current", hit.id);
                this.handlePostOpenHide("current", true);
              },
            },
          ]
        : []),
      {
        label: "Open in new tab",
        run: () => {
          void this.openBookmarkUrl(hit.url, "background", hit.id);
          this.handlePostOpenHide("background", true);
        },
      },
      {
        label: "Open in new window",
        run: () => {
          void this.openBookmarkUrl(hit.url, "window", hit.id);
          this.handlePostOpenHide("window", true);
        },
      },
      {
        label: "Open in Incognito window",
        run: () => {
          void this.openBookmarkUrl(hit.url, "incognito", hit.id).then((ok) => {
            if (ok) this.handlePostOpenHide("incognito", true);
          });
        },
      },
      { label: "", sep: true },
      {
        label: "Edit…",
        shortcut: "F2",
        ariaKeyshortcuts: "F2",
        run: () =>
          this.openEditDialog({
            mode: "edit-bookmark",
            id: hit.id,
            title: hit.rawTitle ?? hit.title,
            url: hit.url,
            parentId: hit.parentId,
          }),
      },
      {
        label: "Cut",
        shortcut: sc.cut,
        ariaKeyshortcuts: sc.cutAria,
        run: () => void this.setBookmarkClipboard("cut", asNode, true),
      },
      {
        label: "Copy",
        shortcut: sc.copy,
        ariaKeyshortcuts: sc.copyAria,
        run: () => void this.setBookmarkClipboard("copy", asNode, true),
      },
      {
        label: "Copy URL",
        run: () => void this.copyUrlSafely(hit.url),
      },
      { label: "", sep: true },
      {
        label: "Delete",
        shortcut: sc.del,
        ariaKeyshortcuts: sc.delAria,
        danger: true,
        run: () => void this.deleteWithUndo(hit.id),
      },
      { label: "", sep: true },
      {
        label: "Show in Bookmark manager",
        run: () => void this.openBookmarkManager(hit.parentId),
      },
    ];

    this.renderContextMenu(actions, clientX, clientY, "Search result actions", returnFocusEl);
  }

  private openFolderBackgroundContextMenu(
    folderId: string,
    _folderTitle: string,
    clientX: number,
    clientY: number,
    returnFocusEl?: HTMLElement | null,
  ): void {
    this.closeContextMenu();
    const sc = this.getPlatformShortcutLabels();
    const pagePrefill = this.getCurrentPagePrefill();
    const pasteBlocked = this.isPasteBlockedIntoFolder(folderId);

    const actions: ContextMenuAction[] = [
      {
        label: "Paste",
        shortcut: sc.paste,
        ariaKeyshortcuts: sc.pasteAria,
        disabled: pasteBlocked,
        ...(pasteBlocked
          ? {
              title: this.clipboardSummary
                ? "Cannot paste a cut folder into itself"
                : "Clipboard is empty",
            }
          : { run: () => void this.pasteBookmarkInto({ parentId: folderId }) }),
      },
      { label: "", sep: true },
      {
        label: "Add page…",
        run: () =>
          this.openEditDialog({
            mode: "create-bookmark",
            parentId: folderId,
            title: pagePrefill.title,
            url: pagePrefill.url,
          }),
      },
      {
        label: "Add folder…",
        run: () => this.openEditDialog({ mode: "create-folder", parentId: folderId }),
      },
      { label: "", sep: true },
      {
        label: "Bookmark manager",
        run: () => void this.openBookmarkManager(folderId),
      },
    ];

    this.renderContextMenu(actions, clientX, clientY, "Folder background actions", returnFocusEl);
  }

  private openBarBackgroundContextMenu(
    clientX: number,
    clientY: number,
    returnFocusEl?: HTMLElement | null,
  ): void {
    this.closeContextMenu();
    const hiddenActions = this.buildHiddenBarActionItems(clientX, clientY);
    const sc = this.getPlatformShortcutLabels();
    const pagePrefill = this.getCurrentPagePrefill();
    const pasteBlocked = !this.activeFolderId || this.isPasteBlockedIntoFolder(this.activeFolderId);

    const actions: ContextMenuAction[] = [
      {
        label: "Paste",
        shortcut: sc.paste,
        ariaKeyshortcuts: sc.pasteAria,
        disabled: pasteBlocked,
        ...(pasteBlocked
          ? {
              title: this.clipboardSummary
                ? "Cannot paste a cut folder into itself"
                : "Clipboard is empty",
            }
          : { run: () => void this.pasteBookmarkInto({ parentId: this.activeFolderId }) }),
      },
      { label: "", sep: true },
      {
        label: "Add page…",
        run: () =>
          this.openEditDialog({
            mode: "create-bookmark",
            parentId: this.activeFolderId,
            title: pagePrefill.title,
            url: pagePrefill.url,
          }),
      },
      {
        label: "Add folder…",
        run: () => this.openEditDialog({ mode: "create-folder", parentId: this.activeFolderId }),
      },
      {
        label: "Bookmark all open tabs…",
        run: () =>
          this.openBookmarkAllTabsDialog(
            this.activeFolderId,
            this.state?.activeFolderTitle ?? "Bookmarks Bar",
          ),
      },
      ...(this.activeFolderId
        ? [
            {
              label: "Sort A–Z (Folders first)",
              run: () => void this.sortFolderWithUndo(this.activeFolderId),
            },
          ]
        : []),
      { label: "", sep: true },
      {
        label: "Bookmark manager",
        run: () => void this.openBookmarkManager(this.activeFolderId || undefined),
      },
      ...(hiddenActions.length > 0 ? [{ label: "", sep: true }, ...hiddenActions] : []),
    ];
    this.renderContextMenu(actions, clientX, clientY, "Bookmark bar actions", returnFocusEl);
  }

  private restoreContextFocus(): void {
    const prev = this.contextPrevFocusEl;
    this.contextPrevFocusEl = null;
    if (this.isFocusableTarget(prev)) {
      prev.focus({ preventScroll: true });
      return;
    }
    if (this.extensionsPanelEl) {
      this.focusExtensionsPanelFirst();
      return;
    }
    this.restorePreviousFocus();
  }

  private clearContextSubTimer(): void {
    if (this.contextSubTimer !== null) {
      window.clearTimeout(this.contextSubTimer);
      this.contextSubTimer = null;
    }
  }

  private closeContextSubMenu(): void {
    this.clearContextSubTimer();
    if (this.contextSubMenuEl) {
      this.contextSubMenuEl.remove();
      this.contextSubMenuEl = null;
    }
    if (this.contextSubAnchorEl) {
      delete this.contextSubAnchorEl.dataset.menuOpen;
      this.contextSubAnchorEl.setAttribute("aria-expanded", "false");
      this.contextSubAnchorEl = null;
    }
  }

  private openContextSubMenu(
    subActions: ContextMenuAction[],
    anchorBtn: HTMLElement,
    ariaLabel: string,
    focusFirst: boolean,
  ): void {
    this.closeContextSubMenu();
    const subMenu = el("div", {
      className: "hb-menu",
      dataset: { level: "sub", contextSub: "true" },
      attrs: { role: "menu", "aria-label": ariaLabel },
    });
    subMenu.addEventListener("pointerenter", () => {
      this.clearContextSubTimer();
      this.hooks.onBarEnter();
    });
    subMenu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));

    for (const act of subActions) {
      if (act.sep) {
        subMenu.appendChild(el("div", { className: "hb-menu-sep", attrs: { role: "separator" } }));
        continue;
      }
      subMenu.appendChild(this.createContextMenuButton(act, false));
    }

    this.attachMenuKeyboard(subMenu, 1, () => {
      const parentBtn = this.contextSubAnchorEl;
      this.closeContextSubMenu();
      if (this.isFocusableTarget(parentBtn)) {
        parentBtn.focus({ preventScroll: true });
      }
    });

    this.stage.appendChild(subMenu);
    this.positionMenu(subMenu, anchorBtn, true);
    anchorBtn.dataset.menuOpen = "true";
    anchorBtn.setAttribute("aria-expanded", "true");
    this.contextSubMenuEl = subMenu;
    this.contextSubAnchorEl = anchorBtn;

    if (focusFirst) {
      const firstEnabled =
        subMenu.querySelector<HTMLButtonElement>('.hb-menu-item:not([aria-disabled="true"])') ??
        subMenu.querySelector<HTMLButtonElement>(".hb-menu-item");
      firstEnabled?.focus();
    }
  }

  private createContextMenuButton(
    act: ContextMenuAction,
    allowSubmenu: boolean,
  ): HTMLButtonElement {
    const hasSub = allowSubmenu && Array.isArray(act.submenu) && act.submenu.length > 0;
    const attrs: Record<string, string> = { role: "menuitem", tabindex: "-1" };
    if (act.disabled) {
      attrs["aria-disabled"] = "true";
    }
    if (act.ariaKeyshortcuts) {
      attrs["aria-keyshortcuts"] = act.ariaKeyshortcuts;
    }
    if (hasSub) {
      attrs["aria-haspopup"] = "menu";
      attrs["aria-expanded"] = "false";
    }
    const dataset: Record<string, string> = {};
    if (act.danger) dataset.danger = "true";
    if (hasSub) dataset.contextSubTrigger = "true";

    const btn = el(
      "button",
      {
        className: "hb-menu-item",
        type: "button",
        title: act.title,
        attrs,
        dataset: Object.keys(dataset).length > 0 ? dataset : undefined,
      },
      act.icon
        ? el(
            "span",
            {
              className: "hb-menu-action-icon",
              dataset: act.iconActive ? { active: "true" } : undefined,
              attrs: { "aria-hidden": "true" },
            },
            cloneIcon(act.icon),
          )
        : null,
      el("span", { className: "hb-menu-item-text", text: act.label }),
      act.shortcut
        ? el("span", {
            className: "hb-menu-shortcut",
            text: act.shortcut,
            attrs: { "aria-hidden": "true" },
          })
        : null,
      hasSub ? el("span", { className: "hb-menu-chevron" }, cloneIcon("chevronRight")) : null,
    );

    if (hasSub && act.submenu) {
      const subItems = act.submenu;
      btn.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "touch") return;
        this.clearContextSubTimer();
        this.contextSubTimer = window.setTimeout(() => {
          this.contextSubTimer = null;
          if (this.contextMenuEl && btn.isConnected) {
            this.openContextSubMenu(subItems, btn, act.label, false);
          }
        }, 90);
      });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (act.disabled) return;
        this.clearContextSubTimer();
        this.openContextSubMenu(subItems, btn, act.label, e.detail === 0);
      });
    } else {
      if (allowSubmenu) {
        btn.addEventListener("pointerenter", (e) => {
          if (e.pointerType === "touch") return;
          if (this.contextSubMenuEl) {
            this.clearContextSubTimer();
            this.contextSubTimer = window.setTimeout(() => {
              this.contextSubTimer = null;
              this.closeContextSubMenu();
            }, 110);
          }
        });
      }
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (act.disabled) return;
        this.closeContextMenu();
        act.run?.();
      });
    }
    return btn;
  }

  private renderContextMenu(
    actions: ContextMenuAction[],
    clientX: number,
    clientY: number,
    ariaLabel = "Bookmark actions",
    returnFocusEl?: HTMLElement | null,
  ): void {
    this.hideTooltip(false);
    this.closeContextSubMenu();
    this.closeQuickSettingsMenu(false);
    const fallbackActive = this.shadow.activeElement ?? document.activeElement;
    this.contextPrevFocusEl =
      returnFocusEl && this.isFocusableTarget(returnFocusEl)
        ? returnFocusEl
        : fallbackActive instanceof HTMLElement
          ? fallbackActive
          : null;
    const menu = el("div", {
      className: "hb-menu",
      dataset: { level: "sub", context: "true" },
      attrs: { role: "menu", "aria-label": ariaLabel },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));

    for (const act of actions) {
      if (act.sep) {
        menu.appendChild(el("div", { className: "hb-menu-sep", attrs: { role: "separator" } }));
        continue;
      }
      menu.appendChild(this.createContextMenuButton(act, true));
    }

    this.attachMenuKeyboard(menu, 0, () => {
      this.closeContextMenu();
      this.restoreContextFocus();
    });

    this.stage.appendChild(menu);
    const stageW = this.stage.clientWidth || window.innerWidth * this.zoom;
    const stageH = this.stage.clientHeight || window.innerHeight * this.zoom;
    const cursorX = clientX * this.zoom;
    const cursorY = clientY * this.zoom;
    const left = Math.max(8, Math.min(cursorX, Math.max(8, stageW - menu.offsetWidth - 8)));
    const top = Math.max(8, Math.min(cursorY, Math.max(8, stageH - menu.offsetHeight - 8)));
    menu.style.setProperty("left", `${Math.round(left)}px`);
    menu.style.setProperty("top", `${Math.round(top)}px`);
    menu.dataset.unfold = "cursor";
    const originX = Math.max(0, Math.min(menu.offsetWidth, cursorX - left));
    const originY = Math.max(0, Math.min(menu.offsetHeight, cursorY - top));
    menu.style.setProperty("--hb-origin-x", `${Math.round(originX)}px`);
    menu.style.setProperty("--hb-origin-y", `${Math.round(originY)}px`);

    this.contextMenuEl = menu;
    this.syncBarMenuState();
    this.hooks.onLockChange("context", true);
    const firstFocusable =
      menu.querySelector<HTMLButtonElement>('.hb-menu-item:not([aria-disabled="true"])') ??
      menu.querySelector<HTMLButtonElement>(".hb-menu-item");
    firstFocusable?.focus();
  }

  private closeContextMenu(): void {
    this.closeContextSubMenu();
    if (this.contextMenuEl) {
      this.contextMenuEl.remove();
      this.contextMenuEl = null;
      this.syncBarMenuState();
      this.hooks.onLockChange("context", false);
      if (this.extensionsPanelEl && this.extensionsOpenedByHover && !this.extensionsPointerInside) {
        this.scheduleExtensionsHoverClose(180);
      }
    }
  }

  // =========================================================================
  // Instant Fuzzy Search (In-Place Selection Updates, Zero Flicker, Combobox ARIA)
  // =========================================================================

  private setupSearchHandlers(): void {
    this.searchInput.addEventListener("input", () => {
      if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
      const q = this.searchInput.value.trim();
      if (!q) {
        this.searchSeq++;
        this.lastSearchQuery = "";
        this.closeSearchMenu();
        return;
      }
      this.searchTimer = window.setTimeout(() => {
        void this.executeSearch(q);
      }, 45);
    });

    this.searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.closeSearch(true);
        return;
      }
      if (
        (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) &&
        this.searchResults.length > 0
      ) {
        const hit = this.searchResults[this.searchSelectedIdx];
        if (hit) {
          e.preventDefault();
          e.stopPropagation();
          const row =
            this.searchMenuEl?.querySelector<HTMLElement>(
              `#hb-search-opt-${this.searchSelectedIdx}`,
            ) ?? this.searchInput;
          const rect = row.getBoundingClientRect();
          this.openSearchResultContextMenu(hit, rect.left + 12, rect.bottom + 2, this.searchInput);
          return;
        }
      }
      if (e.key === "ArrowDown" && this.searchResults.length > 0) {
        e.preventDefault();
        this.updateSearchSelection((this.searchSelectedIdx + 1) % this.searchResults.length);
        return;
      }
      if (e.key === "ArrowUp" && this.searchResults.length > 0) {
        e.preventDefault();
        this.updateSearchSelection(
          (this.searchSelectedIdx - 1 + this.searchResults.length) % this.searchResults.length,
        );
        return;
      }
      if (e.key === "Enter" && this.searchResults.length > 0) {
        e.preventDefault();
        const hit = this.searchResults[this.searchSelectedIdx];
        if (hit) {
          const disp = resolveClickDisposition(e, this.settings.defaultClickAction);
          void this.openBookmarkUrl(hit.url, disp, hit.id);
          this.handlePostOpenHide(disp, true);
        }
      }
    });
  }

  openSearch(): void {
    this.hideTooltip(false);
    if (!this.searchWrap.hidden) {
      this.closeAllMenus();
      this.searchInput.focus();
      return;
    }
    const existingPrev = this.contextPrevFocusEl ?? this.prevFocusEl;
    this.closeAllMenus();
    const activeInShadow = this.shadow.activeElement;
    if (!this.isFocusableTarget(activeInShadow) && this.isFocusableTarget(existingPrev)) {
      this.prevFocusEl = existingPrev;
    } else {
      this.captureCurrentFocus();
    }
    this.searchWrap.hidden = false;
    this.searchBtn.hidden = true;
    this.syncActionsVisibility();
    this.syncBarMenuState();
    this.hooks.onLockChange("search", true);
    this.searchInput.value = "";
    this.lastSearchQuery = "";
    this.scheduleLayout(true);
    this.searchInput.focus();
  }

  private closeSearch(restoreFocus: boolean): void {
    const wasOpen = !this.searchWrap.hidden;
    this.searchSeq++;
    this.lastSearchQuery = "";
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchWrap.hidden = true;
    this.searchBtn.hidden = !this.settings.showSearchButton;
    this.syncActionsVisibility();
    this.searchInput.value = "";
    this.closeSearchMenu();
    this.syncBarMenuState();
    this.hooks.onLockChange("search", false);
    if (wasOpen && this.isOpen && this.state) {
      if (this.layoutRafId !== null) {
        window.cancelAnimationFrame(this.layoutRafId);
        this.layoutRafId = null;
      }
      this.lastLayoutWidth = -1;
      this.layoutItemsAndOverflow();
    }
    if (restoreFocus) {
      this.restorePreviousFocus();
    }
  }

  private async executeSearch(query: string): Promise<void> {
    const seq = ++this.searchSeq;
    try {
      const results = await sendBg<SearchResultItem[]>({
        type: "SEARCH_BOOKMARKS",
        query,
        limit: 16,
      });
      // Discard stale or post-close responses (M4)
      if (seq !== this.searchSeq || this.searchWrap.hidden) return;
      if (this.searchInput.value.trim() !== query) return;
      const sameQuery = query === this.lastSearchQuery;
      this.lastSearchQuery = query;
      this.searchResults = results;
      this.searchSelectedIdx =
        sameQuery && results.length > 0
          ? Math.max(0, Math.min(this.searchSelectedIdx, results.length - 1))
          : 0;
      this.renderSearchDropdown();
    } catch {
      // Ignore
    }
  }

  private updateSearchSelection(nextIdx: number): void {
    if (!this.searchMenuEl) return;
    const rows = this.searchMenuEl.querySelectorAll<HTMLButtonElement>('[role="option"]');
    const prevRow = rows[this.searchSelectedIdx];
    if (prevRow) {
      prevRow.dataset.selected = "false";
      prevRow.setAttribute("aria-selected", "false");
    }
    this.searchSelectedIdx = nextIdx;
    const nextRow = rows[nextIdx];
    if (nextRow) {
      nextRow.dataset.selected = "true";
      nextRow.setAttribute("aria-selected", "true");
      this.searchInput.setAttribute("aria-activedescendant", nextRow.id);
      nextRow.scrollIntoView({ block: "nearest" });
    }
  }

  private renderSearchDropdown(): void {
    const wasOpen = this.searchMenuEl !== null;
    this.closeSearchMenu();
    const query = this.searchInput.value.trim();
    const menu = el("div", {
      className: "hb-menu",
      id: "hb-search-listbox",
      dataset: {
        level: "0",
        panel: "search",
        ...(wasOpen ? { animate: "false" } : {}),
      },
      attrs: { role: "listbox", "aria-label": "Bookmark search results" },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));

    if (this.searchResults.length === 0) {
      menu.appendChild(el("div", { className: "hb-menu-empty", text: "No matching bookmarks" }));
      this.searchInput.removeAttribute("aria-activedescendant");
    } else {
      for (let i = 0; i < this.searchResults.length; i++) {
        const hit = this.searchResults[i];
        if (!hit) continue;
        const selected = i === this.searchSelectedIdx;
        const optionId = `hb-search-opt-${i}`;

        const titleSpan = el("span");
        const safeTitle = stripControlChars(hit.title);
        if (safeTitle === hit.title && hit.titleMatches && hit.titleMatches.length > 0) {
          appendHighlightedText(titleSpan, safeTitle, hit.titleMatches, "hb-match");
        } else {
          appendQueryHighlightedText(titleSpan, safeTitle, query, "hb-match");
        }

        const subSpan = el("span", { className: "hb-menu-item-sub" });
        if (hit.folderPath) {
          const safeFolderPath = stripControlChars(hit.folderPath);
          if (
            safeFolderPath === hit.folderPath &&
            hit.folderMatches &&
            hit.folderMatches.length > 0
          ) {
            appendHighlightedText(subSpan, safeFolderPath, hit.folderMatches, "hb-match");
          } else {
            appendQueryHighlightedText(subSpan, safeFolderPath, query, "hb-match");
          }
          subSpan.appendChild(document.createTextNode(" · "));
        }
        const safeUrl = formatTooltipUrl(hit.url);
        const urlSpan = el("span", { attrs: { dir: "ltr" } });
        appendQueryHighlightedText(urlSpan, safeUrl, query, "hb-match");
        subSpan.appendChild(urlSpan);

        const rowDataset: Record<string, string> = {
          selected: String(selected),
          nodeId: hit.id,
        };
        if (this.isNodeCut(hit.id)) {
          rowDataset.cut = "true";
        }

        const row = el(
          "button",
          {
            className: "hb-menu-item",
            id: optionId,
            type: "button",
            dataset: rowDataset,
            attrs: { role: "option", "aria-selected": String(selected) },
          },
          this.settings.showFavicons
            ? renderFaviconEl(hit.faviconData, hit.monogram, hit.hue)
            : null,
          el("span", { className: "hb-menu-item-text" }, titleSpan, subSpan),
        );
        row.addEventListener("click", (e) => {
          e.stopPropagation();
          const disp = resolveClickDisposition(e, this.settings.defaultClickAction);
          void this.openBookmarkUrl(hit.url, disp, hit.id);
          this.handlePostOpenHide(disp, true);
        });
        row.addEventListener("auxclick", (e) => {
          if (e.button === 1) {
            e.preventDefault();
            e.stopPropagation();
            void this.openBookmarkUrl(hit.url, "background", hit.id);
            this.handlePostOpenHide("background", true);
          }
        });
        row.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          let x = e.clientX;
          let y = e.clientY;
          if (x === 0 && y === 0) {
            const rect = row.getBoundingClientRect();
            x = rect.left + 12;
            y = rect.bottom + 2;
          }
          this.openSearchResultContextMenu(hit, x, y, this.searchInput);
        });
        menu.appendChild(row);
      }
      this.searchInput.setAttribute(
        "aria-activedescendant",
        `hb-search-opt-${this.searchSelectedIdx}`,
      );
    }

    this.stage.appendChild(menu);
    this.positionMenu(menu, this.searchWrap, false);
    this.searchMenuEl = menu;
    this.syncBarMenuState();
    this.searchInput.setAttribute("aria-expanded", "true");
  }

  private closeSearchMenu(): void {
    if (this.searchMenuEl) {
      this.searchMenuEl.remove();
      this.searchMenuEl = null;
      this.syncBarMenuState();
    }
    this.searchInput.setAttribute("aria-expanded", "false");
    this.searchInput.removeAttribute("aria-activedescendant");
  }

  // =========================================================================
  // Quick Bookmark, Shadow <dialog>.showModal(), & 5-Second Undo Toast
  // =========================================================================

  private async bookmarkCurrentPageInto(parentId: string, folderLabel: string): Promise<void> {
    if (!isSafeHttpUrl(window.location.href)) {
      this.showToast("Only http:// and https:// web pages can be bookmarked");
      return;
    }
    try {
      const title =
        stripControlChars(document.title).trim() || window.location.hostname || "Untitled";
      const wasUnbookmarked = !this.state?.currentPageBookmark;
      await sendBg({
        type: "CREATE_BOOKMARK",
        parentId,
        title,
        url: window.location.href,
      });
      if (wasUnbookmarked) {
        this.pendingStarPop = true;
      }
      this.showToast(`Added to "${folderLabel}"`);
      await this.refreshState();
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not save bookmark");
    }
  }

  private async handleQuickBookmarkClick(anchorPoint?: { x: number; y: number }): Promise<void> {
    if (!this.state) await this.refreshState();
    const existing = this.state?.currentPageBookmark;
    if (existing) {
      this.openEditDialog({
        mode: "edit-bookmark",
        id: existing.id,
        title: existing.title,
        url: existing.url,
        parentId: existing.parentId,
      });
      return;
    }
    if (this.settings.quickBookmarkMode === "choose-folder") {
      await this.openQuickBookmarkFolderPicker(
        Boolean(anchorPoint) || this.quickBookmarkBtn.hidden,
        anchorPoint,
        true,
      );
      return;
    }
    await this.bookmarkCurrentPageInto(
      this.activeFolderId,
      this.state?.activeFolderTitle ?? "Bookmarks Bar",
    );
  }

  private async deleteWithUndo(id: string): Promise<void> {
    this.closeContextMenu();
    try {
      const res = await sendBg<{ ok: boolean; undoToken?: string; label?: string }>({
        type: "DELETE_BOOKMARK",
        id,
      });
      const token = res.undoToken;
      if (res.ok && token) {
        this.showToast(`Deleted "${res.label ?? "item"}"`, {
          label: "Undo",
          onClick: async () => {
            try {
              const undoRes = await sendBg<{ ok: boolean }>({ type: "UNDO_DELETE", token });
              if (!undoRes.ok) {
                this.showToast("Undo expired");
              } else {
                await this.refreshState();
              }
            } catch {
              this.showToast("Could not undo delete");
            }
          },
        });
        await this.refreshState();
      }
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not delete item");
    }
  }

  private pauseToastTimer(): void {
    if (this.toastEl.dataset.leaving === "true") return;
    if (this.toastTimer === null) return;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = null;
    const elapsed = Date.now() - this.toastStartedAt;
    this.toastRemainingMs = Math.max(800, this.toastRemainingMs - elapsed);
    this.toastEl.dataset.paused = "true";
  }

  private resumeToastTimer(): void {
    if (
      this.toastEl.hidden ||
      this.toastEl.dataset.leaving === "true" ||
      this.toastTimer !== null ||
      this.toastRemainingMs <= 0
    ) {
      return;
    }
    delete this.toastEl.dataset.paused;
    this.scheduleToastDismiss(this.toastRemainingMs);
  }

  private dismissToast(immediate: boolean): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.toastLeaveTimer !== null) {
      window.clearTimeout(this.toastLeaveTimer);
      this.toastLeaveTimer = null;
    }
    this.toastRemainingMs = 0;
    const dismissMs = immediate ? 0 : this.getEffectiveDismissMs();
    if (dismissMs <= 0 || this.toastEl.hidden) {
      delete this.toastEl.dataset.leaving;
      delete this.toastEl.dataset.paused;
      this.toastForceBottom = false;
      this.toastEl.hidden = true;
      this.closeTopLayerIfIdle(false);
      return;
    }
    this.toastEl.dataset.leaving = "true";
    this.toastLeaveTimer = window.setTimeout(() => {
      this.toastLeaveTimer = null;
      delete this.toastEl.dataset.leaving;
      delete this.toastEl.dataset.paused;
      this.toastForceBottom = false;
      this.toastEl.hidden = true;
      this.closeTopLayerIfIdle(false);
    }, dismissMs + 16);
  }

  private scheduleToastDismiss(delayMs: number): void {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastRemainingMs = delayMs;
    this.toastStartedAt = Date.now();
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      this.dismissToast(false);
    }, delayMs);
  }

  private showToast(
    message: string,
    action?: { label: string; onClick: () => void },
    durationMs = 5200,
    forceBottom = false,
  ): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.toastLeaveTimer !== null) {
      window.clearTimeout(this.toastLeaveTimer);
      this.toastLeaveTimer = null;
    }
    this.toastForceBottom = forceBottom;
    delete this.toastEl.dataset.leaving;
    delete this.toastEl.dataset.paused;
    clearNode(this.toastEl);
    this.toastEl.appendChild(
      el("span", { className: "hb-toast-msg", text: stripControlChars(message) }),
    );
    if (action) {
      const btn = el(
        "button",
        {
          className: "hb-toast-btn",
          type: "button",
        },
        el("span", { className: "hb-btn-label", text: stripControlChars(action.label) }),
      );
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.dismissToast(true);
        action.onClick();
      });
      this.toastEl.appendChild(btn);
    }
    const progressEl = el("span", {
      className: "hb-toast-progress",
      attrs: { "aria-hidden": "true" },
    });
    progressEl.style.setProperty("--hb-toast-dur", `${durationMs}ms`);
    this.toastEl.appendChild(progressEl);
    this.syncToastAnchor();
    this.ensureTopLayerOpen(false);
    this.toastEl.hidden = false;
    this.scheduleToastDismiss(durationMs);
  }

  private prepareDialogFocus(preserveExtensionsPanel = false): void {
    const existingPrev = this.contextPrevFocusEl ?? this.prevFocusEl;
    this.resetBarSpatialEffects();
    this.hideTooltip(false);
    if (preserveExtensionsPanel) {
      this.closeMenusFromLevel(0);
      this.closeContextMenu();
      this.extensionsOpenedByHover = false;
      this.extensionsCornerGrace = false;
      this.clearExtensionsCloseTimer();
    } else {
      this.closeAllMenus();
    }
    const activeInShadow = this.shadow.activeElement;
    if (!this.isFocusableTarget(activeInShadow) && this.isFocusableTarget(existingPrev)) {
      this.prevFocusEl = existingPrev;
    } else {
      this.captureCurrentFocus();
    }
  }

  private openConfirmDialog(
    heading: string,
    message: string,
    confirmLabel: string,
    onConfirm: () => void,
  ): void {
    this.prepareDialogFocus();
    clearNode(this.dialogEl);

    const headingId = "hb-confirm-title";
    this.dialogEl.setAttribute("aria-labelledby", headingId);

    const confirmBtn = el(
      "button",
      {
        className: "hb-btn hb-btn-primary",
        type: "button",
        on: {
          click: () => {
            this.dialogEl.close();
            onConfirm();
          },
        },
      },
      el("span", { className: "hb-btn-label", text: confirmLabel }),
    );

    this.dialogEl.appendChild(
      el(
        "div",
        {},
        el("h2", { className: "hb-dialog-title", id: headingId, text: heading }),
        el("p", { className: "hb-dialog-body", text: message }),
        el(
          "div",
          { className: "hb-dialog-actions" },
          el(
            "button",
            {
              className: "hb-btn",
              type: "button",
              on: { click: () => this.dialogEl.close() },
            },
            el("span", { className: "hb-btn-label", text: "Cancel" }),
          ),
          confirmBtn,
        ),
      ),
    );

    this.ensureHostConnected();
    this.hooks.onLockChange("modal", true);
    this.dialogEl.showModal();
    confirmBtn.focus();
  }

  private openEditDialog(
    opts:
      | {
          mode: "create-bookmark";
          parentId: string;
          index?: number;
          afterNodeId?: string;
          title?: string;
          url?: string;
        }
      | { mode: "create-folder"; parentId: string; index?: number; afterNodeId?: string }
      | { mode: "edit-bookmark"; id: string; title: string; url: string; parentId?: string }
      | { mode: "edit-folder"; id: string; title: string },
  ): void {
    this.prepareDialogFocus();
    clearNode(this.dialogEl);

    const isFolder = opts.mode === "create-folder" || opts.mode === "edit-folder";
    const heading =
      opts.mode === "create-bookmark"
        ? "New Bookmark"
        : opts.mode === "create-folder"
          ? "New Folder"
          : opts.mode === "edit-bookmark"
            ? "Edit Bookmark"
            : "Rename Folder";

    const headingId = "hb-dialog-heading";
    const titleId = "hb-field-title";
    const urlId = "hb-field-url";
    const folderIdField = "hb-field-folder";
    this.dialogEl.setAttribute("aria-labelledby", headingId);

    const titleInput = el("input", {
      id: titleId,
      type: "text",
      attrs: {
        placeholder: isFolder ? "Folder name" : "Bookmark title (optional for icon-only)",
        ...(isFolder ? { required: "" } : {}),
      },
    });
    titleInput.value = "title" in opts && typeof opts.title === "string" ? opts.title : "";

    const urlInput = el("input", {
      id: urlId,
      type: "url",
      attrs: {
        placeholder: "https://example.com",
        required: "",
      },
    });
    if (opts.mode === "edit-bookmark") urlInput.value = opts.url;
    if (opts.mode === "create-bookmark") {
      if (opts.url && isSafeHttpUrl(opts.url)) {
        urlInput.value = opts.url;
      } else if (isSafeHttpUrl(window.location.href)) {
        urlInput.value = window.location.href;
      }
    }
    urlInput.addEventListener("input", () => urlInput.setCustomValidity(""));

    const initialParentId =
      opts.mode === "create-bookmark"
        ? opts.parentId || this.activeFolderId
        : opts.mode === "edit-bookmark"
          ? opts.parentId || this.activeFolderId
          : "";
    let folderSelect: HTMLSelectElement | null = null;
    if (!isFolder) {
      folderSelect = el("select", { id: folderIdField });
      const initialLabel =
        initialParentId === this.activeFolderId && this.state?.activeFolderTitle
          ? stripControlChars(this.state.activeFolderTitle)
          : "Loading folders…";
      folderSelect.appendChild(
        el("option", { text: initialLabel, attrs: { value: initialParentId } }),
      );
      folderSelect.value = initialParentId;

      const seq = ++this.dialogFolderSeq;
      const targetSelect = folderSelect;
      void sendBg<FolderSummary[]>({ type: "GET_BOOKMARK_FOLDERS" })
        .then((folders) => {
          if (seq !== this.dialogFolderSeq || !this.dialogEl.open || !targetSelect.isConnected) {
            return;
          }
          const prevSelection = targetSelect.value || initialParentId;
          clearNode(targetSelect);
          for (const folder of folders) {
            targetSelect.appendChild(
              el("option", {
                text: stripControlChars(folder.path || folder.title),
                attrs: { value: folder.id },
              }),
            );
          }
          if (prevSelection && folders.some((f) => f.id === prevSelection)) {
            targetSelect.value = prevSelection;
          }
        })
        .catch(() => {
          // Keep initial fallback folder option if fetch fails
        });
    }

    const errorEl = el("div", {
      className: "hb-dialog-error",
      attrs: { role: "alert", hidden: "" },
    });

    const form = el(
      "form",
      {},
      el("h2", { className: "hb-dialog-title", id: headingId, text: heading }),
      el(
        "div",
        { className: "hb-field" },
        el("label", { text: "Name", attrs: { for: titleId } }),
        titleInput,
      ),
      !isFolder
        ? el(
            "div",
            { className: "hb-field" },
            el("label", { text: "URL (http:// or https://)", attrs: { for: urlId } }),
            urlInput,
          )
        : null,
      folderSelect
        ? el(
            "div",
            { className: "hb-field" },
            el("label", { text: "Folder", attrs: { for: folderIdField } }),
            folderSelect,
          )
        : null,
      errorEl,
      el(
        "div",
        { className: "hb-dialog-actions" },
        el(
          "button",
          {
            className: "hb-btn",
            type: "button",
            on: { click: () => this.dialogEl.close() },
          },
          el("span", { className: "hb-btn-label", text: "Cancel" }),
        ),
        el(
          "button",
          {
            className: "hb-btn hb-btn-primary",
            type: "submit",
          },
          el("span", { className: "hb-btn-label", text: "Save" }),
        ),
      ),
    );

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      errorEl.textContent = "";
      const title = titleInput.value.trim();
      if (isFolder && !title) return;

      if (!isFolder) {
        const cleanUrl = urlInput.value.trim();
        if (!isSafeHttpUrl(cleanUrl)) {
          urlInput.setCustomValidity("URL must start with http:// or https://");
          urlInput.reportValidity();
          return;
        }
      }

      try {
        if (opts.mode === "create-folder") {
          await sendBg({
            type: "CREATE_BOOKMARK",
            parentId: opts.parentId,
            ...(opts.index !== undefined ? { index: opts.index } : {}),
            ...(opts.afterNodeId ? { afterNodeId: opts.afterNodeId } : {}),
            title,
          });
        } else if (opts.mode === "create-bookmark") {
          const chosenParent = folderSelect?.value || opts.parentId;
          const sameParent = chosenParent === opts.parentId;
          const cleanUrl = urlInput.value.trim();
          const isNewCurrentPage =
            !this.state?.currentPageBookmark &&
            normalizePageUrl(cleanUrl) === normalizePageUrl(window.location.href);
          await sendBg({
            type: "CREATE_BOOKMARK",
            parentId: chosenParent,
            ...(sameParent && opts.index !== undefined ? { index: opts.index } : {}),
            ...(sameParent && opts.afterNodeId ? { afterNodeId: opts.afterNodeId } : {}),
            title,
            url: cleanUrl,
          });
          if (isNewCurrentPage) {
            this.pendingStarPop = true;
          }
        } else if (opts.mode === "edit-folder") {
          await sendBg({ type: "UPDATE_BOOKMARK", id: opts.id, title });
        } else if (opts.mode === "edit-bookmark") {
          await sendBg({
            type: "UPDATE_BOOKMARK",
            id: opts.id,
            title,
            url: urlInput.value.trim(),
          });
          const chosenParent = folderSelect?.value || "";
          if (chosenParent && initialParentId && chosenParent !== initialParentId) {
            await sendBg({
              type: "MOVE_BOOKMARK",
              id: opts.id,
              parentId: chosenParent,
            });
          }
        }
        this.dialogEl.close();
        await this.refreshState();
      } catch (err) {
        errorEl.textContent = err instanceof Error ? err.message : "Could not save bookmark";
        errorEl.hidden = false;
      }
    });

    this.ensureHostConnected();
    this.dialogEl.appendChild(form);
    this.hooks.onLockChange("modal", true);
    this.dialogEl.showModal();
    titleInput.focus();
    if (isActiveElementInShadow(titleInput)) {
      titleInput.select();
    }
  }

  // =========================================================================
  // v1.6–v1.7 Extensions Drawer, Pinned Bar Strip, Profiles & Shortcut Bridge
  // =========================================================================

  private syncToastAnchor(): void {
    if (this.extensionsPanelEl !== null || this.toastForceBottom) {
      this.toastEl.dataset.anchor = "bottom";
    } else {
      delete this.toastEl.dataset.anchor;
    }
  }

  private getExtensionClickHint(ext: InstalledExtensionInfo): string {
    const locked = !ext.mayDisable || ext.isSelf || (!ext.enabled && !ext.mayEnable);
    const mode = this.settings.extensionClickAction;
    if (mode === "options") {
      return ext.hasOptions ? "Click: options" : "Click: details";
    }
    if (mode === "toggle") {
      if (!locked) return ext.enabled ? "Click: disable" : "Click: enable";
      return ext.hasOptions ? "Click: options" : "Click: details";
    }
    // "smart" mode
    if (ext.shortcut) {
      if (!ext.enabled) return locked ? "Disabled by policy" : "Disabled · Click to enable";
      return "Click: trigger shortcut";
    }
    if (ext.hasOptions) return "Click: options";
    if (!locked) return ext.enabled ? "Click: disable" : "Click: enable";
    return "Click: details";
  }

  private clearTooltipTimer(): void {
    if (this.tooltipTimer !== null) {
      window.clearTimeout(this.tooltipTimer);
      this.tooltipTimer = null;
    }
  }

  private hideTooltip(recordWarm: boolean): void {
    this.clearTooltipTimer();
    if (this.tooltipVisible && recordWarm) {
      this.tooltipLastHiddenAt = performance.now();
    } else if (!recordWarm) {
      this.tooltipLastHiddenAt = 0;
    }
    this.tooltipVisible = false;
    if (this.tooltipAnchorEl) {
      this.tooltipAnchorEl.removeAttribute("aria-describedby");
      this.tooltipAnchorEl = null;
    }
    this.tooltipEl.hidden = true;
    delete this.tooltipEl.dataset.animate;
  }

  private buildBookmarkTooltipSpec(node: BookmarkNode, fromMenu: boolean): TooltipSpec | null {
    const mode = this.settings.tooltipMode;
    if (mode === "off") return null;
    const preferredPlacement: "bottom" | "side" = fromMenu ? "side" : "bottom";
    const coldDelayMs = Math.max(150, Math.min(5000, this.settings.tooltipDelayMs));

    if (node.type === "folder") {
      const title = stripControlChars(node.title) || "Folder";
      if (mode === "title-only") {
        return { kind: "folder", title, preferredPlacement, coldDelayMs };
      }
      const directCount = countDirectChildren(node);
      const urlCount = countFolderUrls(node);
      let sub: string;
      if (directCount === 0) {
        sub = "Empty folder";
      } else {
        const itemWord = directCount === 1 ? "item" : "items";
        if (urlCount === 0) {
          sub = fromMenu
            ? `${directCount} ${itemWord}`
            : `${directCount} ${itemWord} · Click to open`;
        } else {
          sub = fromMenu
            ? `${directCount} ${itemWord} · Middle-click: open all`
            : `${directCount} ${itemWord} · Click to open · Middle-click: open all`;
        }
      }
      return { kind: "folder", title, sub, preferredPlacement, coldDelayMs };
    }

    const cleanUrl = node.url ? formatTooltipUrl(node.url) : "";
    const title = stripControlChars(node.title) || cleanUrl || "Untitled";
    if (mode === "title-only") {
      return { kind: "bookmark", title, preferredPlacement, coldDelayMs };
    }
    const sub = cleanUrl && cleanUrl !== title ? cleanUrl : undefined;
    return { kind: "bookmark", title, sub, preferredPlacement, coldDelayMs };
  }

  private buildExtensionTooltipSpec(ext: InstalledExtensionInfo): TooltipSpec | null {
    if (this.settings.tooltipMode === "off") return null;
    const statusPrefix = !ext.enabled && !ext.shortcut ? "Disabled · " : "";
    const hintText = `${statusPrefix}${this.getExtensionClickHint(ext)}`;
    const kbd = ext.shortcut ? formatShortcutChord(ext.shortcut, { style: "badge" }) : undefined;
    return {
      kind: "extension",
      title: ext.name,
      sub: hintText,
      kbd,
      preferredPlacement: "bottom",
      coldDelayMs: 180,
    };
  }

  private canShowTooltip(anchor: HTMLElement, fromMenu: boolean): boolean {
    if (
      this.settings.tooltipMode === "off" ||
      !this.isOpen ||
      !anchor.isConnected ||
      anchor.hidden
    ) {
      return false;
    }
    if (this.activeDrag !== null || this.contextMenuEl !== null || this.dialogEl.open) {
      return false;
    }
    if (!fromMenu) {
      if (
        this.openMenus.length > 0 ||
        this.searchMenuEl !== null ||
        this.extensionsPanelEl !== null
      ) {
        return false;
      }
      return true;
    }
    return this.openMenus.some((m) => m.element.contains(anchor));
  }

  private scheduleTooltip(anchor: HTMLElement, spec: TooltipSpec | null, immediate = false): void {
    this.clearTooltipTimer();
    if (!spec) {
      this.hideTooltip(false);
      return;
    }
    const fromMenu = spec.preferredPlacement === "side";
    if (!this.canShowTooltip(anchor, fromMenu)) {
      this.hideTooltip(false);
      return;
    }
    if (immediate) {
      this.showTooltip(anchor, spec);
      return;
    }
    if (this.tooltipVisible && this.tooltipAnchorEl === anchor) {
      this.showTooltip(anchor, spec);
      return;
    }
    const warm =
      this.tooltipVisible ||
      (this.tooltipLastHiddenAt > 0 && performance.now() - this.tooltipLastHiddenAt <= 300);
    const delay = warm ? 50 : spec.coldDelayMs;
    this.tooltipTimer = window.setTimeout(() => {
      this.tooltipTimer = null;
      if (this.canShowTooltip(anchor, fromMenu)) {
        this.showTooltip(anchor, spec);
      }
    }, delay);
  }

  private showTooltip(anchor: HTMLElement, spec: TooltipSpec): void {
    const fromMenu = spec.preferredPlacement === "side";
    if (!this.canShowTooltip(anchor, fromMenu)) {
      this.hideTooltip(false);
      return;
    }
    this.clearTooltipTimer();
    const wasVisible = this.tooltipVisible;
    if (this.tooltipAnchorEl && this.tooltipAnchorEl !== anchor) {
      this.tooltipAnchorEl.removeAttribute("aria-describedby");
    }
    this.tooltipAnchorEl = anchor;
    this.tooltipVisible = true;
    anchor.setAttribute("aria-describedby", this.tooltipEl.id);

    this.tooltipEl.dataset.kind = spec.kind;
    this.tooltipEl.classList.toggle("hb-ext-tooltip", spec.kind === "extension");
    this.tooltipTitleEl.textContent = stripControlChars(spec.title);
    if (spec.kbd) {
      this.tooltipKbdLabelEl.textContent = spec.kbd;
      this.tooltipKbdEl.hidden = false;
    } else {
      this.tooltipKbdLabelEl.textContent = "";
      this.tooltipKbdEl.hidden = true;
    }
    if (spec.sub) {
      this.tooltipSubEl.textContent = stripControlChars(spec.sub);
      if (spec.kind === "bookmark") {
        this.tooltipSubEl.setAttribute("dir", "ltr");
      } else {
        this.tooltipSubEl.removeAttribute("dir");
      }
      this.tooltipSubEl.hidden = false;
    } else {
      this.tooltipSubEl.textContent = "";
      this.tooltipSubEl.removeAttribute("dir");
      this.tooltipSubEl.hidden = true;
    }

    if (wasVisible) {
      this.tooltipEl.dataset.animate = "false";
    } else {
      delete this.tooltipEl.dataset.animate;
    }
    this.tooltipEl.hidden = false;
    this.positionTooltip(anchor, spec.preferredPlacement);
  }

  private positionTooltip(anchor: HTMLElement, preferredPlacement: "bottom" | "side"): void {
    const zoom = this.zoom;
    const stageW = this.stage.clientWidth || window.innerWidth * zoom;
    const stageH = this.stage.clientHeight || window.innerHeight * zoom;
    const aRect = anchor.getBoundingClientRect();
    const aLeft = aRect.left * zoom;
    const aRight = aRect.right * zoom;
    const aTop = aRect.top * zoom;
    const aBottom = aRect.bottom * zoom;
    const tipW = this.tooltipEl.offsetWidth;
    const tipH = this.tooltipEl.offsetHeight;
    const margin = 8;
    const gap = 6;

    if (preferredPlacement === "bottom") {
      const barBottom = this.getBarBottomStagePx();
      const centerX = (aLeft + aRight) / 2;
      const left = Math.max(
        margin,
        Math.min(centerX - tipW / 2, Math.max(margin, stageW - tipW - margin)),
      );
      let top = Math.max(barBottom, aBottom) + gap;
      let placement: "bottom" | "top" = "bottom";
      if (top + tipH > stageH - margin) {
        const aboveTop = aTop - tipH - gap;
        if (aboveTop >= margin) {
          top = aboveTop;
          placement = "top";
        } else {
          top = Math.max(margin, stageH - tipH - margin);
        }
      }
      this.tooltipEl.dataset.placement = placement;
      this.tooltipEl.style.setProperty("left", `${Math.round(left)}px`);
      this.tooltipEl.style.setProperty("top", `${Math.round(top)}px`);
      return;
    }

    // Side-first placement for submenu & overflow rows, avoiding parent/child menus
    const menuEl = anchor.closest<HTMLElement>(".hb-menu");
    const mRect = menuEl ? menuEl.getBoundingClientRect() : aRect;
    const mLeft = mRect.left * zoom;
    const mRight = mRect.right * zoom;
    const myIdx = menuEl ? this.openMenus.findIndex((m) => m.element === menuEl) : -1;
    const childEntry = myIdx >= 0 ? this.openMenus[myIdx + 1] : undefined;
    const parentEntry = myIdx > 0 ? this.openMenus[myIdx - 1] : undefined;
    const childRect = childEntry?.element.getBoundingClientRect();
    const parentRect = parentEntry?.element.getBoundingClientRect();
    const childOnRight = childRect ? childRect.left * zoom >= mLeft : false;
    const childOnLeft = childRect ? childRect.right * zoom <= mRight : false;
    const parentOnRight = parentRect ? parentRect.left * zoom >= mLeft : false;
    const parentOnLeft = parentRect ? parentRect.right * zoom <= mRight : false;

    const rightX = mRight + gap;
    const leftX = mLeft - tipW - gap;
    const fitsRight = rightX + tipW <= stageW - margin;
    const fitsLeft = leftX >= margin;

    let placement: "right" | "left" | "bottom" | "top";
    let left: number;
    let top: number;

    const pickSide = (): "right" | "left" | null => {
      if (fitsRight && !childOnRight && !parentOnRight) return "right";
      if (fitsLeft && !childOnLeft && !parentOnLeft) return "left";
      if (fitsRight && !childOnRight) return "right";
      if (fitsLeft && !childOnLeft) return "left";
      if (fitsRight) return "right";
      if (fitsLeft) return "left";
      return null;
    };

    const chosenSide = pickSide();
    if (chosenSide === "right") {
      placement = "right";
      left = rightX;
      top = Math.max(
        margin,
        Math.min((aTop + aBottom) / 2 - tipH / 2, Math.max(margin, stageH - tipH - margin)),
      );
    } else if (chosenSide === "left") {
      placement = "left";
      left = leftX;
      top = Math.max(
        margin,
        Math.min((aTop + aBottom) / 2 - tipH / 2, Math.max(margin, stageH - tipH - margin)),
      );
    } else {
      // High-zoom fallback: bottom or top
      const centerX = (aLeft + aRight) / 2;
      left = Math.max(
        margin,
        Math.min(centerX - tipW / 2, Math.max(margin, stageW - tipW - margin)),
      );
      if (aBottom + gap + tipH <= stageH - margin) {
        placement = "bottom";
        top = aBottom + gap;
      } else if (aTop - tipH - gap >= margin) {
        placement = "top";
        top = aTop - tipH - gap;
      } else {
        placement = "bottom";
        top = Math.max(margin, stageH - tipH - margin);
      }
    }

    this.tooltipEl.dataset.placement = placement;
    this.tooltipEl.style.setProperty("left", `${Math.round(left)}px`);
    this.tooltipEl.style.setProperty("top", `${Math.round(top)}px`);
  }

  private setupPinnedExtensionsStripDelegation(): void {
    const resolvePill = (
      target: EventTarget | null,
    ): { pill: HTMLElement; ext: InstalledExtensionInfo } | null => {
      if (!(target instanceof Element)) return null;
      const pill = target.closest<HTMLElement>(".hb-pinned-ext-pill");
      const extId = pill?.dataset.extId;
      if (!pill || !extId) return null;
      const ext = this.extensionsCache?.items.find((item) => item.id === extId);
      if (!ext) return null;
      return { pill, ext };
    };

    this.pinnedExtStripEl.addEventListener("click", (e) => {
      const hit = resolvePill(e.target);
      if (!hit) return;
      e.stopPropagation();
      this.hideTooltip(false);
      void this.handleExtensionSmartClick(hit.ext, { source: "bar-pill", anchorEl: hit.pill });
    });

    this.pinnedExtStripEl.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      const hit = resolvePill(e.target);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      this.hideTooltip(false);
      if (hit.ext.hasOptions) {
        void this.runExtensionAction(
          { type: "OPEN_EXTENSION_OPTIONS", id: hit.ext.id },
          "Could not open extension options",
          true,
        );
      } else {
        void this.runExtensionAction(
          { type: "OPEN_EXTENSION_DETAILS", id: hit.ext.id },
          "Could not open extension details",
          true,
        );
      }
    });

    this.pinnedExtStripEl.addEventListener("contextmenu", (e) => {
      const hit = resolvePill(e.target);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      this.hideTooltip(false);
      let x = e.clientX;
      let y = e.clientY;
      if (x === 0 && y === 0) {
        const rect = hit.pill.getBoundingClientRect();
        x = rect.left;
        y = rect.bottom + 4;
      }
      this.openExtensionContextMenu(hit.ext, x, y, hit.pill);
    });

    this.pinnedExtStripEl.addEventListener("pointerover", (e) => {
      if (e.pointerType === "touch") return;
      const hit = resolvePill(e.target);
      if (hit) {
        this.scheduleTooltip(hit.pill, this.buildExtensionTooltipSpec(hit.ext));
      } else {
        this.hideTooltip(true);
      }
    });

    this.pinnedExtStripEl.addEventListener("pointerleave", () => {
      this.hideTooltip(true);
    });

    this.pinnedExtStripEl.addEventListener("pointerdown", () => {
      this.hideTooltip(false);
    });

    this.pinnedExtStripEl.addEventListener("focusin", (e) => {
      const hit = resolvePill(e.target);
      if (!hit) return;
      this.pinnedStripActiveExtId = hit.ext.id;
      for (const pill of this.pinnedExtStripEl.querySelectorAll<HTMLElement>(
        ".hb-pinned-ext-pill",
      )) {
        pill.tabIndex = pill === hit.pill ? 0 : -1;
      }
      if (hit.pill.matches(":focus-visible")) {
        this.scheduleTooltip(hit.pill, this.buildExtensionTooltipSpec(hit.ext), true);
      }
    });

    this.pinnedExtStripEl.addEventListener("focusout", (e) => {
      const next = e.relatedTarget as Node | null;
      if (!next || !this.pinnedExtStripEl.contains(next)) {
        this.hideTooltip(false);
      }
    });
  }

  private clearPinnedExtensionsStrip(): void {
    const wasVisible = !this.pinnedExtStripEl.hidden;
    this.hideTooltip(false);
    this.pinnedExtStripEl.hidden = true;
    clearNode(this.pinnedExtStripEl);
    this.lastPinnedStripKey = "";
    if (wasVisible) {
      this.lastLayoutWidth = -1;
    }
  }

  private async ensureExtensionsStateForBar(force = false): Promise<void> {
    if (!this.settings.showPinnedExtensionsOnBar) {
      this.clearPinnedExtensionsStrip();
      return;
    }
    if (!force && this.extensionsCache) {
      this.syncPinnedStripBudget();
      return;
    }
    if (!force && this.extensionsBarFetchInFlight) return;
    this.extensionsBarFetchInFlight = true;
    const seq = ++this.extensionsFetchSeq;
    try {
      const data = await sendBg<ExtensionsStatePayload>({ type: "GET_EXTENSIONS_STATE" });
      if (seq !== this.extensionsFetchSeq) return;
      this.extensionsCache = data;
      this.lastPinnedStripKey = "";
      if (this.isOpen) {
        this.scheduleLayout(true);
      }
      if (this.extensionsPanelEl) {
        this.syncExtensionsPanelControlsAndBody();
      }
    } catch {
      // Ignore reload or transient errors
    } finally {
      if (seq === this.extensionsFetchSeq) {
        this.extensionsBarFetchInFlight = false;
      }
    }
  }

  private getResolvedPinnedExtensions(): InstalledExtensionInfo[] {
    const data = this.extensionsCache;
    if (!data?.permissionGranted || data.pinnedExtensionIds.length === 0) return [];
    const byId = new Map<string, InstalledExtensionInfo>();
    for (const item of data.items) {
      byId.set(item.id, item);
    }
    const out: InstalledExtensionInfo[] = [];
    for (const id of data.pinnedExtensionIds) {
      const ext = byId.get(id);
      if (ext && !ext.isSelf) {
        out.push(ext);
      }
    }
    return out;
  }

  /**
   * Deterministic pinned-extensions quick-pill budget computed strictly from `this.bar.clientWidth`
   * (max 28% share, minimum bookmarks floor 160px/240px, always reserving `overflowReserve`) so
   * `ResizeObserver` on `this.itemsEl` NEVER oscillates.
   */
  private syncPinnedStripBudget(): number {
    const data = this.extensionsCache;
    if (!this.settings.showPinnedExtensionsOnBar || !data?.permissionGranted) {
      this.clearPinnedExtensionsStrip();
      return 0;
    }

    const resolvedPinned = this.getResolvedPinnedExtensions();
    if (resolvedPinned.length === 0) {
      this.clearPinnedExtensionsStrip();
      return 0;
    }

    const barWidth = this.bar.clientWidth;
    if (barWidth <= 0) {
      this.clearPinnedExtensionsStrip();
      return 0;
    }

    const padX = this.settings.barPaddingXPx * 2;
    const workspaceW = !this.workspaceBtn.hidden ? this.workspaceBtn.offsetWidth + 4 : 0;
    const actionsW = !this.actionsEl.hidden ? this.actionsEl.offsetWidth + 6 : 0;
    const overflowReserve = this.getOverflowBtnReservePx();
    const bookmarksFloor =
      this.settings.density === "compact" ||
      this.settings.density === "icon-only" ||
      (this.state !== null && this.state.items.length === 0)
        ? 160
        : 240;

    const availByFloor = Math.max(
      0,
      barWidth - padX - workspaceW - actionsW - overflowReserve - bookmarksFloor,
    );
    const maxSharePx = Math.floor(barWidth * 0.28);
    const stripBudgetPx = Math.min(maxSharePx, availByFloor);

    const pillSize = this.getActionBtnSizePx();
    const pillGap = 2;
    const dividerOverheadPx = 11;
    const rawFit =
      stripBudgetPx < dividerOverheadPx + pillSize
        ? 0
        : Math.floor((stripBudgetPx - dividerOverheadPx + pillGap) / (pillSize + pillGap));

    const budgetFit = Math.max(
      0,
      Math.min(resolvedPinned.length, this.settings.pinnedBarMaxCount, rawFit),
    );

    if (budgetFit === 0) {
      this.clearPinnedExtensionsStrip();
      return 0;
    }

    const shown = resolvedPinned.slice(0, budgetFit);
    const renderKey = `${budgetFit}|${this.settings.extensionClickAction}|${shown
      .map(
        (e) =>
          `${e.id}:${e.enabled ? "1" : "0"}:${e.shortcut ?? ""}:${e.iconBase64 ? e.iconBase64.length : 0}`,
      )
      .join(",")}`;

    if (renderKey === this.lastPinnedStripKey && !this.pinnedExtStripEl.hidden) {
      return budgetFit;
    }
    this.lastPinnedStripKey = renderKey;

    const activeEl = this.shadow.activeElement;
    const focusedExtId =
      activeEl instanceof HTMLElement && this.pinnedExtStripEl.contains(activeEl)
        ? (activeEl.dataset.extId ?? null)
        : null;

    if (
      !this.pinnedStripActiveExtId ||
      !shown.some((ext) => ext.id === this.pinnedStripActiveExtId)
    ) {
      this.pinnedStripActiveExtId = shown[0]?.id ?? null;
    }

    this.hideTooltip(false);
    const frag = document.createDocumentFragment();
    let restorePill: HTMLElement | null = null;
    for (const ext of shown) {
      const isTabStop = ext.id === this.pinnedStripActiveExtId;
      const ariaParts = [ext.name];
      if (!ext.enabled) ariaParts.push("Disabled");
      if (ext.shortcut) {
        ariaParts.push(`shortcut ${formatShortcutChord(ext.shortcut, { style: "aria" })}`);
      }
      const pill = el(
        "button",
        {
          className: "hb-pinned-ext-pill",
          type: "button",
          dataset: { extId: ext.id, enabled: String(ext.enabled) },
          attrs: {
            "aria-label": ariaParts.join(", "),
            tabindex: isTabStop ? "0" : "-1",
          },
        },
        createExtensionIconCanvas(ext),
        !ext.enabled
          ? el("span", { className: "hb-pinned-ext-dot", attrs: { "aria-hidden": "true" } })
          : null,
      );
      if (focusedExtId && ext.id === focusedExtId) {
        restorePill = pill;
      }
      frag.appendChild(pill);
    }

    this.pinnedExtStripEl.replaceChildren(frag);
    this.pinnedExtStripEl.hidden = false;

    if (restorePill && this.isFocusableTarget(restorePill)) {
      restorePill.focus({ preventScroll: true });
    }
    return budgetFit;
  }

  private clearExtensionsOpenTimer(): void {
    if (this.extensionsOpenTimer !== null) {
      window.clearTimeout(this.extensionsOpenTimer);
      this.extensionsOpenTimer = null;
    }
  }

  private clearExtensionsCloseTimer(): void {
    if (this.extensionsCloseTimer !== null) {
      window.clearTimeout(this.extensionsCloseTimer);
      this.extensionsCloseTimer = null;
    }
  }

  private clearExtensionsCornerRaf(): void {
    if (this.extensionsCornerRafId !== null) {
      window.cancelAnimationFrame(this.extensionsCornerRafId);
      this.extensionsCornerRafId = null;
    }
  }

  private canAutoCloseExtensionsPanel(): boolean {
    if (!this.extensionsPanelEl) return false;
    if (!this.extensionsOpenedByHover) return false;
    if (this.contextMenuEl !== null) return false;
    if (this.dialogEl.open) return false;
    if (this.extensionsFilterQuery.length > 0) return false;
    if (this.extensionsSearchInput && this.shadow.activeElement === this.extensionsSearchInput) {
      return false;
    }
    return true;
  }

  private scheduleExtensionsHoverClose(delayMs = 180): void {
    this.clearExtensionsCloseTimer();
    if (!this.canAutoCloseExtensionsPanel()) return;
    this.extensionsCloseTimer = window.setTimeout(() => {
      this.extensionsCloseTimer = null;
      if (!this.canAutoCloseExtensionsPanel()) return;
      this.closeExtensionsPanel(false);
    }, delayMs);
  }

  private updateExtensionsSafeTriangle(curX: number, curY: number): void {
    if (
      !this.extensionsPanelEl ||
      !this.extensionsOpenedByHover ||
      Number.isNaN(this.lastExtLeaveX) ||
      Number.isNaN(this.lastExtLeaveY)
    ) {
      return;
    }
    const panelRect = this.lastExtPanelRect ?? this.extensionsPanelEl.getBoundingClientRect();
    this.lastExtPanelRect = panelRect;
    if (panelRect.width <= 0 || panelRect.height <= 0) return;
    const inTri = pointInTriangle(
      curX,
      curY,
      this.lastExtLeaveX,
      this.lastExtLeaveY,
      panelRect.left - 12,
      panelRect.top,
      panelRect.right + 12,
      panelRect.top,
    );
    if (inTri) {
      this.scheduleExtensionsHoverClose(260);
    }
  }

  private scheduleCornerExtensionsOpen(): void {
    if (!this.isOpen || !this.settings.extensionsCornerHover) return;
    if (this.extensionsPanelEl) {
      this.clearExtensionsCloseTimer();
      return;
    }
    if (this.extensionsCornerRafId !== null) return;
    this.extensionsCornerRafId = window.requestAnimationFrame(() => {
      this.extensionsCornerRafId = null;
      if (!this.isOpen || this.extensionsPanelEl) return;
      void this.openExtensionsPanel({ trigger: "hover", initialGraceMs: 600 });
    });
  }

  handleCornerExtensionsHover(): void {
    if (!this.isOpen || !this.settings.extensionsCornerHover) return;
    this.scheduleCornerExtensionsOpen();
  }

  handleExtensionsUpdated(permissionGranted: boolean): void {
    this.extensionsCache = null;
    this.lastPinnedStripKey = "";
    if (!permissionGranted) {
      this.extensionsCache = {
        permissionGranted: false,
        nativeBridgePermissionGranted: false,
        selfId: "",
        items: [],
        pinnedExtensionIds: [],
        extensionShortcuts: {},
        extensionProfiles: [],
        activeExtensionProfileId: null,
        activeUndo: null,
      };
      this.clearPinnedExtensionsStrip();
      if (this.isOpen && this.state) {
        this.scheduleLayout(true);
      }
      if (this.extensionsPanelEl) {
        this.renderExtensionsPanelContents();
        this.positionExtensionsPanel(this.extensionsPanelEl, this.extensionsAnchorPoint);
      }
      return;
    }
    if (this.extensionsPanelEl) {
      void this.refreshExtensionsStateInPlace();
    } else if (this.settings.showPinnedExtensionsOnBar && this.isOpen) {
      void this.ensureExtensionsStateForBar(true);
    }
  }

  private async refreshExtensionsStateInPlace(): Promise<void> {
    const targetPanel = this.extensionsPanelEl;
    const seq = ++this.extensionsFetchSeq;
    try {
      const data = await sendBg<ExtensionsStatePayload>({ type: "GET_EXTENSIONS_STATE" });
      if (seq !== this.extensionsFetchSeq) return;
      this.extensionsCache = data;
      this.lastPinnedStripKey = "";
      if (this.isOpen) {
        this.scheduleLayout(true);
      }
      if (!targetPanel || this.extensionsPanelEl !== targetPanel) return;
      const hadGrantedLayout = this.extensionsSearchInput !== null;
      if (data.permissionGranted && hadGrantedLayout) {
        this.syncExtensionsPanelControlsAndBody();
      } else {
        this.renderExtensionsPanelContents();
        this.positionExtensionsPanel(targetPanel, this.extensionsAnchorPoint);
      }
    } catch {
      // Ignore stale or reload errors
    }
  }

  private focusExtensionsPanelFirst(): void {
    if (this.extensionsSearchInput && this.isFocusableTarget(this.extensionsSearchInput)) {
      this.extensionsSearchInput.focus({ preventScroll: true });
      return;
    }
    const firstBtn = this.extensionsPanelEl?.querySelector<HTMLElement>(".hb-btn");
    if (this.isFocusableTarget(firstBtn)) {
      firstBtn.focus({ preventScroll: true });
    }
  }

  private async openExtensionsPanel(opts: {
    trigger: "hover" | "click";
    focusFirst?: boolean;
    anchorPoint?: { x: number; y: number };
    initialGraceMs?: number;
  }): Promise<void> {
    if (!this.isOpen) return;
    this.hideTooltip(false);
    this.clearExtensionsOpenTimer();
    this.clearExtensionsCloseTimer();
    this.clearExtensionsCornerRaf();
    this.lastExtLeaveX = Number.NaN;
    this.lastExtLeaveY = Number.NaN;

    if (this.extensionsPanelEl) {
      if (opts.trigger === "click") {
        this.extensionsOpenedByHover = false;
        this.extensionsCornerGrace = false;
      }
      if (opts.focusFirst) {
        this.focusExtensionsPanelFirst();
      }
      return;
    }

    const existingPrev = this.contextPrevFocusEl ?? this.prevFocusEl;
    this.closeMenusFromLevel(0);
    this.closeContextMenu();
    this.closeQuickSettingsMenu(false);
    if (!this.searchWrap.hidden) {
      this.closeSearch(false);
    }

    const activeInShadow = this.shadow.activeElement;
    if (
      (Boolean(opts.anchorPoint) || this.extensionsBtn.hidden) &&
      !this.isFocusableTarget(activeInShadow) &&
      this.isFocusableTarget(existingPrev)
    ) {
      this.prevFocusEl = existingPrev;
    } else {
      this.captureCurrentFocus();
    }

    this.extensionsOpenedByHover = opts.trigger === "hover";
    this.extensionsOpenedAt = performance.now();
    this.extensionsCornerGrace = Boolean(opts.initialGraceMs && opts.initialGraceMs > 0);
    this.extensionsAnchorPoint = opts.anchorPoint ?? null;
    this.extensionsFilterQuery = "";
    this.lastExtPanelRect = null;
    if (!this.settings.extensionsShowDisabled && this.extensionsFilterTab === "disabled") {
      this.extensionsFilterTab = "all";
    }

    const panel = el("div", {
      className: "hb-menu hb-ext-panel",
      dataset: { level: "0", panel: "extensions" },
      attrs: { role: "dialog", "aria-label": "Extensions" },
    });
    const shell = el("div", { className: "hb-ext-shell" });
    panel.appendChild(shell);

    panel.addEventListener("pointerenter", () => {
      this.extensionsPointerInside = true;
      this.extensionsCornerGrace = false;
      this.clearExtensionsCloseTimer();
      this.lastExtLeaveX = Number.NaN;
      this.lastExtLeaveY = Number.NaN;
      this.lastExtPanelRect = null;
      this.hooks.onBarEnter();
    });
    panel.addEventListener("pointerleave", (e) => {
      const related = e.relatedTarget as Node | null;
      if (
        related &&
        (related === this.extensionsBtn ||
          this.extensionsBtn.contains(related) ||
          panel.contains(related))
      ) {
        return;
      }
      this.extensionsPointerInside = false;
      this.scheduleExtensionsHoverClose(180);
      this.handlePointerLeaveSurface(e);
    });
    panel.addEventListener("keydown", (e) => this.handleExtensionsPanelKeyDown(e));

    this.extensionsPanelEl = panel;
    this.extensionsShellEl = shell;
    this.extensionsBtn.dataset.active = "true";
    this.extensionsBtn.dataset.menuOpen = "true";
    this.extensionsBtn.setAttribute("aria-expanded", "true");

    this.bar.dataset.hasMenu = "true";
    this.clearBarTilt();
    this.stage.appendChild(panel);
    this.syncBarMenuState();
    this.syncToastAnchor();
    this.hooks.onLockChange("extensions", true);

    if (this.extensionsCache) {
      this.renderExtensionsPanelContents();
      this.positionExtensionsPanel(panel, this.extensionsAnchorPoint);
      if (opts.focusFirst) {
        this.focusExtensionsPanelFirst();
      }
      if (opts.initialGraceMs && opts.initialGraceMs > 0) {
        this.scheduleExtensionsHoverClose(opts.initialGraceMs);
      }
      return;
    }

    shell.appendChild(el("div", { className: "hb-ext-loading", text: "Loading extensions…" }));
    this.positionExtensionsPanel(panel, this.extensionsAnchorPoint);
    if (opts.initialGraceMs && opts.initialGraceMs > 0) {
      this.scheduleExtensionsHoverClose(opts.initialGraceMs);
    }

    const seq = ++this.extensionsFetchSeq;
    try {
      const data = await sendBg<ExtensionsStatePayload>({ type: "GET_EXTENSIONS_STATE" });
      if (seq !== this.extensionsFetchSeq || this.extensionsPanelEl !== panel) return;
      this.extensionsCache = data;
      if (this.settings.showPinnedExtensionsOnBar) {
        this.scheduleLayout(true);
      }
      this.renderExtensionsPanelContents();
      this.positionExtensionsPanel(panel, this.extensionsAnchorPoint);
      if (opts.focusFirst) {
        this.focusExtensionsPanelFirst();
      }
    } catch {
      if (seq !== this.extensionsFetchSeq || this.extensionsPanelEl !== panel) return;
      clearNode(shell);
      shell.appendChild(
        el("div", { className: "hb-ext-empty", text: "Could not load extensions" }),
      );
      this.positionExtensionsPanel(panel, this.extensionsAnchorPoint);
    }
  }

  private closeExtensionsPanel(restoreFocus: boolean): void {
    this.clearExtensionsOpenTimer();
    this.clearExtensionsCloseTimer();
    this.clearExtensionsCornerRaf();
    this.lastExtLeaveX = Number.NaN;
    this.lastExtLeaveY = Number.NaN;
    this.lastExtPanelRect = null;
    this.extensionsOpenedByHover = false;
    this.extensionsCornerGrace = false;
    this.extensionsPointerInside = false;
    this.extensionsAnchorPoint = null;
    this.extensionsFilterQuery = "";
    this.contextPrevFocusEl = null;

    const hadPanel = this.extensionsPanelEl !== null;
    if (this.extensionsPanelEl) {
      this.extensionsPanelEl.remove();
      this.extensionsPanelEl = null;
    }
    this.extensionsShellEl = null;
    this.extensionsBodyEl = null;
    this.extensionsSearchInput = null;
    this.extensionsProfilesEl = null;
    this.extensionsSaveInlineBtn = null;
    this.extensionsTabsEl = null;
    this.extensionsPreviewEl = null;
    this.extensionsViewBtn = null;
    this.extensionsPreviewId = null;

    delete this.extensionsBtn.dataset.active;
    delete this.extensionsBtn.dataset.menuOpen;
    this.extensionsBtn.setAttribute("aria-expanded", "false");

    if (hadPanel) {
      this.syncBarMenuState();
      this.syncToastAnchor();
      this.hooks.onLockChange("extensions", false);
      if (restoreFocus) {
        if (this.isFocusableTarget(this.extensionsBtn)) {
          this.extensionsBtn.focus({ preventScroll: true });
        } else {
          this.restorePreviousFocus();
        }
      }
    }
  }

  private positionExtensionsPanel(
    panel: HTMLElement,
    anchorPoint?: { x: number; y: number } | null,
  ): void {
    const zoom = this.zoom;
    const stageW = this.stage.clientWidth || window.innerWidth * zoom;
    const stageH = this.stage.clientHeight || window.innerHeight * zoom;
    const barRect = this.bar.getBoundingClientRect();
    const barBottom = this.getBarBottomStagePx();
    const useBtn = !this.extensionsBtn.hidden && !anchorPoint;
    const anchorRect = useBtn ? this.extensionsBtn.getBoundingClientRect() : barRect;

    const mW = panel.offsetWidth;
    const mH = panel.offsetHeight;

    const rawLeft = anchorPoint
      ? anchorPoint.x * zoom + mW <= stageW - 8
        ? anchorPoint.x * zoom
        : anchorPoint.x * zoom - mW
      : anchorRect.right * zoom - mW;
    const left = Math.max(8, Math.min(rawLeft, Math.max(8, stageW - mW - 8)));
    const rawTop = this.settings.barLayout === "floating" ? barBottom + 4 : barBottom - 1;
    const top = Math.max(8, Math.min(rawTop, Math.max(8, stageH - mH - 8)));

    panel.style.setProperty("left", `${Math.round(left)}px`);
    panel.style.setProperty("top", `${Math.round(top)}px`);
    panel.dataset.unfold = "down";

    const triggerCenterX = anchorPoint
      ? anchorPoint.x * zoom
      : useBtn
        ? ((anchorRect.left + anchorRect.right) / 2) * zoom
        : barRect.right * zoom - 20;
    const relX = Math.max(12, Math.min(Math.max(12, mW - 12), triggerCenterX - left));
    panel.style.setProperty("--hb-origin-x", `${Math.round(relX)}px`);
    panel.style.setProperty("--hb-origin-y", "0px");
    this.lastExtPanelRect = null;
  }

  private renderExtensionsPanelContents(): void {
    const shell = this.extensionsShellEl;
    const data = this.extensionsCache;
    if (!shell || !data) return;

    clearNode(shell);
    this.extensionsBodyEl = null;
    this.extensionsSearchInput = null;
    this.extensionsProfilesEl = null;
    this.extensionsSaveInlineBtn = null;
    this.extensionsTabsEl = null;
    this.extensionsPreviewEl = null;
    this.extensionsViewBtn = null;
    this.extensionsPreviewId = null;

    if (!data.permissionGranted) {
      const enableBtn = el(
        "button",
        {
          className: "hb-btn hb-btn-primary",
          type: "button",
        },
        el("span", { className: "hb-btn-label", text: "Enable Extensions List" }),
      );
      enableBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closeExtensionsPanel(false);
        void sendBg({ type: "OPEN_OPTIONS_SECTION", hash: "#extensions" }).catch(() => {});
      });

      const hideBtn = el(
        "button",
        {
          className: "hb-btn",
          type: "button",
        },
        el("span", { className: "hb-btn-label", text: "Hide Extensions button" }),
      );
      hideBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closeExtensionsPanel(false);
        void sendBg({ type: "SET_EXTENSIONS_UI_PREF", showExtensionsButton: false }).catch(
          () => {},
        );
      });

      shell.appendChild(
        el(
          "div",
          { className: "hb-ext-onboard" },
          el(
            "div",
            { className: "hb-ext-onboard-badge", attrs: { "aria-hidden": "true" } },
            cloneIcon("puzzle"),
          ),
          el("h3", { className: "hb-ext-onboard-title", text: "Enable Extensions List" }),
          el("p", {
            className: "hb-ext-onboard-desc",
            text: "Grant optional Chrome permission to view, filter, and toggle your extensions on hover. 100% local · Revoke anytime in Settings.",
          }),
          el("div", { className: "hb-ext-onboard-actions" }, enableBtn, hideBtn),
        ),
      );
      return;
    }

    // Granted state: Header (Filter + View Mode + Profiles Strip + Tabs) + Body + Preview + Footer
    const searchInput = el("input", {
      className: "hb-ext-search",
      type: "search",
      attrs: {
        placeholder: "Filter extensions…",
        "aria-label": "Filter extensions",
        autocomplete: "off",
        spellcheck: "false",
      },
    });
    searchInput.value = this.extensionsFilterQuery;
    searchInput.addEventListener("input", () => {
      this.extensionsFilterQuery = searchInput.value;
      this.renderExtensionsBodyAndCounts();
    });
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        const firstInteractive = this.extensionsBodyEl?.querySelector<HTMLElement>(
          ".hb-ext-tile, .hb-ext-row-main, .hb-ext-switch:not(:disabled)",
        );
        if (this.isFocusableTarget(firstInteractive)) {
          e.preventDefault();
          e.stopPropagation();
          firstInteractive.focus();
        }
      }
    });
    this.extensionsSearchInput = searchInput;

    const searchWrap = el(
      "div",
      { className: "hb-ext-search-wrap" },
      cloneIcon("search"),
      searchInput,
    );

    const viewBtn = el("button", {
      className: "hb-ext-view-btn",
      type: "button",
    });
    viewBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nextMode = this.settings.extensionsViewMode === "grid" ? "list" : "grid";
      this.settings = { ...this.settings, extensionsViewMode: nextMode };
      this.syncExtensionsPanelControlsAndBody();
      void sendBg({ type: "SET_EXTENSIONS_UI_PREF", extensionsViewMode: nextMode }).catch(() => {});
    });
    this.extensionsViewBtn = viewBtn;

    const profilesEl = el("div", {
      className: "hb-ext-profiles",
      attrs: { role: "group", "aria-label": "Extension profiles", hidden: "" },
    });
    this.extensionsProfilesEl = profilesEl;

    const tabsEl = el("div", {
      className: "hb-ext-tabs",
      attrs: { role: "tablist", "aria-label": "Filter extensions by status" },
    });
    this.extensionsTabsEl = tabsEl;

    const saveInlineBtn = el(
      "button",
      {
        className: "hb-ext-profile-save-inline",
        type: "button",
        title: "Save active extensions as a 1-click profile",
        attrs: { hidden: "" },
      },
      el("span", { className: "hb-pill-label", text: "+ Profile" }),
    );
    saveInlineBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openSaveProfileDialog({ mode: "create" }, saveInlineBtn);
    });
    this.extensionsSaveInlineBtn = saveInlineBtn;

    const tabsRow = el("div", { className: "hb-ext-tabs-row" }, tabsEl, saveInlineBtn);

    const headerEl = el(
      "div",
      { className: "hb-ext-header" },
      el("div", { className: "hb-ext-header-row" }, searchWrap, viewBtn),
      profilesEl,
      tabsRow,
    );

    const bodyEl = el("div", {
      className: "hb-ext-body",
      id: "hb-ext-tabpanel",
      dataset: { view: this.settings.extensionsViewMode },
      attrs: {
        role: "tabpanel",
        "aria-labelledby": `hb-ext-tab-${this.extensionsFilterTab}`,
      },
    });
    this.extensionsBodyEl = bodyEl;

    const previewEl = el("div", {
      className: "hb-ext-grid-preview",
      attrs: { "aria-live": "polite" },
    });
    this.extensionsPreviewEl = previewEl;

    const manageBtn = el(
      "button",
      {
        className: "hb-ext-footer-btn",
        type: "button",
        title: "Open Chrome Extensions page",
      },
      cloneIcon("puzzle"),
      el("span", { className: "hb-btn-label", text: "Manage All" }),
    );
    manageBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.runExtensionAction(
        { type: "OPEN_EXTENSIONS_PAGE", tab: "extensions" },
        "Could not open extensions page",
        true,
      );
    });

    const shortcutsBtn = el(
      "button",
      {
        className: "hb-ext-footer-btn",
        type: "button",
        title: "Open Chrome Extension Keyboard Shortcuts",
      },
      cloneIcon("shortcuts"),
      el("span", { className: "hb-btn-label", text: "Shortcuts" }),
    );
    shortcutsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.runExtensionAction(
        { type: "OPEN_EXTENSIONS_PAGE", tab: "shortcuts" },
        "Could not open keyboard shortcuts",
        true,
      );
    });

    const footerEl = el("div", { className: "hb-ext-footer" }, manageBtn, shortcutsBtn);

    shell.appendChild(headerEl);
    shell.appendChild(bodyEl);
    shell.appendChild(previewEl);
    shell.appendChild(footerEl);

    this.syncExtensionsPanelControlsAndBody();
  }

  private renderExtensionsProfiles(): void {
    const profilesEl = this.extensionsProfilesEl;
    const inlineSaveBtn = this.extensionsSaveInlineBtn;
    const data = this.extensionsCache;
    if (!profilesEl || !data?.permissionGranted) return;

    const activeEl = this.shadow.activeElement;
    const focusedProfileId =
      activeEl instanceof HTMLElement && profilesEl.contains(activeEl)
        ? (activeEl.dataset.profileId ?? null)
        : null;

    const profiles = data.extensionProfiles;
    clearNode(profilesEl);

    if (profiles.length === 0) {
      profilesEl.hidden = true;
      if (inlineSaveBtn) inlineSaveBtn.hidden = false;
      return;
    }

    profilesEl.hidden = false;
    if (inlineSaveBtn) inlineSaveBtn.hidden = true;

    const track = el("div", { className: "hb-ext-profiles-track" });
    let restoreChip: HTMLElement | null = null;
    for (const profile of profiles) {
      const isActive = data.activeExtensionProfileId === profile.id;
      const modeLabel = profile.mode === "additive" ? "additive" : "exact";
      const chip = el(
        "button",
        {
          className: "hb-ext-profile-chip",
          type: "button",
          title: `${profile.name} (${profile.extensionIds.length} extensions, ${modeLabel}) · Click to apply · Right-click for options`,
          dataset: { profileId: profile.id },
          attrs: { "aria-pressed": String(isActive) },
        },
        isActive
          ? el("span", { className: "hb-ext-profile-dot", attrs: { "aria-hidden": "true" } })
          : null,
        el("span", { className: "hb-pill-label", text: profile.name }),
      );
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.applyExtensionProfile(profile);
      });
      chip.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        let x = e.clientX;
        let y = e.clientY;
        if (x === 0 && y === 0) {
          const rect = chip.getBoundingClientRect();
          x = rect.left;
          y = rect.bottom + 4;
        }
        this.openProfileContextMenu(profile, x, y, chip);
      });
      if (focusedProfileId && profile.id === focusedProfileId) {
        restoreChip = chip;
      }
      track.appendChild(chip);
    }

    const saveBtn = el(
      "button",
      {
        className: "hb-ext-profile-save-btn",
        type: "button",
        title: "Save currently enabled extensions as a new profile",
      },
      el("span", { className: "hb-pill-label", text: "+ Save" }),
    );
    saveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openSaveProfileDialog({ mode: "create" }, saveBtn);
    });

    profilesEl.appendChild(track);
    profilesEl.appendChild(saveBtn);

    if (restoreChip && this.isFocusableTarget(restoreChip)) {
      restoreChip.focus({ preventScroll: true });
    }
  }

  private async applyExtensionProfile(profile: ExtensionProfile): Promise<void> {
    try {
      const res = await sendBg<ApplyExtensionProfileResult>({
        type: "APPLY_EXTENSION_PROFILE",
        profileId: profile.id,
      });
      await this.refreshExtensionsStateInPlace();
      if (res.changedCount > 0 && res.undoId) {
        const undoId = res.undoId;
        const parts: string[] = [];
        if (res.enabledCount > 0) parts.push(`${res.enabledCount} on`);
        if (res.disabledCount > 0) parts.push(`${res.disabledCount} off`);
        const summary = parts.length > 0 ? ` (${parts.join(", ")})` : "";
        this.showToast(
          `Applied "${res.profileName}"${summary}`,
          {
            label: "Undo",
            onClick: () => void this.undoExtensionProfile(undoId),
          },
          5000,
          true,
        );
      } else {
        this.showToast(`"${res.profileName}" already active`, undefined, 2400, true);
      }
    } catch (err) {
      this.showToast(
        err instanceof Error ? err.message : `Could not apply profile "${profile.name}"`,
        undefined,
        3600,
        true,
      );
    }
  }

  private async undoExtensionProfile(undoId: string): Promise<void> {
    try {
      const res = await sendBg<UndoExtensionProfileResult>({
        type: "UNDO_EXTENSION_PROFILE",
        undoId,
      });
      if (!res.ok || res.expired) {
        this.showToast("Undo expired", undefined, 2400, true);
      } else {
        await this.refreshExtensionsStateInPlace();
        const extWord = res.restoredCount === 1 ? "extension" : "extensions";
        this.showToast(`Restored ${res.restoredCount} ${extWord}`, undefined, 2400, true);
      }
    } catch (err) {
      this.showToast(
        err instanceof Error ? err.message : "Could not undo profile switch",
        undefined,
        3200,
        true,
      );
    }
  }

  private openProfileContextMenu(
    profile: ExtensionProfile,
    clientX: number,
    clientY: number,
    returnFocusEl?: HTMLElement | null,
  ): void {
    this.closeContextMenu();
    const actions: ContextMenuAction[] = [
      {
        label: "Apply Profile",
        run: () => void this.applyExtensionProfile(profile),
      },
      {
        label: "Update with Current Active",
        run: () => void this.updateProfileWithCurrentActive(profile),
      },
      {
        label: "Rename…",
        run: () => this.openSaveProfileDialog({ mode: "rename", profile }, returnFocusEl),
      },
      { label: "", sep: true },
      {
        label: "Delete Profile",
        danger: true,
        run: () => void this.deleteExtensionProfile(profile),
      },
    ];
    this.renderContextMenu(actions, clientX, clientY, `${profile.name} profile`, returnFocusEl);
  }

  private async updateProfileWithCurrentActive(profile: ExtensionProfile): Promise<void> {
    try {
      const res = await sendBg<{
        ok: true;
        profile: ExtensionProfile;
        extensionProfiles: ExtensionProfile[];
      }>({
        type: "SAVE_EXTENSION_PROFILE",
        profile: {
          id: profile.id,
          name: profile.name,
          icon: profile.icon,
          mode: profile.mode,
          captureCurrentEnabled: true,
        },
      });
      if (this.extensionsCache) {
        this.extensionsCache.extensionProfiles = res.extensionProfiles;
      }
      this.renderExtensionsProfiles();
      this.showToast(
        `Updated "${res.profile.name}" (${res.profile.extensionIds.length} active)`,
        undefined,
        2600,
        true,
      );
    } catch (err) {
      this.showToast(
        err instanceof Error ? err.message : "Could not update profile",
        undefined,
        3200,
        true,
      );
    }
  }

  private async deleteExtensionProfile(profile: ExtensionProfile): Promise<void> {
    try {
      const res = await sendBg<{
        ok: true;
        profileId: string;
        extensionProfiles: ExtensionProfile[];
        activeExtensionProfileId: string | null;
      }>({
        type: "DELETE_EXTENSION_PROFILE",
        profileId: profile.id,
      });
      if (this.extensionsCache) {
        this.extensionsCache.extensionProfiles = res.extensionProfiles;
        this.extensionsCache.activeExtensionProfileId = res.activeExtensionProfileId;
      }
      this.renderExtensionsProfiles();
      this.showToast(`Deleted profile "${profile.name}"`, undefined, 2400, true);
    } catch (err) {
      this.showToast(
        err instanceof Error ? err.message : "Could not delete profile",
        undefined,
        3200,
        true,
      );
    }
  }

  private openSaveProfileDialog(
    opts: { mode: "create" } | { mode: "rename"; profile: ExtensionProfile },
    returnFocusEl?: HTMLElement | null,
  ): void {
    this.prepareDialogFocus(true);
    if (returnFocusEl && this.isFocusableTarget(returnFocusEl)) {
      this.prevFocusEl = returnFocusEl;
    }
    clearNode(this.dialogEl);

    const isRename = opts.mode === "rename";
    const headingId = "hb-profile-dialog-heading";
    const nameInputId = "hb-profile-name";
    const modeSelectId = "hb-profile-mode";
    this.dialogEl.setAttribute("aria-labelledby", headingId);

    const activeCount = (this.extensionsCache?.items ?? []).filter(
      (ext) => ext.enabled && !ext.isSelf,
    ).length;

    const nameInput = el("input", {
      id: nameInputId,
      type: "text",
      attrs: {
        maxlength: "48",
        placeholder: "e.g., Focus, Dev, Reading",
        required: "",
      },
    });
    nameInput.value = isRename ? opts.profile.name : "";

    const modeSelect = el(
      "select",
      { id: modeSelectId },
      el("option", {
        text: "Exact — disable all other extensions",
        attrs: { value: "exact" },
      }),
      el("option", {
        text: "Additive — enable these, keep others on",
        attrs: { value: "additive" },
      }),
    );
    modeSelect.value = isRename ? opts.profile.mode : "exact";

    const errorEl = el("div", {
      className: "hb-dialog-error",
      attrs: { role: "alert", hidden: "" },
    });

    const form = el(
      "form",
      {},
      el("h2", {
        className: "hb-dialog-title",
        id: headingId,
        text: isRename ? "Rename Extension Profile" : "Save Extension Profile",
      }),
      el("p", {
        className: "hb-dialog-body",
        text: isRename
          ? `Update the name or switch behavior for "${opts.profile.name}".`
          : `Capture your currently enabled extensions (${activeCount} active) as a 1-click profile.`,
      }),
      el(
        "div",
        { className: "hb-field" },
        el("label", { text: "Profile name", attrs: { for: nameInputId } }),
        nameInput,
      ),
      el(
        "div",
        { className: "hb-field" },
        el("label", { text: "Switch mode", attrs: { for: modeSelectId } }),
        modeSelect,
      ),
      errorEl,
      el(
        "div",
        { className: "hb-dialog-actions" },
        el(
          "button",
          {
            className: "hb-btn",
            type: "button",
            on: { click: () => this.dialogEl.close() },
          },
          el("span", { className: "hb-btn-label", text: "Cancel" }),
        ),
        el(
          "button",
          {
            className: "hb-btn hb-btn-primary",
            type: "submit",
          },
          el("span", {
            className: "hb-btn-label",
            text: isRename ? "Save Changes" : "Save Profile",
          }),
        ),
      ),
    );

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      errorEl.textContent = "";
      const name = nameInput.value.trim();
      if (!name) return;
      const mode: ExtensionProfileMode = modeSelect.value === "additive" ? "additive" : "exact";

      try {
        const res = await sendBg<{
          ok: true;
          profile: ExtensionProfile;
          extensionProfiles: ExtensionProfile[];
        }>({
          type: "SAVE_EXTENSION_PROFILE",
          profile: isRename
            ? {
                id: opts.profile.id,
                name,
                icon: opts.profile.icon,
                mode,
                extensionIds: opts.profile.extensionIds,
              }
            : {
                name,
                icon: "layers",
                mode,
                captureCurrentEnabled: true,
              },
        });
        this.dialogEl.close();
        if (this.extensionsCache) {
          this.extensionsCache.extensionProfiles = res.extensionProfiles;
          if (!isRename) {
            this.extensionsCache.activeExtensionProfileId = res.profile.id;
          }
        }
        this.renderExtensionsProfiles();
        this.showToast(
          isRename ? `Renamed to "${res.profile.name}"` : `Saved profile "${res.profile.name}"`,
          undefined,
          2600,
          true,
        );
      } catch (err) {
        errorEl.textContent = err instanceof Error ? err.message : "Could not save profile";
        errorEl.hidden = false;
      }
    });

    this.ensureHostConnected();
    this.dialogEl.appendChild(form);
    this.hooks.onLockChange("modal", true);
    this.dialogEl.showModal();
    nameInput.focus();
    if (isActiveElementInShadow(nameInput)) {
      nameInput.select();
    }
  }

  private syncExtensionsPanelControlsAndBody(): void {
    if (!this.extensionsCache?.permissionGranted || !this.extensionsBodyEl) return;

    if (!this.settings.extensionsShowDisabled && this.extensionsFilterTab === "disabled") {
      this.extensionsFilterTab = "all";
    }

    if (this.extensionsViewBtn) {
      const isGrid = this.settings.extensionsViewMode === "grid";
      clearNode(this.extensionsViewBtn);
      this.extensionsViewBtn.appendChild(cloneIcon(isGrid ? "listView" : "gridView"));
      const label = isGrid ? "Switch to list view" : "Switch to grid view";
      this.extensionsViewBtn.title = label;
      this.extensionsViewBtn.setAttribute("aria-label", label);
    }

    if (this.extensionsPanelEl) {
      this.extensionsPanelEl.dataset.view = this.settings.extensionsViewMode;
    }
    this.extensionsBodyEl.dataset.view = this.settings.extensionsViewMode;
    if (this.extensionsPreviewEl) {
      this.extensionsPreviewEl.hidden = this.settings.extensionsViewMode !== "grid";
    }

    this.renderExtensionsProfiles();
    this.renderExtensionsBodyAndCounts();
  }

  private getFilteredSortedExtensions(): {
    allCount: number;
    enabledCount: number;
    disabledCount: number;
    visible: InstalledExtensionInfo[];
  } {
    const rawItems = this.extensionsCache?.items ?? [];
    const baseItems = this.settings.extensionsShowDisabled
      ? rawItems
      : rawItems.filter((ext) => ext.enabled);

    let enabledCount = 0;
    let disabledCount = 0;
    for (const ext of baseItems) {
      if (ext.enabled) enabledCount++;
      else disabledCount++;
    }
    const allCount = baseItems.length;

    const queryTokens = this.extensionsFilterQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0);

    const visible = baseItems.filter((ext) => {
      if (this.extensionsFilterTab === "enabled" && !ext.enabled) return false;
      if (this.extensionsFilterTab === "disabled" && ext.enabled) return false;
      if (queryTokens.length === 0) return true;
      const haystack =
        `${ext.name} ${ext.shortName} ${ext.description} ${ext.id} ${ext.shortcut ?? ""}`.toLowerCase();
      for (const tok of queryTokens) {
        if (!haystack.includes(tok)) return false;
      }
      return true;
    });

    visible.sort((a, b) => {
      if (this.settings.extensionsSortMode === "enabled-first" && a.enabled !== b.enabled) {
        return a.enabled ? -1 : 1;
      }
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });

    return { allCount, enabledCount, disabledCount, visible };
  }

  private renderExtensionsTabs(
    allCount: number,
    enabledCount: number,
    disabledCount: number,
  ): void {
    const tabsEl = this.extensionsTabsEl;
    if (!tabsEl) return;

    const activeTabFocused =
      this.shadow.activeElement instanceof HTMLElement &&
      tabsEl.contains(this.shadow.activeElement);
    clearNode(tabsEl);

    const defs: Array<{ id: "all" | "enabled" | "disabled"; label: string; count: number }> = [
      { id: "all", label: "All", count: allCount },
      { id: "enabled", label: "Enabled", count: enabledCount },
    ];
    if (this.settings.extensionsShowDisabled) {
      defs.push({ id: "disabled", label: "Disabled", count: disabledCount });
    }

    for (const def of defs) {
      const selected = this.extensionsFilterTab === def.id;
      const btn = el(
        "button",
        {
          className: "hb-ext-tab",
          id: `hb-ext-tab-${def.id}`,
          type: "button",
          dataset: { tab: def.id },
          attrs: {
            role: "tab",
            "aria-selected": String(selected),
            "aria-controls": "hb-ext-tabpanel",
            tabindex: selected ? "0" : "-1",
          },
        },
        el("span", { className: "hb-btn-label", text: def.label }),
        el("span", { className: "hb-ext-tab-count", text: String(def.count) }),
      );
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.extensionsFilterTab === def.id) return;
        this.extensionsFilterTab = def.id;
        this.renderExtensionsBodyAndCounts();
      });
      btn.addEventListener("keydown", (e) => {
        if (
          e.key !== "ArrowLeft" &&
          e.key !== "ArrowRight" &&
          e.key !== "Home" &&
          e.key !== "End"
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const curIdx = defs.findIndex((d) => d.id === def.id);
        let nextIdx = curIdx;
        if (e.key === "ArrowRight") nextIdx = (curIdx + 1) % defs.length;
        else if (e.key === "ArrowLeft") nextIdx = (curIdx - 1 + defs.length) % defs.length;
        else if (e.key === "Home") nextIdx = 0;
        else if (e.key === "End") nextIdx = defs.length - 1;
        const nextDef = defs[nextIdx];
        if (!nextDef) return;
        this.extensionsFilterTab = nextDef.id;
        this.renderExtensionsBodyAndCounts();
        const nextBtn = tabsEl.querySelector<HTMLButtonElement>(
          `.hb-ext-tab[data-tab="${nextDef.id}"]`,
        );
        nextBtn?.focus();
      });
      tabsEl.appendChild(btn);
      if (selected && activeTabFocused) {
        btn.focus({ preventScroll: true });
      }
    }
    this.extensionsBodyEl?.setAttribute(
      "aria-labelledby",
      `hb-ext-tab-${this.extensionsFilterTab}`,
    );
  }

  private updateExtensionsGridPreview(
    ext: InstalledExtensionInfo | null,
    totalCount: number,
  ): void {
    const previewEl = this.extensionsPreviewEl;
    if (!previewEl || previewEl.hidden) return;
    clearNode(previewEl);

    if (!ext) {
      previewEl.appendChild(
        el(
          "div",
          { className: "hb-ext-preview-top" },
          el("span", {
            className: "hb-ext-preview-name",
            text: totalCount === 1 ? "1 extension" : `${totalCount} extensions`,
          }),
        ),
      );
      previewEl.appendChild(
        el("div", {
          className: "hb-ext-preview-hint",
          text: "Hover a tile · Right-click: menu",
        }),
      );
      return;
    }

    this.extensionsPreviewId = ext.id;
    const statusLabel = ext.enabled ? "Enabled" : "Disabled";
    const versionPart = ext.version ? `v${ext.version} · ` : "";
    const metaText = `${versionPart}${statusLabel}`;
    const hintText = `${this.getExtensionClickHint(ext)} · Right-click: menu`;

    previewEl.appendChild(
      el(
        "div",
        { className: "hb-ext-preview-top" },
        el("span", { className: "hb-ext-preview-name", text: ext.name }),
        ext.shortcut
          ? el(
              "kbd",
              { className: "hb-kbd hb-kbd-sm" },
              el("span", {
                className: "hb-kbd-label",
                text: formatShortcutChord(ext.shortcut, { style: "badge" }),
              }),
            )
          : null,
        el("span", { className: "hb-ext-preview-meta", text: metaText }),
      ),
    );
    previewEl.appendChild(el("div", { className: "hb-ext-preview-hint", text: hintText }));
  }

  private renderExtensionsBodyAndCounts(): void {
    const bodyEl = this.extensionsBodyEl;
    if (!bodyEl || !this.extensionsCache?.permissionGranted) return;

    // Preserve scroll position and focused control across in-place re-renders
    const prevScrollTop = bodyEl.scrollTop;
    const active = this.shadow.activeElement;
    let restoreId: string | null = null;
    let restoreRole: "main" | "kbd" | "pin" | "opt" | "switch" | "tile" | "tile-pin" | null = null;
    if (active instanceof HTMLElement && bodyEl.contains(active)) {
      const container = active.closest<HTMLElement>("[data-id]");
      restoreId = container?.dataset.id ?? null;
      if (active.classList.contains("hb-ext-row-main")) restoreRole = "main";
      else if (active.classList.contains("hb-ext-kbd-btn")) restoreRole = "kbd";
      else if (active.classList.contains("hb-ext-pin-btn")) restoreRole = "pin";
      else if (active.classList.contains("hb-ext-opt-btn")) restoreRole = "opt";
      else if (active.classList.contains("hb-ext-switch")) restoreRole = "switch";
      else if (active.classList.contains("hb-ext-tile")) restoreRole = "tile";
      else if (active.classList.contains("hb-ext-tile-pin")) restoreRole = "tile-pin";
    }

    const { allCount, enabledCount, disabledCount, visible } = this.getFilteredSortedExtensions();
    this.renderExtensionsTabs(allCount, enabledCount, disabledCount);

    clearNode(bodyEl);
    const isGrid = this.settings.extensionsViewMode === "grid";
    const query = this.extensionsFilterQuery.trim();

    if (visible.length === 0) {
      const emptyMsg = query
        ? "No matching extensions"
        : this.extensionsFilterTab === "disabled"
          ? "No disabled extensions"
          : this.extensionsFilterTab === "enabled"
            ? "No enabled extensions"
            : "No extensions found";
      bodyEl.appendChild(el("div", { className: "hb-ext-empty", text: emptyMsg }));
      if (isGrid) {
        this.updateExtensionsGridPreview(null, 0);
      }
      return;
    }

    // Partition visible extensions into Pinned (ordered by pinnedExtensionIds) and All Extensions
    const pinnedOrder = new Map<string, number>();
    const pinnedIds = this.extensionsCache.pinnedExtensionIds;
    for (let i = 0; i < pinnedIds.length; i++) {
      const id = pinnedIds[i];
      if (id) pinnedOrder.set(id, i);
    }

    const pinnedVisible: InstalledExtensionInfo[] = [];
    const unpinnedVisible: InstalledExtensionInfo[] = [];
    for (const ext of visible) {
      if (!ext.isSelf && pinnedOrder.has(ext.id)) {
        pinnedVisible.push(ext);
      } else {
        unpinnedVisible.push(ext);
      }
    }
    pinnedVisible.sort((a, b) => (pinnedOrder.get(a.id) ?? 0) - (pinnedOrder.get(b.id) ?? 0));

    const appendSection = (
      frag: DocumentFragment,
      items: InstalledExtensionInfo[],
      heading?: string,
    ) => {
      if (heading) {
        frag.appendChild(
          el(
            "div",
            { className: "hb-ext-section-head", attrs: { role: "presentation" } },
            el("span", { className: "hb-ext-section-title", text: heading }),
            el("span", { className: "hb-ext-section-count", text: String(items.length) }),
          ),
        );
      }
      for (const ext of items) {
        frag.appendChild(
          isGrid
            ? this.createExtensionTileEl(ext, query, visible.length)
            : this.createExtensionRowEl(ext, query),
        );
      }
    };

    const frag = document.createDocumentFragment();
    if (pinnedVisible.length > 0) {
      appendSection(frag, pinnedVisible, "Pinned");
      if (unpinnedVisible.length > 0) {
        appendSection(frag, unpinnedVisible, "All Extensions");
      }
    } else {
      appendSection(frag, visible);
    }

    bodyEl.appendChild(frag);
    bodyEl.scrollTop = prevScrollTop;

    if (isGrid) {
      const ordered = pinnedVisible.length > 0 ? [...pinnedVisible, ...unpinnedVisible] : visible;
      const previewExt =
        (this.extensionsPreviewId
          ? ordered.find((e) => e.id === this.extensionsPreviewId)
          : null) ??
        ordered[0] ??
        null;
      this.updateExtensionsGridPreview(previewExt, ordered.length);
    }

    if (restoreId && restoreRole) {
      let target: HTMLElement | null = null;
      const selectorMap: Record<NonNullable<typeof restoreRole>, string> = {
        main: ".hb-ext-row-main",
        kbd: ".hb-ext-kbd-btn",
        pin: ".hb-ext-pin-btn",
        opt: ".hb-ext-opt-btn",
        switch: ".hb-ext-switch",
        tile: ".hb-ext-tile",
        "tile-pin": ".hb-ext-tile-pin",
      };
      for (const candidate of bodyEl.querySelectorAll<HTMLElement>(
        ".hb-ext-row[data-id], .hb-ext-tile-cell[data-id]",
      )) {
        if (candidate.dataset.id !== restoreId) continue;
        target = candidate.querySelector<HTMLElement>(selectorMap[restoreRole]);
        break;
      }
      if (this.isFocusableTarget(target)) {
        target.focus({ preventScroll: true });
      }
    }
  }

  private createExtensionRowEl(ext: InstalledExtensionInfo, query: string): HTMLElement {
    const locked = !ext.mayDisable || ext.isSelf;
    const canToggle = !locked && (ext.enabled || ext.mayEnable);
    const isPending = this.extensionsPendingToggleIds.has(ext.id);
    const isPinned = Boolean(ext.pinned && !ext.isSelf);

    const nameEl = el("span", { className: "hb-ext-name" });
    appendQueryHighlightedText(nameEl, ext.name, query, "hb-match");

    const nameLine = el(
      "div",
      { className: "hb-ext-name-line" },
      nameEl,
      ext.version
        ? el(
            "span",
            { className: "hb-ext-version" },
            el("span", { className: "hb-badge-label", text: `v${ext.version}` }),
          )
        : null,
    );

    const badgeEl = ext.isSelf
      ? el(
          "span",
          {
            className: "hb-ext-badge",
            dataset: { kind: "self" },
          },
          el("span", { className: "hb-badge-label", text: "This extension" }),
        )
      : !ext.mayDisable
        ? el(
            "span",
            {
              className: "hb-ext-badge",
              dataset: { kind: "managed" },
            },
            el("span", { className: "hb-badge-label", text: "Managed" }),
          )
        : null;

    const infoEl = el(
      "div",
      { className: "hb-ext-info" },
      nameLine,
      badgeEl ? el("div", { className: "hb-ext-badges" }, badgeEl) : null,
    );

    const rowTooltip = ext.description
      ? `${ext.name}${ext.version ? ` v${ext.version}` : ""}\n${ext.description}`
      : `${ext.name}${ext.version ? ` v${ext.version}` : ""}`;

    // Strict WAI-ARIA 1.2: clickable main area is a sibling <button> to .hb-ext-row-actions (ZERO nested buttons!)
    const mainBtn = el(
      "button",
      {
        className: "hb-ext-row-main",
        type: "button",
        title: rowTooltip,
        attrs: {
          "aria-label": `${ext.name} (${ext.enabled ? "Enabled" : "Disabled"}${!ext.mayDisable ? ", managed" : ""}). ${this.getExtensionClickHint(ext)}`,
        },
      },
      createExtensionIconCanvas(ext),
      infoEl,
    );
    mainBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.handleExtensionSmartClick(ext, { source: "drawer-list", anchorEl: mainBtn });
    });

    let kbdBtn: HTMLButtonElement | null = null;
    if (ext.shortcut && !ext.isSelf) {
      const badgeLabel = formatShortcutChord(ext.shortcut, { style: "badge" });
      const spoken = formatShortcutChord(ext.shortcut, { style: "aria" });
      kbdBtn = el(
        "button",
        {
          className: "hb-ext-kbd-btn",
          type: "button",
          title: `Shortcut: ${formatShortcutChord(ext.shortcut, { style: "full" })} (click to edit)`,
          attrs: { "aria-label": `Edit shortcut ${spoken} for ${ext.name}` },
        },
        el(
          "kbd",
          { className: "hb-kbd" },
          el("span", { className: "hb-kbd-label", text: badgeLabel }),
        ),
      );
      kbdBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.runExtensionAction(
          { type: "OPEN_OPTIONS_SECTION", hash: "#extensions-pinned" },
          "Could not open shortcut settings",
          true,
        );
      });
    }

    let pinBtn: HTMLButtonElement | null = null;
    if (!ext.isSelf) {
      const pinLabel = isPinned
        ? `Unpin ${ext.name} from favorites`
        : `Pin ${ext.name} to favorites`;
      pinBtn = el(
        "button",
        {
          className: "hb-ext-pin-btn",
          type: "button",
          title: isPinned ? `Unpin ${ext.shortName}` : `Pin ${ext.shortName} to favorites`,
          attrs: {
            "aria-pressed": String(isPinned),
            "aria-label": pinLabel,
          },
        },
        cloneIcon(isPinned ? "starFilled" : "starOutline"),
      );
      pinBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.togglePinExtension(ext);
      });
    }

    let optBtn: HTMLButtonElement | null = null;
    if (ext.hasOptions) {
      optBtn = el(
        "button",
        {
          className: "hb-ext-opt-btn",
          type: "button",
          title: `Options for ${ext.shortName}`,
          attrs: { "aria-label": `Options for ${ext.name}` },
        },
        cloneIcon("settings"),
      );
      optBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.runExtensionAction(
          { type: "OPEN_EXTENSION_OPTIONS", id: ext.id },
          "Could not open extension options",
          true,
        );
      });
    }

    const switchAttrs: Record<string, string> = {
      role: "switch",
      "aria-checked": String(ext.enabled),
      "aria-label": `${ext.enabled ? "Disable" : "Enable"} ${ext.name}`,
    };
    if (!canToggle) {
      switchAttrs.disabled = "";
    } else if (isPending) {
      switchAttrs["aria-disabled"] = "true";
    }
    const switchTitle = ext.isSelf
      ? "Hover Bar cannot disable itself"
      : !ext.mayDisable || (!ext.enabled && !ext.mayEnable)
        ? "Managed by administrator policy"
        : ext.enabled
          ? `Disable ${ext.shortName}`
          : `Enable ${ext.shortName}`;

    const switchBtn = el("button", {
      className: "hb-ext-switch",
      type: "button",
      title: switchTitle,
      attrs: switchAttrs,
      dataset: canToggle && isPending ? { pending: "true" } : undefined,
    });
    switchBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!canToggle || this.extensionsPendingToggleIds.has(ext.id)) return;
      void this.toggleExtensionEnabled(ext);
    });

    const row = el(
      "div",
      {
        className: "hb-ext-row",
        dataset: { id: ext.id, enabled: String(ext.enabled), pinned: String(isPinned) },
      },
      mainBtn,
      el("div", { className: "hb-ext-row-actions" }, kbdBtn, pinBtn, optBtn, switchBtn),
    );

    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      let x = e.clientX;
      let y = e.clientY;
      if (x === 0 && y === 0) {
        const rect = row.getBoundingClientRect();
        x = rect.left + 12;
        y = rect.bottom + 2;
      }
      this.openExtensionContextMenu(ext, x, y, mainBtn);
    });

    return row;
  }

  private createExtensionTileEl(
    ext: InstalledExtensionInfo,
    query: string,
    totalCount: number,
  ): HTMLElement {
    const isPinned = Boolean(ext.pinned && !ext.isSelf);
    const iconWrap = el(
      "span",
      { className: "hb-ext-tile-icon-wrap", attrs: { "aria-hidden": "true" } },
      createExtensionIconCanvas(ext),
      el("span", { className: "hb-ext-status-dot" }),
    );

    const nameSpan = el("span", { className: "hb-ext-tile-name" });
    appendQueryHighlightedText(nameSpan, ext.shortName || ext.name, query, "hb-match");

    const kbdEl = ext.shortcut
      ? el(
          "kbd",
          {
            className: "hb-kbd hb-kbd-tile",
            attrs: { "aria-hidden": "true" },
          },
          el("span", {
            className: "hb-kbd-label",
            text: formatShortcutChord(ext.shortcut, { style: "badge" }),
          }),
        )
      : null;

    const ariaLabel = ext.shortcut
      ? `${ext.name} (${ext.enabled ? "Enabled" : "Disabled"}, shortcut ${formatShortcutChord(ext.shortcut, { style: "aria" })})`
      : `${ext.name} (${ext.enabled ? "Enabled" : "Disabled"})`;

    const tile = el(
      "button",
      {
        className: "hb-ext-tile",
        type: "button",
        dataset: { id: ext.id, enabled: String(ext.enabled) },
        attrs: { "aria-label": ariaLabel },
      },
      iconWrap,
      nameSpan,
      kbdEl,
    );

    const showPreview = () => this.updateExtensionsGridPreview(ext, totalCount);
    tile.addEventListener("pointerenter", showPreview);
    tile.addEventListener("focus", showPreview);

    tile.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.handleExtensionSmartClick(ext, { source: "drawer-grid", anchorEl: tile });
    });

    tile.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      let x = e.clientX;
      let y = e.clientY;
      if (x === 0 && y === 0) {
        const rect = tile.getBoundingClientRect();
        x = rect.left + 8;
        y = rect.bottom + 2;
      }
      this.openExtensionContextMenu(ext, x, y, tile);
    });

    let tilePinBtn: HTMLButtonElement | null = null;
    if (!ext.isSelf) {
      tilePinBtn = el(
        "button",
        {
          className: "hb-ext-tile-pin",
          type: "button",
          title: isPinned ? `Unpin ${ext.shortName}` : `Pin ${ext.shortName} to favorites`,
          attrs: {
            "aria-pressed": String(isPinned),
            "aria-label": isPinned
              ? `Unpin ${ext.name} from favorites`
              : `Pin ${ext.name} to favorites`,
          },
        },
        cloneIcon(isPinned ? "starFilled" : "starOutline"),
      );
      tilePinBtn.addEventListener("pointerenter", showPreview);
      tilePinBtn.addEventListener("focus", showPreview);
      tilePinBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.togglePinExtension(ext);
      });
    }

    // Strict WAI-ARIA 1.2: sibling .hb-ext-tile and .hb-ext-tile-pin inside .hb-ext-tile-cell (ZERO nested buttons!)
    return el(
      "div",
      {
        className: "hb-ext-tile-cell",
        dataset: { id: ext.id, enabled: String(ext.enabled), pinned: String(isPinned) },
      },
      tile,
      tilePinBtn,
    );
  }

  private async togglePinExtension(ext: InstalledExtensionInfo): Promise<void> {
    if (ext.isSelf || !this.extensionsCache) return;
    const prevPinnedIds = [...this.extensionsCache.pinnedExtensionIds];
    const wasPinned = prevPinnedIds.includes(ext.id);
    const optimisticIds = wasPinned
      ? prevPinnedIds.filter((id) => id !== ext.id)
      : [...prevPinnedIds, ext.id];

    this.extensionsCache.pinnedExtensionIds = optimisticIds;
    ext.pinned = !wasPinned;
    this.lastPinnedStripKey = "";
    if (this.extensionsPanelEl) {
      this.renderExtensionsBodyAndCounts();
    }
    if (this.isOpen) {
      this.scheduleLayout(true);
    }

    try {
      const res = await sendBg<{
        ok: true;
        id: string;
        pinned: boolean;
        pinnedExtensionIds: string[];
      }>({
        type: "TOGGLE_PIN_EXTENSION",
        id: ext.id,
        pinned: !wasPinned,
      });
      if (this.extensionsCache) {
        const pinnedSet = new Set(res.pinnedExtensionIds);
        this.extensionsCache.pinnedExtensionIds = res.pinnedExtensionIds;
        for (const item of this.extensionsCache.items) {
          item.pinned = !item.isSelf && pinnedSet.has(item.id);
        }
      }
      this.lastPinnedStripKey = "";
      if (this.extensionsPanelEl) {
        this.renderExtensionsBodyAndCounts();
      }
      if (this.isOpen) {
        this.scheduleLayout(true);
      }
    } catch (err) {
      if (this.extensionsCache) {
        const prevSet = new Set(prevPinnedIds);
        this.extensionsCache.pinnedExtensionIds = prevPinnedIds;
        for (const item of this.extensionsCache.items) {
          item.pinned = !item.isSelf && prevSet.has(item.id);
        }
      }
      this.lastPinnedStripKey = "";
      if (this.extensionsPanelEl) {
        this.renderExtensionsBodyAndCounts();
      }
      if (this.isOpen) {
        this.scheduleLayout(true);
      }
      this.showToast(
        err instanceof Error ? err.message : "Could not update favorite pin",
        undefined,
        3200,
        true,
      );
    }
  }

  private async handleExtensionSmartClick(
    ext: InstalledExtensionInfo,
    _opts: { source: "bar-pill" | "drawer-list" | "drawer-grid"; anchorEl?: HTMLElement },
  ): Promise<void> {
    const locked = !ext.mayDisable || ext.isSelf || (!ext.enabled && !ext.mayEnable);
    const mode = this.settings.extensionClickAction;

    if (mode === "options") {
      if (ext.hasOptions) {
        await this.runExtensionAction(
          { type: "OPEN_EXTENSION_OPTIONS", id: ext.id },
          "Could not open extension options",
          true,
        );
      } else {
        await this.runExtensionAction(
          { type: "OPEN_EXTENSION_DETAILS", id: ext.id },
          "Could not open extension details",
          true,
        );
      }
      return;
    }

    if (mode === "toggle") {
      if (!locked) {
        await this.toggleExtensionEnabled(ext);
      } else if (ext.hasOptions) {
        await this.runExtensionAction(
          { type: "OPEN_EXTENSION_OPTIONS", id: ext.id },
          "Could not open extension options",
          true,
        );
      } else {
        await this.runExtensionAction(
          { type: "OPEN_EXTENSION_DETAILS", id: ext.id },
          "Could not open extension details",
          true,
        );
      }
      return;
    }

    // "smart" mode (default)
    if (ext.shortcut) {
      if (!ext.enabled) {
        if (!locked) {
          this.showToast(
            `"${ext.shortName}" is disabled`,
            {
              label: "Enable",
              onClick: () => void this.toggleExtensionEnabled(ext),
            },
            4500,
            true,
          );
        } else {
          this.showToast(`"${ext.shortName}" is disabled by policy`, undefined, 3000, true);
        }
        return;
      }
      await this.triggerExtensionShortcutFlow(ext);
      return;
    }

    if (this.settings.nativeBridgeEnabled && !ext.isSelf) {
      if (!ext.enabled) {
        if (!locked) {
          this.showToast(
            `"${ext.shortName}" is disabled`,
            {
              label: "Enable",
              onClick: () => void this.toggleExtensionEnabled(ext),
            },
            4500,
            true,
          );
        } else {
          this.showToast(`"${ext.shortName}" is disabled by policy`, undefined, 3000, true);
        }
        return;
      }
      const outcome = await this.openExtensionPopupFlow(ext);
      if (outcome === "opened" || outcome === "handled") {
        return;
      }
    }

    if (ext.hasOptions) {
      await this.runExtensionAction(
        { type: "OPEN_EXTENSION_OPTIONS", id: ext.id },
        "Could not open extension options",
        true,
      );
      return;
    }

    if (!locked) {
      await this.toggleExtensionEnabled(ext);
    } else {
      await this.runExtensionAction(
        { type: "OPEN_EXTENSION_DETAILS", id: ext.id },
        "Could not open extension details",
        true,
      );
    }
  }

  private async openExtensionPopupFlow(
    ext: InstalledExtensionInfo,
  ): Promise<"opened" | "handled" | "fallback"> {
    try {
      const res = await sendBg<TriggerExtensionShortcutResult>({
        type: "OPEN_EXTENSION_POPUP",
        id: ext.id,
      });
      if (res.triggered) {
        this.hideTooltip(false);
        this.closeExtensionsPanel(false);
        if (!this.isPinned) {
          this.hooks.onRequestHide();
        }
        return "opened";
      }
      if (res.reason === "ui-automation-unsupported" || res.reason === "bridge-disabled") {
        return "fallback";
      }
      if (res.reason === "extension-not-found") {
        if (ext.hasOptions) {
          return "fallback";
        }
        this.showToast(
          `"${ext.shortName}" has no toolbar popup button`,
          {
            label: "Details",
            onClick: () => {
              void this.runExtensionAction(
                { type: "OPEN_EXTENSION_DETAILS", id: ext.id },
                "Could not open extension details",
                true,
              );
            },
          },
          4200,
          true,
        );
        return "handled";
      }
      if (res.reason === "permission-denied" || res.reason === "bridge-unavailable") {
        this.showToast(
          "Native Bridge unavailable — open Bridge setup",
          {
            label: "Setup",
            onClick: () => {
              this.closeExtensionsPanel(false);
              void sendBg({
                type: "OPEN_OPTIONS_SECTION",
                hash: "#extensions-bridge",
              }).catch(() => {});
            },
          },
          5200,
          true,
        );
        return "handled";
      }
      this.showToast(res.error || "Could not open extension popup", undefined, 3600, true);
      return "handled";
    } catch (err) {
      this.showToast(
        err instanceof Error ? err.message : "Could not open extension popup",
        undefined,
        3600,
        true,
      );
      return "handled";
    }
  }

  private async triggerExtensionShortcutFlow(ext: InstalledExtensionInfo): Promise<void> {
    try {
      const res = await sendBg<TriggerExtensionShortcutResult>({
        type: "TRIGGER_EXTENSION_SHORTCUT",
        id: ext.id,
      });
      if (res.triggered) {
        this.hideTooltip(false);
        this.closeExtensionsPanel(false);
        if (!this.isPinned) {
          this.hooks.onRequestHide();
        }
        return;
      }
      const bridgeFallbackReasons = new Set<TriggerExtensionShortcutResult["reason"]>([
        "bridge-disabled",
        "permission-denied",
        "bridge-unavailable",
        "accessibility-denied",
        "wayland-unsupported",
      ]);
      if (bridgeFallbackReasons.has(res.reason)) {
        const formatted = formatShortcutChord(res.chord || ext.shortcut || "", { style: "full" });
        this.showToast(
          `Press ${formatted} — or set up Native Shortcut Bridge`,
          {
            label: "Setup",
            onClick: () => {
              this.closeExtensionsPanel(false);
              void sendBg({
                type: "OPEN_OPTIONS_SECTION",
                hash: "#extensions-bridge",
              }).catch(() => {});
            },
          },
          5200,
          true,
        );
        return;
      }
      this.showToast(res.error || "Could not trigger extension shortcut", undefined, 3600, true);
    } catch (err) {
      this.showToast(
        err instanceof Error ? err.message : "Could not trigger extension shortcut",
        undefined,
        3600,
        true,
      );
    }
  }

  private async toggleExtensionEnabled(ext: InstalledExtensionInfo): Promise<void> {
    if (ext.isSelf || !ext.mayDisable) return;
    const nextEnabled = !ext.enabled;
    if (nextEnabled && !ext.mayEnable) return;
    if (this.extensionsPendingToggleIds.has(ext.id)) return;

    const prevEnabled = ext.enabled;
    this.extensionsPendingToggleIds.add(ext.id);
    ext.enabled = nextEnabled;
    this.lastPinnedStripKey = "";
    if (this.extensionsPanelEl) {
      this.renderExtensionsBodyAndCounts();
    }
    if (this.isOpen) {
      this.syncPinnedStripBudget();
    }

    try {
      await sendBg<{ ok: boolean; id: string; enabled: boolean }>({
        type: "SET_EXTENSION_ENABLED",
        id: ext.id,
        enabled: nextEnabled,
      });
    } catch (err) {
      ext.enabled = prevEnabled;
      this.showToast(
        err instanceof Error
          ? err.message
          : `Could not ${nextEnabled ? "enable" : "disable"} ${ext.shortName}`,
      );
    } finally {
      this.extensionsPendingToggleIds.delete(ext.id);
      this.lastPinnedStripKey = "";
      if (this.extensionsPanelEl) {
        this.renderExtensionsBodyAndCounts();
      }
      if (this.isOpen) {
        this.syncPinnedStripBudget();
      }
    }
  }

  private async runExtensionAction(
    req: BgRequest,
    fallbackError: string,
    closeAfter: boolean,
  ): Promise<void> {
    try {
      await sendBg(req);
      if (closeAfter) {
        this.closeExtensionsPanel(false);
        if (!this.isPinned) {
          this.hooks.onRequestHide();
        }
      }
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : fallbackError);
    }
  }

  private openExtensionContextMenu(
    ext: InstalledExtensionInfo,
    clientX: number,
    clientY: number,
    returnFocusEl?: HTMLElement | null,
  ): void {
    this.closeContextMenu();
    const locked = !ext.mayDisable || ext.isSelf;
    const cannotToggle = locked || (!ext.enabled && !ext.mayEnable);
    const isPinned = Boolean(ext.pinned && !ext.isSelf);

    const actions: ContextMenuAction[] = [
      ...(ext.shortcut && !ext.isSelf
        ? [
            {
              label: "Trigger Shortcut",
              icon: "shortcuts" as const,
              shortcut: formatShortcutChord(ext.shortcut, { style: "badge" }),
              disabled: !ext.enabled,
              ...(!ext.enabled
                ? { title: "Enable extension to trigger its shortcut" }
                : { run: () => void this.triggerExtensionShortcutFlow(ext) }),
            },
          ]
        : []),
      ...(!ext.isSelf
        ? [
            {
              label: isPinned ? "Unpin Favorite" : "Pin to Favorites",
              icon: (isPinned ? "starFilled" : "starOutline") as "starFilled" | "starOutline",
              iconActive: isPinned,
              run: () => void this.togglePinExtension(ext),
            },
            {
              label: ext.shortcut ? "Edit Shortcut…" : "Assign Shortcut…",
              icon: "shortcuts" as const,
              run: () =>
                void this.runExtensionAction(
                  { type: "OPEN_OPTIONS_SECTION", hash: "#extensions-pinned" },
                  "Could not open shortcut settings",
                  true,
                ),
            },
            { label: "", sep: true },
          ]
        : []),
      {
        label: ext.enabled ? "Disable" : "Enable",
        disabled: cannotToggle,
        ...(locked
          ? {
              title: ext.isSelf
                ? "Hover Bar cannot disable itself"
                : "Managed by administrator policy",
            }
          : { run: () => void this.toggleExtensionEnabled(ext) }),
      },
      ...(ext.hasOptions
        ? [
            {
              label: "Options…",
              run: () =>
                void this.runExtensionAction(
                  { type: "OPEN_EXTENSION_OPTIONS", id: ext.id },
                  "Could not open extension options",
                  true,
                ),
            },
          ]
        : []),
      {
        label: "Extension Details…",
        run: () =>
          void this.runExtensionAction(
            { type: "OPEN_EXTENSION_DETAILS", id: ext.id },
            "Could not open extension details",
            true,
          ),
      },
      ...(ext.hasHomepage
        ? [
            {
              label: "Homepage / Web Store",
              run: () =>
                void this.runExtensionAction(
                  { type: "OPEN_EXTENSION_HOMEPAGE", id: ext.id },
                  "Could not open extension homepage",
                  true,
                ),
            },
          ]
        : []),
      { label: "", sep: true },
      {
        label: "Copy Extension ID",
        run: () => void this.copyTextSafely(ext.id, "Extension ID copied"),
      },
      {
        label: "Keyboard Shortcuts…",
        run: () =>
          void this.runExtensionAction(
            { type: "OPEN_EXTENSIONS_PAGE", tab: "shortcuts" },
            "Could not open keyboard shortcuts",
            true,
          ),
      },
      { label: "", sep: true },
      {
        label: "Uninstall…",
        danger: true,
        disabled: locked,
        ...(locked
          ? {
              title: ext.isSelf
                ? "Hover Bar cannot uninstall itself"
                : "Managed by administrator policy",
            }
          : {
              run: () =>
                void this.runExtensionAction(
                  { type: "UNINSTALL_EXTENSION", id: ext.id },
                  "Could not uninstall extension",
                  false,
                ),
            }),
      },
    ];

    this.renderContextMenu(actions, clientX, clientY, `${ext.name} actions`, returnFocusEl);
  }

  private handleExtensionsPanelKeyDown(e: KeyboardEvent): void {
    const active = this.shadow.activeElement;
    if (!(active instanceof HTMLElement)) return;

    // Profile chip Shift+F10 / ContextMenu & horizontal arrow navigation
    if (this.extensionsProfilesEl?.contains(active)) {
      if (active.classList.contains("hb-ext-profile-chip")) {
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
          const profileId = active.dataset.profileId;
          const profile = profileId
            ? this.extensionsCache?.extensionProfiles.find((p) => p.id === profileId)
            : undefined;
          if (profile) {
            e.preventDefault();
            e.stopPropagation();
            const rect = active.getBoundingClientRect();
            this.openProfileContextMenu(profile, rect.left, rect.bottom + 4, active);
          }
          return;
        }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          const chips = Array.from(
            this.extensionsProfilesEl.querySelectorAll<HTMLElement>(".hb-ext-profile-chip"),
          );
          const idx = chips.indexOf(active);
          if (idx >= 0 && chips.length > 1) {
            e.preventDefault();
            e.stopPropagation();
            const nextIdx =
              e.key === "ArrowRight"
                ? (idx + 1) % chips.length
                : (idx - 1 + chips.length) % chips.length;
            chips[nextIdx]?.focus();
          }
        }
      }
      return;
    }

    if (!this.extensionsBodyEl?.contains(active)) return;

    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      const container = active.closest<HTMLElement>("[data-id]");
      const id = container?.dataset.id;
      const ext = id ? this.extensionsCache?.items.find((item) => item.id === id) : undefined;
      if (ext && container) {
        e.preventDefault();
        e.stopPropagation();
        const rect = container.getBoundingClientRect();
        this.openExtensionContextMenu(ext, rect.left + 12, rect.bottom + 2, active);
      }
      return;
    }

    if (this.settings.extensionsViewMode === "grid") {
      if (
        e.key !== "ArrowRight" &&
        e.key !== "ArrowLeft" &&
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp"
      ) {
        return;
      }
      const tiles = Array.from(this.extensionsBodyEl.querySelectorAll<HTMLElement>(".hb-ext-tile"));
      const currentTile = active.classList.contains("hb-ext-tile")
        ? active
        : (active.closest(".hb-ext-tile-cell")?.querySelector<HTMLElement>(".hb-ext-tile") ?? null);
      const idx = currentTile ? tiles.indexOf(currentTile) : -1;
      if (idx < 0) return;
      e.preventDefault();
      e.stopPropagation();
      const cols = 4;
      let nextIdx = idx;
      if (e.key === "ArrowRight") nextIdx = Math.min(tiles.length - 1, idx + 1);
      else if (e.key === "ArrowLeft") nextIdx = Math.max(0, idx - 1);
      else if (e.key === "ArrowDown") nextIdx = Math.min(tiles.length - 1, idx + cols);
      else if (e.key === "ArrowUp") {
        if (idx < cols && this.isFocusableTarget(this.extensionsSearchInput)) {
          this.extensionsSearchInput.focus();
          return;
        }
        nextIdx = Math.max(0, idx - cols);
      }
      tiles[nextIdx]?.focus();
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const rows = Array.from(this.extensionsBodyEl.querySelectorAll<HTMLElement>(".hb-ext-row"));
      const currentRow = active.closest<HTMLElement>(".hb-ext-row");
      const idx = currentRow ? rows.indexOf(currentRow) : -1;
      if (idx < 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "ArrowUp" && idx === 0 && this.isFocusableTarget(this.extensionsSearchInput)) {
        this.extensionsSearchInput.focus();
        return;
      }
      const preferredSel = active.classList.contains("hb-ext-switch")
        ? ".hb-ext-switch:not(:disabled)"
        : active.classList.contains("hb-ext-pin-btn")
          ? ".hb-ext-pin-btn"
          : active.classList.contains("hb-ext-opt-btn")
            ? ".hb-ext-opt-btn"
            : active.classList.contains("hb-ext-kbd-btn")
              ? ".hb-ext-kbd-btn"
              : ".hb-ext-row-main";
      const step = e.key === "ArrowDown" ? 1 : -1;
      for (let i = idx + step; i >= 0 && i < rows.length; i += step) {
        const nextRow = rows[i];
        const nextTarget =
          nextRow?.querySelector<HTMLElement>(preferredSel) ??
          nextRow?.querySelector<HTMLElement>(".hb-ext-row-main") ??
          null;
        if (this.isFocusableTarget(nextTarget)) {
          nextTarget.focus();
          return;
        }
      }
    }
  }

  private handlePointerLeaveSurface(e: PointerEvent): void {
    if (this.activeCornerResize !== null) {
      return;
    }
    const related = e.relatedTarget as Node | null;
    if (related && this.shadow.contains(related)) {
      return;
    }
    this.hooks.onBarLeave();
  }

  private handleGlobalPointerDown = (e: Event): void => {
    if (this.activeCornerResize !== null) {
      return;
    }
    if (this.activeDrag !== null && e instanceof PointerEvent && e.buttons === 0) {
      this.endInternalDrag(false);
    }
    // Hot-path fast exit: zero composedPath() allocations when bar & menus are closed!
    if (
      !this.isOpen &&
      this.openMenus.length === 0 &&
      !this.extensionsPanelEl &&
      !this.quickSettingsMenuEl &&
      !this.contextMenuEl &&
      !this.searchMenuEl &&
      this.searchWrap.hidden
    ) {
      return;
    }
    const path = e.composedPath();
    if (path.includes(this.host)) return;
    this.hideTooltip(false);
    if (
      this.openMenus.length > 0 ||
      this.extensionsPanelEl ||
      this.quickSettingsMenuEl ||
      this.contextMenuEl ||
      this.searchMenuEl ||
      !this.searchWrap.hidden
    ) {
      this.closeAllMenus();
      this.closeSearch(false);
    }
    if (this.isOpen && !this.isPinned) {
      this.hooks.onRequestHide();
    }
  };

  private handleEscapeKey(e: KeyboardEvent): void {
    if (!this.isOpen || this.dialogEl.open) return;
    e.preventDefault();
    if (this.activeCornerResize !== null) {
      this.endCornerResize(false);
      return;
    }
    if (this.activeDrag !== null) {
      this.endInternalDrag(false);
      return;
    }
    // WCAG 1.4.13: dismiss visible tooltip on first Escape without closing open menu or bar
    if (
      this.tooltipVisible &&
      this.searchWrap.hidden &&
      !this.contextMenuEl &&
      !this.extensionsPanelEl &&
      !this.quickSettingsMenuEl
    ) {
      this.hideTooltip(false);
      return;
    }
    this.hideTooltip(false);
    if (!this.searchWrap.hidden) {
      this.closeSearch(true);
      return;
    }
    if (this.contextSubMenuEl) {
      const parentBtn = this.contextSubAnchorEl;
      this.closeContextSubMenu();
      if (this.isFocusableTarget(parentBtn)) {
        parentBtn.focus({ preventScroll: true });
      }
      return;
    }
    if (this.contextMenuEl) {
      this.closeContextMenu();
      this.restoreContextFocus();
      return;
    }
    if (this.quickSettingsMenuEl) {
      this.closeQuickSettingsMenu(true);
      return;
    }
    if (this.extensionsPanelEl) {
      if (this.extensionsFilterQuery.length > 0 && this.extensionsSearchInput) {
        this.extensionsFilterQuery = "";
        this.extensionsSearchInput.value = "";
        this.renderExtensionsBodyAndCounts();
        this.extensionsSearchInput.focus({ preventScroll: true });
        return;
      }
      this.closeExtensionsPanel(true);
      return;
    }
    if (this.openMenus.length > 0) {
      // Close ONE level at a time and return focus to its parent folder anchor!
      const top = this.openMenus[this.openMenus.length - 1];
      if (top) {
        this.closeMenusFromLevel(top.level);
        if (top.anchorEl !== this.bar && this.isFocusableTarget(top.anchorEl)) {
          top.anchorEl.focus({ preventScroll: true });
        } else {
          this.restorePreviousFocus();
        }
      }
      return;
    }
    if (!this.isPinned) {
      this.hooks.onRequestHide();
    }
  }

  private handleGlobalAltSlashCapture = (e: KeyboardEvent): void => {
    if (!e.isTrusted) return;
    if (!this.isOpen) return;
    // Pressing "Alt+/" opens inline bookmark search (or focuses extensions search) whenever the bar is open —
    // works both while hovering AND while pinned without ever hijacking bare "/" on GitHub/YouTube/Gmail.
    if (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      (e.key === "/" || e.code === "Slash") &&
      !this.dialogEl.open
    ) {
      e.preventDefault();
      e.stopPropagation();
      if (this.extensionsPanelEl && this.extensionsSearchInput) {
        this.extensionsSearchInput.focus();
        this.extensionsSearchInput.select();
      } else if (this.searchWrap.hidden) {
        this.openSearch();
      } else {
        this.searchInput.focus();
        this.searchInput.select();
      }
    }
  };

  private handleGlobalKeyDown = (e: KeyboardEvent): void => {
    if (!e.isTrusted) return;
    if (!this.isOpen) return;
    if (e.key === "Escape") {
      this.handleEscapeKey(e);
    }
  };

  destroy(): void {
    this.resizeObserver.disconnect();
    this.endCornerResize(false);
    clearSurfaceCanvas(this.metalCanvasEl);
    this.themeMedia.removeEventListener("change", this.handleThemeChange);
    this.reducedMotionMedia.removeEventListener("change", this.handleReducedMotionChange);
    window.removeEventListener("pointerdown", this.handleGlobalPointerDown, { capture: true });
    window.removeEventListener("dragend", this.handleGlobalDragEnd, { capture: true });
    window.removeEventListener("keydown", this.handleGlobalKeyDown, { capture: false });
    window.removeEventListener("keydown", this.handleGlobalAltSlashCapture, { capture: true });
    window.removeEventListener("blur", this.handleWindowBlur);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    this.resetBarSpatialEffects();
    this.hideHoverPill(true);
    this.hideDropLine();
    this.hideTooltip(false);
    this.endInternalDrag(false);
    this.clearExternalDragWatchdog();
    this.clearStarPop();
    this.clearPinAnim();
    this.closeContextMenu();
    this.closeExtensionsPanel(false);
    this.closeQuickSettingsMenu(false);
    if (this.layoutRafId !== null) window.cancelAnimationFrame(this.layoutRafId);
    if (this.scrollOverflowRafId !== null) window.cancelAnimationFrame(this.scrollOverflowRafId);
    if (this.resizeMetalRafId !== null) window.cancelAnimationFrame(this.resizeMetalRafId);
    if (this.hidePopoverTimer !== null) window.clearTimeout(this.hidePopoverTimer);
    if (this.microHoverTimer !== null) window.clearTimeout(this.microHoverTimer);
    if (this.barHoverSwitchTimer !== null) window.clearTimeout(this.barHoverSwitchTimer);
    if (this.submenuHoverTimer !== null) window.clearTimeout(this.submenuHoverTimer);
    if (this.dragHoverFolderTimer !== null) window.clearTimeout(this.dragHoverFolderTimer);
    if (this.dragStartRafId !== null) window.cancelAnimationFrame(this.dragStartRafId);
    if (this.dragEdgeScrollRafId !== null) window.cancelAnimationFrame(this.dragEdgeScrollRafId);
    if (this.dropLineSnapClearRafId !== null)
      window.cancelAnimationFrame(this.dropLineSnapClearRafId);
    if (this.externalDragCloseTimer !== null) window.clearTimeout(this.externalDragCloseTimer);
    if (this.contextSubTimer !== null) window.clearTimeout(this.contextSubTimer);
    if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    if (this.toastLeaveTimer !== null) window.clearTimeout(this.toastLeaveTimer);
    if (this.tooltipTimer !== null) window.clearTimeout(this.tooltipTimer);
    this.host.remove();
  }
}
