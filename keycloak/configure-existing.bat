@echo off
REM ============================================================================
REM  GFP - Configure an ALREADY-RUNNING Keycloak via kcadm (Windows)
REM  Use this when Keycloak is already installed / running WITHOUT the realm
REM  import (e.g. it hosts other realms). Creates the gfp realm, the
REM  gfp-backend client, a demo user, and enforces TOTP. Safe to re-run
REM  (steps that already exist just report an error and are skipped).
REM
REM  Docker (default):  configure-existing.bat
REM  Native install:    set "KCADM=C:\keycloak\bin\kcadm.bat" ^& configure-existing.bat
REM  ASCII-only (Windows reads .bat as ANSI).
REM ============================================================================
setlocal

set KC_CONTAINER=keycloak
set KC_ADMIN=admin
set KC_ADMIN_PASSWORD=admin
set KC_SERVER=http://localhost:8080
set CLIENT_SECRET=gfp-backend-secret-change-me-2026

REM kcadm runner: native path if KCADM is set, else via docker exec
if defined KCADM (
  set "KC=call "%KCADM%""
) else (
  set "KC=docker exec %KC_CONTAINER% /opt/keycloak/bin/kcadm.sh"
)

echo.
echo [*] Logging in as %KC_ADMIN% ...
%KC% config credentials --server %KC_SERVER% --realm master --user %KC_ADMIN% --password %KC_ADMIN_PASSWORD%
if errorlevel 1 (
  echo ERROR: could not reach Keycloak at %KC_SERVER%. Is it running?
  exit /b 1
)

echo.
echo [*] Creating realm 'gfp' (skipped if it already exists) ...
%KC% create realms -s realm=gfp -s enabled=true -s sslRequired=none

echo.
echo [*] Creating client 'gfp-backend' (skipped if it already exists) ...
%KC% create clients -r gfp -s clientId=gfp-backend -s enabled=true -s protocol=openid-connect -s publicClient=false -s standardFlowEnabled=true -s directAccessGrantsEnabled=false -s secret=%CLIENT_SECRET% -s "redirectUris=[\"http://localhost:8000/api/auth/oidc/callback\",\"http://localhost:8000/*\",\"http://127.0.0.1:8000/*\"]" -s "webOrigins=[\"*\"]"

echo.
echo [*] Creating demo user gfp.user (skipped if it already exists) ...
%KC% create users -r gfp -s username=gfp.user -s enabled=true -s emailVerified=true -s email=gfp.user@example.com -s firstName=GFP -s lastName=User
%KC% set-password -r gfp --username gfp.user --new-password gfp@123

echo.
echo [*] Enforcing TOTP (2FA) for all gfp users ...
echo     (to make MFA optional instead, set defaultAction=false)
%KC% update authentication/required-actions/CONFIGURE_TOTP -r gfp -s enabled=true -s defaultAction=true

echo.
echo ============================================================================
echo  Done. Paste into GFP  backend\.env  (use this machine's LAN IP if GFP
echo  runs on a different machine):
echo ----------------------------------------------------------------------------
echo  AUTH_MODE=oidc
echo  OIDC_ISSUER=%KC_SERVER%/realms/gfp
echo  OIDC_CLIENT_ID=gfp-backend
echo  OIDC_CLIENT_SECRET=%CLIENT_SECRET%
echo  OIDC_REDIRECT_URI=http://localhost:8000/api/auth/oidc/callback
echo.
echo  NOTE: if the client already existed with a different secret, set it in the
echo  admin console (Clients ^> gfp-backend ^> Credentials) to match the value above.
echo ============================================================================
endlocal
