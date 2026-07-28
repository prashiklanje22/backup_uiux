import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Edit2, X, Loader2, Check, Shield } from 'lucide-react'
import client from '../../core/api/client'

const CATEGORY_OPTIONS = [
  { value: 'ADMIN',     label: 'Admin',     color: 'bg-purple-100 text-purple-700' },
  { value: 'MAKER',     label: 'Maker',     color: 'bg-blue-100 text-blue-700' },
  { value: 'CHECKER',   label: 'Checker',   color: 'bg-indigo-100 text-indigo-700' },
  { value: 'APPROVER',  label: 'Approver',  color: 'bg-green-100 text-green-700' },
  { value: 'AUDITOR',   label: 'Auditor',   color: 'bg-amber-100 text-amber-700' },
  { value: 'VIEW_ONLY', label: 'View Only', color: 'bg-slate-100 text-slate-600' },
]

function categoryBadge(cat) {
  const found = CATEGORY_OPTIONS.find(o => o.value === cat)
  if (!found) return <span className="text-xs text-slate-300">—</span>
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${found.color}`}>
      {found.label}
    </span>
  )
}

// ─── Role Form Modal ──────────────────────────────────────────────────────────

function RoleModal({ role, onClose }) {
  const qc = useQueryClient()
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['roles'] })
      onClose()
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Failed to save role'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.role_code.trim()) return alert('Role code is required')
    if (!form.role_name.trim()) return alert('Role name is required')
    const rawCode = form.role_code.trim().toUpperCase().replace(/\s+/g, '_')
    const finalCode = rawCode.startsWith('role_') ? rawCode : `role_${rawCode}`
    mutation.mutate({
      role_code:     finalCode,
      role_name:     form.role_name.trim(),
      role_category: form.role_category,
      description:   form.description.trim() || null,
    })
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h3 className="font-semibold text-slate-800">{isEdit ? 'Edit Role' : 'New Role'}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Role Code *</label>
              {isEdit ? (
                <>
                  <input className="input font-mono bg-slate-50" value={form.role_code} disabled />
                  <p className="text-xs text-slate-400 mt-0.5">Code cannot be changed</p>
                </>
              ) : (
                <div className="flex items-center">
                  <span className="px-2.5 py-2 text-xs font-mono font-semibold text-indigo-600 bg-indigo-50 border border-r-0 border-indigo-200 rounded-l-lg select-none">
                    role_
                  </span>
                  <input
                    className="input font-mono uppercase rounded-l-none border-l-0 flex-1"
                    value={form.role_code.replace(/^role_/i, '')}
                    onChange={e => set('role_code', e.target.value.toUpperCase().replace(/^ROLE_/i, ''))}
                    placeholder="FINANCE_TEAM"
                    required
                  />
                </div>
              )}
            </div>
            <div>
              <label className="label">Category *</label>
              <select
                className="input"
                value={form.role_category}
                onChange={e => set('role_category', e.target.value)}
              >
                {CATEGORY_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label">Role Name *</label>
            <input
              className="input"
              value={form.role_name}
              onChange={e => set('role_name', e.target.value)}
              placeholder="e.g. Budget Maker"
              required
            />
          </div>

          <div>
            <label className="label">Description</label>
            <textarea
              className="input resize-none"
              rows={2}
              value={form.description}
              onChange={e => set('description', e.target.value)}
              placeholder="Optional description"
            />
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

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function RolesAdmin() {
  const qc = useQueryClient()
  const [modalRole, setModalRole] = useState<any>(null)  // null=closed, false=new, obj=edit
  const [search, setSearch] = useState('')

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['roles'],
    queryFn: () => client.get('/roles').then(r => r.data),
  })

  const toggleMutation = useMutation({
    mutationFn: (code: any) => client.put(`/roles/${code}/toggle`).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['roles'] }),
    onError: (e: any) => alert(e.response?.data?.detail || 'Failed'),
  })

  const filtered = roles.filter(r =>
    !search ||
    r.role_code.toLowerCase().includes(search.toLowerCase()) ||
    r.role_name.toLowerCase().includes(search.toLowerCase())
  )

  // Group by category
  const grouped = CATEGORY_OPTIONS.map(cat => ({
    ...cat,
    roles: filtered.filter(r => r.role_category === cat.value),
  })).filter(g => g.roles.length > 0)

  // Uncategorized
  const uncategorized = filtered.filter(r => !r.role_category)

  return (
    <div className="min-h-full">
      <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4 sm:px-6 py-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Roles</h1>
            <p className="text-indigo-200 text-sm mt-1">Define roles and their categories</p>
          </div>
          <button onClick={() => setModalRole(false)} className="bg-white text-indigo-700 hover:bg-indigo-50 px-4 py-2 rounded-lg text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> New Role
          </button>
        </div>
      </div>
      <div className="p-3 sm:p-6 space-y-6">

      {/* Category legend */}
      <div className="flex flex-wrap gap-2">
        {CATEGORY_OPTIONS.map(o => (
          <span key={o.value} className={`text-xs px-2.5 py-1 rounded-full font-medium ${o.color}`}>
            {o.label}
          </span>
        ))}
      </div>

      {/* Search */}
      <input
        className="input sm:w-64"
        placeholder="Search roles..."
        value={search}
        onChange={e => setSearch(e.target.value)}
      />

      {/* Role table */}
      {isLoading ? (
        <div className="card p-8 text-center text-slate-400 text-sm">Loading roles…</div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Role Code</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Role Name</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Category</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Description</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-center">Active</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400 text-sm">No roles found</td></tr>
              ) : filtered.map(role => (
                <tr key={role.role_code} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <code className="text-xs bg-slate-100 px-2 py-0.5 rounded font-mono text-slate-700">
                      {role.role_code}
                    </code>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-sm font-medium text-slate-800">{role.role_name}</p>
                  </td>
                  <td className="px-4 py-3">
                    {categoryBadge(role.role_category)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs text-slate-500 max-w-xs truncate">{role.description || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => toggleMutation.mutate(role.role_code)}
                      disabled={toggleMutation.isPending}
                      className={`text-xs px-2 py-0.5 rounded-full font-medium transition-colors ${
                        role.is_active
                          ? 'bg-green-100 text-green-700 hover:bg-green-200'
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                      }`}
                    >
                      {role.is_active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => setModalRole(role)}
                      className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {modalRole !== null && (
        <RoleModal role={modalRole || null} onClose={() => setModalRole(null)} />
      )}
      </div>
    </div>
  )
}
