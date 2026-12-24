import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  type BrowserContext,
  chromium,
  expect,
  type Page,
  test,
  type Worker,
} from "@playwright/test";
import type { CustomStylePreset, Settings } from "../../src/shared/types";

const EXT_PATH = resolve(process.cwd(), "dist/chrome");

interface ExtensionHarness {
  context: BrowserContext;
  sw: Worker;
  extId: string;
  userDataDir: string;
  cleanup: () => Promise<void>;
}

async function launchExtension(): Promise<ExtensionHarness> {
  const userDataDir = mkdtempSync(join(tmpdir(), "hoverbar-v20-e2e-"));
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

  let [sw] = context.serviceWorkers();
  if (!sw) {
    sw = await context.waitForEvent("serviceworker", { timeout: 15_000 });
  }
  const extId = new URL(sw.url()).host;
  expect(extId).toBeTruthy();

  return {
    context,
    sw,
    extId,
    userDataDir,
    cleanup: async () => {
      await context.close();
      rmSync(userDataDir, { recursive: true, force: true });
    },
  };
}

function trackPageErrors(page: Page): { pageErrors: string[]; consoleErrors: string[] } {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

async function getSettingsFromExtPage(page: Page): Promise<Settings> {
  const res = await page.evaluate(async () => {
    return (await chrome.runtime.sendMessage({ type: "GET_SETTINGS" })) as {
      ok: boolean;
      data?: { settings: Settings };
      error?: string;
    };
  });
  expect(res.ok).toBe(true);
  if (!res.data?.settings) {
    throw new Error(`GET_SETTINGS failed: ${res.error ?? "missing settings"}`);
  }
  return res.data.settings;
}

async function getCustomPresetsFromExtPage(page: Page): Promise<CustomStylePreset[]> {
  const res = await page.evaluate(async () => {
    return (await chrome.runtime.sendMessage({ type: "GET_CUSTOM_PRESETS" })) as {
      ok: boolean;
      data?: CustomStylePreset[];
      error?: string;
    };
  });
  expect(res.ok).toBe(true);
  return res.data ?? [];
}

function startStrictCspServer(): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolvePromise) => {
    const server = createServer((_req, res) => {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; img-src 'none'; style-src 'none'",
      });
      res.end(
        `<!doctype html><html><head><title>Hover Bar v2.0 Strict CSP</title></head><body><main><h1>Strict CSP v2.0 Host</h1></main></body></html>`,
      );
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolvePromise({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("v2.0 Test 1: options.html defaults to warm-obsidian, switches to architectural-light, persists across reload, and switches back cleanly", async () => {
  const harness = await launchExtension();
  try {
    const optionsPage = await harness.context.newPage();
    const { pageErrors, consoleErrors } = trackPageErrors(optionsPage);

    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    // Verify Settings Studio structural contract hooks
    await expect(optionsPage.locator('.tab-list[role="tablist"]')).toBeVisible();
    await expect(optionsPage.locator('.tab-list[role="tablist"] [role="tab"]')).toHaveCount(6);
    await expect(optionsPage.locator(".preview-shadow-host")).toBeAttached();
    await expect(optionsPage.locator(".sidebar-search")).toBeVisible();

    // Default Studio Theme is warm-obsidian
    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme", "warm-obsidian");
    expect((await getSettingsFromExtPage(optionsPage)).studioTheme).toBe("warm-obsidian");

    // Switch to architectural-light via contract button
    const lightBtn = optionsPage.locator('[data-studio-theme-choice="architectural-light"]');
    await expect(lightBtn).toBeVisible();
    await lightBtn.click();

    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      "architectural-light",
    );
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).studioTheme)
      .toBe("architectural-light");

    // Reload options.html and verify architectural-light persisted
    await optionsPage.reload({ waitUntil: "networkidle" });
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      "architectural-light",
    );
    expect((await getSettingsFromExtPage(optionsPage)).studioTheme).toBe("architectural-light");

    // Switch back to warm-obsidian cleanly
    const obsidianBtn = optionsPage.locator('[data-studio-theme-choice="warm-obsidian"]');
    await expect(obsidianBtn).toBeVisible();
    await obsidianBtn.click();

    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme", "warm-obsidian");
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).studioTheme)
      .toBe("warm-obsidian");

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
  }
});

test("v2.0 Test 2: Saved Custom Looks flow end-to-end across options.html and popup.html with matching studio theme and clean deletion", async () => {
  const harness = await launchExtension();
  try {
    const optionsPage = await harness.context.newPage();
    const optionsLog = trackPageErrors(optionsPage);

    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    // Switch studio theme to warm-paper so popup.html must reflect non-default active studioTheme
    await optionsPage.locator('[data-studio-theme-choice="warm-paper"]').click();
    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme", "warm-paper");

    // Apply distinctive v2.0 visual settings before saving the custom look
    const updateRes = await optionsPage.evaluate(async () => {
      return (await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: {
          folderIconStyle: "minimal",
          itemRadiusPx: 12,
          fontWeight: "semibold",
        },
      })) as { ok: boolean };
    });
    expect(updateRes.ok).toBe(true);

    // Save a custom look via contract controls
    const lookName = "Studio Crisp Look";
    const nameInput = optionsPage.locator("#hb-custom-look-name");
    const saveBtn = optionsPage.locator("#hb-save-custom-look-btn");
    await expect(nameInput).toBeVisible();
    await expect(saveBtn).toBeVisible();
    await nameInput.fill(lookName);
    await saveBtn.click();

    const optionsChips = optionsPage.locator("#hb-custom-looks-list .custom-look-chip");
    await expect(optionsChips).toHaveCount(1);
    const savedChip = optionsChips.first();
    await expect(savedChip).toContainText(lookName);
    const lookId = await savedChip.getAttribute("data-custom-look-id");
    expect(lookId).toBeTruthy();
    await expect(savedChip.locator(".custom-look-apply")).toBeVisible();
    await expect(savedChip.locator(".custom-look-delete")).toBeVisible();

    const storedLooks = await getCustomPresetsFromExtPage(optionsPage);
    expect(storedLooks).toHaveLength(1);
    expect(storedLooks[0]?.id).toBe(lookId);
    expect(storedLooks[0]?.name).toBe(lookName);

    // Mutate visual settings and verify .custom-look-apply restores the saved look
    await optionsPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { folderIconStyle: "chrome", itemRadiusPx: 4, fontWeight: "normal" },
      });
    });
    expect((await getSettingsFromExtPage(optionsPage)).itemRadiusPx).toBe(4);
    await savedChip.locator(".custom-look-apply").click();
    await expect
      .poll(async () => {
        const s = await getSettingsFromExtPage(optionsPage);
        return {
          folderIconStyle: s.folderIconStyle,
          itemRadiusPx: s.itemRadiusPx,
          fontWeight: s.fontWeight,
        };
      })
      .toEqual({
        folderIconStyle: "minimal",
        itemRadiusPx: 12,
        fontWeight: "semibold",
      });

    // Open popup.html and verify matching data-studio-theme + saved .pop-look-chip + style drawer hooks
    const popupPage = await harness.context.newPage();
    const popupLog = trackPageErrors(popupPage);
    await popupPage.goto(`chrome-extension://${harness.extId}/popup.html`, {
      waitUntil: "networkidle",
    });

    await expect(popupPage.locator("html")).toHaveAttribute("data-studio-theme", "warm-paper");
    await expect(popupPage.locator("#hb-pop-style-drawer")).toBeAttached();
    expect(await popupPage.locator("[data-pop-folder-style]").count()).toBeGreaterThanOrEqual(3);

    // Expand style drawer if it starts collapsed so visibility is also exercised
    const drawer = popupPage.locator("#hb-pop-style-drawer");
    if (!(await drawer.isVisible())) {
      const toggle = popupPage.locator('[aria-controls="hb-pop-style-drawer"]').first();
      if ((await toggle.count()) > 0 && (await toggle.isVisible())) {
        await toggle.click();
      }
    }

    const popChips = popupPage.locator("#hb-pop-saved-looks .pop-look-chip");
    await expect(popChips).toHaveCount(1);
    await expect(popChips.first()).toContainText(lookName);

    // Delete the custom look via .custom-look-delete in options.html and verify clean removal
    await optionsPage.bringToFront();
    await savedChip.locator(".custom-look-delete").click();
    await expect(optionsChips).toHaveCount(0);
    await expect.poll(async () => (await getCustomPresetsFromExtPage(optionsPage)).length).toBe(0);

    // Verify popup reflects deletion
    await popupPage.reload({ waitUntil: "networkidle" });
    await expect(popupPage.locator("#hb-pop-saved-looks .pop-look-chip")).toHaveCount(0);

    expect(optionsLog.pageErrors).toEqual([]);
    expect(optionsLog.consoleErrors).toEqual([]);
    expect(popupLog.pageErrors).toEqual([]);
    expect(popupLog.consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
  }
});

test("v2.0 Test 3: v2.0 visual customizations render live content-script Hover Bar on strict-CSP page with 0 CSP violations and 0 pageerror", async () => {
  const { server, baseUrl } = await startStrictCspServer();
  const harness = await launchExtension();
  try {
    // Seed bookmarks including a folder so folderIconStyle + menuItemDensity actively render
    await harness.sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      await chrome.bookmarks.create({
        parentId: "1",
        title: "GitHub",
        url: "https://github.com/",
      });
      const folder = await chrome.bookmarks.create({
        parentId: "1",
        title: "Studio Folder",
      });
      await chrome.bookmarks.create({
        parentId: folder.id,
        title: "MDN Web Docs",
        url: "https://developer.mozilla.org/",
      });
    });

    // Apply all v2.0 visual customizations via UPDATE_SETTINGS
    const optionsPage = await harness.context.newPage();
    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });
    const patchRes = await optionsPage.evaluate(async () => {
      return (await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: {
          barLayout: "floating",
          folderIconStyle: "filled",
          itemRadiusPx: 12,
          floatingOffsetYPx: 14,
          menuItemDensity: "comfortable",
          fontWeight: "semibold",
          barBorderWidthPx: 2,
          shadowIntensityPct: 130,
        },
      })) as { ok: boolean; error?: string };
    });
    expect(patchRes.ok).toBe(true);

    const applied = await getSettingsFromExtPage(optionsPage);
    expect(applied.folderIconStyle).toBe("filled");
    expect(applied.itemRadiusPx).toBe(12);
    expect(applied.floatingOffsetYPx).toBe(14);
    expect(applied.menuItemDensity).toBe("comfortable");
    expect(applied.fontWeight).toBe("semibold");
    expect(applied.barBorderWidthPx).toBe(2);
    expect(applied.shadowIntensityPct).toBe(130);
    await optionsPage.close();

    // Open strict-CSP page (`default-src 'none'; img-src 'none'; style-src 'none'`)
    const page = await harness.context.newPage();
    const { pageErrors, consoleErrors } = trackPageErrors(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __cspViolations: string[] };
      w.__cspViolations = [];
      document.addEventListener("securitypolicyviolation", (e) => {
        w.__cspViolations.push(`${e.violatedDirective}:${e.blockedURI}`);
      });
    });

    await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(200);

    // Trigger top-edge hover reveal
    await page.mouse.move(300, 2);
    await expect(page.locator("hoverbar-root")).toHaveCount(1, { timeout: 5_000 });
    await page.waitForTimeout(220);

    // Closed Shadow DOM invariant must hold
    const isShadowClosed = await page.evaluate(() => {
      const host = document.querySelector("hoverbar-root");
      return Boolean(host) && host?.shadowRoot === null;
    });
    expect(isShadowClosed).toBe(true);

    // Inspect closed Shadow DOM via CDP to verify live bar rendered and folder dropdown opens cleanly
    const cdp = await harness.context.newCDPSession(page);
    const readClosedShadow = async () => {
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
          const bar = this.querySelector(".hb-bar");
          const barRect = bar ? bar.getBoundingClientRect() : null;
          const items = Array.from(this.querySelectorAll(".hb-items .hb-item")).map((el) => {
            const r = el.getBoundingClientRect();
            return {
              text: (el.textContent || "").trim(),
              cx: Math.round(r.left + r.width / 2),
              cy: Math.round(r.top + r.height / 2),
            };
          });
          const openMenu = this.querySelector(".hb-menu:not([hidden])");
          return {
            barOpen: bar?.dataset.open === "true",
            barWidth: barRect ? Math.round(barRect.width) : 0,
            barHeight: barRect ? Math.round(barRect.height) : 0,
            items,
            menuOpen: Boolean(openMenu),
          };
        }`,
      });
      return evalRes.result.value as {
        barOpen: boolean;
        barWidth: number;
        barHeight: number;
        items: Array<{ text: string; cx: number; cy: number }>;
        menuOpen: boolean;
      };
    };

    const barState = await readClosedShadow();
    expect(barState.barOpen).toBe(true);
    expect(barState.barWidth).toBeGreaterThan(100);
    expect(barState.barHeight).toBeGreaterThan(20);

    const folderBtn = barState.items.find((i) => i.text.includes("Studio Folder"));
    expect(folderBtn).toBeDefined();
    if (folderBtn) {
      await page.mouse.click(folderBtn.cx, folderBtn.cy);
      await page.waitForTimeout(200);
      const afterFolderClick = await readClosedShadow();
      expect(afterFolderClick.menuOpen).toBe(true);
    }

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
    server.close();
  }
});

test("v2.0 Test 4: welcome.html matches active studio theme, has 0 errors, and persists studio theme & folder style updates via GET_SETTINGS", async () => {
  const harness = await launchExtension();
  try {
    const welcomePage = await harness.context.newPage();
    const { pageErrors, consoleErrors } = trackPageErrors(welcomePage);

    await welcomePage.goto(`chrome-extension://${harness.extId}/welcome.html`, {
      waitUntil: "networkidle",
    });

    // Matches default warm-obsidian studio theme
    await expect(welcomePage.locator("html")).toHaveAttribute("data-studio-theme", "warm-obsidian");
    expect((await getSettingsFromExtPage(welcomePage)).studioTheme).toBe("warm-obsidian");

    // Pick a concrete non-default studio theme choice exposed by welcome.html
    const themeChoice = welcomePage
      .locator(
        '[data-welcome-studio-theme]:not([data-welcome-studio-theme="warm-obsidian"]):not([data-welcome-studio-theme="auto"])',
      )
      .first();
    await expect(themeChoice).toBeVisible();
    const chosenTheme = await themeChoice.getAttribute("data-welcome-studio-theme");
    expect(["warm-paper", "architectural-dark", "architectural-light"]).toContain(chosenTheme);

    await themeChoice.click();
    await expect(welcomePage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      chosenTheme ?? "",
    );
    await expect
      .poll(async () => (await getSettingsFromExtPage(welcomePage)).studioTheme)
      .toBe(chosenTheme);

    // Pick a non-default folder icon style exposed by welcome.html
    const folderChoice = welcomePage
      .locator('[data-welcome-folder-style]:not([data-welcome-folder-style="chrome"])')
      .first();
    await expect(folderChoice).toBeVisible();
    const chosenFolderStyle = await folderChoice.getAttribute("data-welcome-folder-style");
    expect(["filled", "minimal"]).toContain(chosenFolderStyle);

    await folderChoice.click();
    await expect
      .poll(async () => (await getSettingsFromExtPage(welcomePage)).folderIconStyle)
      .toBe(chosenFolderStyle);

    // Reload welcome.html and confirm studio theme remains applied from persisted settings
    await welcomePage.reload({ waitUntil: "networkidle" });
    await expect(welcomePage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      chosenTheme ?? "",
    );
    const finalSettings = await getSettingsFromExtPage(welcomePage);
    expect(finalSettings.studioTheme).toBe(chosenTheme);
    expect(finalSettings.folderIconStyle).toBe(chosenFolderStyle);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
  }
});
