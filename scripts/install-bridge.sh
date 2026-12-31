#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)
#
# Cross-platform (macOS + Linux) installer/uninstaller for the Hover Bar
# Native Messaging Host (`com.hoverbar.bridge`).

set -euo pipefail

HOST_NAME="com.hoverbar.bridge"
ALL_BROWSERS=("chrome" "chromium" "brave" "edge" "vivaldi")

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
BRIDGE_CARGO_TOML="${REPO_ROOT}/crates/hoverbar-bridge/Cargo.toml"
DEFAULT_BINARY="${REPO_ROOT}/crates/hoverbar-bridge/target/release/hoverbar-bridge"

read_bridge_version() {
  local toml="$1"
  local in_pkg=0
  local line
  local ver_re='^[[:space:]]*version[[:space:]]*=[[:space:]]*"([^"]+)"'
  if [[ -f "$toml" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
      line="${line%$'\r'}"
      case "$line" in
        "[package]") in_pkg=1 ;;
        "["*) [[ $in_pkg -eq 1 ]] && break ;;
      esac
      if [[ $in_pkg -eq 1 && "$line" =~ $ver_re ]]; then
        printf '%s' "${BASH_REMATCH[1]}"
        return 0
      fi
    done < "$toml"
  fi
  printf '2.0.0'
}

BRIDGE_VERSION="$(read_bridge_version "$BRIDGE_CARGO_TOML")"

EXTENSION_ID=""
BINARY_PATH=""
BROWSERS_ARG=""
BUILD_BRIDGE=0
UNINSTALL=0
DRY_RUN=0

TMP_FILES=()
cleanup() {
  local f
  for f in "${TMP_FILES[@]:-}"; do
    if [[ -n "$f" && ( -e "$f" || -L "$f" ) ]]; then
      rm -f -- "$f"
    fi
  done
}
trap cleanup EXIT

usage() {
  cat <<EOF
Hover Bar Native Messaging Bridge Installer (v${BRIDGE_VERSION})

Usage:
  Install:
    $(basename -- "$0") --extension-id <32-char-id> [--binary <path>] [--build] [--browsers auto|all|csv] [--dry-run]

  Uninstall:
    $(basename -- "$0") --uninstall [--browsers auto|all|csv] [--dry-run]

Options:
  --extension-id <id>       Chrome/Chromium extension ID (32 lowercase letters a-p).
  --binary <path>           Path to compiled hoverbar-bridge binary.
                            Defaults to crates/hoverbar-bridge/target/release/hoverbar-bridge.
  --build                   Compile the release hoverbar-bridge binary with cargo before installing.
  --browsers <spec>         Target browsers: auto (default on install), all (default on uninstall),
                            or comma-separated list of: chrome,chromium,brave,edge,vivaldi.
  --uninstall               Remove native messaging host manifests and installed binary.
  --dry-run                 Print planned actions without modifying the filesystem.
  -h, --help                Show this help text.
EOF
}

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

assert_no_control_chars() {
  local label="$1"
  local value="$2"
  case "$value" in
    *[[:cntrl:]]*)
      die "${label} contains control characters and cannot be safely serialized to JSON."
      ;;
  esac
}

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '%s' "$s"
}

detect_os() {
  case "$(uname -s)" in
    Linux)  printf 'linux' ;;
    Darwin) printf 'macos' ;;
    *)      die "Unsupported OS '$(uname -s)'. Use scripts/install-bridge.ps1 on Windows." ;;
  esac
}

install_dir_for_os() {
  local os="$1"
  if [[ "$os" == "macos" ]]; then
    printf '%s/Library/Application Support/HoverBarBridge' "$HOME"
  else
    printf '%s/.local/share/hoverbar-bridge' "$HOME"
  fi
}

browser_base_dir() {
  local os="$1"
  local browser="$2"
  if [[ "$os" == "macos" ]]; then
    case "$browser" in
      chrome)   printf '%s/Library/Application Support/Google/Chrome' "$HOME" ;;
      chromium) printf '%s/Library/Application Support/Chromium' "$HOME" ;;
      brave)    printf '%s/Library/Application Support/BraveSoftware/Brave-Browser' "$HOME" ;;
      edge)     printf '%s/Library/Application Support/Microsoft Edge' "$HOME" ;;
      vivaldi)  printf '%s/Library/Application Support/Vivaldi' "$HOME" ;;
      *)        die "Unknown browser: $browser" ;;
    esac
  else
    case "$browser" in
      chrome)   printf '%s/.config/google-chrome' "$HOME" ;;
      chromium) printf '%s/.config/chromium' "$HOME" ;;
      brave)    printf '%s/.config/BraveSoftware/Brave-Browser' "$HOME" ;;
      edge)     printf '%s/.config/microsoft-edge' "$HOME" ;;
      vivaldi)  printf '%s/.config/vivaldi' "$HOME" ;;
      *)        die "Unknown browser: $browser" ;;
    esac
  fi
}

manifest_path_for_browser() {
  local os="$1"
  local browser="$2"
  printf '%s/NativeMessagingHosts/%s.json' "$(browser_base_dir "$os" "$browser")" "$HOST_NAME"
}

is_known_browser() {
  local candidate="$1"
  local b
  for b in "${ALL_BROWSERS[@]}"; do
    if [[ "$b" == "$candidate" ]]; then
      return 0
    fi
  done
  return 1
}

resolve_browsers() {
  local os="$1"
  local spec="$2"
  local -a result=()

  if [[ "$spec" == "all" ]]; then
    printf '%s\n' "${ALL_BROWSERS[@]}"
    return 0
  fi

  if [[ "$spec" == "auto" ]]; then
    local b base
    for b in "${ALL_BROWSERS[@]}"; do
      base="$(browser_base_dir "$os" "$b")"
      if [[ -d "$base" ]]; then
        result+=("$b")
      fi
    done
    if [[ ${#result[@]} -eq 0 ]]; then
      result=("chrome")
    fi
    printf '%s\n' "${result[@]}"
    return 0
  fi

  local IFS=','
  local -a raw_items=()
  read -r -a raw_items <<< "$spec"
  local item trimmed seen b
  for item in "${raw_items[@]}"; do
    trimmed="${item#"${item%%[![:space:]]*}"}"
    trimmed="${trimmed%"${trimmed##*[![:space:]]}"}"
    trimmed="$(printf '%s' "$trimmed" | tr '[:upper:]' '[:lower:]')"
    [[ -n "$trimmed" ]] || die "Empty browser entry in --browsers '$spec'"
    is_known_browser "$trimmed" || die "Unsupported browser '$trimmed'. Valid values: ${ALL_BROWSERS[*]}"
    seen=0
    for b in "${result[@]:-}"; do
      if [[ "$b" == "$trimmed" ]]; then
        seen=1
        break
      fi
    done
    if [[ $seen -eq 0 ]]; then
      result+=("$trimmed")
    fi
  done

  [[ ${#result[@]} -gt 0 ]] || die "No browsers specified."
  printf '%s\n' "${result[@]}"
}

run_ping_selftest() {
  local bin="$1"
  local resp_file
  resp_file="$(mktemp)"
  TMP_FILES+=("$resp_file")

  # Send exact 4-byte LE length (13 = 0x0d = octal 015) + {"op":"ping"}
  printf '\015\000\000\000{"op":"ping"}' | "$bin" > "$resp_file"

  local total_size
  total_size="$(wc -c < "$resp_file" | tr -d '[:space:]')"
  if [[ -z "$total_size" || "$total_size" -lt 4 ]]; then
    die "Self-test failed: bridge produced fewer than 4 bytes (${total_size:-0})."
  fi

  local b0 b1 b2 b3
  read -r b0 b1 b2 b3 < <(od -An -tu1 -N4 "$resp_file")
  local resp_len=$(( b0 + (b1 << 8) + (b2 << 16) + (b3 << 24) ))

  if [[ "$resp_len" -le 0 || "$resp_len" -gt 4096 ]]; then
    die "Self-test failed: invalid response frame length ${resp_len}."
  fi
  if [[ $(( 4 + resp_len )) -ne "$total_size" ]]; then
    die "Self-test failed: expected $(( 4 + resp_len )) total bytes, got ${total_size}."
  fi

  local payload
  payload="$(dd if="$resp_file" bs=1 skip=4 count="$resp_len" 2>/dev/null)"

  if [[ "$payload" != *'"ok":true'* || "$payload" != *"\"version\":\"${BRIDGE_VERSION}\""* ]]; then
    die "Self-test failed: unexpected ping payload: ${payload}"
  fi

  printf 'Self-test OK: %s\n' "$payload"
}

write_manifest_atomic() {
  local manifest_path="$1"
  local installed_bin="$2"
  local ext_id="$3"
  local manifest_dir
  manifest_dir="$(dirname -- "$manifest_path")"

  assert_no_control_chars "Installed binary path" "$installed_bin"

  local escaped_bin
  escaped_bin="$(json_escape "$installed_bin")"

  local json_content
  json_content=$(cat <<EOF
{
  "name": "${HOST_NAME}",
  "description": "Hover Bar Native Messaging Bridge (v${BRIDGE_VERSION})",
  "path": "${escaped_bin}",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://${ext_id}/"
  ]
}
EOF
)

  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '[dry-run] Would write manifest: %s\n' "$manifest_path"
    return 0
  fi

  mkdir -p -- "$manifest_dir"
  local tmp_manifest
  tmp_manifest="$(mktemp "${manifest_dir}/.${HOST_NAME}.XXXXXX")"
  TMP_FILES+=("$tmp_manifest")
  printf '%s\n' "$json_content" > "$tmp_manifest"
  chmod 0644 -- "$tmp_manifest"
  mv -f -- "$tmp_manifest" "$manifest_path"
  printf 'Installed manifest: %s\n' "$manifest_path"
}

# Parse CLI flags
while [[ $# -gt 0 ]]; do
  case "$1" in
    --extension-id)
      [[ $# -ge 2 ]] || die "--extension-id requires a value"
      EXTENSION_ID="$2"
      shift 2
      ;;
    --binary)
      [[ $# -ge 2 ]] || die "--binary requires a value"
      BINARY_PATH="$2"
      shift 2
      ;;
    --build)
      BUILD_BRIDGE=1
      shift
      ;;
    --browsers)
      [[ $# -ge 2 ]] || die "--browsers requires a value"
      BROWSERS_ARG="$2"
      shift 2
      ;;
    --uninstall)
      UNINSTALL=1
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "Unknown option: $1 (use --help for usage)"
      ;;
  esac
done

assert_no_control_chars "HOME" "${HOME:-}"

OS="$(detect_os)"
INSTALL_DIR="$(install_dir_for_os "$OS")"
INSTALL_BIN="${INSTALL_DIR}/hoverbar-bridge"

if [[ "$UNINSTALL" -eq 1 ]]; then
  if [[ -z "$BROWSERS_ARG" ]]; then
    BROWSERS_ARG="all"
  fi
  TARGET_BROWSERS=()
  while IFS= read -r _b; do
    [[ -n "$_b" ]] && TARGET_BROWSERS+=("$_b")
  done < <(resolve_browsers "$OS" "$BROWSERS_ARG")

  for browser in "${TARGET_BROWSERS[@]}"; do
    mpath="$(manifest_path_for_browser "$OS" "$browser")"
    if [[ -e "$mpath" || -L "$mpath" ]]; then
      if [[ "$DRY_RUN" -eq 1 ]]; then
        printf '[dry-run] Would remove manifest: %s\n' "$mpath"
      else
        rm -f -- "$mpath"
        printf 'Removed manifest: %s\n' "$mpath"
      fi
    fi
  done

  remaining_browsers=()
  for browser in "${ALL_BROWSERS[@]}"; do
    mpath="$(manifest_path_for_browser "$OS" "$browser")"
    if [[ -e "$mpath" || -L "$mpath" ]]; then
      if [[ "$DRY_RUN" -eq 1 ]]; then
        was_targeted=0
        for tb in "${TARGET_BROWSERS[@]}"; do
          if [[ "$tb" == "$browser" ]]; then
            was_targeted=1
            break
          fi
        done
        if [[ "$was_targeted" -eq 1 ]]; then
          continue
        fi
      fi
      remaining_browsers+=("$browser")
    fi
  done

  if [[ ${#remaining_browsers[@]} -gt 0 ]]; then
    if [[ "$DRY_RUN" -eq 1 ]]; then
      printf '[dry-run] Would keep shared binary (%s); manifests remain registered for: %s\n' \
        "$INSTALL_BIN" "${remaining_browsers[*]}"
    else
      printf 'Keeping shared binary (%s); manifests remain registered for: %s\n' \
        "$INSTALL_BIN" "${remaining_browsers[*]}"
    fi
  else
    if [[ -e "$INSTALL_BIN" || -L "$INSTALL_BIN" ]]; then
      if [[ "$DRY_RUN" -eq 1 ]]; then
        printf '[dry-run] Would remove binary: %s\n' "$INSTALL_BIN"
      else
        rm -f -- "$INSTALL_BIN"
        printf 'Removed binary: %s\n' "$INSTALL_BIN"
      fi
    fi

    if [[ -d "$INSTALL_DIR" ]]; then
      if [[ "$DRY_RUN" -eq 1 ]]; then
        printf '[dry-run] Would remove empty directory if empty: %s\n' "$INSTALL_DIR"
      else
        rmdir -- "$INSTALL_DIR" 2>/dev/null || true
      fi
    fi
  fi

  printf 'Uninstall complete.\n'
  exit 0
fi

# Install flow validation
if [[ -z "$EXTENSION_ID" ]]; then
  die "--extension-id is required for installation."
fi
EXT_ID_RE='^[a-p]{32}$'
if [[ ! "$EXTENSION_ID" =~ $EXT_ID_RE ]]; then
  die "Invalid --extension-id '${EXTENSION_ID}'. Must match ^[a-p]{32}$ (32 lowercase letters a-p)."
fi

assert_no_control_chars "Install path" "$INSTALL_BIN"

if [[ "$BUILD_BRIDGE" -eq 1 ]]; then
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '[dry-run] Would build bridge binary with: cargo build --release --manifest-path crates/hoverbar-bridge/Cargo.toml\n'
  else
    command -v cargo >/dev/null 2>&1 || die "cargo not found in PATH. Install Rust (https://rustup.rs) to use --build."
    printf 'Building hoverbar-bridge (v%s)...\n' "$BRIDGE_VERSION"
    cargo build --release --manifest-path "$BRIDGE_CARGO_TOML"
  fi
fi

if [[ -z "$BINARY_PATH" ]]; then
  BINARY_PATH="$DEFAULT_BINARY"
fi

if [[ "$DRY_RUN" -eq 1 && "$BUILD_BRIDGE" -eq 1 && ! -f "$BINARY_PATH" ]]; then
  ABS_SRC_BIN="$BINARY_PATH"
else
  if [[ ! -f "$BINARY_PATH" ]]; then
    die "Bridge binary not found at '${BINARY_PATH}'. Build it first with: cargo build --release --manifest-path crates/hoverbar-bridge/Cargo.toml (or pass --build)"
  fi
  if [[ ! -x "$BINARY_PATH" ]]; then
    die "Bridge binary at '${BINARY_PATH}' is not executable."
  fi
  ABS_SRC_BIN="$(cd -- "$(dirname -- "$BINARY_PATH")" && pwd)/$(basename -- "$BINARY_PATH")"
fi

if [[ -z "$BROWSERS_ARG" ]]; then
  BROWSERS_ARG="auto"
fi
TARGET_BROWSERS=()
while IFS= read -r _b; do
  [[ -n "$_b" ]] && TARGET_BROWSERS+=("$_b")
done < <(resolve_browsers "$OS" "$BROWSERS_ARG")

# Pre-install live framed ping self-test BEFORE copying binary or writing manifests
if [[ "$DRY_RUN" -eq 1 ]]; then
  printf '[dry-run] Would run live framed ping self-test against %s before installing\n' "$ABS_SRC_BIN"
else
  run_ping_selftest "$ABS_SRC_BIN"
fi

# Install binary atomically into user-local stable location
if [[ "$DRY_RUN" -eq 1 ]]; then
  printf '[dry-run] Would install binary: %s -> %s\n' "$ABS_SRC_BIN" "$INSTALL_BIN"
else
  mkdir -p -- "$INSTALL_DIR"
  if [[ "$ABS_SRC_BIN" != "$INSTALL_BIN" ]]; then
    tmp_bin="$(mktemp "${INSTALL_DIR}/.hoverbar-bridge.XXXXXX")"
    TMP_FILES+=("$tmp_bin")
    cp -- "$ABS_SRC_BIN" "$tmp_bin"
    chmod 0755 -- "$tmp_bin"
    mv -f -- "$tmp_bin" "$INSTALL_BIN"
  else
    chmod 0755 -- "$INSTALL_BIN"
  fi
  printf 'Installed binary: %s\n' "$INSTALL_BIN"
fi

# Write manifests atomically
for browser in "${TARGET_BROWSERS[@]}"; do
  mpath="$(manifest_path_for_browser "$OS" "$browser")"
  write_manifest_atomic "$mpath" "$INSTALL_BIN" "$EXTENSION_ID"
done

printf 'Hover Bar bridge installation complete.\n'
