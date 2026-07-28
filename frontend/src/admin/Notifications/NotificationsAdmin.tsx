import React, { useState, useRef, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Bell, Plus, Edit2, Trash2, X, Loader2, ToggleLeft, ToggleRight,
  RefreshCw, Zap, ChevronRight, Eye, Code2, Send, Users, Hash,
  AlertCircle, CheckCircle2, Clock, Package, Search,
} from 'lucide-react'
import { toast } from 'sonner'
import client from '../../core/api/client'
import notificationsApi from '../../core/api/notificationsApi'
import DateRangeFilter, { last7Days } from '../../components/DateRangeFilter'

// ── Data helpers ──────────────────────────────────────────────────────────────
const fetchRoles   = () => client.get('/roles').then(r => r.data)
const fetchUsers   = () => client.get('/users').then(r => r.data)
const fetchModules = () => client.get('/modules', { params: { all: true } }).then(r => r.data)

const FIELD_TYPES  = ['STRING', 'NUMBER', 'INTEGER', 'BOOLEAN', 'DATE', 'TIMESTAMP']
const CHANNELS     = ['IN_APP', 'EMAIL', 'WHATSAPP', 'SMS']
const AUD_TYPES    = ['DYNAMIC_FIELD', 'ROLE', 'USER']
const OPS          = [
  { value: 'eq',     label: 'equals' },
  { value: 'neq',    label: 'not equals' },
  { value: 'gt',     label: 'greater than' },
  { value: 'lt',     label: 'less than' },
  { value: 'gte',    label: 'greater than or equal' },
  { value: 'lte',    label: 'less than or equal' },
  { value: 'in',     label: 'is one of' },
  { value: 'not_in', label: 'is not one of' },
]

const CH_STYLE = {
  IN_APP:   { bg: '#eef2ff', color: '#4338ca', dot: '#6366f1' },
  EMAIL:    { bg: '#fffbeb', color: '#b45309', dot: '#f59e0b' },
  WHATSAPP: { bg: '#f0fdf4', color: '#15803d', dot: '#22c55e' },
  SMS:      { bg: '#fdf2f8', color: '#9d174d', dot: '#ec4899' },
}

const ST_STYLE = {
  PENDING:   { bg: '#fefce8', color: '#a16207', icon: Clock },
  DELIVERED: { bg: '#f0fdf4', color: '#15803d', icon: CheckCircle2 },
  FAILED:    { bg: '#fef2f2', color: '#dc2626', icon: AlertCircle },
  READ:      { bg: '#f9fafb', color: '#6b7280', icon: Eye },
}

// Parse stored payload_schema (any format) → internal array
function parseSchema(schema) {
  if (!schema || typeof schema !== 'object') return []
  return Object.entries(schema).map(([code, val]: [string, any]) => ({
    code,
    type:  typeof val === 'object' ? (val.type  || 'STRING') : String(val).toUpperCase(),
    label: typeof val === 'object' ? (val.label || code)     : code,
  }))
}

// Internal array → stored JSON object
function serializeSchema(rows) {
  const out: any = {}
  rows.forEach(r => {
    if (r.code.trim()) out[r.code.trim()] = { type: r.type, label: r.label || r.code }
  })
  return Object.keys(out).length ? out : null
}

// ── Shared UI atoms ───────────────────────────────────────────────────────────
function Label({ children, hint }: any) {
  return (
    <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide mb-1.5">
      {children}{hint && <span className="normal-case font-normal ml-1 text-gray-400">({hint})</span>}
    </p>
  )
}

function Input({ className = '', ...props }) {
  return (
    <input
      className={`w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 transition-all ${className}`}
      {...props}
    />
  )
}

function Select({ className = '', children, ...props }) {
  return (
    <select
      className={`w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 transition-all bg-white ${className}`}
      {...props}
    >
      {children}
    </select>
  )
}

function Textarea({ className = '', ...props }) {
  return (
    <textarea
      className={`w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 transition-all resize-none ${className}`}
      {...props}
    />
  )
}

function ChBadge({ channel }) {
  const s = CH_STYLE[channel] || { bg: '#f3f4f6', color: '#374151', dot: '#9ca3af' }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: s.bg, color: s.color }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: s.dot }} />
      {channel}
    </span>
  )
}

function StBadge({ status }) {
  const s = ST_STYLE[status] || ST_STYLE.PENDING
  const Icon = s.icon
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: s.bg, color: s.color }}>
      <Icon className="h-3 w-3" />
      {status}
    </span>
  )
}

function TokenChip({ token, onClick }) {
  return (
    <button type="button" onClick={() => onClick(token)}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-indigo-200 bg-indigo-50 text-indigo-700 text-[11px] font-mono hover:bg-indigo-100 hover:border-indigo-300 transition-colors">
      <Hash className="h-2.5 w-2.5" />{token}
    </button>
  )
}

// ── Payload Schema Builder ────────────────────────────────────────────────────
function PayloadSchemaBuilder({ rows, onChange }) {
  const add = () => onChange([...rows, { code: '', type: 'STRING', label: '' }])
  const del = (i) => onChange(rows.filter((_, idx) => idx !== i))
  const upd = (i, key, val) => onChange(rows.map((r, idx) => idx === i ? { ...r, [key]: val } : r))

  return (
    <div className="space-y-2">
      {(rows as any[]).length > 0 && (
        <div className="grid grid-cols-[1fr_120px_1fr_32px] gap-2 mb-1">
          {['Field Code', 'Type', 'Label / Description', ''].map(h => (
            <p key={h} className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide px-1">{h}</p>
          ))}
        </div>
      )}
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[1fr_120px_1fr_32px] gap-2 items-center">
          <input
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-300"
            placeholder="e.g. amount"
            value={row.code}
            onChange={e => upd(i, 'code', e.target.value.toLowerCase().replace(/\s/g, '_'))}
          />
          <select
            className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
            value={row.type}
            onChange={e => upd(i, 'type', e.target.value)}>
            {FIELD_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <input
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
            placeholder="Human-readable label"
            value={row.label}
            onChange={e => upd(i, 'label', e.target.value)}
          />
          <button type="button" onClick={() => del(i)}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-400 hover:bg-red-50 transition-colors">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <button type="button" onClick={add}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-gray-300 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 transition-all w-full justify-center">
        <Plus className="h-3.5 w-3.5" /> Add Field
      </button>
    </div>
  )
}

// ── Condition Builder ─────────────────────────────────────────────────────────
function ConditionBuilder({ condition, onChange, tokens }) {
  const enabled = condition?.enabled ?? false

  if (!enabled) {
    return (
      <div className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-gray-200 bg-gray-50">
        <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center">
          <Zap className="h-3.5 w-3.5 text-gray-400" />
        </div>
        <div className="flex-1">
          <p className="text-sm text-gray-500">Always fire — no condition set</p>
        </div>
        <button type="button"
          onClick={() => onChange({ enabled: true, field: tokens[0]?.code || '', op: 'eq', value: '' })}
          className="px-3 py-1.5 rounded-lg text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors">
          Add condition
        </button>
      </div>
    )
  }

  return (
    <div className="p-3 rounded-xl border border-orange-200 bg-orange-50 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-orange-700 flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5" /> Only fire when…
        </p>
        <button type="button" onClick={() => onChange({ enabled: false })}
          className="text-orange-400 hover:text-orange-600 transition-colors text-xs">
          Remove
        </button>
      </div>
      <div className="grid grid-cols-[1fr_180px_1fr] gap-2">
        <div>
          <p className="text-[10px] font-semibold text-orange-600 mb-1">Field</p>
          {tokens.length > 0 ? (
            <select className="w-full border border-orange-200 rounded-lg px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300"
              value={condition.field}
              onChange={e => onChange({ ...condition, field: e.target.value })}>
              <option value="">— pick a field —</option>
              {tokens.map(t => <option key={t.code} value={t.code}>{t.label || t.code} ({t.type})</option>)}
            </select>
          ) : (
            <input className="w-full border border-orange-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
              placeholder="field_name"
              value={condition.field}
              onChange={e => onChange({ ...condition, field: e.target.value })} />
          )}
        </div>
        <div>
          <p className="text-[10px] font-semibold text-orange-600 mb-1">Operator</p>
          <select className="w-full border border-orange-200 rounded-lg px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300"
            value={condition.op}
            onChange={e => onChange({ ...condition, op: e.target.value })}>
            {OPS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-orange-600 mb-1">Value</p>
          <input className="w-full border border-orange-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            placeholder="e.g. 100000"
            value={condition.value || ''}
            onChange={e => onChange({ ...condition, value: e.target.value })} />
        </div>
      </div>
    </div>
  )
}

// ── Template Editor ───────────────────────────────────────────────────────────
function TemplateEditor({ subject, body, onSubjectChange, onBodyChange, tokens, showSubject }) {
  const [tab, setTab] = useState('edit')
  const bodyRef = useRef<any>(null)

  const insertToken = (token) => {
    const el = bodyRef.current
    if (!el) { onBodyChange(body + `{{${token}}}`); return }
    const start = el.selectionStart, end = el.selectionEnd
    const next = body.slice(0, start) + `{{${token}}}` + body.slice(end)
    onBodyChange(next)
    setTimeout(() => { el.focus(); el.setSelectionRange(start + token.length + 4, start + token.length + 4) }, 0)
  }

  const renderPreview = (text) => {
    let out = text || ''
    tokens.forEach(t => { out = out.replaceAll(`{{${t.code}}}`, `<mark class="bg-indigo-100 text-indigo-700 px-0.5 rounded">${t.label || t.code}</mark>`) })
    return out
  }

  return (
    <div className="space-y-3">
      {/* Token chips */}
      {tokens.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
            Available tokens — click to insert
          </p>
          <div className="flex flex-wrap gap-1.5">
            {tokens.map(t => <TokenChip key={t.code} token={t.code} onClick={insertToken} />)}
          </div>
        </div>
      )}

      {showSubject && (
        <div>
          <Label>Subject</Label>
          <Input placeholder="Your {{event_name}} notification" value={subject} onChange={e => onSubjectChange(e.target.value)} />
        </div>
      )}

      {/* Tabs */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <Label>Message Body</Label>
          <div className="flex rounded-lg overflow-hidden border border-gray-200 text-[11px]">
            {['edit', 'preview'].map(t => (
              <button key={t} type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1 font-medium capitalize transition-colors ${tab === t ? 'bg-indigo-600 text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>

        {tab === 'edit' ? (
          <Textarea ref={bodyRef} rows={5}
            placeholder="Dear {{applicant_name}}, your application for ₹{{amount}} has been approved."
            value={body} onChange={e => onBodyChange(e.target.value)} />
        ) : (
          <div className="border border-gray-200 rounded-xl p-4 min-h-[120px] bg-gray-50 text-sm text-gray-700 leading-relaxed">
            {body
              ? <span dangerouslySetInnerHTML={{ __html: renderPreview(body) }} />
              : <span className="text-gray-300 italic">Type a message to preview it here…</span>
            }
          </div>
        )}
      </div>
    </div>
  )
}

// ── Audience Picker ───────────────────────────────────────────────────────────
function AudiencePicker({ audType, audValue, onTypeChange, onValueChange, tokens }) {
  const { data: roles = [] } = useQuery({ queryKey: ['roles-list'], queryFn: fetchRoles, staleTime: 60_000 })
  const { data: users = [] } = useQuery({ queryKey: ['users-list'], queryFn: fetchUsers, staleTime: 60_000 })
  const [search, setSearch] = useState('')

  const filteredUsers = users.filter(u =>
    !search || u.full_name?.toLowerCase().includes(search.toLowerCase()) || u.login_id?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-3">
      {/* Type selector as chips */}
      <div>
        <Label>Who gets this notification?</Label>
        <div className="grid grid-cols-3 gap-2">
          {[
            { value: 'DYNAMIC_FIELD', label: 'From payload', icon: Code2,  desc: 'A user ID from the event data' },
            { value: 'ROLE',          label: 'By role',      icon: Users,  desc: 'All users with a specific role' },
            { value: 'USER',          label: 'Specific user', icon: Hash,  desc: 'One fixed user' },
          ].map(opt => {
            const Icon = opt.icon
            const active = audType === opt.value
            return (
              <button key={opt.value} type="button" onClick={() => { onTypeChange(opt.value); onValueChange('') }}
                className={`p-3 rounded-xl border-2 text-left transition-all ${active ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 hover:border-gray-300 bg-white'}`}>
                <Icon className={`h-4 w-4 mb-1.5 ${active ? 'text-indigo-600' : 'text-gray-400'}`} />
                <p className={`text-[12px] font-semibold ${active ? 'text-indigo-700' : 'text-gray-700'}`}>{opt.label}</p>
                <p className="text-[10px] text-gray-400 mt-0.5 leading-tight">{opt.desc}</p>
              </button>
            )
          })}
        </div>
      </div>

      {/* Value picker — context-sensitive */}
      {audType === 'DYNAMIC_FIELD' && (
        <div>
          <Label hint="which payload field contains the user ID?">Payload Field</Label>
          {tokens.length > 0 ? (
            <Select value={audValue} onChange={e => onValueChange(e.target.value)}>
              <option value="">— select field —</option>
              {tokens.map(t => (
                <option key={t.code} value={t.code}>
                  {t.code} {t.label && t.label !== t.code ? `· ${t.label}` : ''} ({t.type})
                </option>
              ))}
            </Select>
          ) : (
            <Input placeholder="e.g. created_by" value={audValue} onChange={e => onValueChange(e.target.value)} />
          )}
          {!audValue && <p className="text-[11px] text-orange-500 mt-1">⚠ Select the payload field that holds the recipient's user ID</p>}
        </div>
      )}

      {audType === 'ROLE' && (
        <div>
          <Label>Role</Label>
          <Select value={audValue} onChange={e => onValueChange(e.target.value)}>
            <option value="">— select role —</option>
            {roles.filter(r => r.is_active !== false).map(r => (
              <option key={r.role_code} value={r.role_code}>{r.role_name} ({r.role_code})</option>
            ))}
          </Select>
          {audValue && (
            <p className="text-[11px] text-gray-400 mt-1">
              All active users with role <strong>{audValue}</strong> will receive this notification.
            </p>
          )}
        </div>
      )}

      {audType === 'USER' && (
        <div className="space-y-2">
          <Label>Search & Select User</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
            <input className="w-full border border-gray-200 rounded-xl pl-8 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
              placeholder="Search by name or login…"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="border border-gray-200 rounded-xl max-h-36 overflow-y-auto divide-y divide-gray-50">
            {filteredUsers.slice(0, 20).map(u => (
              <label key={u.id}
                className={`flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-indigo-50 transition-colors ${String(audValue) === String(u.id) ? 'bg-indigo-50' : ''}`}>
                <input type="radio" className="accent-indigo-600"
                  checked={String(audValue) === String(u.id)}
                  onChange={() => onValueChange(String(u.id))} />
                <div>
                  <p className="text-sm font-medium text-gray-800">{u.full_name}</p>
                  <p className="text-[11px] text-gray-400">{u.login_id}</p>
                </div>
              </label>
            ))}
            {filteredUsers.length === 0 && <p className="text-sm text-gray-400 text-center py-4">No users found</p>}
          </div>
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// EVENT MODAL
// ══════════════════════════════════════════════════════════════════════════════
function EventModal({ ev, onClose }) {
  const qc = useQueryClient()
  const isNew = !ev?.id
  const { data: modules = [] } = useQuery({ queryKey: ['modules-all'], queryFn: fetchModules, staleTime: 60_000 })

  const [form, setForm] = useState({
    code:        ev?.code        || '',
    label:       ev?.label       || '',
    module_code: ev?.module_code || '',
    description: ev?.description || '',
    is_active:   ev?.is_active   ?? true,
  })
  const [schemaRows, setSchemaRows] = useState(parseSchema(ev?.payload_schema))

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const save = useMutation({
    mutationFn: () => {
      const data = { ...form, payload_schema: serializeSchema(schemaRows), module_code: form.module_code || null }
      return isNew ? notificationsApi.createEvent(data) : notificationsApi.updateEvent(ev.id, data)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['notif-events'] }); toast.success(isNew ? 'Event registered' : 'Event updated'); onClose() },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #7c3aed, #6366f1)' }}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Bell className="h-4.5 w-4.5 text-white" />
            </div>
            <div>
              <h2 className="font-bold text-[15px] text-white">{isNew ? 'Register New Event' : 'Edit Event'}</h2>
              <p className="text-[11px] text-white/60">Define what tokens this event exposes</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/60 hover:text-white transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-5">
          {/* Basic info */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Event Code *</Label>
              <Input placeholder="sanction.approved" value={form.code}
                className="font-mono"
                disabled={!isNew}
                onChange={e => set('code', e.target.value.toLowerCase().replace(/\s/g, '.'))} />
              {isNew && <p className="text-[10px] text-gray-400 mt-1">Use dot notation: module.action</p>}
            </div>
            <div>
              <Label>Module</Label>
              <Select value={form.module_code} onChange={e => set('module_code', e.target.value)}>
                <option value="">— no module —</option>
                {modules.map(m => <option key={m.module_code} value={m.module_code}>{m.module_name}</option>)}
              </Select>
            </div>
          </div>

          <div>
            <Label>Display Label *</Label>
            <Input placeholder="Sanction Approved" value={form.label} onChange={e => set('label', e.target.value)} />
          </div>

          <div>
            <Label>Description</Label>
            <Textarea rows={2} placeholder="When a sanction application is approved by the authority…"
              value={form.description} onChange={e => set('description', e.target.value)} />
          </div>

          {/* Payload schema */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <Label>Payload Fields</Label>
                <p className="text-[11px] text-gray-400 -mt-1">These become available as <code className="bg-gray-100 px-1 rounded">{'{{tokens}}'}</code> in notification templates</p>
              </div>
            </div>
            <div className="border border-gray-100 rounded-xl p-4 bg-gray-50">
              <PayloadSchemaBuilder rows={schemaRows} onChange={setSchemaRows} />
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer">
            <div className={`w-10 h-6 rounded-full transition-colors relative ${form.is_active ? 'bg-indigo-500' : 'bg-gray-200'}`}
              onClick={() => set('is_active', !form.is_active)}>
              <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${form.is_active ? 'translate-x-5' : 'translate-x-1'}`} />
            </div>
            <span className="text-sm font-medium text-gray-700">{form.is_active ? 'Active' : 'Inactive'}</span>
          </label>
        </div>

        <div className="px-6 py-4 border-t bg-gray-50 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors">Cancel</button>
          <button
            disabled={save.isPending || !form.code || !form.label}
            onClick={() => save.mutate()}
            className="px-5 py-2 rounded-xl text-sm font-semibold text-white flex items-center gap-2 disabled:opacity-50 transition-opacity"
            style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {isNew ? 'Register Event' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// RULE MODAL
// ══════════════════════════════════════════════════════════════════════════════
function RuleModal({ rule, events, onClose }) {
  const qc = useQueryClient()
  const isNew = !rule?.id

  const [form, setForm] = useState({
    event_code: rule?.event_code || '',
    rule_name:  rule?.rule_name  || '',
    channel:    rule?.channel    || 'IN_APP',
    audience_type:  rule?.audience_type  || 'DYNAMIC_FIELD',
    audience_value: rule?.audience_value || '',
    template_subject: rule?.template_subject || '',
    template_body:    rule?.template_body    || '',
    is_active: rule?.is_active ?? true,
    priority:  rule?.priority  ?? 0,
  })
  const [condition, setCondition] = useState(
    rule?.condition_expr
      ? { enabled: true, ...rule.condition_expr }
      : { enabled: false, field: '', op: 'eq', value: '' }
  )

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  // Tokens from selected event
  const selectedEvent = events.find(e => e.code === form.event_code)
  const tokens = parseSchema(selectedEvent?.payload_schema)

  const save = useMutation({
    mutationFn: () => {
      const ce = condition.enabled
        ? { field: condition.field, op: condition.op, value: condition.value }
        : null
      return isNew
        ? notificationsApi.createRule({ ...form, condition_expr: ce, priority: Number(form.priority) || 0 })
        : notificationsApi.updateRule(rule.id, { ...form, condition_expr: ce, priority: Number(form.priority) || 0 })
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['notif-rules'] }); toast.success(isNew ? 'Rule created' : 'Rule updated'); onClose() },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  const canSave = form.event_code && form.rule_name && form.template_body && form.audience_value

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b flex items-center justify-between"
          style={{ background: 'linear-gradient(135deg, #0ea5e9, #6366f1)' }}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Zap className="h-4.5 w-4.5 text-white" />
            </div>
            <div>
              <h2 className="font-bold text-[15px] text-white">{isNew ? 'Create Notification Rule' : 'Edit Rule'}</h2>
              <p className="text-[11px] text-white/60">When event fires → who gets notified → what they see</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/60 hover:text-white transition-colors"><X className="h-5 w-5" /></button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-6">

          {/* Step 1: Event + Channel */}
          <Section label="1" title="Trigger" desc="Which event triggers this rule?">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Event *</Label>
                <Select value={form.event_code} onChange={e => { set('event_code', e.target.value); set('audience_value', '') }}>
                  <option value="">— select event —</option>
                  {events.filter(e => e.is_active).map(ev => (
                    <option key={ev.code} value={ev.code}>{ev.label}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Channel *</Label>
                <div className="grid grid-cols-2 gap-2">
                  {CHANNELS.map(ch => {
                    const s = CH_STYLE[ch]
                    const active = form.channel === ch
                    return (
                      <button key={ch} type="button" onClick={() => set('channel', ch)}
                        className={`px-3 py-2 rounded-xl border-2 text-[12px] font-semibold flex items-center gap-1.5 transition-all ${active ? 'border-indigo-400' : 'border-gray-200 hover:border-gray-300'}`}
                        style={active ? { background: s.bg, color: s.color, borderColor: s.dot } : {}}>
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: s.dot }} />
                        {ch}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
            <div>
              <Label>Rule Name *</Label>
              <Input placeholder="e.g. Notify branch manager on sanction approval"
                value={form.rule_name} onChange={e => set('rule_name', e.target.value)} />
            </div>
          </Section>

          {/* Step 2: Audience */}
          <Section label="2" title="Audience" desc="Who receives this notification?">
            <AudiencePicker
              audType={form.audience_type}
              audValue={form.audience_value}
              onTypeChange={v => set('audience_type', v)}
              onValueChange={v => set('audience_value', v)}
              tokens={tokens}
            />
          </Section>

          {/* Step 3: Condition */}
          <Section label="3" title="Condition" desc="Optionally limit when this rule fires">
            <ConditionBuilder condition={condition} onChange={setCondition} tokens={tokens} />
          </Section>

          {/* Step 4: Template */}
          <Section label="4" title="Message" desc="What the recipient sees">
            <TemplateEditor
              subject={form.template_subject}
              body={form.template_body}
              onSubjectChange={v => set('template_subject', v)}
              onBodyChange={v => set('template_body', v)}
              tokens={tokens}
              showSubject={form.channel === 'EMAIL'}
            />
          </Section>

          {/* Priority + Active */}
          <div className="flex items-center gap-6">
            <div>
              <Label hint="higher fires first">Priority</Label>
              <input type="number" className="w-24 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                value={form.priority} onChange={e => set('priority', e.target.value)} />
            </div>
            <div className="flex items-center gap-2.5 mt-5 cursor-pointer" onClick={() => set('is_active', !form.is_active)}>
              <div className={`w-10 h-6 rounded-full transition-colors relative ${form.is_active ? 'bg-indigo-500' : 'bg-gray-200'}`}>
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${form.is_active ? 'translate-x-5' : 'translate-x-1'}`} />
              </div>
              <span className="text-sm font-medium text-gray-700">{form.is_active ? 'Active' : 'Inactive'}</span>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t bg-gray-50 flex items-center justify-between">
          <p className="text-[11px] text-gray-400">
            {!form.event_code && '· Select an event '}
            {!form.rule_name && '· Name this rule '}
            {!form.audience_value && '· Set audience '}
            {!form.template_body && '· Write a message'}
          </p>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-xl border text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors">Cancel</button>
            <button disabled={save.isPending || !canSave} onClick={() => save.mutate()}
              className="px-5 py-2 rounded-xl text-sm font-semibold text-white flex items-center gap-2 disabled:opacity-50"
              style={{ background: 'linear-gradient(135deg, #0ea5e9, #6366f1)' }}>
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {isNew ? 'Create Rule' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// Step section wrapper
function Section({ label, title, desc, children }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0">{label}</div>
        <div>
          <p className="font-semibold text-sm text-gray-800">{title}</p>
          <p className="text-[11px] text-gray-400">{desc}</p>
        </div>
      </div>
      <div className="ml-9">{children}</div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// EVENTS TAB
// ══════════════════════════════════════════════════════════════════════════════
function EventsTab() {
  const [modal, setModal] = useState<any>(null)
  const { data: events = [], isLoading } = useQuery({ queryKey: ['notif-events'], queryFn: notificationsApi.listEvents })
  const { data: rules  = [] }            = useQuery({ queryKey: ['notif-rules'],  queryFn: () => (notificationsApi.listRules as any)() })

  const rulesByEvent = useMemo<any>(() => {
    const m: any = {}
    rules.forEach(r => { m[r.event_code] = (m[r.event_code] || 0) + 1 })
    return m
  }, [rules])

  if (isLoading) return <Spinner />

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <p className="text-sm text-gray-500 max-w-lg">
          Events are named triggers fired by your code. Each event defines the data tokens available in notification templates.
        </p>
        <button onClick={() => setModal({})}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:shadow-md transition-shadow"
          style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}>
          <Plus className="h-4 w-4" /> Register Event
        </button>
      </div>

      {events.length === 0 ? (
        <Empty icon={Bell} title="No events registered" sub="Register your first event to start configuring notifications" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {events.map(ev => {
            const tokens = parseSchema(ev.payload_schema)
            const rc = rulesByEvent[ev.code] || 0
            return (
              <div key={ev.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-lg">{ev.code}</span>
                      {ev.module_code && (
                        <span className="text-[10px] font-semibold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full uppercase">{ev.module_code}</span>
                      )}
                    </div>
                    <p className="font-semibold text-gray-800 text-[14px]">{ev.label}</p>
                    {ev.description && <p className="text-[12px] text-gray-400 mt-0.5 line-clamp-2">{ev.description}</p>}
                  </div>
                  <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ml-2 ${ev.is_active ? 'bg-green-400' : 'bg-gray-300'}`} />
                </div>

                {tokens.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {tokens.slice(0, 5).map(t => (
                      <span key={t.code} className="px-2 py-0.5 bg-gray-50 border border-gray-100 text-gray-600 rounded-lg text-[10px] font-mono">{t.code}</span>
                    ))}
                    {tokens.length > 5 && <span className="text-[10px] text-gray-400">+{tokens.length - 5}</span>}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-gray-50">
                  <span className={`text-[11px] font-semibold ${rc > 0 ? 'text-indigo-600' : 'text-gray-400'}`}>
                    {rc} {rc === 1 ? 'rule' : 'rules'}
                  </span>
                  <button onClick={() => setModal(ev)}
                    className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-indigo-600 transition-colors">
                    <Edit2 className="h-3.5 w-3.5" /> Edit
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {modal !== null && <EventModal ev={modal?.id ? modal : null} onClose={() => setModal(null)} />}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// RULES TAB
// ══════════════════════════════════════════════════════════════════════════════
function RulesTab() {
  const qc = useQueryClient()
  const [modal, setModal] = useState<any>(null)
  const [filterEvent, setFilterEvent] = useState('')

  const { data: events = [] } = useQuery({ queryKey: ['notif-events'], queryFn: notificationsApi.listEvents })
  const { data: rules  = [], isLoading } = useQuery({
    queryKey: ['notif-rules', filterEvent],
    queryFn:  () => notificationsApi.listRules(filterEvent || undefined),
  })

  const toggle = useMutation({
    mutationFn: (id: any) => notificationsApi.toggleRule(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notif-rules'] }),
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Toggle failed'),
  })
  const del = useMutation({
    mutationFn: (id: any) => notificationsApi.deleteRule(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['notif-rules'] }); toast.success('Rule deleted') },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Delete failed'),
  })

  return (
    <div>
      {/* Filter + Add */}
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <div className="flex gap-2 flex-wrap flex-1">
          <button onClick={() => setFilterEvent('')}
            className={`px-3 py-1.5 rounded-xl text-sm font-medium transition-colors ${!filterEvent ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            All events
          </button>
          {events.map(ev => (
            <button key={ev.code} onClick={() => setFilterEvent(ev.code)}
              className={`px-3 py-1.5 rounded-xl text-sm font-medium transition-colors ${filterEvent === ev.code ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              {ev.label}
            </button>
          ))}
        </div>
        <button onClick={() => setModal({})}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:shadow-md transition-shadow"
          style={{ background: 'linear-gradient(135deg,#0ea5e9,#6366f1)' }}>
          <Plus className="h-4 w-4" /> Add Rule
        </button>
      </div>

      {isLoading ? <Spinner /> : rules.length === 0 ? (
        <Empty icon={Zap} title="No rules yet" sub="Add a rule to start sending notifications when events fire" />
      ) : (
        <div className="space-y-3">
          {rules.map(r => (
            <div key={r.id}
              className={`bg-white rounded-2xl border shadow-sm p-5 transition-all ${r.is_active ? 'border-gray-100' : 'border-gray-100 opacity-50'}`}>
              <div className="flex items-start gap-4">
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-gray-800">{r.rule_name}</span>
                    <ChBadge channel={r.channel} />
                    <span className="text-[11px] font-mono text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded-lg">{r.event_code}</span>
                    {r.condition_expr && (
                      <span className="text-[11px] font-medium text-orange-600 bg-orange-50 px-2 py-0.5 rounded-lg flex items-center gap-1">
                        <Zap className="h-3 w-3" /> Conditional
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-[12px] text-gray-500">
                    <span className="flex items-center gap-1"><Users className="h-3 w-3" />{r.audience_type}: <strong className="text-gray-700">{r.audience_value}</strong></span>
                  </div>
                  <p className="text-[12px] text-gray-400 italic line-clamp-1">"{r.template_body}"</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button onClick={() => toggle.mutate(r.id)} title={r.is_active ? 'Deactivate' : 'Activate'}>
                    {r.is_active
                      ? <ToggleRight className="h-6 w-6 text-indigo-500 hover:text-indigo-700 transition-colors" />
                      : <ToggleLeft  className="h-6 w-6 text-gray-300 hover:text-gray-500 transition-colors" />}
                  </button>
                  <button onClick={() => setModal(r)} className="p-2 rounded-xl hover:bg-indigo-50 text-gray-400 hover:text-indigo-600 transition-colors">
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button onClick={() => { if (confirm('Delete this rule?')) del.mutate(r.id) }}
                    className="p-2 rounded-xl hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modal !== null && <RuleModal rule={modal?.id ? modal : null} events={events} onClose={() => setModal(null)} />}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// OUTBOX TAB
// ══════════════════════════════════════════════════════════════════════════════
function OutboxTab() {
  const _def = last7Days()
  const [filters, setFilters] = useState({ channel: '', status: '', event_code: '', date_from: _def.from, date_to: _def.to, page: 1 })
  const f = (k, v) => setFilters(p => ({ ...p, [k]: v, page: 1 }))

  const { data: rows = [], isLoading, refetch } = useQuery({
    queryKey: ['notif-outbox', filters],
    queryFn: () => notificationsApi.outbox(filters),
    // @ts-ignore -- react-query v5 dropped keepPreviousData
    keepPreviousData: true,
  })

  return (
    <div>
      {/* Filters */}
      <div className="flex items-center gap-3 mb-5 flex-wrap">
        {/* Channel chips */}
        <div className="flex gap-1.5">
          {['', ...CHANNELS].map(ch => (
            <button key={ch} onClick={() => f('channel', ch)}
              className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold transition-colors ${filters.channel === ch ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
              {ch || 'All'}
            </button>
          ))}
        </div>
        <div className="w-px h-5 bg-gray-200" />
        {/* Status chips */}
        <div className="flex gap-1.5">
          {['', 'PENDING', 'DELIVERED', 'FAILED', 'READ'].map(st => {
            const s = ST_STYLE[st]
            const active = filters.status === st
            return (
              <button key={st} onClick={() => f('status', st)}
                className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold transition-colors`}
                style={active && s ? { background: s.bg, color: s.color } : { background: '#f3f4f6', color: '#6b7280' }}>
                {st || 'All status'}
              </button>
            )
          })}
        </div>
        <input className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 w-40"
          placeholder="Event code…" value={filters.event_code} onChange={e => f('event_code', e.target.value)} />
        <div className="w-px h-5 bg-gray-200" />
        {/* Date range — defaults to last 7 days */}
        <DateRangeFilter
          from={filters.date_from}
          to={filters.date_to}
          onChange={({ from, to }) => setFilters(p => ({ ...p, date_from: from, date_to: to, page: 1 }))}
          onReset={() => { const d = last7Days(); setFilters(p => ({ ...p, date_from: d.from, date_to: d.to, page: 1 })) }}
        />
        <button onClick={() => refetch()} className="p-2 rounded-xl border hover:bg-gray-50 text-gray-400 transition-colors">
          <RefreshCw className="h-4 w-4" />
        </button>
        <span className="text-xs text-gray-400 ml-auto">{(rows as any[]).length} rows</span>
      </div>

      {isLoading ? <Spinner /> : (rows as any[]).length === 0 ? (
        <Empty icon={Package} title="No notifications found" sub="Try adjusting the filters above" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-100 shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b">
                {['#', 'Event', 'Channel', 'User', 'Title', 'Status', 'Sent'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {(rows as any[]).map((r: any) => (
                <tr key={r.id} className="bg-white hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 text-[11px] text-gray-300 font-mono">#{r.id}</td>
                  <td className="px-4 py-3 text-[11px] font-mono text-indigo-600 font-medium">{r.event_code || '—'}</td>
                  <td className="px-4 py-3"><ChBadge channel={r.channel} /></td>
                  <td className="px-4 py-3 text-[12px] text-gray-500">{r.user_id}</td>
                  <td className="px-4 py-3 text-[12px] max-w-xs truncate text-gray-700 font-medium" title={r.title}>{r.title}</td>
                  <td className="px-4 py-3"><StBadge status={r.status} /></td>
                  <td className="px-4 py-3 text-[11px] text-gray-400 whitespace-nowrap">
                    {r.created_at ? new Date(r.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── Shared helpers ────────────────────────────────────────────────────────────
function Spinner() {
  return <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-indigo-400" /></div>
}

function Empty({ icon: Icon, title, sub }) {
  return (
    <div className="text-center py-20">
      <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-4">
        <Icon className="h-8 w-8 text-gray-300" />
      </div>
      <p className="font-semibold text-gray-600 mb-1">{title}</p>
      <p className="text-sm text-gray-400">{sub}</p>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN
// ══════════════════════════════════════════════════════════════════════════════
const TABS = [
  { id: 'events', label: 'Events',  icon: Bell  },
  { id: 'rules',  label: 'Rules',   icon: Zap   },
  { id: 'outbox', label: 'Outbox',  icon: Send  },
]

export default function NotificationsAdmin() {
  const [tab, setTab] = useState('events')
  const { data: events = [] } = useQuery({ queryKey: ['notif-events'], queryFn: notificationsApi.listEvents })
  const { data: rules  = [] } = useQuery({ queryKey: ['notif-rules'],  queryFn: () => (notificationsApi.listRules as any)() })
  const activeRules = rules.filter(r => r.is_active).length

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Page header */}
      <div className="px-6 pt-8 pb-6" style={{ background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #6366f1 100%)' }}>
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
              <Bell className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">Notification Center</h1>
              <p className="text-white/60 text-sm">Event-driven notifications across all channels</p>
            </div>
          </div>
          {/* Stats row */}
          <div className="grid grid-cols-3 gap-4 mb-6">
            {[
              { label: 'Registered Events', value: events.length,                       sub: 'trigger sources'   },
              { label: 'Active Rules',       value: activeRules,                         sub: 'firing rules'      },
              { label: 'Total Rules',        value: rules.length,                        sub: 'configured rules'  },
            ].map(s => (
              <div key={s.label} className="bg-white/10 backdrop-blur-sm rounded-2xl px-5 py-4 border border-white/20">
                <p className="text-3xl font-bold text-white">{s.value}</p>
                <p className="text-[13px] font-semibold text-white/80 mt-0.5">{s.label}</p>
                <p className="text-[11px] text-white/40">{s.sub}</p>
              </div>
            ))}
          </div>
          {/* Tab nav */}
          <div className="flex gap-1 bg-white/10 rounded-xl p-1 w-fit">
            {TABS.map(t => {
              const Icon = t.icon
              return (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all ${
                    tab === t.id ? 'bg-white text-indigo-700 shadow-sm' : 'text-white/70 hover:text-white'
                  }`}>
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-6 py-8">
        {tab === 'events' && <EventsTab />}
        {tab === 'rules'  && <RulesTab  />}
        {tab === 'outbox' && <OutboxTab />}
      </div>
    </div>
  )
}
