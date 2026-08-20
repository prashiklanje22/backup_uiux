import React, { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Plus, Pencil, Trash2, ChevronDown, ChevronRight, RotateCcw,
  Eye, Hash, AlertTriangle, CheckCircle2, Loader2, X, RefreshCw,
  Lock, Unlock, History, SlidersHorizontal, Database, Shield,
  TrendingUp, Zap, Search, Check,
} from 'lucide-react'
import { docSeriesApi } from '../../core/api/docSeriesApi'
import client from '../../core/api/client'
import { useAuth } from '../../core/auth/AuthContext'
import SearchableSelect from '../../components/SearchableSelect'

// ─── Constants ────────────────────────────────────────────────────────────────

const RESET_PERIODS = [
  { value: 'NEVER',          label: 'Never (continuous)' },
  { value: 'MONTHLY',        label: 'Monthly' },
  { value: 'YEARLY',         label: 'Yearly' },
  { value: 'FINANCIAL_YEAR', label: 'Financial Year' },
]

const SCOPE_LEVELS = [
  { value: 'TENANT', label: 'Organisation-wide' },
  { value: 'ENTITY', label: 'Entity' },
  { value: 'BRANCH', label: 'Branch' },
]

const PERIOD_FORMATS = [
  { value: 'YYYY-MM',   label: 'YYYY-MM  (2025-06)' },
  { value: 'YYYY',      label: 'YYYY  (2025)' },
  { value: 'YY-YY',     label: 'YY-YY  (25-26, FY)' },
  { value: 'YYYY-YYYY', label: 'YYYY-YYYY  (2025-2026, FY)' },
]

const SEPARATORS = [
  { value: '/', label: 'Slash  /' },
  { value: '-', label: 'Dash  -' },
  { value: '_', label: 'Underscore  _' },
  { value: '.', label: 'Dot  .' },
  { value: '', label: 'None' },
]

const CUSTOM_FIELD_POSITIONS = [
  { value: 'AFTER_PREFIX', label: 'After prefix  (PO / ‹field› / 2025-26 / 00001)' },
  { value: 'AFTER_PERIOD', label: 'Before number  (PO / 2025-26 / ‹field› / 00001)' },
]

const SCOPE_COLOR = {
  BRANCH: 'bg-violet-50 text-violet-700 border-violet-200',
  ENTITY: 'bg-blue-50 text-blue-700 border-blue-200',
  TENANT: 'bg-slate-100 text-slate-600 border-slate-200',
}

const RESET_LABEL = {
  NEVER:          'Continuous',
  MONTHLY:        'Monthly',
  YEARLY:         'Yearly',
  FINANCIAL_YEAR: 'Financial Year',
}

const EMPTY = {
  tenant_id: '',
  series_name: '',
  trans_type_code: '',
  form_code: '',
  prefix: '',
  separator: '/',
  zero_padding: 5,
  start_from: 1,
  reset_period: 'FINANCIAL_YEAR',
  fy_start_month: 4,
  reset_day: 1,
  include_period_in_no: true,
  period_format: 'YYYY-MM',
  custom_field_code: '',
  custom_field_position: 'AFTER_PERIOD',
  custom_field_ref_column: '',
  scope_level: 'TENANT',
  scope_entity_id: '',
  scope_branch_id: '',
  target_column: '',
  series_mode: 'SEQUENCE',
  is_active: true,
  series_status: 'ACTIVE',
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function Skeleton({ className = '' }) {
  return <div className={`animate-pulse bg-slate-200 rounded ${className}`} />
}

function buildPreview(f) {
  const pad = String(f.start_from || 1).padStart(f.zero_padding || 5, '0')
  // MAX+1 writes the raw padded integer only (no prefix / period / custom segment).
  if ((f.series_mode || 'SEQUENCE').toUpperCase() === 'MAX_PLUS_ONE') return pad
  if (!f.prefix) return ''
  const sep = f.separator ?? '/'
  const now = new Date()
  let period = ''
  if (f.include_period_in_no && f.reset_period !== 'NEVER') {
    if (f.reset_period === 'MONTHLY') {
      // roll the displayed month back one if we're before the reset day
      let y = now.getFullYear(), m = now.getMonth() + 1
      const rd = Number(f.reset_day) || 1
      if (rd > 1 && now.getDate() < rd) { m -= 1; if (m === 0) { m = 12; y -= 1 } }
      period = f.period_format === 'YYYY' ? String(y) : `${y}-${String(m).padStart(2, '0')}`
    } else if (f.reset_period === 'YEARLY') {
      period = String(now.getFullYear())
    } else if (f.reset_period === 'FINANCIAL_YEAR') {
      const fy = now.getMonth() + 1 >= (f.fy_start_month || 4) ? now.getFullYear() : now.getFullYear() - 1
      period = f.period_format === 'YYYY-YYYY'
        ? `${fy}-${fy + 1}`
        : `${String(fy).slice(-2)}-${String(fy + 1).slice(-2)}`
    }
  }
  const cf = f.custom_field_code ? `‹${f.custom_field_code}›` : ''
  const segs = [f.prefix]
  if (cf && f.custom_field_position === 'AFTER_PREFIX') segs.push(cf)
  if (period) segs.push(period)
  if (cf && f.custom_field_position !== 'AFTER_PREFIX') segs.push(cf)
  segs.push(pad)
  return segs.join(sep)
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DocumentSeries() {
  const qc = useQueryClient()
  const [moduleFilter, setModule] = useState('')
  const [formFilter, setFormF]    = useState('')
  const [modalOpen, setModal]     = useState(false)
  const [editing, setEditing]     = useState<any>(null)
  const [expandedId, setExpanded] = useState<any>(null)
  const [counters, setCounters]   = useState<any[]>([])

  // ── Data ──
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['doc-series'],
    queryFn:  docSeriesApi.list,
    staleTime: 30_000,
  })

  const { data: tCodes = [] } = useQuery({
    queryKey: ['t-codes-all'],
    queryFn:  () => client.get('/master-crud/t-codes').then(r => r.data),
    staleTime: 120_000,
  })

  const { data: forms = [] } = useQuery({
    queryKey: ['doc-series-forms'],
    queryFn:  docSeriesApi.listForms,
    staleTime: 120_000,
  })

  const modules = [...new Set(forms.map(f => f.module_code).filter(Boolean))].sort()

  const filteredForms = moduleFilter
    ? forms.filter(f => f.module_code === moduleFilter)
    : forms

  const filteredRows = rows.filter(r => {
    if (formFilter && r.form_code !== formFilter) return false
    if (moduleFilter) {
      const f = forms.find(x => x.form_code === r.form_code)
      if (!f || f.module_code !== moduleFilter) return false
    }
    return true
  })

  const getFormLabel = (code) => forms.find(f => f.form_code === code)?.display_name || code

  // ── Mutations ──
  const deleteMut = useMutation({
    mutationFn: docSeriesApi.remove,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['doc-series'] }),
  })

  const toggleCounters = async (id) => {
    if (expandedId === id) { setExpanded(null); return }
    const data = await docSeriesApi.listCounters(id)
    setCounters(data)
    setExpanded(id)
  }

  const openCreate = () => { setEditing(null); setModal(true) }
  const openEdit   = (row) => { setEditing(row); setModal(true) }

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-5">

      {/* ── Header ── */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-200">
            <Hash className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800 tracking-tight">Document Series</h1>
            <p className="text-xs text-slate-400 mt-0.5">Auto-generated record numbers per form, per scope</p>
          </div>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all shadow-sm shadow-indigo-200 active:scale-95"
        >
          <Plus className="h-4 w-4" />
          New Series
        </button>
      </div>

      {/* ── Stats strip ── */}
      {!isLoading && rows.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Total Series', value: rows.length, icon: Database, color: 'text-indigo-600 bg-indigo-50' },
            { label: 'Active', value: rows.filter(r => r.is_active).length, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
            { label: 'In Use (Locked)', value: rows.filter(r => r.is_locked).length, icon: Lock, color: 'text-amber-600 bg-amber-50' },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-xl ring-1 ring-slate-200/60 px-4 py-3 flex items-center gap-3">
              <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${s.color}`}>
                <s.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{s.label}</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">{s.value}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Filter bar ── */}
      <div className="bg-white rounded-2xl ring-1 ring-slate-200/60 px-5 py-4">
        <div className="flex items-end gap-4 flex-wrap">
          <div className="flex items-center gap-2 self-end pb-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Filter</span>
          </div>

          {/* Module */}
          <div className="flex flex-col gap-1 min-w-[180px]">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1">Module</label>
            <SearchableSelect
              value={moduleFilter}
              onChange={v => { setModule(v); setFormF('') }}
              options={[{ value: '', label: 'All Modules' }, ...modules.map(m => ({ value: m, label: m }))]}
              placeholder="All Modules"
            />
          </div>

          {/* Form */}
          <div className="flex flex-col gap-1 min-w-[220px]">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1">Form</label>
            <SearchableSelect
              value={formFilter}
              onChange={v => setFormF(v)}
              options={[{ value: '', label: 'All Forms' }, ...filteredForms.map(f => ({ value: f.form_code, label: f.display_name, hint: f.module_code }))]}
              placeholder="All Forms"
            />
          </div>

          {(moduleFilter || formFilter) && (
            <button
              onClick={() => { setModule(''); setFormF('') }}
              className="flex items-center gap-1.5 self-end mb-0.5 px-3 py-2 text-xs font-semibold text-slate-500 hover:text-red-600 border border-slate-200 hover:border-red-200 hover:bg-red-50 rounded-xl transition-all"
            >
              <RotateCcw className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* ── Table ── */}
      <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/60 overflow-hidden">

        {/* Meta bar */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center gap-3">
            {isLoading ? <Skeleton className="h-5 w-24" /> : (
              <>
                <span className="text-xs font-semibold text-slate-600">
                  {filteredRows.length} {filteredRows.length === 1 ? 'series' : 'series'}
                </span>
                {filteredRows.filter(r => r.is_active).length > 0 && (
                  <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium px-2 py-0.5 bg-emerald-50 rounded-full">
                    <CheckCircle2 className="h-3 w-3" />
                    {filteredRows.filter(r => r.is_active).length} active
                  </span>
                )}
              </>
            )}
          </div>
          <button
            onClick={() => qc.invalidateQueries({ queryKey: ['doc-series'] })}
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
            title="Refresh"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr className="border-b border-slate-100">
                {['Form', 'T-Code', 'Number Format', 'Scope', 'Reset', 'Target Col', 'Max Used', 'Start', 'Status', ''].map(h => (
                  <th key={h} className="px-3 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>

            {isLoading ? (
              <tbody>
                {Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    {Array.from({ length: 9 }).map((_, j) => (
                      <td key={j} className="px-3 py-3"><Skeleton className="h-3.5 w-16" /></td>
                    ))}
                    <td className="px-3 py-3"><Skeleton className="h-7 w-14 ml-auto" /></td>
                  </tr>
                ))}
              </tbody>
            ) : filteredRows.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={10} className="py-20 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="h-14 w-14 rounded-2xl bg-slate-100 flex items-center justify-center">
                        <Hash className="h-7 w-7 text-slate-300" />
                      </div>
                      <p className="text-sm font-medium text-slate-400">No series configured</p>
                      <p className="text-xs text-slate-300">Click "New Series" to create one</p>
                      <button
                        onClick={openCreate}
                        className="mt-1 px-4 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors"
                      >
                        + New Series
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            ) : (
              <tbody>
                {filteredRows.map((row, idx) => (
                  <React.Fragment key={row.id}>
                    <tr className={`group border-b border-slate-50 transition-colors duration-100 hover:bg-indigo-50/40 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}`}>

                      {/* Form */}
                      <td className="px-3 py-2.5">
                        <p className="text-xs font-semibold text-slate-800 whitespace-nowrap">{getFormLabel(row.form_code)}</p>
                        <p className="text-[10px] font-mono text-slate-400 mt-0.5">{row.form_code}</p>
                      </td>

                      {/* T-Code */}
                      <td className="px-3 py-2.5">
                        {row.trans_type_code
                          ? <span className="inline-flex items-center text-[10px] font-bold font-mono text-violet-700 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded-lg">{row.trans_type_code}</span>
                          : <span className="text-slate-300">—</span>}
                      </td>

                      {/* Number format preview */}
                      <td className="px-3 py-2.5">
                        <span className="font-mono text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-100 whitespace-nowrap">
                          {row.prefix}{row.separator}
                          {row.include_period_in_no && row.reset_period !== 'NEVER' ? '‹period›' + row.separator : ''}
                          {'0'.repeat(Math.min(row.zero_padding, 5))}
                        </span>
                      </td>

                      {/* Scope */}
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex text-[10px] font-semibold border px-1.5 py-0.5 rounded-full whitespace-nowrap ${SCOPE_COLOR[row.scope_level] || SCOPE_COLOR.TENANT}`}>
                          {row.scope_level}
                        </span>
                      </td>

                      {/* Reset */}
                      <td className="px-3 py-2.5">
                        <span className="text-[11px] text-slate-600 whitespace-nowrap">{RESET_LABEL[row.reset_period] || row.reset_period}</span>
                      </td>

                      {/* Target column */}
                      <td className="px-3 py-2.5">
                        {row.target_column
                          ? <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded whitespace-nowrap">{row.target_column}</span>
                          : <span className="text-slate-300 text-xs">—</span>}
                      </td>

                      {/* Max used */}
                      <td className="px-3 py-2.5">
                        {row.max_used != null
                          ? <span className="inline-flex items-center gap-1 text-[11px] font-bold font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-lg">
                              <TrendingUp className="h-3 w-3" />
                              {row.max_used}
                            </span>
                          : <span className="text-[10px] text-slate-300 italic">not started</span>}
                      </td>

                      {/* Start From */}
                      <td className="px-3 py-2.5">
                        <span className="font-mono text-[11px] font-semibold text-slate-600">{row.start_from}</span>
                      </td>

                      {/* Status */}
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1 flex-wrap">
                          {row.is_locked
                            ? <span title="Locked — in use, config frozen" className="flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full whitespace-nowrap">
                                <Lock className="h-2.5 w-2.5" /> Locked
                              </span>
                            : <span className="flex items-center gap-1 text-[10px] text-slate-400">
                                <Unlock className="h-2.5 w-2.5" />
                              </span>}
                          {(() => {
                            const st = row.series_status || (row.is_active ? 'ACTIVE' : 'INACTIVE')
                            const cfg = st === 'WINDING_DOWN'
                              ? { label: 'Winding down', cls: 'text-amber-700 bg-amber-50 border-amber-200' }
                              : st === 'INACTIVE'
                                ? { label: 'Inactive', cls: 'text-slate-500 bg-slate-100 border-slate-200' }
                                : { label: 'Active', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' }
                            return (
                              <span title={st === 'WINDING_DOWN' ? 'Soft — generates until the current period ends, then stops' : undefined}
                                className={`text-[10px] font-semibold border px-1.5 py-0.5 rounded-full whitespace-nowrap ${cfg.cls}`}>
                                {cfg.label}
                              </span>
                            )
                          })()}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => toggleCounters(row.id)}
                            title="Counter history"
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-100 rounded-lg transition-colors"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => openEdit(row)}
                            title={row.is_locked ? 'Locked — only Active can change' : 'Edit'}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-100 rounded-lg transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {!row.is_locked && (
                            <button
                              onClick={() => deleteMut.mutate(row.id)}
                              title="Delete"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Counters row */}
                    {expandedId === row.id && (
                      <tr className="bg-indigo-50/30">
                        <td colSpan={10} className="px-0 py-0 border-b border-indigo-100">
                          <CountersPanel
                            counters={counters}
                            seriesId={row.id}
                            startFrom={row.start_from}
                            onClose={() => setExpanded(null)}
                            onReset={async (pid) => {
                              await docSeriesApi.resetCounter(row.id, pid, 'manual reset')
                              const data = await docSeriesApi.listCounters(row.id)
                              setCounters(data)
                            }}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            )}
          </table>
        </div>
      </div>

      {/* ── Modal ── */}
      {modalOpen && (
        <SeriesModal
          editing={editing}
          tCodes={tCodes}
          forms={forms}
          modules={modules}
          onClose={() => setModal(false)}
          onSaved={() => {
            setModal(false)
            qc.invalidateQueries({ queryKey: ['doc-series'] })
          }}
        />
      )}
    </div>
  )
}

// ─── Counters panel ───────────────────────────────────────────────────────────

function CountersPanel({ counters, onClose, onReset }: any) {
  return (
    <div className="px-6 py-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <History className="h-3.5 w-3.5 text-indigo-500" />
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Period Counters</span>
        </div>
        <button onClick={onClose} className="p-1 text-slate-300 hover:text-slate-500 rounded transition-colors">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {counters.length === 0 ? (
        <p className="text-xs text-slate-400 italic py-2">No counters yet — numbers have not been generated for this series.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead>
              <tr className="border-b border-indigo-100">
                {['Period', 'Sequence Name', 'Max Used', 'Last Reset', ''].map(h => (
                  <th key={h} className="pb-2 pr-8 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {counters.map(c => (
                <tr key={c.id} className="border-b border-indigo-50 last:border-0">
                  <td className="py-2 pr-8">
                    <span className="font-mono font-semibold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded">{c.period_key}</span>
                  </td>
                  <td className="py-2 pr-8">
                    <span className="font-mono text-slate-500">{c.seq_name}</span>
                  </td>
                  <td className="py-2 pr-8">
                    <span className="font-mono font-bold text-emerald-700">{c.last_value ?? '—'}</span>
                  </td>
                  <td className="py-2 pr-8 text-slate-400">
                    {c.reset_at ? new Date(c.reset_at).toLocaleString() : '—'}
                  </td>
                  <td className="py-2">
                    <button
                      onClick={() => onReset(c.period_key)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors"
                    >
                      Reset
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── Series Modal ─────────────────────────────────────────────────────────────

function SeriesModal({ editing, tCodes, forms, modules, onClose, onSaved }) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const isSuperAdmin = user?.is_superuser === true
  const isEdit   = !!editing
  const isLocked = editing?.is_locked ?? false

  const [form, setForm]     = useState(EMPTY)
  const [err, setErr]       = useState('')
  const [formModule, setFormModule] = useState('')   // module filter for the Form dropdown

  const { data: tenants = [] } = useQuery({
    queryKey: ['doc-series-tenants'],
    queryFn:  docSeriesApi.listTenants,
    enabled:  isSuperAdmin,
    staleTime: 120_000,
  })

  // Columns of the selected form — used for target column + custom field pickers
  const { data: formColumns = [] } = useQuery({
    queryKey: ['doc-series-columns', form.form_code],
    queryFn:  () => docSeriesApi.listColumns(form.form_code),
    enabled:  !!form.form_code,
    staleTime: 60_000,
  })

  // ── Dropdown option lists (module → form cascade, all searchable) ──
  const moduleOptions = [
    { value: '', label: 'All modules' },
    ...[...new Set((forms || []).map(f => f.module_code).filter(Boolean))].sort()
      .map(m => ({ value: m, label: m })),
  ]
  const formsForModule = formModule ? (forms || []).filter(f => f.module_code === formModule) : (forms || [])
  const formOptions   = formsForModule.map(f => ({ value: f.form_code, label: f.display_name, hint: f.module_code }))
  const tenantOptions = tenants.map(t => ({ value: String(t.tenant_id), label: `[${t.tenant_code}] ${t.tenant_name}` }))
  const tCodeOptions  = [{ value: '', label: '— None —' }, ...tCodes.map(t => ({ value: t.trans_type_code, label: `${t.trans_type_code} — ${t.trans_type_name}` }))]
  // Custom field can embed ANY column's value; target column must hold a string
  const columnOptions     = formColumns.map(c => ({ value: c.column_code, label: c.column_label, hint: c.column_code }))
  const textColumnOptions = formColumns.filter(c => c.is_text !== false).map(c => ({ value: c.column_code, label: c.column_label, hint: c.column_code }))
  // Target column options — always include the currently-saved value so it shows
  // as selected even when it isn't in the fetched column list (e.g. record_number
  // or a system column). Without this the picker falls back to the placeholder,
  // which looks like it reset to default.
  const targetColumnOptions = (() => {
    const opts = [{ value: '', label: 'Default — record_number' }, ...textColumnOptions]
    const cur = form.target_column
    if (cur && !opts.some(o => String(o.value) === String(cur))) {
      opts.push({ value: cur, label: cur === 'record_number' ? 'Default — record_number' : cur, hint: cur })
    }
    return opts
  })()

  // Is the chosen custom field a reference/FK column? (drives the ref-column picker)
  const customFieldMeta = formColumns.find(c => c.column_code === form.custom_field_code)
  const customIsRef     = !!customFieldMeta?.is_ref

  // Columns of the referenced table (e.g. offices) for the ref-column picker
  const { data: refColData } = useQuery({
    queryKey: ['doc-series-ref-columns', form.form_code, form.custom_field_code],
    queryFn:  () => docSeriesApi.listRefColumns(form.form_code, form.custom_field_code),
    enabled:  !!form.form_code && !!form.custom_field_code && customIsRef,
    staleTime: 60_000,
  })
  const refColumnOptions = (refColData?.columns || []).map(c => ({ value: c.column_code, label: c.column_label, hint: c.column_code }))

  // preview
  const preview = buildPreview(form)

  useEffect(() => {
    if (editing) {
      setForm({
        tenant_id:            editing.tenant_id || '',
        series_name:          editing.series_name || '',
        trans_type_code:      editing.trans_type_code || '',
        form_code:            editing.form_code || '',
        prefix:               editing.prefix,
        separator:            editing.separator,
        zero_padding:         editing.zero_padding,
        start_from:           editing.start_from,
        reset_period:         editing.reset_period,
        fy_start_month:       editing.fy_start_month,
        reset_day:            editing.reset_day ?? 1,
        include_period_in_no: editing.include_period_in_no,
        period_format:        editing.period_format,
        custom_field_code:    editing.custom_field_code || '',
        custom_field_position: editing.custom_field_position || 'AFTER_PERIOD',
        custom_field_ref_column: editing.custom_field_ref_column || '',
        scope_level:          editing.scope_level,
        scope_entity_id:      editing.scope_entity_id || '',
        scope_branch_id:      editing.scope_branch_id || '',
        target_column:        editing.target_column || '',
        series_mode:          (editing.series_mode || 'SEQUENCE').toUpperCase(),
        is_active:            editing.is_active,
        series_status:        editing.series_status || (editing.is_active ? 'ACTIVE' : 'INACTIVE'),
      })
      // Preselect the module filter to the editing form's module
      const ef = (forms || []).find(f => f.form_code === editing.form_code)
      setFormModule(ef?.module_code || '')
    } else {
      setForm(EMPTY)
      setFormModule('')
    }
    setErr('')
  }, [editing, forms])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  // Locked series: only cosmetic fields stay editable (Series Name + Status)
  const disabled = (field) => isLocked && !['is_active', 'series_status', 'series_name'].includes(field)

  const saveMut = useMutation({
    mutationFn: (payload: any) => isEdit
      ? docSeriesApi.update(editing.id, payload)
      : docSeriesApi.create(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['doc-series'] })
      onSaved()
    },
    onError: (e: any) => setErr(e?.response?.data?.detail || 'Save failed'),
  })

  const handleSave = () => {
    setErr('')
    if (isSuperAdmin && !isEdit && !form.tenant_id) return setErr('Please select a tenant')
    if (!form.form_code) return setErr('Please select a form')
    if (!form.series_name?.trim()) return setErr('Series Name is required')
    const isMaxPlusOne = (form.series_mode || 'SEQUENCE').toUpperCase() === 'MAX_PLUS_ONE'
    // MAX+1 has no prefix — target column stores the raw padded integer only.
    if (!isMaxPlusOne) {
      if (!form.prefix.trim()) return setErr('Prefix is required')
      if (form.prefix.trim().length > 3) return setErr('Prefix must be at most 3 characters')
      if (!form.reset_period) return setErr('Reset period is required')
    }
    if (isMaxPlusOne && !form.target_column) return setErr('Target column is required for MAX + 1 mode')
    saveMut.mutate({
      ...form,
      series_mode:           isMaxPlusOne ? 'MAX_PLUS_ONE' : 'SEQUENCE',
      form_code:             form.form_code,
      series_name:           form.series_name.trim(),
      // In MAX+1 mode the backend forces reset_period=NEVER, but Pydantic still
      // needs a non-empty prefix (validator requires at least 1 char). We send a
      // placeholder — it is never emitted into the number.
      prefix:                (form.prefix?.trim() || (isMaxPlusOne ? 'X' : '')),
      reset_period:          isMaxPlusOne ? 'NEVER' : form.reset_period,
      include_period_in_no:  isMaxPlusOne ? false : form.include_period_in_no,
      target_column:         form.target_column || null,
      custom_field_code:     form.custom_field_code || null,
      custom_field_position: form.custom_field_code ? form.custom_field_position : null,
      custom_field_ref_column: (form.custom_field_code && customIsRef) ? (form.custom_field_ref_column || null) : null,
      tenant_id:             form.tenant_id ? Number(form.tenant_id) : null,
      scope_entity_id:       form.scope_entity_id || null,
      scope_branch_id:       form.scope_branch_id || null,
      trans_type_code:       form.trans_type_code || null,
      zero_padding:          Number(form.zero_padding),
      start_from:            Number(form.start_from),
      fy_start_month:        Number(form.fy_start_month),
      reset_day:             Number(form.reset_day) || 1,
    })
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-start justify-center z-50 overflow-y-auto pt-8 pb-10 px-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl ring-1 ring-slate-200/60 overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center gap-3">
            <div className={`h-8 w-8 rounded-xl flex items-center justify-center ${isLocked ? 'bg-amber-50' : 'bg-indigo-50'}`}>
              {isLocked
                ? <Lock className="h-4 w-4 text-amber-500" />
                : <Hash className="h-4 w-4 text-indigo-500" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                {isEdit ? 'Edit Series' : 'New Document Series'}
              </h2>
              {isLocked && (
                <p className="text-[11px] text-amber-600 font-medium mt-0.5">
                  This series is in use — only Series Name and Status can be changed
                </p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">

          {/* Error */}
          {err && (
            <div className="flex items-center gap-2 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              {err}
            </div>
          )}

          {/* Preview banner */}
          {preview && (
            <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-indigo-50 to-violet-50 border border-indigo-100 rounded-xl">
              <div className="flex items-center gap-2">
                <Eye className="h-3.5 w-3.5 text-indigo-400" />
                <span className="text-[11px] font-bold text-indigo-400 uppercase tracking-wider">First number preview</span>
              </div>
              <span className="font-mono text-base font-bold text-indigo-700 tracking-wider">{preview}</span>
            </div>
          )}

          {/* Locked notice */}
          {isLocked && (
            <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-700">
              <Shield className="h-3.5 w-3.5 flex-shrink-0" />
              Series is locked after first use. Only <strong>Series Name</strong> and <strong>Status</strong> can be changed.
            </div>
          )}

          {/* ── Row 1: T-Code + Active ── */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-4">

            {/* Tenant — superadmin only */}
            {isSuperAdmin && (
              <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  Tenant <span className="text-red-400">*</span>
                  <span className="ml-2 text-[10px] font-normal text-amber-600 normal-case">
                    — assign so branch users can match this series
                  </span>
                </label>
                <SearchableSelect
                  value={form.tenant_id ? String(form.tenant_id) : ''}
                  onChange={v => set('tenant_id', v)}
                  options={tenantOptions}
                  placeholder="— Select tenant —"
                  disabled={isEdit && !!editing?.tenant_id}
                />
              </div>
            )}

            {/* Module filter — narrows the Form list */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Module
              </label>
              <SearchableSelect
                value={formModule}
                onChange={v => {
                  setFormModule(v)
                  // if the selected form no longer belongs to the chosen module, clear it
                  const stillValid = (forms || []).some(f => f.form_code === form.form_code && (!v || f.module_code === v))
                  if (!stillValid) { set('form_code', ''); set('target_column', ''); set('custom_field_code', '') }
                }}
                options={moduleOptions}
                placeholder="All modules"
                disabled={disabled('form_code')}
              />
            </div>

            {/* Form binding — required so target column & custom field can reference its columns */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Form <span className="text-red-400">*</span>
              </label>
              <SearchableSelect
                value={form.form_code}
                onChange={v => { set('form_code', v); set('target_column', ''); set('custom_field_code', '') }}
                options={formOptions}
                placeholder="— Select form —"
                disabled={disabled('form_code')}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Transaction Type Code
              </label>
              <SearchableSelect
                value={form.trans_type_code}
                onChange={v => set('trans_type_code', v)}
                options={tCodeOptions}
                placeholder="— None —"
                disabled={disabled('trans_type_code')}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Status
              </label>
              <SearchableSelect
                value={form.series_status || (form.is_active ? 'ACTIVE' : 'INACTIVE')}
                onChange={v => set('series_status', v)}
                options={[
                  { value: 'ACTIVE',        label: 'Active — generating' },
                  { value: 'WINDING_DOWN',  label: 'Winding down — finish current period, then stop' },
                  { value: 'INACTIVE',      label: 'Inactive — stop now' },
                ]}
                placeholder="Status"
                disabled={disabled('series_status')}
              />
              <p className="text-[11px] text-slate-400 mt-1">
                {form.series_status === 'WINDING_DOWN'
                  ? (form.reset_period === 'NEVER'
                      ? 'No reset period — winding down stops immediately (same as Inactive).'
                      : 'Keeps issuing numbers until the current period ends, then auto-deactivates.')
                  : form.series_status === 'INACTIVE'
                    ? 'Stops issuing numbers on the next save.'
                    : 'Series is issuing numbers normally.'}
              </p>
            </div>

            {/* Series Name */}
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Series Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={form.series_name}
                onChange={e => set('series_name', e.target.value)}
                disabled={disabled('series_name')}
                placeholder="e.g. Budget Estimate Series"
                className="input w-full"
              />
              <p className="text-[11px] text-slate-400 mt-1">Friendly name shown in the Form Designer series dropdown</p>
            </div>

            {/* Series Mode */}
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Mode <span className="text-red-400">*</span>
              </label>
              <SearchableSelect
                value={form.series_mode || 'SEQUENCE'}
                onChange={v => {
                  set('series_mode', v)
                  if (v === 'MAX_PLUS_ONE') {
                    // MAX+1 has no period concept — force NEVER and hide period fields.
                    set('reset_period', 'NEVER')
                    set('include_period_in_no', false)
                  }
                }}
                options={[
                  { value: 'SEQUENCE',     label: 'Sequence (PostgreSQL counter — atomic, gapless within period)' },
                  { value: 'MAX_PLUS_ONE', label: 'MAX + 1 (read highest existing value and add 1 — race-safe via advisory lock)' },
                ]}
                disabled={disabled('series_mode')}
                searchable={false}
              />
              <p className="text-[11px] text-slate-400 mt-1">
                {form.series_mode === 'MAX_PLUS_ONE'
                  ? 'MAX + 1: bucketed by Referenced Column when set. Rolled-back saves don\'t burn numbers. Target column must be numeric-only — prefix/suffix/period are disabled in this mode.'
                  : 'Sequence: PG sequence per (series, period, bucket). Never yields duplicates; failed saves leave gaps.'}
              </p>
            </div>

            {/* Prefix — hidden in MAX+1 mode (target column stores raw padded integer) */}
            {form.series_mode !== 'MAX_PLUS_ONE' && (
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Prefix <span className="text-red-400">*</span>
                <span className="ml-1.5 text-[10px] font-normal normal-case text-slate-400">(max 3 chars)</span>
              </label>
              <input
                type="text"
                value={form.prefix}
                onChange={e => set('prefix', e.target.value.toUpperCase().slice(0, 3))}
                disabled={disabled('prefix')}
                maxLength={3}
                placeholder="e.g. PO, INV"
                className="input w-full font-mono font-bold tracking-widest"
              />
            </div>
            )}

            {/* Separator */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Separator</label>
              <SearchableSelect
                value={form.separator}
                onChange={v => set('separator', v)}
                options={SEPARATORS.map(s => ({ value: s.value, label: s.label }))}
                disabled={disabled('separator')}
                searchable={false}
              />
            </div>

            {/* Number digits */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Number Digits (padding)</label>
              <input
                type="number"
                min="1" max="10"
                value={form.zero_padding}
                onChange={e => set('zero_padding', Math.max(1, parseInt(e.target.value) || 1))}
                disabled={disabled('zero_padding')}
                className="input w-full font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1 font-mono">
                Example: {String(1).padStart(form.zero_padding || 5, '0')}
              </p>
            </div>

            {/* Start From */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Start From</label>
              <input
                type="number"
                min="1"
                value={form.start_from}
                onChange={e => set('start_from', Math.max(1, parseInt(e.target.value) || 1))}
                disabled={disabled('start_from')}
                className="input w-full font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">First number in the sequence (e.g. 1000)</p>
            </div>

            {/* Reset period — hidden in MAX+1 mode (bucketing is done by Referenced Column) */}
            {form.series_mode !== 'MAX_PLUS_ONE' && (
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Reset Period <span className="text-red-400">*</span>
              </label>
              <SearchableSelect
                value={form.reset_period}
                onChange={v => set('reset_period', v)}
                options={RESET_PERIODS.map(r => ({ value: r.value, label: r.label }))}
                disabled={disabled('reset_period')}
                searchable={false}
              />
            </div>
            )}

            {/* FY Start Month — hidden in MAX+1 mode */}
            {form.series_mode !== 'MAX_PLUS_ONE' && (
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">FY Start Month</label>
              <input
                type="number"
                min="1" max="12"
                value={form.fy_start_month}
                onChange={e => set('fy_start_month', Math.min(12, Math.max(1, parseInt(e.target.value) || 4)))}
                disabled={disabled('fy_start_month')}
                className="input w-full"
              />
              <p className="text-[11px] text-slate-400 mt-1">1 = Jan, 4 = Apr (India standard)</p>
            </div>
            )}

            {/* Monthly reset day — only when reset period is Monthly */}
            {form.series_mode !== 'MAX_PLUS_ONE' && form.reset_period === 'MONTHLY' && (
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Reset Day (of month)</label>
                <input
                  type="number"
                  min="1" max="28"
                  value={form.reset_day}
                  onChange={e => set('reset_day', Math.min(28, Math.max(1, parseInt(e.target.value) || 1)))}
                  disabled={disabled('reset_day')}
                  className="input w-full"
                />
                <p className="text-[11px] text-slate-400 mt-1">Counter rolls over on this day (e.g. 15 = reset on the 15th)</p>
              </div>
            )}

            {/* Period format — hidden in MAX+1 mode */}
            {form.series_mode !== 'MAX_PLUS_ONE' && (
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Period Format</label>
              <SearchableSelect
                value={form.period_format}
                onChange={v => set('period_format', v)}
                options={PERIOD_FORMATS.map(p => ({ value: p.value, label: p.label }))}
                disabled={disabled('period_format')}
                searchable={false}
              />
            </div>
            )}

            {/* Include period toggle — hidden in MAX+1 mode */}
            {form.series_mode !== 'MAX_PLUS_ONE' && (
            <div className="flex items-center">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <div
                  onClick={() => !disabled('include_period_in_no') && set('include_period_in_no', !form.include_period_in_no)}
                  className={`relative h-6 w-11 rounded-full transition-colors duration-200 cursor-pointer ${form.include_period_in_no ? 'bg-indigo-500' : 'bg-slate-300'} ${disabled('include_period_in_no') ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <span className={`absolute top-0.5 left-0.5 h-5 w-5 bg-white rounded-full shadow transition-transform duration-200 ${form.include_period_in_no ? 'translate-x-5' : 'translate-x-0'}`} />
                </div>
                <span className="text-sm text-slate-700">Include period in number</span>
              </label>
            </div>
            )}

            {/* Scope */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Scope</label>
              <SearchableSelect
                value={form.scope_level}
                onChange={v => set('scope_level', v)}
                options={SCOPE_LEVELS.map(s => ({ value: s.value, label: s.label }))}
                disabled={disabled('scope_level')}
                searchable={false}
              />
            </div>

            {/* ── Target column (where the number is written) ── */}
            <div className="col-span-2 pt-2 mt-1 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Target Column
              </label>
              <SearchableSelect
                value={form.target_column}
                onChange={v => set('target_column', v)}
                options={targetColumnOptions}
                placeholder={form.form_code ? 'Default — record_number' : 'Select a form first'}
                disabled={disabled('target_column') || !form.form_code}
              />
              <p className="text-[11px] text-slate-400 mt-1">
                The column the generated number is saved into (text columns only). Leave as default to use the built-in <code className="font-mono">record_number</code> column.
              </p>
            </div>

            {/* ── Custom field token (value pulled from the record payload) ── */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Custom Field in Number
              </label>
              <SearchableSelect
                value={form.custom_field_code}
                onChange={v => { set('custom_field_code', v); set('custom_field_ref_column', '') }}
                options={[{ value: '', label: '— None —' }, ...columnOptions]}
                placeholder={form.form_code ? '— None —' : 'Select a form first'}
                disabled={disabled('custom_field_code') || !form.form_code}
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Its value is embedded in the number <strong>and</strong> each distinct value gets its own counter from 1 (e.g. per office).
              </p>
            </div>

            {/* Referenced Column — only when the custom field is a reference/FK */}
            {form.custom_field_code && customIsRef && (
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  Referenced Column <span className="ml-1 text-[10px] font-normal normal-case text-slate-400">(optional)</span>
                </label>
                <SearchableSelect
                  value={form.custom_field_ref_column}
                  onChange={v => set('custom_field_ref_column', v)}
                  options={[{ value: '', label: '— Use the field value as-is —' }, ...refColumnOptions]}
                  placeholder="— Use the field value as-is —"
                  disabled={disabled('custom_field_ref_column')}
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  This field references <code className="font-mono">{customFieldMeta?.ref_target}</code>. Optionally resolve it to a column (e.g. the code) — if left blank, the field's own value is used.
                </p>
              </div>
            )}

            {/* Position — only when a custom field is chosen and not MAX+1 (which doesn't compose) */}
            {form.custom_field_code && form.series_mode !== 'MAX_PLUS_ONE' && (
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  Custom Field Position
                </label>
                <SearchableSelect
                  value={form.custom_field_position}
                  onChange={v => set('custom_field_position', v)}
                  options={CUSTOM_FIELD_POSITIONS.map(p => ({ value: p.value, label: p.label }))}
                  disabled={disabled('custom_field_position')}
                  searchable={false}
                />
              </div>
            )}

          </div>

          {/* ── Footer buttons ── */}
          <div className="flex gap-2 justify-end pt-4 border-t border-slate-100">
            <button
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saveMut.isPending}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-xl transition-all shadow-sm shadow-indigo-200 active:scale-95"
            >
              {saveMut.isPending
                ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
                : isEdit ? 'Save Changes' : 'Create Series'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
