import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Plus, Trash2, Save, Play, Plug, Bot, Search, Loader2,
  ChevronRight, AlertCircle, CheckCircle2, X, Globe, Database,
  Key, Shield, Link2, Code2, ChevronDown, Eye, EyeOff, Info,
  Zap, Copy, BookOpen,
} from 'lucide-react'
import client from '../../core/api/client'
import IntegrationAiPanel from './IntegrationAiPanel'

const api = {
  list:    ()        => client.get('/admin/integrations').then(r => r.data),
  create:  (d)       => client.post('/admin/integrations', d).then(r => r.data),
  update:  (id, d)   => client.put(`/admin/integrations/${id}`, d).then(r => r.data),
  delete:  (id)      => client.delete(`/admin/integrations/${id}`),
  test:    (id)      => client.post(`/admin/integrations/${id}/test`).then(r => r.data),
  tables:  ()        => client.get('/admin/integrations/tables').then(r => r.data),
  columns: (t)       => client.get(`/admin/integrations/tables/${t}/columns`).then(r => r.data),
  schema:  (id)      => client.get(`/admin/integrations/${id}/schema`).then(r => r.data),
}

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const AUTH_TYPES = [
  { value: 'NONE',    label: 'None' },
  { value: 'BEARER',  label: 'Bearer Token' },
  { value: 'API_KEY', label: 'API Key' },
  { value: 'BASIC',   label: 'Basic Auth (Base64)' },
]

const BLANK = {
  name: '', display_name: '', description: '',
  integration_type: 'EXTERNAL',
  method: 'GET', url: '', headers: {}, auth_type: 'NONE',
  auth_value: '', auth_key_name: 'X-API-Key',
  body_template: '', query_params: {},
  timeout_seconds: 30, table_name: '', query_sql: '',
  params_config: [], response_config: { data_path: '', fields: [] }, is_active: true,
}

const PARAM_SOURCES = [
  { value: 'QUERY_PARAM',       label: 'URL Query Param',      desc: 'Passed as ?name=value in the request URL' },
  { value: 'CONSTANT',          label: 'Constant',             desc: 'Fixed value set by admin, always applied' },
  { value: 'SYSTEM_USER_ID',    label: 'System: User ID',      desc: 'Logged-in user\'s numeric ID' },
  { value: 'SYSTEM_USER_LOGIN', label: 'System: Login ID',     desc: 'Logged-in user\'s login name' },
  { value: 'SYSTEM_DEPT_ID',    label: 'System: Dept ID',      desc: 'Logged-in user\'s department ID' },
  { value: 'SYSTEM_OFFICE_ID',  label: 'System: Office ID',    desc: 'Logged-in user\'s office ID' },
]

function detectSqlParams(sql) {
  const matches = [...(sql || '').matchAll(/:([a-zA-Z_]\w*)/g)]
  return [...new Set(matches.map(m => m[1]))]
}

const METHOD_COLORS = {
  GET: '#16a34a', POST: '#2563eb', PUT: '#d97706',
  PATCH: '#7c3aed', DELETE: '#dc2626',
}

// ── Key-Value Editor ─────────────────────────────────────────────────────────
function KVEditor({ value = {}, onChange, placeholder = 'Value' }) {
  const entries = Object.entries(value)

  const set = (idx, k, v) => {
    const arr = Object.entries(value)
    arr[idx] = [k, v]
    onChange(Object.fromEntries(arr.filter(([key]) => key !== '')))
  }
  const add = () => onChange({ ...value, '': '' })
  const remove = (idx) => {
    const arr = Object.entries(value)
    arr.splice(idx, 1)
    onChange(Object.fromEntries(arr))
  }

  return (
    <div className="space-y-1.5">
      {entries.map(([k, v], i) => (
        <div key={i} className="flex items-center gap-1.5">
          <input value={k}
            onChange={e => set(i, e.target.value, v)}
            placeholder="Key"
            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-cyan-400 bg-slate-50 font-mono" />
          <span className="text-slate-300 text-xs">:</span>
          <input value={v as any}
            onChange={e => set(i, k, e.target.value)}
            placeholder={placeholder}
            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-cyan-400 bg-slate-50" />
          <button onClick={() => remove(i)}
            className="p-1 rounded text-slate-300 hover:text-red-400 transition-colors flex-shrink-0">
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
      <button onClick={add}
        className="flex items-center gap-1 text-[11px] font-semibold text-cyan-600 hover:text-cyan-800 transition-colors px-0.5">
        <Plus className="h-3.5 w-3.5" /> Add row
      </button>
    </div>
  )
}

// ── Test Panel ───────────────────────────────────────────────────────────────
function TestPanel({ integrationId, onClose }) {
  const [running, setRunning] = useState(false)
  const [result, setResult]   = useState<any>(null)
  const [showBody, setShowBody] = useState(false)

  const handleTest = async () => {
    setRunning(true)
    setResult(null)
    try {
      const res = await api.test(integrationId)
      setResult(res)
      if (res.status === 'OK') toast.success(res.message)
      else toast.error(res.message)
    } catch (e) {
      const msg = e.response?.data?.detail || 'Test failed'
      setResult({ status: 'ERROR', message: msg })
      toast.error(msg)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-cyan-50 flex items-center justify-center">
            <Play className="h-3.5 w-3.5 text-cyan-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">Test Integration</p>
            <p className="text-[10px] text-slate-400">Send a live request / run query</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleTest} disabled={running}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-700 text-white transition-colors disabled:opacity-50 shadow-sm">
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {running ? 'Testing…' : 'Run Test'}
          </button>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-3">
        {result && (
          <>
            <div className={`flex items-start gap-2.5 px-4 py-3 rounded-xl text-xs ${
              result.status === 'OK'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : result.status === 'TIMEOUT'
                  ? 'bg-amber-50 border border-amber-200 text-amber-800'
                  : 'bg-red-50 border border-red-200 text-red-800'
            }`}>
              {result.status === 'OK'
                ? <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-500 mt-0.5" />
                : <AlertCircle className="h-4 w-4 flex-shrink-0 text-red-400 mt-0.5" />}
              <p className="font-mono leading-relaxed">{result.message}</p>
            </div>

            {result.response_preview && (
              <div className="rounded-xl overflow-hidden border border-slate-200">
                <button
                  onClick={() => setShowBody(v => !v)}
                  className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 transition-colors">
                  <span className="flex items-center gap-1.5"><Eye className="h-3 w-3" /> Response Preview</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showBody ? 'rotate-180' : ''}`} />
                </button>
                {showBody && (
                  <pre className="px-4 py-3 text-[10px] font-mono whitespace-pre-wrap overflow-x-auto leading-relaxed max-h-48 text-slate-700 bg-white">
                    {result.response_preview}
                  </pre>
                )}
              </div>
            )}
          </>
        )}

        {!result && !running && (
          <p className="text-xs text-slate-400 text-center py-2">
            Click Run Test to send a request and see the live response.
          </p>
        )}

        <div className="rounded-xl bg-amber-50 border border-amber-100 px-4 py-2.5 flex items-start gap-2 text-[11px] text-amber-700">
          <Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
          <span>External requests are made from the <strong>server</strong>. Internal queries run directly on the DB.</span>
        </div>
      </div>
    </div>
  )
}

// ── Section card wrapper ─────────────────────────────────────────────────────
function Card({ title, icon: Icon, iconColor = '#0891b2', children }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-slate-100">
        <div className="w-6 h-6 rounded-lg flex items-center justify-center" style={{ background: `${iconColor}18` }}>
          <Icon className="h-3.5 w-3.5" style={{ color: iconColor }} />
        </div>
        <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">{title}</p>
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

// ── Input helpers ────────────────────────────────────────────────────────────
const inputCls = 'w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400 bg-slate-50 transition-all'
const labelCls = 'text-xs font-semibold text-slate-600 mb-1.5 block'

const FIELD_TYPES = ['text', 'number', 'date', 'boolean', 'json']

// ── Response Config Card ──────────────────────────────────────────────────────
function ResponseConfigCard({ intgType, selectedId, config, onChange }) {
  const [detecting, setDetecting] = useState(false)
  const fields   = config?.fields    || []
  const dataPath = config?.data_path || ''

  const setFields   = (v) => onChange({ ...(config || {}), fields: v })
  const setDataPath = (v) => onChange({ ...(config || {}), data_path: v })

  const detectColumns = async () => {
    if (!selectedId) return
    setDetecting(true)
    try {
      const res = await api.schema(selectedId)
      const existingMap = new Map((fields || []).map(f => [f.key, f]))
      const merged = res.columns.map(col => existingMap.get(col) || {
        key: col,
        label: col.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        type: 'text',
        visible: true,
      })
      setFields(merged)
      toast.success(`Detected ${merged.length} column(s)`)
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Detection failed — save and try again')
    } finally {
      setDetecting(false)
    }
  }

  const update = (idx, field, value) => {
    const next = [...fields]
    next[idx] = { ...next[idx], [field]: value }
    setFields(next)
  }
  const remove = (idx) => { const n = [...fields]; n.splice(idx, 1); setFields(n) }
  const add    = () => setFields([...fields, { key: '', label: '', type: 'text', visible: true }])
  const toggleAll = (vis) => setFields(fields.map(f => ({ ...f, visible: vis })))

  const visCount = fields.filter(f => f.visible !== false).length

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center bg-emerald-50">
            <ChevronRight className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Response / Output</p>
          {fields.length > 0 && (
            <span className="text-[10px] bg-emerald-100 text-emerald-700 font-bold px-1.5 py-0.5 rounded-full">
              {visCount}/{fields.length} visible
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {intgType === 'INTERNAL' && selectedId && (
            <button onClick={detectColumns} disabled={detecting}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-200 text-emerald-700 hover:bg-emerald-50 bg-white transition-colors disabled:opacity-50">
              {detecting
                ? <Loader2 className="h-3 w-3 animate-spin" />
                : <Zap className="h-3 w-3" />}
              Detect columns
            </button>
          )}
          <button onClick={add}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white transition-colors">
            <Plus className="h-3 w-3" /> Add field
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* EXTERNAL: data_path */}
        {intgType === 'EXTERNAL' && (
          <div>
            <label className={labelCls}>
              Data Path <span className="text-slate-400 font-normal">(dot-notation path to the array in the JSON response)</span>
            </label>
            <input value={dataPath}
              onChange={e => setDataPath(e.target.value)}
              placeholder="e.g. data.items  or  results  (leave blank if root is the array)"
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-slate-50 font-mono text-xs transition-all" />
            <p className="text-[10px] text-slate-400 mt-1">
              If the API returns <code className="font-mono bg-slate-100 px-1 rounded">{'{"data":{"items":[...]}}'}</code>, set this to <code className="font-mono bg-slate-100 px-1 rounded">data.items</code>
            </p>
          </div>
        )}

        {/* Fields table */}
        {fields.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-2">
            {intgType === 'INTERNAL'
              ? 'Click "Detect columns" to auto-populate from the SQL, or add fields manually.'
              : 'Add field definitions to control what the response returns.'}
          </p>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between mb-1">
              <div className="grid gap-2 text-[9px] font-bold text-slate-400 uppercase tracking-wider px-1 flex-1"
                style={{ gridTemplateColumns: '1fr 1fr 80px 60px' }}>
                <span>DB / API Key</span><span>Display Label</span><span>Type</span><span className="text-center">Visible</span>
              </div>
              <div className="flex gap-1 ml-2">
                <button onClick={() => toggleAll(true)}
                  className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 hover:bg-emerald-100 font-semibold transition-colors">All</button>
                <button onClick={() => toggleAll(false)}
                  className="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 font-semibold transition-colors">None</button>
              </div>
            </div>
            {fields.map((f, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="flex-1 grid gap-2 items-center" style={{ gridTemplateColumns: '1fr 1fr 80px 60px' }}>
                  <input value={f.key}
                    onChange={e => update(i, 'key', e.target.value)}
                    placeholder="column_name"
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-400 bg-slate-50 font-mono" />
                  <input value={f.label}
                    onChange={e => update(i, 'label', e.target.value)}
                    placeholder="Display Label"
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-400 bg-slate-50" />
                  <select value={f.type || 'text'}
                    onChange={e => update(i, 'type', e.target.value)}
                    className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-400 bg-slate-50">
                    {FIELD_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <div className="flex justify-center">
                    <button onClick={() => update(i, 'visible', !(f.visible !== false))}
                      className={`w-9 h-5 rounded-full transition-colors ${f.visible !== false ? 'bg-emerald-500' : 'bg-slate-200'}`}>
                      <div className={`w-4 h-4 bg-white rounded-full shadow-sm mt-0.5 transition-transform duration-200 ${f.visible !== false ? 'translate-x-4' : 'translate-x-0.5'}`} />
                    </button>
                  </div>
                </div>
                <button onClick={() => remove(i)} className="p-1 rounded text-slate-300 hover:text-red-400 transition-colors flex-shrink-0">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {fields.length > 0 && (
          <p className="text-[10px] text-slate-400">
            Only <strong className="text-slate-600">{visCount} visible field{visCount !== 1 ? 's' : ''}</strong> will be returned in API responses.
            Hidden fields are excluded entirely.
          </p>
        )}
      </div>
    </div>
  )
}

// ── Params Config Card ────────────────────────────────────────────────────────
function ParamsConfigCard({ sql, params, onChange }) {
  const detected = detectSqlParams(sql)

  const detect = () => {
    const existing = new Map((params || []).map(p => [p.name, p]))
    const merged = detected.map(name => existing.get(name) || {
      name, source: 'QUERY_PARAM', default_value: '', description: '',
    })
    onChange(merged)
  }

  const updateRow = (idx, field, value) => {
    const next = [...(params || [])]
    next[idx] = { ...next[idx], [field]: value }
    onChange(next)
  }

  const removeRow = (idx) => {
    const next = [...(params || [])]
    next.splice(idx, 1)
    onChange(next)
  }

  const addRow = () => {
    onChange([...(params || []), { name: '', source: 'QUERY_PARAM', default_value: '', description: '' }])
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center" style={{ background: '#7c3aed18' }}>
            <Zap className="h-3.5 w-3.5" style={{ color: '#7c3aed' }} />
          </div>
          <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Parameters</p>
          {(params || []).length > 0 && (
            <span className="text-[10px] bg-violet-100 text-violet-700 font-bold px-1.5 py-0.5 rounded-full">
              {params.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {detected.length > 0 && (
            <button onClick={detect}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-violet-200 text-violet-700 hover:bg-violet-50 bg-white transition-colors">
              <Zap className="h-3 w-3" /> Detect from SQL ({detected.length})
            </button>
          )}
          <button onClick={addRow}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white transition-colors">
            <Plus className="h-3 w-3" /> Add
          </button>
        </div>
      </div>

      <div className="p-4">
        {(params || []).length === 0 ? (
          <div className="text-center py-4">
            <p className="text-xs text-slate-400 mb-2">
              No params yet. Use <code className="font-mono bg-slate-100 px-1 rounded">:param_name</code> in your SQL and click <strong>Detect from SQL</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Header row */}
            <div className="grid gap-2 text-[9px] font-bold text-slate-400 uppercase tracking-wider px-1"
              style={{ gridTemplateColumns: '1fr 1.4fr 1fr 1.4fr auto' }}>
              <span>Param Name</span><span>Source</span><span>Default / Value</span><span>Description</span><span />
            </div>
            {(params || []).map((p, i) => (
              <div key={i} className="grid gap-2 items-center" style={{ gridTemplateColumns: '1fr 1.4fr 1fr 1.4fr auto' }}>
                <input value={p.name}
                  onChange={e => updateRow(i, 'name', e.target.value)}
                  placeholder="param_name"
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-400 bg-slate-50 font-mono" />
                <select value={p.source}
                  onChange={e => updateRow(i, 'source', e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-400 bg-slate-50">
                  {PARAM_SOURCES.map(s => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
                <input value={p.default_value || ''}
                  onChange={e => updateRow(i, 'default_value', e.target.value)}
                  placeholder={p.source === 'CONSTANT' ? 'fixed value' : 'fallback'}
                  disabled={['SYSTEM_USER_ID','SYSTEM_USER_LOGIN','SYSTEM_DEPT_ID','SYSTEM_OFFICE_ID'].includes(p.source)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-400 bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed" />
                <input value={p.description || ''}
                  onChange={e => updateRow(i, 'description', e.target.value)}
                  placeholder="optional note"
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-violet-400 bg-slate-50" />
                <button onClick={() => removeRow(i)} className="p-1 rounded text-slate-300 hover:text-red-400 transition-colors">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Access Guide ──────────────────────────────────────────────────────────────
function AccessGuide({ integration, params }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState('')

  const isInternal = integration.integration_type === 'INTERNAL'
  const baseUrl = isInternal
    ? `${window.location.origin}/api/integrations/data/${integration.name}`
    : `${window.location.origin}/api/integrations/proxy/${integration.name}`
  const queryParams = (params || []).filter(p => p.source === 'QUERY_PARAM')
  const systemParams = (params || []).filter(p => p.source.startsWith('SYSTEM_'))
  const constants = (params || []).filter(p => p.source === 'CONSTANT')

  const exampleQs = queryParams.map(p => `${p.name}=<value>`).join('&')
  const exampleUrl = exampleQs ? `${baseUrl}?${exampleQs}` : baseUrl

  const curlExample = `curl -H "Authorization: Bearer <token>" \\
  "${exampleUrl}"`

  const fieldLibHint = `// In field library: Integration source
integration: "${integration.name}"${queryParams.length ? `\nparams: { ${queryParams.map(p => `${p.name}: fieldValue`).join(', ')} }` : ''}`

  const copy = (text, key) => {
    navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(''), 1500)
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <button onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-5 py-3 border-b border-slate-100 hover:bg-slate-50 transition-colors">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center" style={{ background: '#0891b218' }}>
            <BookOpen className="h-3.5 w-3.5 text-cyan-600" />
          </div>
          <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Access Guide</p>
          <span className="text-[10px] text-slate-400">— URL, params & field library usage</span>
        </div>
        <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="p-5 space-y-4">

          {/* Base URL */}
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Endpoint URL</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 font-mono text-xs bg-slate-900 text-green-300 px-3 py-2 rounded-lg break-all">{exampleUrl}</code>
              <button onClick={() => copy(exampleUrl, 'url')}
                className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500 transition-colors flex-shrink-0">
                {copied === 'url' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Params table */}
          {(params || []).length > 0 && (
            <div>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Parameters</p>
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="text-left px-3 py-2 font-bold text-slate-500">Name</th>
                      <th className="text-left px-3 py-2 font-bold text-slate-500">How to pass</th>
                      <th className="text-left px-3 py-2 font-bold text-slate-500">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queryParams.map(p => (
                      <tr key={p.name} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-mono text-violet-700">{p.name}</td>
                        <td className="px-3 py-2 text-slate-600">URL: <code className="bg-slate-100 px-1 rounded">?{p.name}=...</code></td>
                        <td className="px-3 py-2 text-slate-400">{p.description || (p.default_value ? `default: ${p.default_value}` : '—')}</td>
                      </tr>
                    ))}
                    {systemParams.map(p => (
                      <tr key={p.name} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-mono text-violet-700">{p.name}</td>
                        <td className="px-3 py-2 text-emerald-700 font-semibold">Auto — {p.source.replace('SYSTEM_', '').replace('_', ' ').toLowerCase()}</td>
                        <td className="px-3 py-2 text-slate-400">{p.description || 'Set from JWT session'}</td>
                      </tr>
                    ))}
                    {constants.map(p => (
                      <tr key={p.name} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-mono text-violet-700">{p.name}</td>
                        <td className="px-3 py-2 text-amber-700 font-semibold">Fixed: <code className="bg-amber-50 px-1 rounded">{p.default_value}</code></td>
                        <td className="px-3 py-2 text-slate-400">{p.description || 'Admin-set constant'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Curl */}
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">cURL Example</p>
            <div className="relative">
              <pre className="font-mono text-xs bg-slate-900 text-green-300 px-4 py-3 rounded-lg whitespace-pre-wrap leading-relaxed">{curlExample}</pre>
              <button onClick={() => copy(curlExample, 'curl')}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors">
                {copied === 'curl' ? <CheckCircle2 className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>
          </div>

          {/* Field Library hint */}
          <div className="rounded-xl bg-violet-50 border border-violet-100 p-4">
            <p className="text-[10px] font-bold text-violet-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Database className="h-3 w-3" /> Field Library Usage
            </p>
            <p className="text-[11px] text-violet-800 leading-relaxed mb-2">
              In a field library field with <strong>Integration</strong> as data source, set the integration name to <code className="font-mono bg-violet-100 px-1 rounded">{integration.name}</code>.
              {queryParams.length > 0 && ' URL params will be wired from the form context automatically.'}
            </p>
            <div className="relative">
              <pre className="font-mono text-[10px] bg-white border border-violet-200 rounded-lg px-3 py-2.5 whitespace-pre-wrap text-slate-700 leading-relaxed">{fieldLibHint}</pre>
              <button onClick={() => copy(fieldLibHint, 'flib')}
                className="absolute top-2 right-2 p-1 rounded bg-violet-100 hover:bg-violet-200 text-violet-600 transition-colors">
                {copied === 'flib' ? <CheckCircle2 className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>
          </div>

          {/* Auth reminder */}
          <div className="rounded-xl bg-amber-50 border border-amber-100 px-4 py-2.5 flex items-start gap-2 text-[11px] text-amber-700">
            <Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
            <span>All calls require a valid <strong>Authorization: Bearer</strong> token. The endpoint respects the logged-in user's data — system params like department and office are resolved server-side from the JWT.</span>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────
export default function IntegrationManager() {
  const qc = useQueryClient()
  const [selected, setSelected]   = useState<any>(null)
  const [form, setForm]           = useState(BLANK)
  const [isEditing, setIsEditing] = useState(false)
  const [search, setSearch]       = useState('')
  const [showAi, setShowAi]       = useState(false)
  const [showTest, setShowTest]   = useState(false)
  const [showPwd, setShowPwd]     = useState(false)
  const [tablePreview, setTablePreview] = useState<any>(null)

  const { data: integrations = [], isLoading } = useQuery({
    queryKey: ['integrations'],
    queryFn: api.list,
  })

  const { data: tables = [] } = useQuery({
    queryKey: ['integration-tables'],
    queryFn: api.tables,
    enabled: form.integration_type === 'INTERNAL',
  })

  const { data: columns = [], isFetching: colsFetching } = useQuery({
    queryKey: ['integration-columns', tablePreview],
    queryFn: () => api.columns(tablePreview),
    enabled: !!tablePreview,
  })

  const mutSave = useMutation({
    mutationFn: () => selected
      ? api.update(selected.id, form)
      : api.create(form),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['integrations'] })
      setSelected(saved)
      toast.success(selected ? 'Integration updated' : 'Integration created')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  const mutDelete = useMutation({
    mutationFn: (id: any) => api.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations'] })
      setSelected(null)
      setForm(BLANK)
      setIsEditing(false)
      setShowTest(false)
      toast.success('Integration deleted')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Delete failed'),
  })

  const handleSelect = (intg) => {
    setSelected(intg)
    setIsEditing(true)
    setForm({
      name:             intg.name,
      display_name:     intg.display_name,
      description:      intg.description || '',
      integration_type: intg.integration_type || 'EXTERNAL',
      method:           intg.method || 'GET',
      url:              intg.url || '',
      headers:          intg.headers || {},
      auth_type:        intg.auth_type || 'NONE',
      auth_value:       intg.auth_value || '',
      auth_key_name:    intg.auth_key_name || 'X-API-Key',
      body_template:    intg.body_template || '',
      query_params:     intg.query_params || {},
      timeout_seconds:  intg.timeout_seconds ?? 30,
      table_name:       intg.table_name || '',
      query_sql:        intg.query_sql || '',
      params_config:    intg.params_config || [],
      response_config:  intg.response_config || { data_path: '', fields: [] },
      is_active:        intg.is_active,
    })
    setShowAi(false)
    setShowTest(false)
    setTablePreview(null)
  }

  const handleNew = () => {
    setSelected(null)
    setForm(BLANK)
    setIsEditing(true)
    setShowAi(false)
    setShowTest(false)
    setTablePreview(null)
  }

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const filtered = integrations.filter(i =>
    i.display_name.toLowerCase().includes(search.toLowerCase()) ||
    i.name.toLowerCase().includes(search.toLowerCase())
  )

  const hasBody = ['POST', 'PUT', 'PATCH'].includes(form.method)
  const isNew = !selected

  return (
    <div className="flex h-full min-h-0 bg-slate-50">

      {/* ── Sidebar ───────────────────────────────────────────────────────── */}
      <aside className="w-64 flex-shrink-0 border-r border-slate-200 flex flex-col bg-white shadow-sm">
        <div className="px-4 py-4 border-b border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-cyan-100 flex items-center justify-center">
                <Plug className="h-3.5 w-3.5 text-cyan-600" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-800">Integrations</h2>
                <p className="text-[10px] text-slate-400">{integrations.length} configured</p>
              </div>
            </div>
            <button onClick={handleNew}
              className="w-7 h-7 rounded-lg bg-cyan-600 hover:bg-cyan-700 flex items-center justify-center text-white transition-colors shadow-sm">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-cyan-400 bg-slate-50"
              placeholder="Search integrations…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-1.5 px-2">
          {isLoading ? (
            <div className="px-3 py-4 text-xs text-slate-400 flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <Plug className="h-8 w-8 text-slate-200 mx-auto mb-2" />
              <p className="text-xs text-slate-400">
                {search ? 'No match' : 'No integrations yet'}
              </p>
            </div>
          ) : filtered.map(intg => (
            <button key={intg.id} onClick={() => handleSelect(intg)}
              className={`w-full text-left px-3 py-2.5 rounded-lg mb-0.5 transition-all flex items-center gap-2.5 group ${
                selected?.id === intg.id
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}>
              <div className={`w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 ${
                selected?.id === intg.id ? 'bg-white/20' : 'bg-slate-100'
              }`}>
                {intg.integration_type === 'INTERNAL'
                  ? <Database className={`h-3 w-3 ${selected?.id === intg.id ? 'text-white' : 'text-slate-400'}`} />
                  : <Globe className={`h-3 w-3 ${selected?.id === intg.id ? 'text-white' : 'text-slate-400'}`} />}
              </div>
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-semibold truncate ${selected?.id === intg.id ? 'text-white' : 'text-slate-700'}`}>
                  {intg.display_name}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`text-[9px] font-bold uppercase ${
                    selected?.id === intg.id ? 'text-cyan-200' : 'text-slate-400'
                  }`}>
                    {intg.integration_type === 'INTERNAL' ? 'Internal DB' : intg.method}
                  </span>
                  {intg.last_test_status && (
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                      intg.last_test_status === 'OK' ? 'bg-emerald-400' : 'bg-red-400'
                    }`} />
                  )}
                </div>
              </div>
              <ChevronRight className={`h-3 w-3 flex-shrink-0 ${selected?.id === intg.id ? 'text-cyan-300' : 'text-slate-300 group-hover:text-slate-500'}`} />
            </button>
          ))}
        </nav>
      </aside>

      {/* ── Editor ────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          {!isEditing ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="w-16 h-16 rounded-2xl bg-cyan-50 flex items-center justify-center mx-auto mb-4">
                  <Plug className="h-8 w-8 text-cyan-300" />
                </div>
                <h3 className="text-sm font-semibold text-slate-600 mb-1">No integration selected</h3>
                <p className="text-xs text-slate-400 mb-4">Select one from the list or create a new one</p>
                <button onClick={handleNew}
                  className="inline-flex items-center gap-1.5 bg-cyan-600 hover:bg-cyan-700 text-white text-sm px-4 py-2 rounded-lg font-medium shadow-sm transition-colors">
                  <Plus className="h-4 w-4" /> New Integration
                </button>
              </div>
            </div>
          ) : (
            <div className="p-6 space-y-5 max-w-3xl">

              {/* ── Page header ─────────────────────────────────────────── */}
              <div className="flex items-start justify-between">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">
                    {selected ? selected.display_name : 'New Integration'}
                  </h1>
                  {selected && (
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs font-mono text-slate-400">{selected.name}</span>
                      {selected.last_test_status && (
                        <span className={`inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                          selected.last_test_status === 'OK'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-red-100 text-red-600'
                        }`}>
                          <span className={`w-1 h-1 rounded-full ${selected.last_test_status === 'OK' ? 'bg-emerald-500' : 'bg-red-400'}`} />
                          Last test: {selected.last_test_status}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  <button
                    onClick={() => { setShowAi(v => !v); setShowTest(false) }}
                    className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold transition-all shadow-sm ${
                      showAi ? 'text-white' : 'text-white'
                    }`}
                    style={{ background: showAi ? '#0e7490' : '#0891b2' }}>
                    <Bot className="h-3.5 w-3.5" /> Ask AI
                  </button>
                  {selected && (
                    <>
                      <button
                        onClick={() => { setShowTest(v => !v); setShowAi(false) }}
                        className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                          showTest
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                        }`}>
                        <Play className="h-3.5 w-3.5" /> Test
                      </button>
                      <button
                        onClick={() => { if (window.confirm('Delete this integration?')) mutDelete.mutate(selected.id) }}
                        disabled={mutDelete.isPending}
                        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold border border-red-200 text-red-600 hover:bg-red-50 bg-white transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => mutSave.mutate()}
                    disabled={mutSave.isPending}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm transition-colors disabled:opacity-50">
                    {mutSave.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Save
                  </button>
                </div>
              </div>

              {/* ── Test panel ──────────────────────────────────────────── */}
              {showTest && selected && (
                <TestPanel integrationId={selected.id} onClose={() => setShowTest(false)} />
              )}

              {/* ── Type selector ────────────────────────────────────────── */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  { type: 'EXTERNAL', icon: Globe, label: 'External API', sub: 'REST / HTTP endpoint', color: '#0891b2' },
                  { type: 'INTERNAL', icon: Database, label: 'Internal DB', sub: 'Direct table / SQL query', color: '#7c3aed' },
                ].map(({ type, icon: Icon, label, sub, color }) => (
                  <button key={type}
                    onClick={() => set('integration_type', type)}
                    className={`flex items-center gap-3 p-3.5 rounded-2xl border-2 text-left transition-all ${
                      form.integration_type === type
                        ? 'shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                    style={form.integration_type === type ? {
                      borderColor: color,
                      background: `${color}08`,
                    } : {}}>
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                      style={{ background: form.integration_type === type ? `${color}18` : '#f1f5f9' }}>
                      <Icon className="h-5 w-5" style={{ color: form.integration_type === type ? color : '#94a3b8' }} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-800">{label}</p>
                      <p className="text-[10px] text-slate-400">{sub}</p>
                    </div>
                  </button>
                ))}
              </div>

              {/* ── Details card ─────────────────────────────────────────── */}
              <Card title="Details" icon={Link2} iconColor="#0891b2">
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className={labelCls}>
                      Integration Name <span className="text-slate-400 font-normal">(slug)</span>
                    </label>
                    <input value={form.name}
                      onChange={e => set('name', e.target.value)}
                      placeholder="e.g. payment_gateway_api"
                      className={`${inputCls} font-mono`} />
                  </div>
                  <div>
                    <label className={labelCls}>Display Name</label>
                    <input value={form.display_name}
                      onChange={e => set('display_name', e.target.value)}
                      placeholder="e.g. Payment Gateway API"
                      className={inputCls} />
                  </div>
                </div>
                <div className="mb-4">
                  <label className={labelCls}>Description</label>
                  <input value={form.description}
                    onChange={e => set('description', e.target.value)}
                    placeholder="What does this integration do?"
                    className={inputCls} />
                </div>
                <label className="flex items-center gap-2.5 cursor-pointer group">
                  <div className={`w-9 h-5 rounded-full transition-colors ${form.is_active ? 'bg-cyan-500' : 'bg-slate-200'}`}
                    onClick={() => set('is_active', !form.is_active)}>
                    <div className={`w-4 h-4 bg-white rounded-full shadow-sm mt-0.5 transition-transform duration-200 ${form.is_active ? 'translate-x-4' : 'translate-x-0.5'}`} />
                  </div>
                  <span className="text-sm text-slate-600">{form.is_active ? 'Active' : 'Inactive'}</span>
                </label>
              </Card>

              {/* ── EXTERNAL: Connection ─────────────────────────────────── */}
              {form.integration_type === 'EXTERNAL' && (
                <>
                  <Card title="Connection" icon={Globe} iconColor="#0891b2">
                    <div className="flex gap-3 mb-4">
                      {/* Method */}
                      <div className="flex-shrink-0">
                        <label className={labelCls}>Method</label>
                        <select value={form.method}
                          onChange={e => set('method', e.target.value)}
                          className="border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-cyan-400 bg-slate-50 appearance-none pr-8"
                          style={{ color: METHOD_COLORS[form.method] || '#334155', minWidth: 90 }}>
                          {METHODS.map(m => (
                            <option key={m} value={m} style={{ color: METHOD_COLORS[m] }}>{m}</option>
                          ))}
                        </select>
                      </div>
                      {/* URL */}
                      <div className="flex-1">
                        <label className={labelCls}>Endpoint URL</label>
                        <input value={form.url}
                          onChange={e => set('url', e.target.value)}
                          placeholder="https://api.example.com/v1/endpoint"
                          className={`${inputCls} font-mono text-xs`} />
                      </div>
                    </div>
                    <div>
                      <label className={labelCls}>Timeout (seconds)</label>
                      <input type="number" min={5} max={300} value={form.timeout_seconds}
                        onChange={e => set('timeout_seconds', parseInt(e.target.value) || 30)}
                        className="w-24 border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400 bg-slate-50" />
                    </div>
                  </Card>

                  {/* Auth */}
                  <Card title="Authentication" icon={Shield} iconColor="#7c3aed">
                    <div className="space-y-4">
                      <div>
                        <label className={labelCls}>Auth Type</label>
                        <div className="grid grid-cols-4 gap-2">
                          {AUTH_TYPES.map(({ value, label }) => (
                            <button key={value}
                              onClick={() => set('auth_type', value)}
                              className={`py-2 px-2 rounded-xl text-[11px] font-semibold border transition-all ${
                                form.auth_type === value
                                  ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-violet-200 hover:bg-violet-50'
                              }`}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {form.auth_type !== 'NONE' && (
                        <div className="grid grid-cols-2 gap-4">
                          {form.auth_type === 'API_KEY' && (
                            <div>
                              <label className={labelCls}>Header Name</label>
                              <div className="relative">
                                <Key className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                                <input value={form.auth_key_name}
                                  onChange={e => set('auth_key_name', e.target.value)}
                                  placeholder="X-API-Key"
                                  className={`${inputCls} pl-8 font-mono`} />
                              </div>
                            </div>
                          )}
                          <div className={form.auth_type === 'API_KEY' ? '' : 'col-span-2'}>
                            <label className={labelCls}>
                              {form.auth_type === 'BEARER' ? 'Token' :
                               form.auth_type === 'API_KEY' ? 'API Key Value' :
                               'Base64 Credentials'}
                            </label>
                            <div className="relative">
                              <input
                                type={showPwd ? 'text' : 'password'}
                                value={form.auth_value}
                                onChange={e => set('auth_value', e.target.value)}
                                placeholder={
                                  form.auth_type === 'BEARER' ? 'eyJhbGci…' :
                                  form.auth_type === 'API_KEY' ? 'sk-…' :
                                  'dXNlcjpwYXNz'
                                }
                                className={`${inputCls} font-mono pr-10`} />
                              <button type="button" onClick={() => setShowPwd(v => !v)}
                                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 transition-colors">
                                {showPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Headers */}
                  <Card title="Request Headers" icon={Key} iconColor="#f59e0b">
                    <KVEditor value={form.headers} onChange={v => set('headers', v)} placeholder="Header value" />
                  </Card>

                  {/* Query Params */}
                  <Card title="Query Parameters" icon={Link2} iconColor="#10b981">
                    <KVEditor value={form.query_params} onChange={v => set('query_params', v)} placeholder="Param value" />
                  </Card>

                  {/* Response config */}
                  <ResponseConfigCard
                    intgType="EXTERNAL"
                    selectedId={selected?.id}
                    config={form.response_config}
                    onChange={v => set('response_config', v)}
                  />

                  {/* Body (POST/PUT/PATCH only) */}
                  {hasBody && (
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-2.5 bg-[#1a1a2e] border-b border-slate-700">
                        <span className="text-xs font-mono text-slate-300 flex items-center gap-1.5">
                          <Code2 className="h-3.5 w-3.5 text-cyan-400" />
                          Request Body — {form.method}
                        </span>
                        <span className="text-[10px] text-slate-500">JSON template</span>
                      </div>
                      <textarea
                        value={form.body_template}
                        onChange={e => set('body_template', e.target.value)}
                        rows={12}
                        spellCheck={false}
                        placeholder={'{\n  "key": "value"\n}'}
                        className="w-full bg-[#12121f] text-green-300 font-mono text-xs px-4 py-4 focus:outline-none resize-none block leading-relaxed"
                      />
                    </div>
                  )}
                </>
              )}

              {/* ── INTERNAL: Table + SQL ─────────────────────────────────── */}
              {form.integration_type === 'INTERNAL' && (
                <>
                  <Card title="Source Table" icon={Database} iconColor="#7c3aed">
                    <div className="space-y-4">
                      <div>
                        <label className={labelCls}>Select Table</label>
                        <div className="flex gap-2">
                          <select value={form.table_name}
                            onChange={e => { set('table_name', e.target.value); setTablePreview(null) }}
                            className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400 bg-slate-50">
                            <option value="">— select a table —</option>
                            {tables.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                          {form.table_name && (
                            <button
                              onClick={() => setTablePreview(tablePreview === form.table_name ? null : form.table_name)}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-violet-200 text-violet-700 hover:bg-violet-50 bg-white transition-colors font-semibold">
                              <Eye className="h-3 w-3" />
                              {tablePreview ? 'Hide' : 'Columns'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Column preview */}
                      {tablePreview === form.table_name && (
                        <div className="rounded-xl border border-violet-100 overflow-hidden">
                          <div className="px-3 py-2 bg-violet-50 border-b border-violet-100 text-[10px] font-bold text-violet-700 uppercase tracking-wider flex items-center gap-1.5">
                            <Database className="h-3 w-3" /> {form.table_name} columns
                          </div>
                          {colsFetching ? (
                            <div className="px-4 py-3 flex items-center gap-2 text-xs text-slate-400">
                              <Loader2 className="h-3 w-3 animate-spin" /> Loading…
                            </div>
                          ) : (
                            <div className="p-2 grid grid-cols-2 gap-1">
                              {columns.map(c => (
                                <div key={c.column} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white border border-violet-50 text-[10px]">
                                  <span className="font-mono text-slate-700">{c.column}</span>
                                  <span className="text-slate-400 ml-2">{c.type}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* SQL editor */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-2.5 bg-[#1a1a2e] border-b border-slate-700">
                      <span className="text-xs font-mono text-slate-300 flex items-center gap-1.5">
                        <Code2 className="h-3.5 w-3.5 text-violet-400" />
                        SQL Query — SELECT
                      </span>
                      <span className="text-[10px] text-slate-500">Use <span className="text-violet-300">:param_name</span> for params · SELECT only</span>
                    </div>
                    <textarea
                      value={form.query_sql}
                      onChange={e => set('query_sql', e.target.value)}
                      rows={14}
                      spellCheck={false}
                      placeholder={`SELECT\n  id,\n  reference_no,\n  department_id,\n  amount,\n  status\nFROM form_budget_allocation\nWHERE department_id = :department_id\n  AND status = :status\nORDER BY created_at DESC\nLIMIT 100`}
                      className="w-full bg-[#12121f] text-green-300 font-mono text-xs px-4 py-4 focus:outline-none resize-none block leading-relaxed"
                    />
                  </div>

                  {/* Params config */}
                  <ParamsConfigCard
                    sql={form.query_sql}
                    params={form.params_config}
                    onChange={v => set('params_config', v)}
                  />

                  {/* Response config */}
                  <ResponseConfigCard
                    intgType="INTERNAL"
                    selectedId={selected?.id}
                    config={form.response_config}
                    onChange={v => set('response_config', v)}
                  />

                  {/* Access Guide */}
                  {selected && form.name && (
                    <AccessGuide integration={selected} params={form.params_config} />
                  )}
                </>
              )}

              {/* ── Info card ────────────────────────────────────────────── */}
              <div className="rounded-2xl bg-cyan-50 border border-cyan-200 px-5 py-4">
                <div className="flex items-start gap-3">
                  <Info className="h-4 w-4 text-cyan-500 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-cyan-800 space-y-1 leading-relaxed">
                    {form.integration_type === 'EXTERNAL' ? (
                      <>
                        <p><strong>External API:</strong> Save first, then use <strong>Test</strong> to verify the connection live.</p>
                        <p>Auth values are stored securely and never shown in the UI after save.</p>
                      </>
                    ) : (
                      <>
                        <p><strong>Internal DB:</strong> Only <code className="font-mono bg-cyan-100 px-1 rounded">SELECT</code> queries are allowed — no mutations.</p>
                        <p>Use <strong>Test</strong> to preview a sample of the query result.</p>
                      </>
                    )}
                  </div>
                </div>
              </div>

            </div>
          )}
        </div>

        {/* ── AI Panel ──────────────────────────────────────────────────────── */}
        {showAi && (
          <IntegrationAiPanel
            currentConfig={form.name ? form : null}
            onClose={() => setShowAi(false)}
          />
        )}
      </div>
    </div>
  )
}
