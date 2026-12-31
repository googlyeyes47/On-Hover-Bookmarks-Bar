import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BROWSER_THEME_PRESETS,
  CURATED_VISUAL_PRESETS,
  DEFAULT_SETTINGS,
  extractHostname,
  firstGrapheme,
  isSafeExtensionIconUrl,
  isSafeExtensionOptionsUrl,
  isSafeHttpUrl,
  isValidExtensionId,
  MAX_OPEN_ALL_TABS,
  matchesSizePreset,
  matchesVisualPreset,
  normalizeHostnameInput,
  normalizeThemeColor,
  parseChromeThemeManifest,
  resolveClickDisposition,
  resolveSiteRule,
  resolveSiteRuleDetailed,
  SIZE_PRESETS,
  sanitizeAccentHex,
  sanitizeSettings,
  stripControlChars,
} from "../../src/shared/defaults";
import {
  ACCENT_PRESET_OPTIONS,
  accessibleMonogramLightness,
  deriveAccentTokens,
  deriveSurfaceThemeTokens,
  whiteContrastOnHsl,
} from "../../src/shared/dom";

describe("Settings sanitization, security validators & per-site rules", () => {
  it("clamps out-of-range values, strips ports, rejects prototype keys, and falls back on invalid enums", () => {
    const clean = sanitizeSettings({
      triggerMode: "bogus",
      dwellMs: 99999,
      closeDelayMs: -50,
      barHeightPx: 900,
      barMaxWidthPct: 4,
      barPaddingXPx: 99,
      visualStyle: "glass",
      density: "icon-only",
      barLayout: "floating",
      shadowPreset: "glow",
      accentPreset: "custom",
      accentCustomHex: "red; background:url(javascript:alert(1))",
      glassBlurPx: 99,
      glassOpacityPct: 10,
      cornerRadiusPx: -4,
      fontSizePx: 25,
      iconSizePx: 8,
      itemPaddingXPx: 99,
      itemMaxWidthPx: 10,
      itemGapPx: 99,
      bulkOpenWarnThreshold: 1,
      defaultClickAction: "background",
      tooltipMode: "title-only",
      quickBookmarkMode: "choose-folder",
      siteRules: {
        "https://Figma.COM:443/files": "disabled",
        "example.com": "default",
        "bad.com": "unknown",
        constructor: "disabled",
        __proto__: "disabled",
      },
    });

    expect(clean.triggerMode).toBe(DEFAULT_SETTINGS.triggerMode);
    expect(clean.dwellMs).toBe(2000);
    expect(clean.closeDelayMs).toBe(80);
    expect(clean.barHeightPx).toBe(540);
    expect(clean.barMaxWidthPct).toBe(10);
    expect(clean.barPaddingXPx).toBe(24);
    expect(clean.visualStyle).toBe("glass");
    expect(clean.density).toBe("icon-only");
    expect(clean.barLayout).toBe("floating");
    expect(clean.shadowPreset).toBe("glow");
    expect(clean.accentPreset).toBe("custom");
    expect(clean.accentCustomHex).toBe("#1a73e8");
    expect(clean.glassBlurPx).toBe(32);
    expect(clean.glassOpacityPct).toBe(55);
    expect(clean.cornerRadiusPx).toBe(0);
    expect(clean.fontSizePx).toBe(18);
    expect(clean.iconSizePx).toBe(12);
    expect(clean.itemPaddingXPx).toBe(18);
    expect(clean.itemMaxWidthPx).toBe(80);
    expect(clean.itemGapPx).toBe(20);
    expect(clean.bulkOpenWarnThreshold).toBe(3);
    expect(clean.defaultClickAction).toBe("background");
    expect(clean.tooltipMode).toBe("title-only");
    expect(clean.quickBookmarkMode).toBe("choose-folder");
    expect(clean.siteRules).toEqual({ "figma.com": "disabled" });

    // bulkOpenWarnThreshold === 0 disables warning; > MAX_OPEN_ALL_TABS clamps to 50
    expect(sanitizeSettings({ bulkOpenWarnThreshold: 0 }).bulkOpenWarnThreshold).toBe(0);
    expect(sanitizeSettings({ bulkOpenWarnThreshold: 999 }).bulkOpenWarnThreshold).toBe(
      MAX_OPEN_ALL_TABS,
    );
    expect(sanitizeAccentHex("#ABC")).toBe("#aabbcc");
    expect(sanitizeAccentHex(" #0F8A5F ")).toBe("#0f8a5f");
  });

  it("enforces strict http/https URL scheme allowlist (SEC-01 & SEC-06)", () => {
    expect(isSafeHttpUrl("https://github.com/pulls")).toBe(true);
    expect(isSafeHttpUrl("http://localhost:3000/test")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeHttpUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeHttpUrl("ftp://files.example.com")).toBe(false);
    expect(isSafeHttpUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeHttpUrl("chrome://settings")).toBe(false);
  });

  it("resolves exact/parent rules safely without prototype pollution, invalid IPv4, or IPv6 breakage", () => {
    const rules = {
      "google.com": "modifier-only" as const,
      "docs.google.com": "pinned" as const,
    };
    expect(resolveSiteRuleDetailed("docs.google.com", rules)).toEqual({
      mode: "pinned",
      inheritedFrom: null,
    });
    expect(resolveSiteRuleDetailed("mail.google.com.", rules)).toEqual({
      mode: "modifier-only",
      inheritedFrom: "google.com",
    });
    expect(resolveSiteRule("constructor", rules)).toBe("default");
    expect(resolveSiteRule("toString", rules)).toBe("default");
    expect(resolveSiteRule("192.168.1.10", { "168.1.10": "disabled" })).toBe("default");
    expect(extractHostname("https://Docs.Google.com./document/d/1")).toBe("docs.google.com");
    expect(normalizeHostnameInput("https://figma.com:443/design")).toBe("figma.com");
    expect(normalizeHostnameInput("999.999.999.999")).toBe("");
    expect(normalizeHostnameInput("256.1.1.1")).toBe("");
    expect(normalizeHostnameInput("192.168.1.10:8080")).toBe("192.168.1.10");
    expect(normalizeHostnameInput("[::1]:8080")).toBe("[::1]");
    expect(normalizeHostnameInput("https://[2001:db8::1]:8443/path")).toBe("[2001:db8::1]");
  });

  it("trims and deduplicates workspaceFolderIds before applying the 12-item cap", () => {
    const raw = [
      " 1 ",
      "1",
      "",
      "   ",
      "2",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "11",
      "12",
      "13",
    ];
    const clean = sanitizeSettings({ workspaceFolderIds: raw });
    expect(clean.workspaceFolderIds).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "11",
      "12",
    ]);
  });

  it("handles surrogate-pair, ZWJ, and flag emoji cleanly in firstGrapheme", () => {
    expect(firstGrapheme("🚀 Launch")).toBe("🚀");
    expect(firstGrapheme("👨‍👩‍👧‍👦 Family")).toBe("👨‍👩‍👧‍👦");
    expect(firstGrapheme("🇺🇸 News")).toBe("🇺🇸");
    expect(firstGrapheme("github.com")).toBe("G");
    expect(firstGrapheme("   ")).toBe("•");
  });

  it("guarantees >= 4.5:1 WCAG AA contrast for white monogram text across all 360 hues", () => {
    for (let hue = 0; hue < 360; hue++) {
      const lightness = accessibleMonogramLightness(hue);
      const contrast = whiteContrastOnHsl(hue, 64, lightness);
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("guarantees WCAG 2.1 AA contrast across all 7 accent presets and extreme custom hexes in light & dark", () => {
    for (const preset of ACCENT_PRESET_OPTIONS) {
      for (const isDark of [false, true]) {
        const t = deriveAccentTokens(preset.id, "#1a73e8", isDark);
        expect(t.fgContrast).toBeGreaterThanOrEqual(4.5);
        expect(t.textContrast).toBeGreaterThanOrEqual(4.5);
      }
    }
    const extremeHexes = [
      "#000000",
      "#ffffff",
      "#ffff00",
      "#00ff00",
      "#ff0000",
      "#0000ff",
      "#808080",
      "#767676",
      "#ff69b4",
      "#00e5ff",
      "#1a73e8",
    ];
    for (const hex of extremeHexes) {
      for (const isDark of [false, true]) {
        const t = deriveAccentTokens("custom", hex, isDark);
        expect(t.fgContrast).toBeGreaterThanOrEqual(4.5);
        expect(t.textContrast).toBeGreaterThanOrEqual(4.65);
      }
    }
  });

  it("resolves click dispositions with smart Ctrl/Cmd inversion", () => {
    const plain = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false };
    const ctrl = { button: 0, ctrlKey: true, metaKey: false, shiftKey: false };
    const ctrlShift = { button: 0, ctrlKey: true, metaKey: false, shiftKey: true };
    const shift = { button: 0, ctrlKey: false, metaKey: false, shiftKey: true };
    const middle = { button: 1, ctrlKey: false, metaKey: false, shiftKey: false };

    expect(resolveClickDisposition(plain, "current")).toBe("current");
    expect(resolveClickDisposition(ctrl, "current")).toBe("background");
    expect(resolveClickDisposition(ctrlShift, "current")).toBe("foreground");
    expect(resolveClickDisposition(shift, "current")).toBe("window");
    expect(resolveClickDisposition(middle, "current")).toBe("background");

    // When default is background/foreground, Ctrl/Cmd inverts cleanly to current tab
    expect(resolveClickDisposition(plain, "background")).toBe("background");
    expect(resolveClickDisposition(ctrl, "background")).toBe("current");
    expect(resolveClickDisposition(ctrlShift, "foreground")).toBe("background");
  });

  it("sanitizes v1.3 depth3d & motionStyle strictly and aligns 6 curated presets with DEFAULT_SETTINGS", () => {
    const clean = sanitizeSettings({
      depth3d: "sculpted",
      motionStyle: "crisp",
    });
    expect(clean.depth3d).toBe("sculpted");
    expect(clean.motionStyle).toBe("crisp");

    // Invalid / crafted values fall back safely to defaults
    const invalid = sanitizeSettings({
      depth3d: "3d-extreme; url(evil)",
      motionStyle: "bounce-infinite",
    });
    expect(invalid.depth3d).toBe(DEFAULT_SETTINGS.depth3d);
    expect(invalid.motionStyle).toBe(DEFAULT_SETTINGS.motionStyle);

    // Legacy v1.2 payload without depth3d / motionStyle migrates cleanly
    const migrated = sanitizeSettings({ barLayout: "floating", shadowPreset: "floating" });
    expect(migrated.depth3d).toBe("subtle");
    expect(migrated.motionStyle).toBe("spring");

    // 6 curated presets exist and DEFAULT_SETTINGS matches Chrome Native 1:1
    expect(CURATED_VISUAL_PRESETS).toHaveLength(6);
    const defaultPreset = CURATED_VISUAL_PRESETS[0];
    expect(defaultPreset?.id).toBe("chrome-native");
    expect(defaultPreset ? matchesVisualPreset(DEFAULT_SETTINGS, defaultPreset) : false).toBe(true);

    const tactileStudio = CURATED_VISUAL_PRESETS.find((p) => p.id === "tactile-studio");
    expect(tactileStudio).toBeDefined();
    expect(tactileStudio?.patch.depth3d).toBe("sculpted");
    expect(tactileStudio?.patch.motionStyle).toBe("spring");
  });

  it("hardens parseChromeThemeManifest against oversized, malformed, injection & prototype-pollution payloads", () => {
    expect("error" in parseChromeThemeManifest("")).toBe(true);
    expect("error" in parseChromeThemeManifest("not-json")).toBe(true);
    expect("error" in parseChromeThemeManifest("[]")).toBe(true);
    expect("error" in parseChromeThemeManifest("x".repeat(260 * 1024))).toBe(true);
    expect("error" in parseChromeThemeManifest('{"name":"No Theme"}')).toBe(true);

    // Invalid RGB arrays and CSS injection strings rejected cleanly
    expect(normalizeThemeColor([-1, 0, 0])).toBeNull();
    expect(normalizeThemeColor([256, 0, 0])).toBeNull();
    expect(normalizeThemeColor([12.5, 0, 0])).toBeNull();
    expect(normalizeThemeColor([1, 2])).toBeNull();
    expect(normalizeThemeColor(["255", 0, 0])).toBeNull();
    expect(normalizeThemeColor([255, 255, 255, 0])).toBeNull();
    expect(normalizeThemeColor("#fff; background:url(javascript:alert(1))")).toBeNull();
    expect(normalizeThemeColor([210, 214, 220])).toBe("#d2d6dc");
    expect(normalizeThemeColor([43, 47, 54, 1])).toBe("#2b2f36");

    // Prototype pollution blocked & valid Brushed Chrome theme parsed cleanly
    const pollutedPayload = JSON.stringify({
      __proto__: { polluted: true },
      name: "Brushed Chrome Metal\u0007",
      theme: {
        colors: {
          __proto__: [0, 0, 0],
          toolbar: [210, 214, 220],
          ntp_background: [232, 236, 240],
          bookmark_text: [24, 26, 30],
        },
        images: { theme_toolbar: "https://evil.example/track.png" },
      },
    });
    const parsed = parseChromeThemeManifest(pollutedPayload);
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect("error" in parsed).toBe(false);
    if (!("error" in parsed)) {
      expect(parsed.name).toBe("Brushed Chrome Metal");
      expect(parsed.barHex).toBe("#d2d6dc");
      expect(parsed.menuHex).toBe("#e8ecf0");
      expect(parsed.textHex).toBe("#181a1e");
      expect(parsed.suggestedTexture).toBe("brushed-metal");
    }
  });

  it("guarantees WCAG 2.1 AA/AAA surface, dropdown & accent contrast across all 50 browser themes, mid-gray & 512 RGB colors", () => {
    for (const preset of BROWSER_THEME_PRESETS) {
      const t = deriveSurfaceThemeTokens(preset.barHex, preset.menuHex, "", preset.isDark);
      expect(t.barTextContrast).toBeGreaterThanOrEqual(7.0);
      expect(t.barMutedContrast).toBeGreaterThanOrEqual(4.7);
      expect(t.menuTextContrast).toBeGreaterThanOrEqual(7.0);
      expect(t.menuMutedContrast).toBeGreaterThanOrEqual(4.7);
      const accent = deriveAccentTokens(preset.suggestedAccent, "#1a73e8", t.isDark, t.barRgbTuple);
      expect(accent.textContrast).toBeGreaterThanOrEqual(4.65);
    }

    const anchors = [
      "#ffffff",
      "#f1f3f4",
      "#d2d6dc",
      "#c6cbd2",
      "#8a8a8a",
      "#777777",
      "#767676",
      "#757575",
      "#2b2f36",
      "#000000",
      "#ff0000",
      "#00ff00",
      "#0000ff",
      "#ffff00",
      "#00ffff",
      "#ff00ff",
    ];
    for (let r = 0; r <= 255; r += 36) {
      for (let g = 0; g <= 255; g += 36) {
        for (let b = 0; b <= 255; b += 36) {
          anchors.push(
            `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`,
          );
        }
      }
    }

    for (const hex of anchors) {
      const t = deriveSurfaceThemeTokens(hex);
      expect(t.barTextContrast).toBeGreaterThanOrEqual(4.5);
      expect(t.barMutedContrast).toBeGreaterThanOrEqual(4.5);
      expect(t.menuTextContrast).toBeGreaterThanOrEqual(7.0);
      expect(t.menuMutedContrast).toBeGreaterThanOrEqual(4.7);
      const accent = deriveAccentTokens("custom", "#1a73e8", t.isDark, t.barRgbTuple);
      expect(accent.textContrast).toBeGreaterThanOrEqual(4.5);
    }

    // Round 2 regression (a): valid WCAG AA customTextHex (#4d5056 on #d2d6dc = ~5.5:1) is honored verbatim
    const aaPreserved = deriveSurfaceThemeTokens("#d2d6dc", "#e8ecf0", "#4d5056", false);
    expect(aaPreserved.text).toBe("#4d5056");
    expect(aaPreserved.textAutoAdjusted).toBe(false);
    expect(aaPreserved.barTextContrast).toBeGreaterThanOrEqual(4.5);

    // Invalid sub-AA customTextHex (#999999 on #d2d6dc) is auto-adjusted
    const subAaAdjusted = deriveSurfaceThemeTokens("#d2d6dc", "#e8ecf0", "#999999", false);
    expect(subAaAdjusted.textAutoAdjusted).toBe(true);
    expect(subAaAdjusted.barTextContrast).toBeGreaterThanOrEqual(7.0);

    // Round 2 regression (b): brushed-metal worst-case grain stripe stays >= 4.5:1 for BOTH primary & muted text
    const relLum = (hex: string) => {
      const n = Number.parseInt(hex.slice(1), 16);
      const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0);
    };
    const comp = (
      fg: readonly [number, number, number],
      a: number,
      bg: readonly [number, number, number],
    ) =>
      `#${([0, 1, 2] as const)
        .map((i) =>
          Math.round((fg[i] ?? 0) * a + (bg[i] ?? 0) * (1 - a))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")}`;
    const cr = (a: string, b: string) => {
      const l1 = relLum(a);
      const l2 = relLum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    for (const id of [
      "natural-titanium",
      "daylight-brushed-metal",
      "brushed-titanium",
      "cobalt-steel",
    ] as const) {
      const preset = BROWSER_THEME_PRESETS.find((p) => p.id === id);
      expect(preset).toBeDefined();
      if (!preset) continue;
      const t = deriveSurfaceThemeTokens(preset.barHex, preset.menuHex, "", preset.isDark);
      const worstStripe = comp(
        t.isDark ? [255, 255, 255] : [0, 0, 0],
        t.isDark ? 0.16 : 0.08,
        t.barRgbTuple,
      );
      expect(cr(t.text, worstStripe)).toBeGreaterThanOrEqual(6.5);
      expect(cr(t.textMuted, worstStripe)).toBeGreaterThanOrEqual(4.7);
      const worstMenuStripe = comp(
        t.menuIsDark ? [255, 255, 255] : [0, 0, 0],
        t.menuIsDark ? 0.22 : 0.08,
        t.menuRgbTuple,
      );
      expect(cr(t.menuText, worstMenuStripe)).toBeGreaterThanOrEqual(5.5);
      expect(cr(t.menuTextMuted, worstMenuStripe)).toBeGreaterThanOrEqual(4.7);
    }

    // Round 2 regression (c): opposite-polarity customMenuHex (#1e2026 under light #d2d6dc) yields dark-mode menu accent >= 4.7:1
    const mixed = deriveSurfaceThemeTokens("#d2d6dc", "#1e2026", "", false);
    expect(mixed.isDark).toBe(false);
    expect(mixed.menuIsDark).toBe(true);
    const menuAccent = deriveAccentTokens("blue", "#1a73e8", mixed.menuIsDark, mixed.menuRgbTuple);
    expect(menuAccent.textContrast).toBeGreaterThanOrEqual(4.7);
  });

  it("aligns v1.4 SIZE_PRESETS with DEFAULT_SETTINGS and keeps CSS free of data:image/ or url() CSP risks", () => {
    expect(SIZE_PRESETS).toHaveLength(4);
    const std = SIZE_PRESETS.find((p) => p.id === "standard");
    expect(std).toBeDefined();
    expect(std ? matchesSizePreset(DEFAULT_SETTINGS, std) : false).toBe(true);

    // Static CSP check: zero url(...) or data:image/ in Shadow DOM & extension stylesheets
    for (const rel of [
      "src/content/styles.shadow.css",
      "src/content/theme-effects.shadow.css",
      "src/options/preview.shadow.css",
      "src/options/options.css",
      "src/popup/popup.css",
      "src/welcome/welcome.css",
    ]) {
      const css = readFileSync(resolve(process.cwd(), rel), "utf8").replace(
        /\/\*[\s\S]*?\*\//g,
        "",
      );
      expect(css, `${rel} must not contain data:image/`).not.toMatch(/data:image\//i);
      expect(css, `${rel} must not contain url(`).not.toMatch(/\burl\(/i);
    }

    // Shadow DOM stylesheets must stay strictly px-only (zero rem/em host font-size leakage)
    for (const rel of [
      "src/content/styles.shadow.css",
      "src/content/theme-effects.shadow.css",
      "src/options/preview.shadow.css",
    ]) {
      const css = readFileSync(resolve(process.cwd(), rel), "utf8").replace(
        /\/\*[\s\S]*?\*\//g,
        "",
      );
      expect(css, `${rel} must not use rem or em units`).not.toMatch(/\d+(?:\.\d+)?(?:rem|em)\b/i);
    }
  });

  it("enforces v1.5 right-icon visibility defaults, strict boolean sanitization, v1.4 migration, and preset non-clobbering", () => {
    const rightIconKeys = [
      "showSearchButton",
      "showQuickBookmarkButton",
      "showPinButton",
      "showSettingsButton",
    ] as const;

    // 1. Defaults: all 4 right-side bar icons default to true
    for (const key of rightIconKeys) {
      expect(DEFAULT_SETTINGS[key]).toBe(true);
    }
    const fromEmpty = sanitizeSettings({});
    for (const key of rightIconKeys) {
      expect(fromEmpty[key]).toBe(true);
    }

    // 2. Explicit false values round-trip cleanly
    const allHidden = sanitizeSettings({
      showSearchButton: false,
      showQuickBookmarkButton: false,
      showPinButton: false,
      showSettingsButton: false,
    });
    for (const key of rightIconKeys) {
      expect(allHidden[key]).toBe(false);
    }

    // 3. Strict boolean validation: non-boolean values never coerce via truthiness -> default true
    const malformed: readonly unknown[] = [
      "false",
      "true",
      "",
      0,
      1,
      Number.NaN,
      null,
      undefined,
      {},
      [],
    ];
    for (const bad of malformed) {
      const clean = sanitizeSettings({
        showSearchButton: bad,
        showQuickBookmarkButton: bad,
        showPinButton: bad,
        showSettingsButton: bad,
      });
      for (const key of rightIconKeys) {
        expect(clean[key]).toBe(true);
      }
    }

    // 4. Prototype-chain injection cannot override missing own keys
    const protoInjected = Object.create({
      showSearchButton: false,
      showQuickBookmarkButton: false,
      showPinButton: false,
      showSettingsButton: false,
    });
    const cleanProto = sanitizeSettings(protoInjected);
    for (const key of rightIconKeys) {
      expect(cleanProto[key]).toBe(true);
    }

    // 5. v1.4 payload without showSettingsButton migrates cleanly while preserving existing choices
    const migrated = sanitizeSettings({
      barLayout: "floating",
      themeSurfaceMode: "preset",
      themePresetId: "brushed-chrome",
      showSearchButton: false,
      showQuickBookmarkButton: false,
    });
    expect(migrated.themePresetId).toBe("daylight-brushed-metal");
    expect(migrated.showSearchButton).toBe(false);
    expect(migrated.showQuickBookmarkButton).toBe(false);
    expect(migrated.showPinButton).toBe(true);
    expect(migrated.showSettingsButton).toBe(true);

    // 6. CURATED_VISUAL_PRESETS and SIZE_PRESETS never clobber right-icon visibility flags
    for (const preset of CURATED_VISUAL_PRESETS) {
      const patchObj = preset.patch as Record<string, unknown>;
      for (const key of rightIconKeys) {
        expect(Object.hasOwn(patchObj, key)).toBe(false);
      }
      const merged = sanitizeSettings({ ...allHidden, ...preset.patch });
      for (const key of rightIconKeys) {
        expect(merged[key]).toBe(false);
      }
    }
    for (const preset of SIZE_PRESETS) {
      const patchObj = preset.patch as Record<string, unknown>;
      for (const key of rightIconKeys) {
        expect(Object.hasOwn(patchObj, key)).toBe(false);
      }
      const merged = sanitizeSettings({ ...allHidden, ...preset.patch });
      for (const key of rightIconKeys) {
        expect(merged[key]).toBe(false);
      }
    }
  });

  it("enforces v1.6 Extensions List settings sanitization, preset isolation, and strict extension ID/URL security validators", () => {
    // 1. Defaults
    expect(DEFAULT_SETTINGS.showExtensionsButton).toBe(true);
    expect(DEFAULT_SETTINGS.extensionsExpandOnHover).toBe(true);
    expect(DEFAULT_SETTINGS.extensionsCornerHover).toBe(false);
    expect(DEFAULT_SETTINGS.extensionsViewMode).toBe("list");
    expect(DEFAULT_SETTINGS.extensionsShowDisabled).toBe(true);
    expect(DEFAULT_SETTINGS.extensionsSortMode).toBe("enabled-first");

    // 2. Round-trip valid custom values
    const custom = sanitizeSettings({
      showExtensionsButton: false,
      extensionsExpandOnHover: false,
      extensionsCornerHover: true,
      extensionsViewMode: "grid",
      extensionsShowDisabled: false,
      extensionsSortMode: "az",
    });
    expect(custom.showExtensionsButton).toBe(false);
    expect(custom.extensionsExpandOnHover).toBe(false);
    expect(custom.extensionsCornerHover).toBe(true);
    expect(custom.extensionsViewMode).toBe("grid");
    expect(custom.extensionsShowDisabled).toBe(false);
    expect(custom.extensionsSortMode).toBe("az");

    // 3. Reject malformed/prototype-injected values strictly
    const proto = Object.create({
      showExtensionsButton: false,
      extensionsCornerHover: true,
      extensionsViewMode: "grid",
      extensionsSortMode: "az",
    });
    const cleanProto = sanitizeSettings(proto);
    expect(cleanProto.showExtensionsButton).toBe(true);
    expect(cleanProto.extensionsCornerHover).toBe(false);
    expect(cleanProto.extensionsViewMode).toBe("list");
    expect(cleanProto.extensionsSortMode).toBe("enabled-first");

    const malformed = sanitizeSettings({
      showExtensionsButton: "false",
      extensionsExpandOnHover: 0,
      extensionsCornerHover: 1,
      extensionsViewMode: "tiles; url(evil)",
      extensionsShowDisabled: null,
      extensionsSortMode: "random",
    });
    expect(malformed.showExtensionsButton).toBe(true);
    expect(malformed.extensionsExpandOnHover).toBe(true);
    expect(malformed.extensionsCornerHover).toBe(false);
    expect(malformed.extensionsViewMode).toBe("list");
    expect(malformed.extensionsShowDisabled).toBe(true);
    expect(malformed.extensionsSortMode).toBe("enabled-first");

    // 4. Visual & Size presets never clobber v1.6 Extensions List choices
    const v16Keys = [
      "showExtensionsButton",
      "extensionsExpandOnHover",
      "extensionsCornerHover",
      "extensionsViewMode",
      "extensionsShowDisabled",
      "extensionsSortMode",
    ] as const;
    for (const preset of [...CURATED_VISUAL_PRESETS, ...SIZE_PRESETS]) {
      const p = preset.patch as Record<string, unknown>;
      for (const key of v16Keys) {
        expect(Object.hasOwn(p, key)).toBe(false);
      }
      const merged = sanitizeSettings({ ...custom, ...preset.patch });
      expect(merged.showExtensionsButton).toBe(false);
      expect(merged.extensionsViewMode).toBe("grid");
      expect(merged.extensionsCornerHover).toBe(true);
    }

    // 5. Strict Extension ID validator
    const validChromeId = "abcdefghijklmnopabcdefghijklmnop";
    expect(isValidExtensionId(validChromeId, "chrome")).toBe(true);
    expect(isValidExtensionId("ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP", "chrome")).toBe(false);
    expect(isValidExtensionId("qbcdefghijklmnopabcdefghijklmnop", "chrome")).toBe(false);
    expect(isValidExtensionId("abcdefghijklmnopabcdefghijklmno", "chrome")).toBe(false);
    expect(isValidExtensionId("../evil", "chrome")).toBe(false);
    expect(isValidExtensionId("__proto__", "chrome")).toBe(false);
    expect(isValidExtensionId("", "chrome")).toBe(false);
    expect(isValidExtensionId(null, "chrome")).toBe(false);
    expect(isValidExtensionId("{12345678-1234-1234-1234-1234567890ab}", "firefox")).toBe(true);
    expect(isValidExtensionId("addon@example.com", "firefox")).toBe(true);
    expect(isValidExtensionId("bad/path@example.com", "firefox")).toBe(false);

    // 6. Strict Options URL & Icon URL validators
    expect(
      isSafeExtensionOptionsUrl(
        `chrome-extension://${validChromeId}/options.html?tab=1`,
        validChromeId,
      ),
    ).toBe(true);
    expect(
      isSafeExtensionOptionsUrl(
        `chrome-extension://${validChromeId}@evil.com/options.html`,
        validChromeId,
      ),
    ).toBe(false);
    expect(
      isSafeExtensionOptionsUrl(
        "chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/opt.html",
        validChromeId,
      ),
    ).toBe(false);
    expect(isSafeExtensionOptionsUrl("javascript:alert(1)", validChromeId)).toBe(false);
    expect(isSafeExtensionOptionsUrl("https://example.com/", validChromeId)).toBe(false);
    expect(isSafeHttpUrl(`chrome-extension://${validChromeId}/options.html`)).toBe(false);
    expect(isSafeHttpUrl("chrome://extensions")).toBe(false);

    expect(
      isSafeExtensionIconUrl(`chrome://extension-icon/${validChromeId}/48/0`, validChromeId),
    ).toBe(true);
    expect(
      isSafeExtensionIconUrl(
        `chrome://extension-icon/${validChromeId}/32/2?grayscale=true`,
        validChromeId,
      ),
    ).toBe(true);
    expect(
      isSafeExtensionIconUrl(
        "chrome://extension-icon/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/48/0",
        validChromeId,
      ),
    ).toBe(false);
    expect(isSafeExtensionIconUrl("chrome://settings/icon.png", validChromeId)).toBe(false);
  });

  it("enforces v1.7 Extensions Power defaults, strict sanitization, chrome.storage.sync byte budget, and WCAG kbd/pin/chip contrast", () => {
    expect(DEFAULT_SETTINGS.showPinnedExtensionsOnBar).toBe(true);
    expect(DEFAULT_SETTINGS.pinnedBarMaxCount).toBe(6);
    expect(DEFAULT_SETTINGS.extensionClickAction).toBe("smart");
    expect(DEFAULT_SETTINGS.nativeBridgeEnabled).toBe(false);

    const custom = sanitizeSettings({
      showPinnedExtensionsOnBar: false,
      pinnedBarMaxCount: 10,
      extensionClickAction: "options",
      nativeBridgeEnabled: true,
    });
    expect(custom.showPinnedExtensionsOnBar).toBe(false);
    expect(custom.pinnedBarMaxCount).toBe(10);
    expect(custom.extensionClickAction).toBe("options");
    expect(custom.nativeBridgeEnabled).toBe(true);

    // Clamping & malformed rejection
    const clamped = sanitizeSettings({
      showPinnedExtensionsOnBar: "false",
      pinnedBarMaxCount: 999,
      extensionClickAction: "eval()",
      nativeBridgeEnabled: 1,
    });
    expect(clamped.showPinnedExtensionsOnBar).toBe(true);
    expect(clamped.pinnedBarMaxCount).toBe(12);
    expect(clamped.extensionClickAction).toBe("smart");
    expect(clamped.nativeBridgeEnabled).toBe(false);

    // Prototype injection immunity
    const proto = Object.create({
      showPinnedExtensionsOnBar: false,
      pinnedBarMaxCount: 2,
      extensionClickAction: "toggle",
      nativeBridgeEnabled: true,
    });
    const cleanProto = sanitizeSettings(proto);
    expect(cleanProto.showPinnedExtensionsOnBar).toBe(true);
    expect(cleanProto.pinnedBarMaxCount).toBe(6);
    expect(cleanProto.extensionClickAction).toBe("smart");
    expect(cleanProto.nativeBridgeEnabled).toBe(false);

    // Visual & Size presets never clobber v1.7 scalar flags
    const v17Keys = [
      "showPinnedExtensionsOnBar",
      "pinnedBarMaxCount",
      "extensionClickAction",
      "nativeBridgeEnabled",
    ] as const;
    for (const preset of [...CURATED_VISUAL_PRESETS, ...SIZE_PRESETS]) {
      const patchObj = preset.patch as Record<string, unknown>;
      for (const k of v17Keys) {
        expect(Object.hasOwn(patchObj, k)).toBe(false);
      }
    }

    // chrome.storage.sync QUOTA_BYTES_PER_ITEM = 8,192 B: default Settings must stay well under 3,000 B
    const syncBytes = Buffer.byteLength(
      `hoverbar_settings_v1${JSON.stringify(DEFAULT_SETTINGS)}`,
      "utf8",
    );
    expect(syncBytes).toBeLessThan(3000);

    // Every curated browser theme preset derives WCAG-verified kbd/chip/pin tokens
    for (const preset of BROWSER_THEME_PRESETS) {
      const t = deriveSurfaceThemeTokens(preset.barHex, preset.menuHex, "", preset.isDark);
      expect(t.kbdBg).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.kbdBorder).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.kbdText).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.chipBorder).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.pinIdle).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.pinActive).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("enforces M-2 ReDoS guard, M-8 BiDi/C1 stripping, and L-2 bookmark root '0' rejection", () => {
    // M-2 ReDoS guard: 200k dots + trailing char must fail closed in linear time (< 50 ms)
    const start = performance.now();
    const evilHost = `${".".repeat(200_000)}a`;
    expect(normalizeHostnameInput(evilHost)).toBe("");
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(50);
    expect(normalizeHostnameInput("example.com...")).toBe("example.com");

    // M-8 BiDi/C1 stripping: removes U+202E (RLO), U+0085 (NEL/C1), and U+2066 (LRI)
    expect(stripControlChars("Pay\u202Egpj.exe\u0085\u2066")).toBe("Paygpj.exe");

    // L-2 Root "0" rejection: never retains browser bookmark root "0" in rootFolderId or workspaceFolderIds
    const rootClean = sanitizeSettings({
      rootFolderId: "0",
      workspaceFolderIds: ["0", "1"],
    });
    expect(rootClean.rootFolderId).not.toBe("0");
    expect(rootClean.rootFolderId).toBe(DEFAULT_SETTINGS.rootFolderId);
    expect(rootClean.workspaceFolderIds).not.toContain("0");
    expect(rootClean.workspaceFolderIds).toEqual(["1"]);

    const paddedRootClean = sanitizeSettings({
      rootFolderId: " 0 ",
      workspaceFolderIds: [" 0 ", "2"],
    });
    expect(paddedRootClean.rootFolderId).not.toBe("0");
    expect(paddedRootClean.workspaceFolderIds).toEqual(["2"]);
  });

  it("enforces static security and cross-platform PC installer invariants", () => {
    // Offscreen message listener verifies non-tab sender & extension origin
    const offscreenSrc = readFileSync(resolve(process.cwd(), "src/offscreen/offscreen.ts"), "utf8");
    expect(offscreenSrc).toContain("sender.tab !== undefined");
    expect(offscreenSrc).toContain('chrome.runtime.getURL("")');

    // Content bar UI never invokes execCommand( and never dispatches SET_EXTENSION_SHORTCUT
    const barUiSrc = readFileSync(resolve(process.cwd(), "src/content/bar-ui.ts"), "utf8");
    const barUiCodeOnly = barUiSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split(/\r?\n/)
      .filter((line) => !/^\s*\/\//.test(line))
      .join("\n");
    expect(barUiCodeOnly).not.toContain("execCommand(");
    expect(barUiSrc).not.toContain("SET_EXTENSION_SHORTCUT");

    // Bash bridge installer is macOS Bash 3.2 safe (no mapfile) and reads version dynamically (no hardcoded 1.7.0)
    const installSh = readFileSync(resolve(process.cwd(), "scripts/install-bridge.sh"), "utf8");
    expect(installSh).not.toMatch(/\bmapfile\b/);
    expect(installSh).not.toContain("1.7.0");

    // PowerShell bridge installer anchors ExtensionId with \A[a-p]{32}\z and has zero hardcoded 1.7.0
    const installPs1 = readFileSync(resolve(process.cwd(), "scripts/install-bridge.ps1"), "utf8");
    expect(installPs1).toContain("\\A[a-p]{32}\\z");
    expect(installPs1).not.toContain("1.7.0");

    // .gitattributes exists and enforces LF line endings for shell scripts
    const gitattributesPath = resolve(process.cwd(), ".gitattributes");
    expect(existsSync(gitattributesPath)).toBe(true);
    const gitattributes = readFileSync(gitattributesPath, "utf8");
    expect(gitattributes).toMatch(/^\*\.sh\s+.*\beol=lf\b/m);
  });

  it("enforces PC-feedback defaults, expanded clamps (10ms dwellMs, 4..32px triggerZone, 24..64px barHeight, 12..32px iconSize), and scanline-free brushed-metal menu CSS", () => {
    // 1. New defaults: immediate reveal (0ms) and generous 14px top trigger zone
    expect(DEFAULT_SETTINGS.dwellMs).toBe(0);
    expect(DEFAULT_SETTINGS.triggerZonePx).toBe(14);

    // 2. dwellMs clamps to 0..2000 rounded to 10ms (0.01s) increments
    expect(sanitizeSettings({ dwellMs: -50 }).dwellMs).toBe(0);
    expect(sanitizeSettings({ dwellMs: 0 }).dwellMs).toBe(0);
    expect(sanitizeSettings({ dwellMs: 14 }).dwellMs).toBe(10);
    expect(sanitizeSettings({ dwellMs: 15 }).dwellMs).toBe(20);
    expect(sanitizeSettings({ dwellMs: 185 }).dwellMs).toBe(190);
    expect(sanitizeSettings({ dwellMs: 2000 }).dwellMs).toBe(2000);
    expect(sanitizeSettings({ dwellMs: 2500 }).dwellMs).toBe(2000);

    // 3. triggerZonePx clamps to 4..32 px
    expect(sanitizeSettings({ triggerZonePx: 1 }).triggerZonePx).toBe(4);
    expect(sanitizeSettings({ triggerZonePx: 4 }).triggerZonePx).toBe(4);
    expect(sanitizeSettings({ triggerZonePx: 14 }).triggerZonePx).toBe(14);
    expect(sanitizeSettings({ triggerZonePx: 32 }).triggerZonePx).toBe(32);
    expect(sanitizeSettings({ triggerZonePx: 60 }).triggerZonePx).toBe(32);

    // 4. barHeightPx clamps to 24..540 px, barMaxWidthPct clamps to 10..100%, iconSizePx clamps to 12..32 px, and allowCornerResize defaults true
    expect(DEFAULT_SETTINGS.allowCornerResize).toBe(true);
    expect(sanitizeSettings({ allowCornerResize: false }).allowCornerResize).toBe(false);
    expect(
      sanitizeSettings({ allowCornerResize: "yes" as unknown as boolean }).allowCornerResize,
    ).toBe(true);
    expect(sanitizeSettings({ barHeightPx: 10 }).barHeightPx).toBe(24);
    expect(sanitizeSettings({ barHeightPx: 64 }).barHeightPx).toBe(64);
    expect(sanitizeSettings({ barHeightPx: 300 }).barHeightPx).toBe(300);
    expect(sanitizeSettings({ barHeightPx: 900 }).barHeightPx).toBe(540);
    expect(sanitizeSettings({ barMaxWidthPct: 4 }).barMaxWidthPct).toBe(10);
    expect(sanitizeSettings({ barMaxWidthPct: 10 }).barMaxWidthPct).toBe(10);
    expect(sanitizeSettings({ barMaxWidthPct: 140 }).barMaxWidthPct).toBe(100);
    expect(sanitizeSettings({ iconSizePx: 8 }).iconSizePx).toBe(12);
    expect(sanitizeSettings({ iconSizePx: 32 }).iconSizePx).toBe(32);
    expect(sanitizeSettings({ iconSizePx: 64 }).iconSizePx).toBe(32);

    // 5. Brushed-metal CSS blocks contain ZERO repeating-linear-gradient scanlines and define decoupled --hb-menu-texture
    const shadowCss = readFileSync(
      resolve(process.cwd(), "src/content/styles.shadow.css"),
      "utf8",
    ).replace(/\/\*[\s\S]*?\*\//g, "");

    const lightBrushedMatch = shadowCss.match(
      /\.hb-root\[data-texture="brushed-metal"\]\s*\{([\s\S]*?)\}/,
    );
    expect(lightBrushedMatch).not.toBeNull();
    const lightBrushedBody = lightBrushedMatch?.[1] ?? "";
    expect(lightBrushedBody).not.toMatch(/repeating-linear-gradient/i);
    expect(lightBrushedBody).toContain("--hb-menu-texture:");
    expect(lightBrushedBody).toContain("--hb-surface-texture:");

    const darkBrushedMatch = shadowCss.match(
      /\.hb-root\[data-theme="dark"\]\[data-texture="brushed-metal"\]\s*\{([\s\S]*?)\}/,
    );
    expect(darkBrushedMatch).not.toBeNull();
    const darkBrushedBody = darkBrushedMatch?.[1] ?? "";
    expect(darkBrushedBody).not.toMatch(/repeating-linear-gradient/i);
    expect(darkBrushedBody).toContain("--hb-menu-texture:");
    expect(darkBrushedBody).toContain("--hb-surface-texture:");
  });
});
