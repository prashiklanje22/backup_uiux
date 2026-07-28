import React, { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  Plus, Edit2, Trash2, PanelTop, Star, Eye, EyeOff,
  Search, X, Loader2, Sparkles, Users, Check, Globe,
} from 'lucide-react'
import { dashboardEngineApi } from '../../core/api/dashboardEngineApi'
import { toast } from 'sonner'
import TourButton from '../TourButton'

// ─── New Dashboard Modal ──────────────────────────────────────────────────────

function NewDashboardModal({ onClose, onCreate }) {
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)

  const handleCreate = async () => {
    if (!name.trim()) return
    setCreating(true)
    try {
      await onCreate(name.trim())
    } finally {
      setCreating(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
        style={{ border: '1px solid rgba(236,72,153,0.15)' }}>
        {/* Header */}
        <div className="px-6 py-4 flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #ec4899 0%, #be185d 100%)' }}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(255,255,255,0.2)' }}>
              <PanelTop className="h-4 w-4 text-white" />
            </div>
            <div>
              <p className="text-white font-bold text-sm">New Dashboard</p>
              <p className="text-white/70 text-xs">Create a new dashboard canvas</p>
            </div>
          </div>
          <button onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
            style={{ background: 'rgba(255,255,255,0.15)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.25)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}>
            <X className="h-4 w-4 text-white" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
              Dashboard Name
            </label>
            <input
              autoFocus
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') handleCreate()
                if (e.key === 'Escape') onClose()
              }}
              placeholder="e.g. Budget Overview, Monthly KPIs…"
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none transition-all"
              style={{ color: '#1e293b' }}
              onFocus={e => { e.currentTarget.style.borderColor = '#ec4899'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(236,72,153,0.12)' }}
              onBlur={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.boxShadow = 'none' }}
            />
          </div>
          <p className="text-xs text-slate-400">
            You'll be taken to the builder immediately to add widgets.
          </p>
        </div>

        {/* Footer */}
        <div className="px-6 pb-5 flex items-center justify-end gap-2">
          <button onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">
            Cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={!name.trim() || creating}
            className="flex items-center gap-2 px-5 py-2 text-sm font-bold text-white rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ background: 'linear-gradient(135deg, #ec4899, #be185d)', boxShadow: '0 4px 12px rgba(236,72,153,0.35)' }}
            onMouseEnter={e => !e.currentTarget.disabled && (e.currentTarget.style.transform = 'translateY(-1px)')}
            onMouseLeave={e => e.currentTarget.style.transform = ''}>
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {creating ? 'Creating…' : 'Create & Open'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

function DeleteConfirmModal({ dashboard, onClose, onConfirm, deleting }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="px-5 py-4 flex items-center gap-3"
          style={{ background: 'linear-gradient(135deg, #ef4444, #b91c1c)' }}>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.2)' }}>
            <Trash2 className="h-4 w-4 text-white" />
          </div>
          <p className="text-white font-bold text-sm">Delete Dashboard</p>
        </div>
        <div className="p-5">
          <p className="text-sm text-slate-700 mb-1">
            Delete <span className="font-semibold">"{dashboard.name}"</span>?
          </p>
          <p className="text-xs text-slate-400">All widgets in this dashboard will be permanently removed.</p>
        </div>
        <div className="px-5 pb-5 flex gap-2 justify-end">
          <button onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={deleting}
            className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white rounded-xl transition-colors disabled:opacity-60"
            style={{ background: '#ef4444' }}>
            {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Roles Modal (assign which roles see this dashboard) ──────────────────────

function RolesModal({ dashboard, roles, onClose, onSave, saving }) {
  const [selected, setSelected] = useState<any>(() => new Set(dashboard.role_codes || []))
  const toggle = (code) =>
    setSelected(prev => {
      const next = new Set(prev)
      next.has(code) ? next.delete(code) : next.add(code)
      return next
    })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #6366f1 0%, #4338ca 100%)' }}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.2)' }}>
              <Users className="h-4 w-4 text-white" />
            </div>
            <div>
              <p className="text-white font-bold text-sm">Assign Roles</p>
              <p className="text-white/70 text-xs truncate max-w-[240px]">{dashboard.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.15)' }}>
            <X className="h-4 w-4 text-white" />
          </button>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 mb-3">
            Pick the roles that should see this dashboard. <strong>Select none</strong> to make it the
            global default (shown to everyone without a role-specific dashboard).
          </p>
          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
            {roles.length === 0 && <p className="text-sm text-slate-400 py-4 text-center">No roles found</p>}
            {roles.map(r => {
              const on = selected.has(r.role_code)
              return (
                <button key={r.role_code} type="button" onClick={() => toggle(r.role_code)}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl border text-left transition-all"
                  style={on
                    ? { background: '#eef2ff', borderColor: '#c7d2fe' }
                    : { background: '#fff', borderColor: '#e2e8f0' }}>
                  <span className="w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0"
                    style={on ? { background: '#6366f1' } : { background: '#f1f5f9', border: '1px solid #e2e8f0' }}>
                    {on && <Check className="h-3 w-3 text-white" />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-slate-700 truncate">{r.role_name}</span>
                    <span className="block text-[10px] font-mono text-slate-400 truncate">{r.role_code}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="px-5 pb-5 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-400">
            {selected.size === 0 ? 'Global (all users)' : `${selected.size} role${selected.size !== 1 ? 's' : ''}`}
          </span>
          <div className="flex gap-2">
            <button onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl">
              Cancel
            </button>
            <button onClick={() => onSave([...selected])} disabled={saving}
              className="flex items-center gap-2 px-5 py-2 text-sm font-bold text-white rounded-xl disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg, #6366f1, #4338ca)' }}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Save Roles
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Dashboard Card ───────────────────────────────────────────────────────────

function DashboardCard({ dashboard, onBuild, onDelete, onToggle, onRoles }) {
  const [hovered, setHovered] = useState(false)

  return (
    <div
      className="rounded-2xl transition-all duration-200"
      style={{
        background: '#fff',
        border: hovered ? '1px solid rgba(236,72,153,0.3)' : '1px solid #e8eaf0',
        boxShadow: hovered
          ? '0 8px 32px rgba(236,72,153,0.12), 0 2px 8px rgba(0,0,0,0.06)'
          : '0 1px 4px rgba(0,0,0,0.04)',
        transform: hovered ? 'translateY(-2px)' : 'translateY(0)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="p-5">
        {/* Icon + status row */}
        <div className="flex items-start justify-between mb-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: 'linear-gradient(135deg, rgba(236,72,153,0.12), rgba(190,24,93,0.08))' }}>
            <PanelTop className="h-5 w-5" style={{ color: '#ec4899' }} />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {dashboard.is_default && (
              <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>
                <Star className="h-2.5 w-2.5 fill-current" />
                Default
              </span>
            )}
            <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full"
              style={dashboard.is_active
                ? { background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0' }
                : { background: '#f1f5f9', color: '#94a3b8', border: '1px solid #e2e8f0' }}>
              <span className="w-1.5 h-1.5 rounded-full"
                style={{ background: dashboard.is_active ? '#22c55e' : '#cbd5e1' }} />
              {dashboard.is_active ? 'Active' : 'Inactive'}
            </span>
          </div>
        </div>

        {/* Name */}
        <p className="font-bold text-slate-900 leading-tight mb-1" style={{ fontSize: '15px' }}>
          {dashboard.name}
        </p>
        {dashboard.description ? (
          <p className="text-xs text-slate-400 leading-relaxed">{dashboard.description}</p>
        ) : (
          <p className="text-xs text-slate-300 italic">No description</p>
        )}

        {/* Role visibility */}
        <div className="flex items-center gap-1.5 mt-3 flex-wrap">
          {(dashboard.role_codes && dashboard.role_codes.length > 0) ? (
            dashboard.role_codes.map(rc => (
              <span key={rc} className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                style={{ background: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe' }}>
                <Users className="h-2.5 w-2.5" />
                {rc.replace(/^role_/, '')}
              </span>
            ))
          ) : (
            <span className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full"
              style={{ background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0' }}>
              <Globe className="h-2.5 w-2.5" />
              Global — all users
            </span>
          )}
        </div>

        {/* Toggle row */}
        <div className="flex items-center gap-2 mt-4 pt-3 flex-wrap"
          style={{ borderTop: '1px solid #f1f5f9' }}>
          <button
            onClick={() => onToggle(dashboard.id, { is_default: !dashboard.is_default })}
            className="flex items-center gap-1.5 text-[11px] font-semibold transition-all px-2.5 py-1.5 rounded-lg"
            style={dashboard.is_default
              ? { background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }
              : { background: '#f8fafc', color: '#94a3b8', border: '1px solid #e2e8f0' }}>
            <Star className={`h-3 w-3 ${dashboard.is_default ? 'fill-current' : ''}`} />
            {dashboard.is_default ? 'Default' : 'Set Default'}
          </button>
          <button
            onClick={() => onToggle(dashboard.id, { is_active: !dashboard.is_active })}
            className="flex items-center gap-1.5 text-[11px] font-semibold transition-all px-2.5 py-1.5 rounded-lg"
            style={dashboard.is_active
              ? { background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0' }
              : { background: '#f8fafc', color: '#94a3b8', border: '1px solid #e2e8f0' }}>
            {dashboard.is_active ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            {dashboard.is_active ? 'Active' : 'Inactive'}
          </button>
          <button
            onClick={() => onRoles(dashboard)}
            className="flex items-center gap-1.5 text-[11px] font-semibold transition-all px-2.5 py-1.5 rounded-lg"
            style={{ background: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe' }}>
            <Users className="h-3 w-3" />
            Roles
          </button>
        </div>
      </div>

      {/* Card footer */}
      <div className="px-5 pb-4 flex items-center gap-2">
        <button
          onClick={() => onBuild(dashboard.id)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded-xl text-white transition-all"
          style={{ background: 'linear-gradient(135deg, #ec4899, #be185d)', boxShadow: '0 2px 8px rgba(236,72,153,0.3)' }}
          onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
          onMouseLeave={e => e.currentTarget.style.transform = ''}>
          <Edit2 className="h-3.5 w-3.5" />
          Open Builder
        </button>
        <button
          onClick={() => onDelete(dashboard)}
          className="p-2 rounded-xl transition-all"
          style={{ color: '#fca5a5', background: '#fff5f5', border: '1px solid #fee2e2' }}
          onMouseEnter={e => { e.currentTarget.style.background = '#fee2e2'; e.currentTarget.style.color = '#ef4444' }}
          onMouseLeave={e => { e.currentTarget.style.background = '#fff5f5'; e.currentTarget.style.color = '#fca5a5' }}>
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

// ─── Main DashboardList ───────────────────────────────────────────────────────

export default function DashboardList() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [showCreate, setShowCreate] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<any>(null)
  const [deleting, setDeleting] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [rolesTarget, setRolesTarget] = useState<any>(null)
  const [savingRoles, setSavingRoles] = useState(false)

  const { data: dashboards = [], isLoading } = useQuery({
    queryKey: ['admin-dashboards'],
    queryFn:  dashboardEngineApi.list,
  })

  const { data: roles = [] } = useQuery({
    queryKey: ['dashboard-assignable-roles'],
    queryFn:  dashboardEngineApi.listRoles,
    staleTime: 120_000,
  })

  const createMut = useMutation({
    mutationFn: dashboardEngineApi.create,
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['admin-dashboards'] })
      toast.success('Dashboard created')
      navigate(`/admin/dashboards/${d.id}`)
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to create dashboard'),
  })

  const deleteMut = useMutation({
    mutationFn: dashboardEngineApi.remove,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-dashboards'] })
      toast.success('Dashboard deleted')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to delete'),
  })

  const toggleMut = useMutation({
    mutationFn: ({ id, patch }: any) => dashboardEngineApi.update(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-dashboards'] }),
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Update failed'),
  })

  const handleCreate = (name) => {
    createMut.mutate({ name, is_default: true, is_active: true })
  }

  const handleSaveRoles = async (codes) => {
    if (!rolesTarget) return
    setSavingRoles(true)
    try {
      await dashboardEngineApi.update(rolesTarget.id, { role_codes: codes })
      qc.invalidateQueries({ queryKey: ['admin-dashboards'] })
      toast.success('Role visibility updated')
      setRolesTarget(null)
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Failed to update roles')
    } finally {
      setSavingRoles(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteMut.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  const filtered = useMemo<any>(() => {
    let list = dashboards
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(d =>
        d.name.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
      )
    }
    if (filter === 'active')   list = list.filter(d => d.is_active)
    if (filter === 'inactive') list = list.filter(d => !d.is_active)
    return list
  }, [dashboards, search, filter])

  const activeCount  = dashboards.filter(d => d.is_active).length
  const defaultCount = dashboards.filter(d => d.is_default).length

  return (
    <div className="min-h-full" style={{ background: '#f8f9fc' }}>
      <div className="p-6 space-y-5">

        {/* ── Page header ── */}
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{
                background: 'linear-gradient(135deg, #ec4899 0%, #be185d 100%)',
                boxShadow: '0 6px 20px rgba(236,72,153,0.4)',
              }}>
              <PanelTop className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Dashboard Engine</h1>
              <p className="text-sm text-slate-400 mt-0.5">
                {dashboards.length} dashboard{dashboards.length !== 1 ? 's' : ''}
                {' '}&nbsp;·&nbsp; {activeCount} active
                {' '}&nbsp;·&nbsp; {defaultCount} default
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TourButton pageKey="dashboards" />
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white rounded-xl transition-all"
              style={{
                background: 'linear-gradient(135deg, #ec4899, #be185d)',
                boxShadow: '0 4px 14px rgba(236,72,153,0.4)',
              }}
              onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
              onMouseLeave={e => e.currentTarget.style.transform = ''}>
              <Plus className="h-4 w-4" />
              New Dashboard
            </button>
          </div>
        </div>

        {/* ── Search + filter bar ── */}
        {dashboards.length > 0 && (
          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative flex-1 min-w-48 max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search dashboards…"
                className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-xl outline-none transition-all bg-white"
                onFocus={e => { e.currentTarget.style.borderColor = '#ec4899'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(236,72,153,0.1)' }}
                onBlur={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.boxShadow = 'none' }}
              />
              {search && (
                <button onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {['all', 'active', 'inactive'].map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl capitalize transition-all"
                style={filter === f
                  ? { background: 'rgba(236,72,153,0.1)', color: '#ec4899', border: '1px solid rgba(236,72,153,0.25)' }
                  : { background: '#f1f5f9', color: '#64748b', border: '1px solid transparent' }}>
                {f}
              </button>
            ))}
          </div>
        )}

        {/* ── Content ── */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin" style={{ color: '#ec4899' }} />
          </div>
        ) : dashboards.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-20 h-20 rounded-3xl flex items-center justify-center mb-5"
              style={{ background: 'linear-gradient(135deg, rgba(236,72,153,0.1), rgba(190,24,93,0.05))' }}>
              <PanelTop className="h-10 w-10" style={{ color: 'rgba(236,72,153,0.3)' }} />
            </div>
            <p className="text-base font-semibold text-slate-600 mb-1">No dashboards yet</p>
            <p className="text-sm text-slate-400 mb-6">Create your first dashboard and add widgets to it</p>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white rounded-xl"
              style={{ background: 'linear-gradient(135deg, #ec4899, #be185d)', boxShadow: '0 4px 14px rgba(236,72,153,0.4)' }}>
              <Sparkles className="h-4 w-4" />
              Create First Dashboard
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm font-medium text-slate-500 mb-1">No dashboards match "{search}"</p>
            <button onClick={() => { setSearch(''); setFilter('all') }}
              className="text-xs text-slate-400 hover:text-slate-600 underline mt-1">
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map(d => (
              <DashboardCard
                key={d.id}
                dashboard={d}
                onBuild={id => navigate(`/admin/dashboards/${id}`)}
                onDelete={setDeleteTarget}
                onToggle={(id, patch) => toggleMut.mutate({ id, patch })}
                onRoles={setRolesTarget}
              />
            ))}
          </div>
        )}

        {/* ── Legend ── */}
        {dashboards.length > 0 && (
          <div className="flex items-center gap-5 text-xs text-slate-400 pt-1 flex-wrap">
            <span className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" style={{ color: '#6366f1' }} />
              Roles = users with a matching role see this dashboard
            </span>
            <span className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-green-500" />
              No roles = global default (everyone else)
            </span>
            <span className="flex items-center gap-1.5">
              <Star className="h-3.5 w-3.5 text-amber-400 fill-current" />
              Default = wins when a user matches several
            </span>
          </div>
        )}
      </div>

      {/* ── Modals ── */}
      {showCreate && (
        <NewDashboardModal
          onClose={() => setShowCreate(false)}
          onCreate={handleCreate}
        />
      )}
      {deleteTarget && (
        <DeleteConfirmModal
          dashboard={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
          deleting={deleting}
        />
      )}
      {rolesTarget && (
        <RolesModal
          dashboard={rolesTarget}
          roles={roles}
          onClose={() => setRolesTarget(null)}
          onSave={handleSaveRoles}
          saving={savingRoles}
        />
      )}
    </div>
  )
}
