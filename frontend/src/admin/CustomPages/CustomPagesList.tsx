import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { customPageApi } from '../../core/api/customPageApi'
import { FileCode2, Plus, Trash2, Pencil, AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

export default function CustomPagesList() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [deleteTarget, setDeleteTarget] = React.useState<any>(null)

  const { data: pages = [], isLoading } = useQuery({
    queryKey: ['custom-pages'],
    queryFn: customPageApi.list,
  })

  const deleteMutation = useMutation({
    mutationFn: (code: any) => customPageApi.delete(code),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['custom-pages'] })
      setDeleteTarget(null)
      toast.success('Page deleted')
    },
    onError: () => toast.error('Delete failed'),
  })

  return (
    <div className="min-h-full bg-slate-50/70">

      {/* Header */}
      <div className="bg-white border-b border-slate-200 shadow-sm px-6 py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-md shadow-violet-200">
              <FileCode2 className="text-white" style={{ width: 18, height: 18 }} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">Custom Pages</h1>
              <p className="text-sm text-slate-400 mt-0.5">Build React pages with the Monaco IDE editor</p>
            </div>
          </div>
          <button
            onClick={() => navigate('/admin/custom-pages/new')}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-xl transition-colors shadow-sm"
          >
            <Plus className="h-4 w-4" />
            New Page
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="px-6 py-8 max-w-6xl">
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm p-5 animate-pulse">
                <div className="h-10 w-10 rounded-xl bg-slate-200 mb-4" />
                <div className="h-4 bg-slate-200 rounded w-2/3 mb-2" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : pages.length === 0 ? (
          <div className="bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm p-16 text-center">
            <div className="h-16 w-16 rounded-2xl bg-violet-50 flex items-center justify-center mx-auto mb-4">
              <FileCode2 className="h-7 w-7 text-violet-300" />
            </div>
            <p className="font-semibold text-slate-500 text-sm">No custom pages yet</p>
            <p className="text-xs text-slate-400 mt-1 mb-6">
              Build React pages with a live Monaco editor — call any API, use Tailwind, ship instantly.
            </p>
            <button
              onClick={() => navigate('/admin/custom-pages/new')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-xl transition-colors shadow-sm"
            >
              <Plus className="h-4 w-4" /> Create First Page
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pages.map(page => (
              <div
                key={page.page_code}
                className="group relative bg-white rounded-2xl ring-1 ring-slate-200/80 shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 overflow-hidden cursor-pointer"
                onClick={() => navigate(`/custom/${page.page_code}`)}
              >
                <div className="h-1 w-full bg-gradient-to-r from-violet-400 to-purple-400 opacity-60 group-hover:opacity-100 transition-opacity" />
                <div className="p-5">
                  <div className="flex items-start justify-between mb-3">
                    <div className="h-10 w-10 rounded-xl bg-violet-50 group-hover:bg-violet-100 flex items-center justify-center transition-colors">
                      <FileCode2 className="h-5 w-5 text-violet-500" />
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={e => { e.stopPropagation(); navigate(`/admin/custom-pages/${page.page_code}`) }}
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                        title="Edit in Editor"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={e => { e.stopPropagation(); setDeleteTarget(page) }}
                        className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="font-bold text-slate-800 text-sm leading-snug">{page.page_title}</p>
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5 mb-2">{page.page_code}</p>
                  {page.description && (
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">{page.description}</p>
                  )}

                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        page.is_active
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-slate-100 text-slate-400'
                      }`}>
                        {page.is_active ? 'Active' : 'Inactive'}
                      </span>
                      {page.module_code && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-600">
                          {page.module_code}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-300 font-mono">
                      {page.updated_at ? new Date(page.updated_at).toLocaleDateString() : '—'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm ring-1 ring-slate-200/60 overflow-hidden">
            <div className="p-6">
              <div className="flex items-start gap-4">
                <div className="h-10 w-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
                  <AlertTriangle className="h-5 w-5 text-red-500" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Delete custom page?</p>
                  <p className="text-sm text-slate-500 mt-1">
                    <strong>{deleteTarget.page_title}</strong> will be permanently deleted. This cannot be undone.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-2 justify-end px-6 py-4 bg-slate-50 border-t border-slate-100">
              <button onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                Cancel
              </button>
              <button
                onClick={() => deleteMutation.mutate(deleteTarget.page_code)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors shadow-sm flex items-center gap-1.5"
              >
                {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
