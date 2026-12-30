@echo off
rem Double-click to start the map. The first time it downloads what it needs (uv, Python, two small libraries); after that it starts at once.
title Transjakarta Live
pushd "%~dp0"
if not exist live_server.py goto notextracted
set "PATH=%USERPROFILE%\.local\bin;%PATH%"
rem Python reads and writes UTF-8 here, not the Windows code page
set "PYTHONUTF8=1"
rem Windows keeps its own environment, so a .venv copied over from a Mac is never used
set "UV_PROJECT_ENVIRONMENT=%LOCALAPPDATA%\transjakarta-live\venv"

where uv >nul 2>nul
if not errorlevel 1 goto run
echo First start: downloading what the map needs. This takes a minute...
set "UV_NO_MODIFY_PATH=1"
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex"
where uv >nul 2>nul
if errorlevel 1 goto nodownload

:run
uv run --frozen live_server.py --open
if errorlevel 1 goto stopped
exit /b 0

:notextracted
echo Extract the whole folder from the zip first, then double-click this file again.
pause
exit /b 1

:nodownload
echo The download failed. Check your internet connection and try again.
pause
exit /b 1

:stopped
echo.
echo The map stopped. The message above says why.
pause
exit /b 1
