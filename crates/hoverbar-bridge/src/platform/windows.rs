// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

use std::ffi::c_void;
use std::mem;

use crate::chord::{HostPlatform, KeyCode, ShortcutChord};
use crate::platform::{is_chromium_exe_name, DispatchError, DisplayServer, HostStatus};

type Handle = *mut c_void;
type Hwnd = *mut c_void;

const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const INPUT_KEYBOARD: u32 = 1;
const KEYEVENTF_EXTENDEDKEY: u32 = 0x0001;
const KEYEVENTF_KEYUP: u32 = 0x0002;

const VK_SHIFT: u16 = 0x10;
const VK_CONTROL: u16 = 0x11;
const VK_MENU: u16 = 0x12;

#[allow(dead_code)]
#[repr(C)]
#[derive(Copy, Clone)]
struct MouseInput {
    dx: i32,
    dy: i32,
    mouse_data: u32,
    dw_flags: u32,
    time: u32,
    dw_extra_info: usize,
}

#[repr(C)]
#[derive(Copy, Clone)]
struct KeybdInput {
    w_vk: u16,
    w_scan: u16,
    dw_flags: u32,
    time: u32,
    dw_extra_info: usize,
}

#[allow(dead_code)]
#[repr(C)]
#[derive(Copy, Clone)]
struct HardwareInput {
    u_msg: u32,
    w_param_l: u16,
    w_param_h: u16,
}

#[allow(dead_code)]
#[repr(C)]
#[derive(Copy, Clone)]
union InputUnion {
    mi: MouseInput,
    ki: KeybdInput,
    hi: HardwareInput,
}

#[repr(C)]
#[derive(Copy, Clone)]
struct Input {
    input_type: u32,
    union: InputUnion,
}

// Compile-time ABI assertions matching Win32 `sizeof(INPUT)` exactly.
#[cfg(target_pointer_width = "64")]
const _: () = assert!(mem::size_of::<Input>() == 40);
#[cfg(target_pointer_width = "32")]
const _: () = assert!(mem::size_of::<Input>() == 28);

#[link(name = "user32")]
extern "system" {
    fn GetForegroundWindow() -> Hwnd;
    fn GetWindowThreadProcessId(hwnd: Hwnd, lpdw_process_id: *mut u32) -> u32;
    fn SendInput(c_inputs: u32, p_inputs: *const Input, cb_size: i32) -> u32;
}

#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> Handle;
    fn QueryFullProcessImageNameW(
        h_process: Handle,
        dw_flags: u32,
        lp_exe_name: *mut u16,
        lpdw_size: *mut u32,
    ) -> i32;
    fn CloseHandle(h_object: Handle) -> i32;
}

struct HandleGuard(Handle);

impl Drop for HandleGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: Handle was returned by `OpenProcess` and is closed once.
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

fn keyboard_input(vk: u16, flags: u32) -> Input {
    Input {
        input_type: INPUT_KEYBOARD,
        union: InputUnion {
            ki: KeybdInput {
                w_vk: vk,
                w_scan: 0,
                dw_flags: flags,
                time: 0,
                dw_extra_info: 0,
            },
        },
    }
}

fn vk_for_key(key: KeyCode) -> (u16, bool) {
    match key {
        KeyCode::Letter(b) => (u16::from(b), false),
        KeyCode::Digit(b) => (u16::from(b), false),
        KeyCode::Function(n) => (0x70 + u16::from(n.saturating_sub(1)), false),
        KeyCode::Comma => (0xBC, false),
        KeyCode::Period => (0xBE, false),
        KeyCode::Slash => (0xBF, false),
        KeyCode::Space => (0x20, false),
        KeyCode::PageUp => (0x21, true),
        KeyCode::PageDown => (0x22, true),
        KeyCode::End => (0x23, true),
        KeyCode::Home => (0x24, true),
        KeyCode::Left => (0x25, true),
        KeyCode::Up => (0x26, true),
        KeyCode::Right => (0x27, true),
        KeyCode::Down => (0x28, true),
        KeyCode::Insert => (0x2D, true),
        KeyCode::Delete => (0x2E, true),
    }
}

fn is_chromium_foreground() -> bool {
    // SAFETY: Win32 call with no pointer arguments.
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.is_null() {
        return false;
    }

    let mut pid: u32 = 0;
    // SAFETY: `hwnd` is non-null and `&mut pid` is a valid aligned out-pointer.
    unsafe {
        GetWindowThreadProcessId(hwnd, &mut pid);
    }
    if pid == 0 {
        return false;
    }

    // SAFETY: Standard Win32 query handle open; closed by `HandleGuard`.
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if handle.is_null() {
        return false;
    }
    let _guard = HandleGuard(handle);

    let mut buf = [0u16; 1024];
    let mut len: u32 = buf.len() as u32;
    // SAFETY: `buf` has capacity `len` u16 units and `handle` is valid.
    let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len) };
    if ok == 0 || len == 0 || (len as usize) > buf.len() {
        return false;
    }

    let path = String::from_utf16_lossy(&buf[..len as usize]);
    is_chromium_exe_name(&path)
}

pub fn status() -> HostStatus {
    HostStatus {
        platform: HostPlatform::Windows,
        display_server: DisplayServer::Win32,
        accessibility_granted: true,
    }
}

pub fn dispatch(chord: &ShortcutChord) -> Result<(), DispatchError> {
    if !is_chromium_foreground() {
        return Err(DispatchError::BrowserNotFocused);
    }

    let mut mods = [0u16; 3];
    let mut mod_count = 0usize;
    if chord.mods.ctrl {
        mods[mod_count] = VK_CONTROL;
        mod_count += 1;
    }
    if chord.mods.alt {
        mods[mod_count] = VK_MENU;
        mod_count += 1;
    }
    if chord.mods.shift {
        mods[mod_count] = VK_SHIFT;
        mod_count += 1;
    }

    let (key_vk, is_extended) = vk_for_key(chord.key);
    let ext_flag = if is_extended {
        KEYEVENTF_EXTENDEDKEY
    } else {
        0
    };

    let mut inputs = [keyboard_input(0, 0); 8];
    let mut count = 0usize;

    for &mvk in &mods[..mod_count] {
        inputs[count] = keyboard_input(mvk, 0);
        count += 1;
    }
    inputs[count] = keyboard_input(key_vk, ext_flag);
    count += 1;
    inputs[count] = keyboard_input(key_vk, ext_flag | KEYEVENTF_KEYUP);
    count += 1;
    for &mvk in mods[..mod_count].iter().rev() {
        inputs[count] = keyboard_input(mvk, KEYEVENTF_KEYUP);
        count += 1;
    }

    // SAFETY: `inputs[..count]` is an initialized contiguous `Input` array of `count` elements.
    let sent = unsafe { SendInput(count as u32, inputs.as_ptr(), mem::size_of::<Input>() as i32) };
    if sent == count as u32 {
        Ok(())
    } else {
        Err(DispatchError::DispatchFailed)
    }
}
