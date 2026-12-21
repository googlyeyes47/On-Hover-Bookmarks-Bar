# Hover Bar — OnHover Bookmarks Bar

A lightweight, zero-breakage, auto-hiding bookmarks bar for **Chrome (Chromium MV3)** — with a modular platform adapter ready for **Firefox (Phase 2)**. Hover the top edge of any webpage to smoothly reveal your real browser bookmarks bar without shifting page layout, hijacking site headers, or bloating tab memory.

---

## Why Hover Bar?

Most bookmarks-bar extensions inject heavy framework bundles (React/Vue) into every tab, place an invisible click-blocking `<div>` over site navbars, or fail on strict-CSP/Trusted Types pages (Gmail, Google Docs, YouTube, GitHub).

**Hover Bar** is engineered from the ground up with a **Hybrid Rust/WASM + Zero-Dependency Vanilla TypeScript** architecture:

- **Zero pre-hover DOM & RAM:** On page load, the content script attaches only passive window listeners — **zero DOM nodes** are mounted until you actually trigger the bar.
- **Single shared Rust/WASM engine:** One compact Rust/WASM binary (`crates/hoverbar-core`, **54.6 KB raw / 22.9 KB gzipped**) runs **once** in the background Service Worker for sub-millisecond bookmark tree indexing, multi-token Unicode/CJK fuzzy search with UTF-16 highlight spans, incremental local frecency boosts, URL normalization, and deterministic monogram hashing — never duplicated per tab.
- **Zero website breakage:** Closed Shadow DOM, constructable `CSSStyleSheet` (`adoptedStyleSheets`), `px`-only CSS, zero `innerHTML`/`eval`, Top-Layer `popover="manual"`, and background origin-only favicon proxying rendered to Retina `<canvas>` (immune to `img-src 'none'` and `style-src 'none'` CSPs and Trusted Types).
- **Tiny footprint:** The entire built Chrome MV3 extension (content script + background worker + ephemeral offscreen icon rasterizer + Rust WASM + 6-tab Settings Studio with 4-panel Extensions Studio & live Shadow DOM preview + dual-mode Bookmarks/Extensions popup + ESM code-split shared chunks + welcome playground + icons) is **938.7 KiB raw / 238.9 KiB gzipped** (`content.js` is just **70.9 KiB gzipped**). Optional zero-dependency Rust Native Shortcut Bridge binary (`crates/hoverbar-bridge`) is **301.7 KB** stripped.

---

## Features

### Native Chrome Bookmarks Bar Parity (v1.8.0)
- **Unified Chrome-Native Shadow DOM Bookmark & Folder Tooltips:** Single reused theme-matched Shadow DOM tooltip (`#hb-tooltip`, `z-index: 60`) for bookmarks, folders, submenu/overflow rows, and pinned extension pills — respecting `Title + URL`, `Title Only`, and `Off` modes with `400 ms` cold dwell, `50 ms` warm handoff across adjacent items, instant `:focus-visible` display, WCAG 1.4.13 `Escape`-first dismissal, BiDi/C1 control-char stripping & surrogate-pair-safe URL middle-truncation, zero native HTML `title` double-popups, zoom/RTL viewport clamping, and live interactive preview inside Settings Studio.
- **Full Chrome-Native Right-Click Context Menu & Cross-Tab Clipboard:** Right-click any saved bookmark, folder, submenu row, search result, empty folder submenu, or bar background for full Chrome-native parity: **Open in new tab / new window / Incognito window** (including **Open all (N) in Incognito window** with zero silent downgrade & 1-click Incognito recovery), **Edit / Rename (`F2`)**, **Cut (`Ctrl/⌘+X`)**, **Copy (`Ctrl/⌘+C`)**, **Copy URL**, **Paste (`Ctrl/⌘+V`)** (RAM-only `chrome.storage.session` cross-tab clipboard with `500`-node / `32`-depth / `256 KiB` safety bounds, cycle guards, live Cut dimming across tabs, and 5-second **Undo**), **Delete (`Del`) + Undo**, **Add page… / Add folder…** right at the clicked index, **Bookmark manager (`chrome://bookmarks`)**, WAI-ARIA 1.2 `aria-disabled` + typeahead, and adaptive **Bar controls ▸** cascading submenu preserving all v1.5 hidden bar icons with zero lockout.
- **Rock-Solid Drag-and-Drop & Accessible Keyboard Reorder:** Deterministic nearest-slot hit-testing across bar gaps, separators, `center` / `space-between` / `scroll` / RTL layouts, spring-loaded folders & nested subfolders, **Bar → Overflow (`»`)** spring-open & drop, empty-folder drops, horizontal & vertical edge auto-scroll, Trusted-Types-safe webpage link title extraction, zero-leak drag-lock failsafes, hardened backend `MOVE_BOOKMARK` (folder check, live `relativeTo`, no-op skip), and WCAG **`Alt+ArrowLeft/Right`** (bar) / **`Alt+ArrowUp/Down`** (menus) keyboard reorder with screen-reader `aria-live` announcements.
- **Bulletproof Real-Time 2-Way Chrome Bookmarks Bar Sync:** Monotonic timestamp revision + per-SW-instance `swEpoch` + atomic `cachedTreeRevision` rebuild guard (immune to MV3 Service Worker cold restarts), Chrome 134+ `folderType: "bookmarks-bar"` + non-English locale resolution, `onImportBegan`/`onImportEnded` batch coalescing with 60-second failsafe, live in-place rehydration of open Hover Bars, open folder submenus, open search panels, Toolbar Popup (plus compact **Bookmark Manager** header action), and Settings Studio (plus live **Synced with Chrome Bookmarks Bar** status banner with **Sync Now** and **Open Bookmark Manager** — zero extra permissions).

### Extensions Power Suite & Optional Native Shortcut Bridge (v1.7.0)
- **Pinned Favorite Extensions (Drawer Top Section + Quick-Access Bar Pills):** Star/pin up to 24 favorite extensions in custom order. Pinned extensions stay pinned at the top of both the hover-expanding Extensions Drawer and Toolbar Popup, and optionally appear as a compact, width-budgeted **Quick-Pills strip directly on Hover Bar** (`2–12` icons, Retina `<canvas>` icons under strict `img-src 'none'`, hollow-ring disabled indicators, rich `<kbd>` tooltips, roving keyboard navigation, and `0 px` collapse when empty or disabled).
- **1-Click Extension Profiles / Groups with 5-Second Undo:** Create up to 16 named profiles (*Work*, *Dev*, *Focus*, etc.) in **Exact Switch** (enables selected, disables all other toggleable extensions) or **Additive Group** mode — plus 1-click **+ Capture Current Active**, **Minimal — All Off**, and **Restore All On** quick actions. Every profile switch enforces strict Hover Bar self-protection & enterprise-policy guards and shows a **5-second Undo toast** (`chrome.storage.session`) that atomically restores every changed extension.
- **Per-Extension `<kbd>` Shortcut Badges & Inline Chord Recorder:** Record each extension's Chrome keyboard shortcut directly in Shadow DOM or Settings Studio (physical `e.code` capture immune to macOS Option diacritics, 1:1 TypeScript + Rust safety validator blocking dangerous OS/browser/Hover Bar self-loop chords, platform-aware `<kbd>` badges like `⌥⇧K` / `Alt+Shift+K`).
- **Optional 1-Click Native Shortcut Bridge (`crates/hoverbar-bridge`):** Opt-in `"nativeMessaging"` optional permission (**zero install-time warnings**) + a tiny **301.7 KB** zero-dependency Rust native host (`com.hoverbar.bridge`) with 1-command installers ([`scripts/install-bridge.sh`](scripts/install-bridge.sh) for macOS/Linux, [`scripts/install-bridge.ps1`](scripts/install-bridge.ps1) for Windows). Clicking an extension with a bound shortcut in Hover Bar or the Popup sends its real OS shortcut (`SendInput` / `CGEventPost` / X11 `XTestFakeKeyEvent`) so Chrome opens that extension's actual toolbar popup even when unpinned!
- **4-Sub-Tab Extensions Studio & Live Diagnostics:** Clean **General & Pills | Pinned & Shortcuts | Profiles | Native Bridge** sub-tabs inside `#hb-extensions-card` with `/` cross-section search flattening, deep-link hashes (`#extensions-pinned`, `#extensions-profiles`, `#extensions-bridge`), live Bridge Ping diagnostics, and Sticky Mini-Browser Live Preview of pinned bar pills, profile chips, and `<kbd>` badges.

### On-Hover Expanding Extensions List (v1.6.0)
- **Expand Your Installed Extensions on Hover:** Hover the puzzle-piece **Extensions** button on the bar — or optionally enable the **Top-Right Corner Direct Hover** trigger (top-right `120 px` edge zone) — to smoothly unfold a live, theme-matched dropdown of your installed Chrome extensions with safe-triangle pointer tolerance and `180 ms` grace timing.
- **Zero Extra Install-Time Warnings (Opt-In Optional Permissions):** Uses Chrome MV3 `"optional_permissions": ["management", "offscreen", "nativeMessaging"]` so core installation keeps strictly the 4 base permissions with **zero new install warnings**. Unlock live extension access in one click directly from the hover-expanded onboarding card, the Toolbar Popup, or **Settings → Bookmarks & Actions → Extensions & Quick Launch** (and revoke at any time).
- **Real Crisp Extension Icons Under Strict `img-src 'none'` CSP:** Uses an ephemeral, auto-closing `offscreen.html` document (`1.2 KB` chunked bundle, closes after `2 s` idle) to rasterize real `chrome://extension-icon/...` artwork to PNG bytes and render via cached `ImageBitmap` on Retina `<canvas>` in closed Shadow DOM — **zero `<img>` tags in host pages** and **zero monogram flash** on reopen or filter.
- **Instant Management, List & Compact Grid Views:** Live search filter, `All | Enabled | Disabled` count tabs, **List** and **Compact Grid** views, instant 1-click enable/disable switches (with built-in self-disable & enterprise-policy protection), quick **Options** button, per-extension right-click context menu (*Trigger Shortcut*, *Pin/Unpin Favorite*, *Assign/Edit Shortcut…*, *Enable/Disable*, *Options*, *Details*, *Homepage*, *Copy Extension ID*, *Keyboard Shortcuts*, *Uninstall…* with Chrome confirmation), and direct **Manage All** / **Shortcuts** links.
- **Works Everywhere — Including `chrome://` & New Tab Pages:** The Toolbar Popup (`Alt+B`) includes a 2-pill **Bookmarks | Extensions** mode switcher with Profile quick-apply strip + inline Undo toast, Pinned Favorites section, `<kbd>` shortcut badges, Smart Launch, and full keyboard navigation.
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
| Reorder Focused Bookmark / Folder (Keyboard) | `Alt+ArrowLeft` / `Alt+ArrowRight` (bar) or `Alt+ArrowUp` / `Alt+ArrowDown` (menus) |
| Edit, Cut, Copy, Paste, Delete Focused Bookmark | `F2`, `Ctrl/⌘+X`, `Ctrl/⌘+C`, `Ctrl/⌘+V`, `Delete` / `⌘⌫` |
| Open Bookmark Context Menu (Keyboard) | `Shift+F10` or `ContextMenu` key |
| Dismiss Tooltip / Close Menu Level / Search / Bar | `Escape` *(WCAG 1.4.13: dismisses visible tooltip first)* |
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
        BRIDGE["crates/hoverbar-bridge (Optional Rust Native Host)\nSingle-Shot OS Shortcut Dispatch (Zero Deps, Zero Shell)"]
        BG <--> WASM
        BG -.-> |"On-demand icon fetch"| OFF
        BG -.-> |"Optional sendNativeMessage\n(com.hoverbar.bridge)"| BRIDGE
    end

    subgraph Pages["Extension Pages (Strict CSP + ESM Code-Splitting)"]
        POP["src/popup/*\nDual-Mode Bookmarks & Extensions Popup + Profiles + Pin"]
        OPT["src/options/*\n6-Tab Studio + 4-Panel Extensions Studio + Live Preview"]
        WEL["src/welcome/*\nInteractive Live Style & 3D Try-It Playground"]
    end

    UI <--> |"Typed chrome.runtime RPC\n(sender.id verified)"| BG
    POP & OPT & WEL <--> BG
```

### Optional 1-Click Native Shortcut Bridge Setup (`crates/hoverbar-bridge`)
Hover Bar works 100% standalone without installing anything extra. If you want clicking an extension in Hover Bar to automatically execute its Chrome keyboard shortcut (popping open that extension's real toolbar popup even when unpinned):
1. Open **Settings → Bookmarks & Actions → Extensions & Quick Launch → Native Bridge** and copy your Extension ID (or pre-filled install command).
2. Run the per-user installer (zero admin/root required):
   ```bash
   # macOS & Linux (builds crates/hoverbar-bridge and registers Chrome/Chromium/Brave/Edge/Vivaldi)
   ./scripts/install-bridge.sh --extension-id <YOUR_32_CHAR_EXTENSION_ID>

   # Windows (PowerShell 5.1+ / 7+ — writes per-user HKCU registry keys)
   .\scripts\install-bridge.ps1 -ExtensionId <YOUR_32_CHAR_EXTENSION_ID>
   ```
3. Click **Enable Native Messaging** → **Test Bridge Connection** inside Settings Studio to verify live health (`Connected · v1.7.0`). Uninstall cleanly at any time with `--uninstall` / `-Uninstall`.

### Repository Structure
```text
.
├── crates/
│   ├── hoverbar-core/        # Zero-dependency Rust/WASM search, UTF-16 highlights, boosts, URL & hue crate
│   └── hoverbar-bridge/      # Optional zero-dependency Rust Native Messaging Host (SendInput / CGEvent / XTest)
├── manifests/
│   └── chrome.json           # Strict Chrome MV3 manifest (4 base perms, optional management+offscreen+nativeMessaging, 0 WAR)
├── scripts/
│   ├── build-wasm.mjs        # Compiles hoverbar-core -> public/wasm/hoverbar_core.wasm
│   ├── generate-icons.mjs    # Deterministically generates 16/32/48/128 PNG icons
│   ├── build-extension.mjs   # esbuild TS + CSS minification + ESM code-splitting -> dist/chrome
│   ├── install-bridge.sh     # macOS/Linux per-user Native Messaging installer/uninstaller with live ping self-test
│   └── install-bridge.ps1    # Windows HKCU Native Messaging installer/uninstaller with live ping self-test
├── src/
│   ├── background/
│   │   ├── index.ts          # MV3 service worker, RPC router, favicon & extension icon caches, frecency, Undo
│   │   └── extension-power.ts# Modular v1.7 controller (pinned extensions, shortcuts, profiles + 5s Undo, native bridge)
│   ├── content/
│   │   ├── index.ts          # Lightweight pre-hover bootstrap, top-right corner hover & suppression monitors
│   │   ├── bar-ui.ts         # Closed Shadow DOM bar, Pinned Quick-Pills, Extensions Drawer, Profiles, Shortcut Recorder
│   │   └── styles.shadow.css # px-only Shadow DOM styles, 3D tokens, motion curves & shadows (minified into content.js)
│   ├── offscreen/            # Ephemeral offscreen.html + offscreen.ts extension icon PNG rasterizer (auto-closes 2s idle)
│   ├── options/              # 6-tab Studio, 4-panel Extensions Studio, preview.shadow.css, live preview, site rules
│   ├── platform/             # Browser adapter abstraction (Chrome MV3 ready for Firefox MV3)
│   ├── popup/                # Dual-mode Bookmarks | Extensions toolbar popup, Profiles strip, Pinned section, <kbd> badges
│   ├── shared/               # Types, defaults, shortcuts.ts (1:1 Rust parity), WCAG contrast solver, intent FSM, WASM client
│   └── welcome/              # Interactive live style & 3D Try-It playground
├── tests/
│   ├── fixtures/             # Shared shortcut-vectors.json consumed by BOTH Rust cargo test and Vitest
│   ├── unit/                 # Vitest unit tests (shortcuts, extension-power, intent FSM, settings/WCAG, WASM)
│   └── e2e/                  # Playwright live multi-extension Chromium MV3 strict-CSP, Trusted Types & profile-undo tests
├── LICENSE                   # Verbatim PolyForm Noncommercial License 1.0.0
├── NOTICE                    # Mandatory attribution notices & Trademark/Icon reservation
├── COMMERCIAL_LICENSE.md     # Plain-English allowed/prohibited uses & commercial licensing policy
├── CONTRIBUTING.md           # Contribution workflow & Contributor Dual-Licensing Grant
└── SECURITY.md               # Privacy guarantees & defense-in-depth security posture
```

---

## Built Footprint (`dist/chrome` — v1.7.0)

| Artifact | Raw Size | Gzipped (level 9) |
| :--- | ---: | ---: |
| `content.js` *(includes minified shadow CSS + Pinned Pills + Extensions Drawer + Profiles + Shortcut Recorder)* | 274.12 KB | 61.19 KB |
| `options.js` *(6-tab Studio + 4-panel Extensions Studio + minified `preview.shadow.css` + Live Preview)* | 233.43 KB | 52.96 KB |
| `background.js` *(service worker + ExtensionPowerController + favicon & icon caches)* | 82.12 KB | 24.18 KB |
| `wasm/hoverbar_core.wasm` | 54.62 KB | 22.86 KB |
| `chunks/chunk-*.js` *(shared ESM modules across Options, Popup, Welcome & Offscreen)* | 43.35 KB | 14.62 KB |
| `popup.js` *(dual-mode Bookmarks + Extensions popup with Profiles & Pinned section)* | 37.58 KB | 12.25 KB |
| `welcome.js` *(interactive Try-It playground)* | 6.41 KB | 2.25 KB |
| `offscreen.js` *(ephemeral extension icon rasterizer)* | 1.23 KB | 0.75 KB |
| `options.css` + `popup.css` + `welcome.css` *(minified)* | 114.85 KB | 19.35 KB |
| Icons + HTML + `manifest.json` | 19.54 KB | 11.55 KB |
| **Total Extension (`dist/chrome`)** | **867.24 KB** | **221.96 KB** |
| *Optional `hoverbar-bridge` native binary (stripped Rust release, installed separately only if opted in)* | *301.70 KB* | *155.74 KB* |

---

## Security & Privacy

Hover Bar is **100% local with zero telemetry, zero analytics, and zero external network requests**. See [SECURITY.md](./SECURITY.md) for the full security review posture.

- **Required Permissions (`manifests/chrome.json`):**
  - `bookmarks` — Read, search, create, edit, reorder, sort, and delete your browser bookmarks.
  - `favicon` — Read cached site favicons locally via Chrome's `/_favicon/` API (proxied **by origin only** — never sending full URLs/paths/tokens).
  - `storage` — Persist your preferences (`chrome.storage.sync` stays `< 1.6 KB << 8 KB` quota), machine-local extension power state (`chrome.storage.local`), local-only frecency history (strictly skipped in Incognito), and 5-second Undo snapshots (`chrome.storage.session`).
  - `scripting` — Inject the content script into already-open tabs immediately on first install/update so you don't have to reload tabs.
  - `host_permissions` (`http://*/*`, `https://*/*`) — Allow Hover Bar to appear on web pages you browse (also powers *Bookmark All Open Tabs* with zero extra permissions).
- **Optional Permissions (Opt-In, Zero Install-Time Warnings):**
  - `management` — Requested only when you click **Enable Extensions Access**; lists installed extensions, toggles enabled state, and switches Profiles (strictly blocks self-disable/self-uninstall and enterprise-managed policy extensions; resolves all options/homepage/details URLs server-side).
  - `offscreen` — Spawns an ephemeral `offscreen.html` document solely to rasterize real `chrome://extension-icon/*` images into PNG bytes for strict-CSP `<canvas>` rendering, auto-closing after `2 s` idle.
  - `nativeMessaging` — Requested only if you opt into the **Native Shortcut Bridge** (`com.hoverbar.bridge`) to dispatch allowlisted OS keyboard shortcuts to the currently focused Chromium-family browser window (zero external Rust dependencies, zero `std::process::Command`, `4,096`-byte hard frame limit, 1:1 TS/Rust dangerous-chord blocklist, single-shot process).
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

# Rust Clippy (hoverbar-core native + wasm32, hoverbar-bridge native)
cargo clippy --manifest-path crates/hoverbar-core/Cargo.toml --all-targets -- -D warnings
cargo clippy --manifest-path crates/hoverbar-core/Cargo.toml --target wasm32-unknown-unknown -- -D warnings
cargo clippy --manifest-path crates/hoverbar-bridge/Cargo.toml --all-targets -- -D warnings

# Rust unit & binary E2E tests (26 tests) + Chrome build + Vitest unit tests (35 tests)
pnpm run test

# Live multi-extension Chromium MV3 Playwright E2E torture suite (3 tests: strict style-src-attr 'none' + img-src 'none' CSP, Trusted Types, Pinned Bar Pills, Shortcut Badges, Multi-Extension Profile Switching + 5s Undo, Settings 4-Tab Studio, Popup Extensions UI, right-icon hiding, Brushed Metal dropdown sync, EyeDropper, sizing, reduced-motion, RTL, SVG, RPC security)
pnpm exec playwright install chromium   # first time only
pnpm run test:e2e
```

---

## Roadmap

- [x] **Phase 1 — Chrome / Chromium MV3 (v1.7.0):** Extensions Power Suite (Pinned Favorite Extensions in Drawer + width-budgeted Quick-Pills directly on Hover Bar, 1-Click Extension Profiles/Groups in Exact & Additive modes with 5-second Undo & self/policy protection, Per-Extension `<kbd>` Shortcut Badges + inline physical `e.code` Recorder with 1:1 TS/Rust safety validation, Optional Zero-Dependency Rust Native Shortcut Bridge `crates/hoverbar-bridge` + macOS/Linux/Windows installers with zero install-time warnings, 4-sub-tab Extensions Studio with `/` search flattening & live Ping diagnostics, ESM code-splitting across extension pages), Hover-Expanding Extensions List with real strict-CSP `<canvas>` icons, individual right-side icon hiding with `0 px` width reclamation, 4-layer Browser Theme Matching & pure-CSS procedural materials (**Brushed Chrome Metal**, **Anodized**, **Carbon**, **Linen**) synced across dropdowns, full Bar/Bookmark/Spacing sizing + 4 Size Presets, Spatial 3D depth & calibrated motion, Rust/WASM UTF-16 `<mark>` fuzzy search, and verified **50/50** QA & Release Security sign-off.
- [ ] **Phase 2 — Firefox MV3 WebExtension:** Dedicated Firefox platform adapter (`src/platform/firefox.ts`), Firefox manifest, Mozilla Add-ons (AMO) packaging, and Firefox E2E verification.

---

## License & Commercial Use

Copyright (c) 2026 **googlyeyes47**.

- **License:** [PolyForm Noncommercial License 1.0.0](./LICENSE) (`PolyForm-Noncommercial-1.0.0`).
- **Required Notices & Trademarks:** See [`NOTICE`](./NOTICE). All copies and noncommercial derivatives must retain the license and `Required Notice:` lines and use a distinct name and icon.
- **No Commercial Use or Resale:** You may use, inspect, and modify Hover Bar for personal, educational, research, and other noncommercial purposes. **You may NOT alter and sell Hover Bar, republish monetized/clone store listings, or incorporate any portion of this codebase into a paid or commercial product** without a separate written commercial license — see [`COMMERCIAL_LICENSE.md`](./COMMERCIAL_LICENSE.md).
- **Contributions:** Pull requests are subject to the Contributor Dual-Licensing Grant in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

