import React, { useState, useCallback, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Plus, Save, Trash2, Loader2, Play, Search, X,
  Database, AlertCircle, CheckCircle, Code2, ChevronRight,
  ChevronDown, Bot, Table2, Copy, Check, Filter, Layers, HelpCircle,
} from 'lucide-react'
import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import client from '../../core/api/client'
import LookupAiPanel from './LookupAiPanel'
import featureFlags from '../../config/featureFlags'

const EMPTY = { lookup_code: '', display_name: '', description: '', sql_template: '', is_active: true }

const SQL_HINT = `-- Must return at minimum: id, display
-- Example:
SELECT id, office_name AS display
FROM   offices
WHERE  is_active = true
AND    (:department_id IS NULL OR department_id = :department_id)
AND    (:q            IS NULL OR office_name ILIKE '%' || :q || '%')
ORDER  BY office_name
LIMIT  50`

const TYPE_COLORS = {
  form:   { bg: 'bg-blue-50',   border: 'border-blue-200',   text: 'text-blue-700',   badge: 'bg-blue-100 text-blue-600',   dot: 'bg-blue-400'   },
  master: { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', badge: 'bg-emerald-100 text-emerald-600', dot: 'bg-emerald-400' },
  custom: { bg: 'bg-violet-50', border: 'border-violet-200', text: 'text-violet-700',  badge: 'bg-violet-100 text-violet-600',  dot: 'bg-violet-400'  },
}

function CopyBtn({ text, className = '' }) {
  const [copied, setCopied] = useState(false)
  const copy = (e) => {
    e.stopPropagation()
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }
  return (
    <button onClick={copy}
      className={`opacity-0 group-hover:opacity-100 p-0.5 rounded transition-all ${className}`}
      title={`Copy "${text}"`}>
      {copied
        ? <Check className="h-2.5 w-2.5 text-green-500" />
        : <Copy className="h-2.5 w-2.5 text-slate-400 hover:text-slate-600" />}
    </button>
  )
}

function TableCard({ t, expanded, onToggle }) {
  const c = TYPE_COLORS[t.type] || TYPE_COLORS.form
  return (
    <div className={`rounded-xl border ${c.border} ${c.bg} transition-all duration-150`}>
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-3 py-2.5 group text-left">
        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${c.dot}`} />
        <code className={`text-[11px] font-mono font-semibold flex-1 min-w-0 truncate ${c.text}`}>
          {t.table_name}
        </code>
        <span className="text-[9px] text-slate-400 flex-shrink-0">{t.columns.length} cols</span>
        <CopyBtn text={t.table_name} />
        <ChevronDown className={`h-3 w-3 text-slate-400 flex-shrink-0 transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="px-3 pb-3 border-t border-slate-100 pt-2 space-y-0.5">
          {t.columns.map(c => (
            <div key={c.name} className="flex items-center gap-1.5 group py-0.5">
              <code className="text-[10px] font-mono text-slate-600 flex-1 truncate">{c.name}</code>
              <span className="text-[9px] text-slate-400 font-medium uppercase">{c.type}</span>
              <CopyBtn text={c.name} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SchemaPanel({ schema, schemaLoading, onClose }) {
  const [tableSearch, setTableSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [expandedTables, setExpandedTables] = useState(new Set())

  const toggleTable = useCallback((name) => {
    setExpandedTables(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name); else next.add(name)
      return next
    })
  }, [])

  const filtered = schema.filter(t => {
    const matchType = typeFilter === 'all' || t.type === typeFilter
    const matchSearch = !tableSearch || t.table_name.toLowerCase().includes(tableSearch.toLowerCase())
    return matchType && matchSearch
  })

  const counts = { all: schema.length, form: 0, master: 0, custom: 0 }
  schema.forEach(t => { counts[t.type] = (counts[t.type] || 0) + 1 })

  const filters = [
    { key: 'all',    label: 'All',    color: 'text-slate-600' },
    { key: 'form',   label: 'Form',   color: 'text-blue-600'  },
    { key: 'master', label: 'Master', color: 'text-emerald-600' },
    { key: 'custom', label: 'Custom', color: 'text-violet-600' },
  ]

  return (
    <div className="w-72 flex-shrink-0 border-l border-slate-200 bg-white flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-slate-500" />
          <span className="text-sm font-semibold text-slate-700">Table Reference</span>
        </div>
        <button onClick={onClose} className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Search */}
      <div className="px-3 pt-3 pb-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-400 bg-slate-50"
            placeholder="Search tables…"
            value={tableSearch}
            onChange={e => setTableSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Type filter tabs */}
      <div className="px-3 pb-2 flex gap-1">
        {filters.map(f => (
          <button key={f.key}
            onClick={() => setTypeFilter(f.key)}
            className={`flex-1 text-[10px] font-semibold px-1 py-1 rounded-md transition-colors ${
              typeFilter === f.key
                ? 'bg-slate-100 text-slate-700'
                : 'text-slate-400 hover:text-slate-600'
            }`}>
            {f.label}
            {counts[f.key] > 0 && (
              <span className={`ml-0.5 ${typeFilter === f.key ? f.color : ''}`}>
                ({counts[f.key]})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Table list */}
      <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1.5">
        {schemaLoading ? (
          <div className="flex items-center gap-2 py-6 justify-center text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading schema…
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">No tables match</div>
        ) : filtered.map(t => (
          <TableCard
            key={t.table_name}
            t={t}
            expanded={expandedTables.has(t.table_name)}
            onToggle={() => toggleTable(t.table_name)}
          />
        ))}
      </div>

      {/* Legend */}
      <div className="px-3 py-2.5 border-t border-slate-100 flex items-center gap-3">
        {[['form','Form','bg-blue-400'],['master','Master','bg-emerald-400'],['custom','Custom','bg-violet-400']].map(([,label,dot]) => (
          <span key={label} className="flex items-center gap-1 text-[9px] text-slate-500">
            <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}

export default function LookupDesigner() {
  const qc = useQueryClient()
  const [selected, setSelected]       = useState<any>(null)
  const [form, setForm]               = useState(EMPTY)
  const [isNew, setIsNew]             = useState(false)
  const [search, setSearch]           = useState('')
  const [testParams, setTestParams]   = useState<any>({})
  const [testResults, setTestResults] = useState<any>(null)
  const [testError, setTestError]     = useState<any>(null)
  const [testing, setTesting]         = useState(false)
  const [showAi, setShowAi]           = useState(false)
  const [showTables, setShowTables]   = useState(false)
  const driverRef = useRef<any>(null)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const { data: schema = [], isLoading: schemaLoading } = useQuery({
    queryKey: ['lookup-schema'],
    queryFn: () => client.get('/lookup-admin/schema').then(r => r.data),
    staleTime: 5 * 60 * 1000,
  })

  const { data: lookups = [], isLoading } = useQuery({
    queryKey: ['admin-lookups'],
    queryFn: () => client.get('/lookup-admin/lookups').then(r => r.data),
  })

  const handleSelect = (l) => {
    setSelected(l.id)
    setIsNew(false)
    setForm({ lookup_code: l.lookup_code, display_name: l.display_name, description: l.description || '', sql_template: l.sql_template, is_active: l.is_active })
    setTestParams({}); setTestResults(null); setTestError(null)
    setShowAi(false); setShowTables(false)
  }

  const handleNew = () => {
    setSelected(null); setIsNew(true); setForm(EMPTY)
    setTestParams({}); setTestResults(null); setTestError(null)
    setShowAi(false); setShowTables(false)
  }

  const startLookupTour = () => {
    if (!featureFlags.ENABLE_TOUR) return
    driverRef.current?.destroy()

    const dObj = driver({
      showProgress: true, animate: true, overlayOpacity: 0.45,
// @ts-ignore -- driver.js Config type lacks allowHTML
      smoothScroll: true, allowClose: true, allowHTML: true,
      stagePadding: 8, stageRadius: 10,
      popoverClass: 'gfp-tour-popover',
      progressText: 'Step {{current}} of {{total}}',
      nextBtnText: 'Next →', prevBtnText: '← Back', doneBtnText: '✓ Done',
      steps: [
        {
          element: '#lu-sidebar',
          popover: {
            title: '🔍 Lookup Designer',
            description: 'Lookups are <strong>dynamic dropdown sources</strong>. Instead of hard-coding options, a lookup runs a SQL query at form-load time — returning only relevant records filtered by the current form context (e.g. offices filtered by the selected department).',
            side: 'right', align: 'start',
          },
        },
        {
          element: '#lu-list',
          popover: {
            title: '📋 Lookup List',
            description: 'All defined lookups appear here. Each entry shows its display name and code. The <strong>number badge</strong> (e.g. "2p") indicates how many parameters the lookup accepts. Click any row to open and edit it.',
            side: 'right', align: 'start',
          },
        },
        {
          element: '#lu-add-btn',
          popover: {
            title: '➕ Create a New Lookup',
            description: 'Click <strong>Next</strong> to open the new lookup form and see how a lookup is configured.',
            side: 'right', align: 'start',
            onNextClick: () => {
              handleNew()
              setTimeout(() => dObj.moveNext(), 280)
            },
          },
        },
        {
          element: '#lu-editor-header',
          popover: {
            title: '✏️ New Lookup Editor',
            description: 'The editor opens here when you create or select a lookup. The title shows the lookup\'s display name. Key actions are in the top-right — let\'s walk through them.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#lu-editor-actions',
          popover: {
            title: '🛠️ Editor Actions',
            description: '<strong>Tables</strong> — opens a database schema panel so you can browse tables and columns while writing SQL. <strong>Ask AI</strong> — generates or debugs your SQL with AI assistance. <strong>Save</strong> — persists the lookup to the database.',
            side: 'bottom', align: 'end',
          },
        },
        {
          element: '#lu-meta-card',
          popover: {
            title: '📋 Lookup Details',
            description: 'Set the core properties of this lookup. <strong>Lookup Code</strong> is the identifier used in Form Builder (e.g. <code>active_offices</code>). <strong>Display Name</strong> is what admins see when selecting it. The toggle enables or disables the lookup globally.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#lu-code-name',
          popover: {
            title: '🔑 Code & Display Name',
            description: '<strong>Lookup Code</strong> must be unique, snake_case — this is what you type into a form field\'s "Lookup Source" setting. <strong>Display Name</strong> is the human-readable label shown in the Form Builder dropdown.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#lu-active-toggle',
          popover: {
            title: '🔘 Active / Inactive',
            description: 'When <strong>Active</strong>, this lookup appears in Form Builder as an available option for dropdown fields. Set it <strong>Inactive</strong> to hide it without deleting it — useful while developing a new lookup.',
            side: 'top', align: 'start',
          },
        },
        {
          element: '#lu-sql-editor',
          popover: {
            title: '💾 SQL Template',
            description: 'Write a <code>SELECT</code> that returns at minimum <strong><code>id</code></strong> and <strong><code>display</code></strong> columns. Use <code>:param_name</code> for parameters passed from the form context. Use <code>:q</code> for the user\'s search text. The platform detects parameters automatically from your SQL.',
            side: 'top', align: 'start',
          },
        },
        {
          popover: {
            title: '🧪 Test Runner',
            description: 'After saving, a <strong>Test Run</strong> section appears below the SQL editor. Enter sample parameter values and click <strong>Run</strong> to see exactly what the lookup returns — confirming your SQL is correct before using it in a live form.',
          },
        },
        {
          element: '#lu-search',
          popover: {
            title: '🔍 Search Lookups',
            description: 'Use the search box to quickly find a lookup by name or code. As your library grows, this helps you locate and edit the right lookup without scrolling.',
            side: 'right', align: 'start',
          },
        },
      ],
    })

    driverRef.current = dObj
    dObj.drive()
  }

  const detectedParams = [...new Set((form.sql_template.match(/:([a-zA-Z_]\w*)/g) || []).map(p => p.slice(1)))]
    .filter(p => p !== 'q').sort()

  const saveMutation = useMutation({
    mutationFn: (data: any) => isNew
      ? client.post('/lookup-admin/lookups', data).then(r => r.data)
      : client.put(`/lookup-admin/lookups/${selected}`, data).then(r => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin-lookups'] })
      if (isNew && res.id) { setSelected(res.id); setIsNew(false) }
      toast.success(isNew ? 'Lookup created' : 'Lookup updated')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  const deleteMutation = useMutation({
    mutationFn: () => client.delete(`/lookup-admin/lookups/${selected}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-lookups'] })
      setSelected(null); setIsNew(false); setForm(EMPTY)
      toast.success('Lookup deleted')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Delete failed'),
  })

  const handleTest = async () => {
    if (!selected) return
    setTesting(true); setTestResults(null); setTestError(null)
    try {
      const res = await client.post(`/lookup-admin/lookups/${selected}/test`, testParams)
      setTestResults(res.data)
    } catch (e) {
      setTestError(e.response?.data?.detail || 'Query failed')
    } finally {
      setTesting(false)
    }
  }

  const filtered = lookups.filter(l =>
    l.display_name.toLowerCase().includes(search.toLowerCase()) ||
    l.lookup_code.toLowerCase().includes(search.toLowerCase())
  )

  const rightPanel = showAi ? 'ai' : showTables ? 'tables' : null

  return (
    <div className="flex h-full min-h-0 bg-slate-50">

      {/* ── Left sidebar: lookup list ──────────────────────────────────────── */}
      <aside id="lu-sidebar" className="w-64 flex-shrink-0 border-r border-slate-200 flex flex-col bg-white shadow-sm">
        <div id="lu-sidebar-header" className="px-4 py-4 border-b border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-100 flex items-center justify-center">
                <Database className="h-3.5 w-3.5 text-indigo-600" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-800">Lookups</h2>
                <p className="text-[10px] text-slate-400">{lookups.length} defined</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {featureFlags.ENABLE_TOUR && (
                <button
                  onClick={startLookupTour}
                  title="Take a guided tour"
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border border-indigo-200 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  Tour
                </button>
              )}
              <button id="lu-add-btn" onClick={handleNew}
                className="w-7 h-7 rounded-lg bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center text-white transition-colors shadow-sm">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div id="lu-search" className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-400 bg-slate-50"
              placeholder="Search lookups…" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        <nav id="lu-list" className="flex-1 overflow-y-auto py-1.5 px-2">
          {isLoading ? (
            <div className="px-3 py-4 text-xs text-slate-400 flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <Database className="h-8 w-8 text-slate-200 mx-auto mb-2" />
              <p className="text-xs text-slate-400">No lookups yet</p>
            </div>
          ) : filtered.map(l => (
            <button key={l.id} onClick={() => handleSelect(l)}
              className={`w-full text-left px-3 py-2.5 rounded-lg mb-0.5 transition-all flex items-center justify-between group ${
                selected === l.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}>
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-semibold truncate ${selected === l.id ? 'text-white' : 'text-slate-700'}`}>
                  {l.display_name}
                </p>
                <p className={`text-[10px] font-mono truncate mt-0.5 ${selected === l.id ? 'text-indigo-200' : 'text-slate-400'}`}>
                  {l.lookup_code}
                </p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0 ml-2">
                {!l.is_active && (
                  <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium ${selected === l.id ? 'bg-indigo-500 text-indigo-200' : 'bg-slate-100 text-slate-400'}`}>off</span>
                )}
                {(l.detected_params || []).filter(p => p !== 'q').length > 0 && (
                  <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selected === l.id ? 'bg-indigo-500 text-indigo-100' : 'bg-indigo-100 text-indigo-600'}`}>
                    {(l.detected_params || []).filter(p => p !== 'q').length}p
                  </span>
                )}
                <ChevronRight className={`h-3 w-3 ${selected === l.id ? 'text-indigo-300' : 'text-slate-300 group-hover:text-slate-500'}`} />
              </div>
            </button>
          ))}
        </nav>
      </aside>

      {/* ── Main editor area ───────────────────────────────────────────────── */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          {!selected && !isNew ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="w-16 h-16 rounded-2xl bg-indigo-50 flex items-center justify-center mx-auto mb-4">
                  <Database className="h-8 w-8 text-indigo-300" />
                </div>
                <h3 className="text-sm font-semibold text-slate-600 mb-1">No lookup selected</h3>
                <p className="text-xs text-slate-400 mb-4">Select one from the list or create a new one</p>
                <button onClick={handleNew}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm px-4 py-2 rounded-lg font-medium shadow-sm transition-colors">
                  <Plus className="h-4 w-4" /> New Lookup
                </button>
              </div>
            </div>
          ) : (
            <div className="p-6 space-y-5 max-w-3xl">

              {/* ── Header ────────────────────────────────────────────── */}
              <div id="lu-editor-header" className="flex items-center justify-between">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">
                    {isNew ? 'New Lookup' : form.display_name}
                  </h1>
                  {!isNew && (
                    <p className="text-xs font-mono text-slate-400 mt-0.5">{form.lookup_code}</p>
                  )}
                </div>
                <div id="lu-editor-actions" className="flex items-center gap-2">
                  <button
                    onClick={() => { setShowTables(v => !v); setShowAi(false) }}
                    className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                      showTables
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}>
                    <Layers className="h-3.5 w-3.5" />
                    Tables
                    {schema.length > 0 && (
                      <span className={`text-[10px] px-1 rounded-full ${showTables ? 'bg-slate-600 text-slate-300' : 'bg-slate-100 text-slate-500'}`}>
                        {schema.length}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => { setShowAi(v => !v); setShowTables(false) }}
                    className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold transition-all shadow-sm ${
                      showAi
                        ? 'bg-violet-700 text-white'
                        : 'bg-violet-600 hover:bg-violet-700 text-white'
                    }`}>
                    <Bot className="h-3.5 w-3.5" /> Ask AI
                  </button>
                  {!isNew && (
                    <button
                      onClick={() => { if (window.confirm('Delete this lookup?')) deleteMutation.mutate() }}
                      disabled={deleteMutation.isPending}
                      className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold border border-red-200 text-red-600 hover:bg-red-50 bg-white transition-colors">
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  )}
                  <button
                    onClick={() => saveMutation.mutate(form)}
                    disabled={saveMutation.isPending}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors">
                    {saveMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Save
                  </button>
                </div>
              </div>

              {/* ── Meta card ─────────────────────────────────────────── */}
              <div id="lu-meta-card" className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div id="lu-code-name" className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 mb-1.5 block">Lookup Code *</label>
                    <input className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                      value={form.lookup_code}
                      onChange={e => set('lookup_code', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                      placeholder="active_offices" />
                    <p className="text-[10px] text-slate-400 mt-1">Used in Form Builder to reference this lookup</p>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 mb-1.5 block">Display Name *</label>
                    <input className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                      value={form.display_name}
                      onChange={e => set('display_name', e.target.value)}
                      placeholder="Active Offices by Department" />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 mb-1.5 block">Description</label>
                  <input className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                    value={form.description}
                    onChange={e => set('description', e.target.value)}
                    placeholder="What this lookup returns and when to use it…" />
                </div>
                <label id="lu-active-toggle" className="flex items-center gap-2.5 cursor-pointer group">
                  <div className={`w-9 h-5 rounded-full transition-colors ${form.is_active ? 'bg-indigo-500' : 'bg-slate-200'}`}
                    onClick={() => set('is_active', !form.is_active)}>
                    <div className={`w-4 h-4 bg-white rounded-full shadow-sm mt-0.5 transition-transform duration-200 ${form.is_active ? 'translate-x-4' : 'translate-x-0.5'}`} />
                  </div>
                  <span className="text-sm text-slate-600 group-hover:text-slate-800 transition-colors">
                    {form.is_active ? 'Active — available in Form Builder' : 'Inactive — hidden from Form Builder'}
                  </span>
                </label>
              </div>

              {/* ── SQL Editor ────────────────────────────────────────── */}
              <div id="lu-sql-editor" className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-[#1a1a2e] border-b border-slate-700">
                  <span className="text-xs font-mono text-slate-300 flex items-center gap-1.5">
                    <Code2 className="h-3.5 w-3.5 text-indigo-400" />
                    SQL Template
                  </span>
                  <div className="flex items-center gap-3 text-[10px] text-slate-500">
                    <span>Returns <code className="text-green-400 font-mono">id</code> + <code className="text-green-400 font-mono">display</code></span>
                    <span>Use <code className="text-yellow-400 font-mono">:q</code> for search</span>
                  </div>
                </div>
                <textarea
                  className="w-full bg-[#12121f] text-green-300 font-mono text-xs px-4 py-4 focus:outline-none resize-none block leading-relaxed"
                  rows={13}
                  spellCheck={false}
                  value={form.sql_template}
                  onChange={e => set('sql_template', e.target.value)}
                  placeholder={SQL_HINT}
                />
              </div>

              {/* ── Detected params ───────────────────────────────────── */}
              {detectedParams.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                  <p className="text-xs font-semibold text-slate-600 mb-3 flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-indigo-400" />
                    Detected Parameters
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {detectedParams.map(p => (
                      <span key={p}
                        className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-full text-xs font-mono font-medium">
                        :{p}
                      </span>
                    ))}
                    <span className="inline-flex items-center gap-1 bg-slate-50 text-slate-400 border border-slate-200 px-2.5 py-1 rounded-full text-xs font-mono">
                      :q <span className="font-sans font-normal ml-0.5 text-[10px]">auto · search text</span>
                    </span>
                  </div>
                </div>
              )}

              {/* ── Test runner ───────────────────────────────────────── */}
              {!isNew && (
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                      <Play className="h-4 w-4 text-indigo-500" /> Test Run
                    </p>
                    <button
                      onClick={handleTest}
                      disabled={testing}
                      className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors disabled:opacity-50">
                      {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      Run
                    </button>
                  </div>

                  {detectedParams.length > 0 && (
                    <div className="grid grid-cols-2 gap-3">
                      {detectedParams.map(p => (
                        <div key={p}>
                          <label className="text-[10px] font-mono text-slate-500 mb-1 block font-semibold">:{p}</label>
                          <input
                            className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-400 bg-slate-50"
                            value={testParams[p] ?? ''}
                            onChange={e => setTestParams(prev => ({ ...prev, [p]: e.target.value || null }))}
                            placeholder="null (optional)" />
                        </div>
                      ))}
                    </div>
                  )}

                  {testError && (
                    <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg p-3">
                      <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                      <p className="text-xs text-red-700 font-mono">{testError}</p>
                    </div>
                  )}

                  {testResults !== null && !testError && (
                    <div>
                      <p className="text-xs text-slate-500 mb-2 flex items-center gap-1.5">
                        <CheckCircle className="h-3.5 w-3.5 text-green-500" />
                        <span className="font-semibold text-green-700">{testResults.length}</span>
                        row{testResults.length !== 1 ? 's' : ''} returned
                      </p>
                      {testResults.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                          <table className="min-w-full text-xs">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200">
                                {Object.keys(testResults[0]).map(k => (
                                  <th key={k} className="px-3 py-2 text-left font-semibold text-slate-500 font-mono text-[11px]">{k}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {testResults.slice(0, 20).map((row, i) => (
                                <tr key={i} className="hover:bg-slate-50 transition-colors">
                                  {Object.values(row).map((v, j) => (
                                    <td key={j} className="px-3 py-2 text-slate-700">
                                      {v === null ? <span className="text-slate-300 italic text-[10px]">null</span> : String(v)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {testResults.length > 20 && (
                            <p className="px-3 py-2 text-xs text-slate-400 border-t border-slate-100 bg-slate-50">
                              Showing first 20 of {testResults.length} rows
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

            </div>
          )}
        </div>

        {/* ── Right panels ──────────────────────────────────────────────── */}
        {rightPanel === 'tables' && (
          <SchemaPanel
            schema={schema}
            schemaLoading={schemaLoading}
            onClose={() => setShowTables(false)}
          />
        )}
        {rightPanel === 'ai' && (selected || isNew) && (
          <LookupAiPanel
            currentSql={form.sql_template}
            onInsert={sql => { set('sql_template', sql); setShowAi(false) }}
            onClose={() => setShowAi(false)}
          />
        )}
      </div>
    </div>
  )
}
