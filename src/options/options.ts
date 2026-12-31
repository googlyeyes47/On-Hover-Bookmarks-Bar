import {
  BROWSER_THEME_PRESET_MAP,
  CURATED_VISUAL_PRESETS,
  DEFAULT_SETTINGS,
  extractVisualStylePatch,
  isBookmarkUpdateNewer,
  MAX_CUSTOM_PRESET_NAME_LEN,
  MAX_CUSTOM_PRESETS,
  matchesSizePreset,
  matchesVisualPreset,
  normalizeHostnameInput,
  SIZE_PRESETS,
  sanitizeAccentHex,
  sanitizeCustomPresets,
  sanitizeSettings,
} from "../shared/defaults";
import {
  ACCENT_PRESET_OPTIONS,
  appendQueryHighlightedText,
  applyStudioThemeToDocument,
  attachTactileTilt,
  clearNode,
  deriveAccentTokens,
  el,
  isEyeDropperSupported,
  resolveEffectiveSurfaceTokens,
  sampleScreenHex,
  svgIcon,
} from "../shared/dom";
import {
  makeCheckSvg,
  makeChevronDownSvg,
  makeCloseSvg,
  makeExternalLinkSvg,
  makeFolderSvg,
  makeMotionCurveSvg,
  makePinOutlineSvg,
  makePlusSvg,
  makePuzzleSvg,
  makeRefreshSvg,
  makeSearchSvg,
  makeSettingsSvg,
} from "../shared/icons";
import { STUDIO_THEME_OPTIONS } from "../shared/studio-themes";
import type {
  AccentPreset,
  BarBorderStyle,
  BgPushEvent,
  BrowserThemeColors,
  CustomStylePreset,
  FolderIconStyle,
  FolderSummary,
  ForceSyncBookmarksResult,
  InitStatePayload,
  MenuItemDensity,
  Settings,
  SettingsWithZoom,
  SiteRuleMode,
  StudioThemeMode,
} from "../shared/types";
import { createExtensionsStudioPanel, parseExtensionsHash } from "./extensions-studio";
import {
  createLivePreview,
  DEPTH_STAGE_LABELS,
  type ExtSubTabId,
  FONT_WEIGHT_CSS_VALUES,
  MOTION_STAGE_LABELS,
  type OptionsControlBuilders,
  type SearchableCardMeta,
  type SearchableRow,
  sendBg,
  setUiLabelText,
  type TabId,
  uiLabel,
} from "./live-preview";
import { createThemeGallerySection } from "./theme-gallery";

const MAX_IMPORT_BYTES = 256 * 1024;
const MAX_WORKSPACES = 12;

const TAB_ORDER: readonly TabId[] = [
  "appearance",
  "behavior",
  "bookmarks",
  "extensions",
  "workspaces",
  "sites",
  "backup",
];

const HASH_TAB_ALIASES: Record<string, TabId> = {
  folders: "workspaces",
  advanced: "backup",
};

const SECTION_RESET_KEYS: Record<TabId, ReadonlyArray<keyof Settings>> = {
  appearance: [
    "studioTheme",
    "visualStyle",
    "themeMode",
    "themeSurfaceMode",
    "themePresetId",
    "surfaceTexture",
    "customBarHex",
    "customMenuHex",
    "customTextHex",
    "matchDropdownTheme",
    "barLayout",
    "shadowPreset",
    "shadowIntensityPct",
    "depth3d",
    "accentPreset",
    "accentCustomHex",
    "glassBlurPx",
    "glassOpacityPct",
    "glassTint",
    "showHairlineBorder",
    "barBorderStyle",
    "barBorderWidthPx",
    "barBorderCustomHex",
    "showBarBottomOutline",
    "floatingOffsetYPx",
    "cornerRadiusPx",
    "density",
    "barAlignment",
    "overflowMode",
    "barHeightPx",
    "barMaxWidthPct",
    "allowCornerResize",
    "showCornerResizeIcon",
    "cornerResizeStyle",
    "cornerResizeOpacityPct",
    "cornerResizeThicknessPx",
    "barPaddingXPx",
    "fontSizePx",
    "fontWeight",
    "iconSizePx",
    "itemPaddingXPx",
    "itemMaxWidthPx",
    "itemGapPx",
    "itemRadiusPx",
    "showFavicons",
    "folderIconStyle",
    "showLegacyThemes",
    "themeEffectsEnabled",
    "themeEffectsAnimated",
    "themeEffectIntensityPct",
    "themeEffectsByTheme",
    "themeEffectsStaticIds",
  ],
  behavior: [
    "triggerMode",
    "showMicroHandle",
    "dwellMs",
    "closeDelayMs",
    "triggerZonePx",
    "modifierKey",
    "doubleClickPin",
    "pinScope",
    "globalPinned",
    "suppressInFullscreen",
    "motionStyle",
    "animationMs",
    "tooltipDelayMs",
  ],
  bookmarks: [
    "defaultClickAction",
    "autoHideOnBackgroundOpen",
    "bulkOpenWarnThreshold",
    "tooltipMode",
    "quickBookmarkMode",
    "frecencyRanking",
    "globalSearchShortcut",
    "menuItemDensity",
    "menuMaxWidthPx",
    "showSearchButton",
    "showQuickBookmarkButton",
    "showPinButton",
    "showSettingsButton",
    "showFolderBadges",
    "showWorkspaceSwitcher",
  ],
  extensions: [
    "showExtensionsButton",
    "extensionsExpandOnHover",
    "extensionsCornerHover",
    "extensionsViewMode",
    "extensionsShowDisabled",
    "extensionsSortMode",
    "showPinnedExtensionsOnBar",
    "pinnedBarMaxCount",
    "extensionClickAction",
    "nativeBridgeEnabled",
  ],
  workspaces: ["rootFolderId", "workspaceFolderIds"],
  sites: ["siteRules"],
  backup: [],
};

const SITE_MODE_OPTIONS: ReadonlyArray<readonly [Exclude<SiteRuleMode, "default">, string]> = [
  ["modifier-only", "Modifier + Hover"],
  ["disabled", "Disabled"],
  ["pinned", "Pinned Open"],
];

function isTabId(raw: string): raw is TabId {
  return (TAB_ORDER as readonly string[]).includes(raw);
}

function formatSyncedTimestamp(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return "Synced just now";
  if (Date.now() - ts < 60_000) return "Synced just now";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `Synced ${hh}:${mm}`;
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
    case "extensions":
      return makePuzzleSvg(15);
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

async function initOptions(): Promise<void> {
  const app = document.getElementById("app");
  if (!app) return;

  const statusMsgEl = el("span", { className: "status-msg" });
  const statusActionBtn = el("button", {
    className: "status-action-btn",
    type: "button",
    attrs: { hidden: "" },
  }) as HTMLButtonElement;
  let statusActionHandler: (() => void) | null = null;
  statusActionBtn.addEventListener("click", () => {
    const fn = statusActionHandler;
    statusActionHandler = null;
    statusActionBtn.hidden = true;
    if (fn) fn();
  });

  const statusEl = el(
    "div",
    {
      className: "status",
      attrs: { role: "status", "aria-live": "polite", hidden: "" },
    },
    statusMsgEl,
    statusActionBtn,
  );
  document.body.appendChild(statusEl);
  let statusTimer: number | null = null;
  const flash = (
    msg: string,
    opts?: { durationMs?: number; actionLabel?: string; onAction?: () => void },
  ) => {
    statusMsgEl.textContent = msg;
    if (opts?.actionLabel && opts.onAction) {
      setUiLabelText(statusActionBtn, opts.actionLabel);
      statusActionBtn.hidden = false;
      statusActionHandler = opts.onAction;
    } else {
      statusActionBtn.hidden = true;
      statusActionHandler = null;
    }
    statusEl.hidden = false;
    if (statusTimer !== null) window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => {
      statusEl.hidden = true;
      statusActionBtn.hidden = true;
      statusActionHandler = null;
    }, opts?.durationMs ?? 2200);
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

  let customPresets: CustomStylePreset[] = [];
  let renderCustomLooksFn = () => {};

  try {
    const settingsRes = await sendBg<SettingsWithZoom>({ type: "GET_SETTINGS" });
    settings = sanitizeSettings(settingsRes.settings);
    initState = await sendBg<InitStatePayload>({ type: "GET_INIT_STATE", pageUrl: "" });
    currentBrowserTheme = settingsRes.browserTheme ?? initState.browserTheme ?? null;
    folders = await sendBg<FolderSummary[]>({ type: "GET_ALL_FOLDERS" });
    try {
      const rawCustom = await sendBg<CustomStylePreset[]>({ type: "GET_CUSTOM_PRESETS" });
      customPresets = sanitizeCustomPresets(rawCustom);
    } catch {
      customPresets = [];
    }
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

  // Apply the user's chosen Hover Bar v2.0 Settings Theme immediately (Warm Obsidian default)
  const syncStudioTheme = (s: Settings) => {
    applyStudioThemeToDocument(s.studioTheme, document, {
      settings: s,
      browserTheme: currentBrowserTheme,
    });
  };
  syncStudioTheme(settings);

  // Zero-teardown sync registries
  const syncControlFns: Array<(s: Settings, force: boolean) => void> = [];
  const searchableRows: SearchableRow[] = [];
  const searchableCards: SearchableCardMeta[] = [];
  const studioDrawers: Array<{
    drawerEl: HTMLElement;
    triggerBtn: HTMLButtonElement;
    bodyEl: HTMLElement;
    userOpen: boolean;
  }> = [];

  let isRecordingShortcutFn = (): boolean => false;

  const preview = createLivePreview(
    initState.items,
    () => darkMedia.matches,
    () => reducedMotionMedia.matches,
    () => settings,
    () => currentBrowserTheme,
    () => isRecordingShortcutFn(),
  );

  let syncAllControls = (_s: Settings, _force = false) => {};
  let syncSizePresetChips = (_s: Settings) => {};
  let syncGeometryRulerFn = (_s: Settings) => {};
  let refreshExtensionPermissionState = async () => {};
  let focusExtensionsSection = (_animate = true, _subTab?: ExtSubTabId) => {};
  let syncBookmarkSyncBanner = () => {};
  let rebuildRootFolderSelectOptions = () => {};
  let renderWorkspaceGridFn = () => {};

  let lastBookmarkRevision = initState.revision;
  let lastBookmarkEpoch = initState.swEpoch;
  let bookmarksRefreshSeq = 0;
  let bookmarksRefreshTimer: number | null = null;

  const scheduleBookmarksRefresh = (): void => {
    if (bookmarksRefreshTimer !== null) {
      window.clearTimeout(bookmarksRefreshTimer);
    }
    bookmarksRefreshTimer = window.setTimeout(() => {
      bookmarksRefreshTimer = null;
      void refreshBookmarksState();
    }, 40);
  };

  const refreshBookmarksState = async (opts?: { ignoreRevisionGuard?: boolean }): Promise<void> => {
    const seq = ++bookmarksRefreshSeq;
    try {
      const [nextInit, nextFolders] = await Promise.all([
        sendBg<InitStatePayload>({ type: "GET_INIT_STATE", pageUrl: "" }),
        sendBg<FolderSummary[]>({ type: "GET_ALL_FOLDERS" }),
      ]);
      if (seq !== bookmarksRefreshSeq) return;
      if (
        !opts?.ignoreRevisionGuard &&
        nextInit.swEpoch &&
        lastBookmarkEpoch &&
        nextInit.swEpoch === lastBookmarkEpoch &&
        nextInit.revision < lastBookmarkRevision
      ) {
        return;
      }
      initState = nextInit;
      folders = nextFolders;
      lastBookmarkRevision = nextInit.revision;
      if (nextInit.swEpoch) {
        lastBookmarkEpoch = nextInit.swEpoch;
      }
      rebuildRootFolderSelectOptions();
      renderWorkspaceGridFn();
      syncBookmarkSyncBanner();
      preview.setItems(nextInit.items);
    } catch {
      // Preserve current state if background SW is momentarily unavailable
    }
  };

  // Serialize patches & mutations with an ordered pending-patch overlay so rapid local writes
  // never revert each other AND concurrent external SETTINGS_UPDATED broadcasts are never dropped.
  let patchSeq = 0;
  const pendingPatches = new Map<number, Partial<Settings>>();

  const mergeWithPendingPatches = (base: Settings): Settings => {
    if (pendingPatches.size === 0) return base;
    let merged: Settings = base;
    for (const pending of pendingPatches.values()) {
      merged = sanitizeSettings({ ...merged, ...pending });
    }
    return merged;
  };

  const enqueueSettingsMutation = (
    rpc: () => Promise<Settings>,
    opts?: {
      optimisticPatch?: Partial<Settings>;
      forceFullSync?: boolean;
      onApplied?: (saved: Settings) => void;
      onError?: (err: unknown) => void;
    },
  ): Promise<void> => {
    const seq = ++patchSeq;
    if (opts?.optimisticPatch) {
      pendingPatches.set(seq, opts.optimisticPatch);
    }
    const prevRootFolderId = settings.rootFolderId;
    const nextOp = patchQueue
      .then(async () => {
        const saved = sanitizeSettings(await runLocalSave(rpc));
        pendingPatches.delete(seq);
        lastLocalSettingsJson = JSON.stringify(saved);
        settings = mergeWithPendingPatches(saved);
        syncAllControls(settings, Boolean(opts?.forceFullSync) && pendingPatches.size === 0);
        if (prevRootFolderId !== settings.rootFolderId) {
          void refreshBookmarksState({ ignoreRevisionGuard: true });
        }
        opts?.onApplied?.(saved);
      })
      .catch((err) => {
        pendingPatches.delete(seq);
        if (opts?.onError) {
          opts.onError(err);
        } else {
          flash(err instanceof Error ? err.message : "Could not save settings");
        }
      });
    patchQueue = nextOp;
    return nextOp;
  };

  const patch = (
    partial: Partial<Settings>,
    toastMsg = "Saved",
    toastOpts?: { durationMs?: number; actionLabel?: string; onAction?: () => void },
  ): Promise<void> => {
    settings = sanitizeSettings({ ...settings, ...partial });
    syncAllControls(settings, false);

    return enqueueSettingsMutation(
      () => sendBg<Settings>({ type: "UPDATE_SETTINGS", patch: partial }),
      {
        optimisticPatch: partial,
        onApplied: () => {
          flash(toastMsg, toastOpts);
        },
      },
    );
  };

  // Sync UI if settings, bookmarks, custom presets, or browser theme change externally
  chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
    if (sender.id !== chrome.runtime.id || !msg || typeof msg !== "object") return;
    const push = msg as BgPushEvent;
    if (push.type === "SETTINGS_UPDATED") {
      const next = sanitizeSettings(push.settings);
      const nextJson = JSON.stringify(next);
      const prevRootFolderId = settings.rootFolderId;
      if (localWriteInFlight > 0) {
        // Absorb external changes while preserving any still-in-flight local optimistic patches
        settings = mergeWithPendingPatches(next);
        syncAllControls(settings, false);
        return;
      }
      if (nextJson === lastLocalSettingsJson) {
        settings = next;
        syncStudioTheme(settings);
        return;
      }
      settings = next;
      syncAllControls(settings, false);
      if (prevRootFolderId !== next.rootFolderId) {
        void refreshBookmarksState({ ignoreRevisionGuard: true });
      }
    } else if (push.type === "CUSTOM_PRESETS_UPDATED") {
      customPresets = sanitizeCustomPresets(push.presets);
      renderCustomLooksFn();
    } else if (push.type === "BOOKMARKS_UPDATED") {
      if (
        !isBookmarkUpdateNewer(push.revision, push.swEpoch, lastBookmarkRevision, lastBookmarkEpoch)
      ) {
        return;
      }
      scheduleBookmarksRefresh();
    } else if (push.type === "BROWSER_THEME_UPDATED") {
      currentBrowserTheme = push.theme ?? null;
      syncStudioTheme(settings);
      syncAllControls(settings, false);
    } else if (push.type === "EXTENSIONS_UPDATED") {
      void refreshExtensionPermissionState();
    }
  });

  darkMedia.addEventListener("change", () => {
    syncStudioTheme(settings);
    preview.update(settings);
    syncAllControls(settings, false);
  });

  reducedMotionMedia.addEventListener("change", () => {
    syncAllControls(settings, false);
  });

  // ============================================================================
  // 1. Left Navigation Rail (Brand, Studio Theme Swatches, Search, 3 Groups × 7 Tabs)
  // ============================================================================
  const initialHash = window.location.hash.replace(/^#/, "");
  const initialExtSubTab = parseExtensionsHash(initialHash);
  const aliasedInitial = HASH_TAB_ALIASES[initialHash];
  let activeTab: TabId = initialExtSubTab
    ? "extensions"
    : isTabId(initialHash)
      ? initialHash
      : aliasedInitial
        ? aliasedInitial
        : "appearance";

  const extTabBadge = el("span", { className: "tab-badge", id: "hb-ext-rail-badge" }, uiLabel("0"));
  const wsTabBadge = el(
    "span",
    { className: "tab-badge" },
    uiLabel(`${settings.workspaceFolderIds.length}/${MAX_WORKSPACES}`),
  );
  const sitesTabBadge = el(
    "span",
    { className: "tab-badge" },
    uiLabel(String(Object.keys(settings.siteRules).length)),
  );

  const tabDefinitions: ReadonlyArray<{
    id: TabId;
    label: string;
    group?: string;
    badge?: HTMLElement;
  }> = [
    { id: "appearance", label: "Appearance", group: "APPEARANCE" },
    { id: "behavior", label: "Behavior & Motion", group: "EXPERIENCE" },
    { id: "bookmarks", label: "Bookmarks & Actions" },
    { id: "extensions", label: "Extensions", badge: extTabBadge },
    { id: "workspaces", label: "Workspaces", group: "WORKSPACE", badge: wsTabBadge },
    { id: "sites", label: "Per-Site Rules", badge: sitesTabBadge },
    { id: "backup", label: "Advanced & Backup" },
  ];

  const tabButtons = new Map<TabId, HTMLButtonElement>();
  const tabPanels = new Map<TabId, HTMLElement>();

  // Compact Settings Theme Swatch Switcher right in the left navigation rail
  const railThemeSwatchBtns = new Map<StudioThemeMode, HTMLButtonElement>();
  const railThemeSwatches = el("div", {
    className: "studio-theme-swatches",
    attrs: { role: "group", "aria-label": "Settings theme" },
  });

  for (const themeOpt of STUDIO_THEME_OPTIONS) {
    const btn = el("button", {
      className: "studio-theme-swatch",
      type: "button",
      title: `${themeOpt.label} — ${themeOpt.tagline}`,
      attrs: {
        "data-studio-theme-choice": themeOpt.id,
        "aria-label": `Settings theme: ${themeOpt.label}`,
        "aria-pressed": settings.studioTheme === themeOpt.id ? "true" : "false",
      },
      on: {
        click: () => {
          void patch({ studioTheme: themeOpt.id }, `Settings theme: ${themeOpt.label}`);
        },
      },
    }) as HTMLButtonElement;
    btn.style.setProperty("--swatch-bg", themeOpt.bg);
    btn.style.setProperty("--swatch-accent", themeOpt.accent);
    railThemeSwatchBtns.set(themeOpt.id, btn);
    railThemeSwatches.appendChild(btn);
  }

  syncControlFns.push((s) => {
    for (const [mode, btn] of railThemeSwatchBtns) {
      btn.setAttribute("aria-pressed", s.studioTheme === mode ? "true" : "false");
    }
  });

  const railThemeBar = el(
    "div",
    { className: "studio-theme-bar" },
    el("span", { className: "studio-theme-bar-label", text: "Theme" }),
    railThemeSwatches,
  );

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
    el("span", { className: "sidebar-search-icon" }, makeSearchSvg(14)),
    searchInput,
    el("span", { className: "sidebar-search-kbd", attrs: { "aria-hidden": "true" } }, uiLabel("/")),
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
    preview.setActiveTab(tabId);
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
    const extSubTab = parseExtensionsHash(hash);
    if (extSubTab) {
      focusExtensionsSection(true, extSubTab);
    } else if (isTabId(hash) && hash !== activeTab) {
      setActiveTab(hash, false, true);
    } else {
      const aliased = HASH_TAB_ALIASES[hash];
      if (aliased && aliased !== activeTab) {
        setActiveTab(aliased, false, true);
      }
    }
  });

  for (const def of tabDefinitions) {
    if (def.group) {
      tabList.appendChild(
        el("div", {
          className: "rail-group-label",
          text: def.group,
          attrs: { role: "presentation" },
        }),
      );
    }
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
    ) as HTMLButtonElement;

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

  const manifestVer = chrome.runtime.getManifest().version;
  const shortVer = manifestVer.split(".").slice(0, 2).join(".");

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
        el(
          "span",
          {
            className: "version-chip",
            title: `Hover Bar v${manifestVer}`,
          },
          uiLabel(`v${shortVer}`),
        ),
      ),
      el("p", { className: "brand-sub", text: "Settings" }),
      railThemeBar,
    ),
    searchWrap,
    tabList,
    el(
      "div",
      { className: "sidebar-footer" },
      el(
        "div",
        { className: "pill" },
        el("span", { className: "pill-dot", attrs: { "aria-hidden": "true" } }),
        uiLabel(initState.wasmActive ? "Rust/WASM Engine · Active" : "TS Fallback Engine · Active"),
      ),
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
        uiLabel("Open Playground"),
      ),
    ),
  );

  // ============================================================================
  // 2. Reusable Zero-Teardown Studio & Control Builders
  // ============================================================================
  const registerCard = (panelId: TabId, cardEl: HTMLElement, staticKeywords = "") => {
    searchableCards.push({ panelId, cardEl, staticKeywords: staticKeywords.toLowerCase() });
  };

  const countSectionModifications = (tabId: TabId, s: Settings): number => {
    const keys = SECTION_RESET_KEYS[tabId];
    let diff = 0;
    for (const key of keys) {
      if (JSON.stringify(s[key]) !== JSON.stringify(DEFAULT_SETTINGS[key])) {
        diff++;
      }
    }
    return diff;
  };

  const makeStudioPageHeader = (tabId: TabId, title: string, subtitle: string): HTMLElement => {
    const keys = SECTION_RESET_KEYS[tabId];
    const modPill = el(
      "span",
      {
        className: "studio-mod-pill",
        dataset: { modified: "false" },
      },
      uiLabel("Defaults"),
    );
    const resetSectionBtn = el(
      "button",
      {
        className: "btn btn-sm studio-reset-section-btn",
        type: "button",
        on: {
          click: () => {
            if (keys.length === 0) return;
            const prevSnapshot: Partial<Settings> = {};
            const resetPatch: Partial<Settings> = {};
            for (const key of keys) {
              (prevSnapshot as Record<string, unknown>)[key] = settings[key];
              (resetPatch as Record<string, unknown>)[key] = DEFAULT_SETTINGS[key];
            }
            void patch(resetPatch, `Reset ${title} to defaults`, {
              durationMs: 4500,
              actionLabel: "Undo",
              onAction: () => {
                void patch(prevSnapshot, `Restored ${title} settings`);
              },
            });
          },
        },
      },
      uiLabel("Reset Section"),
    ) as HTMLButtonElement;

    const actionsWrap =
      keys.length > 0
        ? el("div", { className: "studio-page-actions" }, modPill, resetSectionBtn)
        : null;

    if (keys.length > 0) {
      syncControlFns.push((s) => {
        const count = countSectionModifications(tabId, s);
        modPill.dataset.modified = count > 0 ? "true" : "false";
        setUiLabelText(modPill, count === 0 ? "All defaults" : `${count} modified`);
        resetSectionBtn.disabled = count === 0;
      });
    }

    return el(
      "header",
      { className: "studio-page-header" },
      el(
        "div",
        { className: "studio-page-heading" },
        el("h2", { className: "studio-page-title", text: title }),
        el("p", { className: "studio-page-sub", text: subtitle }),
      ),
      actionsWrap,
    );
  };

  const makeDisclosureDrawer = (
    title: string,
    metaText: string,
    defaultOpen = false,
  ): { drawerEl: HTMLElement; innerEl: HTMLElement } => {
    const bodyId = `hb-drawer-${++controlCounter}`;
    const innerEl = el("div", { className: "studio-drawer-inner" });
    const bodyEl = el("div", { className: "studio-drawer-body", id: bodyId }, innerEl);
    bodyEl.inert = !defaultOpen;
    const drawerEl = el("div", {
      className: "studio-drawer",
      dataset: { open: defaultOpen ? "true" : "false" },
    });
    const entry = {
      drawerEl,
      triggerBtn: el(
        "button",
        {
          className: "studio-drawer-trigger",
          type: "button",
          attrs: {
            "aria-expanded": defaultOpen ? "true" : "false",
            "aria-controls": bodyId,
          },
        },
        uiLabel(title),
        el(
          "span",
          { className: "studio-drawer-meta" },
          uiLabel(metaText),
          el("span", { className: "studio-drawer-chevron" }, makeChevronDownSvg(14)),
        ),
      ) as HTMLButtonElement,
      bodyEl,
      userOpen: defaultOpen,
    };

    entry.triggerBtn.addEventListener("click", () => {
      entry.userOpen = !entry.userOpen;
      drawerEl.dataset.open = entry.userOpen ? "true" : "false";
      entry.triggerBtn.setAttribute("aria-expanded", entry.userOpen ? "true" : "false");
      bodyEl.inert = !entry.userOpen;
    });

    drawerEl.appendChild(entry.triggerBtn);
    drawerEl.appendChild(bodyEl);
    studioDrawers.push(entry);
    return { drawerEl, innerEl };
  };

  const makeSelectRow = <K extends keyof Settings>(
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
  ) => {
    const id = `hb-opt-${++controlCounter}`;
    const select = el("select", { id }) as HTMLSelectElement;
    for (const [val, text] of options) {
      select.appendChild(el("option", { text, attrs: { value: val } }));
    }
    select.value = String(settings[key]);
    select.addEventListener("change", () => {
      void patch({ [key]: select.value } as Partial<Settings>);
      opts?.onChange?.(select.value);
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
      extSubPanel?: ExtSubTabId;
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
      const btn = el(
        "button",
        {
          className: "seg-option",
          type: "button",
          attrs: {
            role: "radio",
            "aria-checked": selected ? "true" : "false",
            tabindex: selected ? "0" : "-1",
          },
          on: {
            click: () => selectOption(val),
          },
        },
        uiLabel(text),
      );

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
      extSubPanel: opts?.extSubPanel,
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
      inputId?: string;
      keywords?: string;
      isDimmed?: (s: Settings) => boolean;
      dynamicDesc?: (s: Settings) => string;
      icon?: SVGSVGElement;
      extSubPanel?: ExtSubTabId;
      onBeforeChange?: (nextChecked: boolean, checkbox: HTMLInputElement) => boolean;
    },
  ) => {
    const id = opts?.inputId ?? `hb-opt-${++controlCounter}`;
    const checkbox = el("input", {
      id,
      className: "switch",
      type: "checkbox",
      attrs: { role: "switch" },
    }) as HTMLInputElement;
    checkbox.checked = Boolean(settings[key]);
    checkbox.addEventListener("change", () => {
      if (opts?.onBeforeChange?.(checkbox.checked, checkbox)) {
        return;
      }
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
      extSubPanel: opts?.extSubPanel,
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
      extSubPanel?: ExtSubTabId;
      stepButtons?: {
        step: number;
        decAriaLabel: string;
        incAriaLabel: string;
      };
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
      dataset: { settingKey: String(key) },
      attrs: {
        min: String(min),
        max: String(max),
        step: String(step),
        "aria-valuetext": formatValue(currentSettingVal),
      },
    }) as HTMLInputElement;
    input.value = String(toSlider(currentSettingVal));
    const valEl = el("span", { className: "range-val", text: formatValue(currentSettingVal) });

    let syncStepButtons = (_val: number) => {};
    let rangeWrap: HTMLElement;

    if (opts?.stepButtons) {
      const { step: btnStep, decAriaLabel, incAriaLabel } = opts.stepButtons;
      const decBtn = el(
        "button",
        {
          className: "range-step-btn",
          type: "button",
          dataset: { rangeStep: "dec", settingKey: String(key) },
          attrs: { "aria-label": decAriaLabel },
        },
        el("span", { className: "ui-label", text: "−", attrs: { "aria-hidden": "true" } }),
      );
      const incBtn = el(
        "button",
        {
          className: "range-step-btn",
          type: "button",
          dataset: { rangeStep: "inc", settingKey: String(key) },
          attrs: { "aria-label": incAriaLabel },
        },
        el("span", { className: "ui-label", text: "+", attrs: { "aria-hidden": "true" } }),
      );

      syncStepButtons = (val: number) => {
        decBtn.disabled = val <= min;
        incBtn.disabled = val >= max;
      };
      syncStepButtons(currentSettingVal);

      const applyStep = (delta: number) => {
        const cur = fromSlider(Number(input.value));
        const snapped = Math.round((cur + delta) / btnStep) * btnStep;
        const next = Math.max(min, Math.min(max, snapped));
        if (next === cur) return;
        input.value = String(toSlider(next));
        const formatted = formatValue(next);
        valEl.textContent = formatted;
        input.setAttribute("aria-valuetext", formatted);
        syncStepButtons(next);
        const draft: Settings = { ...settings, [key]: next };
        preview.update(draft);
        syncPresetCards(draft);
        syncSizePresetChips(draft);
        syncGeometryRulerFn(draft);
        void patch({ [key]: next } as Partial<Settings>);
      };

      decBtn.addEventListener("click", () => applyStep(-btnStep));
      incBtn.addEventListener("click", () => applyStep(btnStep));

      const stepper = el("div", { className: "range-stepper" }, decBtn, valEl, incBtn);
      rangeWrap = el("div", { className: "range-wrap range-wrap-stepper" }, input, stepper);
    } else {
      rangeWrap = el("div", { className: "range-wrap" }, input, valEl);
    }

    // 60fps live preview scrubbing on `input` (zero RPC overhead while dragging!)
    input.addEventListener("input", () => {
      const mapped = fromSlider(Number(input.value));
      const formatted = formatValue(mapped);
      valEl.textContent = formatted;
      input.setAttribute("aria-valuetext", formatted);
      syncStepButtons(mapped);
      const draft: Settings = { ...settings, [key]: mapped };
      preview.update(draft);
      syncPresetCards(draft);
      syncSizePresetChips(draft);
      syncGeometryRulerFn(draft);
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
      rangeWrap,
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
      extSubPanel: opts?.extSubPanel,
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
      syncStepButtons(val);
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

  const controlBuilders: OptionsControlBuilders = {
    nextControlId: (prefix: string) => `${prefix}-${++controlCounter}`,
    registerCard,
    makeStudioPageHeader,
    makeSelectRow,
    makeSegmentedRow,
    makeToggleRow,
    makeRangeRow,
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
  appearancePanel.appendChild(
    makeStudioPageHeader(
      "appearance",
      "Appearance",
      "Curate surface materials, saved looks, typography, and tactile geometry.",
    ),
  );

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

  // 3A-1. Saved Custom Looks Shelf (GET_CUSTOM_PRESETS / SAVE_CUSTOM_PRESET / DELETE_CUSTOM_PRESET)
  const customLookNameInput = el("input", {
    id: "hb-custom-look-name",
    type: "text",
    attrs: {
      maxlength: String(MAX_CUSTOM_PRESET_NAME_LEN),
      placeholder: "Name your current look…",
      "aria-label": "Custom look name",
      autocomplete: "off",
    },
  }) as HTMLInputElement;

  const customLooksCountEl = el("span", {
    className: "card-sub",
    text: `0 / ${MAX_CUSTOM_PRESETS} saved`,
  });

  const customLooksListEl = el("div", {
    className: "custom-looks-list",
    id: "hb-custom-looks-list",
  });

  let customLookBusy = false;
  const saveCustomLookBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm",
      id: "hb-save-custom-look-btn",
      type: "button",
    },
    uiLabel("Save Current Look"),
  ) as HTMLButtonElement;

  const resolveLookPreviewDots = (lookPatch: Partial<Settings>): [string, string] => {
    let surfaceHex = "#d2d6dc";
    if (lookPatch.themeSurfaceMode === "preset" && lookPatch.themePresetId) {
      surfaceHex = BROWSER_THEME_PRESET_MAP.get(lookPatch.themePresetId)?.barHex ?? surfaceHex;
    } else if (lookPatch.themeSurfaceMode === "custom" && lookPatch.customBarHex) {
      surfaceHex = sanitizeAccentHex(lookPatch.customBarHex, surfaceHex);
    } else if (lookPatch.themeMode === "dark") {
      surfaceHex = "#292a2d";
    } else if (lookPatch.themeMode === "light") {
      surfaceHex = "#f1f3f4";
    }
    const accentOpt = ACCENT_PRESET_OPTIONS.find((opt) => opt.id === lookPatch.accentPreset);
    const accentHex =
      lookPatch.accentPreset === "custom"
        ? sanitizeAccentHex(lookPatch.accentCustomHex, "#1a73e8")
        : (accentOpt?.swatchHex ?? "#1a73e8");
    return [surfaceHex, accentHex];
  };

  const renderCustomLooks = () => {
    clearNode(customLooksListEl);
    customLooksCountEl.textContent = `${customPresets.length} / ${MAX_CUSTOM_PRESETS} saved`;
    if (customPresets.length === 0) {
      customLooksListEl.appendChild(
        el("span", {
          className: "row-desc",
          text: "No saved custom looks yet. Tune any style below and save a reusable snapshot.",
        }),
      );
      return;
    }

    for (let idx = 0; idx < customPresets.length; idx++) {
      const look = customPresets[idx];
      if (!look) continue;
      const [surfaceHex, accentHex] = resolveLookPreviewDots(look.patch);
      const surfaceDot = el("span", { className: "custom-look-dot" });
      surfaceDot.style.setProperty("--look-dot", surfaceHex);
      const accentDot = el("span", { className: "custom-look-dot" });
      accentDot.style.setProperty("--look-dot", accentHex);

      const applyBtn = el(
        "button",
        {
          className: "custom-look-apply",
          type: "button",
          title: `Apply "${look.name}"`,
          on: {
            click: () => {
              void patch(look.patch, `Applied "${look.name}"`);
            },
          },
        },
        el(
          "span",
          { className: "custom-look-dots", attrs: { "aria-hidden": "true" } },
          surfaceDot,
          accentDot,
        ),
        uiLabel(look.name),
      );

      const deleteIdx = idx;
      const deleteBtn = el(
        "button",
        {
          className: "custom-look-delete",
          type: "button",
          title: `Delete "${look.name}"`,
          attrs: { "aria-label": `Delete saved look ${look.name}` },
          on: {
            click: async () => {
              if (deleteBtn.disabled) return;
              deleteBtn.disabled = true;
              try {
                const updated = await sendBg<CustomStylePreset[]>({
                  type: "DELETE_CUSTOM_PRESET",
                  id: look.id,
                });
                customPresets = sanitizeCustomPresets(updated);
                renderCustomLooks();
                const remaining =
                  customLooksListEl.querySelectorAll<HTMLButtonElement>(".custom-look-apply");
                const nextFocus =
                  remaining[Math.min(deleteIdx, remaining.length - 1)] ?? customLookNameInput;
                nextFocus.focus();
                flash(`Deleted "${look.name}"`);
              } catch (err) {
                deleteBtn.disabled = false;
                flash(err instanceof Error ? err.message : "Could not delete saved look");
              }
            },
          },
        },
        makeCloseSvg(11),
      );

      customLooksListEl.appendChild(
        el(
          "div",
          {
            className: "custom-look-chip",
            attrs: { "data-custom-look-id": look.id },
          },
          applyBtn,
          deleteBtn,
        ),
      );
    }
  };
  renderCustomLooksFn = renderCustomLooks;

  const handleSaveCustomLook = async () => {
    if (customLookBusy) return;
    const trimmed = customLookNameInput.value.trim().slice(0, MAX_CUSTOM_PRESET_NAME_LEN);
    if (!trimmed) {
      flash("Enter a name for your custom look");
      customLookNameInput.focus();
      return;
    }
    customLookBusy = true;
    saveCustomLookBtn.disabled = true;
    try {
      const updated = await sendBg<CustomStylePreset[]>({
        type: "SAVE_CUSTOM_PRESET",
        preset: {
          name: trimmed,
          patch: extractVisualStylePatch(settings),
        },
      });
      customPresets = sanitizeCustomPresets(updated);
      customLookNameInput.value = "";
      renderCustomLooks();
      flash(`Saved look "${trimmed}"`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not save custom look");
    } finally {
      customLookBusy = false;
      saveCustomLookBtn.disabled = false;
    }
  };

  saveCustomLookBtn.addEventListener("click", () => {
    void handleSaveCustomLook();
  });
  customLookNameInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      void handleSaveCustomLook();
    }
  });
  renderCustomLooks();

  const customLooksShelf = el(
    "div",
    { className: "custom-looks-shelf" },
    el(
      "div",
      { className: "custom-looks-head" },
      el("span", { className: "custom-looks-title", text: "Saved Custom Looks" }),
      customLooksCountEl,
    ),
    el("div", { className: "custom-looks-save-bar" }, customLookNameInput, saveCustomLookBtn),
    customLooksListEl,
  );

  const presetsCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Curated Visual Presets & Saved Looks" }),
      el("span", { className: "card-sub", text: "One-click looks + personal snapshots" }),
    ),
    presetGrid,
    customLooksShelf,
  );
  // 3A-0. Surface 33-Theme PBR Gallery, 2×3 Theme Effects Bento, and Collapsible Custom Colors/Textures Above the Fold
  const themeGallerySection = createThemeGallerySection({
    getSettings: () => settings,
    getBrowserTheme: () => currentBrowserTheme,
    getPrefersDark: () => darkMedia.matches,
    getSearchQuery: () => searchInput.value,
    patch,
    flash,
    preview,
    builders: controlBuilders,
    syncControlFns,
    searchableRows,
  });
  appearancePanel.appendChild(themeGallerySection.themeGalleryCard);
  appearancePanel.appendChild(themeGallerySection.themeEffectsCard);
  appearancePanel.appendChild(themeGallerySection.customSurfaceCard);

  registerCard(
    "appearance",
    presetsCard,
    `curated presets saved custom looks snapshot ${CURATED_VISUAL_PRESETS.map((p) => `${p.name} ${p.tagline} ${DEPTH_STAGE_LABELS[p.patch.depth3d]} ${MOTION_STAGE_LABELS[p.patch.motionStyle]}`).join(" ")}`,
  );
  syncControlFns.push((s) => syncPresetCards(s));
  appearancePanel.appendChild(presetsCard);

  // Compact Collapsible Settings Theme Disclosure (demoted to bottom of Appearance since Left Rail has 1-click swatches)
  const studioThemeLabelId = `hb-studio-theme-${++controlCounter}`;
  const studioThemeLabel = el("span", {
    id: studioThemeLabelId,
    className: "row-label",
    text: "Settings Appearance",
  });
  const studioThemeDesc = el("span", {
    className: "row-desc",
    text: "Choose the theme for Settings, Popup, and Welcome (independent of the Hover Bar theme).",
  });
  const studioThemeGrid = el("div", {
    className: "studio-theme-grid",
    attrs: { role: "radiogroup", "aria-labelledby": studioThemeLabelId },
  });
  const studioThemeCardBtns = new Map<StudioThemeMode, HTMLButtonElement>();
  const studioThemeActivePill = el(
    "span",
    { className: "studio-theme-active-pill" },
    uiLabel(
      STUDIO_THEME_OPTIONS.find((opt) => opt.id === settings.studioTheme)?.label ?? "Warm Obsidian",
    ),
  );

  for (let i = 0; i < STUDIO_THEME_OPTIONS.length; i++) {
    const opt = STUDIO_THEME_OPTIONS[i];
    if (!opt) continue;
    const mini = el(
      "div",
      { className: "studio-theme-mini", attrs: { "aria-hidden": "true" } },
      el(
        "div",
        { className: "studio-theme-mini-rail" },
        el("span", { className: "studio-theme-mini-line studio-theme-mini-line-accent" }),
        el("span", { className: "studio-theme-mini-line" }),
        el("span", { className: "studio-theme-mini-line" }),
      ),
      el(
        "div",
        { className: "studio-theme-mini-canvas" },
        el("span", { className: "studio-theme-mini-card" }),
        el("span", { className: "studio-theme-mini-card" }),
      ),
    );
    mini.style.setProperty("--mini-bg", opt.bg);
    mini.style.setProperty("--mini-rail", opt.rail);
    mini.style.setProperty("--mini-surface", opt.surface);
    mini.style.setProperty("--mini-border", opt.border);
    mini.style.setProperty("--mini-muted", opt.muted);
    mini.style.setProperty("--mini-accent", opt.accent);

    const cardBtn = el(
      "button",
      {
        className: "studio-theme-card",
        type: "button",
        attrs: {
          role: "radio",
          "data-studio-theme-card": opt.id,
          "aria-checked": settings.studioTheme === opt.id ? "true" : "false",
          tabindex: settings.studioTheme === opt.id ? "0" : "-1",
        },
        on: {
          click: () => {
            void patch({ studioTheme: opt.id }, `Settings theme: ${opt.label}`);
          },
        },
      },
      mini,
      el("span", { className: "studio-theme-card-name", text: opt.label }),
      el("span", { className: "studio-theme-card-tag", text: opt.tagline }),
    ) as HTMLButtonElement;
    cardBtn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % STUDIO_THEME_OPTIONS.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + STUDIO_THEME_OPTIONS.length) % STUDIO_THEME_OPTIONS.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = STUDIO_THEME_OPTIONS.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = STUDIO_THEME_OPTIONS[nextIdx];
        if (nextOpt) {
          void patch({ studioTheme: nextOpt.id }, `Settings theme: ${nextOpt.label}`);
          studioThemeCardBtns.get(nextOpt.id)?.focus();
        }
      }
    });
    studioThemeCardBtns.set(opt.id, cardBtn);
    studioThemeGrid.appendChild(cardBtn);
  }

  const studioThemeRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, studioThemeLabel, studioThemeDesc),
    studioThemeGrid,
  );
  const studioThemeDisclosure = el(
    "details",
    {
      className: "card card-collapsible studio-theme-disclosure",
      id: "hb-studio-theme-disclosure",
    },
    el(
      "summary",
      { className: "studio-theme-disclosure-summary" },
      el(
        "div",
        { className: "studio-theme-disclosure-copy" },
        el("h2", { text: "Settings Theme" }),
        el("span", {
          className: "card-sub",
          text: "6 themes · Also switchable from the left rail",
        }),
      ),
      el(
        "div",
        { className: "studio-theme-disclosure-meta" },
        studioThemeActivePill,
        el(
          "span",
          { className: "studio-theme-disclosure-chevron", attrs: { "aria-hidden": "true" } },
          makeChevronDownSvg(14),
        ),
      ),
    ),
    el("div", { className: "studio-theme-disclosure-body" }, studioThemeRow),
  ) as HTMLDetailsElement;

  registerCard(
    "appearance",
    studioThemeDisclosure,
    "settings theme appearance warm obsidian warm paper architectural dark light browser match os auto popup welcome",
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: studioThemeDisclosure,
    rowEl: studioThemeRow,
    labelEl: studioThemeLabel,
    originalLabel: "Settings Appearance",
    descEl: studioThemeDesc,
    originalDesc:
      "Choose the theme for Settings, Popup, and Welcome (independent of the Hover Bar theme).",
    keywords:
      "settings theme appearance warm obsidian paper architectural dark light browser match os auto palette popup welcome",
  });
  syncControlFns.push((s) => {
    for (const [mode, btn] of studioThemeCardBtns) {
      const active = s.studioTheme === mode;
      btn.setAttribute("aria-checked", active ? "true" : "false");
      btn.tabIndex = active ? 0 : -1;
    }
    const activeOpt = STUDIO_THEME_OPTIONS.find((opt) => opt.id === s.studioTheme);
    if (activeOpt) {
      setUiLabelText(studioThemeActivePill, activeOpt.label);
    }
  });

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
      "Add specular bevels, perspective unfold, and mouse-reactive 3D tilt (choose Sculpted for interactive 3D tilt).",
      "depth3d",
      [
        ["flat", "Flat"],
        ["subtle", "Subtle"],
        ["sculpted", "Sculpted"],
      ],
      {
        keywords:
          "3d depth bevel finish flat subtle sculpted ceramic perspective tilt wobble hover",
      },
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
      makeCheckSvg(14),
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

  const contrastBadge = el(
    "span",
    {
      className: "contrast-badge",
      attrs: { "aria-live": "polite" },
    },
    uiLabel(""),
  );

  const updateContrastBadge = (preset: AccentPreset, customHex: string, s: Settings = settings) => {
    const surfaceTokens = resolveEffectiveSurfaceTokens(s, currentBrowserTheme, darkMedia.matches);
    const isDark = surfaceTokens
      ? surfaceTokens.isDark
      : s.themeMode === "dark" || (s.themeMode === "auto" && darkMedia.matches);
    const tokens = deriveAccentTokens(preset, customHex, isDark, surfaceTokens?.barRgbTuple);
    const minRatio = Math.min(tokens.fgContrast, tokens.textContrast);
    const grade = minRatio >= 7.0 ? "AAA" : "AA";
    setUiLabelText(contrastBadge, `${grade} ${minRatio.toFixed(1)}:1`);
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
  // Dedicated Bar Border group (Style, Thickness 0–4px, Custom Color + EyeDropper)
  accentGlassCard.appendChild(el("div", { className: "group-label", text: "Bar Border" }));

  const borderStyleLabelId = `hb-bar-border-style-${++controlCounter}`;
  const borderStyleLabel = el("span", {
    id: borderStyleLabelId,
    className: "row-label",
    text: "Bar Border Style",
  });
  const borderStyleDesc = el("span", {
    className: "row-desc",
    text: "Choose a neutral hairline, accent edge, custom color, or no border around the Hover Bar.",
  });
  const borderStyleTrack = el("div", {
    className: "seg-track",
    attrs: { role: "radiogroup", "aria-labelledby": borderStyleLabelId },
  });
  const borderStyleOpts: ReadonlyArray<readonly [BarBorderStyle, string]> = [
    ["none", "None"],
    ["subtle", "Subtle"],
    ["accent", "Accent"],
    ["custom", "Custom"],
  ];
  const borderStyleBtns = new Map<BarBorderStyle, HTMLButtonElement>();
  const getEffectiveBorderStyle = (s: Settings): BarBorderStyle =>
    s.barBorderStyle === "none" || !s.showHairlineBorder || s.barBorderWidthPx === 0
      ? "none"
      : s.barBorderStyle;

  const applyBorderStyle = (style: BarBorderStyle) => {
    if (style === "none") {
      void patch(
        { barBorderStyle: "none", barBorderWidthPx: 0, showHairlineBorder: false },
        "Bar border hidden",
      );
      return;
    }
    const nextWidth = Math.max(1, settings.barBorderWidthPx);
    if (style === "custom") {
      void patch(
        {
          barBorderStyle: "custom",
          showHairlineBorder: true,
          barBorderWidthPx: nextWidth,
          barBorderCustomHex: settings.barBorderCustomHex || "#6b7280",
        },
        "Bar border: Custom",
      );
      return;
    }
    void patch(
      { barBorderStyle: style, showHairlineBorder: true, barBorderWidthPx: nextWidth },
      style === "accent" ? "Bar border: Accent" : "Bar border: Subtle",
    );
  };

  const initialBorderStyle = getEffectiveBorderStyle(settings);
  for (let i = 0; i < borderStyleOpts.length; i++) {
    const opt = borderStyleOpts[i];
    if (!opt) continue;
    const [val, text] = opt;
    const btn = el(
      "button",
      {
        className: "seg-option",
        type: "button",
        attrs: {
          role: "radio",
          "data-bar-border-style": val,
          "aria-checked": initialBorderStyle === val ? "true" : "false",
          tabindex: initialBorderStyle === val ? "0" : "-1",
        },
        on: { click: () => applyBorderStyle(val) },
      },
      uiLabel(text),
    );
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % borderStyleOpts.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + borderStyleOpts.length) % borderStyleOpts.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = borderStyleOpts.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = borderStyleOpts[nextIdx];
        if (nextOpt) {
          applyBorderStyle(nextOpt[0]);
          borderStyleBtns.get(nextOpt[0])?.focus();
        }
      }
    });
    borderStyleBtns.set(val, btn);
    borderStyleTrack.appendChild(btn);
  }
  const borderStyleRow = el(
    "div",
    { className: "row" },
    el("div", { className: "row-info" }, borderStyleLabel, borderStyleDesc),
    borderStyleTrack,
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: accentGlassCard,
    rowEl: borderStyleRow,
    labelEl: borderStyleLabel,
    originalLabel: "Bar Border Style",
    descEl: borderStyleDesc,
    originalDesc:
      "Choose a neutral hairline, accent edge, custom color, or no border around the Hover Bar.",
    keywords: "bar border style none subtle hairline accent custom color outline stroke edge",
  });
  syncControlFns.push((s) => {
    const effStyle = getEffectiveBorderStyle(s);
    for (const [val, btn] of borderStyleBtns) {
      const checked = effStyle === val;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
  });
  accentGlassCard.appendChild(borderStyleRow);

  // Border Thickness range slider (0–4px, step 1) synchronized cleanly with barBorderStyle & showHairlineBorder
  let lastNonNoneBorderStyle: Exclude<BarBorderStyle, "none"> =
    initialBorderStyle !== "none" ? initialBorderStyle : "subtle";
  syncControlFns.push((s) => {
    const eff = getEffectiveBorderStyle(s);
    if (eff !== "none") {
      lastNonNoneBorderStyle = eff;
    }
  });
  const initialBorderWidth = initialBorderStyle === "none" ? 0 : settings.barBorderWidthPx;
  const borderThicknessInput = el("input", {
    id: "hb-border-thickness-slider",
    type: "range",
    attrs: {
      min: "0",
      max: "4",
      step: "1",
      "aria-valuetext": `${initialBorderWidth}px`,
    },
  }) as HTMLInputElement;
  borderThicknessInput.value = String(initialBorderWidth);
  const borderThicknessValEl = el("span", {
    className: "range-val",
    text: `${initialBorderWidth}px`,
  });

  const buildBorderThicknessDraft = (v: number): Settings => {
    if (v === 0) {
      return {
        ...settings,
        barBorderWidthPx: 0,
        barBorderStyle: "none",
        showHairlineBorder: false,
      };
    }
    if (settings.barBorderStyle === "none" || !settings.showHairlineBorder) {
      return {
        ...settings,
        barBorderWidthPx: v,
        barBorderStyle: lastNonNoneBorderStyle,
        showHairlineBorder: true,
      };
    }
    return { ...settings, barBorderWidthPx: v, showHairlineBorder: true };
  };

  borderThicknessInput.addEventListener("input", () => {
    const v = Math.max(0, Math.min(4, Math.round(Number(borderThicknessInput.value))));
    const formatted = `${v}px`;
    borderThicknessValEl.textContent = formatted;
    borderThicknessInput.setAttribute("aria-valuetext", formatted);
    const draft = buildBorderThicknessDraft(v);
    preview.update(draft);
    syncPresetCards(draft);
    syncGeometryRulerFn(draft);
  });

  borderThicknessInput.addEventListener("change", () => {
    const v = Math.max(0, Math.min(4, Math.round(Number(borderThicknessInput.value))));
    if (v === 0) {
      void patch(
        { barBorderWidthPx: 0, barBorderStyle: "none", showHairlineBorder: false },
        "Bar border hidden",
      );
    } else if (settings.barBorderStyle === "none" || !settings.showHairlineBorder) {
      void patch(
        { barBorderWidthPx: v, barBorderStyle: lastNonNoneBorderStyle, showHairlineBorder: true },
        `Border thickness set to ${v}px`,
      );
    } else {
      void patch(
        { barBorderWidthPx: v, showHairlineBorder: true },
        `Border thickness set to ${v}px`,
      );
    }
  });

  const borderThicknessLabel = el("label", {
    className: "row-label",
    text: "Border Thickness",
    attrs: { for: "hb-border-thickness-slider" },
  });
  const borderThicknessDesc = el("span", {
    className: "row-desc",
    text: "Set edge stroke width from 0px (hidden) up to 4px.",
  });
  const borderThicknessRow = el(
    "div",
    { className: "row" },
    el("div", { className: "row-info" }, borderThicknessLabel, borderThicknessDesc),
    el("div", { className: "range-wrap" }, borderThicknessInput, borderThicknessValEl),
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: accentGlassCard,
    rowEl: borderThicknessRow,
    labelEl: borderThicknessLabel,
    originalLabel: "Border Thickness",
    descEl: borderThicknessDesc,
    originalDesc: "Set edge stroke width from 0px (hidden) up to 4px.",
    keywords: "border thickness width hairline stroke 0px 1px 2px 3px 4px bold none outline",
  });
  syncControlFns.push((s, force) => {
    const effW = getEffectiveBorderStyle(s) === "none" ? 0 : s.barBorderWidthPx;
    if (force || document.activeElement !== borderThicknessInput) {
      borderThicknessInput.value = String(effW);
    }
    const formatted = `${effW}px`;
    borderThicknessValEl.textContent = formatted;
    borderThicknessInput.setAttribute("aria-valuetext", formatted);
  });
  accentGlassCard.appendChild(borderThicknessRow);

  // Custom Border Color row (undimmed when barBorderStyle === "custom")
  const defaultBorderCustomHex = "#6b7280";
  const initialBorderHex = sanitizeAccentHex(settings.barBorderCustomHex, defaultBorderCustomHex);
  const borderColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom border color picker" },
  }) as HTMLInputElement;
  borderColorInput.value = initialBorderHex;

  const borderColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom bar border color",
      dataset: { active: initialBorderStyle === "custom" ? "true" : "false" },
    },
    borderColorInput,
  );

  const borderHexInput = el("input", {
    className: "hex-input",
    type: "text",
    attrs: {
      maxlength: "7",
      spellcheck: "false",
      autocomplete: "off",
      placeholder: defaultBorderCustomHex,
      "aria-label": "Custom border hex code",
    },
  }) as HTMLInputElement;
  borderHexInput.value = initialBorderHex;

  let borderEyeDropperCtrl: AbortController | null = null;
  window.addEventListener("pagehide", () => {
    borderEyeDropperCtrl?.abort();
    borderEyeDropperCtrl = null;
  });
  const borderEyeDropperBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      title: isEyeDropperSupported()
        ? "Sample any border color from your screen"
        : "Choose a custom border color",
    },
    svgIcon(
      [
        {
          attrs: {
            d: "M19.5 4.5a2.12 2.12 0 0 0-3 0l-2.6 2.6-1.4-1.4-1.4 1.4 1.4 1.4-7.2 7.2a2 2 0 0 0-.5.9l-.8 3.4 3.4-.8a2 2 0 0 0 .9-.5l7.2-7.2 1.4 1.4 1.4-1.4-1.4-1.4 2.6-2.6a2.12 2.12 0 0 0 0-3z",
          },
        },
      ],
      13,
    ),
    uiLabel("Eyedropper"),
  );

  const commitCustomBorderHex = (hex: string, toast = "Custom border color saved") => {
    void patch(
      {
        barBorderStyle: "custom",
        showHairlineBorder: true,
        barBorderWidthPx: Math.max(1, settings.barBorderWidthPx),
        barBorderCustomHex: hex,
      },
      toast,
    );
  };

  borderColorInput.addEventListener("input", () => {
    const hex = sanitizeAccentHex(borderColorInput.value, defaultBorderCustomHex);
    borderHexInput.value = hex;
    borderColorWell.dataset.active = "true";
    const draft: Settings = {
      ...settings,
      barBorderStyle: "custom",
      showHairlineBorder: true,
      barBorderWidthPx: Math.max(1, settings.barBorderWidthPx),
      barBorderCustomHex: hex,
    };
    preview.update(draft);
  });
  borderColorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(borderColorInput.value, defaultBorderCustomHex);
    commitCustomBorderHex(hex);
  });

  const commitBorderHexInput = () => {
    const raw = borderHexInput.value.trim();
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    const valid = sanitizeAccentHex(withHash, "");
    if (!valid) {
      borderHexInput.value = sanitizeAccentHex(settings.barBorderCustomHex, defaultBorderCustomHex);
      flash("Enter a valid hex color (e.g., #6b7280)");
      return;
    }
    borderHexInput.value = valid;
    borderColorInput.value = valid;
    commitCustomBorderHex(valid);
  };
  borderHexInput.addEventListener("input", () => {
    const raw = borderHexInput.value.trim();
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    const valid = sanitizeAccentHex(withHash, "");
    if (valid) {
      borderColorInput.value = valid;
      const draft: Settings = {
        ...settings,
        barBorderStyle: "custom",
        showHairlineBorder: true,
        barBorderWidthPx: Math.max(1, settings.barBorderWidthPx),
        barBorderCustomHex: valid,
      };
      preview.update(draft);
    }
  });
  borderHexInput.addEventListener("change", commitBorderHexInput);
  borderHexInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      commitBorderHexInput();
    }
  });

  borderEyeDropperBtn.addEventListener("click", () => {
    if (!isEyeDropperSupported()) {
      borderColorInput.click();
      return;
    }
    if (borderEyeDropperCtrl) return;
    const controller = new AbortController();
    borderEyeDropperCtrl = controller;
    borderEyeDropperBtn.disabled = true;
    borderEyeDropperBtn.setAttribute("aria-busy", "true");
    const samplePromise = sampleScreenHex(controller.signal);
    void samplePromise
      .then((res) => {
        if (res.status === "ok") {
          commitCustomBorderHex(res.hex, `Sampled border color ${res.hex}`);
        } else if (res.status === "error" || res.status === "unsupported") {
          flash("Color picker unavailable");
        }
      })
      .finally(() => {
        if (borderEyeDropperCtrl === controller) {
          borderEyeDropperCtrl = null;
        }
        borderEyeDropperBtn.disabled = false;
        borderEyeDropperBtn.removeAttribute("aria-busy");
      });
  });

  const borderColorLabel = el("span", { className: "row-label", text: "Custom Border Color" });
  const borderColorDesc = el("span", {
    className: "row-desc",
    text:
      initialBorderStyle === "custom"
        ? "Pick any hex color or sample from screen for the bar border."
        : "Select Custom border style above or pick a color to customize the bar edge.",
  });
  const borderColorRow = el(
    "div",
    {
      className: "row",
      dataset: { dimmed: initialBorderStyle === "custom" ? "false" : "true" },
    },
    el("div", { className: "row-info" }, borderColorLabel, borderColorDesc),
    el(
      "div",
      { className: "custom-accent-wrap" },
      borderColorWell,
      borderHexInput,
      borderEyeDropperBtn,
    ),
  );
  const borderColorSearchEntry: SearchableRow = {
    panelId: "appearance",
    cardEl: accentGlassCard,
    rowEl: borderColorRow,
    labelEl: borderColorLabel,
    originalLabel: "Custom Border Color",
    descEl: borderColorDesc,
    originalDesc: borderColorDesc.textContent ?? "",
    keywords: "custom border color hex picker eyedropper stroke outline",
  };
  searchableRows.push(borderColorSearchEntry);

  syncControlFns.push((s, force) => {
    const isCustom = getEffectiveBorderStyle(s) === "custom";
    const cleanHex = sanitizeAccentHex(s.barBorderCustomHex, defaultBorderCustomHex);
    borderColorRow.dataset.dimmed = isCustom ? "false" : "true";
    borderColorWell.dataset.active = isCustom ? "true" : "false";
    if (force || document.activeElement !== borderColorInput) {
      borderColorInput.value = cleanHex;
    }
    if (force || document.activeElement !== borderHexInput) {
      borderHexInput.value = cleanHex;
    }
    const nextDesc = isCustom
      ? "Pick any hex color or sample from screen for the bar border."
      : "Select Custom border style above or pick a color to customize the bar edge.";
    borderColorSearchEntry.originalDesc = nextDesc;
    if (!searchInput.value.trim()) {
      borderColorDesc.textContent = nextDesc;
    }
  });
  accentGlassCard.appendChild(borderColorRow);

  // Bottom Edge Outline toggle (default OFF for a seamless lower bar edge)
  accentGlassCard.appendChild(
    makeToggleRow(
      "appearance",
      accentGlassCard,
      "Bottom Edge Outline",
      "Add a crisp dark bottom bevel outline along the lower edge of the Hover Bar (off by default for a seamless edge).",
      "showBarBottomOutline",
      {
        inputId: "hb-bottom-outline-toggle",
        keywords: "bottom edge outline bevel dark line lower border seamless bar stroke",
        isDimmed: (s) => s.visualStyle === "high-contrast",
        dynamicDesc: (s) =>
          s.visualStyle === "high-contrast"
            ? "High Contrast style uses a fixed high-visibility frame outline."
            : "Add a crisp dark bottom bevel outline along the lower edge of the Hover Bar (off by default for a seamless edge).",
      },
    ),
  );

  const depthFineDrawer = makeDisclosureDrawer(
    "Fine-Tune Float Offset, Shadows & Corners",
    "Offset · Intensity · Radius",
    false,
  );
  depthFineDrawer.innerEl.appendChild(
    makeRangeRow(
      "appearance",
      accentGlassCard,
      "Floating Top Offset",
      "Vertical gap between the browser edge and the bar in Floating Pill layout.",
      "floatingOffsetYPx",
      4,
      24,
      1,
      "px",
      {
        keywords: "floating offset top margin gap y distance dock pill",
        isDimmed: (s) => s.barLayout !== "floating",
        dynamicDesc: (s) =>
          s.barLayout !== "floating"
            ? "Switch Bar Layout to Floating Pill to adjust top offset."
            : "Vertical gap between the browser edge and the bar in Floating Pill layout.",
      },
    ),
  );
  depthFineDrawer.innerEl.appendChild(
    makeRangeRow(
      "appearance",
      accentGlassCard,
      "Shadow Intensity",
      "Scale elevation shadow softness or depth from 50% (whisper) to 150% (dramatic).",
      "shadowIntensityPct",
      50,
      150,
      5,
      "%",
      {
        keywords: "shadow intensity strength opacity depth elevation drop shadow",
        isDimmed: (s) => s.shadowPreset === "none",
        dynamicDesc: (s) =>
          s.shadowPreset === "none"
            ? "Select a Drop Shadow Preset above to tune shadow intensity."
            : "Scale elevation shadow softness or depth from 50% (whisper) to 150% (dramatic).",
      },
    ),
  );
  depthFineDrawer.innerEl.appendChild(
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
  accentGlassCard.appendChild(depthFineDrawer.drawerEl);
  appearancePanel.appendChild(accentGlassCard);

  // 3D. Bookmark Bar & Item Sizing Card (v1.4 Complete Sizing & Spacing Studio)
  const sizingCard = el(
    "section",
    { className: "card", id: "hb-sizing-card" },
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

  // Live Visual Geometry Ruler (real-time proportion diagram)
  const rulerHeightGuide = el("div", {
    className: "geometry-ruler-height-guide",
    text: `${settings.barHeightPx}px`,
  });
  const rulerBarMock = el(
    "div",
    { className: "geometry-ruler-bar", attrs: { "aria-hidden": "true" } },
    el(
      "span",
      { className: "geometry-ruler-pill" },
      el("span", { className: "geometry-ruler-icon" }),
      uiLabel("GitHub"),
    ),
    el(
      "span",
      { className: "geometry-ruler-pill" },
      el("span", { className: "geometry-ruler-icon" }),
      uiLabel("Design"),
    ),
  );
  const rulerSpecH = el("span", {
    className: "geometry-spec-v",
    text: `${settings.barMaxWidthPct}% × ${settings.barHeightPx}px`,
  });
  const rulerSpecR = el("span", {
    className: "geometry-spec-v",
    text: `${settings.itemRadiusPx}px`,
  });
  const rulerSpecFi = el("span", {
    className: "geometry-spec-v",
    text: `${settings.fontSizePx} / ${settings.iconSizePx}px`,
  });
  const rulerSpecGap = el("span", {
    className: "geometry-spec-v",
    text: `${settings.itemGapPx}px`,
  });
  const geometryRuler = el(
    "div",
    { className: "geometry-ruler", attrs: { "aria-label": "Live bar geometry proportions" } },
    el(
      "div",
      { className: "geometry-ruler-head" },
      el("span", { className: "geometry-ruler-title", text: "Live Geometry Proportions" }),
    ),
    el("div", { className: "geometry-ruler-canvas" }, rulerHeightGuide, rulerBarMock),
    el(
      "div",
      { className: "geometry-ruler-specs" },
      el(
        "div",
        { className: "geometry-spec-cell" },
        el("span", { className: "geometry-spec-k", text: "Bar Size" }),
        rulerSpecH,
      ),
      el(
        "div",
        { className: "geometry-spec-cell" },
        el("span", { className: "geometry-spec-k", text: "Pill Radius" }),
        rulerSpecR,
      ),
      el(
        "div",
        { className: "geometry-spec-cell" },
        el("span", { className: "geometry-spec-k", text: "Font / Icon" }),
        rulerSpecFi,
      ),
      el(
        "div",
        { className: "geometry-spec-cell" },
        el("span", { className: "geometry-spec-k", text: "Item Gap" }),
        rulerSpecGap,
      ),
    ),
  );
  syncGeometryRulerFn = (s: Settings) => {
    const visualH = Math.max(24, Math.min(72, s.barHeightPx));
    geometryRuler.style.setProperty("--ruler-bar-h", `${visualH}px`);
    geometryRuler.style.setProperty("--ruler-item-r", `${s.itemRadiusPx}px`);
    geometryRuler.style.setProperty("--ruler-font", `${s.fontSizePx}px`);
    geometryRuler.style.setProperty("--ruler-weight", FONT_WEIGHT_CSS_VALUES[s.fontWeight]);
    geometryRuler.style.setProperty("--ruler-icon", `${Math.min(26, s.iconSizePx)}px`);
    geometryRuler.style.setProperty("--ruler-gap", `${s.itemGapPx}px`);
    geometryRuler.style.setProperty(
      "--ruler-border-w",
      `${s.barBorderStyle === "none" || !s.showHairlineBorder ? 0 : s.barBorderWidthPx}px`,
    );
    rulerHeightGuide.textContent = `${s.barHeightPx}px`;
    rulerSpecH.textContent = `${s.barMaxWidthPct}% × ${s.barHeightPx}px`;
    rulerSpecR.textContent = `${s.itemRadiusPx}px`;
    rulerSpecFi.textContent = `${s.fontSizePx} / ${s.iconSizePx}px`;
    rulerSpecGap.textContent = `${s.itemGapPx}px`;
  };
  syncControlFns.push((s) => syncGeometryRulerFn(s));
  sizingCard.appendChild(geometryRuler);

  // Primary Bar & Icon Dimensions (front-and-center directly below Geometry Ruler)
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Bar Height",
      "24px – half screen (up to 540px); 64px+ wraps bookmarks into multiple rows.",
      "barHeightPx",
      24,
      540,
      1,
      "px",
      {
        keywords:
          "bar height thickness vertical size tall compact large multiline multi-row wrap shelf",
        stepButtons: {
          step: 2,
          decAriaLabel: "Decrease bar height by 2px",
          incAriaLabel: "Increase bar height by 2px",
        },
      },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Bar Width",
      "Shrink down to 1 bookmark (10%) or span full screen edge-to-edge (100%).",
      "barMaxWidthPct",
      10,
      100,
      1,
      "%",
      {
        keywords: "bar width max width percentage inset narrow full screen span horizontal resize",
        formatValue: (v) => (v >= 100 ? "100% (Full)" : `${v}%`),
        stepButtons: {
          step: 1,
          decAriaLabel: "Decrease bar width by 1%",
          incAriaLabel: "Increase bar width by 1%",
        },
      },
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
      32,
      1,
      "px",
      { keywords: "favicon icon size dimensions bookmarks" },
    ),
  );
  sizingCard.appendChild(
    makeToggleRow(
      "appearance",
      sizingCard,
      "Drag Corners to Resize Bar",
      "Click and drag the bottom-left or bottom-right corner of the hover bar to resize its width and height live. Double-click either corner to reset.",
      "allowCornerResize",
      {
        inputId: "hb-corner-resize-toggle",
        keywords: "corner drag resize size width height handle stretch shrink expand bookmark bar",
      },
    ),
  );
  sizingCard.appendChild(
    makeToggleRow(
      "appearance",
      sizingCard,
      "Show Corner Resize Icon",
      "Display visual grip icons in the bottom corners. Turn off to hide the icon while keeping corner-drag resizing fully functional.",
      "showCornerResizeIcon",
      {
        inputId: "hb-corner-resize-icon-toggle",
        isDimmed: (s) => !s.allowCornerResize,
        keywords: "corner resize icon hide show invisible handle grip drag visual toggle",
      },
    ),
  );
  sizingCard.appendChild(
    makeSegmentedRow(
      "appearance",
      sizingCard,
      "Corner Icon Style",
      "Choose the visual shape of the bottom-left and bottom-right resize handles.",
      "cornerResizeStyle",
      [
        ["bracket", "Bracket"],
        ["diagonal", "Grip Lines"],
        ["chevron", "Chevron"],
        ["dots", "Dots"],
        ["arc", "Arc"],
      ],
      {
        isDimmed: (s) => !s.allowCornerResize || !s.showCornerResizeIcon,
        keywords: "corner resize icon style bracket diagonal grip lines chevron dots arc handle",
      },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Corner Icon Opacity",
      "Adjust the transparency of the corner resize grip icons (0% invisible to 100% solid).",
      "cornerResizeOpacityPct",
      0,
      100,
      5,
      "%",
      {
        isDimmed: (s) => !s.allowCornerResize || !s.showCornerResizeIcon,
        keywords: "corner resize icon opacity transparency alpha visibility subtle handle",
      },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Corner Icon Thickness",
      "Adjust stroke weight and dot size of the corner resize icons.",
      "cornerResizeThicknessPx",
      1,
      4,
      0.5,
      "px",
      {
        isDimmed: (s) => !s.allowCornerResize || !s.showCornerResizeIcon,
        formatValue: (v) => `${Number(v).toFixed(v % 1 === 0 ? 0 : 1)}px`,
        keywords: "corner resize icon thickness stroke width weight bold thin handle",
      },
    ),
  );

  // Typography & Items Group (v2.0)
  sizingCard.appendChild(el("div", { className: "group-label", text: "Typography & Items" }));
  sizingCard.appendChild(
    makeSegmentedRow(
      "appearance",
      sizingCard,
      "Font Weight",
      "Adjust label ink weight for bookmark titles and dropdown items.",
      "fontWeight",
      [
        ["normal", "Regular"],
        ["medium", "Medium"],
        ["semibold", "Semibold"],
      ],
      { keywords: "font weight typography regular medium semibold bold text" },
    ),
  );
  sizingCard.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Item Pill Radius",
      "Corner roundness of individual bookmark and folder hover pills.",
      "itemRadiusPx",
      2,
      14,
      1,
      "px",
      { keywords: "item pill radius corner roundness bookmark hover button" },
    ),
  );
  sizingCard.appendChild(
    makeToggleRow(
      "appearance",
      sizingCard,
      "Show Website Favicons",
      "Display site icons beside bookmarks (disable for an ultra-minimal text-only strip).",
      "showFavicons",
      { keywords: "favicons icons show hide minimal text only bookmarks" },
    ),
  );

  // Folder Icon Style Visual Selector Cards (chrome / filled / minimal)
  const folderStyleLabelId = `hb-folder-style-${++controlCounter}`;
  const folderStyleLabel = el("span", {
    id: folderStyleLabelId,
    className: "row-label",
    text: "Folder Icon Style",
  });
  const folderStyleDesc = el("span", {
    className: "row-desc",
    text: "Pick the vector silhouette used for bookmark folders across the bar and menus.",
  });
  const folderStyleGrid = el("div", {
    className: "folder-style-grid",
    attrs: { role: "radiogroup", "aria-labelledby": folderStyleLabelId },
  });
  const folderStyleOpts: ReadonlyArray<{ id: FolderIconStyle; name: string; tag: string }> = [
    { id: "chrome", name: "Chrome", tag: "Soft tinted outline" },
    { id: "filled", name: "Filled", tag: "Solid crisp glyph" },
    { id: "minimal", name: "Minimal", tag: "Hairline wireframe" },
  ];
  const folderStyleBtns = new Map<FolderIconStyle, HTMLButtonElement>();
  for (let i = 0; i < folderStyleOpts.length; i++) {
    const opt = folderStyleOpts[i];
    if (!opt) continue;
    const btn = el(
      "button",
      {
        className: "folder-style-card",
        type: "button",
        attrs: {
          role: "radio",
          "aria-checked": settings.folderIconStyle === opt.id ? "true" : "false",
          tabindex: settings.folderIconStyle === opt.id ? "0" : "-1",
        },
        on: {
          click: () => {
            void patch({ folderIconStyle: opt.id }, `Folder icon style: ${opt.name}`);
          },
        },
      },
      el("span", { className: "folder-style-glyph" }, makeFolderSvg(17, opt.id)),
      el(
        "span",
        { className: "folder-style-info" },
        el("span", { className: "folder-style-name", text: opt.name }),
        el("span", { className: "folder-style-tag", text: opt.tag }),
      ),
    );
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % folderStyleOpts.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + folderStyleOpts.length) % folderStyleOpts.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = folderStyleOpts.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = folderStyleOpts[nextIdx];
        if (nextOpt) {
          void patch({ folderIconStyle: nextOpt.id }, `Folder icon style: ${nextOpt.name}`);
          folderStyleBtns.get(nextOpt.id)?.focus();
        }
      }
    });
    folderStyleBtns.set(opt.id, btn);
    folderStyleGrid.appendChild(btn);
  }
  const folderStyleRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, folderStyleLabel, folderStyleDesc),
    folderStyleGrid,
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: sizingCard,
    rowEl: folderStyleRow,
    labelEl: folderStyleLabel,
    originalLabel: "Folder Icon Style",
    descEl: folderStyleDesc,
    originalDesc: "Pick the vector silhouette used for bookmark folders across the bar and menus.",
    keywords: "folder icon style chrome filled minimal vector svg outline solid",
  });
  syncControlFns.push((s) => {
    for (const [id, btn] of folderStyleBtns) {
      const checked = s.folderIconStyle === id;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
  });
  sizingCard.appendChild(folderStyleRow);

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

  // Fine-Tuning Drawer: Granular Bar & Bookmark Dimensions
  const sizingFineDrawer = makeDisclosureDrawer(
    "Fine-Tune Bar & Bookmark Dimensions",
    "Edge Padding · Font · Bookmark Padding · Gap",
    false,
  );
  sizingFineDrawer.innerEl.appendChild(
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
  sizingFineDrawer.innerEl.appendChild(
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
  sizingFineDrawer.innerEl.appendChild(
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
  sizingFineDrawer.innerEl.appendChild(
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
  sizingFineDrawer.innerEl.appendChild(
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
  sizingCard.appendChild(sizingFineDrawer.drawerEl);
  appearancePanel.insertBefore(sizingCard, themeGallerySection.customSurfaceCard);
  appearancePanel.appendChild(studioThemeDisclosure);

  // ============================================================================
  // 4. Tab Panel 2: Behavior & Motion
  // ============================================================================
  const behaviorPanel = el("section", {
    className: "tab-panel",
    id: "panel-behavior",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-behavior" },
  });
  tabPanels.set("behavior", behaviorPanel);
  behaviorPanel.appendChild(
    makeStudioPageHeader(
      "behavior",
      "Behavior & Motion",
      "Tune reveal intent, motion physics curves, pinning, and hover timing.",
    ),
  );

  // 4A. Motion Physics & Curve Selector Card (Inline SVG Bezier Curves)
  const motionCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Motion Physics & Timing" }),
      el("span", { className: "card-sub", text: "Reveal curves, slide speed & tooltip dwell" }),
    ),
  );
  registerCard("behavior", motionCard);

  const motionLabelId = `hb-motion-style-${++controlCounter}`;
  const motionLabel = el("span", {
    id: motionLabelId,
    className: "row-label",
    text: "Motion Style",
  });
  const motionDesc = el("span", {
    className: "row-desc",
    text: "Choose the reveal curve physics — selecting a curve replays the bar live.",
  });
  const motionCurveGrid = el("div", {
    className: "motion-curve-grid",
    attrs: { role: "radiogroup", "aria-labelledby": motionLabelId },
  });
  const motionCurveOpts: ReadonlyArray<{
    id: Settings["motionStyle"];
    name: string;
    tag: string;
  }> = [
    { id: "spring", name: "Spring", tag: "Elastic settle" },
    { id: "smooth", name: "Smooth", tag: "Calm deceleration" },
    { id: "crisp", name: "Crisp", tag: "Fast snap" },
    { id: "off", name: "Off", tag: "Instant cut" },
  ];
  const motionCurveBtns = new Map<Settings["motionStyle"], HTMLButtonElement>();
  const selectMotionStyle = (style: Settings["motionStyle"]) => {
    void patch({ motionStyle: style }, `Motion set to ${MOTION_STAGE_LABELS[style]}`);
    if (style !== "off") {
      preview.replayReveal({ ...settings, motionStyle: style });
    }
  };
  for (let i = 0; i < motionCurveOpts.length; i++) {
    const opt = motionCurveOpts[i];
    if (!opt) continue;
    const btn = el(
      "button",
      {
        className: "motion-curve-card",
        type: "button",
        attrs: {
          role: "radio",
          "aria-checked": settings.motionStyle === opt.id ? "true" : "false",
          tabindex: settings.motionStyle === opt.id ? "0" : "-1",
        },
        on: { click: () => selectMotionStyle(opt.id) },
      },
      makeMotionCurveSvg(opt.id),
      el("span", { className: "motion-curve-name", text: opt.name }),
      el("span", { className: "motion-curve-tag", text: opt.tag }),
    );
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % motionCurveOpts.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + motionCurveOpts.length) % motionCurveOpts.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = motionCurveOpts.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = motionCurveOpts[nextIdx];
        if (nextOpt) {
          selectMotionStyle(nextOpt.id);
          motionCurveBtns.get(nextOpt.id)?.focus();
        }
      }
    });
    motionCurveBtns.set(opt.id, btn);
    motionCurveGrid.appendChild(btn);
  }
  const motionRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, motionLabel, motionDesc),
    motionCurveGrid,
  );
  searchableRows.push({
    panelId: "behavior",
    cardEl: motionCard,
    rowEl: motionRow,
    labelEl: motionLabel,
    originalLabel: "Motion Style",
    descEl: motionDesc,
    originalDesc: "Choose the reveal curve physics — selecting a curve replays the bar live.",
    keywords: "motion style feel curve bezier spring smooth crisp off physics animation easing",
  });
  syncControlFns.push((s) => {
    motionRow.dataset.dimmed = reducedMotionMedia.matches ? "true" : "false";
    for (const [id, btn] of motionCurveBtns) {
      const checked = s.motionStyle === id;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
  });
  motionCard.appendChild(motionRow);

  motionCard.appendChild(
    makeRangeRow(
      "behavior",
      motionCard,
      "Slide Animation Speed",
      "Set to 0ms for instant motion-free reveal.",
      "animationMs",
      0,
      400,
      15,
      "ms",
      {
        keywords: "animation speed slide motion transition duration",
        isDimmed: (s) => reducedMotionMedia.matches || s.motionStyle === "off",
        dynamicDesc: (s) =>
          reducedMotionMedia.matches
            ? "System Reduce Motion is active — animations are disabled automatically."
            : s.motionStyle === "off"
              ? "Disabled while Motion Style is set to Off."
              : "Set to 0ms for instant motion-free reveal.",
      },
    ),
  );
  motionCard.appendChild(
    makeRangeRow(
      "behavior",
      motionCard,
      "Tooltip Hover Delay",
      "Wait time before bookmark title and URL tooltips appear on hover.",
      "tooltipDelayMs",
      150,
      5000,
      50,
      "ms",
      {
        keywords: "tooltip hover delay timing dwell popup",
        formatValue: (v) =>
          v >= 1000 ? `${(v / 1000).toFixed(2).replace(/\.?0+$/, "")}s` : `${v}ms`,
        isDimmed: (s) => s.tooltipMode === "off",
        dynamicDesc: (s) =>
          s.tooltipMode === "off"
            ? "Disabled while Bookmark Tooltips are set to Off."
            : "Wait time before bookmark title and URL tooltips appear on hover.",
      },
    ),
  );
  behaviorPanel.appendChild(motionCard);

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
      "Hover Reveal Delay",
      "Delay after hovering the top edge before revealing (0.00s = immediate, up to 2.00s in 0.01s steps).",
      "dwellMs",
      0,
      2000,
      10,
      "ms",
      {
        keywords: "hover reveal dwell delay timing seconds immediate",
        formatValue: (v) => (v === 0 ? "Immediate (0.00s)" : `${(v / 1000).toFixed(2)}s`),
        stepButtons: {
          step: 10,
          decAriaLabel: "Decrease delay by 0.01s",
          incAriaLabel: "Increase delay by 0.01s",
        },
        isDimmed: (s) => s.triggerMode === "edge-bump",
        dynamicDesc: (s) =>
          s.triggerMode === "edge-bump"
            ? "Not used in instant Edge Bump mode."
            : "Delay after hovering the top edge before revealing (0.00s = immediate, up to 2.00s in 0.01s steps).",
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
      "Height of the passive hover strip directly below Chrome's address bar (default 14px).",
      "triggerZonePx",
      4,
      32,
      1,
      "px",
      { keywords: "trigger zone edge strip height address bar hover" },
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
  bookmarksPanel.appendChild(
    makeStudioPageHeader(
      "bookmarks",
      "Bookmarks & Actions",
      "Configure click actions, dropdown menus, bar utility icons, and folder indicators.",
    ),
  );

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
      {
        keywords: "tooltip hover title url",
        onChange: () => {
          preview.flashTooltip(settings);
        },
      },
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
  clicksCard.appendChild(
    makeToggleRow(
      "bookmarks",
      clicksCard,
      "Open Search with Alt+/ While Hidden",
      "Press Alt+/ on any webpage to reveal Hover Bar and jump straight into fuzzy search even when the bar is hidden. Turn off to use Alt+/ only while the bar is displayed.",
      "globalSearchShortcut",
      {
        inputId: "hb-global-search-shortcut-toggle",
        keywords: "alt+/ slash search hotkey shortcut global hidden reveal fuzzy find",
      },
    ),
  );
  bookmarksPanel.appendChild(clicksCard);

  // 5B. Dropdown Menu Tuning Card (v2.0: menuItemDensity + menuMaxWidthPx)
  const dropdownTuningCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Folder Dropdown Menus" }),
      el(
        "button",
        {
          className: "btn btn-sm",
          type: "button",
          on: { click: () => preview.toggleFolderMenu() },
        },
        uiLabel("Toggle Preview Menu"),
      ),
    ),
  );
  registerCard("bookmarks", dropdownTuningCard);

  dropdownTuningCard.appendChild(
    makeSegmentedRow(
      "bookmarks",
      dropdownTuningCard,
      "Dropdown Row Density",
      "Adjust vertical breathing room inside folder and overflow dropdown menus.",
      "menuItemDensity",
      [
        ["compact", "Compact"],
        ["standard", "Standard"],
        ["comfortable", "Comfortable"],
      ] as ReadonlyArray<readonly [MenuItemDensity, string]>,
      { keywords: "dropdown menu item density compact standard comfortable row height padding" },
    ),
  );
  dropdownTuningCard.appendChild(
    makeRangeRow(
      "bookmarks",
      dropdownTuningCard,
      "Dropdown Max Width",
      "Maximum width of open folder dropdown menus before long bookmark titles truncate.",
      "menuMaxWidthPx",
      220,
      420,
      10,
      "px",
      { keywords: "dropdown menu max width folder popup width px" },
    ),
  );
  bookmarksPanel.appendChild(dropdownTuningCard);

  const rightIconsStatusEl = el("span", {
    className: "row-desc",
    attrs: { "aria-live": "polite" },
  });

  const showAllIconsBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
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
    },
    uiLabel("Show All"),
  ) as HTMLButtonElement;

  const hideAllIconsBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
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
    },
    uiLabel("Hide All"),
  ) as HTMLButtonElement;

  // Interactive WYSIWYG Bar Icon Toggle Strip (click any icon on the mock bar to toggle live)
  type BarIconSettingKey =
    | "showExtensionsButton"
    | "showSearchButton"
    | "showQuickBookmarkButton"
    | "showPinButton"
    | "showSettingsButton";
  const wysiwygIconDefs: ReadonlyArray<{
    key: BarIconSettingKey;
    label: string;
    makeIcon: () => SVGSVGElement;
  }> = [
    { key: "showExtensionsButton", label: "Ext", makeIcon: () => makePuzzleSvg(13) },
    { key: "showSearchButton", label: "Search", makeIcon: () => makeSearchSvg(13) },
    { key: "showQuickBookmarkButton", label: "Add", makeIcon: () => makePlusSvg(13) },
    { key: "showPinButton", label: "Pin", makeIcon: () => makePinOutlineSvg(13) },
    { key: "showSettingsButton", label: "Settings", makeIcon: () => makeSettingsSvg(13) },
  ];
  const wysiwygBtnMap = new Map<
    BarIconSettingKey,
    { btn: HTMLButtonElement; stateEl: HTMLElement }
  >();
  const wysiwygTogglesWrap = el("div", {
    className: "wysiwyg-bar-toggles",
    attrs: { role: "group", "aria-label": "Interactive bar icon toggles" },
  });
  for (const def of wysiwygIconDefs) {
    const active = Boolean(settings[def.key]);
    const stateEl = el("span", {
      className: "wysiwyg-state-tag",
      text: active ? "ON" : "OFF",
    });
    const btn = el(
      "button",
      {
        className: "wysiwyg-icon-toggle",
        type: "button",
        title: `Toggle ${def.label} icon on Hover Bar`,
        attrs: { "aria-pressed": active ? "true" : "false" },
        on: {
          click: () => {
            const nextVal = !settings[def.key];
            void patch(
              { [def.key]: nextVal } as Partial<Settings>,
              nextVal
                ? `Showing ${def.label} icon on bar`
                : `Moved ${def.label} to bar right-click menu`,
            );
          },
        },
      },
      def.makeIcon(),
      uiLabel(def.label),
      stateEl,
    ) as HTMLButtonElement;
    wysiwygBtnMap.set(def.key, { btn, stateEl });
    wysiwygTogglesWrap.appendChild(btn);
  }
  syncControlFns.push((s) => {
    for (const [key, entry] of wysiwygBtnMap) {
      const on = Boolean(s[key]);
      entry.btn.setAttribute("aria-pressed", on ? "true" : "false");
      entry.stateEl.textContent = on ? "ON" : "OFF";
    }
  });

  const wysiwygBarStrip = el(
    "div",
    { className: "wysiwyg-bar-strip" },
    el(
      "div",
      { className: "wysiwyg-bar-mock" },
      el(
        "div",
        { className: "wysiwyg-bar-items", attrs: { "aria-hidden": "true" } },
        el(
          "span",
          { className: "wysiwyg-mock-bm" },
          el("span", { className: "wysiwyg-mock-dot" }),
          uiLabel("GitHub"),
        ),
      ),
      wysiwygTogglesWrap,
    ),
    el("span", {
      className: "row-desc",
      text: "Click any utility button above to toggle it on the bar. Hidden actions remain one right-click away on the bar context menu.",
    }),
  );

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
    wysiwygBarStrip,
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
      "Search (Alt+/)",
      "Search across all bookmarks via the Rust/WASM fuzzy engine.",
      "showSearchButton",
      {
        icon: makeSearchSvg(14),
        dynamicDesc: (s) =>
          s.showSearchButton
            ? "Search across all bookmarks via the Rust/WASM fuzzy engine."
            : s.globalSearchShortcut
              ? "Hidden on the bar — access via right-click menu or press Alt+/ anytime."
              : "Hidden on the bar — access via right-click menu or press Alt+/ while the bar is open.",
        keywords:
          "hide show right side bar icons toolbar buttons actions context menu right click search inline alt+/ slash fuzzy find magnifying glass",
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
  // 5B. Tab Panel 4: Extensions (Dedicated 7th Left-Rail Tab, 4 Internal Sub-Tabs)
  // ============================================================================
  const extensionsStudio = createExtensionsStudioPanel({
    appEl: app,
    initialSubTab: initialExtSubTab,
    extTabBadge,
    getSettings: () => settings,
    getReducedMotion: () => reducedMotionMedia.matches,
    hasActiveSearch: () => Boolean(searchInput.value.trim()),
    clearSearch: () => {
      searchInput.value = "";
      applySettingsFilter("");
    },
    setActiveTab,
    patch,
    flash,
    preview,
    builders: controlBuilders,
    syncControlFns,
  });
  tabPanels.set("extensions", extensionsStudio.panelEl);
  refreshExtensionPermissionState = extensionsStudio.refreshPermissionState;
  focusExtensionsSection = extensionsStudio.focusSection;
  isRecordingShortcutFn = extensionsStudio.isRecordingShortcut;

  // ============================================================================
  // 6. Tab Panel 4: Workspaces & Folders
  // ============================================================================
  const workspacesPanel = el("section", {
    className: "tab-panel",
    id: "panel-workspaces",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-workspaces" },
  });
  tabPanels.set("workspaces", workspacesPanel);
  workspacesPanel.appendChild(
    makeStudioPageHeader(
      "workspaces",
      "Folders & Workspaces",
      "Manage Chrome Bookmarks Bar live sync, custom root folders, and workspace switchers.",
    ),
  );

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
  registerCard(
    "workspaces",
    rootFolderCard,
    "sync chrome bookmarks bar bookmark manager two-way sync resync live root folder",
  );

  // Chrome Bookmarks Bar 2-Way Live Sync Status Banner & Actions
  const syncStatusTitleEl = el("span", {
    className: "bm-sync-title",
    id: "hb-sync-status-title",
    text: "Synced live with Chrome Bookmarks Bar",
  });
  const syncStatusPill = el(
    "span",
    { className: "ext-perm-pill bm-sync-pill", dataset: { state: "granted" } },
    el("span", { className: "ext-perm-dot bm-sync-dot", attrs: { "aria-hidden": "true" } }),
    syncStatusTitleEl,
  );
  const syncStatusMetaEl = el("span", {
    className: "bm-sync-meta",
    id: "hb-sync-status-meta",
    attrs: { "aria-live": "polite" },
  });

  const useDefaultBarBtn = el(
    "button",
    {
      className: "btn btn-sm",
      id: "hb-use-default-bar-btn",
      type: "button",
      attrs: { hidden: "" },
      on: {
        click: () => {
          void patch({ rootFolderId: "" }, "Switched to Chrome Bookmarks Bar").then(() =>
            refreshBookmarksState({ ignoreRevisionGuard: true }),
          );
        },
      },
    },
    uiLabel("Use Chrome Bookmarks Bar"),
  ) as HTMLButtonElement;

  let syncNowBusy = false;
  const syncNowBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm",
      id: "hb-sync-now-btn",
      type: "button",
    },
    makeRefreshSvg(13),
    uiLabel("Sync Now"),
  ) as HTMLButtonElement;

  syncNowBtn.addEventListener("click", async () => {
    if (syncNowBusy) return;
    syncNowBusy = true;
    syncNowBtn.disabled = true;
    try {
      const res = await sendBg<ForceSyncBookmarksResult>({ type: "FORCE_SYNC_BOOKMARKS" });
      if (
        isBookmarkUpdateNewer(res.revision, res.swEpoch, lastBookmarkRevision, lastBookmarkEpoch)
      ) {
        lastBookmarkRevision = res.revision;
        lastBookmarkEpoch = res.swEpoch;
      }
      initState = {
        ...initState,
        revision: res.revision,
        swEpoch: res.swEpoch,
        activeFolderId: res.activeFolderId,
        activeFolderTitle: res.activeFolderTitle,
        defaultBookmarksBarId: res.defaultBookmarksBarId,
        syncedAt: res.syncedAt,
        totalBookmarkCount: res.totalBookmarkCount,
      };
      await refreshBookmarksState({ ignoreRevisionGuard: true });
      flash(
        res.isDefaultBar
          ? `Synced live with Chrome Bookmarks Bar (${res.barItemCount} items)`
          : `Synced live · ${res.activeFolderTitle} (${res.barItemCount} items)`,
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not sync bookmarks");
    } finally {
      syncNowBusy = false;
      syncNowBtn.disabled = false;
    }
  });

  const openBmManagerBtn = el(
    "button",
    {
      className: "btn btn-sm",
      id: "hb-open-bm-manager-btn",
      type: "button",
      on: {
        click: () => {
          void sendBg({
            type: "OPEN_BOOKMARK_MANAGER",
            folderId: initState.activeFolderId || undefined,
          }).catch((err) => {
            flash(err instanceof Error ? err.message : "Could not open Bookmark Manager");
          });
        },
      },
    },
    makeExternalLinkSvg(12),
    uiLabel("Open Bookmark Manager"),
  ) as HTMLButtonElement;

  const bmSyncBanner = el(
    "div",
    {
      className: "ext-perm-banner bm-sync-banner",
      id: "hb-bm-sync-banner",
      dataset: { state: "granted" },
    },
    el("div", { className: "ext-perm-info" }, syncStatusPill, syncStatusMetaEl),
    el("div", { className: "bm-sync-actions" }, useDefaultBarBtn, syncNowBtn, openBmManagerBtn),
  );
  rootFolderCard.appendChild(bmSyncBanner);

  syncBookmarkSyncBanner = () => {
    const defaultBarId = initState.defaultBookmarksBarId ?? "";
    const isDefaultBar =
      !settings.rootFolderId || (Boolean(defaultBarId) && settings.rootFolderId === defaultBarId);
    const activeTitle = isDefaultBar
      ? "Bookmarks Bar"
      : folders.find((f) => f.id === settings.rootFolderId)?.title ||
        initState.activeFolderTitle ||
        "Custom Folder";

    syncStatusTitleEl.textContent = isDefaultBar
      ? "Synced live with Chrome Bookmarks Bar"
      : `Synced live · Custom Root: ${activeTitle}`;
    useDefaultBarBtn.hidden = isDefaultBar;

    const barItemCount = initState.items.filter((it) => it.type !== "separator").length;
    const totalBookmarkCount =
      typeof initState.totalBookmarkCount === "number"
        ? initState.totalBookmarkCount
        : barItemCount;
    const syncedAt = typeof initState.syncedAt === "number" ? initState.syncedAt : Date.now();
    syncStatusMetaEl.textContent = `${barItemCount} bar items · ${totalBookmarkCount} total bookmarks · ${formatSyncedTimestamp(syncedAt)}`;
  };
  syncControlFns.push(() => syncBookmarkSyncBanner());

  const rootOptions: Array<[string, string]> = [
    ["", "Browser Default (Bookmarks Bar)"],
    ...folders.map((f): [string, string] => [f.id, `${f.path} (${f.childCount})`]),
  ];
  const rootFolderRow = makeSelectRow(
    "workspaces",
    rootFolderCard,
    "Primary Bookmarks Bar Folder",
    "Pick a custom root folder (helpful on Vivaldi or multi-profile setups).",
    "rootFolderId",
    rootOptions,
    {
      keywords:
        "root folder primary bookmarks bar vivaldi profile sync chrome bookmarks bar bookmark manager two-way sync resync",
      onChange: () => {
        syncBookmarkSyncBanner();
        void patchQueue.then(() => refreshBookmarksState({ ignoreRevisionGuard: true }));
      },
    },
  );
  const rootFolderSelect = rootFolderRow.querySelector("select") as HTMLSelectElement | null;
  rebuildRootFolderSelectOptions = () => {
    if (!rootFolderSelect) return;
    const currentValue = settings.rootFolderId;
    const wasFocused = document.activeElement === rootFolderSelect;
    clearNode(rootFolderSelect);
    const nextOptions: Array<[string, string]> = [
      ["", "Browser Default (Bookmarks Bar)"],
      ...folders.map((f): [string, string] => [f.id, `${f.path} (${f.childCount})`]),
    ];
    let hasCurrent = currentValue === "";
    for (const [val, text] of nextOptions) {
      if (val === currentValue) hasCurrent = true;
      rootFolderSelect.appendChild(el("option", { text, attrs: { value: val } }));
    }
    if (!hasCurrent && currentValue) {
      rootFolderSelect.appendChild(
        el("option", { text: `Folder (${currentValue})`, attrs: { value: currentValue } }),
      );
    }
    rootFolderSelect.value = currentValue;
    if (wasFocused && document.activeElement !== rootFolderSelect) {
      rootFolderSelect.focus({ preventScroll: true });
    }
  };
  rootFolderCard.appendChild(rootFolderRow);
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

  const wsSelectedOnlyBtn = el(
    "button",
    {
      className: "chip-toggle",
      type: "button",
      attrs: { "aria-pressed": "false" },
      on: {
        click: () => {
          wsSelectedOnly = !wsSelectedOnly;
          wsSelectedOnlyBtn.setAttribute("aria-pressed", wsSelectedOnly ? "true" : "false");
          renderWorkspaceGrid();
        },
      },
    },
    uiLabel("Selected only"),
  );

  const wsClearBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          if (settings.workspaceFolderIds.length === 0) return;
          wsSelectedOnly = false;
          wsSelectedOnlyBtn.setAttribute("aria-pressed", "false");
          void patch({ workspaceFolderIds: [] }, "Cleared workspace folders");
        },
      },
    },
    uiLabel("Clear"),
  );

  const wsGrid = el("div", { className: "workspace-grid" });

  const renderWorkspaceGrid = () => {
    const activeEl = document.activeElement;
    const focusedFolderId =
      activeEl instanceof HTMLInputElement && wsGrid.contains(activeEl)
        ? (activeEl.dataset.folderId ?? null)
        : null;

    clearNode(wsGrid);
    const q = folderFilterText.trim().toLowerCase();
    const selectedSet = new Set(settings.workspaceFolderIds);
    const atLimit = selectedSet.size >= MAX_WORKSPACES;
    wsCountEl.textContent = `Selected ${selectedSet.size} / ${MAX_WORKSPACES} workspace folders`;
    setUiLabelText(wsTabBadge, `${selectedSet.size}/${MAX_WORKSPACES}`);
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

    let restoredFocusInput: HTMLInputElement | null = null;
    for (const folder of filtered) {
      const checked = selectedSet.has(folder.id);
      const cb = el("input", {
        type: "checkbox",
        dataset: { folderId: folder.id },
      }) as HTMLInputElement;
      cb.checked = checked;
      cb.disabled = !checked && atLimit;
      if (focusedFolderId && folder.id === focusedFolderId) {
        restoredFocusInput = cb;
      }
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

    if (restoredFocusInput && !restoredFocusInput.disabled) {
      restoredFocusInput.focus({ preventScroll: true });
    }
  };
  renderWorkspaceGridFn = renderWorkspaceGrid;

  wsFilterInput.addEventListener("input", () => {
    folderFilterText = wsFilterInput.value;
    renderWorkspaceGrid();
  });

  const wsLocationHintEl = el("p", {
    className: "row-desc",
    text: "",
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
      { className: "ext-bridge-explainer" },
      el("strong", { text: "How Workspaces Work & Where to Find Them" }),
      el("p", {
        text: 'Workspaces let you swap the entire Hover Bar between different bookmark folders (such as Work, Dev, Research, or Personal) in one click — without modifying Chrome\'s real Bookmarks Bar. Check 1 or more folders below and a Workspace Switcher pill (e.g. "Bookmarks Bar ▾") automatically appears on the far-left edge of Hover Bar. Click that pill anytime to switch the bar to another folder.',
      }),
    ),
    wsLocationHintEl,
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
    "workspace folders switcher picker filter selected clear far left pill swap folder",
  );
  syncControlFns.push((s) => {
    renderWorkspaceGrid();
    const count = s.workspaceFolderIds.length;
    if (!s.showWorkspaceSwitcher) {
      wsLocationHintEl.textContent =
        'Note: "Show Workspace Switcher" is currently turned off in Bookmarks & Actions — turn it on there to display the far-left switcher pill on Hover Bar.';
    } else if (count === 0) {
      wsLocationHintEl.textContent =
        "Status: No extra workspaces selected yet. Check any folder below and the Workspace Switcher pill will immediately appear on the far-left edge of Hover Bar.";
    } else {
      wsLocationHintEl.textContent = `Status: Active — hover to reveal Hover Bar and click the folder pill on the far-left edge to switch between your Primary Bookmarks Bar and your ${count} selected workspace folder${count === 1 ? "" : "s"}.`;
    }
  });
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
  sitesPanel.appendChild(
    makeStudioPageHeader(
      "sites",
      "Per-Site Rules",
      "Pin, require a modifier key, or disable Hover Bar on specific domains.",
    ),
  );

  const rulesList = el("div", { className: "rules-list" });
  const renderSiteRulesList = () => {
    clearNode(rulesList);
    const entries = Object.entries(settings.siteRules).sort(([a], [b]) => a.localeCompare(b));
    setUiLabelText(sitesTabBadge, String(entries.length));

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
      inlineModeSelect.addEventListener("change", () => {
        const nextMode = inlineModeSelect.value as SiteRuleMode;
        void enqueueSettingsMutation(
          () =>
            sendBg<Settings>({
              type: "SET_SITE_RULE",
              hostname: host,
              mode: nextMode,
            }),
          {
            onApplied: () => {
              flash(`Updated rule for ${host}`);
            },
            onError: (err) => {
              inlineModeSelect.value = mode;
              flash(err instanceof Error ? err.message : "Could not update rule");
            },
          },
        );
      });

      const removeBtn = el(
        "button",
        {
          className: "btn btn-sm btn-danger",
          type: "button",
          on: {
            click: () => {
              void enqueueSettingsMutation(
                () =>
                  sendBg<Settings>({
                    type: "SET_SITE_RULE",
                    hostname: host,
                    mode: "default",
                  }),
                {
                  onApplied: () => {
                    flash(`Removed rule for ${host}`);
                  },
                  onError: (err) => {
                    flash(err instanceof Error ? err.message : "Could not remove rule");
                  },
                },
              );
            },
          },
        },
        uiLabel("Remove"),
      );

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
    el("button", { className: "btn btn-primary", type: "submit" }, uiLabel("Add Rule")),
  );
  addRuleForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const h = normalizeHostnameInput(hostInput.value);
    if (!h) {
      flash("Enter a valid domain (e.g., figma.com)");
      return;
    }
    const nextMode = modeSelect.value as SiteRuleMode;
    void enqueueSettingsMutation(
      () =>
        sendBg<Settings>({
          type: "SET_SITE_RULE",
          hostname: h,
          mode: nextMode,
        }),
      {
        onApplied: () => {
          hostInput.value = "";
          flash(`Added rule for ${h}`);
        },
        onError: (err) => {
          flash(err instanceof Error ? err.message : "Could not add rule");
        },
      },
    );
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
  backupPanel.appendChild(
    makeStudioPageHeader(
      "backup",
      "Advanced & Backup",
      "Inspect browser shortcuts, export or import JSON backups, and reset defaults.",
    ),
  );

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
      keysWrap.appendChild(el("kbd", {}, uiLabel(part)));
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
      text: "Customize global shortcuts anytime at chrome://extensions/shortcuts. Press Alt+/ for instant fuzzy search (works even while hidden when enabled in Bookmarks & Actions).",
    }),
  );
  registerCard(
    "backup",
    shortcutsCard,
    "keyboard shortcuts keybindings alt+b alt+shift+l alt+/ commands",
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
      settings = clean;
      syncAllControls(settings, true);
      await enqueueSettingsMutation(
        () => sendBg<Settings>({ type: "UPDATE_SETTINGS", patch: clean }),
        {
          forceFullSync: true,
          onApplied: () => {
            flash("Settings imported");
          },
          onError: () => {
            flash("Invalid settings JSON file");
          },
        },
      );
    } catch {
      flash("Invalid settings JSON file");
    }
  });

  const resetBtn = el(
    "button",
    {
      className: "btn btn-danger",
      type: "button",
      on: {
        click: async () => {
          if (!confirmResetPending) {
            confirmResetPending = true;
            setUiLabelText(resetBtn, "Click again to confirm reset");
            if (confirmResetTimer !== null) window.clearTimeout(confirmResetTimer);
            confirmResetTimer = window.setTimeout(() => {
              confirmResetPending = false;
              setUiLabelText(resetBtn, "Reset Defaults");
            }, 4000);
            return;
          }
          confirmResetPending = false;
          if (confirmResetTimer !== null) window.clearTimeout(confirmResetTimer);
          setUiLabelText(resetBtn, "Reset Defaults");
          settings = sanitizeSettings(DEFAULT_SETTINGS);
          syncAllControls(settings, true);
          await enqueueSettingsMutation(
            () =>
              sendBg<Settings>({
                type: "UPDATE_SETTINGS",
                patch: DEFAULT_SETTINGS,
              }),
            {
              forceFullSync: true,
              onApplied: () => {
                flash("Reset to defaults");
              },
              onError: () => {
                flash("Could not reset settings");
              },
            },
          );
        },
      },
    },
    uiLabel("Reset Defaults"),
  );

  const clearFrecencyBtn = el(
    "button",
    {
      className: "btn",
      type: "button",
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
    },
    uiLabel("Clear Search Usage History"),
  );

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
      el(
        "button",
        {
          className: "btn",
          type: "button",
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
        },
        uiLabel("Export Settings JSON"),
      ),
      el(
        "button",
        {
          className: "btn",
          type: "button",
          on: { click: () => fileInput.click() },
        },
        uiLabel("Import Settings JSON"),
      ),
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
    el(
      "button",
      {
        className: "btn btn-sm",
        type: "button",
        on: {
          click: () => {
            searchInput.value = "";
            applySettingsFilter("");
            searchInput.focus();
          },
        },
      },
      uiLabel("Clear filter"),
    ),
  );

  const filterEmptyEl = el("div", {
    className: "filter-empty",
    attrs: { hidden: "" },
  });

  const searchableDisclosures: Array<{
    detailsEl: HTMLDetailsElement;
    savedOpen: boolean | null;
  }> = [
    { detailsEl: themeGallerySection.customSurfaceDisclosure, savedOpen: null },
    { detailsEl: studioThemeDisclosure, savedOpen: null },
  ];

  const applySettingsFilter = (rawQuery: string) => {
    const query = rawQuery.trim();
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0);
    searchWrap.dataset.hasValue = query.length > 0 ? "true" : "false";
    themeGallerySection.setSearchTokens(tokens, settings);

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
      for (const drawer of studioDrawers) {
        drawer.drawerEl.hidden = false;
        drawer.drawerEl.dataset.open = drawer.userOpen ? "true" : "false";
        drawer.triggerBtn.setAttribute("aria-expanded", drawer.userOpen ? "true" : "false");
        drawer.bodyEl.inert = !drawer.userOpen;
      }
      for (const disc of searchableDisclosures) {
        if (disc.savedOpen !== null) {
          disc.detailsEl.open = disc.savedOpen;
          disc.savedOpen = null;
        }
      }
      for (const [id, panel] of tabPanels) {
        delete panel.dataset.searchVisible;
        panel.hidden = id !== activeTab;
      }
      extensionsStudio.clearSearchFilter();
      return;
    }

    app.dataset.searching = "true";
    for (const disc of searchableDisclosures) {
      if (disc.savedOpen === null) {
        disc.savedOpen = disc.detailsEl.open;
      }
    }

    const visibleCards = new Set<HTMLElement>();
    const visiblePanels = new Set<TabId>();
    const visibleExtSubPanels = new Set<ExtSubTabId>();
    const matchedDrawers = new Set<HTMLElement>();
    const matchedDisclosures = new Set<HTMLDetailsElement>();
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
        if (row.extSubPanel) {
          visibleExtSubPanels.add(row.extSubPanel);
        }
        const parentDrawer = row.rowEl.closest<HTMLElement>(".studio-drawer");
        if (parentDrawer) {
          matchedDrawers.add(parentDrawer);
        }
        const parentDetails = row.rowEl.closest<HTMLDetailsElement>("details");
        if (parentDetails) {
          matchedDisclosures.add(parentDetails);
        }
        matchCount++;
      } else {
        row.labelEl.textContent = row.originalLabel;
        if (row.descEl) {
          clearNode(row.descEl);
          row.descEl.textContent = row.originalDesc;
        }
      }
    }

    for (const drawer of studioDrawers) {
      const isMatched = matchedDrawers.has(drawer.drawerEl);
      drawer.drawerEl.hidden = !isMatched;
      drawer.drawerEl.dataset.open = isMatched ? "true" : "false";
      drawer.triggerBtn.setAttribute("aria-expanded", isMatched ? "true" : "false");
      drawer.bodyEl.inert = !isMatched;
    }

    for (const disc of searchableDisclosures) {
      disc.detailsEl.open = matchedDisclosures.has(disc.detailsEl);
    }

    // Flatten and match all 4 #hb-extensions-card sub-panels seamlessly
    matchCount += extensionsStudio.applySearchFilter(
      tokens,
      visibleCards,
      visiblePanels,
      visibleExtSubPanels,
    );

    // Also match dedicated non-row cards (presets, workspace picker, site rules, shortcuts, backup)
    for (const meta of searchableCards) {
      if (!visibleCards.has(meta.cardEl) && meta.staticKeywords) {
        const matchedCard = tokens.every((tok) => meta.staticKeywords.includes(tok));
        if (matchedCard) {
          visibleCards.add(meta.cardEl);
          visiblePanels.add(meta.panelId);
          matchCount++;
          if (meta.cardEl === extensionsStudio.cardEl) {
            extensionsStudio.ensureGeneralVisibleIfCardMatched(visibleExtSubPanels);
          }
          if (meta.cardEl === studioThemeDisclosure) {
            studioThemeDisclosure.open = true;
          }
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
      filterEmptyEl.textContent = `No settings match "${query}". Try searching for "extensions", "pinned", "profiles", "bridge", "metals", "carbon", "eyedropper", "spacing", or "shadow".`;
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

  // `/` focuses settings search when not typing in another field or recording a shortcut
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "/" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (isRecordingShortcutFn()) return;
    const target = ev.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable ||
        Boolean(target.closest('.ext-kbd-recorder[data-recording="true"]')))
    ) {
      return;
    }
    ev.preventDefault();
    searchInput.focus();
    searchInput.select();
  });

  // ============================================================================
  // 10. Assemble 3-Zone Editorial Shell & Initial Sync
  // ============================================================================
  const previewDock = el(
    "aside",
    { className: "preview-dock", attrs: { "aria-label": "Live preview stage" } },
    preview.cardEl,
  );

  const mainCol = el(
    "main",
    { className: "main-col" },
    filterBanner,
    filterEmptyEl,
    appearancePanel,
    behaviorPanel,
    bookmarksPanel,
    extensionsStudio.panelEl,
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
  app.appendChild(previewDock);

  syncAllControls = (s: Settings, force = false) => {
    document.documentElement.dataset.motionStyle = s.motionStyle;
    document.documentElement.dataset.motion =
      reducedMotionMedia.matches || s.motionStyle === "off" ? "off" : "on";
    syncStudioTheme(s);
    preview.update(s);
    for (const fn of syncControlFns) {
      fn(s, force);
    }
    positionTabIndicator(true);
  };

  setActiveTab(activeTab, false, false);
  syncAllControls(settings, true);
  requestAnimationFrame(() => positionTabIndicator(true));
  if (initialExtSubTab) {
    focusExtensionsSection(false, initialExtSubTab);
  }
}

void initOptions();
