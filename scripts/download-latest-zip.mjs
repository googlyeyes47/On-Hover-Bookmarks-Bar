// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const OWNER = "googlyeyes47";
const REPO = "On-Hover-Bookmarks-Bar";
const USER_AGENT = "hover-bar-testing-download";
const MAX_ZIP_BYTES = 32 * 1024 * 1024;
const ALLOWED_HOSTS = new Set([
  "api.github.com",
  "github.com",
  "codeload.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com",
]);

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const testingDir = resolve(root, "Testing");
const extractDir = resolve(testingDir, "extracted");
const shouldExtract = process.argv.includes("--extract");

function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function assertHttpsGitHubUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Refusing invalid download URL: ${rawUrl}`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Refusing non-HTTPS download URL: ${rawUrl}`);
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`Refusing download from unexpected host: ${parsed.hostname}`);
  }
  return parsed;
}

async function githubFetch(url, accept) {
  assertHttpsGitHubUrl(url);
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      Accept: accept,
      "User-Agent": USER_AGENT,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  assertHttpsGitHubUrl(response.url);
  return response;
}

async function readJson(url) {
  const response = await githubFetch(url, "application/vnd.github+json");
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`GitHub request failed (${response.status}) for ${url}`);
  }
  return response.json();
}

function pickReleaseZipAsset(release) {
  if (!release || !Array.isArray(release.assets)) {
    return null;
  }
  const zipAssets = release.assets.filter(
    (asset) => typeof asset?.name === "string" && asset.name.toLowerCase().endsWith(".zip"),
  );
  const preferred = zipAssets.find((asset) =>
    /^hover-bar-v[\d.]+-chrome-unpacked\.zip$/i.test(asset.name),
  );
  return preferred ?? zipAssets[0] ?? null;
}

function isZipBuffer(buf) {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)
  );
}

async function downloadZip(url) {
  const response = await githubFetch(url, "application/octet-stream");
  if (!response.ok) {
    throw new Error(`Download failed (${response.status}) for ${url}`);
  }
  const lengthHeader = response.headers.get("content-length");
  if (lengthHeader && Number(lengthHeader) > MAX_ZIP_BYTES) {
    throw new Error(`Refusing zip larger than ${MAX_ZIP_BYTES} bytes.`);
  }
  const buf = Buffer.from(await response.arrayBuffer());
  if (buf.length === 0) {
    throw new Error("Downloaded zip was empty.");
  }
  if (buf.length > MAX_ZIP_BYTES) {
    throw new Error(`Refusing zip larger than ${MAX_ZIP_BYTES} bytes.`);
  }
  if (!isZipBuffer(buf)) {
    throw new Error("Downloaded file is not a ZIP archive.");
  }
  return buf;
}

function extractZip(zipPath, destDir) {
  rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true });
  const tar = spawnSync("tar", ["-xf", zipPath, "-C", destDir], {
    stdio: "inherit",
    windowsHide: true,
  });
  if (tar.status === 0) {
    return;
  }
  if (process.platform === "win32") {
    const ps = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Expand-Archive -LiteralPath $env:HB_ZIP -DestinationPath $env:HB_DEST -Force",
      ],
      {
        stdio: "inherit",
        windowsHide: true,
        env: { ...process.env, HB_ZIP: zipPath, HB_DEST: destDir },
      },
    );
    if (ps.status === 0) {
      return;
    }
  }
  throw new Error("Could not extract the downloaded zip. Install tar or unzip it manually.");
}

function findExtractedRoot(destDir) {
  const entries = existsSync(destDir) ? readdirSync(destDir) : [];
  if (entries.length === 1) {
    const only = resolve(destDir, entries[0]);
    if (statSync(only).isDirectory()) {
      return only;
    }
  }
  return destDir;
}

async function resolveLatestZip() {
  const repo = await readJson(`https://api.github.com/repos/${OWNER}/${REPO}`);
  if (!repo || typeof repo.default_branch !== "string") {
    throw new Error(`Could not read GitHub repository ${OWNER}/${REPO}.`);
  }

  const latestRelease = await readJson(
    `https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`,
  );
  const releaseAsset = pickReleaseZipAsset(latestRelease);
  if (releaseAsset?.browser_download_url) {
    return {
      kind: "release-asset",
      url: releaseAsset.browser_download_url,
      fileName: releaseAsset.name,
      version: String(latestRelease.tag_name ?? latestRelease.name ?? "release"),
      commit: null,
      notes:
        "GitHub Release zip. If this is hover-bar-v*-chrome-unpacked.zip, extract it and Load unpacked in Chrome.",
    };
  }

  const branch = repo.default_branch;
  const commit = await readJson(
    `https://api.github.com/repos/${OWNER}/${REPO}/commits/${encodeURIComponent(branch)}`,
  );
  return {
    kind: "source-archive",
    url: `https://github.com/${OWNER}/${REPO}/archive/refs/heads/${encodeURIComponent(branch)}.zip`,
    fileName: `${REPO}-${branch}.zip`,
    version: branch,
    commit: typeof commit?.sha === "string" ? commit.sha : null,
    notes:
      "No GitHub Release zip is published yet, so this is the latest default-branch source archive. Extract it, build with pnpm run package:chrome, then Load unpacked from dist/chrome.",
  };
}

async function main() {
  mkdirSync(testingDir, { recursive: true });
  const target = await resolveLatestZip();
  console.log(`[hover-bar] Downloading latest zip (${target.kind}) from ${target.url}`);

  const zipBuffer = await downloadZip(target.url);
  const zipPath = resolve(testingDir, target.fileName);
  const shaPath = resolve(testingDir, `${target.fileName}.sha256.txt`);
  const metaPath = resolve(testingDir, "latest-download.json");
  const zipSha = sha256Hex(zipBuffer);

  writeFileSync(zipPath, zipBuffer);
  writeFileSync(shaPath, `${zipSha}  ${target.fileName}\n`, "utf8");

  let extractedRoot = null;
  if (shouldExtract) {
    extractZip(zipPath, extractDir);
    extractedRoot = findExtractedRoot(extractDir);
  }

  const metadata = {
    downloadedAt: new Date().toISOString(),
    kind: target.kind,
    sourceUrl: target.url,
    fileName: target.fileName,
    bytes: zipBuffer.length,
    sha256: zipSha,
    version: target.version,
    commit: target.commit,
    extractedTo: extractedRoot,
    notes: target.notes,
  };
  writeFileSync(metaPath, `${JSON.stringify(metadata, null, 2)}\n`, "utf8");

  const zipKb = (zipBuffer.length / 1024).toFixed(1);
  console.log(`[hover-bar] Saved Testing/${target.fileName} (${zipKb} KB)`);
  console.log(`[hover-bar] SHA-256 ${zipSha}`);
  if (extractedRoot) {
    console.log(`[hover-bar] Extracted -> ${extractedRoot}`);
  }
  console.log(`[hover-bar] ${target.notes}`);
}

try {
  await main();
} catch (err) {
  console.error(
    `[hover-bar] download latest zip failed: ${err instanceof Error ? err.message : err}`,
  );
  process.exit(1);
}
