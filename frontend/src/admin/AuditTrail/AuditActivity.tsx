import React, { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity, Calendar, GitBranch, Upload,
  RefreshCw, Clock, ExternalLink,
  CheckCircle2, XCircle, ArrowRight, ScrollText, AlertCircle,
} from 'lucide-react'
import client from '../../core/api/client'
import SearchableSelect from '../../components/SearchableSelect'
import { GENERATED_ROUTES } from '../../generated/routes'

// ─── API ──────────────────────────────────────────────────────────────────────
// Same endpoints the Audit Trail config page uses — no separate audit logic.

const api = {
  tables: ()       => client.get('/admin/tables').then(r => r.data),
  logs:   (params) => client.get('/admin/audit/logs', { params }).then(r => r.data),
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ACTION_META: Record<string, { label: string; color: string; icon: any }> = {
  CREATE:       { label: 'Created',        color: 'emerald', icon: CheckCircle2 },
  UPDATE:       { label: 'Updated',        color: 'blue',    icon: Activity },
  DELETE:       { label: 'Deleted',        color: 'red',     icon: XCircle },
  STAGE_CHANGE: { label: 'Stage Change',   color: 'purple',  icon: GitBranch },
  DOC_UPLOAD:   { label: 'Doc Uploaded',   color: 'amber',   icon: Upload },
  DOC_VERIFY:   { label: 'Doc Verified',   color: 'teal',    icon: CheckCircle2 },
}

const EMPTY_FILTER = { module_code: '', table_code: '', action: '', date_from: '', date_to: '' }

function formatFieldName(field: string, label?: string): string {
  if (label) return label
  if (!field) return ''
  return field
    .replace(/_/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase())
}

function formatLocalYYYYMMDD(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getDefaultDateRange(): { date_from: string; date_to: string } {
  const now = new Date()
  const sevenDaysAgo = new Date(now)
  sevenDaysAgo.setDate(now.getDate() - 7)
  return {
    date_from: formatLocalYYYYMMDD(sevenDaysAgo),
    date_to: formatLocalYYYYMMDD(now),
  }
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ActionBadge({ action }: { action: string }) {
  const meta = ACTION_META[action] || { label: action, color: 'slate', icon: Activity }
  const Icon = meta.icon
  const colors: Record<string, string> = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    blue:    'bg-blue-50 text-blue-700 border-blue-100',
    red:     'bg-red-50 text-red-700 border-red-100',
    purple:  'bg-purple-50 text-purple-700 border-purple-100',
    amber:   'bg-amber-50 text-amber-700 border-amber-100',
    teal:    'bg-teal-50 text-teal-700 border-teal-100',
    slate:   'bg-slate-50 text-slate-700 border-slate-100',
  }
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${colors[meta.color]}`}>
      <Icon className="h-3 w-3" />
      {meta.label}
    </span>
  )
}

// ─── Log Entry ────────────────────────────────────────────────────────────────

function LogEntry({ log, forms }: { log: any; forms: any[] }) {
  const navigate = useNavigate()
  const formName = forms?.find(f => f.table_code === log.table_code)?.table_name || log.table_code
  const date = log.changed_at ? new Date(log.changed_at) : null
  const changes = Array.isArray(log.changes) ? log.changes : []

  // Resolve form route dynamically from GENERATED_ROUTES
  const route = GENERATED_ROUTES.find(r => r.table_code === log.table_code)
  const formBasePath = route?.form_base_path || `/forms/${log.table_code.replace(/_/g, '-')}`
  const targetUrl = `${formBasePath}/${log.record_id}?auditEvent=${log.id}`

  const handleNavigate = (e: React.MouseEvent) => {
    e.stopPropagation()
    navigate(targetUrl)
  }

  const hasFieldChanges = log.action === 'UPDATE' && changes.length > 0
  const hasStageChange = log.action === 'STAGE_CHANGE' && (log.stage_from || log.stage_to)

  return (
    <div className="border border-slate-200/80 rounded-xl overflow-hidden bg-white hover:border-indigo-200 hover:shadow-sm transition-all duration-150">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 py-3.5">
        
        {/* Left: Action badge + Record link */}
        <div className="flex items-center gap-3 min-w-[240px] flex-shrink-0">
          <ActionBadge action={log.action} />
          <div>
            <button
              onClick={handleNavigate}
              className="text-sm font-bold text-slate-800 hover:text-indigo-600 flex items-center gap-1.5 transition-colors text-left group"
              title={`Open ${formName} #${log.record_id}`}
            >
              <span>{formName}</span>
              <span className="text-indigo-600 font-mono text-xs font-semibold">#{log.record_id}</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-600 transition-colors opacity-0 group-hover:opacity-100" />
            </button>
          </div>
        </div>

        {/* Center: What Actually Changed (Empty space now populated) */}
        <div className="flex-1 min-w-0 px-2">
          {hasFieldChanges && (
            <div className="bg-slate-50/90 border border-slate-200/70 rounded-lg p-2.5 max-w-2xl overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 font-semibold border-b border-slate-200/60 pb-1">
                    <th className="text-left py-0.5 pr-4 font-medium text-[11px] uppercase tracking-wider">Changed Field</th>
                    <th className="text-left py-0.5 pr-4 font-medium text-[11px] uppercase tracking-wider">Before</th>
                    <th className="w-5 py-0.5 text-center"></th>
                    <th className="text-left py-0.5 font-medium text-[11px] uppercase tracking-wider">After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {changes.map((c: any, i: number) => (
                    <tr key={i} className="hover:bg-white/80 transition-colors">
                      <td className="py-1 pr-4 font-medium text-slate-700 whitespace-nowrap">
                        {c.label || formatFieldName(c.field)}
                      </td>
                      <td className="py-1 pr-4 text-slate-500 line-through whitespace-nowrap">
                        {String(c.old ?? '—')}
                      </td>
                      <td className="py-1 text-center text-slate-400">
                        <ArrowRight className="h-3 w-3 inline text-slate-400" />
                      </td>
                      <td className="py-1 font-semibold text-emerald-700 whitespace-nowrap">
                        {String(c.new ?? '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {hasStageChange && (
            <div className="flex items-center gap-2 text-xs py-1 flex-wrap">
              <span className="text-slate-400 font-medium">Stage:</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium line-through">
                {log.stage_from || '—'}
              </span>
              <ArrowRight className="h-3 w-3 text-slate-400" />
              <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold border border-purple-200">
                {log.stage_to || '—'}
              </span>
              {log.remarks && (
                <span className="text-slate-400 italic text-[11px] ml-2">"{log.remarks}"</span>
              )}
            </div>
          )}

          {log.action === 'DOC_UPLOAD' && log.remarks && (
            <div className="text-xs text-slate-600 py-1">
              <span className="text-slate-400 mr-1.5 font-medium">Document:</span>
              <span className="font-medium text-slate-700">{log.remarks}</span>
            </div>
          )}

          {!hasFieldChanges && !hasStageChange && log.action !== 'DOC_UPLOAD' && (
            <div className="text-xs text-slate-400 italic">
              {log.action === 'CREATE' ? 'Initial record creation' : log.action === 'DELETE' ? 'Record deleted' : 'No field changes recorded'}
            </div>
          )}
        </div>

        {/* Right: User + Timestamp */}
        <div className="flex items-center gap-4 flex-shrink-0 justify-end text-xs">
          <div className="flex items-center gap-1.5 text-slate-600">
            <div className="h-6 w-6 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-[11px]">
              {log.changed_by_name?.charAt(0)?.toUpperCase() || 'S'}
            </div>
            <span className="truncate max-w-[120px] font-medium">{log.changed_by_name || 'System Admin'}</span>
          </div>

          <div className="flex items-center gap-1 text-slate-400">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            <span>{date ? date.toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</span>
          </div>
        </div>

      </div>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AuditActivity() {
  const defaultDates = useMemo(() => getDefaultDateRange(), [])
  const [logFilter, setLogFilter] = useState(() => ({
    module_code: '',
    table_code: '',
    action: '',
    ...getDefaultDateRange(),
  }))

  const isDateRangeInvalid = useMemo(() => {
    if (logFilter.date_from && logFilter.date_to) {
      return logFilter.date_from > logFilter.date_to
    }
    return false
  }, [logFilter.date_from, logFilter.date_to])

  const { data: tables = [] } = useQuery({ queryKey: ['admin-tables'], queryFn: api.tables })
  const { data: logs = [], isLoading: logsLoading, refetch: refetchLogs } = useQuery({
    queryKey: ['audit-logs', logFilter],
    queryFn: () => {
      if (isDateRangeInvalid) return []
      const cleanParams: any = { limit: 50 }
      if (logFilter.module_code) cleanParams.module_code = logFilter.module_code
      if (logFilter.table_code) cleanParams.table_code = logFilter.table_code
      if (logFilter.action) cleanParams.action = logFilter.action

      let effectiveFrom = logFilter.date_from
      let effectiveTo = logFilter.date_to

      // If user provided only one date:
      if (!effectiveFrom && effectiveTo) {
        // Single date selected -> show selected date and previous 7 days
        const toD = new Date(effectiveTo)
        const fromD = new Date(toD)
        fromD.setDate(toD.getDate() - 7)
        effectiveFrom = formatLocalYYYYMMDD(fromD)
      } else if (effectiveFrom && !effectiveTo) {
        // From date selected without To date -> show from date through today (or From + 7 days)
        effectiveTo = formatLocalYYYYMMDD(new Date())
      }

      if (effectiveFrom) cleanParams.date_from = effectiveFrom
      if (effectiveTo) cleanParams.date_to = effectiveTo
      return api.logs(cleanParams)
    },
    enabled: !isDateRangeInvalid,
  })

  // Modules derived from the forms themselves (kept aligned to Form Designer)
  const modules = useMemo<any>(() =>
    [...new Set(tables.map(t => t.module_code).filter(Boolean))].sort(),
  [tables])
  const moduleOptions = useMemo<any>(() =>
    [{ value: '', label: 'All modules' }, ...modules.map(m => ({ value: m, label: m }))],
  [modules])

  // Forms available in the activity filter — narrowed to the chosen module
  const activityForms = useMemo<any>(() =>
    logFilter.module_code ? tables.filter(t => t.module_code === logFilter.module_code) : tables,
  [tables, logFilter.module_code])

  const handleClear = () => {
    setLogFilter({
      module_code: '',
      table_code: '',
      action: '',
      ...getDefaultDateRange(),
    })
  }

  const hasFilters = !!(
    logFilter.module_code ||
    logFilter.table_code ||
    logFilter.action ||
    logFilter.date_from !== defaultDates.date_from ||
    logFilter.date_to !== defaultDates.date_to
  )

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
        <div className="relative flex items-center gap-4">
          <div className="p-3 rounded-2xl" style={{ background: 'linear-gradient(135deg, #14b8a6, #0d9488)', boxShadow: '0 8px 24px rgba(20,184,166,0.4)' }}>
            <ScrollText className="h-7 w-7 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Audit Activity</h1>
            <p className="text-sm text-white/50 mt-0.5">Browse recorded field changes, stage transitions &amp; document events across all forms</p>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6">

        {/* ── Recent Audit Logs ────────────────────────────────────────────── */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Activity className="h-4 w-4 text-indigo-500" />
                Recent Activity
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">Audit events within selected date range (default: last 7 days)</p>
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
                <input
                  type="date"
                  value={logFilter.date_from}
                  onChange={e => setLogFilter(f => ({ ...f, date_from: e.target.value }))}
                  className={`text-xs border rounded-lg px-2 py-1.5 bg-white text-slate-600 focus:outline-none focus:ring-2 ${
                    isDateRangeInvalid ? 'border-red-400 ring-1 ring-red-300 bg-red-50/50' : 'border-slate-200 focus:ring-indigo-300'
                  }`}
                  title="Start Date"
                />
                <span className="text-slate-300">→</span>
                <input
                  type="date"
                  value={logFilter.date_to}
                  onChange={e => setLogFilter(f => ({ ...f, date_to: e.target.value }))}
                  className={`text-xs border rounded-lg px-2 py-1.5 bg-white text-slate-600 focus:outline-none focus:ring-2 ${
                    isDateRangeInvalid ? 'border-red-400 ring-1 ring-red-300 bg-red-50/50' : 'border-slate-200 focus:ring-indigo-300'
                  }`}
                  title="End Date"
                />
              </div>
              {isDateRangeInvalid && (
                <span className="flex items-center gap-1 text-xs text-red-600 font-medium px-2 py-1 bg-red-50 border border-red-200 rounded-lg">
                  <AlertCircle className="h-3.5 w-3.5 text-red-500 flex-shrink-0" /> Start date cannot be after end date
                </span>
              )}
              {hasFilters && (
                <button
                  onClick={handleClear}
                  className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600 px-2 py-1.5 border border-slate-200 rounded-lg hover:border-red-200 hover:bg-red-50 transition-all"
                >
                  <XCircle className="h-3.5 w-3.5" /> Clear
                </button>
              )}
              <button
                onClick={() => refetchLogs()}
                title="Refresh logs"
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
