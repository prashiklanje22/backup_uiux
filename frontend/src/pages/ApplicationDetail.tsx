import React, { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Loader2, AlertCircle, Clock, AlertTriangle,
  CheckCircle, FileText, Send, X, ChevronRight, CalendarDays,
  RotateCcw, XCircle, RefreshCw, ChevronDown, ChevronUp, Timer, Eye, Lock,
  History, Paperclip, Upload, Trash2,
} from 'lucide-react'
import client from '../core/api/client'
import { useI18n } from '../core/i18n'
import { DocChecklistPanel } from '../components/DocChecklistPanel'
import { listAppUploads, uploadStageDoc, deleteUpload } from '../core/api/docChecklistApi'
import { DocFileButton } from '../components/DocFileButton'

// ─── API ─────────────────────────────────────────────────────────────────────

const api = {
  getApp:     (id)        => client.get(`/applications/${id}`).then(r => r.data),
  stageUsers: (wf, stage) => client.get(`/applications/stage-users/${wf}/${stage}`).then(r => r.data),
  submit:     (id, d)     => client.post(`/applications/${id}/submit`, d).then(r => r.data),
  action:     (id, d)     => client.post(`/applications/${id}/action`, d).then(r => r.data),
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtName(code) {
  if (!code) return ''
  return code.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function buildFormUrl(formCode, recordId, appId, stageCode, isNew = false, isReadonly = false) {
  const slug = formCode.replace(/_/g, '-')
  const base = isNew
    ? `/forms/${slug}/new`
    : `/forms/${slug}/${recordId}`
  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')
  let url = `${basePath}${base}?app_id=${appId}&stage_code=${stageCode}&embed=1`
  if (isReadonly) url += '&readonly=1'
  return url
}

const SLA_CFG = {
  BREACHED: { bg: 'bg-red-50 border-red-200',    txt: 'text-red-700',   num: 'text-red-600',   icon: <AlertTriangle className="h-3.5 w-3.5" />, label: 'BREACHED' },
  AT_RISK:  { bg: 'bg-amber-50 border-amber-200', txt: 'text-amber-700', num: 'text-amber-600', icon: <Clock className="h-3.5 w-3.5" />,          label: 'AT RISK'  },
  ON_TRACK: { bg: 'bg-green-50 border-green-200', txt: 'text-green-700', num: 'text-green-600', icon: <CheckCircle className="h-3.5 w-3.5" />,     label: 'ON TRACK' },
}
const STATUS_COLORS = {
  DRAFT:     'bg-slate-100 text-slate-600 border-slate-200',
  SUBMITTED: 'bg-blue-100 text-blue-700 border-blue-200',
  APPROVED:  'bg-green-100 text-green-700 border-green-200',
  RETURNED:  'bg-amber-100 text-amber-700 border-amber-200',
  REJECTED:  'bg-red-100 text-red-700 border-red-200',
}

// ─── Submit Modal ─────────────────────────────────────────────────────────────

function SubmitModal({ app, onClose, onDone }) {
  const { t } = useI18n()
  const [remarks, setRemarks]           = useState('')
  const [assigneeId, setAssigneeId]     = useState('')
  const [transitionId, setTransitionId] = useState(
    app.available_transitions?.length === 1 ? app.available_transitions[0].id : null
  )

  const transitions = app.available_transitions || []
  const chosen      = transitions.find(t => t.id === transitionId) || transitions[0]
  // Fall back to app.next_stage_code when transitions are empty (fallback button case)
  const nextStage   = chosen?.to_stage_code || app.next_stage_code

  const { data: users = [], isLoading: usersLoading } = useQuery({
    queryKey: ['stage-users', app.workflow_code, nextStage],
    queryFn:  () => api.stageUsers(app.workflow_code, nextStage),
    enabled:  !!nextStage,
    staleTime: 30_000,
  })

  const mutation = useMutation({
    mutationFn: (d: any) => api.submit(app.id, d),
    onSuccess: () => { onDone(); onClose() },
    onError:   (e: any) => alert(e.response?.data?.detail || 'Submit failed'),
  })

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <Send className="h-4 w-4 text-indigo-500" /> Send to Next Stage
          </h3>
          <button onClick={onClose}><X className="h-5 w-5 text-slate-400" /></button>
        </div>
        <div className="p-5 space-y-4">
          {transitions.length > 1 && (
            <div>
              <label className="label">Choose Action *</label>
              <div className="space-y-2">
                {transitions.map(tr => (
                  <button key={tr.id ?? tr.action_label} type="button"
                    onClick={() => { setTransitionId(tr.id); setAssigneeId('') }}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border text-sm transition-colors
                      ${transitionId === tr.id
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-700'
                        : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'}`}>
                    <span className="font-medium">{tr.action_label}</span>
                    {tr.to_stage_code && <span className="ml-2 text-xs opacity-60">→ {tr.to_stage_code}</span>}
                    {tr.has_condition && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded border border-amber-200 font-semibold">conditional</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
          {transitions.length === 1 && chosen && (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded px-3 py-2">
              Action: <strong>{chosen.action_label}</strong>
              {chosen.to_stage_code && <> → <strong>{chosen.to_stage_code}</strong></>}
            </p>
          )}
          {transitions.length === 0 && !nextStage && (
            <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-2">
              No eligible transitions — fill required forms first.
            </p>
          )}
          <div>
            <label className="label">Assign To *</label>
            {!nextStage ? (
              <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                No next stage — this may be the final stage.
              </p>
            ) : usersLoading ? (
              <div className="flex items-center gap-2 text-slate-400 text-sm py-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : users.length === 0 ? (
              <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                No users for <strong>{nextStage}</strong>. Check Stage Roles.
              </p>
            ) : (
              <select className="input" value={assigneeId} onChange={e => setAssigneeId(e.target.value)}>
                <option value="">— Select user —</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.full_name} ({u.login_id})</option>)}
              </select>
            )}
          </div>
          <div>
            <label className="label">Remarks {chosen?.requires_remarks ? '*' : ''}</label>
            <textarea className="input" rows={2} value={remarks}
              onChange={e => setRemarks(e.target.value)} placeholder={t('newapp_remarks')} />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={onClose} className="btn-secondary">{t('common_cancel')}</button>
            <button
              onClick={() => mutation.mutate({ assignee_id: Number(assigneeId), remarks, transition_id: transitionId })}
              disabled={!assigneeId || mutation.isPending || (chosen?.requires_remarks && !remarks.trim()) || !nextStage}
              className="btn-primary flex items-center gap-1.5 disabled:opacity-40"
            >
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Send
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Action Modal ─────────────────────────────────────────────────────────────

function ActionModal({ app, action, requiresRemarks = false, onClose, onDone }) {
  const { t } = useI18n()
  const [remarks, setRemarks]           = useState('')
  const [nextAssignee, setNextAssignee] = useState('')
  const qc = useQueryClient()

  const nextStage = app.next_stage_code
  const { data: users = [] } = useQuery({
    queryKey: ['stage-users-fwd', app.workflow_code, nextStage],
    queryFn:  () => api.stageUsers(app.workflow_code, nextStage),
    enabled:  action === 'FORWARD' && !!nextStage,
  })

  const mutation = useMutation({
    mutationFn: (d: any) => api.action(app.id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['application', app.id] })
      qc.invalidateQueries({ queryKey: ['my-inbox'] })
      onDone(); onClose()
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Action failed'),
  })

  const CFG = {
    APPROVE: { label: 'Approve',               cls: 'bg-green-600 hover:bg-green-700',  icon: <CheckCircle className="h-4 w-4" /> },
    RETURN:  { label: 'Return for Correction', cls: 'bg-amber-600 hover:bg-amber-700',  icon: <RotateCcw className="h-4 w-4" /> },
    REJECT:  { label: 'Reject',                cls: 'bg-red-600 hover:bg-red-700',      icon: <XCircle className="h-4 w-4" /> },
    FORWARD: { label: 'Forward',               cls: 'bg-blue-600 hover:bg-blue-700',    icon: <Send className="h-4 w-4" /> },
  }
  const c = CFG[action] || CFG.APPROVE
  const needsRemarks = requiresRemarks || ['RETURN', 'REJECT'].includes(action)

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">{c.icon} {c.label}</h3>
          <button onClick={onClose}><X className="h-5 w-5 text-slate-400" /></button>
        </div>
        <div className="p-5 space-y-4">
          {action === 'FORWARD' && (
            <div>
              <label className="label">Forward To *</label>
              <select className="input" value={nextAssignee} onChange={e => setNextAssignee(e.target.value)}>
                <option value="">— Select user —</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.full_name} ({u.login_id})</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label">Remarks {needsRemarks ? '*' : ''}</label>
            <textarea className="input" rows={2} value={remarks} onChange={e => setRemarks(e.target.value)}
              placeholder={action === 'RETURN' ? 'Explain what needs correction…' : 'Optional'} />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={onClose} className="btn-secondary">{t('common_cancel')}</button>
            <button
              onClick={() => mutation.mutate({ action_code: action, remarks, next_assignee_id: nextAssignee ? Number(nextAssignee) : undefined })}
              disabled={mutation.isPending || (action === 'FORWARD' && !nextAssignee) || (needsRemarks && !remarks.trim())}
              className={`px-4 py-2 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 disabled:opacity-40 ${c.cls}`}
            >
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {c.label}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Workflow History Modal ───────────────────────────────────────────────────

function WorkflowHistoryModal({ app, onClose }) {
  const tracking = app.tracking || []
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-500" /> Workflow History
          </h3>
          <button onClick={onClose}><X className="h-5 w-5 text-slate-400" /></button>
        </div>
        <div className="overflow-y-auto flex-1 p-5">
          {tracking.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">No history yet.</p>
          ) : (
            <ol className="relative border-l border-slate-200 ml-3">
              {tracking.map((t, i) => (
                <li key={i} className="mb-6 ml-5 last:mb-0">
                  <span className={`absolute -left-2 flex h-4 w-4 items-center justify-center rounded-full ring-2 ring-white
                    ${t.completed_at ? 'bg-green-400' : 'bg-indigo-500'}`} />
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-800">{t.stage_code}</span>
                    {t.action_taken && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border
                        ${t.action_taken === 'APPROVE' ? 'bg-green-100 text-green-700 border-green-200'
                          : t.action_taken === 'RETURN' ? 'bg-amber-100 text-amber-700 border-amber-200'
                          : t.action_taken === 'REJECT' ? 'bg-red-100 text-red-700 border-red-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                        {t.action_taken}
                      </span>
                    )}
                    {!t.completed_at && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold">In Progress</span>
                    )}
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {t.started_at && (
                      <p className="text-[11px] text-slate-400">
                        Started: {new Date(t.started_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    )}
                    {t.completed_at && (
                      <p className="text-[11px] text-slate-400">
                        Completed: {new Date(t.completed_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    )}
                    {t.sla_due_at && (
                      <p className={`text-[11px] font-medium
                        ${t.completed_at
                          ? (new Date(t.completed_at) > new Date(t.sla_due_at) ? 'text-red-500' : 'text-green-600')
                          : (new Date() > new Date(t.sla_due_at) ? 'text-red-500' : 'text-amber-600')
                        }`}>
                        SLA due: {new Date(t.sla_due_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </p>
                    )}
                    {t.remarks && (
                      <p className="text-[11px] text-slate-500 italic bg-slate-50 border border-slate-200 rounded px-2 py-1 mt-1">
                        "{t.remarks}"
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Documents Drawer ─────────────────────────────────────────────────────────

function fmtBytes(bytes) {
  if (!bytes && bytes !== 0) return '—'
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`
}

function VerifyBadge({ status, remarks }) {
  if (status === 'ACCEPTED') return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
      <CheckCircle className="h-3.5 w-3.5" /> Verified
    </span>
  )
  if (status === 'REJECTED') return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
      <XCircle className="h-3.5 w-3.5" /> Rejected{remarks && <span className="font-normal text-red-500"> — {remarks}</span>}
    </span>
  )
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
      <Clock className="h-3.5 w-3.5" /> Pending review
    </span>
  )
}

function StageDocCard({ doc, upload, appId, stageCode, currentStage, onUploadDone }) {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<any>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError]         = useState<any>(null)
  const [deleting, setDeleting]   = useState(false)
  const readOnly = stageCode !== currentStage

  async function handleFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setError(null)
    setUploading(true)
    try {
      await uploadStageDoc(appId, stageCode, doc.doc_type_code, file)
      queryClient.invalidateQueries({ queryKey: ['app-uploads', appId] })
      onUploadDone?.()
    } catch (err) {
      setError(err?.response?.data?.detail ?? 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete() {
    if (!upload) return
    setDeleting(true)
    try {
      await deleteUpload(upload.id)
      queryClient.invalidateQueries({ queryKey: ['app-uploads', appId] })
      onUploadDone?.()
    } catch {
      setError('Delete failed')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 overflow-hidden bg-white shadow-sm">
      <div className="flex">
        <div className={`w-1 flex-shrink-0 ${doc.is_required ? 'bg-red-400' : 'bg-slate-300'}`} />
        <div className="flex-1 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-800 text-sm flex-1">{doc.doc_type_name}</span>
            {doc.is_required
              ? <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">Required</span>
              : <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">Optional</span>
            }
          </div>
          {upload ? (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5 space-y-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-slate-400 flex-shrink-0" />
                <span className="text-xs font-medium text-slate-700 truncate flex-1">{upload.original_name}</span>
                {upload.file_size && <span className="text-xs text-slate-400">{fmtBytes(upload.file_size)}</span>}
              </div>
              <VerifyBadge status={upload.verification_status} remarks={upload.verification_remarks} />
              <div className="flex items-center gap-2 pt-1">
                <DocFileButton upload={upload} />
                {!readOnly && upload.verification_status !== 'ACCEPTED' && (
                  <button onClick={handleDelete} disabled={deleting}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-white border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50">
                    <Trash2 className="h-3.5 w-3.5" /> {deleting ? 'Deleting…' : 'Delete'}
                  </button>
                )}
              </div>
            </div>
          ) : !readOnly ? (
            <div>
              <input ref={fileInputRef} type="file" className="hidden" onChange={handleFile}
                accept={doc.allowed_formats?.map(t => t.startsWith('.') ? t : `.${t}`).join(',')} />
              <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border-2 border-dashed border-slate-300 text-slate-500 hover:border-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 text-xs font-medium">
                {uploading
                  ? <><RefreshCw className="h-4 w-4 animate-spin" /> Uploading…</>
                  : <><Upload className="h-4 w-4" /> Click to upload</>}
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">No document uploaded</p>
          )}
          {error && (
            <p className="text-xs text-red-600 flex items-center gap-1">
              <AlertCircle className="h-3.5 w-3.5" /> {error}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

function DocsDrawer({ app, formsByStage, recordsByStage, onClose }) {
  const currentStage = app.current_stage_code

  // Fetch all workflow stage→doctype assignments (grouped by stage)
  const { data: wfStageDocs = {} } = useQuery({
    queryKey: ['wf-stage-docs', app.workflow_code],
    queryFn: () => client.get(`/workflow-admin/workflows/${app.workflow_code}/stage-documents`).then(r => r.data),
    enabled: !!app.workflow_code,
  })

  // Fetch app-level (stage doc) uploads
  const { data: appUploads = [], refetch: refetchAppUploads } = useQuery({
    queryKey: ['app-uploads', app.id],
    queryFn: () => listAppUploads(app.id),
    enabled: !!app.id,
  })

  // Build per-stage groups — only stages that have at least one configured doc type
  const stageGroups = Object.entries(wfStageDocs)
    .map(([sc, stageDocs]) => ({ sc, stageDocs }))
    .filter(({ stageDocs }: any) => stageDocs.length > 0)

  const hasContent = stageGroups.length > 0

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <Paperclip className="h-4 w-4 text-indigo-500" /> Documents — All Stages
          </h3>
          <button onClick={onClose}><X className="h-5 w-5 text-slate-400" /></button>
        </div>
        <div className="overflow-y-auto flex-1 p-4">
          {!hasContent ? (
            <div className="text-center py-10 text-slate-400">
              <Paperclip className="h-8 w-8 mx-auto mb-2 text-slate-200" />
              <p className="text-sm">No documents configured for this workflow.</p>
            </div>
          ) : (
            <div className="space-y-8">
              {stageGroups.map(({ sc, formPairs, stageDocs }: any) => (
                <div key={sc}>
                  <div className="flex items-center gap-2 mb-3">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded border
                      ${sc === currentStage
                        ? 'bg-indigo-100 text-indigo-700 border-indigo-300'
                        : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                      {sc}
                    </span>
                    {sc === currentStage && (
                      <span className="text-[10px] text-indigo-500 font-semibold">Current</span>
                    )}
                  </div>

                  <div className="space-y-4 pl-1">
                    {stageDocs.map(doc => (
                      <StageDocCard
                        key={doc.doc_type_code}
                        doc={doc}
                        upload={appUploads.find(u =>
                          u.stage_code === sc &&
                          u.doc_type_code === doc.doc_type_code
                        )}
                        appId={app.id}
                        stageCode={sc}
                        currentStage={currentStage}
                        onUploadDone={refetchAppUploads}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Form Card ────────────────────────────────────────────────────────────────

function FormCard({ cf, record, canEdit, isViewOnly, isSelected, onSelect, onFill }) {
  const filled = !!record

  // Determine click behavior
  const handleClick = () => {
    if (filled) return onSelect()             // always viewable if filled
    if (canEdit && !isViewOnly) return onFill() // fill only on current editable stage
    // otherwise: unfilled + view-only → no action
  }

  const isClickable = filled || (canEdit && !isViewOnly)

  return (
    <div
      onClick={isClickable ? handleClick : undefined}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all
        ${isClickable ? 'cursor-pointer' : 'cursor-default'}
        ${isSelected
          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
          : filled
            ? isViewOnly
              ? 'bg-slate-50 border-slate-200 hover:border-slate-300 hover:shadow-sm'
              : 'bg-white border-green-200 hover:border-indigo-300 hover:shadow-sm'
            : canEdit && !isViewOnly
              ? 'bg-white border-amber-200 hover:border-indigo-300 hover:shadow-sm'
              : 'bg-white border-slate-100 opacity-50'
        }`}
    >
      {/* Status icon */}
      {filled ? (
        <CheckCircle className={`h-4 w-4 flex-shrink-0 ${isSelected ? 'text-white' : isViewOnly ? 'text-slate-400' : 'text-green-500'}`} />
      ) : (
        <div className={`h-4 w-4 rounded-full border-2 flex-shrink-0
          ${isSelected ? 'border-white/60' : cf.is_required && !isViewOnly ? 'border-amber-400' : 'border-slate-200'}`} />
      )}

      {/* Name + sub */}
      <div className="flex-1 min-w-0">
        <p className={`text-xs font-semibold truncate ${isSelected ? 'text-white' : 'text-slate-800'}`}>
          {fmtName(cf.form_code)}
        </p>
        <p className={`text-[10px] truncate mt-0.5 ${isSelected ? 'text-indigo-200' : 'text-slate-400'}`}>
          {filled
            ? `Record #${record.record_id}`
            : isViewOnly
              ? 'Not filled'
              : cf.is_required ? 'Required' : 'Optional'
          }
        </p>
      </div>

      {/* Right badge */}
      {isViewOnly && filled && !isSelected && (
        <Eye className="h-3.5 w-3.5 text-slate-300 flex-shrink-0" />
      )}
      {isViewOnly && !filled && !isSelected && (
        <Lock className="h-3 w-3 text-slate-200 flex-shrink-0" />
      )}
      {!isViewOnly && !filled && canEdit && !isSelected && (
        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600 border border-indigo-200 flex-shrink-0">
          Fill
        </span>
      )}
      {filled && !isViewOnly && !isSelected && (
        <ChevronRight className="h-3.5 w-3.5 text-slate-300 flex-shrink-0" />
      )}
    </div>
  )
}

// ─── Stage Group (left panel) ─────────────────────────────────────────────────

function StageGroup({ stageCode, forms, records, isCompleted, isCurrent, canEdit, selectedFormCode, onSelect, onFill }) {
  const filledCount = forms.filter(f => records.some(r => r.form_code === f.form_code)).length

  return (
    <div className="mb-1">
      {/* Stage header */}
      <div className={`flex items-center justify-between px-3 py-1.5 rounded-lg mb-1
        ${isCurrent ? 'bg-indigo-50' : 'bg-slate-50'}`}>
        <div className="flex items-center gap-1.5">
          {isCompleted
            ? <CheckCircle className="h-3 w-3 text-green-500 flex-shrink-0" />
            : <div className="w-2 h-2 rounded-full bg-indigo-500 flex-shrink-0" />
          }
          <span className={`text-[11px] font-bold tracking-wide
            ${isCurrent ? 'text-indigo-700' : 'text-slate-500'}`}>
            {stageCode}
          </span>
          {isCurrent && (
            <span className="text-[9px] px-1 py-0.5 bg-indigo-100 text-indigo-600 rounded font-semibold">Current</span>
          )}
          {isCompleted && (
            <span className="text-[9px] px-1 py-0.5 bg-green-100 text-green-600 rounded font-semibold">Done</span>
          )}
        </div>
        <span className={`text-[10px] font-medium ${filledCount === forms.length ? 'text-green-500' : 'text-slate-400'}`}>
          {filledCount}/{forms.length}
        </span>
      </div>

      {/* Form cards */}
      <div className="space-y-1 pl-1">
        {forms.length === 0 ? (
          <p className="text-[10px] text-slate-400 text-center py-1.5">No forms</p>
        ) : forms.map(cf => {
          const record = records.find(r => r.form_code === cf.form_code)
          const isViewOnly = isCompleted  // previous stages: view only
          const isSel = selectedFormCode === `${stageCode}__${cf.form_code}`

          return (
            <FormCard
              key={cf.form_code}
              cf={cf}
              record={record}
              canEdit={canEdit}
              isViewOnly={isViewOnly}
              isSelected={isSel}
              onSelect={() => onSelect(cf.form_code, record?.record_id, stageCode, false)}
              onFill={() => onFill(cf.form_code, stageCode)}
            />
          )
        })}
      </div>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function ApplicationDetail() {
  const { t } = useI18n()
  const { appId }  = useParams()
  const navigate   = useNavigate()
  const qc         = useQueryClient()

  const [modal, setModal]               = useState<any>(null)   // 'submit' | 'ACTION' | 'history' | 'docs'
  const [modalTransition, setModalTransition] = useState<any>(null)  // active transition for ActionModal
  const [selectedForm, setSelectedForm] = useState<any>(null)  // { key, formCode, recordId, isNew, url, isViewOnly, stageCode }
  const [timelineOpen, setTimelineOpen] = useState(false)

  const { data: app, isLoading, error, refetch } = useQuery({
    queryKey: ['application', appId],
    queryFn:  () => api.getApp(appId),
    staleTime: 0,
  })

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn:  () => client.get('/auth/me').then(r => r.data),
    staleTime: 300_000,
  })

  useEffect(() => {
    const handler = (e) => {
      if (e.data?.type === 'GFP_FORM_SAVED' && String(e.data?.appId) === String(appId)) {
        qc.invalidateQueries({ queryKey: ['application', appId] })
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [appId, qc])

  // Auto-open first form of the current stage when app data first loads
  useEffect(() => {
    if (!app || selectedForm) return
    const stageForms = (app.configured_forms || [])
      .filter(f => f.stage_code === app.current_stage_code)
    if (stageForms.length === 0) return
    const firstForm = stageForms[0]
    const existingRecord = (app.form_records || [])
      .find(r => r.stage_code === app.current_stage_code && r.form_code === firstForm.form_code)
    const isNew      = !existingRecord
    const isViewOnly = false
    const url = buildFormUrl(firstForm.form_code, existingRecord?.record_id ?? null, app.id, app.current_stage_code, isNew, isViewOnly)
    setSelectedForm({
      key:      `${app.current_stage_code}__${firstForm.form_code}`,
      formCode: firstForm.form_code,
      recordId: existingRecord?.record_id ?? null,
      stageCode: app.current_stage_code,
      isNew,
      url,
      isViewOnly,
    })
  }, [app?.id])

  if (isLoading) return (
    <div className="flex items-center justify-center py-24 text-slate-400 gap-2">
      <Loader2 className="h-5 w-5 animate-spin" /><span>Loading…</span>
    </div>
  )
  if (error || !app) return (
    <div className="p-6 text-center text-slate-400">
      <AlertCircle className="h-10 w-10 mx-auto mb-3 text-slate-200" />
      <p className="text-sm">{t('appdet_not_found')}</p>
      <button onClick={() => navigate(-1)} className="btn-secondary mt-3">{t('appdet_go_back')}</button>
    </div>
  )

  const isCurrentAssignee = me && app.current_assignee_id === me.id
  const isFinalStatus     = ['APPROVED', 'REJECTED', 'CANCELLED'].includes(app.status)
  const isUserCurrent     = isCurrentAssignee && !isFinalStatus

  // Build lookup maps
  const recordsByStage: any = {}
  for (const r of (app.form_records || [])) {
    if (!recordsByStage[r.stage_code]) recordsByStage[r.stage_code] = []
    recordsByStage[r.stage_code].push(r)
  }
  const formsByStage: any = {}
  for (const f of (app.configured_forms || [])) {
    if (!formsByStage[f.stage_code]) formsByStage[f.stage_code] = []
    formsByStage[f.stage_code].push(f)
  }

  // Completed stages set — exclude stages that still have an active tracking row
  // (e.g. MAKER stage after a RETURN has an old completed row AND a new active row)
  const activeTrackingStages = new Set(
    (app.tracking || []).filter(t => !t.completed_at).map(t => t.stage_code)
  )
  const completedStages = new Set(
    (app.tracking || [])
      .filter(t => t.completed_at && !activeTrackingStages.has(t.stage_code))
      .map(t => t.stage_code)
  )

  // All stages to show in left panel: completed + current (ordered by tracking)
  const allTrackingCodes = (app.tracking || []).map(t => t.stage_code)
  const visibleStageCodes = [
    ...allTrackingCodes,
    ...Object.keys(formsByStage),
  ]
    .filter((v, i, a) => a.indexOf(v) === i)
    .filter(sc => completedStages.has(sc) || sc === app.current_stage_code)

  // Current stage submit gate
  const curForms   = formsByStage[app.current_stage_code] || []
  const curRecords = recordsByStage[app.current_stage_code] || []
  const allFilled  = curForms.length === 0 ||
    curForms.filter(f => f.is_required).every(cf =>
      curRecords.some(r => r.form_code === cf.form_code)
    )

  // SLA
  const sla     = SLA_CFG[app.sla_status]
  const slaDays = app.sla_due_at
    ? Math.ceil((+new Date(app.sla_due_at) - +new Date()) / (1000 * 60 * 60 * 24))
    : null

  // Total filled count across all visible stages
  const totalForms   = visibleStageCodes.reduce((n, sc) => n + (formsByStage[sc] || []).length, 0)
  const totalFilled  = visibleStageCodes.reduce((n, sc) => {
    const recs = recordsByStage[sc] || []
    const fms  = formsByStage[sc] || []
    return n + fms.filter(f => recs.some(r => r.form_code === f.form_code)).length
  }, 0)

  // Handlers for selecting / filling a form
  const handleSelectForm = (formCode, recordId, stageCode, isNew) => {
    const isViewOnly = completedStages.has(stageCode)
    const url = buildFormUrl(formCode, recordId, appId, stageCode, isNew, isViewOnly)
    setSelectedForm({
      key: `${stageCode}__${formCode}`,
      formCode,
      recordId,
      stageCode,
      isNew,
      url,
      isViewOnly,
    })
  }
  const handleFillForm = (formCode, stageCode) => {
    handleSelectForm(formCode, null, stageCode, true)
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-slate-50">

      {/* ══ TOP BAR — App identity ══════════════════════════════════════ */}
      <div className="flex-shrink-0 bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button onClick={() => navigate(-1)}
            className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700 flex-shrink-0">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="h-4 w-px bg-slate-200" />
          <h1 className="text-sm font-bold text-slate-900 truncate">
            {app.application_number || `Application #${app.id}`}
          </h1>
          <span className={`text-xs px-2 py-0.5 rounded-full border font-semibold flex-shrink-0
            ${STATUS_COLORS[app.status] || 'bg-slate-100 text-slate-500 border-slate-200'}`}>
            {app.status}
          </span>
          {sla && slaDays !== null && (
            <span className={`hidden sm:inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-semibold flex-shrink-0 ${sla.bg} ${sla.txt}`}>
              {sla.icon}
              {slaDays < 0 ? `${Math.abs(slaDays)}d over` : `${slaDays}d left`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="hidden md:flex items-center gap-1 text-xs text-slate-400">
            <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">{app.workflow_code}</span>
            <ChevronRight className="h-3 w-3" />
            <strong className="text-slate-600">{app.current_stage_code}</strong>
            {app.next_stage_code && (
              <><ChevronRight className="h-3 w-3" /><span className="text-slate-400">{app.next_stage_code}</span></>
            )}
          </span>
          <button onClick={() => refetch()}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>
      </div>

      {/* ══ SECOND BAR — SLA + Actions + Collapsible Timeline ═══════════ */}
      <div className="flex-shrink-0 bg-white border-b border-slate-200">

        {/* Row: SLA card + stage SLA timer + Action buttons */}
        <div className="px-4 py-2 flex items-center gap-3 flex-wrap">

          {/* SLA card */}
          {sla && slaDays !== null && (
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold flex-shrink-0 ${sla.bg} ${sla.txt}`}>
              {sla.icon}
              <span>{sla.label}</span>
              <span className={`text-lg font-extrabold leading-none ${sla.num}`}>{Math.abs(slaDays)}</span>
              <span className="opacity-70">{slaDays < 0 ? 'days overdue' : 'days left'}</span>
              {app.sla_due_at && (
                <span className="opacity-60 flex items-center gap-0.5">
                  <CalendarDays className="h-2.5 w-2.5" />
                  {new Date(app.sla_due_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                </span>
              )}
            </div>
          )}

          {/* Stage SLA timer */}
          {(() => {
            const tr = (app.tracking || []).find(t => t.stage_code === app.current_stage_code && !t.completed_at)
            if (!tr?.sla_due_at) return null
            const days = Math.ceil((+new Date(tr.sla_due_at) - +new Date()) / (1000 * 60 * 60 * 24))
            return (
              <span className={`flex items-center gap-1 text-xs font-semibold flex-shrink-0
                ${days < 0 ? 'text-red-600' : days <= 2 ? 'text-amber-600' : 'text-green-600'}`}>
                <Timer className="h-3.5 w-3.5" />
                Stage: {days < 0 ? `${Math.abs(days)}d over` : `${days}d left`}
              </span>
            )
          })()}

          {/* Forms progress */}
          <span className="text-xs text-slate-400 flex-shrink-0">
            <span className="font-semibold text-slate-600">{totalFilled}</span>/{totalForms} forms filled
          </span>

          {/* History + Documents + Action buttons — pushed right */}
          <div className="flex items-center gap-1.5 ml-auto flex-shrink-0">
            {/* History button — always visible */}
            <button
              onClick={() => setModal('history')}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold"
              title={t('appdet_workflow_history')}
            >
              <History className="h-3.5 w-3.5" /> History
            </button>

            {/* Documents button — always visible */}
            <button
              onClick={() => setModal('docs')}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold"
              title={t('appdet_upload_documents')}
            >
              <Paperclip className="h-3.5 w-3.5" /> Documents
            </button>

            {/* Fallback submit button when transitions not configured but status allows submitting */}
            {isUserCurrent &&
              (app.status === 'DRAFT' || app.status === 'RETURNED') &&
              (app.available_transitions || []).length === 0 && (
                <button
                  disabled={!allFilled}
                  onClick={() => { setModalTransition(null); setModal('submit') }}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40 bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <Send className="h-3.5 w-3.5" /> Send to Next Stage
                </button>
            )}

            {/* Dynamic transition buttons */}
            {isUserCurrent && (app.available_transitions || []).map(tr => {
              const AC = tr.action_code?.toUpperCase()
              // Any action that has a next stage (except RETURN/REJECT which go backwards)
              // should open SubmitModal so the user picks the next assignee
              const isSubmit = AC === 'SUBMIT' || tr.to_status === 'SUBMITTED' ||
                               (!!tr.to_stage_code && !['RETURN', 'REJECT'].includes(AC))
              const BTN_CFG = {
                SUBMIT:  { cls: 'bg-indigo-600 hover:bg-indigo-700 text-white', icon: <Send className="h-3.5 w-3.5" /> },
                APPROVE: { cls: 'bg-green-600 hover:bg-green-700 text-white',   icon: <CheckCircle className="h-3.5 w-3.5" /> },
                RETURN:  { cls: 'bg-amber-600 hover:bg-amber-700 text-white',   icon: <RotateCcw className="h-3.5 w-3.5" /> },
                REJECT:  { cls: 'bg-red-600 hover:bg-red-700 text-white',       icon: <XCircle className="h-3.5 w-3.5" /> },
                FORWARD: { cls: 'bg-blue-600 hover:bg-blue-700 text-white',     icon: <Send className="h-3.5 w-3.5" /> },
              }
              const b = BTN_CFG[AC] || BTN_CFG.SUBMIT
              return (
                <button
                  key={tr.id ?? tr.action_code}
                  disabled={isSubmit && !allFilled}
                  onClick={() => {
                    setModalTransition(tr)
                    setModal(isSubmit ? 'submit' : AC)
                  }}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40 ${b.cls}`}
                >
                  {b.icon} {tr.action_label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Collapsible Stage Timeline */}
        <div className="border-t border-slate-100">
          <button
            onClick={() => setTimelineOpen(v => !v)}
            className="w-full flex items-center gap-2 px-4 py-1.5 text-left hover:bg-slate-50 transition-colors"
          >
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('appdet_stage_timeline')}</span>
            {timelineOpen ? <ChevronUp className="h-3 w-3 text-slate-300" /> : <ChevronDown className="h-3 w-3 text-slate-300" />}
            {!timelineOpen && (
              <span className="ml-2 flex items-center gap-3">
                {(app.tracking || []).map((t, i) => (
                  <span key={i} className="flex items-center gap-1 text-[10px] text-slate-400">
                    <span className={`w-1.5 h-1.5 rounded-full ${t.completed_at ? 'bg-green-400' : 'bg-indigo-500'}`} />
                    {t.stage_code}
                    {t.action_taken && <span className="opacity-60">({t.action_taken})</span>}
                  </span>
                ))}
              </span>
            )}
          </button>
          {timelineOpen && (
            <div className="px-4 pb-3 flex items-start gap-6 flex-wrap">
              {(app.tracking || []).map((t, i) => (
                <div key={i} className={`flex items-start gap-2 text-xs ${t.completed_at ? 'text-slate-400' : 'text-slate-700 font-medium'}`}>
                  <div className={`mt-1 w-2 h-2 rounded-full flex-shrink-0 ${t.completed_at ? 'bg-green-400' : 'bg-indigo-500 ring-2 ring-indigo-100'}`} />
                  <div>
                    <p className="font-semibold">{t.stage_code}</p>
                    {t.action_taken && <p className="text-[10px] text-slate-400">{t.action_taken}</p>}
                    {t.completed_at && <p className="text-[9px] text-slate-300">{new Date(t.completed_at).toLocaleDateString('en-IN')}</p>}
                    {t.remarks && <p className="text-[10px] text-slate-400 italic max-w-[160px] truncate">"{t.remarks}"</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ══ MAIN CONTENT — Left: all stage forms | Right: inline form ═══ */}
      <div className="flex flex-1 overflow-hidden">

        {/* LEFT — all stages with form cards */}
        <div className="w-72 flex-shrink-0 border-r border-slate-200 bg-white flex flex-col overflow-hidden">

          {/* Header */}
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
            <span className="text-xs font-bold text-slate-700">{t('appdet_forms')}</span>
            <span className="text-[10px] text-slate-400 font-medium">{totalFilled}/{totalForms} filled</span>
          </div>

          {/* Stage groups */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {visibleStageCodes.length === 0 ? (
              <div className="text-center py-8 text-slate-400">
                <FileText className="h-8 w-8 mx-auto mb-2 text-slate-200" />
                <p className="text-xs">{t('appdet_no_stages')}</p>
              </div>
            ) : visibleStageCodes.map(sc => (
              <StageGroup
                key={sc}
                stageCode={sc}
                forms={formsByStage[sc] || []}
                records={recordsByStage[sc] || []}
                isCompleted={completedStages.has(sc)}
                isCurrent={sc === app.current_stage_code}
                canEdit={isUserCurrent && sc === app.current_stage_code}
                selectedFormCode={selectedForm?.key}
                onSelect={(formCode, recordId, stageCode) => handleSelectForm(formCode, recordId, stageCode, false)}
                onFill={handleFillForm}
              />
            ))}
          </div>

          {/* Warn if required forms unfilled at current stage */}
          {!allFilled && isUserCurrent && (
            <div className="px-3 pb-3 flex-shrink-0">
              <p className="text-[10px] text-amber-600 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
                ⚠ Fill required forms before sending
              </p>
            </div>
          )}
        </div>

        {/* RIGHT — inline form iframe */}
        <div className="flex-1 overflow-hidden bg-slate-100 relative">
          {!selectedForm ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3">
              <FileText className="h-12 w-12 text-slate-200" />
              <p className="text-sm font-medium">{t('appdet_select_form')}</p>
              <p className="text-xs text-slate-300">
                {isUserCurrent
                  ? 'Click a form to view or fill it'
                  : 'Click a filled form to view it'
                }
              </p>
            </div>
          ) : (
            <div className="h-full flex flex-col">
              {/* iframe toolbar */}
              <div className="flex-shrink-0 bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm">
                  <FileText className="h-4 w-4 text-indigo-500" />
                  <span className="font-semibold text-slate-800">{fmtName(selectedForm.formCode)}</span>
                  <span className="text-[10px] text-slate-400 font-medium">{selectedForm.stageCode}</span>
                  {selectedForm.isViewOnly && (
                    <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-500 rounded border border-slate-200 font-semibold flex items-center gap-0.5">
                      <Eye className="h-2.5 w-2.5" /> View Only
                    </span>
                  )}
                  {selectedForm.isNew && (
                    <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded border border-amber-200 font-semibold">New</span>
                  )}
                  {!selectedForm.isNew && !selectedForm.isViewOnly && (
                    <span className="text-[10px] text-slate-400">Record #{selectedForm.recordId}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      qc.invalidateQueries({ queryKey: ['application', appId] })
                      setSelectedForm(null)
                    }}
                    className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                  >
                    Done / Refresh
                  </button>
                  <button onClick={() => setSelectedForm(null)} className="text-slate-400 hover:text-slate-600">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {/* The form itself */}
              <iframe
                key={selectedForm.url}
                src={selectedForm.url}
                className="flex-1 w-full border-none"
                title={fmtName(selectedForm.formCode)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      {modal === 'submit' && (
        <SubmitModal
          app={app}
          onClose={() => { setModal(null); setModalTransition(null) }}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ['application', appId] })
            qc.invalidateQueries({ queryKey: ['my-inbox'] })
            setSelectedForm(null)
          }}
        />
      )}
      {['APPROVE','RETURN','REJECT','FORWARD'].includes(modal) && (
        <ActionModal
          app={app}
          action={modal}
          requiresRemarks={modalTransition?.requires_remarks ?? false}
          onClose={() => { setModal(null); setModalTransition(null) }}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ['application', appId] })
            qc.invalidateQueries({ queryKey: ['my-inbox'] })
            setSelectedForm(null)
          }}
        />
      )}
      {modal === 'history' && (
        <WorkflowHistoryModal
          app={app}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'docs' && (
        <DocsDrawer
          app={app}
          formsByStage={formsByStage}
          recordsByStage={recordsByStage}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
