@echo off
rem QA command launcher for Windows shells where `node` is not on PATH.
rem Usage: qa\qa.cmd <harness|db-reset|smoke|guards|plan|api-tests|start-backend> [args...]
setlocal
set "QA_DIR=%~dp0"
set "NODE_EXE="
where node >nul 2>nul
if not errorlevel 1 set "NODE_EXE=node"
if not defined NODE_EXE if exist "C:\Program Files\nodejs\node.exe" set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_EXE (
  1>&2 echo qa: node.exe not found. Install Node 26 or add it to PATH.
  exit /b 1
)
"%NODE_EXE%" "%QA_DIR%tools\qa.mjs" %*
exit /b %ERRORLEVEL%
