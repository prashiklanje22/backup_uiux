import React, { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ShieldCheck, Activity, Calendar, FileText, GitBranch, Upload,
  ChevronDown, ChevronUp, Search, Filter, RefreshCw, Clock,
  CheckCircle2, XCircle, AlertCircle, Eye, EyeOff,
  ArrowRight, User, Layers, Hash,
} from 'lucide-react'
import client from '../../core/api/client'
import SearchableSelect from '../../components/SearchableSelect'

// ─── API ──────────────────────────────────────────────────────────────────────

const api = {
  stats:       ()                    => client.get('/admin/audit/stats').then(r => r.data),
  configs:     ()                    => client.get('/admin/audit/configs').then(r => r.data),
  upsert:      (tableCode, data)     => client.put(`/admin/audit/configs/${tableCode}`, data).then(r => r.data),
  tables:      ()                    => client.get('/admin/tables').then(r => r.data),
  logs:        (params)              => client.get('/admin/audit/logs', { params }).then(r => r.data),
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ACTION_META = {
  CREATE:       { label: 'Created',        color: 'emerald', icon: CheckCircle2 },
  UPDATE:       { label: 'Updated',        color: 'blue',    icon: Activity },
  DELETE:       { label: 'Deleted',        color: 'red',     icon: XCircle },
  STAGE_CHANGE: { label: 'Stage Change',   color: 'purple',  icon: GitBranch },
  DOC_UPLOAD:   { label: 'Doc Uploaded',   color: 'amber',   icon: Upload },
  DOC_VERIFY:   { label: 'Doc Verified',   color: 'teal',    icon: CheckCircle2 },
}

const RETENTION_OPTIONS = [
  { value: null,  label: 'Forever' },
  { value: 30,    label: '30 days' },
  { value: 90,    label: '90 days' },
  { value: 180,   label: '6 months' },
  { value: 365,   label: '1 year' },
  { value: 730,   label: '2 years' },
]

// Audit depth tiers
const AUDIT_LEVELS = [
  { value: 'LOW',      label: 'Low',      color: '#64748b', hint: 'Lifecycle only — create / delete / stage (no field values)' },
  { value: 'MID',      label: 'Mid',      color: '#6366f1', hint: 'Low + field before→after changes' },
  { value: 'FORENSIC', label: 'Forensic', color: '#dc2626', hint: 'Everything — field changes + document events' },
]

function LevelSelect({ value, onChange }) {
  return (
    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100" title="Audit depth level">
      {AUDIT_LEVELS.map(l => {
        const on = (value || 'MID') === l.value
        return (
          <button key={l.value} onClick={() => onChange(l.value)} title={l.hint}
            className="px-2.5 py-1 rounded-md text-[11px] font-bold transition-all"
            style={on ? { background: l.color, color: '#fff' } : { color: '#64748b' }}>
            {l.label}
          </button>
        )
      })}
    </div>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, sub, gradient }: any) {
  return (
    <div className="relative overflow-hidden rounded-2xl p-5" style={{ background: gradient || 'rgba(255,255,255,0.08)', backdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.12)' }}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold text-white/50 uppercase tracking-widest mb-1">{label}</p>
          <p className="text-3xl font-bold text-white">{value ?? '—'}</p>
          {sub && <p className="text-xs text-white/40 mt-1">{sub}</p>}
        </div>
        <div className="p-2.5 rounded-xl" style={{ background: 'rgba(255,255,255,0.1)' }}>
          <Icon className="h-5 w-5 text-white/70" />
        </div>
      </div>
    </div>
  )
}

function Toggle({ enabled, onChange, size = 'md' }) {
  const h = size === 'lg' ? 'h-7 w-14' : 'h-5 w-9'
  const dot = size === 'lg' ? 'h-5 w-5 translate-x-7' : 'h-3.5 w-3.5 translate-x-4'
  const dotOff = size === 'lg' ? 'translate-x-1' : 'translate-x-0.5'
  return (
    <button
      onClick={() => onChange(!enabled)}
      className={`relative ${h} rounded-full transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2`}
      style={{ background: enabled ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : '#e2e8f0' }}
    >
      <span className={`absolute top-0.5 left-0 ${enabled ? dot : dotOff} bg-white rounded-full shadow-md transition-all duration-300`} />
    </button>
  )
}

function CaptureChip({ label, icon: Icon, enabled, onChange, color }) {
  const colors = {
    blue:   { on: 'bg-blue-50 border-blue-200 text-blue-700',   off: 'bg-slate-50 border-slate-200 text-slate-400' },
    purple: { on: 'bg-purple-50 border-purple-200 text-purple-700', off: 'bg-slate-50 border-slate-200 text-slate-400' },
    amber:  { on: 'bg-amber-50 border-amber-200 text-amber-700', off: 'bg-slate-50 border-slate-200 text-slate-400' },
  }
  const cls = enabled ? colors[color].on : colors[color].off
  return (
    <button
      onClick={() => onChange(!enabled)}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all duration-200 ${cls}`}
    >
      <Icon className="h-3 w-3" />
      {label}
    </button>
  )
}

function ActionBadge({ action }) {
  const meta = ACTION_META[action] || { label: action, color: 'slate', icon: Activity }
  const Icon = meta.icon
  const colors = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    blue:    'bg-blue-50 text-blue-700 border-blue-100',
    red:     'bg-red-50 text-red-700 border-red-100',
    purple:  'bg-purple-50 text-purple-700 border-purple-100',
    amber:   'bg-amber-50 text-amber-700 border-amber-100',
    teal:    'bg-teal-50 text-teal-700 border-teal-100',
    slate:   'bg-slate-50 text-slate-700 border-slate-100',
  }
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${colors[meta.color]}`}>
      <Icon className="h-3 w-3" />
      {meta.label}
    </span>
  )
}

function FormAvatar({ name, tableCode }) {
  const initials = name?.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || '??'
  const hue = ((tableCode?.charCodeAt(0) || 0) * 137) % 360
  return (
    <div
      className="h-10 w-10 rounded-xl flex items-center justify-center text-white text-xs font-bold shadow-sm flex-shrink-0"
      style={{ background: `linear-gradient(135deg, hsl(${hue},70%,50%), hsl(${(hue + 40) % 360},70%,45%))` }}
    >
      {initials}
    </div>
  )
}

// ─── Form Config Row ──────────────────────────────────────────────────────────

function FormConfigRow({ form, config, onUpdate }) {
  const enabled   = config?.is_enabled ?? false
  const level     = config?.audit_level ?? 'MID'
  const retention = config?.retention_days ?? null

  const patch = (partial) => onUpdate({ ...extractConfig(config), ...partial })

  const extractConfig = (c) => ({
    is_enabled:           c?.is_enabled ?? false,
    audit_level:          c?.audit_level ?? 'MID',
    capture_field_changes: c?.capture_field_changes ?? true,
    capture_stage_changes: c?.capture_stage_changes ?? true,
    capture_doc_events:   c?.capture_doc_events ?? true,
    retention_days:       c?.retention_days ?? null,
  })

  return (
    <div className={`flex items-center gap-4 px-5 py-4 rounded-2xl border transition-all duration-200 ${
      enabled ? 'bg-white border-indigo-100 shadow-sm shadow-indigo-50' : 'bg-white border-slate-100'
    }`}>
      {/* Avatar */}
      <FormAvatar name={form.table_name} tableCode={form.table_code} />

      {/* Name + code */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-800 truncate">{form.table_name}</p>
        <p className="text-xs text-slate-400 font-mono">{form.table_code}</p>
      </div>

      {/* Audit level — visible only when enabled */}
      {enabled ? (
        <div className="hidden md:flex items-center">
          <LevelSelect value={level} onChange={v => patch({ audit_level: v })} />
        </div>
      ) : (
        <span className="hidden md:block text-xs text-slate-400 italic">Not tracking</span>
      )}

      {/* Retention — visible only when enabled */}
      {enabled && (
        <select
          value={retention ?? ''}
          onChange={e => patch({ retention_days: e.target.value === '' ? null : Number(e.target.value) })}
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-300"
        >
          {RETENTION_OPTIONS.map(o => (
            <option key={String(o.value)} value={o.value ?? ''}>{o.label}</option>
          ))}
        </select>
      )}

      {/* Enable toggle */}
      <Toggle enabled={enabled} onChange={v => patch({ is_enabled: v })} size="md" />
    </div>
  )
}

// ─── Log Entry ────────────────────────────────────────────────────────────────

function LogEntry({ log, forms }) {
  const [expanded, setExpanded] = useState(false)
  const formName = forms?.find(f => f.table_code === log.table_code)?.table_name || log.table_code
  const date = log.changed_at ? new Date(log.changed_at) : null
  const changes = log.changes || []

  return (
    <div className="border border-slate-100 rounded-xl overflow-hidden bg-white hover:border-slate-200 transition-colors">
      <div
        className="flex items-center gap-3 px-4 py-3 cursor-pointer select-none"
        onClick={() => changes.length > 0 && setExpanded(v => !v)}
      >
        {/* Action badge */}
        <ActionBadge action={log.action} />

        {/* Form + record */}
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium text-slate-700 truncate">{formName}</span>
          <span className="text-xs text-slate-400 ml-1.5">#{log.record_id}</span>
        </div>

        {/* User */}
        <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500">
          <div className="h-5 w-5 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-[10px]">
            {log.changed_by_name?.charAt(0)?.toUpperCase() || '?'}
          </div>
          <span className="truncate max-w-[100px]">{log.changed_by_name || 'System'}</span>
        </div>

        {/* Time */}
        <div className="flex items-center gap-1 text-xs text-slate-400 flex-shrink-0">
          <Clock className="h-3 w-3" />
          {date ? date.toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
        </div>

        {/* Expand icon */}
        {changes.length > 0 && (
          <span className="text-slate-300">
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        )}
      </div>

      {/* Expanded field diff */}
      {expanded && changes.length > 0 && (
        <div className="border-t border-slate-100 px-4 py-3 bg-slate-50/50 space-y-2">
          {changes.map((c, i) => (
            <div key={i} className="flex items-start gap-2 text-xs">
              <span className="font-medium text-slate-600 min-w-[120px]">{c.label || c.field}</span>
              <span className="text-red-500 line-through">{String(c.old ?? '—')}</span>
              <ArrowRight className="h-3 w-3 text-slate-400 mt-0.5 flex-shrink-0" />
              <span className="text-emerald-600 font-medium">{String(c.new ?? '—')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AuditTrailAdmin() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [configModule, setConfigModule] = useState('')
  const [logFilter, setLogFilter] = useState({ module_code: '', table_code: '', action: '', date_from: '', date_to: '' })

  const { data: stats } = useQuery({ queryKey: ['audit-stats'], queryFn: api.stats, refetchInterval: 30000 })
  const { data: tables = [] } = useQuery({ queryKey: ['admin-tables'], queryFn: api.tables })
  const { data: configs = [] } = useQuery({ queryKey: ['audit-configs'], queryFn: api.configs })
  const { data: logs = [], isLoading: logsLoading, refetch: refetchLogs } = useQuery({
    queryKey: ['audit-logs', logFilter],
    queryFn: () => api.logs({ ...logFilter, limit: 50 }),
  })

  const upsertMut = useMutation({
    mutationFn: ({ tableCode, data }: any) => api.upsert(tableCode, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['audit-configs'] })
      qc.invalidateQueries({ queryKey: ['audit-stats'] })
      toast.success('Saved')
    },
    onError: () => toast.error('Failed to save'),
  })

  const configMap = useMemo<any>(() => {
    const m: any = {}
    configs.forEach(c => { m[c.table_code] = c })
    return m
  }, [configs])

  // Modules derived from the forms themselves (kept aligned to Form Designer)
  const modules = useMemo<any>(() =>
    [...new Set(tables.map(t => t.module_code).filter(Boolean))].sort(),
  [tables])
  const moduleOptions = useMemo<any>(() =>
    [{ value: '', label: 'All modules' }, ...modules.map(m => ({ value: m, label: m }))],
  [modules])

  const filteredForms = useMemo<any>(() => {
    const q = search.toLowerCase()
    return tables.filter(t =>
      (!configModule || t.module_code === configModule) &&
      (!q || t.table_name?.toLowerCase().includes(q) || t.table_code?.toLowerCase().includes(q))
    )
  }, [tables, search, configModule])

  // Forms available in the activity filter — narrowed to the chosen module
  const activityForms = useMemo<any>(() =>
    logFilter.module_code ? tables.filter(t => t.module_code === logFilter.module_code) : tables,
  [tables, logFilter.module_code])

  const enabledCount = configs.filter(c => c.is_enabled).length

  return (
    <div className="min-h-full" style={{ background: '#f1f5f9' }}>

      {/* ── Gradient Header ─────────────────────────────────────────────────── */}
      <div
        className="relative overflow-hidden px-6 pt-8 pb-6"
        style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #312e81 100%)' }}
      >
        {/* Decorative blobs */}
        <div className="absolute pointer-events-none" style={{ top: -60, right: -40, width: 280, height: 280, borderRadius: '50%', background: 'radial-gradient(circle, rgba(139,92,246,0.22), transparent 70%)' }} />
        <div className="absolute pointer-events-none" style={{ bottom: -40, left: 80, width: 200, height: 200, borderRadius: '50%', background: 'radial-gradient(circle, rgba(99,102,241,0.15), transparent 70%)' }} />

        {/* Title row */}
        <div className="relative flex items-center gap-4 mb-6">
          <div className="p-3 rounded-2xl" style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 8px 24px rgba(99,102,241,0.4)' }}>
            <ShieldCheck className="h-7 w-7 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Audit Trail Engine</h1>
            <p className="text-sm text-white/50 mt-0.5">Track every field change, stage transition &amp; document event across all forms</p>
          </div>
        </div>

        {/* Stat cards */}
        <div className="relative grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard icon={Activity}    label="Total Events"   value={stats?.total_events?.toLocaleString()} sub="All time" />
          <StatCard icon={ShieldCheck} label="Forms Tracked"  value={enabledCount} sub={`of ${tables.length} forms`} />
          <StatCard icon={Calendar}    label="Events Today"   value={stats?.events_today?.toLocaleString()} sub="Since midnight" />
        </div>
      </div>

      <div className="p-6 space-y-6">

        {/* ── Per-Form Configuration ───────────────────────────────────────── */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Layers className="h-4 w-4 text-indigo-500" />
                Per-Form Configuration
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">Toggle audit tracking and configure capture options per form</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-44">
                <SearchableSelect
                  value={configModule}
                  onChange={setConfigModule}
                  options={moduleOptions}
                  placeholder="All modules"
                  className="text-sm border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                />
              </div>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search forms…"
                  className="pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300 w-48"
                />
              </div>
            </div>
          </div>

          {/* Column header hint */}
          <div className="hidden md:flex items-center gap-4 px-5 mb-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wide">
            <div className="w-10 flex-shrink-0" />
            <div className="flex-1">Form</div>
            <div className="flex items-center gap-2 w-[220px]">Audit Level</div>
            <div className="w-[100px]">Retention</div>
            <div className="w-[52px] text-right">Enabled</div>
          </div>

          <div className="space-y-2">
            {filteredForms.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">
                {search ? 'No forms match your search' : 'No forms found'}
              </div>
            ) : filteredForms.map(form => (
              <FormConfigRow
                key={form.table_code}
                form={form}
                config={configMap[form.table_code]}
                onUpdate={(data) => upsertMut.mutate({ tableCode: form.table_code, data })}
              />
            ))}
          </div>
        </section>

        {/* ── Recent Audit Logs ────────────────────────────────────────────── */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Activity className="h-4 w-4 text-indigo-500" />
                Recent Activity
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">Last 50 audit events across all forms</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {/* Module filter (searchable) — cascades to the form list */}
              <div className="w-40">
                <SearchableSelect
                  value={logFilter.module_code}
                  onChange={v => setLogFilter(f => ({ ...f, module_code: v, table_code: '' }))}
                  options={moduleOptions}
                  placeholder="All modules"
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
              </div>
              {/* Form filter — narrowed to the chosen module */}
              <div className="w-44">
                <SearchableSelect
                  value={logFilter.table_code}
                  onChange={v => setLogFilter(f => ({ ...f, table_code: v }))}
                  options={[{ value: '', label: 'All forms' }, ...activityForms.map(t => ({ value: t.table_code, label: t.table_name }))]}
                  placeholder="All forms"
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
              </div>
              {/* Action filter */}
              <select
                value={logFilter.action}
                onChange={e => setLogFilter(f => ({ ...f, action: e.target.value }))}
                className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                <option value="">All actions</option>
                {Object.entries(ACTION_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              {/* Date range */}
              <div className="flex items-center gap-1 text-xs text-slate-500">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                <input type="date" value={logFilter.date_from}
                  onChange={e => setLogFilter(f => ({ ...f, date_from: e.target.value }))}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                <span className="text-slate-300">→</span>
                <input type="date" value={logFilter.date_to}
                  onChange={e => setLogFilter(f => ({ ...f, date_to: e.target.value }))}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-300" />
              </div>
              {(logFilter.module_code || logFilter.table_code || logFilter.action || logFilter.date_from || logFilter.date_to) && (
                <button
                  onClick={() => setLogFilter({ module_code: '', table_code: '', action: '', date_from: '', date_to: '' })}
                  className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600 px-2 py-1.5 border border-slate-200 rounded-lg hover:border-red-200 hover:bg-red-50 transition-all">
                  <XCircle className="h-3.5 w-3.5" /> Clear
                </button>
              )}
              <button
                onClick={() => refetchLogs()}
                className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {logsLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : logs.length === 0 ? (
            <div className="text-center py-16 bg-white rounded-2xl border border-slate-100">
              <div className="w-14 h-14 mx-auto mb-4 rounded-2xl flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #ede9fe, #ddd6fe)' }}>
                <Activity className="h-6 w-6 text-violet-500" />
              </div>
              <p className="text-slate-600 font-medium">No audit events yet</p>
              <p className="text-slate-400 text-sm mt-1">Events will appear here once audit logging is enabled and forms are used</p>
            </div>
          ) : (
            <div className="space-y-2">
              {logs.map(log => (
                <LogEntry key={log.id} log={log} forms={tables} />
              ))}
            </div>
          )}
        </section>

      </div>
    </div>
  )
}
