# HEAD_LINES Engine Enhancement — Configurable Multi-Child + Nested Sub-Detail

> **Goal:** extend the **HEAD_LINES** form type so a single form can declare, **entirely in config**,
> (1) **more than one child collection**, (2) each child rendered as an **inline grid OR its own tab**,
> and (3) a **per-line nested sub-table** (a repeating grid inside the line modal). All driven by
> `cfg_gen_tables` config — **no per-form code**.
>
> **Driver:** the Bill Registration prototype (`bill_voucher_entry_form.html`) needs exactly this —
> per-line **Deduction & Tax** sub-table + **Supporting Documents** on a second tab. See
> `BILL_VOUCHER_MODULE_BUILD_PLAN.md` Part D (the two engine enhancements).
> **Reusable well beyond Bill:** Works RA/final bills, procurement (PO + items + tax lines), any
> master→detail→sub-detail or record-with-attachments-tab form.
>
> **Status:** PLANNING. Target: GFP (`D:\claude\gfp`). Written 2026-07-23.
> **Backward-compatible:** existing HEAD_LINES forms (single `lines_table_code`) keep working unchanged.

---

## 1. CURRENT ARCHITECTURE (verified against code, 2026-07-23)

How HEAD_LINES wires its **single** child today — the foundation we generalize:

- **Config:** `cfg_gen_tables.lines_table_code` (one child table) + `link_columns` (head values inherited
  by lines) + `batch_config` (JSONB, already the precedent for config-driven form behaviour).
- **Each child is itself a registered form.** `engine.generate_table()`:
  - loads the child's columns (`cfg_gen_columns WHERE table_code = lines_table_code`) →
    `build_column_context()` per column (carries `col_span`, `code_snippet`, `readonly`, lookups, …);
  - `_generate_subtable(lines_table_code, …)` generates the child's **own model + router**;
  - passes `ctx["lines_form_columns"]`, `ctx["lines_table"]`, `ctx["link_columns"]` to the template.
- **Templates:** `form_head_lines.jsx.j2` (head + one lines grid + line modal),
  `api_service_head_lines.js.j2` (HEAD api + LINE api).
- **Runtime data path:** the child is served by **its own generated router** at
  `/forms/{lines_kebab}/records`; the head page calls it filtered by `head_id`
  (`linesApi.list(headId)` → `GET /forms/{lines}/records?head_id=…`). Create/update/delete likewise.

**Key insight:** because every child collection is already a fully-generatable form with its own router,
"more children" and "sub-detail" is mostly **(a) config to declare them, (b) an engine loop, and
(c) template rendering** — the per-table model/router generation already exists.

---

## 2. TARGET CAPABILITY

| # | Feature | Prototype element | Today |
|---|---|---|---|
| A | **N child collections** on one head (not just one `lines_table_code`) | lines + documents | single child only |
| B | **Per-child render mode**: `inline_grid` (in the head body) or `tab` (own tab beside "Bill Registration") | Line Items = grid; Documents = tab | inline grid only |
| C | **Per-line nested sub-table** = a repeating sub-grid inside the **line modal**, saved to a child-of-child table | "Deduction & Tax — Line #N" modal | not supported |
| D | **Document-collection flavour** of a child: file upload + `verification_status`/remarks reusing `doc_uploads` | Supporting Documents grid | attach panel only, not an inline tabbed grid |

---

## 3. CONFIG MODEL (the whole feature is one JSONB block)

New JSONB column **`child_collections`** on `cfg_gen_tables` (same style as `batch_config`).
Full example for the Bill:

```jsonc
child_collections: [
  {
    "code": "lines",
    "table": "tb_bill_line",          // a registered cfg_gen_tables form (its own columns + router)
    "link_column": "bill_id",          // FK on the child pointing to the head id
    "render": "inline_grid",           // inline_grid | tab
    "label": "Bill Line Items",
    "add_label": "+ Add Line Item",
    "sub_tables": [                     // ← per-row nested detail (feature C)
      {
        "code": "deductions",
        "table": "tb_bill_line_deduction",
        "link_column": "bill_line_id", // FK on the sub-table pointing to the LINE id
        "render": "modal_subgrid",     // rendered as a repeating grid inside the line modal
        "label": "Deduction & Tax",
        "add_label": "+ Add Deduction / Tax Row",
        "footer": ["taxable_amount", "deduction_total"]  // optional modal footer summary
      }
    ]
  },
  {
    "code": "documents",
    "table": "tb_bill_document",
    "link_column": "bill_id",
    "render": "tab",                    // ← feature B: its own tab
    "label": "Supporting Documents",
    "add_label": "+ Add Supporting Document",
    "is_document_collection": true      // ← feature D: wires file upload + verify to doc_uploads
  }
]
```

Every field of every child / sub-table is still ordinary `cfg_gen_columns` rows → labels, widths
(`col_span`), read-only, defaults, `code_snippet`, MASTER/LOOKUP/FORM/CODE lookups all configured
exactly as any form column. **No form-specific code anywhere.**

### 3.1 Backward compatibility (must-have)
- If `child_collections` is **empty/null** but `lines_table_code` is set → the engine **synthesizes**
  `[{code:"lines", table:lines_table_code, link_column: <head_id/link>, render:"inline_grid"}]`.
  Existing HEAD_LINES forms behave identically. New forms use `child_collections`; `lines_table_code`
  becomes optional/legacy.

---

## 4. LAYER-BY-LAYER CHANGES

### 4.1 Config schema (`cfg_gen_tables`)
- Add JSONB column **`child_collections`** (+ Alembic/`main.py` migration; nullable).
- Admin serializer/schema in `admin_router.py` exposes read/write (mirror `batch_config`).

### 4.2 Generator engine (`engine.py`)
- **Replace** the single `if form_type=='HEAD_LINES' and lines_table_code:` block (≈L494–518) with a
  **loop over `child_collections`** (falling back to the synthesized single child, §3.1):
  - for each child: load its columns → `build_column_context()`; attach `render`, `label`, `link_column`,
    `is_document_collection`, and a resolved `kebab/camel/pascal` name set;
  - for each `sub_tables` entry: load **its** columns → contexts; attach to the parent child.
- **Generate routers for every child AND sub-table**: call `_generate_subtable(child.table …)` for each
  child and each sub-table (loop the existing function — it already emits model + router per table).
- Pass `ctx["child_collections"]` (fully resolved, with column contexts + names) to the template.
- Template selection (L654) + api template (L671): unchanged (still `form_head_lines` /
  `api_service_head_lines`) — they just consume the richer `child_collections` context.

### 4.3 Page template (`form_head_lines.jsx.j2`) — the main rendering work
- **Tabs:** if any child has `render:"tab"`, render a tab bar — "Bill Registration" (head + inline_grid
  children) + one tab per `tab` child. (Head sections already exist; wrap in the first tab.)
- **Inline-grid children:** render each `inline_grid` child as a grid + "Add" modal (today's lines UI),
  but **looped per child** (config array) instead of the single hardcoded `LINES_CONFIG`.
- **Nested sub-grid (feature C):** inside a line modal, for each `sub_tables` entry render a repeating
  mini-grid: header row from the sub-table's column configs, "+ Add Row", per-row delete, optional footer.
  Sub-rows live in the line draft state (`draft._subrows[subCode] = [...]`) and persist after the line saves.
- **Document collection (feature D):** a child flagged `is_document_collection` renders the doc columns
  **plus** a file-upload cell and a `verification_status` cell; wires to the `doc_uploads` API instead of a
  plain `tb_` insert (see 4.5).
- Reuse throughout: `FieldRenderer`, `col_span` width (`gridColumn`), `code_snippet` computed cols,
  default-value seeding, searchable dropdowns — all already shipped.

### 4.4 API service template (`api_service_head_lines.js.j2`)
- Emit an **API group per child collection** (not one hardcoded LINES): `api.children.{code}.list/create/
  update/remove` → `/forms/{child_kebab}/records` filtered by `link_column`.
- Emit a **nested sub-table API** per `sub_tables` entry: `api.sub.{code}.list/create/update/remove`
  filtered by the line link column (`bill_line_id`).
- Router side needs **no change** — each child/sub already has its own generated router (§4.2); the
  service just calls the right endpoint with the right link-column filter.

### 4.5 Persistence sequence (nested save order)
On **Save line** (line modal): `POST/PUT` the line → get `line.id` → for each sub-row: `POST/PUT` to the
sub-table router with `link_column=line.id` (diff against loaded rows for deletes). On **Save/Submit head**:
head first (gets head id) → inline_grid + tab children saved with `link_column=head.id`. Document child:
metadata row to `tb_bill_document` + file bytes via `doc_uploads` (`table_code`, `record_id`, `verification_status`).
Roll-ups (`code_snippet`) recompute in-memory as rows change.

### 4.6 Form Designer UI
- New **"Child Collections"** panel (edit mode) mirroring the BATCH_GRID line-source panel:
  add/remove a child → pick its **table** (searchable, from `cfg_gen_tables`), **link column**,
  **render mode** (inline grid / tab), labels, `is_document_collection`; and under a child, add
  **sub-tables** (table + link column + `modal_subgrid`). Writes the `child_collections` JSONB.

---

## 5. REUSE MAP (what already exists — do NOT rebuild)

| Need | Reuse |
|---|---|
| Per-table model + router generation for each child/sub | `_generate_subtable()` (loop it) |
| Column rendering, widths, computed cols, defaults, lookups | `FieldRenderer`, `col_span`/`gridColumn`, `code_snippet`, default-seeding (shipped) |
| Child data endpoints | each child's **own generated router** (`/forms/{kebab}/records`) |
| Head→child value inheritance | existing `link_columns` |
| Document storage + per-doc verify + e-sign | `doc_uploads`, `cfg_doc_checklist`, `esign.py` |
| Config-JSONB precedent + admin serialization | `batch_config` pattern |
| Designer config panel pattern | BATCH_GRID line-source panel |

**Genuinely new:** the `child_collections` config + engine loop; tabbed + multi-child + nested-subgrid
**rendering** in `form_head_lines.jsx.j2`; per-child/sub **API groups**; nested **save sequence**; the
Designer panel. (No new router template — children already have routers.)

---

## 6. DECISIONS / EDGE CASES

- **D-A — Sub-detail depth:** support **one** nesting level (line → sub-table). Deeper nesting out of scope.
- **D-B — Sub-row persistence:** save-with-parent (in-memory in the line draft, flushed on line save) —
  matches the prototype modal; simpler than live per-row endpoints. *(recommended)*
- **D-C — Tab children vs sections:** `tab` children are separate collections; head field **sections**
  remain inside the first tab. A child cannot also be a head section.
- **D-D — Document child columns:** the four non-native fields (`document_number`, `issue_date`,
  `issuing_party`, `sign_status`) are ordinary `tb_bill_document` columns; `verification_status`/remarks/
  file map to `doc_uploads`. Reconcile keys on save.
- **D-E — Validation & roll-ups:** sub-table totals roll into the line (`deduction_total`), lines into the
  head (`gross/deduction/net`) via `code_snippet`; required-row rules per child configurable later.
- **D-F — Workflow/read-only:** when the record is read-only (status/stage), all children + sub-grids
  inherit read-only (reuse `isReadonly`).

---

## 7. BUILD SEQUENCE (pilot on the Bill)

1. **E0 — Schema:** add `child_collections` JSONB + migration + admin serializer; backward-compat shim (§3.1). Verify existing HEAD_LINES forms still generate byte-identical.
2. **E1 — Engine loop:** resolve `child_collections` (multi-child + sub-tables) into context; generate routers for each child/sub. Unit-verify context for the Bill config.
3. **E2 — Template: multi inline-grid children + tabs** (feature A + B). Render Bill lines grid + Documents tab (no sub-grid yet). esbuild-parse + render check.
4. **E3 — Template: nested sub-grid in line modal** (feature C) + save sequence (§4.5). Deduction & Tax modal working end-to-end.
5. **E4 — Document-collection flavour** (feature D): file upload + verify wired to `doc_uploads`.
6. **E5 — API service** per-child + per-sub groups; delete-diff logic.
7. **E6 — Form Designer** Child Collections panel.
8. **E7 — Regression:** regenerate every existing HEAD_LINES/BATCH_GRID form; esbuild-parse all; confirm no diff for legacy single-child forms.

**Pilot/acceptance = generate the Bill form from config** and reproduce the three prototype screens
(header+lines, per-line Deduction & Tax modal, Supporting Documents tab) with **zero hand-written form code**.

---

## 8. ACCEPTANCE CRITERIA

- A HEAD_LINES form with `child_collections` = [lines(+deductions sub), documents(tab)] generates and:
  - renders **Bill Registration** tab (head + line-items inline grid) and a **Supporting Documents** tab;
  - line modal shows a working **Deduction & Tax** repeating sub-grid that saves to `tb_bill_line_deduction`;
  - documents tab is an inline grid saving metadata + file (via `doc_uploads`) with a checker `verification_status`;
  - roll-ups (taxable → line → head) compute live via `code_snippet`;
  - all dropdowns searchable; widths/read-only/defaults honored.
- **Legacy HEAD_LINES forms (single `lines_table_code`) generate unchanged** (byte-diff clean).
- Everything above is set in the **Form Designer**, not in code.

---

## 9. RELATIONSHIP TO THE BILL PLAN
This spec **implements** the two engine enhancements named in `BILL_VOUCHER_MODULE_BUILD_PLAN.md`
Part D (nested deduction sub-table + documents tab). Bill Phase 0–1 (tables, header+lines, cascade,
availability, workflow) do **not** depend on this and can proceed first; this engine work lands at
Bill **Phase 2** to complete prototype parity.
