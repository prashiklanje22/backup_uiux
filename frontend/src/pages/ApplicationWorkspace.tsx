import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  FolderPlus, Loader2, GitBranch, AlertCircle, ArrowRight,
} from 'lucide-react'
import client from '../core/api/client'

// ─── API ─────────────────────────────────────────────────────────────────────

const api = {
  listInboxWorkflows: () => client.get('/workflow-admin/workflows').then(r =>
    r.data.filter(w => w.inbox_mode && w.is_active)
  ),
  createApplication:  (d) => client.post('/applications', d).then(r => r.data),
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function ApplicationWorkspace() {
  const navigate = useNavigate()
  const [selectedWf, setSelectedWf] = useState('')

  const { data: workflows = [], isLoading } = useQuery({
    queryKey: ['inbox-workflows'],
    queryFn:  api.listInboxWorkflows,
    staleTime: 60_000,
  })

  const createMutation = useMutation({
    mutationFn: (workflow_code: any) => api.createApplication({ workflow_code }),
    onSuccess: (data) => {
      navigate(`/applications/${data.id}`)
    },
    onError: (e: any) => alert(e.response?.data?.detail || 'Failed to create application'),
  })

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400 gap-2">
        <Loader2 className="h-5 w-5 animate-spin" /><span>Loading…</span>
      </div>
    )
  }

  if (workflows.length === 0) {
    return (
      <div className="p-6">
        <div className="card p-12 text-center text-slate-400">
          <AlertCircle className="h-10 w-10 mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-medium">No inbox-mode workflows available</p>
          <p className="text-xs mt-1">
            Ask your administrator to create an inbox-mode workflow in Workflow Designer.
          </p>
        </div>
      </div>
    )
  }

  // If only one workflow, auto-create immediately
  if (workflows.length === 1 && !createMutation.data) {
    return (
      <div className="p-6">
        <div className="card p-8 max-w-md mx-auto text-center">
          <FolderPlus className="h-10 w-10 mx-auto mb-3 text-indigo-400" />
          <h2 className="text-lg font-semibold text-slate-800 mb-1">New Application</h2>
          <p className="text-sm text-slate-500 mb-4">
            Starting a new <strong>{workflows[0].workflow_name}</strong> application.
          </p>
          <button
            onClick={() => createMutation.mutate(workflows[0].workflow_code)}
            disabled={createMutation.isPending}
            className="btn-primary w-full flex items-center justify-center gap-2"
          >
            {createMutation.isPending
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : <ArrowRight className="h-4 w-4" />}
            {createMutation.isPending ? 'Creating…' : 'Start Application'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-2xl">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <FolderPlus className="h-5 w-5 text-indigo-500" />
          New Application
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">Select the type of application to start</p>
      </div>

      <div className="space-y-3">
        {workflows.map(wf => (
          <button
            key={wf.workflow_code}
            onClick={() => {
              setSelectedWf(wf.workflow_code)
              createMutation.mutate(wf.workflow_code)
            }}
            disabled={createMutation.isPending}
            className={`w-full flex items-center justify-between px-5 py-4 rounded-xl border-2 text-left transition-all
              ${selectedWf === wf.workflow_code && createMutation.isPending
                ? 'border-indigo-500 bg-indigo-50'
                : 'border-slate-200 bg-white hover:border-indigo-400 hover:shadow-sm'
              }`}
          >
            <div className="flex items-center gap-3">
              <GitBranch className="h-5 w-5 text-indigo-400 flex-shrink-0" />
              <div>
                <p className="font-semibold text-slate-800">{wf.workflow_name}</p>
                <p className="text-xs text-slate-400 font-mono mt-0.5">{wf.workflow_code}</p>
              </div>
            </div>
            {selectedWf === wf.workflow_code && createMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500 flex-shrink-0" />
            ) : (
              <ArrowRight className="h-4 w-4 text-slate-300 flex-shrink-0" />
            )}
          </button>
        ))}
      </div>
    </div>
  )
}
