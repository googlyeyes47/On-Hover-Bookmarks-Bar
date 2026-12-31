// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

#![forbid(unsafe_code)]

use std::io::{self, Read, Write};
use std::time::{Duration, Instant};

use crate::chord::parse_and_validate;
use crate::platform::{HostStatus, ShortcutDispatcher};

/// Chrome Native Messaging host identifier registered in browser manifests.
pub const HOST_NAME: &str = "com.hoverbar.bridge";

/// Host binary / protocol version string.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Hard upper bound for a single incoming Native Messaging request payload (4 KiB).
pub const MAX_REQUEST_BYTES: usize = 4096;

/// Minimum inter-trigger cooldown enforced inside a single host session.
pub const MIN_TRIGGER_INTERVAL: Duration = Duration::from_millis(150);

/// Maximum character length accepted for an extension display name in UI Automation requests.
pub const MAX_EXTENSION_NAME_CHARS: usize = 128;

/// Parsed Native Messaging request operation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Request {
    Ping,
    TriggerShortcut {
        shortcut: String,
    },
    OpenExtensionPopup {
        extension_name: String,
        short_name: Option<String>,
    },
}

/// Errors produced while decoding a request frame.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProtocolError {
    MessageTooLarge,
    MalformedRequest,
}

impl ProtocolError {
    #[inline]
    pub const fn error_code(self) -> &'static str {
        match self {
            Self::MessageTooLarge => "MESSAGE_TOO_LARGE",
            Self::MalformedRequest => "MALFORMED_REQUEST",
        }
    }
}

/// Wire response payload containing all 6 canonical protocol fields.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Response {
    pub ok: bool,
    pub version: &'static str,
    pub status: HostStatus,
    pub error_code: Option<&'static str>,
}

impl Response {
    pub const fn ok(status: HostStatus) -> Self {
        Self {
            ok: true,
            version: VERSION,
            status,
            error_code: None,
        }
    }

    pub const fn error(status: HostStatus, error_code: &'static str) -> Self {
        Self {
            ok: false,
            version: VERSION,
            status,
            error_code: Some(error_code),
        }
    }

    /// Serializes the response as compact JSON containing all 6 required keys.
    pub fn to_json(&self) -> String {
        let mut out = String::with_capacity(160);
        out.push_str("{\"ok\":");
        out.push_str(if self.ok { "true" } else { "false" });
        out.push_str(",\"version\":");
        write_json_str(&mut out, self.version);
        out.push_str(",\"platform\":");
        write_json_str(&mut out, self.status.platform.as_str());
        out.push_str(",\"displayServer\":");
        write_json_str(&mut out, self.status.display_server.as_str());
        out.push_str(",\"accessibilityGranted\":");
        out.push_str(if self.status.accessibility_granted {
            "true"
        } else {
            "false"
        });
        out.push_str(",\"errorCode\":");
        match self.error_code {
            Some(code) => write_json_str(&mut out, code),
            None => out.push_str("null"),
        }
        out.push('}');
        out
    }
}

fn write_json_str(out: &mut String, s: &str) {
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                use std::fmt::Write as _;
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

/// Writes a 4-byte little-endian length-prefixed JSON frame and flushes the stream.
pub fn write_frame<W: Write>(writer: &mut W, payload: &[u8]) -> io::Result<()> {
    let len = u32::try_from(payload.len())
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "response frame too large"))?;
    writer.write_all(&len.to_le_bytes())?;
    writer.write_all(payload)?;
    writer.flush()
}

/// Writes a framed [`Response`] to `writer`, ignoring broken-pipe disconnects cleanly.
fn write_response<W: Write>(writer: &mut W, resp: &Response) -> io::Result<bool> {
    let json = resp.to_json();
    match write_frame(writer, json.as_bytes()) {
        Ok(()) => Ok(true),
        Err(err) if err.kind() == io::ErrorKind::BrokenPipe => Ok(false),
        Err(err) => Err(err),
    }
}

enum FrameHeader {
    Eof,
    Truncated,
    Length(usize),
}

fn read_frame_header<R: Read>(reader: &mut R) -> io::Result<FrameHeader> {
    let mut header = [0u8; 4];
    let mut read_total = 0usize;
    while read_total < 4 {
        match reader.read(&mut header[read_total..]) {
            Ok(0) => {
                if read_total == 0 {
                    return Ok(FrameHeader::Eof);
                }
                return Ok(FrameHeader::Truncated);
            }
            Ok(n) => read_total += n,
            Err(err) if err.kind() == io::ErrorKind::Interrupted => continue,
            Err(err) => return Err(err),
        }
    }
    Ok(FrameHeader::Length(u32::from_le_bytes(header) as usize))
}

fn validate_extension_label(raw: String) -> Result<String, ProtocolError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(ProtocolError::MalformedRequest);
    }
    let mut count = 0usize;
    for ch in trimmed.chars() {
        if ch.is_control() {
            return Err(ProtocolError::MalformedRequest);
        }
        count += 1;
        if count > MAX_EXTENSION_NAME_CHARS {
            return Err(ProtocolError::MalformedRequest);
        }
    }
    Ok(trimmed.to_string())
}

/// Strictly parses a flat JSON object request without external crates.
///
/// Accepts only:
/// - `{"op":"ping"}`
/// - `{"op":"trigger_shortcut","shortcut":"..."}`
/// - `{"op":"open_extension_popup","extensionName":"...","shortName":"..."}` (`shortName` optional)
///
/// Rejects invalid UTF-8, nested objects/arrays, non-string values, duplicate keys,
/// unknown fields, trailing commas, unescaped control characters, and trailing garbage.
pub fn parse_request(bytes: &[u8]) -> Result<Request, ProtocolError> {
    if bytes.is_empty() || bytes.len() > MAX_REQUEST_BYTES {
        return Err(ProtocolError::MessageTooLarge);
    }

    let text = std::str::from_utf8(bytes).map_err(|_| ProtocolError::MalformedRequest)?;
    let mut parser = FlatJsonParser::new(text);

    parser.expect_byte(b'{')?;
    parser.skip_ws();
    if parser.peek() == Some(b'}') {
        return Err(ProtocolError::MalformedRequest);
    }

    let mut op: Option<String> = None;
    let mut shortcut: Option<String> = None;
    let mut extension_name: Option<String> = None;
    let mut short_name: Option<String> = None;

    loop {
        let key = parser.parse_string()?;
        parser.expect_byte(b':')?;
        let val = parser.parse_string()?;

        match key.as_str() {
            "op" => {
                if op.is_some() {
                    return Err(ProtocolError::MalformedRequest);
                }
                op = Some(val);
            }
            "shortcut" => {
                if shortcut.is_some() {
                    return Err(ProtocolError::MalformedRequest);
                }
                shortcut = Some(val);
            }
            "extensionName" => {
                if extension_name.is_some() {
                    return Err(ProtocolError::MalformedRequest);
                }
                extension_name = Some(val);
            }
            "shortName" => {
                if short_name.is_some() {
                    return Err(ProtocolError::MalformedRequest);
                }
                short_name = Some(val);
            }
            _ => return Err(ProtocolError::MalformedRequest),
        }

        parser.skip_ws();
        match parser.peek() {
            Some(b',') => {
                parser.pos += 1;
                // Disallow trailing comma before `}`.
                parser.skip_ws();
                if parser.peek() == Some(b'}') {
                    return Err(ProtocolError::MalformedRequest);
                }
            }
            Some(b'}') => {
                parser.pos += 1;
                break;
            }
            _ => return Err(ProtocolError::MalformedRequest),
        }
    }

    parser.skip_ws();
    if parser.pos != parser.bytes.len() {
        return Err(ProtocolError::MalformedRequest);
    }

    match op.as_deref() {
        Some("ping") => {
            if shortcut.is_some() || extension_name.is_some() || short_name.is_some() {
                return Err(ProtocolError::MalformedRequest);
            }
            Ok(Request::Ping)
        }
        Some("trigger_shortcut") => {
            if extension_name.is_some() || short_name.is_some() {
                return Err(ProtocolError::MalformedRequest);
            }
            match shortcut {
                Some(sc) => Ok(Request::TriggerShortcut { shortcut: sc }),
                None => Err(ProtocolError::MalformedRequest),
            }
        }
        Some("open_extension_popup") => {
            if shortcut.is_some() {
                return Err(ProtocolError::MalformedRequest);
            }
            let valid_name = match extension_name {
                Some(raw) => validate_extension_label(raw)?,
                None => return Err(ProtocolError::MalformedRequest),
            };
            let valid_short = match short_name {
                Some(raw) => Some(validate_extension_label(raw)?),
                None => None,
            };
            Ok(Request::OpenExtensionPopup {
                extension_name: valid_name,
                short_name: valid_short,
            })
        }
        _ => Err(ProtocolError::MalformedRequest),
    }
}

struct FlatJsonParser<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> FlatJsonParser<'a> {
    fn new(input: &'a str) -> Self {
        Self {
            bytes: input.as_bytes(),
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

    fn peek(&self) -> Option<u8> {
        self.bytes.get(self.pos).copied()
    }

    fn expect_byte(&mut self, expected: u8) -> Result<(), ProtocolError> {
        self.skip_ws();
        if self.peek() == Some(expected) {
            self.pos += 1;
            Ok(())
        } else {
            Err(ProtocolError::MalformedRequest)
        }
    }

    fn parse_hex4(&mut self) -> Result<u16, ProtocolError> {
        if self.pos + 4 > self.bytes.len() {
            return Err(ProtocolError::MalformedRequest);
        }
        let mut val: u16 = 0;
        for _ in 0..4 {
            let b = self.bytes[self.pos];
            self.pos += 1;
            let digit = match b {
                b'0'..=b'9' => u16::from(b - b'0'),
                b'a'..=b'f' => u16::from(b - b'a' + 10),
                b'A'..=b'F' => u16::from(b - b'A' + 10),
                _ => return Err(ProtocolError::MalformedRequest),
            };
            val = (val << 4) | digit;
        }
        Ok(val)
    }

    fn parse_string(&mut self) -> Result<String, ProtocolError> {
        self.expect_byte(b'"')?;
        let mut out = String::new();
        while self.pos < self.bytes.len() {
            let b = self.bytes[self.pos];
            if b == b'"' {
                self.pos += 1;
                return Ok(out);
            }
            if b < 0x20 {
                return Err(ProtocolError::MalformedRequest);
            }
            if b == b'\\' {
                self.pos += 1;
                let esc = *self
                    .bytes
                    .get(self.pos)
                    .ok_or(ProtocolError::MalformedRequest)?;
                self.pos += 1;
                match esc {
                    b'"' => out.push('"'),
                    b'\\' => out.push('\\'),
                    b'/' => out.push('/'),
                    b'b' => out.push('\u{0008}'),
                    b'f' => out.push('\u{000C}'),
                    b'n' => out.push('\n'),
                    b'r' => out.push('\r'),
                    b't' => out.push('\t'),
                    b'u' => {
                        let code = self.parse_hex4()?;
                        if (0xD800..=0xDBFF).contains(&code) {
                            // High surrogate must be followed by `\uXXXX` low surrogate.
                            if self.pos + 2 > self.bytes.len()
                                || self.bytes[self.pos] != b'\\'
                                || self.bytes[self.pos + 1] != b'u'
                            {
                                return Err(ProtocolError::MalformedRequest);
                            }
                            self.pos += 2;
                            let low = self.parse_hex4()?;
                            if !(0xDC00..=0xDFFF).contains(&low) {
                                return Err(ProtocolError::MalformedRequest);
                            }
                            let combined = 0x10000
                                + ((u32::from(code) - 0xD800) << 10)
                                + (u32::from(low) - 0xDC00);
                            let ch = char::from_u32(combined)
                                .ok_or(ProtocolError::MalformedRequest)?;
                            out.push(ch);
                        } else if (0xDC00..=0xDFFF).contains(&code) {
                            // Lone low surrogate is invalid JSON Unicode.
                            return Err(ProtocolError::MalformedRequest);
                        } else {
                            let ch = char::from_u32(u32::from(code))
                                .ok_or(ProtocolError::MalformedRequest)?;
                            out.push(ch);
                        }
                    }
                    _ => return Err(ProtocolError::MalformedRequest),
                }
            } else {
                let rest = std::str::from_utf8(&self.bytes[self.pos..])
                    .map_err(|_| ProtocolError::MalformedRequest)?;
                let ch = rest.chars().next().ok_or(ProtocolError::MalformedRequest)?;
                out.push(ch);
                self.pos += ch.len_utf8();
            }
        }
        Err(ProtocolError::MalformedRequest)
    }
}

/// Runs the Chrome Native Messaging request/response framing loop until clean EOF or fatal framing error.
pub fn run_loop<R: Read, W: Write, D: ShortcutDispatcher>(
    reader: R,
    writer: W,
    dispatcher: &mut D,
) -> io::Result<()> {
    run_loop_with_interval(reader, writer, dispatcher, MIN_TRIGGER_INTERVAL)
}

/// Runs the framing loop with a configurable minimum inter-trigger cooldown interval.
pub fn run_loop_with_interval<R: Read, W: Write, D: ShortcutDispatcher>(
    mut reader: R,
    mut writer: W,
    dispatcher: &mut D,
    min_trigger_interval: Duration,
) -> io::Result<()> {
    let mut last_trigger: Option<Instant> = None;

    loop {
        let len = match read_frame_header(&mut reader)? {
            FrameHeader::Eof => return Ok(()),
            FrameHeader::Truncated => {
                let status = dispatcher.status();
                let _ = write_response(&mut writer, &Response::error(status, "MALFORMED_REQUEST"))?;
                return Ok(());
            }
            FrameHeader::Length(n) => n,
        };

        // Never allocate `len` bytes if `len == 0 || len > MAX_REQUEST_BYTES`.
        if len == 0 || len > MAX_REQUEST_BYTES {
            let status = dispatcher.status();
            let _ = write_response(&mut writer, &Response::error(status, "MESSAGE_TOO_LARGE"))?;
            return Ok(());
        }

        let mut buf = vec![0u8; len];
        if let Err(err) = reader.read_exact(&mut buf) {
            if err.kind() == io::ErrorKind::UnexpectedEof {
                let status = dispatcher.status();
                let _ = write_response(&mut writer, &Response::error(status, "MALFORMED_REQUEST"))?;
                return Ok(());
            }
            return Err(err);
        }

        let status = dispatcher.status();
        let response = match parse_request(&buf) {
            Err(err) => Response::error(status, err.error_code()),
            Ok(Request::Ping) => Response::ok(status),
            Ok(Request::TriggerShortcut { shortcut }) => {
                match parse_and_validate(&shortcut, status.platform) {
                    Err(chord_err) => Response::error(status, chord_err.error_code()),
                    Ok(chord) => {
                        let now = Instant::now();
                        let rate_limited = last_trigger.is_some_and(|prev| {
                            now.saturating_duration_since(prev) < min_trigger_interval
                        });
                        if rate_limited {
                            Response::error(status, "RATE_LIMITED")
                        } else {
                            last_trigger = Some(now);
                            match dispatcher.dispatch(&chord) {
                                Ok(()) => Response::ok(status),
                                Err(dispatch_err) => {
                                    Response::error(status, dispatch_err.error_code())
                                }
                            }
                        }
                    }
                }
            }
            Ok(Request::OpenExtensionPopup {
                extension_name,
                short_name,
            }) => {
                let now = Instant::now();
                let rate_limited = last_trigger.is_some_and(|prev| {
                    now.saturating_duration_since(prev) < min_trigger_interval
                });
                if rate_limited {
                    Response::error(status, "RATE_LIMITED")
                } else {
                    last_trigger = Some(now);
                    match dispatcher.open_extension_popup(&extension_name, short_name.as_deref()) {
                        Ok(()) => Response::ok(status),
                        Err(dispatch_err) => Response::error(status, dispatch_err.error_code()),
                    }
                }
            }
        };

        if !write_response(&mut writer, &response)? {
            return Ok(());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chord::HostPlatform;
    use crate::platform::DisplayServer;

    #[test]
    fn parses_valid_requests() {
        assert_eq!(parse_request(br#"{"op":"ping"}"#), Ok(Request::Ping));
        assert_eq!(
            parse_request(br#" { "op" : "ping" } "#),
            Ok(Request::Ping)
        );
        assert_eq!(
            parse_request(br#"{"op":"trigger_shortcut","shortcut":"Alt+Shift+K"}"#),
            Ok(Request::TriggerShortcut {
                shortcut: "Alt+Shift+K".to_string()
            })
        );
        assert_eq!(
            parse_request(br#"{"shortcut":"Ctrl+Shift+L","op":"trigger_shortcut"}"#),
            Ok(Request::TriggerShortcut {
                shortcut: "Ctrl+Shift+L".to_string()
            })
        );
        assert_eq!(
            parse_request(br#"{"op":"trigger_shortcut","shortcut":"Alt\u002BShift\u002BK"}"#),
            Ok(Request::TriggerShortcut {
                shortcut: "Alt+Shift+K".to_string()
            })
        );
        assert_eq!(
            parse_request(br#"{"op":"open_extension_popup","extensionName":"uBlock Origin"}"#),
            Ok(Request::OpenExtensionPopup {
                extension_name: "uBlock Origin".to_string(),
                short_name: None,
            })
        );
        assert_eq!(
            parse_request(
                br#"{"op":"open_extension_popup","extensionName":"Bitwarden Password Manager","shortName":"Bitwarden"}"#
            ),
            Ok(Request::OpenExtensionPopup {
                extension_name: "Bitwarden Password Manager".to_string(),
                short_name: Some("Bitwarden".to_string()),
            })
        );
    }

    #[test]
    fn rejects_malformed_and_strict_schema_violations() {
        let too_long_name = format!(
            r#"{{"op":"open_extension_popup","extensionName":"{}"}}"#,
            "a".repeat(MAX_EXTENSION_NAME_CHARS + 1)
        );
        let bad_inputs: &[&[u8]] = &[
            b"{}",
            b"[]",
            b"null",
            b"\"ping\"",
            b"{\"op\":\"ping\",}",
            b"{\"op\":\"ping\"} trailing",
            b"{\"op\":\"ping\",\"op\":\"ping\"}",
            b"{\"op\":\"ping\",\"shortcut\":\"Alt+Shift+K\"}",
            b"{\"op\":\"ping\",\"extensionName\":\"uBlock Origin\"}",
            b"{\"op\":\"trigger_shortcut\"}",
            b"{\"op\":\"trigger_shortcut\",\"shortcut\":\"Alt+K\",\"shortcut\":\"Alt+J\"}",
            b"{\"op\":\"trigger_shortcut\",\"shortcut\":\"Alt+K\",\"extensionName\":\"uBlock\"}",
            b"{\"op\":\"trigger_shortcut\",\"shortcut\":\"Alt+K\",\"extra\":\"x\"}",
            b"{\"op\":\"open_extension_popup\"}",
            b"{\"op\":\"open_extension_popup\",\"extensionName\":\"   \"}",
            b"{\"op\":\"open_extension_popup\",\"extensionName\":\"uBlock\",\"shortName\":\"  \"}",
            b"{\"op\":\"open_extension_popup\",\"extensionName\":\"uBlock\",\"shortcut\":\"Alt+K\"}",
            b"{\"op\":\"open_extension_popup\",\"extensionName\":\"uBlock\\nEvil\"}",
            too_long_name.as_bytes(),
            b"{\"op\":\"unknown\"}",
            b"{\"op\":{\"nested\":true}}",
            b"{\"op\":[\"ping\"]}",
            b"{\"op\":123}",
            b"{\"op\":true}",
            b"{\"op\":null}",
            b"{\"op\":\"pi\x01ng\"}",
            b"{\"op\":\"\\x41\"}",
            b"{\"op\":\"\\uD800\"}",
            b"{\"op\":\"\\uDC00\"}",
            b"\xff\xfe",
        ];

        for &raw in bad_inputs {
            assert_eq!(
                parse_request(raw),
                Err(ProtocolError::MalformedRequest),
                "expected MalformedRequest for {:?}",
                raw
            );
        }
    }

    #[test]
    fn response_emits_all_six_keys() {
        let ok = Response::ok(HostStatus {
            platform: HostPlatform::Linux,
            display_server: DisplayServer::X11,
            accessibility_granted: true,
        });
        let ver = env!("CARGO_PKG_VERSION");
        assert_eq!(
            ok.to_json(),
            format!(
                r#"{{"ok":true,"version":"{}","platform":"linux","displayServer":"x11","accessibilityGranted":true,"errorCode":null}}"#,
                ver
            )
        );

        let err = Response::error(
            HostStatus {
                platform: HostPlatform::MacOs,
                display_server: DisplayServer::Cocoa,
                accessibility_granted: false,
            },
            "ACCESSIBILITY_DENIED",
        );
        assert_eq!(
            err.to_json(),
            format!(
                r#"{{"ok":false,"version":"{}","platform":"macos","displayServer":"cocoa","accessibilityGranted":false,"errorCode":"ACCESSIBILITY_DENIED"}}"#,
                ver
            )
        );
    }
}
