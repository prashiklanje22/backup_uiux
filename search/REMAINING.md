# GFP — Business Search: what's live, what's next

This document is the reference for the Search track: what's already implemented,
what's deliberately deferred, and how to pick each remaining phase up as a
small, independent commit.

> **Ops kickoff** (if you haven't already):
> `docker compose -f search/docker-compose.yml up -d` &nbsp;·&nbsp; `SEARCH_ENABLED=true` in `backend/.env` &nbsp;·&nbsp; restart backend &nbsp;·&nbsp; `python backend/scripts/opensearch_backfill.py` once.

---

## ✅ Already live

| Piece | Where |
|---|---|
| Dedicated OpenSearch cluster (ports 9210 / 5610) | [`search/docker-compose.yml`](docker-compose.yml) · [`setup-search.bat`](setup-search.bat) |
| Transactional outbox table + `pg_notify` trigger | `gfp_search_outbox` created on boot ([`backend/app/core/database.py`](../backend/app/core/database.py)) |
| Generator hook — every `create` / `update` / `delete` enqueues one outbox row **in-transaction** | [`backend/app/generator/templates/router.py.j2`](../backend/app/generator/templates/router.py.j2) |
| `LISTEN`-driven indexer worker (zero polling, exactly-once, retry-safe, crash-safe) | [`backend/app/core/search_indexer.py`](../backend/app/core/search_indexer.py) |
| OpenSearch client + index mappings (`gfp_records / gfp_documents / gfp_masters`) | [`backend/app/core/search.py`](../backend/app/core/search.py) |
| One-shot backfill CLI (`python scripts/opensearch_backfill.py`) | [`backend/scripts/opensearch_backfill.py`](../backend/scripts/opensearch_backfill.py) |
| `GET /api/search` — global search endpoint with per-user scoping, paging, facets | [`backend/app/routers/search_router.py`](../backend/app/routers/search_router.py) |
| `GET /api/search/health` — self-test for the admin panel |  |
| Header **⌘K / Ctrl+K / Ctrl+F** command bar — menu + record search, keyboard nav | [`frontend/src/core/search/CmdKBar.tsx`](../frontend/src/core/search/CmdKBar.tsx) |
| Client-side menu index over `GENERATED_ROUTES` + fixed nav (works even when OpenSearch is off) | [`frontend/src/core/search/menuIndex.ts`](../frontend/src/core/search/menuIndex.ts) |

---

## ⏳ Remaining phases (roughly in priority order)

### 1. Per-form advanced filter drawer (~4 hours)

**Problem.** The existing list pages support one status filter + one date range + one search box. Users routinely want compound filters — e.g. *"Bills, submitted, department = Finance, amount < ₹5 lakh, last 30 days"* — and the current UI can't compose that.

**Design.**
- Add an "Advanced Filters" button to each list page's toolbar (right of the existing search input).
- Opens a slide-out drawer with:
  - Status (existing).
  - Date range (existing).
  - **New:** any column marked `is_list_filter=true` in `cfg_gen_columns`, rendered as:
    - MASTER / CODE_MASTER / LOOKUP → searchable dropdown
    - INTEGER / NUMERIC → min–max range inputs
    - VARCHAR → text contains
    - BOOLEAN → tri-state (Yes / No / Any)
- Backend: `GET /api/search?form_code=bill&<field>=<value>&<field>_gte=<n>&<field>_lte=<n>` already handles arbitrary filter params through OpenSearch's dynamic mapping. No new endpoint.
- Frontend generator: extend [`list_page_base.jsx.j2`](../backend/app/generator/templates/list_page_base.jsx.j2) to render the drawer from `filter_columns` (already emitted).

**Files touched.** `list_page_base.jsx.j2` (add drawer JSX), one new reusable component `frontend/src/components/AdvancedFilterDrawer.tsx`. Backend unchanged.

### 2. Document metadata indexing + Documents screen (~1.5 days)

**Problem.** Users can't answer *"where's the PAN card Ramesh uploaded last March?"* — documents are attached to records but not searchable by their own metadata.

**Design.**
- **Data plane.** Same outbox pattern, second table `gfp_document_outbox`, or reuse `gfp_search_outbox` with `form_code = '__document__'`.
  - Hook the upload endpoint in [`backend/app/routers/doc_upload_router.py`](../backend/app/routers/doc_upload_router.py) to insert an outbox row.
  - Extend [`search_indexer.py`](../backend/app/core/search_indexer.py) to route documents into `gfp_documents` index.
- **Mapping.** Already defined in [`search.py`](../backend/app/core/search.py) — `DOCUMENTS_MAPPING`. Fields: `filename`, `mime_type`, `doc_type_code`, `application_id`, `form_code`, `record_id`, `uploaded_by`, `uploaded_at`, scoping ids.
- **Later (defer):** OCR text extraction for PDFs → `full_text` field. Requires Tesseract or a cloud OCR service.
- **Frontend.** New route `/documents`, added to the sidebar under Personal group. Grid of files with:
  - Filters: doc_type, uploader, date range, linked application.
  - Row action: click → download; deep-link → parent form/record.

**Files touched.** `doc_upload_router.py`, `search_indexer.py`, `search.py` (small refactor for multi-index worker), `frontend/src/pages/DocumentsPage.tsx` (new), `App.tsx` (route + nav entry).

### 3. Dashboard filter panel (~4 hours)

**Problem.** Existing dashboards render tiles with fixed queries. No way to say "same dashboard, but for Department X in Q3."

**Design.**
- Add a filter bar on top of any dashboard: `date_from / date_to`, `department`, `status`, `entity` (scope-aware).
- Filters emit URL query params (`?dept=FIN&from=...`), same pattern as we now use for Inbox and My Applications.
- Each tile's data query routes through `/api/search` with the active filters applied — instead of a per-tile SQL. Existing dashboard-widget backend converts to a search query with `agg` + `group_by`.
- Backend: `/api/search` already supports `facets=1`; extend with `agg=sum:amount` + `group_by=department_id`.

**Files touched.** `frontend/src/admin/Dashboard/DashboardBuilder.tsx` (add filter bar), `dashboard_router.py` (proxy new params), `search_router.py` (extend the `agg` param handling).

### 4. `no_search_index` per-column flag (~2 hours)

**Problem.** Some columns hold PII (unmasked PAN, Aadhaar, bank account) that shouldn't leave Postgres for the search index — even though we index everything else on the row.

**Design.**
- Add a boolean `no_search_index` to `cfg_gen_columns` (default `false`).
- Form Designer field editor gets a "Do not index for search" checkbox (Data tab).
- [`search_indexer.py::_fetch_record_doc`](../backend/app/core/search_indexer.py) reads the flag list once per form and excludes those columns from both the `_raw` dict and the `full_text` catch-all.
- Backfill CLI honours the same flag automatically (it goes through the same indexer).

**Files touched.** `database.py` (migration), `admin_router.py` (accept flag in ColumnCreate), `FieldConfigPanel.tsx` (checkbox), `search_indexer.py` (respect flag).

### 5. Admin "Reindex form X" button (~2 hours)

**Problem.** If someone edits the DB directly (bypasses the API), the search index goes stale for those rows — the outbox never fired. Also useful when adding a new form or recovering from a manual purge.

**Design.**
- New admin screen action at `Admin → Deploy → Reindex`: dropdown of forms, "Reindex" button.
- Backend endpoint `POST /admin/search/reindex/{form_code}` calls the backfill logic for one form (same `INSERT ... SELECT` as the CLI, but scoped to one form). Idempotent.
- Also a "Reindex All" button that runs `python scripts/opensearch_backfill.py` equivalent inline.

**Files touched.** `admin_router.py` (new endpoint), `frontend/src/admin/Deploy/DeployPage.tsx` (button).

---

## Design invariants — do not break these

- **Zero periodic queries.** No cron, no `SELECT * FROM outbox` on a timer. The only long-lived query is `LISTEN`; that's push, not poll.
- **Transactional outbox.** Every outbox row is inserted in the SAME transaction as the record it describes. Never move to a post-commit hook, never split the writes.
- **Retry-safe.** An outbox row is deleted only after OpenSearch confirms the write. Failures bump `attempts` + `last_error` and stay in the outbox for the next `NOTIFY` to retry.
- **Scoping is server-side, always.** `/api/search` appends `tenant_id / entity_id / branch_id` filters from the JWT before hitting OpenSearch. Never trust a scope filter that comes from the client.
- **Dark-launch first.** Any new indexing hook goes behind an env flag (`SEARCH_ENABLED` today; add more if the new phase needs its own switch). The rest of the app must work with the flag OFF.

---

## When each remaining phase feels "worth doing next"

| Signal | Phase to pick |
|---|---|
| Users routinely say *"I can't find X across departments"* | 3. Dashboard filter panel |
| Users routinely say *"where's the file I uploaded last quarter?"* | 2. Document indexing |
| Users routinely paste 8-parameter filter combinations into support chat | 1. Advanced filter drawer |
| Security review flags a masked column visible in the index | 4. `no_search_index` flag |
| First reported "the search shows the old value" incident | 5. Reindex button |

Anything not on this list is a design change — bring it back to the Search discussion before writing code.
