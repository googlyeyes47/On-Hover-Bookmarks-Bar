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
        // Maximum CSP hostility: blocks inline styles, blocks ALL external/data images (img-src 'none'), requires Trusted Types
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'self'; img-src 'none'; script-src 'unsafe-inline'; require-trusted-types-for 'script';",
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

test("Hover Bar Chrome MV3 passes strict CSP/Trusted Types, center-click non-blocking, XML/SVG guard, RTL, security validators, forward-move math, undo, and Rust WASM search", async () => {
  // Verify manifest has ZERO web_accessible_resources (SEC-02) and strict extension_pages CSP
  const manifest = JSON.parse(readFileSync(join(EXT_PATH, "manifest.json"), "utf8")) as {
    web_accessible_resources?: unknown;
    content_security_policy?: { extension_pages?: string };
  };
  expect(manifest.web_accessible_resources).toBeUndefined();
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

    // 1. Strict CSP (img-src 'none' + style-src 'self' + Trusted Types)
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

    // 4. Options page + security RPC verification (javascript: blocked, root parentId "0" blocked, tab-scope pin guard, forward move accurate, session undo works!)
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extId}/options.html`, {
      waitUntil: "networkidle",
    });
    await expect(optionsPage.locator("h1")).toContainText("Hover Bar");
    await expect(optionsPage.locator(".pill")).toContainText("Rust/WASM Background Engine Active");

    const rpcChecks = await optionsPage.evaluate(async () => {
      const call = (msg: unknown) => chrome.runtime.sendMessage(msg);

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

      return {
        badCreateOk: badCreate.ok,
        rootCreateOk: rootCreate.ok,
        globalPinnedWhileTabScope: pinIgnored.data?.globalPinned,
        expectedOrder: [secondId, firstId, thirdId],
        actualFirstThree: movedOrder.slice(0, 3),
        undoOk: undoRes.ok && undoRes.data?.ok,
        countAfterUndo: afterUndo.length,
      };
    });

    expect(rpcChecks.badCreateOk).toBe(false);
    expect(rpcChecks.rootCreateOk).toBe(false);
    expect(rpcChecks.globalPinnedWhileTabScope).toBe(false);
    expect(rpcChecks.actualFirstThree).toEqual(rpcChecks.expectedOrder);
    expect(rpcChecks.undoOk).toBe(true);
    expect(rpcChecks.countAfterUndo).toBe(4);

    // 5. Popup page: Rust WASM fuzzy search (ASCII + CJK)
    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, {
      waitUntil: "networkidle",
    });
    await expect(popupPage.locator(".badge")).toContainText("Rust WASM");
    const searchInput = popupPage.locator('input[type="search"]');
    await searchInput.fill("ghpr");
    await expect(popupPage.locator(".row-title").first()).toHaveText("GitHub Pull Requests");

    await searchInput.fill("東京");
    await expect(popupPage.locator(".row-title").first()).toHaveText("東京タワー案内");
  } finally {
    await context.close();
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});
