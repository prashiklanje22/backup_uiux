import React, { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Plus, Edit2, X, Loader2, ChevronUp, GitBranch, Layers,
  ExternalLink, Box, ToggleLeft, ToggleRight, Save,
  LayoutGrid, FileText, Zap, Settings, ArrowRight,
  Activity, Search, GripVertical,
} from 'lucide-react'
import { moduleApi, formWorkflowApi } from '../../core/api/moduleApi'
import { adminApi } from '../../core/api/adminApi'
import client from '../../core/api/client'
import TourButton from '../TourButton'

// ─── Input / label helpers ────────────────────────────────────────────────────
const inputCls =
  'w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:bg-white transition-all'
const labelCls = 'block text-xs font-semibold text-slate-600 mb-1.5'

// ─── New Module Modal ─────────────────────────────────────────────────────────
function NewModuleModal({ onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({ module_code: '', module_name: '', icon: '📁', order_index: 10, parent_module_code: '' })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Load every existing module so the Parent picker only offers top-level ones
  // (depth cap = 1). Distinct queryKey — this variant always uses ?all=true.
  const { data: allModules = [] } = useQuery({
    queryKey: ['modules-listAll'],
    queryFn: moduleApi.listAll,
  })
  const topLevelModules = (allModules as any[]).filter(m => !m.parent_module_code)

  const mutation = useMutation({
    mutationFn: (data: any) => moduleApi.create(data),
    onSuccess: (saved) => {
      toast.success(`Module "${saved?.module_name || form.module_name}" created`)
      qc.invalidateQueries({ queryKey: ['modules-all'] })
      onClose()
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to create module'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.module_code.trim()) { toast.error('Module code is required'); return }
    if (!form.module_name.trim()) { toast.error('Module name is required'); return }
    mutation.mutate({
      module_code: form.module_code.trim().toUpperCase(),
      module_name: form.module_name.trim(),
      parent_module_code: form.parent_module_code || null,
      icon:        form.icon.trim() || '📁',
      order_index: parseInt(String(form.order_index)) || 10,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Modal header */}
        <div className="px-5 py-4 flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #eef2ff, #f5f3ff)', borderBottom: '1px solid #e0e7ff' }}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center"
              style={{ boxShadow: '0 4px 12px rgba(99,102,241,0.4)' }}>
              <Plus className="h-4 w-4 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-sm">New Module</h3>
              <p className="text-[10px] text-slate-400">Create a new navigation module</p>
            </div>
          </div>
          <button onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white/70 transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={labelCls}>Module Code *</label>
              <input className={`${inputCls} font-mono uppercase`} value={form.module_code}
                onChange={e => set('module_code', e.target.value.toUpperCase())}
                placeholder="e.g. BUDGET" required />
            </div>
            <div>
              <label className={labelCls}>Icon</label>
              <input className={`${inputCls} text-center text-xl`} value={form.icon}
                onChange={e => set('icon', e.target.value)} placeholder="📁" maxLength={4} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Module Name *</label>
            <input className={inputCls} value={form.module_name}
              onChange={e => set('module_name', e.target.value)}
              placeholder="e.g. Budget Management" required />
          </div>
          <div>
            <label className={labelCls}>Parent Module (optional)</label>
            <select className={inputCls} value={form.parent_module_code}
              onChange={e => set('parent_module_code', e.target.value)}>
              <option value="">— None (top-level module) —</option>
              {topLevelModules.map((m: any) => (
                <option key={m.module_code} value={m.module_code}>{m.icon || '📁'} {m.module_name} ({m.module_code})</option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 mt-1">Pick a parent to make this a sub-module. Only two levels deep.</p>
          </div>
          <div>
            <label className={labelCls}>Order Index</label>
            <input type="number" className={inputCls} value={form.order_index}
              onChange={e => set('order_index', e.target.value)} min={1} max={999} />
            <p className="text-[10px] text-slate-400 mt-1">Lower numbers appear first</p>
          </div>
          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={mutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50 transition-colors">
              {mutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Create Module
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Edit Module Modal ────────────────────────────────────────────────────────
function EditModuleModal({ module, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    module_name: module.module_name,
    icon:        module.icon || '📁',
    order_index: module.order_index ?? 10,
    parent_module_code: module.parent_module_code || '',
    is_active:   module.is_active !== false,
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const { data: allModules = [] } = useQuery({
    queryKey: ['modules-listAll'],
    queryFn: moduleApi.listAll,
  })
  // Only top-level modules that aren't this one qualify as a parent — depth cap.
  const topLevelModules = (allModules as any[]).filter(m => !m.parent_module_code && m.module_code !== module.module_code)

  const mutation = useMutation({
    mutationFn: (data: any) => moduleApi.update(module.module_code, data),
    onSuccess: () => {
      toast.success('Module updated')
      qc.invalidateQueries({ queryKey: ['modules-all'] })
      qc.invalidateQueries({ queryKey: ['modules-listAll'] })
      onClose()
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to update module'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.module_name.trim()) { toast.error('Module name is required'); return }
    mutation.mutate({
      module_name: form.module_name.trim(),
      parent_module_code: form.parent_module_code || null,
      icon:        form.icon.trim() || '📁',
      order_index: parseInt(String(form.order_index)) || 10,
      is_active:   form.is_active,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="px-5 py-4 flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #eef2ff, #f5f3ff)', borderBottom: '1px solid #e0e7ff' }}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center"
              style={{ boxShadow: '0 4px 12px rgba(99,102,241,0.4)' }}>
              <Edit2 className="h-3.5 w-3.5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-sm">Edit Module</h3>
              <code className="text-[10px] text-slate-400 font-mono">{module.module_code}</code>
            </div>
          </div>
          <button onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white/70 transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={labelCls}>Module Name *</label>
              <input className={inputCls} value={form.module_name}
                onChange={e => set('module_name', e.target.value)} required />
            </div>
            <div>
              <label className={labelCls}>Icon</label>
              <input className={`${inputCls} text-center text-xl`} value={form.icon}
                onChange={e => set('icon', e.target.value)} maxLength={4} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Parent Module (optional)</label>
            <select className={inputCls} value={form.parent_module_code}
              onChange={e => set('parent_module_code', e.target.value)}>
              <option value="">— None (top-level module) —</option>
              {topLevelModules.map((m: any) => (
                <option key={m.module_code} value={m.module_code}>{m.icon || '📁'} {m.module_name} ({m.module_code})</option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 mt-1">Blank = top-level. Only two levels of nesting allowed.</p>
          </div>
          <div>
            <label className={labelCls}>Order Index</label>
            <input type="number" className={inputCls} value={form.order_index}
              onChange={e => set('order_index', e.target.value)} min={1} max={999} />
          </div>
          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={mutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50 transition-colors">
              {mutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Module Card (left panel) ─────────────────────────────────────────────────
function ModuleCard({ module, formCount, isActive, onClick, onEdit, onToggle, toggling }) {
  // Sub-modules render one level deeper (18px indent + a subtle tree glyph).
  const isSub = (module._depth || 0) >= 1
  return (
    <button onClick={onClick}
      className="w-full text-left px-3 py-3 rounded-xl mb-1 transition-all group relative"
      style={{
        background: isActive ? 'rgba(99,102,241,0.08)' : '',
        boxShadow: isActive ? 'inset 2px 0 0 #6366f1' : '',
        paddingLeft: isSub ? '28px' : '12px',
      }}
      onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#f8fafc' }}
      onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = '' }}>
      {isSub && (
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300 text-xs select-none">└─</span>
      )}
      <div className="flex items-center gap-2.5">
        {/* Icon */}
        <div className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0 transition-all"
          style={{
            background: isActive ? 'rgba(99,102,241,0.12)' : '#f1f5f9',
          }}>
          {module.icon || '📁'}
        </div>
        {/* Info */}
        <div className="flex-1 min-w-0">
          <p className={`text-xs font-bold leading-tight ${isActive ? 'text-indigo-700' : 'text-slate-700'}`}>
            {module.module_name}
          </p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <code className="text-[10px] font-mono text-slate-400">{module.module_code}</code>
            <span className="text-slate-200">·</span>
            <span className={`text-[10px] font-semibold ${isActive ? 'text-indigo-500' : 'text-slate-400'}`}>
              {formCount} form{formCount !== 1 ? 's' : ''}
            </span>
          </div>
        </div>
        {/* Status dot + actions on hover */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <span className="w-1.5 h-1.5 rounded-full"
            style={{ background: module.is_active ? '#10b981' : '#94a3b8' }} />
          <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 ml-1">
            <span onClick={e => { e.stopPropagation(); onEdit() }}
              className="p-1 rounded-lg hover:bg-indigo-100 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer">
              <Edit2 className="h-3 w-3" />
            </span>
            <span onClick={e => { e.stopPropagation(); onToggle() }}
              className={`p-1 rounded-lg transition-colors cursor-pointer ${toggling ? 'opacity-50' : ''} ${
                module.is_active
                  ? 'hover:bg-red-50 text-slate-400 hover:text-red-500'
                  : 'hover:bg-green-50 text-slate-400 hover:text-green-600'
              }`}>
              {toggling
                ? <Loader2 className="h-3 w-3 animate-spin" />
                : module.is_active
                  ? <ToggleRight className="h-3 w-3" />
                  : <ToggleLeft className="h-3 w-3" />
              }
            </span>
          </div>
        </div>
      </div>
    </button>
  )
}

// ─── Form Row (middle panel) ──────────────────────────────────────────────────
function FormRow({ form, idx, total, isSel, onSelect, onMove, onMoveTo, onToggle, toggleDisabled, reordering }) {
  const [seq, setSeq] = useState(String(idx + 1))
  useEffect(() => { setSeq(String(idx + 1)) }, [idx])

  const commit = () => {
    const n = parseInt(seq, 10)
    if (!isNaN(n) && n !== idx + 1) onMoveTo(idx, n)
    else setSeq(String(idx + 1))
  }

  return (
    <div onClick={() => onSelect(form.table_code)}
      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl mb-0.5 cursor-pointer transition-all group ${
        !form.is_active ? 'opacity-50' : ''
      }`}
      style={{
        background: isSel ? 'rgba(99,102,241,0.08)' : '',
        boxShadow: isSel ? 'inset 2px 0 0 #6366f1' : '',
      }}
      onMouseEnter={e => { if (!isSel) e.currentTarget.style.background = '#f8fafc' }}
      onMouseLeave={e => { if (!isSel) e.currentTarget.style.background = '' }}>

      {/* Position input */}
      <input type="number" min={1} max={total} value={seq}
        onChange={e => setSeq(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter')  { e.preventDefault(); commit() }
          if (e.key === 'Escape') setSeq(String(idx + 1))
        }}
        onClick={e => e.stopPropagation()}
        disabled={reordering}
        title="Type position and press Enter"
        className="flex-shrink-0 w-7 h-6 text-center text-[10px] font-bold rounded-lg border border-slate-200 bg-white text-slate-500
          hover:border-indigo-300 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-200 focus:text-indigo-700
          disabled:opacity-40 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />

      {/* Name */}
      <div className="flex-1 min-w-0">
        <p className={`text-xs font-semibold leading-tight ${isSel ? 'text-indigo-700' : 'text-slate-700'}`}>
          {form.display_name}
        </p>
        <code className="text-[10px] text-slate-400 font-mono">{form.table_code}</code>
      </div>

      {/* Reorder arrows */}
      <div className="flex flex-col gap-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
        onClick={e => e.stopPropagation()}>
        <button type="button" disabled={idx === 0 || reordering} onClick={() => onMove(idx, -1)}
          className="w-5 h-4 flex items-center justify-center rounded text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-20">
          <ChevronUp className="h-3 w-3" />
        </button>
        <button type="button" disabled={idx === total - 1 || reordering} onClick={() => onMove(idx, 1)}
          className="w-5 h-4 flex items-center justify-center rounded text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-20">
          <ChevronUp className="h-3 w-3 rotate-180" />
        </button>
      </div>

      {/* Toggle */}
      <div onClick={e => { e.stopPropagation(); onToggle(form.table_code) }} className="flex-shrink-0">
        <div className={`relative w-8 h-4 rounded-full transition-colors cursor-pointer ${
          form.is_active ? 'bg-indigo-500' : 'bg-slate-200'
        } ${toggleDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}>
          <div className={`absolute top-0.5 h-3 w-3 bg-white rounded-full shadow transition-transform duration-200 ${
            form.is_active ? 'translate-x-4' : 'translate-x-0.5'
          }`} />
        </div>
      </div>
    </div>
  )
}

// ─── Forms Panel (middle column) ──────────────────────────────────────────────
function FormsPanel({ forms, selectedFormCode, onSelectForm }) {
  const qc = useQueryClient()
  const [reordering, setReordering] = useState(false)
  const [search, setSearch] = useState('')

  const toggleMutation = useMutation({
    mutationFn: (tableCode: any) => formWorkflowApi.toggleActive(tableCode),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['form-workflow-forms'] })
      toast.success('Form status updated')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to toggle form'),
  })

  const sorted = [...forms].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0) || a.display_name.localeCompare(b.display_name))

  const filtered = search.trim()
    ? sorted.filter(f => f.display_name.toLowerCase().includes(search.toLowerCase()) || f.table_code.toLowerCase().includes(search.toLowerCase()))
    : sorted

  const savePositions = async (reordered) => {
    setReordering(true)
    try {
      await Promise.all(reordered.map((form, i) => adminApi.updateFormOrder(form.table_code, (i + 1) * 10)))
      await qc.invalidateQueries({ queryKey: ['form-workflow-forms'] })
    } finally {
      setReordering(false)
    }
  }

  const handleMove = (idx, direction) => {
    const targetIdx = idx + direction
    if (targetIdx < 0 || targetIdx >= sorted.length) return
    const reordered = [...sorted]
    ;[reordered[idx], reordered[targetIdx]] = [reordered[targetIdx], reordered[idx]]
    savePositions(reordered)
  }

  const handleMoveTo = (fromIdx, toPos) => {
    const toIdx = Math.max(0, Math.min(sorted.length - 1, toPos - 1))
    if (toIdx === fromIdx) return
    const reordered = [...sorted]
    const [item] = reordered.splice(fromIdx, 1)
    reordered.splice(toIdx, 0, item)
    savePositions(reordered)
  }

  const activeCount = forms.filter(f => f.is_active).length

  return (
    <div className="w-64 flex-shrink-0 flex flex-col bg-white"
      style={{ borderRight: '1px solid #e2e8f0' }}>
      {/* Panel header */}
      <div className="px-3 py-3 flex-shrink-0" style={{ borderBottom: '1px solid #e2e8f0' }}>
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-indigo-100 flex items-center justify-center">
              <FileText className="h-3.5 w-3.5 text-indigo-600" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-700">Forms</p>
              <p className="text-[10px] text-slate-400">{activeCount} active of {forms.length}</p>
            </div>
          </div>
          {reordering && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />}
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
            placeholder="Search forms…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Form list */}
      <div className="flex-1 overflow-y-auto p-2"
        style={{ scrollbarWidth: 'thin', scrollbarColor: '#ddd6fe transparent' }}>
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center px-4">
            <FileText className="h-8 w-8 text-slate-200 mb-2" />
            <p className="text-xs text-slate-400">
              {search ? `No forms match "${search}"` : 'No forms in this module'}
            </p>
            {!search && (
              <p className="text-[10px] text-slate-300 mt-1 leading-relaxed">
                Create tables in<br />Table Designer first
              </p>
            )}
          </div>
        ) : (
          filtered.map((form, idx) => (
            <FormRow
              key={form.table_code}
              form={form}
              idx={sorted.indexOf(form)}
              total={sorted.length}
              isSel={form.table_code === selectedFormCode}
              onSelect={onSelectForm}
              onMove={handleMove}
              onMoveTo={handleMoveTo}
              onToggle={(tc) => toggleMutation.mutate(tc)}
              toggleDisabled={toggleMutation.isPending}
              reordering={reordering}
            />
          ))
        )}
      </div>
    </div>
  )
}

// ─── Form Detail Panel (right column) ────────────────────────────────────────
function FormDetailPanel({ form, stageCatalog }) {
  const { data: stagesData } = useQuery({
    queryKey: ['form-stages', form.table_code],
    queryFn:  () => client.get(`/admin/forms/${form.table_code}/stages`).then(r => r.data),
    enabled:  !!form,
  })

  const activeStages = stagesData?.stages ?? []
  const workflowCode = stagesData?.workflow_code ?? form.workflow_code ?? '—'

  const catalogOrderMap = Object.fromEntries(
    stageCatalog.map((s, i) => [s.stage_code, s.order_index ?? i])
  )
  const stageDetails = activeStages
    .map(code => stageCatalog.find(s => s.stage_code === code)
      ?? { stage_code: code, stage_name: code, stage_color: 'bg-slate-100 text-slate-600 border-slate-200', order_index: 9999 })
    .sort((a, b) => (catalogOrderMap[a.stage_code] ?? 9999) - (catalogOrderMap[b.stage_code] ?? 9999))

  const QUICK_LINKS = [
    { label: 'Table Designer',  href: `/admin/table-designer/${form.table_code}`,           icon: Settings,   color: '#6366f1' },
    { label: 'Form Builder',    href: `/admin/table-designer/${form.table_code}/builder`,    icon: LayoutGrid, color: '#3b82f6' },
    { label: 'Stage Roles',     href: '/admin/stage-roles',                                  icon: Activity,   color: '#10b981' },
    { label: 'Form Rules',      href: `/admin/form-rules`,                                   icon: Zap,        color: '#f97316' },
  ]

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      {/* Form header card */}
      <div className="m-5 mb-4 rounded-2xl overflow-hidden border border-indigo-100 shadow-sm">
        <div className="px-5 py-4"
          style={{ background: 'linear-gradient(135deg, #eef2ff 0%, #f5f3ff 100%)' }}>
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 6px 20px rgba(99,102,241,0.3)' }}>
              <Box className="h-6 w-6 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-bold text-slate-900 leading-tight mb-0.5">
                {form.display_name}
              </h2>
              <div className="flex items-center gap-2 flex-wrap">
                <code className="text-[11px] font-mono text-slate-400 bg-white/60 px-2 py-0.5 rounded-lg border border-slate-200">
                  {form.table_code}
                </code>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  form.is_active
                    ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                }`}>
                  {form.is_active ? '● Active' : '○ Disabled'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="px-5 space-y-3 pb-6">
        {/* Workflow card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-purple-100 flex items-center justify-center">
                <GitBranch className="h-3.5 w-3.5 text-purple-600" />
              </div>
              <p className="text-xs font-bold text-slate-600">Workflow</p>
            </div>
            <a href="/admin/workflows"
              className="flex items-center gap-1 text-[10px] text-indigo-500 hover:text-indigo-700 font-semibold transition-colors">
              Open Designer <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <code className="inline-flex items-center text-sm font-mono font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl">
            {workflowCode}
          </code>
        </div>

        {/* Stages card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-blue-100 flex items-center justify-center">
                <Layers className="h-3.5 w-3.5 text-blue-600" />
              </div>
              <p className="text-xs font-bold text-slate-600">
                Active Stages
                {stageDetails.length > 0 && (
                  <span className="ml-1.5 text-[10px] font-semibold bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded-full">
                    {stageDetails.length}
                  </span>
                )}
              </p>
            </div>
            <a href="/admin/workflows"
              className="flex items-center gap-1 text-[10px] text-indigo-500 hover:text-indigo-700 font-semibold transition-colors">
              Assignments <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {stageDetails.length === 0 ? (
            <div className="flex items-center gap-2 bg-slate-50 rounded-xl px-3 py-2.5 border border-dashed border-slate-200">
              <Layers className="h-3.5 w-3.5 text-slate-300" />
              <p className="text-xs text-slate-400 italic">No stages configured</p>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              {stageDetails.map((stage, idx) => (
                <React.Fragment key={stage.stage_code}>
                  <span className={`text-[11px] px-2.5 py-1 rounded-lg border font-semibold ${stage.stage_color}`}>
                    {stage.stage_name}
                  </span>
                  {idx < stageDetails.length - 1 && (
                    <ArrowRight className="h-3 w-3 text-slate-300 flex-shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>

        {/* Quick links */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-6 h-6 rounded-lg bg-orange-100 flex items-center justify-center">
              <ExternalLink className="h-3.5 w-3.5 text-orange-600" />
            </div>
            <p className="text-xs font-bold text-slate-600">Quick Links</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {QUICK_LINKS.map(({ label, href, icon: Icon, color }) => (
              <a key={label} href={href}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white hover:border-indigo-200 hover:shadow-sm group transition-all">
                <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 transition-all"
                  style={{ background: `${color}15` }}>
                  <Icon className="h-3.5 w-3.5" style={{ color }} />
                </div>
                <span className="text-xs font-semibold text-slate-600 group-hover:text-slate-800 transition-colors leading-tight">
                  {label}
                </span>
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function ModuleManager() {
  const [selectedModuleCode, setSelectedModuleCode] = useState<any>(null)
  const [selectedFormCode,   setSelectedFormCode]   = useState<any>(null)
  const [showNewModule,      setShowNewModule]      = useState(false)
  const [editModule,         setEditModule]         = useState<any>(null)

  const qc = useQueryClient()

  const { data: modules = [], isLoading: loadingModules } = useQuery({
    queryKey: ['modules-all'],
    queryFn:  adminApi.getAllModules,
  })

  const { data: allForms = [] } = useQuery({
    queryKey: ['form-workflow-forms'],
    queryFn:  formWorkflowApi.listForms,
  })

  const { data: stageCatalog = [] } = useQuery({
    queryKey: ['stage-catalog'],
    queryFn:  () => client.get('/admin/stages').then(r => r.data),
  })

  const toggleModuleMutation = useMutation({
    mutationFn: (code: any) => moduleApi.toggle(code),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['modules-all'] })
      toast.success('Module status updated')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to toggle module'),
  })

  const [moduleSearch, setModuleSearch] = useState('')
  const sortedModules  = [...modules].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
  // Hierarchical order: each top-level module immediately followed by its sub-modules,
  // so the left panel reads as a tree even though it's a flat list. Each row carries
  // a `_depth` field the card uses for indentation.
  const hierarchicalModules = (() => {
    const tops = sortedModules.filter(m => !m.parent_module_code)
    const out: any[] = []
    for (const t of tops) {
      out.push({ ...t, _depth: 0 })
      const children = sortedModules.filter(m => m.parent_module_code === t.module_code)
      for (const c of children) out.push({ ...c, _depth: 1 })
    }
    // Orphans (parent_module_code points at a module that no longer exists) — show as top-level.
    for (const m of sortedModules) {
      if (m.parent_module_code && !tops.some(t => t.module_code === m.parent_module_code) && !out.some(x => x.module_code === m.module_code)) {
        out.push({ ...m, _depth: 0 })
      }
    }
    return out
  })()
  const filteredModules = moduleSearch.trim()
    ? hierarchicalModules.filter(m =>
        m.module_name.toLowerCase().includes(moduleSearch.toLowerCase()) ||
        m.module_code.toLowerCase().includes(moduleSearch.toLowerCase())
      )
    : hierarchicalModules
  const selectedModule = modules.find(m => m.module_code === selectedModuleCode) ?? null
  const moduleForms    = allForms.filter(f => f.module_code === selectedModuleCode)
  const selectedForm   = moduleForms.find(f => f.table_code === selectedFormCode) ?? null
  const totalForms     = allForms.length
  const activeModules  = modules.filter(m => m.is_active).length

  useEffect(() => {
    if (sortedModules.length > 0 && !selectedModuleCode) {
      setSelectedModuleCode(sortedModules[0].module_code)
    }
  }, [sortedModules.length]) // eslint-disable-line

  useEffect(() => { setSelectedFormCode(null) }, [selectedModuleCode])

  return (
    <div className="flex flex-col h-full overflow-hidden bg-slate-50">

      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div className="flex-shrink-0 px-6 py-4 bg-white"
        style={{ borderBottom: '1px solid #e2e8f0' }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 4px 12px rgba(99,102,241,0.35)' }}>
              <Box className="h-4.5 w-4.5 text-white h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-800">Module Manager</h1>
              <p className="text-[10px] text-slate-400">
                {loadingModules ? 'Loading…' : `${modules.length} modules · ${activeModules} active · ${totalForms} forms total`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TourButton pageKey="modules" />
            <button onClick={() => setShowNewModule(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors">
              <Plus className="h-3.5 w-3.5" /> New Module
            </button>
          </div>
        </div>
      </div>

      {/* ── 3-panel body ────────────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">

        {/* ── Column 1: Module list ─────────────────────────────────────── */}
        <aside className="w-64 flex-shrink-0 flex flex-col bg-white"
          style={{ borderRight: '1px solid #e2e8f0' }}>
          <div className="px-3 py-3 flex-shrink-0" style={{ borderBottom: '1px solid #e2e8f0' }}>
            <div className="flex items-center gap-2 mb-2.5">
              <div className="w-5 h-5 rounded-md bg-indigo-100 flex items-center justify-center">
                <LayoutGrid className="h-3 w-3 text-indigo-600" />
              </div>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Modules</p>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                placeholder="Search modules…"
                value={moduleSearch}
                onChange={e => setModuleSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2"
            style={{ scrollbarWidth: 'thin', scrollbarColor: '#ddd6fe transparent' }}>
            {loadingModules ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-300" />
              </div>
            ) : filteredModules.length === 0 ? (
              <div className="text-center py-8 px-3">
                <p className="text-xs text-slate-400">
                  {moduleSearch ? `No modules match "${moduleSearch}"` : 'No modules yet'}
                </p>
                {!moduleSearch && (
                  <button onClick={() => setShowNewModule(true)}
                    className="mt-2 text-xs text-indigo-500 hover:text-indigo-700 font-semibold">
                    + Create one
                  </button>
                )}
              </div>
            ) : filteredModules.map(m => (
              <ModuleCard
                key={m.module_code}
                module={m}
                formCount={allForms.filter(f => f.module_code === m.module_code).length}
                isActive={m.module_code === selectedModuleCode}
                onClick={() => setSelectedModuleCode(m.module_code)}
                onEdit={() => setEditModule(m)}
                onToggle={() => toggleModuleMutation.mutate(m.module_code)}
                toggling={toggleModuleMutation.isPending}
              />
            ))}
          </div>
        </aside>

        {/* ── Column 2: Forms list ──────────────────────────────────────── */}
        {selectedModule ? (
          <FormsPanel
            forms={moduleForms}
            selectedFormCode={selectedFormCode}
            onSelectForm={setSelectedFormCode}
          />
        ) : (
          <div className="w-64 flex-shrink-0 bg-white flex items-center justify-center"
            style={{ borderRight: '1px solid #e2e8f0' }}>
            <p className="text-xs text-slate-400">Select a module</p>
          </div>
        )}

        {/* ── Column 3: Form detail ─────────────────────────────────────── */}
        {selectedForm ? (
          <FormDetailPanel
            key={selectedForm.table_code}
            form={selectedForm}
            stageCatalog={stageCatalog}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 p-8 text-center">
            <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center mx-auto mb-4 shadow-sm">
              <Box className="h-8 w-8 text-slate-200" />
            </div>
            <p className="text-sm font-semibold text-slate-500 mb-1">No form selected</p>
            <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
              {selectedModule
                ? 'Select a form from the list to view its workflow, stages, and quick links.'
                : 'Select a module first, then pick a form to view its details.'}
            </p>
          </div>
        )}

      </div>

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {showNewModule && <NewModuleModal onClose={() => setShowNewModule(false)} />}
      {editModule    && <EditModuleModal module={editModule} onClose={() => setEditModule(null)} />}
    </div>
  )
}
