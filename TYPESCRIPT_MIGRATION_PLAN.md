# Frontend TypeScript Migration Plan — GFP Platform

> **Goal:** convert the **hand-written** React frontend (`frontend/src`, excluding `generated/`)
> from JavaScript/JSX to TypeScript, incrementally, with the app building and running throughout;
> then update the **Jinja2 generator** so regenerated forms are also TypeScript.
>
> **Never in scope:** hand-editing `frontend/src/generated/**` (regenerated from the Form Designer);
> the backend application logic (Python/FastAPI). *Only* the generator's file-emit code
> (`engine.py`) + the `.j2` templates change, and only to change what they emit.
>
> Written 2026-07-24. Fully refined for implementation.

---

## 0. Current state (verified 2026-07-24)

- **Stack:** Vite 5 + React 18, `@vitejs/plugin-react`. **No** `tsconfig.json`, TypeScript not installed.
- **Entry:** `index.html` → `<script type="module" src="/src/main.jsx">` → `main.jsx` → `App.jsx`.
- **No path alias** in use (no `@/` imports) — imports are relative. *(Don't introduce an alias; it would need matching config in both `tsconfig` and `vite.config`.)*
- **`vite.config.js`** uses `react()` (transpiles `.ts/.tsx` natively — no Vite change needed), a `/api` proxy, and `base` from env.
- **Hand-written (to convert): ~107 files** — `.jsx` 86, `.js` 21:

  | Area | jsx | js | Notes |
  |---|---|---|---|
  | `src/admin` (34 sub-folders) | 58 | 1 | Table Designer, Form Builder, Master Data, Workflow… (largest) |
  | `src/core` | 6 | 17 | **API layer** `src/core/api/*.js` (~16) + `core/hooks/*` |
  | `src/engines` | 7 | 1 | `FieldRenderer`, `SearchableDropdown`, `useFormValidation`, `WorkflowTimeline`, `LookupLabel` |
  | `src/components` | 5 | 0 | shared UI (`SearchableSelect`, `DocChecklistPanel`, …) |
  | `src/pages` | 6 | 0 | top-level pages |
  | `src/config`, `src/custom-pages`, `src/portal` | 2 | 2 | misc |
  | `src/App.jsx`, `src/main.jsx` | 2 | — | entry |

- **Generated (templates-owned): `src/generated`** — 69 `.jsx` + 17 `.js`. App touches it only via
  `import { GENERATED_ROUTES } from './generated/routes'` (in `App.jsx`); each generated page imports
  shared `engines/` + `core/` modules.

**Implication:** TS (hand-written) and JS (generated) must **coexist** — `allowJs: true`,
`checkJs: false`. During Phases 0–4 generated stays `.jsx` (not type-checked because `checkJs:false`);
after Phase 5 it becomes `.tsx` carrying `// @ts-nocheck` (skipped by the checker). A `.tsx`
importing a `.jsx`/untyped module is fine.

---

## 1. Strategy (principles)

1. **Coexistence, not big-bang.** `.tsx/.ts` and `.jsx/.js` build side by side; migrate file-by-file; the app runs after every commit.
2. **Non-strict → strict.** Start `strict:false`; flip to `strict:true` only at the end (Phase 4) once the hand-written tree is clean.
3. **Types before consumers.** Define shared domain + API types first (Phase 1) — every screen benefits immediately.
4. **Generated = loosely-typed TS from templates.** Templates (Phase 5) emit `.tsx/.ts` that *import* the shared types for their contracts, but keep dynamic internals loose (`unknown`/`any`) and carry `// @ts-nocheck` so generated output never blocks a build. Never hand-edit generated files.
5. **`tsc --noEmit` is the payoff.** A type-check gate catches the structural/refactor errors that today only surface at runtime/esbuild.

**Generated type-checking mechanism (decided):** rely on a **`// @ts-nocheck` header emitted at the
top of every generated file** (Phase 5). Do **not** use `exclude` for `src/generated` — `exclude`
doesn't stop tsc from checking files reached via imports, whereas `@ts-nocheck` reliably skips a file
while keeping its module resolvable. During Phases 0–4 the header is unnecessary (generated is `.jsx`,
`checkJs:false`).

---

## 2. PHASE 0 — Tooling (no source file conversions)

**Deliverables:** deps, `tsconfig.json`, `typecheck` script, ambient shim. No `.jsx` converted yet.

1. **Install (dev):** `typescript`, `@types/react`, `@types/react-dom`, `@types/node`.
   *(react-router-dom v6, @tanstack/react-query, lucide-react, axios all ship their own types — no `@types/*` needed.)*
2. **`frontend/tsconfig.json`:**
   ```jsonc
   {
     "compilerOptions": {
       "target": "ES2020",
       "lib": ["ES2020", "DOM", "DOM.Iterable"],
       "module": "ESNext",
       "moduleResolution": "bundler",
       "jsx": "react-jsx",
       "allowJs": true,          // .jsx/.js keep building
       "checkJs": false,         // don't type-check plain JS/JSX
       "strict": false,          // Phase 0..3; flipped true in Phase 4
       "noImplicitAny": false,
       "noEmit": true,           // Vite emits; tsc only type-checks
       "esModuleInterop": true,
       "forceConsistentCasingInFileNames": true,
       "skipLibCheck": true,
       "resolveJsonModule": true
     },
     "include": ["src"],
     "exclude": ["node_modules", "dist"]
   }
   ```
   > No `baseUrl`/`paths` (no alias in the codebase). Vite needs **no** change — `@vitejs/plugin-react` already transpiles TS.
3. **`package.json` scripts:** add `"typecheck": "tsc --noEmit"`. (Wire into `build`/CI in Phase 4.)
4. **Ambient shim** `src/types/generated.d.ts` (typed boundary while `routes` is still JS):
   ```ts
   declare module '*/generated/routes' {
     export const GENERATED_ROUTES: Array<{
       table_code: string; display_name: string; path: string; [k: string]: unknown
     }>
   }
   ```
5. **ESLint (optional, defer):** `@typescript-eslint/parser` + plugin so lint understands `.tsx`. Not required for the build.

**Definition of done:** `npm run dev` and `npm run build` unchanged & green; `npm run typecheck` runs clean (nothing converted). Commit.

---

## 3. PHASE 1 — Shared domain + API types (highest ROI)

**3a. `src/types/domain.ts`** — mirror the backend's `_table_to_dict` / Pydantic shapes so types match reality. Core shapes (with the fields we already rely on):

- **`Column`** — `column_code, column_label, data_type, order_index, section_name, is_required,
  is_readonly, show_in_list, show_in_form, col_span, code_snippet, default_value, ref_type
  ('MASTER'|'FORM'|'STATIC'|'CODE_MASTER'|'LOOKUP'|null), ref_target, ref_display_fields,
  ref_filter, ref_config, static_options, lov_mapping, placeholder, help_text, id?`
- **`FormType`** = `'SINGLE'|'HEAD_LINES'|'WIZARD'|'TABBED'|'SHUTTLE'|'FILTER_GRID'|'BATCH_GRID'|'VARIANT'`
- **`ChildCollection`** — `{ code, table, link_column, render:'inline_grid'|'tab', label, add_label,
  is_document_collection?, modal_size?, sub_tables?: ChildCollection[] }`
- **`FormTable`** — `table_code, table_name, display_name, module_code, form_type: FormType, icon?,
  workflow_code?, number_prefix?, source_type:'TABLE'|'LIBRARY', source_tables?: string[],
  lines_table_code?, link_columns?: string[], batch_config?, child_collections?: ChildCollection[],
  is_transaction, is_backend_only, doc_series_id?, t_code_id?, …`
- **`CodeMasterOption`** — `{ code_mst_id, code_desc, display_code, code_group_id }`
- **`Workflow`, `Stage`, `Transition`, `DocSeries`, `Module`, `User`, `Role`** — as needed by their screens (add incrementally, don't front-load everything).

**3b. `src/types/api.ts`** — `ApiList<T> = { items: T[]; total?: number }`, `ApiError`, shared envelopes.

**3c. Type the API layer** `src/core/api/*.js → *.ts` (~16 files) + `core/hooks/*.js → *.ts`:
order `client.ts` → `adminApi.ts` → remaining `*Api.ts` → hooks. Each method gets typed params +
`Promise<T>` returns using the domain types.

**Definition of done:** `src/types/` exists; `core/api` + `core/hooks` are `.ts`; `npm run typecheck` clean; app builds/runs. Commit per file or small group.

---

## 4. PHASE 2 — Shared engines & components

Convert reused building blocks (touched by every form, hand-written and generated):
`src/engines/*` then `src/components/*`.

- Type each component's **props** with an `interface` co-located in the file.
- **`FieldRenderer`** is the priority contract: `{ config: Column; value: unknown; onChange:(v:unknown)=>void;
  error?: string; disabled?: boolean; formValues?: Record<string,unknown>; fieldConfigs?: Record<string,Column>;
  onLovSelect?; onFormRefSelected?; ... }`. Generated pages pass these props, so a correct type here
  documents the generated↔hand-written boundary.
- `useFormValidation`, `SearchableSelect`/`SearchableDropdown`, `WorkflowTimeline`, `LookupLabel`, `DocChecklistPanel`.

**Definition of done:** engines + components are `.tsx/.ts` and typecheck clean; existing `.jsx`
consumers (admin + generated) still import them unchanged. Commit.

---

## 5. PHASE 3 — Admin app (largest surface, leaf-first)

`src/admin/**` — 34 sub-folders, 58 files. Convert **leaf → parent** so churn stays local.

**Order within admin:**
1. `src/admin/shared/*` (shared admin widgets) — everything else depends on these.
2. Small single-file admin screens (CodeMaster, DocTypes, Roles, StageRoles, ModuleManager, …).
3. Medium screens (MasterData, DashboardEngine, ReportBuilder, WorkflowDesigner, DbDesigner, …).
4. **Last, the big ones:** `admin/TableDesigner/TableEditor` and `admin/FormBuilder/FormBuilder`
   (2000+ lines each; convert only after their child components + shared types are typed).

Per file: rename `.jsx→.tsx`, add prop/`useState`/`useMutation`/`useQuery` generics, replace
implicit `any` with domain types or `unknown`. Keep commits per screen/subtree.

**Definition of done:** each converted subtree passes `npm run typecheck`; app builds/runs after each. Commit per subtree.

---

## 6. PHASE 4 — Entry, misc, and the strict flip

1. Convert `src/pages/*`, `src/config/*`, `src/custom-pages/*`, `src/portal/*`.
2. **`App.jsx → App.tsx`**, **`main.jsx → main.tsx`**.
3. **Update `index.html`:** `src="/src/main.jsx"` → **`src="/src/main.tsx"`** *(required — the app won't boot otherwise).*
4. *(Optional)* `vite.config.js → vite.config.ts` — cosmetic; not required.
5. **Flip `tsconfig` to `strict: true` + `noImplicitAny: true`**; fix the remaining errors (mostly `any`/null-safety in the hand-written tree — generated is `@ts-nocheck` so unaffected).
6. Wire the gate: `"build": "tsc --noEmit && vite build"` (and/or CI).

**Definition of done:** entire hand-written tree is `.tsx/.ts` and strict-clean; `index.html` points at `main.tsx`; `npm run build` (typecheck + vite) green; app boots. Commit.

---

## 7. PHASE 5 — Generator emits TypeScript (`backend/app/generator/`)

Prerequisite: Phases 1–2 done (shared `src/types/` + typed `engines/` exist for generated code to import).
This is one coordinated switch + a full regenerate.

1. **`engine.py`** — change emitted extensions + write paths:
   pages `*.jsx → *.tsx`, api services `*.js → *.ts`, `routes.jsx → routes.tsx`; update the
   route-registry writer and any hard-coded `.jsx`/`.js` suffixes; **delete the stale old-extension
   file** when writing the new one (so no `Foo.jsx` + `Foo.tsx` collision).
2. **Templates** `app/generator/templates/*.j2` — for every emitted file:
   - first line `// @ts-nocheck` (keeps dynamic generated code out of the type gate);
   - `import type { Column } from '../../types/domain'` (path per file depth) and annotate the
     **stable** bits (component props, api-service method signatures) where trivial;
   - leave dynamic config objects (`FIELD_CONFIG`, `LINES_CONFIG`, `CHILD_COLLECTIONS`) loosely typed;
   - keep existing `{% raw %}…{% endraw %}` discipline; apply the same care to any TS generics/annotations so Jinja `{{ }}` and TS don't collide.
3. **Cutover + regression:**
   - regenerate **every** existing form (Budget, Sanction, Bill, …) from the Designer/engine;
   - confirm no stale `.jsx`/`.js` remain under `src/generated` (cleanup step from #1);
   - `npm run build` green; app routes/renders generated pages; a HEAD_LINES + a BATCH_GRID form open and save.

**Definition of done:** regenerating any form yields `.tsx/.ts` (loosely typed, `@ts-nocheck`); `src/generated` has no old-extension leftovers; app works end-to-end.

---

## 8. Conventions

- `.tsx` for files containing JSX; `.ts` for pure logic (API, hooks, types).
- `interface` for object/prop shapes; `type` for unions/aliases.
- Prefer domain types; use `unknown` + narrowing for not-yet-typed data; avoid `any` (allowed only in generated, which is `@ts-nocheck` anyway).
- `useState<T>()`, `useQuery<T>()`, `useMutation<TData, TErr, TVars>()` — add generics as you convert.
- Domain types in `src/types/`; component prop types co-located.
- Small, single-purpose commits; the app must build after each.

---

## 9. Sequencing, dependencies & effort

```
0 Tooling ─► 1 Types+API ─► 2 Engines+Components ─┬─► 3 Admin ─► 4 Entry + strict flip
                                                  └─► 5 Generator (needs 1+2)
```
- Phase 5 depends on 1+2 only, so it can run in parallel with 3.
- The **strict flip (4)** is last for the hand-written tree; generated is `@ts-nocheck`, so 5 can land before or after 4.

| Phase | Scope | Size | Risk |
|---|---|---|---|
| 0 | tsconfig + deps + shim | XS | very low (no source change) |
| 1 | domain/api types + `core/api` (~18 files) | M | low |
| 2 | engines + components (~12 files) | M | low–med |
| 3 | admin (~58 files, 34 folders) | L | med (biggest surface) |
| 4 | pages/entry + `index.html` + strict flip | S–M | med (strict errors surface) |
| 5 | generator emits TS + regenerate all forms | M | med (coordinated cutover) |

Phases 0–2 deliver most of the value (typed API + shared contracts + the `tsc` gate) at low risk.

---

## 10. Verification (run after every phase)

- `npm run typecheck` → clean (relaxed in 0–3, strict from 4).
- `npm run build` (`tsc --noEmit && vite build`) → green.
- `npm run dev` → app boots; smoke-test the areas touched.
- Phase 5 extra: open + save one HEAD_LINES form and one BATCH_GRID form (generated) after regeneration.

---

## 11. Rollback & safety

- Work on a branch (e.g. `ts-migration`); commit per file/subtree so any step is revertible.
- Because JS/TS coexist, a bad conversion can be reverted to `.jsx` without touching the rest.
- Phase 5 is the only "cutover"; take a DB-independent snapshot of `src/generated` before regenerating so you can diff/restore if a template emits bad TS.
- Keep `skipLibCheck: true` to avoid third-party `.d.ts` noise.

---

## 12. Risks & mitigations

- **Entry not booting after `main.tsx`** → the `index.html` script `src` update (Phase 4 step 3) is mandatory; easy to forget.
- **Generated files checked after Phase 5** → guaranteed by the emitted `// @ts-nocheck` header, not by `exclude`.
- **Stale `.jsx`+`.tsx` collision in `src/generated`** → engine deletes old-extension file on regen (Phase 5 step 1) + post-regen cleanup check.
- **Over-typing dynamic config** → `unknown`/loose types for config-driven values; don't chase strictness in generated output.
- **Big-file churn** (`TableEditor`, `FormBuilder`) → convert children + shared types first, parents last.
- **Third-party lib without types** → add `@types/*` or a one-line `declare module`.

---

## 13. Explicitly NOT in scope

- **Hand-editing** `frontend/src/generated/**` (produced only by the generator; TS comes via templates → regenerate).
- **Backend application logic** (Python/FastAPI). Only `engine.py`'s emit paths + `.j2` templates change (Phase 5), affecting *what the generator writes*, not backend behaviour.
- **Introducing a path alias** (none exists; adding one needs dual tsconfig+vite config — skip).

---

## 14. Acceptance criteria

- `tsconfig.json` present; `.tsx/.ts` and generated files build together; `npm run dev`/`build` green.
- All **hand-written** frontend converted to TS; `npm run typecheck` clean under `strict: true`.
- `index.html` entry points at `main.tsx`.
- **Generator templates emit `.tsx/.ts`**; regenerating any form produces loosely-typed TS
  (`@ts-nocheck`), with **no stale `.jsx`/`.js`** left in `src/generated`.
- App routes/renders/saves generated forms (HEAD_LINES + BATCH_GRID verified).
- A `typecheck` gate exists in `build`/CI and passes.
