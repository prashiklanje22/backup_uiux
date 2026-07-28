import React, { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  FileText, Plus, Pencil, Trash2, X, AlertTriangle, Loader2,
  Zap, Search, CheckCircle2, XCircle, HardDrive, Shield,
  ChevronDown, ToggleLeft, ToggleRight, Copy, Info,
} from 'lucide-react'
import client from '../../core/api/client'
import TourButton from '../TourButton'

// ─── API ─────────────────────────────────────────────────────────────────────
const api = {
  list:   ()         => client.get('/admin/doc-types?include_inactive=true').then(r => r.data),
  create: (d)        => client.post('/admin/doc-types', d).then(r => r.data),
  update: (code, d)  => client.put(`/admin/doc-types/${code}`, d).then(r => r.data),
  delete: (code)     => client.delete(`/admin/doc-types/${code}`),
}

// ─── Constants ────────────────────────────────────────────────────────────────
const COMPRESSION_LEVELS = [
  { value: 'LIGHT',      label: 'Light',      desc: 'Minimal quality loss',           color: '#10b981' },
  { value: 'MEDIUM',     label: 'Medium',     desc: 'Balanced — recommended',         color: '#f59e0b' },
  { value: 'AGGRESSIVE', label: 'Aggressive', desc: 'Maximum reduction',              color: '#ef4444' },
]

const FILE_FORMATS = ['pdf', 'docx', 'xlsx', 'jpg', 'jpeg', 'png', 'csv', 'txt', 'zip']

const FORMAT_COLORS = {
  pdf:  { bg: '#fef2f2', text: '#dc2626', border: '#fecaca' },
  docx: { bg: '#eff6ff', text: '#2563eb', border: '#bfdbfe' },
  xlsx: { bg: '#f0fdf4', text: '#16a34a', border: '#bbf7d0' },
  jpg:  { bg: '#fff7ed', text: '#ea580c', border: '#fed7aa' },
  jpeg: { bg: '#fff7ed', text: '#ea580c', border: '#fed7aa' },
  png:  { bg: '#f5f3ff', text: '#7c3aed', border: '#ddd6fe' },
  csv:  { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
  txt:  { bg: '#f8fafc', text: '#475569', border: '#e2e8f0' },
  zip:  { bg: '#fefce8', text: '#ca8a04', border: '#fde68a' },
}

const BLANK = {
  doc_type_code:      '',
  doc_type_name:      '',
  description:        '',
  category:           '',
  compress_on_upload: false,
  compression_level:  'MEDIUM',
  keep_original:      true,
  encrypt_on_upload:  false,
  allowed_formats:    ['pdf', 'jpg', 'png'],
  max_size_mb:        10,
  is_active:          true,
  sort_order:         0,
}

// ─── Input helper ─────────────────────────────────────────────────────────────
const inputCls = 'w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:bg-white transition-all'
const labelCls = 'block text-xs font-semibold text-slate-600 mb-1.5'

// ─── Compression pill ─────────────────────────────────────────────────────────
function CompressionBadge({ level }) {
  const c = COMPRESSION_LEVELS.find(l => l.value === level)
  if (!c) return null
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border"
      style={{ background: `${c.color}15`, color: c.color, borderColor: `${c.color}30` }}>
      {level}
    </span>
  )
}

// ─── Format pill ─────────────────────────────────────────────────────────────
function FormatPill({ fmt }) {
  const c = FORMAT_COLORS[fmt] || { bg: '#f8fafc', text: '#475569', border: '#e2e8f0' }
  return (
    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md font-mono"
      style={{ background: c.bg, color: c.text, border: `1px solid ${c.border}` }}>
      .{fmt}
    </span>
  )
}

// ─── Doc Type Modal ───────────────────────────────────────────────────────────
function DocTypeModal({ existing, onClose, categories = [] }) {
  const qc  = useQueryClient()
  const isNew = !existing
  const [form, setForm] = useState<any>(() => existing ? {
    doc_type_code:      existing.doc_type_code,
    doc_type_name:      existing.doc_type_name,
    description:        existing.description || '',
    category:           existing.category || '',
    compress_on_upload: existing.compress_on_upload,
    compression_level:  existing.compression_level,
    keep_original:      existing.keep_original,
    encrypt_on_upload:  existing.encrypt_on_upload,
    allowed_formats:    existing.allowed_formats || ['pdf'],
    max_size_mb:        existing.max_size_mb,
    is_active:          existing.is_active,
    sort_order:         existing.sort_order,
  } : { ...BLANK })

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const toggleFormat = (fmt) => {
    const fmts = form.allowed_formats || []
    set('allowed_formats', fmts.includes(fmt) ? fmts.filter(f => f !== fmt) : [...fmts, fmt])
  }

  const mutation = useMutation({
    mutationFn: (d: any) => isNew ? api.create(d) : api.update(existing.doc_type_code, d),
    onSuccess: () => {
      toast.success(isNew ? 'Document type created' : 'Document type updated')
      qc.invalidateQueries({ queryKey: ['doc-types'] })
      onClose()
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Error saving doc type'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if ((form.allowed_formats || []).length === 0) {
      toast.error('Select at least one allowed format')
      return
    }
    mutation.mutate({ ...form, max_size_mb: Number(form.max_size_mb), sort_order: Number(form.sort_order) })
  }

  const selCompLevel = COMPRESSION_LEVELS.find(l => l.value === form.compression_level)

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto py-8 px-4"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">

        {/* Header */}
        <div className="px-5 py-4 flex items-center justify-between flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #eef2ff, #f5f3ff)', borderBottom: '1px solid #e0e7ff' }}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center"
              style={{ boxShadow: '0 4px 12px rgba(99,102,241,0.4)' }}>
              <FileText className="h-4 w-4 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-sm">
                {isNew ? 'New Document Type' : 'Edit Document Type'}
              </h3>
              {!isNew && (
                <code className="text-[10px] text-slate-400 font-mono">{existing.doc_type_code}</code>
              )}
            </div>
          </div>
          <button onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white/70 transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">

          {/* Code + order */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={labelCls}>
                Code * {!isNew && <span className="text-slate-300 font-normal ml-1">(read-only)</span>}
              </label>
              <input className={`${inputCls} font-mono uppercase`} value={form.doc_type_code}
                onChange={e => set('doc_type_code', e.target.value.toUpperCase())}
                placeholder="e.g. AADHAR_CARD" required disabled={!isNew} />
              {isNew && <p className="text-[10px] text-slate-400 mt-1">Cannot change after creation</p>}
            </div>
            <div>
              <label className={labelCls}>Sort Order</label>
              <input type="number" className={inputCls} value={form.sort_order}
                onChange={e => set('sort_order', e.target.value)} min={0} />
            </div>
          </div>

          {/* Name */}
          <div>
            <label className={labelCls}>Document Name *</label>
            <input className={inputCls} value={form.doc_type_name}
              onChange={e => set('doc_type_name', e.target.value)}
              placeholder="e.g. Aadhaar Card" required />
          </div>

          {/* Description */}
          <div>
            <label className={labelCls}>Description <span className="text-slate-300 font-normal">(optional)</span></label>
            <textarea className={inputCls} rows={2} value={form.description}
              onChange={e => set('description', e.target.value)}
              placeholder="Brief description of when to use this doc type" />
          </div>

          {/* Category */}
          <div>
            <label className={labelCls}>Category <span className="text-slate-300 font-normal">(for grouping &amp; filtering)</span></label>
            <input className={inputCls} value={form.category}
              onChange={e => set('category', e.target.value)}
              list="dt-category-suggestions"
              placeholder="e.g. Identity, Financial, Legal…" />
            <datalist id="dt-category-suggestions">
              {categories.map(c => <option key={c} value={c} />)}
            </datalist>
          </div>

          {/* Max size + Active */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Max File Size</label>
              <div className="relative">
                <input type="number" className={inputCls} value={form.max_size_mb}
                  onChange={e => set('max_size_mb', e.target.value)} min={1} max={500} step={1} />
                <span className="absolute right-3 top-2.5 text-xs font-semibold text-slate-400">MB</span>
              </div>
            </div>
            <div className="flex flex-col justify-center pt-3">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <div className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer ${form.is_active ? 'bg-indigo-500' : 'bg-slate-200'}`}
                  onClick={() => set('is_active', !form.is_active)}>
                  <div className={`absolute top-0.5 h-4 w-4 bg-white rounded-full shadow transition-transform duration-200 ${form.is_active ? 'translate-x-4' : 'translate-x-0.5'}`} />
                </div>
                <span className="text-sm text-slate-600 font-medium">Active</span>
              </label>
            </div>
          </div>

          {/* Allowed formats */}
          <div>
            <label className={labelCls}>
              Allowed Formats
              {(form.allowed_formats || []).length > 0 && (
                <span className="ml-2 text-indigo-500 font-normal">
                  {(form.allowed_formats || []).length} selected
                </span>
              )}
            </label>
            <div className="flex flex-wrap gap-1.5 p-3 bg-slate-50 rounded-xl border border-slate-200">
              {FILE_FORMATS.map(fmt => {
                const sel = (form.allowed_formats || []).includes(fmt)
                const c = FORMAT_COLORS[fmt] || {}
                return (
                  <button key={fmt} type="button" onClick={() => toggleFormat(fmt)}
                    className="text-xs px-2.5 py-1.5 rounded-xl border font-bold font-mono transition-all"
                    style={sel ? {
                      background: c.bg || '#eef2ff',
                      color: c.text || '#6366f1',
                      borderColor: c.border || '#c7d2fe',
                      boxShadow: `0 0 0 2px ${c.border || '#c7d2fe'}`,
                    } : { background: '#fff', color: '#94a3b8', borderColor: '#e2e8f0' }}>
                    .{fmt}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Compression */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-50">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                <p className="text-sm font-bold text-slate-700">Compression</p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <div className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer ${form.compress_on_upload ? 'bg-amber-500' : 'bg-slate-200'}`}
                  onClick={() => set('compress_on_upload', !form.compress_on_upload)}>
                  <div className={`absolute top-0.5 h-4 w-4 bg-white rounded-full shadow transition-transform duration-200 ${form.compress_on_upload ? 'translate-x-4' : 'translate-x-0.5'}`} />
                </div>
                <span className="text-sm text-slate-600">{form.compress_on_upload ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>

            {form.compress_on_upload && (
              <div className="p-4 space-y-3 border-t border-slate-100">
                <div>
                  <label className={labelCls}>Compression Level</label>
                  <div className="grid grid-cols-3 gap-2">
                    {COMPRESSION_LEVELS.map(lvl => (
                      <button key={lvl.value} type="button"
                        onClick={() => set('compression_level', lvl.value)}
                        className="flex flex-col items-center p-2.5 rounded-xl border text-center transition-all"
                        style={form.compression_level === lvl.value ? {
                          background: `${lvl.color}10`,
                          borderColor: lvl.color,
                          boxShadow: `0 0 0 2px ${lvl.color}30`,
                        } : { borderColor: '#e2e8f0' }}>
                        <span className="text-xs font-bold" style={{ color: lvl.color }}>{lvl.label}</span>
                        <span className="text-[9px] text-slate-400 mt-0.5 leading-tight">{lvl.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input type="checkbox" checked={form.keep_original}
                    onChange={e => set('keep_original', e.target.checked)}
                    className="h-4 w-4 rounded text-indigo-600 border-slate-300" />
                  <span className="text-xs text-slate-600">Keep original file (store both original + compressed)</span>
                </label>
              </div>
            )}
          </div>

          {/* Encryption */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-50">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-rose-500" />
                <p className="text-sm font-bold text-slate-700">Encrypt at rest</p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <div className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer ${form.encrypt_on_upload ? 'bg-rose-500' : 'bg-slate-200'}`}
                  onClick={() => set('encrypt_on_upload', !form.encrypt_on_upload)}>
                  <div className={`absolute top-0.5 h-4 w-4 bg-white rounded-full shadow transition-transform duration-200 ${form.encrypt_on_upload ? 'translate-x-4' : 'translate-x-0.5'}`} />
                </div>
                <span className="text-sm text-slate-600">{form.encrypt_on_upload ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>
            {form.encrypt_on_upload && (
              <div className="px-4 py-3 border-t border-slate-100">
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Files of this type are stored encrypted on disk (Fernet, key <code className="bg-slate-100 px-1 rounded">DOC_ENCRYPTION_KEY</code> in
                  backend <code className="bg-slate-100 px-1 rounded">.env</code>) and transparently decrypted on download.
                  If no key is set, files are stored as-is.
                </p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={mutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50 transition-colors">
              {mutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
              {isNew ? 'Create Doc Type' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Doc Type Card ────────────────────────────────────────────────────────────
function DocTypeCard({ dt, onEdit, onDelete }) {
  const formats = dt.allowed_formats || []
  const visibleFormats = formats.slice(0, 5)
  const extraCount = formats.length - 5

  return (
    <div className="bg-white rounded-2xl border border-slate-200 hover:border-indigo-200 hover:shadow-md transition-all group overflow-hidden">
      {/* Card header */}
      <div className="flex items-start justify-between px-4 pt-4 pb-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: dt.is_active ? 'rgba(99,102,241,0.10)' : '#f1f5f9' }}>
            <FileText className="h-4.5 w-4.5 h-5 w-5"
              style={{ color: dt.is_active ? '#6366f1' : '#94a3b8' }} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-bold text-slate-800 leading-tight">{dt.doc_type_name}</p>
              {!dt.is_active && (
                <span className="text-[10px] font-semibold bg-slate-100 text-slate-400 px-1.5 py-0.5 rounded-full">
                  Inactive
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <code className="text-[10px] font-mono text-indigo-500 bg-indigo-50 px-1.5 py-0.5 rounded-md inline-block">
                {dt.doc_type_code}
              </code>
              {dt.category && (
                <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md">
                  {dt.category}
                </span>
              )}
            </div>
            {dt.description && (
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed line-clamp-2">{dt.description}</p>
            )}
          </div>
        </div>
        {/* Actions — show on hover */}
        <div className="flex items-center gap-1 flex-shrink-0 ml-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={() => onEdit(dt)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors">
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => onDelete(dt)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Divider */}
      <div className="h-px mx-4 bg-slate-100" />

      {/* Meta row */}
      <div className="px-4 py-3 flex items-center gap-3 flex-wrap">
        {/* Max size */}
        <div className="flex items-center gap-1.5">
          <HardDrive className="h-3 w-3 text-slate-400" />
          <span className="text-[11px] font-semibold text-slate-500">{dt.max_size_mb} MB</span>
        </div>

        {/* Compression */}
        {dt.compress_on_upload ? (
          <div className="flex items-center gap-1.5">
            <Zap className="h-3 w-3 text-amber-500" />
            <CompressionBadge level={dt.compression_level} />
            {dt.keep_original && (
              <span className="text-[10px] text-slate-400">+orig</span>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-slate-300 font-medium">no compression</span>
        )}

        {/* Status dot */}
        <div className="ml-auto flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full"
            style={{ background: dt.is_active ? '#10b981' : '#94a3b8' }} />
          <span className="text-[10px] font-semibold" style={{ color: dt.is_active ? '#10b981' : '#94a3b8' }}>
            {dt.is_active ? 'Active' : 'Inactive'}
          </span>
        </div>
      </div>

      {/* Formats */}
      {formats.length > 0 && (
        <div className="px-4 pb-3 flex items-center gap-1.5 flex-wrap">
          {visibleFormats.map(f => <FormatPill key={f} fmt={f} />)}
          {extraCount > 0 && (
            <span className="text-[10px] text-slate-400 font-medium">+{extraCount} more</span>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Delete Confirm ───────────────────────────────────────────────────────────
function DeleteConfirm({ target, onConfirm, onCancel, isPending }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="px-5 py-4 flex items-center gap-3"
          style={{ background: 'linear-gradient(135deg, #fef2f2, #fff7f7)', borderBottom: '1px solid #fecaca' }}>
          <div className="w-8 h-8 rounded-xl bg-red-100 flex items-center justify-center">
            <AlertTriangle className="h-4 w-4 text-red-500" />
          </div>
          <div>
            <p className="font-bold text-slate-800 text-sm">Delete Doc Type?</p>
            <p className="text-[10px] text-slate-400">This action cannot be undone</p>
          </div>
        </div>
        <div className="p-5">
          <p className="text-sm text-slate-600 leading-relaxed">
            <strong className="text-slate-800">{target.doc_type_name}</strong> will be permanently removed.
            Workflow stages referencing this type will lose the link.
          </p>
          <div className="flex gap-2 justify-end mt-4">
            <button onClick={onCancel}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors">
              Cancel
            </button>
            <button onClick={onConfirm} disabled={isPending}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-sm disabled:opacity-50 transition-colors">
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function DocTypesAdmin() {
  const qc = useQueryClient()
  const [modal,           setModal]     = useState<any>(null)
  const [deleteTarget,    setDelTarget] = useState<any>(null)
  const [search,          setSearch]    = useState('')
  const [filterActive,    setFilter]    = useState('all')
  const [filterCategory,  setFilterCat] = useState('all')

  const { data: docTypes = [], isLoading } = useQuery({
    queryKey: ['doc-types'],
    queryFn:  api.list,
  })

  const deleteMutation = useMutation({
    mutationFn: (code: any) => api.delete(code),
    onSuccess: () => {
      toast.success('Document type deleted')
      qc.invalidateQueries({ queryKey: ['doc-types'] })
      setDelTarget(null)
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Error deleting'),
  })

  const sorted = [...docTypes].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.doc_type_name.localeCompare(b.doc_type_name))

  // Derive unique categories from loaded data
  const allCategories = useMemo<any>(() =>
    [...new Set(docTypes.map((d: any) => d.category).filter(Boolean))].sort() as string[]
  , [docTypes])

  const filtered = useMemo<any>(() => {
    let list = sorted
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(dt =>
        dt.doc_type_name.toLowerCase().includes(q) ||
        dt.doc_type_code.toLowerCase().includes(q) ||
        (dt.description || '').toLowerCase().includes(q) ||
        (dt.category || '').toLowerCase().includes(q)
      )
    }
    if (filterActive === 'active')   list = list.filter(dt => dt.is_active)
    if (filterActive === 'inactive') list = list.filter(dt => !dt.is_active)
    if (filterCategory !== 'all')    list = list.filter(dt => (dt.category || '') === filterCategory)
    return list
  }, [sorted, search, filterActive, filterCategory])

  // Group filtered results by category for display
  const grouped = useMemo<any>(() => {
    const groups: any = {}
    filtered.forEach(dt => {
      const key = dt.category || ''
      if (!groups[key]) groups[key] = []
      groups[key].push(dt)
    })
    // Sort: named categories alphabetically, then uncategorised last
    const keys = Object.keys(groups).sort((a, b) => {
      if (!a) return 1
      if (!b) return -1
      return a.localeCompare(b)
    })
    return keys.map(k => ({ category: k, items: groups[k] }))
  }, [filtered])

  const activeCount   = docTypes.filter(d => d.is_active).length
  const compressCount = docTypes.filter(d => d.compress_on_upload).length

  return (
    <div className="flex flex-col h-full overflow-hidden bg-slate-50">

      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div className="flex-shrink-0 px-6 py-4 bg-white" style={{ borderBottom: '1px solid #e2e8f0' }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 4px 12px rgba(99,102,241,0.35)' }}>
              <FileText className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-800">Document Types</h1>
              <p className="text-[10px] text-slate-400">
                {isLoading ? 'Loading…' : `${docTypes.length} types · ${activeCount} active · ${compressCount} with compression`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TourButton pageKey="doc-types" />
            <button onClick={() => setModal('new')}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors">
              <Plus className="h-3.5 w-3.5" /> New Doc Type
            </button>
          </div>
        </div>
      </div>

      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <div className="flex-shrink-0 px-6 py-3 bg-white flex items-center gap-3"
        style={{ borderBottom: '1px solid #e2e8f0' }}>
        {/* Category select — always visible, shows "All Categories" when no data */}
        <select
          value={filterCategory}
          onChange={e => setFilterCat(e.target.value)}
          className="text-xs border border-slate-200 rounded-xl px-3 py-1.5 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400 text-slate-600 font-medium flex-shrink-0"
          style={{ minWidth: '9rem' }}>
          <option value="all">All Categories</option>
          {allCategories.map(cat => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
            placeholder="Search by name, code, description…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {/* Status filter pills */}
        <div className="flex rounded-xl border border-slate-200 overflow-hidden text-xs flex-shrink-0">
          {[['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive']].map(([val, lbl]) => (
            <button key={val} onClick={() => setFilter(val)}
              className={`px-3 py-1.5 font-semibold transition-colors ${
                filterActive === val ? 'bg-indigo-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'
              }`}>
              {lbl}
            </button>
          ))}
        </div>
        {/* Compression info */}
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[10px] text-amber-700 font-medium flex-shrink-0">
          <Zap className="h-3 w-3 text-amber-500" />
          Pillow (images) + pikepdf (PDFs)
        </div>
      </div>

      {/* ── Card grid ───────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto p-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <FileText className="h-7 w-7 text-slate-200" />
            </div>
            <p className="text-sm font-semibold text-slate-500 mb-1">
              {search || filterActive !== 'all' || filterCategory !== 'all' ? 'No matches found' : 'No document types yet'}
            </p>
            <p className="text-xs text-slate-400">
              {search ? 'Try a different search term' : 'Click "New Document Type" to get started'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map(({ category, items }) => (
              <div key={category || '__none__'}>
                {/* Group header — only shown when more than one group or a category is set */}
                {(grouped.length > 1 || category) && (
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      {category || 'Uncategorised'}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium bg-slate-100 px-1.5 py-0.5 rounded-full">
                      {items.length}
                    </span>
                    <div className="flex-1 h-px bg-slate-200" />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {items.map(dt => (
                    <DocTypeCard
                      key={dt.doc_type_code}
                      dt={dt}
                      onEdit={setModal}
                      onDelete={setDelTarget}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {modal && (
        <DocTypeModal
          existing={modal === 'new' ? null : modal}
          onClose={() => setModal(null)}
          categories={allCategories}
        />
      )}
      {deleteTarget && (
        <DeleteConfirm
          target={deleteTarget}
          onConfirm={() => deleteMutation.mutate(deleteTarget.doc_type_code)}
          onCancel={() => setDelTarget(null)}
          isPending={deleteMutation.isPending}
        />
      )}
    </div>
  )
}
