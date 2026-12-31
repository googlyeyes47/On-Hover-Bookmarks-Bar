import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import { chromium, expect, test } from "@playwright/test";

const EXT_PATH = resolve(process.cwd(), "dist/chrome");

function startTortureServer(): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolvePromise) => {
    const server = createServer((req, res) => {
      if (req.url === "/fixture.css") {
        res.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
        res.end(`
          html { font-size: 10px !important; }
          body { margin: 0; padding: 0; min-height: 100vh; transform: translateZ(0); overflow: hidden; }
          #top-edge-btn { position: fixed; top: 0; left: 0; width: 140px; height: 24px; z-index: 2147483647; }
          #center-btn { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 160px; height: 48px; }
          #click-log { padding-top: 60px; }
        `);
        return;
      }

      if (req.url === "/strict-csp") {
        // Maximum CSP hostility: blocks inline style attributes, blocks ALL external/data images (img-src 'none'), requires Trusted Types
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'self'; style-src-attr 'none'; img-src 'none'; script-src 'unsafe-inline'; require-trusted-types-for 'script';",
        });
        res.end(`<!doctype html>
          <html>
            <head>
              <title>Strict CSP & Trusted Types Torture</title>
              <link rel="stylesheet" href="/fixture.css" />
            </head>
            <body>
              <button id="top-edge-btn">Top Edge Site Button</button>
              <button id="center-btn">Center Page Button</button>
              <div id="click-log">0</div>
              <div id="center-log">0</div>
              <script>
                window.__cspViolations = [];
                document.addEventListener('securitypolicyviolation', (e) => {
                  window.__cspViolations.push(e.violatedDirective + ':' + e.blockedURI);
                });
                document.getElementById('top-edge-btn').addEventListener('click', () => {
                  const el = document.getElementById('click-log');
                  el.textContent = String(Number(el.textContent) + 1);
                });
                document.getElementById('center-btn').addEventListener('click', () => {
                  const el = document.getElementById('center-log');
                  el.textContent = String(Number(el.textContent) + 1);
                });
              </script>
            </body>
          </html>`);
        return;
      }

      if (req.url === "/rtl") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          `<!doctype html><html dir="rtl"><head><title>RTL Page</title></head><body><h1>مرحبا</h1></body></html>`,
        );
        return;
      }

      if (req.url === "/raw.svg") {
        res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8" });
        res.end(
          `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="blue"/></svg>`,
        );
        return;
      }

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        `<!doctype html><html><head><title>Standard Page</title></head><body><h1>Hello</h1></body></html>`,
      );
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolvePromise({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Hover Bar Chrome MV3 passes strict CSP/Trusted Types, center-click non-blocking, XML/SVG guard, RTL, v1.3 3D/motion & reduced-motion, security validators, forward-move math, undo, and Rust WASM search", async () => {
  // Verify manifest has ZERO web_accessible_resources (SEC-02), NO "tabs" permission escalation, and strict extension_pages CSP
  const manifest = JSON.parse(readFileSync(join(EXT_PATH, "manifest.json"), "utf8")) as {
    permissions?: string[];
    web_accessible_resources?: unknown;
    content_security_policy?: { extension_pages?: string };
  };
  expect(manifest.web_accessible_resources).toBeUndefined();
  expect(manifest.permissions).not.toContain("tabs");
  expect(manifest.content_security_policy?.extension_pages).toContain("form-action 'none'");
  expect(manifest.content_security_policy?.extension_pages).toContain("frame-ancestors 'none'");

  const { server, baseUrl } = await startTortureServer();
  const userDataDir = mkdtempSync(join(tmpdir(), "hoverbar-e2e-"));

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      "--no-sandbox",
      "--disable-gpu",
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent("serviceworker", { timeout: 15_000 });
    }
    const extId = new URL(sw.url()).host;
    expect(extId).toBeTruthy();

    // Seed real bookmarks in Bookmarks Bar ("1")
    await sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      await chrome.bookmarks.create({
        parentId: "1",
        title: "GitHub Pull Requests",
        url: "https://github.com/pulls",
      });
      await chrome.bookmarks.create({
        parentId: "1",
        title: "Rust Language",
        url: "https://www.rust-lang.org/",
      });
      await chrome.bookmarks.create({
        parentId: "1",
        title: "東京タワー案内",
        url: "https://tokyotower.jp/",
      });
      const folder = await chrome.bookmarks.create({
        parentId: "1",
        title: "Work Folder",
      });
      await chrome.bookmarks.create({
        parentId: folder.id,
        title: "Google Docs",
        url: "https://docs.google.com/",
      });
    });

    // 1. Strict CSP (img-src 'none' + style-src-attr 'none' + Trusted Types)
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto(`${baseUrl}/strict-csp`, { waitUntil: "networkidle" });
    await page.waitForTimeout(250);

    expect(await page.locator("hoverbar-root").count()).toBe(0);

    // Top-edge site button clickable (no blocking invisible trigger div)
    await page.mouse.click(40, 2);
    await expect(page.locator("#click-log")).toHaveText("1");

    // Deliberate top-edge dwell reveals closed Shadow DOM with zero CSP/Trusted Types errors
    await page.mouse.move(300, 2);
    await page.waitForTimeout(350);
    expect(await page.locator("hoverbar-root").count()).toBe(1);

    // Sweep pointer across the revealed bar to exercise v1.3 pointer sheen & sliding hover pill under strict CSP
    await page.mouse.move(120, 16);
    await page.waitForTimeout(60);
    await page.mouse.move(260, 16);
    await page.waitForTimeout(60);

    const shadowExposed = await page.evaluate(() => {
      const host = document.querySelector("hoverbar-root");
      return host ? host.shadowRoot !== null : true;
    });
    expect(shadowExposed).toBe(false);

    // P0 regression check: clicking center of page while HoverBarUI is mounted MUST hit the page button (closed <dialog> never intercepts clicks!)
    const centerBox = await page.locator("#center-btn").boundingBox();
    expect(centerBox).not.toBeNull();
    if (centerBox) {
      const cx = centerBox.x + centerBox.width / 2;
      const cy = centerBox.y + centerBox.height / 2;
      await page.mouse.click(cx, cy);
      await expect(page.locator("#center-log")).toHaveText("1");

      // Wait for bar to auto-hide, then verify center click STILL hits host page cleanly
      await page.waitForTimeout(450);
      await page.mouse.click(cx, cy);
      await expect(page.locator("#center-log")).toHaveText("2");
    }

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);

    // 2. Non-HTML SVG document must not crash or inject hoverbar-root (C1)
    const svgPage = await context.newPage();
    const svgErrors: string[] = [];
    svgPage.on("pageerror", (err) => svgErrors.push(err.message));
    await svgPage.goto(`${baseUrl}/raw.svg`, { waitUntil: "networkidle" });
    await svgPage.mouse.move(50, 2);
    await svgPage.waitForTimeout(300);
    expect(await svgPage.locator("hoverbar-root").count()).toBe(0);
    expect(svgErrors).toEqual([]);
    await svgPage.close();

    // 3. RTL document mounts cleanly with LTR isolated shadow host (H4)
    const rtlPage = await context.newPage();
    const rtlErrors: string[] = [];
    rtlPage.on("pageerror", (err) => rtlErrors.push(err.message));
    await rtlPage.goto(`${baseUrl}/rtl`, { waitUntil: "networkidle" });
    await rtlPage.mouse.move(200, 2);
    await rtlPage.waitForTimeout(300);
    expect(await rtlPage.locator("hoverbar-root").count()).toBe(1);
    const hostDir = await rtlPage.evaluate(() => {
      const host = document.querySelector("hoverbar-root");
      return host ? getComputedStyle(host).direction : "";
    });
    expect(hostDir).toBe("ltr");
    expect(rtlErrors).toEqual([]);
    await rtlPage.close();

    // 4. Options page (6-tab Studio + Live Preview + 6 Tactile Presets + v1.3 3D/reduced-motion + RPC verification)
    const optionsPage = await context.newPage();
    const optionsErrors: string[] = [];
    optionsPage.on("pageerror", (err) => optionsErrors.push(err.message));
    await optionsPage.goto(`chrome-extension://${extId}/options.html`, {
      waitUntil: "networkidle",
    });
    await expect(optionsPage.locator("h1")).toContainText("Hover Bar");
    await expect(optionsPage.locator(".pill")).toContainText("Rust/WASM Engine · Active");
    await expect(optionsPage.locator('.tab-list[role="tablist"]')).toBeVisible();
    await expect(optionsPage.locator('.tab-list [role="tab"]')).toHaveCount(7);
    await expect(optionsPage.locator(".preset-card")).toHaveCount(6);

    // Click "Tactile 3D Studio" preset and verify Live Preview sync + crisp resting transform: none
    await optionsPage.getByRole("radio", { name: /Tactile 3D Studio/i }).click();
    await optionsPage.waitForTimeout(260);
    const previewState = await optionsPage.evaluate(() => {
      const host = document.querySelector(".preview-shadow-host");
      const sr = host?.shadowRoot;
      const root = sr?.querySelector<HTMLElement>(".hb-root");
      const bar = sr?.querySelector<HTMLElement>(".hb-bar");
      const cs = bar ? getComputedStyle(bar) : null;
      return {
        depth: root?.dataset.depth ?? "",
        motionStyle: root?.dataset.motionStyle ?? "",
        barTransform: cs?.transform ?? "",
      };
    });
    expect(previewState.depth).toBe("sculpted");
    expect(previewState.motionStyle).toBe("spring");
    expect(previewState.barTransform).toBe("none");

    // Verify prefers-reduced-motion: reduce freezes Test Reveal to transform: none & 0s transitions
    await optionsPage.emulateMedia({ reducedMotion: "reduce" });
    await optionsPage.getByRole("button", { name: /Test Reveal/i }).click();
    await optionsPage.waitForTimeout(80);
    const reducedState = await optionsPage.evaluate(() => {
      const host = document.querySelector(".preview-shadow-host");
      const bar = host?.shadowRoot?.querySelector<HTMLElement>(".hb-bar");
      const cs = bar ? getComputedStyle(bar) : null;
      return {
        transform: cs?.transform ?? "",
        transitionDuration: cs?.transitionDuration ?? "",
        animationName: cs?.animationName ?? "",
      };
    });
    expect(reducedState.transform).toBe("none");
    expect(reducedState.transitionDuration).toBe("0s");
    expect(reducedState.animationName).toBe("none");
    await optionsPage.emulateMedia({ reducedMotion: "no-preference" });

    // v1.4 + v2.0.1: Verify 35 perfected Hover Bar theme swatches (15 Luxury Metals + 20 Non-Metal PBR Surfaces), Satin Silver Aluminum (daylight-brushed-metal) + pinned dropdown Menu match, and Size Presets
    await expect(optionsPage.locator(".theme-chip")).toHaveCount(35);
    await optionsPage
      .locator('.theme-chip[role="radio"][data-theme-id="daylight-brushed-metal"]')
      .click();
    await optionsPage.locator(".preview-menu-btn").click();
    await optionsPage.waitForTimeout(200);
    const brushedState = await optionsPage.evaluate(() => {
      const host = document.querySelector(".preview-shadow-host");
      const sr = host?.shadowRoot;
      const root = sr?.querySelector<HTMLElement>(".hb-root");
      const bar = sr?.querySelector<HTMLElement>(".hb-bar");
      const menu = sr?.querySelector<HTMLElement>(".hb-menu:not([hidden])");
      return {
        texture: root?.dataset.texture ?? "",
        matchDropdown: root?.dataset.matchDropdown ?? "",
        barBgImg: bar ? getComputedStyle(bar).backgroundImage : "",
        menuBgImg: menu ? getComputedStyle(menu).backgroundImage : "",
        menuVisible: Boolean(menu),
      };
    });
    expect(brushedState.texture).toBe("brushed-metal");
    expect(brushedState.matchDropdown).toBe("true");
    expect(brushedState.barBgImg).toContain("linear-gradient");
    expect(brushedState.barBgImg).not.toContain("repeating-linear-gradient");
    expect(brushedState.menuVisible).toBe(true);
    expect(brushedState.menuBgImg).toContain("linear-gradient");
    expect(brushedState.menuBgImg).not.toContain("repeating-linear-gradient");
    expect(brushedState.menuBgImg).not.toBe(brushedState.barBgImg);

    // Verify Size Scale preset ("Large") applies harmonious bar height, icon, font & gap cleanly
    await optionsPage.getByRole("radio", { name: /^Large/i }).click();
    await optionsPage.waitForTimeout(150);
    const sizeAfterLarge = await optionsPage.evaluate(async () => {
      const res = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
      return res.data?.settings;
    });
    expect(sizeAfterLarge?.barHeightPx).toBe(48);
    expect(sizeAfterLarge?.itemGapPx).toBe(10);
    expect(sizeAfterLarge?.iconSizePx).toBe(22);

    // Mock EyeDropper sampling worst-case mid-gray #767676 & graceful AbortError
    await optionsPage.evaluate(() => {
      let calls = 0;
      (window as unknown as { EyeDropper: unknown }).EyeDropper = class {
        async open() {
          calls++;
          if (calls === 1) return { sRGBHex: "#767676" };
          throw new DOMException("Canceled", "AbortError");
        }
      };
    });
    // Expand collapsible Custom Colors & Pure-CSS Textures disclosure before clicking Eyedropper
    const customSurfaceSummary = optionsPage.locator(
      "#hb-custom-surface-card .custom-surface-summary",
    );
    if (
      !(await optionsPage.getByRole("button", { name: /Pick from Chrome Toolbar/i }).isVisible())
    ) {
      await customSurfaceSummary.click();
    }
    await optionsPage.getByRole("button", { name: /Pick from Chrome Toolbar/i }).click();
    await optionsPage.waitForTimeout(150);
    const afterSample = await optionsPage.evaluate(async () => {
      const res = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
      return res.data?.settings;
    });
    expect(afterSample?.themeSurfaceMode).toBe("custom");
    expect(afterSample?.customBarHex).toBe("#767676");
    // Second click triggers AbortError -> must be silent with zero page errors
    await optionsPage.getByRole("button", { name: /Pick from Chrome Toolbar/i }).click();
    await optionsPage.waitForTimeout(100);

    // Unpin preview menu, click "Floating Glass" curated preset and verify settings update cleanly with zero page errors
    await optionsPage.locator(".preview-menu-btn").click();
    await optionsPage.getByRole("radio", { name: /Floating Glass/i }).click();
    await optionsPage.waitForTimeout(150);
    expect(optionsErrors).toEqual([]);

    const rpcChecks = await optionsPage.evaluate(async () => {
      const call = (msg: unknown) => chrome.runtime.sendMessage(msg);

      // Verify Floating Glass preset persisted (including v1.3 depth3d & motionStyle)
      const afterPreset = await call({ type: "GET_SETTINGS" });

      // SEC-01: javascript: URL must be rejected
      const badCreate = await call({
        type: "CREATE_BOOKMARK",
        parentId: "1",
        title: "XSS",
        url: "javascript:alert(1)",
      });

      // Root node parentId "0" must be rejected explicitly
      const rootCreate = await call({
        type: "CREATE_BOOKMARK",
        parentId: "0",
        title: "Root Escape",
        url: "https://example.com/",
      });

      // SET_GLOBAL_PIN must be ignored when pinScope is "tab"
      await call({ type: "UPDATE_SETTINGS", patch: { pinScope: "tab", globalPinned: false } });
      const pinIgnored = await call({ type: "SET_GLOBAL_PIN", pinned: true });

      // C2: Forward same-parent move [0, 1, 2, 3]: moving item 0 "after" item 1 (index 2) -> lands at index 1!
      const before = await chrome.bookmarks.getChildren("1");
      const firstId = before[0]?.id ?? "";
      const secondId = before[1]?.id ?? "";
      const thirdId = before[2]?.id ?? "";
      await call({ type: "MOVE_BOOKMARK", id: firstId, parentId: "1", index: 2 });
      const afterMove = await chrome.bookmarks.getChildren("1");
      const movedOrder = afterMove.map((n) => n.id);

      // C5 + M3: Delete + Session Undo restores exact bookmark
      const delRes = await call({ type: "DELETE_BOOKMARK", id: firstId });
      const undoRes = await call({ type: "UNDO_DELETE", token: delRes.data.undoToken });
      const afterUndo = await chrome.bookmarks.getChildren("1");

      // v1.2 SORT_FOLDER + Undo: puts "Work Folder" first, then A-Z, and Undo restores previous order!
      const preSortIds = afterUndo.map((n) => n.id);
      const sortRes = await call({ type: "SORT_FOLDER", folderId: "1", mode: "folders-first-az" });
      const sortedChildren = await chrome.bookmarks.getChildren("1");
      const sortedFirstTitle = sortedChildren[0]?.title ?? "";
      const undoSortRes = await call({ type: "UNDO_DELETE", token: sortRes.data.undoToken });
      const restoredSortIds = (await chrome.bookmarks.getChildren("1")).map((n) => n.id);

      // v1.2 BOOKMARK_ALL_TABS + Undo (zero "tabs" permission — uses existing http/https host_permissions!)
      const saveTabsRes = await call({
        type: "BOOKMARK_ALL_TABS",
        parentId: "1",
        folderTitle: "E2E Saved Tabs",
      });
      const countAfterSaveTabs = (await chrome.bookmarks.getChildren("1")).length;
      const undoSaveTabsRes = await call({
        type: "UNDO_DELETE",
        token: saveTabsRes.data.undoToken,
      });
      const countAfterUndoSaveTabs = (await chrome.bookmarks.getChildren("1")).length;

      return {
        presetLayout: afterPreset.data?.settings?.barLayout,
        presetShadow: afterPreset.data?.settings?.shadowPreset,
        presetDepth: afterPreset.data?.settings?.depth3d,
        presetMotion: afterPreset.data?.settings?.motionStyle,
        badCreateOk: badCreate.ok,
        rootCreateOk: rootCreate.ok,
        globalPinnedWhileTabScope: pinIgnored.data?.globalPinned,
        expectedOrder: [secondId, firstId, thirdId],
        actualFirstThree: movedOrder.slice(0, 3),
        undoOk: undoRes.ok && undoRes.data?.ok,
        countAfterUndo: afterUndo.length,
        sortOk: sortRes.ok && sortRes.data?.ok,
        sortedFirstTitle,
        undoSortOk: undoSortRes.ok && undoSortRes.data?.ok,
        sortRestoredExact: JSON.stringify(restoredSortIds) === JSON.stringify(preSortIds),
        saveTabsOk: saveTabsRes.ok && saveTabsRes.data?.createdCount >= 1,
        countAfterSaveTabs,
        undoSaveTabsOk: undoSaveTabsRes.ok && undoSaveTabsRes.data?.ok,
        countAfterUndoSaveTabs,
      };
    });

    expect(rpcChecks.presetLayout).toBe("floating");
    expect(rpcChecks.presetShadow).toBe("floating");
    expect(rpcChecks.presetDepth).toBe("sculpted");
    expect(rpcChecks.presetMotion).toBe("spring");
    expect(rpcChecks.badCreateOk).toBe(false);
    expect(rpcChecks.rootCreateOk).toBe(false);
    expect(rpcChecks.globalPinnedWhileTabScope).toBe(false);
    expect(rpcChecks.actualFirstThree).toEqual(rpcChecks.expectedOrder);
    expect(rpcChecks.undoOk).toBe(true);
    expect(rpcChecks.countAfterUndo).toBe(4);
    expect(rpcChecks.sortOk).toBe(true);
    expect(rpcChecks.sortedFirstTitle).toBe("Work Folder");
    expect(rpcChecks.undoSortOk).toBe(true);
    expect(rpcChecks.sortRestoredExact).toBe(true);
    expect(rpcChecks.saveTabsOk).toBe(true);
    expect(rpcChecks.countAfterSaveTabs).toBe(5);
    expect(rpcChecks.undoSaveTabsOk).toBe(true);
    expect(rpcChecks.countAfterUndoSaveTabs).toBe(4);

    // 5. Popup page: Rust WASM fuzzy search (ASCII + CJK) with zero-innerHTML <mark> highlights + Style drawer
    const popupPage = await context.newPage();
    const popupErrors: string[] = [];
    popupPage.on("pageerror", (err) => popupErrors.push(err.message));
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, {
      waitUntil: "networkidle",
    });
    await expect(popupPage.locator(".badge")).toContainText("Rust WASM");
    const searchInput = popupPage.locator('input[type="search"]');
    await searchInput.fill("ghpr");
    await expect(popupPage.locator(".row-title").first()).toHaveText("GitHub Pull Requests");
    expect(await popupPage.locator("mark.hb-match").count()).toBeGreaterThan(0);

    await searchInput.fill("東京");
    await expect(popupPage.locator(".row-title").first()).toHaveText("東京タワー案内");
    expect(await popupPage.locator("mark.hb-match").first().textContent()).toBe("東京");
    expect(popupErrors).toEqual([]);

    // 6. Welcome playground: interactive 6-preset Try-It strip renders cleanly with zero errors
    const welcomePage = await context.newPage();
    const welcomeErrors: string[] = [];
    welcomePage.on("pageerror", (err) => welcomeErrors.push(err.message));
    await welcomePage.goto(`chrome-extension://${extId}/welcome.html`, {
      waitUntil: "networkidle",
    });
    await expect(welcomePage.locator("h1")).toContainText("Welcome to Hover Bar");
    await expect(welcomePage.locator(".try-pill")).toHaveCount(6);
    expect(welcomeErrors).toEqual([]);

    // 7. v1.5.0 Right-Side Bar Icons: individual toggles, Live Preview parity, exclusive right-click bar context menu,
    //    hidden Search + safe Escape focus, hidden Pin toggle, 0px .hb-actions collapse + width reclaim, item right-click & Shift+F10
    await optionsPage.bringToFront();
    await optionsPage.getByRole("tab", { name: /Bookmarks & Actions/i }).click();
    await optionsPage.getByRole("switch", { name: /Search \(Alt\+\/\)/i }).click();
    await optionsPage.getByRole("switch", { name: /^Pin\b/i }).click();
    await optionsPage.waitForTimeout(180);

    // Verify Sticky Live Preview hides Search & Pin immediately, keeps Quick-Bookmark & Settings, and exposes Preview Right-Click pill
    const previewPartial = await optionsPage.evaluate(() => {
      const host = document.querySelector(".preview-shadow-host") as HTMLElement | null;
      const sr = host?.shadowRoot;
      const actions = sr?.querySelector(".hb-actions") as HTMLElement | null;
      const btns = Array.from(sr?.querySelectorAll(".hb-actions .hb-icon-btn") ?? []).map((b) => ({
        label: b.getAttribute("aria-label") ?? "",
        hidden: (b as HTMLElement).hidden,
      }));
      const ctxBtn = document.querySelector(".preview-ctx-btn") as HTMLButtonElement | null;
      return {
        actionsHidden: Boolean(actions?.hidden),
        btns,
        ctxBtnHidden: Boolean(ctxBtn?.hidden),
      };
    });
    expect(previewPartial.actionsHidden).toBe(false);
    expect(previewPartial.ctxBtnHidden).toBe(false);
    expect(previewPartial.btns.find((b) => /search/i.test(b.label))?.hidden).toBe(true);
    expect(previewPartial.btns.find((b) => /pin/i.test(b.label))?.hidden).toBe(true);
    expect(previewPartial.btns.find((b) => /bookmark/i.test(b.label))?.hidden).toBe(false);
    expect(previewPartial.btns.find((b) => /settings/i.test(b.label))?.hidden).toBe(false);

    // Reload Options to verify persistence
    await optionsPage.reload({ waitUntil: "networkidle" });
    const persistedPartial = await optionsPage.evaluate(async () => {
      const res = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
      return res.data?.settings;
    });
    expect(persistedPartial?.showSearchButton).toBe(false);
    expect(persistedPartial?.showPinButton).toBe(false);
    expect(persistedPartial?.showQuickBookmarkButton).toBe(true);
    expect(persistedPartial?.showSettingsButton).toBe(true);

    // Live strict-CSP content page verification via CDP closed Shadow DOM inspection
    const v15Page = await context.newPage();
    const v15PageErrors: string[] = [];
    v15Page.on("pageerror", (err) => v15PageErrors.push(err.message));
    await v15Page.setViewportSize({ width: 1280, height: 720 });
    await v15Page.goto(`${baseUrl}/strict-csp`, { waitUntil: "networkidle" });
    await v15Page.mouse.move(320, 2);
    await v15Page.waitForTimeout(380);

    // Closed shadow DOM invariant still holds
    const v15ShadowClosed = await v15Page.evaluate(() => {
      const host = document.querySelector("hoverbar-root");
      return Boolean(host) && host?.shadowRoot === null;
    });
    expect(v15ShadowClosed).toBe(true);

    const cdp = await context.newCDPSession(v15Page);
    const readClosedBar = async () => {
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let shadowBackendId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          shadowBackendId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      if (!shadowBackendId) throw new Error("hoverbar-root closed shadowRoot not found");
      const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: shadowBackendId });
      const evalRes = await cdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: `function() {
          const sr = this;
          const bar = sr.querySelector(".hb-bar");
          const items = sr.querySelector(".hb-items");
          const actions = sr.querySelector(".hb-actions");
          const searchWrap = sr.querySelector(".hb-search-wrap");
          const searchInput = sr.querySelector(".hb-search-input");
          const iconBtns = Array.from(sr.querySelectorAll(".hb-actions .hb-icon-btn")).map((b) => ({
            label: b.getAttribute("aria-label") || "",
            hidden: b.hidden,
            width: Math.round(b.getBoundingClientRect().width),
          }));
          const itemEls = Array.from(sr.querySelectorAll(".hb-items .hb-item:not([hidden])"));
          const firstItem = itemEls[0];
          const lastItem = itemEls[itemEls.length - 1];
          const itemsRect = items ? items.getBoundingClientRect() : null;
          const lastRect = lastItem ? lastItem.getBoundingClientRect() : null;
          const firstRect = firstItem ? firstItem.getBoundingClientRect() : null;
          const actionsRect = actions ? actions.getBoundingClientRect() : null;
          const ctxMenu = sr.querySelector('.hb-menu[data-context="true"]');
          const ctxItems = Array.from(ctxMenu ? ctxMenu.querySelectorAll(".hb-menu-item") : []).map((el) => {
            const r = el.getBoundingClientRect();
            return {
              text: (el.textContent || "").trim(),
              disabled: el.disabled || el.getAttribute("aria-disabled") === "true",
              cx: Math.round(r.left + r.width / 2),
              cy: Math.round(r.top + r.height / 2),
            };
          });
          const ctxSubMenu = sr.querySelector('.hb-menu[data-context-sub="true"]');
          const ctxSubItems = Array.from(ctxSubMenu ? ctxSubMenu.querySelectorAll(".hb-menu-item") : []).map((el) => {
            const r = el.getBoundingClientRect();
            return {
              text: (el.textContent || "").trim(),
              disabled: el.disabled || el.getAttribute("aria-disabled") === "true",
              cx: Math.round(r.left + r.width / 2),
              cy: Math.round(r.top + r.height / 2),
            };
          });
          const searchMenu = sr.querySelector("#hb-search-listbox");
          const searchResults = Array.from(searchMenu ? searchMenu.querySelectorAll(".hb-menu-item") : []).map((el) => (el.textContent || "").trim());
          const ae = sr.activeElement;
          return {
            barOpen: bar?.dataset.open === "true",
            barPinned: bar?.dataset.pinned === "true",
            itemsWidth: itemsRect ? Math.round(itemsRect.width) : 0,
            actionsHidden: Boolean(actions?.hidden),
            actionsDisplay: actions ? getComputedStyle(actions).display : "",
            actionsWidth: actionsRect ? Math.round(actionsRect.width) : 0,
            searchOpen: Boolean(searchWrap && !searchWrap.hidden),
            searchInputFocused: ae === searchInput,
            activeHidden: Boolean(ae && (ae.hidden || ae.closest?.("[hidden]"))),
            iconBtns,
            ctxItems,
            ctxSubItems,
            searchResults,
            firstItemCenter: firstRect ? { x: Math.round(firstRect.left + firstRect.width / 2), y: Math.round(firstRect.top + firstRect.height / 2) } : null,
            emptyBarPoint: itemsRect && lastRect ? { x: Math.round(Math.min(itemsRect.right - 16, lastRect.right + 40)), y: Math.round(itemsRect.top + itemsRect.height / 2) } : null,
          };
        }`,
      });
      return evalRes.result.value as {
        barOpen: boolean;
        barPinned: boolean;
        itemsWidth: number;
        actionsHidden: boolean;
        actionsDisplay: string;
        actionsWidth: number;
        searchOpen: boolean;
        searchInputFocused: boolean;
        activeHidden: boolean;
        iconBtns: Array<{ label: string; hidden: boolean; width: number }>;
        ctxItems: Array<{ text: string; disabled: boolean; cx: number; cy: number }>;
        ctxSubItems: Array<{ text: string; disabled: boolean; cx: number; cy: number }>;
        searchResults: string[];
        firstItemCenter: { x: number; y: number } | null;
        emptyBarPoint: { x: number; y: number } | null;
      };
    };

    const partialBar = await readClosedBar();
    expect(partialBar.barOpen).toBe(true);
    expect(partialBar.actionsHidden).toBe(false);
    expect(partialBar.iconBtns.find((b) => /search/i.test(b.label))?.hidden).toBe(true);
    expect(partialBar.iconBtns.find((b) => /pin/i.test(b.label))?.hidden).toBe(true);
    expect(
      partialBar.iconBtns.find((b) =>
        /(Bookmark this page|Edit bookmark|Quick bookmark)/i.test(b.label),
      )?.hidden,
    ).toBe(false);
    expect(partialBar.iconBtns.find((b) => /settings/i.test(b.label))?.hidden).toBe(false);
    const baselineItemsWidth = partialBar.itemsWidth;
    expect(partialBar.emptyBarPoint).not.toBeNull();

    // Right-click empty bar space: ONLY hidden Search & Pin appear (Quick-Bookmark & Settings are NOT in context menu!)
    if (!partialBar.emptyBarPoint) throw new Error("emptyBarPoint missing");
    await v15Page.mouse.click(partialBar.emptyBarPoint.x, partialBar.emptyBarPoint.y, {
      button: "right",
    });
    await v15Page.waitForTimeout(120);
    const partialCtx = await readClosedBar();
    expect(partialCtx.ctxItems.some((i) => /Search bookmarks/i.test(i.text))).toBe(true);
    expect(partialCtx.ctxItems.some((i) => /Pin bar open/i.test(i.text))).toBe(true);
    expect(partialCtx.ctxItems.some((i) => /Bookmark this page/i.test(i.text))).toBe(false);
    expect(partialCtx.ctxItems.some((i) => /Hover Bar Settings/i.test(i.text))).toBe(false);

    // Click hidden Search from context menu -> search opens, finds "GitHub Pull Requests", Escape never focuses hidden searchBtn
    const searchCtxItem = partialCtx.ctxItems.find((i) => /Search bookmarks/i.test(i.text));
    if (!searchCtxItem) throw new Error("Search context menu item missing");
    await v15Page.mouse.click(searchCtxItem.cx, searchCtxItem.cy);
    await v15Page.waitForTimeout(140);
    const searchOpened = await readClosedBar();
    expect(searchOpened.searchOpen).toBe(true);
    expect(searchOpened.searchInputFocused).toBe(true);
    await v15Page.keyboard.type("ghpr");
    await v15Page.waitForTimeout(220);
    const searchQueried = await readClosedBar();
    expect(searchQueried.searchResults.some((t) => /GitHub Pull Requests/i.test(t))).toBe(true);
    await v15Page.keyboard.press("Escape");
    await v15Page.waitForTimeout(120);
    const afterSearchEsc = await readClosedBar();
    expect(afterSearchEsc.searchOpen).toBe(false);
    expect(afterSearchEsc.activeHidden).toBe(false);

    // Right-click empty bar space -> click hidden Pin -> bar stays open when mouse leaves -> context menu flips to Unpin bar
    await v15Page.mouse.click(partialBar.emptyBarPoint.x, partialBar.emptyBarPoint.y, {
      button: "right",
    });
    await v15Page.waitForTimeout(120);
    const pinCtxItem = (await readClosedBar()).ctxItems.find((i) => /Pin bar open/i.test(i.text));
    if (!pinCtxItem) throw new Error("Pin context menu item missing");
    await v15Page.mouse.click(pinCtxItem.cx, pinCtxItem.cy);
    await v15Page.waitForTimeout(120);
    await v15Page.mouse.move(400, 320);
    await v15Page.waitForTimeout(450);
    const pinnedBar = await readClosedBar();
    expect(pinnedBar.barPinned).toBe(true);
    expect(pinnedBar.barOpen).toBe(true);

    // Right-click again -> verify label updated to Unpin bar and click it to unpin
    await v15Page.mouse.click(partialBar.emptyBarPoint.x, partialBar.emptyBarPoint.y, {
      button: "right",
    });
    await v15Page.waitForTimeout(120);
    const unpinCtxItem = (await readClosedBar()).ctxItems.find((i) => /Unpin bar/i.test(i.text));
    expect(unpinCtxItem).toBeDefined();
    if (unpinCtxItem) {
      await v15Page.mouse.click(unpinCtxItem.cx, unpinCtxItem.cy);
      await v15Page.waitForTimeout(120);
    }
    expect((await readClosedBar()).barPinned).toBe(false);

    // Hide ALL 4 right icons via Options "Hide All" + hide Extensions icon on dedicated Extensions tab -> verify Live Preview collapses .hb-actions to 0px
    await optionsPage.bringToFront();
    await optionsPage.getByRole("tab", { name: /Bookmarks & Actions/i }).click();
    await optionsPage.getByRole("button", { name: "Hide All" }).click();
    await optionsPage.locator("#tab-extensions").click();
    await optionsPage.getByRole("switch", { name: /Show Extensions Icon on Bar/i }).click();
    await optionsPage.waitForTimeout(180);
    const previewAllHidden = await optionsPage.evaluate(() => {
      const sr = (document.querySelector(".preview-shadow-host") as HTMLElement | null)?.shadowRoot;
      const actions = sr?.querySelector(".hb-actions") as HTMLElement | null;
      return {
        actionsHidden: Boolean(actions?.hidden),
        actionsWidth: Math.round(actions?.getBoundingClientRect().width ?? -1),
      };
    });
    expect(previewAllHidden.actionsHidden).toBe(true);
    expect(previewAllHidden.actionsWidth).toBe(0);

    // Return to live strict-CSP content page: .hb-actions collapses to 0px, .hb-items reclaims width,
    // empty bar right-click, bookmark item right-click, AND Shift+F10 keyboard trigger all expose all hidden actions!
    await v15Page.bringToFront();
    await v15Page.mouse.move(320, 2);
    await v15Page.waitForTimeout(380);
    const allHiddenBar = await readClosedBar();
    expect(allHiddenBar.actionsHidden).toBe(true);
    expect(allHiddenBar.actionsDisplay).toBe("none");
    expect(allHiddenBar.actionsWidth).toBe(0);
    expect(allHiddenBar.itemsWidth).toBeGreaterThan(baselineItemsWidth);

    // Empty-space right-click exposes all 4 hidden utility actions + hidden Extensions list
    if (!allHiddenBar.emptyBarPoint || !allHiddenBar.firstItemCenter) {
      throw new Error("Missing bar anchor points");
    }
    await v15Page.mouse.click(allHiddenBar.emptyBarPoint.x, allHiddenBar.emptyBarPoint.y, {
      button: "right",
    });
    await v15Page.waitForTimeout(120);
    const allHiddenBgCtx = await readClosedBar();
    expect(allHiddenBgCtx.ctxItems.some((i) => /Extensions list/i.test(i.text))).toBe(true);
    expect(allHiddenBgCtx.ctxItems.some((i) => /Search bookmarks/i.test(i.text))).toBe(true);
    expect(allHiddenBgCtx.ctxItems.some((i) => /Bookmark this page/i.test(i.text))).toBe(true);
    expect(allHiddenBgCtx.ctxItems.some((i) => /Pin bar open/i.test(i.text))).toBe(true);
    expect(allHiddenBgCtx.ctxItems.some((i) => /Hover Bar Settings/i.test(i.text))).toBe(true);

    // Trigger Search from all-hidden state -> .hb-actions unhides cleanly, Escape re-collapses .hb-actions to 0px
    const hiddenSearchItem = allHiddenBgCtx.ctxItems.find((i) => /Search bookmarks/i.test(i.text));
    if (!hiddenSearchItem) throw new Error("Hidden search item missing");
    await v15Page.mouse.click(hiddenSearchItem.cx, hiddenSearchItem.cy);
    await v15Page.waitForTimeout(120);
    const allHiddenSearching = await readClosedBar();
    expect(allHiddenSearching.searchOpen).toBe(true);
    expect(allHiddenSearching.actionsHidden).toBe(false);
    await v15Page.keyboard.press("Escape");
    await v15Page.waitForTimeout(140);
    const allHiddenAfterEsc = await readClosedBar();
    expect(allHiddenAfterEsc.searchOpen).toBe(false);
    expect(allHiddenAfterEsc.actionsHidden).toBe(true);
    expect(allHiddenAfterEsc.actionsWidth).toBe(0);
    expect(allHiddenAfterEsc.activeHidden).toBe(false);

    // Right-click directly on a bookmark item (packed-bar anti-lockout) exposes all 5 hidden actions via adaptive Bar controls submenu
    await v15Page.mouse.click(allHiddenBar.firstItemCenter.x, allHiddenBar.firstItemCenter.y, {
      button: "right",
    });
    await v15Page.waitForTimeout(120);
    const itemCtx = await readClosedBar();
    const barControlsRow = itemCtx.ctxItems.find((i) => /Bar controls/i.test(i.text));
    expect(barControlsRow).toBeDefined();
    if (!barControlsRow) throw new Error("Bar controls submenu item missing");
    await v15Page.mouse.click(barControlsRow.cx, barControlsRow.cy);
    await v15Page.waitForTimeout(140);
    const itemSubCtx = await readClosedBar();
    expect(itemSubCtx.ctxSubItems.some((i) => /Extensions list/i.test(i.text))).toBe(true);
    expect(itemSubCtx.ctxSubItems.some((i) => /Search bookmarks/i.test(i.text))).toBe(true);
    expect(itemSubCtx.ctxSubItems.some((i) => /Bookmark this page/i.test(i.text))).toBe(true);
    expect(itemSubCtx.ctxSubItems.some((i) => /Pin bar open/i.test(i.text))).toBe(true);
    expect(itemSubCtx.ctxSubItems.some((i) => /Hover Bar Settings/i.test(i.text))).toBe(true);
    await v15Page.keyboard.press("Escape");
    await v15Page.waitForTimeout(80);
    await v15Page.keyboard.press("Escape");
    await v15Page.waitForTimeout(100);

    // Keyboard Shift+F10 recovery check (WCAG 2.1.1): opens context menu with Bar controls / Hover Bar Settings
    await v15Page.keyboard.press("Shift+F10");
    await v15Page.waitForTimeout(120);
    const kbdCtx = await readClosedBar();
    expect(kbdCtx.ctxItems.some((i) => /Hover Bar Settings|Bar controls/i.test(i.text))).toBe(true);
    await v15Page.keyboard.press("Escape");

    // 8. v2.0 Least-Privilege Manifest & Immediate Extensions List Verification
    // ("management" and "offscreen" are required so Chrome's MV3 SW initializes chrome.management.getAll
    // immediately on load; "nativeMessaging" stays strictly optional until user opts into the Native Bridge.)
    const builtManifest = JSON.parse(readFileSync(join(EXT_PATH, "manifest.json"), "utf8")) as {
      permissions?: string[];
      optional_permissions?: string[];
      web_accessible_resources?: unknown;
    };
    expect(builtManifest.permissions).toEqual([
      "bookmarks",
      "favicon",
      "storage",
      "scripting",
      "management",
      "offscreen",
    ]);
    expect(builtManifest.optional_permissions).toEqual(["nativeMessaging"]);
    expect(builtManifest.web_accessible_resources).toBeUndefined();

    // Unmodified dist/chrome must return real installed extensions immediately (zero "All 0" bug),
    // while optional nativeMessaging stays ungranted and fails closed cleanly.
    const extStateCheck = await optionsPage.evaluate(async () => {
      const state = await chrome.runtime.sendMessage({ type: "GET_EXTENSIONS_STATE" });
      const blockedSelfToggle = await chrome.runtime.sendMessage({
        type: "SET_EXTENSION_ENABLED",
        id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        enabled: false,
      });
      const pingUnpermitted = await chrome.runtime.sendMessage({
        type: "PING_NATIVE_BRIDGE",
      });
      return { state, blockedSelfToggle, pingUnpermitted };
    });
    expect(extStateCheck.state.ok).toBe(true);
    expect(extStateCheck.state.data.permissionGranted).toBe(true);
    expect(extStateCheck.state.data.nativeBridgePermissionGranted).toBe(false);
    expect(extStateCheck.state.data.items.length).toBeGreaterThanOrEqual(1);
    expect(
      extStateCheck.state.data.items.some((item: { isSelf?: boolean }) => item.isSelf === true),
    ).toBe(true);
    expect(extStateCheck.blockedSelfToggle.ok).toBe(false);
    expect(extStateCheck.pingUnpermitted.ok).toBe(true);
    expect(extStateCheck.pingUnpermitted.data.connected).toBe(false);
    expect(extStateCheck.pingUnpermitted.data.permissionGranted).toBe(false);

    // Re-show Extensions button in Options (on dedicated Extensions tab), verify Sticky Live Preview Extensions dropdown, and hover on strict-CSP page
    await optionsPage.bringToFront();
    await optionsPage.locator("#tab-extensions").click();
    await optionsPage.getByRole("switch", { name: /^Show Extensions Icon on Bar/i }).click();
    await optionsPage.waitForTimeout(160);
    await v15Page.bringToFront();
    await v15Page.mouse.move(320, 2);
    await v15Page.waitForTimeout(380);
    const extBtnRect = await (async () => {
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let sbId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          sbId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: sbId });
      const r = await cdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: `function() {
          const btn = this.querySelector(".hb-ext-btn");
          if (!btn || btn.hidden) return null;
          const b = btn.getBoundingClientRect();
          return { cx: Math.round(b.left + b.width / 2), cy: Math.round(b.top + b.height / 2) };
        }`,
      });
      return r.result.value as { cx: number; cy: number } | null;
    })();
    expect(extBtnRect).not.toBeNull();
    if (extBtnRect) {
      await v15Page.mouse.move(extBtnRect.cx, extBtnRect.cy);
      await v15Page.waitForTimeout(220);
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let sbId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          sbId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: sbId });
      const panelInfo = await cdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: `function() {
          const panel = this.querySelector('.hb-menu[data-panel="extensions"]');
          return {
            open: Boolean(panel),
            hasOnboard: Boolean(panel?.querySelector(".hb-ext-onboard")),
            rowCount: panel ? panel.querySelectorAll(".hb-ext-row, .hb-ext-tile").length : 0,
            text: (panel?.textContent || "").trim(),
          };
        }`,
      });
      const val = panelInfo.result.value as {
        open: boolean;
        hasOnboard: boolean;
        rowCount: number;
        text: string;
      };
      expect(val.open).toBe(true);
      expect(val.hasOnboard).toBe(false);
      expect(val.rowCount).toBeGreaterThanOrEqual(1);
      expect(val.text).toMatch(/Hover Bar/i);
    }

    // Zero CSP violations & zero page errors on strict-CSP page & Options
    const v15CspViolations = await v15Page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(v15CspViolations).toEqual([]);
    expect(v15PageErrors).toEqual([]);
    expect(optionsErrors).toEqual([]);
  } finally {
    await context.close();
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

function makeSolidPng(size: number, r: number, g: number, b: number): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++)
      c = (crcTable[(c ^ (buf[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const row = y * (1 + size * 4);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const px = row + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("Hover Bar v1.6 Hover-Expanding Extensions List works with real installed extension, offscreen canvas icons under strict img-src 'none' CSP, live toggle, self-protection, and Popup Extensions tab", async () => {
  const server = await startTortureServer();
  const userDataDir = mkdtempSync(join(tmpdir(), "hoverbar-v16-profile-"));
  const grantedExtDir = mkdtempSync(join(tmpdir(), "hoverbar-v16-granted-"));
  const fixtureExtDir = mkdtempSync(join(tmpdir(), "hoverbar-v16-fixture-"));

  // Copy built dist/chrome to temp dir and promote optional management + offscreen for deterministic headless grant
  cpSync(EXT_PATH, grantedExtDir, { recursive: true });
  const manifestPath = join(grantedExtDir, "manifest.json");
  const m = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    permissions: string[];
    optional_permissions?: string[];
  };
  m.permissions = Array.from(new Set([...m.permissions, "management", "offscreen"]));
  delete m.optional_permissions;
  writeFileSync(manifestPath, JSON.stringify(m, null, 2));

  // Build real 2nd MV3 fixture extension with crisp 48x48 #ff4400 PNG icon, options page & homepage
  mkdirSync(fixtureExtDir, { recursive: true });
  writeFileSync(join(fixtureExtDir, "icon48.png"), makeSolidPng(48, 255, 68, 0));
  writeFileSync(
    join(fixtureExtDir, "options.html"),
    "<!doctype html><title>Fixture Target Options</title><h1>Fixture Options</h1>",
  );
  writeFileSync(
    join(fixtureExtDir, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Hover Bar E2E Target Extension",
      short_name: "E2E Target",
      version: "2.4.1",
      description: "Fixture extension for live hover-expanding management E2E verification.",
      icons: { "48": "icon48.png" },
      options_ui: { page: "options.html", open_in_tab: true },
      homepage_url: "https://example.com/e2e-target",
    }),
  );

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: false,
    args: [
      `--disable-extensions-except=${grantedExtDir},${fixtureExtDir}`,
      `--load-extension=${grantedExtDir},${fixtureExtDir}`,
      "--no-sandbox",
      "--disable-gpu",
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 10_000 });
    const extId = new URL(sw.url()).host;

    const targetId = await sw.evaluate(async () => {
      const all = await chrome.management.getAll();
      return all.find((e) => e.name === "Hover Bar E2E Target Extension")?.id ?? "";
    });
    expect(targetId).toMatch(/^[a-p]{32}$/);

    // 1. Live strict-CSP content page: hover Extensions button -> expands list with real offscreen-rasterized orange canvas pixels!
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`${server.baseUrl}/strict-csp`, { waitUntil: "networkidle" });
    await page.bringToFront();
    await page.mouse.move(320, 2);
    await page.waitForTimeout(380);

    const cdp = await context.newCDPSession(page);
    const evalShadow = async <T>(fnSrc: string): Promise<T> => {
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let sbId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          sbId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      if (!sbId) throw new Error("hoverbar-root closed shadowRoot not found");
      const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: sbId });
      const res = await cdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: fnSrc,
      });
      return res.result.value as T;
    };

    const btnPos = await evalShadow<{ cx: number; cy: number } | null>(`function() {
      const b = this.querySelector(".hb-ext-btn")?.getBoundingClientRect();
      return b ? { cx: Math.round(b.left + b.width / 2), cy: Math.round(b.top + b.height / 2) } : null;
    }`);
    expect(btnPos).not.toBeNull();
    if (!btnPos) throw new Error("Missing extensions button");

    await page.mouse.move(btnPos.cx, btnPos.cy);
    await expect
      .poll(
        async () =>
          evalShadow<boolean>(
            `function() { return Boolean(this.querySelector('.hb-menu[data-panel="extensions"] .hb-ext-row')); }`,
          ),
        { timeout: 3000 },
      )
      .toBe(true);

    const extPanel = await evalShadow<{
      open: boolean;
      imgCount: number;
      rows: Array<{
        id: string;
        text: string;
        enabled: string;
        switchDisabled: boolean;
        switchCx: number;
        switchCy: number;
        centerPixel: number[];
      }>;
      searchCx: number;
      searchCy: number;
      viewBtnCx: number;
      viewBtnCy: number;
    }>(`function() {
      const panel = this.querySelector('.hb-menu[data-panel="extensions"]');
      if (!panel) return { open: false, imgCount: 0, rows: [], searchCx: 0, searchCy: 0, viewBtnCx: 0, viewBtnCy: 0 };
      const rows = Array.from(panel.querySelectorAll(".hb-ext-row")).map((row) => {
        const sw = row.querySelector(".hb-ext-switch");
        const swR = sw ? sw.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
        const canvas = row.querySelector("canvas");
        let centerPixel = [0, 0, 0, 0];
        if (canvas) {
          const ctx = canvas.getContext("2d");
          if (ctx) centerPixel = Array.from(ctx.getImageData(24, 24, 1, 1).data);
        }
        return {
          id: row.dataset.id || "",
          text: (row.textContent || "").trim(),
          enabled: row.dataset.enabled || "",
          switchDisabled: Boolean(sw && sw.disabled),
          switchCx: Math.round(swR.left + swR.width / 2),
          switchCy: Math.round(swR.top + swR.height / 2),
          centerPixel,
        };
      });
      const sR = panel.querySelector(".hb-ext-search")?.getBoundingClientRect();
      const vR = panel.querySelector(".hb-ext-view-btn")?.getBoundingClientRect();
      return {
        open: true,
        imgCount: panel.querySelectorAll("img").length,
        rows,
        searchCx: sR ? Math.round(sR.left + sR.width / 2) : 0,
        searchCy: sR ? Math.round(sR.top + sR.height / 2) : 0,
        viewBtnCx: vR ? Math.round(vR.left + vR.width / 2) : 0,
        viewBtnCy: vR ? Math.round(vR.top + vR.height / 2) : 0,
      };
    }`);

    expect(extPanel.open).toBe(true);
    // Strict img-src 'none' proof: ZERO <img> tags inside Shadow DOM!
    expect(extPanel.imgCount).toBe(0);
    const targetRow = extPanel.rows.find((r) => r.id === targetId);
    const selfRow = extPanel.rows.find((r) => r.id === extId);
    expect(targetRow).toBeDefined();
    expect(selfRow).toBeDefined();
    expect(targetRow?.enabled).toBe("true");
    expect(targetRow?.switchDisabled).toBe(false);
    expect(selfRow?.switchDisabled).toBe(true);
    // Real offscreen-rasterized #ff4400 PNG pixel proof on <canvas>!
    expect(targetRow?.centerPixel[0]).toBeGreaterThanOrEqual(245);
    expect(targetRow?.centerPixel[1]).toBeGreaterThanOrEqual(60);
    expect(targetRow?.centerPixel[1]).toBeLessThanOrEqual(76);
    expect(targetRow?.centerPixel[2]).toBeLessThanOrEqual(10);

    // 2. Instant live filtering
    await page.mouse.click(extPanel.searchCx, extPanel.searchCy);
    await page.keyboard.type("E2E Target");
    await page.waitForTimeout(100);
    const filteredCount = await evalShadow<number>(
      `function() { return this.querySelectorAll('.hb-menu[data-panel="extensions"] .hb-ext-row').length; }`,
    );
    expect(filteredCount).toBe(1);
    await page.keyboard.press("Escape"); // clears filter first!
    await page.waitForTimeout(100);
    const restoredCount = await evalShadow<number>(
      `function() { return this.querySelectorAll('.hb-menu[data-panel="extensions"] .hb-ext-row').length; }`,
    );
    expect(restoredCount).toBeGreaterThanOrEqual(2);

    // 3. Real 1-click disable & re-enable toggle via chrome.management.setEnabled()!
    if (!targetRow) throw new Error("Missing targetRow");
    await page.bringToFront();
    const enabledSwitchPos = await evalShadow<{ cx: number; cy: number } | null>(
      `function() {
        const sw = this.querySelector('.hb-ext-row[data-id="${targetId}"] .hb-ext-switch');
        if (!sw) return null;
        const r = sw.getBoundingClientRect();
        return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
      }`,
    );
    expect(enabledSwitchPos).not.toBeNull();
    if (enabledSwitchPos) {
      await page.mouse.click(enabledSwitchPos.cx, enabledSwitchPos.cy);
    }
    await expect
      .poll(
        async () => sw.evaluate(async (id) => (await chrome.management.get(id)).enabled, targetId),
        { timeout: 3000 },
      )
      .toBe(false);
    // Re-read row switch coords (sort order may move disabled row down) and re-enable
    const disabledSwitchPos = await evalShadow<{ cx: number; cy: number } | null>(
      `function() {
        const sw = this.querySelector('.hb-ext-row[data-id="${targetId}"] .hb-ext-switch');
        if (!sw) return null;
        const r = sw.getBoundingClientRect();
        return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
      }`,
    );
    expect(disabledSwitchPos).not.toBeNull();
    if (disabledSwitchPos) {
      await page.mouse.click(disabledSwitchPos.cx, disabledSwitchPos.cy);
    }
    await expect
      .poll(
        async () => sw.evaluate(async (id) => (await chrome.management.get(id)).enabled, targetId),
        { timeout: 3000 },
      )
      .toBe(true);

    // 4. Switch List -> Compact Grid view live
    await page.mouse.click(extPanel.viewBtnCx, extPanel.viewBtnCy);
    await page.waitForTimeout(160);
    const gridTileCount = await evalShadow<number>(
      `function() { return this.querySelectorAll('.hb-menu[data-panel="extensions"][data-view="grid"] .hb-ext-tile').length; }`,
    );
    expect(gridTileCount).toBeGreaterThanOrEqual(2);

    // 5. Security RPC checks (self-disable, self-uninstall, invalid ID rejected) + Popup Extensions tab
    const popupPage = await context.newPage();
    const popupErrors: string[] = [];
    popupPage.on("pageerror", (err) => popupErrors.push(err.message));
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, { waitUntil: "networkidle" });
    const secChecks = await popupPage.evaluate(async (selfId) => {
      const selfDisable = await chrome.runtime.sendMessage({
        type: "SET_EXTENSION_ENABLED",
        id: selfId,
        enabled: false,
      });
      const selfUninstall = await chrome.runtime.sendMessage({
        type: "UNINSTALL_EXTENSION",
        id: selfId,
      });
      const badId = await chrome.runtime.sendMessage({
        type: "SET_EXTENSION_ENABLED",
        id: "../evil",
        enabled: false,
      });
      return {
        selfDisableOk: selfDisable.ok,
        selfUninstallOk: selfUninstall.ok,
        badIdOk: badId.ok,
      };
    }, extId);
    expect(secChecks.selfDisableOk).toBe(false);
    expect(secChecks.selfUninstallOk).toBe(false);
    expect(secChecks.badIdOk).toBe(false);

    // Popup Extensions tab renders real target extension cleanly
    await popupPage.getByRole("tab", { name: /Extensions/i }).click();
    await expect(popupPage.locator(".ext-row .row-title").first()).toContainText(
      "Hover Bar E2E Target Extension",
    );

    // Zero strict-CSP violations & zero page errors
    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(popupErrors).toEqual([]);
  } finally {
    await context.close();
    server.server.close();
    rmSync(userDataDir, { recursive: true, force: true });
    rmSync(grantedExtDir, { recursive: true, force: true });
    rmSync(fixtureExtDir, { recursive: true, force: true });
  }
});

test("Hover Bar v1.7 Pinned Bar Pills, Shortcut Badges, Multi-Extension Profile Switching + 5s Undo, Self-Protection, Settings 4-Tab Studio, and Popup Extensions UI", async () => {
  const server = await startTortureServer();
  const userDataDir = mkdtempSync(join(tmpdir(), "hoverbar-v17-profile-"));
  const grantedExtDir = mkdtempSync(join(tmpdir(), "hoverbar-v17-granted-"));
  const alphaExtDir = mkdtempSync(join(tmpdir(), "hoverbar-v17-alpha-"));
  const betaExtDir = mkdtempSync(join(tmpdir(), "hoverbar-v17-beta-"));

  cpSync(EXT_PATH, grantedExtDir, { recursive: true });
  const manifestPath = join(grantedExtDir, "manifest.json");
  const m = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    permissions: string[];
    optional_permissions?: string[];
  };
  m.permissions = Array.from(new Set([...m.permissions, "management", "offscreen"]));
  m.optional_permissions = ["nativeMessaging"];
  writeFileSync(manifestPath, JSON.stringify(m, null, 2));

  // Real Fixture Alpha (#ff4400)
  mkdirSync(alphaExtDir, { recursive: true });
  writeFileSync(join(alphaExtDir, "icon48.png"), makeSolidPng(48, 255, 68, 0));
  writeFileSync(join(alphaExtDir, "options.html"), "<!doctype html><title>Alpha Options</title>");
  writeFileSync(
    join(alphaExtDir, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Fixture Alpha Extension",
      short_name: "Alpha",
      version: "1.1.0",
      icons: { "48": "icon48.png" },
      options_ui: { page: "options.html", open_in_tab: true },
    }),
  );

  // Real Fixture Beta (#0088ff)
  mkdirSync(betaExtDir, { recursive: true });
  writeFileSync(join(betaExtDir, "icon48.png"), makeSolidPng(48, 0, 136, 255));
  writeFileSync(
    join(betaExtDir, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Fixture Beta Extension",
      short_name: "Beta",
      version: "1.2.0",
      icons: { "48": "icon48.png" },
    }),
  );

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: false,
    args: [
      `--disable-extensions-except=${grantedExtDir},${alphaExtDir},${betaExtDir}`,
      `--load-extension=${grantedExtDir},${alphaExtDir},${betaExtDir}`,
      "--no-sandbox",
      "--disable-gpu",
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 10_000 });
    const extId = new URL(sw.url()).host;

    const ids = await sw.evaluate(async () => {
      const all = await chrome.management.getAll();
      return {
        alphaId: all.find((e) => e.name === "Fixture Alpha Extension")?.id ?? "",
        betaId: all.find((e) => e.name === "Fixture Beta Extension")?.id ?? "",
      };
    });
    expect(ids.alphaId).toMatch(/^[a-p]{32}$/);
    expect(ids.betaId).toMatch(/^[a-p]{32}$/);

    // 1. Configure Pinned Favorites, Shortcut Badge (rejecting dangerous Alt+F4), and "Focus" Profile via Options page RPCs
    const optionsPage = await context.newPage();
    const optionsErrors: string[] = [];
    optionsPage.on("pageerror", (err) => optionsErrors.push(err.message));
    await optionsPage.goto(`chrome-extension://${extId}/options.html#extensions-bridge`, {
      waitUntil: "networkidle",
    });

    // Verify deep-link #extensions-bridge activated Native Bridge sub-tab & shows Extension ID
    await expect(optionsPage.locator("#hb-ext-tab-bridge")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(optionsPage.locator("#hb-bridge-ext-id")).toHaveText(extId);
    await expect(optionsPage.locator("#hb-bridge-setup-wizard")).toBeVisible();
    await expect(optionsPage.locator("#hb-bridge-download-installer-btn")).toBeVisible();

    const setupResult = await optionsPage.evaluate(
      async ({ alphaId, betaId, selfId }) => {
        const pinA = await chrome.runtime.sendMessage({
          type: "TOGGLE_PIN_EXTENSION",
          id: alphaId,
          pinned: true,
        });
        const pinB = await chrome.runtime.sendMessage({
          type: "TOGGLE_PIN_EXTENSION",
          id: betaId,
          pinned: true,
        });
        const pinSelf = await chrome.runtime.sendMessage({
          type: "TOGGLE_PIN_EXTENSION",
          id: selfId,
          pinned: true,
        });
        const badChord = await chrome.runtime.sendMessage({
          type: "SET_EXTENSION_SHORTCUT",
          id: alphaId,
          chord: "Alt+F4",
        });
        const goodChord = await chrome.runtime.sendMessage({
          type: "SET_EXTENSION_SHORTCUT",
          id: alphaId,
          chord: "Alt+Shift+K",
        });
        const focusProf = await chrome.runtime.sendMessage({
          type: "SAVE_EXTENSION_PROFILE",
          profile: {
            name: "Focus",
            icon: "focus",
            mode: "exact",
            extensionIds: [alphaId],
          },
        });
        return { pinA, pinB, pinSelf, badChord, goodChord, focusProf };
      },
      { alphaId: ids.alphaId, betaId: ids.betaId, selfId: extId },
    );

    expect(setupResult.pinA.ok).toBe(true);
    expect(setupResult.pinB.ok).toBe(true);
    expect(setupResult.pinSelf.ok).toBe(false);
    expect(setupResult.badChord.ok).toBe(false);
    expect(setupResult.goodChord.ok).toBe(true);
    expect(setupResult.focusProf.ok).toBe(true);

    // Verify `/` Settings Search flattens sub-tabs cleanly
    await optionsPage.locator(".sidebar-search").fill("Native Shortcut Bridge");
    await optionsPage.waitForTimeout(120);
    await expect(optionsPage.locator("#hb-ext-panel-bridge")).toBeVisible();
    await optionsPage.locator(".sidebar-search").fill("");

    // 2. Live strict-CSP content page: verify Pinned Bar Pills render real #ff4400 & #0088ff <canvas> pixels with 0 <img>!
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`${server.baseUrl}/strict-csp`, { waitUntil: "networkidle" });
    await page.mouse.move(320, 2);
    await page.waitForTimeout(420);

    const cdp = await context.newCDPSession(page);
    const evalShadow = async <T>(fnSrc: string): Promise<T> => {
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let sbId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          sbId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      if (!sbId) throw new Error("hoverbar-root closed shadowRoot not found");
      const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: sbId });
      const res = await cdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: fnSrc,
      });
      return res.result.value as T;
    };

    const pillsState = await evalShadow<{
      stripHidden: boolean;
      imgCount: number;
      pills: Array<{ id: string; enabled: string; px: number[]; cx: number; cy: number }>;
      extBtnCx: number;
      extBtnCy: number;
    }>(`function() {
      const strip = this.querySelector(".hb-pinned-ext-strip");
      const pills = Array.from(this.querySelectorAll(".hb-pinned-ext-pill")).map((p) => {
        const r = p.getBoundingClientRect();
        const c = p.querySelector("canvas");
        let px = [0, 0, 0, 0];
        if (c) {
          const ctx = c.getContext("2d");
          if (ctx) px = Array.from(ctx.getImageData(24, 24, 1, 1).data);
        }
        return {
          id: p.dataset.extId || p.dataset.id || "",
          enabled: p.dataset.enabled || "",
          px,
          cx: Math.round(r.left + r.width / 2),
          cy: Math.round(r.top + r.height / 2),
        };
      });
      const eb = this.querySelector(".hb-ext-btn")?.getBoundingClientRect();
      return {
        stripHidden: !strip || strip.hidden,
        imgCount: this.querySelectorAll("img").length,
        pills,
        extBtnCx: eb ? Math.round(eb.left + eb.width / 2) : 0,
        extBtnCy: eb ? Math.round(eb.top + eb.height / 2) : 0,
      };
    }`);

    expect(pillsState.stripHidden).toBe(false);
    expect(pillsState.imgCount).toBe(0);
    expect(pillsState.pills).toHaveLength(2);
    const alphaPill = pillsState.pills.find((p) => p.id === ids.alphaId);
    const betaPill = pillsState.pills.find((p) => p.id === ids.betaId);
    expect(alphaPill?.px[0]).toBeGreaterThanOrEqual(245);
    expect(alphaPill?.px[1]).toBeGreaterThanOrEqual(60);
    expect(betaPill?.px[0]).toBeLessThanOrEqual(10);
    expect(betaPill?.px[2]).toBeGreaterThanOrEqual(245);

    // Clicking Alpha pill when Native Bridge is disabled shows graceful shortcut fallback toast
    if (!alphaPill) throw new Error("Missing Alpha pill");
    await page.mouse.click(alphaPill.cx, alphaPill.cy);
    await page.waitForTimeout(180);
    const fallbackToast = await evalShadow<string>(
      `function() { return (this.querySelector(".hb-toast")?.textContent || "").trim(); }`,
    );
    expect(fallbackToast).toMatch(/Alt\+Shift\+K|⌥⇧K/i);

    // 3. Hover Extensions button -> verify Pinned Favorites section, <kbd> shortcut badge, and 1-click Profile Switch + 5s Undo!
    await page.mouse.move(pillsState.extBtnCx, pillsState.extBtnCy);
    await page.waitForTimeout(350);

    const drawerState = await evalShadow<{
      hasPinnedSection: boolean;
      kbdText: string;
      focusChipCx: number;
      focusChipCy: number;
    }>(`function() {
      const panel = this.querySelector('.hb-menu[data-panel="extensions"]');
      const heads = Array.from(panel?.querySelectorAll(".hb-ext-section-head") || []).map((h) => h.textContent || "");
      const kbd = panel?.querySelector('.hb-ext-row[data-id="${ids.alphaId}"] .hb-kbd')?.textContent || "";
      const chip = panel?.querySelector('.hb-ext-profile-chip');
      const r = chip ? chip.getBoundingClientRect() : null;
      return {
        hasPinnedSection: heads.some((h) => /Pinned/i.test(h)),
        kbdText: kbd.trim(),
        focusChipCx: r ? Math.round(r.left + r.width / 2) : 0,
        focusChipCy: r ? Math.round(r.top + r.height / 2) : 0,
      };
    }`);

    expect(drawerState.hasPinnedSection).toBe(true);
    expect(drawerState.kbdText).toMatch(/Alt\+Shift\+K|⌥⇧K/);
    expect(drawerState.focusChipCx).toBeGreaterThan(0);

    // Click "Focus" profile chip -> Alpha stays enabled, Beta becomes disabled, Self stays enabled!
    await page.mouse.click(drawerState.focusChipCx, drawerState.focusChipCy);
    await page.waitForTimeout(320);

    const afterFocus = await sw.evaluate(
      async ({ alphaId, betaId, selfId }) => ({
        alpha: (await chrome.management.get(alphaId)).enabled,
        beta: (await chrome.management.get(betaId)).enabled,
        self: (await chrome.management.get(selfId)).enabled,
      }),
      { alphaId: ids.alphaId, betaId: ids.betaId, selfId: extId },
    );
    expect(afterFocus).toEqual({ alpha: true, beta: false, self: true });

    // Click Undo inside the 5s bottom toast -> Beta restored to true!
    const undoPos = await evalShadow<{ cx: number; cy: number } | null>(`function() {
      const btn = this.querySelector(".hb-toast .hb-toast-btn");
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
    }`);
    expect(undoPos).not.toBeNull();
    if (undoPos) {
      await page.mouse.click(undoPos.cx, undoPos.cy);
      await page.waitForTimeout(320);
    }
    const afterUndo = await sw.evaluate(
      async ({ alphaId, betaId, selfId }) => ({
        alpha: (await chrome.management.get(alphaId)).enabled,
        beta: (await chrome.management.get(betaId)).enabled,
        self: (await chrome.management.get(selfId)).enabled,
      }),
      { alphaId: ids.alphaId, betaId: ids.betaId, selfId: extId },
    );
    expect(afterUndo).toEqual({ alpha: true, beta: true, self: true });

    // 4. Popup Extensions tab renders Profile pill, Pinned section, and <kbd> shortcut badge cleanly
    const popupPage = await context.newPage();
    const popupErrors: string[] = [];
    popupPage.on("pageerror", (err) => popupErrors.push(err.message));
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, { waitUntil: "networkidle" });
    await popupPage.getByRole("tab", { name: /Extensions/i }).click();
    await expect(popupPage.locator(".ext-profile-pill").first()).toContainText("Focus");
    await expect(popupPage.locator(".ext-section-head").first()).toContainText(/Pinned/i);
    await expect(popupPage.locator(".ext-row-kbd").first()).toContainText(/Alt\+Shift\+K|⌥⇧K/);

    // Zero strict-CSP violations & zero page errors
    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(optionsErrors).toEqual([]);
    expect(popupErrors).toEqual([]);
  } finally {
    await context.close();
    server.server.close();
    rmSync(userDataDir, { recursive: true, force: true });
    rmSync(grantedExtDir, { recursive: true, force: true });
    rmSync(alphaExtDir, { recursive: true, force: true });
    rmSync(betaExtDir, { recursive: true, force: true });
  }
});

test("Hover Bar v1.8 Chrome-native Shadow DOM tooltips, native right-click Cut/Copy/Paste/Undo & Bookmark Manager, real mouse HTML5 drag-and-drop sync, and live 2-way Chrome Bookmarks Bar sync", async () => {
  // Verify minimal permissions invariant stays untouched in v1.8
  const manifest = JSON.parse(readFileSync(join(EXT_PATH, "manifest.json"), "utf8")) as {
    version?: string;
    permissions?: string[];
    optional_permissions?: string[];
    web_accessible_resources?: unknown;
  };
  expect(manifest.version).toBe("2.0.1");
  expect(manifest.permissions).toEqual([
    "bookmarks",
    "favicon",
    "storage",
    "scripting",
    "management",
    "offscreen",
  ]);
  expect(manifest.optional_permissions).toEqual(["nativeMessaging"]);
  expect(manifest.web_accessible_resources).toBeUndefined();

  const { server, baseUrl } = await startTortureServer();
  const userDataDir = mkdtempSync(join(tmpdir(), "hoverbar-v18-profile-"));

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: false,
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      "--no-sandbox",
      "--disable-gpu",
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extId = new URL(sw.url()).host;
    expect(extId).toBeTruthy();

    // Seed deterministic real Chrome Bookmarks Bar ("1")
    const seeded = await sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      const gh = await chrome.bookmarks.create({
        parentId: "1",
        title: "GitHub Pull Requests",
        url: "https://github.com/pulls",
      });
      const rust = await chrome.bookmarks.create({
        parentId: "1",
        title: "Rust Language",
        url: "https://www.rust-lang.org/",
      });
      const mdn = await chrome.bookmarks.create({
        parentId: "1",
        title: "MDN Web Docs",
        url: "https://developer.mozilla.org/",
      });
      const work = await chrome.bookmarks.create({
        parentId: "1",
        title: "Work Folder",
      });
      const gdocs = await chrome.bookmarks.create({
        parentId: work.id,
        title: "Google Docs",
        url: "https://docs.google.com/",
      });
      return {
        ghId: gh.id,
        rustId: rust.id,
        mdnId: mdn.id,
        workId: work.id,
        gdocsId: gdocs.id,
      };
    });

    // Open Options page (Workspaces tab) & pin Hover Bar globally so it stays cleanly open for interactions
    const optionsPage = await context.newPage();
    const optionsErrors: string[] = [];
    optionsPage.on("pageerror", (err) => optionsErrors.push(err.message));
    await optionsPage.goto(`chrome-extension://${extId}/options.html#workspaces`, {
      waitUntil: "networkidle",
    });

    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: {
          pinScope: "global",
          globalPinned: true,
          tooltipMode: "title-and-url",
        },
      });
    });

    // Open strict-CSP page (img-src 'none', style-src-attr 'none', Trusted Types)
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`${baseUrl}/strict-csp`, { waitUntil: "networkidle" });
    await page.waitForTimeout(450);

    const cdp = await context.newCDPSession(page);
    const evalShadow = async <T>(fnSrc: string): Promise<T> => {
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let sbId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          sbId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      if (!sbId) throw new Error("hoverbar-root closed shadowRoot not found");
      const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: sbId });
      const res = await cdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: fnSrc,
      });
      return res.result.value as T;
    };

    type BarItemRect = {
      id: string;
      title: string;
      hasNativeTitle: boolean;
      left: number;
      top: number;
      width: number;
      height: number;
      cx: number;
      cy: number;
    };
    const getBarItems = () =>
      evalShadow<BarItemRect[]>(`function() {
        return Array.from(this.querySelectorAll(".hb-items .hb-item")).filter((el) => !el.hidden).map((el) => {
          const r = el.getBoundingClientRect();
          return {
            id: el.dataset.id || "",
            title: (el.textContent || "").trim(),
            hasNativeTitle: el.hasAttribute("title"),
            left: r.left,
            top: r.top,
            width: r.width,
            height: r.height,
            cx: Math.round(r.left + r.width / 2),
            cy: Math.round(r.top + r.height / 2),
          };
        });
      }`);

    const items0 = await getBarItems();
    expect(items0.map((i) => i.title)).toEqual([
      "GitHub Pull Requests",
      "Rust Language",
      "MDN Web Docs",
      "Work Folder",
    ]);
    // Suite A.1: Zero native HTML title clash on bookmarks/folders
    expect(items0.every((i) => !i.hasNativeTitle)).toBe(true);

    // Suite A.2: 400ms cold hover shows Shadow DOM Chrome-native tooltip with title + formatted URL
    const ghItem = items0[0];
    const rustItem = items0[1];
    const mdnItem = items0[2];
    const workItem = items0[3];
    if (!ghItem || !rustItem || !mdnItem || !workItem) {
      throw new Error("Expected 4 seeded items");
    }

    await page.mouse.move(ghItem.cx, ghItem.cy);
    await page.waitForTimeout(480);

    const tipGh = await evalShadow<{
      visible: boolean;
      title: string;
      sub: string;
      subHidden: boolean;
      describedby: string | null;
    }>(`function() {
      const tip = this.querySelector('#hb-tooltip[role="tooltip"]');
      const titleEl = tip?.querySelector(".hb-tooltip-title");
      const subEl = tip?.querySelector(".hb-tooltip-sub");
      const item = this.querySelector('.hb-item[data-id="${ghItem.id}"]');
      return {
        visible: Boolean(tip && !tip.hidden),
        title: (titleEl?.textContent || "").trim(),
        sub: (subEl?.textContent || "").trim(),
        subHidden: Boolean(!subEl || subEl.hidden),
        describedby: item?.getAttribute("aria-describedby") ?? null,
      };
    }`);
    expect(tipGh.visible).toBe(true);
    expect(tipGh.title).toBe("GitHub Pull Requests");
    expect(tipGh.sub).toBe("github.com/pulls");
    expect(tipGh.subHidden).toBe(false);
    expect(tipGh.describedby).toBe("hb-tooltip");

    // Suite A.3: Warm handoff (50ms) to adjacent Rust bookmark
    await page.mouse.move(rustItem.cx, rustItem.cy);
    await page.waitForTimeout(90);
    const tipRust = await evalShadow<{ visible: boolean; title: string; sub: string }>(`function() {
      const tip = this.querySelector('#hb-tooltip[role="tooltip"]');
      return {
        visible: Boolean(tip && !tip.hidden),
        title: (tip?.querySelector(".hb-tooltip-title")?.textContent || "").trim(),
        sub: (tip?.querySelector(".hb-tooltip-sub")?.textContent || "").trim(),
      };
    }`);
    expect(tipRust.visible).toBe(true);
    expect(tipRust.title).toBe("Rust Language");
    expect(tipRust.sub).toBe("www.rust-lang.org");

    // Suite A.4: tooltipMode = "title-only" hides URL line, "off" suppresses tooltip
    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { tooltipMode: "title-only" },
      });
    });
    await page.waitForTimeout(120);
    await page.mouse.move(mdnItem.cx, mdnItem.cy);
    await page.waitForTimeout(480);
    const tipTitleOnly = await evalShadow<{ visible: boolean; title: string; subHidden: boolean }>(
      `function() {
        const tip = this.querySelector('#hb-tooltip[role="tooltip"]');
        const subEl = tip?.querySelector(".hb-tooltip-sub");
        return {
          visible: Boolean(tip && !tip.hidden),
          title: (tip?.querySelector(".hb-tooltip-title")?.textContent || "").trim(),
          subHidden: Boolean(!subEl || subEl.hidden),
        };
      }`,
    );
    expect(tipTitleOnly.visible).toBe(true);
    expect(tipTitleOnly.title).toBe("MDN Web Docs");
    expect(tipTitleOnly.subHidden).toBe(true);

    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { tooltipMode: "off" },
      });
    });
    await page.waitForTimeout(120);
    await page.mouse.move(ghItem.cx, ghItem.cy);
    await page.waitForTimeout(480);
    const tipOff = await evalShadow<boolean>(
      `function() { const tip = this.querySelector('#hb-tooltip[role="tooltip"]'); return Boolean(tip && !tip.hidden); }`,
    );
    expect(tipOff).toBe(false);

    // Restore title-and-url mode
    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { tooltipMode: "title-and-url" },
      });
    });
    await page.waitForTimeout(100);

    // Suite B: Native-parity Bookmark Right-Click Menu (Copy->Paste, Cut->Paste, Add folder, Delete->Undo, Bookmark Manager)
    const clickContextMenuLabel = async (labelPattern: RegExp) => {
      const rows = await evalShadow<
        Array<{ text: string; ariaDisabled: string | null; cx: number; cy: number }>
      >(`function() {
        const menu = this.querySelector('.hb-menu[data-context="true"]');
        if (!menu) return [];
        return Array.from(menu.querySelectorAll('.hb-menu-item[role="menuitem"]')).map((el) => {
          const r = el.getBoundingClientRect();
          return {
            text: (el.textContent || "").trim(),
            ariaDisabled: el.getAttribute("aria-disabled"),
            cx: Math.round(r.left + r.width / 2),
            cy: Math.round(r.top + r.height / 2),
          };
        });
      }`);
      const match = rows.find((r) => labelPattern.test(r.text));
      if (!match) {
        throw new Error(
          `Context menu item matching ${labelPattern} not found in: ${rows.map((r) => r.text).join(" | ")}`,
        );
      }
      await page.mouse.click(match.cx, match.cy);
      return rows;
    };

    await page.mouse.click(ghItem.cx, ghItem.cy, { button: "right" });
    await page.waitForTimeout(160);
    const ctxItems = await evalShadow<Array<{ text: string; ariaDisabled: string | null }>>(
      `function() {
        const menu = this.querySelector('.hb-menu[data-context="true"]');
        if (!menu) return [];
        return Array.from(menu.querySelectorAll('.hb-menu-item[role="menuitem"]')).map((el) => ({
          text: (el.textContent || "").trim(),
          ariaDisabled: el.getAttribute("aria-disabled"),
        }));
      }`,
    );
    const labels = ctxItems.map((i) => i.text);
    expect(labels.some((l) => /Open in new tab/i.test(l))).toBe(true);
    expect(labels.some((l) => /Open in new window/i.test(l))).toBe(true);
    expect(labels.some((l) => /Open in Incognito/i.test(l))).toBe(true);
    expect(labels.some((l) => /^Cut/i.test(l))).toBe(true);
    expect(labels.some((l) => /^Copy(?! URL)/i.test(l))).toBe(true);
    expect(labels.some((l) => /^Copy URL/i.test(l))).toBe(true);
    expect(labels.some((l) => /^Add page/i.test(l))).toBe(true);
    expect(labels.some((l) => /^Add folder/i.test(l))).toBe(true);
    expect(labels.some((l) => /^Bookmark manager/i.test(l))).toBe(true);
    const pasteEntry = ctxItems.find((i) => /^Paste/i.test(i.text));
    expect(pasteEntry?.ariaDisabled).toBe("true");

    // B.1: Copy GitHub -> Right-click Work Folder -> Paste (clones inside Work Folder while keeping original on bar!)
    await clickContextMenuLabel(/^Copy(?! URL)/i);
    await page.waitForTimeout(160);
    await page.mouse.click(workItem.cx, workItem.cy, { button: "right" });
    await page.waitForTimeout(160);
    await clickContextMenuLabel(/^Paste/i);
    await page.waitForTimeout(300);

    const workAfterCopy = await sw.evaluate(
      async (wid) => (await chrome.bookmarks.getChildren(wid)).map((c) => c.title),
      seeded.workId,
    );
    expect(workAfterCopy).toContain("GitHub Pull Requests");
    const barAfterCopy = await sw.evaluate(async () =>
      (await chrome.bookmarks.getChildren("1")).map((c) => c.title),
    );
    expect(barAfterCopy).toContain("GitHub Pull Requests");

    // B.2: Cut Rust Language -> Paste into Work Folder (moves out of bar into Work Folder!)
    const itemsAfterCopy = await getBarItems();
    const rustPos = itemsAfterCopy.find((i) => i.id === seeded.rustId);
    const workPos = itemsAfterCopy.find((i) => i.id === seeded.workId);
    if (!rustPos || !workPos) throw new Error("Missing Rust or Work items");

    await page.mouse.click(rustPos.cx, rustPos.cy, { button: "right" });
    await page.waitForTimeout(140);
    await clickContextMenuLabel(/^Cut/i);
    await page.waitForTimeout(160);
    await page.mouse.click(workPos.cx, workPos.cy, { button: "right" });
    await page.waitForTimeout(140);
    await clickContextMenuLabel(/^Paste/i);
    await page.waitForTimeout(300);

    const barAfterCut = await sw.evaluate(async () =>
      (await chrome.bookmarks.getChildren("1")).map((c) => c.title),
    );
    const workAfterCut = await sw.evaluate(
      async (wid) => (await chrome.bookmarks.getChildren(wid)).map((c) => c.title),
      seeded.workId,
    );
    expect(barAfterCut).not.toContain("Rust Language");
    expect(workAfterCut).toContain("Rust Language");

    // B.3: Add folder… right after MDN Web Docs -> Delete -> Undo restores it!
    const itemsBeforeAddFolder = await getBarItems();
    const mdnPos = itemsBeforeAddFolder.find((i) => i.id === seeded.mdnId);
    if (!mdnPos) throw new Error("Missing MDN item");
    await page.mouse.click(mdnPos.cx, mdnPos.cy, { button: "right" });
    await page.waitForTimeout(140);
    await clickContextMenuLabel(/^Add folder/i);
    await page.waitForTimeout(180);
    await page.keyboard.type("Sprint Links");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(320);

    const barAfterAddFolder = await sw.evaluate(async () =>
      (await chrome.bookmarks.getChildren("1")).map((c) => c.title),
    );
    expect(barAfterAddFolder).toContain("Sprint Links");

    const itemsWithSprint = await getBarItems();
    const sprintPos = itemsWithSprint.find((i) => i.title === "Sprint Links");
    if (!sprintPos) throw new Error("Missing Sprint Links folder on bar");
    await page.mouse.click(sprintPos.cx, sprintPos.cy, { button: "right" });
    await page.waitForTimeout(140);
    await clickContextMenuLabel(/^Delete/i);
    await page.waitForTimeout(260);
    expect(
      await sw.evaluate(async () => (await chrome.bookmarks.getChildren("1")).map((c) => c.title)),
    ).not.toContain("Sprint Links");

    // Click Undo inside bottom toast
    const undoBtnPos = await evalShadow<{ cx: number; cy: number } | null>(`function() {
      const btn = this.querySelector(".hb-toast .hb-toast-btn");
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
    }`);
    expect(undoBtnPos).not.toBeNull();
    if (undoBtnPos) {
      await page.mouse.click(undoBtnPos.cx, undoBtnPos.cy);
      await page.waitForTimeout(320);
    }
    expect(
      await sw.evaluate(async () => (await chrome.bookmarks.getChildren("1")).map((c) => c.title)),
    ).toContain("Sprint Links");

    // Suite C: Real Mouse HTML5 Drag-and-Drop Reorder + Drop-Into-Folder syncing straight to chrome.bookmarks!
    const itemsBeforeDrag = await getBarItems();
    const firstItem = itemsBeforeDrag[0];
    const secondItem = itemsBeforeDrag[1];
    if (!firstItem || !secondItem) throw new Error("Expected at least 2 bar items for drag test");

    // Drag first bookmark onto right half of second bookmark
    await page.mouse.move(firstItem.cx, firstItem.cy);
    await page.mouse.down();
    await page.mouse.move(Math.round(secondItem.left + secondItem.width * 0.84), secondItem.cy, {
      steps: 14,
    });
    await page.mouse.up();
    await page.waitForTimeout(350);

    const barIdsAfterReorder = await sw.evaluate(async () =>
      (await chrome.bookmarks.getChildren("1")).map((c) => c.id),
    );
    expect(barIdsAfterReorder[0]).toBe(secondItem.id);
    expect(barIdsAfterReorder[1]).toBe(firstItem.id);

    // Drag MDN Web Docs into the center of Work Folder!
    const itemsBeforeFolderDrop = await getBarItems();
    const mdnDrag = itemsBeforeFolderDrop.find((i) => i.id === seeded.mdnId);
    const workDrop = itemsBeforeFolderDrop.find((i) => i.id === seeded.workId);
    if (!mdnDrag || !workDrop) throw new Error("Missing MDN or Work Folder for folder drop");

    await page.mouse.move(mdnDrag.cx, mdnDrag.cy);
    await page.mouse.down();
    await page.mouse.move(workDrop.cx, workDrop.cy, { steps: 14 });
    await page.mouse.up();
    await page.waitForTimeout(350);

    const barIdsAfterDropInto = await sw.evaluate(async () =>
      (await chrome.bookmarks.getChildren("1")).map((c) => c.id),
    );
    const workIdsAfterDropInto = await sw.evaluate(
      async (wid) => (await chrome.bookmarks.getChildren(wid)).map((c) => c.id),
      seeded.workId,
    );
    expect(barIdsAfterDropInto).not.toContain(seeded.mdnId);
    expect(workIdsAfterDropInto).toContain(seeded.mdnId);

    // Suite D: Live 2-Way Sync from External Chrome Native Bookmarks Bar Mutations (Open Bar + Open Submenu + Popup + Options!)
    const popupPage = await context.newPage();
    const popupErrors: string[] = [];
    popupPage.on("pageerror", (err) => popupErrors.push(err.message));
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, { waitUntil: "networkidle" });
    await expect(popupPage.locator("#hb-popup-bm-manager-btn")).toBeVisible();

    // Bring strict-CSP page to front and open Work Folder dropdown so it stays OPEN during external mutations
    await page.bringToFront();
    const workBtnNow = (await getBarItems()).find((i) => i.id === seeded.workId);
    if (!workBtnNow) throw new Error("Missing Work Folder button");
    await page.mouse.click(workBtnNow.cx, workBtnNow.cy);
    await page.waitForTimeout(220);

    const submenuOpenBefore = await evalShadow<boolean>(
      `function() { return Boolean(this.querySelector('.hb-menu[data-level="0"]')); }`,
    );
    expect(submenuOpenBefore).toBe(true);

    // External chrome.bookmarks.create on Bookmarks Bar ("1") AND inside open Work Folder
    const extCreated = await sw.evaluate(
      async ({ wid, pageUrl }) => {
        const barBm = await chrome.bookmarks.create({
          parentId: "1",
          title: "Ext Native Link",
          url: "https://example.com/native",
        });
        const subBm = await chrome.bookmarks.create({
          parentId: wid,
          title: "Ext Submenu Item",
          url: "https://example.com/sub",
        });
        const pageBm = await chrome.bookmarks.create({
          parentId: "1",
          title: "Strict CSP Saved",
          url: pageUrl,
        });
        return { barBmId: barBm.id, subBmId: subBm.id, pageBmId: pageBm.id };
      },
      { wid: seeded.workId, pageUrl: `${baseUrl}/strict-csp` },
    );

    await page.waitForTimeout(450);

    // Verify open Hover Bar updated, open Work Folder submenu STAYED OPEN and contains Ext Submenu Item, and Quick Bookmark star lit up!
    const liveAfterCreate = await evalShadow<{
      barTitles: string[];
      submenuOpen: boolean;
      submenuTitles: string[];
      starActive: string | null;
    }>(`function() {
      const barTitles = Array.from(this.querySelectorAll(".hb-items .hb-item")).map((el) => (el.textContent || "").trim());
      const menu = this.querySelector('.hb-menu[data-level="0"]');
      const submenuTitles = menu
        ? Array.from(menu.querySelectorAll(".hb-menu-item")).map((el) => (el.textContent || "").trim())
        : [];
      const star = this.querySelector('.hb-actions .hb-icon-btn[aria-haspopup="menu"]');
      return {
        barTitles,
        submenuOpen: Boolean(menu),
        submenuTitles,
        starActive: star?.getAttribute("data-active") ?? null,
      };
    }`);
    expect(liveAfterCreate.barTitles).toContain("Ext Native Link");
    expect(liveAfterCreate.submenuOpen).toBe(true);
    expect(liveAfterCreate.submenuTitles).toContain("Ext Submenu Item");
    expect(liveAfterCreate.starActive).toBe("true");

    // Verify Toolbar Popup auto-updated live without reload!
    await expect(popupPage.locator(".list")).toContainText("Ext Native Link");

    // External update + move + remove
    await sw.evaluate(async ({ barBmId, subBmId, pageBmId }) => {
      await chrome.bookmarks.update(barBmId, { title: "Ext Renamed Bar" });
      await chrome.bookmarks.update(subBmId, { title: "Ext Renamed Sub" });
      await chrome.bookmarks.move(barBmId, { parentId: "1", index: 0 });
      await chrome.bookmarks.remove(pageBmId);
    }, extCreated);
    await page.waitForTimeout(450);

    const liveAfterMutate = await evalShadow<{
      firstBarTitle: string;
      submenuOpen: boolean;
      submenuTitles: string[];
      starActive: string | null;
    }>(`function() {
      const first = this.querySelector(".hb-items .hb-item");
      const menu = this.querySelector('.hb-menu[data-level="0"]');
      const submenuTitles = menu
        ? Array.from(menu.querySelectorAll(".hb-menu-item")).map((el) => (el.textContent || "").trim())
        : [];
      const star = this.querySelector('.hb-actions .hb-icon-btn[aria-haspopup="menu"]');
      return {
        firstBarTitle: (first?.textContent || "").trim(),
        submenuOpen: Boolean(menu),
        submenuTitles,
        starActive: star?.getAttribute("data-active") ?? null,
      };
    }`);
    expect(liveAfterMutate.firstBarTitle).toBe("Ext Renamed Bar");
    expect(liveAfterMutate.submenuOpen).toBe(true);
    expect(liveAfterMutate.submenuTitles).toContain("Ext Renamed Sub");
    expect(liveAfterMutate.starActive).toBe("false");
    await expect(popupPage.locator(".row-title").first()).toContainText("Ext Renamed Bar");

    // Verify Settings Studio Live Sync pill + Sync Now button + Bookmark Manager RPC
    await optionsPage.bringToFront();
    await expect(optionsPage.locator("#hb-sync-status-title")).toContainText(
      /Synced live with Chrome Bookmarks Bar/i,
    );
    await optionsPage.locator("#hb-sync-now-btn").click();
    await optionsPage.waitForTimeout(220);

    // Open Bookmark Manager via Options button and verify chrome://bookmarks tab opens cleanly
    const bmTabPromise = context.waitForEvent("page", { timeout: 8_000 });
    await optionsPage.locator("#hb-open-bm-manager-btn").click();
    const bmTab = await bmTabPromise;
    expect(bmTab.url()).toMatch(/^chrome:\/\/bookmarks/);
    await bmTab.close();

    // Final strict-CSP & zero-error assertions
    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(optionsErrors).toEqual([]);
    expect(popupErrors).toEqual([]);
  } finally {
    await context.close();
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test("Hover Bar v2.0 Design, Layout & Organization Pass (P0-1..P0-7, P1-1..P1-6): 2-tab Popup drawer, 3-col PBR Gallery & 2x3 Effects bento, Live Preview parity, 7th Extensions tab, Welcome order & Shadow DOM divider", async () => {
  const { server, baseUrl } = await startTortureServer();
  const userDataDir = mkdtempSync(join(tmpdir(), "hoverbar-v20-design-pass-"));

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: false,
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      "--no-sandbox",
      "--disable-gpu",
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extId = new URL(sw.url()).host;
    expect(extId).toBeTruthy();

    // Seed clean bookmarks so Live Preview and Popup list display real legible labels
    await sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      await chrome.bookmarks.create({
        parentId: "1",
        title: "GitHub",
        url: "https://github.com/",
      });
      await chrome.bookmarks.create({
        parentId: "1",
        title: "Figma",
        url: "https://www.figma.com/",
      });
      const work = await chrome.bookmarks.create({
        parentId: "1",
        title: "Work",
      });
      await chrome.bookmarks.create({
        parentId: work.id,
        title: "Linear",
        url: "https://linear.app/",
      });
      await chrome.bookmarks.create({
        parentId: "1",
        title: "MDN Docs",
        url: "https://developer.mozilla.org/",
      });
    });

    // =========================================================================
    // 1. POPUP (P0-1, P0-2, P1-3): 2-tab Themes|Tune drawer, height preservation,
    //    no duplicate Theme row, Polarity clarity, PBR native/Restore PBR & Escape focus
    // =========================================================================
    const popupPage = await context.newPage();
    const popupErrors: string[] = [];
    popupPage.on("pageerror", (err) => popupErrors.push(err.message));
    await popupPage.setViewportSize({ width: 380, height: 600 });
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, { waitUntil: "networkidle" });

    // Ensure default PBR preset (natural-titanium) is active
    await popupPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: {
          themeSurfaceMode: "preset",
          themePresetId: "natural-titanium",
          surfaceTexture: "brushed-metal",
          visualStyle: "native",
          themeMode: "auto",
        },
      });
    });
    await popupPage.waitForTimeout(120);

    const styleToggleBtn = popupPage.locator('[aria-controls="hb-pop-style-drawer"]').first();
    await expect(styleToggleBtn).toBeVisible();
    await styleToggleBtn.click();
    await expect(popupPage.locator("#hb-pop-drawer-tab-themes")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(popupPage.locator("#hb-pop-drawer-tab-tune")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(popupPage.locator("#hb-pop-drawer-panel-themes")).toBeVisible();
    await expect(popupPage.locator("#hb-pop-drawer-panel-tune")).toBeHidden();
    await popupPage.waitForTimeout(260);

    // Active theme header shows active theme, NO duplicate "Theme" rows, and .browser-tabpanel keeps >= 150px visible height
    await expect(popupPage.locator("#hb-pop-active-theme-header")).toContainText(
      /Active:\s*Raw Grade-5 Titanium/i,
    );
    const popupLayoutCheck = await popupPage.evaluate(() => {
      const drawerLabels = Array.from(
        document.querySelectorAll("#hb-pop-style-drawer .drawer-label"),
      ).map((el) => (el.textContent ?? "").trim());
      const tabpanel = document.querySelector(".browser-tabpanel");
      const tabpanelHeight = tabpanel ? Math.round(tabpanel.getBoundingClientRect().height) : 0;
      return {
        drawerLabels,
        duplicateThemeRows: drawerLabels.filter((l) => /^theme$/i.test(l)),
        tabpanelHeight,
      };
    });
    expect(popupLayoutCheck.duplicateThemeRows).toEqual([]);
    expect(popupLayoutCheck.drawerLabels).toContain("Polarity");
    expect(popupLayoutCheck.tabpanelHeight).toBeGreaterThanOrEqual(150);

    // Switch to Tune tab via click, then exercise keyboard ArrowLeft / ArrowRight navigation
    await popupPage.locator("#hb-pop-drawer-tab-tune").click();
    await expect(popupPage.locator("#hb-pop-drawer-tab-tune")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(popupPage.locator("#hb-pop-drawer-panel-tune")).toBeVisible();
    await expect(popupPage.locator("#hb-pop-drawer-panel-themes")).toBeHidden();

    await popupPage.locator("#hb-pop-drawer-tab-tune").focus();
    await popupPage.keyboard.press("ArrowLeft");
    await expect(popupPage.locator("#hb-pop-drawer-tab-themes")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(popupPage.locator("#hb-pop-drawer-tab-themes")).toBeFocused();
    await expect(popupPage.locator("#hb-pop-drawer-panel-themes")).toBeVisible();

    await popupPage.keyboard.press("ArrowRight");
    await expect(popupPage.locator("#hb-pop-drawer-tab-tune")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(popupPage.locator("#hb-pop-drawer-tab-tune")).toBeFocused();
    await expect(popupPage.locator("#hb-pop-drawer-panel-tune")).toBeVisible();

    // Polarity row: all 3 buttons aria-pressed="false" while a preset theme controls the surface (no contradictory Auto highlight)
    const polarityPressed = await popupPage
      .locator('[data-drawer-row="polarity"] .seg-btn')
      .evaluateAll((btns) => btns.map((b) => b.getAttribute("aria-pressed")));
    expect(polarityPressed).toEqual(["false", "false", "false"]);

    // Material row: shows "PBR native" -> pure-CSS override flips to "Restore PBR" -> click restores native PBR
    const pbrHint = popupPage.locator('[data-drawer-row="material"] .drawer-pbr-hint');
    const pbrRestore = popupPage.locator('[data-drawer-row="material"] .drawer-pbr-restore');
    await expect(pbrHint).toBeVisible();
    await expect(pbrHint).toContainText("PBR native");
    await expect(pbrRestore).toBeHidden();

    await popupPage.locator('[data-drawer-row="material"] [data-pop-material="carbon"]').click();
    await expect(pbrHint).toBeHidden();
    await expect(pbrRestore).toBeVisible();
    await expect(pbrRestore).toContainText("Restore PBR");

    await pbrRestore.click();
    await expect(pbrHint).toBeVisible();
    await expect(pbrRestore).toBeHidden();
    await expect
      .poll(async () =>
        popupPage.evaluate(async () => {
          const r = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
          return r.data?.settings?.surfaceTexture;
        }),
      )
      .toBe("brushed-metal");

    // Depth, Folders, and Saved Looks are reachable inside Tune tabpanel
    await popupPage
      .locator('#hb-pop-drawer-panel-tune [data-drawer-row="depth"]')
      .scrollIntoViewIfNeeded();
    await expect(
      popupPage.locator('#hb-pop-drawer-panel-tune [data-drawer-row="depth"]'),
    ).toBeVisible();
    await popupPage
      .locator('#hb-pop-drawer-panel-tune [data-drawer-row="folders"]')
      .scrollIntoViewIfNeeded();
    await expect(
      popupPage.locator('#hb-pop-drawer-panel-tune [data-drawer-row="folders"]'),
    ).toBeVisible();
    const popSizeRow = popupPage.locator('#hb-pop-drawer-panel-tune [data-drawer-row="size"]');
    await popSizeRow.scrollIntoViewIfNeeded();
    await expect(popSizeRow).toBeVisible();
    const popSizeLabels = await popSizeRow
      .locator(".seg-btn")
      .evaluateAll((btns) => btns.map((b) => (b.textContent ?? "").trim()));
    expect(popSizeLabels).toEqual(["Compact", "Standard", "Comfortable", "Large"]);
    await popupPage
      .locator("#hb-pop-drawer-panel-tune #hb-pop-saved-looks")
      .scrollIntoViewIfNeeded();
    await expect(popupPage.locator("#hb-pop-drawer-panel-tune #hb-pop-saved-looks")).toBeVisible();

    // Escape closes the drawer and returns focus cleanly to the Style toggle button
    await popupPage.locator("#hb-pop-drawer-tab-tune").focus();
    await popupPage.keyboard.press("Escape");
    await expect(styleToggleBtn).toHaveAttribute("aria-expanded", "false");
    await expect(styleToggleBtn).toBeFocused();
    await expect(popupPage.locator(".collapse-shell")).toHaveAttribute("data-open", "false");
    expect(popupErrors).toEqual([]);
    await popupPage.close();

    // =========================================================================
    // 2. SETTINGS (P0-3, P0-4, P0-5, P0-6, P1-1..P1-5): 3-col gallery, 52px PBR
    //    canvases, zero dots on PBR cards, single-row category bar + divider,
    //    Live Preview labels & PBR tag, 2x3 Effects bento, #hb-restore-pbr-btn,
    //    7th left-rail Extensions tab & #extensions/profiles deep-link
    // =========================================================================
    const optionsPage = await context.newPage();
    const optionsErrors: string[] = [];
    optionsPage.on("pageerror", (err) => optionsErrors.push(err.message));
    await optionsPage.setViewportSize({ width: 1280, height: 860 });
    await optionsPage.goto(`chrome-extension://${extId}/options.html`, {
      waitUntil: "networkidle",
    });

    // Left-rail engine status pill & 7 tabs
    await expect(optionsPage.locator(".pill")).toContainText("Rust/WASM Engine · Active");
    await expect(optionsPage.locator('.tab-list[role="tablist"] [role="tab"]')).toHaveCount(7);
    await expect(optionsPage.locator("#tab-extensions")).toBeVisible();

    // Appearance structural audit: 3-column grid, 52px canvases, zero .theme-chip-dots on PBR cards,
    // single-row category bar at 1280px with .theme-cat-divider right before Metals, collapsible studio disclosure at bottom
    const galleryAudit = await optionsPage.evaluate(() => {
      const grid = document.querySelector("#hb-theme-swatch-grid");
      const chips = Array.from(
        document.querySelectorAll<HTMLElement>("#hb-theme-swatch-grid .theme-chip"),
      );
      const firstFourTops = chips.slice(0, 4).map((c) => Math.round(c.getBoundingClientRect().top));
      const previewHeights = chips.map((c) => {
        const preview = c.querySelector<HTMLElement>(".theme-chip-preview");
        return preview ? Math.round(preview.getBoundingClientRect().height) : 0;
      });
      const swatchDpr = Math.min(2, window.devicePixelRatio || 1);
      const canvasLogicalHeights = chips.map((c) => {
        const cv = c.querySelector<HTMLCanvasElement>(".theme-chip-metal-canvas");
        return cv ? Math.round(cv.height / swatchDpr) : 0;
      });
      const dotsOnPbrCount = document.querySelectorAll(
        "#hb-theme-swatch-grid .theme-chip .theme-chip-dots",
      ).length;

      const filterBtns = Array.from(
        document.querySelectorAll<HTMLElement>(".theme-cat-filter-bar .theme-cat-filter-btn"),
      );
      const filterTops = filterBtns.map((b) => Math.round(b.getBoundingClientRect().top));
      const metalsBtn = document.querySelector<HTMLElement>(
        '.theme-cat-filter-bar [data-theme-cat-filter="metals"]',
      );
      const prevSiblingIsDivider = Boolean(
        metalsBtn?.previousElementSibling?.classList.contains("theme-cat-divider"),
      );

      const galleryCard = document.querySelector("#hb-theme-gallery-card");
      const effectsCard = document.querySelector("#hb-theme-effects-card");
      const customCard = document.querySelector("#hb-custom-surface-card");
      const studioDisclosure = document.querySelector("#hb-studio-theme-disclosure");
      const hasColocatedPolarity = Boolean(
        galleryCard &&
          Array.from(galleryCard.querySelectorAll(".row-label")).some(
            (el) => (el.textContent ?? "").trim() === "Theme",
          ),
      );

      return {
        gridCols: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0,
        chipCount: chips.length,
        firstFourTops,
        minPreviewHeight: Math.min(...previewHeights),
        maxPreviewHeight: Math.max(...previewHeights),
        minCanvasLogicalHeight: Math.min(...canvasLogicalHeights),
        maxCanvasLogicalHeight: Math.max(...canvasLogicalHeights),
        dotsOnPbrCount,
        filterCount: filterBtns.length,
        filterTopSpread:
          filterTops.length > 0 ? Math.max(...filterTops) - Math.min(...filterTops) : 999,
        prevSiblingIsDivider,
        hasColocatedPolarity,
        studioDisclosureCollapsed:
          studioDisclosure instanceof HTMLDetailsElement && !studioDisclosure.open,
        studioBelowEffects:
          Boolean(effectsCard && studioDisclosure) &&
          (studioDisclosure?.getBoundingClientRect().top ?? 0) >
            (effectsCard?.getBoundingClientRect().top ?? 0),
        customCardPresent: Boolean(customCard),
      };
    });

    expect(galleryAudit.gridCols).toBe(3);
    expect(galleryAudit.chipCount).toBe(35);
    // First 3 cards share row 1, 4th card wraps to row 2
    expect(
      Math.abs((galleryAudit.firstFourTops[0] ?? 0) - (galleryAudit.firstFourTops[1] ?? 0)),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs((galleryAudit.firstFourTops[0] ?? 0) - (galleryAudit.firstFourTops[2] ?? 0)),
    ).toBeLessThanOrEqual(2);
    expect(
      (galleryAudit.firstFourTops[3] ?? 0) - (galleryAudit.firstFourTops[0] ?? 0),
    ).toBeGreaterThan(40);
    // 52px PBR canvas previews (.theme-chip-preview 52px + 52px logical backing buffer) & zero .theme-chip-dots on PBR cards
    expect(galleryAudit.minPreviewHeight).toBe(52);
    expect(galleryAudit.maxPreviewHeight).toBe(52);
    expect(galleryAudit.minCanvasLogicalHeight).toBe(52);
    expect(galleryAudit.maxCanvasLogicalHeight).toBe(52);
    expect(galleryAudit.dotsOnPbrCount).toBe(0);
    // Single-row category filter bar at 1280px with .theme-cat-divider before Metals
    expect(galleryAudit.filterCount).toBe(7);
    expect(galleryAudit.filterTopSpread).toBeLessThanOrEqual(4);
    expect(galleryAudit.prevSiblingIsDivider).toBe(true);
    expect(galleryAudit.hasColocatedPolarity).toBe(true);
    expect(galleryAudit.studioDisclosureCollapsed).toBe(true);
    expect(galleryAudit.studioBelowEffects).toBe(true);
    expect(galleryAudit.customCardPresent).toBe(true);

    // Select Sage Porcelain (botanical-porcelain) -> verify Live Preview legible labels, PBR stage tag (NOT Linen), and concise Live Preview summary
    await optionsPage
      .locator('#hb-theme-swatch-grid .theme-chip[data-theme-id="botanical-porcelain"]')
      .click();
    await optionsPage.waitForTimeout(220);

    const previewCheck = await optionsPage.evaluate(() => {
      const stageTag = (document.querySelector(".preview-stage-tag")?.textContent ?? "").trim();
      const summary = (document.querySelector(".preview-summary")?.textContent ?? "").trim();
      const sr = document.querySelector(".preview-shadow-host")?.shadowRoot;
      const itemLabels = Array.from(
        sr?.querySelectorAll<HTMLElement>(".hb-items .hb-item:not([hidden])") ?? [],
      ).map((item) => {
        const labelEl = item.querySelector<HTMLElement>(".hb-item-label") ?? item;
        const r = labelEl.getBoundingClientRect();
        return {
          text: (labelEl.textContent ?? "").trim(),
          width: Math.round(r.width),
          height: Math.round(r.height),
        };
      });
      return { stageTag, summary, itemLabels };
    });

    expect(previewCheck.stageTag).toMatch(/\bPBR\b/);
    expect(previewCheck.stageTag).not.toMatch(/\bLinen\b/i);
    expect(previewCheck.summary).toBe("Live Preview · Sage Porcelain");
    // Legible bookmark labels with non-zero width (not collapsed!)
    for (const expectedLabel of ["GitHub", "Figma", "Work"]) {
      const found = previewCheck.itemLabels.find((i) => i.text === expectedLabel);
      expect(found, `Live Preview label "${expectedLabel}" visible`).toBeDefined();
      expect(
        found?.width ?? 0,
        `Live Preview label "${expectedLabel}" non-zero width`,
      ).toBeGreaterThan(10);
      expect(
        found?.height ?? 0,
        `Live Preview label "${expectedLabel}" non-zero height`,
      ).toBeGreaterThan(8);
    }

    // Theme Effects 2x3 bento: 6 cards (5 effects + .fx-intensity-card in slot #6) and zero single-line nowrap clipping on .fx-card-desc
    const effectsAudit = await optionsPage.evaluate(() => {
      const grid = document.querySelector("#hb-theme-effects-card .fx-card-grid");
      const cards = Array.from(
        document.querySelectorAll<HTMLElement>("#hb-theme-effects-card .fx-card-grid > .fx-card"),
      );
      const tops = cards.map((c) => Math.round(c.getBoundingClientRect().top));
      const sixthIsIntensity = Boolean(cards[5]?.classList.contains("fx-intensity-card"));
      const descs = Array.from(
        document.querySelectorAll<HTMLElement>("#hb-theme-effects-card .fx-card-desc"),
      ).map((d) => ({
        whiteSpace: getComputedStyle(d).whiteSpace,
        overflowX: d.scrollWidth - d.clientWidth,
      }));
      return {
        gridCols: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0,
        cardCount: cards.length,
        tops,
        sixthIsIntensity,
        descs,
      };
    });

    expect(effectsAudit.gridCols).toBe(2);
    expect(effectsAudit.cardCount).toBe(6);
    expect(effectsAudit.sixthIsIntensity).toBe(true);
    // Symmetric 2-column x 3-row bento: (0,1) row 1, (2,3) row 2, (4,5) row 3 (no orphan slot!)
    expect(Math.abs((effectsAudit.tops[0] ?? 0) - (effectsAudit.tops[1] ?? 0))).toBeLessThanOrEqual(
      2,
    );
    expect(Math.abs((effectsAudit.tops[2] ?? 0) - (effectsAudit.tops[3] ?? 0))).toBeLessThanOrEqual(
      2,
    );
    expect(Math.abs((effectsAudit.tops[4] ?? 0) - (effectsAudit.tops[5] ?? 0))).toBeLessThanOrEqual(
      2,
    );
    expect((effectsAudit.tops[2] ?? 0) - (effectsAudit.tops[0] ?? 0)).toBeGreaterThan(40);
    expect((effectsAudit.tops[4] ?? 0) - (effectsAudit.tops[2] ?? 0)).toBeGreaterThan(40);
    expect(effectsAudit.descs).toHaveLength(5);
    for (const d of effectsAudit.descs) {
      expect(d.whiteSpace).not.toBe("nowrap");
      expect(d.overflowX).toBeLessThanOrEqual(2);
    }

    // #hb-restore-pbr-btn: override Sage Porcelain with Carbon pure-CSS texture, verify restore button appears & restores native PBR finish
    const customSummary = optionsPage.locator("#hb-custom-surface-card .custom-surface-summary");
    if (!(await optionsPage.locator('[data-texture-option="carbon"]').isVisible())) {
      await customSummary.click();
    }
    await expect(optionsPage.locator("#hb-restore-pbr-btn")).toBeHidden();
    await optionsPage.locator('[data-texture-option="carbon"]').click();
    await expect(optionsPage.locator("#hb-restore-pbr-btn")).toBeVisible();
    await expect(optionsPage.locator(".preview-stage-tag")).toContainText("Carbon");

    await optionsPage.locator("#hb-restore-pbr-btn").click();
    await expect(optionsPage.locator("#hb-restore-pbr-btn")).toBeHidden();
    await expect(optionsPage.locator(".preview-stage-tag")).toContainText("PBR");
    await expect(optionsPage.locator(".preview-stage-tag")).not.toContainText("Linen");
    await expect
      .poll(async () =>
        optionsPage.evaluate(async () => {
          const r = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
          return r.data?.settings?.surfaceTexture;
        }),
      )
      .toBe("linen");

    // PC feedback polish: Bar Height (24–540), Bar Width (10–100), Icon Size (12–32), and Corner Resize toggle directly visible on Appearance (NOT inside collapsed fine-tune drawer)
    const barHeightSlider = optionsPage.locator('input[data-setting-key="barHeightPx"]');
    const barWidthSlider = optionsPage.locator('input[data-setting-key="barMaxWidthPct"]');
    const iconSizeSlider = optionsPage.locator('input[data-setting-key="iconSizePx"]');
    const cornerResizeToggle = optionsPage.locator("#hb-corner-resize-toggle");
    await barHeightSlider.scrollIntoViewIfNeeded();
    await expect(barHeightSlider).toBeVisible();
    await expect(barHeightSlider).toHaveAttribute("min", "24");
    await expect(barHeightSlider).toHaveAttribute("max", "540");
    await expect(barWidthSlider).toBeVisible();
    await expect(barWidthSlider).toHaveAttribute("min", "10");
    await expect(barWidthSlider).toHaveAttribute("max", "100");
    await expect(iconSizeSlider).toBeVisible();
    await expect(iconSizeSlider).toHaveAttribute("min", "12");
    await expect(iconSizeSlider).toHaveAttribute("max", "32");
    await expect(cornerResizeToggle).toBeVisible();
    await expect(cornerResizeToggle).toBeChecked();
    const sizingOutsideDetails = await optionsPage.evaluate(() => {
      const barEl = document.querySelector('input[data-setting-key="barHeightPx"]');
      const widthEl = document.querySelector('input[data-setting-key="barMaxWidthPct"]');
      const iconEl = document.querySelector('input[data-setting-key="iconSizePx"]');
      const cornerEl = document.querySelector("#hb-corner-resize-toggle");
      return {
        barOutsideDetails: Boolean(barEl) && !barEl?.closest("details"),
        widthOutsideDetails: Boolean(widthEl) && !widthEl?.closest("details"),
        iconOutsideDetails: Boolean(iconEl) && !iconEl?.closest("details"),
        cornerOutsideDetails: Boolean(cornerEl) && !cornerEl?.closest("details"),
      };
    });
    expect(sizingOutsideDetails.barOutsideDetails).toBe(true);
    expect(sizingOutsideDetails.widthOutsideDetails).toBe(true);
    expect(sizingOutsideDetails.iconOutsideDetails).toBe(true);
    expect(sizingOutsideDetails.cornerOutsideDetails).toBe(true);

    // PC feedback polish: Behavior & Motion shows Hover Reveal Delay (Immediate (0.00s), 0–2000ms, step=10), +0.01s stepper, and Top Trigger Zone (4–32px, default 14px)
    await optionsPage.locator("#tab-behavior").click();
    await expect(optionsPage.locator("#panel-behavior")).toBeVisible();
    const dwellRow = optionsPage
      .locator("#panel-behavior .row")
      .filter({ has: optionsPage.locator('input[data-setting-key="dwellMs"]') });
    await expect(dwellRow.locator(".row-label")).toHaveText("Hover Reveal Delay");
    const dwellSlider = dwellRow.locator('input[data-setting-key="dwellMs"]');
    await expect(dwellSlider).toHaveAttribute("min", "0");
    await expect(dwellSlider).toHaveAttribute("max", "2000");
    await expect(dwellSlider).toHaveAttribute("step", "10");
    await expect(dwellRow.locator(".range-val")).toHaveText("Immediate (0.00s)");
    const dwellIncBtn = optionsPage.locator(
      'button[data-range-step="inc"][data-setting-key="dwellMs"]',
    );
    await expect(dwellIncBtn).toBeVisible();
    await dwellIncBtn.click();
    await expect(dwellRow.locator(".range-val")).toHaveText("0.01s");
    await expect
      .poll(async () =>
        optionsPage.evaluate(async () => {
          const r = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
          return r.data?.settings?.dwellMs;
        }),
      )
      .toBe(10);
    // Decrement back to Immediate (0.00s) before testing live top-edge hover reveal on options.html
    await optionsPage.locator('button[data-range-step="dec"][data-setting-key="dwellMs"]').click();
    await expect(dwellRow.locator(".range-val")).toHaveText("Immediate (0.00s)");
    await expect
      .poll(async () =>
        optionsPage.evaluate(async () => {
          const r = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
          return r.data?.settings?.dwellMs;
        }),
      )
      .toBe(0);

    const triggerZoneRow = optionsPage
      .locator("#panel-behavior .row")
      .filter({ has: optionsPage.locator('input[data-setting-key="triggerZonePx"]') });
    await expect(triggerZoneRow.locator(".row-label")).toHaveText("Top Trigger Zone");
    const triggerZoneSlider = triggerZoneRow.locator('input[data-setting-key="triggerZonePx"]');
    await expect(triggerZoneSlider).toHaveAttribute("min", "4");
    await expect(triggerZoneSlider).toHaveAttribute("max", "32");
    await expect(triggerZoneSlider).toHaveValue("14");
    await expect(triggerZoneRow.locator(".range-val")).toHaveText("14px");

    // PC feedback polish: Hovering y = 12 on options.html (chrome-extension://) reveals the live top-edge Hover Bar immediately!
    await optionsPage.mouse.move(400, 320);
    await optionsPage.mouse.move(400, 12);
    await expect
      .poll(async () => optionsPage.locator("hoverbar-root").count(), { timeout: 3000 })
      .toBe(1);
    const optionsCdp = await context.newCDPSession(optionsPage);
    const readOptionsLiveBar = async () => {
      const doc = await optionsCdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let sbId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          sbId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      if (!sbId) return { open: false, barHeight: 0 };
      const resolved = await optionsCdp.send("DOM.resolveNode", { backendNodeId: sbId });
      const res = await optionsCdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: `function() {
          const bar = this.querySelector(".hb-bar");
          const r = bar ? bar.getBoundingClientRect() : null;
          return {
            open: bar?.getAttribute("data-open") === "true",
            barHeight: r ? Math.round(r.height) : 0,
          };
        }`,
      });
      return res.result.value as { open: boolean; barHeight: number };
    };
    await expect.poll(async () => (await readOptionsLiveBar()).open, { timeout: 3000 }).toBe(true);
    const optionsLiveBar = await readOptionsLiveBar();
    expect(optionsLiveBar.barHeight).toBeGreaterThan(20);
    await optionsCdp.detach();
    await optionsPage.mouse.move(400, 320);
    await optionsPage.waitForTimeout(350);

    // Dedicated 7th left-rail #tab-extensions tab switches to #panel-extensions with all 4 subtabs
    await optionsPage.locator("#tab-extensions").click();
    await expect(optionsPage.locator("#tab-extensions")).toHaveAttribute("aria-selected", "true");
    await expect(optionsPage.locator("#panel-extensions")).toBeVisible();
    await expect(optionsPage.locator("#hb-ext-tab-general")).toBeVisible();
    await expect(optionsPage.locator("#hb-ext-tab-pinned")).toBeVisible();
    await expect(optionsPage.locator("#hb-ext-tab-profiles")).toBeVisible();
    await expect(optionsPage.locator("#hb-ext-tab-bridge")).toBeVisible();

    // #extensions/profiles deep-link hash opens Extensions tab directly into Profiles subtab
    await optionsPage.goto(`chrome-extension://${extId}/options.html#extensions/profiles`, {
      waitUntil: "networkidle",
    });
    await expect(optionsPage.locator("#tab-extensions")).toHaveAttribute("aria-selected", "true");
    await expect(optionsPage.locator("#panel-extensions")).toBeVisible();
    await expect(optionsPage.locator("#hb-ext-tab-profiles")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(optionsPage.locator("#hb-ext-panel-profiles")).toBeVisible();
    expect(optionsErrors).toEqual([]);

    // =========================================================================
    // 3. WELCOME (P0-7): Shortened Explore CTA, single-line top cue at 1280px,
    //    Bar Theme (#surface-track) ordered above Settings Theme (#studio-theme-track)
    // =========================================================================
    const welcomePage = await context.newPage();
    const welcomeErrors: string[] = [];
    welcomePage.on("pageerror", (err) => welcomeErrors.push(err.message));
    await welcomePage.setViewportSize({ width: 1280, height: 800 });
    await welcomePage.goto(`chrome-extension://${extId}/welcome.html`, {
      waitUntil: "networkidle",
    });

    await expect(welcomePage.locator("#open-theme-settings")).toHaveText("Explore all 35 themes →");

    const welcomeLayout = await welcomePage.evaluate(() => {
      const cue = document.querySelector<HTMLElement>(".top-cue-text");
      const cueRect = cue?.getBoundingClientRect();
      const cueCs = cue ? getComputedStyle(cue) : null;
      const cueLineHeight = cueCs ? Number.parseFloat(cueCs.lineHeight) || 20 : 20;
      const surfaceTop = document.querySelector("#surface-track")?.getBoundingClientRect().top ?? 0;
      const studioTop =
        document.querySelector("#studio-theme-track")?.getBoundingClientRect().top ?? 0;
      return {
        cueHeight: cueRect ? Math.round(cueRect.height) : 999,
        cueLineHeight,
        surfaceTop,
        studioTop,
      };
    });
    expect(welcomeLayout.cueHeight).toBeLessThanOrEqual(welcomeLayout.cueLineHeight * 1.6);
    expect(welcomeLayout.surfaceTop).toBeGreaterThan(0);
    expect(welcomeLayout.studioTop).toBeGreaterThan(welcomeLayout.surfaceTop);
    expect(welcomeErrors).toEqual([]);
    await welcomePage.close();

    // =========================================================================
    // 4. SHADOW DOM BAR (P1-6): .hb-action-divider visible when >= 4 right-side
    //    icons are visible (default 5), hidden when < 4 icons are shown
    // =========================================================================
    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: {
          pinScope: "global",
          globalPinned: true,
          showExtensionsButton: true,
          showSearchButton: true,
          showQuickBookmarkButton: true,
          showPinButton: true,
          showSettingsButton: true,
        },
      });
    });

    const contentPage = await context.newPage();
    const contentErrors: string[] = [];
    contentPage.on("pageerror", (err) => contentErrors.push(err.message));
    await contentPage.setViewportSize({ width: 1280, height: 720 });
    await contentPage.goto(`${baseUrl}/strict-csp`, { waitUntil: "networkidle" });
    await contentPage.waitForTimeout(420);

    const cdp = await context.newCDPSession(contentPage);
    const readDividerState = async () => {
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let sbId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          sbId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      if (!sbId) throw new Error("hoverbar-root closed shadowRoot not found");
      const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: sbId });
      const res = await cdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: `function() {
          const div = this.querySelector(".hb-action-divider");
          const visibleBtns = Array.from(this.querySelectorAll(".hb-actions .hb-icon-btn")).filter((b) => !b.hidden).length;
          const r = div ? div.getBoundingClientRect() : null;
          return {
            visibleBtns,
            dividerHidden: !div || div.hidden,
            dividerDisplay: div ? getComputedStyle(div).display : "none",
            dividerHeight: r ? Math.round(r.height) : 0,
          };
        }`,
      });
      return res.result.value as {
        visibleBtns: number;
        dividerHidden: boolean;
        dividerDisplay: string;
        dividerHeight: number;
      };
    };

    // Default 5 icons -> divider visible
    const state5 = await readDividerState();
    expect(state5.visibleBtns).toBe(5);
    expect(state5.dividerHidden).toBe(false);
    expect(state5.dividerDisplay).not.toBe("none");
    expect(state5.dividerHeight).toBeGreaterThan(0);

    // Hide Search & Quick-Add (3 icons left: Extensions, Pin, Settings) -> divider hidden
    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { showSearchButton: false, showQuickBookmarkButton: false },
      });
    });
    await expect
      .poll(async () => (await readDividerState()).visibleBtns, { timeout: 3000 })
      .toBe(3);
    const state3 = await readDividerState();
    expect(state3.dividerHidden).toBe(true);
    expect(state3.dividerDisplay).toBe("none");

    // Re-enable Quick-Add (4 icons: Extensions, Quick-Add, Pin, Settings) -> divider visible again
    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { showQuickBookmarkButton: true },
      });
    });
    await expect
      .poll(async () => (await readDividerState()).visibleBtns, { timeout: 3000 })
      .toBe(4);
    const state4 = await readDividerState();
    expect(state4.dividerHidden).toBe(false);
    expect(state4.dividerDisplay).not.toBe("none");
    expect(state4.dividerHeight).toBeGreaterThan(0);

    // 4. Closed-bar folderIconStyle live sync + Sculpted 3D tilt on Edge layout + Corner-Drag Resize & Reset
    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: {
          folderIconStyle: "filled",
          depth3d: "sculpted",
          barLayout: "edge",
          allowCornerResize: true,
        },
      });
    });
    await contentPage.bringToFront();
    await contentPage.mouse.move(400, 4);
    await contentPage.waitForTimeout(220);

    const readBarDynamicState = async () => {
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      type CdpNode = {
        nodeName?: string;
        backendNodeId?: number;
        children?: CdpNode[];
        shadowRoots?: CdpNode[];
      };
      let sbId = 0;
      const walk = (n: CdpNode) => {
        if (n.nodeName === "HOVERBAR-ROOT" && n.shadowRoots?.[0]?.backendNodeId) {
          sbId = n.shadowRoots[0].backendNodeId;
          return;
        }
        for (const c of n.children ?? []) walk(c);
        for (const sr of n.shadowRoots ?? []) walk(sr);
      };
      walk(doc.root as CdpNode);
      const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: sbId });
      const res = await cdp.send("Runtime.callFunctionOn", {
        objectId: resolved.object.objectId,
        returnByValue: true,
        functionDeclaration: `function() {
          const root = this.querySelector(".hb-root");
          const bar = this.querySelector(".hb-bar");
          const se = this.querySelector('.hb-resize-handle[data-corner="se"]');
          const folderPath = this.querySelector('.hb-item-icon[data-folder="true"] svg path');
          const barRect = bar ? bar.getBoundingClientRect() : null;
          const seRect = se && !se.hidden ? se.getBoundingClientRect() : null;
          return {
            open: bar?.dataset.open === "true",
            tilting: bar?.dataset.tilting === "true",
            tiltX: bar?.style.getPropertyValue("--hb-tilt-x") || "",
            multiline: root?.dataset.multiline === "true",
            cornerResize: root?.dataset.cornerResize === "true",
            seHidden: !se || se.hidden,
            folderStroke: folderPath?.getAttribute("stroke") || "",
            barHeight: barRect ? Math.round(barRect.height) : 0,
            barWidth: barRect ? Math.round(barRect.width) : 0,
            seCx: seRect ? Math.round(seRect.left + seRect.width / 2) : 0,
            seCy: seRect ? Math.round(seRect.top + seRect.height / 2) : 0,
          };
        }`,
      });
      return res.result.value as {
        open: boolean;
        tilting: boolean;
        tiltX: string;
        multiline: boolean;
        cornerResize: boolean;
        seHidden: boolean;
        folderStroke: string;
        barHeight: number;
        barWidth: number;
        seCx: number;
        seCy: number;
      };
    };

    // Sweep pointer across Edge-layout Sculpted bar to verify 3D tilt + closed-bar filled folder rebuild
    await contentPage.mouse.move(240, 14);
    await contentPage.waitForTimeout(80);
    const dynamic1 = await readBarDynamicState();
    expect(dynamic1.open).toBe(true);
    expect(dynamic1.tilting).toBe(true);
    expect(dynamic1.tiltX).toMatch(/deg$/);
    expect(dynamic1.cornerResize).toBe(true);
    expect(dynamic1.seHidden).toBe(false);
    if (dynamic1.folderStroke) {
      expect(dynamic1.folderStroke).toBe("none");
    }

    // Drag bottom-right corner handle inward & downward to resize vertically into multi-row + horizontally < 100%
    await contentPage.mouse.move(dynamic1.seCx, dynamic1.seCy);
    await contentPage.waitForTimeout(140);
    const settledSe = await readBarDynamicState();
    await contentPage.mouse.move(settledSe.seCx, settledSe.seCy);
    await contentPage.mouse.down();
    await contentPage.mouse.move(960, 140, { steps: 8 });
    await contentPage.mouse.up();
    await contentPage.waitForTimeout(260);

    const resizedSettings = await optionsPage.evaluate(async () => {
      const r = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
      return r.data?.settings as { barHeightPx: number; barMaxWidthPct: number };
    });
    expect(resizedSettings.barHeightPx).toBeGreaterThanOrEqual(100);
    expect(resizedSettings.barMaxWidthPct).toBeLessThan(100);

    const dynamicResized = await readBarDynamicState();
    expect(dynamicResized.multiline).toBe(true);
    expect(dynamicResized.barHeight).toBeGreaterThanOrEqual(100);

    // Double-click corner handle to reset back to 34px x 100%
    await contentPage.mouse.dblclick(dynamicResized.seCx, dynamicResized.seCy);
    await expect
      .poll(
        async () =>
          optionsPage.evaluate(async () => {
            const r = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
            return {
              h: r.data?.settings?.barHeightPx,
              w: r.data?.settings?.barMaxWidthPct,
            };
          }),
        { timeout: 3000 },
      )
      .toEqual({ h: 34, w: 100 });

    // Disable allowCornerResize -> handles hide cleanly
    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { allowCornerResize: false },
      });
    });
    await expect
      .poll(async () => (await readBarDynamicState()).seHidden, { timeout: 3000 })
      .toBe(true);

    const cspViolations = await contentPage.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(contentErrors).toEqual([]);
    expect(optionsErrors).toEqual([]);
  } finally {
    await context.close();
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});
