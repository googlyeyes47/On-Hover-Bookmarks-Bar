import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CUSTOM_PRESET_VISUAL_KEYS,
  DEFAULT_SETTINGS,
  extractVisualStylePatch,
  MAX_CUSTOM_PRESET_NAME_LEN,
  MAX_CUSTOM_PRESETS,
  sanitizeCustomPreset,
  sanitizeCustomPresetName,
  sanitizeCustomPresets,
  sanitizeSettings,
} from "../../src/shared/defaults";
import {
  applyStudioThemeToDocument,
  folderIconShapes,
  resolveStudioTheme,
} from "../../src/shared/dom";
import type {
  FolderIconStyle,
  FontWeightMode,
  MenuItemDensity,
  ResolvedStudioTheme,
  Settings,
  StudioThemeMode,
} from "../../src/shared/types";
import { HoverBarWasmEngine, type IndexableBookmark } from "../../src/shared/wasm-client";

const ALLOWED_SVG_TAGS = new Set(["path", "circle", "rect", "line", "polyline", "polygon"]);

describe("v2.0 Chrome manifest hygiene", () => {
  it("enforces version 2.0.0, concise description <= 132 chars, minimal permissions, and zero web_accessible_resources", () => {
    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), "manifests/chrome.json"), "utf8"),
    ) as {
      manifest_version: number;
      version: string;
      description: string;
      permissions: string[];
      optional_permissions: string[];
      web_accessible_resources?: unknown;
    };

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.version).toBe("2.0.0");
    expect(manifest.description.length).toBeGreaterThan(0);
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    expect(manifest.permissions).toEqual(["bookmarks", "favicon", "storage", "scripting"]);
    expect(manifest.permissions).not.toContain("tabs");
    expect(manifest.optional_permissions).toEqual(["management", "offscreen", "nativeMessaging"]);
    expect(manifest.web_accessible_resources).toBeUndefined();
  });
});

describe("v2.0 DEFAULT_SETTINGS & storage.sync budget", () => {
  it("defines all 11 new v2.0 fields with exact documented defaults", () => {
    expect(DEFAULT_SETTINGS.studioTheme).toBe("warm-obsidian");
    expect(DEFAULT_SETTINGS.fontWeight).toBe("normal");
    expect(DEFAULT_SETTINGS.itemRadiusPx).toBe(8);
    expect(DEFAULT_SETTINGS.showFavicons).toBe(true);
    expect(DEFAULT_SETTINGS.folderIconStyle).toBe("chrome");
    expect(DEFAULT_SETTINGS.barBorderWidthPx).toBe(1);
    expect(DEFAULT_SETTINGS.floatingOffsetYPx).toBe(8);
    expect(DEFAULT_SETTINGS.shadowIntensityPct).toBe(100);
    expect(DEFAULT_SETTINGS.tooltipDelayMs).toBe(400);
    expect(DEFAULT_SETTINGS.menuItemDensity).toBe("standard");
    expect(DEFAULT_SETTINGS.menuMaxWidthPx).toBe(300);
  });

  it("keeps serialized DEFAULT_SETTINGS comfortably under 2400 chars (Chrome 8192 B storage.sync quota)", () => {
    const serialized = JSON.stringify(DEFAULT_SETTINGS);
    expect(serialized.length).toBeLessThan(2400);
    expect(Buffer.byteLength(serialized, "utf8")).toBeLessThan(2400);
  });
});

describe("v2.0 sanitizeSettings() clamping, enums, and prototype-pollution hardening", () => {
  it("accepts all valid enum values for every new v2.0 enum field", () => {
    const studioThemes: StudioThemeMode[] = [
      "warm-obsidian",
      "warm-paper",
      "architectural-dark",
      "architectural-light",
      "auto",
    ];
    for (const studioTheme of studioThemes) {
      expect(sanitizeSettings({ studioTheme }).studioTheme).toBe(studioTheme);
    }

    const fontWeights: FontWeightMode[] = ["normal", "medium", "semibold"];
    for (const fontWeight of fontWeights) {
      expect(sanitizeSettings({ fontWeight }).fontWeight).toBe(fontWeight);
    }

    const folderStyles: FolderIconStyle[] = ["chrome", "filled", "minimal"];
    for (const folderIconStyle of folderStyles) {
      expect(sanitizeSettings({ folderIconStyle }).folderIconStyle).toBe(folderIconStyle);
    }

    const densities: MenuItemDensity[] = ["compact", "standard", "comfortable"];
    for (const menuItemDensity of densities) {
      expect(sanitizeSettings({ menuItemDensity }).menuItemDensity).toBe(menuItemDensity);
    }

    expect(sanitizeSettings({ showFavicons: false }).showFavicons).toBe(false);
    expect(sanitizeSettings({ showFavicons: true }).showFavicons).toBe(true);
  });

  it("falls back to defaults on invalid enum strings, wrong types, NaN, and Infinity", () => {
    const badEnumAndType = sanitizeSettings({
      studioTheme: "neon-cyberpunk",
      fontWeight: "extrabold",
      itemRadiusPx: "10",
      showFavicons: "false",
      folderIconStyle: "glassy",
      barBorderWidthPx: Number.NaN,
      floatingOffsetYPx: Number.POSITIVE_INFINITY,
      shadowIntensityPct: Number.NEGATIVE_INFINITY,
      tooltipDelayMs: Number.NaN,
      menuItemDensity: "ultra-wide",
      menuMaxWidthPx: null,
    });

    expect(badEnumAndType.studioTheme).toBe(DEFAULT_SETTINGS.studioTheme);
    expect(badEnumAndType.fontWeight).toBe(DEFAULT_SETTINGS.fontWeight);
    expect(badEnumAndType.itemRadiusPx).toBe(DEFAULT_SETTINGS.itemRadiusPx);
    expect(badEnumAndType.showFavicons).toBe(DEFAULT_SETTINGS.showFavicons);
    expect(badEnumAndType.folderIconStyle).toBe(DEFAULT_SETTINGS.folderIconStyle);
    expect(badEnumAndType.barBorderWidthPx).toBe(DEFAULT_SETTINGS.barBorderWidthPx);
    expect(badEnumAndType.floatingOffsetYPx).toBe(DEFAULT_SETTINGS.floatingOffsetYPx);
    expect(badEnumAndType.shadowIntensityPct).toBe(DEFAULT_SETTINGS.shadowIntensityPct);
    expect(badEnumAndType.tooltipDelayMs).toBe(DEFAULT_SETTINGS.tooltipDelayMs);
    expect(badEnumAndType.menuItemDensity).toBe(DEFAULT_SETTINGS.menuItemDensity);
    expect(badEnumAndType.menuMaxWidthPx).toBe(DEFAULT_SETTINGS.menuMaxWidthPx);
  });

  it("clamps and rounds every new numeric v2.0 setting to its exact allowed bounds", () => {
    const low = sanitizeSettings({
      itemRadiusPx: -50,
      barBorderWidthPx: -3,
      floatingOffsetYPx: 0,
      shadowIntensityPct: 10,
      tooltipDelayMs: 0,
      menuMaxWidthPx: 100,
    });
    expect(low.itemRadiusPx).toBe(2);
    expect(low.barBorderWidthPx).toBe(0);
    expect(low.floatingOffsetYPx).toBe(4);
    expect(low.shadowIntensityPct).toBe(50);
    expect(low.tooltipDelayMs).toBe(150);
    expect(low.menuMaxWidthPx).toBe(220);

    const high = sanitizeSettings({
      itemRadiusPx: 999,
      barBorderWidthPx: 10,
      floatingOffsetYPx: 120,
      shadowIntensityPct: 500,
      tooltipDelayMs: 9999,
      menuMaxWidthPx: 1200,
    });
    expect(high.itemRadiusPx).toBe(14);
    expect(high.barBorderWidthPx).toBe(2);
    expect(high.floatingOffsetYPx).toBe(24);
    expect(high.shadowIntensityPct).toBe(150);
    expect(high.tooltipDelayMs).toBe(800);
    expect(high.menuMaxWidthPx).toBe(420);

    const rounded = sanitizeSettings({
      itemRadiusPx: 9.6,
      barBorderWidthPx: 1.4,
      floatingOffsetYPx: 11.5,
      shadowIntensityPct: 124.6,
      tooltipDelayMs: 350.4,
      menuMaxWidthPx: 349.8,
    });
    expect(rounded.itemRadiusPx).toBe(10);
    expect(rounded.barBorderWidthPx).toBe(1);
    expect(rounded.floatingOffsetYPx).toBe(12);
    expect(rounded.shadowIntensityPct).toBe(125);
    expect(rounded.tooltipDelayMs).toBe(350);
    expect(rounded.menuMaxWidthPx).toBe(350);
  });

  it("ignores prototype-chain inherited values and rejects prototype-pollution payloads", () => {
    const pollutedJson = JSON.parse(
      '{"__proto__":{"studioTheme":"architectural-light","itemRadiusPx":14},"constructor":{"prototype":{"barBorderWidthPx":2}},"prototype":{"folderIconStyle":"filled"}}',
    ) as Record<string, unknown>;
    const fromPolluted = sanitizeSettings(pollutedJson);
    expect(fromPolluted.studioTheme).toBe(DEFAULT_SETTINGS.studioTheme);
    expect(fromPolluted.itemRadiusPx).toBe(DEFAULT_SETTINGS.itemRadiusPx);
    expect(fromPolluted.barBorderWidthPx).toBe(DEFAULT_SETTINGS.barBorderWidthPx);
    expect(fromPolluted.folderIconStyle).toBe(DEFAULT_SETTINGS.folderIconStyle);
    expect(({} as Record<string, unknown>).studioTheme).toBeUndefined();

    const inheritedInput = Object.create({
      studioTheme: "warm-paper",
      fontWeight: "semibold",
      itemRadiusPx: 14,
      showFavicons: false,
      folderIconStyle: "filled",
      barBorderWidthPx: 2,
      floatingOffsetYPx: 20,
      shadowIntensityPct: 140,
      tooltipDelayMs: 750,
      menuItemDensity: "comfortable",
      menuMaxWidthPx: 400,
    }) as Record<string, unknown>;
    const fromInherited = sanitizeSettings(inheritedInput);
    expect(fromInherited.studioTheme).toBe(DEFAULT_SETTINGS.studioTheme);
    expect(fromInherited.fontWeight).toBe(DEFAULT_SETTINGS.fontWeight);
    expect(fromInherited.itemRadiusPx).toBe(DEFAULT_SETTINGS.itemRadiusPx);
    expect(fromInherited.showFavicons).toBe(DEFAULT_SETTINGS.showFavicons);
    expect(fromInherited.folderIconStyle).toBe(DEFAULT_SETTINGS.folderIconStyle);
    expect(fromInherited.barBorderWidthPx).toBe(DEFAULT_SETTINGS.barBorderWidthPx);
    expect(fromInherited.floatingOffsetYPx).toBe(DEFAULT_SETTINGS.floatingOffsetYPx);
    expect(fromInherited.shadowIntensityPct).toBe(DEFAULT_SETTINGS.shadowIntensityPct);
    expect(fromInherited.tooltipDelayMs).toBe(DEFAULT_SETTINGS.tooltipDelayMs);
    expect(fromInherited.menuItemDensity).toBe(DEFAULT_SETTINGS.menuItemDensity);
    expect(fromInherited.menuMaxWidthPx).toBe(DEFAULT_SETTINGS.menuMaxWidthPx);
  });
});

describe("v2.0 resolveStudioTheme() & applyStudioThemeToDocument()", () => {
  it("resolves all 5 StudioThemeMode values accurately for both prefersDark=true and prefersDark=false", () => {
    const cases: Array<[StudioThemeMode, boolean, ResolvedStudioTheme]> = [
      ["warm-obsidian", true, "warm-obsidian"],
      ["warm-obsidian", false, "warm-obsidian"],
      ["warm-paper", true, "warm-paper"],
      ["warm-paper", false, "warm-paper"],
      ["architectural-dark", true, "architectural-dark"],
      ["architectural-dark", false, "architectural-dark"],
      ["architectural-light", true, "architectural-light"],
      ["architectural-light", false, "architectural-light"],
      ["auto", true, "warm-obsidian"],
      ["auto", false, "warm-paper"],
    ];

    for (const [mode, prefersDark, expected] of cases) {
      expect(resolveStudioTheme(mode, prefersDark)).toBe(expected);
    }
  });

  it("applies resolved dataset.studioTheme and matching colorScheme to a document", () => {
    const makeStubDoc = () =>
      ({
        documentElement: {
          dataset: {} as DOMStringMap,
          style: { colorScheme: "" },
        },
      }) as unknown as Document;

    const darkDoc = makeStubDoc();
    expect(applyStudioThemeToDocument("architectural-dark", darkDoc)).toBe("architectural-dark");
    expect(darkDoc.documentElement.dataset.studioTheme).toBe("architectural-dark");
    expect(darkDoc.documentElement.style.colorScheme).toBe("dark");

    const lightDoc = makeStubDoc();
    expect(applyStudioThemeToDocument("warm-paper", lightDoc)).toBe("warm-paper");
    expect(lightDoc.documentElement.dataset.studioTheme).toBe("warm-paper");
    expect(lightDoc.documentElement.style.colorScheme).toBe("light");
  });
});

describe("v2.0 folderIconShapes()", () => {
  it("returns distinct, non-empty, structurally valid SvgPathSpec arrays for chrome, filled, and minimal", () => {
    const styles: FolderIconStyle[] = ["chrome", "filled", "minimal"];
    const serialized = new Set<string>();

    for (const style of styles) {
      const shapes = folderIconShapes(style);
      expect(Array.isArray(shapes)).toBe(true);
      expect(shapes.length).toBeGreaterThan(0);

      for (const shape of shapes) {
        if (shape.tag !== undefined) {
          expect(ALLOWED_SVG_TAGS.has(shape.tag)).toBe(true);
        }
        expect(typeof shape.attrs).toBe("object");
        expect(shape.attrs).not.toBeNull();
        expect(typeof shape.attrs.d).toBe("string");
        expect(shape.attrs.d?.trim().startsWith("M")).toBe(true);
        expect((shape.attrs.d ?? "").length).toBeGreaterThan(10);
      }

      serialized.add(JSON.stringify(shapes));
    }

    expect(serialized.size).toBe(3);
    expect(folderIconShapes("minimal")[0]?.attrs.fill).toBe("none");
    expect(folderIconShapes("filled")[0]?.attrs.fill).toBe("currentColor");
    expect(Number(folderIconShapes("filled")[0]?.attrs["fill-opacity"])).toBeGreaterThan(
      Number(folderIconShapes("chrome")[0]?.attrs["fill-opacity"]),
    );
  });
});

describe("v2.0 Saved Custom Looks (presets) helpers", () => {
  it("extractVisualStylePatch() keeps visual keys and strips non-visual settings", () => {
    const customSettings: Settings = {
      ...DEFAULT_SETTINGS,
      studioTheme: "architectural-light",
      rootFolderId: "42",
      nativeBridgeEnabled: true,
      siteRules: { "example.com": "disabled" },
      folderIconStyle: "filled",
      itemRadiusPx: 12,
      fontWeight: "semibold",
      floatingOffsetYPx: 16,
      menuItemDensity: "comfortable",
    };

    const patch = extractVisualStylePatch(customSettings);

    for (const visualKey of CUSTOM_PRESET_VISUAL_KEYS) {
      expect(Object.hasOwn(patch, visualKey)).toBe(true);
      expect(patch[visualKey]).toBe(customSettings[visualKey]);
    }

    expect(Object.hasOwn(patch, "siteRules")).toBe(false);
    expect(Object.hasOwn(patch, "nativeBridgeEnabled")).toBe(false);
    expect(Object.hasOwn(patch, "rootFolderId")).toBe(false);
    expect(Object.hasOwn(patch, "studioTheme")).toBe(false);
    expect(Object.hasOwn(patch, "workspaceFolderIds")).toBe(false);
    expect(Object.hasOwn(patch, "triggerMode")).toBe(false);
    expect(Object.hasOwn(patch, "globalPinned")).toBe(false);
  });

  it("sanitizeCustomPresetName() strips control/BiDi chars, trims, and caps at MAX_CUSTOM_PRESET_NAME_LEN", () => {
    expect(MAX_CUSTOM_PRESET_NAME_LEN).toBe(40);
    expect(
      sanitizeCustomPresetName("  Warm\u0000\u0007\u001f\u007f\u0085\u202eLook\u2066\u200f  "),
    ).toBe("WarmLook");
    const overlong = "A".repeat(65);
    expect(sanitizeCustomPresetName(overlong)).toBe("A".repeat(40));
    expect(sanitizeCustomPresetName("   \u0000\u001f  ")).toBe("");
    expect(sanitizeCustomPresetName(null)).toBe("");
    expect(sanitizeCustomPresetName(12345)).toBe("");
  });

  it("sanitizeCustomPreset() strips non-visual keys, rejects prototype-pollution IDs/keys, and clamps visual patch fields", () => {
    expect(sanitizeCustomPreset({ id: "__proto__", name: "Bad", patch: {} })).toBeNull();
    expect(sanitizeCustomPreset({ id: "constructor", name: "Bad", patch: {} })).toBeNull();
    expect(sanitizeCustomPreset({ id: "prototype", name: "Bad", patch: {} })).toBeNull();
    expect(sanitizeCustomPreset({ id: "bad/id", name: "Bad", patch: {} })).toBeNull();
    expect(sanitizeCustomPreset({ id: "valid-1", name: "   ", patch: {} })).toBeNull();
    expect(sanitizeCustomPreset(null)).toBeNull();
    expect(sanitizeCustomPreset([])).toBeNull();

    const rawFromJson = JSON.parse(
      JSON.stringify({
        id: "look_studio_1",
        name: "  Studio\u0007 Look  ",
        createdAt: -999,
        patch: {
          folderIconStyle: "filled",
          itemRadiusPx: 999,
          barBorderWidthPx: -5,
          floatingOffsetYPx: 18,
          shadowIntensityPct: 145,
          menuItemDensity: "invalid-density",
          siteRules: { "evil.example": "disabled" },
          nativeBridgeEnabled: true,
          rootFolderId: "99",
          studioTheme: "architectural-light",
        },
      }),
    ) as Record<string, unknown>;
    const pollutedPatch = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},"itemRadiusPx":12}',
    ) as Record<string, unknown>;

    const cleaned = sanitizeCustomPreset(rawFromJson);
    expect(cleaned).not.toBeNull();
    expect(cleaned?.id).toBe("look_studio_1");
    expect(cleaned?.name).toBe("Studio Look");
    expect(cleaned?.createdAt).toBe(0);
    expect(cleaned?.patch).toEqual({
      folderIconStyle: "filled",
      itemRadiusPx: 14,
      barBorderWidthPx: 0,
      floatingOffsetYPx: 18,
      shadowIntensityPct: 145,
      menuItemDensity: "standard",
    });
    expect(Object.hasOwn(cleaned?.patch ?? {}, "siteRules")).toBe(false);
    expect(Object.hasOwn(cleaned?.patch ?? {}, "nativeBridgeEnabled")).toBe(false);
    expect(Object.hasOwn(cleaned?.patch ?? {}, "rootFolderId")).toBe(false);
    expect(Object.hasOwn(cleaned?.patch ?? {}, "studioTheme")).toBe(false);

    const cleanedPolluted = sanitizeCustomPreset({
      id: "look_proto_test",
      name: "Safe Look",
      patch: pollutedPatch,
    });
    expect(cleanedPolluted).not.toBeNull();
    expect(cleanedPolluted?.patch).toEqual({ itemRadiusPx: 12 });
    expect(Object.hasOwn(cleanedPolluted?.patch ?? {}, "__proto__")).toBe(false);
    expect(Object.hasOwn(cleanedPolluted?.patch ?? {}, "constructor")).toBe(false);
    expect(Object.hasOwn(cleanedPolluted?.patch ?? {}, "prototype")).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("sanitizeCustomPresets() caps at MAX_CUSTOM_PRESETS (8), deduplicates IDs, and filters invalid entries", () => {
    expect(MAX_CUSTOM_PRESETS).toBe(8);
    expect(sanitizeCustomPresets("not-an-array")).toEqual([]);

    const candidates = [
      { id: "dup-1", name: "First Dup", patch: { itemRadiusPx: 10 } },
      { id: "dup-1", name: "Second Dup Should Drop", patch: { itemRadiusPx: 4 } },
      { id: "__proto__", name: "Blocked Proto", patch: { itemRadiusPx: 6 } },
      { id: "empty-name", name: "\u0000\u001f", patch: {} },
      ...Array.from({ length: 12 }, (_, idx) => ({
        id: `look-${idx + 2}`,
        name: `Look ${idx + 2}`,
        patch: { floatingOffsetYPx: 6 + idx },
      })),
    ];

    const result = sanitizeCustomPresets(candidates);
    expect(result).toHaveLength(MAX_CUSTOM_PRESETS);
    expect(result[0]?.id).toBe("dup-1");
    expect(result[0]?.name).toBe("First Dup");
    const uniqueIds = new Set(result.map((p) => p.id));
    expect(uniqueIds.size).toBe(MAX_CUSTOM_PRESETS);
    expect(uniqueIds.has("__proto__")).toBe(false);
    expect(uniqueIds.has("empty-name")).toBe(false);
  });
});

describe("v2.0 HoverBarWasmEngine re-init regression guard", () => {
  it("preserves indexed WASM search results when initFromUrl() is called a second time", async () => {
    const distWasmPath = resolve(process.cwd(), "dist/chrome/wasm/hoverbar_core.wasm");
    const publicWasmPath = resolve(process.cwd(), "public/wasm/hoverbar_core.wasm");
    const wasmPath = existsSync(distWasmPath) ? distWasmPath : publicWasmPath;
    expect(existsSync(wasmPath)).toBe(true);

    const wasmBytes = readFileSync(wasmPath);
    const fetchMock = vi.fn(async () => {
      return new Response(new Uint8Array(wasmBytes), {
        status: 200,
        headers: { "Content-Type": "application/wasm" },
      });
    });

    vi.stubGlobal("fetch", fetchMock);
    try {
      const engine = new HoverBarWasmEngine();
      const firstInit = await engine.initFromUrl(
        "chrome-extension://test-id/wasm/hoverbar_core.wasm",
      );
      expect(firstInit).toBe(true);
      expect(engine.isWasmActive()).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const bookmarks: IndexableBookmark[] = [
        {
          id: "bm-1",
          title: "GitHub Pull Requests",
          url: "https://github.com/pulls",
          folderPath: "Bookmarks Bar / Work",
          boost: 25,
        },
        {
          id: "bm-2",
          title: "Rust Language Reference",
          url: "https://doc.rust-lang.org/reference/",
          folderPath: "Bookmarks Bar / Docs",
          boost: 10,
        },
        {
          id: "bm-3",
          title: "東京タワー案内",
          url: "https://tokyotower.jp/",
          folderPath: "Bookmarks Bar / Travel",
          boost: 5,
        },
      ];

      const indexedCount = engine.indexBookmarks(bookmarks);
      expect(indexedCount).toBe(bookmarks.length);

      const fuzzyBefore = engine.searchBookmarks("ghpr", 10);
      expect(fuzzyBefore.length).toBeGreaterThan(0);
      expect(fuzzyBefore[0]?.id).toBe("bm-1");

      const cjkBefore = engine.searchBookmarks("東京", 10);
      expect(cjkBefore.length).toBeGreaterThan(0);
      expect(cjkBefore[0]?.id).toBe("bm-3");
      expect(cjkBefore[0]?.titleMatches).toEqual([[0, 2]]);

      // Simulate GET_EXTENSIONS_STATE / ensureReady() triggering initFromUrl() a second time
      const secondInit = await engine.initFromUrl(
        "chrome-extension://test-id/wasm/hoverbar_core.wasm",
      );
      expect(secondInit).toBe(true);
      expect(engine.isWasmActive()).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const fuzzyAfter = engine.searchBookmarks("ghpr", 10);
      const cjkAfter = engine.searchBookmarks("東京", 10);
      expect(fuzzyAfter).toEqual(fuzzyBefore);
      expect(cjkAfter).toEqual(cjkBefore);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
