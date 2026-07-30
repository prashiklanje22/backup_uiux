import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { FolderOpen, RefreshCw, Loader2, Plus } from 'lucide-react'
import client from '../core/api/client'
import DateRangeFilter, { last7Days } from '../components/DateRangeFilter'
import ApplicationCard from '../components/ApplicationCard'

const appApi = {
  list: (status, dateFrom, dateTo) => client.get('/applications', {
    params: {
      ...(status ? { status } : {}),
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
    },
  }).then(r => r.data),
}

export default function MyApplicationsPage() {
  const navigate = useNavigate()
  const [statusFilter, setStatusFilter] = useState('')
  const [range, setRange] = useState(last7Days())

  // Date filter is applied server-side — the API returns only in-range rows.
  const { data: items = [], isLoading, refetch } = useQuery({
    queryKey: ['my-applications', statusFilter, range.from, range.to],
    queryFn:  () => appApi.list(statusFilter, range.from, range.to),
    staleTime: 0,
  })

  const STATUS_TABS = ['', 'DRAFT', 'SUBMITTED', 'RETURNED', 'APPROVED', 'REJECTED']

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-indigo-500" />
            My Applications
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">All applications you created or are involved in</p>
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
          <button onClick={() => navigate('/applications/new')} className="btn-primary flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> New Application
          </button>
        </div>
      </div>

      {/* Status filter tabs */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {STATUS_TABS.map(s => (
          <button key={s || 'all'}
            onClick={() => setStatusFilter(s)}
            className={`text-xs px-3 py-1.5 rounded-full border font-semibold transition-colors
              ${statusFilter === s
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-500 border-slate-200 hover:border-indigo-400'}`}>
            {s || 'All'} {items.filter(a => s ? a.status === s : true).length > 0 && statusFilter !== s ? `(${items.filter(a => s ? a.status === s : true).length})` : ''}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
          <Loader2 className="h-5 w-5 animate-spin" /><span className="text-sm">Loading…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="card p-16 text-center text-slate-400">
          <FolderOpen className="h-12 w-12 mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-medium">No applications found</p>
          <p className="text-xs mt-1">
            None in the selected date range — widen the range above, or click "New Application" to start one
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {items.map(app => (
            <ApplicationCard key={app.id} app={app} onClick={() => navigate(`/applications/${app.id}`)} />
          ))}
        </div>
      )}
    </div>
  )
}
