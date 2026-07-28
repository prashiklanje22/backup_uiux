import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import client from '../../core/api/client'
import {
  Plus, Edit2, Trash2, X, Loader2, CheckCircle, XCircle, Building2,
} from 'lucide-react'

// ─── API helpers ──────────────────────────────────────────────────────────────
const entityApi = {
  list:   ()        => client.get('/entity/').then(r => r.data),
  create: (data)    => client.post('/entity/', data).then(r => r.data),
  update: (id, data)=> client.put(`/entity/${id}`, data).then(r => r.data),
  remove: (id)      => client.delete(`/entity/${id}`).then(r => r.data),
}

const ENTITY_TYPES = ['COMPANY', 'BRANCH_ENTITY', 'SUBSIDIARY']

// ─── Create / Edit modal ──────────────────────────────────────────────────────
function EntityModal({ entity: existing, onClose }) {
  const qc    = useQueryClient()
  const isNew = !existing

  const blankForm = {
    entity_code:   '',
    entity_name:   '',
    legal_name:    '',
    entity_type:   'COMPANY',
    pan_no:        '',
    gstin:         '',
    phone_no:      '',
    email_id:      '',
    addr_line1:    '',
    city_name:     '',
    state_name:    '',
    pin_code:      '',
    is_head_entity: false,
  }

  const [form, setForm] = useState(isNew ? blankForm : {
    entity_code:    existing.entity_code    ?? '',
    entity_name:    existing.entity_name    ?? '',
    legal_name:     existing.legal_name     ?? '',
    entity_type:    existing.entity_type    ?? 'COMPANY',
    pan_no:         existing.pan_no         ?? '',
    gstin:          existing.gstin          ?? '',
    phone_no:       existing.phone_no       ?? '',
    email_id:       existing.email_id       ?? '',
    addr_line1:     existing.addr_line1     ?? '',
    city_name:      existing.city_name      ?? '',
    state_name:     existing.state_name     ?? '',
    pin_code:       existing.pin_code       ?? '',
    is_head_entity: existing.is_head_entity ?? false,
  })

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const mutation = useMutation({
    mutationFn: (data: any) => isNew ? entityApi.create(data) : entityApi.update(existing.entity_id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['entities'] }); onClose() },
    onError: (e: any) => alert(e.response?.data?.detail || 'Save failed'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.entity_code.trim()) return alert('Entity code is required')
    if (!form.entity_name.trim()) return alert('Entity name is required')

    const data = {
      ...form,
      pan_no:    form.pan_no    || null,
      gstin:     form.gstin     || null,
      phone_no:  form.phone_no  || null,
      email_id:  form.email_id  || null,
      addr_line1: form.addr_line1 || null,
      city_name:  form.city_name  || null,
      state_name: form.state_name || null,
      pin_code:   form.pin_code   || null,
      legal_name: form.legal_name || null,
    }
    mutation.mutate(data)
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 overflow-y-auto pt-10 pb-10">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <Building2 className="h-4 w-4 text-indigo-600" />
            {isNew ? 'Add Entity' : 'Edit Entity'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Row 1 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Entity Code *</label>
              <input className="input" value={form.entity_code}
                onChange={e => set('entity_code', e.target.value.toUpperCase().trim())}
                placeholder="e.g. VGI" disabled={!isNew} required />
            </div>
            <div>
              <label className="label">Entity Type *</label>
              <select className="input" value={form.entity_type}
                onChange={e => set('entity_type', e.target.value)}>
                {ENTITY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          {/* Row 2 */}
          <div>
            <label className="label">Entity Name *</label>
            <input className="input" value={form.entity_name}
              onChange={e => set('entity_name', e.target.value)}
              placeholder="Full entity name" required />
          </div>

          <div>
            <label className="label">Legal Name</label>
            <input className="input" value={form.legal_name}
              onChange={e => set('legal_name', e.target.value)}
              placeholder="Legal registered name (if different)" />
          </div>

          {/* Row 3 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">PAN No.</label>
              <input className="input" value={form.pan_no}
                onChange={e => set('pan_no', e.target.value.toUpperCase())}
                placeholder="ABCDE1234F" maxLength={10} />
            </div>
            <div>
              <label className="label">GSTIN</label>
              <input className="input" value={form.gstin}
                onChange={e => set('gstin', e.target.value.toUpperCase())}
                placeholder="22AAAAA0000A1Z5" maxLength={15} />
            </div>
          </div>

          {/* Row 4 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Phone</label>
              <input className="input" value={form.phone_no}
                onChange={e => set('phone_no', e.target.value)} placeholder="0120-4567890" />
            </div>
            <div>
              <label className="label">Email</label>
              <input type="email" className="input" value={form.email_id}
                onChange={e => set('email_id', e.target.value)} placeholder="info@company.com" />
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

          <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700">
            <input type="checkbox" checked={form.is_head_entity}
              onChange={e => set('is_head_entity', e.target.checked)}
              className="h-4 w-4 text-indigo-600 rounded" />
            Head Entity (parent organisation)
          </label>

          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex items-center gap-1.5">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {isNew ? 'Add Entity' : 'Update Entity'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Delete confirmation modal ────────────────────────────────────────────────
function DeleteConfirm({ entity, onClose }) {
  const qc = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => entityApi.remove(entity.entity_id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['entities'] }); onClose() },
    onError: (e: any) => alert(e.response?.data?.detail || 'Delete failed'),
  })
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <h3 className="font-semibold text-slate-800">Delete Entity?</h3>
        <p className="text-sm text-slate-500">
          <span className="font-medium text-slate-700">{entity.entity_name}</span> will be deactivated.
          This action can be reversed by support.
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
export default function EntityManager() {
  const [editEntity,  setEditEntity]  = useState<any>(null)   // null=closed, false=new, obj=edit
  const [deleteEntity, setDeleteEntity] = useState<any>(null)

  const { data: entities = [], isLoading } = useQuery({
    queryKey: ['entities'],
    queryFn:  entityApi.list,
  })

  return (
    <div className="min-h-full">
      {/* Header */}
      <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4 sm:px-6 py-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
              <Building2 className="h-6 w-6" /> Entity Manager
            </h1>
            <p className="text-indigo-200 text-sm mt-1">{entities.length} entit{entities.length !== 1 ? 'ies' : 'y'}</p>
          </div>
          <button onClick={() => setEditEntity(false)}
            className="bg-white text-indigo-700 hover:bg-indigo-50 px-4 py-2 rounded-lg text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> Add Entity
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-6">
        <div className="card overflow-hidden">
          {isLoading ? (
            <div className="p-8 text-center text-slate-400 text-sm flex items-center justify-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading entities…
            </div>
          ) : entities.length === 0 ? (
            <p className="p-8 text-center text-slate-400 text-sm">No entities yet. Add your first entity above.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Entity</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Code</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left">Type</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left hidden md:table-cell">GSTIN</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-left hidden lg:table-cell">Email</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-center">Status</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entities.map(en => (
                    <tr key={en.entity_id} className={`hover:bg-slate-50 ${!en.is_active ? 'opacity-50' : ''}`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-indigo-100 rounded-lg flex items-center justify-center flex-shrink-0">
                            <Building2 className="h-4 w-4 text-indigo-600" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-800 truncate">{en.entity_name}</p>
                            {en.is_head_entity && (
                              <span className="text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">Head Entity</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <code className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">{en.entity_code}</code>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-medium">
                          {en.entity_type}
                        </span>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className="text-xs text-slate-500 font-mono">{en.gstin || '—'}</span>
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span className="text-xs text-slate-500">{en.email_id || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {en.is_active
                          ? <CheckCircle className="h-4 w-4 text-green-500 mx-auto" />
                          : <XCircle    className="h-4 w-4 text-slate-300 mx-auto" />}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => setEditEntity(en)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded" title="Edit">
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => setDeleteEntity(en)}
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
      {editEntity !== null && (
        <EntityModal entity={editEntity || null} onClose={() => setEditEntity(null)} />
      )}
      {deleteEntity && (
        <DeleteConfirm entity={deleteEntity} onClose={() => setDeleteEntity(null)} />
      )}
    </div>
  )
}
