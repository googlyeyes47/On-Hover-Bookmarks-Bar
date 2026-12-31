import {
  extractHostname,
  formatTooltipUrl,
  isBookmarkUpdateNewer,
  resolveClickDisposition,
  resolveSiteRuleDetailed,
  sanitizeSettings,
  stripControlChars,
} from "../shared/defaults";
import {
  appendHighlightedText,
  appendQueryHighlightedText,
  applyStudioThemeToDocument,
  clearNode,
  createMonogramIcon,
  el,
} from "../shared/dom";
import {
  makeBookmarkSvg,
  makeBrandSvg,
  makeFolderSvg,
  makeInfoSvg,
  makePinOutlineSvg,
  makeProfileIconSvg,
  makePuzzleSvg,
  makeSearchSvg,
  makeSettingsSvg,
  makeSlidersSvg,
  makeStarSvg,
} from "../shared/icons";
import { formatShortcutChord } from "../shared/shortcuts";
import type {
  ApplyExtensionProfileResult,
  BgPushEvent,
  BgRequest,
  BookmarkNode,
  BrowserThemeColors,
  CustomStylePreset,
  ExtensionProfile,
  ExtensionsSortMode,
  ExtensionsStatePayload,
  FolderSummary,
  HighlightRange,
  InitStatePayload,
  InstalledExtensionInfo,
  OpenDisposition,
  SearchResultItem,
  Settings,
  SiteRuleMode,
  TriggerExtensionShortcutResult,
  UndoExtensionProfileResult,
} from "../shared/types";
import { createStyleDrawer, type StyleDrawerController } from "./style-drawer";

const BASE64_RE = /^[A-Za-z0-9+/=]+$/;

async function sendBg<T>(req: BgRequest): Promise<T> {
  const res = (await chrome.runtime.sendMessage(req)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!res?.ok) throw new Error(res && "error" in res ? res.error : "RPC error");
  return res.data;
}

function faviconNode(faviconData?: string, monogram?: string, hue?: number): HTMLElement {
  const wrap = el("span", { className: "row-icon" });
  const fallback = () => {
    clearNode(wrap);
    wrap.appendChild(createMonogramIcon(monogram || "•", hue ?? 215, 16));
  };
  if (faviconData && BASE64_RE.test(faviconData)) {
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
  if (iconBase64 && BASE64_RE.test(iconBase64)) {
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
    const tabTitle = stripControlChars(tab?.title ?? "").trim();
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
    const initialPresetsList: CustomStylePreset[] = Array.isArray(initialCustomPresets)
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
    let styleDrawerController: StyleDrawerController | null = null;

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

    const applySettingPatch = async (patch: Partial<Settings>) => {
      try {
        const prevFolderIconStyle = currentSettings.folderIconStyle;
        const prevShowFolderBadges = currentSettings.showFolderBadges;
        const updated = await sendBg<Settings>({ type: "UPDATE_SETTINGS", patch });
        currentSettings = updated;
        syncAppearance(currentSettings);
        styleDrawerController?.syncSettings(currentSettings);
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
    let extensionsLoadError: string | null = null;
    let extensionsNativeBridgePermissionGranted = false;
    let extensionsItems: InstalledExtensionInfo[] = [];
    let pinnedExtensionIds: string[] = [];
    let extensionProfiles: ExtensionProfile[] = [];
    let activeExtensionProfileId: string | null = null;
    let extLoadSeq = 0;
    let extLoadInFlight = false;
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
      toastMsgEl.textContent = stripControlChars(message);
      if (action) {
        toastActionsEl.appendChild(
          el(
            "button",
            {
              className: "pop-toast-undo",
              type: "button",
              on: {
                click: () => {
                  void action.onClick();
                },
              },
            },
            el("span", { className: "pop-btn-label", text: stripControlChars(action.label) }),
          ),
        );
      }
      scheduleToastDismiss(durationMs);
    };

    const extCountLabel = el("span", { className: "pop-btn-label" });
    const extCountBadge = el("span", { className: "mode-count" }, extCountLabel);
    extCountBadge.hidden = true;

    const tabBookmarksBtn = el(
      "button",
      {
        id: "hb-pop-tab-bookmarks",
        className: "mode-tab",
        type: "button",
        attrs: {
          role: "tab",
          "aria-selected": "true",
          "aria-controls": "hb-pop-tabpanel",
          tabindex: "0",
        },
      },
      el("span", { className: "mode-tab-label", text: "Bookmarks" }),
    );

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
      el("span", { className: "mode-tab-label", text: "Extensions" }),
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
      if (extensionsLoadError || !extensionsPermissionGranted) {
        extCountBadge.hidden = true;
        extCountLabel.textContent = "";
        return;
      }
      const enabledCount = extensionsItems.filter((ext) => !ext.isSelf && ext.enabled).length;
      extCountLabel.textContent = String(enabledCount);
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
          el(
            "button",
            {
              id: "hb-popup-bm-back-btn",
              className: "btn-small bm-crumb-back",
              type: "button",
              on: {
                click: () => {
                  folderStack.pop();
                  renderFolder();
                },
              },
            },
            el("span", { className: "pop-btn-label", text: "← Back" }),
          ),
        );
      }
      const safeTitle = stripControlChars(titleText);
      mainWrap.appendChild(
        el("span", {
          className: "bm-crumb-title",
          text: safeTitle,
          title: safeTitle,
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
        makeBookmarkSvg(12),
        el("span", { className: "pop-btn-label", text: "Bookmark Manager" }),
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
        const safeTitle = stripControlChars(item.title);
        const safeUrl = item.url ? formatTooltipUrl(item.url) : "";

        const row = el(
          "button",
          {
            id: `hb-pop-opt-${rowIdx}`,
            className: "row",
            type: "button",
            title: safeUrl || safeTitle,
            attrs: { role: "option", "aria-selected": String(isSelected) },
            dataset: { selected: String(isSelected), id: item.id },
          },
          isFolder
            ? el(
                "span",
                { className: "row-icon" },
                makeFolderSvg(16, currentSettings.folderIconStyle),
              )
            : faviconNode(item.faviconData, item.monogram, item.hue),
          el(
            "span",
            { className: "row-text" },
            el("span", { className: "row-title", text: safeTitle }),
            item.url
              ? el("span", { className: "row-sub", text: safeUrl, attrs: { dir: "ltr" } })
              : null,
          ),
          isFolder && currentSettings.showFolderBadges
            ? el(
                "span",
                {
                  className: "row-badge",
                  attrs: { "aria-label": `${childCount} items` },
                },
                el("span", { className: "pop-btn-label", text: String(childCount) }),
              )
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
          const safeTitle = stripControlChars(hit.title);
          appendMatchText(
            titleSpan,
            safeTitle,
            safeTitle === hit.title ? hit.titleMatches : undefined,
            query,
          );

          const subSpan = el("span", { className: "row-sub" });
          if (hit.folderPath) {
            const safeFolderPath = stripControlChars(hit.folderPath);
            appendMatchText(
              subSpan,
              safeFolderPath,
              safeFolderPath === hit.folderPath ? hit.folderMatches : undefined,
              query,
            );
            subSpan.appendChild(document.createTextNode(" · "));
          }
          const safeUrl = formatTooltipUrl(hit.url);
          const urlSpan = el("span", { attrs: { dir: "ltr" } });
          appendQueryHighlightedText(urlSpan, safeUrl, query, "hb-match");
          subSpan.appendChild(urlSpan);

          const row = el(
            "button",
            {
              id: `hb-pop-opt-${rowIdx}`,
              className: "row",
              type: "button",
              title: safeUrl,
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
      if (!force && (extensionsLoaded || extLoadInFlight)) return;
      const seq = ++extLoadSeq;
      extLoadInFlight = true;
      try {
        const state = await sendBg<ExtensionsStatePayload>({ type: "GET_EXTENSIONS_STATE" });
        if (seq !== extLoadSeq) return;
        extensionsLoaded = true;
        extensionsLoadError = null;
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
      } catch (err) {
        if (seq !== extLoadSeq) return;
        extensionsLoaded = true;
        extensionsLoadError =
          err instanceof Error && err.message.trim()
            ? stripControlChars(err.message.trim())
            : "Unable to load installed extensions.";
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
      } finally {
        if (seq === extLoadSeq) {
          extLoadInFlight = false;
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

      if (
        ext.enabled &&
        !ext.isSelf &&
        !ext.shortcut &&
        currentSettings.nativeBridgeEnabled &&
        extensionsNativeBridgePermissionGranted &&
        /Windows/i.test(navigator.userAgent)
      ) {
        if (closingForShortcut) return;
        closingForShortcut = true;
        void sendBg<TriggerExtensionShortcutResult>({
          type: "OPEN_EXTENSION_POPUP",
          id: ext.id,
          delayMs: 120,
        }).catch(() => {});
        window.setTimeout(() => window.close(), 25);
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
          makeProfileIconSvg(profile.icon, 12),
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
        makeSettingsSvg(12),
        el("span", { className: "pop-btn-label", text: "Manage" }),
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

      if (extensionsLoadError) {
        crumbEl.classList.remove("ext-crumb");
        crumbEl.appendChild(el("span", { text: "Extensions · Unable to load" }));
        listEl.appendChild(
          el(
            "div",
            { className: "ext-empty", attrs: { role: "status" } },
            el("span", { text: extensionsLoadError }),
            el(
              "div",
              { className: "ext-perm-actions" },
              el(
                "button",
                {
                  className: "btn-primary",
                  type: "button",
                  on: {
                    click: () => {
                      extensionsLoadError = null;
                      extensionsLoaded = false;
                      renderExtensions();
                      void loadExtensionsState(true);
                    },
                  },
                },
                el("span", { className: "pop-btn-label", text: "Retry" }),
              ),
              el(
                "button",
                {
                  className: "btn-small",
                  type: "button",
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
                },
                el("span", { className: "pop-btn-label", text: "Manage in Chrome" }),
              ),
            ),
          ),
        );
        syncActiveDescendant();
        return;
      }

      if (!extensionsPermissionGranted) {
        crumbEl.classList.remove("ext-crumb");
        crumbEl.appendChild(el("span", { text: "Extensions · Access required" }));

        const enableBtn = el(
          "button",
          {
            className: "btn-primary ext-perm-primary",
            type: "button",
          },
          el("span", { className: "pop-btn-label", text: "Enable Extensions Access" }),
        );
        enableBtn.addEventListener("click", () => {
          if (permRequestPending) return;
          permRequestPending = true;
          enableBtn.disabled = true;
          const finish = () => {
            permRequestPending = false;
            enableBtn.disabled = false;
          };
          const requestAccess = async (): Promise<boolean> => {
            if (typeof chrome.permissions?.contains === "function") {
              try {
                if (await chrome.permissions.contains({ permissions: ["management"] })) {
                  return true;
                }
              } catch {
                // Fall through to permission request
              }
            }
            if (typeof chrome.permissions?.request !== "function") {
              return false;
            }
            return chrome.permissions
              .request({ permissions: ["management", "offscreen"] })
              .catch(() => chrome.permissions.request({ permissions: ["management"] }))
              .catch(() => false);
          };
          void requestAccess()
            .then(async (granted) => {
              if (granted) {
                extensionsPermissionGranted = true;
                extensionsLoadError = null;
                await loadExtensionsState(true);
              } else {
                showToast("Extensions access was not granted.", undefined, 4000);
                finish();
              }
            })
            .catch(() => {
              showToast("Could not request extensions access.", undefined, 4000);
              finish();
            })
            .finally(() => {
              permRequestPending = false;
            });
        });

        const settingsBtn = el(
          "button",
          {
            className: "btn-small",
            type: "button",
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
          },
          el("span", { className: "pop-btn-label", text: "Extensions Settings →" }),
        );

        const permCard = el(
          "div",
          { className: "ext-perm-card" },
          el(
            "div",
            { className: "ext-perm-badge", attrs: { "aria-hidden": "true" } },
            makePuzzleSvg(20, true),
          ),
          el("h2", { className: "ext-perm-title", text: "Manage Extensions Anywhere" }),
          el("p", {
            className: "ext-perm-copy",
            text: "Grant extensions access to toggle extensions and open their settings — works even on chrome:// and New Tab pages.",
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

      const showDisabledChip = el(
        "button",
        {
          className: "ext-crumb-chip",
          type: "button",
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
        },
        el("span", { className: "pop-btn-label", text: "Show disabled" }),
      );

      const manageAllBtn = el(
        "button",
        {
          className: "btn-small ext-manage-btn",
          type: "button",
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
        },
        el("span", { className: "pop-btn-label", text: "Manage All" }),
      );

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
            el(
              "button",
              {
                className: "btn-small",
                type: "button",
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
              },
              el("span", { className: "pop-btn-label", text: "Manage in Chrome" }),
            ),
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
            ? el(
                "button",
                {
                  className: "btn-small",
                  type: "button",
                  on: {
                    click: () => {
                      currentSettings = { ...currentSettings, extensionsShowDisabled: true };
                      renderExtensions();
                      void applySettingPatch({ extensionsShowDisabled: true });
                    },
                  },
                },
                el("span", { className: "pop-btn-label", text: "Show disabled" }),
              )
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
          ? el(
              "kbd",
              {
                className: "ext-row-kbd",
                title: `Shortcut: ${formatShortcutChord(ext.shortcut, { style: "full" })}`,
                attrs: {
                  "aria-label": formatShortcutChord(ext.shortcut, { style: "aria" }),
                },
              },
              el("span", {
                className: "kbd-label",
                text: formatShortcutChord(ext.shortcut, { style: "badge" }),
              }),
            )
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
              makeStarSvg(isPinned, 14),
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
              makeSettingsSvg(14),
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
            el(
              "span",
              { className: "ext-section-count" },
              el("span", { className: "pop-btn-label", text: String(count) }),
            ),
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
      } else if (extensionsLoadError) {
        extensionsLoadError = null;
        extensionsLoaded = false;
        renderExtensions();
        void loadExtensionsState(true);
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

    // Quick Appearance Drawer (modularized in ./style-drawer.ts)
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
            styleDrawer.setOpen(!styleDrawer.isOpen());
          },
        },
      },
      makeSlidersSvg(),
      el("span", { className: "pop-btn-label", text: "Style" }),
    );

    const styleDrawer = createStyleDrawer({
      initialSettings: currentSettings,
      initialCustomPresets: initialPresetsList,
      onPatchSettings: applySettingPatch,
      onOpenOptionsSection: openOptionsSection,
      onOpenChange: (open) => {
        styleToggleBtn.setAttribute("aria-expanded", String(open));
      },
      onRequestClose: () => {
        styleToggleBtn.focus();
      },
    });
    styleDrawerController = styleDrawer;
    const drawerCollapse = styleDrawer.collapseEl;

    const header = el(
      "header",
      { className: "header" },
      el(
        "div",
        { className: "brand" },
        makeBrandSvg(),
        el("span", { className: "pop-btn-label", text: "Hover Bar" }),
        el(
          "span",
          { className: "badge" },
          el("span", {
            className: "badge-label",
            text: init.wasmActive ? "Rust WASM" : "TS Engine",
          }),
        ),
      ),
      el(
        "div",
        { className: "header-actions" },
        styleToggleBtn,
        el(
          "button",
          {
            className: "btn-small",
            type: "button",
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
          },
          el("span", { className: "pop-btn-label", text: "Try" }),
        ),
        el(
          "button",
          {
            className: "btn-small",
            type: "button",
            on: { click: () => void openOptions() },
          },
          el("span", { className: "pop-btn-label", text: "Settings" }),
        ),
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

      const pinLabelEl = el("span", {
        className: "pop-btn-label",
        text: isPinned ? "Pinned" : "Pin Bar",
      });
      const pinBtn = el(
        "button",
        {
          className: "action-btn",
          type: "button",
          attrs: { "aria-pressed": String(isPinned) },
        },
        makePinOutlineSvg(),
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

      const bmRemoveBtn = el(
        "button",
        {
          className: "btn-danger",
          type: "button",
        },
        el("span", { className: "pop-btn-label", text: "Remove" }),
      );
      const bmSaveBtn = el(
        "button",
        {
          className: "btn-primary",
          type: "submit",
        },
        el("span", { className: "pop-btn-label", text: "Save" }),
      );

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

      const bookmarkLabelEl = el("span", { className: "pop-btn-label" });
      const bookmarkBtn = el(
        "button",
        {
          className: "action-btn",
          type: "button",
        },
        bookmarkLabelEl,
      );

      const syncBookmarkUiLocal = () => {
        const isBookmarked = currentBookmark !== null;
        bookmarkLabelEl.textContent = isBookmarked ? "★ Edit Bookmark" : "☆ Bookmark Page";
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
          bookmarkBtn.title = `Save this page to ${stripControlChars(activeFolderTitle)}`;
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
            text: stripControlChars(folder.path || folder.title),
            attrs: { value: folder.id },
          });
          if (folder.id === selectedParentId) hasSelected = true;
          bmFolderSelect.appendChild(opt);
        }
        if (!hasSelected && selectedParentId) {
          bmFolderSelect.appendChild(
            el("option", {
              text: stripControlChars(activeFolderTitle) || "Current Folder",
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
        makeInfoSvg(),
        el(
          "span",
          undefined,
          "Restricted browser page — press ",
          el(
            "kbd",
            { className: "kbd" },
            el("span", { className: "kbd-label", text: shortcutLabel }),
          ),
          " anytime to open this popup.",
        ),
      );
    }

    const browserCard = el(
      "main",
      { className: "card browser-card" },
      el("div", { className: "search-box" }, makeSearchSvg(14, "search-icon"), searchInput),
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
        extensionsLoadError = null;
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
        extensionsLoadError = null;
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
        styleDrawerController?.syncSettings(currentSettings);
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
        styleDrawerController?.syncCustomPresets(ev.presets);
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
