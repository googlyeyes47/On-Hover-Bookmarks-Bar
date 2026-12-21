// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

#![forbid(unsafe_code)]

use std::io;

use hoverbar_bridge::platform::NativeDispatcher;
use hoverbar_bridge::protocol::run_loop;

fn main() {
    // Chrome/Chromium passes the caller extension origin (and HWND on Windows) via argv.
    // Deliberately ignore all CLI arguments — no debug/CLI backdoors exist in this binary.
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut dispatcher = NativeDispatcher::new();
    let _ = run_loop(stdin.lock(), stdout.lock(), &mut dispatcher);
}
