import React, { useState, useCallback, createContext, useContext } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Plus, Edit2, Trash2, X, Loader2, CheckCircle, XCircle,
  Search, AlertCircle, Save, Users, Shield, Eye, EyeOff,
  Key, ChevronRight, GitBranch, Building2,
} from 'lucide-react'
import client from '../core/api/client'
import { useAuth } from '../core/auth/AuthContext'

// ─── Toast ───────────────────────────────────────────────────────────────────

const ToastCtx = createContext(null)

function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const show = useCallback((msg, type = 'success') => {
    const id = Date.now() + Math.random()
    setToasts(p => [...p, { id, msg, type }])
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 4000)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border pointer-events-auto
            ${t.type === 'success' ? 'bg-green-50 border-green-200' : t.type === 'error' ? 'bg-red-50 border-red-200' : 'bg-blue-50 border-blue-200'}`}>
            {t.type === 'success' && <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />}
            {t.type === 'error'   && <XCircle     className="h-4 w-4 text-red-600   flex-shrink-0" />}
            {t.type === 'info'    && <AlertCircle className="h-4 w-4 text-blue-600  flex-shrink-0" />}
            <p className={`text-sm font-medium ${t.type === 'success' ? 'text-green-800' : t.type === 'error' ? 'text-red-800' : 'text-blue-800'}`}>{t.msg}</p>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

const useToast = () => useContext(ToastCtx)

// ─── API ──────────────────────────────────────────────────────────────────────

const api = {
  // Portal Users
  portalUsers:        () => client.get('/portal/users').then(r => r.data),
  createPortalUser:   p  => client.post('/portal/users', p).then(r => r.data),
  updatePortalUser:   (id, p) => client.put(`/portal/users/${id}`, p).then(r => r.data),
  deletePortalUser:   id => client.delete(`/portal/users/${id}`),
  assignRole:         (uid, rid) => client.post(`/portal/users/${uid}/roles/${rid}`).then(r => r.data),
  removeRole:         (uid, rid) => client.delete(`/portal/users/${uid}/roles/${rid}`),

  // Portal Roles
  portalRoles:        () => client.get('/portal/roles').then(r => r.data),
  createPortalRole:   p  => client.post('/portal/roles', p).then(r => r.data),
  updatePortalRole:   (id, p) => client.put(`/portal/roles/${id}`, p).then(r => r.data),
  deletePortalRole:   id => client.delete(`/portal/roles/${id}`),
  rolePerms:          id => client.get(`/portal/roles/${id}/permissions`).then(r => r.data),
  setRolePerms:       (id, perms) => client.put(`/portal/roles/${id}/permissions`, perms).then(r => r.data),
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

function Field({ label, children, required, hint }) {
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
        <p className="text-sm text-slate-500 text-center mb-5">
          Remove <strong>{name}</strong>? This cannot be undone.
        </p>
        <div className="flex gap-3">
          <button onClick={onClose} className="btn-ghost flex-1">Cancel</button>
          <button onClick={onConfirm} disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 h-9 rounded-lg text-sm font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-60">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Portal User Modal ────────────────────────────────────────────────────────

function PortalUserModal({ existing, roles, onClose }) {
  const toast  = useToast()
  const qc     = useQueryClient()
  const isEdit = !!existing

  const [form, setForm] = useState({
    login_id:   existing?.login_id   ?? '',
    full_name:  existing?.full_name  ?? '',
    email:      existing?.email      ?? '',
    mobile:     existing?.mobile     ?? '',
    branch_id:  existing?.branch_id  ?? '',
    is_active:  existing?.is_active  ?? true,
    password:   '',
  })
  const [showPwd, setShowPwd] = useState(false)
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const save = useMutation({
    mutationFn: () => {
      const payload = { ...form, branch_id: form.branch_id ? Number(form.branch_id) : null }
      if (!payload.password) delete payload.password
      return isEdit ? api.updatePortalUser(existing.id, payload) : api.createPortalUser(payload)
    },
    onSuccess: () => {
      qc.invalidateQueries(['portal-users'])
      toast(isEdit ? 'User updated' : 'Portal user created', 'success')
      onClose()
    },
    onError: e => toast(e.response?.data?.detail || 'Save failed', 'error'),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-800">{isEdit ? 'Edit Portal User' : 'New Portal User'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"><X className="h-4 w-4 text-slate-500" /></button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Login ID" required disabled={isEdit}>
              <input value={form.login_id} onChange={e => set('login_id', e.target.value)} disabled={isEdit}
                className="form-input" placeholder="e.g. john.doe" />
            </Field>
            <Field label="Full Name" required>
              <input value={form.full_name} onChange={e => set('full_name', e.target.value)}
                className="form-input" placeholder="Full name" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Email">
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
                className="form-input" placeholder="email@example.com" />
            </Field>
            <Field label="Mobile">
              <input value={form.mobile} onChange={e => set('mobile', e.target.value)}
                className="form-input" placeholder="10-digit mobile" />
            </Field>
          </div>
          <Field label="Branch ID" hint="optional">
            <input type="number" value={form.branch_id} onChange={e => set('branch_id', e.target.value)}
              className="form-input" placeholder="Branch ID" />
          </Field>
          <Field label={isEdit ? 'New Password (blank = keep)' : 'Password'} required={!isEdit}>
            <div className="relative">
              <input type={showPwd ? 'text' : 'password'} value={form.password}
                onChange={e => set('password', e.target.value)}
                className="form-input pr-10" placeholder={isEdit ? 'Leave blank to keep' : 'Set password'} />
              <button type="button" onClick={() => setShowPwd(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>
          <div className="flex items-center gap-2">
            <input type="checkbox" id="pu-active" checked={form.is_active}
              onChange={e => set('is_active', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer" />
            <label htmlFor="pu-active" className="text-sm text-slate-700 cursor-pointer">Active</label>
          </div>
        </div>

        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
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

// ─── Assign Roles Modal ───────────────────────────────────────────────────────

function AssignRolesModal({ user, roles, onClose }) {
  const toast = useToast()
  const qc    = useQueryClient()

  const userRoleIds = new Set((user.roles || []).map(r => r.id))
  const [pending, setPending] = useState(new Set(userRoleIds))

  const assign = useMutation({
    mutationFn: async () => {
      const toAdd    = [...pending].filter(id => !userRoleIds.has(id))
      const toRemove = [...userRoleIds].filter(id => !pending.has(id))
      await Promise.all([
        ...toAdd.map(id    => api.assignRole(user.id, id)),
        ...toRemove.map(id => api.removeRole(user.id, id)),
      ])
    },
    onSuccess: () => {
      qc.invalidateQueries(['portal-users'])
      toast('Roles updated', 'success')
      onClose()
    },
    onError: e => toast(e.response?.data?.detail || 'Update failed', 'error'),
  })

  const toggle = id => setPending(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-800">Assign Roles</h2>
            <p className="text-xs text-slate-400 mt-0.5">{user.full_name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"><X className="h-4 w-4 text-slate-500" /></button>
        </div>

        <div className="px-6 py-4 space-y-2 max-h-72 overflow-y-auto">
          {roles.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-4">No roles defined yet. Create roles first.</p>
          ) : roles.map(r => (
            <label key={r.id}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-all
                ${pending.has(r.id) ? 'bg-indigo-50 border-indigo-300' : 'bg-slate-50 border-slate-200 hover:border-slate-300'}`}>
              <input type="checkbox" checked={pending.has(r.id)} onChange={() => toggle(r.id)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer" />
              <div>
                <p className="text-sm font-medium text-slate-800">{r.role_name}</p>
                <p className="text-xs text-slate-400">{r.role_code}</p>
              </div>
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={() => assign.mutate()} disabled={assign.isPending}
            className="btn-primary flex items-center gap-2">
            {assign.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Save className="h-4 w-4" /> Apply
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Portal Users Tab ─────────────────────────────────────────────────────────

function PortalUsersTab() {
  const toast = useToast()
  const qc    = useQueryClient()

  const [search,      setSearch]      = useState('')
  const [userModal,   setUserModal]   = useState(null)
  const [rolesModal,  setRolesModal]  = useState(null)
  const [deleteConf,  setDeleteConf]  = useState(null)

  const { data: users = [], isLoading } = useQuery({ queryKey: ['portal-users'],  queryFn: api.portalUsers })
  const { data: roles = [] }            = useQuery({ queryKey: ['portal-roles'],  queryFn: api.portalRoles })

  const deleteUser = useMutation({
    mutationFn: id => api.deletePortalUser(id),
    onSuccess: () => { qc.invalidateQueries(['portal-users']); toast('User deleted', 'success'); setDeleteConf(null) },
    onError: e => toast(e.response?.data?.detail || 'Delete failed', 'error'),
  })

  const filtered = users.filter(u =>
    [u.full_name, u.login_id, u.email].join(' ').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <>
      <div className="flex items-center gap-3 mb-5">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search portal users…"
            className="w-full pl-9 pr-4 h-9 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
        </div>
        <button onClick={() => setUserModal('new')} className="btn-primary flex items-center gap-2 ml-auto">
          <Plus className="h-4 w-4" /> Add User
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="h-6 w-6 text-indigo-500 animate-spin" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">User</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Branch</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Roles</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={5} className="text-center py-10 text-slate-400 text-sm">No portal users found</td></tr>
              ) : filtered.map(u => (
                <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{u.full_name}</p>
                    <p className="text-xs text-slate-400">{u.login_id}{u.email ? ` · ${u.email}` : ''}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{u.branch_id ?? '—'}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => setRolesModal(u)}
                      className="flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 font-medium transition-colors">
                      <Key className="h-3.5 w-3.5" />
                      {(u.roles || []).length > 0
                        ? (u.roles || []).map(r => r.role_code).join(', ')
                        : 'Assign roles'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 text-xs font-medium ${u.is_active ? 'text-green-700' : 'text-slate-400'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${u.is_active ? 'bg-green-500' : 'bg-slate-300'}`} />
                      {u.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => setUserModal(u)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setDeleteConf(u)}
                        className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {userModal  && <PortalUserModal existing={userModal === 'new' ? null : userModal} roles={roles} onClose={() => setUserModal(null)} />}
      {rolesModal && <AssignRolesModal user={rolesModal} roles={roles} onClose={() => setRolesModal(null)} />}
      {deleteConf && (
        <ConfirmDelete name={deleteConf.full_name} loading={deleteUser.isPending}
          onConfirm={() => deleteUser.mutate(deleteConf.id)} onClose={() => setDeleteConf(null)} />
      )}
    </>
  )
}

// ─── Role Form Modal ──────────────────────────────────────────────────────────

function RoleModal({ existing, onClose }) {
  const toast  = useToast()
  const qc     = useQueryClient()
  const isEdit = !!existing

  const [form, setForm] = useState({
    role_code: existing?.role_code ?? '',
    role_name: existing?.role_name ?? '',
  })
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const save = useMutation({
    mutationFn: () => isEdit ? api.updatePortalRole(existing.id, form) : api.createPortalRole(form),
    onSuccess: () => {
      qc.invalidateQueries(['portal-roles'])
      toast(isEdit ? 'Role updated' : 'Role created', 'success')
      onClose()
    },
    onError: e => toast(e.response?.data?.detail || 'Save failed', 'error'),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-800">{isEdit ? 'Edit Role' : 'New Portal Role'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"><X className="h-4 w-4 text-slate-500" /></button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <Field label="Role Code" required hint="uppercase, e.g. DATA_ENTRY">
            <input value={form.role_code} onChange={e => set('role_code', e.target.value.toUpperCase())} disabled={isEdit}
              className="form-input" placeholder="DATA_ENTRY" />
          </Field>
          <Field label="Role Name" required>
            <input value={form.role_name} onChange={e => set('role_name', e.target.value)}
              className="form-input" placeholder="Data Entry Operator" />
          </Field>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={() => save.mutate()} disabled={save.isPending}
            className="btn-primary flex items-center gap-2">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Save className="h-4 w-4" /> {isEdit ? 'Save' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Role Permissions Modal ───────────────────────────────────────────────────

const PERM_COLS = ['can_view', 'can_create', 'can_edit', 'can_delete', 'can_approve']
const PERM_LABELS = { can_view: 'View', can_create: 'Create', can_edit: 'Edit', can_delete: 'Delete', can_approve: 'Approve' }

function RolePermsModal({ role, onClose }) {
  const toast = useToast()
  const qc    = useQueryClient()

  const { data: perms = [], isLoading } = useQuery({
    queryKey: ['role-perms', role.id],
    queryFn:  () => api.rolePerms(role.id),
  })

  // Local state: map of form_table_code → {can_view, can_create, ...}
  const [local, setLocal] = useState(null)

  // Initialise local from server data once loaded
  React.useEffect(() => {
    if (perms.length > 0 && local === null) {
      const m = {}
      perms.forEach(p => { m[p.form_table_code] = { ...p } })
      setLocal(m)
    }
    if (perms.length === 0 && local === null) setLocal({})
  }, [perms])

  const [newForm, setNewForm] = useState('')

  const addForm = () => {
    const code = newForm.trim().toUpperCase()
    if (!code) return
    setLocal(p => ({ ...p, [code]: { form_table_code: code, can_view: false, can_create: false, can_edit: false, can_delete: false, can_approve: false } }))
    setNewForm('')
  }

  const togglePerm = (code, col) => {
    setLocal(p => ({ ...p, [code]: { ...p[code], [col]: !p[code][col] } }))
  }

  const removeForm = code => {
    setLocal(p => { const n = { ...p }; delete n[code]; return n })
  }

  const save = useMutation({
    mutationFn: () => api.setRolePerms(role.id, Object.values(local || {})),
    onSuccess: () => {
      qc.invalidateQueries(['role-perms', role.id])
      toast('Permissions saved', 'success')
      onClose()
    },
    onError: e => toast(e.response?.data?.detail || 'Save failed', 'error'),
  })

  const rows = Object.values(local || {})

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-800">Form Permissions — {role.role_name}</h2>
            <p className="text-xs text-slate-400 mt-0.5">Set which forms this role can access and what actions are allowed</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"><X className="h-4 w-4 text-slate-500" /></button>
        </div>

        {/* Add form row */}
        <div className="px-6 py-3 border-b border-slate-100 flex-shrink-0 flex items-center gap-3">
          <input value={newForm} onChange={e => setNewForm(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addForm()}
            className="form-input flex-1 max-w-xs"
            placeholder="Form table code (e.g. BG_ALLOCATION)" />
          <button onClick={addForm} className="btn-primary flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> Add Form
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {isLoading || local === null ? (
            <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 text-indigo-400 animate-spin" /></div>
          ) : rows.length === 0 ? (
            <p className="text-center text-slate-400 text-sm py-10">No forms added yet. Enter a form table code above to start.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">Form Table Code</th>
                    {PERM_COLS.map(c => (
                      <th key={c} className="text-center px-3 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">{PERM_LABELS[c]}</th>
                    ))}
                    <th className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => (
                    <tr key={row.form_table_code} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{row.form_table_code}</td>
                      {PERM_COLS.map(col => (
                        <td key={col} className="text-center px-3 py-2.5">
                          <input type="checkbox" checked={!!row[col]} onChange={() => togglePerm(row.form_table_code, col)}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer" />
                        </td>
                      ))}
                      <td className="px-3 py-2.5">
                        <button onClick={() => removeForm(row.form_table_code)}
                          className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-500 transition-colors">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={() => save.mutate()} disabled={save.isPending}
            className="btn-primary flex items-center gap-2">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Save className="h-4 w-4" /> Save Permissions
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Portal Roles Tab ─────────────────────────────────────────────────────────

function PortalRolesTab() {
  const toast = useToast()
  const qc    = useQueryClient()

  const [roleModal,   setRoleModal]   = useState(null)
  const [permsModal,  setPermsModal]  = useState(null)
  const [deleteConf,  setDeleteConf]  = useState(null)

  const { data: roles = [], isLoading } = useQuery({ queryKey: ['portal-roles'], queryFn: api.portalRoles })

  const deleteRole = useMutation({
    mutationFn: id => api.deletePortalRole(id),
    onSuccess: () => { qc.invalidateQueries(['portal-roles']); toast('Role deleted', 'success'); setDeleteConf(null) },
    onError: e => toast(e.response?.data?.detail || 'Delete failed', 'error'),
  })

  return (
    <>
      <div className="flex items-center mb-5">
        <button onClick={() => setRoleModal('new')} className="btn-primary flex items-center gap-2 ml-auto">
          <Plus className="h-4 w-4" /> Add Role
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40"><Loader2 className="h-6 w-6 text-indigo-500 animate-spin" /></div>
      ) : roles.length === 0 ? (
        <div className="text-center py-16">
          <Shield className="h-10 w-10 text-slate-200 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">No roles defined. Create the first role to start assigning permissions.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {roles.map(r => (
            <div key={r.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-slate-300 hover:shadow-md transition-all"
              style={{ borderLeftWidth: 3, borderLeftColor: '#6366f1' }}>
              <div className="p-4">
                <div className="flex items-start justify-between mb-2">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center">
                    <Shield className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setRoleModal(r)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => setDeleteConf(r)}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="font-semibold text-slate-800 text-sm">{r.role_name}</p>
                <p className="font-mono text-xs text-slate-400 mt-0.5">{r.role_code}</p>
              </div>
              <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50">
                <button onClick={() => setPermsModal(r)}
                  className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800 transition-colors">
                  <Key className="h-3.5 w-3.5" />
                  Manage form permissions
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {roleModal   && <RoleModal existing={roleModal === 'new' ? null : roleModal} onClose={() => setRoleModal(null)} />}
      {permsModal  && <RolePermsModal role={permsModal} onClose={() => setPermsModal(null)} />}
      {deleteConf  && (
        <ConfirmDelete name={deleteConf.role_name} loading={deleteRole.isPending}
          onConfirm={() => deleteRole.mutate(deleteConf.id)} onClose={() => setDeleteConf(null)} />
      )}
    </>
  )
}

// ─── Branches Tab ────────────────────────────────────────────────────────────

const BRANCH_TYPES = ['BRANCH', 'HO', 'REGIONAL', 'ZONAL']

function BranchModal({ existing, entityId, branches, onClose }) {
  const toast  = useToast()
  const qc     = useQueryClient()
  const isEdit = !!existing

  const blank = {
    entity_id:         entityId,
    branch_code:       '',
    branch_name:       '',
    branch_short_name: '',
    branch_type:       'BRANCH',
    parent_branch_id:  '',
    is_head_office:    false,
    phone_no:          '',
    email_id:          '',
    addr_line1:        '',
    city_name:         '',
    state_name:        '',
    pin_code:          '',
    manager_name:      '',
  }

  const [form, setForm] = useState(isEdit ? {
    entity_id:         existing.entity_id,
    branch_code:       existing.branch_code       ?? '',
    branch_name:       existing.branch_name       ?? '',
    branch_short_name: existing.branch_short_name ?? '',
    branch_type:       existing.branch_type       ?? 'BRANCH',
    parent_branch_id:  existing.parent_branch_id  ?? '',
    is_head_office:    existing.is_head_office    ?? false,
    phone_no:          existing.phone_no          ?? '',
    email_id:          existing.email_id          ?? '',
    addr_line1:        existing.addr_line1         ?? '',
    city_name:         existing.city_name         ?? '',
    state_name:        existing.state_name        ?? '',
    pin_code:          existing.pin_code          ?? '',
    manager_name:      existing.manager_name      ?? '',
  } : blank)

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        entity_id:        entityId,
        parent_branch_id: form.parent_branch_id ? Number(form.parent_branch_id) : null,
      }
      return isEdit
        ? client.put(`/branch/${existing.branch_id}`, payload).then(r => r.data)
        : client.post('/branch/', payload).then(r => r.data)
    },
    onSuccess: () => {
      qc.invalidateQueries(['entity-branches'])
      toast(isEdit ? 'Branch updated' : 'Branch created', 'success')
      onClose()
    },
    onError: e => toast(e.response?.data?.detail || 'Save failed', 'error'),
  })

  const otherBranches = branches.filter(b => !isEdit || b.branch_id !== existing.branch_id)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <h2 className="text-base font-bold text-slate-800">{isEdit ? 'Edit Branch' : 'New Branch'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"><X className="h-4 w-4 text-slate-500" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Branch Code" required hint="UPPERCASE" disabled={isEdit}>
              <input value={form.branch_code} onChange={e => set('branch_code', e.target.value.toUpperCase())}
                disabled={isEdit} className="form-input" placeholder="HO, BR01…" />
            </Field>
            <Field label="Branch Type">
              <select value={form.branch_type} onChange={e => set('branch_type', e.target.value)} className="form-input">
                {BRANCH_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Branch Name" required>
              <input value={form.branch_name} onChange={e => set('branch_name', e.target.value)}
                className="form-input" placeholder="Head Office" />
            </Field>
            <Field label="Short Name">
              <input value={form.branch_short_name} onChange={e => set('branch_short_name', e.target.value)}
                className="form-input" placeholder="HO" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Parent Branch">
              <select value={form.parent_branch_id} onChange={e => set('parent_branch_id', e.target.value)} className="form-input">
                <option value="">— None —</option>
                {otherBranches.map(b => (
                  <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>
                ))}
              </select>
            </Field>
            <Field label="Manager Name">
              <input value={form.manager_name} onChange={e => set('manager_name', e.target.value)}
                className="form-input" placeholder="Manager name" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Phone">
              <input value={form.phone_no} onChange={e => set('phone_no', e.target.value)}
                className="form-input" placeholder="Phone number" />
            </Field>
            <Field label="Email">
              <input type="email" value={form.email_id} onChange={e => set('email_id', e.target.value)}
                className="form-input" placeholder="branch@example.com" />
            </Field>
          </div>

          <Field label="Address">
            <input value={form.addr_line1} onChange={e => set('addr_line1', e.target.value)}
              className="form-input" placeholder="Street address" />
          </Field>

          <div className="grid grid-cols-3 gap-4">
            <Field label="City">
              <input value={form.city_name} onChange={e => set('city_name', e.target.value)}
                className="form-input" placeholder="City" />
            </Field>
            <Field label="State">
              <input value={form.state_name} onChange={e => set('state_name', e.target.value)}
                className="form-input" placeholder="State" />
            </Field>
            <Field label="PIN Code">
              <input value={form.pin_code} onChange={e => set('pin_code', e.target.value)}
                className="form-input" placeholder="000000" />
            </Field>
          </div>

          <div className="flex items-center gap-2">
            <input type="checkbox" id="is-ho" checked={form.is_head_office}
              onChange={e => set('is_head_office', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer" />
            <label htmlFor="is-ho" className="text-sm text-slate-700 cursor-pointer">This is the Head Office</label>
          </div>
        </div>

        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={() => save.mutate()} disabled={save.isPending}
            className="btn-primary flex items-center gap-2">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Save className="h-4 w-4" /> {isEdit ? 'Save Changes' : 'Create Branch'}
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

  const [modal,      setModal]      = useState(null) // null | 'new' | branch object
  const [deleteConf, setDeleteConf] = useState(null)

  const { data: branches = [], isLoading } = useQuery({
    queryKey: ['entity-branches'],
    queryFn:  () => client.get('/branch/').then(r => r.data),
  })

  const deleteBranch = useMutation({
    mutationFn: id => client.delete(`/branch/${id}`),
    onSuccess: () => { qc.invalidateQueries(['entity-branches']); toast('Branch deleted', 'success'); setDeleteConf(null) },
    onError: e => toast(e.response?.data?.detail || 'Delete failed', 'error'),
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
        <div className="flex items-center justify-center h-40"><Loader2 className="h-6 w-6 text-indigo-500 animate-spin" /></div>
      ) : branches.length === 0 ? (
        <div className="text-center py-16">
          <Building2 className="h-10 w-10 text-slate-200 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">No branches yet. Add the first branch for your entity.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {branches.map(b => {
            const color = TYPE_COLOR[b.branch_type] || '#64748b'
            const parent = branches.find(p => p.branch_id === b.parent_branch_id)
            return (
              <div key={b.branch_id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-slate-300 hover:shadow-md transition-all"
                style={{ borderLeftWidth: 3, borderLeftColor: color }}>
                <div className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ background: `${color}18` }}>
                        <GitBranch className="h-4 w-4" style={{ color }} />
                      </div>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full border"
                        style={{ color, borderColor: `${color}44`, background: `${color}10` }}>
                        {b.branch_type}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setModal(b)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setDeleteConf(b)}
                        className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="font-semibold text-slate-800 text-sm leading-tight">{b.branch_name}</p>
                  <p className="font-mono text-xs text-slate-400 mt-0.5">{b.branch_code}</p>
                  {b.is_head_office && (
                    <span className="mt-1.5 inline-flex text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                      HEAD OFFICE
                    </span>
                  )}
                  {parent && (
                    <p className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1">
                      <ChevronRight className="h-3 w-3" /> {parent.branch_name}
                    </p>
                  )}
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

      {modal && (
        <BranchModal
          existing={modal === 'new' ? null : modal}
          entityId={entityId}
          branches={branches}
          onClose={() => setModal(null)}
        />
      )}
      {deleteConf && (
        <ConfirmDelete
          name={deleteConf.branch_name}
          loading={deleteBranch.isPending}
          onConfirm={() => deleteBranch.mutate(deleteConf.branch_id)}
          onClose={() => setDeleteConf(null)}
        />
      )}
    </>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'users',    label: 'Portal Users',       icon: Users },
  { key: 'roles',    label: 'Roles & Permissions', icon: Shield },
  { key: 'branches', label: 'Branches',            icon: GitBranch },
]

export default function EntityAccessControl() {
  const [activeTab, setActiveTab] = useState('users')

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
          display: inline-flex; align-items: center;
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

      <div className="h-full flex flex-col bg-slate-50">
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-slate-200 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: '#ede9fe' }}>
              <Shield className="h-4.5 w-4.5" style={{ color: '#7c3aed' }} />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">Access Control</h1>
              <p className="text-xs text-slate-400">Manage branches, portal users, roles and form-level permissions for your entity</p>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-4">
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'users'    && <PortalUsersTab />}
          {activeTab === 'roles'    && <PortalRolesTab />}
          {activeTab === 'branches' && <BranchesTab />}
        </div>
      </div>
    </ToastProvider>
  )
}
