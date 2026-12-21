# Hover Bar — OnHover Bookmarks Bar

A lightweight, zero-breakage, auto-hiding bookmarks bar for **Chrome (Chromium MV3)** — with a modular platform adapter ready for **Firefox (Phase 2)**. Hover the top edge of any webpage to smoothly reveal your real browser bookmarks bar without shifting page layout, hijacking site headers, or bloating tab memory.

---

## Why Hover Bar?

Most bookmarks-bar extensions inject heavy framework bundles (React/Vue) into every tab, place an invisible click-blocking `<div>` over site navbars, or fail on strict-CSP/Trusted Types pages (Gmail, Google Docs, YouTube, GitHub).

**Hover Bar** is engineered from the ground up with a **Hybrid Rust/WASM + Zero-Dependency Vanilla TypeScript** architecture:

- **Zero pre-hover DOM & RAM:** On page load, the content script attaches only passive window listeners — **zero DOM nodes** are mounted until you actually trigger the bar.
- **Single shared Rust/WASM engine:** One compact Rust/WASM binary (`crates/hoverbar-core`, **54.6 KB raw / 22.9 KB gzipped**) runs **once** in the background Service Worker for sub-millisecond bookmark tree indexing, multi-token Unicode/CJK fuzzy search with UTF-16 highlight spans, incremental local frecency boosts, URL normalization, and deterministic monogram hashing — never duplicated per tab.
- **Zero website breakage:** Closed Shadow DOM, constructable `CSSStyleSheet` (`adoptedStyleSheets`), `px`-only CSS, zero `innerHTML`/`eval`, Top-Layer `popover="manual"`, and background origin-only favicon proxying rendered to Retina `<canvas>` (immune to `img-src 'none'` and `style-src 'none'` CSPs and Trusted Types).
- **Tiny footprint:** The entire built Chrome MV3 extension (content script + background worker + ephemeral offscreen icon rasterizer + Rust WASM + 6-tab Settings Studio with live Shadow DOM preview & dropdown/context-menu sync + dual-mode Bookmarks/Extensions popup + interactive welcome playground + icons) is **715.7 KB raw / 188.7 KB gzipped** (`content.js` is just **50.1 KB gzipped**).

---

## Features

### On-Hover Expanding Extensions List (v1.6.0)
- **Expand Your Installed Extensions on Hover:** Hover the puzzle-piece **Extensions** button on the bar — or optionally enable the **Top-Right Corner Direct Hover** trigger (top-right `120 px` edge zone) — to smoothly unfold a live, theme-matched dropdown of your installed Chrome extensions with safe-triangle pointer tolerance and `180 ms` grace timing.
- **Zero Extra Install-Time Warnings (Opt-In Optional Permissions):** Uses Chrome MV3 `"optional_permissions": ["management", "offscreen"]` so core installation keeps strictly the 4 base permissions with **zero new install warnings**. Unlock live extension access in one click directly from the hover-expanded onboarding card, the Toolbar Popup, or **Settings → Bookmarks & Actions → Hover-Expanding Extensions List** (and revoke at any time).
- **Real Crisp Extension Icons Under Strict `img-src 'none'` CSP:** Uses an ephemeral, auto-closing `offscreen.html` document (`3.5 KB` bundle, closes after `2 s` idle) to rasterize real `chrome://extension-icon/...` artwork to PNG bytes and render via cached `ImageBitmap` on Retina `<canvas>` in closed Shadow DOM — **zero `<img>` tags in host pages** and **zero monogram flash** on reopen or filter.
- **Instant Management, List & Compact Grid Views:** Live search filter, `All | Enabled | Disabled` count tabs, **List** and **Compact Grid** views, instant 1-click enable/disable switches (with built-in self-disable & enterprise-policy protection), quick **Options** button, per-extension right-click context menu (*Enable/Disable*, *Options*, *Details*, *Homepage*, *Copy Extension ID*, *Keyboard Shortcuts*, *Uninstall…* with Chrome confirmation), and direct **Manage All** / **Shortcuts** links.
- **Works Everywhere — Including `chrome://` & New Tab Pages:** The Toolbar Popup (`Alt+B`) includes a 2-pill **Bookmarks | Extensions** mode switcher with unified filter, live toggle switches, and keyboard navigation so you can manage extensions even on pages where content scripts cannot run.
- **Hideable Into Right-Click Bar Menu:** Just like the other right-side bar icons, you can hide the **Extensions** button from the bar and open the Extensions List exclusively from the bookmark bar's right-click context menu.

### Reveal, Hover Intent & Drag-Bar Pinning
- **Smart Dwell (Default):** Filters accidental upward mouse sweeps toward browser tabs; reveals smoothly only when you intentionally rest at the top edge.
- **Micro-Handle Pull-Down Pill (Optional / Dedicated Mode):** Subtle 44px top-center handle with compositor-only hover expansion and 1:1 damped pull-down tracking (zero idle animations).
- **Edge Bump:** Instant `0 ms` top-edge reveal.
- **Modifier + Hover:** Reveal only while holding `Alt`, `Ctrl`, `Shift`, or `Cmd/Super` at the top edge.
- **Double-Click Bar / Grip Strip to Pin & Hide:** Double-click empty space on the bar or its bottom grip strip to lock it open or tuck it away (configurable **Current Tab** or **Global All Tabs** pin scope), or toggle Pin directly from the Toolbar Popup.
- **Smart Suppression & Live Sync:** Automatically hides during fullscreen video/presentations (even when pinned), pointer-lock games, active mouse drags, and active host `<dialog>.showModal()` overlays; syncs `+ / ★` bookmark status live across SPA route changes (GitHub, YouTube, Gmail).

### Individual Right-Side Bar Icons & Right-Click Bar Menu (v1.5.0)
- **Hide Any Right-Side Icon Individually:** Independently show or hide **Extensions**, **Search (`/`)**, **Quick-Bookmark (`+` / `★`)**, **Pin**, and **Settings (`⚙`)** from **Settings → Bookmarks & Actions → Right-Side Bar Icons** (with miniature icon-well toggles, live visibility counter, and 1-click **Show All / Hide All**).
- **Exclusive Right-Click Context Menu Exposure:** Any icon you hide from the bar automatically moves into the bookmark bar's right-click context menu — with its live icon, active state (*Edit page bookmark…* / *Unpin bar*), and shortcut hint (`/` or `Alt+Shift+P`). Still-visible icons never clutter or duplicate the context menu.
- **Zero-Pixel Reclamation & Anti-Lockout:** Hiding all right-side icons collapses `.hb-actions` to `0 px` so bookmarks immediately reclaim 100% of horizontal bar space with exact center/space-between symmetry. Even on a 100%-full bar, right-clicking either empty bar space/grip strip OR any bookmark/folder on the bar (or pressing `Shift+F10` / `ContextMenu`) exposes all hidden actions cleanly — plus live **Right-Click Menu** preview right inside Settings Studio.

### Browser Theme Matching, Materials & Custom Sizing (v1.4.0)
- **4-Layer Browser Theme Matching (Zero Extra Permissions):**
  - **1-Click Chrome Toolbar Eyedropper:** Uses the native browser `EyeDropper` API to sample any pixel directly off your Chrome toolbar or theme frame — instantly deriving a WCAG-verified palette for both the bookmarks bar and all dropdown menus.
  - **Chrome Theme `manifest.json` Importer:** Drop or upload any Chrome Web Store theme's `manifest.json` (parsed 100% locally with strict 256 KB cap and prototype-pollution hardening) to import `toolbar`, `ntp_background`, and `bookmark_text` colors automatically.
  - **10 Curated Browser Theme Swatches:** One-click presets including **Brushed Chrome**, **Brushed Titanium**, *Classic Light*, *Classic Dark*, *Nord Frost*, *Forest Pine*, *Cobalt Steel*, *Warm Sand*, *Anodized Rose*, and *Midnight Ink*.
  - **Automatic `browser.theme` Sync:** Automatically adopts live `browser.theme.getCurrent()` / `onUpdated` colors on Firefox & future Chromium builds without additional permissions.
- **Pure-CSS Procedural Surface Materials (100% Strict-CSP Safe):** Choose **Smooth**, **Brushed Metal** (multi-layer coprime linear grain + machined top/bottom bevels), **Anodized Matte**, **Micro Carbon**, or **Woven Linen** — zero `url()` or `data:image/svg+xml` so it works on strict `img-src 'none'` pages.
- **Synchronized Dropdown Boxes & Dialogs:** Toggle **Match Dropdown Menus & Dialogs** so folder dropdowns, nested submenus, inline search panel, right-click context menus, dialogs, and undo toasts match your bar's exact theme colors, surface material, and polarity-aware accent highlights (with live `Menu` preview pinning right inside Settings).
- **Complete Bar Size, Bookmark Size & Spacing Customization:**
  - **4 Quick Size Scale Presets:** *Compact*, *Standard*, *Comfortable*, and *Large*.
  - **Bookmark Bar Geometry:** Bar Height (`24–56 px`), Bar Max Width (`50–100%`, centered inset on both Edge and Floating layouts), and Bar Horizontal Padding (`4–24 px`).
  - **Bookmark Item Sizing & Spacing:** Font Size (`10–18 px`), Icon Size (`12–24 px`, crisp 48×48 Retina favicons), Item Horizontal Padding (`2–18 px`), Item Max Width (`80–320 px`), and **Spacing Between Bookmarks** (`0–20 px`) — with clip-proof vertical geometry and exact overflow/drag math across every combination.

### Spatial 3D Craft, Unobtrusive Motion & Deep Customization
- **Unobtrusive 3D Spatial Depth (`Flat` | `Subtle` | `Sculpted`):** Precision hardware bevels, calibrated top-edge 3D hinge unfold & floating drop-in settling to exact `transform: none` for 100% razor-sharp resting text, tiered Z0–Z4 elevation shadows across bar → menus → search → submenus, subtle pointer-tracked specular sheen, tactile `90ms` button press depression, and opt-in `<= 1.8°` floating pill micro-tilt in *Sculpted* mode (cancels immediately on leave, blur, dialog, or menu open).
- **Calibrated Motion Feel (`Spring` | `Smooth` | `Crisp` | `Off`):**
  - **Sliding Hover / Focus Highlight Pill:** A single GPU-composited pill glides smoothly between adjacent bookmarks & folders (zoom-, RTL-, and horizontal-scroll-proof) with zero layout reflow.
  - **Directional Menu & Search Unfolds:** Cascading submenus and search panels hinge naturally from their parent trigger with zero keystroke re-animation on live search.
  - **Tactile Micro-Animations:** One-shot `+` → `★` bookmark confirmation pop, pin icon lock/unlock settle, synced GPU toast countdown hairline (pauses on hover/focus), and sliding drag insertion indicator — with **zero idle animations** and **zero background rAF loops**.
- **Multi-Layered Drop Shadows:** Choose `None`, `Subtle`, `Elevated` (default), `Floating`, or `Glow` — composed with dual-layer contact + ambient shadows and translucent specular bevels.
- **Bar Layouts & Alignment:** Switch between **Edge-to-Edge** full-width bar and **Floating Pill Dock** (auto-closes cleanly on miss-exit), with `Left`, `Center`, or `Space-Between` alignment.
- **Themes, Frosted Glass & High-Contrast:** `Auto` / `Light` / `Dark` themes paired with `Native Chrome`, `Frosted Glass` (configurable blur `0–32 px`, opacity `55–98%`, accent glass tint, and optional hairline border), or `High-Contrast` styling.
- **WCAG-Verified Surface & Accent Contrast Engine:** 7 curated accent presets + Custom Hex Picker + automatic surface contrast solver that accounts for procedural brushed-metal grain, specular sheen, hover overlays, mid-gray dead-zone (`#757575`/`#767676`) grain/sheen suppression, and opposite-polarity dropdown accents — mathematically guaranteeing `>= 4.50:1` WCAG AA across all 16.7M colors while honoring valid AA custom text colors.
- **6-Tab Settings Studio with Sticky Mini-Browser Live Preview:** Includes **6 curated 1-click visual presets**, a dedicated **Match Browser Theme & Surface Material** studio card, **4 Quick Size Presets + Bar/Bookmark/Spacing sliders**, a real Shadow DOM live preview with **pinnable Dropdown Menu preview**, 4 CSS-only backdrops (*Light Page*, *Dark Page*, *Soft Mesh*, *Warm Paper*), *Test Reveal* 3D animation replay, sliding sidebar tab indicator, cross-section `/` search filter, inline Per-Site Rules editing, and a live keyboard shortcuts viewer.
- **Interactive Welcome Playground:** Sculpted top-edge cue bar, live 6-preset, **Browser Theme & Material** quick chips (*Auto*, *Brushed Chrome*, *Brushed Titanium*, *Midnight Carbon*), and 3D Depth / Motion Try-It controls that update the top-edge Hover Bar in real time.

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
- **Upgraded Toolbar Popup (`Alt+B`):** Elevated card UI with smooth `0fr -> 1fr` animated **Quick Appearance Drawer** (Theme / Layout / Style / Shadow / 3D Depth), active-tab **Pin/Unpin**, animated **1-Click Bookmark / Quick Editor**, crisp left-rail row highlights, `<mark>` search highlights, folder badges, and per-site rule selector — works seamlessly on restricted pages (`chrome://`, Chrome Web Store, New Tab Page).

### Accessibility & Internationalization
- **Zoom & RTL Resilience:** Automatically counter-scales browser zoom (`50%–300%`) and isolates layout direction on `dir="rtl"` pages.
- **Per-Site Rules:** Configure `Default`, `Pinned Open`, `Modifier + Hover`, or `Disabled` per domain (with subdomain inheritance) from the popup or Options page, plus JSON export/import.
- **WCAG AA/AAA & Keyboard Accessibility:**
  - Mathematically verified `>= 4.70:1` monogram & accent text contrast, `>= 5.79:1` dark selected subtitles, `>= 15.1:1` Forced-Colors switch contrast, and `>= 4.50:1` button/toggle contrast across every preset and custom hex.
  - Full `@media (forced-colors: active)` Windows High Contrast, `@media (prefers-reduced-motion: reduce)`, and `@media (prefers-reduced-transparency: reduce)` support across all 4 extension surfaces.
  - Full roving `tabindex`, menu arrow navigation, Combobox/Listbox ARIA, synchronous `inert` drawer management, focus restoration across menus/dialogs, and inline `role="alert"` dialog errors.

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
        UI["src/content/bar-ui.ts\nClosed Shadow DOM + Top-Layer popover\n3D Depth, Sliding Hover Pill + Wheel scroll + Canvas favicons"]
        CS -- "Lazy mount on first reveal" --> UI
    end

    subgraph SW["Background Service Worker (Single Shared Instance)"]
        BG["src/background/index.ts\nBookmark Tree Cache + Origin-Only Favicon Proxy\nOptional Extensions RPC + Local Frecency + Undo Store"]
        WASM["crates/hoverbar-core (Rust → WASM)\nArena Index + Fuzzy Search + UTF-16 Highlights\nIncremental Boosts + URL Normalizer (Zero UB)"]
        OFF["src/offscreen/* (Ephemeral, Auto-Closes 2s Idle)\nRasterizes chrome://extension-icon/* to PNG Bytes"]
        BG <--> WASM
        BG -.-> |"On-demand icon fetch"| OFF
    end

    subgraph Pages["Extension Pages (Strict CSP)"]
        POP["src/popup/*\nDual-Mode Bookmarks & Extensions Popup + Pin Control"]
        OPT["src/options/*\n6-Tab Studio + Mini-Browser 3D Live Preview"]
        WEL["src/welcome/*\nInteractive Live Style & 3D Try-It Playground"]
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
│   └── chrome.json           # Strict Chrome MV3 manifest (4 base perms, optional management+offscreen, 0 web_accessible_resources)
├── scripts/
│   ├── build-wasm.mjs        # Compiles hoverbar-core -> public/wasm/hoverbar_core.wasm
│   ├── generate-icons.mjs    # Deterministically generates 16/32/48/128 PNG icons
│   └── build-extension.mjs   # esbuild TS + CSS minification -> dist/chrome
├── src/
│   ├── background/index.ts   # MV3 service worker, RPC router, favicon & extension icon caches, frecency, sort/bulk-save, Undo
│   ├── content/
│   │   ├── index.ts          # Lightweight pre-hover bootstrap, top-right corner hover & suppression monitors
│   │   ├── bar-ui.ts         # Closed Shadow DOM bar, hover-expanding Extensions List, 3D depth, sliding pill, menus, dialogs
│   │   └── styles.shadow.css # px-only Shadow DOM styles, 3D tokens, motion curves & shadows (minified into content.js)
│   ├── offscreen/            # Ephemeral offscreen.html + offscreen.ts extension icon PNG rasterizer (auto-closes 2s idle)
│   ├── options/              # 6-tab Studio, Extensions card, mini-browser live preview, 6 tactile 3D presets, WCAG accents, site rules
│   ├── platform/             # Browser adapter abstraction (Chrome MV3 ready for Firefox MV3)
│   ├── popup/                # Dual-mode Bookmarks | Extensions toolbar popup, animated 0fr->1fr drawers, 3D depth & pin toggle
│   ├── shared/               # Types, 6 presets, WCAG accent derivation, extension validators, intent FSM, WASM client
│   └── welcome/              # Interactive live style & 3D Try-It playground
├── tests/
│   ├── unit/                 # Vitest unit tests (intent FSM, settings/WCAG/presets/extension validators, WASM & fallback)
│   └── e2e/                  # Playwright live multi-extension Chromium MV3 strict-CSP, Trusted Types & reduced-motion tests
├── LICENSE                   # Verbatim PolyForm Noncommercial License 1.0.0
├── NOTICE                    # Mandatory attribution notices & Trademark/Icon reservation
├── COMMERCIAL_LICENSE.md     # Plain-English allowed/prohibited uses & commercial licensing policy
├── CONTRIBUTING.md           # Contribution workflow & Contributor Dual-Licensing Grant
└── SECURITY.md               # Privacy guarantees & defense-in-depth security posture
```

---

## Built Footprint (`dist/chrome` — v1.6.0)

| Artifact | Raw Size | Gzipped (level 9) |
| :--- | ---: | ---: |
| `content.js` *(includes minified shadow CSS + hover Extensions List + materials + context menus)* | 224.56 KB | 50.06 KB |
| `options.js` *(6-tab Studio + Extensions + Theme Matching + Sizing + Right-Icon Studio & Live Preview)* | 203.42 KB | 48.58 KB |
| `wasm/hoverbar_core.wasm` | 54.62 KB | 22.87 KB |
| `background.js` | 52.90 KB | 15.98 KB |
| `popup.js` *(dual-mode Bookmarks + Extensions popup)* | 39.53 KB | 13.42 KB |
| `welcome.js` *(interactive Try-It playground)* | 27.03 KB | 8.45 KB |
| `offscreen.js` *(ephemeral extension icon rasterizer)* | 3.53 KB | 1.60 KB |
| `options.css` + `popup.css` + `welcome.css` *(minified)* | 90.64 KB | 16.18 KB |
| Icons + HTML + `manifest.json` | 19.50 KB | 11.50 KB |
| **Total Extension** | **715.74 KB** | **188.65 KB** |

---

## Security & Privacy

Hover Bar is **100% local with zero telemetry, zero analytics, and zero external network requests**. See [SECURITY.md](./SECURITY.md) for the full security review posture.

- **Required Permissions (`manifests/chrome.json`):**
  - `bookmarks` — Read, search, create, edit, reorder, sort, and delete your browser bookmarks.
  - `favicon` — Read cached site favicons locally via Chrome's `/_favicon/` API (proxied **by origin only** — never sending full URLs/paths/tokens).
  - `storage` — Persist your preferences (`chrome.storage.sync` / `local`), local-only frecency history (strictly skipped in Incognito), and 5-second Undo snapshots (`chrome.storage.session`).
  - `scripting` — Inject the content script into already-open tabs immediately on first install/update so you don't have to reload tabs.
  - `host_permissions` (`http://*/*`, `https://*/*`) — Allow Hover Bar to appear on web pages you browse (also powers *Bookmark All Open Tabs* with zero extra permissions).
- **Optional Permissions (Opt-In, Zero Install-Time Warnings):**
  - `management` — Requested only when you click **Enable Extensions Access**; lists installed extensions and toggles enabled state (strictly blocks self-disable/self-uninstall and enterprise-managed policy extensions; resolves all options/homepage/details URLs server-side).
  - `offscreen` — Spawns an ephemeral `offscreen.html` document solely to rasterize real `chrome://extension-icon/*` images into PNG bytes for strict-CSP `<canvas>` rendering, auto-closing after `2 s` idle.
- **Zero `web_accessible_resources`:** Prevents extension fingerprinting by websites.
- **Strict Extension CSP:** `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: chrome:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none';`.
- **XSS & Injection Defense:** Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, or `new Function`; zero `setAttribute("style", ...)`; zero `data:image/svg+xml` or `url()` in stylesheets; zero `<img>` tags in host Shadow DOM; hardened 256 KB Chrome Theme `manifest.json` parser; strict `http:` / `https:` URL & `chrome-extension://` allowlists; `sender.id === chrome.runtime.id` verification on every RPC; prototype-pollution-safe `Object.create(null)` maps & `Object.hasOwn` boolean sanitization; bubble-phase Shadow DOM event firewall.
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

# Live multi-extension Chromium MV3 Playwright E2E torture suite (strict style-src-attr 'none' + img-src 'none' CSP, Trusted Types, hover-expanding Extensions List with real offscreen-rasterized <canvas> icons & live toggle, Popup Extensions tab, right-icon hiding & exclusive right-click menu, Shift+F10, Brushed Metal dropdown sync, EyeDropper, sizing, reduced-motion, RTL, SVG, RPC security)
pnpm exec playwright install chromium   # first time only
pnpm run test:e2e
```

---

## Roadmap

- [x] **Phase 1 — Chrome / Chromium MV3 (v1.6.0):** On-Hover Expanding Extensions List (opt-in `management` + ephemeral `offscreen` optional permissions with zero install warnings, real strict-CSP `<canvas>` icons with zero monogram flash, List/Compact Grid views, live filter & `All/Enabled/Disabled` tabs, 1-click toggles with self/policy protection, top-right corner hover trigger, dual-mode Bookmarks/Extensions Popup, and right-click bar menu integration), individual right-side icon hiding with `0 px` width reclamation, 4-layer Browser Theme Matching (Chrome Toolbar `EyeDropper`, hardened `manifest.json` importer, 10 swatches, `browser.theme` hook), pure-CSS procedural materials (**Brushed Chrome Metal**, **Anodized**, **Carbon**, **Linen**) synced across dropdowns, full Bar/Bookmark/Spacing sizing + 4 Size Presets, Spatial 3D depth (`Flat | Subtle | Sculpted`), calibrated motion (`Spring | Smooth | Crisp | Off`), 6-preset Settings Studio with pinnable live Dropdown & Right-Click Menu preview, Rust/WASM UTF-16 `<mark>` fuzzy search, and verified **50/50** QA & Release Security sign-off.
- [ ] **Phase 2 — Firefox MV3 WebExtension:** Dedicated Firefox platform adapter (`src/platform/firefox.ts`), Firefox manifest, Mozilla Add-ons (AMO) packaging, and Firefox E2E verification.

---

## License & Commercial Use

Copyright (c) 2026 **googlyeyes47**.

- **License:** [PolyForm Noncommercial License 1.0.0](./LICENSE) (`PolyForm-Noncommercial-1.0.0`).
- **Required Notices & Trademarks:** See [`NOTICE`](./NOTICE). All copies and noncommercial derivatives must retain the license and `Required Notice:` lines and use a distinct name and icon.
- **No Commercial Use or Resale:** You may use, inspect, and modify Hover Bar for personal, educational, research, and other noncommercial purposes. **You may NOT alter and sell Hover Bar, republish monetized/clone store listings, or incorporate any portion of this codebase into a paid or commercial product** without a separate written commercial license — see [`COMMERCIAL_LICENSE.md`](./COMMERCIAL_LICENSE.md).
- **Contributions:** Pull requests are subject to the Contributor Dual-Licensing Grant in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

