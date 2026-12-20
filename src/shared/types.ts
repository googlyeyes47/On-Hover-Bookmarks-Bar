export type TriggerMode = "smart-dwell" | "micro-handle" | "edge-bump" | "modifier-hover";
export type VisualStyle = "native" | "glass";
export type ThemeMode = "auto" | "light" | "dark";
export type DensityMode = "native" | "compact" | "icon-only" | "adaptive";
export type SiteRuleMode = "default" | "pinned" | "modifier-only" | "disabled";
export type ModifierKey = "alt" | "ctrl" | "shift" | "meta";
export type PinScope = "tab" | "global";
export type OpenDisposition = "current" | "background" | "foreground" | "window" | "incognito";

export interface Settings {
  triggerMode: TriggerMode;
  showMicroHandle: boolean;
  dwellMs: number;
  closeDelayMs: number;
  triggerZonePx: number;
  modifierKey: ModifierKey;
  doubleClickPin: boolean;
  pinScope: PinScope;
  globalPinned: boolean;
  visualStyle: VisualStyle;
  themeMode: ThemeMode;
  density: DensityMode;
  barHeightPx: number;
  animationMs: number;
  rootFolderId: string;
  workspaceFolderIds: string[];
  showWorkspaceSwitcher: boolean;
  showSearchButton: boolean;
  showPinButton: boolean;
  showQuickBookmarkButton: boolean;
  suppressInFullscreen: boolean;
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
}

export interface UndoSnapshot {
  token: string;
  label: string;
  parentId: string;
  index: number;
  node: UndoBookmarkNode;
  expiresAt: number;
}

export interface UndoBookmarkNode {
  title: string;
  url?: string;
  type: "bookmark" | "folder" | "separator";
  children?: UndoBookmarkNode[];
}

export interface SettingsWithZoom {
  settings: Settings;
  zoom: number;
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
}

export type BgRequest =
  | { type: "GET_INIT_STATE"; pageUrl?: string; folderId?: string }
  | { type: "GET_SETTINGS" }
  | { type: "SET_GLOBAL_PIN"; pinned: boolean }
  | { type: "UPDATE_SETTINGS"; patch: Partial<Settings> }
  | { type: "SET_SITE_RULE"; hostname: string; mode: SiteRuleMode }
  | { type: "GET_ALL_FOLDERS" }
  | { type: "SEARCH_BOOKMARKS"; query: string; limit?: number }
  | { type: "OPEN_URL"; url: string; disposition: OpenDisposition; tabId?: number }
  | { type: "OPEN_ALL"; folderId: string; inNewWindow?: boolean }
  | { type: "CREATE_BOOKMARK"; parentId?: string; index?: number; title: string; url?: string }
  | { type: "UPDATE_BOOKMARK"; id: string; title?: string; url?: string }
  | { type: "MOVE_BOOKMARK"; id: string; parentId?: string; index?: number }
  | { type: "DELETE_BOOKMARK"; id: string }
  | { type: "UNDO_DELETE"; token: string }
  | { type: "OPEN_OPTIONS" }
  | { type: "OPEN_WELCOME" };

export type BgPushEvent =
  | { type: "BOOKMARKS_UPDATED"; revision: number }
  | { type: "SETTINGS_UPDATED"; settings: Settings }
  | { type: "ZOOM_CHANGED"; zoom: number }
  | { type: "COMMAND_TOGGLE_BAR" }
  | { type: "COMMAND_TOGGLE_PIN" };
