import React, { useState, useCallback, createContext, useContext, useEffect, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Plus, Edit2, Trash2, X, Loader2, CheckCircle, XCircle,
  Search, Save, Users, Shield, Eye, EyeOff,
  Key, ChevronRight, GitBranch, Building2, Check,
} from 'lucide-react'
import client from '../core/api/client'
import { useAuth } from '../core/auth/AuthContext'
import { adminApi } from '../core/api/adminApi'


// ─── Toast ───────────────────────────────────────────────────────────────────

const ToastCtx = createContext<any>(null)

function ToastProvider({ children }) {
  const [toasts, setToasts] = useState<any[]>([])
  const show = useCallback((msg, type = 'success') => {
    const id = Date.now() + Math.random()
    setToasts(p => [...p, { id, msg, type }])
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 4000)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border pointer-events-auto
            ${t.type === 'success' ? 'bg-green-50 border-green-200' : t.type === 'error' ? 'bg-red-50 border-red-200' : 'bg-blue-50 border-blue-200'}`}>
            {t.type === 'success' && <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />}
            {t.type === 'error'   && <XCircle     className="h-4 w-4 text-red-600   flex-shrink-0" />}
            <p className={`text-sm font-medium ${t.type === 'success' ? 'text-green-800' : t.type === 'error' ? 'text-red-800' : 'text-blue-800'}`}>{t.msg}</p>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
const useToast: any = () => useContext(ToastCtx)

// ─── API ──────────────────────────────────────────────────────────────────────

const api = {
  users:            () => client.get('/portal/users').then(r => r.data),
  createUser:       p  => client.post('/portal/users', p).then(r => r.data),
  updateUser:       (id, p) => client.put(`/portal/users/${id}`, p).then(r => r.data),
  deleteUser:       id => client.delete(`/portal/users/${id}`),
  workflowRoles:    () => client.get('/portal/users/workflow-roles').then(r => r.data),
  assignSystemRole: (uid, rid) => client.post(`/portal/users/${uid}/system-roles/${rid}`).then(r => r.data),
  removeSystemRole: (uid, rid) => client.delete(`/portal/users/${uid}/system-roles/${rid}`),
}

// ─── Role badge helper ────────────────────────────────────────────────────────

function getRoleMeta(roleCode = '') {
  const c = roleCode.toUpperCase()
  if (c.includes('ADMIN'))                      return { color: '#e11d48', label: 'Admin' }
  if (c.includes('APPROVER') || c.includes('APPROVE')) return { color: '#059669', label: 'Approver' }
  if (c.includes('REVIEW'))                     return { color: '#059669', label: 'Reviewer' }
  if (c.includes('AUDIT'))                      return { color: '#d97706', label: 'Auditor' }
  if (c.includes('CHECK'))                      return { color: '#2563eb', label: 'Checker' }
  if (c.includes('MAKER') || c.includes('MAKER2')) return { color: '#7c3aed', label: 'Maker' }
  if (c.includes('DATA') || c.includes('ENTRY') || c.includes('CLERK')) return { color: '#6366f1', label: 'Maker' }
  if (c.includes('VIEW') || c.includes('READ')) return { color: '#64748b', label: 'View Only' }
  if (c.includes('MANAGER') || c.includes('OFFICER')) return { color: '#0891b2', label: 'Manager' }
  return { color: '#8b5cf6', label: roleCode.split('_')[0] || 'Role' }
}

function RoleBadge({ roleCode, size = 'sm' }) {
  const { color, label } = getRoleMeta(roleCode)
  const px = size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-xs'
  return (
    <span className={`inline-flex font-bold rounded-md whitespace-nowrap ${px}`}
      style={{ background: `${color}18`, color, border: `1px solid ${color}30` }}>
      {label}
    </span>
  )
}

// ─── Toggle switch ────────────────────────────────────────────────────────────

function Toggle({ checked, onChange, disabled }: any) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={e => { e.stopPropagation(); onChange(!checked) }}
      className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-150 focus:outline-none ${
        checked ? 'bg-indigo-600' : 'bg-slate-200'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
      <span className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${
        checked ? 'translate-x-4' : 'translate-x-0'
      }`} />
    </button>
  )
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

function Field({ label, children, required, hint, disabled }: any) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-slate-600">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
        {hint && <span className="ml-1 text-slate-400 font-normal">({hint})</span>}
      </label>
      {children}
    </div>
  )
}

function ConfirmDelete({ name, onConfirm, onClose, loading }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
          <Trash2 className="h-5 w-5 text-red-500" />
        </div>
        <h3 className="text-base font-bold text-slate-800 text-center mb-1">Delete</h3>
        <p className="text-sm text-slate-500 text-center mb-5">Remove <strong>{name}</strong>? This cannot be undone.</p>
        <div className="flex gap-3">
          <button onClick={onClose} className="btn-ghost flex-1">Cancel</button>
          <button onClick={onConfirm} disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 h-9 rounded-lg text-sm font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-60">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />} Delete
          </button>
        </div>
      </div>
    </div>
  )
}

function initials(name = '') {
  return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?'
}

// ─── Left panel: Role list ─────────────────────────────────────────────────────

function RoleListPanel({ roles, selectedId, onSelect, onToggleActive, onAdd, isLoading }) {
  const [search, setSearch] = useState('')
  const filtered = roles.filter(r =>
    [r.role_name, r.role_code].join(' ').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="w-72 flex flex-col border-r border-slate-200 bg-white flex-shrink-0 overflow-hidden">
      {/* Panel header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 flex-shrink-0">
        <span className="text-sm font-bold text-slate-800">Roles</span>
        <button onClick={onAdd}
          className="w-7 h-7 rounded-lg bg-indigo-50 hover:bg-indigo-100 flex items-center justify-center transition-colors">
          <Plus className="h-4 w-4 text-indigo-600" />
        </button>
      </div>

      {/* Search */}
      <div className="px-3 py-2.5 border-b border-slate-100 flex-shrink-0">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search roles..."
            className="w-full pl-8 pr-3 h-8 text-sm bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
        </div>
      </div>

      {/* Role list */}
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex justify-center items-center h-20"><Loader2 className="h-5 w-5 text-indigo-400 animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <p className="text-center text-slate-400 text-xs py-8">No roles found</p>
        ) : filtered.map(r => {
          const isSelected = r.id === selectedId
          return (
            <div key={r.id} onClick={() => onSelect(r)}
              className={`flex items-center gap-2.5 px-4 py-3 border-b border-slate-100 cursor-pointer transition-colors
                ${isSelected ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
              <RoleBadge roleCode={r.role_code} />
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium truncate ${isSelected ? 'text-indigo-800' : 'text-slate-800'}`}>{r.role_name}</p>
                <p className="text-[11px] text-slate-400 truncate">{r.role_code}</p>
              </div>
              <Toggle checked={r.is_active} onChange={v => onToggleActive(r, v)} />
              {isSelected && <ChevronRight className="h-4 w-4 text-indigo-500 flex-shrink-0" />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Left panel: System Role list (read-only, platform-defined) ────────────────

function SystemRoleListPanel({ roles, selectedId, onSelect, isLoading }) {
  const [search, setSearch] = useState('')
  const filtered = roles.filter(r =>
    [r.role_name, r.role_code, r.role_category || ''].join(' ').toLowerCase().includes(search.toLowerCase())
  )

  const CATEGORY_ORDER = ['MAKER', 'CHECKER', 'APPROVER', 'AUDITOR', 'VIEW_ONLY']
  const sorted = [...filtered].sort((a, b) => {
    const ai = CATEGORY_ORDER.indexOf(a.role_category) ?? 99
    const bi = CATEGORY_ORDER.indexOf(b.role_category) ?? 99
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
  })

  return (
    <div className="w-72 flex flex-col border-r border-slate-200 bg-white flex-shrink-0 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 flex-shrink-0">
        <span className="text-sm font-bold text-slate-800">Workflow Roles</span>
        <span className="text-[10px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full font-medium">Platform</span>
      </div>
      <div className="px-3 py-2.5 border-b border-slate-100 flex-shrink-0">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search roles..."
            className="w-full pl-8 pr-3 h-8 text-sm bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex justify-center items-center h-20"><Loader2 className="h-5 w-5 text-indigo-400 animate-spin" /></div>
        ) : sorted.length === 0 ? (
          <p className="text-center text-slate-400 text-xs py-8">No roles found</p>
        ) : sorted.map(r => {
          const isSelected = r.id === selectedId
          const { color } = getRoleMeta(r.role_code)
          return (
            <div key={r.id} onClick={() => onSelect(r)}
              className={`flex items-center gap-2.5 px-4 py-3 border-b border-slate-100 cursor-pointer transition-colors
                ${isSelected ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
              <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{ background: `${color}18` }}>
                <Shield className="h-3.5 w-3.5" style={{ color }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium truncate ${isSelected ? 'text-indigo-800' : 'text-slate-800'}`}>{r.role_name}</p>
                <p className="text-[11px] text-slate-400 truncate font-mono">{r.role_code}</p>
              </div>
              {isSelected && <ChevronRight className="h-4 w-4 text-indigo-500 flex-shrink-0" />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Right panel: System Role → User assignment ────────────────────────────────

function SystemRoleUsersPanel({ role }) {
  const toast = useToast()
  const qc    = useQueryClient()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')

  const { data: users = [], isLoading } = useQuery({ queryKey: ['portal-users'], queryFn: api.users })

  const assignedIds = useMemo<any>(() => {
    if (!role) return new Set()
    return new Set(users.filter(u => (u.system_roles || []).some(sr => sr.id === role.id)).map(u => u.id))
  }, [users, role?.id])

  const assignMut = useMutation({
    mutationFn: ({ uid, rid, assign }: any) =>
      assign ? api.assignSystemRole(uid, rid) : api.removeSystemRole(uid, rid),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-users'] }),
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed', 'error'),
  })

  const toggle = (user) => {
    const assign = !assignedIds.has(user.id)
    assignMut.mutate({ uid: user.id, rid: role.id, assign })
  }

  const bulkAssign = async (targetUsers, assign) => {
    for (const u of targetUsers) {
      if (assign && !assignedIds.has(u.id)) await api.assignSystemRole(u.id, role.id)
      if (!assign && assignedIds.has(u.id)) await api.removeSystemRole(u.id, role.id)
    }
    qc.invalidateQueries({ queryKey: ['portal-users'] })
    toast(assign ? 'All assigned' : 'All removed', 'success')
  }

  const filtered = users.filter(u => {
    const matchSearch = [u.full_name, u.login_id].join(' ').toLowerCase().includes(search.toLowerCase())
    if (filter === 'none') return matchSearch && !assignedIds.has(u.id)
    return matchSearch
  })

  if (!role) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 text-center p-8">
        <Shield className="h-12 w-12 text-slate-200 mb-3" />
        <p className="text-slate-400 text-sm font-medium">Select a workflow role from the left panel</p>
        <p className="text-slate-300 text-xs mt-1">to assign portal users to it</p>
      </div>
    )
  }

  const { color } = getRoleMeta(role.role_code)

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 bg-white flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: `${color}18` }}>
            <Shield className="h-4.5 w-4.5" style={{ color }} />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{role.role_name}</h2>
            <p className="text-xs text-slate-400">
              {assignedIds.size} of {users.length} portal users can act as <strong>{role.role_category || role.role_code}</strong>
            </p>
          </div>
        </div>
        <span className="text-[10px] text-slate-400 bg-slate-100 px-2 py-1 rounded-full font-medium font-mono">{role.role_code}</span>
      </div>

      <div className="px-4 py-3 border-b border-slate-100 bg-white flex items-center gap-3 flex-shrink-0">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter users..."
            className="w-full pl-8 pr-3 h-8 text-sm bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
        </div>
        <div className="flex items-center gap-0 ml-auto border border-slate-200 rounded-lg overflow-hidden text-xs font-medium">
          {['all', 'none'].map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-3 h-8 capitalize transition-colors ${filter === f ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>
              {f === 'all' ? 'All' : 'Unassigned'}
            </button>
          ))}
        </div>
        <button onClick={() => bulkAssign(filtered, true)}
          className="px-3 h-8 text-xs font-medium text-indigo-600 hover:text-indigo-800 transition-colors">Select All</button>
        <span className="text-slate-300">|</span>
        <button onClick={() => bulkAssign(filtered, false)}
          className="px-3 h-8 text-xs font-medium text-slate-500 hover:text-slate-700 transition-colors">None</button>
      </div>

      <div className="flex-1 overflow-y-auto bg-white">
        {isLoading ? (
          <div className="flex justify-center items-center h-32"><Loader2 className="h-6 w-6 text-indigo-400 animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <p className="text-center text-slate-400 text-sm py-12">No users found</p>
        ) : filtered.map(u => {
          const assigned = assignedIds.has(u.id)
          return (
            <label key={u.id}
              className="flex items-center gap-4 px-6 py-3.5 border-b border-slate-100 hover:bg-slate-50 cursor-pointer transition-colors">
              <input type="checkbox" checked={assigned} onChange={() => toggle(u)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer" />
              <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 text-white text-xs font-bold"
                style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                {initials(u.full_name)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800">{u.full_name}</p>
                <p className="text-xs text-slate-400">{u.login_id}</p>
              </div>
              {u.system_roles?.length > 0 && (
                <div className="flex gap-1">
                  {u.system_roles.map(sr => (
                    <span key={sr.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700 border border-violet-200">
                      <Shield className="h-2.5 w-2.5" />{sr.role_name}
                    </span>
                  ))}
                </div>
              )}
              {assigned && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 text-violet-600 border border-violet-100">
                  Assigned
                </span>
              )}
            </label>
          )
        })}
      </div>
    </div>
  )
}

// ─── Portal User Modal ────────────────────────────────────────────────────────

function PortalUserModal({ existing, branches, onClose }) {
  const toast  = useToast()
  const qc     = useQueryClient()
  const isEdit = !!existing

  const [form, setForm] = useState({
    login_id:  existing?.login_id  ?? '',
    full_name: existing?.full_name ?? '',
    email:     existing?.email     ?? '',
    mobile:    existing?.mobile    ?? '',
    password:  '',
    branch_id: existing?.branch_id ? String(existing.branch_id) : '',
    is_active: existing?.is_active ?? true,
  })
  // system role IDs currently assigned
  const [selectedSysRoles, setSelectedSysRoles] = useState(
    new Set((existing?.system_roles ?? []).map(r => r.id))
  )

  const { data: workflowRoles = [] } = useQuery({
    queryKey: ['portal-workflow-roles'],
    queryFn: api.workflowRoles,
  })

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const toggleSysRole = (roleId) =>
    setSelectedSysRoles(prev => {
      const next = new Set(prev)
      next.has(roleId) ? next.delete(roleId) : next.add(roleId)
      return next
    })

  const save = useMutation({
    mutationFn: async () => {
      const branchId = form.branch_id ? Number(form.branch_id) : null
      const payload = {
        login_id:     form.login_id,
        full_name:    form.full_name,
        email:        form.email     || null,
        mobile:       form.mobile    || null,
        branch_id:    branchId,
        clear_branch: !branchId,
        is_active:    form.is_active,
        ...(form.password ? { password: form.password } : {}),
      }

      let userId = existing?.id
      if (isEdit) {
        await api.updateUser(userId, payload)
      } else {
        if (!form.password) throw new Error('Password is required')
        const created = await api.createUser(payload)
        userId = created.id
      }

      // Sync system/workflow roles
      const currentSysIds = new Set((existing?.system_roles ?? []).map(r => r.id))
      for (const r of workflowRoles) {
        const want = selectedSysRoles.has(r.id)
        const has  = currentSysIds.has(r.id)
        if (want && !has) await api.assignSystemRole(userId, r.id)
        if (!want && has) await api.removeSystemRole(userId, r.id)
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portal-users'] })
      toast(isEdit ? 'User updated' : 'User created', 'success')
      onClose()
    },
    onError: (e: any) => toast(e.response?.data?.detail || e.message || 'Save failed', 'error'),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <h2 className="text-base font-bold text-slate-800">
            {isEdit ? 'Edit Portal User' : 'New Portal User'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors">
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Login ID" required hint={isEdit ? 'cannot change' : 'unique'}>
              <input value={form.login_id} onChange={e => set('login_id', e.target.value)}
                disabled={isEdit} className="form-input" placeholder="jane.doe" />
            </Field>
            <Field label="Full Name" required>
              <input value={form.full_name} onChange={e => set('full_name', e.target.value)}
                className="form-input" placeholder="Jane Doe" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Email">
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
                className="form-input" placeholder="jane@example.com" />
            </Field>
            <Field label="Mobile">
              <input value={form.mobile} onChange={e => set('mobile', e.target.value)}
                className="form-input" placeholder="9876543210" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label={isEdit ? 'New Password' : 'Password'} required={!isEdit} hint={isEdit ? 'leave blank to keep' : undefined}>
              <input type="password" value={form.password} onChange={e => set('password', e.target.value)}
                className="form-input" placeholder={isEdit ? '(unchanged)' : 'Set password'} />
            </Field>
            <Field label="Branch">
              <select value={form.branch_id} onChange={e => set('branch_id', e.target.value)} className="form-input">
                <option value="">— Any Branch —</option>
                {branches.map(b => (
                  <option key={b.branch_id} value={b.branch_id}>{b.branch_name} ({b.branch_code})</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="flex items-center gap-2">
            <input type="checkbox" id="u-active" checked={form.is_active} onChange={e => set('is_active', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer" />
            <label htmlFor="u-active" className="text-sm text-slate-700 cursor-pointer">Active account</label>
          </div>

          {workflowRoles.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-600 mb-1">Workflow Roles</p>
              <p className="text-xs text-slate-400 mb-2">Assign system roles so this user can participate in workflow stages (Maker, Checker, Approver, etc.)</p>
              <div className="flex flex-wrap gap-2">
                {workflowRoles.map(r => {
                  const { color } = getRoleMeta(r.role_code)
                  const checked = selectedSysRoles.has(r.id)
                  return (
                    <label key={r.id}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors"
                      style={{
                        borderColor: checked ? color : '#e2e8f0',
                        background:  checked ? `${color}10` : '#f8fafc',
                      }}>
                      <input type="checkbox" checked={checked} onChange={() => toggleSysRole(r.id)}
                        className="w-3.5 h-3.5 rounded cursor-pointer" style={{ accentColor: color }} />
                      <span className="text-xs font-semibold" style={{ color: checked ? color : '#64748b' }}>
                        {r.role_name}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={() => save.mutate()} disabled={save.isPending}
            className="btn-primary flex items-center gap-2">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Save className="h-4 w-4" /> {isEdit ? 'Save Changes' : 'Create User'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Users Tab ────────────────────────────────────────────────────────────────

function UsersTab() {
  const toast  = useToast()
  const qc     = useQueryClient()
  const [modal,      setModal]      = useState<any>(null) // null | 'new' | user_object
  const [deleteConf, setDeleteConf] = useState<any>(null)
  const [search,     setSearch]     = useState('')

  const { entityId } = useAuth()
  const { data: users    = [], isLoading: usersLoading } = useQuery({ queryKey: ['portal-users'],    queryFn: api.users })
  const { data: branches = [] }                          = useQuery({
    queryKey: ['entity-branches', entityId],
    queryFn: () => client.get('/branch/', { params: entityId ? { entity_id: entityId } : {} }).then(r => r.data),
  })

  const deleteMut = useMutation({
    mutationFn: id => api.deleteUser(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['portal-users'] }); toast('User deleted', 'success'); setDeleteConf(null) },
    onError: (e: any) => toast(e.response?.data?.detail || 'Delete failed', 'error'),
  })

  const toggleActive = useMutation({
    mutationFn: ({ id, val }: any) => api.updateUser(id, { is_active: val }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-users'] }),
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed', 'error'),
  })

  const filtered = users.filter(u =>
    [u.full_name, u.login_id, u.email || '', u.mobile || ''].join(' ').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <>
      {/* Toolbar */}
      <div className="flex items-center gap-3 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search users..."
            className="w-full pl-8 pr-3 h-9 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-slate-400">{filtered.length} user{filtered.length !== 1 ? 's' : ''}</span>
          <button onClick={() => setModal('new')} className="btn-primary flex items-center gap-2">
            <Plus className="h-4 w-4" /> Add User
          </button>
        </div>
      </div>

      {/* User grid */}
      {usersLoading ? (
        <div className="flex justify-center items-center h-40"><Loader2 className="h-6 w-6 text-indigo-500 animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <Users className="h-10 w-10 text-slate-200 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">{search ? 'No users match your search.' : 'No portal users yet.'}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(u => (
            <div key={u.id}
              className={`bg-white border rounded-xl overflow-hidden hover:shadow-md transition-all ${u.is_active ? 'border-slate-200' : 'border-slate-200 opacity-60'}`}>
              <div className="p-4">
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center text-white text-sm font-bold"
                    style={{ background: u.is_active ? 'linear-gradient(135deg,#6366f1,#8b5cf6)' : '#94a3b8' }}>
                    {initials(u.full_name)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-slate-800 text-sm truncate">{u.full_name}</p>
                    <p className="text-xs text-slate-400 font-mono truncate">{u.login_id}</p>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <button onClick={() => setModal(u)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => setDeleteConf(u)}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Role badges */}
                {u.system_roles?.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {u.system_roles?.map(sr => (
                      <span key={sr.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700 border border-violet-200">
                        <Shield className="h-2.5 w-2.5" />{sr.role_name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-300 italic mb-3">No roles assigned</p>
                )}

                {/* Contact info */}
                {(u.email || u.mobile) && (
                  <div className="space-y-0.5">
                    {u.email  && <p className="text-[11px] text-slate-400 truncate">✉ {u.email}</p>}
                    {u.mobile && <p className="text-[11px] text-slate-400">📱 {u.mobile}</p>}
                  </div>
                )}
              </div>

              <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  u.is_active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'
                }`}>
                  {u.is_active ? 'Active' : 'Inactive'}
                </span>
                <Toggle
                  checked={u.is_active}
                  onChange={val => toggleActive.mutate({ id: u.id, val })}
                  disabled={toggleActive.isPending}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {modal && (
        <PortalUserModal
          existing={modal === 'new' ? null : modal}
          branches={branches}
          onClose={() => setModal(null)}
        />
      )}
      {deleteConf && (
        <ConfirmDelete
          name={deleteConf.full_name}
          loading={deleteMut.isPending}
          onConfirm={() => deleteMut.mutate(deleteConf.id)}
          onClose={() => setDeleteConf(null)}
        />
      )}
    </>
  )
}

// ─── Branches Tab (unchanged) ─────────────────────────────────────────────────

const BRANCH_TYPES = ['BRANCH', 'HO', 'REGIONAL', 'ZONAL']

function BranchModal({ existing, entityId, branches, onClose }) {
  const toast  = useToast()
  const qc     = useQueryClient()
  const isEdit = !!existing
  const needsEntityPick = entityId == null  // super admin has no fixed entity

  const blank = {
    entity_id: entityId ?? '', branch_code: '', branch_name: '', branch_short_name: '',
    branch_type: 'BRANCH', parent_branch_id: '', is_head_office: false,
    phone_no: '', email_id: '', addr_line1: '', city_name: '', state_name: '', pin_code: '', manager_name: '',
  }

  const [form, setForm] = useState(isEdit ? {
    entity_id: existing.entity_id, branch_code: existing.branch_code ?? '',
    branch_name: existing.branch_name ?? '', branch_short_name: existing.branch_short_name ?? '',
    branch_type: existing.branch_type ?? 'BRANCH', parent_branch_id: existing.parent_branch_id ?? '',
    is_head_office: existing.is_head_office ?? false, phone_no: existing.phone_no ?? '',
    email_id: existing.email_id ?? '', addr_line1: existing.addr_line1 ?? '',
    city_name: existing.city_name ?? '', state_name: existing.state_name ?? '',
    pin_code: existing.pin_code ?? '', manager_name: existing.manager_name ?? '',
  } : blank)

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const { data: entities = [] } = useQuery({
    queryKey: ['entities'],
    queryFn: () => client.get('/entity/').then(r => r.data),
    enabled: needsEntityPick,
  })

  const save = useMutation({
    mutationFn: () => {
      // For super admin (entityId == null), entity_id must come from the dropdown.
      // For entity-scope users, omit entity_id — backend fills it from JWT (avoids localStorage vs JWT mismatch).
      if (needsEntityPick && !form.entity_id) throw new Error('Please select an entity')
      const base = { ...form, parent_branch_id: form.parent_branch_id ? Number(form.parent_branch_id) : null }
      if (needsEntityPick) base.entity_id = Number(form.entity_id)
      else delete base.entity_id  // let backend use JWT entity_id
      return isEdit
        ? client.put(`/branch/${existing.branch_id}`, base).then(r => r.data)
        : client.post('/branch/', base).then(r => r.data)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['entity-branches'] }); toast(isEdit ? 'Branch updated' : 'Branch created', 'success'); onClose() },
    onError: (e: any) => toast(e.response?.data?.detail || e.message || 'Save failed', 'error'),
  })

  const others = branches.filter(b => !isEdit || b.branch_id !== existing.branch_id)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <h2 className="text-base font-bold text-slate-800">{isEdit ? 'Edit Branch' : 'New Branch'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"><X className="h-4 w-4 text-slate-500" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {needsEntityPick && (
            <Field label="Entity" required>
              <select value={form.entity_id} onChange={e => set('entity_id', e.target.value)} className="form-input" disabled={isEdit}>
                <option value="">— Select entity —</option>
                {entities.map(en => <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>)}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Branch Code" required hint="UPPERCASE">
              <input value={form.branch_code} onChange={e => set('branch_code', e.target.value.toUpperCase())} disabled={isEdit} className="form-input" placeholder="HO, BR01…" />
            </Field>
            <Field label="Branch Type">
              <select value={form.branch_type} onChange={e => set('branch_type', e.target.value)} className="form-input">
                {BRANCH_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Branch Name" required>
              <input value={form.branch_name} onChange={e => set('branch_name', e.target.value)} className="form-input" placeholder="Head Office" />
            </Field>
            <Field label="Short Name">
              <input value={form.branch_short_name} onChange={e => set('branch_short_name', e.target.value)} className="form-input" placeholder="HO" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Parent Branch">
              <select value={form.parent_branch_id} onChange={e => set('parent_branch_id', e.target.value)} className="form-input">
                <option value="">— None —</option>
                {others.map(b => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
              </select>
            </Field>
            <Field label="Manager Name">
              <input value={form.manager_name} onChange={e => set('manager_name', e.target.value)} className="form-input" placeholder="Manager name" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Phone"><input value={form.phone_no} onChange={e => set('phone_no', e.target.value)} className="form-input" placeholder="Phone" /></Field>
            <Field label="Email"><input type="email" value={form.email_id} onChange={e => set('email_id', e.target.value)} className="form-input" placeholder="branch@example.com" /></Field>
          </div>
          <Field label="Address"><input value={form.addr_line1} onChange={e => set('addr_line1', e.target.value)} className="form-input" placeholder="Street address" /></Field>
          <div className="grid grid-cols-3 gap-4">
            <Field label="City"><input value={form.city_name} onChange={e => set('city_name', e.target.value)} className="form-input" placeholder="City" /></Field>
            <Field label="State"><input value={form.state_name} onChange={e => set('state_name', e.target.value)} className="form-input" placeholder="State" /></Field>
            <Field label="PIN"><input value={form.pin_code} onChange={e => set('pin_code', e.target.value)} className="form-input" placeholder="000000" /></Field>
          </div>
          <div className="flex items-center gap-2">
            <input type="checkbox" id="is-ho" checked={form.is_head_office} onChange={e => set('is_head_office', e.target.checked)} className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer" />
            <label htmlFor="is-ho" className="text-sm text-slate-700 cursor-pointer">This is the Head Office</label>
          </div>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={() => save.mutate()} disabled={save.isPending} className="btn-primary flex items-center gap-2">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Save className="h-4 w-4" /> {isEdit ? 'Save' : 'Create Branch'}
          </button>
        </div>
      </div>
    </div>
  )
}

function BranchesTab() {
  const toast = useToast()
  const qc    = useQueryClient()
  const { entityId } = useAuth()
  const [modal, setModal]           = useState<any>(null)
  const [deleteConf, setDeleteConf] = useState<any>(null)

  const { data: branches = [], isLoading } = useQuery({
    queryKey: ['entity-branches', entityId],
    queryFn: () => client.get('/branch/', { params: entityId ? { entity_id: entityId } : {} }).then(r => r.data),
  })

  const deleteBranch = useMutation({
    mutationFn: id => client.delete(`/branch/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['entity-branches'] }); toast('Branch deleted', 'success'); setDeleteConf(null) },
    onError: (e: any) => toast(e.response?.data?.detail || 'Delete failed', 'error'),
  })

  const TYPE_COLOR = { HO: '#7c3aed', REGIONAL: '#0891b2', ZONAL: '#059669', BRANCH: '#64748b' }

  return (
    <>
      <div className="flex items-center gap-3 mb-5">
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <GitBranch className="h-4 w-4" />
          <span>{branches.length} branch{branches.length !== 1 ? 'es' : ''}</span>
        </div>
        <button onClick={() => setModal('new')} className="btn-primary flex items-center gap-2 ml-auto">
          <Plus className="h-4 w-4" /> Add Branch
        </button>
      </div>
      {isLoading ? (
        <div className="flex justify-center items-center h-40"><Loader2 className="h-6 w-6 text-indigo-500 animate-spin" /></div>
      ) : branches.length === 0 ? (
        <div className="text-center py-16"><Building2 className="h-10 w-10 text-slate-200 mx-auto mb-3" /><p className="text-slate-400 text-sm">No branches yet.</p></div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {branches.map(b => {
            const color = TYPE_COLOR[b.branch_type] || '#64748b'
            const parent = branches.find(p => p.branch_id === b.parent_branch_id)
            return (
              <div key={b.branch_id} className="bg-white border border-slate-200 rounded-xl overflow-hidden hover:shadow-md transition-all" style={{ borderLeftWidth: 3, borderLeftColor: color }}>
                <div className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `${color}18` }}>
                        <GitBranch className="h-4 w-4" style={{ color }} />
                      </div>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full border" style={{ color, borderColor: `${color}44`, background: `${color}10` }}>{b.branch_type}</span>
                    </div>
                    <div className="flex gap-1">
                      <button onClick={() => setModal(b)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"><Edit2 className="h-3.5 w-3.5" /></button>
                      <button onClick={() => setDeleteConf(b)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  <p className="font-semibold text-slate-800 text-sm">{b.branch_name}</p>
                  <p className="font-mono text-xs text-slate-400 mt-0.5">{b.branch_code}</p>
                  {b.is_head_office && <span className="mt-1.5 inline-flex text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">HEAD OFFICE</span>}
                  {parent && <p className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1"><ChevronRight className="h-3 w-3" /> {parent.branch_name}</p>}
                </div>
                {(b.city_name || b.manager_name) && (
                  <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 space-y-0.5">
                    {b.manager_name && <p className="text-xs text-slate-500">👤 {b.manager_name}</p>}
                    {b.city_name    && <p className="text-xs text-slate-400">📍 {b.city_name}{b.state_name ? `, ${b.state_name}` : ''}</p>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {modal && <BranchModal existing={modal === 'new' ? null : modal} entityId={entityId} branches={branches} onClose={() => setModal(null)} />}
      {deleteConf && <ConfirmDelete name={deleteConf.branch_name} loading={deleteBranch.isPending} onConfirm={() => deleteBranch.mutate(deleteConf.branch_id)} onClose={() => setDeleteConf(null)} />}
    </>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'users',    label: 'Users',    icon: Users },
  { key: 'roles',    label: 'Roles',    icon: Shield },
  { key: 'branches', label: 'Branches', icon: GitBranch },
]

export default function EntityAccessControl() {
  const [activeTab,       setActiveTab]       = useState('users')
  const [selectedSysRole, setSelectedSysRole] = useState<any>(null)

  const { data: sysRoles = [], isLoading: sysRolesLoading } = useQuery({
    queryKey: ['portal-workflow-roles'],
    queryFn:  api.workflowRoles,
  })

  return (
    <ToastProvider>
      <style>{`
        .form-input {
          width: 100%; height: 36px; padding: 0 12px; font-size: 13px;
          background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;
          outline: none; color: #0f172a; transition: border-color .15s, box-shadow .15s;
        }
        .form-input:focus { border-color: #6366f1; box-shadow: 0 0 0 3px rgba(99,102,241,0.1); background: #fff; }
        .form-input:disabled { opacity: .5; cursor: not-allowed; }
        select.form-input { cursor: pointer; }
        .btn-primary {
          height: 36px; padding: 0 16px; border-radius: 8px; font-size: 13px; font-weight: 600;
          background: #4f46e5; color: #fff; cursor: pointer; transition: background .15s;
          display: inline-flex; align-items: center; gap: 6px;
        }
        .btn-primary:hover:not(:disabled) { background: #4338ca; }
        .btn-primary:disabled { opacity: .6; cursor: not-allowed; }
        .btn-ghost {
          height: 36px; padding: 0 16px; border-radius: 8px; font-size: 13px; font-weight: 600;
          background: transparent; color: #475569; cursor: pointer; border: 1px solid #e2e8f0;
          transition: background .15s;
        }
        .btn-ghost:hover { background: #f1f5f9; }
      `}</style>

      <div className="h-full flex flex-col" style={{ background: '#f8fafc' }}>
        {/* Top header */}
        <div className="px-6 py-4 bg-white border-b border-slate-200 flex-shrink-0">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: '#ede9fe' }}>
              <Shield className="h-4.5 w-4.5" style={{ color: '#7c3aed' }} />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">Access Control</h1>
              <p className="text-xs text-slate-400">Manage branches, portal users and roles</p>
            </div>
          </div>
          <div className="flex gap-1">
            {TABS.map(t => (
              <button key={t.key} onClick={() => setActiveTab(t.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors
                  ${activeTab === t.key ? 'bg-violet-50 text-violet-700' : 'text-slate-500 hover:bg-slate-100'}`}>
                <t.icon className="h-4 w-4" />
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        {activeTab === 'users' ? (
          <div className="flex-1 overflow-y-auto p-6"><UsersTab /></div>
        ) : activeTab === 'branches' ? (
          <div className="flex-1 overflow-y-auto p-6"><BranchesTab /></div>
        ) : (
          /* Roles tab */
          <div className="flex flex-1 overflow-hidden">
            <SystemRoleListPanel
              roles={sysRoles}
              selectedId={selectedSysRole?.id}
              onSelect={setSelectedSysRole}
              isLoading={sysRolesLoading}
            />
            <div className="flex-1 overflow-hidden flex flex-col">
              <SystemRoleUsersPanel role={selectedSysRole} />
            </div>
          </div>
        )}
      </div>

    </ToastProvider>
  )
}
