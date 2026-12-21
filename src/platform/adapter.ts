import type {
  BrowserThemeColors,
  FrecencyRecord,
  OpenDisposition,
  Settings,
  UndoSnapshot,
} from "../shared/types";

export interface RawBookmarkNode {
  id: string;
  parentId?: string;
  index?: number;
  title: string;
  url?: string;
  type?: "bookmark" | "folder" | "separator";
  children?: RawBookmarkNode[];
}

export interface RawInstalledExtension {
  id: string;
  name: string;
  shortName: string;
  description: string;
  version: string;
  enabled: boolean;
  mayDisable: boolean;
  mayEnable: boolean;
  type: string;
  optionsUrl?: string;
  homepageUrl?: string;
  iconUrl?: string;
}

export interface OpenUrlsResult {
  openedCount: number;
  truncated: boolean;
}

/**
 * Cross-browser platform abstraction layer.
 * Phase 1 implements ChromePlatformAdapter; Phase 2 plugs in FirefoxPlatformAdapter
 * without rewriting the shared background engine or content UI.
 */
export interface PlatformAdapter {
  readonly target: "chrome" | "firefox";
  getDefaultBookmarksBarId(tree: RawBookmarkNode[]): string;
  getBookmarkTree(): Promise<RawBookmarkNode[]>;
  getBookmarkNode(id: string): Promise<RawBookmarkNode | null>;
  getBookmarkSubTree(id: string): Promise<RawBookmarkNode[]>;
  getBookmarkChildren(parentId: string): Promise<RawBookmarkNode[]>;
  createBookmark(details: {
    parentId?: string;
    index?: number;
    title?: string;
    url?: string;
  }): Promise<RawBookmarkNode>;
  updateBookmark(id: string, changes: { title?: string; url?: string }): Promise<RawBookmarkNode>;
  moveBookmark(
    id: string,
    destination: { parentId?: string; index?: number },
  ): Promise<RawBookmarkNode>;
  removeBookmarkTree(id: string): Promise<void>;
  /**
   * Privacy-safe origin-only favicon fetcher (zero web_accessible_resources exposure).
   * Returns base64 PNG bytes (without data: prefix) for CSP-proof <canvas> rendering.
   */
  getFaviconBase64(pageUrl: string, size?: number): Promise<string | undefined>;
  getWasmUrl(): string;
  loadSettings(): Promise<Partial<Settings>>;
  saveSettings(settings: Settings): Promise<void>;
  loadUndoSnapshots(): Promise<UndoSnapshot[]>;
  saveUndoSnapshots(snapshots: UndoSnapshot[]): Promise<void>;
  loadFrecency(): Promise<Record<string, FrecencyRecord>>;
  saveFrecency(records: Record<string, FrecencyRecord>): Promise<void>;
  getTabZoom(tabId: number): Promise<number>;
  getBrowserTheme(): Promise<BrowserThemeColors | null>;
  subscribeBrowserTheme?(onChange: (theme: BrowserThemeColors | null) => void): () => void;
  hasManagementPermission(): Promise<boolean>;
  getInstalledExtensions(): Promise<RawInstalledExtension[]>;
  getInstalledExtension(id: string): Promise<RawInstalledExtension | null>;
  setExtensionEnabled(id: string, enabled: boolean): Promise<void>;
  uninstallExtension(id: string): Promise<{ uninstalled: boolean; canceled?: boolean }>;
  rasterizeExtensionIcons(
    items: Array<{ id: string; url: string }>,
  ): Promise<Record<string, string>>;
  openExtensionOptions(url: string): Promise<void>;
  openExtensionDetails(id: string): Promise<void>;
  openExtensionsPage(tab?: "extensions" | "shortcuts"): Promise<void>;
  openUrl(url: string, disposition: OpenDisposition, tabId?: number): Promise<void>;
  openUrls(urls: string[], inNewWindow?: boolean): Promise<OpenUrlsResult>;
  openActionPopupFallback(): Promise<void>;
  injectIntoOpenTabs(): Promise<void>;
  broadcastToTabs(message: unknown): Promise<void>;
  sendToTab(tabId: number, message: unknown): Promise<boolean>;
  queryTabResponse<T>(tabId: number, message: unknown): Promise<T | null>;
}
