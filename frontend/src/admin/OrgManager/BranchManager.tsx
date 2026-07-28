import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import client from '../../core/api/client'
import {
  Plus, Edit2, Trash2, X, Loader2, CheckCircle, XCircle, GitBranch, Building2,
} from 'lucide-react'

// ─── API helpers ──────────────────────────────────────────────────────────────
const entityApi = {
  list: () => client.get('/entity/').then(r => r.data),
}
const branchApi = {
  list:   (entityId) => client.get('/branch/', { params: entityId ? { entity_id: entityId } : {} }).then(r => r.data),
  create: (data)     => client.post('/branch/', data).then(r => r.data),
  update: (id, data) => client.put(`/branch/${id}`, data).then(r => r.data),
  remove: (id)       => client.delete(`/branch/${id}`).then(r => r.data),
}

const BRANCH_TYPES = ['BRANCH', 'HO', 'REGIONAL', 'ZONAL']

// ─── Create / Edit modal ──────────────────────────────────────────────────────
function BranchModal({ branch: existing, entities, branches, onClose }) {
  const qc    = useQueryClient()
  const isNew = !existing

  const blankForm = {
    branch_code:       '',
    branch_name:       '',
    branch_short_name: '',
    entity_id:         '',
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
    manager_mobile:    '',
    manager_email:     '',
  }

  const [form, setForm] = useState(isNew ? blankForm : {
    branch_code:       existing.branch_code       ?? '',
    branch_name:       existing.branch_name       ?? '',
    branch_short_name: existing.branch_short_name ?? '',
    entity_id:         existing.entity_id         ?? '',
    branch_type:       existing.branch_type       ?? 'BRANCH',
    parent_branch_id:  existing.parent_branch_id  ?? '',
    is_head_office:    existing.is_head_office     ?? false,
    phone_no:          existing.phone_no          ?? '',
    email_id:          existing.email_id          ?? '',
    addr_line1:        existing.addr_line1         ?? '',
    city_name:         existing.city_name         ?? '',
    state_name:        existing.state_name        ?? '',
    pin_code:          existing.pin_code          ?? '',
    manager_name:      existing.manager_name      ?? '',
    manager_mobile:    existing.manager_mobile    ?? '',
    manager_email:     existing.manager_email     ?? '',
  })

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const mutation = useMutation({
    mutationFn: (data: any) => isNew ? branchApi.create(data) : branchApi.update(existing.branch_id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['branches'] }); onClose() },
    onError: (e: any) => alert(e.response?.data?.detail || 'Save failed'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.branch_code.trim()) return alert('Branch code is required')
    if (!form.branch_name.trim()) return alert('Branch name is required')
    if (!form.entity_id)          return alert('Please select an entity')

    const data = {
      ...form,
      entity_id:         parseInt(form.entity_id),
      parent_branch_id:  form.parent_branch_id ? parseInt(form.parent_branch_id) : null,
      phone_no:          form.phone_no      || null,
      email_id:          form.email_id      || null,
      addr_line1:        form.addr_line1    || null,
      city_name:         form.city_name     || null,
      state_name:        form.state_name    || null,
      pin_code:          form.pin_code      || null,
      branch_short_name: form.branch_short_name || null,
      manager_name:      form.manager_name  || null,
      manager_mobile:    form.manager_mobile || null,
      manager_email:     form.manager_email  || null,
    }
    mutation.mutate(data)
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 overflow-y-auto pt-10 pb-10">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-indigo-600" />
            {isNew ? 'Add Branch' : 'Edit Branch'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Entity + Type */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Entity *</label>
              <select className="input" value={form.entity_id}
                onChange={e => { set('entity_id', e.target.value); set('parent_branch_id', '') }} required>
                <option value="">— Select entity —</option>
                {entities.map(en => (
                  <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Branch Type *</label>
              <select className="input" value={form.branch_type}
                onChange={e => set('branch_type', e.target.value)}>
                {BRANCH_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          {/* Parent Branch */}
          <div>
            <label className="label">Parent Branch</label>
            <select className="input" value={form.parent_branch_id}
              onChange={e => set('parent_branch_id', e.target.value)}>
              <option value="">— None (top-level branch) —</option>
              {branches
                .filter(b => (!form.entity_id || b.entity_id === parseInt(form.entity_id))
                          && b.branch_id !== existing?.branch_id)
                .map(b => (
                  <option key={b.branch_id} value={b.branch_id}>{b.branch_name} ({b.branch_code})</option>
                ))}
            </select>
          </div>

          {/* Code + Short Name */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Branch Code *</label>
              <input className="input" value={form.branch_code}
                onChange={e => set('branch_code', e.target.value.toUpperCase().trim())}
                placeholder="e.g. DEL01" disabled={!isNew} required />
            </div>
            <div>
              <label className="label">Short Name</label>
              <input className="input" value={form.branch_short_name}
                onChange={e => set('branch_short_name', e.target.value)}
                placeholder="Abbrev." />
            </div>
          </div>

          {/* Name */}
          <div>
            <label className="label">Branch Name *</label>
            <input className="input" value={form.branch_name}
              onChange={e => set('branch_name', e.target.value)}
              placeholder="Full branch name" required />
          </div>

          {/* Contact */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Phone</label>
              <input className="input" value={form.phone_no}
                onChange={e => set('phone_no', e.target.value)} placeholder="011-12345678" />
            </div>
            <div>
              <label className="label">Email</label>
              <input type="email" className="input" value={form.email_id}
                onChange={e => set('email_id', e.target.value)} placeholder="branch@company.com" />
            </div>
          </div>

          {/* Address */}
          <div>
            <label className="label">Address</label>
            <input className="input" value={form.addr_line1}
              onChange={e => set('addr_line1', e.target.value)} placeholder="Street / area" />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">City</label>
              <input className="input" value={form.city_name}
                onChange={e => set('city_name', e.target.value)} placeholder="New Delhi" />
            </div>
            <div>
              <label className="label">State</label>
              <input className="input" value={form.state_name}
                onChange={e => set('state_name', e.target.value)} placeholder="Delhi" />
            </div>
            <div>
              <label className="label">PIN Code</label>
              <input className="input" value={form.pin_code}
                onChange={e => set('pin_code', e.target.value)} placeholder="110001" maxLength={6} />
            </div>
          </div>

          {/* Manager */}
          <div className="pt-1">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Branch Manager</p>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="label">Name</label>
                <input className="input" value={form.manager_name}
                  onChange={e => set('manager_name', e.target.value)} placeholder="Full name" />
              </div>
              <div>
                <label className="label">Mobile</label>
                <input className="input" value={form.manager_mobile}
                  onChange={e => set('manager_mobile', e.target.value)} placeholder="9876543210" />
              </div>
              <div>
                <label className="label">Email</label>
                <input type="email" className="input" value={form.manager_email}
                  onChange={e => set('manager_email', e.target.value)} placeholder="mgr@co.com" />
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700">
            <input type="checkbox" checked={form.is_head_office}
              onChange={e => set('is_head_office', e.target.checked)}
              className="h-4 w-4 text-indigo-600 rounded" />
            Head Office of this entity
          </label>

          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex items-center gap-1.5">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {isNew ? 'Add Branch' : 'Update Branch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Delete confirmation ──────────────────────────────────────────────────────
function DeleteConfirm({ branch, onClose }) {
  const qc = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => branchApi.remove(branch.branch_id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['branches'] }); onClose() },
    onError: (e: any) => alert(e.response?.data?.detail || 'Delete failed'),
  })
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <h3 className="font-semibold text-slate-800">Delete Branch?</h3>
        <p className="text-sm text-slate-500">
          <span className="font-medium text-slate-700">{branch.branch_name}</span> will be deactivated.
        </p>
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={() => mutation.mutate()} disabled={mutation.isPending}
            className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5">
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function BranchManager() {
  const [filterEntityId, setFilterEntityId] = useState('')
  const [editBranch,   setEditBranch]   = useState<any>(null)
  const [deleteBranch, setDeleteBranch] = useState<any>(null)

  const { data: entities = [] } = useQuery({
    queryKey: ['entities'],
    queryFn:  entityApi.list,
  })

  const { data: branches = [], isLoading } = useQuery({
    queryKey: ['branches', filterEntityId],
    queryFn:  () => branchApi.list(filterEntityId || null),
  })

  return (
    <div className="min-h-full">
      {/* Header */}
      <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4 sm:px-6 py-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
              <GitBranch className="h-6 w-6" /> Branch Manager
            </h1>
            <p className="text-indigo-200 text-sm mt-1">{branches.length} branch{branches.length !== 1 ? 'es' : ''}</p>
          </div>
          <button onClick={() => setEditBranch(false)}
            className="bg-white text-indigo-700 hover:bg-indigo-50 px-4 py-2 rounded-lg text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> Add Branch
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-6">
        {/* Entity filter */}
        <div className="mb-4 flex items-center gap-3">
          <Building2 className="h-4 w-4 text-slate-400 flex-shrink-0" />
          <select className="input w-full md:w-72" value={filterEntityId}
            onChange={e => setFilterEntityId(e.target.value)}>
            <option value="">All Entities</option>
            {entities.map(en => (
              <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>
            ))}
          </select>
        </div>

        <div className="card overflow-hidden">
          {isLoading ? (
            <div className="p-8 text-center text-slate-400 text-sm flex items-center justify-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading branches…
            </div>
          ) : branches.length === 0 ? (
            <p className="p-8 text-center text-slate-400 text-sm">
              {filterEntityId ? 'No branches for this entity.' : 'No branches yet. Add your first branch above.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Branch</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Code</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Type</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left hidden md:table-cell">Parent Branch</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left hidden md:table-cell">City</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left hidden lg:table-cell">Manager</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-center">HO</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-center">Status</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {branches.map(br => (
                    <tr key={br.branch_id} className={`hover:bg-slate-50 ${!br.is_active ? 'opacity-50' : ''}`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-violet-100 rounded-lg flex items-center justify-center flex-shrink-0">
                            <GitBranch className="h-4 w-4 text-violet-600" />
                          </div>
                          <p className="text-sm font-medium text-slate-800 truncate">{br.branch_name}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <code className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">{br.branch_code}</code>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs bg-violet-50 text-violet-700 px-2 py-0.5 rounded-full font-medium">
                          {br.branch_type}
                        </span>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        {br.parent_branch_id
                          ? <span className="text-xs text-slate-600 font-medium">{branches.find(b => b.branch_id === br.parent_branch_id)?.branch_name || '—'}</span>
                          : <span className="text-xs text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className="text-xs text-slate-500">{br.city_name || '—'}</span>
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span className="text-xs text-slate-500">{br.manager_name || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {br.is_head_office
                          ? <CheckCircle className="h-4 w-4 text-amber-500 mx-auto" />
                          : <span className="text-slate-200">—</span>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {br.is_active
                          ? <CheckCircle className="h-4 w-4 text-green-500 mx-auto" />
                          : <XCircle    className="h-4 w-4 text-slate-300 mx-auto" />}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => setEditBranch(br)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded" title="Edit">
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => setDeleteBranch(br)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded" title="Delete">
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
        </div>
      </div>

      {/* Modals */}
      {editBranch !== null && (
        <BranchModal branch={editBranch || null} entities={entities} branches={branches} onClose={() => setEditBranch(null)} />
      )}
      {deleteBranch && (
        <DeleteConfirm branch={deleteBranch} onClose={() => setDeleteBranch(null)} />
      )}
    </div>
  )
}
