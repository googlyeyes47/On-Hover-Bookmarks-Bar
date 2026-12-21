# Hover Bar — OnHover Bookmarks Bar

A lightweight, zero-breakage, auto-hiding bookmarks bar for **Chrome (Chromium MV3)** — with a modular platform adapter ready for **Firefox (Phase 2)**. Hover the top edge of any webpage to smoothly reveal your real browser bookmarks bar without shifting page layout, hijacking site headers, or bloating tab memory.

---

## Why Hover Bar?

Most bookmarks-bar extensions inject heavy framework bundles (React/Vue) into every tab, place an invisible click-blocking `<div>` over site navbars, or fail on strict-CSP/Trusted Types pages (Gmail, Google Docs, YouTube, GitHub).

**Hover Bar** is engineered from the ground up with a **Hybrid Rust/WASM + Zero-Dependency Vanilla TypeScript** architecture:

- **Zero pre-hover DOM & RAM:** On page load, the content script attaches only passive window listeners — **zero DOM nodes** are mounted until you actually trigger the bar.
- **Single shared Rust/WASM engine:** One compact Rust/WASM binary (`crates/hoverbar-core`, **54.6 KB raw / 22.9 KB gzipped**) runs **once** in the background Service Worker for sub-millisecond bookmark tree indexing, multi-token Unicode/CJK fuzzy search with UTF-16 highlight spans, incremental local frecency boosts, URL normalization, and deterministic monogram hashing — never duplicated per tab.
- **Zero website breakage:** Closed Shadow DOM, constructable `CSSStyleSheet` (`adoptedStyleSheets`), `px`-only CSS, zero `innerHTML`/`eval`, Top-Layer `popover="manual"`, and background origin-only favicon proxying rendered to Retina `<canvas>` (immune to `img-src 'none'` and `style-src 'none'` CSPs and Trusted Types).
- **Tiny footprint:** The entire built Chrome MV3 extension (content script + background worker + Rust WASM + 6-tab Settings app with live Shadow DOM preview + upgraded popup + welcome playground + icons) is **382.9 KB raw / 120.7 KB gzipped** (`content.js` is just **28.9 KB gzipped**).

---

## Features

### Reveal, Hover Intent & Drag-Bar Pinning
- **Smart Dwell (Default):** Filters accidental upward mouse sweeps toward browser tabs; reveals smoothly only when you intentionally rest at the top edge.
- **Micro-Handle Pull-Down Pill (Optional / Dedicated Mode):** Subtle 44px top-center handle you can hover, pull down, click, or double-click.
- **Edge Bump:** Instant `0 ms` top-edge reveal.
- **Modifier + Hover:** Reveal only while holding `Alt`, `Ctrl`, `Shift`, or `Cmd/Super` at the top edge.
- **Double-Click Bar / Grip Strip to Pin & Hide:** Double-click empty space on the bar or its bottom grip strip to lock it open or tuck it away (configurable **Current Tab** or **Global All Tabs** pin scope), or toggle Pin directly from the Toolbar Popup.
- **Smart Suppression & Live Sync:** Automatically hides during fullscreen video/presentations (even when pinned), pointer-lock games, active mouse drags, and active host `<dialog>.showModal()` overlays; syncs `+ / ★` bookmark status live across SPA route changes (GitHub, YouTube, Gmail).

### Visual Design, Drop Shadows & Deep Customization
- **Multi-Layered Drop Shadows:** Choose `None`, `Subtle`, `Elevated` (default), or `Dramatic` — composed with dual-layer contact + ambient shadows and translucent specular bevels on the bar, floating pill, cascading menus, search panel, dialogs, and toast.
- **Bar Layouts & Alignment:** Switch between **Edge-to-Edge** full-width bar and **Floating Pill Dock** (auto-closes cleanly on miss-exit), with `Start`, `Center`, or `Space-Between` alignment.
- **Themes, Frosted Glass & High-Contrast:** `Auto` / `Light` / `Dark` themes paired with `Native Chrome`, `Frosted Glass` (configurable blur `4–32 px`, opacity `60–96%`, `Neutral` / `Accent` / `Warm` glass tint, and optional hairline border), or `High-Contrast` styling.
- **WCAG-Verified Accent Color System:** 7 curated accent presets plus a **Custom Hex Color Picker** with live contrast badge — mathematically derives `>= 4.50:1` foreground and `>= 4.70:1` text tokens across all 16.7M hex colors.
- **Fine-Grained Sizing & Geometry:** Customize font size (`11–16 px`), favicon size (`12–20 px`), corner radius (`0–16 px`), density (`Native`, `Compact`, `Icon-Only`, `Adaptive`), and optional **Folder Item-Count Badges** (`12`, `99+`).
- **6-Tab Settings App with Sticky Live Preview:** Includes **5 curated 1-click presets** (*Chrome Native*, *Floating Glass*, *Minimal Icon Dock*, *Crisp High-Contrast*, *Compact Power*), a real Shadow DOM live preview with Light/Dark/Gradient backdrops and *Test Reveal*, cross-section `/` search filter, inline Per-Site Rules editing, and a live keyboard shortcuts viewer.

### Full Bookmark Management (Real Two-Way Sync)
- **Live Browser Sync:** Reads and writes directly to Chrome's native `chrome.bookmarks` tree — instant two-way sync across all tabs.
- **Cascading Nested Folders & Overflow Modes:** Multi-level dropdown folders with **safe-triangle** pointer tolerance and viewport clamping; choose between classic **Overflow Menu (`»`)** or **Horizontal Wheel Scroll** with edge fade cues.
- **Power Actions with 5-Second Undo:**
  - **One-Click Folder Sort:** Sorts any folder A–Z (folders first, numeric collation, separator-preserving) with 5-second Undo.
  - **Bookmark All Open Tabs in Window:** Saves all open web tabs into a new folder with **zero extra manifest permissions**, automatic deduplication, and 5-second Undo.
  - **Quick-Bookmark Folder Picker:** Right-click `+` (or set *Choose Folder* mode) to pick a destination folder immediately; move existing bookmarks directly inside the Edit dialog.
- **Flexible Click & Tooltip Controls:** Configure default click action (`Current Tab`, `Background Tab`, `Foreground Tab` with smart `Ctrl/Cmd` inversion), auto-hide on background open, customizable bulk-open warning threshold, and tooltip mode (`Title + URL`, `Title Only`, or `Off`).
- **Workspace Folder Switcher:** Switch the bar's active folder on the fly across up to 12 selected bookmark folders.
- **Drag-and-Drop:** Reorder bookmarks on the bar or inside submenus, drop into spring-loaded folders, or drag any link from a webpage straight to the top edge to save it.
- **Instant Fuzzy Search (`/`), Frecency & `<mark>` Highlights:** Sub-millisecond Rust/WASM fuzzy search across titles, URLs, and folder paths (ASCII & Unicode/CJK) with UTF-16 `<mark>` match highlighting, right-click context menu on results, and optional **local-only EWMA Frecency ranking** (strictly disabled in Incognito, one-click reset).
- **Upgraded Toolbar Popup (`Alt+B`):** Elevated card UI with collapsible **Quick Appearance Drawer** (Theme / Style / Shadow), active-tab **Pin/Unpin**, **1-Click Bookmark / Quick Editor**, `<mark>` search highlights, folder badges, and per-site rule selector — works seamlessly on restricted pages (`chrome://`, Chrome Web Store, New Tab Page).

### Accessibility & Internationalization
- **Zoom & RTL Resilience:** Automatically counter-scales browser zoom (`50%–300%`) and isolates layout direction on `dir="rtl"` pages.
- **Per-Site Rules:** Configure `Default`, `Pinned Open`, `Modifier + Hover`, or `Disabled` per domain (with subdomain inheritance) from the popup or Options page, plus JSON export/import.
- **WCAG AA/AAA & Keyboard Accessibility:**
  - Mathematically verified `>= 4.70:1` monogram & accent text contrast, `>= 4.50:1` checked switch & button contrast across every preset and custom hex.
  - `@media (forced-colors: active)` Windows High Contrast, `@media (prefers-reduced-motion: reduce)`, and `@media (prefers-reduced-transparency: reduce)` support.
  - Full roving `tabindex`, menu arrow navigation, Combobox/Listbox ARIA, focus restoration across menus/dialogs, and inline `role="alert"` dialog errors.

---

## Keyboard & Mouse Shortcuts

| Action | Shortcut / Gesture |
| :--- | :--- |
| Toggle Hover Bar (or open Popup on restricted pages) | `Alt+B` *(customizable at `chrome://extensions/shortcuts`)* |
| Pin / Unpin Hover Bar | `Alt+Shift+P` or **Double-click** bar empty space / bottom grip strip |
| Open Inline Fuzzy Search | `/` *(active when bar is focused or transiently open; never hijacks host `/` when pinned)* |
| Open Bookmark (Default Action) | `Click` or `Enter` *(configurable: Current / Background / Foreground)* |
| Open Bookmark in Background / Inverted Tab | `Middle-Click`, `Ctrl/Cmd+Click`, or `Ctrl/Cmd+Enter` |
| Open Bookmark in Foreground Tab | `Ctrl/Cmd+Shift+Click` or `Ctrl/Cmd+Shift+Enter` |
| Open Bookmark in New Window | `Shift+Click` or `Shift+Enter` |
| Open All Bookmarks in a Folder | `Middle-Click` folder *(customizable warning threshold; capped at 50 tabs)* |
| Quick-Bookmark to Specific Folder | **Right-Click** `+` button *(or switch Quick-Bookmark Mode to Choose Folder)* |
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
        UI["src/content/bar-ui.ts\nClosed Shadow DOM + Top-Layer popover\nBatched layout + Wheel scroll + Canvas favicons"]
        CS -- "Lazy mount on first reveal" --> UI
    end

    subgraph SW["Background Service Worker (Single Shared Instance)"]
        BG["src/background/index.ts\nBookmark Tree Cache + Origin-Only Favicon Proxy\nLocal Frecency (Incognito-Safe) + Session Undo Store"]
        WASM["crates/hoverbar-core (Rust → WASM)\nArena Index + Fuzzy Search + UTF-16 Highlights\nIncremental Boosts + URL Normalizer (Zero UB)"]
        BG <--> WASM
    end

    subgraph Pages["Extension Pages (Strict CSP)"]
        POP["src/popup/*\nElevated Popup, Quick Drawer & Pin Control"]
        OPT["src/options/*\n6-Tab Settings App + Sticky Shadow DOM Live Preview"]
        WEL["src/welcome/*\nInteractive Onboarding Playground"]
    end

    UI <--> |"Typed chrome.runtime RPC\n(sender.id verified)"| BG
    POP & OPT & WEL <--> BG
```

### Repository Structure
```text
.
├── crates/hoverbar-core/     # Zero-dependency Rust/WASM search, UTF-16 highlights, boosts, URL & hue crate
│   ├── Cargo.toml
│   ├── Cargo.lock
│   └── src/lib.rs
├── manifests/
│   └── chrome.json           # Strict Chrome MV3 manifest (0 web_accessible_resources, 0 extra permissions)
├── scripts/
│   ├── build-wasm.mjs        # Compiles hoverbar-core -> public/wasm/hoverbar_core.wasm
│   ├── generate-icons.mjs    # Deterministically generates 16/32/48/128 PNG icons
│   └── build-extension.mjs   # esbuild TS + CSS minification -> dist/chrome
├── src/
│   ├── background/index.ts   # MV3 service worker, RPC router, favicon proxy, frecency, sort/bulk-save, Undo
│   ├── content/
│   │   ├── index.ts          # Lightweight pre-hover bootstrap & suppression monitors
│   │   ├── bar-ui.ts         # Closed Shadow DOM bar, floating pill, menus, search, dialogs
│   │   └── styles.shadow.css # px-only Shadow DOM styles, drop shadows & glass tokens (minified into content.js)
│   ├── options/              # 6-tab Settings app, sticky live preview, presets, custom WCAG accent, site rules
│   ├── platform/             # Browser adapter abstraction (Chrome MV3 ready for Firefox MV3)
│   ├── popup/                # Elevated toolbar popup, quick appearance drawer, pin toggle, quick bookmark/edit
│   ├── shared/               # Types, presets, WCAG accent derivation, security validators, intent FSM, WASM client
│   └── welcome/              # Interactive first-run playground
├── tests/
│   ├── unit/                 # Vitest unit tests (intent FSM, settings/WCAG/presets/security, WASM & fallback)
│   └── e2e/                  # Playwright live Chromium MV3 strict-CSP & Trusted Types torture tests
├── LICENSE                   # Verbatim PolyForm Noncommercial License 1.0.0
├── NOTICE                    # Mandatory attribution notices & Trademark/Icon reservation
├── COMMERCIAL_LICENSE.md     # Plain-English allowed/prohibited uses & commercial licensing policy
├── CONTRIBUTING.md           # Contribution workflow & Contributor Dual-Licensing Grant
└── SECURITY.md               # Privacy guarantees & defense-in-depth security posture
```

---

## Built Footprint (`dist/chrome` — v1.2.0)

| Artifact | Raw Size | Gzipped (level 9) |
| :--- | ---: | ---: |
| `content.js` *(includes minified shadow CSS)* | 114.84 KB | 28.87 KB |
| `options.js` *(6-tab Settings + Shadow DOM live preview)* | 91.35 KB | 25.47 KB |
| `wasm/hoverbar_core.wasm` | 54.62 KB | 22.86 KB |
| `background.js` | 35.96 KB | 11.59 KB |
| `popup.js` | 24.31 KB | 8.88 KB |
| `options.css` + `popup.css` + `welcome.css` *(minified)* | 37.49 KB | 8.50 KB |
| Icons + HTML + `manifest.json` + `welcome.js` | 24.35 KB | 14.57 KB |
| **Total Extension** | **382.92 KB** | **120.74 KB** |

---

## Security & Privacy

Hover Bar is **100% local with zero telemetry, zero analytics, and zero external network requests**. See [SECURITY.md](./SECURITY.md) for the full security review posture.

- **Permissions (`manifests/chrome.json`):**
  - `bookmarks` — Read, search, create, edit, reorder, sort, and delete your browser bookmarks.
  - `favicon` — Read cached site favicons locally via Chrome's `/_favicon/` API (proxied **by origin only** — never sending full URLs/paths/tokens).
  - `storage` — Persist your preferences (`chrome.storage.sync` / `local`), local-only frecency history (strictly skipped in Incognito), and 5-second Undo snapshots (`chrome.storage.session`).
  - `scripting` — Inject the content script into already-open tabs immediately on first install/update so you don't have to reload tabs.
  - `host_permissions` (`http://*/*`, `https://*/*`) — Allow Hover Bar to appear on web pages you browse (also powers *Bookmark All Open Tabs* with zero extra permissions).
- **Zero `web_accessible_resources`:** Prevents extension fingerprinting by websites.
- **Strict Extension CSP:** `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none';`.
- **XSS & Injection Defense:** Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, or `new Function`; strict `http:` / `https:` URL scheme allowlist; `sender.id === chrome.runtime.id` verification on every RPC; prototype-pollution-safe `Object.create(null)` maps; bubble-phase Shadow DOM event firewall.
- **Incognito Privacy Defense-in-Depth:** Frecency recording fails closed in both the Popup and background Service Worker whenever an Incognito tab or window is active.
- **Sound Rust/WASM Memory Model:** Disjoint `WasmScratchCell` (zero `&mut` aliasing UB), hard allocation caps, checked `try_reserve` OOM guards, finite boost clamping, and automatic JS fallback re-indexing if a WASM trap ever occurs.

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

- [x] **Phase 1 — Chrome / Chromium MV3 (v1.2.0):** Drop shadows, Floating Pill dock, WCAG custom accents, 6-tab Settings app with live Shadow DOM preview & presets, horizontal wheel scroll, undoable folder sort, zero-extra-permission Bookmark All Open Tabs, local frecency + Rust/WASM UTF-16 `<mark>` highlights, upgraded Popup, strict-CSP/Trusted Types E2E verification, and verified **50/50** QA & Release Security sign-off.
- [ ] **Phase 2 — Firefox MV3 WebExtension:** Dedicated Firefox platform adapter (`src/platform/firefox.ts`), Firefox manifest, Mozilla Add-ons (AMO) packaging, and Firefox E2E verification.

---

## License & Commercial Use

Copyright (c) 2026 **googlyeyes47**.

- **License:** [PolyForm Noncommercial License 1.0.0](./LICENSE) (`PolyForm-Noncommercial-1.0.0`).
- **Required Notices & Trademarks:** See [`NOTICE`](./NOTICE). All copies and noncommercial derivatives must retain the license and `Required Notice:` lines and use a distinct name and icon.
- **No Commercial Use or Resale:** You may use, inspect, and modify Hover Bar for personal, educational, research, and other noncommercial purposes. **You may NOT alter and sell Hover Bar, republish monetized/clone store listings, or incorporate any portion of this codebase into a paid or commercial product** without a separate written commercial license — see [`COMMERCIAL_LICENSE.md`](./COMMERCIAL_LICENSE.md).
- **Contributions:** Pull requests are subject to the Contributor Dual-Licensing Grant in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

