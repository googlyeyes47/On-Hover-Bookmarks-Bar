// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

#![forbid(unsafe_code)]

use std::fmt;

/// Maximum accepted raw shortcut string length in bytes.
pub const MAX_SHORTCUT_LEN: usize = 64;

/// Target operating system for platform-specific modifier rules and reporting.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostPlatform {
    Windows,
    MacOs,
    Linux,
}

impl HostPlatform {
    /// Returns the compile-time host platform.
    #[inline]
    pub const fn current() -> Self {
        #[cfg(target_os = "windows")]
        {
            Self::Windows
        }
        #[cfg(target_os = "macos")]
        {
            Self::MacOs
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        {
            Self::Linux
        }
    }

    /// Canonical wire identifier matching the Native Messaging protocol schema.
    #[inline]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Windows => "windows",
            Self::MacOs => "macos",
            Self::Linux => "linux",
        }
    }
}

/// Bitflag set of canonical keyboard modifiers.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Modifiers {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub meta: bool,
}

impl Modifiers {
    /// Returns true if at least one primary modifier (`Ctrl`, `Alt`, or `Meta`) is held.
    #[inline]
    pub const fn has_primary(self) -> bool {
        self.ctrl || self.alt || self.meta
    }
}

/// Allowlisted non-modifier keys permitted for synthetic shortcut dispatch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyCode {
    /// Uppercase ASCII letter `b'A'..=b'Z'`.
    Letter(u8),
    /// ASCII digit `b'0'..=b'9'`.
    Digit(u8),
    /// Function key `1..=12`.
    Function(u8),
    Comma,
    Period,
    Slash,
    Space,
    Home,
    End,
    PageUp,
    PageDown,
    Insert,
    Delete,
    Up,
    Down,
    Left,
    Right,
}

impl KeyCode {
    /// Canonical human-readable key token used in canonical chord formatting.
    pub fn canonical_name(self) -> &'static str {
        match self {
            Self::Letter(b'A') => "A",
            Self::Letter(b'B') => "B",
            Self::Letter(b'C') => "C",
            Self::Letter(b'D') => "D",
            Self::Letter(b'E') => "E",
            Self::Letter(b'F') => "F",
            Self::Letter(b'G') => "G",
            Self::Letter(b'H') => "H",
            Self::Letter(b'I') => "I",
            Self::Letter(b'J') => "J",
            Self::Letter(b'K') => "K",
            Self::Letter(b'L') => "L",
            Self::Letter(b'M') => "M",
            Self::Letter(b'N') => "N",
            Self::Letter(b'O') => "O",
            Self::Letter(b'P') => "P",
            Self::Letter(b'Q') => "Q",
            Self::Letter(b'R') => "R",
            Self::Letter(b'S') => "S",
            Self::Letter(b'T') => "T",
            Self::Letter(b'U') => "U",
            Self::Letter(b'V') => "V",
            Self::Letter(b'W') => "W",
            Self::Letter(b'X') => "X",
            Self::Letter(b'Y') => "Y",
            Self::Letter(b'Z') => "Z",
            Self::Letter(_) => unreachable!("KeyCode::Letter invariant violated"),
            Self::Digit(b'0') => "0",
            Self::Digit(b'1') => "1",
            Self::Digit(b'2') => "2",
            Self::Digit(b'3') => "3",
            Self::Digit(b'4') => "4",
            Self::Digit(b'5') => "5",
            Self::Digit(b'6') => "6",
            Self::Digit(b'7') => "7",
            Self::Digit(b'8') => "8",
            Self::Digit(b'9') => "9",
            Self::Digit(_) => unreachable!("KeyCode::Digit invariant violated"),
            Self::Function(1) => "F1",
            Self::Function(2) => "F2",
            Self::Function(3) => "F3",
            Self::Function(4) => "F4",
            Self::Function(5) => "F5",
            Self::Function(6) => "F6",
            Self::Function(7) => "F7",
            Self::Function(8) => "F8",
            Self::Function(9) => "F9",
            Self::Function(10) => "F10",
            Self::Function(11) => "F11",
            Self::Function(12) => "F12",
            Self::Function(_) => unreachable!("KeyCode::Function invariant violated"),
            Self::Comma => "Comma",
            Self::Period => "Period",
            Self::Slash => "Slash",
            Self::Space => "Space",
            Self::Home => "Home",
            Self::End => "End",
            Self::PageUp => "PageUp",
            Self::PageDown => "PageDown",
            Self::Insert => "Insert",
            Self::Delete => "Delete",
            Self::Up => "Up",
            Self::Down => "Down",
            Self::Left => "Left",
            Self::Right => "Right",
        }
    }

    #[inline]
    pub const fn is_function_key(self) -> bool {
        matches!(self, Self::Function(_))
    }
}

/// Validated, canonicalized keyboard shortcut chord.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ShortcutChord {
    pub mods: Modifiers,
    pub key: KeyCode,
}

impl ShortcutChord {
    /// Returns the canonical chord string using `Ctrl`, `Alt`, `Shift`, `Meta` ordering.
    pub fn canonical_string(&self) -> String {
        let mut out = String::with_capacity(24);
        if self.mods.ctrl {
            out.push_str("Ctrl+");
        }
        if self.mods.alt {
            out.push_str("Alt+");
        }
        if self.mods.shift {
            out.push_str("Shift+");
        }
        if self.mods.meta {
            out.push_str("Meta+");
        }
        out.push_str(self.key.canonical_name());
        out
    }
}

impl fmt::Display for ShortcutChord {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.canonical_string())
    }
}

/// Errors produced when parsing or security-validating a shortcut string.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChordError {
    /// Syntax error, disallowed key, duplicate modifier, or missing primary modifier.
    InvalidShortcut,
    /// Chord is on the explicit dangerous OS/browser shortcut denylist.
    BlockedChord,
    /// `Meta` modifier requested on Windows or Linux (permitted on macOS only).
    UnsupportedModifier,
}

impl ChordError {
    /// Wire `errorCode` string for the Native Messaging response JSON.
    #[inline]
    pub const fn error_code(self) -> &'static str {
        match self {
            Self::InvalidShortcut => "INVALID_SHORTCUT",
            Self::BlockedChord => "BLOCKED_CHORD",
            Self::UnsupportedModifier => "UNSUPPORTED_MODIFIER",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ModifierToken {
    Ctrl,
    Alt,
    Shift,
    Meta,
}

fn parse_modifier(token: &str) -> Option<ModifierToken> {
    if token.eq_ignore_ascii_case("ctrl")
        || token.eq_ignore_ascii_case("control")
        || token.eq_ignore_ascii_case("macctrl")
    {
        Some(ModifierToken::Ctrl)
    } else if token.eq_ignore_ascii_case("alt")
        || token.eq_ignore_ascii_case("opt")
        || token.eq_ignore_ascii_case("option")
    {
        Some(ModifierToken::Alt)
    } else if token.eq_ignore_ascii_case("shift") {
        Some(ModifierToken::Shift)
    } else if token.eq_ignore_ascii_case("meta")
        || token.eq_ignore_ascii_case("cmd")
        || token.eq_ignore_ascii_case("command")
        || token.eq_ignore_ascii_case("super")
        || token.eq_ignore_ascii_case("win")
    {
        Some(ModifierToken::Meta)
    } else {
        None
    }
}

fn parse_key(token: &str) -> Option<KeyCode> {
    let bytes = token.as_bytes();
    if bytes.len() == 1 {
        let b = bytes[0];
        if b.is_ascii_alphabetic() {
            return Some(KeyCode::Letter(b.to_ascii_uppercase()));
        }
        if b.is_ascii_digit() {
            return Some(KeyCode::Digit(b));
        }
        return None;
    }

    if (bytes.len() == 2 || bytes.len() == 3)
        && (bytes[0] == b'F' || bytes[0] == b'f')
        && bytes[1..].iter().all(u8::is_ascii_digit)
    {
        if let Ok(num) = token[1..].parse::<u8>() {
            if (1..=12).contains(&num) && !(bytes.len() == 3 && bytes[1] == b'0') {
                return Some(KeyCode::Function(num));
            }
        }
        return None;
    }

    if token.eq_ignore_ascii_case("comma") {
        Some(KeyCode::Comma)
    } else if token.eq_ignore_ascii_case("period") {
        Some(KeyCode::Period)
    } else if token.eq_ignore_ascii_case("slash") {
        Some(KeyCode::Slash)
    } else if token.eq_ignore_ascii_case("space") {
        Some(KeyCode::Space)
    } else if token.eq_ignore_ascii_case("home") {
        Some(KeyCode::Home)
    } else if token.eq_ignore_ascii_case("end") {
        Some(KeyCode::End)
    } else if token.eq_ignore_ascii_case("pageup") {
        Some(KeyCode::PageUp)
    } else if token.eq_ignore_ascii_case("pagedown") {
        Some(KeyCode::PageDown)
    } else if token.eq_ignore_ascii_case("insert") {
        Some(KeyCode::Insert)
    } else if token.eq_ignore_ascii_case("delete") {
        Some(KeyCode::Delete)
    } else if token.eq_ignore_ascii_case("up") || token.eq_ignore_ascii_case("arrowup") {
        Some(KeyCode::Up)
    } else if token.eq_ignore_ascii_case("down") || token.eq_ignore_ascii_case("arrowdown") {
        Some(KeyCode::Down)
    } else if token.eq_ignore_ascii_case("left") || token.eq_ignore_ascii_case("arrowleft") {
        Some(KeyCode::Left)
    } else if token.eq_ignore_ascii_case("right") || token.eq_ignore_ascii_case("arrowright") {
        Some(KeyCode::Right)
    } else {
        None
    }
}

/// Checks whether a parsed chord is on the explicit dangerous OS/browser shortcut denylist.
pub const fn is_blocked_chord(chord: &ShortcutChord) -> bool {
    let c = chord.mods.ctrl;
    let a = chord.mods.alt;
    let s = chord.mods.shift;
    let m = chord.mods.meta;
    let k = chord.key;

    // Window / tab close, app quit & macOS Log Out combos
    // (Alt+F4, Alt+Shift+F4, Ctrl+F4, Ctrl+[Shift]+W/Q, Meta+[Alt]+[Shift]+W/Q)
    if matches!(k, KeyCode::Function(4)) && (a || c) {
        return true;
    }
    if matches!(k, KeyCode::Letter(b'W' | b'Q')) && (m || (c && !a)) {
        return true;
    }

    // OS / VT / session lock / terminal / input-switcher combos
    if c && a && matches!(k, KeyCode::Delete) {
        return true;
    }
    if c && a && k.is_function_key() {
        return true;
    }
    if c && a && !m && matches!(k, KeyCode::Letter(b'L' | b'T')) {
        return true;
    }
    if c && !a && !s && !m && matches!(k, KeyCode::Space) {
        return true;
    }

    // macOS/OS single-Meta combos (Meta+L, Meta+H, Meta+M, Meta+Space, Meta+Left/Right)
    if m && !c
        && !a
        && !s
        && matches!(
            k,
            KeyCode::Letter(b'L' | b'H' | b'M') | KeyCode::Space | KeyCode::Left | KeyCode::Right
        )
    {
        return true;
    }

    // macOS Chrome DevTools (Alt+Meta+I/J/C)
    if m && a && !c && !s && matches!(k, KeyCode::Letter(b'I' | b'J' | b'C')) {
        return true;
    }

    // Bare Alt window menu, address bar, and browser navigation (Alt+Space, Alt+D, Alt+Left/Right/Home)
    if a && !c
        && !s
        && !m
        && matches!(
            k,
            KeyCode::Space | KeyCode::Letter(b'D') | KeyCode::Left | KeyCode::Right | KeyCode::Home
        )
    {
        return true;
    }

    // Core browser/clipboard/editing/tab-switch bare primary-modifier combos (single Ctrl or Meta)
    if ((c && !m) || (m && !c))
        && !a
        && !s
        && matches!(
            k,
            KeyCode::Letter(
                b'T' | b'N'
                    | b'R'
                    | b'L'
                    | b'C'
                    | b'V'
                    | b'X'
                    | b'A'
                    | b'Z'
                    | b'Y'
                    | b'S'
                    | b'P'
                    | b'F'
                    | b'O'
                    | b'H'
                    | b'J'
                    | b'D'
                    | b'U'
            ) | KeyCode::Digit(b'1'..=b'9')
        )
    {
        return true;
    }

    // Incognito, reopen closed tab, DevTools, clear browsing data (Ctrl/Meta+Shift+N/T/I/J/C/Delete)
    if (c || m)
        && !a
        && s
        && matches!(
            k,
            KeyCode::Letter(b'N' | b'T' | b'I' | b'J' | b'C') | KeyCode::Delete
        )
    {
        return true;
    }

    false
}

/// Parses and validates a shortcut string against syntax, key allowlist, dangerous denylist,
/// and target platform modifier policy.
pub fn parse_and_validate(
    input: &str,
    platform: HostPlatform,
) -> Result<ShortcutChord, ChordError> {
    if !input.is_ascii() {
        return Err(ChordError::InvalidShortcut);
    }

    let trimmed = input.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_SHORTCUT_LEN {
        return Err(ChordError::InvalidShortcut);
    }

    let mut parts = [""; 5];
    let mut count = 0usize;
    for part in trimmed.split('+') {
        if part.is_empty() || !part.bytes().all(|b| b.is_ascii_alphanumeric()) {
            return Err(ChordError::InvalidShortcut);
        }
        if count >= parts.len() {
            return Err(ChordError::InvalidShortcut);
        }
        parts[count] = part;
        count += 1;
    }

    // Must have at least one modifier plus one key.
    if count < 2 {
        return Err(ChordError::InvalidShortcut);
    }

    let mut mods = Modifiers::default();
    for &tok in &parts[..count - 1] {
        match parse_modifier(tok) {
            Some(ModifierToken::Ctrl) => {
                if mods.ctrl {
                    return Err(ChordError::InvalidShortcut);
                }
                mods.ctrl = true;
            }
            Some(ModifierToken::Alt) => {
                if mods.alt {
                    return Err(ChordError::InvalidShortcut);
                }
                mods.alt = true;
            }
            Some(ModifierToken::Shift) => {
                if mods.shift {
                    return Err(ChordError::InvalidShortcut);
                }
                mods.shift = true;
            }
            Some(ModifierToken::Meta) => {
                if mods.meta {
                    return Err(ChordError::InvalidShortcut);
                }
                mods.meta = true;
            }
            None => return Err(ChordError::InvalidShortcut),
        }
    }

    if !mods.has_primary() {
        return Err(ChordError::InvalidShortcut);
    }

    let key = parse_key(parts[count - 1]).ok_or(ChordError::InvalidShortcut)?;
    let chord = ShortcutChord { mods, key };

    // Security denylist takes precedence across all platforms so dangerous chords
    // consistently return BLOCKED_CHORD even when using Meta/Cmd on non-macOS hosts.
    if is_blocked_chord(&chord) {
        return Err(ChordError::BlockedChord);
    }

    if chord.mods.meta && !matches!(platform, HostPlatform::MacOs) {
        return Err(ChordError::UnsupportedModifier);
    }

    Ok(chord)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SHORTCUT_VECTORS_JSON: &str =
        include_str!("../../../tests/fixtures/shortcut-vectors.json");

    struct ValidVector {
        input: String,
        canonical: String,
        mac_only: bool,
    }

    struct FixtureVectors {
        valid: Vec<ValidVector>,
        invalid_syntax_or_key: Vec<String>,
        blocked_dangerous: Vec<String>,
    }

    struct MiniJson<'a> {
        bytes: &'a [u8],
        pos: usize,
    }

    impl<'a> MiniJson<'a> {
        fn new(s: &'a str) -> Self {
            Self {
                bytes: s.as_bytes(),
                pos: 0,
            }
        }

        fn skip_ws(&mut self) {
            while self.pos < self.bytes.len() {
                match self.bytes[self.pos] {
                    b' ' | b'\t' | b'\r' | b'\n' => self.pos += 1,
                    _ => break,
                }
            }
        }

        fn expect_byte(&mut self, expected: u8) {
            self.skip_ws();
            assert!(
                self.pos < self.bytes.len() && self.bytes[self.pos] == expected,
                "expected '{}' at byte {}",
                expected as char,
                self.pos
            );
            self.pos += 1;
        }

        fn peek(&mut self) -> Option<u8> {
            self.skip_ws();
            self.bytes.get(self.pos).copied()
        }

        fn parse_string(&mut self) -> String {
            self.expect_byte(b'"');
            let mut out = String::new();
            while self.pos < self.bytes.len() {
                let b = self.bytes[self.pos];
                self.pos += 1;
                match b {
                    b'"' => return out,
                    b'\\' => {
                        let esc = self.bytes[self.pos];
                        self.pos += 1;
                        match esc {
                            b'"' => out.push('"'),
                            b'\\' => out.push('\\'),
                            b'/' => out.push('/'),
                            b'n' => out.push('\n'),
                            b'r' => out.push('\r'),
                            b't' => out.push('\t'),
                            other => panic!("unexpected escape \\{}", other as char),
                        }
                    }
                    _ => {
                        // Rewind one byte and decode full UTF-8 char.
                        self.pos -= 1;
                        let rest = std::str::from_utf8(&self.bytes[self.pos..])
                            .expect("fixture must be valid UTF-8");
                        let ch = rest.chars().next().expect("non-empty UTF-8");
                        out.push(ch);
                        self.pos += ch.len_utf8();
                    }
                }
            }
            panic!("unterminated string in fixture");
        }

        fn parse_bool(&mut self) -> bool {
            self.skip_ws();
            if self.bytes[self.pos..].starts_with(b"true") {
                self.pos += 4;
                true
            } else if self.bytes[self.pos..].starts_with(b"false") {
                self.pos += 5;
                false
            } else {
                panic!("expected bool at byte {}", self.pos);
            }
        }

        fn parse_string_array(&mut self) -> Vec<String> {
            self.expect_byte(b'[');
            let mut items = Vec::new();
            if self.peek() == Some(b']') {
                self.pos += 1;
                return items;
            }
            loop {
                items.push(self.parse_string());
                match self.peek() {
                    Some(b',') => self.pos += 1,
                    Some(b']') => {
                        self.pos += 1;
                        break;
                    }
                    other => panic!("unexpected byte {:?} in string array", other),
                }
            }
            items
        }

        fn parse_valid_array(&mut self) -> Vec<ValidVector> {
            self.expect_byte(b'[');
            let mut items = Vec::new();
            if self.peek() == Some(b']') {
                self.pos += 1;
                return items;
            }
            loop {
                self.expect_byte(b'{');
                let mut input = None;
                let mut canonical = None;
                let mut mac_only = None;
                loop {
                    let key = self.parse_string();
                    self.expect_byte(b':');
                    match key.as_str() {
                        "input" => input = Some(self.parse_string()),
                        "canonical" => canonical = Some(self.parse_string()),
                        "macOnly" => mac_only = Some(self.parse_bool()),
                        other => panic!("unexpected key in valid vector: {other}"),
                    }
                    match self.peek() {
                        Some(b',') => self.pos += 1,
                        Some(b'}') => {
                            self.pos += 1;
                            break;
                        }
                        other => panic!("unexpected byte {:?} in valid object", other),
                    }
                }
                items.push(ValidVector {
                    input: input.expect("missing input"),
                    canonical: canonical.expect("missing canonical"),
                    mac_only: mac_only.expect("missing macOnly"),
                });
                match self.peek() {
                    Some(b',') => self.pos += 1,
                    Some(b']') => {
                        self.pos += 1;
                        break;
                    }
                    other => panic!("unexpected byte {:?} in valid array", other),
                }
            }
            items
        }

        fn parse_fixture(&mut self) -> FixtureVectors {
            self.expect_byte(b'{');
            let mut valid = None;
            let mut invalid_syntax_or_key = None;
            let mut blocked_dangerous = None;
            loop {
                let key = self.parse_string();
                self.expect_byte(b':');
                match key.as_str() {
                    "valid" => valid = Some(self.parse_valid_array()),
                    "invalidSyntaxOrKey" => {
                        invalid_syntax_or_key = Some(self.parse_string_array());
                    }
                    "blockedDangerous" => blocked_dangerous = Some(self.parse_string_array()),
                    other => panic!("unexpected top-level fixture key: {other}"),
                }
                match self.peek() {
                    Some(b',') => self.pos += 1,
                    Some(b'}') => {
                        self.pos += 1;
                        break;
                    }
                    other => panic!("unexpected byte {:?} in root object", other),
                }
            }
            self.skip_ws();
            assert_eq!(self.pos, self.bytes.len(), "trailing bytes in fixture JSON");
            FixtureVectors {
                valid: valid.expect("missing valid"),
                invalid_syntax_or_key: invalid_syntax_or_key.expect("missing invalidSyntaxOrKey"),
                blocked_dangerous: blocked_dangerous.expect("missing blockedDangerous"),
            }
        }
    }

    #[test]
    fn shared_fixture_vectors_match_100_percent() {
        let vectors = MiniJson::new(SHORTCUT_VECTORS_JSON).parse_fixture();
        assert!(
            vectors.valid.len() >= 25,
            "expected >= 25 valid vectors, got {}",
            vectors.valid.len()
        );
        assert!(
            vectors.invalid_syntax_or_key.len() >= 25,
            "expected >= 25 invalid vectors, got {}",
            vectors.invalid_syntax_or_key.len()
        );
        assert!(
            vectors.blocked_dangerous.len() >= 60,
            "expected >= 60 blocked vectors, got {}",
            vectors.blocked_dangerous.len()
        );

        let all_platforms = [
            HostPlatform::Windows,
            HostPlatform::MacOs,
            HostPlatform::Linux,
        ];

        for v in &vectors.valid {
            for platform in all_platforms {
                let res = parse_and_validate(&v.input, platform);
                if v.mac_only && !matches!(platform, HostPlatform::MacOs) {
                    assert_eq!(
                        res,
                        Err(ChordError::UnsupportedModifier),
                        "expected UNSUPPORTED_MODIFIER for macOnly '{}' on {:?}",
                        v.input,
                        platform
                    );
                } else {
                    let chord = res.unwrap_or_else(|e| {
                        panic!(
                            "expected valid chord for '{}' on {:?}, got {:?}",
                            v.input, platform, e
                        )
                    });
                    assert_eq!(
                        chord.canonical_string(),
                        v.canonical,
                        "canonical mismatch for '{}' on {:?}",
                        v.input,
                        platform
                    );
                }
            }
        }

        for raw in &vectors.invalid_syntax_or_key {
            for platform in all_platforms {
                assert_eq!(
                    parse_and_validate(raw, platform),
                    Err(ChordError::InvalidShortcut),
                    "expected INVALID_SHORTCUT for '{}' on {:?}",
                    raw,
                    platform
                );
            }
        }

        for raw in &vectors.blocked_dangerous {
            for platform in all_platforms {
                assert_eq!(
                    parse_and_validate(raw, platform),
                    Err(ChordError::BlockedChord),
                    "expected BLOCKED_CHORD for '{}' on {:?}",
                    raw,
                    platform
                );
            }
        }
    }

    #[test]
    fn rejects_alias_duplicate_modifiers_and_leading_zero_function_keys() {
        assert_eq!(
            parse_and_validate("Ctrl+Control+K", HostPlatform::Linux),
            Err(ChordError::InvalidShortcut)
        );
        assert_eq!(
            parse_and_validate("Alt+Option+K", HostPlatform::Linux),
            Err(ChordError::InvalidShortcut)
        );
        assert_eq!(
            parse_and_validate("Cmd+Meta+K", HostPlatform::MacOs),
            Err(ChordError::InvalidShortcut)
        );
        assert_eq!(
            parse_and_validate("Alt+F01", HostPlatform::Linux),
            Err(ChordError::InvalidShortcut)
        );
        assert_eq!(
            parse_and_validate("Alt+F0", HostPlatform::Linux),
            Err(ChordError::InvalidShortcut)
        );
        assert_eq!(
            parse_and_validate("Alt+F13", HostPlatform::Linux),
            Err(ChordError::InvalidShortcut)
        );
    }

    #[test]
    fn canonical_modifier_order_all_four_on_macos() {
        let chord =
            parse_and_validate("Win+Shift+Opt+Control+Insert", HostPlatform::MacOs).unwrap();
        assert_eq!(chord.canonical_string(), "Ctrl+Alt+Shift+Meta+Insert");
        assert_eq!(
            parse_and_validate("Super+Shift+K", HostPlatform::Windows),
            Err(ChordError::UnsupportedModifier)
        );
    }

    #[test]
    fn blocks_macos_alt_meta_quit_and_close_combos() {
        let all_platforms = [
            HostPlatform::Windows,
            HostPlatform::MacOs,
            HostPlatform::Linux,
        ];
        for raw in [
            "Alt+Meta+Q",
            "Alt+Shift+Meta+Q",
            "Alt+Meta+W",
            "Alt+Shift+Meta+W",
            "Ctrl+Alt+Meta+Q",
        ] {
            for platform in all_platforms {
                assert_eq!(
                    parse_and_validate(raw, platform),
                    Err(ChordError::BlockedChord),
                    "expected BLOCKED_CHORD for '{raw}' on {platform:?}"
                );
            }
        }
    }
}
