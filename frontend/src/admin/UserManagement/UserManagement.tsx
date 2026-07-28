import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { usersApi } from '../../core/api/usersApi'
import { masterCrudApi } from '../../core/api/masterCrudApi'
import client from '../../core/api/client'
import {
  Plus, Edit2, Key, Shield, UserX, UserCheck,
  X, Loader2, CheckCircle, XCircle, Search
} from 'lucide-react'

// ─── Scope badge ──────────────────────────────────────────────────────────────
function ScopeBadge({ scope }) {
  const map = {
    SUPER:  'bg-purple-100 text-purple-700',
    ENTITY: 'bg-blue-100 text-blue-700',
    BRANCH: 'bg-green-100 text-green-700',
  }
  if (!scope) return null
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${map[scope] || 'bg-slate-100 text-slate-600'}`}>
      {scope}
    </span>
  )
}

// ─── Role badge ───────────────────────────────────────────────────────────────
const ROLE_COLORS = {
  ADMIN:            'bg-purple-100 text-purple-700',
  BUDGET_MAKER:     'bg-blue-100 text-blue-700',
  BUDGET_CHECKER:   'bg-indigo-100 text-indigo-700',
  BUDGET_APPROVER:  'bg-green-100 text-green-700',
}

function RoleBadge({ role_code, role_name }) {
  const colorKey = (role_code ?? '').replace(/^role_/, '')
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[colorKey] || 'bg-slate-100 text-slate-600'}`}>
      {role_name || role_code}
    </span>
  )
}

// ─── Create / Edit user modal ────────────────────────────────────────────────
function UserModal({ user: existing, onClose }) {
  const qc    = useQueryClient()
  const isNew = !existing

  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: masterCrudApi.listDepartments })
  const { data: offices = [] }     = useQuery({ queryKey: ['offices'],     queryFn: masterCrudApi.listOffices })
  const { data: entities = [] }    = useQuery({ queryKey: ['entities'],    queryFn: () => client.get('/entity/').then(r => r.data) })

  const [form, setForm] = useState({
    login_id:      existing?.login_id      ?? '',
    full_name:     existing?.full_name     ?? '',
    employee_id:   existing?.employee_id   ?? '',
    email:         existing?.email         ?? '',
    mobile:        existing?.mobile        ?? '',
    password:      '',
    auth_mode:     existing?.auth_mode     ?? 'PASSWORD',
    department_id: existing?.department_id ?? '',
    office_id:     existing?.office_id     ?? '',
    office_ids:    existing?.office_ids    ?? [],
    is_superuser:  existing?.is_superuser  ?? false,
    entity_id:     existing?.entity_id     ?? '',
    branch_id:     existing?.branch_id     ?? '',
  })

  const toggleOffice = (id) => setForm(f => {
    const has = f.office_ids.includes(id)
    return { ...f, office_ids: has ? f.office_ids.filter(x => x !== id) : [...f.office_ids, id] }
  })

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Derive user_scope for display: SUPER if superuser, BRANCH if branch set, ENTITY if entity set, else none
  const derivedScope = form.is_superuser ? 'SUPER' : form.branch_id ? 'BRANCH' : form.entity_id ? 'ENTITY' : null

  // Fetch branches filtered by selected entity
  const { data: branches = [] } = useQuery({
    queryKey: ['branches', form.entity_id],
    queryFn:  () => form.entity_id
      ? client.get('/branch/', { params: { entity_id: form.entity_id } }).then(r => r.data)
      : Promise.resolve([]),
    enabled: !!form.entity_id,
  })

  const mutation = useMutation({
    mutationFn: (data: any) => isNew ? usersApi.create(data) : usersApi.update(existing.id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); onClose() },
    onError: (e: any) => alert(e.response?.data?.detail || 'Save failed'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.full_name.trim()) return alert('Full name is required')
    if (isNew && !form.login_id.trim()) return alert('Login ID is required')
    if (isNew && form.password.length < 6) return alert('Password must be at least 6 characters')

    const data: any = {
      full_name:     form.full_name,
      employee_id:   form.employee_id || null,
      email:         form.email || null,
      mobile:        form.mobile || null,
      auth_mode:     form.auth_mode || 'PASSWORD',
      department_id: form.department_id ? parseInt(form.department_id) : null,
      office_id:     form.office_id     ? parseInt(form.office_id)     : null,
      office_ids:    form.office_ids.map(Number),
      is_superuser:  form.is_superuser,
      entity_id:     form.entity_id     ? parseInt(form.entity_id)     : null,
      branch_id:     form.branch_id     ? parseInt(form.branch_id)     : null,
    }
    if (isNew) {
      data.login_id = form.login_id
      data.password = form.password
    }
    mutation.mutate(data)
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 overflow-y-auto pt-10 pb-10">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="font-semibold text-slate-800">{isNew ? 'Create User' : 'Edit User'}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            {isNew && (
              <div>
                <label className="label">Login ID *</label>
                <input className="input" value={form.login_id}
                  onChange={e => set('login_id', e.target.value.toLowerCase().trim())}
                  placeholder="e.g. rajan.kumar" required />
              </div>
            )}
            <div className={isNew ? '' : 'col-span-2'}>
              <label className="label">Full Name *</label>
              <input className="input" value={form.full_name}
                onChange={e => set('full_name', e.target.value)} placeholder="Full name" required />
            </div>
          </div>

          {isNew && (
            <div>
              <label className="label">Password *</label>
              <input type="password" className="input" value={form.password}
                onChange={e => set('password', e.target.value)}
                placeholder="Min 6 characters" required minLength={6} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Email</label>
              <input type="email" className="input" value={form.email}
                onChange={e => set('email', e.target.value)} placeholder="email@example.com" />
            </div>
            <div>
              <label className="label">Mobile</label>
              <input className="input" value={form.mobile}
                onChange={e => set('mobile', e.target.value)} placeholder="9876543210" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Employee / External ID</label>
              <input className="input" value={form.employee_id}
                onChange={e => set('employee_id', e.target.value)} placeholder="EMP-00123" />
            </div>
            <div>
              <label className="label">Authentication Mode</label>
              <select className="input" value={form.auth_mode}
                onChange={e => set('auth_mode', e.target.value)}>
                <option value="PASSWORD">Password</option>
                <option value="OTP">OTP</option>
                <option value="SSO">SSO</option>
                <option value="2FA">Two-Factor (2FA)</option>
                <option value="DSC">Digital Signature (DSC)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Department</label>
              <select className="input" value={form.department_id}
                onChange={e => set('department_id', e.target.value)}>
                <option value="">— None —</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.dept_name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Primary Office</label>
              <select className="input" value={form.office_id}
                onChange={e => set('office_id', e.target.value)}>
                <option value="">— None —</option>
                {offices.map(o => <option key={o.id} value={o.id}>{o.office_name}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="label">Mapped Offices</label>
            {offices.length === 0 ? (
              <p className="text-xs text-slate-400">No offices available.</p>
            ) : (
              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2 grid grid-cols-2 gap-1">
                {offices.map(o => (
                  <label key={o.id} className="flex items-center gap-2 text-sm text-slate-600 px-2 py-1 rounded hover:bg-slate-50 cursor-pointer">
                    <input type="checkbox"
                      checked={form.office_ids.includes(o.id)}
                      onChange={() => toggleOffice(o.id)}
                      className="h-3.5 w-3.5 text-indigo-600 rounded" />
                    <span className="truncate">{o.office_name}</span>
                  </label>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400 mt-1">Offices this user is authorised to work in (doc: multi-office mapping).</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Entity</label>
              <select className="input" value={form.entity_id}
                onChange={e => { set('entity_id', e.target.value); set('branch_id', '') }}>
                <option value="">— None —</option>
                {entities.map(en => <option key={en.id} value={en.id}>{en.entity_name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Branch</label>
              <select className="input" value={form.branch_id}
                onChange={e => set('branch_id', e.target.value)}
                disabled={!form.entity_id}>
                <option value="">— None —</option>
                {branches.map(br => <option key={br.id} value={br.id}>{br.branch_name}</option>)}
              </select>
            </div>
          </div>

          {derivedScope && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span>User Scope:</span>
              <ScopeBadge scope={derivedScope} />
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700">
            <input type="checkbox" checked={form.is_superuser}
              onChange={e => set('is_superuser', e.target.checked)}
              className="h-4 w-4 text-indigo-600 rounded" />
            Super Admin (full access to all features)
          </label>

          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex items-center gap-1.5">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {isNew ? 'Create User' : 'Update User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Role assignment modal ────────────────────────────────────────────────────
function RoleModal({ user, onClose }) {
  const qc = useQueryClient()
  const [selected, setSelected] = useState(new Set(user.roles.map(r => r.role_code)))

  const { data: allRoles = [] } = useQuery({ queryKey: ['all-roles'], queryFn: usersApi.listRoles })

  const mutation = useMutation({
    mutationFn: (codes: any) => usersApi.assignRoles(user.id, codes),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); onClose() },
    onError: (e: any) => alert(e.response?.data?.detail || 'Failed to assign roles'),
  })

  const toggle = (code) => {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(code) ? next.delete(code) : next.add(code)
      return next
    })
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <div>
            <h3 className="font-semibold text-slate-800">Assign Roles</h3>
            <p className="text-xs text-slate-500 mt-0.5">{user.full_name}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
        </div>

        <div className="p-5 space-y-2">
          {allRoles.map(role => (
            <label key={role.role_code}
              className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer hover:border-indigo-300 hover:bg-indigo-50 transition-colors">
              <input type="checkbox"
                checked={selected.has(role.role_code)}
                onChange={() => toggle(role.role_code)}
                className="h-4 w-4 text-indigo-600 rounded" />
              <div>
                <p className="text-sm font-medium text-slate-700">{role.role_name}</p>
                <p className="text-xs text-slate-400 font-mono">{role.role_code}</p>
              </div>
            </label>
          ))}
        </div>

        <div className="flex gap-2 justify-end px-5 py-4 border-t">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button
            onClick={() => mutation.mutate([...selected])}
            disabled={mutation.isPending}
            className="btn-primary flex items-center gap-1.5"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Roles
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Password reset modal ─────────────────────────────────────────────────────
function PasswordModal({ user, onClose }) {
  const qc = useQueryClient()
  const [pwd, setPwd] = useState('')
  const [confirm, setConfirm] = useState('')

  const mutation = useMutation({
    mutationFn: () => usersApi.resetPassword(user.id, pwd),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); onClose(); alert('Password updated') },
    onError: (e: any) => alert(e.response?.data?.detail || 'Failed'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (pwd.length < 6) return alert('Password must be at least 6 characters')
    if (pwd !== confirm) return alert('Passwords do not match')
    mutation.mutate()
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <div>
            <h3 className="font-semibold text-slate-800">Reset Password</h3>
            <p className="text-xs text-slate-500 mt-0.5">{user.full_name}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="label">New Password</label>
            <input type="password" className="input" value={pwd} onChange={e => setPwd(e.target.value)} minLength={6} required />
          </div>
          <div>
            <label className="label">Confirm Password</label>
            <input type="password" className="input" value={confirm} onChange={e => setConfirm(e.target.value)} required />
          </div>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex items-center gap-1.5">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Main User Management page ────────────────────────────────────────────────
export default function UserManagement() {
  const qc = useQueryClient()
  const [search, setSearch]       = useState('')
  const [editUser, setEditUser]   = useState<any>(null)   // null=closed, false=new, obj=edit
  const [roleUser, setRoleUser]   = useState<any>(null)
  const [pwdUser, setPwdUser]     = useState<any>(null)

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users'],
    queryFn:  usersApi.list,
  })

  const toggleMutation = useMutation({
    mutationFn: usersApi.toggleActive,
    onSuccess:  () => qc.invalidateQueries({ queryKey: ['users'] }),
    onError:    (e: any) => alert(e.response?.data?.detail || 'Failed'),
  })

  const filtered = users.filter(u =>
    !search ||
    u.full_name.toLowerCase().includes(search.toLowerCase()) ||
    u.login_id.toLowerCase().includes(search.toLowerCase()) ||
    (u.email || '').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="min-h-full">
      <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4 sm:px-6 py-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">User Management</h1>
            <p className="text-indigo-200 text-sm mt-1">{users.length} user{users.length !== 1 ? 's' : ''}</p>
          </div>
          <button onClick={() => setEditUser(false)} className="bg-white text-indigo-700 hover:bg-indigo-50 px-4 py-2 rounded-lg text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> New User
          </button>
        </div>
      </div>
      <div className="p-3 sm:p-6">

      {/* Search */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          placeholder="Search by name, login ID or email…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="input pl-9 w-full md:w-80"
        />
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-slate-400 text-sm flex items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading users…
          </div>
        ) : filtered.length === 0 ? (
          <p className="p-8 text-center text-slate-400 text-sm">
            {search ? 'No users match your search' : 'No users yet'}
          </p>
        ) : (
          <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">User</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left hidden md:table-cell">Login ID</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left hidden lg:table-cell">Entity / Branch</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Roles</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-center">Status</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(u => (
                <tr key={u.id} className={`hover:bg-slate-50 ${!u.is_active ? 'opacity-50' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-indigo-100 rounded-full flex items-center justify-center flex-shrink-0">
                        <span className="text-indigo-700 font-semibold text-sm">
                          {u.full_name.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">{u.full_name}</p>
                        <p className="text-xs text-slate-400 truncate">{u.email || '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <code className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">{u.login_id}</code>
                    {u.is_superuser && (
                      <span className="ml-1.5 text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full">Admin</span>
                    )}
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell">
                    <div className="space-y-0.5">
                      {u.entity_name && (
                        <p className="text-xs text-slate-600 font-medium truncate">{u.entity_name}</p>
                      )}
                      {u.branch_name && (
                        <p className="text-xs text-slate-400 truncate">{u.branch_name}</p>
                      )}
                      {!u.entity_name && !u.branch_name && (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {u.roles.length === 0
                        ? <span className="text-xs text-slate-300">No roles</span>
                        : u.roles.map(r => <RoleBadge key={r.role_code} {...r} />)}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {u.is_active
                      ? <CheckCircle className="h-4 w-4 text-green-500 mx-auto" />
                      : <XCircle    className="h-4 w-4 text-slate-300 mx-auto" />}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setEditUser(u)}
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded" title="Edit">
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setRoleUser(u)}
                        className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded" title="Assign Roles">
                        <Shield className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setPwdUser(u)}
                        className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded" title="Reset Password">
                        <Key className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => toggleMutation.mutate(u.id)}
                        disabled={toggleMutation.isPending}
                        className={`p-1.5 rounded ${u.is_active
                          ? 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                          : 'text-slate-400 hover:text-green-600 hover:bg-green-50'}`}
                        title={u.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {u.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* Modals */}
      {editUser !== null && (
        <UserModal user={editUser || null} onClose={() => setEditUser(null)} />
      )}
      {roleUser && <RoleModal user={roleUser} onClose={() => setRoleUser(null)} />}
      {pwdUser  && <PasswordModal user={pwdUser} onClose={() => setPwdUser(null)} />}
      </div>
    </div>
  )
}
