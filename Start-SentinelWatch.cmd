@echo off
setlocal
cd /d "%~dp0"
where py.exe >nul 2>nul
if errorlevel 1 (
  echo Install Python 3.11 or later, including the Python launcher.
  exit /b 1
)
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS before building the web application.
  exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
  py -3 -m venv .venv
  if errorlevel 1 exit /b 1
)
set PIP_CACHE_DIR=%CD%\.venv\pip-cache
".venv\Scripts\python.exe" -m pip install -r requirements-web.txt
if errorlevel 1 exit /b 1
pushd frontend
call npm.cmd ci --ignore-scripts --no-fund --no-audit --cache ..\.venv\npm-cache
if errorlevel 1 (popd & exit /b 1)
call npm.cmd run build
if errorlevel 1 (popd & exit /b 1)
popd
set SENTINELWATCH_PUBLIC_DEMO=1
echo Open http://127.0.0.1:8000 in your browser. Press Ctrl+C to stop.
".venv\Scripts\python.exe" -m sentinelwatch
