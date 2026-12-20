import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  extractHostname,
  firstGrapheme,
  isSafeHttpUrl,
  normalizeHostnameInput,
  resolveSiteRule,
  resolveSiteRuleDetailed,
  sanitizeSettings,
} from "../../src/shared/defaults";
import { accessibleMonogramLightness, whiteContrastOnHsl } from "../../src/shared/dom";

describe("Settings sanitization, security validators & per-site rules", () => {
  it("clamps out-of-range values, strips ports, rejects prototype keys, and falls back on invalid enums", () => {
    const clean = sanitizeSettings({
      triggerMode: "bogus",
      dwellMs: 99999,
      closeDelayMs: -50,
      barHeightPx: 90,
      visualStyle: "glass",
      density: "icon-only",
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
    expect(clean.siteRules).toEqual({ "figma.com": "disabled" });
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
});
