import {
  BROWSER_THEME_PRESET_MAP,
  getThemeFamilyId,
  isLegacyThemePresetId,
  matchesSizePreset,
  SIZE_PRESETS,
  sanitizeAccentHex,
} from "../shared/defaults";
import { ACCENT_PRESET_OPTIONS, clearNode, el } from "../shared/dom";
import { MAX_EFFECTS_PER_THEME, resolveActiveThemeEffectIds } from "../shared/theme-effects";
import type {
  BarLayout,
  BrowserThemePresetId,
  CustomStylePreset,
  Depth3DMode,
  FolderIconStyle,
  Settings,
  ShadowPreset,
  SurfaceTexture,
  ThemeMode,
  VisualStyle,
} from "../shared/types";

export type StyleDrawerTabId = "themes" | "tune";

export interface StyleDrawerOptions {
  initialSettings: Settings;
  initialCustomPresets: readonly CustomStylePreset[];
  onPatchSettings: (patch: Partial<Settings>) => Promise<void> | void;
  onOpenOptionsSection: (hash: string) => Promise<void> | void;
  onRequestClose: () => void;
  onOpenChange?: (open: boolean) => void;
}

export interface StyleDrawerController {
  readonly drawerEl: HTMLElement;
  readonly collapseEl: HTMLElement;
  isOpen(): boolean;
  setOpen(open: boolean): void;
  getActiveTab(): StyleDrawerTabId;
  setActiveTab(tab: StyleDrawerTabId, focusTab?: boolean): void;
  syncSettings(settings: Settings): void;
  syncCustomPresets(presets: readonly CustomStylePreset[]): void;
}

interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  title?: string;
  dataset?: Record<string, string>;
}

type SizePresetId = "compact" | "standard" | "comfortable" | "large";

function resolveActiveSizePresetId(settings: Settings): SizePresetId | null {
  for (const preset of SIZE_PRESETS) {
    if (matchesSizePreset(settings, preset)) {
      return preset.id as SizePresetId;
    }
  }
  return null;
}

interface QuickThemeEntry {
  id: BrowserThemePresetId;
  shortLabel: string;
}

const POPUP_QUICK_THEMES: readonly QuickThemeEntry[] = [
  // Top 4 Jury Metals (#1–#4)
  { id: "natural-titanium", shortLabel: "Titanium" },
  { id: "brushed-titanium", shortLabel: "Space Black" },
  { id: "sunburst-slate", shortLabel: "Sunburst" },
  { id: "dark-ruthenium", shortLabel: "Ruthenium" },
  // Curated Dark & Porcelain
  { id: "dark-brushed-metal", shortLabel: "Dark Metal" },
  { id: "dark-oled", shortLabel: "Dark OLED" },
  { id: "kyoto-obsidian", shortLabel: "Kyoto Ink" },
  { id: "botanical-porcelain", shortLabel: "Porcelain" },
  // 4 Seasons
  { id: "spring-blossom", shortLabel: "Spring" },
  { id: "summer-solstice", shortLabel: "Summer" },
  { id: "autumn-ember", shortLabel: "Fall" },
  { id: "winter-frost", shortLabel: "Winter" },
  // Daylight, Weather & Aerospace Carbon
  { id: "warm-oled", shortLabel: "Warm OLED" },
  { id: "rainy-day", shortLabel: "Rainy" },
  { id: "sunny-day", shortLabel: "Sunny" },
  { id: "aerospace-carbon", shortLabel: "Aerospace" },
];

type PopupEffectsMode = "animated" | "static" | "off";

function resolvePopupEffectsMode(settings: Settings): PopupEffectsMode {
  if (!settings.themeEffectsEnabled) return "off";
  if (settings.motionStyle === "off") return "static";
  return settings.themeEffectsAnimated ? "animated" : "static";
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

interface SegmentedRowResult<V extends string> {
  row: HTMLElement;
  head: HTMLElement;
  group: HTMLElement;
  sync: (activeValue: V | null) => void;
}

function buildSegmentedRow<V extends string>(
  label: string,
  options: ReadonlyArray<SegmentedOption<V>>,
  initialValue: V | null,
  onSelect: (value: V) => void,
  opts?: {
    rowKey?: string;
    allowReselect?: () => boolean;
    ariaLabel?: string;
    statusChildren?: Array<HTMLElement | null>;
  },
): SegmentedRowResult<V> {
  const buttons = new Map<V, HTMLButtonElement>();
  const group = el("div", {
    className: "seg-group",
    attrs: { role: "group", "aria-label": opts?.ariaLabel ?? label },
  });

  for (const opt of options) {
    const btn = el(
      "button",
      {
        className: "seg-btn",
        type: "button",
        title: opt.title,
        attrs: { "aria-pressed": String(initialValue !== null && opt.value === initialValue) },
        dataset: opt.dataset,
        on: {
          click: () => {
            if (btn.getAttribute("aria-pressed") === "true" && !opts?.allowReselect?.()) return;
            onSelect(opt.value);
          },
        },
      },
      el("span", { className: "pop-btn-label", text: opt.label }),
    );
    buttons.set(opt.value, btn);
    group.appendChild(btn);
  }

  const labelEl = el("span", { className: "drawer-label", text: label });
  const statusWrap =
    opts?.statusChildren && opts.statusChildren.length > 0
      ? el("div", { className: "drawer-row-status" }, ...opts.statusChildren)
      : null;

  const head = el("div", { className: "drawer-row-head" }, labelEl, statusWrap);
  const row = el(
    "div",
    {
      className: "drawer-row",
      dataset: opts?.rowKey ? { drawerRow: opts.rowKey } : undefined,
    },
    head,
    group,
  );

  const sync = (activeValue: V | null) => {
    for (const [val, btn] of buttons.entries()) {
      btn.setAttribute("aria-pressed", String(activeValue !== null && val === activeValue));
    }
  };

  return { row, head, group, sync };
}

export function createStyleDrawer(options: StyleDrawerOptions): StyleDrawerController {
  let currentSettings = options.initialSettings;
  let customPresets: CustomStylePreset[] = [...options.initialCustomPresets];
  let drawerOpen = false;
  let activeTab: StyleDrawerTabId = "themes";

  const drawerSyncFns: Array<(s: Settings) => void> = [];

  const drawerEl = el("section", {
    id: "hb-pop-style-drawer",
    className: "card drawer",
    attrs: { "aria-label": "Quick appearance settings" },
  });

  const collapseEl = el(
    "div",
    {
      className: "collapse-shell",
      dataset: { open: "false" },
    },
    el("div", { className: "collapse-inner" }, drawerEl),
  );
  collapseEl.inert = true;

  // ── 1. Compact 2-Tab Bar (Themes | Tune) ──
  const tabThemesBtn = el(
    "button",
    {
      id: "hb-pop-drawer-tab-themes",
      className: "drawer-tab",
      type: "button",
      attrs: {
        role: "tab",
        "aria-selected": "true",
        "aria-controls": "hb-pop-drawer-panel-themes",
        tabindex: "0",
      },
      dataset: { drawerTab: "themes" },
    },
    el("span", { className: "drawer-tab-label", text: "Themes" }),
  );

  const tabTuneBtn = el(
    "button",
    {
      id: "hb-pop-drawer-tab-tune",
      className: "drawer-tab",
      type: "button",
      attrs: {
        role: "tab",
        "aria-selected": "false",
        "aria-controls": "hb-pop-drawer-panel-tune",
        tabindex: "-1",
      },
      dataset: { drawerTab: "tune" },
    },
    el("span", { className: "drawer-tab-label", text: "Tune" }),
  );

  const tabsBar = el(
    "div",
    {
      className: "drawer-tabs-bar",
      attrs: { role: "tablist", "aria-label": "Quick style sections" },
    },
    tabThemesBtn,
    tabTuneBtn,
  );
  const tabsWrap = el("div", { className: "drawer-tabs-wrap" }, tabsBar);

  // ── 2. Tabpanel 1: Themes (Unified Active Header + 16 Quick Themes + Theme Effects) ──
  const themeDot = el("span", {
    className: "drawer-theme-dot",
    attrs: { "aria-hidden": "true" },
  });
  const themeHeaderLabel = el("span", { className: "drawer-theme-label" });
  const themesMetaEl = el("span", { className: "drawer-themes-meta", text: "16 presets" });

  const themeResetBtn = el(
    "button",
    {
      className: "drawer-theme-reset",
      type: "button",
      title: "Return bar surface to follow OS Light / Dark polarity",
      attrs: { "aria-label": "Reset bar theme to Match OS" },
    },
    el("span", { className: "pop-btn-label", text: "Match OS" }),
  );

  const themeHeaderActions = el(
    "div",
    { className: "drawer-theme-actions" },
    themesMetaEl,
    themeResetBtn,
  );

  const activeThemeHeader = el(
    "div",
    { id: "hb-pop-active-theme-header", className: "drawer-themes-head" },
    el("div", { className: "drawer-theme-info" }, themeDot, themeHeaderLabel),
    themeHeaderActions,
  );

  const syncActiveThemeHeader = (s: Settings) => {
    const isAutoSurface = s.themeSurfaceMode === "auto";
    themeResetBtn.hidden = isAutoSurface;
    themesMetaEl.hidden = !isAutoSurface;

    if (s.themeSurfaceMode === "preset") {
      const preset = BROWSER_THEME_PRESET_MAP.get(s.themePresetId);
      const hex = preset ? preset.barHex : sanitizeAccentHex(s.customBarHex, "#d2d6dc");
      const isLegacy = isLegacyThemePresetId(s.themePresetId) || Boolean(preset?.isLegacy);

      let labelText: string;
      let titleText: string;
      if (preset) {
        const displayName =
          isLegacy && !preset.name.includes("(Legacy)") ? `${preset.name} (Legacy)` : preset.name;
        labelText = `Active: ${displayName}`;
        titleText = `${displayName} — ${preset.tagline}`;
      } else {
        labelText = isLegacy ? "Active: Preset (Legacy)" : "Active: Preset";
        titleText = labelText;
      }

      delete themeDot.dataset.mode;
      if (preset && (Boolean(preset.metalFinishId) || preset.surfaceTexture === "brushed-metal")) {
        themeDot.dataset.metallic = preset.isDark ? "dark" : "light";
      } else {
        delete themeDot.dataset.metallic;
      }

      themeDot.style.setProperty("--dot-bg", hex);
      themeHeaderLabel.textContent = labelText;
      themeHeaderLabel.title = titleText;
      return;
    }

    if (s.themeSurfaceMode === "custom") {
      const hex = sanitizeAccentHex(s.customBarHex, "#d2d6dc");
      delete themeDot.dataset.mode;
      delete themeDot.dataset.metallic;
      themeDot.style.setProperty("--dot-bg", hex);
      themeHeaderLabel.textContent = `Active: Custom ${hex}`;
      themeHeaderLabel.title = `Custom bar surface ${hex}`;
      return;
    }

    delete themeDot.dataset.metallic;
    themeDot.dataset.mode = s.themeMode;
    themeDot.style.removeProperty("--dot-bg");
    const polarityLabel =
      s.themeMode === "auto" ? "Match OS" : s.themeMode === "light" ? "Light" : "Dark";
    themeHeaderLabel.textContent = `Active: ${polarityLabel}`;
    themeHeaderLabel.title =
      s.themeMode === "auto"
        ? "Bar follows system Light / Dark polarity"
        : `Bar follows manual ${polarityLabel} polarity`;
  };
  syncActiveThemeHeader(currentSettings);
  drawerSyncFns.push(syncActiveThemeHeader);

  themeResetBtn.addEventListener("click", async () => {
    const hadFocus = document.activeElement === themeResetBtn;
    await options.onPatchSettings({ themeSurfaceMode: "auto" });
    if (hadFocus) {
      tabThemesBtn.focus();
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
          ? `Top 5 Surface #${preset.nonMetalJuryRank} — ${preset.name}: ${preset.tagline}`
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
            void options.onPatchSettings({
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

  const syncQuickThemes = (s: Settings) => {
    for (const [presetId, btn] of quickThemeButtons.entries()) {
      btn.setAttribute("aria-pressed", String(isQuickThemeActive(s, presetId)));
    }
  };
  syncQuickThemes(currentSettings);
  drawerSyncFns.push(syncQuickThemes);

  // Compact Theme Effects Row
  const effectsCountLabel = el("span", { className: "pop-fx-count-label" });
  const effectsCountBadge = el(
    "span",
    {
      className: "pop-fx-count",
      attrs: { "aria-live": "polite" },
    },
    effectsCountLabel,
  );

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
    const btn = el(
      "button",
      {
        className: "seg-btn pop-fx-btn",
        type: "button",
        attrs: { "aria-pressed": String(resolvePopupEffectsMode(currentSettings) === spec.mode) },
        dataset: { popFxMode: spec.mode },
        on: {
          click: () => {
            if (btn.disabled || btn.getAttribute("aria-pressed") === "true") return;
            void options.onPatchSettings(spec.patch);
          },
        },
      },
      el("span", { className: "pop-btn-label", text: spec.label }),
    );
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
      effectsCountLabel.textContent = `${activeCount}/${MAX_EFFECTS_PER_THEME}`;
      effectsCountBadge.dataset.active = String(activeCount > 0);
      effectsCountBadge.title = `${activeCount} of ${MAX_EFFECTS_PER_THEME} theme effects active`;
    } else {
      effectsCountLabel.textContent = "";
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

  const themesPanel = el(
    "div",
    {
      id: "hb-pop-drawer-panel-themes",
      className: "drawer-panel drawer-panel-themes",
      attrs: {
        role: "tabpanel",
        "aria-labelledby": "hb-pop-drawer-tab-themes",
      },
      dataset: { drawerPanel: "themes" },
    },
    activeThemeHeader,
    quickThemesStrip,
    effectsRow,
  );

  // ── 3. Tabpanel 2: Tune (Polarity, Layout, Style, Material + PBR clarity, Shadow, Depth, Folders, Saved Looks) ──
  const polarityHintLabel = el("span", { className: "pop-btn-label", text: "Preset active" });
  const polarityHintPill = el(
    "span",
    {
      className: "drawer-status-pill drawer-polarity-hint",
      dataset: { polarityHint: "true" },
    },
    polarityHintLabel,
  );
  polarityHintPill.hidden = true;

  const polarityRow = buildSegmentedRow<ThemeMode>(
    "Polarity",
    [
      { value: "auto", label: "Auto", dataset: { popPolarity: "auto" } },
      { value: "light", label: "Light", dataset: { popPolarity: "light" } },
      { value: "dark", label: "Dark", dataset: { popPolarity: "dark" } },
    ],
    currentSettings.themeSurfaceMode === "auto" ? currentSettings.themeMode : null,
    (value) => void options.onPatchSettings({ themeSurfaceMode: "auto", themeMode: value }),
    {
      rowKey: "polarity",
      allowReselect: () => currentSettings.themeSurfaceMode !== "auto",
      ariaLabel: "Bar polarity",
      statusChildren: [polarityHintPill],
    },
  );

  const syncPolarityRow = (s: Settings) => {
    const isOverridden = s.themeSurfaceMode !== "auto";
    // Never leave Auto highlighted with aria-pressed="true" while a preset/custom theme overrides surface polarity
    polarityRow.sync(isOverridden ? null : s.themeMode);
    polarityRow.row.dataset.dimmed = String(isOverridden);
    polarityRow.row.dataset.overridden = String(isOverridden);
    polarityRow.row.dataset.hasStatus = String(isOverridden);
    polarityHintPill.hidden = !isOverridden;
    if (isOverridden) {
      polarityHintLabel.textContent =
        s.themeSurfaceMode === "preset" ? "Preset active" : "Custom active";
      polarityRow.row.title =
        s.themeSurfaceMode === "preset"
          ? "Preset theme controls bar surface — click Auto, Light, or Dark to switch back"
          : "Custom color controls bar surface — click Auto, Light, or Dark to switch back";
    } else {
      polarityRow.row.removeAttribute("title");
    }
  };
  syncPolarityRow(currentSettings);
  drawerSyncFns.push(syncPolarityRow);

  const layoutRow = buildSegmentedRow<BarLayout>(
    "Layout",
    [
      { value: "edge", label: "Edge" },
      { value: "floating", label: "Floating Pill" },
    ],
    currentSettings.barLayout,
    (value) => void options.onPatchSettings({ barLayout: value }),
    { rowKey: "layout" },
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
    (value) => void options.onPatchSettings({ visualStyle: value }),
    { rowKey: "style" },
  );
  drawerSyncFns.push((s) => styleRow.sync(s.visualStyle));

  // Material Row with P1-3 PBR Override Clarity
  const pbrNativeHint = el(
    "span",
    {
      className: "drawer-status-pill drawer-pbr-hint",
      dataset: { pbrHint: "native" },
    },
    el("span", { className: "pop-btn-label", text: "PBR native" }),
  );
  pbrNativeHint.hidden = true;

  const restorePbrBtn = el(
    "button",
    {
      className: "drawer-pbr-restore",
      type: "button",
      dataset: { action: "restore-pbr" },
    },
    el("span", { className: "pop-btn-label", text: "Restore PBR" }),
  );
  restorePbrBtn.hidden = true;

  const materialRow = buildSegmentedRow<SurfaceTexture>(
    "Material",
    [
      { value: "smooth", label: "Smooth", dataset: { popMaterial: "smooth" } },
      { value: "brushed-metal", label: "Brushed", dataset: { popMaterial: "brushed-metal" } },
      { value: "anodized", label: "Anodized", dataset: { popMaterial: "anodized" } },
      { value: "carbon", label: "Carbon", dataset: { popMaterial: "carbon" } },
    ],
    currentSettings.surfaceTexture,
    (value) => void options.onPatchSettings({ surfaceTexture: value }),
    {
      rowKey: "material",
      statusChildren: [pbrNativeHint, restorePbrBtn],
    },
  );

  restorePbrBtn.addEventListener("click", async () => {
    const preset = BROWSER_THEME_PRESET_MAP.get(currentSettings.themePresetId);
    if (!preset) return;
    const hadFocus = document.activeElement === restorePbrBtn;
    await options.onPatchSettings({ surfaceTexture: preset.surfaceTexture });
    if (hadFocus) {
      const target =
        materialRow.group.querySelector<HTMLButtonElement>('.seg-btn[aria-pressed="true"]') ??
        materialRow.group.querySelector<HTMLButtonElement>(".seg-btn");
      target?.focus();
    }
  });

  const syncMaterialRow = (s: Settings) => {
    materialRow.sync(s.surfaceTexture);
    const isHighContrast = s.visualStyle === "high-contrast";
    const activePreset =
      s.themeSurfaceMode === "preset" && !isLegacyThemePresetId(s.themePresetId)
        ? BROWSER_THEME_PRESET_MAP.get(s.themePresetId)
        : undefined;
    const isPbrPreset = Boolean(
      activePreset && (activePreset.metalFinishId || activePreset.pbrFinishId),
    );
    const isNativePbr = Boolean(
      isPbrPreset && activePreset && s.surfaceTexture === activePreset.surfaceTexture,
    );
    const isOverriddenPbr = Boolean(
      isPbrPreset && activePreset && s.surfaceTexture !== activePreset.surfaceTexture,
    );

    materialRow.row.dataset.dimmed = String(isHighContrast);
    materialRow.row.dataset.pbrState =
      isHighContrast || !isPbrPreset ? "none" : isNativePbr ? "native" : "overridden";
    materialRow.row.dataset.hasStatus = String(!isHighContrast && isPbrPreset);

    pbrNativeHint.hidden = isHighContrast || !isNativePbr;
    restorePbrBtn.hidden = isHighContrast || !isOverriddenPbr;

    if (isHighContrast) {
      materialRow.row.title = "Surface material is paused in Contrast style";
      pbrNativeHint.removeAttribute("title");
      restorePbrBtn.removeAttribute("title");
    } else if (isNativePbr && activePreset) {
      const hintCopy = `Native PBR finish active for ${activePreset.name} — pick another material to apply a pure-CSS override`;
      materialRow.row.title = hintCopy;
      pbrNativeHint.title = hintCopy;
    } else if (isOverriddenPbr && activePreset) {
      const overrideKind =
        s.surfaceTexture === "brushed-metal" ? "PBR Metal override" : "Pure-CSS material override";
      const restoreCopy = `${overrideKind} active — click Restore PBR to return to ${activePreset.name}`;
      materialRow.row.title = restoreCopy;
      restorePbrBtn.title = `Restore native PBR surface for ${activePreset.name}`;
      restorePbrBtn.setAttribute(
        "aria-label",
        `Restore native PBR surface for ${activePreset.name}`,
      );
    } else {
      materialRow.row.removeAttribute("title");
      pbrNativeHint.removeAttribute("title");
      restorePbrBtn.removeAttribute("title");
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
    (value) => void options.onPatchSettings({ shadowPreset: value }),
    { rowKey: "shadow" },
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
    (value) => void options.onPatchSettings({ depth3d: value }),
    { rowKey: "depth" },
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
    (value) => void options.onPatchSettings({ folderIconStyle: value }),
    { rowKey: "folders", ariaLabel: "Folder Style" },
  );
  drawerSyncFns.push((s) => folderStyleRow.sync(s.folderIconStyle));

  const sizeRow = buildSegmentedRow<SizePresetId>(
    "Size",
    SIZE_PRESETS.map((preset) => ({
      value: preset.id as SizePresetId,
      label: preset.name,
      title: `${preset.name} (${preset.tagline})`,
      dataset: { popSize: preset.id },
    })),
    resolveActiveSizePresetId(currentSettings),
    (value) => {
      const preset = SIZE_PRESETS.find((p) => p.id === value);
      if (preset) {
        void options.onPatchSettings(preset.patch);
      }
    },
    { rowKey: "size", ariaLabel: "Bar Size" },
  );
  drawerSyncFns.push((s) => sizeRow.sync(resolveActiveSizePresetId(s)));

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
        ? el(
            "button",
            {
              className: "drawer-looks-manage",
              type: "button",
              title: "Manage saved looks in Settings",
              on: { click: () => void options.onOpenOptionsSection("#appearance") },
            },
            el("span", { className: "pop-btn-label", text: "Settings →" }),
          )
        : null,
    );
    savedLooksSection.appendChild(head);

    if (customPresets.length === 0) {
      savedLooksSection.appendChild(
        el(
          "div",
          { className: "pop-looks-empty" },
          el("span", { className: "pop-looks-hint", text: "No saved looks yet." }),
          el(
            "button",
            {
              className: "pop-looks-studio-btn",
              type: "button",
              on: { click: () => void options.onOpenOptionsSection("#appearance") },
            },
            el("span", { className: "pop-btn-label", text: "Create in Settings →" }),
          ),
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
              void options.onPatchSettings(preset.patch);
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

  const tunePanel = el(
    "div",
    {
      id: "hb-pop-drawer-panel-tune",
      className: "drawer-panel drawer-panel-tune",
      attrs: {
        role: "tabpanel",
        "aria-labelledby": "hb-pop-drawer-tab-tune",
      },
      dataset: { drawerPanel: "tune" },
    },
    polarityRow.row,
    layoutRow.row,
    styleRow.row,
    materialRow.row,
    shadowRow.row,
    depthRow.row,
    folderStyleRow.row,
    sizeRow.row,
    savedLooksSection,
  );
  tunePanel.hidden = true;

  // ── 4. Pinned Compact Footer CTA ──
  const footer = el(
    "div",
    { className: "drawer-footer" },
    el(
      "button",
      {
        className: "drawer-footer-btn",
        type: "button",
        on: { click: () => void options.onOpenOptionsSection("#appearance") },
      },
      el("span", { className: "pop-btn-label", text: "All appearance settings →" }),
    ),
  );

  drawerEl.appendChild(tabsWrap);
  drawerEl.appendChild(themesPanel);
  drawerEl.appendChild(tunePanel);
  drawerEl.appendChild(footer);

  // ── Tab switching & WAI-ARIA keyboard navigation ──
  const setActiveTab = (tab: StyleDrawerTabId, focusTab = false) => {
    const changed = activeTab !== tab;
    activeTab = tab;
    const isThemes = tab === "themes";

    tabThemesBtn.setAttribute("aria-selected", String(isThemes));
    tabThemesBtn.setAttribute("tabindex", isThemes ? "0" : "-1");
    tabTuneBtn.setAttribute("aria-selected", String(!isThemes));
    tabTuneBtn.setAttribute("tabindex", isThemes ? "-1" : "0");

    themesPanel.hidden = !isThemes;
    tunePanel.hidden = isThemes;
    if (changed) {
      (isThemes ? themesPanel : tunePanel).scrollTop = 0;
    }

    if (focusTab) {
      (isThemes ? tabThemesBtn : tabTuneBtn).focus();
    }
  };

  tabThemesBtn.addEventListener("click", () => setActiveTab("themes", false));
  tabTuneBtn.addEventListener("click", () => setActiveTab("tune", false));

  tabsBar.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const nextTab: StyleDrawerTabId =
        e.key === "Home"
          ? "themes"
          : e.key === "End"
            ? "tune"
            : activeTab === "themes"
              ? "tune"
              : "themes";
      setActiveTab(nextTab, true);
    }
  });

  const setOpen = (open: boolean) => {
    drawerOpen = open;
    collapseEl.inert = !open;
    collapseEl.dataset.open = String(open);
    options.onOpenChange?.(open);
  };

  drawerEl.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      options.onRequestClose();
    }
  });

  return {
    drawerEl,
    collapseEl,
    isOpen: () => drawerOpen,
    setOpen,
    getActiveTab: () => activeTab,
    setActiveTab,
    syncSettings(next: Settings) {
      currentSettings = next;
      for (const fn of drawerSyncFns) {
        fn(currentSettings);
      }
    },
    syncCustomPresets(nextPresets: readonly CustomStylePreset[]) {
      customPresets = [...nextPresets];
      renderSavedLooks();
    },
  };
}
