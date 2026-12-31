import { describe, expect, it, vi } from "vitest";
import { ExtensionPowerController } from "../../src/background/extension-power";
import type { PlatformAdapter, RawInstalledExtension } from "../../src/platform/adapter";
import {
  DEFAULT_SETTINGS,
  EXTENSION_PROFILE_UNDO_GRACE_MS,
  EXTENSION_PROFILE_UNDO_TTL_MS,
  MAX_PINNED_EXTENSIONS,
  sanitizeExtensionPowerState,
} from "../../src/shared/defaults";
import type {
  ExtensionPowerState,
  ExtensionProfileUndoRecord,
  Settings,
} from "../../src/shared/types";

const SELF_ID = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const ALPHA_ID = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const BETA_ID = "cccccccccccccccccccccccccccccccc";
const POLICY_ID = "dddddddddddddddddddddddddddddddd";

function makeMockAdapter(initialExtensions: RawInstalledExtension[]) {
  const extensions = new Map<string, RawInstalledExtension>(
    initialExtensions.map((e) => [e.id, { ...e }]),
  );
  let storedPower: Partial<ExtensionPowerState> = {};
  let storedUndo: ExtensionProfileUndoRecord[] = [];
  let mgmtGranted = true;
  let nativeGranted = false;
  let triggerResult: { ok: boolean; errorCode?: string; error?: string } = { ok: true };
  let popupResult: { ok: boolean; errorCode?: string; error?: string } = { ok: true };
  const triggeredChords: string[] = [];
  const openedPopups: Array<{ extensionName: string; shortName?: string }> = [];

  const adapter = {
    target: "chrome" as const,
    hasManagementPermission: vi.fn(async () => mgmtGranted),
    hasNativeMessagingPermission: vi.fn(async () => nativeGranted),
    getInstalledExtensions: vi.fn(async () =>
      Array.from(extensions.values()).map((e) => ({ ...e })),
    ),
    getInstalledExtension: vi.fn(async (id: string) => {
      const hit = extensions.get(id);
      return hit ? { ...hit } : null;
    }),
    setExtensionEnabled: vi.fn(async (id: string, enabled: boolean) => {
      const hit = extensions.get(id);
      if (!hit) throw new Error("Not found");
      hit.enabled = enabled;
    }),
    loadExtensionPowerState: vi.fn(async () => ({ ...storedPower })),
    saveExtensionPowerState: vi.fn(async (state: ExtensionPowerState) => {
      storedPower = structuredClone(state);
    }),
    loadExtensionProfileUndoRecords: vi.fn(async () => storedUndo.map((r) => ({ ...r }))),
    saveExtensionProfileUndoRecords: vi.fn(async (records: ExtensionProfileUndoRecord[]) => {
      storedUndo = records.map((r) => ({ ...r }));
    }),
    getOwnCommandShortcuts: vi.fn(async () => ["Alt+B", "Alt+Shift+L"]),
    pingNativeBridge: vi.fn(async () => ({
      connected: nativeGranted,
      permissionGranted: nativeGranted,
      hostVersion: nativeGranted ? "2.0.1" : undefined,
      platform: "linux" as const,
      displayServer: "x11" as const,
      accessibilityGranted: true,
    })),
    triggerExtensionShortcut: vi.fn(async (chord: { canonical: string }) => {
      triggeredChords.push(chord.canonical);
      return triggerResult;
    }),
    openExtensionPopupViaBridge: vi.fn(async (extensionName: string, shortName?: string) => {
      openedPopups.push({ extensionName, shortName });
      return popupResult;
    }),
  } as unknown as PlatformAdapter;

  return {
    adapter,
    extensions,
    triggeredChords,
    openedPopups,
    setMgmtGranted: (v: boolean) => {
      mgmtGranted = v;
    },
    setNativeGranted: (v: boolean) => {
      nativeGranted = v;
    },
    setTriggerResult: (v: { ok: boolean; errorCode?: string; error?: string }) => {
      triggerResult = v;
    },
    setPopupResult: (v: { ok: boolean; errorCode?: string; error?: string }) => {
      popupResult = v;
    },
  };
}

function makeFixtures(): RawInstalledExtension[] {
  return [
    {
      id: SELF_ID,
      name: "Hover Bar",
      shortName: "Hover Bar",
      description: "Self",
      version: "1.7.0",
      enabled: true,
      mayDisable: true,
      mayEnable: true,
      type: "extension",
    },
    {
      id: ALPHA_ID,
      name: "Alpha Ext",
      shortName: "Alpha",
      description: "Test alpha",
      version: "1.0.0",
      enabled: true,
      mayDisable: true,
      mayEnable: true,
      type: "extension",
    },
    {
      id: BETA_ID,
      name: "Beta Ext",
      shortName: "Beta",
      description: "Test beta",
      version: "1.0.0",
      enabled: true,
      mayDisable: true,
      mayEnable: true,
      type: "extension",
    },
    {
      id: POLICY_ID,
      name: "Enterprise Guard",
      shortName: "Guard",
      description: "Policy locked",
      version: "2.0.0",
      enabled: true,
      mayDisable: false,
      mayEnable: false,
      type: "extension",
    },
  ];
}

describe("v1.7 ExtensionPowerController & sanitizeExtensionPowerState", () => {
  it("sanitizes ExtensionPowerState with prototype-pollution immunity and strict caps", () => {
    const raw: Record<string, unknown> = {
      pinnedExtensionIds: [SELF_ID, ALPHA_ID, ALPHA_ID, "not-valid", BETA_ID],
      extensionShortcuts: Object.assign(Object.create(null), {
        [ALPHA_ID]: "alt+shift+k",
        [BETA_ID]: "Alt+F4",
        __proto__: "Alt+Shift+Z",
        [SELF_ID]: "Alt+Shift+M",
      }),
      extensionProfiles: [
        {
          id: "prof-dev",
          name: "  Dev\u0007\nMode  ",
          icon: "code",
          mode: "exact",
          extensionIds: [SELF_ID, ALPHA_ID, ALPHA_ID, "evil"],
        },
        {
          id: "bad id with spaces",
          name: "Ignored",
          icon: "code",
          mode: "exact",
          extensionIds: [BETA_ID],
        },
      ],
      activeExtensionProfileId: "prof-dev",
    };

    const clean = sanitizeExtensionPowerState(raw, "chrome", SELF_ID);
    expect(clean.pinnedExtensionIds).toEqual([ALPHA_ID, BETA_ID]);
    expect(clean.extensionShortcuts).toEqual({ [ALPHA_ID]: "Alt+Shift+K" });
    expect(clean.extensionProfiles).toHaveLength(1);
    expect(clean.extensionProfiles[0]?.name).toBe("DevMode");
    expect(clean.extensionProfiles[0]?.extensionIds).toEqual([ALPHA_ID]);
    expect(clean.activeExtensionProfileId).toBe("prof-dev");
  });

  it("enforces pin limits, self-protection, reorder safety, and uninstall pruning", async () => {
    const mock = makeMockAdapter(makeFixtures());
    const settings: Settings = { ...DEFAULT_SETTINGS };
    const ctrl = new ExtensionPowerController({
      adapter: mock.adapter,
      getSelfId: () => SELF_ID,
      getSettings: async () => settings,
      onStateChanged: vi.fn(),
    });

    await expect(ctrl.togglePinExtension(SELF_ID, true)).rejects.toThrow(/cannot be pinned/i);

    const pinA = await ctrl.togglePinExtension(ALPHA_ID, true);
    expect(pinA.pinned).toBe(true);
    const pinB = await ctrl.togglePinExtension(BETA_ID, true);
    expect(pinB.pinnedExtensionIds).toEqual([ALPHA_ID, BETA_ID]);

    // Reorder preserves omitted IDs rather than dropping them
    const reordered = await ctrl.reorderPinnedExtensions([BETA_ID]);
    expect(reordered.pinnedExtensionIds).toEqual([BETA_ID, ALPHA_ID]);

    // Assign shortcut and verify conflict + force steal
    const sc1 = await ctrl.setExtensionShortcut(ALPHA_ID, "alt+shift+k");
    expect(sc1.chord).toBe("Alt+Shift+K");
    await expect(ctrl.setExtensionShortcut(BETA_ID, "Alt+Shift+K")).rejects.toThrow(
      /already assigned/i,
    );
    const sc2 = await ctrl.setExtensionShortcut(BETA_ID, "Alt+Shift+K", true);
    expect(sc2.clearedConflictId).toBe(ALPHA_ID);
    expect(sc2.extensionShortcuts).toEqual({ [BETA_ID]: "Alt+Shift+K" });

    // Uninstall prunes pin & shortcut cleanly
    const pruned = await ctrl.handleExtensionUninstalled(BETA_ID);
    expect(pruned).toBe(true);
    const after = await ctrl.getPowerState();
    expect(after.pinnedExtensionIds).toEqual([ALPHA_ID]);
    expect(after.extensionShortcuts).toEqual({});
    expect(MAX_PINNED_EXTENSIONS).toBe(24);
  });

  it("applies exact/additive profiles with self-protection, policy skipping, and single-use 5s Undo", async () => {
    let clock = 100_000;
    const mock = makeMockAdapter(makeFixtures());
    const settings: Settings = { ...DEFAULT_SETTINGS };
    const ctrl = new ExtensionPowerController({
      adapter: mock.adapter,
      getSelfId: () => SELF_ID,
      getSettings: async () => settings,
      onStateChanged: vi.fn(),
      now: () => clock,
      randomId: () => "test-uuid-1",
    });

    const saved = await ctrl.saveExtensionProfile({
      name: "Focus",
      icon: "focus",
      mode: "exact",
      extensionIds: [ALPHA_ID],
    });
    expect(saved.profile.extensionIds).toEqual([ALPHA_ID]);

    // Apply Focus: Beta disabled, Alpha unchanged, Self untouched, Policy skipped
    const applied = await ctrl.applyExtensionProfile({ profileId: saved.profile.id });
    expect(applied.disabledCount).toBe(1);
    expect(applied.enabledCount).toBe(0);
    expect(applied.skippedPolicyCount).toBe(1);
    expect(applied.undoId).toBeTruthy();
    expect(mock.extensions.get(SELF_ID)?.enabled).toBe(true);
    expect(mock.extensions.get(ALPHA_ID)?.enabled).toBe(true);
    expect(mock.extensions.get(BETA_ID)?.enabled).toBe(false);
    expect(mock.extensions.get(POLICY_ID)?.enabled).toBe(true);

    // Undo within 5s restores Beta and consumes token (single-use)
    clock += 2_000;
    const undone = await ctrl.undoExtensionProfile(applied.undoId as string);
    expect(undone.ok).toBe(true);
    expect(undone.restoredCount).toBe(1);
    expect(mock.extensions.get(BETA_ID)?.enabled).toBe(true);

    const replay = await ctrl.undoExtensionProfile(applied.undoId as string);
    expect(replay.ok).toBe(false);
    expect(replay.expired).toBe(true);

    // Built-in Minimal preset disables Alpha & Beta while preserving Self & Policy
    const minimal = await ctrl.applyExtensionProfile({ preset: "minimal" });
    expect(minimal.disabledCount).toBe(2);
    expect(mock.extensions.get(SELF_ID)?.enabled).toBe(true);
    expect(mock.extensions.get(POLICY_ID)?.enabled).toBe(true);

    // Expired undo after TTL + grace fails cleanly
    clock += EXTENSION_PROFILE_UNDO_TTL_MS + EXTENSION_PROFILE_UNDO_GRACE_MS + 100;
    const expiredUndo = await ctrl.undoExtensionProfile(minimal.undoId as string);
    expect(expiredUndo.ok).toBe(false);
    expect(expiredUndo.expired).toBe(true);
  });

  it("enforces Native Shortcut Bridge permission, enabled check, and cooldown", async () => {
    let clock = 50_000;
    const mock = makeMockAdapter(makeFixtures());
    const settings: Settings = { ...DEFAULT_SETTINGS, nativeBridgeEnabled: false };
    const ctrl = new ExtensionPowerController({
      adapter: mock.adapter,
      getSelfId: () => SELF_ID,
      getSettings: async () => settings,
      onStateChanged: vi.fn(),
      now: () => clock,
    });

    await ctrl.setExtensionShortcut(ALPHA_ID, "Alt+Shift+K");

    // Disabled bridge setting -> fails closed
    const disabledRes = await ctrl.triggerExtensionShortcut(ALPHA_ID);
    expect(disabledRes.ok).toBe(false);
    expect(disabledRes.reason).toBe("bridge-disabled");

    // Bridge enabled but permission ungranted -> fails closed
    settings.nativeBridgeEnabled = true;
    const noPermRes = await ctrl.triggerExtensionShortcut(ALPHA_ID);
    expect(noPermRes.ok).toBe(false);
    expect(noPermRes.reason).toBe("permission-denied");

    // Permission granted -> dispatches canonical chord
    mock.setNativeGranted(true);
    const okRes = await ctrl.triggerExtensionShortcut(ALPHA_ID);
    expect(okRes.ok).toBe(true);
    expect(okRes.triggered).toBe(true);
    expect(mock.triggeredChords).toEqual(["Alt+Shift+K"]);

    // Immediate burst trigger -> rate limited
    clock += 100;
    const burstRes = await ctrl.triggerExtensionShortcut(ALPHA_ID);
    expect(burstRes.ok).toBe(false);
    expect(burstRes.reason).toBe("rate-limited");

    // After cooldown -> succeeds again
    clock += 400;
    const afterCooldown = await ctrl.triggerExtensionShortcut(ALPHA_ID);
    expect(afterCooldown.ok).toBe(true);
    expect(mock.triggeredChords).toEqual(["Alt+Shift+K", "Alt+Shift+K"]);
  });

  it("enforces H-1 setExtensionShortcut permission & installed checks and rejects array payloads in saveExtensionProfile", async () => {
    const mock = makeMockAdapter(makeFixtures());
    const settings: Settings = { ...DEFAULT_SETTINGS };
    const ctrl = new ExtensionPowerController({
      adapter: mock.adapter,
      getSelfId: () => SELF_ID,
      getSettings: async () => settings,
      onStateChanged: vi.fn(),
    });

    // Rejects shortcut assignment AND clearing when management permission is not granted
    mock.setMgmtGranted(false);
    await expect(ctrl.setExtensionShortcut(ALPHA_ID, "Alt+Shift+K")).rejects.toThrow(
      /management permission/i,
    );
    await expect(ctrl.setExtensionShortcut(ALPHA_ID, null)).rejects.toThrow(
      /management permission/i,
    );

    // Restoring permission still rejects non-empty chord assignment for an uninstalled extension ID
    mock.setMgmtGranted(true);
    const UNINSTALLED_ID = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
    await expect(ctrl.setExtensionShortcut(UNINSTALLED_ID, "Alt+Shift+K")).rejects.toThrow(
      /extension not found/i,
    );
    // Clearing a stale entry for an uninstalled ID remains allowed
    const cleared = await ctrl.setExtensionShortcut(UNINSTALLED_ID, null);
    expect(cleared.ok).toBe(true);
    expect(cleared.chord).toBeNull();

    // saveExtensionProfile rejects array inputs rather than coercing them as objects
    await expect(
      ctrl.saveExtensionProfile([] as unknown as Parameters<typeof ctrl.saveExtensionProfile>[0]),
    ).rejects.toThrow(/invalid extension profile payload/i);
  });

  it("enforces fail-closed checks, server-side name resolution, shared cooldown, and error mapping on openExtensionPopup", async () => {
    const fixtures = makeFixtures();
    const alphaFixture = fixtures[1];
    if (alphaFixture) {
      fixtures[1] = {
        ...alphaFixture,
        name: "Alpha\u0007\nExt",
        shortName: "Alpha",
      };
    }
    const mock = makeMockAdapter(fixtures);
    const settings: Settings = { ...DEFAULT_SETTINGS, nativeBridgeEnabled: false };
    let clock = 20_000;
    const ctrl = new ExtensionPowerController({
      adapter: mock.adapter,
      getSelfId: () => SELF_ID,
      getSettings: async () => settings,
      onStateChanged: vi.fn(),
      now: () => clock,
    });

    // Rejects invalid / self IDs
    const badId = await ctrl.openExtensionPopup("not-an-id");
    expect(badId.ok).toBe(false);
    expect(badId.reason).toBe("extension-not-found");

    const selfRes = await ctrl.openExtensionPopup(SELF_ID);
    expect(selfRes.ok).toBe(false);
    expect(selfRes.reason).toBe("extension-not-found");

    // Disabled bridge -> bridge-disabled
    const disabledRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(disabledRes.ok).toBe(false);
    expect(disabledRes.reason).toBe("bridge-disabled");

    // Bridge enabled without nativeMessaging permission -> permission-denied
    settings.nativeBridgeEnabled = true;
    const noNativeRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(noNativeRes.ok).toBe(false);
    expect(noNativeRes.reason).toBe("permission-denied");

    // Management permission revoked -> permission-denied
    mock.setNativeGranted(true);
    mock.setMgmtGranted(false);
    const noMgmtRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(noMgmtRes.ok).toBe(false);
    expect(noMgmtRes.reason).toBe("permission-denied");
    mock.setMgmtGranted(true);

    // Disabled extension -> extension-disabled
    const beta = mock.extensions.get(BETA_ID);
    if (beta) beta.enabled = false;
    const disabledExtRes = await ctrl.openExtensionPopup(BETA_ID);
    expect(disabledExtRes.ok).toBe(false);
    expect(disabledExtRes.reason).toBe("extension-disabled");

    // Valid call -> server-side sanitized name lookup & via: "ui-automation"
    const okRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(okRes).toEqual({ ok: true, triggered: true, via: "ui-automation" });
    expect(mock.openedPopups).toEqual([{ extensionName: "Alpha Ext", shortName: "Alpha" }]);

    // Shared cooldown blocks immediate follow-up shortcut OR UIA trigger
    clock += 100;
    const rateRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(rateRes.ok).toBe(false);
    expect(rateRes.reason).toBe("rate-limited");

    // Maps host error codes accurately (including MALFORMED_REQUEST from pre-2.0.1 bridges)
    clock += 400;
    mock.setPopupResult({ ok: false, errorCode: "MALFORMED_REQUEST", error: "legacy host" });
    const legacyRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(legacyRes.ok).toBe(false);
    expect(legacyRes.reason).toBe("ui-automation-unsupported");

    clock += 400;
    mock.setPopupResult({ ok: false, errorCode: "UI_AUTOMATION_UNSUPPORTED" });
    const unsupRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(unsupRes.reason).toBe("ui-automation-unsupported");

    clock += 400;
    mock.setPopupResult({ ok: false, errorCode: "EXTENSION_NOT_FOUND" });
    const notFoundRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(notFoundRes.reason).toBe("extension-not-found");

    clock += 400;
    mock.setPopupResult({ ok: false, errorCode: "BROWSER_NOT_FOCUSED" });
    const notFocusedRes = await ctrl.openExtensionPopup(ALPHA_ID);
    expect(notFocusedRes.reason).toBe("browser-not-focused");
  });
});
