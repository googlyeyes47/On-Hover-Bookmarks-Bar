import { isSafeExtensionShortcut } from "./shortcuts";
import {
  ALL_THEME_EFFECT_MAP,
  getThemeEffectOptions,
  MAX_EFFECTS_PER_THEME,
  resolvePrimaryThemePresetId,
} from "./theme-effects";
import type {
  AccentPreset,
  BarAlignment,
  BarBorderStyle,
  BarLayout,
  BaseNonMetalThemeId,
  BrowserThemePresetId,
  CornerResizeIconStyle,
  CustomStylePreset,
  DefaultClickAction,
  DensityMode,
  Depth3DMode,
  ExtensionClickAction,
  ExtensionPowerState,
  ExtensionProfile,
  ExtensionProfileIcon,
  ExtensionProfileMode,
  ExtensionsSortMode,
  ExtensionsViewMode,
  FolderIconStyle,
  FontWeightMode,
  LegacyBaseThemeId,
  LegacyThemePresetId,
  MenuItemDensity,
  MetalFinishId,
  ModifierKey,
  MotionStyle,
  OpenDisposition,
  OverflowMode,
  PbrSurfaceFinishId,
  PinScope,
  PrimaryThemePresetId,
  QuickBookmarkMode,
  Settings,
  ShadowPreset,
  SiteRuleMode,
  StudioThemeMode,
  SurfaceTexture,
  ThemeMode,
  ThemePresetCategory,
  ThemeSurfaceMode,
  TooltipMode,
  TriggerMode,
  VisualStyle,
} from "./types";

export const MAX_OPEN_ALL_TABS = 50;
export const MAX_BOOKMARK_ALL_TABS = 100;
export const MAX_THEME_IMPORT_BYTES = 256 * 1024;
export const MAX_PINNED_EXTENSIONS = 24;
export const MIN_PINNED_BAR_COUNT = 2;
export const MAX_PINNED_BAR_COUNT = 12;
export const MAX_EXTENSION_SHORTCUTS = 128;
export const MAX_EXTENSION_PROFILES = 16;
export const MAX_PROFILE_NAME_LEN = 48;
export const MAX_PROFILE_EXTENSION_IDS = 128;
export const MAX_CUSTOM_PRESETS = 8;
export const MAX_CUSTOM_PRESET_NAME_LEN = 40;
export const EXTENSION_PROFILE_UNDO_TTL_MS = 5_000;
export const EXTENSION_PROFILE_UNDO_GRACE_MS = 1_500;
export const NATIVE_BRIDGE_HOST_NAME = "com.hoverbar.bridge";
export const NATIVE_BRIDGE_TIMEOUT_MS = 2_500;
export const NATIVE_TRIGGER_COOLDOWN_MS = 350;

export const DEFAULT_EXTENSION_POWER_STATE: ExtensionPowerState = {
  version: 1,
  pinnedExtensionIds: [],
  extensionShortcuts: {},
  extensionProfiles: [],
  activeExtensionProfileId: null,
};

export const DEFAULT_SETTINGS: Settings = {
  // Reveal & Pinning
  triggerMode: "smart-dwell",
  showMicroHandle: false,
  dwellMs: 0,
  closeDelayMs: 280,
  triggerZonePx: 14,
  modifierKey: "alt",
  doubleClickPin: true,
  pinScope: "tab",
  globalPinned: false,
  suppressInFullscreen: true,

  // Visual Design, Shadows, 3D Depth, Browser Theme Matching & Sizing
  visualStyle: "native",
  themeMode: "auto",
  themeSurfaceMode: "auto",
  themePresetId: "natural-titanium",
  surfaceTexture: "smooth",
  customBarHex: "#d2d6dc",
  customMenuHex: "",
  customTextHex: "",
  matchDropdownTheme: true,
  barLayout: "edge",
  shadowPreset: "elevated",
  depth3d: "subtle",
  motionStyle: "spring",
  accentPreset: "blue",
  accentCustomHex: "#1a73e8",
  glassBlurPx: 18,
  glassOpacityPct: 86,
  glassTint: false,
  showHairlineBorder: true,
  cornerRadiusPx: 12,
  density: "native",
  barAlignment: "left",
  overflowMode: "menu",
  barHeightPx: 34,
  barMaxWidthPct: 100,
  allowCornerResize: true,
  showCornerResizeIcon: true,
  cornerResizeStyle: "bracket",
  cornerResizeOpacityPct: 45,
  cornerResizeThicknessPx: 1.5,
  barPaddingXPx: 8,
  fontSizePx: 12,
  iconSizePx: 16,
  itemPaddingXPx: 7,
  itemMaxWidthPx: 160,
  itemGapPx: 2,
  animationMs: 150,

  // v2.0 Settings Theme & Fine-Grained Visual/Menu Customizations
  studioTheme: "warm-obsidian",
  fontWeight: "normal",
  itemRadiusPx: 8,
  showFavicons: true,
  folderIconStyle: "chrome",
  barBorderStyle: "subtle",
  barBorderWidthPx: 0,
  barBorderCustomHex: "",
  showBarBottomOutline: false,
  showLegacyThemes: false,
  themeEffectsEnabled: true,
  themeEffectsAnimated: true,
  themeEffectIntensityPct: 75,
  themeEffectsByTheme: {},
  themeEffectsStaticIds: [],
  floatingOffsetYPx: 8,
  shadowIntensityPct: 100,
  tooltipDelayMs: 400,
  menuItemDensity: "standard",
  menuMaxWidthPx: 300,

  // Folders, Workspaces & Controls
  rootFolderId: "",
  workspaceFolderIds: [],
  showWorkspaceSwitcher: true,
  showSearchButton: true,
  showPinButton: true,
  showQuickBookmarkButton: true,
  showSettingsButton: true,
  showFolderBadges: false,

  // Extensions List (v1.6 — optional "management" permission)
  showExtensionsButton: true,
  extensionsExpandOnHover: true,
  extensionsCornerHover: false,
  extensionsViewMode: "list",
  extensionsShowDisabled: true,
  extensionsSortMode: "enabled-first",

  // Extensions Power Features (v1.7)
  showPinnedExtensionsOnBar: true,
  pinnedBarMaxCount: 6,
  extensionClickAction: "smart",
  nativeBridgeEnabled: false,

  // Clicks, Tooltips & Search Behavior
  defaultClickAction: "current",
  autoHideOnBackgroundOpen: false,
  bulkOpenWarnThreshold: 10,
  tooltipMode: "title-and-url",
  frecencyRanking: true,
  globalSearchShortcut: true,
  quickBookmarkMode: "instant",

  // Per-Site Rules
  siteRules: {},
};

export interface CuratedVisualPreset {
  id: string;
  name: string;
  tagline: string;
  patch: Pick<
    Settings,
    | "barLayout"
    | "visualStyle"
    | "shadowPreset"
    | "depth3d"
    | "motionStyle"
    | "density"
    | "barAlignment"
    | "barHeightPx"
    | "barMaxWidthPct"
    | "barPaddingXPx"
    | "cornerRadiusPx"
    | "glassBlurPx"
    | "glassOpacityPct"
    | "glassTint"
    | "showHairlineBorder"
    | "barBorderStyle"
    | "barBorderWidthPx"
    | "fontSizePx"
    | "iconSizePx"
    | "itemPaddingXPx"
    | "itemMaxWidthPx"
    | "itemGapPx"
    | "showFolderBadges"
  >;
}

export const CURATED_VISUAL_PRESETS: readonly CuratedVisualPreset[] = [
  {
    id: "chrome-native",
    name: "Chrome Native",
    tagline: "Crisp edge bar",
    patch: {
      barLayout: "edge",
      visualStyle: "native",
      shadowPreset: "elevated",
      depth3d: "subtle",
      motionStyle: "spring",
      density: "native",
      barAlignment: "left",
      barHeightPx: 34,
      barMaxWidthPct: 100,
      barPaddingXPx: 8,
      cornerRadiusPx: 12,
      glassBlurPx: 18,
      glassOpacityPct: 86,
      glassTint: false,
      showHairlineBorder: true,
      barBorderStyle: "subtle",
      barBorderWidthPx: 0,
      fontSizePx: 12,
      iconSizePx: 16,
      itemPaddingXPx: 7,
      itemMaxWidthPx: 160,
      itemGapPx: 2,
      showFolderBadges: false,
    },
  },
  {
    id: "tactile-studio",
    name: "Tactile 3D Studio",
    tagline: "Sculpted ceramic dock",
    patch: {
      barLayout: "floating",
      visualStyle: "native",
      shadowPreset: "elevated",
      depth3d: "sculpted",
      motionStyle: "spring",
      density: "native",
      barAlignment: "center",
      barHeightPx: 38,
      barMaxWidthPct: 94,
      barPaddingXPx: 10,
      cornerRadiusPx: 14,
      glassBlurPx: 16,
      glassOpacityPct: 92,
      glassTint: false,
      showHairlineBorder: true,
      barBorderStyle: "subtle",
      barBorderWidthPx: 1,
      fontSizePx: 12,
      iconSizePx: 16,
      itemPaddingXPx: 8,
      itemMaxWidthPx: 160,
      itemGapPx: 3,
      showFolderBadges: true,
    },
  },
  {
    id: "floating-glass",
    name: "Floating Glass",
    tagline: "Frosted 3D capsule",
    patch: {
      barLayout: "floating",
      visualStyle: "glass",
      shadowPreset: "floating",
      depth3d: "sculpted",
      motionStyle: "spring",
      density: "native",
      barAlignment: "center",
      barHeightPx: 38,
      barMaxWidthPct: 92,
      barPaddingXPx: 10,
      cornerRadiusPx: 16,
      glassBlurPx: 20,
      glassOpacityPct: 84,
      glassTint: true,
      showHairlineBorder: true,
      barBorderStyle: "subtle",
      barBorderWidthPx: 1,
      fontSizePx: 12,
      iconSizePx: 16,
      itemPaddingXPx: 8,
      itemMaxWidthPx: 160,
      itemGapPx: 3,
      showFolderBadges: true,
    },
  },
  {
    id: "minimal-dock",
    name: "Minimal Icon Dock",
    tagline: "Icon-only floating pill",
    patch: {
      barLayout: "floating",
      visualStyle: "glass",
      shadowPreset: "floating",
      depth3d: "sculpted",
      motionStyle: "spring",
      density: "icon-only",
      barAlignment: "center",
      barHeightPx: 36,
      barMaxWidthPct: 86,
      barPaddingXPx: 10,
      cornerRadiusPx: 20,
      glassBlurPx: 16,
      glassOpacityPct: 86,
      glassTint: false,
      showHairlineBorder: true,
      barBorderStyle: "subtle",
      barBorderWidthPx: 1,
      fontSizePx: 12,
      iconSizePx: 18,
      itemPaddingXPx: 7,
      itemMaxWidthPx: 140,
      itemGapPx: 4,
      showFolderBadges: false,
    },
  },
  {
    id: "high-contrast",
    name: "Crisp Contrast",
    tagline: "Sharp edges & ink",
    patch: {
      barLayout: "edge",
      visualStyle: "high-contrast",
      shadowPreset: "subtle",
      depth3d: "flat",
      motionStyle: "crisp",
      density: "native",
      barAlignment: "left",
      barHeightPx: 36,
      barMaxWidthPct: 100,
      barPaddingXPx: 8,
      cornerRadiusPx: 8,
      glassBlurPx: 0,
      glassOpacityPct: 98,
      glassTint: false,
      showHairlineBorder: true,
      barBorderStyle: "subtle",
      barBorderWidthPx: 1,
      fontSizePx: 13,
      iconSizePx: 16,
      itemPaddingXPx: 8,
      itemMaxWidthPx: 168,
      itemGapPx: 3,
      showFolderBadges: true,
    },
  },
  {
    id: "compact-power",
    name: "Compact Power",
    tagline: "Dense & fast",
    patch: {
      barLayout: "edge",
      visualStyle: "native",
      shadowPreset: "subtle",
      depth3d: "subtle",
      motionStyle: "crisp",
      density: "compact",
      barAlignment: "left",
      barHeightPx: 30,
      barMaxWidthPct: 100,
      barPaddingXPx: 6,
      cornerRadiusPx: 8,
      glassBlurPx: 12,
      glassOpacityPct: 90,
      glassTint: false,
      showHairlineBorder: true,
      barBorderStyle: "subtle",
      barBorderWidthPx: 1,
      fontSizePx: 11,
      iconSizePx: 14,
      itemPaddingXPx: 5,
      itemMaxWidthPx: 136,
      itemGapPx: 1,
      showFolderBadges: true,
    },
  },
];

export function matchesVisualPreset(settings: Settings, preset: CuratedVisualPreset): boolean {
  for (const [k, v] of Object.entries(preset.patch)) {
    if (settings[k as keyof CuratedVisualPreset["patch"]] !== v) {
      return false;
    }
  }
  return true;
}

export interface BrowserThemePreset {
  id: BrowserThemePresetId;
  name: string;
  tagline: string;
  category: ThemePresetCategory;
  barHex: string;
  menuHex: string;
  surfaceTexture: SurfaceTexture;
  suggestedAccent: AccentPreset;
  isDark: boolean;
  metalFinishId?: MetalFinishId;
  juryRank?: 1 | 2 | 3 | 4 | 5;
  juryScore?: number;
  familyId?: BaseNonMetalThemeId;
  editionName?: string;
  pbrFinishId?: PbrSurfaceFinishId;
  nonMetalJuryRank?: 1 | 2 | 3 | 4 | 5;
  isLegacy?: boolean;
}

const PRIMARY_BROWSER_THEME_PRESETS: readonly BrowserThemePreset[] = [
  // ── 4 Seasons ──────────────────────────────────────────────────────────────
  {
    id: "spring-blossom",
    name: "Spring Blossom",
    tagline: "Echizen sakura washi kozo mulberry fibers & pressed petals",
    category: "seasons",
    barHex: "#f5ede8",
    menuHex: "#fcf8f5",
    surfaceTexture: "seasonal-spring",
    suggestedAccent: "rose",
    isDark: false,
    familyId: "spring-blossom",
    editionName: "Echizen Sakura Washi",
    pbrFinishId: "spring-blossom",
    nonMetalJuryRank: 4,
    juryScore: 96,
  },
  {
    id: "summer-solstice",
    name: "Summer Solstice",
    tagline: "Hand-troweled Mediterranean Venetian tadelakt lime plaster",
    category: "seasons",
    barHex: "#f4e8d1",
    menuHex: "#fdf8ed",
    surfaceTexture: "seasonal-summer",
    suggestedAccent: "amber",
    isDark: false,
    familyId: "summer-solstice",
    editionName: "Mediterranean Venetian Tadelakt Plaster",
    pbrFinishId: "summer-solstice",
    juryScore: 95,
  },
  {
    id: "autumn-ember",
    name: "Fall Harvest",
    tagline: "Heirloom Stradivarius walnut-oil smoked curly maple",
    category: "seasons",
    barHex: "#2a1d16",
    menuHex: "#36261d",
    surfaceTexture: "seasonal-fall",
    suggestedAccent: "amber",
    isDark: true,
    familyId: "autumn-ember",
    editionName: "Heirloom Smoked Curly Maple",
    pbrFinishId: "autumn-ember",
    nonMetalJuryRank: 2,
    juryScore: 98,
  },
  {
    id: "winter-frost",
    name: "Winter Frost",
    tagline: "Crystalline frosted architectural ice-glass facets & hoarfrost",
    category: "seasons",
    barHex: "#e2edf6",
    menuHex: "#f2f7fc",
    surfaceTexture: "seasonal-winter",
    suggestedAccent: "blue",
    isDark: false,
    familyId: "winter-frost",
    editionName: "Crystalline Frosted Architectural Ice-Glass",
    pbrFinishId: "winter-frost",
    juryScore: 94,
  },

  // ── 3 Curated Dark Themes ─────────────────────────────────────────────────
  {
    id: "dark-brushed-metal",
    name: "Dark Satin Titanium",
    tagline: "Velvety dark pewter-charcoal bead-satin titanium alloy",
    category: "dark",
    barHex: "#333539",
    menuHex: "#292b2f",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "slate",
    isDark: true,
    metalFinishId: "dark-brushed-metal",
    juryScore: 95,
  },
  {
    id: "dark-oled",
    name: "Dark OLED",
    tagline: "True 100% #000000 zero-emission optical obsidian",
    category: "dark",
    barHex: "#000000",
    menuHex: "#0b0c0f",
    surfaceTexture: "smooth",
    suggestedAccent: "blue",
    isDark: true,
    familyId: "dark-oled",
    editionName: "Pure OLED Obsidian",
    pbrFinishId: "dark-oled",
    juryScore: 95,
  },
  {
    id: "kyoto-obsidian",
    name: "Kyoto Ink & Gold",
    tagline: "Obsidian Nero Portoro marble & high-res 24K kintsugi gold veins",
    category: "dark",
    barHex: "#0b0c11",
    menuHex: "#15161e",
    surfaceTexture: "lacquer",
    suggestedAccent: "amber",
    isDark: true,
    familyId: "kyoto-obsidian",
    editionName: "Obsidian Nero Portoro & 24K Gold Marble",
    pbrFinishId: "kyoto-obsidian",
    nonMetalJuryRank: 3,
    juryScore: 97,
  },
  {
    id: "wajima-lacquer",
    name: "Wajima Lacquer",
    tagline: "20-coat Japanese roiro-urushi black lacquer & sumi ink washes",
    category: "dark",
    barHex: "#0b0d12",
    menuHex: "#141820",
    surfaceTexture: "lacquer",
    suggestedAccent: "slate",
    isDark: true,
    familyId: "wajima-lacquer",
    editionName: "Wajima Roiro-Urushi Lacquer & Sumi Silk",
    pbrFinishId: "wajima-lacquer",
    juryScore: 96,
  },

  // ── 3 Curated Daylight Themes ─────────────────────────────────────────────
  {
    id: "daylight-brushed-metal",
    name: "Satin Silver Aluminum",
    tagline: "6061 anodized bead-hairline architectural satin silver",
    category: "daylight",
    barHex: "#cbd2dc",
    menuHex: "#e3e8ef",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "slate",
    isDark: false,
    metalFinishId: "daylight-brushed-metal",
    juryScore: 94,
  },
  {
    id: "warm-oled",
    name: "Warm OLED",
    tagline: "Low-blue 300gsm Arches museum cotton-rag vellum",
    category: "daylight",
    barHex: "#f4ead7",
    menuHex: "#fcf6e9",
    surfaceTexture: "smooth",
    suggestedAccent: "amber",
    isDark: false,
    familyId: "warm-oled",
    editionName: "300gsm Museum Cotton-Rag Vellum",
    pbrFinishId: "warm-oled",
    juryScore: 95,
  },
  {
    id: "botanical-porcelain",
    name: "Sage Porcelain",
    tagline: "Song-dynasty celadon vitreous glaze & ice-crackle craquelure",
    category: "daylight",
    barHex: "#e3ece6",
    menuHex: "#f2f7f4",
    surfaceTexture: "linen",
    suggestedAccent: "emerald",
    isDark: false,
    familyId: "botanical-porcelain",
    editionName: "Song Celadon Craquelure",
    pbrFinishId: "botanical-porcelain",
    nonMetalJuryRank: 1,
    juryScore: 99,
  },

  // ── 2 Weather Themes ──────────────────────────────────────────────────────
  {
    id: "rainy-day",
    name: "Rainy Day",
    tagline: "Twilight storm-mist condensed glass & 3D water beads",
    category: "weather",
    barHex: "#212b38",
    menuHex: "#2a3747",
    surfaceTexture: "rain-glass",
    suggestedAccent: "blue",
    isDark: true,
    familyId: "rainy-day",
    editionName: "Storm-Mist Condensed Window Glass",
    pbrFinishId: "rainy-day",
    juryScore: 96,
  },
  {
    id: "sunny-day",
    name: "Sunny Day",
    tagline: "Morning-ivory honed limestone & golden-hour skylight caustics",
    category: "weather",
    barHex: "#f7f0dc",
    menuHex: "#fffdf5",
    surfaceTexture: "sunlit",
    suggestedAccent: "amber",
    isDark: false,
    familyId: "sunny-day",
    editionName: "Sunlit Limestone & Morning Caustics",
    pbrFinishId: "sunny-day",
    juryScore: 93,
  },

  // ── 11 Non-Machined Luxury Metals (combined with 4 dark/daylight/classic alloys = 15 Total) ──
  {
    id: "natural-titanium",
    name: "Raw Grade-5 Titanium",
    tagline: "Ti-6Al-4V micro-crystalline steel-taupe velvet satin",
    category: "metals",
    barHex: "#c6c2b9",
    menuHex: "#dcd9d1",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "slate",
    isDark: false,
    metalFinishId: "natural-titanium",
    juryRank: 1,
    juryScore: 98,
  },
  {
    id: "sunburst-slate",
    name: "Sunburst Slate Dial",
    tagline: "Haute-horlogerie whisper-smooth radial soleillage slate",
    category: "metals",
    barHex: "#273240",
    menuHex: "#1f2834",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "blue",
    isDark: true,
    metalFinishId: "sunburst-slate",
    juryRank: 3,
    juryScore: 96,
  },
  {
    id: "dark-ruthenium",
    name: "Smoked Ruthenium",
    tagline: "Velvety platinum-group liquid-satin with smoky violet depth",
    category: "metals",
    barHex: "#2e2933",
    menuHex: "#25202a",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "slate",
    isDark: true,
    metalFinishId: "dark-ruthenium",
    juryRank: 4,
    juryScore: 96,
  },
  {
    id: "champagne-gold",
    name: "Satin Champagne Gold",
    tagline: "Hushed 18k Starlight champagne bead-hairline satin gold",
    category: "metals",
    barHex: "#d6c5a0",
    menuHex: "#ede1c6",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "amber",
    isDark: false,
    metalFinishId: "champagne-gold",
    juryRank: 5,
    juryScore: 95,
  },
  {
    id: "aged-bronze",
    name: "Oil-Rubbed Bronze",
    tagline: "Hand-burnished espresso-bronze velvet patina with antique glow",
    category: "metals",
    barHex: "#2d2216",
    menuHex: "#241b11",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "amber",
    isDark: true,
    metalFinishId: "aged-bronze",
    juryScore: 95,
  },
  {
    id: "brushed-rose-gold",
    name: "Satin 18k Rose Gold",
    tagline: "Luminous 18k Everose blush-gold micro-bead satin",
    category: "metals",
    barHex: "#dcbaa9",
    menuHex: "#efddd4",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "rose",
    isDark: false,
    metalFinishId: "brushed-rose-gold",
    juryScore: 94,
  },
  {
    id: "emerald-anodized",
    name: "Racing Emerald Satin",
    tagline: "Bead-blasted anodized British racing green jewel alloy",
    category: "metals",
    barHex: "#15382c",
    menuHex: "#102c22",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "emerald",
    isDark: true,
    metalFinishId: "emerald-anodized",
    juryScore: 94,
  },
  {
    id: "burgundy-titanium",
    name: "Anodized Oxblood Satin",
    tagline: "Bead-blasted anodized claret-oxblood titanium with ruby sheen",
    category: "metals",
    barHex: "#441925",
    menuHex: "#35131d",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "rose",
    isDark: true,
    metalFinishId: "burgundy-titanium",
    juryScore: 94,
  },
  {
    id: "platinum-satin",
    name: "Satin Platinum 950",
    tagline: "Dense liquid-satin precious icy platinum with pearl luster",
    category: "metals",
    barHex: "#cbd6e4",
    menuHex: "#e4ebf4",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "slate",
    isDark: false,
    metalFinishId: "platinum-satin",
    juryScore: 93,
  },
  {
    id: "arctic-nickel",
    name: "Warm Satin Nickel",
    tagline: "Whisper-fine silky Maillechort German-silver satin",
    category: "metals",
    barHex: "#dad3c2",
    menuHex: "#eeeae0",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "slate",
    isDark: false,
    metalFinishId: "arctic-nickel",
    juryScore: 93,
  },
  {
    id: "satin-copper",
    name: "Burnished Satin Copper",
    tagline: "Velvety electrolytic satin copper with glowing ember sheen",
    category: "metals",
    barHex: "#422015",
    menuHex: "#341910",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "amber",
    isDark: true,
    metalFinishId: "satin-copper",
    juryScore: 93,
  },

  // ── 10 Classic & Studio Finishes ──────────────────────────────────────────
  {
    id: "brushed-titanium",
    name: "Space Black Titanium",
    tagline: "DLC micro-bead velvet obsidian-graphite titanium",
    category: "classic",
    barHex: "#191d24",
    menuHex: "#13171d",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "slate",
    isDark: true,
    metalFinishId: "brushed-titanium",
    juryRank: 2,
    juryScore: 97,
  },
  {
    id: "cobalt-steel",
    name: "Satin Cobalt Alloy",
    tagline: "PVD silky anodized midnight-sapphire bead-satin alloy",
    category: "classic",
    barHex: "#182d4f",
    menuHex: "#132440",
    surfaceTexture: "brushed-metal",
    suggestedAccent: "blue",
    isDark: true,
    metalFinishId: "cobalt-steel",
    juryScore: 92,
  },
  {
    id: "classic-light",
    name: "Classic Light",
    tagline: "Micro-etched frosted studio alabaster ceramic-glass",
    category: "classic",
    barHex: "#f1f3f4",
    menuHex: "#ffffff",
    surfaceTexture: "smooth",
    suggestedAccent: "blue",
    isDark: false,
    familyId: "classic-light",
    editionName: "Frosted Studio Alabaster Ceramic",
    pbrFinishId: "classic-light",
    juryScore: 94,
  },
  {
    id: "classic-dark",
    name: "Classic Dark",
    tagline: "Velvety micro-stippled Leica sintered graphite elastomer",
    category: "classic",
    barHex: "#202124",
    menuHex: "#292a2d",
    surfaceTexture: "smooth",
    suggestedAccent: "blue",
    isDark: true,
    familyId: "classic-dark",
    editionName: "Soft-Touch Sintered Graphite",
    pbrFinishId: "classic-dark",
    juryScore: 95,
  },
  {
    id: "nord-frost",
    name: "Nord Frost",
    tagline: "Stratified Scandinavian cleft polar slate & quartz sheen",
    category: "classic",
    barHex: "#2e3440",
    menuHex: "#3b4252",
    surfaceTexture: "anodized",
    suggestedAccent: "blue",
    isDark: true,
    familyId: "nord-frost",
    editionName: "Scandinavian Cleft Polar Slate",
    pbrFinishId: "nord-frost",
    juryScore: 92,
  },
  {
    id: "forest-pine",
    name: "Forest Pine",
    tagline: "Luminous British evergreen glazed Oribe stoneware & sub-glaze craze",
    category: "classic",
    barHex: "#1f3a2e",
    menuHex: "#284a3b",
    surfaceTexture: "anodized",
    suggestedAccent: "emerald",
    isDark: true,
    familyId: "forest-pine",
    editionName: "Glazed Botanical Evergreen Stoneware",
    pbrFinishId: "forest-pine",
    juryScore: 95,
  },
  {
    id: "warm-sand",
    name: "Warm Sand",
    tagline: "Hand-loomed Belgian flax linen with organic yarn slubs",
    category: "classic",
    barHex: "#eae2d3",
    menuHex: "#f5f0e6",
    surfaceTexture: "linen",
    suggestedAccent: "amber",
    isDark: false,
    familyId: "warm-sand",
    editionName: "Hand-Loomed Belgian Flax Linen",
    pbrFinishId: "warm-sand",
    juryScore: 94,
  },
  {
    id: "anodized-rose",
    name: "Anodized Rose",
    tagline: "Satin plum-rose ceramic quartz with velvety crystalline glow",
    category: "classic",
    barHex: "#3d2630",
    menuHex: "#4b303c",
    surfaceTexture: "anodized",
    suggestedAccent: "rose",
    isDark: true,
    familyId: "anodized-rose",
    editionName: "Satin Plum-Rose Ceramic Quartz",
    pbrFinishId: "anodized-rose",
    juryScore: 92,
  },
  {
    id: "midnight-ink",
    name: "Midnight Ink",
    tagline: "Autoclave 3K 2×2 twill carbon under indigo-obsidian clear coat",
    category: "classic",
    barHex: "#14161f",
    menuHex: "#1d202d",
    surfaceTexture: "carbon",
    suggestedAccent: "indigo",
    isDark: true,
    familyId: "midnight-ink",
    editionName: "Autoclave 3K 2×2 Twill Carbon",
    pbrFinishId: "midnight-ink",
    nonMetalJuryRank: 5,
    juryScore: 96,
  },
  {
    id: "aerospace-carbon",
    name: "Aerospace Carbon",
    tagline: "Longitudinal 12K UD aerospace prepreg plies under smoked clear coat",
    category: "classic",
    barHex: "#161b22",
    menuHex: "#1d242e",
    surfaceTexture: "carbon",
    suggestedAccent: "blue",
    isDark: true,
    familyId: "aerospace-carbon",
    editionName: "UD Aerospace Prepreg Carbon",
    pbrFinishId: "aerospace-carbon",
    juryScore: 95,
  },
  {
    id: "carbon-cubed",
    name: "Carbon Cubed",
    tagline: "High-resolution 3K 2×2 diagonal twill carbon weave under smoked clear coat",
    category: "classic",
    barHex: "#12151b",
    menuHex: "#191e26",
    surfaceTexture: "carbon",
    suggestedAccent: "blue",
    isDark: true,
    familyId: "carbon-cubed",
    editionName: "Autoclave 3K 2×2 Twill Carbon",
    pbrFinishId: "carbon-cubed",
    juryScore: 96,
  },
];

const LEGACY_ORIGINAL_TAGLINES: Readonly<Record<LegacyBaseThemeId, string>> = {
  "spring-blossom": "Original pure-CSS · Sakura petal & morning sage",
  "summer-solstice": "Original pure-CSS · Sun-warmed coastal travertine",
  "autumn-ember": "Original pure-CSS · Roasted maple & burnished copper",
  "winter-frost": "Original pure-CSS · Crystalline arctic glacier",
  "dark-oled": "Original pure-CSS · True zero-emission pitch black",
  "kyoto-obsidian": "Original pure-CSS · Lacquered urushi & brushed gold",
  "warm-oled": "Original pure-CSS · Low-blue amber candlelight ivory",
  "botanical-porcelain": "Original pure-CSS · Glazed celadon stoneware",
  "rainy-day": "Original pure-CSS · Storm-mist slate window glass",
  "sunny-day": "Original pure-CSS · Clear morning radiance & sky",
  "classic-light": "Original pure-CSS · Native Chrome light",
  "classic-dark": "Original pure-CSS · Native Chrome dark",
  "nord-frost": "Original pure-CSS · Arctic polar slate",
  "forest-pine": "Original pure-CSS · Deep evergreen matte",
  "warm-sand": "Original pure-CSS · Woven sunlit linen",
  "anodized-rose": "Original pure-CSS · Bead-blasted rose slate",
  "midnight-ink": "Original pure-CSS · OLED micro-carbon",
};

export const LEGACY_THEME_PRESETS: readonly BrowserThemePreset[] =
  PRIMARY_BROWSER_THEME_PRESETS.filter(
    (preset): preset is BrowserThemePreset & { familyId: LegacyBaseThemeId } =>
      Boolean(
        preset.familyId &&
          preset.pbrFinishId &&
          Object.hasOwn(LEGACY_ORIGINAL_TAGLINES, preset.familyId),
      ),
  ).map((base) => {
    const id = `legacy-${base.familyId}` as LegacyThemePresetId;
    return {
      id,
      name: `${base.name} (Legacy)`,
      tagline: LEGACY_ORIGINAL_TAGLINES[base.familyId],
      category: base.category,
      barHex: base.barHex,
      menuHex: base.menuHex,
      surfaceTexture: base.surfaceTexture,
      suggestedAccent: base.suggestedAccent,
      isDark: base.isDark,
      familyId: base.familyId,
      isLegacy: true,
    };
  });

export const PRIMARY_THEME_PRESETS: readonly BrowserThemePreset[] = PRIMARY_BROWSER_THEME_PRESETS;

export const BROWSER_THEME_PRESETS: readonly BrowserThemePreset[] = [
  ...PRIMARY_THEME_PRESETS,
  ...LEGACY_THEME_PRESETS,
];

export const PBR_EDITION_PRESETS: readonly BrowserThemePreset[] = BROWSER_THEME_PRESETS.filter(
  (preset) => Boolean(preset.pbrFinishId),
);

export const BROWSER_THEME_PRESET_MAP = new Map<BrowserThemePresetId, BrowserThemePreset>(
  BROWSER_THEME_PRESETS.map((preset) => [preset.id, preset]),
);

export const LEGACY_THEME_BY_FAMILY: ReadonlyMap<LegacyBaseThemeId, BrowserThemePreset> = new Map(
  LEGACY_THEME_PRESETS.filter(
    (preset): preset is BrowserThemePreset & { familyId: LegacyBaseThemeId } =>
      Boolean(preset.familyId),
  ).map((preset) => [preset.familyId, preset]),
);

const LEGACY_THEME_ID_SET = new Set<string>(LEGACY_THEME_PRESETS.map((p) => p.id));

export function isLegacyThemePresetId(value: string): value is LegacyThemePresetId {
  return LEGACY_THEME_ID_SET.has(value);
}

const DEPRECATED_PRESET_MIGRATIONS: Readonly<Record<string, BrowserThemePresetId>> = {
  // Removed machined metals -> nearest silky non-machined equivalent
  "brushed-chrome": "daylight-brushed-metal",
  "brushed-brass": "champagne-gold",
  "geneva-silver": "platinum-satin",
  "black-rhodium-geneva": "dark-ruthenium",
  "forged-damascus": "dark-brushed-metal",
  // Promoted standalone UD Aerospace Prepreg Carbon (formerly Midnight Ink #2 Silver)
  "midnight-ink-e2": "aerospace-carbon",
};

/**
 * Resolves a stored or imported themePresetId, gracefully migrating removed machined
 * metals and deprecated `-e2`/`-e3` edition IDs (`midnight-ink-e2` -> `aerospace-carbon`,
 * all other `*-e2`/`*-e3` -> their canonical perfected winner).
 */
export function migrateThemePresetId(raw: unknown): BrowserThemePresetId | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (BROWSER_THEME_PRESET_MAP.has(trimmed as BrowserThemePresetId)) {
    return trimmed as BrowserThemePresetId;
  }
  if (Object.hasOwn(DEPRECATED_PRESET_MIGRATIONS, trimmed)) {
    const migrated = DEPRECATED_PRESET_MIGRATIONS[trimmed];
    if (migrated) return migrated;
  }
  if (trimmed.endsWith("-e2") || trimmed.endsWith("-e3")) {
    const base = trimmed.slice(0, -3);
    if (BROWSER_THEME_PRESET_MAP.has(base as BrowserThemePresetId)) {
      return base as BrowserThemePresetId;
    }
  }
  return null;
}

export function getThemeFamilyId(presetId: BrowserThemePresetId): PrimaryThemePresetId {
  return resolvePrimaryThemePresetId(presetId);
}

export interface SizePreset {
  id: "compact" | "standard" | "comfortable" | "large";
  name: string;
  tagline: string;
  patch: Pick<
    Settings,
    | "barHeightPx"
    | "barPaddingXPx"
    | "fontSizePx"
    | "iconSizePx"
    | "itemPaddingXPx"
    | "itemMaxWidthPx"
    | "itemGapPx"
  >;
}

export const SIZE_PRESETS: readonly SizePreset[] = [
  {
    id: "compact",
    name: "Compact",
    tagline: "28px · tight",
    patch: {
      barHeightPx: 28,
      barPaddingXPx: 6,
      fontSizePx: 11,
      iconSizePx: 14,
      itemPaddingXPx: 5,
      itemMaxWidthPx: 132,
      itemGapPx: 1,
    },
  },
  {
    id: "standard",
    name: "Standard",
    tagline: "34px · Chrome",
    patch: {
      barHeightPx: 34,
      barPaddingXPx: 8,
      fontSizePx: 12,
      iconSizePx: 16,
      itemPaddingXPx: 7,
      itemMaxWidthPx: 160,
      itemGapPx: 2,
    },
  },
  {
    id: "comfortable",
    name: "Comfortable",
    tagline: "40px · airy",
    patch: {
      barHeightPx: 40,
      barPaddingXPx: 12,
      fontSizePx: 14,
      iconSizePx: 18,
      itemPaddingXPx: 10,
      itemMaxWidthPx: 200,
      itemGapPx: 6,
    },
  },
  {
    id: "large",
    name: "Large",
    tagline: "48px · spacious",
    patch: {
      barHeightPx: 48,
      barPaddingXPx: 16,
      fontSizePx: 16,
      iconSizePx: 22,
      itemPaddingXPx: 13,
      itemMaxWidthPx: 240,
      itemGapPx: 10,
    },
  },
];

export function matchesSizePreset(settings: Settings, preset: SizePreset): boolean {
  for (const [k, v] of Object.entries(preset.patch)) {
    if (settings[k as keyof SizePreset["patch"]] !== v) {
      return false;
    }
  }
  return true;
}

const TRIGGER_MODES = new Set<TriggerMode>([
  "smart-dwell",
  "micro-handle",
  "edge-bump",
  "modifier-hover",
]);
const VISUAL_STYLES = new Set<VisualStyle>(["native", "glass", "high-contrast"]);
const THEME_MODES = new Set<ThemeMode>(["auto", "light", "dark"]);
const THEME_SURFACE_MODES = new Set<ThemeSurfaceMode>(["auto", "preset", "custom"]);
const SURFACE_TEXTURES = new Set<SurfaceTexture>([
  "smooth",
  "brushed-metal",
  "anodized",
  "carbon",
  "linen",
  "lacquer",
  "seasonal-spring",
  "seasonal-summer",
  "seasonal-fall",
  "seasonal-winter",
  "rain-glass",
  "sunlit",
]);
const BROWSER_THEME_IDS = new Set<BrowserThemePresetId>(BROWSER_THEME_PRESETS.map((p) => p.id));
const BAR_LAYOUTS = new Set<BarLayout>(["edge", "floating"]);
const SHADOW_PRESETS = new Set<ShadowPreset>(["none", "subtle", "elevated", "floating", "glow"]);
const DEPTH_3D_MODES = new Set<Depth3DMode>(["flat", "subtle", "sculpted"]);
const MOTION_STYLES = new Set<MotionStyle>(["spring", "smooth", "crisp", "off"]);
const ACCENT_PRESETS = new Set<AccentPreset>([
  "blue",
  "indigo",
  "emerald",
  "violet",
  "rose",
  "amber",
  "slate",
  "custom",
]);
const DENSITY_MODES = new Set<DensityMode>(["native", "compact", "icon-only", "adaptive"]);
const BAR_ALIGNMENTS = new Set<BarAlignment>(["left", "center", "space-between"]);
const OVERFLOW_MODES = new Set<OverflowMode>(["menu", "scroll"]);
const DEFAULT_CLICK_ACTIONS = new Set<DefaultClickAction>(["current", "background", "foreground"]);
const TOOLTIP_MODES = new Set<TooltipMode>(["title-and-url", "title-only", "off"]);
const QUICK_BOOKMARK_MODES = new Set<QuickBookmarkMode>(["instant", "choose-folder"]);
const MODIFIER_KEYS = new Set<ModifierKey>(["alt", "ctrl", "shift", "meta"]);
const PIN_SCOPES = new Set<PinScope>(["tab", "global"]);
const SITE_RULE_MODES = new Set<SiteRuleMode>(["default", "pinned", "modifier-only", "disabled"]);
const EXTENSIONS_VIEW_MODES = new Set<ExtensionsViewMode>(["list", "grid"]);
const EXTENSIONS_SORT_MODES = new Set<ExtensionsSortMode>(["enabled-first", "az"]);
const STUDIO_THEMES = new Set<StudioThemeMode>([
  "warm-obsidian",
  "warm-paper",
  "architectural-dark",
  "architectural-light",
  "browser",
  "auto",
]);
const FONT_WEIGHT_MODES = new Set<FontWeightMode>(["normal", "medium", "semibold"]);
const FOLDER_ICON_STYLES = new Set<FolderIconStyle>(["chrome", "filled", "minimal"]);
const BAR_BORDER_STYLES = new Set<BarBorderStyle>(["none", "subtle", "accent", "custom"]);
const MENU_ITEM_DENSITIES = new Set<MenuItemDensity>(["compact", "standard", "comfortable"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const CHROME_EXT_ID_RE = /^[a-p]{32}$/;
const FIREFOX_UUID_RE =
  /^\{[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\}$/;
const FIREFOX_EXT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,127}$/;
const MAX_SITE_RULES = 200;
const HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
const IPV6_BRACKETED_RE = /^\[[0-9a-f:]+\]$/;
const HEX6_RE = /^#[0-9a-f]{6}$/;
const HEX3_RE = /^#[0-9a-f]{3}$/;

const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

function isValidIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
  }
  return true;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Strictly validates a hex color into lowercase "#rrggbb" (returns fallback if invalid).
 * Blocks all CSS injection vectors.
 */
export function sanitizeAccentHex(raw: unknown, fallback = "#1a73e8"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (HEX6_RE.test(trimmed)) return trimmed;
  if (HEX3_RE.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

/**
 * Validates an optional hex override, returning "" when unset or invalid.
 */
export function sanitizeOptionalHex(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim() === "") return "";
  return sanitizeAccentHex(raw, "");
}

function byteToHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");
}

/**
 * Strictly parses a Chrome/Firefox theme color (`[r, g, b]`, `[r, g, b, a]`, `#rgb`, `#rrggbb`)
 * into lowercase `#rrggbb`. Rejects floats, out-of-range values, CSS injection, and transparent colors.
 */
export function normalizeThemeColor(raw: unknown): string | null {
  if (Array.isArray(raw) && (raw.length === 3 || raw.length === 4)) {
    const [r, g, b, a] = raw;
    if (
      typeof r !== "number" ||
      typeof g !== "number" ||
      typeof b !== "number" ||
      !Number.isInteger(r) ||
      !Number.isInteger(g) ||
      !Number.isInteger(b) ||
      r < 0 ||
      r > 255 ||
      g < 0 ||
      g > 255 ||
      b < 0 ||
      b > 255
    ) {
      return null;
    }
    if (a !== undefined) {
      if (typeof a !== "number" || !Number.isFinite(a) || a < 0 || a > 1) return null;
      if (a < 0.05) return null;
    }
    const hex = `#${byteToHex(r)}${byteToHex(g)}${byteToHex(b)}`;
    return sanitizeAccentHex(hex, "") || null;
  }
  if (typeof raw === "string") {
    const clean = sanitizeAccentHex(raw, "");
    return clean || null;
  }
  return null;
}

export interface ParsedChromeTheme {
  name: string;
  barHex: string;
  menuHex: string;
  textHex: string;
  suggestedTexture: SurfaceTexture;
  warnings: string[];
}

function ownRecordProp(obj: Record<string, unknown>, key: string): unknown {
  if (FORBIDDEN_KEYS.has(key)) return undefined;
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function srgbLumApprox(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const chan = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * chan((n >> 16) & 255) + 0.7152 * chan((n >> 8) & 255) + 0.0722 * chan(n & 255);
}

/**
 * Local-only, hardened Chrome Theme `manifest.json` parser.
 * Enforces 256 KiB cap, strict JSON, prototype-pollution guards, integer RGB / hex allowlist,
 * and completely ignores external URLs, images, scripts, or asset references.
 */
export function parseChromeThemeManifest(rawText: string): ParsedChromeTheme | { error: string } {
  if (typeof rawText !== "string" || rawText.trim().length === 0) {
    return { error: "Theme file is empty." };
  }
  if (rawText.length > MAX_THEME_IMPORT_BYTES) {
    return { error: "Theme file exceeds the 256 KB size limit." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText.replace(/^\uFEFF/, ""));
  } catch {
    return { error: "Invalid JSON. Select a Chrome theme manifest.json file." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: "Chrome theme manifest root must be a JSON object." };
  }

  const root = parsed as Record<string, unknown>;
  const rawTheme = ownRecordProp(root, "theme");
  if (!rawTheme || typeof rawTheme !== "object" || Array.isArray(rawTheme)) {
    return { error: 'No "theme" section found in manifest.json.' };
  }
  const rawColors = ownRecordProp(rawTheme as Record<string, unknown>, "colors");
  if (!rawColors || typeof rawColors !== "object" || Array.isArray(rawColors)) {
    return { error: 'No "theme.colors" object found in manifest.json.' };
  }
  const colors = rawColors as Record<string, unknown>;

  const toolbar = normalizeThemeColor(ownRecordProp(colors, "toolbar"));
  const frame = normalizeThemeColor(ownRecordProp(colors, "frame"));
  const ntpBg = normalizeThemeColor(ownRecordProp(colors, "ntp_background"));
  const omniboxBg = normalizeThemeColor(ownRecordProp(colors, "omnibox_background"));
  const bookmarkText = normalizeThemeColor(ownRecordProp(colors, "bookmark_text"));
  const toolbarText = normalizeThemeColor(ownRecordProp(colors, "toolbar_text"));
  const tabBgText = normalizeThemeColor(ownRecordProp(colors, "tab_background_text"));

  const barHex = toolbar ?? frame ?? ntpBg;
  if (!barHex) {
    return { error: "No valid toolbar, frame, or ntp_background colors found." };
  }

  const warnings: string[] = [];
  if (!toolbar) {
    warnings.push("Used frame/background color because theme.colors.toolbar was missing.");
  }

  const barIsDark = srgbLumApprox(barHex) < 0.179128784747792;
  let menuHex = "";
  const menuCandidate = omniboxBg ?? ntpBg;
  if (menuCandidate && menuCandidate !== barHex) {
    const menuIsDark = srgbLumApprox(menuCandidate) < 0.179128784747792;
    if (menuIsDark === barIsDark) {
      menuHex = menuCandidate;
    }
  }

  const rawTextCandidate = bookmarkText ?? toolbarText ?? tabBgText ?? "";
  let textHex = "";
  if (rawTextCandidate) {
    const l1 = srgbLumApprox(rawTextCandidate);
    const l2 = srgbLumApprox(barHex);
    const cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (cr >= 4.5) {
      textHex = rawTextCandidate;
    } else {
      warnings.push("Theme text color was auto-adjusted to meet WCAG AA contrast.");
    }
  }

  const rawName = ownRecordProp(root, "name");
  const cleanName =
    typeof rawName === "string"
      ? Array.from(rawName)
          .filter((ch) => {
            const code = ch.charCodeAt(0);
            return code >= 0x20 && code !== 0x7f;
          })
          .join("")
          .trim()
          .slice(0, 64)
      : "";
  const name = cleanName || "Imported Theme";

  const suggestedTexture: SurfaceTexture = /brushed|metal|chrome|steel|alumini?um|titanium/i.test(
    name,
  )
    ? "brushed-metal"
    : /carbon|kevlar/i.test(name)
      ? "carbon"
      : /linen|fabric|cloth|paper/i.test(name)
        ? "linen"
        : /anodiz|matte|frost/i.test(name)
          ? "anodized"
          : "smooth";

  return { name, barHex, menuHex, textHex, suggestedTexture, warnings };
}

/**
 * Resolves final bookmark open disposition from click/keyboard modifiers + user's defaultClickAction.
 * Smart Ctrl/Cmd inversion: when defaultClickAction is new-tab, Ctrl/Cmd+Click opens in current tab.
 */
export function resolveClickDisposition(
  ev: { button?: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  defaultAction: DefaultClickAction = "current",
): OpenDisposition {
  if (ev.button === 1) return "background";
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod && ev.shiftKey) {
    return defaultAction === "foreground" ? "background" : "foreground";
  }
  if (mod) {
    return defaultAction === "current" ? "background" : "current";
  }
  if (ev.shiftKey) return "window";
  return defaultAction;
}

/**
 * Strict URL scheme allowlist: permits ONLY http:// and https:// URLs.
 * Blocks javascript:, data:, vbscript:, file:, ftp:, blob:, and privileged schemes.
 */
export function isSafeHttpUrl(url: string): boolean {
  if (typeof url !== "string" || url.length === 0 || url.length > 16_384) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Strict extension ID validator blocking path traversal, URL metacharacters, control chars,
 * and prototype-chain keys. Chrome uses 32-char lowercase [a-p]; Firefox uses UUID or email-like ID.
 */
export function isValidExtensionId(
  id: unknown,
  target: "chrome" | "firefox" = "chrome",
): id is string {
  if (typeof id !== "string" || id.length === 0 || id.length > 128) return false;
  if (FORBIDDEN_KEYS.has(id) || id.includes("..")) return false;
  if (target === "chrome") {
    return CHROME_EXT_ID_RE.test(id);
  }
  return FIREFOX_UUID_RE.test(id) || FIREFOX_EXT_ID_RE.test(id);
}

/**
 * Strict validator for an installed extension's options page URL.
 * Parses with `new URL()` (never naive `.startsWith()`) and enforces exact protocol + extension host.
 */
export function isSafeExtensionOptionsUrl(
  url: unknown,
  id: string,
  target: "chrome" | "firefox" = "chrome",
): url is string {
  if (typeof url !== "string" || url.length === 0 || url.length > 2048) return false;
  if (!isValidExtensionId(id, target)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return false;
    if (target === "chrome") {
      return (
        parsed.protocol === "chrome-extension:" &&
        parsed.hostname === id &&
        parsed.pathname.startsWith("/")
      );
    }
    return parsed.protocol === "moz-extension:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Strict validator for Chrome's `chrome://extension-icon/<id>/<size>/<match_type>` URLs.
 */
export function isSafeExtensionIconUrl(url: unknown, id: string): url is string {
  if (typeof url !== "string" || !isValidExtensionId(id, "chrome")) return false;
  const prefix = `chrome://extension-icon/${id}/`;
  if (!url.startsWith(prefix)) return false;
  const rest = url.slice(prefix.length);
  return /^\d{1,3}\/[012](?:\?grayscale=true)?$/.test(rest);
}

function stripTrailingChar(s: string, code: number): string {
  let end = s.length;
  while (end > 0 && s.charCodeAt(end - 1) === code) end--;
  return end === s.length ? s : s.slice(0, end);
}

export function normalizeHostnameInput(raw: string): string {
  if (typeof raw !== "string" || raw.length > 2048) return "";
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return "";
  let host = trimmed;
  if (trimmed.includes("://")) {
    try {
      host = new URL(trimmed).hostname.toLowerCase();
    } catch {
      return "";
    }
  } else {
    host = trimmed.split("/")[0]?.split("?")[0]?.split("#")[0] ?? "";
    if (host.startsWith("[")) {
      const closeIdx = host.indexOf("]");
      if (closeIdx < 0) return "";
      host = host.slice(0, closeIdx + 1);
    } else {
      host = host.split(":")[0] ?? "";
    }
  }
  host = stripTrailingChar(host, 0x2e);
  if (!host || host.length > 253 || FORBIDDEN_KEYS.has(host)) return "";
  if (IPV6_BRACKETED_RE.test(host)) return host;
  if (isValidIpv4(host)) return host;
  // Reject all-numeric dotted strings that aren't valid IPv4 (e.g., 999.999.999.999)
  if (/^\d+(?:\.\d+)*$/.test(host)) return "";
  if (!HOSTNAME_RE.test(host)) return "";
  return host;
}

export function sanitizeSettings(raw: unknown): Settings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const siteRules: Record<string, SiteRuleMode> = Object.create(null);
  if (input.siteRules && typeof input.siteRules === "object") {
    let count = 0;
    for (const [host, mode] of Object.entries(input.siteRules as Record<string, unknown>)) {
      if (count >= MAX_SITE_RULES) break;
      const cleanHost = normalizeHostnameInput(host);
      if (cleanHost && typeof mode === "string" && SITE_RULE_MODES.has(mode as SiteRuleMode)) {
        if (mode !== "default") {
          siteRules[cleanHost] = mode as SiteRuleMode;
          count++;
        }
      }
    }
  }

  const plainSiteRules: Record<string, SiteRuleMode> = {};
  for (const [k, v] of Object.entries(siteRules)) {
    plainSiteRules[k] = v;
  }

  // Trim and deduplicate BEFORE slicing to 12 (reject browser bookmark root "0")
  const workspaceFolderIds = Array.isArray(input.workspaceFolderIds)
    ? Array.from(
        new Set(
          input.workspaceFolderIds
            .filter((v): v is string => typeof v === "string")
            .map((v) => v.trim())
            .filter((v) => v.length > 0 && v.length <= 64 && v !== "0"),
        ),
      ).slice(0, 12)
    : DEFAULT_SETTINGS.workspaceFolderIds;

  const rawWarn = input.bulkOpenWarnThreshold;
  const bulkOpenWarnThreshold =
    rawWarn === 0
      ? 0
      : clampInt(rawWarn, 3, MAX_OPEN_ALL_TABS, DEFAULT_SETTINGS.bulkOpenWarnThreshold);

  const safeEffectsByTheme: Partial<Record<BrowserThemePresetId, string[]>> = Object.create(null);
  if (
    Object.hasOwn(input, "themeEffectsByTheme") &&
    input.themeEffectsByTheme &&
    typeof input.themeEffectsByTheme === "object" &&
    !Array.isArray(input.themeEffectsByTheme)
  ) {
    for (const [k, v] of Object.entries(input.themeEffectsByTheme as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) {
        continue;
      }
      const presetId = migrateThemePresetId(k);
      if (!presetId) continue;
      if (k !== presetId && Object.hasOwn(safeEffectsByTheme, presetId)) continue;
      if (!Array.isArray(v)) continue;
      const allowed = new Set(getThemeEffectOptions(presetId).map((opt) => opt.id));
      const cleanIds: string[] = [];
      for (const entry of v) {
        if (cleanIds.length >= MAX_EFFECTS_PER_THEME) break;
        if (typeof entry !== "string") continue;
        const id = entry.trim();
        if (allowed.has(id) && !cleanIds.includes(id)) {
          cleanIds.push(id);
        }
      }
      safeEffectsByTheme[presetId] = cleanIds;
    }
  }
  const plainEffectsByTheme: Partial<Record<BrowserThemePresetId, string[]>> = {};
  for (const [k, v] of Object.entries(safeEffectsByTheme)) {
    plainEffectsByTheme[k as BrowserThemePresetId] = v;
  }

  const themeEffectsStaticIds: string[] = [];
  if (Object.hasOwn(input, "themeEffectsStaticIds") && Array.isArray(input.themeEffectsStaticIds)) {
    const seen = new Set<string>();
    for (const entry of input.themeEffectsStaticIds) {
      if (themeEffectsStaticIds.length >= ALL_THEME_EFFECT_MAP.size) break;
      if (typeof entry !== "string") continue;
      const id = entry.trim();
      if (ALL_THEME_EFFECT_MAP.has(id) && !seen.has(id)) {
        seen.add(id);
        themeEffectsStaticIds.push(id);
      }
    }
  }

  const migratedPresetId = migrateThemePresetId(input.themePresetId);

  return {
    triggerMode:
      typeof input.triggerMode === "string" && TRIGGER_MODES.has(input.triggerMode as TriggerMode)
        ? (input.triggerMode as TriggerMode)
        : DEFAULT_SETTINGS.triggerMode,
    showMicroHandle:
      typeof input.showMicroHandle === "boolean"
        ? input.showMicroHandle
        : DEFAULT_SETTINGS.showMicroHandle,
    dwellMs: Math.round(clampInt(input.dwellMs, 0, 2000, DEFAULT_SETTINGS.dwellMs) / 10) * 10,
    closeDelayMs: clampInt(input.closeDelayMs, 80, 1500, DEFAULT_SETTINGS.closeDelayMs),
    triggerZonePx: clampInt(input.triggerZonePx, 4, 32, DEFAULT_SETTINGS.triggerZonePx),
    modifierKey:
      typeof input.modifierKey === "string" && MODIFIER_KEYS.has(input.modifierKey as ModifierKey)
        ? (input.modifierKey as ModifierKey)
        : DEFAULT_SETTINGS.modifierKey,
    doubleClickPin:
      typeof input.doubleClickPin === "boolean"
        ? input.doubleClickPin
        : DEFAULT_SETTINGS.doubleClickPin,
    pinScope:
      typeof input.pinScope === "string" && PIN_SCOPES.has(input.pinScope as PinScope)
        ? (input.pinScope as PinScope)
        : DEFAULT_SETTINGS.pinScope,
    globalPinned:
      typeof input.globalPinned === "boolean" ? input.globalPinned : DEFAULT_SETTINGS.globalPinned,
    suppressInFullscreen:
      typeof input.suppressInFullscreen === "boolean"
        ? input.suppressInFullscreen
        : DEFAULT_SETTINGS.suppressInFullscreen,

    visualStyle:
      typeof input.visualStyle === "string" && VISUAL_STYLES.has(input.visualStyle as VisualStyle)
        ? (input.visualStyle as VisualStyle)
        : DEFAULT_SETTINGS.visualStyle,
    themeMode:
      typeof input.themeMode === "string" && THEME_MODES.has(input.themeMode as ThemeMode)
        ? (input.themeMode as ThemeMode)
        : DEFAULT_SETTINGS.themeMode,
    themeSurfaceMode:
      typeof input.themeSurfaceMode === "string" &&
      THEME_SURFACE_MODES.has(input.themeSurfaceMode as ThemeSurfaceMode)
        ? (input.themeSurfaceMode as ThemeSurfaceMode)
        : DEFAULT_SETTINGS.themeSurfaceMode,
    themePresetId:
      migratedPresetId && BROWSER_THEME_IDS.has(migratedPresetId)
        ? migratedPresetId
        : DEFAULT_SETTINGS.themePresetId,
    surfaceTexture:
      typeof input.surfaceTexture === "string" &&
      SURFACE_TEXTURES.has(input.surfaceTexture as SurfaceTexture)
        ? (input.surfaceTexture as SurfaceTexture)
        : DEFAULT_SETTINGS.surfaceTexture,
    customBarHex: sanitizeAccentHex(input.customBarHex, DEFAULT_SETTINGS.customBarHex),
    customMenuHex: sanitizeOptionalHex(input.customMenuHex),
    customTextHex: sanitizeOptionalHex(input.customTextHex),
    matchDropdownTheme:
      typeof input.matchDropdownTheme === "boolean"
        ? input.matchDropdownTheme
        : DEFAULT_SETTINGS.matchDropdownTheme,
    barLayout:
      typeof input.barLayout === "string" && BAR_LAYOUTS.has(input.barLayout as BarLayout)
        ? (input.barLayout as BarLayout)
        : DEFAULT_SETTINGS.barLayout,
    shadowPreset:
      typeof input.shadowPreset === "string" &&
      SHADOW_PRESETS.has(input.shadowPreset as ShadowPreset)
        ? (input.shadowPreset as ShadowPreset)
        : DEFAULT_SETTINGS.shadowPreset,
    depth3d:
      typeof input.depth3d === "string" && DEPTH_3D_MODES.has(input.depth3d as Depth3DMode)
        ? (input.depth3d as Depth3DMode)
        : DEFAULT_SETTINGS.depth3d,
    motionStyle:
      typeof input.motionStyle === "string" && MOTION_STYLES.has(input.motionStyle as MotionStyle)
        ? (input.motionStyle as MotionStyle)
        : DEFAULT_SETTINGS.motionStyle,
    accentPreset:
      typeof input.accentPreset === "string" &&
      ACCENT_PRESETS.has(input.accentPreset as AccentPreset)
        ? (input.accentPreset as AccentPreset)
        : DEFAULT_SETTINGS.accentPreset,
    accentCustomHex: sanitizeAccentHex(input.accentCustomHex, DEFAULT_SETTINGS.accentCustomHex),
    glassBlurPx: clampInt(input.glassBlurPx, 0, 32, DEFAULT_SETTINGS.glassBlurPx),
    glassOpacityPct: clampInt(input.glassOpacityPct, 55, 98, DEFAULT_SETTINGS.glassOpacityPct),
    glassTint: typeof input.glassTint === "boolean" ? input.glassTint : DEFAULT_SETTINGS.glassTint,
    showHairlineBorder:
      typeof input.showHairlineBorder === "boolean"
        ? input.showHairlineBorder
        : DEFAULT_SETTINGS.showHairlineBorder,
    cornerRadiusPx: clampInt(input.cornerRadiusPx, 0, 22, DEFAULT_SETTINGS.cornerRadiusPx),
    density:
      typeof input.density === "string" && DENSITY_MODES.has(input.density as DensityMode)
        ? (input.density as DensityMode)
        : DEFAULT_SETTINGS.density,
    barAlignment:
      typeof input.barAlignment === "string" &&
      BAR_ALIGNMENTS.has(input.barAlignment as BarAlignment)
        ? (input.barAlignment as BarAlignment)
        : DEFAULT_SETTINGS.barAlignment,
    overflowMode:
      typeof input.overflowMode === "string" &&
      OVERFLOW_MODES.has(input.overflowMode as OverflowMode)
        ? (input.overflowMode as OverflowMode)
        : DEFAULT_SETTINGS.overflowMode,
    barHeightPx: clampInt(input.barHeightPx, 24, 540, DEFAULT_SETTINGS.barHeightPx),
    barMaxWidthPct: clampInt(input.barMaxWidthPct, 10, 100, DEFAULT_SETTINGS.barMaxWidthPct),
    allowCornerResize:
      Object.hasOwn(input, "allowCornerResize") && typeof input.allowCornerResize === "boolean"
        ? input.allowCornerResize
        : DEFAULT_SETTINGS.allowCornerResize,
    showCornerResizeIcon:
      Object.hasOwn(input, "showCornerResizeIcon") &&
      typeof input.showCornerResizeIcon === "boolean"
        ? input.showCornerResizeIcon
        : DEFAULT_SETTINGS.showCornerResizeIcon,
    cornerResizeStyle:
      Object.hasOwn(input, "cornerResizeStyle") &&
      typeof input.cornerResizeStyle === "string" &&
      (input.cornerResizeStyle === "bracket" ||
        input.cornerResizeStyle === "diagonal" ||
        input.cornerResizeStyle === "chevron" ||
        input.cornerResizeStyle === "dots" ||
        input.cornerResizeStyle === "arc")
        ? (input.cornerResizeStyle as CornerResizeIconStyle)
        : DEFAULT_SETTINGS.cornerResizeStyle,
    cornerResizeOpacityPct: Object.hasOwn(input, "cornerResizeOpacityPct")
      ? clampInt(input.cornerResizeOpacityPct, 0, 100, DEFAULT_SETTINGS.cornerResizeOpacityPct)
      : DEFAULT_SETTINGS.cornerResizeOpacityPct,
    cornerResizeThicknessPx:
      Object.hasOwn(input, "cornerResizeThicknessPx") &&
      typeof input.cornerResizeThicknessPx === "number" &&
      Number.isFinite(input.cornerResizeThicknessPx)
        ? Math.max(1, Math.min(4, Math.round(input.cornerResizeThicknessPx * 2) / 2))
        : DEFAULT_SETTINGS.cornerResizeThicknessPx,
    barPaddingXPx: clampInt(input.barPaddingXPx, 4, 24, DEFAULT_SETTINGS.barPaddingXPx),
    fontSizePx: clampInt(input.fontSizePx, 10, 18, DEFAULT_SETTINGS.fontSizePx),
    iconSizePx: clampInt(input.iconSizePx, 12, 32, DEFAULT_SETTINGS.iconSizePx),
    itemPaddingXPx: clampInt(input.itemPaddingXPx, 2, 18, DEFAULT_SETTINGS.itemPaddingXPx),
    itemMaxWidthPx: clampInt(input.itemMaxWidthPx, 80, 320, DEFAULT_SETTINGS.itemMaxWidthPx),
    itemGapPx: clampInt(input.itemGapPx, 0, 20, DEFAULT_SETTINGS.itemGapPx),
    animationMs: clampInt(input.animationMs, 0, 400, DEFAULT_SETTINGS.animationMs),

    studioTheme:
      Object.hasOwn(input, "studioTheme") &&
      typeof input.studioTheme === "string" &&
      STUDIO_THEMES.has(input.studioTheme as StudioThemeMode)
        ? (input.studioTheme as StudioThemeMode)
        : DEFAULT_SETTINGS.studioTheme,
    fontWeight:
      Object.hasOwn(input, "fontWeight") &&
      typeof input.fontWeight === "string" &&
      FONT_WEIGHT_MODES.has(input.fontWeight as FontWeightMode)
        ? (input.fontWeight as FontWeightMode)
        : DEFAULT_SETTINGS.fontWeight,
    itemRadiusPx: Object.hasOwn(input, "itemRadiusPx")
      ? clampInt(input.itemRadiusPx, 2, 14, DEFAULT_SETTINGS.itemRadiusPx)
      : DEFAULT_SETTINGS.itemRadiusPx,
    showFavicons:
      Object.hasOwn(input, "showFavicons") && typeof input.showFavicons === "boolean"
        ? input.showFavicons
        : DEFAULT_SETTINGS.showFavicons,
    folderIconStyle:
      Object.hasOwn(input, "folderIconStyle") &&
      typeof input.folderIconStyle === "string" &&
      FOLDER_ICON_STYLES.has(input.folderIconStyle as FolderIconStyle)
        ? (input.folderIconStyle as FolderIconStyle)
        : DEFAULT_SETTINGS.folderIconStyle,
    barBorderStyle:
      Object.hasOwn(input, "barBorderStyle") &&
      typeof input.barBorderStyle === "string" &&
      BAR_BORDER_STYLES.has(input.barBorderStyle as BarBorderStyle)
        ? (input.barBorderStyle as BarBorderStyle)
        : Object.hasOwn(input, "showHairlineBorder") && input.showHairlineBorder === false
          ? "none"
          : DEFAULT_SETTINGS.barBorderStyle,
    barBorderWidthPx: Object.hasOwn(input, "barBorderWidthPx")
      ? clampInt(input.barBorderWidthPx, 0, 4, DEFAULT_SETTINGS.barBorderWidthPx)
      : DEFAULT_SETTINGS.barBorderWidthPx,
    barBorderCustomHex: Object.hasOwn(input, "barBorderCustomHex")
      ? sanitizeOptionalHex(input.barBorderCustomHex)
      : DEFAULT_SETTINGS.barBorderCustomHex,
    showBarBottomOutline:
      Object.hasOwn(input, "showBarBottomOutline") &&
      typeof input.showBarBottomOutline === "boolean"
        ? input.showBarBottomOutline
        : DEFAULT_SETTINGS.showBarBottomOutline,
    showLegacyThemes:
      Object.hasOwn(input, "showLegacyThemes") && typeof input.showLegacyThemes === "boolean"
        ? input.showLegacyThemes
        : DEFAULT_SETTINGS.showLegacyThemes,
    themeEffectsEnabled:
      Object.hasOwn(input, "themeEffectsEnabled") && typeof input.themeEffectsEnabled === "boolean"
        ? input.themeEffectsEnabled
        : DEFAULT_SETTINGS.themeEffectsEnabled,
    themeEffectsAnimated:
      Object.hasOwn(input, "themeEffectsAnimated") &&
      typeof input.themeEffectsAnimated === "boolean"
        ? input.themeEffectsAnimated
        : DEFAULT_SETTINGS.themeEffectsAnimated,
    themeEffectIntensityPct: Object.hasOwn(input, "themeEffectIntensityPct")
      ? clampInt(input.themeEffectIntensityPct, 25, 100, DEFAULT_SETTINGS.themeEffectIntensityPct)
      : DEFAULT_SETTINGS.themeEffectIntensityPct,
    themeEffectsByTheme: plainEffectsByTheme,
    themeEffectsStaticIds,
    floatingOffsetYPx: Object.hasOwn(input, "floatingOffsetYPx")
      ? clampInt(input.floatingOffsetYPx, 4, 24, DEFAULT_SETTINGS.floatingOffsetYPx)
      : DEFAULT_SETTINGS.floatingOffsetYPx,
    shadowIntensityPct: Object.hasOwn(input, "shadowIntensityPct")
      ? clampInt(input.shadowIntensityPct, 50, 150, DEFAULT_SETTINGS.shadowIntensityPct)
      : DEFAULT_SETTINGS.shadowIntensityPct,
    tooltipDelayMs: Object.hasOwn(input, "tooltipDelayMs")
      ? clampInt(input.tooltipDelayMs, 150, 5000, DEFAULT_SETTINGS.tooltipDelayMs)
      : DEFAULT_SETTINGS.tooltipDelayMs,
    menuItemDensity:
      Object.hasOwn(input, "menuItemDensity") &&
      typeof input.menuItemDensity === "string" &&
      MENU_ITEM_DENSITIES.has(input.menuItemDensity as MenuItemDensity)
        ? (input.menuItemDensity as MenuItemDensity)
        : DEFAULT_SETTINGS.menuItemDensity,
    menuMaxWidthPx: Object.hasOwn(input, "menuMaxWidthPx")
      ? clampInt(input.menuMaxWidthPx, 220, 420, DEFAULT_SETTINGS.menuMaxWidthPx)
      : DEFAULT_SETTINGS.menuMaxWidthPx,

    rootFolderId:
      typeof input.rootFolderId === "string" &&
      input.rootFolderId.length <= 64 &&
      input.rootFolderId.trim() !== "0"
        ? input.rootFolderId.trim()
        : DEFAULT_SETTINGS.rootFolderId,
    workspaceFolderIds,
    showWorkspaceSwitcher:
      typeof input.showWorkspaceSwitcher === "boolean"
        ? input.showWorkspaceSwitcher
        : DEFAULT_SETTINGS.showWorkspaceSwitcher,
    showSearchButton:
      Object.hasOwn(input, "showSearchButton") && typeof input.showSearchButton === "boolean"
        ? input.showSearchButton
        : DEFAULT_SETTINGS.showSearchButton,
    showPinButton:
      Object.hasOwn(input, "showPinButton") && typeof input.showPinButton === "boolean"
        ? input.showPinButton
        : DEFAULT_SETTINGS.showPinButton,
    showQuickBookmarkButton:
      Object.hasOwn(input, "showQuickBookmarkButton") &&
      typeof input.showQuickBookmarkButton === "boolean"
        ? input.showQuickBookmarkButton
        : DEFAULT_SETTINGS.showQuickBookmarkButton,
    showSettingsButton:
      Object.hasOwn(input, "showSettingsButton") && typeof input.showSettingsButton === "boolean"
        ? input.showSettingsButton
        : DEFAULT_SETTINGS.showSettingsButton,
    showFolderBadges:
      typeof input.showFolderBadges === "boolean"
        ? input.showFolderBadges
        : DEFAULT_SETTINGS.showFolderBadges,

    showExtensionsButton:
      Object.hasOwn(input, "showExtensionsButton") &&
      typeof input.showExtensionsButton === "boolean"
        ? input.showExtensionsButton
        : DEFAULT_SETTINGS.showExtensionsButton,
    extensionsExpandOnHover:
      Object.hasOwn(input, "extensionsExpandOnHover") &&
      typeof input.extensionsExpandOnHover === "boolean"
        ? input.extensionsExpandOnHover
        : DEFAULT_SETTINGS.extensionsExpandOnHover,
    extensionsCornerHover:
      Object.hasOwn(input, "extensionsCornerHover") &&
      typeof input.extensionsCornerHover === "boolean"
        ? input.extensionsCornerHover
        : DEFAULT_SETTINGS.extensionsCornerHover,
    extensionsViewMode:
      Object.hasOwn(input, "extensionsViewMode") &&
      typeof input.extensionsViewMode === "string" &&
      EXTENSIONS_VIEW_MODES.has(input.extensionsViewMode as ExtensionsViewMode)
        ? (input.extensionsViewMode as ExtensionsViewMode)
        : DEFAULT_SETTINGS.extensionsViewMode,
    extensionsShowDisabled:
      Object.hasOwn(input, "extensionsShowDisabled") &&
      typeof input.extensionsShowDisabled === "boolean"
        ? input.extensionsShowDisabled
        : DEFAULT_SETTINGS.extensionsShowDisabled,
    extensionsSortMode:
      Object.hasOwn(input, "extensionsSortMode") &&
      typeof input.extensionsSortMode === "string" &&
      EXTENSIONS_SORT_MODES.has(input.extensionsSortMode as ExtensionsSortMode)
        ? (input.extensionsSortMode as ExtensionsSortMode)
        : DEFAULT_SETTINGS.extensionsSortMode,

    showPinnedExtensionsOnBar:
      Object.hasOwn(input, "showPinnedExtensionsOnBar") &&
      typeof input.showPinnedExtensionsOnBar === "boolean"
        ? input.showPinnedExtensionsOnBar
        : DEFAULT_SETTINGS.showPinnedExtensionsOnBar,
    pinnedBarMaxCount: Object.hasOwn(input, "pinnedBarMaxCount")
      ? clampInt(
          input.pinnedBarMaxCount,
          MIN_PINNED_BAR_COUNT,
          MAX_PINNED_BAR_COUNT,
          DEFAULT_SETTINGS.pinnedBarMaxCount,
        )
      : DEFAULT_SETTINGS.pinnedBarMaxCount,
    extensionClickAction:
      Object.hasOwn(input, "extensionClickAction") &&
      typeof input.extensionClickAction === "string" &&
      EXTENSION_CLICK_ACTIONS.has(input.extensionClickAction as ExtensionClickAction)
        ? (input.extensionClickAction as ExtensionClickAction)
        : DEFAULT_SETTINGS.extensionClickAction,
    nativeBridgeEnabled:
      Object.hasOwn(input, "nativeBridgeEnabled") && typeof input.nativeBridgeEnabled === "boolean"
        ? input.nativeBridgeEnabled
        : DEFAULT_SETTINGS.nativeBridgeEnabled,

    defaultClickAction:
      typeof input.defaultClickAction === "string" &&
      DEFAULT_CLICK_ACTIONS.has(input.defaultClickAction as DefaultClickAction)
        ? (input.defaultClickAction as DefaultClickAction)
        : DEFAULT_SETTINGS.defaultClickAction,
    autoHideOnBackgroundOpen:
      typeof input.autoHideOnBackgroundOpen === "boolean"
        ? input.autoHideOnBackgroundOpen
        : DEFAULT_SETTINGS.autoHideOnBackgroundOpen,
    bulkOpenWarnThreshold,
    tooltipMode:
      typeof input.tooltipMode === "string" && TOOLTIP_MODES.has(input.tooltipMode as TooltipMode)
        ? (input.tooltipMode as TooltipMode)
        : DEFAULT_SETTINGS.tooltipMode,
    frecencyRanking:
      typeof input.frecencyRanking === "boolean"
        ? input.frecencyRanking
        : DEFAULT_SETTINGS.frecencyRanking,
    globalSearchShortcut:
      Object.hasOwn(input, "globalSearchShortcut") &&
      typeof input.globalSearchShortcut === "boolean"
        ? input.globalSearchShortcut
        : DEFAULT_SETTINGS.globalSearchShortcut,
    quickBookmarkMode:
      typeof input.quickBookmarkMode === "string" &&
      QUICK_BOOKMARK_MODES.has(input.quickBookmarkMode as QuickBookmarkMode)
        ? (input.quickBookmarkMode as QuickBookmarkMode)
        : DEFAULT_SETTINGS.quickBookmarkMode,

    siteRules: plainSiteRules,
  };
}

const EXTENSION_CLICK_ACTIONS = new Set<ExtensionClickAction>(["smart", "toggle", "options"]);
const EXTENSION_PROFILE_MODES = new Set<ExtensionProfileMode>(["exact", "additive"]);
export const EXTENSION_PROFILE_ICONS = new Set<ExtensionProfileIcon>([
  "layers",
  "code",
  "briefcase",
  "shield",
  "sparkles",
  "book",
  "gamepad",
  "palette",
  "globe",
  "zap",
  "wrench",
  "focus",
]);
const PROFILE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function sanitizeProfileName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += raw[i];
    }
  }
  return out.trim().slice(0, MAX_PROFILE_NAME_LEN);
}

/**
 * Strictly sanitizes local `ExtensionPowerState` (`hoverbar_ext_power_v1`):
 * prototype-pollution-safe, ID-validated, chord-validated, deduplicated, and capped.
 */
export function sanitizeExtensionPowerState(
  raw: unknown,
  target: "chrome" | "firefox" = "chrome",
  selfId?: string,
  ownHoverBarChords?: readonly string[],
): ExtensionPowerState {
  const input =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

  // 1. Pinned extension IDs (ordered, deduped, validated, capped at MAX_PINNED_EXTENSIONS)
  const pinnedExtensionIds: string[] = [];
  if (Object.hasOwn(input, "pinnedExtensionIds") && Array.isArray(input.pinnedExtensionIds)) {
    const seen = new Set<string>();
    for (const entry of input.pinnedExtensionIds) {
      if (pinnedExtensionIds.length >= MAX_PINNED_EXTENSIONS) break;
      if (typeof entry !== "string") continue;
      const cleanId = entry.trim();
      if (!isValidExtensionId(cleanId, target)) continue;
      if (selfId && cleanId === selfId) continue;
      if (seen.has(cleanId)) continue;
      seen.add(cleanId);
      pinnedExtensionIds.push(cleanId);
    }
  }

  // 2. Per-extension shortcuts (Object.create(null), validated ID + safe chord, unique chords)
  const shortcutsSafe: Record<string, string> = Object.create(null);
  if (
    Object.hasOwn(input, "extensionShortcuts") &&
    input.extensionShortcuts &&
    typeof input.extensionShortcuts === "object" &&
    !Array.isArray(input.extensionShortcuts)
  ) {
    const usedChords = new Set<string>();
    let count = 0;
    for (const [k, v] of Object.entries(input.extensionShortcuts as Record<string, unknown>)) {
      if (count >= MAX_EXTENSION_SHORTCUTS) break;
      if (FORBIDDEN_KEYS.has(k) || !isValidExtensionId(k, target)) continue;
      if (selfId && k === selfId) continue;
      if (typeof v !== "string") continue;
      const check = isSafeExtensionShortcut(v, ownHoverBarChords);
      if (!check.safe) continue;
      if (usedChords.has(check.chord.canonical)) continue;
      usedChords.add(check.chord.canonical);
      shortcutsSafe[k] = check.chord.canonical;
      count++;
    }
  }
  const extensionShortcuts: Record<string, string> = {};
  for (const [k, v] of Object.entries(shortcutsSafe)) {
    extensionShortcuts[k] = v;
  }

  // 3. Extension profiles (max MAX_EXTENSION_PROFILES, sanitized ID/name/icon/mode/extensionIds)
  const extensionProfiles: ExtensionProfile[] = [];
  const profileIds = new Set<string>();
  const maxTimestamp = Date.now() + 60_000;
  if (Object.hasOwn(input, "extensionProfiles") && Array.isArray(input.extensionProfiles)) {
    for (const item of input.extensionProfiles) {
      if (extensionProfiles.length >= MAX_EXTENSION_PROFILES) break;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const rawId = Object.hasOwn(rec, "id") && typeof rec.id === "string" ? rec.id.trim() : "";
      if (!PROFILE_ID_RE.test(rawId) || FORBIDDEN_KEYS.has(rawId) || profileIds.has(rawId)) {
        continue;
      }
      const name = Object.hasOwn(rec, "name") ? sanitizeProfileName(rec.name) : "";
      if (!name) continue;
      const rawIcon = Object.hasOwn(rec, "icon") && typeof rec.icon === "string" ? rec.icon : "";
      const icon: ExtensionProfileIcon = EXTENSION_PROFILE_ICONS.has(
        rawIcon as ExtensionProfileIcon,
      )
        ? (rawIcon as ExtensionProfileIcon)
        : "layers";
      const rawMode = Object.hasOwn(rec, "mode") && typeof rec.mode === "string" ? rec.mode : "";
      const mode: ExtensionProfileMode = EXTENSION_PROFILE_MODES.has(
        rawMode as ExtensionProfileMode,
      )
        ? (rawMode as ExtensionProfileMode)
        : "exact";

      const extensionIds: string[] = [];
      if (Object.hasOwn(rec, "extensionIds") && Array.isArray(rec.extensionIds)) {
        const seenExt = new Set<string>();
        for (const extEntry of rec.extensionIds) {
          if (extensionIds.length >= MAX_PROFILE_EXTENSION_IDS) break;
          if (typeof extEntry !== "string") continue;
          const cleanExtId = extEntry.trim();
          if (!isValidExtensionId(cleanExtId, target)) continue;
          if (selfId && cleanExtId === selfId) continue;
          if (seenExt.has(cleanExtId)) continue;
          seenExt.add(cleanExtId);
          extensionIds.push(cleanExtId);
        }
      }

      const createdAt = Object.hasOwn(rec, "createdAt")
        ? clampInt(rec.createdAt, 0, maxTimestamp, Date.now())
        : Date.now();
      const updatedAt = Object.hasOwn(rec, "updatedAt")
        ? clampInt(rec.updatedAt, 0, maxTimestamp, createdAt)
        : createdAt;

      profileIds.add(rawId);
      extensionProfiles.push({
        id: rawId,
        name,
        icon,
        mode,
        extensionIds,
        createdAt,
        updatedAt,
      });
    }
  }

  // 4. Active profile ID (must reference an existing sanitized profile)
  const rawActiveId =
    Object.hasOwn(input, "activeExtensionProfileId") &&
    typeof input.activeExtensionProfileId === "string"
      ? input.activeExtensionProfileId.trim()
      : "";
  const activeExtensionProfileId = rawActiveId && profileIds.has(rawActiveId) ? rawActiveId : null;

  return {
    version: 1,
    pinnedExtensionIds,
    extensionShortcuts,
    extensionProfiles,
    activeExtensionProfileId,
  };
}

export function extractHostname(url: string): string {
  try {
    const parsed = new URL(url);
    return stripTrailingChar(parsed.hostname.toLowerCase(), 0x2e);
  } catch {
    return "";
  }
}

export interface SiteRuleResolution {
  mode: SiteRuleMode;
  inheritedFrom: string | null;
}

export function resolveSiteRuleDetailed(
  hostname: string,
  siteRules: Record<string, SiteRuleMode>,
): SiteRuleResolution {
  if (typeof hostname !== "string" || hostname.length > 2048) {
    return { mode: "default", inheritedFrom: null };
  }
  const clean = stripTrailingChar(hostname.trim().toLowerCase(), 0x2e);
  if (!clean || FORBIDDEN_KEYS.has(clean)) {
    return { mode: "default", inheritedFrom: null };
  }
  if (Object.hasOwn(siteRules, clean)) {
    const exact = siteRules[clean];
    if (exact) return { mode: exact, inheritedFrom: null };
  }

  // Never split IPv4 or IPv6 literals into parent domains
  if (isValidIpv4(clean) || clean.includes(":")) {
    return { mode: "default", inheritedFrom: null };
  }

  const parts = clean.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join(".");
    if (!FORBIDDEN_KEYS.has(parent) && Object.hasOwn(siteRules, parent)) {
      const inherited = siteRules[parent];
      if (inherited) return { mode: inherited, inheritedFrom: parent };
    }
  }
  return { mode: "default", inheritedFrom: null };
}

export function resolveSiteRule(
  hostname: string,
  siteRules: Record<string, SiteRuleMode>,
): SiteRuleMode {
  return resolveSiteRuleDetailed(hostname, siteRules).mode;
}

/**
 * Grapheme-cluster-safe first visual character (handles ZWJ family & flag emojis cleanly).
 */
export function firstGrapheme(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "•";
  if (graphemeSegmenter) {
    const iter = graphemeSegmenter.segment(trimmed)[Symbol.iterator]();
    const first = iter.next().value?.segment;
    if (first) return first.toUpperCase();
  }
  const chars = Array.from(trimmed);
  return (chars[0] ?? "•").toUpperCase();
}

export const MAX_CLIPBOARD_NODES = 500;
export const MAX_CLIPBOARD_DEPTH = 32;
export const MAX_CLIPBOARD_BYTES = 256 * 1024;

export function stripControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (
      code < 0x20 ||
      code === 0x7f ||
      (code >= 0x80 && code <= 0x9f) ||
      code === 0x061c ||
      code === 0x200e ||
      code === 0x200f ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    ) {
      continue;
    }
    out += input[i];
  }
  return out;
}

/**
 * Formats a bookmark URL cleanly for the Chrome-native-style Shadow DOM tooltip:
 * - Strips redundant `https://` scheme (preserves `http://` as an unencrypted indicator).
 * - Strips bare root trailing `/`.
 * - Soft-decodes UTF-8 paths safely and strips control + BiDi spoofing characters.
 * - Surrogate-pair-safe smart middle-truncation over `maxChars` so trailing IDs/filenames stay legible.
 */
export function formatTooltipUrl(rawUrl: string, maxChars = 96): string {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  let display: string;
  try {
    const parsed = new URL(trimmed);
    const scheme = parsed.protocol === "https:" ? "" : `${parsed.protocol}//`;
    let path = parsed.pathname;
    try {
      path = decodeURI(path);
    } catch {
      // Keep original encoded pathname on malformed escape sequences
    }
    const isBareRoot = path === "/" && parsed.search === "" && parsed.hash === "";
    display = stripControlChars(
      `${scheme}${parsed.host}${isBareRoot ? "" : path}${parsed.search}${parsed.hash}`,
    );
  } catch {
    display = stripControlChars(trimmed);
  }
  const limit = Math.max(24, Math.floor(maxChars));
  const chars = Array.from(display);
  if (chars.length <= limit) return display;
  const tailLen = Math.min(32, Math.max(12, Math.floor(limit * 0.34)));
  const headLen = Math.max(10, limit - tailLen - 1);
  return `${chars.slice(0, headLen).join("")}…${chars.slice(-tailLen).join("")}`;
}

/**
 * Determines whether an incoming BOOKMARKS_UPDATED push supersedes the client's applied state.
 * Accepts updates whenever the MV3 service worker restarted (`swEpoch` changed) or revision grew.
 */
export function isBookmarkUpdateNewer(
  incomingRevision: number,
  incomingEpoch: string | undefined,
  currentRevision: number,
  currentEpoch: string | undefined,
): boolean {
  if (incomingEpoch && currentEpoch && incomingEpoch !== currentEpoch) {
    return true;
  }
  return incomingRevision > currentRevision;
}

export const CUSTOM_PRESET_VISUAL_KEYS = [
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
  "depth3d",
  "motionStyle",
  "accentPreset",
  "accentCustomHex",
  "glassBlurPx",
  "glassOpacityPct",
  "glassTint",
  "showHairlineBorder",
  "cornerRadiusPx",
  "density",
  "barAlignment",
  "overflowMode",
  "barHeightPx",
  "barMaxWidthPct",
  "barPaddingXPx",
  "fontSizePx",
  "iconSizePx",
  "itemPaddingXPx",
  "itemMaxWidthPx",
  "itemGapPx",
  "animationMs",
  "fontWeight",
  "itemRadiusPx",
  "showFavicons",
  "folderIconStyle",
  "barBorderStyle",
  "barBorderWidthPx",
  "barBorderCustomHex",
  "showBarBottomOutline",
  "themeEffectsEnabled",
  "themeEffectsAnimated",
  "themeEffectIntensityPct",
  "floatingOffsetYPx",
  "shadowIntensityPct",
  "tooltipDelayMs",
  "menuItemDensity",
  "menuMaxWidthPx",
  "showFolderBadges",
] as const satisfies ReadonlyArray<keyof Settings>;

export type CustomPresetVisualKey = (typeof CUSTOM_PRESET_VISUAL_KEYS)[number];
const CUSTOM_PRESET_VISUAL_KEY_SET = new Set<string>(CUSTOM_PRESET_VISUAL_KEYS);
const CUSTOM_PRESET_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function extractVisualStylePatch(settings: Settings): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const key of CUSTOM_PRESET_VISUAL_KEYS) {
    out[key] = settings[key];
  }
  return out as Partial<Settings>;
}

export function sanitizeCustomPresetName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return stripControlChars(raw).trim().slice(0, MAX_CUSTOM_PRESET_NAME_LEN);
}

export function sanitizeCustomPreset(raw: unknown): CustomStylePreset | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const rawId = Object.hasOwn(rec, "id") && typeof rec.id === "string" ? rec.id.trim() : "";
  if (!CUSTOM_PRESET_ID_RE.test(rawId) || FORBIDDEN_KEYS.has(rawId)) return null;
  const name = Object.hasOwn(rec, "name") ? sanitizeCustomPresetName(rec.name) : "";
  if (!name) return null;

  const rawPatch =
    Object.hasOwn(rec, "patch") &&
    rec.patch &&
    typeof rec.patch === "object" &&
    !Array.isArray(rec.patch)
      ? (rec.patch as Record<string, unknown>)
      : {};

  // Sanitize through sanitizeSettings() first, then keep only allowed visual keys that were supplied
  const sanitizedFull = sanitizeSettings(rawPatch);
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(rawPatch)) {
    if (!FORBIDDEN_KEYS.has(key) && CUSTOM_PRESET_VISUAL_KEY_SET.has(key)) {
      patch[key] = sanitizedFull[key as keyof Settings];
    }
  }

  const maxTimestamp = Date.now() + 60_000;
  const createdAt = Object.hasOwn(rec, "createdAt")
    ? clampInt(rec.createdAt, 0, maxTimestamp, Date.now())
    : Date.now();

  return {
    id: rawId,
    name,
    createdAt,
    patch: patch as Partial<Settings>,
  };
}

export function sanitizeCustomPresets(raw: unknown): CustomStylePreset[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomStylePreset[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_CUSTOM_PRESETS) break;
    const clean = sanitizeCustomPreset(item);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
  }
  return out;
}
