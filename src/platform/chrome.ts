import {
  isSafeExtensionIconUrl,
  isSafeHttpUrl,
  isValidExtensionId,
  MAX_OPEN_ALL_TABS,
  NATIVE_BRIDGE_HOST_NAME,
  NATIVE_BRIDGE_TIMEOUT_MS,
  normalizeThemeColor,
} from "../shared/defaults";
import type { ParsedShortcutChord } from "../shared/shortcuts";
import type {
  BookmarkClipboardEntry,
  BrowserThemeColors,
  CustomStylePreset,
  ExtensionPowerState,
  ExtensionProfileUndoRecord,
  FrecencyRecord,
  NativeBridgeDisplayServer,
  NativeBridgePingResult,
  OpenDisposition,
  Settings,
  UndoSnapshot,
} from "../shared/types";
import type {
  NativeBridgeTriggerResult,
  OpenUrlsResult,
  PlatformAdapter,
  RawBookmarkNode,
  RawInstalledExtension,
} from "./adapter";

const SETTINGS_KEY = "hoverbar_settings_v1";
const SETTINGS_META_KEY = "hoverbar_settings_saved_at_v1";
const UNDO_SESSION_KEY = "hoverbar_undo_snapshots_v1";
const BOOKMARK_CLIPBOARD_SESSION_KEY = "hoverbar_bookmark_clipboard_v1";
const FRECENCY_LOCAL_KEY = "hoverbar_frecency_v1";
export const EXT_POWER_LOCAL_KEY = "hoverbar_ext_power_v1";
export const CUSTOM_PRESETS_LOCAL_KEY = "hoverbar_custom_presets_v1";
const EXT_PROFILE_UNDO_SESSION_KEY = "hoverbar_ext_profile_undo_v1";
const MAX_FAVICON_CACHE = 256;
const BOOKMARK_FOLDER_ID_RE = /^[0-9A-Za-z_-]{1,64}$/;

/**
 * Resolves Chrome's Bookmarks Bar folder ID across Chrome 134+ Account Bookmarks (`folderType`),
 * standard Chrome IDs (`"1"`), non-English locales, and Edge ("Favorites bar").
 */
export function resolveDefaultBookmarksBarId(tree: RawBookmarkNode[]): string {
  const root = tree[0];
  if (!root?.children?.length) return "1";
  const byFolderType = root.children.find((c) => c.folderType === "bookmarks-bar");
  if (byFolderType) return byFolderType.id;
  const byId = root.children.find((c) => c.id === "1");
  if (byId) return byId.id;
  const byTitle = root.children.find((c) => /bookmark.*bar|favorites?\s*bar/i.test(c.title));
  if (byTitle) return byTitle.id;
  return root.children[0]?.id ?? "1";
}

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
    return resolveDefaultBookmarksBarId(tree);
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
      if (!chrome.storage.session) return [];
      const data = await chrome.storage.session.get(UNDO_SESSION_KEY);
      const raw = data[UNDO_SESSION_KEY];
      return Array.isArray(raw) ? (raw as UndoSnapshot[]) : [];
    } catch {
      return [];
    }
  }

  async saveUndoSnapshots(snapshots: UndoSnapshot[]): Promise<boolean> {
    try {
      if (!chrome.storage.session) return false;
      await chrome.storage.session.set({ [UNDO_SESSION_KEY]: snapshots });
      return true;
    } catch {
      return false;
    }
  }

  async loadBookmarkClipboard(): Promise<BookmarkClipboardEntry | null> {
    try {
      if (!chrome.storage.session) return null;
      const data = await chrome.storage.session.get(BOOKMARK_CLIPBOARD_SESSION_KEY);
      const raw = data[BOOKMARK_CLIPBOARD_SESSION_KEY];
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      return raw as BookmarkClipboardEntry;
    } catch {
      return null;
    }
  }

  async saveBookmarkClipboard(entry: BookmarkClipboardEntry | null): Promise<void> {
    try {
      if (!chrome.storage.session) return;
      if (entry === null) {
        await chrome.storage.session.remove(BOOKMARK_CLIPBOARD_SESSION_KEY);
      } else {
        await chrome.storage.session.set({ [BOOKMARK_CLIPBOARD_SESSION_KEY]: entry });
      }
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

  private async createIncognitoWindow(url: string | string[]): Promise<void> {
    try {
      await chrome.windows.create({ url, incognito: true });
    } catch (err) {
      // NEVER silently downgrade incognito to a normal window (privacy protection!)
      const msg = err instanceof Error ? err.message : String(err);
      if (/policy|disabled|unavailable|not available/i.test(msg)) {
        throw new Error("INCOGNITO_POLICY_DISABLED: Incognito mode is disabled by browser policy.");
      }
      let allowed = false;
      try {
        if (typeof chrome.extension?.isAllowedIncognitoAccess === "function") {
          allowed = await chrome.extension.isAllowedIncognitoAccess();
        }
      } catch {
        allowed = false;
      }
      if (!allowed) {
        throw new Error(
          "INCOGNITO_NOT_ALLOWED: Enable 'Allow in Incognito' for Hover Bar to open private windows.",
        );
      }
      throw new Error("INCOGNITO_FAILED: Could not open Incognito window.");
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
        await this.createIncognitoWindow(url);
        break;
    }
  }

  async openUrls(urls: string[], inNewWindow = false, incognito = false): Promise<OpenUrlsResult> {
    const valid = urls.filter(isSafeHttpUrl);
    const truncated = valid.length > MAX_OPEN_ALL_TABS;
    const safeUrls = valid.slice(0, MAX_OPEN_ALL_TABS);
    if (safeUrls.length === 0) return { openedCount: 0, truncated: false };
    if (incognito) {
      await this.createIncognitoWindow(safeUrls);
      return { openedCount: safeUrls.length, truncated };
    }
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

  async hasManagementPermission(): Promise<boolean> {
    if (typeof chrome.management?.getAll !== "function") return false;
    try {
      if (typeof chrome.permissions?.contains === "function") {
        return await chrome.permissions.contains({ permissions: ["management"] });
      }
      return true;
    } catch {
      return false;
    }
  }

  async getInstalledExtensions(): Promise<RawInstalledExtension[]> {
    if (typeof chrome.management?.getAll !== "function") return [];
    if (!(await this.hasManagementPermission())) return [];
    try {
      const list = await chrome.management.getAll();
      if (!Array.isArray(list)) return [];
      const out: RawInstalledExtension[] = [];
      for (const raw of list) {
        try {
          if (!raw || typeof raw.id !== "string" || !raw.id) continue;
          out.push(toRawInstalledExtension(raw));
        } catch {
          // Skip malformed or unusual extension entries so one item never wipes the list
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  async getInstalledExtension(id: string): Promise<RawInstalledExtension | null> {
    if (typeof chrome.management?.get !== "function") return null;
    if (!(await this.hasManagementPermission()) || !isValidExtensionId(id, "chrome")) return null;
    try {
      const info = await chrome.management.get(id);
      if (!info || typeof info.id !== "string" || !info.id) return null;
      return toRawInstalledExtension(info);
    } catch {
      return null;
    }
  }

  async setExtensionEnabled(id: string, enabled: boolean): Promise<void> {
    if (
      typeof chrome.management?.setEnabled !== "function" ||
      !(await this.hasManagementPermission())
    ) {
      throw new Error("Management permission not granted");
    }
    if (!isValidExtensionId(id, "chrome")) {
      throw new Error("Invalid extension ID");
    }
    await chrome.management.setEnabled(id, enabled);
  }

  async uninstallExtension(id: string): Promise<{ uninstalled: boolean; canceled?: boolean }> {
    if (
      typeof chrome.management?.uninstall !== "function" ||
      !(await this.hasManagementPermission())
    ) {
      throw new Error("Management permission not granted");
    }
    if (!isValidExtensionId(id, "chrome")) {
      throw new Error("Invalid extension ID");
    }
    try {
      await chrome.management.uninstall(id, { showConfirmDialog: true });
      return { uninstalled: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(msg)) {
        return { uninstalled: false, canceled: true };
      }
      throw err;
    }
  }

  private offscreenCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private offscreenCreating: Promise<boolean> | null = null;
  private offscreenInFlight = 0;

  private async ensureOffscreenDocument(): Promise<boolean> {
    try {
      if (!chrome.offscreen?.createDocument) return false;
      if (typeof chrome.permissions?.contains === "function") {
        const hasOffscreen = await chrome.permissions.contains({ permissions: ["offscreen"] });
        if (!hasOffscreen) return false;
      }
      const offscreenUrl = chrome.runtime.getURL("offscreen.html");
      const getContexts = (
        chrome.runtime as unknown as {
          getContexts?: (filter: {
            contextTypes?: string[];
            documentUrls?: string[];
          }) => Promise<unknown[]>;
        }
      ).getContexts;
      if (typeof getContexts === "function") {
        const existing = await getContexts({
          contextTypes: ["OFFSCREEN_DOCUMENT"],
          documentUrls: [offscreenUrl],
        });
        if (existing.length > 0) return true;
      }
      if (!this.offscreenCreating) {
        this.offscreenCreating = chrome.offscreen
          .createDocument({
            url: "offscreen.html",
            reasons: ["DOM_SCRAPING"],
            justification:
              "Rasterize installed extension icons to PNG bytes for strict-CSP canvas rendering.",
          })
          .then(() => true)
          .catch(() => false)
          .finally(() => {
            this.offscreenCreating = null;
          });
      }
      return await this.offscreenCreating;
    } catch {
      return false;
    }
  }

  private cancelOffscreenClose(): void {
    if (this.offscreenCloseTimer !== null) {
      clearTimeout(this.offscreenCloseTimer);
      this.offscreenCloseTimer = null;
    }
  }

  private scheduleOffscreenClose(): void {
    if (this.offscreenInFlight > 0) return;
    this.cancelOffscreenClose();
    this.offscreenCloseTimer = setTimeout(() => {
      this.offscreenCloseTimer = null;
      if (this.offscreenInFlight > 0) return;
      try {
        void chrome.offscreen?.closeDocument?.().catch(() => {});
      } catch {
        // Ignore already-closed errors
      }
    }, 2000);
  }

  async rasterizeExtensionIcons(
    items: Array<{ id: string; url: string }>,
  ): Promise<Record<string, string>> {
    const valid = items.filter((it) => isSafeExtensionIconUrl(it.url, it.id)).slice(0, 96);
    if (valid.length === 0) return Object.create(null);
    this.cancelOffscreenClose();
    this.offscreenInFlight += 1;
    try {
      const ready = await this.ensureOffscreenDocument();
      if (!ready) return Object.create(null);
      const res = (await chrome.runtime.sendMessage({
        target: "offscreen",
        type: "RASTERIZE_EXTENSION_ICONS",
        items: valid,
      })) as { ok?: boolean; icons?: Record<string, string> } | undefined;
      const out: Record<string, string> = Object.create(null);
      if (res?.ok && res.icons && typeof res.icons === "object") {
        for (const [id, b64] of Object.entries(res.icons)) {
          if (isValidExtensionId(id, "chrome") && typeof b64 === "string" && b64.length <= 32_768) {
            out[id] = b64;
          }
        }
      }
      return out;
    } catch {
      return Object.create(null);
    } finally {
      this.offscreenInFlight = Math.max(0, this.offscreenInFlight - 1);
      if (this.offscreenInFlight === 0) {
        this.scheduleOffscreenClose();
      }
    }
  }

  async openExtensionOptions(url: string): Promise<void> {
    if (typeof url !== "string" || !url.startsWith("chrome-extension://")) {
      throw new Error("Invalid extension options URL");
    }
    await chrome.tabs.create({ url, active: true });
  }

  async openExtensionDetails(id: string): Promise<void> {
    if (!isValidExtensionId(id, "chrome")) {
      throw new Error("Invalid extension ID");
    }
    await chrome.tabs.create({ url: `chrome://extensions/?id=${id}`, active: true });
  }

  async openSelfExtensionDetails(): Promise<void> {
    const selfId = chrome.runtime.id;
    if (!isValidExtensionId(selfId, "chrome")) {
      await chrome.tabs.create({ url: "chrome://extensions", active: true });
      return;
    }
    await chrome.tabs.create({ url: `chrome://extensions/?id=${selfId}`, active: true });
  }

  async openExtensionsPage(tab: "extensions" | "shortcuts" = "extensions"): Promise<void> {
    const url = tab === "shortcuts" ? "chrome://extensions/shortcuts" : "chrome://extensions";
    await chrome.tabs.create({ url, active: true });
  }

  async openBookmarkManager(folderId?: string): Promise<void> {
    const cleanId =
      typeof folderId === "string" && BOOKMARK_FOLDER_ID_RE.test(folderId.trim())
        ? folderId.trim()
        : "";
    const url = cleanId
      ? `chrome://bookmarks/?id=${encodeURIComponent(cleanId)}`
      : "chrome://bookmarks";
    await chrome.tabs.create({ url, active: true });
  }

  async loadExtensionPowerState(): Promise<Partial<ExtensionPowerState>> {
    try {
      const data = await chrome.storage.local.get(EXT_POWER_LOCAL_KEY);
      const raw = data[EXT_POWER_LOCAL_KEY];
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        return raw as Partial<ExtensionPowerState>;
      }
    } catch {
      // Ignore storage read failures
    }
    return {};
  }

  async saveExtensionPowerState(state: ExtensionPowerState): Promise<void> {
    await chrome.storage.local.set({ [EXT_POWER_LOCAL_KEY]: state });
  }

  async loadCustomPresets(): Promise<CustomStylePreset[]> {
    try {
      const data = await chrome.storage.local.get(CUSTOM_PRESETS_LOCAL_KEY);
      const raw = data[CUSTOM_PRESETS_LOCAL_KEY];
      return Array.isArray(raw) ? (raw as CustomStylePreset[]) : [];
    } catch {
      return [];
    }
  }

  async saveCustomPresets(presets: CustomStylePreset[]): Promise<void> {
    await chrome.storage.local.set({ [CUSTOM_PRESETS_LOCAL_KEY]: presets });
  }

  async loadExtensionProfileUndoRecords(): Promise<ExtensionProfileUndoRecord[]> {
    try {
      if (!chrome.storage.session) return [];
      const data = await chrome.storage.session.get(EXT_PROFILE_UNDO_SESSION_KEY);
      const raw = data[EXT_PROFILE_UNDO_SESSION_KEY];
      return Array.isArray(raw) ? (raw as ExtensionProfileUndoRecord[]) : [];
    } catch {
      return [];
    }
  }

  async saveExtensionProfileUndoRecords(records: ExtensionProfileUndoRecord[]): Promise<void> {
    try {
      if (!chrome.storage.session) return;
      await chrome.storage.session.set({ [EXT_PROFILE_UNDO_SESSION_KEY]: records });
    } catch {
      // Ignore session write failures
    }
  }

  async getOwnCommandShortcuts(): Promise<string[]> {
    try {
      if (!chrome.commands?.getAll) return [];
      const commands = await chrome.commands.getAll();
      const out: string[] = [];
      for (const cmd of commands) {
        if (typeof cmd.shortcut === "string" && cmd.shortcut.trim().length > 0) {
          out.push(cmd.shortcut.trim());
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  async hasNativeMessagingPermission(): Promise<boolean> {
    try {
      if (!chrome.permissions?.contains) return false;
      return await chrome.permissions.contains({ permissions: ["nativeMessaging"] });
    } catch {
      return false;
    }
  }

  private async sendNativeBridgeRaw(
    payload: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<{ ok: true; response: Record<string, unknown> } | { ok: false; error: string }> {
    const granted = await this.hasNativeMessagingPermission();
    if (!granted || typeof chrome.runtime?.sendNativeMessage !== "function") {
      return { ok: false, error: "Optional nativeMessaging permission is not granted." };
    }
    return await new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({ ok: false, error: "Native bridge timed out." });
      }, timeoutMs);

      try {
        chrome.runtime.sendNativeMessage(NATIVE_BRIDGE_HOST_NAME, payload, (resp: unknown) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const lastErr = chrome.runtime.lastError;
          if (lastErr) {
            resolve({ ok: false, error: lastErr.message || "Native bridge host not found." });
            return;
          }
          if (!resp || typeof resp !== "object" || Array.isArray(resp)) {
            resolve({ ok: false, error: "Invalid response from native bridge host." });
            return;
          }
          resolve({ ok: true, response: resp as Record<string, unknown> });
        });
      } catch (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  async pingNativeBridge(timeoutMs = NATIVE_BRIDGE_TIMEOUT_MS): Promise<NativeBridgePingResult> {
    const granted = await this.hasNativeMessagingPermission();
    if (!granted) {
      return {
        connected: false,
        permissionGranted: false,
        errorCode: "PERMISSION_DENIED",
        error: "Optional nativeMessaging permission is not granted.",
      };
    }
    const started = Date.now();
    const raw = await this.sendNativeBridgeRaw({ op: "ping" }, timeoutMs);
    const latencyMs = Math.max(1, Date.now() - started);
    if (!raw.ok) {
      return {
        connected: false,
        permissionGranted: true,
        latencyMs,
        errorCode: raw.error.toLowerCase().includes("timed out") ? "TIMEOUT" : "HOST_NOT_FOUND",
        error: raw.error,
      };
    }
    const resp = raw.response;
    const ok = resp.ok === true;
    const platform =
      resp.platform === "windows" || resp.platform === "macos" || resp.platform === "linux"
        ? resp.platform
        : undefined;
    const displayServer =
      resp.displayServer === "win32" ||
      resp.displayServer === "cocoa" ||
      resp.displayServer === "x11" ||
      resp.displayServer === "wayland" ||
      resp.displayServer === "headless"
        ? (resp.displayServer as NativeBridgeDisplayServer)
        : undefined;
    const errorCode = typeof resp.errorCode === "string" ? resp.errorCode : undefined;
    return {
      connected: ok,
      permissionGranted: true,
      hostVersion: typeof resp.version === "string" ? resp.version : undefined,
      platform,
      displayServer,
      accessibilityGranted:
        typeof resp.accessibilityGranted === "boolean" ? resp.accessibilityGranted : undefined,
      latencyMs,
      errorCode,
      error: ok ? undefined : errorCode || "Bridge ping failed.",
    };
  }

  async triggerExtensionShortcut(
    chord: ParsedShortcutChord,
    timeoutMs = NATIVE_BRIDGE_TIMEOUT_MS,
  ): Promise<NativeBridgeTriggerResult> {
    const raw = await this.sendNativeBridgeRaw(
      { op: "trigger_shortcut", shortcut: chord.canonical },
      timeoutMs,
    );
    if (!raw.ok) {
      const lower = raw.error.toLowerCase();
      return {
        ok: false,
        errorCode: lower.includes("timed out")
          ? "TIMEOUT"
          : lower.includes("permission")
            ? "PERMISSION_DENIED"
            : "HOST_NOT_FOUND",
        error: raw.error,
      };
    }
    const resp = raw.response;
    if (resp.ok === true) {
      return { ok: true };
    }
    const errorCode = typeof resp.errorCode === "string" ? resp.errorCode : "DISPATCH_FAILED";
    return {
      ok: false,
      errorCode,
      error: errorCode,
    };
  }

  async openExtensionPopupViaBridge(
    extensionName: string,
    shortName?: string,
    timeoutMs = NATIVE_BRIDGE_TIMEOUT_MS,
  ): Promise<NativeBridgeTriggerResult> {
    const cleanName = Array.from(extensionName.trim()).slice(0, 128).join("").trim();
    const cleanShort = shortName
      ? Array.from(shortName.trim()).slice(0, 128).join("").trim()
      : undefined;
    const payload: Record<string, unknown> = {
      op: "open_extension_popup",
      extensionName: cleanName,
    };
    if (cleanShort && cleanShort.length > 0 && cleanShort !== cleanName) {
      payload.shortName = cleanShort;
    }

    const raw = await this.sendNativeBridgeRaw(payload, timeoutMs);
    if (!raw.ok) {
      const lower = raw.error.toLowerCase();
      return {
        ok: false,
        errorCode: lower.includes("timed out")
          ? "TIMEOUT"
          : lower.includes("permission")
            ? "PERMISSION_DENIED"
            : "HOST_NOT_FOUND",
        error: raw.error,
      };
    }
    const resp = raw.response;
    if (resp.ok === true) {
      return { ok: true };
    }
    const errorCode = typeof resp.errorCode === "string" ? resp.errorCode : "DISPATCH_FAILED";
    return {
      ok: false,
      errorCode,
      error: errorCode,
    };
  }
}

function pickBestExtensionIconUrl(
  id: string,
  icons?: chrome.management.IconInfo[],
): string | undefined {
  if (!Array.isArray(icons) || icons.length === 0) return undefined;
  // Pick the closest icon >= 32px (preferring 48px), falling back to the largest declared icon.
  // Never synthesize /128/0 (which Chrome turns into a generic puzzle fallback when 128 isn't declared).
  const valid = icons
    .filter((ic) => ic && typeof ic.size === "number" && isSafeExtensionIconUrl(ic.url, id))
    .sort((a, b) => a.size - b.size);
  if (valid.length === 0) return undefined;
  const preferred = valid.find((ic) => ic.size >= 48) ?? valid.find((ic) => ic.size >= 32);
  return (preferred ?? valid[valid.length - 1])?.url;
}

function toRawInstalledExtension(
  raw: chrome.management.ExtensionInfo & { versionName?: string; mayEnable?: boolean },
): RawInstalledExtension {
  const name = typeof raw.name === "string" ? raw.name : "";
  const shortName = typeof raw.shortName === "string" && raw.shortName ? raw.shortName : name;
  return {
    id: raw.id,
    name,
    shortName,
    description: typeof raw.description === "string" ? raw.description : "",
    version:
      (typeof raw.versionName === "string" && raw.versionName) ||
      (typeof raw.version === "string" && raw.version) ||
      "",
    enabled: Boolean(raw.enabled),
    mayDisable: Boolean(raw.mayDisable),
    mayEnable: raw.mayEnable !== false,
    type: raw.type,
    optionsUrl: typeof raw.optionsUrl === "string" && raw.optionsUrl ? raw.optionsUrl : undefined,
    homepageUrl:
      typeof raw.homepageUrl === "string" && raw.homepageUrl ? raw.homepageUrl : undefined,
    iconUrl: pickBestExtensionIconUrl(raw.id, raw.icons),
  };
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
