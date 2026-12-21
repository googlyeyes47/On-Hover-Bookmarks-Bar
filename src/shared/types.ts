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
export type ShadowPreset = "none" | "subtle" | "elevated" | "floating" | "glow";
export type Depth3DMode = "flat" | "subtle" | "sculpted";
export type MotionStyle = "spring" | "smooth" | "crisp" | "off";
export type ThemeSurfaceMode = "auto" | "preset" | "custom";
export type SurfaceTexture = "smooth" | "brushed-metal" | "anodized" | "carbon" | "linen";
export type BrowserThemePresetId =
  | "brushed-chrome"
  | "brushed-titanium"
  | "classic-light"
  | "classic-dark"
  | "nord-frost"
  | "forest-pine"
  | "cobalt-steel"
  | "warm-sand"
  | "anodized-rose"
  | "midnight-ink";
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
  barPaddingXPx: number;
  fontSizePx: number;
  iconSizePx: number;
  itemPaddingXPx: number;
  itemMaxWidthPx: number;
  itemGapPx: number;
  animationMs: number;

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

  // Clicks, Tooltips & Search Behavior
  defaultClickAction: DefaultClickAction;
  autoHideOnBackgroundOpen: boolean;
  bulkOpenWarnThreshold: number;
  tooltipMode: TooltipMode;
  frecencyRanking: boolean;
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
    };

export interface SettingsWithZoom {
  settings: Settings;
  zoom: number;
  browserTheme?: BrowserThemeColors | null;
}

export interface InitStatePayload {
  revision: number;
  settings: Settings;
  activeFolderId: string;
  activeFolderTitle: string;
  items: BookmarkNode[];
  workspaces: FolderSummary[];
  currentPageBookmark: { id: string; title: string; url: string; parentId: string } | null;
  zoom: number;
  wasmActive: boolean;
  browserTheme?: BrowserThemeColors | null;
}

export interface FrecencyRecord {
  s: number;
  t: number;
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
}

export interface ExtensionsStatePayload {
  permissionGranted: boolean;
  selfId: string;
  items: InstalledExtensionInfo[];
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
  | { type: "OPEN_ALL"; folderId: string; inNewWindow?: boolean }
  | { type: "CREATE_BOOKMARK"; parentId?: string; index?: number; title: string; url?: string }
  | { type: "UPDATE_BOOKMARK"; id: string; title?: string; url?: string }
  | { type: "MOVE_BOOKMARK"; id: string; parentId?: string; index?: number }
  | { type: "DELETE_BOOKMARK"; id: string }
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
    };

export type BgPushEvent =
  | { type: "BOOKMARKS_UPDATED"; revision: number }
  | { type: "SETTINGS_UPDATED"; settings: Settings }
  | { type: "BROWSER_THEME_UPDATED"; theme: BrowserThemeColors | null }
  | { type: "EXTENSIONS_UPDATED"; permissionGranted: boolean }
  | { type: "ZOOM_CHANGED"; zoom: number }
  | { type: "COMMAND_TOGGLE_BAR" }
  | { type: "COMMAND_TOGGLE_PIN" }
  | { type: "QUERY_PIN_STATE" }
  | {
      type: "TAB_URL_CHANGED";
      url: string;
      currentPageBookmark: InitStatePayload["currentPageBookmark"];
    };
