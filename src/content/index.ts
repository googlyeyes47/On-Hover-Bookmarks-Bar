// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

import { DEFAULT_SETTINGS, resolveSiteRule, sanitizeSettings } from "../shared/defaults";
import { HoverIntentController, type PointerSample } from "../shared/intent";
import type {
  BgPushEvent,
  BgRequest,
  BrowserThemeColors,
  Settings,
  SettingsWithZoom,
} from "../shared/types";
import { HoverBarUI } from "./bar-ui";

declare global {
  interface Window {
    __HOVERBAR_INITIALIZED__?: boolean;
  }
}

/**
 * Lazy, zero-footprint content script bootstrap.
 * - Guards against non-HTML XML/SVG documents (C1).
 * - Zero DOM nodes created until first deliberate reveal (or micro-handle/pinned).
 * - Zero heap allocations on pointermove hot-path (reuses scratch PointerSample).
 * - Propagates disabled/suppressed state to UI so micro-handle hides cleanly in fullscreen/disabled sites.
 */
function bootstrap(): void {
  if (window !== window.top) return;
  if (window.__HOVERBAR_INITIALIZED__) return;
  if (document.contentType !== "text/html" && document.contentType !== "application/xhtml+xml") {
    return;
  }
  if (!(document.documentElement instanceof HTMLElement)) return;
  window.__HOVERBAR_INITIALIZED__ = true;

  const hostname = window.location.hostname.toLowerCase();
  let settings: Settings = DEFAULT_SETTINGS;
  let siteRule = resolveSiteRule(hostname, settings.siteRules);
  let ui: HoverBarUI | null = null;
  let currentZoom = 1;
  let currentBrowserTheme: BrowserThemeColors | null = null;
  let syncingFromRemote = false;
  let pendingFocusFirst = false;
  let pendingOpenSearch = false;

  const isSuppressedNow = (): boolean => {
    const isFullscreen = settings.suppressInFullscreen && document.fullscreenElement !== null;
    const isPointerLocked = document.pointerLockElement !== null;
    return isFullscreen || isPointerLocked;
  };

  const persistGlobalPinIfNeeded = (pinned: boolean) => {
    if (syncingFromRemote || settings.pinScope !== "global" || siteRule === "disabled") return;
    void chrome.runtime
      .sendMessage({ type: "SET_GLOBAL_PIN", pinned } satisfies BgRequest)
      .catch(() => {});
  };

  const ensureUI = (): HoverBarUI => {
    if (!ui) {
      ui = new HoverBarUI(settings, {
        onBarEnter: () => intent.onBarEnter(),
        onBarLeave: () => {
          if (ui?.isResizing()) return;
          intent.onBarLeave();
        },
        onLockChange: (reason, active) => intent.setLock(reason, active),
        onTogglePin: () => {
          const prev = intent.isPinned();
          const pinned = intent.togglePin();
          if (pinned !== prev) persistGlobalPinIfNeeded(pinned);
        },
        onMicroHandleHover: () => {
          intent.forceShow();
        },
        onMicroHandlePullDown: () => {
          const prev = intent.isPinned();
          intent.setPinned(true);
          if (intent.isPinned() !== prev) persistGlobalPinIfNeeded(true);
        },
        onMicroHandleDoubleClick: () => {
          const prev = intent.isPinned();
          const pinned = intent.togglePin();
          if (pinned !== prev) persistGlobalPinIfNeeded(pinned);
        },
        onRequestHide: () => {
          if (ui?.isResizing()) return;
          intent.forceHide();
        },
        onGeometryChange: ({ barHeightPx, barMaxWidthPct }) => {
          settings = sanitizeSettings({ ...settings, barHeightPx, barMaxWidthPct });
          intent.updateConfig(settings, siteRule);
        },
      });
      ui.setZoom(currentZoom, false);
      if (currentBrowserTheme !== null) {
        ui.setBrowserTheme(currentBrowserTheme);
      }
      ui.setDisabledOrSuppressed(siteRule === "disabled" || isSuppressedNow());
      ui.setPinned(intent.isPinned(), false);
    }
    return ui;
  };

  const intent = new HoverIntentController(settings, siteRule, {
    canShow: () => document.querySelector("dialog:modal") === null,
    onShow: (triggerZone) => {
      const focusFirst = pendingFocusFirst;
      const openSearch = pendingOpenSearch;
      pendingFocusFirst = false;
      pendingOpenSearch = false;
      const bar = ensureUI();
      void bar.show(focusFirst, triggerZone === "extensions-corner", openSearch);
    },
    onHide: () => {
      pendingFocusFirst = false;
      pendingOpenSearch = false;
      ui?.hide();
    },
    onPinChange: (pinned) => {
      ui?.setPinned(pinned, !syncingFromRemote);
    },
    onCornerHover: () => {
      ui?.handleCornerExtensionsHover();
    },
  });

  const syncSuppression = () => {
    const suppressed = isSuppressedNow();
    intent.setSuppressed(suppressed);
    ui?.setDisabledOrSuppressed(siteRule === "disabled" || suppressed);
  };

  const ptrScratch: PointerSample = {
    clientY: 0,
    clientX: 0,
    viewportWidth: 0,
    buttons: 0,
    altKey: false,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false,
    timestamp: 0,
  };

  window.addEventListener(
    "pointermove",
    (e: PointerEvent) => {
      if (!e.isTrusted || ui?.isResizing()) return;
      ptrScratch.clientY = e.clientY;
      ptrScratch.clientX = e.clientX;
      ptrScratch.viewportWidth = window.innerWidth;
      ptrScratch.buttons = e.buttons;
      ptrScratch.altKey = e.altKey;
      ptrScratch.ctrlKey = e.ctrlKey;
      ptrScratch.shiftKey = e.shiftKey;
      ptrScratch.metaKey = e.metaKey;
      ptrScratch.timestamp = e.timeStamp || performance.now();
      intent.onPointerMove(ptrScratch);
    },
    { passive: true },
  );

  // Global Alt+/ to reveal Hover Bar and jump straight into fuzzy search even while hidden
  window.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (!e.isTrusted || e.repeat || e.isComposing) return;
      if (
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        (e.key !== "/" && e.code !== "Slash")
      ) {
        return;
      }
      if (intent.isVisible()) return;
      if (!settings.globalSearchShortcut) return;
      if (siteRule === "disabled" || isSuppressedNow()) return;
      if (document.querySelector("dialog:modal") !== null) return;
      const target = (e.composedPath?.()[0] ?? document.activeElement) as Element | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      pendingFocusFirst = false;
      pendingOpenSearch = true;
      const shown = intent.forceShow();
      if (!shown) {
        pendingOpenSearch = false;
      }
    },
    { capture: true },
  );

  const COMMAND_REPEAT_SUPPRESS_MS = 550;
  let lastToggleCmdAt = 0;

  window.addEventListener(
    "pointerdown",
    (e: PointerEvent) => {
      if (!e.isTrusted || ui?.isResizing()) return;
      if (!intent.isCommandOpen()) return;
      if (e.target instanceof Element && e.target.tagName.toLowerCase() === "hoverbar-root") {
        return;
      }
      intent.forceHide();
    },
    { passive: true },
  );

  document.documentElement.addEventListener(
    "mouseout",
    (e: MouseEvent) => {
      if (!e.isTrusted || ui?.isResizing()) return;
      const topExitThreshold = Math.max(settings.triggerZonePx + 4, 12);
      if (e.relatedTarget === null && e.clientY <= topExitThreshold) {
        if (
          intent.getState() === "hidden" &&
          settings.dwellMs === 0 &&
          settings.triggerMode !== "micro-handle" &&
          siteRule !== "disabled" &&
          !isSuppressedNow()
        ) {
          ptrScratch.clientY = 0;
          ptrScratch.clientX = e.clientX;
          ptrScratch.viewportWidth = window.innerWidth;
          ptrScratch.buttons = e.buttons;
          ptrScratch.altKey = e.altKey;
          ptrScratch.ctrlKey = e.ctrlKey;
          ptrScratch.shiftKey = e.shiftKey;
          ptrScratch.metaKey = e.metaKey;
          ptrScratch.timestamp = e.timeStamp || performance.now();
          intent.onPointerMove(ptrScratch);
          return;
        }
        intent.onViewportExitTop();
      }
    },
    { passive: true },
  );

  window.addEventListener(
    "dragover",
    (e: DragEvent) => {
      if (!e.isTrusted) return;
      const types = e.dataTransfer?.types;
      if (types && !types.includes("text/uri-list") && !types.includes("text/x-moz-url")) return;
      intent.onPageLinkDragNearTop(e.clientY);
    },
    { passive: true },
  );

  document.addEventListener("fullscreenchange", syncSuppression, { passive: true });
  document.addEventListener("pointerlockchange", syncSuppression, { passive: true });

  chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !msg || typeof msg !== "object") return;
    const push = msg as BgPushEvent;
    switch (push.type) {
      case "BOOKMARKS_UPDATED":
        ui?.markBookmarksDirty(push.revision, push.swEpoch);
        break;
      case "BOOKMARK_CLIPBOARD_UPDATED":
        ui?.updateBookmarkClipboard(push.clipboard ?? null);
        break;
      case "SETTINGS_UPDATED":
        syncingFromRemote = true;
        try {
          settings = sanitizeSettings(push.settings);
          siteRule = resolveSiteRule(hostname, settings.siteRules);
          // Sync suppression BEFORE updateConfig so pinned bars never briefly flash in fullscreen
          syncSuppression();
          intent.updateConfig(settings, siteRule);
          if (ui) {
            ui.setDisabledOrSuppressed(siteRule === "disabled" || isSuppressedNow());
            ui.applySettings(settings);
          } else if (
            siteRule !== "disabled" &&
            !isSuppressedNow() &&
            (settings.triggerMode === "micro-handle" || settings.showMicroHandle)
          ) {
            ensureUI();
          }
        } finally {
          syncingFromRemote = false;
        }
        break;
      case "BROWSER_THEME_UPDATED":
        currentBrowserTheme = push.theme ?? null;
        ui?.setBrowserTheme(currentBrowserTheme);
        break;
      case "EXTENSIONS_UPDATED":
        ui?.handleExtensionsUpdated(push.permissionGranted);
        break;
      case "ZOOM_CHANGED":
        currentZoom = push.zoom || 1;
        intent.setZoom(currentZoom);
        ui?.setZoom(currentZoom, true);
        break;
      case "COMMAND_TOGGLE_BAR": {
        const now = Date.now();
        const elapsed = now - lastToggleCmdAt;
        lastToggleCmdAt = now;
        if (elapsed < COMMAND_REPEAT_SUPPRESS_MS) {
          break;
        }
        const wasVisible = intent.isVisible();
        const wasPinned = intent.isPinned();
        if (!wasVisible) {
          // Respect disabled, suppressed, and host dialog:modal via intent.toggleByCommand() — single show() call!
          pendingFocusFirst = true;
        }
        const opened = intent.toggleByCommand();
        if (wasVisible && !opened && wasPinned) {
          persistGlobalPinIfNeeded(false);
        } else if (!opened) {
          pendingFocusFirst = false;
        }
        break;
      }
      case "COMMAND_TOGGLE_PIN": {
        if (siteRule === "disabled") {
          sendResponse({ pinned: false, supported: false });
          break;
        }
        const prev = intent.isPinned();
        const pinned = intent.togglePin();
        if (pinned !== prev) persistGlobalPinIfNeeded(pinned);
        sendResponse({ pinned, supported: true });
        break;
      }
      case "QUERY_PIN_STATE":
        sendResponse({ pinned: intent.isPinned(), supported: siteRule !== "disabled" });
        break;
      case "TAB_URL_CHANGED":
        ui?.updateCurrentPageBookmark(push.url, push.currentPageBookmark);
        break;
    }
  });

  chrome.runtime
    .sendMessage({ type: "GET_SETTINGS" } satisfies BgRequest)
    .then((res: { ok?: boolean; data?: SettingsWithZoom } | undefined) => {
      if (!res?.ok || !res.data) return;
      syncingFromRemote = true;
      try {
        settings = sanitizeSettings(res.data.settings);
        currentZoom = res.data.zoom || 1;
        if (res.data.browserTheme !== undefined) {
          currentBrowserTheme = res.data.browserTheme ?? null;
        }
        siteRule = resolveSiteRule(hostname, settings.siteRules);
        intent.setZoom(currentZoom);
        // Sync suppression BEFORE updateConfig so pinned bars never flash in fullscreen
        syncSuppression();
        intent.updateConfig(settings, siteRule);
        if (ui) {
          ui.setBrowserTheme(currentBrowserTheme);
          ui.applySettings(settings);
        } else if (
          siteRule !== "disabled" &&
          !isSuppressedNow() &&
          (settings.triggerMode === "micro-handle" || settings.showMicroHandle)
        ) {
          ensureUI();
        }
      } finally {
        syncingFromRemote = false;
      }
    })
    .catch(() => {
      // Extension context may be invalidated during dev reload
    });
}

bootstrap();
