# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)
#
# Windows PowerShell 5.1+ / 7+ installer and uninstaller for the Hover Bar
# Native Messaging Host (`com.hoverbar.bridge`, v1.7.0).

[CmdletBinding()]
param(
    [string]$ExtensionId = "",
    [string]$Binary = "",
    [string]$Browsers = "",
    [switch]$Uninstall,
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$HostName = "com.hoverbar.bridge"
$BridgeVersion = "1.7.0"
$AllBrowsers = @("chrome", "chromium", "brave", "edge", "vivaldi")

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
                if (Test-Path -Path $p) {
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

function ConvertTo-JsonStringEscaped {
    param([string]$Value)
    return $Value.Replace("\", "\\").Replace('"', '\"')
}

if ($Uninstall) {
    if ([string]::IsNullOrWhiteSpace($Browsers)) {
        $Browsers = "all"
    }
    $targetBrowsers = Resolve-TargetBrowsers -Spec $Browsers

    foreach ($b in $targetBrowsers) {
        $regPath = $BrowserRegistryMap[$b]
        if (Test-Path -Path $regPath) {
            if ($DryRun) {
                Write-Host "[dry-run] Would remove registry key: $regPath"
            }
            else {
                Remove-Item -Path $regPath -Recurse -Force
                Write-Host "Removed registry key: $regPath"
            }
        }
    }

    $remainingBrowsers = @()
    foreach ($b in $AllBrowsers) {
        $regPath = $BrowserRegistryMap[$b]
        if (Test-Path -Path $regPath) {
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
            if (Test-Path -Path $filePath) {
                if ($DryRun) {
                    Write-Host "[dry-run] Would remove file: $filePath"
                }
                else {
                    Remove-Item -Path $filePath -Force
                    Write-Host "Removed file: $filePath"
                }
            }
        }

        if (Test-Path -Path $InstallDir) {
            $remaining = Get-ChildItem -Path $InstallDir -Force -ErrorAction SilentlyContinue
            if (-not $remaining) {
                if ($DryRun) {
                    Write-Host "[dry-run] Would remove empty directory: $InstallDir"
                }
                else {
                    Remove-Item -Path $InstallDir -Force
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
if ($ExtensionId -cnotmatch '^[a-p]{32}$') {
    throw "Invalid -ExtensionId '$ExtensionId'. Must match ^[a-p]{32}$ (32 lowercase letters a-p)."
}

if ([string]::IsNullOrWhiteSpace($Binary)) {
    $repoRoot = Split-Path -Parent $PSScriptRoot
    $Binary = Join-Path $repoRoot "crates\hoverbar-bridge\target\release\hoverbar-bridge.exe"
}
if (-not (Test-Path -Path $Binary -PathType Leaf)) {
    throw "Bridge binary not found at '$Binary'. Build it first with: cargo build --release --manifest-path crates/hoverbar-bridge/Cargo.toml"
}

if ([string]::IsNullOrWhiteSpace($Browsers)) {
    $Browsers = "auto"
}
$targetBrowsers = Resolve-TargetBrowsers -Spec $Browsers

$resolvedSourceBin = (Resolve-Path -Path $Binary).Path

if ($DryRun) {
    Write-Host "[dry-run] Would create directory: $InstallDir"
    Write-Host "[dry-run] Would install binary: $resolvedSourceBin -> $InstallBin"
    Write-Host "[dry-run] Would write UTF-8 (no BOM) manifest: $ManifestPath"
    foreach ($b in $targetBrowsers) {
        Write-Host "[dry-run] Would set HKCU registry key: $($BrowserRegistryMap[$b]) -> $ManifestPath"
    }
    Write-Host "[dry-run] Would run live .NET Process framed ping self-test against $InstallBin"
    exit 0
}

if (-not (Test-Path -Path $InstallDir)) {
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

if ($resolvedSourceBin -ine $InstallBin) {
    $tmpBin = Join-Path $InstallDir (".hoverbar-bridge-" + [Guid]::NewGuid().ToString("N") + ".tmp")
    Copy-Item -Path $resolvedSourceBin -Destination $tmpBin -Force
    Move-Item -Path $tmpBin -Destination $InstallBin -Force
}
Write-Host "Installed binary: $InstallBin"

$escapedBin = ConvertTo-JsonStringEscaped -Value $InstallBin
$manifestJson = @"
{
  "name": "$HostName",
  "description": "Hover Bar Native Messaging Bridge (v$BridgeVersion)",
  "path": "$escapedBin",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://$ExtensionId/"
  ]
}
"@

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$tmpManifest = Join-Path $InstallDir (".$HostName-" + [Guid]::NewGuid().ToString("N") + ".tmp")
[System.IO.File]::WriteAllText($tmpManifest, $manifestJson + "`n", $utf8NoBom)
Move-Item -Path $tmpManifest -Destination $ManifestPath -Force
Write-Host "Installed manifest: $ManifestPath"

foreach ($b in $targetBrowsers) {
    $regPath = $BrowserRegistryMap[$b]
    if (-not (Test-Path -Path $regPath)) {
        New-Item -Path $regPath -Force | Out-Null
    }
    Set-ItemProperty -Path $regPath -Name "(Default)" -Value $ManifestPath
    Write-Host "Registered browser ($b): $regPath"
}

Invoke-PingSelfTest -BinPath $InstallBin
Write-Host "Hover Bar bridge installation complete."
