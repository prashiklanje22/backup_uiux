/**
 * ReportEditor — APEX-style SQL report builder
 *
 * Features:
 *  · Schema browser with search + click-to-insert
 *  · SQL editor with line numbers, Tab indent, Ctrl+Enter
 *  · Auto-detected :param inputs (amber bar)
 *  · Interactive results: sort, filter, paginate, CSV, aggregates
 *  · Column Configurator: label, format, align, hide/show
 *  · Settings tab: code, name, roles, chart type, flags
 *  · Timing display (ms)
 */
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { reportApi } from '../../core/api/reportApi'
import {
  ArrowLeft, Play, Save, Database, ChevronDown, ChevronRight,
  Loader2, Search, SlidersHorizontal, Eye, EyeOff, Filter, X,
  MousePointer2, Code2, Layers, Bot, Plus,
  CheckCircle, FileBarChart2,
} from 'lucide-react'
import { toast } from 'sonner'
import InteractiveTable, { FORMAT_OPTIONS } from './InteractiveTable'
import QueryBuilder from './QueryBuilder'
import HeaderFooterDesigner, {
  HeaderFooterConfig,
} from './HeaderFooterDesigner'
import AiSqlPanel from './AiSqlPanel'
import { adminApi } from '../../core/api/adminApi'
import client from '../../core/api/client'
import SearchableSelect from '../../components/SearchableSelect'
import TourButton from '../TourButton'

// ─── Defaults ─────────────────────────────────────────────────────────────────
const EMPTY = {
  report_code: '', report_name: '', description: '',
  sql_query: '', parameters: null, module_code: null, allowed_roles: '',
  chart_type: 'TABLE', is_dashboard: false, export_allowed: true,
}

// ─── Param detection ──────────────────────────────────────────────────────────
const detectParams = (sql: any) => {
  const matches = sql.match(/:[a-zA-Z_][a-zA-Z0-9_]*/g) || []
  return [...new Set(matches)].map((m: any) => m.slice(1))
}

// ─── Schema Browser ───────────────────────────────────────────────────────────
function SchemaBrowser({ schema, onInsert }) {
  const [tab, setTab] = useState('tables')
  const [expanded, setExpanded] = useState<any>({})
  const [search, setSearch] = useState('')

  const source = tab === 'tables' ? (schema?.tables || {}) : (schema?.views || {})

  const items = useMemo<any>(() => {
    const entries = Object.entries(source)
    if (!search.trim()) return entries
    const q = search.toLowerCase()
    return entries.filter(([name, info]: [string, any]) =>
      name.includes(q) ||
      (info.display || '').toLowerCase().includes(q) ||
      info.columns.some(c => c.name.includes(q))
    )
  }, [source, search])

  const switchTab = (t) => { setTab(t); setExpanded({}); setSearch('') }

  const accentColor = tab === 'tables' ? '#6366f1' : '#8b5cf6'

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Schema header */}
      <div className="px-3 py-2.5 flex-shrink-0 space-y-2"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.12)', background: 'linear-gradient(to bottom, rgba(99,102,241,0.04), #fff)' }}>
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">DB Schema</p>

        {/* Tables / Views tab */}
        <div id="re-schema-tabs" className="flex rounded-xl p-0.5 gap-0.5"
          style={{ background: '#f1f5f9', border: '1px solid #e2e8f0' }}>
          <button
            onClick={() => switchTab('tables')}
            className="flex-1 flex items-center justify-center gap-1 text-[11px] py-1.5 rounded-lg font-semibold transition-all"
            style={tab === 'tables'
              ? { background: '#fff', color: '#6366f1', boxShadow: '0 1px 4px rgba(99,102,241,0.15)' }
              : { color: '#94a3b8' }}>
            <Database className="h-3 w-3" /> Tables
          </button>
          <button
            onClick={() => switchTab('views')}
            className="flex-1 flex items-center justify-center gap-1 text-[11px] py-1.5 rounded-lg font-semibold transition-all"
            style={tab === 'views'
              ? { background: '#fff', color: '#8b5cf6', boxShadow: '0 1px 4px rgba(139,92,246,0.15)' }
              : { color: '#94a3b8' }}>
            <Layers className="h-3 w-3" /> Views
          </button>
        </div>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400 pointer-events-none" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={tab === 'tables' ? 'Search tables…' : 'Search views…'}
            className="w-full pl-7 pr-2 py-1.5 text-xs rounded-lg outline-none transition-all"
            style={{ border: '1px solid #e2e8f0', background: '#fff' }}
            onFocus={e => { e.currentTarget.style.borderColor = accentColor; e.currentTarget.style.boxShadow = `0 0 0 2px ${accentColor}20` }}
            onBlur={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.boxShadow = 'none' }}
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
        {items.length === 0 ? (
          <p className="p-4 text-xs text-slate-400">
            {Object.keys(source).length
              ? 'No match'
              : tab === 'views'
                ? 'No views yet — create one in Report Builder → Views.'
                : 'Loading…'}
          </p>
        ) : (
          items.map(([name, info]: [string, any]) => (
            <div key={name} style={{ borderBottom: '1px solid rgba(241,245,249,0.8)' }}>
              <button
                onClick={() => setExpanded(e => ({ ...e, [name]: !e[name] }))}
                className="w-full flex items-center justify-between px-3 py-2 text-xs transition-colors"
                onMouseEnter={e => e.currentTarget.style.background = '#f8faff'}
                onMouseLeave={e => e.currentTarget.style.background = ''}>
                <div className="flex items-center gap-1.5 min-w-0">
                  {tab === 'tables'
                    ? <Database className="h-3 w-3 flex-shrink-0" style={{ color: '#818cf8' }} />
                    : <Layers className="h-3 w-3 flex-shrink-0" style={{ color: '#a78bfa' }} />}
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-700 truncate block" style={{ fontSize: '11px' }}>
                      {info.display && info.display !== name ? info.display : name}
                    </span>
                    {info.display && info.display !== name && (
                      <span className="text-[10px] font-mono text-slate-400 truncate block">{name}</span>
                    )}
                  </div>
                </div>
                {expanded[name]
                  ? <ChevronDown className="h-3 w-3 text-slate-400 flex-shrink-0" />
                  : <ChevronRight className="h-3 w-3 text-slate-400 flex-shrink-0" />}
              </button>

              {expanded[name] && (
                <div style={{ background: '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                  <button
                    onClick={() => onInsert(name)}
                    className="w-full text-left px-4 py-1 text-xs font-bold transition-colors"
                    style={{ color: accentColor }}
                    onMouseEnter={e => e.currentTarget.style.background = `${accentColor}10`}
                    onMouseLeave={e => e.currentTarget.style.background = ''}>
                    ↳ {name}
                  </button>
                  {info.columns.map(col => (
                    <button
                      key={col.name}
                      onClick={() => onInsert(`${name}.${col.name}`)}
                      className="w-full flex items-center justify-between px-4 py-1.5 text-xs text-slate-600 transition-colors"
                      title="Click to insert"
                      onMouseEnter={e => { e.currentTarget.style.background = `${accentColor}08`; e.currentTarget.style.color = accentColor }}
                      onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = '' }}>
                      <span className="font-mono truncate">{col.name}</span>
                      <span className="text-slate-400 text-[10px] font-mono ml-1 flex-shrink-0">
                        {col.type.split(' ')[0]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// ─── SQL Editor (with line numbers) ──────────────────────────────────────────
function SqlEditor({ value, onChange, onRun, onRef }) {
  const lineNumRef = useRef<any>(null)
  const textareaRef = useRef<any>(null)
  const lineCount = Math.max(value.split('\n').length, 1)
  const lines = useMemo<any>(() => Array.from({ length: lineCount }, (_, i) => i + 1), [lineCount])

  useEffect(() => { if (textareaRef.current && onRef) onRef(textareaRef.current) }, [onRef])

  const syncScroll = (e) => {
    if (lineNumRef.current) lineNumRef.current.scrollTop = e.target.scrollTop
  }

  const handleKeyDown = (e) => {
    if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); onRun(); return }
    if (e.key === 'Tab') {
      e.preventDefault()
      const ta = e.target, s = ta.selectionStart, end = ta.selectionEnd
      const next = value.substring(0, s) + '  ' + value.substring(end)
      onChange(next)
      setTimeout(() => ta.setSelectionRange(s + 2, s + 2), 0)
    }
  }

  return (
    <div className="flex h-full overflow-hidden font-mono" style={{ fontSize: '12px', lineHeight: '1.65rem', background: '#0d1117' }}>
      <div
        ref={lineNumRef}
        className="flex-shrink-0 select-none text-right overflow-hidden pt-4 pb-4"
        style={{ width: '3rem', paddingRight: '0.5rem', paddingLeft: '0.5rem', overflowY: 'hidden', color: '#30363d' }}
      >
        {lines.map(n => <div key={n}>{n}</div>)}
      </div>
      <div className="w-px flex-shrink-0" style={{ background: '#21262d' }} />
      <textarea
        ref={textareaRef}
        value={value}
        onChange={e => onChange(e.target.value)}
        onScroll={syncScroll}
        onKeyDown={handleKeyDown}
        placeholder="SELECT * FROM form_budget_allocation LIMIT 100"
        className="flex-1 h-full bg-transparent resize-none outline-none pt-4 pb-4 pl-3"
        style={{ color: '#7ee787' }}
        spellCheck={false}
        autoComplete="off"
      />
    </div>
  )
}

// ─── Parameter bar ────────────────────────────────────────────────────────────
function ParamBar({ params, values, onChange }) {
  if (!params.length) return null
  return (
    <div className="flex-shrink-0 px-4 py-2.5 flex items-center gap-3 flex-wrap"
      style={{ background: '#fffbeb', borderBottom: '1px solid #fde68a' }}>
      <div className="flex items-center gap-1.5">
        <Filter className="h-3.5 w-3.5" style={{ color: '#d97706' }} />
        <span className="text-xs font-bold" style={{ color: '#92400e' }}>Parameters</span>
      </div>
      {params.map(p => (
        <div key={p} className="flex items-center gap-1.5">
          <label className="text-xs font-mono font-semibold" style={{ color: '#b45309' }}>:{p}</label>
          <input
            type="text"
            value={values[p] || ''}
            onChange={e => onChange(p, e.target.value)}
            placeholder={p}
            className="text-xs rounded-lg px-2 py-1 w-32 outline-none"
            style={{ border: '1px solid #fcd34d', background: '#fff' }}
            onFocus={e => e.currentTarget.style.borderColor = '#f59e0b'}
            onBlur={e => e.currentTarget.style.borderColor = '#fcd34d'}
          />
        </div>
      ))}
    </div>
  )
}

// ─── Column Configurator Panel ────────────────────────────────────────────────
function ColumnConfigPanel({ columns, colConfig, onChange, onClose }) {
  return (
    <div className="w-64 flex-shrink-0 flex flex-col h-full overflow-hidden"
      style={{ borderLeft: '1px solid rgba(99,102,241,0.15)', background: '#fff' }}>
      {/* Header — indigo gradient */}
      <div className="px-4 py-3 flex items-center justify-between flex-shrink-0"
        style={{ background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)' }}>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.2)' }}>
            <SlidersHorizontal className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="text-sm font-bold text-white">Column Settings</span>
        </div>
        <button onClick={onClose}
          className="w-6 h-6 rounded-lg flex items-center justify-center transition-all"
          style={{ color: 'rgba(255,255,255,0.7)' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
          onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}>
          <X className="h-4 w-4" />
        </button>
      </div>

      {!columns.length ? (
        <p className="p-4 text-xs text-slate-400">Run a query first to configure columns.</p>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {columns.map(col => {
            const cfg = colConfig[col] || {}
            const hidden = cfg.visible === false
            return (
              <div key={col} className={`px-4 py-3 transition-opacity ${hidden ? 'opacity-50' : ''}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-mono text-slate-500 truncate flex-1 mr-2" title={col}>
                    {col}
                  </span>
                  <button
                    onClick={() => onChange(col, 'visible', !hidden)}
                    title={hidden ? 'Show column' : 'Hide column'}
                    className="flex-shrink-0 transition-colors"
                    style={{ color: hidden ? '#cbd5e1' : '#6366f1' }}>
                    {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {!hidden && (
                  <div className="space-y-1.5">
                    <input
                      value={cfg.label || ''}
                      onChange={e => onChange(col, 'label', e.target.value)}
                      placeholder={col}
                      className="w-full text-xs border border-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:border-indigo-300"
                    />
                    <div className="flex gap-1.5">
                      <select
                        value={cfg.format || 'text'}
                        onChange={e => onChange(col, 'format', e.target.value)}
                        className="flex-1 text-xs border border-slate-200 rounded-lg px-1.5 py-1 focus:outline-none focus:border-indigo-300 bg-white"
                      >
                        {FORMAT_OPTIONS.map(f => (
                          <option key={f.value} value={f.value}>{f.label}</option>
                        ))}
                      </select>
                      <select
                        value={cfg.align || 'left'}
                        onChange={e => onChange(col, 'align', e.target.value)}
                        className="w-16 text-xs border border-slate-200 rounded-lg px-1.5 py-1 focus:outline-none focus:border-indigo-300 bg-white"
                      >
                        <option value="left">Left</option>
                        <option value="center">Ctr</option>
                        <option value="right">Right</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Filter Editor ────────────────────────────────────────────────────────────
const FILTER_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'date', label: 'Date Picker' },
  { value: 'number', label: 'Number' },
  { value: 'select', label: 'Dropdown' },
]

const FILTER_OPERATORS = [
  { value: '=', label: '= equals' },
  { value: '!=', label: '≠ not equals' },
  { value: '>=', label: '≥ from (date/number)' },
  { value: '<=', label: '≤ to (date/number)' },
  { value: '>', label: '> greater than' },
  { value: '<', label: '< less than' },
  { value: 'ILIKE', label: '~ contains (text)' },
]

function FilterEditor({ filters, onChange }) {
  const add = () => onChange([...filters, { name: '', label: '', type: 'text', column: '', operator: '=', required: false, default: '', options: '' }])
  const remove = (i) => onChange(filters.filter((_, idx) => idx !== i))
  const update = (i, key, val) => {
    const next = [...filters]
    next[i] = { ...next[i], [key]: val }
    onChange(next)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div>
          <label className="label mb-0">User Filters</label>
          <p className="text-xs text-slate-400 mt-0.5">
            Fill <span className="font-semibold text-slate-600">Column</span> to auto-inject WHERE — or use <code className="font-mono bg-slate-100 px-1 rounded">:name</code> in SQL manually.
          </p>
        </div>
        <button
          onClick={add}
          className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-xl font-semibold transition-all"
          style={{ background: 'rgba(99,102,241,0.08)', color: '#6366f1', border: '1px solid rgba(99,102,241,0.2)' }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.15)'}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(99,102,241,0.08)'}>
          <Plus className="h-3 w-3" /> Add Filter
        </button>
      </div>

      {filters.length === 0 ? (
        <div className="rounded-xl p-4 text-center text-xs text-slate-400"
          style={{ border: '1px dashed #e2e8f0' }}>
          No filters yet. Add one to let users pick a date, department, etc. before running.
        </div>
      ) : (
        <div className="space-y-3">
          {filters.map((f, i) => (
            <div key={i} className="rounded-xl p-3 space-y-2.5"
              style={{ border: '1px solid #e2e8f0', background: '#f8fafc' }}>
              <div className="flex items-start gap-2">
                <div className="grid grid-cols-3 gap-2 flex-1">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">Label *</label>
                    <input value={f.label} onChange={e => update(i, 'label', e.target.value)} placeholder="Financial Year" className="input text-xs py-1" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">Type</label>
                    <select value={f.type} onChange={e => update(i, 'type', e.target.value)} className="input text-xs py-1">
                      {FILTER_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">Param Name *</label>
                    <input value={f.name} onChange={e => update(i, 'name', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))} placeholder="financial_year" className="input text-xs py-1 font-mono" />
                  </div>
                </div>
                <button onClick={() => remove(i)} className="text-slate-400 hover:text-red-500 transition-colors mt-5 flex-shrink-0">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl p-2.5 space-y-1.5"
                style={{ background: 'rgba(99,102,241,0.05)', border: '1px solid rgba(99,102,241,0.12)' }}>
                <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: '#6366f1' }}>
                  Auto WHERE — no SQL editing needed
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-1">Column / Expression</label>
                    <input value={f.column || ''} onChange={e => update(i, 'column', e.target.value)} placeholder="fy.year_code" className="input text-xs py-1 font-mono" />
                    <p className="text-[10px] text-slate-400 mt-0.5">e.g. <code>ba.created_at::date</code></p>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-1">Operator</label>
                    <select value={f.operator || '='} onChange={e => update(i, 'operator', e.target.value)} className="input text-xs py-1">
                      {FILTER_OPERATORS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                </div>
                {f.column && f.name && (
                  <p className="text-[10px] font-mono px-2 py-1 rounded-lg"
                    style={{ color: '#6366f1', background: 'rgba(99,102,241,0.1)' }}>
                    WHERE {f.column} {f.operator || '='} :{f.name}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 items-end">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">Default Value</label>
                  <input type={f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'} value={f.default || ''} onChange={e => update(i, 'default', e.target.value)} placeholder="Optional" className="input text-xs py-1" />
                </div>
                <label className="flex items-center gap-2 cursor-pointer pb-1">
                  <input type="checkbox" checked={f.required || false} onChange={e => update(i, 'required', e.target.checked)} className="h-3.5 w-3.5 text-indigo-600 rounded" />
                  <span className="text-xs text-slate-700">Required (blocks auto-run)</span>
                </label>
              </div>

              {f.type === 'select' && (
                <div className="space-y-1.5">
                  <div className="flex rounded-xl p-0.5 gap-0.5 w-fit"
                    style={{ background: '#e2e8f0', border: '1px solid #cbd5e1' }}>
                    {['static', 'sql'].map(src => (
                      <button key={src} type="button"
                        onClick={() => update(i, 'options_source', src)}
                        className="text-[11px] px-2.5 py-1 rounded-lg font-semibold transition-all"
                        style={(!f.options_source && src === 'static') || f.options_source === src
                          ? { background: '#fff', color: '#6366f1', boxShadow: '0 1px 3px rgba(99,102,241,0.15)' }
                          : { color: '#64748b' }}>
                        {src === 'static' ? 'Static list' : 'From SQL query'}
                      </button>
                    ))}
                  </div>
                  {(!f.options_source || f.options_source === 'static') ? (
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">Options <span className="text-slate-400 font-normal normal-case">(one per line)</span></label>
                      <textarea value={f.options || ''} onChange={e => update(i, 'options', e.target.value)} placeholder={'Finance\nHR\nIT\nAdmin'} rows={3} className="input text-xs py-1 resize-none" />
                    </div>
                  ) : (
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">SELECT query <span className="text-slate-400 font-normal normal-case">(returns one column of values)</span></label>
                      <textarea value={f.options_sql || ''} onChange={e => update(i, 'options_sql', e.target.value)} placeholder="SELECT year_code FROM financial_years ORDER BY year_code DESC" rows={2} className="input text-xs py-1 resize-none font-mono" />
                      <p className="text-[10px] text-slate-400 mt-0.5">Options are fetched live from the database when the report opens.</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Starter queries ──────────────────────────────────────────────────────────
const STARTER_QUERIES = [
  {
    label: 'Budget Summary',
    sql: `SELECT
  fy.year_code,
  d.dept_name,
  bh.head_name,
  ba.amount,
  ba.status,
  ba.record_number
FROM form_budget_allocation ba
JOIN financial_years fy ON ba.financial_year_id = fy.id
JOIN departments d      ON ba.department_id     = d.id
JOIN budget_heads bh    ON ba.budget_head_id    = bh.id
ORDER BY fy.year_code DESC, d.dept_name`,
  },
  {
    label: 'Pending Approvals',
    sql: `SELECT table_name, count(*) AS pending_count
FROM (
  SELECT 'Budget Allocation'   AS table_name, status FROM form_budget_allocation
  UNION ALL
  SELECT 'Budget Distribution', status FROM form_budget_distribution
  UNION ALL
  SELECT 'Budget Surrender',    status FROM form_budget_surrender
) t
WHERE status = 'SUBMITTED'
GROUP BY table_name
ORDER BY pending_count DESC`,
  },
  {
    label: 'Dept Totals',
    sql: `SELECT
  d.dept_name,
  COUNT(*)       AS allocation_count,
  SUM(ba.amount) AS total_allocated
FROM form_budget_allocation ba
JOIN departments d ON ba.department_id = d.id
GROUP BY d.dept_name
ORDER BY total_allocated DESC`,
  },
  {
    label: 'Status Summary',
    sql: `SELECT form_name, status, COUNT(*) AS count
FROM (
  SELECT 'Budget Allocation'   AS form_name, status FROM form_budget_allocation
  UNION ALL
  SELECT 'Budget Distribution', status FROM form_budget_distribution
  UNION ALL
  SELECT 'Budget Surrender',    status FROM form_budget_surrender
) t
GROUP BY form_name, status
ORDER BY form_name, status`,
  },
]

// ─── Header / Footer Designer ────────────────────────────────────────────────

const DEFAULT_HEADER_FOOTER: HeaderFooterConfig = {
  header: {
    enabled: true,
    logo: null,
    logoPosition: 'left',
    companyName: '',
    reportTitle: '',
    subtitle: '',
  },

  footer: {
    enabled: true,
    left: '',
    center: '',
    right: '',
    showPageNumber: true,
  },
}

// ─── Main ReportEditor ────────────────────────────────────────────────────────
export default function ReportEditor() {
  const params = useParams()
  console.log('ALL PARAMS:', params, 'URL:', window.location.pathname)
  const { reportId } = params
  const isNew = !reportId || reportId === 'new'
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [saveOk, setSaveOk] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [colConfig, setColConfig] = useState<any>({})
  const [filters, setFilters] = useState<any[]>([])

  const [headerFooter, setHeaderFooter] =
    useState<HeaderFooterConfig>(DEFAULT_HEADER_FOOTER)

  const [paramValues, setParamVals] = useState<any>({})
  const [result, setResult] = useState<any>(null)
  const [runError, setRunError] = useState<any>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [execMs, setExecMs] = useState<any>(null)
  const [activeTab, setActiveTab] = useState('sql')
  const [editorMode, setEditorMode] = useState('visual')
  const [showCfg, setShowCfg] = useState(false)
  const [showBot, setShowBot] = useState(false)
  const [sqlEl, setSqlEl] = useState<any>(null)

  const toggleCfg = () => setShowCfg(s => { if (!s) setShowBot(false); return !s })
  const toggleBot = () => setShowBot(s => { if (!s) setShowCfg(false); return !s })

  const { data: schemaData } = useQuery({
    queryKey: ['report-schema'],
    queryFn: reportApi.schema,
  })

  const { data: allModules = [] } = useQuery({
    queryKey: ['modules-all'],
    queryFn: adminApi.getAllModules,
    staleTime: 60_000,
  })

  const { data: allRoles = [] } = useQuery({
    queryKey: ['roles-all'],
    queryFn: () => client.get('/roles').then(r => r.data),
    staleTime: 60_000,
  })

  const { data: existing } = useQuery({
    queryKey: ['report', reportId],
    queryFn: () => reportApi.get(reportId),
    enabled: !isNew,
  })

  useEffect(() => {
    if (!existing) return

    setForm(existing)

    const p = existing.parameters

    if (p && typeof p === 'object' && !Array.isArray(p)) {
      if (p.col_config) {
        setColConfig(p.col_config)
      }

      if (Array.isArray(p.filters)) {
        setFilters(p.filters)
      }

      if (p.header_footer) {
        setHeaderFooter({
          ...DEFAULT_HEADER_FOOTER,
          ...p.header_footer,

          header: {
            ...DEFAULT_HEADER_FOOTER.header,
            ...(p.header_footer.header || {}),
          },

          footer: {
            ...DEFAULT_HEADER_FOOTER.footer,
            ...(p.header_footer.footer || {}),
          },
        })
      }
    }
  }, [existing])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const detectedParams = useMemo<any>(() => detectParams(form.sql_query), [form.sql_query])

  const handleInsert = (text) => {
    if (!sqlEl) { set('sql_query', form.sql_query + ' ' + text); return }
    const s = sqlEl.selectionStart, e = sqlEl.selectionEnd
    const next = form.sql_query.substring(0, s) + text + form.sql_query.substring(e)
    set('sql_query', next)
    setTimeout(() => { sqlEl.focus(); sqlEl.setSelectionRange(s + text.length, s + text.length) }, 0)
  }

  const handleRun = async () => {
    if (!form.sql_query.trim()) return
    setIsRunning(true); setRunError(null); setResult(null)
    const t0 = performance.now()
    try {
      const r = await reportApi.preview({
        sql: form.sql_query,
        params: detectedParams.length ? paramValues : {},
        limit: 1000,
      })
      setResult(r)
      setExecMs(Math.round(performance.now() - t0))
      if (!Object.keys(colConfig).length && r.columns.length) {
        setShowCfg(true)
      }
    } catch (e) {
      setRunError(e.response?.data?.detail || 'Query failed')
    } finally {
      setIsRunning(false)
    }
  }

  const handleColChange = (col, key, val) => {
    setColConfig(c => ({ ...c, [col]: { ...(c[col] || {}), [key]: val } }))
  }

  const saveMutation = useMutation({
    mutationFn: (data: any) => isNew ? reportApi.create(data) : reportApi.update(reportId, data),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['reports'] })
      toast.success(isNew ? `Report "${saved.report_name}" created` : `Report "${saved.report_name}" saved`)
      setSaveOk(true)
      setTimeout(() => setSaveOk(false), 2500)
      if (isNew) navigate(`/admin/reports/${saved.id}`, { replace: true })
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to save report'),
  })

  const handleSave = () => {
    if (!form.report_code.trim()) { toast.error('Report code is required'); return }
    if (!form.report_name.trim()) { toast.error('Report name is required'); return }
    if (!form.sql_query.trim()) { toast.error('SQL query is required'); return }
    saveMutation.mutate({
      ...form,

      parameters: {
        col_config: colConfig,
        filters,
        header_footer: headerFooter,
      },
    })
  }
  return (
    <div className="flex h-full overflow-hidden" style={{ background: '#f4f6fb' }}>

      {/* ── Schema sidebar ── */}
      <div id="re-schema" className="w-52 flex-shrink-0 flex flex-col bg-white"
        style={{ borderRight: '1px solid rgba(99,102,241,0.1)' }}>
        <SchemaBrowser schema={schemaData} onInsert={handleInsert} />
      </div>

      {/* ── Main area ── */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* ── Premium dark top bar ── */}
        <div id="re-topbar" className="flex items-center justify-between px-4 py-2.5 flex-shrink-0"
          style={{
            background: 'var(--form-header-bg)',
            borderBottom: '1px solid rgba(99,102,241,0.2)',
            boxShadow: 'var(--form-header-shadow)',
          }}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate('/admin/reports')}
              className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 transition-all"
              style={{ color: 'rgba(148,163,184,0.6)', background: 'rgba(255,255,255,0.05)' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = '#fff' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = 'rgba(148,163,184,0.6)' }}>
              <ArrowLeft className="h-4 w-4" />
            </button>

            {/* Orange report icon */}
            <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(249,115,22,0.2)' }}>
              <FileBarChart2 className="h-3.5 w-3.5" style={{ color: '#fb923c' }} />
            </div>

            <input
              type="text"
              value={form.report_name}
              onChange={e => set('report_name', e.target.value)}
              placeholder="Report Name"
              className="font-bold bg-transparent border-none outline-none text-base min-w-0 flex-1"
              style={{ color: '#f1f5f9' }}
            />
            {execMs !== null && (
              <span className="text-xs flex-shrink-0"
                style={{ color: 'rgba(148,163,184,0.5)' }}>· {execMs} ms</span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 ml-2">
            {/* Ask AI */}
            {activeTab === 'sql' && editorMode === 'sql' && (
              <button
                onClick={toggleBot}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl font-bold text-white transition-all"
                style={showBot
                  ? { background: 'linear-gradient(135deg, #6d28d9, #5b21b6)', boxShadow: '0 4px 12px rgba(109,40,217,0.5)' }
                  : { background: 'linear-gradient(135deg, #7c3aed, #6366f1)', boxShadow: '0 2px 8px rgba(124,58,237,0.35)' }}>
                <Bot className="h-3.5 w-3.5" />
                Ask AI
              </button>
            )}
            {/* Columns config */}
            {activeTab === 'sql' && editorMode === 'sql' && result && (
              <button
                onClick={toggleCfg}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl font-semibold transition-all"
                style={showCfg
                  ? { background: 'rgba(99,102,241,0.25)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.3)' }
                  : { background: 'rgba(255,255,255,0.07)', color: 'rgba(148,163,184,0.8)', border: '1px solid rgba(255,255,255,0.1)' }}>
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Columns
              </button>
            )}
            {/* Run */}
            {(activeTab !== 'sql' || editorMode === 'sql') && (
              <button
                onClick={handleRun}
                disabled={isRunning}
                className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl font-bold text-white transition-all disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg, #16a34a, #15803d)', boxShadow: '0 2px 8px rgba(22,163,74,0.4)' }}>
                {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Run
              </button>
            )}
            {/* Save */}
            <button
              onClick={handleSave}
              disabled={saveMutation.isPending}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-60"
              style={saveOk
                ? { background: 'linear-gradient(135deg, #16a34a, #15803d)', boxShadow: '0 4px 12px rgba(22,163,74,0.4)' }
                : { background: 'linear-gradient(135deg, #f97316, #ea580c)', boxShadow: '0 4px 12px rgba(249,115,22,0.4)' }}>
              {saveMutation.isPending
                ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
                : saveOk
                  ? <><CheckCircle className="h-4 w-4" /> Saved!</>
                  : <><Save className="h-4 w-4" /> Save</>}
            </button>
          </div>
        </div>

        {/* ── Tab bar ── */}
        <div id="re-tab-bar" className="flex flex-shrink-0 items-center justify-between px-4 bg-white"
          style={{ borderBottom: '1px solid #e8eaf0' }}>
          <div className="flex">
            {[['sql', 'Query Builder'], ['settings', 'Settings'],].map(([k, label]) => (
              <button key={k} id={k === 'settings' ? 're-settings-tab' : undefined} onClick={() => setActiveTab(k)}
                className="px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors"
                style={activeTab === k
                  ? { borderColor: '#f97316', color: '#f97316' }
                  : { borderColor: 'transparent', color: '#64748b' }}>
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <TourButton pageKey={isNew ? 'new-report' : 'report-editor'} />
            {activeTab === 'sql' && (
              <div className="flex items-center rounded-xl p-0.5 gap-0.5 my-1.5"
                style={{ background: '#f1f5f9', border: '1px solid #e2e8f0' }}>
                {[
                  { mode: 'visual', icon: MousePointer2, label: 'Visual' },
                  { mode: 'sql', icon: Code2, label: 'SQL' },
                ].map(({ mode, icon: Icon, label }) => (
                  <button key={mode}
                    onClick={() => setEditorMode(mode)}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold transition-all"
                    style={editorMode === mode
                      ? { background: '#fff', color: '#6366f1', boxShadow: '0 1px 4px rgba(99,102,241,0.15)' }
                      : { color: '#94a3b8' }}>
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Content area ── */}
        {activeTab === 'sql' ? (
          editorMode === 'visual' ? (
            <div className="flex-1 flex overflow-hidden">
              <QueryBuilder
                schema={schemaData?.tables || {}}
                onSqlChange={v => set('sql_query', v)}
                colConfig={colConfig}
                onColConfigChange={newCfg => setColConfig(newCfg)}
                initialSql={form.sql_query || null}
                reportId={reportId}
                reportName={form.report_name}
              />
            </div>
          ) : (
            <div className="flex-1 flex overflow-hidden">
              <div className="flex-1 flex flex-col overflow-hidden min-w-0">

                {/* Starter templates */}
                {!form.sql_query && (
                  <div id="re-starter-templates" className="flex-shrink-0 px-4 py-2 flex items-center gap-2 flex-wrap"
                    style={{ background: '#f8fafc', borderBottom: '1px solid #e8eaf0' }}>
                    <span className="text-xs text-slate-400 font-medium">Quick start:</span>
                    {STARTER_QUERIES.map(q => (
                      <button key={q.label}
                        onClick={() => set('sql_query', q.sql)}
                        className="text-xs px-2.5 py-1 rounded-lg transition-all"
                        style={{ background: '#fff', border: '1px solid #e2e8f0', color: '#64748b' }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = '#f97316'; e.currentTarget.style.color = '#f97316' }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.color = '#64748b' }}>
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}

                <ParamBar
                  params={detectedParams}
                  values={paramValues}
                  onChange={(k, v) => setParamVals(p => ({ ...p, [k]: v }))}
                />

                {/* SQL editor */}
                <div id="re-sql-area" className="flex-shrink-0 relative" style={{ height: '38%', minHeight: '140px', borderBottom: '1px solid #21262d' }}>
                  <SqlEditor
                    value={form.sql_query}
                    onChange={v => set('sql_query', v)}
                    onRun={handleRun}
                    onRef={setSqlEl}
                  />
                  <div className="absolute bottom-2 right-3 text-[10px] pointer-events-none select-none"
                    style={{ color: '#30363d' }}>
                    Ctrl+Enter to run
                  </div>
                </div>

                {/* Results */}
                <div id="re-results" className="flex-1 flex flex-col overflow-hidden">
                  <InteractiveTable
                    result={result}
                    colConfig={colConfig}
                    reportName={form.report_name || 'report'}
                    reportId={reportId}
                    isRunning={isRunning}
                    error={runError}
                  />
                </div>
              </div>

              {showCfg && (
                <ColumnConfigPanel
                  columns={result?.columns || []}
                  colConfig={colConfig}
                  onChange={handleColChange}
                  onClose={() => setShowCfg(false)}
                />
              )}

              {showBot && (
                <AiSqlPanel
                  currentSql={form.sql_query}
                  onInsert={(sql) => { set('sql_query', sql); setShowBot(false) }}
                  onClose={() => setShowBot(false)}
                />
              )}
            </div>
          )
        ) : activeTab === 'settings' ? (
          /* Settings tab */
          <div className="flex-1 overflow-y-auto p-6 bg-white">
            <div className="max-w-lg space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">Report Code *</label>
                  <input
                    className="input"
                    value={form.report_code}
                    onChange={e => set('report_code', e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                    placeholder="budget_summary"
                    disabled={!isNew}
                  />
                  {isNew && <p className="text-xs text-slate-400 mt-0.5">Snake_case, cannot change after save</p>}
                </div>
                <div>
                  <label className="label">Chart Type</label>
                  <SearchableSelect
                    value={form.chart_type}
                    onChange={v => set('chart_type', v)}
                    options={['TABLE', 'BAR', 'LINE', 'PIE', 'CARD'].map(t => ({ value: t, label: t }))}
                  />
                </div>
              </div>

              <div>
                <label className="label">Description</label>
                <textarea className="input" rows={2} value={form.description || ''} onChange={e => set('description', e.target.value)} />
              </div>

              <div>
                <label className="label">Module</label>
                <SearchableSelect
                  value={form.module_code || ''}
                  onChange={v => set('module_code', v || null)}
                  placeholder="— No module (General) —"
                  options={[
                    { value: '', label: '— No module (General) —' },
                    ...allModules.map(m => ({ value: m.module_code, label: `${m.icon ? m.icon + ' ' : ''}${m.module_name}`, hint: m.module_code })),
                  ]}
                />
                <p className="text-xs text-slate-400 mt-0.5">Assigns this report under a module in the user sidebar.</p>
              </div>

              <div>
                <label className="label">Allowed Roles</label>
                {(() => {
                  const selected = (form.allowed_roles || '').split(',').map(s => s.trim()).filter(Boolean)
                  const toggle = (rc) => {
                    const next = selected.includes(rc) ? selected.filter(c => c !== rc) : [...selected, rc]
                    set('allowed_roles', next.join(','))
                  }
                  return (
                    <div className="flex flex-wrap gap-1.5">
                      {allRoles.length === 0 && <span className="text-xs text-slate-400">No roles found</span>}
                      {allRoles.map(r => {
                        const on = selected.includes(r.role_code)
                        return (
                          <button key={r.role_code} type="button" onClick={() => toggle(r.role_code)}
                            className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border transition-all"
                            style={on
                              ? { background: '#eef2ff', color: '#4338ca', borderColor: '#c7d2fe' }
                              : { background: '#f8fafc', color: '#64748b', borderColor: '#e2e8f0' }}>
                            {on ? '✓ ' : ''}{r.role_name || r.role_code}
                          </button>
                        )
                      })}
                    </div>
                  )
                })()}
                <p className="text-xs text-slate-400 mt-1">Select roles that can view this report. None selected = all roles can view.</p>
              </div>

              <div className="pt-4" style={{ borderTop: '1px solid #f1f5f9' }}>
                <FilterEditor filters={filters} onChange={setFilters} />
              </div>

              <div className="flex gap-6">
                <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700">
                  <input type="checkbox" checked={form.is_dashboard} onChange={e => set('is_dashboard', e.target.checked)} className="h-4 w-4 text-indigo-600 rounded" />
                  Show on dashboard
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700">
                  <input type="checkbox" checked={form.export_allowed} onChange={e => set('export_allowed', e.target.checked)} className="h-4 w-4 text-indigo-600 rounded" />
                  Allow CSV export
                </label>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
