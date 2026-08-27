import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Inbox, Loader2, RefreshCw, Search, X } from 'lucide-react'
import client from '../core/api/client'
import DateRangeFilter, { last7Days } from '../components/DateRangeFilter'
import ApplicationCard from '../components/ApplicationCard'
import { useI18n } from '../core/i18n'

export default function InboxPage() {
  const navigate = useNavigate()
  const { t } = useI18n()
  // Persist filter + search in the URL so navigating to an application and
  // back with the browser Back button restores exactly what the user had.
  // Without this the state resets to last-7-days on remount.
  const [params, setParams] = useSearchParams()
  const initial = last7Days()
  const range = {
    from: params.get('from') || initial.from,
    to:   params.get('to')   || initial.to,
  }
  const search = params.get('q') || ''

  const setRange = ({ from, to }) => {
    const p = new URLSearchParams(params)
    p.set('from', from); p.set('to', to)
    setParams(p, { replace: true })
  }
  const setSearch = (v) => {
    const p = new URLSearchParams(params)
    if (v) p.set('q', v); else p.delete('q')
    setParams(p, { replace: true })
  }

  // Date filter is applied server-side — the API returns only in-range rows.
  const { data: items = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['my-inbox', range.from, range.to],
    queryFn:  () => client.get('/applications/inbox', {
      params: { date_from: range.from, date_to: range.to },
    }).then(r => r.data),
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

  const q = search.trim().toLowerCase()
  const matched = q
    ? items.filter(a =>
        (a.application_number || '').toLowerCase().includes(q) ||
        (a.status              || '').toLowerCase().includes(q) ||
        (a.stage_code          || '').toLowerCase().includes(q) ||
        (a.stage_name          || '').toLowerCase().includes(q) ||
        (a.form_display_name   || '').toLowerCase().includes(q) ||
        (a.form_table_code     || '').toLowerCase().includes(q))
    : items

  const urgent   = matched.filter(a => ['BREACHED', 'AT_RISK'].includes(a.sla_status))
  const normal   = matched.filter(a => !['BREACHED', 'AT_RISK'].includes(a.sla_status))
  const sorted   = [...urgent, ...normal]

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Inbox className="h-5 w-5 text-indigo-500" />
            {t('inbox_title')}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t('inbox_subtitle')} — {t('inbox_of_total', { shown: sorted.length, total: items.length })}
            {urgent.length > 0 && (
              <span className="ml-2 text-red-600 font-semibold">{t('inbox_urgent', { count: urgent.length })}</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('inbox_search_placeholder')}
              className="input pl-9 pr-8 py-1.5 w-64"
            />
            {search && (
              <button onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                title={t('common_clear')}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <DateRangeFilter
            from={range.from} to={range.to}
            onChange={setRange}
          />
          <button onClick={handleRefresh} disabled={showSpin} className="btn-secondary flex items-center gap-1.5">
            <RefreshCw className={`h-4 w-4 ${showSpin ? 'animate-spin' : ''}`} /> {t('common_refresh')}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
          <Loader2 className="h-5 w-5 animate-spin" /><span className="text-sm">{t('common_loading')}</span>
        </div>
      ) : sorted.length === 0 ? (
        <div className="card p-16 text-center text-slate-400">
          <Inbox className="h-12 w-12 mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-medium">
            {q ? 'No matches' : t('inbox_empty')}
          </p>
          <p className="text-xs mt-1">
            {q ? `Nothing matches "${search}"` : t('inbox_empty_hint')}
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
