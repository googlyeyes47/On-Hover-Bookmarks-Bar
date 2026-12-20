import { DEFAULT_SETTINGS, normalizeHostnameInput, sanitizeSettings } from "../shared/defaults";
import { clearNode, el } from "../shared/dom";
import type {
  BgPushEvent,
  BgRequest,
  FolderSummary,
  InitStatePayload,
  Settings,
  SettingsWithZoom,
  SiteRuleMode,
} from "../shared/types";

const MAX_IMPORT_BYTES = 256 * 1024;
const MAX_WORKSPACES = 12;

const SITE_MODE_LABELS: Record<SiteRuleMode, string> = {
  default: "Default",
  pinned: "Pinned Open",
  "modifier-only": "Modifier + Hover",
  disabled: "Disabled",
};

async function sendBg<T>(req: BgRequest): Promise<T> {
  const res = (await chrome.runtime.sendMessage(req)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!res?.ok) throw new Error(res && "error" in res ? res.error : "RPC error");
  return res.data;
}

async function initOptions(): Promise<void> {
  const app = document.getElementById("app");
  if (!app) return;

  const statusEl = el("div", {
    className: "status",
    attrs: { role: "status", "aria-live": "polite", hidden: "" },
  });
  document.body.appendChild(statusEl);
  let statusTimer: number | null = null;
  const flash = (msg: string) => {
    statusEl.textContent = msg;
    statusEl.hidden = false;
    if (statusTimer !== null) window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => {
      statusEl.hidden = true;
    }, 2200);
  };

  let settings: Settings;
  let initState: InitStatePayload;
  let folders: FolderSummary[];
  let confirmResetPending = false;
  let folderFilterText = "";
  let patchQueue: Promise<void> = Promise.resolve();
  let controlCounter = 0;
  let localWriteInFlight = 0;
  let lastLocalSettingsJson = "";

  const runLocalSave = async <T>(fn: () => Promise<T>): Promise<T> => {
    localWriteInFlight++;
    try {
      return await fn();
    } finally {
      // Keep the echo guard briefly so an async broadcast arriving right after resolution is ignored
      window.setTimeout(() => {
        localWriteInFlight = Math.max(0, localWriteInFlight - 1);
      }, 250);
    }
  };

  try {
    const settingsRes = await sendBg<SettingsWithZoom>({ type: "GET_SETTINGS" });
    settings = settingsRes.settings;
    initState = await sendBg<InitStatePayload>({ type: "GET_INIT_STATE", pageUrl: "" });
    folders = await sendBg<FolderSummary[]>({ type: "GET_ALL_FOLDERS" });
  } catch (err) {
    app.appendChild(
      el("div", {
        className: "card",
        text:
          err instanceof Error
            ? `Could not load settings: ${err.message}`
            : "Failed to load settings.",
      }),
    );
    return;
  }

  // Serialize patches so rapid clicks never clobber each other (M5)
  const patch = (partial: Partial<Settings>, rerender = false): Promise<void> => {
    patchQueue = patchQueue
      .then(async () => {
        settings = await runLocalSave(() =>
          sendBg<Settings>({ type: "UPDATE_SETTINGS", patch: partial }),
        );
        lastLocalSettingsJson = JSON.stringify(settings);
        flash("Saved");
        if (rerender) render();
      })
      .catch((err) => {
        flash(err instanceof Error ? err.message : "Could not save settings");
      });
    return patchQueue;
  };

  // Sync UI if settings are changed externally (from popup or another tab) without stealing focus during own edits
  chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
    if (sender.id !== chrome.runtime.id || !msg || typeof msg !== "object") return;
    const push = msg as BgPushEvent;
    if (push.type === "SETTINGS_UPDATED") {
      const next = sanitizeSettings(push.settings);
      const nextJson = JSON.stringify(next);
      if (localWriteInFlight > 0 || nextJson === lastLocalSettingsJson) {
        settings = next;
        return;
      }
      settings = next;
      render();
    }
  });

  const makeSelectRow = <K extends keyof Settings>(
    label: string,
    desc: string,
    key: K,
    options: Array<[string, string]>,
    opts?: { dimmed?: boolean; rerenderOnChange?: boolean },
  ) => {
    const id = `hb-opt-${++controlCounter}`;
    const select = el("select", { id }) as HTMLSelectElement;
    for (const [val, text] of options) {
      select.appendChild(el("option", { text, attrs: { value: val } }));
    }
    select.value = String(settings[key]);
    select.addEventListener("change", () => {
      void patch({ [key]: select.value } as Partial<Settings>, Boolean(opts?.rerenderOnChange));
    });
    return el(
      "div",
      { className: "row", dataset: opts?.dimmed ? { dimmed: "true" } : undefined },
      el(
        "div",
        { className: "row-info" },
        el("label", { className: "row-label", text: label, attrs: { for: id } }),
        el("span", { className: "row-desc", text: desc }),
      ),
      select,
    );
  };

  const makeToggleRow = (
    label: string,
    desc: string,
    key: keyof Settings,
    opts?: { dimmed?: boolean; rerenderOnChange?: boolean },
  ) => {
    const id = `hb-opt-${++controlCounter}`;
    const checkbox = el("input", {
      id,
      className: "switch",
      type: "checkbox",
      attrs: { role: "switch" },
    }) as HTMLInputElement;
    checkbox.checked = Boolean(settings[key]);
    checkbox.addEventListener("change", () => {
      void patch({ [key]: checkbox.checked } as Partial<Settings>, Boolean(opts?.rerenderOnChange));
    });
    return el(
      "label",
      {
        className: "row row-toggle",
        attrs: { for: id },
        dataset: opts?.dimmed ? { dimmed: "true" } : undefined,
      },
      el(
        "div",
        { className: "row-info" },
        el("span", { className: "row-label", text: label }),
        el("span", { className: "row-desc", text: desc }),
      ),
      checkbox,
    );
  };

  const makeRangeRow = (
    label: string,
    desc: string,
    key: keyof Settings,
    min: number,
    max: number,
    step: number,
    unit: string,
    opts?: { dimmed?: boolean },
  ) => {
    const id = `hb-opt-${++controlCounter}`;
    const input = el("input", {
      id,
      type: "range",
      attrs: { min: String(min), max: String(max), step: String(step) },
    }) as HTMLInputElement;
    input.value = String(settings[key]);
    const valEl = el("span", { className: "range-val", text: `${input.value}${unit}` });
    input.addEventListener("input", () => {
      valEl.textContent = `${input.value}${unit}`;
    });
    input.addEventListener("change", () => {
      void patch({ [key]: Number(input.value) } as Partial<Settings>);
    });
    return el(
      "div",
      { className: "row", dataset: opts?.dimmed ? { dimmed: "true" } : undefined },
      el(
        "div",
        { className: "row-info" },
        el("label", { className: "row-label", text: label, attrs: { for: id } }),
        el("span", { className: "row-desc", text: desc }),
      ),
      el("div", { className: "range-wrap" }, input, valEl),
    );
  };

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const render = () => {
    controlCounter = 0;
    clearNode(app);

    app.appendChild(
      el(
        "header",
        { className: "hero" },
        el(
          "div",
          {},
          el("h1", { text: "Hover Bar — OnHover Bookmarks Bar" }),
          el("p", {
            text: "All settings sync live across open tabs. Press Ctrl+Shift+B (Cmd+Shift+B on Mac) to hide Chrome's native bar.",
          }),
        ),
        el("span", {
          className: "pill",
          text: initState.wasmActive
            ? "Rust/WASM Background Engine Active"
            : "TS Fallback Engine Active",
        }),
      ),
    );

    // 1. Reveal & Drag-Bar Pinning
    const isEdgeBump = settings.triggerMode === "edge-bump";
    const isMicroMode = settings.triggerMode === "micro-handle";
    app.appendChild(
      el(
        "section",
        { className: "card" },
        el("h2", { text: "Reveal, Hover Intent & Drag-Bar Pinning" }),
        makeSelectRow(
          "Trigger Mode",
          "How Hover Bar reveals at the top of web pages.",
          "triggerMode",
          [
            ["smart-dwell", "Smart Dwell (Default — filters tab-bar sweeps)"],
            ["micro-handle", "Micro-Handle Drag Pill (always-visible pull-down pill)"],
            ["edge-bump", "Edge Bump (Instant 0ms reveal)"],
            ["modifier-hover", "Modifier + Hover (Hold modifier key at top edge)"],
          ],
          { rerenderOnChange: true },
        ),
        makeToggleRow(
          "Show Top-Center Micro-Grip Handle",
          isMicroMode
            ? "Always visible while Micro-Handle trigger mode is active."
            : "Show a subtle 44px pull-down/double-click handle when hidden.",
          "showMicroHandle",
          { dimmed: isMicroMode },
        ),
        makeToggleRow(
          "Double-Click Bar / Grip Strip to Pin & Hide",
          "Double-click empty space on the bar or its bottom grip strip to lock it open or tuck it away.",
          "doubleClickPin",
        ),
        makeSelectRow(
          "Pin Scope",
          "Choose whether pinning applies only to the active tab or across all tabs.",
          "pinScope",
          [
            ["tab", "Current Tab Only"],
            ["global", "Global (All Tabs)"],
          ],
        ),
        makeSelectRow(
          "Modifier Key",
          "Used for Modifier + Hover mode and per-site rules.",
          "modifierKey",
          [
            ["alt", "Alt / Option"],
            ["ctrl", "Ctrl"],
            ["shift", "Shift"],
            ["meta", "Cmd / Super"],
          ],
        ),
        makeRangeRow(
          "Hover Dwell Delay",
          isEdgeBump
            ? "Not used in instant Edge Bump mode."
            : "Time cursor rests at top edge before revealing.",
          "dwellMs",
          0,
          1000,
          10,
          "ms",
          { dimmed: isEdgeBump },
        ),
        makeRangeRow(
          "Hide Grace Delay",
          "Delay before tucking away after cursor leaves the bar.",
          "closeDelayMs",
          80,
          1500,
          20,
          "ms",
        ),
        makeRangeRow(
          "Top Trigger Zone",
          "Height of passive top-edge detection strip.",
          "triggerZonePx",
          2,
          16,
          1,
          "px",
        ),
        makeToggleRow(
          "Suppress in Fullscreen Video & Games",
          "Never reveal when a video or presentation is fullscreen (even if pinned).",
          "suppressInFullscreen",
        ),
      ),
    );

    // 2. Appearance & Density
    app.appendChild(
      el(
        "section",
        { className: "card" },
        el("h2", { text: "Visual Style & Density" }),
        makeSelectRow(
          "Visual Style",
          "Native opaque chrome or translucent frosted glass.",
          "visualStyle",
          [
            ["native", "Native Browser Match (Default)"],
            ["glass", "Frosted Glass (Backdrop Blur)"],
          ],
        ),
        makeSelectRow("Theme", "Follow system Light/Dark or force a theme.", "themeMode", [
          ["auto", "Auto (Follow System Light / Dark)"],
          ["light", "Light"],
          ["dark", "Dark"],
        ]),
        makeSelectRow(
          "Bookmark Density",
          "Control how many bookmarks fit before overflowing to ».",
          "density",
          [
            ["native", "Native (Icon + Title — Default)"],
            ["compact", "Compact (Shortened Titles)"],
            ["icon-only", "Icon-Only (Fits 2–3× More Bookmarks)"],
            ["adaptive", "Adaptive (Auto-Shrinks Labels Before Overflow)"],
          ],
        ),
        makeRangeRow(
          "Bar Height",
          "Vertical thickness of the bookmarks bar.",
          "barHeightPx",
          28,
          44,
          1,
          "px",
        ),
        makeRangeRow(
          "Slide Animation Speed",
          reducedMotion
            ? "System Reduce Motion is active — animations are disabled automatically."
            : "Set to 0ms for instant motion-free reveal.",
          "animationMs",
          0,
          400,
          15,
          "ms",
          { dimmed: reducedMotion },
        ),
      ),
    );

    // 3. Folders, Workspaces & Controls (shows ALL folders with search filter + X/12 limit)
    const rootOptions: Array<[string, string]> = [
      ["", "Browser Default (Bookmarks Bar)"],
      ...folders.map((f): [string, string] => [f.id, `${f.path} (${f.childCount})`]),
    ];

    const wsCountEl = el("span", {
      className: "row-desc",
      text: `Selected ${settings.workspaceFolderIds.length} / ${MAX_WORKSPACES} workspace folders`,
    });
    const wsFilterInput = el("input", {
      className: "ws-filter",
      type: "search",
      attrs: {
        placeholder: "Filter folders…",
        "aria-label": "Filter workspace folders",
      },
    }) as HTMLInputElement;
    wsFilterInput.value = folderFilterText;

    const wsGrid = el("div", { className: "workspace-grid" });
    const renderWorkspaceGrid = () => {
      clearNode(wsGrid);
      const q = folderFilterText.trim().toLowerCase();
      const selectedSet = new Set(settings.workspaceFolderIds);
      const atLimit = selectedSet.size >= MAX_WORKSPACES;
      wsCountEl.textContent = `Selected ${selectedSet.size} / ${MAX_WORKSPACES} workspace folders`;

      const filtered = q
        ? folders.filter(
            (f) => f.title.toLowerCase().includes(q) || f.path.toLowerCase().includes(q),
          )
        : folders;

      for (const folder of filtered) {
        const checked = selectedSet.has(folder.id);
        const cb = el("input", { type: "checkbox" }) as HTMLInputElement;
        cb.checked = checked;
        cb.disabled = !checked && atLimit;
        cb.addEventListener("change", () => {
          const next = new Set(settings.workspaceFolderIds);
          if (cb.checked) {
            if (next.size < MAX_WORKSPACES) next.add(folder.id);
          } else {
            next.delete(folder.id);
          }
          settings = { ...settings, workspaceFolderIds: Array.from(next) };
          renderWorkspaceGrid();
          void patch({ workspaceFolderIds: settings.workspaceFolderIds });
        });
        wsGrid.appendChild(
          el(
            "label",
            { className: "check-chip", title: folder.path },
            cb,
            el("span", { text: folder.title }),
          ),
        );
      }
    };
    wsFilterInput.addEventListener("input", () => {
      folderFilterText = wsFilterInput.value;
      renderWorkspaceGrid();
    });
    renderWorkspaceGrid();

    app.appendChild(
      el(
        "section",
        { className: "card" },
        el("h2", { text: "Folders, Workspaces & Bar Controls" }),
        makeSelectRow(
          "Primary Bookmarks Bar Folder",
          "Pick a custom root folder (especially helpful on Vivaldi or multi-profile setups).",
          "rootFolderId",
          rootOptions,
        ),
        el("div", { className: "ws-toolbar" }, wsCountEl, wsFilterInput),
        wsGrid,
        makeToggleRow(
          "Show Workspace Switcher Pill",
          "Switch between selected folders right on the bar.",
          "showWorkspaceSwitcher",
        ),
        makeToggleRow(
          "Show Inline Search Button (/)",
          "Search across all bookmarks via Rust/WASM fuzzy engine.",
          "showSearchButton",
        ),
        makeToggleRow(
          "Show Quick Bookmark Button (+ / ★)",
          "Bookmark or edit the current page in one click.",
          "showQuickBookmarkButton",
        ),
        makeToggleRow(
          "Show Pin Button",
          "Quick pin/unpin button on the right side of the bar.",
          "showPinButton",
        ),
      ),
    );

    // 4. Per-Site Rules (wrapped in <form> so Enter submits cleanly!)
    const rulesList = el("div", { className: "rules-list" });
    const entries = Object.entries(settings.siteRules);
    if (entries.length === 0) {
      rulesList.appendChild(
        el("div", {
          className: "row-desc",
          text: "No per-site overrides yet. Add a domain below (e.g., figma.com) or toggle from the toolbar popup.",
        }),
      );
    } else {
      for (const [host, mode] of entries) {
        rulesList.appendChild(
          el(
            "div",
            { className: "rule-item" },
            el("span", { text: `${host} — ${SITE_MODE_LABELS[mode]}` }),
            el("button", {
              className: "btn btn-danger",
              type: "button",
              text: "Remove",
              on: {
                click: async () => {
                  try {
                    settings = await runLocalSave(() =>
                      sendBg<Settings>({
                        type: "SET_SITE_RULE",
                        hostname: host,
                        mode: "default",
                      }),
                    );
                    lastLocalSettingsJson = JSON.stringify(settings);
                    render();
                    flash("Rule removed");
                  } catch (err) {
                    flash(err instanceof Error ? err.message : "Could not remove rule");
                  }
                },
              },
            }),
          ),
        );
      }
    }

    const hostInput = el("input", {
      type: "text",
      attrs: {
        placeholder: "e.g., figma.com or docs.google.com",
        "aria-label": "Website domain for per-site rule",
      },
    }) as HTMLInputElement;
    const modeSelect = el(
      "select",
      { attrs: { "aria-label": "Behavior for website domain" } },
      el("option", { text: "Modifier + Hover", attrs: { value: "modifier-only" } }),
      el("option", { text: "Disabled", attrs: { value: "disabled" } }),
      el("option", { text: "Pinned Open", attrs: { value: "pinned" } }),
    ) as HTMLSelectElement;

    const addRuleForm = el(
      "form",
      { className: "add-rule" },
      hostInput,
      modeSelect,
      el("button", { className: "btn btn-primary", type: "submit", text: "Add Rule" }),
    );
    addRuleForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const h = normalizeHostnameInput(hostInput.value);
      if (!h) {
        flash("Enter a valid domain (e.g., figma.com)");
        return;
      }
      try {
        settings = await runLocalSave(() =>
          sendBg<Settings>({
            type: "SET_SITE_RULE",
            hostname: h,
            mode: modeSelect.value as SiteRuleMode,
          }),
        );
        lastLocalSettingsJson = JSON.stringify(settings);
        hostInput.value = "";
        render();
        flash(`Added rule for ${h}`);
      } catch (err) {
        flash(err instanceof Error ? err.message : "Could not add rule");
      }
    });

    app.appendChild(
      el(
        "section",
        { className: "card" },
        el("h2", { text: "Per-Site Rules" }),
        rulesList,
        addRuleForm,
      ),
    );

    // 5. Keyboard Shortcuts, Backup, Import & Confirmed Reset
    const fileInput = el("input", {
      type: "file",
      attrs: { accept: "application/json", hidden: "" },
    }) as HTMLInputElement;
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (!file) return;
      if (file.size > MAX_IMPORT_BYTES) {
        flash("File too large (max 256 KB)");
        return;
      }
      try {
        const parsed = JSON.parse(await file.text()) as unknown;
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          flash("Invalid settings JSON file (expected a settings object)");
          return;
        }
        const clean = sanitizeSettings(parsed);
        settings = await runLocalSave(() =>
          sendBg<Settings>({ type: "UPDATE_SETTINGS", patch: clean }),
        );
        lastLocalSettingsJson = JSON.stringify(settings);
        render();
        flash("Settings imported");
      } catch {
        flash("Invalid settings JSON file");
      }
    });

    const resetBtn = el("button", {
      className: "btn btn-danger",
      type: "button",
      text: confirmResetPending ? "Click again to confirm reset" : "Reset Defaults",
      on: {
        click: async () => {
          if (!confirmResetPending) {
            confirmResetPending = true;
            resetBtn.textContent = "Click again to confirm reset";
            window.setTimeout(() => {
              confirmResetPending = false;
              resetBtn.textContent = "Reset Defaults";
            }, 4000);
            return;
          }
          confirmResetPending = false;
          try {
            settings = await runLocalSave(() =>
              sendBg<Settings>({
                type: "UPDATE_SETTINGS",
                patch: DEFAULT_SETTINGS,
              }),
            );
            lastLocalSettingsJson = JSON.stringify(settings);
            render();
            flash("Reset to defaults");
          } catch {
            flash("Could not reset settings");
          }
        },
      },
    });

    app.appendChild(
      el(
        "section",
        { className: "card" },
        el("h2", { text: "Shortcuts, Backup & Reset" }),
        el("p", {
          className: "row-desc",
          text: "Customize Alt+B (Toggle Bar / Popup) and Alt+Shift+P (Pin Bar) anytime at chrome://extensions/shortcuts.",
        }),
        el(
          "div",
          { className: "btn-row" },
          el("button", {
            className: "btn",
            type: "button",
            text: "Export Settings JSON",
            on: {
              click: () => {
                const blob = new Blob([JSON.stringify(settings, null, 2)], {
                  type: "application/json",
                });
                const url = URL.createObjectURL(blob);
                const a = el("a", { attrs: { href: url, download: "hover-bar-settings.json" } });
                a.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
              },
            },
          }),
          el("button", {
            className: "btn",
            type: "button",
            text: "Import Settings JSON",
            on: { click: () => fileInput.click() },
          }),
          resetBtn,
          fileInput,
        ),
      ),
    );
  };

  render();
}

void initOptions();
