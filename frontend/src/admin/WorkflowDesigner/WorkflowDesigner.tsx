/**
 * Workflow Designer — 3-column layout
 *
 * Col 1  Workflow list (cfg_workflows)
 * Col 2  Stage settings — reorderable, on/off toggle
 * Col 3  Form Assignments matrix + Transitions (tabbed)
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  GitBranch, Plus, Trash2, X, Loader2, Check, Search,
  AlertTriangle, ChevronRight, Layers, FileText, Clock,
  Settings2, AlertCircle, ToggleLeft, ToggleRight, Edit2,
  ChevronUp, ChevronDown, ListOrdered, LayoutGrid,
} from 'lucide-react'
import { toast } from 'sonner'
import client from '../../core/api/client'

/** Safely extract a human-readable string from an axios error. */
function errMsg(e, fallback = 'Request failed') {
  const d = e?.response?.data?.detail
  if (!d) return e?.message || fallback
  if (typeof d === 'string') return d
  if (Array.isArray(d)) return d.map(x => x.msg || JSON.stringify(x)).join('; ')
  return fallback
}

// ─── API ─────────────────────────────────────────────────────────────────────
const api = {
  listWorkflows:      ()             => client.get('/workflow-admin/workflows').then(r => r.data),
  createWorkflow:     (d)            => client.post('/workflow-admin/workflows', d).then(r => r.data),
  updateWorkflow:     (code, d)      => client.put(`/workflow-admin/workflows/${code}`, d).then(r => r.data),
  deleteWorkflow:     (code)         => client.delete(`/workflow-admin/workflows/${code}`),
  getWorkflowStages:  (code)         => client.get(`/workflow-admin/workflows/${code}/stages`).then(r => r.data),
  setWorkflowStages:  (code, d)      => client.put(`/workflow-admin/workflows/${code}/stages`, d).then(r => r.data),
  seedGlobalDefaults: ()             => client.post('/workflow-admin/workflows/GLOBAL/seed-defaults').then(r => r.data),
  getFormAssignments: (code)         => client.get(`/workflow-admin/workflows/${code}/form-assignments`).then(r => r.data),
  setFormAssignments: (code, d)      => client.put(`/workflow-admin/workflows/${code}/form-assignments`, d).then(r => r.data),
  listTransitions:    (code)         => client.get(`/workflow-admin/workflows/${code}/transitions`).then(r => r.data),
  addTransition:      (code, d)      => client.post(`/workflow-admin/workflows/${code}/transitions`, d).then(r => r.data),
  updateTransition:   (code, id, d)  => client.put(`/workflow-admin/workflows/${code}/transitions/${id}`, d).then(r => r.data),
  deleteTransition:   (code, id)     => client.delete(`/workflow-admin/workflows/${code}/transitions/${id}`),
  listRoles:          ()             => client.get('/workflow-admin/available-roles').then(r => r.data),
  notifEvents:        ()             => client.get('/notif/admin/events').then(r => r.data),
  getStageActions:    (wfCode)       => client.get('/workflow-admin/stage-actions', { params: { workflow_code: wfCode } }).then(r => r.data),
  setStageActions:    (wfCode, d)    => client.put('/workflow-admin/stage-actions', d, { params: { workflow_code: wfCode } }).then(r => r.data),
  getStageSla:        (wfCode, sc)   => client.get(`/workflow-admin/workflows/${wfCode}/stages/${sc}/sla`).then(r => r.data),
  setStageSla:        (wfCode, sc, d) => client.put(`/workflow-admin/workflows/${wfCode}/stages/${sc}/sla`, d).then(r => r.data),
}

const ACTION_SUGGESTIONS  = ['SUBMIT', 'VERIFY', 'APPROVE', 'RETURN', 'REJECT', 'CANCEL']
const STATUS_SUGGESTIONS  = ['DRAFT', 'SUBMITTED', 'VERIFIED', 'APPROVED', 'RETURNED', 'REJECTED', 'CANCELLED']

// ─── Helpers ─────────────────────────────────────────────────────────────────
function SuggestInput({ id, value, onChange, suggestions, placeholder, required, className }: any) {
  return (
    <>
      <input id={id} list={`${id}-list`} value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} required={required} className={className || 'input'} />
      <datalist id={`${id}-list`}>
        {suggestions.map(s => <option key={s} value={s} />)}
      </datalist>
    </>
  )
}

function groupByModule(forms) {
  return forms.reduce((acc, f) => {
    const m = f.module_code || 'Other'
    if (!acc[m]) acc[m] = []
    acc[m].push(f)
    return acc
  }, {})
}

// ── Premium modal backdrop ──
const BACKDROP = {
  position: 'fixed', inset: 0, zIndex: 50,
  display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
  background: 'rgba(15,14,28,0.7)', backdropFilter: 'blur(4px)',
} as any

// ── Premium modal header gradient (indigo) ──
const MODAL_HEADER_INDIGO = {
  background: 'linear-gradient(135deg, #4338ca 0%, #6366f1 60%, #8b5cf6 100%)',
}
const MODAL_HEADER_RED = {
  background: 'linear-gradient(135deg, #dc2626 0%, #b91c1c 100%)',
}
const MODAL_HEADER_AMBER = {
  background: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
}

// ══════════════════════════════════════════════════════════════════════════════
// COLUMN 1 — WORKFLOW LIST
// ══════════════════════════════════════════════════════════════════════════════

function NewWorkflowModal({ onClose, onCreated }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    workflow_code:      '',
    workflow_name:      '',
    initial_status:     'DRAFT',
    copy_from_workflow: 'GLOBAL',
    inbox_mode:         false,
  })
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const { data: existingWorkflows = [] } = useQuery({
    queryKey: ['wfd-workflows'],
    queryFn:  api.listWorkflows,
  })

  const mutation = useMutation({
    mutationFn: (data: any) => api.createWorkflow({
      workflow_code:      data.workflow_code,
      workflow_name:      data.workflow_name,
      initial_status:     data.initial_status,
      copy_from_workflow: data.copy_from_workflow || null,
      inbox_mode:         data.inbox_mode,
    }),
    onSuccess: (data) => {
      const msg = data.copied_from
        ? `"${data.workflow_name}" created — copied ${data.cloned_transitions} transitions + ${data.cloned_stages} stages from ${data.copied_from}`
        : `"${data.workflow_name}" created — blank workflow`
      toast.success(msg)
      qc.invalidateQueries({ queryKey: ['wfd-workflows'] })
      onCreated(data.workflow_code)
      onClose()
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to create workflow')),
  })

  const selectedSource = existingWorkflows.find(w => w.workflow_code === form.copy_from_workflow)

  return (
    <div style={{ ...BACKDROP, alignItems: 'center' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden mx-4"
        style={{ boxShadow: '0 25px 60px rgba(0,0,0,0.4)' }}>
        {/* Gradient header */}
        <div className="flex items-center justify-between px-5 py-4" style={MODAL_HEADER_INDIGO}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(255,255,255,0.2)' }}>
              <GitBranch className="h-4 w-4 text-white" />
            </div>
            <h3 className="font-bold text-white text-base">New Workflow</h3>
          </div>
          <button onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-all"
            style={{ color: 'rgba(255,255,255,0.7)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
            onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={e => { e.preventDefault(); mutation.mutate(form) }} className="p-5 space-y-4">
          <div>
            <label className="label">Workflow Code *</label>
            <input className="input font-mono" value={form.workflow_code}
              onChange={e => set('workflow_code', e.target.value.toUpperCase())}
              placeholder="e.g. PROCUREMENT_WF" required />
            <p className="text-xs text-slate-400 mt-1">Uppercase, underscores only. Cannot be changed later.</p>
          </div>
          <div>
            <label className="label">Workflow Name *</label>
            <input className="input" value={form.workflow_name}
              onChange={e => set('workflow_name', e.target.value)}
              placeholder="e.g. Procurement Approval" required />
          </div>
          <div>
            <label className="label">Initial Status</label>
            <SuggestInput id="nw-init" value={form.initial_status}
              onChange={v => set('initial_status', v)} suggestions={STATUS_SUGGESTIONS} placeholder="DRAFT" />
          </div>

          <div>
            <label className="flex items-center gap-3 cursor-pointer">
              <div onClick={() => set('inbox_mode', !form.inbox_mode)}
                className={`relative inline-flex items-center w-10 h-6 rounded-full transition-colors flex-shrink-0
                  ${form.inbox_mode ? 'bg-indigo-600' : 'bg-slate-200'}`}>
                <span className={`absolute w-4 h-4 bg-white rounded-full shadow transition-transform
                  ${form.inbox_mode ? 'translate-x-5' : 'translate-x-1'}`} />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-700">Inbox Mode</p>
                <p className="text-xs text-slate-400">Applications are submitted as a unit — assigned via inbox.</p>
              </div>
            </label>
          </div>

          <div>
            <label className="label">Copy Stages &amp; Transitions From</label>
            <select className="input" value={form.copy_from_workflow}
              onChange={e => set('copy_from_workflow', e.target.value)}>
              <option value="">— Start blank —</option>
              {existingWorkflows.map(wf => (
                <option key={wf.workflow_code} value={wf.workflow_code}>
                  {wf.workflow_name} ({wf.workflow_code})
                  {wf.transition_count != null ? ` — ${wf.transition_count} transitions` : ''}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-400 mt-1">
              {form.copy_from_workflow
                ? <>Stages and transitions from <strong className="text-slate-600">{selectedSource?.workflow_name ?? form.copy_from_workflow}</strong> will be copied as a starting point.</>
                : 'No stages or transitions will be copied. Set them up from scratch.'}
            </p>
          </div>

          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg, #6366f1, #4338ca)', boxShadow: '0 4px 12px rgba(99,102,241,0.35)' }}>
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function EditWorkflowModal({ workflow, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    workflow_name: workflow.workflow_name,
    inbox_mode: workflow.inbox_mode ?? false,
  })

  const mutation = useMutation({
    mutationFn: () => api.updateWorkflow(workflow.workflow_code, form),
    onSuccess: () => {
      toast.success('Workflow updated')
      qc.invalidateQueries({ queryKey: ['wfd-workflows'] })
      onClose()
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to update')),
  })

  return (
    <div style={{ ...BACKDROP, alignItems: 'center' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden mx-4"
        style={{ boxShadow: '0 25px 60px rgba(0,0,0,0.4)' }}>
        <div className="flex items-center justify-between px-5 py-4" style={MODAL_HEADER_INDIGO}>
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ background: 'rgba(255,255,255,0.2)' }}>
              <Edit2 className="h-3.5 w-3.5 text-white" />
            </div>
            <h3 className="font-bold text-white">Edit Workflow</h3>
          </div>
          <button onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center"
            style={{ color: 'rgba(255,255,255,0.7)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
            onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="label">Workflow Name *</label>
            <input className="input" value={form.workflow_name}
              onChange={e => setForm(p => ({ ...p, workflow_name: e.target.value }))} required />
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <div onClick={() => setForm(p => ({ ...p, inbox_mode: !p.inbox_mode }))}
              className={`relative inline-flex items-center w-10 h-6 rounded-full transition-colors flex-shrink-0
                ${form.inbox_mode ? 'bg-indigo-600' : 'bg-slate-200'}`}>
              <span className={`absolute w-4 h-4 bg-white rounded-full shadow transition-transform
                ${form.inbox_mode ? 'translate-x-5' : 'translate-x-1'}`} />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-700">Inbox Mode</p>
              <p className="text-xs text-slate-400">Application-based workflow with user inbox</p>
            </div>
          </label>
          <div className="flex gap-2 justify-end pt-2">
            <button onClick={onClose} className="btn-secondary">Cancel</button>
            <button onClick={() => mutation.mutate()} disabled={mutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg, #6366f1, #4338ca)', boxShadow: '0 4px 12px rgba(99,102,241,0.3)' }}>
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function WorkflowColumn({ selectedCode, onSelect }) {
  const qc = useQueryClient()
  const [showNew, setShowNew]             = useState(false)
  const [editWorkflow, setEditWorkflow]   = useState<any>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<any>(null)

  const { data: workflows = [], isLoading } = useQuery({
    queryKey: ['wfd-workflows'],
    queryFn:  api.listWorkflows,
  })

  const deleteMutation = useMutation({
    mutationFn: (code: any) => api.deleteWorkflow(code),
    onSuccess: (_, code) => {
      qc.invalidateQueries({ queryKey: ['wfd-workflows'] })
      if (selectedCode === code) onSelect(null)
      setDeleteConfirm(null)
      toast.success('Workflow deleted')
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to delete workflow')),
  })

  return (
    <div className="w-56 flex-shrink-0 flex flex-col h-full overflow-hidden"
      style={{
        background: 'linear-gradient(160deg, #0f172a 0%, #1e2d50 55%, #243668 100%)',
        borderRight: '1px solid rgba(99,102,241,0.22)',
        boxShadow: '4px 0 24px rgba(0,0,0,0.25)',
      }}>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 flex-shrink-0 relative"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.18)', background: 'rgba(99,102,241,0.06)' }}>
        {/* Subtle glow */}
        <div className="absolute inset-0 pointer-events-none"
          style={{ background: 'radial-gradient(ellipse at top left, rgba(99,102,241,0.12), transparent 70%)' }} />
        <div className="relative flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 4px 12px rgba(99,102,241,0.5)' }}>
            <GitBranch className="h-3.5 w-3.5 text-white" />
          </div>
          <div>
            <span className="text-sm font-bold text-white">Workflows</span>
            <p className="text-[9px] font-semibold uppercase tracking-wider" style={{ color: 'rgba(165,180,252,0.5)' }}>Select to configure</p>
          </div>
        </div>
        <button onClick={() => setShowNew(true)}
          className="relative w-7 h-7 rounded-lg flex items-center justify-center transition-all"
          style={{ color: 'rgba(165,180,252,0.6)', background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.2)' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(99,102,241,0.28)'; e.currentTarget.style.color = '#a5b4fc' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(99,102,241,0.12)'; e.currentTarget.style.color = 'rgba(165,180,252,0.6)' }}
          title="New workflow">
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto py-2 space-y-0.5 px-2"
        style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(99,102,241,0.25) transparent' }}>
        {isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} /></div>
        ) : workflows.length === 0 ? (
          <div className="flex flex-col items-center py-8 gap-2">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(99,102,241,0.12)' }}>
              <GitBranch className="h-5 w-5" style={{ color: 'rgba(165,180,252,0.4)' }} />
            </div>
            <p className="text-xs text-center" style={{ color: 'rgba(148,163,184,0.4)' }}>No workflows yet</p>
          </div>
        ) : workflows.map(wf => {
          const active = selectedCode === wf.workflow_code
          return (
            <div key={wf.workflow_code}
              onClick={() => onSelect(wf.workflow_code)}
              className="group flex items-start gap-2 px-3 py-2.5 rounded-xl cursor-pointer transition-all"
              style={active ? {
                background: 'linear-gradient(135deg, rgba(99,102,241,0.3), rgba(139,92,246,0.18))',
                boxShadow: 'inset 3px 0 0 #818cf8, 0 2px 8px rgba(99,102,241,0.15)',
                border: '1px solid rgba(99,102,241,0.25)',
              } : { border: '1px solid transparent' }}
              onMouseEnter={e => { if (!active) { e.currentTarget.style.background = 'rgba(99,102,241,0.1)'; e.currentTarget.style.borderColor = 'rgba(99,102,241,0.15)' } }}
              onMouseLeave={e => { if (!active) { e.currentTarget.style.background = ''; e.currentTarget.style.borderColor = 'transparent' } }}>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold leading-tight truncate"
                  style={{ color: active ? '#e0e7ff' : 'rgba(203,213,225,0.85)' }}>
                  {wf.workflow_name}
                </p>
                <code className="text-[10px]" style={{ color: active ? 'rgba(165,180,252,0.65)' : 'rgba(100,116,139,0.7)' }}>
                  {wf.workflow_code}
                </code>
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  {wf.transition_count != null && (
                    <span className="text-[10px]" style={{ color: active ? 'rgba(199,210,254,0.7)' : 'rgba(100,116,139,0.6)' }}>
                      {wf.transition_count} transitions
                    </span>
                  )}
                  {wf.inbox_mode && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded border font-bold"
                      style={active
                        ? { background: 'rgba(99,102,241,0.4)', borderColor: 'rgba(99,102,241,0.6)', color: '#c7d2fe' }
                        : { background: 'rgba(99,102,241,0.1)', borderColor: 'rgba(99,102,241,0.25)', color: '#818cf8' }}>
                      INBOX
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 mt-0.5">
                <button onClick={e => { e.stopPropagation(); setEditWorkflow(wf) }}
                  className="p-1 rounded transition-colors"
                  style={{ color: 'rgba(100,116,139,0.6)' }}
                  onMouseEnter={e => e.currentTarget.style.color = '#a5b4fc'}
                  onMouseLeave={e => e.currentTarget.style.color = 'rgba(100,116,139,0.6)'}
                  title="Edit">
                  <Edit2 className="h-3.5 w-3.5" />
                </button>
                {wf.workflow_code !== 'GLOBAL' && (
                  <button onClick={e => { e.stopPropagation(); setDeleteConfirm(wf) }}
                    className="p-1 rounded transition-colors"
                    style={{ color: 'rgba(100,116,139,0.6)' }}
                    onMouseEnter={e => e.currentTarget.style.color = '#f87171'}
                    onMouseLeave={e => e.currentTarget.style.color = 'rgba(100,116,139,0.6)'}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {showNew && <NewWorkflowModal onClose={() => setShowNew(false)} onCreated={onSelect} />}
      {editWorkflow && <EditWorkflowModal workflow={editWorkflow} onClose={() => setEditWorkflow(null)} />}

      {deleteConfirm && (
        <div style={{ ...BACKDROP, alignItems: 'center' }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden mx-4">
            <div className="flex items-center gap-3 px-5 py-4" style={MODAL_HEADER_RED}>
              <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(255,255,255,0.2)' }}>
                <AlertTriangle className="h-4 w-4 text-white" />
              </div>
              <div>
                <p className="font-bold text-white">Delete workflow?</p>
                <p className="text-xs text-red-200 mt-0.5">{deleteConfirm.workflow_name}</p>
              </div>
            </div>
            <div className="p-5">
              <p className="text-sm text-slate-600 mb-4">
                All transitions will be permanently deleted. This cannot be undone.
              </p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setDeleteConfirm(null)} className="btn-secondary">Cancel</button>
                <button onClick={() => deleteMutation.mutate(deleteConfirm.workflow_code)}
                  disabled={deleteMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white"
                  style={{ background: 'linear-gradient(135deg, #dc2626, #b91c1c)' }}>
                  {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// TRANSITION MODAL
// ══════════════════════════════════════════════════════════════════════════════

function TransitionModal({ workflowCode, transition, roles, onClose }) {
  const qc = useQueryClient()
  const isNew = !transition

  const [form, setForm] = useState<any>(() => transition ? {
    from_status: transition.from_status, to_status: transition.to_status,
    action_code: transition.action_code, action_label: transition.action_label,
    required_role: transition.required_role || '', requires_remarks: transition.requires_remarks ?? false,
    is_active: transition.is_active ?? true, order_index: transition.order_index ?? 0,
    has_condition: transition.has_condition ?? false, condition_form: transition.condition_form || '',
    condition_field: transition.condition_field || '', condition_operator: transition.condition_operator || 'EQ',
    condition_value: transition.condition_value || '', condition_value2: transition.condition_value2 || '',
    hook_event_code: transition.hook_event_code || '',
  } : {
    from_status: '', to_status: '', action_code: '', action_label: '',
    required_role: '', requires_remarks: false, is_active: true, order_index: 0,
    has_condition: false, condition_form: '', condition_field: '',
    condition_operator: 'EQ', condition_value: '', condition_value2: '',
    hook_event_code: '',
  })

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const addRole = (code) => {
    const parts = form.required_role.split(',').map(s => s.trim()).filter(Boolean)
    if (!parts.includes(code)) set('required_role', [...parts, code].join(', '))
  }

  const mutation = useMutation({
    mutationFn: (data: any) => isNew
      ? api.addTransition(workflowCode, data)
      : api.updateTransition(workflowCode, transition.id, data),
    onSuccess: () => {
      toast.success(isNew ? 'Transition added' : 'Transition updated')
      qc.invalidateQueries({ queryKey: ['wfd-transitions', workflowCode] })
      qc.invalidateQueries({ queryKey: ['wfd-workflows'] })
      onClose()
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to save transition')),
  })

  const { data: notifEvents = [] } = useQuery({ queryKey: ['notif-events'], queryFn: api.notifEvents })

  const handleSubmit = (e) => {
    e.preventDefault()
    mutation.mutate({ ...form, order_index: Number(form.order_index) })
  }

  return (
    <div style={{ ...BACKDROP, overflowY: 'auto', paddingTop: '2.5rem', paddingBottom: '2.5rem' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden"
        style={{ boxShadow: '0 25px 60px rgba(0,0,0,0.4)' }}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4" style={MODAL_HEADER_INDIGO}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(255,255,255,0.2)' }}>
              <GitBranch className="h-4 w-4 text-white" />
            </div>
            <h3 className="font-bold text-white">{isNew ? 'Add Transition' : 'Edit Transition'}</h3>
          </div>
          <button onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center"
            style={{ color: 'rgba(255,255,255,0.7)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
            onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">From Status *</label>
              <SuggestInput id="tf-from" value={form.from_status} onChange={v => set('from_status', v.toUpperCase())}
                suggestions={STATUS_SUGGESTIONS} placeholder="DRAFT" required />
            </div>
            <div>
              <label className="label">To Status *</label>
              <SuggestInput id="tf-to" value={form.to_status} onChange={v => set('to_status', v.toUpperCase())}
                suggestions={STATUS_SUGGESTIONS} placeholder="SUBMITTED" required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Action Code *</label>
              <SuggestInput id="tf-act" value={form.action_code} onChange={v => set('action_code', v.toUpperCase())}
                suggestions={ACTION_SUGGESTIONS} placeholder="SUBMIT" required />
            </div>
            <div>
              <label className="label">Action Label *</label>
              <input className="input" value={form.action_label}
                onChange={e => set('action_label', e.target.value)} placeholder="Submit for Review" required />
            </div>
          </div>
          <div>
            <label className="label">Required Roles <span className="text-xs font-normal text-slate-400">(comma-separated)</span></label>
            <input className="input font-mono text-sm" value={form.required_role}
              onChange={e => set('required_role', e.target.value)} placeholder="e.g. MAKER, ADMIN" />
            {roles.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {roles.map(r => (
                  <button key={r.role_code} type="button" onClick={() => addRole(r.role_code)}
                    className="text-xs px-2 py-0.5 rounded-lg border transition-all"
                    style={{ background: 'rgba(99,102,241,0.06)', color: '#6366f1', borderColor: 'rgba(99,102,241,0.2)' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.12)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'rgba(99,102,241,0.06)'}>
                    + {r.role_code}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Order</label>
              <input type="number" className="input" value={form.order_index}
                onChange={e => set('order_index', e.target.value)} min={0} />
            </div>
            <div className="flex flex-col gap-2.5 pt-5">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.requires_remarks}
                  onChange={e => set('requires_remarks', e.target.checked)} className="h-4 w-4 rounded text-indigo-600" />
                <span className="text-slate-600">Requires Remarks</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.is_active}
                  onChange={e => set('is_active', e.target.checked)} className="h-4 w-4 rounded text-indigo-600" />
                <span className="text-slate-600">Active</span>
              </label>
            </div>
          </div>

          <div className="rounded-xl p-4" style={{ border: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <label className="flex items-center gap-2 cursor-pointer mb-3">
              <input type="checkbox" checked={form.has_condition}
                onChange={e => set('has_condition', e.target.checked)}
                className="h-4 w-4 rounded text-indigo-600" />
              <span className="text-sm font-medium text-slate-700">Conditional routing</span>
              <span className="text-xs text-slate-400">(only trigger if field matches)</span>
            </label>
            {form.has_condition && (
              <div className="space-y-3 pl-6">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Form Code *</label>
                    <input className="input font-mono text-sm" value={form.condition_form}
                      onChange={e => set('condition_form', e.target.value)} placeholder="e.g. budget_allocation" />
                  </div>
                  <div>
                    <label className="label">Field Code *</label>
                    <input className="input font-mono text-sm" value={form.condition_field}
                      onChange={e => set('condition_field', e.target.value)} placeholder="e.g. total_amount" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="label">Operator</label>
                    <select className="input" value={form.condition_operator}
                      onChange={e => set('condition_operator', e.target.value)}>
                      {['EQ','NEQ','GT','GTE','LT','LTE','IN','BETWEEN'].map(op => (
                        <option key={op} value={op}>{op}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">Value *</label>
                    <input className="input" value={form.condition_value}
                      onChange={e => set('condition_value', e.target.value)} />
                  </div>
                  {form.condition_operator === 'BETWEEN' && (
                    <div>
                      <label className="label">Value 2 *</label>
                      <input className="input" value={form.condition_value2}
                        onChange={e => set('condition_value2', e.target.value)} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Notification hook */}
          <div className="rounded-xl p-4" style={{ border: '1px solid #ede9fe', background: '#faf5ff' }}>
            <p className="text-xs font-semibold text-violet-700 mb-2 flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5" /> Fire Notification on Transition
            </p>
            <select value={form.hook_event_code} onChange={e => set('hook_event_code', e.target.value)}
              className="w-full border border-violet-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-400">
              <option value="">— none —</option>
              {notifEvents.map(ev => (
                <option key={ev.code} value={ev.code}>{ev.name} ({ev.code})</option>
              ))}
            </select>
            {form.hook_event_code && (
              <p className="mt-1.5 text-xs text-violet-500">
                Event <strong>{form.hook_event_code}</strong> will fire automatically when this transition executes.
              </p>
            )}
          </div>

          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={mutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg, #6366f1, #4338ca)', boxShadow: '0 4px 12px rgba(99,102,241,0.3)' }}>
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {isNew ? 'Add Transition' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// WORKFLOW STAGE ACTIONS PANEL
// ══════════════════════════════════════════════════════════════════════════════

function WorkflowStageActionsPanel({ workflowCode, stageCode, stageName, stageColor, onClose }) {
  const qc = useQueryClient()
  const [localAssignments, setLocalAssignments] = useState(new Map())
  const [dirty, setDirty] = useState(false)

  const { data, isLoading, isError } = useQuery({
    queryKey: ['wfd-stage-actions', workflowCode],
    queryFn:  () => api.getStageActions(workflowCode),
  })

  useEffect(() => {
    if (!data?.transitions) return
    const map = new Map()
    for (const t of data.transitions) {
      map.set(t.id, new Set(t.assigned_stages ?? []))
    }
    setLocalAssignments(map)
    setDirty(false)
  }, [data])

  const saveMutation = useMutation({
    mutationFn: () => {
      const transitions: any[] = []
      for (const [id, stageSet] of localAssignments.entries()) {
        transitions.push({ id, assigned_stages: [...stageSet] })
      }
      return api.setStageActions(workflowCode, { transitions })
    },
    onSuccess: () => {
      toast.success('Stage actions saved')
      qc.invalidateQueries({ queryKey: ['wfd-stage-actions', workflowCode] })
      setDirty(false)
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to save stage actions')),
  })

  const actionGroups = useMemo<any>(() => {
    const transitions = data?.transitions ?? []
    const groups = new Map()
    for (const t of transitions) {
      if (!groups.has(t.action_code)) {
        groups.set(t.action_code, { action_code: t.action_code, action_label: t.action_label, is_active: t.is_active, ids: [], paths: [] })
      }
      const g = groups.get(t.action_code)
      g.ids.push(t.id)
      g.paths.push(`${t.from_status} → ${t.to_status}`)
      if (t.is_active !== false) g.is_active = true
    }
    return [...groups.values()]
  }, [data])

  const isGroupAssigned = (group) =>
    group.ids.some(id => (localAssignments.get(id) ?? new Set()).has(stageCode))

  const handleGroupToggle = (group) => {
    const on = isGroupAssigned(group)
    setLocalAssignments(prev => {
      const next = new Map(prev)
      for (const id of group.ids) {
        const s = new Set(next.get(id) ?? [])
        on ? s.delete(stageCode) : s.add(stageCode)
        next.set(id, s)
      }
      return next
    })
    setDirty(true)
  }

  return (
    <div style={{ ...BACKDROP, overflowY: 'auto', paddingTop: '1.5rem', paddingBottom: '1.5rem' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-4 overflow-hidden"
        style={{ boxShadow: '0 25px 60px rgba(0,0,0,0.4)' }}>

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4" style={MODAL_HEADER_INDIGO}>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(255,255,255,0.2)' }}>
              <Settings2 className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white leading-tight flex items-center gap-2">
                <span className={`inline-block px-2 py-0.5 rounded border text-xs font-bold ${stageColor || 'bg-blue-100 text-blue-700 border-blue-200'}`}>
                  {stageName}
                </span>
                Stage Transitions
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => saveMutation.mutate()}
              disabled={!dirty || saveMutation.isPending}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-40"
              style={dirty && !saveMutation.isPending
                ? { background: 'rgba(255,255,255,0.25)', backdropFilter: 'blur(4px)' }
                : { background: 'rgba(255,255,255,0.1)' }}>
              {saveMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save
            </button>
            <button onClick={onClose}
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ color: 'rgba(255,255,255,0.7)' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
              onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}>
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6">
          <div className="mb-5 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm"
            style={{ background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.15)', color: '#4338ca' }}>
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: '#6366f1' }} />
            <span>Toggle which actions the <strong>{stageName}</strong> stage can perform. <strong>ADMIN</strong> always retains access.</span>
          </div>

          {isLoading && (
            <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
              <Loader2 className="w-5 h-5 animate-spin" style={{ color: '#6366f1' }} /><span className="text-sm">Loading…</span>
            </div>
          )}
          {isError && (
            <div className="flex items-center gap-2 rounded-xl px-4 py-3 text-sm"
              style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626' }}>
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              Failed to load transitions.
            </div>
          )}

          {!isLoading && !isError && (
            <div className="space-y-2">
              {actionGroups.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">No transitions defined yet.</p>
              ) : actionGroups.map(group => {
                const inactive = group.is_active === false
                const assigned = isGroupAssigned(group)
                return (
                  <button key={group.action_code} type="button"
                    disabled={inactive}
                    onClick={() => !inactive && handleGroupToggle(group)}
                    className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all"
                    style={assigned
                      ? { background: 'rgba(34,197,94,0.06)', borderColor: 'rgba(34,197,94,0.3)' }
                      : { background: '#fff', borderColor: '#e2e8f0' }}
                    onMouseEnter={e => { if (!inactive && !assigned) e.currentTarget.style.borderColor = '#cbd5e1' }}
                    onMouseLeave={e => { if (!inactive && !assigned) e.currentTarget.style.borderColor = '#e2e8f0' }}>
                    <div className={`flex-shrink-0 rounded-lg border-2 flex items-center justify-center transition-colors`}
                      style={{
                        width: 20, height: 20,
                        background: assigned ? '#16a34a' : 'transparent',
                        borderColor: assigned ? '#16a34a' : '#cbd5e1',
                      }}>
                      {assigned && <Check className="w-3 h-3 text-white" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800 leading-tight">{group.action_label}</p>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">{group.paths.join(' · ')}</p>
                    </div>
                    {assigned && <span className="text-xs text-green-600 font-bold flex-shrink-0">✓ can perform</span>}
                    {inactive && <span className="text-xs text-slate-400 flex-shrink-0">inactive</span>}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// SLA MODAL
// ══════════════════════════════════════════════════════════════════════════════

function SlaModal({ workflowCode, stageCode, stageName, onClose }) {
  const qc = useQueryClient()
  const [sla_days, setSla] = useState('')
  const [sla_warning_pct, setWarnPct] = useState('25')
  const [lock_on_entry, setLockOnEntry] = useState(false)
  const [unlock_on_exit, setUnlockOnExit] = useState(true)

  const { isLoading, data: slaData } = useQuery({
    queryKey: ['stage-sla', workflowCode, stageCode],
    queryFn:  () => api.getStageSla(workflowCode, stageCode),
    retry: false,
  })

  useEffect(() => {
    if (slaData) {
      setSla(slaData.sla_days != null ? String(slaData.sla_days) : '')
      setWarnPct(slaData.sla_warning_pct != null ? String(slaData.sla_warning_pct) : '25')
      setLockOnEntry(!!slaData.lock_on_entry)
      setUnlockOnExit(slaData.unlock_on_exit !== false)
    }
  }, [slaData])

  const saveMutation = useMutation({
    mutationFn: () => api.setStageSla(workflowCode, stageCode, {
      sla_days:        sla_days ? Number(sla_days) : null,
      sla_warning_pct: sla_warning_pct ? Number(sla_warning_pct) : 25,
      lock_on_entry, unlock_on_exit,
    }),
    onSuccess: () => {
      toast.success(`SLA updated for ${stageCode}`)
      qc.invalidateQueries({ queryKey: ['stage-sla', workflowCode, stageCode] })
      qc.invalidateQueries({ queryKey: ['wfd-stages', workflowCode] })
      onClose()
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to save SLA')),
  })

  return (
    <div style={{ ...BACKDROP, alignItems: 'center', zIndex: 70 }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden mx-4">
        <div className="flex items-center justify-between px-5 py-4" style={MODAL_HEADER_AMBER}>
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ background: 'rgba(255,255,255,0.2)' }}>
              <Clock className="h-3.5 w-3.5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-white">SLA Config</h3>
              <p className="text-xs text-amber-100">{stageName} · {workflowCode}</p>
            </div>
          </div>
          <button onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center"
            style={{ color: 'rgba(255,255,255,0.7)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
            onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}>
            <X className="h-4 w-4" />
          </button>
        </div>
        {isLoading ? (
          <div className="p-8 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} /></div>
        ) : (
          <div className="p-5 space-y-4">
            <div>
              <label className="label">SLA Days <span className="text-slate-400 font-normal">(blank = no SLA)</span></label>
              <input type="number" className="input" value={sla_days} min={0}
                onChange={e => setSla(e.target.value)} placeholder="e.g. 5" />
            </div>
            <div>
              <label className="label">Warning Threshold %</label>
              <input type="number" className="input" value={sla_warning_pct} min={0} max={100}
                onChange={e => setWarnPct(e.target.value)} placeholder="25" />
              <p className="text-xs text-slate-400 mt-1">Status shows AT_RISK when this % of time or less remains.</p>
            </div>
            <div className="border-t pt-4 mt-2">
              <label className="label mb-2 flex items-center gap-2">🔒 Hold-Edit-Until-Approve</label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={lock_on_entry} onChange={e => setLockOnEntry(e.target.checked)} />
                <span>Lock records on entry to this stage</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer mt-2">
                <input type="checkbox" checked={unlock_on_exit} onChange={e => setUnlockOnExit(e.target.checked)} />
                <span>Unlock on exit (belt + braces)</span>
              </label>
              <p className="text-xs text-slate-400 mt-2">
                When enabled: users at this stage can still edit the form, but their saves are staged in <code>pending_edits</code> and applied only when the workflow itself is approved.
              </p>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={onClose} className="btn-secondary">Cancel</button>
              <button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white disabled:opacity-60"
                style={{ background: 'linear-gradient(135deg, #6366f1, #4338ca)', boxShadow: '0 4px 12px rgba(99,102,241,0.3)' }}>
                {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// STAGE DOCUMENTS MODAL
// ══════════════════════════════════════════════════════════════════════════════

function StageDocumentsModal({ workflowCode, stageCode, stageName, onClose }) {
  const qc = useQueryClient()
  const [docs, setDocs] = useState<any[]>([])
  const [dirty, setDirty] = useState(false)

  const { data: allDocTypes = [] } = useQuery({
    queryKey: ['all-doc-types'],
    queryFn:  () => client.get('/admin/doc-types').then(r => r.data),
    staleTime: 60_000,
  })

  const { isLoading, data: stageDocs } = useQuery({
    queryKey: ['stage-docs', workflowCode, stageCode],
    queryFn:  () => client.get(`/workflow-admin/workflows/${workflowCode}/stages/${stageCode}/documents`).then(r => r.data),
    retry: false,
  })

  useEffect(() => {
    if (stageDocs) { setDocs(stageDocs); setDirty(false) }
  }, [stageDocs])

  const saveMutation = useMutation({
    mutationFn: () => client.put(`/workflow-admin/workflows/${workflowCode}/stages/${stageCode}/documents`, { documents: docs }),
    onSuccess: () => {
      toast.success(`Documents updated for ${stageCode}`)
      qc.invalidateQueries({ queryKey: ['stage-docs', workflowCode, stageCode] })
      onClose()
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to save')),
  })

  const isAssigned = (code) => docs.some(d => d.doc_type_code === code)
  const getDoc     = (code) => docs.find(d => d.doc_type_code === code)

  const toggle = (code) => {
    setDocs(prev => prev.some(d => d.doc_type_code === code)
      ? prev.filter(d => d.doc_type_code !== code)
      : [...prev, { doc_type_code: code, gate_type: 'SAVE_ONLY', is_required: false, order_index: prev.length }]
    )
    setDirty(true)
  }

  const setGateType = (code, gate_type) => {
    setDocs(prev => prev.map(d => d.doc_type_code === code ? { ...d, gate_type } : d))
    setDirty(true)
  }

  return (
    <div style={{ ...BACKDROP, alignItems: 'center', zIndex: 70 }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden mx-4"
        style={{ maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
        <div className="flex items-center justify-between px-5 py-4 flex-shrink-0" style={MODAL_HEADER_INDIGO}>
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ background: 'rgba(255,255,255,0.2)' }}>
              <FileText className="h-3.5 w-3.5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-white">Stage Documents</h3>
              <p className="text-xs text-indigo-200">{stageName} · {workflowCode}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => saveMutation.mutate()} disabled={!dirty || saveMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold text-white transition-all"
              style={dirty ? { background: 'rgba(255,255,255,0.25)' } : { background: 'rgba(255,255,255,0.1)', opacity: 0.5 }}>
              {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
            </button>
            <button onClick={onClose}
              className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ color: 'rgba(255,255,255,0.7)' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#fff' }}
              onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-8 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} /></div>
        ) : allDocTypes.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">
            No document types configured. Add them in Admin → Doc Types first.
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {allDocTypes.map(dt => {
              const assigned = isAssigned(dt.doc_type_code)
              const doc = getDoc(dt.doc_type_code)
              return (
                <div key={dt.doc_type_code}
                  className="flex items-center gap-3 px-5 py-3 transition-colors"
                  style={{ background: assigned ? 'rgba(99,102,241,0.04)' : '' }}>
                  <button type="button" onClick={() => toggle(dt.doc_type_code)}
                    className="flex-shrink-0 w-5 h-5 rounded-lg border-2 flex items-center justify-center transition-colors"
                    style={{ background: assigned ? '#6366f1' : 'transparent', borderColor: assigned ? '#6366f1' : '#cbd5e1' }}>
                    {assigned && <Check className="h-3 w-3 text-white" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{dt.doc_type_name}</p>
                    <p className="text-[10px] text-slate-400 font-mono">{dt.doc_type_code}</p>
                  </div>
                  {assigned && (
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {['SAVE_ONLY', 'STAGE_GATE'].map(gt => (
                        <button key={gt} type="button" onClick={() => setGateType(dt.doc_type_code, gt)}
                          className="text-[10px] px-2 py-1 rounded-lg border font-semibold transition-all"
                          style={doc?.gate_type === gt
                            ? gt === 'STAGE_GATE'
                              ? { background: '#fef2f2', color: '#dc2626', borderColor: '#fca5a5' }
                              : { background: '#f1f5f9', color: '#475569', borderColor: '#cbd5e1' }
                            : { background: '#fff', color: '#94a3b8', borderColor: '#e2e8f0' }}>
                          {gt === 'STAGE_GATE' ? '🔒 Gate' : '📎 Optional'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <div className="px-5 py-3 text-xs text-slate-500 flex-shrink-0" style={{ borderTop: '1px solid #f1f5f9', background: '#f8fafc' }}>
          <strong>🔒 Stage Gate</strong> — must be uploaded before advancing. &nbsp;
          <strong>📎 Optional</strong> — shown but not required.
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// COLUMN 2 — STAGE SETTINGS
// ══════════════════════════════════════════════════════════════════════════════

function StageSettingsColumn({ workflowCode, workflowName, selectedStageCode, onSelectStage }) {
  const qc = useQueryClient()
  const [localStages, setLocalStages] = useState<any[]>([])
  const [dirty, setDirty]             = useState(false)
  const [stagePanel, setStagePanel]   = useState<any>(null)
  const [slaPanel, setSlaPanel]       = useState<any>(null)
  const [docsPanel, setDocsPanel]     = useState<any>(null)

  const { data: stages = [], isLoading } = useQuery({
    queryKey: ['wfd-stages', workflowCode],
    queryFn:  () => api.getWorkflowStages(workflowCode),
    enabled:  !!workflowCode,
  })

  useEffect(() => { setLocalStages(stages); setDirty(false) }, [stages])

  const saveMutation = useMutation({
    mutationFn: () => {
      const activeCodes = localStages
        .filter(s => s.in_workflow)
        .sort((a, b) => a.order_index - b.order_index)
        .map(s => s.stage_code)
      return api.setWorkflowStages(workflowCode, { stage_codes: activeCodes })
    },
    onSuccess: () => {
      toast.success('Stage settings saved')
      qc.invalidateQueries({ queryKey: ['wfd-stages', workflowCode] })
      qc.invalidateQueries({ queryKey: ['wfd-assignments', workflowCode] })
      setDirty(false)
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to save stage settings')),
  })

  const seedMutation = useMutation({
    mutationFn: api.seedGlobalDefaults,
    onSuccess: () => {
      toast.success('GLOBAL workflow initialized: MAKER → APPROVER with standard transitions')
      qc.invalidateQueries({ queryKey: ['wfd-stages', 'GLOBAL'] })
      qc.invalidateQueries({ queryKey: ['wfd-assignments', 'GLOBAL'] })
      qc.invalidateQueries({ queryKey: ['wfd-stage-actions', 'GLOBAL'] })
      qc.invalidateQueries({ queryKey: ['wfd-workflows'] })
      setDirty(false)
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to initialize GLOBAL defaults')),
  })

  const toggleStage = (code) => {
    setLocalStages(prev => prev.map(s =>
      s.stage_code === code ? { ...s, in_workflow: !s.in_workflow } : s
    ))
    setDirty(true)
    if (code === selectedStageCode) onSelectStage(null)
  }

  const inWorkflow   = localStages.filter(s => s.in_workflow).sort((a, b) => a.order_index - b.order_index)
  const notInWorkflow = localStages.filter(s => !s.in_workflow)

  return (
    <div className="w-64 flex-shrink-0 flex flex-col h-full overflow-hidden bg-white"
      style={{ borderRight: '1px solid rgba(99,102,241,0.1)' }}>

      {/* Header */}
      <div className="px-4 py-3 flex-shrink-0"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.1)', background: 'linear-gradient(to bottom, rgba(99,102,241,0.04), #fff)' }}>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Layers className="h-4 w-4" style={{ color: '#6366f1' }} /> Stage Settings
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5 font-mono">{workflowCode}</p>
          </div>
          <button onClick={() => saveMutation.mutate()}
            disabled={!dirty || saveMutation.isPending}
            className="text-xs px-3 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1"
            style={dirty && !saveMutation.isPending
              ? { background: 'linear-gradient(135deg, #6366f1, #4338ca)', color: '#fff', boxShadow: '0 4px 10px rgba(99,102,241,0.3)' }
              : { background: '#f1f5f9', color: '#94a3b8', cursor: 'not-allowed' }}>
            {saveMutation.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
            Save
          </button>
        </div>
      </div>

      {/* Stage list */}
      <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-4 w-4 animate-spin" style={{ color: '#6366f1' }} />
          </div>
        ) : (
          <>
            {inWorkflow.length > 0 && (
              <div className="pt-2">
                <p className="px-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">In this workflow</p>
                {inWorkflow.map(stage => {
                  const isSelected = stage.stage_code === selectedStageCode
                  return (
                    <div key={stage.stage_code}
                      onClick={() => onSelectStage(isSelected ? null : stage.stage_code)}
                      className="px-3 py-2 cursor-pointer transition-all"
                      style={isSelected
                        ? { background: 'rgba(99,102,241,0.06)', borderLeft: '3px solid #6366f1' }
                        : { borderLeft: '3px solid transparent' }}
                      onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = '#f8faff' }}
                      onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = '' }}>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs px-2 py-0.5 rounded border font-semibold truncate ${stage.stage_color}`}>
                          {`stage_${stage.stage_name}`}
                        </span>
                        <button type="button"
                          onClick={e => { e.stopPropagation(); toggleStage(stage.stage_code) }}
                          className="flex-shrink-0 transition-colors"
                          style={{ color: '#22c55e' }}
                          onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
                          onMouseLeave={e => e.currentTarget.style.color = '#22c55e'}
                          title="Remove from workflow">
                          <ToggleRight className="h-5 w-5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1 mt-1.5 justify-end">
                        {[
                          { label: 'DOC', icon: FileText, onClick: () => setDocsPanel({ stageCode: stage.stage_code, stageName: `stage_${stage.stage_name}` }), title: 'Stage Documents' },
                          { label: 'SLA', icon: Clock,     onClick: () => setSlaPanel({ stageCode: stage.stage_code, stageName: `stage_${stage.stage_name}` }),  title: 'SLA Config' },
                          { label: 'Config', icon: Settings2, onClick: () => setStagePanel({ stageCode: stage.stage_code, stageName: `stage_${stage.stage_name}`, stageColor: stage.stage_color }), title: 'Stage Transitions' },
                        ].map(({ label, icon: Icon, onClick, title }) => (
                          <button key={label} type="button"
                            onClick={e => { e.stopPropagation(); onClick() }}
                            className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all"
                            title={title}
                            style={isSelected
                              ? { background: 'rgba(99,102,241,0.1)', color: '#6366f1' }
                              : { background: '#f1f5f9', color: '#64748b' }}
                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.12)'}
                            onMouseLeave={e => e.currentTarget.style.background = isSelected ? 'rgba(99,102,241,0.1)' : '#f1f5f9'}>
                            <Icon className="h-3 w-3" /> {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {notInWorkflow.length > 0 && (
              <div className="pt-3 border-t border-slate-100 mt-2">
                <p className="px-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Available to add</p>
                {notInWorkflow.map(stage => (
                  <div key={stage.stage_code}
                    className="flex items-center gap-3 px-4 py-2.5 opacity-50 hover:opacity-80 transition-opacity">
                    <span className={`flex-shrink-0 text-xs px-2 py-0.5 rounded border font-semibold ${stage.stage_color}`}>
                      {`stage_${stage.stage_name}`}
                    </span>
                    <div className="flex-1" />
                    <button type="button" onClick={() => toggleStage(stage.stage_code)}
                      className="flex-shrink-0 transition-colors"
                      style={{ color: '#94a3b8' }}
                      onMouseEnter={e => e.currentTarget.style.color = '#22c55e'}
                      onMouseLeave={e => e.currentTarget.style.color = '#94a3b8'}
                      title="Add to workflow">
                      <ToggleLeft className="h-5 w-5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {localStages.length === 0 && (
              <p className="text-sm text-slate-400 text-center py-10">Loading stages…</p>
            )}
          </>
        )}
      </div>

      {/* Footer panel */}
      {workflowCode === 'GLOBAL' ? (
        <div className="px-4 py-3 flex-shrink-0 space-y-2.5"
          style={{ borderTop: '1px solid rgba(99,102,241,0.12)', background: 'rgba(99,102,241,0.04)' }}>
          <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#6366f1' }}>GLOBAL Defaults</p>
          <div className="space-y-1 text-[10px] leading-relaxed" style={{ color: '#4338ca' }}>
            <p><span className="font-semibold">Stage 1 — MAKER</span><br/>Save (always) + Send for Approval</p>
            <p><span className="font-semibold">Stage 2 — APPROVER</span><br/>Approve · Return · Reject</p>
          </div>
          <button onClick={() => seedMutation.mutate()} disabled={seedMutation.isPending}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-white transition-all disabled:opacity-60"
            style={{ background: 'linear-gradient(135deg, #6366f1, #4338ca)', boxShadow: '0 4px 10px rgba(99,102,241,0.3)' }}>
            {seedMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
            Initialize 2-stage defaults
          </button>
          <p className="text-[9px] leading-tight" style={{ color: 'rgba(99,102,241,0.5)' }}>
            Replaces existing GLOBAL stages &amp; transitions. Other workflows unaffected.
          </p>
        </div>
      ) : (
        <div className="px-4 py-3 flex-shrink-0"
          style={{ borderTop: '1px solid #f1f5f9', background: '#f8fafc' }}>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Click a stage row to highlight its column in Form Assignments. Click Config to manage transitions.
          </p>
        </div>
      )}

      {stagePanel && (
        <WorkflowStageActionsPanel workflowCode={workflowCode}
          stageCode={stagePanel.stageCode} stageName={stagePanel.stageName}
          stageColor={stagePanel.stageColor} onClose={() => setStagePanel(null)} />
      )}
      {slaPanel && (
        <SlaModal workflowCode={workflowCode}
          stageCode={slaPanel.stageCode} stageName={slaPanel.stageName}
          onClose={() => setSlaPanel(null)} />
      )}
      {docsPanel && (
        <StageDocumentsModal workflowCode={workflowCode}
          stageCode={docsPanel.stageCode} stageName={docsPanel.stageName}
          onClose={() => setDocsPanel(null)} />
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// COLUMN 3 — FORM ASSIGNMENTS MATRIX
// ══════════════════════════════════════════════════════════════════════════════

function FormAssignmentsColumn({ workflowCode, workflowName, highlightStage }) {
  const qc = useQueryClient()
  const [local, setLocal]               = useState<any>({})
  const [dirty, setDirty]               = useState(false)
  const [search, setSearch]             = useState('')
  const [moduleFilter, setModuleFilter] = useState('')
  const [confirmModal, setConfirmModal] = useState<any>(null)
  const [viewMode,     setViewMode]     = useState('matrix')   // 'matrix' | 'order'
  const [stageOrder,   setStageOrder]   = useState<any>({})         // { stage_code: [table_code, ...] }
  const [orderSaving,  setOrderSaving]  = useState<any>(null)       // stage_code currently being saved

  const { data, isLoading } = useQuery<any>({
    queryKey: ['wfd-assignments', workflowCode],
    queryFn:  () => api.getFormAssignments(workflowCode),
    enabled:  !!workflowCode,
  })

  const stages = data?.stages ?? []
  const forms: any[]  = data?.forms  ?? []

  useEffect(() => {
    if (!data) return
    const map: any = {}
    for (const f of data.forms) map[f.table_code] = new Set(f.active_stages)
    setLocal(map)
    setStageOrder(data.stage_form_order || {})
    setDirty(false)
  }, [data])

  const saveMutation = useMutation({
    mutationFn: () => {
      const assignments = Object.entries(local).map(([table_code, stageSet]: [string, any]) => ({
        table_code, stages: [...stageSet],
      }))
      return api.setFormAssignments(workflowCode, { assignments })
    },
    onSuccess: () => {
      toast.success('Form assignments saved')
      qc.invalidateQueries({ queryKey: ['wfd-assignments', workflowCode] })
      setDirty(false)
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to save assignments')),
  })

  const handleSaveClick = () => {
    const conflicting = forms.filter(f => {
      const stageSet = local[f.table_code] ?? new Set()
      return stageSet.size > 0 && f.current_workflow && f.current_workflow !== workflowCode
    })
    if (conflicting.length > 0) setConfirmModal({ conflicting })
    else saveMutation.mutate()
  }

  const toggleCell = (tableCode, stageCode) => {
    setLocal(prev => {
      const next  = { ...prev }
      const s     = new Set(next[tableCode] ?? [])
      const wasOn = s.has(stageCode)
      wasOn ? s.delete(stageCode) : s.add(stageCode)
      next[tableCode] = s
      setStageOrder(prevOrd => {
        const order = [...(prevOrd[stageCode] || [])]
        if (wasOn) return { ...prevOrd, [stageCode]: order.filter(c => c !== tableCode) }
        if (!order.includes(tableCode)) order.push(tableCode)
        return { ...prevOrd, [stageCode]: order }
      })
      return next
    })
    setDirty(true)
  }

  const uniqueForms = useMemo(
    () => [...new Map(forms.map(f => [f.table_code, f])).values()],
    [forms]
  )
  const modules = useMemo(
    () => [...new Set(uniqueForms.map(f => f.module_code || 'Other'))].sort(),
    [uniqueForms]
  )
  const filtered = useMemo(
    () => uniqueForms.filter(f => {
      if (moduleFilter && (f.module_code || 'Other') !== moduleFilter) return false
      if (!search) return true
      const q = search.toLowerCase()
      return (f.display_name || '').toLowerCase().includes(q) || f.table_code.toLowerCase().includes(q)
    }),
    [uniqueForms, moduleFilter, search]
  )
  const grouped = useMemo<any>(() => groupByModule(filtered), [filtered])

  const toggleColumn = (stageCode) => {
    const allHave = filtered.length > 0 && filtered.every(f => (local[f.table_code] ?? new Set()).has(stageCode))
    setLocal(prev => {
      const next = { ...prev }
      for (const f of filtered) {
        const s = new Set(next[f.table_code] ?? [])
        allHave ? s.delete(stageCode) : s.add(stageCode)
        next[f.table_code] = s
      }
      setStageOrder(prevOrd => {
        const next2 = { ...prevOrd }
        if (allHave) {
          next2[stageCode] = (prevOrd[stageCode] || []).filter(c => !filtered.some(f => f.table_code === c))
        } else {
          const existing = new Set(prevOrd[stageCode] || [])
          const order    = [...(prevOrd[stageCode] || [])]
          for (const f of filtered) if (!existing.has(f.table_code)) order.push(f.table_code)
          next2[stageCode] = order
        }
        return next2
      })
      return next
    })
    setDirty(true)
  }

  const getStageFormList = (stageCode) => {
    const orderedCodes  = stageOrder[stageCode] || []
    const assignedCodes = new Set(uniqueForms.filter(f => (local[f.table_code] ?? new Set()).has(stageCode)).map(f => f.table_code))
    const ordered       = orderedCodes.filter(c => assignedCodes.has(c)).map(c => uniqueForms.find(f => f.table_code === c)).filter(Boolean)
    const orderedSet    = new Set(ordered.map(f => f.table_code))
    const newForms      = uniqueForms.filter(f => assignedCodes.has(f.table_code) && !orderedSet.has(f.table_code))
    return [...ordered, ...newForms]
  }

  const handleMoveFormInStage = async (stageCode, idx, direction) => {
    const list    = getStageFormList(stageCode)
    const newIdx  = idx + direction
    if (newIdx < 0 || newIdx >= list.length) return
    const order   = list.map(f => f.table_code)
    ;[order[idx], order[newIdx]] = [order[newIdx], order[idx]]
    setStageOrder(prev => ({ ...prev, [stageCode]: order }))
    setOrderSaving(stageCode)
    try {
      await client.put(`/workflow-admin/workflows/${workflowCode}/form-stage-order`, { stage_code: stageCode, forms: order })
    } catch {
      toast.error('Failed to save stage order')
    } finally {
      setOrderSaving(null)
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white">

      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 flex-shrink-0"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.1)', background: 'linear-gradient(to bottom, rgba(99,102,241,0.03), #fff)' }}>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: 'rgba(99,102,241,0.1)' }}>
            <FileText className="h-4 w-4" style={{ color: '#6366f1' }} />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">Form Assignments</p>
            <p className="text-xs text-slate-400">
              {forms.length} forms · {stages.length} stages · <span className="font-mono">{workflowCode}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex items-center gap-0.5 bg-slate-100 rounded-lg p-0.5">
            <button onClick={() => setViewMode('matrix')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${viewMode === 'matrix' ? 'bg-white text-slate-700 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>
              <LayoutGrid className="h-3 w-3" /> Matrix
            </button>
            <button onClick={() => setViewMode('order')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${viewMode === 'order' ? 'bg-white text-slate-700 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>
              <ListOrdered className="h-3 w-3" /> Stage Order
            </button>
          </div>
          {/* Save button (matrix only) */}
          {viewMode === 'matrix' && (
            <button onClick={handleSaveClick}
              disabled={!dirty || saveMutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-40"
              style={dirty && !saveMutation.isPending
                ? { background: 'linear-gradient(135deg, #6366f1, #4338ca)', boxShadow: '0 4px 12px rgba(99,102,241,0.3)' }
                : { background: '#e2e8f0', color: '#94a3b8', cursor: 'not-allowed' }}>
              {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save
            </button>
          )}
        </div>
      </div>

      {/* Search + Module filter (matrix only) */}
      {viewMode === 'matrix' && <div className="px-5 pt-2.5 pb-2 flex-shrink-0 space-y-2"
        style={{ borderBottom: '1px solid #f1f5f9' }}>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          <input className="w-full pl-7 pr-3 py-1.5 text-sm rounded-xl outline-none transition-all"
            style={{ border: '1px solid #e2e8f0', background: '#f8fafc' }}
            placeholder="Search forms…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onFocus={e => { e.currentTarget.style.borderColor = '#6366f1'; e.currentTarget.style.background = '#fff' }}
            onBlur={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#f8fafc' }}
          />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide shrink-0">Module:</span>
          <button onClick={() => setModuleFilter('')}
            className="text-xs px-2.5 py-0.5 rounded-full border font-semibold transition-all"
            style={!moduleFilter
              ? { background: '#1e293b', color: '#fff', borderColor: '#1e293b' }
              : { background: '#fff', color: '#64748b', borderColor: '#e2e8f0' }}>
            All <span className="ml-1 font-normal opacity-60">({uniqueForms.length})</span>
          </button>
          {modules.map(mod => {
            const count  = uniqueForms.filter(f => (f.module_code || 'Other') === mod).length
            const active = moduleFilter === mod
            return (
              <button key={mod}
                onClick={() => setModuleFilter(m => m === mod ? '' : mod)}
                className="text-xs px-2.5 py-0.5 rounded-full border font-semibold transition-all"
                style={active
                  ? { background: '#6366f1', color: '#fff', borderColor: '#6366f1' }
                  : { background: '#fff', color: '#64748b', borderColor: '#e2e8f0' }}
                onMouseEnter={e => { if (!active) { e.currentTarget.style.borderColor = '#6366f1'; e.currentTarget.style.color = '#6366f1' } }}
                onMouseLeave={e => { if (!active) { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.color = '#64748b' } }}>
                {mod} <span className="ml-1 font-normal opacity-60">({count})</span>
              </button>
            )
          })}
        </div>
      </div>}

      {/* Stage Order view */}
      {viewMode === 'order' && (
        <div className="flex-1 overflow-auto p-5">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
              <Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} />
              <span className="text-sm">Loading…</span>
            </div>
          ) : stages.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-16">No stages configured yet.</p>
          ) : (
            <div className="space-y-4">
              {stages.map(stage => {
                const stageForms = getStageFormList(stage.stage_code)
                const saving     = orderSaving === stage.stage_code
                return (
                  <div key={stage.stage_code} className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-100">
                      <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${stage.stage_color}`}>
                        {stage.stage_name}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400">{stageForms.length} form{stageForms.length !== 1 ? 's' : ''}</span>
                        {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />}
                      </div>
                    </div>
                    {stageForms.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-4 italic">No forms assigned — use Matrix view to assign forms</p>
                    ) : (
                      <div className="divide-y divide-slate-50">
                        {stageForms.map((f, idx) => (
                          <div key={f.table_code} className="flex items-center gap-3 px-4 py-2.5">
                            <div className="flex flex-col gap-0.5 flex-shrink-0">
                              <button onClick={() => handleMoveFormInStage(stage.stage_code, idx, -1)}
                                disabled={idx === 0 || saving}
                                className="leading-none p-0.5 rounded text-slate-500 hover:text-indigo-600 disabled:opacity-20 disabled:cursor-not-allowed">
                                <ChevronUp className="h-3 w-3" />
                              </button>
                              <button onClick={() => handleMoveFormInStage(stage.stage_code, idx, 1)}
                                disabled={idx === stageForms.length - 1 || saving}
                                className="leading-none p-0.5 rounded text-slate-500 hover:text-indigo-600 disabled:opacity-20 disabled:cursor-not-allowed">
                                <ChevronDown className="h-3 w-3" />
                              </button>
                            </div>
                            <span className="text-xs font-bold text-slate-300 w-5 text-center tabular-nums">{idx + 1}</span>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-slate-800 truncate">{f.display_name || f.table_code}</p>
                              <code className="text-[10px] text-slate-400">{f.table_code}</code>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Matrix table */}
      {viewMode === 'matrix' && <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} />
            <span className="text-sm">Loading…</span>
          </div>
        ) : stages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-16">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center"
              style={{ background: '#f1f5f9' }}>
              <Layers className="h-7 w-7 text-slate-300" />
            </div>
            <p className="text-sm font-medium">No stages configured yet</p>
            <p className="text-xs text-slate-300">Enable stages in the middle panel first.</p>
          </div>
        ) : (
          <table className="min-w-full border-collapse text-sm">
            <thead className="sticky top-0 z-10">
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 min-w-[220px] sticky left-0"
                  style={{ background: '#f8fafc' }}>
                  Form
                </th>
                {stages.map(stage => {
                  const allHave = filtered.length > 0 && filtered.every(f => (local[f.table_code] ?? new Set()).has(stage.stage_code))
                  const isHighlighted = stage.stage_code === highlightStage
                  return (
                    <th key={stage.stage_code}
                      className="px-3 py-3 text-center min-w-[100px] transition-colors"
                      style={{ background: isHighlighted ? 'rgba(99,102,241,0.06)' : '#f8fafc' }}>
                      <div className="flex flex-col items-center gap-1.5">
                        <span className={`text-xs px-2 py-0.5 rounded border font-semibold ${stage.stage_color}`}>
                          {`stage_${stage.stage_name}`}
                        </span>
                        <button type="button" onClick={() => toggleColumn(stage.stage_code)}
                          className="text-[10px] transition-colors"
                          style={{ color: '#94a3b8' }}
                          onMouseEnter={e => e.currentTarget.style.color = '#6366f1'}
                          onMouseLeave={e => e.currentTarget.style.color = '#94a3b8'}
                          title={allHave ? 'Deselect all' : 'Select all'}>
                          {allHave ? 'none' : 'all'}
                        </button>
                      </div>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {Object.entries(grouped).map(([module, moduleForms], groupIdx) => (
                <React.Fragment key={`grp-${groupIdx}-${module}`}>
                  <tr>
                    <td colSpan={stages.length + 1}
                      className="px-5 py-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-widest sticky left-0"
                      style={{ background: '#f8fafc', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                      {module}
                    </td>
                  </tr>
                  {(moduleForms as any[]).map((f: any) => (
                    <tr key={f.table_code} className="transition-colors"
                      style={{ borderBottom: '1px solid #f8fafc' }}
                      onMouseEnter={e => e.currentTarget.style.background = '#fafbff'}
                      onMouseLeave={e => e.currentTarget.style.background = ''}>
                      <td className="px-5 py-2.5 sticky left-0 bg-white">
                        <p className="text-sm font-medium text-slate-800 truncate max-w-[200px]">{f.display_name}</p>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <code className="text-[10px] text-slate-400 font-mono">{f.table_code}</code>
                          {!f.current_workflow && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded border font-semibold"
                              style={{ background: '#fffbeb', color: '#d97706', borderColor: '#fde68a' }}>
                              💾 Save only
                            </span>
                          )}
                          {f.current_workflow && f.current_workflow !== workflowCode && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded border font-mono"
                              style={{ background: '#f8fafc', color: '#64748b', borderColor: '#e2e8f0' }}>
                              {f.current_workflow}
                            </span>
                          )}
                          {f.current_workflow === workflowCode && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded border font-semibold"
                              style={{ background: 'rgba(99,102,241,0.06)', color: '#6366f1', borderColor: 'rgba(99,102,241,0.2)' }}>
                              ✓ assigned
                            </span>
                          )}
                        </div>
                      </td>
                      {stages.map(stage => {
                        const isChecked = (local[f.table_code] ?? new Set()).has(stage.stage_code)
                        const isHighlighted = stage.stage_code === highlightStage
                        return (
                          <td key={stage.stage_code}
                            className="px-3 py-2.5 text-center"
                            style={{ background: isHighlighted ? 'rgba(99,102,241,0.03)' : '' }}>
                            <div className="flex items-center justify-center">
                              <button type="button"
                                onClick={() => toggleCell(f.table_code, stage.stage_code)}
                                className="w-9 h-9 rounded-xl border-2 flex items-center justify-center transition-all"
                                style={isChecked
                                  ? { background: '#6366f1', borderColor: '#6366f1', boxShadow: '0 2px 8px rgba(99,102,241,0.3)' }
                                  : { background: '#fff', borderColor: '#e2e8f0', color: 'transparent' }}
                                onMouseEnter={e => { if (!isChecked) { e.currentTarget.style.borderColor = '#a5b4fc'; e.currentTarget.style.color = '#a5b4fc' } }}
                                onMouseLeave={e => { if (!isChecked) { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.color = 'transparent' } }}>
                                <Check className="h-4 w-4 text-white" />
                              </button>
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={stages.length + 1} className="px-5 py-10 text-center text-sm text-slate-400">
                    No forms found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>}

      {/* Reassign confirmation */}
      {confirmModal && (
        <div style={{ ...BACKDROP, alignItems: 'center' }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden mx-4">
            <div className="flex items-center gap-3 px-5 py-4" style={MODAL_HEADER_AMBER}>
              <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(255,255,255,0.2)' }}>
                <AlertTriangle className="h-4 w-4 text-white" />
              </div>
              <div>
                <p className="font-bold text-white">Reassign forms?</p>
                <p className="text-xs text-amber-100 mt-0.5">
                  {confirmModal.conflicting.length} form{confirmModal.conflicting.length !== 1 ? 's' : ''} currently assigned elsewhere
                </p>
              </div>
            </div>
            <div className="p-5">
              <p className="text-sm text-slate-600 mb-3">
                {confirmModal.conflicting.length === 1 ? 'This form is' : `These ${confirmModal.conflicting.length} forms are`}{' '}
                currently assigned to another workflow and will be moved to <strong>{workflowName || workflowCode}</strong>:
              </p>
              <ul className="space-y-2 max-h-52 overflow-y-auto mb-4">
                {confirmModal.conflicting.map(f => (
                  <li key={f.table_code} className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-800 truncate">{f.display_name}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded font-mono flex-shrink-0"
                      style={{ background: '#f8fafc', color: '#64748b', border: '1px solid #e2e8f0' }}>
                      {f.current_workflow}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setConfirmModal(null)} className="btn-secondary">Cancel</button>
                <button onClick={() => { setConfirmModal(null); saveMutation.mutate() }}
                  disabled={saveMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white"
                  style={{ background: 'linear-gradient(135deg, #d97706, #b45309)' }}>
                  {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm &amp; Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// TRANSITIONS PANEL
// ══════════════════════════════════════════════════════════════════════════════

const ACTION_COLOR = {
  SUBMIT:  'bg-blue-50 text-blue-700 border-blue-200',
  APPROVE: 'bg-green-50 text-green-700 border-green-200',
  VERIFY:  'bg-cyan-50 text-cyan-700 border-cyan-200',
  RETURN:  'bg-amber-50 text-amber-700 border-amber-200',
  REJECT:  'bg-red-50 text-red-700 border-red-200',
  CANCEL:  'bg-slate-100 text-slate-600 border-slate-200',
}

function TransitionsPanel({ workflowCode, workflowName }) {
  const qc = useQueryClient()
  const [editingTransition, setEditingTransition] = useState<any>(null)
  const [deleteConfirm, setDeleteConfirm]         = useState<any>(null)

  const { data: transitions = [], isLoading } = useQuery({
    queryKey: ['wfd-transitions', workflowCode],
    queryFn:  () => api.listTransitions(workflowCode),
    enabled:  !!workflowCode,
  })

  const { data: roles = [] } = useQuery({
    queryKey: ['wfd-roles'],
    queryFn:  api.listRoles,
  })

  const deleteMutation = useMutation({
    mutationFn: (tr: any) => api.deleteTransition(workflowCode, tr.id),
    onSuccess: () => {
      toast.success('Transition deleted')
      qc.invalidateQueries({ queryKey: ['wfd-transitions', workflowCode] })
      qc.invalidateQueries({ queryKey: ['wfd-workflows'] })
      qc.invalidateQueries({ queryKey: ['wfd-stage-actions', workflowCode] })
      setDeleteConfirm(null)
    },
    onError: (e: any) => toast.error(errMsg(e, 'Failed to delete')),
  })

  const grouped = useMemo<any>(() => {
    const map = new Map()
    for (const t of transitions) {
      if (!map.has(t.from_status)) map.set(t.from_status, [])
      map.get(t.from_status).push(t)
    }
    return [...map.entries()]
  }, [transitions])

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white">

      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 flex-shrink-0"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.1)', background: 'linear-gradient(to bottom, rgba(99,102,241,0.03), #fff)' }}>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: 'rgba(99,102,241,0.1)' }}>
            <GitBranch className="h-4 w-4" style={{ color: '#6366f1' }} />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">Transitions</p>
            <p className="text-xs text-slate-400">
              {transitions.length} transition{transitions.length !== 1 ? 's' : ''} · <span className="font-mono">{workflowCode}</span>
            </p>
          </div>
        </div>
        <button onClick={() => setEditingTransition('new')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white"
          style={{ background: 'linear-gradient(135deg, #6366f1, #4338ca)', boxShadow: '0 4px 12px rgba(99,102,241,0.3)' }}>
          <Plus className="h-3.5 w-3.5" /> Add Transition
        </button>
      </div>

      {/* Info strip */}
      <div className="px-5 py-2.5 flex-shrink-0"
        style={{ background: 'rgba(99,102,241,0.04)', borderBottom: '1px solid rgba(99,102,241,0.1)' }}>
        <p className="text-xs" style={{ color: '#4338ca' }}>
          Transitions define the steps — which statuses can move to which, what action the button shows, and which role can perform it.
          The <strong>⚙ Config</strong> button on each stage lets you map which stages can perform each action.
        </p>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
        {isLoading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} />
            <span className="text-sm">Loading…</span>
          </div>
        ) : transitions.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-16">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center"
              style={{ background: '#f1f5f9' }}>
              <GitBranch className="h-7 w-7 text-slate-300" />
            </div>
            <p className="text-sm font-medium">No transitions yet</p>
            <p className="text-xs text-slate-300">Click "Add Transition" to define workflow steps</p>
            {workflowCode === 'GLOBAL' && (
              <p className="text-xs mt-2" style={{ color: 'rgba(99,102,241,0.6)' }}>
                Tip: Use "Initialize 2-stage defaults" in Stage Settings to auto-create standard transitions.
              </p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-50">
            {grouped.map(([fromStatus, trs]) => (
              <div key={fromStatus} className="px-5 py-4">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full" style={{ background: '#cbd5e1' }} />
                  From: <span className="text-slate-600 font-mono">{fromStatus}</span>
                </p>
                <div className="space-y-2 pl-4" style={{ borderLeft: '2px solid #f1f5f9' }}>
                  {trs.map(tr => (
                    <div key={tr.id}
                      className="flex items-start gap-3 px-4 py-3 rounded-xl border group transition-all"
                      style={tr.is_active
                        ? { background: '#fff', borderColor: '#e2e8f0' }
                        : { background: '#f8fafc', borderColor: '#f1f5f9', opacity: 0.6 }}
                      onMouseEnter={e => { if (tr.is_active) e.currentTarget.style.borderColor = '#c7d2fe'; e.currentTarget.style.boxShadow = '0 2px 8px rgba(99,102,241,0.08)' }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = tr.is_active ? '#e2e8f0' : '#f1f5f9'; e.currentTarget.style.boxShadow = '' }}>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className={`text-[10px] px-2 py-0.5 rounded border font-bold ${ACTION_COLOR[tr.action_code] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                            {tr.action_code}
                          </span>
                          <ChevronRight className="h-3 w-3 text-slate-300 flex-shrink-0" />
                          <span className="text-xs font-mono font-bold" style={{ color: '#6366f1' }}>{tr.to_status}</span>
                          {!tr.is_active && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded"
                              style={{ background: '#f1f5f9', color: '#94a3b8', border: '1px solid #e2e8f0' }}>inactive</span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-800 leading-tight">{tr.action_label}</p>
                        <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                          {tr.required_role ? (
                            <span className="text-[10px] font-mono text-slate-400">
                              Role: <span className="text-slate-600">{tr.required_role}</span>
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-300">No role required</span>
                          )}
                          {tr.requires_remarks && (
                            <span className="text-[10px] font-bold" style={{ color: '#d97706' }}>⚠ Remarks required</span>
                          )}
                          <span className="text-[10px] text-slate-300 font-mono">order: {tr.order_index}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => setEditingTransition(tr)}
                          className="p-1.5 rounded-lg transition-colors"
                          style={{ color: '#94a3b8' }}
                          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(99,102,241,0.08)'; e.currentTarget.style.color = '#6366f1' }}
                          onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = '#94a3b8' }}>
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => setDeleteConfirm(tr)}
                          className="p-1.5 rounded-lg transition-colors"
                          style={{ color: '#94a3b8' }}
                          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; e.currentTarget.style.color = '#ef4444' }}
                          onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.color = '#94a3b8' }}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {editingTransition && (
        <TransitionModal workflowCode={workflowCode}
          transition={editingTransition === 'new' ? null : editingTransition}
          roles={roles} onClose={() => setEditingTransition(null)} />
      )}

      {deleteConfirm && (
        <div style={{ ...BACKDROP, alignItems: 'center' }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden mx-4">
            <div className="flex items-center gap-3 px-5 py-4" style={MODAL_HEADER_RED}>
              <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(255,255,255,0.2)' }}>
                <AlertTriangle className="h-4 w-4 text-white" />
              </div>
              <div>
                <p className="font-bold text-white">Delete transition?</p>
                <p className="text-xs text-red-200 mt-0.5">{deleteConfirm.action_label}</p>
              </div>
            </div>
            <div className="p-5">
              <p className="text-sm text-slate-600 mb-4">
                <strong>{deleteConfirm.action_label}</strong>{' '}
                <span className="font-mono text-xs">({deleteConfirm.from_status} → {deleteConfirm.to_status})</span>{' '}
                will be permanently removed from this workflow.
              </p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setDeleteConfirm(null)} className="btn-secondary">Cancel</button>
                <button onClick={() => deleteMutation.mutate(deleteConfirm)}
                  disabled={deleteMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white"
                  style={{ background: 'linear-gradient(135deg, #dc2626, #b91c1c)' }}>
                  {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN
// ══════════════════════════════════════════════════════════════════════════════

export default function WorkflowDesigner() {
  const [selectedWfCode, setSelectedWfCode]       = useState<any>(null)
  const [selectedStageCode, setSelectedStageCode] = useState<any>(null)
  const [col3Tab, setCol3Tab]                     = useState('assignments')

  const { data: workflows = [] } = useQuery({
    queryKey: ['wfd-workflows'],
    queryFn:  api.listWorkflows,
  })

  const selectedWorkflow = workflows.find(w => w.workflow_code === selectedWfCode) ?? null

  const handleSelectWorkflow = (code) => {
    setSelectedWfCode(code)
    setSelectedStageCode(null)
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#f4f6fb' }}>

      {/* ── Col 1: Workflow list ── */}
      <WorkflowColumn selectedCode={selectedWfCode} onSelect={handleSelectWorkflow} />

      {/* ── Col 2: Stage settings ── */}
      {selectedWfCode ? (
        <StageSettingsColumn
          key={`stages-col-${selectedWfCode}`}
          workflowCode={selectedWfCode}
          workflowName={selectedWorkflow?.workflow_name ?? ''}
          selectedStageCode={selectedStageCode}
          onSelectStage={setSelectedStageCode}
        />
      ) : (
        <div className="w-64 flex-shrink-0 flex items-center justify-center bg-white"
          style={{ borderRight: '1px solid rgba(99,102,241,0.1)' }}>
          <div className="text-center text-slate-400 px-6">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3"
              style={{ background: '#f1f5f9' }}>
              <Layers className="h-6 w-6 text-slate-300" />
            </div>
            <p className="text-sm">Select a workflow to configure its stages</p>
          </div>
        </div>
      )}

      {/* ── Col 3: Form assignments / Transitions ── */}
      {selectedWfCode ? (
        <div className="flex-1 flex flex-col h-full overflow-hidden bg-white"
          style={{ borderLeft: '1px solid rgba(99,102,241,0.08)' }}>
          {/* Tab strip */}
          <div className="flex items-center px-5 bg-white flex-shrink-0"
            style={{ borderBottom: '1px solid #e8eaf0' }}>
            {[
              { key: 'assignments', label: 'Form Assignments', icon: FileText },
              { key: 'transitions', label: 'Transitions',      icon: GitBranch },
            ].map(({ key, label, icon: Icon }) => (
              <button key={key}
                onClick={() => setCol3Tab(key)}
                className="flex items-center gap-1.5 py-3 px-1 mr-6 text-sm font-semibold border-b-2 transition-colors"
                style={col3Tab === key
                  ? { borderColor: '#6366f1', color: '#6366f1' }
                  : { borderColor: 'transparent', color: '#64748b' }}>
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {col3Tab === 'assignments' && (
            <FormAssignmentsColumn
              key={`assign-col-${selectedWfCode}`}
              workflowCode={selectedWfCode}
              workflowName={selectedWorkflow?.workflow_name ?? ''}
              highlightStage={selectedStageCode}
            />
          )}
          {col3Tab === 'transitions' && (
            <TransitionsPanel
              key={`trans-col-${selectedWfCode}`}
              workflowCode={selectedWfCode}
              workflowName={selectedWorkflow?.workflow_name ?? ''}
            />
          )}
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center bg-white">
          <div className="text-center text-slate-400 px-6">
            <div className="w-16 h-16 rounded-3xl flex items-center justify-center mx-auto mb-4"
              style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.08), rgba(139,92,246,0.06))' }}>
              <GitBranch className="h-8 w-8" style={{ color: 'rgba(99,102,241,0.3)' }} />
            </div>
            <p className="text-base font-semibold text-slate-500">No workflow selected</p>
            <p className="text-sm mt-1 text-slate-400">Choose a workflow from the left panel to manage its stages and form assignments</p>
          </div>
        </div>
      )}
    </div>
  )
}
