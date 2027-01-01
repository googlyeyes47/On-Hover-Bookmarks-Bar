#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)
#
# Download the latest Hover Bar zip into this Testing folder.
# Does not use GitHub Actions / CI.

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
DOWNLOAD_SCRIPT="${REPO_ROOT}/scripts/download-latest-zip.mjs"

if [[ ! -f "${DOWNLOAD_SCRIPT}" ]]; then
  echo "[ERROR] Could not find ${DOWNLOAD_SCRIPT}." >&2
  echo "Keep this file inside the Hover Bar repository's Testing folder." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js was not found in PATH. Install Node.js 22+ and try again." >&2
  exit 1
fi

cd -- "${REPO_ROOT}"
node "${DOWNLOAD_SCRIPT}" --extract
