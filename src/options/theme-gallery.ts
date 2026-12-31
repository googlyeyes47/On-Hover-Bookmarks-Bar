import {
  BROWSER_THEME_PRESET_MAP,
  BROWSER_THEME_PRESETS,
  type BrowserThemePreset,
  DEFAULT_SETTINGS,
  getThemeFamilyId,
  isLegacyThemePresetId,
  LEGACY_THEME_PRESETS,
  MAX_THEME_IMPORT_BYTES,
  PRIMARY_THEME_PRESETS,
  parseChromeThemeManifest,
  sanitizeAccentHex,
  sanitizeOptionalHex,
} from "../shared/defaults";
import {
  ACCENT_PRESET_OPTIONS,
  appendQueryHighlightedText,
  clearNode,
  deriveSurfaceThemeTokens,
  el,
  isEyeDropperSupported,
  resolveEffectiveSurfaceTokens,
  sampleScreenHex,
  svgIcon,
} from "../shared/dom";
import { makeCheckSvg, makeChevronDownSvg, makeThemeEffectIconSvg } from "../shared/icons";
import { METAL_FINISH_MAP } from "../shared/metal-renderer";
import {
  getSurfaceFinishDescriptorForPreset,
  isAnyProceduralSurfaceId,
  renderSurfaceSwatchToCanvas,
} from "../shared/surface-renderer";
import {
  getDefaultThemeEffectIds,
  getThemeEffectOptions,
  isThemeEffectAnimated,
  MAX_EFFECTS_PER_THEME,
  resolveActiveThemeEffectIds,
  THEME_EFFECTS_BY_PRESET,
} from "../shared/theme-effects";
import type {
  AccentPreset,
  BrowserThemeColors,
  BrowserThemePresetId,
  PrimaryThemePresetId,
  Settings,
  SurfaceTexture,
  ThemeEffectOption,
  ThemePresetCategory,
} from "../shared/types";
import {
  type FlashFn,
  formatThemePresetDisplayName,
  type LivePreviewController,
  type OptionsControlBuilders,
  type PatchFn,
  type SearchableRow,
  setUiLabelText,
  TEXTURE_STAGE_LABELS,
  uiLabel,
} from "./live-preview";

type ThemeCategoryFilter = "all" | ThemePresetCategory;

const THEME_CATEGORY_LABELS: Record<ThemePresetCategory, string> = {
  metals: "Metals",
  seasons: "Seasons",
  dark: "Dark",
  daylight: "Daylight",
  weather: "Weather",
  classic: "Classic",
};

const THEME_CATEGORY_BADGE_LABELS: Record<ThemePresetCategory, string> = {
  metals: "Metal",
  seasons: "Seasons",
  dark: "Dark",
  daylight: "Daylight",
  weather: "Weather",
  classic: "Classic",
};

// Mutually exclusive category filters (separated visually from the cross-cutting Metals collection)
const THEME_CATEGORY_PRIMARY_ORDER: readonly Exclude<ThemeCategoryFilter, "metals">[] = [
  "all",
  "seasons",
  "weather",
  "dark",
  "daylight",
  "classic",
];

const JURY_RANK_MEDAL_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "#1 Gold",
  2: "#2 Silver",
  3: "#3 Bronze",
  4: "#4",
  5: "#5",
};

const LEGACY_CATEGORY_ORDER: readonly Exclude<ThemePresetCategory, "metals">[] = [
  "seasons",
  "dark",
  "daylight",
  "weather",
  "classic",
];

const LUXURY_METAL_PRESETS: readonly BrowserThemePreset[] = [
  ...PRIMARY_THEME_PRESETS.filter((p) => Boolean(p.metalFinishId)),
].sort((a, b) => {
  const ra = a.juryRank ?? Number.POSITIVE_INFINITY;
  const rb = b.juryRank ?? Number.POSITIVE_INFINITY;
  if (ra !== rb) return ra - rb;
  const sa = a.juryScore ?? 0;
  const sb = b.juryScore ?? 0;
  if (sa !== sb) return sb - sa;
  return 0;
});

const ACCENT_PRESET_MAP = new Map<AccentPreset, (typeof ACCENT_PRESET_OPTIONS)[number]>(
  ACCENT_PRESET_OPTIONS.map((opt) => [opt.id, opt]),
);

const CRAFT_TEXTURE_OPTIONS: ReadonlyArray<readonly [SurfaceTexture, string]> = [
  ["smooth", "Smooth"],
  ["brushed-metal", "Brushed Metal"],
  ["anodized", "Anodized"],
  ["carbon", "Carbon"],
  ["linen", "Linen"],
  ["lacquer", "Lacquer"],
];

const ATMOSPHERIC_TEXTURE_OPTIONS: ReadonlyArray<readonly [SurfaceTexture, string]> = [
  ["seasonal-spring", "Blossom"],
  ["seasonal-summer", "Solstice"],
  ["seasonal-fall", "Harvest"],
  ["seasonal-winter", "Glacier"],
  ["rain-glass", "Rain Glass"],
  ["sunlit", "Sunlit"],
];

const ALL_TEXTURE_OPTIONS: ReadonlyArray<readonly [SurfaceTexture, string]> = [
  ...CRAFT_TEXTURE_OPTIONS,
  ...ATMOSPHERIC_TEXTURE_OPTIONS,
];

function normalizeThemeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function buildThemePresetSearchHaystack(p: BrowserThemePreset): string {
  const parts: string[] = [
    p.id,
    p.name,
    p.tagline,
    p.category,
    THEME_CATEGORY_LABELS[p.category],
    p.surfaceTexture,
    p.suggestedAccent,
  ];
  if (p.metalFinishId) {
    const metalMeta = METAL_FINISH_MAP.get(p.metalFinishId);
    parts.push("luxury metals", "metals", "metal", "metallic", "satin", "alloy", p.metalFinishId);
    if (metalMeta) {
      parts.push(
        metalMeta.name,
        metalMeta.tagline,
        metalMeta.process,
        metalMeta.process.replace(/-/g, " "),
      );
    }
  }
  if (p.editionName) {
    parts.push(p.editionName, "pbr", "procedural", "craft", "material");
  }
  const medalRank = p.juryRank ?? p.nonMetalJuryRank;
  if (medalRank) {
    parts.push(
      "top 5",
      "top5",
      "grand jury",
      "jury",
      "jury pick",
      "winner",
      "podium",
      "medal",
      JURY_RANK_MEDAL_LABELS[medalRank],
      `#${medalRank}`,
    );
  }
  if (p.isLegacy) {
    parts.push("legacy", "pure css", "pure-css", "pre-pbr", "original", "minimalist");
  }
  const raw = parts.join(" ").toLowerCase();
  const folded = normalizeThemeSearchText(raw);
  return folded === raw ? raw : `${raw} ${folded}`;
}

function getActivePbrPreset(s: Settings): BrowserThemePreset | null {
  if (s.themeSurfaceMode !== "preset") return null;
  if (!isAnyProceduralSurfaceId(s.themePresetId)) return null;
  return BROWSER_THEME_PRESET_MAP.get(s.themePresetId) ?? null;
}

function isPureCssOverrideActive(s: Settings): boolean {
  if (s.visualStyle === "high-contrast") return false;
  const pbrPreset = getActivePbrPreset(s);
  if (!pbrPreset) return false;
  return s.surfaceTexture !== pbrPreset.surfaceTexture;
}

function shouldAutoExpandCustomSurface(s: Settings): boolean {
  return s.themeSurfaceMode === "custom" || isPureCssOverrideActive(s);
}

export interface ThemeGalleryContext {
  getSettings: () => Settings;
  getBrowserTheme: () => BrowserThemeColors | null;
  getPrefersDark: () => boolean;
  getSearchQuery: () => string;
  patch: PatchFn;
  flash: FlashFn;
  preview: LivePreviewController;
  builders: OptionsControlBuilders;
  syncControlFns: Array<(s: Settings, force: boolean) => void>;
  searchableRows: SearchableRow[];
}

export interface ThemeGalleryController {
  themeGalleryCard: HTMLElement;
  themeEffectsCard: HTMLElement;
  customSurfaceCard: HTMLElement;
  customSurfaceDisclosure: HTMLDetailsElement;
  setSearchTokens: (tokens: string[], settings: Settings) => void;
}

export function createThemeGallerySection(ctx: ThemeGalleryContext): ThemeGalleryController {
  const {
    getSettings,
    getBrowserTheme,
    getPrefersDark,
    getSearchQuery,
    patch,
    flash,
    preview,
    builders,
    syncControlFns,
    searchableRows,
  } = ctx;

  const initialSettings = getSettings();

  // ============================================================================
  // Card 1: Theme Gallery (Browser Matching, Co-Located Polarity, 33 PBR Cards, Legacy Vault)
  // ============================================================================
  const themeGalleryCard = el(
    "section",
    { className: "card", id: "hb-theme-gallery-card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Theme Gallery" }),
      el("span", {
        className: "card-sub",
        text: `${PRIMARY_THEME_PRESETS.length} Procedural PBR Themes · ${LEGACY_THEME_PRESETS.length} Legacy`,
      }),
    ),
  );
  builders.registerCard("appearance", themeGalleryCard);

  // Row 1 — Browser Theme Matching Mode
  themeGalleryCard.appendChild(
    builders.makeSegmentedRow(
      "appearance",
      themeGalleryCard,
      "Browser Theme Matching",
      "Blend the bar with your browser via Match Browser / OS, a curated theme swatch, or custom/eyedropper color.",
      "themeSurfaceMode",
      [
        ["auto", "Match Browser / OS"],
        ["preset", "Theme Swatch"],
        ["custom", "Custom / Eyedropper"],
      ],
      {
        keywords:
          "browser theme matching match os auto light dark swatch preset custom eyedropper toolbar color",
        isDimmed: (s) => s.visualStyle === "high-contrast",
        dynamicDesc: (s) =>
          s.visualStyle === "high-contrast"
            ? "Overridden while High-Contrast visual style is active."
            : "Blend the bar with your browser via Match Browser / OS, a curated theme swatch, or custom/eyedropper color.",
      },
    ),
  );

  // Row 2 (P1-4) — Co-Located Theme Polarity directly beneath Browser Theme Matching
  themeGalleryCard.appendChild(
    builders.makeSegmentedRow(
      "appearance",
      themeGalleryCard,
      "Theme",
      "Follow OS Light/Dark preference or lock to a specific theme.",
      "themeMode",
      [
        ["auto", "Match OS Theme"],
        ["light", "Light"],
        ["dark", "Dark"],
      ],
      {
        keywords: "color scheme dark mode light mode polarity follow system match os theme auto",
        isDimmed: (s) => s.themeSurfaceMode !== "auto" || s.visualStyle === "high-contrast",
        dynamicDesc: (s) => {
          if (s.visualStyle === "high-contrast") {
            return "Polarity is overridden while High-Contrast visual style is active.";
          }
          if (s.themeSurfaceMode === "preset") {
            const activePreset = BROWSER_THEME_PRESET_MAP.get(s.themePresetId);
            const name = activePreset ? activePreset.name : s.themePresetId;
            return `Driven by "${name}" preset — switch to Match Browser / OS to control manually.`;
          }
          if (s.themeSurfaceMode === "custom") {
            return "Polarity is driven automatically by your custom bar color.";
          }
          return "Follow OS Light/Dark preference or lock to a specific theme.";
        },
      },
    ),
  );

  // Block 3 — Categorized Hover Bar Theme Gallery (3-Column Grid, Single-Row Category Bar + Separated Metals Collection)
  const swatchBlockLabelId = builders.nextControlId("hb-theme-swatches");
  const swatchBlockLabel = el("span", {
    id: swatchBlockLabelId,
    className: "row-label",
    text: "Hover Bar Theme Gallery",
  });
  const swatchBlockDesc = el("span", {
    className: "row-desc",
    text: "Procedural PBR luxury metals & crafted tactile materials pairing surfaces, dropdowns & accents.",
  });

  let activeThemeCatFilter: ThemeCategoryFilter = "all";
  let activeSettingsSearchTokens: string[] = [];
  const themeCatFilterBtns = new Map<ThemeCategoryFilter, HTMLButtonElement>();
  const themeCatFilterBar = el("div", {
    className: "theme-cat-filter-bar",
    attrs: { role: "group", "aria-label": "Filter themes by category" },
  });

  const themeSwatchGrid = el("div", {
    id: "hb-theme-swatch-grid",
    className: "theme-swatch-grid",
    dataset: { filtered: "false" },
    attrs: { role: "radiogroup", "aria-labelledby": swatchBlockLabelId },
  });
  const themeChipBtns = new Map<BrowserThemePresetId, HTMLButtonElement>();
  const themePresetSearchHaystack = new Map<BrowserThemePresetId, string>(
    BROWSER_THEME_PRESETS.map((p) => [p.id, buildThemePresetSearchHaystack(p)]),
  );

  const getPresetsForCategory = (cat: ThemeCategoryFilter): readonly BrowserThemePreset[] => {
    if (cat === "all") return PRIMARY_THEME_PRESETS;
    if (cat === "metals") return LUXURY_METAL_PRESETS;
    return PRIMARY_THEME_PRESETS.filter((p) => p.category === cat);
  };

  const getVisibleThemePresets = (): readonly BrowserThemePreset[] => {
    if (activeSettingsSearchTokens.length > 0) {
      const tokenMatches = PRIMARY_THEME_PRESETS.filter((p) => {
        const hay = themePresetSearchHaystack.get(p.id) ?? "";
        return activeSettingsSearchTokens.every((tok) => hay.includes(tok));
      });
      if (tokenMatches.length === 0) return PRIMARY_THEME_PRESETS;
      if (
        tokenMatches.some((p) => p.juryRank !== undefined) &&
        tokenMatches.every((p) => Boolean(p.metalFinishId))
      ) {
        return [...tokenMatches].sort((a, b) => {
          const ra = a.juryRank ?? Number.POSITIVE_INFINITY;
          const rb = b.juryRank ?? Number.POSITIVE_INFINITY;
          if (ra !== rb) return ra - rb;
          return (b.juryScore ?? 0) - (a.juryScore ?? 0);
        });
      }
      if (
        tokenMatches.some((p) => p.nonMetalJuryRank !== undefined) &&
        tokenMatches.every((p) => Boolean(p.pbrFinishId))
      ) {
        return [...tokenMatches].sort((a, b) => {
          const ra = a.nonMetalJuryRank ?? Number.POSITIVE_INFINITY;
          const rb = b.nonMetalJuryRank ?? Number.POSITIVE_INFINITY;
          if (ra !== rb) return ra - rb;
          return (b.juryScore ?? 0) - (a.juryScore ?? 0);
        });
      }
      return tokenMatches;
    }
    return getPresetsForCategory(activeThemeCatFilter);
  };

  const swatchDpr = Math.min(2, window.devicePixelRatio || 1);
  let lastSwatchDomOrderKey = "";

  const syncThemeChipStates = (s: Settings) => {
    const isSearching = activeSettingsSearchTokens.length > 0;
    themeCatFilterBar.hidden = isSearching;
    themeSwatchGrid.dataset.filtered =
      !isSearching && activeThemeCatFilter !== "all" ? "true" : "false";

    const visiblePresets = getVisibleThemePresets();
    const visibleSet = new Set(visiblePresets.map((p) => p.id));

    const orderedIds: BrowserThemePresetId[] =
      !isSearching && activeThemeCatFilter !== "metals"
        ? PRIMARY_THEME_PRESETS.map((p) => p.id)
        : [
            ...visiblePresets.map((p) => p.id),
            ...PRIMARY_THEME_PRESETS.filter((p) => !visibleSet.has(p.id)).map((p) => p.id),
          ];
    const nextOrderKey = orderedIds.join(",");
    let preserveFocus: HTMLElement | null = null;
    if (nextOrderKey !== lastSwatchDomOrderKey) {
      lastSwatchDomOrderKey = nextOrderKey;
      const activeEl = document.activeElement;
      preserveFocus =
        activeEl instanceof HTMLElement && themeSwatchGrid.contains(activeEl) ? activeEl : null;
      for (const id of orderedIds) {
        const btn = themeChipBtns.get(id);
        if (btn) themeSwatchGrid.appendChild(btn);
      }
    }

    let anyVisibleChecked = false;
    let firstVisibleBtn: HTMLButtonElement | undefined;
    for (const id of orderedIds) {
      const btn = themeChipBtns.get(id);
      if (!btn) continue;
      const isVisible = visibleSet.has(id);
      btn.hidden = !isVisible;
      if (isVisible && !firstVisibleBtn) {
        firstVisibleBtn = btn;
      }

      const checked = isVisible && s.themeSurfaceMode === "preset" && s.themePresetId === id;
      if (checked) {
        anyVisibleChecked = true;
      }
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    if (!anyVisibleChecked && firstVisibleBtn) {
      firstVisibleBtn.tabIndex = 0;
    }
    if (preserveFocus && !preserveFocus.hidden) {
      preserveFocus.focus();
    }
  };

  const setThemeCategoryFilter = (nextFilter: ThemeCategoryFilter) => {
    activeThemeCatFilter = nextFilter;
    for (const [cat, btn] of themeCatFilterBtns) {
      btn.setAttribute("aria-pressed", cat === nextFilter ? "true" : "false");
    }
    syncThemeChipStates(getSettings());
  };

  const makeCatFilterBtn = (cat: ThemeCategoryFilter, isCollection = false): HTMLButtonElement => {
    const count = getPresetsForCategory(cat).length;
    const labelText = cat === "all" ? "All" : THEME_CATEGORY_LABELS[cat];
    const countSpan = el("span", { className: "theme-cat-count", text: `(${count})` });
    const dataset: Record<string, string> = {
      themeCatFilter: cat,
      cat,
    };
    if (isCollection) {
      dataset.collection = "true";
    }
    const filterBtn = el(
      "button",
      {
        className: isCollection
          ? "theme-cat-filter-btn theme-cat-collection-btn"
          : "theme-cat-filter-btn",
        type: "button",
        title: isCollection
          ? "Cross-cutting collection: all 15 Luxury Metal finishes across categories"
          : undefined,
        dataset,
        attrs: { "aria-pressed": cat === activeThemeCatFilter ? "true" : "false" },
        on: {
          click: () => setThemeCategoryFilter(cat),
        },
      },
      uiLabel(labelText),
      countSpan,
    ) as HTMLButtonElement;
    themeCatFilterBtns.set(cat, filterBtn);
    return filterBtn;
  };

  for (const cat of THEME_CATEGORY_PRIMARY_ORDER) {
    themeCatFilterBar.appendChild(makeCatFilterBtn(cat, false));
  }
  themeCatFilterBar.appendChild(
    el("span", {
      className: "theme-cat-divider",
      attrs: { "aria-hidden": "true" },
    }),
  );
  themeCatFilterBar.appendChild(makeCatFilterBtn("metals", true));

  for (let i = 0; i < PRIMARY_THEME_PRESETS.length; i++) {
    const swatch = PRIMARY_THEME_PRESETS[i];
    if (!swatch) continue;

    const accentOpt = ACCENT_PRESET_MAP.get(swatch.suggestedAccent);
    const chipAccentHex = accentOpt
      ? swatch.isDark
        ? accentOpt.dark.accent
        : accentOpt.light.accent
      : "#1a73e8";

    let surfaceCanvas: HTMLCanvasElement | null = null;
    const finishDesc = getSurfaceFinishDescriptorForPreset(swatch.id);
    if (finishDesc) {
      surfaceCanvas = el("canvas", {
        className: "theme-chip-metal-canvas",
        attrs: { "aria-hidden": "true" },
      });
      renderSurfaceSwatchToCanvas(surfaceCanvas, finishDesc, 200, 52, swatchDpr);
    }

    const overallJuryRank = swatch.juryRank ?? swatch.nonMetalJuryRank;
    const juryBadge = overallJuryRank
      ? el(
          "span",
          {
            className: "theme-chip-jury-badge",
            dataset: {
              rank: String(overallJuryRank),
              collection: swatch.juryRank ? "metals" : "non-metal",
            },
            title: `${swatch.juryRank ? "Luxury Metals" : "PBR Surfaces"} Grand Jury ${JURY_RANK_MEDAL_LABELS[overallJuryRank]}${swatch.juryScore !== undefined ? ` (${swatch.juryScore}/100)` : ""}`,
          },
          uiLabel(JURY_RANK_MEDAL_LABELS[overallJuryRank]),
        )
      : null;

    // P0-3: Remove .theme-chip-dots overlay on PBR cards (keep only on non-PBR pure-CSS/custom cards)
    const dotsOverlay = finishDesc
      ? null
      : el(
          "span",
          { className: "theme-chip-dots", attrs: { "aria-hidden": "true" } },
          el("span", { className: "theme-chip-accent-pill" }),
          el("span", { className: "theme-chip-dot-wide" }),
          el("span", { className: "theme-chip-dot" }),
        );

    const previewSwatch = el(
      "div",
      {
        className: "theme-chip-preview",
        dataset: { texture: swatch.surfaceTexture },
      },
      surfaceCanvas,
      dotsOverlay,
      el("span", { className: "theme-chip-menu-lip", attrs: { "aria-hidden": "true" } }),
      juryBadge,
    );

    const chipDataset: Record<string, string> = {
      themeId: swatch.id,
      themeCategory: swatch.category,
      texture: swatch.surfaceTexture,
      dark: swatch.isDark ? "true" : "false",
    };
    if (swatch.metalFinishId) {
      chipDataset.metalFinish = swatch.metalFinishId;
    }
    if (swatch.pbrFinishId) {
      chipDataset.pbrFinish = swatch.pbrFinishId;
    }
    if (swatch.editionName) {
      chipDataset.material = swatch.editionName;
    }
    if (swatch.juryRank) {
      chipDataset.juryRank = String(swatch.juryRank);
    }
    if (swatch.nonMetalJuryRank) {
      chipDataset.nonMetalJuryRank = String(swatch.nonMetalJuryRank);
    }

    const cardSubtitle = swatch.editionName ?? swatch.tagline;
    const cardTooltip = swatch.editionName
      ? `${swatch.name} · ${swatch.editionName} — ${swatch.tagline}`
      : `${swatch.name} — ${swatch.tagline}`;

    const chipBtn = el(
      "button",
      {
        className: "theme-chip",
        type: "button",
        title: cardTooltip,
        dataset: chipDataset,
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
                accentPreset: swatch.suggestedAccent,
              },
              `Applied "${formatThemePresetDisplayName(swatch)}" theme`,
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
      el(
        "span",
        { className: "theme-chip-head" },
        el("span", { className: "theme-chip-name", text: swatch.name }),
        el(
          "span",
          {
            className: "theme-chip-cat-badge",
            dataset: { category: swatch.category },
          },
          uiLabel(THEME_CATEGORY_BADGE_LABELS[swatch.category]),
        ),
      ),
      el("span", { className: "theme-chip-tag", text: cardSubtitle }),
    ) as HTMLButtonElement;
    chipBtn.style.setProperty("--chip-bar", swatch.barHex);
    chipBtn.style.setProperty("--chip-menu", swatch.menuHex);
    chipBtn.style.setProperty("--chip-accent", chipAccentHex);

    chipBtn.addEventListener("keydown", (ev) => {
      const visible = getVisibleThemePresets();
      if (visible.length === 0) return;
      const curIdx = visible.findIndex((p) => p.id === swatch.id);
      if (curIdx < 0) return;

      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (curIdx + 1) % visible.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (curIdx - 1 + visible.length) % visible.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = visible.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextSwatch = visible[nextIdx];
        if (nextSwatch) {
          void patch(
            {
              themeSurfaceMode: "preset",
              themePresetId: nextSwatch.id,
              surfaceTexture: nextSwatch.surfaceTexture,
              accentPreset: nextSwatch.suggestedAccent,
            },
            `Applied "${formatThemePresetDisplayName(nextSwatch)}" theme`,
          );
          themeChipBtns.get(nextSwatch.id)?.focus();
        }
      }
    });

    themeChipBtns.set(swatch.id, chipBtn);
    themeSwatchGrid.appendChild(chipBtn);
  }
  lastSwatchDomOrderKey = PRIMARY_THEME_PRESETS.map((p) => p.id).join(",");

  const swatchBlockRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, swatchBlockLabel, swatchBlockDesc),
    themeCatFilterBar,
    themeSwatchGrid,
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: themeGalleryCard,
    rowEl: swatchBlockRow,
    labelEl: swatchBlockLabel,
    originalLabel: "Hover Bar Theme Gallery",
    descEl: swatchBlockDesc,
    originalDesc:
      "Procedural PBR luxury metals & crafted tactile materials pairing surfaces, dropdowns & accents.",
    keywords:
      `hover bar theme gallery browser swatches palette luxury metals metals seasons dark daylight weather classic top 5 grand jury gold silver bronze pbr procedural aerospace carbon prepreg celadon craquelure ${PRIMARY_THEME_PRESETS.map((p) => themePresetSearchHaystack.get(p.id) ?? "").join(" ")}`.toLowerCase(),
  });
  syncControlFns.push((s) => {
    swatchBlockRow.dataset.dimmed = s.visualStyle === "high-contrast" ? "true" : "false";
    syncThemeChipStates(s);
  });
  themeGalleryCard.appendChild(swatchBlockRow);

  // Legacy Themes (17) Toggleable Vault (Single header badge, zero repeated per-card [Pure CSS] tags)
  const legacyBlockLabelId = builders.nextControlId("hb-legacy-themes-label");
  const legacyBlockLabel = el("span", {
    id: legacyBlockLabelId,
    className: "row-label",
    text: `Legacy Themes (${LEGACY_THEME_PRESETS.length})`,
  });
  const legacyHeaderBadge = el("span", { className: "legacy-pure-css-badge" }, uiLabel("Pure CSS"));
  const legacyBlockDesc = el("span", {
    className: "row-desc",
    text: "Original pre-PBR pure-CSS themes preserved for classic minimalists.",
  });

  const legacyToggleBtn = el("button", {
    id: "hb-toggle-legacy-themes",
    className: "switch-btn",
    type: "button",
    attrs: {
      role: "switch",
      "aria-checked": initialSettings.showLegacyThemes ? "true" : "false",
      "aria-labelledby": legacyBlockLabelId,
    },
    on: {
      click: () => {
        const next = !getSettings().showLegacyThemes;
        void patch(
          { showLegacyThemes: next },
          next ? "Legacy Themes (17) shown" : "Legacy Themes (17) hidden",
        );
      },
    },
  });

  const legacyActiveNoticeText = el("span", {
    className: "legacy-active-notice-text",
    text: "",
  });
  const legacyUpgradePbrBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          const cur = getSettings();
          const familyId = getThemeFamilyId(cur.themePresetId);
          const pbrWinner = BROWSER_THEME_PRESET_MAP.get(familyId);
          if (!pbrWinner) return;
          void patch(
            {
              themeSurfaceMode: "preset",
              themePresetId: pbrWinner.id,
              surfaceTexture: pbrWinner.surfaceTexture,
              accentPreset: pbrWinner.suggestedAccent,
            },
            `Switched to "${formatThemePresetDisplayName(pbrWinner)}"`,
          );
        },
      },
    },
    uiLabel("Switch to PBR Theme"),
  );
  const legacyActiveNotice = el(
    "div",
    {
      className: "legacy-active-notice",
      attrs: { hidden: "" },
    },
    legacyActiveNoticeText,
    legacyUpgradePbrBtn,
  );

  const legacyThemeGrid = el("div", {
    id: "hb-legacy-theme-grid",
    className: "legacy-theme-grid",
    attrs: {
      role: "radiogroup",
      "aria-labelledby": legacyBlockLabelId,
      ...(initialSettings.showLegacyThemes ? {} : { hidden: "" }),
    },
  });

  const orderedLegacyPresets: BrowserThemePreset[] = [];
  const legacyChipBtns = new Map<BrowserThemePresetId, HTMLButtonElement>();

  for (const cat of LEGACY_CATEGORY_ORDER) {
    const groupPresets = LEGACY_THEME_PRESETS.filter((p) => p.category === cat);
    if (groupPresets.length === 0) continue;

    const catGrid = el("div", { className: "legacy-cat-grid" });
    for (const p of groupPresets) {
      const idx = orderedLegacyPresets.length;
      orderedLegacyPresets.push(p);

      const accentOpt = ACCENT_PRESET_MAP.get(p.suggestedAccent);
      const chipAccentHex = accentOpt
        ? p.isDark
          ? accentOpt.dark.accent
          : accentOpt.light.accent
        : "#1a73e8";

      // Pure-CSS preview swatch — strictly ZERO PBR <canvas>, keeps .theme-chip-dots on non-PBR card
      const previewEl = el(
        "div",
        {
          className: "theme-chip-preview",
          dataset: { texture: p.surfaceTexture },
        },
        el(
          "span",
          { className: "theme-chip-dots", attrs: { "aria-hidden": "true" } },
          el("span", { className: "theme-chip-accent-pill" }),
          el("span", { className: "theme-chip-dot-wide" }),
          el("span", { className: "theme-chip-dot" }),
        ),
        el("span", { className: "theme-chip-menu-lip", attrs: { "aria-hidden": "true" } }),
      );

      const displayName = p.name.replace(/\s*\(Legacy\)$/, "");
      const displayTag = p.tagline.replace(/^Original pure-CSS\s*·\s*/i, "");

      const legacyBtn = el(
        "button",
        {
          className: "theme-legacy-chip",
          type: "button",
          dataset: {
            legacyThemeId: p.id,
            themeId: p.id,
            themeCategory: p.category,
            texture: p.surfaceTexture,
            dark: p.isDark ? "true" : "false",
            legacy: "true",
          },
          attrs: {
            role: "radio",
            "aria-checked": "false",
            "aria-label": `${p.name} — Pure CSS`,
            tabindex: idx === 0 ? "0" : "-1",
            title: p.name,
          },
          on: {
            click: () => {
              void patch(
                {
                  themeSurfaceMode: "preset",
                  themePresetId: p.id,
                  surfaceTexture: p.surfaceTexture,
                  accentPreset: p.suggestedAccent,
                },
                `Applied "${p.name}" theme`,
              );
            },
          },
        },
        el(
          "span",
          { className: "theme-legacy-check", attrs: { "aria-hidden": "true" } },
          makeCheckSvg(10),
        ),
        previewEl,
        el(
          "span",
          { className: "theme-chip-head" },
          el("span", { className: "theme-chip-name", text: displayName }),
        ),
        el("span", { className: "theme-chip-tag", text: displayTag }),
      ) as HTMLButtonElement;
      legacyBtn.style.setProperty("--chip-bar", p.barHex);
      legacyBtn.style.setProperty("--chip-menu", p.menuHex);
      legacyBtn.style.setProperty("--chip-accent", chipAccentHex);

      legacyBtn.addEventListener("keydown", (ev) => {
        if (orderedLegacyPresets.length === 0) return;
        let nextIdx = -1;
        if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
          nextIdx = (idx + 1) % orderedLegacyPresets.length;
        } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
          nextIdx = (idx - 1 + orderedLegacyPresets.length) % orderedLegacyPresets.length;
        } else if (ev.key === "Home") {
          nextIdx = 0;
        } else if (ev.key === "End") {
          nextIdx = orderedLegacyPresets.length - 1;
        }
        if (nextIdx >= 0) {
          ev.preventDefault();
          const nextLegacy = orderedLegacyPresets[nextIdx];
          if (nextLegacy) {
            void patch(
              {
                themeSurfaceMode: "preset",
                themePresetId: nextLegacy.id,
                surfaceTexture: nextLegacy.surfaceTexture,
                accentPreset: nextLegacy.suggestedAccent,
              },
              `Applied "${nextLegacy.name}" theme`,
            );
            legacyChipBtns.get(nextLegacy.id)?.focus();
          }
        }
      });

      legacyChipBtns.set(p.id, legacyBtn);
      catGrid.appendChild(legacyBtn);
    }

    legacyThemeGrid.appendChild(
      el(
        "div",
        { className: "legacy-cat-group", dataset: { legacyCategory: cat } },
        el("div", {
          className: "legacy-cat-heading",
          text: `${THEME_CATEGORY_LABELS[cat]} · ${groupPresets.length}`,
        }),
        catGrid,
      ),
    );
  }

  const legacyBlockRow = el(
    "div",
    {
      id: "hb-legacy-themes-block",
      className: "row row-stack legacy-themes-block",
    },
    el(
      "div",
      { className: "legacy-header" },
      el(
        "div",
        { className: "row-info" },
        el("div", { className: "legacy-title-row" }, legacyBlockLabel, legacyHeaderBadge),
        legacyBlockDesc,
      ),
      legacyToggleBtn,
    ),
    legacyActiveNotice,
    legacyThemeGrid,
  );

  const syncLegacyThemesUi = (s: Settings) => {
    const isHighContrast = s.visualStyle === "high-contrast";
    legacyBlockRow.dataset.dimmed = isHighContrast ? "true" : "false";
    legacyToggleBtn.setAttribute("aria-checked", s.showLegacyThemes ? "true" : "false");
    legacyThemeGrid.hidden = !s.showLegacyThemes;

    const activeLegacyPreset =
      s.themeSurfaceMode === "preset" && isLegacyThemePresetId(s.themePresetId)
        ? BROWSER_THEME_PRESET_MAP.get(s.themePresetId)
        : undefined;

    if (!s.showLegacyThemes && activeLegacyPreset) {
      legacyActiveNoticeText.textContent = `Active: ${activeLegacyPreset.name} · Pure CSS`;
      legacyActiveNotice.hidden = false;
    } else {
      legacyActiveNotice.hidden = true;
    }

    let anyChecked = false;
    for (const p of orderedLegacyPresets) {
      const btn = legacyChipBtns.get(p.id);
      if (!btn) continue;
      const checked = s.themeSurfaceMode === "preset" && s.themePresetId === p.id;
      if (checked) anyChecked = true;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    if (!anyChecked && orderedLegacyPresets[0]) {
      const firstBtn = legacyChipBtns.get(orderedLegacyPresets[0].id);
      if (firstBtn) firstBtn.tabIndex = 0;
    }
  };

  searchableRows.push({
    panelId: "appearance",
    cardEl: themeGalleryCard,
    rowEl: legacyBlockRow,
    labelEl: legacyBlockLabel,
    originalLabel: `Legacy Themes (${LEGACY_THEME_PRESETS.length})`,
    descEl: legacyBlockDesc,
    originalDesc: "Original pre-PBR pure-CSS themes preserved for classic minimalists.",
    keywords:
      `legacy themes pure css pure-css pre-pbr original classic minimalists toggle show hide ${LEGACY_THEME_PRESETS.map((p) => themePresetSearchHaystack.get(p.id) ?? "").join(" ")}`.toLowerCase(),
  });
  syncControlFns.push((s) => {
    syncLegacyThemesUi(s);
  });
  themeGalleryCard.appendChild(legacyBlockRow);

  // ============================================================================
  // Card 2: Theme Effects (Symmetric 2×3 Bento Grid with Effect Intensity in Slot #6)
  // ============================================================================
  const themeEffectsCard = el("section", {
    className: "card",
    id: "hb-theme-effects-card",
  });
  builders.registerCard("appearance", themeEffectsCard);

  const fxBlockLabel = el("h2", {
    className: "fx-card-heading",
    text: "Theme Effects",
  });
  const fxStatusPill = el("span", { className: "fx-status-pill" }, uiLabel(""));
  const fxBlockDesc = el("span", {
    className: "row-desc",
    text: "Layer up to 5 theme-matched effects — toggle Animated or Static per effect.",
  });

  const fxMasterToggle = el("input", {
    id: "hb-theme-effects-toggle",
    className: "switch",
    type: "checkbox",
    attrs: {
      role: "switch",
      "aria-label": "Enable theme effects",
    },
  }) as HTMLInputElement;
  fxMasterToggle.checked = initialSettings.themeEffectsEnabled;
  fxMasterToggle.addEventListener("change", () => {
    const enabled = fxMasterToggle.checked;
    void patch(
      { themeEffectsEnabled: enabled },
      enabled ? "Theme effects enabled" : "Theme effects turned off",
    );
  });

  const fxAnimatedBtn = el(
    "button",
    {
      className: "seg-option",
      type: "button",
      dataset: { fxGlobalMotion: "animated" },
      attrs: {
        role: "radio",
        "aria-checked": initialSettings.themeEffectsAnimated ? "true" : "false",
        tabindex: initialSettings.themeEffectsAnimated ? "0" : "-1",
      },
      on: {
        click: () => {
          void patch({ themeEffectsAnimated: true }, "Theme effects set to Animated");
        },
      },
    },
    uiLabel("Animated"),
  ) as HTMLButtonElement;

  const fxStaticBtn = el(
    "button",
    {
      className: "seg-option",
      type: "button",
      dataset: { fxGlobalMotion: "static" },
      attrs: {
        role: "radio",
        "aria-checked": !initialSettings.themeEffectsAnimated ? "true" : "false",
        tabindex: !initialSettings.themeEffectsAnimated ? "0" : "-1",
      },
      on: {
        click: () => {
          void patch({ themeEffectsAnimated: false }, "Theme effects set to Static");
        },
      },
    },
    uiLabel("Static"),
  ) as HTMLButtonElement;

  const fxMotionBtns: readonly HTMLButtonElement[] = [fxAnimatedBtn, fxStaticBtn];
  for (let i = 0; i < fxMotionBtns.length; i++) {
    const btn = fxMotionBtns[i];
    if (!btn) continue;
    btn.addEventListener("keydown", (ev) => {
      const enabledBtns = fxMotionBtns.filter((b) => !b.disabled);
      const curPos = enabledBtns.indexOf(btn);
      if (curPos < 0 || enabledBtns.length === 0) return;
      let nextPos = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextPos = (curPos + 1) % enabledBtns.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextPos = (curPos - 1 + enabledBtns.length) % enabledBtns.length;
      } else if (ev.key === "Home") {
        nextPos = 0;
      } else if (ev.key === "End") {
        nextPos = enabledBtns.length - 1;
      }
      if (nextPos >= 0) {
        ev.preventDefault();
        const target = enabledBtns[nextPos];
        if (target && !target.disabled) {
          target.click();
          target.focus();
        }
      }
    });
  }

  const fxMotionGroup = el(
    "div",
    {
      id: "hb-theme-effects-motion-group",
      className: "seg-track fx-motion-seg",
      attrs: { role: "radiogroup", "aria-label": "Global theme effects motion mode" },
    },
    fxAnimatedBtn,
    fxStaticBtn,
  );

  const fxDefaultsBtn = el(
    "button",
    {
      id: "hb-theme-effects-defaults-btn",
      className: "fx-action-link",
      type: "button",
      on: {
        click: () => {
          const s = getSettings();
          const presetId = s.themePresetId;
          const familyId = getThemeFamilyId(presetId);
          const nextByTheme: Partial<Record<BrowserThemePresetId, string[]>> = {
            ...s.themeEffectsByTheme,
          };
          delete nextByTheme[presetId];
          if (familyId !== presetId) {
            delete nextByTheme[familyId];
          }
          const presetOptionIds = new Set(getThemeEffectOptions(presetId).map((o) => o.id));
          const nextStaticIds = s.themeEffectsStaticIds.filter((id) => !presetOptionIds.has(id));
          const presetName =
            BROWSER_THEME_PRESET_MAP.get(familyId)?.name ??
            BROWSER_THEME_PRESET_MAP.get(presetId)?.name ??
            presetId;
          void patch(
            {
              themeEffectsByTheme: nextByTheme,
              themeEffectsStaticIds: nextStaticIds,
            },
            `Restored default effects for ${presetName}`,
          );
        },
      },
    },
    uiLabel("Reset Theme Defaults"),
  ) as HTMLButtonElement;

  const fxClearBtn = el(
    "button",
    {
      id: "hb-theme-effects-clear-btn",
      className: "fx-action-link",
      type: "button",
      on: {
        click: () => {
          const s = getSettings();
          const presetId = s.themePresetId;
          const familyId = getThemeFamilyId(presetId);
          const nextByTheme: Partial<Record<BrowserThemePresetId, string[]>> = {
            ...s.themeEffectsByTheme,
            [familyId]: [],
          };
          if (familyId !== presetId) {
            delete nextByTheme[presetId];
          }
          const presetName =
            BROWSER_THEME_PRESET_MAP.get(familyId)?.name ??
            BROWSER_THEME_PRESET_MAP.get(presetId)?.name ??
            presetId;
          void patch({ themeEffectsByTheme: nextByTheme }, `Cleared effects for ${presetName}`);
        },
      },
    },
    uiLabel("Clear All"),
  ) as HTMLButtonElement;

  const fxModeNoticeText = el("span", {
    className: "fx-mode-notice-text",
    text: "Theme Effects appear when a Hover Bar Theme Swatch is active.",
  });
  const fxSwitchPresetBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          const s = getSettings();
          const preset = BROWSER_THEME_PRESET_MAP.get(s.themePresetId);
          void patch(
            {
              themeSurfaceMode: "preset",
              themePresetId: s.themePresetId,
              ...(preset ? { surfaceTexture: preset.surfaceTexture } : {}),
              themeEffectsEnabled: true,
            },
            preset ? `Switched to "${preset.name}" theme` : "Switched to Theme Swatch mode",
          );
        },
      },
    },
    uiLabel("Use Theme Swatch"),
  );
  const fxModeNotice = el(
    "div",
    { className: "fx-mode-notice", attrs: { hidden: "" } },
    fxModeNoticeText,
    fxSwitchPresetBtn,
  );

  const fxCardGrid = el("div", {
    className: "fx-card-grid",
    attrs: { role: "group", "aria-label": "Theme effect layers" },
  });

  // P0-6: Slot #6 Bento Card — Effect Intensity
  const fxIntensityInput = el("input", {
    id: "hb-theme-effect-intensity",
    type: "range",
    attrs: {
      min: "25",
      max: "100",
      step: "5",
      "aria-valuetext": `${initialSettings.themeEffectIntensityPct}%`,
    },
  }) as HTMLInputElement;
  fxIntensityInput.value = String(initialSettings.themeEffectIntensityPct);
  const fxIntensityVal = el("span", {
    className: "range-val fx-intensity-val",
    text: `${initialSettings.themeEffectIntensityPct}%`,
  });

  fxIntensityInput.addEventListener("input", () => {
    const val = Number(fxIntensityInput.value);
    const formatted = `${val}%`;
    fxIntensityVal.textContent = formatted;
    fxIntensityInput.setAttribute("aria-valuetext", formatted);
    const draft: Settings = { ...getSettings(), themeEffectIntensityPct: val };
    preview.update(draft);
  });

  fxIntensityInput.addEventListener("change", () => {
    const val = Number(fxIntensityInput.value);
    void patch({ themeEffectIntensityPct: val }, `Effect intensity set to ${val}%`);
  });

  const fxIntensityCard = el(
    "div",
    { className: "fx-card fx-intensity-card" },
    el(
      "div",
      { className: "fx-intensity-head" },
      el("label", {
        className: "fx-card-name",
        text: "Effect Intensity",
        attrs: { for: "hb-theme-effect-intensity" },
      }),
      fxIntensityVal,
    ),
    el("span", {
      className: "fx-intensity-desc",
      text: "Adjust opacity balance of active theme effects over the bar.",
    }),
    el(
      "div",
      { className: "fx-intensity-slider-wrap" },
      fxIntensityInput,
      el(
        "div",
        { className: "fx-intensity-ticks", attrs: { "aria-hidden": "true" } },
        el("span", { text: "Subtle 25%" }),
        el("span", { text: "Full 100%" }),
      ),
    ),
  );

  const fxBody = el("div", { className: "fx-body" }, fxCardGrid);

  const fxBlockRow = el(
    "div",
    { id: "hb-theme-effects-block", className: "row row-stack theme-effects-block" },
    el(
      "div",
      { className: "fx-header" },
      el("div", { className: "fx-title-group" }, fxBlockLabel, fxStatusPill),
      el("div", { className: "fx-header-controls" }, fxMotionGroup, fxMasterToggle),
    ),
    el(
      "div",
      { className: "fx-subbar" },
      fxBlockDesc,
      el("div", { className: "fx-quick-actions" }, fxDefaultsBtn, fxClearBtn),
    ),
    fxModeNotice,
    fxBody,
  );

  interface FxCardRefs {
    opt: ThemeEffectOption;
    cardEl: HTMLElement;
    toggleBtn: HTMLButtonElement;
    descEl: HTMLElement;
    motionBtn: HTMLButtonElement;
  }

  let renderedEffectsFamilyId: PrimaryThemePresetId | null = null;
  let renderedFxCards: FxCardRefs[] = [];

  const toggleSingleThemeEffect = (opt: ThemeEffectOption) => {
    const s = getSettings();
    if (s.visualStyle === "high-contrast") {
      return;
    }
    const presetId = s.themePresetId;
    const familyId = getThemeFamilyId(presetId);
    const currentIds = resolveActiveThemeEffectIds({
      ...s,
      themeSurfaceMode: "preset",
      themeEffectsEnabled: true,
      visualStyle: "native",
    });
    const isCurrentlyOn = currentIds.includes(opt.id);
    const nextIds = isCurrentlyOn
      ? currentIds.filter((id) => id !== opt.id)
      : [...currentIds, opt.id].slice(0, MAX_EFFECTS_PER_THEME);
    const nextByTheme: Partial<Record<BrowserThemePresetId, string[]>> = {
      ...s.themeEffectsByTheme,
      [familyId]: nextIds,
    };
    if (familyId !== presetId) {
      delete nextByTheme[presetId];
    }
    const nextPatch: Partial<Settings> = {
      themeEffectsByTheme: nextByTheme,
    };
    if (!isCurrentlyOn && !s.themeEffectsEnabled) {
      nextPatch.themeEffectsEnabled = true;
    }
    if (!isCurrentlyOn && s.themeSurfaceMode !== "preset") {
      nextPatch.themeSurfaceMode = "preset";
      const preset = BROWSER_THEME_PRESET_MAP.get(presetId);
      if (preset) {
        nextPatch.surfaceTexture = preset.surfaceTexture;
      }
    }
    void patch(nextPatch, isCurrentlyOn ? `Turned off "${opt.name}"` : `Turned on "${opt.name}"`);
  };

  const toggleSingleEffectMotion = (opt: ThemeEffectOption) => {
    const s = getSettings();
    if (s.visualStyle === "high-contrast" || !s.themeEffectsAnimated || s.motionStyle === "off") {
      return;
    }
    const isStatic = s.themeEffectsStaticIds.includes(opt.id);
    const nextStaticIds = isStatic
      ? s.themeEffectsStaticIds.filter((id) => id !== opt.id)
      : [...s.themeEffectsStaticIds, opt.id];
    void patch(
      { themeEffectsStaticIds: nextStaticIds },
      isStatic ? `"${opt.name}" set to Animated` : `"${opt.name}" set to Static`,
    );
  };

  const buildFxCardsForPreset = (presetId: BrowserThemePresetId) => {
    clearNode(fxCardGrid);
    renderedFxCards = [];
    const familyId = getThemeFamilyId(presetId);
    const options = getThemeEffectOptions(familyId);

    for (const opt of options) {
      const emblem = el(
        "span",
        { className: "fx-card-emblem", attrs: { "aria-hidden": "true" } },
        makeThemeEffectIconSvg(opt.primitive, 16),
      );
      emblem.style.setProperty("--fx-tint", opt.tint);
      emblem.style.setProperty("--fx-tint2", opt.secondaryTint);

      const checkEl = el(
        "span",
        { className: "fx-card-check", attrs: { "aria-hidden": "true" } },
        makeCheckSvg(10),
      );

      const toggleBtn = el(
        "button",
        {
          className: "fx-card-main",
          type: "button",
          dataset: { fxToggle: "true" },
          attrs: {
            "aria-pressed": "false",
            "aria-label": `Toggle ${opt.name} effect`,
          },
          on: {
            click: () => toggleSingleThemeEffect(opt),
          },
        },
        emblem,
        el(
          "span",
          { className: "fx-card-info" },
          el("span", { className: "fx-card-name", text: opt.name }),
          el("span", { className: "fx-card-tagline", text: opt.tagline }),
        ),
        checkEl,
      ) as HTMLButtonElement;

      const descEl = el("span", {
        className: "fx-card-desc",
        text: opt.animatedDesc,
        title: opt.animatedDesc,
      });

      const motionBtn = el(
        "button",
        {
          className: "fx-card-motion-btn",
          type: "button",
          dataset: { fxMotionToggle: opt.id },
          attrs: {
            "aria-pressed": "true",
            "aria-label": `${opt.name} motion mode: Animated`,
          },
          on: {
            click: () => toggleSingleEffectMotion(opt),
          },
        },
        uiLabel("Animated"),
      ) as HTMLButtonElement;

      const cardEl = el(
        "div",
        {
          className: "fx-card",
          dataset: { fxId: opt.id, fxActive: "false" },
        },
        toggleBtn,
        el("div", { className: "fx-card-foot" }, descEl, motionBtn),
      );

      fxCardGrid.appendChild(cardEl);
      renderedFxCards.push({ opt, cardEl, toggleBtn, descEl, motionBtn });
    }
    // Always append Effect Intensity into slot #6 for a symmetric 2×3 bento grid
    fxCardGrid.appendChild(fxIntensityCard);
    renderedEffectsFamilyId = familyId;
  };

  const syncThemeEffectsUi = (s: Settings, force: boolean) => {
    const familyId = getThemeFamilyId(s.themePresetId);
    if (renderedEffectsFamilyId !== familyId) {
      buildFxCardsForPreset(s.themePresetId);
    }

    const preset = BROWSER_THEME_PRESET_MAP.get(s.themePresetId);
    const familyPreset = BROWSER_THEME_PRESET_MAP.get(familyId);
    const presetName = preset?.isLegacy
      ? preset.name
      : (familyPreset?.name ?? preset?.name ?? s.themePresetId);
    const isHighContrast = s.visualStyle === "high-contrast";
    const isPresetMode = s.themeSurfaceMode === "preset";
    const isMotionOff = s.motionStyle === "off";
    const globalMotionLocked = !s.themeEffectsAnimated || isMotionOff;

    const configuredIds = resolveActiveThemeEffectIds({
      ...s,
      themeSurfaceMode: "preset",
      themeEffectsEnabled: true,
      visualStyle: "native",
    });
    const configuredSet = new Set(configuredIds);
    const defaultIds = getDefaultThemeEffectIds(s.themePresetId);
    const presetOptionIds = new Set(getThemeEffectOptions(s.themePresetId).map((o) => o.id));
    const hasCustomStaticOverride = s.themeEffectsStaticIds.some((id) => presetOptionIds.has(id));
    const matchesDefaultSelection =
      configuredIds.length === defaultIds.length &&
      configuredIds.every((id, idx) => defaultIds[idx] === id) &&
      !hasCustomStaticOverride;

    fxMasterToggle.checked = s.themeEffectsEnabled;
    fxMasterToggle.disabled = isHighContrast;

    const showAnimatedChecked = s.themeEffectsAnimated && !isMotionOff;
    fxAnimatedBtn.setAttribute("aria-checked", showAnimatedChecked ? "true" : "false");
    fxAnimatedBtn.tabIndex = showAnimatedChecked ? 0 : -1;
    fxAnimatedBtn.disabled = isHighContrast || isMotionOff;
    if (isMotionOff) {
      fxAnimatedBtn.title = "Global Motion Style is Off — enable Motion Style to animate effects";
    } else {
      fxAnimatedBtn.removeAttribute("title");
    }
    fxStaticBtn.setAttribute("aria-checked", showAnimatedChecked ? "false" : "true");
    fxStaticBtn.tabIndex = showAnimatedChecked ? -1 : 0;
    fxStaticBtn.disabled = isHighContrast;

    if (isHighContrast) {
      setUiLabelText(fxStatusPill, "Paused in High-Contrast");
      fxStatusPill.dataset.state = "muted";
    } else if (!isPresetMode) {
      setUiLabelText(fxStatusPill, `${presetName} · Switch to Preset`);
      fxStatusPill.dataset.state = "muted";
    } else if (!s.themeEffectsEnabled) {
      setUiLabelText(fxStatusPill, `${presetName} · Off`);
      fxStatusPill.dataset.state = "muted";
    } else {
      setUiLabelText(
        fxStatusPill,
        `${presetName} · ${configuredIds.length}/${MAX_EFFECTS_PER_THEME} active`,
      );
      fxStatusPill.dataset.state = configuredIds.length > 0 ? "active" : "muted";
    }

    const nextFxDesc = isHighContrast
      ? "Theme Effects are paused while High-Contrast style is active."
      : isMotionOff
        ? "Global Motion Style is Off — active theme effects render in clean Static mode."
        : `5 curated layers for ${presetName} — combine any number and set Animated or Static independently.`;
    fxSearchEntry.originalDesc = nextFxDesc;
    const activeSearchQuery = getSearchQuery().trim();
    if (activeSearchQuery) {
      clearNode(fxBlockDesc);
      appendQueryHighlightedText(fxBlockDesc, nextFxDesc, activeSearchQuery, "hb-match");
    } else {
      fxBlockDesc.textContent = nextFxDesc;
    }

    fxModeNotice.hidden = isHighContrast || isPresetMode;
    setUiLabelText(fxSwitchPresetBtn, `Use ${presetName}`);

    fxDefaultsBtn.disabled = isHighContrast || matchesDefaultSelection;
    fxClearBtn.disabled = isHighContrast || configuredIds.length === 0;
    fxIntensityInput.disabled = isHighContrast;
    fxBody.inert = isHighContrast;

    fxBlockRow.dataset.dimmed = isHighContrast ? "true" : "false";
    fxBody.dataset.dimmed =
      !isHighContrast && (!s.themeEffectsEnabled || !isPresetMode) ? "true" : "false";

    for (const ref of renderedFxCards) {
      const isOn = configuredSet.has(ref.opt.id);
      const effectiveAnimated = isThemeEffectAnimated(ref.opt.id, s);
      ref.cardEl.dataset.fxActive = isOn ? "true" : "false";
      ref.toggleBtn.setAttribute("aria-pressed", isOn ? "true" : "false");
      ref.toggleBtn.disabled = isHighContrast;
      const caption = effectiveAnimated ? ref.opt.animatedDesc : ref.opt.staticDesc;
      ref.descEl.textContent = caption;
      ref.descEl.title = caption;

      setUiLabelText(ref.motionBtn, effectiveAnimated ? "Animated" : "Static");
      ref.motionBtn.setAttribute("aria-pressed", effectiveAnimated ? "true" : "false");
      ref.motionBtn.setAttribute(
        "aria-label",
        `${ref.opt.name} motion mode: ${effectiveAnimated ? "Animated" : "Static"}`,
      );
      ref.motionBtn.disabled = isHighContrast || globalMotionLocked;
      ref.motionBtn.title = globalMotionLocked
        ? isMotionOff
          ? "Locked to Static while global Motion Style is Off"
          : "Locked to Static while global Theme Effects motion is Static"
        : effectiveAnimated
          ? `Switch "${ref.opt.name}" to Static mode`
          : `Switch "${ref.opt.name}" to Animated mode`;
    }

    if (force || document.activeElement !== fxIntensityInput) {
      fxIntensityInput.value = String(s.themeEffectIntensityPct);
    }
    const formattedIntensity = `${s.themeEffectIntensityPct}%`;
    fxIntensityVal.textContent = formattedIntensity;
    fxIntensityInput.setAttribute("aria-valuetext", formattedIntensity);
  };

  const allThemeEffectKeywords = Object.values(THEME_EFFECTS_BY_PRESET)
    .flat()
    .map((o) => `${o.name} ${o.tagline} ${o.primitive}`)
    .join(" ");

  const fxSearchEntry: SearchableRow = {
    panelId: "appearance",
    cardEl: themeEffectsCard,
    rowEl: fxBlockRow,
    labelEl: fxBlockLabel,
    originalLabel: "Theme Effects",
    descEl: fxBlockDesc,
    originalDesc: "Layer up to 5 theme-matched effects — toggle Animated or Static per effect.",
    keywords:
      `theme effects snowflakes frost aurora petals sunbeams rain droplets kintsugi animated static effects intensity ${allThemeEffectKeywords}`.toLowerCase(),
  };
  searchableRows.push(fxSearchEntry);

  syncControlFns.push((s, force) => {
    syncThemeEffectsUi(s, force);
  });
  themeEffectsCard.appendChild(fxBlockRow);

  // ============================================================================
  // Card 3: Custom Colors & Pure-CSS Textures (Auto-Expanded When Custom or Override Active)
  // ============================================================================
  const customSurfaceStatusPill = el(
    "span",
    { className: "custom-surface-status-pill", dataset: { active: "false" } },
    uiLabel("Optional"),
  );

  const customSurfaceDisclosure = el("details", {
    className: "custom-surface-disclosure",
  }) as HTMLDetailsElement;
  let prevAutoExpand = shouldAutoExpandCustomSurface(initialSettings);
  customSurfaceDisclosure.open = prevAutoExpand;

  const customSurfaceSummary = el(
    "summary",
    { className: "custom-surface-summary" },
    el(
      "div",
      { className: "custom-surface-summary-copy" },
      el("h2", { text: "Custom Colors & Pure-CSS Textures" }),
      el("span", {
        className: "card-sub",
        text: "Toolbar eyedropper, Chrome theme import, custom hex & pure-CSS texture overrides",
      }),
    ),
    el(
      "div",
      { className: "custom-surface-summary-meta" },
      customSurfaceStatusPill,
      el(
        "span",
        { className: "custom-surface-chevron", attrs: { "aria-hidden": "true" } },
        makeChevronDownSvg(14),
      ),
    ),
  );

  const customSurfaceBody = el("div", { className: "custom-surface-body" });
  customSurfaceDisclosure.appendChild(customSurfaceSummary);
  customSurfaceDisclosure.appendChild(customSurfaceBody);

  const customSurfaceCard = el(
    "section",
    { className: "card card-collapsible", id: "hb-custom-surface-card" },
    customSurfaceDisclosure,
  );
  builders.registerCard("appearance", customSurfaceCard);

  // Toolbar Eyedropper, Chrome Theme manifest.json Importer & Custom Colors
  const barColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom bar base color picker" },
  }) as HTMLInputElement;
  barColorInput.value = sanitizeAccentHex(
    initialSettings.customBarHex,
    DEFAULT_SETTINGS.customBarHex,
  );

  const barColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom bar base color",
      dataset: { active: initialSettings.themeSurfaceMode === "custom" ? "true" : "false" },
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
  barHexInput.value = sanitizeAccentHex(
    initialSettings.customBarHex,
    DEFAULT_SETTINGS.customBarHex,
  );

  const textColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom bar text color picker" },
  }) as HTMLInputElement;
  const textColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom text color",
      dataset: { active: initialSettings.customTextHex ? "true" : "false" },
    },
    textColorInput,
  );
  const textAutoBtn = el(
    "button",
    {
      className: "chip-toggle chip-toggle-sm",
      type: "button",
      title: "Automatically compute WCAG AAA text contrast from bar color",
      attrs: { "aria-pressed": initialSettings.customTextHex === "" ? "true" : "false" },
    },
    uiLabel("Auto"),
  );

  const surfaceContrastBadge = el(
    "span",
    {
      className: "contrast-badge",
      attrs: { "aria-live": "polite" },
    },
    uiLabel(""),
  );

  const menuColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom dropdown menu color picker" },
  }) as HTMLInputElement;
  const menuColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom dropdown menu color",
      dataset: { active: initialSettings.customMenuHex ? "true" : "false" },
    },
    menuColorInput,
  );
  const menuAutoBtn = el(
    "button",
    {
      className: "chip-toggle chip-toggle-sm",
      type: "button",
      title: "Automatically derive elevated dropdown surface from bar color",
      attrs: { "aria-pressed": initialSettings.customMenuHex === "" ? "true" : "false" },
    },
    uiLabel("Auto"),
  );

  const computePanelSurfaceTokens = (s: Settings) => {
    const resolved = resolveEffectiveSurfaceTokens(s, getBrowserTheme(), getPrefersDark());
    if (resolved) return resolved;
    const fallbackDark = s.themeMode === "dark" || (s.themeMode === "auto" && getPrefersDark());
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
    setUiLabelText(
      surfaceContrastBadge,
      tokens.textAutoAdjusted
        ? `${grade} ${ratio.toFixed(1)}:1 · Auto-adjusted`
        : `${grade} ${ratio.toFixed(1)}:1`,
    );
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
    uiLabel("Pick from Chrome Toolbar"),
  ) as HTMLButtonElement;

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
    uiLabel("Import Chrome Theme…"),
  );

  // Live 60fps scrubbing & persistence for Bar Base, Text, and Dropdown colors
  barColorInput.addEventListener("input", () => {
    const hex = sanitizeAccentHex(barColorInput.value, DEFAULT_SETTINGS.customBarHex);
    barHexInput.value = hex;
    const draft: Settings = { ...getSettings(), themeSurfaceMode: "custom", customBarHex: hex };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  barColorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(barColorInput.value, DEFAULT_SETTINGS.customBarHex);
    void patch({ themeSurfaceMode: "custom", customBarHex: hex }, "Custom bar color saved");
  });

  const commitBarHex = () => {
    const cur = getSettings();
    const raw = barHexInput.value.trim();
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    const valid = sanitizeAccentHex(withHash, "");
    if (!valid) {
      barHexInput.value = sanitizeAccentHex(cur.customBarHex, DEFAULT_SETTINGS.customBarHex);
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
      const draft: Settings = { ...getSettings(), themeSurfaceMode: "custom", customBarHex: valid };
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
    const cur = getSettings();
    const baseBarHex = getEffectiveBaseBarHex(cur);
    if (cur.customTextHex === "") {
      const derivedText = computePanelSurfaceTokens(cur).text;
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
    const cur = getSettings();
    const hex = sanitizeAccentHex(textColorInput.value, "#1f1f1f");
    const baseBarHex = getEffectiveBaseBarHex(cur);
    const draft: Settings = {
      ...cur,
      themeSurfaceMode: "custom",
      customBarHex: baseBarHex,
      customTextHex: hex,
    };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  textColorInput.addEventListener("change", () => {
    const cur = getSettings();
    const hex = sanitizeAccentHex(textColorInput.value, "#1f1f1f");
    const baseBarHex = getEffectiveBaseBarHex(cur);
    void patch(
      { themeSurfaceMode: "custom", customBarHex: baseBarHex, customTextHex: hex },
      "Custom text color saved",
    );
  });

  menuAutoBtn.addEventListener("click", () => {
    const cur = getSettings();
    const baseBarHex = getEffectiveBaseBarHex(cur);
    if (cur.customMenuHex === "") {
      const derivedMenu = computePanelSurfaceTokens(cur).menuBg;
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
    const cur = getSettings();
    const hex = sanitizeAccentHex(menuColorInput.value, "#ffffff");
    const baseBarHex = getEffectiveBaseBarHex(cur);
    const draft: Settings = {
      ...cur,
      themeSurfaceMode: "custom",
      customBarHex: baseBarHex,
      customMenuHex: hex,
    };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  menuColorInput.addEventListener("change", () => {
    const cur = getSettings();
    const hex = sanitizeAccentHex(menuColorInput.value, "#ffffff");
    const baseBarHex = getEffectiveBaseBarHex(cur);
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
    cardEl: customSurfaceCard,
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
  customSurfaceBody.appendChild(customBlockRow);

  // P1-3 — Surface Material Finish (6 Craft + 6 Atmospheric) with Clear PBR Override Status & Restore PBR Finish Button
  const textureLabelId = builders.nextControlId("hb-surface-texture");
  const textureLabelEl = el("span", {
    id: textureLabelId,
    className: "row-label",
    text: "Surface Material Finish",
  });
  const textureDefaultDesc =
    "Layer a pure-CSS procedural finish—classic craft materials or seasonal & weather atmospheres.";
  const textureDescEl = el("span", {
    className: "row-desc",
    text:
      initialSettings.visualStyle === "high-contrast"
        ? "Disabled while High-Contrast visual style is active."
        : textureDefaultDesc,
  });

  const restorePbrBtn = el(
    "button",
    {
      id: "hb-restore-pbr-btn",
      className: "btn btn-sm restore-pbr-btn",
      type: "button",
      attrs: { hidden: "" },
      on: {
        click: () => {
          const cur = getSettings();
          const pbrPreset = getActivePbrPreset(cur);
          if (!pbrPreset) return;
          const hadFocus = document.activeElement === restorePbrBtn;
          void patch(
            { surfaceTexture: pbrPreset.surfaceTexture },
            `Restored "${pbrPreset.name}" PBR finish`,
          );
          if (hadFocus) {
            (
              texturePillBtns.get(pbrPreset.surfaceTexture) ?? texturePillBtns.get("smooth")
            )?.focus();
          }
        },
      },
    },
    uiLabel("Restore PBR Finish"),
  ) as HTMLButtonElement;

  const textureRadioGroup = el("div", {
    className: "texture-groups",
    attrs: { role: "radiogroup", "aria-labelledby": textureLabelId },
  });
  const texturePillBtns = new Map<SurfaceTexture, HTMLButtonElement>();

  const buildTextureGroup = (
    groupTitle: string,
    options: ReadonlyArray<readonly [SurfaceTexture, string]>,
  ) => {
    const grid = el("div", { className: "texture-pill-grid" });
    for (const [val, label] of options) {
      const flatIdx = ALL_TEXTURE_OPTIONS.findIndex((o) => o[0] === val);
      const selected = initialSettings.surfaceTexture === val;
      const pillBtn = el(
        "button",
        {
          className: "texture-pill",
          type: "button",
          dataset: { textureOption: val },
          attrs: {
            role: "radio",
            "aria-checked": selected ? "true" : "false",
            tabindex: selected ? "0" : "-1",
          },
          on: {
            click: () => {
              void patch({ surfaceTexture: val }, `Surface finish: ${label}`);
            },
          },
        },
        uiLabel(label),
      ) as HTMLButtonElement;
      pillBtn.addEventListener("keydown", (ev) => {
        let nextIdx = -1;
        if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
          nextIdx = (flatIdx + 1) % ALL_TEXTURE_OPTIONS.length;
        } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
          nextIdx = (flatIdx - 1 + ALL_TEXTURE_OPTIONS.length) % ALL_TEXTURE_OPTIONS.length;
        } else if (ev.key === "Home") {
          nextIdx = 0;
        } else if (ev.key === "End") {
          nextIdx = ALL_TEXTURE_OPTIONS.length - 1;
        }
        if (nextIdx >= 0) {
          ev.preventDefault();
          const nextOpt = ALL_TEXTURE_OPTIONS[nextIdx];
          if (nextOpt) {
            void patch({ surfaceTexture: nextOpt[0] }, `Surface finish: ${nextOpt[1]}`);
            texturePillBtns.get(nextOpt[0])?.focus();
          }
        }
      });
      texturePillBtns.set(val, pillBtn);
      grid.appendChild(pillBtn);
    }
    return el(
      "div",
      { className: "texture-group" },
      el("span", { className: "texture-group-label", text: groupTitle }),
      grid,
    );
  };

  textureRadioGroup.appendChild(buildTextureGroup("Craft Finishes", CRAFT_TEXTURE_OPTIONS));
  textureRadioGroup.appendChild(
    buildTextureGroup("Atmospheric Finishes", ATMOSPHERIC_TEXTURE_OPTIONS),
  );

  const textureRow = el(
    "div",
    { className: "row row-stack" },
    el(
      "div",
      { className: "texture-head-row" },
      el("div", { className: "row-info" }, textureLabelEl, textureDescEl),
      restorePbrBtn,
    ),
    textureRadioGroup,
  );
  const textureSearchEntry: SearchableRow = {
    panelId: "appearance",
    cardEl: customSurfaceCard,
    rowEl: textureRow,
    labelEl: textureLabelEl,
    originalLabel: "Surface Material Finish",
    descEl: textureDescEl,
    originalDesc: textureDescEl.textContent ?? textureDefaultDesc,
    keywords:
      "surface material texture finish restore pbr override pure css smooth brushed metal aluminum titanium anodized matte carbon fiber linen fabric lacquer urushi seasonal spring blossom summer solstice fall harvest winter frost glacier rain glass sunlit atmospheric grain",
  };
  searchableRows.push(textureSearchEntry);
  syncControlFns.push((s) => {
    const isHc = s.visualStyle === "high-contrast";
    const pbrPreset = getActivePbrPreset(s);
    const overrideActive = isPureCssOverrideActive(s);

    textureRow.dataset.dimmed = isHc ? "true" : "false";
    restorePbrBtn.hidden = !overrideActive;
    if (pbrPreset && overrideActive) {
      restorePbrBtn.title = `Restore ${pbrPreset.name}'s native procedural PBR surface`;
    }

    let anyChecked = false;
    for (const [val, btn] of texturePillBtns) {
      const checked = s.surfaceTexture === val;
      if (checked) anyChecked = true;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    if (!anyChecked) {
      const firstBtn = texturePillBtns.get("smooth");
      if (firstBtn) firstBtn.tabIndex = 0;
    }

    const isMetalOverride = overrideActive && s.surfaceTexture === "brushed-metal";
    const nextDesc = isHc
      ? "Disabled while High-Contrast visual style is active."
      : pbrPreset
        ? overrideActive
          ? isMetalOverride
            ? `PBR Metal ("${TEXTURE_STAGE_LABELS[s.surfaceTexture]}") is overriding ${pbrPreset.name}'s native PBR surface.`
            : `Pure-CSS "${TEXTURE_STAGE_LABELS[s.surfaceTexture]}" is overriding ${pbrPreset.name}'s native PBR surface.`
          : `${pbrPreset.name} renders its native procedural PBR surface. Selecting a different finish below overrides it.`
        : textureDefaultDesc;
    textureSearchEntry.originalDesc = nextDesc;
    if (!getSearchQuery().trim()) {
      textureDescEl.textContent = nextDesc;
    }

    // Update collapsible card header status & auto-expand when Custom or texture override becomes active
    const shouldAutoOpen = shouldAutoExpandCustomSurface(s);
    if (shouldAutoOpen && !prevAutoExpand) {
      customSurfaceDisclosure.open = true;
    }
    prevAutoExpand = shouldAutoOpen;

    if (s.themeSurfaceMode === "custom") {
      setUiLabelText(customSurfaceStatusPill, "Custom color active");
      customSurfaceStatusPill.dataset.active = "true";
    } else if (overrideActive) {
      setUiLabelText(
        customSurfaceStatusPill,
        isMetalOverride ? "PBR Metal override" : "Pure-CSS override",
      );
      customSurfaceStatusPill.dataset.active = "true";
    } else {
      setUiLabelText(customSurfaceStatusPill, "Optional");
      customSurfaceStatusPill.dataset.active = "false";
    }
  });
  customSurfaceBody.appendChild(textureRow);

  // Match Dropdown Menus & Dialogs
  customSurfaceBody.appendChild(
    builders.makeToggleRow(
      "appearance",
      customSurfaceCard,
      "Match Dropdown Menus & Dialogs",
      "Extend your matched browser theme palette to folder menus, search results, and dialogs.",
      "matchDropdownTheme",
      {
        keywords: "match dropdown menus dialogs folder popup theme surface",
        isDimmed: (s) =>
          s.visualStyle === "high-contrast" ||
          (s.themeSurfaceMode === "auto" && !getBrowserTheme() && s.surfaceTexture === "smooth"),
        dynamicDesc: (s) =>
          s.visualStyle === "high-contrast"
            ? "Overridden while High-Contrast visual style is active."
            : s.themeSurfaceMode === "auto" && !getBrowserTheme() && s.surfaceTexture === "smooth"
              ? "Applies when a Browser Theme swatch, custom color, or surface texture is active."
              : "Extend your matched browser theme palette and surface material to folder menus, search results, and dialogs.",
      },
    ),
  );

  return {
    themeGalleryCard,
    themeEffectsCard,
    customSurfaceCard,
    customSurfaceDisclosure,
    setSearchTokens: (tokens: string[], settings: Settings) => {
      activeSettingsSearchTokens = tokens;
      syncThemeChipStates(settings);
    },
  };
}
