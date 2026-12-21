import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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
    await expect(optionsPage.locator(".pill")).toContainText("Rust/WASM Background Engine Active");
    await expect(optionsPage.locator('[role="tablist"]')).toBeVisible();
    await expect(optionsPage.locator('[role="tab"]')).toHaveCount(6);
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

    // v1.4: Verify 10 Browser Theme swatches, Brushed Chrome Metal + pinned dropdown Menu match, and Size Presets
    await expect(optionsPage.locator(".theme-chip")).toHaveCount(10);
    await optionsPage.getByRole("radio", { name: /Brushed Chrome/i }).click();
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
    expect(brushedState.barBgImg).toContain("repeating-linear-gradient");
    expect(brushedState.menuVisible).toBe(true);
    expect(brushedState.menuBgImg).toContain("repeating-linear-gradient");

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
    await optionsPage.getByRole("switch", { name: /Search \(\/\)/i }).click();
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
              disabled: el.disabled,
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

    // Hide ALL 4 right icons via Options "Hide All" button -> verify Live Preview collapses .hb-actions to 0px
    await optionsPage.bringToFront();
    await optionsPage.getByRole("tab", { name: /Bookmarks & Actions/i }).click();
    await optionsPage.getByRole("button", { name: "Hide All" }).click();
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
    // empty bar right-click, bookmark item right-click, AND Shift+F10 keyboard trigger all expose all 4 hidden actions!
    await v15Page.bringToFront();
    await v15Page.mouse.move(320, 2);
    await v15Page.waitForTimeout(380);
    const allHiddenBar = await readClosedBar();
    expect(allHiddenBar.actionsHidden).toBe(true);
    expect(allHiddenBar.actionsDisplay).toBe("none");
    expect(allHiddenBar.actionsWidth).toBe(0);
    expect(allHiddenBar.itemsWidth).toBeGreaterThan(baselineItemsWidth);

    // Empty-space right-click exposes all 4 hidden actions
    if (!allHiddenBar.emptyBarPoint || !allHiddenBar.firstItemCenter) {
      throw new Error("Missing bar anchor points");
    }
    await v15Page.mouse.click(allHiddenBar.emptyBarPoint.x, allHiddenBar.emptyBarPoint.y, {
      button: "right",
    });
    await v15Page.waitForTimeout(120);
    const allHiddenBgCtx = await readClosedBar();
    expect(allHiddenBgCtx.ctxItems.some((i) => /Search bookmarks/i.test(i.text))).toBe(true);
    expect(allHiddenBgCtx.ctxItems.some((i) => /Bookmark this page/i.test(i.text))).toBe(true);
    expect(allHiddenBgCtx.ctxItems.some((i) => /Pin bar open/i.test(i.text))).toBe(true);
    expect(allHiddenBgCtx.ctxItems.some((i) => /Hover Bar Settings/i.test(i.text))).toBe(true);

    // Trigger Search from all-4-hidden state -> .hb-actions unhides cleanly, Escape re-collapses .hb-actions to 0px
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

    // Right-click directly on a bookmark item (packed-bar anti-lockout) exposes all 4 hidden actions
    await v15Page.mouse.click(allHiddenBar.firstItemCenter.x, allHiddenBar.firstItemCenter.y, {
      button: "right",
    });
    await v15Page.waitForTimeout(120);
    const itemCtx = await readClosedBar();
    expect(itemCtx.ctxItems.some((i) => /Search bookmarks/i.test(i.text))).toBe(true);
    expect(itemCtx.ctxItems.some((i) => /Bookmark this page/i.test(i.text))).toBe(true);
    expect(itemCtx.ctxItems.some((i) => /Pin bar open/i.test(i.text))).toBe(true);
    expect(itemCtx.ctxItems.some((i) => /Hover Bar Settings/i.test(i.text))).toBe(true);
    await v15Page.keyboard.press("Escape");
    await v15Page.waitForTimeout(100);

    // Keyboard Shift+F10 recovery check (WCAG 2.1.1): opens context menu with all 4 hidden actions
    await v15Page.keyboard.press("Shift+F10");
    await v15Page.waitForTimeout(120);
    const kbdCtx = await readClosedBar();
    expect(kbdCtx.ctxItems.some((i) => /Hover Bar Settings/i.test(i.text))).toBe(true);
    await v15Page.keyboard.press("Escape");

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
