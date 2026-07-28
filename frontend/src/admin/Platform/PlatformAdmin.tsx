import React, { useState, useCallback, createContext, useContext } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Plus, Edit2, Trash2, X, Loader2, CheckCircle, XCircle,
  Search, AlertCircle, Save, Users, Shield, Wrench, Eye, EyeOff,
  ChevronDown,
} from 'lucide-react'
import client from '../../core/api/client'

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

const useToast: any = () => useContext(ToastCtx)

// ─── Constants ────────────────────────────────────────────────────────────────

const TOOL_GROUPS = [
  {
    label: 'Design',
    tools: [
      { code: 'TABLE_DESIGNER',    label: 'Form Designer' },
      { code: 'FIELD_LIBRARY',     label: 'Field Library' },
      { code: 'FORM_BUILDER',      label: 'Form Builder' },
      { code: 'LOOKUPS',           label: 'Lookup Designer' },
      { code: 'PROCEDURES',        label: 'Procedures' },
      { code: 'FORM_RULES',        label: 'Form Rules' },
    ],
  },
  {
    label: 'Workflow & Approvals',
    tools: [
      { code: 'MODULE_MANAGER',    label: 'Module Manager' },
      { code: 'WORKFLOW_DESIGNER', label: 'Workflow Designer' },
    ],
  },
  {
    label: 'Access & Security',
    tools: [
      { code: 'ACCESS_CONTROL',    label: 'Access Control' },
    ],
  },
  {
    label: 'Output & Tools',
    tools: [
      { code: 'DASHBOARD_ENGINE',  label: 'Dashboard Engine' },
      { code: 'REPORT_BUILDER',    label: 'Report Builder' },
      { code: 'INTEGRATIONS',      label: 'Integrations' },
      { code: 'CUSTOM_PAGES',      label: 'Custom Pages' },
      { code: 'DEV_TOOLS',         label: 'Dev Tools' },
      { code: 'DEPLOY',            label: 'Deploy' },
      { code: 'CODE_MASTER',       label: 'Code Master' },
      { code: 'DOC_SERIES',        label: 'Document Series' },
      { code: 'AUDIT_TRAIL',       label: 'Audit Trail' },
      { code: 'MASTER_DATA',       label: 'Master Data' },
    ],
  },
]

const ALL_TOOLS = TOOL_GROUPS.flatMap(g => g.tools)

// ─── API helpers ──────────────────────────────────────────────────────────────

const api = {
  users:     () => client.get('/platform/users').then(r => r.data),
  createUser: payload => client.post('/platform/users', payload).then(r => r.data),
  updateUser: (id, payload) => client.put(`/platform/users/${id}`, payload).then(r => r.data),
  deleteUser: id => client.delete(`/platform/users/${id}`),
  setTools:  (id, codes) => client.put(`/platform/users/${id}/tools`, codes).then(r => r.data),
}

// ─── User Form Modal ──────────────────────────────────────────────────────────

function UserModal({ existing, onClose }) {
  const toast = useToast()
  const qc    = useQueryClient()
  const isEdit = !!existing

  const { data: entities = [] } = useQuery({
    queryKey: ['entities'],
    queryFn:  () => client.get('/entity/').then(r => r.data),
  })

  const [form, setForm] = useState({
    login_id:  existing?.login_id  ?? '',
    full_name: existing?.full_name ?? '',
    email:     existing?.email     ?? '',
    mobile:    existing?.mobile    ?? '',
    user_type: existing?.user_type ?? 'DEVELOPER',
    entity_id: existing?.entity_id ? String(existing.entity_id) : '',
    branch_id: existing?.branch_id ? String(existing.branch_id) : '',
    is_active: existing?.is_active ?? true,
    password:  '',
  })
  const [showPwd, setShowPwd] = useState(false)

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  // Branches filtered to the selected entity
  const { data: allBranches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn:  () => client.get('/branch/').then(r => r.data),
  })
  const filteredBranches = form.entity_id
    ? allBranches.filter(b => String(b.entity_id) === String(form.entity_id))
    : allBranches

  const save = useMutation({
    mutationFn: () => {
      const entityIdNum = form.entity_id ? Number(form.entity_id) : null
      const branchIdNum = form.branch_id ? Number(form.branch_id) : null
      const payload: any = {
        ...form,
        entity_id: entityIdNum,
        branch_id: branchIdNum,
        clear_branch: !branchIdNum,  // signal backend to clear if blank
      }
      if (!payload.password) delete payload.password
      return isEdit ? api.updateUser(existing.id, payload) : api.createUser(payload)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['platform-users'] })
      toast(isEdit ? 'User updated' : 'User created', 'success')
      onClose()
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Save failed', 'error'),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-800">{isEdit ? 'Edit User' : 'New Platform User'}</h2>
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

          <div className="grid grid-cols-2 gap-4">
            <Field label="User Type">
              <select value={form.user_type} onChange={e => set('user_type', e.target.value)} className="form-input">
                <option value="DEVELOPER">Developer</option>
                <option value="ENTITY_ADMIN">Entity Admin</option>
              </select>
            </Field>
            <Field label="Entity" hint="Required for Entity Admin">
              <select value={form.entity_id}
                onChange={e => { set('entity_id', e.target.value); set('branch_id', '') }}
                className="form-input">
                <option value="">— Select entity —</option>
                {entities.map(en => (
                  <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Branch" hint="Leave blank for entity-level access">
            <select value={form.branch_id} onChange={e => set('branch_id', e.target.value)} className="form-input">
              <option value="">— Any branch (entity-level) —</option>
              {filteredBranches.map(b => (
                <option key={b.branch_id} value={b.branch_id}>{b.branch_name} ({b.branch_code})</option>
              ))}
            </select>
          </Field>

          <Field label={isEdit ? 'New Password (leave blank to keep)' : 'Password'} required={!isEdit}>
            <div className="relative">
              <input type={showPwd ? 'text' : 'password'} value={form.password}
                onChange={e => set('password', e.target.value)}
                className="form-input pr-10" placeholder={isEdit ? 'Leave blank to keep current' : 'Set password'} />
              <button type="button" onClick={() => setShowPwd(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>

          <div className="flex items-center gap-2">
            <input type="checkbox" id="is-active" checked={form.is_active}
              onChange={e => set('is_active', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer" />
            <label htmlFor="is-active" className="text-sm text-slate-700 cursor-pointer">Active</label>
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

// ─── Tool Permissions Modal ───────────────────────────────────────────────────

function ToolModal({ user, onClose }) {
  const toast = useToast()
  const qc    = useQueryClient()

  const [selected, setSelected] = useState(new Set(user.tool_codes || []))

  const toggle = code => setSelected(prev => {
    const next = new Set(prev)
    next.has(code) ? next.delete(code) : next.add(code)
    return next
  })

  const toggleGroup = tools => {
    const codes = tools.map(t => t.code)
    const allOn = codes.every(c => selected.has(c))
    setSelected(prev => {
      const next = new Set(prev)
      codes.forEach(c => allOn ? next.delete(c) : next.add(c))
      return next
    })
  }

  const save = useMutation({
    mutationFn: () => api.setTools(user.id, [...selected]),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['platform-users'] })
      toast('Tool permissions saved', 'success')
      onClose()
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Save failed', 'error'),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-800">Tool Permissions</h2>
            <p className="text-xs text-slate-400 mt-0.5">{user.full_name} ({user.login_id})</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"><X className="h-4 w-4 text-slate-500" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {TOOL_GROUPS.map(g => {
            const allOn = g.tools.every(t => selected.has(t.code))
            return (
              <div key={g.label}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-[0.15em]">{g.label}</span>
                  <button onClick={() => toggleGroup(g.tools)}
                    className="text-[11px] text-indigo-600 hover:text-indigo-800 font-medium">
                    {allOn ? 'Remove all' : 'Select all'}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {g.tools.map(t => (
                    <label key={t.code}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer transition-all
                        ${selected.has(t.code)
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                          : 'bg-slate-50  border-slate-200  text-slate-600 hover:border-slate-300'}`}>
                      <input type="checkbox" checked={selected.has(t.code)} onChange={() => toggle(t.code)}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 cursor-pointer" />
                      <span className="text-xs font-medium">{t.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <span className="text-xs text-slate-400">{selected.size} of {ALL_TOOLS.length} tools enabled</span>
          <div className="flex gap-3">
            <button onClick={onClose} className="btn-ghost">Cancel</button>
            <button onClick={() => save.mutate()} disabled={save.isPending}
              className="btn-primary flex items-center gap-2">
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <Save className="h-4 w-4" /> Save Permissions
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Users Table ──────────────────────────────────────────────────────────────

function UsersTab() {
  const toast = useToast()
  const qc    = useQueryClient()

  const [search,     setSearch]     = useState('')
  const [userModal,  setUserModal]  = useState<any>(null) // null | 'new' | user object
  const [toolModal,  setToolModal]  = useState<any>(null) // null | user object
  const [deleteConf, setDeleteConf] = useState<any>(null)

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['platform-users'],
    queryFn: api.users,
  })

  const deleteUser = useMutation({
    mutationFn: id => api.deleteUser(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['platform-users'] }); toast('User deleted', 'success'); setDeleteConf(null) },
    onError: (e: any) => toast(e.response?.data?.detail || 'Delete failed', 'error'),
  })

  const filtered = users.filter(u =>
    [u.full_name, u.login_id, u.email, u.user_type].join(' ').toLowerCase().includes(search.toLowerCase())
  )

  const TYPE_STYLE = {
    DEVELOPER:    'bg-blue-50  text-blue-700  border-blue-200',
    ENTITY_ADMIN: 'bg-violet-50 text-violet-700 border-violet-200',
    SUPER_ADMIN:  'bg-amber-50  text-amber-700  border-amber-200',
  }

  return (
    <>
      <div className="flex items-center gap-3 mb-5">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search users…"
            className="w-full pl-9 pr-4 h-9 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
        </div>
        <button onClick={() => setUserModal('new')}
          className="btn-primary flex items-center gap-2 ml-auto">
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
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Entity</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Tools</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-10 text-slate-400 text-sm">No users found</td>
                </tr>
              ) : filtered.map(u => (
                <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{u.full_name}</p>
                    <p className="text-xs text-slate-400">{u.login_id}{u.email ? ` · ${u.email}` : ''}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium border ${TYPE_STYLE[u.user_type] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                      {u.user_type?.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{u.entity_id ?? '—'}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => setToolModal(u)}
                      className="flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 font-medium transition-colors">
                      <Wrench className="h-3.5 w-3.5" />
                      {u.tool_codes?.length || 0} tools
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

      {/* Modals */}
      {userModal && (
        <UserModal existing={userModal === 'new' ? null : userModal} onClose={() => setUserModal(null)} />
      )}
      {toolModal && (
        <ToolModal user={toolModal} onClose={() => setToolModal(null)} />
      )}
      {deleteConf && (
        <ConfirmDelete
          name={deleteConf.full_name}
          onConfirm={() => deleteUser.mutate(deleteConf.id)}
          onClose={() => setDeleteConf(null)}
          loading={deleteUser.isPending}
        />
      )}
    </>
  )
}

// ─── Confirm Delete ───────────────────────────────────────────────────────────

function ConfirmDelete({ name, onConfirm, onClose, loading }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
          <Trash2 className="h-5 w-5 text-red-500" />
        </div>
        <h3 className="text-base font-bold text-slate-800 text-center mb-1">Delete User</h3>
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

// ─── Shared field wrapper ─────────────────────────────────────────────────────

function Field({ label, children, required, hint }: any) {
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

// ─── Page ─────────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'users', label: 'Platform Users', icon: Users },
]

export default function PlatformAdmin() {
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
              <h1 className="text-base font-bold text-slate-900">Platform Administration</h1>
              <p className="text-xs text-slate-400">Manage developer users, entity admins and their tool access</p>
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
          {activeTab === 'users' && <UsersTab />}
        </div>
      </div>
    </ToastProvider>
  )
}
