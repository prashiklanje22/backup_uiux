/**
 * ViewManager — admin CRUD for database views (vw_* prefix).
 * Route: /admin/reports/views
 */
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { reportApi } from '../../core/api/reportApi'
import QueryBuilder from './QueryBuilder'
import AiSqlPanel from './AiSqlPanel'
import {
  Plus, Edit2, Trash2, X, Loader2, ArrowLeft,
  Layers, Play, AlertTriangle, Database, CheckCircle,
  MousePointer2, Code2, Save, Bot,
} from 'lucide-react'
import { toast } from 'sonner'
import TourButton from '../TourButton'

// ─── View designer modal ──────────────────────────────────────────────────────

function ViewModal({ view, onClose }) {
  const qc    = useQueryClient()
  const isNew = !view

  const [form, setForm] = useState({
    view_code:   view?.view_code   || '',
    view_name:   view?.view_name   || '',
    description: view?.description || '',
    view_sql:    view?.view_sql    || '',
  })
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const [editorMode, setEditorMode] = useState('visual')
  const [colConfig,  setColConfig]  = useState<any>({})
  const [showBot,    setShowBot]    = useState(false)
  const [preview,    setPreview]    = useState<any>(null)
  const [previewErr, setPreviewErr] = useState<any>(null)
  const [previewing, setPreviewing] = useState(false)

  const { data: schemaData } = useQuery({
    queryKey: ['report-schema'],
    queryFn:  reportApi.schema,
    staleTime: 60_000,
  })

  const handlePreview = async () => {
    if (!form.view_sql.trim()) return
    setPreviewing(true); setPreview(null); setPreviewErr(null)
    try {
      const r = await reportApi.preview({ sql: form.view_sql, limit: 5 })
      setPreview(r)
    } catch (e) {
      setPreviewErr(e.response?.data?.detail || 'Preview failed')
    } finally {
      setPreviewing(false)
    }
  }

  const mutation = useMutation({
    mutationFn: (data: any) => isNew
      ? reportApi.views.create(data)
      : reportApi.views.update(view.view_code, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['db-views'] })
      qc.invalidateQueries({ queryKey: ['report-schema'] })
      toast.success(isNew ? 'View created' : 'View saved')
      onClose()
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Save failed'),
  })

  const handleSave = () => {
    if (!form.view_name.trim()) { toast.error('View Name is required'); return }
    if (isNew && !form.view_code.trim()) { toast.error('View Code is required'); return }
    if (!form.view_sql.trim()) {
      toast.error('Switch to SQL tab — query is empty. Design in Visual mode first or paste SQL.')
      return
    }
    mutation.mutate(form)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3"
      style={{ background: 'rgba(15,14,28,0.75)', backdropFilter: 'blur(4px)' }}>
      <div className="bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        style={{ width: '96vw', height: '94vh', border: '1px solid rgba(139,92,246,0.15)' }}>

        {/* ── Premium dark top bar ── */}
        <div id="vm-modal-topbar" className="flex items-center justify-between px-5 py-3 flex-shrink-0"
          style={{
            background: 'linear-gradient(180deg, #13111f 0%, #0f0e1c 100%)',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}>
          {/* Left: icon + name input + DB badge */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(139,92,246,0.2)' }}>
              <Layers className="h-3.5 w-3.5" style={{ color: '#a78bfa' }} />
            </div>
            <input
              value={form.view_name}
              onChange={e => set('view_name', e.target.value)}
              placeholder="View Name"
              className="font-bold bg-transparent border-none outline-none text-base placeholder-slate-600 min-w-0 flex-1"
              style={{ color: '#f1f5f9' }}
            />
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg flex-shrink-0"
              style={{ background: 'rgba(99,102,241,0.15)', border: '1px solid rgba(99,102,241,0.25)' }}>
              <Database className="h-3 w-3" style={{ color: '#818cf8' }} />
              <span className="text-[10px] font-mono font-bold" style={{ color: '#a5b4fc' }}>
                vw_{form.view_code || <span style={{ color: 'rgba(165,180,252,0.4)', fontStyle: 'italic' }}>code</span>}
              </span>
            </div>
          </div>

          {/* Right: mode toggle + buttons */}
          <div className="flex items-center gap-2 flex-shrink-0 ml-4">
            <TourButton pageKey="view-modal" />
            <div className="flex items-center rounded-xl p-0.5 gap-0.5"
              style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.08)' }}>
              {[
                { mode: 'visual', icon: MousePointer2, label: 'Visual' },
                { mode: 'sql',    icon: Code2,         label: 'SQL' },
              ].map(({ mode, icon: Icon, label }) => (
                <button
                  key={mode}
                  onClick={() => setEditorMode(mode)}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold transition-all"
                  style={editorMode === mode
                    ? { background: 'rgba(139,92,246,0.25)', color: '#c4b5fd' }
                    : { color: 'rgba(148,163,184,0.6)' }}>
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <button onClick={onClose}
              className="px-4 py-1.5 text-sm font-semibold rounded-xl transition-all"
              style={{ background: 'rgba(255,255,255,0.07)', color: 'rgba(148,163,184,0.8)', border: '1px solid rgba(255,255,255,0.08)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.12)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.07)'}>
              Cancel
            </button>
            <button
              id="vm-modal-save"
              onClick={handleSave}
              disabled={mutation.isPending}
              className="flex items-center gap-1.5 px-4 py-1.5 text-sm font-bold text-white rounded-xl transition-all disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg, #7c3aed, #6366f1)', boxShadow: '0 4px 12px rgba(124,58,237,0.4)' }}
              onMouseEnter={e => !e.currentTarget.disabled && (e.currentTarget.style.transform = 'translateY(-1px)')}
              onMouseLeave={e => e.currentTarget.style.transform = ''}>
              {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isNew ? 'Create View' : 'Save Changes'}
            </button>
          </div>
        </div>

        {/* ── Meta row ── */}
        <div id="vm-modal-meta" className="flex items-center gap-4 px-5 py-2.5 flex-shrink-0"
          style={{ background: '#fafbff', borderBottom: '1px solid #e8eaf0' }}>
          {isNew ? (
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-500 whitespace-nowrap">
                Code <span className="text-red-400">*</span>
              </label>
              <input
                className="input text-xs font-mono py-1 w-52"
                value={form.view_code}
                onChange={e => set('view_code', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                placeholder="dept_budget_summary"
              />
              <span className="text-[10px] text-slate-400">Lowercase + underscores · vw_ prefix added automatically</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-500">Code</label>
              <span className="text-xs font-mono text-slate-400 bg-slate-100 px-2 py-0.5 rounded-lg">{view.view_code}</span>
            </div>
          )}
          <div className="flex items-center gap-2 flex-1">
            <label className="text-xs font-bold text-slate-500 whitespace-nowrap">Description</label>
            <input
              className="input text-xs py-1 flex-1"
              value={form.description}
              onChange={e => set('description', e.target.value)}
              placeholder="What this view summarises…"
            />
          </div>
        </div>

        {/* ── Main design area ── */}
        <div className="flex-1 overflow-hidden">

          {editorMode === 'visual' && (
            <QueryBuilder
              schema={schemaData?.tables || {}}
              onSqlChange={v => set('view_sql', v)}
              colConfig={colConfig}
              onColConfigChange={setColConfig}
              initialSql={form.view_sql || null}
            />
          )}

          {editorMode === 'sql' && (
            <div className="h-full flex flex-col overflow-hidden">

              {/* Test button bar */}
              <div className="flex items-center justify-between px-5 py-2 flex-shrink-0"
                style={{ background: '#fafbff', borderBottom: '1px solid #e8eaf0' }}>
                <p className="text-xs text-slate-500">
                  Write a <code className="bg-slate-100 px-1 rounded">SELECT</code> query — this becomes the view body.
                  INSERT / UPDATE / DELETE / DDL are blocked.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    id="vm-modal-ai"
                    onClick={() => setShowBot(s => !s)}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl font-bold text-white transition-all"
                    style={showBot
                      ? { background: 'linear-gradient(135deg, #6d28d9, #5b21b6)', boxShadow: '0 4px 12px rgba(109,40,217,0.5)' }
                      : { background: 'linear-gradient(135deg, #7c3aed, #6366f1)', boxShadow: '0 2px 8px rgba(124,58,237,0.35)' }}>
                    <Bot className="h-3.5 w-3.5" /> Ask AI
                  </button>
                  <button
                    id="vm-modal-test"
                    onClick={handlePreview}
                    disabled={previewing || !form.view_sql.trim()}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl font-semibold border transition-all disabled:opacity-40"
                    style={{ borderColor: '#d1fae5', color: '#059669', background: '#f0fdf4' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#dcfce7'}
                    onMouseLeave={e => e.currentTarget.style.background = '#f0fdf4'}>
                    {previewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                    Test Query (5 rows)
                  </button>
                </div>
              </div>

              {/* SQL editor + AI panel row */}
              <div className="flex flex-1 overflow-hidden min-h-0">
                <div className="flex-1 flex flex-col overflow-hidden min-w-0">
                  <div id="vm-modal-sql" className="flex-shrink-0 overflow-hidden"
                    style={{ height: '45%', minHeight: '160px', background: '#0f172a', borderBottom: '1px solid #334155' }}>
                    <textarea
                      className="w-full h-full resize-none outline-none p-4 font-mono bg-transparent"
                      style={{ fontSize: '12px', lineHeight: '1.65rem', color: '#4ade80' }}
                      value={form.view_sql}
                      onChange={e => set('view_sql', e.target.value)}
                      placeholder={`SELECT\n  d.dept_name,\n  COUNT(*) AS record_count,\n  SUM(ba.amount) AS total_amount\nFROM form_budget_allocation ba\nJOIN departments d ON ba.department_id = d.id\nGROUP BY d.dept_name\nORDER BY total_amount DESC`}
                      spellCheck={false}
                    />
                  </div>

                  <div className="flex-1 overflow-auto p-4 space-y-3">
                    {previewErr && (
                      <div className="flex items-start gap-2 p-3 rounded-xl"
                        style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
                        <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
                        <p className="text-xs text-red-700 font-mono whitespace-pre-wrap">{previewErr}</p>
                      </div>
                    )}
                    {preview && (
                      <div className="rounded-xl overflow-hidden"
                        style={{ border: '1px solid #bbf7d0' }}>
                        <div className="flex items-center gap-2 px-3 py-2"
                          style={{ background: '#f0fdf4', borderBottom: '1px solid #bbf7d0' }}>
                          <CheckCircle className="h-4 w-4 text-green-600" />
                          <span className="text-xs font-semibold text-green-700">
                            Query OK — {preview.columns?.length} column{preview.columns?.length !== 1 ? 's' : ''},
                            {' '}{preview.rows?.length} preview row{preview.rows?.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                        {preview.rows?.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="min-w-full text-xs">
                              <thead>
                                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                                  {preview.columns.map(c => (
                                    <th key={c} className="px-3 py-2 text-left font-semibold text-slate-500 whitespace-nowrap">{c}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody style={{ divide: '1px solid #f1f5f9' } as any}>
                                {preview.rows.map((row, i) => (
                                  <tr key={i} className="hover:bg-slate-50">
                                    {preview.columns.map(c => (
                                      <td key={c} className="px-3 py-1.5 text-slate-700 font-mono whitespace-nowrap">
                                        {row[c] === null
                                          ? <span className="text-slate-300">NULL</span>
                                          : String(row[c])}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                    {!preview && !previewErr && (
                      <p className="text-xs text-slate-400 text-center py-8">
                        Click <strong>Test Query</strong> to preview results before saving.
                      </p>
                    )}
                  </div>
                </div>

                {showBot && (
                  <AiSqlPanel
                    currentSql={form.view_sql}
                    onInsert={(sql) => { set('view_sql', sql); setShowBot(false) }}
                    onClose={() => setShowBot(false)}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}


// ─── View Card ────────────────────────────────────────────────────────────────

function ViewCard({ view, onEdit, onDelete }) {
  const [hovered, setHovered] = useState(false)

  return (
    <div
      className="rounded-2xl transition-all duration-200 flex flex-col"
      style={{
        background: '#fff',
        border: hovered ? '1px solid rgba(139,92,246,0.35)' : '1px solid #e8eaf0',
        boxShadow: hovered
          ? '0 8px 32px rgba(139,92,246,0.12), 0 2px 8px rgba(0,0,0,0.06)'
          : '0 1px 4px rgba(0,0,0,0.04)',
        transform: hovered ? 'translateY(-2px)' : 'translateY(0)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="p-5 flex-1">
        {/* Header row */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: 'linear-gradient(135deg, rgba(139,92,246,0.12), rgba(99,102,241,0.08))' }}>
              <Layers className="h-5 w-5" style={{ color: '#8b5cf6' }} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-slate-900 leading-tight" style={{ fontSize: '14px' }}>{view.view_name}</p>
              <div className="flex items-center gap-1 mt-0.5 w-fit px-1.5 py-0.5 rounded-md"
                style={{ background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.15)' }}>
                <Database className="h-2.5 w-2.5" style={{ color: '#818cf8' }} />
                <span className="text-[10px] font-mono" style={{ color: '#6366f1' }}>{view.db_view_name}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0 ml-2">
            <button
              onClick={() => onEdit(view)}
              className="p-1.5 rounded-lg transition-all"
              style={{ color: '#6366f1', background: 'rgba(99,102,241,0.08)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.15)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(99,102,241,0.08)'}
              title="Edit view">
              <Edit2 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => onDelete(view)}
              className="p-1.5 rounded-lg transition-all"
              style={{ color: '#fca5a5', background: '#fff5f5' }}
              onMouseEnter={e => { e.currentTarget.style.background = '#fee2e2'; e.currentTarget.style.color = '#ef4444' }}
              onMouseLeave={e => { e.currentTarget.style.background = '#fff5f5'; e.currentTarget.style.color = '#fca5a5' }}
              title="Drop view">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {view.description && (
          <p className="text-xs text-slate-500 mb-3 line-clamp-2 leading-relaxed">{view.description}</p>
        )}

        {/* SQL snippet */}
        <div className="rounded-xl overflow-hidden" style={{ background: '#0f172a' }}>
          <pre className="px-3 py-2 text-[10px] font-mono whitespace-pre-wrap line-clamp-4 leading-relaxed"
            style={{ color: '#4ade80' }}>
            {view.view_sql}
          </pre>
        </div>
      </div>
    </div>
  )
}


// ─── View list page ───────────────────────────────────────────────────────────

function DeleteViewModal({ view, onClose, onConfirm, deleting }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="px-5 py-4 flex items-center gap-3"
          style={{ background: 'linear-gradient(135deg, #ef4444, #b91c1c)' }}>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.2)' }}>
            <AlertTriangle className="h-4 w-4 text-white" />
          </div>
          <p className="text-white font-bold text-sm">Drop View</p>
        </div>
        <div className="p-5">
          <p className="text-sm text-slate-700 mb-1">
            Drop <span className="font-semibold">{view.view_name}</span>?
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            <code className="bg-slate-100 px-1 rounded">{view.db_view_name}</code> will be permanently dropped from the database.
            Any reports using it will break.
          </p>
        </div>
        <div className="px-5 pb-5 flex gap-2 justify-end">
          <button onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={deleting}
            className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white rounded-xl disabled:opacity-60"
            style={{ background: '#ef4444' }}>
            {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Drop View
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ViewManager() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [editView,      setEditView]      = useState<any>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<any>(null)
  const [deleting,      setDeleting]      = useState(false)

  const { data: views = [], isLoading } = useQuery({
    queryKey: ['db-views'],
    queryFn:  reportApi.views.list,
  })

  const deleteMutation = useMutation({
    mutationFn: (code: any) => reportApi.views.delete(code),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['db-views'] })
      qc.invalidateQueries({ queryKey: ['report-schema'] })
      toast.success('View dropped')
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Delete failed'),
  })

  const handleDelete = async () => {
    if (!deleteConfirm) return
    setDeleting(true)
    try {
      await deleteMutation.mutateAsync(deleteConfirm.view_code)
      setDeleteConfirm(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="min-h-full" style={{ background: '#f8f9fc' }}>
      <div className="p-6 space-y-5">

        {/* ── Page header ── */}
        <div id="vm-header" className="flex items-start justify-between">
          <div className="flex items-start gap-4">
            <button
              onClick={() => navigate('/admin/reports')}
              className="w-10 h-10 rounded-xl flex items-center justify-center mt-1 flex-shrink-0 transition-all"
              style={{ background: '#f1f5f9', color: '#64748b' }}
              onMouseEnter={e => { e.currentTarget.style.background = '#e2e8f0'; e.currentTarget.style.color = '#1e293b' }}
              onMouseLeave={e => { e.currentTarget.style.background = '#f1f5f9'; e.currentTarget.style.color = '#64748b' }}>
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{
                background: 'linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)',
                boxShadow: '0 6px 20px rgba(124,58,237,0.4)',
              }}>
              <Layers className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">DB Views</h1>
              <p className="text-sm text-slate-400 mt-0.5">
                Create reusable views (prefixed{' '}
                <code className="bg-slate-100 px-1 rounded text-xs">vw_</code>)
                — available in Report Builder schema browser
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TourButton pageKey="manage-views" />
            <button
            id="vm-new-btn"
            onClick={() => setEditView(false)}
            className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white rounded-xl transition-all"
            style={{
              background: 'linear-gradient(135deg, #7c3aed, #6366f1)',
              boxShadow: '0 4px 14px rgba(124,58,237,0.4)',
            }}
            onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
            onMouseLeave={e => e.currentTarget.style.transform = ''}>
            <Plus className="h-4 w-4" />
            New View
          </button>
          </div>
        </div>

        {/* ── Content ── */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin" style={{ color: '#7c3aed' }} />
          </div>
        ) : views.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-20 h-20 rounded-3xl flex items-center justify-center mb-5"
              style={{ background: 'linear-gradient(135deg, rgba(124,58,237,0.1), rgba(99,102,241,0.05))' }}>
              <Layers className="h-10 w-10" style={{ color: 'rgba(124,58,237,0.3)' }} />
            </div>
            <p className="text-base font-semibold text-slate-600 mb-1">No views yet</p>
            <p className="text-sm text-slate-400 mb-2 max-w-md mx-auto">
              Create a view to expose a complex query as a reusable virtual table.
            </p>
            <p className="text-xs text-slate-400 mb-6 max-w-sm mx-auto">
              Use it directly in reports by selecting it from the Views tab in the schema browser.
            </p>
            <button
              onClick={() => setEditView(false)}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white rounded-xl"
              style={{ background: 'linear-gradient(135deg, #7c3aed, #6366f1)', boxShadow: '0 4px 14px rgba(124,58,237,0.4)' }}>
              <Plus className="h-4 w-4" />
              Create First View
            </button>
          </div>
        ) : (
          <div id="vm-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {views.map(v => (
              <ViewCard
                key={v.view_code}
                view={v}
                onEdit={setEditView}
                onDelete={setDeleteConfirm}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Modals ── */}
      {editView !== null && (
        <ViewModal
          view={editView || null}
          onClose={() => setEditView(null)}
        />
      )}

      {deleteConfirm && (
        <DeleteViewModal
          view={deleteConfirm}
          onClose={() => setDeleteConfirm(null)}
          onConfirm={handleDelete}
          deleting={deleting}
        />
      )}
    </div>
  )
}
