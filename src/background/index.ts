// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

import type { RawBookmarkNode } from "../platform/adapter";
import { ChromePlatformAdapter, EXT_POWER_LOCAL_KEY } from "../platform/chrome";
import {
  extractHostname,
  firstGrapheme,
  isSafeExtensionOptionsUrl,
  isSafeHttpUrl,
  isValidExtensionId,
  MAX_BOOKMARK_ALL_TABS,
  MAX_CLIPBOARD_BYTES,
  MAX_CLIPBOARD_DEPTH,
  MAX_CLIPBOARD_NODES,
  MAX_CUSTOM_PRESETS,
  normalizeHostnameInput,
  resolveSiteRule,
  sanitizeCustomPreset,
  sanitizeCustomPresets,
  sanitizeSettings,
} from "../shared/defaults";
import type {
  BgPushEvent,
  BgRequest,
  BookmarkClipboardEntry,
  BookmarkClipboardSummary,
  BookmarkNode,
  CustomStylePreset,
  ExtensionsStatePayload,
  FolderSortMode,
  FolderSummary,
  ForceSyncBookmarksResult,
  FrecencyRecord,
  InitStatePayload,
  InstalledExtensionInfo,
  OpenDisposition,
  PasteBookmarkResult,
  SearchResultItem,
  Settings,
  SettingsWithZoom,
  SiteRuleMode,
  UndoBookmarkNode,
  UndoSnapshot,
} from "../shared/types";
import { HoverBarWasmEngine, type IndexableBookmark } from "../shared/wasm-client";
import { ExtensionPowerController } from "./extension-power";

const adapter = new ChromePlatformAdapter();
const wasm = new HoverBarWasmEngine();
const swEpoch = crypto.randomUUID();
let extStateRevision = 0;
const extPower = new ExtensionPowerController({
  adapter,
  getSelfId: () => chrome.runtime.id,
  getSettings: () => getSettings(),
  onStateChanged: (permissionGranted) => {
    scheduleExtensionsBroadcast(permissionGranted);
  },
});

const PROTECTED_ROOT_IDS = new Set(["0", "1", "2", "3"]);
const ALLOWED_DISPOSITIONS = new Set<OpenDisposition>([
  "current",
  "background",
  "foreground",
  "window",
  "incognito",
]);
const ALLOWED_SITE_MODES = new Set<SiteRuleMode>([
  "default",
  "pinned",
  "modifier-only",
  "disabled",
]);
const ALLOWED_SORT_MODES = new Set<FolderSortMode>(["folders-first-az", "az"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_UNDO_SNAPSHOTS = 10;
const UNDO_TTL_MS = 20_000;
const IMPORT_FAILSAFE_MS = 60_000;
const MAX_FRECENCY_ENTRIES = 500;
const FRECENCY_HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;
const FRECENCY_MIN_DECAYED = 0.05;
const FRECENCY_CLICK_COOLDOWN_MS = 3_000;
const MAX_FRECENCY_BOOST = 120;

let initPromise: Promise<void> | null = null;
let cachedSettings: Settings | null = null;
let cachedTree: RawBookmarkNode[] | null = null;
let rebuildPromise: Promise<RawBookmarkNode[]> | null = null;
let rebuildGeneration = 0;
let indexDirty = true;
let hasIndexed = false;
let bookmarkRevision = Date.now();
let cachedTreeRevision = bookmarkRevision;
let lastSyncedAt = Date.now();
let isImporting = false;
let importFailsafeTimer: ReturnType<typeof setTimeout> | null = null;
let mutatingBatchDepth = 0;

function isProtectedBookmarkNode(id: string, node?: RawBookmarkNode | null): boolean {
  return PROTECTED_ROOT_IDS.has(id) || node?.parentId === "0" || Boolean(node?.folderType);
}

const lastTabNormUrl = new Map<number, string>();

interface FlatBookmarkMeta {
  id: string;
  parentId: string;
  title: string;
  rawTitle: string;
  url: string;
  folderPath: string;
  hue: number;
  monogram: string;
}

const flatById = new Map<string, FlatBookmarkMeta>();
const flatByNormUrl = new Map<string, FlatBookmarkMeta>();
const folderSummaries = new Map<string, FolderSummary>();
const frecencyMap = new Map<string, FrecencyRecord>();
let frecencyFlushTimer: ReturnType<typeof setTimeout> | null = null;

function getMonogram(url: string, title: string): string {
  const host = extractHostname(url).replace(/^www\./, "");
  if (host) return firstGrapheme(host);
  return firstGrapheme(title);
}

function decayedWeight(rec: FrecencyRecord, now: number): number {
  if (!Number.isFinite(rec.s) || rec.s <= 0) return 0;
  const ageMs = Math.max(0, now - rec.t);
  return rec.s * 0.5 ** (ageMs / FRECENCY_HALF_LIFE_MS);
}

function computeFrecencyBoost(rec: FrecencyRecord | undefined, now = Date.now()): number {
  if (!rec) return 0;
  const decayed = decayedWeight(rec, now);
  if (decayed < FRECENCY_MIN_DECAYED) return 0;
  return Math.min(MAX_FRECENCY_BOOST, Math.round(36 * Math.log2(1 + decayed)));
}

function loadSanitizedFrecency(raw: Record<string, FrecencyRecord>): void {
  frecencyMap.clear();
  const now = Date.now();
  const entries: Array<[string, FrecencyRecord, number]> = [];
  for (const [id, rec] of Object.entries(raw)) {
    if (!id || id.length > 64 || FORBIDDEN_KEYS.has(id) || !rec || typeof rec !== "object") {
      continue;
    }
    const s = typeof rec.s === "number" && Number.isFinite(rec.s) ? Math.min(1000, rec.s) : 0;
    const t =
      typeof rec.t === "number" && Number.isFinite(rec.t)
        ? Math.min(now + 60_000, Math.max(0, rec.t))
        : 0;
    if (s <= 0 || t <= 0) continue;
    const cleanRec: FrecencyRecord = { s, t };
    const w = decayedWeight(cleanRec, now);
    if (w >= FRECENCY_MIN_DECAYED) {
      entries.push([id, cleanRec, w]);
    }
  }
  if (entries.length > MAX_FRECENCY_ENTRIES) {
    entries.sort((a, b) => b[2] - a[2]);
    entries.length = MAX_FRECENCY_ENTRIES;
  }
  for (const [id, rec] of entries) {
    frecencyMap.set(id, rec);
  }
}

function scheduleFrecencyFlush(): void {
  if (frecencyFlushTimer !== null) clearTimeout(frecencyFlushTimer);
  frecencyFlushTimer = setTimeout(() => {
    frecencyFlushTimer = null;
    const plain: Record<string, FrecencyRecord> = {};
    for (const [id, rec] of frecencyMap) {
      plain[id] = rec;
    }
    void adapter.saveFrecency(plain);
  }, 1500);
}

function recordBookmarkClick(bookmarkId: string): void {
  const now = Date.now();
  const prev = frecencyMap.get(bookmarkId);
  if (prev && now - prev.t < FRECENCY_CLICK_COOLDOWN_MS) {
    return;
  }
  const base = prev ? decayedWeight(prev, now) : 0;
  const nextRec: FrecencyRecord = {
    s: Math.min(1000, base + 1),
    t: now,
  };
  frecencyMap.set(bookmarkId, nextRec);

  if (frecencyMap.size > MAX_FRECENCY_ENTRIES) {
    let lowestKey: string | null = null;
    let lowestWeight = Number.POSITIVE_INFINITY;
    for (const [id, rec] of frecencyMap) {
      if (id === bookmarkId) continue;
      const w = decayedWeight(rec, now);
      if (w < lowestWeight) {
        lowestWeight = w;
        lowestKey = id;
      }
    }
    if (lowestKey !== null) frecencyMap.delete(lowestKey);
  }

  wasm.setEntryBoost(bookmarkId, computeFrecencyBoost(nextRec, now));
  scheduleFrecencyFlush();
}

async function ensureReady(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await wasm.initFromUrl(adapter.getWasmUrl());
      const [rawSettings, rawFrecency] = await Promise.all([
        adapter.loadSettings(),
        adapter.loadFrecency(),
      ]);
      cachedSettings = sanitizeSettings(rawSettings);
      loadSanitizedFrecency(rawFrecency);
    })().catch((err) => {
      // Never poison initPromise permanently on transient failure
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

async function getSettings(): Promise<Settings> {
  await ensureReady();
  if (!cachedSettings) {
    cachedSettings = sanitizeSettings(await adapter.loadSettings());
  }
  return cachedSettings;
}

async function enrichNodeWithFavicons(raw: RawBookmarkNode, parentId = "0"): Promise<BookmarkNode> {
  const isSeparator = raw.type === "separator";
  const isFolder = !isSeparator && raw.url === undefined;
  const cachedMeta = flatById.get(raw.id);
  const host = raw.url ? extractHostname(raw.url) : "";
  const hue = cachedMeta?.hue ?? (host ? wasm.hostnameHue(host) : 215);
  const monogram = cachedMeta?.monogram ?? (raw.url ? getMonogram(raw.url, raw.title) : "");
  const faviconData = raw.url ? await adapter.getFaviconBase64(raw.url, 32) : undefined;

  let children: BookmarkNode[] | undefined;
  if (isFolder && raw.children) {
    children = await Promise.all(raw.children.map((c) => enrichNodeWithFavicons(c, raw.id)));
  }

  return {
    id: raw.id,
    parentId: raw.parentId ?? parentId,
    index: raw.index ?? 0,
    title: raw.title || (raw.url ? host || raw.url : "Untitled"),
    rawTitle: raw.title,
    url: raw.url,
    type: isSeparator ? "separator" : isFolder ? "folder" : "bookmark",
    faviconData,
    hue,
    monogram,
    children,
  };
}

function toUndoNode(raw: RawBookmarkNode): UndoBookmarkNode | null {
  let nodeCount = 0;
  let exceeded = false;

  const walk = (node: RawBookmarkNode, depth: number): UndoBookmarkNode | null => {
    if (depth > MAX_CLIPBOARD_DEPTH || nodeCount >= MAX_CLIPBOARD_NODES) {
      exceeded = true;
      return null;
    }
    nodeCount++;
    const isSeparator = node.type === "separator";
    const isFolder = !isSeparator && node.url === undefined;
    let children: UndoBookmarkNode[] | undefined;
    if (isFolder && node.children) {
      children = [];
      for (const child of node.children) {
        const built = walk(child, depth + 1);
        if (exceeded) return null;
        if (built) children.push(built);
      }
    }
    return {
      title: node.title, // Preserve exact raw title (including "" for untitled icon-only bookmarks!)
      url: node.url,
      type: isSeparator ? "separator" : isFolder ? "folder" : "bookmark",
      children,
    };
  };

  const built = walk(raw, 0);
  return exceeded ? null : built;
}

async function runSingleRebuild(): Promise<RawBookmarkNode[]> {
  const startGen = rebuildGeneration;
  const snapRev = bookmarkRevision;
  const settings = await getSettings();
  const tree = await adapter.getBookmarkTree();
  const nextById = new Map<string, FlatBookmarkMeta>();
  const nextByNormUrl = new Map<string, FlatBookmarkMeta>();
  const nextFolders = new Map<string, FolderSummary>();
  const indexable: IndexableBookmark[] = [];
  const now = Date.now();

  const walk = (nodes: RawBookmarkNode[], pathParts: string[]) => {
    for (const node of nodes) {
      if (node.type === "separator") continue;
      if (node.url) {
        const host = extractHostname(node.url);
        const hue = wasm.hostnameHue(host || node.title);
        const monogram = getMonogram(node.url, node.title);
        const folderPath = pathParts.join(" / ");
        const meta: FlatBookmarkMeta = {
          id: node.id,
          parentId: node.parentId ?? "0",
          title: node.title || host || node.url,
          rawTitle: node.title,
          url: node.url,
          folderPath,
          hue,
          monogram,
        };
        nextById.set(node.id, meta);
        const norm = wasm.normalizeUrl(node.url);
        if (norm && !nextByNormUrl.has(norm)) {
          nextByNormUrl.set(norm, meta);
        }
        const boost = settings.frecencyRanking
          ? computeFrecencyBoost(frecencyMap.get(meta.id), now)
          : 0;
        indexable.push({
          id: meta.id,
          title: meta.title,
          url: meta.url,
          folderPath,
          boost,
        });
      } else {
        const nextPath = node.title ? [...pathParts, node.title] : pathParts;
        if (node.id !== "0") {
          nextFolders.set(node.id, {
            id: node.id,
            title: node.title || "Bookmarks",
            path: nextPath.join(" / ") || "Bookmarks",
            childCount: node.children?.filter((c) => c.type !== "separator").length ?? 0,
          });
        }
        if (node.children) {
          walk(node.children, nextPath);
        }
      }
    }
  };

  walk(tree, []);

  // Prune dead bookmark IDs from frecencyMap so deleted bookmarks never occupy quota
  let pruned = false;
  for (const id of frecencyMap.keys()) {
    if (!nextById.has(id)) {
      frecencyMap.delete(id);
      pruned = true;
    }
  }
  if (pruned) scheduleFrecencyFlush();

  flatById.clear();
  for (const [k, v] of nextById) flatById.set(k, v);
  flatByNormUrl.clear();
  for (const [k, v] of nextByNormUrl) flatByNormUrl.set(k, v);
  folderSummaries.clear();
  for (const [k, v] of nextFolders) folderSummaries.set(k, v);

  wasm.indexBookmarks(indexable);
  cachedTree = tree;
  cachedTreeRevision = snapRev;
  lastSyncedAt = now;
  hasIndexed = true;
  // Only mark clean if no mutation arrived while awaiting getBookmarkTree()
  if (rebuildGeneration === startGen) {
    indexDirty = false;
  }
  return tree;
}

async function rebuildIndexIfNeeded(): Promise<RawBookmarkNode[]> {
  await ensureReady();
  let attempts = 0;
  while (attempts++ < 4) {
    if (!indexDirty && hasIndexed && cachedTree) {
      return cachedTree;
    }
    if (rebuildPromise) {
      await rebuildPromise;
      if (!indexDirty && hasIndexed && cachedTree) {
        return cachedTree;
      }
      continue;
    }
    rebuildPromise = runSingleRebuild().finally(() => {
      rebuildPromise = null;
    });
    const tree = await rebuildPromise;
    if (!indexDirty) {
      return tree;
    }
  }
  return cachedTree ?? [];
}

function toClipboardSummary(entry: BookmarkClipboardEntry | null): BookmarkClipboardSummary | null {
  if (!entry) return null;
  return {
    mode: entry.mode,
    sourceId: entry.sourceId,
    sourceParentId: entry.sourceParentId,
    nodeType: entry.nodeType,
    title: entry.title,
    nodeCount: entry.nodeCount,
    ...(entry.truncated ? { truncated: true } : {}),
    createdAt: entry.createdAt,
  };
}

function buildBoundedClipboardSnapshot(root: RawBookmarkNode): {
  snapshot: UndoBookmarkNode;
  nodeCount: number;
  skippedCount: number;
  truncated: boolean;
} {
  let nodeCount = 0;
  let skippedCount = 0;
  let truncated = false;

  const walk = (raw: RawBookmarkNode, depth: number): UndoBookmarkNode | null => {
    if (nodeCount >= MAX_CLIPBOARD_NODES) {
      truncated = true;
      return null;
    }
    if (depth > MAX_CLIPBOARD_DEPTH) {
      truncated = true;
      return null;
    }
    if (raw.type === "separator") return null;
    if (raw.url !== undefined) {
      if (!isSafeHttpUrl(raw.url)) {
        skippedCount++;
        return null;
      }
      nodeCount++;
      return {
        title: raw.title,
        url: raw.url,
        type: "bookmark",
      };
    }
    nodeCount++;
    const children: UndoBookmarkNode[] = [];
    if (raw.children) {
      for (const child of raw.children) {
        if (nodeCount >= MAX_CLIPBOARD_NODES) {
          truncated = true;
          break;
        }
        const built = walk(child, depth + 1);
        if (built) children.push(built);
      }
    }
    return {
      title: raw.title,
      type: "folder",
      children,
    };
  };

  const snapshot = walk(root, 0);
  if (!snapshot) {
    throw new Error("Only http:// and https:// bookmarks or folders can be copied");
  }
  return { snapshot, nodeCount, skippedCount, truncated };
}

async function cloneClipboardSubtree(
  node: UndoBookmarkNode,
  parentId: string,
  requestedIndex: number | undefined,
  state: { pastedCount: number; skippedCount: number },
  depth = 0,
): Promise<RawBookmarkNode | null> {
  if (depth > MAX_CLIPBOARD_DEPTH || state.pastedCount >= MAX_CLIPBOARD_NODES) {
    return null;
  }
  let clampedIndex = requestedIndex;
  if (typeof clampedIndex === "number") {
    try {
      const siblings = await adapter.getBookmarkChildren(parentId);
      clampedIndex = Math.max(0, Math.min(clampedIndex, siblings.length));
    } catch {
      clampedIndex = undefined;
    }
  }
  if (node.type === "folder") {
    const created = await adapter.createBookmark({
      parentId,
      index: clampedIndex,
      title: node.title,
    });
    state.pastedCount++;
    if (node.children) {
      for (let i = 0; i < node.children.length; i++) {
        if (state.pastedCount >= MAX_CLIPBOARD_NODES) break;
        const child = node.children[i];
        if (child) {
          await cloneClipboardSubtree(child, created.id, i, state, depth + 1);
        }
      }
    }
    return created;
  }
  if (node.url && isSafeHttpUrl(node.url)) {
    const created = await adapter.createBookmark({
      parentId,
      index: clampedIndex,
      title: node.title,
      url: node.url,
    });
    state.pastedCount++;
    return created;
  }
  state.skippedCount++;
  return null;
}

function broadcastToTabsAndExtensionViews(msg: BgPushEvent): void {
  void adapter.broadcastToTabs(msg);
  void chrome.runtime.sendMessage(msg).catch(() => {});
}

function broadcastBookmarkClipboard(entry: BookmarkClipboardEntry | null): void {
  const push: BgPushEvent = {
    type: "BOOKMARK_CLIPBOARD_UPDATED",
    clipboard: toClipboardSummary(entry),
  };
  broadcastToTabsAndExtensionViews(push);
}

function findNodeInTree(nodes: RawBookmarkNode[], id: string): RawBookmarkNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children) {
      const found = findNodeInTree(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

function containsNodeId(node: RawBookmarkNode, targetId: string): boolean {
  if (node.id === targetId) return true;
  if (!node.children) return false;
  for (const child of node.children) {
    if (containsNodeId(child, targetId)) return true;
  }
  return false;
}

function collectUrls(node: RawBookmarkNode, out: string[]): void {
  if (node.url) {
    out.push(node.url);
  }
  if (node.children) {
    for (const child of node.children) {
      collectUrls(child, out);
    }
  }
}

async function restoreSubtree(
  node: UndoBookmarkNode,
  parentId: string,
  requestedIndex?: number,
  state: { restoredCount: number } = { restoredCount: 0 },
  depth = 0,
): Promise<void> {
  if (depth > MAX_CLIPBOARD_DEPTH || state.restoredCount >= MAX_CLIPBOARD_NODES) {
    return;
  }
  let clampedIndex = requestedIndex;
  if (typeof clampedIndex === "number") {
    try {
      const siblings = await adapter.getBookmarkChildren(parentId);
      clampedIndex = Math.max(0, Math.min(clampedIndex, siblings.length));
    } catch {
      clampedIndex = undefined;
    }
  }

  if (node.type === "folder") {
    const created = await adapter.createBookmark({
      parentId,
      index: clampedIndex,
      title: node.title,
    });
    state.restoredCount++;
    if (node.children) {
      for (let i = 0; i < node.children.length; i++) {
        if (state.restoredCount >= MAX_CLIPBOARD_NODES) break;
        const child = node.children[i];
        if (child) {
          await restoreSubtree(child, created.id, i, state, depth + 1);
        }
      }
    }
  } else if (node.url && isSafeHttpUrl(node.url)) {
    await adapter.createBookmark({
      parentId,
      index: clampedIndex,
      title: node.title,
      url: node.url,
    });
    state.restoredCount++;
  }
}

/**
 * Reorders direct children of `folderId` to match `targetOrder` using strictly backward moves
 * (curIdx > i -> move to index i), avoiding Chromium's forward-move index shift completely.
 */
async function reorderFolderChildren(
  folderId: string,
  currentIdsInput: string[],
  targetOrder: string[],
): Promise<number> {
  const currentIds = [...currentIdsInput];
  const present = new Set(currentIds);
  const filteredTarget = targetOrder.filter((id) => present.has(id));
  let moves = 0;

  for (let i = 0; i < filteredTarget.length; i++) {
    const id = filteredTarget[i];
    if (!id) continue;
    const curIdx = currentIds.indexOf(id);
    if (curIdx > i) {
      await adapter.moveBookmark(id, { parentId: folderId, index: i });
      currentIds.splice(curIdx, 1);
      currentIds.splice(i, 0, id);
      moves++;
    }
  }
  return moves;
}

async function persistUndoSnapshot(snap: UndoSnapshot): Promise<boolean> {
  const now = Date.now();
  const existing = (await adapter.loadUndoSnapshots()).filter((s) => s.expiresAt > now);
  existing.push(snap);
  while (existing.length > MAX_UNDO_SNAPSHOTS) {
    existing.shift();
  }
  return await adapter.saveUndoSnapshots(existing);
}

async function consumeUndoSnapshot(token: string): Promise<UndoSnapshot | null> {
  const now = Date.now();
  const existing = (await adapter.loadUndoSnapshots()).filter((s) => s.expiresAt > now);
  const idx = existing.findIndex((s) => s.token === token);
  if (idx < 0) {
    await adapter.saveUndoSnapshots(existing);
    return null;
  }
  const found = existing[idx] ?? null;
  existing.splice(idx, 1);
  await adapter.saveUndoSnapshots(existing);
  return found;
}

function lookupPageBookmark(pageUrl: string): InitStatePayload["currentPageBookmark"] {
  if (!pageUrl) return null;
  const norm = wasm.normalizeUrl(pageUrl);
  const hit = norm ? flatByNormUrl.get(norm) : undefined;
  if (!hit) return null;
  return {
    id: hit.id,
    title: hit.title,
    url: hit.url,
    parentId: hit.parentId,
  };
}

async function buildInitState(
  pageUrl: string,
  requestedFolderId?: string,
  tabId?: number,
): Promise<InitStatePayload> {
  const settings = await getSettings();
  const tree = await rebuildIndexIfNeeded();
  const defaultBarId = adapter.getDefaultBookmarksBarId(tree);
  const configuredRootId = settings.rootFolderId || defaultBarId;
  const candidateId = requestedFolderId || configuredRootId;

  const activeNode =
    findNodeInTree(tree, candidateId) ??
    findNodeInTree(tree, defaultBarId) ??
    tree[0]?.children?.[0];

  const activeFolderId = activeNode?.id ?? defaultBarId;
  const activeFolderTitle = activeNode?.title || "Bookmarks Bar";
  const items = activeNode?.children
    ? await Promise.all(activeNode.children.map((c) => enrichNodeWithFavicons(c, activeFolderId)))
    : [];

  const workspaceIds = Array.from(
    new Set([activeFolderId, configuredRootId, ...settings.workspaceFolderIds]),
  );
  const workspaces: FolderSummary[] = [];
  for (const wid of workspaceIds) {
    const summary = folderSummaries.get(wid);
    if (summary) workspaces.push(summary);
  }
  if (workspaces.length === 0) {
    workspaces.push({
      id: activeFolderId,
      title: activeFolderTitle,
      path: activeFolderTitle,
      childCount: items.length,
    });
  }

  const currentPageBookmark = lookupPageBookmark(pageUrl);
  const [zoom, browserTheme, clipEntry] = await Promise.all([
    typeof tabId === "number" ? adapter.getTabZoom(tabId) : Promise.resolve(1),
    adapter.getBrowserTheme(),
    adapter.loadBookmarkClipboard(),
  ]);

  return {
    revision: cachedTreeRevision,
    swEpoch,
    settings,
    activeFolderId,
    activeFolderTitle,
    defaultBookmarksBarId: defaultBarId,
    syncedAt: lastSyncedAt,
    totalBookmarkCount: flatById.size,
    items,
    workspaces,
    currentPageBookmark,
    clipboard: toClipboardSummary(clipEntry),
    zoom,
    wasmActive: wasm.isWasmActive(),
    browserTheme,
  };
}

let broadcastDebounce: ReturnType<typeof setTimeout> | null = null;
let lastBroadcastedSettingsJson = "";
let settingsLockTail: Promise<void> = Promise.resolve();

function withSettingsLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = settingsLockTail.then(fn, fn);
  settingsLockTail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

let customPresetsLockTail: Promise<void> = Promise.resolve();

function withCustomPresetsLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = customPresetsLockTail.then(fn, fn);
  customPresetsLockTail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function saveAndBroadcastSettings(next: Settings): Promise<void> {
  const prevFrecency = cachedSettings?.frecencyRanking;
  cachedSettings = next;
  if (prevFrecency !== undefined && prevFrecency !== next.frecencyRanking) {
    indexDirty = true;
  }
  lastBroadcastedSettingsJson = JSON.stringify(next);
  await adapter.saveSettings(next);
  const push: BgPushEvent = { type: "SETTINGS_UPDATED", settings: next };
  broadcastToTabsAndExtensionViews(push);
}

function markBookmarksDirty(): void {
  indexDirty = true;
  rebuildGeneration++;
  bookmarkRevision = Math.max(Date.now(), bookmarkRevision + 1);
}

function clearImportFailsafe(): void {
  if (importFailsafeTimer !== null) {
    clearTimeout(importFailsafeTimer);
    importFailsafeTimer = null;
  }
}

function armImportFailsafe(): void {
  clearImportFailsafe();
  importFailsafeTimer = setTimeout(() => {
    importFailsafeTimer = null;
    if (isImporting) {
      isImporting = false;
      scheduleBookmarkBroadcast();
    }
  }, IMPORT_FAILSAFE_MS);
}

function scheduleBookmarkBroadcast(): void {
  markBookmarksDirty();
  if (isImporting) {
    armImportFailsafe();
    return;
  }
  if (mutatingBatchDepth > 0) return;
  if (broadcastDebounce !== null) clearTimeout(broadcastDebounce);
  broadcastDebounce = setTimeout(() => {
    broadcastDebounce = null;
    const msg: BgPushEvent = {
      type: "BOOKMARKS_UPDATED",
      revision: bookmarkRevision,
      swEpoch,
    };
    broadcastToTabsAndExtensionViews(msg);
  }, 80);
}

async function clearCutClipboardIfRemoved(
  removedId: string,
  removedTree?: RawBookmarkNode,
): Promise<void> {
  const clip = await adapter.loadBookmarkClipboard();
  if (clip?.mode !== "cut") return;
  const hit =
    clip.sourceId === removedId ||
    (removedTree ? containsNodeId(removedTree, clip.sourceId) : false);
  if (hit) {
    await adapter.saveBookmarkClipboard(null);
    broadcastBookmarkClipboard(null);
  }
}

// Subscribe to Chrome bookmark mutation events (pausing broadcasts during bulk import/sort/batch)
chrome.bookmarks.onCreated.addListener(scheduleBookmarkBroadcast);
chrome.bookmarks.onRemoved.addListener((id, removeInfo) => {
  void clearCutClipboardIfRemoved(id, removeInfo?.node as unknown as RawBookmarkNode | undefined);
  scheduleBookmarkBroadcast();
});
chrome.bookmarks.onChanged.addListener(scheduleBookmarkBroadcast);
chrome.bookmarks.onMoved.addListener(scheduleBookmarkBroadcast);
chrome.bookmarks.onChildrenReordered.addListener(scheduleBookmarkBroadcast);
chrome.bookmarks.onImportBegan.addListener(() => {
  isImporting = true;
  if (broadcastDebounce !== null) {
    clearTimeout(broadcastDebounce);
    broadcastDebounce = null;
  }
  armImportFailsafe();
});
chrome.bookmarks.onImportEnded.addListener(() => {
  clearImportFailsafe();
  isImporting = false;
  scheduleBookmarkBroadcast();
});

// Keep cachedSettings in sync for external cross-device chrome.storage.sync changes (without 3x echo!)
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync" && areaName !== "local") return;
  if (areaName === "local" && changes[EXT_POWER_LOCAL_KEY]) {
    if (extPower.handleExternalPowerStorageChange(changes[EXT_POWER_LOCAL_KEY].newValue)) {
      void adapter
        .hasManagementPermission()
        .then((granted) => scheduleExtensionsBroadcast(granted))
        .catch(() => {});
    }
  }
  const changed = changes.hoverbar_settings_v1;
  if (!changed?.newValue) return;

  const applyIncomingSettings = (rawValue: unknown): void => {
    const next = sanitizeSettings(rawValue);
    const serialized = JSON.stringify(next);
    if (serialized === lastBroadcastedSettingsJson) return;
    if (cachedSettings && cachedSettings.frecencyRanking !== next.frecencyRanking) {
      indexDirty = true;
    }
    lastBroadcastedSettingsJson = serialized;
    cachedSettings = next;
    const push: BgPushEvent = { type: "SETTINGS_UPDATED", settings: next };
    broadcastToTabsAndExtensionViews(push);
  };

  if (areaName === "sync") {
    const syncTsFromChange = changes.hoverbar_settings_saved_at_v1?.newValue;
    void (async () => {
      let syncTs =
        typeof syncTsFromChange === "number" && Number.isFinite(syncTsFromChange)
          ? syncTsFromChange
          : 0;
      if (syncTs === 0) {
        try {
          const s = await chrome.storage.sync.get("hoverbar_settings_saved_at_v1");
          const rawTs = s.hoverbar_settings_saved_at_v1;
          if (typeof rawTs === "number" && Number.isFinite(rawTs)) {
            syncTs = rawTs;
          }
        } catch {
          // Ignore sync metadata read errors
        }
      }
      let localTs = 0;
      try {
        const l = await chrome.storage.local.get("hoverbar_settings_saved_at_v1");
        const rawTs = l.hoverbar_settings_saved_at_v1;
        if (typeof rawTs === "number" && Number.isFinite(rawTs)) {
          localTs = rawTs;
        }
      } catch {
        // Ignore local metadata read errors
      }
      if (localTs > syncTs) return;
      applyIncomingSettings(changed.newValue);
    })();
    return;
  }

  applyIncomingSettings(changed.newValue);
});

// Live zoom counter-scaling push
chrome.tabs.onZoomChange.addListener((info) => {
  const msg: BgPushEvent = { type: "ZOOM_CHANGED", zoom: info.newZoomFactor || 1 };
  void adapter.sendToTab(info.tabId, msg);
});

// Live SPA URL sync (keeps pinned bar ★/+ and active-page dot accurate without cold-waking an idle SW!)
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  const url = changeInfo.url;
  if (!url || !hasIndexed || !isSafeHttpUrl(url)) return;
  const norm = wasm.normalizeUrl(url);
  if (norm && lastTabNormUrl.get(tabId) === norm) return;
  if (norm) {
    if (lastTabNormUrl.size > 500) {
      const oldest = lastTabNormUrl.keys().next().value;
      if (oldest !== undefined) lastTabNormUrl.delete(oldest);
    }
    lastTabNormUrl.set(tabId, norm);
  }
  const currentPageBookmark = lookupPageBookmark(url);
  const push: BgPushEvent = { type: "TAB_URL_CHANGED", url, currentPageBookmark };
  void adapter.sendToTab(tabId, push);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  lastTabNormUrl.delete(tabId);
});

// Keyboard shortcuts (Alt+B toggle bar OR openPopup fallback on restricted pages; Alt+Shift+L pin)
const COMMAND_REPEAT_SUPPRESS_MS = 550;
const lastCommandEventAt = new Map<string, number>();

chrome.commands.onCommand.addListener(async (command) => {
  const now = Date.now();
  const prevAt = lastCommandEventAt.get(command) ?? 0;
  lastCommandEventAt.set(command, now);
  if (now - prevAt < COMMAND_REPEAT_SUPPRESS_MS) {
    return;
  }
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab?.id) {
      if (command === "toggle-bar") await adapter.openActionPopupFallback();
      return;
    }
    if (command === "toggle-bar") {
      const delivered = await adapter.sendToTab(activeTab.id, {
        type: "COMMAND_TOGGLE_BAR",
      } satisfies BgPushEvent);
      if (!delivered) {
        await adapter.openActionPopupFallback();
      }
    } else if (command === "toggle-pin") {
      await adapter.sendToTab(activeTab.id, { type: "COMMAND_TOGGLE_PIN" } satisfies BgPushEvent);
    }
  } catch {
    // Ignore transient tab query errors
  }
});

// First-run onboarding + zero-reload injection into already-open tabs
chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    await ensureReady();
    await adapter.injectIntoOpenTabs();
    if (details.reason === "install") {
      await chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
    }
  } catch {
    // Never crash onInstalled listener
  }
});

function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  const extOrigin = chrome.runtime.getURL("");
  return typeof sender.url === "string" && sender.url.startsWith(extOrigin);
}

async function assertActiveFocusedTabSender(
  sender: chrome.runtime.MessageSender,
  requireOsFocus = false,
): Promise<void> {
  if (sender.tab?.active !== true || typeof sender.tab.windowId !== "number") {
    throw new Error("Action can only be performed from the active tab or extension UI");
  }
  let lastFocused: chrome.windows.Window | undefined;
  try {
    lastFocused = await chrome.windows.getLastFocused();
  } catch {
    throw new Error("Could not verify focused browser window");
  }
  if (!lastFocused || lastFocused.id !== sender.tab.windowId) {
    throw new Error("Action can only be performed from the active browser window");
  }
  if (requireOsFocus && !lastFocused.focused) {
    throw new Error("Action can only be performed from the currently focused browser window");
  }
}

function assertString(value: unknown, field: string, maxLen: number, allowEmpty = false): string {
  if (typeof value !== "string") throw new Error(`Invalid ${field}`);
  if (!allowEmpty && value.trim().length === 0) throw new Error(`Missing ${field}`);
  if (value.length > maxLen) throw new Error(`${field} exceeds max length`);
  return value;
}

async function handleRequest(
  request: BgRequest,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  await ensureReady();
  const isExtPage = isExtensionPageSender(sender);

  switch (request.type) {
    case "GET_INIT_STATE": {
      const rawFolderId =
        typeof request.folderId === "string" && request.folderId.length <= 64
          ? request.folderId.trim()
          : undefined;
      if (rawFolderId === "0") {
        throw new Error("Invalid folderId");
      }
      const folderId = rawFolderId || undefined;
      const rawPageUrl =
        sender.tab?.url ??
        (typeof request.pageUrl === "string" ? request.pageUrl.slice(0, 4096) : "");
      return buildInitState(rawPageUrl, folderId, sender.tab?.id);
    }

    case "GET_SETTINGS": {
      const settings = await getSettings();
      const zoom = typeof sender.tab?.id === "number" ? await adapter.getTabZoom(sender.tab.id) : 1;
      const browserTheme = await adapter.getBrowserTheme();
      return { settings, zoom, browserTheme } satisfies SettingsWithZoom;
    }

    case "SET_GLOBAL_PIN": {
      if (typeof request.pinned !== "boolean") throw new Error("Invalid pinned flag");
      return withSettingsLock(async () => {
        const current = await getSettings();
        // Content scripts cannot mutate globalPinned unless global pin scope is active
        if (current.pinScope !== "global") return current;
        const merged = sanitizeSettings({ ...current, globalPinned: request.pinned });
        await saveAndBroadcastSettings(merged);
        return merged;
      });
    }

    case "UPDATE_SETTINGS": {
      if (!isExtPage) {
        throw new Error("UPDATE_SETTINGS is restricted to extension pages");
      }
      if (!request.patch || typeof request.patch !== "object" || Array.isArray(request.patch)) {
        throw new Error("Invalid settings patch");
      }
      return withSettingsLock(async () => {
        const current = await getSettings();
        const merged = sanitizeSettings({ ...current, ...request.patch });
        await saveAndBroadcastSettings(merged);
        return merged;
      });
    }

    case "SET_SITE_RULE": {
      if (!isExtPage) {
        throw new Error("SET_SITE_RULE is restricted to extension pages");
      }
      if (!ALLOWED_SITE_MODES.has(request.mode)) {
        throw new Error("Invalid site rule mode");
      }
      const rawHostname = assertString(request.hostname, "hostname", 2048);
      const host = normalizeHostnameInput(rawHostname);
      if (!host) throw new Error("Invalid hostname");
      return withSettingsLock(async () => {
        const current = await getSettings();
        const nextRules = { ...current.siteRules };
        if (request.mode === "default") {
          delete nextRules[host];
        } else {
          nextRules[host] = request.mode;
        }
        const merged = sanitizeSettings({ ...current, siteRules: nextRules });
        await saveAndBroadcastSettings(merged);
        return merged;
      });
    }

    case "GET_ALL_FOLDERS": {
      if (!isExtPage) {
        throw new Error("GET_ALL_FOLDERS is restricted to extension pages");
      }
      await rebuildIndexIfNeeded();
      return Array.from(folderSummaries.values());
    }

    case "GET_BOOKMARK_FOLDERS": {
      await rebuildIndexIfNeeded();
      return Array.from(folderSummaries.values()).slice(0, 500);
    }

    case "SEARCH_BOOKMARKS": {
      const query = assertString(request.query, "query", 512, true);
      const limit =
        typeof request.limit === "number" && Number.isFinite(request.limit)
          ? Math.max(1, Math.min(100, Math.floor(request.limit)))
          : 20;
      await rebuildIndexIfNeeded();
      let hits = wasm.searchBookmarks(query, limit);
      if (wasm.consumeNeedsFallbackReindex()) {
        indexDirty = true;
        await rebuildIndexIfNeeded();
        hits = wasm.searchBookmarks(query, limit);
      }
      const results = await Promise.all(
        hits.map(async (hit): Promise<SearchResultItem | null> => {
          const meta = flatById.get(hit.id);
          if (!meta) return null;
          const faviconData = await adapter.getFaviconBase64(meta.url, 32);
          return {
            id: meta.id,
            parentId: meta.parentId,
            title: meta.title,
            rawTitle: meta.rawTitle,
            url: meta.url,
            folderPath: meta.folderPath,
            score: hit.score,
            faviconData,
            hue: meta.hue,
            monogram: meta.monogram,
            titleMatches: hit.titleMatches,
            folderMatches: hit.folderMatches,
            urlMatches: hit.urlMatches,
          };
        }),
      );
      return results.filter((r): r is SearchResultItem => r !== null);
    }

    case "OPEN_URL": {
      const url = assertString(request.url, "url", 16_384);
      if (!ALLOWED_DISPOSITIONS.has(request.disposition)) {
        throw new Error("Invalid open disposition");
      }
      const tabId =
        typeof sender.tab?.id === "number"
          ? sender.tab.id
          : typeof request.tabId === "number"
            ? request.tabId
            : undefined;
      await adapter.openUrl(url, request.disposition, tabId);

      // Privacy-safe local frecency recording: NEVER record in Incognito (including spanning-mode Popup!)
      const settings = await getSettings();
      if (
        settings.frecencyRanking &&
        request.disposition !== "incognito" &&
        !sender.tab?.incognito &&
        typeof request.bookmarkId === "string" &&
        request.bookmarkId.length > 0 &&
        request.bookmarkId.length <= 64
      ) {
        let isIncognitoContext = false;
        if (typeof tabId === "number") {
          try {
            const tabInfo = await chrome.tabs.get(tabId);
            isIncognitoContext = Boolean(tabInfo.incognito);
          } catch {
            // If tab lookup fails on an extension page, fail closed via window check below
            isIncognitoContext = true;
          }
        } else if (isExtPage) {
          try {
            const win = await chrome.windows.getLastFocused();
            isIncognitoContext = Boolean(win.incognito);
          } catch {
            isIncognitoContext = true;
          }
        } else {
          isIncognitoContext = true;
        }

        if (!isIncognitoContext) {
          if (flatById.size === 0) {
            await rebuildIndexIfNeeded();
          }
          const meta = flatById.get(request.bookmarkId);
          if (meta && meta.url === url) {
            recordBookmarkClick(request.bookmarkId);
          }
        }
      }
      return { ok: true };
    }

    case "OPEN_ALL": {
      const folderId = assertString(request.folderId, "folderId", 64);
      if (folderId === "0") {
        throw new Error("Cannot open entire bookmark root");
      }
      const sub = await adapter.getBookmarkSubTree(folderId);
      const urls: string[] = [];
      if (sub[0]) collectUrls(sub[0], urls);
      const res = await adapter.openUrls(
        urls,
        Boolean(request.inNewWindow),
        Boolean(request.incognito),
      );
      return { ok: true, count: res.openedCount, truncated: res.truncated };
    }

    case "CREATE_BOOKMARK": {
      const title = assertString(request.title, "title", 512, request.url !== undefined);
      const url = request.url !== undefined ? assertString(request.url, "url", 16_384) : undefined;
      if (url !== undefined && !isSafeHttpUrl(url)) {
        throw new Error("Only http:// and https:// bookmark URLs are allowed");
      }
      if (request.parentId === "0") {
        throw new Error("Cannot create bookmark directly under browser root");
      }
      const tree = await rebuildIndexIfNeeded();
      const settings = await getSettings();
      const rawParentId =
        typeof request.parentId === "string" && request.parentId.length <= 64
          ? request.parentId.trim()
          : "";
      const parentId =
        rawParentId || settings.rootFolderId || adapter.getDefaultBookmarksBarId(tree);
      if (!parentId || parentId === "0") {
        throw new Error("Cannot create bookmark directly under browser root");
      }
      const destFolder = await adapter.getBookmarkNode(parentId);
      if (!destFolder || destFolder.url !== undefined) {
        throw new Error("Destination must be a folder");
      }
      let safeIndex: number | undefined;
      if (
        typeof request.afterNodeId === "string" &&
        request.afterNodeId.length > 0 &&
        request.afterNodeId.length <= 64
      ) {
        const refNode = await adapter.getBookmarkNode(request.afterNodeId);
        if (refNode && refNode.parentId === parentId && typeof refNode.index === "number") {
          safeIndex = refNode.index + 1;
        }
      }
      if (
        safeIndex === undefined &&
        typeof request.index === "number" &&
        Number.isFinite(request.index)
      ) {
        safeIndex = Math.max(0, Math.floor(request.index));
      }
      if (safeIndex !== undefined) {
        const siblings = await adapter.getBookmarkChildren(parentId);
        safeIndex = Math.min(safeIndex, siblings.length);
      }
      const created = await adapter.createBookmark({
        parentId,
        index: safeIndex,
        title,
        url,
      });
      markBookmarksDirty();
      return enrichNodeWithFavicons(created, parentId);
    }

    case "UPDATE_BOOKMARK": {
      const id = assertString(request.id, "id", 64);
      const existing = await adapter.getBookmarkNode(id);
      if (isProtectedBookmarkNode(id, existing)) {
        throw new Error("Cannot modify browser root bookmark folder");
      }
      const changes: { title?: string; url?: string } = {};
      if (request.title !== undefined) {
        changes.title = assertString(request.title, "title", 512, true);
      }
      if (request.url !== undefined) {
        const cleanUrl = assertString(request.url, "url", 16_384);
        if (!isSafeHttpUrl(cleanUrl)) {
          throw new Error("Only http:// and https:// bookmark URLs are allowed");
        }
        changes.url = cleanUrl;
      }
      const updated = await adapter.updateBookmark(id, changes);
      markBookmarksDirty();
      return enrichNodeWithFavicons(updated);
    }

    case "MOVE_BOOKMARK": {
      const id = assertString(request.id, "id", 64);
      const source = await adapter.getBookmarkNode(id);
      if (!source) throw new Error("Bookmark not found");
      if (isProtectedBookmarkNode(id, source)) {
        throw new Error("Cannot move browser root bookmark folder");
      }

      const destParentId =
        typeof request.parentId === "string" && request.parentId.length <= 64
          ? request.parentId
          : source.parentId;
      if (!destParentId || destParentId === "0") {
        throw new Error("Invalid destination folder");
      }

      const destFolder = await adapter.getBookmarkNode(destParentId);
      if (!destFolder || destFolder.url !== undefined) {
        throw new Error("Destination must be a folder");
      }

      // Guard against moving a folder into itself or one of its own descendants
      if (source.url === undefined) {
        const sourceSub = await adapter.getBookmarkSubTree(id);
        if (sourceSub[0] && containsNodeId(sourceSub[0], destParentId)) {
          throw new Error("Cannot move a folder into itself");
        }
      }

      let destIndex: number | undefined;
      if (
        request.relativeTo &&
        typeof request.relativeTo.id === "string" &&
        request.relativeTo.id.length > 0 &&
        request.relativeTo.id.length <= 64 &&
        (request.relativeTo.position === "before" || request.relativeTo.position === "after")
      ) {
        const siblings = await adapter.getBookmarkChildren(destParentId);
        const refIdx = siblings.findIndex((s) => s.id === request.relativeTo?.id);
        if (refIdx >= 0) {
          destIndex = request.relativeTo.position === "after" ? refIdx + 1 : refIdx;
        }
      }
      if (
        destIndex === undefined &&
        typeof request.index === "number" &&
        Number.isFinite(request.index)
      ) {
        const siblings = await adapter.getBookmarkChildren(destParentId);
        // Chromium chrome.bookmarks.move expects the pre-removal insertion slot in [0, siblings.length]
        destIndex = Math.max(0, Math.min(Math.floor(request.index), siblings.length));
      }

      // Short-circuit same-parent no-op moves so menus and listeners do not churn unnecessarily
      if (
        destParentId === source.parentId &&
        destIndex !== undefined &&
        typeof source.index === "number" &&
        (destIndex === source.index || destIndex === source.index + 1)
      ) {
        return enrichNodeWithFavicons(source);
      }

      const moved = await adapter.moveBookmark(id, {
        parentId: destParentId,
        ...(destIndex !== undefined ? { index: destIndex } : {}),
      });
      markBookmarksDirty();
      return enrichNodeWithFavicons(moved);
    }

    case "DELETE_BOOKMARK": {
      const id = assertString(request.id, "id", 64);
      const sub = await adapter.getBookmarkSubTree(id);
      const target = sub[0];
      if (!target) return { ok: false };
      if (isProtectedBookmarkNode(id, target)) {
        throw new Error("Cannot delete browser root bookmark folder");
      }
      const undoNode = toUndoNode(target);
      const label =
        target.title || (target.url ? extractHostname(target.url) || target.url : "Untitled");
      let undoToken: string | undefined;
      if (undoNode) {
        const token = crypto.randomUUID();
        const snap: UndoSnapshot = {
          kind: "delete",
          token,
          label,
          parentId: target.parentId ?? "1",
          index: target.index ?? 0,
          node: undoNode,
          expiresAt: Date.now() + UNDO_TTL_MS,
        };
        const serializedBytes = new TextEncoder().encode(JSON.stringify(snap)).byteLength;
        if (serializedBytes <= MAX_CLIPBOARD_BYTES) {
          const saved = await persistUndoSnapshot(snap);
          if (saved) {
            undoToken = token;
          }
        }
      }
      await adapter.removeBookmarkTree(id);
      await clearCutClipboardIfRemoved(id, target);
      markBookmarksDirty();
      return { ok: true, ...(undoToken ? { undoToken } : {}), label };
    }

    case "SET_BOOKMARK_CLIPBOARD": {
      const mode = request.mode === "cut" ? "cut" : request.mode === "copy" ? "copy" : null;
      if (!mode) throw new Error("Invalid clipboard mode");
      const id = assertString(request.id, "id", 64);
      if (id === "0") {
        throw new Error("Cannot copy or cut browser bookmark root");
      }
      const sub = await adapter.getBookmarkSubTree(id);
      const target = sub[0];
      if (!target) throw new Error("Bookmark not found");
      if (mode === "cut" && isProtectedBookmarkNode(id, target)) {
        throw new Error("Cannot cut browser root bookmark folder");
      }
      if (target.type === "separator") {
        throw new Error("Cannot copy or cut a separator");
      }
      if (target.url !== undefined && !isSafeHttpUrl(target.url)) {
        throw new Error("Only http:// and https:// bookmarks can be copied or cut");
      }
      const isFolder = target.url === undefined;
      const label =
        target.title || (target.url ? extractHostname(target.url) || target.url : "Untitled");

      let entry: BookmarkClipboardEntry;
      if (mode === "cut") {
        entry = {
          mode: "cut",
          sourceId: target.id,
          sourceParentId: target.parentId ?? "1",
          nodeType: isFolder ? "folder" : "bookmark",
          title: label,
          nodeCount: 1,
          createdAt: Date.now(),
          ...(target.url ? { url: target.url } : {}),
        };
      } else {
        const built = buildBoundedClipboardSnapshot(target);
        entry = {
          mode: "copy",
          sourceId: target.id,
          sourceParentId: target.parentId ?? "1",
          nodeType: isFolder ? "folder" : "bookmark",
          title: label,
          nodeCount: built.nodeCount,
          ...(built.truncated ? { truncated: true } : {}),
          createdAt: Date.now(),
          ...(target.url ? { url: target.url } : {}),
          snapshot: built.snapshot,
        };
        const serializedBytes = new TextEncoder().encode(JSON.stringify(entry)).byteLength;
        if (serializedBytes > MAX_CLIPBOARD_BYTES) {
          throw new Error("Folder is too large to copy (exceeds 256 KB safety cap)");
        }
      }

      await adapter.saveBookmarkClipboard(entry);
      if (sender.tab?.incognito !== true) {
        broadcastBookmarkClipboard(entry);
      }
      return { ok: true, clipboard: toClipboardSummary(entry) };
    }

    case "GET_BOOKMARK_CLIPBOARD": {
      const entry = await adapter.loadBookmarkClipboard();
      return { clipboard: toClipboardSummary(entry) };
    }

    case "CLEAR_BOOKMARK_CLIPBOARD": {
      await adapter.saveBookmarkClipboard(null);
      if (sender.tab?.incognito !== true) {
        broadcastBookmarkClipboard(null);
      }
      return { ok: true };
    }

    case "PASTE_BOOKMARK": {
      const clip = await adapter.loadBookmarkClipboard();
      if (!clip) {
        throw new Error("Nothing to paste");
      }
      const tree = await rebuildIndexIfNeeded();
      const settings = await getSettings();
      const destParentId =
        (typeof request.parentId === "string" && request.parentId.length <= 64
          ? request.parentId
          : "") ||
        settings.rootFolderId ||
        adapter.getDefaultBookmarksBarId(tree);
      if (!destParentId || destParentId === "0") {
        throw new Error("Invalid paste destination folder");
      }
      const destFolder = await adapter.getBookmarkNode(destParentId);
      if (!destFolder || destFolder.url !== undefined) {
        throw new Error("Paste destination must be a folder");
      }

      let destIndex: number | undefined;
      if (
        typeof request.afterNodeId === "string" &&
        request.afterNodeId.length > 0 &&
        request.afterNodeId.length <= 64
      ) {
        const refNode = await adapter.getBookmarkNode(request.afterNodeId);
        if (refNode && refNode.parentId === destParentId && typeof refNode.index === "number") {
          destIndex = refNode.index + 1;
        }
      }
      if (
        destIndex === undefined &&
        typeof request.index === "number" &&
        Number.isFinite(request.index)
      ) {
        destIndex = Math.max(0, Math.floor(request.index));
      }

      if (clip.mode === "cut") {
        const source = await adapter.getBookmarkNode(clip.sourceId);
        if (!source) {
          await adapter.saveBookmarkClipboard(null);
          broadcastBookmarkClipboard(null);
          throw new Error("Cut item no longer exists");
        }
        if (isProtectedBookmarkNode(source.id, source)) {
          await adapter.saveBookmarkClipboard(null);
          broadcastBookmarkClipboard(null);
          throw new Error("Cannot move browser root bookmark folder");
        }
        if (source.url === undefined) {
          const sourceSub = await adapter.getBookmarkSubTree(source.id);
          if (sourceSub[0] && containsNodeId(sourceSub[0], destParentId)) {
            throw new Error("Cannot paste a folder into itself");
          }
        }
        const siblings = await adapter.getBookmarkChildren(destParentId);
        const safeIndex =
          destIndex !== undefined ? Math.max(0, Math.min(destIndex, siblings.length)) : undefined;
        const previousParentId = source.parentId ?? "1";
        const previousIndex = source.index ?? 0;

        await adapter.moveBookmark(source.id, {
          parentId: destParentId,
          ...(safeIndex !== undefined ? { index: safeIndex } : {}),
        });
        await adapter.saveBookmarkClipboard(null);
        broadcastBookmarkClipboard(null);
        markBookmarksDirty();

        const undoToken = crypto.randomUUID();
        await persistUndoSnapshot({
          kind: "move",
          token: undoToken,
          label: clip.title,
          movedId: source.id,
          previousParentId,
          previousIndex,
          expiresAt: Date.now() + UNDO_TTL_MS,
        });

        return {
          ok: true,
          mode: "cut",
          createdOrMovedId: source.id,
          label: clip.title,
          pastedCount: 1,
          skippedCount: 0,
          truncated: false,
          undoToken,
        } satisfies PasteBookmarkResult;
      }

      if (!clip.snapshot) {
        throw new Error("Clipboard snapshot is unavailable");
      }

      const cloneState = { pastedCount: 0, skippedCount: 0 };
      let createdRoot: RawBookmarkNode | null = null;
      mutatingBatchDepth++;
      try {
        createdRoot = await cloneClipboardSubtree(
          clip.snapshot,
          destParentId,
          destIndex,
          cloneState,
        );
      } finally {
        mutatingBatchDepth = Math.max(0, mutatingBatchDepth - 1);
        if (mutatingBatchDepth === 0) scheduleBookmarkBroadcast();
      }

      if (!createdRoot) {
        throw new Error("Could not paste copied bookmark");
      }

      const undoToken = crypto.randomUUID();
      await persistUndoSnapshot({
        kind: "paste-copy",
        token: undoToken,
        label: clip.title,
        createdId: createdRoot.id,
        expiresAt: Date.now() + UNDO_TTL_MS,
      });

      return {
        ok: true,
        mode: "copy",
        createdOrMovedId: createdRoot.id,
        label: clip.title,
        pastedCount: cloneState.pastedCount,
        skippedCount: cloneState.skippedCount,
        truncated: Boolean(clip.truncated),
        undoToken,
      } satisfies PasteBookmarkResult;
    }

    case "OPEN_BOOKMARK_MANAGER": {
      const folderId =
        typeof request.folderId === "string" && request.folderId.length <= 64
          ? request.folderId.trim()
          : undefined;
      await adapter.openBookmarkManager(folderId);
      return { ok: true };
    }

    case "OPEN_SELF_EXTENSION_DETAILS": {
      await adapter.openSelfExtensionDetails();
      return { ok: true };
    }

    case "FORCE_SYNC_BOOKMARKS": {
      clearImportFailsafe();
      isImporting = false;
      if (broadcastDebounce !== null) {
        clearTimeout(broadcastDebounce);
        broadcastDebounce = null;
      }
      markBookmarksDirty();
      const tree = await rebuildIndexIfNeeded();
      const settings = await getSettings();
      const defaultBarId = adapter.getDefaultBookmarksBarId(tree);
      const configuredRootId = settings.rootFolderId || defaultBarId;
      const activeNode =
        findNodeInTree(tree, configuredRootId) ??
        findNodeInTree(tree, defaultBarId) ??
        tree[0]?.children?.[0];
      const activeFolderId = activeNode?.id ?? defaultBarId;
      const activeFolderTitle = activeNode?.title || "Bookmarks Bar";
      const barItemCount = activeNode?.children?.filter((c) => c.type !== "separator").length ?? 0;

      const msg: BgPushEvent = {
        type: "BOOKMARKS_UPDATED",
        revision: cachedTreeRevision,
        swEpoch,
      };
      broadcastToTabsAndExtensionViews(msg);

      return {
        ok: true,
        revision: cachedTreeRevision,
        swEpoch,
        syncedAt: lastSyncedAt,
        barItemCount,
        totalBookmarkCount: flatById.size,
        activeFolderId,
        activeFolderTitle,
        defaultBookmarksBarId: defaultBarId,
        isDefaultBar: activeFolderId === defaultBarId,
      } satisfies ForceSyncBookmarksResult;
    }

    case "SORT_FOLDER": {
      const folderId = assertString(request.folderId, "folderId", 64);
      if (folderId === "0") {
        throw new Error("Cannot sort browser root");
      }
      const mode: FolderSortMode =
        request.mode && ALLOWED_SORT_MODES.has(request.mode) ? request.mode : "folders-first-az";
      const folderNode = await adapter.getBookmarkNode(folderId);
      if (!folderNode || folderNode.url !== undefined) {
        throw new Error("Folder not found");
      }
      const children = await adapter.getBookmarkChildren(folderId);
      if (children.length < 2) {
        return { ok: true, moved: 0, alreadySorted: true, label: folderNode.title || "Folder" };
      }

      const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      const previousOrder = children.map((c) => c.id);
      const targetOrder: string[] = [];

      // Partition by separators so visual sections stay intact
      let run: RawBookmarkNode[] = [];
      const flushRun = () => {
        if (run.length === 0) return;
        run.sort((a, b) => {
          if (mode === "folders-first-az") {
            const aFolder = a.url === undefined ? 0 : 1;
            const bFolder = b.url === undefined ? 0 : 1;
            if (aFolder !== bFolder) return aFolder - bFolder;
          }
          const cmp = collator.compare(a.title || "", b.title || "");
          return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
        });
        for (const item of run) targetOrder.push(item.id);
        run = [];
      };

      for (const child of children) {
        if (child.type === "separator") {
          flushRun();
          targetOrder.push(child.id);
        } else {
          run.push(child);
        }
      }
      flushRun();

      const sameOrder = previousOrder.every((id, idx) => id === targetOrder[idx]);
      if (sameOrder) {
        return { ok: true, moved: 0, alreadySorted: true, label: folderNode.title || "Folder" };
      }

      const label = folderNode.title || "Bookmarks Bar";
      const token = crypto.randomUUID();
      let moved = 0;
      mutatingBatchDepth++;
      try {
        moved = await reorderFolderChildren(folderId, previousOrder, targetOrder);
      } finally {
        mutatingBatchDepth = Math.max(0, mutatingBatchDepth - 1);
        if (mutatingBatchDepth === 0) scheduleBookmarkBroadcast();
      }

      await persistUndoSnapshot({
        kind: "sort",
        token,
        label,
        parentId: folderId,
        previousOrder,
        expiresAt: Date.now() + UNDO_TTL_MS,
      });

      return {
        ok: true,
        moved,
        alreadySorted: false,
        count: children.length,
        undoToken: token,
        label,
      };
    }

    case "BOOKMARK_ALL_TABS": {
      if (request.parentId === "0") {
        throw new Error("Cannot create folder directly under browser root");
      }
      const tree = await rebuildIndexIfNeeded();
      const settings = await getSettings();
      const parentId =
        (typeof request.parentId === "string" && request.parentId.length <= 64
          ? request.parentId.trim()
          : "") ||
        settings.rootFolderId ||
        adapter.getDefaultBookmarksBarId(tree);
      if (parentId === "0") {
        throw new Error("Cannot create folder directly under browser root");
      }
      const destFolder = await adapter.getBookmarkNode(parentId);
      if (!destFolder || destFolder.url !== undefined) {
        throw new Error("Destination must be a bookmark folder");
      }

      const queryInfo: chrome.tabs.QueryInfo =
        typeof sender.tab?.windowId === "number"
          ? { windowId: sender.tab.windowId }
          : { currentWindow: true };
      const tabs = await chrome.tabs.query(queryInfo);

      const seenNorm = new Set<string>();
      const toSave: Array<{ title: string; url: string }> = [];
      let skippedCount = 0;

      for (const tab of tabs) {
        const url = tab.url;
        if (typeof url !== "string" || !isSafeHttpUrl(url)) {
          skippedCount++;
          continue;
        }
        const norm = wasm.normalizeUrl(url);
        if (norm && seenNorm.has(norm)) continue;
        if (norm) seenNorm.add(norm);
        if (toSave.length >= MAX_BOOKMARK_ALL_TABS) break;
        const title = (tab.title?.trim() || extractHostname(url) || url).slice(0, 512);
        toSave.push({ title, url });
      }

      if (toSave.length === 0) {
        throw new Error("No http:// or https:// tabs to bookmark in this window");
      }

      const today = new Date().toISOString().slice(0, 10);
      const folderTitle =
        typeof request.folderTitle === "string" && request.folderTitle.trim().length > 0
          ? request.folderTitle.trim().slice(0, 128)
          : `Saved Tabs (${today})`;

      let createdFolderId = "";
      mutatingBatchDepth++;
      try {
        const folder = await adapter.createBookmark({ parentId, title: folderTitle });
        createdFolderId = folder.id;
        for (const item of toSave) {
          await adapter.createBookmark({
            parentId: folder.id,
            title: item.title,
            url: item.url,
          });
        }
      } finally {
        mutatingBatchDepth = Math.max(0, mutatingBatchDepth - 1);
        if (mutatingBatchDepth === 0) scheduleBookmarkBroadcast();
      }

      const token = crypto.randomUUID();
      await persistUndoSnapshot({
        kind: "bulk-create",
        token,
        label: folderTitle,
        createdFolderId,
        expiresAt: Date.now() + UNDO_TTL_MS,
      });

      return {
        ok: true,
        folderId: createdFolderId,
        folderTitle,
        createdCount: toSave.length,
        skippedCount,
        undoToken: token,
      };
    }

    case "UNDO_DELETE": {
      const token = assertString(request.token, "token", 128);
      const snap = await consumeUndoSnapshot(token);
      if (!snap) return { ok: false };

      mutatingBatchDepth++;
      try {
        if (snap.kind === "sort") {
          const children = await adapter.getBookmarkChildren(snap.parentId);
          await reorderFolderChildren(
            snap.parentId,
            children.map((c) => c.id),
            snap.previousOrder,
          );
        } else if (snap.kind === "bulk-create") {
          try {
            await adapter.removeBookmarkTree(snap.createdFolderId);
          } catch {
            // Folder may already have been removed
          }
        } else if (snap.kind === "paste-copy") {
          try {
            await adapter.removeBookmarkTree(snap.createdId);
          } catch {
            // Copied node may already have been removed
          }
        } else if (snap.kind === "move") {
          const cur = await adapter.getBookmarkNode(snap.movedId);
          if (cur) {
            const siblings = await adapter.getBookmarkChildren(snap.previousParentId);
            const rawTarget =
              cur.parentId === snap.previousParentId &&
              typeof cur.index === "number" &&
              cur.index < snap.previousIndex
                ? snap.previousIndex + 1
                : snap.previousIndex;
            const safeIdx = Math.max(0, Math.min(rawTarget, siblings.length));
            await adapter.moveBookmark(snap.movedId, {
              parentId: snap.previousParentId,
              index: safeIdx,
            });
          }
        } else {
          await restoreSubtree(snap.node, snap.parentId, snap.index);
        }
      } finally {
        mutatingBatchDepth = Math.max(0, mutatingBatchDepth - 1);
        if (mutatingBatchDepth === 0) scheduleBookmarkBroadcast();
      }
      return { ok: true };
    }

    case "CLEAR_FRECENCY": {
      if (!isExtPage) {
        throw new Error("CLEAR_FRECENCY is restricted to extension pages");
      }
      frecencyMap.clear();
      if (frecencyFlushTimer !== null) {
        clearTimeout(frecencyFlushTimer);
        frecencyFlushTimer = null;
      }
      await adapter.saveFrecency({});
      indexDirty = true;
      await rebuildIndexIfNeeded();
      return { ok: true };
    }

    case "GET_TAB_PIN_STATE": {
      if (!isExtPage) {
        throw new Error("GET_TAB_PIN_STATE is restricted to extension pages");
      }
      const settings = await getSettings();
      if (typeof request.tabId === "number") {
        try {
          const tab = await chrome.tabs.get(request.tabId);
          const host = tab.url ? extractHostname(tab.url) : "";
          if (host && resolveSiteRule(host, settings.siteRules) === "disabled") {
            return { pinned: false, supported: false };
          }
        } catch {
          // Continue to scope check
        }
      }
      if (settings.pinScope === "global") {
        return { pinned: settings.globalPinned, supported: true };
      }
      if (typeof request.tabId !== "number") {
        return { pinned: false, supported: false };
      }
      const res = await adapter.queryTabResponse<{ pinned: boolean; supported?: boolean }>(
        request.tabId,
        {
          type: "QUERY_PIN_STATE",
        } satisfies BgPushEvent,
      );
      if (!res || typeof res.pinned !== "boolean") {
        return { pinned: false, supported: false };
      }
      return { pinned: res.pinned, supported: res.supported !== false };
    }

    case "TOGGLE_TAB_PIN": {
      if (!isExtPage) {
        throw new Error("TOGGLE_TAB_PIN is restricted to extension pages");
      }
      const settings = await getSettings();
      if (typeof request.tabId === "number") {
        try {
          const tab = await chrome.tabs.get(request.tabId);
          const host = tab.url ? extractHostname(tab.url) : "";
          if (host && resolveSiteRule(host, settings.siteRules) === "disabled") {
            return { pinned: false, supported: false };
          }
        } catch {
          // Continue to scope check
        }
      }
      if (settings.pinScope === "global") {
        return withSettingsLock(async () => {
          const latest = await getSettings();
          if (latest.pinScope !== "global") {
            return { pinned: latest.globalPinned, supported: true };
          }
          const nextPinned = !latest.globalPinned;
          const merged = sanitizeSettings({ ...latest, globalPinned: nextPinned });
          await saveAndBroadcastSettings(merged);
          return { pinned: nextPinned, supported: true };
        });
      }
      if (typeof request.tabId !== "number") {
        return { pinned: false, supported: false };
      }
      const res = await adapter.queryTabResponse<{ pinned: boolean; supported?: boolean }>(
        request.tabId,
        {
          type: "COMMAND_TOGGLE_PIN",
        } satisfies BgPushEvent,
      );
      if (!res || typeof res.pinned !== "boolean") {
        return { pinned: false, supported: false };
      }
      return { pinned: res.pinned, supported: res.supported !== false };
    }

    case "OPEN_OPTIONS":
      await chrome.runtime.openOptionsPage();
      return { ok: true };

    case "OPEN_OPTIONS_SECTION": {
      const allowedHashes = new Set([
        "#extensions",
        "#extensions-general",
        "#extensions-pinned",
        "#extensions-profiles",
        "#extensions-bridge",
        "#appearance",
        "#bookmarks",
        "#behavior",
      ]);
      const hash =
        typeof request.hash === "string" && allowedHashes.has(request.hash)
          ? request.hash
          : "#extensions";
      const targetUrl = `${chrome.runtime.getURL("options.html")}${hash}`;
      const existingTabs = await chrome.tabs.query({
        url: `${chrome.runtime.getURL("options.html")}*`,
      });
      const existing = existingTabs[0];
      if (existing && typeof existing.id === "number") {
        await chrome.tabs.update(existing.id, { url: targetUrl, active: true });
        if (typeof existing.windowId === "number") {
          await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
        }
      } else {
        await chrome.tabs.create({ url: targetUrl, active: true });
      }
      return { ok: true };
    }

    case "OPEN_WELCOME":
      if (!isExtPage) {
        throw new Error("OPEN_WELCOME is restricted to extension pages");
      }
      await chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
      return { ok: true };

    case "GET_EXTENSIONS_STATE":
      return await buildExtensionsState();

    case "SET_EXTENSION_ENABLED": {
      if (!isExtPage) {
        await assertActiveFocusedTabSender(sender);
      }
      const granted = await adapter.hasManagementPermission();
      if (!granted) {
        throw new Error("Optional management permission not granted");
      }
      if (!isValidExtensionId(request.id, adapter.target)) {
        throw new Error("Invalid extension ID");
      }
      if (typeof request.enabled !== "boolean") {
        throw new Error("Invalid enabled flag");
      }
      if (request.id === chrome.runtime.id) {
        throw new Error("Hover Bar cannot disable itself from its own bar");
      }
      const info = await adapter.getInstalledExtension(request.id);
      if (info?.type !== "extension") {
        throw new Error("Extension not found");
      }
      if (!info.mayDisable || (request.enabled && !info.mayEnable)) {
        throw new Error("Extension is managed by policy and cannot be toggled");
      }
      await adapter.setExtensionEnabled(request.id, request.enabled);
      await extPower.reconcileActiveProfileOnExternalChange().catch(() => {});
      scheduleExtensionsBroadcast(true);
      return { ok: true, id: request.id, enabled: request.enabled };
    }

    case "UNINSTALL_EXTENSION": {
      if (!isExtPage) {
        await assertActiveFocusedTabSender(sender);
      }
      const granted = await adapter.hasManagementPermission();
      if (!granted) {
        throw new Error("Optional management permission not granted");
      }
      if (!isValidExtensionId(request.id, adapter.target)) {
        throw new Error("Invalid extension ID");
      }
      if (request.id === chrome.runtime.id) {
        throw new Error("Hover Bar cannot uninstall itself from its own bar");
      }
      const info = await adapter.getInstalledExtension(request.id);
      if (info?.type !== "extension") {
        throw new Error("Extension not found");
      }
      if (!info.mayDisable) {
        throw new Error("Extension is managed by policy and cannot be uninstalled");
      }
      const result = await adapter.uninstallExtension(request.id);
      if (result.uninstalled) {
        extIconCache.delete(request.id);
        await extPower.handleExtensionUninstalled(request.id).catch(() => {});
        scheduleExtensionsBroadcast(true);
      }
      return { ok: true, ...result };
    }

    case "OPEN_EXTENSION_OPTIONS": {
      const granted = await adapter.hasManagementPermission();
      if (!granted) {
        throw new Error("Optional management permission not granted");
      }
      if (!isValidExtensionId(request.id, adapter.target)) {
        throw new Error("Invalid extension ID");
      }
      if (request.id === chrome.runtime.id) {
        await chrome.runtime.openOptionsPage();
        return { ok: true };
      }
      const info = await adapter.getInstalledExtension(request.id);
      if (info?.type !== "extension" || !info.enabled) {
        throw new Error("Extension options are unavailable");
      }
      if (!isSafeExtensionOptionsUrl(info.optionsUrl, info.id, adapter.target)) {
        throw new Error("Extension does not declare a valid options page");
      }
      await adapter.openExtensionOptions(info.optionsUrl);
      return { ok: true };
    }

    case "OPEN_EXTENSION_HOMEPAGE": {
      const granted = await adapter.hasManagementPermission();
      if (!granted) {
        throw new Error("Optional management permission not granted");
      }
      if (!isValidExtensionId(request.id, adapter.target)) {
        throw new Error("Invalid extension ID");
      }
      const info = await adapter.getInstalledExtension(request.id);
      if (info?.type !== "extension" || !info.homepageUrl || !isSafeHttpUrl(info.homepageUrl)) {
        throw new Error("Extension does not have a valid homepage URL");
      }
      await adapter.openUrl(info.homepageUrl, "foreground");
      return { ok: true };
    }

    case "OPEN_EXTENSION_DETAILS": {
      const granted = await adapter.hasManagementPermission();
      if (!granted) {
        throw new Error("Optional management permission not granted");
      }
      if (!isValidExtensionId(request.id, adapter.target)) {
        throw new Error("Invalid extension ID");
      }
      const info = await adapter.getInstalledExtension(request.id);
      if (info?.type !== "extension") {
        throw new Error("Extension not found");
      }
      await adapter.openExtensionDetails(info.id);
      return { ok: true };
    }

    case "OPEN_EXTENSIONS_PAGE": {
      const tab = request.tab === "shortcuts" ? "shortcuts" : "extensions";
      await adapter.openExtensionsPage(tab);
      return { ok: true };
    }

    case "SET_EXTENSIONS_UI_PREF": {
      return withSettingsLock(async () => {
        const current = await getSettings();
        const nextPatch: Partial<Settings> = {};
        let changed = false;
        if (
          (request.extensionsViewMode === "list" || request.extensionsViewMode === "grid") &&
          request.extensionsViewMode !== current.extensionsViewMode
        ) {
          nextPatch.extensionsViewMode = request.extensionsViewMode;
          changed = true;
        }
        if (
          typeof request.showExtensionsButton === "boolean" &&
          request.showExtensionsButton !== current.showExtensionsButton
        ) {
          nextPatch.showExtensionsButton = request.showExtensionsButton;
          changed = true;
        }
        if (!changed) {
          return current;
        }
        const merged = sanitizeSettings({ ...current, ...nextPatch });
        await saveAndBroadcastSettings(merged);
        return merged;
      });
    }

    case "SET_BAR_GEOMETRY": {
      if (!isExtPage) {
        await assertActiveFocusedTabSender(sender, false);
      }
      return withSettingsLock(async () => {
        const current = await getSettings();
        if (!current.allowCornerResize && !isExtPage) {
          return current;
        }
        const nextPatch: Partial<Settings> = {};
        let changed = false;
        if (typeof request.barHeightPx === "number" && Number.isFinite(request.barHeightPx)) {
          const clampedH = Math.max(24, Math.min(540, Math.round(request.barHeightPx)));
          if (clampedH !== current.barHeightPx) {
            nextPatch.barHeightPx = clampedH;
            changed = true;
          }
        }
        if (typeof request.barMaxWidthPct === "number" && Number.isFinite(request.barMaxWidthPct)) {
          const clampedW = Math.max(10, Math.min(100, Math.round(request.barMaxWidthPct)));
          if (clampedW !== current.barMaxWidthPct) {
            nextPatch.barMaxWidthPct = clampedW;
            changed = true;
          }
        }
        if (!changed) {
          return current;
        }
        const merged = sanitizeSettings({ ...current, ...nextPatch });
        await saveAndBroadcastSettings(merged);
        return merged;
      });
    }

    case "SET_QUICK_BAR_PREF": {
      if (!isExtPage) {
        await assertActiveFocusedTabSender(sender, false);
      }
      return withSettingsLock(async () => {
        const current = await getSettings();
        const nextPatch: Partial<Settings> = {};
        let changed = false;
        if (
          (request.barLayout === "edge" || request.barLayout === "floating") &&
          request.barLayout !== current.barLayout
        ) {
          nextPatch.barLayout = request.barLayout;
          changed = true;
        }
        if (
          (request.depth3d === "flat" ||
            request.depth3d === "subtle" ||
            request.depth3d === "sculpted") &&
          request.depth3d !== current.depth3d
        ) {
          nextPatch.depth3d = request.depth3d;
          changed = true;
        }
        if (
          typeof request.allowCornerResize === "boolean" &&
          request.allowCornerResize !== current.allowCornerResize
        ) {
          nextPatch.allowCornerResize = request.allowCornerResize;
          changed = true;
        }
        if (
          (request.folderIconStyle === "chrome" ||
            request.folderIconStyle === "filled" ||
            request.folderIconStyle === "minimal") &&
          request.folderIconStyle !== current.folderIconStyle
        ) {
          nextPatch.folderIconStyle = request.folderIconStyle;
          changed = true;
        }
        if (
          (request.themeMode === "auto" ||
            request.themeMode === "light" ||
            request.themeMode === "dark") &&
          request.themeMode !== current.themeMode
        ) {
          nextPatch.themeMode = request.themeMode;
          changed = true;
        }
        if (!changed) {
          return current;
        }
        const merged = sanitizeSettings({ ...current, ...nextPatch });
        await saveAndBroadcastSettings(merged);
        return merged;
      });
    }

    case "TOGGLE_PIN_EXTENSION":
      return await extPower.togglePinExtension(request.id, request.pinned);

    case "CLEAR_PINNED_EXTENSIONS":
      if (!isExtPage) {
        throw new Error("Forbidden: extension page required");
      }
      return await extPower.clearPinnedExtensions();

    case "REORDER_PINNED_EXTENSIONS":
      if (!isExtPage) {
        throw new Error("Forbidden: extension page required");
      }
      return await extPower.reorderPinnedExtensions(request.orderedIds);

    case "SET_EXTENSION_SHORTCUT":
      if (!isExtPage) {
        throw new Error("Forbidden: extension page required");
      }
      return await extPower.setExtensionShortcut(request.id, request.chord, Boolean(request.force));

    case "SAVE_EXTENSION_PROFILE":
      if (!isExtPage) {
        await assertActiveFocusedTabSender(sender);
      }
      return await extPower.saveExtensionProfile(request.profile);

    case "DELETE_EXTENSION_PROFILE":
      if (!isExtPage) {
        await assertActiveFocusedTabSender(sender);
      }
      return await extPower.deleteExtensionProfile(request.profileId);

    case "APPLY_EXTENSION_PROFILE":
      if (!isExtPage) {
        await assertActiveFocusedTabSender(sender);
      }
      return await extPower.applyExtensionProfile({
        profileId: request.profileId,
        preset: request.preset,
      });

    case "UNDO_EXTENSION_PROFILE":
      if (!isExtPage) {
        await assertActiveFocusedTabSender(sender);
      }
      return await extPower.undoExtensionProfile(request.undoId);

    case "TRIGGER_EXTENSION_SHORTCUT": {
      // Only allow the active tab inside the currently OS-focused window (or extension pages)
      if (!isExtPage) {
        try {
          await assertActiveFocusedTabSender(sender, true);
        } catch (err) {
          return {
            ok: false,
            triggered: false,
            reason: "browser-not-focused",
            error:
              err instanceof Error
                ? err.message
                : "Shortcuts can only be triggered from the active tab or extension UI",
          };
        }
      }
      return await extPower.triggerExtensionShortcut(request.id, {
        delayMs: isExtPage ? request.delayMs : 0,
      });
    }

    case "OPEN_EXTENSION_POPUP": {
      if (!isExtPage) {
        try {
          await assertActiveFocusedTabSender(sender, true);
        } catch (err) {
          return {
            ok: false,
            triggered: false,
            via: "ui-automation",
            reason: "browser-not-focused",
            error:
              err instanceof Error
                ? err.message
                : "Extension popups can only be launched from the active tab or extension UI",
          };
        }
      }
      return await extPower.openExtensionPopup(request.id, {
        delayMs: isExtPage ? request.delayMs : 0,
      });
    }

    case "PING_NATIVE_BRIDGE":
      if (!isExtPage) {
        throw new Error("PING_NATIVE_BRIDGE is restricted to extension pages");
      }
      return await extPower.pingNativeBridge();

    case "GET_CUSTOM_PRESETS": {
      if (!isExtPage) {
        throw new Error("GET_CUSTOM_PRESETS is restricted to extension pages");
      }
      const stored = await adapter.loadCustomPresets();
      return sanitizeCustomPresets(stored);
    }

    case "SAVE_CUSTOM_PRESET": {
      if (!isExtPage) {
        throw new Error("SAVE_CUSTOM_PRESET is restricted to extension pages");
      }
      const rawInput = request.preset;
      if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
        throw new Error("Invalid custom preset payload");
      }
      return await withCustomPresetsLock(async () => {
        const existing = sanitizeCustomPresets(await adapter.loadCustomPresets());
        const requestedId =
          typeof rawInput.id === "string" && rawInput.id.trim().length > 0
            ? rawInput.id.trim()
            : `look-${crypto.randomUUID().slice(0, 12)}`;
        const clean = sanitizeCustomPreset({
          id: requestedId,
          name: rawInput.name,
          createdAt: Date.now(),
          patch: rawInput.patch,
        });
        if (!clean) {
          throw new Error("Preset name must be 1–40 non-empty characters");
        }
        const existingIdx = existing.findIndex((p) => p.id === clean.id);
        let next: CustomStylePreset[];
        if (existingIdx >= 0) {
          next = existing.map((p, idx) =>
            idx === existingIdx ? { ...clean, createdAt: p.createdAt } : p,
          );
        } else {
          if (existing.length >= MAX_CUSTOM_PRESETS) {
            throw new Error(`Maximum of ${MAX_CUSTOM_PRESETS} saved looks reached`);
          }
          next = [clean, ...existing];
        }
        await adapter.saveCustomPresets(next);
        const evt: BgPushEvent = { type: "CUSTOM_PRESETS_UPDATED", presets: next };
        void chrome.runtime.sendMessage(evt).catch(() => {});
        return next;
      });
    }

    case "DELETE_CUSTOM_PRESET": {
      if (!isExtPage) {
        throw new Error("DELETE_CUSTOM_PRESET is restricted to extension pages");
      }
      const targetId = typeof request.id === "string" ? request.id.trim() : "";
      return await withCustomPresetsLock(async () => {
        const existing = sanitizeCustomPresets(await adapter.loadCustomPresets());
        const next = existing.filter((p) => p.id !== targetId);
        await adapter.saveCustomPresets(next);
        const evt: BgPushEvent = { type: "CUSTOM_PRESETS_UPDATED", presets: next };
        void chrome.runtime.sendMessage(evt).catch(() => {});
        return next;
      });
    }

    default:
      throw new Error("Unknown Hover Bar request type");
  }
}

// ============================================================================
// v1.6–v1.7 Optional Management API State, Icon LRU Cache & Wakeup-Safe Listeners
// ============================================================================

const MAX_EXT_ICON_CACHE = 128;
const extIconCache = new Map<string, string | null>();
let selfIconBase64Promise: Promise<string | undefined> | null = null;
let extBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
let managementListenersAttached = false;

function hasCachedExtIcon(id: string): boolean {
  return extIconCache.has(id);
}

function getCachedExtIcon(id: string): string | undefined {
  const hit = extIconCache.get(id);
  if (hit !== undefined) {
    extIconCache.delete(id);
    extIconCache.set(id, hit);
  }
  return hit ?? undefined;
}

function setCachedExtIcon(id: string, b64: string | null): void {
  if (extIconCache.has(id)) extIconCache.delete(id);
  extIconCache.set(id, b64);
  if (extIconCache.size > MAX_EXT_ICON_CACHE) {
    const oldest = extIconCache.keys().next().value;
    if (oldest !== undefined) extIconCache.delete(oldest);
  }
}

async function getSelfIconBase64(): Promise<string | undefined> {
  if (!selfIconBase64Promise) {
    selfIconBase64Promise = (async () => {
      try {
        const res = await fetch(chrome.runtime.getURL("icons/icon-48.png"));
        if (!res.ok) return undefined;
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.byteLength === 0 || buf.byteLength > 24_000) return undefined;
        let binary = "";
        for (let i = 0; i < buf.byteLength; i++) {
          binary += String.fromCharCode(buf[i] ?? 0);
        }
        return btoa(binary);
      } catch {
        return undefined;
      }
    })();
  }
  return await selfIconBase64Promise;
}

async function buildExtensionsState(): Promise<ExtensionsStatePayload> {
  const selfId = chrome.runtime.id;
  const [permissionGranted, nativeBridgePermissionGranted, powerState, activeUndo] =
    await Promise.all([
      adapter.hasManagementPermission(),
      adapter.hasNativeMessagingPermission(),
      extPower.getPowerState(),
      extPower.getActiveUndoSummary(),
    ]);

  if (!permissionGranted) {
    return {
      permissionGranted: false,
      nativeBridgePermissionGranted,
      selfId,
      items: [],
      pinnedExtensionIds: powerState.pinnedExtensionIds,
      extensionShortcuts: powerState.extensionShortcuts,
      extensionProfiles: powerState.extensionProfiles,
      activeExtensionProfileId: powerState.activeExtensionProfileId,
      activeUndo,
    };
  }

  await ensureReady().catch(() => {});
  const rawList = (await adapter.getInstalledExtensions()).filter(
    (ext) => ext.type === "extension",
  );

  // Prioritize pinned extensions FIRST and slice to 96 BEFORE rasterizing so items 97+ are never negative-cached
  const pinnedSet = new Set(powerState.pinnedExtensionIds);
  const pinnedToRasterize: Array<{ id: string; url: string }> = [];
  const otherToRasterize: Array<{ id: string; url: string }> = [];
  for (const ext of rawList) {
    if (ext.id !== selfId && ext.iconUrl && !hasCachedExtIcon(ext.id)) {
      if (pinnedSet.has(ext.id)) {
        pinnedToRasterize.push({ id: ext.id, url: ext.iconUrl });
      } else {
        otherToRasterize.push({ id: ext.id, url: ext.iconUrl });
      }
    }
  }
  const toRasterize = [...pinnedToRasterize, ...otherToRasterize].slice(0, 96);
  if (toRasterize.length > 0) {
    const rasterized = await adapter.rasterizeExtensionIcons(toRasterize);
    for (const req of toRasterize) {
      const b64 = rasterized[req.id];
      setCachedExtIcon(req.id, typeof b64 === "string" ? b64 : null);
    }
  }

  const selfIcon = await getSelfIconBase64();
  const items: InstalledExtensionInfo[] = rawList.map((ext) => {
    const isSelf = ext.id === selfId;
    const label = ext.shortName || ext.name || "Extension";
    const shortcut = Object.hasOwn(powerState.extensionShortcuts, ext.id)
      ? powerState.extensionShortcuts[ext.id]
      : undefined;
    return {
      id: ext.id,
      name: ext.name,
      shortName: ext.shortName || ext.name,
      description: ext.description,
      version: ext.version,
      enabled: ext.enabled,
      mayDisable: isSelf ? false : ext.mayDisable,
      mayEnable: ext.mayEnable,
      isSelf,
      hasOptions:
        isSelf ||
        (ext.enabled && isSafeExtensionOptionsUrl(ext.optionsUrl, ext.id, adapter.target)),
      hasHomepage: Boolean(ext.homepageUrl && isSafeHttpUrl(ext.homepageUrl)),
      hue: wasm.hostnameHue(ext.id),
      monogram: firstGrapheme(label),
      iconBase64: isSelf ? selfIcon : getCachedExtIcon(ext.id),
      pinned: !isSelf && pinnedSet.has(ext.id),
      shortcut,
    };
  });

  return {
    permissionGranted: true,
    nativeBridgePermissionGranted,
    selfId,
    items,
    pinnedExtensionIds: powerState.pinnedExtensionIds,
    extensionShortcuts: powerState.extensionShortcuts,
    extensionProfiles: powerState.extensionProfiles,
    activeExtensionProfileId: powerState.activeExtensionProfileId,
    activeUndo,
  };
}

function scheduleExtensionsBroadcast(permissionGranted: boolean): void {
  if (extBroadcastTimer !== null) clearTimeout(extBroadcastTimer);
  extBroadcastTimer = setTimeout(() => {
    extBroadcastTimer = null;
    extStateRevision += 1;
    const msg: BgPushEvent = {
      type: "EXTENSIONS_UPDATED",
      permissionGranted,
      revision: extStateRevision,
    };
    void adapter.broadcastToTabs(msg);
    void chrome.runtime.sendMessage(msg).catch(() => {});
  }, 80);
}

function onManagementChanged(info?: chrome.management.ExtensionInfo): void {
  if (info?.id && extIconCache.get(info.id) === null) {
    extIconCache.delete(info.id);
  }
  if (extPower.isBatchInFlight()) {
    return;
  }
  void extPower
    .reconcileActiveProfileOnExternalChange()
    .catch(() => {})
    .finally(() => {
      scheduleExtensionsBroadcast(true);
    });
}

function onManagementUninstalled(id: string): void {
  extIconCache.delete(id);
  void extPower
    .handleExtensionUninstalled(id)
    .catch(() => {})
    .finally(() => {
      scheduleExtensionsBroadcast(true);
    });
}

function attachManagementListeners(): void {
  if (managementListenersAttached) return;
  if (!chrome.management?.onEnabled?.addListener) return;
  try {
    chrome.management.onEnabled.addListener(onManagementChanged);
    chrome.management.onDisabled.addListener(onManagementChanged);
    chrome.management.onInstalled.addListener(onManagementChanged);
    chrome.management.onUninstalled.addListener(onManagementUninstalled);
    managementListenersAttached = true;
  } catch {
    // Permission not yet granted
  }
}

function detachManagementListeners(): void {
  if (!managementListenersAttached) return;
  try {
    chrome.management?.onEnabled?.removeListener?.(onManagementChanged);
    chrome.management?.onDisabled?.removeListener?.(onManagementChanged);
    chrome.management?.onInstalled?.removeListener?.(onManagementChanged);
    chrome.management?.onUninstalled?.removeListener?.(onManagementUninstalled);
  } catch {
    // Ignore teardown errors
  }
  managementListenersAttached = false;
}

// Synchronous top-level registration so MV3 Service Worker wakes up on permission/extension changes
chrome.permissions?.onAdded?.addListener((perms) => {
  if (perms.permissions?.includes("management")) {
    attachManagementListeners();
    scheduleExtensionsBroadcast(true);
  } else if (perms.permissions?.includes("nativeMessaging")) {
    void adapter
      .hasManagementPermission()
      .then((granted) => scheduleExtensionsBroadcast(granted))
      .catch(() => {});
  }
});

chrome.permissions?.onRemoved?.addListener((perms) => {
  if (perms.permissions?.includes("management")) {
    detachManagementListeners();
    extIconCache.clear();
    scheduleExtensionsBroadcast(false);
  } else if (perms.permissions?.includes("nativeMessaging")) {
    void adapter
      .hasManagementPermission()
      .then((granted) => scheduleExtensionsBroadcast(granted))
      .catch(() => {});
  }
});

if (typeof chrome.management?.onEnabled?.addListener === "function") {
  attachManagementListeners();
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  // Strictly accept IPC only from our own extension runtime and non-null plain objects
  if (sender.id !== chrome.runtime.id || !message || typeof message !== "object") {
    return false;
  }
  // Ignore messages targeted strictly at the offscreen document
  if ((message as { target?: unknown }).target === "offscreen") {
    return false;
  }
  handleRequest(message as BgRequest, sender)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      sendResponse({ ok: false, error: msg });
    });
  return true;
});

adapter.subscribeBrowserTheme?.((theme) => {
  broadcastToTabsAndExtensionViews({
    type: "BROWSER_THEME_UPDATED",
    theme,
  } satisfies BgPushEvent);
});
