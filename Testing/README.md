# Testing — Latest Zip Download

This folder is the local drop point for the latest Hover Bar zip. Downloads run on your machine and do **not** use GitHub Actions or any other CI.

## Download the latest zip

From the repository root:

```bash
pnpm run download:latest-zip
```

Or:

- **Windows:** double-click [`Download-Latest-Zip.cmd`](./Download-Latest-Zip.cmd)
- **macOS / Linux:** `bash Testing/download-latest-zip.sh`

The downloader writes these files here (gitignored):

| File | Purpose |
| :--- | :--- |
| `On-Hover-Bookmarks-Bar-main.zip` | Latest `main` source archive, used when no GitHub Release zip exists |
| `hover-bar-v*-chrome-unpacked.zip` | Packaged Chrome extension, used automatically if a GitHub Release publishes one |
| `*.sha256.txt` | SHA-256 checksum of the downloaded zip |
| `latest-download.json` | Source URL, commit, size, and checksum |
| `extracted/` | Unzipped contents |

Direct source URL (current latest zip, because this repo has no GitHub Releases yet):

```text
https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar/archive/refs/heads/main.zip
```

## Load in Chrome after download

The GitHub `main.zip` is **source**, not a built extension. Chrome cannot Load unpacked from that archive until it is built.

1. Extract `On-Hover-Bookmarks-Bar-main.zip` (the download script already extracts into `Testing/extracted/` when launched with `--extract`).
2. Open a terminal in the extracted `On-Hover-Bookmarks-Bar-main` folder.
3. Install and package:

   ```bash
   pnpm install
   pnpm run package:chrome
   ```

4. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `dist/chrome`.

If a future GitHub Release includes `hover-bar-v*-chrome-unpacked.zip`, extract that zip and Load unpacked from the folder that contains `manifest.json` at its root.

## Local package from this checkout

To build a fresh Chrome zip from the current working tree instead of downloading:

```bash
pnpm install
pnpm run package:chrome
```

That writes `dist/hover-bar-v<version>-chrome-unpacked.zip`.
