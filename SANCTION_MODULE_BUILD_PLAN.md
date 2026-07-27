# Sanction Module — Build Plan & Handoff

> **BUILD STATUS (2026-07-23): Phases 0–3 BUILT & verified on local `gfp_db`; Phase 4–6 config done.**
> 7 `tb_sanction_*` tables; masters `sanction_types` + `delegation_powers` (custom, seeded); code-master
> groups 21–24; sanction T-Codes; `SANCTION` module. **6 forms** registered & generated (all SINGLE,
> table-source). **`SANCTION_STD`** workflow (Maker→Accounts→Sanction Authority) on request/order/
> revision/cancellation. **Cross-module contract VERIFIED:** Sanction Order approval posts a
> **COMMITMENT** to the budget ledger (available→committed) and **Cancellation releases** it — tested
> (1,000,000 → order 300k → available 700k/committed 300k → cancel 120k → 820k/180k). Notifications
> (`sanction.*`, generic hook now covers budget+sanction), Sanction Dashboard (6 KPIs), 5 reports,
> 5 CHECK validations. Build scripts: `backend/scripts/sanction_seed/`. **NOT committed.**
> **Remaining:** hard **budget-availability block** on Sanction Request submit (the API is reused and
> the `budget_availability` field exists, but the blocking submit-hook + Order-generation/e-sign are
> not yet wired — see §4/§7). Decisions taken: Release Schedule = SINGLE; COMMITMENT posts at Order approval.
>
> **Purpose:** a self-contained handoff so any Claude Code session can build the **Sanction
> Management module** on the GFP platform, driven by the two client specs, and reusing everything
> already built for the Budget module.

**Source specs (on Desktop; extracted text was in the session scratchpad as `spec.txt`/`wf.txt`):**
- `Configurable_Integrated_Financial_Platform_Development_Specification.docx` — Sanction forms §10
  (lines 1780–2130), **§9.2 Sanction Workflow** (line 438), DB entities (line 7487), API (line 7526).
- `Comprehensive_Workflow_Document_V3_With_Detailed_Use_Cases.docx` — Sanction use-cases + masters
  (Sanction Type Master, Delegation of Powers Master; lines ~784, 1158, 1186, 2575, 3607).

**Companion:** `BUDGET_MODULE_BUILD_PLAN.md` — the Budget module (built). Read its Part C first;
Sanction reuses that engine work heavily.

---

## 0. MASTER STRATEGY (inherited from Budget plan §0 — LOCKED)

Only these are **primary/core** masters (dedicated tables): `financial_years`, `departments`,
`offices`, `t_code` (T-Code), and the **Budget Head** = `account_heads` custom master
(`master_account_heads`, labeled "Budget Head"). **Everything else is a CUSTOM MASTER** (Master Hub).

**Sanction-specific masters to create (custom masters):**
| Master | Purpose | Notes |
|---|---|---|
| **`sanction_types`** | Sanction Type dropdown (Administrative, Financial, Works, Grant…). Drives which fields/docs/workflow/template apply. | code + name (+ optional flags). WF doc: "Sanction Type Master". |
| **`delegation_powers`** | Delegation of Powers — amount slabs → approver role/designation, scoped by office type + sanction type. Drives approval routing. | Mirrors Budget's Authority-Level idea (`master_authority_levels`). WF doc lines 1186, 2575, 3607: "Delegation of Powers Master" with effective dates + amount slabs. |
| (reuse) Account Head, Department, Office, Financial Year, T-Code | | already exist |

Small enums (revision_type, dispatch_status, approval_decision, accounting_reversal_status) → **Code-Master groups** (like Budget). Searchable dropdowns everywhere (platform rule).

---

## 1. Current state (verified against `gfp_db`, 2026-07-23)
- **`tb_sanction_*` tables: 0** (not created locally). `cfg_gen_tables` sanction forms: **0**.
  Sanction/Delegation custom masters: **0**. `t_code` SANCTION rows: **0**. `cfg_modules`: only `BUDGET`.
- **Scaffolding already in code** (`app/routers/seed_router.py`): `_SANCTION_DB_TABLES` (line 2808 —
  full DDL for 7 tables), `POST /admin/seed/sanction-db-tables` (2961), `POST /admin/seed/sanction-field-library`
  (3105). The field library uses **STATIC `sanction_type`** (legacy approach) — **superseded** by the
  custom-master approach below, same as Budget's legacy `BUDGET_FORMS` was superseded.
- **Physical tables (`_SANCTION_DB_TABLES`)** — create via `seed-sanction-db-tables` (or DB Designer):
  `tb_sanction_request, tb_sanction_order, tb_sanction_approval_note, tb_sanction_revision,
  tb_sanction_cancellation, tb_sanction_release_schedule` (+ `tb_sanction_workflow` ref table). They
  already FK to `departments`, `offices`, `master_account_heads`, and to each other
  (`linked_request_id`, `original_sanction_id`, `sanction_order_id`).

---

## 2. REUSE FROM BUDGET (already built — Sanction is mostly config + one hook)
Everything below exists and works — do **not** rebuild:
- **Generated-form engine** — table-source forms (`source_type=TABLE`), SINGLE / HEAD_LINES / BATCH_GRID.
- **Budget Availability Control API** — `GET /api/budget/availability?fy&head&office&txn_type&amount`
  → `{available_balance, verdict OK|WARN|HARD_STOP, override_allowed, …}`. **Sanction is its first consumer.**
- **Budget ledger** (`app/services/budget_ledger.py`) — has a **`COMMITMENT`** txn_type
  (available → committed). **Sanction approval posts a COMMITMENT** (see §5).
- **Config-driven line sourcing** (`batch_config.line_source`) + **"Load from source" seed endpoint** —
  reuse if any sanction form pulls lines from an approved parent (e.g. Release Schedule tranches).
- **Multi-column FORM-ref cascade** (`refConfig.cascade`) — e.g. Sanction Order picker filtered by FY+dept.
- **Doc series** (per form), **BUDGET_STD-style workflow** engine, **override request** pattern,
  **notification events** (`fire_event`), **custom-master FK searchable dropdowns**, **CHECK-constraint validations**.
- **Custom-master "save id + code" + combined-code** conventions (account_heads pattern).

---

## 3. FORMS to register (6 forms → the `tb_sanction_*` tables)
All **table-source** (`source_type='TABLE'`). Suggested types + doc-series prefixes:

| # | Form (spec §10) | Table | Form type | Prefix | Key refs |
|---|---|---|---|---|---|
| 1 | **Sanction Request** | `tb_sanction_request` | SINGLE | `SNR` | sanction_type→`sanction_types`; department_id→departments; office_id→offices; account_head_id→master_account_heads (Budget Head); budget_availability = **read-only, fetched from availability API**; beneficiary/vendor/work link |
| 2 | **Sanction Order** | `tb_sanction_order` | SINGLE | `SO` | linked to approved request (FORM ref); authority_name/designation→delegation_powers; account_head_id; digital_signature/order_pdf via e-sign/template |
| 3 | **Sanction Approval Note** | `tb_sanction_approval_note` | SINGLE | `SAN` | linked_request_id→**FORM** sanction_request; financial_concurrence/legal_vetting flags; budget_certificate |
| 4 | **Sanction Revision** | `tb_sanction_revision` | SINGLE | `SRV` | original_sanction_id→**FORM** sanction_order; revision_type (CODE_MASTER); re-runs budget+delegation checks |
| 5 | **Sanction Cancellation** | `tb_sanction_cancellation` | SINGLE | `SCN` | original_sanction_id→**FORM** sanction_order; unutilized_amount; recovery_required; accounting_reversal_status |
| 6 | **Sanction Release Schedule** | `tb_sanction_release_schedule` | SINGLE or **HEAD_LINES/BATCH_GRID** (one order → many tranches) | `SRS` | sanction_order_id→**FORM** sanction_order; tranche_number/amount; due_date; utilization_certificate_required |

Per-form config: sections (Identification / Classification / Amounts / Approval / Documents), ref
columns, numbering, `is_transaction=True`, workflow on the transactional forms.
`tb_sanction_workflow` is a config/reference table — **not** a user form (skip or admin-only).

---

## 4. THE core integration — Budget availability check (spec §9.2 step 3)
This is the whole point of Sanction depending on Budget. On **Sanction Request** submit/approve:
1. Call `GET /api/budget/availability?fy=<>&head=<account_head_id>&office=<office_id>&txn_type=<t_code>&amount=<proposed_amount>`.
2. Populate the read-only **`budget_availability`** field from `available_balance`.
3. If `verdict == HARD_STOP` → **block submit/approve**; if `override_allowed`, offer the Budget Control
   **Override Request** (already built). `WARN` is recorded.
4. Also enforce **delegation/authority limit** (delegation_powers slab for the amount) and **mandatory docs**.

**How to wire it (config-first, minimal code):** a small display/validation hook — either a `display_sql`/
availability call on the Sanction Request form load, or a check in the workflow submit action (mirror the
budget approval hook in `application_router.perform_action`). Prefer a shared helper that both modules call.

## 5. Ledger effect — Sanction = COMMITMENT against Budget (cross-module lifecycle)
When a **Sanction Order is issued/approved**, post a **`COMMITMENT`** to the budget ledger for
`(fy, account_head, office)` = the sanctioned amount → moves budget **available → committed**
(the engine already supports this txn_type). On **Cancellation**, reverse the commitment by the
unutilized amount. This is the reservation→commitment→expenditure chain spanning Budget → Sanction → Bill/Payment.
Wire via the same approval hook that Budget uses (`budget_ledger.apply_movement(txn_type="COMMITMENT", …)`).

## 6. Workflow (spec §9.2 / WF doc)
Reuse the workflow engine. Sanction stages: `DRAFT → SUBMITTED (Maker) → VERIFIED (Accounts/Checker) →
[Finance/Legal/Vetting where configured] → APPROVED (Sanctioning Authority) → ORDER ISSUED → (Revision/
Cancellation via controlled workflow)`. **Routing** resolved from **amount slab + office type + sanction
type + delegation** (WF doc line 786) — reuse the Authority-Level/delegation slab resolution flagged in
Budget §5.1#3 (most-specific-wins). Roles (spec §7, already seeded): `role_DDO_MAKER`,
`role_ACCOUNTS_OFFICER`, **`role_SANCTION_AUTHORITY`**, `role_BUDGET_OFFICER`.

## 7. Order generation / e-sign / templates
Sanction Order + Approval Note produce a **PDF order** and **digital signature** — use `cfg_procedures`
/ template engine + `record_signatures` / `cfg_esign_config` (platform engines). `draft_order_template`
on the request feeds the generated order (spec §9.2 step 5).

## 8. Dashboards & Reports (spec §11/§12)
- **Sanction Dashboard** (role: Sanctioning Authority / Finance Controller): sanction requests pending,
  approved sanctions, sanction amount, release schedules, expired sanctions, cancelled/revised, budget-linked.
- **Reports:** sanction register, sanction order register, revision register, cancellation register,
  release-schedule/utilization, sanction-vs-budget. Build in Report Builder (`cfg_reports`).

## 9. Validations, doc checklists, notifications
- **Validations:** amount > 0 (CHECK); `revised_amount`/`sanction_amount` ≤ available (via availability API);
  duplicate `number+FY+office`; date-in-open-FY; revision/cancellation only against an APPROVED order.
- **Doc checklist** (`cfg_doc_checklist`): budget certificate + sanction-of-competent-authority at submit;
  vetting note where legal_vetting_required.
- **Notifications** (`fire_event`, like Budget): submit→checker/finance, return→maker, approve→originator,
  order-issued→downstream (bill/payment eligibility).

---

## 10. RECOMMENDED BUILD SEQUENCE (phased — mirror Budget)
1. **Phase 0 — Schema + masters:** run `seed-sanction-db-tables` (or DB Designer) to create the 7 tables;
   create custom masters `sanction_types` + `delegation_powers` (Master Hub) and seed rows; code-master
   groups for the enums; seed sanction T-Codes; add `BUDGET`→add `SANCTION` to `cfg_modules`.
2. **Phase 1 — Register + generate the 6 forms** (table-source), Sanction **Request first end-to-end**
   with the budget-availability read-only field + doc series + sections. Then Order → Approval Note →
   Revision → Cancellation → Release Schedule.
3. **Phase 2 — Workflow** `SANCTION_STD` on the transactional forms; delegation/amount-slab routing.
4. **Phase 3 — Cross-module hooks:** availability check on Request submit/approve (block on HARD_STOP +
   override); **COMMITMENT** posting to the budget ledger on Order issue; reversal on Cancellation.
5. **Phase 4 — Order generation (template + e-sign/PDF).**
6. **Phase 5 — Dashboard + reports.**
7. **Phase 6 — Validations, checklists, notifications.**

**Prove-it-early:** finish Request → (availability check) → Approve → Order (COMMITMENT posted) before
building Revision/Cancellation/Release, so the Budget↔Sanction contract is validated first.

---

## 11. OPEN DECISIONS (confirm with user before Phase 3)
1. **Release Schedule** as SINGLE rows or **HEAD_LINES/BATCH_GRID** (one order → many tranche lines)?
   (Recommend HEAD_LINES/BATCH_GRID for multi-tranche, reusing the line engine.)
2. **When does COMMITMENT post** — at Sanction Order issue (recommended) or at Request approval?
   And does Revision adjust the commitment by the delta?
3. **Delegation routing now or phase later** — full amount-slab→role resolution vs a fixed
   Maker→Checker→Authority chain for v1?
4. Which enums become Code-Master groups vs custom masters (sanction_type is a master; revision_type/
   dispatch_status/etc. → code-master).
5. Same as Budget: local `gfp_db` build vs deployment; reproducibility via seed scripts under
   `backend/scripts/` (mirror `budget_seed/`).

---

## 12. HOW TO BUILD (reuse the Budget playbook)
- Environment, generation, verification: identical to `BUDGET_MODULE_BUILD_PLAN.md` §12 / Part C
  (uvicorn :8000, `npm run dev` :5174, `generate_table`, esbuild JSX check, migrations in `main.py`,
  never edit generated files — edit templates/config).
- Put build scripts under `backend/scripts/sanction_seed/` (mirror `backend/scripts/budget_seed/`).
- **Do NOT run the legacy `seed_sanction_field_library`** (STATIC sanction_type, LIBRARY forms) — build
  table-source forms + custom masters per this plan, exactly as Budget superseded its legacy `seed_budget`.

*Written 2026-07-23 from the two client specs + verified `gfp_db` state. No code written for Sanction yet.*

---
---

# PART B — LOCKED PLAN + BUDGET-BUILD REFINEMENTS (2026-07-23)

> Decisions confirmed with the user, and the concrete lessons from the completed Budget build folded
> in. This supersedes the OPEN DECISIONS in §11 where they conflict.

## B0. Decisions LOCKED (resolves §11)
1. **Release Schedule = BATCH_GRID** — one Sanction Order (head) → many release-tranche line rows
   (tranche_number, amount, due_date, utilization_certificate_required). Reuses the Budget Estimate
   batch/line engine.
2. **COMMITMENT posts at Sanction Order issue** (Order approved/issued) → budget ledger
   `available → committed`. **Revision** adjusts the commitment by the **delta**; **Cancellation**
   **reverses the unutilized amount**.
3. **Approval routing v1 = FIXED chain** `Maker → Accounts/Checker → Sanctioning Authority`.
   Amount-slab **delegation_powers** routing is **deferred to a later phase** (create the master now,
   wire resolution later).
4. **`sanction_type` = custom master** (`master_sanction_types`, FK). Small enums
   (`revision_type`, `dispatch_status`, `approval_decision`, `accounting_reversal_status`) → **Code-Master groups**.

## B1. SCHEMA FIXES to bake into Phase 0 (MUST — these are the exact bugs hit in Budget)
The `_SANCTION_DB_TABLES` scaffolding DDL is the legacy shape and will reproduce every Budget gotcha.
Before/at table creation, adjust so form ↔ column agree:
1. **Add `status VARCHAR(30)` to every sanction table** — generated router/model reference `status`
   (list-stats + workflow). The DDL currently has none → list pages would 500 (Budget §C9).
2. **Make every `*_number` column nullable** (`request_number`, `sanction_order_number`, `note_number`,
   revision/cancellation/release numbers). They're the doc-series targets, stamped **after** insert →
   NOT NULL blocks create (Budget §C11). Keep the UNIQUE constraint, drop NOT NULL.
3. **`sanction_type` → INTEGER FK to `master_sanction_types`** (not the legacy STATIC VARCHAR the
   field-library uses).
4. **NOT-NULL-vs-optional sweep** on every sanction table: any NOT NULL business column whose form
   field is optional → make nullable. Known candidates: Order `authority_name` / `authority_designation`
   (come from delegation, which is deferred → optional in v1), `sanction_date` (default today).
   Genuinely-required fields (department_id, office_id, account_head_id, sanction_type, purpose,
   sanction_amount) stay NOT NULL + required in the form.
5. **System columns** on each table: `tenant_id, entity_id, branch_id, is_active, is_locked,
   version_number, created_at/by, updated_at/by` (verify the seed adds them; add if missing).

## B2. CROSS-MODULE WIRING — reuse the Budget `after_status_change` hook pattern (sidebar flow)
Sanction forms are **sidebar-driven** ⇒ approvals go through the **generated router's
`workflow_action` → `run_hooks("after_status_change")`** (NOT `application_router`, the inbox flow).
So mirror `app/hooks/budget_ledger_hook.py` with `app/hooks/sanction_hook.py`:
- **Sanction Request** approve/submit → call **budget availability API**; block on `HARD_STOP`
  (offer Override), populate read-only `budget_availability`, record `WARN`.
- **Sanction Order** approve → `budget_ledger.apply_movement(txn_type="COMMITMENT", fy, head, office,
  amount=sanction_amount, source=…)` → available→committed; set `is_locked=TRUE` (via SQL).
- **Sanction Revision** approve → COMMITMENT delta (new − old). **Cancellation** approve → reverse
  the unutilized commitment.
- **`SANCTION_STD.inbox_mode = false`** (forms show in the sidebar, like Budget).
- **Notifications**: set `hook_event_code` on SANCTION_STD transitions (`sanction.submitted/approved/
  returned/rejected/order_issued`) → existing `fire_event` + notif rules.
- Register the hook in `app/hooks/__init__.py`; add the `run_hooks` call — already in the router
  template from the Budget work, so regeneration carries it.

## B3. FINAL FORM LIST (locked)
| # | Form | Table | Type | Prefix | Workflow |
|---|---|---|---|---|---|
| 1 | Sanction Request | tb_sanction_request | SINGLE | SNR | SANCTION_STD |
| 2 | Sanction Order | tb_sanction_order | SINGLE | SO | SANCTION_STD (COMMITMENT on approve) |
| 3 | Sanction Approval Note | tb_sanction_approval_note | SINGLE | SAN | SANCTION_STD |
| 4 | Sanction Revision | tb_sanction_revision | SINGLE | SRV | SANCTION_STD |
| 5 | Sanction Cancellation | tb_sanction_cancellation | SINGLE | SCN | SANCTION_STD |
| 6 | **Sanction Release Schedule** | tb_sanction_release_schedule | **BATCH_GRID** | SRS | SANCTION_STD |
`tb_sanction_workflow` = config/reference table, not a user form.

## B4. PHASE SEQUENCE (refined)
- **Phase 0 — Schema + masters:** create the 7 tables **with the B1 fixes applied**; create custom
  masters `sanction_types` (+ seed: Administrative/Financial/Works/Grant) & `delegation_powers`
  (create now, wire later); code-master groups for the enums; seed Sanction T-Codes + doc series;
  add `SANCTION` to `cfg_modules`; RBAC (`role_permissions`) for the sanction roles.
- **Phase 1 — Register + generate the 6 forms** (table-source). **Request first, end-to-end**
  (with read-only `budget_availability`), then Order → Approval Note → Revision → Cancellation →
  Release Schedule (BATCH_GRID).
- **Phase 2 — Workflow `SANCTION_STD`** (fixed chain) on the transactional forms + doc series + RBAC.
- **Phase 3 — Cross-module hook (B2):** availability check on Request; **COMMITMENT on Order approve**;
  Revision delta; Cancellation reversal. **Prove-it-early: Request → availability → Approve → Order →
  COMMITMENT visible in the budget snapshot** before building the rest.
- **Phase 4 — Order PDF + e-sign (templates).**
- **Phase 5 — Sanction Dashboard + reports.**
- **Phase 6 — Validations, doc checklists, notifications.**
- **Phase 7 (later) — delegation_powers amount-slab routing** (replaces the fixed chain's approver step).

*Part B added 2026-07-23. Decisions locked with user. No code written for Sanction yet — Phase 0 next.*

## B5. INTEGRATION ALIGNMENT — verified against the code (2026-07-23)
Pressure-tested the Budget/tool integration points in code (not just assumed). Result: the two core
contracts are real and correctly shaped; three gaps need handling before Phase 3.

### Verified ALIGNED (evidence in code)
- **Availability API** `GET /api/budget/availability` (`budget_control_router.py`) takes exactly
  `fy, head, office, dept, txn_type (= t_code id), module, amount` → `{available_balance,
  verdict OK|WARN|HARD_STOP, override_allowed, …}`. Its docstring names sanction/bill/procurement/works
  as the intended callers — **Sanction is the first consumer.**
- **Ledger COMMITMENT** (`budget_ledger.py`): `TXN_COLUMN["COMMITMENT"] = ("committed_amount", -1)`
  and `available_balance` (GENERATED) subtracts `committed_amount`. So
  `apply_movement(txn_type="COMMITMENT", amount=+X)` moves **available → committed**; **amount = −X**
  reverses (Cancellation); **amount = new−old** handles Revision. A `reserve→commit→release`
  lifecycle also exists if we later want reserve@submit.
- **Reused engines** (all proven in Budget): Budget-Head master (`master_account_heads`), custom
  masters, Code Master, doc series, workflow engine, RBAC, and the generated-router
  `run_hooks("after_status_change")` call (already in the router template).

### GAP 1 — HARD_STOP blocking has NO native pre-transition hook (needs small code)
The generated `workflow_action` runs all hooks **after** `db.commit()` (`after_status_change`,
`run_form_rules`, `fire_event`). Great for **posting** a COMMITMENT on approve, but it **cannot block**
a submit/approve on a `HARD_STOP` verdict. → Add a **`before_status_change`** check (in the router
template, or a dedicated validate step) that calls the availability service and **raises → blocks**
when `verdict == HARD_STOP` and no override. This is the one net-new piece the tools don't yet provide.
COMMITMENT posting on approve stays a post-commit hook (aligned).

### GAP 2 — live availability display on the Request form isn't native
`display_sql` can populate the read-only `budget_availability` directly from
`tb_budget_balance_snapshots` **after save**, but there's no built-in "recompute as you pick
head/office/amount." **v1:** show-after-save via `display_sql` + enforce on submit (Gap 1). Optional
later: a small frontend call to the availability API on field change for live display.

### GAP 3 — snapshot KEYING must match Budget, or the commitment won't reconcile
The ledger keys on `(fy, head, office, dept)`. A Sanction COMMITMENT must key the **same dimension the
Budget allocation for that head used**, else it lands on a different snapshot row and never reduces the
real available balance. Note Budget keys **allocation by department** (office=0) but **estimate by
office** — inconsistent. **Decision for Sanction: key commitments by the same dimension as the
allocation being drawn down (department for now).** Confirm/adjust when wiring Phase 3.

### Minor
- Seed **Sanction T-codes** (Phase 0) so `txn_type` resolves in the availability call.

**Net:** tools + Budget contract are genuinely aligned and consumable; only **HARD_STOP blocking**
(GAP 1) is net-new code, plus the display (GAP 2) and keying (GAP 3) nuances. Everything else is
config on existing engines.

## B6. DOCUMENTS & E-SIGNING ALIGNMENT — verified against the code (2026-07-23)
Checked what §7/§9 assume vs what actually exists. Documents and record e-signing are real, wired
tools (config only for Sanction); formatted Order-PDF generation is NOT an existing engine.

### ✅ Documents (checklist + upload) — REAL, wired, config-only for Sanction
- Engine: `cfg_doc_checklist` (5 budget rows already), `cfg_doc_types`, `doc_uploads` +
  `doc_checklist_admin_router` / `doc_upload_router` / `doc_types_router`.
- **Wired into generated forms** (SINGLE **and** BATCH_GRID): the form template imports
  `uploadDocument` and uploads staged files against the checklist on save; a "Required Documents /
  Document Checklist" panel renders on the form.
- **Sanction action = pure config:** create `cfg_doc_checklist` rules per form — budget certificate +
  sanction-of-competent-authority at submit; legal/vetting note where `legal_vetting_required`.

### ✅ E-signing (sign a record) — REAL, already on the form, config-only for Sanction
- Engine: `esign_router` (`POST /esign/sign/{table}/{record}`, `/esign/status`, `/esign/config`) +
  `app/core/esign.py` (`resolve_config`, `verify_record`) + `cfg_esign_config` / `record_signatures`.
- **Already rendered**: the SINGLE form template shows `<ESignPanel tableCode recordId />` on saved records.
- **Sanction action = pure config:** add a `cfg_esign_config` row (per-form scope) for **Sanction Order**
  and **Sanction Approval Note** → E-Sign panel activates → users sign → `record_signatures` written.
- ⚠️ `ESignPanel` is in the **SINGLE** template only (not BATCH_GRID). Fine — Order/Approval Note are
  SINGLE; Release Schedule (BATCH_GRID) doesn't need signing.

### ⚠️ GAP 4 — Formatted Order-PDF generation is NOT an existing tool
§7 over-claimed: `procedure_router` / `cfg_procedures` is a **SQL-procedure runner** (`/run`, `/deploy`),
**not** a document→PDF template engine (no pdf/render/reportlab/weasy/docx anywhere). So merging
sanction data into a formatted **Sanction Order PDF** (spec §9.2 step 5) is **net-new work**.
- **Works today:** e-sign the sanction *record*; store `order_pdf` / `digital_signature` as fields.
- **v1 recommendation:** **defer the formal PDF** — e-sign the record + a printable on-screen order
  view. Build a small HTML→PDF render service in a later phase if a formal signed PDF is required.
- Treat GAP 4 like GAP 1 (HARD_STOP pre-check): a discrete net-new item, everything around it is config.

**Correction to §7:** record e-signing is available now (config); template→PDF order generation is not
(deferred / small build later).

## B7. KNOWN FORM-ENGINE BUGS — line items in Master-Detail + Grid / Batch grid (2026-07-23)
User-reported on the **"Master-Detail + Grid" (HEAD_LINES)** form type; verified in code. Both bugs
also affect **BATCH_GRID** line items — which Sanction's **Release Schedule** uses — so fix before/while
building Sanction Phase 1. **Not fixed yet — documented for fixing.**

### BUG 1 — line-item "Read Only" (is_readonly) is IGNORED
A line column marked Read Only in Form Builder stays editable; ticking/unticking the checkbox has no
effect on line fields (head fields work — they honor `cfg.readonly`).
- **Root cause (HEAD_LINES):** `app/generator/templates/form_head_lines.jsx.j2`, the Add/Edit line
  modal FieldRenderer (~**line 712**) hardcodes **`disabled={false}`** — ignoring `cfg.readonly`.
  `LINES_CONFIG` already carries `readonly`; the head fields at ~line 507 correctly use
  `disabled={isReadonly || lockedFields.has(cfg.code) || cfg.readonly}`.
  **Fix:** `disabled={isReadonly || cfg.readonly}` (mirror the head field).
- **Root cause (BATCH_GRID):** `form_batch_grid.jsx.j2` Add/Edit line modal (~**line 357**) passes
  **`disabled={_ro}`** (whole-line lock only) → per-column `cfg.readonly` is dropped when the line is
  editable. **Fix:** `disabled={_ro || !!cfg.readonly}`.
- **Note:** `FieldRenderer` disables via the **`disabled` prop**, not `config.readonly` alone — so the
  prop must OR-in `cfg.readonly`.

### BUG 2 — column CODE (`code_snippet`) does NOT run on these form types
Custom code written on a column (computed/derived value) is silently ignored on HEAD_LINES and
BATCH_GRID.
- **Root cause:** `code_snippet`/`codeSnippet` is **entirely absent** from both
  `form_head_lines.jsx.j2` and `form_batch_grid.jsx.j2` (0 occurrences) — neither the config field nor
  an executor. The working form types (`form_page_base.jsx.j2` SINGLE, `form_filter_grid`,
  `form_shutter`, `form_shuttle`) all include `codeSnippet:` in the field config **and** run it via
  `new Function('row', cfg.codeSnippet)(form)` on change (see `form_page_base.jsx.j2` ~line 272).
  **Fix:** port that pattern into `form_head_lines.jsx.j2` (head + `LINES_CONFIG`) and
  `form_batch_grid.jsx.j2` (`HEAD_CFG` + `LINE_CFG`): add `codeSnippet:` to the configs and a computed-
  field effect that runs the snippet against the head form and each line draft on value change.

### Fix plan (when scheduled)
1. `form_head_lines.jsx.j2`: line-modal `disabled={isReadonly || cfg.readonly}`; add `codeSnippet` to
   head + line configs + the computed-field executor (copy from `form_page_base.jsx.j2`).
2. `form_batch_grid.jsx.j2`: line-modal `disabled={_ro || !!cfg.readonly}`; add `codeSnippet` + executor
   to head + line.
3. Regenerate affected forms; verify read-only line cell + a sample computed line column.
Template-only change (no per-form config); a regenerate propagates the fix to every HEAD_LINES/BATCH_GRID form.

### BUG 3 — line field WIDTH (Display tab `col_span`) is IGNORED
The Display-tab width set on a line column has no effect; line fields render at a fixed width.
- **Root cause (HEAD_LINES):** `form_head_lines.jsx.j2` — `LINES_CONFIG` **does not carry `colSpan`**
  at all (the head config does, ~line 35, and head render applies it via `md:col-span-*` at
  ~lines 497–500). The line-item modal (~line 700) is a fixed `grid grid-cols-1 sm:grid-cols-2` with
  each field in a plain `<div key={cfg.code}>` — no col-span class.
  **Fix:** add `colSpan: {{ col.col_span or 1 }}` (Jinja) to `LINES_CONFIG`, and wrap each
  line field with the same `md:col-span-1/2/3/4` logic used for head fields (make the grid `md:grid-cols-2`).
- **Root cause (BATCH_GRID):** `form_batch_grid.jsx.j2` — `colSpan` is **absent for both HEAD_CFG and
  LINE_CFG** (0 occurrences); the head sections and the Add/Edit line modal both use a fixed 2-col grid.
  **Fix:** add `colSpan` to `HEAD_CFG` + `LINE_CFG` and apply `md:col-span-*` in the head-section render
  and the line modal.
- **Note:** also consider `sub_width` (grouped side-by-side fields) if used; same pattern.

**B7 fix plan now covers 3 bugs** — line-item **read-only** (Bug 1), column **code_snippet** (Bug 2),
and line-field **width/col_span** (Bug 3). All three are template-only fixes in
`form_head_lines.jsx.j2` + `form_batch_grid.jsx.j2`; one regenerate propagates to every
Master-Detail/Batch form (incl. Sanction's Release Schedule).
