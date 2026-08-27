import React, { useRef, useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../core/i18n'
import { useAuth } from '../core/auth/AuthContext'
import client from '../core/api/client'
import { dashboardEngineApi } from '../core/api/dashboardEngineApi'
import WidgetRenderer from '../admin/DashboardEngine/WidgetRenderer'
import { ResponsiveGridLayout as _RGLBase } from 'react-grid-layout'
const ResponsiveGridLayout: any = _RGLBase
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import {
  Clock, CheckCircle, FileText, LayoutDashboard,
  TrendingUp, ArrowRight, AlertCircle, Loader2,
  Calendar, RefreshCw, Activity, Zap, ChevronRight,
  BarChart3, Inbox,
} from 'lucide-react'

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_COLORS = {
  DRAFT:     { bg: '#f1f5f9', text: '#475569', dot: '#94a3b8' },
  SUBMITTED: { bg: '#eff6ff', text: '#1d4ed8', dot: '#3b82f6' },
  APPROVED:  { bg: '#f0fdf4', text: '#15803d', dot: '#22c55e' },
  RETURNED:  { bg: '#fffbeb', text: '#b45309', dot: '#f59e0b' },
  REJECTED:  { bg: '#fef2f2', text: '#b91c1c', dot: '#ef4444' },
}

function StatusPill({ status }) {
  const s = STATUS_COLORS[status] || STATUS_COLORS.DRAFT
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
      style={{ background: s.bg, color: s.text }}>
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: s.dot }} />
      {status}
    </span>
  )
}

function formatTime(isoStr) {
  if (!isoStr) return '—'
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit', month: 'short',
      hour: '2-digit', minute: '2-digit',
    }).format(new Date(isoStr))
  } catch { return isoStr }
}

function greeting(name) {
  const h = new Date().getHours()
  const g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
  return `${g}, ${(name || '').split(' ')[0]}`
}

// ─── Premium stat card ────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, sub, iconBg, iconColor, accent, loading }) {
  return (
    <div className="bg-white rounded-2xl p-5 flex items-start gap-4 transition-shadow hover:shadow-md"
      style={{ boxShadow: '0 1px 4px rgba(15,23,42,0.06)', border: '1px solid #f1f5f9' }}>
      <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
        style={{ background: iconBg }}>
        <Icon style={{ width: 22, height: 22, color: iconColor }} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">{label}</p>
        {loading
          ? <div className="h-7 w-14 bg-slate-100 rounded-lg animate-pulse" />
          : <p className="text-2xl font-extrabold text-slate-900 leading-none" style={{ color: accent }}>{value}</p>}
        {sub && <p className="text-xs text-slate-400 mt-1">{sub}</p>}
      </div>
    </div>
  )
}

// ─── Section card wrapper ─────────────────────────────────────────────────────

function Card({ children, className = '' }) {
  return (
    <div className={`bg-white rounded-2xl overflow-hidden ${className}`}
      style={{ boxShadow: '0 1px 4px rgba(15,23,42,0.06)', border: '1px solid #f1f5f9' }}>
      {children}
    </div>
  )
}

function CardHeader({ icon: Icon, iconColor, title }) {
  return (
    <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-slate-50">
      <Icon style={{ width: 16, height: 16, color: iconColor }} />
      <h2 className="text-[13px] font-bold text-slate-700">{title}</h2>
    </div>
  )
}

// ─── Individual widget data fetcher ───────────────────────────────────────────

function WidgetWithData({ widget }) {
  const { data, isLoading, error } = useQuery({
    queryKey:  ['widget-data', widget.widget_key, widget.sql_query],
    queryFn:   () => dashboardEngineApi.getWidgetData(widget.widget_key, widget.sql_query),
    enabled:   !!widget.sql_query,
    staleTime: 60_000,
    gcTime:    5 * 60_000,
  })
  return (
    <WidgetRenderer
      widget={widget}
      data={data || null}
      isLoading={isLoading}
      error={error ? ((error as any)?.response?.data?.detail || 'Failed to load') : null}
    />
  )
}

// ─── Configured dashboard (engine layout) ─────────────────────────────────────

function ConfiguredDashboardView({ dashboard }) {
  const gridRef  = useRef<any>(null)
  const [gridWidth, setGridWidth] = useState(1200)

  useEffect(() => {
    if (!gridRef.current) return
    const obs = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect?.width
      if (w > 0) setGridWidth(Math.floor(w))
    })
    obs.observe(gridRef.current)
    return () => obs.disconnect()
  }, [])

  const layout = dashboard.widgets.map(w => ({
    i: w.widget_key,
    x: w.grid_x, y: w.grid_y, w: w.grid_w, h: w.grid_h,
    static: true,
  }))

  const GRID_COLS = { lg: 12, md: 12, sm: 6, xs: 4, xxs: 2 }

  // sm/xs/xxs have fewer columns than the 12 the layout was authored for, so
  // reusing that same layout there makes widgets overlap once their x offset
  // no longer fits. Stack every widget full-width instead, in the same
  // reading order (top-to-bottom, left-to-right) it has at desktop size.
  const stackedLayout = (cols) =>
    [...dashboard.widgets]
      .sort((a, b) => (a.grid_y - b.grid_y) || (a.grid_x - b.grid_x))
      .map((w, i) => ({ i: w.widget_key, x: 0, y: i, w: cols, h: w.grid_h, static: true }))

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <LayoutDashboard className="h-5 w-5 text-indigo-600" />
            {dashboard.name}
          </h1>
          {dashboard.description && (
            <p className="text-sm text-slate-500 mt-0.5">{dashboard.description}</p>
          )}
        </div>
      </div>

      {dashboard.widgets.length === 0 ? (
        <Card className="p-12 text-center">
          <LayoutDashboard className="h-8 w-8 text-slate-200 mx-auto mb-3" />
          <p className="text-sm text-slate-400">Dashboard is empty — ask your admin to add widgets.</p>
        </Card>
      ) : (
        <div ref={gridRef}>
          <ResponsiveGridLayout
            className="layout"
            layouts={{
              lg: layout, md: layout,
              sm: stackedLayout(GRID_COLS.sm), xs: stackedLayout(GRID_COLS.xs), xxs: stackedLayout(GRID_COLS.xxs),
            }}
            breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
            cols={GRID_COLS}
            width={gridWidth}
            rowHeight={80}
            isDraggable={false}
            isResizable={false}
            margin={[12, 12]}
          >
            {dashboard.widgets.map((w, i) => (
              <div key={w.widget_key}>
                {/* Inner wrapper carries the entrance animation — the outer
                    div is the one react-grid-layout clones its own
                    position/size styles onto, so it stays untouched. */}
                <div className="widget-enter" style={{ height: '100%', animationDelay: `${Math.min(i * 110, 700)}ms` }}>
                  <WidgetWithData widget={w} />
                </div>
              </div>
            ))}
          </ResponsiveGridLayout>
        </div>
      )}
    </div>
  )
}

// ─── Default dashboard ────────────────────────────────────────────────────────

function DefaultDashboard() {
  const { t } = useI18n()
  const { user } = useAuth()
  const navigate = useNavigate()

  const { data, isLoading, error, refetch } = useQuery({
    queryKey:        ['dashboard'],
    queryFn:         () => client.get('/dashboard').then(r => r.data),
    refetchInterval: 60_000,
    staleTime:       30_000,
  })

  const stats         = data?.stats          ?? {}
  const activefy      = data?.active_fy
  const pendingByForm = data?.pending_by_form ?? []
  const formStats     = data?.form_stats      ?? []
  const budgetSummary = data?.budget_summary  ?? []
  const recentRecords = data?.recent_records  ?? []

  return (
    <div className="min-h-full">

      {/* ── Hero banner ── */}
      <div className="relative overflow-hidden px-5 sm:px-7 pt-7 pb-6"
        style={{ background: 'var(--form-header-bg)', boxShadow: 'var(--form-header-shadow)' }}>

        {/* Decorative orbs */}
        <div className="absolute pointer-events-none"
          style={{ top: -60, right: -60, width: 260, height: 260, borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(139,92,246,0.3), transparent 70%)' }} />
        <div className="absolute pointer-events-none"
          style={{ bottom: -80, left: '40%', width: 300, height: 300, borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(99,102,241,0.15), transparent 70%)' }} />

        <div className="relative flex items-center justify-between gap-4">
          <div>
            <p className="text-indigo-300 text-sm font-medium mb-1">{greeting(user?.full_name)}</p>
            <h1 className="text-2xl font-extrabold text-white tracking-tight leading-none">
              Overview
            </h1>
            <p className="text-indigo-300/70 text-sm mt-1.5">
              Here's what's happening across all your forms today.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-shrink-0">
            {activefy && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl"
                style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.15)' }}>
                <Calendar style={{ width: 14, height: 14, color: '#a5b4fc' }} />
                <span className="text-sm font-bold text-white">{activefy.year_code}</span>
                <span className="text-xs text-indigo-300">FY</span>
              </div>
            )}
            <button onClick={() => refetch()}
              className="p-2 rounded-xl transition-all"
              style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.16)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}>
              <RefreshCw style={{ width: 15, height: 15, color: '#a5b4fc' }} />
            </button>
          </div>
        </div>
      </div>

      <div className="px-5 sm:px-7 py-6 space-y-6">

        {/* Error banner */}
        {error && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-amber-700"
            style={{ background: '#fffbeb', border: '1px solid #fde68a' }}>
            <AlertCircle style={{ width: 16, height: 16, flexShrink: 0 }} />
            Dashboard data unavailable. Generate some forms to see live stats.
          </div>
        )}

        {/* ── Stat cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard loading={isLoading}
            icon={Clock}
            label="Pending Approvals"
            value={stats.pending_approvals ?? 0}
            sub="awaiting review"
            iconBg="#fffbeb" iconColor="#d97706" accent="#d97706" />
          <StatCard loading={isLoading}
            icon={FileText}
            label="Records Today"
            value={stats.records_today ?? 0}
            sub="new submissions"
            iconBg="#eff6ff" iconColor="#3b82f6" accent="#2563eb" />
          <StatCard loading={isLoading}
            icon={CheckCircle}
            label="Approved Today"
            value={stats.approved_today ?? 0}
            sub="decisions made"
            iconBg="#f0fdf4" iconColor="#22c55e" accent="#16a34a" />
          <StatCard loading={isLoading}
            icon={LayoutDashboard}
            label="Active Forms"
            value={stats.total_forms ?? 0}
            sub="generated & live"
            iconBg="#f5f3ff" iconColor="#8b5cf6" accent="#7c3aed" />
        </div>

        {/* ── Two-column section ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

          {/* Pending approvals by form */}
          <Card>
            <CardHeader icon={Clock} iconColor="#d97706" title={t('dash_pending_approvals')} />
            {isLoading ? (
              <div className="p-5 space-y-3">
                {[1,2,3].map(i => <div key={i} className="h-8 bg-slate-100 rounded-xl animate-pulse" />)}
              </div>
            ) : pendingByForm.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-green-50 flex items-center justify-center mb-3">
                  <CheckCircle style={{ width: 22, height: 22, color: '#22c55e' }} />
                </div>
                <p className="text-sm font-semibold text-slate-700">All clear!</p>
                <p className="text-xs text-slate-400 mt-0.5">{t('dash_pending_none')}</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {pendingByForm.map(row => (
                  <div key={row.table_code} className="flex items-center gap-3 px-5 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{row.display_name}</p>
                    </div>
                    <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                      style={{ background: '#fffbeb', color: '#d97706' }}>
                      {row.count}
                    </span>
                    <button
                      onClick={() => navigate(`/forms/${row.table_code.replace(/_/g,'-')}?status=SUBMITTED`)}
                      className="flex items-center gap-1 text-[12px] font-semibold flex-shrink-0 transition-colors"
                      style={{ color: '#6366f1' }}
                      onMouseEnter={e => e.currentTarget.style.color = '#4338ca'}
                      onMouseLeave={e => e.currentTarget.style.color = '#6366f1'}>
                      Review <ChevronRight style={{ width: 13, height: 13 }} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Budget allocation */}
          <Card>
            <CardHeader icon={BarChart3} iconColor="#8b5cf6" title={t('dash_budget_by_head')} />
            {isLoading ? (
              <div className="p-5 space-y-4">
                {[1,2,3].map(i => (
                  <div key={i} className="space-y-2">
                    <div className="h-4 bg-slate-100 rounded animate-pulse w-3/4" />
                    <div className="h-2 bg-slate-100 rounded-full animate-pulse" />
                  </div>
                ))}
              </div>
            ) : budgetSummary.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-50 flex items-center justify-center mb-3">
                  <BarChart3 style={{ width: 22, height: 22, color: '#cbd5e1' }} />
                </div>
                <p className="text-sm text-slate-400">{t('dash_budget_none')}</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {budgetSummary.map(row => {
                  const pct = row.allotted > 0
                    ? Math.min(100, Math.round((row.approved / row.allotted) * 100))
                    : 0
                  const barColor = pct >= 90 ? '#ef4444' : pct >= 60 ? '#f59e0b' : '#10b981'
                  return (
                    <div key={row.head_name} className="px-5 py-3.5">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-slate-700 truncate mr-2">{row.head_name}</span>
                        <span className="text-xs font-semibold text-slate-500 flex-shrink-0">
                          ₹{(row.allotted ?? 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mb-1.5">
                        <div className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, background: barColor }} />
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>Approved: ₹{(row.approved ?? 0).toLocaleString('en-IN')}</span>
                        <span>{pct}% used</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </div>

        {/* ── All forms overview ── */}
        {formStats.length > 0 && (
          <Card>
            <CardHeader icon={Activity} iconColor="#3b82f6" title={t('dash_forms_overview')} />
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                    <th className="px-5 py-3 text-left text-[11px] font-bold text-slate-400 uppercase tracking-wider">Form</th>
                    <th className="px-4 py-3 text-center text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total</th>
                    {['DRAFT','SUBMITTED','APPROVED','RETURNED','REJECTED'].map(s => (
                      <th key={s} className="px-4 py-3 text-center text-[11px] font-bold text-slate-400 uppercase tracking-wider hidden md:table-cell">{s}</th>
                    ))}
                    <th className="px-4 py-3 text-right text-[11px] font-bold text-slate-400 uppercase tracking-wider" />
                  </tr>
                </thead>
                <tbody>
                  {formStats.map((row, idx) => (
                    <tr key={row.table_code}
                      className="transition-colors cursor-pointer"
                      style={{ borderBottom: idx < formStats.length - 1 ? '1px solid #f8fafc' : 'none' }}
                      onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                      onMouseLeave={e => e.currentTarget.style.background = ''}
                      onClick={() => navigate(`/forms/${row.table_code.replace(/_/g,'-')}`)}>
                      <td className="px-5 py-3 text-sm font-semibold text-slate-800">{row.display_name}</td>
                      <td className="px-4 py-3 text-center">
                        <span className="text-sm font-bold text-slate-700">{row.total}</span>
                      </td>
                      {['DRAFT','SUBMITTED','APPROVED','RETURNED','REJECTED'].map(s => (
                        <td key={s} className="px-4 py-3 text-center hidden md:table-cell">
                          {row.by_status[s] ? (
                            <StatusPill status={s} />
                          ) : <span className="text-slate-200 text-xs">—</span>}
                        </td>
                      ))}
                      <td className="px-4 py-3 text-right">
                        <ChevronRight style={{ width: 16, height: 16, color: '#94a3b8', display: 'inline' }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* ── Recent records ── */}
        <Card>
          <CardHeader icon={TrendingUp} iconColor="#6366f1" title={t('dash_recent_records')} />
          {isLoading ? (
            <div className="divide-y divide-slate-50">
              {[1,2,3].map(i => (
                <div key={i} className="px-5 py-3.5 flex items-center gap-3">
                  <div className="h-4 w-28 bg-slate-100 rounded animate-pulse" />
                  <div className="h-4 w-20 bg-slate-100 rounded animate-pulse ml-auto" />
                </div>
              ))}
            </div>
          ) : recentRecords.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center mb-3">
                <FileText style={{ width: 22, height: 22, color: '#a5b4fc' }} />
              </div>
              <p className="text-sm text-slate-400">{t('dash_recent_none')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-50">
              {recentRecords.map((rec, i) => (
                <li key={i}
                  onClick={() => navigate(`/forms/${rec.table_code.replace(/_/g,'-')}/${rec.record_id}`)}
                  className="flex items-center gap-3 px-5 py-3.5 cursor-pointer transition-colors"
                  onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                  onMouseLeave={e => e.currentTarget.style.background = ''}>
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-[11px] font-bold"
                    style={{ background: 'rgba(99,102,241,0.08)', color: '#6366f1' }}>
                    #{rec.record_id}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{rec.display_name}</p>
                  </div>
                  <StatusPill status={rec.status} />
                  <span className="text-[11px] text-slate-400 flex-shrink-0">{formatTime(rec.updated_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

      </div>
    </div>
  )
}

// ─── Root ──────────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const { data: configured, isLoading: configLoading } = useQuery({
    queryKey:  ['configured-dashboard'],
    queryFn:   dashboardEngineApi.getConfigured,
    staleTime: 2 * 60_000,
    gcTime:    10 * 60_000,
  })

  if (configLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 text-indigo-400 animate-spin" />
      </div>
    )
  }

  if (configured) return <ConfiguredDashboardView dashboard={configured} />
  return <DefaultDashboard />
}
