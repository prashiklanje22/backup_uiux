import React, { useState, useEffect, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { X, Check, Loader2, AlertCircle, GitBranch } from 'lucide-react'
import client from '../../core/api/client'

export default function StageActionsPanel({ tableCode, stageCode, onClose }) {
  const queryClient = useQueryClient()

  const [localAssignments, setLocalAssignments] = useState(new Map())
  const [dirty, setDirty] = useState(false)

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['form-stage-transitions', tableCode],
    queryFn: async () => {
      const res = await client.get(`/admin/forms/${tableCode}/stage-transitions`)
      return res.data
    },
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
    mutationFn: async (payload: any) => {
      const res = await client.put(`/admin/forms/${tableCode}/stage-transitions`, payload)
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['form-stage-transitions', tableCode] })
      setDirty(false)
    },
  })

  // ── Group transitions by action_code so each action appears exactly once ──
  // e.g. "Return for Correction" covers both SUBMITTED→RETURNED and VERIFIED→RETURNED
  const actionGroups = useMemo<any>(() => {
    const transitions = data?.transitions ?? []
    const groups = new Map()
    for (const t of transitions) {
      if (!groups.has(t.action_code)) {
        groups.set(t.action_code, {
          action_code:  t.action_code,
          action_label: t.action_label,
          is_active:    t.is_active,
          ids:          [],           // all transition IDs sharing this action_code
          paths:        [],           // for display: ["DRAFT → SUBMITTED", ...]
        })
      }
      const g = groups.get(t.action_code)
      g.ids.push(t.id)
      g.paths.push(`${t.from_status} → ${t.to_status}`)
      // if ANY transition in the group is active, the group is active
      if (t.is_active !== false) g.is_active = true
    }
    return [...groups.values()]
  }, [data])

  // Is a stage assigned to a group? True if assigned in ANY of the group's transitions
  const isGroupAssigned = (group, stage) =>
    group.ids.some(id => (localAssignments.get(id) ?? new Set()).has(stage))

  // Toggle a stage for a whole group — add/remove from ALL transitions in the group
  const handleGroupToggle = (group, stage) => {
    const currentlyOn = isGroupAssigned(group, stage)
    setLocalAssignments(prev => {
      const next = new Map(prev)
      for (const id of group.ids) {
        const s = new Set(next.get(id) ?? [])
        if (currentlyOn) s.delete(stage)
        else s.add(stage)
        next.set(id, s)
      }
      return next
    })
    setDirty(true)
  }

  const handleSave = () => {
    if (!dirty || saveMutation.isPending) return
    const transitions: any[] = []
    for (const [id, stageSet] of localAssignments.entries()) {
      transitions.push({ id, assigned_stages: [...stageSet] })
    }
    saveMutation.mutate({ transitions })
  }

  const stages           = data?.stages ?? []
  const workflowCode     = data?.workflow_code
  const selectedStageInfo = stages.find(s => s.stage_code === stageCode) ?? null

  const noWorkflow = data && !workflowCode
  const noStages   = data && workflowCode && stages.length === 0
  const ready      = !isLoading && !isError && workflowCode && stages.length > 0

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 overflow-y-auto pt-6 pb-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4">

        {/* ── HEADER ────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-5 h-5 text-slate-500 flex-shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-800 leading-tight">
                {stageCode && selectedStageInfo ? (
                  <>
                    <span className={`inline-block px-2 py-0.5 rounded border text-xs font-bold mr-2 ${selectedStageInfo.stage_color}`}>
                      {`stage_${selectedStageInfo.stage_name}`}
                    </span>
                    Stage Transitions
                  </>
                ) : (
                  <>Stage Actions — <span className="font-mono text-slate-600">{tableCode}</span></>
                )}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">{tableCode}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSave}
              disabled={!dirty || saveMutation.isPending}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-medium transition-colors
                ${dirty && !saveMutation.isPending
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'}`}
            >
              {saveMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ── BODY ──────────────────────────────────────────────────────── */}
        <div className="p-6">

          {/* Info banner */}
          <div className="mb-5 flex items-start gap-2.5 rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-700">
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>
              {stageCode
                ? <>Toggle which actions the <strong>{stageCode}</strong> stage can perform. <strong>ADMIN</strong> always retains access.</>
                : <>Each row is a workflow action. Tick which stage can perform it. <strong>ADMIN</strong> always has access.</>}
            </span>
          </div>

          {/* Loading */}
          {isLoading && (
            <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
              <Loader2 className="w-5 h-5 animate-spin" /><span className="text-sm">Loading…</span>
            </div>
          )}

          {/* Error */}
          {isError && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error?.message ?? 'Failed to load stage transitions.'}</span>
            </div>
          )}

          {noWorkflow && (
            <div className="py-12 text-center text-sm text-slate-500">No workflow assigned to this form.</div>
          )}
          {noStages && (
            <div className="py-12 text-center text-sm text-slate-500">No stages configured for this form yet.</div>
          )}

          {/* ── Single-stage list view (stageCode provided) ─────────────── */}
          {ready && stageCode && (
            <div className="space-y-2">
              {actionGroups.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">No transitions defined for this workflow yet.</p>
              ) : actionGroups.map(group => {
                const isInactive = group.is_active === false
                const isAssigned = isGroupAssigned(group, stageCode)
                return (
                  <button
                    key={group.action_code}
                    type="button"
                    disabled={isInactive}
                    onClick={() => !isInactive && handleGroupToggle(group, stageCode)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg border text-left transition-all
                      ${isAssigned ? 'bg-green-50 border-green-300' : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'}
                      ${isInactive ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    {/* Checkbox */}
                    <div
                      className={`flex-shrink-0 rounded border-2 flex items-center justify-center
                        ${isAssigned ? 'bg-green-600 border-green-600' : 'border-slate-300'}`}
                      style={{ width: 20, height: 20 }}
                    >
                      {isAssigned && <Check className="w-3 h-3 text-white" />}
                    </div>

                    {/* Label + paths */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800 leading-tight">{group.action_label}</p>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                        {group.paths.join(' · ')}
                      </p>
                    </div>

                    {isAssigned && <span className="text-xs text-green-600 font-semibold flex-shrink-0">✓ can perform</span>}
                    {isInactive && <span className="text-xs text-slate-400 flex-shrink-0">inactive</span>}
                  </button>
                )
              })}
            </div>
          )}

          {/* ── Full matrix view (no stageCode) ─────────────────────────── */}
          {ready && !stageCode && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="text-left px-3 py-2.5 font-medium text-slate-600 min-w-[200px]">Action</th>
                    {stages.map(stage => (
                      <th key={stage.stage_code} className="px-3 py-2.5 text-center min-w-[100px]">
                        <span className={`inline-block px-2 py-0.5 rounded border text-xs font-medium ${stage.stage_color}`}>
                          {`stage_${stage.stage_name}`}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {actionGroups.map(group => {
                    const isInactive = group.is_active === false
                    return (
                      <tr key={group.action_code}
                        className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${isInactive ? 'opacity-40' : ''}`}
                      >
                        <td className="px-3 py-2.5">
                          <p className="text-sm font-semibold text-slate-800">{group.action_label}</p>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5">{group.paths.join(' · ')}</p>
                        </td>
                        {stages.map(stage => {
                          const isAssigned = isGroupAssigned(group, stage.stage_code)
                          return (
                            <td key={stage.stage_code} className="px-3 py-2.5 text-center">
                              <div className="flex items-center justify-center">
                                <button
                                  disabled={isInactive}
                                  onClick={() => !isInactive && handleGroupToggle(group, stage.stage_code)}
                                  className={isAssigned
                                    ? 'bg-green-100 text-green-700 border border-green-300 rounded-lg w-9 h-9 flex items-center justify-center transition-colors'
                                    : 'bg-slate-50 text-slate-300 border border-slate-200 rounded-lg w-9 h-9 flex items-center justify-center hover:border-slate-300 transition-colors'}
                                >
                                  {isAssigned ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                                </button>
                              </div>
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                  {actionGroups.length === 0 && (
                    <tr>
                      <td colSpan={stages.length + 1} className="px-3 py-10 text-center text-sm text-slate-400">
                        No transitions defined for this workflow yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Save error */}
          {saveMutation.isError && (
            <div className="mt-4 flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{saveMutation.error?.message ?? 'Save failed. Please try again.'}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
