import React, { useState, useMemo, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Shield, Check, X, Loader2, Search, ChevronRight, Users } from 'lucide-react'
import client from '../../core/api/client'

// ─── API ──────────────────────────────────────────────────────────────────────

const api = {
  listRoles:      ()           => client.get('/roles').then(r => r.data),
  listForms:      ()           => client.get('/admin/form-access/forms').then(r => r.data),
  getRoleAccess:  (roleCode)   => client.get(`/admin/roles/${roleCode}/form-access`).then(r => r.data),
  saveRoleAccess: (roleCode, a)=> client.put(`/admin/roles/${roleCode}/form-access`, { access: a }).then(r => r.data),
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function groupByModule(forms) {
  return forms.reduce((acc, f) => {
    const m = f.module_code || 'Other'
    if (!acc[m]) acc[m] = []
    acc[m].push(f)
    return acc
  }, {})
}

const CATEGORY_OPTIONS = [
  { value: 'ADMIN',     label: 'Admin',     color: 'bg-purple-100 text-purple-700 border-purple-200' },
  { value: 'MAKER',     label: 'Maker',     color: 'bg-blue-100 text-blue-700 border-blue-200' },
  { value: 'CHECKER',   label: 'Checker',   color: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
  { value: 'APPROVER',  label: 'Approver',  color: 'bg-green-100 text-green-700 border-green-200' },
  { value: 'AUDITOR',   label: 'Auditor',   color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'VIEW_ONLY', label: 'View Only', color: 'bg-slate-100 text-slate-600 border-slate-200' },
]

function catColor(cat) {
  return CATEGORY_OPTIONS.find(o => o.value === cat)?.color ?? 'bg-slate-100 text-slate-600 border-slate-200'
}

function catLabel(cat) {
  return CATEGORY_OPTIONS.find(o => o.value === cat)?.label ?? '—'
}

// ─── Toggle cell ──────────────────────────────────────────────────────────────

function Toggle({ checked, onChange, color }) {
  const colors = {
    indigo: 'bg-indigo-100 text-indigo-700 border-indigo-300',
    green:  'bg-green-100 text-green-700 border-green-300',
    amber:  'bg-amber-100 text-amber-700 border-amber-300',
  }
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-all
        ${checked ? colors[color] : 'bg-slate-50 text-slate-300 border-slate-200 hover:border-slate-300'}`}
    >
      {checked ? <Check className="h-3.5 w-3.5" /> : <X className="h-3 w-3" />}
    </button>
  )
}

// ─── Right panel: forms for one role ─────────────────────────────────────────

function RoleFormPanel({ role, forms }) {
  const qc = useQueryClient()

  const { data: accessRows = [], isLoading } = useQuery({
    queryKey: ['role-form-access', role.role_code],
    queryFn:  () => api.getRoleAccess(role.role_code),
    enabled:  !!role,
  })

  // local state: form_code → { can_view, can_create, can_edit }
  const [local, setLocal] = useState<Record<string, any>>({})
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    const map: any = {}
    forms.forEach(f => { map[f.table_code] = { can_view: false, can_create: false, can_edit: false } })
    accessRows.forEach(r => {
      map[r.form_code] = { can_view: !!r.can_view, can_create: !!r.can_create, can_edit: !!r.can_edit }
    })
    setLocal(map)
    setDirty(false)
  }, [accessRows, role.role_code, forms])

  const saveMutation = useMutation({
    mutationFn: () => {
      const access = Object.entries(local)
        .filter(([, v]) => v.can_view || v.can_create || v.can_edit)
        .map(([form_code, v]) => ({ form_code, ...v }))
      return api.saveRoleAccess(role.role_code, access)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['role-form-access', role.role_code] })
      qc.invalidateQueries({ queryKey: ['form-access-roles'] })
      setDirty(false)
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Save failed'),
  })

  function toggle(formCode, field, value) {
    setLocal(prev => {
      const row = { ...prev[formCode] }
      if (field === 'can_view') {
        row.can_view = value
        if (!value) { row.can_create = false; row.can_edit = false }
      } else {
        row[field] = value
        if (value) row.can_view = true
      }
      return { ...prev, [formCode]: row }
    })
    setDirty(true)
  }

  const grantAll  = () => { const m: any = {}; forms.forEach(f => { m[f.table_code] = { can_view: true, can_create: true, can_edit: true } }); setLocal(m); setDirty(true) }
  const revokeAll = () => { const m: any = {}; forms.forEach(f => { m[f.table_code] = { can_view: false, can_create: false, can_edit: false } }); setLocal(m); setDirty(true) }

  const grouped = useMemo<any>(() => groupByModule(forms), [forms])
  const viewCount = Object.values(local).filter(v => v.can_view).length

  if (isLoading) return (
    <div className="flex items-center justify-center h-full text-slate-400 gap-2">
      <Loader2 className="h-5 w-5 animate-spin" /> Loading…
    </div>
  )

  return (
    <div className="flex flex-col h-full">

      {/* Header */}
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <div className="flex items-center gap-3">
          <span className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${catColor(role.role_category)}`}>
            {role.role_name}
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-800">{role.role_name}</h2>
            <p className="text-xs text-slate-400">
              {viewCount} of {forms.length} forms accessible
              {role.role_category && <> · category: <span className="font-medium">{role.role_category}</span></>}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={grantAll}  className="text-xs text-indigo-600 hover:underline">Grant all</button>
          <span className="text-slate-300 text-xs">|</span>
          <button onClick={revokeAll} className="text-xs text-slate-500 hover:underline">Revoke all</button>
          <button
            onClick={() => saveMutation.mutate()}
            disabled={!dirty || saveMutation.isPending}
            className="btn-primary flex items-center gap-1.5 disabled:opacity-40 ml-2"
          >
            {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save
          </button>
        </div>
      </div>

      {saveMutation.isSuccess && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-green-50 border border-green-200 text-green-700 text-xs flex-shrink-0">
          ✓ Access saved — users with role <strong>{role.role_code}</strong> will see updated forms on next login
        </div>
      )}

      {/* How it works note */}
      <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs flex-shrink-0">
        <Shield className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
        <span>
          Toggle <strong>View</strong> to show/hide a form in the sidebar for this role.
          <strong> Create</strong> / <strong>Edit</strong> control form-level write permissions.
          Assign this role to users via <strong>Admin → Users</strong>.
        </span>
      </div>

      {/* Form table */}
      <div className="flex-1 overflow-y-auto card">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Form</th>
              <th className="text-center px-3 py-2.5 text-xs font-semibold text-slate-500 w-24">
                <div>View</div>
                <div className="font-normal text-[10px] text-slate-400">Show in sidebar</div>
              </th>
              <th className="text-center px-3 py-2.5 text-xs font-semibold text-slate-500 w-24">
                <div>Create</div>
                <div className="font-normal text-[10px] text-slate-400">New records</div>
              </th>
              <th className="text-center px-3 py-2.5 text-xs font-semibold text-slate-500 w-24">
                <div>Edit</div>
                <div className="font-normal text-[10px] text-slate-400">Modify records</div>
              </th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(grouped).map(([module, moduleForms]: [string, any], gi: number) => (
              <React.Fragment key={`grp-${gi}-${module}`}>
                <tr>
                  <td colSpan={4} className="px-4 py-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-widest bg-slate-50 border-y border-slate-200">
                    {module}
                  </td>
                </tr>
                {moduleForms.map(f => {
                  const row = local[f.table_code] || { can_view: false, can_create: false, can_edit: false }
                  return (
                    <tr key={f.table_code} className={`border-b border-slate-50 transition-colors hover:bg-slate-50/50 ${row.can_view ? '' : 'opacity-50'}`}>
                      <td className="px-4 py-2.5">
                        <p className="text-sm font-medium text-slate-800">{f.display_name}</p>
                        <code className="text-[10px] text-slate-400 font-mono">{f.table_code}</code>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex justify-center">
                          <Toggle checked={row.can_view}   onChange={v => toggle(f.table_code, 'can_view',   v)} color="indigo" />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex justify-center">
                          <Toggle checked={row.can_create} onChange={v => toggle(f.table_code, 'can_create', v)} color="green"  />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex justify-center">
                          <Toggle checked={row.can_edit}   onChange={v => toggle(f.table_code, 'can_edit',   v)} color="amber"  />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function FormAccessMatrix() {
  const [selectedRoleCode, setSelectedRoleCode] = useState<any>(null)
  const [search, setSearch] = useState('')

  const { data: roles = [], isLoading: loadingRoles } = useQuery({
    queryKey: ['form-access-roles'],
    queryFn:  api.listRoles,
  })
  const { data: forms = [], isLoading: loadingForms } = useQuery({
    queryKey: ['form-access-forms'],
    queryFn:  api.listForms,
  })

  const filteredRoles = useMemo<any>(() => {
    const q = search.toLowerCase()
    return roles.filter(r =>
      r.role_code.toLowerCase().includes(q) ||
      r.role_name?.toLowerCase().includes(q)
    )
  }, [roles, search])

  const selectedRole = roles.find(r => r.role_code === selectedRoleCode) ?? null

  if (loadingRoles || loadingForms) return (
    <div className="flex items-center justify-center h-64 text-slate-400 gap-2">
      <Loader2 className="h-5 w-5 animate-spin" /> Loading…
    </div>
  )

  return (
    <div className="flex h-[calc(100vh-3.5rem)] overflow-hidden">

      {/* ── Left: role list ─────────────────────────────────────── */}
      <aside className="w-64 shrink-0 flex flex-col border-r border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-200">
          <h1 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Shield className="h-4 w-4 text-indigo-600" /> Form Access
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">Assign forms to each role</p>
        </div>

        {/* Search */}
        <div className="px-3 py-2 border-b border-slate-100">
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

        <div className="flex-1 overflow-y-auto">
          {filteredRoles.map(role => {
            const isSelected = role.role_code === selectedRoleCode
            return (
              <button
                key={role.role_code}
                type="button"
                onClick={() => setSelectedRoleCode(role.role_code)}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 border-b border-slate-100 transition-colors
                  ${isSelected ? 'bg-indigo-50 border-l-2 border-l-indigo-500' : 'hover:bg-slate-50'}`}
              >
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold flex-shrink-0 border whitespace-nowrap ${catColor(role.role_category)}`}>
                  {catLabel(role.role_category)}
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

        {/* Footer hint */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50">
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Assign roles to users via <strong>Admin → Users</strong>.
            Forms become visible in the sidebar on the user's next login.
          </p>
        </div>
      </aside>

      {/* ── Right: form access panel ──────────────────────────── */}
      <main className="flex-1 overflow-hidden flex flex-col p-5">
        {selectedRole ? (
          <RoleFormPanel
            key={selectedRole.role_code}
            role={selectedRole}
            forms={forms}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3">
            <Users className="h-12 w-12 stroke-1" />
            <p className="text-sm font-medium">Select a role to configure its form access</p>
            <p className="text-xs text-slate-300 text-center max-w-xs">
              Assign forms to a role here, then assign that role to users in Admin → Users.
              Users will see their accessible forms in the sidebar after logging in.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
