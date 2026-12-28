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
      "metals",
      "seasons",
      "dark",
      "daylight",
      "weather",
      "classic",
    ] as const;
    for (const cat of allFilterCategories) {
      await expect(optionsPage.locator(`[data-theme-cat-filter="${cat}"]`)).toBeVisible();
    }

    // "all" shows all 37 primary themes, "classic" shows 10 themes
    await optionsPage.locator('[data-theme-cat-filter="all"]').click();
    await expect(optionsPage.locator("#hb-theme-swatch-grid [data-theme-id]:visible")).toHaveCount(
      37,
    );

    await optionsPage.locator('[data-theme-cat-filter="classic"]').click();
    await expect(optionsPage.locator("#hb-theme-swatch-grid [data-theme-id]:visible")).toHaveCount(
      10,
    );
    await expect(
      optionsPage.locator(
        '#hb-theme-swatch-grid [data-theme-id][data-theme-category="classic"]:visible',
      ),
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
      await expect(
        optionsPage.locator("#hb-theme-swatch-grid [data-theme-id]:visible"),
      ).toHaveCount(step.expectedCount);
      await expect(
        optionsPage.locator(
          `#hb-theme-swatch-grid [data-theme-id][data-theme-category="${step.category}"]:visible`,
        ),
      ).toHaveCount(step.expectedCount);

      for (const id of step.expectedIds) {
        await expect(
          optionsPage.locator(`#hb-theme-swatch-grid [data-theme-id="${id}"]`),
        ).toBeVisible();
      }

      await optionsPage.locator(`#hb-theme-swatch-grid [data-theme-id="${step.pickId}"]`).click();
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

test("v2.0 Test 7: Settings Alignment & Zero White-Gap Regression Guard in architectural-light", async () => {
  const harness = await launchExtension();
  try {
    const optionsPage = await harness.context.newPage();
    const { pageErrors, consoleErrors } = trackPageErrors(optionsPage);

    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    // Switch Settings to architectural-light
    await optionsPage.locator('[data-studio-theme-choice="architectural-light"]').click();
    await expect(optionsPage.locator("html")).toHaveAttribute(
      "data-studio-theme",
      "architectural-light",
    );

    // 1. Verify EVERY .studio-theme-swatch has borderTopWidth === "2px" and ::after has position === "absolute" with exact centered geometry (top === left)
    const swatchMetrics = await optionsPage.evaluate(() => {
      const swatches = Array.from(document.querySelectorAll(".studio-theme-swatch"));
      return swatches.map((el, index) => {
        const cs = window.getComputedStyle(el);
        const after = window.getComputedStyle(el, "::after");
        return {
          index,
          borderTopWidth: cs.borderTopWidth,
          afterPosition: after.position,
          afterTop: after.top,
          afterLeft: after.left,
        };
      });
    });

    expect(swatchMetrics.length).toBeGreaterThanOrEqual(4);
    for (const swatch of swatchMetrics) {
      expect(swatch.borderTopWidth, `swatch[${swatch.index}] borderTopWidth`).toBe("2px");
      expect(swatch.afterPosition, `swatch[${swatch.index}] ::after position`).toBe("absolute");
      expect(swatch.afterTop, `swatch[${swatch.index}] ::after top resolved`).not.toBe("auto");
      expect(swatch.afterLeft, `swatch[${swatch.index}] ::after left resolved`).not.toBe("auto");
      expect(swatch.afterTop, `swatch[${swatch.index}] ::after centered top === left`).toBe(
        swatch.afterLeft,
      );
    }

    // 2. Assert .tab-indicator has boxShadow === "none" (no white gap inside the active Appearance button)
    const indicatorShadows = await optionsPage.evaluate(() => {
      const indicators = Array.from(document.querySelectorAll(".tab-indicator"));
      return indicators.map((el) => window.getComputedStyle(el).boxShadow);
    });
    expect(indicatorShadows.length).toBeGreaterThanOrEqual(1);
    for (const shadow of indicatorShadows) {
      expect(shadow).toBe("none");
    }

    // 3. Ensure theme chips are visible, select a preset so active check badge renders, and verify .theme-chip-check has even 18px x 18px dimensions
    await ensureLocatorVisibleAcrossTabs(optionsPage, '[data-theme-cat-filter="all"]');
    await optionsPage.locator('[data-theme-cat-filter="all"]').click();
    await optionsPage.locator('#hb-theme-swatch-grid [data-theme-id="winter-frost"]').click();
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).themePresetId)
      .toBe("winter-frost");

    await expect
      .poll(async () => {
        return optionsPage.evaluate(() => {
          const checks = Array.from(
            document.querySelectorAll("#hb-theme-swatch-grid .theme-chip-check"),
          );
          const all18Computed =
            checks.length >= 37 &&
            checks.every((el) => {
              const cs = window.getComputedStyle(el);
              return cs.width === "18px" && cs.height === "18px";
            });
          const active = checks.filter((el) => el.closest('[aria-checked="true"]') !== null);
          const activeRects = active.map((el) => {
            const rect = el.getBoundingClientRect();
            return { w: Math.round(rect.width), h: Math.round(rect.height) };
          });
          return { all18Computed, activeCount: active.length, activeRects };
        });
      })
      .toEqual({
        all18Computed: true,
        activeCount: 1,
        activeRects: [{ w: 18, h: 18 }],
      });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
  }
});

test("v2.0 Test 8: Theme Effects (Animated & Static) End-to-End Flow across Settings Live Preview, strict-CSP Content Script, and Popup", async () => {
  const { server, baseUrl } = await startStrictCspServer();
  const harness = await launchExtension();
  try {
    // Seed bookmarks so the live content-script Hover Bar renders cleanly
    await harness.sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      await chrome.bookmarks.create({
        parentId: "1",
        title: "Winter Bookmark",
        url: "https://example.com/",
      });
      const folder = await chrome.bookmarks.create({
        parentId: "1",
        title: "Arctic Folder",
      });
      await chrome.bookmarks.create({
        parentId: folder.id,
        title: "Glacier Docs",
        url: "https://example.org/",
      });
    });

    interface FxLayerState {
      id: string;
      primitive: string;
      animated: string;
      animationName: string;
      descendantAnimationNames: string[];
    }
    interface FxStageState {
      found: boolean;
      barOpen: boolean;
      sig: string | null;
      count: string | null;
      layers: FxLayerState[];
    }

    const inspectStageFnSource = `function() {
      const bar = this.querySelector(".hb-bar");
      const stage = this.querySelector(".hb-bar .hb-fx-stage") || this.querySelector(".hb-fx-stage");
      if (!stage) {
        return {
          found: false,
          barOpen: bar ? bar.dataset.open === "true" : false,
          sig: null,
          count: null,
          layers: [],
        };
      }
      const layers = Array.from(stage.querySelectorAll(".hb-fx-layer")).map((layer) => {
        const el = layer;
        const cs = window.getComputedStyle(el);
        const descendants = Array.from(el.querySelectorAll("*")).map(
          (child) => window.getComputedStyle(child).animationName,
        );
        return {
          id: el.dataset.fxId || "",
          primitive: el.dataset.fxPrimitive || "",
          animated: el.dataset.fxAnimated || "",
          animationName: cs.animationName,
          descendantAnimationNames: descendants,
        };
      });
      return {
        found: true,
        barOpen: bar ? bar.dataset.open === "true" : false,
        sig: stage.dataset.fxSig ?? null,
        count: stage.dataset.fxCount ?? null,
        layers,
      };
    }`;

    const readFxStageFromHost = async (
      page: Page,
      target: "preview" | "hoverbar",
    ): Promise<FxStageState> => {
      // First attempt light DOM / open Shadow DOM directly
      const direct = await page.evaluate((mode) => {
        const host =
          mode === "preview"
            ? document.querySelector(".preview-shadow-host")
            : document.querySelector("hoverbar-root");
        const root: ParentNode = host?.shadowRoot ?? document;
        const bar = root.querySelector(".hb-bar") as HTMLElement | null;
        const stage = (root.querySelector(".hb-bar .hb-fx-stage") ??
          root.querySelector(".hb-fx-stage")) as HTMLElement | null;
        if (!stage) return null;
        const layers = Array.from(stage.querySelectorAll(".hb-fx-layer")).map((node) => {
          const el = node as HTMLElement;
          const cs = window.getComputedStyle(el);
          const descendantAnimationNames = Array.from(el.querySelectorAll("*")).map(
            (child) => window.getComputedStyle(child).animationName,
          );
          return {
            id: el.dataset.fxId ?? "",
            primitive: el.dataset.fxPrimitive ?? "",
            animated: el.dataset.fxAnimated ?? "",
            animationName: cs.animationName,
            descendantAnimationNames,
          };
        });
        return {
          found: true,
          barOpen: bar ? bar.dataset.open === "true" : false,
          sig: stage.dataset.fxSig ?? null,
          count: stage.dataset.fxCount ?? null,
          layers,
        };
      }, target);
      if (direct) return direct;

      // Fallback to CDP shadow-root piercing for closed Shadow DOM hosts
      const cdp = await harness.context.newCDPSession(page);
      try {
        const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
        type CdpNode = {
          nodeName?: string;
          attributes?: string[];
          backendNodeId?: number;
          children?: CdpNode[];
          shadowRoots?: CdpNode[];
        };
        const hasClass = (node: CdpNode, cls: string): boolean => {
          const attrs = node.attributes ?? [];
          for (let i = 0; i < attrs.length; i += 2) {
            if (attrs[i] === "class" && (attrs[i + 1] ?? "").split(/\s+/).includes(cls)) {
              return true;
            }
          }
          return false;
        };
        let shadowBackendId = 0;
        const walk = (n: CdpNode) => {
          if (shadowBackendId) return;
          const isMatch =
            target === "hoverbar"
              ? n.nodeName === "HOVERBAR-ROOT"
              : hasClass(n, "preview-shadow-host");
          if (isMatch && n.shadowRoots?.[0]?.backendNodeId) {
            shadowBackendId = n.shadowRoots[0].backendNodeId;
            return;
          }
          for (const c of n.children ?? []) walk(c);
          for (const sr of n.shadowRoots ?? []) walk(sr);
        };
        walk(doc.root as CdpNode);
        if (!shadowBackendId) {
          return { found: false, barOpen: false, sig: null, count: null, layers: [] };
        }
        const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: shadowBackendId });
        const evalRes = await cdp.send("Runtime.callFunctionOn", {
          objectId: resolved.object.objectId,
          returnByValue: true,
          functionDeclaration: inspectStageFnSource,
        });
        return evalRes.result.value as FxStageState;
      } finally {
        await cdp.detach();
      }
    };

    const optionsPage = await harness.context.newPage();
    const optionsLog = trackPageErrors(optionsPage);
    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    // 1. Select Winter Frost in Settings
    await ensureLocatorVisibleAcrossTabs(optionsPage, '[data-theme-cat-filter="seasons"]');
    await optionsPage.locator('[data-theme-cat-filter="seasons"]').click();
    await optionsPage.locator('#hb-theme-swatch-grid [data-theme-id="winter-frost"]').click();
    await expect
      .poll(async () => {
        const s = await getSettingsFromExtPage(optionsPage);
        return { mode: s.themeSurfaceMode, preset: s.themePresetId };
      })
      .toEqual({ mode: "preset", preset: "winter-frost" });

    // 2. Verify #hb-theme-effects-block displays all 5 Winter effects
    const effectsBlock = optionsPage.locator("#hb-theme-effects-block");
    await expect(effectsBlock).toBeVisible();
    const winterEffectNames = [
      "Snowflakes",
      "Frosted Rim",
      "Arctic Aurora",
      "Ice Crystal Glint",
      "Powder Mist",
    ] as const;
    for (const label of winterEffectNames) {
      await expect(effectsBlock).toContainText(label);
    }

    // 3. Enable Arctic Aurora ("winter-aurora") via its card toggle control
    const clickEffectEnableControl = async (
      page: Page,
      effectId: string,
      effectName: string,
      siblingName: string,
    ): Promise<void> => {
      const directToggle = page
        .locator(
          `#hb-theme-effects-block [data-fx-toggle="${effectId}"], #hb-theme-effects-block input[type="checkbox"][data-fx-id="${effectId}"], #hb-theme-effects-block input[type="checkbox"][value="${effectId}"]`,
        )
        .first();
      if ((await directToggle.count()) > 0) {
        if (await directToggle.isVisible()) {
          await directToggle.click();
          return;
        }
      }
      const clicked = await page.evaluate(
        ({ id, name, sibling }) => {
          const block = document.querySelector("#hb-theme-effects-block");
          if (!block) return false;
          let card: Element | null = block.querySelector(
            `[data-fx-card="${id}"], [data-fx-id="${id}"], [data-effect-id="${id}"]`,
          );
          const isMotionOnlyControl = (el: Element): boolean =>
            el.tagName === "BUTTON" &&
            (el.hasAttribute("data-fx-motion") ||
              el.hasAttribute("data-fx-static") ||
              el.hasAttribute("data-fx-static-toggle") ||
              /^(static|animated)$/i.test((el.textContent ?? "").trim()));
          if (!card || card.tagName === "INPUT" || isMotionOnlyControl(card)) {
            const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
            let matchEl: Element | null = null;
            while (walker.nextNode()) {
              if ((walker.currentNode.textContent ?? "").trim() === name) {
                matchEl = walker.currentNode.parentElement;
                break;
              }
            }
            let cur: Element | null = matchEl;
            while (cur && cur !== block) {
              const parent: Element | null = cur.parentElement;
              if (!parent || parent === block) break;
              if ((parent.textContent ?? "").includes(sibling)) break;
              cur = parent;
            }
            card = cur;
          }
          if (!card) return false;
          const checkbox = card.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
          if (checkbox) {
            checkbox.click();
            return true;
          }
          const switchBtn = card.querySelector('[role="switch"]') as HTMLElement | null;
          if (switchBtn) {
            switchBtn.click();
            return true;
          }
          const nonMotionBtn = Array.from(card.querySelectorAll("button")).find((btn) => {
            const txt = (btn.textContent ?? "").trim();
            return (
              !btn.hasAttribute("data-fx-motion") &&
              !btn.hasAttribute("data-fx-static") &&
              !btn.hasAttribute("data-fx-static-toggle") &&
              !/^(static|animated)$/i.test(txt)
            );
          });
          if (nonMotionBtn) {
            nonMotionBtn.click();
            return true;
          }
          (card as HTMLElement).click();
          return true;
        },
        { id: effectId, name: effectName, sibling: siblingName },
      );
      expect(clicked).toBe(true);
    };

    await clickEffectEnableControl(optionsPage, "winter-aurora", "Arctic Aurora", "Snowflakes");
    await expect
      .poll(async () => {
        const s = await getSettingsFromExtPage(optionsPage);
        return s.themeEffectsByTheme["winter-frost"] ?? [];
      })
      .toEqual(expect.arrayContaining(["winter-snowflakes", "winter-frost", "winter-aurora"]));

    // 4. Switch global motion to Static ([data-fx-global-motion="static"]) and verify Live Preview layers are static with animationName === "none"
    const globalStaticBtn = optionsPage.locator('[data-fx-global-motion="static"]');
    await expect(globalStaticBtn).toBeVisible();
    await globalStaticBtn.click();
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).themeEffectsAnimated)
      .toBe(false);

    await expect
      .poll(async () => {
        const stage = await readFxStageFromHost(optionsPage, "preview");
        return {
          found: stage.found,
          ids: stage.layers.map((l) => l.id).sort(),
          allStatic: stage.layers.length === 3 && stage.layers.every((l) => l.animated === "false"),
          allNoAnim:
            stage.layers.length === 3 &&
            stage.layers.every(
              (l) =>
                l.animationName === "none" &&
                l.descendantAnimationNames.every((name) => name === "none"),
            ),
        };
      })
      .toEqual({
        found: true,
        ids: ["winter-aurora", "winter-frost", "winter-snowflakes"],
        allStatic: true,
        allNoAnim: true,
      });

    // 5. Switch back to Animated and click per-effect Static button on winter-frost
    const globalAnimatedBtn = optionsPage.locator('[data-fx-global-motion="animated"]');
    await expect(globalAnimatedBtn).toBeVisible();
    await globalAnimatedBtn.click();
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).themeEffectsAnimated)
      .toBe(true);

    await expect
      .poll(async () => {
        const stage = await readFxStageFromHost(optionsPage, "preview");
        return stage.layers.length === 3 && stage.layers.every((l) => l.animated === "true");
      })
      .toBe(true);

    const clickPerEffectStatic = async (
      page: Page,
      effectId: string,
      effectName: string,
      siblingName: string,
    ): Promise<void> => {
      const directStatic = page
        .locator(
          [
            `#hb-theme-effects-block [data-fx-static-toggle="${effectId}"]`,
            `#hb-theme-effects-block [data-fx-effect-motion="${effectId}"]`,
            `#hb-theme-effects-block [data-fx-motion-toggle="${effectId}"]`,
            `#hb-theme-effects-block [data-fx-static="${effectId}"]`,
            `#hb-theme-effects-block [data-fx-item-motion="${effectId}"][data-mode="static"]`,
            `#hb-theme-effects-block [data-fx-id="${effectId}"] [data-fx-motion="static"]`,
            `#hb-theme-effects-block [data-fx-id="${effectId}"] [data-fx-mode="static"]`,
            `#hb-theme-effects-block [data-fx-id="${effectId}"] [data-mode="static"]`,
          ].join(", "),
        )
        .first();
      if ((await directStatic.count()) > 0 && (await directStatic.isVisible())) {
        await directStatic.click();
        return;
      }
      const clicked = await page.evaluate(
        ({ id, name, sibling }) => {
          const block = document.querySelector("#hb-theme-effects-block");
          if (!block) return false;
          let card: Element | null = block.querySelector(
            `[data-fx-card="${id}"], [data-fx-id="${id}"], [data-effect-id="${id}"]`,
          );
          if (!card || card.tagName === "INPUT" || card.tagName === "BUTTON") {
            const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
            let matchEl: Element | null = null;
            while (walker.nextNode()) {
              if ((walker.currentNode.textContent ?? "").trim() === name) {
                matchEl = walker.currentNode.parentElement;
                break;
              }
            }
            let cur: Element | null = matchEl;
            while (cur && cur !== block) {
              const parent: Element | null = cur.parentElement;
              if (!parent || parent === block) break;
              if ((parent.textContent ?? "").includes(sibling)) break;
              cur = parent;
            }
            card = cur;
          }
          if (!card) return false;
          const buttons = Array.from(card.querySelectorAll("button"));
          const exactStatic = buttons.find((b) => /^static$/i.test((b.textContent ?? "").trim()));
          if (exactStatic) {
            exactStatic.click();
            return true;
          }
          const motionBtn = buttons.find((b) => {
            const meta = [
              b.textContent ?? "",
              b.getAttribute("aria-label") ?? "",
              b.getAttribute("title") ?? "",
            ].join(" ");
            return (
              b.hasAttribute("data-fx-static") ||
              b.hasAttribute("data-fx-static-toggle") ||
              b.hasAttribute("data-fx-motion") ||
              b.hasAttribute("data-fx-motion-toggle") ||
              /static|animated|motion|pause|freeze/i.test(meta)
            );
          });
          if (motionBtn) {
            motionBtn.click();
            return true;
          }
          return false;
        },
        { id: effectId, name: effectName, sibling: siblingName },
      );
      expect(clicked).toBe(true);
    };

    await clickPerEffectStatic(optionsPage, "winter-frost", "Frosted Rim", "Snowflakes");

    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).themeEffectsStaticIds)
      .toContain("winter-frost");
    expect((await getSettingsFromExtPage(optionsPage)).themeEffectsStaticIds).not.toContain(
      "winter-snowflakes",
    );

    // Verify Live Preview simultaneously shows winter-snowflakes animated ("true") and winter-frost static ("false")
    await expect
      .poll(async () => {
        const stage = await readFxStageFromHost(optionsPage, "preview");
        const byId = Object.fromEntries(stage.layers.map((l) => [l.id, l.animated]));
        const frost = stage.layers.find((l) => l.id === "winter-frost");
        return {
          snowflakes: byId["winter-snowflakes"],
          frost: byId["winter-frost"],
          aurora: byId["winter-aurora"],
          frostAnimNone:
            frost?.animationName === "none" &&
            frost.descendantAnimationNames.every((n) => n === "none"),
        };
      })
      .toEqual({
        snowflakes: "true",
        frost: "false",
        aurora: "true",
        frostAnimNone: true,
      });

    // 6. Verify persistence in live web page content-script .hb-bar .hb-fx-stage on strict-CSP host
    const page = await harness.context.newPage();
    const webLog = trackPageErrors(page);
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

    await expect
      .poll(async () => {
        const stage = await readFxStageFromHost(page, "hoverbar");
        const byId = Object.fromEntries(stage.layers.map((l) => [l.id, l.animated]));
        const frost = stage.layers.find((l) => l.id === "winter-frost");
        return {
          found: stage.found,
          barOpen: stage.barOpen,
          snowflakes: byId["winter-snowflakes"],
          frost: byId["winter-frost"],
          aurora: byId["winter-aurora"],
          frostAnimNone:
            frost?.animationName === "none" &&
            frost.descendantAnimationNames.every((n) => n === "none"),
        };
      })
      .toEqual({
        found: true,
        barOpen: true,
        snowflakes: "true",
        frost: "false",
        aurora: "true",
        frostAnimNone: true,
      });

    // 7. Open Popup and verify #hb-pop-effects-mode switches cleanly between Animated, Static, and Off
    const popupPage = await harness.context.newPage();
    const popupLog = trackPageErrors(popupPage);
    await popupPage.goto(`chrome-extension://${harness.extId}/popup.html`, {
      waitUntil: "networkidle",
    });

    const popEffectsMode = popupPage.locator("#hb-pop-effects-mode");
    const drawerToggle = popupPage.locator('[aria-controls="hb-pop-style-drawer"]').first();
    if (
      (await drawerToggle.count()) > 0 &&
      (await drawerToggle.getAttribute("aria-expanded")) !== "true"
    ) {
      await drawerToggle.click();
    }
    await expect(popEffectsMode).toBeVisible();

    const selectPopupEffectsMode = async (mode: "animated" | "static" | "off"): Promise<void> => {
      const tagName = await popEffectsMode.evaluate((el) => el.tagName);
      if (tagName === "SELECT") {
        await popEffectsMode.selectOption(mode);
        return;
      }
      const modeButtons = popEffectsMode.locator("button");
      if ((await modeButtons.count()) >= 3) {
        const byAttr = popEffectsMode
          .locator(
            `button[data-pop-fx-mode="${mode}"], button[data-pop-effects-mode="${mode}"], button[data-effects-mode="${mode}"], button[data-mode="${mode}"], button[data-value="${mode}"]`,
          )
          .first();
        if ((await byAttr.count()) > 0) {
          await byAttr.click();
          return;
        }
        await popEffectsMode
          .getByRole("button", { name: new RegExp(`^${mode}$`, "i") })
          .first()
          .click();
        return;
      }
      // Fallback for single cycling button
      const targetMatch = (s: Settings) =>
        mode === "off"
          ? !s.themeEffectsEnabled
          : s.themeEffectsEnabled && s.themeEffectsAnimated === (mode === "animated");
      for (let i = 0; i < 3; i++) {
        if (targetMatch(await getSettingsFromExtPage(popupPage))) return;
        await popEffectsMode.click();
        await popupPage.waitForTimeout(80);
      }
    };

    // Switch Popup -> Static
    await selectPopupEffectsMode("static");
    await expect
      .poll(async () => {
        const s = await getSettingsFromExtPage(popupPage);
        return { enabled: s.themeEffectsEnabled, animated: s.themeEffectsAnimated };
      })
      .toEqual({ enabled: true, animated: false });
    await expect
      .poll(async () => {
        const stage = await readFxStageFromHost(page, "hoverbar");
        return stage.layers.length === 3 && stage.layers.every((l) => l.animated === "false");
      })
      .toBe(true);

    // Switch Popup -> Off
    await selectPopupEffectsMode("off");
    await expect
      .poll(async () => (await getSettingsFromExtPage(popupPage)).themeEffectsEnabled)
      .toBe(false);
    await expect
      .poll(async () => {
        const stage = await readFxStageFromHost(page, "hoverbar");
        return { count: stage.layers.length, sig: stage.sig };
      })
      .toEqual({ count: 0, sig: "none" });

    // Switch Popup -> Animated (per-effect static winter-frost remains static while snowflakes & aurora animate)
    await selectPopupEffectsMode("animated");
    await expect
      .poll(async () => {
        const s = await getSettingsFromExtPage(popupPage);
        return { enabled: s.themeEffectsEnabled, animated: s.themeEffectsAnimated };
      })
      .toEqual({ enabled: true, animated: true });
    await expect
      .poll(async () => {
        const stage = await readFxStageFromHost(page, "hoverbar");
        const byId = Object.fromEntries(stage.layers.map((l) => [l.id, l.animated]));
        return {
          snowflakes: byId["winter-snowflakes"],
          frost: byId["winter-frost"],
          aurora: byId["winter-aurora"],
        };
      })
      .toEqual({
        snowflakes: "true",
        frost: "false",
        aurora: "true",
      });

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(webLog.pageErrors).toEqual([]);
    expect(webLog.consoleErrors).toEqual([]);
    expect(optionsLog.pageErrors).toEqual([]);
    expect(optionsLog.consoleErrors).toEqual([]);
    expect(popupLog.pageErrors).toEqual([]);
    expect(popupLog.consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
    server.close();
  }
});

test("Brushed Metals (20): Settings filter, Top 5 Jury ordering, procedural swatch canvases, Live Preview & strict-CSP Shadow DOM bar", async () => {
  const { server, baseUrl } = await startStrictCspServer();
  const harness = await launchExtension();
  try {
    // Seed bookmarks so the live strict-CSP Hover Bar renders at full width
    await harness.sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      await chrome.bookmarks.create({
        parentId: "1",
        title: "Titanium Spec",
        url: "https://example.com/titanium",
      });
      const folder = await chrome.bookmarks.create({
        parentId: "1",
        title: "Metals Folder",
      });
      await chrome.bookmarks.create({
        parentId: folder.id,
        title: "Horology Dial",
        url: "https://example.org/dial",
      });
    });

    interface MetalCanvasSnapshot {
      found: boolean;
      barOpen: boolean;
      hidden: boolean;
      width: number;
      height: number;
      metalFinish: string | null;
      luminanceVariance: number;
      distinctRgbCount: number;
      minAlpha: number;
      maxAlpha: number;
      meanLuminance: number;
    }

    const inspectMetalCanvasFnSource = `function() {
      const bar = this.querySelector(".hb-bar");
      const canvas = this.querySelector("canvas.hb-metal-canvas");
      const barOpen = bar ? bar.dataset.open === "true" : false;
      if (!canvas) {
        return {
          found: false,
          barOpen,
          hidden: true,
          width: 0,
          height: 0,
          metalFinish: null,
          luminanceVariance: 0,
          distinctRgbCount: 0,
          minAlpha: 0,
          maxAlpha: 0,
          meanLuminance: 0,
        };
      }
      const w = canvas.width;
      const h = canvas.height;
      let luminanceVariance = 0;
      let distinctRgbCount = 0;
      let minAlpha = 0;
      let maxAlpha = 0;
      let meanLuminance = 0;
      if (w > 0 && h > 0) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const data = ctx.getImageData(0, 0, w, h).data;
          const stepY = Math.max(1, Math.floor(h / 24));
          const stepX = Math.max(1, Math.floor(w / 120));
          let count = 0;
          let sumL = 0;
          let sumL2 = 0;
          minAlpha = 255;
          maxAlpha = 0;
          const rgbSet = new Set();
          for (let y = 0; y < h; y += stepY) {
            const row = y * w;
            for (let x = 0; x < w; x += stepX) {
              const idx = (row + x) * 4;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              const a = data[idx + 3];
              const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
              sumL += lum;
              sumL2 += lum * lum;
              if (a < minAlpha) minAlpha = a;
              if (a > maxAlpha) maxAlpha = a;
              rgbSet.add((r << 16) | (g << 8) | b);
              count++;
            }
          }
          if (count > 0) {
            meanLuminance = sumL / count;
            luminanceVariance = sumL2 / count - meanLuminance * meanLuminance;
            distinctRgbCount = rgbSet.size;
          }
        }
      }
      return {
        found: true,
        barOpen,
        hidden: Boolean(canvas.hidden),
        width: w,
        height: h,
        metalFinish: canvas.dataset.metalFinish ?? null,
        luminanceVariance,
        distinctRgbCount,
        minAlpha,
        maxAlpha,
        meanLuminance,
      };
    }`;

    const readMetalCanvasFromHost = async (
      page: Page,
      target: "preview" | "hoverbar",
    ): Promise<MetalCanvasSnapshot> => {
      // Attempt direct open Shadow DOM inspection first (Settings Live Preview)
      const direct = await page.evaluate((mode) => {
        const host =
          mode === "preview"
            ? document.querySelector(".preview-shadow-host")
            : document.querySelector("hoverbar-root");
        const sr = host?.shadowRoot;
        if (!sr) return null;
        const bar = sr.querySelector(".hb-bar") as HTMLElement | null;
        const canvas = sr.querySelector("canvas.hb-metal-canvas") as HTMLCanvasElement | null;
        const barOpen = bar ? bar.dataset.open === "true" : false;
        if (!canvas) {
          return {
            found: false,
            barOpen,
            hidden: true,
            width: 0,
            height: 0,
            metalFinish: null,
            luminanceVariance: 0,
            distinctRgbCount: 0,
            minAlpha: 0,
            maxAlpha: 0,
            meanLuminance: 0,
          };
        }
        const w = canvas.width;
        const h = canvas.height;
        let luminanceVariance = 0;
        let distinctRgbCount = 0;
        let minAlpha = 0;
        let maxAlpha = 0;
        let meanLuminance = 0;
        if (w > 0 && h > 0) {
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const data = ctx.getImageData(0, 0, w, h).data;
            const stepY = Math.max(1, Math.floor(h / 24));
            const stepX = Math.max(1, Math.floor(w / 120));
            let count = 0;
            let sumL = 0;
            let sumL2 = 0;
            minAlpha = 255;
            maxAlpha = 0;
            const rgbSet = new Set<number>();
            for (let y = 0; y < h; y += stepY) {
              const row = y * w;
              for (let x = 0; x < w; x += stepX) {
                const idx = (row + x) * 4;
                const r = data[idx] ?? 0;
                const g = data[idx + 1] ?? 0;
                const b = data[idx + 2] ?? 0;
                const a = data[idx + 3] ?? 0;
                const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                sumL += lum;
                sumL2 += lum * lum;
                if (a < minAlpha) minAlpha = a;
                if (a > maxAlpha) maxAlpha = a;
                rgbSet.add((r << 16) | (g << 8) | b);
                count++;
              }
            }
            if (count > 0) {
              meanLuminance = sumL / count;
              luminanceVariance = sumL2 / count - meanLuminance * meanLuminance;
              distinctRgbCount = rgbSet.size;
            }
          }
        }
        return {
          found: true,
          barOpen,
          hidden: Boolean(canvas.hidden),
          width: w,
          height: h,
          metalFinish: canvas.dataset.metalFinish ?? null,
          luminanceVariance,
          distinctRgbCount,
          minAlpha,
          maxAlpha,
          meanLuminance,
        };
      }, target);
      if (direct) return direct;

      // Fallback to CDP shadow-root piercing for closed Shadow DOM (hoverbar-root)
      const cdp = await harness.context.newCDPSession(page);
      try {
        const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
        type CdpNode = {
          nodeName?: string;
          attributes?: string[];
          backendNodeId?: number;
          children?: CdpNode[];
          shadowRoots?: CdpNode[];
        };
        const hasClass = (node: CdpNode, cls: string): boolean => {
          const attrs = node.attributes ?? [];
          for (let i = 0; i < attrs.length; i += 2) {
            if (attrs[i] === "class" && (attrs[i + 1] ?? "").split(/\s+/).includes(cls)) {
              return true;
            }
          }
          return false;
        };
        let shadowBackendId = 0;
        const walk = (n: CdpNode) => {
          if (shadowBackendId) return;
          const isMatch =
            target === "hoverbar"
              ? n.nodeName === "HOVERBAR-ROOT"
              : hasClass(n, "preview-shadow-host");
          if (isMatch && n.shadowRoots?.[0]?.backendNodeId) {
            shadowBackendId = n.shadowRoots[0].backendNodeId;
            return;
          }
          for (const c of n.children ?? []) walk(c);
          for (const sr of n.shadowRoots ?? []) walk(sr);
        };
        walk(doc.root as CdpNode);
        if (!shadowBackendId) {
          return {
            found: false,
            barOpen: false,
            hidden: true,
            width: 0,
            height: 0,
            metalFinish: null,
            luminanceVariance: 0,
            distinctRgbCount: 0,
            minAlpha: 0,
            maxAlpha: 0,
            meanLuminance: 0,
          };
        }
        const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: shadowBackendId });
        const evalRes = await cdp.send("Runtime.callFunctionOn", {
          objectId: resolved.object.objectId,
          returnByValue: true,
          functionDeclaration: inspectMetalCanvasFnSource,
        });
        return evalRes.result.value as MetalCanvasSnapshot;
      } finally {
        await cdp.detach();
      }
    };

    const optionsPage = await harness.context.newPage();
    const optionsLog = trackPageErrors(optionsPage);
    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    // 1. Click "metals" filter and verify all 20 brushed-metal chips & procedural swatch canvases
    await ensureLocatorVisibleAcrossTabs(optionsPage, '[data-theme-cat-filter="metals"]');
    await optionsPage.locator('[data-theme-cat-filter="metals"]').click();

    const visibleMetalChips = optionsPage.locator("#hb-theme-swatch-grid [data-theme-id]:visible");
    await expect(visibleMetalChips).toHaveCount(20);

    await expect
      .poll(async () => {
        return optionsPage.evaluate(() => {
          const chips = Array.from(
            document.querySelectorAll<HTMLElement>("#hb-theme-swatch-grid [data-theme-id]"),
          ).filter((el) => {
            const cs = window.getComputedStyle(el);
            return (
              !el.hidden &&
              cs.display !== "none" &&
              cs.visibility !== "hidden" &&
              el.getClientRects().length > 0
            );
          });
          let allHaveMetalFinish = chips.length === 20;
          let allCanvasesPainted = chips.length === 20;
          for (const chip of chips) {
            const themeId = chip.dataset.themeId ?? "";
            const metalFinish = chip.getAttribute("data-metal-finish") ?? "";
            if (!metalFinish || metalFinish !== themeId) {
              allHaveMetalFinish = false;
            }
            const canvas = chip.querySelector<HTMLCanvasElement>("canvas.theme-chip-metal-canvas");
            if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
              chip.scrollIntoView({ block: "nearest" });
              allCanvasesPainted = false;
            }
          }
          return { count: chips.length, allHaveMetalFinish, allCanvasesPainted };
        });
      })
      .toEqual({ count: 20, allHaveMetalFinish: true, allCanvasesPainted: true });

    // 2. Verify Top 5 Jury ordering, data-jury-rank="1".."5", and visible .theme-chip-jury-badge
    const expectedTop5Ids = [
      "natural-titanium",
      "sunburst-slate",
      "dark-ruthenium",
      "aged-bronze",
      "daylight-brushed-metal",
    ] as const;

    const top5DomOrder = await optionsPage.evaluate(() => {
      const chips = Array.from(
        document.querySelectorAll<HTMLElement>("#hb-theme-swatch-grid [data-theme-id]"),
      ).filter((el) => {
        const cs = window.getComputedStyle(el);
        return (
          !el.hidden &&
          cs.display !== "none" &&
          cs.visibility !== "hidden" &&
          el.getClientRects().length > 0
        );
      });
      return chips.slice(0, 5).map((el) => ({
        themeId: el.dataset.themeId ?? "",
        juryRank: el.getAttribute("data-jury-rank") ?? "",
      }));
    });
    expect(top5DomOrder).toEqual(
      expectedTop5Ids.map((themeId, idx) => ({ themeId, juryRank: String(idx + 1) })),
    );

    for (let i = 0; i < expectedTop5Ids.length; i++) {
      const chip = visibleMetalChips.nth(i);
      await expect(chip).toHaveAttribute("data-theme-id", expectedTop5Ids[i] ?? "");
      await expect(chip).toHaveAttribute("data-jury-rank", String(i + 1));
      await expect(chip.locator(".theme-chip-jury-badge")).toBeVisible();
    }

    // 3. Click natural-titanium & sunburst-slate and verify live non-empty .hb-metal-canvas in Settings Live Preview Shadow DOM
    await optionsPage.locator('#hb-theme-swatch-grid [data-theme-id="natural-titanium"]').click();
    await expect
      .poll(async () => {
        const s = await getSettingsFromExtPage(optionsPage);
        return {
          mode: s.themeSurfaceMode,
          preset: s.themePresetId,
          texture: s.surfaceTexture,
        };
      })
      .toEqual({
        mode: "preset",
        preset: "natural-titanium",
        texture: "brushed-metal",
      });

    await expect
      .poll(async () => {
        const snap = await readMetalCanvasFromHost(optionsPage, "preview");
        return {
          found: snap.found,
          hidden: snap.hidden,
          metalFinish: snap.metalFinish,
          hasSize: snap.width > 0 && snap.height > 0,
          nonUniform: snap.luminanceVariance > 0 && snap.distinctRgbCount > 5,
          opaque: snap.minAlpha === 255 && snap.maxAlpha === 255,
        };
      })
      .toEqual({
        found: true,
        hidden: false,
        metalFinish: "natural-titanium",
        hasSize: true,
        nonUniform: true,
        opaque: true,
      });
    const natTiPreview = await readMetalCanvasFromHost(optionsPage, "preview");

    await optionsPage.locator('#hb-theme-swatch-grid [data-theme-id="sunburst-slate"]').click();
    await expect
      .poll(async () => {
        const s = await getSettingsFromExtPage(optionsPage);
        return {
          mode: s.themeSurfaceMode,
          preset: s.themePresetId,
          texture: s.surfaceTexture,
        };
      })
      .toEqual({
        mode: "preset",
        preset: "sunburst-slate",
        texture: "brushed-metal",
      });

    await expect
      .poll(async () => {
        const snap = await readMetalCanvasFromHost(optionsPage, "preview");
        return {
          found: snap.found,
          hidden: snap.hidden,
          metalFinish: snap.metalFinish,
          hasSize: snap.width > 0 && snap.height > 0,
          nonUniform: snap.luminanceVariance > 0 && snap.distinctRgbCount > 5,
          opaque: snap.minAlpha === 255 && snap.maxAlpha === 255,
        };
      })
      .toEqual({
        found: true,
        hidden: false,
        metalFinish: "sunburst-slate",
        hasSize: true,
        nonUniform: true,
        opaque: true,
      });
    const sunburstPreview = await readMetalCanvasFromHost(optionsPage, "preview");
    expect(natTiPreview.meanLuminance).toBeGreaterThan(sunburstPreview.meanLuminance);

    // 4. Open strict-CSP page and verify closed Shadow DOM .hb-metal-canvas in native, glass, and high-contrast modes
    const page = await harness.context.newPage();
    const webLog = trackPageErrors(page);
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

    // Closed Shadow DOM invariant must hold
    const isShadowClosed = await page.evaluate(() => {
      const host = document.querySelector("hoverbar-root");
      return Boolean(host) && host?.shadowRoot === null;
    });
    expect(isShadowClosed).toBe(true);

    // Native sunburst-slate rendered onto .hb-metal-canvas with non-uniform RGB pixels
    await expect
      .poll(async () => {
        const snap = await readMetalCanvasFromHost(page, "hoverbar");
        return {
          barOpen: snap.barOpen,
          found: snap.found,
          hidden: snap.hidden,
          metalFinish: snap.metalFinish,
          hasSize: snap.width > 0 && snap.height > 0,
          nonUniform: snap.luminanceVariance > 0 && snap.distinctRgbCount > 5,
          opaque: snap.minAlpha === 255 && snap.maxAlpha === 255,
        };
      })
      .toEqual({
        barOpen: true,
        found: true,
        hidden: false,
        metalFinish: "sunburst-slate",
        hasSize: true,
        nonUniform: true,
        opaque: true,
      });

    // Switch to visualStyle: "glass" -> translucent pixels (alpha < 255)
    const glassRes = await optionsPage.evaluate(async () => {
      return (await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { visualStyle: "glass" },
      })) as { ok: boolean };
    });
    expect(glassRes.ok).toBe(true);

    await expect
      .poll(async () => {
        const snap = await readMetalCanvasFromHost(page, "hoverbar");
        return {
          barOpen: snap.barOpen,
          found: snap.found,
          hidden: snap.hidden,
          metalFinish: snap.metalFinish,
          hasSize: snap.width > 0 && snap.height > 0,
          nonUniform: snap.luminanceVariance > 0 && snap.distinctRgbCount > 5,
          translucent: snap.minAlpha > 0 && snap.maxAlpha < 255,
        };
      })
      .toEqual({
        barOpen: true,
        found: true,
        hidden: false,
        metalFinish: "sunburst-slate",
        hasSize: true,
        nonUniform: true,
        translucent: true,
      });

    // Switch to visualStyle: "high-contrast" -> hides & clears .hb-metal-canvas (hidden === true, width === 0)
    const hcRes = await optionsPage.evaluate(async () => {
      return (await chrome.runtime.sendMessage({
        type: "UPDATE_SETTINGS",
        patch: { visualStyle: "high-contrast" },
      })) as { ok: boolean };
    });
    expect(hcRes.ok).toBe(true);

    await expect
      .poll(async () => {
        const snap = await readMetalCanvasFromHost(page, "hoverbar");
        return {
          barOpen: snap.barOpen,
          found: snap.found,
          hidden: snap.hidden,
          width: snap.width,
          height: snap.height,
          metalFinish: snap.metalFinish,
        };
      })
      .toEqual({
        barOpen: true,
        found: true,
        hidden: true,
        width: 0,
        height: 0,
        metalFinish: null,
      });

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(webLog.pageErrors).toEqual([]);
    expect(webLog.consoleErrors).toEqual([]);
    expect(optionsLog.pageErrors).toEqual([]);
    expect(optionsLog.consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
    server.close();
  }
});

test("All 17 Themes PBR Upgrade (51 Editions): Top 3 Jury Picker, Families vs All Editions view, Legacy Themes toggle & strict-CSP Shadow DOM", async () => {
  const { server, baseUrl } = await startStrictCspServer();
  const harness = await launchExtension();
  try {
    // Seed bookmarks so the strict-CSP Hover Bar renders at full width
    await harness.sw.evaluate(async () => {
      const existing = await chrome.bookmarks.getChildren("1");
      for (const node of existing) {
        await chrome.bookmarks.removeTree(node.id);
      }
      await chrome.bookmarks.create({
        parentId: "1",
        title: "Celadon Glaze Spec",
        url: "https://example.com/celadon",
      });
      const folder = await chrome.bookmarks.create({
        parentId: "1",
        title: "PBR Atelier",
      });
      await chrome.bookmarks.create({
        parentId: folder.id,
        title: "Obsidian Ceramic",
        url: "https://example.org/ceramic",
      });
    });

    interface SurfaceCanvasSnapshot {
      found: boolean;
      barOpen: boolean;
      barWidth: number;
      barHeight: number;
      texture: string | null;
      hidden: boolean;
      width: number;
      height: number;
      surfaceFinish: string | null;
      metalFinish: string | null;
      luminanceVariance: number;
      distinctRgbCount: number;
      minAlpha: number;
      maxAlpha: number;
    }

    const inspectSurfaceCanvasFnSource = `function() {
      const root = this.querySelector(".hb-root");
      const bar = this.querySelector(".hb-bar");
      const barRect = bar ? bar.getBoundingClientRect() : null;
      const canvas = this.querySelector("canvas.hb-metal-canvas");
      const barOpen = bar ? bar.dataset.open === "true" : false;
      const barWidth = barRect ? Math.round(barRect.width) : 0;
      const barHeight = barRect ? Math.round(barRect.height) : 0;
      const texture = root?.dataset.texture ?? null;
      if (!canvas) {
        return {
          found: false,
          barOpen,
          barWidth,
          barHeight,
          texture,
          hidden: true,
          width: 0,
          height: 0,
          surfaceFinish: null,
          metalFinish: null,
          luminanceVariance: 0,
          distinctRgbCount: 0,
          minAlpha: 0,
          maxAlpha: 0,
        };
      }
      const w = canvas.width;
      const h = canvas.height;
      let luminanceVariance = 0;
      let distinctRgbCount = 0;
      let minAlpha = 0;
      let maxAlpha = 0;
      if (w > 0 && h > 0) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const data = ctx.getImageData(0, 0, w, h).data;
          const stepY = Math.max(1, Math.floor(h / 24));
          const stepX = Math.max(1, Math.floor(w / 120));
          let count = 0;
          let sumL = 0;
          let sumL2 = 0;
          minAlpha = 255;
          maxAlpha = 0;
          const rgbSet = new Set();
          for (let y = 0; y < h; y += stepY) {
            const row = y * w;
            for (let x = 0; x < w; x += stepX) {
              const idx = (row + x) * 4;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              const a = data[idx + 3];
              const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
              sumL += lum;
              sumL2 += lum * lum;
              if (a < minAlpha) minAlpha = a;
              if (a > maxAlpha) maxAlpha = a;
              rgbSet.add((r << 16) | (g << 8) | b);
              count++;
            }
          }
          if (count > 0) {
            const meanL = sumL / count;
            luminanceVariance = sumL2 / count - meanL * meanL;
            distinctRgbCount = rgbSet.size;
          }
        }
      }
      return {
        found: true,
        barOpen,
        barWidth,
        barHeight,
        texture,
        hidden: Boolean(canvas.hidden),
        width: w,
        height: h,
        surfaceFinish: canvas.dataset.surfaceFinish ?? null,
        metalFinish: canvas.dataset.metalFinish ?? null,
        luminanceVariance,
        distinctRgbCount,
        minAlpha,
        maxAlpha,
      };
    }`;

    const readSurfaceCanvasFromHost = async (
      page: Page,
      target: "preview" | "hoverbar",
    ): Promise<SurfaceCanvasSnapshot> => {
      const direct = await page.evaluate((mode) => {
        const host =
          mode === "preview"
            ? document.querySelector(".preview-shadow-host")
            : document.querySelector("hoverbar-root");
        const sr = host?.shadowRoot;
        if (!sr) return null;
        const root = sr.querySelector(".hb-root") as HTMLElement | null;
        const bar = sr.querySelector(".hb-bar") as HTMLElement | null;
        const barRect = bar ? bar.getBoundingClientRect() : null;
        const canvas = sr.querySelector("canvas.hb-metal-canvas") as HTMLCanvasElement | null;
        const barOpen = bar ? bar.dataset.open === "true" : false;
        const barWidth = barRect ? Math.round(barRect.width) : 0;
        const barHeight = barRect ? Math.round(barRect.height) : 0;
        const texture = root?.dataset.texture ?? null;
        if (!canvas) {
          return {
            found: false,
            barOpen,
            barWidth,
            barHeight,
            texture,
            hidden: true,
            width: 0,
            height: 0,
            surfaceFinish: null,
            metalFinish: null,
            luminanceVariance: 0,
            distinctRgbCount: 0,
            minAlpha: 0,
            maxAlpha: 0,
          };
        }
        const w = canvas.width;
        const h = canvas.height;
        let luminanceVariance = 0;
        let distinctRgbCount = 0;
        let minAlpha = 0;
        let maxAlpha = 0;
        if (w > 0 && h > 0) {
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const data = ctx.getImageData(0, 0, w, h).data;
            const stepY = Math.max(1, Math.floor(h / 24));
            const stepX = Math.max(1, Math.floor(w / 120));
            let count = 0;
            let sumL = 0;
            let sumL2 = 0;
            minAlpha = 255;
            maxAlpha = 0;
            const rgbSet = new Set<number>();
            for (let y = 0; y < h; y += stepY) {
              const row = y * w;
              for (let x = 0; x < w; x += stepX) {
                const idx = (row + x) * 4;
                const r = data[idx] ?? 0;
                const g = data[idx + 1] ?? 0;
                const b = data[idx + 2] ?? 0;
                const a = data[idx + 3] ?? 0;
                const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                sumL += lum;
                sumL2 += lum * lum;
                if (a < minAlpha) minAlpha = a;
                if (a > maxAlpha) maxAlpha = a;
                rgbSet.add((r << 16) | (g << 8) | b);
                count++;
              }
            }
            if (count > 0) {
              const meanL = sumL / count;
              luminanceVariance = sumL2 / count - meanL * meanL;
              distinctRgbCount = rgbSet.size;
            }
          }
        }
        return {
          found: true,
          barOpen,
          barWidth,
          barHeight,
          texture,
          hidden: Boolean(canvas.hidden),
          width: w,
          height: h,
          surfaceFinish: canvas.dataset.surfaceFinish ?? null,
          metalFinish: canvas.dataset.metalFinish ?? null,
          luminanceVariance,
          distinctRgbCount,
          minAlpha,
          maxAlpha,
        };
      }, target);
      if (direct) return direct;

      // Fallback to CDP shadow-root piercing for closed Shadow DOM (hoverbar-root)
      const cdp = await harness.context.newCDPSession(page);
      try {
        const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
        type CdpNode = {
          nodeName?: string;
          attributes?: string[];
          backendNodeId?: number;
          children?: CdpNode[];
          shadowRoots?: CdpNode[];
        };
        const hasClass = (node: CdpNode, cls: string): boolean => {
          const attrs = node.attributes ?? [];
          for (let i = 0; i < attrs.length; i += 2) {
            if (attrs[i] === "class" && (attrs[i + 1] ?? "").split(/\s+/).includes(cls)) {
              return true;
            }
          }
          return false;
        };
        let shadowBackendId = 0;
        const walk = (n: CdpNode) => {
          if (shadowBackendId) return;
          const isMatch =
            target === "hoverbar"
              ? n.nodeName === "HOVERBAR-ROOT"
              : hasClass(n, "preview-shadow-host");
          if (isMatch && n.shadowRoots?.[0]?.backendNodeId) {
            shadowBackendId = n.shadowRoots[0].backendNodeId;
            return;
          }
          for (const c of n.children ?? []) walk(c);
          for (const sr of n.shadowRoots ?? []) walk(sr);
        };
        walk(doc.root as CdpNode);
        if (!shadowBackendId) {
          return {
            found: false,
            barOpen: false,
            barWidth: 0,
            barHeight: 0,
            texture: null,
            hidden: true,
            width: 0,
            height: 0,
            surfaceFinish: null,
            metalFinish: null,
            luminanceVariance: 0,
            distinctRgbCount: 0,
            minAlpha: 0,
            maxAlpha: 0,
          };
        }
        const resolved = await cdp.send("DOM.resolveNode", { backendNodeId: shadowBackendId });
        const evalRes = await cdp.send("Runtime.callFunctionOn", {
          objectId: resolved.object.objectId,
          returnByValue: true,
          functionDeclaration: inspectSurfaceCanvasFnSource,
        });
        return evalRes.result.value as SurfaceCanvasSnapshot;
      } finally {
        await cdp.detach();
      }
    };

    const optionsPage = await harness.context.newPage();
    const optionsLog = trackPageErrors(optionsPage);
    await optionsPage.goto(`chrome-extension://${harness.extId}/options.html`, {
      waitUntil: "networkidle",
    });

    await ensureLocatorVisibleAcrossTabs(optionsPage, "#hb-theme-swatch-grid");

    // 1. Default Families (37) view: 37 visible .theme-chip cards, ALL 37 render non-zero procedural canvases,
    //    and the 5 Non-Metal Grand Jury Winners display [data-non-metal-jury-rank="1..5"] + visible .theme-chip-jury-badge
    await expect(optionsPage.locator("#hb-theme-swatch-grid .theme-chip:visible")).toHaveCount(37);

    await expect
      .poll(
        async () => {
          return optionsPage.evaluate(() => {
            const chips = Array.from(
              document.querySelectorAll<HTMLElement>("#hb-theme-swatch-grid .theme-chip"),
            ).filter((el) => {
              const cs = window.getComputedStyle(el);
              return (
                !el.hidden &&
                cs.display !== "none" &&
                cs.visibility !== "hidden" &&
                el.getClientRects().length > 0
              );
            });
            let paintedCount = 0;
            let scrolledUnpainted = false;
            for (const chip of chips) {
              const canvas = chip.querySelector<HTMLCanvasElement>(
                "canvas.theme-chip-metal-canvas",
              );
              if (canvas && canvas.width > 0 && canvas.height > 0) {
                paintedCount++;
              } else if (!scrolledUnpainted) {
                chip.scrollIntoView({ block: "center" });
                scrolledUnpainted = true;
              }
            }
            return { total: chips.length, paintedCount };
          });
        },
        { timeout: 15_000 },
      )
      .toEqual({ total: 37, paintedCount: 37 });

    const expectedNonMetalWinners = [
      { id: "botanical-porcelain", rank: "1" },
      { id: "autumn-ember", rank: "2" },
      { id: "kyoto-obsidian", rank: "3" },
      { id: "midnight-ink", rank: "4" },
      { id: "warm-sand", rank: "5" },
    ] as const;

    await expect(
      optionsPage.locator("#hb-theme-swatch-grid .theme-chip[data-non-metal-jury-rank]"),
    ).toHaveCount(5);

    for (const winner of expectedNonMetalWinners) {
      const chip = optionsPage.locator(
        `#hb-theme-swatch-grid .theme-chip[data-theme-id="${winner.id}"]`,
      );
      await expect(chip).toBeVisible();
      await expect(chip).toHaveAttribute("data-non-metal-jury-rank", winner.rank);
      await expect(chip.locator(".theme-chip-jury-badge")).toBeVisible();
    }

    // 2. Top 3 Jury Edition Picker (#hb-theme-editions-block): botanical-porcelain & dark-oled
    await optionsPage
      .locator('#hb-theme-swatch-grid [data-theme-id="botanical-porcelain"]')
      .click();
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).themePresetId)
      .toBe("botanical-porcelain");

    const editionsBlock = optionsPage.locator("#hb-theme-editions-block");
    await expect(editionsBlock).toBeVisible();
    await expect(editionsBlock.locator("[data-edition-card]")).toHaveCount(3);

    const botanicalEditionIds = [
      "botanical-porcelain",
      "botanical-porcelain-e2",
      "botanical-porcelain-e3",
    ] as const;
    for (const editionId of botanicalEditionIds) {
      await expect(editionsBlock.locator(`[data-edition-card="${editionId}"]`)).toBeVisible();
    }

    await expect
      .poll(async () => {
        return optionsPage.evaluate((ids) => {
          const block = document.querySelector("#hb-theme-editions-block");
          if (!block) return false;
          return ids.every((id) => {
            const card = block.querySelector<HTMLElement>(`[data-edition-card="${id}"]`);
            const canvas = card?.querySelector<HTMLCanvasElement>("canvas.edition-card-canvas");
            if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
              card?.scrollIntoView({ block: "nearest" });
              return false;
            }
            return true;
          });
        }, botanicalEditionIds);
      })
      .toBe(true);

    // Click dark-oled -> shows Pure OLED Obsidian (#1), Bead-Blasted Matte Ceramic (#2), Smoked Sapphire OLED Prism (#3)
    await optionsPage.locator('#hb-theme-swatch-grid [data-theme-id="dark-oled"]').click();
    await expect(editionsBlock).toBeVisible();
    await expect(editionsBlock.locator('[data-edition-card="dark-oled"]')).toContainText(
      "Pure OLED Obsidian",
    );
    await expect(editionsBlock.locator('[data-edition-card="dark-oled-e2"]')).toContainText(
      "Bead-Blasted Matte Ceramic",
    );
    await expect(editionsBlock.locator('[data-edition-card="dark-oled-e3"]')).toContainText(
      "Smoked Sapphire OLED Prism",
    );

    // Select dark-oled-e2 -> persists themePresetId === "dark-oled-e2" and updates Live Preview canvas
    await editionsBlock.locator('[data-edition-card="dark-oled-e2"]').click();
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).themePresetId)
      .toBe("dark-oled-e2");

    await expect
      .poll(async () => {
        const snap = await readSurfaceCanvasFromHost(optionsPage, "preview");
        return {
          found: snap.found,
          hidden: snap.hidden,
          surfaceFinish: snap.surfaceFinish,
          hasSize: snap.width > 0 && snap.height > 0,
          hasVariance: snap.luminanceVariance > 0,
          opaque: snap.minAlpha === 255 && snap.maxAlpha === 255,
        };
      })
      .toEqual({
        found: true,
        hidden: false,
        surfaceFinish: "dark-oled-e2",
        hasSize: true,
        hasVariance: true,
        opaque: true,
      });

    // 3. Families vs All Editions view toggle: 71 procedural PBR cards in Editions view, 37 restored in Families view
    await optionsPage.locator('[data-gallery-view="editions"]').click();
    await expect(optionsPage.locator("#hb-theme-swatch-grid [data-theme-id]:visible")).toHaveCount(
      71,
    );
    await expect(
      optionsPage.locator('#hb-theme-swatch-grid [data-theme-id="dark-oled-e2"]'),
    ).toBeVisible();
    await expect(
      optionsPage.locator('#hb-theme-swatch-grid [data-theme-id="botanical-porcelain-e3"]'),
    ).toBeVisible();

    await expect
      .poll(
        async () => {
          return optionsPage.evaluate(() => {
            const cards = Array.from(
              document.querySelectorAll<HTMLElement>("#hb-theme-swatch-grid [data-theme-id]"),
            ).filter((el) => {
              const cs = window.getComputedStyle(el);
              return (
                !el.hidden &&
                cs.display !== "none" &&
                cs.visibility !== "hidden" &&
                el.getClientRects().length > 0
              );
            });
            let paintedCount = 0;
            let scrolledUnpainted = false;
            for (const card of cards) {
              const canvas = card.querySelector<HTMLCanvasElement>("canvas");
              if (canvas && canvas.width > 0 && canvas.height > 0) {
                paintedCount++;
              } else if (!scrolledUnpainted) {
                card.scrollIntoView({ block: "center" });
                scrolledUnpainted = true;
              }
            }
            return { total: cards.length, paintedCount };
          });
        },
        { timeout: 20_000 },
      )
      .toEqual({ total: 71, paintedCount: 71 });

    await optionsPage.locator('[data-gallery-view="families"]').click();
    await expect(optionsPage.locator("#hb-theme-swatch-grid .theme-chip:visible")).toHaveCount(37);
    await expect(optionsPage.locator("#hb-theme-swatch-grid [data-theme-id]:visible")).toHaveCount(
      37,
    );

    // 4. Legacy Themes toggle: hidden by default (showLegacyThemes === false), reveals 17 pure-CSS cards,
    //    and clicking legacy-winter-frost clears Live Preview PBR canvas (hidden === true, width === 0)
    expect((await getSettingsFromExtPage(optionsPage)).showLegacyThemes).toBe(false);
    const legacyGrid = optionsPage.locator("#hb-legacy-theme-grid");
    await expect(legacyGrid).toBeHidden();

    const legacyToggle = optionsPage.locator("#hb-toggle-legacy-themes");
    await expect(legacyToggle).toBeAttached();
    if (await legacyToggle.isVisible()) {
      await legacyToggle.click();
    } else {
      const toggleLabel = optionsPage
        .locator('label[for="hb-toggle-legacy-themes"], label:has(#hb-toggle-legacy-themes)')
        .first();
      await expect(toggleLabel).toBeVisible();
      await toggleLabel.click();
    }

    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).showLegacyThemes)
      .toBe(true);
    await expect(legacyGrid).toBeVisible();
    await expect(legacyGrid.locator("[data-legacy-theme-id]:visible")).toHaveCount(17);

    await legacyGrid.locator('[data-legacy-theme-id="legacy-winter-frost"]').click();
    await expect
      .poll(async () => (await getSettingsFromExtPage(optionsPage)).themePresetId)
      .toBe("legacy-winter-frost");

    await expect
      .poll(async () => {
        const snap = await readSurfaceCanvasFromHost(optionsPage, "preview");
        return {
          found: snap.found,
          hidden: snap.hidden,
          width: snap.width,
          height: snap.height,
          surfaceFinish: snap.surfaceFinish,
        };
      })
      .toEqual({
        found: true,
        hidden: true,
        width: 0,
        height: 0,
        surfaceFinish: null,
      });

    // 5. Strict-CSP page (`default-src 'none'; img-src 'none'; style-src 'none'`) closed Shadow DOM verification
    const page = await harness.context.newPage();
    const webLog = trackPageErrors(page);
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

    // 5a. botanical-porcelain (Song Celadon Craquelure) renders live PBR canvas with non-uniform RGB variance
    const applyPatch = async (patch: Partial<Settings>) => {
      const res = await optionsPage.evaluate(async (p) => {
        return (await chrome.runtime.sendMessage({
          type: "UPDATE_SETTINGS",
          patch: p,
        })) as { ok: boolean };
      }, patch);
      expect(res.ok).toBe(true);
    };

    await applyPatch({
      themeSurfaceMode: "preset",
      themePresetId: "botanical-porcelain",
      surfaceTexture: "linen",
      visualStyle: "native",
    });

    await expect
      .poll(async () => {
        const snap = await readSurfaceCanvasFromHost(page, "hoverbar");
        return {
          barOpen: snap.barOpen,
          found: snap.found,
          hidden: snap.hidden,
          surfaceFinish: snap.surfaceFinish,
          hasSize: snap.width > 0 && snap.height > 0,
          nonUniform: snap.luminanceVariance > 0 && snap.distinctRgbCount > 5,
          opaque: snap.minAlpha === 255 && snap.maxAlpha === 255,
        };
      })
      .toEqual({
        barOpen: true,
        found: true,
        hidden: false,
        surfaceFinish: "botanical-porcelain",
        hasSize: true,
        nonUniform: true,
        opaque: true,
      });

    // 5b. dark-oled-e2 (Bead-Blasted Matte Ceramic) native + visualStyle: "glass" translucent pixels (alpha < 255)
    await applyPatch({
      themeSurfaceMode: "preset",
      themePresetId: "dark-oled-e2",
      surfaceTexture: "smooth",
      visualStyle: "native",
    });

    await expect
      .poll(async () => {
        const snap = await readSurfaceCanvasFromHost(page, "hoverbar");
        return {
          barOpen: snap.barOpen,
          found: snap.found,
          hidden: snap.hidden,
          surfaceFinish: snap.surfaceFinish,
          hasSize: snap.width > 0 && snap.height > 0,
          nonUniform: snap.luminanceVariance > 0 && snap.distinctRgbCount >= 2,
          opaque: snap.minAlpha === 255 && snap.maxAlpha === 255,
        };
      })
      .toEqual({
        barOpen: true,
        found: true,
        hidden: false,
        surfaceFinish: "dark-oled-e2",
        hasSize: true,
        nonUniform: true,
        opaque: true,
      });

    await applyPatch({ visualStyle: "glass" });

    await expect
      .poll(async () => {
        const snap = await readSurfaceCanvasFromHost(page, "hoverbar");
        return {
          barOpen: snap.barOpen,
          found: snap.found,
          hidden: snap.hidden,
          surfaceFinish: snap.surfaceFinish,
          hasSize: snap.width > 0 && snap.height > 0,
          nonUniform: snap.luminanceVariance > 0 && snap.distinctRgbCount >= 2,
          translucent: snap.minAlpha > 0 && snap.maxAlpha < 255,
        };
      })
      .toEqual({
        barOpen: true,
        found: true,
        hidden: false,
        surfaceFinish: "dark-oled-e2",
        hasSize: true,
        nonUniform: true,
        translucent: true,
      });

    // 5c. legacy-winter-frost clears PBR canvas (hidden === true, width === 0) and renders pure CSS cleanly
    await applyPatch({
      themeSurfaceMode: "preset",
      themePresetId: "legacy-winter-frost",
      surfaceTexture: "seasonal-winter",
      visualStyle: "native",
    });

    await expect
      .poll(async () => {
        const snap = await readSurfaceCanvasFromHost(page, "hoverbar");
        return {
          barOpen: snap.barOpen,
          barRendered: snap.barWidth > 100 && snap.barHeight > 20,
          texture: snap.texture,
          found: snap.found,
          hidden: snap.hidden,
          width: snap.width,
          height: snap.height,
          surfaceFinish: snap.surfaceFinish,
        };
      })
      .toEqual({
        barOpen: true,
        barRendered: true,
        texture: "seasonal-winter",
        found: true,
        hidden: true,
        width: 0,
        height: 0,
        surfaceFinish: null,
      });

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(webLog.pageErrors).toEqual([]);
    expect(webLog.consoleErrors).toEqual([]);
    expect(optionsLog.pageErrors).toEqual([]);
    expect(optionsLog.consoleErrors).toEqual([]);
  } finally {
    await harness.cleanup();
    server.close();
  }
});
