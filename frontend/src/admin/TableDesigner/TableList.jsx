import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { adminApi } from '../../core/api/adminApi'
import client from '../../core/api/client'
import TourButton from '../TourButton'
import {
  Plus, Edit2, Zap, Trash2, CheckCircle, Clock, Eye,
  Layout, ChevronDown, ChevronRight, Layers, Copy, EyeOff,
  ListOrdered, AlignStartVertical, PanelTopOpen, LayoutGrid, Check, X, Search,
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

// ─── New Form Setup Modal ──────────────────────────────────────────────────────
const MODAL_FORM_TYPES = [
  { val: 'SINGLE',      icon: Layout,             color: '#6366f1', label: 'Single Form',         desc: 'All fields on one page, grouped by section' },
  { val: 'HEAD_LINES',  icon: Layers,             color: '#8b5cf6', label: 'Head + Lines',        desc: 'Header fields + dynamic line items grid' },
  { val: 'WIZARD',      icon: ListOrdered,        color: '#0ea5e9', label: 'Wizard / Steps',      desc: 'Multi-step form — sections become sequential steps' },
  { val: 'TABBED',      icon: PanelTopOpen,       color: '#10b981', label: 'Tabbed Form',         desc: 'Sections shown as horizontal tabs' },
  { val: 'SHUTTLE',     icon: AlignStartVertical, color: '#f59e0b', label: 'Shuttle / Transfer',  desc: 'Dual-listbox — move items between Available and Selected panels' },
  { val: 'FILTER_GRID', icon: LayoutGrid,         color: '#ec4899', label: 'Filter Grid',         desc: 'Search filters + results table + add/edit in a modal' },
]

function NewFormModal({ modules, presetModule, onClose, onNext }) {
  const [form, setForm] = useState({
    form_type:    'SINGLE',
    table_code:   '',
    display_name: '',
    table_name:   '',
    module_code:  presetModule || '',
  })
  const [errors, setErrors] = useState({})

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const validate = () => {
    const e = {}
    if (!form.table_code)
      e.table_code = 'Form code is required'
    else if (!/^[a-z][a-z0-9_]*$/.test(form.table_code))
      e.table_code = 'Lowercase letters, numbers and underscores only'
    if (!form.display_name) e.display_name = 'Display name is required'
    if (!form.module_code)  e.module_code  = 'Select a module'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleNext = () => { if (validate()) onNext(form) }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">New Form Setup</h2>
              <p className="text-sm text-slate-400 mt-0.5">Form Type and Form Code cannot be changed after creation</p>
            </div>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5 space-y-5">

          {/* Form Type */}
          <div>
            <label className="label mb-2">Form Type <span className="text-red-500">*</span></label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {MODAL_FORM_TYPES.map(opt => {
                const Icon   = opt.icon
                const active = form.form_type === opt.val
                return (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => set('form_type', opt.val)}
                    className={`relative flex flex-col gap-2 px-3.5 py-3 rounded-xl border-2 text-left transition-all ${
                      active ? 'bg-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:shadow-sm'
                    }`}
                    style={active ? { borderColor: opt.color } : {}}
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ background: active ? `${opt.color}18` : '#f1f5f9' }}>
                        <Icon className="h-3.5 w-3.5" style={{ color: active ? opt.color : '#94a3b8' }} />
                      </div>
                      <p className="text-xs font-bold" style={{ color: active ? opt.color : '#374151' }}>{opt.label}</p>
                      {active && (
                        <div className="ml-auto w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0"
                          style={{ background: opt.color }}>
                          <Check className="h-2.5 w-2.5 text-white" />
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{ color: active ? '#6b7280' : '#9ca3af' }}>{opt.desc}</p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Fields */}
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
              <select
                className={`input ${errors.module_code ? 'border-red-400' : ''}`}
                value={form.module_code}
                onChange={e => { set('module_code', e.target.value); setErrors(v => ({ ...v, module_code: '' })) }}
              >
                <option value="">— Select Module —</option>
                {modules.map((m, i) => {
                  const code = m.module_code || m.code
                  const name = m.module_name || m.name || code
                  return <option key={code || i} value={code}>{name}</option>
                })}
              </select>
              {errors.module_code && <p className="text-xs text-red-500 mt-1">{errors.module_code}</p>}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button type="button" onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
            Cancel
          </button>
          <button type="button" onClick={handleNext}
            className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-1.5 transition-colors">
            Next → Configure Columns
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
                        {t.base_table_code && Object.entries(t.fixed_filters || {}).map(([k, v]) => (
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

  const [generating, setGenerating]       = useState(null)
  const [genResult,  setGenResult]        = useState(null)
  const [sqlPreview, setSqlPreview]       = useState(null)
  const [activeModule, setActiveModule]   = useState('ALL')
  const [collapsed,  setCollapsed]        = useState({})
  const [showNewModal, setShowNewModal]   = useState(false)
  const [newModalPreset, setNewModalPreset] = useState('')
  const [search, setSearch]               = useState('')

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
    mutationFn: (code) => adminApi.generate(code),
    onMutate:   (code) => setGenerating(code),
    onSuccess:  (result) => {
      setGenResult(result)
      setGenerating(null)
      qc.invalidateQueries(['admin-tables'])
    },
    onError: (err) => {
      setGenerating(null)
      alert(err.response?.data?.detail || 'Generation failed')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: adminApi.deleteTable,
    onSuccess:  () => qc.invalidateQueries(['admin-tables']),
    onError:    (err) => alert(err.response?.data?.detail || 'Delete failed'),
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
  const moduleMeta = {}
  allModules.forEach(m => {
    const code = m.module_code || m.code
    moduleMeta[code] = { code, name: m.module_name || m.name || code }
  })

  // Filter by search term
  const searchLower = search.trim().toLowerCase()
  const filteredTables = searchLower
    ? tables.filter(t =>
        t.display_name?.toLowerCase().includes(searchLower) ||
        t.table_code?.toLowerCase().includes(searchLower)
      )
    : tables

  // Group tables by module_code
  const grouped = {}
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
            }`}>{tables.length}</span>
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
          onClose={() => setShowNewModal(false)}
          onNext={(data) => {
            setShowNewModal(false)
            navigate('/admin/table-designer/new', { state: { preset_data: data } })
          }}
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
