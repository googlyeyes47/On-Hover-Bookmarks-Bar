@echo off
rem SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
rem Copyright (c) 2026 googlyeyes47 (https://github.com/googlyeyes47/On-Hover-Bookmarks-Bar)
rem
rem Double-clickable Windows launcher that downloads the latest Hover Bar zip
rem into this Testing folder. Does not use GitHub Actions / CI.

setlocal EnableExtensions DisableDelayedExpansion
title Hover Bar - Download Latest Zip

set "REPO_ROOT=%~dp0.."
set "DOWNLOAD_SCRIPT=%REPO_ROOT%\scripts\download-latest-zip.mjs"

if not exist "%DOWNLOAD_SCRIPT%" (
    echo [ERROR] Could not find "%DOWNLOAD_SCRIPT%".
    echo Keep this file inside the Hover Bar repository's Testing folder.
    echo.
    pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH.
    echo Install Node.js 22+ from https://nodejs.org and try again.
    echo.
    pause
    exit /b 1
)

echo ============================================================
echo   Hover Bar - Download Latest Zip for Testing
echo ============================================================
echo.

pushd "%REPO_ROOT%"
node "%DOWNLOAD_SCRIPT%" --extract
set "EXIT_CODE=%ERRORLEVEL%"
popd

echo.
if "%EXIT_CODE%"=="0" (
    echo SUCCESS: Latest zip is in this Testing folder.
    echo See Testing\README.md for how to load it in Chrome.
) else (
    echo FAILED: Download exited with code %EXIT_CODE%.
)

echo.
pause
exit /b %EXIT_CODE%
