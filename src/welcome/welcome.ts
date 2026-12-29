import {
  BROWSER_THEME_PRESET_MAP,
  type BrowserThemePreset,
  CURATED_VISUAL_PRESETS,
  type CuratedVisualPreset,
  DEFAULT_SETTINGS,
  getThemeFamilyId,
  isLegacyThemePresetId,
  matchesVisualPreset,
  sanitizeSettings,
  UPGRADED_THEME_FAMILIES,
} from "../shared/defaults";
import {
  applyStudioThemeToDocument,
  clearNode,
  el,
  folderIconShapes,
  svgIcon,
} from "../shared/dom";
import type {
  AccentPreset,
  BarLayout,
  BgPushEvent,
  BgRequest,
  BrowserThemeColors,
  BrowserThemePresetId,
  FolderIconStyle,
  Settings,
  SettingsWithZoom,
  StudioThemeMode,
  SurfaceTexture,
  ThemeSurfaceMode,
} from "../shared/types";

interface StudioThemeOption {
  value: StudioThemeMode;
  label: string;
  title: string;
}

interface BarLayoutOption {
  value: BarLayout;
  label: string;
}

interface FolderStyleOption {
  value: FolderIconStyle;
  label: string;
}

type EffectsMode = "animated" | "static" | "off";

interface EffectsModeOption {
  value: EffectsMode;
  label: string;
  title: string;
  patch: Partial<Pick<Settings, "themeEffectsEnabled" | "themeEffectsAnimated">>;
}

type FlagshipThemePresetId =
  | "natural-titanium"
  | "sunburst-slate"
  | "botanical-porcelain"
  | "spring-blossom"
  | "autumn-ember"
  | "winter-frost"
  | "dark-oled"
  | "kyoto-obsidian"
  | "warm-oled"
  | "rainy-day"
  | "midnight-ink";

type SurfaceQuickId = "auto" | FlagshipThemePresetId;

interface SurfaceQuickPatch {
  themeSurfaceMode: ThemeSurfaceMode;
  surfaceTexture: SurfaceTexture;
  themePresetId?: BrowserThemePresetId;
  accentPreset?: AccentPreset;
}

interface SurfaceQuickOption {
  id: SurfaceQuickId;
  label: string;
  title: string;
  isMetal?: boolean;
  isPbr?: boolean;
  patch: SurfaceQuickPatch;
  matches: (settings: Settings) => boolean;
}

const STUDIO_THEME_OPTIONS: readonly StudioThemeOption[] = [
  {
    value: "warm-obsidian",
    label: "Warm Obsidian",
    title: "Warm Obsidian — Deep warm dark surfaces with amber accents",
  },
  {
    value: "warm-paper",
    label: "Warm Paper",
    title: "Warm Paper — Editorial warm light surfaces with bronze accents",
  },
  {
    value: "architectural-dark",
    label: "Architectural Dark",
    title: "Architectural Dark — Precision graphite dark surfaces with cobalt accents",
  },
  {
    value: "architectural-light",
    label: "Architectural Light",
    title: "Architectural Light — Crisp neutral light surfaces with cobalt accents",
  },
  {
    value: "browser",
    label: "Match Browser",
    title: "Match Browser — Harmonize Settings surfaces with your active browser theme",
  },
  {
    value: "auto",
    label: "Match OS",
    title: "Match OS — Automatically follow your operating system dark or light appearance",
  },
];

const BAR_LAYOUT_OPTIONS: readonly BarLayoutOption[] = [
  { value: "edge", label: "Edge Bar" },
  { value: "floating", label: "Floating Capsule" },
];

const FOLDER_STYLE_OPTIONS: readonly FolderStyleOption[] = [
  { value: "chrome", label: "Chrome" },
  { value: "filled", label: "Filled" },
  { value: "minimal", label: "Minimal" },
];

const EFFECTS_MODE_OPTIONS: readonly EffectsModeOption[] = [
  {
    value: "animated",
    label: "Animated",
    title: "Animated — Live ambient theme effects with gentle motion",
    patch: { themeEffectsEnabled: true, themeEffectsAnimated: true },
  },
  {
    value: "static",
    label: "Static",
    title: "Static — Still ambient theme accents without motion",
    patch: { themeEffectsEnabled: true, themeEffectsAnimated: false },
  },
  {
    value: "off",
    label: "Off",
    title: "Off — Disable ambient theme effects",
    patch: { themeEffectsEnabled: false },
  },
];

const BAR_LAYOUT_CHIP_LABELS: Record<BarLayout, string> = {
  edge: "Edge Bar",
  floating: "Floating Capsule",
};

const FOLDER_STYLE_CHIP_LABELS: Record<FolderIconStyle, string> = {
  chrome: "Chrome Folders",
  filled: "Filled Folders",
  minimal: "Minimal Folders",
};

const FLAGSHIP_THEME_PRESET_IDS: readonly FlagshipThemePresetId[] = [
  "natural-titanium",
  "sunburst-slate",
  "botanical-porcelain",
  "spring-blossom",
  "autumn-ember",
  "winter-frost",
  "dark-oled",
  "kyoto-obsidian",
  "warm-oled",
  "rainy-day",
  "midnight-ink",
];

const FLAGSHIP_QUICK_LABELS: Partial<Record<FlagshipThemePresetId, string>> = {
  "natural-titanium": "Raw Titanium",
  "sunburst-slate": "Sunburst Slate",
};

function buildSurfaceTooltip(preset: BrowserThemePreset): string {
  if (preset.juryRank) {
    return `${preset.name} (Jury #${preset.juryRank} Brushed Metal) — ${preset.tagline}`;
  }

  const familyEditions = preset.familyId ? UPGRADED_THEME_FAMILIES.get(preset.familyId) : undefined;
  const editionCount = familyEditions?.length ?? 0;

  if (preset.id === "dark-oled" && editionCount > 1) {
    return `${preset.name} (Pure 100% #000000 OLED Obsidian + ${editionCount} Jury Editions) — ${preset.tagline}`;
  }

  if (preset.nonMetalJuryRank && preset.editionName) {
    const editionNote = editionCount > 1 ? ` · ${editionCount} Jury Editions` : "";
    return `${preset.name} (Non-Metal Grand Jury #${preset.nonMetalJuryRank} — ${preset.editionName} PBR) — ${preset.tagline}${editionNote}`;
  }

  if (preset.editionName && editionCount > 1) {
    return `${preset.name} (Edition #1 — ${preset.editionName} PBR) — ${preset.tagline} · ${editionCount} Jury Editions`;
  }

  return `${preset.name} — ${preset.tagline}`;
}

function buildSurfaceQuickOptions(): readonly SurfaceQuickOption[] {
  const options: SurfaceQuickOption[] = [
    {
      id: "auto",
      label: "Auto",
      title: "Auto — Match your browser light or dark theme automatically",
      patch: {
        themeSurfaceMode: "auto",
        surfaceTexture: "smooth",
      },
      matches: (settings) => settings.themeSurfaceMode === "auto",
    },
  ];

  for (const id of FLAGSHIP_THEME_PRESET_IDS) {
    const preset = BROWSER_THEME_PRESET_MAP.get(id);
    if (!preset) continue;
    const label = FLAGSHIP_QUICK_LABELS[id] ?? preset.name;
    options.push({
      id,
      label,
      title: buildSurfaceTooltip(preset),
      isMetal: Boolean(preset.metalFinishId),
      isPbr: Boolean(preset.pbrFinishId),
      patch: {
        themeSurfaceMode: "preset",
        themePresetId: preset.id,
        surfaceTexture: preset.surfaceTexture,
        accentPreset: preset.suggestedAccent,
      },
      matches: (settings) =>
        settings.themeSurfaceMode === "preset" &&
        !isLegacyThemePresetId(settings.themePresetId) &&
        getThemeFamilyId(settings.themePresetId) === preset.id,
    });
  }

  return options;
}

const SURFACE_QUICK_OPTIONS: readonly SurfaceQuickOption[] = buildSurfaceQuickOptions();

const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");

let currentSettings: Settings = DEFAULT_SETTINGS;
let currentBrowserTheme: BrowserThemeColors | null = null;
let updateSeq = 0;

const studioThemeButtons = new Map<StudioThemeMode, HTMLButtonElement>();
const barLayoutButtons = new Map<BarLayout, HTMLButtonElement>();
const folderStyleButtons = new Map<FolderIconStyle, HTMLButtonElement>();
const effectsModeButtons = new Map<EffectsMode, HTMLButtonElement>();
const surfaceButtons = new Map<
  SurfaceQuickId,
  { option: SurfaceQuickOption; button: HTMLButtonElement }
>();
const presetButtons = new Map<string, { preset: CuratedVisualPreset; button: HTMLButtonElement }>();

function resolveEffectsMode(settings: Settings): EffectsMode {
  if (!settings.themeEffectsEnabled) return "off";
  if (settings.motionStyle === "off") return "static";
  return settings.themeEffectsAnimated ? "animated" : "static";
}

function hasChromeRuntime(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.runtime?.sendMessage);
}

function formatCustomStyleName(settings: Settings): string {
  if (settings.visualStyle === "high-contrast") return "Crisp Contrast";
  return settings.visualStyle === "glass" ? "Frosted Glass" : "Native";
}

function formatSurfaceThemeLabel(settings: Settings): string | null {
  if (settings.themeSurfaceMode === "preset") {
    return BROWSER_THEME_PRESET_MAP.get(settings.themePresetId)?.name ?? null;
  }
  if (settings.themeSurfaceMode === "custom") {
    return "Custom Finish";
  }
  return null;
}

function formatActiveStyleLabel(settings: Settings): string {
  const matched = CURATED_VISUAL_PRESETS.find((preset) => matchesVisualPreset(settings, preset));
  const styleName = matched ? matched.name : formatCustomStyleName(settings);
  const surfaceName = formatSurfaceThemeLabel(settings);
  const parts = [styleName, BAR_LAYOUT_CHIP_LABELS[settings.barLayout]];
  if (surfaceName) parts.push(surfaceName);
  parts.push(FOLDER_STYLE_CHIP_LABELS[settings.folderIconStyle]);
  return parts.join(" · ");
}

function syncWelcomeAppearance(settings: Settings): void {
  applyStudioThemeToDocument(settings.studioTheme, document, {
    settings,
    browserTheme: currentBrowserTheme,
  });
  document.documentElement.dataset.motion = settings.motionStyle;
}

function syncAllUi(): void {
  syncWelcomeAppearance(currentSettings);

  const activeChip = document.getElementById("welcome-active-style");
  if (activeChip) {
    activeChip.textContent = formatActiveStyleLabel(currentSettings);
  }

  let matchedTheme = false;
  for (const [val, btn] of studioThemeButtons.entries()) {
    const isChecked = val === currentSettings.studioTheme;
    if (isChecked) matchedTheme = true;
    btn.setAttribute("aria-checked", String(isChecked));
    btn.tabIndex = isChecked ? 0 : -1;
  }
  if (!matchedTheme) {
    const firstBtn = studioThemeButtons.values().next().value;
    if (firstBtn) firstBtn.tabIndex = 0;
  }

  for (const [val, btn] of barLayoutButtons.entries()) {
    const isChecked = val === currentSettings.barLayout;
    btn.setAttribute("aria-checked", String(isChecked));
    btn.tabIndex = isChecked ? 0 : -1;
  }

  for (const [val, btn] of folderStyleButtons.entries()) {
    const isChecked = val === currentSettings.folderIconStyle;
    btn.setAttribute("aria-checked", String(isChecked));
    btn.tabIndex = isChecked ? 0 : -1;
  }

  const activeEffectsMode = resolveEffectsMode(currentSettings);
  const isMotionOff = currentSettings.motionStyle === "off";
  const isPreset = currentSettings.themeSurfaceMode === "preset";
  const isHighContrast = currentSettings.visualStyle === "high-contrast";
  for (const [val, btn] of effectsModeButtons.entries()) {
    const isChecked = val === activeEffectsMode;
    btn.setAttribute("aria-checked", String(isChecked));
    btn.tabIndex = isChecked ? 0 : -1;
    if (val === "animated") {
      btn.disabled = isMotionOff;
      btn.title = isMotionOff
        ? "Global Motion Style is Off — effects render in Static mode"
        : (EFFECTS_MODE_OPTIONS[0]?.title ?? "Animated");
    }
  }
  const fxGroupEl = document
    .getElementById("hb-welcome-fx-mode")
    ?.closest<HTMLElement>(".fx-mode-group");
  if (fxGroupEl) {
    const isDimmed = !isPreset || isHighContrast;
    fxGroupEl.dataset.dimmed = String(isDimmed);
    if (!isPreset) {
      fxGroupEl.title =
        "Pick a Bar Theme below (such as Raw Titanium, Sage Porcelain, or Winter Frost) to see Theme Effects";
    } else if (isHighContrast) {
      fxGroupEl.title = "Theme Effects are paused in Crisp Contrast style";
    } else {
      fxGroupEl.removeAttribute("title");
    }
  }

  let matchedSurfaceId: SurfaceQuickId | null = null;
  for (const [id, entry] of surfaceButtons.entries()) {
    if (entry.option.matches(currentSettings)) {
      matchedSurfaceId = id;
      break;
    }
  }

  const activePreset =
    currentSettings.themeSurfaceMode === "preset"
      ? BROWSER_THEME_PRESET_MAP.get(currentSettings.themePresetId)
      : undefined;

  let firstSurface = true;
  for (const [id, entry] of surfaceButtons.entries()) {
    const isChecked = id === matchedSurfaceId;
    entry.button.setAttribute("aria-checked", String(isChecked));
    entry.button.tabIndex = matchedSurfaceId ? (isChecked ? 0 : -1) : firstSurface ? 0 : -1;
    if (
      isChecked &&
      activePreset?.editionRank &&
      activePreset.editionRank > 1 &&
      activePreset.editionName
    ) {
      entry.button.title = `${entry.option.title} · Active: Edition #${activePreset.editionRank} (${activePreset.editionName})`;
    } else {
      entry.button.title = entry.option.title;
    }
    firstSurface = false;
  }

  let matchedPresetId: string | null = null;
  for (const [id, entry] of presetButtons.entries()) {
    if (matchesVisualPreset(currentSettings, entry.preset)) {
      matchedPresetId = id;
      break;
    }
  }

  let firstPreset = true;
  for (const [id, entry] of presetButtons.entries()) {
    const isChecked = id === matchedPresetId;
    entry.button.setAttribute("aria-checked", String(isChecked));
    entry.button.tabIndex = matchedPresetId ? (isChecked ? 0 : -1) : firstPreset ? 0 : -1;
    firstPreset = false;
  }
}

async function applySettingsPatch(patch: Partial<Settings>): Promise<void> {
  currentSettings = sanitizeSettings({ ...currentSettings, ...patch });
  syncAllUi();

  if (!hasChromeRuntime()) return;
  const seq = ++updateSeq;
  try {
    const req: BgRequest = { type: "UPDATE_SETTINGS", patch };
    const res = (await chrome.runtime.sendMessage(req)) as
      | { ok: true; data: Settings }
      | { ok: false; error: string };
    if (seq === updateSeq && res?.ok && res.data) {
      currentSettings = sanitizeSettings(res.data);
      syncAllUi();
    }
  } catch {
    // Keep optimistic local state gracefully if background is unavailable
  }
}

function wireRadioGroupKeyboard(
  container: HTMLElement,
  getButtons: () => HTMLButtonElement[],
  onActivate: (index: number) => void,
): void {
  container.addEventListener("keydown", (event) => {
    const buttons = getButtons();
    if (buttons.length === 0) return;
    const enabledIndices: number[] = [];
    for (let i = 0; i < buttons.length; i++) {
      if (!buttons[i]?.disabled) enabledIndices.push(i);
    }
    if (enabledIndices.length === 0) return;
    const active = document.activeElement;
    const currentIdx = active instanceof HTMLButtonElement ? buttons.indexOf(active) : -1;
    const currentPos = enabledIndices.indexOf(currentIdx);
    if (currentPos < 0) return;

    let nextPos = currentPos;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextPos = (currentPos + 1) % enabledIndices.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextPos = (currentPos - 1 + enabledIndices.length) % enabledIndices.length;
    } else if (event.key === "Home") {
      nextPos = 0;
    } else if (event.key === "End") {
      nextPos = enabledIndices.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextIdx = enabledIndices[nextPos];
    if (nextIdx === undefined) return;
    const target = buttons[nextIdx];
    if (target && !target.disabled) {
      target.focus();
      onActivate(nextIdx);
    }
  });
}

function renderStudioThemeSwitcher(): void {
  const container = document.getElementById("studio-theme-track");
  if (!container) return;
  clearNode(container);
  studioThemeButtons.clear();

  const orderedButtons: HTMLButtonElement[] = [];

  for (const option of STUDIO_THEME_OPTIONS) {
    const swatch = el("span", {
      className: "theme-swatch",
      dataset: { themeSwatch: option.value },
      attrs: { "aria-hidden": "true" },
    });
    const label = el("span", {
      className: "theme-pill-name",
      text: option.label,
    });
    const button = el(
      "button",
      {
        className: "theme-pill",
        type: "button",
        title: option.title,
        dataset: { welcomeStudioTheme: option.value },
        attrs: {
          role: "radio",
          "aria-checked": "false",
        },
        on: {
          click: () => {
            void applySettingsPatch({ studioTheme: option.value });
          },
        },
      },
      swatch,
      label,
    );

    studioThemeButtons.set(option.value, button);
    orderedButtons.push(button);
    container.appendChild(button);
  }

  wireRadioGroupKeyboard(
    container,
    () => orderedButtons,
    (idx) => {
      const chosen = STUDIO_THEME_OPTIONS[idx];
      if (chosen) void applySettingsPatch({ studioTheme: chosen.value });
    },
  );
}

function renderBarLayoutSwitcher(): void {
  const container = document.getElementById("bar-layout-track");
  if (!container) return;
  clearNode(container);
  barLayoutButtons.clear();

  const orderedButtons: HTMLButtonElement[] = [];

  for (const option of BAR_LAYOUT_OPTIONS) {
    const button = el("button", {
      className: "seg-option",
      type: "button",
      text: option.label,
      dataset: { welcomeBarLayout: option.value },
      attrs: {
        role: "radio",
        "aria-checked": "false",
      },
      on: {
        click: () => {
          void applySettingsPatch({ barLayout: option.value });
        },
      },
    });

    barLayoutButtons.set(option.value, button);
    orderedButtons.push(button);
    container.appendChild(button);
  }

  wireRadioGroupKeyboard(
    container,
    () => orderedButtons,
    (idx) => {
      const chosen = BAR_LAYOUT_OPTIONS[idx];
      if (chosen) void applySettingsPatch({ barLayout: chosen.value });
    },
  );
}

function renderFolderStyleSwitcher(): void {
  const container = document.getElementById("folder-style-track");
  if (!container) return;
  clearNode(container);
  folderStyleButtons.clear();

  const orderedButtons: HTMLButtonElement[] = [];

  for (const option of FOLDER_STYLE_OPTIONS) {
    const icon = svgIcon(folderIconShapes(option.value), 14, "0 0 24 24", "seg-folder-icon");
    const label = el("span", { text: option.label });
    const button = el(
      "button",
      {
        className: "seg-option",
        type: "button",
        dataset: { welcomeFolderStyle: option.value },
        attrs: {
          role: "radio",
          "aria-checked": "false",
        },
        on: {
          click: () => {
            void applySettingsPatch({ folderIconStyle: option.value });
          },
        },
      },
      icon,
      label,
    );

    folderStyleButtons.set(option.value, button);
    orderedButtons.push(button);
    container.appendChild(button);
  }

  wireRadioGroupKeyboard(
    container,
    () => orderedButtons,
    (idx) => {
      const chosen = FOLDER_STYLE_OPTIONS[idx];
      if (chosen) void applySettingsPatch({ folderIconStyle: chosen.value });
    },
  );
}

function renderEffectsModeSwitcher(): void {
  const container = document.getElementById("hb-welcome-fx-mode");
  if (!container) return;
  clearNode(container);
  effectsModeButtons.clear();

  const orderedButtons: HTMLButtonElement[] = [];

  for (const option of EFFECTS_MODE_OPTIONS) {
    const button = el("button", {
      className: "fx-mode-btn",
      type: "button",
      text: option.label,
      title: option.title,
      dataset: { welcomeFxMode: option.value },
      attrs: {
        role: "radio",
        "aria-checked": "false",
      },
      on: {
        click: () => {
          void applySettingsPatch(option.patch);
        },
      },
    });

    effectsModeButtons.set(option.value, button);
    orderedButtons.push(button);
    container.appendChild(button);
  }

  wireRadioGroupKeyboard(
    container,
    () => orderedButtons,
    (idx) => {
      const chosen = EFFECTS_MODE_OPTIONS[idx];
      if (chosen) void applySettingsPatch(chosen.patch);
    },
  );
}

function renderSurfaceChips(): void {
  const container = document.getElementById("surface-track");
  if (!container) return;
  clearNode(container);
  surfaceButtons.clear();

  const orderedButtons: HTMLButtonElement[] = [];

  for (const option of SURFACE_QUICK_OPTIONS) {
    const surfaceDataset: Record<string, string> = { surface: option.id };
    if (option.isMetal) surfaceDataset.surfaceMetal = "true";
    if (option.isPbr) surfaceDataset.surfacePbr = "true";
    const swatch = el("span", {
      className: "surface-swatch",
      dataset: surfaceDataset,
      attrs: { "aria-hidden": "true" },
    });
    const label = el("span", {
      className: "surface-pill-name",
      text: option.label,
    });
    const button = el(
      "button",
      {
        className: "surface-pill",
        type: "button",
        title: option.title,
        dataset: surfaceDataset,
        attrs: {
          role: "radio",
          "aria-checked": "false",
        },
        on: {
          click: () => {
            void applySettingsPatch(option.patch);
          },
        },
      },
      swatch,
      label,
    );

    surfaceButtons.set(option.id, { option, button });
    orderedButtons.push(button);
    container.appendChild(button);
  }

  wireRadioGroupKeyboard(
    container,
    () => orderedButtons,
    (idx) => {
      const chosen = SURFACE_QUICK_OPTIONS[idx];
      if (chosen) void applySettingsPatch(chosen.patch);
    },
  );
}

function renderPresetPills(): void {
  const container = document.getElementById("try-presets");
  if (!container) return;
  clearNode(container);
  presetButtons.clear();

  const orderedButtons: HTMLButtonElement[] = [];

  for (const preset of CURATED_VISUAL_PRESETS) {
    const swatch = el("span", {
      className: "try-swatch",
      dataset: { preset: preset.id },
      attrs: { "aria-hidden": "true" },
    });
    const label = el("span", {
      className: "try-pill-name",
      text: preset.name,
    });
    const button = el(
      "button",
      {
        className: "try-pill",
        type: "button",
        title: `${preset.name} — ${preset.tagline}`,
        dataset: { preset: preset.id },
        attrs: {
          role: "radio",
          "aria-checked": "false",
        },
        on: {
          click: () => {
            void applySettingsPatch(preset.patch);
          },
        },
      },
      swatch,
      label,
    );

    presetButtons.set(preset.id, { preset, button });
    orderedButtons.push(button);
    container.appendChild(button);
  }

  wireRadioGroupKeyboard(
    container,
    () => orderedButtons,
    (idx) => {
      const chosen = CURATED_VISUAL_PRESETS[idx];
      if (chosen) void applySettingsPatch(chosen.patch);
    },
  );
}

async function loadInitialSettings(): Promise<void> {
  syncAllUi();
  if (!hasChromeRuntime()) return;
  try {
    const req: BgRequest = { type: "GET_SETTINGS" };
    const res = (await chrome.runtime.sendMessage(req)) as
      | { ok: true; data: SettingsWithZoom }
      | { ok: false; error: string };
    if (res?.ok && res.data?.settings) {
      currentSettings = sanitizeSettings(res.data.settings);
      currentBrowserTheme = res.data.browserTheme ?? null;
      syncAllUi();
    }
  } catch {
    // Keep default settings gracefully if background is unavailable
  }
}

darkMedia.addEventListener("change", () => {
  syncAllUi();
});

if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
    if (sender.id !== chrome.runtime.id || !msg || typeof msg !== "object") return;
    const push = msg as BgPushEvent;
    if (push.type === "SETTINGS_UPDATED") {
      currentSettings = sanitizeSettings(push.settings);
      syncAllUi();
    } else if (push.type === "BROWSER_THEME_UPDATED") {
      currentBrowserTheme = push.theme ?? null;
      syncAllUi();
    }
  });
}

function openOptionsPage(): void {
  if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
    void chrome.runtime.openOptionsPage();
  }
}

document.getElementById("open-settings")?.addEventListener("click", openOptionsPage);
document.getElementById("open-theme-settings")?.addEventListener("click", openOptionsPage);

renderStudioThemeSwitcher();
renderBarLayoutSwitcher();
renderFolderStyleSwitcher();
renderEffectsModeSwitcher();
renderSurfaceChips();
renderPresetPills();
void loadInitialSettings();
