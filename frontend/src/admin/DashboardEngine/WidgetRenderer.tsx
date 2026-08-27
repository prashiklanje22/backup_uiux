/**
 * WidgetRenderer — renders a single dashboard widget based on its type and data.
 * Used in both the admin DashboardBuilder (with preview data) and user Dashboard view.
 *
 * Props:
 *   widget   { widget_type, title, config, sql_query }
 *   data     { columns: string[], rows: object[] } | null
 *   isLoading  boolean
 *   error      string | null
 *   height     number  (pixels, for chart sizing)
 */
import React from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line,
  AreaChart, Area,
  PieChart, Pie, Cell,
} from 'recharts'
import {
  TrendingUp, TrendingDown, DollarSign, Users, FileText, CheckCircle,
  Clock, AlertCircle, BarChart2, Activity, Database, Loader2,
  Layers, Building, PieChart as PieChartIcon, ArrowUpRight, ArrowDownRight,
  Banknote, ShieldCheck, Star, Zap, Globe, Package,
} from 'lucide-react'

// ─── Colour palettes ──────────────────────────────────────────────────────────

const CHART_COLORS = [
  '#6366f1', '#0ea5e9', '#10b981', '#f59e0b',
  '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6',
]

// Gradient classes per color for stat cards. Every color a widget's config
// can name (cfg_dashboard_widgets.config.color) needs an entry here — a
// missing one silently fell back to "indigo" below, which in Light theme is
// itself retrofitted to the brand green (same as purple/violet), so a
// widget configured with any of those three colors rendered as an
// indistinguishable green card. cfg_dashboard_widgets rows that were
// actually set to "indigo"/"purple" were reassigned to "blue"/"teal" in the
// DB for exactly this reason — keep that in mind if a card's color looks
// unexpected relative to its config.
const CARD_GRADIENT = {
  indigo: 'from-indigo-500 via-indigo-600 to-indigo-700',
  blue:   'from-blue-500 via-blue-600 to-blue-700',
  green:  'from-emerald-500 via-emerald-600 to-emerald-700',
  amber:  'from-amber-500 via-amber-600 to-amber-700',
  red:    'from-red-500 via-red-600 to-red-700',
  purple: 'from-purple-500 via-purple-600 to-purple-700',
  teal:   'from-teal-500 via-teal-600 to-teal-700',
  rose:   'from-rose-500 via-rose-600 to-rose-700',
  sky:    'from-sky-500 via-sky-600 to-sky-700',
  orange: 'from-orange-500 via-orange-600 to-orange-700',
  cyan:   'from-cyan-500 via-cyan-600 to-cyan-700',
  slate:  'from-slate-500 via-slate-600 to-slate-700',
}

const ICON_MAP = {
  TrendingUp, TrendingDown, DollarSign, Users, FileText,
  CheckCircle, Clock, AlertCircle, BarChart2, Activity, Database,
  Layers, Building, PieChart: PieChartIcon, Banknote, ShieldCheck,
  Star, Zap, Globe, Package,
}

// ─── Shared loading / error / empty states ────────────────────────────────────

function WidgetShell({ title, children, isLoading, error, noSql }) {
  return (
    <div className="h-full flex flex-col bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      {title && (
        <div className="px-4 py-2.5 border-b border-slate-100 flex-shrink-0">
          <p className="text-sm font-semibold text-slate-700 truncate">{title}</p>
        </div>
      )}
      <div className="flex-1 min-h-0 relative">
        {isLoading ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-5 w-5 text-slate-300 animate-spin" />
          </div>
        ) : error ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
            <AlertCircle className="h-5 w-5 text-red-400 mb-1" />
            <p className="text-xs text-red-500">{error}</p>
          </div>
        ) : noSql ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4">
            <Database className="h-6 w-6 text-slate-200 mb-2" />
            <p className="text-xs text-slate-400">No SQL query configured</p>
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  )
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ widget, data, isLoading, error }) {
  const cfg      = widget.config || {}
  const color    = cfg.color    || 'indigo'
  const iconName = cfg.icon     || 'TrendingUp'
  const Icon     = ICON_MAP[iconName] || TrendingUp
  const gradient = CARD_GRADIENT[color] || CARD_GRADIENT.indigo

  // Derive main value
  let value = '—'
  let numericValue = null
  if (data?.rows?.length) {
    const row      = data.rows[0]
    const valueKey = cfg.value_key || data.columns?.[0]
    const raw      = valueKey ? row[valueKey] : null
    if (raw != null) {
      const num = parseFloat(raw)
      numericValue = isNaN(num) ? null : num
      value = isNaN(num)
        ? String(raw)
        : `${cfg.prefix || ''}${num.toLocaleString('en-IN')}${cfg.suffix || ''}`
    }
  }

  // Opt-in per-widget flag (set in the widget's config, not inferred from its
  // color) so a card can flag itself as worth a second look when its value
  // is genuinely non-zero — e.g. frozen budget heads, pending re-appropriations.
  // Every other card stays exactly as calm as it already is.
  const needsAttention = !!cfg.alert_when_nonzero && !isLoading && !error && numericValue != null && numericValue !== 0

  // Trend config: trend_value (number), trend_label (string)
  const trendVal   = cfg.trend_value != null ? parseFloat(cfg.trend_value) : null
  const trendLabel = cfg.trend_label || ''
  const trendUp    = (trendVal ?? 0) > 0
  const trendDown  = (trendVal ?? 0) < 0

  return (
    <div className={`h-full flex flex-col bg-gradient-to-br ${gradient} rounded-xl border border-white/15 shadow-lg overflow-hidden relative select-none ${needsAttention ? 'ring-2 ring-amber-300' : ''}`}>
      {/* Decorative blobs */}
      <div className="absolute -right-5 -top-5 w-24 h-24 rounded-full bg-white/10" />
      <div className="absolute -right-8 -bottom-8 w-32 h-32 rounded-full bg-white/10" />

      {needsAttention && (
        <span className="absolute top-2 right-2 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-amber-900 bg-amber-300 px-1.5 py-0.5 rounded-full shadow-sm">
          <AlertCircle className="h-2.5 w-2.5" /> Review
        </span>
      )}

      <div className="relative flex-1 flex items-center justify-between p-4 gap-3">
        {/* Left: label + value + subtitle */}
        <div className="min-w-0">
          <p className="text-white/75 text-xs font-semibold uppercase tracking-wide truncate mb-1">
            {widget.title}
          </p>

          {isLoading ? (
            <div className="h-8 w-20 bg-white/20 rounded-lg animate-pulse" />
          ) : error ? (
            <p className="text-white/60 text-xs leading-tight">{error}</p>
          ) : (
            <p className="text-3xl font-black text-white leading-none tracking-tight">
              {value}
            </p>
          )}

          {/* Trend badge */}
          {trendVal != null && !isLoading && !error && (
            <div className={`inline-flex items-center gap-0.5 mt-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
              trendUp   ? 'bg-white/20 text-white' :
              trendDown ? 'bg-black/20 text-white/80' :
                          'bg-white/10 text-white/70'
            }`}>
              {trendUp   && <ArrowUpRight   className="h-2.5 w-2.5" />}
              {trendDown && <ArrowDownRight className="h-2.5 w-2.5" />}
              {trendUp ? '+' : ''}{trendVal}%
              {trendLabel && <span className="ml-1 font-normal opacity-80">{trendLabel}</span>}
            </div>
          )}

          {cfg.subtitle && (
            <p className="text-white/55 text-[10px] mt-1.5 leading-tight">{cfg.subtitle}</p>
          )}
        </div>

        {/* Right: icon in frosted glass pill */}
        <div className="flex-shrink-0 w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center border border-white/20 shadow-inner">
          {isLoading
            ? <Loader2 className="h-5 w-5 text-white/60 animate-spin" />
            : <Icon className="h-6 w-6 text-white drop-shadow" />
          }
        </div>
      </div>

      {/* Bottom accent stripe */}
      <div className="h-1 bg-white/20" />
    </div>
  )
}

// ─── Bar Chart ────────────────────────────────────────────────────────────────

function BarChartWidget({ widget, data, isLoading, error }) {
  const cfg = widget.config || {}
  const xKey = cfg.x_key || data?.columns?.[0] || 'name'
  const series = cfg.series?.length
    ? cfg.series
    : data?.columns?.filter(c => c !== xKey).slice(0, 3).map((c, i) => ({
        key: c, name: c, color: CHART_COLORS[i],
      })) || []

  return (
    <WidgetShell title={widget.title} isLoading={isLoading} error={error} noSql={!widget.sql_query}>
      {data?.rows?.length > 0 && (
        <div className="absolute inset-0 p-2 pt-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey={xKey} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0' }} />
              {series.length > 1 && <Legend wrapperStyle={{ fontSize: 10 }} />}
              {series.map((s, i) => (
                <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color || CHART_COLORS[i % CHART_COLORS.length]} radius={[3, 3, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </WidgetShell>
  )
}

// ─── Line Chart ───────────────────────────────────────────────────────────────

function LineChartWidget({ widget, data, isLoading, error }) {
  const cfg = widget.config || {}
  const xKey = cfg.x_key || data?.columns?.[0] || 'name'
  const series = cfg.series?.length
    ? cfg.series
    : data?.columns?.filter(c => c !== xKey).slice(0, 3).map((c, i) => ({
        key: c, name: c, color: CHART_COLORS[i],
      })) || []

  return (
    <WidgetShell title={widget.title} isLoading={isLoading} error={error} noSql={!widget.sql_query}>
      {data?.rows?.length > 0 && (
        <div className="absolute inset-0 p-2 pt-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey={xKey} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0' }} />
              {series.length > 1 && <Legend wrapperStyle={{ fontSize: 10 }} />}
              {series.map((s, i) => (
                <Line
                  key={s.key} dataKey={s.key} name={s.name}
                  stroke={s.color || CHART_COLORS[i % CHART_COLORS.length]}
                  strokeWidth={2} dot={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </WidgetShell>
  )
}

// ─── Area Chart ───────────────────────────────────────────────────────────────

function AreaChartWidget({ widget, data, isLoading, error }) {
  const cfg = widget.config || {}
  const xKey = cfg.x_key || data?.columns?.[0] || 'name'
  const series = cfg.series?.length
    ? cfg.series
    : data?.columns?.filter(c => c !== xKey).slice(0, 3).map((c, i) => ({
        key: c, name: c, color: CHART_COLORS[i],
      })) || []

  return (
    <WidgetShell title={widget.title} isLoading={isLoading} error={error} noSql={!widget.sql_query}>
      {data?.rows?.length > 0 && (
        <div className="absolute inset-0 p-2 pt-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <defs>
                {series.map((s, i) => (
                  <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={s.color || CHART_COLORS[i % CHART_COLORS.length]} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={s.color || CHART_COLORS[i % CHART_COLORS.length]} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey={xKey} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0' }} />
              {series.length > 1 && <Legend wrapperStyle={{ fontSize: 10 }} />}
              {series.map((s, i) => (
                <Area
                  key={s.key} dataKey={s.key} name={s.name}
                  stroke={s.color || CHART_COLORS[i % CHART_COLORS.length]}
                  fill={`url(#grad-${s.key})`}
                  strokeWidth={2}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </WidgetShell>
  )
}

// ─── Pie / Donut ──────────────────────────────────────────────────────────────

function PieDonutWidget({ widget, data, isLoading, error, donut = false }) {
  const cfg = widget.config || {}
  const labelKey = cfg.label_key || data?.columns?.[0] || 'name'
  const valueKey = cfg.value_key || data?.columns?.[1] || 'value'
  const colors = cfg.colors?.length ? cfg.colors : CHART_COLORS

  const pieData = (data?.rows || []).map(r => ({
    name:  String(r[labelKey] ?? ''),
    value: parseFloat(r[valueKey] ?? 0) || 0,
  }))

  return (
    <WidgetShell title={widget.title} isLoading={isLoading} error={error} noSql={!widget.sql_query}>
      {pieData.length > 0 && (
        <div className="absolute inset-0 p-2">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                cx="50%" cy="50%"
                innerRadius={donut ? '45%' : 0}
                outerRadius="70%"
                dataKey="value"
                nameKey="name"
                label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
                labelLine={false}
              >
                {pieData.map((_, i) => (
                  <Cell key={i} fill={colors[i % colors.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0' }}
                formatter={(v) => v.toLocaleString('en-IN')}
              />
              <Legend wrapperStyle={{ fontSize: 10 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </WidgetShell>
  )
}

// ─── Data Table ───────────────────────────────────────────────────────────────

function DataTableWidget({ widget, data, isLoading, error }) {
  const cfg = widget.config || {}
  const maxRows = cfg.max_rows || 50
  const rows    = (data?.rows || []).slice(0, maxRows)
  const columns = cfg.columns?.length
    ? cfg.columns
    : (data?.columns || []).map(c => ({ key: c, label: c }))

  return (
    <WidgetShell title={widget.title} isLoading={isLoading} error={error} noSql={!widget.sql_query}>
      {rows.length > 0 && (
        <div className="absolute inset-0 overflow-auto">
          <div className="rounded-lg border border-emerald-200 border-t-2 border-t-emerald-500 overflow-hidden">
            <table className="min-w-full">
              <thead className="sticky top-0 bg-slate-50 border-b border-emerald-200">
                <tr>
                  {columns.map(col => (
                    <th key={col.key} className="px-3 py-2 text-xs font-semibold text-slate-500 text-left whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-50">
                {rows.map((row, ri) => (
                  <tr key={ri} className="hover:bg-emerald-50/60">
                    {columns.map(col => (
                      <td key={col.key} className="px-3 py-1.5 text-xs text-slate-700 whitespace-nowrap">
                        {row[col.key] ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </WidgetShell>
  )
}

// ─── Main export ──────────────────────────────────────────────────────────────

export default function WidgetRenderer({ widget, data, isLoading, error }) {
  const type = widget?.widget_type
  const noSql = !widget?.sql_query

  switch (type) {
    case 'stat_card':
      return <StatCard widget={widget} data={data} isLoading={isLoading} error={error} />
    case 'bar_chart':
      return <BarChartWidget widget={widget} data={data} isLoading={isLoading} error={error} />
    case 'line_chart':
      return <LineChartWidget widget={widget} data={data} isLoading={isLoading} error={error} />
    case 'area_chart':
      return <AreaChartWidget widget={widget} data={data} isLoading={isLoading} error={error} />
    case 'pie_chart':
      return <PieDonutWidget widget={widget} data={data} isLoading={isLoading} error={error} donut={false} />
    case 'donut_chart':
      return <PieDonutWidget widget={widget} data={data} isLoading={isLoading} error={error} donut={true} />
    case 'data_table':
      return <DataTableWidget widget={widget} data={data} isLoading={isLoading} error={error} />
    default:
      return (
        <div className="h-full flex items-center justify-center bg-white rounded-xl border border-slate-200">
          <p className="text-xs text-slate-400">Unknown widget type: {type}</p>
        </div>
      )
  }
}
