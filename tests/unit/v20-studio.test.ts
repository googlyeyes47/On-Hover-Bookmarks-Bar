import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BROWSER_THEME_PRESET_MAP,
  BROWSER_THEME_PRESETS,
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
  deriveSurfaceThemeTokens,
  folderIconShapes,
  resolveEffectiveSurfaceTokens,
  resolveStudioTheme,
} from "../../src/shared/dom";
import type {
  BarBorderStyle,
  BrowserThemePresetId,
  FolderIconStyle,
  FontWeightMode,
  MenuItemDensity,
  ResolvedStudioTheme,
  Settings,
  StudioThemeMode,
  SurfaceTexture,
  ThemePresetCategory,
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
  it("defines all 13 new v2.0 fields with exact documented defaults", () => {
    expect(DEFAULT_SETTINGS.studioTheme).toBe("warm-obsidian");
    expect(DEFAULT_SETTINGS.fontWeight).toBe("normal");
    expect(DEFAULT_SETTINGS.itemRadiusPx).toBe(8);
    expect(DEFAULT_SETTINGS.showFavicons).toBe(true);
    expect(DEFAULT_SETTINGS.folderIconStyle).toBe("chrome");
    expect(DEFAULT_SETTINGS.barBorderStyle).toBe("subtle");
    expect(DEFAULT_SETTINGS.barBorderWidthPx).toBe(1);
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
    expect(high.tooltipDelayMs).toBe(800);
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

    const brushedChromeSettings: Settings = {
      ...DEFAULT_SETTINGS,
      themeSurfaceMode: "preset",
      themePresetId: "brushed-chrome",
    };
    const expectedChromeTokens = resolveEffectiveSurfaceTokens(brushedChromeSettings, null, true);
    expect(expectedChromeTokens).not.toBeNull();

    const chromeResolved = applyStudioThemeToDocument("browser", doc, {
      settings: brushedChromeSettings,
    });
    expect(chromeResolved).toBe("architectural-light");
    expect(doc.documentElement.dataset.studioTheme).toBe("architectural-light");
    expect(doc.documentElement.dataset.studioThemeMode).toBe("browser");
    expect(doc.documentElement.style.colorScheme).toBe("light");
    expect(props.get("--bg")).toBe(expectedChromeTokens?.wellBg);
    expect(props.get("--card")).toBe(expectedChromeTokens?.menuBg);
    expect(props.get("--text")).toBe(expectedChromeTokens?.menuText);
    expect(props.get("--control-border")).toBe(expectedChromeTokens?.chipBorder);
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
    expect(props.get("--bg")).not.toBe(expectedChromeTokens?.wellBg);
    expect(props.get("--card")).not.toBe(expectedChromeTokens?.menuBg);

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
    applyStudioThemeToDocument("browser", doc, { settings: brushedChromeSettings });
    expect(props.get("--bg")).toBe(expectedChromeTokens?.wellBg);
    const autoResolved = applyStudioThemeToDocument("auto", doc, {
      settings: brushedChromeSettings,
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

  it("contains all 22 themes in BROWSER_THEME_PRESETS with exact category counts and IDs", () => {
    expect(BROWSER_THEME_PRESETS).toHaveLength(22);
    expect(BROWSER_THEME_PRESET_MAP.size).toBe(22);

    const byCategory = (cat: ThemePresetCategory) =>
      BROWSER_THEME_PRESETS.filter((preset) => preset.category === cat);

    const seasons = byCategory("seasons");
    const dark = byCategory("dark");
    const daylight = byCategory("daylight");
    const weather = byCategory("weather");
    const classic = byCategory("classic");

    expect(seasons).toHaveLength(4);
    expect(seasons.map((p) => p.id)).toEqual([
      "spring-blossom",
      "summer-solstice",
      "autumn-ember",
      "winter-frost",
    ]);

    expect(dark).toHaveLength(3);
    expect(dark.map((p) => p.id)).toEqual(["dark-brushed-metal", "dark-oled", "kyoto-obsidian"]);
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

    expect(classic).toHaveLength(10);

    // Every preset must be retrievable by ID and have valid hex colors & texture
    for (const preset of BROWSER_THEME_PRESETS) {
      expect(BROWSER_THEME_PRESET_MAP.get(preset.id)).toBe(preset);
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

  it("passes WCAG 2.1 AA mathematical contrast audit (>= 4.5:1) and polarity check across ALL 22 themes", () => {
    expect(BROWSER_THEME_PRESETS).toHaveLength(22);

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
