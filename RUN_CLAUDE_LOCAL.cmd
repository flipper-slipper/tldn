@echo off
setlocal
cd /d "%~dp0"
echo.
echo Building this local review copy of VibeBlocks. Nothing will be pushed or published.
echo.
node --version
if errorlevel 1 goto failure
if not exist node_modules\vite\package.json (
  call npm.cmd ci
  if errorlevel 1 goto failure
)
call npm.cmd run build:plugin
if errorlevel 1 goto failure
cd example-projects\acme-shop
if errorlevel 1 goto failure
echo.
echo Inside Claude Code, run /vibeblocks:map once. Then ask naturally, for example: What should I improve in Acme Shop?
echo.
claude --plugin-dir "..\..\plugin"
if errorlevel 1 goto failure
exit /b 0
:failure
echo.
echo The build or Claude launch did not succeed. Read REVIEW_FIXES_2026-11-13.md.
pause
exit /b 1
