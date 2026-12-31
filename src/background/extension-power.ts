import type { PlatformAdapter, RawInstalledExtension } from "../platform/adapter";
import {
  DEFAULT_EXTENSION_POWER_STATE,
  EXTENSION_PROFILE_ICONS,
  EXTENSION_PROFILE_UNDO_GRACE_MS,
  EXTENSION_PROFILE_UNDO_TTL_MS,
  isValidExtensionId,
  MAX_EXTENSION_PROFILES,
  MAX_EXTENSION_SHORTCUTS,
  MAX_PINNED_EXTENSIONS,
  MAX_PROFILE_EXTENSION_IDS,
  NATIVE_TRIGGER_COOLDOWN_MS,
  sanitizeExtensionPowerState,
  sanitizeProfileName,
} from "../shared/defaults";
import { isSafeExtensionShortcut } from "../shared/shortcuts";
import type {
  ActiveProfileUndoSummary,
  ApplyExtensionProfileResult,
  ExtensionPowerState,
  ExtensionProfile,
  ExtensionProfileIcon,
  ExtensionProfileMode,
  ExtensionProfileUndoRecord,
  NativeBridgePingResult,
  SaveExtensionProfileInput,
  Settings,
  TriggerExtensionShortcutResult,
  UndoExtensionProfileResult,
} from "../shared/types";

const MAX_UNDO_RECORDS = 3;
const PROFILE_MUTATION_CHUNK_SIZE = 4;

export interface ExtensionPowerControllerDeps {
  adapter: PlatformAdapter;
  getSelfId: () => string;
  getSettings: () => Promise<Settings>;
  onStateChanged: (permissionGranted: boolean) => void;
  now?: () => number;
  randomId?: () => string;
}

/**
 * Modular, unit-testable v1.7 domain controller for:
 * - Pinned Favorite Extensions (ordered, capped, self-protected)
 * - Per-Extension Shortcut Badges (safe allowlist, Hover Bar self-loop guard, conflict handling)
 * - Extension Profiles / Groups (`exact` / `additive` + built-in presets + chunk-of-4 batching + 5s Undo)
 * - Optional Native Shortcut Bridge dispatch (active-tab guard, server-side chord lookup, cooldown)
 */
export class ExtensionPowerController {
  private readonly deps: ExtensionPowerControllerDeps;
  private cachedState: ExtensionPowerState | null = null;
  private lockTail: Promise<void> = Promise.resolve();
  private batchDepth = 0;
  private lastSavedJson = "";
  private lastNativeTriggerAt = 0;

  constructor(deps: ExtensionPowerControllerDeps) {
    this.deps = deps;
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  private nextId(): string {
    if (this.deps.randomId) return this.deps.randomId();
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `hb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  isBatchInFlight(): boolean {
    return this.batchDepth > 0;
  }

  /** Returns true if an external `storage.local` write is NOT an echo of our own save. */
  handleExternalPowerStorageChange(rawNewValue: unknown): boolean {
    const serialized = JSON.stringify(rawNewValue ?? null);
    if (serialized && serialized === this.lastSavedJson) {
      return false;
    }
    this.cachedState = null;
    return true;
  }

  invalidateCache(): void {
    this.cachedState = null;
  }

  private withLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lockTail.then(fn, fn);
    this.lockTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async getOwnChords(): Promise<string[]> {
    const cmds = await this.deps.adapter.getOwnCommandShortcuts();
    const out = new Set<string>(["Alt+B", "Alt+Shift+L"]);
    for (const c of cmds) {
      if (c) out.add(c);
    }
    return Array.from(out);
  }

  async getPowerState(): Promise<ExtensionPowerState> {
    if (this.cachedState) return this.cachedState;
    const raw = await this.deps.adapter.loadExtensionPowerState();
    const ownChords = await this.getOwnChords();
    const sanitized = sanitizeExtensionPowerState(
      raw,
      this.deps.adapter.target,
      this.deps.getSelfId(),
      ownChords,
    );
    this.cachedState = sanitized;
    return sanitized;
  }

  private async persistPowerState(state: ExtensionPowerState): Promise<void> {
    this.cachedState = state;
    this.lastSavedJson = JSON.stringify(state);
    await this.deps.adapter.saveExtensionPowerState(state);
  }

  async getActiveUndoSummary(): Promise<ActiveProfileUndoSummary | null> {
    const records = await this.deps.adapter.loadExtensionProfileUndoRecords();
    const t = this.now();
    for (let i = records.length - 1; i >= 0; i--) {
      const rec = records[i];
      if (rec && rec.expiresAt > t) {
        return {
          undoId: rec.undoId,
          profileId: rec.profileId,
          profileName: rec.profileName,
          expiresAt: rec.expiresAt,
        };
      }
    }
    return null;
  }

  async togglePinExtension(
    id: string,
    explicitPinned?: boolean,
  ): Promise<{ ok: true; id: string; pinned: boolean; pinnedExtensionIds: string[] }> {
    return await this.withLock(async () => {
      const target = this.deps.adapter.target;
      const selfId = this.deps.getSelfId();
      if (!isValidExtensionId(id, target)) {
        throw new Error("Invalid extension ID");
      }
      if (id === selfId) {
        throw new Error("Hover Bar cannot be pinned to its own extensions strip");
      }

      const state = await this.getPowerState();
      const currentlyPinned = state.pinnedExtensionIds.includes(id);
      const nextPinned = typeof explicitPinned === "boolean" ? explicitPinned : !currentlyPinned;

      if (nextPinned === currentlyPinned) {
        return {
          ok: true,
          id,
          pinned: currentlyPinned,
          pinnedExtensionIds: [...state.pinnedExtensionIds],
        };
      }

      let nextPinnedIds: string[];
      if (nextPinned) {
        const granted = await this.deps.adapter.hasManagementPermission();
        if (!granted) {
          throw new Error("Optional management permission not granted");
        }
        const info = await this.deps.adapter.getInstalledExtension(id);
        if (info?.type !== "extension") {
          throw new Error("Extension not found");
        }
        if (state.pinnedExtensionIds.length >= MAX_PINNED_EXTENSIONS) {
          throw new Error(`Maximum of ${MAX_PINNED_EXTENSIONS} pinned extensions reached`);
        }
        nextPinnedIds = [...state.pinnedExtensionIds, id];
      } else {
        nextPinnedIds = state.pinnedExtensionIds.filter((x) => x !== id);
      }

      const nextState: ExtensionPowerState = {
        ...state,
        pinnedExtensionIds: nextPinnedIds,
      };
      await this.persistPowerState(nextState);
      this.deps.onStateChanged(await this.deps.adapter.hasManagementPermission());
      return {
        ok: true,
        id,
        pinned: nextPinned,
        pinnedExtensionIds: nextPinnedIds,
      };
    });
  }

  async clearPinnedExtensions(): Promise<{ ok: true; pinnedExtensionIds: string[] }> {
    return await this.withLock(async () => {
      const state = await this.getPowerState();
      if (state.pinnedExtensionIds.length === 0) {
        return { ok: true, pinnedExtensionIds: [] };
      }
      await this.persistPowerState({
        ...state,
        pinnedExtensionIds: [],
      });
      this.deps.onStateChanged(await this.deps.adapter.hasManagementPermission());
      return { ok: true, pinnedExtensionIds: [] };
    });
  }

  async reorderPinnedExtensions(
    orderedIds: string[],
  ): Promise<{ ok: true; pinnedExtensionIds: string[] }> {
    return await this.withLock(async () => {
      if (!Array.isArray(orderedIds)) {
        throw new Error("Invalid pinned order");
      }
      const state = await this.getPowerState();
      const currentSet = new Set(state.pinnedExtensionIds);
      const next: string[] = [];
      const seen = new Set<string>();
      for (const candidate of orderedIds) {
        if (typeof candidate !== "string") continue;
        if (!currentSet.has(candidate) || seen.has(candidate)) continue;
        seen.add(candidate);
        next.push(candidate);
      }
      // Preserve any pinned IDs omitted due to concurrent updates
      for (const existing of state.pinnedExtensionIds) {
        if (!seen.has(existing)) {
          seen.add(existing);
          next.push(existing);
        }
      }
      const nextState: ExtensionPowerState = {
        ...state,
        pinnedExtensionIds: next,
      };
      await this.persistPowerState(nextState);
      this.deps.onStateChanged(await this.deps.adapter.hasManagementPermission());
      return { ok: true, pinnedExtensionIds: next };
    });
  }

  async setExtensionShortcut(
    id: string,
    rawChord: string | null,
    force = false,
  ): Promise<{
    ok: true;
    id: string;
    chord: string | null;
    extensionShortcuts: Record<string, string>;
    clearedConflictId?: string;
  }> {
    return await this.withLock(async () => {
      const granted = await this.deps.adapter.hasManagementPermission();
      if (!granted) {
        throw new Error("Optional management permission not granted");
      }
      if (rawChord !== null && typeof rawChord !== "string") {
        throw new Error("Invalid shortcut chord");
      }
      const target = this.deps.adapter.target;
      const selfId = this.deps.getSelfId();
      if (!isValidExtensionId(id, target)) {
        throw new Error("Invalid extension ID");
      }
      if (id === selfId) {
        throw new Error("Hover Bar shortcuts are managed in Chrome Extensions Shortcuts");
      }

      const state = await this.getPowerState();
      const nextMap: Record<string, string> = Object.create(null);
      for (const [k, v] of Object.entries(state.extensionShortcuts)) {
        nextMap[k] = v;
      }

      if (rawChord === null || rawChord.trim() === "") {
        delete nextMap[id];
        const plain: Record<string, string> = {};
        for (const [k, v] of Object.entries(nextMap)) plain[k] = v;
        await this.persistPowerState({ ...state, extensionShortcuts: plain });
        this.deps.onStateChanged(await this.deps.adapter.hasManagementPermission());
        return { ok: true, id, chord: null, extensionShortcuts: plain };
      }

      const info = await this.deps.adapter.getInstalledExtension(id);
      if (info?.type !== "extension") {
        throw new Error("Extension not found");
      }

      const ownChords = await this.getOwnChords();
      const check = isSafeExtensionShortcut(rawChord, ownChords);
      if (!check.safe) {
        throw new Error(check.message);
      }
      const canonical = check.chord.canonical;

      if (!Object.hasOwn(nextMap, id) && Object.keys(nextMap).length >= MAX_EXTENSION_SHORTCUTS) {
        throw new Error(`Maximum of ${MAX_EXTENSION_SHORTCUTS} saved shortcuts reached`);
      }

      let clearedConflictId: string | undefined;
      for (const [otherId, otherChord] of Object.entries(nextMap)) {
        if (otherId !== id && otherChord === canonical) {
          if (!force) {
            throw new Error(`Shortcut ${canonical} is already assigned to another extension`);
          }
          delete nextMap[otherId];
          clearedConflictId = otherId;
        }
      }

      nextMap[id] = canonical;
      const plain: Record<string, string> = {};
      for (const [k, v] of Object.entries(nextMap)) plain[k] = v;

      await this.persistPowerState({ ...state, extensionShortcuts: plain });
      this.deps.onStateChanged(await this.deps.adapter.hasManagementPermission());
      return {
        ok: true,
        id,
        chord: canonical,
        extensionShortcuts: plain,
        clearedConflictId,
      };
    });
  }

  async saveExtensionProfile(input: SaveExtensionProfileInput): Promise<{
    ok: true;
    profile: ExtensionProfile;
    extensionProfiles: ExtensionProfile[];
  }> {
    return await this.withLock(async () => {
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("Invalid extension profile payload");
      }
      const target = this.deps.adapter.target;
      const selfId = this.deps.getSelfId();
      const name = sanitizeProfileName(input.name);
      if (!name) {
        throw new Error("Profile name cannot be empty");
      }
      const icon: ExtensionProfileIcon = EXTENSION_PROFILE_ICONS.has(input.icon)
        ? input.icon
        : "layers";
      const mode: ExtensionProfileMode = input.mode === "additive" ? "additive" : "exact";

      let extensionIds: string[] = [];
      if (input.captureCurrentEnabled) {
        const granted = await this.deps.adapter.hasManagementPermission();
        if (!granted) {
          throw new Error("Optional management permission not granted");
        }
        const installed = (await this.deps.adapter.getInstalledExtensions()).filter(
          (ext) => ext.type === "extension" && ext.id !== selfId && ext.enabled,
        );
        extensionIds = installed
          .map((e) => e.id)
          .filter((id) => isValidExtensionId(id, target))
          .slice(0, MAX_PROFILE_EXTENSION_IDS);
      } else if (Array.isArray(input.extensionIds)) {
        const seen = new Set<string>();
        for (const rawId of input.extensionIds) {
          if (extensionIds.length >= MAX_PROFILE_EXTENSION_IDS) break;
          if (typeof rawId !== "string") continue;
          const clean = rawId.trim();
          if (!isValidExtensionId(clean, target) || clean === selfId || seen.has(clean)) continue;
          seen.add(clean);
          extensionIds.push(clean);
        }
      }

      const state = await this.getPowerState();
      const t = this.now();
      const existingIdx =
        typeof input.id === "string" && input.id.trim().length > 0
          ? state.extensionProfiles.findIndex((p) => p.id === input.id?.trim())
          : -1;

      let profile: ExtensionProfile;
      let nextProfiles: ExtensionProfile[];

      const existing = existingIdx >= 0 ? state.extensionProfiles[existingIdx] : undefined;
      if (existing) {
        profile = {
          id: existing.id,
          name,
          icon,
          mode,
          extensionIds,
          createdAt: existing.createdAt,
          updatedAt: t,
        };
        nextProfiles = [...state.extensionProfiles];
        nextProfiles[existingIdx] = profile;
      } else {
        if (state.extensionProfiles.length >= MAX_EXTENSION_PROFILES) {
          throw new Error(`Maximum of ${MAX_EXTENSION_PROFILES} profiles reached`);
        }
        const newId = `prof-${this.nextId()
          .replace(/[^A-Za-z0-9_-]/g, "")
          .slice(0, 48)}`;
        profile = {
          id: newId,
          name,
          icon,
          mode,
          extensionIds,
          createdAt: t,
          updatedAt: t,
        };
        nextProfiles = [...state.extensionProfiles, profile];
      }

      const nextActiveId =
        input.captureCurrentEnabled && existingIdx < 0
          ? profile.id
          : state.activeExtensionProfileId;

      await this.persistPowerState({
        ...state,
        extensionProfiles: nextProfiles,
        activeExtensionProfileId: nextActiveId,
      });
      this.deps.onStateChanged(await this.deps.adapter.hasManagementPermission());
      return { ok: true, profile, extensionProfiles: nextProfiles };
    });
  }

  async deleteExtensionProfile(profileId: string): Promise<{
    ok: true;
    profileId: string;
    extensionProfiles: ExtensionProfile[];
    activeExtensionProfileId: string | null;
  }> {
    return await this.withLock(async () => {
      if (typeof profileId !== "string" || profileId.trim().length === 0) {
        throw new Error("Invalid profile ID");
      }
      const state = await this.getPowerState();
      const nextProfiles = state.extensionProfiles.filter((p) => p.id !== profileId);
      const nextActive =
        state.activeExtensionProfileId === profileId ? null : state.activeExtensionProfileId;
      await this.persistPowerState({
        ...state,
        extensionProfiles: nextProfiles,
        activeExtensionProfileId: nextActive,
      });
      this.deps.onStateChanged(await this.deps.adapter.hasManagementPermission());
      return {
        ok: true,
        profileId,
        extensionProfiles: nextProfiles,
        activeExtensionProfileId: nextActive,
      };
    });
  }

  private async runSetEnabledChunked(
    mutations: Array<{ id: string; nextEnabled: boolean; prevEnabled: boolean }>,
  ): Promise<{
    succeeded: Array<{ id: string; nextEnabled: boolean; prevEnabled: boolean }>;
    failedCount: number;
  }> {
    const succeeded: Array<{ id: string; nextEnabled: boolean; prevEnabled: boolean }> = [];
    let failedCount = 0;

    for (let i = 0; i < mutations.length; i += PROFILE_MUTATION_CHUNK_SIZE) {
      const chunk = mutations.slice(i, i + PROFILE_MUTATION_CHUNK_SIZE);
      const results = await Promise.allSettled(
        chunk.map((m) => this.deps.adapter.setExtensionEnabled(m.id, m.nextEnabled)),
      );
      for (let j = 0; j < chunk.length; j++) {
        const mut = chunk[j];
        if (!mut) continue;
        if (results[j]?.status === "fulfilled") {
          succeeded.push(mut);
        } else {
          failedCount += 1;
        }
      }
    }
    return { succeeded, failedCount };
  }

  async applyExtensionProfile(opts: {
    profileId?: string;
    preset?: "minimal" | "all-on";
  }): Promise<ApplyExtensionProfileResult> {
    return await this.withLock(async () => {
      const granted = await this.deps.adapter.hasManagementPermission();
      if (!granted) {
        throw new Error("Optional management permission not granted");
      }
      const selfId = this.deps.getSelfId();
      const state = await this.getPowerState();
      const installed = (await this.deps.adapter.getInstalledExtensions()).filter(
        (ext) => ext.type === "extension",
      );

      let targetId: string;
      let targetName: string;
      let mode: ExtensionProfileMode;
      let targetIdsSet: Set<string>;
      let isBuiltInPreset = false;

      if (opts.preset === "minimal") {
        isBuiltInPreset = true;
        targetId = "preset:minimal";
        targetName = "Minimal — All Off";
        mode = "exact";
        targetIdsSet = new Set();
      } else if (opts.preset === "all-on") {
        isBuiltInPreset = true;
        targetId = "preset:all-on";
        targetName = "Restore All On";
        mode = "additive";
        targetIdsSet = new Set(installed.filter((e) => e.id !== selfId).map((e) => e.id));
      } else {
        const profile = state.extensionProfiles.find((p) => p.id === opts.profileId);
        if (!profile) {
          throw new Error("Extension profile not found");
        }
        targetId = profile.id;
        targetName = profile.name;
        mode = profile.mode;
        targetIdsSet = new Set(profile.extensionIds.filter((id) => id !== selfId));
      }

      const installedById = new Map<string, RawInstalledExtension>();
      for (const ext of installed) {
        installedById.set(ext.id, ext);
      }

      let skippedMissingCount = 0;
      for (const id of targetIdsSet) {
        if (!installedById.has(id)) skippedMissingCount += 1;
      }

      let skippedPolicyCount = 0;
      let unchangedCount = 0;
      const planned: Array<{ id: string; nextEnabled: boolean; prevEnabled: boolean }> = [];

      for (const ext of installed) {
        // Hard self-protection: never disable or mutate Hover Bar itself
        if (ext.id === selfId) continue;

        const wantInProfile = targetIdsSet.has(ext.id);
        let desired: boolean | null = null;
        if (mode === "exact") {
          desired = wantInProfile;
        } else if (wantInProfile) {
          desired = true;
        }

        if (desired === null) continue;
        if (ext.enabled === desired) {
          unchangedCount += 1;
          continue;
        }
        if (!ext.mayDisable || (desired && !ext.mayEnable)) {
          skippedPolicyCount += 1;
          continue;
        }
        planned.push({ id: ext.id, nextEnabled: desired, prevEnabled: ext.enabled });
      }

      const nextActiveProfileId = isBuiltInPreset ? null : targetId;

      if (planned.length === 0) {
        await this.persistPowerState({
          ...state,
          activeExtensionProfileId: nextActiveProfileId,
        });
        this.deps.onStateChanged(true);
        return {
          ok: true,
          profileId: targetId,
          profileName: targetName,
          enabledCount: 0,
          disabledCount: 0,
          changedCount: 0,
          unchangedCount,
          skippedPolicyCount,
          skippedMissingCount,
          failedCount: 0,
          undoId: null,
          undoExpiresAt: null,
          activeExtensionProfileId: nextActiveProfileId,
        };
      }

      const t = this.now();
      const undoId = this.nextId();
      const undoExpiresAt = t + EXTENSION_PROFILE_UNDO_TTL_MS;
      const initialPreviousStates: Record<string, boolean> = {};
      for (const m of planned) {
        initialPreviousStates[m.id] = m.prevEnabled;
      }

      const undoRecord: ExtensionProfileUndoRecord = {
        undoId,
        profileId: targetId,
        profileName: targetName,
        previousStates: initialPreviousStates,
        previousActiveProfileId: state.activeExtensionProfileId,
        createdAt: t,
        expiresAt: undoExpiresAt,
      };

      // Persist undo snapshot BEFORE mutating for MV3 SW crash safety
      const existingUndo = (await this.deps.adapter.loadExtensionProfileUndoRecords()).filter(
        (r) => r.expiresAt + EXTENSION_PROFILE_UNDO_GRACE_MS > t,
      );
      const nextUndoList = [...existingUndo, undoRecord].slice(-MAX_UNDO_RECORDS);
      await this.deps.adapter.saveExtensionProfileUndoRecords(nextUndoList);

      this.batchDepth += 1;
      let enabledCount = 0;
      let disabledCount = 0;
      let failedCount = 0;
      let succeeded: Array<{ id: string; nextEnabled: boolean; prevEnabled: boolean }> = [];
      try {
        const res = await this.runSetEnabledChunked(planned);
        succeeded = res.succeeded;
        failedCount = res.failedCount;
        for (const s of succeeded) {
          if (s.nextEnabled) enabledCount += 1;
          else disabledCount += 1;
        }
      } finally {
        this.batchDepth = Math.max(0, this.batchDepth - 1);
      }

      const changedCount = enabledCount + disabledCount;
      let finalUndoId: string | null = undoId;
      let finalUndoExpiresAt: number | null = undoExpiresAt;

      if (failedCount > 0) {
        const records = await this.deps.adapter.loadExtensionProfileUndoRecords();
        if (changedCount === 0) {
          finalUndoId = null;
          finalUndoExpiresAt = null;
          await this.deps.adapter.saveExtensionProfileUndoRecords(
            records.filter((r) => r.undoId !== undoId),
          );
        } else {
          const actualPrev: Record<string, boolean> = {};
          for (const s of succeeded) {
            actualPrev[s.id] = s.prevEnabled;
          }
          await this.deps.adapter.saveExtensionProfileUndoRecords(
            records.map((r) => (r.undoId === undoId ? { ...r, previousStates: actualPrev } : r)),
          );
        }
      }

      const persistedActiveId =
        changedCount > 0 || failedCount === 0
          ? nextActiveProfileId
          : state.activeExtensionProfileId;
      await this.persistPowerState({
        ...state,
        activeExtensionProfileId: persistedActiveId,
      });
      this.deps.onStateChanged(true);

      return {
        ok: true,
        profileId: targetId,
        profileName: targetName,
        enabledCount,
        disabledCount,
        changedCount,
        unchangedCount,
        skippedPolicyCount,
        skippedMissingCount,
        failedCount,
        undoId: finalUndoId,
        undoExpiresAt: finalUndoExpiresAt,
        activeExtensionProfileId: persistedActiveId,
      };
    });
  }

  async undoExtensionProfile(undoId: string): Promise<UndoExtensionProfileResult> {
    return await this.withLock(async () => {
      const granted = await this.deps.adapter.hasManagementPermission();
      if (!granted) {
        throw new Error("Optional management permission not granted");
      }
      if (typeof undoId !== "string" || undoId.trim().length === 0) {
        return {
          ok: false,
          expired: true,
          restoredCount: 0,
          failedCount: 0,
          activeExtensionProfileId: (await this.getPowerState()).activeExtensionProfileId,
        };
      }

      const t = this.now();
      const records = await this.deps.adapter.loadExtensionProfileUndoRecords();
      const record = records.find((r) => r.undoId === undoId);
      const remaining = records.filter(
        (r) => r.undoId !== undoId && r.expiresAt + EXTENSION_PROFILE_UNDO_GRACE_MS > t,
      );
      await this.deps.adapter.saveExtensionProfileUndoRecords(remaining);

      const state = await this.getPowerState();
      if (!record || t > record.expiresAt + EXTENSION_PROFILE_UNDO_GRACE_MS) {
        return {
          ok: false,
          expired: true,
          restoredCount: 0,
          failedCount: 0,
          activeExtensionProfileId: state.activeExtensionProfileId,
        };
      }

      const selfId = this.deps.getSelfId();
      const installed = (await this.deps.adapter.getInstalledExtensions()).filter(
        (ext) => ext.type === "extension",
      );
      const installedById = new Map<string, RawInstalledExtension>();
      for (const ext of installed) installedById.set(ext.id, ext);

      const planned: Array<{ id: string; nextEnabled: boolean; prevEnabled: boolean }> = [];
      for (const [id, prevEnabled] of Object.entries(record.previousStates)) {
        if (id === selfId) continue;
        const ext = installedById.get(id);
        if (!ext) continue;
        if (ext.enabled === prevEnabled) continue;
        if (!ext.mayDisable || (prevEnabled && !ext.mayEnable)) continue;
        planned.push({ id, nextEnabled: prevEnabled, prevEnabled: ext.enabled });
      }

      this.batchDepth += 1;
      let restoredCount = 0;
      let failedCount = 0;
      try {
        const res = await this.runSetEnabledChunked(planned);
        restoredCount = res.succeeded.length;
        failedCount = res.failedCount;
      } finally {
        this.batchDepth = Math.max(0, this.batchDepth - 1);
      }

      const prevActiveValid =
        record.previousActiveProfileId &&
        state.extensionProfiles.some((p) => p.id === record.previousActiveProfileId)
          ? record.previousActiveProfileId
          : null;

      await this.persistPowerState({
        ...state,
        activeExtensionProfileId: prevActiveValid,
      });
      this.deps.onStateChanged(true);

      return {
        ok: true,
        restoredCount,
        failedCount,
        activeExtensionProfileId: prevActiveValid,
      };
    });
  }

  async reconcileActiveProfileOnExternalChange(): Promise<boolean> {
    if (this.batchDepth > 0) return false;
    return await this.withLock(async () => {
      if (this.batchDepth > 0) return false;
      const state = await this.getPowerState();
      if (!state.activeExtensionProfileId) return false;
      const profile = state.extensionProfiles.find((p) => p.id === state.activeExtensionProfileId);
      if (!profile) {
        await this.persistPowerState({ ...state, activeExtensionProfileId: null });
        return true;
      }

      const granted = await this.deps.adapter.hasManagementPermission();
      if (!granted) return false;

      const selfId = this.deps.getSelfId();
      const installed = (await this.deps.adapter.getInstalledExtensions()).filter(
        (ext) => ext.type === "extension" && ext.id !== selfId && ext.mayDisable,
      );
      const targetSet = new Set(profile.extensionIds);
      let stillMatches = true;
      for (const ext of installed) {
        if (profile.mode === "exact") {
          const want = targetSet.has(ext.id);
          if (want && !ext.enabled && ext.mayEnable) {
            stillMatches = false;
            break;
          }
          if (!want && ext.enabled) {
            stillMatches = false;
            break;
          }
        } else if (targetSet.has(ext.id) && !ext.enabled && ext.mayEnable) {
          stillMatches = false;
          break;
        }
      }

      if (!stillMatches) {
        await this.persistPowerState({ ...state, activeExtensionProfileId: null });
        return true;
      }
      return false;
    });
  }

  async handleExtensionUninstalled(id: string): Promise<boolean> {
    return await this.withLock(async () => {
      const state = await this.getPowerState();
      const hadPin = state.pinnedExtensionIds.includes(id);
      const hadShortcut = Object.hasOwn(state.extensionShortcuts, id);
      if (!hadPin && !hadShortcut) return false;

      const nextShortcuts: Record<string, string> = {};
      for (const [k, v] of Object.entries(state.extensionShortcuts)) {
        if (k !== id) nextShortcuts[k] = v;
      }
      await this.persistPowerState({
        ...state,
        pinnedExtensionIds: state.pinnedExtensionIds.filter((x) => x !== id),
        extensionShortcuts: nextShortcuts,
      });
      return true;
    });
  }

  async pingNativeBridge(): Promise<NativeBridgePingResult> {
    return await this.deps.adapter.pingNativeBridge();
  }

  async triggerExtensionShortcut(
    id: string,
    opts?: { delayMs?: number },
  ): Promise<TriggerExtensionShortcutResult> {
    const target = this.deps.adapter.target;
    const selfId = this.deps.getSelfId();
    if (!isValidExtensionId(id, target) || id === selfId) {
      return { ok: false, triggered: false, reason: "no-shortcut", error: "Invalid extension ID" };
    }

    const state = await this.getPowerState();
    const rawChord = Object.hasOwn(state.extensionShortcuts, id)
      ? state.extensionShortcuts[id]
      : undefined;
    if (!rawChord) {
      return {
        ok: false,
        triggered: false,
        reason: "no-shortcut",
        error: "No shortcut assigned for this extension",
      };
    }

    const ownChords = await this.getOwnChords();
    const check = isSafeExtensionShortcut(rawChord, ownChords);
    if (!check.safe) {
      return {
        ok: false,
        triggered: false,
        chord: rawChord,
        reason: "unsafe-chord",
        error: check.message,
      };
    }

    const settings = await this.deps.getSettings();
    if (!settings.nativeBridgeEnabled) {
      return {
        ok: false,
        triggered: false,
        chord: check.chord.canonical,
        reason: "bridge-disabled",
        error: "Native Shortcut Bridge is disabled in Settings",
      };
    }

    const hasNative = await this.deps.adapter.hasNativeMessagingPermission();
    if (!hasNative) {
      return {
        ok: false,
        triggered: false,
        chord: check.chord.canonical,
        reason: "permission-denied",
        error: "Optional nativeMessaging permission is not granted",
      };
    }

    const hasMgmt = await this.deps.adapter.hasManagementPermission();
    if (!hasMgmt) {
      return {
        ok: false,
        triggered: false,
        chord: check.chord.canonical,
        reason: "permission-denied",
        error: "Optional management permission is not granted",
      };
    }

    const info = await this.deps.adapter.getInstalledExtension(id);
    if (info?.type !== "extension" || !info.enabled) {
      return {
        ok: false,
        triggered: false,
        chord: check.chord.canonical,
        reason: "extension-disabled",
        error: "Extension must be enabled before launching its shortcut",
      };
    }

    const t = this.now();
    if (t - this.lastNativeTriggerAt < NATIVE_TRIGGER_COOLDOWN_MS) {
      return {
        ok: false,
        triggered: false,
        chord: check.chord.canonical,
        reason: "rate-limited",
        error: "Please wait a moment before triggering another shortcut",
      };
    }
    this.lastNativeTriggerAt = t;

    // Optional bounded focus-handoff delay (e.g. 90ms after Popup closes so Chrome regains OS focus)
    const delayMs =
      typeof opts?.delayMs === "number" && Number.isFinite(opts.delayMs)
        ? Math.max(0, Math.min(250, Math.round(opts.delayMs)))
        : 0;
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    const res = await this.deps.adapter.triggerExtensionShortcut(check.chord);
    if (res.ok) {
      return { ok: true, triggered: true, via: "shortcut", chord: check.chord.canonical };
    }

    const code = res.errorCode ?? "DISPATCH_FAILED";
    let reason: TriggerExtensionShortcutResult["reason"] = "host-error";
    if (code === "PERMISSION_DENIED") reason = "permission-denied";
    else if (code === "HOST_NOT_FOUND") reason = "bridge-unavailable";
    else if (code === "ACCESSIBILITY_DENIED") reason = "accessibility-denied";
    else if (code === "WAYLAND_UNSUPPORTED") reason = "wayland-unsupported";
    else if (code === "BROWSER_NOT_FOCUSED") reason = "browser-not-focused";
    else if (code === "RATE_LIMITED") reason = "rate-limited";
    else if (
      code === "BLOCKED_CHORD" ||
      code === "INVALID_SHORTCUT" ||
      code === "UNSUPPORTED_MODIFIER"
    ) {
      reason = "unsafe-chord";
    } else if (code === "TIMEOUT") reason = "timeout";

    return {
      ok: false,
      triggered: false,
      via: "shortcut",
      chord: check.chord.canonical,
      reason,
      error: res.error || code,
    };
  }

  /**
   * Zero-shortcut extension popup launcher (GitHub Issue #3):
   * Uses the local companion host's Windows UI Automation (`IUIAutomation`) to invoke
   * the target extension's toolbar button (or open Chrome's Extensions menu and invoke
   * its row action) using the authoritative `chrome.management` extension name looked up
   * strictly inside the Service Worker.
   */
  async openExtensionPopup(
    id: string,
    opts?: { delayMs?: number },
  ): Promise<TriggerExtensionShortcutResult> {
    const target = this.deps.adapter.target;
    const selfId = this.deps.getSelfId();
    if (!isValidExtensionId(id, target) || id === selfId) {
      return {
        ok: false,
        triggered: false,
        via: "ui-automation",
        reason: "extension-not-found",
        error: "Invalid extension ID",
      };
    }

    const settings = await this.deps.getSettings();
    if (!settings.nativeBridgeEnabled) {
      return {
        ok: false,
        triggered: false,
        via: "ui-automation",
        reason: "bridge-disabled",
        error: "Native Bridge is disabled in Settings",
      };
    }

    const hasNative = await this.deps.adapter.hasNativeMessagingPermission();
    if (!hasNative) {
      return {
        ok: false,
        triggered: false,
        via: "ui-automation",
        reason: "permission-denied",
        error: "Optional nativeMessaging permission is not granted",
      };
    }

    const hasMgmt = await this.deps.adapter.hasManagementPermission();
    if (!hasMgmt) {
      return {
        ok: false,
        triggered: false,
        via: "ui-automation",
        reason: "permission-denied",
        error: "Optional management permission is not granted",
      };
    }

    const info = await this.deps.adapter.getInstalledExtension(id);
    if (info?.type !== "extension" || !info.enabled) {
      return {
        ok: false,
        triggered: false,
        via: "ui-automation",
        reason: "extension-disabled",
        error: "Extension must be enabled before opening its popup",
      };
    }

    const sanitizeLabel = (raw: string): string => {
      let out = "";
      let prevSpace = false;
      for (const ch of raw) {
        const code = ch.codePointAt(0) ?? 0;
        const isCtrl = code < 0x20 || (code >= 0x7f && code <= 0x9f);
        if (isCtrl) {
          if (!prevSpace) {
            out += " ";
            prevSpace = true;
          }
        } else {
          out += ch;
          prevSpace = false;
        }
      }
      return Array.from(out.trim()).slice(0, 128).join("").trim();
    };

    const extensionName = sanitizeLabel(info.name);
    const shortName = sanitizeLabel(info.shortName);
    if (!extensionName) {
      return {
        ok: false,
        triggered: false,
        via: "ui-automation",
        reason: "extension-not-found",
        error: "Extension display name is unavailable",
      };
    }

    const t = this.now();
    if (t - this.lastNativeTriggerAt < NATIVE_TRIGGER_COOLDOWN_MS) {
      return {
        ok: false,
        triggered: false,
        via: "ui-automation",
        reason: "rate-limited",
        error: "Please wait a moment before launching another extension",
      };
    }
    this.lastNativeTriggerAt = t;

    const delayMs =
      typeof opts?.delayMs === "number" && Number.isFinite(opts.delayMs)
        ? Math.max(0, Math.min(250, Math.round(opts.delayMs)))
        : 0;
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    const res = await this.deps.adapter.openExtensionPopupViaBridge(
      extensionName,
      shortName && shortName !== extensionName ? shortName : undefined,
    );
    if (res.ok) {
      return { ok: true, triggered: true, via: "ui-automation" };
    }

    const code = res.errorCode ?? "DISPATCH_FAILED";
    let reason: TriggerExtensionShortcutResult["reason"] = "host-error";
    if (code === "PERMISSION_DENIED") reason = "permission-denied";
    else if (code === "HOST_NOT_FOUND") reason = "bridge-unavailable";
    else if (code === "UI_AUTOMATION_UNSUPPORTED" || code === "MALFORMED_REQUEST") {
      reason = "ui-automation-unsupported";
    } else if (code === "EXTENSION_NOT_FOUND") reason = "extension-not-found";
    else if (code === "BROWSER_NOT_FOCUSED") reason = "browser-not-focused";
    else if (code === "RATE_LIMITED") reason = "rate-limited";
    else if (code === "TIMEOUT") reason = "timeout";

    return {
      ok: false,
      triggered: false,
      via: "ui-automation",
      reason,
      error: res.error || code,
    };
  }
}

export function createDefaultExtensionPowerState(): ExtensionPowerState {
  return {
    ...DEFAULT_EXTENSION_POWER_STATE,
    pinnedExtensionIds: [],
    extensionShortcuts: {},
    extensionProfiles: [],
  };
}
