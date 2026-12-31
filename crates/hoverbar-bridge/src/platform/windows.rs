// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

use std::ffi::c_void;
use std::mem;
use std::ptr;
use std::slice;
use std::thread;
use std::time::Duration;

use crate::chord::{HostPlatform, KeyCode, ShortcutChord};
use crate::platform::{
    is_chromium_exe_name, is_extensions_menu_button_name, score_extension_button_match,
    DispatchError, DisplayServer, HostStatus,
};

type Handle = *mut c_void;
type Hwnd = *mut c_void;
type Bstr = *mut u16;
type HResult = i32;

const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const INPUT_KEYBOARD: u32 = 1;
const KEYEVENTF_EXTENDEDKEY: u32 = 0x0001;
const KEYEVENTF_KEYUP: u32 = 0x0002;

const VK_SHIFT: u16 = 0x10;
const VK_CONTROL: u16 = 0x11;
const VK_MENU: u16 = 0x12;

// COM & UI Automation constants (verified against Windows SDK UIAutomationClient.idl).
const COINIT_APARTMENTTHREADED: u32 = 0x2;
const CLSCTX_INPROC_SERVER: u32 = 0x1;
const RPC_E_CHANGED_MODE: HResult = 0x8001_0106u32 as i32;

const VT_I4: u16 = 3;
const TREE_SCOPE_DESCENDANTS: i32 = 0x4;

const UIA_INVOKE_PATTERN_ID: i32 = 10_000;
const UIA_EXPAND_COLLAPSE_PATTERN_ID: i32 = 10_005;
const UIA_CONTROL_TYPE_PROPERTY_ID: i32 = 30_003;

const UIA_BUTTON_CONTROL_TYPE_ID: i32 = 50_000;
const UIA_MENU_ITEM_CONTROL_TYPE_ID: i32 = 50_011;
const UIA_TOOLBAR_CONTROL_TYPE_ID: i32 = 50_021;
const UIA_DOCUMENT_CONTROL_TYPE_ID: i32 = 50_030;

const EXTENSIONS_MENU_POLL_ATTEMPTS: usize = 16;
const EXTENSIONS_MENU_POLL_INTERVAL: Duration = Duration::from_millis(25);
const MAX_ANCESTOR_HOPS: usize = 32;
const GW_OWNER: u32 = 4;

#[repr(C)]
#[derive(Copy, Clone)]
struct Guid {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

const _: () = assert!(mem::size_of::<Guid>() == 16);

// {FF48DBA4-60EF-4201-AA87-54103EEF594E}
const CLSID_CUI_AUTOMATION: Guid = Guid {
    data1: 0xFF48_DBA4,
    data2: 0x60EF,
    data3: 0x4201,
    data4: [0xAA, 0x87, 0x54, 0x10, 0x3E, 0xEF, 0x59, 0x4E],
};

// {30CBE57D-D9D0-452A-AB13-7AC5AC4825EE}
const IID_IUI_AUTOMATION: Guid = Guid {
    data1: 0x30CB_E57D,
    data2: 0xD9D0,
    data3: 0x452A,
    data4: [0xAB, 0x13, 0x7A, 0xC5, 0xAC, 0x48, 0x25, 0xEE],
};

// {FB377FBE-8EA6-46D5-9C73-6499642D3059}
const IID_IUI_AUTOMATION_INVOKE_PATTERN: Guid = Guid {
    data1: 0xFB37_7FBE,
    data2: 0x8EA6,
    data3: 0x46D5,
    data4: [0x9C, 0x73, 0x64, 0x99, 0x64, 0x2D, 0x30, 0x59],
};

// {619BE086-1F4E-4EE4-BAFA-210128738730}
const IID_IUI_AUTOMATION_EXPAND_COLLAPSE_PATTERN: Guid = Guid {
    data1: 0x619B_E086,
    data2: 0x1F4E,
    data3: 0x4EE4,
    data4: [0xBA, 0xFA, 0x21, 0x01, 0x28, 0x73, 0x87, 0x30],
};

#[repr(C, align(8))]
#[derive(Copy, Clone)]
struct Variant {
    vt: u16,
    w_reserved1: u16,
    w_reserved2: u16,
    w_reserved3: u16,
    data: [usize; 2],
}

#[cfg(target_pointer_width = "64")]
const _: () = assert!(mem::size_of::<Variant>() == 24);
#[cfg(target_pointer_width = "32")]
const _: () = assert!(mem::size_of::<Variant>() == 16);

impl Variant {
    const fn i4(value: i32) -> Self {
        Self {
            vt: VT_I4,
            w_reserved1: 0,
            w_reserved2: 0,
            w_reserved3: 0,
            data: [(value as u32) as usize, 0],
        }
    }
}

#[repr(C)]
struct IUnknownVtbl {
    query_interface:
        unsafe extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> HResult,
    add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
}

#[repr(C)]
struct IUIAutomationCondition {
    vtbl: *const IUnknownVtbl,
}

#[repr(C)]
struct IUIAutomationTreeWalkerVtbl {
    unknown: IUnknownVtbl,
    get_parent_element: unsafe extern "system" fn(
        *mut IUIAutomationTreeWalker,
        *mut IUIAutomationElement,
        *mut *mut IUIAutomationElement,
    ) -> HResult,
}

#[repr(C)]
struct IUIAutomationTreeWalker {
    vtbl: *const IUIAutomationTreeWalkerVtbl,
}

#[repr(C)]
struct IUIAutomationElementArrayVtbl {
    unknown: IUnknownVtbl,
    get_length: unsafe extern "system" fn(*mut IUIAutomationElementArray, *mut i32) -> HResult,
    get_element: unsafe extern "system" fn(
        *mut IUIAutomationElementArray,
        i32,
        *mut *mut IUIAutomationElement,
    ) -> HResult,
}

#[repr(C)]
struct IUIAutomationElementArray {
    vtbl: *const IUIAutomationElementArrayVtbl,
}

#[repr(C)]
struct IUIAutomationInvokePatternVtbl {
    unknown: IUnknownVtbl,
    invoke: unsafe extern "system" fn(*mut IUIAutomationInvokePattern) -> HResult,
}

#[repr(C)]
struct IUIAutomationInvokePattern {
    vtbl: *const IUIAutomationInvokePatternVtbl,
}

#[repr(C)]
struct IUIAutomationExpandCollapsePatternVtbl {
    unknown: IUnknownVtbl,
    expand: unsafe extern "system" fn(*mut IUIAutomationExpandCollapsePattern) -> HResult,
}

#[repr(C)]
struct IUIAutomationExpandCollapsePattern {
    vtbl: *const IUIAutomationExpandCollapsePatternVtbl,
}

#[repr(C)]
struct IUIAutomationElementVtbl {
    unknown: IUnknownVtbl,
    _set_focus: *const c_void,
    _get_runtime_id: *const c_void,
    _find_first: *const c_void,
    find_all: unsafe extern "system" fn(
        *mut IUIAutomationElement,
        i32,
        *mut IUIAutomationCondition,
        *mut *mut IUIAutomationElementArray,
    ) -> HResult,
    _pad_7_13: [*const c_void; 7],
    get_current_pattern_as: unsafe extern "system" fn(
        *mut IUIAutomationElement,
        i32,
        *const Guid,
        *mut *mut c_void,
    ) -> HResult,
    _pad_15_19: [*const c_void; 5],
    _get_current_process_id: *const c_void,
    get_current_control_type: unsafe extern "system" fn(*mut IUIAutomationElement, *mut i32) -> HResult,
    _get_current_localized_control_type: *const c_void,
    get_current_name: unsafe extern "system" fn(*mut IUIAutomationElement, *mut Bstr) -> HResult,
    _pad_24_27: [*const c_void; 4],
    get_current_is_enabled: unsafe extern "system" fn(*mut IUIAutomationElement, *mut i32) -> HResult,
}

#[repr(C)]
struct IUIAutomationElement {
    vtbl: *const IUIAutomationElementVtbl,
}

#[repr(C)]
struct IUIAutomationVtbl {
    unknown: IUnknownVtbl,
    _pad_3_5: [*const c_void; 3],
    element_from_handle: unsafe extern "system" fn(
        *mut IUIAutomation,
        Hwnd,
        *mut *mut IUIAutomationElement,
    ) -> HResult,
    _pad_7_13: [*const c_void; 7],
    get_control_view_walker:
        unsafe extern "system" fn(*mut IUIAutomation, *mut *mut IUIAutomationTreeWalker) -> HResult,
    _pad_15_22: [*const c_void; 8],
    create_property_condition: unsafe extern "system" fn(
        *mut IUIAutomation,
        i32,
        Variant,
        *mut *mut IUIAutomationCondition,
    ) -> HResult,
}

#[repr(C)]
struct IUIAutomation {
    vtbl: *const IUIAutomationVtbl,
}

// Compile-time vtable slot proofs matching Microsoft SDK UIAutomationClient.idl.
const PTR_SIZE: usize = mem::size_of::<usize>();
const _: () = assert!(mem::offset_of!(IUIAutomationVtbl, element_from_handle) == 6 * PTR_SIZE);
const _: () = assert!(mem::offset_of!(IUIAutomationVtbl, get_control_view_walker) == 14 * PTR_SIZE);
const _: () =
    assert!(mem::offset_of!(IUIAutomationVtbl, create_property_condition) == 23 * PTR_SIZE);
const _: () = assert!(mem::offset_of!(IUIAutomationElementVtbl, find_all) == 6 * PTR_SIZE);
const _: () =
    assert!(mem::offset_of!(IUIAutomationElementVtbl, get_current_pattern_as) == 14 * PTR_SIZE);
const _: () =
    assert!(mem::offset_of!(IUIAutomationElementVtbl, get_current_control_type) == 21 * PTR_SIZE);
const _: () = assert!(mem::offset_of!(IUIAutomationElementVtbl, get_current_name) == 23 * PTR_SIZE);
const _: () =
    assert!(mem::offset_of!(IUIAutomationElementVtbl, get_current_is_enabled) == 28 * PTR_SIZE);
const _: () = assert!(mem::offset_of!(IUIAutomationElementArrayVtbl, get_length) == 3 * PTR_SIZE);
const _: () = assert!(mem::offset_of!(IUIAutomationElementArrayVtbl, get_element) == 4 * PTR_SIZE);
const _: () = assert!(mem::offset_of!(IUIAutomationInvokePatternVtbl, invoke) == 3 * PTR_SIZE);
const _: () =
    assert!(mem::offset_of!(IUIAutomationExpandCollapsePatternVtbl, expand) == 3 * PTR_SIZE);
const _: () =
    assert!(mem::offset_of!(IUIAutomationTreeWalkerVtbl, get_parent_element) == 3 * PTR_SIZE);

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

type EnumWindowsProc = unsafe extern "system" fn(Hwnd, isize) -> i32;

#[link(name = "user32")]
extern "system" {
    fn GetForegroundWindow() -> Hwnd;
    fn GetWindowThreadProcessId(hwnd: Hwnd, lpdw_process_id: *mut u32) -> u32;
    fn SendInput(c_inputs: u32, p_inputs: *const Input, cb_size: i32) -> u32;
    fn EnumWindows(lp_enum_func: EnumWindowsProc, l_param: isize) -> i32;
    fn IsWindowVisible(hwnd: Hwnd) -> i32;
    fn GetWindow(hwnd: Hwnd, u_cmd: u32) -> Hwnd;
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

#[link(name = "ole32")]
extern "system" {
    fn CoInitializeEx(pv_reserved: *mut c_void, dw_coinit: u32) -> HResult;
    fn CoUninitialize();
    fn CoCreateInstance(
        rclsid: *const Guid,
        p_unk_outer: *mut c_void,
        dw_cls_context: u32,
        riid: *const Guid,
        ppv: *mut *mut c_void,
    ) -> HResult;
}

#[link(name = "oleaut32")]
extern "system" {
    fn SysFreeString(bstr_string: Bstr);
    fn SysStringLen(pbstr: Bstr) -> u32;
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

struct ComInitGuard {
    should_uninit: bool,
}

impl ComInitGuard {
    fn new() -> Result<Self, DispatchError> {
        // SAFETY: Standard thread-local COM STA initialization.
        let hr = unsafe { CoInitializeEx(ptr::null_mut(), COINIT_APARTMENTTHREADED) };
        if hr >= 0 {
            Ok(Self {
                should_uninit: true,
            })
        } else if hr == RPC_E_CHANGED_MODE {
            // Thread was already initialized in MTA mode; UI Automation works in MTA too.
            Ok(Self {
                should_uninit: false,
            })
        } else {
            Err(DispatchError::DispatchFailed)
        }
    }
}

impl Drop for ComInitGuard {
    fn drop(&mut self) {
        if self.should_uninit {
            // SAFETY: Matches a successful `CoInitializeEx` on this thread.
            unsafe {
                CoUninitialize();
            }
        }
    }
}

struct ComPtr<T>(*mut T);

impl<T> ComPtr<T> {
    fn new(ptr: *mut T) -> Option<Self> {
        if ptr.is_null() {
            None
        } else {
            Some(Self(ptr))
        }
    }

    #[inline]
    fn as_ptr(&self) -> *mut T {
        self.0
    }
}

impl<T> Drop for ComPtr<T> {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: Every COM interface pointer begins with a pointer to an `IUnknownVtbl`.
            unsafe {
                let vtbl_ptr = *(self.0 as *const *const IUnknownVtbl);
                if !vtbl_ptr.is_null() {
                    ((*vtbl_ptr).release)(self.0.cast());
                }
            }
            self.0 = ptr::null_mut();
        }
    }
}

struct BstrGuard(Bstr);

impl BstrGuard {
    fn to_string_lossy(&self) -> String {
        if self.0.is_null() {
            return String::new();
        }
        // SAFETY: `self.0` is a valid non-null Win32 BSTR allocated by UI Automation.
        unsafe {
            let len = SysStringLen(self.0) as usize;
            if len == 0 {
                return String::new();
            }
            let units = slice::from_raw_parts(self.0, len);
            String::from_utf16_lossy(units)
        }
    }
}

impl Drop for BstrGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: `self.0` was allocated by COM/UI Automation as a BSTR.
            unsafe {
                SysFreeString(self.0);
            }
            self.0 = ptr::null_mut();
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

/// Returns `(hwnd, pid)` if and only if the current OS foreground window belongs to an
/// allowlisted Chromium-family browser executable.
fn foreground_chromium_window() -> Option<(Hwnd, u32)> {
    // SAFETY: Win32 call with no pointer arguments.
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.is_null() {
        return None;
    }

    let mut pid: u32 = 0;
    // SAFETY: `hwnd` is non-null and `&mut pid` is a valid aligned out-pointer.
    unsafe {
        GetWindowThreadProcessId(hwnd, &mut pid);
    }
    if pid == 0 {
        return None;
    }

    // SAFETY: Standard Win32 query handle open; closed by `HandleGuard`.
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if handle.is_null() {
        return None;
    }
    let _guard = HandleGuard(handle);

    let mut buf = [0u16; 1024];
    let mut len: u32 = buf.len() as u32;
    // SAFETY: `buf` has capacity `len` u16 units and `handle` is valid.
    let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len) };
    if ok == 0 || len == 0 || (len as usize) > buf.len() {
        return None;
    }

    let path = String::from_utf16_lossy(&buf[..len as usize]);
    if is_chromium_exe_name(&path) {
        Some((hwnd, pid))
    } else {
        None
    }
}

struct EnumWindowsState {
    target_pid: u32,
    hwnds: Vec<Hwnd>,
}

unsafe extern "system" fn collect_pid_visible_windows(hwnd: Hwnd, l_param: isize) -> i32 {
    if l_param == 0 || hwnd.is_null() {
        return 1;
    }
    if IsWindowVisible(hwnd) == 0 {
        return 1;
    }
    let state = &mut *(l_param as *mut EnumWindowsState);
    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid == state.target_pid {
        state.hwnds.push(hwnd);
    }
    1
}

fn enum_visible_windows_for_pid(pid: u32) -> Vec<Hwnd> {
    let mut state = EnumWindowsState {
        target_pid: pid,
        hwnds: Vec::new(),
    };
    // SAFETY: `state` lives for the entire synchronous duration of `EnumWindows`.
    unsafe {
        EnumWindows(
            collect_pid_visible_windows,
            (&mut state as *mut EnumWindowsState) as isize,
        );
    }
    state.hwnds
}

fn uia_create_automation() -> Result<ComPtr<IUIAutomation>, DispatchError> {
    let mut raw: *mut c_void = ptr::null_mut();
    // SAFETY: Creates `CUIAutomation` in-process COM object requesting `IUIAutomation`.
    let hr = unsafe {
        CoCreateInstance(
            &CLSID_CUI_AUTOMATION,
            ptr::null_mut(),
            CLSCTX_INPROC_SERVER,
            &IID_IUI_AUTOMATION,
            &mut raw,
        )
    };
    if hr < 0 {
        return Err(DispatchError::DispatchFailed);
    }
    ComPtr::new(raw.cast::<IUIAutomation>()).ok_or(DispatchError::DispatchFailed)
}

fn uia_element_from_handle(
    uia: &ComPtr<IUIAutomation>,
    hwnd: Hwnd,
) -> Option<ComPtr<IUIAutomationElement>> {
    let mut out: *mut IUIAutomationElement = ptr::null_mut();
    // SAFETY: Valid COM pointer and out-parameter.
    let hr = unsafe { ((*(*uia.as_ptr()).vtbl).element_from_handle)(uia.as_ptr(), hwnd, &mut out) };
    if hr < 0 {
        return None;
    }
    ComPtr::new(out)
}

fn uia_control_view_walker(uia: &ComPtr<IUIAutomation>) -> Option<ComPtr<IUIAutomationTreeWalker>> {
    let mut out: *mut IUIAutomationTreeWalker = ptr::null_mut();
    // SAFETY: Valid COM pointer and out-parameter.
    let hr = unsafe { ((*(*uia.as_ptr()).vtbl).get_control_view_walker)(uia.as_ptr(), &mut out) };
    if hr < 0 {
        return None;
    }
    ComPtr::new(out)
}

fn uia_create_control_type_condition(
    uia: &ComPtr<IUIAutomation>,
    control_type_id: i32,
) -> Option<ComPtr<IUIAutomationCondition>> {
    let mut out: *mut IUIAutomationCondition = ptr::null_mut();
    // SAFETY: `Variant::i4` is a plain `VT_I4` value with no owned heap allocations.
    let hr = unsafe {
        ((*(*uia.as_ptr()).vtbl).create_property_condition)(
            uia.as_ptr(),
            UIA_CONTROL_TYPE_PROPERTY_ID,
            Variant::i4(control_type_id),
            &mut out,
        )
    };
    if hr < 0 {
        return None;
    }
    ComPtr::new(out)
}

fn uia_find_all(
    root: &ComPtr<IUIAutomationElement>,
    condition: &ComPtr<IUIAutomationCondition>,
) -> Vec<ComPtr<IUIAutomationElement>> {
    let mut arr_ptr: *mut IUIAutomationElementArray = ptr::null_mut();
    // SAFETY: Valid COM pointers and out-parameter.
    let hr = unsafe {
        ((*(*root.as_ptr()).vtbl).find_all)(
            root.as_ptr(),
            TREE_SCOPE_DESCENDANTS,
            condition.as_ptr(),
            &mut arr_ptr,
        )
    };
    if hr < 0 {
        return Vec::new();
    }
    let Some(arr) = ComPtr::new(arr_ptr) else {
        return Vec::new();
    };

    let mut len: i32 = 0;
    // SAFETY: Valid COM array pointer.
    let hr_len = unsafe { ((*(*arr.as_ptr()).vtbl).get_length)(arr.as_ptr(), &mut len) };
    if hr_len < 0 || len <= 0 {
        return Vec::new();
    }

    let capped = (len as usize).min(512);
    let mut out = Vec::with_capacity(capped);
    for idx in 0..capped {
        let mut el_ptr: *mut IUIAutomationElement = ptr::null_mut();
        // SAFETY: `idx` is within `[0, len)`.
        let hr_el =
            unsafe { ((*(*arr.as_ptr()).vtbl).get_element)(arr.as_ptr(), idx as i32, &mut el_ptr) };
        if hr_el >= 0 {
            if let Some(el) = ComPtr::new(el_ptr) {
                out.push(el);
            }
        }
    }
    out
}

fn uia_element_control_type(el: &ComPtr<IUIAutomationElement>) -> Option<i32> {
    let mut ct: i32 = 0;
    // SAFETY: Valid COM pointer.
    let hr = unsafe { ((*(*el.as_ptr()).vtbl).get_current_control_type)(el.as_ptr(), &mut ct) };
    if hr >= 0 {
        Some(ct)
    } else {
        None
    }
}

fn uia_element_is_enabled(el: &ComPtr<IUIAutomationElement>) -> bool {
    let mut enabled: i32 = 0;
    // SAFETY: Valid COM pointer.
    let hr = unsafe { ((*(*el.as_ptr()).vtbl).get_current_is_enabled)(el.as_ptr(), &mut enabled) };
    hr >= 0 && enabled != 0
}

fn uia_element_name(el: &ComPtr<IUIAutomationElement>) -> String {
    let mut raw: Bstr = ptr::null_mut();
    // SAFETY: Valid COM pointer; returned BSTR is freed by `BstrGuard`.
    let hr = unsafe { ((*(*el.as_ptr()).vtbl).get_current_name)(el.as_ptr(), &mut raw) };
    if hr < 0 || raw.is_null() {
        return String::new();
    }
    BstrGuard(raw).to_string_lossy()
}

/// Returns `true` if `el` or any of its ancestors is a web `Document` control
/// (`UIA_DocumentControlTypeId = 50030`) OR if the ancestor chain cannot be safely
/// verified all the way to the desktop root (strictly fail-closed).
///
/// Security boundary: ensures web page content (`<div role="toolbar"><button>uBlock Origin</button></div>`),
/// even when deeply nested inside 32+ ARIA landmarks/groups, can NEVER spoof native
/// Chromium browser toolbar or Extensions menu buttons.
fn uia_is_inside_document(
    walker: &ComPtr<IUIAutomationTreeWalker>,
    el: &ComPtr<IUIAutomationElement>,
) -> bool {
    match uia_element_control_type(el) {
        Some(UIA_DOCUMENT_CONTROL_TYPE_ID) | None => return true,
        Some(_) => {}
    }
    let mut current: Option<ComPtr<IUIAutomationElement>> = None;
    for _ in 0..MAX_ANCESTOR_HOPS {
        let probe = match &current {
            Some(node) => node.as_ptr(),
            None => el.as_ptr(),
        };
        let mut parent_ptr: *mut IUIAutomationElement = ptr::null_mut();
        // SAFETY: Valid COM pointers and out-parameter.
        let hr = unsafe {
            ((*(*walker.as_ptr()).vtbl).get_parent_element)(
                walker.as_ptr(),
                probe,
                &mut parent_ptr,
            )
        };
        if hr < 0 {
            return true;
        }
        let Some(parent) = ComPtr::new(parent_ptr) else {
            // Reached desktop root cleanly with zero `Document` ancestors.
            return false;
        };
        match uia_element_control_type(&parent) {
            Some(UIA_DOCUMENT_CONTROL_TYPE_ID) | None => return true,
            Some(_) => {}
        }
        current = Some(parent);
    }
    // Unverified depth (exhausted MAX_ANCESTOR_HOPS without reaching root) -> fail closed.
    true
}

fn uia_invoke_or_expand(el: &ComPtr<IUIAutomationElement>) -> bool {
    // 1. Prefer IUIAutomationInvokePattern::Invoke() (standard for Chromium toolbar & menu buttons).
    let mut invoke_raw: *mut c_void = ptr::null_mut();
    // SAFETY: Valid COM pointer and verified IID for `IUIAutomationInvokePattern`.
    let hr_inv = unsafe {
        ((*(*el.as_ptr()).vtbl).get_current_pattern_as)(
            el.as_ptr(),
            UIA_INVOKE_PATTERN_ID,
            &IID_IUI_AUTOMATION_INVOKE_PATTERN,
            &mut invoke_raw,
        )
    };
    if hr_inv >= 0 {
        if let Some(inv) = ComPtr::new(invoke_raw.cast::<IUIAutomationInvokePattern>()) {
            // SAFETY: Valid `IUIAutomationInvokePattern` COM pointer.
            let hr = unsafe { ((*(*inv.as_ptr()).vtbl).invoke)(inv.as_ptr()) };
            if hr >= 0 {
                return true;
            }
        }
    }

    // 2. Fallback: IUIAutomationExpandCollapsePattern::Expand() (used by some Chromium MenuButtons).
    let mut exp_raw: *mut c_void = ptr::null_mut();
    // SAFETY: Valid COM pointer and verified IID for `IUIAutomationExpandCollapsePattern`.
    let hr_exp = unsafe {
        ((*(*el.as_ptr()).vtbl).get_current_pattern_as)(
            el.as_ptr(),
            UIA_EXPAND_COLLAPSE_PATTERN_ID,
            &IID_IUI_AUTOMATION_EXPAND_COLLAPSE_PATTERN,
            &mut exp_raw,
        )
    };
    if hr_exp >= 0 {
        if let Some(exp) = ComPtr::new(exp_raw.cast::<IUIAutomationExpandCollapsePattern>()) {
            // SAFETY: Valid `IUIAutomationExpandCollapsePattern` COM pointer.
            let hr = unsafe { ((*(*exp.as_ptr()).vtbl).expand)(exp.as_ptr()) };
            if hr >= 0 {
                return true;
            }
        }
    }

    false
}

fn find_best_matching_element(
    candidates: Vec<ComPtr<IUIAutomationElement>>,
    walker: &ComPtr<IUIAutomationTreeWalker>,
    extension_name: &str,
    short_name: Option<&str>,
) -> Option<ComPtr<IUIAutomationElement>> {
    let mut best_score: u8 = 0;
    let mut best_el: Option<ComPtr<IUIAutomationElement>> = None;

    for el in candidates {
        if !uia_element_is_enabled(&el) {
            continue;
        }
        let name = uia_element_name(&el);
        let score = score_extension_button_match(&name, extension_name, short_name);
        if score <= best_score {
            continue;
        }
        if uia_is_inside_document(walker, &el) {
            continue;
        }
        best_score = score;
        best_el = Some(el);
        if best_score == 3 {
            break;
        }
    }

    best_el
}

pub fn status() -> HostStatus {
    HostStatus {
        platform: HostPlatform::Windows,
        display_server: DisplayServer::Win32,
        accessibility_granted: true,
    }
}

pub fn dispatch(chord: &ShortcutChord) -> Result<(), DispatchError> {
    if foreground_chromium_window().is_none() {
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

/// Opens an installed extension's native Chromium toolbar popup via Windows UI Automation
/// without requiring any keyboard shortcut assigned at `chrome://extensions/shortcuts`.
///
/// Security invariants:
/// - Strictly verifies the foreground window belongs to an allowlisted Chromium executable.
/// - Inspects only native browser chrome (`ToolBar` / owned Extensions bubble, NEVER `Document` web DOM).
/// - Zero subprocess spawning, zero mouse-cursor hijacking, zero screen capture.
pub fn open_extension_popup(
    extension_name: &str,
    short_name: Option<&str>,
) -> Result<(), DispatchError> {
    let Some((chrome_hwnd, chrome_pid)) = foreground_chromium_window() else {
        return Err(DispatchError::BrowserNotFocused);
    };

    let _com = ComInitGuard::new()?;
    let uia = uia_create_automation()?;
    let walker = uia_control_view_walker(&uia).ok_or(DispatchError::DispatchFailed)?;
    let chrome_root =
        uia_element_from_handle(&uia, chrome_hwnd).ok_or(DispatchError::DispatchFailed)?;

    let toolbar_cond = uia_create_control_type_condition(&uia, UIA_TOOLBAR_CONTROL_TYPE_ID)
        .ok_or(DispatchError::DispatchFailed)?;
    let button_cond = uia_create_control_type_condition(&uia, UIA_BUTTON_CONTROL_TYPE_ID)
        .ok_or(DispatchError::DispatchFailed)?;
    let menu_item_cond = uia_create_control_type_condition(&uia, UIA_MENU_ITEM_CONTROL_TYPE_ID)
        .ok_or(DispatchError::DispatchFailed)?;

    // Pass 1: Search native Chromium ToolBar buttons (pinned extensions on the toolbar)
    // and simultaneously locate Chrome's Extensions puzzle button for Pass 2.
    let toolbars = uia_find_all(&chrome_root, &toolbar_cond);
    let mut best_pinned_score: u8 = 0;
    let mut best_pinned_btn: Option<ComPtr<IUIAutomationElement>> = None;
    let mut extensions_menu_btn: Option<ComPtr<IUIAutomationElement>> = None;

    for toolbar in &toolbars {
        if uia_is_inside_document(&walker, toolbar) {
            continue;
        }
        let buttons = uia_find_all(toolbar, &button_cond);
        for btn in buttons {
            if !uia_element_is_enabled(&btn) {
                continue;
            }
            let name = uia_element_name(&btn);
            if extensions_menu_btn.is_none() && is_extensions_menu_button_name(&name) {
                extensions_menu_btn = Some(btn);
                continue;
            }
            let score = score_extension_button_match(&name, extension_name, short_name);
            if score > best_pinned_score {
                best_pinned_score = score;
                best_pinned_btn = Some(btn);
            }
        }
    }

    if let Some(pinned) = best_pinned_btn {
        if uia_invoke_or_expand(&pinned) {
            return Ok(());
        }
    }

    // Pass 2: Extension is unpinned — click Chrome's native "Extensions" puzzle button,
    // wait briefly for Chrome's owned Extensions bubble (strictly matching `chrome_pid` and
    // owned by `chrome_hwnd`), and invoke the extension's primary action button inside it.
    let Some(puzzle_btn) = extensions_menu_btn else {
        return Err(DispatchError::ExtensionNotFound);
    };

    let existing_hwnds = enum_visible_windows_for_pid(chrome_pid);
    if !uia_invoke_or_expand(&puzzle_btn) {
        return Err(DispatchError::DispatchFailed);
    }

    for attempt in 0..EXTENSIONS_MENU_POLL_ATTEMPTS {
        thread::sleep(EXTENSIONS_MENU_POLL_INTERVAL);

        let current_hwnds = enum_visible_windows_for_pid(chrome_pid);
        // Prioritize newly spawned Chrome popup/bubble HWNDs first, then strictly fall back
        // only to existing visible bubbles owned by `chrome_hwnd` (never unrelated top-level Chrome windows).
        let mut popup_candidates: Vec<Hwnd> = current_hwnds
            .iter()
            .copied()
            .filter(|&h| h != chrome_hwnd && !existing_hwnds.contains(&h))
            .collect();
        if popup_candidates.is_empty() && attempt >= 2 {
            popup_candidates = current_hwnds
                .into_iter()
                .filter(|&h| {
                    if h == chrome_hwnd {
                        return false;
                    }
                    // SAFETY: `h` is a live visible HWND from `EnumWindows`.
                    let owner = unsafe { GetWindow(h, GW_OWNER) };
                    owner == chrome_hwnd
                })
                .collect();
        }

        for popup_hwnd in popup_candidates {
            let Some(popup_root) = uia_element_from_handle(&uia, popup_hwnd) else {
                continue;
            };
            if uia_is_inside_document(&walker, &popup_root) {
                continue;
            }
            let buttons = uia_find_all(&popup_root, &button_cond);
            if let Some(target) =
                find_best_matching_element(buttons, &walker, extension_name, short_name)
            {
                if uia_invoke_or_expand(&target) {
                    return Ok(());
                }
            }
            let menu_items = uia_find_all(&popup_root, &menu_item_cond);
            if let Some(target) =
                find_best_matching_element(menu_items, &walker, extension_name, short_name)
            {
                if uia_invoke_or_expand(&target) {
                    return Ok(());
                }
            }
        }
    }

    Err(DispatchError::ExtensionNotFound)
}
