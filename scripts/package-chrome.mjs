// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = resolve(root, "dist");
const chromeDir = resolve(distDir, "chrome");
const ARCHIVE_ROOT_PREFIX = "hover-bar-chrome";

// Fixed deterministic DOS timestamp (2026-01-01 00:00:00) for reproducible ZIP outputs.
const DOS_TIME = 0x0000;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

const ALLOWED_EXTENSIONS = new Set([".js", ".html", ".css", ".json", ".png", ".wasm"]);
const FORBIDDEN_FILENAMES = new Set(["thumbs.db", "desktop.ini"]);

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function collectFiles(baseDir, relPrefix = "", out = []) {
  const entries = readdirSync(baseDir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const name of entries) {
    const absPath = resolve(baseDir, name);
    const relPath = relPrefix ? posix.join(relPrefix, name) : name;
    const st = lstatSync(absPath);

    if (st.isSymbolicLink()) {
      throw new Error(`Refusing to package symlink inside dist/chrome: ${relPath}`);
    }
    if (st.isDirectory()) {
      if (name.startsWith(".")) {
        throw new Error(`Unexpected hidden directory inside dist/chrome: ${relPath}`);
      }
      collectFiles(absPath, relPath, out);
      continue;
    }
    if (!st.isFile()) {
      throw new Error(`Refusing to package non-regular file inside dist/chrome: ${relPath}`);
    }

    const lowerName = name.toLowerCase();
    const ext = extname(lowerName);
    if (lowerName.endsWith(".map")) {
      throw new Error(`Sourcemap artifact forbidden in release package: ${relPath}`);
    }
    if (
      name.startsWith(".") ||
      FORBIDDEN_FILENAMES.has(lowerName) ||
      lowerName.endsWith("~") ||
      !ALLOWED_EXTENSIONS.has(ext)
    ) {
      throw new Error(`Unexpected or stray file inside dist/chrome: ${relPath}`);
    }

    out.push({ relPath, absPath });
  }
  return out;
}

function extractRequiredManifestFiles(manifest) {
  const required = new Set([
    "manifest.json",
    "background.js",
    "content.js",
    "options.html",
    "popup.html",
    "welcome.html",
    "offscreen.html",
    "wasm/hoverbar_core.wasm",
  ]);

  if (manifest.icons && typeof manifest.icons === "object") {
    for (const iconPath of Object.values(manifest.icons)) {
      if (typeof iconPath === "string" && iconPath.length > 0) {
        required.add(iconPath);
      }
    }
  }
  if (manifest.action?.default_icon && typeof manifest.action.default_icon === "object") {
    for (const iconPath of Object.values(manifest.action.default_icon)) {
      if (typeof iconPath === "string" && iconPath.length > 0) {
        required.add(iconPath);
      }
    }
  }
  if (typeof manifest.action?.default_popup === "string") {
    required.add(manifest.action.default_popup);
  }
  if (typeof manifest.options_ui?.page === "string") {
    required.add(manifest.options_ui.page);
  }
  if (typeof manifest.background?.service_worker === "string") {
    required.add(manifest.background.service_worker);
  }
  if (Array.isArray(manifest.content_scripts)) {
    for (const cs of manifest.content_scripts) {
      for (const list of [cs?.js, cs?.css]) {
        if (Array.isArray(list)) {
          for (const item of list) {
            if (typeof item === "string" && item.length > 0) {
              required.add(item);
            }
          }
        }
      }
    }
  }

  return [...required].sort();
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.zipPath, "utf8");
    const raw = entry.data;
    const checksum = crc32(raw);
    const deflated = deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : raw;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(DOS_TIME, 10);
    localHeader.writeUInt16LE(DOS_DATE, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra field length

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE((3 << 8) | 20, 4); // version made by (Unix, 2.0)
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(DOS_TIME, 12);
    centralHeader.writeUInt16LE(DOS_DATE, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal file attrs
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38); // external file attrs (-rw-r--r--)
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // disk with central dir
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function main() {
  const manifestPath = resolve(chromeDir, "manifest.json");
  let manifestRaw;
  try {
    manifestRaw = readFileSync(manifestPath, "utf8");
  } catch {
    throw new Error(`Missing ${manifestPath}. Run "pnpm run build:chrome" first.`);
  }

  const manifest = JSON.parse(manifestRaw);
  const version = String(manifest.version ?? "");
  if (!/^\d+(?:\.\d+){0,3}$/.test(version)) {
    throw new Error(`Invalid manifest version "${version}" in dist/chrome/manifest.json.`);
  }

  const files = collectFiles(chromeDir);
  const foundSet = new Set(files.map((f) => f.relPath));
  const requiredFiles = extractRequiredManifestFiles(manifest);
  const missing = requiredFiles.filter((req) => !foundSet.has(req));
  if (missing.length > 0) {
    throw new Error(`Missing required extension files in dist/chrome: ${missing.join(", ")}`);
  }

  const zipEntries = [];
  const fileChecksums = [];
  for (const file of files) {
    const data = readFileSync(file.absPath);
    if (data.length === 0) {
      throw new Error(`Refusing to package empty file inside dist/chrome: ${file.relPath}`);
    }
    const zipPath = posix.join(ARCHIVE_ROOT_PREFIX, file.relPath);
    zipEntries.push({ zipPath, data });
    fileChecksums.push(`${sha256Hex(data)}  ${zipPath}`);
  }

  const zipName = `hover-bar-v${version}-chrome-unpacked.zip`;
  const shaName = `hover-bar-v${version}-chrome-unpacked.sha256.txt`;
  const zipOutPath = resolve(distDir, zipName);
  const shaOutPath = resolve(distDir, shaName);

  const zipBuffer = buildZipBuffer(zipEntries);
  const zipSha = sha256Hex(zipBuffer);

  writeFileSync(zipOutPath, zipBuffer);
  const shaLines = [`${zipSha}  ${zipName}`, ...fileChecksums, ""].join("\n");
  writeFileSync(shaOutPath, shaLines, "utf8");

  const zipKb = (zipBuffer.length / 1024).toFixed(1);
  console.log(
    `[hover-bar] Packaged ${zipEntries.length} files -> dist/${zipName} (${zipKb} KB, sha256: ${zipSha.slice(0, 12)}...)`,
  );
  console.log(`[hover-bar] Wrote checksums -> dist/${shaName}`);
}

try {
  main();
} catch (err) {
  console.error(`[hover-bar] package:chrome failed: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
