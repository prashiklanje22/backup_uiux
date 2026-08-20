import React, { useState } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { FolderPlus, Loader2, ArrowRight, AlertCircle } from 'lucide-react'

import client from '../core/api/client'
import { useI18n } from '../core/i18n'

export default function NewApplicationPage() {
  const { t } = useI18n()
  const navigate  = useNavigate()
  const [selected, setSelected] = useState('')
  const [error, setError]       = useState('')

  const { data: workflows = [], isLoading } = useQuery({
    queryKey: ['workflows-inbox'],
    queryFn:  () => client.get('/workflow-admin/workflows').then(r => r.data),
    staleTime: 60_000,
  })

  // Only show inbox-mode workflows for application creation
  const inboxWorkflows = workflows.filter(w => w.inbox_mode)

  const createMutation = useMutation({
    mutationFn: (code: any) => client.post('/applications', { workflow_code: code }).then(r => r.data),
    onSuccess: (app) => navigate(`/applications/${app.id}`),
    onError:   (e: any)   => setError(e.response?.data?.detail || 'Failed to create application'),
  })

  return (
    <div className="p-6 max-w-lg">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <FolderPlus className="h-5 w-5 text-indigo-500" />
          New Application
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">{t('newapp_subtitle')}</p>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-slate-400 py-8">
          <Loader2 className="h-5 w-5 animate-spin" /><span className="text-sm">Loading workflows…</span>
        </div>
      ) : inboxWorkflows.length === 0 ? (
        <div className="card p-8 text-center text-slate-400">
          <p className="text-sm font-medium">No inbox-mode workflows configured</p>
          <p className="text-xs mt-1">Go to Admin → Workflow Designer and enable "Inbox Mode" on a workflow</p>
        </div>
      ) : (
        <div className="space-y-3">
          {error && (
            <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />{error}
            </div>
          )}
          {inboxWorkflows.map(wf => (
            <button key={wf.workflow_code} type="button"
              onClick={() => setSelected(wf.workflow_code)}
              className={`w-full text-left card p-4 border-2 transition-all hover:shadow-md
                ${selected === wf.workflow_code
                  ? 'border-indigo-500 bg-indigo-50'
                  : 'border-transparent hover:border-indigo-200'}`}>
              <p className="text-sm font-semibold text-slate-800">{wf.workflow_name}</p>
              <p className="text-xs text-slate-400 font-mono mt-0.5">{wf.workflow_code}</p>
            </button>
          ))}

          <button
            disabled={!selected || createMutation.isPending}
            onClick={() => createMutation.mutate(selected)}
            className={`mt-4 w-full btn-primary flex items-center justify-center gap-2 py-3
              ${(!selected || createMutation.isPending) ? 'opacity-40 cursor-not-allowed' : ''}`}>
            {createMutation.isPending
              ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating…</>
              : <><ArrowRight className="h-4 w-4" /> Start Application</>}
          </button>
        </div>
      )}
    </div>
  )
}
