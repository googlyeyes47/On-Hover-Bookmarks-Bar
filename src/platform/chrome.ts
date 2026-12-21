import { isSafeHttpUrl, MAX_OPEN_ALL_TABS, normalizeThemeColor } from "../shared/defaults";
import type {
  BrowserThemeColors,
  FrecencyRecord,
  OpenDisposition,
  Settings,
  UndoSnapshot,
} from "../shared/types";
import type { OpenUrlsResult, PlatformAdapter, RawBookmarkNode } from "./adapter";

const SETTINGS_KEY = "hoverbar_settings_v1";
const SETTINGS_META_KEY = "hoverbar_settings_saved_at_v1";
const UNDO_SESSION_KEY = "hoverbar_undo_snapshots_v1";
const FRECENCY_LOCAL_KEY = "hoverbar_frecency_v1";
const MAX_FAVICON_CACHE = 256;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const sub = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export class ChromePlatformAdapter implements PlatformAdapter {
  readonly target = "chrome" as const;
  private readonly faviconBase = chrome.runtime.getURL("/_favicon/");
  private readonly faviconCache = new Map<string, string | null>();
  private readonly faviconInFlight = new Map<string, Promise<string | undefined>>();

  getDefaultBookmarksBarId(tree: RawBookmarkNode[]): string {
    const root = tree[0];
    if (!root?.children?.length) return "1";
    const byId = root.children.find((c) => c.id === "1");
    if (byId) return byId.id;
    const byTitle = root.children.find((c) => /bookmark.*bar/i.test(c.title));
    if (byTitle) return byTitle.id;
    return root.children[0]?.id ?? "1";
  }

  async getBookmarkTree(): Promise<RawBookmarkNode[]> {
    return (await chrome.bookmarks.getTree()) as unknown as RawBookmarkNode[];
  }

  async getBookmarkNode(id: string): Promise<RawBookmarkNode | null> {
    try {
      const nodes = (await chrome.bookmarks.get(id)) as unknown as RawBookmarkNode[];
      return nodes[0] ?? null;
    } catch {
      return null;
    }
  }

  async getBookmarkSubTree(id: string): Promise<RawBookmarkNode[]> {
    return (await chrome.bookmarks.getSubTree(id)) as unknown as RawBookmarkNode[];
  }

  async getBookmarkChildren(parentId: string): Promise<RawBookmarkNode[]> {
    return (await chrome.bookmarks.getChildren(parentId)) as unknown as RawBookmarkNode[];
  }

  async createBookmark(details: {
    parentId?: string;
    index?: number;
    title?: string;
    url?: string;
  }): Promise<RawBookmarkNode> {
    if (details.url !== undefined && !isSafeHttpUrl(details.url)) {
      throw new Error("Only http:// and https:// bookmark URLs are allowed");
    }
    return (await chrome.bookmarks.create(details)) as unknown as RawBookmarkNode;
  }

  async updateBookmark(
    id: string,
    changes: { title?: string; url?: string },
  ): Promise<RawBookmarkNode> {
    if (changes.url !== undefined && !isSafeHttpUrl(changes.url)) {
      throw new Error("Only http:// and https:// bookmark URLs are allowed");
    }
    return (await chrome.bookmarks.update(id, changes)) as unknown as RawBookmarkNode;
  }

  async moveBookmark(
    id: string,
    destination: { parentId?: string; index?: number },
  ): Promise<RawBookmarkNode> {
    return (await chrome.bookmarks.move(id, destination)) as unknown as RawBookmarkNode;
  }

  async removeBookmarkTree(id: string): Promise<void> {
    await chrome.bookmarks.removeTree(id);
  }

  /**
   * Fetches the browser's local favicon strictly by `origin` inside the SW.
   * - Never leaks sensitive URL paths/query tokens.
   * - Requires ZERO web_accessible_resources (eliminates extension fingerprinting & cache oracle).
   * - Bounded 256-origin LRU cache.
   */
  async getFaviconBase64(pageUrl: string, size = 32): Promise<string | undefined> {
    if (!isSafeHttpUrl(pageUrl)) return undefined;
    let origin: string;
    try {
      origin = new URL(pageUrl).origin;
    } catch {
      return undefined;
    }

    if (this.faviconCache.has(origin)) {
      const hit = this.faviconCache.get(origin);
      // Refresh LRU recency
      this.faviconCache.delete(origin);
      this.faviconCache.set(origin, hit ?? null);
      return hit ?? undefined;
    }

    const existingPromise = this.faviconInFlight.get(origin);
    if (existingPromise) return existingPromise;

    const reqPromise = (async (): Promise<string | undefined> => {
      try {
        const res = await fetch(
          `${this.faviconBase}?pageUrl=${encodeURIComponent(origin)}&size=${size}`,
        );
        if (!res.ok) {
          this.setFaviconCache(origin, null);
          return undefined;
        }
        const buf = await res.arrayBuffer();
        if (buf.byteLength === 0 || buf.byteLength > 32_768) {
          this.setFaviconCache(origin, null);
          return undefined;
        }
        const b64 = bytesToBase64(new Uint8Array(buf));
        this.setFaviconCache(origin, b64);
        return b64;
      } catch {
        return undefined;
      } finally {
        this.faviconInFlight.delete(origin);
      }
    })();

    this.faviconInFlight.set(origin, reqPromise);
    return reqPromise;
  }

  private setFaviconCache(origin: string, value: string | null): void {
    if (this.faviconCache.size >= MAX_FAVICON_CACHE) {
      const oldest = this.faviconCache.keys().next().value;
      if (oldest !== undefined) this.faviconCache.delete(oldest);
    }
    this.faviconCache.set(origin, value);
  }

  getWasmUrl(): string {
    return chrome.runtime.getURL("wasm/hoverbar_core.wasm");
  }

  async loadSettings(): Promise<Partial<Settings>> {
    let syncSettings: Partial<Settings> | null = null;
    let syncTs = 0;
    let localSettings: Partial<Settings> | null = null;
    let localTs = 0;

    try {
      const s = await chrome.storage.sync.get([SETTINGS_KEY, SETTINGS_META_KEY]);
      if (s[SETTINGS_KEY] && typeof s[SETTINGS_KEY] === "object") {
        syncSettings = s[SETTINGS_KEY] as Partial<Settings>;
        syncTs = typeof s[SETTINGS_META_KEY] === "number" ? s[SETTINGS_META_KEY] : 0;
      }
    } catch {
      // Sync may be disabled by enterprise policy
    }

    try {
      const l = await chrome.storage.local.get([SETTINGS_KEY, SETTINGS_META_KEY]);
      if (l[SETTINGS_KEY] && typeof l[SETTINGS_KEY] === "object") {
        localSettings = l[SETTINGS_KEY] as Partial<Settings>;
        localTs = typeof l[SETTINGS_META_KEY] === "number" ? l[SETTINGS_META_KEY] : 0;
      }
    } catch {
      // Ignore
    }

    // Always prefer the newer saved snapshot so local-only saves aren't reverted by stale sync
    if (localSettings && syncSettings) {
      return localTs >= syncTs ? localSettings : syncSettings;
    }
    return localSettings ?? syncSettings ?? {};
  }

  async saveSettings(settings: Settings): Promise<void> {
    const savedAt = Date.now();
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings, [SETTINGS_META_KEY]: savedAt });
    try {
      await chrome.storage.sync.set({ [SETTINGS_KEY]: settings, [SETTINGS_META_KEY]: savedAt });
    } catch {
      // Quota or offline sync error; local timestamp guarantees local stays authoritative
    }
  }

  async loadUndoSnapshots(): Promise<UndoSnapshot[]> {
    try {
      const data = await chrome.storage.session.get(UNDO_SESSION_KEY);
      const raw = data[UNDO_SESSION_KEY];
      return Array.isArray(raw) ? (raw as UndoSnapshot[]) : [];
    } catch {
      return [];
    }
  }

  async saveUndoSnapshots(snapshots: UndoSnapshot[]): Promise<void> {
    try {
      await chrome.storage.session.set({ [UNDO_SESSION_KEY]: snapshots });
    } catch {
      // Ignore session quota errors
    }
  }

  async loadFrecency(): Promise<Record<string, FrecencyRecord>> {
    try {
      const data = await chrome.storage.local.get(FRECENCY_LOCAL_KEY);
      const raw = data[FRECENCY_LOCAL_KEY];
      return raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, FrecencyRecord>)
        : {};
    } catch {
      return {};
    }
  }

  async saveFrecency(records: Record<string, FrecencyRecord>): Promise<void> {
    try {
      await chrome.storage.local.set({ [FRECENCY_LOCAL_KEY]: records });
    } catch {
      // Ignore local quota errors
    }
  }

  async getTabZoom(tabId: number): Promise<number> {
    try {
      const zoom = await chrome.tabs.getZoom(tabId);
      return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
    } catch {
      return 1;
    }
  }

  async openUrl(url: string, disposition: OpenDisposition, tabId?: number): Promise<void> {
    if (!isSafeHttpUrl(url)) {
      throw new Error("Only http:// and https:// URLs can be opened");
    }
    switch (disposition) {
      case "current": {
        let targetTabId = tabId;
        if (typeof targetTabId !== "number") {
          const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
          targetTabId = active?.id;
        }
        if (typeof targetTabId === "number") {
          await chrome.tabs.update(targetTabId, { url });
        } else {
          await chrome.tabs.create({ url, active: true });
        }
        break;
      }
      case "background":
        await chrome.tabs.create({ url, active: false });
        break;
      case "foreground":
        await chrome.tabs.create({ url, active: true });
        break;
      case "window":
        await chrome.windows.create({ url });
        break;
      case "incognito":
        try {
          await chrome.windows.create({ url, incognito: true });
        } catch {
          // NEVER silently downgrade incognito to a normal window (privacy protection!)
          throw new Error(
            "Enable 'Allow in Incognito' for Hover Bar in chrome://extensions to open incognito windows.",
          );
        }
        break;
    }
  }

  async openUrls(urls: string[], inNewWindow = false): Promise<OpenUrlsResult> {
    const valid = urls.filter(isSafeHttpUrl);
    const truncated = valid.length > MAX_OPEN_ALL_TABS;
    const safeUrls = valid.slice(0, MAX_OPEN_ALL_TABS);
    if (safeUrls.length === 0) return { openedCount: 0, truncated: false };
    if (inNewWindow) {
      await chrome.windows.create({ url: safeUrls });
      return { openedCount: safeUrls.length, truncated };
    }
    for (const url of safeUrls) {
      await chrome.tabs.create({ url, active: false });
    }
    return { openedCount: safeUrls.length, truncated };
  }

  async openActionPopupFallback(): Promise<void> {
    try {
      if (typeof chrome.action.openPopup === "function") {
        await chrome.action.openPopup();
      }
    } catch {
      // Ignore if Chrome disallows openPopup in current window state
    }
  }

  async injectIntoOpenTabs(): Promise<void> {
    const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
    await Promise.allSettled(
      tabs
        .filter((t): t is chrome.tabs.Tab & { id: number } => typeof t.id === "number")
        .map((t) =>
          chrome.scripting.executeScript({
            target: { tabId: t.id },
            files: ["content.js"],
          }),
        ),
    );
  }

  async broadcastToTabs(message: unknown): Promise<void> {
    const welcomeUrl = chrome.runtime.getURL("welcome.html");
    const optionsUrl = chrome.runtime.getURL("options.html");
    const tabs = await chrome.tabs.query({
      url: ["http://*/*", "https://*/*", welcomeUrl, optionsUrl],
    });
    await Promise.allSettled(
      tabs
        .filter((t): t is chrome.tabs.Tab & { id: number } => typeof t.id === "number")
        .map((t) => chrome.tabs.sendMessage(t.id, message)),
    );
  }

  async sendToTab(tabId: number, message: unknown): Promise<boolean> {
    try {
      await chrome.tabs.sendMessage(tabId, message);
      return true;
    } catch {
      return false;
    }
  }

  async queryTabResponse<T>(tabId: number, message: unknown): Promise<T | null> {
    try {
      const res = (await chrome.tabs.sendMessage(tabId, message)) as T | undefined;
      return res ?? null;
    } catch {
      return null;
    }
  }

  async getBrowserTheme(): Promise<BrowserThemeColors | null> {
    const api = getRuntimeThemeApi();
    if (!api || typeof api.getCurrent !== "function") return null;
    try {
      const raw = await api.getCurrent();
      return extractThemeColors(raw);
    } catch {
      return null;
    }
  }

  subscribeBrowserTheme(onChange: (theme: BrowserThemeColors | null) => void): () => void {
    const api = getRuntimeThemeApi();
    if (!api?.onUpdated?.addListener) return () => {};
    const listener = (updateInfo: { theme?: unknown }) => {
      onChange(extractThemeColors(updateInfo?.theme));
    };
    try {
      api.onUpdated.addListener(listener);
      return () => {
        try {
          api.onUpdated?.removeListener?.(listener);
        } catch {
          // Ignore teardown errors
        }
      };
    } catch {
      return () => {};
    }
  }
}

interface RuntimeThemeApi {
  getCurrent?: () => Promise<unknown>;
  onUpdated?: {
    addListener?: (cb: (info: { theme?: unknown }) => void) => void;
    removeListener?: (cb: (info: { theme?: unknown }) => void) => void;
  };
}

function getRuntimeThemeApi(): RuntimeThemeApi | null {
  const g = globalThis as unknown as {
    browser?: { theme?: RuntimeThemeApi };
    chrome?: { theme?: RuntimeThemeApi };
  };
  return g.browser?.theme ?? g.chrome?.theme ?? null;
}

function extractThemeColors(raw: unknown): BrowserThemeColors | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { colors?: Record<string, unknown> };
  const colors = obj.colors;
  if (!colors || typeof colors !== "object") return null;

  const toolbar = normalizeThemeColor(colors.toolbar);
  const frame = normalizeThemeColor(colors.frame);
  const bookmarkText =
    normalizeThemeColor(colors.bookmark_text) ?? normalizeThemeColor(colors.toolbar_text);
  const popup = normalizeThemeColor(colors.popup);
  const popupText = normalizeThemeColor(colors.popup_text);
  const accent =
    normalizeThemeColor(colors.icons_attention) ?? normalizeThemeColor(colors.tab_line);

  if (!toolbar && !frame) return null;
  return {
    ...(toolbar ? { toolbar } : {}),
    ...(frame ? { frame } : {}),
    ...(bookmarkText ? { bookmarkText } : {}),
    ...(popup ? { popup } : {}),
    ...(popupText ? { popupText } : {}),
    ...(accent ? { accent } : {}),
  };
}
