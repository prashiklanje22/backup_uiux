# Bill, Voucher & Expenditure Module — Build Plan & Handoff

> **Status:** PLANNING (not started). Source spec: `bill_voucher_module_schema.txt`
> (derived from `bill_voucher_entry_form.html`). Target platform: **GFP** (`D:\claude\gfp`),
> DB `gfp_db` (local, `.env`). Written 2026-07-23.
>
> **This module completes the budget expenditure lifecycle already built:**
> **Allocation → Commitment (Sanction) → EXPENDITURE (Bill/Voucher) → Reversal.**
> It is the third module after Budget and Sanction and reuses their engine wholesale.
>
> **Golden rule (inherited):** the spec's SQL is a *reference design* (standalone, UUID PKs,
> PG enums). **Do NOT run it as-is.** GFP uses integer-PK `tb_` tables + audit columns
> (`tenant_id, entity_id, branch_id, created_by, updated_by, created_at, updated_at, status`),
> configured forms, workflow-driven varchar `status`, and Code-Master lists instead of PG enums.

---

## ⚑ SCOPE REVISION (2026-07-23) — AUTHORITATIVE, overrides everything below

This build is **BILL ONLY**. Two changes to the whole document; where any later section
(Parts A–D) conflicts with this box, **this box wins**:

1. **No custom "master tables" for the dropdown lists.** Bill Type, Claimant Type, Document Type,
   Deduction Type (basis, mode, sign status, verify status, voucher/reversal statuses) are all
   **Code-Master groups**, not `master_*` tables. Do **not** create `bill_types` / `claimant_types` /
   `document_types` / `deduction_types` / `deduction_rules` / `posting_rules` masters.
   **Still reused (already exist):** `master_item_master`, `master_uom`, `master_account_heads`
   (Budget Head + recipient/payable heads), `master_periods`, `master_reasons`.
2. **Vouchers & reversal are OUT OF SCOPE for now** — build **only the Bill**. Ignore all
   `tb_voucher*` tables, the Voucher/Reversal forms, `VOUCHER_STD`/`REVERSAL_STD` workflows,
   the `V-`/`RVR-` doc series, voucher generation hook, and voucher_history. (The budget
   **EXPENDITURE** posting, if wired at all, moves to **Bill approval**; otherwise deferred with vouchers.)
3. **In scope = 4 tables:** `tb_bill`, `tb_bill_line`, `tb_bill_line_deduction`, `tb_bill_document`
   (documents via a tab, storage reusing `doc_uploads`). One workflow: `BILL_STD`. One series: `B-`.

**Template verdict for the shared prototype (`bill_voucher_entry_form.html`):**
the header + line-items half generates on **HEAD_LINES today**, but the **per-line "Deduction & Tax"
nested sub-table modal (D1)** and the **"Supporting Documents" second tab with an inline grid (D2)**
are **NOT producible by the current template** — they are the two engine enhancements this build needs
(see Part D, revised). The images are a **design mockup**, not generated output.

---

## 0. MASTER STRATEGY (inherited from Budget/Sanction §0 — LOCKED)

Only these are **primary/core** masters (dedicated tables): `financial_years`, `departments`,
`offices`, `t_code`, and the **Budget Head** = `account_heads` custom master
(`master_account_heads`, labeled "Budget Head"). **Everything else is a CUSTOM MASTER** (Master Hub).

Small enums (bill status, deduction basis/mode, doc sign/verify status, voucher posting status,
reversal record status) → **Code-Master groups**, NOT PostgreSQL enums. Searchable dropdowns
everywhere (platform rule — `SearchableSelect`/`SearchableDropdown`).

---

## 1. Current state (verified against `gfp_db`, 2026-07-23)

- **Modules present:** `BUDGET`, `SANCTION`. Bill/Voucher: **none**.
- **`tb_bill*` / `tb_voucher*` tables: 0.** No bill/voucher forms in `cfg_gen_tables`.
- **Bill/Voucher custom masters: 0.** No BILL rows in `t_code`. `cfg_modules`: BUDGET, SANCTION only.
- **Existing generated forms (15):** 9 BUDGET + 6 SANCTION (all SINGLE except 3 BATCH_GRID budget forms).
- **Existing custom masters (16):** incl. `account_heads`, `item_master`, `uom`, `object_heads`,
  `major_heads`, `minor_heads`, `reasons`, `periods` — several reusable here.
- **Doc-series infra:** `doc_series` + `doc_series_counter` tables present (per-form numbering works).
- **Workflows (3):** `GLOBAL`, `BUDGET_STD`, `SANCTION_STD` (Maker→Checker→Approver). No BILL workflow yet.

---

## 2. REUSE — everything below EXISTS and works; do NOT rebuild

| Capability | Where | Bill/Voucher use |
|---|---|---|
| Generated-form engine (SINGLE / HEAD_LINES / BATCH_GRID, `source_type=TABLE`) | `app/generator/*` | Bill = HEAD_LINES; Voucher/Reversal = SINGLE |
| **Budget Availability API** `GET /api/budget/availability?fy&head&office&txn_type&amount` → `{available_balance, verdict, override_allowed…}` | `budget_control_router.py` (`availability_verdict()`) | **Bill is its third consumer** — availability gate on bill submit |
| **Budget ledger** with `COMMITMENT` **and `EXPENDITURE`** txn_types | `app/services/budget_ledger.py` | Bill/Voucher approval posts **EXPENDITURE** (relieves the sanction's COMMITMENT) |
| Cross-module approval hook (`_budget_precheck`, `_FORM_MOVEMENTS`, `on_application_approved`) | `application_router.py` + `budget_ledger.py` | add `bill` consumer + movement, exactly like `sanction_order` |
| Doc series (per-form prefix, PG-sequence per period) | `doc_series` / `apply_record_number` | `B-`, `V-`, `RVR-` |
| Workflow engine (`cfg_workflows` / stages / transitions / stage-role / workflow-forms) | — | new `BILL_STD`, `VOUCHER_STD`, `REVERSAL_STD` |
| Notifications (`cfg_notification_events` + rules + `fire_event`) | `event_bus.py` | submit/verify/approve/return/voucher-posted/reversed |
| Custom-master FK **searchable** dropdowns + "save id + code" convention | `CustomMasterPage.jsx`, `FieldRenderer.jsx` | all masters below |
| Per-record **document upload + checklist** (`cfg_doc_checklist`, pendingDocs/docStatus) | form engine | supporting-documents collection (see §11) |
| CHECK-constraint validations, dashboards (`cfg_dashboards`), reports (`cfg_reports`) | — | §12–§13 |
| Config-driven **line sourcing** (`batch_config.line_source` + seed endpoint) | — | optional: pull bill lines from a PO/sanction |
| **HEAD_LINES line fixes just shipped** (read-only, `code_snippet` computed cols, `col_span` width, default values) | `form_head_lines.jsx.j2` | bill lines use computed `taxable = qty*rate`, read-only roll-ups, default unit |

---

## 3. MASTERS — all dropdown lists are CODE-MASTER (per Scope Revision §1)

**No new `master_*` tables.** These become **Code-Master groups** (add options by inserting rows):

| Code-Master group | Options |
|---|---|
| `bill_type` | Salary, Contingent, Contractor, Grant-in-Aid, Medical Reimbursement |
| `claimant_type` | Employee, Vendor/Contractor, Beneficiary, Institution |
| `document_type` | Invoice, Work Completion Certificate, Purchase Order, Delivery Challan, Agreement/Contract, Other |
| `deduction_type` | Income Tax (TDS), GST TDS, Professional Tax, GPF/CPF, Recovery of Advance, Penalty |
| `deduction_basis` | % of Taxable, Fixed |
| `deduction_mode` | Auto, Manual |
| `doc_sign_status` | Pending, Signed, Rejected |
| `doc_verify_status` | Not Verified, Verified, Rejected |
| `bill_status` | (workflow-driven) DRAFT, PENDING_VERIFICATION, PENDING_APPROVAL, RETURNED, APPROVED |

**REUSE (already exist — do NOT recreate):**
- **Item** → `master_item_master` (line `item_id`). **Unit** → `master_uom`.
- **Budget Head + recipient/payable heads ("8443 Bills Payable")** → `master_account_heads`.
- **Claimant reference** → typed text field + `claimant_type` code-master (v1).

> Deduction auto-calc rule master (`deduction_rules`) and posting rules are **dropped** with the
> voucher scope; v1 captures deduction amount per row (Auto% or Manual) without a rule engine.

---

## 4. TABLES to create (`tb_` — integer PK + standard audit columns)

> None exist. Create via DB Designer or a `seed-bill-db-tables` endpoint (mirror `_SANCTION_DB_TABLES`).
> FK to `financial_years`, `departments`, `offices`, `master_account_heads`, `tb_sanction_order`,
> `master_item_master`, `users`, and to each other.

| # | Table | Role | Key columns (beyond audit) |
|---|---|---|---|
| 1 | **`tb_bill`** | Bill header (HEAD) | `bill_number`, `bill_type_id`, `claimant_type_id`, `claimant_reference`, `invoice_number`, `invoice_date`, `sanction_order_id`→`tb_sanction_order`, `account_head_id`→`master_account_heads` (auto-filled from sanction), `financial_year_id`, `office_id`, `department_id`, `budget_availability` (read-only, live from API), `due_date`, `narration`, `gross_amount`, `deduction_total`, `net_amount`, `return_reason`, `return_stage`, workflow audit cols, `status` |
| 2 | **`tb_bill_line`** | Bill line items (LINES of `tb_bill`) | `bill_id`→`tb_bill`, `line_no`, `item_id`→`master_item_master`, `item_description`, `qty`, `unit`/`uom_id`, `rate`, `taxable_amount` (=qty*rate, **computed col_snippet + read-only**), `deduction_total`, `net_payable` |
| 3 | **`tb_bill_line_deduction`** | Per-line deductions/taxes (SUB-detail) | `bill_line_id`→`tb_bill_line`, `deduction_type_id`, `basis`, `percentage`, `amount`, `recipient_account_head_id`, `tax_id` (TAN/GSTIN), `mode` (Auto/Manual), `remittance_due_date` |
| 4 | **`tb_bill_document`** | Supporting documents (2nd child) | `bill_id`→`tb_bill`, `document_type_id`, `document_number`, `issue_date`, `issuing_party`, `file_name`, `file_path`, `sign_status`, `verify_status` (checker), `reviewer_remarks` |
| ~~5–7~~ | **`tb_voucher` / `tb_voucher_history` / `tb_voucher_reversal`** | **OUT OF SCOPE (Scope Revision §2)** | deferred with the Voucher module — not built now |

> Dropdown columns above (`bill_type_id`, `claimant_type_id`, `document_type_id`, `deduction_type_id`,
> `basis`, `mode`, `sign_status`, `verify_status`) store the **Code-Master code**, not an FK to a `master_*` table.

**Do NOT create** a `bill_workflow_log` table — the platform's **workflow/application history**
already logs every stage transition + return-with-objection. Reuse it.

---

## 5. FORMS to register (`cfg_gen_tables`, `source_type='TABLE'`, `is_transaction=True`)

| # | Form | Table | Form type | Prefix | Key refs / behaviour |
|---|---|---|---|---|---|
| 1 | **Bill Registration** | `tb_bill` (+ `tb_bill_line`) | **HEAD_LINES** | `B` | sanction_order_id → **FORM ref** `tb_sanction_order` (filtered by FY+dept); on select auto-fill `account_head_id` + fetch `budget_availability` from API; lines: `item_id`→item master, computed `taxable=qty*rate` (read-only), default unit=Nos |
| 2 | **Deduction & Tax** (per line) | `tb_bill_line_deduction` | line sub-grid / modal | — | see §11 D1. `basis`/`mode` drive auto vs manual amount |
| 3 | **Supporting Documents** | `tb_bill_document` | 2nd child / linked sub-form | — | see §11 D2. Checker sets `verify_status` per doc |
| ~~4–5~~ | **Voucher / Voucher Reversal** | — | **OUT OF SCOPE** | deferred (Scope Revision §2) |

Masters (4 above) render via **CustomMasterPage** CRUD — not generated forms.
Per-form sections: **Bill Registration** / **Supporting Documents** / **Deductions** (spec tabs);
Voucher: **Voucher Details** / **Accounting Heads** / **Amounts**.

---

## 6. CORE INTEGRATION — Budget lifecycle (the whole point)

This module closes the chain Budget and Sanction opened:

```
Budget Allocation ──▶ Sanction Order ──▶ Bill / Voucher ──▶ (Reversal)
   ALLOCATION          COMMITMENT           EXPENDITURE        unwind
 (available set)   (available→committed) (committed→expended) (restore)
```

**6a. Availability gate on Bill submit (like Sanction §4):**
1. On sanction-order select, call `GET /api/budget/availability?fy&head=<account_head_id>&office&txn_type=<BILL t_code>&amount=<net_amount>`.
2. Populate read-only `budget_availability` from `available_balance`.
3. `HARD_STOP` → **block submit** (D4 locked = hard-block); if `override_allowed`, offer the existing Budget Override Request. `WARN` recorded.
4. Wire via the same pre-transition point Sanction uses (`application_router` submit action / `_budget_precheck`). Add `tb_bill` to `_BUDGET_CONSUMERS`.

**6b. Ledger effect — Bill/Voucher = EXPENDITURE:**
On **voucher approval (posting)**, post **`EXPENDITURE`** to `budget_ledger` for `(fy, account_head, office)`
= voucher net → moves **committed → expended** (relieve the linked sanction's COMMITMENT by the bill amount,
add EXPENDITURE). On **reversal approval**, unwind: restore committed / reduce expenditure.
Add a `_FORM_MOVEMENTS` entry `voucher → EXPENDITURE` and a reversal branch in `on_application_approved`
(mirror the sanction COMMITMENT + sanction_cancellation release pattern already in `budget_ledger.py`).

> **Snapshot keying MUST match Budget/Sanction** `(financial_year_id, account_head_id, office_id[, department_id])`,
> or the commitment→expenditure reconciliation breaks (same gotcha flagged in Sanction §B5 GAP 3).

---

## 7. Voucher auto-generation + posting (§7 of spec)

- **Trigger:** Bill reaches `APPROVED` → post-approval hook creates `tb_voucher`
  (`debit_head_id` = bill's account head; `credit_head_id` = "8443 Bills Payable" head from `master_account_heads`;
  amounts copied from bill roll-ups; `voucher_number` via `V-` series; `posting_status='Pending Approval'`; `is_current=TRUE`).
- **Voucher Approval** (`VOUCHER_STD`, 1 human step): approver posts → `posting_status='Posted'`,
  bill status `VOUCHER_APPROVED` (locked); **fires the EXPENDITURE ledger movement (§6b).**
- Enforce **one current voucher per bill** (partial unique index `where is_current=TRUE`).
- Pattern precedent: Sanction Order generation hook (§B2 of Sanction plan). Net-new service code — small.

---

## 8. Reversal sub-workflow (§9 of spec)

- Independent **maker-checker** on `tb_voucher_reversal` (`REVERSAL_STD`: Initiate → Approve/Reject).
- On **approve**: snapshot current voucher → `tb_voucher_history` (`posting_status_at_supersession='Reversed'`,
  `superseded_by_reversal_id`), set voucher `is_current=FALSE`/`Reversed`, reopen bill (`REVERSED`) for correction,
  and **unwind the ledger** (§6b).
- On **reject**: no accounting effect; record closed.

---

## 9. Workflows (reuse engine; register in `cfg_workflow_forms`)

| Workflow | Stages | On forms |
|---|---|---|
| **`BILL_STD`** | `DRAFT → PENDING_VERIFICATION (Maker submit) → PENDING_APPROVAL (Checker verify) → APPROVED (Approver)`; `RETURNED` at either stage (return-with-objection captures `return_stage`) | Bill Registration |
| **`VOUCHER_STD`** | `VOUCHER_PENDING_APPROVAL → VOUCHER_APPROVED (posted)` | Voucher |
| **`REVERSAL_STD`** | `Pending Approval → Approved / Rejected` | Voucher Reversal |

Roles (seed alongside existing): `role_BILL_MAKER` (DDO/Data Entry), `role_BILL_CHECKER`
(Accounts Officer), `role_BILL_APPROVER` (Competent Authority), `role_VOUCHER_APPROVER`.
Reuse existing `role_ACCOUNTS_OFFICER` where it maps. The 5-step UI stepper = BILL_STD (3) + voucher gen (auto) + VOUCHER_STD (1).

---

## 10. Doc series (reuse `doc_series`)

| Series | Prefix | Example | Form |
|---|---|---|---|
| Bill | `B` | `B-2026-00001` | tb_bill (head-level) |
| Voucher | `V` | `V-2026-00001` | tb_voucher (on generation) |
| Reversal | `RVR` | `RVR-2026-00001` | tb_voucher_reversal |

Numbering applied head-only (lines inherit), honoring `doc_series_id` on `cfg_gen_tables` (existing behaviour).

---

## 11. The two engine gaps + LOCKED decisions

**D1 — Per-line deductions (detail-within-detail).** HEAD_LINES = 1 head + 1 line collection;
a deduction grid *inside each line* is a 3rd nesting level the engine lacks today.
- **LOCKED (v1): a "Deduction & Tax" sub-grid inside the line modal**, persisted to `tb_bill_line_deduction`
  keyed by `bill_line_id`. This is a **reusable engine enhancement** (nested sub-detail for HEAD_LINES).
  On save, recompute line `deduction_total`/`net_payable` and roll up to the bill.
- Alternatives considered: JSONB array on the line (non-relational); bill-level deductions grid (loses per-line attribution). Rejected for v1.

**D2 — Supporting documents (2nd child collection).** HEAD_LINES supports one child.
- **LOCKED (v1): a separate "Bill Documents" grid linked by `bill_id`** (own tab / linked sub-form),
  reusing the platform's **document upload + `cfg_doc_checklist`**; Checker sets `verify_status` per row.
  Avoids extending the engine for multiple children now.
- Alternative: extend HEAD_LINES for N child collections (bigger engine change) — deferred.

**D3 — Claimant reference.** **LOCKED (v1): typed text `claimant_reference` + `claimant_type_id`.**
v2 = polymorphic master resolution (Employee/Vendor/Beneficiary/Institution) via conditional LOV.

**D4 — Budget gate. LOCKED: HARD-BLOCK on `HARD_STOP`** (same as Sanction), with override path.

> These four are set to recommended defaults so the build can start; revisit D1/D2 if a heavier
> engine investment is preferred.

---

## 12. Dashboards & Reports

- **Bill Dashboard** (roles: Accounts Officer / Competent Authority): bills pending verification,
  pending approval, approved-not-vouchered, vouchers pending posting, reversals pending, expenditure MTD.
- **Reports (`cfg_reports`):** Bill Register (mirrors `vw_bill_register`), Pending-Actions worklist
  (mirrors `vw_bill_pending_actions` — Verification/Approval/Voucher/Reversal queues), Voucher Register,
  Reversal Register, Deduction/TDS remittance register, **Expenditure-vs-Budget** (ties to budget ledger).
- The spec's two **views → reports/worklist**, not DB views.

---

## 13. Validations, checklists, notifications

- **Validations (CHECK + rules):** `qty>=0`, `rate>=0`, `net = gross - deductions` (bill & voucher),
  `reversal_amount>0`, net ≤ available (via API), one current voucher/bill, dates in open FY,
  reversal only against a **Posted** voucher.
- **Doc checklist (`cfg_doc_checklist`):** per bill_type — e.g. Invoice + Work Completion Certificate
  for Contractor bills; sanction reference mandatory.
- **Notifications (`fire_event`):** `bill.submitted`→checker, `bill.returned`→maker, `bill.approved`→originator,
  `voucher.generated`→voucher approver, `voucher.posted`→originator/DDO, `reversal.initiated`→checker,
  `reversal.approved/rejected`→maker. (Mind Decimal→float in metadata — the `_json_safe` fix from Budget.)

---

## 14. RECOMMENDED BUILD SEQUENCE (phased — mirror Budget/Sanction)

1. **Phase 0 — Schema + masters:** create the 7 `tb_` tables (DB Designer or `seed-bill-db-tables`);
   4 custom masters + seed rows; add `default_basis` to `deduction_types`; code-master groups;
   BILL T-Codes; add `BILL` to `cfg_modules`; 3 doc series; 3 workflows + roles.
2. **Phase 1 — Bill Registration (HEAD_LINES) end-to-end first:** header + lines with computed
   `taxable=qty*rate`, sanction FORM-ref auto-fill, read-only live `budget_availability`, doc series, sections.
3. **Phase 2 — Deductions sub-grid (D1) + Documents grid (D2)** + roll-up recomputation.
4. **Phase 3 — Workflow `BILL_STD`** on the bill; availability HARD-BLOCK on submit (+ override).
5. **Phase 4 — Voucher auto-gen hook + `VOUCHER_STD` posting + EXPENDITURE ledger movement**
   (relieve sanction COMMITMENT). **Prove the Budget↔Sanction↔Bill contract here before Phase 5.**
6. **Phase 5 — Reversal form + `REVERSAL_STD` + voucher_history + ledger unwind.**
7. **Phase 6 — Dashboard + reports.**
8. **Phase 7 — Validations, checklists, notifications.**

**Prove-it-early:** Bill → availability check → Approve → Voucher generated → Voucher posted →
**EXPENDITURE reconciles against the sanction's COMMITMENT** before building deductions depth / reversal.

---

## 15. Spec-table → GFP alignment (quick map)

| Spec schema object | GFP disposition |
|---|---|
| `users`, `account_heads`, `sanction_orders` (stubs) | REUSE `users`, `master_account_heads`, `tb_sanction_order` |
| `item_master` | REUSE `master_item_master` (+ `master_uom`) |
| `bill_type/claimant_type/document_type/deduction_type_master` | 4 NEW custom masters (§3) |
| `bills / bill_line_items / bill_line_deductions / bill_supporting_documents` | 4 NEW `tb_` (§4) |
| `vouchers / voucher_history / voucher_reversals` | 3 NEW `tb_` (§4) |
| `bill_workflow_log` | REUSE platform workflow history |
| all `*_type` PG enums | Code-Master groups |
| `vw_bill_register`, `vw_bill_pending_actions` | `cfg_reports` + inbox worklist |
| `budget_availability_snapshot` on bill | **live** `/api/budget/availability` (no stored balance column) |

---

### Cross-module dependency summary
- **Depends on Budget:** availability API + ledger (EXPENDITURE/COMMITMENT), account heads, override request.
- **Depends on Sanction:** `tb_sanction_order` as the bill's funding source; bill EXPENDITURE relieves the order's COMMITMENT.
- **Reused platform engine:** forms, workflow, doc series, notifications, custom masters, documents, dashboards, reports, HEAD_LINES line fixes.
- **Net-new code (small):** voucher generation hook, EXPENDITURE movement + reversal unwind, availability gate on bill, and the D1 nested-deduction sub-grid engine feature.

---

# PART B — REFINEMENTS from the FUNCTIONAL SPEC + WORKFLOW DOC (2026-07-23)

> **Scope note:** per the Scope Revision at top, this build is **Bill only** — B1's rule masters,
> and all voucher/posting/reversal content below, are **deferred**. Keep B2 (dynamic bill form),
> B3 (bill workflow steps 1–5), B4 (validations), B5 (dashboard/reports) for the Bill.

> Sources now incorporated (beyond `bill_voucher_module_schema.txt`):
> **(1)** `Configurable_Integrated_Financial_Platform_Development_Specification.docx` — §9.3
> Bill/Voucher/Expenditure Workflow (9 steps), form-field catalog (Bill Registration / Voucher
> Generation / Voucher Cancellation-Reversal), dashboards §"Bill and Voucher Dashboard", reports
> §"Bill and Voucher Reports".
> **(2)** `Comprehensive_Workflow_Document_V3_With_Detailed_Use_Cases.docx` — Bill use case
> (Bill preparation / Deduction & budget checks / Voucher creation / Return & correction),
> master-control table, UC-BIL-01..04, dashboard/report field lists.
>
> These are the **authoritative business rules**; where they extend or override Part A, Part B wins.

## B1. NEW insight — config-driven RULE MASTERS (this is the platform's whole philosophy)

The docs make three things **rule-master-driven**, not hardcoded. Add these:

| Rule master | Drives | GFP disposition |
|---|---|---|
| **Deduction Rule Master** (WF: "Deductions are calculated from Deduction Rule Master") | auto-computation of each deduction/tax (basis %, fixed, recipient head, applicability by bill type) | extend `deduction_types` **or** a new custom master `deduction_rules` (type × bill_type → basis/percentage/recipient head). Line deduction `amount` computed via `code_snippet` from the matched rule |
| **Posting Rule Master** (WF: "posting engine generates debit/credit lines using Posting Rule Master") | which **debit head** (expenditure) + **credit head(s)** (payable 8443, plus one credit line per deduction's recipient head) the voucher posts | new config master `posting_rules` (bill_type / head → debit + credit mapping). Voucher gen reads it instead of the hardcoded "debit=account_head, credit=8443" in Part A §7 |
| **Numbering Rule Master** (WF: "Bill Number … unique per DDO/office/year") | bill/voucher/reversal numbering, scoped per office/year | ✅ **already** = `doc_series` + `doc_series_counter` (per-office/period counters already supported). No new master |

> **Impact on Part A §7:** voucher generation must build **N credit lines** (Bills Payable + each
> deduction's recipient head) from Posting Rule Master, not a single fixed credit head. Keep
> `tb_voucher` head-level totals; if per-line accounting entries are needed, add a
> `tb_voucher_entry` child (debit/credit lines) — **decision D5 below**.

## B2. Bill form is DYNAMIC by Bill Type + Claimant Type (WF "Bill preparation")

- **Bill Type controls** claimant type, deductions, documents, workflow, voucher posting (WF master table).
- **Form sections change by claimant type**: Employee / Vendor / Beneficiary / Work / Office bill fields
  shown as configured. → use **conditional field visibility / sections** keyed off `claimant_type_id`
  (platform supports conditional refs; section-level show/hide by a driver field is the config to verify —
  **potential small engine gap: section-level conditional visibility**).
- **Sanction Reference is CONDITIONAL** — required only when the bill type requires a sanction; when
  present, the sanctioned-amount balance is checked (availability API). Non-sanction bill types skip it.

## B3. Workflow — the authoritative 9 steps (spec §9.3) with per-stage config

Every stage carries **configurable role, SLA, return path, required documents, data validation,
escalation, dashboard visibility**. Map to `BILL_STD` + voucher gen + `VOUCHER_STD`:

| Spec step | GFP stage / action |
|---|---|
| 1 Register bill (claimant + sanction/budget ref) | Maker DRAFT |
| 2 Capture lines, deductions, taxes, documents | Maker (same form) |
| 3 Run **duplicate-invoice**, budget, sanction, document checks | validations on submit (see B4) |
| 4 Route to verifier + approver | `BILL_STD`: PENDING_VERIFICATION → PENDING_APPROVAL |
| 5 Return-with-objection **or** approve for voucher gen | RETURN (field-level defects) / APPROVE |
| 6 Generate voucher + accounting entries | post-approval hook (Posting Rule Master) |
| 7 Lock voucher unless reversal approved | VOUCHER_APPROVED locks bill; `REVERSAL_STD` unlocks |
| 8 **Push payable record to Payment module** | downstream boundary — emit a payable/event for Payment (out of this module's scope) |
| 9 Maintain bill register, voucher register, objection history | reports + reused workflow history |

**Two workflow features the docs require that need checking against the engine:**
- **B3-GAP-A — SLA + escalation per stage.** Spec attaches SLA/escalation to *every* step. Confirm the
  workflow engine has SLA timers/escalation; if not, it's a shared engine enhancement (benefits all modules).
- **B3-GAP-B — field-level defect tagging + full correction history.** WF: "Approver can tag field-level
  defects… Resubmitted bill retains full correction history." Platform return carries **remarks** today;
  **per-field** objection tagging + a correction-history view is a likely enhancement (flag, don't assume).

## B4. Validations sharpened (spec §9.3 step 3 + WF budget rule)

- **Duplicate-invoice check** (explicit in spec): reject same `invoice_number` + claimant (+ amount/date) —
  reuse the platform's cross-module duplicate check (amount/head/office/date/external-ID).
- **Availability formula (WF line 4924, authoritative):** available = **approved allotment − expenditure −
  commitments − pending reservations**; override only if a rule permits, with **mandatory reason + approval**.
  This exactly matches `budget_ledger` (`total_allocation − expenditure − committed − reserved`) — **the
  contract already lines up**; keep bill EXPENDITURE keyed identically (§6b).
- Document checklist + head-mapping validation enforced at the configured stage.

## B5. Dashboards & Reports — exact fields from the docs (supersede Part A §12)

- **Bill & Voucher Dashboard** (spec): bills created, bills pending verification, objections, approved
  vouchers, voucher amount, rejected bills, **ageing of pending bills**; + WF: drafted/submitted/returned/
  approved, vouchers generated, **deduction summaries**, **pending-by-role**. Drill-down worklist.
- **Bill Register report** (WF field list): **Bill no, claimant, gross, net, pending-with, days-pending,
  objection-count**. Plus Voucher Register, Reversal Register, Deduction/TDS remittance register,
  Budget-vs-Expenditure (spec "Budget vs expenditure report").

## B6. Scope boundaries clarified by the docs

- **Payment & Treasury is a SEPARATE downstream module** (spec §9.4, UC-PAY-01+). Bill/Voucher's job ends
  at step 8: expose the approved payable. **Do not build payment here** — just the clean handoff (event/flag).
- **Upstream bill sources (future):** **Payroll** generates a *salary bill* with deductions (spec/WF payroll
  UC); **Works** generates *RA/final bills* from approved measurements. These feed the *same* Bill module
  later — keep `tb_bill` / bill-type extensible so payroll/works bills slot in without schema change.

## B7. Decisions — additions

- **D5 — Voucher accounting lines.** Posting Rule Master implies multiple debit/credit lines per voucher
  (expenditure debit + Bills-Payable credit + one credit per deduction recipient head).
  **LOCKED (v1): store head-level totals on `tb_voucher` AND generate a `tb_voucher_entry` child**
  (line_type Dr/Cr, head, amount) from Posting Rule Master — needed for real accounting + the Budget-vs-
  Expenditure report. If v1 must be lean, `tb_voucher_entry` can be Phase 4b.
- **D6 — Deduction computation.** **LOCKED: Deduction Rule Master drives auto amounts**; `mode=Manual`
  overrides. Implement as a small `deduction_rules` master + a `code_snippet` on the deduction amount.
- D1–D4 from Part A unchanged.

## B8. Revised master + table list (net of Part B)

**Masters (custom):** `bill_types`, `claimant_types`, `document_types`, `deduction_types`
(+`deduction_rules`), **`posting_rules`** (config). Reuse item/uom/account-heads.
**Tables (`tb_`):** the 7 from Part A §4 **+ `tb_voucher_entry`** (D5). `doc_series` covers numbering.
**Net-new code:** availability gate on bill + duplicate check; voucher generation from Posting Rule Master
(multi-line entries); EXPENDITURE ledger movement + reversal unwind; D1 nested-deduction sub-grid; and
*(if not already in the engine)* SLA/escalation + field-level objection history (B3 gaps — shared enhancements).

## B9. Phase sequence — refined (supersedes Part A §14 ordering)

- **P0** masters (incl. `deduction_rules`, `posting_rules`) + 7+1 tables + code-master + T-Codes + `BILL`
  module + 3 doc series + 3 workflows/roles.
- **P1** Bill HEAD_LINES (header + lines, computed taxable, conditional sanction ref, dynamic sections by
  claimant type) + availability gate + duplicate-invoice check.
- **P2** Deductions sub-grid driven by Deduction Rule Master (D1/D6) + Documents grid (D2) + roll-ups.
- **P3** `BILL_STD` workflow + return-with-objection (+ correction history / field defects per B3-GAP-B).
- **P4** Voucher auto-gen via **Posting Rule Master → `tb_voucher` + `tb_voucher_entry`** + `VOUCHER_STD`
  posting + **EXPENDITURE** ledger movement (relieve sanction COMMITMENT). *Prove Budget↔Sanction↔Bill here.*
- **P5** Reversal + `REVERSAL_STD` + voucher_history + ledger unwind.
- **P6** Dashboard + reports (B5 exact fields). **P7** validations/checklists/notifications + **payable handoff to Payment (B6)**.

---

# PART C — DETAILED BUILD SPEC (implementation-ready)

> **Scope note:** per the Scope Revision at top — masters here are **Code-Master groups** (not `master_*`),
> and all **Voucher/Reversal** subsections (C3.2, C3.3, C9, and voucher rows in C4) are **OUT OF SCOPE**
> for this build. Read C1–C3.1 + C4 (bill lookups) + C5–C8 for the Bill.

> Every form, every table, every lookup with its **exact source**. Column names below are the
> real verified names in `gfp_db` (2026-07-23). Legend for **Lookup source**:
> **MASTER**=`master_*` custom master · **CORE**=core table (`financial_years`/`departments`/`offices`) ·
> **FORM**=FORM-reference to another module's `tb_*` (LOV) · **API**=`/api/budget/availability` ·
> **CODE**=Code-Master group · **SYS**=system/doc-series · **CALC**=computed (`code_snippet`) · **TEXT/DATE/FILE/NUM**=plain input.

## C0. Engine → requirement map (which platform engine does what)

| Requirement | Platform engine / feature | Notes |
|---|---|---|
| Bill header + line items | **HEAD_LINES** generated form | `tb_bill` head + `tb_bill_line` lines |
| Per-line deductions (nested) | **HEAD_LINES line modal + sub-grid (D1 enhancement)** | `tb_bill_line_deduction` keyed by line |
| Supporting documents (2nd child) | **Linked sub-form + document upload / `cfg_doc_checklist` (D2)** | `tb_bill_document` linked by `bill_id` |
| Voucher (generated) & Reversal | **SINGLE** generated forms | `tb_voucher`(+`tb_voucher_entry`), `tb_voucher_reversal` |
| Masters CRUD | **CustomMasterPage** | 6 masters |
| Dropdowns / LOVs | **FieldRenderer** MASTER / LOOKUP / FORM refs (all **searchable**) | cascades via `refConfig` |
| Sanction/budget pulls | **FORM-ref cascade** + **Budget Availability API** | §C5 |
| Numbering | **doc_series / doc_series_counter** | per office+FY counters |
| Workflow, return-with-objection | **cfg_workflows / stages / transitions / stage-role** + `application_router` | §C6 |
| Computed totals (taxable, roll-ups) | **`code_snippet` computed columns** (just shipped for HEAD_LINES) | §C8 |
| Budget effect | **`budget_ledger` + approval hook** | §C9 |
| Notifications | **`fire_event` / cfg_notification_*** | §B5/§13 |
| Dashboards / reports | **cfg_dashboards / cfg_reports** | §B5 |

## C1. MASTERS (create in Master Hub) — columns + seed

Standard master columns already exist on every `master_*`: `id, code, name, description, is_active,
tenant_id, entity_id, branch_id, created_by, updated_by, created_at, updated_at`. Extra columns below.

| Master (`master_code`) | Extra columns | Seed rows |
|---|---|---|
| `bill_types` | `requires_sanction BOOL`, `claimant_type_default`, `workflow_code`, `voucher_posting_rule_code` | Salary, Contingent, Contractor, Grant-in-Aid, Medical Reimbursement |
| `claimant_types` | `reference_label` (e.g. "Employee ID"), `ref_master_code` (v2) | Employee, Vendor/Contractor, Beneficiary, Institution |
| `document_types` | `display_order` | Invoice, Work Completion Certificate, Purchase Order, Delivery Challan, Agreement/Contract, Other |
| `deduction_types` | `default_basis` (%/Fixed), `default_percentage NUM`, `recipient_head_code` | Income Tax (TDS), GST TDS, Professional Tax, GPF/CPF, Recovery of Advance, Penalty |
| `deduction_rules` (B1) | `bill_type_id`→bill_types, `deduction_type_id`→deduction_types, `basis`, `percentage`, `fixed_amount`, `recipient_account_head_id`, `applies_when`, `effective_from/to` | per bill type × deduction type |
| `posting_rules` (B1) | `bill_type_id`, `debit_head_source` (=bill account head), `credit_head_code` (8443 Bills Payable), `deduction_credit_from_rule BOOL` | 1 row per bill type (+ default) |

**REUSE:** `master_item_master`, `master_uom`, `master_account_heads` (Budget Head + payable/deposit heads),
`master_periods` (accounting period), `master_reasons` (reversal reason list, `reason_context='REVERSAL'`).

**Code-Master groups:** `bill_status`, `deduction_basis` (% of Taxable / Fixed), `deduction_mode`
(Auto/Manual), `doc_sign_status` (Pending/Signed/Rejected), `doc_verify_status` (Not Verified/Verified/
Rejected), `voucher_type` (Payment Voucher…), `voucher_posting_status` (Pending Approval/Posted/Reversed),
`reversal_record_status` (Pending Approval/Approved/Rejected).

## C2. TABLES (`tb_`) — full columns (+ standard audit cols on all)

Standard audit cols on every table: `id (PK int)`, `tenant_id, entity_id, branch_id, is_active,
created_by, updated_by, created_at, updated_at, status`.

**`tb_bill`** (HEAD): `bill_number` (SYS), `bill_type_id`→bill_types, `claimant_type_id`→claimant_types,
`claimant_reference`, `invoice_number`, `invoice_date`, `sanction_order_id`→tb_sanction_order (nullable),
`account_head_id`→master_account_heads, `financial_year_id`→financial_years, `office_id`→offices,
`department_id`→departments, `budget_availability NUM` (snapshot at submit; live from API), `due_date`,
`narration`, `gross_amount NUM`, `deduction_total NUM`, `net_amount NUM`, `return_reason`, `return_stage`.

**`tb_bill_line`** (LINES of tb_bill): `bill_id`→tb_bill, `line_no INT`, `item_id`→master_item_master,
`item_description`, `qty NUM`, `uom_id`→master_uom, `rate NUM`, `taxable_amount NUM` (CALC), `deduction_total NUM` (CALC), `net_payable NUM` (CALC).

**`tb_bill_line_deduction`** (SUB of tb_bill_line): `bill_line_id`→tb_bill_line, `deduction_type_id`→
deduction_types, `basis`, `percentage NUM`, `amount NUM`, `recipient_account_head_id`→master_account_heads,
`tax_id`, `mode`, `remittance_due_date`.

**`tb_bill_document`** (child of tb_bill by `bill_id`): `document_type_id`→document_types,
`document_number`, `issue_date`, `issuing_party`, `file_name`, `file_path`, `sign_status`, `verify_status`, `reviewer_remarks`.

**`tb_voucher`**: `voucher_number` (SYS), `bill_id`→tb_bill, `voucher_date`, `voucher_type`,
`debit_head_id`→master_account_heads, `credit_head_id`→master_account_heads, `gross_amount`,
`deduction_amount`, `net_amount`, `posting_status`, `is_current BOOL`, `cancellation_allowed BOOL`, approval audit.

**`tb_voucher_entry`** (D5, lines of tb_voucher): `voucher_id`→tb_voucher, `entry_type` (Dr/Cr),
`account_head_id`→master_account_heads, `amount NUM`, `narration`.

**`tb_voucher_history`**: `original_voucher_id`→tb_voucher, `bill_id`, snapshot (`voucher_number,
voucher_date, gross_amount, deduction_amount, net_amount, posting_status_at_supersession`),
`superseded_by_reversal_id`→tb_voucher_reversal, `superseded_at`.

**`tb_voucher_reversal`**: `reversal_number` (SYS), `voucher_id`→tb_voucher, `reason`,
`original_amount NUM`, `reversal_amount NUM`, `approval_authority`, `accounting_period`→master_periods,
`impact_on_payment`, `posting_status`, `record_status`, requested/decided audit.

## C3. FORMS — field-by-field with lookup source

### C3.1 BILL REGISTRATION — engine **HEAD_LINES**, series `B`, workflow `BILL_STD`

**HEAD (`tb_bill`) — section "Bill Registration":**

| Field | Control | Lookup source | Mandatory | Rule |
|---|---|---|---|---|
| Bill Number | text ro | **SYS** doc_series `B-YYYY-#####` | auto | unique per office+FY |
| Bill Type | searchable | **MASTER** `bill_types` (id+code) | Yes | drives `requires_sanction`, deductions, docs, workflow, posting |
| Claimant Type | searchable | **MASTER** `claimant_types` | Yes | drives dynamic sections + `reference_label` |
| Claimant/Vendor/Employee ID | text (v1) | TEXT (v2: **MASTER** by `ref_master_code`) | Yes | label from claimant type |
| Invoice/Reference No | text | TEXT | Yes | **duplicate check** (invoice+claimant) |
| Invoice Date | date | DATE | Yes | ≤ today; in open FY |
| Sanction Reference | searchable | **FORM** `tb_sanction_order` (see §C5) | **Conditional** (`bill_type.requires_sanction`) | filter status=APPROVED, FY, office; cascade → account head + availability |
| Account Head (Budget Head) | searchable | **MASTER** `master_account_heads` | Yes | ro/auto when from sanction; else manual |
| Financial Year | searchable | **CORE** `financial_years` (year_code) | Yes | auto from sanction if present |
| Office | searchable | **CORE** `offices` (office_name/ddo_code) | Yes | auto from sanction if present |
| Department | searchable | **CORE** `departments` | Yes | |
| Budget Availability | num ro | **API** `/api/budget/availability` | — | live; blocks on HARD_STOP (§C5) |
| Due Date | date | DATE | Yes | ≥ invoice_date |
| Narration | textarea | TEXT | No | |
| Gross Amount | num ro | **CALC** Σ line.taxable_amount | — | |
| Deduction Total | num ro | **CALC** Σ line.deduction_total | — | |
| Net Amount | num ro | **CALC** gross − deduction | — | |

**LINES (`tb_bill_line`) — grid + line modal:**

| Field | Control | Lookup source | Rule |
|---|---|---|---|
| Sl No | int ro | default seq | read-only, default 1 |
| Item | searchable | **MASTER** `master_item_master` | cascade → fill `uom_id` from item |
| Item Description | text | TEXT | required when item is "Other/free-text" |
| Qty | num | NUM | ≥ 0 |
| Unit (UoM) | searchable | **MASTER** `master_uom` | auto from item; editable |
| Rate | num | NUM | ≥ 0 |
| Taxable Amount | num ro | **CALC** `qty*rate` | read-only (code_snippet) |
| Deduction Total | num ro | **CALC** Σ sub-grid | read-only |
| Net Payable | num ro | **CALC** taxable − deduction | read-only |

**DEDUCTION & TAX sub-grid (`tb_bill_line_deduction`) — inside line modal (D1):**

| Field | Control | Lookup source | Rule |
|---|---|---|---|
| Deduction Type | searchable | **MASTER** `deduction_types` | on select → default basis/%/recipient from `deduction_rules` |
| Basis | dropdown | **CODE** `deduction_basis` | % of Taxable / Fixed |
| Percentage | num | NUM | when basis=% |
| Amount | num | **CALC** (Auto) from rule, or manual | Auto=rule; Manual overrides |
| Recipient Head | searchable | **MASTER** `master_account_heads` (payable/deposit) | default from rule (e.g. 8443) |
| Tax ID (TAN/GSTIN) | text | TEXT | where applicable |
| Mode | dropdown | **CODE** `deduction_mode` | Auto/Manual |
| Remittance Due Date | date | DATE | |

**SUPPORTING DOCUMENTS grid (`tb_bill_document`) — tab/linked sub-form (D2):**

| Field | Control | Lookup source | Rule |
|---|---|---|---|
| Document Type | searchable | **MASTER** `document_types` | |
| Document Number | text | TEXT | |
| Issue Date | date | DATE | |
| Issuing Party | text | TEXT | |
| File | file upload | **FILE** | to object store/DMS |
| Sign Status | dropdown | **CODE** `doc_sign_status` | Pending/Signed/Rejected |
| Verify Status | dropdown | **CODE** `doc_verify_status` | **Checker only** |
| Reviewer Remarks | textarea | TEXT | Checker |

### C3.2 VOUCHER — engine **SINGLE** (generated), series `V`, workflow `VOUCHER_STD`

Auto-created by the bill-approval hook; approver only posts. Fields: Voucher Number (SYS ro),
Bill Number (**FORM** `tb_bill` ro), Voucher Date (DATE), Voucher Type (**CODE** `voucher_type`),
Debit Head (**MASTER** account_heads, from Posting Rule), Credit Head (**MASTER**, 8443 from Posting Rule),
Gross/Deduction/Net (ro, from bill), Posting Status (**CODE**), Cancellation Allowed (bool ro).
**`tb_voucher_entry`** child (Dr/Cr lines) generated from **Posting Rule Master** (§C9).

### C3.3 VOUCHER REVERSAL — engine **SINGLE**, series `RVR`, workflow `REVERSAL_STD`

Reversal Number (SYS ro), Voucher (**FORM** `tb_voucher` where posting_status=Posted & is_current),
Reason (**MASTER** `master_reasons` REVERSAL, or free text), Original Amount (num ro — from voucher.net),
Reversal Amount (NUM, >0, ≤ original), Approval Authority (text/master), Accounting Period
(**MASTER** `master_periods`), Impact on Payment (textarea), Posting Status + Record Status (**CODE**).

### C3.4 MASTERS — engine **CustomMasterPage** CRUD (the 6 masters in §C1).

## C4. LOOKUP CATALOG (every dropdown — source, filter, cascade)

| Lookup | Type | Source table.col (display) | Filter | Cascade / auto-fill |
|---|---|---|---|---|
| Bill Type | MASTER | `master_bill_types` (name) | is_active | sets requires_sanction/workflow/posting rule |
| Claimant Type | MASTER | `master_claimant_types` (name) | is_active | sets claimant reference label + dynamic sections |
| Sanction Reference | **FORM** | `tb_sanction_order` (sanction_order_number) | `status='APPROVED'` AND `financial_year_id=:fy` AND `office_id=:office` | → `account_head_id`, sanction `sanction_amount`, then **API** availability |
| Account Head | MASTER | `master_account_heads` (full_head_code / name) | is_active | (Budget Head) |
| Recipient Head (deduction) | MASTER | `master_account_heads` (full_head_code) | `head_type IN (payable/deposit)` | default from deduction rule |
| Financial Year | CORE | `financial_years` (year_code) | is_current preferred | |
| Office | CORE | `offices` (office_name, ddo_code) | department scope | |
| Department | CORE | `departments` (dept_name) | | |
| Item | MASTER | `master_item_master` (name/code) | is_active | → `uom_id` |
| UoM | MASTER | `master_uom` (name) | | |
| Deduction Type | MASTER | `master_deduction_types` (name) | | → basis/%/recipient via `deduction_rules` |
| Document Type | MASTER | `master_document_types` (name) | | |
| Accounting Period | MASTER | `master_periods` (name) | `financial_year_id=:fy` | |
| Bill (voucher/reversal ref) | FORM | `tb_bill`/`tb_voucher` (number) | approved/posted+current | pulls amounts |
| All status/basis/mode fields | CODE | code-master groups | | |

## C5. CROSS-MODULE DATA PULLS (the "from sanctioned data" ask)

**From SANCTION (`tb_sanction_order`) — the bill's funding source:**
- **Lookup:** Sanction Reference field = FORM-ref LOV on `tb_sanction_order`, **filtered to
  `status='APPROVED'`** and matched on `financial_year_id` + `office_id` (cascade from the bill's FY/office,
  or the reverse — selecting the sanction auto-fills FY/office/head).
- **On select, auto-fill (cascade via `refConfig`):**
  `bill.account_head_id ← sanction_order.account_head_id`,
  `bill.financial_year_id ← sanction_order.financial_year_id`,
  `bill.office_id ← sanction_order.office_id`,
  and expose `sanction_order.sanction_amount` for the balance check.
- **Balance rule:** bill net must fit within the sanction's remaining commitment AND budget availability.

**From BUDGET (availability API) — the gate:**
- Call `GET /api/budget/availability?fy=<financial_year_id>&head=<account_head_id>&office=<office_id>
  &txn_type=<BILL t_code>&amount=<net_amount>`.
- `available_balance` → `bill.budget_availability` (read-only). `verdict=HARD_STOP` → **block submit**
  (D4); `override_allowed` → offer Budget Override Request; `WARN` → record.
- Availability = **allotment − expenditure − commitments − pending reservations** (WF §; matches ledger).

**To BUDGET (on voucher posting) — the effect:** post **EXPENDITURE** for `(fy, account_head, office)`
= voucher net; relieve the linked sanction's COMMITMENT (§C9).

**To PAYMENT (downstream, out of scope):** on voucher POSTED, emit approved payable (event/flag) — Payment module consumes it.

## C6. WORKFLOWS (register in cfg_workflows + stages + transitions + stage_role + workflow_forms)

**`BILL_STD`** on `tb_bill`:
`DRAFT` —(Maker: Submit)→ `PENDING_VERIFICATION` —(Checker: Verify&Forward)→ `PENDING_APPROVAL`
—(Approver: Approve)→ `APPROVED`; from Verification/Approval —(Return w/ Objection, capture `return_stage`+field defects)→ `RETURNED` → back to Maker.
Roles: `role_BILL_MAKER` (DDO/Data Entry), `role_BILL_CHECKER` (Accounts Officer), `role_BILL_APPROVER` (Competent Authority). Per-stage SLA/escalation (B3-GAP-A).

**`VOUCHER_STD`** on `tb_voucher`: `VOUCHER_PENDING_APPROVAL` —(Voucher Approver: Post)→ `VOUCHER_APPROVED`
(bill→VOUCHER_APPROVED, locked; fires EXPENDITURE). Role: `role_VOUCHER_APPROVER`.

**`REVERSAL_STD`** on `tb_voucher_reversal`: `Pending Approval` —(Approve)→ `Approved` (unwind + history + reopen bill) / —(Reject)→ `Rejected`.

## C7. DOC SERIES (doc_series rows)

| Form | Prefix | Pattern | Scope |
|---|---|---|---|
| tb_bill | `B` | `B-{FY}-{#####}` | office + FY |
| tb_voucher | `V` | `V-{FY}-{#####}` | office + FY (on generation) |
| tb_voucher_reversal | `RVR` | `RVR-{FY}-{#####}` | office + FY |

## C8. COMPUTED FIELDS (`code_snippet`, using the just-shipped HEAD_LINES support)

- **Line `taxable_amount`** = `return Number((Number(row.qty||0)*Number(row.rate||0)).toFixed(2))` (read-only).
- **Line `deduction_total`** = Σ of sub-grid deduction amounts (recomputed on sub-grid save).
- **Line `net_payable`** = `taxable_amount − deduction_total`.
- **Deduction `amount`** (Auto mode) = basis '% of Taxable' → `line.taxable * pct/100`; 'Fixed' → rule fixed amount.
- **Head roll-ups:** `gross_amount`=Σ line.taxable; `deduction_total`=Σ line.deduction_total; `net_amount`=gross−deduction (head executor).

## C9. LEDGER MOVEMENTS (budget_ledger.apply_movement)

| Event | Movement | Keyed by | Effect |
|---|---|---|---|
| Voucher POSTED | **EXPENDITURE** = voucher.net | (fy, account_head_id, office_id) | committed→expended; relieve linked sanction COMMITMENT by bill amount |
| Reversal APPROVED | **reverse EXPENDITURE** (+ restore COMMITMENT) | same keys | unwind the posting |

Add `voucher → EXPENDITURE` to `_FORM_MOVEMENTS`; add a reversal branch in `on_application_approved`
(mirror sanction COMMITMENT + sanction_cancellation release). Snapshot keys **must** match Budget/Sanction.

## C10. NET-NEW CODE CHECKLIST (everything not pure config)

1. **D1 nested deduction sub-grid** in HEAD_LINES line modal (engine feature, reusable).
2. **D2 linked documents grid** (or reuse doc-upload) with per-row verify_status.
3. **Voucher generation hook** on bill APPROVED → `tb_voucher` + `tb_voucher_entry` from **Posting Rule Master**.
4. **EXPENDITURE ledger movement** + reversal unwind (`budget_ledger` + `_FORM_MOVEMENTS`).
5. **Availability gate + duplicate-invoice check** on bill submit (`application_router`, add bill consumer).
6. **Deduction auto-calc** from `deduction_rules` (config + snippet).
7. *(if absent in engine)* **SLA/escalation** + **field-level objection & correction history** (B3 gaps — shared).
8. **Payable handoff event** to Payment (boundary).

Everything else — 6 masters, 8 tables, 3 generated forms, 3 workflows, 3 doc series, dashboards,
reports, notifications, validations — is **configuration** on the existing engine.

---

# PART D — ENGINE READINESS ASSESSMENT (verified against code, 2026-07-23)

> Question answered: *is the generation engine ready for this module, or does it need modification?*
> **Verdict: ~85% is pure configuration on the existing engine. Exactly ONE genuine engine
> enhancement is required (per-line deduction sub-grid); everything else is config, reuse, or
> service-hooks that follow patterns already built for Budget/Sanction.**

## D1. READY TODAY — pure configuration (no engine change) — VERIFIED

| Requirement | Evidence in code |
|---|---|
| Bill header + line items | `HEAD_LINES` engine — single head + `lines_table_code` (`engine.py`, `form_head_lines.jsx.j2`) |
| Voucher, Reversal | `SINGLE` generated forms |
| 6 masters CRUD | `CustomMasterPage.jsx` |
| Searchable dropdowns / LOVs | `FieldRenderer.jsx` MASTER / LOOKUP / FORM refs |
| **Sanction → auto-fill (account head, FY, office)** | FORM-ref **cascade** already built (`refConfig.cascade`) |
| Budget availability gate on submit | `application_router._budget_precheck` + `/api/budget/availability` (built for Sanction — add bill consumer) |
| Supporting documents — **storage + per-doc verify** | **`doc_uploads`** has `table_code`+`record_id`, `doc_type_code`, `checklist_id`, `verification_status`/`verified_by`/`verified_at`/`verification_remarks`; e-sign (`esign.py`) — storage is native. ⚠️ **The inline tabbed doc GRID UI in the prototype is NOT native — see D2 below.** |
| Doc series `B`/`V`/`RVR` | `doc_series` + `doc_series_counter` (per office+FY) |
| Workflow + roles + return-with-objection + **SLA timers** | `config_models.py`: stage `sla_days`, `sla_warning_pct`; application `sla_due_at` |
| Computed totals (taxable, roll-ups) | HEAD_LINES `code_snippet` — **shipped 2026-07-23** |
| EXPENDITURE ledger + post-approval hook point | `budget_ledger` has EXPENDITURE txn_type; `perform_action` calls `on_application_approved()` at approval |
| Notifications / dashboards / reports | `fire_event`, `cfg_dashboards`, `cfg_reports` |

## D2. NEEDS WORK — only ONE is a true engine change

**REVISED for the shared prototype (2026-07-23) — TWO engine enhancements confirmed by the images:**

| # | Item | Type | Notes |
|---|---|---|---|
| **1** | **Per-line "Deduction & Tax" nested sub-table** (repeating rows saved to `tb_bill_line_deduction`, inside the line modal) | **ENGINE** | HEAD_LINES line modal is a flat field set today — cannot host a repeating child grid. This is the modal in image #2 |
| **2** | **"Supporting Documents" as a 2nd tab with an inline editable grid** (image #3) | **ENGINE** | HEAD_LINES renders one head section + one lines grid; a **second child collection on a tab** is not native. **Storage reuses `doc_uploads`**, but the tabbed inline-grid **rendering** is new |
| 3 | Availability gate + **duplicate-invoice** check on bill submit | **Small code** | add bill to `_BUDGET_CONSUMERS` + duplicate rule |
| — | ~~Voucher auto-gen / EXPENDITURE movement / deduction rule engine~~ | **OUT OF SCOPE** | deferred with vouchers (Scope Revision §2) |

## D3. OPTIONAL POLISH — v1 can ship without

- **Field-level objection tagging + correction history** — workflow return carries **remarks** today
  (plain remarks are a working fallback; per-field tagging is an enhancement). *(supersedes B3-GAP-B — not a blocker)*
- **Dynamic sections by claimant type** — no conditional field/section visibility in the form engine.
  Fallback: show all sections, or one form per bill-type. Minor. *(refines B2)*
- **Escalation routing** — SLA **timers exist**; auto-escalation routing may be partial — verify. *(refines B3-GAP-A)*

## D4. CORRECTION to earlier gaps (verified)

- **D2 (supporting documents) is NOT an engine gap** — reuse the existing `doc_uploads` + `cfg_doc_checklist`
  + e-sign subsystem. Native fields cover type, file, checklist, and **per-document checker verify_status/
  remarks**. Only `document_number` / `issue_date` / `issuing_party` / separate `sign_status` are non-native
  (minor — small extension columns or capture via checklist metadata). **Downgrade D2 from "engine work" to "reuse."**
- **SLA is real** (contrary to B3-GAP-A being a hard gap) — timers are present; only escalation *routing* is to verify.

## D5. THE TWO ENGINE ENHANCEMENTS (to match the prototype exactly)

Both are HEAD_LINES template extensions, both reusable by future forms:
1. **Nested per-line sub-table** inside the line modal → `tb_bill_line_deduction`.
2. **Second child collection rendered on a tab** with an inline editable grid → `tb_bill_document`
   (storage via `doc_uploads`).

**Config-only fallback (if we DON'T extend the engine):** deductions as a **JSONB column** on the line
(no nested grid) and documents via the **existing attach-file panel** (not the inline tabbed grid).
This ships with **zero form-engine change** but does **not** reproduce the prototype's UX.

## D6. START-NOW READINESS

**Phase 0–1 are unblocked today:** code-master lists, the 4 `tb_` tables, bill header + line items,
sanction FORM-ref cascade, availability gate, doc series, and `BILL_STD` workflow **all work on the
engine now**. The **two enhancements (D5)** are needed at **Phase 2** (deductions modal + documents tab)
and can be built in parallel while P0–P1 proceed. **Engine is ready to begin the bill; the deduction
sub-table and documents tab are the two template features to add for full prototype parity.**
