import React, { useState, useMemo, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { dbDesignerApi } from '../../core/api/dbDesignerApi'
import {
  Plus, Search, X, ChevronLeft, Loader2, Copy, Check,
  PenSquare, Play, Trash2, Zap, Code2, FunctionSquare,
} from 'lucide-react'
import { toast } from 'sonner'

// ─── Constants ────────────────────────────────────────────────────────────────

const TIMINGS = ['BEFORE', 'AFTER'] as const
const EVENTS  = ['INSERT', 'UPDATE', 'DELETE'] as const
const LEVELS  = ['ROW', 'STATEMENT'] as const

const INLINE_TEMPLATE = `-- Example: audit each row change
INSERT INTO audit_log (table_name, action, changed_at)
VALUES (TG_TABLE_NAME, TG_OP, now());
RETURN NEW;`

// ─── DDL builder (client-side preview only; server does the real thing) ──────

function buildDdl(cfg: any) {
  const {
    triggerName, tableName, timing, events, level, whenCondition,
    functionMode, functionName, functionBody,
  } = cfg
  if (!triggerName || !tableName || !events.length) return '-- Fill in trigger name, table, and at least one event'

  const fnName = functionName || `fn_${triggerName}`
  let out = ''
  if (functionMode === 'inline') {
    const body = (functionBody || '').trim() || '-- your PL/pgSQL here'
    const wrapped = body.toUpperCase().startsWith('BEGIN')
      ? body
      : `BEGIN\n  ${body.replace(/;$/, '').split('\n').join('\n  ')};\nEND;`
    out += `CREATE OR REPLACE FUNCTION "${fnName}"() RETURNS trigger AS $trg$\n${wrapped}\n$trg$ LANGUAGE plpgsql;\n\n`
  }
  const whenClause = whenCondition?.trim() ? `\nWHEN (${whenCondition.trim()})` : ''
  out += `DROP TRIGGER IF EXISTS "${triggerName}" ON "${tableName}";\n`
  out += `CREATE TRIGGER "${triggerName}"\n${timing} ${events.join(' OR ')} ON "${tableName}"\n`
  out += `FOR EACH ${level}${whenClause}\nEXECUTE FUNCTION "${fnName}"();`
  return out
}

// ─── Trigger editor ───────────────────────────────────────────────────────────

function TriggerEditor({ initial, availableTables, triggerFns, onSave, onBack, isSaving }: any) {
  const isEdit = !!initial?.trigger_name

  const [sqlMode,       setSqlMode]       = useState<'builder' | 'raw'>('builder')
  const [triggerName,   setTriggerName]   = useState(initial?.trigger_name || '')
  const [tableName,     setTableName]     = useState(initial?.table_name   || availableTables[0]?.table_name || '')
  const [timing,        setTiming]        = useState(initial?.timing       || 'AFTER')
  const [events,        setEvents]        = useState<string[]>(initial?.events || ['INSERT'])
  const [level,         setLevel]         = useState(initial?.level         || 'ROW')
  const [whenCondition, setWhenCondition] = useState('')
  const [functionMode,  setFunctionMode]  = useState<'inline' | 'existing'>(
    initial?.function_body ? 'inline' : (initial ? 'existing' : 'inline'),
  )
  const [functionName,  setFunctionName]  = useState(initial?.function_name || '')
  const [functionBody,  setFunctionBody]  = useState(initial?.function_body || INLINE_TEMPLATE)
  const [rawSql,        setRawSql]        = useState('')
  const [showSql,       setShowSql]       = useState(false)

  // Auto-derive function name when the trigger name changes and user hasn't set one
  useEffect(() => {
    if (functionMode === 'inline' && !isEdit && triggerName) {
      setFunctionName(prev => prev && prev !== `fn_${triggerName.replace(/^new_?/, '')}` ? prev : `fn_${triggerName}`)
    }
  }, [triggerName, functionMode, isEdit])

  const generatedDdl = useMemo(
    () => buildDdl({ triggerName, tableName, timing, events, level, whenCondition, functionMode, functionName, functionBody }),
    [triggerName, tableName, timing, events, level, whenCondition, functionMode, functionName, functionBody],
  )
  const finalSql = sqlMode === 'raw' ? rawSql : generatedDdl

  const toggleEvent = (e: string) => setEvents(prev => prev.includes(e) ? prev.filter(x => x !== e) : [...prev, e])

  const handleSave = () => {
    if (sqlMode === 'raw') {
      if (!rawSql.trim()) { toast.error('Enter raw SQL first'); return }
      onSave({ mode: 'raw', raw_sql: rawSql })
      return
    }
    if (!triggerName.trim())  { toast.error('Trigger name is required'); return }
    if (!tableName)           { toast.error('Pick a table');             return }
    if (!events.length)       { toast.error('Select at least one event');return }
    if (functionMode === 'inline' && !functionBody.trim()) { toast.error('Function body cannot be empty'); return }
    if (functionMode === 'existing' && !functionName)      { toast.error('Pick an existing function');    return }
    const tname = triggerName.trim().startsWith('trg_') ? triggerName.trim() : `trg_${triggerName.trim()}`
    onSave({
      mode:           'builder',
      trigger_name:   tname,
      table_name:     tableName,
      timing,
      events,
      level,
      when_condition: whenCondition.trim() || null,
      function_mode:  functionMode,
      function_name:  functionName || `fn_${tname}`,
      function_body:  functionMode === 'inline' ? functionBody : null,
    })
  }

  return (
    <div className="flex flex-col h-full">
      {/* Sub-header */}
      <div className="flex-shrink-0 px-6 py-3 flex items-center gap-3 border-b border-slate-200 bg-white flex-wrap">
        <button onClick={onBack}
          className="flex items-center gap-1.5 text-[12px] font-medium text-slate-500 hover:text-slate-800 transition-colors">
          <ChevronLeft className="h-4 w-4" /> Triggers
        </button>
        <div className="h-4 w-px bg-slate-200" />
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center" style={{ background: '#fef3c7' }}>
            <Zap className="h-3.5 w-3.5 text-amber-600" />
          </div>
          <span className="text-sm font-bold text-slate-800">{isEdit ? initial.trigger_name : 'New Trigger'}</span>
        </div>
        <div className="flex-1" />

        {/* Mode toggle */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 text-[10px]">
          {[{ id: 'builder', label: 'Builder' }, { id: 'raw', label: 'Raw SQL' }].map(t => (
            <button key={t.id} onClick={() => { setSqlMode(t.id as any); if (t.id === 'raw') setRawSql(generatedDdl) }}
              className="px-3 py-1 rounded-md font-semibold transition-all"
              style={sqlMode === t.id ? { background: '#fff', color: '#1e293b', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' } : { color: '#64748b' }}>
              {t.label}
            </button>
          ))}
        </div>

        <button onClick={() => setShowSql(v => !v)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all"
          style={showSql
            ? { background: '#1e293b', color: '#fbbf24' }
            : { background: '#f1f5f9', color: '#64748b' }}>
          <Play className="h-3 w-3" /> DDL
        </button>

        <button onClick={handleSave} disabled={isSaving}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[12px] font-bold text-white transition-all disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg,#d97706,#b45309)', boxShadow: '0 2px 8px rgba(180,83,9,0.3)' }}>
          {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {isEdit ? 'Update Trigger' : 'Create Trigger'}
        </button>
      </div>

      {/* Content */}
      <div className="flex flex-col flex-1 min-h-0">
        {sqlMode === 'raw' ? (
          <div className="flex-1 p-6 space-y-2">
            <p className="text-[11px] text-slate-500">Paste a full <code className="bg-slate-100 px-1 rounded font-mono text-[10px]">CREATE FUNCTION</code> + <code className="bg-slate-100 px-1 rounded font-mono text-[10px]">CREATE TRIGGER</code> script. Executed as-is inside one transaction.</p>
            <textarea
              value={rawSql}
              onChange={e => setRawSql(e.target.value)}
              placeholder={`CREATE OR REPLACE FUNCTION fn_my_trigger() RETURNS trigger AS $$\nBEGIN\n  -- your logic\n  RETURN NEW;\nEND;\n$$ LANGUAGE plpgsql;\n\nCREATE TRIGGER trg_my_trigger AFTER INSERT ON tb_my_table\nFOR EACH ROW EXECUTE FUNCTION fn_my_trigger();`}
              className="w-full h-[80%] px-4 py-3 text-sm font-mono rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 resize-none"
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-4xl mx-auto w-full">

            {/* Identity */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">Trigger Name</label>
                <div className="mt-1 flex items-center gap-1">
                  <span className="text-sm font-mono font-semibold text-slate-400">trg_</span>
                  <input
                    value={triggerName.replace(/^trg_/i, '')}
                    onChange={e => setTriggerName(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                    disabled={isEdit}
                    placeholder="your_trigger_name"
                    className="flex-1 px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">Table</label>
                <select
                  value={tableName}
                  onChange={e => setTableName(e.target.value)}
                  disabled={isEdit}
                  className="mt-1 w-full px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 disabled:bg-slate-50 disabled:text-slate-400 bg-white"
                >
                  {availableTables.map((t: any) => <option key={t.table_name} value={t.table_name}>{t.table_name}</option>)}
                </select>
              </div>
            </section>

            {/* Timing + level */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">Timing</label>
                <div className="mt-1 flex gap-2">
                  {TIMINGS.map(t => (
                    <button key={t} onClick={() => setTiming(t)}
                      className="flex-1 px-3 py-1.5 text-[12px] font-semibold rounded-xl border transition-all"
                      style={timing === t
                        ? { background: '#d97706', color: '#fff', borderColor: '#d97706' }
                        : { background: '#fff', color: '#64748b', borderColor: '#e2e8f0' }}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">Fires For Each</label>
                <div className="mt-1 flex gap-2">
                  {LEVELS.map(l => (
                    <button key={l} onClick={() => setLevel(l)}
                      className="flex-1 px-3 py-1.5 text-[12px] font-semibold rounded-xl border transition-all"
                      style={level === l
                        ? { background: '#d97706', color: '#fff', borderColor: '#d97706' }
                        : { background: '#fff', color: '#64748b', borderColor: '#e2e8f0' }}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Events */}
            <section>
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">Events</label>
              <div className="mt-1 flex gap-2 flex-wrap">
                {EVENTS.map(e => {
                  const on = events.includes(e)
                  return (
                    <button key={e} onClick={() => toggleEvent(e)}
                      className="px-4 py-1.5 text-[12px] font-semibold rounded-xl border transition-all"
                      style={on
                        ? { background: '#d97706', color: '#fff', borderColor: '#d97706' }
                        : { background: '#fff', color: '#64748b', borderColor: '#e2e8f0' }}>
                      {e}
                    </button>
                  )
                })}
              </div>
            </section>

            {/* WHEN clause */}
            <section>
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">
                WHEN Condition <span className="text-slate-400 normal-case tracking-normal font-medium">(optional — SQL expression using NEW/OLD)</span>
              </label>
              <input
                value={whenCondition}
                onChange={e => setWhenCondition(e.target.value)}
                placeholder="e.g. NEW.status IS DISTINCT FROM OLD.status"
                className="mt-1 w-full px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
              />
            </section>

            {/* Function source */}
            <section>
              <div className="flex items-center justify-between mb-2">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                  <FunctionSquare className="h-3.5 w-3.5" /> Trigger Function
                </label>
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 text-[10px]">
                  {[{ id: 'inline', label: 'Write new' }, { id: 'existing', label: 'Reuse existing' }].map(t => (
                    <button key={t.id} onClick={() => setFunctionMode(t.id as any)}
                      className="px-3 py-1 rounded-md font-semibold transition-all"
                      style={functionMode === t.id ? { background: '#fff', color: '#1e293b', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' } : { color: '#64748b' }}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {functionMode === 'inline' ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">Function name:</span>
                    <input
                      value={functionName}
                      onChange={e => setFunctionName(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                      placeholder={`fn_${triggerName || '<trigger>'}`}
                      className="flex-1 px-3 py-1 text-[12px] font-mono rounded-lg border border-slate-200 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <textarea
                    value={functionBody}
                    onChange={e => setFunctionBody(e.target.value)}
                    rows={12}
                    className="w-full px-4 py-3 text-sm font-mono rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 resize-none"
                  />
                  <p className="text-[10px] text-slate-400">
                    PL/pgSQL body. Use <code className="font-mono bg-slate-100 px-1 rounded">NEW</code>, <code className="font-mono bg-slate-100 px-1 rounded">OLD</code>, <code className="font-mono bg-slate-100 px-1 rounded">TG_OP</code>, <code className="font-mono bg-slate-100 px-1 rounded">TG_TABLE_NAME</code>. If you don't include <code className="font-mono bg-slate-100 px-1 rounded">BEGIN/END</code>, the server wraps your snippet for you.
                  </p>
                </div>
              ) : (
                <select
                  value={functionName}
                  onChange={e => setFunctionName(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 bg-white"
                >
                  <option value="">— Pick an existing trigger function —</option>
                  {triggerFns.map((f: any) => (
                    <option key={f.function_name} value={f.function_name}>
                      {f.function_name}(){f.usage_count ? ` — used by ${f.usage_count} trigger${f.usage_count > 1 ? 's' : ''}` : ''}
                    </option>
                  ))}
                </select>
              )}
            </section>
          </div>
        )}

        {/* DDL preview drawer */}
        {showSql && (
          <div className="flex-shrink-0 border-t border-slate-200 bg-slate-900" style={{ maxHeight: '40%', overflow: 'hidden' }}>
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-700">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">Generated DDL</span>
              <div className="flex items-center gap-2">
                <CopyDdl text={finalSql} />
                <button onClick={() => setShowSql(false)}>
                  <X className="h-3.5 w-3.5 text-slate-400 hover:text-white" />
                </button>
              </div>
            </div>
            <pre className="px-4 py-3 text-[11px] font-mono text-amber-300 overflow-auto whitespace-pre leading-relaxed" style={{ maxHeight: '200px' }}>
              {finalSql}
            </pre>
          </div>
        )}
      </div>
    </div>
  )
}

function CopyDdl({ text }: any) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-white transition-colors">
      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

// ─── Card ─────────────────────────────────────────────────────────────────────

function TriggerCard({ trigger, onClick, onDrop }: any) {
  const eventColors: Record<string, string> = {
    INSERT: '#10b981', UPDATE: '#3b82f6', DELETE: '#ef4444', TRUNCATE: '#a855f7',
  }
  return (
    <div className="group bg-white rounded-xl border border-slate-200 hover:border-amber-300 hover:shadow-md transition-all overflow-hidden"
      style={{ borderLeftWidth: 3, borderLeftColor: '#d97706' }}>
      <div className="p-4" onClick={onClick} style={{ cursor: 'pointer' }}>
        <div className="flex items-start justify-between mb-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: '#fef3c7' }}>
            <Zap className="h-4 w-4 text-amber-600" />
          </div>
          <PenSquare className="h-3.5 w-3.5 text-slate-300 group-hover:text-amber-500 transition-colors" />
        </div>
        <p className="font-semibold text-slate-800 text-sm font-mono truncate mb-1">{trigger.trigger_name}</p>
        <p className="text-[11px] text-slate-500 font-mono truncate mb-2">on {trigger.table_name}</p>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider bg-slate-100 text-slate-600">
            {trigger.timing}
          </span>
          {trigger.events.map((e: string) => (
            <span key={e} className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider text-white"
              style={{ background: eventColors[e] || '#64748b' }}>
              {e}
            </span>
          ))}
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider bg-slate-100 text-slate-500">
            {trigger.level}
          </span>
        </div>
        <p className="text-[10px] text-slate-400 mt-2 flex items-center gap-1 font-mono truncate">
          <Code2 className="h-3 w-3" /> {trigger.function_name}()
        </p>
      </div>
      <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between">
        <span className="text-[11px] font-medium text-amber-700">Open →</span>
        <button onClick={e => { e.stopPropagation(); onDrop() }}
          className="text-slate-300 hover:text-red-400 transition-colors p-0.5 rounded">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

// ─── Main TriggerDesigner ─────────────────────────────────────────────────────

export default function TriggerDesigner() {
  const qc = useQueryClient()
  const [view,        setView]     = useState<'list' | 'create' | 'edit'>('list')
  const [editTarget,  setEditTgt]  = useState<any>(null)
  const [search,      setSearch]   = useState('')

  const { data: triggers = [],        isLoading: trigsLoading  } = useQuery<any>({ queryKey: ['db-designer-triggers'],  queryFn: dbDesignerApi.listTriggers })
  const { data: availableTables = [] }                          = useQuery<any>({ queryKey: ['db-designer-avail'],      queryFn: dbDesignerApi.availableTables })
  const { data: triggerFns = [] }                               = useQuery<any>({ queryKey: ['db-designer-trigger-fns'], queryFn: dbDesignerApi.listTriggerFunctions })

  const createMutation = useMutation({
    mutationFn: (payload: any) => dbDesignerApi.createTrigger(payload),
    onSuccess: (data: any) => {
      toast.success(data.trigger_name ? `Trigger "${data.trigger_name}" saved` : 'Trigger saved')
      qc.invalidateQueries({ queryKey: ['db-designer-triggers']    })
      qc.invalidateQueries({ queryKey: ['db-designer-trigger-fns'] })
      setView('list'); setEditTgt(null)
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || 'Save failed'),
  })

  const dropMutation = useMutation({
    mutationFn: ({ name, table }: any) => dbDesignerApi.dropTrigger(name, table, false),
    onSuccess: (_: any, vars: any) => {
      toast.success(`Trigger "${vars.name}" dropped`)
      qc.invalidateQueries({ queryKey: ['db-designer-triggers'] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || 'Drop failed'),
  })

  const openEdit = async (t: any) => {
    try {
      const data = await dbDesignerApi.getTrigger(t.trigger_name, t.table_name)
      setEditTgt(data); setView('edit')
    } catch {
      toast.error('Could not load trigger definition')
    }
  }

  const filtered = useMemo(
    () => triggers.filter((t: any) =>
      !search ||
      t.trigger_name.toLowerCase().includes(search.toLowerCase()) ||
      t.table_name.toLowerCase().includes(search.toLowerCase())
    ),
    [triggers, search],
  )

  if (view === 'create' || view === 'edit') {
    return (
      <TriggerEditor
        initial={view === 'edit' ? editTarget : null}
        availableTables={availableTables}
        triggerFns={triggerFns}
        onSave={(payload: any) => createMutation.mutate(payload)}
        onBack={() => { setView('list'); setEditTgt(null) }}
        isSaving={createMutation.isPending}
      />
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex-shrink-0 px-6 py-4 flex items-center gap-3 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-3 flex-1">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: '#fef3c7' }}>
            <Zap className="h-4 w-4 text-amber-600" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800">Triggers</h2>
            <p className="text-[10px] text-slate-400">
              {triggers.length} trigger{triggers.length !== 1 ? 's' : ''} across public schema
            </p>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search triggers…"
            className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-100 w-48"
          />
        </div>
        <button onClick={() => { setEditTgt(null); setView('create') }}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[12px] font-bold text-white"
          style={{ background: 'linear-gradient(135deg,#d97706,#b45309)', boxShadow: '0 2px 8px rgba(180,83,9,0.3)' }}>
          <Plus className="h-4 w-4" />
          New Trigger
        </button>
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-y-auto p-6">
        {trigsLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-6 w-6 text-amber-500 animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
              style={{ background: 'linear-gradient(135deg,#fef3c7,#fde68a)' }}>
              <Zap className="h-8 w-8 text-amber-500" />
            </div>
            <p className="text-sm font-semibold text-slate-600 mb-1">
              {search ? 'No matching triggers' : 'No triggers yet'}
            </p>
            <p className="text-[12px] text-slate-400">
              {search ? 'Try a different search' : 'Click "New Trigger" to define your first one'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((t: any) => (
              <TriggerCard key={`${t.table_name}.${t.trigger_name}`} trigger={t}
                onClick={() => openEdit(t)}
                onDrop={() => {
                  if (window.confirm(`Drop trigger "${t.trigger_name}" on ${t.table_name}?`))
                    dropMutation.mutate({ name: t.trigger_name, table: t.table_name })
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
