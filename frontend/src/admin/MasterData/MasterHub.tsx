import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { customMasterApi } from '../../core/api/customMasterApi'
import { masterCrudApi } from '../../core/api/masterCrudApi'
import CodeGroupPicker from '../shared/CodeGroupPicker'
import { useAuth } from '../../core/auth/AuthContext'
import {
  Calendar, Building2, Layers, MapPin, Database, Globe, Map, Navigation,
  Plus, Trash2, X, Loader2, AlertTriangle, ChevronRight,
  Link2, Settings2, Sparkles, Code2, BookOpen, Tag, Search,
} from 'lucide-react'
import TourButton from '../TourButton'


// ─── Shared column-builder constants ─────────────────────────────────────────

const COL_TYPES = [
  { value: 'TEXT',    label: 'Text'     },
  { value: 'INTEGER', label: 'Integer'  },
  { value: 'DECIMAL', label: 'Decimal'  },
  { value: 'DATE',    label: 'Date'     },
  { value: 'BOOLEAN', label: 'Yes / No' },
  { value: 'SELECT',  label: 'Dropdown' },
  { value: 'CODE_MASTER', label: 'Code Master' },
]

const BUILTIN_FK_TABLES = [
  { code: 'financial_years', name: 'Financial Years' },
  { code: 'departments',     name: 'Departments'     },
  { code: 'budget_heads',    name: 'Budget Heads'    },
  { code: 'offices',         name: 'Offices'         },
]

const EMPTY_COL = {
  column_code: '', column_label: '', column_type: 'TEXT',
  is_required: false, select_options: '', order_index: 0,
  default_value: '', column_comment: '',
  is_foreign_key: false, fk_ref_table: '', fk_ref_column: 'id',
}

function prepareCol(c, idx) {
  let select_options: any = null
  if (c.column_type === 'SELECT' && !c.is_foreign_key && c.select_options?.trim()) {
    try {
      JSON.parse(c.select_options)
      select_options = c.select_options
    } catch {
      const opts = c.select_options.split(',').map(s => s.trim()).filter(Boolean)
      select_options = JSON.stringify(opts.map(o => ({ value: o, label: o })))
    }
  } else if (c.column_type === 'CODE_MASTER' && c.select_options) {
    // For Code Master columns, select_options holds the code sub-group id.
    select_options = String(c.select_options)
  }
  return {
    ...c,
    column_code:    c.column_code.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
    column_type:    c.is_foreign_key ? 'INTEGER' : c.column_type,
    select_options,
    default_value:  c.default_value?.trim()  || null,
    column_comment: c.column_comment?.trim() || null,
    fk_ref_table:   c.is_foreign_key ? c.fk_ref_table       : null,
    fk_ref_column:  c.is_foreign_key ? (c.fk_ref_column || 'id') : 'id',
    order_index:    idx,
  }
}


// ─── Built-in master groups ───────────────────────────────────────────────────

const BUILTIN_GROUPS = [
  {
    groupLabel: 'Core Masters',
    groupDesc:  'Foundational lookups used across all modules',
    accent:     'from-indigo-500 to-violet-600',
    masters: [
      {
        key:    'financial-years',
        title:  'Financial Years',
        desc:   'Manage fiscal year periods, current year, and open/close status.',
        icon:   Calendar,
        iconBg: 'bg-indigo-100 text-indigo-600',
        badge:  'bg-indigo-50 text-indigo-700 ring-indigo-200',
      },
      {
        key:    'departments',
        title:  'Departments',
        desc:   'Define organisational departments used across all modules.',
        icon:   Building2,
        iconBg: 'bg-violet-100 text-violet-600',
        badge:  'bg-violet-50 text-violet-700 ring-violet-200',
      },
      {
        key:    'budget-heads',
        title:  'Budget Heads',
        desc:   'Chart of accounts — expenditure, revenue and capital heads.',
        icon:   Layers,
        iconBg: 'bg-emerald-100 text-emerald-600',
        badge:  'bg-emerald-50 text-emerald-700 ring-emerald-200',
      },
      {
        key:    'offices',
        title:  'Offices',
        desc:   'Government offices, their type and department mapping.',
        icon:   MapPin,
        iconBg: 'bg-amber-100 text-amber-600',
        badge:  'bg-amber-50 text-amber-700 ring-amber-200',
      },
      {
        key:    't-codes',
        title:  'Transaction Type Codes',
        desc:   'Define transaction types — nature, inventory effect, accounting impact, and flow stages.',
        icon:   Code2,
        iconBg: 'bg-rose-100 text-rose-600',
        badge:  'bg-rose-50 text-rose-700 ring-rose-200',
      },
    ],
  },
  // 'Budget Masters' group removed — account heads & program categories are now
  // custom masters (master_account_heads, master_program_categories) and appear
  // automatically in the Custom Masters section below.
  {
    groupLabel: 'Geographic Masters',
    groupDesc:  'Country → State → City hierarchy for addresses and geo lookups',
    accent:     'from-sky-500 to-teal-500',
    masters: [
      {
        key:    'countries',
        title:  'Countries',
        desc:   'Country master — ISO codes used for state and city mapping.',
        icon:   Globe,
        iconBg: 'bg-sky-100 text-sky-600',
        badge:  'bg-sky-50 text-sky-700 ring-sky-200',
      },
      {
        key:    'states',
        title:  'States / UTs',
        desc:   'Indian states and union territories with country linkage.',
        icon:   Map,
        iconBg: 'bg-teal-100 text-teal-600',
        badge:  'bg-teal-50 text-teal-700 ring-teal-200',
      },
      {
        key:    'cities',
        title:  'Cities',
        desc:   'City master linked to states — with cascading country filter.',
        icon:   Navigation,
        iconBg: 'bg-orange-100 text-orange-600',
        badge:  'bg-orange-50 text-orange-700 ring-orange-200',
      },
    ],
  },
]


// ─── Premium built-in card ────────────────────────────────────────────────────

function BuiltinCard({ master, onClick }) {
  const Icon = master.icon
  return (
    <button
      onClick={onClick}
      className="group relative text-left bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 overflow-hidden w-full"
    >
      {/* Top accent strip */}
      <div className="h-1 w-full bg-gradient-to-r from-slate-200 to-slate-100 group-hover:from-indigo-400 group-hover:to-indigo-300 transition-all duration-300" />

      <div className="p-5">
        {/* Icon */}
        <div className={`inline-flex h-11 w-11 items-center justify-center rounded-xl mb-4 ${master.iconBg}`}>
          <Icon className="h-5 w-5" />
        </div>

        <p className="font-bold text-slate-800 text-sm leading-snug">{master.title}</p>
        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed line-clamp-2">{master.desc}</p>

        {/* Open caret */}
        <div className="mt-4 flex items-center gap-1 text-xs font-semibold text-slate-300 group-hover:text-indigo-500 transition-colors">
          <span>Open</span>
          <ChevronRight className="h-3.5 w-3.5 -translate-x-1 group-hover:translate-x-0 transition-transform" />
        </div>
      </div>
    </button>
  )
}


// ─── Inline Column Builder ────────────────────────────────────────────────────

function ColumnBuilder({ columns, setColumns, customMasters }) {
  const [showForm, setShowForm] = useState(false)
  const [colForm, setColForm]   = useState(EMPTY_COL)
  const setC = (k, v) => setColForm(p => ({ ...p, [k]: v }))

  const { data: refCols = [], isFetching: refColsFetching } = useQuery({
    queryKey: ['table-columns', colForm.fk_ref_table],
    queryFn:  () => customMasterApi.getTableColumns(colForm.fk_ref_table),
    enabled:  colForm.is_foreign_key && !!colForm.fk_ref_table,
    staleTime: 60_000,
  })

  // Code Master groups — for the CODE_MASTER column picker
  const { data: codeGroups = [] } = useQuery({
    queryKey: ['code-master-groups'],
    queryFn:  () => masterCrudApi.listCodeMasterGroups(),
    enabled:  colForm.column_type === 'CODE_MASTER',
    staleTime: 120_000,
  })

  const toggleFK = (checked) => {
    setColForm(p => ({ ...p, is_foreign_key: checked, column_type: checked ? 'INTEGER' : p.column_type, fk_ref_table: '', fk_ref_column: '' }))
  }

  const handleFkTableChange = (table) => {
    setColForm(p => ({ ...p, fk_ref_table: table, fk_ref_column: '' }))
  }

  const addCol = () => {
    const code = colForm.column_code.toLowerCase().replace(/[^a-z0-9_]/g, '_')
    if (!code)                         { alert('Column Code is required'); return }
    if (!colForm.column_label.trim())  { alert('Column Label is required'); return }
    if (colForm.is_foreign_key && !colForm.fk_ref_table) {
      alert('Select a Reference Table for the foreign key'); return
    }
    if (colForm.column_type === 'CODE_MASTER' && !colForm.select_options) {
      alert('Select a Code Master group for this column'); return
    }
    if (columns.some(c => c.column_code === code)) {
      alert(`Column '${code}' already in list`); return
    }
    setColumns(prev => [...prev, { ...colForm, column_code: code }])
    setColForm(EMPTY_COL)
    setShowForm(false)
  }

  const removeCol = (idx) => setColumns(prev => prev.filter((_, i) => i !== idx))

  return (
    <div className="space-y-3">
      {columns.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="min-w-full">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-3 py-2 text-[10px] font-semibold text-slate-500 text-left uppercase tracking-wider">Column</th>
                <th className="px-3 py-2 text-[10px] font-semibold text-slate-500 text-left uppercase tracking-wider">Label</th>
                <th className="px-3 py-2 text-[10px] font-semibold text-slate-500 text-left uppercase tracking-wider">Type / Info</th>
                <th className="px-3 py-2 text-right w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {columns.map((col, idx) => (
                <tr key={idx} className="hover:bg-slate-50">
                  <td className="px-3 py-2">
                    <span className="text-xs font-mono text-slate-700">{col.column_code}</span>
                    {col.is_foreign_key && (
                      <div className="flex items-center gap-1 mt-0.5">
                        <Link2 className="h-3 w-3 text-amber-500" />
                        <span className="text-[10px] text-amber-600 font-mono">→ {col.fk_ref_table}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-xs text-slate-700">{col.column_label}</span>
                    {col.column_comment && (
                      <p className="text-[10px] text-slate-400 italic truncate max-w-[120px]" title={col.column_comment}>
                        {col.column_comment}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-700 rounded font-medium">
                      {col.is_foreign_key ? 'INTEGER (FK)' : col.column_type}
                    </span>
                    {col.default_value && (
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">DEF: {col.default_value}</p>
                    )}
                    {col.is_required && (
                      <span className="text-[10px] text-red-500 ml-1">required</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button onClick={() => removeCol(idx)}
                      className="p-1 text-slate-300 hover:text-red-500 rounded transition-colors">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showForm ? (
        <div className="border border-indigo-200 rounded-lg p-4 bg-indigo-50 space-y-3">
          <p className="text-xs font-semibold text-indigo-800">New Column</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label text-xs">Code <span className="text-red-500">*</span></label>
              <input className="input text-xs font-mono py-1.5" value={colForm.column_code}
                onChange={e => setC('column_code', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                placeholder="vendor_type" />
            </div>
            <div>
              <label className="label text-xs">Label <span className="text-red-500">*</span></label>
              <input className="input text-xs py-1.5" value={colForm.column_label}
                onChange={e => setC('column_label', e.target.value)}
                placeholder="Vendor Type" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label text-xs">Type</label>
              <select className="input text-xs py-1.5 disabled:bg-slate-100 disabled:text-slate-400"
                value={colForm.is_foreign_key ? 'INTEGER' : colForm.column_type}
                disabled={colForm.is_foreign_key}
                onChange={e => setC('column_type', e.target.value)}>
                {COL_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              {colForm.is_foreign_key && <p className="text-[10px] text-amber-600 mt-0.5">Forced INTEGER (FK)</p>}
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                <input type="checkbox" checked={colForm.is_required}
                  onChange={e => setC('is_required', e.target.checked)}
                  className="h-3.5 w-3.5 rounded text-indigo-600" />
                Required
              </label>
            </div>
          </div>
          <div className="border border-amber-200 rounded-lg p-2.5 bg-amber-50 space-y-2">
            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-amber-800">
              <input type="checkbox" checked={colForm.is_foreign_key}
                onChange={e => toggleFK(e.target.checked)}
                className="h-3.5 w-3.5 rounded text-amber-600" />
              <Link2 className="h-3 w-3 text-amber-600" />
              Foreign Key
            </label>
            {colForm.is_foreign_key && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label text-xs">Reference Table <span className="text-red-500">*</span></label>
                  <select className="input text-xs py-1.5" value={colForm.fk_ref_table}
                    onChange={e => handleFkTableChange(e.target.value)}>
                    <option value="">— Select —</option>
                    <optgroup label="Built-in Masters">
                      {BUILTIN_FK_TABLES.map(t => <option key={t.code} value={t.code}>{t.name} ({t.code})</option>)}
                    </optgroup>
                    {customMasters.length > 0 && (
                      <optgroup label="Custom Masters">
                        {customMasters.map(m => <option key={m.master_code} value={m.table_name}>{m.master_name} ({m.table_name})</option>)}
                      </optgroup>
                    )}
                  </select>
                </div>
                <div>
                  <label className="label text-xs">
                    Ref. Column <span className="text-red-500">*</span>
                    {refColsFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-1 text-slate-400" />}
                  </label>
                  <select className="input text-xs py-1.5 font-mono disabled:bg-slate-100 disabled:text-slate-400"
                    value={colForm.fk_ref_column}
                    onChange={e => setC('fk_ref_column', e.target.value)}
                    disabled={!colForm.fk_ref_table || refColsFetching}
                    required={colForm.is_foreign_key}>
                    <option value="">{colForm.fk_ref_table ? '— pick column —' : '— select table first —'}</option>
                    {refCols.map(c => <option key={c.column_name} value={c.column_name}>{c.column_name} ({c.data_type})</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>
          <div className="space-y-2">
            {!colForm.is_foreign_key && colForm.column_type !== 'BOOLEAN' && (
              <div>
                <label className="label text-xs">Default Value
                  <span className="ml-1 text-[10px] font-normal text-slate-400">(DDL DEFAULT clause)</span>
                </label>
                <input className="input text-xs font-mono py-1.5" value={colForm.default_value}
                  onChange={e => setC('default_value', e.target.value)}
                  placeholder={colForm.column_type === 'INTEGER' ? '0' : colForm.column_type === 'TEXT' ? 'e.g. ACTIVE' : ''} />
              </div>
            )}
            <div>
              <label className="label text-xs">Comment
                <span className="ml-1 text-[10px] font-normal text-slate-400">(COMMENT ON COLUMN in DB)</span>
              </label>
              <input className="input text-xs py-1.5" value={colForm.column_comment}
                onChange={e => setC('column_comment', e.target.value)}
                placeholder="Purpose / notes for this column" />
            </div>
          </div>
          {!colForm.is_foreign_key && colForm.column_type === 'SELECT' && (
            <div>
              <label className="label text-xs">Options
                <span className="ml-1 text-[10px] font-normal text-slate-400">(comma-separated)</span>
              </label>
              <input className="input text-xs py-1.5" value={colForm.select_options}
                onChange={e => setC('select_options', e.target.value)}
                placeholder="Option A, Option B, Option C" />
            </div>
          )}
          {!colForm.is_foreign_key && colForm.column_type === 'CODE_MASTER' && (
            <div>
              <label className="label text-xs">Code Master Group
                <span className="ml-1 text-[10px] font-normal text-slate-400">(dropdown values come from this group)</span>
              </label>
              <CodeGroupPicker
                groups={codeGroups}
                value={colForm.select_options}
                onChange={v => setC('select_options', v)}
              />
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => { setShowForm(false); setColForm(EMPTY_COL) }}
              className="btn-secondary text-xs py-1.5 px-3">Cancel</button>
            <button type="button" onClick={addCol}
              className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1">
              <Plus className="h-3 w-3" /> Add to List
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setShowForm(true)}
          className="flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 font-medium">
          <Plus className="h-3.5 w-3.5" /> Add Column
        </button>
      )}
    </div>
  )
}


// ─── New Master modal ─────────────────────────────────────────────────────────

function NewMasterModal({ onClose, onCreated, customMasters }) {
  const qc = useQueryClient()
  const [form, setForm]       = useState({ master_code: '', master_name: '', description: '', module_code: '', lookup_limit: null })
  const [columns, setColumns] = useState<any[]>([])
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const mutation = useMutation({
    mutationFn: customMasterApi.createMaster,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['custom-masters'] })
      onCreated(data.master_code)
      onClose()
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Create failed'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    mutation.mutate({ ...form, initial_columns: columns.map(prepareCol) })
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-start justify-center z-50 p-4 overflow-y-auto pt-10 pb-10">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-auto ring-1 ring-slate-200/60 overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h3 className="font-bold text-slate-800">New Custom Master</h3>
            <p className="text-xs text-slate-400 mt-0.5">Define the table schema and initial columns</p>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Master Code <span className="text-red-500">*</span></label>
                <input className="input font-mono" value={form.master_code}
                  onChange={e => set('master_code', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                  placeholder="e.g. vendors" required />
                <div className="mt-2 flex items-center gap-1.5 px-3 py-2 bg-indigo-50 rounded-lg border border-indigo-200">
                  <Database className="h-3.5 w-3.5 text-indigo-400 flex-shrink-0" />
                  <span className="text-[10px] text-indigo-400 uppercase tracking-widest font-semibold flex-shrink-0">Table</span>
                  <span className="text-xs font-mono font-semibold text-indigo-700 truncate">
                    master_{form.master_code || <span className="text-indigo-300 italic">code</span>}
                  </span>
                </div>
              </div>
              <div>
                <label className="label">Display Name <span className="text-red-500">*</span></label>
                <input className="input" value={form.master_name}
                  onChange={e => set('master_name', e.target.value)}
                  placeholder="e.g. Vendors" required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Description</label>
                <input className="input" value={form.description}
                  onChange={e => set('description', e.target.value)}
                  placeholder="Optional description" />
              </div>
              <div>
                <label className="label">Module (optional)</label>
                <input className="input font-mono" value={form.module_code}
                  onChange={e => set('module_code', e.target.value.toUpperCase())}
                  placeholder="e.g. PROCUREMENT" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Dropdown Limit</label>
                <input type="number" min="1" className="input"
                  value={form.lookup_limit ?? ''}
                  onChange={e => set('lookup_limit', e.target.value === '' ? null : parseInt(e.target.value, 10))}
                  placeholder="Leave blank to show all records" />
                <p className="text-[10px] text-slate-400 mt-1">Max records shown in dropdown lookups. Blank = no limit.</p>
              </div>
            </div>
            <div className="border-t border-slate-100 pt-5">
              <div className="flex items-center gap-2 mb-3">
                <Settings2 className="h-4 w-4 text-slate-400" />
                <p className="text-sm font-semibold text-slate-700">Initial Columns</p>
                {columns.length > 0 && (
                  <span className="text-xs px-1.5 py-0.5 bg-indigo-100 text-indigo-700 rounded-full font-medium">{columns.length}</span>
                )}
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-500 mb-3">
                System columns (<code>code</code>, <code>name</code>, <code>description</code>, <code>is_active</code>) are added automatically.
                Define any extra columns here — you can also add them later from the Columns panel.
              </div>
              <ColumnBuilder columns={columns} setColumns={setColumns} customMasters={customMasters} />
            </div>
          </div>

          <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
            <p className="text-xs text-slate-400">
              {columns.length > 0
                ? `${columns.length} extra column${columns.length !== 1 ? 's' : ''} will be created`
                : 'No extra columns yet — system fields only'}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={mutation.isPending} className="btn-primary flex items-center gap-1.5">
                {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Create &amp; Open
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}


// ─── Main Hub ─────────────────────────────────────────────────────────────────

export default function MasterHub() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user } = useAuth()
  const [showNew,       setShowNew]       = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<any>(null)
  const [search,        setSearch]        = useState('')

  const { data: customMasters = [], isLoading } = useQuery({
    queryKey: ['custom-masters'],
    queryFn:  customMasterApi.listMasters,
  })

  const deleteMutation = useMutation({
    mutationFn: (code: any) => customMasterApi.deleteMaster(code),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['custom-masters'] }); setDeleteConfirm(null) },
    onError: (e: any) => alert(e.response?.data?.detail || 'Delete failed'),
  })

  const totalBuiltin  = BUILTIN_GROUPS.reduce((n, g) => n + g.masters.length, 0)
  const totalCustom   = customMasters.length

  // ── Search filter (matches title/name, code, description) ──────────────────
  const q = search.trim().toLowerCase()
  const hit = (...vals) => !q || vals.some(v => (v || '').toLowerCase().includes(q))

  const filteredGroups = BUILTIN_GROUPS
    .map(g => ({ ...g, masters: g.masters.filter(m => hit(m.title, m.desc)) }))
    .filter(g => g.masters.length > 0)

  const filteredCustom = customMasters.filter(m =>
    hit(m.master_name, m.master_code, m.description, m.module_code))

  return (
    <div className="min-h-full bg-slate-50/70">

      {/* ── Page header ────────────────────────────────────────────────── */}
      <div id="md-header" className="bg-white border-b border-slate-200 shadow-sm px-6 py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-200">
              <Database className="h-4.5 w-4.5 text-white" style={{ width: 18, height: 18 }} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">Master Data</h1>
              <p className="text-sm text-slate-400 mt-0.5">
                Manage lookup tables used across all forms
              </p>
            </div>
          </div>

          {/* Search bar — centered in header */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search masters by name, code or description…"
              className="w-full pl-9 pr-9 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Stats */}
          <div id="md-stats" className="hidden sm:flex items-center gap-3 flex-shrink-0">
            <TourButton pageKey="masters" />
            <div className="text-center px-4 py-2 bg-indigo-50 rounded-xl ring-1 ring-indigo-100">
              <p className="text-lg font-bold text-indigo-700">{totalBuiltin}</p>
              <p className="text-[10px] font-semibold text-indigo-400 uppercase tracking-wider">Built-in</p>
            </div>
            <div className="text-center px-4 py-2 bg-slate-50 rounded-xl ring-1 ring-slate-200">
              <p className="text-lg font-bold text-slate-700">{isLoading ? '—' : totalCustom}</p>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Custom</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Content ────────────────────────────────────────────────────── */}
      <div id="md-builtin-section" className="px-6 py-8 space-y-10 max-w-6xl">

        {/* Built-in groups */}
        {filteredGroups.map(group => (
          <section key={group.groupLabel}>

            {/* Group header */}
            <div className="flex items-center gap-3 mb-4">
              <div className={`h-6 w-1 rounded-full bg-gradient-to-b ${group.accent}`} />
              <div>
                <h2 className="text-sm font-bold text-slate-800">{group.groupLabel}</h2>
                <p className="text-xs text-slate-400 mt-0.5">{group.groupDesc}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {group.masters.map(m => (
                <BuiltinCard
                  key={m.key}
                  master={m}
                  onClick={() => navigate(`/admin/masters/${m.key}`)}
                />
              ))}
            </div>
          </section>
        ))}

        {/* Custom masters */}
        <section id="md-custom-section">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="h-6 w-1 rounded-full bg-gradient-to-b from-slate-400 to-slate-300" />
              <div>
                <h2 className="text-sm font-bold text-slate-800">Custom Masters</h2>
                <p className="text-xs text-slate-400 mt-0.5">Project-specific lookup tables you've created</p>
              </div>
            </div>
            {user?.is_superuser && (
              <button
                id="md-custom-add-btn"
                onClick={() => setShowNew(true)}
                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-colors"
              >
                <Plus className="h-4 w-4" />
                New Master
              </button>
            )}
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map(i => (
                <div key={i} className="bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm p-5 animate-pulse">
                  <div className="h-10 w-10 rounded-xl bg-slate-200 mb-4" />
                  <div className="h-3.5 bg-slate-200 rounded w-3/4 mb-2" />
                  <div className="h-3 bg-slate-100 rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : customMasters.length === 0 ? (
            <div className="bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm p-12 text-center">
              <div className="h-16 w-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-4">
                <Sparkles className="h-7 w-7 text-slate-300" />
              </div>
              <p className="font-semibold text-slate-500 text-sm">No custom masters yet</p>
              <p className="text-xs text-slate-400 mt-1 mb-5">
                Create project-specific lookup tables with custom columns and types.
              </p>
              {user?.is_superuser && (
                <button onClick={() => setShowNew(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-sm">
                  <Plus className="h-4 w-4" /> Create First Master
                </button>
              )}
            </div>
          ) : filteredCustom.length === 0 ? (
            <div className="bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm p-10 text-center">
              <div className="h-14 w-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
                <Search className="h-6 w-6 text-slate-300" />
              </div>
              <p className="text-sm font-medium text-slate-500">No custom masters match “{search}”.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCustom.map(m => (
                <div
                  key={m.master_code}
                  className="group relative bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 overflow-hidden cursor-pointer"
                  onClick={() => navigate(`/admin/masters/custom/${m.master_code}`)}
                >
                  <div className="h-1 w-full bg-gradient-to-r from-slate-200 to-slate-100 group-hover:from-slate-400 group-hover:to-slate-300 transition-all duration-300" />

                  <div className="p-5">
                    <div className="flex items-start justify-between mb-3">
                      <div className="h-10 w-10 rounded-xl bg-slate-100 group-hover:bg-slate-200 flex items-center justify-center transition-colors">
                        <Database className="h-5 w-5 text-slate-500" />
                      </div>
                      {user?.is_superuser && (
                        <button
                          onClick={e => { e.stopPropagation(); setDeleteConfirm(m) }}
                          className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all rounded-lg flex-shrink-0"
                          title="Delete master"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="font-bold text-slate-800 text-sm leading-snug">{m.master_name}</p>
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5 mb-2">{m.master_code}</p>

                    {m.description && (
                      <p className="text-xs text-slate-400 mb-3 line-clamp-2 leading-relaxed">{m.description}</p>
                    )}

                    <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-100">
                      <span className="text-xs text-slate-400">
                        {m.record_count ?? 0} record{m.record_count !== 1 ? 's' : ''}
                      </span>
                      <div className="flex items-center gap-2">
                        {m.module_code && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-500 rounded font-mono">
                            {m.module_code}
                          </span>
                        )}
                        <ChevronRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-indigo-500 -translate-x-1 group-hover:translate-x-0 transition-all" />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Modals */}
      {showNew && (
        <NewMasterModal
          onClose={() => setShowNew(false)}
          onCreated={(code) => navigate(`/admin/masters/custom/${code}`)}
          customMasters={customMasters}
        />
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm ring-1 ring-slate-200/60 overflow-hidden">
            <div className="p-6">
              <div className="flex items-start gap-4">
                <div className="h-10 w-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
                  <AlertTriangle className="h-5 w-5 text-red-500" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Delete custom master?</p>
                  <p className="text-sm text-slate-500 mt-1">
                    <strong>{deleteConfirm.master_name}</strong> and ALL its records will be permanently deleted.
                    This drops the database table and cannot be undone.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-2 justify-end px-6 py-4 bg-slate-50 border-t border-slate-100">
              <button onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                Cancel
              </button>
              <button
                onClick={() => deleteMutation.mutate(deleteConfirm.master_code)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors shadow-sm flex items-center gap-1.5"
              >
                {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
