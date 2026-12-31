import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { RawBookmarkNode } from "../../src/platform/adapter";
import { resolveDefaultBookmarksBarId } from "../../src/platform/chrome";
import {
  DEFAULT_SETTINGS,
  formatTooltipUrl,
  isBookmarkUpdateNewer,
} from "../../src/shared/defaults";
import { HoverIntentController, type PointerSample } from "../../src/shared/intent";

function sample(overrides: Partial<PointerSample> = {}): PointerSample {
  return {
    clientY: 2,
    buttons: 0,
    altKey: false,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false,
    timestamp: 1000,
    ...overrides,
  };
}

describe("v1.8 Chrome Web Store manifest hygiene", () => {
  it("keeps manifests/chrome.json description <= 132 chars with minimal permissions", () => {
    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), "manifests/chrome.json"), "utf8"),
    ) as {
      description: string;
      permissions: string[];
      optional_permissions: string[];
      web_accessible_resources?: unknown;
    };
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    expect(manifest.permissions).toEqual([
      "bookmarks",
      "favicon",
      "storage",
      "scripting",
      "management",
      "offscreen",
    ]);
    expect(manifest.optional_permissions).toEqual(["nativeMessaging"]);
    expect(manifest.web_accessible_resources).toBeUndefined();
  });
});

describe("v1.8 formatTooltipUrl", () => {
  it("strips https:// and bare root trailing slash, while preserving http://", () => {
    expect(formatTooltipUrl("https://github.com/")).toBe("github.com");
    expect(formatTooltipUrl("https://github.com/pulls")).toBe("github.com/pulls");
    expect(formatTooltipUrl("http://localhost:3000/dashboard")).toBe(
      "http://localhost:3000/dashboard",
    );
  });

  it("soft-decodes UTF-8 paths and strips C0, C1, and BiDi spoofing control characters", () => {
    expect(formatTooltipUrl("https://ja.wikipedia.org/wiki/%E6%9D%B1%E4%BA%AC")).toBe(
      "ja.wikipedia.org/wiki/東京",
    );
    expect(
      formatTooltipUrl("https://example.com/a\u0007b\u001fc\u0085d\u202eevil\u2066test\u200f"),
    ).toBe("example.com/abcdeviltest");
  });

  it("smart middle-truncates URLs longer than maxChars without splitting UTF-16 surrogate pairs", () => {
    const longUrl =
      "https://docs.google.com/document/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789abcdef/edit?usp=sharing&tab=t.0#heading=h.9999";
    const out = formatTooltipUrl(longUrl, 80);
    expect(Array.from(out).length).toBeLessThanOrEqual(80);
    expect(out).toContain("…");
    expect(out.startsWith("docs.google.com/document/")).toBe(true);
    expect(out.endsWith("#heading=h.9999")).toBe(true);

    const emojiUrl = `https://example.com/${"🚀".repeat(50)}/end`;
    const emojiOut = formatTooltipUrl(emojiUrl, 40);
    expect(Array.from(emojiOut).length).toBeLessThanOrEqual(40);
    // Verify zero unpaired UTF-16 surrogates
    expect(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(emojiOut),
    ).toBe(false);
  });

  it("gracefully handles malformed URLs", () => {
    expect(formatTooltipUrl("not a valid url\u0000!")).toBe("not a valid url!");
    expect(formatTooltipUrl("")).toBe("");
  });
});

describe("v1.8 resolveDefaultBookmarksBarId", () => {
  it("prefers folderType='bookmarks-bar' for Chrome 134+ Account Bookmarks", () => {
    const tree: RawBookmarkNode[] = [
      {
        id: "0",
        title: "",
        children: [
          { id: "1", title: "Local Bookmarks Bar" },
          { id: "account-101", title: "Bookmarks Bar", folderType: "bookmarks-bar" },
        ],
      },
    ];
    expect(resolveDefaultBookmarksBarId(tree)).toBe("account-101");
  });

  it("resolves standard id='1' across non-English locales", () => {
    const tree: RawBookmarkNode[] = [
      {
        id: "0",
        title: "",
        children: [
          { id: "1", title: "ブックマーク バー" },
          { id: "2", title: "その他のブックマーク" },
        ],
      },
    ];
    expect(resolveDefaultBookmarksBarId(tree)).toBe("1");
  });

  it("matches Edge 'Favorites bar' and falls back cleanly on empty trees", () => {
    const edgeTree: RawBookmarkNode[] = [
      {
        id: "0",
        title: "",
        children: [
          { id: "90", title: "Other favorites" },
          { id: "91", title: "Favorites bar" },
        ],
      },
    ];
    expect(resolveDefaultBookmarksBarId(edgeTree)).toBe("91");
    expect(resolveDefaultBookmarksBarId([])).toBe("1");
  });
});

describe("v1.8 isBookmarkUpdateNewer (SW restart epoch safety)", () => {
  it("accepts updates when SW epoch changes even if revision is lower", () => {
    expect(isBookmarkUpdateNewer(2, "epoch-b", 5000, "epoch-a")).toBe(true);
  });

  it("deduplicates equal or older revisions within the same SW epoch", () => {
    expect(isBookmarkUpdateNewer(100, "epoch-a", 100, "epoch-a")).toBe(false);
    expect(isBookmarkUpdateNewer(99, "epoch-a", 100, "epoch-a")).toBe(false);
    expect(isBookmarkUpdateNewer(101, "epoch-a", 100, "epoch-a")).toBe(true);
  });
});

describe("v1.8 HoverIntentController drag cleanup & recovery", () => {
  it("self-heals stale pointerInsideBar when pointer moves below bar band without active locks", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const intent = new HoverIntentController(
      { ...DEFAULT_SETTINGS, closeDelayMs: 120 },
      "default",
      { onShow, onHide },
    );

    intent.forceShow();
    intent.onBarEnter();
    expect(intent.getState()).toBe("visible");

    // Simulate HTML5 drag suppressing pointerleave: pointer reappears at y=400 with no active locks
    intent.onPointerMove(sample({ clientY: 400, timestamp: 100 }));
    expect(intent.getState()).toBe("closing");
    vi.advanceTimersByTime(130);
    expect(onHide).toHaveBeenCalledTimes(1);
    expect(intent.getState()).toBe("hidden");
    vi.useRealTimers();
  });

  it("auto-closes bar when an external webpage link drag retreats below the top bar band", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const intent = new HoverIntentController(
      { ...DEFAULT_SETTINGS, closeDelayMs: 120 },
      "default",
      { onShow, onHide },
    );

    intent.onPageLinkDragNearTop(6);
    expect(intent.getState()).toBe("visible");
    expect(onShow).toHaveBeenCalledTimes(1);

    intent.onPageLinkDragNearTop(260);
    expect(intent.getState()).toBe("closing");
    vi.advanceTimersByTime(130);
    expect(onHide).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
