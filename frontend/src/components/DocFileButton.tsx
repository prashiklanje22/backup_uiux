import React, { useState } from 'react'
import { Download, Eye, X, Loader2 } from 'lucide-react'
import client from '../core/api/client'

const IMAGE_TYPES = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'])
const PDF_TYPES   = new Set(['pdf'])

function isViewable(ext) {
  return IMAGE_TYPES.has(ext) || PDF_TYPES.has(ext)
}

async function fetchBlob(uploadId) {
  const r = await client.get(`/doc-checklist/uploads/${uploadId}/download`, { responseType: 'blob' })
  return r.data
}

/**
 * DocFileButton — authenticated view/download button for uploaded documents.
 * - PDF / images: shows inline viewer modal (no raw URL exposed)
 * - Other formats: triggers an authenticated download
 */
export function DocFileButton({ upload }) {
  const [loading, setLoading] = useState(false)
  const [blobUrl, setBlobUrl] = useState<any>(null)
  const [viewing, setViewing] = useState(false)
  const [error, setError]     = useState<any>(null)

  const ext      = (upload?.file_type || '').toLowerCase()
  const viewable = isViewable(ext)
  const isImage  = IMAGE_TYPES.has(ext)

  async function openViewer() {
    if (blobUrl) { setViewing(true); return }
    setLoading(true); setError(null)
    try {
      const blob = await fetchBlob(upload.id)
      setBlobUrl(URL.createObjectURL(blob))
      setViewing(true)
    } catch {
      setError('Failed to load file')
    } finally {
      setLoading(false)
    }
  }

  async function triggerDownload() {
    setLoading(true); setError(null)
    try {
      const blob = await fetchBlob(upload.id)
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement('a')
      a.href = url; a.download = upload.original_name; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch {
      setError('Download failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {viewable ? (
        <button
          onClick={openViewer}
          disabled={loading}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
          {loading ? 'Loading…' : 'View'}
        </button>
      ) : (
        <button
          onClick={triggerDownload}
          disabled={loading}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          {loading ? 'Downloading…' : 'Download'}
        </button>
      )}

      {error && <span className="text-xs text-red-500 ml-1">{error}</span>}

      {/* ── Viewer modal ── */}
      {viewing && blobUrl && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-[200] p-4"
          onClick={e => { if (e.target === e.currentTarget) setViewing(false) }}
        >
          <div className="bg-white rounded-xl shadow-2xl flex flex-col w-full max-w-4xl max-h-[90vh]">
            {/* header */}
            <div className="flex items-center justify-between px-4 py-3 border-b flex-shrink-0">
              <span className="text-sm font-medium text-slate-700 truncate pr-4">{upload.original_name}</span>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={triggerDownload}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
                <button
                  onClick={() => setViewing(false)}
                  className="p-1 rounded hover:bg-slate-100 transition-colors"
                >
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>
            </div>
            {/* content */}
            <div className="flex-1 min-h-0 overflow-hidden rounded-b-xl">
              {isImage ? (
                <div className="flex items-center justify-center h-full p-4 overflow-auto bg-slate-50" style={{ minHeight: '60vh' }}>
                  <img
                    src={blobUrl}
                    alt={upload.original_name}
                    className="max-w-full max-h-[75vh] object-contain rounded"
                  />
                </div>
              ) : (
                <iframe
                  src={blobUrl}
                  title={upload.original_name}
                  className="w-full rounded-b-xl"
                  style={{ height: '75vh' }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default DocFileButton
