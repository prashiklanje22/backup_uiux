@echo off
REM ============================================================================
REM  GFP - Interactive Keycloak configurator
REM  Run this on the machine where Keycloak is ALREADY running in Docker.
REM  It prompts for every value (press Enter to accept the default), then uses
REM  `docker exec <container> kcadm.sh` to create the gfp realm, the
REM  gfp-backend client, a demo user, and (optionally) enforce TOTP.
REM  Safe to re-run: steps that already exist just log an error and continue.
REM  ASCII-only on purpose (Windows reads .bat as ANSI).
REM ============================================================================
setlocal enabledelayedexpansion

echo.
echo ============================================================================
echo  GFP Keycloak interactive setup
echo  Press Enter to accept the default shown in [brackets].
echo ============================================================================
echo.

REM ---- Prompts -----------------------------------------------------------------
set "KC_CONTAINER=keycloak"
set /p "KC_CONTAINER=Docker container name                [%KC_CONTAINER%]: "

set "KC_ADMIN=admin"
set /p "KC_ADMIN=Keycloak admin username              [%KC_ADMIN%]: "

set "KC_ADMIN_PASSWORD=admin"
set /p "KC_ADMIN_PASSWORD=Keycloak admin password              [%KC_ADMIN_PASSWORD%]: "

set "KC_INTERNAL=http://localhost:8080"
set /p "KC_INTERNAL=Keycloak URL from inside container   [%KC_INTERNAL%]: "

set "KC_PUBLIC=http://10.200.11.100:8080"
set /p "KC_PUBLIC=Keycloak URL as GFP backend sees it  [%KC_PUBLIC%]: "

set "KC_REALM=gfp"
set /p "KC_REALM=Realm name                           [%KC_REALM%]: "

set "KC_CLIENT=gfp-backend"
set /p "KC_CLIENT=OIDC client id                       [%KC_CLIENT%]: "

set "KC_SECRET=gfp-backend-secret-change-me-2026"
set /p "KC_SECRET=OIDC client secret                   [%KC_SECRET%]: "

set "GFP_BACKEND=http://localhost:8000"
set /p "GFP_BACKEND=GFP backend base URL (for callback)  [%GFP_BACKEND%]: "

set "KC_USER=gfp.user"
set /p "KC_USER=Demo SSO username                    [%KC_USER%]: "

set "KC_USER_PW=gfp@123"
set /p "KC_USER_PW=Demo SSO password                    [%KC_USER_PW%]: "

set "KC_USER_EMAIL=gfp.user@example.com"
set /p "KC_USER_EMAIL=Demo SSO email                       [%KC_USER_EMAIL%]: "

set "FORCE_TOTP=Y"
set /p "FORCE_TOTP=Force TOTP 2FA for all users? Y/N    [%FORCE_TOTP%]: "

echo.
echo ---- Summary ----------------------------------------------------------------
echo  Container         : %KC_CONTAINER%
echo  Admin             : %KC_ADMIN% / %KC_ADMIN_PASSWORD%
echo  Internal URL      : %KC_INTERNAL%
echo  Public URL        : %KC_PUBLIC%
echo  Realm / Client    : %KC_REALM% / %KC_CLIENT%
echo  Client secret     : %KC_SECRET%
echo  GFP backend       : %GFP_BACKEND%
echo  Demo user         : %KC_USER% / %KC_USER_PW%   (%KC_USER_EMAIL%)
echo  Force TOTP        : %FORCE_TOTP%
echo -----------------------------------------------------------------------------
set "CONFIRM=Y"
set /p "CONFIRM=Proceed with these values? Y/N       [%CONFIRM%]: "
if /I not "%CONFIRM%"=="Y" (
  echo Aborted.
  exit /b 1
)

REM ---- kcadm runner ------------------------------------------------------------
set "KC=docker exec %KC_CONTAINER% /opt/keycloak/bin/kcadm.sh"

echo.
echo [1/5] Logging into Keycloak as %KC_ADMIN% ...
%KC% config credentials --server %KC_INTERNAL% --realm master --user %KC_ADMIN% --password %KC_ADMIN_PASSWORD%
if errorlevel 1 (
  echo ERROR: cannot reach Keycloak at %KC_INTERNAL% inside container "%KC_CONTAINER%".
  echo        Check:  docker ps    and    docker logs %KC_CONTAINER%
  exit /b 1
)

echo.
echo [2/5] Creating realm "%KC_REALM%" (skipped if it already exists) ...
%KC% create realms -s realm=%KC_REALM% -s enabled=true -s sslRequired=none -s loginWithEmailAllowed=true -s rememberMe=true

echo.
echo [3/5] Creating client "%KC_CLIENT%" (skipped if it already exists) ...
set "REDIR1=%GFP_BACKEND%/api/auth/oidc/callback"
set "REDIR2=%GFP_BACKEND%/*"
%KC% create clients -r %KC_REALM% -s clientId=%KC_CLIENT% -s enabled=true -s protocol=openid-connect -s publicClient=false -s standardFlowEnabled=true -s directAccessGrantsEnabled=false -s secret=%KC_SECRET% -s "redirectUris=[\"%REDIR1%\",\"%REDIR2%\"]" -s "webOrigins=[\"*\"]"

REM Ensure secret matches even if the client already existed
echo.
echo [3b] Ensuring client secret matches ...
for /f "usebackq tokens=*" %%i in (`%KC% get clients -r %KC_REALM% -q clientId^=%KC_CLIENT% --fields id --format csv --noquotes ^| findstr /r "^[0-9a-f-]"`) do set "CID=%%i"
if defined CID (
  %KC% update clients/!CID! -r %KC_REALM% -s secret=%KC_SECRET% -s "redirectUris=[\"%REDIR1%\",\"%REDIR2%\"]" -s "webOrigins=[\"*\"]"
) else (
  echo       could not resolve client id - set the secret manually in the admin console if needed.
)

echo.
echo [4/5] Creating demo user "%KC_USER%" (skipped if it already exists) ...
%KC% create users -r %KC_REALM% -s username=%KC_USER% -s enabled=true -s emailVerified=true -s email=%KC_USER_EMAIL% -s firstName=GFP -s lastName=User
%KC% set-password -r %KC_REALM% --username %KC_USER% --new-password %KC_USER_PW%

echo.
echo [5/5] TOTP required action ...
if /I "%FORCE_TOTP%"=="Y" (
  echo       enforcing TOTP for all %KC_REALM% users
  %KC% update authentication/required-actions/CONFIGURE_TOTP -r %KC_REALM% -s enabled=true -s defaultAction=true
) else (
  echo       leaving TOTP optional
  %KC% update authentication/required-actions/CONFIGURE_TOTP -r %KC_REALM% -s enabled=true -s defaultAction=false
)

echo.
echo ============================================================================
echo  Done. Paste this into GFP  backend\.env  on the GFP machine:
echo ----------------------------------------------------------------------------
echo  AUTH_MODE=oidc
echo  OIDC_ISSUER=%KC_PUBLIC%/realms/%KC_REALM%
echo  OIDC_CLIENT_ID=%KC_CLIENT%
echo  OIDC_CLIENT_SECRET=%KC_SECRET%
echo  OIDC_REDIRECT_URI=%GFP_BACKEND%/api/auth/oidc/callback
echo ----------------------------------------------------------------------------
echo  Demo SSO login : %KC_USER% / %KC_USER_PW%
if /I "%FORCE_TOTP%"=="Y" echo                   (will be asked to set up 2FA on first login)
echo  Admin console  : %KC_PUBLIC%   (%KC_ADMIN% / %KC_ADMIN_PASSWORD%)
echo.
echo  If the GFP frontend/backend is accessed from another LAN machine, add that
echo  origin to the client's Valid redirect URIs:
echo    Admin console ^> Clients ^> %KC_CLIENT% ^> Settings ^> Valid redirect URIs
echo ============================================================================
endlocal
