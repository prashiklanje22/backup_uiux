import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Plus, Pencil, Trash2, Search, X, ChevronDown, BookMarked,
  CheckCircle2, XCircle, Lock, Unlock, Filter,
} from 'lucide-react'
import { codeMasterApi } from '../../core/api/codeMasterApi'

// ── Helpers ───────────────────────────────────────────────────────────────────

const FLAG_BADGE = {
  Y: <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700"><CheckCircle2 className="w-3 h-3" />Y</span>,
  N: <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-600"><XCircle className="w-3 h-3" />N</span>,
}

const EMPTY_FORM = {
  code_group_id: '', code_sub_group_id: '', code_desc: '', code_desc_ol: '',
  display_code: '', identify_code: 0, print_position: 0,
  active_flag: 'Y', parent_flag: 'N', fix_flag: 'Y',
  enter_desc: '', pass_desc: '',
  varchar_1: '', varchar_2: '', varchar_3: '',
}

// ── Modal ─────────────────────────────────────────────────────────────────────

function CodeModal({ editing, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState(editing
    ? {
        code_group_id:     editing.code_group_id     ?? '',
        code_sub_group_id: editing.code_sub_group_id ?? '',
        code_desc:         editing.code_desc         ?? '',
        code_desc_ol:      editing.code_desc_ol      ?? '',
        display_code:      editing.display_code      ?? '',
        identify_code:     editing.identify_code     ?? 0,
        print_position:    editing.print_position    ?? 0,
        active_flag:       editing.active_flag       ?? 'Y',
        parent_flag:       editing.parent_flag       ?? 'N',
        fix_flag:          editing.fix_flag          ?? 'Y',
        enter_desc:        editing.enter_desc        ?? '',
        pass_desc:         editing.pass_desc         ?? '',
        varchar_1:         editing.varchar_1         ?? '',
        varchar_2:         editing.varchar_2         ?? '',
        varchar_3:         editing.varchar_3         ?? '',
      }
    : { ...EMPTY_FORM })

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const mut = useMutation({
    mutationFn: (data) => editing
      ? codeMasterApi.update(editing.code_mst_id, data)
      : codeMasterApi.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['code-master'] })
      qc.invalidateQueries({ queryKey: ['code-master-groups'] })
      toast.success(editing ? 'Record updated' : 'Record created')
      onClose()
    },
    onError: (e) => toast.error(e?.response?.data?.detail || 'Save failed'),
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.code_desc.trim()) return toast.error('Description is required')
    mut.mutate({
      ...form,
      code_group_id:     form.code_group_id     !== '' ? Number(form.code_group_id)     : null,
      code_sub_group_id: form.code_sub_group_id !== '' ? Number(form.code_sub_group_id) : null,
      identify_code:     Number(form.identify_code),
      print_position:    Number(form.print_position),
      varchar_1: form.varchar_1 || null,
      varchar_2: form.varchar_2 || null,
      varchar_3: form.varchar_3 || null,
      enter_desc: form.enter_desc || null,
      pass_desc:  form.pass_desc  || null,
    })
  }

  const inp = 'w-full px-3 py-2 rounded-lg text-sm border outline-none transition-all focus:ring-2'
  const inpStyle = {
    background: 'var(--input-bg, #f8fafc)',
    border: '1px solid var(--input-border, #e2e8f0)',
    color: 'var(--input-text, #1e293b)',
  }
  const inpFocus = { '--tw-ring-color': '#6366f133' }

  const selStyle = { ...inpStyle, cursor: 'pointer' }

  const Label = ({ children, req }) => (
    <label className="block text-[11px] font-semibold uppercase tracking-wide mb-1" style={{ color: 'var(--section-label, #94a3b8)' }}>
      {children}{req && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}>
      <div className="w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--card-border, #e2e8f0)' }}>

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 flex-shrink-0"
          style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.2)' }}>
              <BookMarked className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-white font-bold text-sm">{editing ? 'Edit Code' : 'New Code'}</h2>
              <p className="text-purple-200 text-[11px]">{editing ? `ID: ${editing.code_mst_id}` : 'Add a new lookup value'}</p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center transition-all hover:bg-white/20">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-6 py-5 space-y-5">

          {/* Group IDs */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Group ID</Label>
              <input type="number" className={inp} style={inpStyle} placeholder="e.g. 1"
                value={form.code_group_id} onChange={e => set('code_group_id', e.target.value)} />
            </div>
            <div>
              <Label>Sub-Group ID</Label>
              <input type="number" className={inp} style={inpStyle} placeholder="e.g. 10"
                value={form.code_sub_group_id} onChange={e => set('code_sub_group_id', e.target.value)} />
            </div>
          </div>

          {/* Description */}
          <div>
            <Label req>Description</Label>
            <input type="text" className={inp} style={inpStyle} placeholder="Label shown in dropdown"
              value={form.code_desc} onChange={e => set('code_desc', e.target.value)} />
          </div>

          {/* Description Other Language */}
          <div>
            <Label>Description (Other Language)</Label>
            <input type="text" className={inp} style={inpStyle} placeholder="e.g. Hindi / regional text"
              value={form.code_desc_ol} onChange={e => set('code_desc_ol', e.target.value)} />
          </div>

          {/* Display Code + Identify Code + Print Position */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label>Display Code</Label>
              <input type="text" className={inp} style={inpStyle} placeholder="e.g. M"
                value={form.display_code} onChange={e => set('display_code', e.target.value)} />
            </div>
            <div>
              <Label>Identify Code</Label>
              <input type="number" className={inp} style={inpStyle}
                value={form.identify_code} onChange={e => set('identify_code', e.target.value)} />
            </div>
            <div>
              <Label>Print Position</Label>
              <input type="number" step="0.001" className={inp} style={inpStyle}
                value={form.print_position} onChange={e => set('print_position', e.target.value)} />
            </div>
          </div>

          {/* Flags */}
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Active Flag', key: 'active_flag' },
              { label: 'Parent Flag', key: 'parent_flag' },
              { label: 'Fix Flag',    key: 'fix_flag'    },
            ].map(({ label, key }) => (
              <div key={key}>
                <Label>{label}</Label>
                <select className={inp} style={selStyle}
                  value={form[key]} onChange={e => set(key, e.target.value)}>
                  <option value="Y">Y</option>
                  <option value="N">N</option>
                </select>
              </div>
            ))}
          </div>

          {/* Notes */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Entry Note</Label>
              <input type="text" className={inp} style={inpStyle} placeholder="enter_desc"
                value={form.enter_desc} onChange={e => set('enter_desc', e.target.value)} />
            </div>
            <div>
              <Label>Pass Note</Label>
              <input type="text" className={inp} style={inpStyle} placeholder="pass_desc"
                value={form.pass_desc} onChange={e => set('pass_desc', e.target.value)} />
            </div>
          </div>

          {/* Spare columns */}
          <div>
            <Label>Spare Columns (varchar_1 / 2 / 3)</Label>
            <div className="grid grid-cols-3 gap-3">
              {['varchar_1', 'varchar_2', 'varchar_3'].map(k => (
                <input key={k} type="text" className={inp} style={inpStyle} placeholder={k}
                  value={form[k]} onChange={e => set(k, e.target.value)} />
              ))}
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 flex-shrink-0"
          style={{ borderTop: '1px solid var(--card-border, #e2e8f0)', background: 'var(--footer-bg, #f8fafc)' }}>
          <button type="button" onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium transition-all"
            style={{ color: 'var(--nav-text)', border: '1px solid var(--card-border, #e2e8f0)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--nav-bg-hover)'}
            onMouseLeave={e => e.currentTarget.style.background = ''}>
            Cancel
          </button>
          <button type="button" onClick={handleSubmit} disabled={mut.isPending}
            className="px-5 py-2 rounded-lg text-sm font-semibold text-white transition-all disabled:opacity-60"
            style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
            {mut.isPending ? 'Saving…' : editing ? 'Update' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function CodeMaster() {
  const qc = useQueryClient()
  const [modalOpen, setModal] = useState(false)
  const [editing, setEditing]   = useState(null)
  const [search, setSearch]     = useState('')
  const [filterGroup, setFilterGroup] = useState('')
  const [filterActive, setFilterActive] = useState('')

  const params = {}
  if (filterGroup)  params.code_group_id = Number(filterGroup)
  if (filterActive) params.active_flag   = filterActive

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['code-master', params],
    queryFn:  () => codeMasterApi.list(params),
    staleTime: 30_000,
  })

  const { data: groups = [] } = useQuery({
    queryKey: ['code-master-groups'],
    queryFn:  codeMasterApi.groups,
    staleTime: 60_000,
  })

  const deleteMut = useMutation({
    mutationFn: codeMasterApi.remove,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['code-master'] })
      qc.invalidateQueries({ queryKey: ['code-master-groups'] })
      toast.success('Record deleted')
    },
    onError: (e) => toast.error(e?.response?.data?.detail || 'Delete failed'),
  })

  const handleDelete = (row) => {
    if (row.fix_flag === 'Y') return toast.error('Cannot delete a fixed record')
    if (!window.confirm(`Delete "${row.code_desc}"?`)) return
    deleteMut.mutate(row.code_mst_id)
  }

  const openNew  = () => { setEditing(null); setModal(true) }
  const openEdit = (r) => { setEditing(r);   setModal(true) }

  const filtered = rows.filter(r =>
    !search || r.code_desc.toLowerCase().includes(search.toLowerCase()) ||
    (r.display_code || '').toLowerCase().includes(search.toLowerCase())
  )

  const total   = rows.length
  const active  = rows.filter(r => r.active_flag === 'Y').length
  const inactive = rows.filter(r => r.active_flag === 'N').length

  const clearFilters = () => { setFilterGroup(''); setFilterActive(''); setSearch('') }

  const sel = 'px-3 py-2 rounded-lg text-sm border outline-none transition-all'
  const selStyle = {
    background: 'var(--input-bg, #f8fafc)',
    border: '1px solid var(--input-border, #e2e8f0)',
    color: 'var(--input-text, #1e293b)',
    cursor: 'pointer',
  }

  return (
    <div className="p-6 space-y-6 min-h-full" style={{ color: 'var(--nav-text)' }}>

      {/* ── Header ── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
            <BookMarked className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold" style={{ color: 'var(--nav-active-text, #1e293b)' }}>Code Master</h1>
            <p className="text-xs" style={{ color: 'var(--nav-icon-color, #94a3b8)' }}>
              Central reference data — powers all dynamic dropdowns
            </p>
          </div>
        </div>
        <button onClick={openNew}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-95"
          style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', boxShadow: '0 4px 14px rgba(99,102,241,0.35)' }}>
          <Plus className="w-4 h-4" />
          Add Code
        </button>
      </div>

      {/* ── Stats ── */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Total Codes', value: total,   color: '#6366f1', icon: BookMarked },
          { label: 'Active',      value: active,  color: '#10b981', icon: CheckCircle2 },
          { label: 'Inactive',    value: inactive, color: '#f59e0b', icon: XCircle },
        ].map(({ label, value, color, icon: Icon }) => (
          <div key={label} className="rounded-2xl p-4 flex items-center gap-4"
            style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--card-border, #e2e8f0)', boxShadow: '0 1px 8px rgba(0,0,0,0.04)' }}>
            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: `${color}18` }}>
              <Icon className="w-5 h-5" style={{ color }} />
            </div>
            <div>
              <p className="text-2xl font-bold leading-none" style={{ color }}>{isLoading ? '—' : value}</p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--nav-icon-color)' }}>{label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Filter bar ── */}
      <div className="rounded-2xl p-4 flex items-center gap-3 flex-wrap"
        style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--card-border, #e2e8f0)' }}>
        <Filter className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />

        {/* Search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: 'var(--nav-icon-color)' }} />
          <input type="text" placeholder="Search description or code…"
            className="w-full pl-8 pr-3 py-2 rounded-lg text-sm border outline-none"
            style={{ background: 'var(--input-bg,#f8fafc)', border: '1px solid var(--input-border,#e2e8f0)', color: 'var(--input-text,#1e293b)' }}
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {/* Group filter */}
        <select className={sel} style={selStyle}
          value={filterGroup} onChange={e => setFilterGroup(e.target.value)}>
          <option value="">All Groups</option>
          {groups.map(g => <option key={g} value={g}>Group {g}</option>)}
        </select>

        {/* Active flag filter */}
        <select className={sel} style={selStyle}
          value={filterActive} onChange={e => setFilterActive(e.target.value)}>
          <option value="">All Status</option>
          <option value="Y">Active (Y)</option>
          <option value="N">Inactive (N)</option>
        </select>

        {(search || filterGroup || filterActive) && (
          <button onClick={clearFilters}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all"
            style={{ color: '#ef4444', background: '#fef2f2', border: '1px solid #fecaca' }}>
            <X className="w-3 h-3" />Clear
          </button>
        )}

        <span className="ml-auto text-xs font-medium" style={{ color: 'var(--nav-icon-color)' }}>
          {filtered.length} record{filtered.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* ── Table ── */}
      <div className="rounded-2xl overflow-hidden"
        style={{ background: 'var(--card-bg,#fff)', border: '1px solid var(--card-border,#e2e8f0)', boxShadow: '0 1px 8px rgba(0,0,0,0.04)' }}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ background: 'var(--table-header-bg, #f8fafc)', borderBottom: '2px solid var(--card-border,#e2e8f0)' }}>
                {['ID', 'Grp', 'Sub-Grp', 'Description', 'Display Code', 'Identify', 'Position', 'Active', 'Parent', 'Fix', 'Actions'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide whitespace-nowrap"
                    style={{ color: 'var(--section-label, #94a3b8)' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading && Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} style={{ borderBottom: '1px solid var(--card-border,#e2e8f0)' }}>
                  {Array.from({ length: 11 }).map((_, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-4 rounded animate-pulse" style={{ background: 'var(--card-border,#e2e8f0)', width: j === 3 ? 140 : 50 }} />
                    </td>
                  ))}
                </tr>
              ))}

              {!isLoading && filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-12 text-center text-sm" style={{ color: 'var(--nav-icon-color)' }}>
                    No records found. {!rows.length && 'Click "Add Code" to create the first entry.'}
                  </td>
                </tr>
              )}

              {!isLoading && filtered.map((row, idx) => (
                <tr key={row.code_mst_id}
                  style={{
                    borderBottom: '1px solid var(--card-border,#e2e8f0)',
                    background: idx % 2 === 0 ? 'transparent' : 'var(--table-alt-bg, rgba(99,102,241,0.02))',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--nav-bg-hover,rgba(99,102,241,0.06))'}
                  onMouseLeave={e => e.currentTarget.style.background = idx % 2 === 0 ? 'transparent' : 'var(--table-alt-bg,rgba(99,102,241,0.02))'}>

                  <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--nav-icon-color)' }}>{row.code_mst_id}</td>
                  <td className="px-4 py-3">
                    {row.code_group_id != null
                      ? <span className="px-2 py-0.5 rounded-md text-[11px] font-bold" style={{ background: '#6366f118', color: '#6366f1' }}>{row.code_group_id}</span>
                      : <span style={{ color: 'var(--nav-icon-color)' }}>—</span>}
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--nav-icon-color)' }}>{row.code_sub_group_id ?? '—'}</td>
                  <td className="px-4 py-3 font-medium max-w-[200px] truncate" title={row.code_desc}>{row.code_desc}</td>
                  <td className="px-4 py-3">
                    {row.display_code
                      ? <span className="px-2 py-0.5 rounded font-mono text-[11px]" style={{ background: '#0ea5e918', color: '#0284c7' }}>{row.display_code}</span>
                      : <span style={{ color: 'var(--nav-icon-color)' }}>—</span>}
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--nav-icon-color)' }}>{row.identify_code}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--nav-icon-color)' }}>{row.print_position}</td>
                  <td className="px-4 py-3">{FLAG_BADGE[row.active_flag] ?? row.active_flag}</td>
                  <td className="px-4 py-3">{FLAG_BADGE[row.parent_flag] ?? row.parent_flag}</td>
                  <td className="px-4 py-3">
                    {row.fix_flag === 'Y'
                      ? <span title="Fixed"><Lock className="w-3.5 h-3.5 inline" style={{ color: '#f59e0b' }} /></span>
                      : <span title="Editable"><Unlock className="w-3.5 h-3.5 inline" style={{ color: '#94a3b8' }} /></span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => openEdit(row)} title="Edit"
                        className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
                        style={{ color: '#6366f1', background: '#6366f110' }}
                        onMouseEnter={e => e.currentTarget.style.background = '#6366f125'}
                        onMouseLeave={e => e.currentTarget.style.background = '#6366f110'}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDelete(row)} title={row.fix_flag === 'Y' ? 'Fixed — cannot delete' : 'Delete'}
                        className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
                        style={{ color: row.fix_flag === 'Y' ? '#cbd5e1' : '#ef4444', background: row.fix_flag === 'Y' ? '#f1f5f9' : '#ef444410' }}
                        onMouseEnter={e => { if (row.fix_flag !== 'Y') e.currentTarget.style.background = '#ef444425' }}
                        onMouseLeave={e => { if (row.fix_flag !== 'Y') e.currentTarget.style.background = '#ef444410' }}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {modalOpen && <CodeModal editing={editing} onClose={() => setModal(false)} />}
    </div>
  )
}
