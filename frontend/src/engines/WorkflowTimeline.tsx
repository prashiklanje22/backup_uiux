import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle, RotateCcw, XCircle, Send, Clock, Loader2 } from 'lucide-react'

const ACTION_ICONS = {
  SUBMIT:  Send,
  APPROVE: CheckCircle,
  RETURN:  RotateCcw,
  REJECT:  XCircle,
}

const ACTION_COLORS = {
  SUBMIT:  'bg-blue-100 text-blue-600 border-blue-200',
  APPROVE: 'bg-green-100 text-green-600 border-green-200',
  RETURN:  'bg-amber-100 text-amber-600 border-amber-200',
  REJECT:  'bg-red-100 text-red-600 border-red-200',
}

const STATUS_COLORS = {
  DRAFT:     'text-slate-500',
  SUBMITTED: 'text-blue-600',
  APPROVED:  'text-green-600',
  RETURNED:  'text-amber-600',
  REJECTED:  'text-red-600',
}

function formatDateTime(iso) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    }).format(new Date(iso))
  } catch { return iso }
}

/**
 * WorkflowTimeline — shows the approval history for a generated form record.
 *
 * Props:
 *   apiModule  — the API module (e.g. budgetAllocationApi) with a .history(id) method
 *   recordId   — the record's ID
 *   tableCode  — for the query cache key
 */
export default function WorkflowTimeline({ apiModule, recordId, tableCode }: { apiModule?: any; recordId?: any; tableCode?: any }) {
  const [searchParams] = useSearchParams()
  const isEmbed = searchParams.get('embed') === '1'

  const { data: history = [], isLoading } = useQuery({
    queryKey: [`${tableCode}-history`, recordId],
    queryFn:  () => apiModule.history(recordId),
    enabled:  !!recordId && recordId !== 'new' && !isEmbed,
  })

  if (!recordId || recordId === 'new' || isEmbed) return null

  return (
    <div className="card">
      <div className="px-5 py-4 border-b border-slate-200">
        <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <Clock className="h-4 w-4 text-indigo-500" />
          Workflow History
        </h3>
      </div>

      <div className="p-5">
        {isLoading ? (
          <div className="flex items-center gap-2 text-slate-400 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : history.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-4">
            No actions taken yet. Submit the record to start the workflow.
          </p>
        ) : (
          <div className="relative">
            {/* Vertical line */}
            <div className="absolute left-5 top-5 bottom-0 w-0.5 bg-slate-100" />

            <div className="space-y-4">
              {history.map((h, i) => {
                const Icon       = ACTION_ICONS[h.action_code]   || Clock
                const colorClass = ACTION_COLORS[h.action_code]  || 'bg-slate-100 text-slate-600 border-slate-200'
                const isLast     = i === history.length - 1

                return (
                  <div key={h.id} className="flex gap-4 relative">
                    {/* Icon circle */}
                    <div className={`flex-shrink-0 w-10 h-10 rounded-full border-2 flex items-center justify-center z-10 ${colorClass}`}>
                      <Icon className="h-4 w-4" />
                    </div>

                    {/* Content */}
                    <div className={`flex-1 pb-4 ${isLast ? '' : 'border-b border-slate-50'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-800">
                            {h.action_label || h.action_code}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            by <span className="font-medium text-slate-700">
                              {h.action_by_name || `User #${h.action_by}`}
                            </span>
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-xs text-slate-400">{formatDateTime(h.action_at)}</p>
                          {h.from_status && h.to_status && (
                            <p className="text-xs mt-0.5">
                              <span className={`font-medium ${STATUS_COLORS[h.from_status] || 'text-slate-500'}`}>
                                {h.from_status}
                              </span>
                              <span className="text-slate-300 mx-1">→</span>
                              <span className={`font-medium ${STATUS_COLORS[h.to_status] || 'text-slate-500'}`}>
                                {h.to_status}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>
                      {h.remarks && (
                        <p className="mt-2 text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2 italic">
                          "{h.remarks}"
                        </p>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
