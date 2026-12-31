// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

use std::env;
use std::ffi::{c_char, c_int, c_long, c_uchar, c_uint, c_ulong, c_void, CStr};
use std::mem;
use std::ptr;
use std::slice;

use crate::chord::{HostPlatform, KeyCode, ShortcutChord};
use crate::platform::{
    detect_linux_display_server_from_env, is_chromium_wm_class, DispatchError, DisplayServer,
    HostStatus,
};

const RTLD_LAZY: c_int = 1;
const RTLD_LOCAL: c_int = 0;

const X11_SUCCESS: c_int = 0;
const XA_WINDOW: c_ulong = 33;
const XA_WM_CLASS: c_ulong = 67;
const ANY_PROPERTY_TYPE: c_ulong = 0;

const XK_SHIFT_L: c_ulong = 0xffe1;
const XK_CONTROL_L: c_ulong = 0xffe3;
const XK_ALT_L: c_ulong = 0xffe9;

extern "C" {
    fn dlopen(filename: *const c_char, flags: c_int) -> *mut c_void;
    fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
    fn dlclose(handle: *mut c_void) -> c_int;
}

type XOpenDisplayFn = unsafe extern "C" fn(*const c_char) -> *mut c_void;
type XCloseDisplayFn = unsafe extern "C" fn(*mut c_void) -> c_int;
type XDefaultRootWindowFn = unsafe extern "C" fn(*mut c_void) -> c_ulong;
type XInternAtomFn = unsafe extern "C" fn(*mut c_void, *const c_char, c_int) -> c_ulong;
type XGetWindowPropertyFn = unsafe extern "C" fn(
    *mut c_void,
    c_ulong,
    c_ulong,
    c_long,
    c_long,
    c_int,
    c_ulong,
    *mut c_ulong,
    *mut c_int,
    *mut c_ulong,
    *mut c_ulong,
    *mut *mut c_uchar,
) -> c_int;
type XFreeFn = unsafe extern "C" fn(*mut c_void) -> c_int;
type XKeysymToKeycodeFn = unsafe extern "C" fn(*mut c_void, c_ulong) -> u8;
type XSyncFn = unsafe extern "C" fn(*mut c_void, c_int) -> c_int;
type XErrorHandlerFn = unsafe extern "C" fn(*mut c_void, *mut c_void) -> c_int;
type XSetErrorHandlerFn =
    unsafe extern "C" fn(Option<XErrorHandlerFn>) -> Option<XErrorHandlerFn>;
type XTestQueryExtensionFn =
    unsafe extern "C" fn(*mut c_void, *mut c_int, *mut c_int, *mut c_int, *mut c_int) -> c_int;
type XTestFakeKeyEventFn = unsafe extern "C" fn(*mut c_void, c_uint, c_int, c_ulong) -> c_int;

unsafe extern "C" fn ignore_x11_error(_display: *mut c_void, _event: *mut c_void) -> c_int {
    0
}

struct DynLib {
    handle: *mut c_void,
}

impl DynLib {
    fn open(name: &CStr) -> Option<Self> {
        // SAFETY: `name` is a valid NUL-terminated C string; `dlopen` returns null on failure.
        let handle = unsafe { dlopen(name.as_ptr(), RTLD_LAZY | RTLD_LOCAL) };
        if handle.is_null() {
            None
        } else {
            Some(Self { handle })
        }
    }

    unsafe fn symbol<T: Copy>(&self, name: &CStr) -> Option<T> {
        debug_assert_eq!(mem::size_of::<T>(), mem::size_of::<*mut c_void>());
        let sym = dlsym(self.handle, name.as_ptr());
        if sym.is_null() {
            None
        } else {
            // SAFETY: Caller guarantees `T` is the exact `extern "C"` function pointer type for `name`.
            Some(mem::transmute_copy::<*mut c_void, T>(&sym))
        }
    }
}

impl Drop for DynLib {
    fn drop(&mut self) {
        if !self.handle.is_null() {
            // SAFETY: `self.handle` was returned by a successful `dlopen` call and is closed once.
            unsafe {
                dlclose(self.handle);
            }
            self.handle = ptr::null_mut();
        }
    }
}

struct X11Fns {
    close_display: XCloseDisplayFn,
    default_root_window: XDefaultRootWindowFn,
    intern_atom: XInternAtomFn,
    get_window_property: XGetWindowPropertyFn,
    xfree: XFreeFn,
    keysym_to_keycode: XKeysymToKeycodeFn,
    sync: XSyncFn,
    set_error_handler: XSetErrorHandlerFn,
    xtest_query_extension: XTestQueryExtensionFn,
    xtest_fake_key_event: XTestFakeKeyEventFn,
}

struct XMemGuard {
    ptr: *mut c_void,
    xfree: XFreeFn,
}

impl Drop for XMemGuard {
    fn drop(&mut self) {
        if !self.ptr.is_null() {
            // SAFETY: `self.ptr` was allocated by `XGetWindowProperty` and is freed once via `XFree`.
            unsafe {
                (self.xfree)(self.ptr);
            }
        }
    }
}

/// RAII session holding an X11 `Display*` and the dynamically loaded `libX11` + `libXtst` handles.
///
/// Field declaration order guarantees `Drop::drop` closes `display` and restores the previous X11
/// error handler before `_libxtst` and `_libx11` are unloaded.
struct X11Session {
    display: *mut c_void,
    fns: X11Fns,
    prev_error_handler: Option<XErrorHandlerFn>,
    _libxtst: DynLib,
    _libx11: DynLib,
}

impl X11Session {
    fn open() -> Result<Self, DispatchError> {
        let libx11 = DynLib::open(c"libX11.so.6").ok_or(DispatchError::DisplayUnavailable)?;
        let libxtst = DynLib::open(c"libXtst.so.6").ok_or(DispatchError::DisplayUnavailable)?;

        // SAFETY: All symbol names and signatures match libX11.so.6 and libXtst.so.6 C ABIs.
        let (open_display, fns) = unsafe {
            let open_display: XOpenDisplayFn = libx11
                .symbol(c"XOpenDisplay")
                .ok_or(DispatchError::DisplayUnavailable)?;
            let fns = X11Fns {
                close_display: libx11
                    .symbol(c"XCloseDisplay")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                default_root_window: libx11
                    .symbol(c"XDefaultRootWindow")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                intern_atom: libx11
                    .symbol(c"XInternAtom")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                get_window_property: libx11
                    .symbol(c"XGetWindowProperty")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                xfree: libx11
                    .symbol(c"XFree")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                keysym_to_keycode: libx11
                    .symbol(c"XKeysymToKeycode")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                sync: libx11
                    .symbol(c"XSync")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                set_error_handler: libx11
                    .symbol(c"XSetErrorHandler")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                xtest_query_extension: libxtst
                    .symbol(c"XTestQueryExtension")
                    .ok_or(DispatchError::DisplayUnavailable)?,
                xtest_fake_key_event: libxtst
                    .symbol(c"XTestFakeKeyEvent")
                    .ok_or(DispatchError::DisplayUnavailable)?,
            };
            (open_display, fns)
        };

        // SAFETY: Passing NULL opens the display specified by the `DISPLAY` environment variable.
        let display = unsafe { open_display(ptr::null()) };
        if display.is_null() {
            return Err(DispatchError::DisplayUnavailable);
        }

        // Install a non-fatal error handler so a concurrent closed-window `BadWindow` race during
        // `XGetWindowProperty` returns an error status (`Ok(false)`) instead of terminating via Xlib's
        // default exit-on-error handler. Restored in `Drop`.
        // SAFETY: `ignore_x11_error` is a valid `extern "C"` XErrorHandler and `libx11` remains loaded.
        let prev_error_handler = unsafe { (fns.set_error_handler)(Some(ignore_x11_error)) };

        let session = Self {
            display,
            fns,
            prev_error_handler,
            _libxtst: libxtst,
            _libx11: libx11,
        };

        // Verify XTest extension is available on the X server.
        let mut ev_base: c_int = 0;
        let mut err_base: c_int = 0;
        let mut major: c_int = 0;
        let mut minor: c_int = 0;
        // SAFETY: Valid display pointer and valid stack out-pointers.
        let has_xtest = unsafe {
            (session.fns.xtest_query_extension)(
                session.display,
                &mut ev_base,
                &mut err_base,
                &mut major,
                &mut minor,
            )
        };
        if has_xtest == 0 {
            return Err(DispatchError::DisplayUnavailable);
        }

        Ok(session)
    }

    fn is_chromium_focused(&self) -> Result<bool, DispatchError> {
        // SAFETY: Valid open X11 display pointer.
        let root = unsafe { (self.fns.default_root_window)(self.display) };
        if root == 0 {
            return Ok(false);
        }

        // SAFETY: Valid display pointer and NUL-terminated atom name.
        let net_active = unsafe {
            (self.fns.intern_atom)(self.display, c"_NET_ACTIVE_WINDOW".as_ptr(), 1)
        };
        if net_active == 0 {
            return Ok(false);
        }

        let mut actual_type: c_ulong = 0;
        let mut actual_format: c_int = 0;
        let mut nitems: c_ulong = 0;
        let mut bytes_after: c_ulong = 0;
        let mut prop: *mut c_uchar = ptr::null_mut();

        // SAFETY: All out-parameters are valid stack pointers; `prop` is freed via `XMemGuard`.
        let status = unsafe {
            (self.fns.get_window_property)(
                self.display,
                root,
                net_active,
                0,
                1,
                0,
                XA_WINDOW,
                &mut actual_type,
                &mut actual_format,
                &mut nitems,
                &mut bytes_after,
                &mut prop,
            )
        };
        let _active_guard = XMemGuard {
            ptr: prop.cast::<c_void>(),
            xfree: self.fns.xfree,
        };

        if status != X11_SUCCESS || actual_format != 32 || nitems == 0 || prop.is_null() {
            return Ok(false);
        }

        // SAFETY: Xlib guarantees format-32 window properties are stored as `c_ulong` elements
        // and `nitems >= 1`.
        let active_window: c_ulong = unsafe { ptr::read_unaligned(prop.cast::<c_ulong>()) };
        if active_window == 0 {
            return Ok(false);
        }

        let mut class_type: c_ulong = 0;
        let mut class_format: c_int = 0;
        let mut class_nitems: c_ulong = 0;
        let mut class_bytes_after: c_ulong = 0;
        let mut class_prop: *mut c_uchar = ptr::null_mut();

        // SAFETY: All out-parameters are valid; `class_prop` is freed via `XMemGuard`.
        let class_status = unsafe {
            (self.fns.get_window_property)(
                self.display,
                active_window,
                XA_WM_CLASS,
                0,
                64,
                0,
                ANY_PROPERTY_TYPE,
                &mut class_type,
                &mut class_format,
                &mut class_nitems,
                &mut class_bytes_after,
                &mut class_prop,
            )
        };
        let _class_guard = XMemGuard {
            ptr: class_prop.cast::<c_void>(),
            xfree: self.fns.xfree,
        };

        if class_status != X11_SUCCESS
            || class_format != 8
            || class_nitems == 0
            || class_prop.is_null()
        {
            return Ok(false);
        }

        let len = usize::try_from(class_nitems).unwrap_or(0).min(256);
        // SAFETY: `class_prop` points to at least `class_nitems` valid `u8` bytes owned until `_class_guard` drops.
        let bytes = unsafe { slice::from_raw_parts(class_prop, len) };
        Ok(is_chromium_wm_class(bytes))
    }

    fn send_chord(&self, chord: &ShortcutChord) -> Result<(), DispatchError> {
        let mut mod_codes = [0u8; 3];
        let mut mod_count = 0usize;

        let mut push_mod = |keysym: c_ulong| -> Result<(), DispatchError> {
            // SAFETY: Valid X11 display handle.
            let code = unsafe { (self.fns.keysym_to_keycode)(self.display, keysym) };
            if code == 0 {
                return Err(DispatchError::DispatchFailed);
            }
            mod_codes[mod_count] = code;
            mod_count += 1;
            Ok(())
        };

        if chord.mods.ctrl {
            push_mod(XK_CONTROL_L)?;
        }
        if chord.mods.alt {
            push_mod(XK_ALT_L)?;
        }
        if chord.mods.shift {
            push_mod(XK_SHIFT_L)?;
        }

        let key_sym = keysym_for_key(chord.key);
        // SAFETY: Valid X11 display handle.
        let key_code = unsafe { (self.fns.keysym_to_keycode)(self.display, key_sym) };
        if key_code == 0 {
            return Err(DispatchError::DispatchFailed);
        }

        let mut pressed_mods = 0usize;
        let mut dispatch_ok = true;

        for &mc in &mod_codes[..mod_count] {
            // SAFETY: Valid X11 display handle and resolved keycode.
            let rc = unsafe { (self.fns.xtest_fake_key_event)(self.display, c_uint::from(mc), 1, 0) };
            if rc == 0 {
                dispatch_ok = false;
                break;
            }
            pressed_mods += 1;
        }

        if dispatch_ok {
            // SAFETY: Valid X11 display handle and resolved keycode.
            let down_rc =
                unsafe { (self.fns.xtest_fake_key_event)(self.display, c_uint::from(key_code), 1, 0) };
            let up_rc =
                unsafe { (self.fns.xtest_fake_key_event)(self.display, c_uint::from(key_code), 0, 0) };
            if down_rc == 0 || up_rc == 0 {
                dispatch_ok = false;
            }
        }

        // Always release any modifiers that were pressed to guarantee no stuck keys.
        for &mc in mod_codes[..pressed_mods].iter().rev() {
            // SAFETY: Valid X11 display handle and resolved keycode.
            let rc = unsafe { (self.fns.xtest_fake_key_event)(self.display, c_uint::from(mc), 0, 0) };
            if rc == 0 {
                dispatch_ok = false;
            }
        }

        // SAFETY: Valid X11 display handle; flush and wait for server processing.
        unsafe {
            (self.fns.sync)(self.display, 0);
        }

        if dispatch_ok {
            Ok(())
        } else {
            Err(DispatchError::DispatchFailed)
        }
    }
}

impl Drop for X11Session {
    fn drop(&mut self) {
        if !self.display.is_null() {
            // SAFETY: `self.display` is open and `_libx11` is still loaded during `Drop::drop`.
            unsafe {
                (self.fns.close_display)(self.display);
            }
            self.display = ptr::null_mut();
        }
        // SAFETY: `_libx11` is still loaded during `Drop::drop`; restore the previous handler
        // so `ignore_x11_error` is not left installed after this session closes.
        unsafe {
            (self.fns.set_error_handler)(self.prev_error_handler);
        }
    }
}

// SAFETY: `X11Session` owns its `Display*` and `dlopen` handles exclusively and is only ever
// accessed while serialized behind `LinuxDispatcher`'s `Mutex` (never shared concurrently).
unsafe impl Send for X11Session {}

/// Linux shortcut dispatcher that lazily opens and caches an [`X11Session`] across calls.
pub struct LinuxDispatcher {
    session: std::sync::Mutex<Option<X11Session>>,
}

impl std::fmt::Debug for LinuxDispatcher {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let open = self.session.lock().map(|g| g.is_some()).unwrap_or(false);
        f.debug_struct("LinuxDispatcher")
            .field("x11_session_open", &open)
            .finish()
    }
}

impl Default for LinuxDispatcher {
    fn default() -> Self {
        Self::new()
    }
}

impl LinuxDispatcher {
    pub const fn new() -> Self {
        Self {
            session: std::sync::Mutex::new(None),
        }
    }

    pub fn status(&self) -> HostStatus {
        HostStatus {
            platform: HostPlatform::Linux,
            display_server: current_display_server(),
            accessibility_granted: true,
        }
    }

    pub fn dispatch(&mut self, chord: &ShortcutChord) -> Result<(), DispatchError> {
        match current_display_server() {
            DisplayServer::Wayland => return Err(DispatchError::WaylandUnsupported),
            DisplayServer::Headless => return Err(DispatchError::DisplayUnavailable),
            DisplayServer::X11 => {}
            DisplayServer::Win32 | DisplayServer::Cocoa => {
                return Err(DispatchError::DisplayUnavailable);
            }
        }

        let mut guard = self
            .session
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if guard.is_none() {
            *guard = Some(X11Session::open()?);
        }

        let session = guard.as_ref().ok_or(DispatchError::DisplayUnavailable)?;
        if !session.is_chromium_focused()? {
            return Err(DispatchError::BrowserNotFocused);
        }

        let result = session.send_chord(chord);
        if matches!(result, Err(DispatchError::DispatchFailed)) {
            // Drop potentially stale display handle so a subsequent call can reconnect cleanly.
            *guard = None;
        }
        result
    }
}

fn keysym_for_key(key: KeyCode) -> c_ulong {
    match key {
        KeyCode::Letter(b) => c_ulong::from(b.to_ascii_lowercase()),
        KeyCode::Digit(b) => c_ulong::from(b),
        KeyCode::Function(n) => 0xffbe + c_ulong::from(n.saturating_sub(1)),
        KeyCode::Comma => 0x002c,
        KeyCode::Period => 0x002e,
        KeyCode::Slash => 0x002f,
        KeyCode::Space => 0x0020,
        KeyCode::Home => 0xff50,
        KeyCode::Left => 0xff51,
        KeyCode::Up => 0xff52,
        KeyCode::Right => 0xff53,
        KeyCode::Down => 0xff54,
        KeyCode::PageUp => 0xff55,
        KeyCode::PageDown => 0xff56,
        KeyCode::End => 0xff57,
        KeyCode::Insert => 0xff63,
        KeyCode::Delete => 0xffff,
    }
}

fn current_display_server() -> DisplayServer {
    let xdg = env::var("XDG_SESSION_TYPE").ok();
    let wayland = env::var("WAYLAND_DISPLAY").ok();
    let display = env::var("DISPLAY").ok();
    detect_linux_display_server_from_env(xdg.as_deref(), wayland.as_deref(), display.as_deref())
}
