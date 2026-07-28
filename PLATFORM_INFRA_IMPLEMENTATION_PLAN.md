# GFP Platform — Infrastructure & Capability Implementation Plan
_Derived from the client "Tool Technical" stack document, scoped to what we will actually build._
_Date: 2026-07-28_

---

## 0. Scope & decisions

Source: client technical document lists **16 technology layers** (excluding Mobile/Field App).
Current GFP status: the **application layers are done** — Frontend (React+TS), Backend API
(FastAPI), Workflow/BPM (custom engine), Database (PostgreSQL), Reporting (custom report engine).

**Decisions locked in this plan:**

| Layer | Decision |
|---|---|
| Cache (Redis) | ✅ IMPLEMENT — `.env` configurable, optional with in-process fallback |
| Search | ✅ IMPLEMENT — Postgres full-text first, OpenSearch later |
| Message Queue | ✅ IMPLEMENT — arq on Redis (no RabbitMQ/Kafka) |
| ETL/ELT | ✅ IMPLEMENT — APScheduler + SQL (no Airflow) |
| API Gateway | ✅ IMPLEMENT — NGINX + FastAPI middleware (no Kong) |
| Observability | ✅ IMPLEMENT — Prometheus metrics + OTel later |
| Identity (SSO/OIDC) | ✅ IMPLEMENT — `AUTH_MODE=local\|oidc`, Keycloak as IdP |
| Document Generation | ✅ IMPLEMENT — WeasyPrint + Jinja2 (server-side PDF/DOCX) |
| Excel/CSV export | ✅ IMPLEMENT — SheetJS client + openpyxl server |
| **Object Storage (S3)** | ⛔ SKIP for now — keep local disk `backend/uploads/` |
| **Security Testing (SAST/DAST)** | ⛔ SKIP for now |
| **DevOps (CI/CD, K8s)** | ⛔ SKIP for now — keep existing Docker/compose |

---

## 1. Guiding principles

1. **Env-toggled providers with a safe local fallback.** Every capability sits behind a `.env`
   flag and degrades to an in-process/no-op fallback when disabled, so the monolith always runs
   in dev with **zero infra**. (Same pattern as the Redis ask.)
2. **Stay a modular monolith; extract only a few services.** The client doc says "modular monolith
   initially… microservice-ready for scale-critical modules." We keep the domain (form engine,
   workflow, budget ledger, RBAC) in the monolith and extract only capabilities that are
   **shared across our apps** (GFP, NABARD FPO, LOS/eGalaxy) or **independently scalable**.
3. **Consolidate on Redis.** Once Redis is in, it backs cache + task queue + rate-limiting +
   distributed locks — collapsing four needs onto one dependency instead of adding RabbitMQ etc.
4. **Stateless auth via JWT/JWKS.** Every app/service validates tokens locally against the IdP's
   JWKS — no shared session store, no per-request auth call.

### Target topology
```
                         ┌──────────── NGINX / API Gateway ────────────┐
   Browser ── HTTPS ──►  │  /auth/*  → Keycloak (IdP, shared)          │
                         │  /documents/* → Document Service (stateless)│
                         │  /*       → GFP Monolith (FastAPI)          │
                         └──────────────────────┬──────────────────────┘
                                                │  events (arq/Redis)
   Redis ─ cache/queue/locks   PostgreSQL ─ data + FTS     Workers: notifications │ ETL │ search-indexer
```
Shared services (Keycloak, Document Service, Workers) are reusable by **all** our apps, not just GFP.

---

## 2. Implementation per capability

Each item: **what/why → tech → `.env` → where it plugs into GFP → effort.**

### 2.1 Redis (Cache) — the backbone
- **Why:** cache hot master data (dropdowns hammer `/masters/*/lookup` + `/code-master/*`),
  dashboard aggregates, sessions; rate-limiting; distributed locks; queue backend.
- **Tech:** `redis>=5` (`redis.asyncio`).
- **`.env`:**
  ```
  REDIS_ENABLED=false
  REDIS_URL=redis://localhost:6379/0
  CACHE_TTL_DEFAULT=300
  ```
- **Plug-in points:**
  - New `backend/app/core/cache.py` — `async get/set/delete(ttl)`; when `REDIS_ENABLED=false`
    use an in-process dict (dev fallback).
  - Wrap the master/lookup + code-master read endpoints with cache-aside.
  - Replace the budget-ledger `is_locked` DB lock with a Redis lock in
    `backend/app/services/budget_ledger.py` (optional, when enabled).
- **Effort:** S–M.

### 2.2 Search — Postgres FTS first
- **Why:** global search across vouchers/bills/sanctions/procurement + document metadata.
- **Tech:** PostgreSQL `tsvector` + GIN index now; `SEARCH_BACKEND=opensearch` path later.
- **`.env`:** `SEARCH_BACKEND=postgres|opensearch`
- **Plug-in points:**
  - Add a `search_index` table (or a `tsv` column per searchable table) maintained by a trigger
    or by the `after_status_change` hook.
  - New endpoint `GET /api/search?q=&types=` → ranked results across form records.
  - Only stand up OpenSearch + an indexer worker when volume demands it (same query API).
- **Effort:** M.

### 2.3 Message Queue / async jobs — arq on Redis
- **Why:** async notifications, document conversion, ETL triggers, retries — off the request path.
  Today `backend/app/notifications/event_bus.py` is in-process only.
- **Tech:** **arq** (Redis-backed, FastAPI-native). No RabbitMQ/Kafka.
- **`.env`:** `QUEUE_BACKEND=memory|redis` (memory = run inline, as today).
- **Plug-in points:**
  - Make `event_bus` publish to arq when `QUEUE_BACKEND=redis`.
  - A separate worker process (`arq worker`) consumes jobs (same codebase, different deployable).
  - Move notification send + (future) PDF render calls into jobs with retry.
- **Effort:** M.

### 2.4 ETL/ELT — APScheduler + SQL
- **Why:** scheduled pipelines, reconciliation, data-quality checks, reporting-schema refresh.
- **Tech:** **APScheduler** (or arq cron) running SQL/dbt-style transforms. No Airflow/Dagster.
- **`.env`:** `SCHEDULER_ENABLED=false`
- **Plug-in points:**
  - New `backend/app/jobs/` with registered scheduled tasks; guard startup on the flag.
  - Write transforms into a `reporting` schema the report engine reads.
- **Effort:** M.

### 2.5 API Gateway — NGINX + FastAPI middleware
- **Why:** auth enforcement, throttling, versioning, IP allowlist, routing, request logging.
- **Tech:** **NGINX** reverse proxy + FastAPI middleware. Kong/APIM only for public external APIs.
- **`.env`:** `API_PREFIX=/api/v1`, `RATE_LIMIT_PER_MIN=...` (enforced via Redis, see 2.1)
- **Plug-in points:**
  - Version routes under `/api/v1`.
  - NGINX in front of the monolith + shared services; route `/auth/*`, `/documents/*`.
  - FastAPI middleware for rate-limit (Redis counters) + structured request logging.
- **Effort:** S–M (mostly config).

### 2.6 Observability — Prometheus first, OTel next
- **Why:** metrics, traces, logs, alerting, latency/exception dashboards, job-failure visibility.
- **Tech:** `prometheus-fastapi-instrumentator` → `/metrics`; `opentelemetry` auto-instrumentation
  (FastAPI + SQLAlchemy) later; structured JSON logs → Loki/OpenSearch.
- **`.env`:** `METRICS_ENABLED=false`, `OTEL_ENABLED=false`, `OTEL_EXPORTER_OTLP_ENDPOINT=...`
- **Plug-in points:**
  - Mount the instrumentator in `main.py` (guarded by flag) → Prometheus scrapes → Grafana.
  - Switch app logging to structured JSON.
- **Effort:** S to start.

### 2.7 Identity — `AUTH_MODE=local|oidc` (Keycloak)
- **Why:** government SSO / OIDC / SAML / federation. Today: local JWT + MFA (pyotp) only.
- **Shared spine (both modes):** the login step always ends by minting **our own app JWT**
  (`python-jose`) + loading the `users` row + roles. `get_current_user`, RBAC, `stage_role`
  never change — only the front-door authentication varies.
- **`AUTH_MODE=local`** (current): `users` table + passlib/bcrypt + pyotp TOTP → app JWT.
- **`AUTH_MODE=oidc`** (new): **Authlib** OIDC client → Authorization-Code+PKCE to **Keycloak /
  Azure AD / govt IdP** → validate ID token against the IdP **JWKS** → map `email`/`sub` to a
  local user → mint app JWT.
- **`.env`:**
  ```
  AUTH_MODE=local
  OIDC_ISSUER=https://keycloak/realms/gfp
  OIDC_CLIENT_ID=gfp-web
  OIDC_CLIENT_SECRET=...
  OIDC_REDIRECT_URI=https://app/auth/oidc/callback
  JWT_SECRET=...
  ```
- **Plug-in points:**
  - New `backend/app/core/auth/providers/` — `LocalAuthProvider`, `OidcAuthProvider`; select by
    `AUTH_MODE` at startup. Both return a validated `user_id`.
  - New routes `/auth/oidc/login` + `/auth/oidc/callback`.
  - Frontend `core/auth/AuthContext.tsx` + `LoginPage.tsx`: add an "SSO login" path.
  - **User mapping policy:** pre-provisioned (admin links email + assigns role) — recommended for
    govt; JIT-provision with role from IdP group claim as an option.
- **Microservice note:** Keycloak **is** the auth microservice. Run it once; GFP, NABARD, LOS all
  become OIDC clients and validate tokens statelessly via JWKS → SSO across all apps for free.
- **Effort:** M.

### 2.8 Document Generation — WeasyPrint + Jinja2 (server-side)
- **Why:** authoritative Sanction Orders, vouchers, challans, POs, contracts, payroll, certificates.
  Today only client-side jsPDF + e-sign panel exist (the "Order PDF isn't an engine" gap).
- **Tech:** **WeasyPrint** (HTML+CSS → PDF) driven by **Jinja2** templates (we already template
  everything). `python-docx` for editable DOCX. Digital signature via **pyHanko** (PAdES) or a
  govt DSC/eMudhra adapter.
- **Design — a config-driven "doc template" engine mirroring the form generator:**
  - A `doc_templates` table: `code`, `doc_type`, `html_template`, `data_sql/mapping`, `output`.
  - Render: fetch record → bind to Jinja HTML → WeasyPrint → PDF → store (local disk for now) →
    attach to the record.
  - Trigger from workflow: `after_status_change` (e.g. Sanction APPROVED → render Order PDF).
- **`.env`:** `DOC_ENGINE_ENABLED=true`, `DOC_SIGN_ENABLED=false`
- **Plug-in points:** new `backend/app/documents/` service module; can later become the standalone
  **Document Service** (stateless, scaled independently, reused by all apps).
- **Effort:** M — high value.

### 2.9 Excel/CSV export
- **Why:** client doc asks "PDF/Excel exports"; we have PDF (jsPDF), no Excel.
- **Tech:** **SheetJS (xlsx)** client-side; **openpyxl** server-side for large/scheduled reports.
- **Plug-in points:** "Export Excel" button on list + report pages (alongside existing jsPDF);
  server-side xlsx for the report engine's scheduled exports.
- **Effort:** S.

---

## 3. What becomes a microservice vs stays in the monolith

| Capability | Shape |
|---|---|
| Redis, Search, Prometheus/Grafana, NGINX, message broker | **Backing infra you consume** (not services you build) |
| Form engine, workflow, budget ledger, RBAC | **Stay in the monolith** (core domain, DB-coupled) |
| **Identity/Auth** | **Keycloak** (shared IdP; all apps are OIDC clients) |
| **Document Generation** | **Stateless service** — CPU-heavy, bursty, reusable |
| Notification / ETL / search-indexer workers | **Separate worker processes** off the same repo (monorepo → multiple deployables) |

**Wiring:** sync via the gateway; async via arq/Redis events; auth via JWT validated on JWKS.
Extract a service only when the driver is real (shared-across-apps or independent scaling) — avoid
shattering domain logic into chatty services.

---

## 4. Suggested build order (value ÷ effort)

1. **Redis** (unlocks queue, rate-limit, locks, caching)
2. **Excel/CSV export** (quick win)
3. **Document Generation engine** (closes a real functional gap: Order/voucher PDFs)
4. **Postgres full-text search**
5. **Observability — Prometheus metrics** (+ structured logs)
6. **arq queue + first worker** (notifications async)
7. **Identity — OIDC via Keycloak**
8. **NGINX gateway** (+ Redis rate-limit, API versioning)
9. **APScheduler ETL jobs**

Deferred by decision: Object Storage (S3), Security Testing (SAST/DAST), DevOps (CI/CD, K8s).

---

## 5. New dependencies summary

**Backend (`requirements.txt`):** `redis`, `arq`, `apscheduler`, `authlib`,
`weasyprint`, `python-docx`, `openpyxl`, `prometheus-fastapi-instrumentator`,
(later: `opentelemetry-*`, `pyhanko`, `python3-saml`, `opensearch-py`).

**Frontend (`package.json`):** `xlsx` (SheetJS). (jsPDF already present.)

**Infra (run, not code):** Redis, Keycloak, NGINX; (later: OpenSearch, Prometheus/Grafana).

_All backend additions are behind `.env` flags with in-process fallbacks — the monolith runs
without any of this infra in dev._
