// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

use std::alloc::{alloc as std_alloc, dealloc as std_dealloc, Layout};
use std::cell::UnsafeCell;
use std::cmp::Ordering;
use std::slice;

const MAX_ALLOC_BYTES: usize = 8 * 1024 * 1024; // 8 MiB hard cap
const MAX_QUERY_BYTES: usize = 1024;
const MAX_QUERY_TOKENS: usize = 16;
const MAX_SEARCH_LIMIT: usize = 200;
const MAX_URL_BYTES: usize = 16 * 1024;
const MAX_INDEX_ENTRIES: usize = 50_000;
const SCRATCH_CAP: usize = 4096;
const ARENA_SHRINK_THRESHOLD: usize = 256 * 1024;

#[derive(Copy, Clone)]
struct Span {
    start: u32,
    len: u32,
}

impl Span {
    #[inline]
    fn as_str(self, arena: &str) -> &str {
        let s = self.start as usize;
        let e = s + self.len as usize;
        arena.get(s..e).unwrap_or("")
    }
}

#[derive(Copy, Clone)]
struct IndexedEntry {
    id: Span,
    title: Span,
    host: Span,
    url: Span,
    folder: Span,
    title_chars: u32,
}

struct EngineState {
    arena: String,
    entries: Vec<IndexedEntry>,
    result_buf: Vec<u8>,
}

impl EngineState {
    const fn new() -> Self {
        Self {
            arena: String::new(),
            entries: Vec::new(),
            result_buf: Vec::new(),
        }
    }
}

// Disjoint static/thread-local cells so `&mut EngineState` NEVER aliases the input scratch buffer!
#[cfg(target_arch = "wasm32")]
struct WasmStateCell(UnsafeCell<EngineState>);
#[cfg(target_arch = "wasm32")]
unsafe impl Sync for WasmStateCell {}
#[cfg(target_arch = "wasm32")]
static STATE: WasmStateCell = WasmStateCell(UnsafeCell::new(EngineState::new()));

#[cfg(target_arch = "wasm32")]
struct WasmScratchCell(UnsafeCell<[u8; SCRATCH_CAP]>);
#[cfg(target_arch = "wasm32")]
unsafe impl Sync for WasmScratchCell {}
#[cfg(target_arch = "wasm32")]
static SCRATCH: WasmScratchCell = WasmScratchCell(UnsafeCell::new([0u8; SCRATCH_CAP]));

#[cfg(target_arch = "wasm32")]
#[inline]
fn with_state<R>(f: impl FnOnce(&mut EngineState) -> R) -> R {
    // SAFETY: wasm32-unknown-unknown is single-threaded, exports are non-re-entrant,
    // and SCRATCH lives in a completely disjoint static cell.
    let state = unsafe { &mut *STATE.0.get() };
    f(state)
}

#[cfg(target_arch = "wasm32")]
#[inline]
fn scratch_base_ptr() -> *mut u8 {
    // SAFETY: Disjoint from STATE; host JS writes into this buffer strictly between WASM calls.
    unsafe { (*SCRATCH.0.get()).as_mut_ptr() }
}

#[cfg(not(target_arch = "wasm32"))]
thread_local! {
    static STATE: UnsafeCell<EngineState> = const { UnsafeCell::new(EngineState::new()) };
    static SCRATCH: UnsafeCell<[u8; SCRATCH_CAP]> = const { UnsafeCell::new([0u8; SCRATCH_CAP]) };
}

#[cfg(not(target_arch = "wasm32"))]
#[inline]
fn with_state<R>(f: impl FnOnce(&mut EngineState) -> R) -> R {
    STATE.with(|cell| {
        // SAFETY: thread-local, non-re-entrant, and disjoint from SCRATCH.
        let state = unsafe { &mut *cell.get() };
        f(state)
    })
}

#[cfg(not(target_arch = "wasm32"))]
#[inline]
fn scratch_base_ptr() -> *mut u8 {
    SCRATCH.with(|cell| unsafe { (*cell.get()).as_mut_ptr() })
}

#[inline]
fn push_span(arena: &mut String, text: &str, lowercase_ascii: bool) -> Span {
    let start = arena.len() as u32;
    if lowercase_ascii && text.bytes().any(|b| b.is_ascii_uppercase()) {
        for ch in text.chars() {
            arena.push(ch.to_ascii_lowercase());
        }
    } else {
        arena.push_str(text);
    }
    Span {
        start,
        len: (arena.len() - start as usize) as u32,
    }
}

/// Extract host span from a normalized/lowercase URL span.
/// Properly strips `userinfo@`, handles bracketed IPv6 `[::1]:8080`, and splits on `/`, `?`, `#`.
#[inline]
fn extract_host_span(arena: &str, url_span: Span) -> Span {
    let url = url_span.as_str(arena);
    let rel_after_scheme = match url.find("://") {
        Some(idx) => idx + 3,
        None => 0,
    };
    let after_scheme = &url[rel_after_scheme..];
    let authority_end = after_scheme
        .find(['/', '?', '#'])
        .unwrap_or(after_scheme.len());
    let authority = &after_scheme[..authority_end];

    // Strip optional userinfo (`user:pass@host`)
    let rel_host_start = match authority.rfind('@') {
        Some(at_idx) => at_idx + 1,
        None => 0,
    };
    let host_port = &authority[rel_host_start..];

    // Handle bracketed IPv6 (`[::1]:8080`) vs IPv4/domain (`example.com:443`)
    let host_end = if host_port.starts_with('[') {
        match host_port.find(']') {
            Some(close_idx) => close_idx + 1,
            None => host_port.len(),
        }
    } else {
        host_port.find(':').unwrap_or(host_port.len())
    };
    let host = &host_port[..host_end];
    let strip_www = usize::from(host.starts_with("www.")) * 4;
    let start = url_span.start + (rel_after_scheme + rel_host_start + strip_www) as u32;
    let len = (host.len() - strip_www) as u32;
    Span { start, len }
}

/// Normalize a URL for accurate current-page bookmark matching.
/// - Lowercases ASCII scheme and host
/// - Removes default ports (:80 for http, :443 for https)
/// - Strips URL fragment (#...)
/// - Normalizes root+query (`https://example.com?a=1` -> `https://example.com/?a=1`) matching `new URL()`
/// - Strips trailing slash on non-root paths
pub fn normalize_url_into(input: &str, out: &mut Vec<u8>) {
    out.clear();
    let trimmed = input.trim_ascii();
    if trimmed.is_empty() {
        return;
    }
    let without_hash = match trimmed.find('#') {
        Some(idx) => &trimmed[..idx],
        None => trimmed,
    };
    let Some(scheme_idx) = without_hash.find("://") else {
        if out.try_reserve(without_hash.len()).is_err() {
            return;
        }
        for b in without_hash.bytes() {
            out.push(b.to_ascii_lowercase());
        }
        return;
    };

    let scheme_raw = &without_hash[..scheme_idx];
    let rest = &without_hash[scheme_idx + 3..];
    let (authority, path_and_query) = match rest.find(['/', '?']) {
        Some(idx) => (&rest[..idx], &rest[idx..]),
        None => (rest, ""),
    };

    let is_https = scheme_raw.eq_ignore_ascii_case("https");
    let is_http = scheme_raw.eq_ignore_ascii_case("http");

    let cleaned_auth = if is_https && authority.ends_with(":443") {
        &authority[..authority.len() - 4]
    } else if is_http && authority.ends_with(":80") {
        &authority[..authority.len() - 3]
    } else {
        authority
    };

    let (path, query) = match path_and_query.find('?') {
        Some(idx) => (&path_and_query[..idx], &path_and_query[idx..]),
        None => (path_and_query, ""),
    };

    let cleaned_path = if path.len() > 1 && path.ends_with('/') {
        path.trim_end_matches('/')
    } else if path.is_empty() && !query.is_empty() {
        "/"
    } else if path == "/" && query.is_empty() {
        ""
    } else {
        path
    };

    if out.try_reserve(without_hash.len() + 1).is_err() {
        return;
    }
    for b in scheme_raw.bytes() {
        out.push(b.to_ascii_lowercase());
    }
    out.extend_from_slice(b"://");
    for b in cleaned_auth.bytes() {
        out.push(b.to_ascii_lowercase());
    }
    out.extend_from_slice(cleaned_path.as_bytes());
    out.extend_from_slice(query.as_bytes());
}

#[inline]
fn is_ascii_boundary(bytes: &[u8], idx: usize) -> bool {
    if idx == 0 {
        return true;
    }
    matches!(
        bytes[idx - 1],
        b' ' | b'-' | b'_' | b'/' | b'.' | b':' | b'(' | b'['
    )
}

#[inline]
fn is_unicode_boundary(target: &str, byte_pos: usize) -> bool {
    if byte_pos == 0 {
        return true;
    }
    match target[..byte_pos].chars().next_back() {
        None => true,
        Some(c) => matches!(
            c,
            ' ' | '-'
                | '_'
                | '/'
                | '.'
                | ':'
                | '('
                | '['
                | '\u{3000}'
                | '「'
                | '【'
                | '（'
                | '–'
                | '—'
                | '・'
        ),
    }
}

fn score_field(token: &str, target: &str) -> i32 {
    if token.is_empty() || target.is_empty() || token.len() > target.len() {
        return 0;
    }
    if target == token {
        return 120;
    }
    if target.starts_with(token) {
        return 95;
    }

    let both_ascii = token.is_ascii() && target.is_ascii();

    if let Some(pos) = target.find(token) {
        let boundary_bonus = if both_ascii {
            if is_ascii_boundary(target.as_bytes(), pos) {
                20
            } else {
                0
            }
        } else if is_unicode_boundary(target, pos) {
            20
        } else {
            0
        };
        let char_pos = if both_ascii {
            pos
        } else {
            target[..pos].chars().count()
        };
        let pos_penalty = (char_pos.min(40) as i32) / 2;
        return 70 + boundary_bonus - pos_penalty;
    }

    if both_ascii {
        let tb = target.as_bytes();
        let qb = token.as_bytes();
        let mut ti = 0usize;
        let mut consecutive = 0i32;
        let mut max_consecutive = 0i32;
        let mut boundary_hits = 0i32;
        let mut prev_end: Option<usize> = None;

        for &q_byte in qb {
            let mut found = None;
            while ti < tb.len() {
                if tb[ti] == q_byte {
                    found = Some(ti);
                    ti += 1;
                    break;
                }
                ti += 1;
            }
            match found {
                Some(pos) => {
                    if prev_end == Some(pos) {
                        consecutive = consecutive.saturating_add(1);
                        if consecutive > max_consecutive {
                            max_consecutive = consecutive;
                        }
                    } else {
                        consecutive = 0;
                    }
                    if is_ascii_boundary(tb, pos) {
                        boundary_hits = boundary_hits.saturating_add(1);
                    }
                    prev_end = Some(pos + 1);
                }
                None => return 0,
            }
        }
        let len_pen = (tb.len().min(80) as i32) / 8;
        return 18i32
            .saturating_add(max_consecutive.saturating_mul(6))
            .saturating_add(boundary_hits.saturating_mul(8))
            .saturating_sub(len_pen)
            .max(1);
    }

    let mut t_chars = target.char_indices();
    let mut consecutive = 0i32;
    let mut max_consecutive = 0i32;
    let mut boundary_hits = 0i32;
    let mut prev_end: Option<usize> = None;

    for q_ch in token.chars() {
        let mut found = None;
        for (pos, t_ch) in t_chars.by_ref() {
            if t_ch == q_ch {
                found = Some((pos, pos + t_ch.len_utf8()));
                break;
            }
        }
        match found {
            Some((pos, end)) => {
                if prev_end == Some(pos) {
                    consecutive = consecutive.saturating_add(1);
                    if consecutive > max_consecutive {
                        max_consecutive = consecutive;
                    }
                } else {
                    consecutive = 0;
                }
                if is_unicode_boundary(target, pos) {
                    boundary_hits = boundary_hits.saturating_add(1);
                }
                prev_end = Some(end);
            }
            None => return 0,
        }
    }

    let target_chars = target.chars().count();
    let len_pen = (target_chars.min(80) as i32) / 8;
    18i32
        .saturating_add(max_consecutive.saturating_mul(6))
        .saturating_add(boundary_hits.saturating_mul(8))
        .saturating_sub(len_pen)
        .max(1)
}

#[inline]
fn score_entry(arena: &str, entry: &IndexedEntry, tokens: &[&str]) -> i32 {
    let title = entry.title.as_str(arena);
    let host = entry.host.as_str(arena);
    let folder = entry.folder.as_str(arena);
    let url = entry.url.as_str(arena);

    let mut total: i32 = 0;
    for token in tokens {
        let mut best = score_field(token, title).saturating_mul(3);
        if best < 240 {
            best = best.max(score_field(token, host).saturating_mul(2));
        }
        if best < 180 {
            best = best.max((score_field(token, folder).saturating_mul(3)) / 2);
        }
        if best < 120 {
            best = best.max(score_field(token, url));
        }
        if best <= 0 {
            return 0;
        }
        total = total.saturating_add(best);
    }
    total
}

#[inline]
fn push_i32(buf: &mut Vec<u8>, mut n: i32) {
    if n < 0 {
        buf.push(b'-');
        n = n.wrapping_neg();
    }
    let mut tmp = [0u8; 11];
    let mut i = tmp.len();
    let mut v = n as u32;
    loop {
        i -= 1;
        tmp[i] = b'0' + (v % 10) as u8;
        v /= 10;
        if v == 0 {
            break;
        }
    }
    buf.extend_from_slice(&tmp[i..]);
}

#[inline]
fn shrink_index_if_oversized(state: &mut EngineState) {
    if state.arena.capacity() > ARENA_SHRINK_THRESHOLD && state.arena.len() * 4 < state.arena.capacity() {
        state.arena.shrink_to(state.arena.len().max(4096));
    }
    if state.entries.capacity() > 4096 && state.entries.len() * 4 < state.entries.capacity() {
        state.entries.shrink_to(state.entries.len().max(256));
    }
}

fn parse_and_store_index(state: &mut EngineState, raw: &str) -> u32 {
    state.arena.clear();
    state.entries.clear();
    if state.arena.capacity() < raw.len()
        && state.arena.try_reserve(raw.len() - state.arena.len()).is_err()
    {
        shrink_index_if_oversized(state);
        return 0;
    }

    for line in raw.split('\n') {
        if state.entries.len() >= MAX_INDEX_ENTRIES {
            break;
        }
        let line = line.strip_suffix('\r').unwrap_or(line);
        if line.is_empty() {
            continue;
        }
        let mut parts = line.splitn(4, '\t');
        let Some(id) = parts.next() else { continue };
        let Some(title) = parts.next() else { continue };
        let Some(url) = parts.next() else { continue };
        let folder = parts.next().unwrap_or("");
        if id.is_empty() || url.is_empty() {
            continue;
        }

        let title_chars = title.chars().count() as u32;
        let id_span = push_span(&mut state.arena, id, false);
        let title_span = push_span(&mut state.arena, title, true);
        let url_span = push_span(&mut state.arena, url, true);
        let host_span = extract_host_span(&state.arena, url_span);
        let folder_span = push_span(&mut state.arena, folder, true);

        if state.entries.try_reserve(1).is_err() {
            break;
        }
        state.entries.push(IndexedEntry {
            id: id_span,
            title: title_span,
            host: host_span,
            url: url_span,
            folder: folder_span,
            title_chars,
        });
    }
    shrink_index_if_oversized(state);
    state.entries.len() as u32
}

fn run_search_into(state: &mut EngineState, query_raw: &str, limit: usize) -> usize {
    state.result_buf.clear();
    if state.result_buf.capacity() > 65_536 {
        state.result_buf.shrink_to(4096);
    }

    let capped_limit = limit.min(MAX_SEARCH_LIMIT);
    let q_trimmed = query_raw.trim_ascii();
    if q_trimmed.is_empty() || capped_limit == 0 {
        return 0;
    }

    // Truncate cleanly on a UTF-8 char boundary (never slices mid-codepoint!)
    let mut q_len = q_trimmed.len().min(MAX_QUERY_BYTES);
    while q_len > 0 && !q_trimmed.is_char_boundary(q_len) {
        q_len -= 1;
    }
    if q_len == 0 {
        return 0;
    }

    let mut q_buf = [0u8; MAX_QUERY_BYTES];
    let q_bytes = &q_trimmed.as_bytes()[..q_len];
    for (dst, &src) in q_buf[..q_len].iter_mut().zip(q_bytes) {
        *dst = src.to_ascii_lowercase();
    }
    let Ok(q_lower) = std::str::from_utf8(&q_buf[..q_len]) else {
        return 0;
    };

    let mut token_arr: [&str; MAX_QUERY_TOKENS] = [""; MAX_QUERY_TOKENS];
    let mut token_count = 0usize;
    for tok in q_lower.split_ascii_whitespace() {
        if token_count >= MAX_QUERY_TOKENS {
            break;
        }
        token_arr[token_count] = tok;
        token_count += 1;
    }
    if token_count == 0 {
        return 0;
    }
    let tokens = &token_arr[..token_count];

    let mut matches: Vec<(i32, u32, u32)> = Vec::new();
    for (idx, entry) in state.entries.iter().enumerate() {
        let score = score_entry(&state.arena, entry, tokens);
        if score > 0 {
            if matches.try_reserve(1).is_err() {
                break;
            }
            matches.push((score, entry.title_chars, idx as u32));
        }
    }

    let cmp = |a: &(i32, u32, u32), b: &(i32, u32, u32)| -> Ordering {
        b.0.cmp(&a.0)
            .then_with(|| a.1.cmp(&b.1))
            .then_with(|| {
                let id_a = state.entries[a.2 as usize].id.as_str(&state.arena);
                let id_b = state.entries[b.2 as usize].id.as_str(&state.arena);
                id_a.cmp(id_b)
            })
    };

    if matches.len() > capped_limit {
        matches.select_nth_unstable_by(capped_limit, cmp);
        matches.truncate(capped_limit);
    }
    matches.sort_unstable_by(cmp);

    for (score, _, idx) in matches {
        let id = state.entries[idx as usize].id.as_str(&state.arena);
        if state.result_buf.try_reserve(id.len() + 14).is_err() {
            break;
        }
        state.result_buf.extend_from_slice(id.as_bytes());
        state.result_buf.push(b'\t');
        push_i32(&mut state.result_buf, score);
        state.result_buf.push(b'\n');
    }
    state.result_buf.len()
}

#[inline]
unsafe fn read_utf8_checked<'a>(ptr: *const u8, len: usize, max_len: usize) -> Option<&'a str> {
    if ptr.is_null() || len == 0 || len > max_len {
        return None;
    }
    let addr = ptr as usize;
    addr.checked_add(len)?;
    let bytes = slice::from_raw_parts(ptr, len);
    std::str::from_utf8(bytes).ok()
}

// ============================================================================
// WASM C-ABI Exports (Zero external crates, ~21 KB gzipped, loaded once in SW)
// ============================================================================

/// Allocate `len` bytes in WASM linear memory (capped at 8 MiB). Returns null on invalid/OOM.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 || len > MAX_ALLOC_BYTES {
        return std::ptr::null_mut();
    }
    let Ok(layout) = Layout::from_size_align(len, 1) else {
        return std::ptr::null_mut();
    };
    // SAFETY: layout has non-zero size <= MAX_ALLOC_BYTES and alignment 1.
    unsafe { std_alloc(layout) }
}

/// Free `len` bytes previously returned by `alloc(len)`.
///
/// # Safety
/// `ptr` must have been returned by `alloc(len)` with the exact same `len` and not yet freed.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 || len > MAX_ALLOC_BYTES {
        return;
    }
    if let Ok(layout) = Layout::from_size_align(len, 1) {
        std_dealloc(ptr, layout);
    }
}

/// Persistent 4 KB scratch input buffer pointer (disjoint from EngineState — zero aliasing UB).
#[no_mangle]
pub extern "C" fn scratch_ptr() -> *mut u8 {
    scratch_base_ptr()
}

#[no_mangle]
pub extern "C" fn scratch_cap() -> usize {
    SCRATCH_CAP
}

#[no_mangle]
pub extern "C" fn result_ptr() -> *const u8 {
    with_state(|s| s.result_buf.as_ptr())
}

#[no_mangle]
pub extern "C" fn result_len() -> usize {
    with_state(|s| s.result_buf.len())
}

/// Index bookmarks encoded as UTF-8 lines: `id\ttitle\turl\tfolderPath\n`.
///
/// # Safety
/// `ptr` must point to `len` valid readable bytes in WASM linear memory (or be null/0 to clear).
#[no_mangle]
pub unsafe extern "C" fn index_bookmarks(ptr: *const u8, len: usize) -> u32 {
    with_state(|state| {
        if ptr.is_null() || len == 0 {
            state.arena.clear();
            state.entries.clear();
            shrink_index_if_oversized(state);
            return 0;
        }
        let Some(raw) = read_utf8_checked(ptr, len, MAX_ALLOC_BYTES) else {
            return 0;
        };
        parse_and_store_index(state, raw)
    })
}

/// Search indexed bookmarks and write `id\tscore\n` rows to result buffer.
///
/// # Safety
/// `ptr` must point to `len` valid readable bytes in WASM linear memory.
#[no_mangle]
pub unsafe extern "C" fn search_bookmarks(ptr: *const u8, len: usize, limit: usize) -> usize {
    with_state(|state| {
        let Some(query) = read_utf8_checked(ptr, len, MAX_QUERY_BYTES) else {
            state.result_buf.clear();
            return 0;
        };
        run_search_into(state, query, limit)
    })
}

/// Normalize a URL and write the normalized UTF-8 string into result buffer.
///
/// # Safety
/// `ptr` must point to `len` valid readable bytes in WASM linear memory.
#[no_mangle]
pub unsafe extern "C" fn normalize_url(ptr: *const u8, len: usize) -> usize {
    with_state(|state| {
        let Some(url) = read_utf8_checked(ptr, len, MAX_URL_BYTES) else {
            state.result_buf.clear();
            return 0;
        };
        if state.result_buf.capacity() > 65_536 {
            state.result_buf.shrink_to(4096);
        }
        normalize_url_into(url, &mut state.result_buf);
        state.result_buf.len()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn normalize_helper(input: &str) -> String {
        let mut buf = Vec::new();
        normalize_url_into(input, &mut buf);
        String::from_utf8(buf).unwrap()
    }

    #[test]
    fn test_normalize_url_and_root_query() {
        assert_eq!(
            normalize_helper("https://GitHub.com:443/antigravity/repo/#readme"),
            "https://github.com/antigravity/repo"
        );
        assert_eq!(
            normalize_helper("http://example.com:80/"),
            "http://example.com"
        );
        assert_eq!(
            normalize_helper("https://example.com?a=1"),
            "https://example.com/?a=1"
        );
        assert_eq!(
            normalize_helper("https://docs.google.com/document/d/123?tab=t.0#heading=1"),
            "https://docs.google.com/document/d/123?tab=t.0"
        );
    }

    #[test]
    fn test_extract_host_ipv6_userinfo_and_query() {
        let mut s = EngineState::new();
        let s1 = push_span(&mut s.arena, "https://www.example.com?foo=1", true);
        assert_eq!(extract_host_span(&s.arena, s1).as_str(&s.arena), "example.com");

        let s2 = push_span(&mut s.arena, "http://[::1]:8080/api", true);
        assert_eq!(extract_host_span(&s.arena, s2).as_str(&s.arena), "[::1]");

        let s3 = push_span(&mut s.arena, "https://user:pass@sub.example.com:8443/x", true);
        assert_eq!(extract_host_span(&s.arena, s3).as_str(&s.arena), "sub.example.com");
    }

    #[test]
    fn test_fuzzy_search_ranking_unicode_and_oversized_utf8_query() {
        let mut s = EngineState::new();
        let tsv = [
            "1\tgithub pull requests\thttps://github.com/pulls\twork/dev",
            "2\tgoogle docs\thttps://docs.google.com\twork",
            "3\trust documentation\thttps://doc.rust-lang.org\tdev/languages",
            "4\tyoutube\thttps://www.youtube.com\tmedia",
            "5\t東京タワー案内\thttps://tokyotower.jp\t旅行",
            "6\t東の京\thttps://example.jp\t旅行",
        ]
        .join("\n");

        assert_eq!(parse_and_store_index(&mut s, &tsv), 6);

        let len1 = run_search_into(&mut s, "ghpr", 5);
        let res1 = std::str::from_utf8(&s.result_buf[..len1]).unwrap();
        assert!(res1.starts_with("1\t"), "Expected #1 first, got: {res1}");

        let len2 = run_search_into(&mut s, "dev rust", 5);
        let res2 = std::str::from_utf8(&s.result_buf[..len2]).unwrap();
        assert!(res2.starts_with("3\t"), "Expected #3 first, got: {res2}");

        let len3 = run_search_into(&mut s, "東京", 5);
        let res3 = std::str::from_utf8(&s.result_buf[..len3]).unwrap();
        assert!(res3.starts_with("5\t"), "Expected #5 (東京 consecutive) first, got: {res3}");

        // 1500-byte multi-byte CJK query must truncate cleanly on UTF-8 char boundary
        let huge_cjk = "東".repeat(500);
        let _ = run_search_into(&mut s, &huge_cjk, 5);
    }

    #[test]
    fn test_alloc_caps_and_bounds() {
        assert!(alloc(0).is_null());
        assert!(alloc(MAX_ALLOC_BYTES + 1).is_null());
        let ptr = alloc(64);
        assert!(!ptr.is_null());
        unsafe { dealloc(ptr, 64) };
    }
}
