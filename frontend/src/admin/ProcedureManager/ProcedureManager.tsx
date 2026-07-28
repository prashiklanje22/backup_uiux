import React, { useState, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Plus, Trash2, Save, Play, Code2, Bot, Search, Loader2,
  ChevronRight, Zap, AlertCircle, CheckCircle2, X, Terminal, HelpCircle,
} from 'lucide-react'
import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import client from '../../core/api/client'
import ProcedureAiPanel from './ProcedureAiPanel'
import featureFlags from '../../config/featureFlags'

const api = {
  list:   ()         => client.get('/admin/procedures').then(r => r.data),
  create: (d)        => client.post('/admin/procedures', d).then(r => r.data),
  update: (id, d)    => client.put(`/admin/procedures/${id}`, d).then(r => r.data),
  delete: (id)       => client.delete(`/admin/procedures/${id}`),
  deploy: (id)       => client.post(`/admin/procedures/${id}/deploy`).then(r => r.data),
  params: (id)       => client.get(`/admin/procedures/${id}/params`).then(r => r.data),
  run:    (id, vals) => client.post(`/admin/procedures/${id}/run`, { params: vals }).then(r => r.data),
}

const BLANK = { name: '', display_name: '', description: '', sql: '', is_active: true }

const SQL_PLACEHOLDER = `CREATE OR REPLACE PROCEDURE procedure_name(
    p_source_id   INT,
    p_quantity    INT,
    p_dept_id     INT
)
LANGUAGE plpgsql AS $$
BEGIN
    FOR i IN 1..p_quantity LOOP
        INSERT INTO form_inventory (department_id, ...)
        VALUES (p_dept_id, ...);
    END LOOP;
END;
$$`

function RunPanel({ procedureId, onClose }) {
  const [paramVals, setParamVals] = useState<any>({})
  const [running, setRunning]     = useState(false)
  const [result, setResult]       = useState<any>(null)

  const { data: params = [], isLoading } = useQuery({
    queryKey: ['proc-params', procedureId],
    queryFn: () => api.params(procedureId),
    enabled: !!procedureId,
  })

  const handleRun = async () => {
    setRunning(true)
    setResult(null)
    try {
      const res = await api.run(procedureId, paramVals)
      setResult({ ok: true, text: res.message })
      toast.success(res.message)
    } catch (e) {
      const msg = e.response?.data?.detail || 'Run failed'
      setResult({ ok: false, text: msg })
      toast.error(msg)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-50 flex items-center justify-center">
            <Terminal className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">Run Procedure</p>
            <p className="text-[10px] text-slate-400">Execute CALL with test values</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleRun} disabled={running}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-50 shadow-sm">
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {running ? 'Running…' : 'Run'}
          </button>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Params */}
      <div className="p-5 space-y-4">
        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading parameters…
          </div>
        ) : params.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-2">
            No parameters detected — procedure will be called with no arguments
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {params.map(p => (
              <div key={p.name}>
                <label className="text-[11px] font-semibold text-slate-500 mb-1.5 flex items-center gap-1.5 block">
                  <code className="font-mono text-indigo-600">{p.name}</code>
                  <span className="text-slate-300 font-normal text-[9px] uppercase">{p.type}</span>
                </label>
                <input
                  value={paramVals[p.name] ?? ''}
                  onChange={e => setParamVals(prev => ({ ...prev, [p.name]: e.target.value || null }))}
                  placeholder="null"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400 bg-slate-50 placeholder-slate-300"
                />
              </div>
            ))}
          </div>
        )}

        {result && (
          <div className={`flex items-start gap-2.5 px-4 py-3 rounded-xl text-xs ${
            result.ok
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-red-50 border border-red-200 text-red-800'
          }`}>
            {result.ok
              ? <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-500 mt-0.5" />
              : <AlertCircle className="h-4 w-4 flex-shrink-0 text-red-400 mt-0.5" />}
            <p className="font-mono leading-relaxed">{result.text}</p>
          </div>
        )}

        <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-[11px] text-slate-500 leading-relaxed">
          <span className="font-semibold text-slate-700">Note:</span> Run executes the actual CALL and commits to the database.
          Use for testing only — data changes are permanent.
        </div>
      </div>
    </div>
  )
}

export default function ProcedureManager() {
  const qc = useQueryClient()
  const [selected, setSelected] = useState<any>(null)
  const [isNew, setIsNew]       = useState(false)
  const [form, setForm]         = useState(BLANK)
  const [search, setSearch]     = useState('')
  const [showAi, setShowAi]     = useState(false)
  const [showRun, setShowRun]   = useState(false)
  const driverRef = useRef<any>(null)

  const { data: procedures = [], isLoading } = useQuery({
    queryKey: ['procedures'],
    queryFn: api.list,
  })

  const mutSave = useMutation({
    mutationFn: () => selected ? api.update(selected.id, form) : api.create(form),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['procedures'] })
      setSelected(saved)
      setIsNew(false)
      toast.success(selected ? 'Procedure updated' : 'Procedure created')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  const mutDelete = useMutation({
    mutationFn: (id: any) => api.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['procedures'] })
      setSelected(null)
      setForm(BLANK)
      setShowRun(false)
      toast.success('Procedure deleted')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Delete failed'),
  })

  const mutDeploy = useMutation({
    mutationFn: () => api.deploy(selected.id),
    onSuccess: (res) => toast.success(res.message || 'Deployed successfully'),
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Deploy failed'),
  })

  const handleSelect = (p) => {
    setSelected(p)
    setIsNew(false)
    setForm({ name: p.name, display_name: p.display_name, description: p.description || '', sql: p.sql, is_active: p.is_active })
    setShowAi(false)
    setShowRun(false)
  }

  const handleNew = () => {
    setSelected(null)
    setIsNew(true)
    setForm(BLANK)
    setShowAi(false)
    setShowRun(false)
  }

  const startProcTour = () => {
    if (!featureFlags.ENABLE_TOUR) return
    driverRef.current?.destroy()

    const dObj = driver({
      showProgress: true, animate: true, overlayOpacity: 0.45,
      // @ts-ignore allowHTML is a valid driver.js runtime option missing from its Config type
      smoothScroll: true, allowClose: true, allowHTML: true,
      stagePadding: 8, stageRadius: 10,
      popoverClass: 'gfp-tour-popover',
      progressText: 'Step {{current}} of {{total}}',
      nextBtnText: 'Next →', prevBtnText: '← Back', doneBtnText: '✓ Done',
      steps: [
        {
          element: '#proc-sidebar',
          popover: {
            title: '⚙️ Procedure Manager',
            description: 'Procedures are <strong>stored PL/pgSQL routines</strong> that run complex multi-step logic in the database — like allocating budget rows, generating inventory entries, or updating multiple tables in a single transaction. They are called from <strong>Form Rules</strong> after form events.',
            side: 'right', align: 'start',
          },
        },
        {
          element: '#proc-list',
          popover: {
            title: '📋 Procedure List',
            description: 'Each entry is one stored procedure. Click any row to open it in the editor. The code below the name is the SQL identifier used in <code>CALL</code> statements.',
            side: 'right', align: 'start',
          },
        },
        {
          element: '#proc-add-btn',
          popover: {
            title: '➕ Create a New Procedure',
            description: 'Click <strong>Next</strong> to open the new procedure form and see how it is configured.',
            side: 'right', align: 'start',
            onNextClick: () => {
              handleNew()
              setTimeout(() => dObj.moveNext(), 280)
            },
          },
        },
        {
          element: '#proc-editor-header',
          popover: {
            title: '✏️ New Procedure Editor',
            description: 'The editor opens when you create or select a procedure. The toolbar has four actions — let\'s go through them.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#proc-editor-actions',
          popover: {
            title: '🛠️ Toolbar Actions',
            description: '<strong>Ask AI</strong> — describe what you need in plain English and the AI writes the PL/pgSQL body. <strong>Run</strong> — executes the saved procedure with test parameter values. <strong>Deploy</strong> — runs <code>CREATE OR REPLACE PROCEDURE</code> in the live database. <strong>Save</strong> — saves changes without deploying.',
            side: 'bottom', align: 'end',
          },
        },
        {
          element: '#proc-metadata',
          popover: {
            title: '📝 Procedure Details',
            description: '<strong>Procedure Name</strong> is the identifier used in <code>CALL</code> statements — must be unique. <strong>Display Name</strong> is the human-readable label shown in Form Rules. <strong>Description</strong> explains what this procedure does. The toggle marks it active or inactive.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#proc-sql-editor',
          popover: {
            title: '💾 SQL Body',
            description: 'Write the full <code>CREATE OR REPLACE PROCEDURE</code> statement here. Use <code>LANGUAGE plpgsql</code> with a <code>BEGIN … END</code> block. Parameters defined in the signature (e.g. <code>p_record_id INT</code>) will be detected automatically after Deploy.',
            side: 'top', align: 'start',
          },
        },
        {
          element: '#proc-deploy-info',
          popover: {
            title: '🚀 Save → Deploy → Call',
            description: '<strong>1. Save</strong> — stores the SQL in GFP. <strong>2. Deploy</strong> — runs the SQL in PostgreSQL, making the procedure callable. <strong>3. Go to Form Rules</strong> — attach it to a form event so it runs automatically when users save or submit a form.',
            side: 'top', align: 'start',
          },
        },
      ],
    })

    driverRef.current = dObj
    dObj.drive()
  }

  const filtered = procedures.filter(p =>
    p.display_name.toLowerCase().includes(search.toLowerCase()) ||
    p.name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="flex h-full min-h-0 bg-slate-50">

      {/* ── Sidebar ───────────────────────────────────────────────────────── */}
      <aside id="proc-sidebar" className="w-64 flex-shrink-0 border-r border-slate-200 flex flex-col bg-white shadow-sm">
        <div className="px-4 py-4 border-b border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-100 flex items-center justify-center">
                <Code2 className="h-3.5 w-3.5 text-indigo-600" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-800">Procedures</h2>
                <p className="text-[10px] text-slate-400">{procedures.length} defined</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {featureFlags.ENABLE_TOUR && (
                <button
                  onClick={startProcTour}
                  title="Take a guided tour"
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border border-indigo-200 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  Tour
                </button>
              )}
              <button id="proc-add-btn" onClick={handleNew}
                className="w-7 h-7 rounded-lg bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center text-white transition-colors shadow-sm">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div id="proc-search" className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-400 bg-slate-50"
              placeholder="Search procedures…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        <nav id="proc-list" className="flex-1 overflow-y-auto py-1.5 px-2">
          {isLoading ? (
            <div className="px-3 py-4 text-xs text-slate-400 flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <Code2 className="h-8 w-8 text-slate-200 mx-auto mb-2" />
              <p className="text-xs text-slate-400">
                {search ? 'No match' : 'No procedures yet'}
              </p>
            </div>
          ) : filtered.map(p => (
            <button key={p.id} onClick={() => handleSelect(p)}
              className={`w-full text-left px-3 py-2.5 rounded-lg mb-0.5 transition-all flex items-center justify-between group ${
                selected?.id === p.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}>
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-semibold truncate ${selected?.id === p.id ? 'text-white' : 'text-slate-700'}`}>
                  {p.display_name}
                </p>
                <p className={`text-[10px] font-mono truncate mt-0.5 ${selected?.id === p.id ? 'text-indigo-200' : 'text-slate-400'}`}>
                  {p.name}
                </p>
              </div>
              <ChevronRight className={`h-3 w-3 flex-shrink-0 ml-2 ${selected?.id === p.id ? 'text-indigo-300' : 'text-slate-300 group-hover:text-slate-500'}`} />
            </button>
          ))}
        </nav>
      </aside>

      {/* ── Editor ────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          {!selected && !isNew ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="w-16 h-16 rounded-2xl bg-indigo-50 flex items-center justify-center mx-auto mb-4">
                  <Code2 className="h-8 w-8 text-indigo-300" />
                </div>
                <h3 className="text-sm font-semibold text-slate-600 mb-1">No procedure selected</h3>
                <p className="text-xs text-slate-400 mb-4">Select one from the list or create a new one</p>
                <button onClick={handleNew}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm px-4 py-2 rounded-lg font-medium shadow-sm transition-colors">
                  <Plus className="h-4 w-4" /> New Procedure
                </button>
              </div>
            </div>
          ) : (
            <div className="p-6 space-y-5 max-w-3xl">

              {/* ── Page header ─────────────────────────────────────────── */}
              <div id="proc-editor-header" className="flex items-start justify-between">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">
                    {selected ? selected.display_name : 'New Procedure'}
                  </h1>
                  {selected && (
                    <p className="text-xs font-mono text-slate-400 mt-0.5">CALL {selected.name}(…)</p>
                  )}
                </div>
                <div id="proc-editor-actions" className="flex items-center gap-2 flex-wrap justify-end">
                  <button
                    onClick={() => { setShowAi(v => !v); setShowRun(false) }}
                    className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold transition-all shadow-sm ${
                      showAi ? 'bg-violet-700 text-white' : 'bg-violet-600 hover:bg-violet-700 text-white'
                    }`}>
                    <Bot className="h-3.5 w-3.5" /> Ask AI
                  </button>
                  {selected && (
                    <>
                      <button
                        onClick={() => { setShowRun(v => !v); setShowAi(false) }}
                        className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                          showRun
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                        }`}>
                        <Terminal className="h-3.5 w-3.5" /> Run
                      </button>
                      <button
                        onClick={() => mutDeploy.mutate()}
                        disabled={mutDeploy.isPending}
                        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold bg-amber-500 hover:bg-amber-600 text-white transition-colors disabled:opacity-50 shadow-sm">
                        {mutDeploy.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                        Deploy
                      </button>
                      <button
                        onClick={() => { if (window.confirm('Delete this procedure?')) mutDelete.mutate(selected.id) }}
                        disabled={mutDelete.isPending}
                        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold border border-red-200 text-red-600 hover:bg-red-50 bg-white transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => mutSave.mutate()}
                    disabled={mutSave.isPending}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors disabled:opacity-50">
                    {mutSave.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Save
                  </button>
                </div>
              </div>

              {/* ── Run panel ───────────────────────────────────────────── */}
              {showRun && selected && (
                <RunPanel procedureId={selected.id} onClose={() => setShowRun(false)} />
              )}

              {/* ── Metadata card ────────────────────────────────────────── */}
              <div id="proc-metadata" className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">Details</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 mb-1.5 block">
                      Procedure Name <span className="text-slate-400 font-normal">(used in CALL)</span>
                    </label>
                    <input
                      value={form.name}
                      onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. insert_inventory_rows"
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 mb-1.5 block">Display Name</label>
                    <input
                      value={form.display_name}
                      onChange={e => setForm(f => ({ ...f, display_name: e.target.value }))}
                      placeholder="e.g. Insert Inventory Rows"
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 mb-1.5 block">Description</label>
                  <input
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    placeholder="What does this procedure do?"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                  />
                </div>
                <label className="flex items-center gap-2.5 cursor-pointer group">
                  <div className={`w-9 h-5 rounded-full transition-colors ${form.is_active ? 'bg-indigo-500' : 'bg-slate-200'}`}
                    onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}>
                    <div className={`w-4 h-4 bg-white rounded-full shadow-sm mt-0.5 transition-transform duration-200 ${form.is_active ? 'translate-x-4' : 'translate-x-0.5'}`} />
                  </div>
                  <span className="text-sm text-slate-600 group-hover:text-slate-800 transition-colors">
                    {form.is_active ? 'Active' : 'Inactive'}
                  </span>
                </label>
              </div>

              {/* ── SQL Editor ───────────────────────────────────────────── */}
              <div id="proc-sql-editor" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-[#1a1a2e] border-b border-slate-700">
                  <span className="text-xs font-mono text-slate-300 flex items-center gap-1.5">
                    <Code2 className="h-3.5 w-3.5 text-indigo-400" />
                    SQL — CREATE OR REPLACE PROCEDURE / FUNCTION
                  </span>
                  <span className="text-[10px] text-slate-500">PL/pgSQL · LANGUAGE plpgsql</span>
                </div>
                <textarea
                  value={form.sql}
                  onChange={e => setForm(f => ({ ...f, sql: e.target.value }))}
                  rows={20}
                  spellCheck={false}
                  placeholder={SQL_PLACEHOLDER}
                  className="w-full bg-[#12121f] text-green-300 font-mono text-xs px-4 py-4 focus:outline-none resize-none block leading-relaxed"
                />
              </div>

              {/* ── Deploy info card ─────────────────────────────────────── */}
              <div id="proc-deploy-info" className="rounded-2xl bg-amber-50 border border-amber-200 px-5 py-4">
                <div className="flex items-start gap-3">
                  <Zap className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-800 space-y-1 leading-relaxed">
                    <p><strong>Workflow:</strong> Save first, then <strong>Deploy</strong> to run the CREATE OR REPLACE SQL in the database.</p>
                    <p>After deploying, call it from <strong>Form Rules</strong> using <code className="font-mono bg-amber-100 px-1 rounded">CALL {form.name || 'procedure_name'}(:param1, :param2)</code></p>
                  </div>
                </div>
              </div>

            </div>
          )}
        </div>

        {/* ── AI Panel ──────────────────────────────────────────────────────── */}
        {showAi && (
          <ProcedureAiPanel
            currentSql={form.sql}
            onInsert={(sql) => { setForm(f => ({ ...f, sql })); setShowAi(false) }}
            onClose={() => setShowAi(false)}
          />
        )}
      </div>
    </div>
  )
}
