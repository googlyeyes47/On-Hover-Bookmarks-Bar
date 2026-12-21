import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HoverBarWasmEngine } from "../../src/shared/wasm-client";

describe("HoverBarWasmEngine (compiled Rust WASM binary)", () => {
  it("loads hoverbar_core.wasm, indexes 5,000+ bookmarks, handles CJK Unicode & DoS bounds cleanly", async () => {
    const wasmBytes = readFileSync(resolve(process.cwd(), "public/wasm/hoverbar_core.wasm"));
    const engine = new HoverBarWasmEngine();
    const ok = await engine.initFromBytes(wasmBytes);
    expect(ok).toBe(true);
    expect(engine.isWasmActive()).toBe(true);

    const bookmarks = [
      {
        id: "gh-pulls",
        title: "GitHub Pull Requests",
        url: "https://github.com/pulls",
        folderPath: "Work / Dev",
      },
      {
        id: "rust-docs",
        title: "Rust Standard Library Docs",
        url: "https://doc.rust-lang.org/std/",
        folderPath: "Dev / Rust",
      },
      {
        id: "cjk-exact",
        title: "東京タワー案内",
        url: "https://tokyotower.jp",
        folderPath: "旅行",
      },
      {
        id: "cjk-split",
        title: "東の京",
        url: "https://example.jp",
        folderPath: "旅行",
      },
      {
        id: "emoji-rocket",
        title: "🚀 Rocket Launch",
        url: "https://rocket.dev",
        folderPath: "Space",
      },
    ];
    for (let i = 0; i < 5000; i++) {
      bookmarks.push({
        id: `bulk-${i}`,
        title: `Reference Article #${i}`,
        url: `https://example-${i}.org/docs/${i}`,
        folderPath: "Archive",
      });
    }

    const indexed = engine.indexBookmarks(bookmarks);
    expect(indexed).toBe(5005);

    const t0 = performance.now();
    const fuzzyHits = engine.searchBookmarks("ghpr", 5);
    const elapsedMs = performance.now() - t0;

    expect(fuzzyHits[0]?.id).toBe("gh-pulls");
    expect(fuzzyHits[0]?.titleMatches.length).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(20);

    const multiToken = engine.searchBookmarks("dev rust", 5);
    expect(multiToken[0]?.id).toBe("rust-docs");

    // Multi-byte UTF-8 consecutive CJK ranking + UTF-16 highlight span
    const cjkHits = engine.searchBookmarks("東京", 5);
    expect(cjkHits[0]?.id).toBe("cjk-exact");
    expect(cjkHits[0]?.titleMatches).toEqual([[0, 2]]);

    // Surrogate-pair emoji (🚀 = 2 UTF-16 code units + 1 space -> "Rocket" is [3, 9])
    const emojiHits = engine.searchBookmarks("rocket", 5);
    expect(emojiHits[0]?.id).toBe("emoji-rocket");
    expect(emojiHits[0]?.titleMatches).toEqual([[3, 9]]);

    // Zero-alloc incremental frecency boost elevates a matching bookmark above peers
    engine.setEntryBoost("bulk-42", 120);
    const boostedHits = engine.searchBookmarks("reference article", 5);
    expect(boostedHits[0]?.id).toBe("bulk-42");

    // Oversized query must not crash or trap WASM
    const hugeQuery = "a ".repeat(2000);
    expect(() => engine.searchBookmarks(hugeQuery, 500)).not.toThrow();
    expect(engine.isWasmActive()).toBe(true);

    expect(engine.normalizeUrl("https://GitHub.com:443/user/repo/#top")).toBe(
      "https://github.com/user/repo",
    );

    const h1 = engine.hostnameHue("GitHub.com");
    const h2 = engine.hostnameHue("github.com");
    expect(h1).toBe(h2);
    expect(h1).toBeGreaterThanOrEqual(0);
    expect(h1).toBeLessThan(360);
  });

  it("clamps NaN, negative, and oversized frecency boosts without poisoning JS fallback scores", () => {
    const fallbackEngine = new HoverBarWasmEngine();
    expect(fallbackEngine.isWasmActive()).toBe(false);

    fallbackEngine.indexBookmarks([
      {
        id: "alpha",
        title: "Alpha Docs",
        url: "https://alpha.example",
        folderPath: "Dev",
        boost: Number.NaN,
      },
      {
        id: "beta",
        title: "Alpha Docs Beta",
        url: "https://beta.example",
        folderPath: "Dev",
        boost: 500,
      },
    ]);

    fallbackEngine.setEntryBoost("alpha", Number.NaN);
    const hits = fallbackEngine.searchBookmarks("alpha", 5);
    expect(hits.length).toBe(2);
    expect(Number.isFinite(hits[0]?.score)).toBe(true);
    expect(Number.isFinite(hits[1]?.score)).toBe(true);
    expect(hits[0]?.id).toBe("beta");

    fallbackEngine.setEntryBoost("alpha", Number.POSITIVE_INFINITY);
    fallbackEngine.setEntryBoost("beta", -50);
    const reordered = fallbackEngine.searchBookmarks("alpha", 5);
    expect(reordered[0]?.id).toBe("alpha");
    expect(Number.isFinite(reordered[0]?.score)).toBe(true);
  });
});
