@echo off
rem SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
rem Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)
rem
rem Double-clickable Windows launcher for the Hover Bar Native Messaging Bridge
rem (com.hoverbar.bridge). Bypasses PowerShell ExecutionPolicy and builds/installs
rem crates\hoverbar-bridge per-user (zero Administrator privileges required).

setlocal EnableExtensions DisableDelayedExpansion
title Hover Bar Native Bridge Installer

set "PS_INSTALLER=%~dp0install-bridge.ps1"
if not exist "%PS_INSTALLER%" (
    echo [ERROR] Could not find "%PS_INSTALLER%".
    echo Keep this file inside the Hover Bar repository's scripts\ folder, or download
    echo the pre-filled 1-click installer from Hover Bar Settings ^> Extensions ^> Native Bridge.
    echo.
    pause
    exit /b 1
)

where powershell.exe >nul 2>&1
if errorlevel 1 (
    echo [ERROR] powershell.exe was not found in PATH.
    echo.
    pause
    exit /b 1
)

echo ============================================================
echo   Hover Bar - Native Shortcut Bridge Installer (Windows)
echo ============================================================
echo.

set "FROM_ARG=0"
set "EXT_ID=%~1"
if defined EXT_ID (
    set "FROM_ARG=1"
    goto :validate_id
)

echo To find your 32-character Hover Bar Extension ID:
echo   1. Open Hover Bar Settings ^> Extensions ^> Native Bridge
echo      ^(or open chrome://extensions with Developer mode enabled^).
echo   2. Copy the 32-letter Extension ID ^(lowercase letters a-p^).
echo.

:prompt_id
set "EXT_ID="
set /p "EXT_ID=Paste your Hover Bar Extension ID and press Enter: "

:validate_id
set "CLEAN_ID="
if defined EXT_ID (
    for /f "usebackq delims=" %%I in (`powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$v = [string]$env:EXT_ID; $v = $v.Trim().Trim([char]34).Trim([char]39); if ($v -cmatch '\A[a-p]{32}\z') { [Console]::Out.Write($v) }"`) do set "CLEAN_ID=%%I"
)

if defined CLEAN_ID goto :run_installer

echo.
echo [ERROR] Invalid Extension ID. It must be exactly 32 lowercase letters ^(a-p^).
if "%FROM_ARG%"=="1" (
    echo Usage: %~nx0 ^<32-char-extension-id^>
    echo.
    pause
    exit /b 1
)
echo Please try again ^(or close this window to cancel^).
echo.
goto :prompt_id

:run_installer
set "EXT_ID=%CLEAN_ID%"
echo.
echo Building and installing Hover Bar Native Bridge for Extension ID: %EXT_ID%
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-bridge.ps1" -Build -ExtensionId "%EXT_ID%"
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if "%EXIT_CODE%"=="0" (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Write-Host 'SUCCESS: Hover Bar Native Bridge is installed and verified!' -ForegroundColor Green"
    echo Next step: Return to Hover Bar Settings ^> Extensions ^> Native Bridge,
    echo click "Enable Native Messaging", then click "Test Bridge Connection".
) else (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Write-Host 'FAILED: Bridge installation exited with code %EXIT_CODE%.' -ForegroundColor Red"
    echo If Rust/cargo is not installed yet, install it from https://rustup.rs and try again.
)

echo.
pause
exit /b %EXIT_CODE%
