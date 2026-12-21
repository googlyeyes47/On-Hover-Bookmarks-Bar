// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

use std::ffi::{c_char, c_void, CStr};
use std::mem;
use std::ptr;

use crate::chord::{HostPlatform, KeyCode, ShortcutChord};
use crate::platform::{is_chromium_bundle_id, DispatchError, DisplayServer, HostStatus};

const CG_HID_EVENT_TAP: u32 = 0;

const CG_EVENT_FLAG_MASK_SHIFT: u64 = 0x0002_0000;
const CG_EVENT_FLAG_MASK_CONTROL: u64 = 0x0004_0000;
const CG_EVENT_FLAG_MASK_ALTERNATE: u64 = 0x0008_0000;
const CG_EVENT_FLAG_MASK_COMMAND: u64 = 0x0010_0000;

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> u8;
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventCreateKeyboardEvent(
        source: *const c_void,
        virtual_key: u16,
        key_down: bool,
    ) -> *mut c_void;
    fn CGEventSetFlags(event: *mut c_void, flags: u64);
    fn CGEventPost(tap: u32, event: *mut c_void);
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFRelease(cf: *const c_void);
}

#[link(name = "AppKit", kind = "framework")]
extern "C" {}

#[link(name = "Foundation", kind = "framework")]
extern "C" {}

#[link(name = "objc")]
extern "C" {
    fn objc_getClass(name: *const c_char) -> *mut c_void;
    fn sel_registerName(str: *const c_char) -> *mut c_void;
    fn objc_msgSend();
    fn objc_autoreleasePoolPush() -> *mut c_void;
    fn objc_autoreleasePoolPop(pool: *mut c_void);
}

struct AutoreleasePoolGuard(*mut c_void);

impl AutoreleasePoolGuard {
    fn new() -> Self {
        // SAFETY: Paired with `objc_autoreleasePoolPop` on drop.
        Self(unsafe { objc_autoreleasePoolPush() })
    }
}

impl Drop for AutoreleasePoolGuard {
    fn drop(&mut self) {
        // SAFETY: Pops the autorelease pool pushed in `new()`.
        unsafe {
            objc_autoreleasePoolPop(self.0);
        }
    }
}

struct CfGuard(*mut c_void);

impl Drop for CfGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: Releases a retained CoreFoundation / CoreGraphics object once.
            unsafe {
                CFRelease(self.0.cast_const());
            }
        }
    }
}

#[inline]
unsafe fn msg_send_id(receiver: *mut c_void, sel: *mut c_void) -> *mut c_void {
    let f = mem::transmute::<*const (), unsafe extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void>(
        objc_msgSend as *const (),
    );
    f(receiver, sel)
}

#[inline]
unsafe fn msg_send_cstr(receiver: *mut c_void, sel: *mut c_void) -> *const c_char {
    let f =
        mem::transmute::<*const (), unsafe extern "C" fn(*mut c_void, *mut c_void) -> *const c_char>(
            objc_msgSend as *const (),
        );
    f(receiver, sel)
}

fn is_chromium_frontmost() -> bool {
    let _pool = AutoreleasePoolGuard::new();

    // SAFETY: Standard AppKit `NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier.UTF8String`
    // invoked with exact non-variadic `objc_msgSend` function pointer casts and null checks at each hop.
    unsafe {
        let ns_workspace_cls = objc_getClass(c"NSWorkspace".as_ptr());
        if ns_workspace_cls.is_null() {
            return false;
        }
        let shared_sel = sel_registerName(c"sharedWorkspace".as_ptr());
        let workspace = msg_send_id(ns_workspace_cls, shared_sel);
        if workspace.is_null() {
            return false;
        }

        let frontmost_sel = sel_registerName(c"frontmostApplication".as_ptr());
        let frontmost = msg_send_id(workspace, frontmost_sel);
        if frontmost.is_null() {
            return false;
        }

        let bundle_sel = sel_registerName(c"bundleIdentifier".as_ptr());
        let bundle_nsstr = msg_send_id(frontmost, bundle_sel);
        if bundle_nsstr.is_null() {
            return false;
        }

        let utf8_sel = sel_registerName(c"UTF8String".as_ptr());
        let cstr_ptr = msg_send_cstr(bundle_nsstr, utf8_sel);
        if cstr_ptr.is_null() {
            return false;
        }

        match CStr::from_ptr(cstr_ptr).to_str() {
            Ok(bundle_id) => is_chromium_bundle_id(bundle_id),
            Err(_) => false,
        }
    }
}

fn cg_keycode(key: KeyCode) -> Option<u16> {
    let code = match key {
        KeyCode::Letter(b'A') => 0x00,
        KeyCode::Letter(b'S') => 0x01,
        KeyCode::Letter(b'D') => 0x02,
        KeyCode::Letter(b'F') => 0x03,
        KeyCode::Letter(b'H') => 0x04,
        KeyCode::Letter(b'G') => 0x05,
        KeyCode::Letter(b'Z') => 0x06,
        KeyCode::Letter(b'X') => 0x07,
        KeyCode::Letter(b'C') => 0x08,
        KeyCode::Letter(b'V') => 0x09,
        KeyCode::Letter(b'B') => 0x0B,
        KeyCode::Letter(b'Q') => 0x0C,
        KeyCode::Letter(b'W') => 0x0D,
        KeyCode::Letter(b'E') => 0x0E,
        KeyCode::Letter(b'R') => 0x0F,
        KeyCode::Letter(b'Y') => 0x10,
        KeyCode::Letter(b'T') => 0x11,
        KeyCode::Letter(b'O') => 0x1F,
        KeyCode::Letter(b'U') => 0x20,
        KeyCode::Letter(b'I') => 0x22,
        KeyCode::Letter(b'P') => 0x23,
        KeyCode::Letter(b'L') => 0x25,
        KeyCode::Letter(b'J') => 0x26,
        KeyCode::Letter(b'K') => 0x28,
        KeyCode::Letter(b'N') => 0x2D,
        KeyCode::Letter(b'M') => 0x2E,
        KeyCode::Letter(_) => return None,
        KeyCode::Digit(b'1') => 0x12,
        KeyCode::Digit(b'2') => 0x13,
        KeyCode::Digit(b'3') => 0x14,
        KeyCode::Digit(b'4') => 0x15,
        KeyCode::Digit(b'6') => 0x16,
        KeyCode::Digit(b'5') => 0x17,
        KeyCode::Digit(b'9') => 0x19,
        KeyCode::Digit(b'7') => 0x1A,
        KeyCode::Digit(b'8') => 0x1C,
        KeyCode::Digit(b'0') => 0x1D,
        KeyCode::Digit(_) => return None,
        KeyCode::Comma => 0x2B,
        KeyCode::Slash => 0x2C,
        KeyCode::Period => 0x2F,
        KeyCode::Space => 0x31,
        KeyCode::Function(1) => 0x7A,
        KeyCode::Function(2) => 0x78,
        KeyCode::Function(3) => 0x63,
        KeyCode::Function(4) => 0x76,
        KeyCode::Function(5) => 0x60,
        KeyCode::Function(6) => 0x61,
        KeyCode::Function(7) => 0x62,
        KeyCode::Function(8) => 0x64,
        KeyCode::Function(9) => 0x65,
        KeyCode::Function(10) => 0x6D,
        KeyCode::Function(11) => 0x67,
        KeyCode::Function(12) => 0x6F,
        KeyCode::Function(_) => return None,
        KeyCode::Insert => 0x72,
        KeyCode::Home => 0x73,
        KeyCode::PageUp => 0x74,
        KeyCode::Delete => 0x75,
        KeyCode::End => 0x77,
        KeyCode::PageDown => 0x79,
        KeyCode::Left => 0x7B,
        KeyCode::Right => 0x7C,
        KeyCode::Down => 0x7D,
        KeyCode::Up => 0x7E,
    };
    Some(code)
}

fn is_accessibility_trusted() -> bool {
    // SAFETY: Standard ApplicationServices query with no pointer arguments.
    unsafe { AXIsProcessTrusted() != 0 }
}

pub fn status() -> HostStatus {
    HostStatus {
        platform: HostPlatform::MacOs,
        display_server: DisplayServer::Cocoa,
        accessibility_granted: is_accessibility_trusted(),
    }
}

pub fn dispatch(chord: &ShortcutChord) -> Result<(), DispatchError> {
    if !is_accessibility_trusted() {
        return Err(DispatchError::AccessibilityDenied);
    }
    if !is_chromium_frontmost() {
        return Err(DispatchError::BrowserNotFocused);
    }

    let keycode = cg_keycode(chord.key).ok_or(DispatchError::DispatchFailed)?;
    let mut flags: u64 = 0;
    if chord.mods.ctrl {
        flags |= CG_EVENT_FLAG_MASK_CONTROL;
    }
    if chord.mods.alt {
        flags |= CG_EVENT_FLAG_MASK_ALTERNATE;
    }
    if chord.mods.shift {
        flags |= CG_EVENT_FLAG_MASK_SHIFT;
    }
    if chord.mods.meta {
        flags |= CG_EVENT_FLAG_MASK_COMMAND;
    }

    // SAFETY: CoreGraphics keyboard event creation, flag assignment, posting, and RAII `CFRelease`.
    unsafe {
        let key_down = CGEventCreateKeyboardEvent(ptr::null(), keycode, true);
        if key_down.is_null() {
            return Err(DispatchError::DispatchFailed);
        }
        let _down_guard = CfGuard(key_down);
        CGEventSetFlags(key_down, flags);

        let key_up = CGEventCreateKeyboardEvent(ptr::null(), keycode, false);
        if key_up.is_null() {
            return Err(DispatchError::DispatchFailed);
        }
        let _up_guard = CfGuard(key_up);
        CGEventSetFlags(key_up, flags);

        CGEventPost(CG_HID_EVENT_TAP, key_down);
        CGEventPost(CG_HID_EVENT_TAP, key_up);
    }

    Ok(())
}
