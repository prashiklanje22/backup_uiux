@echo off
REM ============================================================================
REM  GFP - Create a Keycloak user (interactive)
REM  Run this on the machine where Keycloak is running in Docker.
REM  Prompts for username / email / name / password, then creates the user
REM  in the given realm via `docker exec <container> kcadm.sh`.
REM  Optionally forces password change and TOTP enrolment on first login.
REM  ASCII-only on purpose (Windows reads .bat as ANSI).
REM ============================================================================
setlocal enabledelayedexpansion

echo.
echo ============================================================================
echo  GFP Keycloak - create user
echo  Press Enter to accept the default shown in [brackets].
echo ============================================================================
echo.

REM ---- Connection prompts ------------------------------------------------------
set "KC_CONTAINER=keycloak"
set /p "KC_CONTAINER=Docker container name           [%KC_CONTAINER%]: "

set "KC_ADMIN=admin"
set /p "KC_ADMIN=Keycloak admin username          [%KC_ADMIN%]: "

set "KC_ADMIN_PASSWORD=admin"
set /p "KC_ADMIN_PASSWORD=Keycloak admin password          [%KC_ADMIN_PASSWORD%]: "

set "KC_INTERNAL=http://localhost:8080"
set /p "KC_INTERNAL=Keycloak URL inside container   [%KC_INTERNAL%]: "

set "KC_REALM=gfp"
set /p "KC_REALM=Realm name                       [%KC_REALM%]: "

REM ---- User detail prompts -----------------------------------------------------
set "U_USERNAME="
set /p "U_USERNAME=Username (becomes GFP login_id) : "
if "%U_USERNAME%"=="" (
  echo ERROR: username is required.
  exit /b 1
)

set "U_EMAIL="
set /p "U_EMAIL=Email                            : "

set "U_FIRST="
set /p "U_FIRST=First name                       : "

set "U_LAST="
set /p "U_LAST=Last name                        : "

set "U_PASSWORD="
set /p "U_PASSWORD=Initial password                : "
if "%U_PASSWORD%"=="" (
  echo ERROR: password is required.
  exit /b 1
)

set "FORCE_PW_CHANGE=Y"
set /p "FORCE_PW_CHANGE=Force password change on 1st login? Y/N [%FORCE_PW_CHANGE%]: "

set "FORCE_TOTP=Y"
set /p "FORCE_TOTP=Force TOTP 2FA setup on 1st login? Y/N  [%FORCE_TOTP%]: "

echo.
echo ---- Summary ----------------------------------------------------------------
echo  Container / Realm : %KC_CONTAINER% / %KC_REALM%
echo  Admin             : %KC_ADMIN%
echo  Username          : %U_USERNAME%
echo  Email             : %U_EMAIL%
echo  Full name         : %U_FIRST% %U_LAST%
echo  Force PW change   : %FORCE_PW_CHANGE%
echo  Force TOTP setup  : %FORCE_TOTP%
echo -----------------------------------------------------------------------------
set "CONFIRM=Y"
set /p "CONFIRM=Proceed? Y/N                     [%CONFIRM%]: "
if /I not "%CONFIRM%"=="Y" (
  echo Aborted.
  exit /b 1
)

REM ---- kcadm runner ------------------------------------------------------------
set "KC=docker exec %KC_CONTAINER% /opt/keycloak/bin/kcadm.sh"

echo.
echo [1/4] Logging into Keycloak as %KC_ADMIN% ...
%KC% config credentials --server %KC_INTERNAL% --realm master --user %KC_ADMIN% --password %KC_ADMIN_PASSWORD%
if errorlevel 1 (
  echo ERROR: cannot reach Keycloak inside container "%KC_CONTAINER%".
  echo        Check:  docker ps    and    docker logs %KC_CONTAINER%
  exit /b 1
)

echo.
echo [2/4] Creating user "%U_USERNAME%" in realm "%KC_REALM%" ...
%KC% create users -r %KC_REALM% -s username=%U_USERNAME% -s enabled=true -s emailVerified=true -s email=%U_EMAIL% -s firstName=%U_FIRST% -s lastName=%U_LAST%
if errorlevel 1 (
  echo NOTE: create may have failed because the user already exists. Continuing to
  echo       resolve the id so we can set the password and required actions.
)

echo.
echo [3/4] Setting initial password ...
%KC% set-password -r %KC_REALM% --username %U_USERNAME% --new-password %U_PASSWORD%
if errorlevel 1 (
  echo ERROR: could not set password for %U_USERNAME%.
  exit /b 1
)

echo.
echo [4/4] Applying required actions ...
set "REQ_ACTIONS="
if /I "%FORCE_PW_CHANGE%"=="Y" set "REQ_ACTIONS=\"UPDATE_PASSWORD\""
if /I "%FORCE_TOTP%"=="Y" (
  if defined REQ_ACTIONS (
    set "REQ_ACTIONS=!REQ_ACTIONS!,\"CONFIGURE_TOTP\""
  ) else (
    set "REQ_ACTIONS=\"CONFIGURE_TOTP\""
  )
)

if defined REQ_ACTIONS (
  REM Resolve internal user id, then patch requiredActions
  set "UID="
  for /f "usebackq tokens=*" %%i in (`%KC% get users -r %KC_REALM% -q username^=%U_USERNAME% --fields id --format csv --noquotes ^| findstr /r "^[0-9a-f-]"`) do set "UID=%%i"
  if defined UID (
    %KC% update users/!UID! -r %KC_REALM% -s "requiredActions=[!REQ_ACTIONS!]"
  ) else (
    echo WARN: could not resolve user id - set required actions manually in the admin console.
  )
) else (
  echo       none selected - user will log in with the password as-is.
)

echo.
echo ============================================================================
echo  Done. User "%U_USERNAME%" created in realm "%KC_REALM%".
echo.
echo  What happens on first SSO login in GFP:
echo   - Keycloak prompts them to change password (if forced) and set up TOTP.
echo   - GFP auto-creates the app_users row (OIDC_AUTO_PROVISION=true) OR links
echo     an existing GFP user whose login_id / email matches this username / email.
echo   - Roles are NOT copied from Keycloak. A GFP admin must assign roles from
echo     the GFP Users admin page after the first successful SSO login.
echo ============================================================================
endlocal
