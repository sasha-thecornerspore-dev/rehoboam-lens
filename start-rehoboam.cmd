@echo off
title Rehoboam
setlocal EnableDelayedExpansion
set "REPO=%~dp0"
cd /d "%REPO%"

rem --- Prefer the portable Node 26.12.1 the workspace requires.
if exist "D:\tools\node-v26.12.1-win-x64\node.exe" (
  set "PATH=D:\tools\node-v26.12.1-win-x64;%PATH%"
)

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo   Node.js was not found on PATH.
  echo   Expected it at D:\tools\node-v26.12.1-win-x64 or installed system-wide.
  echo.
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set "NODEV=%%v"
echo   Node !NODEV!

if not exist "%REPO%apps\ui\node_modules" (
  echo   Dependencies are missing. Installing - this takes a few minutes.
  where pnpm >nul 2>&1 || call npm i -g pnpm@12.12.0
  call pnpm install
  if errorlevel 1 (
    echo   Install failed.
    pause
    exit /b 1
  )
)

echo   Starting data service and UI...
start "rehoboam-api" /min cmd /c "node ""%REPO%dev-stub-api.mjs"""
start "rehoboam-ui" /min cmd /c "cd /d ""%REPO%apps\ui"" && npx vite --port 3000"

set /a tries=0
:waitloop
timeout /t 1 /nobreak >nul
set /a tries+=1
powershell -NoProfile -Command "try{(Invoke-WebRequest -UseBasicParsing http://localhost:3000 -TimeoutSec 2)^|Out-Null;exit 0}catch{exit 1}" >nul 2>&1
if not errorlevel 1 goto ready
if !tries! lss 45 goto waitloop

echo.
echo   The UI did not come up on port 3000. Check the minimised windows.
pause
exit /b 1

:ready
start "" http://localhost:3000
echo.
echo   Running at http://localhost:3000
echo   The intro runs for about 8 seconds, then hover, click and drag the ring.
echo   Drop a CSV, JSON, XML, markdown table or log file onto it.
echo.
echo   Press any key in this window to stop everything.
pause >nul
taskkill /FI "WINDOWTITLE eq rehoboam-api*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq rehoboam-ui*" /T /F >nul 2>&1
exit /b 0
