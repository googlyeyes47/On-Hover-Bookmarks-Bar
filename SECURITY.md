# Security Policy & Architecture

## Privacy & Zero-Telemetry Guarantee
Hover Bar is **100% local**:
- Zero external network requests, analytics, crash reporters, or telemetry.
- All bookmark indexing, fuzzy search, and settings storage stay strictly on-device.
- Chrome's local `/_favicon/` API is called **origin-only** (`https://example.com`) inside the Background Service Worker so full URL paths, query strings, and tokens are never passed to favicon lookups.

## Defense-in-Depth Controls
- **Zero `web_accessible_resources`:** Websites cannot probe or fingerprint Hover Bar via `chrome-extension://` URLs.
- **Strict Extension CSP:** `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: chrome:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none';` (`chrome:` is used exclusively by the ephemeral `offscreen.html` icon rasterizer to load `chrome://extension-icon/*` for strict-CSP `<canvas>` rendering).
- **Opt-In Extensions Access & Self-Protection:** `management` and `offscreen` are strictly `optional_permissions` (zero install-time warnings). Extension options/homepage/details URLs are resolved and validated strictly server-side from `chrome.management.get(id)` (never client-supplied), self-disable/self-uninstall and enterprise-managed policy mutations are rejected, `chrome.management.uninstall` always enforces `{ showConfirmDialog: true }`, and `offscreen.html` auto-closes after `2 s` idle.
- **Zero Unsafe DOM/JS Sinks:** No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, or `new Function` anywhere in `src/`, and zero `<img>` tags in host-page Shadow DOM. Fully compatible with strict Trusted Types pages.
- **Strict URL Allowlist:** Only `http:` and `https:` URLs are accepted when opening, creating, updating, or dropping bookmarks (`javascript:`, `data:`, `file:`, `vbscript:`, `chrome:` are rejected); extension options pages additionally require `chrome-extension://<id>/...` validation.
- **Closed Shadow DOM + Event Firewall:** Host page scripts cannot inspect Shadow DOM contents or observe keystrokes, clipboard actions, or drag events inside the bar.
- **IPC Trust Boundaries:** Every runtime message handler verifies `sender.id === chrome.runtime.id`, rejects root node (`"0"`) mutations, restricts `UPDATE_SETTINGS` to extension pages (exposing only narrowly allowlisted `SET_EXTENSIONS_UI_PREF` to content scripts), and enforces `pinScope === "global"` on `SET_GLOBAL_PIN`.
- **Memory-Safe Rust/WASM Engine:** Disjoint scratch buffer cell eliminates mutable aliasing UB; bounded allocations (`MAX_INDEX_BYTES = 16 MiB`, `MAX_ENTRIES = 65,536`, `MAX_QUERY_BYTES = 1024`) and checked `try_reserve` prevent OOM panics, with automatic JS fallback on `WebAssembly.RuntimeError`.

## Reporting a Vulnerability
If you discover a security issue, please open a private security advisory on GitHub (Security → Advisories → Report a vulnerability) rather than posting exploit details in a public issue.
