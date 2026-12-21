// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

use crate::chord::{HostPlatform, ShortcutChord};

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

/// Display server / windowing backend reported in Native Messaging responses.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DisplayServer {
    Win32,
    Cocoa,
    X11,
    Wayland,
    Headless,
}

impl DisplayServer {
    #[inline]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Win32 => "win32",
            Self::Cocoa => "cocoa",
            Self::X11 => "x11",
            Self::Wayland => "wayland",
            Self::Headless => "headless",
        }
    }
}

/// Snapshot of runtime host capabilities reported on every protocol response.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HostStatus {
    pub platform: HostPlatform,
    pub display_server: DisplayServer,
    pub accessibility_granted: bool,
}

/// Platform-level dispatch errors mapped to protocol `errorCode` strings.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DispatchError {
    WaylandUnsupported,
    DisplayUnavailable,
    AccessibilityDenied,
    BrowserNotFocused,
    DispatchFailed,
}

impl DispatchError {
    #[inline]
    pub const fn error_code(self) -> &'static str {
        match self {
            Self::WaylandUnsupported => "WAYLAND_UNSUPPORTED",
            Self::DisplayUnavailable => "DISPLAY_UNAVAILABLE",
            Self::AccessibilityDenied => "ACCESSIBILITY_DENIED",
            Self::BrowserNotFocused => "BROWSER_NOT_FOCUSED",
            Self::DispatchFailed => "DISPATCH_FAILED",
        }
    }
}

/// Trait abstracting OS status queries and synthetic shortcut dispatch for testability.
pub trait ShortcutDispatcher {
    fn status(&self) -> HostStatus;
    fn dispatch(&mut self, chord: &ShortcutChord) -> Result<(), DispatchError>;
}

/// Production OS-native shortcut dispatcher.
#[derive(Debug, Default)]
pub struct NativeDispatcher {
    #[cfg(target_os = "linux")]
    linux: linux::LinuxDispatcher,
}

impl NativeDispatcher {
    pub const fn new() -> Self {
        Self {
            #[cfg(target_os = "linux")]
            linux: linux::LinuxDispatcher::new(),
        }
    }
}

impl ShortcutDispatcher for NativeDispatcher {
    fn status(&self) -> HostStatus {
        #[cfg(target_os = "windows")]
        {
            windows::status()
        }
        #[cfg(target_os = "macos")]
        {
            macos::status()
        }
        #[cfg(target_os = "linux")]
        {
            self.linux.status()
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
        {
            HostStatus {
                platform: HostPlatform::Linux,
                display_server: DisplayServer::Headless,
                accessibility_granted: true,
            }
        }
    }

    fn dispatch(&mut self, chord: &ShortcutChord) -> Result<(), DispatchError> {
        #[cfg(target_os = "windows")]
        {
            windows::dispatch(chord)
        }
        #[cfg(target_os = "macos")]
        {
            macos::dispatch(chord)
        }
        #[cfg(target_os = "linux")]
        {
            self.linux.dispatch(chord)
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
        {
            let _ = chord;
            Err(DispatchError::DisplayUnavailable)
        }
    }
}

/// Determines the Linux display server from environment variables.
///
/// Wayland takes precedence over `DISPLAY` (XWayland) because global XTest injection
/// cannot reliably target native Wayland Chromium surfaces and violates Wayland isolation.
pub fn detect_linux_display_server_from_env(
    xdg_session_type: Option<&str>,
    wayland_display: Option<&str>,
    display: Option<&str>,
) -> DisplayServer {
    if let Some(session) = xdg_session_type {
        if session.trim().eq_ignore_ascii_case("wayland") {
            return DisplayServer::Wayland;
        }
    }
    if let Some(wd) = wayland_display {
        if !wd.trim().is_empty() {
            return DisplayServer::Wayland;
        }
    }
    if let Some(d) = display {
        if !d.trim().is_empty() {
            return DisplayServer::X11;
        }
    }
    DisplayServer::Headless
}

/// Checks whether a raw X11 `WM_CLASS` property (NUL-delimited `instance\0class\0`) belongs
/// to an allowlisted Chromium-family browser.
pub fn is_chromium_wm_class(wm_class_bytes: &[u8]) -> bool {
    const ALLOWLIST: &[&str] = &[
        "google-chrome",
        "google-chrome-beta",
        "google-chrome-unstable",
        "google-chrome-canary",
        "chrome",
        "chromium",
        "chromium-browser",
        "brave-browser",
        "brave-browser-beta",
        "brave-browser-nightly",
        "brave",
        "microsoft-edge",
        "microsoft-edge-beta",
        "microsoft-edge-dev",
        "msedge",
        "vivaldi-stable",
        "vivaldi-snapshot",
        "vivaldi",
        "opera",
        "thorium-browser",
        "ungoogled-chromium",
    ];

    for part in wm_class_bytes.split(|&b| b == 0) {
        if part.is_empty() {
            continue;
        }
        if let Ok(token) = std::str::from_utf8(part) {
            if ALLOWLIST.iter().any(|&allowed| token.eq_ignore_ascii_case(allowed)) {
                return true;
            }
        }
    }
    false
}

/// Checks whether a Windows process full image path or executable name belongs to
/// an allowlisted Chromium-family browser.
pub fn is_chromium_exe_name(image_path: &str) -> bool {
    const ALLOWLIST: &[&str] = &[
        "chrome.exe",
        "chromium.exe",
        "msedge.exe",
        "brave.exe",
        "vivaldi.exe",
        "opera.exe",
        "thorium.exe",
    ];

    let basename = image_path
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(image_path);
    ALLOWLIST
        .iter()
        .any(|&allowed| basename.eq_ignore_ascii_case(allowed))
}

/// Checks whether a macOS bundle identifier belongs to an allowlisted Chromium-family browser.
pub fn is_chromium_bundle_id(bundle_id: &str) -> bool {
    const ALLOWLIST: &[&str] = &[
        "com.google.Chrome",
        "com.google.Chrome.beta",
        "com.google.Chrome.canary",
        "com.google.Chrome.dev",
        "org.chromium.Chromium",
        "com.brave.Browser",
        "com.brave.Browser.beta",
        "com.brave.Browser.nightly",
        "com.microsoft.edgemac",
        "com.microsoft.edgemac.Beta",
        "com.microsoft.edgemac.Dev",
        "com.microsoft.edgemac.Canary",
        "com.vivaldi.Vivaldi",
        "com.vivaldi.Vivaldi.snapshot",
        "com.operasoftware.Opera",
    ];

    ALLOWLIST.contains(&bundle_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::Path;

    fn visit_rs_files(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
        for entry in fs::read_dir(dir).expect("read src dir") {
            let entry = entry.expect("dir entry");
            let path = entry.path();
            if path.is_dir() {
                visit_rs_files(&path, out);
            } else if path.extension().and_then(|s| s.to_str()) == Some("rs") {
                out.push(path);
            }
        }
    }

    #[test]
    fn zero_process_command_anywhere_in_src() {
        let src_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut files = Vec::new();
        visit_rs_files(&src_dir, &mut files);
        assert!(
            files.len() >= 6,
            "expected at least 6 source files under src/, found {}",
            files.len()
        );

        let forbidden_a = concat!("std::", "process::", "Command");
        let forbidden_b = concat!("process::", "Command");

        for file in files {
            let contents = fs::read_to_string(&file).expect("read source file");
            assert!(
                !contents.contains(forbidden_a) && !contents.contains(forbidden_b),
                "forbidden shell/process execution token found in {}",
                file.display()
            );
        }
    }

    #[test]
    fn linux_display_server_detection() {
        assert_eq!(
            detect_linux_display_server_from_env(Some("wayland"), None, Some(":0")),
            DisplayServer::Wayland
        );
        assert_eq!(
            detect_linux_display_server_from_env(Some("Wayland"), Some("wayland-0"), Some(":0")),
            DisplayServer::Wayland
        );
        assert_eq!(
            detect_linux_display_server_from_env(None, Some("wayland-0"), Some(":0")),
            DisplayServer::Wayland
        );
        assert_eq!(
            detect_linux_display_server_from_env(Some("x11"), None, Some(":0")),
            DisplayServer::X11
        );
        assert_eq!(
            detect_linux_display_server_from_env(Some("x11"), Some(""), Some(":99")),
            DisplayServer::X11
        );
        assert_eq!(
            detect_linux_display_server_from_env(None, None, None),
            DisplayServer::Headless
        );
        assert_eq!(
            detect_linux_display_server_from_env(Some("tty"), Some(""), Some("")),
            DisplayServer::Headless
        );
    }

    #[test]
    fn chromium_allowlists_reject_spoofing() {
        assert!(is_chromium_wm_class(b"google-chrome\0Google-chrome\0"));
        assert!(is_chromium_wm_class(b"brave-browser\0Brave-browser\0"));
        assert!(is_chromium_wm_class(b"vivaldi-stable\0Vivaldi-stable\0"));
        assert!(!is_chromium_wm_class(b"gnome-terminal\0Gnome-terminal\0"));
        assert!(!is_chromium_wm_class(b"evil-google-chrome\0Evil\0"));
        assert!(!is_chromium_wm_class(b""));

        assert!(is_chromium_exe_name(
            r"C:\Program Files\Google\Chrome\Application\chrome.exe"
        ));
        assert!(is_chromium_exe_name(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"));
        assert!(is_chromium_exe_name("BRAVE.EXE"));
        assert!(!is_chromium_exe_name(r"C:\Windows\System32\cmd.exe"));
        assert!(!is_chromium_exe_name(r"C:\tmp\chrome.exe.evil"));

        assert!(is_chromium_bundle_id("com.google.Chrome"));
        assert!(is_chromium_bundle_id("com.brave.Browser"));
        assert!(is_chromium_bundle_id("com.microsoft.edgemac"));
        assert!(!is_chromium_bundle_id("com.apple.Terminal"));
        assert!(!is_chromium_bundle_id("com.evil.Chrome"));
    }
}
