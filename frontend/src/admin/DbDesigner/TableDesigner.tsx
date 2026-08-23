import React, { useState, useMemo, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { dbDesignerApi } from '../../core/api/dbDesignerApi'
import {
  Plus, Search, X, ChevronLeft, Database, Table2, Copy, Check,
  Columns, Hash, ToggleLeft, Calendar, Type, ArrowUpDown, Loader2,
  PenSquare, Rows, Filter, AlignLeft, FunctionSquare,
  Trash2, Key, Zap, Link, Lock,
} from 'lucide-react'
import { toast } from 'sonner'

// ─── Constants ────────────────────────────────────────────────────────────────

const COMMON_COLS_HEAD = [
  { column_name: 'id',        data_type: 'bigint',  info: 'Auto PK'   },
  { column_name: 'row_id',    data_type: 'uuid DEFAULT gen_random_uuid()', info: 'Row UUID' },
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

// Colour-coded tag for system-column roles (PK / FK / timestamp / user ref)
const SYS_INFO_COLOR = {
  'Auto PK':        { bg: '#eef2ff', color: '#4f46e5' },  // indigo
  'Row UUID':       { bg: '#f0fdfa', color: '#0d9488' },  // teal
  'Tenant FK':      { bg: '#eff6ff', color: '#2563eb' },  // blue
  'Entity FK':      { bg: '#eff6ff', color: '#2563eb' },
  'Branch FK':      { bg: '#eff6ff', color: '#2563eb' },
  'Auto timestamp': { bg: '#f5f3ff', color: '#7c3aed' },  // violet
  'User ref':       { bg: '#ecfeff', color: '#0891b2' },  // cyan
}
function sysInfoBadge(info) {
  const c = SYS_INFO_COLOR[info] || { bg: '#f1f5f9', color: '#64748b' }
  return (
    <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full" style={{ background: c.bg, color: c.color }}>
      {info}
    </span>
  )
}

function generateDdl(tableName: any, columns: any[], includeIsActive = true, computedCols: any[] = [], fks: any[] = [], indexes: any[] = []) {
  const tname = tableName ? (tableName.startsWith('tb_') ? tableName : `tb_${tableName.toLowerCase().replace(/\s+/g, '_')}`) : 'tb_your_table'
  const head = [
    '  id BIGSERIAL PRIMARY KEY',
    '  row_id UUID NOT NULL DEFAULT gen_random_uuid()',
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
  const fkDefs = fks.filter(f => f.col && f.refTable).map(f => {
    const cname = `fk_${tname}_${f.col}`
    return `  CONSTRAINT "${cname}" FOREIGN KEY ("${f.col}") REFERENCES "${f.refTable}"("${f.refCol || 'id'}") ON DELETE ${f.onDelete || 'RESTRICT'}`
  })
  let sql = `CREATE TABLE "${tname}" (\n${[...head, ...userCols, ...generatedCols, ...fkDefs, ...tail].join(',\n')}\n);`
  indexes.filter(i => i.cols?.length).forEach(i => {
    const iname = i.name || `idx_${tname}_${i.cols.join('_')}`
    const u = i.unique ? 'UNIQUE ' : ''
    const using = i.type && i.type !== 'BTREE' ? ` USING ${i.type}` : ''
    sql += `\nCREATE ${u}INDEX IF NOT EXISTS "${iname}" ON "${tname}"${using} (${i.cols.map(c => `"${c}"`).join(', ')});`
  })
  return sql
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
  const containerRef          = useRef<any>(null)
  const inputRef              = useRef<any>(null)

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

  const visible = useMemo<any>(() =>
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
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState('ALL')

  const categories = useMemo<any>(() => {
    const cats = [...new Set(fields.map(f => f.category).filter(Boolean))]
    return ['ALL', ...cats.sort()]
  }, [fields])

  const filtered = useMemo<any>(() => fields.filter(f => {
    const matchCat = cat === 'ALL' || f.category === cat
    const matchQ = !search || f.field_label.toLowerCase().includes(search.toLowerCase()) ||
      f.field_code.toLowerCase().includes(search.toLowerCase())
    return matchCat && matchQ
  }), [fields, cat, search])

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 flex-shrink-0 border-b border-slate-200 bg-gradient-to-r from-emerald-50/70 to-white">
        <div className="flex items-center justify-between mb-2">
          <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-widest">Field Library</p>
          <button
            onClick={() => navigate('/admin/field-library')}
            title="Add new field to library"
            className="w-6 h-6 rounded-lg flex items-center justify-center transition-all"
            style={{ background: '#f1f5f9', color: '#64748b' }}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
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

// token → colour
function tokenStyle(t) {
  const v = t.trim()
  if (['+','-','*','/'].includes(v))                       return { bg:'#fef3c7', color:'#b45309' } // amber – arithmetic
  if (['(',')'].includes(v))                                return { bg:'#fef9c3', color:'#854d0e' } // amber-dim – grouping
  if (['>=','<=','>','<','=','<>','!='].includes(v))        return { bg:'#dbeafe', color:'#1d4ed8' } // blue – comparison
  if (['AND','OR','NOT'].includes(v))                       return { bg:'#fce7f3', color:'#be185d' } // pink – logical
  if (v === '||')                                           return { bg:'#e0f2fe', color:'#0369a1' } // sky – concat
  if (v.endsWith('(') || ['ROUND','COALESCE','NULLIF','ABS','CEIL','FLOOR','GREATEST','LEAST','CASE WHEN','THEN','ELSE','END'].includes(v))
                                                            return { bg:'#dcfce7', color:'#166534' } // green – function
  return { bg:'#ede9fe', color:'#6d28d9' }                                                          // violet – column
}

const OP_GROUPS = [
  {
    label: 'Arithmetic',
    ops: [
      { label: '+',  val: ' + ' },
      { label: '−',  val: ' - ' },
      { label: '×',  val: ' * ' },
      { label: '÷',  val: ' / ' },
      { label: '(',  val: '('   },
      { label: ')',  val: ')'   },
    ],
    style: { bg:'#fef3c7', color:'#b45309', border:'#fde68a' },
  },
  {
    label: 'Comparison',
    ops: [
      { label: '≥',  val: ' >= ' },
      { label: '≤',  val: ' <= ' },
      { label: '>',  val: ' > '  },
      { label: '<',  val: ' < '  },
      { label: '=',  val: ' = '  },
      { label: '≠',  val: ' <> ' },
    ],
    style: { bg:'#dbeafe', color:'#1d4ed8', border:'#bfdbfe' },
  },
  {
    label: 'Logical',
    ops: [
      { label: 'AND', val: ' AND ' },
      { label: 'OR',  val: ' OR '  },
      { label: 'NOT', val: ' NOT ' },
    ],
    style: { bg:'#fce7f3', color:'#be185d', border:'#fbcfe8' },
  },
  {
    label: 'Text',
    ops: [
      { label: '||', val: ' || ' },
    ],
    style: { bg:'#e0f2fe', color:'#0369a1', border:'#bae6fd' },
  },
  {
    label: 'Functions',
    ops: [
      { label: 'ROUND(',    val: 'ROUND('    },
      { label: 'ABS(',      val: 'ABS('      },
      { label: 'CEIL(',     val: 'CEIL('     },
      { label: 'FLOOR(',    val: 'FLOOR('    },
      { label: 'COALESCE(', val: 'COALESCE(' },
      { label: 'NULLIF(',   val: 'NULLIF('   },
      { label: 'GREATEST(', val: 'GREATEST(' },
      { label: 'LEAST(',    val: 'LEAST('    },
      { label: 'CASE WHEN', val: ' CASE WHEN ' },
      { label: 'THEN',      val: ' THEN '    },
      { label: 'ELSE',      val: ' ELSE '    },
      { label: 'END',       val: ' END '     },
    ],
    style: { bg:'#dcfce7', color:'#166534', border:'#bbf7d0' },
  },
]

function ExpressionBuilder({ tokens, onAppend, onBackspace, onClear, availableCols }) {
  return (
    <div className="space-y-2.5">
      {/* Expression display */}
      <div className="relative min-h-[40px] px-3 py-2 rounded-xl border border-violet-200 bg-white font-mono text-xs flex items-start gap-1 flex-wrap"
        style={{ minHeight: 40 }}>
        {tokens.length === 0
          ? <span className="text-slate-300 select-none text-[11px]">Click columns and operators below to build…</span>
          : tokens.map((t, i) => {
              const s = tokenStyle(t)
              return (
                <span key={i} className="px-1.5 py-0.5 rounded text-[11px] font-semibold font-mono"
                  style={{ background: s.bg, color: s.color }}>
                  {t}
                </span>
              )
            })
        }
        {tokens.length > 0 && (
          <div className="ml-auto flex items-center gap-1.5 flex-shrink-0">
            <button onClick={onBackspace}
              className="text-[10px] font-bold px-1.5 py-0.5 rounded transition-colors hover:bg-red-50 hover:text-red-400 text-slate-400"
              title="Remove last token">⌫</button>
            <button onClick={onClear}
              className="text-[9px] px-1.5 py-0.5 rounded transition-colors hover:bg-red-50 hover:text-red-400 text-slate-400">
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Column chips */}
      {availableCols.length > 0 ? (
        <div>
          <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Columns</p>
          <div className="flex flex-wrap gap-1.5">
            {availableCols.map(col => (
              <button key={col.field_code} type="button"
                onClick={() => onAppend(col.field_code)}
                className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold transition-all hover:scale-105"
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

      {/* Operator groups */}
      <div className="space-y-1.5">
        {OP_GROUPS.map(group => (
          <div key={group.label} className="flex items-center gap-2">
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider w-16 flex-shrink-0">
              {group.label}
            </span>
            <div className="flex flex-wrap gap-1">
              {group.ops.map(op => (
                <button key={op.label} type="button"
                  onClick={() => onAppend(op.val)}
                  className="px-2 h-7 rounded-lg text-[11px] font-bold font-mono transition-all hover:scale-105"
                  style={{
                    background: group.style.bg,
                    color:      group.style.color,
                    border:     `1px solid ${group.style.border}`,
                  }}>
                  {op.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ComputedColSection({ computedCols, setComputedCols, availableCols }) {
  const [open, setOpen]     = useState(false)
  const [form, setForm]     = useState({ name: '', sql_type: '' })
  const [tokens, setTokens] = useState<any[]>([])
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

// ─── Generic Searchable Select ────────────────────────────────────────────────

function SearchableSelect({ options, value, onChange, placeholder = 'Select…' }) {
  const [open, setOpen] = useState(false)
  const [q, setQ]       = useState('')
  const ref             = useRef<any>(null)
  const inputRef        = useRef<any>(null)

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 40) }, [open])
  useEffect(() => {
    const h = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const visible = options.filter(o => !q || o.toLowerCase().includes(q.toLowerCase()))

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 hover:border-emerald-400 transition-colors focus:outline-none"
        style={open ? { borderColor: '#10b981', boxShadow: '0 0 0 2px rgba(16,185,129,0.12)' } : {}}>
        <span className={value ? 'text-slate-700 font-medium' : 'text-slate-400'}>{value || placeholder}</span>
        <svg className="h-3.5 w-3.5 text-slate-400" style={{ transform: open ? 'rotate(180deg)' : '' }}
          viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" />
        </svg>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden"
          style={{ boxShadow: '0 8px 24px rgba(0,0,0,0.1)' }}>
          <div className="p-2 border-b border-slate-100">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
              <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Search…"
                className="w-full pl-6 pr-2 py-1 text-[11px] rounded-md border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-400" />
            </div>
          </div>
          <div className="max-h-44 overflow-y-auto py-1" style={{ scrollbarWidth: 'thin' }}>
            {visible.length === 0
              ? <p className="text-[11px] text-slate-400 text-center py-3">No match</p>
              : visible.map(o => (
                <button key={o} type="button" onClick={() => { onChange(o); setOpen(false); setQ('') }}
                  className="w-full text-left px-3 py-1.5 text-[11px] hover:bg-emerald-50 transition-colors"
                  style={value === o ? { background: '#f0fdf4', color: '#059669', fontWeight: 600 } : { color: '#334155' }}>
                  {o}
                  {value === o && <span className="float-right text-emerald-500">✓</span>}
                </button>
              ))
            }
          </div>
        </div>
      )}
    </div>
  )
}

// ─── FK Form (shared between create and edit modes) ───────────────────────────

const ON_DELETE_OPTS = ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION']

function FKForm({ availableCols, allTableNames, onAdd, onCancel }) {
  const [col, setCol]       = useState('')
  const [refTable, setRef]  = useState('')
  const [refCol, setRefCol] = useState('id')
  const [onDel, setOnDel]   = useState('RESTRICT')

  const { data: refColsData } = useQuery({
    queryKey: ['db-designer-cols', refTable],
    queryFn: () => dbDesignerApi.getColumns(refTable),
    enabled: !!refTable,
    select: d => d.columns.map(c => c.column_name),
  })
  const refCols = refColsData || ['id']

  const submit = () => {
    if (!col)      { toast.error('Select a column'); return }
    if (!refTable) { toast.error('Select reference table'); return }
    onAdd({ col, refTable, refCol, onDelete: onDel })
    setCol(''); setRef(''); setRefCol('id'); setOnDel('RESTRICT')
  }

  const cls = 'w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100'

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/30 p-4 space-y-3">
      <p className="text-[10px] text-blue-600 font-bold uppercase tracking-wider">FOREIGN KEY CONSTRAINT</p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-[10px] font-semibold text-slate-500 mb-1 block">Column</label>
          <select value={col} onChange={e => setCol(e.target.value)} className={cls}>
            <option value="">— select —</option>
            {availableCols.map(c => (
              <option key={c.field_code || c.column_name} value={c.field_code || c.column_name}>
                {c.field_code || c.column_name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-[10px] font-semibold text-slate-500 mb-1 block">On Delete</label>
          <select value={onDel} onChange={e => setOnDel(e.target.value)} className={cls}>
            {ON_DELETE_OPTS.map(o => <option key={o}>{o}</option>)}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-[10px] font-semibold text-slate-500 mb-1 block">References Table</label>
          <SearchableSelect options={allTableNames} value={refTable}
            onChange={v => { setRef(v); setRefCol('id') }} placeholder="Select table…" />
        </div>
        <div>
          <label className="text-[10px] font-semibold text-slate-500 mb-1 block">References Column</label>
          <select value={refCol} onChange={e => setRefCol(e.target.value)} className={cls} disabled={!refTable}>
            {refCols.map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <div className="flex gap-2">
        <button onClick={submit}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-white"
          style={{ background: 'linear-gradient(135deg,#2563eb,#1d4ed8)' }}>
          <Link className="h-3 w-3" /> Add FK
        </button>
        {onCancel && (
          <button onClick={onCancel} className="px-3 py-1.5 rounded-lg text-[11px] text-slate-500 hover:bg-slate-100">Cancel</button>
        )}
      </div>
    </div>
  )
}

// ─── Index Form (shared) ──────────────────────────────────────────────────────

const INDEX_TYPES = ['BTREE', 'HASH', 'GIN', 'GIST']

function IndexForm({ availableCols, tableName, onAdd, onCancel }) {
  const [selCols, setSelCols] = useState<any[]>([])
  const [type, setType]       = useState('BTREE')
  const [unique, setUnique]   = useState(false)

  const toggle = code => setSelCols(p => p.includes(code) ? p.filter(c => c !== code) : [...p, code])

  const submit = () => {
    if (!selCols.length) { toast.error('Select at least one column'); return }
    const name = `idx_${tableName || 'tbl'}_${selCols.join('_')}`
    onAdd({ cols: selCols, type, unique, name })
    setSelCols([]); setType('BTREE'); setUnique(false)
  }

  const cls = 'px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-amber-400'

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/30 p-4 space-y-3">
      <p className="text-[10px] text-amber-600 font-bold uppercase tracking-wider">CREATE INDEX</p>
      <div>
        <label className="text-[10px] font-semibold text-slate-500 mb-1.5 block">Columns (click to select)</label>
        {availableCols.length === 0
          ? <p className="text-[11px] text-slate-400 italic">Add columns first</p>
          : (
            <div className="flex flex-wrap gap-1.5">
              {availableCols.map(c => {
                const code = c.field_code || c.column_name
                const on = selCols.includes(code)
                return (
                  <button key={code} type="button" onClick={() => toggle(code)}
                    className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold transition-all"
                    style={on
                      ? { background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }
                      : { background: '#f8fafc', color: '#64748b', border: '1px solid #e2e8f0' }}>
                    {code}
                    {on && ' ✓'}
                  </button>
                )
              })}
            </div>
          )
        }
      </div>
      <div className="flex items-center gap-3">
        <div>
          <label className="text-[10px] font-semibold text-slate-500 mb-1 block">Type</label>
          <select value={type} onChange={e => setType(e.target.value)} className={cls}>
            {INDEX_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2 mt-4">
          <button type="button" onClick={() => setUnique(v => !v)}
            className="w-8 h-4 rounded-full transition-all relative"
            style={{ background: unique ? '#f59e0b' : '#e2e8f0' }}>
            <span className="absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all"
              style={{ left: unique ? '18px' : '2px' }} />
          </button>
          <span className="text-[11px] text-slate-600 font-medium">Unique</span>
        </div>
      </div>
      <div className="flex gap-2">
        <button onClick={submit}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-white"
          style={{ background: 'linear-gradient(135deg,#d97706,#b45309)' }}>
          <Zap className="h-3 w-3" /> Add Index
        </button>
        {onCancel && (
          <button onClick={onCancel} className="px-3 py-1.5 rounded-lg text-[11px] text-slate-500 hover:bg-slate-100">Cancel</button>
        )}
      </div>
    </div>
  )
}

// ─── Constraint Manager (FK + UNIQUE + CHECK unified) ────────────────────────

const CONSTRAINT_COLORS = {
  FK:     { bg: '#eff6ff', border: '#bfdbfe', text: '#2563eb', badge: '#dbeafe' },
  UNIQUE: { bg: '#f5f3ff', border: '#ddd6fe', text: '#7c3aed', badge: '#ede9fe' },
  CHECK:  { bg: '#fefce8', border: '#fde68a', text: '#b45309', badge: '#fef3c7' },
}

function ConstraintBadge({ type }) {
  const c = CONSTRAINT_COLORS[type] || CONSTRAINT_COLORS.FK
  return (
    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0"
      style={{ background: c.badge, color: c.text }}>
      {type}
    </span>
  )
}

function ConstraintAddForm({ existingCols, allTableNames, onAddFk, onAddConstraint, onCancel }) {
  const [type, setType] = useState('FK')
  const cls = 'w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-blue-400'

  // UNIQUE state
  const [uniqCols, setUniqCols] = useState<any[]>([])
  const toggleUniq = col => setUniqCols(p => p.includes(col) ? p.filter(c => c !== col) : [...p, col])

  // CHECK state
  const [checkExpr, setCheckExpr] = useState('')

  const userCols = (existingCols || []).filter(c =>
    !['id','tenant_id','entity_id','branch_id','is_active','created_at','updated_at','created_by','updated_by'].includes(c.column_name)
  )

  const submit = () => {
    if (type === 'FK') {
      onAddFk()   // FKForm handles its own submit — this path shouldn't fire
    } else if (type === 'UNIQUE') {
      if (!uniqCols.length) { toast.error('Select at least one column'); return }
      onAddConstraint({ type: 'UNIQUE', columns: uniqCols })
      setUniqCols([])
    } else if (type === 'CHECK') {
      if (!checkExpr.trim()) { toast.error('Enter a CHECK expression'); return }
      onAddConstraint({ type: 'CHECK', expression: checkExpr.trim() })
      setCheckExpr('')
    }
  }

  const typeColors = { FK: '#2563eb', UNIQUE: '#7c3aed', CHECK: '#b45309' }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
      {/* Type selector */}
      <div>
        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Constraint Type</label>
        <div className="flex gap-1.5">
          {['FK', 'UNIQUE', 'CHECK'].map(t => (
            <button key={t} type="button" onClick={() => setType(t)}
              className="px-3 py-1 rounded-lg text-[11px] font-bold transition-all"
              style={type === t
                ? { background: typeColors[t], color: '#fff' }
                : { background: '#f1f5f9', color: '#64748b' }}>
              {t === 'FK' ? 'Foreign Key' : t}
            </button>
          ))}
        </div>
      </div>

      {type === 'FK' && (
        <FKForm availableCols={userCols} allTableNames={allTableNames} onAdd={onAddFk} onCancel={null} />
      )}

      {type === 'UNIQUE' && (
        <div className="space-y-3">
          <div>
            <label className="text-[10px] font-semibold text-slate-500 mb-1.5 block">Columns (click to select)</label>
            {userCols.length === 0
              ? <p className="text-[11px] text-slate-400 italic">No user columns available</p>
              : <div className="flex flex-wrap gap-1.5">
                  {userCols.map(c => {
                    const on = uniqCols.includes(c.column_name)
                    return (
                      <button key={c.column_name} type="button" onClick={() => toggleUniq(c.column_name)}
                        className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold transition-all"
                        style={on
                          ? { background: '#ede9fe', color: '#6d28d9', border: '1px solid #ddd6fe' }
                          : { background: '#f8fafc', color: '#64748b', border: '1px solid #e2e8f0' }}>
                        {c.column_name}{on && ' ✓'}
                      </button>
                    )
                  })}
                </div>
            }
          </div>
          <div className="flex gap-2">
            <button onClick={submit}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-white"
              style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)' }}>
              <Plus className="h-3 w-3" /> Add UNIQUE
            </button>
            <button onClick={onCancel} className="px-3 py-1.5 rounded-lg text-[11px] text-slate-500 hover:bg-slate-100">Cancel</button>
          </div>
        </div>
      )}

      {type === 'CHECK' && (
        <div className="space-y-3">
          <div>
            <label className="text-[10px] font-semibold text-slate-500 mb-1 block">Expression</label>
            <input value={checkExpr} onChange={e => setCheckExpr(e.target.value)}
              placeholder="e.g. amount > 0 OR status IN ('A','B')"
              className={cls + ' font-mono'} />
            <p className="text-[9px] text-slate-400 mt-1">Will be wrapped in CHECK (...)</p>
          </div>
          <div className="flex gap-2">
            <button onClick={submit}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-white"
              style={{ background: 'linear-gradient(135deg,#d97706,#b45309)' }}>
              <Plus className="h-3 w-3" /> Add CHECK
            </button>
            <button onClick={onCancel} className="px-3 py-1.5 rounded-lg text-[11px] text-slate-500 hover:bg-slate-100">Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}

function ConstraintManager({ tableName, existingCols, allTableNames }) {
  const qc = useQueryClient()
  const { data: meta = { foreign_keys: [], unique_constraints: [], check_constraints: [] }, isLoading } = useQuery({
    queryKey: ['db-designer-meta', tableName],
    queryFn: () => dbDesignerApi.getTableMeta(tableName),
  })
  const [showForm, setShowForm] = useState(false)

  const addFkMut = useMutation({
    mutationFn: (p: any) => dbDesignerApi.addForeignKey(tableName, { column: p.col, ref_table: p.refTable, ref_column: p.refCol, on_delete: p.onDelete }),
    onSuccess: () => { toast.success('Foreign key added'); qc.invalidateQueries({ queryKey: ['db-designer-meta', tableName] }); setShowForm(false) },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'FK failed'),
  })
  const addConMut = useMutation({
    mutationFn: (p: any) => dbDesignerApi.addConstraint(tableName, p),
    onSuccess: (_, p) => { toast.success(`${p.type} constraint added`); qc.invalidateQueries({ queryKey: ['db-designer-meta', tableName] }); setShowForm(false) },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Constraint failed'),
  })
  const dropMut = useMutation({
    mutationFn: cname => dbDesignerApi.dropConstraint(tableName, cname),
    onSuccess: () => { toast.success('Constraint dropped'); qc.invalidateQueries({ queryKey: ['db-designer-meta', tableName] }) },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Drop failed'),
  })

  const allConstraints = [
    ...(meta.foreign_keys || []).map(r => ({
      key: r.constraint_name, type: 'FK', name: r.constraint_name,
      detail: `${r.column_name} → ${r.ref_table}(${r.ref_column}) ON DELETE ${r.on_delete}`,
    })),
    ...(meta.unique_constraints || []).map(r => ({
      key: r.constraint_name, type: 'UNIQUE', name: r.constraint_name,
      detail: `(${r.columns})`,
    })),
    ...(meta.check_constraints || []).map(r => ({
      key: r.constraint_name, type: 'CHECK', name: r.constraint_name,
      detail: r.check_clause,
    })),
  ]

  return (
    <div className="space-y-4">
      {isLoading ? <p className="text-[11px] text-slate-400">Loading…</p> : (
        allConstraints.length === 0
          ? <div className="rounded-xl border-2 border-dashed border-blue-200 bg-blue-50/40 py-8 text-center">
              <Key className="h-7 w-7 text-blue-300 mx-auto mb-1.5" />
              <p className="text-[12px] text-blue-700/70 font-medium">No constraints defined</p>
            </div>
          : <div className="rounded-xl overflow-hidden border border-blue-300 shadow-sm">
              <div className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-100 border-b border-blue-200 text-[9px] font-bold text-blue-700 uppercase tracking-widest">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                Constraints
                <span className="text-[9px] font-semibold text-blue-700 bg-white border border-blue-200 px-1.5 py-0.5 rounded-full ml-1 normal-case">{allConstraints.length}</span>
              </div>
              {allConstraints.map(c => {
                const clr = CONSTRAINT_COLORS[c.type] || CONSTRAINT_COLORS.FK
                return (
                  <div key={c.key} className="flex items-center gap-3 px-4 py-2.5 border-b border-slate-100 last:border-0"
                    style={{ background: clr.bg + '55' }}>
                    <ConstraintBadge type={c.type} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-mono font-semibold text-slate-700 truncate">{c.name}</p>
                      <p className="text-[10px] text-slate-500 truncate">{c.detail}</p>
                    </div>
                    <button onClick={() => { if (window.confirm(`Drop "${c.name}"?`)) dropMut.mutate(c.name) }}
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 transition-all">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              })}
            </div>
      )}
      {showForm
        ? <ConstraintAddForm
            existingCols={existingCols}
            allTableNames={allTableNames}
            onAddFk={p => addFkMut.mutate(p)}
            onAddConstraint={p => addConMut.mutate(p)}
            onCancel={() => setShowForm(false)}
          />
        : <button onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-all"
            style={{ background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe' }}>
            <Plus className="h-3 w-3" /> Add Constraint
          </button>
      }
    </div>
  )
}

// ─── Index Manager (edit mode) ────────────────────────────────────────────────

function IndexManager({ tableName, existingCols }) {
  const qc = useQueryClient()
  const { data: meta = { indexes: [] }, isLoading } = useQuery({
    queryKey: ['db-designer-meta', tableName],
    queryFn: () => dbDesignerApi.getTableMeta(tableName),
  })
  const [showForm, setShowForm] = useState(false)

  const addMut = useMutation({
    mutationFn: (p: any) => dbDesignerApi.addIndex(tableName, { columns: p.cols, index_type: p.type, unique: p.unique, index_name: p.name }),
    onSuccess: () => { toast.success('Index created'); qc.invalidateQueries({ queryKey: ['db-designer-meta', tableName] }); setShowForm(false) },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Index failed'),
  })
  const dropMut = useMutation({
    mutationFn: iname => dbDesignerApi.dropIndex(tableName, iname),
    onSuccess: () => { toast.success('Index dropped'); qc.invalidateQueries({ queryKey: ['db-designer-meta', tableName] }) },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Drop failed'),
  })

  const idxCols = existingCols || []

  return (
    <div className="space-y-4">
      {isLoading ? <p className="text-[11px] text-slate-400">Loading…</p> : (
        meta.indexes.length === 0
          ? <div className="rounded-xl border-2 border-dashed border-amber-200 bg-amber-50/40 py-8 text-center">
              <Zap className="h-7 w-7 text-amber-400 mx-auto mb-1.5" />
              <p className="text-[12px] text-amber-700/70 font-medium">No indexes defined</p>
            </div>
          : <div className="rounded-xl overflow-hidden border border-amber-300 shadow-sm">
              <div className="flex items-center gap-1.5 px-4 py-1.5 bg-amber-100 border-b border-amber-200 text-[9px] font-bold text-amber-700 uppercase tracking-widest">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                Indexes
                <span className="text-[9px] font-semibold text-amber-700 bg-white border border-amber-200 px-1.5 py-0.5 rounded-full ml-1 normal-case">{meta.indexes.length}</span>
              </div>
              {meta.indexes.map(idx => (
                <div key={idx.indexname} className="flex items-center gap-3 px-4 py-2.5 border-b border-amber-100 last:border-0 bg-amber-50/40">
                  <Zap className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-mono font-semibold text-slate-700 truncate">{idx.indexname}</p>
                    <p className="text-[10px] text-slate-400 font-mono truncate">{idx.indexdef}</p>
                  </div>
                  <button onClick={() => { if (window.confirm(`Drop index "${idx.indexname}"?`)) dropMut.mutate(idx.indexname) }}
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 transition-all">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
      )}
      {showForm
        ? <IndexForm availableCols={idxCols} tableName={tableName} onAdd={p => addMut.mutate(p)} onCancel={() => setShowForm(false)} />
        : <button onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-all"
            style={{ background: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' }}>
            <Plus className="h-3 w-3" /> Add Index
          </button>
      }
    </div>
  )
}

// ─── Editable Column List (existing columns in edit mode) ────────────────────

const COMMON_COL_SET = new Set(['id','row_id','tenant_id','entity_id','branch_id','is_active','created_at','updated_at','created_by','updated_by'])

// Physical datatypes editable in DB Designer (ENCRYPTED is a form-field concept, not a physical type)
const EDIT_DATA_TYPES = ['VARCHAR','TEXT','INTEGER','BIGINT','NUMERIC','BOOLEAN','DATE','TIMESTAMP']
const TYPES_WITH_LENGTH    = new Set(['VARCHAR','CHAR'])
const TYPES_WITH_PRECISION = new Set(['NUMERIC'])
// Parse "VARCHAR(120)" or "NUMERIC(18,4)" from a Postgres info string.
function parseSqlLen(pg) {
  const m = String(pg || '').match(/\((\d+)(?:\s*,\s*(\d+))?\)/)
  if (!m) return { length: null, precision: null, scale: null }
  const a = Number(m[1]); const b = m[2] != null ? Number(m[2]) : null
  return { length: b == null ? a : null, precision: b == null ? null : a, scale: b }
}
const pgToLogical = (pg) => {
  const t = (pg || '').toLowerCase()
  if (t.includes('character varying') || t === 'varchar' || t.includes('char')) return 'VARCHAR'
  if (t === 'text') return 'TEXT'
  if (t === 'integer' || t === 'bigint' || t === 'smallint') return 'INTEGER'
  if (t === 'numeric' || t.includes('numeric') || t === 'double precision' || t === 'real') return 'NUMERIC'
  if (t === 'boolean') return 'BOOLEAN'
  if (t === 'date') return 'DATE'
  if (t.startsWith('timestamp')) return 'TIMESTAMP'
  return 'VARCHAR'
}

function EditableColumnRow({ tableName, col, rowCount = 0 }) {
  const qc = useQueryClient()
  const origType = pgToLogical(col.data_type)
  const origParsed = parseSqlLen(col.data_type)
  const [nullable, setNullable] = useState(col.is_nullable === 'YES')
  const [defVal, setDefVal]     = useState(col.column_default || '')
  const [dtype, setDtype]       = useState(origType)
  const [length, setLength]     = useState<string>(origParsed.length != null ? String(origParsed.length) : '')
  const [precision, setPrec]    = useState<string>(origParsed.precision != null ? String(origParsed.precision) : '')
  const [scale, setScale]       = useState<string>(origParsed.scale != null ? String(origParsed.scale) : '')
  const [dirty, setDirty]       = useState(false)
  // After a successful save the parent query refetches and passes the fresh
  // col through as props — but useState initialisers only fire on first mount,
  // so without this sync the dropdown would keep showing the pre-save value
  // even though the DB (and `col.data_type` caption above) already changed.
  useEffect(() => {
    if (dirty) return   // don't clobber in-progress edits mid-refetch
    setDtype(origType)
    setNullable(col.is_nullable === 'YES')
    setDefVal(col.column_default || '')
  }, [col.data_type, col.is_nullable, col.column_default])   // eslint-disable-line react-hooks/exhaustive-deps
  // Non-empty tables no longer hard-block a type change — Postgres will refuse
  // the ALTER if the cast is unsafe, and the error is surfaced via toast.
  const typeRisky = rowCount > 0

  const mut = useMutation({
    mutationFn: payload => dbDesignerApi.modifyColumn(tableName, col.column_name, payload),
    onSuccess: () => {
      toast.success(`${col.column_name} updated`)
      qc.invalidateQueries({ queryKey: ['db-designer-cols', tableName] })
      setDirty(false)
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Modify failed'),
  })

  const origNullable = col.is_nullable === 'YES'
  const origDef      = col.column_default || ''

  const save = () => {
    const payload: any = {}
    if (nullable !== origNullable) payload.is_nullable = nullable
    if (defVal !== origDef) {
      if (defVal === '') payload.drop_default = true
      else payload.default_value = defVal
    }
    // Type changed OR (still same type but length/precision changed)
    const lenChanged  = TYPES_WITH_LENGTH.has(dtype)    && String(origParsed.length    ?? '') !== length
    const precChanged = TYPES_WITH_PRECISION.has(dtype) && (String(origParsed.precision ?? '') !== precision || String(origParsed.scale ?? '') !== scale)
    if (dtype !== origType || lenChanged || precChanged) {
      payload.data_type = dtype
      if (TYPES_WITH_LENGTH.has(dtype) && length)         payload.length    = Number(length)
      if (TYPES_WITH_PRECISION.has(dtype) && precision)   payload.precision = Number(precision)
      if (TYPES_WITH_PRECISION.has(dtype) && scale !== '') payload.scale    = Number(scale)
    }
    mut.mutate(payload)
  }

  return (
    <div className="grid grid-cols-12 gap-2 px-4 py-2.5 items-center border-b border-blue-50 hover:bg-blue-50/20 transition-colors">
      <div className="col-span-3">
        <p className="text-[11px] font-mono font-semibold text-slate-600 truncate">{col.column_name}</p>
        <p className="text-[9px] text-slate-400 truncate">{col.data_type}</p>
      </div>
      {/* Datatype + length/precision */}
      <div className="col-span-2 flex items-center gap-1">
        <select value={dtype}
          onChange={e => { setDtype(e.target.value); setDirty(true) }}
          title={typeRisky ? `Table has ${rowCount} row(s). Postgres will refuse the change if any row can't be cast — a clear error will be shown.` : ''}
          className={`flex-1 min-w-0 text-[10px] px-1.5 py-1 rounded-lg border bg-white focus:outline-none font-mono ${
            typeRisky ? 'border-amber-300 focus:border-amber-400' : 'border-slate-200 focus:border-blue-300'
          }`}>
          {EDIT_DATA_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        {TYPES_WITH_LENGTH.has(dtype) && (
          <input type="number" min={1} max={65535} value={length}
            onChange={e => { setLength(e.target.value); setDirty(true) }}
            placeholder="len" title="Character length, e.g. 255"
            className="w-12 text-[10px] px-1.5 py-1 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-300 font-mono"/>
        )}
        {TYPES_WITH_PRECISION.has(dtype) && (
          <>
            <input type="number" min={1} max={38} value={precision}
              onChange={e => { setPrec(e.target.value); setDirty(true) }}
              placeholder="p" title="Total digits (precision)"
              className="w-8 text-[10px] px-1 py-1 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-300 font-mono"/>
            <input type="number" min={0} max={20} value={scale}
              onChange={e => { setScale(e.target.value); setDirty(true) }}
              placeholder="s" title="Digits after decimal (scale)"
              className="w-8 text-[10px] px-1 py-1 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-300 font-mono"/>
          </>
        )}
      </div>
      {/* Nullable toggle */}
      <div className="col-span-2 flex items-center gap-1.5">
        <button type="button"
          onClick={() => { setNullable(v => !v); setDirty(true) }}
          className="w-8 h-4 rounded-full transition-all relative flex-shrink-0"
          style={{ background: nullable ? '#10b981' : '#e2e8f0' }}>
          <span className="absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all"
            style={{ left: nullable ? '18px' : '2px' }} />
        </button>
        <span className="text-[9px] text-slate-400">{nullable ? 'nullable' : 'NOT NULL'}</span>
      </div>
      {/* Default value */}
      <div className="col-span-4">
        <input value={defVal} onChange={e => { setDefVal(e.target.value); setDirty(true) }}
          placeholder="default…"
          className="w-full text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-300 font-mono" />
      </div>
      {/* Save button */}
      <div className="col-span-1 flex justify-end">
        {dirty && (
          <button onClick={save} disabled={mut.isPending}
            className="w-6 h-6 rounded-lg flex items-center justify-center transition-all disabled:opacity-50"
            style={{ background: '#dbeafe', color: '#2563eb' }}
            title="Save changes">
            {mut.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
          </button>
        )}
      </div>
    </div>
  )
}

function EditableColumnList({ tableName, existingCols, rowCount = 0 }) {
  const userCols = (existingCols || []).filter(c => !COMMON_COL_SET.has(c.column_name))
  if (userCols.length === 0) return null
  return (
    <div>
      <label className="text-[11px] font-bold text-blue-700 uppercase tracking-widest mb-2 block flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
        Existing Columns
        <span className="text-[9px] font-semibold text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full ml-1">
          {userCols.length} column{userCols.length !== 1 ? 's' : ''}
        </span>
        <span className="text-[9px] font-normal text-slate-400 ml-1">— toggle nullable, change default or datatype, then click ✓</span>
      </label>
      {rowCount > 0 && (
        <p className="text-[10px] text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mb-2 inline-flex items-center gap-1.5">
          <Lock className="h-3 w-3" /> Table has {rowCount.toLocaleString()} row(s) — datatype changes will run an ALTER TYPE USING col::text::newtype; unsafe casts (e.g. text with letters → integer) are rejected by Postgres and shown as a toast.
        </p>
      )}
      <div className="rounded-xl overflow-hidden border border-blue-300 bg-white shadow-sm">
        <div className="grid grid-cols-12 gap-2 px-4 py-2 bg-blue-100 border-b border-blue-200 text-[9px] font-bold text-blue-700 uppercase tracking-widest">
          <div className="col-span-3">Column</div>
          <div className="col-span-2">Datatype</div>
          <div className="col-span-2">Nullable</div>
          <div className="col-span-4">Default</div>
          <div className="col-span-1" />
        </div>
        {userCols.map(col => (
          <EditableColumnRow key={col.column_name} tableName={tableName} col={col} rowCount={rowCount} />
        ))}
      </div>
    </div>
  )
}

// Editable SQL type input for a column in the CREATE-mode grid.
// Splits `VARCHAR(120)` / `NUMERIC(18,4)` into a base picker + inline length/precision inputs.
function CreateColSqlTypeInput({ value, onChange }) {
  const raw = String(value || '').trim()
  const upper = raw.toUpperCase()
  // Extract base type (letters+spaces before parenthesis)
  const baseMatch = upper.match(/^([A-Z][A-Z\s]*[A-Z]|[A-Z])/)
  const base = baseMatch ? baseMatch[1].trim() : upper
  const parsed = parseSqlLen(raw)

  const supportsLen  = TYPES_WITH_LENGTH.has(base)
  const supportsPrec = TYPES_WITH_PRECISION.has(base)

  const rebuild = (b: string, len: string, prec: string, scl: string) => {
    if (TYPES_WITH_LENGTH.has(b) && len)                     return `${b}(${len})`
    if (TYPES_WITH_PRECISION.has(b) && prec && scl !== '')   return `${b}(${prec},${scl})`
    if (TYPES_WITH_PRECISION.has(b) && prec)                 return `${b}(${prec})`
    return b
  }

  const onBaseChange = (b: string) => {
    // reset params when base changes to an incompatible type
    if (TYPES_WITH_LENGTH.has(b))    return onChange(rebuild(b, parsed.length != null ? String(parsed.length) : '255', '', ''))
    if (TYPES_WITH_PRECISION.has(b)) return onChange(rebuild(b, '', parsed.precision != null ? String(parsed.precision) : '18', parsed.scale != null ? String(parsed.scale) : '2'))
    onChange(b)
  }

  const lenStr  = parsed.length    != null ? String(parsed.length)    : ''
  const precStr = parsed.precision != null ? String(parsed.precision) : ''
  const sclStr  = parsed.scale     != null ? String(parsed.scale)     : ''

  return (
    <div className="flex items-center gap-1">
      <select
        value={SQL_TYPE_SUGGESTIONS.includes(base) || EDIT_DATA_TYPES.includes(base) ? base : 'VARCHAR'}
        onChange={e => onBaseChange(e.target.value)}
        className="text-[10px] font-mono px-1.5 py-1 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-emerald-300 flex-1 min-w-0">
        {EDIT_DATA_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
      </select>
      {supportsLen && (
        <input
          value={lenStr}
          onChange={e => onChange(rebuild(base, e.target.value.replace(/\D/g, ''), '', ''))}
          placeholder="len"
          title="Length (e.g. 255)"
          className="w-12 text-[10px] font-mono px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 text-center"
        />
      )}
      {supportsPrec && (
        <>
          <input
            value={precStr}
            onChange={e => onChange(rebuild(base, '', e.target.value.replace(/\D/g, ''), sclStr))}
            placeholder="p"
            title="Precision (e.g. 18)"
            className="w-10 text-[10px] font-mono px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 text-center"
          />
          <input
            value={sclStr}
            onChange={e => onChange(rebuild(base, '', precStr, e.target.value.replace(/\D/g, '')))}
            placeholder="s"
            title="Scale (e.g. 4)"
            className="w-10 text-[10px] font-mono px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-300 text-center"
          />
        </>
      )}
    </div>
  )
}

// Add a Postgres STORED generated column to an EXISTING table (live API call).
function EditComputedColAdder({ tableName, existingCols }) {
  const [open, setOpen]   = useState(false)
  const [form, setForm]   = useState({ name: '', sql_type: '' })
  const [tokens, setTokens] = useState<any[]>([])
  const [showSug, setSug] = useState(false)
  const qc = useQueryClient()

  const setF = (k, v) => setForm(p => ({ ...p, [k]: v }))
  const appendToken = (t) => setTokens(p => [...p, t])
  const backspace   = () => setTokens(p => p.slice(0, -1))
  const clearExpr   = () => setTokens([])
  const reset = () => { setForm({ name: '', sql_type: '' }); setTokens([]); setOpen(false) }

  const addMut = useMutation({
    mutationFn: (payload: any) => dbDesignerApi.addComputed(tableName, payload),
    onSuccess: () => {
      toast.success('Computed column added')
      qc.invalidateQueries({ queryKey: ['db-designer-cols', tableName] })
      reset()
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Add failed'),
  })

  const availableCols = (existingCols || []).map((c: any) => ({
    field_code: c.column_name, field_label: c.column_name, data_type: c.data_type,
  }))
  const existingComputed = (existingCols || []).filter((c: any) => c.is_generated === 'ALWAYS')

  const add = () => {
    if (!form.name.trim())     { toast.error('Column name required'); return }
    if (!form.sql_type.trim()) { toast.error('SQL type required'); return }
    if (!tokens.length)        { toast.error('Build an expression'); return }
    const name = form.name.trim().toLowerCase().replace(/\s+/g, '_')
    if ((existingCols || []).some((c: any) => c.column_name === name)) {
      toast.error('Column with this name already exists'); return
    }
    addMut.mutate({ name, sql_type: form.sql_type.trim(), expression: tokens.join('').trim() })
  }

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between mb-2">
        <label className="text-[11px] font-bold text-violet-700 uppercase tracking-widest flex items-center gap-1.5">
          <FunctionSquare className="h-3.5 w-3.5 text-violet-500" />
          Computed Columns
          {existingComputed.length > 0 &&
            <span className="text-[9px] bg-violet-100 text-violet-600 px-1.5 py-0.5 rounded-full font-bold ml-1">
              {existingComputed.length} existing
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

      {open && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 mb-3 space-y-3">
          <p className="text-[10px] text-violet-600 font-semibold uppercase tracking-wider">
            ALTER TABLE ADD COLUMN … GENERATED ALWAYS AS (expression) STORED
          </p>

          <div>
            <label className="text-[10px] font-semibold text-slate-500 mb-1 block">Column Name</label>
            <input value={form.name} onChange={e => setF('name', e.target.value)}
              placeholder="total_salary"
              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-violet-400 focus:ring-1 focus:ring-violet-100"/>
          </div>

          <div className="relative">
            <label className="text-[10px] font-semibold text-slate-500 mb-1 block">SQL Type</label>
            <input value={form.sql_type}
              onChange={e => { setF('sql_type', e.target.value); setSug(true) }}
              onFocus={() => setSug(true)}
              onBlur={() => setTimeout(() => setSug(false), 150)}
              placeholder="NUMERIC(10,2)"
              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-violet-400 focus:ring-1 focus:ring-violet-100"/>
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
            <button onClick={add} disabled={addMut.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-white disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)' }}>
              <Plus className="h-3 w-3" /> {addMut.isPending ? 'Adding…' : 'Add Column'}
            </button>
            <button onClick={reset} disabled={addMut.isPending}
              className="px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-500 hover:bg-slate-100">
              Cancel
            </button>
          </div>
        </div>
      )}

      {existingComputed.length > 0 && (
        <div className="rounded-xl overflow-hidden border border-violet-100">
          {existingComputed.map((c: any) => (
            <div key={c.column_name}
              className="flex items-start gap-3 px-4 py-2.5 border-b border-violet-50 bg-violet-50/30">
              <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5"
                style={{ background: '#ede9fe' }}>
                <FunctionSquare className="h-3.5 w-3.5 text-violet-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-mono font-semibold text-slate-700">{c.column_name}</span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-violet-100 text-violet-600">{c.data_type}</span>
                  <span className="text-[9px] text-slate-400 font-medium">GENERATED STORED</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Table Editor ─────────────────────────────────────────────────────────────

function TableEditor({ tableName: editTableName, existingCols, rowCount = 0, fields, onSave, onBack, onDrop, isSaving, allTables = [] }) {
  const isEdit = !!editTableName
  const [name, setName] = useState(editTableName || '')
  // Kind: MASTER → master_ prefix; TRANSACTION → tb_ prefix.
  // On edit, derive from the existing table name (frozen — can't be flipped once created).
  const [kind, setKind] = useState<'MASTER' | 'TRANSACTION'>(
    editTableName && editTableName.startsWith('master_') ? 'MASTER' : 'TRANSACTION'
  )
  const [columns, setColumns] = useState<any[]>([])
  const [computedCols, setComputedCols] = useState<any[]>([])
  const [fks, setFks] = useState<any[]>([])
  const [indexes, setIndexes] = useState<any[]>([])
  const [activeTab, setActiveTab] = useState('design')
  const [editSubTab, setEditSubTab] = useState('columns') // 'columns' | 'fk' | 'indexes'
  const [includeIsActive, setIncludeIsActive] = useState(true)

  // ── Optional system columns (toggles; default ON for new tables) ───────────
  const { data: sysColRegistry = [] } = useQuery({
    queryKey: ['db-system-columns'],
    queryFn:  dbDesignerApi.listSystemColumns,
    staleTime: 300000,
  })
  const [sysColsSel, setSysColsSel] = useState<any>(null)   // null = not yet initialised
  useEffect(() => {
    if (sysColsSel === null && sysColRegistry.length) {
      // new table → all ON; edit → none preselected (existing ones detected separately)
      setSysColsSel(new Set(isEdit ? [] : sysColRegistry.map(c => c.name)))
    }
  }, [sysColRegistry, sysColsSel, isEdit])
  const toggleSysCol = (n) => setSysColsSel(prev => {
    const s = new Set(prev || [])
    s.has(n) ? s.delete(n) : s.add(n)
    return s
  })
  const existingSysCols = useMemo(
    () => new Set((existingCols || []).map(c => c.column_name).filter(n => sysColRegistry.some(s => s.name === n))),
    [existingCols, sysColRegistry],
  )
  const _teQc = useQueryClient()
  const addSysMut = useMutation({
    mutationFn: (cols: any) => dbDesignerApi.addSystemColumns(editTableName, cols),
    onSuccess: (d) => {
      toast.success(`Added ${(d.added || []).length} system column(s)`)
      _teQc.invalidateQueries({ queryKey: ['db-designer-cols', editTableName] })
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Add failed'),
  })

  const existingCodeSet = useMemo<any>(() => new Set((existingCols || []).map(c => c.column_name)), [existingCols])
  const hasRowId = existingCodeSet.has('row_id')
  const addRowIdMut = useMutation({
    mutationFn: () => dbDesignerApi.addRowId(editTableName),
    onSuccess: () => {
      toast.success('row_id column added')
      _teQc.invalidateQueries({ queryKey: ['db-designer-cols', editTableName] })
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to add row_id'),
  })
  const selectedCodes = useMemo<any>(() => new Set(columns.map(c => c.field_code)), [columns])

  const addField = (f) => {
    if (selectedCodes.has(f.field_code)) return
    setColumns(prev => [...prev, { ...f, is_nullable: !f.is_required }])
  }

  const removeCol = (code) => setColumns(prev => prev.filter(c => c.field_code !== code))

  const updateCol = (code, key, val) =>
    setColumns(prev => prev.map(c => c.field_code === code ? { ...c, [key]: val } : c))

  const ddl = useMemo<any>(() => {
    if (isEdit) return generateAlterDdl(editTableName, columns)
    return generateDdl(name, columns, includeIsActive, computedCols, fks, indexes)
  }, [isEdit, editTableName, name, columns, includeIsActive, computedCols, fks, indexes])

  const handleSave = () => {
    if (!isEdit && !name.trim()) { toast.error('Enter a table name'); return }
    if (columns.length === 0) { toast.error('Add at least one column'); return }
    onSave(isEdit ? null : name.trim(), columns, includeIsActive, computedCols, fks, indexes, [...(sysColsSel || [])], kind)
  }

  const handleDrop = () => {
    if (!window.confirm(`Drop table "${editTableName}"? This cannot be undone.`)) return
    onDrop?.(editTableName)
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
        {isEdit && (
          <button onClick={handleDrop}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-bold transition-all"
            style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}>
            <Trash2 className="h-3.5 w-3.5" /> Drop Table
          </button>
        )}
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
        <div className="w-72 flex-shrink-0 border-r border-slate-200 bg-white flex flex-col overflow-hidden shadow-[inset_-1px_0_0_rgba(0,0,0,0.02)]">
          <FieldLibraryPicker
            fields={fields}
            selectedCodes={new Set([...selectedCodes, ...existingCodeSet])}
            onAdd={addField}
          />
        </div>

        {/* Right: table canvas or DDL */}
        <div className="flex-1 overflow-y-auto p-6" style={{ background: '#f8fafc' }}>
          {/* Edit sub-tabs (Columns / FK / Indexes) — only in edit mode, design tab */}
          {isEdit && activeTab === 'design' && (
            <div className="max-w-2xl mx-auto mb-4">
              <div className="flex gap-0.5 p-0.5 rounded-xl bg-slate-100 w-fit">
                {[
                  { id: 'columns',     label: 'Columns',     icon: Columns },
                  { id: 'constraints', label: 'Constraints', icon: Key },
                  { id: 'indexes',     label: 'Indexes',     icon: Zap },
                ].map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setEditSubTab(id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all"
                    style={editSubTab === id
                      ? { background: '#fff', color: '#1e293b', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }
                      : { color: '#64748b' }}>
                    <Icon className="h-3 w-3" /> {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isEdit && activeTab === 'design' && editSubTab === 'constraints' ? (
            <div className="max-w-2xl mx-auto">
              <ConstraintManager tableName={editTableName} existingCols={existingCols as any} allTableNames={allTables.map((t: any) => t.table_name)} />
            </div>
          ) : isEdit && activeTab === 'design' && editSubTab === 'indexes' ? (
            <div className="max-w-2xl mx-auto">
              <IndexManager tableName={editTableName} existingCols={existingCols?.filter(c => !['id','tenant_id','entity_id','branch_id','is_active','created_at','updated_at','created_by','updated_by'].includes(c.column_name))} />
            </div>
          ) : activeTab === 'design' ? (
            <div className="max-w-2xl mx-auto space-y-5">
              {/* Kind selector — Master vs Transaction. Drives the prefix (master_ / tb_). */}
              {!isEdit && (
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1.5 block">
                    Kind
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { val: 'TRANSACTION' as const, emoji: '💼', label: 'Transaction / Lookup', hint: 'Prefix: tb_' },
                      { val: 'MASTER'      as const, emoji: '📚', label: 'Master',               hint: 'Prefix: master_' },
                    ].map(opt => {
                      const active = kind === opt.val
                      return (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => setKind(opt.val)}
                          className={`flex items-center gap-2 px-3 py-2 rounded-xl border-2 text-left transition-all ${
                            active
                              ? 'border-emerald-400 bg-emerald-50/60 shadow-sm'
                              : 'border-slate-200 bg-white hover:border-emerald-200'
                          }`}
                        >
                          <span className="text-lg leading-none">{opt.emoji}</span>
                          <div className="min-w-0">
                            <p className={`text-[12px] font-semibold ${active ? 'text-slate-900' : 'text-slate-700'}`}>{opt.label}</p>
                            <p className="text-[10px] font-mono text-slate-500">{opt.hint}</p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Table name (only for create) */}
              {!isEdit && (
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1.5 block">
                    Table Name
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono font-semibold text-slate-400 flex-shrink-0">
                      {kind === 'MASTER' ? 'master_' : 'tb_'}
                    </span>
                    <input
                      value={name.replace(/^(tb_|master_)/i, '')}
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
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-widest flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {isEdit ? 'New Columns to Add' : 'Columns'}
                  </label>
                  {columns.length > 0 && (
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      {columns.length} field{columns.length !== 1 ? 's' : ''}
                    </span>
                  )}
                </div>

                {columns.length === 0 ? (
                  <div className="rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 py-10 text-center">
                    <Database className="h-8 w-8 text-emerald-400 mx-auto mb-2" />
                    <p className="text-[12px] text-emerald-700/70 font-medium">Pick fields from the library on the left</p>
                  </div>
                ) : (
                  <div className="rounded-xl overflow-hidden border border-slate-300 bg-white shadow-sm">
                    <div className="grid grid-cols-12 gap-2 px-4 py-2 bg-slate-100 border-b border-slate-200 text-[9px] font-bold text-slate-500 uppercase tracking-widest">
                      <div className="col-span-4">Field</div>
                      <div className="col-span-3">SQL Type</div>
                      <div className="col-span-2 text-center">Nullable</div>
                      <div className="col-span-2">Default</div>
                      <div className="col-span-1" />
                    </div>
                    {columns.map((col, idx) => (
                      <div key={col.field_code}
                        className="grid grid-cols-12 gap-2 px-4 py-2.5 items-center border-b border-slate-100 last:border-0 hover:bg-emerald-50/40 transition-colors">
                        <div className="col-span-4">
                          <p className="text-[11px] font-semibold text-slate-700 truncate">{col.field_label}</p>
                          <p className="text-[9px] font-mono text-slate-400 truncate">{col.field_code}</p>
                        </div>
                        <div className="col-span-3">
                          <CreateColSqlTypeInput
                            value={col.sql_type}
                            onChange={(v) => updateCol(col.field_code, 'sql_type', v)}
                          />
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

              {/* Existing columns (editable) — sits right after New Columns to Add */}
              {isEdit && existingCols?.length > 0 && (
                <>
                  <EditableColumnList tableName={editTableName} existingCols={existingCols} rowCount={rowCount} />

                  {/* Add optional system columns to this existing table */}
                  {sysColRegistry.some(sc => !existingSysCols.has(sc.name)) && (
                    <div className="mt-4">
                      <label className="text-[11px] font-bold text-indigo-700 uppercase tracking-widest mb-2 block flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                        Add system columns
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {sysColRegistry.filter(sc => !existingSysCols.has(sc.name)).map(sc => (
                          <button key={sc.name} type="button"
                            disabled={addSysMut.isPending}
                            onClick={() => addSysMut.mutate([sc.name])}
                            className="text-[11px] font-mono px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                            title={`Add ${sc.sql_type} · ${sc.label}`}>
                            + {sc.name}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1.5">Adds the column now; values are stamped automatically on save after you Regenerate the form.</p>
                    </div>
                  )}
                </>
              )}

              {/* Computed columns */}
              {!isEdit && (
                <ComputedColSection
                  computedCols={computedCols}
                  setComputedCols={setComputedCols}
                  availableCols={columns}
                />
              )}
              {isEdit && (
                <EditComputedColAdder tableName={editTableName} existingCols={existingCols} />
              )}

              {/* Common columns (read-only) + is_active toggle */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  System Columns (auto-included)
                </label>
                <div className="rounded-xl overflow-hidden border border-slate-300 shadow-sm">
                  <div className="px-4 py-1.5 bg-slate-100 border-b border-slate-200 text-[9px] font-bold text-slate-500 uppercase tracking-widest">
                    Managed automatically
                  </div>
                  {COMMON_COLS_HEAD.map(col => {
                    const rowIdMissing = col.column_name === 'row_id' && isEdit && !hasRowId
                    return (
                      <div key={col.column_name}
                        className="flex items-center px-4 py-2 border-b border-slate-100 last:border-0"
                        style={{ background: rowIdMissing ? '#fffbeb' : '#f8fafc' }}>
                        <span className="text-[11px] font-mono font-semibold text-slate-600 w-32 flex-shrink-0">{col.column_name}</span>
                        <span className="text-[10px] text-slate-400 flex-1">{col.data_type}</span>
                        {rowIdMissing ? (
                          <button type="button"
                            onClick={() => addRowIdMut.mutate()}
                            disabled={addRowIdMut.isPending}
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full border border-amber-300 bg-amber-100 text-amber-700 hover:bg-amber-200 transition-colors disabled:opacity-50 inline-flex items-center gap-1">
                            {addRowIdMut.isPending ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Plus className="h-2.5 w-2.5" />}
                            Add to this table
                          </button>
                        ) : sysInfoBadge(col.info)}
                      </div>
                    )
                  })}
                  {/* is_active — optional toggle, sits before created_at */}
                  <div className="flex items-center px-4 py-2 border-b border-slate-100"
                    style={{ background: includeIsActive ? '#ecfdf5' : '#f8fafc' }}>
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
                      className="flex items-center px-4 py-2 border-b border-slate-100 last:border-0 bg-slate-50">
                      <span className="text-[11px] font-mono font-semibold text-slate-600 w-32 flex-shrink-0">{col.column_name}</span>
                      <span className="text-[10px] text-slate-400 flex-1">{col.data_type}</span>
                      {sysInfoBadge(col.info)}
                    </div>
                  ))}
                </div>

                {/* Optional system columns — toggle add or not (default on); value stamped on save */}
                {sysColRegistry.length > 0 && (
                  <div className="mt-3 rounded-xl overflow-hidden border border-indigo-200 shadow-sm">
                    <div className="px-4 py-1.5 bg-indigo-50 border-b border-indigo-200 text-[9px] font-bold text-indigo-600 uppercase tracking-widest">
                      Optional system columns — auto-filled on save when included
                    </div>
                    {sysColRegistry.map(sc => {
                      const on = !!(sysColsSel && sysColsSel.has(sc.name))
                      return (
                        <div key={sc.name} className="flex items-center px-4 py-2 border-b border-slate-100 last:border-0"
                          style={{ background: on ? '#eef2ff' : '#f8fafc' }}>
                          <span className="text-[11px] font-mono w-40 flex-shrink-0"
                            style={{ color: on ? '#4f46e5' : '#94a3b8' }}>{sc.name}</span>
                          <span className="text-[10px] text-slate-400 flex-1">{sc.sql_type} · {sc.label}</span>
                          <button type="button"
                            onClick={() => toggleSysCol(sc.name)}
                            className="w-8 h-4 rounded-full transition-all relative flex-shrink-0"
                            style={{ background: on ? '#6366f1' : '#e2e8f0' }}
                            title={`Toggle ${sc.name}`}>
                            <span className="absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all"
                              style={{ left: on ? '18px' : '2px' }} />
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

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

function TableCard({ table, onClick, onDrop }) {
  const handleDrop = (e) => {
    e.stopPropagation()
    if (!window.confirm(`Drop table "${table.table_name}"?\nThis cannot be undone.`)) return
    onDrop?.(table.table_name)
  }
  // Masters get a distinct amber stripe + icon tint so they read differently from
  // the emerald transaction tables at a glance. Fall back to name-based inference
  // when the backend hasn't been redeployed with the table_kind field yet.
  const CORE_MASTERS_CARD = ['financial_years','departments','offices','countries','states','cities','t_codes','master_t_codes']
  const isMaster = table.table_kind === 'MASTER'
    || String(table.table_name || '').startsWith('master_')
    || CORE_MASTERS_CARD.includes(table.table_name)
  const stripe   = isMaster ? '#f59e0b' : '#10b981'
  const iconBg   = isMaster ? '#fef3c7' : '#d1fae5'
  const iconClr  = isMaster ? 'text-amber-600' : 'text-emerald-600'
  return (
    <button onClick={onClick}
      className={`group bg-white rounded-lg border border-slate-200 hover:${isMaster ? 'border-amber-300' : 'border-emerald-300'} hover:shadow-sm transition-all text-left overflow-hidden`}
      style={{ borderLeftWidth: 2, borderLeftColor: stripe }}>
      <div className="px-2.5 py-2 flex items-center gap-2">
        {/* Icon */}
        <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0"
          style={{ background: iconBg }}>
          <Table2 className={`h-3 w-3 ${iconClr}`} />
        </div>
        {/* Name + meta */}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-800 text-[12px] font-mono leading-tight break-all">{table.table_name}</p>
          <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-400">
            <span className="flex items-center gap-0.5"><Columns className="h-2.5 w-2.5" />{table.column_count}</span>
            <span className="flex items-center gap-0.5"><Rows className="h-2.5 w-2.5" />{table.row_count.toLocaleString()}</span>
          </div>
        </div>
        {/* Master badge + delete affordance (delete only visible on hover) */}
        <div className="flex items-center gap-1 flex-shrink-0">
          {isMaster && (
            <span className="text-[9px] font-bold uppercase tracking-wider px-1 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200">
              {table.is_core_master ? 'Core' : 'Master'}
            </span>
          )}
          <button onClick={handleDrop}
            className="w-5 h-5 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all text-slate-300 hover:text-red-400 hover:bg-red-50">
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    </button>
  )
}

// ─── Main TableDesigner ───────────────────────────────────────────────────────

export default function TableDesigner({ onDesignChange }) {
  const qc = useQueryClient()
  const [view, setView]             = useState('list') // 'list' | 'create' | 'edit'
  const [editTableName, setEditTN]  = useState<any>(null)
  const [search, setSearch]         = useState('')
  const [kindFilter, setKindFilter] = useState<'ALL' | 'TRANSACTION' | 'MASTER'>('ALL')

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
    mutationFn: ({ tableName, columns, includeIsActive, computedCols, fks, indexes, systemCols, tableKind }: any) =>
      dbDesignerApi.createTable({
        table_name: tableName,
        table_kind: tableKind || 'TRANSACTION',
        columns,
        include_is_active: includeIsActive,
        system_columns: systemCols || [],
        computed_columns: computedCols,
        foreign_keys: fks,
        indexes,
      }),
    onSuccess: (data) => {
      toast.success(`Table "${data.table_name}" created`)
      qc.invalidateQueries({ queryKey: ['db-designer-tables'] })
      // A brand-new master_ table needs to appear in Field Library + Form Designer
      // reference-source pickers immediately — bust every downstream cache.
      qc.invalidateQueries({ queryKey: ['master-tables'] })
      qc.invalidateQueries({ queryKey: ['source-tables'] })
      setView('list')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Create failed'),
  })

  const addColsMutation = useMutation({
    mutationFn: ({ tableName, columns }: any) => dbDesignerApi.addColumns(tableName, { columns }),
    onSuccess: (data) => {
      toast.success(`Added ${data.added_columns.length} column(s)`)
      qc.invalidateQueries({ queryKey: ['db-designer-tables'] })
      qc.invalidateQueries({ queryKey: ['db-designer-cols', editTableName] })
      setView('list')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Add columns failed'),
  })

  const dropMutation = useMutation({
    mutationFn: (name: any) => dbDesignerApi.dropTable(name),
    onSuccess: (_, name) => {
      toast.success(`Table "${name}" dropped`)
      qc.invalidateQueries({ queryKey: ['db-designer-tables'] })
      setView('list')
      setEditTN(null)
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Drop failed'),
  })

  const openEdit = (table) => {
    setEditTN(table.table_name)
    setView('edit')
  }

  const handleSave = (tableName, columns, includeIsActive, computedCols = [], fks = [], indexes = [], systemCols = [], tableKind = 'TRANSACTION') => {
    if (view === 'create') {
      createMutation.mutate({ tableName, columns, includeIsActive, computedCols, fks, indexes, systemCols, tableKind })
    } else {
      addColsMutation.mutate({ tableName: editTableName, columns })
    }
    onDesignChange?.()
  }

  const isSaving = createMutation.isPending || addColsMutation.isPending

  // Kind is normally sent by /db-designer/tables (backend infers from naming +
  // CORE_MASTER_TABLES list). Older backend responses may omit the field, so we
  // fall back to inferring from the table name here.
  const CORE_MASTERS = new Set(['financial_years','departments','offices','countries','states','cities','t_codes','master_t_codes'])
  const kindOf = (t: any): 'MASTER' | 'TRANSACTION' => {
    if (t.table_kind) return t.table_kind
    if (String(t.table_name || '').startsWith('master_')) return 'MASTER'
    if (CORE_MASTERS.has(t.table_name)) return 'MASTER'
    return 'TRANSACTION'
  }
  const filtered = useMemo<any>(() =>
    tables.filter(t =>
      (!search || t.table_name.toLowerCase().includes(search.toLowerCase())) &&
      (kindFilter === 'ALL' || kindOf(t) === kindFilter)
    ),
    [tables, search, kindFilter]
  )

  const txnCount    = tables.filter(t => kindOf(t) === 'TRANSACTION').length
  const masterCount = tables.filter(t => kindOf(t) === 'MASTER').length

  // ── Editor view ──
  if (view === 'create' || view === 'edit') {
    return (
      <TableEditor
        tableName={view === 'edit' ? editTableName : null}
        existingCols={existingColsData?.columns}
        rowCount={existingColsData?.row_count ?? 0}
        fields={fields}
        onSave={handleSave}
        onBack={() => { setView('list'); setEditTN(null) }}
        onDrop={(name) => dropMutation.mutate(name)}
        isSaving={isSaving}
        allTables={tables}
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
            <h2 className="text-sm font-bold text-slate-800">
              {kindFilter === 'MASTER' ? 'Masters' : kindFilter === 'TRANSACTION' ? 'Tables' : 'Tables & Masters'}
            </h2>
            <p className="text-[10px] text-slate-400">
              {kindFilter === 'MASTER'
                ? <>{masterCount} master{masterCount !== 1 ? 's' : ''} (<code className="bg-slate-100 px-1 rounded font-mono">master_</code> + core)</>
                : kindFilter === 'TRANSACTION'
                ? <>{txnCount} table{txnCount !== 1 ? 's' : ''} with <code className="bg-slate-100 px-1 rounded font-mono">tb_</code> prefix</>
                : <>{txnCount} tables · {masterCount} masters</>}
            </p>
          </div>
        </div>
        {/* Kind filter — Tables (tb_) vs Masters (master_ + core legacy) */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-white overflow-hidden">
          {[
            { val: 'ALL' as const,         label: 'All',          count: tables.length },
            { val: 'TRANSACTION' as const, label: 'Tables',       count: txnCount },
            { val: 'MASTER' as const,      label: 'Masters',      count: masterCount },
          ].map(opt => {
            const active = kindFilter === opt.val
            return (
              <button
                key={opt.val}
                type="button"
                onClick={() => setKindFilter(opt.val)}
                className={`px-3 py-1.5 text-[11px] font-semibold border-l first:border-l-0 border-slate-200 transition-colors ${
                  active ? 'bg-emerald-500 text-white' : 'text-slate-600 hover:bg-emerald-50'
                }`}
              >
                {opt.label}
                <span className={`ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[16px] px-1 rounded-full text-[9px] font-bold ${
                  active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-500'
                }`}>{opt.count}</span>
              </button>
            )
          })}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-2">
            {filtered.map(t => (
              <TableCard key={t.table_name} table={t} onClick={() => openEdit(t)} onDrop={(name) => dropMutation.mutate(name)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
