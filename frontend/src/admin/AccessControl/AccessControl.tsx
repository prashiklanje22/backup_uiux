import React, { useState, useEffect, useMemo, useCallback, createContext, useContext } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Plus, Edit2, Key, X, Loader2, CheckCircle, XCircle,
  Search, UserX, UserCheck, Shield, Check, Users, Lock,
  ChevronRight, AlertCircle, Save,
  Eye, FilePlus, Trash2, BadgeCheck, Download, BarChart2, FileCode2, Wrench,
  History, Clock, RefreshCw,
} from 'lucide-react'
import client from '../../core/api/client'
import { usersApi } from '../../core/api/usersApi'
import { masterCrudApi } from '../../core/api/masterCrudApi'
import { adminApi } from '../../core/api/adminApi'
import TourButton from '../TourButton'
import DateRangeFilter from '../../components/DateRangeFilter'

// ─── Toast notification system ───────────────────────────────────────────────

function useToast(): any {
  const [toasts, setToasts] = useState<any[]>([])
  const show = useCallback((message, type = 'success', duration = 4000) => {
    const id = Date.now() + Math.random()
    setToasts(prev => [...prev, { id, message, type }])
    if (duration > 0) setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), duration)
  }, [])
  const remove = useCallback((id) => setToasts(prev => prev.filter(t => t.id !== id)), [])
  return { toasts, show, remove }
}

function ToastContainer({ toasts, onRemove }) {
  if (!toasts.length) return null
  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none" style={{ minWidth: 300 }}>
      {toasts.map(t => (
        <div
          key={t.id}
          className={`flex items-start gap-3 px-4 py-3 rounded-xl shadow-lg border pointer-events-auto
            ${t.type === 'success' ? 'bg-green-50 border-green-200' :
              t.type === 'error'   ? 'bg-red-50   border-red-200'   :
              t.type === 'warning' ? 'bg-amber-50 border-amber-200'  :
                                     'bg-blue-50  border-blue-200'  }`}
        >
          {t.type === 'success' && <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0 mt-0.5" />}
          {t.type === 'error'   && <XCircle     className="h-4 w-4 text-red-600   flex-shrink-0 mt-0.5" />}
          {t.type === 'warning' && <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />}
          {t.type === 'info'    && <AlertCircle className="h-4 w-4 text-blue-600  flex-shrink-0 mt-0.5" />}
          <p className={`text-sm font-medium flex-1
            ${t.type === 'success' ? 'text-green-800' :
              t.type === 'error'   ? 'text-red-800'   :
              t.type === 'warning' ? 'text-amber-800'  :
                                     'text-blue-800'  }`}>
            {t.message}
          </p>
          <button
            onClick={() => onRemove(t.id)}
            className="text-slate-400 hover:text-slate-600 flex-shrink-0 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}

// ─── Global toast context — shared by ALL components in this file ────────────
const ToastContext = createContext(null)

function ToastProvider({ children }) {
  const { toasts, show, remove } = useToast()
  return (
    <ToastContext.Provider value={show}>
      {children}
      <ToastContainer toasts={toasts} onRemove={remove} />
    </ToastContext.Provider>
  )
}

/** Call inside any component to get the toast(message, type, duration?) fn */
function useGlobalToast(): any {
  return useContext(ToastContext)
}

// ─── Constants ───────────────────────────────────────────────────────────────

const CATEGORY_OPTIONS = [
  { value: 'ADMIN',     label: 'Admin',     color: 'bg-purple-100 text-purple-700 border-purple-200' },
  { value: 'MAKER',     label: 'Maker',     color: 'bg-blue-100 text-blue-700 border-blue-200' },
  { value: 'CHECKER',   label: 'Checker',   color: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
  { value: 'APPROVER',  label: 'Approver',  color: 'bg-green-100 text-green-700 border-green-200' },
  { value: 'AUDITOR',   label: 'Auditor',   color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'VIEW_ONLY', label: 'View Only', color: 'bg-slate-100 text-slate-600 border-slate-200' },
]

const ROLE_BADGE_COLORS = {
  ADMIN:     'bg-violet-100 text-violet-700',
  MAKER:     'bg-blue-100 text-blue-700',
  CHECKER:   'bg-indigo-100 text-indigo-700',
  APPROVER:  'bg-green-100 text-green-700',
  AUDITOR:   'bg-amber-100 text-amber-700',
  VIEW_ONLY: 'bg-slate-100 text-slate-600',
}

function catColor(cat) {
  return CATEGORY_OPTIONS.find(o => o.value === cat)?.color ?? 'bg-slate-100 text-slate-600 border-slate-200'
}

function RoleBadge({ role_code, role_name }) {
  // Strip 'role_' prefix for color lookup — works for both old and new codes
  const colorKey = (role_code ?? '').replace(/^role_/, '')
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_BADGE_COLORS[colorKey] ?? 'bg-slate-100 text-slate-600'}`}>
      {role_name || role_code}
    </span>
  )
}

// ─── Permission columns (Form Access tab) ────────────────────────────────────

const PERM_COLS = [
  {
    key: 'can_view',    label: 'View',    sub: 'See records',
    icon: Eye,
    headerBorder: 'border-t-slate-500',
    headerIcon:   'text-slate-600',
    badgeOn:  'bg-slate-700 text-white border-slate-700',
    badgeOff: 'bg-slate-100 text-slate-600 border-slate-400 hover:bg-slate-200 hover:text-slate-800',
  },
  {
    key: 'can_create',  label: 'Create',  sub: 'New records',
    icon: FilePlus,
    headerBorder: 'border-t-blue-500',
    headerIcon:   'text-blue-600',
    badgeOn:  'bg-blue-600 text-white border-blue-600',
    badgeOff: 'bg-blue-100 text-blue-600 border-blue-400 hover:bg-blue-200 hover:text-blue-800',
  },
  {
    key: 'can_edit',    label: 'Edit',    sub: 'Modify records',
    icon: Edit2,
    headerBorder: 'border-t-amber-500',
    headerIcon:   'text-amber-600',
    badgeOn:  'bg-amber-500 text-white border-amber-500',
    badgeOff: 'bg-amber-100 text-amber-600 border-amber-400 hover:bg-amber-200 hover:text-amber-800',
  },
  {
    key: 'can_delete',  label: 'Delete',  sub: 'Remove drafts',
    icon: Trash2,
    headerBorder: 'border-t-red-500',
    headerIcon:   'text-red-600',
    badgeOn:  'bg-red-600 text-white border-red-600',
    badgeOff: 'bg-red-100 text-red-600 border-red-400 hover:bg-red-200 hover:text-red-800',
  },
  {
    key: 'can_approve', label: 'Approve', sub: 'Workflow actions',
    icon: BadgeCheck,
    headerBorder: 'border-t-green-500',
    headerIcon:   'text-green-700',
    badgeOn:  'bg-green-600 text-white border-green-600',
    badgeOff: 'bg-green-100 text-green-700 border-green-400 hover:bg-green-200 hover:text-green-900',
  },
  {
    key: 'can_export',  label: 'Export',  sub: 'CSV / PDF',
    icon: Download,
    headerBorder: 'border-t-purple-500',
    headerIcon:   'text-purple-600',
    badgeOn:  'bg-purple-600 text-white border-purple-600',
    badgeOff: 'bg-purple-100 text-purple-600 border-purple-400 hover:bg-purple-200 hover:text-purple-800',
  },
]

const EMPTY_PERMS = () => ({
  can_view: false, can_create: false, can_edit: false,
  can_delete: false, can_approve: false, can_export: false,
})

// ─── Tab Bar ─────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'users',   label: 'Users',       icon: Users  },
  { key: 'roles',   label: 'Roles',       icon: Shield },
  { key: 'access',  label: 'Form Access', icon: Lock   },
  { key: 'tools',   label: 'Dev Tools',   icon: Wrench },
  { key: 'history', label: 'History',     icon: History },
]

function TabBar({ active, onChange }) {
  return (
    <div className="flex items-center gap-0.5 bg-white/15 backdrop-blur-sm rounded-xl p-1 border border-white/20">
      {TABS.map(({ key, label, icon: Icon }, idx) => (
        <React.Fragment key={key}>
          <button
            onClick={() => onChange(key)}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-semibold transition-all whitespace-nowrap
              ${active === key
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-white/80 hover:text-white hover:bg-white/10'
              }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
          {idx < TABS.length - 1 && (
            <div className="w-px h-4 bg-white/25 mx-0.5 flex-shrink-0" />
          )}
        </React.Fragment>
      ))}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 1 — USERS
// ══════════════════════════════════════════════════════════════════════════════

function UserModal({ user: existing, onClose }) {
  const qc    = useQueryClient()
  const toast = useGlobalToast()
  const isNew = !existing

  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: masterCrudApi.listDepartments })
  const { data: offices = [] }     = useQuery({ queryKey: ['offices'],     queryFn: masterCrudApi.listOffices })
  const { data: entities = [] }    = useQuery({ queryKey: ['entities'],    queryFn: () => client.get('/entity/').then(r => r.data) })

  const [form, setForm] = useState({
    login_id:      existing?.login_id      ?? '',
    full_name:     existing?.full_name     ?? '',
    email:         existing?.email         ?? '',
    mobile:        existing?.mobile        ?? '',
    password:      '',
    department_id: existing?.department_id ?? '',
    office_id:     existing?.office_id     ?? '',
    entity_id:     existing?.entity_id     ?? '',
    branch_id:     existing?.branch_id     ?? '',
    is_superuser:  existing?.is_superuser  ?? false,
    user_type:     existing?.user_type     ?? 'DEVELOPER',
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const { data: branches = [] } = useQuery({
    queryKey: ['branches-modal', form.entity_id],
    queryFn:  () => form.entity_id
      ? client.get('/branch/', { params: { entity_id: form.entity_id } }).then(r => r.data)
      : Promise.resolve([]),
    enabled: !!form.entity_id,
  })

  const derivedScope = form.is_superuser ? 'SUPER' : form.branch_id ? 'BRANCH' : form.entity_id ? 'ENTITY' : null

  const mutation = useMutation({
    mutationFn: (data: any) => isNew ? usersApi.create(data) : usersApi.update(existing.id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ac-users'] })
      toast(isNew ? `User "${form.login_id}" created successfully` : `User "${existing.full_name}" updated successfully`, 'success')
      onClose()
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed to save user', 'error', 6000),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.full_name.trim()) { toast('Full name is required', 'error'); return }
    if (isNew && !form.login_id.trim()) { toast('Login ID is required', 'error'); return }
    if (isNew && form.password.length < 6) { toast('Password must be at least 6 characters', 'error'); return }
    const data: any = {
      full_name:     form.full_name,
      email:         form.email || null,
      mobile:        form.mobile || null,
      department_id: form.department_id ? parseInt(form.department_id) : null,
      office_id:     form.office_id     ? parseInt(form.office_id)     : null,
      entity_id:     form.entity_id     ? parseInt(form.entity_id)     : null,
      branch_id:     form.branch_id     ? parseInt(form.branch_id)     : null,
      is_superuser:  form.is_superuser,
      user_type:     form.is_superuser ? 'DEVELOPER' : form.user_type,
    }
    if (isNew) { data.login_id = form.login_id; data.password = form.password }
    mutation.mutate(data)
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 overflow-y-auto pt-10 pb-10">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white rounded-t-2xl">
          <div>
            <h3 className="font-bold text-slate-800 text-base">{isNew ? 'Create User' : 'Edit User'}</h3>
            <p className="text-xs text-slate-400 mt-0.5">{isNew ? 'Fill in the details below' : `Editing ${existing?.full_name}`}</p>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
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
              <label className="label">Department</label>
              <select className="input" value={form.department_id} onChange={e => set('department_id', e.target.value)}>
                <option value="">— None —</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.dept_name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Office</label>
              <select className="input" value={form.office_id} onChange={e => set('office_id', e.target.value)}>
                <option value="">— None —</option>
                {offices.map(o => <option key={o.id} value={o.id}>{o.office_name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Entity</label>
              <select className="input" value={form.entity_id}
                onChange={e => { set('entity_id', e.target.value); set('branch_id', '') }}>
                <option value="">— None (Super) —</option>
                {entities.map(en => <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Branch</label>
              <select className="input" value={form.branch_id}
                onChange={e => set('branch_id', e.target.value)}
                disabled={!form.entity_id}>
                <option value="">— None (Entity scope) —</option>
                {branches.map(b => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
              </select>
            </div>
          </div>
          {derivedScope && (
            <p className="text-xs text-slate-500">
              Scope: <span className={`font-semibold ${derivedScope === 'SUPER' ? 'text-purple-600' : derivedScope === 'ENTITY' ? 'text-blue-600' : 'text-green-600'}`}>{derivedScope}</span>
              {derivedScope === 'SUPER' && ' — can see all data'}
              {derivedScope === 'ENTITY' && ' — can see all branches of selected entity'}
              {derivedScope === 'BRANCH' && ' — can only see data of selected branch'}
            </p>
          )}
          {!form.is_superuser && (
            <div>
              <label className="label">User Type</label>
              <select className="input" value={form.user_type} onChange={e => set('user_type', e.target.value)}>
                <option value="DEVELOPER">Developer — can build and configure forms</option>
                <option value="ENTITY_ADMIN">Entity Admin — can manage portal users for their entity</option>
                <option value="ENTITY_USER">Entity User — regular member of the selected entity (no admin privileges)</option>
              </select>
              {form.user_type === 'ENTITY_USER' && !form.entity_id && (
                <p className="text-xs text-amber-600 mt-1">Pick an Entity above — entity users must be scoped to one.</p>
              )}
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

function PasswordModal({ user, onClose }) {
  const qc    = useQueryClient()
  const toast = useGlobalToast()
  const [pwd, setPwd]         = useState('')
  const [confirm, setConfirm] = useState('')

  const mutation = useMutation({
    mutationFn: () => usersApi.resetPassword(user.id, pwd),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ac-users'] })
      toast(`Password updated for ${user.full_name}`, 'success')
      onClose()
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed to update password', 'error', 6000),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (pwd.length < 6) { toast('Password must be at least 6 characters', 'error'); return }
    if (pwd !== confirm) { toast('Passwords do not match', 'error'); return }
    mutation.mutate()
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white rounded-t-2xl">
          <div>
            <h3 className="font-bold text-slate-800 text-base">Reset Password</h3>
            <p className="text-xs text-slate-400 mt-0.5">{user.full_name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div>
            <label className="label">New Password</label>
            <input type="password" className="input" value={pwd}
              onChange={e => setPwd(e.target.value)} minLength={6} required />
          </div>
          <div>
            <label className="label">Confirm Password</label>
            <input type="password" className="input" value={confirm}
              onChange={e => setConfirm(e.target.value)} required />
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

function UsersTab() {
  const qc    = useQueryClient()
  const toast = useGlobalToast()
  const [search, setSearch]   = useState('')
  const [editUser, setEditUser] = useState<any>(null)   // null=closed, false=new, obj=edit
  const [pwdUser, setPwdUser]   = useState<any>(null)

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['ac-users'],
    queryFn:  usersApi.list,
  })

  const toggleMutation = useMutation({
    mutationFn: usersApi.toggleActive,
    onSuccess:  (data) => {
      qc.invalidateQueries({ queryKey: ['ac-users'] })
      toast(`User ${data?.is_active ? 'activated' : 'deactivated'} successfully`, 'success')
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed to update user status', 'error', 6000),
  })

  const resetMfaMutation = useMutation({
    mutationFn: (userId: number) => client.post(`/auth/mfa/reset/${userId}`).then(r => r.data),
    onSuccess:  () => {
      qc.invalidateQueries({ queryKey: ['ac-users'] })
      toast('Two-factor reset — the user will set it up again at next login', 'success')
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed to reset two-factor', 'error', 6000),
  })

  const filtered = users.filter(u =>
    !search ||
    u.full_name.toLowerCase().includes(search.toLowerCase()) ||
    u.login_id.toLowerCase().includes(search.toLowerCase()) ||
    (u.email || '').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="flex flex-col h-full gap-3">
      {/* Toolbar */}
      <div className="flex items-center justify-between flex-shrink-0">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, login ID or email…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="input pl-9 w-72"
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-500">{users.length} user{users.length !== 1 ? 's' : ''}</span>
          <button onClick={() => setEditUser(false)} className="btn-primary flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> New User
          </button>
        </div>
      </div>

      {/* Hint */}
      <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-gradient-to-r from-indigo-50 to-blue-50 border border-indigo-100 text-indigo-700 text-xs flex-shrink-0 shadow-sm">
        <Shield className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-indigo-500" />
        <span className="text-indigo-600">Roles are assigned per role in the <strong className="font-semibold">Roles</strong> tab — click a role to see and assign users.</span>
      </div>

      {/* Table — fills remaining height */}
      <div className="card overflow-hidden flex flex-col flex-1 min-h-0">
        {isLoading ? (
          <div className="p-8 text-center text-slate-400 text-sm flex items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading users…
          </div>
        ) : filtered.length === 0 ? (
          <p className="p-8 text-center text-slate-400 text-sm">
            {search ? 'No users match your search' : 'No users yet — click New User to add one'}
          </p>
        ) : (
          <div className="flex-1 overflow-y-auto min-h-0">
          <table className="min-w-full">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 border-b-2 border-slate-200">
                <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-left">User</th>
                <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-left">Login ID</th>
                <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-left">Roles</th>
                <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-center">Status</th>
                <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(u => (
                <tr key={u.id} className={`transition-colors ${!u.is_active ? 'opacity-50' : ''} hover:bg-indigo-50/40`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-gradient-to-br from-indigo-500 to-violet-500 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm">
                        <span className="text-white font-bold text-sm">
                          {u.full_name.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">{u.full_name}</p>
                        <p className="text-xs text-slate-400 truncate">{u.email || '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <code className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">{u.login_id}</code>
                    {u.is_superuser
                      ? <span className="ml-1.5 text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full">Super Admin</span>
                      : u.user_type === 'ENTITY_ADMIN'
                        ? <span className="ml-1.5 text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full">Entity Admin</span>
                        : <span className="ml-1.5 text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full">Developer</span>
                    }
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {u.roles.length === 0
                        ? <span className="text-xs text-slate-300">No roles</span>
                        : u.roles.map(r => <RoleBadge key={r.role_code} {...r} />)}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      u.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-400'
                    }`}>
                      {u.is_active
                        ? <><CheckCircle className="h-3 w-3" /> Active</>
                        : <><XCircle className="h-3 w-3" /> Inactive</>}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-0.5">
                      <button onClick={() => setEditUser(u)}
                        className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors" title="Edit user">
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setPwdUser(u)}
                        className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors" title="Reset password">
                        <Key className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => { if (window.confirm(`Reset two-factor for ${u.full_name}? They will re-enrol at next login.`)) resetMfaMutation.mutate(u.id) }}
                        disabled={resetMfaMutation.isPending}
                        className="p-2 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors" title="Reset two-factor (2FA)">
                        <Shield className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => toggleMutation.mutate(u.id)}
                        disabled={toggleMutation.isPending}
                        className={`p-2 rounded-lg transition-colors ${u.is_active
                          ? 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                          : 'text-slate-400 hover:text-green-600 hover:bg-green-50'}`}
                        title={u.is_active ? 'Deactivate user' : 'Activate user'}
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

      {editUser !== null && <UserModal user={editUser || null} onClose={() => setEditUser(null)} />}
      {pwdUser  && <PasswordModal user={pwdUser} onClose={() => setPwdUser(null)} />}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 2 — ROLES  (left: role list | right: assign users via checkboxes)
// ══════════════════════════════════════════════════════════════════════════════

function RoleFormModal({ role, onClose }) {
  const qc    = useQueryClient()
  const toast = useGlobalToast()
  const isEdit = !!role
  const [form, setForm] = useState({
    role_code:     role?.role_code     ?? '',
    role_name:     role?.role_name     ?? '',
    role_category: role?.role_category ?? 'MAKER',
    description:   role?.description   ?? '',
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const mutation = useMutation({
    mutationFn: (data: any) =>
      isEdit
        ? client.put(`/roles/${role.role_code}`, data).then(r => r.data)
        : client.post('/roles', data).then(r => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['ac-roles'] })
      toast(isEdit ? `Role "${data.role_name}" updated successfully` : `Role "${data.role_name}" created successfully`, 'success')
      onClose()
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed to save role', 'error', 6000),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.role_code.trim()) { toast('Role code is required', 'error'); return }
    if (!form.role_name.trim()) { toast('Role name is required', 'error'); return }
    mutation.mutate({
      role_code:     form.role_code.trim().toUpperCase().replace(/\s+/g, '_'),
      role_name:     form.role_name.trim(),
      role_category: form.role_category,
      description:   form.description.trim() || null,
    })
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white rounded-t-2xl">
          <div>
            <h3 className="font-bold text-slate-800 text-base">{isEdit ? 'Edit Role' : 'New Role'}</h3>
            <p className="text-xs text-slate-400 mt-0.5">{isEdit ? `Editing ${role?.role_code}` : 'Define a new access role'}</p>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Role Code *</label>
              <input
                className="input font-mono uppercase"
                value={form.role_code}
                onChange={e => set('role_code', e.target.value.toUpperCase())}
                placeholder="e.g. MAKER"
                disabled={isEdit}
                required
              />
              {isEdit && <p className="text-xs text-slate-400 mt-0.5">Code cannot be changed</p>}
            </div>
            <div>
              <label className="label">Category *</label>
              <select className="input" value={form.role_category} onChange={e => set('role_category', e.target.value)}>
                {CATEGORY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Role Name *</label>
            <input className="input" value={form.role_name}
              onChange={e => set('role_name', e.target.value)} placeholder="e.g. Budget Maker" required />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea className="input resize-none" rows={2}
              value={form.description} onChange={e => set('description', e.target.value)}
              placeholder="Optional description" />
          </div>
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex items-center gap-1.5">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? 'Save Changes' : 'Create Role'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// Right panel: user list with checkboxes for a selected role
function RoleUsersPanel({ role, onEdit }) {
  const qc    = useQueryClient()
  const toast = useGlobalToast()
  const [search,   setSearch]   = useState('')
  const [selected, setSelected] = useState(new Set())
  const [dirty,    setDirty]    = useState(false)
  const [saveOk,   setSaveOk]   = useState(false)

  const { data: roleUsers = [], isLoading } = useQuery({
    queryKey: ['role-users', role.role_code],
    queryFn:  () => client.get(`/roles/${role.role_code}/users`).then(r => r.data),
  })

  useEffect(() => {
    setSelected(new Set(roleUsers.filter(u => u.has_role).map(u => u.id)))
    setDirty(false)
  }, [roleUsers])

  const saveMutation = useMutation({
    mutationFn: () =>
      client.put(`/roles/${role.role_code}/users`, { user_ids: [...selected] }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['role-users', role.role_code] })
      qc.invalidateQueries({ queryKey: ['ac-users'] })
      setDirty(false)
      setSaveOk(true)
      setTimeout(() => setSaveOk(false), 2500)
      toast(`User assignments saved for ${role.role_name}`, 'success')
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed to save user assignments', 'error', 6000),
  })

  const toggleUser = (uid) => {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(uid) ? next.delete(uid) : next.add(uid)
      return next
    })
    setDirty(true)
  }

  const filtered = roleUsers.filter(u =>
    !search ||
    u.full_name.toLowerCase().includes(search.toLowerCase()) ||
    u.login_id.toLowerCase().includes(search.toLowerCase())
  )

  const selectAll   = () => { setSelected(new Set(roleUsers.map(u => u.id))); setDirty(true) }
  const deselectAll = () => { setSelected(new Set()); setDirty(true) }

  const cat = CATEGORY_OPTIONS.find(o => o.value === role.role_category)

  return (
    <div className="flex flex-col h-full">

      {/* Panel header */}
      <div className="flex items-start justify-between mb-4 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${catColor(role.role_category)}`}>
            {role.role_code}
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-800">{role.role_name}</h2>
            <p className="text-xs text-slate-400">
              {selected.size} of {roleUsers.length} users assigned
              {cat && <> · <span className="font-medium">{cat.label}</span></>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onEdit(role)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-600 hover:text-indigo-600 border border-slate-200 hover:border-indigo-300 rounded-lg transition-colors"
          >
            <Edit2 className="h-3 w-3" /> Edit Role
          </button>
          <button
            onClick={() => saveMutation.mutate()}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-semibold transition-all
              ${saveMutation.isPending
                ? 'bg-indigo-400 text-white cursor-wait'
                : saveOk
                  ? 'bg-green-600 hover:bg-green-700 text-white'
                  : dirty
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
              }`}
          >
            {saveMutation.isPending
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</>
              : saveOk
                ? <><CheckCircle className="h-3.5 w-3.5" /> Saved!</>
                : dirty
                  ? <><Save className="h-3.5 w-3.5" /> Save</>
                  : <><Check className="h-3.5 w-3.5" /> Up to date</>
            }
          </button>
        </div>
      </div>

      {/* Search + bulk actions */}
      <div className="flex items-center gap-2 mb-3 flex-shrink-0">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            className="w-full pl-7 pr-3 py-1.5 text-sm rounded-xl border border-slate-200 bg-slate-50/80 focus:outline-none focus:ring-2 focus:ring-indigo-400/30 focus:border-indigo-300 focus:bg-white transition-all"
            placeholder="Filter users…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <button onClick={selectAll}   className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 px-2.5 py-1.5 rounded-lg transition-colors">All</button>
        <span className="text-slate-200">|</span>
        <button onClick={deselectAll} className="text-xs font-semibold text-slate-500 hover:text-slate-700 hover:bg-slate-100 px-2.5 py-1.5 rounded-lg transition-colors">None</button>
      </div>

      {/* User list */}
      <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-slate-400 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-sm">Loading users…</span>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">No users found</p>
        ) : filtered.map(u => {
          const isChecked = selected.has(u.id)
          return (
            <button
              key={u.id}
              type="button"
              onClick={() => toggleUser(u.id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl border text-left transition-all
                ${isChecked
                  ? 'bg-indigo-50 border-indigo-200 shadow-sm'
                  : 'bg-white border-transparent hover:border-slate-200 hover:bg-slate-50/80'
                }
                ${!u.is_active ? 'opacity-40' : ''}`}
            >
              {/* Custom checkbox */}
              <div
                className={`flex-shrink-0 rounded-md border-2 flex items-center justify-center transition-all
                  ${isChecked ? 'bg-indigo-600 border-indigo-600' : 'border-slate-300 bg-white'}`}
                style={{ width: 18, height: 18 }}
              >
                {isChecked && <Check className="w-2.5 h-2.5 text-white" />}
              </div>

              {/* Avatar */}
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-colors
                ${isChecked ? 'bg-gradient-to-br from-indigo-400 to-violet-500' : 'bg-slate-100'}`}>
                <span className={`font-bold text-xs ${isChecked ? 'text-white' : 'text-slate-600'}`}>
                  {u.full_name.charAt(0).toUpperCase()}
                </span>
              </div>

              {/* Name + login */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate leading-tight">{u.full_name}</p>
                <p className="text-[11px] text-slate-400 font-mono">{u.login_id}</p>
              </div>

              {isChecked && <CheckCircle className="h-4 w-4 text-indigo-500 flex-shrink-0" />}
              {!u.is_active && (
                <span className="text-[10px] text-slate-400 border border-slate-200 rounded px-1 py-0.5 flex-shrink-0">
                  inactive
                </span>
              )}
            </button>
          )
        })}
      </div>

      {saveMutation.isError && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700 flex-shrink-0">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{saveMutation.error?.message ?? 'Save failed. Please try again.'}</span>
        </div>
      )}
    </div>
  )
}

function RolesTab() {
  const qc    = useQueryClient()
  const toast = useGlobalToast()
  const [selectedCode, setSelectedCode] = useState<any>(null)
  const [search, setSearch]             = useState('')
  const [modalRole, setModalRole]       = useState<any>(null)   // null=closed, false=new, obj=edit

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['ac-roles'],
    queryFn:  () => client.get('/roles').then(r => r.data),
  })

  const toggleMutation = useMutation({
    mutationFn: (code: any) => client.put(`/roles/${code}/toggle`).then(r => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['ac-roles'] })
      toast(`Role "${data.role_name}" ${data.is_active ? 'activated' : 'deactivated'}`, 'success')
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed to update role status', 'error', 6000),
  })

  const filtered = useMemo<any>(() => {
    const q = search.toLowerCase()
    return roles.filter(r =>
      r.role_code.toLowerCase().includes(q) || r.role_name?.toLowerCase().includes(q)
    )
  }, [roles, search])

  const selectedRole = roles.find(r => r.role_code === selectedCode) ?? null

  return (
    <div className="flex gap-4 h-full">

      {/* ── Left: role list ─────────────────────────────────────────── */}
      <div className="w-72 flex-shrink-0 flex flex-col card overflow-hidden border-t-2 border-t-indigo-500">

        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between flex-shrink-0 bg-gradient-to-r from-indigo-50 to-slate-50">
          <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <Shield className="h-4 w-4 text-indigo-500" /> Roles
          </p>
          <button
            onClick={() => setModalRole(false)}
            className="p-1.5 rounded-lg bg-indigo-100 text-indigo-600 hover:bg-indigo-200 transition-colors"
            title="New Role"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="px-3 py-2 border-b border-slate-100 flex-shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              className="w-full pl-7 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="Search roles…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {isLoading ? (
            <div className="p-6 text-center text-slate-400 text-sm">Loading…</div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-slate-400 text-sm">No roles found</div>
          ) : filtered.map(role => {
            const isSelected = role.role_code === selectedCode
            return (
              <button
                key={role.role_code}
                type="button"
                onClick={() => setSelectedCode(role.role_code)}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 transition-all group
                  ${isSelected
                    ? 'bg-indigo-50 border-l-[3px] border-l-indigo-500 pl-[10px]'
                    : 'border-l-[3px] border-l-transparent hover:bg-slate-50 hover:border-l-slate-200'}`}
              >
                {/* Category badge (compact) */}
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold flex-shrink-0 border whitespace-nowrap ${catColor(role.role_category)}`}>
                  {CATEGORY_OPTIONS.find(o => o.value === role.role_category)?.label ?? '—'}
                </span>

                {/* Name + code */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-700 truncate leading-tight">{role.role_name}</p>
                  <code className="text-[10px] text-slate-400 font-mono truncate block leading-tight">{role.role_code}</code>
                </div>

                {/* Toggle active — Material inline switch */}
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); toggleMutation.mutate(role.role_code) }}
                  disabled={toggleMutation.isPending}
                  title={role.is_active ? 'Deactivate' : 'Activate'}
                  className="flex-shrink-0 focus:outline-none"
                >
                  <div className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 ${role.is_active ? 'bg-green-500' : 'bg-slate-300'}`}>
                    <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ${role.is_active ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
                  </div>
                </button>

                {isSelected && <ChevronRight className="h-3.5 w-3.5 flex-shrink-0 text-indigo-400" />}
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Right: users for selected role ──────────────────────────── */}
      <div className="flex-1 card p-5 overflow-hidden flex flex-col border-t-2 border-t-violet-500">
        {selectedRole ? (
          <RoleUsersPanel
            key={selectedRole.role_code}
            role={selectedRole}
            onEdit={(r) => setModalRole(r)}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-4">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50 border border-indigo-100 flex items-center justify-center shadow-inner">
              <Users className="h-9 w-9 text-indigo-300 stroke-1" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-600 mb-1">No role selected</p>
              <p className="text-xs text-slate-400 max-w-[200px] leading-relaxed">
                Pick a role from the left panel to assign or remove users.
              </p>
            </div>
          </div>
        )}
      </div>

      {modalRole !== null && (
        <RoleFormModal role={modalRole || null} onClose={() => setModalRole(null)} />
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 3 — FORM ACCESS  (same logic as FormAccessMatrix, adapted for tab)
// ══════════════════════════════════════════════════════════════════════════════

function groupByModule(forms) {
  return forms.reduce((acc, f) => {
    const m = f.module_code || 'Other'
    if (!acc[m]) acc[m] = []
    acc[m].push(f)
    return acc
  }, {})
}


function PermToggle({ checked, colDef, onChange }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      title={checked ? `Revoke ${colDef.label}` : `Grant ${colDef.label}`}
      className={`w-8 h-8 rounded-lg border-2 flex items-center justify-center transition-all mx-auto
        ${checked
          ? colDef.badgeOn + ' shadow-sm'
          : 'border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50'}`}
    >
      {checked && <Check className="h-3.5 w-3.5" />}
    </button>
  )
}

function RoleFormPanel({ role, forms }) {
  const qc             = useQueryClient()
  const toast          = useGlobalToast()
  const [saveOk, setSaveOk] = useState(false)

  // Load the full permissions matrix — same source as the old Permissions page
  const { data: matrixData, isLoading } = useQuery({
    queryKey: ['permissions-matrix'],
    queryFn:  () => client.get('/permissions/matrix').then(r => r.data),
    enabled:  !!role,
  })

  // Load report access for this role
  const { data: reportAccess = [] } = useQuery({
    queryKey: ['role-report-access', role.role_code],
    queryFn:  () => client.get(`/admin/roles/${role.role_code}/report-access`).then(r => r.data),
    enabled:  !!role,
  })

  // All modules from cfg_modules — single source of truth shared across the app
  const { data: cfgModules = [] } = useQuery({
    queryKey: ['modules-all'],
    queryFn:  adminApi.getAllModules,
    staleTime: 60_000,
  })

  const [local,        setLocal]        = useState<any>({})
  const [localReports, setLocalReports] = useState<any>({})   // report id → can_run
  const [dirty,        setDirty]        = useState(false)

  // Seed form permissions from matrix
  useEffect(() => {
    const map: any = {}
    forms.forEach(f => { map[f.table_code] = EMPTY_PERMS() })
    const roleData = matrixData?.[role.role_code] ?? {}
    Object.entries(roleData).forEach(([form_code, perms]: [string, any]) => {
      if (map[form_code] !== undefined) {
        map[form_code] = {
          can_view:    !!perms.can_view,
          can_create:  !!perms.can_create,
          can_edit:    !!perms.can_edit,
          can_delete:  !!perms.can_delete,
          can_approve: !!perms.can_approve,
          can_export:  !!perms.can_export,
        }
      }
    })
    setLocal(map)
    setDirty(false)
  }, [matrixData, role.role_code, forms])

  // Seed report access state
  useEffect(() => {
    const map: any = {}
    reportAccess.forEach(r => { map[r.id] = r.can_run })
    setLocalReports(map)
  }, [reportAccess, role.role_code])

  // Bulk save — form permissions + report access in one click
  const saveMutation = useMutation({
    mutationFn: async () => {
      const formsPayload = Object.entries(local).map(([form_code, v]: [string, any]) => ({ form_code, ...v }))
      await client.put(`/permissions/roles/${role.role_code}`, { forms: formsPayload })
      const reportPayload = reportAccess.map(r => ({ report_id: r.id, can_run: !!localReports[r.id] }))
      await client.put(`/admin/roles/${role.role_code}/report-access`, { access: reportPayload })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['permissions-matrix'] })
      qc.invalidateQueries({ queryKey: ['role-report-access', role.role_code] })
      qc.invalidateQueries({ queryKey: ['my-reports'] })
      setDirty(false)
      setSaveOk(true)
      setTimeout(() => setSaveOk(false), 2500)
      toast(`Permissions saved for ${role.role_name}`, 'success')
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Failed to save permissions', 'error', 6000),
  })

  const toggleReport = (id) => {
    setLocalReports(prev => ({ ...prev, [id]: !prev[id] }))
    setDirty(true)
  }

  function toggle(formCode, field, value) {
    setLocal(prev => {
      const row = { ...prev[formCode] }
      if (field === 'can_view') {
        row.can_view = value
        // Revoking view removes all other permissions too
        if (!value) {
          row.can_create = row.can_edit = row.can_delete = row.can_approve = row.can_export = false
        }
      } else {
        row[field] = value
        if (value) row.can_view = true   // granting anything auto-grants View
      }
      return { ...prev, [formCode]: row }
    })
    setDirty(true)
  }

  // Bulk actions — always operate on visibleForms (respects active module filter)
  // Other modules' permissions are preserved in `local` and saved intact.
  const grantAll = () => {
    setLocal(prev => {
      const next = { ...prev }
      visibleForms.forEach(f => {
        next[f.table_code] = { can_view: true, can_create: true, can_edit: true, can_delete: true, can_approve: true, can_export: true }
      })
      return next
    })
    setDirty(true)
    const scope = moduleFilter && moduleFilter !== '__reports__' ? moduleFilter : 'all modules'
    toast(`All permissions granted for ${scope} — remember to save`, 'info')
  }

  const revokeAll = () => {
    setLocal(prev => {
      const next = { ...prev }
      visibleForms.forEach(f => { next[f.table_code] = EMPTY_PERMS() })
      return next
    })
    setDirty(true)
    const scope = moduleFilter && moduleFilter !== '__reports__' ? moduleFilter : 'all modules'
    toast(`All permissions revoked for ${scope} — remember to save`, 'warning')
  }

  // Grant / revoke one permission column across visible forms only
  const grantCol = (key) => {
    setLocal(prev => {
      const next = { ...prev }
      visibleForms.forEach(f => {
        const row = { ...next[f.table_code] }
        row[key] = true
        if (key !== 'can_view') row.can_view = true
        next[f.table_code] = row
      })
      return next
    })
    setDirty(true)
  }

  const revokeCol = (key) => {
    setLocal(prev => {
      const next = { ...prev }
      visibleForms.forEach(f => {
        const row = { ...next[f.table_code] }
        row[key] = false
        if (key === 'can_view') {
          row.can_create = row.can_edit = row.can_delete = row.can_approve = row.can_export = false
        }
        next[f.table_code] = row
      })
      return next
    })
    setDirty(true)
  }

  // ── Module filter ───────────────────────────────────────────────────────────
  const [moduleFilter, setModuleFilter] = useState('')   // '' = all modules

  // Module chips from cfg_modules — single source of truth, ordered by order_index.
  // Only show modules that actually have at least one form in the permission matrix.
  const formModuleCodes = useMemo(
    () => new Set(forms.map(f => f.module_code || 'Other')),
    [forms]
  )
  const modules = useMemo<any>(() => {
    // Use cfg_modules for name/icon/order; fall back to code-only for any
    // module_code present in forms but not yet in cfg_modules.
    const fromCfg = cfgModules
      .filter(m => formModuleCodes.has(m.module_code))
      .sort((a, b) => (a.order_index ?? 99) - (b.order_index ?? 99))
      .map(m => m.module_code)
    // Any leftover codes not in cfg_modules (shouldn't happen but guard anyway)
    const extra = [...formModuleCodes].filter(c => !fromCfg.includes(c)).sort()
    return [...fromCfg, ...extra]
  }, [cfgModules, formModuleCodes])

  // '__reports__' is the virtual key for the Reports filter chip
  const showForms   = !moduleFilter || moduleFilter !== '__reports__'
  const showReports = !moduleFilter || moduleFilter === '__reports__'

  // Forms visible in the table (respects module filter)
  const visibleForms = useMemo(
    () => (showForms && moduleFilter && moduleFilter !== '__reports__')
      ? forms.filter(f => (f.module_code || 'Other') === moduleFilter)
      : showForms ? forms : [],
    [forms, moduleFilter, showForms]
  )

  const grouped   = useMemo<any>(() => groupByModule(visibleForms), [visibleForms])

  // Counts
  const totalViewCount   = Object.values(local).filter((v: any) => v.can_view).length
  const visibleViewCount = visibleForms.filter(f => local[f.table_code]?.can_view).length

  if (isLoading) return (
    <div className="flex items-center justify-center h-full text-slate-400 gap-2">
      <Loader2 className="h-5 w-5 animate-spin" /> Loading…
    </div>
  )

  // Count granted permissions per form for the summary badge
  const grantedCount = (row) => PERM_COLS.filter(c => row[c.key]).length

  return (
    <div className="flex flex-col h-full">

      {/* ── Top bar: role identity + actions ── */}
      <div className="flex items-center justify-between mb-3 flex-shrink-0 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`px-3 py-1 rounded-lg text-xs font-bold border flex-shrink-0 ${catColor(role.role_category)}`}>
            {role.role_code}
          </span>
          <h2 className="text-sm font-semibold text-slate-800 leading-tight truncate">{role.role_name}</h2>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Unsaved changes pill */}
          {dirty && !saveMutation.isPending && (
            <span className="flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full font-medium animate-pulse">
              <AlertCircle className="h-3 w-3" /> Unsaved
            </span>
          )}

          <button onClick={grantAll}
            className="text-xs px-3 py-1.5 rounded-lg border border-indigo-200 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors font-medium">
            Grant
          </button>
          <button onClick={revokeAll}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-500 bg-white hover:bg-slate-50 transition-colors font-medium">
            Revoke
          </button>

          <button
            onClick={() => saveMutation.mutate()}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-semibold transition-all
              ${saveMutation.isPending
                ? 'bg-indigo-400 text-white cursor-wait'
                : saveOk
                  ? 'bg-green-600 hover:bg-green-700 text-white'
                  : dirty
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
              }`}
          >
            {saveMutation.isPending
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</>
              : saveOk
                ? <><CheckCircle className="h-3.5 w-3.5" /> Saved!</>
                : dirty
                  ? <><Save className="h-3.5 w-3.5" /> Save Changes</>
                  : <><Check className="h-3.5 w-3.5" /> Up to date</>
            }
          </button>
        </div>
      </div>

      {/* ── Module filter bar ── */}
      <div className="flex items-center gap-2 mb-2 flex-shrink-0">
        <span className="text-xs text-slate-400 flex-shrink-0">Module:</span>
        <select
          value={moduleFilter}
          onChange={e => setModuleFilter(e.target.value)}
          className="text-xs px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 cursor-pointer"
        >
          <option value="">All ({forms.length + reportAccess.length})</option>
          {modules.map(mod => {
            const formCount = forms.filter(f => (f.module_code || 'Other') === mod).length
            const meta      = cfgModules.find(m => m.module_code === mod)
            return <option key={mod} value={mod}>{meta?.module_name || mod} ({formCount})</option>
          })}
          {reportAccess.length > 0 && <option value="__reports__">Reports ({reportAccess.length}R)</option>}
        </select>
      </div>

      {/* ── Form permissions table ── */}
      <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 shadow-sm bg-white">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-white">
            <tr className="border-b-2 border-slate-200">
              {/* Form name column */}
              <th className="text-left px-4 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider border-r border-slate-100 w-44">
                Form
              </th>
              {/* Permission columns — each with color accent on top */}
              {PERM_COLS.map(col => {
                const Icon = col.icon
                const allGranted  = forms.length > 0 && forms.every(f => local[f.table_code]?.[col.key])
                const noneGranted = forms.every(f => !local[f.table_code]?.[col.key])
                return (
                  <th key={col.key}
                    className={`text-center px-1 py-0 border-t-2 ${col.headerBorder} w-[72px]`}>
                    <div className="py-2 flex flex-col items-center gap-0.5">
                      <Icon className={`h-3.5 w-3.5 ${col.headerIcon}`} />
                      <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">{col.label}</span>
                      <div className="flex gap-0.5 mt-1">
                        <button type="button" onClick={() => grantCol(col.key)} title={`Grant ${col.label} to all`}
                          disabled={allGranted}
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded transition-colors
                            ${allGranted ? 'text-slate-300 cursor-not-allowed' : 'text-green-700 hover:bg-green-100'}`}>
                          All
                        </button>
                        <span className="text-slate-200">|</span>
                        <button type="button" onClick={() => revokeCol(col.key)} title={`Revoke ${col.label} from all`}
                          disabled={noneGranted}
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded transition-colors
                            ${noneGranted ? 'text-slate-300 cursor-not-allowed' : 'text-red-500 hover:bg-red-50'}`}>
                          None
                        </button>
                      </div>
                    </div>
                  </th>
                )
              })}
              {/* Summary column */}
              <th className="text-center px-2 py-3 text-xs font-semibold text-slate-500 w-14 border-l border-slate-100">
                <span title="Number of permissions granted">✓</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(grouped).map(([module, moduleForms], gi) => (
              <React.Fragment key={`grp-${gi}-${module}`}>

                {/* Module section header — name from cfg_modules */}
                <tr className="bg-slate-700">
                  <td colSpan={PERM_COLS.length + 2}
                    className="px-4 py-1.5 text-[10px] font-bold text-slate-300 uppercase tracking-widest">
                    {(() => {
                      const m = cfgModules.find(x => x.module_code === module)
                      return m ? `${m.icon ? m.icon + ' ' : ''}${m.module_name}` : module
                    })()}
                  </td>
                </tr>

                {(moduleForms as any[]).map((f: any, fi: number) => {
                  const row   = local[f.table_code] ?? EMPTY_PERMS()
                  const count = grantedCount(row)
                  const isLast = fi === (moduleForms as any[]).length - 1
                  return (
                    <tr key={f.table_code}
                      className={`transition-colors hover:bg-slate-50 ${isLast ? 'border-b-2 border-slate-200' : 'border-b border-slate-100'} ${!row.can_view ? 'opacity-50' : ''}`}>

                      {/* Form name */}
                      <td className="px-4 py-2 border-r border-slate-100">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-medium text-slate-800 leading-tight">{f.display_name}</p>
                          {f.form_type === 'page' && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-50 text-violet-500 border border-violet-100 flex-shrink-0">
                              <FileCode2 className="h-2.5 w-2.5" />Page
                            </span>
                          )}
                        </div>
                        <code className="text-[10px] text-slate-400 font-mono">{f.table_code}</code>
                      </td>

                      {/* Permission toggles */}
                      {PERM_COLS.map(col => (
                        <td key={col.key} className="px-1 py-2 text-center">
                          <PermToggle
                            checked={!!row[col.key]}
                            colDef={col}
                            onChange={v => toggle(f.table_code, col.key, v)}
                          />
                        </td>
                      ))}

                      {/* Granted count badge */}
                      <td className="px-2 py-2 text-center border-l border-slate-100">
                        {count > 0 ? (
                          <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold
                            ${count === PERM_COLS.length
                              ? 'bg-green-100 text-green-700'
                              : count >= 3
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}>
                            {count}
                          </span>
                        ) : (
                          <span className="text-slate-300 text-xs font-medium">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}

              </React.Fragment>
            ))}

            {/* Unified Reports section — all reports regardless of module_code */}
            {showReports && reportAccess.length > 0 && (
              <React.Fragment>
                <tr className="bg-slate-700">
                  <td colSpan={PERM_COLS.length + 2}
                    className="px-4 py-1.5 text-[10px] font-bold text-slate-300 uppercase tracking-widest">
                    Reports
                  </td>
                </tr>
                {reportAccess.map((r, ri) => {
                  const on     = !!localReports[r.id]
                  const isLast = ri === reportAccess.length - 1
                  return (
                    <tr key={`report-${r.id}`}
                      className={`bg-indigo-50/50 hover:bg-indigo-50 transition-colors ${isLast ? 'border-b-2 border-indigo-200' : 'border-b border-indigo-100'}`}>
                      <td className="px-4 py-2.5 border-r border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-indigo-500 bg-indigo-100 px-1.5 py-0.5 rounded uppercase tracking-wide flex-shrink-0">
                            Report
                          </span>
                          <div>
                            <p className="text-sm font-medium text-indigo-900 leading-tight">{r.report_name}</p>
                            <code className="text-[10px] text-slate-400 font-mono mt-0.5 block">{r.report_code}</code>
                          </div>
                        </div>
                      </td>
                      <td colSpan={PERM_COLS.length} className="px-4 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => toggleReport(r.id)}
                          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                            on
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-500 border-slate-300 hover:border-indigo-300 hover:text-indigo-600'
                          }`}
                        >
                          {on ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                          {on ? 'Access Granted' : 'No Access'}
                        </button>
                      </td>
                      <td className="px-3 py-2 text-center border-l border-slate-100">
                        {on
                          ? <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">✓</span>
                          : <span className="text-slate-300 text-xs">—</span>
                        }
                      </td>
                    </tr>
                  )
                })}
              </React.Fragment>
            )}

          </tbody>
        </table>
      </div>

      {/* ── Footer: stats ── */}
      <div className="flex-shrink-0 flex items-center justify-between pt-2 mt-1 border-t border-slate-100 text-xs text-slate-400">
        <span>
          {moduleFilter && moduleFilter !== '__reports__' ? (
            <>
              <span className="font-semibold text-slate-600">{visibleViewCount}</span> of {visibleForms.length} forms visible in this module
              <span className="mx-1.5">·</span>
              <span className="font-semibold text-slate-600">{totalViewCount}</span> / {forms.length} total
            </>
          ) : (
            <>
              <span className="font-semibold text-slate-600">{totalViewCount}</span> of {forms.length} forms visible
            </>
          )}
        </span>
        {role.role_category && (
          <span className="font-medium text-slate-500 uppercase tracking-wide text-[10px]">{role.role_category}</span>
        )}
      </div>
    </div>
  )
}

function FormAccessTab() {
  const [selectedRoleCode, setSelectedRoleCode] = useState<any>(null)
  const [search, setSearch] = useState('')

  const { data: roles = [], isLoading: loadingRoles } = useQuery({
    queryKey: ['ac-roles'],
    queryFn:  () => client.get('/roles').then(r => r.data),
  })
  const { data: forms = [], isLoading: loadingForms } = useQuery({
    queryKey: ['form-access-forms'],
    queryFn:  () => client.get('/admin/form-access/forms').then(r => r.data),
  })

  const filteredRoles = useMemo<any>(() => {
    const q = search.toLowerCase()
    return roles.filter(r =>
      r.role_code.toLowerCase().includes(q) || r.role_name?.toLowerCase().includes(q)
    )
  }, [roles, search])

  const selectedRole = roles.find(r => r.role_code === selectedRoleCode) ?? null

  if (loadingRoles || loadingForms) return (
    <div className="flex items-center justify-center h-64 text-slate-400 gap-2">
      <Loader2 className="h-5 w-5 animate-spin" /> Loading…
    </div>
  )

  return (
    <div className="flex gap-4 h-full">

      {/* Left: role list */}
      <aside className="w-64 shrink-0 flex flex-col card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex-shrink-0">
          <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <Lock className="h-4 w-4 text-indigo-500" /> Select Role
          </p>
        </div>
        <div className="px-3 py-2 border-b border-slate-100 flex-shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              className="w-full pl-7 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="Search roles…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredRoles.map(role => {
            const isSelected = role.role_code === selectedRoleCode
            return (
              <button
                key={role.role_code}
                type="button"
                onClick={() => setSelectedRoleCode(role.role_code)}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 transition-colors
                  ${isSelected ? 'bg-indigo-50 border-l-2 border-l-indigo-500' : 'hover:bg-slate-50'}`}
              >
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold flex-shrink-0 border whitespace-nowrap ${catColor(role.role_category)}`}>
                  {CATEGORY_OPTIONS.find(o => o.value === role.role_category)?.label ?? '—'}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-700 truncate leading-tight">{role.role_name}</p>
                  <code className="text-[10px] text-slate-400 font-mono truncate block leading-tight">{role.role_code}</code>
                </div>
                <ChevronRight className={`h-3.5 w-3.5 flex-shrink-0 ${isSelected ? 'text-indigo-400' : 'text-slate-300'}`} />
              </button>
            )
          })}
        </div>
      </aside>

      {/* Right: form access panel */}
      <div className="flex-1 card p-5 overflow-hidden flex flex-col">
        {selectedRole ? (
          <RoleFormPanel key={selectedRole.role_code} role={selectedRole} forms={forms} />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-4">
            <div className="w-16 h-16 rounded-2xl bg-indigo-50 flex items-center justify-center">
              <Lock className="h-8 w-8 text-indigo-300 stroke-1.5" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-600">Select a role to configure permissions</p>
              <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                Choose a role from the left panel to see and edit its form-level permissions —
                View, Create, Edit, Delete, Approve and Export.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 max-w-sm justify-center">
              {PERM_COLS.map(col => {
                const Icon = col.icon
                return (
                  <span key={col.key} className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-md border font-medium ${col.badgeOff}`}>
                    <Icon className="h-3 w-3" /> {col.label}
                  </span>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// REPORT ACCESS PANEL PLACEHOLDER — REMOVED (now inline in FormAccessTab)
// ══════════════════════════════════════════════════════════════════════════════
function RoleReportPanel({ role }: any) {
  const qc = useQueryClient()

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ['role-report-access', role.role_code],
    queryFn:  () => client.get(`/admin/roles/${role.role_code}/report-access`).then(r => r.data),
  })

  const [local, setLocal] = useState<any>({})   // report_id → can_run (bool)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    const map: any = {}
    reports.forEach(r => { map[r.id] = r.can_run })
    setLocal(map)
    setDirty(false)
  }, [reports, role.role_code])

  const toggle = (id) => {
    setLocal(prev => ({ ...prev, [id]: !prev[id] }))
    setDirty(true)
  }

  const grantAll  = () => { const m: any = {}; reports.forEach(r => { m[r.id] = true  }); setLocal(m); setDirty(true) }
  const revokeAll = () => { const m: any = {}; reports.forEach(r => { m[r.id] = false }); setLocal(m); setDirty(true) }

  const saveMutation = useMutation({
    mutationFn: () => {
      const access = reports.map(r => ({ report_id: r.id, can_run: !!local[r.id] }))
      return client.put(`/admin/roles/${role.role_code}/report-access`, { access }).then(r => r.data)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['role-report-access', role.role_code] })
      qc.invalidateQueries({ queryKey: ['my-reports'] })
      setDirty(false)
    },
    onError: (e: any) => console.error('Report access save failed:', e.response?.data?.detail || e.message),
  })

  // Group reports by module
  const byModule = useMemo<any>(() => {
    const groups: any = {}
    reports.forEach(r => {
      const mod = r.module_code || 'General'
      if (!groups[mod]) groups[mod] = []
      groups[mod].push(r)
    })
    return groups
  }, [reports])

  const grantedCount = Object.values(local).filter(Boolean).length

  return (
    <div className="flex flex-col h-full">

      {/* Header */}
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <div>
          <div className="flex items-center gap-3">
            <span className={`text-xs px-2 py-0.5 rounded border font-bold ${catColor(role.role_category)}`}>
              {role.role_code}
            </span>
            <span className="text-base font-semibold text-slate-800">{role.role_name}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {grantedCount} of {reports.length} report{reports.length !== 1 ? 's' : ''} accessible
          </p>
        </div>
        <button
          onClick={() => saveMutation.mutate()}
          disabled={!dirty || saveMutation.isPending}
          className={`btn-primary flex items-center gap-1.5 ${(!dirty || saveMutation.isPending) ? 'opacity-40 cursor-not-allowed' : ''}`}
        >
          {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save
        </button>
      </div>

      {/* Bulk actions */}
      <div className="flex items-center gap-3 mb-3 flex-shrink-0 text-xs">
        <button onClick={grantAll}  className="text-green-600 hover:underline font-medium">Grant all</button>
        <span className="text-slate-300">|</span>
        <button onClick={revokeAll} className="text-red-500 hover:underline font-medium">Revoke all</button>
      </div>

      {/* Report list */}
      {isLoading ? (
        <div className="flex items-center justify-center h-32 text-slate-400 gap-2">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading…
        </div>
      ) : reports.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-32 text-slate-400 gap-2">
          <BarChart2 className="h-8 w-8 text-slate-200" />
          <p className="text-sm">No reports yet — create them in Report Builder first.</p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-5 pr-1">
          {Object.entries(byModule).map(([mod, reps]) => (
            <div key={mod}>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 px-1">{mod}</p>
              <div className="space-y-1.5">
                {(reps as any[]).map((r: any) => {
                  const on = !!local[r.id]
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => toggle(r.id)}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl border text-left transition-all ${
                        on
                          ? 'bg-indigo-50 border-indigo-300 shadow-sm'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 border transition-colors ${
                        on ? 'bg-indigo-600 border-indigo-600' : 'bg-white border-slate-300'
                      }`}>
                        {on && <Check className="h-3 w-3 text-white" />}
                      </div>
                      <BarChart2 className={`h-4 w-4 flex-shrink-0 ${on ? 'text-indigo-500' : 'text-slate-300'}`} />
                      <span className={`flex-1 text-sm font-medium ${on ? 'text-indigo-800' : 'text-slate-600'}`}>
                        {r.report_name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">{r.report_code}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ReportAccessTab() {
  const [selectedRoleCode, setSelectedRoleCode] = useState<any>(null)
  const [search, setSearch] = useState('')

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['ac-roles'],
    queryFn:  () => client.get('/roles').then(r => r.data),
  })

  const filteredRoles = useMemo<any>(() => {
    const q = search.toLowerCase()
    return roles.filter(r =>
      r.role_code.toLowerCase().includes(q) || r.role_name?.toLowerCase().includes(q)
    )
  }, [roles, search])

  const selectedRole = roles.find(r => r.role_code === selectedRoleCode) ?? null

  return (
    <div className="flex gap-4 h-full">

      {/* Left: role picker */}
      <aside className="w-64 shrink-0 flex flex-col card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex-shrink-0">
          <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <BarChart2 className="h-4 w-4 text-indigo-500" /> Select Role
          </p>
        </div>
        <div className="px-3 py-2 border-b border-slate-100 flex-shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              className="w-full pl-7 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="Search roles…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {isLoading ? (
            <div className="p-6 text-center text-slate-400 text-sm">Loading…</div>
          ) : filteredRoles.map(role => {
            const isSelected = role.role_code === selectedRoleCode
            return (
              <button
                key={role.role_code}
                type="button"
                onClick={() => setSelectedRoleCode(role.role_code)}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 transition-colors
                  ${isSelected ? 'bg-indigo-50 border-l-2 border-l-indigo-500' : 'hover:bg-slate-50'}`}
              >
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold flex-shrink-0 border whitespace-nowrap ${catColor(role.role_category)}`}>
                  {CATEGORY_OPTIONS.find(o => o.value === role.role_category)?.label ?? '—'}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-700 truncate leading-tight">{role.role_name}</p>
                  <code className="text-[10px] text-slate-400 font-mono truncate block leading-tight">{role.role_code}</code>
                </div>
                <ChevronRight className={`h-3.5 w-3.5 flex-shrink-0 ${isSelected ? 'text-indigo-400' : 'text-slate-300'}`} />
              </button>
            )
          })}
        </div>
      </aside>

      {/* Right: report toggle panel */}
      <div className="flex-1 card p-5 overflow-hidden flex flex-col">
        {selectedRole ? (
          <RoleReportPanel key={selectedRole.role_code} role={selectedRole} />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-4">
            <div className="w-16 h-16 rounded-2xl bg-indigo-50 flex items-center justify-center">
              <BarChart2 className="h-8 w-8 text-indigo-300 stroke-1.5" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-600">Select a role to manage report access</p>
              <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                Choose a role from the left to grant or revoke access to specific reports.
                Only granted reports appear in that role's user sidebar.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN EXPORT
// ══════════════════════════════════════════════════════════════════════════════

// ─── Tool permissions ─────────────────────────────────────────────────────────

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

function ToolsTab() {
  const toast = useGlobalToast()
  const qc    = useQueryClient()
  const [selectedUser, setSelectedUser] = useState<any>(null)
  const [search, setSearch]             = useState('')
  const [selected, setSelected]         = useState(new Set())
  const [dirty, setDirty]               = useState(false)

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['ac-users'],
    queryFn:  usersApi.list,
  })

  const developers = useMemo(
    () => users.filter(u => !u.is_superuser && u.user_type === 'DEVELOPER'),
    [users]
  )

  const filtered = developers.filter(u =>
    !search ||
    u.full_name.toLowerCase().includes(search.toLowerCase()) ||
    u.login_id.toLowerCase().includes(search.toLowerCase())
  )

  const { data: toolCodes = [], isLoading: toolsLoading } = useQuery({
    queryKey: ['user-tools', selectedUser?.id],
    queryFn:  () => client.get(`/platform/users/${selectedUser.id}/tools`).then(r => r.data),
    enabled:  !!selectedUser,
  })

  useEffect(() => {
    setSelected(new Set(toolCodes))
    setDirty(false)
  }, [toolCodes, selectedUser?.id])

  const toggle = code => {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(code) ? next.delete(code) : next.add(code)
      return next
    })
    setDirty(true)
  }

  const toggleGroup = tools => {
    const codes = tools.map(t => t.code)
    const allOn = codes.every(c => selected.has(c))
    setSelected(prev => {
      const next = new Set(prev)
      codes.forEach(c => allOn ? next.delete(c) : next.add(c))
      return next
    })
    setDirty(true)
  }

  const saveMut = useMutation({
    mutationFn: () => client.put(`/platform/users/${selectedUser.id}/tools`, [...selected]).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ac-users'] })
      qc.invalidateQueries({ queryKey: ['user-tools', selectedUser.id] })
      toast('Tool permissions saved', 'success')
      setDirty(false)
    },
    onError: (e: any) => toast(e.response?.data?.detail || 'Save failed', 'error'),
  })

  const initials = name => name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className="flex h-full gap-0 rounded-xl overflow-hidden border border-slate-200 shadow-sm">
      {/* Left — developer user list */}
      <div className="w-72 flex-shrink-0 flex flex-col border-r border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-100 flex-shrink-0">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Developers</p>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search developers…"
              className="w-full pl-8 pr-3 h-8 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex justify-center items-center h-24"><Loader2 className="h-5 w-5 text-indigo-400 animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-10">No developer users found</p>
          ) : filtered.map(u => {
            const isActive = selectedUser?.id === u.id
            return (
              <button key={u.id} onClick={() => { setSelectedUser(u); setDirty(false) }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors border-b border-slate-50
                  ${isActive ? 'bg-indigo-50 border-l-2 border-l-indigo-500' : 'hover:bg-slate-50'}`}>
                <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-white text-xs font-bold"
                  style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                  {initials(u.full_name)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium truncate ${isActive ? 'text-indigo-700' : 'text-slate-800'}`}>{u.full_name}</p>
                  <p className="text-[11px] text-slate-400 truncate">{u.login_id}</p>
                </div>
                <span className="text-[10px] font-semibold text-slate-400 flex-shrink-0">
                  {u.user_type === 'DEVELOPER' && (u.roles?.length > 0 || true)
                    ? <span className="bg-slate-100 px-1.5 py-0.5 rounded-full">{(toolCodes.length && selectedUser?.id === u.id) ? `${selected.size}t` : ''}</span>
                    : null}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Right — tool permission grid */}
      <div className="flex-1 flex flex-col overflow-hidden bg-slate-50">
        {!selectedUser ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <Wrench className="h-12 w-12 text-slate-200 mb-3 stroke-1" />
            <p className="text-slate-400 text-sm font-medium">Select a developer</p>
            <p className="text-slate-300 text-xs mt-1">to configure their admin tool access</p>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 bg-white flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
                  style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                  {initials(selectedUser.full_name)}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">{selectedUser.full_name}</h2>
                  <p className="text-xs text-slate-400">{selectedUser.login_id} · {selected.size} of {ALL_TOOLS.length} tools enabled</p>
                </div>
              </div>
              <button onClick={() => saveMut.mutate()} disabled={!dirty || saveMut.isPending}
                className={`flex items-center gap-1.5 px-4 h-8 text-xs font-semibold rounded-lg transition-colors
                  ${dirty ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'bg-slate-100 text-slate-400 cursor-not-allowed'}`}>
                {saveMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save
              </button>
            </div>

            {/* Tool grid */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {toolsLoading ? (
                <div className="flex justify-center items-center h-24"><Loader2 className="h-5 w-5 text-indigo-400 animate-spin" /></div>
              ) : TOOL_GROUPS.map(g => {
                const allOn = g.tools.every(t => selected.has(t.code))
                return (
                  <div key={g.label}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.15em]">{g.label}</span>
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
                              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'}`}>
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
          </>
        )}
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 5 — HISTORY  (dedicated access-control audit trail)
// ══════════════════════════════════════════════════════════════════════════════

const AC_ACTION_META = {
  ROLE_CREATED:           { label: 'Role created',       cls: 'bg-green-100 text-green-700'   },
  ROLE_UPDATED:           { label: 'Role updated',       cls: 'bg-blue-100 text-blue-700'     },
  ROLE_ACTIVATED:         { label: 'Role activated',     cls: 'bg-green-100 text-green-700'   },
  ROLE_DEACTIVATED:       { label: 'Role deactivated',   cls: 'bg-slate-100 text-slate-600'   },
  USER_ASSIGNED_TO_ROLE:  { label: 'User → role',        cls: 'bg-indigo-100 text-indigo-700' },
  USER_REMOVED_FROM_ROLE: { label: 'User ✕ role',        cls: 'bg-amber-100 text-amber-700'   },
  PERMISSION_GRANTED:     { label: 'Permission granted', cls: 'bg-green-100 text-green-700'   },
  PERMISSION_UPDATED:     { label: 'Permission updated', cls: 'bg-blue-100 text-blue-700'     },
  PERMISSION_REVOKED:     { label: 'Permission revoked', cls: 'bg-red-100 text-red-700'       },
  USER_CREATED:           { label: 'User created',       cls: 'bg-green-100 text-green-700'   },
  USER_UPDATED:           { label: 'User updated',       cls: 'bg-blue-100 text-blue-700'     },
  USER_ACTIVATED:         { label: 'User activated',     cls: 'bg-green-100 text-green-700'   },
  USER_DEACTIVATED:       { label: 'User deactivated',   cls: 'bg-slate-100 text-slate-600'   },
  PASSWORD_RESET:         { label: 'Password reset',     cls: 'bg-amber-100 text-amber-700'   },
}

function HistoryDetails({ h }) {
  const d = h.details
  if (h.target_code) {
    return <span className="text-slate-600">{h.target_name || h.target_code}{h.target_name ? <span className="text-slate-400 font-mono ml-1">({h.target_code})</span> : null}</span>
  }
  if (d?.changes && typeof d.changes === 'object') {
    const keys = Object.keys(d.changes)
    if (keys.length === 0) return <span className="text-slate-300">—</span>
    return (
      <div className="flex flex-wrap gap-1">
        {keys.map(k => (
          <span key={k} className="text-[11px] bg-slate-100 rounded px-1.5 py-0.5 text-slate-600">
            <span className="font-mono">{k}</span>: {String(d.changes[k].from ?? '∅')} → {String(d.changes[k].to ?? '∅')}
          </span>
        ))}
      </div>
    )
  }
  if (d?.before || d?.after) {
    const fmt = (a) => (a && a.length ? a.map(x => x.replace('can_', '')).join(', ') : '—')
    return (
      <span className="text-[11px] text-slate-600">
        <span className="text-slate-400">{fmt(d.before)}</span> → <strong>{fmt(d.after)}</strong>
      </span>
    )
  }
  return <span className="text-slate-300">—</span>
}

function HistoryTab() {
  const [entityType, setEntityType] = useState('')
  const [search, setSearch]         = useState('')
  const [range, setRange]           = useState({ from: '', to: '' })

  const params = {
    ...(entityType ? { entity_type: entityType } : {}),
    ...(search ? { search } : {}),
    ...(range.from ? { date_from: range.from } : {}),
    ...(range.to ? { date_to: range.to } : {}),
  }

  const { data: rows = [], isLoading, refetch } = useQuery({
    queryKey: ['ac-history', params],
    queryFn:  () => client.get('/access-control/history', { params }).then(r => r.data),
  })

  const ENTITY_TABS = [
    { v: '',           label: 'All' },
    { v: 'ROLE',       label: 'Roles' },
    { v: 'USER',       label: 'Users' },
    { v: 'PERMISSION', label: 'Permissions' },
  ]

  return (
    <div className="flex flex-col h-full gap-3">
      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap flex-shrink-0">
        <div className="flex items-center gap-1">
          {ENTITY_TABS.map(t => (
            <button key={t.v || 'all'} onClick={() => setEntityType(t.v)}
              className={`text-xs px-3 py-1.5 rounded-lg border font-semibold transition-colors
                ${entityType === t.v ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-500 border-slate-200 hover:border-indigo-400'}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search role / user / form…"
            className="pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg w-60 focus:outline-none focus:ring-2 focus:ring-indigo-300" />
        </div>
        <DateRangeFilter from={range.from} to={range.to} onChange={setRange}
          onReset={() => setRange({ from: '', to: '' })} />
        <button onClick={() => refetch()} className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-400 transition-colors">
          <RefreshCw className="h-4 w-4" />
        </button>
        <span className="text-xs text-slate-400 ml-auto">{rows.length} events</span>
      </div>

      {/* Table */}
      <div className="card overflow-hidden flex flex-col flex-1 min-h-0">
        {isLoading ? (
          <div className="p-8 text-center text-slate-400 text-sm flex items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading history…
          </div>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-slate-400 text-sm">No history events for the current filters</p>
        ) : (
          <div className="flex-1 overflow-y-auto min-h-0">
            <table className="min-w-full">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-50 border-b-2 border-slate-200">
                  {['When', 'Action', 'Subject', 'Detail', 'By'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(h => {
                  const meta = AC_ACTION_META[h.action] || { label: h.action, cls: 'bg-slate-100 text-slate-600' }
                  return (
                    <tr key={h.id} className="hover:bg-indigo-50/40 transition-colors">
                      <td className="px-4 py-2.5 whitespace-nowrap text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3 text-slate-300" />
                          {h.created_at ? new Date(h.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${meta.cls}`}>{meta.label}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="text-sm text-slate-800 leading-tight">{h.entity_name || h.entity_code || '—'}</p>
                        {h.entity_code && h.entity_name && <p className="text-[10px] font-mono text-slate-400">{h.entity_code}</p>}
                      </td>
                      <td className="px-4 py-2.5 max-w-sm"><HistoryDetails h={h} /></td>
                      <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{h.performed_by_name || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default function AccessControl() {
  const [tab, setTab] = useState('users')

  return (
    <ToastProvider>
      <div className="flex flex-col h-screen overflow-hidden">
        {/* Gradient hero header */}
        <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-2.5 flex-shrink-0 shadow-md">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                <Shield className="h-5 w-5 text-white/80" /> Access Control
              </h1>
              <p className="text-indigo-200 text-xs mt-0.5">Manage users, roles, and form permissions</p>
            </div>
            <div className="flex items-center gap-2">
              <TourButton pageKey="access" />
              <TabBar active={tab} onChange={setTab} />
            </div>
          </div>
        </div>

        {/* Tab content — fills all remaining vertical space */}
        <div className={`flex-1 min-h-0 bg-slate-50 ${tab === 'tools' ? 'p-4' : 'px-6 py-4'}`}>
          {tab === 'users'   && <UsersTab />}
          {tab === 'roles'   && <RolesTab />}
          {tab === 'access'  && <FormAccessTab />}
          {tab === 'tools'   && <div className="h-full"><ToolsTab /></div>}
          {tab === 'history' && <HistoryTab />}
        </div>
      </div>
    </ToastProvider>
  )
}
