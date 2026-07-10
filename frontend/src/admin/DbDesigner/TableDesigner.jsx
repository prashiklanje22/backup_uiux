import React, { useState, useMemo, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { dbDesignerApi } from '../../core/api/dbDesignerApi'
import {
  Plus, Search, X, ChevronLeft, Database, Table2, Copy, Check,
  Columns, Hash, ToggleLeft, Calendar, Type, ArrowUpDown, Loader2,
  PenSquare, Rows, Filter, AlignLeft, FunctionSquare,
} from 'lucide-react'
import { toast } from 'sonner'

// ─── Constants ────────────────────────────────────────────────────────────────

const COMMON_COLS_HEAD = [
  { column_name: 'id',        data_type: 'bigint',  info: 'Auto PK'   },
  { column_name: 'tenant_id', data_type: 'integer', info: 'Tenant FK' },
  { column_name: 'entity_id', data_type: 'integer', info: 'Entity FK' },
  { column_name: 'branch_id', data_type: 'integer', info: 'Branch FK' },
]
const COMMON_COLS_TAIL = [
  { column_name: 'created_at', data_type: 'timestamp with time zone', info: 'Auto timestamp' },
  { column_name: 'updated_at', data_type: 'timestamp with time zone', info: 'Auto timestamp' },
  { column_name: 'created_by', data_type: 'integer',                  info: 'User ref'       },
  { column_name: 'updated_by', data_type: 'integer',                  info: 'User ref'       },
]
const COMMON_COLS = [...COMMON_COLS_HEAD, ...COMMON_COLS_TAIL]

const TYPE_ICON = {
  CHAR: Type, TEXT: AlignLeft, NUMERIC: Hash, INTEGER: Hash,
  BOOLEAN: ToggleLeft, DATE: Calendar, TIMESTAMP: Calendar,
}

const TYPE_COLOR = {
  CHAR: '#3b82f6', TEXT: '#6366f1', NUMERIC: '#f59e0b', INTEGER: '#f59e0b',
  BOOLEAN: '#10b981', DATE: '#8b5cf6', TIMESTAMP: '#8b5cf6',
}

function typeBadge(dt) {
  const color = TYPE_COLOR[dt] || '#64748b'
  return (
    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full"
      style={{ background: `${color}18`, color, border: `1px solid ${color}30` }}>
      {dt || 'TEXT'}
    </span>
  )
}

function sqlTypeBadge(sqlType) {
  const short = sqlType?.replace('TIMESTAMP WITH TIME ZONE', 'TIMESTAMPTZ').replace('DEFAULT FALSE', '').trim() || 'TEXT'
  return (
    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">{short}</span>
  )
}

function generateDdl(tableName, columns, includeIsActive = true, computedCols = []) {
  const tname = tableName ? (tableName.startsWith('tb_') ? tableName : `tb_${tableName.toLowerCase().replace(/\s+/g, '_')}`) : 'tb_your_table'
  const head = [
    '  id BIGSERIAL PRIMARY KEY',
    '  tenant_id INTEGER',
    '  entity_id INTEGER',
    '  branch_id INTEGER',
    ...(includeIsActive ? ['  is_active BOOLEAN DEFAULT TRUE'] : []),
  ]
  const userCols = columns.map(col => {
    let def = `  "${col.field_code}" ${col.sql_type || 'TEXT'}`
    if (col.is_nullable === false) def += ' NOT NULL'
    if (col.default_value) def += ` DEFAULT '${col.default_value}'`
    return def
  })
  const generatedCols = computedCols
    .filter(c => c.name && c.sql_type && c.expression)
    .map(c => `  "${c.name}" ${c.sql_type} GENERATED ALWAYS AS (${c.expression}) STORED`)
  const tail = [
    '  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()',
    '  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()',
    '  created_by INTEGER',
    '  updated_by INTEGER',
  ]
  return `CREATE TABLE "${tname}" (\n${[...head, ...userCols, ...generatedCols, ...tail].join(',\n')}\n);`
}

function generateAlterDdl(tableName, columns) {
  if (!columns.length) return '-- No new columns to add'
  return columns
    .map(col => `ALTER TABLE "${tableName}" ADD COLUMN IF NOT EXISTS "${col.field_code}" ${col.sql_type || 'TEXT'};`)
    .join('\n')
}

// ─── Searchable Category Dropdown ─────────────────────────────────────────────

function CategoryDropdown({ categories, value, onChange }) {
  const [open, setOpen]       = useState(false)
  const [query, setQuery]     = useState('')
  const containerRef          = useRef(null)
  const inputRef              = useRef(null)

  useEffect(() => {
    if (open) { setQuery(''); setTimeout(() => inputRef.current?.focus(), 50) }
  }, [open])

  useEffect(() => {
    const onDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const visible = useMemo(() =>
    categories.filter(c => !query || c.toLowerCase().includes(query.toLowerCase())),
    [categories, query]
  )

  const select = (c) => { onChange(c); setOpen(false) }

  return (
    <div ref={containerRef} className="relative mt-2">
      {/* Trigger */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 hover:border-emerald-400 transition-colors focus:outline-none"
        style={open ? { borderColor: '#10b981', boxShadow: '0 0 0 2px rgba(16,185,129,0.12)' } : {}}
      >
        <span className={value === 'ALL' ? 'text-slate-400' : 'text-slate-700 font-semibold'}>
          {value === 'ALL' ? 'All Categories' : value}
        </span>
        <svg className="h-3.5 w-3.5 text-slate-400 transition-transform" style={{ transform: open ? 'rotate(180deg)' : '' }}
          viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" />
        </svg>
      </button>

      {/* Panel */}
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden"
          style={{ boxShadow: '0 8px 24px rgba(0,0,0,0.1)' }}>
          {/* Search */}
          <div className="p-2 border-b border-slate-100">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search categories…"
                className="w-full pl-6 pr-2 py-1 text-[11px] rounded-md border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>
          {/* Options */}
          <div className="max-h-48 overflow-y-auto py-1" style={{ scrollbarWidth: 'thin' }}>
            {visible.length === 0 ? (
              <p className="text-[11px] text-slate-400 text-center py-3">No match</p>
            ) : visible.map(c => (
              <button key={c} type="button" onClick={() => select(c)}
                className="w-full text-left px-3 py-1.5 text-[11px] transition-colors hover:bg-emerald-50"
                style={value === c
                  ? { background: '#f0fdf4', color: '#059669', fontWeight: 600 }
                  : { color: '#334155' }}
              >
                {c === 'ALL' ? 'All Categories' : c}
                {value === c && <span className="float-right text-emerald-500">✓</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Field Library Picker ─────────────────────────────────────────────────────

function FieldLibraryPicker({ fields, selectedCodes, onAdd }) {
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState('ALL')

  const categories = useMemo(() => {
    const cats = [...new Set(fields.map(f => f.category).filter(Boolean))]
    return ['ALL', ...cats.sort()]
  }, [fields])

  const filtered = useMemo(() => fields.filter(f => {
    const matchCat = cat === 'ALL' || f.category === cat
    const matchQ = !search || f.field_label.toLowerCase().includes(search.toLowerCase()) ||
      f.field_code.toLowerCase().includes(search.toLowerCase())
    return matchCat && matchQ
  }), [fields, cat, search])

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 flex-shrink-0 border-b border-slate-100">
        <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2">Field Library</p>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search fields…"
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-100"
          />
        </div>
        <CategoryDropdown categories={categories} value={cat} onChange={setCat} />
      </div>

      {/* Field list */}
      <div className="flex-1 overflow-y-auto px-3 py-2" style={{ scrollbarWidth: 'thin' }}>
        {filtered.length === 0 && (
          <p className="text-[11px] text-slate-400 text-center py-8">No fields found</p>
        )}
        <div className="space-y-1">
          {filtered.map(f => {
            const Icon = TYPE_ICON[f.data_type] || Columns
            const isAdded = selectedCodes.has(f.field_code)
            return (
              <button key={f.id}
                disabled={isAdded}
                onClick={() => onAdd(f)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all"
                style={isAdded
                  ? { background: '#f0fdf4', borderColor: '#a7f3d0', cursor: 'default' }
                  : { background: '#fff', borderColor: '#e2e8f0' }}
                onMouseEnter={e => { if (!isAdded) e.currentTarget.style.borderColor = '#10b981' }}
                onMouseLeave={e => { if (!isAdded) e.currentTarget.style.borderColor = '#e2e8f0' }}
              >
                <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{ background: isAdded ? '#d1fae5' : `${TYPE_COLOR[f.data_type] || '#64748b'}15` }}>
                  <Icon className="h-3.5 w-3.5"
                    style={{ color: isAdded ? '#10b981' : (TYPE_COLOR[f.data_type] || '#64748b') }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-semibold text-slate-700 truncate">{f.field_label}</p>
                  <p className="text-[9px] text-slate-400 font-mono truncate">{f.field_code}</p>
                </div>
                {isAdded
                  ? <Check className="h-3.5 w-3.5 text-emerald-500 flex-shrink-0" />
                  : <Plus className="h-3.5 w-3.5 text-slate-300 flex-shrink-0" />
                }
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ─── DDL Preview ──────────────────────────────────────────────────────────────

function DdlPreview({ ddl }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(ddl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="rounded-xl overflow-hidden border border-slate-200">
      <div className="flex items-center justify-between px-3 py-2 bg-slate-800">
        <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">SQL Preview</span>
        <button onClick={copy}
          className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-white transition-colors">
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="px-4 py-3 text-[11px] font-mono text-emerald-300 bg-slate-900 overflow-x-auto leading-relaxed whitespace-pre max-h-64">
        {ddl}
      </pre>
    </div>
  )
}

// ─── Computed Column Section ──────────────────────────────────────────────────

const SQL_TYPE_SUGGESTIONS = [
  'NUMERIC(10,2)', 'NUMERIC(18,4)', 'INTEGER', 'BIGINT',
  'TEXT', 'VARCHAR(255)', 'BOOLEAN', 'DATE',
]

const OPERATORS = ['+', '-', '*', '/', '(', ')']

function ExpressionBuilder({ tokens, onAppend, onBackspace, onClear, availableCols }) {
  const expression = tokens.join('')
  return (
    <div className="space-y-2">
      {/* Display */}
      <div className="relative min-h-[36px] px-3 py-2 rounded-lg border border-violet-200 bg-white font-mono text-xs flex items-center gap-1 flex-wrap"
        style={{ minHeight: 36 }}>
        {tokens.length === 0
          ? <span className="text-slate-300 select-none">Click columns and operators below…</span>
          : tokens.map((t, i) => (
            <span key={i}
              className={`px-1 py-0.5 rounded text-[11px] ${
                OPERATORS.includes(t.trim())
                  ? 'bg-amber-100 text-amber-700 font-bold'
                  : 'bg-violet-100 text-violet-700 font-semibold'
              }`}>
              {t}
            </span>
          ))
        }
        {tokens.length > 0 && (
          <button onClick={onClear}
            className="ml-auto text-[9px] text-slate-400 hover:text-red-400 px-1.5 py-0.5 rounded hover:bg-red-50 transition-colors flex-shrink-0">
            Clear
          </button>
        )}
      </div>

      {/* Column chips */}
      {availableCols.length > 0 ? (
        <div>
          <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Columns</p>
          <div className="flex flex-wrap gap-1.5">
            {availableCols.map(col => (
              <button key={col.field_code} type="button"
                onClick={() => onAppend(col.field_code)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono font-semibold transition-all hover:scale-105"
                style={{ background: '#ede9fe', color: '#6d28d9', border: '1px solid #ddd6fe' }}>
                {col.field_code}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-[10px] text-slate-400 italic">
          Add field library columns first — they'll appear here as clickable chips.
        </p>
      )}

      {/* Operators + backspace */}
      <div>
        <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Operators</p>
        <div className="flex items-center gap-1.5">
          {OPERATORS.map(op => (
            <button key={op} type="button"
              onClick={() => onAppend(` ${op} `)}
              className="w-8 h-8 rounded-lg text-sm font-bold transition-all hover:scale-110"
              style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>
              {op}
            </button>
          ))}
          <div className="w-px h-6 bg-slate-200 mx-1" />
          <button type="button" onClick={onBackspace}
            className="px-2.5 h-8 rounded-lg text-[11px] font-bold transition-all hover:scale-105"
            style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca' }}
            title="Remove last token">
            ⌫
          </button>
        </div>
      </div>
    </div>
  )
}

function ComputedColSection({ computedCols, setComputedCols, availableCols }) {
  const [open, setOpen]     = useState(false)
  const [form, setForm]     = useState({ name: '', sql_type: '' })
  const [tokens, setTokens] = useState([])
  const [showSug, setSug]   = useState(false)

  const setF = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const appendToken = (t) => setTokens(p => [...p, t])
  const backspace    = ()  => setTokens(p => p.slice(0, -1))
  const clearExpr    = ()  => setTokens([])

  const reset = () => { setForm({ name: '', sql_type: '' }); setTokens([]); setOpen(false) }

  const add = () => {
    if (!form.name.trim())       { toast.error('Column name required'); return }
    if (!form.sql_type.trim())   { toast.error('SQL type required'); return }
    if (!tokens.length)          { toast.error('Build an expression'); return }
    const name = form.name.trim().toLowerCase().replace(/\s+/g, '_')
    if (computedCols.some(c => c.name === name)) { toast.error('Duplicate column name'); return }
    const expression = tokens.join('').trim()
    setComputedCols(p => [...p, { name, sql_type: form.sql_type.trim(), expression }])
    reset()
  }

  const remove = (name) => setComputedCols(p => p.filter(c => c.name !== name))

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
          <FunctionSquare className="h-3.5 w-3.5 text-violet-500" />
          Computed Columns
          {computedCols.length > 0 &&
            <span className="text-[9px] bg-violet-100 text-violet-600 px-1.5 py-0.5 rounded-full font-bold ml-1">
              {computedCols.length}
            </span>
          }
        </label>
        {!open && (
          <button onClick={() => setOpen(true)}
            className="flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-lg transition-all"
            style={{ background: '#f5f3ff', color: '#7c3aed', border: '1px solid #ddd6fe' }}>
            <Plus className="h-3 w-3" /> Add Computed
          </button>
        )}
      </div>

      {/* Add form */}
      {open && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 mb-3 space-y-3">
          <p className="text-[10px] text-violet-600 font-semibold uppercase tracking-wider">
            GENERATED ALWAYS AS (expression) STORED
          </p>

          {/* Name */}
          <div>
            <label className="text-[10px] font-semibold text-slate-500 mb-1 block">Column Name</label>
            <input
              value={form.name}
              onChange={e => setF('name', e.target.value)}
              placeholder="total_salary"
              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-violet-400 focus:ring-1 focus:ring-violet-100"
            />
          </div>

          {/* SQL Type */}
          <div className="relative">
            <label className="text-[10px] font-semibold text-slate-500 mb-1 block">SQL Type</label>
            <input
              value={form.sql_type}
              onChange={e => { setF('sql_type', e.target.value); setSug(true) }}
              onFocus={() => setSug(true)}
              onBlur={() => setTimeout(() => setSug(false), 150)}
              placeholder="NUMERIC(10,2)"
              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-violet-400 focus:ring-1 focus:ring-violet-100"
            />
            {showSug && (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg overflow-hidden">
                {SQL_TYPE_SUGGESTIONS
                  .filter(s => !form.sql_type || s.toLowerCase().includes(form.sql_type.toLowerCase()))
                  .map(s => (
                    <button key={s} type="button"
                      onMouseDown={() => { setF('sql_type', s); setSug(false) }}
                      className="w-full text-left px-3 py-1.5 text-[11px] font-mono hover:bg-violet-50 text-slate-600">
                      {s}
                    </button>
                  ))
                }
              </div>
            )}
          </div>

          {/* Expression Builder */}
          <div>
            <label className="text-[10px] font-semibold text-slate-500 mb-1.5 block">Expression</label>
            <ExpressionBuilder
              tokens={tokens}
              onAppend={appendToken}
              onBackspace={backspace}
              onClear={clearExpr}
              availableCols={availableCols}
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button onClick={add}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-white"
              style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)' }}>
              <Plus className="h-3 w-3" /> Add Column
            </button>
            <button onClick={reset}
              className="px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-500 hover:bg-slate-100">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Computed col list */}
      {computedCols.length > 0 && (
        <div className="rounded-xl overflow-hidden border border-violet-100 mb-1">
          {computedCols.map(c => (
            <div key={c.name}
              className="flex items-start gap-3 px-4 py-2.5 border-b border-violet-50 bg-violet-50/30 hover:bg-violet-50/60 transition-colors">
              <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5"
                style={{ background: '#ede9fe' }}>
                <FunctionSquare className="h-3.5 w-3.5 text-violet-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-mono font-semibold text-slate-700">{c.name}</span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-violet-100 text-violet-600">{c.sql_type}</span>
                  <span className="text-[9px] text-slate-400 font-medium">GENERATED STORED</span>
                </div>
                <p className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">= {c.expression}</p>
              </div>
              <button onClick={() => remove(c.name)}
                className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 transition-all flex-shrink-0">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Table Editor ─────────────────────────────────────────────────────────────

function TableEditor({ tableName: editTableName, existingCols, fields, onSave, onBack, isSaving }) {
  const isEdit = !!editTableName
  const [name, setName] = useState(editTableName || '')
  const [columns, setColumns] = useState([])
  const [computedCols, setComputedCols] = useState([])
  const [activeTab, setActiveTab] = useState('design')
  const [includeIsActive, setIncludeIsActive] = useState(true)

  const existingCodeSet = useMemo(() => new Set((existingCols || []).map(c => c.column_name)), [existingCols])
  const selectedCodes = useMemo(() => new Set(columns.map(c => c.field_code)), [columns])

  const addField = (f) => {
    if (selectedCodes.has(f.field_code)) return
    setColumns(prev => [...prev, { ...f, is_nullable: !f.is_required }])
  }

  const removeCol = (code) => setColumns(prev => prev.filter(c => c.field_code !== code))

  const updateCol = (code, key, val) =>
    setColumns(prev => prev.map(c => c.field_code === code ? { ...c, [key]: val } : c))

  const ddl = useMemo(() => {
    if (isEdit) return generateAlterDdl(editTableName, columns)
    return generateDdl(name, columns, includeIsActive, computedCols)
  }, [isEdit, editTableName, name, columns, includeIsActive, computedCols])

  const handleSave = () => {
    if (!isEdit && !name.trim()) { toast.error('Enter a table name'); return }
    if (columns.length === 0) { toast.error('Add at least one column'); return }
    onSave(isEdit ? null : name.trim(), columns, includeIsActive, computedCols)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Sub-header */}
      <div className="flex-shrink-0 px-6 py-3 flex items-center gap-3 border-b border-slate-200 bg-white">
        <button onClick={onBack}
          className="flex items-center gap-1.5 text-[12px] font-medium text-slate-500 hover:text-slate-800 transition-colors">
          <ChevronLeft className="h-4 w-4" />
          Tables
        </button>
        <div className="h-4 w-px bg-slate-200" />
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center"
            style={{ background: '#d1fae5' }}>
            <Table2 className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <span className="text-sm font-bold text-slate-800">
            {isEdit ? editTableName : 'New Table'}
          </span>
        </div>
        <div className="flex-1" />
        {/* Tab switcher */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100">
          {[{ id: 'design', label: 'Design' }, { id: 'ddl', label: 'DDL Preview' }].map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className="px-3 py-1 rounded-md text-[11px] font-semibold transition-all"
              style={activeTab === t.id ? { background: '#fff', color: '#1e293b', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' } : { color: '#64748b' }}>
              {t.label}
            </button>
          ))}
        </div>
        <button onClick={handleSave} disabled={isSaving}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[12px] font-bold text-white transition-all disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg,#059669,#0d9488)', boxShadow: '0 2px 8px rgba(5,150,105,0.3)' }}>
          {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {isEdit ? 'Add Columns' : 'Create Table'}
        </button>
      </div>

      {/* Content */}
      <div className="flex flex-1 min-h-0">
        {/* Left: field library picker */}
        <div className="w-72 flex-shrink-0 border-r border-slate-100 bg-white flex flex-col overflow-hidden">
          <FieldLibraryPicker
            fields={fields}
            selectedCodes={new Set([...selectedCodes, ...existingCodeSet])}
            onAdd={addField}
          />
        </div>

        {/* Right: table canvas or DDL */}
        <div className="flex-1 overflow-y-auto p-6" style={{ background: '#f8fafc' }}>
          {activeTab === 'design' ? (
            <div className="max-w-2xl mx-auto space-y-5">
              {/* Table name (only for create) */}
              {!isEdit && (
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1.5 block">
                    Table Name
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono font-semibold text-slate-400 flex-shrink-0">tb_</span>
                    <input
                      value={name.replace(/^tb_/i, '')}
                      onChange={e => setName(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                      placeholder="your_table_name"
                      className="flex-1 px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                    />
                  </div>
                </div>
              )}

              {/* Selected columns */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">
                    {isEdit ? 'New Columns to Add' : 'Columns'}
                  </label>
                  {columns.length > 0 && (
                    <span className="text-[10px] text-slate-400">{columns.length} field{columns.length !== 1 ? 's' : ''}</span>
                  )}
                </div>

                {columns.length === 0 ? (
                  <div className="rounded-xl border-2 border-dashed border-slate-200 py-10 text-center">
                    <Database className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-[12px] text-slate-400 font-medium">Pick fields from the library on the left</p>
                  </div>
                ) : (
                  <div className="rounded-xl overflow-hidden border border-slate-200 bg-white">
                    <div className="grid grid-cols-12 gap-2 px-4 py-2 bg-slate-50 border-b border-slate-100 text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                      <div className="col-span-4">Field</div>
                      <div className="col-span-3">SQL Type</div>
                      <div className="col-span-2 text-center">Nullable</div>
                      <div className="col-span-2">Default</div>
                      <div className="col-span-1" />
                    </div>
                    {columns.map((col, idx) => (
                      <div key={col.field_code}
                        className="grid grid-cols-12 gap-2 px-4 py-2.5 items-center border-b border-slate-50 hover:bg-slate-50 transition-colors">
                        <div className="col-span-4">
                          <p className="text-[11px] font-semibold text-slate-700 truncate">{col.field_label}</p>
                          <p className="text-[9px] font-mono text-slate-400 truncate">{col.field_code}</p>
                        </div>
                        <div className="col-span-3">
                          {sqlTypeBadge(col.sql_type)}
                        </div>
                        <div className="col-span-2 flex justify-center">
                          <button onClick={() => updateCol(col.field_code, 'is_nullable', !col.is_nullable)}
                            className="w-8 h-4 rounded-full transition-all relative"
                            style={{ background: col.is_nullable ? '#10b981' : '#e2e8f0' }}>
                            <span className="absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all"
                              style={{ left: col.is_nullable ? '18px' : '2px' }} />
                          </button>
                        </div>
                        <div className="col-span-2">
                          <input
                            value={col.default_value || ''}
                            onChange={e => updateCol(col.field_code, 'default_value', e.target.value)}
                            placeholder="—"
                            className="w-full text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 font-mono"
                          />
                        </div>
                        <div className="col-span-1 flex justify-end">
                          <button onClick={() => removeCol(col.field_code)}
                            className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 transition-all">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Computed columns — only for create mode */}
              {!isEdit && (
                <ComputedColSection
                  computedCols={computedCols}
                  setComputedCols={setComputedCols}
                  availableCols={columns}
                />
              )}

              {/* Common columns (read-only) + is_active toggle */}
              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-2 block flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                  System Columns (auto-included)
                </label>
                <div className="rounded-xl overflow-hidden border border-slate-100">
                  {COMMON_COLS_HEAD.map(col => (
                    <div key={col.column_name}
                      className="flex items-center px-4 py-2 border-b border-slate-50 bg-slate-50/60">
                      <span className="text-[11px] font-mono text-slate-400 w-32 flex-shrink-0">{col.column_name}</span>
                      <span className="text-[10px] text-slate-400 flex-1">{col.data_type}</span>
                      <span className="text-[9px] text-slate-300 font-medium">{col.info}</span>
                    </div>
                  ))}
                  {/* is_active — optional toggle, sits before created_at */}
                  <div className="flex items-center px-4 py-2 border-b border-slate-50"
                    style={{ background: includeIsActive ? '#f0fdf4' : '#f8fafc' }}>
                    <span className="text-[11px] font-mono w-32 flex-shrink-0"
                      style={{ color: includeIsActive ? '#059669' : '#94a3b8' }}>is_active</span>
                    <span className="text-[10px] text-slate-400 flex-1">boolean DEFAULT TRUE</span>
                    <button
                      onClick={() => setIncludeIsActive(v => !v)}
                      className="w-8 h-4 rounded-full transition-all relative flex-shrink-0"
                      style={{ background: includeIsActive ? '#10b981' : '#e2e8f0' }}
                      title="Toggle is_active column"
                    >
                      <span className="absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all"
                        style={{ left: includeIsActive ? '18px' : '2px' }} />
                    </button>
                  </div>
                  {COMMON_COLS_TAIL.map(col => (
                    <div key={col.column_name}
                      className="flex items-center px-4 py-2 border-b border-slate-50 bg-slate-50/60">
                      <span className="text-[11px] font-mono text-slate-400 w-32 flex-shrink-0">{col.column_name}</span>
                      <span className="text-[10px] text-slate-400 flex-1">{col.data_type}</span>
                      <span className="text-[9px] text-slate-300 font-medium">{col.info}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Existing columns (edit mode) */}
              {isEdit && existingCols?.length > 0 && (
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-2 block flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-300" />
                    Existing Columns (locked)
                  </label>
                  <div className="rounded-xl overflow-hidden border border-blue-100">
                    {existingCols.filter(c => !COMMON_COLS.map(cc => cc.column_name).includes(c.column_name)).map(col => (
                      <div key={col.column_name} className="flex items-center px-4 py-2 border-b border-blue-50 bg-blue-50/30">
                        <span className="text-[11px] font-mono text-slate-500 w-32 flex-shrink-0">{col.column_name}</span>
                        <span className="text-[10px] text-slate-400 flex-1">{col.data_type}</span>
                        <span className="text-[9px] text-slate-300">{col.is_nullable === 'YES' ? 'nullable' : 'NOT NULL'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-2xl mx-auto">
              <DdlPreview ddl={ddl} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Table List ───────────────────────────────────────────────────────────────

function TableCard({ table, onClick }) {
  return (
    <button onClick={onClick}
      className="group bg-white rounded-xl border border-slate-200 hover:border-emerald-300 hover:shadow-md transition-all text-left overflow-hidden"
      style={{ borderLeftWidth: 3, borderLeftColor: '#10b981' }}>
      <div className="p-4">
        <div className="flex items-start justify-between mb-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center"
            style={{ background: '#d1fae5' }}>
            <Table2 className="h-4 w-4 text-emerald-600" />
          </div>
          <PenSquare className="h-3.5 w-3.5 text-slate-300 group-hover:text-emerald-500 transition-colors" />
        </div>
        <p className="font-semibold text-slate-800 text-sm font-mono truncate mb-2">{table.table_name}</p>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1 text-[10px] text-slate-400">
            <Columns className="h-3 w-3" /> {table.column_count} cols
          </span>
          <span className="flex items-center gap-1 text-[10px] text-slate-400">
            <Rows className="h-3 w-3" /> {table.row_count.toLocaleString()} rows
          </span>
        </div>
      </div>
      <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/60">
        <span className="text-[11px] font-medium text-emerald-600">Open →</span>
      </div>
    </button>
  )
}

// ─── Main TableDesigner ───────────────────────────────────────────────────────

export default function TableDesigner({ onDesignChange }) {
  const qc = useQueryClient()
  const [view, setView]             = useState('list') // 'list' | 'create' | 'edit'
  const [editTableName, setEditTN]  = useState(null)
  const [search, setSearch]         = useState('')

  const { data: tables = [], isLoading: tablesLoading } = useQuery({
    queryKey: ['db-designer-tables'],
    queryFn:  dbDesignerApi.listTables,
  })

  const { data: fields = [] } = useQuery({
    queryKey: ['db-designer-fields'],
    queryFn:  dbDesignerApi.fieldLibrary,
  })

  const { data: existingColsData } = useQuery({
    queryKey: ['db-designer-cols', editTableName],
    queryFn:  () => dbDesignerApi.getColumns(editTableName),
    enabled:  !!editTableName,
  })

  const createMutation = useMutation({
    mutationFn: ({ tableName, columns, includeIsActive, computedCols }) =>
      dbDesignerApi.createTable({
        table_name: tableName,
        columns,
        include_is_active: includeIsActive,
        computed_columns: computedCols,
      }),
    onSuccess: (data) => {
      toast.success(`Table "${data.table_name}" created`)
      qc.invalidateQueries({ queryKey: ['db-designer-tables'] })
      setView('list')
    },
    onError: (e) => toast.error(e.response?.data?.detail || 'Create failed'),
  })

  const addColsMutation = useMutation({
    mutationFn: ({ tableName, columns }) => dbDesignerApi.addColumns(tableName, { columns }),
    onSuccess: (data) => {
      toast.success(`Added ${data.added_columns.length} column(s)`)
      qc.invalidateQueries({ queryKey: ['db-designer-tables'] })
      qc.invalidateQueries({ queryKey: ['db-designer-cols', editTableName] })
      setView('list')
    },
    onError: (e) => toast.error(e.response?.data?.detail || 'Add columns failed'),
  })

  const openEdit = (table) => {
    setEditTN(table.table_name)
    setView('edit')
  }

  const handleSave = (tableName, columns, includeIsActive, computedCols = []) => {
    if (view === 'create') {
      createMutation.mutate({ tableName, columns, includeIsActive, computedCols })
    } else {
      addColsMutation.mutate({ tableName: editTableName, columns })
    }
    onDesignChange?.()
  }

  const isSaving = createMutation.isPending || addColsMutation.isPending

  const filtered = useMemo(() =>
    tables.filter(t => !search || t.table_name.toLowerCase().includes(search.toLowerCase())),
    [tables, search]
  )

  // ── Editor view ──
  if (view === 'create' || view === 'edit') {
    return (
      <TableEditor
        tableName={view === 'edit' ? editTableName : null}
        existingCols={existingColsData?.columns}
        fields={fields}
        onSave={handleSave}
        onBack={() => { setView('list'); setEditTN(null) }}
        isSaving={isSaving}
      />
    )
  }

  // ── List view ──
  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex-shrink-0 px-6 py-4 flex items-center gap-3 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-3 flex-1">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: '#d1fae5' }}>
            <Database className="h-4 w-4 text-emerald-600" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800">Tables</h2>
            <p className="text-[10px] text-slate-400">
              {tables.length} table{tables.length !== 1 ? 's' : ''} with <code className="bg-slate-100 px-1 rounded font-mono">tb_</code> prefix
            </p>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search tables…"
            className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-100 w-48"
          />
        </div>
        <button onClick={() => { setEditTN(null); setView('create') }}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[12px] font-bold text-white"
          style={{ background: 'linear-gradient(135deg,#059669,#0d9488)', boxShadow: '0 2px 8px rgba(5,150,105,0.3)' }}>
          <Plus className="h-4 w-4" />
          New Table
        </button>
      </div>

      {/* Table grid */}
      <div className="flex-1 overflow-y-auto p-6">
        {tablesLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-6 w-6 text-emerald-500 animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
              style={{ background: 'linear-gradient(135deg,#d1fae5,#a7f3d0)' }}>
              <Database className="h-8 w-8 text-emerald-500" />
            </div>
            <p className="text-sm font-semibold text-slate-600 mb-1">
              {search ? 'No matching tables' : 'No tb_ tables yet'}
            </p>
            <p className="text-[12px] text-slate-400">
              {search ? 'Try a different search term' : 'Click "New Table" to design your first table'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map(t => (
              <TableCard key={t.table_name} table={t} onClick={() => openEdit(t)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
