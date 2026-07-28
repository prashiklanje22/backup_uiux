/**
 * Stage Role Permissions
 *
 * 3-column layout:
 *  Col 1  Workflow list — select a workflow
 *  Col 2  Stages in that workflow — select a stage
 *  Col 3  Role assignment — tick roles that can perform this stage's work
 *
 * Roles are attached globally per stage (cfg_stage_role).
 */
import React, { useState, useEffect, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  GitBranch, Layers, ShieldCheck, Check, Search,
  Loader2, ChevronRight, AlertCircle, Users,
} from 'lucide-react'
import { toast } from 'sonner'
import client from '../../core/api/client'

// ─── API ─────────────────────────────────────────────────────────────────────
const api = {
  listWorkflows: ()     => client.get('/workflow-admin/workflows').then(r => r.data),
  getWfStages:   (code) => client.get(`/workflow-admin/workflows/${code}/stages`).then(r => r.data),
  listAllRoles:  ()     => client.get('/roles').then(r => r.data),
  getStageRoles: (code) => client.get(`/admin/stages/${code}/roles`).then(r => r.data),
  setStageRoles: (code, role_codes) =>
    client.put(`/admin/stages/${code}/roles`, { role_codes }).then(r => r.data),
}

// ─── Category styles ──────────────────────────────────────────────────────────
const CAT_STYLE = {
  ADMIN:     { badge: 'bg-purple-100 text-purple-700 border-purple-200', dot: '#8b5cf6', icon: '👑' },
  MAKER:     { badge: 'bg-blue-100 text-blue-700 border-blue-200',       dot: '#3b82f6', icon: '✏️' },
  CHECKER:   { badge: 'bg-indigo-100 text-indigo-700 border-indigo-200', dot: '#6366f1', icon: '🔍' },
  APPROVER:  { badge: 'bg-green-100 text-green-700 border-green-200',    dot: '#10b981', icon: '✅' },
  AUDITOR:   { badge: 'bg-amber-100 text-amber-700 border-amber-200',    dot: '#f59e0b', icon: '📋' },
  VIEW_ONLY: { badge: 'bg-slate-100 text-slate-600 border-slate-200',    dot: '#64748b', icon: '👁' },
}
function catStyle(cat) {
  return CAT_STYLE[cat] ?? { badge: 'bg-slate-100 text-slate-600 border-slate-200', dot: '#94a3b8', icon: '•' }
}

// ══════════════════════════════════════════════════════════════════════════════
// COL 1 — WORKFLOW LIST (dark sidebar matching established pattern)
// ══════════════════════════════════════════════════════════════════════════════

function WorkflowColumn({ selectedCode, onSelect }) {
  const { data: workflows = [], isLoading } = useQuery({
    queryKey: ['sr-workflows'],
    queryFn:  api.listWorkflows,
  })

  return (
    <div className="w-52 flex-shrink-0 flex flex-col h-full overflow-hidden"
      style={{
        background: 'linear-gradient(160deg, #0f172a 0%, #1e2d50 55%, #243668 100%)',
        borderRight: '1px solid rgba(99,102,241,0.22)',
        boxShadow: '4px 0 24px rgba(0,0,0,0.25)',
      }}>

      {/* Header */}
      <div className="flex items-center gap-2.5 px-4 py-3 flex-shrink-0 relative"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.18)', background: 'rgba(99,102,241,0.06)' }}>
        <div className="absolute inset-0 pointer-events-none"
          style={{ background: 'radial-gradient(ellipse at top left, rgba(99,102,241,0.12), transparent 70%)' }} />
        <div className="relative w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 4px 12px rgba(99,102,241,0.5)' }}>
          <GitBranch className="h-3.5 w-3.5 text-white" />
        </div>
        <div className="relative">
          <span className="text-sm font-bold text-white">Workflows</span>
          <p className="text-[9px] font-semibold uppercase tracking-wider" style={{ color: 'rgba(165,180,252,0.5)' }}>Select to assign roles</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-2 space-y-0.5 px-2"
        style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(99,102,241,0.25) transparent' }}>
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} />
          </div>
        ) : workflows.length === 0 ? (
          <div className="flex flex-col items-center py-8 gap-2">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(99,102,241,0.12)' }}>
              <GitBranch className="h-5 w-5" style={{ color: 'rgba(165,180,252,0.4)' }} />
            </div>
            <p className="text-xs text-center" style={{ color: 'rgba(148,163,184,0.4)' }}>No workflows</p>
          </div>
        ) : workflows.map(wf => {
          const active = selectedCode === wf.workflow_code
          return (
            <button key={wf.workflow_code} type="button"
              onClick={() => onSelect(wf.workflow_code)}
              className="w-full text-left px-3 py-2.5 rounded-xl transition-all"
              style={active ? {
                background: 'linear-gradient(135deg, rgba(99,102,241,0.3), rgba(139,92,246,0.18))',
                boxShadow: 'inset 3px 0 0 #818cf8, 0 2px 8px rgba(99,102,241,0.15)',
                border: '1px solid rgba(99,102,241,0.25)',
              } : { border: '1px solid transparent' }}
              onMouseEnter={e => { if (!active) { e.currentTarget.style.background = 'rgba(99,102,241,0.1)'; e.currentTarget.style.borderColor = 'rgba(99,102,241,0.15)' } }}
              onMouseLeave={e => { if (!active) { e.currentTarget.style.background = ''; e.currentTarget.style.borderColor = 'transparent' } }}>
              <p className="text-sm font-semibold leading-tight truncate"
                style={{ color: active ? '#e0e7ff' : 'rgba(203,213,225,0.85)' }}>
                {wf.workflow_name}
              </p>
              <code className="text-[10px]"
                style={{ color: active ? 'rgba(165,180,252,0.65)' : 'rgba(100,116,139,0.7)' }}>
                {wf.workflow_code}
              </code>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// COL 2 — STAGES
// ══════════════════════════════════════════════════════════════════════════════

function StageColumn({ workflowCode, selectedStageCode, onSelect }) {
  const { data: allStages = [], isLoading } = useQuery({
    queryKey: ['sr-wf-stages', workflowCode],
    queryFn:  () => api.getWfStages(workflowCode),
    enabled:  !!workflowCode,
  })

  const stages = useMemo(
    () => allStages.filter(s => s.in_workflow).sort((a, b) => a.order_index - b.order_index),
    [allStages]
  )

  return (
    <div className="w-64 flex-shrink-0 flex flex-col h-full overflow-hidden bg-white"
      style={{ borderRight: '1px solid rgba(99,102,241,0.1)' }}>

      {/* Header */}
      <div className="px-4 py-3 flex-shrink-0"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.1)', background: 'linear-gradient(to bottom, rgba(99,102,241,0.04), #fff)' }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(99,102,241,0.1)' }}>
              <Layers className="h-3.5 w-3.5" style={{ color: '#6366f1' }} />
            </div>
            <span className="text-sm font-bold text-slate-800">Stages</span>
          </div>
          {workflowCode && (
            <code className="text-[10px] px-2 py-0.5 rounded-lg font-mono"
              style={{ background: 'rgba(99,102,241,0.08)', color: '#6366f1', border: '1px solid rgba(99,102,241,0.15)' }}>
              {workflowCode}
            </code>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
        {!workflowCode ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 px-4">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center"
              style={{ background: '#f1f5f9' }}>
              <Layers className="h-5 w-5 text-slate-300" />
            </div>
            <p className="text-xs text-center text-slate-400">Select a workflow first</p>
          </div>
        ) : isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} />
          </div>
        ) : stages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 px-4">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center"
              style={{ background: '#f1f5f9' }}>
              <Layers className="h-5 w-5 text-slate-300" />
            </div>
            <p className="text-xs text-center">No stages configured for this workflow</p>
          </div>
        ) : stages.map(stage => {
          const isSelected = stage.stage_code === selectedStageCode
          return (
            <button key={stage.stage_code} type="button"
              onClick={() => onSelect(isSelected ? null : stage.stage_code)}
              className="w-full text-left flex items-center gap-3 px-4 py-3 transition-all"
              style={isSelected
                ? { background: 'rgba(99,102,241,0.06)', borderLeft: '3px solid #6366f1' }
                : { borderLeft: '3px solid transparent' }}
              onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = '#f8faff' }}
              onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = '' }}>
              <span className={`flex-shrink-0 text-xs px-2 py-0.5 rounded border font-semibold ${stage.stage_color}`}>
                {`stage_${stage.stage_name}`}
              </span>
              <div className="flex-1" />
              <ChevronRight className="h-3.5 w-3.5 flex-shrink-0"
                style={{ color: isSelected ? '#6366f1' : '#cbd5e1' }} />
            </button>
          )
        })}
      </div>

      {/* Flow hint */}
      {stages.length > 1 && (
        <div className="px-4 py-3 flex-shrink-0"
          style={{ borderTop: '1px solid #f1f5f9', background: '#f8fafc' }}>
          <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-2">Flow</p>
          <div className="flex items-center gap-1 flex-wrap">
            {stages.map((s, i) => (
              <React.Fragment key={s.stage_code}>
                <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${s.stage_color}`}>
                  {`stage_${s.stage_name}`}
                </span>
                {i < stages.length - 1 && (
                  <ChevronRight className="h-2.5 w-2.5 text-slate-300" />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// COL 3 — ROLE ASSIGNMENT
// ══════════════════════════════════════════════════════════════════════════════

function RoleAssignmentPanel({ stageCode, stageName, stageColor }) {
  const qc = useQueryClient()
  const [selected, setSelected] = useState(new Set())
  const [dirty, setDirty]       = useState(false)
  const [search, setSearch]     = useState('')

  const { data: allRoles = [], isLoading: rolesLoading } = useQuery({
    queryKey: ['sr-all-roles'],
    queryFn:  api.listAllRoles,
  })

  const { data: stageRoles = [], isLoading: stageRolesLoading } = useQuery({
    queryKey: ['sr-stage-roles', stageCode],
    queryFn:  () => api.getStageRoles(stageCode),
    enabled:  !!stageCode,
  })

  useEffect(() => {
    setSelected(new Set(stageRoles.map(r => r.role_code)))
    setDirty(false)
  }, [stageRoles, stageCode])

  const saveMutation = useMutation({
    mutationFn: () => api.setStageRoles(stageCode, [...selected]),
    onSuccess: () => {
      toast.success('Stage roles saved successfully')
      qc.invalidateQueries({ queryKey: ['sr-stage-roles', stageCode] })
      qc.invalidateQueries({ queryKey: ['ac-users'] })
      setDirty(false)
    },
    onError: (e: any) => toast.error(e.response?.data?.detail || 'Failed to save stage roles'),
  })

  const toggle = (code) => {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(code) ? next.delete(code) : next.add(code)
      return next
    })
    setDirty(true)
  }

  const selectAll   = () => { setSelected(new Set(allRoles.map(r => r.role_code))); setDirty(true) }
  const deselectAll = () => { setSelected(new Set()); setDirty(true) }

  const filtered = useMemo<any>(() =>
    allRoles.filter(r =>
      !search ||
      r.role_code.toLowerCase().includes(search.toLowerCase()) ||
      r.role_name.toLowerCase().includes(search.toLowerCase())
    ),
    [allRoles, search]
  )

  const grouped = useMemo<any>(() =>
    filtered.reduce((acc: Record<string, any[]>, r: any) => {
      const cat = r.role_category || 'Other'
      if (!acc[cat]) acc[cat] = []
      acc[cat].push(r)
      return acc
    }, {} as Record<string, any[]>),
    [filtered]
  )

  const isLoading = rolesLoading || stageRolesLoading
  const selectedCount = selected.size
  const totalCount = allRoles.length

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white">

      {/* ── Premium header ── */}
      <div className="flex items-center justify-between px-5 py-3 flex-shrink-0"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.1)', background: 'linear-gradient(to bottom, rgba(99,102,241,0.04), #fff)' }}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 4px 12px rgba(99,102,241,0.35)' }}>
            <ShieldCheck className="h-4.5 w-4.5 text-white" style={{ height: '1.1rem', width: '1.1rem' }} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-xs px-2 py-0.5 rounded border font-bold ${stageColor || 'bg-blue-100 text-blue-700 border-blue-200'}`}>
                {stageName}
              </span>
              <p className="text-sm font-bold text-slate-800">Stage Permissions</p>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              <span className="font-semibold" style={{ color: '#6366f1' }}>{selectedCount}</span>
              <span className="text-slate-400"> of {totalCount} roles</span> can perform this stage's work
            </p>
          </div>
        </div>
        <button onClick={() => saveMutation.mutate()}
          disabled={!dirty || saveMutation.isPending}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white transition-all"
          style={dirty && !saveMutation.isPending
            ? { background: 'linear-gradient(135deg, #6366f1, #4338ca)', boxShadow: '0 4px 12px rgba(99,102,241,0.35)' }
            : { background: '#e2e8f0', color: '#94a3b8', cursor: 'not-allowed' }}>
          {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save
        </button>
      </div>

      {/* ── Info banner ── */}
      <div className="flex items-start gap-2.5 mx-5 mt-3 mb-2 px-4 py-3 rounded-xl flex-shrink-0"
        style={{ background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.15)' }}>
        <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" style={{ color: '#6366f1' }} />
        <span className="text-xs leading-relaxed" style={{ color: '#4338ca' }}>
          Users with any of the ticked roles will be able to perform{' '}
          <strong>{stageName}</strong> stage actions on forms that include this stage in their workflow.
        </span>
      </div>

      {/* ── Search + bulk controls ── */}
      <div className="flex items-center gap-2 px-5 mb-3 flex-shrink-0">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          <input
            className="w-full pl-7 pr-3 py-1.5 text-sm rounded-xl outline-none transition-all"
            style={{ border: '1px solid #e2e8f0', background: '#f8fafc' }}
            placeholder="Search roles…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onFocus={e => { e.currentTarget.style.borderColor = '#6366f1'; e.currentTarget.style.background = '#fff'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(99,102,241,0.1)' }}
            onBlur={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.boxShadow = 'none' }}
          />
        </div>

        {/* Bulk toggles */}
        <div className="flex items-center gap-1 rounded-xl p-0.5" style={{ background: '#f1f5f9', border: '1px solid #e2e8f0' }}>
          <button onClick={selectAll}
            className="text-xs font-bold px-3 py-1.5 rounded-lg transition-all"
            style={{ color: '#6366f1' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(99,102,241,0.08)' }}
            onMouseLeave={e => { e.currentTarget.style.background = '' }}>
            All
          </button>
          <div className="w-px h-3" style={{ background: '#cbd5e1' }} />
          <button onClick={deselectAll}
            className="text-xs font-bold px-3 py-1.5 rounded-lg transition-all"
            style={{ color: '#64748b' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(100,116,139,0.08)' }}
            onMouseLeave={e => { e.currentTarget.style.background = '' }}>
            None
          </button>
        </div>
      </div>

      {/* ── Role list ── */}
      <div className="flex-1 overflow-y-auto px-5 pb-4 space-y-5" style={{ scrollbarWidth: 'thin' }}>
        {isLoading ? (
          <div className="flex items-center justify-center py-12 gap-2 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: '#6366f1' }} />
            <span className="text-sm">Loading…</span>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">No roles found</p>
        ) : Object.entries<any>(grouped).map(([cat, roles]: [string, any[]], gi: number) => {
          const cs = catStyle(cat)
          const assignedInGroup = roles.filter((r: any) => selected.has(r.role_code)).length
          return (
            <div key={`cat-${gi}-${cat}`}>
              {/* Category header */}
              <div className="flex items-center gap-2 mb-2 px-1">
                <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: cs.dot }} />
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{cat}</p>
                {assignedInGroup > 0 && (
                  <span className="ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                    style={{ background: `${cs.dot}18`, color: cs.dot }}>
                    {assignedInGroup}/{roles.length}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                {roles.map(role => {
                  const isChecked = selected.has(role.role_code)
                  const cs = catStyle(role.role_category)
                  return (
                    <button key={role.role_code} type="button"
                      onClick={() => toggle(role.role_code)}
                      disabled={!role.is_active}
                      className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl border text-left transition-all"
                      style={isChecked
                        ? {
                            background: 'rgba(99,102,241,0.06)',
                            borderColor: 'rgba(99,102,241,0.25)',
                            boxShadow: '0 1px 4px rgba(99,102,241,0.1)',
                          }
                        : { background: '#fff', borderColor: '#e2e8f0' }}
                      onMouseEnter={e => {
                        if (!isChecked && role.is_active) {
                          e.currentTarget.style.borderColor = '#c7d2fe'
                          e.currentTarget.style.background = '#f8faff'
                        }
                      }}
                      onMouseLeave={e => {
                        if (!isChecked) {
                          e.currentTarget.style.borderColor = '#e2e8f0'
                          e.currentTarget.style.background = '#fff'
                        }
                      }}>

                      {/* Custom checkbox */}
                      <div className="flex-shrink-0 rounded-lg flex items-center justify-center transition-all"
                        style={{
                          width: 20, height: 20,
                          background: isChecked ? '#6366f1' : '#fff',
                          border: isChecked ? '2px solid #6366f1' : '2px solid #cbd5e1',
                          boxShadow: isChecked ? '0 2px 6px rgba(99,102,241,0.3)' : 'none',
                        }}>
                        {isChecked && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                      </div>

                      {/* Role info */}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-800 leading-tight">
                          {role.role_name}
                        </p>
                        <code className="text-[10px] font-mono" style={{ color: '#94a3b8' }}>
                          {role.role_code}
                        </code>
                      </div>

                      {/* Category badge */}
                      <span className={`flex-shrink-0 text-[10px] px-2 py-0.5 rounded-lg border font-bold ${cs.badge}`}>
                        {role.role_category || 'Other'}
                      </span>

                      {/* Checked indicator */}
                      {isChecked && (
                        <span className="text-xs font-bold flex-shrink-0" style={{ color: '#6366f1' }}>✓</span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ══════════════════════════════════════════════════════════════════════════════

export default function StageRoles() {
  const [selectedWf, setSelectedWf]       = useState<any>(null)
  const [selectedStage, setSelectedStage] = useState<any>(null)

  const { data: wfStages = [] } = useQuery({
    queryKey: ['sr-wf-stages', selectedWf],
    queryFn:  () => api.getWfStages(selectedWf),
    enabled:  !!selectedWf,
  })

  const stageInfo = wfStages.find(s => s.stage_code === selectedStage) ?? null

  const handleSelectWorkflow = (code) => {
    setSelectedWf(code)
    setSelectedStage(null)
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#f4f6fb' }}>

      {/* Col 1: Workflow list */}
      <WorkflowColumn selectedCode={selectedWf} onSelect={handleSelectWorkflow} />

      {/* Col 2: Stages */}
      <StageColumn
        workflowCode={selectedWf}
        selectedStageCode={selectedStage}
        onSelect={setSelectedStage}
      />

      {/* Col 3: Role assignment or empty state */}
      {selectedStage && stageInfo ? (
        <RoleAssignmentPanel
          key={selectedStage}
          stageCode={selectedStage}
          stageName={`stage_${stageInfo.stage_name}`}
          stageColor={stageInfo.stage_color}
        />
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center bg-white"
          style={{ borderLeft: '1px solid rgba(99,102,241,0.08)' }}>
          <div className="text-center px-6 max-w-xs">
            <div className="w-16 h-16 rounded-3xl flex items-center justify-center mx-auto mb-4"
              style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.08), rgba(139,92,246,0.06))' }}>
              <Users className="h-8 w-8" style={{ color: 'rgba(99,102,241,0.3)' }} />
            </div>
            <p className="text-base font-semibold text-slate-500 mb-1">
              {selectedWf ? 'Select a stage' : 'Select a workflow'}
            </p>
            <p className="text-sm text-slate-400 leading-relaxed">
              {selectedWf
                ? 'Choose a stage from the middle panel to assign roles that can perform its work.'
                : 'Choose a workflow, then a stage. Roles assigned here control which users can act on that stage.'}
            </p>

            {/* Step indicator */}
            <div className="flex items-center justify-center gap-2 mt-5">
              {[
                { step: 1, label: 'Workflow', done: !!selectedWf },
                { step: 2, label: 'Stage',    done: !!selectedStage },
                { step: 3, label: 'Roles',    done: false },
              ].map((s, i) => (
                <React.Fragment key={s.step}>
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold"
                      style={s.done
                        ? { background: '#6366f1', color: '#fff' }
                        : { background: '#f1f5f9', color: '#94a3b8', border: '1px solid #e2e8f0' }}>
                      {s.done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : s.step}
                    </div>
                    <span className="text-[10px] font-semibold"
                      style={{ color: s.done ? '#6366f1' : '#94a3b8' }}>
                      {s.label}
                    </span>
                  </div>
                  {i < 2 && (
                    <div className="w-6 h-px mb-4" style={{ background: '#e2e8f0' }} />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
