@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 goto editor
node.exe server.mjs
goto finish

:editor
set "runtime=%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe"
if not exist "%runtime%" set "runtime=%ProgramFiles%\Microsoft VS Code\Code.exe"
if not exist "%runtime%" (
  echo Please install Node.js 22 or later, then run this file again.
  pause
  exit /b 1
)
set "ELECTRON_RUN_AS_NODE=1"
"%runtime%" server.mjs

:finish
if errorlevel 1 (
  pause
  exit /b 1
)
