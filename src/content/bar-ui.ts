// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

import { isSafeHttpUrl } from "../shared/defaults";
import { clearNode, createMonogramIcon, el, isActiveElementInShadow, svgIcon } from "../shared/dom";
import type {
  BgRequest,
  BookmarkNode,
  InitStatePayload,
  OpenDisposition,
  SearchResultItem,
  Settings,
} from "../shared/types";
import HOVER_BAR_CSS from "./styles.shadow.css";

const HOST_TAG = "hoverbar-root";
const BULK_OPEN_CONFIRM_THRESHOLD = 10;

export interface BarUIHooks {
  onBarEnter: () => void;
  onBarLeave: () => void;
  onLockChange: (reason: string, active: boolean) => void;
  onTogglePin: () => void;
  onMicroHandleHover: () => void;
  onMicroHandlePullDown: () => void;
  onMicroHandleDoubleClick: () => void;
  onRequestHide: () => void;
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

function getClickDisposition(ev: MouseEvent): OpenDisposition {
  const mod = ev.ctrlKey || ev.metaKey;
  if (ev.button === 1) return "background";
  if (mod && ev.shiftKey) return "foreground";
  if (mod) return "background";
  if (ev.shiftKey) return "window";
  return "current";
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
const ICON_TEMPLATES = {
  folder: svgIcon(
    [
      {
        attrs: {
          d: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z",
          fill: "currentColor",
          "fill-opacity": "0.14",
        },
      },
    ],
    15,
  ),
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
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      try {
        ctx.drawImage(bitmap, 0, 0, 32, 32);
      } catch {
        return;
      }
      clearNode(wrap);
      wrap.appendChild(canvas);
    });
  }
  return wrap;
}

interface OpenMenuEntry {
  level: number;
  folderId: string;
  element: HTMLElement;
  anchorEl: HTMLElement;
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
  private workspaceBtn: HTMLButtonElement;
  private itemsEl: HTMLElement;
  private overflowBtn: HTMLButtonElement;
  private searchWrap: HTMLElement;
  private searchInput: HTMLInputElement;
  private searchBtn: HTMLButtonElement;
  private quickBookmarkBtn: HTMLButtonElement;
  private pinBtn: HTMLButtonElement;
  private settingsBtn: HTMLButtonElement;
  private toastEl: HTMLElement;
  private dialogEl: HTMLDialogElement;

  private hooks: BarUIHooks;
  private state: InitStatePayload | null = null;
  private settings: Settings;
  private activeFolderId = "";
  private isOpen = false;
  private isPinned = false;
  private disabledOrSuppressed = false;
  private zoom = 1;
  private stateRevision = 0;
  private stateDirty = false;
  private lastFetchedUrl = "";
  private refreshSeq = 0;
  private searchSeq = 0;
  private lastLayoutWidth = -1;
  private lastAdaptiveMax = "";
  private layoutRafId: number | null = null;
  private hidePopoverTimer: number | null = null;
  private microHoverTimer: number | null = null;
  private submenuHoverTimer: number | null = null;
  private dragHoverFolderTimer: number | null = null;
  private searchTimer: number | null = null;
  private toastTimer: number | null = null;
  private toastRemainingMs = 0;
  private toastStartedAt = 0;

  private nodeById = new Map<string, BookmarkNode>();
  private submenuRowMeta = new WeakMap<HTMLElement, { node: BookmarkNode; nextLevel: number }>();
  private overflowItems: BookmarkNode[] = [];
  private openMenus: OpenMenuEntry[] = [];
  private contextMenuEl: HTMLElement | null = null;
  private searchMenuEl: HTMLElement | null = null;
  private searchResults: SearchResultItem[] = [];
  private searchSelectedIdx = 0;
  private draggedBookmarkId: string | null = null;
  private activeDragOverEl: HTMLElement | null = null;
  private activeDragOverPos: string | null = null;
  private lastMenuPtrX = 0;
  private lastMenuPtrY = 0;
  private prevFocusEl: Element | null = null;
  private resizeObserver: ResizeObserver;
  private themeMedia: MediaQueryList;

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

    // Bubble-phase firewall (SEC-05): never leak shadow keystrokes/input/drag events to host page JS
    const stopBubble = (e: Event) => e.stopPropagation();
    for (const evName of [
      "keydown",
      "keyup",
      "keypress",
      "input",
      "beforeinput",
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
        this.settings.showSearchButton &&
        this.searchWrap.hidden &&
        !this.dialogEl.open
      ) {
        const active = this.shadow.activeElement;
        const inEditable =
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          active instanceof HTMLSelectElement ||
          (active instanceof HTMLElement && active.isContentEditable);
        if (!inEditable) {
          e.preventDefault();
          this.openSearch();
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

    // Main items track (event delegation — 9 listeners total regardless of bookmark count!)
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
        attrs: { "aria-label": "Bookmark this page" },
      },
      cloneIcon("plus"),
    );
    this.quickBookmarkBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.handleQuickBookmarkClick();
    });

    this.pinBtn = el(
      "button",
      {
        className: "hb-icon-btn",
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
        className: "hb-icon-btn",
        type: "button",
        title: "Hover Bar Settings",
        attrs: { "aria-label": "Hover Bar Settings" },
      },
      cloneIcon("settings"),
    );
    this.settingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void sendBg({ type: "OPEN_OPTIONS" }).catch(() => {});
    });

    const actionsEl = el(
      "div",
      { className: "hb-actions" },
      this.overflowBtn,
      this.searchWrap,
      this.searchBtn,
      this.quickBookmarkBtn,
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

    this.bar = el(
      "div",
      {
        className: "hb-bar",
        attrs: { role: "toolbar", "aria-label": "Hover Bar Bookmarks", "data-open": "false" },
      },
      this.workspaceBtn,
      this.itemsEl,
      actionsEl,
      gripStrip,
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
      const target = e.target as HTMLElement | null;
      if (target === this.bar || target === this.itemsEl) {
        e.preventDefault();
        e.stopPropagation();
        this.openBarBackgroundContextMenu(e.clientX, e.clientY);
      }
    });

    this.bar.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    this.bar.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));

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
    this.layer.appendChild(this.stage);
    this.root.appendChild(this.layer);
    this.root.appendChild(this.dialogEl);
    this.shadow.appendChild(this.root);

    document.documentElement.appendChild(this.host);

    this.themeMedia = window.matchMedia("(prefers-color-scheme: dark)");
    this.themeMedia.addEventListener("change", this.handleThemeChange);

    this.resizeObserver = new ResizeObserver(() => {
      if (this.isOpen && this.state) {
        this.scheduleLayout(false);
      }
    });
    this.resizeObserver.observe(this.itemsEl);

    window.addEventListener("pointerdown", this.handleGlobalPointerDown, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", this.handleGlobalKeyDown, { capture: false });

    this.applyAppearance();
    this.syncMicroHandleVisibility();
  }

  private handleThemeChange = (): void => {
    this.applyAppearance();
  };

  private captureCurrentFocus(): void {
    this.prevFocusEl = this.shadow.activeElement ?? document.activeElement;
  }

  private restorePreviousFocus(): void {
    const prev = this.prevFocusEl;
    this.prevFocusEl = null;
    if (prev instanceof HTMLElement && prev.isConnected && prev !== this.host) {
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
      try {
        this.microHandle.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
    });

    this.microHandle.addEventListener("pointermove", (e) => {
      if (startY === null || pulled) return;
      if (e.clientY - startY > 18) {
        pulled = true;
        this.hooks.onMicroHandlePullDown();
      }
    });

    const endDrag = () => {
      startY = null;
      pulled = false;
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

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (deferForAnimation && !reducedMotion && this.settings.animationMs > 0) {
      this.hidePopoverTimer = window.setTimeout(doClose, this.settings.animationMs + 20);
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

  markBookmarksDirty(revision: number): void {
    if (revision <= this.stateRevision) return;
    this.stateDirty = true;
    // Only refresh immediately if visible and tab is foregrounded (avoids 50-tab IPC storms!)
    if (this.isOpen && !document.hidden) {
      void this.refreshState();
    }
  }

  applySettings(settings: Settings): void {
    const prevRoot = this.settings.rootFolderId;
    const prevWorkspaces = this.settings.workspaceFolderIds.join(",");
    const nextWorkspaces = settings.workspaceFolderIds.join(",");
    const folderConfigChanged =
      prevRoot !== settings.rootFolderId || prevWorkspaces !== nextWorkspaces;

    this.settings = settings;
    if (prevRoot !== settings.rootFolderId) {
      this.activeFolderId = settings.rootFolderId;
    }

    this.applyAppearance();
    this.syncMicroHandleVisibility(false);
    if (folderConfigChanged) {
      this.stateDirty = true;
      if (this.isOpen) {
        void this.refreshState(this.activeFolderId || undefined);
      }
      return;
    }
    if (this.isOpen && this.state) {
      this.renderBarContents();
    }
  }

  setZoom(zoom: number, triggerLayout = true): void {
    const next = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
    if (next === this.zoom) return;
    this.zoom = next;
    this.root.style.setProperty("--hb-zoom", String(this.zoom));
    this.root.dataset.zoomed = String(Math.abs(this.zoom - 1) > 0.005);
    if (triggerLayout && this.isOpen && this.state) {
      this.scheduleLayout(true);
    }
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
    if (announce && changed) {
      this.showToast(pinned ? "Hover Bar pinned open" : "Auto-hide enabled", undefined, 1800);
    }
  }

  private applyAppearance(): void {
    const isDark =
      this.settings.themeMode === "dark" ||
      (this.settings.themeMode === "auto" && this.themeMedia.matches);
    this.root.dataset.theme = isDark ? "dark" : "light";
    this.root.dataset.style = this.settings.visualStyle;
    this.root.dataset.density = this.settings.density;
    this.root.dataset.zoomed = String(Math.abs(this.zoom - 1) > 0.005);
    this.root.style.setProperty("--hb-height", `${this.settings.barHeightPx}px`);
    this.root.style.setProperty("--hb-anim", `${this.settings.animationMs}ms`);
    this.root.style.setProperty("--hb-zoom", String(this.zoom));

    this.searchBtn.hidden = !this.settings.showSearchButton || !this.searchWrap.hidden;
    this.pinBtn.hidden = !this.settings.showPinButton;
    this.quickBookmarkBtn.hidden = !this.settings.showQuickBookmarkButton;
  }

  async show(focusFirst = false): Promise<void> {
    this.ensureHostConnected();
    this.isOpen = true;
    this.microHandle.hidden = true;
    // Always re-promote to top of Top Layer when revealing so we beat newer host popovers
    this.ensureTopLayerOpen(true);
    this.bar.dataset.open = "true";

    const urlChanged = window.location.href !== this.lastFetchedUrl;
    if (!this.state || this.stateDirty || urlChanged) {
      await this.refreshState();
    } else {
      this.scheduleLayout(true);
    }

    if (!this.isOpen) return;

    if (focusFirst) {
      this.captureCurrentFocus();
      const firstFocusable = this.getBarFocusables()[0];
      firstFocusable?.focus();
    }
  }

  hide(): void {
    const hadShadowFocus = this.shadow.activeElement !== null;
    this.isOpen = false;
    this.closeAllMenus();
    this.closeSearch(false);
    this.bar.dataset.open = "false";
    this.syncMicroHandleVisibility(true);
    if (hadShadowFocus) {
      this.restorePreviousFocus();
    }
  }

  async refreshState(folderIdOverride?: string): Promise<void> {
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
      this.stateDirty = false;
      this.lastFetchedUrl = window.location.href;
      this.settings = data.settings;
      this.activeFolderId = data.activeFolderId;
      // Assign zoom without intermediate layout pass (renderBarContents triggers one pass below)
      this.setZoom(data.zoom, false);
      this.applyAppearance();
      this.renderBarContents();
    } catch {
      // Extension context may be reloading
    }
  }

  private renderBarContents(): void {
    if (!this.state) return;

    // Close stale open menus on re-render
    this.closeAllMenus();

    const showWorkspace = this.settings.showWorkspaceSwitcher && this.state.workspaces.length > 1;
    this.workspaceBtn.hidden = !showWorkspace;
    if (showWorkspace) {
      clearNode(this.workspaceBtn);
      this.workspaceBtn.appendChild(el("span", { text: this.state.activeFolderTitle }));
      this.workspaceBtn.appendChild(cloneIcon("chevronDown"));
    }

    clearNode(this.quickBookmarkBtn);
    const isBookmarked = this.state.currentPageBookmark !== null;
    this.quickBookmarkBtn.appendChild(cloneIcon(isBookmarked ? "starFilled" : "plus"));
    this.quickBookmarkBtn.dataset.active = String(isBookmarked);
    const qbLabel = isBookmarked
      ? "Edit bookmark for this page"
      : `Bookmark this page to "${this.state.activeFolderTitle}"`;
    this.quickBookmarkBtn.title = qbLabel;
    this.quickBookmarkBtn.setAttribute("aria-label", qbLabel);

    this.nodeById.clear();
    const frag = document.createDocumentFragment();

    if (this.state.items.length === 0) {
      const addBtn = el("button", {
        className: "hb-empty-cta-btn",
        type: "button",
        text: "+ Bookmark this page",
        on: { click: () => void this.handleQuickBookmarkClick() },
      });
      frag.appendChild(
        el(
          "div",
          { className: "hb-empty-cta" },
          el("span", { text: "Empty folder — drag links here or" }),
          addBtn,
        ),
      );
      this.itemsEl.replaceChildren(frag);
      this.overflowItems = [];
      this.overflowBtn.hidden = true;
      return;
    }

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

    this.itemsEl.replaceChildren(frag);
    this.lastLayoutWidth = -1;
    this.layoutItemsAndOverflow();
  }

  private createBarItemEl(node: BookmarkNode, initialTabStop: boolean): HTMLElement {
    const isFolder = node.type === "folder";
    const icon = isFolder
      ? el("span", { className: "hb-item-icon", dataset: { folder: "true" } }, cloneIcon("folder"))
      : renderFaviconEl(node.faviconData, node.monogram, node.hue);

    const attrs: Record<string, string> = {
      draggable: "true",
      role: "menuitem",
      tabindex: initialTabStop ? "0" : "-1",
    };
    if (isFolder) {
      attrs["aria-haspopup"] = "menu";
      attrs["aria-expanded"] = "false";
    }

    return el(
      "button",
      {
        className: "hb-item",
        type: "button",
        title: isFolder ? node.title : `${node.title}\n${node.url ?? ""}`,
        dataset: { id: node.id, kind: node.type },
        attrs,
      },
      icon,
      el("span", { className: "hb-item-label", text: node.title }),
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

  /**
   * Event delegation on itemsEl: cuts 900+ per-item closures down to 9 listeners!
   */
  private setupBarItemsDelegation(): void {
    this.itemsEl.addEventListener("click", (e) => {
      const hit = this.findItemButton(e.target);
      if (!hit) return;
      e.stopPropagation();
      if (hit.node.type === "folder") {
        this.toggleFolderMenu(hit.node, hit.el, 0, false);
      } else if (hit.node.url) {
        const disp = getClickDisposition(e);
        void this.openBookmarkUrl(hit.node.url, disp);
        if (disp === "current" && !this.isPinned) {
          this.hooks.onRequestHide();
        }
      }
    });

    this.itemsEl.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      const hit = this.findItemButton(e.target);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      if (hit.node.type === "folder") {
        void this.confirmAndOpenAll(hit.node, false);
      } else if (hit.node.url) {
        void this.openBookmarkUrl(hit.node.url, "background");
      }
    });

    // Hover-switch between top-level folders when a menu is already open
    this.itemsEl.addEventListener("pointerover", (e) => {
      const hit = this.findItemButton(e.target);
      if (hit?.node.type !== "folder") return;
      if (this.openMenus.length > 0 && this.openMenus[0]?.folderId !== hit.node.id) {
        this.openFolderMenu(hit.node, hit.el, 0, false);
      }
    });

    this.itemsEl.addEventListener("contextmenu", (e) => {
      const hit = this.findItemButton(e.target);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      this.openItemContextMenu(hit.node, e.clientX, e.clientY);
    });

    // SEC-04: Private closure `this.draggedBookmarkId` ONLY (zero DataTransfer ID/URL leakage!)
    this.itemsEl.addEventListener("dragstart", (e) => {
      const hit = this.findItemButton(e.target);
      if (!hit) return;
      e.stopPropagation();
      this.draggedBookmarkId = hit.node.id;
      hit.el.dataset.dragging = "true";
      this.hooks.onLockChange("drag", true);
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        // Minimal opaque payload required by Chromium to start drag without leaking URLs or IDs
        e.dataTransfer.setData("text/plain", "");
      }
    });

    this.itemsEl.addEventListener("dragend", (e) => {
      e.stopPropagation();
      this.endInternalDrag();
    });

    this.itemsEl.addEventListener("dragover", (e) => {
      e.preventDefault();
      const hit = this.findItemButton(e.target);
      if (!hit) {
        this.clearDragHighlight();
        this.cancelDragHoverFolder();
        return;
      }
      e.stopPropagation();
      const rect = hit.el.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(rect.width, 1);

      let nextPos: string;
      if (hit.node.type === "folder" && relX > 0.25 && relX < 0.75) {
        nextPos = "into";
        if (this.dragHoverFolderTimer === null && this.openMenus[0]?.folderId !== hit.node.id) {
          this.dragHoverFolderTimer = window.setTimeout(() => {
            this.dragHoverFolderTimer = null;
            if (hit.el.isConnected) {
              this.openFolderMenu(hit.node, hit.el, 0, false);
            }
          }, 400);
        }
      } else {
        this.cancelDragHoverFolder();
        nextPos = relX < 0.5 ? "before" : "after";
      }

      if (this.activeDragOverEl !== hit.el || this.activeDragOverPos !== nextPos) {
        this.clearDragHighlight();
        hit.el.dataset.dragOver = nextPos;
        this.activeDragOverEl = hit.el;
        this.activeDragOverPos = nextPos;
      }
    });

    this.itemsEl.addEventListener("dragleave", (e) => {
      const related = e.relatedTarget as Node | null;
      if (related && this.itemsEl.contains(related)) return;
      this.clearDragHighlight();
      this.cancelDragHoverFolder();
    });

    this.itemsEl.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cancelDragHoverFolder();
      const hit = this.findItemButton(e.target);
      const dropPos = hit ? (hit.el.dataset.dragOver ?? this.activeDragOverPos) : null;
      this.clearDragHighlight();
      void this.handleDropTarget(e.dataTransfer, hit?.node ?? null, dropPos);
    });
  }

  private endInternalDrag(): void {
    this.draggedBookmarkId = null;
    this.clearDragHighlight();
    this.cancelDragHoverFolder();
    for (const elDragging of this.itemsEl.querySelectorAll<HTMLElement>('[data-dragging="true"]')) {
      delete elDragging.dataset.dragging;
    }
    this.hooks.onLockChange("drag", false);
  }

  private async handleDropTarget(
    dt: DataTransfer | null,
    targetNode: BookmarkNode | null,
    dropPos: string | null,
  ): Promise<void> {
    const internalId = this.draggedBookmarkId;
    this.endInternalDrag();

    try {
      // C4 + SEC-04: Internal drags NEVER fall through to external URL bookmark creation
      if (internalId) {
        if (!targetNode) {
          if (this.activeFolderId) {
            await sendBg({ type: "MOVE_BOOKMARK", id: internalId, parentId: this.activeFolderId });
            await this.refreshState();
          }
          return;
        }
        if (internalId === targetNode.id) return; // Self-drop is a safe no-op!

        if (dropPos === "into" && targetNode.type === "folder") {
          await sendBg({ type: "MOVE_BOOKMARK", id: internalId, parentId: targetNode.id });
        } else {
          const targetIndex = dropPos === "after" ? targetNode.index + 1 : targetNode.index;
          await sendBg({
            type: "MOVE_BOOKMARK",
            id: internalId,
            parentId: targetNode.parentId,
            index: Math.max(0, targetIndex),
          });
        }
        await this.refreshState();
        return;
      }

      // External webpage link dropped onto bar / folder / submenu!
      const externalUrl = this.extractDroppedUrl(dt);
      if (!externalUrl) return;
      const title = this.extractDroppedTitle(dt, externalUrl);
      if (targetNode) {
        const isIntoFolder = dropPos === "into" && targetNode.type === "folder";
        const parentId = isIntoFolder ? targetNode.id : targetNode.parentId;
        const index = isIntoFolder
          ? undefined
          : dropPos === "after"
            ? targetNode.index + 1
            : targetNode.index;
        await sendBg({ type: "CREATE_BOOKMARK", parentId, index, title, url: externalUrl });
      } else if (this.activeFolderId) {
        await sendBg({
          type: "CREATE_BOOKMARK",
          parentId: this.activeFolderId,
          title,
          url: externalUrl,
        });
      }
      this.showToast(`Saved "${title}"`);
      await this.refreshState();
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not move bookmark");
    }
  }

  private extractDroppedUrl(dt: DataTransfer | null): string | null {
    if (!dt) return null;
    const raw = (dt.getData("text/uri-list") || dt.getData("text/plain") || "").trim();
    const firstLine = raw.split(/\r?\n/).find((l) => l && !l.startsWith("#")) ?? "";
    return isSafeHttpUrl(firstLine) ? firstLine : null;
  }

  private extractDroppedTitle(dt: DataTransfer | null, fallbackUrl: string): string {
    const plain = dt?.getData("text/plain")?.trim() ?? "";
    if (plain && !/^https?:\/\//i.test(plain)) {
      return plain.slice(0, 80);
    }
    try {
      return new URL(fallbackUrl).hostname.replace(/^www\./, "");
    } catch {
      return fallbackUrl;
    }
  }

  private clearDragHighlight(): void {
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
  }

  private scheduleLayout(force: boolean): void {
    if (force) this.lastLayoutWidth = -1;
    if (this.layoutRafId !== null) return;
    this.layoutRafId = window.requestAnimationFrame(() => {
      this.layoutRafId = null;
      this.layoutItemsAndOverflow();
    });
  }

  /**
   * Single batched Read -> Single batched Write overflow calculation.
   * Zero O(K) layout thrashing; proactively reserves 28px overflow chevron width to prevent
   * Adaptive density ResizeObserver oscillation loops.
   */
  private layoutItemsAndOverflow(): void {
    if (!this.state || this.state.items.length === 0) return;
    const avail = this.itemsEl.clientWidth;
    if (avail <= 0) return;
    if (avail === this.lastLayoutWidth) return;
    this.lastLayoutWidth = avail;

    const children = Array.from(this.itemsEl.children) as HTMLElement[];
    if (children.length === 0) return;

    // 1. Update adaptive max-width on itemsEl ONLY if changed
    const nextMax =
      this.settings.density === "adaptive"
        ? `${Math.max(54, Math.min(160, Math.floor(avail / children.length - 4)))}px`
        : "150px";
    if (nextMax !== this.lastAdaptiveMax) {
      this.itemsEl.style.setProperty("--hb-item-max-w", nextMax);
      this.lastAdaptiveMax = nextMax;
    }

    // 2. Unhide any hidden items so all widths can be measured in ONE layout pass
    for (const child of children) {
      if (child.hidden) child.hidden = false;
    }

    // 3. Single READ phase (zero DOM writes inside this loop!)
    const widths = new Uint16Array(children.length);
    let totalWidth = 0;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const w = child ? child.offsetWidth + 2 : 0;
      widths[i] = w;
      totalWidth += w;
    }

    // Reserve overflowBtn width (28px) upfront when overflowing to prevent oscillation
    const reserve = totalWidth > avail && this.overflowBtn.hidden ? 28 : 0;
    const budget = Math.max(0, avail - reserve);

    // 4. Single WRITE phase (zero DOM reads inside this loop!)
    const overflow: BookmarkNode[] = [];
    let used = 0;
    let overflowing = false;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const w = widths[i] ?? 0;
      const itemData = this.state.items[i];
      if (!overflowing && used + w <= budget) {
        used += w;
      } else {
        overflowing = true;
        if (child) child.hidden = true;
        if (itemData && itemData.type !== "separator") {
          overflow.push(itemData);
        }
      }
    }

    this.overflowItems = overflow;
    this.overflowBtn.hidden = overflow.length === 0;

    // Ensure exactly one visible .hb-item remains tabbable after overflow changes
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
    if (!this.workspaceBtn.hidden) out.push(this.workspaceBtn);
    for (const child of this.itemsEl.querySelectorAll<HTMLElement>(".hb-item")) {
      if (!child.hidden) out.push(child);
    }
    if (!this.overflowBtn.hidden) out.push(this.overflowBtn);
    if (!this.searchBtn.hidden) out.push(this.searchBtn);
    if (!this.quickBookmarkBtn.hidden) out.push(this.quickBookmarkBtn);
    if (!this.pinBtn.hidden) out.push(this.pinBtn);
    out.push(this.settingsBtn);
    return out;
  }

  private handleBarKeyDown(e: KeyboardEvent): void {
    const active = this.shadow.activeElement;
    if (!(active instanceof HTMLElement)) return;
    if (active === this.searchInput) return;

    const focusables = this.getBarFocusables();
    const idx = focusables.indexOf(active);
    if (idx < 0) return;

    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") {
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
        nextEl.focus();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      if (active === this.workspaceBtn) {
        e.preventDefault();
        this.toggleWorkspaceMenu(true);
      } else if (active === this.overflowBtn) {
        e.preventDefault();
        this.toggleOverflowMenu(true);
      } else if (active.dataset.kind === "folder" && active.dataset.id) {
        const node = this.nodeById.get(active.dataset.id);
        if (node) {
          e.preventDefault();
          this.openFolderMenu(node, active, 0, true);
        }
      }
    }
  }

  private attachMenuKeyboard(menu: HTMLElement, level: number, onCloseOneLevel: () => void): void {
    menu.addEventListener("keydown", (e) => {
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>(".hb-menu-item"));
      if (items.length === 0) return;
      const active = this.shadow.activeElement as HTMLButtonElement | null;
      const idx = active ? items.indexOf(active) : -1;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        items[(idx + 1) % items.length]?.focus();
      } else if (e.key === "ArrowUp") {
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
      } else if (e.key === "ArrowRight" && active?.dataset.folderId) {
        e.preventDefault();
        e.stopPropagation();
        active.click();
      } else if (e.key === "ArrowLeft" && level > 0) {
        e.preventDefault();
        e.stopPropagation();
        onCloseOneLevel();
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
  ): void {
    this.closeContextMenu();
    this.closeSearchMenu();
    this.closeMenusFromLevel(level);

    const menu = el("div", {
      className: "hb-menu",
      attrs: { role: "menu", "aria-label": `${folder.title} folder` },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));
    menu.addEventListener("pointermove", (e) => {
      this.lastMenuPtrX = e.clientX;
      this.lastMenuPtrY = e.clientY;
    });
    this.attachSubmenuDelegation(menu);

    const children = folder.children ?? [];
    if (children.length === 0) {
      menu.appendChild(el("div", { className: "hb-menu-empty", text: "(Empty folder)" }));
    } else {
      for (const child of children) {
        menu.appendChild(this.createMenuItemEl(child, level + 1));
      }
    }

    this.attachMenuKeyboard(menu, level, () => {
      const parentAnchor = anchor;
      this.closeMenusFromLevel(level);
      parentAnchor.focus();
    });

    this.stage.appendChild(menu);
    this.positionMenu(menu, anchor, level > 0);

    anchor.dataset.menuOpen = "true";
    anchor.setAttribute("aria-expanded", "true");
    this.openMenus.push({ level, folderId: folder.id, element: menu, anchorEl: anchor });
    this.hooks.onLockChange("menu", true);

    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>(".hb-menu-item")?.focus();
    }
  }

  private attachSubmenuDelegation(menu: HTMLElement): void {
    let lastHoveredRow: HTMLElement | null = null;
    const resolveRow = (target: EventTarget | null): HTMLElement | null =>
      target instanceof Element ? target.closest<HTMLElement>(".hb-menu-item") : null;

    menu.addEventListener("pointerover", (e) => {
      const row = resolveRow(e.target);
      if (!row || row === lastHoveredRow) return;
      lastHoveredRow = row;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;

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
    });

    menu.addEventListener("click", (e) => {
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
        const disp = getClickDisposition(e);
        void this.openBookmarkUrl(node.url, disp);
        if (disp === "current") {
          this.closeAllMenus();
          if (!this.isPinned) this.hooks.onRequestHide();
        }
      }
    });

    menu.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;
      e.preventDefault();
      e.stopPropagation();
      if (meta.node.type === "folder") {
        void this.confirmAndOpenAll(meta.node, false);
      } else if (meta.node.url) {
        void this.openBookmarkUrl(meta.node.url, "background");
      }
    });

    menu.addEventListener("contextmenu", (e) => {
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;
      e.preventDefault();
      e.stopPropagation();
      this.openItemContextMenu(meta.node, e.clientX, e.clientY);
    });

    menu.addEventListener("dragstart", (e) => {
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;
      e.stopPropagation();
      this.draggedBookmarkId = meta.node.id;
      this.hooks.onLockChange("drag", true);
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "");
      }
    });

    menu.addEventListener("dragend", (e) => {
      const row = resolveRow(e.target);
      if (!row) return;
      e.stopPropagation();
      this.endInternalDrag();
    });

    menu.addEventListener("dragover", (e) => {
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = row.getBoundingClientRect();
      const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);
      const isFolder = meta.node.type === "folder";
      const nextPos =
        isFolder && relY > 0.25 && relY < 0.75 ? "into" : relY < 0.5 ? "before" : "after";
      if (this.activeDragOverEl !== row || this.activeDragOverPos !== nextPos) {
        this.clearDragHighlight();
        row.dataset.dragOver = nextPos;
        this.activeDragOverEl = row;
        this.activeDragOverPos = nextPos;
      }
    });

    menu.addEventListener("drop", (e) => {
      const row = resolveRow(e.target);
      if (!row) return;
      const meta = this.submenuRowMeta.get(row);
      if (!meta) return;
      e.preventDefault();
      e.stopPropagation();
      const dropPos = row.dataset.dragOver ?? this.activeDragOverPos;
      this.clearDragHighlight();
      void this.handleDropTarget(e.dataTransfer, meta.node, dropPos);
    });
  }

  private createMenuItemEl(node: BookmarkNode, nextLevel: number): HTMLElement {
    if (node.type === "separator") {
      return el("div", { className: "hb-menu-sep", attrs: { role: "separator" } });
    }
    const isFolder = node.type === "folder";
    const icon = isFolder
      ? el("span", { className: "hb-item-icon", dataset: { folder: "true" } }, cloneIcon("folder"))
      : renderFaviconEl(node.faviconData, node.monogram, node.hue);

    const attrs: Record<string, string> = { role: "menuitem", draggable: "true" };
    if (isFolder) {
      attrs["aria-haspopup"] = "menu";
      attrs["aria-expanded"] = "false";
    }

    const row = el(
      "button",
      {
        className: "hb-menu-item",
        type: "button",
        title: isFolder ? node.title : `${node.title}\n${node.url ?? ""}`,
        dataset: isFolder ? { folderId: node.id } : undefined,
        attrs,
      },
      icon,
      el("span", { className: "hb-menu-item-text", text: node.title }),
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
    this.closeAllMenus();
    const menu = el("div", {
      className: "hb-menu",
      attrs: { role: "menu", "aria-label": "Overflow bookmarks" },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));
    menu.addEventListener("pointermove", (e) => {
      this.lastMenuPtrX = e.clientX;
      this.lastMenuPtrY = e.clientY;
    });
    this.attachSubmenuDelegation(menu);

    for (const item of this.overflowItems) {
      menu.appendChild(this.createMenuItemEl(item, 1));
    }

    this.attachMenuKeyboard(menu, 0, () => {
      this.closeAllMenus();
      this.overflowBtn.focus();
    });

    this.stage.appendChild(menu);
    this.positionMenu(menu, this.overflowBtn, false);
    this.overflowBtn.setAttribute("aria-expanded", "true");
    this.openMenus.push({
      level: 0,
      folderId: "__overflow__",
      element: menu,
      anchorEl: this.overflowBtn,
    });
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
    if (!this.state) return;
    this.closeAllMenus();

    const menu = el("div", {
      className: "hb-menu",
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
        el("span", { className: "hb-item-icon", dataset: { folder: "true" } }, cloneIcon("folder")),
        el(
          "span",
          { className: "hb-menu-item-text" },
          el("span", { text: ws.title }),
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

    this.attachMenuKeyboard(menu, 0, () => {
      this.closeAllMenus();
      this.workspaceBtn.focus();
    });

    this.stage.appendChild(menu);
    this.positionMenu(menu, this.workspaceBtn, false);
    this.workspaceBtn.setAttribute("aria-expanded", "true");
    this.openMenus.push({
      level: 0,
      folderId: "__workspace__",
      element: menu,
      anchorEl: this.workspaceBtn,
    });
    this.hooks.onLockChange("menu", true);
    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>(".hb-menu-item")?.focus();
    }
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

    const mW = menu.offsetWidth;
    const mH = menu.offsetHeight;

    // Overlap by -2px horizontally and -1px vertically to eliminate cursor dead-zones!
    let left = side ? aRight - 2 : aLeft;
    let top = side ? aTop - 4 : aBottom - 1;

    if (left + mW > stageW - 8) {
      left = side ? Math.max(8, aLeft - mW + 2) : Math.max(8, stageW - mW - 8);
    }
    if (top + mH > stageH - 8) {
      top = Math.max(8, stageH - mH - 8);
    }

    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  private closeMenusFromLevel(level: number): void {
    this.clearSubmenuHoverTimer();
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
    if (this.openMenus.length === 0) {
      this.hooks.onLockChange("menu", false);
    }
  }

  private closeAllMenus(): void {
    this.closeMenusFromLevel(0);
    this.closeContextMenu();
  }

  // =========================================================================
  // Right-Click Context Menus & Bulk Open Confirmation
  // =========================================================================

  private async openBookmarkUrl(url: string, disposition: OpenDisposition): Promise<void> {
    try {
      await sendBg({ type: "OPEN_URL", url, disposition });
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not open bookmark");
    }
  }

  private async confirmAndOpenAll(folder: BookmarkNode, inNewWindow: boolean): Promise<void> {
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
          inNewWindow,
        });
        if (res.truncated) {
          this.showToast(`Opened first ${res.count} bookmarks (safety cap)`);
        }
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : "Could not open bookmarks");
      }
    };

    if (count <= BULK_OPEN_CONFIRM_THRESHOLD) {
      await runOpen();
      return;
    }

    const capped = Math.min(count, 25);
    this.openConfirmDialog(
      `Open ${capped} tabs?`,
      count > 25
        ? `"${folder.title}" contains ${count} bookmarks. Open the first ${capped} in ${inNewWindow ? "a new window" : "background tabs"}?`
        : `Are you sure you want to open all ${count} bookmarks from "${folder.title}"?`,
      `Open ${capped} tabs`,
      () => void runOpen(),
    );
  }

  private async copyUrlSafely(url: string): Promise<void> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(url);
        this.showToast("URL copied");
        return;
      }
    } catch {
      // Fallback for non-HTTPS pages or restricted Permissions-Policy
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      this.root.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      this.showToast(ok ? "URL copied" : "Clipboard copy blocked on this page");
    } catch {
      this.showToast("Clipboard copy blocked on this page");
    }
  }

  private openItemContextMenu(node: BookmarkNode, clientX: number, clientY: number): void {
    this.closeContextMenu();
    const isFolder = node.type === "folder";
    const folderUrlCount = isFolder ? countFolderUrls(node) : 0;

    const actions: Array<{ label: string; danger?: boolean; sep?: boolean; run?: () => void }> =
      isFolder
        ? [
            ...(folderUrlCount > 0
              ? [
                  {
                    label: `Open all (${folderUrlCount}) in tabs`,
                    run: () => void this.confirmAndOpenAll(node, false),
                  },
                  {
                    label: `Open all (${folderUrlCount}) in new window`,
                    run: () => void this.confirmAndOpenAll(node, true),
                  },
                  { label: "", sep: true },
                ]
              : []),
            {
              label: "Add current page here",
              run: () => void this.bookmarkCurrentPageInto(node.id, node.title),
            },
            {
              label: "New subfolder…",
              run: () => this.openEditDialog({ mode: "create-folder", parentId: node.id }),
            },
            {
              label: "Rename folder…",
              run: () =>
                this.openEditDialog({
                  mode: "edit-folder",
                  id: node.id,
                  title: node.rawTitle ?? node.title,
                }),
            },
            { label: "", sep: true },
            {
              label: "Delete folder",
              danger: true,
              run: () => void this.deleteWithUndo(node.id),
            },
          ]
        : [
            {
              label: "Open in new tab",
              run: () => {
                if (node.url) void this.openBookmarkUrl(node.url, "background");
              },
            },
            {
              label: "Open in new window",
              run: () => {
                if (node.url) void this.openBookmarkUrl(node.url, "window");
              },
            },
            {
              label: "Open in incognito",
              run: () => {
                if (node.url) void this.openBookmarkUrl(node.url, "incognito");
              },
            },
            { label: "", sep: true },
            {
              label: "Copy URL",
              run: () => {
                if (node.url) void this.copyUrlSafely(node.url);
              },
            },
            {
              label: "Edit bookmark…",
              run: () =>
                this.openEditDialog({
                  mode: "edit-bookmark",
                  id: node.id,
                  title: node.rawTitle ?? node.title,
                  url: node.url ?? "",
                }),
            },
            { label: "", sep: true },
            {
              label: "Delete",
              danger: true,
              run: () => void this.deleteWithUndo(node.id),
            },
          ];

    this.renderContextMenu(actions, clientX, clientY);
  }

  private openBarBackgroundContextMenu(clientX: number, clientY: number): void {
    this.closeContextMenu();
    this.renderContextMenu(
      [
        {
          label: "Bookmark current page",
          run: () => void this.handleQuickBookmarkClick(),
        },
        {
          label: "New bookmark…",
          run: () =>
            this.openEditDialog({ mode: "create-bookmark", parentId: this.activeFolderId }),
        },
        {
          label: "New folder…",
          run: () => this.openEditDialog({ mode: "create-folder", parentId: this.activeFolderId }),
        },
        { label: "", sep: true },
        {
          label: this.isPinned ? "Unpin (auto-hide)" : "Pin bar open",
          run: () => this.hooks.onTogglePin(),
        },
        {
          label: "Hover Bar Settings…",
          run: () => void sendBg({ type: "OPEN_OPTIONS" }).catch(() => {}),
        },
      ],
      clientX,
      clientY,
    );
  }

  private renderContextMenu(
    actions: Array<{ label: string; danger?: boolean; sep?: boolean; run?: () => void }>,
    clientX: number,
    clientY: number,
  ): void {
    this.captureCurrentFocus();
    const menu = el("div", {
      className: "hb-menu",
      attrs: { role: "menu", "aria-label": "Bookmark actions" },
    });
    menu.addEventListener("pointerenter", () => this.hooks.onBarEnter());
    menu.addEventListener("pointerleave", (e) => this.handlePointerLeaveSurface(e));

    for (const act of actions) {
      if (act.sep) {
        menu.appendChild(el("div", { className: "hb-menu-sep", attrs: { role: "separator" } }));
        continue;
      }
      const btn = el("button", {
        className: "hb-menu-item",
        type: "button",
        text: act.label,
        attrs: { role: "menuitem" },
        dataset: act.danger ? { danger: "true" } : undefined,
      });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closeContextMenu();
        act.run?.();
      });
      menu.appendChild(btn);
    }

    this.attachMenuKeyboard(menu, 0, () => {
      this.closeContextMenu();
      this.restorePreviousFocus();
    });

    this.stage.appendChild(menu);
    const stageW = this.stage.clientWidth || window.innerWidth * this.zoom;
    const stageH = this.stage.clientHeight || window.innerHeight * this.zoom;
    const left = Math.min(clientX * this.zoom, Math.max(8, stageW - menu.offsetWidth - 8));
    const top = Math.min(clientY * this.zoom, Math.max(8, stageH - menu.offsetHeight - 8));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;

    this.contextMenuEl = menu;
    this.hooks.onLockChange("context", true);
    menu.querySelector<HTMLButtonElement>(".hb-menu-item")?.focus();
  }

  private closeContextMenu(): void {
    if (this.contextMenuEl) {
      this.contextMenuEl.remove();
      this.contextMenuEl = null;
      this.hooks.onLockChange("context", false);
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
          const disp: OpenDisposition =
            e.ctrlKey || e.metaKey
              ? e.shiftKey
                ? "foreground"
                : "background"
              : e.shiftKey
                ? "window"
                : "current";
          void this.openBookmarkUrl(hit.url, disp);
          if (disp === "current") {
            this.closeSearch(false);
            if (!this.isPinned) this.hooks.onRequestHide();
          }
        }
      }
    });
  }

  openSearch(): void {
    if (!this.settings.showSearchButton) return;
    this.closeAllMenus();
    this.captureCurrentFocus();
    this.searchWrap.hidden = false;
    this.searchBtn.hidden = true;
    this.hooks.onLockChange("search", true);
    this.searchInput.value = "";
    this.searchInput.focus();
  }

  private closeSearch(restoreFocus: boolean): void {
    this.searchSeq++;
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchWrap.hidden = true;
    this.searchBtn.hidden = !this.settings.showSearchButton;
    this.searchInput.value = "";
    this.closeSearchMenu();
    this.hooks.onLockChange("search", false);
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
      this.searchResults = results;
      this.searchSelectedIdx = 0;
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
    this.closeSearchMenu();
    const menu = el("div", {
      className: "hb-menu",
      id: "hb-search-listbox",
      attrs: { role: "listbox", "aria-label": "Bookmark search results" },
    });
    menu.style.minWidth = "280px";
    menu.style.maxWidth = "380px";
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
        const row = el(
          "button",
          {
            className: "hb-menu-item",
            id: optionId,
            type: "button",
            dataset: { selected: String(selected) },
            attrs: { role: "option", "aria-selected": String(selected) },
          },
          renderFaviconEl(hit.faviconData, hit.monogram, hit.hue),
          el(
            "span",
            { className: "hb-menu-item-text" },
            el("span", { text: hit.title }),
            el("span", {
              className: "hb-menu-item-sub",
              text: hit.folderPath ? `${hit.folderPath} · ${hit.url}` : hit.url,
            }),
          ),
        );
        row.addEventListener("click", (e) => {
          e.stopPropagation();
          const disp = getClickDisposition(e);
          void this.openBookmarkUrl(hit.url, disp);
          if (disp === "current") {
            this.closeSearch(false);
            if (!this.isPinned) this.hooks.onRequestHide();
          }
        });
        row.addEventListener("auxclick", (e) => {
          if (e.button === 1) {
            e.preventDefault();
            e.stopPropagation();
            void this.openBookmarkUrl(hit.url, "background");
          }
        });
        menu.appendChild(row);
      }
      this.searchInput.setAttribute("aria-activedescendant", "hb-search-opt-0");
    }

    this.stage.appendChild(menu);
    this.positionMenu(menu, this.searchWrap, false);
    this.searchMenuEl = menu;
    this.searchInput.setAttribute("aria-expanded", "true");
  }

  private closeSearchMenu(): void {
    if (this.searchMenuEl) {
      this.searchMenuEl.remove();
      this.searchMenuEl = null;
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
      const title = document.title || window.location.hostname || "Untitled";
      await sendBg({
        type: "CREATE_BOOKMARK",
        parentId,
        title,
        url: window.location.href,
      });
      this.showToast(`Added to "${folderLabel}"`);
      await this.refreshState();
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : "Could not save bookmark");
    }
  }

  private async handleQuickBookmarkClick(): Promise<void> {
    if (!this.state) await this.refreshState();
    const existing = this.state?.currentPageBookmark;
    if (existing) {
      this.openEditDialog({
        mode: "edit-bookmark",
        id: existing.id,
        title: existing.title,
        url: existing.url,
      });
      return;
    }
    await this.bookmarkCurrentPageInto(
      this.activeFolderId,
      this.state?.activeFolderTitle ?? "Bookmarks Bar",
    );
  }

  private async deleteWithUndo(id: string): Promise<void> {
    this.closeAllMenus();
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
    if (this.toastTimer === null) return;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = null;
    const elapsed = Date.now() - this.toastStartedAt;
    this.toastRemainingMs = Math.max(800, this.toastRemainingMs - elapsed);
  }

  private resumeToastTimer(): void {
    if (this.toastEl.hidden || this.toastTimer !== null || this.toastRemainingMs <= 0) return;
    this.scheduleToastDismiss(this.toastRemainingMs);
  }

  private scheduleToastDismiss(delayMs: number): void {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastRemainingMs = delayMs;
    this.toastStartedAt = Date.now();
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      this.toastRemainingMs = 0;
      this.toastEl.hidden = true;
      this.closeTopLayerIfIdle(false);
    }, delayMs);
  }

  private showToast(
    message: string,
    action?: { label: string; onClick: () => void },
    durationMs = 5200,
  ): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    clearNode(this.toastEl);
    this.toastEl.appendChild(el("span", { text: message }));
    if (action) {
      const btn = el("button", {
        className: "hb-toast-btn",
        type: "button",
        text: action.label,
      });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.toastTimer !== null) {
          window.clearTimeout(this.toastTimer);
          this.toastTimer = null;
        }
        this.toastRemainingMs = 0;
        this.toastEl.hidden = true;
        this.closeTopLayerIfIdle(false);
        action.onClick();
      });
      this.toastEl.appendChild(btn);
    }
    this.ensureTopLayerOpen(false);
    this.toastEl.hidden = false;
    this.scheduleToastDismiss(durationMs);
  }

  private openConfirmDialog(
    heading: string,
    message: string,
    confirmLabel: string,
    onConfirm: () => void,
  ): void {
    this.closeAllMenus();
    this.captureCurrentFocus();
    clearNode(this.dialogEl);

    const headingId = "hb-confirm-title";
    this.dialogEl.setAttribute("aria-labelledby", headingId);

    const confirmBtn = el("button", {
      className: "hb-btn hb-btn-primary",
      type: "button",
      text: confirmLabel,
      on: {
        click: () => {
          this.dialogEl.close();
          onConfirm();
        },
      },
    });

    this.dialogEl.appendChild(
      el(
        "div",
        {},
        el("h2", { className: "hb-dialog-title", id: headingId, text: heading }),
        el("p", { className: "hb-dialog-body", text: message }),
        el(
          "div",
          { className: "hb-dialog-actions" },
          el("button", {
            className: "hb-btn",
            type: "button",
            text: "Cancel",
            on: { click: () => this.dialogEl.close() },
          }),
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
      | { mode: "create-bookmark"; parentId: string }
      | { mode: "create-folder"; parentId: string }
      | { mode: "edit-bookmark"; id: string; title: string; url: string }
      | { mode: "edit-folder"; id: string; title: string },
  ): void {
    this.closeAllMenus();
    this.captureCurrentFocus();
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
    this.dialogEl.setAttribute("aria-labelledby", headingId);

    const titleInput = el("input", {
      id: titleId,
      type: "text",
      attrs: {
        placeholder: isFolder ? "Folder name" : "Bookmark title (optional for icon-only)",
        ...(isFolder ? { required: "" } : {}),
      },
    });
    titleInput.value = "title" in opts ? opts.title : "";

    const urlInput = el("input", {
      id: urlId,
      type: "url",
      attrs: {
        placeholder: "https://example.com",
        required: "",
      },
    });
    if (opts.mode === "edit-bookmark") urlInput.value = opts.url;
    if (opts.mode === "create-bookmark" && isSafeHttpUrl(window.location.href)) {
      urlInput.value = window.location.href;
    }
    urlInput.addEventListener("input", () => urlInput.setCustomValidity(""));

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
      errorEl,
      el(
        "div",
        { className: "hb-dialog-actions" },
        el("button", {
          className: "hb-btn",
          type: "button",
          text: "Cancel",
          on: { click: () => this.dialogEl.close() },
        }),
        el("button", {
          className: "hb-btn hb-btn-primary",
          type: "submit",
          text: "Save",
        }),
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
          await sendBg({ type: "CREATE_BOOKMARK", parentId: opts.parentId, title });
        } else if (opts.mode === "create-bookmark") {
          await sendBg({
            type: "CREATE_BOOKMARK",
            parentId: opts.parentId,
            title,
            url: urlInput.value.trim(),
          });
        } else if (opts.mode === "edit-folder") {
          await sendBg({ type: "UPDATE_BOOKMARK", id: opts.id, title });
        } else if (opts.mode === "edit-bookmark") {
          await sendBg({
            type: "UPDATE_BOOKMARK",
            id: opts.id,
            title,
            url: urlInput.value.trim(),
          });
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

  private handlePointerLeaveSurface(e: PointerEvent): void {
    const related = e.relatedTarget as Node | null;
    if (related && this.shadow.contains(related)) {
      return;
    }
    this.hooks.onBarLeave();
  }

  private handleGlobalPointerDown = (e: Event): void => {
    // Hot-path fast exit: zero composedPath() allocations when bar & menus are closed!
    if (
      !this.isOpen &&
      this.openMenus.length === 0 &&
      !this.contextMenuEl &&
      !this.searchMenuEl &&
      this.searchWrap.hidden
    ) {
      return;
    }
    const path = e.composedPath();
    if (path.includes(this.host)) return;
    if (
      this.openMenus.length > 0 ||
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
    if (!this.searchWrap.hidden) {
      this.closeSearch(true);
      return;
    }
    if (this.contextMenuEl) {
      this.closeContextMenu();
      this.restorePreviousFocus();
      return;
    }
    if (this.openMenus.length > 0) {
      // Close ONE level at a time and return focus to its parent folder anchor!
      const top = this.openMenus[this.openMenus.length - 1];
      if (top) {
        this.closeMenusFromLevel(top.level);
        top.anchorEl.focus();
      }
      return;
    }
    if (!this.isPinned) {
      this.hooks.onRequestHide();
    }
  }

  private handleGlobalKeyDown = (e: KeyboardEvent): void => {
    if (!this.isOpen) return;
    if (e.key === "Escape") {
      this.handleEscapeKey(e);
      return;
    }

    // Pressing "/" on the host page opens inline search ONLY while transiently revealed (never hijack "/" on GitHub/YouTube/Gmail when pinned!)
    if (
      e.key === "/" &&
      !this.isPinned &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      this.settings.showSearchButton &&
      this.searchWrap.hidden &&
      !this.dialogEl.open
    ) {
      const originTarget = e.composedPath()[0];
      const inEditable =
        originTarget instanceof HTMLInputElement ||
        originTarget instanceof HTMLTextAreaElement ||
        originTarget instanceof HTMLSelectElement ||
        (originTarget instanceof HTMLElement && originTarget.isContentEditable);
      if (!inEditable) {
        e.preventDefault();
        this.openSearch();
      }
    }
  };

  destroy(): void {
    this.resizeObserver.disconnect();
    this.themeMedia.removeEventListener("change", this.handleThemeChange);
    window.removeEventListener("pointerdown", this.handleGlobalPointerDown, { capture: true });
    window.removeEventListener("keydown", this.handleGlobalKeyDown);
    if (this.layoutRafId !== null) window.cancelAnimationFrame(this.layoutRafId);
    if (this.hidePopoverTimer !== null) window.clearTimeout(this.hidePopoverTimer);
    if (this.microHoverTimer !== null) window.clearTimeout(this.microHoverTimer);
    if (this.submenuHoverTimer !== null) window.clearTimeout(this.submenuHoverTimer);
    if (this.dragHoverFolderTimer !== null) window.clearTimeout(this.dragHoverFolderTimer);
    if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.host.remove();
  }
}
