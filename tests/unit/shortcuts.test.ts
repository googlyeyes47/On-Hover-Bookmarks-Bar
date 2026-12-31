import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  chordFromKeyboardEvent,
  formatShortcutChord,
  isSafeExtensionShortcut,
  parseShortcutChord,
} from "../../src/shared/shortcuts";

interface ShortcutVectorFixture {
  valid: Array<{ input: string; canonical: string; macOnly: boolean }>;
  invalidSyntaxOrKey: string[];
  blockedDangerous: string[];
}

const fixturePath = resolve(__dirname, "../fixtures/shortcut-vectors.json");
const vectors = JSON.parse(readFileSync(fixturePath, "utf8")) as ShortcutVectorFixture;

describe("v1.7 shared shortcut chord parser, formatter & safety validator", () => {
  it("accepts and canonicalizes every valid vector in shared shortcut-vectors.json", () => {
    for (const entry of vectors.valid) {
      const parsed = parseShortcutChord(entry.input);
      expect(parsed, `parseShortcutChord(${entry.input})`).not.toBeNull();
      expect(parsed?.canonical).toBe(entry.canonical);

      const platform = entry.macOnly ? "mac" : "linux";
      const safety = isSafeExtensionShortcut(entry.input, undefined, platform);
      expect(safety.safe, `isSafeExtensionShortcut(${entry.input})`).toBe(true);
      if (safety.safe) {
        expect(safety.chord.canonical).toBe(entry.canonical);
      }

      if (entry.macOnly) {
        const nonMac = isSafeExtensionShortcut(entry.input, undefined, "linux");
        expect(nonMac.safe, `Meta chord ${entry.input} must be rejected on Linux`).toBe(false);
        if (!nonMac.safe) {
          expect(nonMac.reason).toBe("unsupported-modifier");
        }
      }
    }
  });

  it("rejects every invalidSyntaxOrKey vector in shared shortcut-vectors.json", () => {
    for (const raw of vectors.invalidSyntaxOrKey) {
      const safety = isSafeExtensionShortcut(raw, undefined, "mac");
      expect(safety.safe, `expected invalid rejection for "${raw}"`).toBe(false);
    }
  });

  it("blocks every dangerous OS/browser vector in shared shortcut-vectors.json", () => {
    for (const raw of vectors.blockedDangerous) {
      const safety = isSafeExtensionShortcut(raw, undefined, "mac");
      expect(safety.safe, `expected blockedDangerous rejection for "${raw}"`).toBe(false);
      if (!safety.safe) {
        expect(["reserved-os", "reserved-browser"]).toContain(safety.reason);
      }
    }
  });

  it("blocks Hover Bar default and custom self-loop shortcuts", () => {
    const defToggle = isSafeExtensionShortcut("Alt+B");
    expect(defToggle.safe).toBe(false);
    if (!defToggle.safe) expect(defToggle.reason).toBe("reserved-hoverbar");

    const defPin = isSafeExtensionShortcut("Alt+Shift+L");
    expect(defPin.safe).toBe(false);
    if (!defPin.safe) expect(defPin.reason).toBe("reserved-hoverbar");

    const defSearch = isSafeExtensionShortcut("Alt+/");
    expect(defSearch.safe).toBe(false);
    if (!defSearch.safe) expect(defSearch.reason).toBe("reserved-hoverbar");

    const customOwn = isSafeExtensionShortcut("Alt+Shift+K", ["Alt+Shift+K"]);
    expect(customOwn.safe).toBe(false);
    if (!customOwn.safe) expect(customOwn.reason).toBe("reserved-hoverbar");
  });

  it("formats badges and spoken aria strings accurately for macOS vs Windows/Linux", () => {
    expect(formatShortcutChord("Alt+Shift+K", { platform: "mac", style: "badge" })).toBe("⌥⇧K");
    expect(formatShortcutChord("Cmd+Shift+Up", { platform: "mac", style: "badge" })).toBe("⇧⌘↑");
    expect(formatShortcutChord("Alt+Shift+K", { platform: "linux", style: "badge" })).toBe(
      "Alt+Shift+K",
    );
    expect(formatShortcutChord("Alt+Shift+Up", { platform: "win", style: "badge" })).toBe(
      "Alt+Shift+↑",
    );
    expect(formatShortcutChord("Alt+Shift+K", { platform: "mac", style: "aria" })).toBe(
      "Option plus Shift plus K",
    );
    expect(formatShortcutChord("Alt+Shift+K", { platform: "win", style: "aria" })).toBe(
      "Alt plus Shift plus K",
    );
  });

  it("captures physical e.code in chordFromKeyboardEvent (immune to macOS Option diacritics)", () => {
    const macAltP = {
      code: "KeyP",
      key: "π",
      ctrlKey: false,
      altKey: true,
      shiftKey: false,
      metaKey: false,
    } as unknown as KeyboardEvent;
    expect(chordFromKeyboardEvent(macAltP)).toBe("Alt+P");

    const modifierOnly = {
      code: "ShiftLeft",
      key: "Shift",
      ctrlKey: false,
      altKey: false,
      shiftKey: true,
      metaKey: false,
    } as unknown as KeyboardEvent;
    expect(chordFromKeyboardEvent(modifierOnly)).toBeNull();

    const unsupportedKey = {
      code: "Enter",
      key: "Enter",
      ctrlKey: true,
      altKey: false,
      shiftKey: false,
      metaKey: false,
    } as unknown as KeyboardEvent;
    expect(chordFromKeyboardEvent(unsupportedKey)).toBeNull();
  });
});
