/**
 * Zero-dependency extension keyboard shortcut parser, formatter, and safety
 * validator shared across content, options, popup, and background bundles.
 *
 * Parity invariant: chord parsing, canonicalization, allowlisted keys, and
 * dangerous OS/browser denylist MUST remain 1:1 identical to
 * `crates/hoverbar-bridge/src/chord.rs` (verified by
 * `tests/fixtures/shortcut-vectors.json`).
 */

export type ChordModifier = "Ctrl" | "Alt" | "Shift" | "Meta";
export type ShortcutPlatform = "mac" | "win" | "linux";

export interface ParsedShortcutChord {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  /** Canonical ordered modifier list: subset of ["Ctrl", "Alt", "Shift", "Meta"] */
  modifiers: readonly ChordModifier[];
  /** Strict allowlisted canonical key token */
  key: string;
  /** Canonical serialized form, e.g. "Alt+Shift+K" or "Shift+Meta+K" */
  canonical: string;
}

export type ShortcutRejectReason =
  | "empty"
  | "too-long"
  | "invalid-syntax"
  | "duplicate-modifier"
  | "missing-modifier"
  | "shift-only"
  | "invalid-key"
  | "unsupported-modifier"
  | "reserved-os"
  | "reserved-browser"
  | "reserved-hoverbar";

export type ShortcutSafetyResult =
  | { safe: true; chord: ParsedShortcutChord }
  | { safe: false; reason: ShortcutRejectReason; message: string };

const MAX_SHORTCUT_LEN = 48;
const PRINTABLE_ASCII_RE = /^[\x20-\x7e]+$/;

const MODIFIER_ALIASES: Record<string, ChordModifier> = {
  ctrl: "Ctrl",
  control: "Ctrl",
  macctrl: "Ctrl",
  alt: "Alt",
  opt: "Alt",
  option: "Alt",
  shift: "Shift",
  meta: "Meta",
  cmd: "Meta",
  command: "Meta",
  super: "Meta",
  win: "Meta",
};

const SPECIAL_KEY_ALIASES: Record<string, string> = {
  ",": "Comma",
  comma: "Comma",
  ".": "Period",
  period: "Period",
  "/": "Slash",
  slash: "Slash",
  space: "Space",
  spacebar: "Space",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pgup: "PageUp",
  pagedown: "PageDown",
  pgdn: "PageDown",
  insert: "Insert",
  ins: "Insert",
  delete: "Delete",
  del: "Delete",
  up: "Up",
  arrowup: "Up",
  down: "Down",
  arrowdown: "Down",
  left: "Left",
  arrowleft: "Left",
  right: "Right",
  arrowright: "Right",
};

const FUNCTION_KEY_RE = /^f(1[0-2]|[1-9])$/;

const DEFAULT_HOVERBAR_CHORDS = new Set<string>(["Alt+B", "Alt+Shift+L", "Alt+Slash"]);

/** Hard OS-level dangerous chords that must NEVER be saved or synthesized. */
const RESERVED_OS_CHORDS = new Set<string>([
  "Alt+F4",
  "Alt+Shift+F4",
  "Ctrl+F4",
  "Ctrl+Q",
  "Meta+Q",
  "Ctrl+Shift+Q",
  "Shift+Meta+Q",
  "Ctrl+Alt+Delete",
  "Ctrl+Alt+L",
  "Ctrl+Alt+T",
  "Meta+L",
  "Meta+H",
  "Meta+M",
  "Meta+Space",
  "Alt+Space",
  "Ctrl+Space",
  "Ctrl+Alt+F1",
  "Ctrl+Alt+F2",
  "Ctrl+Alt+F3",
  "Ctrl+Alt+F4",
  "Ctrl+Alt+F5",
  "Ctrl+Alt+F6",
  "Ctrl+Alt+F7",
  "Ctrl+Alt+F8",
  "Ctrl+Alt+F9",
  "Ctrl+Alt+F10",
  "Ctrl+Alt+F11",
  "Ctrl+Alt+F12",
]);

/** Single-modifier Ctrl/Meta browser & editing chords that should never be hijacked. */
const SINGLE_CTRL_META_BLOCKED_KEYS = new Set<string>([
  "W",
  "T",
  "N",
  "R",
  "L",
  "C",
  "V",
  "X",
  "A",
  "Z",
  "Y",
  "S",
  "P",
  "F",
  "O",
  "H",
  "J",
  "D",
  "U",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
]);

/** Ctrl/Meta + Shift browser window/DevTools chords. */
const SHIFT_CTRL_META_BLOCKED_KEYS = new Set<string>(["W", "N", "T", "I", "J", "C", "Delete"]);

const RESERVED_BROWSER_EXACT = new Set<string>([
  "Alt+D",
  "Alt+Left",
  "Alt+Right",
  "Alt+Home",
  "Meta+Left",
  "Meta+Right",
  "Alt+Meta+I",
  "Alt+Meta+J",
  "Alt+Meta+C",
]);

/** Matches `crates/hoverbar-bridge/src/chord.rs::is_blocked_chord` OS-level rules 1:1. */
function isDangerousOsChord(chord: ParsedShortcutChord): boolean {
  const { ctrl: c, alt: a, shift: s, meta: m, key: k } = chord;
  if (k === "F4" && (a || c)) return true;
  if (k === "Q" && (m || (c && !a))) return true;
  if (c && a && k === "Delete") return true;
  if (c && a && /^F(1[0-2]|[1-9])$/.test(k)) return true;
  if (c && a && !m && (k === "L" || k === "T")) return true;
  if (c && !a && !s && !m && k === "Space") return true;
  if (m && !c && !a && !s && (k === "L" || k === "H" || k === "M" || k === "Space")) return true;
  if (a && !c && !s && !m && k === "Space") return true;
  return false;
}

/** Matches `crates/hoverbar-bridge/src/chord.rs::is_blocked_chord` browser-level rules 1:1. */
function isDangerousBrowserChord(chord: ParsedShortcutChord): boolean {
  const { ctrl: c, alt: a, shift: s, meta: m, key: k } = chord;
  if (k === "W" && (m || (c && !a))) return true;
  if (m && !c && !a && !s && (k === "Left" || k === "Right")) return true;
  if (m && a && !c && !s && (k === "I" || k === "J" || k === "C")) return true;
  if (a && !c && !s && !m && (k === "D" || k === "Left" || k === "Right" || k === "Home")) {
    return true;
  }
  if (!a && !s && ((c && !m) || (m && !c)) && SINGLE_CTRL_META_BLOCKED_KEYS.has(k)) {
    return true;
  }
  if (!a && s && (c || m) && SHIFT_CTRL_META_BLOCKED_KEYS.has(k)) {
    return true;
  }
  return false;
}

function isDangerousChord(chord: ParsedShortcutChord): boolean {
  return isDangerousOsChord(chord) || isDangerousBrowserChord(chord);
}

function normalizeKeyToken(raw: string): string | null {
  const lower = raw.toLowerCase();
  if (lower.length === 1) {
    const code = lower.charCodeAt(0);
    if (code >= 0x61 && code <= 0x7a) return lower.toUpperCase();
    if (code >= 0x30 && code <= 0x39) return lower;
  }
  const fnMatch = FUNCTION_KEY_RE.exec(lower);
  if (fnMatch) {
    return `F${fnMatch[1]}`;
  }
  if (Object.hasOwn(SPECIAL_KEY_ALIASES, lower)) {
    return SPECIAL_KEY_ALIASES[lower] ?? null;
  }
  return null;
}

/**
 * Parse a shortcut chord string into its canonical structured form, or `null`
 * if syntax, modifiers, or key are invalid.
 */
export function parseShortcutChord(raw: string): ParsedShortcutChord | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_SHORTCUT_LEN) return null;
  if (!PRINTABLE_ASCII_RE.test(trimmed)) return null;

  const parts = trimmed.split("+").map((p) => p.trim());
  if (parts.length < 2 || parts.length > 5) return null;
  if (parts.some((p) => p.length === 0)) return null;

  const keyRaw = parts[parts.length - 1];
  if (!keyRaw) return null;
  const modTokens = parts.slice(0, -1);

  let ctrl = false;
  let alt = false;
  let shift = false;
  let meta = false;

  for (const token of modTokens) {
    const lower = token.toLowerCase();
    if (!Object.hasOwn(MODIFIER_ALIASES, lower)) return null;
    const mod = MODIFIER_ALIASES[lower];
    if (!mod) return null;
    if (
      (mod === "Ctrl" && ctrl) ||
      (mod === "Alt" && alt) ||
      (mod === "Shift" && shift) ||
      (mod === "Meta" && meta)
    ) {
      return null;
    }
    if (mod === "Ctrl") ctrl = true;
    else if (mod === "Alt") alt = true;
    else if (mod === "Shift") shift = true;
    else if (mod === "Meta") meta = true;
  }

  const key = normalizeKeyToken(keyRaw);
  if (!key) return null;

  const modifiers: ChordModifier[] = [];
  if (ctrl) modifiers.push("Ctrl");
  if (alt) modifiers.push("Alt");
  if (shift) modifiers.push("Shift");
  if (meta) modifiers.push("Meta");

  return {
    ctrl,
    alt,
    shift,
    meta,
    modifiers,
    key,
    canonical: `${modifiers.join("+")}+${key}`,
  };
}

/**
 * Validate that a shortcut chord is syntactically valid, includes a primary
 * modifier (`Ctrl`, `Alt`, or `Meta`), is supported on the target platform, and
 * is not a dangerous OS, browser, or Hover Bar self-loop shortcut.
 */
export function isSafeExtensionShortcut(
  input: string | ParsedShortcutChord,
  ownHoverBarChords?: readonly string[],
  platform: ShortcutPlatform = detectShortcutPlatform(),
): ShortcutSafetyResult {
  let chord: ParsedShortcutChord | null = null;
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.length === 0) {
      return {
        safe: false,
        reason: "empty",
        message: "Shortcut cannot be empty.",
      };
    }
    if (trimmed.length > MAX_SHORTCUT_LEN) {
      return {
        safe: false,
        reason: "too-long",
        message: "Shortcut is too long.",
      };
    }
    if (!PRINTABLE_ASCII_RE.test(trimmed)) {
      return {
        safe: false,
        reason: "invalid-syntax",
        message: "Shortcut must contain printable ASCII characters only.",
      };
    }
    const rawParts = trimmed.split("+").map((p) => p.trim());
    if (rawParts.some((p) => p.length === 0)) {
      return {
        safe: false,
        reason: "invalid-syntax",
        message: "Shortcut has an empty key or modifier.",
      };
    }
    if (rawParts.length === 1) {
      return {
        safe: false,
        reason: "missing-modifier",
        message: "Include Ctrl, Alt, or Cmd/Meta with your shortcut key.",
      };
    }
    const seen = new Set<ChordModifier>();
    for (const tok of rawParts.slice(0, -1)) {
      const lower = tok.toLowerCase();
      if (!Object.hasOwn(MODIFIER_ALIASES, lower)) {
        return {
          safe: false,
          reason: "invalid-syntax",
          message: `Unknown modifier "${tok}".`,
        };
      }
      const mod = MODIFIER_ALIASES[lower];
      if (!mod) {
        return {
          safe: false,
          reason: "invalid-syntax",
          message: `Unknown modifier "${tok}".`,
        };
      }
      if (seen.has(mod)) {
        return {
          safe: false,
          reason: "duplicate-modifier",
          message: `Duplicate modifier "${mod}".`,
        };
      }
      seen.add(mod);
    }
    const lastRaw = rawParts[rawParts.length - 1] ?? "";
    const key = normalizeKeyToken(lastRaw);
    if (!key) {
      return {
        safe: false,
        reason: "invalid-key",
        message: `Key "${lastRaw}" is not supported for extension shortcuts.`,
      };
    }
    chord = parseShortcutChord(trimmed);
  } else {
    chord = input;
  }

  if (!chord) {
    return {
      safe: false,
      reason: "invalid-syntax",
      message: "Invalid keyboard shortcut format.",
    };
  }

  if (!chord.ctrl && !chord.alt && !chord.meta) {
    return {
      safe: false,
      reason: chord.shift ? "shift-only" : "missing-modifier",
      message: "Shortcut must include Ctrl, Alt, or Cmd/Meta (Shift alone is not allowed).",
    };
  }

  if (
    chord.meta &&
    platform !== "mac" &&
    !RESERVED_OS_CHORDS.has(chord.canonical) &&
    !isDangerousChord(chord)
  ) {
    return {
      safe: false,
      reason: "unsupported-modifier",
      message:
        "Meta/Win/Super shortcuts are only supported on macOS. Use Ctrl or Alt on Windows/Linux.",
    };
  }

  if (RESERVED_OS_CHORDS.has(chord.canonical) || isDangerousOsChord(chord)) {
    return {
      safe: false,
      reason: "reserved-os",
      message: `${chord.canonical} is reserved by the operating system.`,
    };
  }

  if (RESERVED_BROWSER_EXACT.has(chord.canonical) || isDangerousBrowserChord(chord)) {
    return {
      safe: false,
      reason: "reserved-browser",
      message: `${chord.canonical} is a reserved browser shortcut.`,
    };
  }

  if (ownHoverBarChords) {
    for (const own of ownHoverBarChords) {
      const parsedOwn = parseShortcutChord(own);
      if (parsedOwn && parsedOwn.canonical === chord.canonical) {
        return {
          safe: false,
          reason: "reserved-hoverbar",
          message: `${chord.canonical} is already bound to Hover Bar itself.`,
        };
      }
    }
  } else if (DEFAULT_HOVERBAR_CHORDS.has(chord.canonical)) {
    return {
      safe: false,
      reason: "reserved-hoverbar",
      message: `${chord.canonical} is reserved by Hover Bar's own shortcut.`,
    };
  }

  return { safe: true, chord };
}

/** Detect current UI platform for shortcut keycap display. */
export function detectShortcutPlatform(): ShortcutPlatform {
  const nav = typeof navigator !== "undefined" ? navigator : null;
  const raw =
    (nav as { userAgentData?: { platform?: string } } | null)?.userAgentData?.platform ??
    nav?.platform ??
    nav?.userAgent ??
    "";
  const lower = raw.toLowerCase();
  if (lower.includes("mac")) return "mac";
  if (lower.includes("win")) return "win";
  return "linux";
}

const KEY_BADGE_LABELS: Record<string, string> = {
  Comma: ",",
  Period: ".",
  Slash: "/",
  Space: "Space",
  Delete: "Del",
  Insert: "Ins",
  PageUp: "PgUp",
  PageDown: "PgDn",
  Up: "↑",
  Down: "↓",
  Left: "←",
  Right: "→",
};

const KEY_ARIA_LABELS: Record<string, string> = {
  Comma: "Comma",
  Period: "Period",
  Slash: "Slash",
  Space: "Space",
  Delete: "Delete",
  Insert: "Insert",
  PageUp: "Page Up",
  PageDown: "Page Down",
  Up: "Up Arrow",
  Down: "Down Arrow",
  Left: "Left Arrow",
  Right: "Right Arrow",
};

/**
 * Format a shortcut chord for compact badges, full display, or screen-reader
 * announcements.
 */
export function formatShortcutChord(
  input: string | ParsedShortcutChord,
  opts?: { platform?: ShortcutPlatform; style?: "badge" | "full" | "aria" },
): string {
  const chord = typeof input === "string" ? parseShortcutChord(input) : input;
  if (!chord) return typeof input === "string" ? input : "";
  const platform = opts?.platform ?? detectShortcutPlatform();
  const style = opts?.style ?? "badge";

  if (style === "aria") {
    const mods = chord.modifiers.map((m) => {
      if (platform === "mac") {
        if (m === "Alt") return "Option";
        if (m === "Meta") return "Command";
        if (m === "Ctrl") return "Control";
      } else if (m === "Meta") {
        return platform === "win" ? "Windows" : "Super";
      }
      return m;
    });
    const keySpoken = KEY_ARIA_LABELS[chord.key] ?? chord.key;
    return [...mods, keySpoken].join(" plus ");
  }

  if (platform === "mac" && style === "badge") {
    // macOS standard symbol order: Control, Option, Shift, Command
    const sym: string[] = [];
    if (chord.ctrl) sym.push("⌃");
    if (chord.alt) sym.push("⌥");
    if (chord.shift) sym.push("⇧");
    if (chord.meta) sym.push("⌘");
    const keyLabel = KEY_BADGE_LABELS[chord.key] ?? chord.key;
    return `${sym.join("")}${keyLabel}`;
  }

  const mods = chord.modifiers.map((m) => {
    if (platform === "mac") {
      if (m === "Alt") return "Option";
      if (m === "Meta") return "Cmd";
    } else if (m === "Meta") {
      return platform === "win" ? "Win" : "Super";
    }
    return m;
  });
  const keyLabel = style === "badge" ? (KEY_BADGE_LABELS[chord.key] ?? chord.key) : chord.key;
  return [...mods, keyLabel].join("+");
}

const CODE_TO_KEY: Record<string, string> = {
  Comma: "Comma",
  Period: "Period",
  Slash: "Slash",
  Space: "Space",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Insert: "Insert",
  Delete: "Delete",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
};

/**
 * Extract a canonical shortcut chord string from a DOM `KeyboardEvent` using
 * physical `e.code` (immune to macOS Option-key diacritic mangling).
 * Returns `null` when only modifier keys are pressed or key is unsupported.
 */
export function chordFromKeyboardEvent(e: KeyboardEvent): string | null {
  const code = e.code;
  if (
    code === "ControlLeft" ||
    code === "ControlRight" ||
    code === "AltLeft" ||
    code === "AltRight" ||
    code === "ShiftLeft" ||
    code === "ShiftRight" ||
    code === "MetaLeft" ||
    code === "MetaRight"
  ) {
    return null;
  }

  let key: string | null = null;
  if (/^Key[A-Z]$/.test(code)) {
    key = code.slice(3);
  } else if (/^Digit[0-9]$/.test(code)) {
    key = code.slice(5);
  } else if (/^F(1[0-2]|[1-9])$/.test(code)) {
    key = code;
  } else if (Object.hasOwn(CODE_TO_KEY, code)) {
    key = CODE_TO_KEY[code] ?? null;
  }
  if (!key) return null;

  const mods: ChordModifier[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Meta");
  if (mods.length === 0) return key;
  return `${mods.join("+")}+${key}`;
}
