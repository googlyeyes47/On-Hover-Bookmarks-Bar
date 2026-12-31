// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

use std::io::Cursor;
use std::thread;
use std::time::Duration;

use hoverbar_bridge::chord::{HostPlatform, ShortcutChord};
use hoverbar_bridge::platform::{DispatchError, DisplayServer, HostStatus, ShortcutDispatcher};
use hoverbar_bridge::protocol::{run_loop, MIN_TRIGGER_INTERVAL};

struct MockDispatcher {
    status: HostStatus,
    next_error: Option<DispatchError>,
    dispatched: Vec<String>,
}

impl MockDispatcher {
    fn new(platform: HostPlatform, display_server: DisplayServer, accessibility: bool) -> Self {
        Self {
            status: HostStatus {
                platform,
                display_server,
                accessibility_granted: accessibility,
            },
            next_error: None,
            dispatched: Vec::new(),
        }
    }
}

impl ShortcutDispatcher for MockDispatcher {
    fn status(&self) -> HostStatus {
        self.status
    }

    fn dispatch(&mut self, chord: &ShortcutChord) -> Result<(), DispatchError> {
        if let Some(err) = self.next_error {
            return Err(err);
        }
        self.dispatched.push(chord.canonical_string());
        Ok(())
    }
}

fn frame(payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(4 + payload.len());
    out.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    out.extend_from_slice(payload);
    out
}

fn decode_all_frames(bytes: &[u8]) -> Vec<String> {
    let mut frames = Vec::new();
    let mut pos = 0usize;
    while pos < bytes.len() {
        assert!(pos + 4 <= bytes.len(), "truncated response header");
        let len = u32::from_le_bytes(bytes[pos..pos + 4].try_into().unwrap()) as usize;
        pos += 4;
        assert!(pos + len <= bytes.len(), "truncated response payload");
        let text = std::str::from_utf8(&bytes[pos..pos + len])
            .expect("response must be valid UTF-8")
            .to_string();
        pos += len;
        frames.push(text);
    }
    frames
}

#[test]
fn ping_and_valid_trigger_dispatch_and_rate_limit() {
    let mut input = Vec::new();
    input.extend_from_slice(&frame(br#"{"op":"ping"}"#));
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Opt+Shift+J"}"#,
    ));
    // Immediate second trigger in the same session must hit 150ms cooldown.
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Ctrl+Shift+K"}"#,
    ));
    // Ping during cooldown must still succeed.
    input.extend_from_slice(&frame(br#"{"op":"ping"}"#));

    let mut output = Vec::new();
    let mut mock = MockDispatcher::new(HostPlatform::Linux, DisplayServer::X11, true);
    run_loop(Cursor::new(input), &mut output, &mut mock).expect("run_loop ok");

    let responses = decode_all_frames(&output);
    assert_eq!(responses.len(), 4);
    let ver = env!("CARGO_PKG_VERSION");
    let ok_json = format!(
        r#"{{"ok":true,"version":"{ver}","platform":"linux","displayServer":"x11","accessibilityGranted":true,"errorCode":null}}"#
    );
    assert_eq!(responses[0], ok_json);
    assert_eq!(responses[1], ok_json);
    assert_eq!(
        responses[2],
        format!(
            r#"{{"ok":false,"version":"{ver}","platform":"linux","displayServer":"x11","accessibilityGranted":true,"errorCode":"RATE_LIMITED"}}"#
        )
    );
    assert_eq!(responses[3], ok_json);
    assert_eq!(mock.dispatched, vec!["Alt+Shift+J".to_string()]);
}

#[test]
fn rate_limit_recovers_after_cooldown_window() {
    struct SlowReader {
        chunks: Vec<(Duration, Vec<u8>)>,
        idx: usize,
        offset: usize,
    }

    impl std::io::Read for SlowReader {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            if self.idx >= self.chunks.len() {
                return Ok(0);
            }
            if self.offset == 0 && !self.chunks[self.idx].0.is_zero() {
                thread::sleep(self.chunks[self.idx].0);
            }
            let data = &self.chunks[self.idx].1;
            let remaining = &data[self.offset..];
            let n = remaining.len().min(buf.len());
            buf[..n].copy_from_slice(&remaining[..n]);
            self.offset += n;
            if self.offset >= data.len() {
                self.idx += 1;
                self.offset = 0;
            }
            Ok(n)
        }
    }

    let reader = SlowReader {
        chunks: vec![
            (
                Duration::ZERO,
                frame(br#"{"op":"trigger_shortcut","shortcut":"Alt+Shift+K"}"#),
            ),
            (
                MIN_TRIGGER_INTERVAL + Duration::from_millis(20),
                frame(br#"{"op":"trigger_shortcut","shortcut":"Ctrl+Shift+L"}"#),
            ),
        ],
        idx: 0,
        offset: 0,
    };

    let mut output = Vec::new();
    let mut mock = MockDispatcher::new(HostPlatform::Windows, DisplayServer::Win32, true);
    run_loop(reader, &mut output, &mut mock).expect("run_loop ok");

    let responses = decode_all_frames(&output);
    assert_eq!(responses.len(), 2);
    assert!(responses[0].contains(r#""ok":true"#));
    assert!(responses[1].contains(r#""ok":true"#));
    assert_eq!(
        mock.dispatched,
        vec!["Alt+Shift+K".to_string(), "Ctrl+Shift+L".to_string()]
    );
}

#[test]
fn meta_modifier_allowed_on_macos_rejected_on_windows_and_linux() {
    let req = frame(br#"{"op":"trigger_shortcut","shortcut":"Cmd+Shift+K"}"#);

    let mut mac_out = Vec::new();
    let mut mac_mock = MockDispatcher::new(HostPlatform::MacOs, DisplayServer::Cocoa, true);
    run_loop(Cursor::new(req.clone()), &mut mac_out, &mut mac_mock).unwrap();
    let mac_resps = decode_all_frames(&mac_out);
    assert_eq!(mac_resps.len(), 1);
    assert!(mac_resps[0].contains(r#""ok":true"#));
    assert_eq!(mac_mock.dispatched, vec!["Shift+Meta+K".to_string()]);

    for (platform, ds) in [
        (HostPlatform::Windows, DisplayServer::Win32),
        (HostPlatform::Linux, DisplayServer::X11),
    ] {
        let mut out = Vec::new();
        let mut mock = MockDispatcher::new(platform, ds, true);
        run_loop(Cursor::new(req.clone()), &mut out, &mut mock).unwrap();
        let resps = decode_all_frames(&out);
        assert_eq!(resps.len(), 1);
        assert!(resps[0].contains(r#""errorCode":"UNSUPPORTED_MODIFIER""#));
        assert!(mock.dispatched.is_empty());
    }
}

#[test]
fn oversized_and_zero_length_headers_emit_message_too_large_without_allocating() {
    for bad_len in [0u32, 4097u32, u32::MAX] {
        let header = bad_len.to_le_bytes().to_vec();
        let mut output = Vec::new();
        let mut mock = MockDispatcher::new(HostPlatform::Linux, DisplayServer::X11, true);
        run_loop(Cursor::new(header), &mut output, &mut mock).expect("clean exit");
        let resps = decode_all_frames(&output);
        assert_eq!(resps.len(), 1);
        assert!(resps[0].contains(r#""ok":false"#));
        assert!(resps[0].contains(r#""errorCode":"MESSAGE_TOO_LARGE""#));
        assert!(mock.dispatched.is_empty());
    }
}

#[test]
fn clean_eof_and_truncated_frames() {
    let mut output = Vec::new();
    let mut mock = MockDispatcher::new(HostPlatform::Linux, DisplayServer::X11, true);
    run_loop(Cursor::new(Vec::<u8>::new()), &mut output, &mut mock).expect("clean eof");
    assert!(output.is_empty());

    // Truncated 2-byte header
    let mut trunc_out = Vec::new();
    run_loop(Cursor::new(vec![0x0d, 0x00]), &mut trunc_out, &mut mock).expect("clean truncated");
    let resps = decode_all_frames(&trunc_out);
    assert_eq!(resps.len(), 1);
    assert!(resps[0].contains(r#""errorCode":"MALFORMED_REQUEST""#));

    // Header claims 20 bytes, body only has 3 bytes
    let mut body_trunc_in = 20u32.to_le_bytes().to_vec();
    body_trunc_in.extend_from_slice(b"{} ");
    let mut body_trunc_out = Vec::new();
    run_loop(Cursor::new(body_trunc_in), &mut body_trunc_out, &mut mock).expect("clean body trunc");
    let resps2 = decode_all_frames(&body_trunc_out);
    assert_eq!(resps2.len(), 1);
    assert!(resps2[0].contains(r#""errorCode":"MALFORMED_REQUEST""#));
}

#[test]
fn all_dispatch_errors_map_to_expected_wire_codes() {
    let cases = [
        (DispatchError::WaylandUnsupported, "WAYLAND_UNSUPPORTED"),
        (DispatchError::DisplayUnavailable, "DISPLAY_UNAVAILABLE"),
        (DispatchError::AccessibilityDenied, "ACCESSIBILITY_DENIED"),
        (DispatchError::BrowserNotFocused, "BROWSER_NOT_FOCUSED"),
        (DispatchError::DispatchFailed, "DISPATCH_FAILED"),
        (
            DispatchError::UiAutomationUnsupported,
            "UI_AUTOMATION_UNSUPPORTED",
        ),
        (DispatchError::ExtensionNotFound, "EXTENSION_NOT_FOUND"),
    ];

    for (err, expected_code) in cases {
        let mut mock = MockDispatcher::new(HostPlatform::MacOs, DisplayServer::Cocoa, false);
        mock.next_error = Some(err);
        let mut output = Vec::new();
        let input = frame(br#"{"op":"trigger_shortcut","shortcut":"Alt+Shift+K"}"#);
        run_loop(Cursor::new(input), &mut output, &mut mock).expect("run_loop ok");
        let resps = decode_all_frames(&output);
        assert_eq!(resps.len(), 1);
        assert!(
            resps[0].contains(&format!(r#""errorCode":"{expected_code}""#)),
            "expected {expected_code}, got {}",
            resps[0]
        );
    }
}

#[test]
fn open_extension_popup_dispatches_and_shares_rate_limit() {
    struct PopupMock {
        status: HostStatus,
        calls: Vec<(String, Option<String>)>,
        next_error: Option<DispatchError>,
    }

    impl ShortcutDispatcher for PopupMock {
        fn status(&self) -> HostStatus {
            self.status
        }
        fn dispatch(&mut self, _chord: &ShortcutChord) -> Result<(), DispatchError> {
            Ok(())
        }
        fn open_extension_popup(
            &mut self,
            extension_name: &str,
            short_name: Option<&str>,
        ) -> Result<(), DispatchError> {
            if let Some(err) = self.next_error {
                return Err(err);
            }
            self.calls
                .push((extension_name.to_string(), short_name.map(str::to_string)));
            Ok(())
        }
    }

    let mut input = Vec::new();
    input.extend_from_slice(&frame(
        br#"{"op":"open_extension_popup","extensionName":"uBlock Origin","shortName":"uBO"}"#,
    ));
    // Immediate second popup request must share the 150ms cooldown.
    input.extend_from_slice(&frame(
        br#"{"op":"open_extension_popup","extensionName":"Bitwarden"}"#,
    ));

    let mut output = Vec::new();
    let mut mock = PopupMock {
        status: HostStatus {
            platform: HostPlatform::Windows,
            display_server: DisplayServer::Win32,
            accessibility_granted: true,
        },
        calls: Vec::new(),
        next_error: None,
    };
    run_loop(Cursor::new(input), &mut output, &mut mock).expect("run_loop ok");
    let resps = decode_all_frames(&output);
    assert_eq!(resps.len(), 2);
    assert!(resps[0].contains(r#""ok":true"#));
    assert!(resps[1].contains(r#""errorCode":"RATE_LIMITED""#));
    assert_eq!(
        mock.calls,
        vec![("uBlock Origin".to_string(), Some("uBO".to_string()))]
    );

    // Error propagation check (EXTENSION_NOT_FOUND).
    let mut err_mock = PopupMock {
        status: mock.status,
        calls: Vec::new(),
        next_error: Some(DispatchError::ExtensionNotFound),
    };
    let mut err_out = Vec::new();
    run_loop(
        Cursor::new(frame(
            br#"{"op":"open_extension_popup","extensionName":"Missing Ext"}"#,
        )),
        &mut err_out,
        &mut err_mock,
    )
    .expect("run_loop ok");
    let err_resps = decode_all_frames(&err_out);
    assert_eq!(err_resps.len(), 1);
    assert!(err_resps[0].contains(r#""errorCode":"EXTENSION_NOT_FOUND""#));
}
