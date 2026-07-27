import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Inbox, Loader2, RefreshCw } from 'lucide-react'
import client from '../core/api/client'
import DateRangeFilter, { last7Days, inRange } from '../components/DateRangeFilter'
import ApplicationCard from '../components/ApplicationCard'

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
        <div className="space-y-1.5">
          {sorted.map(app => (
            <ApplicationCard key={app.id} app={app} onClick={() => navigate(`/applications/${app.id}`)} />
          ))}
        </div>
      )}
    </div>
  )
}
