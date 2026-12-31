import {
  EXTENSION_PROFILE_ICONS,
  MAX_EXTENSION_PROFILES,
  MAX_PINNED_BAR_COUNT,
  MAX_PINNED_EXTENSIONS,
  MIN_PINNED_BAR_COUNT,
  NATIVE_BRIDGE_HOST_NAME,
} from "../shared/defaults";
import { clearNode, el, svgIcon } from "../shared/dom";
import {
  makeArrowDownSvg,
  makeArrowUpSvg,
  makeCheckSvg,
  makeChevronDownSvg,
  makeCloseSvg,
  makeCopySvg,
  makeExternalLinkSvg,
  makePlusSvg,
  makeProfileIconSvg,
  makePuzzleSvg,
  makeStarSvg,
} from "../shared/icons";
import {
  chordFromKeyboardEvent,
  detectShortcutPlatform,
  formatShortcutChord,
  isSafeExtensionShortcut,
  parseShortcutChord,
} from "../shared/shortcuts";
import type {
  ApplyExtensionProfileResult,
  ExtensionProfile,
  ExtensionProfileIcon,
  ExtensionProfileMode,
  ExtensionsStatePayload,
  InstalledExtensionInfo,
  NativeBridgePingResult,
  Settings,
  UndoExtensionProfileResult,
} from "../shared/types";
import {
  createExtensionIconNode,
  type ExtSubTabId,
  type FlashFn,
  type LivePreviewController,
  type OptionsControlBuilders,
  type PatchFn,
  sendBg,
  setUiLabelText,
  type TabId,
  uiLabel,
} from "./live-preview";

type BridgeOsTab = "macos" | "linux" | "windows";

const BRIDGE_REPO_GIT_URL = "https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar.git";

function makeDownloadSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { attrs: { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" } },
      { tag: "polyline", attrs: { points: "7 10 12 15 17 10" } },
      { tag: "line", attrs: { x1: "12", y1: "15", x2: "12", y2: "3" } },
    ],
    size,
  );
}

function sanitizeBridgeExtensionId(rawId: string): string {
  return rawId.replace(/[^a-zA-Z0-9_-]/g, "");
}

function buildWindowsInstallerScript(rawExtId: string): string {
  const safeId = sanitizeBridgeExtensionId(rawExtId);
  const lines = [
    "@echo off",
    "setlocal EnableExtensions EnableDelayedExpansion",
    "title Hover Bar - Native Shortcut Bridge Installer",
    "",
    `set "HOVERBAR_EXT_ID=${safeId}"`,
    `set "REPO_URL=${BRIDGE_REPO_GIT_URL}"`,
    'set "INSTALL_SCRIPT="',
    "",
    "echo ============================================================",
    "echo  Hover Bar - 1-Click Native Shortcut Bridge Installer",
    "echo ============================================================",
    "echo Extension ID: %HOVERBAR_EXT_ID%",
    "echo.",
    "",
    'set "SCRIPT_DIR=%~dp0"',
    'if exist "%SCRIPT_DIR%scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%SCRIPT_DIR%scripts\\install-bridge.ps1"',
    'if not defined INSTALL_SCRIPT if exist "%SCRIPT_DIR%..\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%SCRIPT_DIR%..\\scripts\\install-bridge.ps1"',
    'if not defined INSTALL_SCRIPT if exist "%CD%\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%CD%\\scripts\\install-bridge.ps1"',
    'if not defined INSTALL_SCRIPT if exist "%USERPROFILE%\\On-Hover-Bookmarks-Bar\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%USERPROFILE%\\On-Hover-Bookmarks-Bar\\scripts\\install-bridge.ps1"',
    'if not defined INSTALL_SCRIPT if exist "%USERPROFILE%\\Desktop\\On-Hover-Bookmarks-Bar\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%USERPROFILE%\\Desktop\\On-Hover-Bookmarks-Bar\\scripts\\install-bridge.ps1"',
    'if not defined INSTALL_SCRIPT if exist "%USERPROFILE%\\Documents\\On-Hover-Bookmarks-Bar\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%USERPROFILE%\\Documents\\On-Hover-Bookmarks-Bar\\scripts\\install-bridge.ps1"',
    'if not defined INSTALL_SCRIPT if exist "%USERPROFILE%\\Downloads\\On-Hover-Bookmarks-Bar\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%USERPROFILE%\\Downloads\\On-Hover-Bookmarks-Bar\\scripts\\install-bridge.ps1"',
    "",
    "if not defined INSTALL_SCRIPT (",
    '  for /d %%D in ("%USERPROFILE%\\Downloads\\On-Hover-Bookmarks-Bar*") do (',
    '    if not defined INSTALL_SCRIPT if exist "%%~fD\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%%~fD\\scripts\\install-bridge.ps1"',
    '    if not defined INSTALL_SCRIPT for /d %%S in ("%%~fD\\On-Hover-Bookmarks-Bar*") do (',
    '      if not defined INSTALL_SCRIPT if exist "%%~fS\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%%~fS\\scripts\\install-bridge.ps1"',
    "    )",
    "  )",
    ")",
    "",
    "if not defined INSTALL_SCRIPT (",
    '  for /d %%D in ("%SCRIPT_DIR%On-Hover-Bookmarks-Bar*") do (',
    '    if not defined INSTALL_SCRIPT if exist "%%~fD\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%%~fD\\scripts\\install-bridge.ps1"',
    "  )",
    ")",
    "",
    "if not defined INSTALL_SCRIPT (",
    "  echo Could not automatically locate scripts\\install-bridge.ps1.",
    "  echo.",
    "  echo Options:",
    "  echo   1^) Paste or drag-and-drop your On-Hover-Bookmarks-Bar folder path below",
    "  echo   2^) Type  clone  to download it automatically into %USERPROFILE%\\On-Hover-Bookmarks-Bar",
    '  echo   3^) Or clone manually: git clone %REPO_URL% "%USERPROFILE%\\On-Hover-Bookmarks-Bar"',
    "  echo.",
    '  set "USER_INPUT="',
    '  set /p "USER_INPUT=Folder path or type clone (Enter to cancel): "',
    "  if not defined USER_INPUT goto :cancelled",
    '  set "USER_INPUT=!USER_INPUT:"=!"',
    '  if /I "!USER_INPUT!"=="clone" (',
    "    where git >nul 2>&1",
    "    if errorlevel 1 (",
    "      echo.",
    "      echo [ERROR] git was not found in PATH.",
    "      echo Download the repository ZIP from https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar",
    "      echo or install Git, then run this installer again.",
    "      goto :failed",
    "    )",
    '    set "CLONE_DIR=%USERPROFILE%\\On-Hover-Bookmarks-Bar"',
    '    if not exist "!CLONE_DIR!\\scripts\\install-bridge.ps1" (',
    "      echo Cloning On-Hover-Bookmarks-Bar into !CLONE_DIR! ...",
    '      git clone --depth 1 "%REPO_URL%" "!CLONE_DIR!"',
    "      if errorlevel 1 goto :failed",
    "    )",
    '    if exist "!CLONE_DIR!\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=!CLONE_DIR!\\scripts\\install-bridge.ps1"',
    "  ) else (",
    '    if exist "!USER_INPUT!\\scripts\\install-bridge.ps1" (',
    '      set "INSTALL_SCRIPT=!USER_INPUT!\\scripts\\install-bridge.ps1"',
    '    ) else if exist "!USER_INPUT!" (',
    '      if /I "!USER_INPUT:~-18!"=="install-bridge.ps1" set "INSTALL_SCRIPT=!USER_INPUT!"',
    "    )",
    "  )",
    ")",
    "",
    "if not defined INSTALL_SCRIPT (",
    "  echo.",
    "  echo [ERROR] scripts\\install-bridge.ps1 was not found at the provided location.",
    "  goto :failed",
    ")",
    "",
    "where cargo >nul 2>&1",
    "if errorlevel 1 (",
    '  if exist "%USERPROFILE%\\.cargo\\bin\\cargo.exe" set "PATH=%USERPROFILE%\\.cargo\\bin;%PATH%"',
    ")",
    "",
    'echo Using installer: "!INSTALL_SCRIPT!"',
    "echo Building and registering Native Messaging Host (per-user, no admin required)...",
    "echo.",
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "!INSTALL_SCRIPT!" -Build -ExtensionId "%HOVERBAR_EXT_ID%"',
    "if errorlevel 1 goto :failed",
    "",
    "echo.",
    "echo ============================================================",
    "echo  Installation complete!",
    "echo  Return to Chrome -^> Hover Bar Settings -^> Native Bridge",
    'echo  and click "Test Bridge Connection" to verify.',
    "echo ============================================================",
    "echo.",
    "pause",
    "exit /b 0",
    "",
    ":cancelled",
    "echo.",
    "echo Installation cancelled.",
    "echo.",
    "pause",
    "exit /b 1",
    "",
    ":failed",
    "echo.",
    "echo ============================================================",
    "echo  Installation did not complete.",
    "echo  If cargo was not found, install Rust from https://rustup.rs",
    "echo  then double-click this file again.",
    "echo ============================================================",
    "echo.",
    "pause",
    "exit /b 1",
    "",
  ];
  return lines.join("\r\n");
}

function buildUnixInstallerScript(rawExtId: string, os: "macos" | "linux"): string {
  const safeId = sanitizeBridgeExtensionId(rawExtId);
  const isMac = os === "macos";
  const pauseLines = isMac
    ? ["  echo", '  read -r -p "Press Enter to close this window..." _ || true'].join("\n")
    : "";
  const footerNote = isMac
    ? [
        "echo ' Next step on macOS:'",
        "echo '   Allow hoverbar-bridge in System Settings -> Privacy & Security -> Accessibility'",
        "echo '   if macOS prompts on first launch.'",
      ].join("\n")
    : "echo ' Note: Synthetic shortcuts work on X11 sessions (Wayland is intentionally blocked).'";

  return `#!/usr/bin/env bash
set -euo pipefail

HOVERBAR_EXT_ID="${safeId}"
REPO_URL="${BRIDGE_REPO_GIT_URL}"
SCRIPT_DIR="$(cd -- "$(dirname -- "\${BASH_SOURCE[0]}")" && pwd)"

if [[ -d "\${HOME}/.cargo/bin" ]]; then
  export PATH="\${HOME}/.cargo/bin:\${PATH}"
fi

pause_exit() {
  local code="$1"
${pauseLines ? `${pauseLines}\n` : ""}  exit "$code"
}

echo '============================================================'
echo ' Hover Bar - 1-Click Native Shortcut Bridge Installer (${isMac ? "macOS" : "Linux"})'
echo '============================================================'
echo "Extension ID: \${HOVERBAR_EXT_ID}"
echo

INSTALL_SCRIPT=""
for candidate in \\
  "\${SCRIPT_DIR}/scripts/install-bridge.sh" \\
  "\${SCRIPT_DIR}/../scripts/install-bridge.sh" \\
  "\${PWD}/scripts/install-bridge.sh" \\
  "\${HOME}/On-Hover-Bookmarks-Bar/scripts/install-bridge.sh" \\
  "\${HOME}/Desktop/On-Hover-Bookmarks-Bar/scripts/install-bridge.sh" \\
  "\${HOME}/Documents/On-Hover-Bookmarks-Bar/scripts/install-bridge.sh" \\
  "\${HOME}/Downloads/On-Hover-Bookmarks-Bar/scripts/install-bridge.sh"; do
  if [[ -f "$candidate" ]]; then
    INSTALL_SCRIPT="$candidate"
    break
  fi
done

if [[ -z "$INSTALL_SCRIPT" ]]; then
  for dir in "\${HOME}/Downloads"/On-Hover-Bookmarks-Bar* "\${SCRIPT_DIR}"/On-Hover-Bookmarks-Bar*; do
    if [[ -f "\${dir}/scripts/install-bridge.sh" ]]; then
      INSTALL_SCRIPT="\${dir}/scripts/install-bridge.sh"
      break
    fi
    for nested in "\${dir}"/On-Hover-Bookmarks-Bar*; do
      if [[ -f "\${nested}/scripts/install-bridge.sh" ]]; then
        INSTALL_SCRIPT="\${nested}/scripts/install-bridge.sh"
        break 2
      fi
    done
  done
fi

if [[ -z "$INSTALL_SCRIPT" ]]; then
  echo "Could not automatically locate scripts/install-bridge.sh."
  echo
  echo 'Options:'
  echo '  1) Paste or drag-and-drop your On-Hover-Bookmarks-Bar folder path below'
  echo "  2) Type  clone  to download it into \${HOME}/On-Hover-Bookmarks-Bar"
  echo "  3) Or clone manually: git clone \${REPO_URL} \\"\${HOME}/On-Hover-Bookmarks-Bar\\""
  echo
  read -r -p "Folder path or type clone (Enter to cancel): " USER_INPUT || true
  USER_INPUT="\${USER_INPUT#"\${USER_INPUT%%[![:space:]]*}"}"
  USER_INPUT="\${USER_INPUT%"\${USER_INPUT##*[![:space:]]}"}"
  USER_INPUT="\${USER_INPUT#\\"}"
  USER_INPUT="\${USER_INPUT%\\"}"
  USER_INPUT="\${USER_INPUT#\\'}"
  USER_INPUT="\${USER_INPUT%\\'}"
  USER_INPUT="\${USER_INPUT//\\\\ / }"
  if [[ -z "$USER_INPUT" ]]; then
    echo "Installation cancelled."
    pause_exit 1
  fi
  if [[ "$USER_INPUT" == "clone" || "$USER_INPUT" == "CLONE" ]]; then
    if ! command -v git >/dev/null 2>&1; then
      echo "[ERROR] git was not found in PATH."
      echo "Download the repository ZIP from https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar and re-run."
      pause_exit 1
    fi
    CLONE_DIR="\${HOME}/On-Hover-Bookmarks-Bar"
    if [[ ! -f "\${CLONE_DIR}/scripts/install-bridge.sh" ]]; then
      echo "Cloning On-Hover-Bookmarks-Bar into \${CLONE_DIR}..."
      git clone --depth 1 "$REPO_URL" "$CLONE_DIR"
    fi
    INSTALL_SCRIPT="\${CLONE_DIR}/scripts/install-bridge.sh"
  elif [[ -f "\${USER_INPUT}/scripts/install-bridge.sh" ]]; then
    INSTALL_SCRIPT="\${USER_INPUT}/scripts/install-bridge.sh"
  elif [[ -f "\${USER_INPUT}" && "$(basename -- "\${USER_INPUT}")" == "install-bridge.sh" ]]; then
    INSTALL_SCRIPT="\${USER_INPUT}"
  fi
fi

if [[ -z "$INSTALL_SCRIPT" || ! -f "$INSTALL_SCRIPT" ]]; then
  echo "[ERROR] scripts/install-bridge.sh was not found at the provided location."
  pause_exit 1
fi

echo "Using installer: \${INSTALL_SCRIPT}"
echo "Building and registering Native Messaging Host..."
echo
if ! bash "$INSTALL_SCRIPT" --build --extension-id "$HOVERBAR_EXT_ID"; then
  echo
  echo "[ERROR] Installation failed. If cargo is missing, install Rust from https://rustup.rs and re-run."
  pause_exit 1
fi

echo
echo '============================================================'
echo ' Installation complete!'
${footerNote}
echo ' Return to Chrome -> Hover Bar Settings -> Native Bridge'
echo ' and click "Test Bridge Connection" to verify.'
echo '============================================================'
pause_exit 0
`;
}

function downloadInstallerFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const blobUrl = URL.createObjectURL(blob);
  const link = el("a", {
    attrs: {
      href: blobUrl,
      download: filename,
    },
  });
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 1000);
}

export const EXT_SUBTAB_ORDER: readonly ExtSubTabId[] = ["general", "pinned", "profiles", "bridge"];

export const EXT_SUBTAB_CRUMBS: Record<ExtSubTabId, string> = {
  general: "Extensions › General & Pills",
  pinned: "Extensions › Pinned & Shortcuts",
  profiles: "Extensions › Profiles",
  bridge: "Extensions › Native Shortcut Bridge",
};

const RAW_PROFILE_PICKER_ICONS: ReadonlyArray<{ id: ExtensionProfileIcon; label: string }> = [
  { id: "layers", label: "Layers" },
  { id: "code", label: "Code" },
  { id: "briefcase", label: "Work" },
  { id: "shield", label: "Shield" },
  { id: "sparkles", label: "Sparkles" },
  { id: "book", label: "Reading" },
  { id: "palette", label: "Design" },
  { id: "zap", label: "Performance" },
];

const PROFILE_PICKER_ICONS: ReadonlyArray<{ id: ExtensionProfileIcon; label: string }> =
  RAW_PROFILE_PICKER_ICONS.filter((item) => EXTENSION_PROFILE_ICONS.has(item.id));

export function parseExtensionsHash(rawHash: string): ExtSubTabId | null {
  switch (rawHash) {
    case "extensions":
    case "extensions-general":
    case "extensions/general":
      return "general";
    case "extensions-pinned":
    case "extensions/pinned":
      return "pinned";
    case "extensions-profiles":
    case "extensions/profiles":
      return "profiles";
    case "extensions-bridge":
    case "extensions/bridge":
      return "bridge";
    default:
      return null;
  }
}

export interface ExtensionsStudioContext {
  appEl: HTMLElement;
  initialSubTab: ExtSubTabId | null;
  extTabBadge: HTMLElement;
  getSettings: () => Settings;
  getReducedMotion: () => boolean;
  hasActiveSearch: () => boolean;
  clearSearch: () => void;
  setActiveTab: (tabId: TabId, updateHash?: boolean, animate?: boolean) => void;
  patch: PatchFn;
  flash: FlashFn;
  preview: LivePreviewController;
  builders: OptionsControlBuilders;
  syncControlFns: Array<(s: Settings, force: boolean) => void>;
}

export interface ExtensionsStudioController {
  panelEl: HTMLElement;
  cardEl: HTMLElement;
  refreshPermissionState: () => Promise<void>;
  focusSection: (animate?: boolean, subTab?: ExtSubTabId) => void;
  isRecordingShortcut: () => boolean;
  clearSearchFilter: () => void;
  applySearchFilter: (
    tokens: string[],
    visibleCards: Set<HTMLElement>,
    visiblePanels: Set<TabId>,
    visibleExtSubPanels: Set<ExtSubTabId>,
  ) => number;
  ensureGeneralVisibleIfCardMatched: (visibleExtSubPanels: Set<ExtSubTabId>) => void;
}

export function createExtensionsStudioPanel(
  ctx: ExtensionsStudioContext,
): ExtensionsStudioController {
  const {
    appEl,
    initialSubTab,
    extTabBadge,
    getSettings,
    getReducedMotion,
    hasActiveSearch,
    clearSearch,
    setActiveTab,
    patch,
    flash,
    preview,
    builders,
    syncControlFns,
  } = ctx;

  // Dedicated 7th Left-Rail Top-Level Tab Panel: Extensions
  const extensionsPanel = el("section", {
    className: "tab-panel",
    id: "panel-extensions",
    attrs: { role: "tabpanel", "aria-labelledby": "tab-extensions" },
  });
  extensionsPanel.appendChild(
    builders.makeStudioPageHeader(
      "extensions",
      "Extensions",
      "Pin favorite extensions to the bar, record shortcuts, switch profiles, and connect the optional native bridge.",
    ),
  );

  const uiPlatform = detectShortcutPlatform();
  let extPermissionGranted = false;
  let nativeBridgePermissionGranted = false;
  let extPermBusy = false;
  let bridgePermBusy = false;
  let bridgePingBusy = false;
  let lastBridgePing: NativeBridgePingResult | null = null;
  let extensionsState: ExtensionsStatePayload | null = null;
  let ownHoverBarChords: string[] = ["Alt+B", "Alt+Shift+L"];
  let activeExtSubTab: ExtSubTabId = initialSubTab ?? "general";
  let activeShortcutRecorderBtn: HTMLButtonElement | null = null;

  // Load Hover Bar's own live command shortcuts for chord self-loop validation
  void (async () => {
    try {
      if (typeof chrome.commands?.getAll === "function") {
        const cmds = await chrome.commands.getAll();
        const chords = new Set<string>(["Alt+B", "Alt+Shift+L"]);
        for (const cmd of cmds) {
          if (cmd.shortcut) chords.add(cmd.shortcut);
        }
        ownHoverBarChords = Array.from(chords);
      }
    } catch {
      // Keep default Hover Bar chords
    }
  })();

  const isManagementPermissionOptional = (): boolean => {
    try {
      const manifest = chrome.runtime.getManifest?.();
      const optional = Array.isArray(manifest?.optional_permissions)
        ? manifest.optional_permissions
        : [];
      return optional.includes("management");
    } catch {
      return false;
    }
  };

  const initialMgmtOptional = isManagementPermissionOptional();
  const extPermPillLabel = uiLabel(
    initialMgmtOptional ? "Optional Permission Required" : "Extensions Access Active",
  );
  const extPermPill = el(
    "span",
    {
      className: "ext-perm-pill",
      dataset: { state: initialMgmtOptional ? "required" : "granted" },
    },
    el("span", { className: "ext-perm-dot", attrs: { "aria-hidden": "true" } }),
    extPermPillLabel,
  );
  const extPermSummary = el("span", {
    className: "ext-perm-summary",
    text: initialMgmtOptional
      ? "Grant optional Chrome extension access to pin, toggle, and switch extension profiles from Hover Bar."
      : "Hover Bar has built-in access to list and toggle your installed extensions locally.",
    attrs: { "aria-live": "polite" },
  });
  const extPermBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm",
      type: "button",
    },
    uiLabel("Enable Extensions Access"),
  ) as HTMLButtonElement;
  extPermBtn.hidden = !initialMgmtOptional;

  const extPermActions = el("div", { className: "ext-perm-actions" }, extPermBtn);
  extPermActions.hidden = !initialMgmtOptional;

  const extPermBanner = el(
    "div",
    {
      className: "ext-perm-banner",
      id: "hb-ext-perm-banner",
      dataset: {
        state: initialMgmtOptional ? "required" : "granted",
        ...(initialMgmtOptional ? {} : { builtin: "true" }),
      },
    },
    el("div", { className: "ext-perm-info" }, extPermPill, extPermSummary),
    extPermActions,
  );

  let refreshExtensionPermissionState = async () => {};

  // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request synchronously before any await
  const requestManagementPermissionSync = (triggerBtn?: HTMLButtonElement) => {
    if (extPermBusy) return;
    if (typeof chrome.permissions?.request !== "function") {
      flash("Optional permissions API is unavailable");
      return;
    }
    extPermBusy = true;
    extPermBtn.disabled = true;
    if (triggerBtn) triggerBtn.disabled = true;
    const reqPromise = chrome.permissions
      .request({ permissions: ["management", "offscreen"] })
      .catch(() => chrome.permissions.request({ permissions: ["management"] }));
    void reqPromise
      .then(async (granted) => {
        await refreshExtensionPermissionState();
        flash(granted ? "Extensions access granted" : "Extensions permission was not granted");
      })
      .catch(() => {
        flash("Could not request extensions permission");
      })
      .finally(() => {
        extPermBusy = false;
        extPermBtn.disabled = false;
        if (triggerBtn) triggerBtn.disabled = false;
      });
  };

  extPermBtn.addEventListener("click", () => {
    if (extPermBusy) return;
    if (!extPermissionGranted) {
      requestManagementPermissionSync();
      return;
    }
    if (!isManagementPermissionOptional()) {
      return;
    }

    if (typeof chrome.permissions?.remove !== "function") {
      flash("Optional permissions API is unavailable");
      return;
    }
    extPermBusy = true;
    extPermBtn.disabled = true;
    const removePromise = chrome.permissions
      .remove({ permissions: ["management", "offscreen"] })
      .then((removed) =>
        removed ? true : chrome.permissions.remove({ permissions: ["management"] }),
      )
      .catch(() => chrome.permissions.remove({ permissions: ["management"] }));
    void removePromise
      .then(async (removed) => {
        await refreshExtensionPermissionState();
        flash(removed ? "Revoked extensions access" : "Extensions access is still active");
      })
      .catch(() => {
        flash("Could not revoke extensions permission");
      })
      .finally(() => {
        extPermBusy = false;
        extPermBtn.disabled = false;
      });
  });

  // 4-Pill Internal Sub-Tab Bar (WAI-ARIA 1.2 tablist / tab / tabpanel)
  const extPinnedBadge = el(
    "span",
    {
      className: "ext-subtab-badge",
      id: "hb-ext-pinned-badge",
    },
    uiLabel("0"),
  );
  const extProfilesBadge = el(
    "span",
    {
      className: "ext-subtab-badge",
      id: "hb-ext-profiles-badge",
    },
    uiLabel("0"),
  );
  const extBridgeDot = el("span", {
    className: "ext-bridge-dot",
    id: "hb-ext-bridge-dot",
    dataset: { status: "idle" },
    attrs: { "aria-hidden": "true" },
  });

  const extSubTabsBar = el("div", {
    className: "ext-subtabs",
    id: "hb-ext-subtabs",
    attrs: { role: "tablist", "aria-label": "Extensions settings sections" },
  });

  const extSubTabBtns = new Map<ExtSubTabId, HTMLButtonElement>();
  const extSubPanels = new Map<ExtSubTabId, HTMLElement>();
  const extSubPanelCrumbs = new Map<ExtSubTabId, HTMLElement>();

  const makeExtSubPanel = (subId: ExtSubTabId): HTMLElement => {
    const crumb = el(
      "div",
      {
        className: "ext-subpanel-search-crumb",
        attrs: { hidden: "" },
      },
      uiLabel(EXT_SUBTAB_CRUMBS[subId]),
    );
    const panel = el(
      "div",
      {
        className: "ext-subpanel",
        id: `hb-ext-panel-${subId}`,
        dataset: { subpanel: subId },
        attrs: {
          role: "tabpanel",
          "aria-labelledby": `hb-ext-tab-${subId}`,
        },
      },
      crumb,
    );
    extSubPanels.set(subId, panel);
    extSubPanelCrumbs.set(subId, crumb);
    return panel;
  };

  const extGeneralPanel = makeExtSubPanel("general");
  const extPinnedPanel = makeExtSubPanel("pinned");
  const extProfilesPanel = makeExtSubPanel("profiles");
  const extBridgePanel = makeExtSubPanel("bridge");

  const setActiveExtSubTab = (subId: ExtSubTabId, updateHash = false) => {
    activeExtSubTab = subId;
    for (const [id, btn] of extSubTabBtns) {
      const selected = id === subId;
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
    }
    if (!appEl.dataset.searching) {
      for (const [id, panel] of extSubPanels) {
        panel.hidden = id !== subId;
      }
    }
    if (updateHash) {
      const nextHash = subId === "general" ? "#extensions" : `#extensions/${subId}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    }
  };

  const extSubTabDefs: ReadonlyArray<{
    id: ExtSubTabId;
    label: string;
    extra?: HTMLElement;
  }> = [
    { id: "general", label: "General & Pills" },
    { id: "pinned", label: "Pinned & Shortcuts", extra: extPinnedBadge },
    { id: "profiles", label: "Profiles", extra: extProfilesBadge },
    { id: "bridge", label: "Native Bridge", extra: extBridgeDot },
  ];

  for (let i = 0; i < extSubTabDefs.length; i++) {
    const def = extSubTabDefs[i];
    if (!def) continue;
    const selected = def.id === activeExtSubTab;
    const btn = el(
      "button",
      {
        className: "ext-subtab-btn",
        id: `hb-ext-tab-${def.id}`,
        type: "button",
        attrs: {
          role: "tab",
          "aria-selected": selected ? "true" : "false",
          "aria-controls": `hb-ext-panel-${def.id}`,
          tabindex: selected ? "0" : "-1",
        },
        on: {
          click: () => setActiveExtSubTab(def.id, true),
        },
      },
      uiLabel(def.label),
      def.extra ?? null,
    ) as HTMLButtonElement;

    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight") {
        nextIdx = (i + 1) % EXT_SUBTAB_ORDER.length;
      } else if (ev.key === "ArrowLeft") {
        nextIdx = (i - 1 + EXT_SUBTAB_ORDER.length) % EXT_SUBTAB_ORDER.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = EXT_SUBTAB_ORDER.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextId = EXT_SUBTAB_ORDER[nextIdx];
        if (nextId) {
          setActiveExtSubTab(nextId, true);
          extSubTabBtns.get(nextId)?.focus();
        }
      }
    });

    extSubTabBtns.set(def.id, btn);
    extSubTabsBar.appendChild(btn);
  }

  const extensionsCard = el(
    "section",
    { className: "card", id: "hb-extensions-card" },
    el(
      "div",
      { className: "card-head" },
      el("h2", { text: "Hover-Expanding Extensions" }),
      el("span", {
        className: "card-sub",
        text: "Bar pills, shortcuts, profiles & optional native launch bridge",
      }),
    ),
    extPermBanner,
    extSubTabsBar,
    extGeneralPanel,
    extPinnedPanel,
    extProfilesPanel,
    extBridgePanel,
  );
  builders.registerCard(
    "extensions",
    extensionsCard,
    "extensions hover expand puzzle addons management enable disable corner permission grant revoke grid list sort pinned pills shortcuts chord recorder profiles minimal exact additive native bridge macos linux windows installer",
  );

  // --------------------------------------------------------------------------
  // Sub-Tab 1: General & Pills (#hb-ext-panel-general)
  // --------------------------------------------------------------------------
  extGeneralPanel.appendChild(
    builders.makeToggleRow(
      "extensions",
      extensionsCard,
      "Show Extensions Icon on Bar",
      "Show the Extensions puzzle button on the right side of Hover Bar.",
      "showExtensionsButton",
      {
        icon: makePuzzleSvg(14),
        extSubPanel: "general",
        dynamicDesc: (s) =>
          s.showExtensionsButton
            ? "Visible on the right side of Hover Bar — hover or click to view installed extensions."
            : "Hidden on the bar — access Extensions anytime via the bar's right-click menu or top-right corner hover.",
        keywords: "extensions hover expand puzzle addons management bar icon right click menu",
      },
    ),
  );
  extGeneralPanel.appendChild(
    builders.makeToggleRow(
      "extensions",
      extensionsCard,
      "Expand List on Hover",
      "Hovering the Extensions icon expands your installed extensions list automatically (click to pin).",
      "extensionsExpandOnHover",
      {
        extSubPanel: "general",
        isDimmed: (s) => !s.showExtensionsButton,
        dynamicDesc: (s) =>
          s.showExtensionsButton
            ? "Hovering the Extensions icon expands your installed extensions list automatically (click to pin)."
            : 'Enable "Show Extensions Icon on Bar" to hover-expand from the bar button.',
        keywords: "extensions expand list on hover auto open puzzle dropdown",
      },
    ),
  );
  extGeneralPanel.appendChild(
    builders.makeToggleRow(
      "extensions",
      extensionsCard,
      "Top-Right Corner Hover Trigger",
      "Hovering the top-right corner of any page reveals Hover Bar with the Extensions List expanded immediately.",
      "extensionsCornerHover",
      {
        extSubPanel: "general",
        keywords: "extensions corner hover top right trigger hot corner reveal immediate",
      },
    ),
  );
  extGeneralPanel.appendChild(
    builders.makeSegmentedRow(
      "extensions",
      extensionsCard,
      "Extensions Layout",
      "Choose a detailed list with quick toggles or a compact multi-column icon grid.",
      "extensionsViewMode",
      [
        ["list", "List"],
        ["grid", "Compact Grid"],
      ],
      {
        extSubPanel: "general",
        keywords: "extensions layout view mode list compact grid tiles",
      },
    ),
  );
  extGeneralPanel.appendChild(
    builders.makeToggleRow(
      "extensions",
      extensionsCard,
      "Show Disabled Extensions",
      "Include disabled extensions in the list so you can re-enable them in one click.",
      "extensionsShowDisabled",
      {
        extSubPanel: "general",
        keywords: "extensions show disabled inactive toggle enable disable",
      },
    ),
  );
  extGeneralPanel.appendChild(
    builders.makeSegmentedRow(
      "extensions",
      extensionsCard,
      "Sort Order",
      "Keep enabled extensions grouped at the top or sort all extensions alphabetically.",
      "extensionsSortMode",
      [
        ["enabled-first", "Enabled First"],
        ["az", "A–Z"],
      ],
      {
        extSubPanel: "general",
        keywords: "extensions sort order enabled first alphabetical a-z",
      },
    ),
  );

  // Pinned Bar Pills & Click Behavior group
  extGeneralPanel.appendChild(
    el("div", { className: "group-label", text: "Pinned Bar Pills & Click Behavior" }),
  );
  extGeneralPanel.appendChild(
    builders.makeToggleRow(
      "extensions",
      extensionsCard,
      "Show Pinned Extensions on Bar",
      "Display your top pinned extensions as quick-launch icon pills right on Hover Bar.",
      "showPinnedExtensionsOnBar",
      {
        extSubPanel: "general",
        keywords: "pinned extensions bar pills quick launch strip favorite star icons",
      },
    ),
  );
  extGeneralPanel.appendChild(
    builders.makeRangeRow(
      "extensions",
      extensionsCard,
      "Max Pinned Bar Icons",
      "Maximum pinned extension pills shown directly on the bar (additional pinned items stay at the top of the dropdown).",
      "pinnedBarMaxCount",
      MIN_PINNED_BAR_COUNT,
      MAX_PINNED_BAR_COUNT,
      1,
      "",
      {
        extSubPanel: "general",
        formatValue: (v) => `${v} icons`,
        isDimmed: (s) => !s.showPinnedExtensionsOnBar,
        dynamicDesc: (s) =>
          s.showPinnedExtensionsOnBar
            ? "Maximum pinned extension pills shown directly on the bar (extra pinned items stay at the top of the dropdown)."
            : 'Enable "Show Pinned Extensions on Bar" to display pinned icon pills on the bar.',
        keywords: "max pinned bar icons count limit pills strip extensions",
      },
    ),
  );
  extGeneralPanel.appendChild(
    builders.makeSegmentedRow(
      "extensions",
      extensionsCard,
      "Default Row & Pill Click Action",
      "Choose what happens when you left-click a pinned bar pill or extension row.",
      "extensionClickAction",
      [
        ["smart", "Smart Launch"],
        ["toggle", "Toggle On/Off"],
        ["options", "Open Options"],
      ],
      {
        extSubPanel: "general",
        dynamicDesc: (s) => {
          if (s.extensionClickAction === "toggle") {
            return "Left-clicking toggles the extension enabled or disabled immediately.";
          }
          if (s.extensionClickAction === "options") {
            return "Left-clicking opens the extension's options page (or details page if none exists).";
          }
          return "Triggers the assigned shortcut via Native Bridge when active, otherwise opens options or toggles.";
        },
        keywords: "default row pill click action smart launch toggle options shortcut trigger",
      },
    ),
  );

  // --------------------------------------------------------------------------
  // Sub-Tab 2: Pinned & Shortcuts (#hb-ext-panel-pinned)
  // --------------------------------------------------------------------------
  const makePermissionGateBox = (desc: string): HTMLElement => {
    const ctaBtn = el(
      "button",
      {
        className: "btn btn-primary btn-sm",
        type: "button",
      },
      uiLabel("Enable Extensions Access"),
    ) as HTMLButtonElement;
    // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request synchronously
    ctaBtn.addEventListener("click", () => {
      requestManagementPermissionSync(ctaBtn);
    });
    return el(
      "div",
      { className: "ext-perm-gate" },
      el(
        "div",
        { className: "ext-perm-gate-icon", attrs: { "aria-hidden": "true" } },
        makePuzzleSvg(20),
      ),
      el(
        "div",
        { className: "ext-perm-gate-copy" },
        el("strong", { text: "Extensions Access Required" }),
        el("p", { text: desc }),
      ),
      ctaBtn,
    );
  };

  const extPinnedGate = makePermissionGateBox(
    "Grant the optional Chrome extensions permission to pin favorite extensions to Hover Bar, reorder bar pills, and record keyboard shortcut badges.",
  );

  let pinnedFilterQuery = "";
  let pinnedOnlyFilter = false;
  let unpinAllBusy = false;

  const pinnedFilterInput = el("input", {
    className: "ext-pinned-filter",
    id: "hb-ext-pinned-filter",
    type: "search",
    attrs: {
      placeholder: "Filter extensions…",
      "aria-label": "Filter extensions for pinning and shortcuts",
      autocomplete: "off",
    },
  }) as HTMLInputElement;

  const pinnedOnlyBtn = el(
    "button",
    {
      className: "chip-toggle chip-toggle-sm",
      id: "hb-ext-pinned-only-btn",
      type: "button",
      attrs: { "aria-pressed": "false" },
    },
    uiLabel("Pinned only"),
  ) as HTMLButtonElement;

  const openChromeShortcutsBtn = el(
    "button",
    {
      className: "btn btn-sm",
      id: "hb-ext-open-shortcuts-btn",
      type: "button",
      title: "Open chrome://extensions/shortcuts to view or bind native extension shortcuts",
      on: {
        click: () => {
          void sendBg<{ ok: boolean }>({
            type: "OPEN_EXTENSIONS_PAGE",
            tab: "shortcuts",
          }).catch(() => {
            flash("Open chrome://extensions/shortcuts in a new tab");
          });
        },
      },
    },
    uiLabel("Chrome Shortcuts"),
    makeExternalLinkSvg(12),
  ) as HTMLButtonElement;

  const pinnedStatusEl = el("span", {
    className: "ext-pinned-status",
    id: "hb-ext-pinned-status",
    attrs: { "aria-live": "polite" },
    text: "0 pinned extensions",
  });

  const unpinAllBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      attrs: { disabled: "" },
    },
    uiLabel("Unpin All"),
  ) as HTMLButtonElement;

  const pinnedListEl = el("div", {
    className: "ext-pinned-list",
    id: "hb-ext-pinned-list",
    attrs: { role: "list", "aria-label": "Installed extensions for pinning and shortcuts" },
  });

  const extPinnedBody = el(
    "div",
    { className: "ext-subpanel-body", attrs: { hidden: "" } },
    el(
      "div",
      { className: "ext-manage-toolbar" },
      pinnedFilterInput,
      el("div", { className: "ext-manage-toolbar-actions" }, pinnedOnlyBtn, openChromeShortcutsBtn),
    ),
    el("div", { className: "ext-summary-strip" }, pinnedStatusEl, unpinAllBtn),
    el("p", {
      className: "ext-helper-note",
      text: "Record the same shortcut you set in Chrome Extensions Shortcuts to show keycap badges on Hover Bar and launch extensions in 1 click via the Native Bridge.",
    }),
    pinnedListEl,
  );

  extPinnedPanel.appendChild(extPinnedGate);
  extPinnedPanel.appendChild(extPinnedBody);

  const stopActiveShortcutRecorder = () => {
    if (!activeShortcutRecorderBtn) return;
    const prevBtn = activeShortcutRecorderBtn;
    activeShortcutRecorderBtn = null;
    prevBtn.dataset.recording = "false";
  };

  let renderPinnedAndShortcutsList = () => {};

  pinnedFilterInput.addEventListener("input", () => {
    pinnedFilterQuery = pinnedFilterInput.value;
    renderPinnedAndShortcutsList();
  });

  pinnedOnlyBtn.addEventListener("click", () => {
    pinnedOnlyFilter = !pinnedOnlyFilter;
    pinnedOnlyBtn.setAttribute("aria-pressed", pinnedOnlyFilter ? "true" : "false");
    renderPinnedAndShortcutsList();
  });

  type PinnedFocusTarget = {
    extId: string;
    control: "star" | "reorder-up" | "reorder-down" | "recorder" | "clear";
  };
  let pendingPinnedFocus: PinnedFocusTarget | null = null;

  const capturePinnedFocusFromDom = (): PinnedFocusTarget | null => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !pinnedListEl.contains(active)) {
      return null;
    }
    const row = active.closest<HTMLElement>(".ext-manage-row[data-ext-id]");
    const extId = row?.dataset.extId;
    if (!extId) return null;
    if (active.classList.contains("ext-pin-star-btn")) {
      return { extId, control: "star" };
    }
    if (active.classList.contains("ext-reorder-btn")) {
      return { extId, control: active.dataset.dir === "down" ? "reorder-down" : "reorder-up" };
    }
    if (active.classList.contains("ext-kbd-recorder")) {
      return { extId, control: "recorder" };
    }
    if (active.classList.contains("ext-kbd-clear-btn")) {
      return { extId, control: "clear" };
    }
    return { extId, control: "star" };
  };

  const restorePinnedFocus = (target: PinnedFocusTarget | null) => {
    if (!target) return;
    const rows = Array.from(pinnedListEl.querySelectorAll<HTMLElement>(".ext-manage-row"));
    const matchRow = rows.find((r) => r.dataset.extId === target.extId);
    const focusIfFocusable = (btn: HTMLButtonElement | null | undefined): boolean => {
      if (!btn || btn.hidden || btn.disabled) return false;
      btn.focus();
      return true;
    };

    if (matchRow) {
      if (target.control === "star") {
        if (focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-pin-star-btn"))) {
          return;
        }
      } else if (target.control === "reorder-up" || target.control === "reorder-down") {
        const preferredDir = target.control === "reorder-up" ? "up" : "down";
        const fallbackDir = preferredDir === "up" ? "down" : "up";
        if (
          focusIfFocusable(
            matchRow.querySelector<HTMLButtonElement>(
              `.ext-reorder-btn[data-dir="${preferredDir}"]`,
            ),
          ) ||
          focusIfFocusable(
            matchRow.querySelector<HTMLButtonElement>(
              `.ext-reorder-btn[data-dir="${fallbackDir}"]`,
            ),
          )
        ) {
          return;
        }
      } else if (target.control === "recorder") {
        if (focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-kbd-recorder"))) {
          return;
        }
      } else if (target.control === "clear") {
        if (
          focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-kbd-clear-btn")) ||
          focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-kbd-recorder"))
        ) {
          return;
        }
      }
      if (focusIfFocusable(matchRow.querySelector<HTMLButtonElement>(".ext-pin-star-btn"))) {
        return;
      }
    }

    const firstRowStar = pinnedListEl.querySelector<HTMLButtonElement>(".ext-pin-star-btn");
    if (focusIfFocusable(firstRowStar)) return;
    pinnedFilterInput.focus();
  };

  unpinAllBtn.addEventListener("click", async () => {
    if (unpinAllBusy || !extensionsState || extensionsState.pinnedExtensionIds.length === 0) return;
    const hadFocus = document.activeElement === unpinAllBtn;
    unpinAllBusy = true;
    unpinAllBtn.disabled = true;
    try {
      await sendBg<{ ok: true; pinnedExtensionIds: string[] }>({
        type: "CLEAR_PINNED_EXTENSIONS",
      });
      await refreshExtensionPermissionState();
      flash("Unpinned all extensions");
      if (hadFocus) {
        const firstStar = pinnedListEl.querySelector<HTMLButtonElement>(
          ".ext-pin-star-btn:not(:disabled)",
        );
        (firstStar ?? pinnedFilterInput).focus();
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not unpin all extensions");
    } finally {
      unpinAllBusy = false;
      renderPinnedAndShortcutsList();
    }
  });

  renderPinnedAndShortcutsList = () => {
    const settings = getSettings();
    const focusTarget = pendingPinnedFocus ?? capturePinnedFocusFromDom();
    pendingPinnedFocus = null;
    stopActiveShortcutRecorder();
    extPinnedGate.hidden = extPermissionGranted;
    extPinnedBody.hidden = !extPermissionGranted;
    if (!extPermissionGranted || !extensionsState) return;

    const others = extensionsState.items.filter((item) => !item.isSelf);
    const byId = new Map<string, InstalledExtensionInfo>(others.map((it) => [it.id, it]));
    const pinnedOrder = extensionsState.pinnedExtensionIds.filter((id) => byId.has(id));
    const pinnedIndexMap = new Map<string, number>(pinnedOrder.map((id, idx) => [id, idx]));
    const shortcutsMap = extensionsState.extensionShortcuts;
    const shortcutCount = Object.keys(shortcutsMap).length;

    const onBarCount = settings.showPinnedExtensionsOnBar
      ? Math.min(pinnedOrder.length, settings.pinnedBarMaxCount)
      : 0;
    pinnedStatusEl.textContent = settings.showPinnedExtensionsOnBar
      ? `${pinnedOrder.length} / ${MAX_PINNED_EXTENSIONS} pinned (${onBarCount} on bar) · ${shortcutCount} shortcut${shortcutCount === 1 ? "" : "s"}`
      : `${pinnedOrder.length} / ${MAX_PINNED_EXTENSIONS} pinned (bar pills hidden) · ${shortcutCount} shortcut${shortcutCount === 1 ? "" : "s"}`;
    unpinAllBtn.disabled = unpinAllBusy || pinnedOrder.length === 0;

    // Pinned first in exact pinnedExtensionIds order, then unpinned A–Z
    const pinnedItems: InstalledExtensionInfo[] = [];
    for (const id of pinnedOrder) {
      const ext = byId.get(id);
      if (ext) pinnedItems.push(ext);
    }
    const unpinnedItems = others
      .filter((ext) => !pinnedIndexMap.has(ext.id))
      .sort((a, b) => a.name.localeCompare(b.name));

    const combined = pinnedOnlyFilter ? pinnedItems : [...pinnedItems, ...unpinnedItems];
    const q = pinnedFilterQuery.trim().toLowerCase();
    const filtered = q
      ? combined.filter(
          (ext) =>
            ext.name.toLowerCase().includes(q) ||
            ext.shortName.toLowerCase().includes(q) ||
            (shortcutsMap[ext.id] ?? "").toLowerCase().includes(q),
        )
      : combined;

    clearNode(pinnedListEl);

    if (filtered.length === 0) {
      pinnedListEl.appendChild(
        el("div", {
          className: "ext-empty-state",
          attrs: { role: "listitem" },
          text:
            others.length === 0
              ? "No other extensions are installed in this browser profile."
              : pinnedOnlyFilter && pinnedOrder.length === 0
                ? "No pinned extensions yet. Click the star next to any extension to pin it to Hover Bar."
                : "No extensions match your filter.",
        }),
      );
      restorePinnedFocus(focusTarget);
      return;
    }

    const canReorder = !q && pinnedOrder.length > 1;
    const atPinCap = pinnedOrder.length >= MAX_PINNED_EXTENSIONS;

    for (const ext of filtered) {
      const pinIdx = pinnedIndexMap.get(ext.id);
      const isPinned = pinIdx !== undefined;
      const onBar =
        isPinned && settings.showPinnedExtensionsOnBar && pinIdx < settings.pinnedBarMaxCount;
      const savedChord = Object.hasOwn(shortcutsMap, ext.id) ? shortcutsMap[ext.id] : undefined;
      const parsedSaved = savedChord ? parseShortcutChord(savedChord) : null;

      const starBtn = el(
        "button",
        {
          className: "ext-pin-star-btn",
          type: "button",
          title: isPinned
            ? `Unpin ${ext.name}`
            : atPinCap
              ? `Maximum of ${MAX_PINNED_EXTENSIONS} pinned extensions reached`
              : `Pin ${ext.name} to Hover Bar`,
          attrs: {
            "aria-pressed": isPinned ? "true" : "false",
            "aria-label": isPinned ? `Unpin ${ext.name}` : `Pin ${ext.name}`,
          },
          on: {
            click: async () => {
              if (!isPinned && atPinCap) {
                flash(`Maximum of ${MAX_PINNED_EXTENSIONS} pinned extensions reached`);
                return;
              }
              pendingPinnedFocus = { extId: ext.id, control: "star" };
              starBtn.disabled = true;
              try {
                await sendBg({
                  type: "TOGGLE_PIN_EXTENSION",
                  id: ext.id,
                  pinned: !isPinned,
                });
                await refreshExtensionPermissionState();
                flash(isPinned ? `Unpinned ${ext.shortName}` : `Pinned ${ext.shortName}`);
              } catch (err) {
                pendingPinnedFocus = null;
                flash(err instanceof Error ? err.message : "Could not update pin state");
                starBtn.disabled = false;
              }
            },
          },
        },
        makeStarSvg(isPinned, 14),
      ) as HTMLButtonElement;
      if (!isPinned && atPinCap) {
        starBtn.disabled = true;
      }

      const reorderGroup = isPinned
        ? el(
            "div",
            { className: "ext-reorder-btns" },
            el(
              "button",
              {
                className: "ext-reorder-btn",
                type: "button",
                title: `Move ${ext.name} up`,
                dataset: { dir: "up" },
                attrs: {
                  "aria-label": `Move ${ext.name} up`,
                  ...(!canReorder || pinIdx === 0 ? { disabled: "" } : {}),
                },
                on: {
                  click: async () => {
                    if (pinIdx <= 0) return;
                    pendingPinnedFocus = { extId: ext.id, control: "reorder-up" };
                    const nextOrder = [...pinnedOrder];
                    const prev = nextOrder[pinIdx - 1];
                    const cur = nextOrder[pinIdx];
                    if (!prev || !cur) return;
                    nextOrder[pinIdx - 1] = cur;
                    nextOrder[pinIdx] = prev;
                    try {
                      await sendBg({
                        type: "REORDER_PINNED_EXTENSIONS",
                        orderedIds: nextOrder,
                      });
                      await refreshExtensionPermissionState();
                    } catch (err) {
                      pendingPinnedFocus = null;
                      flash(
                        err instanceof Error ? err.message : "Could not reorder pinned extensions",
                      );
                    }
                  },
                },
              },
              makeArrowUpSvg(11),
            ),
            el(
              "button",
              {
                className: "ext-reorder-btn",
                type: "button",
                title: `Move ${ext.name} down`,
                dataset: { dir: "down" },
                attrs: {
                  "aria-label": `Move ${ext.name} down`,
                  ...(!canReorder || pinIdx >= pinnedOrder.length - 1 ? { disabled: "" } : {}),
                },
                on: {
                  click: async () => {
                    if (pinIdx >= pinnedOrder.length - 1) return;
                    pendingPinnedFocus = { extId: ext.id, control: "reorder-down" };
                    const nextOrder = [...pinnedOrder];
                    const cur = nextOrder[pinIdx];
                    const next = nextOrder[pinIdx + 1];
                    if (!cur || !next) return;
                    nextOrder[pinIdx] = next;
                    nextOrder[pinIdx + 1] = cur;
                    try {
                      await sendBg({
                        type: "REORDER_PINNED_EXTENSIONS",
                        orderedIds: nextOrder,
                      });
                      await refreshExtensionPermissionState();
                    } catch (err) {
                      pendingPinnedFocus = null;
                      flash(
                        err instanceof Error ? err.message : "Could not reorder pinned extensions",
                      );
                    }
                  },
                },
              },
              makeArrowDownSvg(11),
            ),
          )
        : null;

      // Interactive Shortcut Chord Recorder button
      const recorderBtn = el("button", {
        className: "ext-kbd-recorder",
        type: "button",
        dataset: {
          recording: "false",
          hasShortcut: parsedSaved ? "true" : "false",
        },
      }) as HTMLButtonElement;

      const renderRecorderIdleLabel = () => {
        clearNode(recorderBtn);
        recorderBtn.dataset.recording = "false";
        if (parsedSaved) {
          const badge = formatShortcutChord(parsedSaved, { platform: uiPlatform, style: "badge" });
          const spoken = formatShortcutChord(parsedSaved, { platform: uiPlatform, style: "aria" });
          recorderBtn.appendChild(el("kbd", {}, uiLabel(badge)));
          recorderBtn.title = `Assigned shortcut: ${formatShortcutChord(parsedSaved, { platform: uiPlatform, style: "full" })} — click to change`;
          recorderBtn.setAttribute(
            "aria-label",
            `Shortcut for ${ext.name}: ${spoken}. Activate to record a new shortcut.`,
          );
        } else {
          recorderBtn.appendChild(uiLabel("Set shortcut"));
          recorderBtn.title = `Record keyboard shortcut for ${ext.name}`;
          recorderBtn.setAttribute("aria-label", `Set shortcut for ${ext.name}`);
        }
      };
      renderRecorderIdleLabel();

      const beginRecording = () => {
        if (activeShortcutRecorderBtn && activeShortcutRecorderBtn !== recorderBtn) {
          activeShortcutRecorderBtn.blur();
        }
        activeShortcutRecorderBtn = recorderBtn;
        recorderBtn.dataset.recording = "true";
        clearNode(recorderBtn);
        recorderBtn.appendChild(uiLabel("Press keys… (Esc)"));
        recorderBtn.setAttribute(
          "aria-label",
          `Recording shortcut for ${ext.name}. Press a modifier plus key, Backspace to clear, or Escape to cancel.`,
        );
      };

      const cancelRecording = () => {
        if (activeShortcutRecorderBtn === recorderBtn) {
          activeShortcutRecorderBtn = null;
        }
        renderRecorderIdleLabel();
      };

      recorderBtn.addEventListener("click", () => {
        if (recorderBtn.dataset.recording === "true") {
          cancelRecording();
        } else {
          beginRecording();
        }
      });

      recorderBtn.addEventListener("blur", () => {
        if (recorderBtn.dataset.recording === "true") {
          cancelRecording();
        }
      });

      recorderBtn.addEventListener("keydown", (ev) => {
        if (recorderBtn.dataset.recording !== "true") {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            beginRecording();
          }
          return;
        }

        // Allow Tab / Shift+Tab to exit recording and traverse focus cleanly (WCAG 2.1.2 No Keyboard Trap)
        if (ev.key === "Tab") {
          cancelRecording();
          return;
        }

        ev.preventDefault();
        ev.stopPropagation();

        if (ev.key === "Escape") {
          cancelRecording();
          return;
        }

        if (
          (ev.key === "Backspace" || ev.key === "Delete") &&
          !ev.ctrlKey &&
          !ev.altKey &&
          !ev.metaKey &&
          !ev.shiftKey
        ) {
          cancelRecording();
          if (!parsedSaved) return;
          pendingPinnedFocus = { extId: ext.id, control: "recorder" };
          void sendBg<{ ok: true; id: string; chord: string | null }>({
            type: "SET_EXTENSION_SHORTCUT",
            id: ext.id,
            chord: null,
          })
            .then(async () => {
              await refreshExtensionPermissionState();
              flash(`Cleared shortcut for ${ext.shortName}`);
            })
            .catch((err) => {
              pendingPinnedFocus = null;
              flash(err instanceof Error ? err.message : "Could not clear shortcut");
            });
          return;
        }

        const rawChord = chordFromKeyboardEvent(ev);
        if (!rawChord) {
          return;
        }

        const safety = isSafeExtensionShortcut(rawChord, ownHoverBarChords);
        if (!safety.safe) {
          flash(safety.message);
          return;
        }

        const canonical = safety.chord.canonical;
        const formatted = formatShortcutChord(safety.chord, {
          platform: uiPlatform,
          style: "badge",
        });
        cancelRecording();
        pendingPinnedFocus = { extId: ext.id, control: "recorder" };

        void sendBg<{
          ok: true;
          id: string;
          chord: string | null;
          extensionShortcuts: Record<string, string>;
          clearedConflictId?: string;
        }>({
          type: "SET_EXTENSION_SHORTCUT",
          id: ext.id,
          chord: canonical,
          force: true,
        })
          .then(async (res) => {
            const conflictName = res.clearedConflictId
              ? (byId.get(res.clearedConflictId)?.shortName ?? "another extension")
              : null;
            await refreshExtensionPermissionState();
            flash(
              conflictName
                ? `Assigned ${formatted} to ${ext.shortName} (cleared from ${conflictName})`
                : `Assigned ${formatted} to ${ext.shortName}`,
            );
          })
          .catch((err) => {
            pendingPinnedFocus = null;
            flash(err instanceof Error ? err.message : "Could not save shortcut");
          });
      });

      const clearKbdBtn = el(
        "button",
        {
          className: "ext-kbd-clear-btn",
          type: "button",
          title: `Clear shortcut for ${ext.name}`,
          attrs: {
            "aria-label": `Clear shortcut for ${ext.name}`,
            ...(parsedSaved ? {} : { hidden: "" }),
          },
          on: {
            click: async () => {
              pendingPinnedFocus = { extId: ext.id, control: "clear" };
              try {
                await sendBg({
                  type: "SET_EXTENSION_SHORTCUT",
                  id: ext.id,
                  chord: null,
                });
                await refreshExtensionPermissionState();
                flash(`Cleared shortcut for ${ext.shortName}`);
              } catch (err) {
                pendingPinnedFocus = null;
                flash(err instanceof Error ? err.message : "Could not clear shortcut");
              }
            },
          },
        },
        makeCloseSvg(11),
      );

      const placementBadge = isPinned
        ? el(
            "span",
            {
              className: "ext-bar-badge",
              dataset: { placement: onBar ? "bar" : "dropdown" },
            },
            uiLabel(onBar ? "On Bar" : "Dropdown only"),
          )
        : null;

      const rowEl = el(
        "div",
        {
          className: "ext-manage-row",
          dataset: {
            extId: ext.id,
            pinned: isPinned ? "true" : "false",
            enabled: ext.enabled ? "true" : "false",
          },
          attrs: { role: "listitem" },
        },
        starBtn,
        reorderGroup,
        createExtensionIconNode(ext, 20, "ext-manage-icon"),
        el(
          "div",
          { className: "ext-manage-info" },
          el("span", { className: "ext-manage-name", text: ext.name }),
          el(
            "div",
            { className: "ext-manage-meta" },
            el("span", {
              className: "ext-manage-state",
              dataset: { enabled: ext.enabled ? "true" : "false" },
              text: ext.enabled ? "Enabled" : "Disabled",
            }),
            placementBadge,
          ),
        ),
        el("div", { className: "ext-shortcut-controls" }, recorderBtn, clearKbdBtn),
      );

      pinnedListEl.appendChild(rowEl);
    }

    restorePinnedFocus(focusTarget);
  };

  // --------------------------------------------------------------------------
  // Sub-Tab 3: Profiles (#hb-ext-panel-profiles)
  // --------------------------------------------------------------------------
  const extProfilesGate = makePermissionGateBox(
    "Grant the optional Chrome extensions permission to capture your active extension set, switch workspaces in 1 click, and undo changes within 6 seconds.",
  );

  const captureProfileBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm",
      id: "hb-ext-capture-profile-btn",
      type: "button",
    },
    makePlusSvg(12),
    uiLabel("Capture Current Active"),
  ) as HTMLButtonElement;

  const newProfileBtn = el(
    "button",
    {
      className: "btn btn-sm",
      id: "hb-ext-new-profile-btn",
      type: "button",
    },
    uiLabel("New Profile"),
  ) as HTMLButtonElement;

  const triggerProfileApply = async (
    req: { profileId?: string; preset?: "minimal" | "all-on" },
    busyBtn?: HTMLButtonElement,
  ) => {
    if (busyBtn) busyBtn.disabled = true;
    try {
      const res = await sendBg<ApplyExtensionProfileResult>({
        type: "APPLY_EXTENSION_PROFILE",
        profileId: req.profileId,
        preset: req.preset,
      });
      await refreshExtensionPermissionState();
      const parts: string[] = [];
      if (res.enabledCount > 0) parts.push(`${res.enabledCount} on`);
      if (res.disabledCount > 0) parts.push(`${res.disabledCount} off`);
      const summary = parts.length > 0 ? parts.join(", ") : "no changes needed";

      if (res.undoId) {
        const undoId = res.undoId;
        flash(`Applied "${res.profileName}" (${summary})`, {
          durationMs: 6000,
          actionLabel: "Undo",
          onAction: () => {
            void sendBg<UndoExtensionProfileResult>({
              type: "UNDO_EXTENSION_PROFILE",
              undoId,
            })
              .then(async (undoRes) => {
                await refreshExtensionPermissionState();
                if (undoRes.ok) {
                  flash(
                    `Undid "${res.profileName}" (restored ${undoRes.restoredCount} extension${undoRes.restoredCount === 1 ? "" : "s"})`,
                  );
                } else {
                  flash("Undo window expired");
                }
              })
              .catch((err) => {
                flash(err instanceof Error ? err.message : "Could not undo profile switch");
              });
          },
        });
      } else {
        flash(`"${res.profileName}" already active (${summary})`);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not apply extension profile");
    } finally {
      if (busyBtn) busyBtn.disabled = false;
    }
  };

  const minimalPresetBtn = el(
    "button",
    {
      className: "btn btn-sm",
      id: "hb-ext-preset-minimal-btn",
      type: "button",
      title: "Disable all non-policy extensions except Hover Bar (with 6s Undo)",
      on: {
        click: () => {
          void triggerProfileApply({ preset: "minimal" }, minimalPresetBtn);
        },
      },
    },
    uiLabel("Minimal — All Off"),
  ) as HTMLButtonElement;

  const allOnPresetBtn = el(
    "button",
    {
      className: "btn btn-sm",
      id: "hb-ext-preset-allon-btn",
      type: "button",
      title: "Enable all installed extensions (with 6s Undo)",
      on: {
        click: () => {
          void triggerProfileApply({ preset: "all-on" }, allOnPresetBtn);
        },
      },
    },
    uiLabel("Restore All On"),
  ) as HTMLButtonElement;

  // Inline Profile Editor (#hb-ext-profile-editor, [hidden] by default)
  let editorProfileId: string | null = null;
  let editorIcon: ExtensionProfileIcon = "layers";
  let editorMode: ExtensionProfileMode = "exact";
  let editorSelectedIds = new Set<string>();
  let editorFilterQuery = "";

  const editorHeadingEl = el("h3", { className: "ext-editor-title", text: "New Profile" });
  const editorNameInput = el("input", {
    className: "ext-editor-name-input",
    id: "hb-ext-profile-name-input",
    type: "text",
    attrs: {
      maxlength: "48",
      placeholder: "e.g., Dev Mode, Focus, Design",
      "aria-label": "Profile name",
      autocomplete: "off",
    },
  }) as HTMLInputElement;

  const iconPickerBtns = new Map<ExtensionProfileIcon, HTMLButtonElement>();
  const iconPickerGroup = el("div", {
    className: "ext-icon-picker",
    attrs: { role: "radiogroup", "aria-label": "Profile icon" },
  });

  const setEditorIcon = (nextIcon: ExtensionProfileIcon) => {
    editorIcon = nextIcon;
    let anyChecked = false;
    for (const [id, btn] of iconPickerBtns) {
      const checked = id === nextIcon;
      if (checked) anyChecked = true;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    if (!anyChecked) {
      const firstBtn = iconPickerBtns.get("layers");
      if (firstBtn) firstBtn.tabIndex = 0;
    }
  };

  for (let i = 0; i < PROFILE_PICKER_ICONS.length; i++) {
    const item = PROFILE_PICKER_ICONS[i];
    if (!item) continue;
    const btn = el(
      "button",
      {
        className: "ext-icon-choice",
        type: "button",
        title: item.label,
        attrs: {
          role: "radio",
          "aria-label": item.label,
          "aria-checked": item.id === editorIcon ? "true" : "false",
          tabindex: item.id === editorIcon ? "0" : "-1",
        },
        on: { click: () => setEditorIcon(item.id) },
      },
      makeProfileIconSvg(item.id, 15),
    ) as HTMLButtonElement;
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % PROFILE_PICKER_ICONS.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + PROFILE_PICKER_ICONS.length) % PROFILE_PICKER_ICONS.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = PROFILE_PICKER_ICONS.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextItem = PROFILE_PICKER_ICONS[nextIdx];
        if (nextItem) {
          setEditorIcon(nextItem.id);
          iconPickerBtns.get(nextItem.id)?.focus();
        }
      }
    });
    iconPickerBtns.set(item.id, btn);
    iconPickerGroup.appendChild(btn);
  }

  const modeHintEl = el("span", {
    className: "ext-editor-mode-hint",
    text: "Enables selected extensions and disables all other extensions (Hover Bar stays on).",
  });
  const modePickerBtns = new Map<ExtensionProfileMode, HTMLButtonElement>();
  const modePickerTrack = el("div", {
    className: "seg-track",
    attrs: { role: "radiogroup", "aria-label": "Profile switch mode" },
  });

  const setEditorMode = (nextMode: ExtensionProfileMode) => {
    editorMode = nextMode;
    for (const [m, btn] of modePickerBtns) {
      const checked = m === nextMode;
      btn.setAttribute("aria-checked", checked ? "true" : "false");
      btn.tabIndex = checked ? 0 : -1;
    }
    modeHintEl.textContent =
      nextMode === "exact"
        ? "Enables selected extensions and disables all other extensions (Hover Bar stays on)."
        : "Enables selected extensions without disabling extensions that are already on.";
  };

  const modeOpts: ReadonlyArray<readonly [ExtensionProfileMode, string]> = [
    ["exact", "Exact Switch"],
    ["additive", "Additive Group"],
  ];
  for (let i = 0; i < modeOpts.length; i++) {
    const opt = modeOpts[i];
    if (!opt) continue;
    const [val, label] = opt;
    const btn = el(
      "button",
      {
        className: "seg-option",
        type: "button",
        attrs: {
          role: "radio",
          "aria-checked": val === editorMode ? "true" : "false",
          tabindex: val === editorMode ? "0" : "-1",
        },
        on: { click: () => setEditorMode(val) },
      },
      uiLabel(label),
    ) as HTMLButtonElement;
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        nextIdx = (i + 1) % modeOpts.length;
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        nextIdx = (i - 1 + modeOpts.length) % modeOpts.length;
      } else if (ev.key === "Home") {
        nextIdx = 0;
      } else if (ev.key === "End") {
        nextIdx = modeOpts.length - 1;
      }
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextOpt = modeOpts[nextIdx];
        if (nextOpt) {
          setEditorMode(nextOpt[0]);
          modePickerBtns.get(nextOpt[0])?.focus();
        }
      }
    });
    modePickerBtns.set(val, btn);
    modePickerTrack.appendChild(btn);
  }

  const editorChecklistFilter = el("input", {
    className: "ext-editor-filter",
    type: "search",
    attrs: {
      placeholder: "Filter extensions…",
      "aria-label": "Filter extensions in profile editor",
      autocomplete: "off",
    },
  }) as HTMLInputElement;
  const editorSelectedCountEl = el("span", {
    className: "ext-editor-count",
    text: "0 selected",
  });
  const editorChecklistEl = el("div", { className: "ext-profile-checklist" });

  const renderEditorChecklist = () => {
    clearNode(editorChecklistEl);
    const others = (extensionsState?.items ?? [])
      .filter((it) => !it.isSelf)
      .sort((a, b) => a.name.localeCompare(b.name));
    const q = editorFilterQuery.trim().toLowerCase();
    const filtered = q ? others.filter((it) => it.name.toLowerCase().includes(q)) : others;

    editorSelectedCountEl.textContent = `${editorSelectedIds.size} selected`;

    if (filtered.length === 0) {
      editorChecklistEl.appendChild(
        el("div", {
          className: "ext-empty-state",
          text: others.length === 0 ? "No other extensions installed." : "No matching extensions.",
        }),
      );
      return;
    }

    for (const ext of filtered) {
      const cb = el("input", { type: "checkbox" }) as HTMLInputElement;
      cb.checked = editorSelectedIds.has(ext.id);
      cb.addEventListener("change", () => {
        if (cb.checked) editorSelectedIds.add(ext.id);
        else editorSelectedIds.delete(ext.id);
        editorSelectedCountEl.textContent = `${editorSelectedIds.size} selected`;
      });

      editorChecklistEl.appendChild(
        el(
          "label",
          { className: "check-chip ext-check-chip", title: ext.name },
          cb,
          createExtensionIconNode(ext, 16, "ext-check-icon"),
          el("span", { className: "check-chip-title", text: ext.name }),
          el("span", {
            className: "check-chip-count",
            text: ext.enabled ? "On" : "Off",
          }),
        ),
      );
    }
  };

  editorChecklistFilter.addEventListener("input", () => {
    editorFilterQuery = editorChecklistFilter.value;
    renderEditorChecklist();
  });

  const editorActiveNowBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          editorSelectedIds = new Set(
            (extensionsState?.items ?? [])
              .filter((it) => !it.isSelf && it.enabled)
              .map((it) => it.id),
          );
          renderEditorChecklist();
        },
      },
    },
    uiLabel("Active Now"),
  );
  const editorAllBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          editorSelectedIds = new Set(
            (extensionsState?.items ?? []).filter((it) => !it.isSelf).map((it) => it.id),
          );
          renderEditorChecklist();
        },
      },
    },
    uiLabel("All"),
  );
  const editorNoneBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          editorSelectedIds = new Set();
          renderEditorChecklist();
        },
      },
    },
    uiLabel("None"),
  );

  const editorCancelBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
    },
    uiLabel("Cancel"),
  ) as HTMLButtonElement;
  const editorSaveBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm",
      type: "button",
    },
    uiLabel("Save Profile"),
  ) as HTMLButtonElement;

  const profileEditorEl = el(
    "div",
    {
      className: "ext-profile-editor",
      id: "hb-ext-profile-editor",
      attrs: { hidden: "" },
    },
    editorHeadingEl,
    el(
      "div",
      { className: "ext-editor-field" },
      el("label", {
        className: "ext-editor-label",
        text: "Profile Name",
        attrs: { for: "hb-ext-profile-name-input" },
      }),
      editorNameInput,
    ),
    el(
      "div",
      { className: "ext-editor-field" },
      el("span", { className: "ext-editor-label", text: "Icon" }),
      iconPickerGroup,
    ),
    el(
      "div",
      { className: "ext-editor-field" },
      el("span", { className: "ext-editor-label", text: "Switch Mode" }),
      modePickerTrack,
      modeHintEl,
    ),
    el(
      "div",
      { className: "ext-editor-field" },
      el(
        "div",
        { className: "ext-editor-checklist-head" },
        el("span", { className: "ext-editor-label", text: "Included Extensions" }),
        editorSelectedCountEl,
      ),
      el(
        "div",
        { className: "ext-editor-checklist-tools" },
        editorChecklistFilter,
        el(
          "div",
          { className: "ext-editor-quick-btns" },
          editorActiveNowBtn,
          editorAllBtn,
          editorNoneBtn,
        ),
      ),
      editorChecklistEl,
    ),
    el("div", { className: "ext-editor-footer" }, editorCancelBtn, editorSaveBtn),
  );

  const closeProfileEditor = () => {
    profileEditorEl.hidden = true;
    editorProfileId = null;
    editorFilterQuery = "";
    editorChecklistFilter.value = "";
  };

  const openProfileEditor = (opts: {
    mode: "capture" | "new" | "edit";
    profile?: ExtensionProfile;
  }) => {
    editorFilterQuery = "";
    editorChecklistFilter.value = "";
    if (opts.mode === "edit" && opts.profile) {
      editorProfileId = opts.profile.id;
      editorHeadingEl.textContent = `Edit "${opts.profile.name}"`;
      editorNameInput.value = opts.profile.name;
      setEditorIcon(
        PROFILE_PICKER_ICONS.some((ic) => ic.id === opts.profile?.icon)
          ? opts.profile.icon
          : "layers",
      );
      setEditorMode(opts.profile.mode);
      editorSelectedIds = new Set(opts.profile.extensionIds);
    } else if (opts.mode === "capture") {
      editorProfileId = null;
      const existingCount = extensionsState?.extensionProfiles.length ?? 0;
      editorHeadingEl.textContent = "Capture Current Active Extensions";
      editorNameInput.value = `Workspace ${existingCount + 1}`;
      setEditorIcon("sparkles");
      setEditorMode("exact");
      editorSelectedIds = new Set(
        (extensionsState?.items ?? []).filter((it) => !it.isSelf && it.enabled).map((it) => it.id),
      );
    } else {
      editorProfileId = null;
      editorHeadingEl.textContent = "New Extension Profile";
      editorNameInput.value = "";
      setEditorIcon("layers");
      setEditorMode("exact");
      editorSelectedIds = new Set();
    }
    renderEditorChecklist();
    profileEditorEl.hidden = false;
    editorNameInput.focus();
    editorNameInput.select();
  };

  captureProfileBtn.addEventListener("click", () => {
    openProfileEditor({ mode: "capture" });
  });
  newProfileBtn.addEventListener("click", () => {
    openProfileEditor({ mode: "new" });
  });
  editorCancelBtn.addEventListener("click", () => closeProfileEditor());

  const saveCurrentProfile = async () => {
    const cleanName = editorNameInput.value.trim();
    if (!cleanName) {
      flash("Enter a profile name");
      editorNameInput.focus();
      return;
    }
    editorSaveBtn.disabled = true;
    try {
      const res = await sendBg<{
        ok: true;
        profile: ExtensionProfile;
        extensionProfiles: ExtensionProfile[];
      }>({
        type: "SAVE_EXTENSION_PROFILE",
        profile: {
          id: editorProfileId ?? undefined,
          name: cleanName,
          icon: editorIcon,
          mode: editorMode,
          extensionIds: Array.from(editorSelectedIds),
        },
      });
      closeProfileEditor();
      await refreshExtensionPermissionState();
      flash(`Saved profile "${res.profile.name}"`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      editorSaveBtn.disabled = false;
    }
  };

  editorSaveBtn.addEventListener("click", () => {
    void saveCurrentProfile();
  });
  editorNameInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      void saveCurrentProfile();
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      closeProfileEditor();
    }
  });

  const profilesListEl = el("div", {
    className: "ext-profiles-list",
    id: "hb-ext-profiles-list",
    attrs: { role: "list", "aria-label": "Saved extension profiles" },
  });

  const extProfilesBody = el(
    "div",
    { className: "ext-subpanel-body", attrs: { hidden: "" } },
    el(
      "div",
      { className: "ext-profiles-toolbar" },
      el("div", { className: "ext-profiles-primary-actions" }, captureProfileBtn, newProfileBtn),
      el(
        "div",
        { className: "ext-profile-quick-row" },
        el("span", { className: "ext-quick-label", text: "Quick:" }),
        minimalPresetBtn,
        allOnPresetBtn,
      ),
    ),
    profileEditorEl,
    profilesListEl,
  );

  extProfilesPanel.appendChild(extProfilesGate);
  extProfilesPanel.appendChild(extProfilesBody);

  const deleteConfirmTimers = new Map<string, number>();

  type ProfileFocusTarget = {
    profileId: string;
    action: "apply" | "edit" | "delete";
    index: number;
  };
  let pendingProfileFocus: ProfileFocusTarget | null = null;

  const captureProfileFocusFromDom = (): ProfileFocusTarget | null => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !profilesListEl.contains(active)) {
      return null;
    }
    const card = active.closest<HTMLElement>(".ext-profile-card[data-profile-id]");
    const profileId = card?.dataset.profileId;
    if (!card || !profileId) return null;
    const cards = Array.from(profilesListEl.querySelectorAll<HTMLElement>(".ext-profile-card"));
    const index = Math.max(0, cards.indexOf(card));
    const rawAction = active.dataset.action;
    const action: "apply" | "edit" | "delete" =
      rawAction === "edit" || rawAction === "delete" ? rawAction : "apply";
    return { profileId, action, index };
  };

  const restoreProfileFocus = (target: ProfileFocusTarget | null) => {
    if (!target) return;
    const cards = Array.from(profilesListEl.querySelectorAll<HTMLElement>(".ext-profile-card"));
    const focusIfFocusable = (btn: HTMLButtonElement | null | undefined): boolean => {
      if (!btn || btn.hidden || btn.disabled) return false;
      btn.focus();
      return true;
    };

    const matchCard = cards.find((c) => c.dataset.profileId === target.profileId);
    if (matchCard) {
      if (
        focusIfFocusable(
          matchCard.querySelector<HTMLButtonElement>(`button[data-action="${target.action}"]`),
        ) ||
        focusIfFocusable(matchCard.querySelector<HTMLButtonElement>('button[data-action="apply"]'))
      ) {
        return;
      }
    }

    if (cards.length > 0) {
      const nextCard = cards[Math.min(target.index, cards.length - 1)];
      if (
        focusIfFocusable(nextCard?.querySelector<HTMLButtonElement>('button[data-action="apply"]'))
      ) {
        return;
      }
    }

    if (!focusIfFocusable(captureProfileBtn)) {
      if (!focusIfFocusable(newProfileBtn)) {
        minimalPresetBtn.focus();
      }
    }
  };

  const renderProfilesPanel = () => {
    const focusTarget = pendingProfileFocus ?? captureProfileFocusFromDom();
    pendingProfileFocus = null;
    extProfilesGate.hidden = extPermissionGranted;
    extProfilesBody.hidden = !extPermissionGranted;
    if (!extPermissionGranted || !extensionsState) return;

    const profiles = extensionsState.extensionProfiles;
    const atCap = profiles.length >= MAX_EXTENSION_PROFILES;
    captureProfileBtn.disabled = atCap;
    newProfileBtn.disabled = atCap;

    if (!profileEditorEl.hidden) {
      renderEditorChecklist();
    }

    for (const timer of deleteConfirmTimers.values()) {
      window.clearTimeout(timer);
    }
    deleteConfirmTimers.clear();
    clearNode(profilesListEl);

    if (profiles.length === 0) {
      profilesListEl.appendChild(
        el("div", {
          className: "ext-empty-state",
          attrs: { role: "listitem" },
          text: 'No saved extension profiles yet. Click "Capture Current Active" to snapshot your enabled extensions for 1-click switching.',
        }),
      );
      restoreProfileFocus(focusTarget);
      return;
    }

    const nameById = new Map<string, string>(
      extensionsState.items.map((it) => [it.id, it.shortName || it.name]),
    );

    for (let profIdx = 0; profIdx < profiles.length; profIdx++) {
      const prof = profiles[profIdx];
      if (!prof) continue;
      const isActive = extensionsState.activeExtensionProfileId === prof.id;
      const previewNames = prof.extensionIds
        .map((id) => nameById.get(id))
        .filter((n): n is string => Boolean(n));
      const previewText =
        previewNames.length > 0
          ? `${previewNames.slice(0, 3).join(", ")}${previewNames.length > 3 ? ` +${previewNames.length - 3}` : ""}`
          : "No installed extensions selected";

      const applyBtn = el(
        "button",
        {
          className: isActive ? "btn btn-sm" : "btn btn-primary btn-sm",
          type: "button",
          dataset: { action: "apply" },
          on: {
            click: () => {
              pendingProfileFocus = { profileId: prof.id, action: "apply", index: profIdx };
              void triggerProfileApply({ profileId: prof.id }, applyBtn);
            },
          },
        },
        uiLabel(isActive ? "Re-apply" : "Apply"),
      ) as HTMLButtonElement;

      const editBtn = el(
        "button",
        {
          className: "btn btn-sm",
          type: "button",
          dataset: { action: "edit" },
          on: {
            click: () => {
              openProfileEditor({ mode: "edit", profile: prof });
            },
          },
        },
        uiLabel("Edit"),
      ) as HTMLButtonElement;

      const deleteBtn = el(
        "button",
        {
          className: "btn btn-sm btn-danger",
          type: "button",
          dataset: { confirming: "false", action: "delete" },
        },
        uiLabel("Delete"),
      ) as HTMLButtonElement;

      deleteBtn.addEventListener("click", async () => {
        if (deleteBtn.dataset.confirming !== "true") {
          deleteBtn.dataset.confirming = "true";
          setUiLabelText(deleteBtn, "Confirm?");
          const prevTimer = deleteConfirmTimers.get(prof.id);
          if (prevTimer !== undefined) window.clearTimeout(prevTimer);
          const timer = window.setTimeout(() => {
            deleteConfirmTimers.delete(prof.id);
            if (deleteBtn.isConnected) {
              deleteBtn.dataset.confirming = "false";
              setUiLabelText(deleteBtn, "Delete");
            }
          }, 4000);
          deleteConfirmTimers.set(prof.id, timer);
          return;
        }

        const prevTimer = deleteConfirmTimers.get(prof.id);
        if (prevTimer !== undefined) {
          window.clearTimeout(prevTimer);
          deleteConfirmTimers.delete(prof.id);
        }
        pendingProfileFocus = { profileId: prof.id, action: "delete", index: profIdx };
        deleteBtn.disabled = true;
        try {
          await sendBg({ type: "DELETE_EXTENSION_PROFILE", profileId: prof.id });
          if (editorProfileId === prof.id) closeProfileEditor();
          await refreshExtensionPermissionState();
          flash(`Deleted profile "${prof.name}"`);
        } catch (err) {
          pendingProfileFocus = null;
          flash(err instanceof Error ? err.message : "Could not delete profile");
          deleteBtn.disabled = false;
          deleteBtn.dataset.confirming = "false";
          setUiLabelText(deleteBtn, "Delete");
        }
      });

      profilesListEl.appendChild(
        el(
          "div",
          {
            className: "ext-profile-card",
            dataset: {
              profileId: prof.id,
              active: isActive ? "true" : "false",
            },
            attrs: { role: "listitem" },
          },
          el(
            "span",
            { className: "ext-profile-glyph", attrs: { "aria-hidden": "true" } },
            makeProfileIconSvg(prof.icon, 16),
          ),
          el(
            "div",
            { className: "ext-profile-info" },
            el(
              "div",
              { className: "ext-profile-title-row" },
              el("span", { className: "ext-profile-name", text: prof.name }),
              el(
                "span",
                { className: "ext-profile-mode-pill" },
                uiLabel(prof.mode === "exact" ? "Exact Switch" : "Additive"),
              ),
              isActive
                ? el("span", { className: "ext-profile-active-pill" }, uiLabel("Active"))
                : null,
            ),
            el("span", {
              className: "ext-profile-meta",
              text: `${prof.extensionIds.length} extension${prof.extensionIds.length === 1 ? "" : "s"} · ${previewText}`,
            }),
          ),
          el("div", { className: "ext-profile-actions" }, applyBtn, editBtn, deleteBtn),
        ),
      );
    }

    restoreProfileFocus(focusTarget);
  };

  // --------------------------------------------------------------------------
  // Sub-Tab 4: Native Bridge (#hb-ext-panel-bridge)
  // --------------------------------------------------------------------------
  const bridgeExplainer = el(
    "div",
    { className: "ext-bridge-explainer" },
    el("strong", { text: "1-Click Extension Popup Launch via Local Companion" }),
    el("p", {
      text: "Chrome forbids extensions from opening another extension's popup directly. On Windows (v2.0.1+), the local Rust bridge uses native Windows UI Automation to click your extension's toolbar button or Extensions menu entry with zero keyboard shortcuts required. On macOS, Linux, and Windows, it also dispatches any allowlisted shortcuts you assign.",
    }),
  );
  extBridgePanel.appendChild(bridgeExplainer);

  let syncBridgeUi = () => {};
  let runBridgePing = async (_showToast = true) => {};

  // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request synchronously before any await
  const requestNativeMessagingSync = (opts?: {
    enableSettingOnGrant?: boolean;
    revertCheckbox?: HTMLInputElement;
  }) => {
    if (bridgePermBusy) return;
    if (typeof chrome.permissions?.request !== "function") {
      if (opts?.revertCheckbox) opts.revertCheckbox.checked = false;
      flash("Optional permissions API is unavailable");
      return;
    }
    bridgePermBusy = true;
    bridgePermBtn.disabled = true;
    bridgeRevokeBtn.disabled = true;
    const reqPromise = chrome.permissions.request({ permissions: ["nativeMessaging"] });
    void reqPromise
      .then(async (granted) => {
        nativeBridgePermissionGranted = granted;
        if (granted && opts?.enableSettingOnGrant) {
          await patch({ nativeBridgeEnabled: true }, "Native Shortcut Bridge enabled");
        } else if (!granted && opts?.revertCheckbox) {
          opts.revertCheckbox.checked = false;
        }
        await refreshExtensionPermissionState();
        if (granted) {
          flash("Native Messaging permission granted");
          void runBridgePing(false);
        } else {
          flash("Native Messaging permission was not granted");
        }
      })
      .catch(() => {
        if (opts?.revertCheckbox) opts.revertCheckbox.checked = false;
        flash("Could not request Native Messaging permission");
      })
      .finally(() => {
        bridgePermBusy = false;
        syncBridgeUi();
      });
  };

  const bridgeEnableRow = builders.makeToggleRow(
    "extensions",
    extensionsCard,
    "Enable Native Shortcut Bridge",
    "Launch extension popups on click via zero-shortcut Windows UI Automation (v2.0.1+) or assigned shortcuts on any OS.",
    "nativeBridgeEnabled",
    {
      extSubPanel: "bridge",
      isDimmed: () => !nativeBridgePermissionGranted,
      dynamicDesc: (s) => {
        if (!nativeBridgePermissionGranted) {
          return "Requires optional Native Messaging permission (toggling on will prompt for permission).";
        }
        return s.nativeBridgeEnabled
          ? "Active — clicking any pinned pill or row opens its popup via Windows UI Automation (zero shortcuts) or its assigned shortcut."
          : "Disabled — shortcut badges remain visible as reference without triggering the companion.";
      },
      keywords:
        "native shortcut bridge companion host launch popup local rust nativeMessaging uia automation zero shortcut",
      onBeforeChange: (nextChecked, checkbox) => {
        if (nextChecked && !nativeBridgePermissionGranted) {
          requestNativeMessagingSync({ enableSettingOnGrant: true, revertCheckbox: checkbox });
          return true;
        }
        return false;
      },
    },
  );
  extBridgePanel.appendChild(bridgeEnableRow);

  const bridgeHealthLabel = uiLabel("Permission Needed");
  const bridgeHealthPill = el(
    "span",
    { className: "ext-perm-pill", id: "hb-bridge-health-pill", dataset: { state: "required" } },
    el("span", { className: "ext-perm-dot", attrs: { "aria-hidden": "true" } }),
    bridgeHealthLabel,
  );
  const bridgeDiagEl = el("span", {
    className: "ext-perm-summary",
    id: "hb-bridge-diag",
    attrs: { "aria-live": "polite" },
    text: "Complete the 3 quick steps below to enable 1-click extension popup launching.",
  });
  const bridgeRevokeBtn = el(
    "button",
    {
      className: "btn btn-sm btn-danger",
      id: "hb-bridge-revoke-btn",
      type: "button",
      attrs: { hidden: "" },
    },
    uiLabel("Revoke Permission"),
  ) as HTMLButtonElement;
  const bridgeBannerActions = el("div", { className: "ext-perm-actions" }, bridgeRevokeBtn);
  bridgeBannerActions.hidden = true;

  const bridgeBanner = el(
    "div",
    {
      className: "ext-perm-banner ext-bridge-banner",
      id: "hb-bridge-banner",
      dataset: { state: "required" },
    },
    el("div", { className: "ext-perm-info" }, bridgeHealthPill, bridgeDiagEl),
    bridgeBannerActions,
  );
  extBridgePanel.appendChild(bridgeBanner);

  const bridgePermBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm",
      id: "hb-bridge-perm-btn",
      type: "button",
      dataset: { state: "required" },
    },
    uiLabel("Enable Native Messaging"),
  ) as HTMLButtonElement;

  const bridgePingBtn = el(
    "button",
    {
      className: "btn btn-sm",
      id: "hb-bridge-ping-btn",
      type: "button",
      attrs: { disabled: "" },
    },
    uiLabel("Test Bridge Connection"),
  ) as HTMLButtonElement;

  // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.request synchronously
  bridgePermBtn.addEventListener("click", () => {
    if (bridgePermBusy || nativeBridgePermissionGranted) return;
    requestNativeMessagingSync({ enableSettingOnGrant: true });
  });

  // CRITICAL MV3 USER-GESTURE CONTRACT: invoke chrome.permissions.remove synchronously
  bridgeRevokeBtn.addEventListener("click", () => {
    if (bridgePermBusy || !nativeBridgePermissionGranted) return;
    if (typeof chrome.permissions?.remove !== "function") {
      flash("Optional permissions API is unavailable");
      return;
    }
    bridgePermBusy = true;
    bridgePermBtn.disabled = true;
    bridgeRevokeBtn.disabled = true;
    const removePromise = chrome.permissions.remove({ permissions: ["nativeMessaging"] });
    void removePromise
      .then(async (removed) => {
        if (removed) {
          lastBridgePing = null;
          if (getSettings().nativeBridgeEnabled) {
            await patch({ nativeBridgeEnabled: false }, "Revoked Native Messaging permission");
          } else {
            flash("Revoked Native Messaging permission");
          }
        }
        await refreshExtensionPermissionState();
      })
      .catch(() => {
        flash("Could not revoke Native Messaging permission");
      })
      .finally(() => {
        bridgePermBusy = false;
        syncBridgeUi();
      });
  });

  runBridgePing = async (showToast = true) => {
    if (bridgePingBusy || !nativeBridgePermissionGranted) return;
    bridgePingBusy = true;
    bridgePingBtn.disabled = true;
    setUiLabelText(bridgePingBtn, "Testing…");
    try {
      const res = await sendBg<NativeBridgePingResult>({ type: "PING_NATIVE_BRIDGE" });
      lastBridgePing = res;
      syncBridgeUi();
      if (showToast) {
        flash(
          res.connected
            ? `Bridge connected (${res.hostVersion ?? "ok"}${typeof res.latencyMs === "number" ? ` · ${res.latencyMs}ms` : ""})`
            : res.error || "Native bridge host is not responding",
        );
      }
    } catch (err) {
      lastBridgePing = {
        connected: false,
        permissionGranted: nativeBridgePermissionGranted,
        errorCode: "PING_ERROR",
        error: err instanceof Error ? err.message : "Could not ping native bridge",
      };
      syncBridgeUi();
      if (showToast) {
        flash(lastBridgePing.error ?? "Could not ping native bridge");
      }
    } finally {
      bridgePingBusy = false;
      setUiLabelText(bridgePingBtn, "Test Bridge Connection");
      syncBridgeUi();
    }
  };

  bridgePingBtn.addEventListener("click", () => {
    void runBridgePing(true);
  });

  // 3-Step Guided Native Bridge Setup Card
  const extensionId = chrome.runtime.id;
  let activeBridgeOs: BridgeOsTab =
    uiPlatform === "mac" ? "macos" : uiPlatform === "win" ? "windows" : "linux";

  const bridgeOsDefs: ReadonlyArray<{
    id: BridgeOsTab;
    label: string;
    installerFilename: string;
    downloadToast: string;
    buildScript: (extId: string) => string;
    installCmd: string;
    uninstallCmd: string;
    note: string;
  }> = [
    {
      id: "macos",
      label: "macOS",
      installerFilename: "Install-HoverBar-Bridge.command",
      downloadToast: "Downloaded Install-HoverBar-Bridge.command — double-click to install",
      buildScript: (extId) => buildUnixInstallerScript(extId, "macos"),
      installCmd: `./scripts/install-bridge.sh --build --extension-id ${extensionId}`,
      uninstallCmd: "./scripts/install-bridge.sh --uninstall",
      note: "Pass --build (or run cargo build --release --manifest-path crates/hoverbar-bridge/Cargo.toml first) to compile the binary. Allow hoverbar-bridge in System Settings › Privacy & Security › Accessibility if macOS prompts on first launch.",
    },
    {
      id: "linux",
      label: "Linux",
      installerFilename: "install-hoverbar-bridge.sh",
      downloadToast:
        "Downloaded install-hoverbar-bridge.sh — run with bash ~/Downloads/install-hoverbar-bridge.sh",
      buildScript: (extId) => buildUnixInstallerScript(extId, "linux"),
      installCmd: `./scripts/install-bridge.sh --build --extension-id ${extensionId}`,
      uninstallCmd: "./scripts/install-bridge.sh --uninstall",
      note: "Works on X11 sessions (Wayland/XWayland sessions are intentionally blocked for security). Pass --build (or run cargo build --release --manifest-path crates/hoverbar-bridge/Cargo.toml first) to compile the binary before installing.",
    },
    {
      id: "windows",
      label: "Windows",
      installerFilename: "Install-HoverBar-Bridge.cmd",
      downloadToast: "Downloaded Install-HoverBar-Bridge.cmd — double-click to install",
      buildScript: (extId) => buildWindowsInstallerScript(extId),
      installCmd: `.\\scripts\\install-bridge.ps1 -Build -ExtensionId ${extensionId}`,
      uninstallCmd: ".\\scripts\\install-bridge.ps1 -Uninstall",
      note: "Pass -Build (or run cargo build --release --manifest-path crates/hoverbar-bridge/Cargo.toml first) to compile the binary. Registers a per-user HKCU Native Messaging Host manifest for Chrome/Edge/Brave (no Administrator elevation needed).",
    },
  ];

  const bridgeOsTablist = el("div", {
    className: "seg-track ext-bridge-os-tabs",
    attrs: { role: "tablist", "aria-label": "Companion installer operating system" },
  });
  const bridgeOsBtns = new Map<BridgeOsTab, HTMLButtonElement>();
  const bridgeCmdCode = el("code", { className: "ext-bridge-cmd-code" });
  const bridgeOsNoteEl = el("p", { className: "ext-bridge-os-note" });
  const bridgeUninstallCode = el("code", { className: "ext-bridge-uninstall-code" });
  const bridgeInstallerFilePill = el(
    "code",
    {
      className: "bridge-installer-filename",
      id: "hb-bridge-installer-filename",
    },
    "Install-HoverBar-Bridge.cmd",
  );

  const copyToClipboard = async (text: string, okMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(okMsg);
    } catch {
      flash("Copy failed — select the text manually");
    }
  };

  const bridgeCopyIdBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          void copyToClipboard(extensionId, "Copied Extension ID");
        },
      },
    },
    makeCopySvg(12),
    uiLabel("Copy ID"),
  );

  const bridgeCopyCmdBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          const def = bridgeOsDefs.find((d) => d.id === activeBridgeOs) ?? bridgeOsDefs[0];
          if (def) void copyToClipboard(def.installCmd, `Copied ${def.label} install command`);
        },
      },
    },
    makeCopySvg(12),
    uiLabel("Copy Command"),
  );

  const bridgeCopyUninstallBtn = el(
    "button",
    {
      className: "btn btn-sm",
      type: "button",
      on: {
        click: () => {
          const def = bridgeOsDefs.find((d) => d.id === activeBridgeOs) ?? bridgeOsDefs[0];
          if (def) void copyToClipboard(def.uninstallCmd, `Copied ${def.label} uninstall command`);
        },
      },
    },
    makeCopySvg(12),
    uiLabel("Copy"),
  );

  const bridgeDownloadBtn = el(
    "button",
    {
      className: "btn btn-primary btn-sm bridge-download-btn",
      id: "hb-bridge-download-installer-btn",
      type: "button",
      on: {
        click: () => {
          const def = bridgeOsDefs.find((d) => d.id === activeBridgeOs) ?? bridgeOsDefs[0];
          if (!def) return;
          const scriptContent = def.buildScript(extensionId);
          downloadInstallerFile(def.installerFilename, scriptContent);
          flash(def.downloadToast);
        },
      },
    },
    makeDownloadSvg(14),
    uiLabel("Download 1-Click Installer"),
  ) as HTMLButtonElement;

  const makeWizardStepBadge = (stepNum: string) => {
    const numSpan = el("span", { className: "bridge-step-num-text" }, uiLabel(stepNum));
    const checkIcon = el(
      "span",
      { className: "bridge-step-check-icon", attrs: { "aria-hidden": "true" } },
      makeCheckSvg(12),
    );
    const badge = el(
      "span",
      { className: "bridge-step-badge", attrs: { "aria-hidden": "true" } },
      numSpan,
      checkIcon,
    );
    return badge;
  };

  const bridgeStep1El = el(
    "li",
    {
      className: "bridge-step",
      id: "hb-bridge-step-1",
      dataset: { completed: "false" },
    },
    makeWizardStepBadge("1"),
    el(
      "div",
      { className: "bridge-step-body" },
      el(
        "div",
        { className: "bridge-step-head" },
        el("strong", { className: "bridge-step-title", text: "Enable Native Messaging" }),
        bridgePermBtn,
      ),
      el("p", {
        className: "bridge-step-desc",
        text: "Grant Chrome's local Native Messaging permission so Hover Bar can trigger allowlisted shortcuts.",
      }),
    ),
  );

  const bridgeStep2Content = el(
    "div",
    {
      className: "bridge-step-body ext-bridge-os-panel",
      id: "hb-bridge-os-panel",
      attrs: { role: "tabpanel", "aria-labelledby": `hb-bridge-os-${activeBridgeOs}` },
    },
    el(
      "div",
      { className: "bridge-step-head" },
      el("strong", { className: "bridge-step-title", text: "Download 1-Click Installer" }),
      bridgeInstallerFilePill,
    ),
    el("div", { className: "bridge-download-row" }, bridgeDownloadBtn),
    el("p", {
      className: "bridge-step-desc",
      text: "Your Extension ID is already filled in — just download and double-click to install.",
    }),
    el(
      "div",
      { className: "ext-bridge-id-row" },
      el("span", { className: "ext-bridge-meta-label", text: "Extension ID:" }),
      el("code", { id: "hb-bridge-ext-id", className: "ext-bridge-id-code", text: extensionId }),
      bridgeCopyIdBtn,
    ),
  );

  const bridgeStep2El = el(
    "li",
    {
      className: "bridge-step",
      id: "hb-bridge-step-2",
      dataset: { completed: "false" },
    },
    makeWizardStepBadge("2"),
    bridgeStep2Content,
  );

  const bridgeStep3El = el(
    "li",
    {
      className: "bridge-step",
      id: "hb-bridge-step-3",
      dataset: { completed: "false" },
    },
    makeWizardStepBadge("3"),
    el(
      "div",
      { className: "bridge-step-body" },
      el(
        "div",
        { className: "bridge-step-head" },
        el("strong", { className: "bridge-step-title", text: "Verify Connection" }),
        bridgePingBtn,
      ),
      el("p", {
        className: "bridge-step-desc",
        text: "Run a quick local ping to confirm Chrome can reach your companion host.",
      }),
    ),
  );

  const bridgeManualDisclosure = el(
    "details",
    {
      className: "bridge-advanced-disclosure",
      id: "hb-bridge-manual-disclosure",
    },
    el(
      "summary",
      { className: "bridge-advanced-summary" },
      uiLabel("Manual / Terminal Command"),
      el(
        "span",
        { className: "bridge-advanced-chevron", attrs: { "aria-hidden": "true" } },
        makeChevronDownSvg(13),
      ),
    ),
    el(
      "div",
      { className: "bridge-advanced-body" },
      el(
        "div",
        { className: "ext-bridge-cmd-box" },
        el("pre", { className: "ext-bridge-cmd-pre" }, bridgeCmdCode),
        bridgeCopyCmdBtn,
      ),
      bridgeOsNoteEl,
      el(
        "div",
        { className: "ext-bridge-uninstall-row" },
        el("span", { className: "ext-bridge-meta-label", text: "Uninstall:" }),
        bridgeUninstallCode,
        bridgeCopyUninstallBtn,
      ),
      el("p", {
        className: "ext-bridge-security-note",
        text: `Host manifest ID: ${NATIVE_BRIDGE_HOST_NAME}. The companion communicates strictly over Chrome's local stdin/stdout Native Messaging pipe, opens zero network sockets, stores no logs, and enforces the exact same dangerous-shortcut denylist as Hover Bar.`,
      }),
    ),
  );

  const setActiveBridgeOs = (osId: BridgeOsTab) => {
    activeBridgeOs = osId;
    for (const [id, btn] of bridgeOsBtns) {
      const selected = id === osId;
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
    }
    bridgeStep2Content.setAttribute("aria-labelledby", `hb-bridge-os-${osId}`);
    const def = bridgeOsDefs.find((d) => d.id === osId) ?? bridgeOsDefs[0];
    if (def) {
      bridgeInstallerFilePill.textContent = def.installerFilename;
      bridgeDownloadBtn.title = `Download ${def.installerFilename} pre-filled with your Extension ID`;
      bridgeCmdCode.textContent = def.installCmd;
      bridgeOsNoteEl.textContent = def.note;
      bridgeUninstallCode.textContent = def.uninstallCmd;
    }
  };

  for (let i = 0; i < bridgeOsDefs.length; i++) {
    const def = bridgeOsDefs[i];
    if (!def) continue;
    const selected = def.id === activeBridgeOs;
    const btn = el(
      "button",
      {
        className: "seg-option",
        id: `hb-bridge-os-${def.id}`,
        type: "button",
        attrs: {
          role: "tab",
          "aria-selected": selected ? "true" : "false",
          "aria-controls": "hb-bridge-os-panel",
          tabindex: selected ? "0" : "-1",
        },
        on: { click: () => setActiveBridgeOs(def.id) },
      },
      uiLabel(def.label),
    ) as HTMLButtonElement;
    btn.addEventListener("keydown", (ev) => {
      let nextIdx = -1;
      if (ev.key === "ArrowRight") nextIdx = (i + 1) % bridgeOsDefs.length;
      else if (ev.key === "ArrowLeft")
        nextIdx = (i - 1 + bridgeOsDefs.length) % bridgeOsDefs.length;
      else if (ev.key === "Home") nextIdx = 0;
      else if (ev.key === "End") nextIdx = bridgeOsDefs.length - 1;
      if (nextIdx >= 0) {
        ev.preventDefault();
        const nextDef = bridgeOsDefs[nextIdx];
        if (nextDef) {
          setActiveBridgeOs(nextDef.id);
          bridgeOsBtns.get(nextDef.id)?.focus();
        }
      }
    });
    bridgeOsBtns.set(def.id, btn);
    bridgeOsTablist.appendChild(btn);
  }
  setActiveBridgeOs(activeBridgeOs);

  const bridgeSetupWizard = el(
    "div",
    { className: "bridge-wizard-card ext-bridge-installer", id: "hb-bridge-setup-wizard" },
    el(
      "div",
      { className: "ext-bridge-installer-head bridge-wizard-head" },
      el(
        "div",
        { className: "bridge-wizard-title-group" },
        el("span", { className: "row-label", text: "Optional: Native Shortcut Bridge Setup" }),
        el("span", {
          className: "bridge-wizard-sub",
          text: "3 quick steps — runs locally with zero network access",
        }),
      ),
      bridgeOsTablist,
    ),
    el("ol", { className: "bridge-wizard-steps" }, bridgeStep1El, bridgeStep2El, bridgeStep3El),
    bridgeManualDisclosure,
  );
  extBridgePanel.appendChild(bridgeSetupWizard);

  syncBridgeUi = () => {
    const settings = getSettings();
    bridgeEnableRow.dataset.dimmed = !nativeBridgePermissionGranted ? "true" : "false";
    bridgeRevokeBtn.hidden = !nativeBridgePermissionGranted;
    bridgeBannerActions.hidden = !nativeBridgePermissionGranted;
    bridgeRevokeBtn.disabled = bridgePermBusy;

    if (!nativeBridgePermissionGranted) {
      bridgePermBtn.className = "btn btn-primary btn-sm";
      bridgePermBtn.dataset.state = "required";
      bridgePermBtn.disabled = bridgePermBusy;
      setUiLabelText(bridgePermBtn, "Enable Native Messaging");
      bridgeStep1El.dataset.completed = "false";
      bridgeStep2El.dataset.completed = "false";
      bridgeStep3El.dataset.completed = "false";
      bridgePingBtn.className = "btn btn-sm";
      bridgePingBtn.disabled = true;
      bridgeBanner.dataset.state = "required";
      bridgeHealthPill.dataset.state = "required";
      bridgeHealthLabel.textContent = "Permission Needed";
      bridgeDiagEl.textContent =
        "Complete the 3 quick steps below to enable 1-click extension popup launching.";
      extBridgeDot.dataset.status = settings.nativeBridgeEnabled ? "warn" : "idle";
      return;
    }

    bridgePermBtn.className = "btn btn-sm bridge-step-done-btn";
    bridgePermBtn.dataset.state = "granted";
    bridgePermBtn.disabled = true;
    setUiLabelText(bridgePermBtn, "Enabled ✓");
    bridgeStep1El.dataset.completed = "true";
    bridgePingBtn.disabled = bridgePingBusy;

    if (!lastBridgePing) {
      bridgeStep2El.dataset.completed = "false";
      bridgeStep3El.dataset.completed = "false";
      bridgePingBtn.className = "btn btn-primary btn-sm";
      bridgeBanner.dataset.state = "idle";
      bridgeHealthPill.dataset.state = "idle";
      bridgeHealthLabel.textContent = "Permission Granted";
      bridgeDiagEl.textContent =
        'Download and run the 1-click installer in Step 2, then click "Test Bridge Connection".';
      extBridgeDot.dataset.status = settings.nativeBridgeEnabled ? "ready" : "idle";
      return;
    }

    if (lastBridgePing.connected) {
      const ds = lastBridgePing.displayServer ?? "unknown";
      const plat = lastBridgePing.platform ?? "desktop";
      const a11yOk = lastBridgePing.accessibilityGranted !== false;
      const isWayland = ds === "wayland";
      const latency =
        typeof lastBridgePing.latencyMs === "number" ? ` · ${lastBridgePing.latencyMs}ms` : "";

      if (!a11yOk) {
        bridgeStep2El.dataset.completed = "true";
        bridgeStep3El.dataset.completed = "false";
        bridgePingBtn.className = "btn btn-primary btn-sm";
        bridgeBanner.dataset.state = "required";
        bridgeHealthPill.dataset.state = "required";
        bridgeHealthLabel.textContent = "Accessibility Needed";
        bridgeDiagEl.textContent = `Host v${lastBridgePing.hostVersion ?? "2.0"} (${plat}/${ds}) connected, but macOS Accessibility access is not yet granted.${latency}`;
        extBridgeDot.dataset.status = "warn";
      } else if (isWayland) {
        bridgeStep2El.dataset.completed = "true";
        bridgeStep3El.dataset.completed = "false";
        bridgePingBtn.className = "btn btn-sm";
        bridgeBanner.dataset.state = "required";
        bridgeHealthPill.dataset.state = "required";
        bridgeHealthLabel.textContent = "Wayland Notice";
        bridgeDiagEl.textContent = `Host v${lastBridgePing.hostVersion ?? "2.0"} connected on Wayland (synthetic keys require X11; Wayland/XWayland sessions are blocked for security).${latency}`;
        extBridgeDot.dataset.status = "warn";
      } else {
        const versionParts = (lastBridgePing.hostVersion ?? "0.0.0")
          .split(".")
          .map((n) => Number.parseInt(n, 10) || 0);
        const [maj = 0, min = 0, pat = 0] = versionParts;
        const supportsWinUia =
          plat === "windows" && (maj > 2 || (maj === 2 && (min > 0 || pat >= 1)));

        bridgeStep2El.dataset.completed = "true";
        bridgeStep3El.dataset.completed = "true";
        bridgePingBtn.className = "btn btn-sm";
        bridgeBanner.dataset.state = "granted";
        bridgeHealthPill.dataset.state = "granted";
        if (supportsWinUia) {
          bridgeHealthLabel.textContent = "Zero-Shortcut UIA Ready";
          bridgeDiagEl.textContent = `Host v${lastBridgePing.hostVersion ?? "2.0.1"} · ${plat} (${ds}) · Zero-Shortcut UI Automation + Shortcuts Ready${latency}`;
        } else if (plat === "windows") {
          bridgeHealthLabel.textContent = "Bridge Connected (Update Available)";
          bridgeDiagEl.textContent = `Host v${lastBridgePing.hostVersion ?? "2.0.0"} · ${plat} (${ds}) · Re-run Step 2 installer for v2.0.1 Zero-Shortcut UI Automation${latency}`;
        } else {
          bridgeHealthLabel.textContent = "Bridge Connected";
          bridgeDiagEl.textContent = `Host v${lastBridgePing.hostVersion ?? "2.0.1"} · ${plat} (${ds}) · Ready${latency}`;
        }
        extBridgeDot.dataset.status = "connected";
      }
      return;
    }

    bridgeStep2El.dataset.completed = "false";
    bridgeStep3El.dataset.completed = "false";
    bridgePingBtn.className = "btn btn-primary btn-sm";
    bridgeBanner.dataset.state = "required";
    bridgeHealthPill.dataset.state = "required";
    bridgeHealthLabel.textContent =
      lastBridgePing.errorCode === "HOST_NOT_FOUND" ? "Host Not Installed" : "Bridge Disconnected";
    bridgeDiagEl.textContent =
      lastBridgePing.error ||
      "Companion host not found. Download and run the 1-click installer in Step 2, then test again.";
    extBridgeDot.dataset.status = "warn";
  };

  syncControlFns.push(() => {
    renderPinnedAndShortcutsList();
    syncBridgeUi();
  });

  // Hydrate full ExtensionsStatePayload + permission UI + live Left-Rail badge
  const renderExtensionPermissionUi = (
    granted: boolean,
    counts: { enabled: number; disabled: number } | null,
  ) => {
    extPermissionGranted = granted;
    const state = granted ? "granted" : "required";
    const isOptional = isManagementPermissionOptional();
    extPermBanner.dataset.state = state;
    extPermPill.dataset.state = state;

    if (granted) {
      const enabledCount = counts?.enabled ?? 0;
      const disabledCount = counts?.disabled ?? 0;
      setUiLabelText(extTabBadge, String(enabledCount));
      if (counts) {
        extTabBadge.title = `${enabledCount} enabled · ${disabledCount} disabled extensions`;
      }

      if (!isOptional) {
        extPermBtn.hidden = true;
        extPermActions.hidden = true;
        extPermBanner.dataset.builtin = "true";
        extPermPillLabel.textContent = counts
          ? `Extensions Access Active · ${enabledCount} enabled, ${disabledCount} disabled`
          : "Extensions Access Active";
        extPermSummary.textContent =
          "Hover Bar has built-in access to list and toggle your installed extensions locally.";
      } else {
        delete extPermBanner.dataset.builtin;
        extPermBtn.hidden = false;
        extPermActions.hidden = false;
        extPermPillLabel.textContent = "Permission Granted";
        extPermBtn.className = "btn btn-sm btn-danger";
        setUiLabelText(extPermBtn, "Revoke Access");
        if (counts) {
          const total = enabledCount + disabledCount;
          extPermSummary.textContent =
            total === 0
              ? "No other extensions installed"
              : `${enabledCount} enabled · ${disabledCount} disabled installed extensions`;
        } else {
          extPermSummary.textContent = "Extensions access active";
        }
      }
    } else {
      delete extPermBanner.dataset.builtin;
      extPermBtn.hidden = false;
      extPermActions.hidden = false;
      extPermPillLabel.textContent = "Optional Permission Required";
      extPermBtn.className = "btn btn-primary btn-sm";
      setUiLabelText(extPermBtn, "Enable Extensions Access");
      extPermSummary.textContent =
        "Grant optional Chrome extension access to pin, toggle, and switch extension profiles from Hover Bar.";
      setUiLabelText(extTabBadge, "0");
      extTabBadge.title = "Extensions permission not granted yet";
    }
  };

  refreshExtensionPermissionState = async () => {
    try {
      const payload = await sendBg<ExtensionsStatePayload>({ type: "GET_EXTENSIONS_STATE" });
      extensionsState = payload;
      nativeBridgePermissionGranted = payload.nativeBridgePermissionGranted;
      if (!nativeBridgePermissionGranted) {
        lastBridgePing = null;
      }

      if (payload.permissionGranted) {
        const others = payload.items.filter((it) => !it.isSelf);
        const enabled = others.filter((it) => it.enabled).length;
        renderExtensionPermissionUi(true, { enabled, disabled: others.length - enabled });
      } else {
        renderExtensionPermissionUi(false, null);
      }

      setUiLabelText(extPinnedBadge, String(payload.pinnedExtensionIds.length));
      setUiLabelText(extProfilesBadge, String(payload.extensionProfiles.length));
      preview.setExtensionsState(payload);
      renderPinnedAndShortcutsList();
      renderProfilesPanel();
      syncBridgeUi();
      return;
    } catch {
      // Fallback to direct permission inspection if background worker is momentarily unavailable
    }

    let granted = false;
    let nativeGranted = false;
    try {
      if (typeof chrome.permissions?.contains === "function") {
        granted = await chrome.permissions.contains({ permissions: ["management"] });
        nativeGranted = await chrome.permissions.contains({ permissions: ["nativeMessaging"] });
      }
    } catch {
      granted = false;
      nativeGranted = false;
    }
    nativeBridgePermissionGranted = nativeGranted;
    renderExtensionPermissionUi(granted, null);
    renderPinnedAndShortcutsList();
    renderProfilesPanel();
    syncBridgeUi();
  };

  chrome.permissions?.onAdded?.addListener(() => {
    void refreshExtensionPermissionState();
  });
  chrome.permissions?.onRemoved?.addListener(() => {
    void refreshExtensionPermissionState();
  });
  setActiveExtSubTab(activeExtSubTab, false);
  void refreshExtensionPermissionState();

  extensionsPanel.appendChild(extensionsCard);

  const focusSection = (animate = true, subTab?: ExtSubTabId) => {
    if (hasActiveSearch()) {
      clearSearch();
    }
    setActiveTab("extensions", false, animate);
    if (subTab) {
      setActiveExtSubTab(subTab, false);
    }
    requestAnimationFrame(() => {
      extensionsCard.scrollIntoView({
        behavior: getReducedMotion() || getSettings().motionStyle === "off" ? "auto" : "smooth",
        block: "start",
      });
      const fallbackFocus = extPermBtn.hidden
        ? (extSubTabBtns.get(activeExtSubTab) ?? extSubTabBtns.get("general") ?? extensionsCard)
        : extPermBtn;
      const focusTarget = subTab ? (extSubTabBtns.get(subTab) ?? fallbackFocus) : fallbackFocus;
      focusTarget.focus({ preventScroll: true });
    });
  };

  const getExtSubPanelKeywords = (subId: ExtSubTabId): string => {
    const extNames = (extensionsState?.items ?? [])
      .filter((it) => !it.isSelf)
      .map((it) => `${it.name} ${it.shortName}`)
      .join(" ");
    const profNames = (extensionsState?.extensionProfiles ?? []).map((p) => p.name).join(" ");
    switch (subId) {
      case "general":
        return "extensions general pills hover expand puzzle addons layout grid list sort disabled corner click action smart launch toggle options bar icons";
      case "pinned":
        return `extensions pinned shortcuts star reorder order unpin chord recorder keybinding keycap badge chrome shortcuts ${extNames}`.toLowerCase();
      case "profiles":
        return `extensions profiles groups workspace capture active switch exact additive minimal all off restore all on undo ${profNames}`.toLowerCase();
      case "bridge":
        return "extensions native shortcut bridge companion host rust nativeMessaging ping health diagnostics installer download 1-click guided setup cmd command script macos linux windows powershell uninstall wayland x11 accessibility";
    }
  };

  const clearSearchFilter = () => {
    extSubTabsBar.hidden = false;
    for (const [subId, subPanel] of extSubPanels) {
      subPanel.hidden = subId !== activeExtSubTab;
      const crumb = extSubPanelCrumbs.get(subId);
      if (crumb) crumb.hidden = true;
    }
  };

  const applySearchFilter = (
    tokens: string[],
    visibleCards: Set<HTMLElement>,
    visiblePanels: Set<TabId>,
    visibleExtSubPanels: Set<ExtSubTabId>,
  ): number => {
    extSubTabsBar.hidden = true;
    let addedMatches = 0;
    for (const subId of EXT_SUBTAB_ORDER) {
      if (visibleExtSubPanels.has(subId)) continue;
      const hay = getExtSubPanelKeywords(subId);
      if (tokens.every((tok) => hay.includes(tok))) {
        visibleExtSubPanels.add(subId);
        visibleCards.add(extensionsCard);
        visiblePanels.add("extensions");
        addedMatches++;
      }
    }

    for (const [subId, subPanel] of extSubPanels) {
      const showSub = visibleExtSubPanels.has(subId);
      subPanel.hidden = !showSub;
      const crumb = extSubPanelCrumbs.get(subId);
      if (crumb) crumb.hidden = !showSub;
    }
    return addedMatches;
  };

  const ensureGeneralVisibleIfCardMatched = (visibleExtSubPanels: Set<ExtSubTabId>) => {
    if (visibleExtSubPanels.size === 0) {
      extGeneralPanel.hidden = false;
      const crumb = extSubPanelCrumbs.get("general");
      if (crumb) crumb.hidden = false;
    }
  };

  return {
    panelEl: extensionsPanel,
    cardEl: extensionsCard,
    refreshPermissionState: () => refreshExtensionPermissionState(),
    focusSection,
    isRecordingShortcut: () => activeShortcutRecorderBtn !== null,
    clearSearchFilter,
    applySearchFilter,
    ensureGeneralVisibleIfCardMatched,
  };
}
