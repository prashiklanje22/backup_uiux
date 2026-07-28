import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Plus, Pencil, Trash2, X, BookMarked, FolderOpen, Folder,
  CheckCircle2, XCircle, Lock, ChevronRight, Save, RotateCcw, Search,
  Upload, AlertCircle, CheckCheck,
} from 'lucide-react'
import { codeMasterApi, entityApi } from '../../core/api/codeMasterApi'

// ── Shared input style ────────────────────────────────────────────────────────

const INP = 'w-full px-3 py-2 rounded-lg text-sm border outline-none transition-all focus:ring-2 focus:ring-indigo-200'
const inpSt = {
  background: 'var(--input-bg,#f8fafc)',
  border:     '1px solid var(--input-border,#e2e8f0)',
  color:      'var(--input-text,#1e293b)',
}
const selSt = { ...inpSt, cursor: 'pointer' }

function Label({ children, req, count, max }: any) {
  const showCount = typeof count === 'number' && typeof max === 'number'
  const atLimit   = showCount && count >= max
  return (
    <label className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide mb-1"
      style={{ color: 'var(--section-label,#94a3b8)' }}>
      <span>{children}{req && <span className="text-red-500 ml-0.5">*</span>}</span>
      {showCount && (
        <span className="tabular-nums font-semibold ml-2 flex-shrink-0"
          style={{ color: atLimit ? '#ef4444' : 'var(--section-label,#94a3b8)' }}>
          {count}/{max}
        </span>
      )}
    </label>
  )
}

// Max lengths mirror the code_master column definitions (see config_models.py)
const CM_MAXLEN = { code_desc: 200, display_code: 30, enter_desc: 100, varchar_1: 200, varchar_2: 200, varchar_3: 200 }

function EntitySelect({ value, onChange, placeholder = 'Select entity…' }) {
  const { data: entities = [], isLoading } = useQuery({
    queryKey: ['entities'],
    queryFn:  entityApi.list,
    staleTime: 120_000,
  })
  return (
    <select className={INP} style={selSt} value={value} onChange={e => onChange(e.target.value)} disabled={isLoading}>
      <option value="">{isLoading ? 'Loading…' : placeholder}</option>
      {entities.filter(e => !e.is_deleted && e.is_active).map(e => (
        <option key={e.entity_id} value={String(e.entity_id)}>{e.entity_name}</option>
      ))}
    </select>
  )
}

// ── Code form (inline) ────────────────────────────────────────────────────────
// parentCodes: codes with parent_flag='Y' in this group (for the dropdown)

function CodeForm({ groupId, initial, parentCodes = [], onDone, onCancel }: any) {
  const qc = useQueryClient()

  const initParentId = initial
    ? (initial.code_sub_group_id ?? '')
    : ''
  const initIsParent = initial ? initial.parent_flag === 'Y' : false

  const [isParent, setIsParent] = useState(initIsParent)
  const [parentId, setParentId] = useState(String(initParentId))
  const [f, setF] = useState({
    code_desc:     initial?.code_desc     ?? '',
    code_desc_ol:  initial?.code_desc_ol  ?? '',
    display_code:  initial?.display_code  ?? '',
    identify_code: initial?.identify_code ?? 0,
    print_position:initial?.print_position ?? 0,
    active_flag:   initial?.active_flag   ?? 'Y',
    fix_flag:      initial?.fix_flag      ?? 'Y',
    enter_desc:    initial?.enter_desc    ?? '',
    entity:        initial?.entity        ?? '',
    varchar_1:     initial?.varchar_1     ?? '',
    varchar_2:     initial?.varchar_2     ?? '',
    varchar_3:     initial?.varchar_3     ?? '',
  })

  const set = (k, v) => setF(p => ({ ...p, [k]: v }))

  const mut = useMutation({
    mutationFn: (data: any) => initial
      ? codeMasterApi.update(initial.code_mst_id, data)
      : codeMasterApi.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cm-codes'] })
      qc.invalidateQueries({ queryKey: ['cm-groups'] })
      toast.success(initial ? 'Updated' : 'Added')
      onDone()
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || 'Failed'),
  })

  const submit = () => {
    if (!f.code_desc.trim()) return toast.error('Description required')
    mut.mutate({
      ...f,
      code_group_id:     groupId ?? null,
      parent_flag:       isParent ? 'Y' : 'N',
      code_sub_group_id: isParent ? null : (parentId !== '' ? Number(parentId) : null),
      identify_code:     Number(f.identify_code),
      print_position:    Number(f.print_position),
      varchar_1:  f.varchar_1  || null,
      varchar_2:  f.varchar_2  || null,
      varchar_3:  f.varchar_3  || null,
      enter_desc: f.enter_desc || null,
      entity:     f.entity     || null,
      pass_desc:  null,
    })
  }

  return (
    <div className="rounded-xl p-4 mt-1 space-y-3"
      style={{ background: 'var(--input-bg,#f8fafc)', border: '2px solid #6366f140' }}>

      {/* Is Parent toggle */}
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => { setIsParent(p => !p); setParentId('') }}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
          style={{
            background: isParent ? '#8b5cf6' : 'var(--card-border,#e2e8f0)',
            color:      isParent ? '#fff'    : 'var(--nav-text)',
          }}>
          {isParent ? '★ Parent code' : '○ Child code'}
        </button>
        {!isParent && parentCodes.length > 0 && (
          <div className="flex items-center gap-2 flex-1">
            <span className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--section-label,#94a3b8)' }}>Under</span>
            <select className={INP} style={selSt} value={parentId} onChange={e => setParentId(e.target.value)}>
              <option value="">— No parent —</option>
              {parentCodes.map(p => (
                <option key={p.code_mst_id} value={p.code_mst_id}>{p.code_desc}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Description row */}
      <div className="grid grid-cols-2 gap-3">
        <div><Label req count={f.code_desc.length} max={CM_MAXLEN.code_desc}>Description</Label>
          <input type="text" className={INP} style={inpSt} placeholder="Label shown in dropdown"
            maxLength={CM_MAXLEN.code_desc}
            autoFocus value={f.code_desc} onChange={e => set('code_desc', e.target.value)} /></div>
        <div><Label>Description (Other Language)</Label>
          <input type="text" className={INP} style={inpSt} value={f.code_desc_ol}
            onChange={e => set('code_desc_ol', e.target.value)} /></div>
      </div>

      {/* Display + Identify + Position */}
      <div className="grid grid-cols-3 gap-3">
        <div><Label count={f.display_code.length} max={CM_MAXLEN.display_code}>Display Code</Label>
          <input type="text" className={INP} style={inpSt} value={f.display_code}
            maxLength={CM_MAXLEN.display_code}
            onChange={e => set('display_code', e.target.value)} /></div>
        <div><Label>Identify Code</Label>
          <input type="number" className={INP} style={inpSt} value={f.identify_code}
            onChange={e => set('identify_code', e.target.value)} /></div>
        <div><Label>Print Position</Label>
          <input type="number" step="0.001" className={INP} style={inpSt} value={f.print_position}
            onChange={e => set('print_position', e.target.value)} /></div>
      </div>

      {/* Flags */}
      <div className="grid grid-cols-4 gap-3">
        <div><Label>Active</Label>
          <select className={INP} style={selSt} value={f.active_flag} onChange={e => set('active_flag', e.target.value)}>
            <option value="Y">Y</option><option value="N">N</option>
          </select></div>
        <div><Label>Fix</Label>
          <select className={INP} style={selSt} value={f.fix_flag} onChange={e => set('fix_flag', e.target.value)}>
            <option value="Y">Y</option><option value="N">N</option>
          </select></div>
        <div><Label>Entity</Label>
          <EntitySelect value={f.entity ?? ''} onChange={v => set('entity', v)} /></div>
        <div><Label count={f.enter_desc.length} max={CM_MAXLEN.enter_desc}>Entry Note</Label>
          <input type="text" className={INP} style={inpSt} value={f.enter_desc}
            maxLength={CM_MAXLEN.enter_desc}
            onChange={e => set('enter_desc', e.target.value)} /></div>
      </div>

      {/* Spare */}
      <div className="grid grid-cols-3 gap-3">
        {['varchar_1','varchar_2','varchar_3'].map(k => (
          <div key={k}><Label count={f[k].length} max={CM_MAXLEN[k]}>{k}</Label>
            <input type="text" className={INP} style={inpSt} value={f[k]}
              maxLength={CM_MAXLEN[k]}
              onChange={e => set(k, e.target.value)} /></div>
        ))}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <button type="button" onClick={submit} disabled={mut.isPending}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-60"
          style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
          <Save className="w-3.5 h-3.5" />
          {mut.isPending ? 'Saving…' : initial ? 'Update' : 'Add'}
        </button>
        <button type="button" onClick={onCancel}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all"
          style={{ border: '1px solid var(--card-border,#e2e8f0)', color: 'var(--nav-text)' }}
          onMouseEnter={e => e.currentTarget.style.background = 'var(--nav-bg-hover)'}
          onMouseLeave={e => e.currentTarget.style.background = ''}>
          <RotateCcw className="w-3.5 h-3.5" />Cancel
        </button>
      </div>
    </div>
  )
}

// ── New Group modal ───────────────────────────────────────────────────────────

function NewGroupModal({ onClose, onCreated }) {
  const qc = useQueryClient()
  const [name, setName]     = useState('')
  const [entity, setEntity] = useState('')

  const mut = useMutation({
    mutationFn: () => codeMasterApi.createGroup(name.trim(), entity.trim() || null),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['cm-groups'] })
      toast.success(`Group "${data.group_name}" created (children group ${data.children_group_id})`)
      onCreated(data.children_group_id)
      onClose()
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || 'Failed'),
  })

  const submit = () => {
    if (!name.trim()) return toast.error('Group name is required')
    mut.mutate()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)' }}>
      <div className="w-96 rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'var(--card-bg,#fff)', border: '1px solid var(--card-border,#e2e8f0)' }}>
        <div className="flex items-center justify-between px-5 py-4"
          style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
          <div className="flex items-center gap-2">
            <Folder className="w-4 h-4 text-white" />
            <span className="text-white font-bold text-sm">New Group</span>
          </div>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-white/20 transition-all">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>
        <div className="px-5 py-5 space-y-4">
          <div>
            <Label req>Group Name</Label>
            <input type="text" className={INP} style={inpSt} placeholder="e.g. Gender, State, Employment Type"
              autoFocus value={name} onChange={e => setName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submit()} />
            <p className="text-[11px] mt-1.5" style={{ color: 'var(--nav-icon-color)' }}>
              ID is assigned automatically.
            </p>
          </div>
          <div>
            <Label>Entity</Label>
            <EntitySelect value={entity} onChange={setEntity} placeholder="Select entity (optional)" />
          </div>
          <div className="flex gap-2">
            <button onClick={submit} disabled={mut.isPending}
              className="flex-1 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              {mut.isPending ? 'Creating…' : 'Create Group'}
            </button>
            <button onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium transition-all"
              style={{ border: '1px solid var(--card-border,#e2e8f0)', color: 'var(--nav-text)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--nav-bg-hover)'}
              onMouseLeave={e => e.currentTarget.style.background = ''}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Edit Group modal ──────────────────────────────────────────────────────────

function EditGroupModal({ group, onClose }) {
  const qc = useQueryClient()
  const [name, setName]     = useState(group.group_name || '')
  const [entity, setEntity] = useState(group.entity || '')

  const mut = useMutation({
    mutationFn: () => codeMasterApi.updateGroup(group.code_mst_id, name.trim(), entity.trim() || null),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['cm-groups'] })
      toast.success(`Group "${data.group_name}" updated`)
      onClose()
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || 'Failed'),
  })

  const submit = () => {
    if (!name.trim()) return toast.error('Group name is required')
    mut.mutate()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)' }}>
      <div className="w-96 rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'var(--card-bg,#fff)', border: '1px solid var(--card-border,#e2e8f0)' }}>
        <div className="flex items-center justify-between px-5 py-4"
          style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
          <div className="flex items-center gap-2">
            <Pencil className="w-4 h-4 text-white" />
            <span className="text-white font-bold text-sm">Edit Group</span>
          </div>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-white/20 transition-all">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>
        <div className="px-5 py-5 space-y-4">
          <div>
            <Label req>Group Name</Label>
            <input type="text" className={INP} style={inpSt} placeholder="e.g. Gender, State, Employment Type"
              autoFocus value={name} onChange={e => setName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submit()} />
            <p className="text-[11px] mt-1.5" style={{ color: 'var(--nav-icon-color)' }}>
              Group ID stays the same — only the name / entity change.
            </p>
          </div>
          <div>
            <Label>Entity</Label>
            <EntitySelect value={entity} onChange={setEntity} placeholder="Select entity (optional)" />
          </div>
          <div className="flex gap-2">
            <button onClick={submit} disabled={mut.isPending}
              className="flex-1 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              {mut.isPending ? 'Saving…' : 'Save Changes'}
            </button>
            <button onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium transition-all"
              style={{ border: '1px solid var(--card-border,#e2e8f0)', color: 'var(--nav-text)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--nav-bg-hover)'}
              onMouseLeave={e => e.currentTarget.style.background = ''}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Single code row ───────────────────────────────────────────────────────────

function CodeRow({ row, indent, editingId, setEditingId, setAddOpen, handleDel, groupId, parentCodes }) {
  const active = editingId === row.code_mst_id
  return (
    <div style={{ marginLeft: indent ? 28 : 0 }}>
      <div className="rounded-xl px-4 py-2.5 flex items-center gap-3 transition-all"
        style={{
          border:     active ? '2px solid #6366f140' : '1px solid var(--card-border,#e2e8f0)',
          background: active ? 'var(--input-bg,#f8fafc)' : indent ? 'var(--table-alt-bg,rgba(99,102,241,0.02))' : 'var(--card-bg,#fff)',
        }}>

        {/* Indent connector */}
        {indent && (
          <span className="flex-shrink-0 text-xs" style={{ color: 'var(--section-label,#cbd5e1)' }}>└</span>
        )}

        {/* Active dot */}
        <span className="w-2 h-2 rounded-full flex-shrink-0"
          style={{ background: row.active_flag === 'Y' ? '#10b981' : '#f59e0b' }} />

        {/* Description */}
        <span className="font-semibold text-sm truncate flex-1" style={{ color: 'var(--nav-active-text,#1e293b)' }}>
          {row.code_desc}
        </span>

        {row.display_code && (
          <span className="px-2 py-0.5 rounded font-mono text-[11px] flex-shrink-0"
            style={{ background: '#0ea5e918', color: '#0284c7' }}>
            {row.display_code}
          </span>
        )}

        {row.parent_flag === 'Y' && (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold flex-shrink-0"
            style={{ background: '#8b5cf615', color: '#7c3aed' }}>PARENT</span>
        )}

        {row.fix_flag === 'Y' && (
          <Lock className="w-3 h-3 flex-shrink-0" style={{ color: '#f59e0b' }} />
        )}

        <span className="text-[11px] font-mono flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }}>
          #{row.code_mst_id}
        </span>

        <button onClick={() => { setEditingId(active ? null : row.code_mst_id); setAddOpen(false) }}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex-shrink-0"
          style={{ background: active ? '#6366f1' : '#6366f110', color: active ? '#fff' : '#6366f1' }}>
          <Pencil className="w-3 h-3" />{active ? 'Close' : 'Modify'}
        </button>

        <button onClick={() => handleDel(row)}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex-shrink-0"
          style={{ background: row.fix_flag === 'Y' ? '#f1f5f9' : '#ef444410', color: row.fix_flag === 'Y' ? '#cbd5e1' : '#ef4444' }}>
          <Trash2 className="w-3 h-3" />Delete
        </button>
      </div>

      {active && (
        <div className="mt-1" style={{ marginLeft: indent ? 0 : 4 }}>
          <CodeForm groupId={groupId} initial={row} parentCodes={parentCodes}
            onDone={() => setEditingId(null)} onCancel={() => setEditingId(null)} />
        </div>
      )}
    </div>
  )
}

// ── Right panel — codes in selected group ─────────────────────────────────────

function CodesPanel({ groupId, groupName }) {
  const qc = useQueryClient()
  const [addOpen, setAddOpen]     = useState(false)
  const [editingId, setEditingId] = useState<any>(null)
  const [search, setSearch]       = useState('')

  const { data: codes = [], isLoading } = useQuery({
    queryKey: ['cm-codes', groupId],
    queryFn:  () => codeMasterApi.list({ code_group_id: groupId }),
    staleTime: 20_000,
    enabled: groupId != null,
  })

  const delMut = useMutation({
    mutationFn: codeMasterApi.remove,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cm-codes', groupId] })
      qc.invalidateQueries({ queryKey: ['cm-groups'] })
      toast.success('Deleted')
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || 'Delete failed'),
  })

  const handleDel = (row) => {
    if (row.fix_flag === 'Y') return toast.error('Cannot delete a fixed record')
    if (!window.confirm(`Delete "${row.code_desc}"?`)) return
    delMut.mutate(row.code_mst_id)
  }

  // Build tree: parents first, children indented under their parent
  const sq = search.toLowerCase().trim()
  const visibleCodes = sq
    ? codes.filter(c =>
        c.code_desc?.toLowerCase().includes(sq) ||
        c.code_desc_ol?.toLowerCase().includes(sq) ||
        c.display_code?.toLowerCase().includes(sq) ||
        c.entity?.toLowerCase().includes(sq)
      )
    : codes
  const parents  = visibleCodes.filter(c => c.parent_flag === 'Y')
  const children = visibleCodes.filter(c => c.parent_flag === 'N')
  const childrenOf = (parentId) => children.filter(c => c.code_sub_group_id === parentId)
  const orphans = children.filter(c => !c.code_sub_group_id || !parents.find(p => p.code_mst_id === c.code_sub_group_id))

  const rowProps = { editingId, setEditingId, setAddOpen, handleDel, groupId, parentCodes: parents }

  return (
    <div className="flex flex-col h-full">
      {/* Panel header */}
      <div className="flex-shrink-0" style={{ borderBottom: '1px solid var(--card-border,#e2e8f0)' }}>
        <div className="flex items-center justify-between px-5 py-3">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4" style={{ color: '#6366f1' }} />
            <span className="font-bold text-sm" style={{ color: 'var(--nav-active-text,#1e293b)' }}>{groupName}</span>
            <span className="text-[10px] font-mono" style={{ color: 'var(--nav-icon-color)' }}>#{groupId}</span>
            <span className="text-xs px-2 py-0.5 rounded-full font-medium"
              style={{ background: '#6366f118', color: '#6366f1' }}>
              {codes.length} code{codes.length !== 1 ? 's' : ''}
            </span>
          </div>
          {!addOpen && (
            <button onClick={() => { setAddOpen(true); setEditingId(null) }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white hover:opacity-90"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              <Plus className="w-3.5 h-3.5" />Add
            </button>
          )}
        </div>
        {/* Search bar */}
        <div className="px-4 pb-2.5">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg"
            style={{ background: 'var(--input-bg,#f8fafc)', border: '1px solid var(--input-border,#e2e8f0)' }}>
            <Search className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#94a3b8' }} />
            <input
              type="text"
              placeholder="Search codes, descriptions, entity…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="flex-1 text-xs bg-transparent outline-none"
              style={{ color: 'var(--input-text,#1e293b)' }}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')}
                className="flex-shrink-0" style={{ color: '#94a3b8', lineHeight: 1 }}>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          {sq && (
            <p className="text-[10px] mt-1 pl-1" style={{ color: 'var(--nav-icon-color)' }}>
              {visibleCodes.length} of {codes.length} match
            </p>
          )}
        </div>
      </div>

      {/* Inline add form */}
      {addOpen && (
        <div className="px-4 py-3 flex-shrink-0"
          style={{ borderBottom: '1px solid var(--card-border,#e2e8f0)', background: 'var(--input-bg,#f8fafc)' }}>
          <p className="text-xs font-bold mb-2" style={{ color: '#6366f1' }}>+ New Code in {groupName}</p>
          <CodeForm groupId={groupId} initial={null} parentCodes={parents}
            onDone={() => setAddOpen(false)} onCancel={() => setAddOpen(false)} />
        </div>
      )}

      {/* Tree list */}
      <div className="flex-1 overflow-y-auto">
        {isLoading && (
          <div className="p-5 space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-11 rounded-xl animate-pulse" style={{ background: 'var(--card-border,#e2e8f0)' }} />
            ))}
          </div>
        )}

        {!isLoading && codes.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full py-16 text-center px-6">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3" style={{ background: '#6366f110' }}>
              <BookMarked className="w-6 h-6" style={{ color: '#6366f1' }} />
            </div>
            <p className="text-sm font-medium" style={{ color: 'var(--nav-active-text)' }}>No codes yet</p>
            <p className="text-xs mt-1" style={{ color: 'var(--nav-icon-color)' }}>Click "Add" to create the first value in this group.</p>
          </div>
        )}

        {!isLoading && codes.length > 0 && (
          <div className="p-3 space-y-1.5">
            {/* Parents with their children */}
            {parents.map(parent => (
              <div key={parent.code_mst_id} className="space-y-1">
                <CodeRow row={parent} indent={false} {...rowProps} />
                {childrenOf(parent.code_mst_id).map(child => (
                  <CodeRow key={child.code_mst_id} row={child} indent={true} {...rowProps} />
                ))}
              </div>
            ))}

            {/* Orphan children (no parent assigned) */}
            {orphans.length > 0 && (
              <>
                {parents.length > 0 && (
                  <div className="flex items-center gap-2 py-1 px-1">
                    <div className="flex-1 h-px" style={{ background: 'var(--card-border,#e2e8f0)' }} />
                    <span className="text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--section-label,#94a3b8)' }}>No Parent</span>
                    <div className="flex-1 h-px" style={{ background: 'var(--card-border,#e2e8f0)' }} />
                  </div>
                )}
                {orphans.map(row => (
                  <CodeRow key={row.code_mst_id} row={row} indent={false} {...rowProps} />
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Import TSV modal ─────────────────────────────────────────────────────────

function ImportTsvModal({ onClose }) {
  const qc = useQueryClient()
  const [tsv, setTsv]       = useState('')
  const [entity, setEntity] = useState('')
  const [result, setResult] = useState<any>(null)

  const mut = useMutation({
    mutationFn: () => codeMasterApi.importTsv(tsv, entity.trim() || null),
    onSuccess: (data) => {
      setResult(data)
      qc.invalidateQueries({ queryKey: ['cm-groups'] })
      qc.invalidateQueries({ queryKey: ['cm-codes'] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || 'Import failed'),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}>
      <div className="w-[640px] max-h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        style={{ background: 'var(--card-bg,#fff)', border: '1px solid var(--card-border,#e2e8f0)' }}>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 flex-shrink-0"
          style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-white" />
            <span className="text-white font-bold text-sm">Import Legacy TSV Data</span>
          </div>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-white/20 transition-all">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <p className="text-xs" style={{ color: 'var(--nav-icon-color)' }}>
            Paste the tab-separated code master data below. Each row must have at least 10 columns
            (code_mst_id, code_group_id, code_sub_group_id, code_desc, code_desc_ol, …, print_position, active_flag, parent_flag).
            Existing rows are skipped silently (ON CONFLICT DO NOTHING).
          </p>

          <div>
            <Label>Entity (applied to all imported rows)</Label>
            <EntitySelect value={entity} onChange={v => { setEntity(v); setResult(null) }} placeholder="Select entity (optional)" />
          </div>

          <textarea
            className="w-full rounded-lg text-xs font-mono resize-none outline-none p-3"
            style={{
              height: 280,
              background: 'var(--input-bg,#f8fafc)',
              border: '1px solid var(--input-border,#e2e8f0)',
              color: 'var(--input-text,#1e293b)',
            }}
            placeholder="Paste TSV rows here…"
            value={tsv}
            onChange={e => { setTsv(e.target.value); setResult(null) }}
            spellCheck={false}
          />

          {result && (
            <div className="rounded-xl p-3 space-y-2"
              style={{ background: result.skipped > 0 ? '#fffbeb' : '#f0fdf4', border: `1px solid ${result.skipped > 0 ? '#fde68a' : '#bbf7d0'}` }}>
              <div className="flex items-center gap-2">
                <CheckCheck className="w-4 h-4" style={{ color: '#10b981' }} />
                <span className="text-sm font-semibold" style={{ color: '#065f46' }}>
                  Import complete — {result.inserted} inserted, {result.skipped} skipped
                </span>
              </div>
              {result.errors.length > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" style={{ color: '#d97706' }} />
                    <span className="text-xs font-semibold" style={{ color: '#92400e' }}>Errors (first 20):</span>
                  </div>
                  {result.errors.map((err, i) => (
                    <p key={i} className="text-xs font-mono pl-5" style={{ color: '#92400e' }}>{err}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 flex-shrink-0"
          style={{ borderTop: '1px solid var(--card-border,#e2e8f0)' }}>
          <button onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium transition-all"
            style={{ border: '1px solid var(--card-border,#e2e8f0)', color: 'var(--nav-text)' }}>
            {result ? 'Close' : 'Cancel'}
          </button>
          {!result && (
            <button
              onClick={() => mut.mutate()}
              disabled={!tsv.trim() || mut.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              <Upload className="w-3.5 h-3.5" />
              {mut.isPending ? 'Importing…' : 'Import'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}


// ── Main ─────────────────────────────────────────────────────────────────────

export default function CodeMaster() {
  const [selectedGroup, setSelectedGroup] = useState<any>(null)
  const [newGroupOpen, setNewGroupOpen]   = useState(false)
  const [importOpen, setImportOpen]       = useState(false)
  const [groupSearch, setGroupSearch]     = useState('')

  const [editGroup, setEditGroup] = useState<any>(null)

  const { data: allGroups = [] } = useQuery({
    queryKey: ['cm-groups'],
    queryFn:  codeMasterApi.groups,
    staleTime: 30_000,
  })

  const handleCreated = (newId) => setSelectedGroup(newId)

  const gq = groupSearch.toLowerCase().trim()
  const filteredGroups = gq
    ? allGroups.filter(g =>
        g.group_name.toLowerCase().includes(gq) ||
        g.entity?.toLowerCase().includes(gq)
      )
    : allGroups

  return (
    <div className="flex flex-col h-full" style={{ color: 'var(--nav-text)' }}>

      {/* ── Page header ── */}
      <div className="flex items-center justify-between px-6 py-4 flex-shrink-0"
        style={{ borderBottom: '1px solid var(--card-border,#e2e8f0)' }}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
            <BookMarked className="w-4.5 h-4.5 text-white" style={{ width: 18, height: 18 }} />
          </div>
          <div>
            <h1 className="font-bold text-base" style={{ color: 'var(--nav-active-text,#1e293b)' }}>Code Master</h1>
            <p className="text-[11px]" style={{ color: 'var(--nav-icon-color)' }}>
              Select a group on the left, then add or modify its codes on the right
            </p>
          </div>
        </div>
        <button onClick={() => setImportOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white hover:opacity-90"
          style={{ background: 'linear-gradient(135deg,#0ea5e9,#6366f1)' }}>
          <Upload className="w-3.5 h-3.5" />Import Legacy Data
        </button>
      </div>

      {/* ── Two-panel body ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── Left panel — Groups ── */}
        <div className="w-56 flex-shrink-0 flex flex-col"
          style={{ borderRight: '1px solid var(--card-border,#e2e8f0)', background: 'var(--sidebar-bg,#f8fafc)' }}>

          {/* Add group button + search */}
          <div className="p-3 flex-shrink-0 space-y-2" style={{ borderBottom: '1px solid var(--card-border,#e2e8f0)' }}>
            <button onClick={() => setNewGroupOpen(true)}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-white transition-all hover:opacity-90"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              <Plus className="w-3.5 h-3.5" />New Group
            </button>
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg"
              style={{ background: 'var(--card-bg,#fff)', border: '1px solid var(--input-border,#e2e8f0)' }}>
              <Search className="w-3 h-3 flex-shrink-0" style={{ color: '#94a3b8' }} />
              <input
                type="text"
                placeholder="Search groups…"
                value={groupSearch}
                onChange={e => setGroupSearch(e.target.value)}
                className="flex-1 text-xs bg-transparent outline-none"
                style={{ color: 'var(--input-text,#1e293b)' }}
              />
              {groupSearch && (
                <button type="button" onClick={() => setGroupSearch('')} style={{ lineHeight: 1 }}>
                  <X className="w-3 h-3" style={{ color: '#94a3b8' }} />
                </button>
              )}
            </div>
            {gq && (
              <p className="text-[10px] px-1" style={{ color: 'var(--nav-icon-color)' }}>
                {filteredGroups.length} of {allGroups.length} groups
              </p>
            )}
          </div>

          {/* Group list */}
          <div className="flex-1 overflow-y-auto py-2">
            {allGroups.length === 0 && (
              <p className="text-xs text-center px-4 pt-6" style={{ color: 'var(--nav-icon-color)' }}>
                No groups yet.<br />Click "New Group" to start.
              </p>
            )}
            {allGroups.length > 0 && filteredGroups.length === 0 && (
              <p className="text-xs text-center px-4 pt-6" style={{ color: 'var(--nav-icon-color)' }}>
                No groups match.
              </p>
            )}
            {filteredGroups.map(g => {
              const active = selectedGroup === g.children_group_id
              return (
                <div key={g.children_group_id}
                  onClick={() => setSelectedGroup(g.children_group_id)}
                  className="group w-full flex items-center justify-between px-3 py-2.5 text-left transition-all cursor-pointer"
                  style={{
                    background:  active ? 'var(--nav-active-bg,rgba(99,102,241,0.1))' : 'transparent',
                    borderLeft:  active ? '3px solid #6366f1' : '3px solid transparent',
                    color:       active ? '#6366f1' : 'var(--nav-text)',
                  }}
                  onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'var(--nav-bg-hover)' }}
                  onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent' }}>
                  <span className="flex items-center gap-2 min-w-0">
                    {active
                      ? <FolderOpen className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#6366f1' }} />
                      : <Folder    className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--nav-icon-color)' }} />}
                    <span className="flex flex-col min-w-0">
                      <span className="text-sm font-medium truncate">{g.group_name}</span>
                      {g.entity && (
                        <span className="text-[10px] truncate" style={{ color: 'var(--nav-icon-color)' }}>
                          {g.entity}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 flex-shrink-0 ml-1">
                    <button
                      onClick={e => { e.stopPropagation(); setEditGroup(g) }}
                      title="Edit group (name / entity)"
                      className="p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity hover:bg-indigo-50">
                      <Pencil className="w-3 h-3" style={{ color: '#6366f1' }} />
                    </button>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                      style={{
                        background: active ? '#6366f125' : 'var(--badge-bg,#f1f5f9)',
                        color:      active ? '#6366f1'   : 'var(--nav-icon-color)',
                      }}>
                      {g.count}
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        {/* ── Right panel — Codes ── */}
        <div className="flex-1 overflow-hidden"
          style={{ background: 'var(--card-bg,#fff)' }}>
          {selectedGroup == null
            ? (
              <div className="flex flex-col items-center justify-center h-full text-center px-8">
                <div className="w-16 h-16 rounded-3xl flex items-center justify-center mb-4"
                  style={{ background: '#6366f110' }}>
                  <ChevronRight className="w-8 h-8" style={{ color: '#6366f1' }} />
                </div>
                <p className="font-semibold text-sm" style={{ color: 'var(--nav-active-text)' }}>Select a group</p>
                <p className="text-xs mt-1" style={{ color: 'var(--nav-icon-color)' }}>
                  Pick a group from the left panel to view and manage its codes.
                </p>
              </div>
            )
            : <CodesPanel
                groupId={selectedGroup}
                groupName={allGroups.find(g => g.children_group_id === selectedGroup)?.group_name ?? `Group ${selectedGroup}`}
              />
          }
        </div>
      </div>

      {/* New group modal */}
      {newGroupOpen && (
        <NewGroupModal
          onCreated={handleCreated}
          onClose={() => setNewGroupOpen(false)}
        />
      )}

      {/* Import TSV modal */}
      {importOpen && (
        <ImportTsvModal onClose={() => setImportOpen(false)} />
      )}

      {/* Edit group modal */}
      {editGroup && (
        <EditGroupModal group={editGroup} onClose={() => setEditGroup(null)} />
      )}
    </div>
  )
}
