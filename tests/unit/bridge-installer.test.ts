import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BRIDGE_ARCHIVE_TAR_URL,
  BRIDGE_ARCHIVE_ZIP_URL,
  buildUnixInstallerScript,
  buildWindowsInstallerScript,
  sanitizeBridgeExtensionId,
} from "../../src/options/bridge-installer";

const SAMPLE_EXT_ID = "abcdefghijklmnopabcdefghijklmnop";

describe("Standalone 1-Click Native Bridge Installers (Chrome Web Store ready)", () => {
  it("sanitizes Extension IDs to prevent batch/shell metacharacter injection", () => {
    expect(sanitizeBridgeExtensionId(SAMPLE_EXT_ID)).toBe(SAMPLE_EXT_ID);
    expect(sanitizeBridgeExtensionId('abc"; calc.exe & %TEMP% !PATH! $(id) `uname`')).toBe(
      "abccalcexeTEMPPATHiduname",
    );
  });

  it("generates a standalone Windows .cmd installer with zero git or repo-path prompts", () => {
    const script = buildWindowsInstallerScript(SAMPLE_EXT_ID);

    // Must use Windows CRLF line endings and DisableDelayedExpansion (safe for `!` in paths)
    expect(script).toContain("\r\n");
    expect(script).toContain("setlocal EnableExtensions DisableDelayedExpansion");

    // Pre-fills sanitized extension ID and official GitHub HTTPS archive URL
    expect(script).toContain(`set "HOVERBAR_EXT_ID=${SAMPLE_EXT_ID}"`);
    expect(script).toContain(`set "HB_ARCHIVE_URL=${BRIDGE_ARCHIVE_ZIP_URL}"`);

    // Auto-fetches over TLS 1.2 PowerShell using env vars (safe for spaces/quotes in paths)
    expect(script).toContain("SecurityProtocolType]::Tls12");
    expect(script).toContain("$env:HB_ARCHIVE_URL");
    expect(script).toContain("$env:HB_STAGE_DIR");
    expect(script).toContain("Expand-Archive");

    // Zero repo-path prompts, zero git dependency, zero stale Downloads folder scanning
    expect(script).not.toContain("Folder path or type clone");
    expect(script).not.toContain("git clone");
    expect(script).not.toContain("Downloads\\On-Hover-Bookmarks-Bar");

    // Offers safe choice-based winget auto-install when Rust/cargo is missing & cleans up staging dir
    expect(script).toContain('choice /C YN /M "Install Rust automatically with winget now"');
    expect(script).toContain("winget install --id Rustlang.Rustup");
    expect(script).toContain(":cleanup");
    expect(script).toContain('rmdir /s /q "%HB_STAGE_DIR%"');
  });

  it.each(["macos", "linux"] as const)(
    "generates a standalone, bash-valid %s installer with zero git or repo-path prompts",
    (targetOs) => {
      const script = buildUnixInstallerScript(SAMPLE_EXT_ID, targetOs);

      expect(script.startsWith("#!/usr/bin/env bash\n")).toBe(true);
      expect(script).toContain(`HOVERBAR_EXT_ID="${SAMPLE_EXT_ID}"`);
      expect(script).toContain(`ARCHIVE_URL="${BRIDGE_ARCHIVE_TAR_URL}"`);
      expect(script).toContain("trap cleanup EXIT");
      expect(script).toContain("tar -xz -C");
      expect(script).toContain("curl -fsSL");
      expect(script).toContain("wget -qO-");

      // Zero repo-path prompts, zero git dependency, zero stale Downloads folder scanning
      expect(script).not.toContain("Folder path or type clone");
      expect(script).not.toContain("git clone");
      expect(script).not.toContain("Downloads/On-Hover-Bookmarks-Bar");

      // Verify generated bash script passes real `bash -n` syntax validation
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hb-installer-test-"));
      try {
        const scriptPath = path.join(tmpDir, `install-${targetOs}.sh`);
        fs.writeFileSync(scriptPath, script, "utf8");
        execFileSync("bash", ["-n", scriptPath], { stdio: "pipe" });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  );
});
