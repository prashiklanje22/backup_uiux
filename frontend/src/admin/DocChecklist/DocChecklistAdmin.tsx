import React, { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  FileText, Plus, Pencil, Trash2, CheckCircle2, XCircle,
  Tag, ChevronDown, Upload, FileCheck, X, AlertCircle, Filter,
} from 'lucide-react'
import { adminChecklist } from '../../core/api/docChecklistApi'
import { adminApi } from '../../core/api/adminApi'

// ─── Constants ────────────────────────────────────────────────────────────────

const STAGE_OPTIONS = [
  { label: 'All Stages', value: '' },
  { label: 'DRAFT',      value: 'DRAFT' },
  { label: 'SUBMITTED',  value: 'SUBMITTED' },
  { label: 'VERIFIED',   value: 'VERIFIED' },
  { label: 'APPROVED',   value: 'APPROVED' },
  { label: 'RETURNED',   value: 'RETURNED' },
  { label: 'REJECTED',   value: 'REJECTED' },
]

const FILE_TYPE_OPTIONS = ['pdf', 'docx', 'xlsx', 'jpg', 'png', 'csv']

const BLANK_FORM = {
  doc_code:        '',
  doc_name:        '',
  description:     '',
  table_code:      '',
  stage:           '',
  is_mandatory:    true,
  allowed_types:   [...FILE_TYPE_OPTIONS],
  max_size_mb:     10,
  sort_order:      0,
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StageBadge({ stage }) {
  if (!stage) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-600 ring-1 ring-blue-200">
        All Stages
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 ring-1 ring-amber-200">
      {stage}
    </span>
  )
}

function ActiveIcon({ active }) {
  return active
    ? <CheckCircle2 className="h-4 w-4 text-green-500" />
    : <XCircle      className="h-4 w-4 text-slate-300" />
}

// ─── Add/Edit Panel ───────────────────────────────────────────────────────────

function RulePanel({ item, onClose, onSaved, tables = [] }) {
  const [form, setForm] = useState<any>(() =>
    item
      ? {
          doc_code:      item.checklist_code   ?? '',
          doc_name:      item.document_name    ?? '',
          description:   item.description      ?? '',
          table_code:    item.table_code        ?? '',
          stage:         item.applicable_stage  ?? '',
          is_mandatory:  item.is_mandatory     ?? true,
          allowed_types: item.allowed_types    ?? [...FILE_TYPE_OPTIONS],
          max_size_mb:   item.max_size_mb      ?? 10,
          sort_order:    item.sort_order       ?? 0,
        }
      : { ...BLANK_FORM, allowed_types: [...FILE_TYPE_OPTIONS] }
  )
  const [error, setError] = useState<any>(null)

  const isEdit = !!item

  // Group tables by module for the optgroup select
  const moduleGroups = useMemo<any>(() => {
    const map = new Map()
    for (const t of (tables as any[])) {
      const mod = t.module_code || 'OTHER'
      if (!map.has(mod)) map.set(mod, [])
      map.get(mod).push(t)
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [tables])

  const qc = useQueryClient()
  const saveMut = useMutation({
    mutationFn: (data: any) =>
      isEdit ? adminChecklist.update(item.id, data) : adminChecklist.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['docChecklist'] })
      onSaved()
    },
    onError: (err: any) => {
      setError(err?.response?.data?.detail ?? err.message ?? 'Save failed')
    },
  })

  const set = (field, value) => setForm(prev => ({ ...prev, [field]: value }))

  const toggleFileType = (type) => {
    setForm(prev => {
      const has = prev.allowed_types.includes(type)
      return {
        ...prev,
        allowed_types: has
          ? prev.allowed_types.filter(t => t !== type)
          : [...prev.allowed_types, type],
      }
    })
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    setError(null)
    const payload = {
      checklist_code:   form.doc_code,
      document_name:    form.doc_name,
      description:      form.description || null,
      table_code:       form.table_code,
      applicable_stage: form.stage || null,
      is_mandatory:     form.is_mandatory,
      allowed_types:    form.allowed_types,
      max_size_mb:      Number(form.max_size_mb),
      is_active:        true,
      sort_order:       Number(form.sort_order),
    }
    saveMut.mutate(payload)
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/20 z-40"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="fixed inset-y-0 right-0 w-[480px] bg-white shadow-2xl z-50 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2">
            <FileCheck className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-800">
              {isEdit ? 'Edit Document Rule' : 'Add Document Rule'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">

          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          {/* Doc Code */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
              Document Code <span className="text-red-500">*</span>
            </label>
            <input
              value={form.doc_code}
              onChange={e => set('doc_code', e.target.value)}
              required
              placeholder="e.g. BGT-EST-001"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent font-mono"
            />
          </div>

          {/* Doc Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
              Document Name <span className="text-red-500">*</span>
            </label>
            <input
              value={form.doc_name}
              onChange={e => set('doc_name', e.target.value)}
              required
              placeholder="e.g. Budget Estimate Sheet"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
              Description
            </label>
            <textarea
              value={form.description}
              onChange={e => set('description', e.target.value)}
              rows={2}
              placeholder="Brief description of this document (optional)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-none"
            />
          </div>

          {/* Table Code — grouped select */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
              Form / Module <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <select
                value={form.table_code}
                onChange={e => set('table_code', e.target.value)}
                required
                className="w-full appearance-none rounded-lg border border-slate-300 px-3 py-2 pr-8 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white"
              >
                <option value="">— Select a form —</option>
                {moduleGroups.map(([mod, forms]) => (
                  <optgroup key={mod} label={`📁 ${mod}`}>
                    {forms.map(f => (
                      <option key={f.table_code} value={f.table_code}>
                        {f.display_name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
            </div>
            {form.table_code && (
              <p className="text-xs text-slate-400 mt-1 font-mono">
                table_code: <span className="text-indigo-600">{form.table_code}</span>
              </p>
            )}
          </div>

          {/* Stage */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
              Applicable Stage
            </label>
            <div className="relative">
              <select
                value={form.stage}
                onChange={e => set('stage', e.target.value)}
                className="w-full appearance-none rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent pr-8"
              >
                {STAGE_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
            </div>
            <p className="text-xs text-slate-400 mt-1">
              "All Stages" means required throughout the entire workflow.
            </p>
          </div>

          {/* Is Mandatory */}
          <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200">
            <div>
              <p className="text-sm font-medium text-slate-700">Mandatory Document</p>
              <p className="text-xs text-slate-400 mt-0.5">Block workflow progression if not uploaded</p>
            </div>
            <button
              type="button"
              onClick={() => set('is_mandatory', !form.is_mandatory)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 ${
                form.is_mandatory ? 'bg-indigo-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  form.is_mandatory ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Allowed File Types */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wide">
              Allowed File Types
            </label>
            <div className="flex flex-wrap gap-2">
              {FILE_TYPE_OPTIONS.map(type => {
                const checked = form.allowed_types.includes(type)
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => toggleFileType(type)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      checked
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-500 border-slate-300 hover:border-indigo-400 hover:text-indigo-600'
                    }`}
                  >
                    .{type}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Max Size + Sort Order */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                Max Size (MB)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={form.max_size_mb}
                onChange={e => set('max_size_mb', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                Sort Order
              </label>
              <input
                type="number"
                min={0}
                value={form.sort_order}
                onChange={e => set('sort_order', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 shrink-0 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={saveMut.isPending}
            className="px-5 py-2 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 disabled:opacity-60 transition-all shadow-sm"
          >
            {saveMut.isPending ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Rule'}
          </button>
        </div>
      </div>
    </>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function DocChecklistAdmin() {
  const qc = useQueryClient()

  // Panel state
  const [showPanel,  setShowPanel]  = useState(false)
  const [editItem,   setEditItem]   = useState<any>(null)   // null = add mode

  // Filter state
  const [search,      setSearch]      = useState('')
  const [filterForm,  setFilterForm]  = useState('')
  const [activeOnly,  setActiveOnly]  = useState(true)

  // Delete confirm
  const [deleteConfirm, setDeleteConfirm] = useState<any>(null) // item id

  // ── Data ──────────────────────────────────────────────────────────────────
  const { data: rules = [], isLoading, isError, error } = useQuery({
    queryKey: ['docChecklist'],
    queryFn:  () => (adminChecklist.list as any)(),
  })

  // All generated forms for the dropdown
  const { data: tables = [] } = useQuery<any>({
    queryKey: ['adminTables'],
    queryFn:  () => adminApi.listTables(),
  })

  const deleteMut = useMutation({
    mutationFn: adminChecklist.remove,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['docChecklist'] })
      setDeleteConfirm(null)
    },
    onError: (err: any) => {
      alert(err?.response?.data?.detail ?? 'Delete failed')
      setDeleteConfirm(null)
    },
  })

  // ── Derived data ─────────────────────────────────────────────────────────
  const uniqueForms = useMemo<any>(() => {
    const codes = [...new Set(rules.map(r => r.table_code).filter(Boolean))]
    return codes.sort()
  }, [rules])

  const filtered = useMemo<any>(() => {
    return rules.filter(r => {
      if (activeOnly && !r.is_active) return false
      if (filterForm && r.table_code !== filterForm) return false
      if (search) {
        const q = search.toLowerCase()
        return (
          r.document_name?.toLowerCase().includes(q) ||
          r.checklist_code?.toLowerCase().includes(q) ||
          r.description?.toLowerCase().includes(q) ||
          r.table_code?.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [rules, search, filterForm, activeOnly])

  // Group by table_code
  const grouped = useMemo<any>(() => {
    const map = new Map()
    filtered.forEach(r => {
      const key = r.table_code || '(no form)'
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(r)
    })
    // Sort each group by sort_order then doc_code
    map.forEach((items, key) => {
      map.set(key, items.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.checklist_code ?? '').localeCompare(b.checklist_code ?? '')))
    })
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [filtered])

  // ── Handlers ──────────────────────────────────────────────────────────────
  const openAdd = () => {
    setEditItem(null)
    setShowPanel(true)
  }

  const openEdit = (item) => {
    setEditItem(item)
    setShowPanel(true)
  }

  const closePanel = () => {
    setShowPanel(false)
    setEditItem(null)
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">

      {/* ── Sticky header ───────────────────────────────────────────────── */}
      <div className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-sm">
        <div className="px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <span>📎</span> Document Checklist Engine
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Define required documents per form and workflow stage
            </p>
          </div>
          <button
            onClick={openAdd}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 transition-all shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Add Rule
          </button>
        </div>
      </div>

      {/* ── Filter bar ──────────────────────────────────────────────────── */}
      <div className="px-6 py-3 bg-white border-b border-slate-100">
        <div className="flex items-center gap-3 flex-wrap">
          <Filter className="h-4 w-4 text-slate-400 shrink-0" />

          {/* Search */}
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search documents..."
            className="flex-1 min-w-[200px] max-w-xs rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
          />

          {/* Form filter */}
          <div className="relative">
            <select
              value={filterForm}
              onChange={e => setFilterForm(e.target.value)}
              className="appearance-none rounded-lg border border-slate-300 px-3 py-1.5 pr-7 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white"
            >
              <option value="">All Forms</option>
              {uniqueForms.map((code: any) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2 top-2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          </div>

          {/* Active only toggle */}
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <button
              type="button"
              onClick={() => setActiveOnly(v => !v)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
                activeOnly ? 'bg-indigo-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                  activeOnly ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span className="text-sm text-slate-600">Active only</span>
          </label>

          {/* Result count */}
          <span className="ml-auto text-xs text-slate-400">
            {filtered.length} rule{filtered.length !== 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* ── Main content ────────────────────────────────────────────────── */}
      <div className="px-6 py-6">

        {isLoading && (
          <div className="text-center py-16 text-slate-400 text-sm">Loading checklist rules…</div>
        )}

        {isError && (
          <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 mb-4">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error?.message ?? 'Failed to load checklist rules'}
          </div>
        )}

        {!isLoading && !isError && filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mb-4">
              <FileText className="h-8 w-8 text-indigo-300" />
            </div>
            <p className="text-sm font-semibold text-slate-600">No checklist rules yet</p>
            <p className="text-xs text-slate-400 mt-1 mb-5">
              {search || filterForm ? 'Try adjusting your filters' : 'Start by adding your first document rule'}
            </p>
            {!search && !filterForm && (
              <button
                onClick={openAdd}
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 transition-all shadow-sm"
              >
                <Plus className="h-4 w-4" />
                Add First Rule
              </button>
            )}
          </div>
        )}

        {!isLoading && grouped.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <table className="min-w-full">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Document Name
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide w-36">
                    Form
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide w-28">
                    Stage
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide w-28">
                    Type
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide w-44">
                    File Types
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide w-20">
                    Max Size
                  </th>
                  <th className="px-4 py-2.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide w-16">
                    Active
                  </th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide w-32">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grouped.map(([tableCode, items]) => (
                  <React.Fragment key={tableCode}>
                    {/* Group header row */}
                    <tr className="bg-indigo-50/60 border-y border-indigo-100">
                      <td colSpan={8} className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <Tag className="h-3.5 w-3.5 text-indigo-500" />
                          <span className="text-xs font-bold text-indigo-700 uppercase tracking-widest font-mono">
                            {tableCode}
                          </span>
                          <span className="text-xs text-indigo-400 font-normal">
                            ({items.length} rule{items.length !== 1 ? 's' : ''})
                          </span>
                        </div>
                      </td>
                    </tr>

                    {/* Rule rows */}
                    {items.map(rule => (
                      <tr key={rule.id} className="hover:bg-slate-50 transition-colors">
                        {/* Document Name */}
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-2">
                            <FileText className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                            <div>
                              <p className="text-sm font-semibold text-slate-800">{rule.document_name}</p>
                              <p className="text-xs font-mono text-slate-400 mt-0.5">{rule.checklist_code}</p>
                              {rule.description && (
                                <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{rule.description}</p>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Form */}
                        <td className="px-4 py-3">
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-xs font-mono">
                            {rule.table_code}
                          </span>
                        </td>

                        {/* Stage */}
                        <td className="px-4 py-3">
                          <StageBadge stage={rule.applicable_stage} />
                        </td>

                        {/* Type */}
                        <td className="px-4 py-3">
                          {rule.is_mandatory ? (
                            <span className="flex items-center gap-1 text-xs font-semibold text-red-500">
                              <AlertCircle className="h-3.5 w-3.5" />
                              Mandatory
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Optional</span>
                          )}
                        </td>

                        {/* File Types */}
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(rule.allowed_types ?? []).map(t => (
                              <span
                                key={t}
                                className="px-1.5 py-0.5 rounded text-xs bg-slate-100 text-slate-500"
                              >
                                .{t}
                              </span>
                            ))}
                          </div>
                        </td>

                        {/* Max Size */}
                        <td className="px-4 py-3">
                          <span className="text-xs text-slate-600">{rule.max_size_mb ?? '—'} MB</span>
                        </td>

                        {/* Active */}
                        <td className="px-4 py-3 text-center">
                          <ActiveIcon active={rule.is_active} />
                        </td>

                        {/* Actions */}
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {deleteConfirm === rule.id ? (
                              <>
                                <button
                                  onClick={() => deleteMut.mutate(rule.id)}
                                  disabled={deleteMut.isPending}
                                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors disabled:opacity-60"
                                >
                                  {deleteMut.isPending ? '…' : 'Confirm?'}
                                </button>
                                <button
                                  onClick={() => setDeleteConfirm(null)}
                                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => openEdit(rule)}
                                  title="Edit rule"
                                  className="p-1.5 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => setDeleteConfirm(rule.id)}
                                  title="Delete rule"
                                  className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Add/Edit panel ──────────────────────────────────────────────── */}
      {showPanel && (
        <RulePanel
          item={editItem}
          onClose={closePanel}
          onSaved={closePanel}
          tables={tables}
        />
      )}
    </div>
  )
}
