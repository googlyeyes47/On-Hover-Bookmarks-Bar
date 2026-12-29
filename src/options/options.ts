import HOVER_BAR_CSS from "../content/styles.shadow.css";
import {
  BROWSER_THEME_PRESET_MAP,
  BROWSER_THEME_PRESETS,
  type BrowserThemePreset,
  CURATED_VISUAL_PRESETS,
  DEFAULT_SETTINGS,
  EXTENSION_PROFILE_ICONS,
  extractVisualStylePatch,
  formatTooltipUrl,
  getThemeFamilyId,
  isBookmarkUpdateNewer,
  isLegacyThemePresetId,
  LEGACY_THEME_PRESETS,
  MAX_CUSTOM_PRESET_NAME_LEN,
  MAX_CUSTOM_PRESETS,
  MAX_EXTENSION_PROFILES,
  MAX_PINNED_BAR_COUNT,
  MAX_PINNED_EXTENSIONS,
  MAX_THEME_IMPORT_BYTES,
  MIN_PINNED_BAR_COUNT,
  matchesSizePreset,
  matchesVisualPreset,
  NATIVE_BRIDGE_HOST_NAME,
  normalizeHostnameInput,
  PRIMARY_THEME_PRESETS,
  parseChromeThemeManifest,
  SIZE_PRESETS,
  sanitizeAccentHex,
  sanitizeCustomPresets,
  sanitizeOptionalHex,
  sanitizeSettings,
  UPGRADED_THEME_FAMILIES,
} from "../shared/defaults";
import {
  ACCENT_PRESET_OPTIONS,
  appendQueryHighlightedText,
  applyAccentTokensToElement,
  applyMenuAccentTokensToElement,
  applyStudioThemeToDocument,
  applySurfaceTokensToElement,
  attachTactileTilt,
  clearNode,
  clearSurfaceTokensFromElement,
  createMonogramIcon,
  deriveAccentTokens,
  deriveSurfaceThemeTokens,
  el,
  folderIconShapes,
  isEyeDropperSupported,
  resolveEffectiveSurfaceTokens,
  sampleScreenHex,
  svgIcon,
} from "../shared/dom";
import { isMetalFinishId, METAL_FINISH_MAP } from "../shared/metal-renderer";
import {
  chordFromKeyboardEvent,
  detectShortcutPlatform,
  formatShortcutChord,
  isSafeExtensionShortcut,
  parseShortcutChord,
} from "../shared/shortcuts";
import {
  clearSurfaceCanvas,
  getSurfaceFinishDescriptorForPreset,
  getSurfaceFinishForSettings,
  renderSurfaceBarToCanvas,
  renderSurfaceSwatchToCanvas,
} from "../shared/surface-renderer";
import {
  getDefaultThemeEffectIds,
  getThemeEffectOptions,
  isThemeEffectAnimated,
  MAX_EFFECTS_PER_THEME,
  resolveActiveThemeEffectIds,
  syncThemeEffectsStage,
  THEME_EFFECTS_BY_PRESET,
} from "../shared/theme-effects";
import type {
  AccentPreset,
  ApplyExtensionProfileResult,
  BarBorderStyle,
  BaseNonMetalThemeId,
  BgPushEvent,
  BgRequest,
  BookmarkNode,
  BrowserThemeColors,
  BrowserThemePresetId,
  CustomStylePreset,
  ExtensionProfile,
  ExtensionProfileIcon,
  ExtensionProfileMode,
  ExtensionsStatePayload,
  FolderIconStyle,
  FolderSummary,
  FontWeightMode,
  ForceSyncBookmarksResult,
  InitStatePayload,
  InstalledExtensionInfo,
  MenuItemDensity,
  NativeBridgePingResult,
  PrimaryThemePresetId,
  Settings,
  SettingsWithZoom,
  SiteRuleMode,
  StudioThemeMode,
  SurfaceTexture,
  ThemeEditionTier,
  ThemeEffectOption,
  ThemeEffectPrimitive,
  ThemePresetCategory,
  UndoExtensionProfileResult,
} from "../shared/types";
import PREVIEW_LAYOUT_CSS from "./preview.shadow.css";

const MAX_IMPORT_BYTES = 256 * 1024;
const MAX_WORKSPACES = 12;
const SYNC_STORAGE_BUDGET_BYTES = 8_192;

type TabId = "appearance" | "behavior" | "bookmarks" | "workspaces" | "sites" | "backup";
type ExtSubTabId = "general" | "pinned" | "profiles" | "bridge";
type BridgeOsTab = "macos" | "linux" | "windows";
type PreviewBackdrop = "light" | "dark" | "mesh" | "paper";

const TAB_ORDER: readonly TabId[] = [
  "appearance",
  "behavior",
  "bookmarks",
  "workspaces",
  "sites",
  "backup",
];

const HASH_TAB_ALIASES: Record<string, TabId> = {
  folders: "workspaces",
  advanced: "backup",
};

interface StudioThemeOption {
  id: StudioThemeMode;
  label: string;
  tagline: string;
  bg: string;
  rail: string;
  surface: string;
  border: string;
  muted: string;
  accent: string;
}

const STUDIO_THEME_OPTIONS: readonly StudioThemeOption[] = [
  {
    id: "warm-obsidian",
    label: "Warm Obsidian",
    tagline: "Warm dark obsidian",
    bg: "#141210",
    rail: "#191613",
    surface: "#1f1b18",
    border: "#352e27",
    muted: "#aba093",
    accent: "#d49b54",
  },
  {
    id: "warm-paper",
    label: "Warm Paper",
    tagline: "Editorial linen",
    bg: "#f7f4ef",
    rail: "#f0ebe3",
    surface: "#ffffff",
    border: "#ddd5c9",
    muted: "#61584d",
    accent: "#9e5f1b",
  },
  {
    id: "architectural-dark",
    label: "Architectural Dark",
    tagline: "Graphite & cobalt",
    bg: "#111316",
    rail: "#16191d",
    surface: "#1b1f25",
    border: "#2e3540",
    muted: "#99a3b2",
    accent: "#4f8ff7",
  },
  {
    id: "architectural-light",
    label: "Architectural Light",
    tagline: "Crisp neutral light",
    bg: "#f6f7f9",
    rail: "#eef0f4",
    surface: "#ffffff",
    border: "#d6dbe3",
    muted: "#555f6e",
    accent: "#1d5fd6",
  },
  {
    id: "browser",
    label: "Match Browser",
    tagline: "Matches browser theme",
    bg: "#232830",
    rail: "#d2d6dc",
    surface: "#ffffff",
    border: "#5d6878",
    muted: "#9aa5b4",
    accent: "#4f8ff7",
  },
  {
    id: "auto",
    label: "Match OS",
    tagline: "Matches OS Light / Dark",
    bg: "#141210",
    rail: "#f0ebe3",
    surface: "#ffffff",
    border: "#685b4e",
    muted: "#aba093",
    accent: "#d49b54",
  },
];

const FONT_WEIGHT_CSS_VALUES: Record<FontWeightMode, string> = {
  normal: "400",
  medium: "500",
  semibold: "600",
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
    "menuItemDensity",
    "menuMaxWidthPx",
    "showSearchButton",
    "showQuickBookmarkButton",
    "showPinButton",
    "showSettingsButton",
    "showFolderBadges",
    "showWorkspaceSwitcher",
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

const EXT_SUBTAB_ORDER: readonly ExtSubTabId[] = ["general", "pinned", "profiles", "bridge"];

const EXT_SUBTAB_CRUMBS: Record<ExtSubTabId, string> = {
  general: "Extensions › General & Pills",
  pinned: "Extensions › Pinned & Shortcuts",
  profiles: "Extensions › Profiles",
  bridge: "Extensions › Native Shortcut Bridge",
};

const RAW_PROFILE_PICKER_ICONS: ReadonlyArray<{ id: ExtensionProfileIcon; label: string }> = [
  { id: "layers", label: "Layers" },
  { id: "code", label: "Code" },
  { id: "briefcase", label: "Work" },
  { id: "shield", label: "Shield" },
  { id: "sparkles", label: "Sparkles" },
  { id: "book", label: "Reading" },
  { id: "palette", label: "Design" },
  { id: "zap", label: "Performance" },
];

const PROFILE_PICKER_ICONS: ReadonlyArray<{ id: ExtensionProfileIcon; label: string }> =
  RAW_PROFILE_PICKER_ICONS.filter((item) => EXTENSION_PROFILE_ICONS.has(item.id));

function parseExtensionsHash(rawHash: string): ExtSubTabId | null {
  switch (rawHash) {
    case "extensions":
    case "extensions-general":
      return "general";
    case "extensions-pinned":
      return "pinned";
    case "extensions-profiles":
      return "profiles";
    case "extensions-bridge":
      return "bridge";
    default:
      return null;
  }
}

const SITE_MODE_OPTIONS: ReadonlyArray<readonly [Exclude<SiteRuleMode, "default">, string]> = [
  ["modifier-only", "Modifier + Hover"],
  ["disabled", "Disabled"],
  ["pinned", "Pinned Open"],
];

const SHADOW_LABELS: Record<Settings["shadowPreset"], string> = {
  none: "No Shadow",
  subtle: "Subtle Shadow",
  elevated: "Elevated Shadow",
  floating: "Floating Shadow",
  glow: "Accent Glow",
};

const LAYOUT_LABELS: Record<Settings["barLayout"], string> = {
  edge: "Edge",
  floating: "Floating",
};

const STYLE_LABELS: Record<Settings["visualStyle"], string> = {
  native: "Native",
  glass: "Glass",
  "high-contrast": "High-Contrast",
};

const DEPTH_STAGE_LABELS: Record<Settings["depth3d"], string> = {
  flat: "Flat",
  subtle: "Subtle 3D",
  sculpted: "Sculpted 3D",
};

const MOTION_STAGE_LABELS: Record<Settings["motionStyle"], string> = {
  spring: "Spring",
  smooth: "Smooth",
  crisp: "Crisp",
  off: "Motion Off",
};

const TEXTURE_STAGE_LABELS: Record<Settings["surfaceTexture"], string> = {
  smooth: "Smooth",
  "brushed-metal": "Brushed",
  anodized: "Anodized",
  carbon: "Carbon",
  linen: "Linen",
  lacquer: "Lacquer",
  "seasonal-spring": "Blossom",
  "seasonal-summer": "Solstice",
  "seasonal-fall": "Harvest",
  "seasonal-winter": "Glacier",
  "rain-glass": "Rain Glass",
  sunlit: "Sunlit",
};

type ThemeCategoryFilter = "all" | ThemePresetCategory;

const THEME_CATEGORY_LABELS: Record<ThemePresetCategory, string> = {
  metals: "Brushed Metals",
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

const THEME_CATEGORY_FILTER_ORDER: readonly ThemeCategoryFilter[] = [
  "all",
  "metals",
  "seasons",
  "dark",
  "daylight",
  "weather",
  "classic",
];

type ThemeGalleryViewMode = "families" | "editions";

const THEME_EDITION_TIER_LABELS: Record<ThemeEditionTier, string> = {
  "authentic-pure": "Authentic Pure",
  "sculpted-tactile": "Sculpted Tactile",
  "collector-atelier": "Collector Atelier",
};

const THEME_EDITION_MEDAL_LABELS: Record<1 | 2 | 3, string> = {
  1: "Gold",
  2: "Silver",
  3: "Bronze",
};

const LEGACY_CATEGORY_ORDER: readonly Exclude<ThemePresetCategory, "metals">[] = [
  "seasons",
  "dark",
  "daylight",
  "weather",
  "classic",
];

const BRUSHED_METAL_PRESETS: readonly BrowserThemePreset[] = [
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

const ALL_PBR_GALLERY_PRESETS: readonly BrowserThemePreset[] = (() => {
  const ordered: BrowserThemePreset[] = [];
  for (const primary of PRIMARY_THEME_PRESETS) {
    ordered.push(primary);
    if (primary.familyId && primary.pbrFinishId) {
      const family = UPGRADED_THEME_FAMILIES.get(primary.familyId);
      if (family) {
        ordered.push(family[1], family[2]);
      }
    }
  }
  return ordered;
})();

function formatThemePresetDisplayName(preset: BrowserThemePreset): string {
  if (preset.editionName && !preset.name.includes(preset.editionName)) {
    return `${preset.name} · ${preset.editionName}`;
  }
  return preset.name;
}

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
    parts.push("brushed metal", "brushed metals", "metal", "metallic", "alloy", p.metalFinishId);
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
    parts.push(p.editionName, "pbr", "procedural", "edition", "editions");
  }
  if (p.editionTier) {
    parts.push(p.editionTier, THEME_EDITION_TIER_LABELS[p.editionTier]);
  }
  if (p.editionRank) {
    parts.push(
      `edition ${p.editionRank}`,
      `edition #${p.editionRank}`,
      `ed ${p.editionRank}`,
      `ed #${p.editionRank}`,
      THEME_EDITION_MEDAL_LABELS[p.editionRank],
      "top 3",
      "jury editions",
    );
    if (p.editionRank === 1) {
      parts.push("3 editions");
    }
  }
  if (p.juryRank) {
    parts.push(
      "top 5",
      "top5",
      "grand jury",
      "jury",
      "jury pick",
      "winner",
      "podium",
      `#${p.juryRank}`,
    );
  }
  if (p.nonMetalJuryRank) {
    parts.push(
      "top 5",
      "top5",
      "grand jury",
      "jury",
      "jury pick",
      "winner",
      "podium",
      `#${p.nonMetalJuryRank}`,
    );
  }
  if (p.isLegacy) {
    parts.push("legacy", "pure css", "pure-css", "pre-pbr", "original", "minimalist");
  }
  const raw = parts.join(" ").toLowerCase();
  const folded = normalizeThemeSearchText(raw);
  return folded === raw ? raw : `${raw} ${folded}`;
}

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

const FALLBACK_PREVIEW_ITEMS: readonly BookmarkNode[] = [
  {
    id: "preview-gh",
    parentId: "preview",
    index: 0,
    title: "GitHub",
    url: "https://github.com/",
    type: "bookmark",
    hue: 222,
    monogram: "G",
  },
  {
    id: "preview-docs",
    parentId: "preview",
    index: 1,
    title: "Docs",
    url: "https://docs.google.com/",
    type: "bookmark",
    hue: 206,
    monogram: "D",
  },
  {
    id: "preview-work",
    parentId: "preview",
    index: 2,
    title: "Work",
    type: "folder",
    children: [
      {
        id: "preview-work-1",
        parentId: "preview-work",
        index: 0,
        title: "Design System",
        url: "https://figma.com/",
        type: "bookmark",
        hue: 278,
        monogram: "F",
      },
      {
        id: "preview-work-2",
        parentId: "preview-work",
        index: 1,
        title: "Linear Sprint Board",
        url: "https://linear.app/",
        type: "bookmark",
        hue: 238,
        monogram: "L",
      },
      {
        id: "preview-work-3",
        parentId: "preview-work",
        index: 2,
        title: "API Reference",
        url: "https://developer.mozilla.org/",
        type: "bookmark",
        hue: 162,
        monogram: "M",
      },
      {
        id: "preview-work-4",
        parentId: "preview-work",
        index: 3,
        title: "Release Notes",
        url: "https://github.com/releases",
        type: "bookmark",
        hue: 32,
        monogram: "R",
      },
    ],
  },
  {
    id: "preview-mail",
    parentId: "preview",
    index: 3,
    title: "Mail",
    url: "https://mail.google.com/",
    type: "bookmark",
    hue: 8,
    monogram: "M",
  },
  {
    id: "preview-cal",
    parentId: "preview",
    index: 4,
    title: "Calendar",
    url: "https://calendar.google.com/",
    type: "bookmark",
    hue: 145,
    monogram: "C",
  },
];

interface PreviewSampleExtension {
  id: string;
  name: string;
  shortName: string;
  monogram: string;
  hue: number;
  enabled: boolean;
  pinned: boolean;
  shortcut?: string;
}

const SAMPLE_PREVIEW_EXTENSIONS: readonly PreviewSampleExtension[] = [
  {
    id: "preview-ext-ublock",
    name: "uBlock Origin",
    shortName: "uBlock",
    monogram: "U",
    hue: 356,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+U",
  },
  {
    id: "preview-ext-bitwarden",
    name: "Bitwarden",
    shortName: "Bitwarden",
    monogram: "B",
    hue: 214,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+L",
  },
  {
    id: "preview-ext-react",
    name: "React DevTools",
    shortName: "React Dev",
    monogram: "R",
    hue: 192,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+R",
  },
  {
    id: "preview-ext-darkreader",
    name: "Dark Reader",
    shortName: "Dark Reader",
    monogram: "D",
    hue: 248,
    enabled: false,
    pinned: true,
    shortcut: "Alt+Shift+D",
  },
  {
    id: "preview-ext-json",
    name: "JSON Viewer",
    shortName: "JSON Viewer",
    monogram: "J",
    hue: 152,
    enabled: true,
    pinned: true,
  },
  {
    id: "preview-ext-colorzilla",
    name: "Color Picker",
    shortName: "Color",
    monogram: "C",
    hue: 32,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+C",
  },
  {
    id: "preview-ext-vimium",
    name: "Vimium",
    shortName: "Vimium",
    monogram: "V",
    hue: 128,
    enabled: true,
    pinned: true,
  },
  {
    id: "preview-ext-refined",
    name: "Refined GitHub",
    shortName: "GitHub+",
    monogram: "G",
    hue: 222,
    enabled: true,
    pinned: true,
  },
  {
    id: "preview-ext-obsidian",
    name: "Web Clipper",
    shortName: "Clipper",
    monogram: "W",
    hue: 274,
    enabled: true,
    pinned: true,
    shortcut: "Alt+Shift+W",
  },
  {
    id: "preview-ext-grammar",
    name: "LanguageTool",
    shortName: "Grammar",
    monogram: "L",
    hue: 200,
    enabled: false,
    pinned: true,
  },
  {
    id: "preview-ext-sponsor",
    name: "SponsorBlock",
    shortName: "Sponsor",
    monogram: "S",
    hue: 6,
    enabled: true,
    pinned: true,
  },
  {
    id: "preview-ext-translate",
    name: "Quick Translate",
    shortName: "Translate",
    monogram: "T",
    hue: 174,
    enabled: true,
    pinned: true,
  },
];

interface PreviewSampleProfile {
  id: string;
  name: string;
  enabledIds: readonly string[] | "all";
}

const SAMPLE_PREVIEW_PROFILES: readonly PreviewSampleProfile[] = [
  { id: "sample-all", name: "All On", enabledIds: "all" },
  {
    id: "sample-focus",
    name: "Focus",
    enabledIds: ["preview-ext-ublock", "preview-ext-bitwarden", "preview-ext-darkreader"],
  },
  {
    id: "sample-dev",
    name: "Dev",
    enabledIds: [
      "preview-ext-ublock",
      "preview-ext-bitwarden",
      "preview-ext-react",
      "preview-ext-json",
      "preview-ext-colorzilla",
      "preview-ext-refined",
    ],
  },
];

async function sendBg<T>(req: BgRequest): Promise<T> {
  const res = (await chrome.runtime.sendMessage(req)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!res?.ok) throw new Error(res && "error" in res ? res.error : "RPC error");
  return res.data;
}

function isTabId(raw: string): raw is TabId {
  return (TAB_ORDER as readonly string[]).includes(raw);
}

function selectPreviewItems(rawItems: BookmarkNode[]): BookmarkNode[] {
  const clean = rawItems.filter((item) => item.type !== "separator");
  if (clean.length === 0) return Array.from(FALLBACK_PREVIEW_ITEMS);

  const picked = clean.slice(0, 5);
  const hasFolder = picked.some((item) => item.type === "folder");
  if (!hasFolder) {
    const anyFolder = clean.find((item) => item.type === "folder");
    const fallbackFolder = FALLBACK_PREVIEW_ITEMS[2];
    const folderToInclude = anyFolder ?? fallbackFolder;
    if (folderToInclude) {
      if (picked.length >= 5) {
        picked[2] = folderToInclude;
      } else {
        picked.splice(Math.min(2, picked.length), 0, folderToInclude);
      }
    }
  }
  return picked;
}

function createPreviewFavicon(node: BookmarkNode): HTMLElement {
  const wrap = el("span", { className: "hb-item-icon" });
  wrap.appendChild(createMonogramIcon(node.monogram || node.title || "•", node.hue ?? 215, 16));

  if (node.faviconData && typeof createImageBitmap === "function") {
    void (async () => {
      try {
        const bin = atob(node.faviconData ?? "");
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        if (!wrap.isConnected || bmp.width === 0) {
          bmp.close();
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 48;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(bmp, 0, 0, 48, 48);
          clearNode(wrap);
          wrap.appendChild(canvas);
        }
        bmp.close();
      } catch {
        // Keep monogram fallback cleanly
      }
    })();
  }
  return wrap;
}

function makeFolderSvg(size = 15, style: FolderIconStyle = "chrome"): SVGSVGElement {
  return svgIcon(folderIconShapes(style), size);
}

function makeChevronDownSvg(size = 14): SVGSVGElement {
  return svgIcon([{ tag: "polyline", attrs: { points: "6 9 12 15 18 9" } }], size);
}

function makeMotionCurveSvg(style: Settings["motionStyle"]): SVGSVGElement {
  const path =
    style === "spring"
      ? "M 8 30 C 20 30, 26 4, 46 6 C 58 7, 64 10, 76 10"
      : style === "smooth"
        ? "M 8 30 C 26 30, 42 10, 76 10"
        : style === "crisp"
          ? "M 8 30 C 16 14, 24 10, 76 10"
          : "M 8 30 L 42 30 L 42 10 L 76 10";
  return svgIcon(
    [
      {
        tag: "line",
        attrs: {
          x1: "8",
          y1: "30",
          x2: "76",
          y2: "30",
          stroke: "currentColor",
          "stroke-opacity": "0.18",
          "stroke-width": "1",
        },
      },
      {
        tag: "line",
        attrs: {
          x1: "8",
          y1: "10",
          x2: "76",
          y2: "10",
          stroke: "currentColor",
          "stroke-opacity": "0.18",
          "stroke-width": "1",
          "stroke-dasharray": "2 3",
        },
      },
      {
        attrs: {
          d: path,
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2.2",
        },
      },
    ],
    84,
    "0 0 84 36",
    "motion-curve-svg",
  );
}

function makeBookmarkSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
        },
      },
    ],
    size,
  );
}

function makeSearchSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
      { tag: "line", attrs: { x1: "20", y1: "20", x2: "16.65", y2: "16.65" } },
    ],
    size,
  );
}

function makePlusSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "12", y1: "5", x2: "12", y2: "19" } },
      { tag: "line", attrs: { x1: "5", y1: "12", x2: "19", y2: "12" } },
    ],
    size,
  );
}

function makePinOutlineSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z",
        },
      },
    ],
    size,
  );
}

function makePinFilledSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z",
          fill: "currentColor",
        },
      },
    ],
    size,
  );
}

function makeSettingsSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
      {
        attrs: {
          d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
        },
      },
    ],
    size,
  );
}

function makePuzzleSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M9 6a2 2 0 1 1 4 0h4a1 1 0 0 1 1 1v4a2 2 0 1 1 0 4v4a1 1 0 0 1-1 1h-4a2 2 0 1 0-4 0H5a1 1 0 0 1-1-1v-4a2 2 0 1 0 0-4V7a1 1 0 0 1 1-1h4Z",
        },
      },
    ],
    size,
  );
}

function makeCheckSvg(size = 12): SVGSVGElement {
  return svgIcon([{ tag: "polyline", attrs: { points: "20 6 9 17 4 12" } }], size);
}

function makeThemeEffectIconSvg(primitive: ThemeEffectPrimitive, size = 16): SVGSVGElement {
  switch (primitive) {
    case "snowflakes":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 2v20M4.93 6.5l14.14 11M19.07 6.5L4.93 17.5M12 5.5l-2-2M12 5.5l2-2M12 18.5l-2 2M12 18.5l2 2",
            },
          },
        ],
        size,
      );
    case "frost":
      return svgIcon(
        [
          {
            attrs: {
              d: "M3 3h10M3 3v10M3 3l12 12M7 7l5-1M7 7l-1 5M12 12l4-1M12 12l-1 4",
            },
          },
        ],
        size,
      );
    case "aurora":
      return svgIcon(
        [
          { attrs: { d: "M3 16c3-7 6-10 9-5s6 2 9-5" } },
          { attrs: { d: "M4 20c3-5 6-7 8-3s6 1 8-4" } },
        ],
        size,
      );
    case "icicles":
      return svgIcon(
        [{ attrs: { d: "M2 4h20M5 4l2 10 2-10M11 4l2.5 14L16 4M18 4l1.5 8L21 4" } }],
        size,
      );
    case "snowdrift":
      return svgIcon(
        [
          { attrs: { d: "M2 17c3-4 7-4 10-1s7 3 10-1" } },
          { attrs: { d: "M4 20h16" } },
          { tag: "circle", attrs: { cx: "7", cy: "9", r: "1" } },
          { tag: "circle", attrs: { cx: "15", cy: "7", r: "1" } },
        ],
        size,
      );
    case "petals":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 3c4 3.5 5.5 8 3.5 13-1 2.4-2.5 3.5-3.5 2-1 1.5-2.5.4-3.5-2C6.5 11 8 6.5 12 3z",
            },
          },
          { attrs: { d: "M12 7v9" } },
        ],
        size,
      );
    case "dew":
    case "rain-droplets":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 2.8C15.5 8 18 11.4 18 14.5a6 6 0 0 1-12 0c0-3.1 2.5-6.5 6-11.7z",
            },
          },
          { attrs: { d: "M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" } },
        ],
        size,
      );
    case "sunbeams":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "6", cy: "6", r: "2.5" } },
          { attrs: { d: "M11 5l9 4M10 10l9 8M5 11l4 9" } },
        ],
        size,
      );
    case "pollen":
    case "fireflies":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "7", cy: "9", r: "2.2" } },
          { tag: "circle", attrs: { cx: "16.5", cy: "7.5", r: "1.6" } },
          { tag: "circle", attrs: { cx: "14", cy: "16", r: "2.4" } },
          { tag: "circle", attrs: { cx: "6.5", cy: "17.5", r: "1.2" } },
        ],
        size,
      );
    case "breeze":
      return svgIcon(
        [
          { attrs: { d: "M3 9h12.5a2.5 2.5 0 1 0-2.5-2.5" } },
          { attrs: { d: "M3 14h15a2.5 2.5 0 1 1-2.5 2.5" } },
          { attrs: { d: "M5 18h6" } },
        ],
        size,
      );
    case "caustics":
      return svgIcon(
        [
          { attrs: { d: "M3 9c2.5-2.5 5.5-2.5 8 0s5.5 2.5 10 0" } },
          { attrs: { d: "M3 15c2.5-2.5 5.5-2.5 8 0s5.5 2.5 10 0" } },
        ],
        size,
      );
    case "shimmer":
      return svgIcon(
        [
          { attrs: { d: "M12 3v3M12 18v3M4.9 6.9l2.1 2.1M17 15l2.1 2.1M3 12h3M18 12h3" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
        ],
        size,
      );
    case "leaves":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 2.5l2 5.2 4.8-1.2-2.8 4.4 4 2.2-4.6 1.6 1 3.3-3.6-1.4V21h-1.6v-4.4L7.6 18l1-3.3L4 13.1l4-2.2-2.8-4.4 4.8 1.2z",
            },
          },
        ],
        size,
      );
    case "embers":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 3c2.8 3.6 5 6.4 5 10a5 5 0 0 1-10 0c0-2.3 1.1-4.3 2.5-6.2.4 1.6 1.3 2.4 2.5 2.4.4-2 .2-4.1 0-6.2z",
            },
          },
        ],
        size,
      );
    case "bokeh":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "9", cy: "10", r: "4.5" } },
          { tag: "circle", attrs: { cx: "15.5", cy: "14.5", r: "3.5" } },
          { tag: "circle", attrs: { cx: "16.5", cy: "7", r: "1.8" } },
        ],
        size,
      );
    case "metal-sheen":
      return svgIcon(
        [{ attrs: { d: "M3 7h18M3 12h18M3 17h18" } }, { attrs: { d: "M8 4l5 16M14 4l3 10" } }],
        size,
      );
    case "chamfer":
      return svgIcon(
        [{ attrs: { d: "M3 7l3-3h12l3 3v10l-3 3H6l-3-3z" } }, { attrs: { d: "M6 7h12" } }],
        size,
      );
    case "sparks":
      return svgIcon(
        [
          { attrs: { d: "M12 3l1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4z" } },
          { attrs: { d: "M18.5 16l.6 2 2 .6-2 .6-.6 2-.6-2-2-.6 2-.6z" } },
        ],
        size,
      );
    case "vignette":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "3", y: "5", width: "18", height: "14", rx: "3" } },
          { tag: "rect", attrs: { x: "6.5", y: "8.5", width: "11", height: "7", rx: "3.5" } },
        ],
        size,
      );
    case "starfield":
      return svgIcon(
        [
          { attrs: { d: "M9 4l1 3.2L13.2 8 10 9l-1 3.2L8 9 4.8 8 8 7.2z" } },
          { tag: "circle", attrs: { cx: "17.5", cy: "6.5", r: "1.2" } },
          { tag: "circle", attrs: { cx: "16", cy: "16.5", r: "1.5" } },
          { tag: "circle", attrs: { cx: "7", cy: "17", r: "1" } },
        ],
        size,
      );
    case "edge-halo":
      return svgIcon(
        [{ attrs: { d: "M3 6h18" } }, { attrs: { d: "M5 10h14" } }, { attrs: { d: "M8 14h8" } }],
        size,
      );
    case "nebula":
      return svgIcon(
        [
          { attrs: { d: "M5 15a4 4 0 0 1 1-7.8 5 5 0 0 1 9.6-1.2A3.8 3.8 0 0 1 19 13.5" } },
          { attrs: { d: "M6 18c3-2 9-2 12 0" } },
        ],
        size,
      );
    case "meteors":
      return svgIcon(
        [
          { attrs: { d: "M4 6l12 8M8 4l11 7M5 13l8 5" } },
          { tag: "circle", attrs: { cx: "18", cy: "15", r: "1.6" } },
        ],
        size,
      );
    case "micro-grid":
      return svgIcon([{ attrs: { d: "M4 8h16M4 16h16M8 4v16M16 4v16" } }], size);
    case "kintsugi":
      return svgIcon(
        [{ attrs: { d: "M2 15l5-4 4 3 5-7 6 4" } }, { attrs: { d: "M11 14l2 5M16 7l1-4" } }],
        size,
      );
    case "goldleaf":
      return svgIcon(
        [
          {
            attrs: {
              d: "M8 4l3 3-3 3-3-3zM16 7l2.5 2.5L16 12l-2.5-2.5zM11 14l2.5 2.5L11 19l-2.5-2.5z",
            },
          },
        ],
        size,
      );
    case "ripples":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "2.5" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "6" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9.5" } },
        ],
        size,
      );
    case "rain-streaks":
      return svgIcon(
        [{ attrs: { d: "M7 4l-3 8M13 4l-3 9M19 5l-3 8M9 14l-2 6M15 15l-2 5" } }],
        size,
      );
    case "lightning":
      return svgIcon([{ attrs: { d: "M13 2L5.5 13H12l-1 9 7.5-11H12z" } }], size);
    case "clouds":
      return svgIcon(
        [
          {
            attrs: {
              d: "M7 18h10.5a3.5 3.5 0 0 0 .5-6.95A5 5 0 0 0 8.3 9.2 3.8 3.8 0 0 0 7 18z",
            },
          },
        ],
        size,
      );
    case "sparkles":
      return svgIcon(
        [
          { attrs: { d: "M12 2.5L13.8 8.7 20 10.5l-6.2 1.8L12 18.5l-1.8-6.2L4 10.5l6.2-1.8z" } },
          { attrs: { d: "M18.5 3.5v3M17 5h3" } },
        ],
        size,
      );
    case "crackle":
      return svgIcon([{ attrs: { d: "M4 3l5 7-3 5 4 6M15 3l-2 6 5 4-2 8M9 10l4-1" } }], size);
    case "parchment":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "4", y: "3", width: "16", height: "18", rx: "2" } },
          { attrs: { d: "M8 8h8M8 12h8M8 16h5" } },
        ],
        size,
      );
    case "mist":
      return svgIcon([{ attrs: { d: "M3 9h14M6 13h15M4 17h12" } }], size);
  }
}

function makeStarSvg(filled: boolean, size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        tag: "polygon",
        attrs: {
          points:
            "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2",
          fill: filled ? "currentColor" : "none",
        },
      },
    ],
    size,
  );
}

function makeArrowUpSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "12", y1: "19", x2: "12", y2: "5" } },
      { tag: "polyline", attrs: { points: "5 12 12 5 19 12" } },
    ],
    size,
  );
}

function makeArrowDownSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "12", y1: "5", x2: "12", y2: "19" } },
      { tag: "polyline", attrs: { points: "19 12 12 19 5 12" } },
    ],
    size,
  );
}

function makeCloseSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "18", y1: "6", x2: "6", y2: "18" } },
      { tag: "line", attrs: { x1: "6", y1: "6", x2: "18", y2: "18" } },
    ],
    size,
  );
}

function makeExternalLinkSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      { attrs: { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" } },
      { tag: "polyline", attrs: { points: "15 3 21 3 21 9" } },
      { tag: "line", attrs: { x1: "10", y1: "14", x2: "21", y2: "3" } },
    ],
    size,
  );
}

function makeRefreshSvg(size = 13): SVGSVGElement {
  return svgIcon(
    [
      { tag: "polyline", attrs: { points: "23 4 23 10 17 10" } },
      { tag: "polyline", attrs: { points: "1 20 1 14 7 14" } },
      {
        attrs: {
          d: "M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15",
        },
      },
    ],
    size,
  );
}

function formatSyncedTimestamp(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return "Synced just now";
  if (Date.now() - ts < 60_000) return "Synced just now";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `Synced ${hh}:${mm}`;
}

function makeCopySvg(size = 13): SVGSVGElement {
  return svgIcon(
    [
      { tag: "rect", attrs: { x: "9", y: "9", width: "13", height: "13", rx: "2" } },
      { attrs: { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" } },
    ],
    size,
  );
}

function makeProfileIconSvg(icon: ExtensionProfileIcon, size = 14): SVGSVGElement {
  switch (icon) {
    case "code":
      return svgIcon(
        [
          { tag: "polyline", attrs: { points: "16 18 22 12 16 6" } },
          { tag: "polyline", attrs: { points: "8 6 2 12 8 18" } },
        ],
        size,
      );
    case "briefcase":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "2", y: "7", width: "20", height: "14", rx: "2" } },
          { attrs: { d: "M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" } },
        ],
        size,
      );
    case "shield":
      return svgIcon([{ attrs: { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" } }], size);
    case "sparkles":
      return svgIcon(
        [
          { attrs: { d: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" } },
          { attrs: { d: "M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" } },
        ],
        size,
      );
    case "book":
      return svgIcon(
        [
          { attrs: { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" } },
          { attrs: { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" } },
        ],
        size,
      );
    case "palette":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
          { tag: "circle", attrs: { cx: "9", cy: "10", r: "1" } },
          { tag: "circle", attrs: { cx: "15", cy: "10", r: "1" } },
          { tag: "circle", attrs: { cx: "12", cy: "15", r: "1" } },
        ],
        size,
      );
    case "zap":
      return svgIcon([{ attrs: { d: "M13 2L3 14h9l-1 8 10-12h-9l1-8z" } }], size);
    case "gamepad":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "2", y: "6", width: "20", height: "12", rx: "4" } },
          { tag: "line", attrs: { x1: "6", y1: "12", x2: "10", y2: "12" } },
          { tag: "line", attrs: { x1: "8", y1: "10", x2: "8", y2: "14" } },
          { tag: "circle", attrs: { cx: "16", cy: "11", r: "1" } },
          { tag: "circle", attrs: { cx: "18", cy: "13", r: "1" } },
        ],
        size,
      );
    case "globe":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
          { tag: "line", attrs: { x1: "3", y1: "12", x2: "21", y2: "12" } },
          { attrs: { d: "M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" } },
        ],
        size,
      );
    case "wrench":
      return svgIcon(
        [
          {
            attrs: {
              d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
            },
          },
        ],
        size,
      );
    case "focus":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "8" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
        ],
        size,
      );
    default:
      return svgIcon(
        [
          { tag: "polygon", attrs: { points: "12 2 2 7 12 12 22 7 12 2" } },
          { tag: "polyline", attrs: { points: "2 17 12 22 22 17" } },
          { tag: "polyline", attrs: { points: "2 12 12 17 22 12" } },
        ],
        size,
      );
  }
}

function createExtensionIconNode(
  ext: Pick<InstalledExtensionInfo, "name" | "monogram" | "hue" | "iconBase64">,
  size = 20,
  className = "ext-icon-box",
): HTMLElement {
  const wrap = el("span", { className, attrs: { "aria-hidden": "true" } });
  wrap.appendChild(createMonogramIcon(ext.monogram || ext.name || "•", ext.hue ?? 215, size));
  const b64 = ext.iconBase64;
  if (b64 && typeof createImageBitmap === "function") {
    void (async () => {
      try {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        if (!wrap.isConnected || bmp.width === 0) {
          bmp.close();
          return;
        }
        const px = Math.max(32, size * 2);
        const canvas = document.createElement("canvas");
        canvas.width = px;
        canvas.height = px;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(bmp, 0, 0, px, px);
          clearNode(wrap);
          wrap.appendChild(canvas);
        }
        bmp.close();
      } catch {
        // Keep monogram fallback cleanly
      }
    })();
  }
  return wrap;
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

interface SearchableRow {
  panelId: TabId;
  cardEl: HTMLElement;
  rowEl: HTMLElement;
  labelEl: HTMLElement;
  originalLabel: string;
  descEl: HTMLElement | null;
  originalDesc: string;
  keywords: string;
  extSubPanel?: ExtSubTabId;
}

interface SearchableCardMeta {
  panelId: TabId;
  cardEl: HTMLElement;
  staticKeywords: string;
}

interface LivePreviewController {
  cardEl: HTMLElement;
  update: (s: Settings) => void;
  replayReveal: (s: Settings) => void;
  setExtensionsState: (state: ExtensionsStatePayload | null) => void;
  setItems: (items: BookmarkNode[]) => void;
  flashTooltip: (s: Settings) => void;
  toggleFolderMenu: () => void;
}

function createLivePreview(
  initialItems: BookmarkNode[],
  getPrefersDark: () => boolean,
  getReducedMotion: () => boolean,
  getCurrentSettings: () => Settings,
  getBrowserTheme: () => BrowserThemeColors | null,
  isRecordingShortcut: () => boolean,
): LivePreviewController {
  let backdrop: PreviewBackdrop = getPrefersDark() ? "dark" : "light";
  let collapsed = false;
  let previewPinned = false;
  let menuPinned = false;
  let ctxPinned = false;
  let extPinned = false;
  let extHoverCloseTimer: number | null = null;
  let openMenuKind: "none" | "folder" | "context" | "extensions" = "none";
  const previewExtensions: PreviewSampleExtension[] = SAMPLE_PREVIEW_EXTENSIONS.map((ext) => ({
    ...ext,
  }));
  let liveExtState: ExtensionsStatePayload | null = null;
  let activeSampleProfileId: string | null = "sample-dev";
  let lastPinnedClusterKey = "";
  const previewPlatform = detectShortcutPlatform();
  let openFolderId: string | null = null;
  let openFolderAnchor: HTMLButtonElement | null = null;
  let contextMenuX: number | null = null;
  let contextMenuAnchorRight = false;
  let revealRaf1: number | null = null;
  let revealRaf2: number | null = null;
  let activePillItem: HTMLElement | null = null;
  let pillSnapRaf: number | null = null;
  let sheenRaf: number | null = null;
  let lastSheenX = 0;
  let lastSheenY = 0;

  const summaryEl = el("span", {
    className: "preview-summary",
    text: "Live Preview · Edge · Native · Elevated Shadow",
  });

  const stageTagEl = el("span", {
    className: "preview-stage-tag",
    text: "Subtle 3D · Spring",
  });

  const browserBar = el(
    "div",
    { className: "preview-browser-bar", attrs: { "aria-hidden": "true" } },
    el(
      "div",
      { className: "preview-win-dots" },
      el("span", { className: "preview-win-dot" }),
      el("span", { className: "preview-win-dot" }),
      el("span", { className: "preview-win-dot" }),
    ),
    el("div", { className: "preview-omnibox", text: "hoverbar.app" }),
    stageTagEl,
  );

  const stageWrap = el("div", {
    className: "preview-stage-wrap",
    id: "hb-preview-stage",
    dataset: { backdrop },
  });

  // Rich faux webpage header + cards underneath the live Shadow DOM bar
  const fauxBackdrop = el(
    "div",
    { className: "preview-backdrop", attrs: { "aria-hidden": "true" } },
    el(
      "div",
      { className: "faux-nav" },
      el("span", { className: "faux-logo" }),
      el(
        "div",
        { className: "faux-nav-links" },
        el("span", { className: "faux-pill" }),
        el("span", { className: "faux-pill" }),
        el("span", { className: "faux-pill" }),
      ),
    ),
    el(
      "div",
      { className: "faux-cards" },
      el(
        "div",
        { className: "faux-card" },
        el("span", { className: "faux-line" }),
        el("span", { className: "faux-line-short" }),
      ),
      el(
        "div",
        { className: "faux-card" },
        el("span", { className: "faux-line" }),
        el("span", { className: "faux-line-short" }),
      ),
      el(
        "div",
        { className: "faux-card" },
        el("span", { className: "faux-line" }),
        el("span", { className: "faux-line-short" }),
      ),
    ),
  );

  const shadowHost = el("div", { className: "preview-shadow-host" });
  const previewViewport = el("div", { className: "preview-viewport" }, fauxBackdrop, shadowHost);
  stageWrap.appendChild(browserBar);
  stageWrap.appendChild(previewViewport);

  const shadow = shadowHost.attachShadow({ mode: "open" });
  const baseSheet = new CSSStyleSheet();
  baseSheet.replaceSync(HOVER_BAR_CSS);
  const previewSheet = new CSSStyleSheet();
  previewSheet.replaceSync(PREVIEW_LAYOUT_CSS);
  shadow.adoptedStyleSheets = [baseSheet, previewSheet];

  const previewRoot = el("div", {
    className: "hb-root",
    dataset: {
      preview: "true",
      theme: "light",
      layout: "edge",
      style: "native",
      shadow: "elevated",
      depth: "subtle",
      motionStyle: "spring",
      motion: "on",
      barBorder: "subtle",
    },
  });

  const microHandle = el("button", {
    className: "hb-micro-handle",
    type: "button",
    title: "Micro-Grip Handle preview",
    attrs: { "aria-label": "Preview micro-grip handle" },
  });

  const workspaceBtn = el(
    "button",
    {
      className: "hb-workspace-btn",
      type: "button",
      attrs: { "aria-label": "Preview workspace switcher" },
    },
    el("span", { text: "Bar" }),
    svgIcon([{ tag: "polyline", attrs: { points: "6 9 12 15 18 9" } }], 11),
  );

  const hoverPill = el("span", {
    className: "hb-hover-pill",
    dataset: { visible: "false" },
    attrs: { "aria-hidden": "true" },
  });

  const itemsTrack = el(
    "div",
    { className: "hb-items", dataset: { pillReady: "true" } },
    hoverPill,
  );

  const extensionsBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Extensions",
      attrs: {
        "aria-label": "Preview extensions button",
        "aria-haspopup": "menu",
        "aria-expanded": "false",
      },
    },
    makePuzzleSvg(14),
  );

  const searchBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Search bookmarks (/)",
      attrs: { "aria-label": "Preview inline search" },
    },
    makeSearchSvg(14),
  );

  const quickBookmarkBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Quick bookmark (+)",
      attrs: { "aria-label": "Preview quick bookmark" },
    },
    makePlusSvg(14),
  );

  const pinOutlineSvg = makePinOutlineSvg(14);
  const pinFilledSvg = makePinFilledSvg(14);

  const pinBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Click to preview Pinned state",
      attrs: { "aria-label": "Toggle preview pin state", "aria-pressed": "false" },
    },
    pinOutlineSvg,
  );

  const settingsBtn = el(
    "button",
    {
      className: "hb-icon-btn",
      type: "button",
      title: "Hover Bar Settings",
      attrs: { "aria-label": "Preview settings button" },
    },
    makeSettingsSvg(14),
  );

  const pinnedExtCluster = el("div", {
    className: "hb-pinned-ext-cluster",
    attrs: { role: "group", "aria-label": "Preview pinned extensions" },
  });

  const actionsCluster = el(
    "div",
    { className: "hb-actions" },
    extensionsBtn,
    searchBtn,
    quickBookmarkBtn,
    pinBtn,
    settingsBtn,
  );
  const previewMetalCanvas = el("canvas", {
    className: "hb-metal-canvas",
    attrs: { "aria-hidden": "true", hidden: "" },
  });
  const previewFxStage = el("div", {
    className: "hb-fx-stage",
    attrs: { "aria-hidden": "true" },
  });
  const barSheen = el("span", {
    className: "hb-bar-sheen",
    attrs: { "aria-hidden": "true" },
  });
  const gripStrip = el("div", { className: "hb-grip-strip", attrs: { "aria-hidden": "true" } });

  const barEl = el(
    "div",
    {
      className: "hb-bar",
      dataset: { open: "true", pinned: "false" },
      attrs: { role: "toolbar", "aria-label": "Live Hover Bar preview" },
    },
    previewMetalCanvas,
    previewFxStage,
    barSheen,
    workspaceBtn,
    itemsTrack,
    pinnedExtCluster,
    actionsCluster,
    gripStrip,
  );

  const dropdownMenu = el("div", {
    className: "hb-menu",
    attrs: { role: "menu", "aria-label": "Preview folder menu", hidden: "" },
  });

  const tooltipTitleEl = el("span", { className: "hb-tooltip-title" });
  const tooltipKbdEl = el("kbd", {
    className: "hb-kbd hb-kbd-sm",
    attrs: { hidden: "" },
  });
  const tooltipSubEl = el("span", {
    className: "hb-tooltip-sub",
    attrs: { hidden: "" },
  });
  const previewTooltipEl = el(
    "div",
    {
      id: "hb-preview-tooltip",
      className: "hb-tooltip",
      dataset: { kind: "bookmark", placement: "bottom" },
      attrs: { role: "tooltip", hidden: "" },
    },
    el("div", { className: "hb-tooltip-head" }, tooltipTitleEl, tooltipKbdEl),
    tooltipSubEl,
  );

  const clipWrap = el(
    "div",
    { className: "hb-preview-clip" },
    microHandle,
    barEl,
    dropdownMenu,
    previewTooltipEl,
  );
  previewRoot.appendChild(clipWrap);
  shadow.appendChild(previewRoot);

  // Interactive Chrome-native Shadow DOM tooltip inside Sticky Live Preview
  const TOOLTIP_COLD_DELAY_MS = 400;
  const TOOLTIP_WARM_DELAY_MS = 50;
  const TOOLTIP_WARM_WINDOW_MS = 300;
  const TOOLTIP_FLASH_MS = 2800;

  interface PreviewTooltipTarget {
    anchor: HTMLElement;
    kind: "bookmark" | "folder" | "extension";
    title: string;
    url?: string;
    subtitle?: string;
    shortcutBadge?: string;
    placement?: "bottom" | "side";
  }

  let tooltipShowTimer: number | null = null;
  let tooltipFlashTimer: number | null = null;
  let lastTooltipHideAt = 0;
  let activeTooltipTarget: PreviewTooltipTarget | null = null;
  let tooltipDescribedEl: HTMLElement | null = null;
  let tooltipIsFlashing = false;
  let firstBookmarkTooltipTarget: PreviewTooltipTarget | null = null;
  let firstItemTooltipTarget: PreviewTooltipTarget | null = null;

  const clearTooltipTimers = () => {
    if (tooltipShowTimer !== null) {
      window.clearTimeout(tooltipShowTimer);
      tooltipShowTimer = null;
    }
    if (tooltipFlashTimer !== null) {
      window.clearTimeout(tooltipFlashTimer);
      tooltipFlashTimer = null;
    }
  };

  const clearTooltipDescribedBy = () => {
    if (tooltipDescribedEl) {
      if (tooltipDescribedEl.getAttribute("aria-describedby") === "hb-preview-tooltip") {
        tooltipDescribedEl.removeAttribute("aria-describedby");
      }
      tooltipDescribedEl = null;
    }
  };

  const hidePreviewTooltip = (recordWarm = true) => {
    clearTooltipTimers();
    if (!previewTooltipEl.hidden && recordWarm) {
      lastTooltipHideAt = performance.now();
    }
    previewTooltipEl.hidden = true;
    activeTooltipTarget = null;
    tooltipIsFlashing = false;
    clearTooltipDescribedBy();
  };

  const renderPreviewTooltip = (target: PreviewTooltipTarget, s: Settings) => {
    if (s.tooltipMode === "off" || collapsed || !target.anchor.isConnected) {
      hidePreviewTooltip(false);
      return;
    }
    previewTooltipEl.dataset.kind = target.kind;
    tooltipTitleEl.textContent = target.title;

    if (target.shortcutBadge) {
      tooltipKbdEl.textContent = target.shortcutBadge;
      tooltipKbdEl.hidden = false;
    } else {
      tooltipKbdEl.textContent = "";
      tooltipKbdEl.hidden = true;
    }

    let subText = "";
    if (s.tooltipMode === "title-and-url") {
      if (target.url) {
        subText = formatTooltipUrl(target.url);
      } else if (target.subtitle) {
        subText = target.subtitle;
      }
    }
    if (subText) {
      tooltipSubEl.textContent = subText;
      tooltipSubEl.hidden = false;
    } else {
      tooltipSubEl.textContent = "";
      tooltipSubEl.hidden = true;
    }

    clearTooltipDescribedBy();
    target.anchor.setAttribute("aria-describedby", "hb-preview-tooltip");
    tooltipDescribedEl = target.anchor;

    previewTooltipEl.hidden = false;

    const clipRect = clipWrap.getBoundingClientRect();
    const anchorRect = target.anchor.getBoundingClientRect();
    const tipW = previewTooltipEl.offsetWidth || 180;
    const tipH = previewTooltipEl.offsetHeight || 36;
    const maxLeft = Math.max(8, clipRect.width - tipW - 8);

    if (target.placement === "side") {
      const rightX = anchorRect.right - clipRect.left + 8;
      let left: number;
      let placement: "right" | "left" = "right";
      if (rightX + tipW <= clipRect.width - 8) {
        left = Math.round(rightX);
      } else {
        const leftX = anchorRect.left - clipRect.left - tipW - 8;
        left = Math.max(8, Math.min(Math.round(leftX), maxLeft));
        placement = "left";
      }
      const top = Math.max(
        4,
        Math.round(anchorRect.top - clipRect.top + (anchorRect.height - tipH) / 2),
      );
      previewTooltipEl.dataset.placement = placement;
      previewTooltipEl.style.setProperty("--hb-tip-x", `${left}px`);
      previewTooltipEl.style.setProperty("--hb-tip-y", `${top}px`);
    } else {
      const desiredLeft = anchorRect.left - clipRect.left + (anchorRect.width - tipW) / 2;
      const left = Math.max(8, Math.min(Math.round(desiredLeft), maxLeft));
      const top = Math.round(anchorRect.bottom - clipRect.top + 6);
      previewTooltipEl.dataset.placement = "bottom";
      previewTooltipEl.style.setProperty("--hb-tip-x", `${left}px`);
      previewTooltipEl.style.setProperty("--hb-tip-y", `${top}px`);
    }
  };

  const schedulePreviewTooltip = (target: PreviewTooltipTarget, immediate = false) => {
    clearTooltipTimers();
    tooltipIsFlashing = false;
    const cur = getCurrentSettings();
    if (cur.tooltipMode === "off" || collapsed) {
      hidePreviewTooltip(false);
      return;
    }
    if (immediate) {
      activeTooltipTarget = target;
      renderPreviewTooltip(target, cur);
      return;
    }
    const isWarm =
      !previewTooltipEl.hidden || performance.now() - lastTooltipHideAt <= TOOLTIP_WARM_WINDOW_MS;
    const coldDelay = Number.isFinite(cur.tooltipDelayMs)
      ? cur.tooltipDelayMs
      : TOOLTIP_COLD_DELAY_MS;
    const delay = isWarm ? TOOLTIP_WARM_DELAY_MS : coldDelay;
    tooltipShowTimer = window.setTimeout(() => {
      tooltipShowTimer = null;
      activeTooltipTarget = target;
      renderPreviewTooltip(target, getCurrentSettings());
    }, delay);
  };

  const bindPreviewTooltip = (elBtn: HTMLElement, target: PreviewTooltipTarget) => {
    elBtn.addEventListener("pointerenter", (ev) => {
      if (ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
      schedulePreviewTooltip(target, false);
    });
    elBtn.addEventListener("pointerleave", () => {
      if (activeTooltipTarget?.anchor === elBtn || tooltipShowTimer !== null) {
        hidePreviewTooltip(true);
      }
    });
    elBtn.addEventListener("focus", () => {
      if (elBtn.matches(":focus-visible")) {
        schedulePreviewTooltip(target, true);
      }
    });
    elBtn.addEventListener("blur", () => {
      if (activeTooltipTarget?.anchor === elBtn) {
        hidePreviewTooltip(false);
      }
    });
    elBtn.addEventListener("pointerdown", () => {
      hidePreviewTooltip(false);
    });
    elBtn.addEventListener("click", () => {
      hidePreviewTooltip(false);
    });
  };

  // Interactive sliding hover pill inside preview itemsTrack
  const canUseHoverPill = (s: Settings): boolean =>
    !getReducedMotion() &&
    s.motionStyle !== "off" &&
    s.animationMs > 0 &&
    s.visualStyle !== "high-contrast";

  const clearHoverPill = () => {
    if (pillSnapRaf !== null) {
      cancelAnimationFrame(pillSnapRaf);
      pillSnapRaf = null;
    }
    activePillItem = null;
    hoverPill.dataset.visible = "false";
    hoverPill.style.setProperty("--hb-pill-x", "0px");
    hoverPill.style.setProperty("--hb-pill-y", "0px");
    hoverPill.style.setProperty("--hb-pill-w", "0px");
    hoverPill.style.setProperty("--hb-pill-h", "0px");
    delete hoverPill.dataset.snap;
    delete hoverPill.dataset.pressed;
  };

  const syncHoverPillToItem = (item: HTMLElement, forceSnap = false) => {
    if (!canUseHoverPill(getCurrentSettings())) {
      clearHoverPill();
      return;
    }
    const x = item.offsetLeft;
    const y = item.offsetTop;
    const w = item.offsetWidth;
    const h = item.offsetHeight;
    if (w <= 0 || h <= 0) return;
    if (pillSnapRaf !== null) {
      cancelAnimationFrame(pillSnapRaf);
      pillSnapRaf = null;
    }
    const wasHidden = hoverPill.dataset.visible !== "true";
    if (wasHidden || forceSnap) {
      hoverPill.dataset.snap = "true";
    } else {
      delete hoverPill.dataset.snap;
    }
    hoverPill.style.setProperty("--hb-pill-x", `${x}px`);
    hoverPill.style.setProperty("--hb-pill-y", `${y}px`);
    hoverPill.style.setProperty("--hb-pill-w", `${w}px`);
    hoverPill.style.setProperty("--hb-pill-h", `${h}px`);
    hoverPill.dataset.visible = "true";
    activePillItem = item;
    if (wasHidden || forceSnap) {
      pillSnapRaf = requestAnimationFrame(() => {
        pillSnapRaf = requestAnimationFrame(() => {
          pillSnapRaf = null;
          delete hoverPill.dataset.snap;
        });
      });
    }
  };

  const handleTrackItemTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const item = target.closest<HTMLElement>(".hb-item");
    if (item && itemsTrack.contains(item)) {
      syncHoverPillToItem(item);
    }
  };

  itemsTrack.addEventListener("pointerover", (ev) => handleTrackItemTarget(ev.target));
  itemsTrack.addEventListener("focusin", (ev) => handleTrackItemTarget(ev.target));
  itemsTrack.addEventListener("pointerdown", (ev) => {
    if (
      canUseHoverPill(getCurrentSettings()) &&
      ev.target instanceof Element &&
      ev.target.closest(".hb-item")
    ) {
      hoverPill.dataset.pressed = "true";
    }
  });
  itemsTrack.addEventListener("pointerup", () => delete hoverPill.dataset.pressed);
  itemsTrack.addEventListener("pointercancel", () => delete hoverPill.dataset.pressed);
  itemsTrack.addEventListener("pointerleave", () => clearHoverPill());
  itemsTrack.addEventListener("focusout", (ev) => {
    const next = ev.relatedTarget;
    if (!(next instanceof Node) || !itemsTrack.contains(next)) {
      clearHoverPill();
    }
  });

  // Subtle pointer-tracked sheen inside preview bar (matches HOVER_BAR_CSS --hb-spot-x/y + data-sheen="on")
  const resetBarSheen = () => {
    if (sheenRaf !== null) {
      cancelAnimationFrame(sheenRaf);
      sheenRaf = null;
    }
    delete barEl.dataset.sheen;
  };

  barEl.addEventListener(
    "pointermove",
    (ev) => {
      if (ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
      const cur = getCurrentSettings();
      if (
        getReducedMotion() ||
        cur.motionStyle === "off" ||
        cur.animationMs === 0 ||
        cur.depth3d === "flat" ||
        cur.visualStyle === "high-contrast"
      ) {
        if (barEl.dataset.sheen) resetBarSheen();
        return;
      }
      lastSheenX = ev.clientX;
      lastSheenY = ev.clientY;
      if (sheenRaf !== null) return;
      sheenRaf = requestAnimationFrame(() => {
        sheenRaf = null;
        const rect = barEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = Math.max(0, Math.min(1, (lastSheenX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (lastSheenY - rect.top) / rect.height));
        barEl.style.setProperty("--hb-spot-x", `${(nx * 100).toFixed(1)}%`);
        barEl.style.setProperty("--hb-spot-y", `${(ny * 100).toFixed(1)}%`);
        barEl.dataset.sheen = "on";
      });
    },
    { passive: true },
  );
  barEl.addEventListener("pointerleave", resetBarSheen, { passive: true });
  barEl.addEventListener("pointercancel", resetBarSheen, { passive: true });

  // Build preview bookmark & folder items
  const folderBadges: HTMLElement[] = [];
  const folderButtons = new Map<string, HTMLButtonElement>();
  let lastPreviewItemsSig = "";
  let defaultMenuFolder: BookmarkNode | null = null;
  let defaultMenuAnchor: HTMLButtonElement | null = null;
  let syncMenuToggleBtn = () => {};
  let syncExtToggleBtn = () => {};
  let syncCtxToggleBtn = (_s?: Settings) => {};
  let syncPreviewMenuOpenAttr = () => {};

  const countHiddenRightIcons = (s: Settings): number =>
    Number(!s.showExtensionsButton) +
    Number(!s.showSearchButton) +
    Number(!s.showQuickBookmarkButton) +
    Number(!s.showPinButton) +
    Number(!s.showSettingsButton);

  const clearExtHoverCloseTimer = () => {
    if (extHoverCloseTimer !== null) {
      window.clearTimeout(extHoverCloseTimer);
      extHoverCloseTimer = null;
    }
  };

  const positionPreviewMenuAtX = (targetX: number) => {
    const menuWidth = Math.max(dropdownMenu.offsetWidth || 210, 196);
    const maxLeft = Math.max(8, clipWrap.clientWidth - menuWidth - 8);
    const left = Math.max(8, Math.min(Math.round(targetX), maxLeft));
    dropdownMenu.style.setProperty("--hb-preview-menu-left", `${left}px`);
  };

  const positionPreviewMenu = (anchorBtn: HTMLButtonElement) => {
    const clipRect = clipWrap.getBoundingClientRect();
    const anchorRect = anchorBtn.getBoundingClientRect();
    positionPreviewMenuAtX(anchorRect.left - clipRect.left);
  };

  const closePreviewMenu = (resetPin = true) => {
    clearExtHoverCloseTimer();
    hidePreviewTooltip(false);
    openMenuKind = "none";
    openFolderId = null;
    openFolderAnchor = null;
    contextMenuX = null;
    contextMenuAnchorRight = false;
    dropdownMenu.hidden = true;
    delete dropdownMenu.dataset.context;
    delete dropdownMenu.dataset.extensions;
    delete dropdownMenu.dataset.view;
    delete extensionsBtn.dataset.active;
    extensionsBtn.setAttribute("aria-expanded", "false");
    for (const btn of folderButtons.values()) {
      btn.dataset.menuOpen = "false";
      btn.setAttribute("aria-expanded", "false");
    }
    if (resetPin) {
      menuPinned = false;
      ctxPinned = false;
      extPinned = false;
      syncMenuToggleBtn();
      syncExtToggleBtn();
    }
    syncCtxToggleBtn(getCurrentSettings());
    syncPreviewMenuOpenAttr();
  };

  const scheduleExtHoverClose = () => {
    clearExtHoverCloseTimer();
    if (openMenuKind !== "extensions" || extPinned) return;
    extHoverCloseTimer = window.setTimeout(() => {
      extHoverCloseTimer = null;
      if (openMenuKind === "extensions" && !extPinned) {
        closePreviewMenu(true);
      }
    }, 160);
  };

  const openPreviewFolder = (
    folder: BookmarkNode,
    anchorBtn: HTMLButtonElement,
    keepIfOpen = false,
  ) => {
    if (openMenuKind === "folder" && openFolderId === folder.id && !keepIfOpen) {
      closePreviewMenu(true);
      return;
    }
    closePreviewMenu(false);
    ctxPinned = false;
    extPinned = false;
    openMenuKind = "folder";
    openFolderId = folder.id;
    openFolderAnchor = anchorBtn;
    dropdownMenu.setAttribute("aria-label", "Preview folder menu");
    delete dropdownMenu.dataset.context;
    delete dropdownMenu.dataset.extensions;
    delete dropdownMenu.dataset.view;
    anchorBtn.dataset.menuOpen = "true";
    anchorBtn.setAttribute("aria-expanded", "true");

    clearNode(dropdownMenu);
    const children =
      folder.children && folder.children.length > 0
        ? folder.children.slice(0, 5)
        : (FALLBACK_PREVIEW_ITEMS[2]?.children ?? []);

    for (const child of children) {
      if (child.type === "separator") {
        dropdownMenu.appendChild(el("div", { className: "hb-menu-sep" }));
        continue;
      }
      const activeFolderStyle = getCurrentSettings().folderIconStyle;
      const iconWrap =
        child.type === "folder"
          ? el(
              "span",
              { className: "hb-item-icon", dataset: { folder: "true" } },
              makeFolderSvg(15, activeFolderStyle),
            )
          : createPreviewFavicon(child);

      let hostSub = "";
      if (child.url) {
        try {
          hostSub = new URL(child.url).hostname;
        } catch {
          hostSub = "";
        }
      }

      const menuItem = el(
        "button",
        {
          className: "hb-menu-item",
          type: "button",
          dataset: { kind: child.type === "folder" ? "folder" : "bookmark" },
          attrs: { role: "menuitem" },
          on: { click: () => closePreviewMenu(true) },
        },
        iconWrap,
        el(
          "span",
          { className: "hb-menu-item-text" },
          child.title || "Untitled",
          hostSub ? el("span", { className: "hb-menu-item-sub", text: hostSub }) : null,
        ),
      );
      bindPreviewTooltip(menuItem, {
        anchor: menuItem,
        kind: child.type === "folder" ? "folder" : "bookmark",
        title: child.title || "Untitled",
        url: child.url,
        subtitle: child.type === "folder" ? "Folder" : undefined,
        placement: "side",
      });
      dropdownMenu.appendChild(menuItem);
    }

    // Position dropdown accurately under the clicked folder button in both Edge & Floating layouts
    hidePreviewTooltip(false);
    dropdownMenu.hidden = false;
    syncCtxToggleBtn(getCurrentSettings());
    syncPreviewMenuOpenAttr();
    positionPreviewMenu(anchorBtn);
  };

  let syncPinUi = () => {};

  const renderPreviewContextMenuItems = (s: Settings) => {
    clearNode(dropdownMenu);

    const makeCtxRow = (
      icon: SVGSVGElement,
      label: string,
      hint: string | null,
      onClick: () => void,
    ) =>
      el(
        "button",
        {
          className: "hb-menu-item",
          type: "button",
          attrs: { role: "menuitem" },
          on: { click: onClick },
        },
        el("span", { className: "hb-preview-ctx-icon", attrs: { "aria-hidden": "true" } }, icon),
        el("span", { className: "hb-menu-item-text", text: label }),
        hint ? el("span", { className: "hb-preview-ctx-kbd", text: hint }) : null,
      );

    const dismissIfUnpinned = () => {
      if (!ctxPinned) closePreviewMenu(true);
    };

    dropdownMenu.appendChild(
      makeCtxRow(makeBookmarkSvg(13), "New bookmark…", null, dismissIfUnpinned),
    );
    dropdownMenu.appendChild(makeCtxRow(makeFolderSvg(13), "New folder…", null, dismissIfUnpinned));
    dropdownMenu.appendChild(el("div", { className: "hb-menu-sep", attrs: { role: "separator" } }));

    let hiddenAdded = 0;

    if (!s.showExtensionsButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(makePuzzleSvg(13), "Extensions", null, () => {
          openPreviewExtensions(true);
        }),
      );
    }

    if (!s.showSearchButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(makeSearchSvg(13), "Search Bookmarks", "/", dismissIfUnpinned),
      );
    }

    if (!s.showQuickBookmarkButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(makePlusSvg(13), "Quick-Bookmark Page", "+", dismissIfUnpinned),
      );
    }

    if (!s.showPinButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(
          previewPinned ? makePinFilledSvg(13) : makePinOutlineSvg(13),
          previewPinned ? "Unpin Bar" : "Pin Bar",
          "2× click",
          () => {
            previewPinned = !previewPinned;
            syncPinUi();
            if (ctxPinned) {
              renderPreviewContextMenuItems(getCurrentSettings());
            } else {
              closePreviewMenu(true);
            }
          },
        ),
      );
    }

    if (!s.showSettingsButton) {
      hiddenAdded++;
      dropdownMenu.appendChild(
        makeCtxRow(makeSettingsSvg(13), "Hover Bar Settings…", null, dismissIfUnpinned),
      );
    }

    if (hiddenAdded === 0) {
      dropdownMenu.appendChild(
        el(
          "button",
          {
            className: "hb-menu-item",
            type: "button",
            attrs: { role: "menuitem", disabled: "" },
          },
          el("span", {
            className: "hb-menu-item-text",
            text: "Hidden bar icons appear here",
          }),
        ),
      );
    }
  };

  const positionPreviewExtensionsMenu = () => {
    if (openMenuKind !== "extensions" || dropdownMenu.hidden) return;
    const menuWidth = Math.max(dropdownMenu.offsetWidth || 248, 224);
    if (!extensionsBtn.hidden) {
      const clipRect = clipWrap.getBoundingClientRect();
      const btnRect = extensionsBtn.getBoundingClientRect();
      positionPreviewMenuAtX(btnRect.right - clipRect.left - menuWidth);
    } else {
      positionPreviewMenuAtX(clipWrap.clientWidth - menuWidth - 8);
    }
  };

  interface PreviewExtDisplayItem {
    id: string;
    name: string;
    shortName: string;
    monogram: string;
    hue: number;
    enabled: boolean;
    pinned: boolean;
    shortcut?: string;
    iconBase64?: string;
    sampleRef?: PreviewSampleExtension;
  }

  const getPreviewExtDisplayItems = (): PreviewExtDisplayItem[] => {
    if (liveExtState?.permissionGranted) {
      const realOthers = liveExtState.items.filter((ext) => !ext.isSelf);
      if (realOthers.length > 0) {
        const pinnedSet = new Set(liveExtState.pinnedExtensionIds);
        return realOthers.map((ext) => ({
          id: ext.id,
          name: ext.name,
          shortName: ext.shortName || ext.name,
          monogram: ext.monogram,
          hue: ext.hue,
          enabled: ext.enabled,
          pinned: pinnedSet.has(ext.id) || Boolean(ext.pinned),
          shortcut: liveExtState?.extensionShortcuts[ext.id] ?? ext.shortcut,
          iconBase64: ext.iconBase64,
        }));
      }
    }
    return previewExtensions.map((ext) => ({
      id: ext.id,
      name: ext.name,
      shortName: ext.shortName,
      monogram: ext.monogram,
      hue: ext.hue,
      enabled: ext.enabled,
      pinned: ext.pinned,
      shortcut: ext.shortcut,
      sampleRef: ext,
    }));
  };

  const renderPreviewPinnedCluster = (s: Settings, force = false) => {
    if (!s.showPinnedExtensionsOnBar) {
      pinnedExtCluster.hidden = true;
      lastPinnedClusterKey = "hidden";
      return;
    }

    const allItems = getPreviewExtDisplayItems();
    const realPinnedOrder =
      liveExtState?.permissionGranted && liveExtState.pinnedExtensionIds.length > 0
        ? liveExtState.pinnedExtensionIds
        : null;

    let orderedPinned: PreviewExtDisplayItem[];
    if (realPinnedOrder) {
      const byId = new Map(allItems.map((it) => [it.id, it]));
      orderedPinned = [];
      for (const id of realPinnedOrder) {
        const match = byId.get(id);
        if (match) orderedPinned.push(match);
      }
      if (orderedPinned.length === 0) {
        orderedPinned = previewExtensions.map((ext) => ({
          id: ext.id,
          name: ext.name,
          shortName: ext.shortName,
          monogram: ext.monogram,
          hue: ext.hue,
          enabled: ext.enabled,
          pinned: true,
          shortcut: ext.shortcut,
          sampleRef: ext,
        }));
      }
    } else {
      orderedPinned = allItems.filter((it) => it.pinned);
      if (orderedPinned.length === 0) {
        orderedPinned = previewExtensions.map((ext) => ({
          id: ext.id,
          name: ext.name,
          shortName: ext.shortName,
          monogram: ext.monogram,
          hue: ext.hue,
          enabled: ext.enabled,
          pinned: true,
          shortcut: ext.shortcut,
          sampleRef: ext,
        }));
      }
    }

    const capped = orderedPinned.slice(0, Math.max(MIN_PINNED_BAR_COUNT, s.pinnedBarMaxCount));
    const sig = `${s.pinnedBarMaxCount}:${s.extensionClickAction}:${capped.map((c) => `${c.id}:${c.enabled ? 1 : 0}:${c.shortcut ?? ""}:${c.iconBase64 ? 1 : 0}`).join("|")}`;
    pinnedExtCluster.hidden = capped.length === 0;
    if (!force && sig === lastPinnedClusterKey) return;
    lastPinnedClusterKey = sig;

    clearNode(pinnedExtCluster);
    for (const ext of capped) {
      const parsedChord = ext.shortcut ? parseShortcutChord(ext.shortcut) : null;
      const badgeChord = parsedChord
        ? formatShortcutChord(parsedChord, { platform: previewPlatform, style: "badge" })
        : "";
      const pill = el(
        "button",
        {
          className: "hb-pinned-ext-pill",
          type: "button",
          dataset: { enabled: ext.enabled ? "true" : "false" },
          attrs: { "aria-label": `${ext.name} pinned extension preview` },
          on: {
            click: () => {
              if (ext.sampleRef) {
                ext.sampleRef.enabled = !ext.sampleRef.enabled;
                renderPreviewPinnedCluster(getCurrentSettings(), true);
                if (openMenuKind === "extensions" && !dropdownMenu.hidden) {
                  renderPreviewExtensions(getCurrentSettings());
                }
              } else {
                openPreviewExtensions(true);
              }
            },
          },
        },
        ext.iconBase64
          ? createExtensionIconNode(ext, 16, "hb-pinned-ext-icon")
          : createMonogramIcon(ext.monogram, ext.hue, 16),
      );
      bindPreviewTooltip(pill, {
        anchor: pill,
        kind: "extension",
        title: ext.name,
        shortcutBadge: badgeChord || undefined,
        subtitle: ext.enabled ? "Enabled · Click to preview" : "Disabled · Click to preview",
        placement: "bottom",
      });
      pinnedExtCluster.appendChild(pill);
    }
  };

  const renderPreviewExtensions = (s: Settings) => {
    clearNode(dropdownMenu);
    dropdownMenu.dataset.extensions = "true";
    dropdownMenu.dataset.view = s.extensionsViewMode;
    dropdownMenu.setAttribute("aria-label", "Preview extensions list");

    const allDisplay = getPreviewExtDisplayItems();
    const usingReal = Boolean(
      liveExtState?.permissionGranted && liveExtState.items.some((it) => !it.isSelf),
    );
    const enabledCount = allDisplay.filter((ext) => ext.enabled).length;
    dropdownMenu.appendChild(
      el(
        "div",
        { className: "hb-preview-ext-head" },
        el("span", { text: "Extensions" }),
        el("span", {
          className: "hb-preview-ext-count",
          text: `${enabledCount}/${allDisplay.length} on`,
        }),
      ),
    );

    // Interactive Profile Chips strip (real profiles when available, otherwise sample All On / Focus / Dev)
    const profilesRow = el("div", {
      className: "hb-preview-ext-profiles",
      attrs: { role: "group", "aria-label": "Preview extension profiles" },
    });
    if (usingReal && liveExtState && liveExtState.extensionProfiles.length > 0) {
      const chips = liveExtState.extensionProfiles.slice(0, 4);
      for (const prof of chips) {
        const isActive = liveExtState.activeExtensionProfileId === prof.id;
        profilesRow.appendChild(
          el(
            "button",
            {
              className: "hb-preview-ext-profile-chip",
              type: "button",
              title: `${prof.name} (${prof.mode === "exact" ? "Exact" : "Additive"})`,
              attrs: { "aria-pressed": isActive ? "true" : "false" },
            },
            makeProfileIconSvg(prof.icon, 10),
            prof.name,
          ),
        );
      }
    } else {
      for (const prof of SAMPLE_PREVIEW_PROFILES) {
        const isActive = activeSampleProfileId === prof.id;
        profilesRow.appendChild(
          el("button", {
            className: "hb-preview-ext-profile-chip",
            type: "button",
            text: prof.name,
            attrs: { "aria-pressed": isActive ? "true" : "false" },
            on: {
              click: () => {
                activeSampleProfileId = prof.id;
                const targetSet =
                  prof.enabledIds === "all" ? null : new Set<string>(prof.enabledIds);
                for (const ext of previewExtensions) {
                  ext.enabled = targetSet === null ? true : targetSet.has(ext.id);
                }
                renderPreviewPinnedCluster(getCurrentSettings(), true);
                renderPreviewExtensions(getCurrentSettings());
              },
            },
          }),
        );
      }
    }
    dropdownMenu.appendChild(profilesRow);

    const visible = allDisplay.filter((ext) => s.extensionsShowDisabled || ext.enabled).slice(0, 6);
    visible.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (s.extensionsSortMode === "enabled-first" && a.enabled !== b.enabled) {
        return a.enabled ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });

    if (visible.length === 0) {
      dropdownMenu.appendChild(
        el("div", {
          className: "hb-preview-ext-empty",
          text: "All extensions disabled",
        }),
      );
      return;
    }

    if (s.extensionsViewMode === "grid") {
      const grid = el("div", { className: "hb-preview-ext-grid" });
      for (const ext of visible) {
        const parsedChord = ext.shortcut ? parseShortcutChord(ext.shortcut) : null;
        const badgeChord = parsedChord
          ? formatShortcutChord(parsedChord, { platform: previewPlatform, style: "badge" })
          : "";
        const tile = el(
          "button",
          {
            className: "hb-preview-ext-tile",
            type: "button",
            title: `${ext.name} (${ext.enabled ? "Enabled" : "Disabled"})${badgeChord ? ` · ${badgeChord}` : ""}`,
            dataset: { enabled: ext.enabled ? "true" : "false" },
            attrs: {
              role: "menuitemcheckbox",
              "aria-checked": ext.enabled ? "true" : "false",
            },
            on: {
              click: () => {
                if (ext.sampleRef) {
                  ext.sampleRef.enabled = !ext.sampleRef.enabled;
                  activeSampleProfileId = null;
                  renderPreviewPinnedCluster(getCurrentSettings(), true);
                  renderPreviewExtensions(getCurrentSettings());
                }
              },
            },
          },
          ext.pinned
            ? el(
                "span",
                { className: "hb-preview-ext-tile-pin", attrs: { "aria-hidden": "true" } },
                makeStarSvg(true, 9),
              )
            : null,
          el(
            "span",
            { className: "hb-preview-ext-tile-icon" },
            ext.iconBase64
              ? createExtensionIconNode(ext, 20, "hb-preview-ext-tile-img")
              : createMonogramIcon(ext.monogram, ext.hue, 20),
            el("span", { className: "hb-preview-ext-dot", attrs: { "aria-hidden": "true" } }),
          ),
          el("span", { className: "hb-preview-ext-tile-name", text: ext.shortName }),
          badgeChord ? el("kbd", { className: "hb-preview-ext-kbd", text: badgeChord }) : null,
        );
        grid.appendChild(tile);
      }
      dropdownMenu.appendChild(grid);
      return;
    }

    const list = el("div", { className: "hb-preview-ext-list" });
    for (const ext of visible) {
      const parsedChord = ext.shortcut ? parseShortcutChord(ext.shortcut) : null;
      const badgeChord = parsedChord
        ? formatShortcutChord(parsedChord, { platform: previewPlatform, style: "badge" })
        : "";
      const row = el(
        "button",
        {
          className: "hb-preview-ext-row",
          type: "button",
          title: `${ext.name}${badgeChord ? ` (${badgeChord})` : ""} — click to preview`,
          dataset: { enabled: ext.enabled ? "true" : "false" },
          attrs: {
            role: "menuitemcheckbox",
            "aria-checked": ext.enabled ? "true" : "false",
          },
          on: {
            click: () => {
              if (ext.sampleRef) {
                ext.sampleRef.enabled = !ext.sampleRef.enabled;
                activeSampleProfileId = null;
                renderPreviewPinnedCluster(getCurrentSettings(), true);
                renderPreviewExtensions(getCurrentSettings());
              }
            },
          },
        },
        el(
          "span",
          { className: "hb-preview-ext-icon" },
          ext.iconBase64
            ? createExtensionIconNode(ext, 16, "hb-preview-ext-img")
            : createMonogramIcon(ext.monogram, ext.hue, 16),
        ),
        el("span", { className: "hb-preview-ext-name", text: ext.name }),
        ext.pinned
          ? el(
              "span",
              { className: "hb-preview-ext-pin-badge", attrs: { "aria-hidden": "true" } },
              makeStarSvg(true, 10),
            )
          : null,
        badgeChord ? el("kbd", { className: "hb-preview-ext-kbd", text: badgeChord }) : null,
        el("span", { className: "hb-preview-ext-switch", attrs: { "aria-hidden": "true" } }),
      );
      list.appendChild(row);
    }
    dropdownMenu.appendChild(list);
  };

  const openPreviewExtensions = (pin = false) => {
    clearExtHoverCloseTimer();
    hidePreviewTooltip(false);
    const alreadyOpen = openMenuKind === "extensions" && !dropdownMenu.hidden;
    if (!alreadyOpen) {
      closePreviewMenu(false);
    }
    menuPinned = false;
    ctxPinned = false;
    extPinned = pin || extPinned;
    openMenuKind = "extensions";
    delete dropdownMenu.dataset.context;
    extensionsBtn.dataset.active = "true";
    extensionsBtn.setAttribute("aria-expanded", "true");

    renderPreviewExtensions(getCurrentSettings());
    dropdownMenu.hidden = false;
    syncMenuToggleBtn();
    syncExtToggleBtn();
    syncCtxToggleBtn(getCurrentSettings());
    syncPreviewMenuOpenAttr();
    requestAnimationFrame(() => {
      positionPreviewExtensionsMenu();
    });
  };

  const openPreviewContextMenu = (clickX: number | null, pin = false) => {
    closePreviewMenu(false);
    hidePreviewTooltip(false);
    menuPinned = false;
    extPinned = false;
    ctxPinned = pin;
    openMenuKind = "context";
    contextMenuAnchorRight = clickX === null;
    contextMenuX = clickX;
    dropdownMenu.setAttribute("aria-label", "Preview right-click bar menu");
    dropdownMenu.dataset.context = "true";
    delete dropdownMenu.dataset.extensions;
    delete dropdownMenu.dataset.view;

    renderPreviewContextMenuItems(getCurrentSettings());
    dropdownMenu.hidden = false;
    syncMenuToggleBtn();
    syncCtxToggleBtn(getCurrentSettings());
    syncPreviewMenuOpenAttr();
    requestAnimationFrame(() => {
      if (openMenuKind !== "context" || dropdownMenu.hidden) return;
      positionPreviewMenuAtX(
        contextMenuAnchorRight || contextMenuX === null ? clipWrap.clientWidth : contextMenuX,
      );
    });
  };

  extensionsBtn.addEventListener("pointerenter", () => {
    clearExtHoverCloseTimer();
    if (!getCurrentSettings().extensionsExpandOnHover) return;
    if (openMenuKind === "extensions") return;
    openPreviewExtensions(false);
  });

  extensionsBtn.addEventListener("pointerleave", () => {
    scheduleExtHoverClose();
  });

  extensionsBtn.addEventListener("click", () => {
    clearExtHoverCloseTimer();
    if (openMenuKind === "extensions" && extPinned) {
      closePreviewMenu(true);
    } else {
      openPreviewExtensions(true);
    }
  });

  dropdownMenu.addEventListener("pointerenter", () => {
    if (openMenuKind === "extensions") {
      clearExtHoverCloseTimer();
    }
  });

  dropdownMenu.addEventListener("pointerleave", () => {
    if (openMenuKind === "extensions" && !extPinned) {
      scheduleExtHoverClose();
    }
  });

  const computePreviewItemsSig = (nodes: BookmarkNode[]): string =>
    nodes
      .map(
        (n) =>
          `${n.id}:${n.type}:${n.title}:${n.url ?? ""}:${n.children ? n.children.map((c) => `${c.id}:${c.title}:${c.url ?? ""}`).join(",") : ""}`,
      )
      .join("|");

  const rebuildPreviewItems = (rawItems: BookmarkNode[], force = false) => {
    const nextNodes = selectPreviewItems(rawItems);
    const sig = computePreviewItemsSig(nextNodes);
    if (!force && sig === lastPreviewItemsSig) return;
    lastPreviewItemsSig = sig;

    if (openMenuKind === "folder") {
      closePreviewMenu(true);
    }
    hidePreviewTooltip(false);
    clearHoverPill();

    clearNode(itemsTrack);
    itemsTrack.appendChild(hoverPill);
    folderBadges.length = 0;
    folderButtons.clear();
    defaultMenuFolder = null;
    defaultMenuAnchor = null;
    firstBookmarkTooltipTarget = null;
    firstItemTooltipTarget = null;

    const showBadges = getCurrentSettings().showFolderBadges;

    for (const node of nextNodes) {
      if (node.type === "folder") {
        const childCount =
          node.children && node.children.length > 0
            ? node.children.filter((c) => c.type !== "separator").length
            : 4;
        const badge = el("span", {
          className: "hb-folder-badge",
          text: String(childCount),
        });
        badge.hidden = !showBadges;
        folderBadges.push(badge);

        const folderBtn = el(
          "button",
          {
            className: "hb-item",
            type: "button",
            dataset: { kind: "folder", menuOpen: "false" },
            attrs: { "aria-haspopup": "menu", "aria-expanded": "false" },
          },
          el(
            "span",
            { className: "hb-item-icon", dataset: { folder: "true" } },
            makeFolderSvg(15, getCurrentSettings().folderIconStyle),
          ),
          el("span", { className: "hb-item-label", text: node.title || "Folder" }),
          badge,
        );
        const folderTipTarget: PreviewTooltipTarget = {
          anchor: folderBtn,
          kind: "folder",
          title: node.title || "Folder",
          subtitle: `${childCount} ${childCount === 1 ? "item" : "items"} · Click to preview dropdown`,
          placement: "bottom",
        };
        bindPreviewTooltip(folderBtn, folderTipTarget);
        if (!firstItemTooltipTarget) firstItemTooltipTarget = folderTipTarget;

        folderBtn.addEventListener("click", () => {
          if (openMenuKind === "folder" && openFolderId === node.id) {
            closePreviewMenu(true);
          } else {
            openPreviewFolder(node, folderBtn, false);
          }
        });
        folderButtons.set(node.id, folderBtn);
        if (
          !defaultMenuFolder ||
          node.id === "preview-work" ||
          node.title.trim().toLowerCase() === "work"
        ) {
          defaultMenuFolder = node;
          defaultMenuAnchor = folderBtn;
        }
        itemsTrack.appendChild(folderBtn);
      } else {
        const bmBtn = el(
          "button",
          {
            className: "hb-item",
            type: "button",
            dataset: { kind: "bookmark" },
            on: {
              click: () => {
                if (!menuPinned && !ctxPinned && !extPinned) closePreviewMenu(true);
              },
            },
          },
          createPreviewFavicon(node),
          el("span", { className: "hb-item-label", text: node.title || "Bookmark" }),
        );
        const bmTipTarget: PreviewTooltipTarget = {
          anchor: bmBtn,
          kind: "bookmark",
          title: node.title || "Bookmark",
          url: node.url,
          placement: "bottom",
        };
        bindPreviewTooltip(bmBtn, bmTipTarget);
        if (!firstBookmarkTooltipTarget) firstBookmarkTooltipTarget = bmTipTarget;
        if (!firstItemTooltipTarget) firstItemTooltipTarget = bmTipTarget;
        itemsTrack.appendChild(bmBtn);
      }
    }
  };

  rebuildPreviewItems(initialItems, true);

  syncPinUi = () => {
    barEl.dataset.pinned = previewPinned ? "true" : "false";
    pinBtn.dataset.active = previewPinned ? "true" : "false";
    pinBtn.setAttribute("aria-pressed", previewPinned ? "true" : "false");
    clearNode(pinBtn);
    pinBtn.appendChild(previewPinned ? pinFilledSvg : pinOutlineSvg);
  };

  pinBtn.addEventListener("click", () => {
    previewPinned = !previewPinned;
    syncPinUi();
    if (openMenuKind === "context" && !dropdownMenu.hidden) {
      renderPreviewContextMenuItems(getCurrentSettings());
    }
  });

  barEl.addEventListener("dblclick", (ev) => {
    if (ev.target === barEl || ev.target === itemsTrack || ev.target === gripStrip) {
      previewPinned = !previewPinned;
      syncPinUi();
      if (openMenuKind === "context" && !dropdownMenu.hidden) {
        renderPreviewContextMenuItems(getCurrentSettings());
      }
    }
  });

  // Right-clicking anywhere on the preview bar opens the live Right-Click Context Menu preview
  barEl.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    const clipRect = clipWrap.getBoundingClientRect();
    openPreviewContextMenu(ev.clientX - clipRect.left, false);
  });

  // Dismiss an unpinned preview menu when left-clicking elsewhere inside the stage
  shadowHost.addEventListener("pointerdown", (ev) => {
    hidePreviewTooltip(false);
    if (ev.button === 2) return;
    if (openMenuKind === "context" && !ctxPinned) {
      if (!ev.composedPath().includes(dropdownMenu)) {
        closePreviewMenu(true);
      }
    } else if (openMenuKind === "extensions" && !extPinned) {
      const path = ev.composedPath();
      if (!path.includes(dropdownMenu) && !path.includes(extensionsBtn)) {
        closePreviewMenu(true);
      }
    }
  });

  // Close preview dropdown when clicking outside preview host (unless pinned open)
  document.addEventListener("pointerdown", (ev) => {
    if (openMenuKind === "none") return;
    if (openMenuKind === "folder" && menuPinned) return;
    if (openMenuKind === "context" && ctxPinned) return;
    if (openMenuKind === "extensions" && extPinned) return;
    const path = ev.composedPath();
    if (
      path.includes(shadowHost) ||
      path.includes(menuToggleBtn) ||
      path.includes(extToggleBtn) ||
      path.includes(ctxToggleBtn)
    ) {
      return;
    }
    closePreviewMenu(true);
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (isRecordingShortcut()) return;
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.classList.contains("sidebar-search")) {
      return;
    }
    const hadTooltip = !previewTooltipEl.hidden || tooltipShowTimer !== null;
    if (hadTooltip) {
      ev.preventDefault();
      hidePreviewTooltip(false);
      return;
    }
    if (openMenuKind !== "none") {
      ev.preventDefault();
      closePreviewMenu(true);
    }
  });

  // Backdrop Switcher radiogroup (4 CSS-only options, zero purple)
  const backdropOpts: ReadonlyArray<readonly [PreviewBackdrop, string]> = [
    ["light", "Light"],
    ["dark", "Dark"],
    ["mesh", "Photo"],
    ["paper", "Paper"],
  ];
  const backdropBtns = new Map<PreviewBackdrop, HTMLButtonElement>();
  const setBackdrop = (next: PreviewBackdrop) => {
    backdrop = next;
    stageWrap.dataset.backdrop = next;
    for (const [id, btn] of backdropBtns) {
      const selected = id === next;
      btn.setAttribute("aria-checked", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
    }
  };

  const backdropGroup = el("div", {
    className: "backdrop-switcher",
    attrs: { role: "radiogroup", "aria-label": "Preview webpage backdrop" },
  });

  for (const [id, label] of backdropOpts) {
    const selected = id === backdrop;
    const btn = el("button", {
      className: "backdrop-btn",
      type: "button",
      text: label,
      attrs: {
        role: "radio",
        "aria-checked": selected ? "true" : "false",
        tabindex: selected ? "0" : "-1",
      },
      on: { click: () => setBackdrop(id) },
    });
    btn.addEventListener("keydown", (ev) => {
      const idx = backdropOpts.findIndex(([optId]) => optId === id);
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (idx + 1) % backdropOpts.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (idx - 1 + backdropOpts.length) % backdropOpts.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = backdropOpts.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = backdropOpts[nextIdx];
        if (nextOpt) {
          setBackdrop(nextOpt[0]);
          backdropBtns.get(nextOpt[0])?.focus();
        }
      }
    });
    backdropBtns.set(id, btn);
    backdropGroup.appendChild(btn);
  }

  const replayReveal = (s: Settings) => {
    if (collapsed) {
      collapsed = false;
      stageWrap.hidden = false;
      previewCard.dataset.collapsed = "false";
      collapseBtn.setAttribute("aria-expanded", "true");
      collapseBtn.textContent = "Collapse";
    }
    closePreviewMenu(true);
    if (revealRaf1 !== null) {
      cancelAnimationFrame(revealRaf1);
      revealRaf1 = null;
    }
    if (revealRaf2 !== null) {
      cancelAnimationFrame(revealRaf2);
      revealRaf2 = null;
    }
    if (getReducedMotion() || s.motionStyle === "off" || s.animationMs === 0) {
      barEl.dataset.open = "true";
      return;
    }
    const animMs = Math.max(0, s.animationMs);
    previewRoot.style.setProperty("--hb-anim", "0ms");
    barEl.dataset.open = "false";
    revealRaf1 = requestAnimationFrame(() => {
      revealRaf1 = null;
      revealRaf2 = requestAnimationFrame(() => {
        revealRaf2 = null;
        previewRoot.style.setProperty("--hb-anim", `${animMs}ms`);
        barEl.dataset.open = "true";
      });
    });
  };

  const menuToggleBtn = el(
    "button",
    {
      className: "btn btn-sm preview-menu-btn",
      type: "button",
      title: "Pin the preview folder dropdown open while tuning theme & sizing",
      attrs: { "aria-pressed": "false" },
      on: {
        click: () => {
          if (!defaultMenuFolder || !defaultMenuAnchor) return;
          if (openMenuKind === "folder" && menuPinned) {
            closePreviewMenu(true);
            return;
          }
          if (collapsed) {
            collapsed = false;
            stageWrap.hidden = false;
            previewCard.dataset.collapsed = "false";
            collapseBtn.setAttribute("aria-expanded", "true");
            collapseBtn.textContent = "Collapse";
          }
          menuPinned = true;
          syncMenuToggleBtn();
          openPreviewFolder(defaultMenuFolder, defaultMenuAnchor, true);
        },
      },
    },
    svgIcon(
      [
        { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "16", rx: "2.5" } },
        { tag: "line", attrs: { x1: "7", y1: "9", x2: "17", y2: "9" } },
        { tag: "line", attrs: { x1: "7", y1: "13", x2: "14", y2: "13" } },
      ],
      12,
    ),
    "Menu",
  );
  syncMenuToggleBtn = () => {
    menuToggleBtn.setAttribute(
      "aria-pressed",
      openMenuKind === "folder" && menuPinned ? "true" : "false",
    );
  };

  const extToggleBtn = el(
    "button",
    {
      className: "btn btn-sm preview-ext-btn",
      type: "button",
      title: "Pin the preview Extensions dropdown open while tuning layout, pills & profiles",
      attrs: { "aria-pressed": "false" },
      on: {
        click: () => {
          if (openMenuKind === "extensions" && extPinned) {
            closePreviewMenu(true);
            return;
          }
          if (collapsed) {
            collapsed = false;
            stageWrap.hidden = false;
            previewCard.dataset.collapsed = "false";
            collapseBtn.setAttribute("aria-expanded", "true");
            collapseBtn.textContent = "Collapse";
          }
          openPreviewExtensions(true);
        },
      },
    },
    makePuzzleSvg(12),
    "Ext",
  );
  syncExtToggleBtn = () => {
    extToggleBtn.setAttribute(
      "aria-pressed",
      openMenuKind === "extensions" && extPinned ? "true" : "false",
    );
  };

  const ctxToggleBtn = el(
    "button",
    {
      className: "btn btn-sm preview-ctx-btn",
      type: "button",
      title: "Preview hidden bar icons inside the bar's right-click menu",
      attrs: { "aria-pressed": "false", hidden: "" },
      on: {
        click: () => {
          if (openMenuKind === "context" && ctxPinned) {
            closePreviewMenu(true);
            return;
          }
          if (collapsed) {
            collapsed = false;
            stageWrap.hidden = false;
            previewCard.dataset.collapsed = "false";
            collapseBtn.setAttribute("aria-expanded", "true");
            collapseBtn.textContent = "Collapse";
          }
          openPreviewContextMenu(null, true);
        },
      },
    },
    svgIcon(
      [
        { tag: "rect", attrs: { x: "6", y: "3", width: "12", height: "18", rx: "6" } },
        { tag: "line", attrs: { x1: "12", y1: "3", x2: "12", y2: "10" } },
        { tag: "line", attrs: { x1: "6", y1: "10", x2: "18", y2: "10" } },
      ],
      12,
    ),
    "Right-Click",
  );
  syncCtxToggleBtn = (s = getCurrentSettings()) => {
    const hiddenCount = countHiddenRightIcons(s);
    ctxToggleBtn.hidden = hiddenCount === 0 && openMenuKind !== "context";
    ctxToggleBtn.setAttribute(
      "aria-pressed",
      openMenuKind === "context" && ctxPinned ? "true" : "false",
    );
  };

  const testRevealBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: { click: () => replayReveal(getCurrentSettings()) },
    },
    svgIcon([{ tag: "polygon", attrs: { points: "6 4 20 12 6 20 6 4" } }], 11),
    "Test Reveal",
  );

  const collapseBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Collapse",
    attrs: { "aria-expanded": "true", "aria-controls": "hb-preview-stage" },
    on: {
      click: () => {
        collapsed = !collapsed;
        stageWrap.hidden = collapsed;
        previewCard.dataset.collapsed = collapsed ? "true" : "false";
        collapseBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
        collapseBtn.textContent = collapsed ? "Expand" : "Collapse";
        if (collapsed) {
          hidePreviewTooltip(false);
          closePreviewMenu(true);
        } else {
          requestAnimationFrame(() => {
            if (!collapsed && barEl.isConnected) {
              syncPreviewMetalCanvas(
                lastRenderedSettings ?? getCurrentSettings(),
                lastEffectiveDark,
                lastSurfaceBarHex,
              );
            }
          });
        }
      },
    },
  });

  const telemetryWcagEl = el("span", {
    className: "telemetry-wcag",
    text: "AAA 12.6:1",
  });
  const telemetrySpecEl = el("span", {
    className: "telemetry-spec",
    text: "Edge · 34px · 12px · r8",
  });
  const telemetryBudgetValEl = el("span", { text: "0 / 8,192 B" });
  const telemetryBudgetFillEl = el("div", { className: "telemetry-budget-fill" });

  const stageTelemetry = el(
    "div",
    { className: "stage-telemetry", attrs: { "aria-label": "Live preview telemetry" } },
    el("div", { className: "stage-telemetry-row" }, telemetryWcagEl, telemetrySpecEl),
    el(
      "div",
      { className: "telemetry-budget" },
      el(
        "div",
        { className: "telemetry-budget-head" },
        el("span", { text: "storage.sync budget" }),
        telemetryBudgetValEl,
      ),
      el("div", { className: "telemetry-budget-track" }, telemetryBudgetFillEl),
    ),
  );

  const previewCard = el(
    "section",
    {
      className: "preview-card",
      dataset: { collapsed: "false", menuOpen: "false", menuKind: "none" },
      attrs: { "aria-label": "Live interactive Hover Bar preview" },
    },
    el(
      "div",
      { className: "preview-head" },
      el(
        "div",
        { className: "preview-meta" },
        el("span", { className: "preview-live-dot" }),
        summaryEl,
      ),
      el(
        "div",
        { className: "preview-controls" },
        backdropGroup,
        menuToggleBtn,
        extToggleBtn,
        ctxToggleBtn,
        testRevealBtn,
        collapseBtn,
      ),
    ),
    stageWrap,
    stageTelemetry,
  );
  syncPreviewMenuOpenAttr = () => {
    const isOpen = openMenuKind !== "none" && !dropdownMenu.hidden;
    previewCard.dataset.menuOpen = isOpen ? "true" : "false";
    previewCard.dataset.menuKind = isOpen ? openMenuKind : "none";
  };

  let lastFolderIconStyle: FolderIconStyle = getCurrentSettings().folderIconStyle;
  let lastRenderedSettings: Settings | null = null;
  let lastEffectiveDark = false;
  let lastSurfaceBarHex: string | undefined;
  let metalResizeRaf: number | null = null;

  const syncPreviewMetalCanvas = (s: Settings, effectiveDark: boolean, surfaceBarHex?: string) => {
    if (s.visualStyle === "high-contrast" || previewRoot.dataset.deadZone === "true") {
      clearSurfaceCanvas(previewMetalCanvas);
      return;
    }
    const finish = getSurfaceFinishForSettings(s, effectiveDark);
    if (!finish) {
      clearSurfaceCanvas(previewMetalCanvas);
      return;
    }
    const rect = barEl.getBoundingClientRect();
    const widthCss = Math.round(
      barEl.clientWidth > 16
        ? barEl.clientWidth
        : rect.width > 16
          ? rect.width
          : clipWrap.clientWidth || 360,
    );
    const heightCss = Math.round(
      barEl.clientHeight > 12
        ? barEl.clientHeight
        : rect.height > 12
          ? rect.height
          : s.barHeightPx || 34,
    );
    const bgAlpha = Math.max(0.55, Math.min(0.98, s.glassOpacityPct / 100));
    const isDirectMetalPreset = s.themeSurfaceMode === "preset" && isMetalFinishId(s.themePresetId);
    const resolvedFallbackHex = surfaceBarHex ?? lastSurfaceBarHex;
    const customBaseHex =
      finish.kind === "metal" && !isDirectMetalPreset
        ? s.themeSurfaceMode === "custom"
          ? sanitizeAccentHex(s.customBarHex, DEFAULT_SETTINGS.customBarHex)
          : resolvedFallbackHex
        : undefined;
    renderSurfaceBarToCanvas(previewMetalCanvas, finish, {
      widthCss,
      heightCss,
      dpr: Math.min(2, window.devicePixelRatio || 1),
      glassAlpha: s.visualStyle === "glass" ? bgAlpha : undefined,
      customBaseHex,
      showChamfer: s.depth3d !== "flat",
    });
  };

  let barResizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver === "function") {
    barResizeObserver = new ResizeObserver(() => {
      if (collapsed || !barEl.isConnected) return;
      if (metalResizeRaf !== null) return;
      metalResizeRaf = requestAnimationFrame(() => {
        metalResizeRaf = null;
        if (!collapsed && barEl.isConnected) {
          syncPreviewMetalCanvas(
            lastRenderedSettings ?? getCurrentSettings(),
            lastEffectiveDark,
            lastSurfaceBarHex,
          );
        }
      });
    });
    barResizeObserver.observe(barEl);
    window.addEventListener(
      "pagehide",
      () => {
        if (metalResizeRaf !== null) {
          cancelAnimationFrame(metalResizeRaf);
          metalResizeRaf = null;
        }
        barResizeObserver?.disconnect();
        barResizeObserver = null;
      },
      { once: true },
    );
  }

  const update = (s: Settings) => {
    const surfaceTokens = resolveEffectiveSurfaceTokens(s, getBrowserTheme(), getPrefersDark());
    const isDarkBar = surfaceTokens
      ? surfaceTokens.isDark
      : s.themeMode === "dark" || (s.themeMode === "auto" && getPrefersDark());
    lastRenderedSettings = s;
    lastEffectiveDark = isDarkBar;
    if (surfaceTokens) {
      applySurfaceTokensToElement(previewRoot, surfaceTokens, s.matchDropdownTheme);
    } else {
      clearSurfaceTokensFromElement(previewRoot);
    }
    const accentTokens = deriveAccentTokens(
      s.accentPreset,
      s.accentCustomHex,
      isDarkBar,
      surfaceTokens?.barRgbTuple,
    );

    // Exact attribute parity with HoverBarUI.applyAppearance() in src/content/bar-ui.ts
    previewRoot.dataset.preview = "true";
    previewRoot.dataset.theme = isDarkBar ? "dark" : "light";
    previewRoot.dataset.surfaceMode = surfaceTokens
      ? s.themeSurfaceMode === "auto"
        ? "custom"
        : s.themeSurfaceMode
      : "auto";
    previewRoot.dataset.texture = s.visualStyle === "high-contrast" ? "smooth" : s.surfaceTexture;
    previewRoot.dataset.matchDropdown = String(s.matchDropdownTheme);
    previewRoot.dataset.deadZone = String(Boolean(surfaceTokens?.inDeadZone));
    previewRoot.dataset.menuDeadZone = String(Boolean(surfaceTokens?.menuInDeadZone));
    previewRoot.dataset.barInset = s.barMaxWidthPct < 100 ? "true" : "false";
    previewRoot.dataset.style = s.visualStyle;
    previewRoot.dataset.layout = s.barLayout;
    previewRoot.dataset.shadow = s.shadowPreset;
    previewRoot.dataset.depth = s.depth3d;
    previewRoot.dataset.motionStyle = s.motionStyle;
    previewRoot.dataset.tint = String(s.glassTint);
    previewRoot.dataset.density = s.density;
    previewRoot.dataset.align = s.barAlignment;
    previewRoot.dataset.overflowMode = s.overflowMode;
    previewRoot.dataset.motion = s.motionStyle === "off" || s.animationMs === 0 ? "off" : "on";
    previewRoot.dataset.showFavicons = s.showFavicons ? "true" : "false";
    previewRoot.dataset.menuDensity = s.menuItemDensity;

    if (s.folderIconStyle !== lastFolderIconStyle) {
      lastFolderIconStyle = s.folderIconStyle;
      const folderIcons = previewRoot.querySelectorAll<HTMLElement>(
        '.hb-item-icon[data-folder="true"]',
      );
      for (const iconEl of folderIcons) {
        clearNode(iconEl);
        iconEl.appendChild(makeFolderSvg(15, s.folderIconStyle));
      }
    }

    if (canUseHoverPill(s)) {
      itemsTrack.dataset.pillReady = "true";
    } else {
      delete itemsTrack.dataset.pillReady;
      clearHoverPill();
    }

    if (
      getReducedMotion() ||
      s.motionStyle === "off" ||
      s.animationMs === 0 ||
      s.depth3d === "flat" ||
      s.visualStyle === "high-contrast"
    ) {
      resetBarSheen();
    }

    const showHandle = s.showMicroHandle || s.triggerMode === "micro-handle";
    previewRoot.dataset.hasHandle = showHandle ? "true" : "false";
    microHandle.hidden = !showHandle;

    // Exact CSS custom property parity with HoverBarUI.applyAppearance() + v2.0 tokens
    const bgAlpha = Math.max(0.55, Math.min(0.98, s.glassOpacityPct / 100));
    const menuAlpha = Math.min(0.98, Math.round((bgAlpha + 0.07) * 100) / 100);
    const fontSize = s.fontSizePx;
    const lineHeight = fontSize + 4;
    const subFontSize = Math.max(10, fontSize - 2);
    const effectiveBorderStyle: BarBorderStyle =
      s.barBorderStyle === "none" || !s.showHairlineBorder || s.barBorderWidthPx === 0
        ? "none"
        : s.barBorderStyle;
    const effectiveBorderW = effectiveBorderStyle === "none" ? 0 : s.barBorderWidthPx;

    previewRoot.dataset.barBorder = effectiveBorderStyle;
    previewRoot.dataset.bottomOutline = s.showBarBottomOutline ? "true" : "false";
    previewRoot.style.setProperty("--hb-blur", `${s.glassBlurPx}px`);
    previewRoot.style.setProperty("--hb-bg-alpha", String(bgAlpha));
    previewRoot.style.setProperty("--hb-menu-alpha", String(menuAlpha));
    previewRoot.style.setProperty("--hb-radius", `${s.cornerRadiusPx}px`);
    previewRoot.style.setProperty(
      "--hb-item-radius",
      `min(${s.itemRadiusPx}px, calc(var(--hb-item-h) * 0.5))`,
    );
    previewRoot.style.setProperty("--hb-border-width", `${effectiveBorderW}px`);
    previewRoot.style.setProperty("--hb-border-w", `${effectiveBorderW}px`);
    if (effectiveBorderStyle === "none") {
      previewRoot.style.setProperty("--hb-bar-border-color", "transparent");
    } else if (effectiveBorderStyle === "accent") {
      previewRoot.style.setProperty("--hb-bar-border-color", accentTokens.accent);
    } else if (effectiveBorderStyle === "custom") {
      const customHex = sanitizeOptionalHex(s.barBorderCustomHex);
      if (customHex) {
        previewRoot.style.setProperty("--hb-bar-border-color", customHex);
      } else {
        previewRoot.style.removeProperty("--hb-bar-border-color");
      }
    } else {
      previewRoot.style.removeProperty("--hb-bar-border-color");
    }
    previewRoot.style.setProperty(
      "--hb-dock-top",
      s.barLayout === "floating" ? `${s.floatingOffsetYPx}px` : "0px",
    );
    previewRoot.style.setProperty("--hb-height", `${s.barHeightPx}px`);
    previewRoot.style.setProperty("--hb-bar-max-w-pct", `${s.barMaxWidthPct}%`);
    previewRoot.style.setProperty("--hb-bar-pad-x", `${s.barPaddingXPx}px`);
    previewRoot.style.setProperty("--hb-font-size", `${fontSize}px`);
    previewRoot.style.setProperty("--hb-font-weight", FONT_WEIGHT_CSS_VALUES[s.fontWeight]);
    previewRoot.style.setProperty("--hb-line-height", `${lineHeight}px`);
    previewRoot.style.setProperty("--hb-font-size-sub", `${subFontSize}px`);
    previewRoot.style.setProperty("--hb-icon-size", `${s.iconSizePx}px`);
    previewRoot.style.setProperty("--hb-item-pad-x", `${s.itemPaddingXPx}px`);
    previewRoot.style.setProperty("--hb-item-gap", `${s.itemGapPx}px`);
    previewRoot.style.setProperty("--hb-item-max-w-setting", `${s.itemMaxWidthPx}px`);
    previewRoot.style.setProperty("--hb-menu-max-w", `${s.menuMaxWidthPx}px`);
    previewRoot.style.setProperty("--hb-anim", `${s.animationMs}ms`);
    const shadowScale = Math.max(0.5, Math.min(1.5, s.shadowIntensityPct / 100));
    previewRoot.style.setProperty("--hb-shadow-scale", shadowScale.toFixed(2));
    previewRoot.style.removeProperty("--hb-shadow-bar");
    previewRoot.style.removeProperty("--hb-shadow-menu");

    applyAccentTokensToElement(previewRoot, accentTokens, "--hb-");
    if (surfaceTokens && s.matchDropdownTheme) {
      const menuAccentTokens = deriveAccentTokens(
        s.accentPreset,
        s.accentCustomHex,
        surfaceTokens.menuIsDark,
        surfaceTokens.menuRgbTuple,
      );
      applyMenuAccentTokensToElement(previewRoot, menuAccentTokens);
    } else {
      applyMenuAccentTokensToElement(previewRoot, null);
    }

    syncThemeEffectsStage(previewFxStage, s);
    lastSurfaceBarHex = surfaceTokens?.barBg;
    syncPreviewMetalCanvas(s, isDarkBar, lastSurfaceBarHex);

    workspaceBtn.hidden = !s.showWorkspaceSwitcher;
    extensionsBtn.hidden = !s.showExtensionsButton;
    searchBtn.hidden = !s.showSearchButton;
    quickBookmarkBtn.hidden = !s.showQuickBookmarkButton;
    pinBtn.hidden = !s.showPinButton;
    settingsBtn.hidden = !s.showSettingsButton;
    actionsCluster.hidden =
      !s.showExtensionsButton &&
      !s.showSearchButton &&
      !s.showQuickBookmarkButton &&
      !s.showPinButton &&
      !s.showSettingsButton;
    renderPreviewPinnedCluster(s, false);
    syncCtxToggleBtn(s);

    for (const badge of folderBadges) {
      badge.hidden = !s.showFolderBadges;
    }

    if (activePillItem && hoverPill.dataset.visible === "true") {
      const pillTarget = activePillItem;
      requestAnimationFrame(() => {
        if (activePillItem === pillTarget && pillTarget.isConnected) {
          syncHoverPillToItem(pillTarget, true);
        }
      });
    }

    if (openMenuKind === "context" && !dropdownMenu.hidden) {
      renderPreviewContextMenuItems(s);
      requestAnimationFrame(() => {
        if (openMenuKind === "context" && !dropdownMenu.hidden) {
          positionPreviewMenuAtX(
            contextMenuAnchorRight || contextMenuX === null ? clipWrap.clientWidth : contextMenuX,
          );
        }
      });
    } else if (openMenuKind === "extensions" && !dropdownMenu.hidden) {
      renderPreviewExtensions(s);
      requestAnimationFrame(() => {
        positionPreviewExtensionsMenu();
      });
    } else if (openMenuKind === "folder" && openFolderAnchor && !dropdownMenu.hidden) {
      const anchor = openFolderAnchor;
      requestAnimationFrame(() => {
        if (openMenuKind === "folder" && openFolderAnchor === anchor && !dropdownMenu.hidden) {
          positionPreviewMenu(anchor);
        }
      });
    }

    if (s.tooltipMode === "off") {
      hidePreviewTooltip(false);
    } else if (activeTooltipTarget && !previewTooltipEl.hidden) {
      const liveTarget = activeTooltipTarget;
      renderPreviewTooltip(liveTarget, s);
      requestAnimationFrame(() => {
        if (activeTooltipTarget === liveTarget && !previewTooltipEl.hidden) {
          renderPreviewTooltip(liveTarget, getCurrentSettings());
        }
      });
    }

    const activeTexture =
      s.visualStyle !== "high-contrast" && s.surfaceTexture !== "smooth"
        ? `${TEXTURE_STAGE_LABELS[s.surfaceTexture]} · `
        : "";
    stageTagEl.textContent = `${activeTexture}${DEPTH_STAGE_LABELS[s.depth3d]} · ${MOTION_STAGE_LABELS[s.motionStyle]}`;

    const activeThemePreset =
      s.themeSurfaceMode === "preset" ? BROWSER_THEME_PRESET_MAP.get(s.themePresetId) : undefined;
    const themeTag =
      s.visualStyle === "high-contrast"
        ? SHADOW_LABELS[s.shadowPreset]
        : activeThemePreset
          ? formatThemePresetDisplayName(activeThemePreset)
          : s.themeSurfaceMode === "custom"
            ? `Custom ${sanitizeAccentHex(s.customBarHex, DEFAULT_SETTINGS.customBarHex)}`
            : SHADOW_LABELS[s.shadowPreset];
    const summaryText = `Live Preview · ${LAYOUT_LABELS[s.barLayout]} · ${STYLE_LABELS[s.visualStyle]} · ${themeTag}`;
    summaryEl.textContent = summaryText;
    summaryEl.title = summaryText;

    // Stage Telemetry Strip: live WCAG contrast, active geometry summary, storage.sync byte budget
    const telemetryTokens =
      surfaceTokens ??
      deriveSurfaceThemeTokens(isDarkBar ? "#292a2d" : "#ffffff", "", "", isDarkBar);
    const barCr = s.visualStyle === "high-contrast" ? 21.0 : telemetryTokens.barTextContrast;
    const wcagGrade = barCr >= 7.0 ? "AAA" : "AA";
    telemetryWcagEl.textContent = `${wcagGrade} ${barCr.toFixed(1)}:1`;
    telemetryWcagEl.title = `Bar text contrast ${barCr.toFixed(1)}:1 · Menu text ${telemetryTokens.menuTextContrast.toFixed(1)}:1`;

    telemetrySpecEl.textContent = `${LAYOUT_LABELS[s.barLayout]} · ${s.barHeightPx}px · ${s.fontSizePx}px · r${s.itemRadiusPx}`;

    const syncBytes = JSON.stringify(s).length;
    const pct = Math.min(
      100,
      Math.max(2, Math.round((syncBytes / SYNC_STORAGE_BUDGET_BYTES) * 100)),
    );
    telemetryBudgetValEl.textContent = `${syncBytes.toLocaleString()} / 8,192 B`;
    telemetryBudgetFillEl.style.width = `${pct}%`;
  };

  const setExtensionsState = (state: ExtensionsStatePayload | null) => {
    liveExtState = state;
    const cur = getCurrentSettings();
    renderPreviewPinnedCluster(cur, true);
    if (openMenuKind === "extensions" && !dropdownMenu.hidden) {
      renderPreviewExtensions(cur);
    }
  };

  const setItems = (nextItems: BookmarkNode[]) => {
    rebuildPreviewItems(nextItems, false);
  };

  const toggleFolderMenu = () => {
    menuToggleBtn.click();
  };

  const flashTooltip = (s: Settings) => {
    if (s.tooltipMode === "off") {
      hidePreviewTooltip(false);
      return;
    }
    if (collapsed) {
      collapsed = false;
      stageWrap.hidden = false;
      previewCard.dataset.collapsed = "false";
      collapseBtn.setAttribute("aria-expanded", "true");
      collapseBtn.textContent = "Collapse";
    }
    closePreviewMenu(true);
    const target = firstBookmarkTooltipTarget ?? firstItemTooltipTarget;
    if (!target) return;
    clearTooltipTimers();
    activeTooltipTarget = target;
    tooltipIsFlashing = true;
    renderPreviewTooltip(target, s);
    requestAnimationFrame(() => {
      if (activeTooltipTarget === target && !previewTooltipEl.hidden) {
        renderPreviewTooltip(target, getCurrentSettings());
      }
    });
    tooltipFlashTimer = window.setTimeout(() => {
      tooltipFlashTimer = null;
      if (tooltipIsFlashing) {
        hidePreviewTooltip(false);
      }
    }, TOOLTIP_FLASH_MS);
  };

  return {
    cardEl: previewCard,
    update,
    replayReveal,
    setExtensionsState,
    setItems,
    flashTooltip,
    toggleFolderMenu,
  };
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
      statusActionBtn.textContent = opts.actionLabel;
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

  let activeShortcutRecorderBtn: HTMLButtonElement | null = null;

  const preview = createLivePreview(
    initState.items,
    () => darkMedia.matches,
    () => reducedMotionMedia.matches,
    () => settings,
    () => currentBrowserTheme,
    () => activeShortcutRecorderBtn !== null,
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
  // 1. Left Navigation Rail (Brand, Studio Theme Swatches, Search, 3 Groups × 6 Tabs)
  // ============================================================================
  const initialHash = window.location.hash.replace(/^#/, "");
  const initialExtSubTab = parseExtensionsHash(initialHash);
  const aliasedInitial = HASH_TAB_ALIASES[initialHash];
  let activeTab: TabId = initialExtSubTab
    ? "bookmarks"
    : isTabId(initialHash)
      ? initialHash
      : aliasedInitial
        ? aliasedInitial
        : "appearance";

  const wsTabBadge = el("span", {
    className: "tab-badge",
    text: `${settings.workspaceFolderIds.length}/${MAX_WORKSPACES}`,
  });
  const sitesTabBadge = el("span", {
    className: "tab-badge",
    text: String(Object.keys(settings.siteRules).length),
  });

  const tabDefinitions: ReadonlyArray<{
    id: TabId;
    label: string;
    group?: string;
    badge?: HTMLElement;
  }> = [
    { id: "appearance", label: "Appearance", group: "APPEARANCE" },
    { id: "behavior", label: "Behavior & Motion", group: "EXPERIENCE" },
    { id: "bookmarks", label: "Bookmarks & Actions" },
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
    });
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
    el(
      "span",
      { className: "sidebar-search-icon" },
      svgIcon(
        [
          { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
          { tag: "line", attrs: { x1: "20", y1: "20", x2: "16.65", y2: "16.65" } },
        ],
        14,
      ),
    ),
    searchInput,
    el("span", { className: "sidebar-search-kbd", text: "/", attrs: { "aria-hidden": "true" } }),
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
    );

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
        el("span", {
          className: "version-chip",
          text: `v${shortVer}`,
          title: `Hover Bar v${manifestVer}`,
        }),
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
        initState.wasmActive ? "Rust/WASM Background Engine Active" : "TS Fallback Engine Active",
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
        "Open Playground",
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
    const modPill = el("span", {
      className: "studio-mod-pill",
      dataset: { modified: "false" },
      text: "Defaults",
    });
    const resetSectionBtn = el("button", {
      className: "btn btn-sm studio-reset-section-btn",
      type: "button",
      text: "Reset Section",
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
    }) as HTMLButtonElement;

    const actionsWrap =
      keys.length > 0
        ? el("div", { className: "studio-page-actions" }, modPill, resetSectionBtn)
        : null;

    if (keys.length > 0) {
      syncControlFns.push((s) => {
        const count = countSectionModifications(tabId, s);
        modPill.dataset.modified = count > 0 ? "true" : "false";
        modPill.textContent = count === 0 ? "All defaults" : `${count} modified`;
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
        el("span", { text: title }),
        el(
          "span",
          { className: "studio-drawer-meta" },
          el("span", { text: metaText }),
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
      const btn = el("button", {
        className: "seg-option",
        type: "button",
        text,
        attrs: {
          role: "radio",
          "aria-checked": selected ? "true" : "false",
          tabindex: selected ? "0" : "-1",
        },
        on: {
          click: () => selectOption(val),
        },
      });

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
      attrs: {
        min: String(min),
        max: String(max),
        step: String(step),
        "aria-valuetext": formatValue(currentSettingVal),
      },
    }) as HTMLInputElement;
    input.value = String(toSlider(currentSettingVal));
    const valEl = el("span", { className: "range-val", text: formatValue(currentSettingVal) });

    // 60fps live preview scrubbing on `input` (zero RPC overhead while dragging!)
    input.addEventListener("input", () => {
      const mapped = fromSlider(Number(input.value));
      const formatted = formatValue(mapped);
      valEl.textContent = formatted;
      input.setAttribute("aria-valuetext", formatted);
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
      el("div", { className: "range-wrap" }, input, valEl),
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
  const saveCustomLookBtn = el("button", {
    className: "btn btn-primary btn-sm",
    id: "hb-save-custom-look-btn",
    type: "button",
    text: "Save Current Look",
  }) as HTMLButtonElement;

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
        el("span", { text: look.name }),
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
  registerCard(
    "appearance",
    presetsCard,
    `curated presets saved custom looks snapshot ${CURATED_VISUAL_PRESETS.map((p) => `${p.name} ${p.tagline} ${DEPTH_STAGE_LABELS[p.patch.depth3d]} ${MOTION_STAGE_LABELS[p.patch.motionStyle]}`).join(" ")}`,
  );
  syncControlFns.push((s) => syncPresetCards(s));
  appearancePanel.appendChild(presetsCard);

  // 3A-1b. Settings Theme Visual Card Picker (6 Themes)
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
    );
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

  const studioThemeCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Settings Theme" }),
      el("span", { className: "card-sub", text: "6 themes · Browser & OS sync" }),
    ),
  );
  const studioThemeRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, studioThemeLabel, studioThemeDesc),
    studioThemeGrid,
  );
  studioThemeCard.appendChild(studioThemeRow);
  registerCard(
    "appearance",
    studioThemeCard,
    "settings theme appearance warm obsidian warm paper architectural dark light browser match os auto popup welcome",
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: studioThemeCard,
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
  });
  appearancePanel.appendChild(studioThemeCard);

  // 3A-2. Hover Bar Themes & Surface Material Card
  const themeMatchCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Hover Bar Themes & Surface Material" }),
      el("span", {
        className: "card-sub",
        text: "71 Procedural PBR Finishes · 37 Families · 17 Legacy",
      }),
    ),
  );
  registerCard("appearance", themeMatchCard);

  // Row 1 — Browser Theme Matching Mode
  themeMatchCard.appendChild(
    makeSegmentedRow(
      "appearance",
      themeMatchCard,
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

  // Block 2 — Categorized Hover Bar Theme Gallery (Families 37 / All Editions 71)
  const swatchBlockLabelId = `hb-theme-swatches-${++controlCounter}`;
  const swatchBlockLabel = el("span", {
    id: swatchBlockLabelId,
    className: "row-label",
    text: "Hover Bar Theme Gallery",
  });
  const swatchBlockDesc = el("span", {
    className: "row-desc",
    text: "Procedural PBR metals & tactile materials pairing surfaces, dropdowns & accents.",
  });

  let activeGalleryViewMode: ThemeGalleryViewMode = "families";
  let activeThemeCatFilter: ThemeCategoryFilter = "all";
  let activeSettingsSearchTokens: string[] = [];
  const themeCatFilterBtns = new Map<ThemeCategoryFilter, HTMLButtonElement>();
  const themeCatCountEls = new Map<ThemeCategoryFilter, HTMLElement>();
  const themeCatFilterBar = el("div", {
    className: "theme-cat-filter-bar",
    attrs: { role: "group", "aria-label": "Filter themes by category" },
  });

  const themeViewModeBtns = new Map<ThemeGalleryViewMode, HTMLButtonElement>();
  const themeViewModeBar = el("div", {
    id: "hb-theme-view-mode",
    className: "theme-view-mode",
    attrs: { role: "group", "aria-label": "Theme gallery view mode" },
  });

  const themeGalleryToolbar = el(
    "div",
    { className: "theme-gallery-toolbar" },
    themeCatFilterBar,
    themeViewModeBar,
  );

  const themeSwatchGrid = el("div", {
    id: "hb-theme-swatch-grid",
    className: "theme-swatch-grid",
    attrs: { role: "radiogroup", "aria-labelledby": swatchBlockLabelId },
  });
  const themeChipBtns = new Map<BrowserThemePresetId, HTMLButtonElement>();
  const themeChipCanvases = new Map<BrowserThemePresetId, HTMLCanvasElement>();
  const themeChipEditionPills = new Map<BrowserThemePresetId, HTMLElement>();
  const themePresetSearchHaystack = new Map<BrowserThemePresetId, string>(
    BROWSER_THEME_PRESETS.map((p) => [p.id, buildThemePresetSearchHaystack(p)]),
  );

  const getActiveGalleryPool = (): readonly BrowserThemePreset[] =>
    activeGalleryViewMode === "editions" ? ALL_PBR_GALLERY_PRESETS : PRIMARY_THEME_PRESETS;

  const getPresetsForCategory = (
    cat: ThemeCategoryFilter,
    pool: readonly BrowserThemePreset[] = getActiveGalleryPool(),
  ): readonly BrowserThemePreset[] => {
    if (cat === "all") return pool;
    if (cat === "metals") return BRUSHED_METAL_PRESETS;
    return pool.filter((p) => p.category === cat);
  };

  const getVisibleThemePresets = (): readonly BrowserThemePreset[] => {
    if (activeSettingsSearchTokens.length > 0) {
      const tokenMatches = ALL_PBR_GALLERY_PRESETS.filter((p) => {
        const hay = themePresetSearchHaystack.get(p.id) ?? "";
        return activeSettingsSearchTokens.every((tok) => hay.includes(tok));
      });
      if (tokenMatches.length === 0) return getActiveGalleryPool();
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
      return tokenMatches;
    }
    return getPresetsForCategory(activeThemeCatFilter);
  };

  const swatchDpr = Math.min(2, window.devicePixelRatio || 1);
  let lastSwatchDomOrderKey = "";

  const syncThemeCategoryCounts = () => {
    const pool = getActiveGalleryPool();
    for (const cat of THEME_CATEGORY_FILTER_ORDER) {
      const countEl = themeCatCountEls.get(cat);
      if (countEl) {
        countEl.textContent = `(${getPresetsForCategory(cat, pool).length})`;
      }
    }
  };

  const syncThemeChipStates = (s: Settings) => {
    const isSearching = activeSettingsSearchTokens.length > 0;
    themeGalleryToolbar.hidden = isSearching;
    themeCatFilterBar.hidden = isSearching;
    themeViewModeBar.hidden = isSearching;
    themeSwatchGrid.dataset.galleryView = activeGalleryViewMode;

    const visiblePresets = getVisibleThemePresets();
    const visibleSet = new Set(visiblePresets.map((p) => p.id));

    const orderedIds: BrowserThemePresetId[] =
      !isSearching && activeThemeCatFilter !== "metals"
        ? ALL_PBR_GALLERY_PRESETS.map((p) => p.id)
        : [
            ...visiblePresets.map((p) => p.id),
            ...ALL_PBR_GALLERY_PRESETS.filter((p) => !visibleSet.has(p.id)).map((p) => p.id),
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

    const activePreset =
      s.themeSurfaceMode === "preset" ? BROWSER_THEME_PRESET_MAP.get(s.themePresetId) : undefined;
    const isFamiliesMode = !isSearching && activeGalleryViewMode === "families";

    let anyVisibleChecked = false;
    let firstVisibleBtn: HTMLButtonElement | undefined;
    for (const id of orderedIds) {
      const btn = themeChipBtns.get(id);
      if (!btn) continue;
      const preset = BROWSER_THEME_PRESET_MAP.get(id);
      const isVisible = visibleSet.has(id);
      btn.hidden = !isVisible;
      if (isVisible && !firstVisibleBtn) {
        firstVisibleBtn = btn;
      }

      const isPrimaryUpgraded = Boolean(
        preset?.familyId && preset.pbrFinishId && preset.editionRank === 1,
      );
      const activeEditionInFamily =
        isFamiliesMode &&
        isPrimaryUpgraded &&
        activePreset &&
        !activePreset.isLegacy &&
        activePreset.familyId === preset?.familyId
          ? activePreset
          : null;

      const checked = isVisible
        ? isFamiliesMode && isPrimaryUpgraded
          ? Boolean(activeEditionInFamily)
          : s.themeSurfaceMode === "preset" && s.themePresetId === id
        : false;

      if (checked && isVisible) {
        anyVisibleChecked = true;
      }
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked && isVisible ? 0 : -1;

      // Sync miniature procedural PBR canvas (live-updates family card to active Ed. #2/#3 in Families mode;
      // lazily paints secondary edition canvases the first time they become visible)
      if (isVisible && preset) {
        const chipCanvas = themeChipCanvases.get(id);
        if (chipCanvas) {
          const displayPreset = activeEditionInFamily ?? preset;
          const finish = getSurfaceFinishDescriptorForPreset(displayPreset.id);
          if (finish) {
            renderSurfaceSwatchToCanvas(chipCanvas, finish, 160, 44, swatchDpr);
            if (finish.kind === "pbr") {
              btn.dataset.pbrFinish = finish.id;
            }
          }
        }
      }

      // Sync inline 3-Editions / active edition pill inside .theme-chip-meta
      const editionPill = themeChipEditionPills.get(id);
      if (editionPill && preset?.editionRank) {
        if (isPrimaryUpgraded && isFamiliesMode) {
          if (activeEditionInFamily?.editionRank === 2) {
            editionPill.textContent = "Ed. #2";
            editionPill.dataset.activeEdition = "2";
            editionPill.title = `Edition #2 of 3 active · ${activeEditionInFamily.editionName ?? ""}`;
          } else if (activeEditionInFamily?.editionRank === 3) {
            editionPill.textContent = "Ed. #3";
            editionPill.dataset.activeEdition = "3";
            editionPill.title = `Edition #3 of 3 active · ${activeEditionInFamily.editionName ?? ""}`;
          } else if (activeEditionInFamily?.editionRank === 1) {
            editionPill.textContent = "Ed. 1/3";
            editionPill.dataset.activeEdition = "1";
            editionPill.title = `Edition #1 of 3 active · ${activeEditionInFamily.editionName ?? ""}`;
          } else {
            editionPill.textContent = "3 Editions";
            delete editionPill.dataset.activeEdition;
            editionPill.title = "3 blind-jury PBR editions available";
          }
        } else {
          editionPill.textContent = `Ed. #${preset.editionRank}`;
          if (checked) {
            editionPill.dataset.activeEdition = String(preset.editionRank);
          } else {
            delete editionPill.dataset.activeEdition;
          }
          editionPill.title = preset.editionName
            ? `Edition #${preset.editionRank} · ${preset.editionName}`
            : `Edition #${preset.editionRank}`;
        }
      }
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
    syncThemeChipStates(settings);
  };

  const setGalleryViewMode = (nextMode: ThemeGalleryViewMode) => {
    if (activeGalleryViewMode === nextMode) return;
    activeGalleryViewMode = nextMode;
    for (const [mode, btn] of themeViewModeBtns) {
      btn.setAttribute("aria-pressed", mode === nextMode ? "true" : "false");
    }
    syncThemeCategoryCounts();
    syncThemeChipStates(settings);
  };

  for (const [mode, label] of [
    ["families", `Families (${PRIMARY_THEME_PRESETS.length})`],
    ["editions", `All Editions (${ALL_PBR_GALLERY_PRESETS.length})`],
  ] as const) {
    const viewBtn = el("button", {
      className: "theme-view-mode-btn",
      type: "button",
      dataset: { galleryView: mode },
      attrs: { "aria-pressed": mode === activeGalleryViewMode ? "true" : "false" },
      text: label,
      on: {
        click: () => setGalleryViewMode(mode),
      },
    });
    themeViewModeBtns.set(mode, viewBtn);
    themeViewModeBar.appendChild(viewBtn);
  }

  for (const cat of THEME_CATEGORY_FILTER_ORDER) {
    const count = getPresetsForCategory(cat).length;
    const labelText = cat === "all" ? "All" : THEME_CATEGORY_LABELS[cat];
    const countSpan = el("span", { className: "theme-cat-count", text: `(${count})` });
    themeCatCountEls.set(cat, countSpan);
    const filterBtn = el(
      "button",
      {
        className: "theme-cat-filter-btn",
        type: "button",
        dataset: { themeCatFilter: cat },
        attrs: { "aria-pressed": cat === activeThemeCatFilter ? "true" : "false" },
        on: {
          click: () => setThemeCategoryFilter(cat),
        },
      },
      labelText,
      countSpan,
    );
    themeCatFilterBtns.set(cat, filterBtn);
    themeCatFilterBar.appendChild(filterBtn);
  }

  for (let i = 0; i < ALL_PBR_GALLERY_PRESETS.length; i++) {
    const swatch = ALL_PBR_GALLERY_PRESETS[i];
    if (!swatch) continue;

    const isSecondaryEdition = Boolean(swatch.editionRank && swatch.editionRank > 1);
    const isUpgradedPrimary = Boolean(
      swatch.familyId && swatch.pbrFinishId && swatch.editionRank === 1,
    );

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
      // Render all 37 primary cards immediately on init; secondary (-e2/-e3) cards paint lazily on reveal
      if (!isSecondaryEdition) {
        renderSurfaceSwatchToCanvas(surfaceCanvas, finishDesc, 160, 44, swatchDpr);
      }
      themeChipCanvases.set(swatch.id, surfaceCanvas);
    }

    const overallJuryRank = swatch.juryRank ?? swatch.nonMetalJuryRank;
    const juryBadge = overallJuryRank
      ? el("span", {
          className: "theme-chip-jury-badge",
          dataset: {
            rank: String(overallJuryRank),
            collection: swatch.juryRank ? "metals" : "non-metal",
          },
          text: `Top 5 · #${overallJuryRank}`,
        })
      : null;

    const previewSwatch = el(
      "div",
      {
        className: "theme-chip-preview",
        dataset: { texture: swatch.surfaceTexture },
      },
      surfaceCanvas,
      el(
        "span",
        { className: "theme-chip-dots", attrs: { "aria-hidden": "true" } },
        el("span", { className: "theme-chip-accent-pill" }),
        el("span", { className: "theme-chip-dot-wide" }),
        el("span", { className: "theme-chip-dot" }),
      ),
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
    if (swatch.juryRank) {
      chipDataset.juryRank = String(swatch.juryRank);
    }
    if (swatch.nonMetalJuryRank) {
      chipDataset.nonMetalJuryRank = String(swatch.nonMetalJuryRank);
    }
    if (swatch.editionRank) {
      chipDataset.editionRank = String(swatch.editionRank);
    }
    if (isSecondaryEdition) {
      chipDataset.secondaryEdition = "true";
    }

    let editionsPillEl: HTMLElement | null = null;
    let chipMetaRow: HTMLElement | null = null;
    if (isUpgradedPrimary || isSecondaryEdition) {
      editionsPillEl = el("span", {
        className: "theme-chip-editions-pill",
        text: isUpgradedPrimary ? "3 Editions" : `Ed. #${swatch.editionRank}`,
      });
      themeChipEditionPills.set(swatch.id, editionsPillEl);
      const tierTag =
        isSecondaryEdition && swatch.editionTier
          ? el("span", {
              className: "theme-chip-tier-micro",
              text: THEME_EDITION_TIER_LABELS[swatch.editionTier],
            })
          : null;
      chipMetaRow = el("span", { className: "theme-chip-meta" }, editionsPillEl, tierTag);
    }

    const chipBtn = el(
      "button",
      {
        // Strictly keep `.theme-chip` on the 37 canonical family cards; secondary editions use `.theme-sub-chip`
        className: isSecondaryEdition ? "theme-sub-chip" : "theme-chip",
        type: "button",
        dataset: chipDataset,
        attrs: {
          role: "radio",
          "aria-checked": "false",
          tabindex: i === 0 ? "0" : "-1",
          ...(isSecondaryEdition ? { hidden: "" } : {}),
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
        el("span", {
          className: "theme-chip-cat-badge",
          dataset: { category: swatch.category },
          text: THEME_CATEGORY_BADGE_LABELS[swatch.category],
        }),
      ),
      el("span", { className: "theme-chip-tag", text: swatch.tagline }),
      chipMetaRow,
    );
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
  lastSwatchDomOrderKey = ALL_PBR_GALLERY_PRESETS.map((p) => p.id).join(",");

  // Block 2A — Museum-Grade "Top 3 Jury Editions" Picker (shown directly below swatch grid for all 17 upgraded families)
  const editionsTitleId = `hb-theme-editions-title-${++controlCounter}`;
  const editionsTitleEl = el("span", {
    id: editionsTitleId,
    className: "editions-title",
    text: "Top 3 Jury Editions",
  });
  const editionsBadgeEl = el("span", {
    className: "editions-header-pill",
    attrs: { hidden: "" },
  });
  const editionsDescEl = el("span", {
    className: "row-desc",
    text: "Blind World-Class Jury picks — compare Authentic Pure, Sculpted Tactile & Collector Atelier craft",
  });
  const editionsGrid = el("div", {
    className: "edition-card-grid",
    attrs: { role: "radiogroup", "aria-labelledby": editionsTitleId },
  });
  const editionsBlock = el(
    "div",
    {
      id: "hb-theme-editions-block",
      className: "theme-editions-block",
      attrs: { hidden: "" },
    },
    el(
      "div",
      { className: "editions-header" },
      el("div", { className: "editions-title-row" }, editionsTitleEl, editionsBadgeEl),
      editionsDescEl,
    ),
    editionsGrid,
  );

  let renderedEditionsFamilyId: BaseNonMetalThemeId | null = null;
  let renderedEditionBtns: Array<{
    preset: BrowserThemePreset;
    btn: HTMLButtonElement;
  }> = [];

  const buildEditionCardsForFamily = (familyId: BaseNonMetalThemeId) => {
    clearNode(editionsGrid);
    renderedEditionBtns = [];
    const familyEditions = UPGRADED_THEME_FAMILIES.get(familyId);
    if (!familyEditions) {
      renderedEditionsFamilyId = null;
      return;
    }

    const familyName = familyEditions[0].name;
    editionsTitleEl.textContent = `Top 3 Jury Editions · ${familyName}`;

    for (let idx = 0; idx < familyEditions.length; idx++) {
      const ed = familyEditions[idx];
      if (!ed?.pbrFinishId || !ed.editionRank) continue;

      const canvas = el("canvas", {
        className: "edition-card-canvas",
        attrs: { "aria-hidden": "true" },
      });
      renderSurfaceSwatchToCanvas(canvas, { kind: "pbr", id: ed.pbrFinishId }, 200, 52, swatchDpr);

      const medalText = `#${ed.editionRank} ${THEME_EDITION_MEDAL_LABELS[ed.editionRank]}${ed.juryScore !== undefined ? ` · ${ed.juryScore}` : ""}`;
      const medalBadge = el("span", {
        className: "edition-medal-badge",
        dataset: { rank: String(ed.editionRank) },
        text: medalText,
      });

      const checkEl = el(
        "span",
        { className: "edition-card-check", attrs: { "aria-hidden": "true" } },
        makeCheckSvg(10),
      );

      const previewEl = el(
        "div",
        {
          className: "edition-card-preview",
          dataset: { texture: ed.surfaceTexture },
        },
        canvas,
        medalBadge,
        checkEl,
      );

      const tierPill = ed.editionTier
        ? el("span", {
            className: "edition-tier-pill",
            dataset: { tier: ed.editionTier },
            text: THEME_EDITION_TIER_LABELS[ed.editionTier],
          })
        : null;

      const cardBtn = el(
        "button",
        {
          className: "edition-card",
          type: "button",
          dataset: {
            editionCard: ed.id,
            editionRank: String(ed.editionRank),
            ...(ed.editionTier ? { editionTier: ed.editionTier } : {}),
            dark: ed.isDark ? "true" : "false",
          },
          attrs: {
            role: "radio",
            "aria-checked": "false",
            tabindex: idx === 0 ? "0" : "-1",
          },
          on: {
            click: () => {
              void patch(
                {
                  themeSurfaceMode: "preset",
                  themePresetId: ed.id,
                  surfaceTexture: ed.surfaceTexture,
                  accentPreset: ed.suggestedAccent,
                },
                `Applied "${formatThemePresetDisplayName(ed)}"`,
              );
            },
          },
        },
        previewEl,
        el(
          "span",
          { className: "edition-card-body" },
          tierPill,
          el("span", { className: "edition-card-name", text: ed.editionName ?? ed.name }),
          el("span", {
            className: "edition-card-tagline",
            text: ed.tagline,
            title: ed.tagline,
          }),
        ),
      );
      cardBtn.style.setProperty("--chip-bar", ed.barHex);

      cardBtn.addEventListener("keydown", (ev) => {
        if (renderedEditionBtns.length === 0) return;
        let nextIdx = -1;
        if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
          nextIdx = (idx + 1) % renderedEditionBtns.length;
        } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
          nextIdx = (idx - 1 + renderedEditionBtns.length) % renderedEditionBtns.length;
        } else if (ev.key === "Home") {
          nextIdx = 0;
        } else if (ev.key === "End") {
          nextIdx = renderedEditionBtns.length - 1;
        }
        if (nextIdx >= 0) {
          ev.preventDefault();
          const target = renderedEditionBtns[nextIdx];
          if (target) {
            void patch(
              {
                themeSurfaceMode: "preset",
                themePresetId: target.preset.id,
                surfaceTexture: target.preset.surfaceTexture,
                accentPreset: target.preset.suggestedAccent,
              },
              `Applied "${formatThemePresetDisplayName(target.preset)}"`,
            );
            target.btn.focus();
          }
        }
      });

      editionsGrid.appendChild(cardBtn);
      renderedEditionBtns.push({ preset: ed, btn: cardBtn });
    }
    renderedEditionsFamilyId = familyId;
  };

  const syncThemeEditionsUi = (s: Settings) => {
    const familyId = getThemeFamilyId(s.themePresetId);
    const familyEditions =
      s.themeSurfaceMode === "preset"
        ? UPGRADED_THEME_FAMILIES.get(familyId as BaseNonMetalThemeId)
        : undefined;

    if (!familyEditions) {
      editionsBlock.hidden = true;
      return;
    }

    editionsBlock.hidden = false;
    editionsBlock.dataset.dimmed = s.visualStyle === "high-contrast" ? "true" : "false";

    if (renderedEditionsFamilyId !== familyId) {
      buildEditionCardsForFamily(familyId as BaseNonMetalThemeId);
    }

    const activeIsLegacy = isLegacyThemePresetId(s.themePresetId);
    const nonMetalRank = familyEditions[0].nonMetalJuryRank;
    if (activeIsLegacy) {
      editionsBadgeEl.textContent = "Legacy Pure CSS Active";
      editionsBadgeEl.dataset.state = "muted";
      editionsBadgeEl.hidden = false;
    } else if (nonMetalRank) {
      editionsBadgeEl.textContent = `Grand Jury Top 5 · #${nonMetalRank}`;
      editionsBadgeEl.dataset.state = "jury";
      editionsBadgeEl.hidden = false;
    } else {
      editionsBadgeEl.hidden = true;
    }

    let anyChecked = false;
    for (const ref of renderedEditionBtns) {
      const checked = s.themePresetId === ref.preset.id;
      if (checked) anyChecked = true;
      ref.btn.setAttribute("aria-checked", checked ? "true" : "false");
      ref.btn.tabIndex = checked ? 0 : -1;
    }
    if (!anyChecked && renderedEditionBtns[0]) {
      renderedEditionBtns[0].btn.tabIndex = 0;
    }
  };

  const swatchBlockRow = el(
    "div",
    { className: "row row-stack" },
    el("div", { className: "row-info" }, swatchBlockLabel, swatchBlockDesc),
    themeGalleryToolbar,
    themeSwatchGrid,
    editionsBlock,
  );
  searchableRows.push({
    panelId: "appearance",
    cardEl: themeMatchCard,
    rowEl: swatchBlockRow,
    labelEl: swatchBlockLabel,
    originalLabel: "Hover Bar Theme Gallery",
    descEl: swatchBlockDesc,
    originalDesc:
      "Procedural PBR metals & tactile materials pairing surfaces, dropdowns & accents.",
    keywords:
      `hover bar theme gallery browser swatches palette families all editions brushed metals seasons dark daylight weather classic top 5 top 3 grand jury editions authentic pure sculpted tactile collector atelier pbr procedural ${ALL_PBR_GALLERY_PRESETS.map((p) => themePresetSearchHaystack.get(p.id) ?? "").join(" ")}`.toLowerCase(),
  });
  syncControlFns.push((s) => {
    swatchBlockRow.dataset.dimmed = s.visualStyle === "high-contrast" ? "true" : "false";
    syncThemeChipStates(s);
    syncThemeEditionsUi(s);
  });
  themeMatchCard.appendChild(swatchBlockRow);

  // Block 2B — Theme Effects Configurator (5 Per-Theme Effects, Animated/Static, Intensity)
  const fxBlockLabel = el("span", {
    className: "row-label",
    text: "Theme Effects",
  });
  const fxStatusPill = el("span", {
    className: "fx-status-pill",
    text: "",
  });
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
  fxMasterToggle.checked = settings.themeEffectsEnabled;
  fxMasterToggle.addEventListener("change", () => {
    const enabled = fxMasterToggle.checked;
    void patch(
      { themeEffectsEnabled: enabled },
      enabled ? "Theme effects enabled" : "Theme effects turned off",
    );
  });

  const fxAnimatedBtn = el("button", {
    className: "seg-option",
    type: "button",
    dataset: { fxGlobalMotion: "animated" },
    attrs: {
      role: "radio",
      "aria-checked": settings.themeEffectsAnimated ? "true" : "false",
      tabindex: settings.themeEffectsAnimated ? "0" : "-1",
    },
    text: "Animated",
    on: {
      click: () => {
        void patch({ themeEffectsAnimated: true }, "Theme effects set to Animated");
      },
    },
  });

  const fxStaticBtn = el("button", {
    className: "seg-option",
    type: "button",
    dataset: { fxGlobalMotion: "static" },
    attrs: {
      role: "radio",
      "aria-checked": !settings.themeEffectsAnimated ? "true" : "false",
      tabindex: !settings.themeEffectsAnimated ? "0" : "-1",
    },
    text: "Static",
    on: {
      click: () => {
        void patch({ themeEffectsAnimated: false }, "Theme effects set to Static");
      },
    },
  });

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

  const fxDefaultsBtn = el("button", {
    id: "hb-theme-effects-defaults-btn",
    className: "fx-action-link",
    type: "button",
    text: "Reset Theme Defaults",
    on: {
      click: () => {
        const presetId = settings.themePresetId;
        const familyId = getThemeFamilyId(presetId);
        const nextByTheme: Partial<Record<BrowserThemePresetId, string[]>> = {
          ...settings.themeEffectsByTheme,
        };
        delete nextByTheme[presetId];
        if (familyId !== presetId) {
          delete nextByTheme[familyId];
        }
        const presetOptionIds = new Set(getThemeEffectOptions(presetId).map((o) => o.id));
        const nextStaticIds = settings.themeEffectsStaticIds.filter(
          (id) => !presetOptionIds.has(id),
        );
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
  });

  const fxClearBtn = el("button", {
    id: "hb-theme-effects-clear-btn",
    className: "fx-action-link",
    type: "button",
    text: "Clear All",
    on: {
      click: () => {
        const presetId = settings.themePresetId;
        const familyId = getThemeFamilyId(presetId);
        const nextByTheme: Partial<Record<BrowserThemePresetId, string[]>> = {
          ...settings.themeEffectsByTheme,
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
  });

  const fxModeNoticeText = el("span", {
    className: "fx-mode-notice-text",
    text: "Theme Effects appear when a Hover Bar Theme Swatch is active.",
  });
  const fxSwitchPresetBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Use Theme Swatch",
    on: {
      click: () => {
        const preset = BROWSER_THEME_PRESET_MAP.get(settings.themePresetId);
        void patch(
          {
            themeSurfaceMode: "preset",
            themePresetId: settings.themePresetId,
            ...(preset ? { surfaceTexture: preset.surfaceTexture } : {}),
            themeEffectsEnabled: true,
          },
          preset ? `Switched to "${preset.name}" theme` : "Switched to Theme Swatch mode",
        );
      },
    },
  });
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

  const fxIntensityInput = el("input", {
    id: "hb-theme-effect-intensity",
    type: "range",
    attrs: {
      min: "25",
      max: "100",
      step: "5",
      "aria-valuetext": `${settings.themeEffectIntensityPct}%`,
    },
  }) as HTMLInputElement;
  fxIntensityInput.value = String(settings.themeEffectIntensityPct);
  const fxIntensityVal = el("span", {
    className: "range-val",
    text: `${settings.themeEffectIntensityPct}%`,
  });

  fxIntensityInput.addEventListener("input", () => {
    const val = Number(fxIntensityInput.value);
    const formatted = `${val}%`;
    fxIntensityVal.textContent = formatted;
    fxIntensityInput.setAttribute("aria-valuetext", formatted);
    const draft: Settings = { ...settings, themeEffectIntensityPct: val };
    preview.update(draft);
  });

  fxIntensityInput.addEventListener("change", () => {
    const val = Number(fxIntensityInput.value);
    void patch({ themeEffectIntensityPct: val }, `Effect intensity set to ${val}%`);
  });

  const fxIntensityRow = el(
    "div",
    { className: "fx-intensity-row" },
    el(
      "div",
      { className: "row-info" },
      el("label", {
        className: "row-label",
        text: "Effect Intensity",
        attrs: { for: "hb-theme-effect-intensity" },
      }),
      el("span", {
        className: "row-desc",
        text: "Adjust opacity balance of active theme effects over the bar.",
      }),
    ),
    el("div", { className: "range-wrap" }, fxIntensityInput, fxIntensityVal),
  );

  const fxBody = el("div", { className: "fx-body" }, fxCardGrid, fxIntensityRow);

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
    if (settings.visualStyle === "high-contrast") {
      return;
    }
    const presetId = settings.themePresetId;
    const familyId = getThemeFamilyId(presetId);
    const currentIds = resolveActiveThemeEffectIds({
      ...settings,
      themeSurfaceMode: "preset",
      themeEffectsEnabled: true,
      visualStyle: "native",
    });
    const isCurrentlyOn = currentIds.includes(opt.id);
    const nextIds = isCurrentlyOn
      ? currentIds.filter((id) => id !== opt.id)
      : [...currentIds, opt.id].slice(0, MAX_EFFECTS_PER_THEME);
    const nextByTheme: Partial<Record<BrowserThemePresetId, string[]>> = {
      ...settings.themeEffectsByTheme,
      [familyId]: nextIds,
    };
    if (familyId !== presetId) {
      delete nextByTheme[presetId];
    }
    const nextPatch: Partial<Settings> = {
      themeEffectsByTheme: nextByTheme,
    };
    if (!isCurrentlyOn && !settings.themeEffectsEnabled) {
      nextPatch.themeEffectsEnabled = true;
    }
    if (!isCurrentlyOn && settings.themeSurfaceMode !== "preset") {
      nextPatch.themeSurfaceMode = "preset";
      const preset = BROWSER_THEME_PRESET_MAP.get(presetId);
      if (preset) {
        nextPatch.surfaceTexture = preset.surfaceTexture;
      }
    }
    void patch(nextPatch, isCurrentlyOn ? `Turned off "${opt.name}"` : `Turned on "${opt.name}"`);
  };

  const toggleSingleEffectMotion = (opt: ThemeEffectOption) => {
    if (
      settings.visualStyle === "high-contrast" ||
      !settings.themeEffectsAnimated ||
      settings.motionStyle === "off"
    ) {
      return;
    }
    const isStatic = settings.themeEffectsStaticIds.includes(opt.id);
    const nextStaticIds = isStatic
      ? settings.themeEffectsStaticIds.filter((id) => id !== opt.id)
      : [...settings.themeEffectsStaticIds, opt.id];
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
      );

      const descEl = el("span", {
        className: "fx-card-desc",
        text: opt.animatedDesc,
        title: opt.animatedDesc,
      });

      const motionBtn = el("button", {
        className: "fx-card-motion-btn",
        type: "button",
        dataset: { fxMotionToggle: opt.id },
        attrs: {
          "aria-pressed": "true",
          "aria-label": `${opt.name} motion mode: Animated`,
        },
        text: "Animated",
        on: {
          click: () => toggleSingleEffectMotion(opt),
        },
      });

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
      fxStatusPill.textContent = "Paused in High-Contrast";
      fxStatusPill.dataset.state = "muted";
    } else if (!isPresetMode) {
      fxStatusPill.textContent = `${presetName} · Switch to Preset`;
      fxStatusPill.dataset.state = "muted";
    } else if (!s.themeEffectsEnabled) {
      fxStatusPill.textContent = `${presetName} · Off`;
      fxStatusPill.dataset.state = "muted";
    } else {
      fxStatusPill.textContent = `${presetName} · ${configuredIds.length}/${MAX_EFFECTS_PER_THEME} active`;
      fxStatusPill.dataset.state = configuredIds.length > 0 ? "active" : "muted";
    }

    const nextFxDesc = isHighContrast
      ? "Theme Effects are paused while High-Contrast style is active."
      : isMotionOff
        ? "Global Motion Style is Off — active theme effects render in clean Static mode."
        : `5 curated layers for ${presetName} — combine any number and set Animated or Static independently.`;
    fxSearchEntry.originalDesc = nextFxDesc;
    const activeSearchQuery = searchInput.value.trim();
    if (activeSearchQuery) {
      clearNode(fxBlockDesc);
      appendQueryHighlightedText(fxBlockDesc, nextFxDesc, activeSearchQuery, "hb-match");
    } else {
      fxBlockDesc.textContent = nextFxDesc;
    }

    fxModeNotice.hidden = isHighContrast || isPresetMode;
    fxSwitchPresetBtn.textContent = `Use ${presetName}`;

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

      ref.motionBtn.textContent = effectiveAnimated ? "Animated" : "Static";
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
    cardEl: themeMatchCard,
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
  themeMatchCard.appendChild(fxBlockRow);

  // Block 2C — Dedicated Toggleable "Legacy Themes (17)" Section (Pure-CSS Pre-PBR Themes)
  const legacyBlockLabelId = `hb-legacy-themes-label-${++controlCounter}`;
  const legacyBlockLabel = el("span", {
    id: legacyBlockLabelId,
    className: "row-label",
    text: `Legacy Themes (${LEGACY_THEME_PRESETS.length})`,
  });
  const legacyBlockDesc = el("span", {
    className: "row-desc",
    text: "Original pre-PBR pure-CSS themes preserved for classic minimalists",
  });

  const legacyToggleBtn = el("button", {
    id: "hb-toggle-legacy-themes",
    className: "switch-btn",
    type: "button",
    attrs: {
      role: "switch",
      "aria-checked": settings.showLegacyThemes ? "true" : "false",
      "aria-labelledby": legacyBlockLabelId,
    },
    on: {
      click: () => {
        const next = !settings.showLegacyThemes;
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
  const legacyUpgradePbrBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Switch to PBR Edition #1",
    on: {
      click: () => {
        const familyId = getThemeFamilyId(settings.themePresetId);
        const pbrEdition1 = BROWSER_THEME_PRESET_MAP.get(familyId);
        if (!pbrEdition1) return;
        void patch(
          {
            themeSurfaceMode: "preset",
            themePresetId: pbrEdition1.id,
            surfaceTexture: pbrEdition1.surfaceTexture,
            accentPreset: pbrEdition1.suggestedAccent,
          },
          `Switched to "${formatThemePresetDisplayName(pbrEdition1)}"`,
        );
      },
    },
  });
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
      ...(settings.showLegacyThemes ? {} : { hidden: "" }),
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

      // Pure-CSS preview swatch — strictly ZERO PBR <canvas>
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
          el("span", { className: "legacy-pure-css-badge", text: "Pure CSS" }),
        ),
        el("span", { className: "theme-chip-tag", text: displayTag }),
      );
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
      el("div", { className: "row-info" }, legacyBlockLabel, legacyBlockDesc),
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
    cardEl: themeMatchCard,
    rowEl: legacyBlockRow,
    labelEl: legacyBlockLabel,
    originalLabel: `Legacy Themes (${LEGACY_THEME_PRESETS.length})`,
    descEl: legacyBlockDesc,
    originalDesc: "Original pre-PBR pure-CSS themes preserved for classic minimalists",
    keywords:
      `legacy themes pure css pure-css pre-pbr original classic minimalists toggle show hide ${LEGACY_THEME_PRESETS.map((p) => themePresetSearchHaystack.get(p.id) ?? "").join(" ")}`.toLowerCase(),
  });
  syncControlFns.push((s) => {
    syncLegacyThemesUi(s);
  });
  themeMatchCard.appendChild(legacyBlockRow);

  // Block 3 — Toolbar Eyedropper, Chrome Theme manifest.json Importer & Custom Colors
  const barColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom bar base color picker" },
  }) as HTMLInputElement;
  barColorInput.value = sanitizeAccentHex(settings.customBarHex, DEFAULT_SETTINGS.customBarHex);

  const barColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom bar base color",
      dataset: { active: settings.themeSurfaceMode === "custom" ? "true" : "false" },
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
  barHexInput.value = sanitizeAccentHex(settings.customBarHex, DEFAULT_SETTINGS.customBarHex);

  const textColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom bar text color picker" },
  }) as HTMLInputElement;
  const textColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom text color",
      dataset: { active: settings.customTextHex ? "true" : "false" },
    },
    textColorInput,
  );
  const textAutoBtn = el("button", {
    className: "chip-toggle chip-toggle-sm",
    type: "button",
    text: "Auto",
    title: "Automatically compute WCAG AAA text contrast from bar color",
    attrs: { "aria-pressed": settings.customTextHex === "" ? "true" : "false" },
  });

  const surfaceContrastBadge = el("span", {
    className: "contrast-badge",
    attrs: { "aria-live": "polite" },
  });

  const menuColorInput = el("input", {
    type: "color",
    attrs: { "aria-label": "Custom dropdown menu color picker" },
  }) as HTMLInputElement;
  const menuColorWell = el(
    "label",
    {
      className: "color-well",
      title: "Choose custom dropdown menu color",
      dataset: { active: settings.customMenuHex ? "true" : "false" },
    },
    menuColorInput,
  );
  const menuAutoBtn = el("button", {
    className: "chip-toggle chip-toggle-sm",
    type: "button",
    text: "Auto",
    title: "Automatically derive elevated dropdown surface from bar color",
    attrs: { "aria-pressed": settings.customMenuHex === "" ? "true" : "false" },
  });

  const computePanelSurfaceTokens = (s: Settings) => {
    const resolved = resolveEffectiveSurfaceTokens(s, currentBrowserTheme, darkMedia.matches);
    if (resolved) return resolved;
    const fallbackDark = s.themeMode === "dark" || (s.themeMode === "auto" && darkMedia.matches);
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
    surfaceContrastBadge.textContent = tokens.textAutoAdjusted
      ? `${grade} ${ratio.toFixed(1)}:1 · Auto-adjusted`
      : `${grade} ${ratio.toFixed(1)}:1`;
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
    "Pick from Chrome Toolbar",
  );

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
        // On status === "aborted", restore silently without an error toast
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
    "Import Chrome Theme…",
  );

  // Live 60fps scrubbing & persistence for Bar Base, Text, and Dropdown colors
  barColorInput.addEventListener("input", () => {
    const hex = sanitizeAccentHex(barColorInput.value, DEFAULT_SETTINGS.customBarHex);
    barHexInput.value = hex;
    const draft: Settings = { ...settings, themeSurfaceMode: "custom", customBarHex: hex };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  barColorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(barColorInput.value, DEFAULT_SETTINGS.customBarHex);
    void patch({ themeSurfaceMode: "custom", customBarHex: hex }, "Custom bar color saved");
  });

  const commitBarHex = () => {
    const raw = barHexInput.value.trim();
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    const valid = sanitizeAccentHex(withHash, "");
    if (!valid) {
      barHexInput.value = sanitizeAccentHex(settings.customBarHex, DEFAULT_SETTINGS.customBarHex);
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
      const draft: Settings = { ...settings, themeSurfaceMode: "custom", customBarHex: valid };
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
    const baseBarHex = getEffectiveBaseBarHex(settings);
    if (settings.customTextHex === "") {
      const derivedText = computePanelSurfaceTokens(settings).text;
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
    const hex = sanitizeAccentHex(textColorInput.value, "#1f1f1f");
    const baseBarHex = getEffectiveBaseBarHex(settings);
    const draft: Settings = {
      ...settings,
      themeSurfaceMode: "custom",
      customBarHex: baseBarHex,
      customTextHex: hex,
    };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  textColorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(textColorInput.value, "#1f1f1f");
    const baseBarHex = getEffectiveBaseBarHex(settings);
    void patch(
      { themeSurfaceMode: "custom", customBarHex: baseBarHex, customTextHex: hex },
      "Custom text color saved",
    );
  });

  menuAutoBtn.addEventListener("click", () => {
    const baseBarHex = getEffectiveBaseBarHex(settings);
    if (settings.customMenuHex === "") {
      const derivedMenu = computePanelSurfaceTokens(settings).menuBg;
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
    const hex = sanitizeAccentHex(menuColorInput.value, "#ffffff");
    const baseBarHex = getEffectiveBaseBarHex(settings);
    const draft: Settings = {
      ...settings,
      themeSurfaceMode: "custom",
      customBarHex: baseBarHex,
      customMenuHex: hex,
    };
    preview.update(draft);
    syncSurfaceColorIndicators(draft, false);
  });
  menuColorInput.addEventListener("change", () => {
    const hex = sanitizeAccentHex(menuColorInput.value, "#ffffff");
    const baseBarHex = getEffectiveBaseBarHex(settings);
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
    cardEl: themeMatchCard,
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
  themeMatchCard.appendChild(customBlockRow);

  // Row 4 — Surface Material Finish (6 Craft + 6 Atmospheric procedural finishes)
  const textureLabelId = `hb-surface-texture-${++controlCounter}`;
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
      settings.visualStyle === "high-contrast"
        ? "Disabled while High-Contrast visual style is active."
        : textureDefaultDesc,
  });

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
      const selected = settings.surfaceTexture === val;
      const pillBtn = el("button", {
        className: "texture-pill",
        type: "button",
        text: label,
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
      });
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
    el("div", { className: "row-info" }, textureLabelEl, textureDescEl),
    textureRadioGroup,
  );
  const textureSearchEntry: SearchableRow = {
    panelId: "appearance",
    cardEl: themeMatchCard,
    rowEl: textureRow,
    labelEl: textureLabelEl,
    originalLabel: "Surface Material Finish",
    descEl: textureDescEl,
    originalDesc: textureDescEl.textContent ?? textureDefaultDesc,
    keywords:
      "surface material texture finish smooth brushed metal aluminum titanium anodized matte carbon fiber linen fabric lacquer urushi seasonal spring blossom summer solstice fall harvest winter frost glacier rain glass sunlit atmospheric grain",
  };
  searchableRows.push(textureSearchEntry);
  syncControlFns.push((s) => {
    const isHc = s.visualStyle === "high-contrast";
    textureRow.dataset.dimmed = isHc ? "true" : "false";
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
    const nextDesc = isHc
      ? "Disabled while High-Contrast visual style is active."
      : textureDefaultDesc;
    textureSearchEntry.originalDesc = nextDesc;
    if (!searchInput.value.trim()) {
      textureDescEl.textContent = nextDesc;
    }
  });
  themeMatchCard.appendChild(textureRow);

  // Row 5 — Match Dropdown Menus & Dialogs
  themeMatchCard.appendChild(
    makeToggleRow(
      "appearance",
      themeMatchCard,
      "Match Dropdown Menus & Dialogs",
      "Extend your matched browser theme palette to folder menus, search results, and dialogs.",
      "matchDropdownTheme",
      {
        keywords: "match dropdown menus dialogs folder popup theme surface",
        isDimmed: (s) =>
          s.visualStyle === "high-contrast" ||
          (s.themeSurfaceMode === "auto" && !currentBrowserTheme && s.surfaceTexture === "smooth"),
        dynamicDesc: (s) =>
          s.visualStyle === "high-contrast"
            ? "Overridden while High-Contrast visual style is active."
            : s.themeSurfaceMode === "auto" && !currentBrowserTheme && s.surfaceTexture === "smooth"
              ? "Applies when a Browser Theme swatch, custom color, or surface texture is active."
              : "Extend your matched browser theme palette and surface material to folder menus, search results, and dialogs.",
      },
    ),
  );

  appearancePanel.appendChild(themeMatchCard);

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
    makeSegmentedRow(
      "appearance",
      surfaceCard,
      "Theme",
      "Follow system Light/Dark preference or lock to a specific theme.",
      "themeMode",
      [
        ["auto", "Match OS Theme"],
        ["light", "Light"],
        ["dark", "Dark"],
      ],
      {
        keywords: "color scheme dark mode light mode follow system match os theme auto",
        isDimmed: (s) => s.themeSurfaceMode !== "auto",
        dynamicDesc: (s) =>
          s.themeSurfaceMode !== "auto"
            ? "Polarity is driven automatically by your selected Browser Theme swatch or custom color."
            : "Follow OS Light/Dark preference or lock to a specific theme.",
      },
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
      "Add specular bevels, perspective unfold, and sculpted tactile elevation.",
      "depth3d",
      [
        ["flat", "Flat"],
        ["subtle", "Subtle"],
        ["sculpted", "Sculpted"],
      ],
      { keywords: "3d depth bevel finish flat subtle sculpted ceramic perspective tilt" },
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

  const contrastBadge = el("span", {
    className: "contrast-badge",
    attrs: { "aria-live": "polite" },
  });

  const updateContrastBadge = (preset: AccentPreset, customHex: string, s: Settings = settings) => {
    const surfaceTokens = resolveEffectiveSurfaceTokens(s, currentBrowserTheme, darkMedia.matches);
    const isDark = surfaceTokens
      ? surfaceTokens.isDark
      : s.themeMode === "dark" || (s.themeMode === "auto" && darkMedia.matches);
    const tokens = deriveAccentTokens(preset, customHex, isDark, surfaceTokens?.barRgbTuple);
    const minRatio = Math.min(tokens.fgContrast, tokens.textContrast);
    const grade = minRatio >= 7.0 ? "AAA" : "AA";
    contrastBadge.textContent = `${grade} ${minRatio.toFixed(1)}:1`;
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
    const btn = el("button", {
      className: "seg-option",
      type: "button",
      text,
      attrs: {
        role: "radio",
        "data-bar-border-style": val,
        "aria-checked": initialBorderStyle === val ? "true" : "false",
        tabindex: initialBorderStyle === val ? "0" : "-1",
      },
      on: { click: () => applyBorderStyle(val) },
    });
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
    "Eyedropper",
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
    { className: "card" },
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
      el("span", { text: "GitHub" }),
    ),
    el(
      "span",
      { className: "geometry-ruler-pill" },
      el("span", { className: "geometry-ruler-icon" }),
      el("span", { text: "Design" }),
    ),
  );
  const rulerSpecH = el("span", {
    className: "geometry-spec-v",
    text: `${settings.barHeightPx}px`,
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
        el("span", { className: "geometry-spec-k", text: "Bar Height" }),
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
    const h = Math.max(24, Math.min(56, s.barHeightPx));
    geometryRuler.style.setProperty("--ruler-bar-h", `${h}px`);
    geometryRuler.style.setProperty("--ruler-item-r", `${s.itemRadiusPx}px`);
    geometryRuler.style.setProperty("--ruler-font", `${s.fontSizePx}px`);
    geometryRuler.style.setProperty("--ruler-weight", FONT_WEIGHT_CSS_VALUES[s.fontWeight]);
    geometryRuler.style.setProperty("--ruler-icon", `${Math.min(20, s.iconSizePx)}px`);
    geometryRuler.style.setProperty("--ruler-gap", `${s.itemGapPx}px`);
    geometryRuler.style.setProperty(
      "--ruler-border-w",
      `${s.barBorderStyle === "none" || !s.showHairlineBorder ? 0 : s.barBorderWidthPx}px`,
    );
    rulerHeightGuide.textContent = `${h}px`;
    rulerSpecH.textContent = `${h}px`;
    rulerSpecR.textContent = `${s.itemRadiusPx}px`;
    rulerSpecFi.textContent = `${s.fontSizePx} / ${s.iconSizePx}px`;
    rulerSpecGap.textContent = `${s.itemGapPx}px`;
  };
  syncControlFns.push((s) => syncGeometryRulerFn(s));
  sizingCard.appendChild(geometryRuler);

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
    "Height · Width · Font · Icon · Padding · Gap",
    false,
  );
  sizingFineDrawer.innerEl.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Bar Height",
      "Vertical thickness of the bookmarks bar.",
      "barHeightPx",
      24,
      56,
      1,
      "px",
      { keywords: "bar height thickness vertical size" },
    ),
  );
  sizingFineDrawer.innerEl.appendChild(
    makeRangeRow(
      "appearance",
      sizingCard,
      "Bar Width",
      "Maximum horizontal width of the bar relative to the viewport.",
      "barMaxWidthPct",
      50,
      100,
      1,
      "%",
      { keywords: "bar width max width percentage inset narrow" },
    ),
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
      "Icon Size",
      "Favicon and folder icon dimensions inside the bar and menus.",
      "iconSizePx",
      12,
      24,
      1,
      "px",
      { keywords: "favicon icon size dimensions" },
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
  appearancePanel.appendChild(sizingCard);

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
      800,
      25,
      "ms",
      {
        keywords: "tooltip hover delay timing dwell popup",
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
      "Dwell Delay",
      "Time cursor rests at the top edge before revealing.",
      "dwellMs",
      0,
      1000,
      10,
      "ms",
      {
        keywords: "hover dwell delay timing",
        isDimmed: (s) => s.triggerMode === "edge-bump",
        dynamicDesc: (s) =>
          s.triggerMode === "edge-bump"
            ? "Not used in instant Edge Bump mode."
            : "Time cursor rests at the top edge before revealing.",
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
      "Height of the passive top-edge detection strip.",
      "triggerZonePx",
      2,
      16,
      1,
      "px",
      { keywords: "trigger zone edge strip height" },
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
      "Configure click actions, dropdown menus, bar utility icons, and installed extensions.",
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
  bookmarksPanel.appendChild(clicksCard);

  // 5B. Dropdown Menu Tuning Card (v2.0: menuItemDensity + menuMaxWidthPx)
  const dropdownTuningCard = el(
    "section",
    { className: "card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Folder Dropdown Menus" }),
      el("button", {
        className: "btn btn-sm",
        type: "button",
        text: "Toggle Preview Menu",
        on: { click: () => preview.toggleFolderMenu() },
      }),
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

  const showAllIconsBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Show All",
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
  }) as HTMLButtonElement;

  const hideAllIconsBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Hide All",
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
  }) as HTMLButtonElement;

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
      el("span", { text: def.label }),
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
          "GitHub",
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
      "Search (/)",
      "Search across all bookmarks via the Rust/WASM fuzzy engine.",
      "showSearchButton",
      {
        icon: makeSearchSvg(14),
        dynamicDesc: (s) =>
          s.showSearchButton
            ? "Search across all bookmarks via the Rust/WASM fuzzy engine."
            : "Hidden on the bar — access via right-click menu or press / while the bar is open.",
        keywords:
          "hide show right side bar icons toolbar buttons actions context menu right click search inline slash fuzzy find magnifying glass",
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

  // ============================================================================
  // Dedicated v1.7.0 Extensions Studio Card (4 Internal Sub-Tabs)
  // ============================================================================
  const uiPlatform = detectShortcutPlatform();
  let extPermissionGranted = false;
  let nativeBridgePermissionGranted = false;
  let extPermBusy = false;
  let bridgePermBusy = false;
  let bridgePingBusy = false;
  let lastBridgePing: NativeBridgePingResult | null = null;
  let extensionsState: ExtensionsStatePayload | null = null;
  let ownHoverBarChords: string[] = ["Alt+B", "Alt+Shift+P"];
  let activeExtSubTab: ExtSubTabId = initialExtSubTab ?? "general";

  // Load Hover Bar's own live command shortcuts for chord self-loop validation
  void (async () => {
    try {
      if (typeof chrome.commands?.getAll === "function") {
        const cmds = await chrome.commands.getAll();
        const chords = new Set<string>(["Alt+B", "Alt+Shift+P"]);
        for (const cmd of cmds) {
          if (cmd.shortcut) chords.add(cmd.shortcut);
        }
        ownHoverBarChords = Array.from(chords);
      }
    } catch {
      // Keep default Hover Bar chords
    }
  })();

  const extPermPillLabel = el("span", { text: "Optional Permission Required" });
  const extPermPill = el(
    "span",
    { className: "ext-perm-pill", dataset: { state: "required" } },
    el("span", { className: "ext-perm-dot", attrs: { "aria-hidden": "true" } }),
    extPermPillLabel,
  );
  const extPermSummary = el("span", {
    className: "ext-perm-summary",
    text: "Grant optional Chrome extension access to pin, toggle, and switch extension profiles from Hover Bar.",
    attrs: { "aria-live": "polite" },
  });
  const extPermBtn = el("button", {
    className: "btn btn-primary btn-sm",
    type: "button",
    text: "Enable Extensions Access",
  }) as HTMLButtonElement;

  const extPermBanner = el(
    "div",
    {
      className: "ext-perm-banner",
      id: "hb-ext-perm-banner",
      dataset: { state: "required" },
    },
    el("div", { className: "ext-perm-info" }, extPermPill, extPermSummary),
    el("div", { className: "ext-perm-actions" }, extPermBtn),
  );

  // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request synchronously before any await
  const requestManagementPermissionSync = (triggerBtn?: HTMLButtonElement) => {
    if (extPermBusy) return;
    if (typeof chrome.permissions?.request !== "function") {
      flash("Optional permissions API is unavailable");
      return;
    }
    extPermBusy = true;
    extPermBtn.disabled = true;
    if (triggerBtn) triggerBtn.disabled = true;
    const reqPromise = chrome.permissions
      .request({ permissions: ["management", "offscreen"] })
      .catch(() => chrome.permissions.request({ permissions: ["management"] }));
    void reqPromise
      .then(async (granted) => {
        await refreshExtensionPermissionState();
        flash(granted ? "Extensions access granted" : "Extensions permission was not granted");
      })
      .catch(() => {
        flash("Could not request extensions permission");
      })
      .finally(() => {
        extPermBusy = false;
        extPermBtn.disabled = false;
        if (triggerBtn) triggerBtn.disabled = false;
      });
  };

  extPermBtn.addEventListener("click", () => {
    if (extPermBusy) return;
    if (!extPermissionGranted) {
      requestManagementPermissionSync();
      return;
    }

    if (typeof chrome.permissions?.remove !== "function") {
      flash("Optional permissions API is unavailable");
      return;
    }
    extPermBusy = true;
    extPermBtn.disabled = true;
    const removePromise = chrome.permissions
      .remove({ permissions: ["management", "offscreen"] })
      .then((removed) =>
        removed ? true : chrome.permissions.remove({ permissions: ["management"] }),
      )
      .catch(() => chrome.permissions.remove({ permissions: ["management"] }));
    void removePromise
      .then(async (removed) => {
        await refreshExtensionPermissionState();
        flash(removed ? "Revoked extensions access" : "Extensions access is still active");
      })
      .catch(() => {
        flash("Could not revoke extensions permission");
      })
      .finally(() => {
        extPermBusy = false;
        extPermBtn.disabled = false;
      });
  });

  // 4-Pill Internal Sub-Tab Bar (WAI-ARIA 1.2 tablist / tab / tabpanel)
  const extPinnedBadge = el("span", {
    className: "ext-subtab-badge",
    id: "hb-ext-pinned-badge",
    text: "0",
  });
  const extProfilesBadge = el("span", {
    className: "ext-subtab-badge",
    id: "hb-ext-profiles-badge",
    text: "0",
  });
  const extBridgeDot = el("span", {
    className: "ext-bridge-dot",
    id: "hb-ext-bridge-dot",
    dataset: { status: "idle" },
    attrs: { "aria-hidden": "true" },
  });

  const extSubTabsBar = el("div", {
    className: "ext-subtabs",
    id: "hb-ext-subtabs",
    attrs: { role: "tablist", "aria-label": "Extensions settings sections" },
  });

  const extSubTabBtns = new Map<ExtSubTabId, HTMLButtonElement>();
  const extSubPanels = new Map<ExtSubTabId, HTMLElement>();
  const extSubPanelCrumbs = new Map<ExtSubTabId, HTMLElement>();

  const makeExtSubPanel = (subId: ExtSubTabId): HTMLElement => {
    const crumb = el("div", {
      className: "ext-subpanel-search-crumb",
      text: EXT_SUBTAB_CRUMBS[subId],
      attrs: { hidden: "" },
    });
    const panel = el(
      "div",
      {
        className: "ext-subpanel",
        id: `hb-ext-panel-${subId}`,
        dataset: { subpanel: subId },
        attrs: {
          role: "tabpanel",
          "aria-labelledby": `hb-ext-tab-${subId}`,
        },
      },
      crumb,
    );
    extSubPanels.set(subId, panel);
    extSubPanelCrumbs.set(subId, crumb);
    return panel;
  };

  const extGeneralPanel = makeExtSubPanel("general");
  const extPinnedPanel = makeExtSubPanel("pinned");
  const extProfilesPanel = makeExtSubPanel("profiles");
  const extBridgePanel = makeExtSubPanel("bridge");

  const setActiveExtSubTab = (subId: ExtSubTabId, updateHash = false) => {
    activeExtSubTab = subId;
    for (const [id, btn] of extSubTabBtns) {
      const selected = id === subId;
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
    }
    if (!app.dataset.searching) {
      for (const [id, panel] of extSubPanels) {
        panel.hidden = id !== subId;
      }
    }
    if (updateHash) {
      const nextHash = `#extensions-${subId}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    }
  };

  const extSubTabDefs: ReadonlyArray<{
    id: ExtSubTabId;
    label: string;
    extra?: HTMLElement;
  }> = [
    { id: "general", label: "General & Pills" },
    { id: "pinned", label: "Pinned & Shortcuts", extra: extPinnedBadge },
    { id: "profiles", label: "Profiles", extra: extProfilesBadge },
    { id: "bridge", label: "Native Bridge", extra: extBridgeDot },
  ];

  for (let i = 0; i < extSubTabDefs.length; i++) {
    const def = extSubTabDefs[i];
    if (!def) continue;
    const selected = def.id === activeExtSubTab;
    const btn = el(
      "button",
      {
        className: "ext-subtab-btn",
        id: `hb-ext-tab-${def.id}`,
        type: "button",
        attrs: {
          role: "tab",
          "aria-selected": selected ? "true" : "false",
          "aria-controls": `hb-ext-panel-${def.id}`,
          tabindex: selected ? "0" : "-1",
        },
        on: {
          click: () => setActiveExtSubTab(def.id, true),
        },
      },
      el("span", { text: def.label }),
      def.extra ?? null,
    );

    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight") {
        nextIdx = (i + 1) % EXT_SUBTAB_ORDER.length;
      } else if (ev.key === "ArrowLeft") {
        nextIdx = (i - 1 + EXT_SUBTAB_ORDER.length) % EXT_SUBTAB_ORDER.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = EXT_SUBTAB_ORDER.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextId = EXT_SUBTAB_ORDER[nextIdx];
        if (nextId) {
          setActiveExtSubTab(nextId, true);
          extSubTabBtns.get(nextId)?.focus();
        }
      }
    });

    extSubTabBtns.set(def.id, btn);
    extSubTabsBar.appendChild(btn);
  }

  const extensionsCard = el(
    "section",
    { className: "card", id: "hb-extensions-card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Hover-Expanding Extensions" }),
      el("span", {
        className: "card-sub",
        text: "Bar pills, shortcuts, profiles & optional native launch bridge",
      }),
    ),
    extPermBanner,
    extSubTabsBar,
    extGeneralPanel,
    extPinnedPanel,
    extProfilesPanel,
    extBridgePanel,
  );
  registerCard(
    "bookmarks",
    extensionsCard,
    "extensions hover expand puzzle addons management enable disable corner permission grant revoke grid list sort pinned pills shortcuts chord recorder profiles minimal exact additive native bridge macos linux windows installer",
  );

  // --------------------------------------------------------------------------
  // Sub-Tab 1: General & Pills (#hb-ext-panel-general)
  // --------------------------------------------------------------------------
  extGeneralPanel.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Show Extensions Icon on Bar",
      "Show the Extensions puzzle button on the right side of Hover Bar.",
      "showExtensionsButton",
      {
        icon: makePuzzleSvg(14),
        extSubPanel: "general",
        dynamicDesc: (s) =>
          s.showExtensionsButton
            ? "Visible on the right side of Hover Bar — hover or click to view installed extensions."
            : "Hidden on the bar — access Extensions anytime via the bar's right-click menu or top-right corner hover.",
        keywords: "extensions hover expand puzzle addons management bar icon right click menu",
      },
    ),
  );
  extGeneralPanel.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Expand List on Hover",
      "Hovering the Extensions icon expands your installed extensions list automatically (click to pin).",
      "extensionsExpandOnHover",
      {
        extSubPanel: "general",
        isDimmed: (s) => !s.showExtensionsButton,
        dynamicDesc: (s) =>
          s.showExtensionsButton
            ? "Hovering the Extensions icon expands your installed extensions list automatically (click to pin)."
            : 'Enable "Show Extensions Icon on Bar" to hover-expand from the bar button.',
        keywords: "extensions expand list on hover auto open puzzle dropdown",
      },
    ),
  );
  extGeneralPanel.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Top-Right Corner Hover Trigger",
      "Hovering the top-right corner of any page reveals Hover Bar with the Extensions List expanded immediately.",
      "extensionsCornerHover",
      {
        extSubPanel: "general",
        keywords: "extensions corner hover top right trigger hot corner reveal immediate",
      },
    ),
  );
  extGeneralPanel.appendChild(
    makeSegmentedRow(
      "bookmarks",
      extensionsCard,
      "Extensions Layout",
      "Choose a detailed list with quick toggles or a compact multi-column icon grid.",
      "extensionsViewMode",
      [
        ["list", "List"],
        ["grid", "Compact Grid"],
      ],
      {
        extSubPanel: "general",
        keywords: "extensions layout view mode list compact grid tiles",
      },
    ),
  );
  extGeneralPanel.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Show Disabled Extensions",
      "Include disabled extensions in the list so you can re-enable them in one click.",
      "extensionsShowDisabled",
      {
        extSubPanel: "general",
        keywords: "extensions show disabled inactive toggle enable disable",
      },
    ),
  );
  extGeneralPanel.appendChild(
    makeSegmentedRow(
      "bookmarks",
      extensionsCard,
      "Sort Order",
      "Keep enabled extensions grouped at the top or sort all extensions alphabetically.",
      "extensionsSortMode",
      [
        ["enabled-first", "Enabled First"],
        ["az", "A–Z"],
      ],
      {
        extSubPanel: "general",
        keywords: "extensions sort order enabled first alphabetical a-z",
      },
    ),
  );

  // v1.7 Pinned Bar Pills & Click Behavior group
  extGeneralPanel.appendChild(
    el("div", { className: "group-label", text: "Pinned Bar Pills & Click Behavior" }),
  );
  extGeneralPanel.appendChild(
    makeToggleRow(
      "bookmarks",
      extensionsCard,
      "Show Pinned Extensions on Bar",
      "Display your top pinned extensions as quick-launch icon pills right on Hover Bar.",
      "showPinnedExtensionsOnBar",
      {
        extSubPanel: "general",
        keywords: "pinned extensions bar pills quick launch strip favorite star icons",
      },
    ),
  );
  extGeneralPanel.appendChild(
    makeRangeRow(
      "bookmarks",
      extensionsCard,
      "Max Pinned Bar Icons",
      "Maximum pinned extension pills shown directly on the bar (additional pinned items stay at the top of the dropdown).",
      "pinnedBarMaxCount",
      MIN_PINNED_BAR_COUNT,
      MAX_PINNED_BAR_COUNT,
      1,
      "",
      {
        extSubPanel: "general",
        formatValue: (v) => `${v} icons`,
        isDimmed: (s) => !s.showPinnedExtensionsOnBar,
        dynamicDesc: (s) =>
          s.showPinnedExtensionsOnBar
            ? "Maximum pinned extension pills shown directly on the bar (extra pinned items stay at the top of the dropdown)."
            : 'Enable "Show Pinned Extensions on Bar" to display pinned icon pills on the bar.',
        keywords: "max pinned bar icons count limit pills strip extensions",
      },
    ),
  );
  extGeneralPanel.appendChild(
    makeSegmentedRow(
      "bookmarks",
      extensionsCard,
      "Default Row & Pill Click Action",
      "Choose what happens when you left-click a pinned bar pill or extension row.",
      "extensionClickAction",
      [
        ["smart", "Smart Launch"],
        ["toggle", "Toggle On/Off"],
        ["options", "Open Options"],
      ],
      {
        extSubPanel: "general",
        dynamicDesc: (s) => {
          if (s.extensionClickAction === "toggle") {
            return "Left-clicking toggles the extension enabled or disabled immediately.";
          }
          if (s.extensionClickAction === "options") {
            return "Left-clicking opens the extension's options page (or details page if none exists).";
          }
          return "Triggers the assigned shortcut via Native Bridge when active, otherwise opens options or toggles.";
        },
        keywords: "default row pill click action smart launch toggle options shortcut trigger",
      },
    ),
  );

  // --------------------------------------------------------------------------
  // Sub-Tab 2: Pinned & Shortcuts (#hb-ext-panel-pinned)
  // --------------------------------------------------------------------------
  const makePermissionGateBox = (desc: string): HTMLElement => {
    const ctaBtn = el("button", {
      className: "btn btn-primary btn-sm",
      type: "button",
      text: "Enable Extensions Access",
    }) as HTMLButtonElement;
    // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request synchronously
    ctaBtn.addEventListener("click", () => {
      requestManagementPermissionSync(ctaBtn);
    });
    return el(
      "div",
      { className: "ext-perm-gate" },
      el(
        "div",
        { className: "ext-perm-gate-icon", attrs: { "aria-hidden": "true" } },
        makePuzzleSvg(20),
      ),
      el(
        "div",
        { className: "ext-perm-gate-copy" },
        el("strong", { text: "Extensions Access Required" }),
        el("p", { text: desc }),
      ),
      ctaBtn,
    );
  };

  const extPinnedGate = makePermissionGateBox(
    "Grant the optional Chrome extensions permission to pin favorite extensions to Hover Bar, reorder bar pills, and record keyboard shortcut badges.",
  );

  let pinnedFilterQuery = "";
  let pinnedOnlyFilter = false;
  let unpinAllBusy = false;

  const pinnedFilterInput = el("input", {
    className: "ext-pinned-filter",
    id: "hb-ext-pinned-filter",
    type: "search",
    attrs: {
      placeholder: "Filter extensions…",
      "aria-label": "Filter extensions for pinning and shortcuts",
      autocomplete: "off",
    },
  }) as HTMLInputElement;

  const pinnedOnlyBtn = el("button", {
    className: "chip-toggle chip-toggle-sm",
    id: "hb-ext-pinned-only-btn",
    type: "button",
    text: "Pinned only",
    attrs: { "aria-pressed": "false" },
  }) as HTMLButtonElement;

  const openChromeShortcutsBtn = el(
    "button",
    {
      className: "btn btn-sm",
      id: "hb-ext-open-shortcuts-btn",
      type: "button",
      title: "Open chrome://extensions/shortcuts to view or bind native extension shortcuts",
      on: {
        click: () => {
          void sendBg<{ ok: boolean }>({
            type: "OPEN_EXTENSIONS_PAGE",
            tab: "shortcuts",
          }).catch(() => {
            flash("Open chrome://extensions/shortcuts in a new tab");
          });
        },
      },
    },
    "Chrome Shortcuts",
    makeExternalLinkSvg(12),
  ) as HTMLButtonElement;

  const pinnedStatusEl = el("span", {
    className: "ext-pinned-status",
    id: "hb-ext-pinned-status",
    attrs: { "aria-live": "polite" },
    text: "0 pinned extensions",
  });

  const unpinAllBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Unpin All",
    attrs: { disabled: "" },
  }) as HTMLButtonElement;

  const pinnedListEl = el("div", {
    className: "ext-pinned-list",
    id: "hb-ext-pinned-list",
    attrs: { role: "list", "aria-label": "Installed extensions for pinning and shortcuts" },
  });

  const extPinnedBody = el(
    "div",
    { className: "ext-subpanel-body", attrs: { hidden: "" } },
    el(
      "div",
      { className: "ext-manage-toolbar" },
      pinnedFilterInput,
      el("div", { className: "ext-manage-toolbar-actions" }, pinnedOnlyBtn, openChromeShortcutsBtn),
    ),
    el("div", { className: "ext-summary-strip" }, pinnedStatusEl, unpinAllBtn),
    el("p", {
      className: "ext-helper-note",
      text: "Record the same shortcut you set in Chrome Extensions Shortcuts to show keycap badges on Hover Bar and launch extensions in 1 click via the Native Bridge.",
    }),
    pinnedListEl,
  );

  extPinnedPanel.appendChild(extPinnedGate);
  extPinnedPanel.appendChild(extPinnedBody);

  const stopActiveShortcutRecorder = () => {
    if (!activeShortcutRecorderBtn) return;
    const prevBtn = activeShortcutRecorderBtn;
    activeShortcutRecorderBtn = null;
    prevBtn.dataset.recording = "false";
  };

  let renderPinnedAndShortcutsList = () => {};

  pinnedFilterInput.addEventListener("input", () => {
    pinnedFilterQuery = pinnedFilterInput.value;
    renderPinnedAndShortcutsList();
  });

  pinnedOnlyBtn.addEventListener("click", () => {
    pinnedOnlyFilter = !pinnedOnlyFilter;
    pinnedOnlyBtn.setAttribute("aria-pressed", pinnedOnlyFilter ? "true" : "false");
    renderPinnedAndShortcutsList();
  });

  type PinnedFocusTarget = {
    extId: string;
    control: "star" | "reorder-up" | "reorder-down" | "recorder" | "clear";
  };
  let pendingPinnedFocus: PinnedFocusTarget | null = null;

  const capturePinnedFocusFromDom = (): PinnedFocusTarget | null => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !pinnedListEl.contains(active)) {
      return null;
    }
    const row = active.closest<HTMLElement>(".ext-manage-row[data-ext-id]");
    const extId = row?.dataset.extId;
    if (!extId) return null;
    if (active.classList.contains("ext-pin-star-btn")) {
      return { extId, control: "star" };
    }
    if (active.classList.contains("ext-reorder-btn")) {
      return { extId, control: active.dataset.dir === "down" ? "reorder-down" : "reorder-up" };
    }
    if (active.classList.contains("ext-kbd-recorder")) {
      return { extId, control: "recorder" };
    }
    if (active.classList.contains("ext-kbd-clear-btn")) {
      return { extId, control: "clear" };
    }
    return { extId, control: "star" };
  };

  const restorePinnedFocus = (target: PinnedFocusTarget | null) => {
    if (!target) return;
    const rows = Array.from(pinnedListEl.querySelectorAll<HTMLElement>(".ext-manage-row"));
    const matchRow = rows.find((r) => r.dataset.extId === target.extId);
    const focusIfFocusable = (btn: HTMLButtonElement | null | undefined): boolean => {
      if (!btn || btn.hidden || btn.disabled) return false;
      btn.focus();
      return true;
    };

    if (matchRow) {
      if (target.control === "star") {
        if (focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-pin-star-btn"))) {
          return;
        }
      } else if (target.control === "reorder-up" || target.control === "reorder-down") {
        const preferredDir = target.control === "reorder-up" ? "up" : "down";
        const fallbackDir = preferredDir === "up" ? "down" : "up";
        if (
          focusIfFocusable(
            matchRow.querySelector<HTMLButtonElement>(
              `.ext-reorder-btn[data-dir="${preferredDir}"]`,
            ),
          ) ||
          focusIfFocusable(
            matchRow.querySelector<HTMLButtonElement>(
              `.ext-reorder-btn[data-dir="${fallbackDir}"]`,
            ),
          )
        ) {
          return;
        }
      } else if (target.control === "recorder") {
        if (focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-kbd-recorder"))) {
          return;
        }
      } else if (target.control === "clear") {
        if (
          focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-kbd-clear-btn")) ||
          focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-kbd-recorder"))
        ) {
          return;
        }
      }
      if (focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-pin-star-btn"))) {
        return;
      }
    }

    const firstRowStar = pinnedListEl.querySelector<HTMLButtonElement>(".ext-pin-star-btn");
    if (focusIfFocusable(firstRowStar)) return;
    pinnedFilterInput.focus();
  };

  unpinAllBtn.addEventListener("click", async () => {
    if (unpinAllBusy || !extensionsState || extensionsState.pinnedExtensionIds.length === 0) return;
    const hadFocus = document.activeElement === unpinAllBtn;
    unpinAllBusy = true;
    unpinAllBtn.disabled = true;
    try {
      await sendBg<{ ok: true; pinnedExtensionIds: string[] }>({
        type: "CLEAR_PINNED_EXTENSIONS",
      });
      await refreshExtensionPermissionState();
      flash("Unpinned all extensions");
      if (hadFocus) {
        const firstStar = pinnedListEl.querySelector<HTMLButtonElement>(
          ".ext-pin-star-btn:not(:disabled)",
        );
        (firstStar ?? pinnedFilterInput).focus();
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not unpin all extensions");
    } finally {
      unpinAllBusy = false;
      renderPinnedAndShortcutsList();
    }
  });

  renderPinnedAndShortcutsList = () => {
    const focusTarget = pendingPinnedFocus ?? capturePinnedFocusFromDom();
    pendingPinnedFocus = null;
    stopActiveShortcutRecorder();
    extPinnedGate.hidden = extPermissionGranted;
    extPinnedBody.hidden = !extPermissionGranted;
    if (!extPermissionGranted || !extensionsState) return;

    const others = extensionsState.items.filter((item) => !item.isSelf);
    const byId = new Map<string, InstalledExtensionInfo>(others.map((it) => [it.id, it]));
    const pinnedOrder = extensionsState.pinnedExtensionIds.filter((id) => byId.has(id));
    const pinnedIndexMap = new Map<string, number>(pinnedOrder.map((id, idx) => [id, idx]));
    const shortcutsMap = extensionsState.extensionShortcuts;
    const shortcutCount = Object.keys(shortcutsMap).length;

    const onBarCount = settings.showPinnedExtensionsOnBar
      ? Math.min(pinnedOrder.length, settings.pinnedBarMaxCount)
      : 0;
    pinnedStatusEl.textContent = settings.showPinnedExtensionsOnBar
      ? `${pinnedOrder.length} / ${MAX_PINNED_EXTENSIONS} pinned (${onBarCount} on bar) · ${shortcutCount} shortcut${shortcutCount === 1 ? "" : "s"}`
      : `${pinnedOrder.length} / ${MAX_PINNED_EXTENSIONS} pinned (bar pills hidden) · ${shortcutCount} shortcut${shortcutCount === 1 ? "" : "s"}`;
    unpinAllBtn.disabled = unpinAllBusy || pinnedOrder.length === 0;

    // Pinned first in exact pinnedExtensionIds order, then unpinned A–Z
    const pinnedItems: InstalledExtensionInfo[] = [];
    for (const id of pinnedOrder) {
      const ext = byId.get(id);
      if (ext) pinnedItems.push(ext);
    }
    const unpinnedItems = others
      .filter((ext) => !pinnedIndexMap.has(ext.id))
      .sort((a, b) => a.name.localeCompare(b.name));

    const combined = pinnedOnlyFilter ? pinnedItems : [...pinnedItems, ...unpinnedItems];
    const q = pinnedFilterQuery.trim().toLowerCase();
    const filtered = q
      ? combined.filter(
          (ext) =>
            ext.name.toLowerCase().includes(q) ||
            ext.shortName.toLowerCase().includes(q) ||
            (shortcutsMap[ext.id] ?? "").toLowerCase().includes(q),
        )
      : combined;

    clearNode(pinnedListEl);

    if (filtered.length === 0) {
      pinnedListEl.appendChild(
        el("div", {
          className: "ext-empty-state",
          attrs: { role: "listitem" },
          text:
            others.length === 0
              ? "No other extensions are installed in this browser profile."
              : pinnedOnlyFilter && pinnedOrder.length === 0
                ? "No pinned extensions yet. Click the star next to any extension to pin it to Hover Bar."
                : "No extensions match your filter.",
        }),
      );
      restorePinnedFocus(focusTarget);
      return;
    }

    const canReorder = !q && pinnedOrder.length > 1;
    const atPinCap = pinnedOrder.length >= MAX_PINNED_EXTENSIONS;

    for (const ext of filtered) {
      const pinIdx = pinnedIndexMap.get(ext.id);
      const isPinned = pinIdx !== undefined;
      const onBar =
        isPinned && settings.showPinnedExtensionsOnBar && pinIdx < settings.pinnedBarMaxCount;
      const savedChord = Object.hasOwn(shortcutsMap, ext.id) ? shortcutsMap[ext.id] : undefined;
      const parsedSaved = savedChord ? parseShortcutChord(savedChord) : null;

      const starBtn = el(
        "button",
        {
          className: "ext-pin-star-btn",
          type: "button",
          title: isPinned
            ? `Unpin ${ext.name}`
            : atPinCap
              ? `Maximum of ${MAX_PINNED_EXTENSIONS} pinned extensions reached`
              : `Pin ${ext.name} to Hover Bar`,
          attrs: {
            "aria-pressed": isPinned ? "true" : "false",
            "aria-label": isPinned ? `Unpin ${ext.name}` : `Pin ${ext.name}`,
          },
          on: {
            click: async () => {
              if (!isPinned && atPinCap) {
                flash(`Maximum of ${MAX_PINNED_EXTENSIONS} pinned extensions reached`);
                return;
              }
              pendingPinnedFocus = { extId: ext.id, control: "star" };
              starBtn.disabled = true;
              try {
                await sendBg({
                  type: "TOGGLE_PIN_EXTENSION",
                  id: ext.id,
                  pinned: !isPinned,
                });
                await refreshExtensionPermissionState();
                flash(isPinned ? `Unpinned ${ext.shortName}` : `Pinned ${ext.shortName}`);
              } catch (err) {
                pendingPinnedFocus = null;
                flash(err instanceof Error ? err.message : "Could not update pin state");
                starBtn.disabled = false;
              }
            },
          },
        },
        makeStarSvg(isPinned, 14),
      ) as HTMLButtonElement;
      if (!isPinned && atPinCap) {
        starBtn.disabled = true;
      }

      const reorderGroup = isPinned
        ? el(
            "div",
            { className: "ext-reorder-btns" },
            el(
              "button",
              {
                className: "ext-reorder-btn",
                type: "button",
                title: `Move ${ext.name} up`,
                dataset: { dir: "up" },
                attrs: {
                  "aria-label": `Move ${ext.name} up`,
                  ...(!canReorder || pinIdx === 0 ? { disabled: "" } : {}),
                },
                on: {
                  click: async () => {
                    if (pinIdx <= 0) return;
                    pendingPinnedFocus = { extId: ext.id, control: "reorder-up" };
                    const nextOrder = [...pinnedOrder];
                    const prev = nextOrder[pinIdx - 1];
                    const cur = nextOrder[pinIdx];
                    if (!prev || !cur) return;
                    nextOrder[pinIdx - 1] = cur;
                    nextOrder[pinIdx] = prev;
                    try {
                      await sendBg({
                        type: "REORDER_PINNED_EXTENSIONS",
                        orderedIds: nextOrder,
                      });
                      await refreshExtensionPermissionState();
                    } catch (err) {
                      pendingPinnedFocus = null;
                      flash(
                        err instanceof Error ? err.message : "Could not reorder pinned extensions",
                      );
                    }
                  },
                },
              },
              makeArrowUpSvg(11),
            ),
            el(
              "button",
              {
                className: "ext-reorder-btn",
                type: "button",
                title: `Move ${ext.name} down`,
                dataset: { dir: "down" },
                attrs: {
                  "aria-label": `Move ${ext.name} down`,
                  ...(!canReorder || pinIdx >= pinnedOrder.length - 1 ? { disabled: "" } : {}),
                },
                on: {
                  click: async () => {
                    if (pinIdx >= pinnedOrder.length - 1) return;
                    pendingPinnedFocus = { extId: ext.id, control: "reorder-down" };
                    const nextOrder = [...pinnedOrder];
                    const cur = nextOrder[pinIdx];
                    const next = nextOrder[pinIdx + 1];
                    if (!cur || !next) return;
                    nextOrder[pinIdx] = next;
                    nextOrder[pinIdx + 1] = cur;
                    try {
                      await sendBg({
                        type: "REORDER_PINNED_EXTENSIONS",
                        orderedIds: nextOrder,
                      });
                      await refreshExtensionPermissionState();
                    } catch (err) {
                      pendingPinnedFocus = null;
                      flash(
                        err instanceof Error ? err.message : "Could not reorder pinned extensions",
                      );
                    }
                  },
                },
              },
              makeArrowDownSvg(11),
            ),
          )
        : null;

      // Interactive Shortcut Chord Recorder button
      const recorderBtn = el("button", {
        className: "ext-kbd-recorder",
        type: "button",
        dataset: {
          recording: "false",
          hasShortcut: parsedSaved ? "true" : "false",
        },
      }) as HTMLButtonElement;

      const renderRecorderIdleLabel = () => {
        clearNode(recorderBtn);
        recorderBtn.dataset.recording = "false";
        if (parsedSaved) {
          const badge = formatShortcutChord(parsedSaved, { platform: uiPlatform, style: "badge" });
          const spoken = formatShortcutChord(parsedSaved, { platform: uiPlatform, style: "aria" });
          recorderBtn.appendChild(el("kbd", { text: badge }));
          recorderBtn.title = `Assigned shortcut: ${formatShortcutChord(parsedSaved, { platform: uiPlatform, style: "full" })} — click to change`;
          recorderBtn.setAttribute(
            "aria-label",
            `Shortcut for ${ext.name}: ${spoken}. Activate to record a new shortcut.`,
          );
        } else {
          recorderBtn.textContent = "Set shortcut";
          recorderBtn.title = `Record keyboard shortcut for ${ext.name}`;
          recorderBtn.setAttribute("aria-label", `Set shortcut for ${ext.name}`);
        }
      };
      renderRecorderIdleLabel();

      const beginRecording = () => {
        if (activeShortcutRecorderBtn && activeShortcutRecorderBtn !== recorderBtn) {
          activeShortcutRecorderBtn.blur();
        }
        activeShortcutRecorderBtn = recorderBtn;
        recorderBtn.dataset.recording = "true";
        clearNode(recorderBtn);
        recorderBtn.textContent = "Press keys… (Esc)";
        recorderBtn.setAttribute(
          "aria-label",
          `Recording shortcut for ${ext.name}. Press a modifier plus key, Backspace to clear, or Escape to cancel.`,
        );
      };

      const cancelRecording = () => {
        if (activeShortcutRecorderBtn === recorderBtn) {
          activeShortcutRecorderBtn = null;
        }
        renderRecorderIdleLabel();
      };

      recorderBtn.addEventListener("click", () => {
        if (recorderBtn.dataset.recording === "true") {
          cancelRecording();
        } else {
          beginRecording();
        }
      });

      recorderBtn.addEventListener("blur", () => {
        if (recorderBtn.dataset.recording === "true") {
          cancelRecording();
        }
      });

      recorderBtn.addEventListener("keydown", (ev) => {
        if (recorderBtn.dataset.recording !== "true") {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            beginRecording();
          }
          return;
        }

        // Allow Tab / Shift+Tab to exit recording and traverse focus cleanly (WCAG 2.1.2 No Keyboard Trap)
        if (ev.key === "Tab") {
          cancelRecording();
          return;
        }

        ev.preventDefault();
        ev.stopPropagation();

        if (ev.key === "Escape") {
          cancelRecording();
          return;
        }

        if (
          (ev.key === "Backspace" || ev.key === "Delete") &&
          !ev.ctrlKey &&
          !ev.altKey &&
          !ev.metaKey &&
          !ev.shiftKey
        ) {
          cancelRecording();
          if (!parsedSaved) return;
          pendingPinnedFocus = { extId: ext.id, control: "recorder" };
          void sendBg<{ ok: true; id: string; chord: string | null }>({
            type: "SET_EXTENSION_SHORTCUT",
            id: ext.id,
            chord: null,
          })
            .then(async () => {
              await refreshExtensionPermissionState();
              flash(`Cleared shortcut for ${ext.shortName}`);
            })
            .catch((err) => {
              pendingPinnedFocus = null;
              flash(err instanceof Error ? err.message : "Could not clear shortcut");
            });
          return;
        }

        const rawChord = chordFromKeyboardEvent(ev);
        if (!rawChord) {
          // Modifier-only press — keep waiting for the main key
          return;
        }

        const safety = isSafeExtensionShortcut(rawChord, ownHoverBarChords);
        if (!safety.safe) {
          flash(safety.message);
          return;
        }

        const canonical = safety.chord.canonical;
        const formatted = formatShortcutChord(safety.chord, {
          platform: uiPlatform,
          style: "badge",
        });
        cancelRecording();
        pendingPinnedFocus = { extId: ext.id, control: "recorder" };

        void sendBg<{
          ok: true;
          id: string;
          chord: string | null;
          extensionShortcuts: Record<string, string>;
          clearedConflictId?: string;
        }>({
          type: "SET_EXTENSION_SHORTCUT",
          id: ext.id,
          chord: canonical,
          force: true,
        })
          .then(async (res) => {
            const conflictName = res.clearedConflictId
              ? (byId.get(res.clearedConflictId)?.shortName ?? "another extension")
              : null;
            await refreshExtensionPermissionState();
            flash(
              conflictName
                ? `Assigned ${formatted} to ${ext.shortName} (cleared from ${conflictName})`
                : `Assigned ${formatted} to ${ext.shortName}`,
            );
          })
          .catch((err) => {
            pendingPinnedFocus = null;
            flash(err instanceof Error ? err.message : "Could not save shortcut");
          });
      });

      const clearKbdBtn = el(
        "button",
        {
          className: "ext-kbd-clear-btn",
          type: "button",
          title: `Clear shortcut for ${ext.name}`,
          attrs: {
            "aria-label": `Clear shortcut for ${ext.name}`,
            ...(parsedSaved ? {} : { hidden: "" }),
          },
          on: {
            click: async () => {
              pendingPinnedFocus = { extId: ext.id, control: "clear" };
              try {
                await sendBg({
                  type: "SET_EXTENSION_SHORTCUT",
                  id: ext.id,
                  chord: null,
                });
                await refreshExtensionPermissionState();
                flash(`Cleared shortcut for ${ext.shortName}`);
              } catch (err) {
                pendingPinnedFocus = null;
                flash(err instanceof Error ? err.message : "Could not clear shortcut");
              }
            },
          },
        },
        makeCloseSvg(11),
      );

      const placementBadge = isPinned
        ? el("span", {
            className: "ext-bar-badge",
            dataset: { placement: onBar ? "bar" : "dropdown" },
            text: onBar ? "On Bar" : "Dropdown only",
          })
        : null;

      const rowEl = el(
        "div",
        {
          className: "ext-manage-row",
          dataset: {
            extId: ext.id,
            pinned: isPinned ? "true" : "false",
            enabled: ext.enabled ? "true" : "false",
          },
          attrs: { role: "listitem" },
        },
        starBtn,
        reorderGroup,
        createExtensionIconNode(ext, 20, "ext-manage-icon"),
        el(
          "div",
          { className: "ext-manage-info" },
          el("span", { className: "ext-manage-name", text: ext.name }),
          el(
            "div",
            { className: "ext-manage-meta" },
            el("span", {
              className: "ext-manage-state",
              dataset: { enabled: ext.enabled ? "true" : "false" },
              text: ext.enabled ? "Enabled" : "Disabled",
            }),
            placementBadge,
          ),
        ),
        el("div", { className: "ext-shortcut-controls" }, recorderBtn, clearKbdBtn),
      );

      pinnedListEl.appendChild(rowEl);
    }

    restorePinnedFocus(focusTarget);
  };

  // --------------------------------------------------------------------------
  // Sub-Tab 3: Profiles (#hb-ext-panel-profiles)
  // --------------------------------------------------------------------------
  const extProfilesGate = makePermissionGateBox(
    "Grant the optional Chrome extensions permission to capture your active extension set, switch workspaces in 1 click, and undo changes within 6 seconds.",
  );

  const captureProfileBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm",
      id: "hb-ext-capture-profile-btn",
      type: "button",
    },
    makePlusSvg(12),
    "Capture Current Active",
  ) as HTMLButtonElement;

  const newProfileBtn = el("button", {
    className: "btn btn-sm",
    id: "hb-ext-new-profile-btn",
    type: "button",
    text: "New Profile",
  }) as HTMLButtonElement;

  const triggerProfileApply = async (
    req: { profileId?: string; preset?: "minimal" | "all-on" },
    busyBtn?: HTMLButtonElement,
  ) => {
    if (busyBtn) busyBtn.disabled = true;
    try {
      const res = await sendBg<ApplyExtensionProfileResult>({
        type: "APPLY_EXTENSION_PROFILE",
        profileId: req.profileId,
        preset: req.preset,
      });
      await refreshExtensionPermissionState();
      const parts: string[] = [];
      if (res.enabledCount > 0) parts.push(`${res.enabledCount} on`);
      if (res.disabledCount > 0) parts.push(`${res.disabledCount} off`);
      const summary = parts.length > 0 ? parts.join(", ") : "no changes needed";

      if (res.undoId) {
        const undoId = res.undoId;
        flash(`Applied "${res.profileName}" (${summary})`, {
          durationMs: 6000,
          actionLabel: "Undo",
          onAction: () => {
            void sendBg<UndoExtensionProfileResult>({
              type: "UNDO_EXTENSION_PROFILE",
              undoId,
            })
              .then(async (undoRes) => {
                await refreshExtensionPermissionState();
                if (undoRes.ok) {
                  flash(
                    `Undid "${res.profileName}" (restored ${undoRes.restoredCount} extension${undoRes.restoredCount === 1 ? "" : "s"})`,
                  );
                } else {
                  flash("Undo window expired");
                }
              })
              .catch((err) => {
                flash(err instanceof Error ? err.message : "Could not undo profile switch");
              });
          },
        });
      } else {
        flash(`"${res.profileName}" already active (${summary})`);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not apply extension profile");
    } finally {
      if (busyBtn) busyBtn.disabled = false;
    }
  };

  const minimalPresetBtn = el("button", {
    className: "btn btn-sm",
    id: "hb-ext-preset-minimal-btn",
    type: "button",
    text: "Minimal — All Off",
    title: "Disable all non-policy extensions except Hover Bar (with 6s Undo)",
    on: {
      click: () => {
        void triggerProfileApply({ preset: "minimal" }, minimalPresetBtn);
      },
    },
  }) as HTMLButtonElement;

  const allOnPresetBtn = el("button", {
    className: "btn btn-sm",
    id: "hb-ext-preset-allon-btn",
    type: "button",
    text: "Restore All On",
    title: "Enable all installed extensions (with 6s Undo)",
    on: {
      click: () => {
        void triggerProfileApply({ preset: "all-on" }, allOnPresetBtn);
      },
    },
  }) as HTMLButtonElement;

  // Inline Profile Editor (#hb-ext-profile-editor, [hidden] by default)
  let editorProfileId: string | null = null;
  let editorIcon: ExtensionProfileIcon = "layers";
  let editorMode: ExtensionProfileMode = "exact";
  let editorSelectedIds = new Set<string>();
  let editorFilterQuery = "";

  const editorHeadingEl = el("h3", { className: "ext-editor-title", text: "New Profile" });
  const editorNameInput = el("input", {
    className: "ext-editor-name-input",
    id: "hb-ext-profile-name-input",
    type: "text",
    attrs: {
      maxlength: "48",
      placeholder: "e.g., Dev Mode, Focus, Design",
      "aria-label": "Profile name",
      autocomplete: "off",
    },
  }) as HTMLInputElement;

  const iconPickerBtns = new Map<ExtensionProfileIcon, HTMLButtonElement>();
  const iconPickerGroup = el("div", {
    className: "ext-icon-picker",
    attrs: { role: "radiogroup", "aria-label": "Profile icon" },
  });

  const setEditorIcon = (nextIcon: ExtensionProfileIcon) => {
    editorIcon = nextIcon;
    let anyChecked = false;
    for (const [id, btn] of iconPickerBtns) {
      const checked = id === nextIcon;
      if (checked) anyChecked = true;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    if (!anyChecked) {
      const firstBtn = iconPickerBtns.get("layers");
      if (firstBtn) firstBtn.tabIndex = 0;
    }
  };

  for (let i = 0; i < PROFILE_PICKER_ICONS.length; i++) {
    const item = PROFILE_PICKER_ICONS[i];
    if (!item) continue;
    const btn = el(
      "button",
      {
        className: "ext-icon-choice",
        type: "button",
        title: item.label,
        attrs: {
          role: "radio",
          "aria-label": item.label,
          "aria-checked": item.id === editorIcon ? "true" : "false",
          tabindex: item.id === editorIcon ? "0" : "-1",
        },
        on: { click: () => setEditorIcon(item.id) },
      },
      makeProfileIconSvg(item.id, 15),
    );
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % PROFILE_PICKER_ICONS.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + PROFILE_PICKER_ICONS.length) % PROFILE_PICKER_ICONS.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = PROFILE_PICKER_ICONS.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextItem = PROFILE_PICKER_ICONS[nextIdx];
        if (nextItem) {
          setEditorIcon(nextItem.id);
          iconPickerBtns.get(nextItem.id)?.focus();
        }
      }
    });
    iconPickerBtns.set(item.id, btn);
    iconPickerGroup.appendChild(btn);
  }

  const modeHintEl = el("span", {
    className: "ext-editor-mode-hint",
    text: "Enables selected extensions and disables all other extensions (Hover Bar stays on).",
  });
  const modePickerBtns = new Map<ExtensionProfileMode, HTMLButtonElement>();
  const modePickerTrack = el("div", {
    className: "seg-track",
    attrs: { role: "radiogroup", "aria-label": "Profile switch mode" },
  });

  const setEditorMode = (nextMode: ExtensionProfileMode) => {
    editorMode = nextMode;
    for (const [m, btn] of modePickerBtns) {
      const checked = m === nextMode;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    modeHintEl.textContent =
      nextMode === "exact"
        ? "Enables selected extensions and disables all other extensions (Hover Bar stays on)."
        : "Enables selected extensions without disabling extensions that are already on.";
  };

  const modeOpts: ReadonlyArray<readonly [ExtensionProfileMode, string]> = [
    ["exact", "Exact Switch"],
    ["additive", "Additive Group"],
  ];
  for (let i = 0; i < modeOpts.length; i++) {
    const opt = modeOpts[i];
    if (!opt) continue;
    const [val, label] = opt;
    const btn = el("button", {
      className: "seg-option",
      type: "button",
      text: label,
      attrs: {
        role: "radio",
        "aria-checked": val === editorMode ? "true" : "false",
        tabindex: val === editorMode ? "0" : "-1",
      },
      on: { click: () => setEditorMode(val) },
    });
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % modeOpts.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + modeOpts.length) % modeOpts.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = modeOpts.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = modeOpts[nextIdx];
        if (nextOpt) {
          setEditorMode(nextOpt[0]);
          modePickerBtns.get(nextOpt[0])?.focus();
        }
      }
    });
    modePickerBtns.set(val, btn);
    modePickerTrack.appendChild(btn);
  }

  const editorChecklistFilter = el("input", {
    className: "ext-editor-filter",
    type: "search",
    attrs: {
      placeholder: "Filter extensions…",
      "aria-label": "Filter extensions in profile editor",
      autocomplete: "off",
    },
  }) as HTMLInputElement;
  const editorSelectedCountEl = el("span", {
    className: "ext-editor-count",
    text: "0 selected",
  });
  const editorChecklistEl = el("div", { className: "ext-profile-checklist" });

  const renderEditorChecklist = () => {
    clearNode(editorChecklistEl);
    const others = (extensionsState?.items ?? [])
      .filter((it) => !it.isSelf)
      .sort((a, b) => a.name.localeCompare(b.name));
    const q = editorFilterQuery.trim().toLowerCase();
    const filtered = q ? others.filter((it) => it.name.toLowerCase().includes(q)) : others;

    editorSelectedCountEl.textContent = `${editorSelectedIds.size} selected`;

    if (filtered.length === 0) {
      editorChecklistEl.appendChild(
        el("div", {
          className: "ext-empty-state",
          text: others.length === 0 ? "No other extensions installed." : "No matching extensions.",
        }),
      );
      return;
    }

    for (const ext of filtered) {
      const cb = el("input", { type: "checkbox" }) as HTMLInputElement;
      cb.checked = editorSelectedIds.has(ext.id);
      cb.addEventListener("change", () => {
        if (cb.checked) editorSelectedIds.add(ext.id);
        else editorSelectedIds.delete(ext.id);
        editorSelectedCountEl.textContent = `${editorSelectedIds.size} selected`;
      });

      editorChecklistEl.appendChild(
        el(
          "label",
          { className: "check-chip ext-check-chip", title: ext.name },
          cb,
          createExtensionIconNode(ext, 16, "ext-check-icon"),
          el("span", { className: "check-chip-title", text: ext.name }),
          el("span", {
            className: "check-chip-count",
            text: ext.enabled ? "On" : "Off",
          }),
        ),
      );
    }
  };

  editorChecklistFilter.addEventListener("input", () => {
    editorFilterQuery = editorChecklistFilter.value;
    renderEditorChecklist();
  });

  const editorActiveNowBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Active Now",
    on: {
      click: () => {
        editorSelectedIds = new Set(
          (extensionsState?.items ?? [])
            .filter((it) => !it.isSelf && it.enabled)
            .map((it) => it.id),
        );
        renderEditorChecklist();
      },
    },
  });
  const editorAllBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "All",
    on: {
      click: () => {
        editorSelectedIds = new Set(
          (extensionsState?.items ?? []).filter((it) => !it.isSelf).map((it) => it.id),
        );
        renderEditorChecklist();
      },
    },
  });
  const editorNoneBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "None",
    on: {
      click: () => {
        editorSelectedIds = new Set();
        renderEditorChecklist();
      },
    },
  });

  const editorCancelBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Cancel",
  }) as HTMLButtonElement;
  const editorSaveBtn = el("button", {
    className: "btn btn-primary btn-sm",
    type: "button",
    text: "Save Profile",
  }) as HTMLButtonElement;

  const profileEditorEl = el(
    "div",
    {
      className: "ext-profile-editor",
      id: "hb-ext-profile-editor",
      attrs: { hidden: "" },
    },
    editorHeadingEl,
    el(
      "div",
      { className: "ext-editor-field" },
      el("label", {
        className: "ext-editor-label",
        text: "Profile Name",
        attrs: { for: "hb-ext-profile-name-input" },
      }),
      editorNameInput,
    ),
    el(
      "div",
      { className: "ext-editor-field" },
      el("span", { className: "ext-editor-label", text: "Icon" }),
      iconPickerGroup,
    ),
    el(
      "div",
      { className: "ext-editor-field" },
      el("span", { className: "ext-editor-label", text: "Switch Mode" }),
      modePickerTrack,
      modeHintEl,
    ),
    el(
      "div",
      { className: "ext-editor-field" },
      el(
        "div",
        { className: "ext-editor-checklist-head" },
        el("span", { className: "ext-editor-label", text: "Included Extensions" }),
        editorSelectedCountEl,
      ),
      el(
        "div",
        { className: "ext-editor-checklist-tools" },
        editorChecklistFilter,
        el(
          "div",
          { className: "ext-editor-quick-btns" },
          editorActiveNowBtn,
          editorAllBtn,
          editorNoneBtn,
        ),
      ),
      editorChecklistEl,
    ),
    el("div", { className: "ext-editor-footer" }, editorCancelBtn, editorSaveBtn),
  );

  const closeProfileEditor = () => {
    profileEditorEl.hidden = true;
    editorProfileId = null;
    editorFilterQuery = "";
    editorChecklistFilter.value = "";
  };

  const openProfileEditor = (opts: {
    mode: "capture" | "new" | "edit";
    profile?: ExtensionProfile;
  }) => {
    editorFilterQuery = "";
    editorChecklistFilter.value = "";
    if (opts.mode === "edit" && opts.profile) {
      editorProfileId = opts.profile.id;
      editorHeadingEl.textContent = `Edit "${opts.profile.name}"`;
      editorNameInput.value = opts.profile.name;
      setEditorIcon(
        PROFILE_PICKER_ICONS.some((ic) => ic.id === opts.profile?.icon)
          ? opts.profile.icon
          : "layers",
      );
      setEditorMode(opts.profile.mode);
      editorSelectedIds = new Set(opts.profile.extensionIds);
    } else if (opts.mode === "capture") {
      editorProfileId = null;
      const existingCount = extensionsState?.extensionProfiles.length ?? 0;
      editorHeadingEl.textContent = "Capture Current Active Extensions";
      editorNameInput.value = `Workspace ${existingCount + 1}`;
      setEditorIcon("sparkles");
      setEditorMode("exact");
      editorSelectedIds = new Set(
        (extensionsState?.items ?? []).filter((it) => !it.isSelf && it.enabled).map((it) => it.id),
      );
    } else {
      editorProfileId = null;
      editorHeadingEl.textContent = "New Extension Profile";
      editorNameInput.value = "";
      setEditorIcon("layers");
      setEditorMode("exact");
      editorSelectedIds = new Set();
    }
    renderEditorChecklist();
    profileEditorEl.hidden = false;
    editorNameInput.focus();
    editorNameInput.select();
  };

  captureProfileBtn.addEventListener("click", () => {
    openProfileEditor({ mode: "capture" });
  });
  newProfileBtn.addEventListener("click", () => {
    openProfileEditor({ mode: "new" });
  });
  editorCancelBtn.addEventListener("click", () => closeProfileEditor());

  const saveCurrentProfile = async () => {
    const cleanName = editorNameInput.value.trim();
    if (!cleanName) {
      flash("Enter a profile name");
      editorNameInput.focus();
      return;
    }
    editorSaveBtn.disabled = true;
    try {
      const res = await sendBg<{
        ok: true;
        profile: ExtensionProfile;
        extensionProfiles: ExtensionProfile[];
      }>({
        type: "SAVE_EXTENSION_PROFILE",
        profile: {
          id: editorProfileId ?? undefined,
          name: cleanName,
          icon: editorIcon,
          mode: editorMode,
          extensionIds: Array.from(editorSelectedIds),
        },
      });
      closeProfileEditor();
      await refreshExtensionPermissionState();
      flash(`Saved profile "${res.profile.name}"`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      editorSaveBtn.disabled = false;
    }
  };

  editorSaveBtn.addEventListener("click", () => {
    void saveCurrentProfile();
  });
  editorNameInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      void saveCurrentProfile();
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      closeProfileEditor();
    }
  });

  const profilesListEl = el("div", {
    className: "ext-profiles-list",
    id: "hb-ext-profiles-list",
    attrs: { role: "list", "aria-label": "Saved extension profiles" },
  });

  const extProfilesBody = el(
    "div",
    { className: "ext-subpanel-body", attrs: { hidden: "" } },
    el(
      "div",
      { className: "ext-profiles-toolbar" },
      el("div", { className: "ext-profiles-primary-actions" }, captureProfileBtn, newProfileBtn),
      el(
        "div",
        { className: "ext-profile-quick-row" },
        el("span", { className: "ext-quick-label", text: "Quick:" }),
        minimalPresetBtn,
        allOnPresetBtn,
      ),
    ),
    profileEditorEl,
    profilesListEl,
  );

  extProfilesPanel.appendChild(extProfilesGate);
  extProfilesPanel.appendChild(extProfilesBody);

  const deleteConfirmTimers = new Map<string, number>();

  type ProfileFocusTarget = {
    profileId: string;
    action: "apply" | "edit" | "delete";
    index: number;
  };
  let pendingProfileFocus: ProfileFocusTarget | null = null;

  const captureProfileFocusFromDom = (): ProfileFocusTarget | null => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !profilesListEl.contains(active)) {
      return null;
    }
    const card = active.closest<HTMLElement>(".ext-profile-card[data-profile-id]");
    const profileId = card?.dataset.profileId;
    if (!card || !profileId) return null;
    const cards = Array.from(profilesListEl.querySelectorAll<HTMLElement>(".ext-profile-card"));
    const index = Math.max(0, cards.indexOf(card));
    const rawAction = active.dataset.action;
    const action: "apply" | "edit" | "delete" =
      rawAction === "edit" || rawAction === "delete" ? rawAction : "apply";
    return { profileId, action, index };
  };

  const restoreProfileFocus = (target: ProfileFocusTarget | null) => {
    if (!target) return;
    const cards = Array.from(profilesListEl.querySelectorAll<HTMLElement>(".ext-profile-card"));
    const focusIfFocusable = (btn: HTMLButtonElement | null | undefined): boolean => {
      if (!btn || btn.hidden || btn.disabled) return false;
      btn.focus();
      return true;
    };

    const matchCard = cards.find((c) => c.dataset.profileId === target.profileId);
    if (matchCard) {
      if (
        focusIfFocusable(
          matchCard.querySelector<HTMLButtonElement>(`button[data-action="${target.action}"]`),
        ) ||
        focusIfFocusable(matchCard.querySelector<HTMLButtonElement>('button[data-action="apply"]'))
      ) {
        return;
      }
    }

    if (cards.length > 0) {
      const nextCard = cards[Math.min(target.index, cards.length - 1)];
      if (
        focusIfFocusable(nextCard?.querySelector<HTMLButtonElement>('button[data-action="apply"]'))
      ) {
        return;
      }
    }

    if (!focusIfFocusable(captureProfileBtn)) {
      if (!focusIfFocusable(newProfileBtn)) {
        minimalPresetBtn.focus();
      }
    }
  };

  const renderProfilesPanel = () => {
    const focusTarget = pendingProfileFocus ?? captureProfileFocusFromDom();
    pendingProfileFocus = null;
    extProfilesGate.hidden = extPermissionGranted;
    extProfilesBody.hidden = !extPermissionGranted;
    if (!extPermissionGranted || !extensionsState) return;

    const profiles = extensionsState.extensionProfiles;
    const atCap = profiles.length >= MAX_EXTENSION_PROFILES;
    captureProfileBtn.disabled = atCap;
    newProfileBtn.disabled = atCap;

    if (!profileEditorEl.hidden) {
      renderEditorChecklist();
    }

    for (const timer of deleteConfirmTimers.values()) {
      window.clearTimeout(timer);
    }
    deleteConfirmTimers.clear();
    clearNode(profilesListEl);

    if (profiles.length === 0) {
      profilesListEl.appendChild(
        el("div", {
          className: "ext-empty-state",
          attrs: { role: "listitem" },
          text: 'No saved extension profiles yet. Click "Capture Current Active" to snapshot your enabled extensions for 1-click switching.',
        }),
      );
      restoreProfileFocus(focusTarget);
      return;
    }

    const nameById = new Map<string, string>(
      extensionsState.items.map((it) => [it.id, it.shortName || it.name]),
    );

    for (let profIdx = 0; profIdx < profiles.length; profIdx++) {
      const prof = profiles[profIdx];
      if (!prof) continue;
      const isActive = extensionsState.activeExtensionProfileId === prof.id;
      const previewNames = prof.extensionIds
        .map((id) => nameById.get(id))
        .filter((n): n is string => Boolean(n));
      const previewText =
        previewNames.length > 0
          ? `${previewNames.slice(0, 3).join(", ")}${previewNames.length > 3 ? ` +${previewNames.length - 3}` : ""}`
          : "No installed extensions selected";

      const applyBtn = el("button", {
        className: isActive ? "btn btn-sm" : "btn btn-primary btn-sm",
        type: "button",
        text: isActive ? "Re-apply" : "Apply",
        dataset: { action: "apply" },
        on: {
          click: () => {
            pendingProfileFocus = { profileId: prof.id, action: "apply", index: profIdx };
            void triggerProfileApply({ profileId: prof.id }, applyBtn);
          },
        },
      }) as HTMLButtonElement;

      const editBtn = el("button", {
        className: "btn btn-sm",
        type: "button",
        text: "Edit",
        dataset: { action: "edit" },
        on: {
          click: () => {
            openProfileEditor({ mode: "edit", profile: prof });
          },
        },
      }) as HTMLButtonElement;

      const deleteBtn = el("button", {
        className: "btn btn-sm btn-danger",
        type: "button",
        text: "Delete",
        dataset: { confirming: "false", action: "delete" },
      }) as HTMLButtonElement;

      deleteBtn.addEventListener("click", async () => {
        if (deleteBtn.dataset.confirming !== "true") {
          deleteBtn.dataset.confirming = "true";
          deleteBtn.textContent = "Confirm?";
          const prevTimer = deleteConfirmTimers.get(prof.id);
          if (prevTimer !== undefined) window.clearTimeout(prevTimer);
          const timer = window.setTimeout(() => {
            deleteConfirmTimers.delete(prof.id);
            if (deleteBtn.isConnected) {
              deleteBtn.dataset.confirming = "false";
              deleteBtn.textContent = "Delete";
            }
          }, 4000);
          deleteConfirmTimers.set(prof.id, timer);
          return;
        }

        const prevTimer = deleteConfirmTimers.get(prof.id);
        if (prevTimer !== undefined) {
          window.clearTimeout(prevTimer);
          deleteConfirmTimers.delete(prof.id);
        }
        pendingProfileFocus = { profileId: prof.id, action: "delete", index: profIdx };
        deleteBtn.disabled = true;
        try {
          await sendBg({ type: "DELETE_EXTENSION_PROFILE", profileId: prof.id });
          if (editorProfileId === prof.id) closeProfileEditor();
          await refreshExtensionPermissionState();
          flash(`Deleted profile "${prof.name}"`);
        } catch (err) {
          pendingProfileFocus = null;
          flash(err instanceof Error ? err.message : "Could not delete profile");
          deleteBtn.disabled = false;
          deleteBtn.dataset.confirming = "false";
          deleteBtn.textContent = "Delete";
        }
      });

      profilesListEl.appendChild(
        el(
          "div",
          {
            className: "ext-profile-card",
            dataset: {
              profileId: prof.id,
              active: isActive ? "true" : "false",
            },
            attrs: { role: "listitem" },
          },
          el(
            "span",
            { className: "ext-profile-glyph", attrs: { "aria-hidden": "true" } },
            makeProfileIconSvg(prof.icon, 16),
          ),
          el(
            "div",
            { className: "ext-profile-info" },
            el(
              "div",
              { className: "ext-profile-title-row" },
              el("span", { className: "ext-profile-name", text: prof.name }),
              el("span", {
                className: "ext-profile-mode-pill",
                text: prof.mode === "exact" ? "Exact Switch" : "Additive",
              }),
              isActive
                ? el("span", { className: "ext-profile-active-pill", text: "Active" })
                : null,
            ),
            el("span", {
              className: "ext-profile-meta",
              text: `${prof.extensionIds.length} extension${prof.extensionIds.length === 1 ? "" : "s"} · ${previewText}`,
            }),
          ),
          el("div", { className: "ext-profile-actions" }, applyBtn, editBtn, deleteBtn),
        ),
      );
    }

    restoreProfileFocus(focusTarget);
  };

  // --------------------------------------------------------------------------
  // Sub-Tab 4: Native Bridge (#hb-ext-panel-bridge)
  // --------------------------------------------------------------------------
  const bridgeExplainer = el(
    "div",
    { className: "ext-bridge-explainer" },
    el("strong", { text: "1-Click Extension Popup Launch via Local Companion" }),
    el("p", {
      text: "Chrome forbids extensions from opening another extension's popup directly. The optional local-only Rust bridge dispatches your allowlisted keyboard shortcut to Chrome so clicking any pinned pill or row opens its popup immediately.",
    }),
  );
  extBridgePanel.appendChild(bridgeExplainer);

  let syncBridgeUi = () => {};
  let runBridgePing = async (_showToast = true) => {};

  // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request synchronously before any await
  const requestNativeMessagingSync = (opts?: {
    enableSettingOnGrant?: boolean;
    revertCheckbox?: HTMLInputElement;
  }) => {
    if (bridgePermBusy) return;
    if (typeof chrome.permissions?.request !== "function") {
      if (opts?.revertCheckbox) opts.revertCheckbox.checked = false;
      flash("Optional permissions API is unavailable");
      return;
    }
    bridgePermBusy = true;
    bridgePermBtn.disabled = true;
    const reqPromise = chrome.permissions.request({ permissions: ["nativeMessaging"] });
    void reqPromise
      .then(async (granted) => {
        nativeBridgePermissionGranted = granted;
        if (granted && opts?.enableSettingOnGrant) {
          await patch({ nativeBridgeEnabled: true }, "Native Shortcut Bridge enabled");
        } else if (!granted && opts?.revertCheckbox) {
          opts.revertCheckbox.checked = false;
        }
        await refreshExtensionPermissionState();
        if (granted) {
          flash("Native Messaging permission granted");
          void runBridgePing(false);
        } else {
          flash("Native Messaging permission was not granted");
        }
      })
      .catch(() => {
        if (opts?.revertCheckbox) opts.revertCheckbox.checked = false;
        flash("Could not request Native Messaging permission");
      })
      .finally(() => {
        bridgePermBusy = false;
        syncBridgeUi();
      });
  };

  const bridgeEnableRow = makeToggleRow(
    "bookmarks",
    extensionsCard,
    "Enable Native Shortcut Bridge",
    "Dispatch assigned extension shortcuts through the local companion host when clicking pinned pills or extension rows.",
    "nativeBridgeEnabled",
    {
      extSubPanel: "bridge",
      isDimmed: () => !nativeBridgePermissionGranted,
      dynamicDesc: (s) => {
        if (!nativeBridgePermissionGranted) {
          return "Requires optional Native Messaging permission (toggling on will prompt for permission).";
        }
        return s.nativeBridgeEnabled
          ? "Active — clicking a pinned pill or row with a shortcut launches it via the local companion."
          : "Disabled — shortcut badges remain visible as reference without triggering the companion.";
      },
      keywords: "native shortcut bridge companion host launch popup local rust nativeMessaging",
      onBeforeChange: (nextChecked, checkbox) => {
        if (nextChecked && !nativeBridgePermissionGranted) {
          requestNativeMessagingSync({ enableSettingOnGrant: true, revertCheckbox: checkbox });
          return true;
        }
        return false;
      },
    },
  );
  extBridgePanel.appendChild(bridgeEnableRow);

  const bridgeHealthLabel = el("span", { text: "Permission Required" });
  const bridgeHealthPill = el(
    "span",
    { className: "ext-perm-pill", id: "hb-bridge-health-pill", dataset: { state: "required" } },
    el("span", { className: "ext-perm-dot", attrs: { "aria-hidden": "true" } }),
    bridgeHealthLabel,
  );
  const bridgeDiagEl = el("span", {
    className: "ext-perm-summary",
    id: "hb-bridge-diag",
    attrs: { "aria-live": "polite" },
    text: "Grant optional Native Messaging permission, then run the companion installer below.",
  });
  const bridgePermBtn = el("button", {
    className: "btn btn-primary btn-sm",
    id: "hb-bridge-perm-btn",
    type: "button",
    text: "Grant Native Messaging",
  }) as HTMLButtonElement;
  const bridgePingBtn = el("button", {
    className: "btn btn-sm",
    id: "hb-bridge-ping-btn",
    type: "button",
    text: "Test Bridge Connection",
    attrs: { disabled: "" },
  }) as HTMLButtonElement;

  const bridgeBanner = el(
    "div",
    {
      className: "ext-perm-banner ext-bridge-banner",
      id: "hb-bridge-banner",
      dataset: { state: "required" },
    },
    el("div", { className: "ext-perm-info" }, bridgeHealthPill, bridgeDiagEl),
    el("div", { className: "ext-perm-actions" }, bridgePermBtn, bridgePingBtn),
  );
  extBridgePanel.appendChild(bridgeBanner);

  // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request/remove synchronously
  bridgePermBtn.addEventListener("click", () => {
    if (bridgePermBusy) return;
    if (!nativeBridgePermissionGranted) {
      requestNativeMessagingSync();
      return;
    }
    if (typeof chrome.permissions?.remove !== "function") {
      flash("Optional permissions API is unavailable");
      return;
    }
    bridgePermBusy = true;
    bridgePermBtn.disabled = true;
    const removePromise = chrome.permissions.remove({ permissions: ["nativeMessaging"] });
    void removePromise
      .then(async (removed) => {
        if (removed) {
          lastBridgePing = null;
          if (settings.nativeBridgeEnabled) {
            await patch({ nativeBridgeEnabled: false }, "Revoked Native Messaging permission");
          } else {
            flash("Revoked Native Messaging permission");
          }
        }
        await refreshExtensionPermissionState();
      })
      .catch(() => {
        flash("Could not revoke Native Messaging permission");
      })
      .finally(() => {
        bridgePermBusy = false;
        syncBridgeUi();
      });
  });

  runBridgePing = async (showToast = true) => {
    if (bridgePingBusy || !nativeBridgePermissionGranted) return;
    bridgePingBusy = true;
    bridgePingBtn.disabled = true;
    bridgePingBtn.textContent = "Testing…";
    try {
      const res = await sendBg<NativeBridgePingResult>({ type: "PING_NATIVE_BRIDGE" });
      lastBridgePing = res;
      syncBridgeUi();
      if (showToast) {
        flash(
          res.connected
            ? `Bridge connected (${res.hostVersion ?? "ok"}${typeof res.latencyMs === "number" ? ` · ${res.latencyMs}ms` : ""})`
            : res.error || "Native bridge host is not responding",
        );
      }
    } catch (err) {
      lastBridgePing = {
        connected: false,
        permissionGranted: nativeBridgePermissionGranted,
        errorCode: "PING_ERROR",
        error: err instanceof Error ? err.message : "Could not ping native bridge",
      };
      syncBridgeUi();
      if (showToast) {
        flash(lastBridgePing.error ?? "Could not ping native bridge");
      }
    } finally {
      bridgePingBusy = false;
      bridgePingBtn.textContent = "Test Bridge Connection";
      syncBridgeUi();
    }
  };

  bridgePingBtn.addEventListener("click", () => {
    void runBridgePing(true);
  });

  // OS-Tabbed Companion Installer Card
  const extensionId = chrome.runtime.id;
  let activeBridgeOs: BridgeOsTab =
    uiPlatform === "mac" ? "macos" : uiPlatform === "win" ? "windows" : "linux";

  const bridgeOsDefs: ReadonlyArray<{
    id: BridgeOsTab;
    label: string;
    installCmd: string;
    uninstallCmd: string;
    note: string;
  }> = [
    {
      id: "macos",
      label: "macOS",
      installCmd: `./scripts/install-bridge.sh --extension-id ${extensionId}`,
      uninstallCmd: "./scripts/install-bridge.sh --uninstall",
      note: "Allow hoverbar-bridge in System Settings › Privacy & Security › Accessibility if macOS prompts on first launch.",
    },
    {
      id: "linux",
      label: "Linux",
      installCmd: `./scripts/install-bridge.sh --extension-id ${extensionId}`,
      uninstallCmd: "./scripts/install-bridge.sh --uninstall",
      note: "Works on X11 and XWayland sessions. Pure Wayland compositors block synthetic keystrokes by design.",
    },
    {
      id: "windows",
      label: "Windows",
      installCmd: `.\\scripts\\install-bridge.ps1 -ExtensionId ${extensionId}`,
      uninstallCmd: ".\\scripts\\install-bridge.ps1 -Uninstall",
      note: "Registers a per-user HKCU Native Messaging Host manifest for Chrome/Edge/Brave (no Administrator elevation needed).",
    },
  ];

  const bridgeOsTablist = el("div", {
    className: "seg-track ext-bridge-os-tabs",
    attrs: { role: "tablist", "aria-label": "Companion installer operating system" },
  });
  const bridgeOsBtns = new Map<BridgeOsTab, HTMLButtonElement>();
  const bridgeCmdCode = el("code", { className: "ext-bridge-cmd-code" });
  const bridgeOsNoteEl = el("p", { className: "ext-bridge-os-note" });
  const bridgeUninstallCode = el("code", { className: "ext-bridge-uninstall-code" });

  const copyToClipboard = async (text: string, okMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(okMsg);
    } catch {
      flash("Copy failed — select the text manually");
    }
  };

  const bridgeCopyIdBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          void copyToClipboard(extensionId, "Copied Extension ID");
        },
      },
    },
    makeCopySvg(12),
    "Copy ID",
  );

  const bridgeCopyCmdBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          const def = bridgeOsDefs.find((d) => d.id === activeBridgeOs) ?? bridgeOsDefs[0];
          if (def) void copyToClipboard(def.installCmd, `Copied ${def.label} install command`);
        },
      },
    },
    makeCopySvg(12),
    "Copy Command",
  );

  const bridgeOsPanel = el(
    "div",
    {
      className: "ext-bridge-os-panel",
      id: "hb-bridge-os-panel",
      attrs: { role: "tabpanel", "aria-labelledby": `hb-bridge-os-${activeBridgeOs}` },
    },
    el(
      "div",
      { className: "ext-bridge-id-row" },
      el("span", { className: "ext-bridge-meta-label", text: "Extension ID:" }),
      el("code", { id: "hb-bridge-ext-id", className: "ext-bridge-id-code", text: extensionId }),
      bridgeCopyIdBtn,
    ),
    el(
      "div",
      { className: "ext-bridge-cmd-box" },
      el("pre", { className: "ext-bridge-cmd-pre" }, bridgeCmdCode),
      bridgeCopyCmdBtn,
    ),
    bridgeOsNoteEl,
  );

  const setActiveBridgeOs = (osId: BridgeOsTab) => {
    activeBridgeOs = osId;
    for (const [id, btn] of bridgeOsBtns) {
      const selected = id === osId;
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
    }
    bridgeOsPanel.setAttribute("aria-labelledby", `hb-bridge-os-${osId}`);
    const def = bridgeOsDefs.find((d) => d.id === osId) ?? bridgeOsDefs[0];
    if (def) {
      bridgeCmdCode.textContent = def.installCmd;
      bridgeOsNoteEl.textContent = def.note;
      bridgeUninstallCode.textContent = def.uninstallCmd;
    }
  };

  for (let i = 0; i < bridgeOsDefs.length; i++) {
    const def = bridgeOsDefs[i];
    if (!def) continue;
    const selected = def.id === activeBridgeOs;
    const btn = el("button", {
      className: "seg-option",
      id: `hb-bridge-os-${def.id}`,
      type: "button",
      text: def.label,
      attrs: {
        role: "tab",
        "aria-selected": selected ? "true" : "false",
        "aria-controls": "hb-bridge-os-panel",
        tabindex: selected ? "0" : "-1",
      },
      on: { click: () => setActiveBridgeOs(def.id) },
    });
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight") nextIdx = (i + 1) % bridgeOsDefs.length;
      else if (ev.key === "ArrowLeft")
        nextIdx = (i - 1 + bridgeOsDefs.length) % bridgeOsDefs.length;
      else if (ev.key === "Home") nextIdx = 0;
      else if (ev.key === "End") nextIdx = bridgeOsDefs.length - 1;
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextDef = bridgeOsDefs[nextIdx];
        if (nextDef) {
          setActiveBridgeOs(nextDef.id);
          bridgeOsBtns.get(nextDef.id)?.focus();
        }
      }
    });
    bridgeOsBtns.set(def.id, btn);
    bridgeOsTablist.appendChild(btn);
  }
  setActiveBridgeOs(activeBridgeOs);

  const bridgeDetails = el(
    "details",
    { className: "ext-bridge-details" },
    el("summary", { text: "Uninstall command & local-only security model" }),
    el(
      "div",
      { className: "ext-bridge-details-body" },
      el(
        "div",
        { className: "ext-bridge-uninstall-row" },
        el("span", { className: "ext-bridge-meta-label", text: "Uninstall:" }),
        bridgeUninstallCode,
      ),
      el("p", {
        text: `Host manifest ID: ${NATIVE_BRIDGE_HOST_NAME}. The companion communicates strictly over Chrome's local stdin/stdout Native Messaging pipe, opens zero network sockets, stores no logs, and enforces the exact same dangerous-shortcut denylist as Hover Bar.`,
      }),
    ),
  );

  const bridgeInstallerCard = el(
    "div",
    { className: "ext-bridge-installer" },
    el(
      "div",
      { className: "ext-bridge-installer-head" },
      el("span", { className: "row-label", text: "Companion Installer" }),
      bridgeOsTablist,
    ),
    bridgeOsPanel,
    bridgeDetails,
  );
  extBridgePanel.appendChild(bridgeInstallerCard);

  syncBridgeUi = () => {
    bridgePermBtn.disabled = bridgePermBusy;
    bridgePingBtn.disabled = bridgePingBusy || !nativeBridgePermissionGranted;
    bridgeEnableRow.dataset.dimmed = !nativeBridgePermissionGranted ? "true" : "false";

    if (!nativeBridgePermissionGranted) {
      bridgePermBtn.className = "btn btn-primary btn-sm";
      bridgePermBtn.textContent = "Grant Native Messaging";
      bridgeBanner.dataset.state = "required";
      bridgeHealthPill.dataset.state = "required";
      bridgeHealthLabel.textContent = "Permission Needed";
      bridgeDiagEl.textContent =
        "Grant optional Native Messaging permission, then run the companion installer below.";
      extBridgeDot.dataset.status = settings.nativeBridgeEnabled ? "warn" : "idle";
      return;
    }

    bridgePermBtn.className = "btn btn-sm btn-danger";
    bridgePermBtn.textContent = "Revoke Permission";

    if (!lastBridgePing) {
      bridgeBanner.dataset.state = "idle";
      bridgeHealthPill.dataset.state = "idle";
      bridgeHealthLabel.textContent = "Permission Granted";
      bridgeDiagEl.textContent =
        'Click "Test Bridge Connection" to verify the local companion host.';
      extBridgeDot.dataset.status = settings.nativeBridgeEnabled ? "ready" : "idle";
      return;
    }

    if (lastBridgePing.connected) {
      const ds = lastBridgePing.displayServer ?? "unknown";
      const plat = lastBridgePing.platform ?? "desktop";
      const a11yOk = lastBridgePing.accessibilityGranted !== false;
      const isWayland = ds === "wayland";
      const latency =
        typeof lastBridgePing.latencyMs === "number" ? ` · ${lastBridgePing.latencyMs}ms` : "";

      if (!a11yOk) {
        bridgeBanner.dataset.state = "required";
        bridgeHealthPill.dataset.state = "required";
        bridgeHealthLabel.textContent = "Accessibility Needed";
        bridgeDiagEl.textContent = `Host v${lastBridgePing.hostVersion ?? "1.7"} (${plat}/${ds}) connected, but macOS Accessibility access is not yet granted.${latency}`;
        extBridgeDot.dataset.status = "warn";
      } else if (isWayland) {
        bridgeBanner.dataset.state = "required";
        bridgeHealthPill.dataset.state = "required";
        bridgeHealthLabel.textContent = "Wayland Notice";
        bridgeDiagEl.textContent = `Host v${lastBridgePing.hostVersion ?? "1.7"} connected on Wayland (synthetic keys require X11/XWayland).${latency}`;
        extBridgeDot.dataset.status = "warn";
      } else {
        bridgeBanner.dataset.state = "granted";
        bridgeHealthPill.dataset.state = "granted";
        bridgeHealthLabel.textContent = "Bridge Connected";
        bridgeDiagEl.textContent = `Host v${lastBridgePing.hostVersion ?? "1.7"} · ${plat} (${ds}) · Ready${latency}`;
        extBridgeDot.dataset.status = "connected";
      }
      return;
    }

    bridgeBanner.dataset.state = "required";
    bridgeHealthPill.dataset.state = "required";
    bridgeHealthLabel.textContent =
      lastBridgePing.errorCode === "HOST_NOT_FOUND" ? "Host Not Installed" : "Bridge Disconnected";
    bridgeDiagEl.textContent =
      lastBridgePing.error ||
      "Companion host not found. Run the installer command below and click Test Bridge Connection.";
    extBridgeDot.dataset.status = "warn";
  };

  syncControlFns.push(() => {
    renderPinnedAndShortcutsList();
    syncBridgeUi();
  });

  // Hydrate full v1.7 ExtensionsStatePayload + permission UI
  const renderExtensionPermissionUi = (
    granted: boolean,
    counts: { enabled: number; disabled: number } | null,
  ) => {
    extPermissionGranted = granted;
    const state = granted ? "granted" : "required";
    extPermBanner.dataset.state = state;
    extPermPill.dataset.state = state;
    extPermPillLabel.textContent = granted ? "Permission Granted" : "Optional Permission Required";

    if (granted) {
      extPermBtn.className = "btn btn-sm btn-danger";
      extPermBtn.textContent = "Revoke Access";
      if (counts) {
        const total = counts.enabled + counts.disabled;
        extPermSummary.textContent =
          total === 0
            ? "No other extensions installed"
            : `${counts.enabled} enabled · ${counts.disabled} disabled installed extensions`;
      } else {
        extPermSummary.textContent = "Extensions access active";
      }
    } else {
      extPermBtn.className = "btn btn-primary btn-sm";
      extPermBtn.textContent = "Enable Extensions Access";
      extPermSummary.textContent =
        "Grant optional Chrome extension access to pin, toggle, and switch extension profiles from Hover Bar.";
    }
  };

  refreshExtensionPermissionState = async () => {
    try {
      const payload = await sendBg<ExtensionsStatePayload>({ type: "GET_EXTENSIONS_STATE" });
      extensionsState = payload;
      nativeBridgePermissionGranted = payload.nativeBridgePermissionGranted;
      if (!nativeBridgePermissionGranted) {
        lastBridgePing = null;
      }

      if (payload.permissionGranted) {
        const others = payload.items.filter((it) => !it.isSelf);
        const enabled = others.filter((it) => it.enabled).length;
        renderExtensionPermissionUi(true, { enabled, disabled: others.length - enabled });
      } else {
        renderExtensionPermissionUi(false, null);
      }

      extPinnedBadge.textContent = String(payload.pinnedExtensionIds.length);
      extProfilesBadge.textContent = String(payload.extensionProfiles.length);
      preview.setExtensionsState(payload);
      renderPinnedAndShortcutsList();
      renderProfilesPanel();
      syncBridgeUi();
      return;
    } catch {
      // Fallback to direct permission inspection if background worker is momentarily unavailable
    }

    let granted = false;
    let nativeGranted = false;
    try {
      if (typeof chrome.permissions?.contains === "function") {
        granted = await chrome.permissions.contains({ permissions: ["management"] });
        nativeGranted = await chrome.permissions.contains({ permissions: ["nativeMessaging"] });
      }
    } catch {
      granted = false;
      nativeGranted = false;
    }
    nativeBridgePermissionGranted = nativeGranted;
    renderExtensionPermissionUi(granted, null);
    renderPinnedAndShortcutsList();
    renderProfilesPanel();
    syncBridgeUi();
  };

  chrome.permissions?.onAdded?.addListener(() => {
    void refreshExtensionPermissionState();
  });
  chrome.permissions?.onRemoved?.addListener(() => {
    void refreshExtensionPermissionState();
  });
  setActiveExtSubTab(activeExtSubTab, false);
  void refreshExtensionPermissionState();

  bookmarksPanel.appendChild(extensionsCard);

  focusExtensionsSection = (animate = true, subTab?: ExtSubTabId) => {
    if (searchInput.value.trim()) {
      searchInput.value = "";
      applySettingsFilter("");
    }
    setActiveTab("bookmarks", false, animate);
    if (subTab) {
      setActiveExtSubTab(subTab, false);
    }
    requestAnimationFrame(() => {
      extensionsCard.scrollIntoView({
        behavior: reducedMotionMedia.matches || settings.motionStyle === "off" ? "auto" : "smooth",
        block: "start",
      });
      const focusTarget = subTab ? (extSubTabBtns.get(subTab) ?? extPermBtn) : extPermBtn;
      focusTarget.focus({ preventScroll: true });
    });
  };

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

  const useDefaultBarBtn = el("button", {
    className: "btn btn-sm",
    id: "hb-use-default-bar-btn",
    type: "button",
    text: "Use Chrome Bookmarks Bar",
    attrs: { hidden: "" },
    on: {
      click: () => {
        void patch({ rootFolderId: "" }, "Switched to Chrome Bookmarks Bar").then(() =>
          refreshBookmarksState({ ignoreRevisionGuard: true }),
        );
      },
    },
  }) as HTMLButtonElement;

  let syncNowBusy = false;
  const syncNowBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm",
      id: "hb-sync-now-btn",
      type: "button",
    },
    makeRefreshSvg(13),
    "Sync Now",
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
    "Open Bookmark Manager",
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

  const wsSelectedOnlyBtn = el("button", {
    className: "chip-toggle",
    type: "button",
    text: "Selected only",
    attrs: { "aria-pressed": "false" },
    on: {
      click: () => {
        wsSelectedOnly = !wsSelectedOnly;
        wsSelectedOnlyBtn.setAttribute("aria-pressed", wsSelectedOnly ? "true" : "false");
        renderWorkspaceGrid();
      },
    },
  });

  const wsClearBtn = el("button", {
    className: "btn btn-sm",
    type: "button",
    text: "Clear",
    on: {
      click: () => {
        if (settings.workspaceFolderIds.length === 0) return;
        wsSelectedOnly = false;
        wsSelectedOnlyBtn.setAttribute("aria-pressed", "false");
        void patch({ workspaceFolderIds: [] }, "Cleared workspace folders");
      },
    },
  });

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
    wsTabBadge.textContent = `${selectedSet.size}/${MAX_WORKSPACES}`;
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
      { className: "ws-toolbar" },
      wsCountEl,
      el("div", { className: "ws-toolbar-actions" }, wsFilterInput, wsSelectedOnlyBtn, wsClearBtn),
    ),
    wsGrid,
  );
  registerCard(
    "workspaces",
    wsPickerCard,
    "workspace folders switcher picker filter selected clear",
  );
  syncControlFns.push(() => renderWorkspaceGrid());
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
    sitesTabBadge.textContent = String(entries.length);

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

      const removeBtn = el("button", {
        className: "btn btn-sm btn-danger",
        type: "button",
        text: "Remove",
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
      });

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
    el("button", { className: "btn btn-primary", type: "submit", text: "Add Rule" }),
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
      keysWrap.appendChild(el("kbd", { text: part }));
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
      text: "Customize global shortcuts anytime at chrome://extensions/shortcuts. While the bar is open, press / for instant fuzzy search.",
    }),
  );
  registerCard(
    "backup",
    shortcutsCard,
    "keyboard shortcuts keybindings alt+b alt+shift+p commands",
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

  const resetBtn = el("button", {
    className: "btn btn-danger",
    type: "button",
    text: "Reset Defaults",
    on: {
      click: async () => {
        if (!confirmResetPending) {
          confirmResetPending = true;
          resetBtn.textContent = "Click again to confirm reset";
          if (confirmResetTimer !== null) window.clearTimeout(confirmResetTimer);
          confirmResetTimer = window.setTimeout(() => {
            confirmResetPending = false;
            resetBtn.textContent = "Reset Defaults";
          }, 4000);
          return;
        }
        confirmResetPending = false;
        if (confirmResetTimer !== null) window.clearTimeout(confirmResetTimer);
        resetBtn.textContent = "Reset Defaults";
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
  });

  const clearFrecencyBtn = el("button", {
    className: "btn",
    type: "button",
    text: "Clear Search Usage History",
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
  });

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
      el("button", {
        className: "btn",
        type: "button",
        text: "Export Settings JSON",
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
      }),
      el("button", {
        className: "btn",
        type: "button",
        text: "Import Settings JSON",
        on: { click: () => fileInput.click() },
      }),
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
    el("button", {
      className: "btn btn-sm",
      type: "button",
      text: "Clear filter",
      on: {
        click: () => {
          searchInput.value = "";
          applySettingsFilter("");
          searchInput.focus();
        },
      },
    }),
  );

  const filterEmptyEl = el("div", {
    className: "filter-empty",
    attrs: { hidden: "" },
  });

  const getExtSubPanelKeywords = (subId: ExtSubTabId): string => {
    const extNames = (extensionsState?.items ?? [])
      .filter((it) => !it.isSelf)
      .map((it) => `${it.name} ${it.shortName}`)
      .join(" ");
    const profNames = (extensionsState?.extensionProfiles ?? []).map((p) => p.name).join(" ");
    switch (subId) {
      case "general":
        return "extensions general pills hover expand puzzle addons layout grid list sort disabled corner click action smart launch toggle options bar icons";
      case "pinned":
        return `extensions pinned shortcuts star reorder order unpin chord recorder keybinding keycap badge chrome shortcuts ${extNames}`.toLowerCase();
      case "profiles":
        return `extensions profiles groups workspace capture active switch exact additive minimal all off restore all on undo ${profNames}`.toLowerCase();
      case "bridge":
        return "extensions native shortcut bridge companion host rust nativeMessaging ping health diagnostics installer macos linux windows powershell uninstall wayland x11 accessibility";
    }
  };

  const applySettingsFilter = (rawQuery: string) => {
    const query = rawQuery.trim();
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0);
    searchWrap.dataset.hasValue = query.length > 0 ? "true" : "false";
    activeSettingsSearchTokens = tokens;
    syncThemeChipStates(settings);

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
      for (const [id, panel] of tabPanels) {
        delete panel.dataset.searchVisible;
        panel.hidden = id !== activeTab;
      }
      // Restore active internal sub-tab inside #hb-extensions-card
      extSubTabsBar.hidden = false;
      for (const [subId, subPanel] of extSubPanels) {
        subPanel.hidden = subId !== activeExtSubTab;
        const crumb = extSubPanelCrumbs.get(subId);
        if (crumb) crumb.hidden = true;
      }
      return;
    }

    app.dataset.searching = "true";
    extSubTabsBar.hidden = true;
    const visibleCards = new Set<HTMLElement>();
    const visiblePanels = new Set<TabId>();
    const visibleExtSubPanels = new Set<ExtSubTabId>();
    const matchedDrawers = new Set<HTMLElement>();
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

    // Flatten and match all 4 #hb-extensions-card sub-panels seamlessly
    for (const subId of EXT_SUBTAB_ORDER) {
      if (visibleExtSubPanels.has(subId)) continue;
      const hay = getExtSubPanelKeywords(subId);
      if (tokens.every((tok) => hay.includes(tok))) {
        visibleExtSubPanels.add(subId);
        visibleCards.add(extensionsCard);
        visiblePanels.add("bookmarks");
        matchCount++;
      }
    }

    for (const [subId, subPanel] of extSubPanels) {
      const showSub = visibleExtSubPanels.has(subId);
      subPanel.hidden = !showSub;
      const crumb = extSubPanelCrumbs.get(subId);
      if (crumb) crumb.hidden = !showSub;
    }

    // Also match dedicated non-row cards (presets, workspace picker, site rules, shortcuts, backup)
    for (const meta of searchableCards) {
      if (!visibleCards.has(meta.cardEl) && meta.staticKeywords) {
        const matchedCard = tokens.every((tok) => meta.staticKeywords.includes(tok));
        if (matchedCard) {
          visibleCards.add(meta.cardEl);
          visiblePanels.add(meta.panelId);
          matchCount++;
          if (meta.cardEl === extensionsCard && visibleExtSubPanels.size === 0) {
            extGeneralPanel.hidden = false;
            const crumb = extSubPanelCrumbs.get("general");
            if (crumb) crumb.hidden = false;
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
      filterEmptyEl.textContent = `No settings match "${query}". Try searching for "extensions", "pinned", "profiles", "bridge", "brushed", "eyedropper", "spacing", or "shadow".`;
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
    if (activeShortcutRecorderBtn !== null) return;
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
  // 10. Assemble 3-Zone Editorial Studio Shell & Initial Sync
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
