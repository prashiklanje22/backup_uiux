import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { toast } from 'sonner'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { adminApi } from '../../core/api/adminApi'
import { workflowAdminApi } from '../../core/api/workflowAdminApi'
import client from '../../core/api/client'
import SearchableSelect from '../../components/SearchableSelect'
import TourButton from '../TourButton'
import {
  Plus, Edit2, Zap, Trash2, CheckCircle, Clock, Eye,
  Layout, ChevronDown, ChevronRight, Layers, Copy, EyeOff,
  ListOrdered, AlignStartVertical, PanelTopOpen, LayoutGrid, Check, X, Search, Loader2, GitBranch,
} from 'lucide-react'

// ─── Module colour palette ─────────────────────────────────────────────────────
const MODULE_PALETTE = {
  BUDGET:      { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',  dot: 'bg-emerald-500', text: 'text-emerald-700' },
  SANCTION:    { bar: 'bg-blue-500',    badge: 'bg-blue-50   text-blue-700   border-blue-200',        dot: 'bg-blue-500',    text: 'text-blue-700'    },
  BILL:        { bar: 'bg-violet-500',  badge: 'bg-violet-50 text-violet-700 border-violet-200',      dot: 'bg-violet-500',  text: 'text-violet-700'  },
  PAYMENT:     { bar: 'bg-indigo-500',  badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',      dot: 'bg-indigo-500',  text: 'text-indigo-700'  },
  HRMS:        { bar: 'bg-pink-500',    badge: 'bg-pink-50   text-pink-700   border-pink-200',        dot: 'bg-pink-500',    text: 'text-pink-700'    },
  PROCUREMENT: { bar: 'bg-orange-500',  badge: 'bg-orange-50 text-orange-700 border-orange-200',      dot: 'bg-orange-500',  text: 'text-orange-700'  },
}
const DEFAULT_PALETTE = { bar: 'bg-slate-400', badge: 'bg-slate-50 text-slate-600 border-slate-200', dot: 'bg-slate-400', text: 'text-slate-600' }

function getPalette(code) { return MODULE_PALETTE[code?.toUpperCase()] || DEFAULT_PALETTE }

// Core masters that predate the master_ prefix — treated as MASTER kind everywhere.
const CORE_MASTERS_LIST = new Set(['financial_years','departments','offices','countries','states','cities','t_codes','master_t_codes'])

// ─── Searchable Module Dropdown ────────────────────────────────────────────────
function ModuleSelect({ modules, value, onChange, error }) {
  const [open, setOpen] = useState(false)
  const [q, setQ]       = useState('')
  const ref             = useRef<any>(null)

  useEffect(() => {
    if (!open) return
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const filtered = modules.filter(m => {
    const code = m.module_code || m.code || ''
    const name = m.module_name || m.name || code
    return name.toLowerCase().includes(q.toLowerCase()) || code.toLowerCase().includes(q.toLowerCase())
  })

  const selected      = modules.find(m => (m.module_code || m.code) === value)
  const selectedLabel = selected ? (selected.module_name || selected.name || selected.module_code || selected.code) : ''
  const selectedCode  = selected ? (selected.module_code || selected.code) : ''

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => { setOpen(o => !o); setQ('') }}
        className={`input w-full flex items-center justify-between text-left gap-2 ${error ? 'border-red-400' : ''}`}
      >
        {selectedLabel ? (
          <span className="flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${getPalette(selectedCode).dot}`} />
            <span className="truncate text-slate-800 text-sm">{selectedLabel}</span>
          </span>
        ) : (
          <span className="text-slate-400 text-sm">— Select Module —</span>
        )}
        <ChevronDown className={`h-4 w-4 flex-shrink-0 text-slate-400 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100">
            <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
              <input
                autoFocus
                className="flex-1 bg-transparent text-sm outline-none text-slate-800 placeholder:text-slate-400"
                placeholder="Search module..."
                value={q}
                onChange={e => setQ(e.target.value)}
              />
              {q && (
                <button type="button" onClick={() => setQ('')}>
                  <X className="h-3.5 w-3.5 text-slate-400 hover:text-slate-600" />
                </button>
              )}
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">No modules found</p>
            ) : filtered.map((m, i) => {
              const code    = m.module_code || m.code || ''
              const name    = m.module_name || m.name || code
              const pal     = getPalette(code)
              const isActive = value === code
              return (
                <button
                  key={code || i}
                  type="button"
                  onClick={() => { onChange(code); setOpen(false); setQ('') }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition-colors ${
                    isActive ? 'bg-indigo-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${pal.dot}`} />
                  <span className={`flex-1 text-sm font-medium truncate ${isActive ? 'text-indigo-700' : 'text-slate-700'}`}>{name}</span>
                  <span className="text-[10px] font-mono text-slate-400">{code}</span>
                  {isActive && <Check className="h-3.5 w-3.5 text-indigo-500 flex-shrink-0" />}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── New Form Setup Modal ──────────────────────────────────────────────────────
const MODAL_FORM_TYPES = [
  { val: 'SINGLE',      emoji: '📋', label: 'Master Form',               desc: 'Single-record entry screen' },
  { val: 'HEAD_LINES',  emoji: '📊', label: 'Master-Detail + Grid',      desc: 'Header + multiple editable line grids' },
  { val: 'WIZARD',      emoji: '🚂', label: 'Train Form (Wizard)',        desc: 'Multi-step sequential entry' },
  { val: 'TABBED',      emoji: '🗂️', label: 'Tab Form',                  desc: 'Field groups across tabs' },
  { val: 'SHUTTLE',     emoji: '↔️', label: 'Shuttle Form',              desc: 'Dual list-box transfer' },
  { val: 'FILTER_GRID', emoji: '🔍', label: 'Grid Form',                 desc: 'Tabular list / search view' },
  { val: 'BATCH_GRID',  emoji: '🧾', label: 'Batch + Lines Grid',        desc: 'One batch (head) + many lines in a single table' },
  { val: 'RELATION',    emoji: '🌳', label: 'Relation Entry',            desc: 'Hierarchy of up to 5 levels + shuttle at the leaf' },
]

function NewFormModal({ modules, presetModule, onClose, onNext, creating = false }) {
  const [step, setStep]       = useState(1)
  // Step 1 is now split into 3 sub-steps: 1=Kind → 2=Form Type → 3=Details.
  // Existing Step 2 (Source Tables) and Step 3 (Workflow) unchanged.
  const [setupSubStep, setSetupSubStep] = useState<1 | 2 | 3>(1)
  const [selCols, setSelCols] = useState<any>({}) // { [table_name]: string[] }
  const [batchMap, setBatchMap] = useState<any>({}) // BATCH_GRID: { [colName]: { side:'HEAD'|'LINE', section:'', filter:bool } }
  const [batchShowHead, setBatchShowHead] = useState(false) // BATCH_GRID: show head summary on line entry
  const [tableSearch, setTableSearch] = useState('') // Step-2 source-table filter
  const [form, setForm] = useState<any>({
    form_type:     'SINGLE',
    form_kind:     'TRANSACTION',           // MASTER | TRANSACTION | REPORT
    source_type:   'TABLE',
    source_tables: [],
    table_code:    '',
    display_name:  '',
    table_name:    '',
    module_code:   presetModule || '',
    workflow_code: '',
    active_stages: [],
    show_document_panel: true,              // MASTER kind will flip this to false below
  })
  const [errors, setErrors] = useState<any>({})

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // ── Workflow step data ──────────────────────────────────────────────────────
  const { data: workflows = [] } = useQuery({
    queryKey: ['wf-list'],
    queryFn:  workflowAdminApi.listWorkflows,
    enabled:  step === 3,
    staleTime: 60_000,
  })
  const { data: wfStages = [] } = useQuery({
    queryKey: ['wf-stages', form.workflow_code],
    queryFn:  () => workflowAdminApi.getStages(form.workflow_code),
    enabled:  step === 3 && !!form.workflow_code,
    staleTime: 60_000,
  })
  const activeWfStages = useMemo<any>(() => wfStages.filter(s => s.in_workflow), [wfStages])
  const toggleStage = (code) => setForm(f => ({
    ...f,
    active_stages: f.active_stages.includes(code)
      ? f.active_stages.filter(c => c !== code)
      : [...f.active_stages, code],
  }))

  // Per-form-type table count limits (null = unlimited)
  const maxTables    = { SHUTTLE: 1, FILTER_GRID: 1, BATCH_GRID: 1, HEAD_LINES: 2 }[form.form_type] ?? null
  const isSingleTable = maxTables === 1
  const isBatch       = form.form_type === 'BATCH_GRID'

  const getTableRole = (selectedTables, tableName, formType) => {
    const idx = selectedTables.indexOf(tableName)
    if (idx === -1) return null
    if (formType === 'HEAD_LINES') return idx === 0 ? 'HEAD' : 'LINES'
    if (formType === 'WIZARD')     return `Step ${idx + 1}`
    if (formType === 'TABBED')     return `Tab ${idx + 1}`
    return null
  }

  const { data: allSourceTables = [], isLoading: tablesLoading } = useQuery({
    queryKey: ['source-tables'],
    queryFn: adminApi.getSourceTables,
    enabled: form.source_type === 'TABLE',
    staleTime: 30_000,
  })

  // Core masters that stay on their pre-master_ names (backend also treats these as masters).
  const CORE_MASTERS = new Set([
    'financial_years','departments','offices','countries','states','cities','t_codes','master_t_codes',
  ])
  const moduleFilteredTables = useMemo<any>(() => {
    // Kind-first filter: Master forms only see master_/core tables; other kinds only see tb_ tables.
    const kindFiltered = allSourceTables.filter((t: any) => {
      const n = String(t.table_name || '').toLowerCase()
      if (form.form_kind === 'MASTER') return n.startsWith('master_') || CORE_MASTERS.has(n)
      return n.startsWith('tb_')
    })
    if (!form.module_code || !kindFiltered.length) return kindFiltered
    // Masters aren't module-scoped by naming convention, so skip the module prefix filter for them.
    if (form.form_kind === 'MASTER') return kindFiltered
    const prefix   = `tb_${form.module_code.toLowerCase()}_`
    const exact    = `tb_${form.module_code.toLowerCase()}`
    const filtered = kindFiltered.filter((t: any) =>
      t.table_name.toLowerCase().startsWith(prefix) ||
      t.table_name.toLowerCase() === exact
    )
    return filtered.length > 0 ? filtered : kindFiltered
  }, [allSourceTables, form.module_code, form.form_kind])

  const visibleTables = useMemo<any>(() => {
    const q = tableSearch.trim().toLowerCase()
    if (!q) return moduleFilteredTables
    return moduleFilteredTables.filter(t =>
      t.table_name.toLowerCase().includes(q) ||
      (t.columns || []).some(c => c.column_name.toLowerCase().includes(q))
    )
  }, [moduleFilteredTables, tableSearch])

  const validate = () => {
    const e: any = {}
    if (!form.table_code)
      e.table_code = 'Form code is required'
    else if (!/^[a-z][a-z0-9_]*$/.test(form.table_code))
      e.table_code = 'Lowercase letters, numbers and underscores only'
    if (!form.display_name) e.display_name = 'Display name is required'
    if (!form.module_code)  e.module_code  = 'Select a module'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleNext = () => {
    if (step === 1) {
      // Walk sub-steps first: Kind → Form Type → Details.
      if (setupSubStep === 1) {
        if (!form.form_kind) return setErrors({ form_kind: 'Pick a kind to continue' })
        setSetupSubStep(2)
        return
      }
      if (setupSubStep === 2) {
        if (!form.form_type) return setErrors({ form_type: 'Pick a form type to continue' })
        setSetupSubStep(3)
        return
      }
      // Sub-step 3 → validate the full form, then advance to the outer step.
      if (!validate()) return
      setStep(form.source_type === 'TABLE' ? 2 : 3)
      return
    }
    if (step === 2) { setStep(3); return }   // → Workflow step
    // step === 3 → create
    const colsToImport = Object.entries(selCols).flatMap(([tableName, colNames]) => {
      const tData = moduleFilteredTables.find(t => t.table_name === tableName)
      if (!tData) return []
      return (colNames as any[]).map((cn: any) => {
        const col = tData.columns.find(c => c.column_name === cn)
        return col ? { ...col, table_name: tableName, section: batchMap[cn]?.section || null } : null
      }).filter(Boolean)
    })

    // BATCH_GRID: build head/line split + head/line sections from the column map
    let batch_config = (form as any).batch_config || null
    if (isBatch) {
      const src = (form.source_tables || [])[0]
      const sel = selCols[src] || []
      const head_fields = sel.filter(n => (batchMap[n]?.side || 'HEAD') === 'HEAD')
      const line_fields = sel.filter(n => (batchMap[n]?.side) === 'LINE')
      const secOf = (names) => [...new Set(names.map(n => (batchMap[n]?.section || '').trim()).filter(Boolean))]
      batch_config = {
        head_fields, line_fields,
        head_sections: secOf(head_fields),
        line_sections: secOf(line_fields),
        line_filter_fields: line_fields.filter(n => batchMap[n]?.filter),
        show_head_on_line: batchShowHead,
        line_approval_mode: 'WORKFLOW',
      }
    }

    onNext({ ...form, batch_config, _cols_to_import: colsToImport })
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {step === 2 ? 'Select Source Tables' : step === 3 ? 'Workflow Setup' : 'New Form Setup'}
              </h2>
              <p className="text-sm text-slate-400 mt-0.5">
                {step === 2
                  ? `Tables for "${form.table_code}" — you can add more later in Form Definition`
                  : step === 3
                  ? 'Attach a workflow and pick the stages this form appears at (optional)'
                  : 'Form Type and Form Code cannot be changed after creation'}
              </p>
            </div>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
              <X className="h-5 w-5" />
            </button>
          </div>
          {/* Step indicator */}
          {(() => {
            const steps = form.source_type === 'TABLE'
              ? ['Form Setup', 'Source Tables', 'Workflow']
              : ['Form Setup', 'Workflow']
            const cur = form.source_type === 'TABLE' ? step - 1 : (step === 1 ? 0 : 1)
            return (
              <div className="flex items-center gap-2 mt-4">
                {steps.map((label, i) => (
                  <React.Fragment key={i}>
                    <div className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                      cur === i ? 'text-purple-700' : cur > i ? 'text-green-600' : 'text-slate-400'
                    }`}>
                      <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                        cur === i ? 'bg-purple-600 text-white'
                        : cur > i ? 'bg-green-500 text-white'
                        : 'bg-slate-200 text-slate-500'
                      }`}>
                        {cur > i ? '✓' : i + 1}
                      </div>
                      {label}
                    </div>
                    {i < steps.length - 1 && <div className="flex-1 h-px bg-slate-200" />}
                  </React.Fragment>
                ))}
              </div>
            )
          })()}
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5">
          {step === 2 ? (

            /* ── Step 2: Multi-table picker ────────────────────── */
            <div>
              {tablesLoading ? (
                <div className="flex items-center gap-2 text-sm text-slate-400 py-8 justify-center">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading tables…
                </div>
              ) : moduleFilteredTables.length === 0 ? (
                <div className="text-center py-10">
                  <p className="text-slate-500 text-sm">No tb_ tables found for module "{form.module_code}".</p>
                  <p className="text-slate-400 text-xs mt-1">Design tables first in DB Designer, then come back.</p>
                </div>
              ) : (
                <>
                {/* Per-form-type hint */}
                {(isSingleTable || form.form_type === 'HEAD_LINES' || form.form_type === 'WIZARD' || form.form_type === 'TABBED') && (
                  <div className={`mb-3 px-3 py-2 rounded-lg text-xs border ${
                    isSingleTable
                      ? 'bg-amber-50 border-amber-200 text-amber-700'
                      : form.form_type === 'HEAD_LINES'
                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                      : 'bg-purple-50 border-purple-200 text-purple-700'
                  }`}>
                    {isBatch
                      ? <><strong>1 table</strong> — pick columns, then set each to <strong>Head</strong> (batch record) or <strong>Line</strong> (grid row) and name its section.</>
                      : isSingleTable
                      ? <><strong>1 table only</strong> — {form.form_type === 'SHUTTLE' ? 'Shuttle' : 'Grid'} forms use a single source table.</>
                      : form.form_type === 'HEAD_LINES'
                      ? <>Select <strong>up to 2 tables</strong> — first is the <strong>HEAD</strong> table, second is the <strong>LINES</strong> table.</>
                      : form.form_type === 'WIZARD'
                      ? <>Select <strong>one table per step</strong>, or one shared table for all steps.</>
                      : <>Select <strong>one table per tab</strong>, or one shared table for all tabs.</>
                    }
                  </div>
                )}

                {/* BATCH_GRID: show-head-on-line-entry option */}
                {isBatch && (
                  <label className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg border border-violet-200 bg-violet-50/50 cursor-pointer">
                    <input type="checkbox" checked={batchShowHead}
                      onChange={e => setBatchShowHead(e.target.checked)}
                      className="h-4 w-4 accent-purple-600" />
                    <span className="text-xs text-violet-800">
                      Show the saved <strong>batch header</strong> summary while adding a line
                    </span>
                  </label>
                )}

                {/* Search source tables */}
                <div className="relative mb-3">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={e => setTableSearch(e.target.value)}
                    placeholder="Search tables or columns…"
                    className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-400/30 focus:border-purple-300"
                  />
                  {tableSearch && (
                    <button type="button" onClick={() => setTableSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {visibleTables.length === 0 ? (
                  <p className="text-center text-sm text-slate-400 py-6">No tables match "{tableSearch}"</p>
                ) : (
                <div className="space-y-2">
                  {visibleTables.map(t => {
                    const checked       = (form.source_tables || []).includes(t.table_name)
                    const tSelCols      = selCols[t.table_name] || []
                    const allColNames   = t.columns.map(c => c.column_name)
                    const allSelected   = allColNames.length > 0 && allColNames.every(n => tSelCols.includes(n))
                    const limitReached  = !checked && !!maxTables && (form.source_tables || []).length >= maxTables
                    const role          = getTableRole(form.source_tables || [], t.table_name, form.form_type)
                    return (
                      <div key={t.table_name} className={`rounded-xl border-2 overflow-hidden transition-all ${
                        checked ? 'border-purple-400' : limitReached ? 'border-slate-100 opacity-50' : 'border-slate-200'
                      }`}>
                        {/* Table row */}
                        <label className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                          limitReached ? 'cursor-not-allowed bg-slate-50' : checked ? 'cursor-pointer bg-purple-50' : 'cursor-pointer bg-white hover:bg-purple-50/30'
                        }`}>
                          <input
                            type={isSingleTable ? 'radio' : 'checkbox'}
                            name={isSingleTable ? 'source_table_single' : undefined}
                            checked={checked}
                            disabled={limitReached}
                            onChange={() => {
                              const cur = form.source_tables || []
                              if (isSingleTable) {
                                set('source_tables', [t.table_name])
                                setSelCols(prev => ({ [t.table_name]: prev[t.table_name] || [] }))
                              } else {
                                if (limitReached) return
                                set('source_tables', checked ? cur.filter(n => n !== t.table_name) : [...cur, t.table_name])
                                if (checked) setSelCols(prev => { const n = { ...prev }; delete n[t.table_name]; return n })
                              }
                            }}
                            className="h-4 w-4 flex-shrink-0 accent-purple-600"
                          />
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-mono font-semibold ${checked ? 'text-purple-800' : 'text-slate-700'}`}>{t.table_name}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">{t.columns.length} column{t.columns.length !== 1 ? 's' : ''}</p>
                          </div>
                          {role && (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold flex-shrink-0 ${
                              form.form_type === 'HEAD_LINES'
                                ? 'bg-blue-200 text-blue-800'
                                : 'bg-violet-200 text-violet-800'
                            }`}>{role}</span>
                          )}
                          {checked && tSelCols.length > 0 && (
                            <span className="text-[10px] bg-purple-200 text-purple-800 px-1.5 py-0.5 rounded-full font-semibold flex-shrink-0">
                              {tSelCols.length} selected
                            </span>
                          )}
                        </label>

                        {/* Column picker — expands when table is checked */}
                        {checked && (
                          <div className="border-t border-purple-200">
                            <div className="flex items-center justify-between px-4 py-1.5 bg-purple-50/60 border-b border-purple-100">
                              <span className="text-[11px] font-semibold text-purple-700">Select columns to import</span>
                              <button
                                type="button"
                                onClick={() => setSelCols(prev => ({
                                  ...prev,
                                  [t.table_name]: allSelected ? [] : [...allColNames],
                                }))}
                                className="text-[11px] text-purple-600 hover:text-purple-800 underline"
                              >
                                {allSelected ? 'Deselect all' : 'Select all'}
                              </button>
                            </div>
                            <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 bg-white">
                              {t.columns.map(col => {
                                const isSel = tSelCols.includes(col.column_name)
                                const bm = batchMap[col.column_name] || { side: 'HEAD', section: '' }
                                return (
                                  <div key={col.column_name} className="px-4 py-1.5 hover:bg-purple-50 transition-colors">
                                    <label className="flex items-center gap-2.5 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={isSel}
                                        onChange={() => setSelCols(prev => {
                                          const cur = prev[t.table_name] || []
                                          return {
                                            ...prev,
                                            [t.table_name]: isSel
                                              ? cur.filter(n => n !== col.column_name)
                                              : [...cur, col.column_name],
                                          }
                                        })}
                                        className="h-3 w-3 accent-purple-600 flex-shrink-0"
                                      />
                                      <span className="text-[11px] font-mono text-slate-700 flex-1 truncate">{col.column_name}</span>
                                      <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded flex-shrink-0 ${
                                        col.data_type === 'INTEGER'                            ? 'bg-blue-50 text-blue-600'   :
                                        col.data_type === 'NUMERIC'                            ? 'bg-green-50 text-green-600' :
                                        col.data_type === 'DATE' || col.data_type === 'TIMESTAMP' ? 'bg-orange-50 text-orange-600' :
                                        col.data_type === 'BOOLEAN'                            ? 'bg-pink-50 text-pink-600'   :
                                        'bg-slate-100 text-slate-500'
                                      }`}>{col.data_type}</span>
                                    </label>

                                    {/* BATCH_GRID: assign this column to Head or Line + its section (+ Line filter) */}
                                    {isBatch && isSel && (
                                      <div className="flex items-center gap-2 mt-1.5 ml-6 flex-wrap">
                                        <div className="inline-flex rounded-md border border-slate-200 overflow-hidden">
                                          {['HEAD', 'LINE'].map(sd => (
                                            <button key={sd} type="button"
                                              onClick={() => setBatchMap(m => ({ ...m, [col.column_name]: { ...(m[col.column_name] || { section: '', filter: false }), side: sd } }))}
                                              className="px-2 py-0.5 text-[10px] font-bold transition-colors"
                                              style={bm.side === sd
                                                ? { background: sd === 'HEAD' ? '#2563eb' : '#7c3aed', color: '#fff' }
                                                : { color: '#64748b', background: '#fff' }}>
                                              {sd}
                                            </button>
                                          ))}
                                        </div>
                                        <input
                                          value={bm.section}
                                          onChange={e => setBatchMap(m => ({ ...m, [col.column_name]: { ...(m[col.column_name] || { side: 'HEAD', filter: false }), section: e.target.value } }))}
                                          placeholder={bm.side === 'HEAD' ? 'Head section' : 'Line section'}
                                          className="text-[11px] px-2 py-0.5 border border-slate-200 rounded w-40 focus:outline-none focus:border-purple-400"
                                        />
                                        {bm.side === 'LINE' && (
                                          <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 cursor-pointer">
                                            <input type="checkbox" checked={!!bm.filter}
                                              onChange={e => setBatchMap(m => ({ ...m, [col.column_name]: { ...(m[col.column_name] || { side: 'LINE', section: '' }), filter: e.target.checked } }))}
                                              className="h-3 w-3 accent-purple-600" />
                                            Filter
                                          </label>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                )}
                </>
              )}
              {(form.source_tables || []).length > 0 && (
                <p className="text-xs text-purple-600 mt-3 font-medium">
                  {form.source_tables.length} table{form.source_tables.length !== 1 ? 's' : ''} selected
                  {Object.values(selCols).flat().length > 0 && ` · ${Object.values(selCols).flat().length} columns will be imported`}
                </p>
              )}
            </div>

          ) : step === 3 ? (

            /* ── Step 3: Workflow setup ──────────────────────────── */
            <div className="space-y-5">
              <div className="px-3 py-2 rounded-lg text-xs border bg-indigo-50 border-indigo-200 text-indigo-700">
                Optionally attach this form to a <strong>workflow</strong> and choose the stages where it appears.
                Workflows are defined in Workflow Designer — you can change this later from the form header.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Workflow</label>
                <SearchableSelect
                  value={form.workflow_code}
                  onChange={v => setForm(f => ({ ...f, workflow_code: v, active_stages: [] }))}
                  placeholder="— No workflow (save-only) —"
                  options={[
                    { value: '', label: '— No workflow (save-only) —' },
                    ...workflows.map(w => ({ value: w.workflow_code, label: (w.name || w.workflow_code), hint: w.workflow_code })),
                  ]}
                />
              </div>

              {form.workflow_code && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                    Stages this form appears at
                  </label>
                  {activeWfStages.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      This workflow has no active stages yet — configure them in Workflow Designer.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {activeWfStages.map(s => {
                        const on = form.active_stages.includes(s.stage_code)
                        const clr = s.stage_color || '#6366f1'
                        return (
                          <button key={s.stage_code} type="button" onClick={() => toggleStage(s.stage_code)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all"
                            style={on
                              ? { background: clr + '18', color: clr, borderColor: clr + '55' }
                              : { background: '#f8fafc', color: '#64748b', borderColor: '#e2e8f0' }}>
                            {on ? <Check className="h-3 w-3" /> : <GitBranch className="h-3 w-3" />}
                            {s.stage_name || s.stage_code}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400 mt-2">
                    Leave all unchecked to include the form at every stage of the workflow.
                  </p>
                </div>
              )}
            </div>

          ) : (

            /* ── Step 1: Form setup — internal 3 sub-panels (no extra indicator) ── */
            <div className="space-y-5">

              {/* Kind — Master vs Transaction vs Report; drives table naming (master_*)
                  and the sidebar grouping (Masters / Transactions / Reports). */}
              {setupSubStep === 1 && (
              <div>
                <label className="label mb-2">Kind <span className="text-red-500">*</span></label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { val: 'MASTER',      emoji: '📚', label: 'Master',      desc: 'Reference data — points to a master_ table' },
                    { val: 'TRANSACTION', emoji: '💼', label: 'Transaction', desc: 'Business record with workflow' },
                    { val: 'REPORT',      emoji: '📈', label: 'Report',      desc: 'Read-only view over data' },
                  ].map((opt: any) => {
                    const active = form.form_kind === opt.val
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => {
                          set('form_kind', opt.val)
                          // MASTER kinds default to no document panel — admin can flip
                          // this on later in the Form Designer.
                          if (opt.val === 'MASTER') {
                            set('show_document_panel', false)
                            // Masters only have one form type — the SINGLE (Master Form) layout.
                            set('form_type', 'SINGLE')
                          } else {
                            set('show_document_panel', true)
                          }
                          // Reset the picked source table when Kind flips so the user
                          // doesn't accidentally point a Master at a tb_ table.
                          set('source_tables', [])
                        }}
                        className={`relative flex flex-col items-center gap-2 px-2 py-3 rounded-2xl border-2 text-center transition-all ${
                          active
                            ? 'border-indigo-400 bg-indigo-50/60 shadow-sm'
                            : 'border-slate-200 bg-white hover:border-indigo-200 hover:shadow-sm'
                        }`}
                      >
                        {active && (
                          <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-indigo-400 flex items-center justify-center">
                            <Check className="h-2.5 w-2.5 text-white" />
                          </div>
                        )}
                        <span className="text-2xl leading-none">{opt.emoji}</span>
                        <div>
                          <p className={`text-[11px] font-bold leading-snug ${active ? 'text-slate-900' : 'text-slate-700'}`}>{opt.label}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">{opt.desc}</p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              )}

              {/* Form Type — MASTER kind is locked to the Master Form (SINGLE) layout. */}
              {setupSubStep === 2 && (
              <div>
                <label className="label mb-2">
                  Form Type <span className="text-red-500">*</span>
                  {form.form_kind === 'MASTER' && (
                    <span className="ml-2 text-[10px] font-normal text-indigo-600 normal-case">
                      Master kind only supports the Master Form layout
                    </span>
                  )}
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {MODAL_FORM_TYPES
                    .filter(opt => form.form_kind !== 'MASTER' || opt.val === 'SINGLE')
                    .map(opt => {
                    const active = form.form_type === opt.val
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => set('form_type', opt.val)}
                        className={`relative flex flex-col items-center gap-2 px-2 py-4 rounded-2xl border-2 text-center transition-all ${
                          active
                            ? 'border-amber-400 bg-amber-50/60 shadow-sm'
                            : 'border-slate-200 bg-white hover:border-amber-200 hover:shadow-sm'
                        }`}
                      >
                        {active && (
                          <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-amber-400 flex items-center justify-center">
                            <Check className="h-2.5 w-2.5 text-white" />
                          </div>
                        )}
                        <span className="text-3xl leading-none">{opt.emoji}</span>
                        <div>
                          <p className={`text-[11px] font-bold leading-snug ${active ? 'text-slate-900' : 'text-slate-700'}`}>{opt.label}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">{opt.desc}</p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              )}

              {/* Fields */}
              {setupSubStep === 3 && (<>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">Form Code <span className="text-red-500">*</span></label>
                  <input
                    className={`input font-mono ${errors.table_code ? 'border-red-400' : ''}`}
                    value={form.table_code}
                    onChange={e => {
                      set('table_code', e.target.value.toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, ''))
                      setErrors(v => ({ ...v, table_code: '' }))
                    }}
                    placeholder="e.g. budget_allocation"
                  />
                  {errors.table_code
                    ? <p className="text-xs text-red-500 mt-1">{errors.table_code}</p>
                    : <p className="text-xs text-slate-400 mt-1">Lowercase, underscores only. Cannot be changed after creation.</p>
                  }
                </div>
                <div>
                  <label className="label">Display Name <span className="text-red-500">*</span></label>
                  <input
                    className={`input ${errors.display_name ? 'border-red-400' : ''}`}
                    value={form.display_name}
                    onChange={e => { set('display_name', e.target.value); setErrors(v => ({ ...v, display_name: '' })) }}
                    placeholder="e.g. Budget Allocation"
                  />
                  {errors.display_name && <p className="text-xs text-red-500 mt-1">{errors.display_name}</p>}
                </div>
                <div>
                  <label className="label">Form Name</label>
                  <input
                    className="input"
                    value={form.table_name}
                    onChange={e => set('table_name', e.target.value)}
                    placeholder="Optional — defaults to display name"
                  />
                </div>
                <div>
                  <label className="label">Module <span className="text-red-500">*</span></label>
                  <ModuleSelect
                    modules={modules}
                    value={form.module_code}
                    onChange={code => { set('module_code', code); setErrors(v => ({ ...v, module_code: '' })) }}
                    error={errors.module_code}
                  />
                  {errors.module_code && <p className="text-xs text-red-500 mt-1">{errors.module_code}</p>}
                </div>
              </div>

              {/* Data Source toggle */}
              <div>
                <label className="label mb-1.5">Data Source</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => set('source_type', 'TABLE')}
                    className={`flex-1 flex flex-col gap-0.5 px-3.5 py-3 rounded-xl border-2 text-left transition-all ${
                      form.source_type === 'TABLE'
                        ? 'border-purple-500 bg-purple-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className={`text-xs font-bold ${form.source_type === 'TABLE' ? 'text-purple-800' : 'text-slate-700'}`}>
                      Existing Table
                    </span>
                    <span className="text-[10px] text-slate-400 leading-relaxed">Map fields from tb_ database tables already designed in DB Designer</span>
                  </button>
                </div>
              </div>
              </>)}

            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button
            type="button"
            onClick={
              step === 3 ? () => setStep(form.source_type === 'TABLE' ? 2 : 1)
              : step === 2 ? () => setStep(1)
              : step === 1 && setupSubStep > 1 ? () => setSetupSubStep((setupSubStep - 1) as 1|2|3)
              : onClose
            }
            disabled={creating}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {step === 1 && setupSubStep === 1 ? 'Cancel' : '← Back'}
          </button>
          <button
            type="button"
            onClick={handleNext}
            disabled={creating}
            className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {creating && <Loader2 className="h-4 w-4 animate-spin" />}
            {step === 3
              ? creating ? 'Creating…' : 'Create Form →'
              : step === 2
              ? 'Next → Workflow'
              : form.source_type === 'TABLE'
              ? 'Next → Select Tables'
              : 'Next → Workflow'}
          </button>
        </div>

      </div>
    </div>
  )
}

// ─── Module section header ─────────────────────────────────────────────────────
function ModuleSection({ module, tables, collapsed, onToggle, onNavigate, onGenerate, onDelete, onPreview, onCopyVariant, onOpenNew, generating }) {
  const pal       = getPalette(module.code)
  const generated = tables.filter(t => t.is_generated).length
  const pending   = tables.length - generated

  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden shadow-sm">

      {/* ── Section header ── */}
      <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-slate-100">
        <div className="flex items-center gap-3">
          {/* Colour dot */}
          <div className={`w-3 h-3 rounded-full flex-shrink-0 ${pal.dot}`} />

          {/* Module name + code */}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
                {module.name || module.code}
              </h2>
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${pal.badge}`}>
                {module.code}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {tables.length} form{tables.length !== 1 ? 's' : ''}
              {generated > 0 && <span className="text-green-600 ml-1.5">· {generated} generated</span>}
              {pending   > 0 && <span className="text-amber-600 ml-1">· {pending} pending</span>}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Add form to this module */}
          <button
            onClick={() => onOpenNew(module.code)}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-600 hover:bg-indigo-50 transition-colors font-medium"
          >
            <Plus className="h-3.5 w-3.5" /> Add Form
          </button>

          {/* Collapse toggle */}
          <button
            onClick={onToggle}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* ── Table rows ── */}
      {!collapsed && (
        <table className="min-w-full bg-white">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-100">
              <th className="px-5 py-2.5 text-xs font-semibold text-slate-500 text-left">Table</th>
              <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-left">Code</th>
              <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-center w-24">Columns</th>
              <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-center w-32">Status</th>
              <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-right w-40">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {tables.map(t => (
              <tr key={t.table_code} className="hover:bg-slate-50 transition-colors">
                {/* Name + subtitle */}
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg leading-none">{t.icon || '📋'}</span>
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-medium text-slate-800">{t.display_name}</p>
                        {(() => {
                          const _kind = String(t.form_kind || '').toUpperCase()
                              || ((t.source_tables || [])[0]?.startsWith?.('master_') || CORE_MASTERS_LIST.has((t.source_tables || [])[0]) ? 'MASTER' : 'TRANSACTION')
                          if (_kind === 'MASTER') return (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                              📚 Master
                            </span>
                          )
                          if (_kind === 'REPORT') return (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
                              📈 Report
                            </span>
                          )
                          return null
                        })()}
                        {t.form_type === 'HEAD_LINES' && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                            <Layers className="h-2.5 w-2.5" /> H+L
                          </span>
                        )}
                        {t.form_type === 'WIZARD' && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                            ⚙ Wizard
                          </span>
                        )}
                        {t.form_type === 'TABBED' && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            ⬜ Tabbed
                          </span>
                        )}
                        {t.form_type === 'SHUTTLE' && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                            ⇌ Shuttle
                          </span>
                        )}
                        {t.base_table_code && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                            ⚡ Variant
                          </span>
                        )}
                        {t.is_backend_only && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-300">
                            <EyeOff className="h-2.5 w-2.5" /> Backend Only
                          </span>
                        )}
                        {t.base_table_code && Object.entries(t.fixed_filters || {}).map(([k, v]: [string, any]) => (
                          <span key={k} className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200">
                            {k}={v}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-slate-400 font-mono">
                        {t.base_table_code
                          ? <>variant of <span className="text-indigo-400">{t.base_table_code}</span></>
                          : `form_${t.table_code}`}
                      </p>
                    </div>
                  </div>
                </td>

                {/* Code chip */}
                <td className="px-4 py-3">
                  <code className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600 font-mono">
                    {t.table_code}
                  </code>
                </td>

                {/* Column count */}
                <td className="px-4 py-3 text-center">
                  <span className="text-sm font-semibold text-slate-700">{t.column_count}</span>
                </td>

                {/* Status */}
                <td className="px-4 py-3 text-center">
                  {t.is_backend_only ? (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded-full font-medium">
                      <EyeOff className="h-3 w-3" /> Backend Only
                    </span>
                  ) : t.is_generated ? (
                    <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full font-medium">
                      <CheckCircle className="h-3 w-3" /> Generated
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-medium">
                      <Clock className="h-3 w-3" /> Pending
                    </span>
                  )}
                </td>

                {/* Action buttons */}
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-0.5">
                    <button onClick={() => onPreview(t.table_code)}
                      className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                      title="Preview SQL">
                      <Eye className="h-4 w-4" />
                    </button>
                    <button onClick={() => onNavigate(t.table_code)}
                      className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      title="Edit columns">
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button onClick={() => onNavigate(t.table_code, null, true)}
                      className="p-1.5 text-slate-400 hover:text-violet-600 hover:bg-violet-50 rounded-lg transition-colors"
                      title="Form Builder">
                      <Layout className="h-4 w-4" />
                    </button>
                    <button onClick={() => onGenerate(t.table_code)}
                      disabled={generating === t.table_code}
                      className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-40"
                      title="Generate / Regenerate">
                      <Zap className={`h-4 w-4 ${generating === t.table_code ? 'animate-pulse text-green-500' : ''}`} />
                    </button>
                    {t.base_table_code && (
                      <button
                        onClick={() => onCopyVariant(t)}
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                        title="Copy Variant — same base form, new fixed value">
                        <Copy className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      onClick={() => { if (window.confirm(`Delete "${t.display_name}"?`)) onDelete(t.table_code) }}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Delete">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function TableList() {
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [generating, setGenerating]       = useState<any>(null)
  const [genResult,  setGenResult]        = useState<any>(null)
  const [sqlPreview, setSqlPreview]       = useState<any>(null)
  const [activeModule, setActiveModule]   = useState('ALL')
  const [kindFilter, setKindFilter]       = useState<'ALL' | 'MASTER' | 'TRANSACTION' | 'REPORT'>('ALL')
  const [collapsed,  setCollapsed]        = useState<any>({})
  const [showNewModal, setShowNewModal]   = useState(false)
  const [newModalPreset, setNewModalPreset] = useState('')
  const [search, setSearch]               = useState('')
  const [creating, setCreating]           = useState(false)

  const handleCreateForm = useCallback(async (data) => {
    const { _cols_to_import = [], workflow_code, active_stages = [], ...formData } = data
    setCreating(true)
    try {
      const saved = await adminApi.createTable(formData)
      qc.invalidateQueries({ queryKey: ['admin-tables'] })
      // A newly-created MASTER form must show up in the Field Library + Column Editor
      // reference-target pickers on the next open — bust the downstream caches now.
      if (String(formData.form_kind || '').toUpperCase() === 'MASTER') {
        qc.invalidateQueries({ queryKey: ['master-tables'] })
      }
      qc.invalidateQueries({ queryKey: ['source-tables'] })

      // Attach workflow + stages if chosen in the Workflow step
      if (workflow_code) {
        try { await adminApi.setFormWorkflow(saved.table_code, { workflow_code, active_stages }) }
        catch { /* non-fatal — can be set later from the form header */ }
      }

      // For HEAD_LINES: columns from the first source table go to HEAD,
      // columns from any other source table go to the LINES sub-table.
      const headSourceTable = (formData.source_tables || [])[0]
      const linesCode = saved.form_type === 'HEAD_LINES'
        ? `${saved.table_code}_lines`
        : null

      for (const col of _cols_to_import) {
        const targetTc = (linesCode && col.table_name !== headSourceTable)
          ? linesCode
          : saved.table_code
        try {
          await adminApi.addColumn(targetTc, {
            column_code:  col.column_name,
            column_label: col.column_name.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
            data_type:    col.data_type,
            source_table: col.table_name,
            section_name: col.section || undefined,
            is_required:  col.is_nullable === false,
          })
        } catch { /* skip duplicates silently */ }
      }
      toast.success(`Form "${saved.display_name}" created with ${_cols_to_import.length} column${_cols_to_import.length !== 1 ? 's' : ''} imported`)
      setShowNewModal(false)
      navigate(`/admin/table-designer/${saved.table_code}/builder`)
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Failed to create form')
    } finally {
      setCreating(false)
    }
  }, [navigate, qc])

  // ── Data ──────────────────────────────────────────────────────────────────
  const { data: tables = [], isLoading } = useQuery({
    queryKey: ['admin-tables'],
    queryFn: adminApi.listTables,
  })

  const { data: allModules = [] } = useQuery({
    queryKey: ['modules-all'],
    queryFn:  adminApi.getAllModules,
  })

  // ── Mutations ──────────────────────────────────────────────────────────────
  const generateMutation = useMutation({
    mutationFn: (code: any) => adminApi.generate(code),
    onMutate:   (code) => setGenerating(code),
    onSuccess:  (result) => {
      setGenResult(result)
      setGenerating(null)
      qc.invalidateQueries({ queryKey: ['admin-tables'] })
    },
    onError: (err: any) => {
      setGenerating(null)
      alert(err.response?.data?.detail || 'Generation failed')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: adminApi.deleteTable,
    onSuccess:  () => qc.invalidateQueries({ queryKey: ['admin-tables'] }),
    onError:    (err: any) => alert(err.response?.data?.detail || 'Delete failed'),
  })

  // ── Helpers ────────────────────────────────────────────────────────────────
  const handlePreview = async (tableCode) => {
    try {
      const res = await adminApi.previewSql(tableCode)
      setSqlPreview({ tableCode, sql: res.sql })
    } catch {
      setSqlPreview({ tableCode, sql: '-- Could not generate preview' })
    }
  }

  const handleNavigate = (tableCode, presetModule, openBuilder) => {
    if (tableCode === 'new') {
      navigate('/admin/table-designer/new', { state: { module_code: presetModule } })
    } else if (openBuilder) {
      navigate(`/admin/table-designer/${tableCode}/builder`)
    } else {
      navigate(`/admin/table-designer/${tableCode}`)
    }
  }

  // Copy a variant form — open "New Form" pre-filled with the same base + same fixed filter
  // keys/values so the user only needs to change the value (and give it a new code/name)
  const handleCopyVariant = (sourceTable) => {
    navigate('/admin/table-designer/new', {
      state: {
        module_code: sourceTable.module_code,
        copy_from: {
          base_table_code: sourceTable.base_table_code,
          fixed_filters:   sourceTable.fixed_filters || {},
          module_code:     sourceTable.module_code,
        },
      },
    })
  }

  const toggleCollapse = (code) =>
    setCollapsed(prev => ({ ...prev, [code]: !prev[code] }))

  // ── Grouping ───────────────────────────────────────────────────────────────
  // Build a module lookup from allModules (for display names)
  const moduleMeta: any = {}
  allModules.forEach(m => {
    const code = m.module_code || m.code
    moduleMeta[code] = { code, name: m.module_name || m.name || code }
  })

  // Kind normally comes from cfg_gen_tables.form_kind, but for older forms saved before
  // the field existed we fall back to inferring from the physical table name.
  const kindOfForm = (t: any): 'MASTER' | 'TRANSACTION' | 'REPORT' => {
    const raw = String(t.form_kind || '').toUpperCase()
    if (raw === 'MASTER' || raw === 'TRANSACTION' || raw === 'REPORT') return raw as any
    const src = (t.source_tables || [])[0] || ''
    if (String(src).startsWith('master_') || CORE_MASTERS_LIST.has(src)) return 'MASTER'
    return 'TRANSACTION'
  }

  // Filter by search term + kind
  const searchLower = search.trim().toLowerCase()
  const filteredTables = tables
    .filter(t => !searchLower
      || t.display_name?.toLowerCase().includes(searchLower)
      || t.table_code?.toLowerCase().includes(searchLower))
    .filter(t => kindFilter === 'ALL' || kindOfForm(t) === kindFilter)

  const kindCount = {
    MASTER:      tables.filter(t => kindOfForm(t) === 'MASTER').length,
    TRANSACTION: tables.filter(t => kindOfForm(t) === 'TRANSACTION').length,
    REPORT:      tables.filter(t => kindOfForm(t) === 'REPORT').length,
  }

  // Group tables by module_code
  const grouped: any = {}
  filteredTables.forEach(t => {
    const mc = t.module_code || 'OTHER'
    if (!grouped[mc]) grouped[mc] = []
    grouped[mc].push(t)
  })

  // Sorted module list: modules with tables in alphabetical order
  const moduleOrder = Object.keys(grouped).sort()

  // Filtered based on active tab
  const visibleModules = activeModule === 'ALL'
    ? moduleOrder
    : moduleOrder.filter(mc => mc === activeModule)

  // Summary stats (always from full list, not filtered)
  const totalGenerated = tables.filter(t => t.is_generated).length
  const totalPending   = tables.length - totalGenerated

  return (
    <div className="min-h-full">
      <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4 sm:px-6 py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white/20 rounded-xl flex items-center justify-center">
              <Layers className="h-4 w-4 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white tracking-tight">Form Designer</h1>
              <p className="text-indigo-200 text-sm mt-1">
                {tables.length} form{tables.length !== 1 ? 's' : ''} · {moduleOrder.length} module{moduleOrder.length !== 1 ? 's' : ''}
                {totalGenerated > 0 && <span className="text-white/80 ml-2">· {totalGenerated} generated</span>}
                {totalPending   > 0 && <span className="text-amber-200 ml-1">· {totalPending} pending</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Search bar */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/60 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search forms…"
                className="pl-8 pr-3 py-1.5 text-sm bg-white/15 text-white placeholder-white/50 border border-white/25 rounded-lg focus:outline-none focus:bg-white/25 w-44 transition-all"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/60 hover:text-white">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <TourButton pageKey="table-designer" />
            <button
              onClick={() => { setNewModalPreset(''); setShowNewModal(true) }}
              className="bg-white text-indigo-700 hover:bg-indigo-50 px-4 py-2 rounded-lg text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5"
            >
              <Plus className="h-4 w-4" /> New Form
            </button>
          </div>
        </div>
      </div>
      <div className="p-3 sm:p-6 max-w-6xl">

      {/* ── Kind filter tabs (Master / Transaction / Report) ─────────────────── */}
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mr-1">Kind</span>
        {[
          { val: 'ALL' as const,         label: 'All',         icon: '',   count: tables.length },
          { val: 'MASTER' as const,      label: 'Masters',     icon: '📚', count: kindCount.MASTER },
          { val: 'TRANSACTION' as const, label: 'Transactions',icon: '💼', count: kindCount.TRANSACTION },
          { val: 'REPORT' as const,      label: 'Reports',     icon: '📈', count: kindCount.REPORT },
        ].map(opt => {
          const active = kindFilter === opt.val
          return (
            <button key={opt.val}
              onClick={() => setKindFilter(opt.val)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                active
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-500 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
              }`}
            >
              {opt.icon && <span>{opt.icon}</span>}
              {opt.label}
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
              }`}>{opt.count}</span>
            </button>
          )
        })}
      </div>

      {/* ── Module filter tabs ───────────────────────────────────────────────── */}
      {moduleOrder.length > 1 && (
        <div className="flex items-center gap-2 mb-5 flex-wrap">
          {/* All tab */}
          <button
            onClick={() => setActiveModule('ALL')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
              activeModule === 'ALL'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-500 border-slate-200 hover:border-slate-400 hover:text-slate-700'
            }`}
          >
            All
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
              activeModule === 'ALL' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
            }`}>{filteredTables.length}</span>
          </button>

          {/* Per-module tabs */}
          {moduleOrder.map(mc => {
            const pal   = getPalette(mc)
            const count = grouped[mc].length
            const active = activeModule === mc
            return (
              <button key={mc}
                onClick={() => setActiveModule(mc)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                  active
                    ? `${pal.badge} border-current`
                    : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-700'
                }`}
              >
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${pal.dot}`} />
                {moduleMeta[mc]?.name || mc}
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                  active ? 'bg-white/40' : 'bg-slate-100 text-slate-400'
                }`}>{count}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* ── Gen result banner ────────────────────────────────────────────────── */}
      {genResult && (
        <div className="mb-5 p-4 bg-green-50 border border-green-200 rounded-xl">
          <p className="text-sm font-semibold text-green-800 mb-2">✅ Generated successfully</p>
          <ul className="text-xs text-green-700 space-y-0.5">
            {genResult.files?.map((f, i) => <li key={i}>• {f}</li>)}
          </ul>
          {genResult.errors?.length > 0 && (
            <ul className="text-xs text-amber-700 mt-2">
              {genResult.errors.map((e, i) => <li key={i}>⚠ {e}</li>)}
            </ul>
          )}
          <button onClick={() => setGenResult(null)} className="mt-2 text-xs text-green-600 underline">
            Dismiss
          </button>
        </div>
      )}

      {/* ── Content ──────────────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="text-slate-400 text-sm p-12 text-center">Loading…</div>
      ) : tables.length === 0 ? (
        <div className="card p-16 text-center">
          <Layers className="h-12 w-12 text-slate-200 mx-auto mb-4" />
          <p className="text-slate-500 font-medium mb-1">No tables defined yet</p>
          <p className="text-slate-400 text-sm mb-6">Create your first form schema to get started.</p>
          <button onClick={() => { setNewModalPreset(''); setShowNewModal(true) }} className="btn-primary">
            Create first table
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleModules.length === 0 && searchLower && (
            <div className="card p-12 text-center">
              <Search className="h-10 w-10 text-slate-200 mx-auto mb-3" />
              <p className="text-slate-500 font-medium">No forms match "{search}"</p>
              <button onClick={() => setSearch('')} className="mt-3 text-sm text-indigo-500 hover:text-indigo-700 underline">Clear search</button>
            </div>
          )}
          {visibleModules.map(mc => (
            <ModuleSection
              key={mc}
              module={moduleMeta[mc] || { code: mc, name: mc }}
              tables={grouped[mc]}
              collapsed={searchLower ? false : !!collapsed[mc]}
              onToggle={() => toggleCollapse(mc)}
              onNavigate={handleNavigate}
              onOpenNew={(mc) => { setNewModalPreset(mc); setShowNewModal(true) }}
              onGenerate={(code) => generateMutation.mutate(code)}
              onDelete={(code) => deleteMutation.mutate(code)}
              onPreview={handlePreview}
              onCopyVariant={handleCopyVariant}
              generating={generating}
            />
          ))}
        </div>
      )}

      {/* ── New Form Setup Modal ─────────────────────────────────────────────── */}
      {showNewModal && (
        <NewFormModal
          modules={allModules}
          presetModule={newModalPreset}
          onClose={() => !creating && setShowNewModal(false)}
          onNext={handleCreateForm}
          creating={creating}
        />
      )}

      {/* ── SQL Preview Modal ─────────────────────────────────────────────────── */}
      {sqlPreview && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-semibold text-slate-800">SQL Preview</h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">form_{sqlPreview.tableCode}</p>
              </div>
              <button onClick={() => setSqlPreview(null)}
                className="text-slate-400 hover:text-slate-600 text-xl leading-none">✕</button>
            </div>
            <pre className="p-5 text-xs text-green-400 font-mono bg-slate-950 overflow-auto max-h-96 rounded-b-xl whitespace-pre-wrap">
              {sqlPreview.sql}
            </pre>
          </div>
        </div>
      )}
      </div>
    </div>
  )
}
