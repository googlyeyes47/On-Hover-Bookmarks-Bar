# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)
#
# Windows PowerShell 5.1+ / 7+ installer and uninstaller for the Hover Bar
# Native Messaging Host (`com.hoverbar.bridge`).

[CmdletBinding()]
param(
    [string]$ExtensionId = "",
    [string]$Binary = "",
    [string]$Browsers = "",
    [switch]$Build,
    [switch]$Uninstall,
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$HostName = "com.hoverbar.bridge"
$AllBrowsers = @("chrome", "chromium", "brave", "edge", "vivaldi")
$RepoRoot = Split-Path -Parent $PSScriptRoot
$BridgeCargoToml = Join-Path $RepoRoot "crates\hoverbar-bridge\Cargo.toml"

function Get-BridgeVersion {
    param([string]$CargoTomlPath)

    if (Test-Path -LiteralPath $CargoTomlPath -PathType Leaf) {
        $inPackage = $false
        foreach ($line in (Get-Content -LiteralPath $CargoTomlPath -Encoding UTF8)) {
            $trimmed = $line.Trim()
            if ($trimmed -eq "[package]") {
                $inPackage = $true
                continue
            }
            if ($inPackage -and $trimmed.StartsWith("[")) {
                break
            }
            if ($inPackage -and $trimmed -match '^version\s*=\s*"([^"]+)"') {
                return $Matches[1]
            }
        }
    }
    return "2.0.1"
}

$BridgeVersion = Get-BridgeVersion -CargoTomlPath $BridgeCargoToml

$BrowserRegistryMap = @{
    "chrome"   = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName"
    "chromium" = "HKCU:\Software\Chromium\NativeMessagingHosts\$HostName"
    "brave"    = "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\$HostName"
    "edge"     = "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$HostName"
    "vivaldi"  = "HKCU:\Software\Vivaldi\NativeMessagingHosts\$HostName"
}

$BrowserDetectMap = @{
    "chrome"   = @("HKCU:\Software\Google\Chrome", (Join-Path $env:LOCALAPPDATA "Google\Chrome"))
    "chromium" = @("HKCU:\Software\Chromium", (Join-Path $env:LOCALAPPDATA "Chromium"))
    "brave"    = @("HKCU:\Software\BraveSoftware\Brave-Browser", (Join-Path $env:LOCALAPPDATA "BraveSoftware\Brave-Browser"))
    "edge"     = @("HKCU:\Software\Microsoft\Edge", (Join-Path $env:LOCALAPPDATA "Microsoft\Edge"))
    "vivaldi"  = @("HKCU:\Software\Vivaldi", (Join-Path $env:LOCALAPPDATA "Vivaldi"))
}

$InstallDir = Join-Path $env:LOCALAPPDATA "HoverBarBridge"
$InstallBin = Join-Path $InstallDir "hoverbar-bridge.exe"
$ManifestPath = Join-Path $InstallDir "$HostName.json"

function Resolve-TargetBrowsers {
    param([string]$Spec)

    if ($Spec -eq "all") {
        return $AllBrowsers
    }

    if ($Spec -eq "auto") {
        $detected = @()
        foreach ($b in $AllBrowsers) {
            $probes = $BrowserDetectMap[$b]
            $found = $false
            foreach ($p in $probes) {
                if (Test-Path -LiteralPath $p) {
                    $found = $true
                    break
                }
            }
            if ($found) {
                $detected += $b
            }
        }
        if ($detected.Count -eq 0) {
            $detected = @("chrome")
        }
        return $detected
    }

    $selected = @()
    foreach ($part in ($Spec -split ",")) {
        $trimmed = $part.Trim().ToLowerInvariant()
        if ([string]::IsNullOrEmpty($trimmed)) {
            throw "Empty browser name in -Browsers '$Spec'."
        }
        if ($AllBrowsers -notcontains $trimmed) {
            throw "Unsupported browser '$trimmed'. Valid values: $($AllBrowsers -join ', ')."
        }
        if ($selected -notcontains $trimmed) {
            $selected += $trimmed
        }
    }

    if ($selected.Count -eq 0) {
        throw "No browsers selected."
    }
    return $selected
}

function Read-ExactBytes {
    param(
        [System.IO.Stream]$Stream,
        [int]$Count
    )
    $buffer = New-Object byte[] $Count
    $offset = 0
    while ($offset -lt $Count) {
        $read = $Stream.Read($buffer, $offset, $Count - $offset)
        if ($read -le 0) {
            throw "Unexpected EOF while reading bridge response (read $offset of $Count bytes)."
        }
        $offset += $read
    }
    return $buffer
}

function Invoke-PingSelfTest {
    param([string]$BinPath)

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $BinPath
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi

    if (-not $proc.Start()) {
        throw "Failed to launch bridge binary for self-test: $BinPath"
    }

    try {
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        $reqBytes = $utf8NoBom.GetBytes('{"op":"ping"}')
        $lenBytes = [System.BitConverter]::GetBytes([UInt32]$reqBytes.Length)
        if (-not [System.BitConverter]::IsLittleEndian) {
            [Array]::Reverse($lenBytes)
        }

        $proc.StandardInput.BaseStream.Write($lenBytes, 0, 4)
        $proc.StandardInput.BaseStream.Write($reqBytes, 0, $reqBytes.Length)
        $proc.StandardInput.BaseStream.Flush()
        $proc.StandardInput.Close()

        $respHeader = Read-ExactBytes -Stream $proc.StandardOutput.BaseStream -Count 4
        if (-not [System.BitConverter]::IsLittleEndian) {
            [Array]::Reverse($respHeader)
        }
        $respLen = [System.BitConverter]::ToUInt32($respHeader, 0)
        if ($respLen -eq 0 -or $respLen -gt 4096) {
            throw "Self-test failed: invalid response frame length $respLen."
        }

        $respBytes = Read-ExactBytes -Stream $proc.StandardOutput.BaseStream -Count ([int]$respLen)
        $respJson = $utf8NoBom.GetString($respBytes)

        if (-not $proc.WaitForExit(5000)) {
            $proc.Kill()
            throw "Self-test failed: bridge did not exit cleanly after EOF."
        }
        if ($proc.ExitCode -ne 0) {
            $stderr = $proc.StandardError.ReadToEnd()
            throw "Self-test failed: bridge exited with code $($proc.ExitCode). stderr: $stderr"
        }

        $parsed = $respJson | ConvertFrom-Json
        if (-not $parsed.ok -or $parsed.version -ne $BridgeVersion) {
            throw "Self-test failed: unexpected ping response: $respJson"
        }

        Write-Host "Self-test OK: $respJson"
    }
    finally {
        $proc.Dispose()
    }
}

if ($Uninstall) {
    if ([string]::IsNullOrWhiteSpace($Browsers)) {
        $Browsers = "all"
    }
    $targetBrowsers = Resolve-TargetBrowsers -Spec $Browsers

    foreach ($b in $targetBrowsers) {
        $regPath = $BrowserRegistryMap[$b]
        if (Test-Path -LiteralPath $regPath) {
            if ($DryRun) {
                Write-Host "[dry-run] Would remove registry key: $regPath"
            }
            else {
                Remove-Item -LiteralPath $regPath -Recurse -Force
                Write-Host "Removed registry key: $regPath"
            }
        }
    }

    $remainingBrowsers = @()
    foreach ($b in $AllBrowsers) {
        $regPath = $BrowserRegistryMap[$b]
        if (Test-Path -LiteralPath $regPath) {
            if ($DryRun -and ($targetBrowsers -contains $b)) {
                continue
            }
            $remainingBrowsers += $b
        }
    }

    if ($remainingBrowsers.Count -gt 0) {
        $list = $remainingBrowsers -join ", "
        if ($DryRun) {
            Write-Host "[dry-run] Would keep shared binary and manifest ($InstallDir); registry entries remain for: $list"
        }
        else {
            Write-Host "Keeping shared binary and manifest ($InstallDir); registry entries remain for: $list"
        }
    }
    else {
        foreach ($filePath in @($ManifestPath, $InstallBin)) {
            if (Test-Path -LiteralPath $filePath) {
                if ($DryRun) {
                    Write-Host "[dry-run] Would remove file: $filePath"
                }
                else {
                    Remove-Item -LiteralPath $filePath -Force
                    Write-Host "Removed file: $filePath"
                }
            }
        }

        if (Test-Path -LiteralPath $InstallDir) {
            $remaining = Get-ChildItem -LiteralPath $InstallDir -Force -ErrorAction SilentlyContinue
            if (-not $remaining) {
                if ($DryRun) {
                    Write-Host "[dry-run] Would remove empty directory: $InstallDir"
                }
                else {
                    Remove-Item -LiteralPath $InstallDir -Force
                    Write-Host "Removed directory: $InstallDir"
                }
            }
        }
    }

    Write-Host "Uninstall complete."
    exit 0
}

# Install flow validation
if ([string]::IsNullOrWhiteSpace($ExtensionId)) {
    throw "-ExtensionId is required for installation."
}
if ($ExtensionId -cnotmatch '\A[a-p]{32}\z') {
    throw "Invalid -ExtensionId '$ExtensionId'. Must match \A[a-p]{32}\z (32 lowercase letters a-p)."
}

if ($Build) {
    if ($DryRun) {
        Write-Host "[dry-run] Would build bridge binary with: cargo build --release --manifest-path crates/hoverbar-bridge/Cargo.toml"
    }
    else {
        if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
            throw "cargo not found in PATH. Install Rust (https://rustup.rs) to use -Build."
        }
        Write-Host "Building hoverbar-bridge (v$BridgeVersion)..."
        & cargo build --release --manifest-path $BridgeCargoToml
        if ($LASTEXITCODE -ne 0) {
            throw "cargo build failed with exit code $LASTEXITCODE."
        }
    }
}

if ([string]::IsNullOrWhiteSpace($Binary)) {
    $Binary = Join-Path $RepoRoot "crates\hoverbar-bridge\target\release\hoverbar-bridge.exe"
}

if ($DryRun -and $Build -and -not (Test-Path -LiteralPath $Binary -PathType Leaf)) {
    $resolvedSourceBin = $Binary
}
else {
    if (-not (Test-Path -LiteralPath $Binary -PathType Leaf)) {
        throw "Bridge binary not found at '$Binary'. Build it first with: cargo build --release --manifest-path crates/hoverbar-bridge/Cargo.toml (or pass -Build)"
    }
    $resolvedSourceBin = (Resolve-Path -LiteralPath $Binary).Path
}

if ([string]::IsNullOrWhiteSpace($Browsers)) {
    $Browsers = "auto"
}
$targetBrowsers = Resolve-TargetBrowsers -Spec $Browsers

if ($DryRun) {
    Write-Host "[dry-run] Would run live .NET Process framed ping self-test against $resolvedSourceBin before installing"
    Write-Host "[dry-run] Would create directory: $InstallDir"
    Write-Host "[dry-run] Would install binary: $resolvedSourceBin -> $InstallBin"
    Write-Host "[dry-run] Would write UTF-8 (no BOM) manifest: $ManifestPath"
    foreach ($b in $targetBrowsers) {
        Write-Host "[dry-run] Would set HKCU registry key: $($BrowserRegistryMap[$b]) -> $ManifestPath"
    }
    exit 0
}

# Pre-install live framed ping self-test BEFORE copying binary, writing manifest, or touching HKCU registry
Invoke-PingSelfTest -BinPath $resolvedSourceBin

if (-not (Test-Path -LiteralPath $InstallDir)) {
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

$tmpBin = $null
$tmpManifest = $null

try {
    if ($resolvedSourceBin -ine $InstallBin) {
        $tmpBin = Join-Path $InstallDir (".hoverbar-bridge-" + [Guid]::NewGuid().ToString("N") + ".tmp")
        Copy-Item -LiteralPath $resolvedSourceBin -Destination $tmpBin -Force
        Move-Item -LiteralPath $tmpBin -Destination $InstallBin -Force
        $tmpBin = $null
    }
    Write-Host "Installed binary: $InstallBin"

    $manifestObj = [ordered]@{
        name            = $HostName
        description     = "Hover Bar Native Messaging Bridge (v$BridgeVersion)"
        path            = $InstallBin
        type            = "stdio"
        allowed_origins = @("chrome-extension://$ExtensionId/")
    }
    $manifestJson = $manifestObj | ConvertTo-Json -Depth 3

    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    $tmpManifest = Join-Path $InstallDir (".$HostName-" + [Guid]::NewGuid().ToString("N") + ".tmp")
    [System.IO.File]::WriteAllText($tmpManifest, $manifestJson + "`n", $utf8NoBom)
    Move-Item -LiteralPath $tmpManifest -Destination $ManifestPath -Force
    $tmpManifest = $null
    Write-Host "Installed manifest: $ManifestPath"
}
finally {
    foreach ($tmp in @($tmpBin, $tmpManifest)) {
        if (-not [string]::IsNullOrEmpty($tmp) -and (Test-Path -LiteralPath $tmp)) {
            Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
        }
    }
}

foreach ($b in $targetBrowsers) {
    $regPath = $BrowserRegistryMap[$b]
    if (-not (Test-Path -LiteralPath $regPath)) {
        New-Item -Path $regPath -Force | Out-Null
    }
    Set-ItemProperty -LiteralPath $regPath -Name "(Default)" -Value $ManifestPath
    Write-Host "Registered browser ($b): $regPath"
}

Write-Host "Hover Bar bridge installation complete."
