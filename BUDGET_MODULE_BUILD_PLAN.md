# Budget Module — Build Plan & Handoff

> **BUILD STATUS (2026-07-21): Phases 0–4 BUILT & verified on local `gfp_db`.** Schema migrations
> in `main.py` (reserved_amount, uq_snapshot_key, ledger table, batch cols, override table,
> corrected GENERATED available_balance). Masters seeded (4 primary + 9 custom + code-master, roles).
> **9 forms** registered & generated (budget_estimate = BATCH_GRID; other 8 = SINGLE; all bound to
> `tb_budget_*`). **BUDGET_STD** workflow (3 stages/8 transitions) on the 6 transactional forms.
> **Net-new engine**: `app/services/budget_ledger.py` + `app/routers/budget_control_router.py`
> (`GET /api/budget/availability`) + APPROVE hook in `application_router.py` — reservation lifecycle,
> rule resolution, PERCENTAGE/ABSOLUTE, freeze, atomic snapshot — all tested. **Budget Control
> Dashboard** (9 KPIs) + **10 reports** + **5 doc checklists**. New custom-master defs added to
> `seed_router._BUDGET_CUSTOM_MASTERS`. **Remaining (minor config):** cfg validations enforcement +
> notification events. **Legacy `seed_budget`/`BUDGET_FORMS` in seed_router is the OLD approach —
> superseded, do not run.** Not committed to git (awaiting user go-ahead).



> **Purpose of this file:** a self-contained handoff so any Claude Code session (even a
> different account, no prior memory) can pick up and build the **full Budget Management
> module** on the GFP platform, driven by the two client specification documents.
> **Status: PLANNING ONLY — no code has been written yet for this effort.**

**Source specs (on user's Desktop):**
- `Configurable_Integrated_Financial_Platform_Development_Specification.docx` — the FRS / form
  catalogue / DB entity catalogue / dashboards / reports. (Budget = §9.1 workflow, §10 forms
  lines 1629–2225, §11 dashboards, §12 reports, §13 DB entities.)
- `Comprehensive_Workflow_Document_V3_With_Detailed_Use_Cases.docx` — master-driven config
  architecture (§2), common field standard (§3), master forms (§4), workflow patterns (§5),
  end-to-end module workflows (§6, Budget at line 949), detailed form catalogue (§7).

Extracted plain-text copies were written to the session scratchpad during analysis; re-extract
from the `.docx` if needed (they are zip files → `word/document.xml`).

---

## 0. MASTER STRATEGY — LOCKED BY USER (2026-07-21) ★ READ FIRST

This decision overrides any conflicting master guidance later in this file (esp. §3.1 and B1's
raw-table DDL). **Do NOT create new physical `master_*` tables by hand.**

**Only these FOUR are "primary" (core) masters — they live in dedicated core tables and already
exist in the schema:**

| Primary master | Core table | Seeded now? |
|---|---|---|
| Financial Year | `financial_years` | ❌ empty — seed |
| Department | `departments` | ❌ empty — seed |
| Office / DDO / Unit | `offices` (+ `user_offices`, `parent_office_id`) | ❌ empty — seed |
| Transaction Type Code (T-Code) | `t_code` (`trans_type_code`, `trans_type_name`, `module_name`…) | ✅ 28 rows |

> **NOTE (revised 2026-07-21):** "Budget Head" is **no longer a primary/core master.** The head /
> Chart-of-Accounts tree is the `account_heads` **custom master** (`master_account_heads`),
> **displayed on forms with the label "Budget Head"**. See §0.1. The empty core `budget_heads`
> table is **dropped from use** — do not seed it or reference it.

**Every other master the Budget module needs MUST be created as a CUSTOM MASTER** through the
Master Hub / `cfg_custom_masters` engine (each definition auto-creates a `master_<code>` table;
columns via `cfg_custom_master_columns` support TEXT/INTEGER/DECIMAL/DATE/BOOLEAN/SELECT **and FK**
— `is_foreign_key` + `fk_ref_table` + `fk_ref_column`, so hierarchy and cross-master refs work).

**Already custom masters (verified in `cfg_custom_masters`):** `account_heads`
(`master_account_heads`), `program_categories` (`master_program_categories`).

**Custom masters STILL TO CREATE (do via Master Hub, NOT raw SQL):** Object Head, Program/Activity
(reuse `program_categories`), Release/Allotment Type, Fund Source (= "Source Authority"),
Reason (re-appropriation/surrender/override reason), Period, Authority Level (delegation/amount
slab), Override Type, and optionally Currency. Small yes/no or short enums (urgency, freeze type,
control type, control level, priority, recurring flag, workflow status) → **Code-Master groups**,
not custom masters.

### 0.1 Head master — DECIDED (user, 2026-07-21): `account_heads` canonical, labeled "Budget Head"
**Both documents describe ONE head / Chart-of-Accounts tree under two names — not two masters.**
- FRS spec: field label = "Account head"; DB entity it names = **`account_heads`** (line 7483).
- Workflow doc: on-screen label = "Budget Head" / "Demand/Grant Head", but the field's **Source /
  Master = "Accounting Head Master"** (lines 902, 964, 1073, 1120). Same master, screen name differs.
- "Object Head" is a **separate** master; "demand" is a **level/attribute** of the one head tree
  (`head_type` DEMAND→MAJOR→MINOR→SUB→DETAILED + `demand_number`), NOT a second master.

**Resolution:** the canonical head master is the **`account_heads` custom master**
(`master_account_heads` — already has `parent_head_id` hierarchy, `head_type` [Code-Master],
`demand_number`, tenant scoping, and is admin-editable). It matches the spec's entity name *and* the
workflow doc's data source. On every budget form, reference it with `ref_type=MASTER,
ref_target=master_account_heads` and set the **column label to "Budget Head"** (the client-facing
wording both docs use). The empty core `budget_heads` table is **dropped from use** (not seeded, not
referenced) — head data lives only in `account_heads`. Wherever this file earlier said
"point head fields at `budget_heads`", read it as **`master_account_heads` labeled "Budget Head"**.

## 0.2 DELTA FROM THE TWO DOCS — re-read 2026-07-21 (what this plan was missing)

The Workflow doc (§ budget forms, lines ~888–1143) is richer than the FRS spec's field tables.
Fold these into §4/B4 form config:

- **Extra Budget-Estimate fields:** *Basis of Estimate* (text, replaces/augments Justification),
  *Priority*, *Recurring/Non-recurring* (code-master), *Major/Minor/Sub Head* cascade (from the
  `account_heads` head-type hierarchy, labeled "Budget Head"), *Prior Year Actual* is **read-only
  from data warehouse/ledger**.
- **Extra Allotment/Distribution fields:** *Release Type* (Release-Type custom master:
  initial/additional/revised/withdrawal — drives accounting), *Effective Date* (must be in open
  period), *Workflow Route* (amount-slab/office/head routing).
- **Extra Re-appropriation fields:** *Reason Code* (Reason custom master, mandatory for audit),
  *Impact Note* (conditional when transfer exceeds threshold or from a protected head). Cross-
  category transfers governed by a **Re-appropriation Policy** (rule config, not a form field).
- **NINTH form — Budget Control Override Request Form** (Workflow doc line 1102; the FRS spec only
  modelled `override_role` as a field on Control Rule). Fields: Override Request ID (series),
  Transaction Reference (lookup to the blocked txn), Budget Head (read-only), Shortfall Amount
  (calculated), Override Type (Override-Type custom master: warning-override/temporary-release/
  emergency-route), Justification, Expiry Date (conditional). **REQUIRED (not optional) — see §5.1#2:**
  it is the human counterpart to the HARD_STOP produced by the availability engine (§5/B6); without
  it a HARD_STOP has no legitimate release path, which the docs' control flow mandates.
- **Masters named by the docs that are still missing** (all → custom masters per §0): Object Head,
  Release/Allotment Type, Fund Source, Reason, Period, Authority Level, Override Type, Currency.

---

## 1. Where things stand RIGHT NOW (verified against `gfp_db`, 2026-07-21)

The platform is at `D:\claude\gfp` (backend `…\backend`, frontend `…\frontend`). It is a
**code-generation platform**: you configure a form in `cfg_gen_tables` + `cfg_gen_columns`,
then the generator (`app/generator/engine.py` + Jinja2 templates) emits model/router/pages into
`app/generated/**` and `frontend/src/generated/**`.

**KEY FINDING — the config layer is currently EMPTY but the physical Budget tables already exist.**

| Layer | State |
|---|---|
| `cfg_gen_tables` (registered forms) | **0 rows** — nothing is generated/wired yet |
| `cfg_modules` | **0 rows** |
| Physical `tb_budget_*` tables | **All 9 exist**, fully columned per spec, 0 data rows |
| Org / security / masters | Present (see below) |
| All platform engines (config tables) | Present (see §2) |

So the job is **NOT** to design a database from scratch. The DDL is done and matches the spec
exactly. The job is to **register those tables as platform forms and wire the supporting
config** (masters, numbering, workflow, control logic, dashboards, reports).

### Physical Budget tables that already exist (all plural, match spec §13)
`tb_budget_estimates`, `tb_budget_allocations`, `tb_budget_distributions`,
`tb_budget_reappropriations`, `tb_budget_surrenders`, `tb_budget_supplementary_requests`,
`tb_budget_control_rules`, `tb_budget_freeze_periods`, **`tb_budget_balance_snapshots`** (the ledger).

Every table carries the universal columns: `id, tenant_id, entity_id, branch_id, is_active,
…business columns…, submission_status/approval_status, submitted_at, approved_at, approved_by,
workflow_remarks, is_locked, version_number, created_at/by, updated_at/by`.

### Org / master / runtime tables that already exist
- **Org & security:** `tenant_master`, `entity_master`, `branch_master`, `departments`,
  `offices`, `user_offices`, `financial_years`, `roles`, `role_permissions`, `user_roles`,
  `portal_users`, `app_users`, `user_sessions`, `states/cities/countries`.
- **Masters:** `budget_heads`, `master_account_heads`, `master_program_categories`, `code_master`.
- **Numbering:** `doc_series`, `doc_series_counter`.
- **Workflow runtime:** `app_applications`, `app_form_records`, `app_stage_tracking`,
  `gen_workflow_history`.
- **Audit/docs/esign/notif runtime:** `audit_log`, `doc_uploads`, `record_signatures`, `notif_outbox`.

---

## 2. Engines we already have (spec calls these "reusable engines" — all present)

The spec (§ Configurability Framework / Workflow doc §2) demands these engines. Every one exists
as a config layer in `gfp_db`, so **we do not need to build engines — only configure them**:

| Spec engine | Platform config table(s) | Admin UI |
|---|---|---|
| Module Master | `cfg_modules` | Admin |
| Form Designer / Field Metadata | `cfg_gen_tables`, `cfg_gen_columns`, `cfg_field_library` | Table/Form Designer |
| Validation Rule Builder | `cfg_gen_validations`, `cfg_form_rules` | Form Designer |
| Workflow Designer | `cfg_workflows`, `cfg_workflow_stages`, `cfg_workflow_transitions`, `cfg_stage_catalog`, `cfg_stage_role`, `cfg_workflow_forms`, `cfg_workflow_documents` | Workflow Designer |
| Approval Matrix | `cfg_stage_role` (+ office/amount scoping — see gap in §7) | Workflow Designer |
| Document Checklist | `cfg_doc_checklist`, `cfg_doc_types` | Admin |
| Numbering Rule | `doc_series`, `doc_series_counter` | Doc Series admin |
| Template / Order generation | `cfg_procedures`, `record_signatures`, `cfg_esign_config` | Admin |
| Dashboard Configurator | `cfg_dashboards`, `cfg_dashboard_widgets`, `cfg_dashboard_roles` | Dashboard Engine |
| Report Builder | `cfg_reports`, `cfg_db_views` | Report Builder |
| Integration Mapping | `cfg_integrations` | Integrations |
| Audit Policy | `cfg_audit_config`, `audit_log` | Audit Trail |
| Notification Engine | `cfg_notification_events`, `cfg_notification_rules`, `notif_outbox` | Admin |
| Custom Masters / Code Master | `cfg_custom_masters`, `cfg_custom_master_columns`, `code_master` | Master Hub |
| Lookups / dependencies | `cfg_gen_lookups`, `cfg_gen_dependencies` | Form Designer |

**Form types the generator supports:** `SINGLE`, `HEAD_LINES`, `WIZARD`, `TABBED`, `SHUTTLE`,
`FILTER_GRID`, `BATCH_GRID`. Table-source forms (`source_type='TABLE'`) bind directly to an
existing `tb_` table (no `form_` table) — **this is the mode to use for all Budget forms, since
the `tb_budget_*` tables already exist.**

---

## 3. Required MASTERS

The Budget `tb_` tables reference these FKs. Confirm each master exists AND has seed data before
building forms (empty masters = unusable dropdowns).

| Master | Backing | Status | Action |
|---|---|---|---|
| Financial Year | `financial_years` | table exists | verify seeded (FY rows, open/closed flags) |
| Department | `departments` | table exists | verify seeded |
| Office / DDO / Unit | `offices` (+ `user_offices` for row-level security) | table exists | verify seeded + hierarchy (`parent_office`) |
| Account Head | custom master `account_heads` → `master_account_heads` | exists | verify seeded; `head_type` uses **Code Master sub-group id 1** |
| Program / Category | custom master `program_categories` → `master_program_categories` | exists | verify seeded |
| Budget Head / Demand Head | **`account_heads` custom master** (`master_account_heads`), labeled "Budget Head" — see §0.1; core `budget_heads` dropped | exists | seed heads + `demand_number` here |
| Source Authority (allocations) | currently free-text `source_authority` | **gap** | decide: master vs code-master list |
| Submission/Approval Status | workflow status values | via workflow engine | map to workflow stages, not a free master |
| Urgency Category, Freeze Type, Control Type, Budget Control Level | small enums | **create as Code Master groups** | one code-master group each |

### 3.1 Additional masters required — VERIFIED against DB (updated 2026-07-21)

**Correction to an earlier assumption:** the head masters are **already hierarchical**, so a new
Chart-of-Accounts does NOT need to be built:
- `budget_heads`: `head_code, head_name, head_type, parent_head_id` → hierarchical COA ✅
- `master_account_heads` (custom "account_heads"): `code, name, head_type, demand_number,
  parent_head_id` → hierarchical **and already carries `demand_number`** ✅

So **hierarchical COA + Demand are already covered.** What is genuinely MISSING:

| Master | Purpose | Status / Action |
|---|---|---|
| **Object Head / Object of Expenditure** | Economic classification within a head (Salaries, Wages, Travel, Grants-in-aid…). Where line count explodes. | ❌ **create master**; add `object_head_id` to estimate lines |
| **Fund Source / Source Authority** | Allocation `source_authority` should be a master, not free text. | ❌ **create master** (or Code-Master) |
| **Authority Level / Financial Delegation** | Amount-slab approval limits → drives the approval matrix (§6/§7). | ❌ **create master** |
| **Period Master** | Months/quarters for freeze, period-close and phased release. | ❌ **create master** (no `periods` table exists — `tb_budget_freeze_periods` is a transaction table, not the master) |
| **Estimate/Budget Type, Urgency, Freeze Type, Control Type, Control Level** | small enums | ❌ **Code-Master groups** (no tables) |
| Demand / Grant | top of head tree | already a field on head master → **promote to own master only if client needs demand-level rollup** |
| Account Head COA hierarchy | 500+ tree | **already built** (parent_head_id) — just seed |

**⚠️ Two flags:**
1. **Overlap → RESOLVED in §0.1:** both `budget_heads` and `master_account_heads` modelled heads
   hierarchically. Canonical head master = **`account_heads`** (`master_account_heads`), labeled
   "Budget Head" on forms; core `budget_heads` is **dropped from use**. Wire all head fields to
   `master_account_heads`.
2. **All masters are EMPTY** (`financial_years=0, departments=0, offices=0`; `master_account_heads`=1
   row, `roles`=6 generic). `t_code`=28 is the only seeded master. **Seeding is real Phase-0 work.**

### 3.2 Table/column additions needed (VERIFIED)

Transaction tables are essentially complete (the 9 `tb_budget_*` exist). Additions:
- **`parent_id`** on estimates/allocations/distributions **(BATCH_GRID option)** — OR 3 new
  `…_batches` header tables **(HEAD_LINES option)**. See §4b.
- **`object_head_id`, `line_sequence`** on estimate (and optionally allocation/distribution) lines.
- **`tb_budget_ledger_entries`** — RECOMMENDED new append-only movement log (the snapshot holds
  only current balances; spec wants full old/new trail for utilization + audit).
- Add these columns via migration **before** importing columns into the table-source form.

---

## 4. FORMS to register (8 core Budget forms → existing tables; +1 = **9th** Override Request, §0.2/§5.1#2)

Each form is a **table-source form** (`source_type='TABLE'`, `db_table_name = tb_…`). Register in
`cfg_gen_tables` + `cfg_gen_columns` (import columns from the existing table, mark FKs as
ref/lookup or code-master columns, set sections). Suggested form type in the last column.

| # | Form (spec §10) | Table | Key business fields | Form type |
|---|---|---|---|---|
| 1 | Budget Estimate | `tb_budget_estimates` | estimate_number, financial_year_id, department_id, office_id, account_head_id, program_category_id, demand_number, previous_year_actual, current_year_sanctioned, proposed_estimate, justification, supporting_doc_ref | SINGLE (or BATCH_GRID if head+multi-line estimate by head) |
| 2 | Budget Allocation | `tb_budget_allocations` | allocation_number, financial_year_id, source_authority, receiving_department_id, account_head_id, total_allocation, allocation_date, release_tranche, conditions, utilization_rule, freeze_flag, document_reference | SINGLE |
| 3 | Budget Distribution | `tb_budget_distributions` | distribution_number, **parent_allocation_id**, receiving_office_id, amount_distributed, distribution_percentage, purpose, valid_from, valid_to, budget_control_level, remarks | SINGLE (parent_allocation_id = ref to allocation) |
| 4 | Budget Re-appropriation | `tb_budget_reappropriations` | proposal_number, financial_year_id, from/to_account_head_id, from/to_office_id, available_balance, amount_proposed, reason, rule_reference, impact_note | SINGLE |
| 5 | Budget Surrender | `tb_budget_surrenders` | surrender_number, financial_year_id, account_head_id, office_id, available_balance, amount_surrendered, reason, surrender_date, supporting_note | SINGLE |
| 6 | Supplementary Budget Proposal | `tb_budget_supplementary_requests` | proposal_number, financial_year_id, account_head_id, department_id, existing_provision, additional_requirement, urgency_category, justification, expected_utilization, supporting_doc_ref | SINGLE |
| 7 | Budget Control Rule | `tb_budget_control_rules` | rule_code, rule_name, applicable_module, account_head_scope_id, office_scope_id, transaction_type, control_type, warning_threshold_pct, hard_stop_threshold_pct, effective_date, expiry_date, override_role | SINGLE (config master, may skip workflow) |
| 8 | Budget Freeze / Period Close | `tb_budget_freeze_periods` | freeze_request_number, financial_year_id, period_label, period_start/end, module_scope, office_scope_id, freeze_type, freeze_reason, allowed_exceptions, approved_by_id, effective_timestamp, unfreeze_rule | SINGLE |

Per-form config to set when registering each:
- **Sections** (group fields): Identification / Classification (FY, dept, office, head, program) /
  Amounts / Justification & Documents / Approval.
- **Ref columns:** point `*_id` fields at their master (`ref_type`, `ref_target`); account_head &
  program_category use the custom-master / code-master renderers already built.
- **Read-only reference fields:** `previous_year_actual`, `current_year_sanctioned`,
  `available_balance` should be system-populated from the ledger (see §5), not user-entered.
- **Numbering:** attach a `doc_series` to each `*_number` field (prefix per spec: BE/AL/DS/RA/SR/SP/…).
- **`available_balance` on re-appropriation/surrender must be fetched live from the snapshot ledger.**

---

## 4b. Multiple budgets per account under ONE header — Header + Lines design (500+ heads) (added 2026-07-21)

**Requirement:** a government office prepares one Budget Estimate submission that contains many
account-head budgets — potentially **500+ lines** — that must be grouped, submitted and approved
**as a single header**.

**Model — one submission header, many account-head lines:**
- **Header (batch):** Financial Year + Department + Office + Demand + `estimate_number` + status/
  workflow. **One record, one approval.**
- **Lines:** one row per **Account Head** (+ Object Head + Program) carrying `proposed_estimate`,
  `previous_year_actual` (auto), `current_year_sanctioned` (auto), `justification`. 500+ lines
  hang off the one header.
- **On header approval:** all lines lock together; the ledger (§5) updates **per line** — each
  `(FY, account_head, office, dept)` line is one `tb_budget_balance_snapshots` key. The header is
  purely the submission/approval grouping; the line is the accounting unit.

**Two ways to build it on the platform:**

| | **HEAD_LINES — recommended for 500+** | **BATCH_GRID — fast path** |
|---|---|---|
| Structure | new **header table** (`tb_budget_estimate_batches`: FY, dept, office, demand, estimate_number, status, workflow cols) + `tb_budget_estimates` becomes the **lines table** with a `batch_id` FK | **single self-referencing table**: add `parent_id` to `tb_budget_estimates` (NULL = header row carrying FY/office/dept/demand; set = line row carrying account_head + amounts). Reuses the BATCH_GRID engine already built in this repo. |
| DDL change | +1 header table, +`batch_id` on lines | +`parent_id` only |
| Pros | normalized, cleaner reporting, header workflow cleanly separated, scales best for 500+ | zero new tables, engine + grid (filters, column-config, inline edit, bulk-matrix) already done |
| Cons | more wiring; two tables | header & line share one table's columns |

**Recommendation:** **HEAD_LINES with a dedicated header table** for scale and reporting clarity
at 500+ heads. If speed of delivery is the priority, **BATCH_GRID** on the existing single table is
acceptable and reuses work already in this repo. **This is open decision §13.2 — confirm with user.**

**Bulk data entry at 500+ scale (needed either way):**
- **Excel/CSV import** template (head, object head, program, proposed amount, justification).
- **Carry-forward** button: auto-seed lines + `previous_year_actual`/`current_year_sanctioned`
  from the prior FY's approved estimate for that office.
- **Bulk add (matrix):** generate lines for a set of heads at once (BATCH_GRID already supports a
  dimension1 × dimension2 matrix add).
- **Paginated grid** with head search + section filters + inline edit while status is DRAFT
  (already implemented in the BATCH_GRID template).

**Same pattern applies to Allocation & Distribution:** one Allocation header (source, FY) → many
account-head allocation lines; one Distribution header (parent allocation) → many receiving-office
lines. Consider the same Header+Lines model there.

---

## 5. Budget Availability Control Engine (THE core custom logic — spec §9.1 steps 5–8, §6)

This is the one piece that is **not just configuration**. The ledger table
`tb_budget_balance_snapshots` exists with columns:
`opening_provision, total_allocation, total_distribution, supplementary_addition,
reappropriation_in, reappropriation_out, surrendered_amount, committed_amount,
expenditure_amount, available_balance` — keyed by `financial_year_id + account_head_id +
office_id + department_id`.

Required logic (design + confirm with user before coding):
1. **Ledger maintenance:** on approval of each budget transaction, update the matching snapshot
   row (allocation → `total_allocation`, distribution → `total_distribution`, supplementary →
   `supplementary_addition`, re-appropriation → `reappropriation_in/out`, surrender →
   `surrendered_amount`). Recompute `available_balance = opening + allocation + distribution? +
   supplementary + reapp_in − reapp_out − surrender − committed − expenditure`.
   *(Confirm the exact formula & whether distribution reduces parent availability.)*
2. **Budget availability API** (spec: "Bill, sanction, procurement and work call budget
   availability API before submission/final approval"): a read endpoint
   `GET /budget/availability?fy&head&office[&dept]` returning available balance + control verdict.
3. **Control rules enforcement:** evaluate `tb_budget_control_rules` (warning_threshold_pct /
   hard_stop_threshold_pct) → return WARN or HARD_STOP. Hard stop blocks submit/approve.
4. **Freeze enforcement:** if an active `tb_budget_freeze_periods` row covers the FY/period/module/
   office, block transactions except `allowed_exceptions`.
5. **Commitment vs expenditure:** decide when sanction/bill moves an amount from available →
   committed → expenditure (cross-module; can be phased — Budget module alone updates
   allocation/distribution/supplementary/reapp/surrender, and exposes the API for others).

**Open decision:** implement as a Python service in the backend (`app/services/budget_ledger.py`
+ a router), triggered by workflow-approval hooks — vs DB triggers/procedures (`cfg_procedures`).
Recommend a backend service for testability.

### 5.1 Control-rule ALIGNMENT GAPS vs the docs (UC-BGT-04, spec §Budget Control at Source) — added 2026-07-21

Schema check (done 2026-07-21): `tb_budget_control_rules` (21 cols: rule_code, rule_name,
applicable_module, account_head_scope_id, office_scope_id, transaction_type, control_type,
warning_threshold_pct, hard_stop_threshold_pct, effective_date, expiry_date, override_role),
`tb_budget_balance_snapshots` (24 cols incl. committed_amount, expenditure_amount, available_balance)
and `tb_budget_freeze_periods` (22 cols incl. module_scope, office_scope_id, freeze_type,
allowed_exceptions, period_start/end) all **already have the columns the control flow needs.** The
**tables are aligned; the engine is not built and the logic below is missing from §5/B6.** Close
these BEFORE coding B6:

1. **Pending reservations (MISSING COLUMN + formula term).** UC-BGT-04: available = allotment −
   expenditure − commitments − **pending reservations**, and the doc's gap-question asks *"reserve
   at draft / submission / approval / voucher?"*. The snapshot has **no reservation column** and the
   §5 formula omits it. → **Schema change to apply:** `ALTER TABLE tb_budget_balance_snapshots ADD
   COLUMN reserved_amount NUMERIC(18,2) DEFAULT 0;` and change the formula to
   `available_balance = opening + allocation + supplementary + reapp_in − reapp_out − surrender −
   committed − expenditure − reserved_amount`. **Open decision:** at which stage a transaction
   reserves (recommend: reserve at Submit, convert to committed at Approve).
2. **Override request is NOT optional — it is the other half of HARD_STOP.** Docs: "insufficient →
   block **or open override request** depending on rule → approved override allows continuation and
   flags the transaction." → the **Budget Control Override Request Form (9th form, see §0.2) is
   REQUIRED**, and B6 must implement the loop: HARD_STOP → create override request (ref to blocked
   txn, shortfall = required−available, override_type, justification, expiry) → approver
   (`override_role` from the matching rule) approves → txn continues **flagged** (audit + ledger note).
3. **Rule resolution / precedence (MISSING from the API).** Control rules are scoped by
   applicable_module + transaction_type (T-Code) + account_head_scope + office_scope + effective/
   expiry window. The B6 API takes `fy/head/office/amount` but **not transaction_type**, and never
   defines which rule wins when several match. → add `txn_type` (T-Code id) to the API and define
   **most-specific-wins precedence** (head+office+txn_type > head+txn_type > module default), honour
   `effective_date/expiry_date`, ignore inactive.
4. **`control_type = ABSOLUTE` branch (MISSING).** §5 only implements PERCENTAGE (utilization% vs
   warning/hard-stop %). Add the ABSOLUTE branch: block when `available − requested < 0` (or below a
   configured absolute floor) irrespective of %.
5. **Concurrency (MISSING).** UC-BGT-04 alternate flow: "race condition from concurrent
   transactions." → snapshot upsert must be atomic: `ALTER TABLE tb_budget_balance_snapshots ADD
   CONSTRAINT uq_snapshot_key UNIQUE (financial_year_id, account_head_id, office_id, department_id);`
   then use `INSERT … ON CONFLICT … DO UPDATE` and `SELECT … FOR UPDATE` (or advisory lock on the
   key) around read-check-reserve so two transactions can't both pass on the same balance.

**Net:** the module is *positioned* to enforce control rules (schema right, design pointed the right
way) but as currently specified would ship an engine that can't reserve funds, can't open an
override, can't pick the right rule, misses the ABSOLUTE type, and races under load. Gaps 1–5 above
+ the schema changes in §5.1(1) and §5.1(5) are folded into **B1** (DDL) and **B6** (engine) below.

---

## 6. Workflow (spec §9.1, Workflow doc §6 Budget)

Budget stages (configure in Workflow Designer, reuse `cfg_workflows/stages/transitions/stage_role`):
`Draft → Submitted (Maker) → Verified/Scrutiny (Checker) → Approved (Budget Officer/Authority) →
Locked/Published`, with `Returned` and `Rejected` paths.

- **Roles** (spec §7, seed into `roles` and map via `cfg_stage_role`): DDO/Office Maker,
  DDO/Office Approver, **Budget Officer**, Checker/Accounts Officer, System Super Admin.
- **Approval matrix:** amount-slab + office-type + account-head routing. `cfg_stage_role` maps
  stage→role globally; **spec wants amount-band/office/head scoping → likely a gap** (see §7).
- **Per-form workflow assignment:** set `cfg_gen_tables.workflow_code` + `active_stages` and sync
  `cfg_workflow_forms` (the platform already has a "Workflow" control on the form-detail header
  and in the New Form modal).
- **On approve:** lock record (`is_locked=true`), bump `version_number`, update ledger (§5),
  write `gen_workflow_history` + `audit_log`.

---

## 7. Gaps / things that may need real code (not just config)

1. **Budget availability + control + freeze engine** (§5) — new backend service + endpoint + hooks.
2. **Amount-band / office-scoped approval matrix** — `cfg_stage_role` may only do stage→role;
   verify whether amount-slab routing exists. If not, extend the approval-matrix config.
3. **Ledger auto-population of read-only fields** (previous_year_actual, current_year_sanctioned,
   available_balance) into forms — needs a "computed/lookup from ledger" field source.
4. **Cross-module consumption of the availability API** (sanction/bill/procurement/works) — out of
   scope for Budget module itself but the API must be built so those modules can call it.
5. **Order/certificate templates** (budget certificate — spec line 2416) via `cfg_procedures`.

Everything else is configuration through existing admin UIs.

---

## 8. Dashboards (spec §11 — Budget Control Dashboard)

Configure in Dashboard Engine (`cfg_dashboards/widgets/roles`), role = Budget Officer / Finance
Controller. KPI cards: Allocated budget, Utilized budget, Balance, Re-appropriation pending,
Surrender amount, Supplementary requests, Frozen heads, Threshold breaches. Filters: FY,
department, account head, office, demand, category. Drill-down: head-wise & office-wise
(source = `tb_budget_balance_snapshots` + the transaction tables).

---

## 9. Reports (spec §12 — Budget Reports, 10 reports)

Build in Report Builder (`cfg_reports`, backed by `cfg_db_views` where useful). Each with params
FY/date-range, department, office, status, account head/category; exports PDF/Excel/CSV; row-level
security; drill-down:
1. Budget estimate register 2. Budget allocation register 3. Budget distribution statement
4. Budget utilization report 5. Head-wise balance report 6. Office-wise budget availability
7. Re-appropriation register 8. Surrender register 9. Supplementary proposal register
10. Budget freeze / period-close report.

---

## 10. Validation rules, numbering, doc checklists, notifications

- **Validations** (`cfg_gen_validations` / `cfg_form_rules`): amount > 0; proposed ≤ configured
  ceiling; re-appropriation `amount_proposed ≤ available_balance`; surrender `amount_surrendered ≤
  available_balance`; duplicate check on `*_number` + FY + office; date-in-open-FY; conditional
  mandatory (justification required when variance > X%).
- **Numbering** (`doc_series`): one series per form with prefix + FY + office + running sequence.
- **Doc checklist** (`cfg_doc_checklist`): supporting document mandatory at submit for estimate/
  supplementary/surrender; sanction-of-competent-authority for allocation.
- **Notifications** (`cfg_notification_events/rules`): on submit→checker, return→maker, approve→
  originator, threshold-breach→budget officer.

---

## 11. Recommended build sequence (phased)

1. **Phase 0 — Masters & seed:** verify/seed financial_years, departments, offices (+hierarchy),
   `account_heads` (the head master, labeled "Budget Head" — §0.1), program_categories, and the
   other custom masters (§0); create code-master groups for the small enums. (Do NOT seed the
   dropped `budget_heads` core table.)
2. **Phase 1 — Register the 8 forms** as table-source forms (Estimate first end-to-end), with
   sections, ref columns, numbering. Generate + verify UI.
3. **Phase 2 — Workflow:** roles, stages, transitions, per-form assignment; test maker→approver→lock.
4. **Phase 3 — Ledger & availability engine** (§5): service + endpoint + approval hooks; test that
   allocation/distribution/supplementary/reapp/surrender move the snapshot correctly.
5. **Phase 4 — Control rules + freeze enforcement.**
6. **Phase 5 — Dashboard + Reports.**
7. **Phase 6 — Validations, doc checklists, notifications, templates.**
8. **Phase 7 — Cross-module availability API consumption (with Sanction module).**

Do Estimate → Allocation → Distribution fully before the rest, so the ledger design is proven early.

---

## 12. How to run / verify (environment)

- **DB:** `gfp_db` (user `gfp_db` / pass `gfp_db`), local Postgres, `public` schema.
- **Backend:** `cd D:\claude\gfp\backend`; `venv\Scripts\python.exe -m uvicorn app.main:app
  --port 8000 --reload` (launch.json name `gfp-backend`).
- **Frontend:** `cd D:\claude\gfp\frontend`; `npm run dev` → port **5174** (launch.json `gfp-frontend`).
- **Login (dev):** quick-login buttons on the login page (Admin / VG Entity / HO User 1/2).
- **Generator:** `app/generator/engine.py`; templates in `app/generator/templates/*.j2`; outputs to
  `app/generated/**` and `frontend/src/generated/**`. Regenerate a form:
  ```python
  from app.core.database import AsyncSessionLocal
  from app.generator.engine import generate_table
  # await generate_table('<table_code>', db)  → returns {success, files, errors, ...}
  ```
- **Verify recipes:** backend `import app.main`; JSX `npx --no-install esbuild <file>
  --loader:.jsx=jsx --bundle=false`; scripts run with `PYTHONIOENCODING=utf-8
  PYTHONPATH=/d/claude/gfp/backend venv/Scripts/python.exe`.
- **Rule:** never hand-edit files under `frontend/src/generated/**` or `app/generated/**` — edit the
  Jinja template or the config and regenerate.

---

## 13. Open questions for the user (confirm before Phase 3+)

1. Exact `available_balance` formula and whether **distribution** reduces parent-allocation
   availability (double counting?).
2. **Header+Lines choice (see §4b):** build Budget Estimate as **HEAD_LINES (new header table +
   lines)** — recommended for 500+ heads — or **BATCH_GRID (single self-ref table)** to reuse the
   existing engine? Confirm; this also decides Allocation/Distribution structure. And: model the
   Account Head COA hierarchy in the `account_heads` master (parent_id/level) or in Code Master?
3. Amount-slab approval routing — required now or phase later?
4. Which enums become Code Master groups vs static lists.
5. Is the live server (`D:\demoProject\eGalaxy-gfptool`) the deploy target, and should the same
   DDL/config be scripted for it? (This plan is written against local `D:\claude\gfp` + `gfp_db`.)

---

*Last updated: 2026-07-21. Written from a verified inventory of `gfp_db` + the two client specs.
No source code was modified. Sections 1–13 above = analysis & design. **Part B below = the
concrete, executable build runbook with DDL + seed data + per-form config.***

---
---

# PART B — EXECUTABLE BUILD RUNBOOK (concrete data & steps)

> This part is written so a Claude session with this tool can execute it step by step. Every
> phase has: **what to run**, **the data/SQL/config**, and **how to verify**. Config values
> (`data_type`, `ref_type`, form_type, `source_type`) are taken from the real models
> (`app/models/config_models.py`, `app/generator/engine.py`) — they are accurate, not guessed.

## B0. Platform facts you must know before running

**Config schema (verified):**
- `cfg_gen_tables` — one row per form. Key cols: `table_code` (unique), `table_name`,
  `module_code`, `display_name`, `icon`, `form_type` (`SINGLE|HEAD_LINES|WIZARD|TABBED|SHUTTLE|
  FILTER_GRID|BATCH_GRID`), `workflow_code`, `active_stages` (csv e.g. `MAKER,CHECKER,APPROVER`),
  `source_type` (`LIBRARY|TABLE`), `source_tables` (JSON list of `tb_` names), `link_columns`
  (BATCH_GRID/HEAD_LINES head cols copied to lines), `batch_config` (JSONB), `doc_series_id`,
  `order_index`, `is_generated`, `is_active`.
- `cfg_gen_columns` — one row per field. Key cols: `table_code` (FK), `column_code`,
  `column_label`, `data_type`, `is_required`, `ref_type` (`MASTER|FORM|STATIC|CODE_MASTER|null`),
  `ref_target` (table name for MASTER, form code for FORM), `ref_display_fields`, `static_options`
  (JSONB for STATIC), `section_name`, `order_index`, `col_span`, `is_readonly`, `show_in_list`,
  `show_in_form`, `is_list_filter`, `source_table` (the `tb_` table for TABLE-source forms).
- **`data_type` allowed values:** `VARCHAR, TEXT, INTEGER, NUMERIC, DATE, BOOLEAN, TIMESTAMP,
  DATETIME, EMAIL, MOBILE, URL, PASSWORD, COLOR, TIME, RANGE, TOGGLE, RADIO, CHECKBOX, ENCRYPTED`.
  (`NUMERIC` → `NUMERIC(18,2)` for money; `INTEGER` for FK id columns.)
- **`ref_type`:** `MASTER` → dropdown from a table (`ref_target` = table name, FK to `<table>(id)`);
  `FORM` → dropdown from another form's records (`ref_target` = form table_code); `STATIC` →
  fixed list in `static_options`; `CODE_MASTER` → list from a Code-Master group (group id in
  `static_options`/`select_options`, rendered via `/code-master/by-group/{id}`).

**Table-source forms:** set `source_type='TABLE'`, `source_tables=['tb_budget_estimates']`. Columns
are imported from the live table (system cols auto-excluded: `id, tenant_id, entity_id, branch_id,
is_active, created_*, updated_*, version_number, is_locked, parent_id, status, record_number`).
Reads/writes hit the `tb_` table directly; no `form_` table is created.

**How to generate after config:**
```python
from app.core.database import AsyncSessionLocal
from app.generator.engine import generate_table
async with AsyncSessionLocal() as db:
    res = await generate_table('<table_code>', db)   # {success, files, errors}
```
Backend restart regenerates `routes.jsx`; Vite HMR shows the form. **Never edit generated files.**

**Target DB:** whatever `DATABASE_URL` in `backend/.env` points to. This runbook assumes the schema
in §1 already exists (it does in `gfp_db`). On a truly empty DB, run the platform once so it creates
`cfg_*` + org/security tables, then run the budget DDL in B1, then proceed.

---

## B1. DDL — create the missing masters, the ledger log, and the batch/line columns

> ★ **SUPERSEDED BY §0 (user rule 2026-07-21):** create Object Head, Fund Source, Authority Level,
> Period, Release/Allotment Type, Reason, Override Type **as CUSTOM MASTERS via Master Hub**, NOT as
> the raw `master_*` tables shown below. The raw DDL is kept only as a column reference for what each
> custom master should contain. The only genuinely-raw DDL you still run by hand is **#5 the ledger
> log** (`tb_budget_ledger_entries`) and **#6 the batch/line columns** on `tb_budget_estimates`.
> Custom-master columns support FK (`is_foreign_key`/`fk_ref_table`/`fk_ref_column`), so Period→FY
> and Authority-Level→role references work without raw SQL.

Raw-table option (reference only for masters #1–#4; run #5–#6 for real):

```sql
-- 1) Object Head / Object of Expenditure master
CREATE TABLE IF NOT EXISTS master_object_heads (
  id SERIAL PRIMARY KEY, code VARCHAR(30) UNIQUE NOT NULL, name VARCHAR(150) NOT NULL,
  object_class VARCHAR(20),            -- REVENUE | CAPITAL
  is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT now());

-- 2) Fund Source / Source Authority master
CREATE TABLE IF NOT EXISTS master_fund_sources (
  id SERIAL PRIMARY KEY, code VARCHAR(30) UNIQUE NOT NULL, name VARCHAR(150) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT now());

-- 3) Authority Level / Financial Delegation master (amount slabs → approval matrix)
CREATE TABLE IF NOT EXISTS master_authority_levels (
  id SERIAL PRIMARY KEY, code VARCHAR(30) UNIQUE NOT NULL, name VARCHAR(150) NOT NULL,
  min_amount NUMERIC(18,2) DEFAULT 0, max_amount NUMERIC(18,2),   -- null max = unlimited
  approver_role VARCHAR(50), rank INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT now());

-- 4) Period master (for freeze / period-close / phasing)
CREATE TABLE IF NOT EXISTS master_periods (
  id SERIAL PRIMARY KEY, financial_year_id INTEGER, code VARCHAR(30) NOT NULL, name VARCHAR(100),
  period_type VARCHAR(20), period_start DATE, period_end DATE, is_open BOOLEAN DEFAULT TRUE,
  is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT now());

-- 5) Budget ledger movement log (append-only; the audit trail the snapshot lacks)
CREATE TABLE IF NOT EXISTS tb_budget_ledger_entries (
  id BIGSERIAL PRIMARY KEY, tenant_id INT, entity_id INT, branch_id INT,
  financial_year_id INT NOT NULL, account_head_id INT NOT NULL, office_id INT, department_id INT,
  txn_type VARCHAR(30) NOT NULL,       -- ALLOCATION|DISTRIBUTION|SUPPLEMENTARY|REAPP_IN|REAPP_OUT|SURRENDER|COMMITMENT|EXPENDITURE
  source_module VARCHAR(30), source_table VARCHAR(60), source_record_id BIGINT,
  amount NUMERIC(18,2) NOT NULL, direction SMALLINT NOT NULL,   -- +1 increases availability, -1 decreases
  balance_after NUMERIC(18,2), remarks TEXT,
  created_at TIMESTAMPTZ DEFAULT now(), created_by INT);
CREATE INDEX IF NOT EXISTS ix_ledger_key ON tb_budget_ledger_entries(financial_year_id, account_head_id, office_id);

-- 5b) Control-rule alignment on the snapshot ledger (see §5.1 gaps 1 & 5) — REQUIRED for the engine
ALTER TABLE tb_budget_balance_snapshots ADD COLUMN IF NOT EXISTS reserved_amount NUMERIC(18,2) DEFAULT 0;
--   reserved_amount = funds held by submitted-but-not-approved txns; available subtracts it (§5.1#1)
ALTER TABLE tb_budget_balance_snapshots
  ADD CONSTRAINT uq_snapshot_key UNIQUE (financial_year_id, account_head_id, office_id, department_id);
--   ^ enables atomic INSERT … ON CONFLICT DO UPDATE + SELECT … FOR UPDATE to kill the race (§5.1#5).
--     If a dup already exists, dedupe first; wrap the ADD CONSTRAINT in a DO block if re-runnable.

-- 6) Batch/line columns on the 3 header-lines forms
--    Option A (BATCH_GRID): add parent_id (self-reference) + status + line seq
ALTER TABLE tb_budget_estimates      ADD COLUMN IF NOT EXISTS parent_id BIGINT;
ALTER TABLE tb_budget_estimates      ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'DRAFT';
ALTER TABLE tb_budget_estimates      ADD COLUMN IF NOT EXISTS line_sequence INTEGER;
ALTER TABLE tb_budget_estimates      ADD COLUMN IF NOT EXISTS object_head_id INTEGER;
-- (repeat parent_id/status/line_sequence on tb_budget_allocations, tb_budget_distributions if HEAD_LINES/BATCH)
--    Option B (HEAD_LINES): instead create header tables, e.g.
-- CREATE TABLE tb_budget_estimate_batches (id BIGSERIAL PK, ...FY/dept/office/demand/estimate_number/status...);
-- ALTER TABLE tb_budget_estimates ADD COLUMN batch_id BIGINT REFERENCES tb_budget_estimate_batches(id);
```
> **Pick Option A or B per open-decision §13.2 before running §6.** Runbook below assumes **Option A
> (BATCH_GRID)** for Estimate/Allocation/Distribution because it reuses the engine already in this repo.

**Verify:** `\d master_object_heads`, `\d tb_budget_ledger_entries`, and the ALTERs succeed.

---

## B2. Seed data (generic, non-confidential — safe sample government COA)

```sql
-- Financial years  (VERIFIED cols: year_code, year_name, start_date, end_date, status, is_current)
INSERT INTO financial_years (year_code, year_name, start_date, end_date, status, is_current) VALUES
 ('2024-25','FY 2024-25','2024-04-01','2025-03-31','OPEN',false),
 ('2025-26','FY 2025-26','2025-04-01','2026-03-31','OPEN',false),
 ('2026-27','FY 2026-27','2026-04-01','2027-03-31','OPEN',true) ON CONFLICT DO NOTHING;

-- Departments  (VERIFIED cols: dept_code, dept_name, is_active, parent_department_id, head_office_id)
INSERT INTO departments (dept_code, dept_name, is_active) VALUES
 ('FIN','Finance Department',true),('PWD','Public Works Department',true),
 ('HLTH','Health Department',true),('EDU','Education Department',true) ON CONFLICT DO NOTHING;

-- Offices (hierarchy: Directorate -> Treasury -> DDO)  (VERIFIED cols incl. department_id, office_type)
INSERT INTO offices (office_code, office_name, office_type, parent_office_id, department_id, is_active) VALUES
 ('FIN-DIR','Finance Directorate','Directorate',NULL,(SELECT id FROM departments WHERE dept_code='FIN'),true),
 ('FIN-DTA','District Treasury A','Treasury',(SELECT id FROM offices WHERE office_code='FIN-DIR'),(SELECT id FROM departments WHERE dept_code='FIN'),true),
 ('FIN-DDO-A1','DDO Office A1','DDO Office',(SELECT id FROM offices WHERE office_code='FIN-DTA'),(SELECT id FROM departments WHERE dept_code='FIN'),true) ON CONFLICT DO NOTHING;

-- Budget Head / Chart-of-Accounts tree  (★ per §0.1: seed the account_heads CUSTOM MASTER,
--  table master_account_heads — NOT the core budget_heads table, which is dropped from use.
--  head_type is a Code-Master value; parent_head_id self-references master_account_heads(id).
--  Prefer seeding via Master Hub / custom-master API; raw SQL shown for reference.)
INSERT INTO master_account_heads (code, name, head_type, demand_number, parent_head_id, is_active) VALUES
 ('D01','Demand 01 - Finance','DEMAND','D01',NULL,true),
 ('2052','2052 Secretariat General Services','MAJOR','D01',1,true),
 ('2052-090','090 Secretariat','MINOR','D01',2,true),
 ('2052-090-01','01 Establishment','SUB','D01',3,true),
 ('2052-090-01-01','01 Salaries (Detailed)','DETAILED','D01',4,true) ON CONFLICT DO NOTHING;
```

**Custom-master + Code-Master rows (create via Master Hub UI or the custom-master API):**

- **Account Heads** (`master_account_heads`) — seed the operational subset each office uses; the
  master already has `parent_head_id`, `demand_number`, `head_type`.
- **Program Categories** (`master_program_categories`): `P01 General Administration`,
  `P02 Infrastructure`, `P03 Social Welfare`.
- **Object Heads** (`master_object_heads`): `01 Salaries (REVENUE)`, `02 Wages (REVENUE)`,
  `03 Travel Expenses (REVENUE)`, `04 Office Expenses (REVENUE)`, `05 Grants-in-aid (REVENUE)`,
  `06 Machinery & Equipment (CAPITAL)`, `07 Major Works (CAPITAL)`.
- **Fund Sources** (`master_fund_sources`): `SF State Fund`, `CS Central Share`,
  `EA Externally Aided`, `OR Own Revenue`.
- **Authority Levels** (`master_authority_levels`):
  `L1 ≤ 1,00,000 → BUDGET_MAKER`, `L2 ≤ 10,00,000 → BUDGET_OFFICER`,
  `L3 ≤ 1,00,00,000 → HEAD_OF_DEPT`, `L4 unlimited → SECRETARY`.
- **Periods** (`master_periods`): Q1 Apr–Jun, Q2 Jul–Sep, Q3 Oct–Dec, Q4 Jan–Mar (per FY).

**Code-Master groups** (create in `/admin/code-master`; each group id → used in CODE_MASTER cols):
| Group | Codes |
|---|---|
| `BUDGET_ESTIMATE_TYPE` | ORIGINAL, REVISED, SUPPLEMENTARY |
| `BUDGET_URGENCY` | NORMAL, URGENT, EMERGENCY |
| `BUDGET_FREEZE_TYPE` | SOFT (warn only), HARD (block), FULL_CLOSE |
| `BUDGET_CONTROL_TYPE` | PERCENTAGE, ABSOLUTE |
| `BUDGET_CONTROL_LEVEL` | HEAD, OFFICE, SCHEME |

**Roles:** see **§B2.1** — seed the full role catalogue from spec §7 (the DB currently has only 6
generic roles: ADMIN/MAKER/CHECKER/APPROVER/AUDITOR/VIEW_ONLY).

**Verify:** each master lookup returns rows, e.g. `GET /masters/financial_years/lookup`,
`GET /code-master/by-group/<id>`.

---

## B2.1 Roles & reference data — AS PER THE DOCUMENTS (spec §7, §7.1, §8; workflow §3)

> The specs are deliberately generic (no real program names / amounts / COA numbers), so the
> **roles, statuses, office types and channels below are the concrete data the documents DO
> define** — seed them verbatim. The sample COA amounts in B2 remain illustrative only.

### Role master — 15 roles from spec §7
`roles` cols (verified): `role_code, role_name, role_category, description, is_active`.
```sql
INSERT INTO roles (role_code, role_name, role_category, description, is_active) VALUES
 ('role_SUPER_ADMIN','System Super Admin','ADMIN','Global platform settings, module activation, master data governance, security policies, workflow publishing, emergency lock/unlock.',true),
 ('role_DEPT_ADMIN','Department Admin','ADMIN','Department-level office mapping, user onboarding, role recommendation, dashboard/report access, department workflow settings.',true),
 ('role_TREASURY_ADMIN','Treasury/Finance Admin','ADMIN','Treasury master, payment controls, bank integration, reconciliation exceptions, accounting period close, financial report publishing.',true),
 ('role_DDO_MAKER','DDO / Office Maker','MAKER','Create budget requests, sanctions, bills, vouchers, receipts, indents, work proposals and supporting documents per office authority.',true),
 ('role_DDO_APPROVER','DDO / Office Approver','APPROVER','Approve, return, reject or forward office-level records per workflow and financial delegation.',true),
 ('role_BUDGET_OFFICER','Budget Officer','APPROVER','Review estimates, allocate/distribute funds, approve re-appropriation/surrender, control budget freeze, generate budget reports.',true),
 ('role_SANCTION_AUTHORITY','Sanctioning Authority','APPROVER','Approve administrative/financial sanctions, revisions, cancellations and release schedules.',true),
 ('role_ACCOUNTS_OFFICER','Accounts Officer','CHECKER','Verify bills, deductions, head mapping, voucher creation, posting, monthly accounts and exceptions.',true),
 ('role_PAYMENT_AUTHORIZER','Payment Authorizer','APPROVER','Authorize payment batches, account validation, retry/refund, certify reconciliation.',true),
 ('role_PROCUREMENT_OFFICER','Procurement Officer','MAKER','Tenders/RFQs, bid stages, evaluation, award, POs, contract, vendor performance.',true),
 ('role_WORKS_ENGINEER','Works Engineer/Division Officer','MAKER','Estimates, BOQ, measurement books, inspection, RA bills, quality checks, completion.',true),
 ('role_HR_PAYROLL_OFFICER','HR/Payroll Officer','MAKER','Employee service data, payroll inputs, arrears, leave, pension, salary-bill workflow.',true),
 ('role_AUDIT_USER','Audit / Verification User','AUDITOR','Read-only access to transactions, reports, logs, evidence, exceptions, export packs.',true),
 ('role_REPORT_VIEWER','Report Viewer','VIEW_ONLY','Role-based dashboard and report access only; no transaction edit permission.',true),
 ('role_API_SERVICE','API Service Account','SYSTEM','Machine-to-machine scoped access, key rotation, IP restriction, transaction logging.',true)
ON CONFLICT (role_code) DO NOTHING;
```

### Budget module RBAC — `role_permissions` (module_code='BUDGET', form_code NULL = all budget forms)
Cols (verified): `role_id, module_code, form_code, can_view, can_create, can_edit, can_delete, can_approve, can_export`.
```sql
INSERT INTO role_permissions (role_id, module_code, form_code, can_view, can_create, can_edit, can_delete, can_approve, can_export)
SELECT id, 'BUDGET', NULL, v, c, e, d, a, x FROM roles, LATERAL (VALUES
  ('role_SUPER_ADMIN',    true,true,true,true,true,true),
  ('role_DEPT_ADMIN',     true,true,true,false,false,true),
  ('role_DDO_MAKER',      true,true,true,false,false,true),   -- maker: create/edit, no approve
  ('role_ACCOUNTS_OFFICER',true,false,true,false,true,true),  -- checker: verify (can_approve at checker stage)
  ('role_BUDGET_OFFICER', true,true,true,false,true,true),    -- approver: final approve
  ('role_AUDIT_USER',     true,false,false,false,false,true), -- read + export only
  ('role_REPORT_VIEWER',  true,false,false,false,false,true)
) AS p(rc,v,c,e,d,a,x)
WHERE roles.role_code = p.rc
ON CONFLICT DO NOTHING;
```

### Budget workflow stage → role (used in §B5)
| Stage | Role (spec §7) | role_code |
|---|---|---|
| MAKER (create/submit) | DDO / Office Maker | `role_DDO_MAKER` |
| CHECKER (scrutiny/verify) | Accounts Officer | `role_ACCOUNTS_OFFICER` |
| APPROVER (approve/allocate/distribute/reapp/surrender) | **Budget Officer** | `role_BUDGET_OFFICER` |
| Freeze / Period-Close approve | Treasury/Finance Admin | `role_TREASURY_ADMIN` |

### Reference / status master values from the documents → Code-Master groups (or STATIC lists)
| Group | Values | Source |
|---|---|---|
| `TXN_STATUS` | DRAFT, SUBMITTED, VERIFIED, APPROVED, RETURNED, REJECTED, CANCELLED, CLOSED, LOCKED | spec §8 (Current Workflow Stage) |
| `MASTER_STATUS` | DRAFT, SUBMITTED, APPROVED, RETURNED, REJECTED, ACTIVE, INACTIVE | workflow §3 (line 223) |
| `OFFICE_TYPE` | Department, Directorate, Treasury, DDO Office, Division, Unit, Field Office | spec §7.1 |
| `OFFICE_STATUS` | Draft, Active, Suspended, Closed | spec §7.1 |
| `SOURCE_CHANNEL` | Web, Mobile, API, Bulk Upload, Migration | spec §8 |
| `FINANCIAL_AUTHORITY_LEVEL` | L1…L4 (maps to `master_authority_levels`, amount slabs) | spec §7.1 |

### Sample budget users (dev — one per stage, map via `user_roles`)
`budget.maker → role_DDO_MAKER`, `budget.checker → role_ACCOUNTS_OFFICER`,
`budget.officer → role_BUDGET_OFFICER`, `audit.user → role_AUDIT_USER`. (Create via `/admin/users`
or seed `app_users` + `user_roles`; attach each to office `FIN-DDO-A1` via `user_offices`.)

---

## B3. Numbering — one Doc Series per form

Create in `/admin/doc-series` (table `doc_series` + `doc_series_counter`), then set
`cfg_gen_tables.doc_series_id` on each form. Suggested prefixes (format `PREFIX/{FY}/{seq}`):

| Form | Prefix | Example |
|---|---|---|
| Budget Estimate | `BE` | BE/2026-27/00001 |
| Budget Allocation | `AL` | AL/2026-27/00001 |
| Budget Distribution | `DS` | DS/2026-27/00001 |
| Re-appropriation | `RA` | RA/2026-27/00001 |
| Surrender | `SR` | SR/2026-27/00001 |
| Supplementary | `SP` | SP/2026-27/00001 |
| Control Rule | `CR` | CR/00001 |
| Freeze/Period Close | `FZ` | FZ/2026-27/00001 |

---

## B4. Form registration — module + the 8 core forms (+ 9th Override Request per §5.1#2)

**Create the module** first (`/admin/modules` or insert `cfg_modules`): `module_code='BUDGET'`,
name `Budget Management`, icon `💰`.

For each form, insert one `cfg_gen_tables` row + N `cfg_gen_columns` rows, then `generate_table`.
Common `cfg_gen_tables` values: `module_code='BUDGET'`, `source_type='TABLE'`,
`source_tables=['<tb_ table>']`, `is_active=true`. Assign workflow (B5) via `workflow_code` +
`active_stages='MAKER,CHECKER,APPROVER'` on the 6 transactional forms.

### Form 1 — Budget Estimate  (BATCH_GRID, `tb_budget_estimates`)
`table_code='budget_estimate'`, `form_type='BATCH_GRID'`, `doc_series` = BE.
`batch_config` (head vs line + sections):
```json
{
  "head_fields":  ["estimate_number","financial_year_id","department_id","office_id","demand_number"],
  "line_fields":  ["account_head_id","object_head_id","program_category_id",
                   "previous_year_actual","current_year_sanctioned","proposed_estimate","justification"],
  "head_sections": {"estimate_number":"Identification","financial_year_id":"Identification",
                    "department_id":"Identification","office_id":"Identification","demand_number":"Classification"},
  "line_grid_fields": ["account_head_id","object_head_id","proposed_estimate","previous_year_actual"],
  "line_filter_fields": ["account_head_id","object_head_id"],
  "show_head_on_line": true,
  "line_approval_mode": "WORKFLOW"
}
```
`link_columns` (copied head→line for ledger keying): `["financial_year_id","department_id","office_id"]`.
Column config (`cfg_gen_columns`) — the important ones:
| column_code | data_type | ref_type | ref_target | required | readonly | section |
|---|---|---|---|---|---|---|
| estimate_number | VARCHAR | — | — | no (auto from series) | yes | Identification |
| financial_year_id | INTEGER | MASTER | financial_years | yes | | Identification |
| department_id | INTEGER | MASTER | departments | yes | | Identification |
| office_id | INTEGER | MASTER | offices | yes | | Identification |
| demand_number | VARCHAR | — | — | no | | Classification |
| account_head_id | INTEGER | MASTER | master_account_heads | yes | | (line) |
| object_head_id | INTEGER | MASTER | master_object_heads | yes | | (line) |
| program_category_id | INTEGER | MASTER | master_program_categories | no | | (line) |
| previous_year_actual | NUMERIC | — | — | no | **yes** (ledger) | (line) |
| current_year_sanctioned | NUMERIC | — | — | no | **yes** (ledger) | (line) |
| proposed_estimate | NUMERIC | — | — | yes | | (line) |
| justification | TEXT | — | — | no | | (line) |

### Forms 2–8 — column source = the existing table (import + tag refs)
For the rest, import columns from the `tb_` table and set ref/section per below. Amount columns =
`NUMERIC`; `*_id` = `INTEGER` + `MASTER` ref; status/enum = `CODE_MASTER` or `STATIC`.

| Form | table_code / table | form_type | Ref columns → target |
|---|---|---|---|
| 2 Budget Allocation | `budget_allocation` / tb_budget_allocations | BATCH_GRID (head: FY, source_authority, receiving_department_id; lines: account_head_id, total_allocation, release_tranche…) | financial_year_id→financial_years; receiving_department_id→departments; account_head_id→master_account_heads; source_authority→master_fund_sources |
| 3 Budget Distribution | `budget_distribution` / tb_budget_distributions | BATCH_GRID (head: parent_allocation_id; lines: receiving_office_id, amount_distributed…) | parent_allocation_id→**FORM** budget_allocation; receiving_office_id→offices |
| 4 Re-appropriation | `budget_reappropriation` / tb_budget_reappropriations | SINGLE | from/to_account_head_id→master_account_heads; from/to_office_id→offices; financial_year_id→financial_years; available_balance readonly(ledger) |
| 5 Surrender | `budget_surrender` / tb_budget_surrenders | SINGLE | account_head_id→master_account_heads; office_id→offices; financial_year_id→financial_years; available_balance readonly(ledger) |
| 6 Supplementary | `budget_supplementary` / tb_budget_supplementary_requests | SINGLE | account_head_id→master_account_heads; department_id→departments; financial_year_id→financial_years; urgency_category→CODE_MASTER BUDGET_URGENCY |
| 7 Control Rule | `budget_control_rule` / tb_budget_control_rules | SINGLE (save-only) | account_head_scope_id→master_account_heads; office_scope_id→offices; control_type→CODE_MASTER BUDGET_CONTROL_TYPE; override_role→roles |
| 8 Freeze/Period Close | `budget_freeze` / tb_budget_freeze_periods | SINGLE | financial_year_id→financial_years; office_scope_id→offices; freeze_type→CODE_MASTER BUDGET_FREEZE_TYPE; period → master_periods |

**Verify each form:** `generate_table` returns `success=True, errors=[]`; open the form in the UI
(`/forms/<kebab>`), confirm dropdowns populate and save works.

---

## B5. Workflow (6 transactional forms)

1. **Stage catalog** (`cfg_stage_catalog`): MAKER, CHECKER, APPROVER (+ system stages DRAFT,
   SUBMITTED, VERIFIED, APPROVED, RETURNED, REJECTED, LOCKED).
2. **Stage→role** (`cfg_stage_role`) — using the spec §7 roles (see §B2.1):
   MAKER→`role_DDO_MAKER`, CHECKER→`role_ACCOUNTS_OFFICER`, APPROVER→`role_BUDGET_OFFICER`
   (Freeze/Period-Close approve→`role_TREASURY_ADMIN`).
3. **Workflow definition** (`cfg_workflows` + `cfg_workflow_stages` + `cfg_workflow_transitions`):
   `workflow_code='BUDGET_STD'`:
   `DRAFT --SUBMIT(MAKER)--> SUBMITTED --VERIFY(CHECKER)--> VERIFIED --APPROVE(APPROVER)--> APPROVED(→LOCK)`;
   plus `RETURN` (any approver stage → DRAFT) and `REJECT` (→ REJECTED).
4. **Assign to forms:** set `cfg_gen_tables.workflow_code='BUDGET_STD'` +
   `active_stages='MAKER,CHECKER,APPROVER'`, and sync `cfg_workflow_forms`.
5. **Amount-slab routing (gap §7):** to enforce Authority Levels, resolve the APPROVER stage's role
   from `master_authority_levels` by the record total (extend approval resolution). Phase later if
   not required for v1.
6. **On APPROVE action** (in the generated router's action handler): set `is_locked=true`, bump
   `version_number`, and call the ledger service (B6). On RETURN: unlock.

**Verify:** create a Budget Estimate as `budget.maker` → submit → login `budget.checker` → verify →
`budget.approver` → approve → record locks and appears APPROVED.

---

## B6. Budget Availability Control Engine (the one net-new component)

**Files to add** (new; do NOT put logic in generated files):
- `backend/app/services/budget_ledger.py` — ledger maintenance + availability calc.
- `backend/app/routers/budget_control_router.py` — the availability API.
- Hook: call the service from the generated routers' approve-action (or a workflow post-approve hook).

**Snapshot upsert key:** `(financial_year_id, account_head_id, office_id, department_id)` in
`tb_budget_balance_snapshots` — now backed by `uq_snapshot_key` (B1 §5b) so the upsert is atomic.
**Formula (includes `reserved_amount`, added per §5.1#1):**
```
available_balance = opening_provision
                  + total_allocation
                  + supplementary_addition
                  + reappropriation_in
                  - reappropriation_out
                  - surrendered_amount
                  - committed_amount      -- set by sanction/bill (other modules)
                  - expenditure_amount    -- set by payment (other modules)
                  - reserved_amount       -- funds held by submitted-not-yet-approved txns (§5.1#1)
```
> **Open decision §13.1:** does **distribution** reduce the parent office's availability and add to
> the child office's? Recommended: yes — write a REAPP-style pair (out at parent, in at child) OR
> track distribution only at the receiving office. Confirm with user.

**On each budget-transaction approval** (per line for batch forms) — all in ONE transaction with
`SELECT … FOR UPDATE` on the snapshot key (§5.1#5, kills the race):
1. Write an append-only row to `tb_budget_ledger_entries` (txn_type, amount, direction, source).
2. Upsert the matching snapshot column (allocation→`total_allocation`, distribution→
   `total_distribution`, supplementary→`supplementary_addition`, reapp→`reappropriation_in/out`,
   surrender→`surrendered_amount`) via `INSERT … ON CONFLICT (uq_snapshot_key) DO UPDATE`, recompute
   `available_balance`, set `last_updated_at`.
3. **Reservation lifecycle (§5.1#1):** on SUBMIT add `requested` to `reserved_amount`; on APPROVE
   move it from `reserved_amount` → `committed_amount`; on RETURN/REJECT release it from
   `reserved_amount`.

**Availability API (used by this + other modules) — now takes `txn_type` for rule resolution (§5.1#3):**
```
GET /budget/availability?fy=<id>&head=<id>&office=<id>[&dept=<id>]&txn_type=<t_code_id>&amount=<n>
→ { available_balance, committed, expenditure, reserved, verdict: OK|WARN|HARD_STOP,
    rule_id, override_allowed: bool, message }
```
**Control-rule evaluation** (`tb_budget_control_rules`):
- **Rule resolution (§5.1#3):** among active rows where `effective_date ≤ today ≤ expiry_date` and
  `applicable_module`/`transaction_type`/`account_head_scope_id`/`office_scope_id` match (NULL scope
  = wildcard), pick **most-specific-wins** (head+office+txn_type > head+txn_type > module default).
- **PERCENTAGE type:** utilization% = `(committed+expenditure+reserved+requested) /
  (allocation+supplementary)`; `≥ warning_threshold_pct` → WARN; `≥ hard_stop_threshold_pct` → HARD_STOP.
- **ABSOLUTE type (§5.1#4):** `requested > available` → HARD_STOP (or below configured absolute floor).
- Either way `requested > available` → HARD_STOP. Set `override_allowed` from whether the rule has an
  `override_role` (drives the override path below).
**Override path (§5.1#2 — REQUIRED, not optional):** on HARD_STOP with `override_allowed`, the maker
may raise a **Budget Control Override Request** (form #9, §0.2): ref to blocked txn, shortfall =
`requested − available`, override_type, justification, expiry. Approved by the rule's `override_role`
→ blocked txn may proceed, **flagged** (ledger note + audit). Rejected → stays blocked.
**Freeze check** (`tb_budget_freeze_periods`): if an active freeze covers FY/period/module/office and
the txn isn't in `allowed_exceptions` → block. HARD_STOP blocks submit/approve; WARN is recorded.

**Verify:** approve an Allocation for a head → snapshot row appears with correct `available_balance`;
`GET /budget/availability` returns it; a re-appropriation exceeding balance is HARD_STOP; raising an
override under the matching rule's `override_role` lets it proceed flagged; two concurrent submits on
the same key cannot both reserve past the balance.

---

## B7. Dashboard — Budget Control Dashboard (`/admin/dashboards`)

Role: BUDGET_OFFICER / Finance Controller. Data source: `tb_budget_balance_snapshots` + txn tables.
Widgets (KPI card → SQL, all filtered by FY/dept/head/office):
| KPI | Source |
|---|---|
| Allocated budget | `SUM(total_allocation)` |
| Utilized (committed+expenditure) | `SUM(committed_amount+expenditure_amount)` |
| Available balance | `SUM(available_balance)` |
| Re-appropriation pending | `COUNT(*) tb_budget_reappropriations WHERE approval_status<>'APPROVED'` |
| Surrender amount | `SUM(amount_surrendered)` |
| Supplementary requests | `COUNT(*) tb_budget_supplementary_requests` |
| Frozen heads | `COUNT(*) active tb_budget_freeze_periods` |
| Threshold breaches | heads where utilization% ≥ warning_threshold |
Filters: FY, department, account head, office, demand, category. Drill-down: head-wise, office-wise.

---

## B8. Reports — 10 Budget reports (`/admin/reports`)

Each: params FY/date-range, department, office, status, account-head/category; export PDF/Excel/CSV;
row-level security by office; drill-down to source. Base query per report:
| # | Report | Base |
|---|---|---|
| 1 | Estimate register | tb_budget_estimates (lines) + head/office/FY joins |
| 2 | Allocation register | tb_budget_allocations |
| 3 | Distribution statement | tb_budget_distributions + parent allocation |
| 4 | Utilization report | tb_budget_balance_snapshots (allocation vs committed+expenditure) |
| 5 | Head-wise balance | tb_budget_balance_snapshots grouped by account_head |
| 6 | Office-wise availability | tb_budget_balance_snapshots grouped by office |
| 7 | Re-appropriation register | tb_budget_reappropriations |
| 8 | Surrender register | tb_budget_surrenders |
| 9 | Supplementary register | tb_budget_supplementary_requests |
| 10 | Freeze / period-close | tb_budget_freeze_periods |
Consider `cfg_db_views` for #4–6 (reusable ledger views).

---

## B9. Validations, document checklists, notifications

- **Validations** (`cfg_gen_validations`/`cfg_form_rules`): amount > 0; `proposed_estimate` within
  ceiling; re-appropriation `amount_proposed ≤ available_balance`; surrender `amount_surrendered ≤
  available_balance`; duplicate `number+FY+office`; date within open FY; justification mandatory
  when variance > configured %.
- **Doc checklist** (`cfg_doc_checklist`): supporting document mandatory at submit for Estimate,
  Supplementary, Surrender; sanction-of-competent-authority for Allocation.
- **Notifications** (`cfg_notification_events`/`rules`): submit→checker, return→maker,
  approve→originator, threshold-breach→budget officer.

---

## B10. Execution order (do in this sequence; verify each before next)

1. **B1 DDL** (masters, ledger log, batch columns) → verify tables exist.
2. **B2 Seed** (FY, dept, office, heads, object heads, fund sources, authority levels, periods,
   code-master groups, roles) → verify lookups return rows.
3. **B3 Doc series** for the 8 forms.
4. **B4 Register + generate** forms — **do Budget Estimate end-to-end first**, verify in UI, then
   Allocation, Distribution, then the 5 SINGLE forms.
5. **B5 Workflow** on the 6 transactional forms → verify maker→checker→approver→lock.
6. **B6 Availability engine** → verify snapshot updates + API + block-on-overspend.
7. **B7 Dashboard**, **B8 Reports**.
8. **B9 Validations, checklists, notifications.**
9. Regression: full cycle Estimate → Allocation → Distribution → (ledger) → re-appropriation blocked
   when over balance.

**Prove-it-early rule:** finish Estimate → Allocation → Distribution + the ledger (steps 4–6 for
those three) before building the remaining forms, so the header-lines + ledger design is validated
before you invest in the rest.

---

*Part B added 2026-07-21. Config values verified against `app/models/config_models.py` +
`app/generator/engine.py`. Confirm open decisions §13 (esp. §13.1 ledger formula, §13.2 BATCH_GRID
vs HEAD_LINES) before B6. Adjust seed column names to match `\d financial_years|departments|offices`.*

---

*Handoff refresh 2026-07-21 (both docs re-read against live `gfp_db`): added §0 (master strategy —
**4 primary masters** [financial_years, departments, offices, t_code], everything else = custom
master), §0.1 (head master DECIDED: `account_heads` custom master is canonical, labeled "Budget
Head"; core `budget_heads` dropped from use) and §0.2 (delta from docs: extra estimate/allotment/
re-appropriation fields + 9th "Budget Control Override Request" form). Verified current state:
`cfg_gen_tables`=0, `cfg_modules`=0,
`financial_years/departments/offices/budget_heads`=0 (all empty), `t_code`=28 (seeded), `roles`=6
(generic), custom masters present = `account_heads`, `program_categories`. **Net: the module is
still 100% unbuilt — nothing registered/generated yet.** Next session starts at B0→B1(#5,#5b,#6 only)→B2.*

---

*Control-rule alignment pass 2026-07-21 (verified `tb_budget_control_rules`/`_balance_snapshots`/
`_freeze_periods` column sets against UC-BGT-04): tables ARE aligned, engine is NOT built. Added
**§5.1** (5 gaps) and folded them into B1 + B6 — (1) `reserved_amount` column on the snapshot +
subtract it in the formula + reservation lifecycle (reserve@Submit → commit@Approve →
release@Return/Reject); (2) Override Request form promoted to **REQUIRED** (the release path for a
HARD_STOP); (3) `txn_type` added to the availability API + most-specific-wins rule resolution;
(4) `control_type=ABSOLUTE` branch; (5) `uq_snapshot_key` UNIQUE + `SELECT … FOR UPDATE`/`ON
CONFLICT` for concurrency. **No code/DDL executed — plan only, per user.** These are the changes to
apply to the `tb_` tables (as `main.py` migrations) when the build actually starts.*

---
---

# PART C — WHAT WAS ACTUALLY BUILT (implementation handoff, 2026-07-21)

> **Read this to get aligned with the running build.** Everything below was **built, applied to the
> local `gfp_db`, and verified** (esbuild JSX parse + backend import + DB scripts + engine unit
> tests). **NOT committed to git** (user instruction) and **NOT yet driven through the live browser
> UI**. The legacy `seed_budget` / `BUDGET_FORMS` in `seed_router.py` is the OLD abandoned approach —
> **superseded, do not run it.**

## C1. Source files CREATED (new — git-trackable, hand-written, NOT generated)
- **`backend/app/services/budget_ledger.py`** — the ledger engine. `apply_movement()` (snapshot
  upsert + ledger entry, `SELECT … FOR UPDATE`), `reserve()/commit_reserved()/release_reserved()`
  (reservation lifecycle §5.1#1), `get_snapshot()`, `compute_available()`, and
  `on_application_approved(db, form_code, record_id, user_id)` (maps an approved budget record →
  ledger movement; ALLOCATION/SUPPLEMENTARY/SURRENDER/REAPP_IN+OUT/DISTRIBUTION; estimate excluded
  as it's a proposal).
- **`backend/app/routers/budget_control_router.py`** — `GET /api/budget/availability`
  (`?fy&head&office&dept&txn_type&module&amount`) → `{available_balance, verdict OK|WARN|HARD_STOP,
  rule_id, override_allowed, …}`; `GET /api/budget/ledger`. Rule resolution = most-specific-wins;
  PERCENTAGE + ABSOLUTE; freeze check (keys on `is_active` only — freeze table has no status col).

## C2. Source files MODIFIED (git-trackable)
- **`backend/app/main.py`** — (a) budget migrations block in the `migrations` list: `reserved_amount`
  + `uq_snapshot_key` on `tb_budget_balance_snapshots`; drop snapshot `office_id`/`department_id`
  **FKs** (denormalized ledger key uses `0` = all/none); **redefine `available_balance`** GENERATED
  column to `opening + allocation + supplementary + reapp_in − reapp_out − surrender − committed −
  expenditure − reserved`; `tb_budget_ledger_entries`; batch cols (`parent_id/object_head_id/
  line_sequence`) on estimates + `parent_id/line_sequence` on allocations/distributions;
  `tb_budget_override_requests` table. (b) registers `budget_control_router`.
- **`backend/app/routers/application_router.py`** — in `perform_action` APPROVE: loops
  `app_form_records` → `budget_ledger.on_application_approved(...)` (best-effort). Added
  `_fire_budget_notif(db, app, event_code)` helper; called on submit → `budget.submitted`, and
  APPROVE/RETURN/REJECT → `budget.approved/returned/rejected` (only when `workflow_code='BUDGET_STD'`).
- **`backend/app/routers/seed_router.py`** — `_BUDGET_CUSTOM_MASTERS` extended with 7 new masters
  (object_heads, fund_sources, authority_levels, periods, release_types, reasons, override_types);
  custom-master column type map gained `DECIMAL/DATE/BOOLEAN`.
- **`BUDGET_MODULE_BUILD_PLAN.md`** — §0/§0.1/§0.2/§5.1 + this Part C.

## C3. Schema migrations APPLIED to `gfp_db` (all also in `main.py`, idempotent)
`reserved_amount`, `uq_snapshot_key`, dropped snapshot office/dept FKs, regenerated
`available_balance` (incl. reserved), `tb_budget_ledger_entries` (+`ix_ledger_key`), batch columns,
`tb_budget_override_requests`, and **6 CHECK constraints** `ck_bgt_{est,alc,dst,reapp,surr,supp}_amt`
= `<amount> IS NULL OR <amount> > 0` (validation enforcement; NULL-tolerant for head rows).

## C4. Config + data SEEDED in `gfp_db` (applied via scratchpad scripts — see C7)
- **Module** `BUDGET`.
- **Primary masters:** `financial_years` (2024-25/25-26/26-27, current=26-27), `departments` (FIN/
  PWD/HLTH/EDU), `offices` (FIN-DIR → FIN-DTA → FIN-DDO-A1/A2 hierarchy), `t_code` (pre-existing, 28).
- **Custom masters + rows:** `account_heads`→`master_account_heads` (COA tree D01→…→detailed,
  **labeled "Budget Head"** on forms), object_heads(7), program_categories(3), fund_sources(4),
  authority_levels(4 slabs), periods(4 quarters), release_types(4), reasons(4), override_types(3).
- **Code-master groups:** 1=head_type; 11=estimate_type; 12=urgency; 13=freeze_type;
  14=control_type; 15=control_level; 16=priority; 17=recurring; 18=txn_status.
- **Roles:** 15 spec §7 roles (`role_*`) seeded (21 total with the 6 pre-existing).
- **9 forms** in `cfg_gen_tables`+`cfg_gen_columns`, ALL `is_generated=True`, `source_type=TABLE`
  bound to their `tb_budget_*`:
  `budget_estimate` (**BATCH_GRID**, batch_config head/line, matrix account_head×object_head),
  `budget_allocation`, `budget_distribution`, `budget_reappropriation`, `budget_surrender`,
  `budget_supplementary`, `budget_control_rule`, `budget_freeze`, `budget_override` (all SINGLE).
  **DECISION taken:** Allocation/Distribution built as **SINGLE** (matches FRS spec form catalogue),
  not BATCH_GRID — Estimate is the sole BATCH_GRID (the 500+-head showcase). Switchable later via
  Form Designer edit-mode config.
- **Doc series (8):** BE/AL/DS/RA/SR/SP/FZ/OVR, FINANCIAL_YEAR reset, `YY-YY`, e.g. `BE/26-27/00001`.
- **Workflow `BUDGET_STD`:** stages MAKER→CHECKER→APPROVER, 8 transitions
  (SUBMIT/VERIFY/APPROVE/RETURN/REJECT/CANCEL), `cfg_stage_role` MAKER→`role_DDO_MAKER`,
  CHECKER→`role_ACCOUNTS_OFFICER`, APPROVER→`role_BUDGET_OFFICER`; assigned to the 6 transactional
  forms (`cfg_gen_tables.workflow_code`).
- **Budget Control Dashboard** (`cfg_dashboards`): 9 widgets (8 stat_cards + 1 head-wise table),
  roles BUDGET_OFFICER/TREASURY_ADMIN/SUPER_ADMIN.
- **10 reports** (`cfg_reports`, `BGT_R01..R10`, query_type SQL).
- **5 doc checklists** (`cfg_doc_checklist`, `BGT_*` at MAKER stage).
- **Notifications:** 4 events + 4 rules (`budget.submitted/approved/returned/rejected`).
- **Org + users:** entity **EGOV** (id 2, tenant VG), 1 branch **HO** (id 1). Users below (office
  FIN-DDO-A1), **all password `123456`**: `budget.maker`(DDO Maker), `budget.checker`(Accounts
  Officer), `budget.officer`(Budget Officer), `audit.user`(Audit); `admin` password also reset to
  `123456`.

## C5. Verified (how)
Backend `import app.main` OK; all 11 generated budget JSX pages esbuild-parse OK; engine unit test
(allocate→available, reserve→available drops, commit→reserved→committed, PERCENTAGE rule
WARN@75%/HARD_STOP@95%); CHECK constraint blocks negative amount; `fire_event('budget.submitted')`
writes a `notif_outbox` row to the Accounts Officer; password `123456` validates.

## C6. NOT done / caveats (for the next session)
1. **Not committed to git.** Reusable artifacts ready: `budget_ledger.py`, `budget_control_router.py`,
   `main.py`, `application_router.py`, `seed_router.py`.
2. **Not driven through the live browser** — no real create→submit→approve cycle in the UI; the
   doc-series stamp on save and the APPROVE→ledger hook are proven only via direct calls.
3. **Reproducibility gap:** the form registration + workflow + dashboard/reports/notifications/users
   were applied by **scratchpad scripts (C7), not a repo seed endpoint.** On a fresh DB the `main.py`
   migrations create schema, but the config/data must be re-applied. **TODO: fold C7 into a
   `POST /admin/seed/budget-module` endpoint** for one-click reproducibility (mirror the existing
   `_ensure_budget_custom_masters` pattern).
4. **Validation `rule_type` engine** (`cfg_gen_validations`) was NOT used — its enforcement path
   isn't wired through the generator; enforcement is via **DB CHECK constraints** instead.
5. `admin` user has NULL entity/branch (pre-existing superuser) — intentional.

## C7. Build scripts (the exact logic applied; re-run in this order on a fresh DB after `main.py` migrations)
Location: **`backend/scripts/budget_seed/`** (copied into the repo for handoff). Order: **(1)**
`seed_budget_phase0.py` (masters + roles + custom
masters + code-master) → **(2)** `register_budget_estimate.py` (Estimate BATCH_GRID + doc series +
generate) → **(3)** `register_budget_rest.py` (8 forms + series + generate) → **(4)**
`seed_budget_workflow.py` (BUDGET_STD) → **(5)** `seed_budget_dash_reports.py` (dashboard + 10
reports) → **(6)** `seed_budget_final.py` (CHECK constraints + notification events/rules + entity/
branch/users). Each is idempotent. Run with
`PYTHONIOENCODING=utf-8 PYTHONPATH=/d/claude/gfp/backend venv/Scripts/python.exe <script>`.
**These scripts are the source of truth for C3–C4 and should be codified into the seed endpoint (C6#3).**

## C8. Key runtime facts
- Availability API: `GET /api/budget/availability?fy=&head=&office=&txn_type=&amount=` → verdict.
- Ledger keys on `(financial_year_id, account_head_id, office_id, department_id)` with `0` for
  not-applicable office/dept; `available_balance` is DB-GENERATED (never write it from code).
- Login (all): `123456`. Maker→Checker→Approver = budget.maker → budget.checker → budget.officer.
- Run: backend `uvicorn app.main:app --port 8000`; frontend `npm run dev` (:5174).

## C9. FIX APPLIED — `status` column mismatch (2026-07-21, not committed)
**Problem:** the generated routers/models reference a `status` column (list stats
`COUNT(*) FILTER (WHERE … status …)`, `M.status` filter, workflow transitions on `record.status`),
and the BATCH_GRID Estimate router also uses `M.parent_id` — but the `tb_budget_*` tables shipped
with `submission_status`/`approval_status` (no `status`), and the generator (a) only emits model
`status` when the physical column exists (`grp.has_status`) and (b) never emitted `parent_id` for
TABLE-source batch models. Net effect: **every budget list page + the Estimate batch view would 500
at runtime.** (This was the root cause behind C6#2.)
**Fix (3 parts):**
1. **DB:** added `status VARCHAR(30) DEFAULT 'DRAFT'` to all 9 `tb_budget_*` tables (backfilled from
   `submission_status`/`approval_status`). Also folded these ALTERs into the `main.py` migrations
   block (durable + reproducible on a fresh DB).
2. **Generator (2 edits):** `engine.py` now sets `has_parent_id` on each source-table group;
   `templates/model.py.j2` emits `parent_id` for TABLE-source groups when present (symmetric with
   the existing `has_status` → `status` logic).
3. **Regenerated** all 9 budget forms.
**Verified:** all 9 models now declare `status` (Estimate + Allocation/Distribution also `parent_id`);
`import app.main` OK; the previously-broken Estimate list query (`M.parent_id.is_(None)` + status
stats + `M.status` filter) now runs; all 18 budget JSX base pages esbuild-parse. **Still not run
through the live browser end-to-end and not committed.**

## C10. FORM ACCESS (RBAC) ASSIGNED — `role_permissions` (2026-07-21, not committed)
**Problem:** `role_permissions` was **empty (0 rows)** — no form access granted to any role, so
non-superusers couldn't use the budget forms. **Fix:** seeded **67 per-form rows** (module_code=
`BUDGET`, `form_code`=each form's table_code) across the 9 forms per the §B2.1 matrix:

| Role | Forms | view | create | edit | delete | approve | export |
|---|---|---|---|---|---|---|---|
| role_SUPER_ADMIN | all 9 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| role_DEPT_ADMIN | all 9 | ✓ | ✓ | ✓ | | | ✓ |
| role_BUDGET_OFFICER | all 9 | ✓ | ✓ | ✓ | | ✓ | ✓ |
| role_TREASURY_ADMIN | all 9 | ✓ | | | | ✓ **(budget_freeze only)** | ✓ |
| role_DDO_MAKER | 6 txn + override | ✓ | ✓ | ✓ | | | ✓ |
| role_ACCOUNTS_OFFICER | 6 txn | ✓ | | ✓ | | ✓ (verify) | ✓ |
| role_AUDIT_USER | all 9 | ✓ | | | | | ✓ |
| role_REPORT_VIEWER | all 9 | ✓ | | | | | ✓ |

(6 txn = estimate/allocation/distribution/reappropriation/surrender/supplementary; +3 config =
control_rule/freeze/override.) Fine-grained stage routing is still governed by `cfg_stage_role`
(MAKER→DDO_MAKER, CHECKER→ACCOUNTS_OFFICER, APPROVER→BUDGET_OFFICER); `can_approve` here is the
coarse gate. `admin` is a superuser and bypasses this. **Reproducibility:** applied directly to
`gfp_db`; should be folded into the budget seed (C6#3) alongside the rest of the config.

## C11. Live cycle run + create-blocker fixes + allocation↔estimate link (2026-07-21, not committed)
**End-to-end cycle VERIFIED in the browser (sidebar-driven):** budget.maker created a Budget
Estimate batch (`BE/26-27/00001`, doc-series auto-stamped) + a line → **Submit** (DRAFT→SUBMITTED)
→ budget.checker **Forward to Approver** (→VERIFIED) → budget.officer **Approve** (→APPROVED).
Confirms the status-column fix, RBAC, sidebar visibility, BATCH_GRID head+line, and filter dropdowns.

**Create-blocker fixes (DB + `main.py` migrations):**
- Doc-series number is stamped **after** insert, but the `*_number` columns were NOT NULL → dropped
  NOT NULL on all 8 series-target columns.
- BATCH_GRID **head** rows can't fill line-only NOT NULL cols → made `account_head_id`,
  `proposed_estimate` nullable on `tb_budget_estimates`.

**Allocation ← only APPROVED estimates:** added `budget_estimate_id` to `tb_budget_allocations` +
a **FORM-ref column "Approved Estimate"** (`ref_type=FORM, ref_target=budget_estimate,
ref_filter=APPROVED, display=estimate_number`, required). The generated `/forms/<f>/lookup`
endpoint defaults `status='APPROVED'`, so the picker lists **only approved estimates** — verified:
lookup returns only `BE/26-27/00001` (the DRAFT line is excluded). Regenerated `budget_allocation`.

**⚠️ STILL OPEN (sidebar-flow gap — needs decision):** the budget **ledger update on approval**
and **notifications** were wired only into `application_router.perform_action` (inbox flow). The
sidebar path uses the generated router's `workflow_action` endpoint, which does **not** call
`budget_ledger.on_application_approved`, does **not** set `is_locked`, and only fires `fire_event`
when the transition has a `hook_event_code` (all BUDGET_STD transitions have it NULL → no notif).
Estimate is ledger-excluded (proposal) so this test didn't expose it, but **Allocation/Distribution/
Supplementary/Surrender/Reappropriation approvals will NOT move `tb_budget_balance_snapshots`** until
this is wired. Fix path (no generated-file edits): set `hook_event_code` on BUDGET_STD transitions
(notifications) + add an event-bus/`after_status_change` subscriber that calls the ledger + sets
`is_locked` when `to_status=APPROVED`.

## C12. Ledger + lock + notifications wired into the SIDEBAR flow (2026-07-21, not committed)
Resolves the §C11 open gap. Because budget is sidebar-driven, approvals go through the generated
router's `workflow_action` endpoint (not `application_router.perform_action`), so the ledger/lock/
notif hooks never fired. Fixed by:
1. **Template** (`router.py.j2`): `workflow_action` now also calls
   `run_hooks(table_code, "after_status_change", db, record)` (mirrors after_create/after_update).
2. **Hook** (`app/hooks/budget_ledger_hook.py`, registered via `app/hooks/__init__.py`): on any budget
   form reaching `status='APPROVED'`, it (a) sets `is_locked=TRUE` via SQL on the record's own table
   (is_locked isn't exposed on the generated model), and (b) calls `budget_ledger.on_application_approved`
   (posts ALLOCATION/SUPPLEMENTARY/SURRENDER/REAPP_IN+OUT/DISTRIBUTION to the snapshot + ledger log;
   estimate excluded as a proposal). Best-effort — never breaks the approval.
3. **Regenerated** all 9 budget forms so their routers carry the `run_hooks` call.
4. **Notifications**: set `hook_event_code` on BUDGET_STD transitions
   (SUBMIT→budget.submitted, APPROVE→budget.approved, RETURN→budget.returned, REJECT→budget.rejected)
   → the generated `fire_event(...)` now drives the existing notif rules → notif_outbox.

**Verified** (scripted approve of a test Allocation, then cleaned up): `is_locked` flips TRUE; the
snapshot upserts (`total_allocation=200000, available_balance=200000`); one ledger entry
(`ALLOCATION +200000, balance_after=200000`). Backend imports; 6 `after_status_change` budget hooks
registered; generated routers contain the call.

**⚠️ NEW finding — NOT NULL vs optional-field mismatches block CREATE (needs fix):** several budget
`tb_` columns are NOT NULL while the generated form marks the field optional (and the model sends
NULL), so record creation 500s. Confirmed on `tb_budget_allocations`: `source_authority` (NOT NULL,
no default) and `freeze_flag` (model sends NULL though DB default is false). This is the same class
as the earlier estimate_number/loantenuremonths fixes. Recommended: sweep every budget `tb_` table
for NOT NULL columns whose form field is optional → make the column nullable (or the field required),
matching form ↔ column. Not yet applied.

## C13. NOT-NULL-vs-optional sweep — FIXED (2026-07-21, not committed)
Resolves the §C12 warning. Swept all 9 budget `tb_` tables for columns that are `NOT NULL` with **no
default** but whose form field is **optional** (or system-populated) — these blocked record create.
Found & fixed (DROP NOT NULL; also folded into `main.py` migrations for a fresh DB):
- `tb_budget_allocations`: `source_authority`, `receiving_department_id`
- `tb_budget_reappropriations`: `available_balance`   (fetched from ledger, not user-entered)
- `tb_budget_surrenders`: `available_balance`
- `tb_budget_freeze_periods`: `period_start`, `period_end`
(estimate/distribution/supplementary/control_rule/override had none — earlier fixes covered estimate.)
**Verified:** re-run sweep → **0 remaining blockers**; a minimal Allocation insert (required fields
only, omitting the now-optional columns) succeeds; `import app.main` OK. Create now works for every
budget form.
