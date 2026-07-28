import React, { useState, useEffect, useMemo, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useParams, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  Plus, Trash2, Save, ArrowLeft, ToggleLeft, ToggleRight,
  GripVertical, Wand2, Code2, ChevronDown, RefreshCw,
  Search, Zap, ChevronRight, AlertCircle, FileCode2,
  Layers, Filter, HelpCircle,
} from 'lucide-react'
import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import client from '../../core/api/client'
import featureFlags from '../../config/featureFlags'

const api = {
  rules:      (fc)    => client.get('/admin/form-rules', { params: { form_code: fc } }).then(r => r.data),
  forms:      ()      => client.get('/admin/form-rules/forms').then(r => r.data),
  create:     (d)     => client.post('/admin/form-rules', d).then(r => r.data),
  update:     (id, d) => client.put(`/admin/form-rules/${id}`, d).then(r => r.data),
  delete:     (id)    => client.delete(`/admin/form-rules/${id}`),
  procedures: ()      => client.get('/admin/procedures').then(r => r.data),
  params:     (id)    => client.get(`/admin/procedures/${id}/params`).then(r => r.data),
  formCols:   (fc)    => client.get(`/admin/tables/${fc}`).then(r => r.data?.columns || []),
  notifEvents: ()     => client.get('/notif/admin/events').then(r => r.data),
}

const EVENTS = [
  { value: 'after_create',           label: 'After Create',           short: 'Create',        color: '#10b981' },
  { value: 'after_update',           label: 'After Update',           short: 'Update',        color: '#3b82f6' },
  { value: 'after_create_or_update', label: 'After Create or Update', short: 'Create/Update', color: '#6366f1' },
  { value: 'after_status_change',    label: 'After Status Change',    short: 'Status →',      color: '#f59e0b' },
]

const OPERATORS = ['=', '!=', '>', '<', '>=', '<=', 'IS NULL', 'IS NOT NULL']

const SYSTEM_PARAMS = [
  { value: ':__record_id', label: ':__record_id — saved record ID' },
  { value: ':__user_id',   label: ':__user_id — current user ID' },
  { value: ':__today',     label: ':__today — today\'s date' },
  { value: ':__event',     label: ':__event — event name' },
]

const BLANK_RULE = {
  form_code: '', event: 'after_create', status_to: '',
  condition_field: '', condition_operator: '', condition_value: '',
  action_type: 'SQL', notif_event_code: '',
  sql: '', description: '', order_index: 0, is_active: true,
}

// ── Infer module label from display name ──────────────────────────────────────
function inferModule(displayName) {
  const words = displayName.trim().split(/\s+/)
  return words.length > 1 ? words[0] : 'General'
}

// ── Procedure Builder ─────────────────────────────────────────────────────────
function ProcedureBuilder({ formCode, initialSql, onChange }) {
  const [selectedProcId, setSelectedProcId] = useState<any>(null)
  const [mappings, setMappings]             = useState<any>({})
  const [loadingParams, setLoadingParams]   = useState(false)
  const [params, setParams]                 = useState<any[]>([])

  const { data: procedures = [] } = useQuery({ queryKey: ['procedures'], queryFn: api.procedures })
  const { data: formCols = [] }   = useQuery({ queryKey: ['form-cols', formCode], queryFn: () => api.formCols(formCode), enabled: !!formCode })

  useEffect(() => {
    if (!initialSql || procedures.length === 0) return
    const m = initialSql.match(/CALL\s+(\w+)\s*\(/i)
    if (!m) return
    const found = procedures.find(p => p.name.toLowerCase() === m[1].toLowerCase())
    if (found) setSelectedProcId(found.id)
  }, [initialSql, procedures])

  useEffect(() => {
    if (!selectedProcId) { setParams([]); return }
    setLoadingParams(true)
    api.params(selectedProcId).then(p => {
      setParams(p)
      const newMappings: any = {}
      p.forEach(param => {
        const bare = param.name.replace(/^p_/, '')
        const match = formCols.find(c => c.column_code === bare || c.column_code === param.name)
        if (match) newMappings[param.name] = `:${match.column_code}`
      })
      setMappings(prev => ({ ...newMappings, ...prev }))
    }).finally(() => setLoadingParams(false))
  }, [selectedProcId])

  useEffect(() => {
    if (!selectedProcId || params.length === 0) return
    const proc = procedures.find(p => p.id === selectedProcId)
    if (!proc) return
    const args = params.map(p => {
      const v = mappings[p.name] || ''
      if (!v) return 'NULL'
      if (v.startsWith('CONST:')) return v.slice(6)
      return v
    })
    onChange(`CALL ${proc.name}(${args.join(', ')})`)
  }, [mappings, selectedProcId, params])

  const setMapping = (paramName, value) =>
    setMappings(prev => ({ ...prev, [paramName]: value }))

  const selectedProc = procedures.find(p => p.id === selectedProcId)

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Procedure</label>
        <select value={selectedProcId || ''} onChange={e => { setSelectedProcId(e.target.value ? Number(e.target.value) : null); setMappings({}) }}
          className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400">
          <option value="">— select a procedure —</option>
          {procedures.map(p => <option key={p.id} value={p.id}>{p.display_name} ({p.name})</option>)}
        </select>
      </div>

      {selectedProcId && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              Parameter Mapping
              {loadingParams && <RefreshCw className="h-3 w-3 animate-spin text-slate-400" />}
            </label>
            {params.length > 0 && (
              <span className="text-[10px] text-slate-400">{params.length} param{params.length !== 1 ? 's' : ''}</span>
            )}
          </div>

          {params.length === 0 && !loadingParams && (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-xs text-amber-700">
              <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
              No parameters detected. Deploy the procedure first, or check its SQL signature.
            </div>
          )}

          {params.map(param => {
            const val = mappings[param.name] || ''
            const isConst  = val.startsWith('CONST:')
            const isSystem = SYSTEM_PARAMS.some(s => s.value === val)
            const sourceType = isConst ? 'const' : isSystem ? 'system' : val ? 'field' : ''
            return (
              <div key={param.name}
                className="flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="w-32 flex-shrink-0">
                  <p className="text-xs font-mono font-semibold text-indigo-700">{param.name}</p>
                  <p className="text-[10px] text-slate-400 uppercase font-medium">{param.type}</p>
                </div>
                <ChevronRight className="h-3 w-3 text-slate-300 flex-shrink-0" />
                <select value={sourceType}
                  onChange={e => {
                    const t = e.target.value
                    if (t === 'field')  setMapping(param.name, formCols[0] ? `:${formCols[0].column_code}` : '')
                    if (t === 'system') setMapping(param.name, ':__record_id')
                    if (t === 'const')  setMapping(param.name, 'CONST:')
                    if (!t)             setMapping(param.name, '')
                  }}
                  className="border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400">
                  <option value="">— source —</option>
                  <option value="field">Form Field</option>
                  <option value="system">System Value</option>
                  <option value="const">Constant</option>
                </select>
                {sourceType === 'field' && (
                  <select value={val} onChange={e => setMapping(param.name, e.target.value)}
                    className="flex-1 border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400">
                    <option value="">— pick column —</option>
                    {formCols.map(c => <option key={c.column_code} value={`:${c.column_code}`}>{c.column_label} ({c.column_code})</option>)}
                  </select>
                )}
                {sourceType === 'system' && (
                  <select value={val} onChange={e => setMapping(param.name, e.target.value)}
                    className="flex-1 border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400">
                    {SYSTEM_PARAMS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                )}
                {sourceType === 'const' && (
                  <input value={val.slice(6)} onChange={e => setMapping(param.name, `CONST:${e.target.value}`)}
                    placeholder="fixed value"
                    className="flex-1 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400" />
                )}
              </div>
            )
          })}
        </div>
      )}

      {selectedProc && params.length > 0 && (
        <div className="rounded-xl overflow-hidden border border-slate-700">
          <div className="px-3 py-2 bg-[#1a1a2e] border-b border-slate-700 flex items-center gap-2">
            <Code2 className="h-3 w-3 text-indigo-400" />
            <span className="text-[9px] text-slate-400 uppercase tracking-widest font-bold">Generated SQL</span>
          </div>
          <div className="bg-[#12121f] px-3 py-2.5">
            <code className="text-xs font-mono text-green-300">
              CALL {selectedProc.name}({params.map(p => mappings[p.name]?.startsWith('CONST:') ? mappings[p.name].slice(6) : (mappings[p.name] || 'NULL')).join(', ')})
            </code>
          </div>
        </div>
      )}
    </div>
  )
}


// ── Rule Editor ───────────────────────────────────────────────────────────────
function RuleEditor({ rule, formCode, onSave, onCancel }: any) {
  const [form, setForm] = useState(rule ? { ...rule } : { ...BLANK_RULE, form_code: formCode })
  const [mode, setMode] = useState<any>(() => {
    if (!rule?.sql) return 'builder'
    return rule.sql.trim().toUpperCase().startsWith('CALL') ? 'builder' : 'raw'
  })
  const [saving, setSaving] = useState(false)

  const { data: formCols = [] } = useQuery({
    queryKey: ['form-cols', formCode],
    queryFn: () => api.formCols(formCode),
    enabled: !!formCode,
  })

  const { data: notifEvents = [] } = useQuery({
    queryKey: ['notif-events'],
    queryFn: api.notifEvents,
  })

  const handleSave = async () => {
    setSaving(true)
    try { await onSave(form) } finally { setSaving(false) }
  }

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const event = EVENTS.find(e => e.value === form.event)

  return (
    <div className="bg-white border border-indigo-200 rounded-2xl shadow-sm overflow-hidden">
      {/* Editor header */}
      <div className="px-5 py-3.5 flex items-center justify-between"
        style={{ background: 'linear-gradient(135deg, #eef2ff, #f5f3ff)', borderBottom: '1px solid #e0e7ff' }}>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-indigo-100 flex items-center justify-center">
            <Zap className="h-3.5 w-3.5 text-indigo-600" />
          </div>
          <p className="text-sm font-bold text-indigo-900">
            {rule ? 'Edit Rule' : 'New Rule'}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={onCancel}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium transition-colors">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 font-semibold shadow-sm transition-colors">
            <Save className="h-3 w-3" />
            {saving ? 'Saving…' : 'Save Rule'}
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Event + status */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Trigger Event</label>
            <select value={form.event} onChange={e => set('event', e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400">
              {EVENTS.map(e => <option key={e.value} value={e.value}>{e.label}</option>)}
            </select>
          </div>
          {form.event === 'after_status_change' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Status To <span className="text-slate-400 font-normal">(blank = any)</span>
              </label>
              <input value={form.status_to} onChange={e => set('status_to', e.target.value)}
                placeholder="e.g. APPROVED"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Description</label>
              <input value={form.description} onChange={e => set('description', e.target.value)}
                placeholder="What does this rule do?"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
            </div>
          )}
        </div>

        {/* Condition */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Condition
            <span className="text-slate-400 font-normal ml-1">— leave blank to always run</span>
          </label>
          <div className="flex gap-2">
            <select value={form.condition_field} onChange={e => set('condition_field', e.target.value)}
              className="flex-1 border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400">
              <option value="">— pick field —</option>
              {formCols.map(c => <option key={c.column_code} value={c.column_code}>{c.column_label} ({c.column_code})</option>)}
            </select>
            <select value={form.condition_operator} onChange={e => set('condition_operator', e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400">
              <option value="">op</option>
              {OPERATORS.map(op => <option key={op} value={op}>{op}</option>)}
            </select>
            {!['IS NULL', 'IS NOT NULL'].includes(form.condition_operator) && (
              <input value={form.condition_value} onChange={e => set('condition_value', e.target.value)}
                placeholder="value"
                className="flex-1 border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
            )}
          </div>
        </div>

        {/* Action type selector */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-2">Action Type</label>
          <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs w-fit">
            <button onClick={() => set('action_type', 'SQL')}
              className={`flex items-center gap-1.5 px-3 py-1.5 font-semibold transition-colors ${form.action_type !== 'FIRE_EVENT' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>
              <Code2 className="h-3 w-3" /> Execute SQL
            </button>
            <button onClick={() => set('action_type', 'FIRE_EVENT')}
              className={`flex items-center gap-1.5 px-3 py-1.5 font-semibold transition-colors ${form.action_type === 'FIRE_EVENT' ? 'bg-violet-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>
              <Zap className="h-3 w-3" /> Fire Notification
            </button>
          </div>
        </div>

        {/* Action body — SQL or FIRE_EVENT */}
        {form.action_type === 'FIRE_EVENT' ? (
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Notification Event</label>
            <select value={form.notif_event_code} onChange={e => set('notif_event_code', e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 focus:outline-none focus:ring-2 focus:ring-violet-400">
              <option value="">— select event —</option>
              {notifEvents.map(ev => (
                <option key={ev.code} value={ev.code}>{ev.name} ({ev.code})</option>
              ))}
            </select>
            <p className="mt-2 text-xs text-slate-400 flex items-start gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-violet-400" />
              The record's fields are automatically sent as the notification payload. No SQL needed.
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-600">Action SQL</label>
              <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs">
                <button onClick={() => setMode('builder')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 font-semibold transition-colors ${mode === 'builder' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>
                  <Wand2 className="h-3 w-3" /> Procedure Builder
                </button>
                <button onClick={() => setMode('raw')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 font-semibold transition-colors ${mode === 'raw' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>
                  <Code2 className="h-3 w-3" /> Raw SQL
                </button>
              </div>
            </div>
            {mode === 'builder' ? (
              <ProcedureBuilder formCode={formCode} initialSql={form.sql} onChange={sql => set('sql', sql)} />
            ) : (
              <textarea value={form.sql} onChange={e => set('sql', e.target.value)}
                rows={4} spellCheck={false}
                placeholder="CALL my_procedure(:param1, :param2) or any SQL..."
                className="w-full border border-slate-200 rounded-xl px-3 py-3 text-sm font-mono bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-400 resize-none" />
            )}
          </div>
        )}

        {/* Order + active */}
        <div className="flex items-center justify-between pt-1 border-t border-slate-100">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <div className={`w-9 h-5 rounded-full transition-colors ${form.is_active ? 'bg-indigo-500' : 'bg-slate-200'}`}
                onClick={() => set('is_active', !form.is_active)}>
                <div className={`w-4 h-4 bg-white rounded-full shadow-sm mt-0.5 transition-transform duration-200 ${form.is_active ? 'translate-x-4' : 'translate-x-0.5'}`} />
              </div>
              <span className="text-sm text-slate-600">Active</span>
            </label>
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-500 font-medium">Order</label>
              <input type="number" value={form.order_index} onChange={e => set('order_index', parseInt(e.target.value) || 0)}
                className="w-16 border border-slate-200 rounded-lg px-2 py-1 text-sm text-center focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}


// ── Rule Row ──────────────────────────────────────────────────────────────────
function RuleRow({ rule, onEdit, onDelete, onToggle }) {
  const event = EVENTS.find(e => e.value === rule.event)
  return (
    <div className="bg-white border border-slate-200 rounded-2xl hover:border-indigo-200 hover:shadow-sm transition-all group">
      <div className="flex items-start gap-3 px-4 py-3.5">
        {/* Drag handle */}
        <GripVertical className="h-4 w-4 text-slate-300 mt-0.5 flex-shrink-0 cursor-grab" />

        {/* Event badge + content */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            {event && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full"
                style={{ background: `${event.color}15`, color: event.color, border: `1px solid ${event.color}30` }}>
                <span className="w-1 h-1 rounded-full" style={{ background: event.color }} />
                {event.short}
              </span>
            )}
            {rule.status_to && (
              <span className="text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full">
                → {rule.status_to}
              </span>
            )}
            {rule.condition_field && (
              <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full font-mono">
                if {rule.condition_field} {rule.condition_operator} {rule.condition_value}
              </span>
            )}
            {!rule.is_active && (
              <span className="text-[10px] bg-slate-100 text-slate-400 px-2 py-0.5 rounded-full font-medium">
                inactive
              </span>
            )}
          </div>
          {rule.description && (
            <p className="text-xs text-slate-600 font-medium">{rule.description}</p>
          )}
          <div className="flex items-center gap-1.5">
            <Code2 className="h-3 w-3 text-slate-300 flex-shrink-0" />
            <p className="text-[11px] font-mono text-slate-500 truncate">{rule.sql}</p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={() => onToggle(rule)}
            className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            title={rule.is_active ? 'Deactivate' : 'Activate'}>
            {rule.is_active
              ? <ToggleRight className="h-4 w-4 text-indigo-500" />
              : <ToggleLeft className="h-4 w-4 text-slate-400" />}
          </button>
          <button onClick={() => onEdit(rule)}
            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-indigo-600 hover:bg-indigo-50 transition-colors">
            Edit
          </button>
          <button onClick={() => onDelete(rule.id)}
            className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}


// ── Form Picker ───────────────────────────────────────────────────────────────
function FormPicker({ forms, activeFormCode, onSelect }) {
  const [search, setSearch] = useState('')
  const [moduleFilter, setModuleFilter] = useState('')   // '' = all modules

  const modLabel = (f) => f.module_name || inferModule(f.display_name)

  // Distinct module list for the filter dropdown
  const moduleOptions = useMemo<any>(() => {
    const s = new Set(forms.map(modLabel))
    return ([...s] as string[]).sort((a, b) => a.localeCompare(b))
  }, [forms])

  const filtered = useMemo<any>(() => {
    const q = search.trim().toLowerCase()
    return forms.filter(f => {
      if (moduleFilter && modLabel(f) !== moduleFilter) return false
      if (!q) return true
      return f.display_name.toLowerCase().includes(q) || f.table_code.toLowerCase().includes(q)
    })
  }, [forms, search, moduleFilter])

  // Group by module
  const groups = useMemo<any>(() => {
    const g: any = {}
    filtered.forEach(f => {
      const mod = modLabel(f)
      if (!g[mod]) g[mod] = []
      g[mod].push(f)
    })
    return g
  }, [filtered])

  const totalRules = forms.reduce((s, f) => s + (f.rule_count || 0), 0)

  return (
    <aside id="fr-picker-panel" className="w-72 flex-shrink-0 flex flex-col bg-white"
      style={{ borderRight: '1px solid #e2e8f0' }}>

      {/* Header */}
      <div className="px-4 py-4 flex-shrink-0" style={{ borderBottom: '1px solid #e2e8f0' }}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-100 flex items-center justify-center">
              <FileCode2 className="h-3.5 w-3.5 text-indigo-600" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800">Select Form</h2>
              <p className="text-[10px] text-slate-400">
                {forms.length} forms · {totalRules} rule{totalRules !== 1 ? 's' : ''}
              </p>
            </div>
          </div>
        </div>
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
            placeholder="Search by name or code…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch('')}
              className="absolute right-2 top-1.5 p-0.5 text-slate-400 hover:text-slate-600">
              <Filter className="h-3 w-3" />
            </button>
          )}
        </div>
        {/* Module filter */}
        <div className="relative mt-2">
          <Filter className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          <select
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50 appearance-none"
            value={moduleFilter}
            onChange={e => setModuleFilter(e.target.value)}
          >
            <option value="">All modules ({forms.length})</option>
            {moduleOptions.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Form list grouped */}
      <div className="flex-1 overflow-y-auto py-2 px-2"
        style={{ scrollbarWidth: 'thin', scrollbarColor: '#ddd6fe transparent' }}>
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <FileCode2 className="h-8 w-8 text-slate-200 mb-2" />
            <p className="text-xs text-slate-400">No forms match "{search}"</p>
          </div>
        ) : (
          Object.entries(groups).map(([mod, modForms]: [string, any]) => (
            <div key={mod} className="mb-2">
              {/* Module header */}
              {Object.keys(groups).length > 1 && (
                <div className="flex items-center gap-2 px-2 py-1.5 mb-0.5">
                  <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">{mod}</span>
                  <div className="flex-1 h-px bg-slate-100" />
                  <span className="text-[9px] text-slate-300">{modForms.length}</span>
                </div>
              )}
              {/* Form items */}
              {modForms.map(f => {
                const isActive = activeFormCode === f.table_code
                return (
                  <button key={f.table_code} onClick={() => onSelect(f.table_code)}
                    className="w-full text-left px-3 py-2.5 rounded-xl mb-0.5 transition-all flex items-center justify-between group"
                    style={{
                      background: isActive ? 'rgba(99,102,241,0.08)' : '',
                      boxShadow: isActive ? 'inset 2px 0 0 #6366f1' : '',
                    }}
                    onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#f8fafc' }}
                    onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = '' }}>
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-semibold truncate ${isActive ? 'text-indigo-700' : 'text-slate-700'}`}>
                        {f.display_name}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                        {f.table_code}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                      {f.rule_count > 0 && (
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          isActive ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-500'
                        }`}>
                          {f.rule_count}
                        </span>
                      )}
                      <ChevronRight className={`h-3 w-3 ${isActive ? 'text-indigo-400' : 'text-slate-300 group-hover:text-slate-400'}`} />
                    </div>
                  </button>
                )
              })}
            </div>
          ))
        )}
      </div>
    </aside>
  )
}


// ── Main Page ─────────────────────────────────────────────────────────────────
export default function FormRules() {
  const { formCode: urlFormCode } = useParams()
  const navigate                  = useNavigate()
  const qc                        = useQueryClient()

  const [activeFormCode, setActiveFormCode] = useState(urlFormCode || '')
  const [editing, setEditing]               = useState<any>(null)
  const [showPicker, setShowPicker]         = useState(!urlFormCode)
  const driverRef = useRef<any>(null)

  const { data: forms = [], isLoading: formsLoading } = useQuery({
    queryKey: ['rule-forms'],
    queryFn: api.forms,
  })
  const { data: rules = [], isLoading: rulesLoading } = useQuery({
    queryKey: ['form-rules', activeFormCode],
    queryFn: () => api.rules(activeFormCode),
    enabled: !!activeFormCode,
  })

  const mutDelete = useMutation({
    mutationFn: api.delete,
    onSuccess:  () => {
      qc.invalidateQueries({ queryKey: ['form-rules', activeFormCode] })
      qc.invalidateQueries({ queryKey: ['rule-forms'] })
      toast.success('Rule deleted')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Delete failed'),
  })

  const handleSave = async (form) => {
    try {
      editing === 'new' ? await api.create(form) : await api.update(editing.id, form)
      qc.invalidateQueries({ queryKey: ['form-rules', activeFormCode] })
      qc.invalidateQueries({ queryKey: ['rule-forms'] })
      setEditing(null)
      toast.success(editing === 'new' ? 'Rule created' : 'Rule updated')
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Save failed')
    }
  }

  const handleToggle = async (rule) => {
    await api.update(rule.id, { ...rule, is_active: !rule.is_active })
    qc.invalidateQueries({ queryKey: ['form-rules', activeFormCode] })
    toast.success(rule.is_active ? 'Rule deactivated' : 'Rule activated')
  }

  const handleSelectForm = (code) => {
    setActiveFormCode(code)
    setEditing(null)
  }

  const startFormRulesTour = () => {
    if (!featureFlags.ENABLE_TOUR) return
    driverRef.current?.destroy()

    const dObj = driver({
      showProgress: true, animate: true, overlayOpacity: 0.45,
// @ts-ignore -- driver.js Config type lacks allowHTML
      smoothScroll: true, allowClose: true, allowHTML: true,
      stagePadding: 8, stageRadius: 10,
      popoverClass: 'gfp-tour-popover',
      progressText: 'Step {{current}} of {{total}}',
      nextBtnText: 'Next →', prevBtnText: '← Back', doneBtnText: '✓ Done',
      steps: [
        {
          element: '#fr-topbar',
          popover: {
            title: '⚡ Form Rules',
            description: 'Form Rules attach <strong>automatic database actions</strong> to form events. When a user saves or submits a form, a rule can call a stored Procedure — for example, inserting budget allocation rows the moment a Budget Estimate is approved.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#fr-picker-panel',
          popover: {
            title: '📁 Form Picker',
            description: 'Select the form whose events you want to automate. Forms are grouped by module. The <strong>badge</strong> on each form shows how many rules are already configured. Click a form to open its rule list on the right.',
            side: 'right', align: 'start',
          },
        },
        {
          element: '#fr-title',
          popover: {
            title: '🎯 Selected Form',
            description: 'Once you pick a form, its name appears here along with the count of active and inactive rules. All rules shown on the right belong to this form only — switch the form to manage another set.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#fr-rules-content',
          popover: {
            title: '📜 Rules List',
            description: 'Each card is one rule. The <strong>coloured badge</strong> shows its trigger event (After Create, After Update…). The <strong>code snippet</strong> shows the SQL action (usually a <code>CALL</code> to a stored procedure). Use the <strong>toggle</strong> to enable/disable a rule without deleting it.',
            side: 'top', align: 'start',
          },
        },
        {
          popover: {
            title: '➕ Adding a New Rule',
            description: 'With a form selected, an <strong>Add Rule</strong> button appears in the top-right corner. Click it to open the rule editor.',
          },
        },
        {
          popover: {
            title: '🔔 Trigger Event',
            description: 'Choose <em>when</em> the rule fires: <strong>After Create</strong> (first save), <strong>After Update</strong> (edits), <strong>After Create or Update</strong> (both), or <strong>After Status Change</strong> (approval transitions). If you pick Status Change, set the target status (e.g. <code>APPROVED</code>).',
          },
        },
        {
          popover: {
            title: '🔀 Condition (Optional)',
            description: 'Add a <strong>field condition</strong> to make the rule run only when a form field meets a specific value — e.g. run only if <code>department_id = 5</code>. Leave blank to always run the action.',
          },
        },
        {
          popover: {
            title: '⚙️ Action SQL',
            description: 'Use <strong>Procedure Builder</strong> to pick a deployed stored procedure and map its parameters to form fields — GFP writes the <code>CALL</code> statement for you. Or switch to <strong>Raw SQL</strong> to write any SQL manually, with <code>:__record_id</code>, <code>:__user_id</code>, and <code>:__today</code> as built-in tokens.',
          },
        },
        {
          popover: {
            title: '✅ Save & Activate',
            description: 'Click <strong>Save Rule</strong> to create the rule. It runs automatically from that point on. Use the <strong>Active toggle</strong> on each rule card to pause it without deleting — handy during testing or maintenance.',
          },
        },
      ],
    })

    driverRef.current = dObj
    dObj.drive()
  }

  const selectedForm = forms.find(f => f.table_code === activeFormCode)
  const activeRules   = rules.filter(r => r.is_active).length
  const inactiveRules = rules.length - activeRules

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-slate-50">

      {/* ── Form picker ── */}
      {(showPicker || !urlFormCode) && (
        <FormPicker
          forms={forms}
          activeFormCode={activeFormCode}
          onSelect={handleSelectForm}
        />
      )}

      {/* ── Rules panel ── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Topbar */}
        <div id="fr-topbar" className="flex items-center justify-between px-6 py-3.5 bg-white flex-shrink-0"
          style={{ borderBottom: '1px solid #e2e8f0' }}>
          <div className="flex items-center gap-3">
            {urlFormCode && (
              <button onClick={() => navigate(`/admin/table-designer/${urlFormCode}/builder`)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div id="fr-title">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-slate-800">Form Rules</h1>
                {selectedForm && (
                  <>
                    <span className="text-slate-300 text-xs">—</span>
                    <span className="text-sm font-bold text-indigo-700">{selectedForm.display_name}</span>
                  </>
                )}
              </div>
              {selectedForm && rules.length > 0 && (
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {activeRules} active · {inactiveRules} inactive
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {featureFlags.ENABLE_TOUR && (
              <button
                onClick={startFormRulesTour}
                title="Take a guided tour"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-indigo-200 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
              >
                <HelpCircle className="h-4 w-4" />
                Tour
              </button>
            )}
            {!urlFormCode && (
              <button id="fr-forms-btn" onClick={() => setShowPicker(v => !v)}
                className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                  showPicker
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}>
                <Layers className="h-3.5 w-3.5" />
                {showPicker ? 'Hide' : 'Forms'}
              </button>
            )}
            {activeFormCode && (
              <button id="fr-add-rule-btn" onClick={() => setEditing('new')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors">
                <Plus className="h-3.5 w-3.5" /> Add Rule
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        <div id="fr-rules-content" className="flex-1 overflow-y-auto p-6">
          {!activeFormCode ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 flex items-center justify-center mx-auto mb-4">
                <FileCode2 className="h-8 w-8 text-indigo-300" />
              </div>
              <h3 className="text-sm font-semibold text-slate-600 mb-1">No form selected</h3>
              <p className="text-xs text-slate-400">Choose a form from the left to manage its rules</p>
            </div>
          ) : (
            <div className="max-w-3xl space-y-3">
              {editing === 'new' && (
                <RuleEditor formCode={activeFormCode} onSave={handleSave} onCancel={() => setEditing(null)} />
              )}

              {rulesLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-400 py-8 justify-center">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Loading rules…
                </div>
              ) : rules.map(rule =>
                editing?.id === rule.id
                  ? <RuleEditor key={rule.id} rule={rule} formCode={activeFormCode} onSave={handleSave} onCancel={() => setEditing(null)} />
                  : <RuleRow key={rule.id} rule={rule}
                      onEdit={setEditing}
                      onDelete={(id) => { if (window.confirm('Delete this rule?')) mutDelete.mutate(id) }}
                      onToggle={handleToggle} />
              )}

              {!rulesLoading && rules.length === 0 && editing !== 'new' && (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mb-3">
                    <Zap className="h-6 w-6 text-slate-300" />
                  </div>
                  <p className="text-sm font-semibold text-slate-500 mb-1">No rules yet</p>
                  <p className="text-xs text-slate-400 mb-3">Rules run SQL automatically after form events</p>
                  <button onClick={() => setEditing('new')}
                    className="inline-flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-700 font-semibold">
                    <Plus className="h-3.5 w-3.5" /> Add the first rule
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
