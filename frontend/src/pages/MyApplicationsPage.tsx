import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { FolderOpen, RefreshCw, Loader2, Plus, Search, X } from 'lucide-react'
import client from '../core/api/client'
import DateRangeFilter, { last7Days } from '../components/DateRangeFilter'
import ApplicationCard from '../components/ApplicationCard'
import { useI18n } from '../core/i18n'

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
  const { t } = useI18n()
  // Persist filters in the URL so navigating to a detail page and back
  // doesn't reset the date range / status / search the user just set.
  const [params, setParams] = useSearchParams()
  const initial = last7Days()
  const statusFilter = params.get('status') || ''
  const range = {
    from: params.get('from') || initial.from,
    to:   params.get('to')   || initial.to,
  }
  const search = params.get('q') || ''

  const patch = (updates) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(updates)) {
      if (v === '' || v == null) p.delete(k)
      else p.set(k, String(v))
    }
    setParams(p, { replace: true })
  }

  const { data: items = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['my-applications', statusFilter, range.from, range.to],
    queryFn:  () => appApi.list(statusFilter, range.from, range.to),
    staleTime: 0,
  })

  // A local dev API can resolve in a few ms — too fast for the spin to read as
  // an animation. Force it to stay visible for a minimum stretch so clicking
  // Refresh is unmistakably confirmed, even when nothing in the list changes.
  const [forceSpin, setForceSpin] = useState(false)
  const handleRefresh = () => {
    setForceSpin(true)
    refetch()
    setTimeout(() => setForceSpin(false), 600)
  }
  const showSpin = isFetching || forceSpin

  const STATUS_TABS = ['', 'DRAFT', 'SUBMITTED', 'RETURNED', 'APPROVED', 'REJECTED']

  const q = search.trim().toLowerCase()
  const matched = q
    ? items.filter(a =>
        (a.application_number || '').toLowerCase().includes(q) ||
        (a.status              || '').toLowerCase().includes(q) ||
        (a.form_display_name   || '').toLowerCase().includes(q) ||
        (a.form_table_code     || '').toLowerCase().includes(q))
    : items

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-indigo-500" />
            {t('apps_title')}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t('apps_subtitle')}
            {q && <> — {matched.length} / {items.length} · "{search}"</>}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              value={search}
              onChange={e => patch({ q: e.target.value })}
              placeholder={t('common_search')}
              className="input pl-9 pr-8 py-1.5 w-64"
            />
            {search && (
              <button onClick={() => patch({ q: '' })}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                title={t('common_clear')}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <DateRangeFilter
            from={range.from} to={range.to}
            onChange={({ from, to }) => patch({ from, to })}
          />
          <button onClick={handleRefresh} disabled={showSpin} className="btn-secondary flex items-center gap-1.5">
            <RefreshCw className={`h-4 w-4 ${showSpin ? 'animate-spin' : ''}`} /> {t('common_refresh')}
          </button>
          <button onClick={() => navigate('/applications/new')} className="btn-primary flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> {t('apps_new')}
          </button>
        </div>
      </div>

      {/* Status filter tabs */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {STATUS_TABS.map(s => (
          <button key={s || 'all'}
            onClick={() => patch({ status: s })}
            className={`text-xs px-3 py-1.5 rounded-full border font-semibold transition-colors ${statusFilter === s ? 'status-pill-active' : 'status-pill'}`}>
            {s || 'All'} {items.filter(a => s ? a.status === s : true).length > 0 && statusFilter !== s ? `(${items.filter(a => s ? a.status === s : true).length})` : ''}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
          <Loader2 className="h-5 w-5 animate-spin" /><span className="text-sm">{t('common_loading')}</span>
        </div>
      ) : matched.length === 0 ? (
        <div className="card p-16 text-center text-slate-400">
          <FolderOpen className="h-12 w-12 mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-medium">{q ? 'No matches' : t('apps_empty')}</p>
          <p className="text-xs mt-1">
            {q ? `Nothing matches "${search}"` : t('inbox_empty_hint')}
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {matched.map(app => (
            <ApplicationCard key={app.id} app={app} onClick={() => navigate(`/applications/${app.id}`)} />
          ))}
        </div>
      )}
    </div>
  )
}
