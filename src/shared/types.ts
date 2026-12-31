export type TriggerMode = "smart-dwell" | "micro-handle" | "edge-bump" | "modifier-hover";
export type VisualStyle = "native" | "glass" | "high-contrast";
export type ThemeMode = "auto" | "light" | "dark";
export type DensityMode = "native" | "compact" | "icon-only" | "adaptive";
export type SiteRuleMode = "default" | "pinned" | "modifier-only" | "disabled";
export type ModifierKey = "alt" | "ctrl" | "shift" | "meta";
export type PinScope = "tab" | "global";
export type OpenDisposition = "current" | "background" | "foreground" | "window" | "incognito";

// v1.2–v1.4 Visual, Layout, 3D Depth, Browser Theme Matching & Sizing Types
export type BarLayout = "edge" | "floating";
export type CornerResizeIconStyle = "bracket" | "diagonal" | "chevron" | "dots" | "arc";
export type ShadowPreset = "none" | "subtle" | "elevated" | "floating" | "glow";
export type Depth3DMode = "flat" | "subtle" | "sculpted";
export type MotionStyle = "spring" | "smooth" | "crisp" | "off";
export type ThemeSurfaceMode = "auto" | "preset" | "custom";
export type SurfaceTexture =
  | "smooth"
  | "brushed-metal"
  | "anodized"
  | "carbon"
  | "linen"
  | "lacquer"
  | "seasonal-spring"
  | "seasonal-summer"
  | "seasonal-fall"
  | "seasonal-winter"
  | "rain-glass"
  | "sunlit";
export type ThemePresetCategory =
  "metals" | "seasons" | "dark" | "daylight" | "weather" | "classic";
export type MetalProcessType =
  "velvet-bead-satin" | "liquid-satin-precious" | "hand-burnished-patina" | "silky-soleillage";
export type MetalFinishId =
  // Refined Silvers, Titanium & Light Precious Metals (6)
  | "natural-titanium"
  | "daylight-brushed-metal"
  | "platinum-satin"
  | "arctic-nickel"
  | "champagne-gold"
  | "brushed-rose-gold"
  // Dark Titanium, Precious Alloys & Hand-Burnished Patinas (5)
  | "dark-brushed-metal"
  | "brushed-titanium"
  | "dark-ruthenium"
  | "aged-bronze"
  | "satin-copper"
  // Horology Soleillage & Colored Anodized Satin Alloys (4)
  | "sunburst-slate"
  | "emerald-anodized"
  | "burgundy-titanium"
  | "cobalt-steel";

export type LegacyBaseThemeId =
  // 4 Seasons
  | "spring-blossom"
  | "summer-solstice"
  | "autumn-ember"
  | "winter-frost"
  // 2 Curated Non-Metal Dark Themes
  | "dark-oled"
  | "kyoto-obsidian"
  // 2 Curated Non-Metal Daylight Themes
  | "warm-oled"
  | "botanical-porcelain"
  // 2 Weather Themes
  | "rainy-day"
  | "sunny-day"
  // 7 Original Non-Metal Classic & Studio Themes
  | "classic-light"
  | "classic-dark"
  | "nord-frost"
  | "forest-pine"
  | "warm-sand"
  | "anodized-rose"
  | "midnight-ink";

export type BaseNonMetalThemeId =
  LegacyBaseThemeId | "aerospace-carbon" | "carbon-cubed" | "wajima-lacquer";

export type PbrSurfaceFinishId = BaseNonMetalThemeId;

export type LegacyThemePresetId = `legacy-${LegacyBaseThemeId}`;

export type PrimaryThemePresetId = MetalFinishId | BaseNonMetalThemeId;

export type BrowserThemePresetId = MetalFinishId | PbrSurfaceFinishId | LegacyThemePresetId;

export type SurfaceFinishDescriptor =
  | { readonly kind: "metal"; readonly id: MetalFinishId }
  | { readonly kind: "pbr"; readonly id: PbrSurfaceFinishId };

export interface PbrModuleRenderOpts {
  readonly widthCss: number;
  readonly heightCss: number;
  readonly dpr: number;
  readonly alphaByte: number;
  readonly showChamfer: boolean;
  readonly isSwatch: boolean;
}
export type BarAlignment = "left" | "center" | "space-between";
export type OverflowMode = "menu" | "scroll";
export type AccentPreset =
  "blue" | "indigo" | "emerald" | "violet" | "rose" | "amber" | "slate" | "custom";
export type DefaultClickAction = "current" | "background" | "foreground";
export type TooltipMode = "title-and-url" | "title-only" | "off";
export type QuickBookmarkMode = "instant" | "choose-folder";
export type FolderSortMode = "folders-first-az" | "az";
export type ExtensionsViewMode = "list" | "grid";
export type ExtensionsSortMode = "enabled-first" | "az";
export type HighlightRange = readonly [start: number, end: number];

// v2.0 Settings Theme & Extensive Bar/Menu Customization Types
export type StudioThemeMode =
  | "warm-obsidian"
  | "warm-paper"
  | "architectural-dark"
  | "architectural-light"
  | "browser"
  | "auto";
export type ResolvedStudioTheme =
  "warm-obsidian" | "warm-paper" | "architectural-dark" | "architectural-light";
export type FontWeightMode = "normal" | "medium" | "semibold";
export type FolderIconStyle = "chrome" | "filled" | "minimal";
export type MenuItemDensity = "compact" | "standard" | "comfortable";
export type BarBorderStyle = "none" | "subtle" | "accent" | "custom";
export type ThemeEffectPrimitive =
  | "snowflakes"
  | "frost"
  | "aurora"
  | "icicles"
  | "snowdrift"
  | "petals"
  | "dew"
  | "sunbeams"
  | "pollen"
  | "breeze"
  | "caustics"
  | "shimmer"
  | "fireflies"
  | "leaves"
  | "embers"
  | "bokeh"
  | "metal-sheen"
  | "chamfer"
  | "sparks"
  | "vignette"
  | "starfield"
  | "edge-halo"
  | "nebula"
  | "meteors"
  | "micro-grid"
  | "kintsugi"
  | "goldleaf"
  | "ripples"
  | "rain-streaks"
  | "rain-droplets"
  | "lightning"
  | "clouds"
  | "sparkles"
  | "crackle"
  | "parchment"
  | "mist";

export interface ThemeEffectOption {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly staticDesc: string;
  readonly animatedDesc: string;
  readonly primitive: ThemeEffectPrimitive;
  readonly tint: string;
  readonly secondaryTint: string;
  readonly defaultOn?: boolean;
}

export interface CustomStylePreset {
  id: string;
  name: string;
  createdAt: number;
  patch: Partial<Settings>;
}

export interface SaveCustomPresetInput {
  id?: string;
  name: string;
  patch: Partial<Settings>;
}

export interface BrowserThemeColors {
  toolbar?: string;
  bookmarkText?: string;
  frame?: string;
  popup?: string;
  popupText?: string;
  accent?: string;
}

export interface EyeDropperColorSelectionResult {
  readonly sRGBHex: string;
}

export interface EyeDropperOpenOptions {
  signal?: AbortSignal;
}

export interface EyeDropperLike {
  open(options?: EyeDropperOpenOptions): Promise<EyeDropperColorSelectionResult>;
}

export interface EyeDropperConstructor {
  new (): EyeDropperLike;
}

declare global {
  interface Window {
    EyeDropper?: EyeDropperConstructor;
  }
}

export interface Settings {
  // Reveal & Pinning
  triggerMode: TriggerMode;
  showMicroHandle: boolean;
  dwellMs: number;
  closeDelayMs: number;
  triggerZonePx: number;
  modifierKey: ModifierKey;
  doubleClickPin: boolean;
  pinScope: PinScope;
  globalPinned: boolean;
  suppressInFullscreen: boolean;

  // Visual Design, Shadows, 3D Depth, Browser Theme Matching & Sizing
  visualStyle: VisualStyle;
  themeMode: ThemeMode;
  themeSurfaceMode: ThemeSurfaceMode;
  themePresetId: BrowserThemePresetId;
  surfaceTexture: SurfaceTexture;
  customBarHex: string;
  customMenuHex: string;
  customTextHex: string;
  matchDropdownTheme: boolean;
  barLayout: BarLayout;
  shadowPreset: ShadowPreset;
  depth3d: Depth3DMode;
  motionStyle: MotionStyle;
  accentPreset: AccentPreset;
  accentCustomHex: string;
  glassBlurPx: number;
  glassOpacityPct: number;
  glassTint: boolean;
  showHairlineBorder: boolean;
  cornerRadiusPx: number;
  density: DensityMode;
  barAlignment: BarAlignment;
  overflowMode: OverflowMode;
  barHeightPx: number;
  barMaxWidthPct: number;
  allowCornerResize: boolean;
  showCornerResizeIcon: boolean;
  cornerResizeStyle: CornerResizeIconStyle;
  cornerResizeOpacityPct: number;
  cornerResizeThicknessPx: number;
  barPaddingXPx: number;
  fontSizePx: number;
  iconSizePx: number;
  itemPaddingXPx: number;
  itemMaxWidthPx: number;
  itemGapPx: number;
  animationMs: number;

  // v2.0 Settings Theme & Fine-Grained Visual/Menu Customizations
  studioTheme: StudioThemeMode;
  fontWeight: FontWeightMode;
  itemRadiusPx: number;
  showFavicons: boolean;
  folderIconStyle: FolderIconStyle;
  barBorderStyle: BarBorderStyle;
  barBorderWidthPx: number;
  barBorderCustomHex: string;
  showBarBottomOutline: boolean;
  showLegacyThemes: boolean;
  themeEffectsEnabled: boolean;
  themeEffectsAnimated: boolean;
  themeEffectIntensityPct: number;
  themeEffectsByTheme: Partial<Record<BrowserThemePresetId, string[]>>;
  themeEffectsStaticIds: string[];
  floatingOffsetYPx: number;
  shadowIntensityPct: number;
  tooltipDelayMs: number;
  menuItemDensity: MenuItemDensity;
  menuMaxWidthPx: number;

  // Folders, Workspaces & Controls
  rootFolderId: string;
  workspaceFolderIds: string[];
  showWorkspaceSwitcher: boolean;
  showSearchButton: boolean;
  showPinButton: boolean;
  showQuickBookmarkButton: boolean;
  showSettingsButton: boolean;
  showFolderBadges: boolean;

  // Extensions List (v1.6 — optional "management" permission)
  showExtensionsButton: boolean;
  extensionsExpandOnHover: boolean;
  extensionsCornerHover: boolean;
  extensionsViewMode: ExtensionsViewMode;
  extensionsShowDisabled: boolean;
  extensionsSortMode: ExtensionsSortMode;

  // Extensions Power Features (v1.7)
  showPinnedExtensionsOnBar: boolean;
  pinnedBarMaxCount: number;
  extensionClickAction: ExtensionClickAction;
  nativeBridgeEnabled: boolean;

  // Clicks, Tooltips & Search Behavior
  defaultClickAction: DefaultClickAction;
  autoHideOnBackgroundOpen: boolean;
  bulkOpenWarnThreshold: number;
  tooltipMode: TooltipMode;
  frecencyRanking: boolean;
  globalSearchShortcut: boolean;
  quickBookmarkMode: QuickBookmarkMode;

  // Per-Site Rules
  siteRules: Record<string, SiteRuleMode>;
}

export interface BookmarkNode {
  id: string;
  parentId: string;
  index: number;
  title: string;
  rawTitle?: string;
  url?: string;
  type: "bookmark" | "folder" | "separator";
  children?: BookmarkNode[];
  faviconData?: string;
  hue?: number;
  monogram?: string;
}

export interface FolderSummary {
  id: string;
  title: string;
  path: string;
  childCount: number;
}

export interface SearchResultItem {
  id: string;
  parentId: string;
  title: string;
  /** Raw Chrome bookmark title (may be "" for untitled icon-only bookmarks). */
  rawTitle?: string;
  url: string;
  folderPath: string;
  score: number;
  faviconData?: string;
  hue: number;
  monogram: string;
  titleMatches?: HighlightRange[];
  folderMatches?: HighlightRange[];
  urlMatches?: HighlightRange[];
}

export interface UndoBookmarkNode {
  title: string;
  url?: string;
  type: "bookmark" | "folder" | "separator";
  children?: UndoBookmarkNode[];
}

export type BookmarkClipboardMode = "cut" | "copy";

/** Lightweight metadata safe to include in InitStatePayload and push across tabs. */
export interface BookmarkClipboardSummary {
  mode: BookmarkClipboardMode;
  sourceId: string;
  sourceParentId: string;
  nodeType: "bookmark" | "folder";
  title: string;
  nodeCount: number;
  truncated?: boolean;
  createdAt: number;
}

/** Full clipboard payload stored ONLY in chrome.storage.session inside the background SW. */
export interface BookmarkClipboardEntry extends BookmarkClipboardSummary {
  url?: string;
  snapshot?: UndoBookmarkNode;
}

export interface PasteBookmarkResult {
  ok: true;
  mode: BookmarkClipboardMode;
  createdOrMovedId: string;
  label: string;
  pastedCount: number;
  skippedCount: number;
  truncated: boolean;
  undoToken: string;
}

export interface ForceSyncBookmarksResult {
  ok: true;
  revision: number;
  swEpoch: string;
  syncedAt: number;
  barItemCount: number;
  totalBookmarkCount: number;
  activeFolderId: string;
  activeFolderTitle: string;
  defaultBookmarksBarId: string;
  isDefaultBar: boolean;
}

export type UndoSnapshot =
  | {
      kind?: "delete";
      token: string;
      label: string;
      parentId: string;
      index: number;
      node: UndoBookmarkNode;
      expiresAt: number;
    }
  | {
      kind: "sort";
      token: string;
      label: string;
      parentId: string;
      previousOrder: string[];
      expiresAt: number;
    }
  | {
      kind: "bulk-create";
      token: string;
      label: string;
      createdFolderId: string;
      expiresAt: number;
    }
  | {
      kind: "move";
      token: string;
      label: string;
      movedId: string;
      previousParentId: string;
      previousIndex: number;
      expiresAt: number;
    }
  | {
      kind: "paste-copy";
      token: string;
      label: string;
      createdId: string;
      expiresAt: number;
    };

export interface SettingsWithZoom {
  settings: Settings;
  zoom: number;
  browserTheme?: BrowserThemeColors | null;
}

export interface InitStatePayload {
  revision: number;
  swEpoch?: string;
  settings: Settings;
  activeFolderId: string;
  activeFolderTitle: string;
  defaultBookmarksBarId?: string;
  syncedAt?: number;
  totalBookmarkCount?: number;
  items: BookmarkNode[];
  workspaces: FolderSummary[];
  currentPageBookmark: { id: string; title: string; url: string; parentId: string } | null;
  clipboard?: BookmarkClipboardSummary | null;
  zoom: number;
  wasmActive: boolean;
  browserTheme?: BrowserThemeColors | null;
}

export interface FrecencyRecord {
  s: number;
  t: number;
}

export type ExtensionClickAction = "smart" | "toggle" | "options";
export type ExtensionProfileMode = "exact" | "additive";
export type ExtensionProfileIcon =
  | "layers"
  | "code"
  | "briefcase"
  | "shield"
  | "sparkles"
  | "book"
  | "gamepad"
  | "palette"
  | "globe"
  | "zap"
  | "wrench"
  | "focus";

export interface ExtensionProfile {
  /** Stable UUID or sanitized slug (1–64 chars) */
  id: string;
  /** Trimmed display name (1–48 chars, control chars stripped) */
  name: string;
  /** Allowlisted SVG icon key */
  icon: ExtensionProfileIcon;
  /**
   * "exact": enables all `extensionIds` and disables all other disableable non-self extensions.
   * "additive": enables all `extensionIds` without disabling currently enabled extensions.
   */
  mode: ExtensionProfileMode;
  /** Ordered, deduplicated, validated extension IDs (max 128, never includes selfId) */
  extensionIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SaveExtensionProfileInput {
  /** Omit to create; provide existing ID to update */
  id?: string;
  name: string;
  icon: ExtensionProfileIcon;
  mode: ExtensionProfileMode;
  /** Ignored if `captureCurrentEnabled` is true */
  extensionIds?: string[];
  /** Snapshot currently enabled non-self extensions as the profile's extensionIds */
  captureCurrentEnabled?: boolean;
}

export interface ExtensionPowerState {
  version: 1;
  /** Ordered, deduplicated, validated extension IDs (max 24) */
  pinnedExtensionIds: string[];
  /** Validated extensionId -> canonical chord string (e.g. "Alt+Shift+K"), max 128 */
  extensionShortcuts: Record<string, string>;
  /** Saved profiles (max 16) */
  extensionProfiles: ExtensionProfile[];
  /** Currently active/matching profile ID, or null */
  activeExtensionProfileId: string | null;
}

export interface ExtensionProfileUndoRecord {
  undoId: string;
  profileId: string;
  profileName: string;
  /** Exact pre-apply enabled state ONLY for extensions actually mutated */
  previousStates: Record<string, boolean>;
  /** Restored upon Undo if that profile still exists */
  previousActiveProfileId: string | null;
  createdAt: number;
  expiresAt: number;
}

export interface ActiveProfileUndoSummary {
  undoId: string;
  profileId: string;
  profileName: string;
  expiresAt: number;
}

export interface ApplyExtensionProfileResult {
  ok: true;
  profileId: string;
  profileName: string;
  enabledCount: number;
  disabledCount: number;
  changedCount: number;
  unchangedCount: number;
  skippedPolicyCount: number;
  skippedMissingCount: number;
  failedCount: number;
  undoId: string | null;
  undoExpiresAt: number | null;
  activeExtensionProfileId: string | null;
}

export interface UndoExtensionProfileResult {
  ok: boolean;
  expired?: boolean;
  restoredCount: number;
  failedCount: number;
  activeExtensionProfileId: string | null;
}

export type NativeBridgeDisplayServer = "win32" | "cocoa" | "x11" | "wayland" | "headless";

export interface NativeBridgePingResult {
  connected: boolean;
  permissionGranted: boolean;
  hostVersion?: string;
  platform?: "windows" | "macos" | "linux";
  displayServer?: NativeBridgeDisplayServer;
  accessibilityGranted?: boolean;
  latencyMs?: number;
  errorCode?: string;
  error?: string;
}

export interface TriggerExtensionShortcutResult {
  ok: boolean;
  triggered: boolean;
  via?: "shortcut" | "ui-automation";
  chord?: string;
  reason?:
    | "bridge-disabled"
    | "permission-denied"
    | "bridge-unavailable"
    | "accessibility-denied"
    | "wayland-unsupported"
    | "ui-automation-unsupported"
    | "extension-not-found"
    | "browser-not-focused"
    | "no-shortcut"
    | "extension-disabled"
    | "rate-limited"
    | "unsafe-chord"
    | "timeout"
    | "host-error";
  error?: string;
}

export interface InstalledExtensionInfo {
  id: string;
  name: string;
  shortName: string;
  description: string;
  version: string;
  enabled: boolean;
  mayDisable: boolean;
  mayEnable: boolean;
  isSelf: boolean;
  hasOptions: boolean;
  hasHomepage: boolean;
  hue: number;
  monogram: string;
  /** Base64 PNG bytes (no data: prefix) rasterized via optional offscreen document for CSP-safe <canvas> rendering. */
  iconBase64?: string;
  /** Hydrated v1.7 convenience flag: true when in `pinnedExtensionIds`. */
  pinned?: boolean;
  /** Hydrated v1.7 convenience canonical shortcut chord (e.g. "Alt+Shift+K"). */
  shortcut?: string;
}

export interface ExtensionsStatePayload {
  permissionGranted: boolean;
  nativeBridgePermissionGranted: boolean;
  selfId: string;
  items: InstalledExtensionInfo[];
  pinnedExtensionIds: string[];
  extensionShortcuts: Record<string, string>;
  extensionProfiles: ExtensionProfile[];
  activeExtensionProfileId: string | null;
  activeUndo: ActiveProfileUndoSummary | null;
}

export type BgRequest =
  | { type: "GET_INIT_STATE"; pageUrl?: string; folderId?: string }
  | { type: "GET_SETTINGS" }
  | { type: "SET_GLOBAL_PIN"; pinned: boolean }
  | { type: "UPDATE_SETTINGS"; patch: Partial<Settings> }
  | { type: "SET_SITE_RULE"; hostname: string; mode: SiteRuleMode }
  | { type: "GET_ALL_FOLDERS" }
  | { type: "GET_BOOKMARK_FOLDERS" }
  | { type: "SEARCH_BOOKMARKS"; query: string; limit?: number }
  | {
      type: "OPEN_URL";
      url: string;
      disposition: OpenDisposition;
      tabId?: number;
      bookmarkId?: string;
    }
  | { type: "OPEN_ALL"; folderId: string; inNewWindow?: boolean; incognito?: boolean }
  | {
      type: "CREATE_BOOKMARK";
      parentId?: string;
      index?: number;
      afterNodeId?: string;
      title: string;
      url?: string;
    }
  | { type: "UPDATE_BOOKMARK"; id: string; title?: string; url?: string }
  | {
      type: "MOVE_BOOKMARK";
      id: string;
      parentId?: string;
      index?: number;
      relativeTo?: { id: string; position: "before" | "after" };
    }
  | { type: "DELETE_BOOKMARK"; id: string }
  | { type: "SET_BOOKMARK_CLIPBOARD"; mode: BookmarkClipboardMode; id: string }
  | { type: "GET_BOOKMARK_CLIPBOARD" }
  | { type: "CLEAR_BOOKMARK_CLIPBOARD" }
  | { type: "PASTE_BOOKMARK"; parentId?: string; index?: number; afterNodeId?: string }
  | { type: "OPEN_BOOKMARK_MANAGER"; folderId?: string }
  | { type: "OPEN_SELF_EXTENSION_DETAILS" }
  | { type: "FORCE_SYNC_BOOKMARKS" }
  | { type: "SORT_FOLDER"; folderId: string; mode?: FolderSortMode }
  | { type: "BOOKMARK_ALL_TABS"; parentId?: string; folderTitle?: string }
  | { type: "UNDO_DELETE"; token: string }
  | { type: "CLEAR_FRECENCY" }
  | { type: "GET_TAB_PIN_STATE"; tabId: number }
  | { type: "TOGGLE_TAB_PIN"; tabId: number }
  | { type: "OPEN_OPTIONS" }
  | { type: "OPEN_OPTIONS_SECTION"; hash: string }
  | { type: "OPEN_WELCOME" }
  | { type: "GET_EXTENSIONS_STATE" }
  | { type: "SET_EXTENSION_ENABLED"; id: string; enabled: boolean }
  | { type: "UNINSTALL_EXTENSION"; id: string }
  | { type: "OPEN_EXTENSION_OPTIONS"; id: string }
  | { type: "OPEN_EXTENSION_HOMEPAGE"; id: string }
  | { type: "OPEN_EXTENSION_DETAILS"; id: string }
  | { type: "OPEN_EXTENSIONS_PAGE"; tab?: "extensions" | "shortcuts" }
  | {
      type: "SET_EXTENSIONS_UI_PREF";
      extensionsViewMode?: ExtensionsViewMode;
      showExtensionsButton?: boolean;
    }
  | {
      type: "SET_BAR_GEOMETRY";
      barHeightPx?: number;
      barMaxWidthPct?: number;
    }
  | {
      type: "SET_QUICK_BAR_PREF";
      barLayout?: BarLayout;
      depth3d?: Depth3DMode;
      allowCornerResize?: boolean;
      folderIconStyle?: FolderIconStyle;
      themeMode?: ThemeMode;
    }
  | { type: "TOGGLE_PIN_EXTENSION"; id: string; pinned?: boolean }
  | { type: "CLEAR_PINNED_EXTENSIONS" }
  | { type: "REORDER_PINNED_EXTENSIONS"; orderedIds: string[] }
  | { type: "SET_EXTENSION_SHORTCUT"; id: string; chord: string | null; force?: boolean }
  | { type: "SAVE_EXTENSION_PROFILE"; profile: SaveExtensionProfileInput }
  | { type: "DELETE_EXTENSION_PROFILE"; profileId: string }
  | { type: "APPLY_EXTENSION_PROFILE"; profileId?: string; preset?: "minimal" | "all-on" }
  | { type: "UNDO_EXTENSION_PROFILE"; undoId: string }
  | { type: "TRIGGER_EXTENSION_SHORTCUT"; id: string; delayMs?: number }
  | { type: "OPEN_EXTENSION_POPUP"; id: string; delayMs?: number }
  | { type: "PING_NATIVE_BRIDGE" }
  | { type: "GET_CUSTOM_PRESETS" }
  | { type: "SAVE_CUSTOM_PRESET"; preset: SaveCustomPresetInput }
  | { type: "DELETE_CUSTOM_PRESET"; id: string };

export type BgPushEvent =
  | { type: "BOOKMARKS_UPDATED"; revision: number; swEpoch?: string }
  | { type: "BOOKMARK_CLIPBOARD_UPDATED"; clipboard: BookmarkClipboardSummary | null }
  | { type: "SETTINGS_UPDATED"; settings: Settings }
  | { type: "CUSTOM_PRESETS_UPDATED"; presets: CustomStylePreset[] }
  | { type: "BROWSER_THEME_UPDATED"; theme: BrowserThemeColors | null }
  | { type: "EXTENSIONS_UPDATED"; permissionGranted: boolean; revision?: number }
  | { type: "ZOOM_CHANGED"; zoom: number }
  | { type: "COMMAND_TOGGLE_BAR" }
  | { type: "COMMAND_TOGGLE_PIN" }
  | { type: "QUERY_PIN_STATE" }
  | {
      type: "TAB_URL_CHANGED";
      url: string;
      currentPageBookmark: InitStatePayload["currentPageBookmark"];
    };
