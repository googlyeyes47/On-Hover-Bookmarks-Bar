#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)
#
# Double-clickable macOS Finder launcher (also runnable from any Unix terminal)
# for the Hover Bar Native Messaging Bridge (`com.hoverbar.bridge`).

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
INSTALLER="${SCRIPT_DIR}/install-bridge.sh"
EXT_ID_RE='^[a-p]{32}$'

# Ensure rustup's cargo bin directory is discoverable when launched from Finder
if [[ -d "${HOME}/.cargo/bin" && ":${PATH}:" != *":${HOME}/.cargo/bin:"* ]]; then
  export PATH="${HOME}/.cargo/bin:${PATH}"
fi

print_green() {
  if [[ -t 1 ]]; then
    printf '\033[1;32m%s\033[0m\n' "$*"
  else
    printf '%s\n' "$*"
  fi
}

print_red() {
  if [[ -t 1 ]]; then
    printf '\033[1;31m%s\033[0m\n' "$*" >&2
  else
    printf '%s\n' "$*" >&2
  fi
}

pause_before_exit() {
  if [[ -t 0 ]]; then
    printf '\nPress Enter to close this window...'
    read -r _ || true
  fi
}

trim_ext_id() {
  local v="$1"
  v="${v#"${v%%[![:space:]]*}"}"
  v="${v%"${v##*[![:space:]]}"}"
  v="${v#\"}"
  v="${v%\"}"
  v="${v#\'}"
  v="${v%\'}"
  printf '%s' "$v"
}

if [[ ! -f "$INSTALLER" ]]; then
  print_red "[ERROR] Could not find \"${INSTALLER}\"."
  printf 'Keep this file inside the Hover Bar repository'\''s scripts/ folder, or download\n'
  printf 'the pre-filled 1-click installer from Hover Bar Settings -> Extensions -> Native Bridge.\n'
  pause_before_exit
  exit 1
fi

if [[ ! -x "$INSTALLER" ]]; then
  chmod +x -- "$INSTALLER" 2>/dev/null || true
fi

printf '============================================================\n'
printf '  Hover Bar — Native Shortcut Bridge Installer (macOS/Unix)\n'
printf '============================================================\n\n'

EXT_ID=""
FROM_ARG=0
if [[ $# -ge 1 && -n "${1:-}" ]]; then
  FROM_ARG=1
  EXT_ID="$(trim_ext_id "$1")"
  if [[ ! "$EXT_ID" =~ $EXT_ID_RE ]]; then
    print_red "[ERROR] Invalid Extension ID '${EXT_ID}'. It must be exactly 32 lowercase letters (a-p)."
    printf 'Usage: %s <32-char-extension-id>\n' "$(basename -- "$0")"
    pause_before_exit
    exit 1
  fi
else
  printf 'To find your 32-character Hover Bar Extension ID:\n'
  printf '  1. Open Hover Bar Settings -> Extensions -> Native Bridge\n'
  printf '     (or open chrome://extensions with Developer mode enabled).\n'
  printf '  2. Copy the 32-letter Extension ID (lowercase letters a-p).\n\n'

  while true; do
    printf 'Paste your Hover Bar Extension ID and press Enter: '
    if ! IFS= read -r raw_id; then
      printf '\nCanceled.\n'
      exit 1
    fi
    EXT_ID="$(trim_ext_id "$raw_id")"
    if [[ "$EXT_ID" =~ $EXT_ID_RE ]]; then
      break
    fi
    print_red "[ERROR] Invalid Extension ID. It must be exactly 32 lowercase letters (a-p)."
    printf 'Please try again (or press Ctrl+C / close this window to cancel).\n\n'
  done
fi

printf '\nBuilding and installing Hover Bar Native Bridge for Extension ID: %s\n\n' "$EXT_ID"

set +e
"$SCRIPT_DIR/install-bridge.sh" --build --extension-id "$EXT_ID"
EXIT_CODE=$?
set -e

printf '\n'
if [[ "$EXIT_CODE" -eq 0 ]]; then
  print_green "SUCCESS: Hover Bar Native Bridge is installed and verified!"
  printf 'Next step: Return to Hover Bar Settings -> Extensions -> Native Bridge,\n'
  printf 'click "Enable Native Messaging", then click "Test Bridge Connection".\n'

  if [[ "$(uname -s)" == "Darwin" ]]; then
    printf '\nmacOS Accessibility Permission (required to trigger extension shortcuts):\n'
    printf '  System Settings -> Privacy & Security -> Accessibility\n'
    printf '  Enable your Chromium browser (Google Chrome, Brave, Edge, Vivaldi, etc.).\n'
    if [[ -t 0 && "$FROM_ARG" -eq 0 ]]; then
      printf '\nOpen macOS Accessibility settings now? [y/N]: '
      read -r open_acc || open_acc=""
      case "$open_acc" in
        [yY]|[yY][eE][sS])
          open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility" >/dev/null 2>&1 || true
          ;;
      esac
    fi
  fi
else
  print_red "FAILED: Bridge installation exited with code ${EXIT_CODE}."
  printf 'If Rust/cargo is not installed yet, install it from https://rustup.rs and try again.\n'
fi

pause_before_exit
exit "$EXIT_CODE"
