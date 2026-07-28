import React, { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { masterCrudApi } from '../../core/api/masterCrudApi'
import {
  Plus, Edit2, Trash2, X, Loader2, CheckCircle, XCircle,
  ChevronRight, ChevronUp, ChevronDown, ChevronsUpDown,
  Search, SlidersHorizontal, RotateCcw,
  Calendar, Building2, Layers, MapPin, Globe, Map, Navigation,
  AlertTriangle, Database, Code2, BookOpen, Tag,
} from 'lucide-react'


// ─── Shimmer skeleton ─────────────────────────────────────────────────────────

function Skeleton({ className = '' }) {
  return <div className={`animate-pulse bg-slate-200 rounded ${className}`} />
}

function TableSkeleton({ cols = 3 }) {
  return (
    <tbody>
      {Array.from({ length: 6 }).map((_, i) => (
        <tr key={i} className="border-b border-slate-100">
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} className="px-5 py-4">
              <Skeleton className={`h-3.5 ${j === 0 ? 'w-16' : j === 1 ? 'w-40' : 'w-10'}`} />
            </td>
          ))}
          <td className="px-5 py-4 text-right">
            <div className="flex justify-end gap-2">
              <Skeleton className="h-7 w-7 rounded-lg" />
              <Skeleton className="h-7 w-7 rounded-lg" />
            </div>
          </td>
        </tr>
      ))}
    </tbody>
  )
}


// ─── Api-backed select (used inside form fields) ──────────────────────────────

function ApiSelect({ queryKey, fetchFn, value, onChange, required }) {
  const { data: options = [] as any[], isLoading } = useQuery({
    queryKey: [queryKey],
    queryFn:  fetchFn,
    staleTime: 60_000,
  })
  return (
    <select value={value ?? ''} onChange={e => onChange(e.target.value)} className="input" required={required}>
      <option value="">{isLoading ? 'Loading…' : '— Select —'}</option>
      {(options as any[]).map((o: any) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}


// ─── Single filter dropdown ───────────────────────────────────────────────────

function FilterDropdown({ filterDef, value, depValues, onChange }) {
  const depVal = filterDef.dependsOn ? depValues[filterDef.dependsOn] : undefined

  const { data: options = [] as any[], isLoading } = useQuery({
    queryKey: [filterDef.queryKey, depVal],
    queryFn:  () => filterDef.fetchOptions(depValues),
    staleTime: 60_000,
    enabled: filterDef.dependsOn ? !!depVal : true,
  })

  const isDisabled = filterDef.dependsOn && !depVal

  return (
    <div className="flex flex-col gap-1 min-w-[160px]">
      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest pl-1">
        {filterDef.label}
      </label>
      <div className="relative">
        <select
          value={value ?? ''}
          onChange={e => onChange(filterDef.key, e.target.value || null)}
          disabled={isDisabled}
          className={`
            w-full pl-3 pr-8 py-2 text-sm border rounded-xl appearance-none transition-all
            focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400
            ${isDisabled
              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
              : value
                ? 'bg-indigo-50 border-indigo-300 text-indigo-800 font-medium'
                : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
            }
          `}
        >
          <option value="">
            {isLoading ? 'Loading…' : isDisabled ? `Select ${depValues[filterDef.dependsOn] ? '' : filterDef.dependsOn} first` : `All ${filterDef.label}s`}
          </option>
          {(options as any[]).map((o: any) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {isLoading && (
          <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-slate-400 pointer-events-none" />
        )}
        {!isLoading && (
          <ChevronRight className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 rotate-90 pointer-events-none" />
        )}
      </div>
    </div>
  )
}


// ─── Filter bar ───────────────────────────────────────────────────────────────

function FilterBar({ filterDefs, filters, onFilterChange, onClear }) {
  const hasActive = Object.values(filters).some(Boolean)
  return (
    <div className="flex items-end gap-4 flex-wrap">
      <div className="flex items-center gap-2 text-slate-400 self-end pb-2">
        <SlidersHorizontal className="h-3.5 w-3.5" />
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Filter</span>
      </div>
      {filterDefs.map(fd => (
        <FilterDropdown
          key={fd.key}
          filterDef={fd}
          value={filters[fd.key] || ''}
          depValues={filters}
          onChange={onFilterChange}
        />
      ))}
      {hasActive && (
        <button
          onClick={onClear}
          className="flex items-center gap-1.5 self-end mb-0.5 px-3 py-2 text-xs font-semibold text-slate-500 hover:text-red-600 border border-slate-200 hover:border-red-200 hover:bg-red-50 rounded-xl transition-all"
        >
          <RotateCcw className="h-3 w-3" />
          Clear
        </button>
      )}
    </div>
  )
}


// ─── Premium data table ───────────────────────────────────────────────────────

function DataTable({ columns, data, isLoading, onAdd, onEdit, onDelete, title }) {
  const [deleteConfirm, setDeleteConfirm] = useState<any>(null)
  const [sortCol, setSortCol] = useState<any>(null)
  const [sortDir, setSortDir] = useState('asc')

  const toggleSort = col => { if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc'); else { setSortCol(col); setSortDir('asc') } }
  const SortIcon = ({ col }) => sortCol === col
    ? (sortDir === 'asc' ? <ChevronUp className="h-3 w-3 flex-shrink-0" /> : <ChevronDown className="h-3 w-3 flex-shrink-0" />)
    : <ChevronsUpDown className="h-3 w-3 flex-shrink-0 opacity-30" />

  const sortedData = sortCol ? [...data].sort((a, b) => {
    const va = a[sortCol], vb = b[sortCol]
    if (va == null && vb == null) return 0
    if (va == null) return 1; if (vb == null) return -1
    if (typeof va === 'number' && typeof vb === 'number') return sortDir === 'asc' ? va - vb : vb - va
    return sortDir === 'asc'
      ? String(va).localeCompare(String(vb), 'en', { numeric: true })
      : String(vb).localeCompare(String(va), 'en', { numeric: true })
  }) : data

  const activeCount = data.filter(r => r.is_active !== false).length

  return (
    <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/60 overflow-hidden">

      {/* Table meta bar */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white">
        <div className="flex items-center gap-3">
          {isLoading ? (
            <Skeleton className="h-5 w-24" />
          ) : (
            <>
              <span className="text-xs font-semibold text-slate-600">
                {data.length} {data.length === 1 ? 'record' : 'records'}
              </span>
              {data.length > 0 && (
                <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium px-2 py-0.5 bg-emerald-50 rounded-full">
                  <CheckCircle className="h-3 w-3" />
                  {activeCount} active
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-slate-100">
              {columns.map(c => (
                <th
                  key={c.key}
                  onClick={() => toggleSort(c.key)}
                  className="px-5 py-3.5 text-left text-[11px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap cursor-pointer select-none hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-1">{c.label} <SortIcon col={c.key} /></div>
                </th>
              ))}
              <th className="px-5 py-3.5 text-right text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                Actions
              </th>
            </tr>
          </thead>

          {isLoading ? (
            <TableSkeleton cols={columns.length} />
          ) : data.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={columns.length + 1} className="py-20 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <div className="h-14 w-14 rounded-2xl bg-slate-100 flex items-center justify-center">
                      <Database className="h-7 w-7 text-slate-300" />
                    </div>
                    <p className="text-sm font-medium text-slate-400">No records found</p>
                    <p className="text-xs text-slate-300">
                      Add the first {title}
                    </p>
                    <button
                      onClick={onAdd}
                      className="mt-1 px-4 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors"
                    >
                      + Add Record
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          ) : (
            <tbody>
              {sortedData.map((row, idx) => (
                <tr
                  key={row.id}
                  className={`
                    group border-b border-slate-50 transition-colors duration-100
                    hover:bg-indigo-50/50 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}
                  `}
                >
                  {columns.map(c => (
                    <td key={c.key} className="px-5 py-3.5 text-sm text-slate-700">
                      {c.render ? c.render(row) : (
                        <span className={c.mono ? 'font-mono text-slate-600' : ''}>
                          {row[c.key] ?? <span className="text-slate-300">—</span>}
                        </span>
                      )}
                    </td>
                  ))}
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => onEdit(row)}
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-100 rounded-lg transition-colors"
                        title="Edit"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleteConfirm(row)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>

      {/* Delete confirm */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm ring-1 ring-slate-200/60 overflow-hidden">
            <div className="p-6">
              <div className="flex items-start gap-4">
                <div className="h-10 w-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
                  <AlertTriangle className="h-5 w-5 text-red-500" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Delete record?</p>
                  <p className="text-sm text-slate-500 mt-1">This action cannot be undone.</p>
                </div>
              </div>
            </div>
            <div className="flex gap-2 justify-end px-6 py-4 bg-slate-50 border-t border-slate-100">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { onDelete(deleteConfirm.id); setDeleteConfirm(null) }}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors shadow-sm"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


// ─── Premium form modal ───────────────────────────────────────────────────────

function FormModal({ title, item, fields, queryKey, onCreate, onUpdate, onClose, formColumns }) {
  const qc = useQueryClient()
  const isNew = !item
  const isTwoCols = formColumns === 2

  const [form, setForm] = useState<any>(() => {
    if (item) return { ...item }
    const defaults: any = {}
    fields.forEach(f => { defaults[f.key] = f.default ?? '' })
    return defaults
  })

  const mutation = useMutation({
    mutationFn: (data: any) => isNew ? onCreate(data) : onUpdate(item.id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [queryKey] }); onClose() },
    onError: (e: any) => alert(e.response?.data?.detail || 'Save failed'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    const data: any = {}
    fields.forEach(f => {
      let v = form[f.key]
      if (f.type === 'checkbox') v = !!v
      if (f.type === 'api-select') v = v === '' || v == null ? null : Number(v)
      else if (f.type === 'code-master') v = v === '' || v == null ? null : v
      else if (v === '') v = f.nullable ? null : v
      data[f.key] = v
    })
    mutation.mutate(data)
  }

  const renderField = (f) => {
    if (f.type === 'checkbox') return (
      <label className="flex items-center gap-3 cursor-pointer group mt-1">
        <div className={`relative w-10 h-5 rounded-full transition-colors ${form[f.key] ? 'bg-indigo-500' : 'bg-slate-200'}`}>
          <div className={`absolute top-0.5 h-4 w-4 bg-white rounded-full shadow transition-transform ${form[f.key] ? 'translate-x-5' : 'translate-x-0.5'}`} />
          <input
            type="checkbox"
            checked={!!form[f.key]}
            onChange={e => setForm(p => ({ ...p, [f.key]: e.target.checked }))}
            className="sr-only"
          />
        </div>
        <span className="text-sm text-slate-600">{f.checkLabel || f.label}</span>
      </label>
    )
    if (f.type === 'api-select') return (
      <ApiSelect
        queryKey={f.queryKey}
        fetchFn={f.fetchFn}
        value={form[f.key] ?? ''}
        onChange={v => setForm(p => ({ ...p, [f.key]: v }))}
        required={f.required}
      />
    )
    if (f.type === 'code-master') return (
      <ApiSelect
        queryKey={f.queryKey || `cm-${f.key}`}
        fetchFn={f.fetchFn}
        value={form[f.key] ?? ''}
        onChange={v => setForm(p => ({ ...p, [f.key]: v }))}
        required={f.required}
      />
    )
    if (f.type === 'select') return (
      <select
        value={form[f.key] ?? ''}
        onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
        className="input"
        required={f.required}
      >
        {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )
    return (
      <input
        type={f.type || 'text'}
        value={form[f.key] ?? ''}
        onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
        className="input"
        required={f.required}
        placeholder={f.placeholder || f.label}
      />
    )
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-start justify-center z-50 overflow-y-auto pt-10 pb-10 px-4">
      <div className={`bg-white rounded-2xl shadow-2xl w-full ring-1 ring-slate-200/60 overflow-hidden ${isTwoCols ? 'max-w-3xl' : 'max-w-lg'}`}>

        {/* Modal header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h3 className="font-bold text-slate-800 text-base">
              {isNew ? `Add ${title}` : `Edit ${title}`}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isNew ? 'Fill in the details below' : 'Update the record details'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6">
          <div className={isTwoCols ? 'grid grid-cols-2 gap-x-6 gap-y-5' : 'space-y-5'}>
            {fields.map(f => (
              <div key={f.key} className={isTwoCols && f.fullWidth ? 'col-span-2' : ''}>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  {f.label}
                  {f.required && <span className="text-red-400 ml-0.5">*</span>}
                </label>
                {renderField(f)}
              </div>
            ))}
          </div>

          <div className={`flex gap-2 justify-end pt-5 mt-5 border-t border-slate-100 ${isTwoCols ? '' : ''}`}>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-60 transition-colors shadow-sm flex items-center gap-2"
            >
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {isNew ? 'Create Record' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}


// ─── Master configs ───────────────────────────────────────────────────────────

const ACTIVE_CHIP = (r) => r.is_active
  ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full"><CheckCircle className="h-3 w-3" /> Active</span>
  : <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full"><XCircle className="h-3 w-3" /> Inactive</span>

const STATUS_CHIP = (s) => ({
  OPEN:   <span className="inline-flex text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">Open</span>,
  CLOSED: <span className="inline-flex text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">Closed</span>,
  FROZEN: <span className="inline-flex text-[11px] font-semibold text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">Frozen</span>,
}[s] || <span className="text-slate-400 text-xs">{s}</span>)

const MASTER_CONFIGS = {
  'financial-years': {
    title:    'Financial Years',
    icon:     <Calendar className="h-5 w-5" />,
    iconBg:   'bg-indigo-50 text-indigo-500',
    queryKey: 'financial-years',
    fetchFn:  () => masterCrudApi.listFinancialYears(),
    onCreate: masterCrudApi.createFinancialYear,
    onUpdate: masterCrudApi.updateFinancialYear,
    onDelete: masterCrudApi.deleteFinancialYear,
    columns: [
      { key: 'year_code',  label: 'Code',   mono: true },
      { key: 'year_name',  label: 'Name' },
      { key: 'start_date', label: 'Start' },
      { key: 'end_date',   label: 'End' },
      { key: 'status',     label: 'Status', render: r => STATUS_CHIP(r.status) },
      { key: 'is_current', label: 'Current', render: r => r.is_current
          ? <span className="inline-flex text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">Current</span>
          : <span className="text-slate-300 text-xs">—</span>
      },
    ],
    fields: [
      { key: 'year_code',  label: 'Year Code',   required: true, placeholder: '2025-26' },
      { key: 'year_name',  label: 'Year Name',   required: true, placeholder: 'Financial Year 2025-26' },
      { key: 'start_date', label: 'Start Date',  required: true, type: 'date' },
      { key: 'end_date',   label: 'End Date',    required: true, type: 'date' },
      { key: 'status',     label: 'Status',      required: true, type: 'select', default: 'OPEN',
        options: [{ value: 'OPEN', label: 'Open' }, { value: 'CLOSED', label: 'Closed' }, { value: 'FROZEN', label: 'Frozen' }] },
      { key: 'is_current', label: 'Current Year', type: 'checkbox', checkLabel: 'Mark as current financial year', default: false },
    ],
  },

  'departments': {
    title:    'Departments',
    icon:     <Building2 className="h-5 w-5" />,
    iconBg:   'bg-violet-50 text-violet-500',
    queryKey: 'departments',
    fetchFn:  () => masterCrudApi.listDepartments(),
    onCreate: masterCrudApi.createDepartment,
    onUpdate: masterCrudApi.updateDepartment,
    onDelete: masterCrudApi.deleteDepartment,
    columns: [
      { key: 'dept_code',   label: 'Code',        mono: true },
      { key: 'dept_name',   label: 'Department' },
      { key: 'description', label: 'Description' },
      { key: 'accounting_entity_flag', label: 'Acctg.', render: r => r.accounting_entity_flag
          ? <span className="inline-flex text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">Yes</span>
          : <span className="text-slate-300 text-xs">No</span> },
      { key: 'is_active',   label: 'Status',      render: ACTIVE_CHIP },
    ],
    fields: [
      { key: 'dept_code',   label: 'Department Code', required: true, placeholder: 'FIN' },
      { key: 'dept_name',   label: 'Department Name', required: true, placeholder: 'Finance Department' },
      { key: 'description', label: 'Description',     nullable: true, fullWidth: true },
      {
        key: 'parent_department_id', label: 'Parent Department', type: 'api-select', nullable: true,
        queryKey: 'departments-parent-select',
        fetchFn: () => masterCrudApi.listDepartments().then(rows =>
          rows.map(d => ({ value: String(d.id), label: `${d.dept_code} — ${d.dept_name}` }))
        ),
      },
      {
        key: 'head_office_id', label: 'Head Office', type: 'api-select', nullable: true,
        queryKey: 'departments-headoffice-select',
        fetchFn: () => masterCrudApi.listOffices().then(rows =>
          rows.map(o => ({ value: String(o.id), label: `${o.office_code} — ${o.office_name}` }))
        ),
      },
      { key: 'accounting_entity_flag', label: 'Accounting Entity', type: 'checkbox', checkLabel: 'Accounting heads & reports can be mapped', default: false },
      { key: 'workflow_enabled',       label: 'Workflow Enabled',  type: 'checkbox', checkLabel: 'Department can initiate module workflows', default: true },
      { key: 'is_active',   label: 'Active', type: 'checkbox', checkLabel: 'Active', default: true },
    ],
    formColumns: 2,
  },

  'budget-heads': {
    title:    'Budget Heads',
    icon:     <Layers className="h-5 w-5" />,
    iconBg:   'bg-emerald-50 text-emerald-500',
    queryKey: 'budget-heads',
    fetchFn:  () => masterCrudApi.listBudgetHeads(),
    onCreate: masterCrudApi.createBudgetHead,
    onUpdate: masterCrudApi.updateBudgetHead,
    onDelete: masterCrudApi.deleteBudgetHead,
    columns: [
      { key: 'head_code', label: 'Code', mono: true },
      { key: 'head_name', label: 'Head Name' },
      { key: 'head_type', label: 'Type', render: r => {
        const colors = { EXPENDITURE: 'text-red-700 bg-red-50 border-red-200', REVENUE: 'text-green-700 bg-green-50 border-green-200', CAPITAL: 'text-blue-700 bg-blue-50 border-blue-200' }
        return <span className={`inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full border ${colors[r.head_type] || 'text-slate-500 bg-slate-50 border-slate-200'}`}>{r.head_type}</span>
      }},
      { key: 'is_active', label: 'Status', render: ACTIVE_CHIP },
    ],
    fields: [
      { key: 'head_code', label: 'Head Code', required: true, placeholder: '2055-00-800' },
      { key: 'head_name', label: 'Head Name', required: true, placeholder: 'General Administration' },
      { key: 'head_type', label: 'Head Type', required: true, type: 'select', default: 'EXPENDITURE',
        options: [{ value: 'EXPENDITURE', label: 'Expenditure' }, { value: 'REVENUE', label: 'Revenue' }, { value: 'CAPITAL', label: 'Capital' }] },
      { key: 'is_active', label: 'Active', type: 'checkbox', checkLabel: 'Active', default: true },
    ],
  },

  'offices': {
    title:    'Offices',
    icon:     <MapPin className="h-5 w-5" />,
    iconBg:   'bg-amber-50 text-amber-500',
    queryKey: 'offices',
    fetchFn:  () => masterCrudApi.listOffices(),
    onCreate: masterCrudApi.createOffice,
    onUpdate: masterCrudApi.updateOffice,
    onDelete: masterCrudApi.deleteOffice,
    columns: [
      { key: 'office_code', label: 'Code',  mono: true },
      { key: 'office_name', label: 'Office Name' },
      { key: 'office_type', label: 'Type' },
      { key: 'ddo_code',    label: 'DDO Code', mono: true },
      { key: 'district',    label: 'District' },
      { key: 'is_active',   label: 'Status', render: ACTIVE_CHIP },
    ],
    fields: [
      { key: 'office_code', label: 'Office Code', required: true, placeholder: 'HO-FIN' },
      { key: 'office_name', label: 'Office Name', required: true, placeholder: 'Finance Head Office' },
      { key: 'office_type', label: 'Office Type', nullable: true, type: 'select', default: '',
        options: [
          { value: '',            label: '— Select —' },
          { value: 'HEAD_OFFICE', label: 'Head Office' },
          { value: 'REGIONAL',    label: 'Regional Office' },
          { value: 'DISTRICT',    label: 'District Office' },
          { value: 'SUB_OFFICE',  label: 'Sub Office' },
          { value: 'FIELD',       label: 'Field Office' },
        ] },
      {
        key: 'parent_office_id', label: 'Parent Office', type: 'api-select', nullable: true,
        queryKey: 'offices-parent-select',
        fetchFn: () => masterCrudApi.listOffices().then(rows =>
          rows.map(o => ({ value: String(o.id), label: `${o.office_code} — ${o.office_name}` }))
        ),
      },
      {
        key: 'department_id', label: 'Department', type: 'api-select', required: true,
        queryKey: 'offices-dept-select',
        fetchFn: () => masterCrudApi.listDepartments().then(rows =>
          rows.map(d => ({ value: String(d.id), label: `${d.dept_code} — ${d.dept_name}` }))
        ),
      },
      { key: 'ddo_code',      label: 'DDO / Drawing Code', nullable: true, placeholder: 'DDO-001' },
      { key: 'treasury_unit', label: 'Treasury / Accounting Unit', nullable: true, type: 'select', default: '',
        options: [
          { value: '',              label: '— Select —' },
          { value: 'MAIN_TREASURY', label: 'Main Treasury' },
          { value: 'SUB_TREASURY',  label: 'Sub Treasury' },
          { value: 'PAO',           label: 'Pay & Accounts Office' },
          { value: 'DDO',           label: 'DDO Unit' },
        ] },
      { key: 'address',  label: 'Address', nullable: true, fullWidth: true },
      { key: 'district', label: 'District', nullable: true, placeholder: 'Mumbai' },
      { key: 'pin_code', label: 'PIN Code', nullable: true, placeholder: '400001' },
      { key: 'is_active',   label: 'Active', type: 'checkbox', checkLabel: 'Active', default: true },
    ],
    formColumns: 2,
  },

  'countries': {
    title:    'Countries',
    icon:     <Globe className="h-5 w-5" />,
    iconBg:   'bg-sky-50 text-sky-500',
    queryKey: 'countries',
    fetchFn:  () => masterCrudApi.listCountries(),
    onCreate: masterCrudApi.createCountry,
    onUpdate: masterCrudApi.updateCountry,
    onDelete: masterCrudApi.deleteCountry,
    columns: [
      { key: 'country_code', label: 'ISO Code', mono: true },
      { key: 'country_name', label: 'Country Name' },
      { key: 'is_active',    label: 'Status', render: ACTIVE_CHIP },
    ],
    fields: [
      { key: 'country_code', label: 'Country Code (ISO)', required: true, placeholder: 'IN' },
      { key: 'country_name', label: 'Country Name',       required: true, placeholder: 'India' },
      { key: 'is_active',    label: 'Active', type: 'checkbox', checkLabel: 'Active', default: true },
    ],
  },

  'states': {
    title:    'States / UTs',
    icon:     <Map className="h-5 w-5" />,
    iconBg:   'bg-teal-50 text-teal-500',
    queryKey: 'states',
    fetchFn:  (filters: any = {}) => masterCrudApi.listStates(
      filters.country_id ? { country_id: filters.country_id } : {}
    ),
    onCreate: masterCrudApi.createState,
    onUpdate: masterCrudApi.updateState,
    onDelete: masterCrudApi.deleteState,
    filterDefs: [
      {
        key:          'country_id',
        label:        'Country',
        queryKey:     'countries-filter',
        fetchOptions: () => masterCrudApi.listCountries().then(rows =>
          rows.map(r => ({ value: r.id, label: r.country_name }))
        ),
        dependsOn: null,
      },
    ],
    columns: [
      { key: 'state_code', label: 'Code',   mono: true },
      { key: 'state_name', label: 'State / UT Name' },
      { key: 'is_active',  label: 'Status', render: ACTIVE_CHIP },
    ],
    fields: [
      { key: 'state_code',  label: 'State Code',    required: true, placeholder: 'MH' },
      { key: 'state_name',  label: 'State Name',    required: true, placeholder: 'Maharashtra' },
      {
        key: 'country_id', label: 'Country', type: 'api-select', nullable: true,
        queryKey: 'countries-select',
        fetchFn: () => masterCrudApi.listCountries().then(rows =>
          rows.map(r => ({ value: String(r.id), label: r.country_name }))
        ),
      },
      { key: 'is_active', label: 'Active', type: 'checkbox', checkLabel: 'Active', default: true },
    ],
  },

  'cities': {
    title:    'Cities',
    icon:     <Navigation className="h-5 w-5" />,
    iconBg:   'bg-orange-50 text-orange-500',
    queryKey: 'cities',
    fetchFn:  (filters: any = {}) => masterCrudApi.listCities(
      filters.state_id   ? { state_id: filters.state_id } :
      filters.country_id ? { country_id: filters.country_id } :
      {}
    ),
    onCreate: masterCrudApi.createCity,
    onUpdate: masterCrudApi.updateCity,
    onDelete: masterCrudApi.deleteCity,
    filterDefs: [
      {
        key:          'country_id',
        label:        'Country',
        queryKey:     'countries-filter-cities',
        fetchOptions: () => masterCrudApi.listCountries().then(rows =>
          rows.map(r => ({ value: r.id, label: r.country_name }))
        ),
        dependsOn: null,
      },
      {
        key:          'state_id',
        label:        'State / UT',
        queryKey:     'states-filter-cities',
        fetchOptions: (deps) => masterCrudApi.listStates(
          deps.country_id ? { country_id: deps.country_id } : {}
        ).then(rows => rows.map(r => ({ value: r.id, label: `${r.state_name} (${r.state_code})` }))),
        dependsOn:    'country_id',
      },
    ],
    columns: [
      { key: 'city_name', label: 'City Name' },
      { key: 'city_code', label: 'Code', mono: true },
      { key: 'is_active', label: 'Status', render: ACTIVE_CHIP },
    ],
    fields: [
      { key: 'city_name', label: 'City Name', required: true, placeholder: 'Mumbai' },
      { key: 'city_code', label: 'City Code', nullable: true, placeholder: 'MUM' },
      {
        key: 'state_id', label: 'State / UT', type: 'api-select', nullable: true,
        queryKey: 'states-select',
        fetchFn: () => masterCrudApi.listStates().then(rows =>
          rows.map(r => ({ value: String(r.id), label: `${r.state_name} (${r.state_code})` }))
        ),
      },
      { key: 'is_active', label: 'Active', type: 'checkbox', checkLabel: 'Active', default: true },
    ],
  },

  // 'account-heads' & 'program-categories' moved to custom masters
  // (master_account_heads / master_program_categories) — managed via the
  // Custom Masters block, not this built-in registry.

  't-codes': {
    title:    'Transaction Type Codes',
    icon:     <Code2 className="h-5 w-5" />,
    iconBg:   'bg-rose-50 text-rose-500',
    queryKey: 't-codes',
    fetchFn:  (filters: any = {}) => masterCrudApi.listTCodes(
      filters.module_name ? { module_name: filters.module_name } : {}
    ),
    onCreate: masterCrudApi.createTCode,
    onUpdate: masterCrudApi.updateTCode,
    onDelete: masterCrudApi.deleteTCode,
    filterDefs: [
      {
        key:          'module_name',
        label:        'Module',
        queryKey:     'tcode-module-filter',
        fetchOptions: () => masterCrudApi.listTCodes().then(rows => {
          const seen = new Set()
          return rows
            .map(r => r.module_name)
            .filter(m => m && !seen.has(m) && seen.add(m))
            .sort()
            .map(m => ({ value: m, label: m }))
        }),
        dependsOn: null,
      },
    ],
    columns: [
      { key: 'trans_type_code', label: 'Code',   mono: true },
      { key: 'trans_type_name', label: 'Name' },
      { key: 'module_name',     label: 'Module' },
      { key: 'trans_nature',    label: 'Nature', render: r => {
        const colors = {
          INWARD:     'text-green-700 bg-green-50 border-green-200',
          OUTWARD:    'text-red-700 bg-red-50 border-red-200',
          INTERNAL:   'text-blue-700 bg-blue-50 border-blue-200',
          ADJUSTMENT: 'text-amber-700 bg-amber-50 border-amber-200',
        }
        return <span className={`inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full border ${colors[r.trans_nature] || 'text-slate-500 bg-slate-50 border-slate-200'}`}>{r.trans_nature}</span>
      }},
      { key: 'inventory_effect', label: 'Inv. Effect', render: r => {
        const colors = {
          NONE:     'text-slate-400 bg-slate-50 border-slate-200',
          INCREASE: 'text-emerald-700 bg-emerald-50 border-emerald-200',
          DECREASE: 'text-red-700 bg-red-50 border-red-200',
          BOTH:     'text-violet-700 bg-violet-50 border-violet-200',
        }
        return <span className={`inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full border ${colors[r.inventory_effect] || 'text-slate-500 bg-slate-50 border-slate-200'}`}>{r.inventory_effect}</span>
      }},
      { key: 'accounting_effect', label: 'Acctg.', render: r => r.accounting_effect
        ? <span className="inline-flex text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">Yes</span>
        : <span className="text-slate-300 text-xs">No</span>
      },
      { key: 'is_active', label: 'Status', render: ACTIVE_CHIP },
    ],
    fields: [
      { key: 'trans_type_code', label: 'Transaction Code', required: true, placeholder: 'PUR-ORD' },
      { key: 'trans_type_name', label: 'Transaction Name', required: true, placeholder: 'Purchase Order' },
      { key: 'module_name',     label: 'Module',           required: true, placeholder: 'PURCHASE' },
      { key: 'trans_nature',    label: 'Transaction Nature', required: true, type: 'select', default: 'PROCUREMENT',
        options: [
          { value: 'PROCUREMENT', label: 'Procurement' },
          { value: 'SALES',       label: 'Sales'       },
          { value: 'INVENTORY',   label: 'Inventory'   },
          { value: 'ACCOUNTING',  label: 'Accounting'  },
        ],
      },
      { key: 'inventory_effect', label: 'Inventory Effect', required: true, type: 'select', default: 'NONE',
        options: [
          { value: 'NONE',     label: 'None'     },
          { value: 'IN',       label: 'In'       },
          { value: 'OUT',      label: 'Out'      },
          { value: 'TRANSFER', label: 'Transfer' },
          { value: 'ADJUST',   label: 'Adjust'   },
        ],
      },
      { key: 'source_party_type', label: 'Source Party Type', type: 'select', default: '',
        options: [
          { value: '',         label: '— None —'  },
          { value: 'VENDOR',   label: 'Vendor'    },
          { value: 'CUSTOMER', label: 'Customer'  },
          { value: 'AGENT',    label: 'Agent'     },
          { value: 'EMPLOYEE', label: 'Employee'  },
          { value: 'INTERNAL', label: 'Internal'  },
        ],
      },
      { key: 'document_flow_stage', label: 'Document Flow Stage', nullable: true, placeholder: 'e.g. APPROVAL', fullWidth: true },
      { key: 'accounting_effect',   label: 'Creates Accounting Entry', type: 'checkbox', checkLabel: 'Yes, affects accounts', default: false },
      { key: 'requires_approval',   label: 'Requires Approval',        type: 'checkbox', checkLabel: 'Approval required',     default: true  },
      { key: 'requires_reference',  label: 'Requires Reference',       type: 'checkbox', checkLabel: 'Reference doc required', default: false },
      { key: 'is_active',           label: 'Active',                   type: 'checkbox', checkLabel: 'Active',                default: true  },
    ],
    formColumns: 2,
  },
}


// ─── Main page ────────────────────────────────────────────────────────────────

export default function MasterDataManager() {
  const { builtinKey } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [editItem, setEditItem] = useState<any>(null)
  const [filters, setFilters] = useState<any>({})

  const cfg = MASTER_CONFIGS[builtinKey as string]

  if (!cfg) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <div className="h-12 w-12 rounded-xl bg-slate-100 flex items-center justify-center">
          <Database className="h-6 w-6 text-slate-300" />
        </div>
        <p className="text-sm text-slate-500">Unknown master: <code className="font-mono text-slate-700">{builtinKey}</code></p>
        <button onClick={() => navigate('/admin/masters')} className="text-xs text-indigo-600 hover:underline">
          Back to Master Data
        </button>
      </div>
    )
  }

  const hasFilters = !!cfg.filterDefs?.length

  const { data = [], isLoading } = useQuery({
    queryKey: [cfg.queryKey, filters],
    queryFn:  () => cfg.fetchFn(filters),
  })

  const deleteMutation = useMutation({
    mutationFn: cfg.onDelete,
    onSuccess: () => qc.invalidateQueries({ queryKey: [cfg.queryKey] }),
    onError: (e: any) => alert(e.response?.data?.detail || 'Delete failed'),
  })

  const handleFilterChange = (key, value) => {
    setFilters(prev => {
      const next = { ...prev }
      if (value) next[key] = value
      else delete next[key]
      cfg.filterDefs?.forEach(fd => {
        if (fd.dependsOn === key) delete next[fd.key]
      })
      return next
    })
  }

  const activeFilterCount = Object.values(filters).filter(Boolean).length

  return (
    <div className="min-h-full bg-slate-50/70">

      {/* ── Page header ─────────────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="px-6 py-3">

          {/* Breadcrumb */}
          <nav className="flex items-center gap-1.5 text-xs text-slate-400 mb-4">
            <button
              onClick={() => navigate('/admin/masters')}
              className="hover:text-indigo-600 transition-colors font-medium"
            >
              Master Data
            </button>
            <ChevronRight className="h-3 w-3 flex-shrink-0" />
            <span className="text-slate-700 font-semibold">{cfg.title}</span>
          </nav>

          {/* Title row */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {/* Icon badge */}
              <div className={`h-9 w-9 rounded-xl flex items-center justify-center ring-1 ring-inset ring-black/5 shadow-sm ${cfg.iconBg}`}>
                {cfg.icon}
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">{cfg.title}</h1>
                <div className="flex items-center gap-3 mt-1">
                  {isLoading ? (
                    <Skeleton className="h-4 w-20" />
                  ) : (
                    <>
                      <span className="text-xs text-slate-400 font-medium">
                        {data.length} {data.length === 1 ? 'record' : 'records'}
                      </span>
                      {activeFilterCount > 0 && (
                        <span className="flex items-center gap-1 text-[11px] font-bold text-indigo-600 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                          <SlidersHorizontal className="h-2.5 w-2.5" />
                          {activeFilterCount} filter{activeFilterCount !== 1 ? 's' : ''} active
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Add button */}
            <button
              onClick={() => setEditItem(false)}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-sm shadow-indigo-200 flex-shrink-0"
            >
              <Plus className="h-4 w-4" />
              Add {cfg.title.replace(/s$/, '').replace(/ \/ UTs$/, '').trim()}
            </button>
          </div>
        </div>

        {/* Filter bar */}
        {hasFilters && (
          <div className="px-6 pb-4 pt-1 border-t border-slate-100">
            <FilterBar
              filterDefs={cfg.filterDefs}
              filters={filters}
              onFilterChange={handleFilterChange}
              onClear={() => setFilters({})}
            />
          </div>
        )}
      </div>

      {/* ── Content ─────────────────────────────────────────────── */}
      <div className="p-6">
        <DataTable
          columns={cfg.columns}
          data={data}
          isLoading={isLoading}
          title={cfg.title}
          onAdd={() => setEditItem(false)}
          onEdit={(row) => setEditItem(row)}
          onDelete={(id) => deleteMutation.mutate(id)}
        />
      </div>

      {/* Form modal */}
      {editItem !== null && (
        <FormModal
          title={cfg.title.replace(/s$/, '').replace(/ \/ UTs$/, '').trim()}
          item={editItem || null}
          fields={cfg.fields}
          queryKey={cfg.queryKey}
          onCreate={cfg.onCreate}
          onUpdate={cfg.onUpdate}
          onClose={() => setEditItem(null)}
          formColumns={cfg.formColumns}
        />
      )}
    </div>
  )
}
