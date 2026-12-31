// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

use std::io::Write;
use std::process::{Command, Stdio};

const BIN_PATH: &str = env!("CARGO_BIN_EXE_hoverbar-bridge");

fn frame(payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(4 + payload.len());
    out.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    out.extend_from_slice(payload);
    out
}

fn decode_frames(bytes: &[u8]) -> Vec<String> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while pos < bytes.len() {
        assert!(
            pos + 4 <= bytes.len(),
            "truncated frame header at offset {pos}"
        );
        let len = u32::from_le_bytes(bytes[pos..pos + 4].try_into().unwrap()) as usize;
        pos += 4;
        assert!(
            pos + len <= bytes.len(),
            "truncated frame payload (len={len}) at offset {pos}"
        );
        let text = std::str::from_utf8(&bytes[pos..pos + len])
            .expect("UTF-8 response JSON")
            .to_string();
        pos += len;
        out.push(text);
    }
    out
}

fn run_bridge(stdin_bytes: &[u8], envs: &[(&str, Option<&str>)]) -> (i32, Vec<u8>) {
    let mut cmd = Command::new(BIN_PATH);
    // Simulate Chrome passing an extension origin argument to verify argv is ignored cleanly.
    cmd.arg("chrome-extension://abcdefghijklmnopabcdefghijklmnop/")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    for &(key, val) in envs {
        match val {
            Some(v) => {
                cmd.env(key, v);
            }
            None => {
                cmd.env_remove(key);
            }
        }
    }

    let mut child = cmd.spawn().expect("spawn hoverbar-bridge");
    {
        let mut stdin = child.stdin.take().expect("piped stdin");
        stdin.write_all(stdin_bytes).expect("write stdin");
    }
    let output = child.wait_with_output().expect("wait hoverbar-bridge");
    assert!(
        output.stderr.is_empty(),
        "unexpected stderr output: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    (output.status.code().unwrap_or(-1), output.stdout)
}

#[test]
fn e2e_ping_returns_valid_six_key_framed_json() {
    let (code, stdout) = run_bridge(&frame(br#"{"op":"ping"}"#), &[]);
    assert_eq!(code, 0);
    let frames = decode_frames(&stdout);
    assert_eq!(frames.len(), 1);
    let json = &frames[0];
    let ver = env!("CARGO_PKG_VERSION");
    assert!(json.contains(r#""ok":true"#), "got {json}");
    assert!(json.contains(&format!(r#""version":"{ver}""#)), "got {json}");
    assert!(json.contains(r#""platform":"#), "got {json}");
    assert!(json.contains(r#""displayServer":"#), "got {json}");
    assert!(json.contains(r#""accessibilityGranted":"#), "got {json}");
    assert!(json.contains(r#""errorCode":null"#), "got {json}");
}

#[test]
fn e2e_blocked_and_invalid_chords() {
    let mut input = Vec::new();
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Alt+F4"}"#,
    ));
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Ctrl+W"}"#,
    ));
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Ctrl+Alt+Delete"}"#,
    ));
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Shift+A"}"#,
    ));
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Ctrl+Enter"}"#,
    ));

    let (code, stdout) = run_bridge(&input, &[]);
    assert_eq!(code, 0);
    let frames = decode_frames(&stdout);
    assert_eq!(frames.len(), 5);
    assert!(frames[0].contains(r#""errorCode":"BLOCKED_CHORD""#));
    assert!(frames[1].contains(r#""errorCode":"BLOCKED_CHORD""#));
    assert!(frames[2].contains(r#""errorCode":"BLOCKED_CHORD""#));
    assert!(frames[3].contains(r#""errorCode":"INVALID_SHORTCUT""#));
    assert!(frames[4].contains(r#""errorCode":"INVALID_SHORTCUT""#));
}

#[cfg(target_os = "linux")]
#[test]
fn e2e_linux_wayland_env_reports_wayland_unsupported() {
    let mut input = Vec::new();
    input.extend_from_slice(&frame(br#"{"op":"ping"}"#));
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Alt+Shift+K"}"#,
    ));

    let (code, stdout) = run_bridge(
        &input,
        &[
            ("XDG_SESSION_TYPE", Some("wayland")),
            ("WAYLAND_DISPLAY", Some("wayland-0")),
            ("DISPLAY", None),
        ],
    );
    assert_eq!(code, 0);
    let frames = decode_frames(&stdout);
    assert_eq!(frames.len(), 2);
    let ver = env!("CARGO_PKG_VERSION");
    assert_eq!(
        frames[0],
        format!(
            r#"{{"ok":true,"version":"{ver}","platform":"linux","displayServer":"wayland","accessibilityGranted":true,"errorCode":null}}"#
        )
    );
    assert_eq!(
        frames[1],
        format!(
            r#"{{"ok":false,"version":"{ver}","platform":"linux","displayServer":"wayland","accessibilityGranted":true,"errorCode":"WAYLAND_UNSUPPORTED"}}"#
        )
    );
}

#[cfg(target_os = "linux")]
#[test]
fn e2e_linux_headless_env_reports_display_unavailable() {
    let mut input = Vec::new();
    input.extend_from_slice(&frame(br#"{"op":"ping"}"#));
    input.extend_from_slice(&frame(
        br#"{"op":"trigger_shortcut","shortcut":"Alt+Shift+K"}"#,
    ));

    let (code, stdout) = run_bridge(
        &input,
        &[
            ("XDG_SESSION_TYPE", None),
            ("WAYLAND_DISPLAY", None),
            ("DISPLAY", None),
        ],
    );
    assert_eq!(code, 0);
    let frames = decode_frames(&stdout);
    assert_eq!(frames.len(), 2);
    let ver = env!("CARGO_PKG_VERSION");
    assert_eq!(
        frames[0],
        format!(
            r#"{{"ok":true,"version":"{ver}","platform":"linux","displayServer":"headless","accessibilityGranted":true,"errorCode":null}}"#
        )
    );
    assert_eq!(
        frames[1],
        format!(
            r#"{{"ok":false,"version":"{ver}","platform":"linux","displayServer":"headless","accessibilityGranted":true,"errorCode":"DISPLAY_UNAVAILABLE"}}"#
        )
    );
}

#[test]
fn e2e_oversized_and_zero_length_headers_exit_cleanly_with_message_too_large() {
    for bad_len in [4097u32, 0u32, u32::MAX] {
        let (code, stdout) = run_bridge(&bad_len.to_le_bytes(), &[]);
        assert_eq!(code, 0, "expected exit 0 for bad_len={bad_len}");
        let frames = decode_frames(&stdout);
        assert_eq!(frames.len(), 1);
        assert!(frames[0].contains(r#""ok":false"#));
        assert!(frames[0].contains(r#""errorCode":"MESSAGE_TOO_LARGE""#));
    }
}

#[test]
fn e2e_zero_byte_eof_exits_zero_with_empty_stdout() {
    let (code, stdout) = run_bridge(&[], &[]);
    assert_eq!(code, 0);
    assert!(stdout.is_empty());
}

#[test]
fn e2e_malformed_json_returns_malformed_request() {
    let (code, stdout) = run_bridge(&frame(br#"{"op":"ping","unknown":"x"}"#), &[]);
    assert_eq!(code, 0);
    let frames = decode_frames(&stdout);
    assert_eq!(frames.len(), 1);
    assert!(frames[0].contains(r#""ok":false"#));
    assert!(frames[0].contains(r#""errorCode":"MALFORMED_REQUEST""#));
}

#[cfg(not(target_os = "windows"))]
#[test]
fn e2e_open_extension_popup_returns_ui_automation_unsupported_on_non_windows() {
    let (code, stdout) = run_bridge(
        &frame(br#"{"op":"open_extension_popup","extensionName":"uBlock Origin","shortName":"uBO"}"#),
        &[],
    );
    assert_eq!(code, 0);
    let frames = decode_frames(&stdout);
    assert_eq!(frames.len(), 1);
    assert!(frames[0].contains(r#""ok":false"#));
    assert!(frames[0].contains(r#""errorCode":"UI_AUTOMATION_UNSUPPORTED""#));
}
