/**
 * ReportRunner — end-user view of a saved report.
 * Uses the same InteractiveTable as the editor for consistent UX.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { reportApi } from '../../core/api/reportApi'
import { useAuth } from '../../core/auth/AuthContext'
import { ArrowLeft, Play, Edit2, Loader2, Filter, RefreshCw, Save, Check } from 'lucide-react'
import InteractiveTable from './InteractiveTable'

// ─── Typed filter input ───────────────────────────────────────────────────────
function FilterInput({ f, value, onChange }) {
  const base = "text-xs border border-amber-300 rounded px-2 py-1 bg-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-200"

  // Dynamic SQL options state
  const [dynOpts,     setDynOpts]     = useState<any>(null)   // null = not loaded yet
  const [dynLoading,  setDynLoading]  = useState(false)
  const [dynError,    setDynError]    = useState<any>(null)

  useEffect(() => {
    if (f.type !== 'select' || f.options_source !== 'sql' || !f.options_sql) return
    setDynLoading(true)
    setDynError(null)
    reportApi.filterOptions(f.options_sql)
      .then(opts => setDynOpts(opts))
      .catch(err => setDynError(err.response?.data?.detail || 'Failed to load options'))
      .finally(() => setDynLoading(false))
  }, [f.options_sql, f.options_source, f.type])

  if (f.type === 'date') {
    return (
      <input
        type="date"
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        className={`${base} w-36`}
      />
    )
  }

  if (f.type === 'number') {
    return (
      <input
        type="number"
        value={value ?? ''}
        onChange={e => onChange(e.target.value)}
        placeholder={f.label || f.name}
        className={`${base} w-28`}
      />
    )
  }

  if (f.type === 'select') {
    const isDynamic = f.options_source === 'sql'
    const opts = isDynamic
      ? (dynOpts || [])
      : (f.options || '').split('\n').map(o => o.trim()).filter(Boolean)

    return (
      <div className="relative">
        <select
          value={value || ''}
          onChange={e => onChange(e.target.value)}
          disabled={dynLoading}
          className={`${base} pr-6 ${dynLoading ? 'opacity-60' : ''}`}
        >
          <option value="">{dynLoading ? 'Loading…' : '— select —'}</option>
          {opts.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        {dynError && (
          <p className="absolute top-full left-0 mt-0.5 text-[10px] text-red-500 whitespace-nowrap">{dynError}</p>
        )}
      </div>
    )
  }

  return (
    <input
      type="text"
      value={value || ''}
      onChange={e => onChange(e.target.value)}
      placeholder={f.label || f.name}
      className={`${base} w-36`}
    />
  )
}

// ─── Filter bar (renders all defined filters with typed inputs) ───────────────
function FilterBar({ filters, values, onChange, onRun, running }) {
  if (!filters.length) return null
  const missingRequired = filters.filter(f => f.required && !values[f.name])
  return (
    <div className="flex-shrink-0 px-5 py-3 border-b border-amber-200 bg-amber-50 flex items-center gap-4 flex-wrap">
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <Filter className="h-3.5 w-3.5 text-amber-600" />
        <span className="text-xs font-semibold text-amber-700">Filters</span>
      </div>
      {filters.map(f => (
        <div key={f.name} className="flex items-center gap-1.5">
          <label className="text-xs text-amber-800 font-medium whitespace-nowrap">
            {f.label || f.name}
            {f.required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
          <FilterInput f={f} value={values[f.name] ?? ''} onChange={v => onChange(f.name, v)} />
        </div>
      ))}
      <button
        onClick={onRun}
        disabled={running || missingRequired.length > 0}
        title={missingRequired.length ? `Fill required: ${missingRequired.map(f => f.label || f.name).join(', ')}` : 'Apply filters and run'}
        className="ml-2 flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
        Apply
      </button>
      {missingRequired.length > 0 && (
        <span className="text-xs text-amber-700 italic">
          Fill {missingRequired.map(f => f.label || f.name).join(', ')} to run
        </span>
      )}
    </div>
  )
}

export default function ReportRunner() {
  const { reportId } = useParams()
  const navigate     = useNavigate()
  const location     = useLocation()
  const { user }     = useAuth()
  const qc           = useQueryClient()
  const isAdminCtx   = location.pathname.startsWith('/admin')

  const [paramValues, setParamVals]   = useState<any>({})
  const [result,      setResult]      = useState<any>(null)
  const [runError,    setError]       = useState<any>(null)
  const [running,     setRunning]     = useState(false)
  const [execMs,      setExecMs]      = useState<any>(null)
  const [colConfig,   setColConfig]   = useState<any>({})   // column settings (label/format/align/visible)
  const [cfgDirty,    setCfgDirty]    = useState(false) // unsaved changes flag
  const [saving,      setSaving]      = useState(false)
  const [saveOk,      setSaveOk]      = useState(false)
  const autoRanRef                    = useRef<any>(null)   // stores last auto-ran reportId

  const { data: report, isLoading } = useQuery({
    queryKey: ['report', reportId],
    queryFn:  () => reportApi.get(reportId),
  })

  // ── Run ──
  const handleRun = async (params = paramValues) => {
    setRunning(true); setError(null)
    const t0 = performance.now()
    try {
      const r = await reportApi.run(reportId, params)
      setResult(r)
      setExecMs(Math.round(performance.now() - t0))
    } catch (e) {
      setError(e.response?.data?.detail || 'Query failed')
    } finally {
      setRunning(false)
    }
  }

  // ── Load saved colConfig from report.parameters ──
  useEffect(() => {
    if (!report) return
    const saved = report.parameters?.col_config
    if (saved && typeof saved === 'object') setColConfig(saved)
  }, [report])

  // ── Auto-run when report loads, and again when navigating to a different report ──
  useEffect(() => {
    if (!report || autoRanRef.current === reportId) return
    autoRanRef.current = reportId

    const definedFilters = report.parameters?.filters || []
    // Build defaults map
    const defaults: any = {}
    definedFilters.forEach(f => { if (f.default) defaults[f.name] = f.default })

    // Don't auto-run if any required filter has no default
    const missingRequired = definedFilters.some(f => f.required && !f.default)
    if (missingRequired) {
      setParamVals(defaults)
      return
    }

    setParamVals(defaults)
    handleRun(defaults)
  }, [report, reportId])

  // ── Save column settings back to the report ──
  const handleSaveSettings = async () => {
    if (!report) return
    setSaving(true); setSaveOk(false)
    try {
      await reportApi.update(reportId, {
        ...report,
        parameters: { ...(report.parameters || {}), col_config: colConfig },
      })
      qc.invalidateQueries({ queryKey: ['report', reportId] })
      qc.invalidateQueries({ queryKey: ['reports'] })
      setCfgDirty(false)
      setSaveOk(true)
      setTimeout(() => setSaveOk(false), 2000)
    } catch (e) {
      alert(e.response?.data?.detail || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  // ── Column config change handler ──
  const handleColConfigChange = (newCfg) => {
    setColConfig(newCfg)
    setCfgDirty(true)
    setSaveOk(false)
  }

  // ── Loading / not found ──
  if (isLoading) return (
    <div className="p-6 flex items-center gap-2 text-slate-400">
      <Loader2 className="h-5 w-5 animate-spin" /> Loading…
    </div>
  )
  if (!report) return <div className="p-6 text-red-500">Report not found</div>

  // ── Filter definitions from report settings ──
  const definedFilters = report.parameters?.filters || []

  return (
    <div className="flex flex-col h-full overflow-hidden">

      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-white flex-shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => isAdminCtx ? navigate('/admin/reports') : navigate(-1)} className="text-slate-500 hover:text-slate-700">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-base font-bold text-slate-900">{report.report_name}</h1>
            {report.description && (
              <p className="text-xs text-slate-500 mt-0.5">{report.description}</p>
            )}
          </div>
          {execMs !== null && (
            <span className="text-xs text-slate-400 ml-2">· {execMs} ms</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Save column settings button — admin/superuser only */}
          {(isAdminCtx || user?.is_superuser) && cfgDirty && (
            <button
              onClick={handleSaveSettings}
              disabled={saving}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 transition-colors font-medium"
            >
              {saving
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <Save className="h-3.5 w-3.5" />}
              {saving ? 'Saving…' : 'Save column settings'}
            </button>
          )}
          {(isAdminCtx || user?.is_superuser) && saveOk && (
            <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
              <Check className="h-3.5 w-3.5" /> Saved
            </span>
          )}
          {(isAdminCtx || user?.is_superuser) && (
            <button
              onClick={() => navigate(`/admin/reports/${reportId}`)}
              className="btn-secondary flex items-center gap-1.5 text-sm"
            >
              <Edit2 className="h-4 w-4" /> Edit
            </button>
          )}
          <button
            onClick={() => handleRun()}
            disabled={running}
            className="bg-green-600 hover:bg-green-700 text-white px-4 py-1.5 rounded-lg font-medium flex items-center gap-2 disabled:opacity-50 text-sm transition-colors"
          >
            {running
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : result ? <RefreshCw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? 'Running…' : result ? 'Re-run' : 'Run Report'}
          </button>
        </div>
      </div>

      {/* Typed filter bar — shown when report has defined filters */}
      <FilterBar
        filters={definedFilters}
        values={paramValues}
        onChange={(name, val) => setParamVals(pv => ({ ...pv, [name]: val }))}
        onRun={() => handleRun(paramValues)}
        running={running}
      />

      {/* Results — full height interactive table */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <InteractiveTable
          result={result}
          colConfig={colConfig}
          onColConfigChange={handleColConfigChange}
          reportName={report.report_name || report.report_code}
          reportId={reportId}
          isRunning={running}
          error={runError}
          isAdmin={isAdminCtx || !!user?.is_superuser}
          allowExport={report.export_allowed !== false}
        />
      </div>
    </div>
  )
}
