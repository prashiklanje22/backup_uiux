/**
 * DashboardBuilder — admin drag-and-drop dashboard editor.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ResponsiveGridLayout as _RGLBase } from 'react-grid-layout'
const ResponsiveGridLayout: any = _RGLBase
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'

import {
  ArrowLeft, Plus, Save, Settings, Trash2, X, Bot, Loader2,
  BarChart2, TrendingUp, PieChart, List, Activity, Layers,
  ChevronDown, RefreshCw, Star, Eye, EyeOff, Edit3, Check,
  PanelTop,
} from 'lucide-react'

import { toast } from 'sonner'
import { dashboardEngineApi } from '../../core/api/dashboardEngineApi'
import { reportApi } from '../../core/api/reportApi'
import WidgetRenderer from './WidgetRenderer'

// ─── Widget type catalogue ────────────────────────────────────────────────────

const WIDGET_TYPES = [
  { type: 'stat_card',   label: 'Stat Card',   icon: TrendingUp, default_w: 3,  default_h: 2 },
  { type: 'bar_chart',   label: 'Bar Chart',   icon: BarChart2,  default_w: 6,  default_h: 4 },
  { type: 'line_chart',  label: 'Line Chart',  icon: Activity,   default_w: 6,  default_h: 4 },
  { type: 'area_chart',  label: 'Area Chart',  icon: Layers,     default_w: 6,  default_h: 4 },
  { type: 'pie_chart',   label: 'Pie Chart',   icon: PieChart,   default_w: 4,  default_h: 4 },
  { type: 'donut_chart', label: 'Donut Chart', icon: PieChart,   default_w: 4,  default_h: 4 },
  { type: 'data_table',  label: 'Data Table',  icon: List,       default_w: 12, default_h: 5 },
]

const COLORS = ['indigo', 'blue', 'green', 'amber', 'red', 'purple', 'teal', 'rose', 'sky', 'orange']
const COLOR_SWATCH = {
  indigo: 'bg-indigo-500', blue: 'bg-blue-500',   green:  'bg-emerald-500',
  amber:  'bg-amber-500',  red:  'bg-red-500',    purple: 'bg-purple-500',
  teal:   'bg-teal-500',   rose: 'bg-rose-500',   sky:    'bg-sky-500',
  orange: 'bg-orange-500',
}
const ICONS = [
  'TrendingUp','TrendingDown','DollarSign','Users','FileText','CheckCircle',
  'Clock','BarChart2','Activity','Database','Layers','Building',
  'Banknote','ShieldCheck','Star','Zap','Globe','Package','PieChart',
]

const CHART_COLORS_LIST = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899']

// ─── AI SQL Panel ─────────────────────────────────────────────────────────────

const AI_HINTS = [
  { emoji: '💰', text: 'Total approved budget by department' },
  { emoji: '📋', text: 'Count pending approvals per form' },
  { emoji: '📈', text: 'Monthly submissions this year' },
  { emoji: '🏆', text: 'Top 5 budget heads by amount' },
]

function AiPanelEmbedded({ currentSql, onInsert, onClose }) {
  const [question, setQuestion] = useState('')
  const [result,   setResult]   = useState<any>(null)
  const [error,    setError]    = useState<any>(null)
  const [asking,   setAsking]   = useState(false)

  const ask = async () => {
    if (!question.trim()) return
    setAsking(true); setError(null); setResult(null)
    try {
      const data = await reportApi.ask({ question, current_sql: currentSql || null })
      setResult(data)
    } catch (e) {
      setError(e.response?.data?.detail || 'AI assistant failed — check LLM config in .env')
    } finally {
      setAsking(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl overflow-hidden border border-violet-200 shadow-lg shadow-violet-100/50">
      {/* Gradient header */}
      <div className="bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 px-3 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-white/20 rounded-lg flex items-center justify-center backdrop-blur-sm">
            <Bot className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="text-xs font-bold text-white tracking-wide">SQL Assistant</span>
          <span className="text-[9px] bg-white/25 text-white/90 px-1.5 py-0.5 rounded-full font-black uppercase tracking-widest border border-white/20">
            AI
          </span>
        </div>
        <button onClick={onClose} className="text-white/60 hover:text-white transition-colors p-0.5">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="bg-white p-3 space-y-2.5">
        {!result && !asking && (
          <div className="flex flex-wrap gap-1.5">
            {AI_HINTS.map(h => (
              <button
                key={h.text}
                onClick={() => setQuestion(h.text)}
                className="inline-flex items-center gap-1 text-[10px] bg-violet-50 hover:bg-violet-100 text-violet-700 px-2 py-1 rounded-full border border-violet-200/70 transition-all hover:border-violet-300 hover:shadow-sm font-medium"
              >
                <span>{h.emoji}</span>
                <span>{h.text}</span>
              </button>
            ))}
          </div>
        )}

        <textarea
          value={question}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask() } }}
          placeholder={'Ask in plain English…\ne.g. Show budget totals by department for current year'}
          rows={2}
          className="w-full text-xs border border-slate-200 rounded-lg p-2.5 resize-none outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 text-slate-700 placeholder-slate-400 transition-all"
        />

        <button
          onClick={ask}
          disabled={asking || !question.trim()}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-700 hover:via-purple-700 hover:to-indigo-700 text-white shadow-md shadow-violet-300/40 hover:shadow-lg hover:shadow-violet-400/40 hover:-translate-y-0.5 active:translate-y-0"
        >
          {asking ? (
            <><Loader2 className="h-3.5 w-3.5 animate-spin" /><span>Generating SQL…</span></>
          ) : (
            <><span className="text-sm">✨</span><span>Generate SQL</span></>
          )}
        </button>
        <p className="text-[9px] text-slate-400 text-center">↵ Enter to send · Shift+Enter for new line</p>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-2.5">
            <p className="text-xs font-semibold text-red-700 mb-0.5">⚠ Error</p>
            <p className="text-xs text-red-600 leading-relaxed">{error}</p>
          </div>
        )}

        {result && (
          <div className="space-y-2">
            {result.explanation && (
              <div className="bg-gradient-to-br from-violet-50 to-indigo-50 border border-violet-200 rounded-lg p-2.5">
                <p className="text-[9px] font-black text-violet-600 uppercase tracking-widest mb-1">✦ What this does</p>
                <p className="text-xs text-violet-900 leading-relaxed">{result.explanation}</p>
              </div>
            )}
            <div className="rounded-xl overflow-hidden border border-slate-700/50 shadow-xl">
              <div className="flex items-center justify-between px-3 py-1.5 bg-gradient-to-r from-slate-800 to-slate-900">
                <div className="flex items-center gap-1.5">
                  <div className="flex gap-1">
                    <div className="w-2.5 h-2.5 rounded-full bg-red-400/60" />
                    <div className="w-2.5 h-2.5 rounded-full bg-amber-400/60" />
                    <div className="w-2.5 h-2.5 rounded-full bg-green-400/60" />
                  </div>
                  <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest ml-1">sql</span>
                </div>
                <button
                  onClick={() => onInsert(result.sql)}
                  className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1 bg-emerald-400/10 hover:bg-emerald-400/20 px-2 py-0.5 rounded"
                >
                  ↑ Use this SQL
                </button>
              </div>
              <pre className="bg-[#0d1117] p-3 text-[10px] text-emerald-400 font-mono whitespace-pre-wrap overflow-x-auto leading-relaxed">
                {result.sql}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Widget Config Panel (right side panel) ───────────────────────────────────

function WidgetConfigPanel({ widget, dashboardId, onClose, onUpdated, onDeleted, previewData, onPreview }) {
  const [form,       setForm]       = useState({ ...widget })
  const [saving,     setSaving]     = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [showAI,     setShowAI]     = useState(false)
  const [previewErr, setPreviewErr] = useState<any>(null)
  const [dirty,      setDirty]      = useState(false)

  useEffect(() => {
    setForm({ ...widget })
    setDirty(false)
    setShowAI(false)
    setPreviewErr(null)
  }, [widget.id])

  const set = (key, val) => {
    setForm(prev => ({ ...prev, [key]: val }))
    setDirty(true)
  }

  const setConfig = (key, val) => {
    setForm(prev => ({ ...prev, config: { ...(prev.config || {}), [key]: val } }))
    setDirty(true)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const updated = await dashboardEngineApi.updateWidget(dashboardId, widget.id, {
        widget_type: form.widget_type,
        title:       form.title,
        sql_query:   form.sql_query,
        config:      form.config,
      })
      onUpdated(updated)
      setDirty(false)
      toast.success('Widget saved')
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const handlePreview = async () => {
    if (!form.sql_query?.trim()) return
    setPreviewing(true)
    setPreviewErr(null)
    try {
      const data = await dashboardEngineApi.previewSql(form.sql_query)
      onPreview(widget.widget_key, data)
    } catch (e) {
      setPreviewErr(e.response?.data?.detail || 'Query error')
    } finally {
      setPreviewing(false)
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(`Delete widget "${widget.title}"?`)) return
    await dashboardEngineApi.deleteWidget(dashboardId, widget.id)
    toast.success('Widget deleted')
    onDeleted(widget.widget_key)
    onClose()
  }

  const cfg  = form.config || {}
  const cols = previewData?.columns || []

  const series = cfg.series || (cols.filter(c => c !== cfg.x_key).slice(0, 3).map((c, i) => ({
    key: c, name: c, color: CHART_COLORS_LIST[i % CHART_COLORS_LIST.length],
  })))

  return (
    <div className="w-80 flex-shrink-0 border-l border-slate-200 bg-white flex flex-col h-full overflow-hidden">
      {/* Header — indigo gradient */}
      <div className="px-4 py-3 flex items-center justify-between flex-shrink-0"
        style={{ background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)' }}>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.2)' }}>
            <Settings className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="text-sm font-bold text-white">Widget Settings</span>
        </div>
        <button onClick={onClose}
          className="w-6 h-6 rounded-lg flex items-center justify-center transition-all"
          style={{ color: 'rgba(255,255,255,0.7)' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
          onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}>
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable form */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">

        <div>
          <label className="label">Title</label>
          <input
            value={form.title}
            onChange={e => set('title', e.target.value)}
            className="input"
            placeholder="Widget title…"
          />
        </div>

        <div>
          <label className="label">Widget Type</label>
          <select value={form.widget_type} onChange={e => set('widget_type', e.target.value)} className="input">
            {WIDGET_TYPES.map(t => (
              <option key={t.type} value={t.type}>{t.label}</option>
            ))}
          </select>
        </div>

        {/* SQL Query */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="label mb-0">SQL Query</label>
            <button
              onClick={() => setShowAI(v => !v)}
              className={`group flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all duration-200 ${
                showAI
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-300/50 scale-105'
                  : 'bg-gradient-to-r from-violet-50 to-indigo-50 text-violet-700 border border-violet-200 hover:from-violet-100 hover:to-indigo-100 hover:shadow-sm hover:border-violet-300 hover:scale-105'
              }`}
            >
              <span className="text-xs leading-none">✨</span>
              Ask AI
            </button>
          </div>
          <textarea
            value={form.sql_query || ''}
            onChange={e => set('sql_query', e.target.value)}
            rows={5}
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 resize-none outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent font-mono"
            placeholder="SELECT department, COUNT(*) AS total FROM form_budget_allocation GROUP BY department ORDER BY total DESC"
          />
          <button
            onClick={handlePreview}
            disabled={!form.sql_query?.trim() || previewing}
            className="mt-1.5 w-full flex items-center justify-center gap-1.5 text-xs font-medium py-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40"
          >
            {previewing
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Running…</>
              : <><RefreshCw className="h-3.5 w-3.5" /> Preview Data</>
            }
          </button>
          {previewErr && <p className="mt-1 text-xs text-red-500">{previewErr}</p>}

          {showAI && (
            <AiPanelEmbedded
              currentSql={form.sql_query}
              onInsert={sql => { set('sql_query', sql); setShowAI(false) }}
              onClose={() => setShowAI(false)}
            />
          )}
        </div>

        {/* Preview data mini-table */}
        {previewData?.rows?.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-500 mb-1">
              Preview ({previewData.rows.length} row{previewData.rows.length !== 1 ? 's' : ''})
              {cols.length > 0 && <span className="ml-1 font-normal text-slate-400">· columns: {cols.join(', ')}</span>}
            </p>
            <div className="border border-slate-200 rounded-lg overflow-auto max-h-32">
              <table className="min-w-full">
                <thead>
                  <tr className="bg-slate-50">
                    {cols.map(c => <th key={c} className="px-2 py-1 text-[10px] font-semibold text-slate-500 text-left whitespace-nowrap">{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {previewData.rows.slice(0, 5).map((row, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      {cols.map(c => <td key={c} className="px-2 py-1 text-[10px] text-slate-700 whitespace-nowrap">{row[c] ?? '—'}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Type-specific config ───────────────────────────────────────────── */}

        {form.widget_type === 'stat_card' && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Stat Card Settings</p>
            <div>
              <label className="label">Color</label>
              <div className="flex gap-2 flex-wrap">
                {COLORS.map(c => (
                  <button
                    key={c}
                    onClick={() => setConfig('color', c)}
                    className={`w-6 h-6 rounded-full ${COLOR_SWATCH[c]} transition-transform ${cfg.color === c ? 'ring-2 ring-offset-1 ring-indigo-500 scale-110' : 'hover:scale-110'}`}
                    title={c}
                  />
                ))}
              </div>
            </div>
            <div>
              <label className="label">Icon</label>
              <select value={cfg.icon || 'TrendingUp'} onChange={e => setConfig('icon', e.target.value)} className="input">
                {ICONS.map(i => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Value Column</label>
              <select value={cfg.value_key || ''} onChange={e => setConfig('value_key', e.target.value)} className="input">
                <option value="">{cols.length ? 'First column' : '(run preview first)'}</option>
                {cols.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="label">Prefix</label>
                <input value={cfg.prefix || ''} onChange={e => setConfig('prefix', e.target.value)} className="input" placeholder="₹" />
              </div>
              <div className="flex-1">
                <label className="label">Suffix</label>
                <input value={cfg.suffix || ''} onChange={e => setConfig('suffix', e.target.value)} className="input" placeholder="%" />
              </div>
            </div>
            <div>
              <label className="label">Subtitle (static text)</label>
              <input value={cfg.subtitle || ''} onChange={e => setConfig('subtitle', e.target.value)} className="input" placeholder="e.g. across all forms" />
            </div>
            <div className="pt-2 border-t border-slate-100">
              <label className="label">Trend Badge <span className="text-slate-400 font-normal">(optional)</span></label>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[10px] text-slate-400 mb-0.5 block">% Value</label>
                  <input
                    type="number"
                    value={cfg.trend_value ?? ''}
                    onChange={e => setConfig('trend_value', e.target.value === '' ? null : parseFloat(e.target.value))}
                    className="input"
                    placeholder="e.g. 12 or -5"
                    step="0.1"
                  />
                </div>
                <div className="flex-1">
                  <label className="text-[10px] text-slate-400 mb-0.5 block">Label</label>
                  <input
                    value={cfg.trend_label || ''}
                    onChange={e => setConfig('trend_label', e.target.value)}
                    className="input"
                    placeholder="vs last month"
                  />
                </div>
              </div>
              <p className="text-[9px] text-slate-400 mt-1">Positive = green ↑ badge · Negative = red ↓ badge</p>
            </div>
          </div>
        )}

        {['bar_chart', 'line_chart', 'area_chart'].includes(form.widget_type) && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Chart Settings</p>
            <div>
              <label className="label">X-Axis Column</label>
              <select value={cfg.x_key || ''} onChange={e => setConfig('x_key', e.target.value)} className="input">
                <option value="">{cols.length ? 'First column' : '(run preview first)'}</option>
                {cols.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Data Series</label>
                <button
                  onClick={() => setConfig('series', [...series, { key: '', name: 'New Series', color: CHART_COLORS_LIST[series.length % CHART_COLORS_LIST.length] }])}
                  className="text-[10px] text-indigo-600 hover:text-indigo-800 font-medium"
                >
                  + Add Series
                </button>
              </div>
              <div className="space-y-2">
                {series.map((s, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <select
                      value={s.key}
                      onChange={e => {
                        const ns = [...series]; ns[i] = { ...ns[i], key: e.target.value, name: e.target.value }
                        setConfig('series', ns)
                      }}
                      className="input text-xs py-1 flex-1"
                    >
                      <option value="">— column —</option>
                      {cols.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <input
                      value={s.color}
                      type="color"
                      onChange={e => {
                        const ns = [...series]; ns[i] = { ...ns[i], color: e.target.value }
                        setConfig('series', ns)
                      }}
                      className="w-8 h-8 rounded border border-slate-200 cursor-pointer p-0.5"
                    />
                    <button
                      onClick={() => setConfig('series', series.filter((_, j) => j !== i))}
                      className="text-slate-300 hover:text-red-400 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {series.length === 0 && (
                  <p className="text-xs text-slate-400">No series — all non-x columns will be shown</p>
                )}
              </div>
            </div>
          </div>
        )}

        {['pie_chart', 'donut_chart'].includes(form.widget_type) && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Chart Settings</p>
            <div>
              <label className="label">Label Column</label>
              <select value={cfg.label_key || ''} onChange={e => setConfig('label_key', e.target.value)} className="input">
                <option value="">{cols.length ? 'First column' : '(run preview first)'}</option>
                {cols.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Value Column</label>
              <select value={cfg.value_key || ''} onChange={e => setConfig('value_key', e.target.value)} className="input">
                <option value="">{cols.length ? 'Second column' : '(run preview first)'}</option>
                {cols.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
        )}

        {form.widget_type === 'data_table' && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Table Settings</p>
            <div>
              <label className="label">Max Rows</label>
              <input
                type="number"
                value={cfg.max_rows || 50}
                onChange={e => setConfig('max_rows', parseInt(e.target.value) || 50)}
                className="input"
                min={1} max={500}
              />
            </div>
            {cols.length > 0 && (
              <div>
                <label className="label">Visible Columns (blank = all)</label>
                <div className="space-y-1.5">
                  {cols.map(c => {
                    const existing = (cfg.columns || []).find(x => x.key === c)
                    const checked  = !cfg.columns?.length || !!existing
                    return (
                      <label key={c} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            if (!cfg.columns?.length) {
                              setConfig('columns', cols.filter(x => x !== c).map(x => ({ key: x, label: x })))
                            } else if (checked) {
                              setConfig('columns', (cfg.columns || []).filter(x => x.key !== c))
                            } else {
                              setConfig('columns', [...(cfg.columns || []), { key: c, label: c }])
                            }
                          }}
                          className="rounded"
                        />
                        <span className="text-slate-600">{c}</span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Delete */}
        <div className="border-t border-slate-100 pt-3">
          <button
            onClick={handleDelete}
            className="w-full flex items-center justify-center gap-1.5 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 py-2 rounded-lg transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Widget
          </button>
        </div>
      </div>

      {/* Footer save */}
      <div className="px-4 py-3 border-t border-slate-100 flex-shrink-0"
        style={{ background: 'linear-gradient(to top, #fafbff, #fff)' }}>
        <button
          onClick={handleSave}
          disabled={!dirty || saving}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          style={{
            background: dirty ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : '#e2e8f0',
            color: dirty ? '#fff' : '#94a3b8',
            boxShadow: dirty ? '0 4px 12px rgba(99,102,241,0.35)' : 'none',
          }}>
          {saving
            ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
            : <><Check className="h-4 w-4" /> Save Widget</>
          }
        </button>
      </div>
    </div>
  )
}

// ─── Add Widget Type Picker ───────────────────────────────────────────────────

function AddWidgetMenu({ onSelect, onClose }) {
  const TYPE_COLORS = {
    stat_card:   { bg: 'rgba(99,102,241,0.08)',  icon: '#6366f1' },
    bar_chart:   { bg: 'rgba(59,130,246,0.08)',  icon: '#3b82f6' },
    line_chart:  { bg: 'rgba(16,185,129,0.08)',  icon: '#10b981' },
    area_chart:  { bg: 'rgba(139,92,246,0.08)',  icon: '#8b5cf6' },
    pie_chart:   { bg: 'rgba(245,158,11,0.08)',  icon: '#f59e0b' },
    donut_chart: { bg: 'rgba(236,72,153,0.08)',  icon: '#ec4899' },
    data_table:  { bg: 'rgba(100,116,139,0.08)', icon: '#64748b' },
  }

  return (
    <div className="absolute top-12 right-0 z-50 rounded-2xl shadow-2xl overflow-hidden w-60"
      style={{ background: '#fff', border: '1px solid rgba(99,102,241,0.15)', boxShadow: '0 20px 40px rgba(0,0,0,0.15)' }}>
      <div className="px-3 py-2.5"
        style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)' }}>
        <p className="text-[11px] font-bold text-white uppercase tracking-widest">Add Widget</p>
      </div>
      <div className="p-1.5">
        {WIDGET_TYPES.map(t => {
          const Icon = t.icon
          const clr = TYPE_COLORS[t.type] || { bg: 'rgba(99,102,241,0.08)', icon: '#6366f1' }
          return (
            <button
              key={t.type}
              onClick={() => { onSelect(t); onClose() }}
              className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl transition-all group"
              onMouseEnter={e => e.currentTarget.style.background = clr.bg}
              onMouseLeave={e => e.currentTarget.style.background = ''}>
              <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{ background: clr.bg }}>
                <Icon className="h-4 w-4" style={{ color: clr.icon }} />
              </div>
              <span className="text-sm font-medium text-slate-700">{t.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ─── Main DashboardBuilder ────────────────────────────────────────────────────

export default function DashboardBuilder() {
  const { dashboardId } = useParams()
  const navigate        = useNavigate()
  const qc              = useQueryClient()

  const [widgets,        setWidgets]        = useState<any[]>([])
  const [layout,         setLayout]         = useState<any[]>([])
  const [selectedKey,    setSelectedKey]    = useState<any>(null)
  const [layoutDirty,    setLayoutDirty]    = useState(false)
  const [savingLayout,   setSavingLayout]   = useState(false)
  const [showAddMenu,    setShowAddMenu]    = useState(false)
  const [previewData,    setPreviewData]    = useState<any>({})
  const [editingName,    setEditingName]    = useState(false)
  const [dashName,       setDashName]       = useState('')
  const [loadingSamples, setLoadingSamples] = useState(false)
  const [gridWidth,      setGridWidth]      = useState(1200)
  const menuRef = useRef<any>(null)
  const gridRef = useRef<any>(null)

  useEffect(() => {
    if (!gridRef.current) return
    const obs = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect?.width
      if (w > 0) setGridWidth(Math.floor(w))
    })
    obs.observe(gridRef.current)
    return () => obs.disconnect()
  }, [])

  const getSampleWidgets = () => {
    const maxY = layout.length ? Math.max(...layout.map(l => l.y + l.h)) : 0
    return [
      {
        widget_key:  `w${Date.now()}_sc`,
        widget_type: 'stat_card',
        title:       'Total Active Forms',
        sql_query:   'SELECT COUNT(*) AS total_forms\nFROM cfg_gen_tables\nWHERE is_active = true',
        config:      { color: 'indigo', icon: 'FileText', value_key: 'total_forms', subtitle: 'Forms deployed in system' },
        grid_x: 0, grid_y: maxY,     grid_w: 3, grid_h: 2,
      },
      {
        widget_key:  `w${Date.now()}_bc`,
        widget_type: 'bar_chart',
        title:       'Fields per Form',
        sql_query:   'SELECT t.display_name AS form,\n       COUNT(c.id)       AS fields\nFROM cfg_gen_tables  t\nLEFT JOIN cfg_gen_columns c ON c.table_code = t.table_code\nGROUP BY t.display_name\nORDER BY fields DESC\nLIMIT 10',
        config:      { x_key: 'form', series: [{ key: 'fields', name: 'Fields', color: '#6366f1' }] },
        grid_x: 3, grid_y: maxY,     grid_w: 6, grid_h: 4,
      },
      {
        widget_key:  `w${Date.now()}_lc`,
        widget_type: 'line_chart',
        title:       'Forms by Module',
        sql_query:   'SELECT module_code AS module,\n       COUNT(*)      AS forms\nFROM cfg_gen_tables\nGROUP BY module_code\nORDER BY forms DESC',
        config:      { x_key: 'module', series: [{ key: 'forms', name: 'Forms', color: '#0ea5e9' }] },
        grid_x: 9, grid_y: maxY,     grid_w: 3, grid_h: 4,
      },
      {
        widget_key:  `w${Date.now()}_ac`,
        widget_type: 'area_chart',
        title:       'Column Types Used',
        sql_query:   'SELECT data_type AS type,\n       COUNT(*) AS count\nFROM cfg_gen_columns\nGROUP BY data_type\nORDER BY count DESC',
        config:      { x_key: 'type', series: [{ key: 'count', name: 'Count', color: '#10b981' }] },
        grid_x: 0, grid_y: maxY + 4, grid_w: 6, grid_h: 4,
      },
      {
        widget_key:  `w${Date.now()}_pc`,
        widget_type: 'pie_chart',
        title:       'Field Types Distribution',
        sql_query:   'SELECT data_type AS type,\n       COUNT(*) AS count\nFROM cfg_gen_columns\nGROUP BY data_type\nORDER BY count DESC',
        config:      { label_key: 'type', value_key: 'count' },
        grid_x: 6, grid_y: maxY + 4, grid_w: 4, grid_h: 4,
      },
      {
        widget_key:  `w${Date.now()}_dc`,
        widget_type: 'donut_chart',
        title:       'Active vs Inactive Forms',
        sql_query:   'SELECT CASE WHEN is_active THEN \'Active\' ELSE \'Inactive\' END AS status,\n       COUNT(*) AS forms\nFROM cfg_gen_tables\nGROUP BY is_active',
        config:      { label_key: 'status', value_key: 'forms' },
        grid_x: 10, grid_y: maxY + 4, grid_w: 2, grid_h: 4,
      },
      {
        widget_key:  `w${Date.now()}_dt`,
        widget_type: 'data_table',
        title:       'All Configured Forms',
        sql_query:   'SELECT t.display_name AS "Form",\n       t.module_code AS "Module",\n       COUNT(c.id)   AS "Fields",\n       CASE WHEN t.is_active THEN \'Active\' ELSE \'Inactive\' END AS "Status"\nFROM cfg_gen_tables t\nLEFT JOIN cfg_gen_columns c ON c.table_code = t.table_code\nGROUP BY t.display_name, t.module_code, t.is_active\nORDER BY t.module_code, t.display_name',
        config:      { max_rows: 20 },
        grid_x: 0, grid_y: maxY + 8, grid_w: 12, grid_h: 5,
      },
    ]
  }

  const handleLoadSamples = async () => {
    if (!window.confirm('Add 7 sample widgets (one of each type)? They will use system metadata tables as data source and can be edited afterwards.')) return
    setLoadingSamples(true)
    try {
      for (const s of getSampleWidgets()) {
        const created = await dashboardEngineApi.addWidget(Number(dashboardId), s)
        setWidgets(prev => [...prev, created])
        setLayout(prev => [...prev, {
          i: created.widget_key, x: created.grid_x, y: created.grid_y,
          w: created.grid_w, h: created.grid_h, minW: 2, minH: 2,
        }])
      }
      toast.success('Sample widgets added')
    } catch (e) {
      toast.error('Failed to load samples: ' + (e.response?.data?.detail || e.message))
    } finally {
      setLoadingSamples(false)
    }
  }

  const { data: dashboard, isLoading } = useQuery({
    queryKey: ['admin-dashboard', dashboardId],
    queryFn:  () => dashboardEngineApi.get(Number(dashboardId)),
    enabled:  !!dashboardId,
  })

  useEffect(() => {
    if (!dashboard) return
    setWidgets(dashboard.widgets || [])
    setDashName(dashboard.name)
    setLayout((dashboard.widgets || []).map(w => ({
      i: w.widget_key, x: w.grid_x, y: w.grid_y, w: w.grid_w, h: w.grid_h,
      minW: 2, minH: 2,
    })))
  }, [dashboard])

  useEffect(() => {
    const handler = e => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowAddMenu(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const updateDashMut = useMutation({
    mutationFn: (patch: any) => dashboardEngineApi.update(Number(dashboardId), patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-dashboard', dashboardId] }),
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Update failed'),
  })

  const handleLayoutChange = useCallback((newLayout) => {
    setLayout(newLayout)
    setLayoutDirty(true)
  }, [])

  const handleSaveLayout = async () => {
    setSavingLayout(true)
    try {
      const items = layout.map(l => ({
        widget_key: l.i,
        grid_x: l.x, grid_y: l.y, grid_w: l.w, grid_h: l.h,
      }))
      await dashboardEngineApi.saveLayout(Number(dashboardId), items)
      setLayoutDirty(false)
      toast.success('Layout saved')
    } catch (e) {
      toast.error('Layout save failed: ' + (e.response?.data?.detail || e.message))
    } finally {
      setSavingLayout(false)
    }
  }

  const handleAddWidget = async (typeInfo) => {
    const maxY = layout.length ? Math.max(...layout.map(l => l.y + l.h)) : 0
    const newWidget = {
      widget_key:  `w${Date.now()}`,
      widget_type: typeInfo.type,
      title:       typeInfo.label,
      sql_query:   null,
      config:      {},
      grid_x:      0,
      grid_y:      maxY,
      grid_w:      typeInfo.default_w,
      grid_h:      typeInfo.default_h,
    }
    try {
      const created = await dashboardEngineApi.addWidget(Number(dashboardId), newWidget)
      setWidgets(prev => [...prev, created])
      setLayout(prev => [...prev, {
        i: created.widget_key,
        x: created.grid_x, y: created.grid_y, w: created.grid_w, h: created.grid_h,
        minW: 2, minH: 2,
      }])
      setSelectedKey(created.widget_key)
    } catch (e) {
      toast.error('Failed to add widget: ' + (e.response?.data?.detail || e.message))
    }
  }

  const handleWidgetUpdated = (updated) => {
    setWidgets(prev => prev.map(w => w.widget_key === updated.widget_key ? updated : w))
  }

  const handleWidgetDeleted = (key) => {
    setWidgets(prev => prev.filter(w => w.widget_key !== key))
    setLayout(prev  => prev.filter(l => l.i !== key))
    setPreviewData(prev => { const n = {...prev}; delete n[key]; return n })
  }

  const handlePreviewData = (key, data) => {
    setPreviewData(prev => ({ ...prev, [key]: data }))
  }

  const selectedWidget = widgets.find(w => w.widget_key === selectedKey)

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3">
        <div className="w-12 h-12 rounded-2xl flex items-center justify-center"
          style={{ background: 'linear-gradient(135deg, rgba(236,72,153,0.12), rgba(190,24,93,0.08))' }}>
          <Loader2 className="h-6 w-6 animate-spin" style={{ color: '#ec4899' }} />
        </div>
        <p className="text-sm text-slate-400">Loading dashboard…</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: '#f4f6fb' }}>

      {/* ── Premium Top bar ── */}
      <div className="flex items-center gap-3 flex-shrink-0 px-4 py-2.5"
        style={{
          background: 'linear-gradient(180deg, #0f0e1c 0%, #13111f 100%)',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          boxShadow: '0 2px 20px rgba(0,0,0,0.3)',
        }}>
        {/* Back */}
        <button
          onClick={() => navigate('/admin/dashboards')}
          className="w-8 h-8 rounded-xl flex items-center justify-center transition-all flex-shrink-0"
          style={{ color: 'rgba(148,163,184,0.6)', background: 'rgba(255,255,255,0.05)' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = '#fff' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = 'rgba(148,163,184,0.6)' }}>
          <ArrowLeft className="h-4 w-4" />
        </button>

        {/* Dashboard icon */}
        <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, rgba(236,72,153,0.25), rgba(190,24,93,0.15))' }}>
          <PanelTop className="h-3.5 w-3.5" style={{ color: '#ec4899' }} />
        </div>

        {/* Dashboard name (inline edit) */}
        {editingName ? (
          <input
            autoFocus
            value={dashName}
            onChange={e => setDashName(e.target.value)}
            onBlur={() => {
              setEditingName(false)
              if (dashName.trim() && dashName !== dashboard?.name) {
                updateDashMut.mutate({ name: dashName.trim() })
              }
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') (e.target as HTMLElement).blur()
              if (e.key === 'Escape') { setDashName(dashboard?.name || ''); setEditingName(false) }
            }}
            className="text-base font-bold bg-transparent outline-none border-b-2 px-1"
            style={{ color: '#f1f5f9', borderColor: '#ec4899' }}
          />
        ) : (
          <button
            onClick={() => setEditingName(true)}
            className="flex items-center gap-1.5 group">
            <span className="text-base font-bold" style={{ color: '#f1f5f9' }}>{dashName}</span>
            <Edit3 className="h-3.5 w-3.5 transition-colors"
              style={{ color: 'rgba(148,163,184,0.3)' }}
              onMouseEnter={e => e.currentTarget.style.color = 'rgba(148,163,184,0.8)'}
              onMouseLeave={e => e.currentTarget.style.color = 'rgba(148,163,184,0.3)'}
            />
          </button>
        )}

        {/* Default / Active toggles */}
        <div className="flex items-center gap-2 ml-1">
          <button
            onClick={() => updateDashMut.mutate({ is_default: !dashboard?.is_default })}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg border transition-all"
            style={dashboard?.is_default
              ? { background: 'rgba(245,158,11,0.15)', borderColor: 'rgba(245,158,11,0.3)', color: '#fbbf24' }
              : { background: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.1)', color: 'rgba(148,163,184,0.5)' }}>
            <Star className={`h-3.5 w-3.5 ${dashboard?.is_default ? 'fill-current' : ''}`} />
            {dashboard?.is_default ? 'Default' : 'Not default'}
          </button>
          <button
            onClick={() => updateDashMut.mutate({ is_active: !dashboard?.is_active })}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg border transition-all"
            style={dashboard?.is_active
              ? { background: 'rgba(16,185,129,0.15)', borderColor: 'rgba(16,185,129,0.3)', color: '#34d399' }
              : { background: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.1)', color: 'rgba(148,163,184,0.5)' }}>
            {dashboard?.is_active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {dashboard?.is_active ? 'Active' : 'Inactive'}
          </button>
        </div>

        <div className="flex-1" />

        {/* Load Samples */}
        <button
          onClick={handleLoadSamples}
          disabled={loadingSamples}
          className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl border transition-all font-medium disabled:opacity-50"
          style={{ borderColor: 'rgba(139,92,246,0.4)', borderStyle: 'dashed', color: '#a78bfa', background: 'rgba(139,92,246,0.08)' }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(139,92,246,0.15)'}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(139,92,246,0.08)'}>
          {loadingSamples ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="text-base leading-none">🪄</span>}
          {loadingSamples ? 'Loading…' : 'Load Samples'}
        </button>

        {/* Add widget */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setShowAddMenu(v => !v)}
            className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl font-semibold transition-all"
            style={{
              background: showAddMenu
                ? 'rgba(99,102,241,0.25)'
                : 'rgba(99,102,241,0.12)',
              color: '#a5b4fc',
              border: '1px solid rgba(99,102,241,0.25)',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.2)'}
            onMouseLeave={e => e.currentTarget.style.background = showAddMenu ? 'rgba(99,102,241,0.25)' : 'rgba(99,102,241,0.12)'}>
            <Plus className="h-4 w-4" />
            Add Widget
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {showAddMenu && (
            <AddWidgetMenu
              onSelect={handleAddWidget}
              onClose={() => setShowAddMenu(false)}
            />
          )}
        </div>

        {/* Save layout */}
        <button
          onClick={handleSaveLayout}
          disabled={!layoutDirty || savingLayout}
          className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl font-bold transition-all"
          style={layoutDirty
            ? { background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: '#fff', boxShadow: '0 4px 12px rgba(99,102,241,0.4)' }
            : { background: 'rgba(255,255,255,0.06)', color: 'rgba(148,163,184,0.4)', cursor: 'not-allowed' }}>
          {savingLayout
            ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
            : <><Save className="h-4 w-4" /> Save Layout</>
          }
        </button>
      </div>

      {/* ── Body: grid + config panel ── */}
      <div className="flex flex-1 min-h-0">

        {/* Grid area */}
        <div ref={gridRef} className="flex-1 overflow-auto p-4">
          {widgets.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full min-h-64 text-center">
              <div className="w-20 h-20 rounded-3xl flex items-center justify-center mb-5"
                style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.1), rgba(139,92,246,0.06))', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.5)' }}>
                <Layers className="h-10 w-10" style={{ color: 'rgba(99,102,241,0.3)' }} />
              </div>
              <p className="text-base font-semibold text-slate-600 mb-1">No widgets yet</p>
              <p className="text-sm text-slate-400 mb-6">Add individual widgets or load all sample types at once</p>
              <div className="flex items-center gap-3">
                <button
                  onClick={handleLoadSamples}
                  disabled={loadingSamples}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-sm font-bold transition-all disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg, #8b5cf6, #6366f1)', boxShadow: '0 6px 20px rgba(99,102,241,0.4)' }}
                  onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
                  onMouseLeave={e => e.currentTarget.style.transform = ''}>
                  {loadingSamples ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="text-base">🪄</span>}
                  {loadingSamples ? 'Creating samples…' : 'Load All Samples'}
                </button>
                <span className="text-xs text-slate-300">or</span>
                <button
                  onClick={() => setShowAddMenu(true)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed text-sm font-medium transition-colors"
                  style={{ borderColor: '#cbd5e1', color: '#64748b' }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = '#6366f1'; e.currentTarget.style.color = '#6366f1' }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = '#cbd5e1'; e.currentTarget.style.color = '#64748b' }}>
                  <Plus className="h-4 w-4" /> Add Widget
                </button>
              </div>
              <p className="mt-4 text-xs text-slate-400 max-w-sm">
                Samples use system metadata tables — they work on any GFP instance and can be edited or replaced with your own SQL.
              </p>
            </div>
          ) : (
            <ResponsiveGridLayout
              className="layout"
              layouts={{ lg: layout, md: layout, sm: layout }}
              breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
              cols={{ lg: 12, md: 12, sm: 6, xs: 4, xxs: 2 }}
              width={gridWidth}
              rowHeight={80}
              onLayoutChange={handleLayoutChange}
              isDraggable
              isResizable
              resizeHandles={['se', 'sw', 'ne', 'nw', 'e', 'w', 's']}
              draggableHandle=".drag-handle"
              margin={[12, 12]}
            >
              {widgets.map(w => {
                const isSelected = w.widget_key === selectedKey
                return (
                  <div
                    key={w.widget_key}
                    className={`relative group transition-shadow ${
                      isSelected ? 'ring-2 ring-indigo-400 rounded-xl shadow-lg' : ''
                    }`}
                    onClick={() => setSelectedKey(w.widget_key)}
                  >
                    {/* Drag handle */}
                    <div className="drag-handle absolute top-0 left-0 right-0 h-8 z-10 cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 transition-opacity flex items-center px-2">
                      <div className="flex gap-0.5 mx-auto">
                        {[...Array(3)].map((_, i) => (
                          <div key={i} className="w-1 h-3 rounded-full bg-slate-400 opacity-50" />
                        ))}
                      </div>
                    </div>

                    {/* Settings badge */}
                    <button
                      onClick={e => { e.stopPropagation(); setSelectedKey(w.widget_key) }}
                      className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity bg-white border border-slate-200 rounded-lg p-1 hover:bg-indigo-50 hover:border-indigo-300 shadow-sm"
                    >
                      <Settings className="h-3 w-3 text-slate-500" />
                    </button>

                    <WidgetRenderer
                      widget={w}
                      data={previewData[w.widget_key] || null}
                      isLoading={false}
                      error={null}
                    />
                  </div>
                )
              })}
            </ResponsiveGridLayout>
          )}
        </div>

        {/* Config panel */}
        {selectedWidget && (
          <WidgetConfigPanel
            key={selectedWidget.id}
            widget={selectedWidget}
            dashboardId={Number(dashboardId)}
            onClose={() => setSelectedKey(null)}
            onUpdated={handleWidgetUpdated}
            onDeleted={handleWidgetDeleted}
            previewData={previewData[selectedWidget.widget_key] || null}
            onPreview={handlePreviewData}
          />
        )}
      </div>

      {/* Hint bar */}
      {!selectedWidget && widgets.length > 0 && (
        <div className="border-t px-6 py-2 text-center text-xs flex-shrink-0"
          style={{ borderColor: 'rgba(255,255,255,0.06)', background: 'rgba(15,14,28,0.95)', color: 'rgba(148,163,184,0.5)' }}>
          Click any widget to configure it · Drag to move · Resize from the corner · Save Layout when done
        </div>
      )}
    </div>
  )
}
