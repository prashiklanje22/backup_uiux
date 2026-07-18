import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Inbox, Clock, AlertTriangle, CheckCircle, Loader2, RefreshCw } from 'lucide-react'
import client from '../core/api/client'
import DateRangeFilter, { last7Days, inRange } from '../components/DateRangeFilter'

function SlaBadge({ sla_status, sla_due_at }) {
  if (!sla_due_at || !sla_status || sla_status === 'NONE') return null
  const due = new Date(sla_due_at)
  const now = new Date()
  const diffDays = Math.ceil((due - now) / (1000 * 60 * 60 * 24))
  const cfg = {
    BREACHED: { cls: 'bg-red-100 text-red-700 border-red-300',   icon: <AlertTriangle className="h-3 w-3" />, label: 'Breached' },
    AT_RISK:  { cls: 'bg-amber-100 text-amber-700 border-amber-300', icon: <Clock className="h-3 w-3" />,         label: `${diffDays}d left` },
    ON_TRACK: { cls: 'bg-green-100 text-green-700 border-green-300', icon: <CheckCircle className="h-3 w-3" />,   label: `${diffDays}d left` },
  }
  const info = cfg[sla_status]
  if (!info) return null
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-semibold ${info.cls}`}>
      {info.icon} {info.label}
    </span>
  )
}

export default function InboxPage() {
  const navigate = useNavigate()
  const [range, setRange] = useState(last7Days())

  const { data: allItems = [], isLoading, refetch } = useQuery({
    queryKey: ['my-inbox'],
    queryFn:  () => client.get('/applications/inbox').then(r => r.data),
    staleTime: 0,
  })

  const items    = allItems.filter(a => inRange(a.created_at, range.from, range.to))
  const urgent   = items.filter(a => ['BREACHED', 'AT_RISK'].includes(a.sla_status))
  const normal   = items.filter(a => !['BREACHED', 'AT_RISK'].includes(a.sla_status))
  const sorted   = [...urgent, ...normal]

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Inbox className="h-5 w-5 text-indigo-500" />
            My Inbox
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Applications assigned to you — {items.length} item{items.length !== 1 ? 's' : ''}
            {urgent.length > 0 && (
              <span className="ml-2 text-red-600 font-semibold">{urgent.length} urgent</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <DateRangeFilter
            from={range.from} to={range.to}
            onChange={setRange}
            onReset={() => setRange(last7Days())}
          />
          <button onClick={() => refetch()} className="btn-secondary flex items-center gap-1.5">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
          <Loader2 className="h-5 w-5 animate-spin" /><span className="text-sm">Loading…</span>
        </div>
      ) : sorted.length === 0 ? (
        <div className="card p-16 text-center text-slate-400">
          <Inbox className="h-12 w-12 mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-medium">Inbox is empty</p>
          <p className="text-xs mt-1">
            {allItems.length > 0
              ? 'No applications in the selected date range — widen the range above'
              : 'No applications are currently assigned to you'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {sorted.map(app => {
            const isUrgent = ['BREACHED', 'AT_RISK'].includes(app.sla_status)
            return (
              <div key={app.id}
                onClick={() => navigate(`/applications/${app.id}`)}
                className={`card p-4 hover:shadow-md cursor-pointer transition-shadow border-l-4
                  ${isUrgent ? 'border-l-red-400' : 'border-l-indigo-400'}`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-indigo-600">
                        {app.application_number || `#${app.id}`}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700">
                        {app.status}
                      </span>
                      <SlaBadge sla_status={app.sla_status} sla_due_at={app.sla_due_at} />
                    </div>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-500">
                      <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">{app.workflow_code}</span>
                      <span>Stage: <strong className="text-slate-700">{app.current_stage_code || '—'}</strong></span>
                      <span>Created: {app.created_at ? new Date(app.created_at).toLocaleDateString('en-IN') : '—'}</span>
                    </div>
                  </div>
                  {app.sla_due_at && (
                    <div className="text-right flex-shrink-0">
                      <p className="text-[10px] text-slate-400">SLA Due</p>
                      <p className={`text-xs font-semibold ${isUrgent ? 'text-red-600' : 'text-slate-700'}`}>
                        {new Date(app.sla_due_at).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
