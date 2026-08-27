import React from 'react'
import { AlertTriangle, Clock, CheckCircle, ChevronRight, FileEdit, Send, CheckCircle2, Undo2, XCircle } from 'lucide-react'

// ─── Status pill ────────────────────────────────────────────────────────────────
// Icon paired with each color so status still reads at a glance for colorblind
// users, and so "Approved" (green) doesn't rely on hue alone to stand out from
// the app's own green brand accent surrounding it.
const STATUS_STYLE = {
  DRAFT:     { cls: 'bg-slate-100 text-slate-600 ring-slate-200',        Icon: FileEdit },
  SUBMITTED: { cls: 'bg-blue-50 text-blue-700 ring-blue-200',            Icon: Send },
  APPROVED:  { cls: 'bg-emerald-100 text-emerald-800 ring-emerald-300',  Icon: CheckCircle2 },
  RETURNED:  { cls: 'bg-amber-50 text-amber-700 ring-amber-200',         Icon: Undo2 },
  REJECTED:  { cls: 'bg-red-50 text-red-700 ring-red-200',               Icon: XCircle },
}

function StatusPill({ status }) {
  const { cls, Icon } = STATUS_STYLE[status] || { cls: 'bg-slate-100 text-slate-600 ring-slate-200', Icon: null }
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-md ring-1 ${cls}`}>
      {Icon && <Icon className="h-2.5 w-2.5" />}
      {status}
    </span>
  )
}

// ─── SLA badge ──────────────────────────────────────────────────────────────────
function SlaBadge({ sla_status, sla_due_at }) {
  if (!sla_due_at || !sla_status || sla_status === 'NONE') return null
  const diffDays = Math.ceil((+new Date(sla_due_at) - +new Date()) / 86400000)
  const cfg = {
    BREACHED: { cls: 'bg-red-50 text-red-700 ring-red-200',       icon: <AlertTriangle className="h-3 w-3" />, label: 'Breached' },
    AT_RISK:  { cls: 'bg-amber-50 text-amber-700 ring-amber-200',  icon: <Clock className="h-3 w-3" />,         label: `${diffDays}d left` },
    ON_TRACK: { cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200', icon: <CheckCircle className="h-3 w-3" />, label: `${diffDays}d left` },
  }
  const info = cfg[sla_status]
  if (!info) return null
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md ring-1 ${info.cls}`}>
      {info.icon}{info.label}
    </span>
  )
}

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

// ─── Compact, premium application row ────────────────────────────────────────────
export default function ApplicationCard({ app, onClick }) {
  const isUrgent = ['BREACHED', 'AT_RISK'].includes(app.sla_status)
  return (
    <div
      onClick={onClick}
      className="group relative flex items-center gap-3 rounded-xl border border-slate-200/70 bg-white py-2.5 pl-4 pr-3 cursor-pointer transition-all hover:border-indigo-300 hover:shadow-[0_2px_14px_-6px_rgba(79,70,229,0.35)]"
    >
      {/* Left accent stripe */}
      <span className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-full ${isUrgent ? 'bg-red-400' : 'bg-indigo-400'}`} />

      {/* Main line — number, status, SLA, workflow, stage */}
      <div className="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
        <span className="text-sm font-bold text-slate-800 group-hover:text-indigo-600 transition-colors">
          {app.application_number || `#${app.id}`}
        </span>
        <StatusPill status={app.status} />
        <SlaBadge sla_status={app.sla_status} sla_due_at={app.sla_due_at} />
        {app.workflow_code && (
          <span className="text-[10px] font-mono text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded">{app.workflow_code}</span>
        )}
        <span className="text-[11px] text-slate-400">
          Stage <strong className="text-slate-600 font-semibold">{app.current_stage_code || '—'}</strong>
        </span>
      </div>

      {/* Right meta — created + SLA due (hidden on small screens to stay compact) */}
      <div className="hidden md:flex items-center gap-5 flex-shrink-0">
        <div className="text-right">
          <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-300">Created</p>
          <p className="text-[11px] text-slate-500 tabular-nums">{fmtDate(app.created_at)}</p>
        </div>
        {app.sla_due_at && (
          <div className="text-right">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-300">SLA Due</p>
            <p className={`text-[11px] font-semibold tabular-nums ${isUrgent ? 'text-red-600' : 'text-slate-600'}`}>{fmtDate(app.sla_due_at)}</p>
          </div>
        )}
      </div>

      <ChevronRight className="h-4 w-4 text-slate-300 flex-shrink-0 transition-all group-hover:text-indigo-400 group-hover:translate-x-0.5" />
    </div>
  )
}
