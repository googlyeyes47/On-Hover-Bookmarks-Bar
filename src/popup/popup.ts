import {
  BROWSER_THEME_PRESET_MAP,
  extractHostname,
  resolveClickDisposition,
  resolveSiteRuleDetailed,
  sanitizeAccentHex,
} from "../shared/defaults";
import {
  appendHighlightedText,
  appendQueryHighlightedText,
  applyAccentTokensToElement,
  clearNode,
  createMonogramIcon,
  deriveAccentTokens,
  el,
  svgIcon,
} from "../shared/dom";
import type {
  BarLayout,
  BgRequest,
  BookmarkNode,
  Depth3DMode,
  FolderSummary,
  HighlightRange,
  InitStatePayload,
  OpenDisposition,
  SearchResultItem,
  Settings,
  ShadowPreset,
  SiteRuleMode,
  SurfaceTexture,
  ThemeMode,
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
    15,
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
    13,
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
    15,
    "0 0 24 24",
    "info-banner-icon",
  );
}

function folderSvg(): SVGSVGElement {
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
    15,
  );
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
}

function buildSegmentedRow<V extends string>(
  label: string,
  options: ReadonlyArray<SegmentedOption<V>>,
  initialValue: V,
  onSelect: (value: V) => void,
  allowReselect?: () => boolean,
): { row: HTMLElement; sync: (activeValue: V) => void } {
  const buttons = new Map<V, HTMLButtonElement>();
  const group = el("div", {
    className: "seg-group",
    attrs: { role: "group", "aria-label": label },
  });

  for (const opt of options) {
    const btn = el("button", {
      className: "seg-btn",
      type: "button",
      text: opt.label,
      attrs: { "aria-pressed": String(opt.value === initialValue) },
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

    const [shortcutLabel, init, initialPinState] = await Promise.all([
      getToggleShortcutLabel(),
      sendBg<InitStatePayload>({ type: "GET_INIT_STATE", pageUrl: tabUrl }),
      isWebPage && typeof tabId === "number"
        ? sendBg<{ pinned: boolean; supported: boolean }>({
            type: "GET_TAB_PIN_STATE",
            tabId,
          }).catch(() => ({ pinned: false, supported: false }))
        : Promise.resolve({ pinned: false, supported: false }),
    ]);

    let currentSettings: Settings = init.settings;
    let currentBookmark = init.currentPageBookmark;

    const darkMql = window.matchMedia("(prefers-color-scheme: dark)");
    const syncAppearance = (settings: Settings) => {
      const isDark =
        settings.themeMode === "dark"
          ? true
          : settings.themeMode === "light"
            ? false
            : darkMql.matches;
      if (settings.themeMode === "auto") {
        document.documentElement.removeAttribute("data-theme");
      } else {
        document.documentElement.dataset.theme = settings.themeMode;
      }
      document.documentElement.dataset.motion = settings.motionStyle;
      const tokens = deriveAccentTokens(settings.accentPreset, settings.accentCustomHex, isDark);
      applyAccentTokensToElement(document.documentElement, tokens, "--");
    };

    syncAppearance(currentSettings);
    darkMql.addEventListener("change", () => syncAppearance(currentSettings));

    const folderStack: FolderStackEntry[] = [
      { id: init.activeFolderId, title: init.activeFolderTitle, items: init.items },
    ];

    const listEl = el("div", {
      id: "hb-pop-listbox",
      className: "list",
      attrs: { role: "listbox", "aria-label": "Bookmarks" },
    });
    const crumbEl = el("div", { className: "crumb", attrs: { "aria-live": "polite" } });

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

    let searchSeq = 0;
    let selectedIdx = 0;
    let visibleRows: Array<{ el: HTMLButtonElement; activate: (disp: OpenDisposition) => void }> =
      [];

    const syncActiveDescendant = () => {
      const current = visibleRows[selectedIdx];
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
        prev.el.setAttribute("aria-selected", "false");
      }
      selectedIdx = (nextIdx + visibleRows.length) % visibleRows.length;
      const next = visibleRows[selectedIdx];
      if (next) {
        next.el.dataset.selected = "true";
        next.el.setAttribute("aria-selected", "true");
        next.el.scrollIntoView({ block: "nearest" });
      }
      syncActiveDescendant();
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

    const renderFolder = () => {
      const current = folderStack.at(-1);
      if (!current) return;
      visibleRows = [];
      selectedIdx = 0;
      clearNode(crumbEl);
      if (folderStack.length > 1) {
        crumbEl.appendChild(
          el("button", {
            className: "btn-small",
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
      crumbEl.appendChild(el("span", { text: current.title }));

      clearNode(listEl);
      const items = current.items.filter((i) => i.type !== "separator");
      if (items.length === 0) {
        listEl.appendChild(el("div", { className: "empty", text: "This folder is empty." }));
        syncActiveDescendant();
        return;
      }

      for (const item of items) {
        const isFolder = item.type === "folder";
        const rowIdx = visibleRows.length;
        const isSelected = rowIdx === 0;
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
            dataset: { selected: String(isSelected) },
          },
          isFolder
            ? el("span", { className: "row-icon" }, folderSvg())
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
    };

    const renderSearch = async (query: string) => {
      const seq = ++searchSeq;
      try {
        const hits = await sendBg<SearchResultItem[]>({
          type: "SEARCH_BOOKMARKS",
          query,
          limit: 25,
        });
        if (seq !== searchSeq || searchInput.value.trim() !== query) return;
        visibleRows = [];
        selectedIdx = 0;
        clearNode(crumbEl);
        crumbEl.appendChild(
          el("span", {
            text: `${hits.length} ${hits.length === 1 ? "result" : "results"} for "${query}"`,
          }),
        );
        clearNode(listEl);

        if (hits.length === 0) {
          listEl.appendChild(el("div", { className: "empty", text: "No matching bookmarks." }));
          syncActiveDescendant();
          return;
        }
        for (const hit of hits) {
          const rowIdx = visibleRows.length;
          const isSelected = rowIdx === 0;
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
              dataset: { selected: String(isSelected) },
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
      } catch {
        // Ignore stale error
      }
    };

    const refreshBookmarksView = async () => {
      try {
        const refreshed = await sendBg<InitStatePayload>({
          type: "GET_INIT_STATE",
          pageUrl: tabUrl,
        });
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

        const q = searchInput.value.trim();
        if (q) {
          void renderSearch(q);
        } else {
          renderFolder();
        }
      } catch {
        // Ignore transient refresh failure
      }
    };

    let timer: number | null = null;
    searchInput.addEventListener("input", () => {
      if (timer !== null) window.clearTimeout(timer);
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
        renderFolder();
      } else if (e.key === "Backspace" && !searchInput.value && folderStack.length > 1) {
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

    const drawerSyncFns: Array<(s: Settings) => void> = [];
    const applySettingPatch = async (patch: Partial<Settings>) => {
      try {
        const updated = await sendBg<Settings>({ type: "UPDATE_SETTINGS", patch });
        currentSettings = updated;
        syncAppearance(currentSettings);
        for (const fn of drawerSyncFns) fn(currentSettings);
      } catch {
        // Ignore transient RPC error
      }
    };

    const themeDot = el("span", {
      className: "drawer-theme-dot",
      attrs: { "aria-hidden": "true" },
    });
    const themeStripLabel = el("span", { className: "drawer-theme-label" });
    const themeResetBtn = el("button", {
      className: "drawer-theme-reset",
      type: "button",
      text: "Auto",
      title: "Return bar surface to automatic Light / Dark theme",
      attrs: { "aria-label": "Reset theme match to Auto" },
    });
    const themeStrip = el(
      "div",
      { className: "drawer-theme-strip" },
      el("div", { className: "drawer-theme-info" }, themeDot, themeStripLabel),
      themeResetBtn,
    );

    const syncThemeStrip = (s: Settings) => {
      if (s.themeSurfaceMode === "auto") {
        themeStrip.hidden = true;
        return;
      }
      themeStrip.hidden = false;
      let hex: string;
      let labelText: string;
      if (s.themeSurfaceMode === "preset") {
        const preset = BROWSER_THEME_PRESET_MAP.get(s.themePresetId);
        hex = preset ? preset.barHex : sanitizeAccentHex(s.customBarHex, "#d2d6dc");
        labelText = preset ? `Theme: ${preset.name}` : "Theme: Preset";
      } else {
        hex = sanitizeAccentHex(s.customBarHex, "#d2d6dc");
        labelText = `Theme: Custom ${hex}`;
      }
      themeDot.style.setProperty("--dot-bg", hex);
      themeStripLabel.textContent = labelText;
      themeStripLabel.title = labelText;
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

    const openOptions = async () => {
      try {
        await chrome.runtime.openOptionsPage();
        window.close();
      } catch {
        // Ignore transient runtime failure
      }
    };

    styleDrawer.appendChild(themeStrip);
    styleDrawer.appendChild(themeRow.row);
    styleDrawer.appendChild(layoutRow.row);
    styleDrawer.appendChild(styleRow.row);
    styleDrawer.appendChild(materialRow.row);
    styleDrawer.appendChild(shadowRow.row);
    styleDrawer.appendChild(depthRow.row);
    styleDrawer.appendChild(
      el("button", {
        className: "drawer-footer-btn",
        type: "button",
        text: "Theme matcher, sizing & live preview →",
        on: { click: () => void openOptions() },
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
      let foldersCache: FolderSummary[] | null = null;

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

      const syncBookmarkUi = () => {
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
          bookmarkBtn.title = `Save this page to ${init.activeFolderTitle}`;
        }
        bmSaveBtn.disabled = bookmarkBusy;
        bmRemoveBtn.disabled = bookmarkBusy;
      };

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
              text: init.activeFolderTitle || "Current Folder",
              attrs: { value: selectedParentId },
            }),
          );
        }
        bmFolderSelect.value = selectedParentId;
      };

      syncBookmarkUi();

      bookmarkBtn.addEventListener("click", async () => {
        if (bookmarkBusy) return;
        if (!currentBookmark) {
          bookmarkBusy = true;
          syncBookmarkUi();
          try {
            const created = await sendBg<BookmarkNode>({
              type: "CREATE_BOOKMARK",
              title: tabTitle || hostname || tabUrl,
              url: tabUrl,
              parentId: init.activeFolderId,
            });
            currentBookmark = {
              id: created.id,
              title: created.title,
              url: created.url ?? tabUrl,
              parentId: created.parentId || init.activeFolderId,
            };
            void refreshBookmarksView();
          } catch {
            // Ignore transient failure
          } finally {
            bookmarkBusy = false;
            syncBookmarkUi();
          }
          return;
        }

        const opening = !bmEditorOpen;
        setBmEditorOpen(opening);
        syncBookmarkUi();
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
          syncBookmarkUi();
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
        syncBookmarkUi();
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
          syncBookmarkUi();
          bookmarkBtn.focus();
        }
      });

      bmRemoveBtn.addEventListener("click", async () => {
        if (bookmarkBusy || !currentBookmark) return;
        const targetId = currentBookmark.id;
        bookmarkBusy = true;
        syncBookmarkUi();
        try {
          await sendBg<{ ok: boolean }>({ type: "DELETE_BOOKMARK", id: targetId });
          currentBookmark = null;
          setBmEditorOpen(false);
          void refreshBookmarksView();
        } catch {
          // Ignore transient failure
        } finally {
          bookmarkBusy = false;
          syncBookmarkUi();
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
      crumbEl,
      listEl,
    );

    const headerStack = el("div", { className: "header-stack" }, header, drawerCollapse);
    container.appendChild(headerStack);
    container.appendChild(pageSection);
    container.appendChild(browserCard);

    renderFolder();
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
