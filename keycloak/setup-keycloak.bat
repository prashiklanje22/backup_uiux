@echo off
REM ============================================================================
REM  GFP - Keycloak one-shot setup (Windows host + Docker)
REM  Boots Keycloak, imports the gfp realm (client + demo user), enforces TOTP.
REM  Re-runnable: if the container already exists it is just started.
REM  ASCII-only on purpose (Windows reads .bat as ANSI).
REM ============================================================================
setlocal enabledelayedexpansion

set KC_CONTAINER=keycloak
set KC_IMAGE=quay.io/keycloak/keycloak:26.0
set KC_ADMIN=admin
set KC_ADMIN_PASSWORD=admin
set KC_PORT=8080
set SCRIPT_DIR=%~dp0

echo.
echo [1/4] Starting Keycloak container "%KC_CONTAINER%" ...
docker start %KC_CONTAINER% >nul 2>nul
if errorlevel 1 (
  echo       container not found - creating a new one with realm import
  docker run -d --name %KC_CONTAINER% -p %KC_PORT%:8080 ^
    -e KC_BOOTSTRAP_ADMIN_USERNAME=%KC_ADMIN% ^
    -e KC_BOOTSTRAP_ADMIN_PASSWORD=%KC_ADMIN_PASSWORD% ^
    -v "%SCRIPT_DIR%gfp-realm.json:/opt/keycloak/data/import/gfp-realm.json" ^
    %KC_IMAGE% start-dev --import-realm
  if errorlevel 1 (
    echo ERROR: docker run failed. Is Docker Desktop running?
    exit /b 1
  )
) else (
  echo       existing container started
)

echo.
echo [2/4] Waiting for Keycloak to accept admin login ...
set /a TRIES=0
:waitloop
set /a TRIES+=1
docker exec %KC_CONTAINER% /opt/keycloak/bin/kcadm.sh config credentials ^
  --server http://localhost:8080 --realm master --user %KC_ADMIN% --password %KC_ADMIN_PASSWORD% >nul 2>nul
if errorlevel 1 (
  if !TRIES! GEQ 40 (
    echo ERROR: Keycloak did not become ready in time. Check: docker logs %KC_CONTAINER%
    exit /b 1
  )
  timeout /t 3 /nobreak >nul
  goto waitloop
)
echo       ready

echo.
echo [3/4] Enforcing TOTP (2FA) for all gfp users ...
echo       (to make MFA optional instead, set defaultAction=false below)
docker exec %KC_CONTAINER% /opt/keycloak/bin/kcadm.sh update authentication/required-actions/CONFIGURE_TOTP ^
  -r gfp -s enabled=true -s defaultAction=true >nul 2>nul

echo.
echo [4/4] Done.
echo.
echo ============================================================================
echo  Keycloak admin console : http://localhost:%KC_PORT%   (%KC_ADMIN% / %KC_ADMIN_PASSWORD%)
echo  Demo SSO user          : gfp.user / gfp@123  (will be asked to set up 2FA)
echo.
echo  Paste this into GFP  backend\.env  (replace the host with THIS machine's
echo  LAN IP if the GFP backend runs on a different machine):
echo ----------------------------------------------------------------------------
echo  AUTH_MODE=oidc
echo  OIDC_ISSUER=http://localhost:%KC_PORT%/realms/gfp
echo  OIDC_CLIENT_ID=gfp-backend
echo  OIDC_CLIENT_SECRET=gfp-backend-secret-change-me-2026
echo  OIDC_REDIRECT_URI=http://localhost:8000/api/auth/oidc/callback
echo ============================================================================
endlocal
