// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

//! Zero-dependency Rust Native Messaging Host for Hover Bar (`com.hoverbar.bridge`).

pub mod chord;
pub mod platform;
pub mod protocol;

pub use chord::{ChordError, HostPlatform, KeyCode, Modifiers, ShortcutChord};
pub use platform::{DispatchError, DisplayServer, HostStatus, NativeDispatcher, ShortcutDispatcher};
pub use protocol::{
    Request, Response, HOST_NAME, MAX_REQUEST_BYTES, MIN_TRIGGER_INTERVAL, VERSION,
};
