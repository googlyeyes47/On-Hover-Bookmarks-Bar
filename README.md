# Hover Bar — OnHover Bookmarks Bar

A lightweight, zero-breakage, auto-hiding bookmarks bar for **Chrome (Chromium MV3)** — with a modular platform adapter ready for **Firefox (Phase 2)**. Hover the top edge of any webpage to smoothly reveal your real browser bookmarks bar without shifting page layout, hijacking site headers, or bloating tab memory.

---

## Why Hover Bar?

Most bookmarks-bar extensions inject heavy framework bundles (React/Vue) into every tab, place an invisible click-blocking `<div>` over site navbars, or fail on strict-CSP/Trusted Types pages (Gmail, Google Docs, YouTube, GitHub).

**Hover Bar** is engineered from the ground up with a **Hybrid Rust/WASM + Zero-Dependency Vanilla TypeScript** architecture:

- **Zero pre-hover DOM & RAM:** On page load, the content script attaches only passive window listeners — **zero DOM nodes** are mounted until you actually trigger the bar.
- **Single shared Rust/WASM engine:** One compact Rust/WASM binary (`crates/hoverbar-core`, **52.2 KB raw / 21.9 KB gzipped**) runs **once** in the background Service Worker for sub-millisecond bookmark tree indexing, multi-token Unicode/CJK fuzzy search, URL normalization, and deterministic monogram hashing — never duplicated per tab.
- **Zero website breakage:** Closed Shadow DOM, constructable `CSSStyleSheet` (`adoptedStyleSheets`), `px`-only CSS, zero `innerHTML`/`eval`, Top-Layer `popover="manual"`, and background origin-only favicon proxying rendered to Retina `<canvas>` (immune to `img-src 'none'` and `style-src 'none'` CSPs and Trusted Types).
- **Tiny footprint:** The entire built Chrome MV3 extension (content script + background worker + Rust WASM + popup + options + welcome + icons) is **201.6 KB raw / 73.7 KB gzipped**.

---

## Features

### Reveal, Hover Intent & Drag-Bar Pinning
- **Smart Dwell (Default):** Filters accidental upward mouse sweeps toward browser tabs; reveals smoothly only when you intentionally rest at the top edge.
- **Micro-Handle Pull-Down Pill (Optional / Dedicated Mode):** Subtle 44px top-center handle you can hover, pull down, click, or double-click.
- **Edge Bump:** Instant `0 ms` top-edge reveal.
- **Modifier + Hover:** Reveal only while holding `Alt`, `Ctrl`, `Shift`, or `Cmd/Super` at the top edge.
- **Double-Click Bar / Grip Strip to Pin & Hide:** Double-click empty space on the bar or its bottom grip strip to lock it open or tuck it away (configurable **Current Tab** or **Global All Tabs** pin scope).
- **Smart Suppression:** Automatically stays out of the way during fullscreen video/presentations (even when pinned), pointer-lock games, active mouse drags, and active host `<dialog>.showModal()` overlays.

### Full Bookmark Management (Real Two-Way Sync)
- **Live Browser Sync:** Reads and writes directly to Chrome's native `chrome.bookmarks` tree — instant two-way sync across all tabs.
- **Cascading Nested Folders:** Multi-level dropdown folders with **safe-triangle** pointer tolerance and automatic viewport flip/clamping.
- **Dynamic Overflow Menu (`»`):** Single batched Read/Write layout engine moves overflowing items cleanly into `»` without layout thrashing.
- **Workspace Folder Switcher:** Switch the bar's active folder on the fly across up to 12 selected bookmark folders.
- **Drag-and-Drop:** Reorder bookmarks on the bar or inside submenus, drop into spring-loaded folders, or drag any link from a webpage straight to the top edge to save it.
- **Right-Click Context Menu & Inline Modal Editor:** Open in new tab/window/incognito, edit title/URL, add page/folder, copy URL, or delete with a **5-second Undo toast** (backed by `chrome.storage.session`, pauses countdown on hover/focus).
- **Instant Fuzzy Search (`/`):** Sub-millisecond Rust/WASM fuzzy search across titles, URLs, and folder paths (ASCII & Unicode/CJK).
- **Toolbar Popup (`Alt+B`):** Full bookmark browser, instant search, and per-site rule selector — works seamlessly on restricted pages (`chrome://`, Chrome Web Store, New Tab Page).

### Visual Fidelity, Customization & Accessibility
- **Themes & Styles:** Native Chrome Light/Dark (auto-follows system theme) and **Frosted Glass** (`backdrop-filter`) mode.
- **Density Modes:** `Native` (icon + title), `Compact`, `Icon-Only`, and `Adaptive` (dynamically shrinks labels before overflowing).
- **Zoom & RTL Resilience:** Automatically counter-scales browser zoom (`50%–300%`) and isolates layout direction on `dir="rtl"` pages.
- **Per-Site Rules:** Configure `Default`, `Pinned Open`, `Modifier + Hover`, or `Disabled` per domain (with subdomain inheritance) from the popup or Options page, plus JSON export/import.
- **WCAG AA & Keyboard Accessibility:**
  - Mathematically verified `>= 4.70:1` monogram contrast across all 360 hues and `>= 5.80:1` accent text contrast in light & dark themes.
  - `@media (forced-colors: active)` Windows High Contrast support and `@media (prefers-reduced-motion: reduce)` support.
  - Full roving `tabindex`, menu arrow navigation, Combobox/Listbox ARIA, and inline `role="alert"` dialog errors.

---

## Keyboard & Mouse Shortcuts

| Action | Shortcut / Gesture |
| :--- | :--- |
| Toggle Hover Bar (or open Popup on restricted pages) | `Alt+B` *(customizable at `chrome://extensions/shortcuts`)* |
| Pin / Unpin Hover Bar | `Alt+Shift+P` or **Double-click** bar empty space / bottom grip strip |
| Open Inline Fuzzy Search | `/` *(active when bar is focused or transiently open; never hijacks host `/` when pinned)* |
| Open Bookmark in Current Tab | `Click` or `Enter` |
| Open Bookmark in Background Tab | `Middle-Click`, `Ctrl/Cmd+Click`, or `Ctrl/Cmd+Enter` |
| Open Bookmark in Foreground Tab | `Ctrl/Cmd+Shift+Click` or `Ctrl/Cmd+Shift+Enter` |
| Open Bookmark in New Window | `Shift+Click` or `Shift+Enter` |
| Open All Bookmarks in a Folder | `Middle-Click` folder *(prompts confirmation when >10 tabs)* |
| Navigate Bar & Menus | `ArrowLeft` / `ArrowRight` / `ArrowUp` / `ArrowDown` / `Home` / `End` |
| Close Menu Level / Search / Bar | `Escape` |
| Hide Chrome's Built-in Bookmarks Bar | `Ctrl+Shift+B` (`Cmd+Shift+B` on macOS) — stays visible on New Tab Pages |

---

## Quick Start (Build & Load Unpacked in Chrome)

### Prerequisites
- **Node.js** 22+ and **pnpm** 10+
- **Rust** toolchain (`rustup`, `cargo`) with the WebAssembly target installed:
  ```bash
  rustup target add wasm32-unknown-unknown
  ```
- *(Optional)* `wasm-opt` (from Binaryen) for an additional ~15–25% WASM binary size reduction.

### Build
```bash
pnpm install
pnpm run build:chrome
```

### Load in Chrome / Chromium
1. Open `chrome://extensions` in Chrome, Brave, Edge, Arc, or Vivaldi.
2. Toggle **Developer mode** ON (top right).
3. Click **Load unpacked** and select the generated `dist/chrome` directory.
4. Press `Ctrl+Shift+B` (`Cmd+Shift+B` on macOS) to hide the built-in bookmarks bar.
5. Move your cursor to the top edge of any webpage (or the Welcome playground tab that opens on install) to try **Hover Bar**!

---

## Architecture

```mermaid
flowchart TB
    subgraph Page["Web Page (Per Tab — Zero DOM until first hover)"]
        CS["src/content/index.ts\nPassive window pointermove + Intent FSM"]
        UI["src/content/bar-ui.ts\nClosed Shadow DOM + Top-Layer popover\nBatched layout + Delegated menus + Canvas favicons"]
        CS -- "Lazy mount on first reveal" --> UI
    end

    subgraph SW["Background Service Worker (Single Shared Instance)"]
        BG["src/background/index.ts\nBookmark Tree Cache + Origin-Only Favicon Proxy\nSession Undo Store + Broadcast Dedup"]
        WASM["crates/hoverbar-core (Rust → WASM)\nArena Index + Fuzzy Search + URL Normalizer\nDisjoint Scratch Cell (Zero UB)"]
        BG <--> WASM
    end

    subgraph Pages["Extension Pages (Strict CSP)"]
        POP["src/popup/*\nToolbar Popup & Quick Search"]
        OPT["src/options/*\nSettings, Workspaces & Site Rules"]
        WEL["src/welcome/*\nInteractive Onboarding Playground"]
    end

    UI <--> |"Typed chrome.runtime RPC\n(sender.id verified)"| BG
    POP & OPT & WEL <--> BG
```

### Repository Structure
```text
.
├── .github/workflows/ci.yml  # CI: Biome, TypeScript, Rust Clippy, Cargo, Vitest & Chrome E2E
├── crates/hoverbar-core/     # Zero-dependency Rust/WASM search, URL normalization & hue hashing crate
│   ├── Cargo.toml
│   ├── Cargo.lock
│   └── src/lib.rs
├── manifests/
│   └── chrome.json           # Strict Chrome MV3 manifest (0 web_accessible_resources)
├── scripts/
│   ├── build-wasm.mjs        # Compiles hoverbar-core -> public/wasm/hoverbar_core.wasm
│   ├── generate-icons.mjs    # Deterministically generates 16/32/48/128 PNG icons
│   └── build-extension.mjs   # esbuild TS + CSS minification -> dist/chrome
├── src/
│   ├── background/index.ts   # MV3 service worker, RPC router, favicon proxy, Undo store
│   ├── content/
│   │   ├── index.ts          # Lightweight pre-hover bootstrap & suppression monitors
│   │   ├── bar-ui.ts         # Closed Shadow DOM bar, cascading menus, search, dialogs
│   │   └── styles.shadow.css # px-only Shadow DOM styles (minified into content.js)
│   ├── options/              # Settings, workspaces, per-site rules, JSON import/export
│   ├── platform/             # Browser adapter abstraction (Chrome MV3 ready for Firefox MV3)
│   ├── popup/                # Toolbar popup & restricted-page fallback
│   ├── shared/               # Types, sanitization/security validators, intent FSM, WASM client, DOM helpers
│   └── welcome/              # Interactive first-run playground
├── tests/
│   ├── unit/                 # Vitest unit tests (intent FSM, settings/WCAG/security, WASM bridge)
│   └── e2e/                  # Playwright live Chromium MV3 strict-CSP & Trusted Types torture tests
├── LICENSE                   # Verbatim PolyForm Noncommercial License 1.0.0
├── NOTICE                    # Mandatory attribution notices & Trademark/Icon reservation
├── COMMERCIAL_LICENSE.md     # Plain-English allowed/prohibited uses & commercial licensing policy
├── CONTRIBUTING.md           # Contribution workflow & Contributor Dual-Licensing Grant
└── SECURITY.md               # Privacy guarantees & defense-in-depth security posture
```

---

## Built Footprint (`dist/chrome`)

| Artifact | Raw Size | Gzipped (level 9) |
| :--- | ---: | ---: |
| `content.js` *(includes minified shadow CSS)* | 77.98 KB | 20.46 KB |
| `wasm/hoverbar_core.wasm` | 52.16 KB | 21.89 KB |
| `background.js` | 24.06 KB | 8.08 KB |
| `options.js` | 15.04 KB | 5.81 KB |
| `popup.js` | 9.78 KB | 3.82 KB |
| `options.css` + `popup.css` + `welcome.css` *(minified)* | 10.03 KB | 3.39 KB |
| Icons + HTML + `manifest.json` + `welcome.js` | 12.57 KB | 10.23 KB |
| **Total Extension** | **201.62 KB** | **73.68 KB** |

---

## Security & Privacy

Hover Bar is **100% local with zero telemetry, zero analytics, and zero external network requests**. See [SECURITY.md](./SECURITY.md) for the full security review posture.

- **Permissions (`manifests/chrome.json`):**
  - `bookmarks` — Read, search, create, edit, reorder, and delete your browser bookmarks.
  - `favicon` — Read cached site favicons locally via Chrome's `/_favicon/` API (proxied **by origin only** — never sending full URLs/paths/tokens).
  - `storage` — Persist your preferences (`chrome.storage.sync` / `local`) and 5-second Undo snapshots (`chrome.storage.session`).
  - `scripting` — Inject the content script into already-open tabs immediately on first install/update so you don't have to reload tabs.
  - `host_permissions` (`http://*/*`, `https://*/*`) — Allow Hover Bar to appear on web pages you browse.
- **Zero `web_accessible_resources`:** Prevents extension fingerprinting by websites.
- **Strict Extension CSP:** `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none';`.
- **XSS & Injection Defense:** Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, or `new Function`; strict `http:` / `https:` URL scheme allowlist; `sender.id === chrome.runtime.id` verification on every RPC; prototype-pollution-safe `Object.create(null)` maps; bubble-phase Shadow DOM event firewall.
- **Sound Rust/WASM Memory Model:** Disjoint `WasmScratchCell` (zero `&mut` aliasing UB), hard allocation caps, checked `try_reserve` OOM guards, and automatic JS fallback re-indexing if a WASM trap ever occurs.

---

## Development & Testing

```bash
# Lint & format check (Biome)
pnpm run lint

# Strict TypeScript type-check
pnpm run typecheck

# Rust Clippy (native + wasm32 target)
cargo clippy --manifest-path crates/hoverbar-core/Cargo.toml --all-targets -- -D warnings
cargo clippy --manifest-path crates/hoverbar-core/Cargo.toml --target wasm32-unknown-unknown -- -D warnings

# Rust unit tests + Chrome build + Vitest unit & WASM bridge tests
pnpm run test

# Live Chromium MV3 Playwright E2E torture suite (strict CSP, Trusted Types, RTL, SVG, RPC security)
pnpm exec playwright install chromium   # first time only
pnpm run test:e2e
```

---

## Roadmap

- [x] **Phase 1 — Chrome / Chromium MV3:** Full v1 feature set, Rust/WASM search engine, strict-CSP/Trusted Types E2E verification, 50/50 QA & Release Security audit.
- [ ] **Phase 2 — Firefox MV3 WebExtension:** Dedicated Firefox platform adapter (`src/platform/firefox.ts`), Firefox manifest, Mozilla Add-ons (AMO) packaging, and Firefox E2E verification.

---

## License & Commercial Use

Copyright (c) 2026 **googlyeyes47**.

- **License:** [PolyForm Noncommercial License 1.0.0](./LICENSE) (`PolyForm-Noncommercial-1.0.0`).
- **Required Notices & Trademarks:** See [`NOTICE`](./NOTICE). All copies and noncommercial derivatives must retain the license and `Required Notice:` lines and use a distinct name and icon.
- **No Commercial Use or Resale:** You may use, inspect, and modify Hover Bar for personal, educational, research, and other noncommercial purposes. **You may NOT alter and sell Hover Bar, republish monetized/clone store listings, or incorporate any portion of this codebase into a paid or commercial product** without a separate written commercial license — see [`COMMERCIAL_LICENSE.md`](./COMMERCIAL_LICENSE.md).
- **Contributions:** Pull requests are subject to the Contributor Dual-Licensing Grant in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

