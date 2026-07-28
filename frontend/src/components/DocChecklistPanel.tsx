import React, { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Upload, Trash2, CheckCircle2, XCircle, AlertCircle,
  Clock, FileText, RefreshCw, ShieldCheck, X,
} from 'lucide-react'
import {
  getChecklistRules, listUploads, uploadDocument, deleteUpload,
} from '../core/api/docChecklistApi'
import { DocFileButton } from './DocFileButton'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STAGE_COLORS = {
  DRAFT:     'bg-blue-100 text-blue-700',
  SUBMITTED: 'bg-amber-100 text-amber-700',
  VERIFIED:  'bg-indigo-100 text-indigo-700',
  APPROVED:  'bg-green-100 text-green-700',
  RETURNED:  'bg-orange-100 text-orange-700',
  REJECTED:  'bg-red-100 text-red-700',
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmtSize(bytes) {
  if (!bytes && bytes !== 0) return '—'
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`
}

function buildAccept(allowedTypes) {
  if (!allowedTypes || allowedTypes.length === 0) return undefined
  return allowedTypes.map(t => (t.startsWith('.') ? t : `.${t}`)).join(',')
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function StageBadge({ stage }) {
  const cls = STAGE_COLORS[stage] ?? 'bg-slate-100 text-slate-600'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {stage} stage
    </span>
  )
}

function VerificationBadge({ status, remarks }) {
  if (status === 'ACCEPTED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
        <CheckCircle2 className="h-3.5 w-3.5" /> Verified
      </span>
    )
  }
  if (status === 'REJECTED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
        <XCircle className="h-3.5 w-3.5" /> Rejected
        {remarks && <span className="text-red-500 font-normal">— {remarks}</span>}
      </span>
    )
  }
  // PENDING or anything else
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
      <Clock className="h-3.5 w-3.5" /> Pending review
    </span>
  )
}

function SkeletonCard() {
  return (
    <div className="rounded-lg border border-slate-200 overflow-hidden animate-pulse">
      <div className="flex">
        <div className="w-1 bg-slate-200 flex-shrink-0" />
        <div className="flex-1 p-4 space-y-3">
          <div className="h-4 bg-slate-200 rounded w-1/2" />
          <div className="h-3 bg-slate-100 rounded w-3/4" />
          <div className="flex gap-2">
            <div className="h-5 bg-slate-100 rounded w-12" />
            <div className="h-5 bg-slate-100 rounded w-12" />
          </div>
          <div className="h-8 bg-slate-100 rounded w-full" />
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// RuleCard — one checklist item
// ---------------------------------------------------------------------------

function RuleCard({ rule, upload, readOnly, tableCode, recordId, docTypeCode, onUploadDone, pendingFile, onPendingFile }: any) {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<any>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<any>(null)
  const [deleting, setDeleting] = useState(false)

  const stripColor = rule.is_mandatory ? 'bg-red-400' : 'bg-slate-300'
  const maxBytes   = (rule.max_size_mb ?? 10) * 1024 * 1024

  async function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''   // reset so same file can be re-selected after delete

    if (file.size > maxBytes) {
      setError(`Too large. Max ${rule.max_size_mb ?? 10}MB`)
      return
    }
    setError(null)

    // Pre-save: stage the file locally instead of uploading
    if (!recordId && onPendingFile) {
      onPendingFile(file)
      return
    }

    setUploading(true)
    try {
      await uploadDocument(tableCode, recordId, rule.id, file, undefined, docTypeCode)
      queryClient.invalidateQueries({ queryKey: ['docUploads', tableCode, recordId] })
      onUploadDone?.()
    } catch (err) {
      const msg = err?.response?.data?.detail ?? 'Upload failed. Please try again.'
      setError(msg)
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete() {
    if (!upload) return
    setDeleting(true)
    try {
      await deleteUpload(upload.id)
      queryClient.invalidateQueries({ queryKey: ['docUploads', tableCode, recordId] })
      onUploadDone?.()
    } catch {
      setError('Delete failed. Please try again.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 overflow-hidden bg-white shadow-sm hover:shadow transition-shadow">
      <div className="flex">
        {/* Left mandatory strip */}
        <div className={`w-1 flex-shrink-0 ${stripColor}`} />

        {/* Card body */}
        <div className="flex-1 p-4 space-y-3">
          {/* Top row */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-800 text-sm leading-tight flex-1 min-w-0">
              {rule.document_name}
            </span>
            {rule.is_mandatory ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 flex-shrink-0">
                Mandatory
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 flex-shrink-0">
                Optional
              </span>
            )}
            {rule.applicable_stage && rule.applicable_stage !== 'ALL' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium flex-shrink-0 bg-slate-100 text-slate-500 border border-slate-200">
                <Clock className="h-3 w-3" /> At {rule.applicable_stage}
              </span>
            )}
          </div>

          {/* Description */}
          {rule.description && (
            <p className="text-xs text-slate-500 leading-relaxed">{rule.description}</p>
          )}

          {/* Allowed types + max size */}
          <div className="flex flex-wrap items-center gap-2">
            {(rule.allowed_types ?? []).map(t => (
              <span key={t} className="px-1.5 py-0.5 rounded text-xs bg-slate-100 text-slate-600 font-mono">
                {t.startsWith('.') ? t : `.${t}`}
              </span>
            ))}
            {rule.max_size_mb && (
              <span className="text-xs text-slate-400 ml-auto">Max {rule.max_size_mb}MB</span>
            )}
          </div>

          {/* Upload area */}
          {upload ? (
            /* ---- Case C: uploaded to server ---- */
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5 space-y-2">
              {/* File info row */}
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-slate-400 flex-shrink-0" />
                <span className="text-xs font-medium text-slate-700 truncate flex-1 min-w-0">
                  {upload.original_name}
                </span>
                {upload.file_size && (
                  <span className="text-xs text-slate-400 flex-shrink-0">
                    {fmtSize(upload.file_size)}
                  </span>
                )}
              </div>

              {/* Verification badge */}
              <VerificationBadge
                status={upload.verification_status}
                remarks={upload.verification_remarks}
              />

              {/* Action buttons */}
              <div className="flex items-center gap-2 pt-1">
                <DocFileButton upload={upload} />

                {!readOnly && upload.verification_status !== 'ACCEPTED' && (
                  <button
                    onClick={handleDelete}
                    disabled={deleting}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-white border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deleting ? 'Deleting…' : 'Delete'}
                  </button>
                )}
              </div>
            </div>
          ) : pendingFile ? (
            /* ---- Case B: staged before save ---- */
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-amber-500 flex-shrink-0" />
                <span className="text-xs font-medium text-amber-700 truncate flex-1 min-w-0">{pendingFile.name}</span>
                <span className="text-[10px] font-semibold text-amber-600 bg-amber-100 px-1.5 py-0.5 rounded-full flex-shrink-0">Queued</span>
                {!readOnly && (
                  <button onClick={() => onPendingFile?.(null)} className="text-slate-400 hover:text-red-500 transition-colors flex-shrink-0">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-amber-600 mt-1.5">Will upload when you save the form</p>
            </div>
          ) : (
            /* ---- Case A: no upload ---- */
            <div>
              {!readOnly ? (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={buildAccept(rule.allowed_types)}
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border-2 border-dashed border-slate-300 text-slate-500 hover:border-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 transition-colors text-xs font-medium"
                  >
                    {uploading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" /> Uploading…
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" /> Click to upload
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">No document uploaded</p>
              )}
            </div>
          )}

          {/* Inline error */}
          {error && (
            <p className="text-xs text-red-600 flex items-center gap-1">
              <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" /> {error}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// SummaryBar
// ---------------------------------------------------------------------------

function SummaryBar({ mandatoryCount, uploadedCount }) {
  const allDone = mandatoryCount > 0 && uploadedCount >= mandatoryCount
  const missing = mandatoryCount - uploadedCount
  const pct     = mandatoryCount > 0 ? Math.round((uploadedCount / mandatoryCount) * 100) : 0

  const barColor  = allDone ? 'bg-green-500' : uploadedCount > 0 ? 'bg-amber-400' : 'bg-red-400'
  const textColor = allDone ? 'text-green-700' : uploadedCount > 0 ? 'text-amber-700' : 'text-red-700'
  const bgColor   = allDone ? 'bg-green-50 border-green-200' : uploadedCount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200'

  return (
    <div className={`rounded-lg border px-4 py-3 space-y-2 ${bgColor}`}>
      {/* Label row */}
      <div className="flex items-center justify-between">
        <span className={`text-xs font-semibold ${textColor}`}>
          {uploadedCount} / {mandatoryCount} mandatory docs uploaded
        </span>
        {allDone ? (
          <span className={`inline-flex items-center gap-1 text-xs font-medium ${textColor}`}>
            <CheckCircle2 className="h-4 w-4" /> All required documents uploaded
          </span>
        ) : (
          <span className={`inline-flex items-center gap-1 text-xs font-medium ${textColor}`}>
            <AlertCircle className="h-4 w-4" /> {missing} mandatory document{missing !== 1 ? 's' : ''} missing
          </span>
        )}
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 rounded-full bg-white/60 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// GroupHeader — shown above rules that belong to a group
// ---------------------------------------------------------------------------

function GroupHeader({ groupName, policy, satisfied }) {
  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold mb-1 ${
      satisfied ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-amber-50 text-amber-700 border border-amber-100'
    }`}>
      <span className="flex-1">{groupName}</span>
      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-white/70 border border-current/20">
        {policy === 'ANY_ONE' ? 'Upload any one' : 'All required'}
      </span>
      {satisfied
        ? <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
        : <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// DocChecklistPanel (main export)
// ---------------------------------------------------------------------------

const _EMPTY_PENDING: any = {}   // stable reference so an omitted prop doesn't change every render

export function DocChecklistPanel({ tableCode, recordId, currentStage, readOnly = false, docTypeCode, hideHeader = false, pendingFiles = _EMPTY_PENDING, onPendingFile, onMandatoryStatus }: any) {
  const {
    data: rules = [],
    isLoading: loadingRules,
    refetch: refetchRules,
  } = useQuery({
    queryKey: ['docChecklistRules', tableCode, currentStage],
    queryFn: () => getChecklistRules(tableCode, currentStage),
    enabled: !!tableCode,
  })

  const {
    data: uploads = [],
    isLoading: loadingUploads,
    refetch: refetchUploads,
  } = useQuery({
    queryKey: ['docUploads', tableCode, recordId],
    queryFn: () => listUploads(tableCode, recordId),
    enabled: !!tableCode && !!recordId,
  })

  const isLoading = loadingRules || loadingUploads

  const uploadForRule = (ruleId) => uploads.find(u => u.checklist_id === ruleId)

  // Build group map: { groupName -> { policy, rules[] } }
  const groupMap: any = {}
  const standalone: any[] = []
  rules.forEach(r => {
    if (r.group_name) {
      if (!groupMap[r.group_name]) groupMap[r.group_name] = { policy: r.group_policy || 'ALL', rules: [] }
      groupMap[r.group_name].rules.push(r)
    } else {
      standalone.push(r)
    }
  })
  const groupNames = Object.keys(groupMap)

  // Count mandatory / uploaded across all rules for the summary bar
  const mandatory = rules.filter(r => r.is_mandatory)
  const mandatoryUploaded = mandatory.filter(r => {
    const u = uploadForRule(r.id)
    if (u && u.verification_status !== 'REJECTED') return true
    if (!recordId && pendingFiles[r.id]) return true
    return false
  }).length

  // Notify parent of mandatory coverage — only when the value actually changes,
  // so an unstable prop reference can't trigger an infinite setState loop.
  const _lastStatusRef = React.useRef<any>(null)
  React.useEffect(() => {
    if (!onMandatoryStatus) return
    const missingRules = mandatory.filter(r => {
      const u = uploadForRule(r.id)
      if (u && u.verification_status !== 'REJECTED') return false
      if (!recordId && pendingFiles[r.id]) return false
      return true
    })
    const next = {
      ok: missingRules.length === 0,
      missing: missingRules.length,
      names: missingRules.map(r => r.document_name),
    }
    const sig = JSON.stringify(next)
    if (_lastStatusRef.current === sig) return  // no change → don't update parent
    _lastStatusRef.current = sig
    onMandatoryStatus(next)
  }, [rules, uploads, pendingFiles, recordId]) // eslint-disable-line

  const isGroupSatisfied = (g) => {
    if (g.policy === 'ANY_ONE') {
      return g.rules.some(r => { const u = uploadForRule(r.id); return u && u.verification_status !== 'REJECTED' })
    }
    return g.rules.filter(r => r.is_mandatory).every(r => { const u = uploadForRule(r.id); return u && u.verification_status !== 'REJECTED' })
  }

  function handleRefresh() { refetchRules(); refetchUploads() }

  return (
    <div className="flex flex-col">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      {!hideHeader && (
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50 to-violet-50">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-indigo-100 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="h-5 w-5 text-indigo-600" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-800 text-sm leading-snug">Required Documents</h2>
              {currentStage && (
                <div className="mt-0.5"><StageBadge stage={currentStage} /></div>
              )}
            </div>
          </div>
          <button onClick={handleRefresh}
            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white/80 transition-colors" title="Refresh">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── Content ────────────────────────────────────────────────────────── */}
      <div className="p-5 flex flex-col gap-4">
        {/* New-record notice */}
        {!recordId && rules.length > 0 && (
          <div className="flex items-start gap-2.5 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
            <AlertCircle className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-blue-700 leading-relaxed">
              You can queue documents now. They will be uploaded automatically when you save the form.
            </p>
          </div>
        )}

        {isLoading && <div className="grid grid-cols-2 gap-3"><SkeletonCard /><SkeletonCard /></div>}

        {!isLoading && rules.length === 0 && (
          <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
            <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center">
              <FileText className="h-6 w-6 text-slate-400" />
            </div>
            <p className="text-sm font-medium text-slate-500">No document requirements configured</p>
          </div>
        )}

        {!isLoading && rules.length > 0 && (
          <>
            {mandatory.length > 0 && (recordId || Object.keys(pendingFiles).length > 0) && (
              <SummaryBar mandatoryCount={mandatory.length} uploadedCount={mandatoryUploaded} />
            )}

            <div className="space-y-4 overflow-y-auto max-h-[calc(100vh-320px)] pr-0.5">
              {/* Grouped rules */}
              {groupNames.map(gName => {
                const g = groupMap[gName]
                const satisfied = isGroupSatisfied(g)
                return (
                  <div key={gName}>
                    <GroupHeader groupName={gName} policy={g.policy} satisfied={satisfied} />
                    <div className="grid grid-cols-2 gap-3 pl-1 border-l-2 border-slate-100 ml-1 mt-2">
                      {g.rules.map(rule => (
                        <RuleCard key={rule.id} rule={rule} upload={uploadForRule(rule.id)}
                          readOnly={readOnly} tableCode={tableCode} recordId={recordId} docTypeCode={docTypeCode}
                          pendingFile={pendingFiles[rule.id] ?? null}
                          onPendingFile={(file) => onPendingFile?.(rule.id, file)} />
                      ))}
                    </div>
                  </div>
                )
              })}

              {/* Standalone rules */}
              {standalone.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {standalone.map(rule => (
                    <RuleCard key={rule.id} rule={rule} upload={uploadForRule(rule.id)}
                      readOnly={readOnly} tableCode={tableCode} recordId={recordId} docTypeCode={docTypeCode}
                      pendingFile={pendingFiles[rule.id] ?? null}
                      onPendingFile={(file) => onPendingFile?.(rule.id, file)} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default DocChecklistPanel

// ---------------------------------------------------------------------------
// useDocChecklistStatus — derive status for blocking form submission
// ---------------------------------------------------------------------------

/**
 * Returns { ok, missing, mandatoryCount, uploadedCount }
 * ok = true when all mandatory documents have a non-REJECTED upload.
 */
export function useDocChecklistStatus({ tableCode, recordId, currentStage }) {
  const { data: rules = [] } = useQuery({
    queryKey: ['docChecklistRules', tableCode, currentStage],
    queryFn: () => getChecklistRules(tableCode, currentStage),
    enabled: !!tableCode,
  })

  const { data: uploads = [] } = useQuery({
    queryKey: ['docUploads', tableCode, recordId],
    queryFn: () => listUploads(tableCode, recordId),
    enabled: !!tableCode && !!recordId,
  })

  const uploadForRule = (ruleId) => uploads.find(u => u.checklist_id === ruleId)

  // Build groups
  const groupMap: any = {}
  const standalone: any[] = []
  rules.forEach(r => {
    if (r.group_name) {
      if (!groupMap[r.group_name]) groupMap[r.group_name] = { policy: r.group_policy || 'ALL', rules: [] }
      groupMap[r.group_name].rules.push(r)
    } else {
      standalone.push(r)
    }
  })

  let missing = 0
  let mandatoryCount = 0
  let uploadedCount = 0

  // Check groups
  Object.values(groupMap).forEach((g: any) => {
    if (g.policy === 'ANY_ONE') {
      mandatoryCount += 1
      const hasAny = g.rules.some(r => { const u = uploadForRule(r.id); return u && u.verification_status !== 'REJECTED' })
      if (hasAny) uploadedCount += 1; else missing += 1
    } else {
      g.rules.filter(r => r.is_mandatory).forEach(r => {
        mandatoryCount += 1
        const u = uploadForRule(r.id)
        if (u && u.verification_status !== 'REJECTED') uploadedCount += 1; else missing += 1
      })
    }
  })

  // Check standalone mandatory
  standalone.filter(r => r.is_mandatory).forEach(r => {
    mandatoryCount += 1
    const u = uploadForRule(r.id)
    if (u && u.verification_status !== 'REJECTED') uploadedCount += 1; else missing += 1
  })

  const ok = missing === 0

  return { ok, missing, mandatoryCount, uploadedCount }
}
