import { extractHostname, resolveSiteRuleDetailed } from "../shared/defaults";
import { clearNode, createMonogramIcon, el, svgIcon } from "../shared/dom";
import type {
  BgRequest,
  BookmarkNode,
  InitStatePayload,
  OpenDisposition,
  SearchResultItem,
  SiteRuleMode,
} from "../shared/types";

async function sendBg<T>(req: BgRequest): Promise<T> {
  const res = (await chrome.runtime.sendMessage(req)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!res?.ok) throw new Error(res && "error" in res ? res.error : "RPC error");
  return res.data;
}

function folderSvg(): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z",
          fill: "currentColor",
          "fill-opacity": "0.14",
        },
      },
    ],
    15,
  );
}

function faviconNode(faviconData?: string, monogram?: string, hue?: number): HTMLElement {
  const wrap = el("span", { className: "row-icon" });
  const fallback = () => {
    clearNode(wrap);
    wrap.appendChild(createMonogramIcon(monogram || "•", hue ?? 215, 16));
  };
  if (faviconData) {
    const img = el("img", {
      attrs: {
        src: `data:image/png;base64,${faviconData}`,
        alt: "",
        width: "16",
        height: "16",
      },
    });
    img.addEventListener("error", fallback, { once: true });
    wrap.appendChild(img);
  } else {
    fallback();
  }
  return wrap;
}

function clickDisp(e: MouseEvent): OpenDisposition {
  if (e.button === 1 || e.ctrlKey || e.metaKey) return "background";
  if (e.shiftKey) return "window";
  return "current";
}

async function getToggleShortcutLabel(): Promise<string> {
  try {
    const commands = await chrome.commands.getAll();
    const toggle = commands.find((c) => c.name === "toggle-bar");
    return toggle?.shortcut || "Alt+B";
  } catch {
    return "Alt+B";
  }
}

async function initPopup(): Promise<void> {
  const container = document.getElementById("app");
  if (!container) return;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const tabId = tab?.id;
    const tabUrl = tab?.url ?? "";
    const hostname = extractHostname(tabUrl);
    const isWebPage = tabUrl.startsWith("http://") || tabUrl.startsWith("https://");
    const shortcutLabel = await getToggleShortcutLabel();

    const init = await sendBg<InitStatePayload>({ type: "GET_INIT_STATE", pageUrl: tabUrl });
    const folderStack: Array<{ title: string; items: BookmarkNode[] }> = [
      { title: init.activeFolderTitle, items: init.items },
    ];

    const listEl = el("div", {
      id: "hb-pop-listbox",
      className: "list",
      attrs: { role: "listbox", "aria-label": "Bookmarks" },
    });
    const crumbEl = el("div", { className: "crumb", attrs: { "aria-live": "polite" } });

    const searchInput = el("input", {
      type: "search",
      attrs: {
        role: "combobox",
        "aria-expanded": "true",
        "aria-controls": "hb-pop-listbox",
        "aria-autocomplete": "list",
        placeholder: "Search all bookmarks…",
        "aria-label": "Search all bookmarks",
        autocomplete: "off",
      },
    });

    let searchSeq = 0;
    let selectedIdx = 0;
    let visibleRows: Array<{ el: HTMLButtonElement; activate: (disp: OpenDisposition) => void }> =
      [];

    const syncActiveDescendant = () => {
      const current = visibleRows[selectedIdx];
      if (current) {
        searchInput.setAttribute("aria-activedescendant", current.el.id);
      } else {
        searchInput.removeAttribute("aria-activedescendant");
      }
    };

    const updateSelection = (nextIdx: number) => {
      if (visibleRows.length === 0) {
        syncActiveDescendant();
        return;
      }
      const prev = visibleRows[selectedIdx];
      if (prev) {
        prev.el.dataset.selected = "false";
        prev.el.setAttribute("aria-selected", "false");
      }
      selectedIdx = (nextIdx + visibleRows.length) % visibleRows.length;
      const next = visibleRows[selectedIdx];
      if (next) {
        next.el.dataset.selected = "true";
        next.el.setAttribute("aria-selected", "true");
        next.el.scrollIntoView({ block: "nearest" });
      }
      syncActiveDescendant();
    };

    const openUrlAndMaybeClose = async (url: string, disp: OpenDisposition) => {
      try {
        await sendBg({ type: "OPEN_URL", url, disposition: disp, tabId });
        if (disp === "current") window.close();
      } catch {
        // Ignore
      }
    };

    const renderFolder = () => {
      const current = folderStack.at(-1);
      if (!current) return;
      visibleRows = [];
      selectedIdx = 0;
      clearNode(crumbEl);
      if (folderStack.length > 1) {
        crumbEl.appendChild(
          el("button", {
            className: "btn-small",
            type: "button",
            text: "← Back",
            on: {
              click: () => {
                folderStack.pop();
                renderFolder();
              },
            },
          }),
        );
      }
      crumbEl.appendChild(el("span", { text: current.title }));

      clearNode(listEl);
      const items = current.items.filter((i) => i.type !== "separator");
      if (items.length === 0) {
        listEl.appendChild(el("div", { className: "empty", text: "This folder is empty." }));
        syncActiveDescendant();
        return;
      }

      for (const item of items) {
        const isFolder = item.type === "folder";
        const rowIdx = visibleRows.length;
        const isSelected = rowIdx === 0;
        const row = el(
          "button",
          {
            id: `hb-pop-opt-${rowIdx}`,
            className: "row",
            type: "button",
            title: item.url ?? item.title,
            attrs: { role: "option", "aria-selected": String(isSelected) },
            dataset: { selected: String(isSelected) },
          },
          isFolder
            ? el("span", { className: "row-icon" }, folderSvg())
            : faviconNode(item.faviconData, item.monogram, item.hue),
          el(
            "span",
            { className: "row-text" },
            el("span", { className: "row-title", text: item.title }),
            item.url ? el("span", { className: "row-sub", text: item.url }) : null,
          ),
          isFolder ? el("span", { text: "›", attrs: { "aria-hidden": "true" } }) : null,
        );

        const activate = (disp: OpenDisposition) => {
          if (isFolder) {
            folderStack.push({ title: item.title, items: item.children ?? [] });
            renderFolder();
          } else if (item.url) {
            void openUrlAndMaybeClose(item.url, disp);
          }
        };

        row.addEventListener("click", (e) => activate(clickDisp(e)));
        row.addEventListener("auxclick", (e) => {
          if (e.button === 1 && !isFolder && item.url) {
            e.preventDefault();
            void openUrlAndMaybeClose(item.url, "background");
          }
        });

        visibleRows.push({ el: row, activate });
        listEl.appendChild(row);
      }
      syncActiveDescendant();
    };

    const renderSearch = async (query: string) => {
      const seq = ++searchSeq;
      try {
        const hits = await sendBg<SearchResultItem[]>({
          type: "SEARCH_BOOKMARKS",
          query,
          limit: 25,
        });
        if (seq !== searchSeq || searchInput.value.trim() !== query) return;
        visibleRows = [];
        selectedIdx = 0;
        clearNode(crumbEl);
        crumbEl.appendChild(el("span", { text: `${hits.length} results for "${query}"` }));
        clearNode(listEl);

        if (hits.length === 0) {
          listEl.appendChild(el("div", { className: "empty", text: "No matching bookmarks." }));
          syncActiveDescendant();
          return;
        }
        for (const hit of hits) {
          const rowIdx = visibleRows.length;
          const isSelected = rowIdx === 0;
          const row = el(
            "button",
            {
              id: `hb-pop-opt-${rowIdx}`,
              className: "row",
              type: "button",
              title: hit.url,
              attrs: { role: "option", "aria-selected": String(isSelected) },
              dataset: { selected: String(isSelected) },
            },
            faviconNode(hit.faviconData, hit.monogram, hit.hue),
            el(
              "span",
              { className: "row-text" },
              el("span", { className: "row-title", text: hit.title }),
              el("span", {
                className: "row-sub",
                text: hit.folderPath ? `${hit.folderPath} · ${hit.url}` : hit.url,
              }),
            ),
          );
          const activate = (disp: OpenDisposition) => void openUrlAndMaybeClose(hit.url, disp);
          row.addEventListener("click", (e) => activate(clickDisp(e)));
          row.addEventListener("auxclick", (e) => {
            if (e.button === 1) {
              e.preventDefault();
              void openUrlAndMaybeClose(hit.url, "background");
            }
          });
          visibleRows.push({ el: row, activate });
          listEl.appendChild(row);
        }
        syncActiveDescendant();
      } catch {
        // Ignore stale error
      }
    };

    let timer: number | null = null;
    searchInput.addEventListener("input", () => {
      if (timer !== null) window.clearTimeout(timer);
      const q = searchInput.value.trim();
      if (!q) {
        searchSeq++;
        renderFolder();
        return;
      }
      timer = window.setTimeout(() => void renderSearch(q), 40);
    });

    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        updateSelection(selectedIdx + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        updateSelection(selectedIdx - 1);
      } else if (e.key === "Enter") {
        const active = visibleRows[selectedIdx];
        if (active) {
          e.preventDefault();
          const disp: OpenDisposition =
            e.ctrlKey || e.metaKey
              ? e.shiftKey
                ? "foreground"
                : "background"
              : e.shiftKey
                ? "window"
                : "current";
          active.activate(disp);
        }
      } else if (e.key === "Escape" && searchInput.value) {
        e.preventDefault();
        searchInput.value = "";
        searchSeq++;
        renderFolder();
      } else if (e.key === "Backspace" && !searchInput.value && folderStack.length > 1) {
        folderStack.pop();
        renderFolder();
      }
    });

    const header = el(
      "div",
      { className: "header" },
      el(
        "div",
        { className: "brand" },
        el("span", { text: "Hover Bar" }),
        el("span", {
          className: "badge",
          text: init.wasmActive ? "Rust WASM" : "TS Engine",
        }),
      ),
      el(
        "div",
        { className: "header-actions" },
        el("button", {
          className: "btn-small",
          type: "button",
          text: "Try",
          title: "Open interactive Welcome playground",
          on: {
            click: async () => {
              try {
                await sendBg({ type: "OPEN_WELCOME" });
                window.close();
              } catch {
                // Ignore transient RPC failure
              }
            },
          },
        }),
        el("button", {
          className: "btn-small",
          type: "button",
          text: "Settings",
          on: {
            click: async () => {
              try {
                await chrome.runtime.openOptionsPage();
                window.close();
              } catch {
                // Ignore transient runtime failure
              }
            },
          },
        }),
      ),
    );

    const siteCard = el("div", { className: "site-card" });
    if (isWebPage && hostname) {
      const resolved = resolveSiteRuleDetailed(hostname, init.settings.siteRules);
      let currentInheritedFrom = resolved.inheritedFrom;
      const select = el(
        "select",
        { className: "site-select", attrs: { "aria-label": `Rule for ${hostname}` } },
        el("option", { text: "Default", attrs: { value: "default" } }),
        el("option", { text: "Pinned Open", attrs: { value: "pinned" } }),
        el("option", { text: "Modifier + Hover", attrs: { value: "modifier-only" } }),
        el("option", { text: "Disabled", attrs: { value: "disabled" } }),
      ) as HTMLSelectElement;
      select.value = resolved.mode;
      const inheritedLabel = el("span", {
        className: "site-inherited",
        text: currentInheritedFrom ? `Inherited from ${currentInheritedFrom}` : "",
      });
      select.addEventListener("change", async () => {
        const nextMode = select.value as SiteRuleMode;
        const targetHost =
          nextMode === "default" && currentInheritedFrom ? currentInheritedFrom : hostname;
        try {
          const updated = await sendBg<InitStatePayload["settings"]>({
            type: "SET_SITE_RULE",
            hostname: targetHost,
            mode: nextMode,
          });
          const nextResolved = resolveSiteRuleDetailed(hostname, updated.siteRules);
          currentInheritedFrom = nextResolved.inheritedFrom;
          select.value = nextResolved.mode;
          inheritedLabel.textContent = currentInheritedFrom
            ? `Inherited from ${currentInheritedFrom}`
            : "";
        } catch {
          // Ignore
        }
      });
      siteCard.appendChild(
        el(
          "div",
          { className: "site-meta" },
          el("span", { className: "site-host", text: hostname }),
          inheritedLabel,
        ),
      );
      siteCard.appendChild(select);
    } else {
      siteCard.appendChild(
        el("span", {
          className: "site-inherited",
          text: `Restricted browser page — press ${shortcutLabel} anytime to open this popup.`,
        }),
      );
    }

    container.appendChild(header);
    container.appendChild(el("div", { className: "search-box" }, searchInput));
    container.appendChild(siteCard);
    container.appendChild(crumbEl);
    container.appendChild(listEl);

    renderFolder();
    searchInput.focus();
  } catch (err) {
    clearNode(container);
    container.appendChild(
      el("div", {
        className: "empty",
        text:
          err instanceof Error
            ? `Error loading Hover Bar: ${err.message}`
            : "Failed to load bookmarks.",
      }),
    );
  }
}

void initPopup();
