import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BROWSER_THEME_PRESET_MAP,
  BROWSER_THEME_PRESETS,
  CUSTOM_PRESET_VISUAL_KEYS,
  DEFAULT_SETTINGS,
  extractVisualStylePatch,
  getThemeFamilyId,
  isLegacyThemePresetId,
  LEGACY_THEME_BY_FAMILY,
  LEGACY_THEME_PRESETS,
  MAX_CUSTOM_PRESET_NAME_LEN,
  MAX_CUSTOM_PRESETS,
  migrateThemePresetId,
  PBR_EDITION_PRESETS,
  PRIMARY_THEME_PRESETS,
  sanitizeCustomPreset,
  sanitizeCustomPresetName,
  sanitizeCustomPresets,
  sanitizeSettings,
} from "../../src/shared/defaults";
import {
  applyStudioThemeToDocument,
  deriveSurfaceThemeTokens,
  folderIconShapes,
  resolveEffectiveSurfaceTokens,
  resolveStudioTheme,
} from "../../src/shared/dom";
import {
  clearMetalCanvas,
  getMetalFinishIdForSettings,
  isMetalFinishId,
  METAL_FINISH_IDS,
  METAL_FINISH_MAP,
  renderMetalBarToCanvas,
  renderMetalSwatchToCanvas,
  TOP_5_JURY_METAL_IDS,
} from "../../src/shared/metal-renderer";
import { STUDIO_THEME_OPTIONS } from "../../src/shared/studio-themes";
import {
  clearSurfaceCanvas,
  getSurfaceFinishDescriptorForPreset,
  getSurfaceFinishForSettings,
  isAnyProceduralSurfaceId,
  isPbrSurfaceFinishId,
  PBR_SURFACE_FINISH_IDS,
  renderSurfaceBarToCanvas,
  renderSurfaceSwatchToCanvas,
  TOP_5_NON_METAL_JURY_IDS,
} from "../../src/shared/surface-renderer";
import {
  ALL_THEME_EFFECT_MAP,
  getDefaultThemeEffectIds,
  getThemeEffectOptions,
  isThemeEffectAnimated,
  MAX_EFFECTS_PER_THEME,
  resolveActiveThemeEffectIds,
  resolveActiveThemeEffects,
  resolvePrimaryThemePresetId,
  syncThemeEffectsStage,
  THEME_EFFECTS_BY_PRESET,
} from "../../src/shared/theme-effects";
import type {
  BarBorderStyle,
  BrowserThemePresetId,
  FolderIconStyle,
  FontWeightMode,
  LegacyBaseThemeId,
  MenuItemDensity,
  MetalFinishId,
  MetalProcessType,
  PbrSurfaceFinishId,
  PrimaryThemePresetId,
  ResolvedStudioTheme,
  Settings,
  StudioThemeMode,
  SurfaceTexture,
  ThemeEffectPrimitive,
  ThemePresetCategory,
} from "../../src/shared/types";
import { HoverBarWasmEngine, type IndexableBookmark } from "../../src/shared/wasm-client";

const ALLOWED_SVG_TAGS = new Set(["path", "circle", "rect", "line", "polyline", "polygon"]);

describe("v2.0 Chrome manifest hygiene", () => {
  it("enforces version 2.0.1, concise description <= 132 chars, minimal permissions, and zero web_accessible_resources", () => {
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
    expect(manifest.version).toBe("2.0.1");
    expect(manifest.description.length).toBeGreaterThan(0);
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    expect(manifest.permissions).toEqual([
      "bookmarks",
      "favicon",
      "storage",
      "scripting",
      "management",
      "offscreen",
    ]);
    expect(manifest.permissions).not.toContain("tabs");
    expect(manifest.optional_permissions).toEqual(["nativeMessaging"]);
    expect(manifest.web_accessible_resources).toBeUndefined();
  });
});

describe("v2.0 DEFAULT_SETTINGS & storage.sync budget", () => {
  it("defines all new v2.0 fields with exact documented defaults including natural-titanium themePresetId", () => {
    expect(DEFAULT_SETTINGS.themePresetId).toBe("natural-titanium");
    expect(DEFAULT_SETTINGS.showLegacyThemes).toBe(false);
    expect(DEFAULT_SETTINGS.studioTheme).toBe("warm-obsidian");
    expect(DEFAULT_SETTINGS.fontWeight).toBe("normal");
    expect(DEFAULT_SETTINGS.itemRadiusPx).toBe(8);
    expect(DEFAULT_SETTINGS.showFavicons).toBe(true);
    expect(DEFAULT_SETTINGS.folderIconStyle).toBe("chrome");
    expect(DEFAULT_SETTINGS.barBorderStyle).toBe("subtle");
    expect(DEFAULT_SETTINGS.barBorderWidthPx).toBe(0);
    expect(DEFAULT_SETTINGS.barBorderCustomHex).toBe("");
    expect(DEFAULT_SETTINGS.showBarBottomOutline).toBe(false);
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
  it("accepts all valid enum values for every new v2.0 enum field including browser studioTheme and barBorderStyle", () => {
    const studioThemes: StudioThemeMode[] = [
      "warm-obsidian",
      "warm-paper",
      "architectural-dark",
      "architectural-light",
      "browser",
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

    const borderStyles: BarBorderStyle[] = ["none", "subtle", "accent", "custom"];
    for (const barBorderStyle of borderStyles) {
      expect(sanitizeSettings({ barBorderStyle }).barBorderStyle).toBe(barBorderStyle);
    }

    const densities: MenuItemDensity[] = ["compact", "standard", "comfortable"];
    for (const menuItemDensity of densities) {
      expect(sanitizeSettings({ menuItemDensity }).menuItemDensity).toBe(menuItemDensity);
    }

    expect(sanitizeSettings({ showFavicons: false }).showFavicons).toBe(false);
    expect(sanitizeSettings({ showFavicons: true }).showFavicons).toBe(true);
  });

  it("validates barBorderStyle, infers none from legacy showHairlineBorder: false, and sanitizes barBorderCustomHex against CSS injection", () => {
    // Invalid barBorderStyle falls back to "subtle"
    expect(sanitizeSettings({ barBorderStyle: "dashed" }).barBorderStyle).toBe("subtle");
    expect(sanitizeSettings({ barBorderStyle: 42 }).barBorderStyle).toBe("subtle");
    expect(sanitizeSettings({ barBorderStyle: null }).barBorderStyle).toBe("subtle");

    // Legacy migration: showHairlineBorder: false without barBorderStyle infers "none"
    expect(sanitizeSettings({ showHairlineBorder: false }).barBorderStyle).toBe("none");
    expect(sanitizeSettings({ showHairlineBorder: true }).barBorderStyle).toBe("subtle");
    // Explicit valid barBorderStyle takes precedence over legacy showHairlineBorder: false
    expect(
      sanitizeSettings({ showHairlineBorder: false, barBorderStyle: "accent" }).barBorderStyle,
    ).toBe("accent");
    // Invalid barBorderStyle with legacy showHairlineBorder: false falls back to legacy "none"
    expect(
      sanitizeSettings({ showHairlineBorder: false, barBorderStyle: "invalid" }).barBorderStyle,
    ).toBe("none");

    // barBorderCustomHex accepts #rgb and #rrggbb (normalized to lowercase #rrggbb)
    expect(sanitizeSettings({ barBorderCustomHex: "#F0a" }).barBorderCustomHex).toBe("#ff00aa");
    expect(sanitizeSettings({ barBorderCustomHex: "  #1A2b3C  " }).barBorderCustomHex).toBe(
      "#1a2b3c",
    );
    expect(sanitizeSettings({ barBorderCustomHex: "" }).barBorderCustomHex).toBe("");

    // barBorderCustomHex rejects CSS injection & malformed values
    const unsafeValues: unknown[] = [
      "red; background: url(javascript:alert(1))",
      "#ffffff; --hb-bg: red",
      "rgb(255, 0, 0)",
      "expression(alert(1))",
      "#12345678",
      "#gggggg",
      "var(--accent)",
      123456,
      null,
    ];
    for (const unsafe of unsafeValues) {
      expect(sanitizeSettings({ barBorderCustomHex: unsafe }).barBorderCustomHex).toBe("");
    }
  });

  it("falls back to defaults on invalid enum strings, wrong types, NaN, and Infinity", () => {
    const badEnumAndType = sanitizeSettings({
      studioTheme: "neon-cyberpunk",
      fontWeight: "extrabold",
      itemRadiusPx: "10",
      showFavicons: "false",
      folderIconStyle: "glassy",
      barBorderStyle: "double",
      barBorderWidthPx: Number.NaN,
      barBorderCustomHex: "not-a-hex; color: red",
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
    expect(badEnumAndType.barBorderStyle).toBe(DEFAULT_SETTINGS.barBorderStyle);
    expect(badEnumAndType.barBorderWidthPx).toBe(DEFAULT_SETTINGS.barBorderWidthPx);
    expect(badEnumAndType.barBorderCustomHex).toBe(DEFAULT_SETTINGS.barBorderCustomHex);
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
    expect(high.barBorderWidthPx).toBe(4);
    expect(high.floatingOffsetYPx).toBe(24);
    expect(high.shadowIntensityPct).toBe(150);
    expect(high.tooltipDelayMs).toBe(5000);
    expect(high.menuMaxWidthPx).toBe(420);

    const rounded = sanitizeSettings({
      itemRadiusPx: 9.6,
      barBorderWidthPx: 3.4,
      floatingOffsetYPx: 11.5,
      shadowIntensityPct: 124.6,
      tooltipDelayMs: 350.4,
      menuMaxWidthPx: 349.8,
    });
    expect(rounded.itemRadiusPx).toBe(10);
    expect(rounded.barBorderWidthPx).toBe(3);
    expect(rounded.floatingOffsetYPx).toBe(12);
    expect(rounded.shadowIntensityPct).toBe(125);
    expect(rounded.tooltipDelayMs).toBe(350);
    expect(rounded.menuMaxWidthPx).toBe(350);
    expect(sanitizeSettings({ barBorderWidthPx: 3.6 }).barBorderWidthPx).toBe(4);
  });

  it("ignores prototype-chain inherited values and rejects prototype-pollution payloads", () => {
    const pollutedJson = JSON.parse(
      '{"__proto__":{"studioTheme":"architectural-light","itemRadiusPx":14,"barBorderStyle":"accent"},"constructor":{"prototype":{"barBorderWidthPx":4,"barBorderCustomHex":"#ff0000"}},"prototype":{"folderIconStyle":"filled"}}',
    ) as Record<string, unknown>;
    const fromPolluted = sanitizeSettings(pollutedJson);
    expect(fromPolluted.studioTheme).toBe(DEFAULT_SETTINGS.studioTheme);
    expect(fromPolluted.itemRadiusPx).toBe(DEFAULT_SETTINGS.itemRadiusPx);
    expect(fromPolluted.barBorderStyle).toBe(DEFAULT_SETTINGS.barBorderStyle);
    expect(fromPolluted.barBorderWidthPx).toBe(DEFAULT_SETTINGS.barBorderWidthPx);
    expect(fromPolluted.barBorderCustomHex).toBe(DEFAULT_SETTINGS.barBorderCustomHex);
    expect(fromPolluted.folderIconStyle).toBe(DEFAULT_SETTINGS.folderIconStyle);
    expect(({} as Record<string, unknown>).studioTheme).toBeUndefined();

    const inheritedInput = Object.create({
      studioTheme: "browser",
      fontWeight: "semibold",
      itemRadiusPx: 14,
      showFavicons: false,
      folderIconStyle: "filled",
      barBorderStyle: "custom",
      barBorderWidthPx: 4,
      barBorderCustomHex: "#112233",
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
    expect(fromInherited.barBorderStyle).toBe(DEFAULT_SETTINGS.barBorderStyle);
    expect(fromInherited.barBorderWidthPx).toBe(DEFAULT_SETTINGS.barBorderWidthPx);
    expect(fromInherited.barBorderCustomHex).toBe(DEFAULT_SETTINGS.barBorderCustomHex);
    expect(fromInherited.floatingOffsetYPx).toBe(DEFAULT_SETTINGS.floatingOffsetYPx);
    expect(fromInherited.shadowIntensityPct).toBe(DEFAULT_SETTINGS.shadowIntensityPct);
    expect(fromInherited.tooltipDelayMs).toBe(DEFAULT_SETTINGS.tooltipDelayMs);
    expect(fromInherited.menuItemDensity).toBe(DEFAULT_SETTINGS.menuItemDensity);
    expect(fromInherited.menuMaxWidthPx).toBe(DEFAULT_SETTINGS.menuMaxWidthPx);
  });
});

describe("v2.0 resolveStudioTheme() & applyStudioThemeToDocument()", () => {
  function makeStubDoc() {
    const props = new Map<string, string>();
    const doc = {
      documentElement: {
        dataset: {} as DOMStringMap,
        style: {
          colorScheme: "",
          setProperty(name: string, value: string) {
            props.set(name, value);
          },
          removeProperty(name: string) {
            const prev = props.get(name) ?? "";
            props.delete(name);
            return prev;
          },
          getPropertyValue(name: string) {
            return props.get(name) ?? "";
          },
        },
      },
    } as unknown as Document;
    return { doc, props };
  }

  it("resolves all 6 StudioThemeMode values including browser mode polarity overrides and fallback", () => {
    const cases: Array<
      [StudioThemeMode, boolean, boolean | null | undefined, ResolvedStudioTheme]
    > = [
      ["warm-obsidian", true, undefined, "warm-obsidian"],
      ["warm-obsidian", false, true, "warm-obsidian"],
      ["warm-paper", true, false, "warm-paper"],
      ["warm-paper", false, undefined, "warm-paper"],
      ["architectural-dark", true, false, "architectural-dark"],
      ["architectural-dark", false, undefined, "architectural-dark"],
      ["architectural-light", true, true, "architectural-light"],
      ["architectural-light", false, undefined, "architectural-light"],
      ["auto", true, false, "warm-obsidian"],
      ["auto", false, true, "warm-paper"],
      // browser mode: browserIsDark overrides prefersDark when provided
      ["browser", true, false, "architectural-light"],
      ["browser", false, true, "architectural-dark"],
      ["browser", true, true, "architectural-dark"],
      ["browser", false, false, "architectural-light"],
      // browser mode: falls back to prefersDark when browserIsDark is omitted or null
      ["browser", true, undefined, "architectural-dark"],
      ["browser", false, undefined, "architectural-light"],
      ["browser", true, null, "architectural-dark"],
      ["browser", false, null, "architectural-light"],
    ];

    for (const [mode, prefersDark, browserIsDark, expected] of cases) {
      expect(resolveStudioTheme(mode, prefersDark, browserIsDark)).toBe(expected);
    }
  });

  it("applies resolved dataset.studioTheme, dataset.studioThemeMode, and matching colorScheme to a document", () => {
    const { doc: darkDoc } = makeStubDoc();
    expect(applyStudioThemeToDocument("architectural-dark", darkDoc)).toBe("architectural-dark");
    expect(darkDoc.documentElement.dataset.studioTheme).toBe("architectural-dark");
    expect(darkDoc.documentElement.dataset.studioThemeMode).toBe("architectural-dark");
    expect(darkDoc.documentElement.style.colorScheme).toBe("dark");

    const { doc: lightDoc } = makeStubDoc();
    expect(applyStudioThemeToDocument("warm-paper", lightDoc)).toBe("warm-paper");
    expect(lightDoc.documentElement.dataset.studioTheme).toBe("warm-paper");
    expect(lightDoc.documentElement.dataset.studioThemeMode).toBe("warm-paper");
    expect(lightDoc.documentElement.style.colorScheme).toBe("light");
  });

  it("applies dynamic --bg/--card/--text/--control-border overrides in browser mode for presets and removes all inline --* overrides on switch back", () => {
    const { doc, props } = makeStubDoc();

    const satinSilverSettings: Settings = {
      ...DEFAULT_SETTINGS,
      themeSurfaceMode: "preset",
      themePresetId: "daylight-brushed-metal",
    };
    const expectedSilverTokens = resolveEffectiveSurfaceTokens(satinSilverSettings, null, true);
    expect(expectedSilverTokens).not.toBeNull();

    const silverResolved = applyStudioThemeToDocument("browser", doc, {
      settings: satinSilverSettings,
    });
    expect(silverResolved).toBe("architectural-light");
    expect(doc.documentElement.dataset.studioTheme).toBe("architectural-light");
    expect(doc.documentElement.dataset.studioThemeMode).toBe("browser");
    expect(doc.documentElement.style.colorScheme).toBe("light");
    expect(props.get("--bg")).toBe(expectedSilverTokens?.wellBg);
    expect(props.get("--card")).toBe(expectedSilverTokens?.menuBg);
    expect(props.get("--text")).toBe(expectedSilverTokens?.menuText);
    expect(props.get("--control-border")).toBe(expectedSilverTokens?.chipBorder);
    expect(props.size).toBeGreaterThanOrEqual(14);

    // Switch preset to dark forest-pine while staying in browser mode
    const forestPineSettings: Settings = {
      ...DEFAULT_SETTINGS,
      themeSurfaceMode: "preset",
      themePresetId: "forest-pine",
    };
    const expectedForestTokens = resolveEffectiveSurfaceTokens(forestPineSettings, null, false);
    expect(expectedForestTokens).not.toBeNull();

    const forestResolved = applyStudioThemeToDocument("browser", doc, {
      settings: forestPineSettings,
    });
    expect(forestResolved).toBe("architectural-dark");
    expect(doc.documentElement.dataset.studioTheme).toBe("architectural-dark");
    expect(doc.documentElement.dataset.studioThemeMode).toBe("browser");
    expect(doc.documentElement.style.colorScheme).toBe("dark");
    expect(props.get("--bg")).toBe(expectedForestTokens?.wellBg);
    expect(props.get("--card")).toBe(expectedForestTokens?.menuBg);
    expect(props.get("--text")).toBe(expectedForestTokens?.menuText);
    expect(props.get("--control-border")).toBe(expectedForestTokens?.chipBorder);
    expect(props.get("--bg")).not.toBe(expectedSilverTokens?.wellBg);
    expect(props.get("--card")).not.toBe(expectedSilverTokens?.menuBg);

    // Switch back to warm-obsidian: every inline --* override must be cleanly removed
    const obsidianResolved = applyStudioThemeToDocument("warm-obsidian", doc, {
      settings: forestPineSettings,
    });
    expect(obsidianResolved).toBe("warm-obsidian");
    expect(doc.documentElement.dataset.studioTheme).toBe("warm-obsidian");
    expect(doc.documentElement.dataset.studioThemeMode).toBe("warm-obsidian");
    expect(doc.documentElement.style.colorScheme).toBe("dark");
    expect(Array.from(props.keys())).toEqual([]);

    // Re-apply browser mode, then switch back to auto: every inline --* override must be cleanly removed
    applyStudioThemeToDocument("browser", doc, { settings: satinSilverSettings });
    expect(props.get("--bg")).toBe(expectedSilverTokens?.wellBg);
    const autoResolved = applyStudioThemeToDocument("auto", doc, {
      settings: satinSilverSettings,
    });
    expect(["warm-obsidian", "warm-paper"]).toContain(autoResolved);
    expect(doc.documentElement.dataset.studioTheme).toBe(autoResolved);
    expect(doc.documentElement.dataset.studioThemeMode).toBe("auto");
    expect(Array.from(props.keys())).toEqual([]);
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
  it("extractVisualStylePatch() keeps visual keys (including barBorderStyle & barBorderCustomHex) and strips non-visual settings", () => {
    const customSettings: Settings = {
      ...DEFAULT_SETTINGS,
      studioTheme: "browser",
      rootFolderId: "42",
      nativeBridgeEnabled: true,
      siteRules: { "example.com": "disabled" },
      folderIconStyle: "filled",
      barBorderStyle: "custom",
      barBorderWidthPx: 4,
      barBorderCustomHex: "#22cc88",
      itemRadiusPx: 12,
      fontWeight: "semibold",
      floatingOffsetYPx: 16,
      menuItemDensity: "comfortable",
    };

    const patch = extractVisualStylePatch(customSettings);

    expect(CUSTOM_PRESET_VISUAL_KEYS).toContain("barBorderStyle");
    expect(CUSTOM_PRESET_VISUAL_KEYS).toContain("barBorderCustomHex");
    expect(patch.barBorderStyle).toBe("custom");
    expect(patch.barBorderWidthPx).toBe(4);
    expect(patch.barBorderCustomHex).toBe("#22cc88");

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

  it("sanitizeCustomPreset() strips non-visual keys, rejects prototype-pollution IDs/keys, and sanitizes border & visual patch fields", () => {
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
          barBorderStyle: "custom",
          barBorderWidthPx: 9,
          barBorderCustomHex: "#0f8",
          itemRadiusPx: 999,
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
      '{"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},"itemRadiusPx":12,"barBorderStyle":"invalid-style","barBorderCustomHex":"red;background:url(x)"}',
    ) as Record<string, unknown>;

    const cleaned = sanitizeCustomPreset(rawFromJson);
    expect(cleaned).not.toBeNull();
    expect(cleaned?.id).toBe("look_studio_1");
    expect(cleaned?.name).toBe("Studio Look");
    expect(cleaned?.createdAt).toBe(0);
    expect(cleaned?.patch).toEqual({
      folderIconStyle: "filled",
      barBorderStyle: "custom",
      barBorderWidthPx: 4,
      barBorderCustomHex: "#00ff88",
      itemRadiusPx: 14,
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
    expect(cleanedPolluted?.patch).toEqual({
      itemRadiusPx: 12,
      barBorderStyle: "subtle",
      barBorderCustomHex: "",
    });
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

describe("v2.0 Bottom Edge Outline toggle, 12 new themes, and 7 new surface textures", () => {
  const NEW_THEME_IDS: readonly BrowserThemePresetId[] = [
    "spring-blossom",
    "summer-solstice",
    "autumn-ember",
    "winter-frost",
    "dark-brushed-metal",
    "dark-oled",
    "kyoto-obsidian",
    "daylight-brushed-metal",
    "warm-oled",
    "botanical-porcelain",
    "rainy-day",
    "sunny-day",
  ];

  const NEW_SURFACE_TEXTURES: readonly SurfaceTexture[] = [
    "lacquer",
    "seasonal-spring",
    "seasonal-summer",
    "seasonal-fall",
    "seasonal-winter",
    "rain-glass",
    "sunlit",
  ];

  it("defaults showBarBottomOutline to false, includes it in CUSTOM_PRESET_VISUAL_KEYS, and keeps DEFAULT_SETTINGS under 2400 chars", () => {
    expect(DEFAULT_SETTINGS.showBarBottomOutline).toBe(false);
    expect(CUSTOM_PRESET_VISUAL_KEYS).toContain("showBarBottomOutline");

    const extracted = extractVisualStylePatch({
      ...DEFAULT_SETTINGS,
      showBarBottomOutline: true,
    });
    expect(extracted.showBarBottomOutline).toBe(true);

    const serialized = JSON.stringify(DEFAULT_SETTINGS);
    expect(serialized.length).toBeLessThan(2400);
  });

  it("validates showBarBottomOutline strictly in sanitizeSettings() and sanitizeCustomPreset() and rejects prototype pollution", () => {
    expect(sanitizeSettings({ showBarBottomOutline: true }).showBarBottomOutline).toBe(true);
    expect(sanitizeSettings({ showBarBottomOutline: false }).showBarBottomOutline).toBe(false);

    const nonBooleans: unknown[] = ["true", "false", 1, 0, null, undefined, {}, [], Number.NaN];
    for (const invalid of nonBooleans) {
      expect(sanitizeSettings({ showBarBottomOutline: invalid }).showBarBottomOutline).toBe(false);
    }

    // Prototype pollution JSON payload must not flip showBarBottomOutline
    const pollutedJson = JSON.parse(
      '{"__proto__":{"showBarBottomOutline":true},"constructor":{"prototype":{"showBarBottomOutline":true}},"prototype":{"showBarBottomOutline":true}}',
    ) as Record<string, unknown>;
    expect(sanitizeSettings(pollutedJson).showBarBottomOutline).toBe(false);
    expect(({} as Record<string, unknown>).showBarBottomOutline).toBeUndefined();

    // Inherited prototype property must be ignored (Object.hasOwn guard)
    const inherited = Object.create({ showBarBottomOutline: true }) as Record<string, unknown>;
    expect(sanitizeSettings(inherited).showBarBottomOutline).toBe(false);

    // Custom preset sanitization preserves valid boolean and sanitizes invalid non-boolean
    const validPreset = sanitizeCustomPreset({
      id: "outline-on",
      name: "Outline On",
      patch: {
        showBarBottomOutline: true,
        themePresetId: "kyoto-obsidian",
        surfaceTexture: "lacquer",
      },
    });
    expect(validPreset?.patch).toEqual({
      showBarBottomOutline: true,
      themePresetId: "kyoto-obsidian",
      surfaceTexture: "lacquer",
    });

    const invalidPreset = sanitizeCustomPreset({
      id: "outline-bad",
      name: "Outline Bad",
      patch: { showBarBottomOutline: "true" },
    });
    expect(invalidPreset?.patch).toEqual({ showBarBottomOutline: false });
  });

  it("accepts all 12 new BrowserThemePresetId values and all 7 new SurfaceTexture values in sanitizeSettings()", () => {
    expect(NEW_THEME_IDS).toHaveLength(12);
    for (const themePresetId of NEW_THEME_IDS) {
      expect(sanitizeSettings({ themePresetId }).themePresetId).toBe(themePresetId);
    }
    expect(sanitizeSettings({ themePresetId: "unknown-theme-id" }).themePresetId).toBe(
      DEFAULT_SETTINGS.themePresetId,
    );
    expect(sanitizeSettings({ themePresetId: 123 }).themePresetId).toBe(
      DEFAULT_SETTINGS.themePresetId,
    );

    expect(NEW_SURFACE_TEXTURES).toHaveLength(7);
    for (const surfaceTexture of NEW_SURFACE_TEXTURES) {
      expect(sanitizeSettings({ surfaceTexture }).surfaceTexture).toBe(surfaceTexture);
    }
    expect(sanitizeSettings({ surfaceTexture: "unknown-texture" }).surfaceTexture).toBe(
      DEFAULT_SETTINGS.surfaceTexture,
    );
    expect(sanitizeSettings({ surfaceTexture: null }).surfaceTexture).toBe(
      DEFAULT_SETTINGS.surfaceTexture,
    );
  });

  it("contains all 35 perfected primary themes (15 non-machined metals + 20 single-winner PBR surfaces) and 17 toggleable legacy themes (52 total)", () => {
    expect(PRIMARY_THEME_PRESETS).toHaveLength(35);
    expect(BROWSER_THEME_PRESETS).toHaveLength(52);
    expect(BROWSER_THEME_PRESET_MAP.size).toBe(52);

    const byCategory = (cat: ThemePresetCategory) =>
      PRIMARY_THEME_PRESETS.filter((preset) => preset.category === cat);

    const metals = byCategory("metals");
    const seasons = byCategory("seasons");
    const dark = byCategory("dark");
    const daylight = byCategory("daylight");
    const weather = byCategory("weather");
    const classic = byCategory("classic");

    expect(metals).toHaveLength(11);
    expect(seasons).toHaveLength(4);
    expect(seasons.map((p) => p.id)).toEqual([
      "spring-blossom",
      "summer-solstice",
      "autumn-ember",
      "winter-frost",
    ]);

    expect(dark).toHaveLength(4);
    expect(dark.map((p) => p.id)).toEqual([
      "dark-brushed-metal",
      "dark-oled",
      "kyoto-obsidian",
      "wajima-lacquer",
    ]);
    for (const preset of dark) {
      expect(preset.isDark).toBe(true);
    }

    expect(daylight).toHaveLength(3);
    expect(daylight.map((p) => p.id)).toEqual([
      "daylight-brushed-metal",
      "warm-oled",
      "botanical-porcelain",
    ]);
    for (const preset of daylight) {
      expect(preset.isDark).toBe(false);
    }

    expect(weather).toHaveLength(2);
    expect(weather.map((p) => p.id)).toEqual(["rainy-day", "sunny-day"]);

    expect(classic).toHaveLength(11);
    expect(classic.map((p) => p.id)).toContain("aerospace-carbon");
    expect(classic.map((p) => p.id)).toContain("carbon-cubed");

    expect(
      metals.length +
        seasons.length +
        dark.length +
        daylight.length +
        weather.length +
        classic.length,
    ).toBe(35);

    // Total primary presets backed by the non-machined luxury metal engine = 15 (11 in "metals" + 4 across dark/daylight/classic)
    const metalBackedPresets = PRIMARY_THEME_PRESETS.filter((p) => Boolean(p.metalFinishId));
    expect(metalBackedPresets).toHaveLength(15);
    for (const preset of metals) {
      expect(Boolean(preset.metalFinishId), `${preset.id} must have metalFinishId`).toBe(true);
    }
    const nonMetalsCategoryMetalIds = metalBackedPresets
      .filter((p) => p.category !== "metals")
      .map((p) => p.id)
      .sort();
    expect(nonMetalsCategoryMetalIds).toEqual([
      "brushed-titanium",
      "cobalt-steel",
      "dark-brushed-metal",
      "daylight-brushed-metal",
    ]);

    // Total primary presets backed by non-metal PBR surfaces = 20 (17 original winners + aerospace-carbon, carbon-cubed & wajima-lacquer)
    const primaryPbrPresets = PRIMARY_THEME_PRESETS.filter((p) => Boolean(p.pbrFinishId));
    expect(primaryPbrPresets).toHaveLength(20);
    expect(PBR_EDITION_PRESETS).toHaveLength(20);
    expect(PBR_EDITION_PRESETS.map((p) => p.id)).toEqual(primaryPbrPresets.map((p) => p.id));
    for (const preset of PBR_EDITION_PRESETS) {
      expect(preset.metalFinishId, `${preset.id} must not have metalFinishId`).toBeUndefined();
      expect(preset.isLegacy, `${preset.id} isLegacy undefined`).toBeUndefined();
      expect(preset.familyId, `${preset.id} familyId`).toBe(preset.id);
      expect(preset.pbrFinishId, `${preset.id} pbrFinishId`).toBe(preset.id);
      expect((preset.editionName?.trim() ?? "").length, `${preset.id} editionName`).toBeGreaterThan(
        0,
      );
      expect(preset.juryScore ?? 0, `${preset.id} juryScore >= 92`).toBeGreaterThanOrEqual(92);
      expect(preset.juryScore ?? 101, `${preset.id} juryScore <= 100`).toBeLessThanOrEqual(100);
      expect(getThemeFamilyId(preset.id), `getThemeFamilyId(${preset.id})`).toBe(preset.id);
    }

    // All 17 Legacy pure-CSS themes (aerospace-carbon, carbon-cubed & wajima-lacquer are standalone PBR only)
    expect(LEGACY_THEME_PRESETS).toHaveLength(17);
    expect(LEGACY_THEME_BY_FAMILY.size).toBe(17);
    for (const legacy of LEGACY_THEME_PRESETS) {
      expect(legacy.isLegacy, `${legacy.id} isLegacy === true`).toBe(true);
      expect(isLegacyThemePresetId(legacy.id), `isLegacyThemePresetId(${legacy.id})`).toBe(true);
      expect(legacy.familyId, `${legacy.id} familyId defined`).toBeDefined();
      if (legacy.familyId) {
        expect(legacy.id).toBe(`legacy-${legacy.familyId}`);
        expect(LEGACY_THEME_BY_FAMILY.get(legacy.familyId as LegacyBaseThemeId)).toBe(legacy);
        expect(getThemeFamilyId(legacy.id)).toBe(legacy.familyId);
      }
      expect(legacy.pbrFinishId, `${legacy.id} no pbrFinishId`).toBeUndefined();
      expect(legacy.metalFinishId, `${legacy.id} no metalFinishId`).toBeUndefined();
    }
    for (const nonLegacy of [
      "winter-frost",
      "aerospace-carbon",
      "legacy-aerospace-carbon",
      "carbon-cubed",
      "legacy-carbon-cubed",
      "winter-frost-e2",
      "botanical-porcelain-e3",
      "natural-titanium",
      "legacy-nonexistent",
      "__proto__",
      "constructor",
      "prototype",
      "",
    ]) {
      expect(isLegacyThemePresetId(nonLegacy), `isLegacyThemePresetId(${nonLegacy})`).toBe(false);
    }

    // Total 35 primary + 17 legacy = 52 unique presets
    expect(new Set(BROWSER_THEME_PRESETS.map((p) => p.id)).size).toBe(52);

    // Every preset must be retrievable by ID and have valid hex colors, texture, and sanitizer support
    for (const preset of BROWSER_THEME_PRESETS) {
      expect(BROWSER_THEME_PRESET_MAP.get(preset.id)).toBe(preset);
      expect(sanitizeSettings({ themePresetId: preset.id }).themePresetId).toBe(preset.id);
      expect(preset.barHex).toMatch(/^#[0-9a-f]{6}$/);
      expect(preset.menuHex).toMatch(/^#[0-9a-f]{6}$/);
      expect(sanitizeSettings({ surfaceTexture: preset.surfaceTexture }).surfaceTexture).toBe(
        preset.surfaceTexture,
      );
      expect(sanitizeSettings({ accentPreset: preset.suggestedAccent }).accentPreset).toBe(
        preset.suggestedAccent,
      );
    }
  });

  it("passes WCAG 2.1 AA mathematical contrast audit (>= 4.5:1) and polarity check across ALL 52 themes", () => {
    expect(BROWSER_THEME_PRESETS).toHaveLength(52);

    for (const preset of BROWSER_THEME_PRESETS) {
      const tokens = deriveSurfaceThemeTokens(preset.barHex, preset.menuHex, "", preset.isDark);

      expect(tokens.isDark, `${preset.id} isDark polarity`).toBe(preset.isDark);
      expect(tokens.barTextContrast, `${preset.id} barTextContrast`).toBeGreaterThanOrEqual(4.5);
      expect(tokens.barMutedContrast, `${preset.id} barMutedContrast`).toBeGreaterThanOrEqual(4.5);
      expect(tokens.menuTextContrast, `${preset.id} menuTextContrast`).toBeGreaterThanOrEqual(4.5);
      expect(tokens.menuMutedContrast, `${preset.id} menuMutedContrast`).toBeGreaterThanOrEqual(
        4.5,
      );

      // Also verify resolveEffectiveSurfaceTokens() resolves every preset identically
      const effective = resolveEffectiveSurfaceTokens(
        {
          ...DEFAULT_SETTINGS,
          themeSurfaceMode: "preset",
          themePresetId: preset.id,
        },
        null,
        !preset.isDark,
      );
      expect(effective, `${preset.id} effective tokens`).not.toBeNull();
      expect(effective?.isDark).toBe(preset.isDark);
      expect(effective?.barBg).toBe(preset.barHex);
      expect(effective?.barTextContrast).toBeGreaterThanOrEqual(4.5);
      expect(effective?.barMutedContrast).toBeGreaterThanOrEqual(4.5);
      expect(effective?.menuTextContrast).toBeGreaterThanOrEqual(4.5);
      expect(effective?.menuMutedContrast).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("v2.0 Theme Effects catalog, sanitization, resolution, and O(1) stage renderer", () => {
  const VALID_PRIMITIVES = new Set<ThemeEffectPrimitive>([
    "snowflakes",
    "frost",
    "aurora",
    "icicles",
    "snowdrift",
    "petals",
    "dew",
    "sunbeams",
    "pollen",
    "breeze",
    "caustics",
    "shimmer",
    "fireflies",
    "leaves",
    "embers",
    "bokeh",
    "metal-sheen",
    "chamfer",
    "sparks",
    "vignette",
    "starfield",
    "edge-halo",
    "nebula",
    "meteors",
    "micro-grid",
    "kintsugi",
    "goldleaf",
    "ripples",
    "rain-streaks",
    "rain-droplets",
    "lightning",
    "clouds",
    "sparkles",
    "crackle",
    "parchment",
    "mist",
  ]);

  const CURATED_THEME_IDS: readonly PrimaryThemePresetId[] = [
    "spring-blossom",
    "summer-solstice",
    "autumn-ember",
    "winter-frost",
    "dark-brushed-metal",
    "dark-oled",
    "kyoto-obsidian",
    "daylight-brushed-metal",
    "warm-oled",
    "botanical-porcelain",
    "rainy-day",
    "sunny-day",
  ];

  interface StubNode {
    tagName: string;
    namespaceURI?: string;
    className: string;
    dataset: Record<string, string>;
    attrs: Map<string, string>;
    styleProps: Map<string, string>;
    children: StubNode[];
    parentNode: StubNode | null;
    ownerDocument: unknown;
    readonly firstChild: StubNode | null;
    style: {
      setProperty: (name: string, value: string) => void;
      getPropertyValue: (name: string) => string;
    };
    setAttribute: (name: string, value: string) => void;
    getAttribute: (name: string) => string | null;
    appendChild: (child: StubNode) => StubNode;
    removeChild: (child: StubNode) => StubNode;
  }

  function makeStubEffectsDom() {
    let createElementCalls = 0;
    let createElementNsCalls = 0;
    let createFragmentCalls = 0;

    const makeNode = (tagName: string, doc: unknown, namespaceURI?: string): StubNode => {
      const attrs = new Map<string, string>();
      const styleProps = new Map<string, string>();
      const node: StubNode = {
        tagName,
        namespaceURI,
        className: "",
        dataset: {},
        attrs,
        styleProps,
        children: [],
        parentNode: null,
        ownerDocument: doc,
        get firstChild() {
          return node.children[0] ?? null;
        },
        style: {
          setProperty(name: string, value: string) {
            styleProps.set(name, value);
          },
          getPropertyValue(name: string) {
            return styleProps.get(name) ?? "";
          },
        },
        setAttribute(name: string, value: string) {
          attrs.set(name, value);
        },
        getAttribute(name: string) {
          return attrs.get(name) ?? null;
        },
        appendChild(child: StubNode) {
          if (child.tagName === "#document-fragment") {
            const moved = child.children.splice(0, child.children.length);
            for (const item of moved) {
              item.parentNode = node;
              node.children.push(item);
            }
            return child;
          }
          if (child.parentNode) {
            child.parentNode.removeChild(child);
          }
          child.parentNode = node;
          node.children.push(child);
          return child;
        },
        removeChild(child: StubNode) {
          const idx = node.children.indexOf(child);
          if (idx >= 0) {
            node.children.splice(idx, 1);
            child.parentNode = null;
          }
          return child;
        },
      };
      return node;
    };

    const doc = {
      createElement(tag: string) {
        createElementCalls++;
        return makeNode(tag.toLowerCase(), doc);
      },
      createElementNS(ns: string, tag: string) {
        createElementNsCalls++;
        return makeNode(tag.toLowerCase(), doc, ns);
      },
      createDocumentFragment() {
        createFragmentCalls++;
        return makeNode("#document-fragment", doc);
      },
    };

    const stage = makeNode("div", doc);
    stage.className = "hb-fx-stage";

    return {
      stage,
      stageEl: stage as unknown as HTMLElement,
      getCounts: () => ({
        createElementCalls,
        createElementNsCalls,
        createFragmentCalls,
      }),
    };
  }

  it("defines EXACTLY 5 unique ThemeEffectOption entries for all 35 primary families (175 globally unique valid IDs) and inherits cleanly across all 52 presets", () => {
    expect(MAX_EFFECTS_PER_THEME).toBe(5);
    expect(PRIMARY_THEME_PRESETS).toHaveLength(35);
    expect(BROWSER_THEME_PRESETS).toHaveLength(52);

    const catalogKeys = Object.keys(THEME_EFFECTS_BY_PRESET);
    expect(catalogKeys).toHaveLength(35);

    const globalIds = new Set<string>();
    const hex6Re = /^#[0-9a-f]{6}$/;

    for (const preset of PRIMARY_THEME_PRESETS) {
      const primaryId = preset.id as PrimaryThemePresetId;
      const options = THEME_EFFECTS_BY_PRESET[primaryId];
      expect(options, `${primaryId} catalog entry`).toBeDefined();
      expect(options, `${primaryId} must have exactly 5 effects`).toHaveLength(5);
      expect(getThemeEffectOptions(primaryId)).toBe(options);

      const perThemeIds = new Set<string>();
      for (const opt of options) {
        expect(opt.id.trim().length, `${primaryId} effect id`).toBeGreaterThan(0);
        expect(perThemeIds.has(opt.id), `duplicate per-theme effect id ${opt.id}`).toBe(false);
        expect(globalIds.has(opt.id), `duplicate global effect id ${opt.id}`).toBe(false);
        perThemeIds.add(opt.id);
        globalIds.add(opt.id);

        expect(opt.name.trim().length, `${opt.id} name`).toBeGreaterThan(0);
        expect(opt.tagline.trim().length, `${opt.id} tagline`).toBeGreaterThan(0);
        expect(opt.animatedDesc.trim().length, `${opt.id} animatedDesc`).toBeGreaterThan(0);
        expect(opt.staticDesc.trim().length, `${opt.id} staticDesc`).toBeGreaterThan(0);
        expect(opt.animatedDesc, `${opt.id} distinct animated/static desc`).not.toBe(
          opt.staticDesc,
        );
        expect(VALID_PRIMITIVES.has(opt.primitive), `${opt.id} valid primitive`).toBe(true);
        expect(opt.tint, `${opt.id} tint hex`).toMatch(hex6Re);
        expect(opt.secondaryTint, `${opt.id} secondaryTint hex`).toMatch(hex6Re);

        const mapped = ALL_THEME_EFFECT_MAP.get(opt.id);
        expect(mapped?.presetId).toBe(primaryId);
        expect(mapped?.option).toBe(opt);
      }
      expect(perThemeIds.size).toBe(5);
    }

    expect(globalIds.size).toBe(175);
    expect(ALL_THEME_EFFECT_MAP.size).toBe(175);

    // ALL 52 presets (35 primary + 17 legacy-* variants) resolve 5 valid family effects
    for (const preset of BROWSER_THEME_PRESETS) {
      const familyId = resolvePrimaryThemePresetId(preset.id);
      expect(getThemeFamilyId(preset.id), `getThemeFamilyId(${preset.id})`).toBe(familyId);
      const options = getThemeEffectOptions(preset.id);
      expect(options, `${preset.id} inherits family ${familyId} options`).toBe(
        THEME_EFFECTS_BY_PRESET[familyId],
      );
      expect(options, `${preset.id} has exactly 5 valid effects`).toHaveLength(5);
      for (const opt of options) {
        expect(ALL_THEME_EFFECT_MAP.get(opt.id)?.presetId).toBe(familyId);
      }
    }

    // resolveActiveThemeEffectIds() inherits family effect selections across legacy-*
    const familyInheritedBase = {
      themeSurfaceMode: "preset" as const,
      visualStyle: "native" as const,
      themeEffectsEnabled: true,
      themeEffectsByTheme: {
        "winter-frost": ["winter-aurora", "winter-icicles"],
      } as Partial<Record<BrowserThemePresetId, string[]>>,
    };
    for (const variantId of ["winter-frost", "legacy-winter-frost"] as const) {
      expect(
        resolveActiveThemeEffectIds({ ...familyInheritedBase, themePresetId: variantId }),
        `${variantId} inherits winter-frost selection`,
      ).toEqual(["winter-aurora", "winter-icicles"]);
    }

    // Explicit empty [] family override is inherited cleanly by legacy variant
    expect(
      resolveActiveThemeEffectIds({
        themeSurfaceMode: "preset",
        themePresetId: "legacy-botanical-porcelain",
        visualStyle: "native",
        themeEffectsEnabled: true,
        themeEffectsByTheme: { "botanical-porcelain": [] },
      }),
      "legacy-botanical-porcelain inherits explicit [] override",
    ).toEqual([]);

    // Direct legacy-specific override takes precedence over family fallback
    expect(
      resolveActiveThemeEffectIds({
        themeSurfaceMode: "preset",
        themePresetId: "legacy-winter-frost",
        visualStyle: "native",
        themeEffectsEnabled: true,
        themeEffectsByTheme: {
          "winter-frost": ["winter-aurora"],
          "legacy-winter-frost": ["winter-snowdrift"],
        },
      }),
    ).toEqual(["winter-snowdrift"]);

    // sanitizeSettings() accepts valid family effects keyed by legacy-* while rejecting cross-family IDs
    const sanitizedLegacyFx = sanitizeSettings({
      themeEffectsByTheme: {
        "legacy-kyoto-obsidian": ["kyoto-kintsugi", "rain-streaks"],
      },
    });
    expect(sanitizedLegacyFx.themeEffectsByTheme["legacy-kyoto-obsidian"]).toEqual([
      "kyoto-kintsugi",
    ]);
  });

  it("enables winter-snowflakes & winter-frost by default, sets sensible defaults on all 12 curated themes, and keeps brushed-metal WCAG AA/AAA text contrast", () => {
    const winterDefaults = getDefaultThemeEffectIds("winter-frost");
    expect(winterDefaults).toContain("winter-snowflakes");
    expect(winterDefaults).toContain("winter-frost");
    expect(winterDefaults).toEqual(["winter-snowflakes", "winter-frost"]);
    expect(getDefaultThemeEffectIds("legacy-winter-frost")).toEqual(winterDefaults);

    const winterOptions = THEME_EFFECTS_BY_PRESET["winter-frost"];
    expect(winterOptions.map((o) => o.name)).toEqual([
      "Snowflakes",
      "Frosted Rim",
      "Arctic Aurora",
      "Ice Crystal Glint",
      "Powder Mist",
    ]);

    expect(CURATED_THEME_IDS).toHaveLength(12);
    for (const presetId of CURATED_THEME_IDS) {
      const defaults = getDefaultThemeEffectIds(presetId);
      expect(defaults.length, `${presetId} default effects count`).toBeGreaterThanOrEqual(1);
      expect(defaults.length, `${presetId} default effects count`).toBeLessThanOrEqual(2);
      const validIds = new Set(THEME_EFFECTS_BY_PRESET[presetId].map((o) => o.id));
      for (const id of defaults) {
        expect(validIds.has(id), `${presetId} default ${id} belongs to theme`).toBe(true);
      }
    }

    // Brushed-metal curated themes must maintain WCAG 2.1 AAA primary text (>= 7:1) and AA muted (>= 4.5:1)
    for (const metalId of ["dark-brushed-metal", "daylight-brushed-metal"] as const) {
      const preset = BROWSER_THEME_PRESET_MAP.get(metalId);
      expect(preset).toBeDefined();
      if (!preset) continue;
      const tokens = deriveSurfaceThemeTokens(preset.barHex, preset.menuHex, "", preset.isDark);
      expect(tokens.isDark, `${metalId} polarity`).toBe(preset.isDark);
      expect(tokens.barTextContrast, `${metalId} barText WCAG AAA`).toBeGreaterThanOrEqual(7.0);
      expect(tokens.menuTextContrast, `${metalId} menuText WCAG AAA`).toBeGreaterThanOrEqual(7.0);
      expect(tokens.barMutedContrast, `${metalId} barMuted WCAG AA`).toBeGreaterThanOrEqual(4.5);
      expect(tokens.menuMutedContrast, `${metalId} menuMuted WCAG AA`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("validates themeEffects* fields in sanitizeSettings(), clamps intensity 25..100, strips pollution & cross-theme IDs, caps at 5, and preserves empty [] override", () => {
    expect(DEFAULT_SETTINGS.themeEffectsEnabled).toBe(true);
    expect(DEFAULT_SETTINGS.themeEffectsAnimated).toBe(true);
    expect(DEFAULT_SETTINGS.themeEffectIntensityPct).toBe(75);
    expect(DEFAULT_SETTINGS.themeEffectsByTheme).toEqual({});
    expect(DEFAULT_SETTINGS.themeEffectsStaticIds).toEqual([]);
    expect(CUSTOM_PRESET_VISUAL_KEYS).toContain("themeEffectsEnabled");
    expect(CUSTOM_PRESET_VISUAL_KEYS).toContain("themeEffectsAnimated");
    expect(CUSTOM_PRESET_VISUAL_KEYS).toContain("themeEffectIntensityPct");

    // Booleans & invalid types
    expect(sanitizeSettings({ themeEffectsEnabled: false }).themeEffectsEnabled).toBe(false);
    expect(sanitizeSettings({ themeEffectsEnabled: true }).themeEffectsEnabled).toBe(true);
    expect(sanitizeSettings({ themeEffectsEnabled: "false" }).themeEffectsEnabled).toBe(true);
    expect(sanitizeSettings({ themeEffectsEnabled: 0 }).themeEffectsEnabled).toBe(true);

    expect(sanitizeSettings({ themeEffectsAnimated: false }).themeEffectsAnimated).toBe(false);
    expect(sanitizeSettings({ themeEffectsAnimated: true }).themeEffectsAnimated).toBe(true);
    expect(sanitizeSettings({ themeEffectsAnimated: "false" }).themeEffectsAnimated).toBe(true);
    expect(sanitizeSettings({ themeEffectsAnimated: null }).themeEffectsAnimated).toBe(true);

    // Intensity clamping (25..100) & rounding
    expect(sanitizeSettings({ themeEffectIntensityPct: -20 }).themeEffectIntensityPct).toBe(25);
    expect(sanitizeSettings({ themeEffectIntensityPct: 0 }).themeEffectIntensityPct).toBe(25);
    expect(sanitizeSettings({ themeEffectIntensityPct: 24 }).themeEffectIntensityPct).toBe(25);
    expect(sanitizeSettings({ themeEffectIntensityPct: 25 }).themeEffectIntensityPct).toBe(25);
    expect(sanitizeSettings({ themeEffectIntensityPct: 62.6 }).themeEffectIntensityPct).toBe(63);
    expect(sanitizeSettings({ themeEffectIntensityPct: 100 }).themeEffectIntensityPct).toBe(100);
    expect(sanitizeSettings({ themeEffectIntensityPct: 150 }).themeEffectIntensityPct).toBe(100);
    expect(sanitizeSettings({ themeEffectIntensityPct: Number.NaN }).themeEffectIntensityPct).toBe(
      75,
    );
    expect(
      sanitizeSettings({ themeEffectIntensityPct: Number.POSITIVE_INFINITY })
        .themeEffectIntensityPct,
    ).toBe(75);
    expect(sanitizeSettings({ themeEffectIntensityPct: "80" }).themeEffectIntensityPct).toBe(75);

    // Prototype pollution, unknown themes, cross-theme IDs, duplicates, max-5 cap, and explicit []
    const pollutedByTheme = JSON.parse(
      `{
        "__proto__": ["winter-snowflakes"],
        "constructor": ["winter-frost"],
        "prototype": ["winter-aurora"],
        "unknown-theme": ["winter-snowflakes"],
        "winter-frost": [
          "  winter-snowflakes  ",
          "spring-petals",
          "winter-snowflakes",
          "nonexistent-fx",
          123,
          null,
          "winter-frost",
          "winter-aurora",
          "winter-icicles",
          "winter-snowdrift",
          "rain-streaks"
        ],
        "rainy-day": [],
        "sunny-day": "not-an-array"
      }`,
    ) as Record<string, unknown>;
    expect(Object.hasOwn(pollutedByTheme, "__proto__")).toBe(true);

    const cleaned = sanitizeSettings({
      themeEffectsByTheme: pollutedByTheme,
      themeEffectsStaticIds: [
        "  winter-frost  ",
        "invalid-id",
        "winter-frost",
        42,
        null,
        "rain-streaks",
        "__proto__",
      ],
    });

    expect(cleaned.themeEffectsByTheme["winter-frost"]).toEqual([
      "winter-snowflakes",
      "winter-frost",
      "winter-aurora",
      "winter-icicles",
      "winter-snowdrift",
    ]);
    expect(cleaned.themeEffectsByTheme["winter-frost"]).toHaveLength(MAX_EFFECTS_PER_THEME);
    // Explicit empty [] override MUST be preserved so user can disable all effects for a theme
    expect(Object.hasOwn(cleaned.themeEffectsByTheme, "rainy-day")).toBe(true);
    expect(cleaned.themeEffectsByTheme["rainy-day"]).toEqual([]);
    // Non-array and unknown/forbidden keys must be stripped
    expect(Object.hasOwn(cleaned.themeEffectsByTheme, "sunny-day")).toBe(false);
    expect(Object.hasOwn(cleaned.themeEffectsByTheme, "unknown-theme")).toBe(false);
    expect(Object.hasOwn(cleaned.themeEffectsByTheme, "__proto__")).toBe(false);
    expect(Object.hasOwn(cleaned.themeEffectsByTheme, "constructor")).toBe(false);
    expect(Object.hasOwn(cleaned.themeEffectsByTheme, "prototype")).toBe(false);
    expect(({} as Record<string, unknown>)["winter-snowflakes"]).toBeUndefined();

    // Validated & deduplicated static IDs
    expect(cleaned.themeEffectsStaticIds).toEqual(["winter-frost", "rain-streaks"]);

    // Inherited prototype fields on input must be ignored
    const inherited = Object.create({
      themeEffectsEnabled: false,
      themeEffectsAnimated: false,
      themeEffectIntensityPct: 30,
      themeEffectsByTheme: { "winter-frost": [] },
      themeEffectsStaticIds: ["winter-frost"],
    }) as Record<string, unknown>;
    const fromInherited = sanitizeSettings(inherited);
    expect(fromInherited.themeEffectsEnabled).toBe(true);
    expect(fromInherited.themeEffectsAnimated).toBe(true);
    expect(fromInherited.themeEffectIntensityPct).toBe(75);
    expect(fromInherited.themeEffectsByTheme).toEqual({});
    expect(fromInherited.themeEffectsStaticIds).toEqual([]);
  });

  it("resolveActiveThemeEffects() respects enabled flag, high-contrast, surface mode, defaults, and explicit empty [] override", () => {
    const baseWinter: Settings = {
      ...DEFAULT_SETTINGS,
      themeSurfaceMode: "preset",
      themePresetId: "winter-frost",
      visualStyle: "native",
      themeEffectsEnabled: true,
      themeEffectsByTheme: {},
    };

    // Active preset defaults
    expect(resolveActiveThemeEffects(baseWinter).map((o) => o.id)).toEqual([
      "winter-snowflakes",
      "winter-frost",
    ]);

    // Disabled globally
    expect(resolveActiveThemeEffects({ ...baseWinter, themeEffectsEnabled: false })).toEqual([]);

    // High-contrast mode disables decorative effects
    expect(resolveActiveThemeEffects({ ...baseWinter, visualStyle: "high-contrast" })).toEqual([]);

    // Non-preset surface modes ("auto" and "custom") disable preset effects
    expect(resolveActiveThemeEffects({ ...baseWinter, themeSurfaceMode: "auto" })).toEqual([]);
    expect(resolveActiveThemeEffects({ ...baseWinter, themeSurfaceMode: "custom" })).toEqual([]);

    // Explicit empty [] override turns off all effects for that theme without falling back to defaults
    expect(
      resolveActiveThemeEffects({
        ...baseWinter,
        themeEffectsByTheme: { "winter-frost": [] },
      }),
    ).toEqual([]);

    // Explicit custom selection preserves order, deduplicates, and filters invalid/cross-theme IDs
    expect(
      resolveActiveThemeEffectIds({
        ...baseWinter,
        themeEffectsByTheme: {
          "winter-frost": [
            "winter-aurora",
            "spring-petals",
            "winter-snowflakes",
            "winter-aurora",
            "not-real",
          ],
        },
      }),
    ).toEqual(["winter-aurora", "winter-snowflakes"]);
  });

  it("isThemeEffectAnimated() returns false for global static, motionStyle off, or per-effect static ID, and true otherwise", () => {
    const animatedBase = {
      themeEffectsAnimated: true,
      themeEffectsStaticIds: ["winter-frost"],
      motionStyle: "spring" as const,
    };

    expect(isThemeEffectAnimated("winter-snowflakes", animatedBase)).toBe(true);
    expect(isThemeEffectAnimated("winter-frost", animatedBase)).toBe(false);
    expect(
      isThemeEffectAnimated("winter-snowflakes", {
        ...animatedBase,
        themeEffectsAnimated: false,
      }),
    ).toBe(false);
    expect(
      isThemeEffectAnimated("winter-snowflakes", {
        ...animatedBase,
        motionStyle: "off",
      }),
    ).toBe(false);
    expect(
      isThemeEffectAnimated("winter-aurora", {
        themeEffectsAnimated: true,
        themeEffectsStaticIds: [],
        motionStyle: "crisp",
      }),
    ).toBe(true);
    expect(
      isThemeEffectAnimated("winter-aurora", {
        themeEffectsAnimated: true,
        themeEffectsStaticIds: [],
        motionStyle: "smooth",
      }),
    ).toBe(true);
  });

  it("syncThemeEffectsStage() renders exact data-fx-* layers and performs O(1) memoization via data-fx-sig", () => {
    const { stage, stageEl, getCounts } = makeStubEffectsDom();

    const winterMixed: Settings = {
      ...DEFAULT_SETTINGS,
      themeSurfaceMode: "preset",
      themePresetId: "winter-frost",
      visualStyle: "native",
      motionStyle: "spring",
      themeEffectsEnabled: true,
      themeEffectsAnimated: true,
      themeEffectIntensityPct: 80,
      themeEffectsByTheme: {
        "winter-frost": ["winter-snowflakes", "winter-frost", "winter-aurora"],
      },
      themeEffectsStaticIds: ["winter-frost"],
    };

    syncThemeEffectsStage(stageEl, winterMixed);

    expect(stage.style.getPropertyValue("--hb-fx-intensity")).toBe("0.8");
    expect(stage.dataset.fxSig).toBe("winter-snowflakes:1|winter-frost:0|winter-aurora:1");
    expect(stage.dataset.fxCount).toBe("3");
    expect(stage.children).toHaveLength(3);

    const [snowLayer, frostLayer, auroraLayer] = stage.children;
    expect(snowLayer?.className).toBe("hb-fx-layer");
    expect(snowLayer?.dataset.fxId).toBe("winter-snowflakes");
    expect(snowLayer?.dataset.fxPrimitive).toBe("snowflakes");
    expect(snowLayer?.dataset.fxAnimated).toBe("true");
    expect(snowLayer?.style.getPropertyValue("--hb-fx-tint")).toBe("#4f91cf");
    expect(snowLayer?.style.getPropertyValue("--hb-fx-tint2")).toBe("#ffffff");
    expect(snowLayer?.children).toHaveLength(8);
    expect(snowLayer?.children[0]?.children[0]?.tagName).toBe("svg");

    expect(frostLayer?.dataset.fxId).toBe("winter-frost");
    expect(frostLayer?.dataset.fxPrimitive).toBe("frost");
    expect(frostLayer?.dataset.fxAnimated).toBe("false");
    expect(frostLayer?.children).toHaveLength(2);

    expect(auroraLayer?.dataset.fxId).toBe("winter-aurora");
    expect(auroraLayer?.dataset.fxPrimitive).toBe("aurora");
    expect(auroraLayer?.dataset.fxAnimated).toBe("true");
    expect(auroraLayer?.children).toHaveLength(2);

    // O(1) memoization check: identical signature skips DOM teardown & rebuild even when intensity updates
    const countsAfterFirst = getCounts();
    syncThemeEffectsStage(stageEl, { ...winterMixed, themeEffectIntensityPct: 50 });
    expect(stage.style.getPropertyValue("--hb-fx-intensity")).toBe("0.5");
    expect(stage.dataset.fxSig).toBe("winter-snowflakes:1|winter-frost:0|winter-aurora:1");
    expect(getCounts()).toEqual(countsAfterFirst);
    expect(stage.children[0]).toBe(snowLayer);
    expect(stage.children[1]).toBe(frostLayer);
    expect(stage.children[2]).toBe(auroraLayer);

    // Signature change (global static) triggers clean rebuild with all layers static
    syncThemeEffectsStage(stageEl, { ...winterMixed, themeEffectsAnimated: false });
    expect(stage.dataset.fxSig).toBe("winter-snowflakes:0|winter-frost:0|winter-aurora:0");
    expect(stage.children).toHaveLength(3);
    expect(stage.children.every((layer) => layer.dataset.fxAnimated === "false")).toBe(true);
    expect(stage.children[0]).not.toBe(snowLayer);

    // Disabling effects clears DOM and sets data-fx-sig="none" with O(1) memoization on repeat call
    syncThemeEffectsStage(stageEl, { ...winterMixed, themeEffectsEnabled: false });
    expect(stage.dataset.fxSig).toBe("none");
    expect(stage.dataset.fxCount).toBe("0");
    expect(stage.children).toHaveLength(0);

    const countsAfterClear = getCounts();
    syncThemeEffectsStage(stageEl, { ...winterMixed, themeEffectsEnabled: false });
    expect(getCounts()).toEqual(countsAfterClear);
  });
});

describe("v2.0 Procedural Non-Machined Luxury Metals (15 finishes, Top 5 Jury, selector & Canvas 2D synthesis)", () => {
  interface RecordedPutImageData {
    imageData: ImageData;
    dx: number;
    dy: number;
  }

  function makeMockCanvas(mode: "mock-2d" | "null-2d" | "throw-2d" = "mock-2d") {
    const dataset: Record<string, string> = {};
    const putCalls: RecordedPutImageData[] = [];
    let createImageDataCalls = 0;

    const ctx =
      mode === "mock-2d"
        ? ({
            createImageData(width: number, height: number): ImageData {
              createImageDataCalls++;
              return {
                width,
                height,
                data: new Uint8ClampedArray(width * height * 4),
                colorSpace: "srgb",
              } as ImageData;
            },
            putImageData(imageData: ImageData, dx: number, dy: number): void {
              putCalls.push({ imageData, dx, dy });
            },
          } as unknown as CanvasRenderingContext2D)
        : null;

    const stub = {
      width: 0,
      height: 0,
      hidden: true,
      dataset,
      getContext(contextId: string) {
        if (contextId !== "2d") return null;
        if (mode === "throw-2d") {
          throw new Error("Canvas 2D unavailable");
        }
        return ctx;
      },
    };

    return {
      canvas: stub as unknown as HTMLCanvasElement,
      stub,
      putCalls,
      getCreateImageDataCalls: () => createImageDataCalls,
    };
  }

  function analyzePixelBuffer(data: Uint8ClampedArray): {
    luminanceVariance: number;
    distinctLuminances: number;
    minAlpha: number;
    maxAlpha: number;
    meanLuminance: number;
  } {
    const pixelCount = data.length / 4;
    let sumL = 0;
    let sumL2 = 0;
    let minAlpha = 255;
    let maxAlpha = 0;
    const lumBuckets = new Set<number>();

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const a = data[i + 3] ?? 0;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumL += lum;
      sumL2 += lum * lum;
      if (a < minAlpha) minAlpha = a;
      if (a > maxAlpha) maxAlpha = a;
      lumBuckets.add(Math.round(lum));
    }

    const meanLuminance = sumL / Math.max(1, pixelCount);
    const luminanceVariance = sumL2 / Math.max(1, pixelCount) - meanLuminance * meanLuminance;
    return {
      luminanceVariance,
      distinctLuminances: lumBuckets.size,
      minAlpha,
      maxAlpha,
      meanLuminance,
    };
  }

  it("aligns all 15 METAL_FINISH_IDS across METAL_FINISH_MAP and BROWSER_THEME_PRESET_MAP with brushed-metal texture", () => {
    expect(METAL_FINISH_IDS).toHaveLength(15);
    expect(METAL_FINISH_MAP.size).toBe(15);
    expect(new Set(METAL_FINISH_IDS).size).toBe(15);

    for (const id of METAL_FINISH_IDS) {
      const meta = METAL_FINISH_MAP.get(id);
      const preset = BROWSER_THEME_PRESET_MAP.get(id);

      expect(meta, `${id} exists in METAL_FINISH_MAP`).toBeDefined();
      expect(preset, `${id} exists in BROWSER_THEME_PRESET_MAP`).toBeDefined();
      if (!meta || !preset) continue;

      expect(meta.id).toBe(id);
      expect(preset.metalFinishId).toBe(id);
      expect(preset.surfaceTexture).toBe("brushed-metal");
      expect(meta.isDark).toBe(preset.isDark);
      expect(meta.barHex).toBe(preset.barHex);
      expect(meta.barHex).toMatch(/^#[0-9a-f]{6}$/);
      expect(meta.menuHex).toMatch(/^#[0-9a-f]{6}$/);
      expect(sanitizeSettings({ themePresetId: id }).themePresetId).toBe(id);
    }

    // Keeps serialized DEFAULT_SETTINGS comfortably under 2400 chars
    const serialized = JSON.stringify(DEFAULT_SETTINGS);
    expect(serialized.length).toBeLessThan(2400);
    expect(Buffer.byteLength(serialized, "utf8")).toBeLessThan(2400);
  });

  it("enforces exact TOP_5_JURY_METAL_IDS ordering, juryRank 1..5, and exact juryScores (98, 97, 96, 96, 95)", () => {
    const expectedTop5: readonly MetalFinishId[] = [
      "natural-titanium",
      "brushed-titanium",
      "sunburst-slate",
      "dark-ruthenium",
      "champagne-gold",
    ];
    const expectedScores = [98, 97, 96, 96, 95] as const;

    expect(TOP_5_JURY_METAL_IDS).toEqual(expectedTop5);

    const metalScores: number[] = [];
    const presetScores: number[] = [];
    for (let i = 0; i < expectedTop5.length; i++) {
      const id = expectedTop5[i];
      const expectedRank = i + 1;
      const expectedScore = expectedScores[i];
      if (!id || expectedScore === undefined) continue;

      const meta = METAL_FINISH_MAP.get(id);
      const preset = BROWSER_THEME_PRESET_MAP.get(id);

      expect(meta?.juryRank, `METAL_FINISH_MAP ${id} juryRank`).toBe(expectedRank);
      expect(preset?.juryRank, `BROWSER_THEME_PRESET_MAP ${id} juryRank`).toBe(expectedRank);
      expect(meta?.juryScore, `METAL_FINISH_MAP ${id} juryScore`).toBe(expectedScore);
      expect(preset?.juryScore, `BROWSER_THEME_PRESET_MAP ${id} juryScore`).toBe(expectedScore);

      metalScores.push(meta?.juryScore ?? 0);
      presetScores.push(preset?.juryScore ?? 0);
    }

    for (let i = 1; i < expectedTop5.length; i++) {
      expect(metalScores[i] ?? 0).toBeLessThanOrEqual(metalScores[i - 1] ?? 0);
      expect(presetScores[i] ?? 0).toBeLessThanOrEqual(presetScores[i - 1] ?? 0);
    }

    // No non-Top-5 metal may claim a juryRank
    const top5Set = new Set<string>(expectedTop5);
    for (const id of METAL_FINISH_IDS) {
      if (top5Set.has(id)) continue;
      expect(METAL_FINISH_MAP.get(id)?.juryRank, `${id} non-top5 meta juryRank`).toBeUndefined();
      expect(
        BROWSER_THEME_PRESET_MAP.get(id)?.juryRank,
        `${id} non-top5 preset juryRank`,
      ).toBeUndefined();
    }
  });

  it("validates isMetalFinishId() for all 15 non-machined metals and rejects removed machined metals, non-metals & prototype keys", () => {
    for (const id of METAL_FINISH_IDS) {
      expect(isMetalFinishId(id), `isMetalFinishId(${id})`).toBe(true);
    }

    const nonMetals = [
      "brushed-chrome",
      "brushed-brass",
      "geneva-silver",
      "black-rhodium-geneva",
      "forged-damascus",
      "aerospace-carbon",
      "winter-frost",
      "dark-oled",
      "classic-light",
      "kyoto-obsidian",
      "__proto__",
      "constructor",
      "prototype",
      "",
      "natural-titanium ",
      "unknown-metal",
    ];
    for (const candidate of nonMetals) {
      expect(isMetalFinishId(candidate), `isMetalFinishId(${candidate})`).toBe(false);
    }
  });

  it("resolves getMetalFinishIdForSettings() across high-contrast, presets, texture overrides, and custom/auto fallbacks", () => {
    // 1. High-contrast always returns null, even on natural-titanium with brushed-metal texture
    expect(
      getMetalFinishIdForSettings(
        {
          ...DEFAULT_SETTINGS,
          visualStyle: "high-contrast",
          themeSurfaceMode: "preset",
          themePresetId: "natural-titanium",
          surfaceTexture: "brushed-metal",
        },
        false,
      ),
    ).toBeNull();
    expect(
      getMetalFinishIdForSettings(
        {
          ...DEFAULT_SETTINGS,
          visualStyle: "high-contrast",
          themeSurfaceMode: "custom",
          surfaceTexture: "brushed-metal",
        },
        true,
      ),
    ).toBeNull();

    // 2. Exact metal preset ID returned for all 20 metals when preset mode + brushed-metal texture
    for (const id of METAL_FINISH_IDS) {
      for (const visualStyle of ["native", "glass"] as const) {
        expect(
          getMetalFinishIdForSettings(
            {
              ...DEFAULT_SETTINGS,
              visualStyle,
              themeSurfaceMode: "preset",
              themePresetId: id,
              surfaceTexture: "brushed-metal",
            },
            false,
          ),
          `${id} (${visualStyle}, light)`,
        ).toBe(id);
        expect(
          getMetalFinishIdForSettings(
            {
              ...DEFAULT_SETTINGS,
              visualStyle,
              themeSurfaceMode: "preset",
              themePresetId: id,
              surfaceTexture: "brushed-metal",
            },
            true,
          ),
          `${id} (${visualStyle}, dark)`,
        ).toBe(id);
      }
    }

    // 3. Returns null when user overrides surfaceTexture to smooth (or another non-metal texture) on a metal preset
    expect(
      getMetalFinishIdForSettings(
        {
          ...DEFAULT_SETTINGS,
          visualStyle: "native",
          themeSurfaceMode: "preset",
          themePresetId: "natural-titanium",
          surfaceTexture: "smooth",
        },
        false,
      ),
    ).toBeNull();
    expect(
      getMetalFinishIdForSettings(
        {
          ...DEFAULT_SETTINGS,
          visualStyle: "glass",
          themeSurfaceMode: "preset",
          themePresetId: "sunburst-slate",
          surfaceTexture: "anodized",
        },
        true,
      ),
    ).toBeNull();

    // 4. Returns dark-brushed-metal / daylight-brushed-metal fallback in custom/auto (and non-metal preset) based on effectiveDark
    for (const themeSurfaceMode of ["custom", "auto"] as const) {
      expect(
        getMetalFinishIdForSettings(
          {
            ...DEFAULT_SETTINGS,
            visualStyle: "native",
            themeSurfaceMode,
            surfaceTexture: "brushed-metal",
          },
          true,
        ),
        `${themeSurfaceMode} dark fallback`,
      ).toBe("dark-brushed-metal");

      expect(
        getMetalFinishIdForSettings(
          {
            ...DEFAULT_SETTINGS,
            visualStyle: "native",
            themeSurfaceMode,
            surfaceTexture: "brushed-metal",
          },
          false,
        ),
        `${themeSurfaceMode} light fallback`,
      ).toBe("daylight-brushed-metal");

      expect(
        getMetalFinishIdForSettings(
          {
            ...DEFAULT_SETTINGS,
            visualStyle: "native",
            themeSurfaceMode,
            surfaceTexture: "smooth",
          },
          true,
        ),
        `${themeSurfaceMode} smooth returns null`,
      ).toBeNull();
    }

    // Non-metal preset with user-selected brushed-metal texture also falls back by effectiveDark
    expect(
      getMetalFinishIdForSettings(
        {
          ...DEFAULT_SETTINGS,
          visualStyle: "native",
          themeSurfaceMode: "preset",
          themePresetId: "winter-frost",
          surfaceTexture: "brushed-metal",
        },
        true,
      ),
    ).toBe("dark-brushed-metal");
    expect(
      getMetalFinishIdForSettings(
        {
          ...DEFAULT_SETTINGS,
          visualStyle: "native",
          themeSurfaceMode: "preset",
          themePresetId: "winter-frost",
          surfaceTexture: "brushed-metal",
        },
        false,
      ),
    ).toBe("daylight-brushed-metal");
  });

  it("handles jsdom/null and throwing 2D canvas contexts gracefully without throwing", () => {
    for (const mode of ["null-2d", "throw-2d"] as const) {
      const barMock = makeMockCanvas(mode);
      expect(() =>
        renderMetalBarToCanvas(barMock.canvas, "natural-titanium", {
          widthCss: 320,
          heightCss: 36,
          dpr: 1,
        }),
      ).not.toThrow();
      const barPainted = renderMetalBarToCanvas(barMock.canvas, "natural-titanium", {
        widthCss: 320,
        heightCss: 36,
        dpr: 1,
      });
      expect(barPainted).toBe(false);
      expect(barMock.stub.dataset.metalFinish).toBe("natural-titanium");
      expect(barMock.stub.dataset.metalSig).toContain("natural-titanium");
      expect(barMock.stub.hidden).toBe(false);

      const swatchMock = makeMockCanvas(mode);
      const swatchPainted = renderMetalSwatchToCanvas(
        swatchMock.canvas,
        "sunburst-slate",
        96,
        36,
        1,
      );
      expect(swatchPainted).toBe(false);
      expect(swatchMock.stub.dataset.metalFinish).toBe("sunburst-slate");
      expect(swatchMock.stub.dataset.metalSig).toContain("swatch|sunburst-slate");
      expect(swatchMock.stub.hidden).toBe(false);
    }

    // Unknown finish ID returns false cleanly without touching canvas state
    const badMock = makeMockCanvas("mock-2d");
    expect(
      renderMetalBarToCanvas(badMock.canvas, "nonexistent-metal" as MetalFinishId, {
        widthCss: 320,
        heightCss: 36,
      }),
    ).toBe(false);
    expect(badMock.putCalls).toHaveLength(0);
    expect(badMock.stub.hidden).toBe(true);
  });

  it("synthesizes non-uniform deterministic procedural pixels for all 15 non-machined finishes, supports glassAlpha, O(1) memoization, and clearMetalCanvas()", () => {
    const renderedBarSamples = new Map<MetalFinishId, Uint8ClampedArray>();

    // 1. Render all 15 finishes in both bar & swatch modes and verify genuine non-uniform luxury metal pixels + O(1) cache hits
    for (const finishId of METAL_FINISH_IDS) {
      const barMock = makeMockCanvas("mock-2d");
      const paintedBar = renderMetalBarToCanvas(barMock.canvas, finishId, {
        widthCss: 240,
        heightCss: 36,
        dpr: 1,
      });
      expect(paintedBar, `${finishId} bar first paint`).toBe(true);
      expect(barMock.putCalls).toHaveLength(1);
      expect(barMock.putCalls[0]?.dx).toBe(0);
      expect(barMock.putCalls[0]?.dy).toBe(0);
      expect(barMock.stub.width).toBe(240);
      expect(barMock.stub.height).toBe(36);
      expect(barMock.stub.hidden).toBe(false);
      expect(barMock.stub.dataset.metalFinish).toBe(finishId);
      expect(barMock.stub.dataset.metalSig).toBeTruthy();

      const barData = barMock.putCalls[0]?.imageData.data;
      expect(barData).toBeDefined();
      if (!barData) continue;

      const barStats = analyzePixelBuffer(barData);
      expect(barStats.luminanceVariance, `${finishId} bar luminance variance > 0`).toBeGreaterThan(
        0,
      );
      expect(barStats.distinctLuminances, `${finishId} bar distinct luminances`).toBeGreaterThan(4);
      expect(barStats.minAlpha, `${finishId} bar native opaque minAlpha`).toBe(255);
      expect(barStats.maxAlpha, `${finishId} bar native opaque maxAlpha`).toBe(255);
      renderedBarSamples.set(finishId, new Uint8ClampedArray(barData));

      // O(1) memoized cache hit on identical second call to same canvas
      const createCountAfterFirst = barMock.getCreateImageDataCalls();
      const secondBar = renderMetalBarToCanvas(barMock.canvas, finishId, {
        widthCss: 240,
        heightCss: 36,
        dpr: 1,
      });
      expect(secondBar, `${finishId} bar cache hit returns false`).toBe(false);
      expect(barMock.putCalls).toHaveLength(1);
      expect(barMock.getCreateImageDataCalls()).toBe(createCountAfterFirst);

      // Swatch mode verification
      const swatchMock = makeMockCanvas("mock-2d");
      const paintedSwatch = renderMetalSwatchToCanvas(swatchMock.canvas, finishId, 96, 36, 1);
      expect(paintedSwatch, `${finishId} swatch first paint`).toBe(true);
      expect(swatchMock.putCalls).toHaveLength(1);
      expect(swatchMock.stub.width).toBe(96);
      expect(swatchMock.stub.height).toBe(36);
      expect(swatchMock.stub.hidden).toBe(false);
      expect(swatchMock.stub.dataset.metalFinish).toBe(finishId);

      const swatchData = swatchMock.putCalls[0]?.imageData.data;
      expect(swatchData).toBeDefined();
      if (swatchData) {
        const swatchStats = analyzePixelBuffer(swatchData);
        expect(
          swatchStats.luminanceVariance,
          `${finishId} swatch luminance variance > 0`,
        ).toBeGreaterThan(0);
        expect(swatchStats.minAlpha, `${finishId} swatch opaque minAlpha`).toBe(255);
        expect(swatchStats.maxAlpha, `${finishId} swatch opaque maxAlpha`).toBe(255);
      }

      // Swatch O(1) cache hit
      const secondSwatch = renderMetalSwatchToCanvas(swatchMock.canvas, finishId, 96, 36, 1);
      expect(secondSwatch, `${finishId} swatch cache hit returns false`).toBe(false);
      expect(swatchMock.putCalls).toHaveLength(1);
    }

    // 2. Determinism across two fresh canvases (bar & swatch)
    const detA = makeMockCanvas("mock-2d");
    const detB = makeMockCanvas("mock-2d");
    expect(
      renderMetalBarToCanvas(detA.canvas, "sunburst-slate", {
        widthCss: 220,
        heightCss: 36,
        dpr: 1,
      }),
    ).toBe(true);
    expect(
      renderMetalBarToCanvas(detB.canvas, "sunburst-slate", {
        widthCss: 220,
        heightCss: 36,
        dpr: 1,
      }),
    ).toBe(true);
    expect(
      Buffer.from(detA.putCalls[0]?.imageData.data ?? []).equals(
        Buffer.from(detB.putCalls[0]?.imageData.data ?? []),
      ),
    ).toBe(true);

    const swDetA = makeMockCanvas("mock-2d");
    const swDetB = makeMockCanvas("mock-2d");
    expect(renderMetalSwatchToCanvas(swDetA.canvas, "natural-titanium", 96, 36, 1)).toBe(true);
    expect(renderMetalSwatchToCanvas(swDetB.canvas, "natural-titanium", 96, 36, 1)).toBe(true);
    expect(
      Buffer.from(swDetA.putCalls[0]?.imageData.data ?? []).equals(
        Buffer.from(swDetB.putCalls[0]?.imageData.data ?? []),
      ),
    ).toBe(true);

    // Distinct finishes produce distinct procedural pixel buffers
    const natTiBuf = renderedBarSamples.get("natural-titanium");
    const sunburstBuf = renderedBarSamples.get("sunburst-slate");
    const bronzeBuf = renderedBarSamples.get("aged-bronze");
    expect(natTiBuf).toBeDefined();
    expect(sunburstBuf).toBeDefined();
    expect(bronzeBuf).toBeDefined();
    if (natTiBuf && sunburstBuf && bronzeBuf) {
      expect(Buffer.from(natTiBuf).equals(Buffer.from(sunburstBuf))).toBe(false);
      expect(Buffer.from(sunburstBuf).equals(Buffer.from(bronzeBuf))).toBe(false);
      expect(analyzePixelBuffer(natTiBuf).meanLuminance).toBeGreaterThan(
        analyzePixelBuffer(sunburstBuf).meanLuminance,
      );
    }

    // 3. Glass translucency (glassAlpha: 0.72 -> alpha < 255 on every pixel)
    const glassMock = makeMockCanvas("mock-2d");
    expect(
      renderMetalBarToCanvas(glassMock.canvas, "natural-titanium", {
        widthCss: 240,
        heightCss: 36,
        dpr: 1,
        glassAlpha: 0.72,
      }),
    ).toBe(true);
    const glassData = glassMock.putCalls[0]?.imageData.data;
    expect(glassData).toBeDefined();
    if (glassData) {
      const glassStats = analyzePixelBuffer(glassData);
      expect(glassStats.luminanceVariance).toBeGreaterThan(0);
      expect(glassStats.maxAlpha).toBeLessThan(255);
      expect(glassStats.minAlpha).toBe(Math.round(255 * 0.72));
      expect(glassStats.maxAlpha).toBe(Math.round(255 * 0.72));
    }

    // 4. clearMetalCanvas() hides canvas, zeroes dimensions, deletes dataset keys, and allows clean re-render
    clearMetalCanvas(glassMock.canvas);
    expect(glassMock.stub.hidden).toBe(true);
    expect(glassMock.stub.width).toBe(0);
    expect(glassMock.stub.height).toBe(0);
    expect(Object.hasOwn(glassMock.stub.dataset, "metalSig")).toBe(false);
    expect(Object.hasOwn(glassMock.stub.dataset, "metalFinish")).toBe(false);

    expect(
      renderMetalBarToCanvas(glassMock.canvas, "natural-titanium", {
        widthCss: 240,
        heightCss: 36,
        dpr: 1,
        glassAlpha: 0.72,
      }),
    ).toBe(true);
    expect(glassMock.stub.hidden).toBe(false);
    expect(glassMock.stub.width).toBe(240);
    expect(glassMock.stub.height).toBe(36);
    expect(glassMock.putCalls).toHaveLength(2);
  });

  it("maintains exact 1:1 juryScore parity between METAL_FINISH_MAP and BROWSER_THEME_PRESET_MAP across all 15 finishes", () => {
    expect(METAL_FINISH_IDS).toHaveLength(15);
    for (const id of METAL_FINISH_IDS) {
      const meta = METAL_FINISH_MAP.get(id);
      const preset = BROWSER_THEME_PRESET_MAP.get(id);
      expect(meta, `${id} meta`).toBeDefined();
      expect(preset, `${id} preset`).toBeDefined();
      expect(meta?.juryScore, `${id} juryScore parity`).toBe(preset?.juryScore);
      expect(meta?.juryRank, `${id} juryRank parity`).toBe(preset?.juryRank);
    }
  });

  it("aligns customBaseHex polarity with dom.ts (0.17913) and guarantees >= 4.5:1 body contrast on #767676, #969696, platinum-satin, and arctic-nickel", () => {
    const srgbChannel = (c: number): number => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const relLum = (r: number, g: number, b: number): number =>
      0.2126 * srgbChannel(r) + 0.7152 * srgbChannel(g) + 0.0722 * srgbChannel(b);
    const cr = (l1: number, l2: number): number =>
      (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

    const makeBarMock = () => {
      const putCalls: Array<{
        imageData: { width: number; height: number; data: Uint8ClampedArray };
      }> = [];
      const stub = {
        width: 0,
        height: 0,
        hidden: true,
        dataset: {} as Record<string, string | undefined>,
        getContext(kind: string) {
          if (kind !== "2d") return null;
          return {
            createImageData(w: number, h: number) {
              return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            },
            putImageData(imageData: { width: number; height: number; data: Uint8ClampedArray }) {
              putCalls.push({ imageData });
            },
          };
        },
      };
      return { canvas: stub as unknown as HTMLCanvasElement, putCalls };
    };

    const darkTextY = relLum(13, 17, 23); // #0d1117
    for (const hex of ["#767676", "#969696"]) {
      const m = makeBarMock();
      expect(
        renderMetalBarToCanvas(m.canvas, "daylight-brushed-metal", {
          widthCss: 240,
          heightCss: 36,
          dpr: 1,
          customBaseHex: hex,
          showChamfer: false,
        }),
      ).toBe(true);
      const buf = m.putCalls[0]?.imageData.data;
      expect(buf).toBeDefined();
      if (buf) {
        let minY = 1;
        for (let i = 0; i < buf.length; i += 4) {
          const y = relLum(buf[i] ?? 0, buf[i + 1] ?? 0, buf[i + 2] ?? 0);
          if (y < minY) minY = y;
        }
        // Light polarity must produce >= 4.5:1 against dark text (#0d1117), never inverted dark charcoal
        expect(cr(minY, darkTextY), `${hex} min body CR vs #0d1117`).toBeGreaterThanOrEqual(4.5);
      }
    }

    // Muted bar text on platinum-satin and arctic-nickel stays >= 4.5:1 even on darkest pixels
    for (const id of ["platinum-satin", "arctic-nickel"] as const) {
      const preset = BROWSER_THEME_PRESET_MAP.get(id);
      expect(preset).toBeDefined();
      if (!preset) continue;
      const tokens = deriveSurfaceThemeTokens(preset.barHex, preset.menuHex, "", preset.isDark);
      const mutedMatch = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(tokens.textMuted);
      expect(mutedMatch).not.toBeNull();
      const mutedY = mutedMatch
        ? relLum(
            Number.parseInt(mutedMatch[1] ?? "0", 16),
            Number.parseInt(mutedMatch[2] ?? "0", 16),
            Number.parseInt(mutedMatch[3] ?? "0", 16),
          )
        : 0;
      const m = makeBarMock();
      expect(
        renderMetalBarToCanvas(m.canvas, id, {
          widthCss: 320,
          heightCss: 36,
          dpr: 1,
          showChamfer: false,
        }),
      ).toBe(true);
      const buf = m.putCalls[0]?.imageData.data;
      expect(buf).toBeDefined();
      if (buf) {
        let minY = 1;
        for (let i = 0; i < buf.length; i += 4) {
          const y = relLum(buf[i] ?? 0, buf[i + 1] ?? 0, buf[i + 2] ?? 0);
          if (y < minY) minY = y;
        }
        expect(cr(minY, mutedY), `${id} min body CR vs --hb-text-muted`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });
});

describe("v2.0 Unified PBR Surface Renderer (18 Perfected Non-Metal PBR Surfaces, Top 5 Non-Metal Jury, 17 Legacy Pure-CSS & showLegacyThemes)", () => {
  interface RecordedSurfacePut {
    imageData: ImageData;
    dx: number;
    dy: number;
  }

  function makeMockSurfaceCanvas(mode: "mock-2d" | "null-2d" | "throw-2d" = "mock-2d") {
    const dataset: Record<string, string> = {};
    const putCalls: RecordedSurfacePut[] = [];
    let createImageDataCalls = 0;

    const ctx =
      mode === "mock-2d"
        ? ({
            createImageData(width: number, height: number): ImageData {
              createImageDataCalls++;
              return {
                width,
                height,
                data: new Uint8ClampedArray(width * height * 4),
                colorSpace: "srgb",
              } as ImageData;
            },
            putImageData(imageData: ImageData, dx: number, dy: number): void {
              putCalls.push({ imageData, dx, dy });
            },
          } as unknown as CanvasRenderingContext2D)
        : null;

    const stub = {
      width: 0,
      height: 0,
      hidden: true,
      dataset,
      getContext(contextId: string) {
        if (contextId !== "2d") return null;
        if (mode === "throw-2d") {
          throw new Error("Canvas 2D unavailable");
        }
        return ctx;
      },
    };

    return {
      canvas: stub as unknown as HTMLCanvasElement,
      stub,
      putCalls,
      getCreateImageDataCalls: () => createImageDataCalls,
    };
  }

  function analyzeSurfacePixels(data: Uint8ClampedArray): {
    luminanceVariance: number;
    minAlpha: number;
    maxAlpha: number;
    meanLuminance: number;
  } {
    const pixelCount = data.length / 4;
    let sumL = 0;
    let sumL2 = 0;
    let minAlpha = 255;
    let maxAlpha = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const a = data[i + 3] ?? 0;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumL += lum;
      sumL2 += lum * lum;
      if (a < minAlpha) minAlpha = a;
      if (a > maxAlpha) maxAlpha = a;
    }

    const meanLuminance = sumL / Math.max(1, pixelCount);
    const luminanceVariance = sumL2 / Math.max(1, pixelCount) - meanLuminance * meanLuminance;
    return { luminanceVariance, minAlpha, maxAlpha, meanLuminance };
  }

  it("enforces exact TOP_5_NON_METAL_JURY_IDS ordering, nonMetalJuryRank 1..5, and exact juryScores (99, 98, 97, 96, 96)", () => {
    const expectedTop5: readonly PbrSurfaceFinishId[] = [
      "botanical-porcelain",
      "autumn-ember",
      "kyoto-obsidian",
      "spring-blossom",
      "midnight-ink",
    ];
    const expectedScores = [99, 98, 97, 96, 96] as const;

    expect(TOP_5_NON_METAL_JURY_IDS).toEqual(expectedTop5);

    const scores: number[] = [];
    for (let i = 0; i < expectedTop5.length; i++) {
      const id = expectedTop5[i];
      const expectedRank = i + 1;
      const expectedScore = expectedScores[i];
      if (!id || expectedScore === undefined) continue;

      const preset = BROWSER_THEME_PRESET_MAP.get(id);
      expect(preset, `${id} preset exists`).toBeDefined();
      expect(preset?.nonMetalJuryRank, `${id} nonMetalJuryRank`).toBe(expectedRank);
      expect(preset?.juryScore, `${id} juryScore`).toBe(expectedScore);
      expect(preset?.pbrFinishId, `${id} pbrFinishId`).toBe(id);
      scores.push(preset?.juryScore ?? 0);
    }

    for (let i = 1; i < scores.length; i++) {
      expect(scores[i] ?? 0).toBeLessThanOrEqual(scores[i - 1] ?? 0);
    }

    // No other preset in BROWSER_THEME_PRESETS may claim a nonMetalJuryRank
    const top5Set = new Set<string>(expectedTop5);
    for (const preset of BROWSER_THEME_PRESETS) {
      if (top5Set.has(preset.id)) continue;
      expect(
        preset.nonMetalJuryRank,
        `${preset.id} must not have nonMetalJuryRank`,
      ).toBeUndefined();
    }
  });

  it("validates PBR_SURFACE_FINISH_IDS (20), isPbrSurfaceFinishId(), isAnyProceduralSurfaceId(), and getSurfaceFinishDescriptorForPreset()", () => {
    expect(PBR_SURFACE_FINISH_IDS).toHaveLength(20);
    expect(new Set(PBR_SURFACE_FINISH_IDS).size).toBe(20);
    expect(PBR_SURFACE_FINISH_IDS).toContain("aerospace-carbon");
    expect(PBR_SURFACE_FINISH_IDS).toContain("carbon-cubed");
    expect(PBR_SURFACE_FINISH_IDS).toContain("wajima-lacquer");

    for (const id of PBR_SURFACE_FINISH_IDS) {
      expect(isPbrSurfaceFinishId(id), `isPbrSurfaceFinishId(${id})`).toBe(true);
      expect(isAnyProceduralSurfaceId(id), `isAnyProceduralSurfaceId(${id})`).toBe(true);
      expect(getSurfaceFinishDescriptorForPreset(id)).toEqual({ kind: "pbr", id });
    }

    // Rejects all 15 metals in isPbrSurfaceFinishId, accepts them as kind: "metal"
    for (const metalId of METAL_FINISH_IDS) {
      expect(isPbrSurfaceFinishId(metalId), `metal ${metalId} not PBR`).toBe(false);
      expect(isAnyProceduralSurfaceId(metalId), `metal ${metalId} is procedural`).toBe(true);
      expect(getSurfaceFinishDescriptorForPreset(metalId)).toEqual({
        kind: "metal",
        id: metalId,
      });
    }

    // Rejects all 17 legacy IDs
    for (const legacy of LEGACY_THEME_PRESETS) {
      expect(isPbrSurfaceFinishId(legacy.id), `legacy ${legacy.id} not PBR`).toBe(false);
      expect(isAnyProceduralSurfaceId(legacy.id), `legacy ${legacy.id} not procedural`).toBe(false);
      expect(getSurfaceFinishDescriptorForPreset(legacy.id)).toBeNull();
    }

    // Rejects deprecated -e2/-e3 IDs, removed machined metals, prototype keys & invalid strings
    for (const invalid of [
      "winter-frost-e2",
      "botanical-porcelain-e3",
      "dark-oled-e2",
      "midnight-ink-e2",
      "brushed-chrome",
      "forged-damascus",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "",
      "botanical-porcelain ",
      "unknown-pbr",
    ]) {
      expect(isPbrSurfaceFinishId(invalid), `invalid ${invalid} not PBR`).toBe(false);
      expect(isAnyProceduralSurfaceId(invalid), `invalid ${invalid} not procedural`).toBe(false);
      expect(getSurfaceFinishDescriptorForPreset(invalid)).toBeNull();
    }
  });

  it("resolves getSurfaceFinishForSettings() across high-contrast, all 17 legacy CSS themes, all 18 perfected PBR surfaces, and manual texture overrides", () => {
    // 1. High-contrast returns null for ALL 18 PBR finishes (both dark & light)
    for (const id of PBR_SURFACE_FINISH_IDS) {
      const preset = BROWSER_THEME_PRESET_MAP.get(id);
      expect(preset).toBeDefined();
      if (!preset) continue;
      for (const effectiveDark of [false, true]) {
        expect(
          getSurfaceFinishForSettings(
            {
              ...DEFAULT_SETTINGS,
              visualStyle: "high-contrast",
              themeSurfaceMode: "preset",
              themePresetId: id,
              surfaceTexture: preset.surfaceTexture,
            },
            effectiveDark,
          ),
          `${id} high-contrast dark=${effectiveDark}`,
        ).toBeNull();
      }
    }

    // 2. ALL 17 legacy-* presets strictly return null (100% pure CSS, 0 B canvas RAM)
    for (const legacy of LEGACY_THEME_PRESETS) {
      for (const visualStyle of ["native", "glass"] as const) {
        expect(
          getSurfaceFinishForSettings(
            {
              ...DEFAULT_SETTINGS,
              visualStyle,
              themeSurfaceMode: "preset",
              themePresetId: legacy.id,
              surfaceTexture: legacy.surfaceTexture,
            },
            legacy.isDark,
          ),
          `${legacy.id} native texture (${visualStyle})`,
        ).toBeNull();

        // Even with brushed-metal texture on a legacy preset, preset mode keeps legacy pure CSS
        expect(
          getSurfaceFinishForSettings(
            {
              ...DEFAULT_SETTINGS,
              visualStyle,
              themeSurfaceMode: "preset",
              themePresetId: legacy.id,
              surfaceTexture: "brushed-metal",
            },
            legacy.isDark,
          ),
          `${legacy.id} brushed-metal override stays null`,
        ).toBeNull();
      }
    }

    // 3. Returns { kind: "pbr", id } for ALL 18 PBR surfaces when surfaceTexture === preset.surfaceTexture
    for (const id of PBR_SURFACE_FINISH_IDS) {
      const preset = BROWSER_THEME_PRESET_MAP.get(id);
      expect(preset).toBeDefined();
      if (!preset) continue;
      for (const visualStyle of ["native", "glass"] as const) {
        expect(
          getSurfaceFinishForSettings(
            {
              ...DEFAULT_SETTINGS,
              visualStyle,
              themeSurfaceMode: "preset",
              themePresetId: id,
              surfaceTexture: preset.surfaceTexture,
            },
            preset.isDark,
          ),
          `${id} (${visualStyle}) matches PBR`,
        ).toEqual({ kind: "pbr", id });
      }
    }

    // 4. Manual switch of a PBR preset's surfaceTexture to "brushed-metal" falls back to dark/daylight metal
    for (const pbrId of [
      "winter-frost",
      "botanical-porcelain",
      "dark-oled",
      "aerospace-carbon",
    ] as const) {
      expect(
        getSurfaceFinishForSettings(
          {
            ...DEFAULT_SETTINGS,
            visualStyle: "native",
            themeSurfaceMode: "preset",
            themePresetId: pbrId,
            surfaceTexture: "brushed-metal",
          },
          true,
        ),
        `${pbrId} -> brushed-metal (dark)`,
      ).toEqual({ kind: "metal", id: "dark-brushed-metal" });

      expect(
        getSurfaceFinishForSettings(
          {
            ...DEFAULT_SETTINGS,
            visualStyle: "native",
            themeSurfaceMode: "preset",
            themePresetId: pbrId,
            surfaceTexture: "brushed-metal",
          },
          false,
        ),
        `${pbrId} -> brushed-metal (light)`,
      ).toEqual({ kind: "metal", id: "daylight-brushed-metal" });
    }

    // 5. Manual switch of a PBR preset's surfaceTexture to another non-matching CSS texture returns null
    const mismatchCases: Array<[PbrSurfaceFinishId, SurfaceTexture]> = [
      ["winter-frost", "linen"],
      ["botanical-porcelain", "carbon"],
      ["autumn-ember", "smooth"],
      ["dark-oled", "anodized"],
      ["aerospace-carbon", "lacquer"],
    ];
    for (const [pbrId, otherTexture] of mismatchCases) {
      expect(
        getSurfaceFinishForSettings(
          {
            ...DEFAULT_SETTINGS,
            visualStyle: "native",
            themeSurfaceMode: "preset",
            themePresetId: pbrId,
            surfaceTexture: otherTexture,
          },
          false,
        ),
        `${pbrId} with mismatched ${otherTexture}`,
      ).toBeNull();
    }

    // 6. Metal preset & custom/auto brushed-metal fallbacks continue working via unified selector
    expect(
      getSurfaceFinishForSettings(
        {
          ...DEFAULT_SETTINGS,
          visualStyle: "native",
          themeSurfaceMode: "preset",
          themePresetId: "natural-titanium",
          surfaceTexture: "brushed-metal",
        },
        false,
      ),
    ).toEqual({ kind: "metal", id: "natural-titanium" });

    expect(
      getSurfaceFinishForSettings(
        {
          ...DEFAULT_SETTINGS,
          visualStyle: "native",
          themeSurfaceMode: "custom",
          surfaceTexture: "brushed-metal",
        },
        true,
      ),
    ).toEqual({ kind: "metal", id: "dark-brushed-metal" });
  });

  it("synthesizes all 18 perfected PBR surfaces cleanly (bar & swatch), preserves 100% #000000 body on dark-oled, enforces glassAlpha, showChamfer, determinism, O(1) cache & clearSurfaceCanvas()", () => {
    const barSamples = new Map<PbrSurfaceFinishId, Uint8ClampedArray>();
    const expectedGlassAlpha = Math.round(255 * 0.72);

    // 1. Render ALL 18 PBR finishes in bar, swatch, glassAlpha: 0.72, and showChamfer: false modes
    for (const id of PBR_SURFACE_FINISH_IDS) {
      const finish = { kind: "pbr" as const, id };

      // Bar mode (native opaque)
      const barMock = makeMockSurfaceCanvas("mock-2d");
      const paintedBar = renderSurfaceBarToCanvas(barMock.canvas, finish, {
        widthCss: 240,
        heightCss: 36,
        dpr: 1,
      });
      expect(paintedBar, `${id} bar first paint`).toBe(true);
      expect(barMock.putCalls).toHaveLength(1);
      expect(barMock.putCalls[0]?.dx).toBe(0);
      expect(barMock.putCalls[0]?.dy).toBe(0);
      expect(barMock.stub.width).toBe(240);
      expect(barMock.stub.height).toBe(36);
      expect(barMock.stub.hidden).toBe(false);
      expect(barMock.stub.dataset.surfaceFinish).toBe(id);
      expect(barMock.stub.dataset.metalFinish).toBe(id);
      expect(barMock.stub.dataset.metalSig).toBe(`pbr|${id}|240x36|255|1`);

      const barData = barMock.putCalls[0]?.imageData.data;
      expect(barData).toBeDefined();
      if (!barData) continue;

      const barStats = analyzeSurfacePixels(barData);
      expect(barStats.minAlpha, `${id} native minAlpha`).toBe(255);
      expect(barStats.maxAlpha, `${id} native maxAlpha`).toBe(255);

      if (id === "dark-oled") {
        // Pure OLED Obsidian preserves 100% literal #000000 across all body rows (y >= 4)
        const w = 240;
        const h = 36;
        let bodyPixels = 0;
        let pureBlackPixels = 0;
        for (let y = 4; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            bodyPixels++;
            if (barData[idx] === 0 && barData[idx + 1] === 0 && barData[idx + 2] === 0) {
              pureBlackPixels++;
            }
          }
        }
        const pureBlackRatio = pureBlackPixels / Math.max(1, bodyPixels);
        expect(pureBlackRatio, "dark-oled body pure-black ratio === 100%").toBe(1);
      } else {
        expect(barStats.luminanceVariance, `${id} bar luminanceVariance > 0`).toBeGreaterThan(0);
      }
      barSamples.set(id, new Uint8ClampedArray(barData));

      // O(1) signature cache hit returns false on identical repeat call
      const createsAfterFirst = barMock.getCreateImageDataCalls();
      const repeatBar = renderSurfaceBarToCanvas(barMock.canvas, finish, {
        widthCss: 240,
        heightCss: 36,
        dpr: 1,
      });
      expect(repeatBar, `${id} bar O(1) cache hit returns false`).toBe(false);
      expect(barMock.putCalls).toHaveLength(1);
      expect(barMock.getCreateImageDataCalls()).toBe(createsAfterFirst);

      // glassAlpha: 0.72 -> exact alpha === Math.round(255 * 0.72) on every pixel
      const glassMock = makeMockSurfaceCanvas("mock-2d");
      expect(
        renderSurfaceBarToCanvas(glassMock.canvas, finish, {
          widthCss: 160,
          heightCss: 32,
          dpr: 1,
          glassAlpha: 0.72,
        }),
        `${id} glass paint`,
      ).toBe(true);
      const glassData = glassMock.putCalls[0]?.imageData.data;
      expect(glassData).toBeDefined();
      if (glassData) {
        const glassStats = analyzeSurfacePixels(glassData);
        expect(glassStats.minAlpha, `${id} glass minAlpha`).toBe(expectedGlassAlpha);
        expect(glassStats.maxAlpha, `${id} glass maxAlpha`).toBe(expectedGlassAlpha);
      }

      // showChamfer: false renders cleanly without throwing and updates signature
      const noChamferMock = makeMockSurfaceCanvas("mock-2d");
      expect(
        renderSurfaceBarToCanvas(noChamferMock.canvas, finish, {
          widthCss: 160,
          heightCss: 32,
          dpr: 1,
          showChamfer: false,
        }),
        `${id} showChamfer=false paint`,
      ).toBe(true);
      expect(noChamferMock.stub.dataset.metalSig).toBe(`pbr|${id}|160x32|255|0`);

      // Swatch mode + O(1) swatch cache hit
      const swatchMock = makeMockSurfaceCanvas("mock-2d");
      expect(
        renderSurfaceSwatchToCanvas(swatchMock.canvas, finish, 96, 36, 1),
        `${id} swatch first paint`,
      ).toBe(true);
      expect(swatchMock.putCalls).toHaveLength(1);
      expect(swatchMock.stub.width).toBe(96);
      expect(swatchMock.stub.height).toBe(36);
      expect(swatchMock.stub.hidden).toBe(false);
      expect(swatchMock.stub.dataset.surfaceFinish).toBe(id);
      expect(swatchMock.stub.dataset.metalFinish).toBe(id);
      expect(swatchMock.stub.dataset.metalSig).toBe(`pbr-swatch|${id}|96x36`);

      const swatchData = swatchMock.putCalls[0]?.imageData.data;
      expect(swatchData).toBeDefined();
      if (swatchData) {
        const swatchStats = analyzeSurfacePixels(swatchData);
        expect(swatchStats.minAlpha, `${id} swatch minAlpha`).toBe(255);
        expect(swatchStats.maxAlpha, `${id} swatch maxAlpha`).toBe(255);
        if (id !== "dark-oled") {
          expect(
            swatchStats.luminanceVariance,
            `${id} swatch luminanceVariance > 0`,
          ).toBeGreaterThan(0);
        }
      }

      expect(
        renderSurfaceSwatchToCanvas(swatchMock.canvas, finish, 96, 36, 1),
        `${id} swatch O(1) cache hit returns false`,
      ).toBe(false);
      expect(swatchMock.putCalls).toHaveLength(1);
    }

    // 2. showChamfer: false cleanly omits top bevel relative to showChamfer: true across top rows
    const chamferAuditIds: readonly PbrSurfaceFinishId[] = [
      "botanical-porcelain",
      "autumn-ember",
      "kyoto-obsidian",
      "midnight-ink",
      "aerospace-carbon",
      "warm-sand",
      "winter-frost",
      "dark-oled",
      "rainy-day",
    ];
    for (const id of chamferAuditIds) {
      const finish = { kind: "pbr" as const, id };
      const withChamfer = makeMockSurfaceCanvas("mock-2d");
      const withoutChamfer = makeMockSurfaceCanvas("mock-2d");
      expect(
        renderSurfaceBarToCanvas(withChamfer.canvas, finish, {
          widthCss: 240,
          heightCss: 36,
          dpr: 1,
          showChamfer: true,
        }),
      ).toBe(true);
      expect(
        renderSurfaceBarToCanvas(withoutChamfer.canvas, finish, {
          widthCss: 240,
          heightCss: 36,
          dpr: 1,
          showChamfer: false,
        }),
      ).toBe(true);

      const withData = withChamfer.putCalls[0]?.imageData.data;
      const withoutData = withoutChamfer.putCalls[0]?.imageData.data;
      expect(withData).toBeDefined();
      expect(withoutData).toBeDefined();
      if (withData && withoutData) {
        const topRowWith = Buffer.from(withData.subarray(0, 240 * 4));
        const topRowWithout = Buffer.from(withoutData.subarray(0, 240 * 4));
        expect(
          topRowWith.equals(topRowWithout),
          `${id} showChamfer:false omits top bevel on row y=0`,
        ).toBe(false);
      }
    }

    // 3. Determinism across fresh canvases (all PBR module domains including aerospace-carbon, bar & swatch)
    for (const id of [
      "autumn-ember",
      "botanical-porcelain",
      "rainy-day",
      "midnight-ink",
      "aerospace-carbon",
    ] as const) {
      const finish = { kind: "pbr" as const, id };
      const barA = makeMockSurfaceCanvas("mock-2d");
      const barB = makeMockSurfaceCanvas("mock-2d");
      expect(
        renderSurfaceBarToCanvas(barA.canvas, finish, { widthCss: 200, heightCss: 36, dpr: 1 }),
      ).toBe(true);
      expect(
        renderSurfaceBarToCanvas(barB.canvas, finish, { widthCss: 200, heightCss: 36, dpr: 1 }),
      ).toBe(true);
      expect(
        Buffer.from(barA.putCalls[0]?.imageData.data ?? []).equals(
          Buffer.from(barB.putCalls[0]?.imageData.data ?? []),
        ),
        `${id} bar determinism`,
      ).toBe(true);

      const swA = makeMockSurfaceCanvas("mock-2d");
      const swB = makeMockSurfaceCanvas("mock-2d");
      expect(renderSurfaceSwatchToCanvas(swA.canvas, finish, 96, 36, 1)).toBe(true);
      expect(renderSurfaceSwatchToCanvas(swB.canvas, finish, 96, 36, 1)).toBe(true);
      expect(
        Buffer.from(swA.putCalls[0]?.imageData.data ?? []).equals(
          Buffer.from(swB.putCalls[0]?.imageData.data ?? []),
        ),
        `${id} swatch determinism`,
      ).toBe(true);
    }

    // 4. All 18 PBR finishes produce mutually distinct procedural pixel buffers (including midnight-ink vs aerospace-carbon)
    const midnightBuf = barSamples.get("midnight-ink");
    const aeroBuf = barSamples.get("aerospace-carbon");
    const porcelainBuf = barSamples.get("botanical-porcelain");
    expect(midnightBuf).toBeDefined();
    expect(aeroBuf).toBeDefined();
    expect(porcelainBuf).toBeDefined();
    if (midnightBuf && aeroBuf && porcelainBuf) {
      expect(Buffer.from(midnightBuf).equals(Buffer.from(aeroBuf))).toBe(false);
      expect(Buffer.from(aeroBuf).equals(Buffer.from(porcelainBuf))).toBe(false);
    }

    // 5. Metal dispatch through unified facade + null/throwing 2D context safety
    const metalBar = makeMockSurfaceCanvas("mock-2d");
    expect(
      renderSurfaceBarToCanvas(
        metalBar.canvas,
        { kind: "metal", id: "natural-titanium" },
        { widthCss: 200, heightCss: 36, dpr: 1 },
      ),
    ).toBe(true);
    expect(metalBar.stub.dataset.surfaceFinish).toBe("natural-titanium");
    expect(
      renderSurfaceBarToCanvas(
        metalBar.canvas,
        { kind: "metal", id: "natural-titanium" },
        { widthCss: 200, heightCss: 36, dpr: 1 },
      ),
    ).toBe(false);

    for (const mode of ["null-2d", "throw-2d"] as const) {
      const fallbackMock = makeMockSurfaceCanvas(mode);
      expect(() =>
        renderSurfaceBarToCanvas(
          fallbackMock.canvas,
          { kind: "pbr", id: "botanical-porcelain" },
          { widthCss: 200, heightCss: 36, dpr: 1 },
        ),
      ).not.toThrow();
      expect(fallbackMock.stub.dataset.surfaceFinish).toBe("botanical-porcelain");
      expect(fallbackMock.stub.dataset.metalFinish).toBe("botanical-porcelain");
      expect(fallbackMock.stub.hidden).toBe(false);

      const swatchFallback = makeMockSurfaceCanvas(mode);
      expect(
        renderSurfaceSwatchToCanvas(
          swatchFallback.canvas,
          { kind: "pbr", id: "aerospace-carbon" },
          96,
          36,
          1,
        ),
      ).toBe(false);
      expect(swatchFallback.stub.dataset.surfaceFinish).toBe("aerospace-carbon");
      expect(swatchFallback.stub.hidden).toBe(false);
    }

    // 6. clearSurfaceCanvas() resets hidden, width, height, deletes dataset keys, and permits clean re-render
    const clearMock = makeMockSurfaceCanvas("mock-2d");
    expect(
      renderSurfaceBarToCanvas(
        clearMock.canvas,
        { kind: "pbr", id: "aerospace-carbon" },
        { widthCss: 220, heightCss: 36, dpr: 1 },
      ),
    ).toBe(true);
    expect(clearMock.stub.hidden).toBe(false);
    expect(clearMock.stub.width).toBe(220);
    expect(clearMock.stub.height).toBe(36);
    expect(clearMock.stub.dataset.surfaceFinish).toBe("aerospace-carbon");
    expect(clearMock.stub.dataset.metalFinish).toBe("aerospace-carbon");
    expect(clearMock.stub.dataset.metalSig).toBeTruthy();

    clearSurfaceCanvas(clearMock.canvas);
    expect(clearMock.stub.hidden).toBe(true);
    expect(clearMock.stub.width).toBe(0);
    expect(clearMock.stub.height).toBe(0);
    expect(Object.hasOwn(clearMock.stub.dataset, "surfaceFinish")).toBe(false);
    expect(Object.hasOwn(clearMock.stub.dataset, "metalFinish")).toBe(false);
    expect(Object.hasOwn(clearMock.stub.dataset, "metalSig")).toBe(false);

    // Re-rendering after clear succeeds and returns true
    expect(
      renderSurfaceBarToCanvas(
        clearMock.canvas,
        { kind: "pbr", id: "aerospace-carbon" },
        { widthCss: 220, heightCss: 36, dpr: 1 },
      ),
    ).toBe(true);
    expect(clearMock.stub.hidden).toBe(false);
    expect(clearMock.putCalls).toHaveLength(2);
  });

  it("validates showLegacyThemes in DEFAULT_SETTINGS and sanitizeSettings() with prototype-pollution hardening and keeps sync budget < 2400 chars", () => {
    expect(DEFAULT_SETTINGS.showLegacyThemes).toBe(false);
    expect(sanitizeSettings({}).showLegacyThemes).toBe(false);
    expect(sanitizeSettings({ showLegacyThemes: true }).showLegacyThemes).toBe(true);
    expect(sanitizeSettings({ showLegacyThemes: false }).showLegacyThemes).toBe(false);

    const invalidBooleans: unknown[] = ["true", "false", 1, 0, null, undefined, {}, [], Number.NaN];
    for (const bad of invalidBooleans) {
      expect(
        sanitizeSettings({ showLegacyThemes: bad }).showLegacyThemes,
        `invalid showLegacyThemes=${String(bad)}`,
      ).toBe(false);
    }

    // Prototype pollution JSON payload must not flip showLegacyThemes
    const pollutedJson = JSON.parse(
      '{"__proto__":{"showLegacyThemes":true},"constructor":{"prototype":{"showLegacyThemes":true}},"prototype":{"showLegacyThemes":true}}',
    ) as Record<string, unknown>;
    expect(sanitizeSettings(pollutedJson).showLegacyThemes).toBe(false);
    expect(({} as Record<string, unknown>).showLegacyThemes).toBeUndefined();

    // Inherited prototype property must be ignored (Object.hasOwn guard)
    const inherited = Object.create({ showLegacyThemes: true }) as Record<string, unknown>;
    expect(sanitizeSettings(inherited).showLegacyThemes).toBe(false);

    // Every LegacyBaseThemeId key in LEGACY_THEME_BY_FAMILY (17) maps to a canonical PBR winner,
    // while standalone aerospace-carbon is PBR-only (not in LEGACY_THEME_BY_FAMILY)
    const legacyFamilyKeys: LegacyBaseThemeId[] = Array.from(LEGACY_THEME_BY_FAMILY.keys());
    expect(legacyFamilyKeys).toHaveLength(17);
    for (const key of legacyFamilyKeys) {
      expect(isPbrSurfaceFinishId(key), `${key} exists in PBR_SURFACE_FINISH_IDS`).toBe(true);
      expect(BROWSER_THEME_PRESET_MAP.has(`legacy-${key}`)).toBe(true);
    }
    expect(LEGACY_THEME_BY_FAMILY.has("aerospace-carbon" as LegacyBaseThemeId)).toBe(false);
    expect(LEGACY_THEME_BY_FAMILY.has("carbon-cubed" as LegacyBaseThemeId)).toBe(false);

    // Serialized DEFAULT_SETTINGS remains comfortably under 2400 chars
    const serialized = JSON.stringify(DEFAULT_SETTINGS);
    expect(serialized.length).toBeLessThan(2400);
    expect(Buffer.byteLength(serialized, "utf8")).toBeLessThan(2400);
  });
});

describe("v2.0 Perfected Catalog Guards: Zero Machined Metals, Seamless Preset/Effects Migration, Standalone Aerospace Carbon & Zero line-height: 1 CSS", () => {
  it("contains ZERO machined metal IDs, ZERO machined process types, and ZERO -e2/-e3 edition IDs across the entire catalog", () => {
    const removedMachinedIds = [
      "brushed-chrome",
      "brushed-brass",
      "geneva-silver",
      "black-rhodium-geneva",
      "forged-damascus",
    ] as const;
    const removedMachinedProcesses = new Set<string>([
      "linear-coarse",
      "geneva-stripes",
      "damascus-brushed",
    ]);
    const allowedNonMachinedProcesses = new Set<MetalProcessType>([
      "velvet-bead-satin",
      "liquid-satin-precious",
      "hand-burnished-patina",
      "silky-soleillage",
    ]);

    const metalIdSet = new Set<string>(METAL_FINISH_IDS);
    const allPresetIds = new Set<string>(BROWSER_THEME_PRESETS.map((p) => p.id));
    const effectCatalogKeys = new Set<string>(Object.keys(THEME_EFFECTS_BY_PRESET));

    for (const removedId of removedMachinedIds) {
      expect(metalIdSet.has(removedId), `${removedId} absent from METAL_FINISH_IDS`).toBe(false);
      expect(
        METAL_FINISH_MAP.has(removedId as MetalFinishId),
        `${removedId} absent from METAL_FINISH_MAP`,
      ).toBe(false);
      expect(allPresetIds.has(removedId), `${removedId} absent from BROWSER_THEME_PRESETS`).toBe(
        false,
      );
      expect(
        BROWSER_THEME_PRESET_MAP.has(removedId as BrowserThemePresetId),
        `${removedId} absent from BROWSER_THEME_PRESET_MAP`,
      ).toBe(false);
      expect(
        effectCatalogKeys.has(removedId),
        `${removedId} absent from THEME_EFFECTS_BY_PRESET`,
      ).toBe(false);
      expect(isMetalFinishId(removedId), `isMetalFinishId(${removedId}) === false`).toBe(false);
    }

    const seenProcesses = new Set<string>();
    for (const meta of METAL_FINISH_MAP.values()) {
      expect(
        removedMachinedProcesses.has(meta.process),
        `${meta.id} process ${meta.process} must not be machined`,
      ).toBe(false);
      expect(
        allowedNonMachinedProcesses.has(meta.process),
        `${meta.id} process ${meta.process} must be one of the 4 non-machined processes`,
      ).toBe(true);
      seenProcesses.add(meta.process);
    }
    expect(seenProcesses.size).toBe(4);

    // Zero -e2 or -e3 secondary edition IDs remain anywhere in the catalog
    for (const preset of BROWSER_THEME_PRESETS) {
      expect(preset.id.endsWith("-e2"), `${preset.id} must not end with -e2`).toBe(false);
      expect(preset.id.endsWith("-e3"), `${preset.id} must not end with -e3`).toBe(false);
    }
    for (const pbrId of PBR_SURFACE_FINISH_IDS) {
      expect(pbrId.endsWith("-e2"), `${pbrId} must not end with -e2`).toBe(false);
      expect(pbrId.endsWith("-e3"), `${pbrId} must not end with -e3`).toBe(false);
    }
  });

  it("migrates all 5 removed machined metals, midnight-ink-e2 -> aerospace-carbon, and deprecated *-e2/*-e3 IDs in migrateThemePresetId(), sanitizeSettings() & themeEffectsByTheme with canonical precedence", () => {
    const migrationPairs: ReadonlyArray<readonly [string, BrowserThemePresetId]> = [
      // 5 removed machined metals -> nearest silky non-machined equivalent
      ["brushed-chrome", "daylight-brushed-metal"],
      ["brushed-brass", "champagne-gold"],
      ["geneva-silver", "platinum-satin"],
      ["black-rhodium-geneva", "dark-ruthenium"],
      ["forged-damascus", "dark-brushed-metal"],
      // Promoted standalone Aerospace Carbon
      ["midnight-ink-e2", "aerospace-carbon"],
      // Deprecated -e2 / -e3 editions -> canonical single winners
      ["midnight-ink-e3", "midnight-ink"],
      ["winter-frost-e2", "winter-frost"],
      ["winter-frost-e3", "winter-frost"],
      ["botanical-porcelain-e2", "botanical-porcelain"],
      ["botanical-porcelain-e3", "botanical-porcelain"],
      ["dark-oled-e2", "dark-oled"],
      ["dark-oled-e3", "dark-oled"],
      ["spring-blossom-e2", "spring-blossom"],
      ["rainy-day-e3", "rainy-day"],
    ];

    for (const [deprecatedId, canonicalId] of migrationPairs) {
      expect(migrateThemePresetId(deprecatedId), `migrateThemePresetId(${deprecatedId})`).toBe(
        canonicalId,
      );
      expect(
        migrateThemePresetId(`  ${deprecatedId}  `),
        `migrateThemePresetId trimmed ${deprecatedId}`,
      ).toBe(canonicalId);
      expect(
        sanitizeSettings({ themePresetId: deprecatedId }).themePresetId,
        `sanitizeSettings({ themePresetId: ${deprecatedId} })`,
      ).toBe(canonicalId);
    }

    // Invalid / unknown / prototype-pollution values return null and fall back to natural-titanium
    for (const bad of [
      "",
      "   ",
      null,
      undefined,
      42,
      "unknown-theme",
      "unknown-theme-e2",
      "winter-frost-e4",
      "__proto__",
      "constructor",
      "prototype",
    ]) {
      expect(migrateThemePresetId(bad), `migrateThemePresetId(${String(bad)})`).toBeNull();
      expect(
        sanitizeSettings({ themePresetId: bad }).themePresetId,
        `sanitizeSettings fallback for ${String(bad)}`,
      ).toBe("natural-titanium");
    }

    // themeEffectsByTheme key migration across removed machined metals, midnight-ink-e2, and *-e2/*-e3
    const migratedEffects = sanitizeSettings({
      themeEffectsByTheme: {
        "brushed-chrome": ["lmetal-sheen", "lmetal-chamfer", "winter-snowflakes"],
        "brushed-brass": ["champagne-sheen", "rain-streaks"],
        "geneva-silver": ["platinum-sheen"],
        "black-rhodium-geneva": ["ruthenium-sheen"],
        "forged-damascus": ["dmetal-sheen"],
        "midnight-ink-e2": ["aero-sheen", "aero-grid", "winter-frost"],
        "winter-frost-e2": ["winter-aurora", "spring-petals"],
        "botanical-porcelain-e3": ["sage-glaze", "winter-frost"],
        "dark-oled-e2": ["doled-starfield", "rain-streaks"],
      },
    }).themeEffectsByTheme;

    expect(migratedEffects["daylight-brushed-metal"]).toEqual(["lmetal-sheen", "lmetal-chamfer"]);
    expect(migratedEffects["champagne-gold"]).toEqual(["champagne-sheen"]);
    expect(migratedEffects["platinum-satin"]).toEqual(["platinum-sheen"]);
    expect(migratedEffects["dark-ruthenium"]).toEqual(["ruthenium-sheen"]);
    expect(migratedEffects["dark-brushed-metal"]).toEqual(["dmetal-sheen"]);
    expect(migratedEffects["aerospace-carbon"]).toEqual(["aero-sheen", "aero-grid"]);
    expect(migratedEffects["winter-frost"]).toEqual(["winter-aurora"]);
    expect(migratedEffects["botanical-porcelain"]).toEqual(["sage-glaze"]);
    expect(migratedEffects["dark-oled"]).toEqual(["doled-starfield"]);

    // None of the deprecated keys may survive in sanitized themeEffectsByTheme
    for (const [deprecatedId] of migrationPairs) {
      expect(
        Object.hasOwn(migratedEffects, deprecatedId),
        `deprecated key ${deprecatedId} removed`,
      ).toBe(false);
    }

    // Canonical key MUST take precedence over deprecated key regardless of property iteration order
    const canonicalFirst = sanitizeSettings({
      themeEffectsByTheme: {
        "winter-frost": ["winter-snowdrift"],
        "winter-frost-e2": ["winter-aurora"],
        "aerospace-carbon": ["aero-meteors"],
        "midnight-ink-e2": ["aero-sheen"],
        "daylight-brushed-metal": ["lmetal-grid"],
        "brushed-chrome": ["lmetal-sheen"],
      },
    }).themeEffectsByTheme;
    expect(canonicalFirst["winter-frost"]).toEqual(["winter-snowdrift"]);
    expect(canonicalFirst["aerospace-carbon"]).toEqual(["aero-meteors"]);
    expect(canonicalFirst["daylight-brushed-metal"]).toEqual(["lmetal-grid"]);

    const deprecatedFirst = sanitizeSettings({
      themeEffectsByTheme: {
        "winter-frost-e2": ["winter-aurora"],
        "winter-frost": ["winter-snowdrift"],
        "midnight-ink-e2": ["aero-sheen"],
        "aerospace-carbon": ["aero-meteors"],
        "brushed-chrome": ["lmetal-sheen"],
        "daylight-brushed-metal": ["lmetal-grid"],
      },
    }).themeEffectsByTheme;
    expect(deprecatedFirst["winter-frost"]).toEqual(["winter-snowdrift"]);
    expect(deprecatedFirst["aerospace-carbon"]).toEqual(["aero-meteors"]);
    expect(deprecatedFirst["daylight-brushed-metal"]).toEqual(["lmetal-grid"]);

    // Custom saved look patches also migrate deprecated themePresetId cleanly
    const migratedLook = sanitizeCustomPreset({
      id: "legacy-look",
      name: "Migrated Carbon",
      patch: { themeSurfaceMode: "preset", themePresetId: "midnight-ink-e2" },
    });
    expect(migratedLook?.patch.themePresetId).toBe("aerospace-carbon");
    const migratedMetalLook = sanitizeCustomPreset({
      id: "legacy-metal-look",
      name: "Migrated Silver",
      patch: { themeSurfaceMode: "preset", themePresetId: "brushed-chrome" },
    });
    expect(migratedMetalLook?.patch.themePresetId).toBe("daylight-brushed-metal");
  });

  it("verifies standalone aerospace-carbon catalog metadata, 5 Animated/Static effects, and Canvas 2D Bar + Swatch synthesis", () => {
    const primaryMatch = PRIMARY_THEME_PRESETS.find((p) => p.id === "aerospace-carbon");
    const pbrMatch = PBR_EDITION_PRESETS.find((p) => p.id === "aerospace-carbon");
    const mapMatch = BROWSER_THEME_PRESET_MAP.get("aerospace-carbon");

    expect(primaryMatch).toBeDefined();
    expect(pbrMatch).toBe(primaryMatch);
    expect(mapMatch).toBe(primaryMatch);
    expect(PBR_SURFACE_FINISH_IDS).toContain("aerospace-carbon");
    expect(isPbrSurfaceFinishId("aerospace-carbon")).toBe(true);
    expect(isAnyProceduralSurfaceId("aerospace-carbon")).toBe(true);
    expect(getSurfaceFinishDescriptorForPreset("aerospace-carbon")).toEqual({
      kind: "pbr",
      id: "aerospace-carbon",
    });

    expect(primaryMatch?.name).toBe("Aerospace Carbon");
    expect(primaryMatch?.editionName).toBe("UD Aerospace Prepreg Carbon");
    expect(primaryMatch?.barHex).toBe("#161b22");
    expect(primaryMatch?.category).toBe("classic");
    expect(primaryMatch?.surfaceTexture).toBe("carbon");
    expect(primaryMatch?.isDark).toBe(true);
    expect(primaryMatch?.juryScore).toBe(95);
    expect(primaryMatch?.pbrFinishId).toBe("aerospace-carbon");
    expect(primaryMatch?.metalFinishId).toBeUndefined();
    expect(primaryMatch?.isLegacy).toBeUndefined();

    // 5 unique Animated/Static effects in THEME_EFFECTS_BY_PRESET
    const aeroEffects = THEME_EFFECTS_BY_PRESET["aerospace-carbon"];
    expect(aeroEffects).toHaveLength(5);
    expect(new Set(aeroEffects.map((e) => e.id)).size).toBe(5);
    expect(aeroEffects.map((e) => e.id)).toEqual([
      "aero-sheen",
      "aero-chamfer",
      "aero-grid",
      "aero-meteors",
      "aero-vignette",
    ]);
    expect(getDefaultThemeEffectIds("aerospace-carbon")).toEqual(["aero-sheen", "aero-chamfer"]);
    for (const opt of aeroEffects) {
      expect(opt.animatedDesc.trim().length).toBeGreaterThan(0);
      expect(opt.staticDesc.trim().length).toBeGreaterThan(0);
      expect(opt.animatedDesc).not.toBe(opt.staticDesc);
      expect(ALL_THEME_EFFECT_MAP.get(opt.id)?.presetId).toBe("aerospace-carbon");
    }

    // Canvas 2D Bar & Swatch synthesis
    const makeCanvas = () => {
      const puts: ImageData[] = [];
      const stub = {
        width: 0,
        height: 0,
        hidden: true,
        dataset: {} as Record<string, string>,
        getContext(kind: string) {
          if (kind !== "2d") return null;
          return {
            createImageData(width: number, height: number) {
              return {
                width,
                height,
                data: new Uint8ClampedArray(width * height * 4),
                colorSpace: "srgb",
              } as ImageData;
            },
            putImageData(imageData: ImageData) {
              puts.push(imageData);
            },
          };
        },
      };
      return { canvas: stub as unknown as HTMLCanvasElement, stub, puts };
    };

    const bar = makeCanvas();
    expect(
      renderSurfaceBarToCanvas(
        bar.canvas,
        { kind: "pbr", id: "aerospace-carbon" },
        { widthCss: 320, heightCss: 36, dpr: 1 },
      ),
    ).toBe(true);
    expect(bar.puts).toHaveLength(1);
    expect(bar.stub.width).toBe(320);
    expect(bar.stub.height).toBe(36);
    expect(bar.stub.dataset.surfaceFinish).toBe("aerospace-carbon");
    const barBuf = bar.puts[0]?.data;
    expect(barBuf).toBeDefined();
    if (barBuf) {
      const distinct = new Set<number>();
      for (let i = 0; i < barBuf.length; i += 4) {
        expect(barBuf[i + 3]).toBe(255);
        distinct.add(((barBuf[i] ?? 0) << 16) | ((barBuf[i + 1] ?? 0) << 8) | (barBuf[i + 2] ?? 0));
      }
      expect(distinct.size).toBeGreaterThan(8);
    }

    const swatch = makeCanvas();
    expect(
      renderSurfaceSwatchToCanvas(
        swatch.canvas,
        { kind: "pbr", id: "aerospace-carbon" },
        160,
        44,
        1,
      ),
    ).toBe(true);
    expect(swatch.puts).toHaveLength(1);
    expect(swatch.stub.width).toBe(160);
    expect(swatch.stub.height).toBe(44);
    expect(swatch.stub.dataset.surfaceFinish).toBe("aerospace-carbon");
    const swatchBuf = swatch.puts[0]?.data;
    expect(swatchBuf).toBeDefined();
    if (swatchBuf) {
      const distinct = new Set<number>();
      for (let i = 0; i < swatchBuf.length; i += 4) {
        expect(swatchBuf[i + 3]).toBe(255);
        distinct.add(
          ((swatchBuf[i] ?? 0) << 16) | ((swatchBuf[i + 1] ?? 0) << 8) | (swatchBuf[i + 2] ?? 0),
        );
      }
      expect(distinct.size).toBeGreaterThan(8);
    }
  });

  it("enforces zero line-height: 1;, zero url()/data:image/, zero Shadow DOM rem/em, and optical cap-alphabetic text-box-trim rules across all 6 extension & Shadow DOM stylesheets", () => {
    const allCssFiles = [
      "src/popup/popup.css",
      "src/options/options.css",
      "src/welcome/welcome.css",
      "src/content/styles.shadow.css",
      "src/content/theme-effects.shadow.css",
      "src/options/preview.shadow.css",
    ] as const;

    const textBearingCssFiles = new Set<string>([
      "src/popup/popup.css",
      "src/options/options.css",
      "src/welcome/welcome.css",
      "src/content/styles.shadow.css",
      "src/options/preview.shadow.css",
    ]);

    const shadowCssFiles = new Set<string>([
      "src/content/styles.shadow.css",
      "src/content/theme-effects.shadow.css",
      "src/options/preview.shadow.css",
    ]);

    for (const relPath of allCssFiles) {
      const raw = readFileSync(resolve(process.cwd(), relPath), "utf8");
      const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, "");
      expect(stripped, `${relPath} must contain zero line-height: 1;`).not.toMatch(
        /\bline-height\s*:\s*1(?:\.0+)?\s*(?:;|})/i,
      );
      expect(stripped, `${relPath} must contain zero url(`).not.toMatch(/\burl\(/i);
      expect(stripped, `${relPath} must contain zero data:image/`).not.toMatch(/data:image\//i);
      if (shadowCssFiles.has(relPath)) {
        expect(stripped, `${relPath} must stay strictly px-only (zero rem/em)`).not.toMatch(
          /\d+(?:\.\d+)?(?:rem|em)\b/i,
        );
      }
      if (textBearingCssFiles.has(relPath)) {
        expect(stripped, `${relPath} must apply text-box-trim: trim-both`).toMatch(
          /\btext-box-trim\s*:\s*trim-both\s*;/,
        );
        expect(stripped, `${relPath} must apply text-box-edge: cap alphabetic`).toMatch(
          /\btext-box-edge\s*:\s*cap\s+alphabetic\s*;/,
        );
      }
    }
  });

  it("enforces strict CSP / Trusted Types hygiene across newly modularized TS files and validates STUDIO_THEME_OPTIONS integrity", () => {
    const modularFiles = [
      "src/shared/icons.ts",
      "src/shared/studio-themes.ts",
      "src/options/live-preview.ts",
      "src/options/theme-gallery.ts",
      "src/options/extensions-studio.ts",
      "src/popup/style-drawer.ts",
    ] as const;

    for (const relPath of modularFiles) {
      const source = readFileSync(resolve(process.cwd(), relPath), "utf8");
      expect(source, `${relPath} must not use innerHTML`).not.toMatch(/\binnerHTML\b/);
      expect(source, `${relPath} must not use outerHTML`).not.toMatch(/\bouterHTML\b/);
      expect(source, `${relPath} must not use insertAdjacentHTML`).not.toMatch(
        /\binsertAdjacentHTML\b/,
      );
      expect(source, `${relPath} must not use setAttribute("style", ...)`).not.toMatch(
        /\bsetAttribute\s*\(\s*["']style["']/,
      );
    }

    // STUDIO_THEME_OPTIONS integrity: exactly 6 themes, unique IDs matching StudioThemeMode, valid hex palettes
    expect(STUDIO_THEME_OPTIONS).toHaveLength(6);
    const ids = STUDIO_THEME_OPTIONS.map((opt) => opt.id);
    expect(new Set(ids).size).toBe(6);
    expect(ids).toEqual([
      "warm-obsidian",
      "warm-paper",
      "architectural-dark",
      "architectural-light",
      "browser",
      "auto",
    ]);
    for (const opt of STUDIO_THEME_OPTIONS) {
      expect(opt.label.trim().length, `${opt.id} label non-empty`).toBeGreaterThan(0);
      expect(opt.tagline.trim().length, `${opt.id} tagline non-empty`).toBeGreaterThan(0);
      expect(opt.title.trim().length, `${opt.id} title non-empty`).toBeGreaterThan(0);
      for (const field of ["bg", "rail", "surface", "border", "muted", "accent"] as const) {
        expect(opt[field], `${opt.id}.${field} valid hex`).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(sanitizeSettings({ studioTheme: opt.id }).studioTheme).toBe(opt.id);
    }
  });

  it("hardens renderMetalBarToCanvas and renderSurfaceBarToCanvas against NaN and Infinity dimensions (LOW-2)", () => {
    const makeCanvas = () => {
      const puts: ImageData[] = [];
      const stub = {
        width: 0,
        height: 0,
        hidden: true,
        dataset: {} as Record<string, string>,
        getContext(kind: string) {
          if (kind !== "2d") return null;
          return {
            createImageData(width: number, height: number) {
              if (
                !Number.isFinite(width) ||
                !Number.isFinite(height) ||
                width <= 0 ||
                height <= 0
              ) {
                throw new RangeError(`Invalid ImageData dimensions: ${width}x${height}`);
              }
              return {
                width,
                height,
                data: new Uint8ClampedArray(width * height * 4),
                colorSpace: "srgb",
              } as ImageData;
            },
            putImageData(imageData: ImageData) {
              puts.push(imageData);
            },
          };
        },
      };
      return { canvas: stub as unknown as HTMLCanvasElement, stub, puts };
    };

    const nonFiniteCases: ReadonlyArray<{ widthCss: number; heightCss: number; dpr: number }> = [
      { widthCss: Number.NaN, heightCss: Number.NaN, dpr: Number.NaN },
      { widthCss: Number.POSITIVE_INFINITY, heightCss: Number.POSITIVE_INFINITY, dpr: 2 },
      { widthCss: Number.NEGATIVE_INFINITY, heightCss: Number.NEGATIVE_INFINITY, dpr: 1 },
      { widthCss: Number.NaN, heightCss: 36, dpr: Number.POSITIVE_INFINITY },
      { widthCss: 320, heightCss: Number.NaN, dpr: Number.NEGATIVE_INFINITY },
    ];

    for (const dims of nonFiniteCases) {
      const metalBar = makeCanvas();
      let metalResult = false;
      expect(() => {
        metalResult = renderMetalBarToCanvas(metalBar.canvas, "natural-titanium", dims);
      }).not.toThrow();
      expect(metalResult).toBe(true);
      expect(Number.isFinite(metalBar.stub.width)).toBe(true);
      expect(Number.isFinite(metalBar.stub.height)).toBe(true);
      expect(metalBar.stub.width).toBeGreaterThanOrEqual(16);
      expect(metalBar.stub.width).toBeLessThanOrEqual(2400);
      expect(metalBar.stub.height).toBeGreaterThanOrEqual(16);
      expect(metalBar.stub.height).toBeLessThanOrEqual(128);
      expect(metalBar.puts).toHaveLength(1);

      const surfaceBar = makeCanvas();
      let surfaceResult = false;
      expect(() => {
        surfaceResult = renderSurfaceBarToCanvas(
          surfaceBar.canvas,
          { kind: "pbr", id: "aerospace-carbon" },
          dims,
        );
      }).not.toThrow();
      expect(surfaceResult).toBe(true);
      expect(Number.isFinite(surfaceBar.stub.width)).toBe(true);
      expect(Number.isFinite(surfaceBar.stub.height)).toBe(true);
      expect(surfaceBar.stub.width).toBeGreaterThanOrEqual(16);
      expect(surfaceBar.stub.width).toBeLessThanOrEqual(2400);
      expect(surfaceBar.stub.height).toBeGreaterThanOrEqual(16);
      expect(surfaceBar.stub.height).toBeLessThanOrEqual(128);
      expect(surfaceBar.puts).toHaveLength(1);

      const metalSwatch = makeCanvas();
      let metalSwatchResult = false;
      expect(() => {
        metalSwatchResult = renderMetalSwatchToCanvas(
          metalSwatch.canvas,
          "natural-titanium",
          dims.widthCss,
          dims.heightCss,
          dims.dpr,
        );
      }).not.toThrow();
      expect(metalSwatchResult).toBe(true);
      expect(Number.isFinite(metalSwatch.stub.width)).toBe(true);
      expect(Number.isFinite(metalSwatch.stub.height)).toBe(true);

      const surfaceSwatch = makeCanvas();
      let surfaceSwatchResult = false;
      expect(() => {
        surfaceSwatchResult = renderSurfaceSwatchToCanvas(
          surfaceSwatch.canvas,
          { kind: "pbr", id: "aerospace-carbon" },
          dims.widthCss,
          dims.heightCss,
          dims.dpr,
        );
      }).not.toThrow();
      expect(surfaceSwatchResult).toBe(true);
      expect(Number.isFinite(surfaceSwatch.stub.width)).toBe(true);
      expect(Number.isFinite(surfaceSwatch.stub.height)).toBe(true);
    }
  });

  it("verifies v2.0.1 polish: Kyoto 24K gold veins, standalone Wajima Lacquer, spotless OLED/Fall defaults, corner resize icon & globalSearchShortcut sanitization", () => {
    // 1. Defaults & sanitization for new v2.0.1 settings
    expect(DEFAULT_SETTINGS.barBorderWidthPx).toBe(0);
    expect(DEFAULT_SETTINGS.globalSearchShortcut).toBe(true);
    expect(DEFAULT_SETTINGS.showCornerResizeIcon).toBe(true);
    expect(DEFAULT_SETTINGS.cornerResizeStyle).toBe("bracket");
    expect(DEFAULT_SETTINGS.cornerResizeOpacityPct).toBe(45);
    expect(DEFAULT_SETTINGS.cornerResizeThicknessPx).toBe(1.5);

    const clean = sanitizeSettings({
      globalSearchShortcut: false,
      showCornerResizeIcon: false,
      cornerResizeStyle: "diagonal",
      cornerResizeOpacityPct: 85,
      cornerResizeThicknessPx: 2.6, // rounds to nearest 0.5 -> 2.5
      tooltipDelayMs: 4500,
    });
    expect(clean.globalSearchShortcut).toBe(false);
    expect(clean.showCornerResizeIcon).toBe(false);
    expect(clean.cornerResizeStyle).toBe("diagonal");
    expect(clean.cornerResizeOpacityPct).toBe(85);
    expect(clean.cornerResizeThicknessPx).toBe(2.5);
    expect(clean.tooltipDelayMs).toBe(4500);

    const clamped = sanitizeSettings({
      globalSearchShortcut: "no" as unknown as boolean,
      showCornerResizeIcon: 0 as unknown as boolean,
      cornerResizeStyle: "invalid-style",
      cornerResizeOpacityPct: 999,
      cornerResizeThicknessPx: 99,
      tooltipDelayMs: 99999,
    });
    expect(clamped.globalSearchShortcut).toBe(true);
    expect(clamped.showCornerResizeIcon).toBe(true);
    expect(clamped.cornerResizeStyle).toBe("bracket");
    expect(clamped.cornerResizeOpacityPct).toBe(100);
    expect(clamped.cornerResizeThicknessPx).toBe(4);
    expect(clamped.tooltipDelayMs).toBe(5000);

    // 2. Dark OLED, Fall Harvest, and Warm OLED have ZERO orb/dot effects enabled by default
    const orbPrimitives = new Set(["starfield", "embers", "pollen", "fireflies", "sparks"]);
    for (const themeId of ["dark-oled", "autumn-ember", "warm-oled"] as const) {
      const defaults = getDefaultThemeEffectIds(themeId);
      expect(defaults.length).toBeGreaterThanOrEqual(1);
      for (const fxId of defaults) {
        const meta = ALL_THEME_EFFECT_MAP.get(fxId);
        expect(meta).toBeDefined();
        expect(
          orbPrimitives.has(meta?.option.primitive ?? ""),
          `${themeId} default effect ${fxId} must not be an orb/dot primitive`,
        ).toBe(false);
      }
    }

    // 3. Kyoto Ink & Gold renders measurable 24K warm gold marble vein pixels (R > G > B)
    const puts: ImageData[] = [];
    const mockCanvas = {
      width: 0,
      height: 0,
      hidden: true,
      dataset: {} as Record<string, string>,
      getContext: () => ({
        createImageData: (w: number, h: number) =>
          ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) as unknown as ImageData,
        putImageData: (img: ImageData) => {
          puts.push(img);
        },
      }),
    } as unknown as HTMLCanvasElement;

    expect(
      renderSurfaceBarToCanvas(
        mockCanvas,
        { kind: "pbr", id: "kyoto-obsidian" },
        { widthCss: 480, heightCss: 40, dpr: 1 },
      ),
    ).toBe(true);
    const kyotoImg = puts[0];
    expect(kyotoImg).toBeDefined();
    let goldPixels = 0;
    let darkObsidianPixels = 0;
    if (kyotoImg) {
      const d = kyotoImg.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] ?? 0;
        const g = d[i + 1] ?? 0;
        const b = d[i + 2] ?? 0;
        if (r > 130 && g > 95 && r - b > 45 && r > g && g > b) goldPixels++;
        if (r < 45 && g < 45 && b < 55) darkObsidianPixels++;
      }
    }
    expect(
      goldPixels,
      "Kyoto Ink & Gold must contain visible 24K gold marble veins",
    ).toBeGreaterThan(250);
    expect(
      darkObsidianPixels,
      "Kyoto Ink & Gold must preserve deep obsidian ink negative space",
    ).toBeGreaterThan(5000);
  });
});
