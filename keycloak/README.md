# GFP — Keycloak setup (Windows)

Automated Keycloak setup for GFP Single Sign-On (`AUTH_MODE=oidc`). Pick **one**
of the two scripts below, run it on the machine that will host Keycloak, then
paste the printed values into GFP `backend\.env`.

## What gets created
- Realm **`gfp`**
- Confidential client **`gfp-backend`** with a preset secret and the correct
  redirect URI (`http://localhost:8000/api/auth/oidc/callback`)
- Demo SSO user **`gfp.user` / `gfp@123`**
- **TOTP (2FA) enforced** for all `gfp` users (they set it up on first login)

---

## Option A — fresh Keycloak in Docker (recommended)

Prerequisite: **Docker Desktop** running.

```bat
setup-keycloak.bat
```

This boots a Keycloak 26 container on port **8080**, imports
[`gfp-realm.json`](gfp-realm.json) (realm + client + demo user), waits until it's
ready, and enforces TOTP. Re-running it just restarts the existing container.

## Option B — Keycloak already installed / running

Use this if you already have Keycloak (native install, or a container hosting
other realms) and just want to add the `gfp` realm.

```bat
configure-existing.bat
```

By default it talks to a Docker container named `keycloak`. For a **native**
Windows install, point it at your `kcadm.bat` first:

```bat
set "KCADM=C:\keycloak\bin\kcadm.bat"
configure-existing.bat
```

---

## After running: wire up GFP

Edit `gfp\backend\.env` (the script prints these too):

```
AUTH_MODE=oidc
OIDC_ISSUER=http://<KEYCLOAK_HOST>:8080/realms/gfp
OIDC_CLIENT_ID=gfp-backend
OIDC_CLIENT_SECRET=gfp-backend-secret-change-me-2026
OIDC_REDIRECT_URI=http://localhost:8000/api/auth/oidc/callback
```

- `<KEYCLOAK_HOST>` = `localhost` if Keycloak and GFP run on the same machine,
  otherwise the **LAN IP** of the Keycloak machine (e.g. `192.168.1.50`).
- Restart the GFP backend. The login screen will show a **“Sign in with SSO”**
  button automatically.

## Common tweaks (edit the `.bat` or the admin console)

| Want to… | Do this |
|---|---|
| Make 2FA **optional** (not forced) | change `defaultAction=true` → `false` in the script, or in the console: *Authentication → Required actions → Configure OTP* |
| Change the client **secret** | edit `CLIENT_SECRET` in the script (and keep `.env` in sync), or *Clients → gfp-backend → Credentials* |
| Allow login from **another machine's browser** | add its origin to the client's *Valid redirect URIs* (*Clients → gfp-backend → Settings*) |
| Change admin password | `KC_ADMIN_PASSWORD` in the script (first run only) |

## Security notes (before production)
- **Rotate the client secret** — the shipped value is a placeholder.
- The realm sets `sslRequired=none` for easy LAN/dev use over HTTP. For
  production put Keycloak behind HTTPS and set `sslRequired=external`.
- Change the Keycloak admin password from `admin/admin`.
