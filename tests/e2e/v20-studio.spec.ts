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

async function ensureLocatorVisibleAcrossTabs(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector).first();
  if (await target.isVisible()) return;
  const tabs = page.locator('.tab-list[role="tablist"] [role="tab"]');
  const tabCount = await tabs.count();
  for (let i = 0; i < tabCount; i++) {
    await tabs.nth(i).click();
    if (await target.isVisible()) return;
  }
}

async function setRangeSliderValue(page: Page, selector: string, value: number): Promise<void> {
  const slider = page.locator(selector);
  await expect(slider).toBeVisible();
  await slider.evaluate((node, val) => {
    const input = node as HTMLInputElement;
    input.value = String(val);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("v2.0 Test 1: options.html title is Hover Bar — Settings (no Settings Studio), supports all 6 studio themes including browser & auto with reload persistence", async () => {
  const harness = await launchExtension();
  try {
    const optionsPage = await harness.context.newPage();
    const { pageErrors, consoleErrors } = trackPageErrors(optionsPage);

    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    // Verify page title and that visible headings/subtitles do NOT say "Settings Studio"
    await expect(optionsPage).toHaveTitle("Hover Bar — Settings");
    const visibleHeadingTexts = await optionsPage.evaluate(() => {
      const nodes = Array.from(
        document.querySelectorAll(
          "h1, h2, h3, h4, [role='heading'], header, .brand-sub, .header-sub, .page-sub, .subtitle, [class*='subtitle'], [class*='tagline']",
        ),
      );
      return nodes
        .filter((node) => {
          const style = window.getComputedStyle(node);
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            node.getClientRects().length > 0
          );
        })
        .map((node) => (node.textContent ?? "").trim())
        .filter((text) => text.length > 0);
    });
    expect(visibleHeadingTexts.length).toBeGreaterThan(0);
    for (const text of visibleHeadingTexts) {
      expect(text).not.toMatch(/settings studio/i);
    }

    // Verify Settings page structural contract hooks
    await expect(optionsPage.locator('.tab-list[role="tablist"]')).toBeVisible();
    await expect(optionsPage.locator('.tab-list[role="tablist"] [role="tab"]')).toHaveCount(6);
    await expect(optionsPage.locator(".preview-shadow-host")).toBeAttached();
    await expect(optionsPage.locator(".sidebar-search")).toBeVisible();

    // All 6 studio theme choices must be exposed
    const expectedThemeChoices = [
      "warm-obsidian",
      "warm-paper",
      "architectural-dark",
      "architectural-light",
      "browser",
      "auto",
    ] as const;
    for (const choice of expectedThemeChoices) {
      await expect(optionsPage.locator(`[data-studio-theme-choice="${choice}"]`)).toBeVisible();
    }

    // Default Settings Theme is warm-obsidian
    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme", "warm-obsidian");
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme-mode",
      "warm-obsidian",
    );
    expect((await getSettingsFromExtPage(optionsPage)).studioTheme).toBe("warm-obsidian");

    // Switch to architectural-light via contract button and verify persistence across reload
    await optionsPage.locator('[data-studio-theme-choice="architectural-light"]').click();
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      "architectural-light",
    );
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme-mode",
      "architectural-light",
    );
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).studioTheme)
      .toBe("architectural-light");

    await optionsPage.reload({ waitUntil: "networkidle" });
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      "architectural-light",
    );
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme-mode",
      "architectural-light",
    );

    // Switch to Match Browser ("browser") and verify persistence + data-studio-theme-mode across reload
    await optionsPage.locator('[data-studio-theme-choice="browser"]').click();
    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme-mode", "browser");
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      /^architectural-(dark|light)$/,
    );
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).studioTheme)
      .toBe("browser");

    await optionsPage.reload({ waitUntil: "networkidle" });
    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme-mode", "browser");
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      /^architectural-(dark|light)$/,
    );
    expect((await getSettingsFromExtPage(optionsPage)).studioTheme).toBe("browser");

    // Switch to Match OS ("auto") and verify persistence + data-studio-theme-mode across reload
    await optionsPage.locator('[data-studio-theme-choice="auto"]').click();
    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme-mode", "auto");
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      /^warm-(obsidian|paper)$/,
    );
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).studioTheme)
      .toBe("auto");

    await optionsPage.reload({ waitUntil: "networkidle" });
    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme-mode", "auto");
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      /^warm-(obsidian|paper)$/,
    );
    expect((await getSettingsFromExtPage(optionsPage)).studioTheme).toBe("auto");

    // Switch back to warm-obsidian cleanly
    await optionsPage.locator('[data-studio-theme-choice="warm-obsidian"]').click();
    await expect(optionsPage.locator("html")).toHaveAttribute("data-studio-theme", "warm-obsidian");
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme-mode",
      "warm-obsidian",
    );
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

test("v2.0 Test 4: welcome.html supports all 6 studio themes (including browser & auto) and persists theme & folder style updates via GET_SETTINGS", async () => {
  const harness = await launchExtension();
  try {
    const welcomePage = await harness.context.newPage();
    const { pageErrors, consoleErrors } = trackPageErrors(welcomePage);

    await welcomePage.goto(`chrome-extension://${harness.extId}/welcome.html`, {
      waitUntil: "networkidle",
    });

    // Matches default warm-obsidian studio theme
    await expect(welcomePage.locator("html")).toHaveAttribute("data-studio-theme", "warm-obsidian");
    await expect(welcomePage.locator("html")).toHaveAttribute(
      "data-studio-theme-mode",
      "warm-obsidian",
    );
    expect((await getSettingsFromExtPage(welcomePage)).studioTheme).toBe("warm-obsidian");

    // Verify all 6 welcome studio theme choices including browser & auto are present
    const welcomeModes = [
      "warm-obsidian",
      "warm-paper",
      "architectural-dark",
      "architectural-light",
      "browser",
      "auto",
    ] as const;
    for (const mode of welcomeModes) {
      await expect(welcomePage.locator(`[data-welcome-studio-theme="${mode}"]`)).toBeVisible();
    }

    // Select Match Browser ("browser") and verify persistence across reload
    await welcomePage.locator('[data-welcome-studio-theme="browser"]').click();
    await expect(welcomePage.locator("html")).toHaveAttribute("data-studio-theme-mode", "browser");
    await expect(welcomePage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      /^architectural-(dark|light)$/,
    );
    await expect
      .poll(async () => (await getSettingsFromExtPage(welcomePage)).studioTheme)
      .toBe("browser");

    await welcomePage.reload({ waitUntil: "networkidle" });
    await expect(welcomePage.locator("html")).toHaveAttribute("data-studio-theme-mode", "browser");
    expect((await getSettingsFromExtPage(welcomePage)).studioTheme).toBe("browser");

    // Select Match OS ("auto") and verify persistence across reload
    await welcomePage.locator('[data-welcome-studio-theme="auto"]').click();
    await expect(welcomePage.locator("html")).toHaveAttribute("data-studio-theme-mode", "auto");
    await expect(welcomePage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      /^warm-(obsidian|paper)$/,
    );
    await expect
      .poll(async () => (await getSettingsFromExtPage(welcomePage)).studioTheme)
      .toBe("auto");

    await welcomePage.reload({ waitUntil: "networkidle" });
    await expect(welcomePage.locator("html")).toHaveAttribute("data-studio-theme-mode", "auto");
    expect((await getSettingsFromExtPage(welcomePage)).studioTheme).toBe("auto");

    // Pick a concrete non-default studio theme choice + non-default folder icon style
    await welcomePage.locator('[data-welcome-studio-theme="warm-paper"]').click();
    await expect(welcomePage.locator("html")).toHaveAttribute("data-studio-theme", "warm-paper");
    await expect(welcomePage.locator("html")).toHaveAttribute(
      "data-studio-theme-mode",
      "warm-paper",
    );
    await expect
      .poll(async () => (await getSettingsFromExtPage(welcomePage)).studioTheme)
      .toBe("warm-paper");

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

    // Reload welcome.html and confirm studio theme & folder style remain persisted
    await welcomePage.reload({ waitUntil: "networkidle" });
    await expect(welcomePage.locator("html")).toHaveAttribute("data-studio-theme", "warm-paper");
    await expect(welcomePage.locator("html")).toHaveAttribute(
      "data-studio-theme-mode",
      "warm-paper",
    );
    const finalSettings = await getSettingsFromExtPage(welcomePage);
    expect(finalSettings.studioTheme).toBe("warm-paper");
    expect(finalSettings.folderIconStyle).toBe(chosenFolderStyle);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
  }
});

test("v2.0 Test 5: Bar Border Style (none/subtle/accent/custom) and Border Thickness (0-4px) persist via GET_SETTINGS and render cleanly on strict-CSP page", async () => {
  const { server, baseUrl } = await startStrictCspServer();
  const harness = await launchExtension();
  try {
    // Seed bookmarks so the live bar renders items + folder cleanly
    await harness.sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      await chrome.bookmarks.create({
        parentId: "1",
        title: "Border Test Bookmark",
        url: "https://example.com/",
      });
      const folder = await chrome.bookmarks.create({
        parentId: "1",
        title: "Border Folder",
      });
      await chrome.bookmarks.create({
        parentId: folder.id,
        title: "Nested Item",
        url: "https://example.org/",
      });
    });

    const optionsPage = await harness.context.newPage();
    const optionsLog = trackPageErrors(optionsPage);
    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    // Locate Bar Border Style controls across tabs
    await ensureLocatorVisibleAcrossTabs(optionsPage, '[data-bar-border-style="subtle"]');
    const borderStyles = ["none", "subtle", "accent", "custom"] as const;
    for (const style of borderStyles) {
      await expect(optionsPage.locator(`[data-bar-border-style="${style}"]`)).toBeVisible();
    }

    // Exercise every Bar Border Style choice and verify persistence via GET_SETTINGS
    for (const style of borderStyles) {
      await optionsPage.locator(`[data-bar-border-style="${style}"]`).click();
      await expect
        .poll(async () => (await getSettingsFromExtPage(optionsPage)).barBorderStyle)
        .toBe(style);
    }

    // Select "accent" border style and exercise Border Thickness slider across 0..4px
    await optionsPage.locator('[data-bar-border-style="accent"]').click();
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).barBorderStyle)
      .toBe("accent");

    await ensureLocatorVisibleAcrossTabs(optionsPage, "#hb-border-thickness-slider");
    const slider = optionsPage.locator("#hb-border-thickness-slider");
    await expect(slider).toBeVisible();
    await expect(slider).toHaveAttribute("min", "0");
    await expect(slider).toHaveAttribute("max", "4");

    await setRangeSliderValue(optionsPage, "#hb-border-thickness-slider", 0);
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).barBorderWidthPx)
      .toBe(0);

    await setRangeSliderValue(optionsPage, "#hb-border-thickness-slider", 4);
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).barBorderWidthPx)
      .toBe(4);

    await setRangeSliderValue(optionsPage, "#hb-border-thickness-slider", 3);
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).barBorderWidthPx)
      .toBe(3);

    // Reload options.html and confirm border style & thickness persisted
    await optionsPage.reload({ waitUntil: "networkidle" });
    const persisted = await getSettingsFromExtPage(optionsPage);
    expect(persisted.barBorderStyle).toBe("accent");
    expect(persisted.barBorderWidthPx).toBe(3);
    await optionsPage.close();

    // Open strict-CSP page and verify the customized Hover Bar renders cleanly with 0 errors and 0 CSP violations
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

    await page.mouse.move(300, 2);
    await expect(page.locator("hoverbar-root")).toHaveCount(1, { timeout: 5_000 });
    await page.waitForTimeout(220);

    const isShadowClosed = await page.evaluate(() => {
      const host = document.querySelector("hoverbar-root");
      return Boolean(host) && host?.shadowRoot === null;
    });
    expect(isShadowClosed).toBe(true);

    const cdp = await harness.context.newCDPSession(page);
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
    expect(shadowBackendId).toBeGreaterThan(0);

    const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: shadowBackendId });
    const evalRes = await cdp.send("Runtime.callFunctionOn", {
      objectId: resolved.object.objectId,
      returnByValue: true,
      functionDeclaration: `function() {
        const bar = this.querySelector(".hb-bar");
        const rect = bar ? bar.getBoundingClientRect() : null;
        return {
          barOpen: bar?.dataset.open === "true",
          barWidth: rect ? Math.round(rect.width) : 0,
          barHeight: rect ? Math.round(rect.height) : 0,
          itemCount: this.querySelectorAll(".hb-items .hb-item").length,
        };
      }`,
    });
    const barState = evalRes.result.value as {
      barOpen: boolean;
      barWidth: number;
      barHeight: number;
      itemCount: number;
    };
    expect(barState.barOpen).toBe(true);
    expect(barState.barWidth).toBeGreaterThan(100);
    expect(barState.barHeight).toBeGreaterThan(20);
    expect(barState.itemCount).toBeGreaterThanOrEqual(2);

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(optionsLog.pageErrors).toEqual([]);
    expect(optionsLog.consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
    server.close();
  }
});

test("v2.0 Test 6: Bottom Edge Outline toggle (default OFF), theme category filters, 4 representative new themes, popup Quick Themes, and strict-CSP live Hover Bar", async () => {
  const { server, baseUrl } = await startStrictCspServer();
  const harness = await launchExtension();
  try {
    // Seed bookmarks so the live bar renders items cleanly on the strict-CSP page
    await harness.sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      await chrome.bookmarks.create({
        parentId: "1",
        title: "Seasonal Bookmark",
        url: "https://example.com/",
      });
      const folder = await chrome.bookmarks.create({
        parentId: "1",
        title: "Weather Folder",
      });
      await chrome.bookmarks.create({
        parentId: folder.id,
        title: "Forecast Docs",
        url: "https://example.org/",
      });
    });

    const optionsPage = await harness.context.newPage();
    const optionsLog = trackPageErrors(optionsPage);
    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    const ensureCheckboxTabActive = async (page: Page, id: string): Promise<void> => {
      const selector = `#${id}`;
      const direct = page.locator(selector).first();
      const label = page.locator(`label[for="${id}"], label:has(${selector})`).first();
      const isControlShown = async () =>
        (await direct.isVisible()) || ((await label.count()) > 0 && (await label.isVisible()));
      if (await isControlShown()) return;
      const tabs = page.locator('.tab-list[role="tablist"] [role="tab"]');
      const tabCount = await tabs.count();
      for (let i = 0; i < tabCount; i++) {
        await tabs.nth(i).click();
        if (await isControlShown()) return;
      }
    };

    const setBottomOutlineToggle = async (page: Page, checked: boolean): Promise<void> => {
      await ensureCheckboxTabActive(page, "hb-bottom-outline-toggle");
      const toggle = page.locator("#hb-bottom-outline-toggle");
      await expect(toggle).toBeAttached();
      if ((await toggle.isChecked()) !== checked) {
        if (await toggle.isVisible()) {
          await toggle.click();
        } else {
          const label = page
            .locator('label[for="hb-bottom-outline-toggle"], label:has(#hb-bottom-outline-toggle)')
            .first();
          await expect(label).toBeVisible();
          await label.click();
        }
      }
      if (checked) {
        await expect(toggle).toBeChecked();
      } else {
        await expect(toggle).not.toBeChecked();
      }
    };

    // 1. Confirm Bottom Edge Outline toggle is unchecked by default (showBarBottomOutline === false)
    await ensureCheckboxTabActive(optionsPage, "hb-bottom-outline-toggle");
    const outlineToggle = optionsPage.locator("#hb-bottom-outline-toggle");
    await expect(outlineToggle).toBeAttached();
    await expect(outlineToggle).not.toBeChecked();
    expect((await getSettingsFromExtPage(optionsPage)).showBarBottomOutline).toBe(false);

    // Toggle ON and verify persistence via GET_SETTINGS + reload
    await setBottomOutlineToggle(optionsPage, true);
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).showBarBottomOutline)
      .toBe(true);

    await optionsPage.reload({ waitUntil: "networkidle" });
    await ensureCheckboxTabActive(optionsPage, "hb-bottom-outline-toggle");
    await expect(optionsPage.locator("#hb-bottom-outline-toggle")).toBeChecked();
    expect((await getSettingsFromExtPage(optionsPage)).showBarBottomOutline).toBe(true);

    // Toggle back OFF and verify persistence via GET_SETTINGS
    await setBottomOutlineToggle(optionsPage, false);
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).showBarBottomOutline)
      .toBe(false);

    // 2. Exercise theme category filters and verify exact visible chip counts
    await ensureLocatorVisibleAcrossTabs(optionsPage, '[data-theme-cat-filter="seasons"]');
    const allFilterCategories = [
      "all",
      "seasons",
      "dark",
      "daylight",
      "weather",
      "classic",
    ] as const;
    for (const cat of allFilterCategories) {
      await expect(optionsPage.locator(`[data-theme-cat-filter="${cat}"]`)).toBeVisible();
    }

    // "all" shows all 22 themes, "classic" shows 10 themes
    await optionsPage.locator('[data-theme-cat-filter="all"]').click();
    await expect(optionsPage.locator("[data-theme-id]:visible")).toHaveCount(22);

    await optionsPage.locator('[data-theme-cat-filter="classic"]').click();
    await expect(optionsPage.locator("[data-theme-id]:visible")).toHaveCount(10);
    await expect(
      optionsPage.locator('[data-theme-id][data-theme-category="classic"]:visible'),
    ).toHaveCount(10);

    // 3. Exercise seasons (4), dark (3), daylight (3), weather (2) filters & click representative themes
    const categoryAudit = [
      {
        category: "seasons",
        expectedCount: 4,
        expectedIds: ["spring-blossom", "summer-solstice", "autumn-ember", "winter-frost"],
        pickId: "spring-blossom",
        expectedTexture: "seasonal-spring",
        expectedAccent: "rose",
      },
      {
        category: "dark",
        expectedCount: 3,
        expectedIds: ["dark-brushed-metal", "dark-oled", "kyoto-obsidian"],
        pickId: "kyoto-obsidian",
        expectedTexture: "lacquer",
        expectedAccent: "amber",
      },
      {
        category: "daylight",
        expectedCount: 3,
        expectedIds: ["daylight-brushed-metal", "warm-oled", "botanical-porcelain"],
        pickId: "warm-oled",
        expectedTexture: "smooth",
        expectedAccent: "amber",
      },
      {
        category: "weather",
        expectedCount: 2,
        expectedIds: ["rainy-day", "sunny-day"],
        pickId: "rainy-day",
        expectedTexture: "rain-glass",
        expectedAccent: "blue",
      },
    ] as const;

    for (const step of categoryAudit) {
      await optionsPage.locator(`[data-theme-cat-filter="${step.category}"]`).click();
      await expect(optionsPage.locator("[data-theme-id]:visible")).toHaveCount(step.expectedCount);
      await expect(
        optionsPage.locator(`[data-theme-id][data-theme-category="${step.category}"]:visible`),
      ).toHaveCount(step.expectedCount);

      for (const id of step.expectedIds) {
        await expect(optionsPage.locator(`[data-theme-id="${id}"]`)).toBeVisible();
      }

      await optionsPage.locator(`[data-theme-id="${step.pickId}"]`).click();
      await expect
        .poll(async () => {
          const s = await getSettingsFromExtPage(optionsPage);
          return {
            themeSurfaceMode: s.themeSurfaceMode,
            themePresetId: s.themePresetId,
            surfaceTexture: s.surfaceTexture,
            accentPreset: s.accentPreset,
          };
        })
        .toEqual({
          themeSurfaceMode: "preset",
          themePresetId: step.pickId,
          surfaceTexture: step.expectedTexture,
          accentPreset: step.expectedAccent,
        });
    }

    // 4. Open popup.html and verify #hb-pop-quick-themes displays .pop-theme-chip reflecting active theme
    const popupPage = await harness.context.newPage();
    const popupLog = trackPageErrors(popupPage);
    await popupPage.goto(`chrome-extension://${harness.extId}/popup.html`, {
      waitUntil: "networkidle",
    });

    const quickThemes = popupPage.locator("#hb-pop-quick-themes");
    if (!(await quickThemes.isVisible())) {
      const drawerToggle = popupPage.locator('[aria-controls="hb-pop-style-drawer"]').first();
      if ((await drawerToggle.count()) > 0 && (await drawerToggle.isVisible())) {
        await drawerToggle.click();
      }
    }
    await expect(quickThemes).toBeVisible();

    const popThemeChips = popupPage.locator(
      "#hb-pop-quick-themes .pop-theme-chip[data-pop-theme-id]",
    );
    expect(await popThemeChips.count()).toBeGreaterThanOrEqual(4);

    const rainyChip = popupPage.locator(
      '#hb-pop-quick-themes .pop-theme-chip[data-pop-theme-id="rainy-day"]',
    );
    await expect(rainyChip).toBeVisible();

    const isChipMarkedActive = async (locator: ReturnType<Page["locator"]>): Promise<boolean> => {
      return locator.evaluate((el) => {
        return (
          el.getAttribute("aria-pressed") === "true" ||
          el.getAttribute("aria-current") === "true" ||
          el.getAttribute("aria-selected") === "true" ||
          el.classList.contains("active") ||
          el.classList.contains("is-active") ||
          el.classList.contains("selected") ||
          el.getAttribute("data-active") === "true"
        );
      });
    };

    expect(await isChipMarkedActive(rainyChip)).toBe(true);
    const otherChip = popupPage
      .locator('#hb-pop-quick-themes .pop-theme-chip:not([data-pop-theme-id="rainy-day"])')
      .first();
    await expect(otherChip).toBeVisible();
    expect(await isChipMarkedActive(otherChip)).toBe(false);

    // 5. Open strict-CSP page and verify live Hover Bar closed Shadow DOM state, 0 CSP violations, 0 errors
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

    await page.mouse.move(300, 2);
    await expect(page.locator("hoverbar-root")).toHaveCount(1, { timeout: 5_000 });
    await page.waitForTimeout(220);

    const isShadowClosed = await page.evaluate(() => {
      const host = document.querySelector("hoverbar-root");
      return Boolean(host) && host?.shadowRoot === null;
    });
    expect(isShadowClosed).toBe(true);

    const cdp = await harness.context.newCDPSession(page);
    const readClosedShadowState = async () => {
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
          const root = this.querySelector(".hb-root");
          const bar = this.querySelector(".hb-bar");
          const rect = bar ? bar.getBoundingClientRect() : null;
          return {
            barOpen: bar?.dataset.open === "true",
            barWidth: rect ? Math.round(rect.width) : 0,
            barHeight: rect ? Math.round(rect.height) : 0,
            itemCount: this.querySelectorAll(".hb-items .hb-item").length,
            bottomOutline: root?.dataset.bottomOutline ?? null,
            texture: root?.dataset.texture ?? null,
          };
        }`,
      });
      return evalRes.result.value as {
        barOpen: boolean;
        barWidth: number;
        barHeight: number;
        itemCount: number;
        bottomOutline: string | null;
        texture: string | null;
      };
    };

    const initialShadow = await readClosedShadowState();
    expect(initialShadow.barOpen).toBe(true);
    expect(initialShadow.barWidth).toBeGreaterThan(100);
    expect(initialShadow.barHeight).toBeGreaterThan(20);
    expect(initialShadow.itemCount).toBeGreaterThanOrEqual(2);
    expect(initialShadow.bottomOutline).toBe("false");
    expect(initialShadow.texture).toBe("rain-glass");

    // Confirm live update to data-bottom-outline="true" and back to "false"
    await popupPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { showBarBottomOutline: true },
      });
    });
    await expect.poll(async () => (await readClosedShadowState()).bottomOutline).toBe("true");

    await popupPage.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { showBarBottomOutline: false },
      });
    });
    await expect.poll(async () => (await readClosedShadowState()).bottomOutline).toBe("false");

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(optionsLog.pageErrors).toEqual([]);
    expect(optionsLog.consoleErrors).toEqual([]);
    expect(popupLog.pageErrors).toEqual([]);
    expect(popupLog.consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
    server.close();
  }
});
