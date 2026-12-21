import {
  BROWSER_THEME_PRESET_MAP,
  CURATED_VISUAL_PRESETS,
  type CuratedVisualPreset,
  DEFAULT_SETTINGS,
  matchesVisualPreset,
  sanitizeSettings,
} from "../shared/defaults";
import {
  applyAccentTokensToElement,
  attachTactileTilt,
  clearNode,
  deriveAccentTokens,
  el,
} from "../shared/dom";
import type {
  BgPushEvent,
  BgRequest,
  BrowserThemePresetId,
  Depth3DMode,
  MotionStyle,
  Settings,
  SettingsWithZoom,
  SurfaceTexture,
  ThemeSurfaceMode,
} from "../shared/types";

interface RadioOption<V extends string> {
  value: V;
  label: string;
}

const DEPTH_OPTIONS: ReadonlyArray<RadioOption<Depth3DMode>> = [
  { value: "flat", label: "Flat" },
  { value: "subtle", label: "Subtle" },
  { value: "sculpted", label: "Sculpted" },
];

const MOTION_OPTIONS: ReadonlyArray<RadioOption<MotionStyle>> = [
  { value: "spring", label: "Spring" },
  { value: "smooth", label: "Smooth" },
  { value: "crisp", label: "Crisp" },
  { value: "off", label: "Off" },
];

const DEPTH_CHIP_LABELS: Record<Depth3DMode, string> = {
  flat: "Flat",
  subtle: "Subtle 3D",
  sculpted: "Sculpted 3D",
};

const MOTION_CHIP_LABELS: Record<MotionStyle, string> = {
  spring: "Spring",
  smooth: "Smooth",
  crisp: "Crisp",
  off: "Motion Off",
};

type SurfaceQuickId = "auto" | "brushed-chrome" | "brushed-titanium" | "midnight-carbon";

interface SurfaceQuickPatch {
  themeSurfaceMode: ThemeSurfaceMode;
  surfaceTexture: SurfaceTexture;
  themePresetId?: BrowserThemePresetId;
  matchDropdownTheme?: boolean;
}

interface SurfaceQuickOption {
  id: SurfaceQuickId;
  label: string;
  title: string;
  patch: SurfaceQuickPatch;
  matches: (settings: Settings) => boolean;
}

function surfacePresetTitle(id: BrowserThemePresetId, fallback: string): string {
  const preset = BROWSER_THEME_PRESET_MAP.get(id);
  return preset ? `${preset.name} — ${preset.tagline}` : fallback;
}

const SURFACE_QUICK_OPTIONS: readonly SurfaceQuickOption[] = [
  {
    id: "auto",
    label: "Auto Light/Dark",
    title: "Auto Light/Dark — Match your browser light or dark theme automatically",
    patch: {
      themeSurfaceMode: "auto",
      surfaceTexture: "smooth",
    },
    matches: (settings) =>
      settings.themeSurfaceMode === "auto" && settings.surfaceTexture === "smooth",
  },
  {
    id: "brushed-chrome",
    label: "Brushed Chrome",
    title: surfacePresetTitle("brushed-chrome", "Brushed Chrome — Machined silver aluminum"),
    patch: {
      themeSurfaceMode: "preset",
      themePresetId: "brushed-chrome",
      surfaceTexture: "brushed-metal",
      matchDropdownTheme: true,
    },
    matches: (settings) =>
      settings.themeSurfaceMode === "preset" &&
      settings.themePresetId === "brushed-chrome" &&
      settings.surfaceTexture === "brushed-metal",
  },
  {
    id: "brushed-titanium",
    label: "Brushed Titanium",
    title: surfacePresetTitle("brushed-titanium", "Brushed Titanium — Dark gunmetal finish"),
    patch: {
      themeSurfaceMode: "preset",
      themePresetId: "brushed-titanium",
      surfaceTexture: "brushed-metal",
      matchDropdownTheme: true,
    },
    matches: (settings) =>
      settings.themeSurfaceMode === "preset" &&
      settings.themePresetId === "brushed-titanium" &&
      settings.surfaceTexture === "brushed-metal",
  },
  {
    id: "midnight-carbon",
    label: "Midnight Carbon",
    title: surfacePresetTitle("midnight-ink", "Midnight Carbon — OLED micro-carbon"),
    patch: {
      themeSurfaceMode: "preset",
      themePresetId: "midnight-ink",
      surfaceTexture: "carbon",
      matchDropdownTheme: true,
    },
    matches: (settings) =>
      settings.themeSurfaceMode === "preset" &&
      settings.themePresetId === "midnight-ink" &&
      settings.surfaceTexture === "carbon",
  },
];

const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
const reducedMotionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");

let currentSettings: Settings = DEFAULT_SETTINGS;
let updateSeq = 0;

const presetButtons = new Map<string, { preset: CuratedVisualPreset; button: HTMLButtonElement }>();
const surfaceButtons = new Map<
  SurfaceQuickId,
  { option: SurfaceQuickOption; button: HTMLButtonElement }
>();
const depthButtons = new Map<Depth3DMode, HTMLButtonElement>();
const motionButtons = new Map<MotionStyle, HTMLButtonElement>();

function hasChromeRuntime(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.runtime?.sendMessage);
}

function formatCustomStyleName(settings: Settings): string {
  if (settings.visualStyle === "high-contrast") return "Crisp Contrast";
  const layout = settings.barLayout === "floating" ? "Floating" : "Edge";
  const style = settings.visualStyle === "glass" ? "Glass" : "Native";
  return `${layout} ${style}`;
}

function formatSurfaceThemeLabel(settings: Settings): string | null {
  if (settings.themeSurfaceMode === "preset") {
    return BROWSER_THEME_PRESET_MAP.get(settings.themePresetId)?.name ?? null;
  }
  if (settings.themeSurfaceMode === "custom") {
    return "Custom Theme";
  }
  return null;
}

function formatActiveStyleLabel(settings: Settings): string {
  const matched = CURATED_VISUAL_PRESETS.find((preset) => matchesVisualPreset(settings, preset));
  const styleName = matched ? matched.name : formatCustomStyleName(settings);
  const surfaceName = formatSurfaceThemeLabel(settings);
  const parts = [styleName];
  if (surfaceName) parts.push(surfaceName);
  parts.push(DEPTH_CHIP_LABELS[settings.depth3d], MOTION_CHIP_LABELS[settings.motionStyle]);
  return parts.join(" · ");
}

function syncWelcomeAppearance(settings: Settings): void {
  const isDark =
    settings.themeMode === "dark"
      ? true
      : settings.themeMode === "light"
        ? false
        : darkMedia.matches;

  if (settings.themeMode === "auto") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = settings.themeMode;
  }
  document.documentElement.dataset.motion = settings.motionStyle;

  const tokens = deriveAccentTokens(settings.accentPreset, settings.accentCustomHex, isDark);
  applyAccentTokensToElement(document.documentElement, tokens, "--");
}

function syncAllUi(): void {
  syncWelcomeAppearance(currentSettings);

  const activeChip = document.getElementById("welcome-active-style");
  if (activeChip) {
    activeChip.textContent = formatActiveStyleLabel(currentSettings);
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

  let matchedSurfaceId: SurfaceQuickId | null = null;
  for (const [id, entry] of surfaceButtons.entries()) {
    if (entry.option.matches(currentSettings)) {
      matchedSurfaceId = id;
      break;
    }
  }

  let firstSurface = true;
  for (const [id, entry] of surfaceButtons.entries()) {
    const isChecked = id === matchedSurfaceId;
    entry.button.setAttribute("aria-checked", String(isChecked));
    entry.button.tabIndex = matchedSurfaceId ? (isChecked ? 0 : -1) : firstSurface ? 0 : -1;
    firstSurface = false;
  }

  for (const [val, btn] of depthButtons.entries()) {
    const isChecked = val === currentSettings.depth3d;
    btn.setAttribute("aria-checked", String(isChecked));
    btn.tabIndex = isChecked ? 0 : -1;
  }

  for (const [val, btn] of motionButtons.entries()) {
    const isChecked = val === currentSettings.motionStyle;
    btn.setAttribute("aria-checked", String(isChecked));
    btn.tabIndex = isChecked ? 0 : -1;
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
    const active = document.activeElement;
    const currentIdx = active instanceof HTMLButtonElement ? buttons.indexOf(active) : -1;
    if (currentIdx < 0) return;

    let nextIdx = currentIdx;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIdx = (currentIdx + 1) % buttons.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIdx = (currentIdx - 1 + buttons.length) % buttons.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = buttons.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const target = buttons[nextIdx];
    if (target) {
      target.focus();
      onActivate(nextIdx);
    }
  });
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

function renderSurfaceChips(): void {
  const container = document.getElementById("surface-track");
  if (!container) return;
  clearNode(container);
  surfaceButtons.clear();

  const orderedButtons: HTMLButtonElement[] = [];

  for (const option of SURFACE_QUICK_OPTIONS) {
    const swatch = el("span", {
      className: "surface-swatch",
      dataset: { surface: option.id },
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
        dataset: { surface: option.id },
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

function renderSegmentedControl<V extends string>(
  containerId: string,
  options: ReadonlyArray<RadioOption<V>>,
  buttonMap: Map<V, HTMLButtonElement>,
  onSelect: (value: V) => void,
): void {
  const container = document.getElementById(containerId);
  if (!container) return;
  clearNode(container);
  buttonMap.clear();

  const orderedButtons: HTMLButtonElement[] = [];

  for (const option of options) {
    const button = el("button", {
      className: "seg-option",
      type: "button",
      text: option.label,
      dataset: { value: option.value },
      attrs: {
        role: "radio",
        "aria-checked": "false",
      },
      on: {
        click: () => {
          onSelect(option.value);
        },
      },
    });
    buttonMap.set(option.value, button);
    orderedButtons.push(button);
    container.appendChild(button);
  }

  wireRadioGroupKeyboard(
    container,
    () => orderedButtons,
    (idx) => {
      const chosen = options[idx];
      if (chosen) onSelect(chosen.value);
    },
  );
}

function attachGestureCardTilts(): void {
  const cards = document.querySelectorAll<HTMLElement>(".gesture-card");
  const isTiltDisabled = () => reducedMotionMedia.matches || currentSettings.motionStyle === "off";
  for (const card of cards) {
    attachTactileTilt(card, 2.6, isTiltDisabled);
  }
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
      syncAllUi();
    }
  } catch {
    // Keep default settings gracefully if background is unavailable
  }
}

darkMedia.addEventListener("change", () => {
  syncWelcomeAppearance(currentSettings);
});

if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
    if (sender.id !== chrome.runtime.id || !msg || typeof msg !== "object") return;
    const push = msg as BgPushEvent;
    if (push.type === "SETTINGS_UPDATED") {
      currentSettings = sanitizeSettings(push.settings);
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

renderPresetPills();
renderSurfaceChips();
renderSegmentedControl<Depth3DMode>("depth-track", DEPTH_OPTIONS, depthButtons, (depth3d) => {
  void applySettingsPatch({ depth3d });
});
renderSegmentedControl<MotionStyle>(
  "motion-track",
  MOTION_OPTIONS,
  motionButtons,
  (motionStyle) => {
    void applySettingsPatch({ motionStyle });
  },
);
attachGestureCardTilts();
void loadInitialSettings();
