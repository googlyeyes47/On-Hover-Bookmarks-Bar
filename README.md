# Hover Bar — OnHover Bookmarks Bar

A lightweight, zero-breakage, auto-hiding bookmarks bar for **Chrome (Chromium MV3)** — with a modular platform adapter ready for **Firefox (Phase 2)**. Hover the top edge of any webpage to smoothly reveal your real browser bookmarks bar without shifting page layout, hijacking site headers, or bloating tab memory.

---

## Why Hover Bar?

Most bookmarks-bar extensions inject heavy framework bundles (React/Vue) into every tab, place an invisible click-blocking `<div>` over site navbars, or fail on strict-CSP/Trusted Types pages (Gmail, Google Docs, YouTube, GitHub).

**Hover Bar** is engineered from the ground up with a **Hybrid Rust/WASM + Zero-Dependency Vanilla TypeScript** architecture:

- **Zero pre-hover DOM & RAM:** On page load, the content script attaches only passive window listeners — **zero DOM nodes** are mounted until you actually trigger the bar.
- **Single shared Rust/WASM engine:** One compact Rust/WASM binary (`crates/hoverbar-core`, **54.6 KB raw / 22.9 KB gzipped**) runs **once** in the background Service Worker for sub-millisecond bookmark tree indexing, multi-token Unicode/CJK fuzzy search with UTF-16 highlight spans, incremental local frecency boosts, URL normalization, and deterministic monogram hashing — never duplicated per tab.
- **Zero website breakage:** Closed Shadow DOM, constructable `CSSStyleSheet` (`adoptedStyleSheets`), `px`-only CSS, zero `innerHTML`/`eval`, Top-Layer `popover="manual"`, and background origin-only favicon proxying rendered to Retina `<canvas>` (immune to `img-src 'none'` and `style-src 'none'` CSPs and Trusted Types).
- **Compact footprint:** The entire built Chrome MV3 extension (content script + 33-theme procedural PBR Canvas 2D renderer + 36 Theme Effects + background worker + ephemeral offscreen icon rasterizer + Rust WASM + 7-tab Settings with dedicated 4-subtab Extensions panel & live Shadow DOM preview + 2-tab Quick Style & Bookmarks/Extensions popup + ESM code-split shared chunks + welcome playground + icons) is **1,631.94 KB raw / 433.77 KB gzipped** (`content.js` is **142.93 KB gzipped**). Optional zero-dependency Rust Native Shortcut Bridge binary (`crates/hoverbar-bridge`) is **301.70 KB** stripped.

---

## Features

### Hover Bar v2.0.2 — Standalone 1-Click Native Bridge, PBR Themes & Zero-Shortcut Windows UIA
- **35 Perfected Procedural PBR Themes + 17 Legacy Pure-CSS Vault:**
  - **15 Non-Machined Luxury Metals:** Procedural Canvas 2D PBR brushed, satin, and anodized finishes calibrated to *Raw Grade-5 Titanium* optical fidelity (`WCAG 2.1 AAA` verified across all 15 finishes) — zero `url()` or `<img>` tags, 100% strict-CSP safe.
  - **20 Perfected Non-Metal PBR Surfaces:** Four Seasons (*Spring Blossom*, *Summer Solstice*, high-res aged black walnut ***Fall Harvest***, *Winter Frost*), Weather (*Rainy Day*, *Sunny Day*), Dark (*Dark OLED* true 100% `#000000`, high-res 24K gold-veined marble ***Kyoto Ink & Gold***, standalone 20-coat ***Wajima Lacquer***, *Dark Satin Titanium*), Daylight (*Warm OLED*, *Satin Silver Aluminum*, *Sage Porcelain*), and Classic craft surfaces including high-resolution ***Aerospace Carbon*** (12K longitudinal UD prepreg) and standalone ***Carbon Cubed*** (autoclave 3K 2×2 diagonal twill).
  - **Toggleable Legacy Vault (`17` Pure-CSS Themes):** Opt-in via `Show Legacy Pure-CSS Themes` (`off` by default) with automatic seamless preset migrations for existing users.
- **Animated & Static Theme Effects (2×3 Bento Grid):** Up to 5 bespoke ambient layers per theme across 36 GPU-composited (`transform`/`opacity`) primitives rendered cleanly above opaque PBR canvases (with spotless default effects free of stray center dots), independent **Animated** and art-directed **Static** modes, configurable **Effect Intensity**, full `prefers-reduced-motion` support, and instant live preview.
- **Redesigned 3-Zone Settings (7 Tabs) & 6 Settings Themes:** Clean left navigation rail (**Appearance**, **Behavior & Motion**, **Bookmarks & Actions**, dedicated **Extensions**, **Workspaces**, **Per-Site Rules**, **Advanced & Backup**), 6 configurable Settings palettes (**Warm Obsidian** default, *Warm Paper*, *Architectural Dark*, *Architectural Light*, **Match Browser**, and **Match OS**), 3-column PBR Theme Gallery (`52 px` canvas previews), single-row category bar separating the **Metals (15)** collection, collapsible **Custom Colors & Pure-CSS Textures** with 1-click **Restore PBR Finish**, configurable bar border style (`none` default / `subtle` / `accent` / `custom`, `0 px` default / `0–4 px` thickness), **Bottom Edge Outline** toggle (`off` by default), **Tooltip Hover Delay** up to `5 s` (`150–5000 ms`), customizable **Corner Resize Icon** (5 styles: *Bracket*, *Grip Lines*, *Chevron*, *Dots*, *Arc*; configurable opacity & thickness; visual-only hide toggle keeping drag resizing intact), configurable **Global `Alt+/` Search While Hidden** (`on` by default), instant `/` search across all 7 tabs, and a sticky Shadow DOM Live Preview.
- **Compact 2-Tab Popup Quick Style Drawer (`Themes | Tune`):** Full WAI-ARIA `tablist` drawer with unified active theme header, 16 Quick Theme swatches, Theme Effects mode switcher, relabeled `Polarity` (`Auto | Light | Dark`) with zero contradictory highlights when a preset is active, `PBR native` / `Restore PBR` indicator, and guaranteed live visibility (`>= 150 px`) of Bookmarks/Extensions below while open.
- **Optical Text Alignment & Action Cluster Polish:** Cap-to-alphabetic optical centering (`text-box: trim-both cap alphabetic` + symmetric `padding-block: 3px` descender safety) across all extension surfaces, plus a dynamic `1 px` Shadow DOM action divider separating content tools (`Extensions`, `Search`, `+`) from bar chrome (`Pin`, `Settings`) whenever `>= 4` right-side icons are visible.

### Native Chrome Bookmarks Bar Parity (v1.8.0)
- **Unified Chrome-Native Shadow DOM Bookmark & Folder Tooltips:** Single reused theme-matched Shadow DOM tooltip (`#hb-tooltip`, `z-index: 60`) for bookmarks, folders, submenu/overflow rows, and pinned extension pills — respecting `Title + URL`, `Title Only`, and `Off` modes with configurable `150–5000 ms` cold dwell (`400 ms` default), `50 ms` warm handoff across adjacent items, instant `:focus-visible` display, WCAG 1.4.13 `Escape`-first dismissal, BiDi/C1 control-char stripping & surrogate-pair-safe URL middle-truncation, zero native HTML `title` double-popups, zoom/RTL viewport clamping, and live interactive preview inside Settings.
- **Full Chrome-Native Right-Click Context Menu & Cross-Tab Clipboard:** Right-click any saved bookmark, folder, submenu row, search result, empty folder submenu, or bar background for full Chrome-native parity: **Open in new tab / new window / Incognito window** (including **Open all (N) in Incognito window** with zero silent downgrade & 1-click Incognito recovery), **Edit / Rename (`F2`)**, **Cut (`Ctrl/⌘+X`)**, **Copy (`Ctrl/⌘+C`)**, **Copy URL**, **Paste (`Ctrl/⌘+V`)** (RAM-only `chrome.storage.session` cross-tab clipboard with `500`-node / `32`-depth / `256 KiB` safety bounds, cycle guards, live Cut dimming across tabs, and 5-second **Undo**), **Delete (`Del`) + Undo**, **Add page… / Add folder…** right at the clicked index, **Bookmark manager (`chrome://bookmarks`)**, WAI-ARIA 1.2 `aria-disabled` + typeahead, and adaptive **Bar controls ▸** cascading submenu preserving all v1.5 hidden bar icons with zero lockout.
- **Rock-Solid Drag-and-Drop & Accessible Keyboard Reorder:** Deterministic nearest-slot hit-testing across bar gaps, separators, `center` / `space-between` / `scroll` / RTL layouts, spring-loaded folders & nested subfolders, **Bar → Overflow (`»`)** spring-open & drop, empty-folder drops, horizontal & vertical edge auto-scroll, Trusted-Types-safe webpage link title extraction, zero-leak drag-lock failsafes, hardened backend `MOVE_BOOKMARK` (folder check, live `relativeTo`, no-op skip), and WCAG **`Alt+ArrowLeft/Right`** (bar) / **`Alt+ArrowUp/Down`** (menus) keyboard reorder with screen-reader `aria-live` announcements.
- **Bulletproof Real-Time 2-Way Chrome Bookmarks Bar Sync:** Monotonic timestamp revision + per-SW-instance `swEpoch` + atomic `cachedTreeRevision` rebuild guard (immune to MV3 Service Worker cold restarts), Chrome 134+ `folderType: "bookmarks-bar"` + non-English locale resolution, `onImportBegan`/`onImportEnded` batch coalescing with 60-second failsafe, live in-place rehydration of open Hover Bars, open folder submenus, open search panels, Toolbar Popup (plus compact **Bookmark Manager** header action), and Settings (plus live **Synced with Chrome Bookmarks Bar** status banner with **Sync Now** and **Open Bookmark Manager** — zero extra permissions).

### Extensions Power Suite & Optional Native Shortcut Bridge (v1.7.0 / v2.0.1+ Zero-Shortcut Windows UIA)
- **Pinned Favorite Extensions (Drawer Top Section + Quick-Access Bar Pills):** Star/pin up to 24 favorite extensions in custom order. Pinned extensions stay pinned at the top of both the hover-expanding Extensions Drawer and Toolbar Popup, and optionally appear as a compact, width-budgeted **Quick-Pills strip directly on Hover Bar** (`2–12` icons, Retina `<canvas>` icons under strict `img-src 'none'`, hollow-ring disabled indicators, rich `<kbd>` tooltips, roving keyboard navigation, and `0 px` collapse when empty or disabled).
- **1-Click Extension Profiles / Groups with 5-Second Undo:** Create up to 16 named profiles (*Work*, *Dev*, *Focus*, etc.) in **Exact Switch** (enables selected, disables all other toggleable extensions) or **Additive Group** mode — plus 1-click **+ Capture Current Active**, **Minimal — All Off**, and **Restore All On** quick actions. Every profile switch enforces strict Hover Bar self-protection & enterprise-policy guards and shows a **5-second Undo toast** (`chrome.storage.session`) that atomically restores every changed extension.
- **Per-Extension `<kbd>` Shortcut Badges & Inline Chord Recorder:** Record each extension's Chrome keyboard shortcut directly in Shadow DOM or Settings (physical `e.code` capture immune to macOS Option diacritics, 1:1 TypeScript + Rust safety validator blocking dangerous OS/browser/Hover Bar self-loop chords, platform-aware `<kbd>` badges like `⌥⇧K` / `Alt+Shift+K`).
- **Optional Standalone 1-Click Native Shortcut Bridge + Zero-Shortcut Windows UI Automation (`crates/hoverbar-bridge`):** Opt-in `"nativeMessaging"` optional permission (**zero install-time native messaging warnings**) + a tiny zero-dependency Rust native host (`com.hoverbar.bridge`) with **Standalone 1-Click Guided Setup** right inside **Settings → Extensions → Native Bridge** — works out of the box for **Chrome Web Store installs** with **zero Git and zero local repository folder required** (auto-fetches the latest bridge source over HTTPS, compiles locally, registers per-user with zero admin privileges, runs a framed ping self-test, and cleans up temp files automatically; also offers 1-keypress `winget` Rust installation on Windows). On **Windows (v2.0.1+)**, clicking any extension row, grid tile, or starred bar pill in Smart Launch mode invokes its native Chrome toolbar button or Extensions menu entry via **Windows UI Automation (`IUIAutomation`)** with **zero keyboard shortcuts required**. On macOS, Linux, and Windows, clicking an extension with an assigned shortcut also dispatches its real OS shortcut (`SendInput` / `CGEventPost` / X11 `XTestFakeKeyEvent`)!
- **Dedicated 4-Sub-Tab `Extensions` Settings Tab & Live Diagnostics:** Clean **General & Pills | Pinned & Shortcuts | Profiles | Native Bridge** sub-tabs inside the top-level **Extensions** rail tab with `/` cross-section search flattening, deep-link hashes (`#extensions/pinned`, `#extensions/profiles`, `#extensions/bridge`), live Bridge Ping diagnostics, and Sticky Mini-Browser Live Preview of pinned bar pills, profile chips, and `<kbd>` badges.

### On-Hover Expanding Extensions List (v1.6.0)
- **Expand Your Installed Extensions on Hover:** Hover the puzzle-piece **Extensions** button on the bar — or optionally enable the **Top-Right Corner Direct Hover** trigger (top-right `120 px` edge zone) — to smoothly unfold a live, theme-matched dropdown of your installed Chrome extensions with safe-triangle pointer tolerance and `180 ms` grace timing.
- **Instant Extensions Access & Strict-CSP Icons (Opt-In Native Bridge):** Declares `management` and `offscreen` in required `permissions` so the Extensions List and crisp `<canvas>` extension icons work immediately out of the box on every Chrome MV3 install (eliminating MV3 Service Worker optional-binding failures), while keeping `nativeMessaging` strictly in `"optional_permissions"` (opt-in only).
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
- **Exclusive Right-Click Context Menu Exposure:** Any icon you hide from the bar automatically moves into the bookmark bar's right-click context menu — with its live icon, active state (*Edit page bookmark…* / *Unpin bar*), and shortcut hint (`Alt+/` or `Alt+Shift+L`). Still-visible icons never clutter or duplicate the context menu.
- **Zero-Pixel Reclamation & Anti-Lockout:** Hiding all right-side icons collapses `.hb-actions` to `0 px` so bookmarks immediately reclaim 100% of horizontal bar space with exact center/space-between symmetry. Even on a 100%-full bar, right-clicking either empty bar space/grip strip OR any bookmark/folder on the bar (or pressing `Shift+F10` / `ContextMenu`) exposes all hidden actions cleanly — plus live **Right-Click Menu** preview right inside Settings.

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
- **7-Tab Settings with Sticky Mini-Browser Live Preview:** Includes **6 curated 1-click visual presets**, a 3-column **33-Theme Procedural PBR Gallery** (+ 17-theme Legacy Vault) with single-row category filters, a **2×3 Theme Effects Bento**, **4 Quick Size Presets + Bar/Bookmark/Spacing sliders**, a real Shadow DOM live preview with **pinnable Dropdown Menu, Extensions & Right-Click previews**, 4 CSS-only backdrops (*Light*, *Dark*, *Photo*, *Paper*), *Test Reveal* 3D animation replay, cross-section `/` search filter across all 7 tabs, inline Per-Site Rules editing, and a live keyboard shortcuts viewer.
- **Interactive Welcome Playground:** Single-line top-edge cue bar, **Bar Theme** PBR flagship swatches promoted above the fold (`Explore all 33 themes →`), live **Animated / Static / Off** effects switcher, Bar Layout & Folder Style controls, 6 **Settings Theme** palettes, and 6 Curated Bar Presets that update the top-edge Hover Bar in real time.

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
| Pin / Unpin Hover Bar | `Alt+Shift+L` or **Double-click** bar empty space / bottom grip strip |
| Open Inline Fuzzy Search | `Alt+/` *(works anytime the bar is open — hovering or pinned — without conflicting with host `/`)* |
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

### Download the latest zip into `Testing/`
This repository currently has no GitHub Release zip. To fetch the latest archive locally (no GitHub CI):

```bash
pnpm run download:latest-zip
```

On Windows you can also double-click [`Testing/Download-Latest-Zip.cmd`](./Testing/Download-Latest-Zip.cmd). The zip, checksum, and extracted files land in [`Testing/`](./Testing/README.md). The GitHub `main.zip` is source: run `pnpm install` and `pnpm run package:chrome` inside the extracted folder, then Load unpacked from `dist/chrome`.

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
        BG["src/background/index.ts\nBookmark Tree Cache + Origin-Only Favicon Proxy\nExtensions RPC + Local Frecency + Undo Store"]
        WASM["crates/hoverbar-core (Rust → WASM)\nArena Index + Fuzzy Search + UTF-16 Highlights\nIncremental Boosts + URL Normalizer (Zero UB)"]
        OFF["src/offscreen/* (Ephemeral, Auto-Closes 2s Idle)\nRasterizes chrome://extension-icon/* to PNG Bytes"]
        BRIDGE["crates/hoverbar-bridge (Optional Rust Native Host)\nSingle-Shot OS Shortcut Dispatch (Zero Deps, Zero Shell)"]
        BG <--> WASM
        BG -.-> |"On-demand icon fetch"| OFF
        BG -.-> |"Optional sendNativeMessage\n(com.hoverbar.bridge)"| BRIDGE
    end

    subgraph Pages["Extension Pages (Strict CSP + ESM Code-Splitting)"]
        POP["src/popup/*\n2-Tab Quick Style Drawer + Bookmarks & Extensions Popup"]
        OPT["src/options/*\n7-Tab Settings (Gallery, Effects, Extensions) + Live Preview"]
        WEL["src/welcome/*\nInteractive Live PBR Theme & Layout Playground"]
    end

    UI <--> |"Typed chrome.runtime RPC\n(sender.id verified)"| BG
    POP & OPT & WEL <--> BG
```

### Optional 1-Click Guided Native Shortcut Bridge Setup (`crates/hoverbar-bridge`)
Hover Bar works 100% standalone without installing anything extra. If you want clicking an extension in Hover Bar to automatically execute its Chrome keyboard shortcut (popping open that extension's real toolbar popup even when unpinned):
1. **1-Click Guided Setup (Recommended):** Open **Settings → Extensions → Native Bridge** and download the **pre-filled 1-click installer** for your OS (already populated with your exact 32-character Extension ID) — or simply **double-click** the launcher inside `scripts/`:
   - **Windows:** Double-click [`scripts/Install-HoverBar-Bridge.cmd`](scripts/Install-HoverBar-Bridge.cmd) in File Explorer (automatically bypasses PowerShell `ExecutionPolicy`, builds `crates/hoverbar-bridge`, runs the live ping self-test, and keeps the window open to show the result).
   - **macOS:** Double-click [`scripts/Install-HoverBar-Bridge.command`](scripts/Install-HoverBar-Bridge.command) in Finder (builds `crates/hoverbar-bridge`, runs the live ping self-test, guides macOS Accessibility permission if needed, and keeps Terminal open).
2. **CLI Alternative (zero admin/root required):**
   ```bash
   # macOS & Linux (builds crates/hoverbar-bridge and registers Chrome/Chromium/Brave/Edge/Vivaldi)
   ./scripts/install-bridge.sh --build --extension-id <YOUR_32_CHAR_EXTENSION_ID>

   # Windows (PowerShell 5.1+ / 7+ — writes per-user HKCU registry keys)
   .\scripts\install-bridge.ps1 -Build -ExtensionId <YOUR_32_CHAR_EXTENSION_ID>
   ```
3. Click **Enable Native Messaging** → **Test Bridge Connection** inside **Settings → Extensions → Native Bridge** to verify live health (`Connected · v2.0.0`). Uninstall cleanly at any time with `--uninstall` / `-Uninstall`.

### Repository Structure
```text
.
├── crates/
│   ├── hoverbar-core/        # Zero-dependency Rust/WASM search, UTF-16 highlights, boosts, URL & hue crate
│   └── hoverbar-bridge/      # Optional zero-dependency Rust Native Messaging Host (SendInput / CGEvent / XTest)
├── manifests/
│   └── chrome.json           # Strict Chrome MV3 manifest (v2.0.0; required bookmarks+favicon+storage+scripting+management+offscreen, optional nativeMessaging, 0 WAR)
├── orchestration/
│   ├── README.md             # When and how to use the Hover Bar v3.2 multi-agent SWE orchestration pack
│   └── gemini-swe-orchestration-v3_2-hoverbar.zip
├── scripts/
│   ├── build-wasm.mjs        # Compiles hoverbar-core -> public/wasm/hoverbar_core.wasm
│   ├── generate-icons.mjs    # Deterministically generates 16/32/48/128 PNG icons
│   ├── build-extension.mjs   # esbuild TS + Shadow CSS minification + ESM code-splitting -> dist/chrome
│   ├── Install-HoverBar-Bridge.cmd     # Double-clickable Windows launcher (bypasses PowerShell ExecutionPolicy)
│   ├── Install-HoverBar-Bridge.command # Double-clickable macOS Finder launcher (with Accessibility hint)
│   ├── install-bridge.sh     # macOS/Linux per-user Native Messaging installer/uninstaller with live ping self-test
│   ├── install-bridge.ps1    # Windows HKCU Native Messaging installer/uninstaller with live ping self-test
│   └── download-latest-zip.mjs # Downloads the latest GitHub zip into Testing/ (no CI)
├── Testing/                  # Local latest-zip download, checksum, and extract folder
├── src/
│   ├── background/
│   │   ├── index.ts          # MV3 service worker, RPC router, favicon & extension icon caches, frecency, Undo
│   │   └── extension-power.ts# Modular Extensions Power controller (pinned, shortcuts, profiles + 5s Undo, native bridge)
│   ├── content/
│   │   ├── index.ts          # Lightweight pre-hover bootstrap, top-right corner hover & suppression monitors
│   │   ├── bar-ui.ts         # Closed Shadow DOM bar, PBR Canvas 2D surface, Theme Effects, Pinned Pills & Extensions Drawer
│   │   ├── styles.shadow.css # Core px-only Shadow DOM styles, 3D tokens, motion curves & action divider
│   │   ├── theme-effects.shadow.css # Extracted pure-CSS rules for all 36 Theme Effect primitives
│   │   └── shadow-styles.ts  # Combined esbuild-minified Shadow DOM stylesheet barrel
│   ├── offscreen/            # Ephemeral offscreen.html + offscreen.ts extension icon PNG rasterizer (auto-closes 2s idle)
│   ├── options/
│   │   ├── options.ts        # 7-tab Settings shell, rail, search, Behavior/Bookmarks/Workspaces/Sites/Backup tabs
│   │   ├── theme-gallery.ts  # 3-col PBR Theme Gallery, category bar, 2x3 Theme Effects bento & Custom/Textures
│   │   ├── extensions-studio.ts # Dedicated 7th Extensions tab (4 subtabs + #extensions/<subtab> hash routing)
│   │   ├── live-preview.ts   # Sticky Shadow DOM Live Preview stage, toolbar & interactive dropdowns
│   │   └── preview.shadow.css# px-only Live Preview Shadow DOM layout overrides
│   ├── platform/             # Browser adapter abstraction (Chrome MV3 ready for Firefox MV3)
│   ├── popup/
│   │   ├── popup.ts          # Dual-mode Bookmarks | Extensions toolbar popup, Profiles strip, Pinned section
│   │   └── style-drawer.ts   # Compact 2-tab Themes | Tune Quick Style Drawer with WAI-ARIA keyboard nav
│   ├── shared/
│   │   ├── metal-renderer.ts # Procedural Canvas 2D PBR renderer for all 15 non-machined luxury metals
│   │   ├── pbr/              # Perfected Canvas 2D PBR surfaces (seasons-weather.ts, daylight-classic-carbon.ts)
│   │   ├── surface-renderer.ts # Unified PBR finish dispatcher & LRU cache
│   │   ├── theme-effects.ts  # 36 Animated/Static Theme Effect primitives & SVG builders
│   │   ├── icons.ts          # Shared Trusted-Types-safe inline SVG icon builders
│   │   ├── studio-themes.ts  # Shared 6-palette Settings/Welcome theme metadata
│   │   └── ...               # types.ts, defaults.ts, dom.ts, shortcuts.ts, intent.ts, wasm-client.ts
│   └── welcome/              # Interactive live PBR theme, effects & layout Try-It playground
├── tests/
│   ├── fixtures/             # Shared shortcut-vectors.json consumed by BOTH Rust cargo test and Vitest
│   ├── unit/                 # Vitest unit tests (94 tests across 7 suites: PBR, effects, shortcuts, settings, WASM, parity)
│   └── e2e/                  # Playwright live multi-extension Chromium MV3 strict-CSP & optical alignment suite (16 tests)
├── LICENSE                   # Verbatim PolyForm Noncommercial License 1.0.0
├── NOTICE                    # Mandatory attribution notices & Trademark/Icon reservation
├── COMMERCIAL_LICENSE.md     # Plain-English allowed/prohibited uses & commercial licensing policy
├── CONTRIBUTING.md           # Contribution workflow & Contributor Dual-Licensing Grant
└── SECURITY.md               # Privacy guarantees & defense-in-depth security posture
```

---

## Built Footprint (`dist/chrome` — v2.0.0)

| Artifact | Raw Size | Gzipped (level 9) |
| :--- | ---: | ---: |
| `content.js` *(Shadow DOM bar + minified base & effects CSS + PBR Canvas 2D renderer + Extensions Drawer)* | 561.23 KB | 142.93 KB |
| `options.js` *(7-tab Settings + 3-col PBR Gallery + 2×3 Effects + Extensions + Live Preview)* | 494.33 KB | 128.63 KB |
| `background.js` *(service worker + ExtensionPowerController + favicon & icon caches)* | 142.88 KB | 42.08 KB |
| `wasm/hoverbar_core.wasm` | 54.62 KB | 22.86 KB |
| `chunks/chunk-*.js` *(shared ESM modules across Options, Popup, Welcome & Offscreen)* | 117.10 KB | 37.41 KB |
| `popup.js` *(2-tab Quick Style drawer + Bookmarks/Extensions popup)* | 49.34 KB | 14.91 KB |
| `welcome.js` *(interactive live PBR Try-It playground)* | 9.34 KB | 3.15 KB |
| `offscreen.js` *(ephemeral extension icon rasterizer)* | 1.23 KB | 0.75 KB |
| `options.css` + `popup.css` + `welcome.css` *(minified)* | 181.01 KB | 29.37 KB |
| Icons + HTML + `manifest.json` | 20.86 KB | 11.69 KB |
| **Total Extension (`dist/chrome`)** | **1,631.94 KB** | **433.77 KB** |
| *Optional `hoverbar-bridge` native binary (stripped Rust release, installed separately only if opted in)* | *301.70 KB* | *155.74 KB* |

---

## Security & Privacy

Hover Bar is **100% local with zero telemetry, zero analytics, and zero external network requests**. See [SECURITY.md](./SECURITY.md) for the full security review posture.

- **Required Permissions (`manifests/chrome.json`):**
  - `bookmarks` — Read, search, create, edit, reorder, sort, and delete your browser bookmarks.
  - `favicon` — Read cached site favicons locally via Chrome's `/_favicon/` API (proxied **by origin only** — never sending full URLs/paths/tokens).
  - `storage` — Persist your preferences (`chrome.storage.sync` stays well under the `8 KB` quota), machine-local extension power state (`chrome.storage.local`), local-only frecency history (strictly skipped in Incognito), and 5-second Undo snapshots (`chrome.storage.session`).
  - `scripting` — Inject the content script into already-open tabs immediately on first install/update so you don't have to reload tabs.
  - `management` — Required so the Extensions List, Pinned Pills, and Profiles work immediately on every Chrome MV3 install without MV3 Service Worker optional-binding failures (strictly blocks self-disable/self-uninstall and enterprise-managed policy extensions; resolves all options/homepage/details URLs server-side).
  - `offscreen` — Spawns an ephemeral `offscreen.html` document solely to rasterize real `chrome://extension-icon/*` images into PNG bytes for strict-CSP `<canvas>` rendering, auto-closing after `2 s` idle.
  - `host_permissions` (`http://*/*`, `https://*/*`) — Allow Hover Bar to appear on web pages you browse (also powers *Bookmark All Open Tabs* with zero extra permissions).
- **Optional Permissions (`optional_permissions` — Opt-In Only, Zero Install-Time Native Messaging Warnings):**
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

# Rust unit & binary E2E tests (26 tests) + Chrome build + Vitest unit tests (94 tests)
pnpm run test

# Live multi-extension Chromium MV3 Playwright E2E suite (16 tests: strict CSP, Trusted Types, PBR surfaces, Animated/Static effects, optical alignment, 2-tab Popup drawer, 7-tab Settings, Welcome order & Shadow DOM divider)
pnpm exec playwright install chromium   # first time only
pnpm exec playwright test --workers=1
```

### Multi-Agent SWE Orchestration Pack (`orchestration/`)
For multi-surface UI/UX overhauls or cross-stack TypeScript + Rust/WASM/Bridge refactors, see [`orchestration/README.md`](./orchestration/README.md) and [`orchestration/gemini-swe-orchestration-v3_2-hoverbar.zip`](./orchestration/gemini-swe-orchestration-v3_2-hoverbar.zip) for the audited, Hover Bar–customized `v3.2` orchestration toolkit (preflight, multi-runner verification, scope guard, `-U3` blind-review packaging, and Retina `@2x` visual QA).

---

## Roadmap

- [x] **Phase 1 — Chrome / Chromium MV3 (v2.0.0):** 33 perfected procedural Canvas 2D PBR themes (15 non-machined luxury metals + 18 non-metal PBR surfaces including Four Seasons, Weather, Dark/Warm OLED, Kyoto Ink & Gold, Sage Porcelain, and standalone Aerospace Carbon) + 17 toggleable Legacy Vault themes, 36 GPU-composited Animated & Static Theme Effects in a 2×3 bento, 3-zone 7-tab Settings with 6 palettes (*Warm Obsidian* default + *Match Browser* & *Match OS*) & sticky Shadow DOM Live Preview, compact 2-tab Popup Quick Style drawer (`Themes | Tune`), native Chrome Bookmarks Bar parity (tooltips, context menu, cross-tab Cut/Copy/Paste, drag-and-drop & 2-way sync), Extensions Power Suite + optional Rust Native Shortcut Bridge (`crates/hoverbar-bridge`), Rust/WASM fuzzy search, modularized architecture, and `100%` green unit (`94`), Rust (`26`), and MV3 E2E (`16`) verification.
- [ ] **Phase 2 — Firefox MV3 WebExtension:** Dedicated Firefox platform adapter (`src/platform/firefox.ts`), Firefox manifest, Mozilla Add-ons (AMO) packaging, and Firefox E2E verification.

---

## License & Commercial Use

Copyright (c) 2026 **googlyeyes47**.

- **License:** [PolyForm Noncommercial License 1.0.0](./LICENSE) (`PolyForm-Noncommercial-1.0.0`).
- **Required Notices & Trademarks:** See [`NOTICE`](./NOTICE). All copies and noncommercial derivatives must retain the license and `Required Notice:` lines and use a distinct name and icon.
- **No Commercial Use or Resale:** You may use, inspect, and modify Hover Bar for personal, educational, research, and other noncommercial purposes. **You may NOT alter and sell Hover Bar, republish monetized/clone store listings, or incorporate any portion of this codebase into a paid or commercial product** without a separate written commercial license — see [`COMMERCIAL_LICENSE.md`](./COMMERCIAL_LICENSE.md).
- **Contributions:** Pull requests are subject to the Contributor Dual-Licensing Grant in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

