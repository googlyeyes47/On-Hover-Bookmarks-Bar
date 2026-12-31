export const BRIDGE_REPO_WEB_URL = "https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar";
export const BRIDGE_ARCHIVE_ZIP_URL = `${BRIDGE_REPO_WEB_URL}/archive/refs/heads/main.zip`;
export const BRIDGE_ARCHIVE_TAR_URL = `${BRIDGE_REPO_WEB_URL}/archive/refs/heads/main.tar.gz`;

export function sanitizeBridgeExtensionId(rawId: string): string {
  return rawId.replace(/[^a-zA-Z0-9_-]/g, "");
}

export function buildWindowsInstallerScript(rawExtId: string): string {
  const safeId = sanitizeBridgeExtensionId(rawExtId);
  const lines = [
    "@echo off",
    "setlocal EnableExtensions DisableDelayedExpansion",
    "title Hover Bar - Native Shortcut Bridge Installer",
    "",
    `set "HOVERBAR_EXT_ID=${safeId}"`,
    `set "HB_ARCHIVE_URL=${BRIDGE_ARCHIVE_ZIP_URL}"`,
    `set "HB_REPO_URL=${BRIDGE_REPO_WEB_URL}"`,
    'set "INSTALL_SCRIPT="',
    'set "HB_STAGE_DIR="',
    "",
    "echo ============================================================",
    "echo  Hover Bar - 1-Click Native Shortcut Bridge Installer",
    "echo ============================================================",
    "echo Extension ID: %HOVERBAR_EXT_ID%",
    "echo.",
    "",
    "where powershell.exe >nul 2>&1",
    "if errorlevel 1 (",
    "  echo [ERROR] powershell.exe was not found in PATH.",
    "  goto :failed",
    ")",
    "",
    "rem Ensure Rust (cargo) is available before downloading bridge source",
    "where cargo >nul 2>&1",
    "if errorlevel 1 (",
    '  if exist "%USERPROFILE%\\.cargo\\bin\\cargo.exe" set "PATH=%USERPROFILE%\\.cargo\\bin;%PATH%"',
    ")",
    "where cargo >nul 2>&1",
    "if not errorlevel 1 goto :locate_source",
    "",
    "echo Rust (cargo) is required once to compile the tiny local bridge binary.",
    "where winget >nul 2>&1",
    "if errorlevel 1 goto :rust_missing",
    "",
    "echo.",
    'choice /C YN /M "Install Rust automatically with winget now"',
    "if errorlevel 2 goto :rust_missing",
    "",
    "echo Installing Rust via winget...",
    "winget install --id Rustlang.Rustup -e --accept-source-agreements --accept-package-agreements",
    'if exist "%USERPROFILE%\\.cargo\\bin\\cargo.exe" set "PATH=%USERPROFILE%\\.cargo\\bin;%PATH%"',
    "where cargo >nul 2>&1",
    "if not errorlevel 1 goto :locate_source",
    "",
    "echo.",
    "echo Rust setup finished (or is still initializing).",
    "echo Please close this window and double-click Install-HoverBar-Bridge.cmd again.",
    "goto :failed",
    "",
    ":rust_missing",
    "echo.",
    "echo [ERROR] Rust (cargo) was not found on this PC.",
    "echo Install Rust from https://rustup.rs (takes ~1 minute),",
    "echo then double-click Install-HoverBar-Bridge.cmd again.",
    "goto :failed",
    "",
    ":locate_source",
    "rem Use adjacent repo scripts only when launched directly inside a local repo checkout",
    'set "SCRIPT_DIR=%~dp0"',
    'if exist "%SCRIPT_DIR%scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%SCRIPT_DIR%scripts\\install-bridge.ps1"',
    'if not defined INSTALL_SCRIPT if exist "%SCRIPT_DIR%..\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%SCRIPT_DIR%..\\scripts\\install-bridge.ps1"',
    "if defined INSTALL_SCRIPT goto :run_installer",
    "",
    "rem Standalone mode (Chrome Web Store / Downloads): auto-fetch bridge source over HTTPS",
    'set "HB_STAGE_DIR=%TEMP%\\hb-%RANDOM%%RANDOM%"',
    "echo Downloading latest Hover Bar Native Bridge source from GitHub...",
    "powershell.exe -NoProfile -ExecutionPolicy Bypass -Command \"$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $ProgressPreference = 'SilentlyContinue'; $stage = $env:HB_STAGE_DIR; if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }; New-Item -ItemType Directory -Path $stage -Force | Out-Null; $zip = Join-Path $stage 'bridge.zip'; Invoke-WebRequest -Uri $env:HB_ARCHIVE_URL -OutFile $zip -UseBasicParsing; Expand-Archive -LiteralPath $zip -DestinationPath $stage -Force; Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue\"",
    "if errorlevel 1 goto :download_failed",
    "",
    'for /d %%D in ("%HB_STAGE_DIR%\\*") do (',
    '  if exist "%%~fD\\scripts\\install-bridge.ps1" set "INSTALL_SCRIPT=%%~fD\\scripts\\install-bridge.ps1"',
    ")",
    "if not defined INSTALL_SCRIPT goto :download_failed",
    "",
    ":run_installer",
    "echo Building and registering Native Messaging Host (per-user, no admin required)...",
    "echo.",
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%INSTALL_SCRIPT%" -Build -ExtensionId "%HOVERBAR_EXT_ID%"',
    'set "INSTALL_EXIT=%ERRORLEVEL%"',
    "call :cleanup",
    'if not "%INSTALL_EXIT%"=="0" goto :failed',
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
    ":download_failed",
    "call :cleanup",
    "echo.",
    "echo [ERROR] Could not download the bridge source archive from GitHub.",
    "echo Check your internet connection or download the repo ZIP manually from:",
    "echo   %HB_REPO_URL%",
    "echo Extract it, move this file into the extracted folder, and double-click it again.",
    "goto :failed",
    "",
    ":cleanup",
    'if defined HB_STAGE_DIR if exist "%HB_STAGE_DIR%" rmdir /s /q "%HB_STAGE_DIR%" >nul 2>&1',
    "exit /b 0",
    "",
    ":failed",
    "call :cleanup",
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

export function buildUnixInstallerScript(rawExtId: string, os: "macos" | "linux"): string {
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
ARCHIVE_URL="${BRIDGE_ARCHIVE_TAR_URL}"
REPO_URL="${BRIDGE_REPO_WEB_URL}"
SCRIPT_DIR="$(cd -- "$(dirname -- "\${BASH_SOURCE[0]}")" && pwd)"
STAGE_DIR=""

cleanup() {
  if [[ -n "$STAGE_DIR" && -d "$STAGE_DIR" ]]; then
    rm -rf -- "$STAGE_DIR"
  fi
}
trap cleanup EXIT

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

if ! command -v cargo >/dev/null 2>&1; then
  echo "[ERROR] Rust (cargo) was not found in PATH."
  echo "Install Rust (takes ~1 minute) with:"
  echo "  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
  echo "Then re-run this installer."
  pause_exit 1
fi

INSTALL_SCRIPT=""
for candidate in \\
  "\${SCRIPT_DIR}/scripts/install-bridge.sh" \\
  "\${SCRIPT_DIR}/../scripts/install-bridge.sh"; do
  if [[ -f "$candidate" ]]; then
    INSTALL_SCRIPT="$candidate"
    break
  fi
done

if [[ -z "$INSTALL_SCRIPT" ]]; then
  echo "Downloading latest Hover Bar Native Bridge source from GitHub..."
  STAGE_DIR="$(mktemp -d "\${TMPDIR:-/tmp}/hoverbar-bridge.XXXXXX")"
  if command -v curl >/dev/null 2>&1; then
    if ! curl -fsSL "$ARCHIVE_URL" | tar -xz -C "$STAGE_DIR"; then
      echo "[ERROR] Failed to download bridge source from \${ARCHIVE_URL}."
      echo "Check your internet connection or download from \${REPO_URL}."
      pause_exit 1
    fi
  elif command -v wget >/dev/null 2>&1; then
    if ! wget -qO- "$ARCHIVE_URL" | tar -xz -C "$STAGE_DIR"; then
      echo "[ERROR] Failed to download bridge source from \${ARCHIVE_URL}."
      echo "Check your internet connection or download from \${REPO_URL}."
      pause_exit 1
    fi
  else
    echo "[ERROR] Neither curl nor wget was found in PATH."
    echo "Download the repository archive from \${REPO_URL}, extract it, and run scripts/install-bridge.sh."
    pause_exit 1
  fi

  for dir in "\${STAGE_DIR}"/*; do
    if [[ -f "\${dir}/scripts/install-bridge.sh" ]]; then
      INSTALL_SCRIPT="\${dir}/scripts/install-bridge.sh"
      break
    fi
  done
fi

if [[ -z "$INSTALL_SCRIPT" || ! -f "$INSTALL_SCRIPT" ]]; then
  echo "[ERROR] scripts/install-bridge.sh was not found in the downloaded archive."
  pause_exit 1
fi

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
