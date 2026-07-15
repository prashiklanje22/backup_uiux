import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Bell, Plus, Edit2, Trash2, X, Loader2, ChevronDown, ChevronRight,
  ToggleLeft, ToggleRight, RefreshCw, Eye, Info, Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import notificationsApi from '../../core/api/notificationsApi'

const TABS = ['Events', 'Rules', 'Outbox']

const CHANNELS    = ['IN_APP', 'EMAIL', 'WHATSAPP', 'SMS']
const AUD_TYPES   = ['DYNAMIC_FIELD', 'ROLE', 'USER']
const OPS         = ['eq', 'neq', 'gt', 'lt', 'gte', 'lte', 'in', 'not_in']
const STATUS_OPTS = ['', 'PENDING', 'DELIVERED', 'FAILED', 'READ']

const CHANNEL_COLOR = {
  IN_APP:    { bg: '#eef2ff', text: '#4f46e5' },
  EMAIL:     { bg: '#fef3c7', text: '#d97706' },
  WHATSAPP:  { bg: '#dcfce7', text: '#16a34a' },
  SMS:       { bg: '#fce7f3', text: '#db2777' },
}

const STATUS_COLOR = {
  PENDING:   { bg: '#fef9c3', text: '#a16207' },
  DELIVERED: { bg: '#dcfce7', text: '#15803d' },
  FAILED:    { bg: '#fee2e2', text: '#dc2626' },
  READ:      { bg: '#f3f4f6', text: '#6b7280' },
}

function Badge({ value, map }) {
  const c = map[value] || { bg: '#f3f4f6', text: '#374151' }
  return (
    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
      style={{ background: c.bg, color: c.text }}>{value}</span>
  )
}

// ── Event Form Modal ──────────────────────────────────────────────────────────
function EventModal({ ev, onClose }) {
  const qc = useQueryClient()
  const isNew = !ev?.id
  const [form, setForm] = useState({
    code: ev?.code || '',
    label: ev?.label || '',
    module_code: ev?.module_code || '',
    description: ev?.description || '',
    payload_schema: ev?.payload_schema ? JSON.stringify(ev.payload_schema, null, 2) : '',
    is_active: ev?.is_active ?? true,
  })

  const save = useMutation({
    mutationFn: () => {
      let ps = null
      if (form.payload_schema.trim()) {
        try { ps = JSON.parse(form.payload_schema) } catch { throw new Error('Invalid JSON in payload schema') }
      }
      const data = { ...form, payload_schema: ps, module_code: form.module_code || null, description: form.description || null }
      return isNew ? notificationsApi.createEvent(data) : notificationsApi.updateEvent(ev.id, data)
    },
    onSuccess: () => {
      qc.invalidateQueries(['notif-events'])
      toast.success(isNew ? 'Event created' : 'Event updated')
      onClose()
    },
    onError: e => toast.error(e.message || e.response?.data?.detail || 'Save failed'),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="font-bold text-[15px]">{isNew ? 'Register Event' : 'Edit Event'}</h2>
          <button onClick={onClose}><X className="h-4 w-4 text-gray-400" /></button>
        </div>
        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          <Field label="Event Code *" hint="e.g. sanction.approved">
            <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.code}
              onChange={e => setForm(p => ({ ...p, code: e.target.value }))}
              disabled={!isNew} />
          </Field>
          <Field label="Label *">
            <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.label}
              onChange={e => setForm(p => ({ ...p, label: e.target.value }))} />
          </Field>
          <Field label="Module">
            <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.module_code}
              placeholder="sanction / budget / …"
              onChange={e => setForm(p => ({ ...p, module_code: e.target.value }))} />
          </Field>
          <Field label="Description">
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm" rows={2} value={form.description}
              onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
          </Field>
          <Field label="Payload Schema (JSON)" hint="Defines tokens available in templates">
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm font-mono" rows={5}
              placeholder='{"amount": "number", "applicant_name": "string", "created_by": "int"}'
              value={form.payload_schema}
              onChange={e => setForm(p => ({ ...p, payload_schema: e.target.value }))} />
          </Field>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={form.is_active}
              onChange={e => setForm(p => ({ ...p, is_active: e.target.checked }))} />
            Active
          </label>
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t">
          <button className="px-4 py-2 rounded-lg border text-sm" onClick={onClose}>Cancel</button>
          <button
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-1.5 disabled:opacity-50"
            style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}
            disabled={save.isPending || !form.code || !form.label}
            onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Rule Form Modal ───────────────────────────────────────────────────────────
function RuleModal({ rule, events, onClose }) {
  const qc = useQueryClient()
  const isNew = !rule?.id
  const [form, setForm] = useState({
    event_code:       rule?.event_code || '',
    rule_name:        rule?.rule_name || '',
    channel:          rule?.channel || 'IN_APP',
    template_subject: rule?.template_subject || '',
    template_body:    rule?.template_body || '',
    audience_type:    rule?.audience_type || 'DYNAMIC_FIELD',
    audience_value:   rule?.audience_value || '',
    condition_expr:   rule?.condition_expr ? JSON.stringify(rule.condition_expr, null, 2) : '',
    is_active:        rule?.is_active ?? true,
    priority:         rule?.priority ?? 0,
  })

  const selectedEvent = events.find(e => e.code === form.event_code)
  const tokens = selectedEvent?.payload_schema ? Object.keys(selectedEvent.payload_schema) : []

  const save = useMutation({
    mutationFn: () => {
      let ce = null
      if (form.condition_expr.trim()) {
        try { ce = JSON.parse(form.condition_expr) } catch { throw new Error('Invalid JSON in condition') }
      }
      const data = {
        ...form,
        condition_expr: ce,
        template_subject: form.template_subject || null,
        priority: Number(form.priority) || 0,
      }
      return isNew ? notificationsApi.createRule(data) : notificationsApi.updateRule(rule.id, data)
    },
    onSuccess: () => {
      qc.invalidateQueries(['notif-rules'])
      toast.success(isNew ? 'Rule created' : 'Rule updated')
      onClose()
    },
    onError: e => toast.error(e.message || e.response?.data?.detail || 'Save failed'),
  })

  const insertToken = (token) => {
    setForm(p => ({ ...p, template_body: p.template_body + `{{${token}}}` }))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-4 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="font-bold text-[15px]">{isNew ? 'Create Rule' : 'Edit Rule'}</h2>
          <button onClick={onClose}><X className="h-4 w-4 text-gray-400" /></button>
        </div>
        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Event *">
              <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.event_code}
                onChange={e => setForm(p => ({ ...p, event_code: e.target.value }))}>
                <option value="">— select event —</option>
                {events.map(ev => <option key={ev.code} value={ev.code}>{ev.label}</option>)}
              </select>
            </Field>
            <Field label="Channel *">
              <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.channel}
                onChange={e => setForm(p => ({ ...p, channel: e.target.value }))}>
                {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Rule Name *">
            <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.rule_name}
              placeholder="Notify branch manager on approval"
              onChange={e => setForm(p => ({ ...p, rule_name: e.target.value }))} />
          </Field>

          {/* Audience */}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Audience Type *">
              <select className="w-full border rounded-lg px-3 py-2 text-sm" value={form.audience_type}
                onChange={e => setForm(p => ({ ...p, audience_type: e.target.value }))}>
                {AUD_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Audience Value *"
              hint={
                form.audience_type === 'DYNAMIC_FIELD' ? 'payload field name e.g. created_by' :
                form.audience_type === 'ROLE'          ? 'role_code e.g. role_APPROVER' :
                                                         'user id (integer)'
              }>
              <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.audience_value}
                onChange={e => setForm(p => ({ ...p, audience_value: e.target.value }))} />
            </Field>
          </div>

          {/* Template */}
          {form.channel === 'EMAIL' && (
            <Field label="Subject">
              <input className="w-full border rounded-lg px-3 py-2 text-sm" value={form.template_subject}
                placeholder="Your sanction {{sanction_id}} has been approved"
                onChange={e => setForm(p => ({ ...p, template_subject: e.target.value }))} />
            </Field>
          )}
          <Field label="Message Body *">
            <textarea className="w-full border rounded-lg px-3 py-2 text-sm" rows={4}
              placeholder="Dear {{applicant_name}}, your application of ₹{{amount}} has been approved."
              value={form.template_body}
              onChange={e => setForm(p => ({ ...p, template_body: e.target.value }))} />
          </Field>

          {/* Token chips */}
          {tokens.length > 0 && (
            <div>
              <p className="text-[11px] text-gray-500 mb-1.5">Available tokens — click to insert into body:</p>
              <div className="flex flex-wrap gap-1.5">
                {tokens.map(t => (
                  <button key={t} onClick={() => insertToken(t)}
                    className="px-2 py-0.5 rounded-full text-[11px] font-mono border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors">
                    {`{{${t}}}`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Optional condition */}
          <details>
            <summary className="text-sm font-medium text-gray-600 cursor-pointer select-none">
              Condition (optional) — only fire when…
            </summary>
            <div className="mt-2">
              <Field label="Condition JSON" hint='e.g. {"field":"amount","op":"gt","value":100000}'>
                <textarea className="w-full border rounded-lg px-3 py-2 text-sm font-mono" rows={3}
                  value={form.condition_expr}
                  onChange={e => setForm(p => ({ ...p, condition_expr: e.target.value }))} />
              </Field>
              <p className="text-[11px] text-gray-400 mt-1">ops: eq neq gt lt gte lte in not_in</p>
            </div>
          </details>

          <div className="flex gap-4 items-center">
            <Field label="Priority">
              <input type="number" className="w-24 border rounded-lg px-3 py-2 text-sm" value={form.priority}
                onChange={e => setForm(p => ({ ...p, priority: e.target.value }))} />
            </Field>
            <label className="flex items-center gap-2 text-sm cursor-pointer mt-5">
              <input type="checkbox" checked={form.is_active}
                onChange={e => setForm(p => ({ ...p, is_active: e.target.checked }))} />
              Active
            </label>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t">
          <button className="px-4 py-2 rounded-lg border text-sm" onClick={onClose}>Cancel</button>
          <button
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-1.5 disabled:opacity-50"
            style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}
            disabled={save.isPending || !form.event_code || !form.rule_name || !form.template_body || !form.audience_value}
            onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Shared field wrapper ──────────────────────────────────────────────────────
function Field({ label, hint, children }) {
  return (
    <div>
      <label className="block text-[12px] font-semibold text-gray-600 mb-1">
        {label}
        {hint && <span className="font-normal text-gray-400 ml-1">({hint})</span>}
      </label>
      {children}
    </div>
  )
}

// ── Events Tab ────────────────────────────────────────────────────────────────
function EventsTab() {
  const qc = useQueryClient()
  const [modal, setModal] = useState(null) // null | {} | event obj

  const { data: events = [], isLoading } = useQuery({
    queryKey: ['notif-events'],
    queryFn: notificationsApi.listEvents,
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">
          Events are named triggers that your code fires. Admin configures rules per event.
        </p>
        <button
          onClick={() => setModal({})}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-white"
          style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}>
          <Plus className="h-4 w-4" /> Register Event
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-indigo-400" /></div>
      ) : events.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Bell className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p>No events registered yet.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                {['Code', 'Label', 'Module', 'Tokens', 'Status', ''].map(h => (
                  <th key={h} className="text-left px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map(ev => (
                <tr key={ev.id} className="border-b hover:bg-gray-50 transition-colors">
                  <td className="px-3 py-3 font-mono text-[12px] text-indigo-700">{ev.code}</td>
                  <td className="px-3 py-3 font-medium">{ev.label}</td>
                  <td className="px-3 py-3 text-gray-500">{ev.module_code || '—'}</td>
                  <td className="px-3 py-3">
                    {ev.payload_schema ? (
                      <div className="flex flex-wrap gap-1">
                        {Object.keys(ev.payload_schema).slice(0, 4).map(k => (
                          <span key={k} className="px-1.5 py-0.5 bg-indigo-50 text-indigo-600 rounded text-[10px] font-mono">{k}</span>
                        ))}
                        {Object.keys(ev.payload_schema).length > 4 && (
                          <span className="text-[10px] text-gray-400">+{Object.keys(ev.payload_schema).length - 4}</span>
                        )}
                      </div>
                    ) : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${ev.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
                      {ev.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <button onClick={() => setModal(ev)} className="text-gray-400 hover:text-indigo-600 transition-colors">
                      <Edit2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal !== null && (
        <EventModal ev={modal?.id ? modal : null} onClose={() => setModal(null)} />
      )}
    </div>
  )
}

// ── Rules Tab ─────────────────────────────────────────────────────────────────
function RulesTab() {
  const qc = useQueryClient()
  const [modal, setModal] = useState(null)
  const [filterEvent, setFilterEvent] = useState('')

  const { data: events = [] } = useQuery({ queryKey: ['notif-events'], queryFn: notificationsApi.listEvents })
  const { data: rules = [], isLoading } = useQuery({
    queryKey: ['notif-rules', filterEvent],
    queryFn: () => notificationsApi.listRules(filterEvent || undefined),
  })

  const toggle = useMutation({
    mutationFn: (id) => notificationsApi.toggleRule(id),
    onSuccess: () => qc.invalidateQueries(['notif-rules']),
    onError: e => toast.error(e.response?.data?.detail || 'Toggle failed'),
  })

  const del = useMutation({
    mutationFn: (id) => notificationsApi.deleteRule(id),
    onSuccess: () => { qc.invalidateQueries(['notif-rules']); toast.success('Rule deleted') },
    onError: e => toast.error(e.response?.data?.detail || 'Delete failed'),
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-4 gap-3">
        <select className="border rounded-lg px-3 py-2 text-sm w-56"
          value={filterEvent} onChange={e => setFilterEvent(e.target.value)}>
          <option value="">All events</option>
          {events.map(ev => <option key={ev.code} value={ev.code}>{ev.label}</option>)}
        </select>
        <button
          onClick={() => setModal({})}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-white"
          style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}>
          <Plus className="h-4 w-4" /> Add Rule
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-indigo-400" /></div>
      ) : rules.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Zap className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p>No rules yet. Add a rule to start sending notifications.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {rules.map(r => (
            <div key={r.id} className={`border rounded-xl p-4 transition-colors ${r.is_active ? 'bg-white' : 'bg-gray-50 opacity-60'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-semibold text-sm">{r.rule_name}</span>
                    <Badge value={r.channel} map={CHANNEL_COLOR} />
                    <span className="text-[11px] text-indigo-600 font-mono bg-indigo-50 px-1.5 py-0.5 rounded">{r.event_code}</span>
                  </div>
                  <p className="text-[12px] text-gray-500 truncate">
                    <span className="font-medium text-gray-600">{r.audience_type}</span>: {r.audience_value}
                    {r.condition_expr && <span className="ml-2 text-orange-500">⚡ condition set</span>}
                  </p>
                  <p className="text-[12px] text-gray-400 mt-1 truncate italic">"{r.template_body}"</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button onClick={() => toggle.mutate(r.id)} title="Toggle active"
                    className="text-gray-400 hover:text-indigo-600 transition-colors">
                    {r.is_active
                      ? <ToggleRight className="h-5 w-5 text-indigo-500" />
                      : <ToggleLeft className="h-5 w-5" />}
                  </button>
                  <button onClick={() => setModal(r)} className="text-gray-400 hover:text-indigo-600 transition-colors">
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button onClick={() => { if (confirm('Delete this rule?')) del.mutate(r.id) }}
                    className="text-gray-400 hover:text-red-500 transition-colors">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modal !== null && (
        <RuleModal rule={modal?.id ? modal : null} events={events} onClose={() => setModal(null)} />
      )}
    </div>
  )
}

// ── Outbox Tab ────────────────────────────────────────────────────────────────
function OutboxTab() {
  const [filters, setFilters] = useState({ channel: '', status: '', event_code: '' })
  const [page, setPage] = useState(1)

  const { data: rows = [], isLoading, refetch } = useQuery({
    queryKey: ['notif-outbox', filters, page],
    queryFn: () => notificationsApi.outbox({ ...filters, page, page_size: 50 }),
    keepPreviousData: true,
  })

  const f = (k, v) => { setFilters(p => ({ ...p, [k]: v })); setPage(1) }

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <select className="border rounded-lg px-3 py-2 text-sm" value={filters.channel}
          onChange={e => f('channel', e.target.value)}>
          <option value="">All channels</option>
          {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="border rounded-lg px-3 py-2 text-sm" value={filters.status}
          onChange={e => f('status', e.target.value)}>
          {STATUS_OPTS.map(s => <option key={s} value={s}>{s || 'All statuses'}</option>)}
        </select>
        <input className="border rounded-lg px-3 py-2 text-sm w-44" placeholder="Event code…"
          value={filters.event_code} onChange={e => f('event_code', e.target.value)} />
        <button onClick={() => refetch()} className="p-2 rounded-lg border hover:bg-gray-50 transition-colors">
          <RefreshCw className="h-4 w-4 text-gray-500" />
        </button>
        <span className="text-xs text-gray-400 ml-auto">{rows.length} rows</span>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-indigo-400" /></div>
      ) : rows.length === 0 ? (
        <div className="text-center py-16 text-gray-400">No records match the filter.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                {['ID', 'Event', 'Channel', 'User', 'Title', 'Status', 'Created'].map(h => (
                  <th key={h} className="text-left px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className="border-b hover:bg-gray-50">
                  <td className="px-3 py-2.5 text-gray-400 text-[12px]">#{r.id}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-indigo-600">{r.event_code || '—'}</td>
                  <td className="px-3 py-2.5"><Badge value={r.channel} map={CHANNEL_COLOR} /></td>
                  <td className="px-3 py-2.5 text-[12px]">{r.user_id}</td>
                  <td className="px-3 py-2.5 max-w-xs truncate text-[12px]" title={r.title}>{r.title}</td>
                  <td className="px-3 py-2.5"><Badge value={r.status} map={STATUS_COLOR} /></td>
                  <td className="px-3 py-2.5 text-gray-400 text-[11px] whitespace-nowrap">
                    {r.created_at ? new Date(r.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows.length === 50 && (
        <div className="flex justify-center mt-4">
          <button className="px-4 py-2 border rounded-lg text-sm hover:bg-gray-50" onClick={() => setPage(p => p + 1)}>
            Load more
          </button>
        </div>
      )}
    </div>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function NotificationsAdmin() {
  const [tab, setTab] = useState(0)

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center"
          style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)' }}>
          <Bell className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Notifications</h1>
          <p className="text-sm text-gray-500">Configure event-driven notification rules</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b mb-6 gap-1">
        {TABS.map((t, i) => (
          <button key={t}
            onClick={() => setTab(i)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              tab === i
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 0 && <EventsTab />}
      {tab === 1 && <RulesTab />}
      {tab === 2 && <OutboxTab />}
    </div>
  )
}
