import { describe, expect, it } from "vitest";
import {
  CURATED_VISUAL_PRESETS,
  DEFAULT_SETTINGS,
  extractHostname,
  firstGrapheme,
  isSafeHttpUrl,
  MAX_OPEN_ALL_TABS,
  matchesVisualPreset,
  normalizeHostnameInput,
  resolveClickDisposition,
  resolveSiteRule,
  resolveSiteRuleDetailed,
  sanitizeAccentHex,
  sanitizeSettings,
} from "../../src/shared/defaults";
import {
  ACCENT_PRESET_OPTIONS,
  accessibleMonogramLightness,
  deriveAccentTokens,
  whiteContrastOnHsl,
} from "../../src/shared/dom";

describe("Settings sanitization, security validators & per-site rules", () => {
  it("clamps out-of-range values, strips ports, rejects prototype keys, and falls back on invalid enums", () => {
    const clean = sanitizeSettings({
      triggerMode: "bogus",
      dwellMs: 99999,
      closeDelayMs: -50,
      barHeightPx: 90,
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
    expect(clean.dwellMs).toBe(1000);
    expect(clean.closeDelayMs).toBe(80);
    expect(clean.barHeightPx).toBe(44);
    expect(clean.visualStyle).toBe("glass");
    expect(clean.density).toBe("icon-only");
    expect(clean.barLayout).toBe("floating");
    expect(clean.shadowPreset).toBe("glow");
    expect(clean.accentPreset).toBe("custom");
    expect(clean.accentCustomHex).toBe("#1a73e8");
    expect(clean.glassBlurPx).toBe(32);
    expect(clean.glassOpacityPct).toBe(55);
    expect(clean.cornerRadiusPx).toBe(0);
    expect(clean.fontSizePx).toBe(15);
    expect(clean.iconSizePx).toBe(14);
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
});
