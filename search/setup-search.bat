@echo off
REM ============================================================================
REM  GFP - Dedicated OpenSearch cluster (Windows host + Docker)
REM  Boots OpenSearch + Dashboards on ports 9210 / 5610. Re-runnable: if the
REM  containers already exist they are just started.
REM  ASCII-only on purpose (Windows reads .bat as ANSI).
REM ============================================================================
setlocal enabledelayedexpansion

set SCRIPT_DIR=%~dp0

echo.
echo [1/3] Starting GFP OpenSearch cluster ...
docker compose -f "%SCRIPT_DIR%docker-compose.yml" up -d
if errorlevel 1 (
  echo ERROR: docker compose failed. Is Docker Desktop running?
  exit /b 1
)

echo.
echo [2/3] Waiting for OpenSearch to accept HTTP requests ...
set /a TRIES=0
:waitloop
set /a TRIES+=1
curl -sf http://localhost:9210/ >nul 2>nul
if errorlevel 1 (
  if !TRIES! GEQ 40 (
    echo ERROR: OpenSearch did not become ready in time.
    echo Check: docker logs gfp-search
    exit /b 1
  )
  timeout /t 3 /nobreak >nul
  goto waitloop
)
echo       ready

echo.
echo [3/3] Done.
echo.
echo ============================================================================
echo  OpenSearch API        : http://localhost:9210
echo  OpenSearch Dashboards : http://localhost:5610
echo.
echo  Paste this into GFP backend\.env (use this machine's LAN IP if GFP runs
echo  on a different machine):
echo ----------------------------------------------------------------------------
echo  SEARCH_ENABLED=true
echo  SEARCH_URL=http://localhost:9210
echo  SEARCH_INDEX_PREFIX=gfp
echo ============================================================================
endlocal
