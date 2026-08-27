/**
 * InteractiveTable — APEX-style results grid
 * Features: sort, filter row, pagination, CSV export, aggregates,
 *           row highlighting, cell formatting (badge/currency/date/number)
 */
import React, { useState, useEffect, useMemo, useRef } from 'react'
import client from '../../core/api/client'
import {
  Play, Loader2, AlertCircle, Download, Filter, Search,
  ChevronUp, ChevronDown, ChevronsUpDown, X, SlidersHorizontal,
  Eye, EyeOff, FileText,
} from 'lucide-react'

// ─── Constants ────────────────────────────────────────────────────────────────
export const STATUS_COLORS = {
  APPROVED: 'bg-green-100 text-green-800 border-green-200',
  ACTIVE: 'bg-green-100 text-green-800 border-green-200',
  SANCTIONED: 'bg-green-100 text-green-800 border-green-200',
  SUBMITTED: 'bg-blue-100 text-blue-800 border-blue-200',
  PENDING: 'bg-amber-100 text-amber-800 border-amber-200',
  REJECTED: 'bg-red-100 text-red-800 border-red-200',
  CANCELLED: 'bg-red-100 text-red-800 border-red-200',
  INACTIVE: 'bg-gray-100 text-gray-600 border-gray-200',
  DRAFT: 'bg-slate-100 text-slate-600 border-slate-200',
  YES: 'bg-green-100 text-green-800 border-green-200',
  NO: 'bg-red-100 text-red-800 border-red-200',
}

export const FORMAT_OPTIONS = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'currency', label: 'Currency (₹)' },
  { value: 'date', label: 'Date' },
  { value: 'badge', label: 'Badge' },
]

// ─── Formatters ───────────────────────────────────────────────────────────────
export const fmtCurrency = (v) =>
  `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const fmtNumber = (v) => Number(v).toLocaleString('en-IN')

export const fmtDate = (v) => {
  try {
    const d = new Date(v)
    return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return String(v) }
}

export const exportCsv = (columns, rows, colConfig = {}, name = 'report') => {
  const vis = columns.filter(c => colConfig[c]?.visible !== false)
  const header = vis.map(c => colConfig[c]?.label || c).join(',')
  const body = rows.map((row, i) =>
    vis.map(c => {
      // Apply merge: same value as row above → export blank (mirrors table display)
      if (colConfig[c]?.merge && i > 0 && rows[i - 1][c] === row[c]) return ''
      const v = row[c]
      if (v === null || v === undefined) return ''
      const s = String(v)
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"` : s
    }).join(',')
  ).join('\n')
  const blob = new Blob([header + '\n' + body], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` })
  a.click(); URL.revokeObjectURL(url)
}

// ─── Excel (xlsx) export ──────────────────────────────────────────────────────
export const exportXlsx = async (columns, rows, colConfig = {}, name = 'report') => {
  const XLSX = await import('xlsx')  // dynamic import keeps xlsx out of the initial bundle
  const vis = columns.filter(c => colConfig[c]?.visible !== false)
  const data = rows.map((row, i) => {
    const o: any = {}
    vis.forEach(c => {
      const label = colConfig[c]?.label || c
      // merge: same value as row above → blank (mirrors table display + CSV)
      o[label] = (colConfig[c]?.merge && i > 0 && rows[i - 1][c] === row[c]) ? '' : (row[c] ?? '')
    })
    return o
  })
  const ws = XLSX.utils.json_to_sheet(data)
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Data')
  XLSX.writeFile(wb, `${name}.xlsx`)
}

// ─── PDF export ───────────────────────────────────────────────────────────────
export const exportPdf = async (columns, rows, colConfig = {}, name = 'report') => {
  // Dynamic import keeps PDF library out of the initial bundle
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])

  const vis = columns.filter(c => colConfig[c]?.visible !== false)

  // ── Header row ──
  const head = [vis.map(c => colConfig[c]?.label || c)]

  // ── Body rows (apply merge + formatting) ──
  const body = rows.map((row, i) =>
    vis.map(c => {
      if (colConfig[c]?.merge && i > 0 && rows[i - 1][c] === row[c]) return ''
      const v = row[c]
      if (v === null || v === undefined) return ''
      const fmt = colConfig[c]?.format || 'text'
      if (fmt === 'currency' && !isNaN(Number(v))) return fmtCurrency(v)
      if (fmt === 'number' && !isNaN(Number(v))) return fmtNumber(v)
      if (fmt === 'date') return fmtDate(v)
      return String(v)
    })
  )

  // ── Column alignment ──
  const columnStyles: any = {}
  vis.forEach((c, i) => {
    columnStyles[i] = { halign: colConfig[c]?.align || 'left' }
  })

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.width
  const pageH = doc.internal.pageSize.height

  // ── Title ──
  doc.setFontSize(13)
  doc.setTextColor(30, 41, 59)
  doc.setFont('helvetica', 'bold')
  doc.text(name, 14, 15)

  // ── Subtitle ──
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100, 116, 139)
  const now = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  doc.text(`${rows.length.toLocaleString()} rows  ·  Exported ${now}`, 14, 21)

  // ── Table ──
  autoTable(doc, {
    head,
    body,
    startY: 27,
    columnStyles,
    margin: { left: 14, right: 14 },
    styles: {
      fontSize: 7.5,
      cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 },
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [51, 65, 85],   // slate-700
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],  // slate-50
    },
    tableLineColor: [226, 232, 240],  // slate-200
    tableLineWidth: 0.1,
  })

  // ── Page numbers (added after table so total count is known) ──
  const total = (doc.internal as any).getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    doc.setFontSize(7)
    doc.setTextColor(148, 163, 184)
    doc.setFont('helvetica', 'normal')
    doc.text(`Page ${p} of ${total}`, pageW - 14, pageH - 7, { align: 'right' })
    doc.text('GFP Platform', 14, pageH - 7)
  }

  doc.save(`${name}.pdf`)
}

// ─── FormatCell ───────────────────────────────────────────────────────────────
export function FormatCell({ col, value, colConfig = {} }) {
  const cfg = colConfig[col] || {}
  const fmt = cfg.format || 'text'

  if (value === null || value === undefined)
    return <span className="text-slate-300 italic text-xs">null</span>

  if (fmt === 'currency' && !isNaN(Number(value)))
    return <span className="font-mono text-xs">{fmtCurrency(value)}</span>

  if (fmt === 'number' && !isNaN(Number(value)))
    return <span className="font-mono text-xs">{fmtNumber(value)}</span>

  if (fmt === 'date')
    return <span className="text-xs">{fmtDate(value)}</span>

  if (fmt === 'badge') {
    const key = String(value).toUpperCase()
    const cls = STATUS_COLORS[key] || 'bg-slate-100 text-slate-700 border-slate-200'
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
        {value}
      </span>
    )
  }

  return <span className="text-xs">{String(value)}</span>
}

// ─── Pagination ───────────────────────────────────────────────────────────────
function PaginationBtn({ onClick, disabled, children }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="px-2 py-1 text-xs rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50 disabled:cursor-not-allowed transition-colors">
      {children}
    </button>
  )
}

function Pagination({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null
  const WINDOW = 5
  let start = Math.max(1, page - Math.floor(WINDOW / 2))
  let end = Math.min(totalPages, start + WINDOW - 1)
  if (end - start + 1 < WINDOW) start = Math.max(1, end - WINDOW + 1)
  const pages = Array.from({ length: end - start + 1 }, (_, i) => start + i)

  return (
    <div className="flex items-center gap-1">
      <PaginationBtn onClick={() => onChange(1)} disabled={page === 1}>«</PaginationBtn>
      <PaginationBtn onClick={() => onChange(page - 1)} disabled={page === 1}>‹</PaginationBtn>
      {start > 1 && <span className="px-1 text-xs text-slate-400">…</span>}
      {pages.map(p => (
        <button key={p} onClick={() => onChange(p)}
          className={`px-2 py-1 text-xs rounded border transition-colors ${p === page
            ? 'bg-indigo-600 text-white border-indigo-600'
            : 'border-slate-200 hover:bg-slate-50'
            }`}>
          {p}
        </button>
      ))}
      {end < totalPages && <span className="px-1 text-xs text-slate-400">…</span>}
      <PaginationBtn onClick={() => onChange(page + 1)} disabled={page === totalPages}>›</PaginationBtn>
      <PaginationBtn onClick={() => onChange(totalPages)} disabled={page === totalPages}>»</PaginationBtn>
    </div>
  )
}

// ─── Sort icon ────────────────────────────────────────────────────────────────
function SortIcon({ col, sort }) {
  if (sort.col !== col) return <ChevronsUpDown className="h-3 w-3 text-slate-300 flex-shrink-0" />
  return sort.dir === 'asc'
    ? <ChevronUp className="h-3 w-3 text-indigo-500 flex-shrink-0" />
    : <ChevronDown className="h-3 w-3 text-indigo-500 flex-shrink-0" />
}

// ─── Grouped view ─────────────────────────────────────────────────────────────
// Some reports flatten a batch/line-item hierarchy into one result set, where
// only the first row of each batch carries the batch-level fields and every
// other row leaves them null (see Budget Allocation Register). Grouping by
// that leading key turns the null-filled flat grid into batch header + lines.
const isBlank = (v) => v === null || v === undefined || v === ''

const isNumericCol = (col, rows) => {
  const vals = rows.map(r => r[col]).filter(v => !isBlank(v))
  return vals.length > 0 && vals.every(v => typeof v === 'number' || !isNaN(Number(v)))
}

const sumField = (rows, col) => {
  const vals = rows.map(r => r[col]).filter(v => !isBlank(v)).map(Number)
  return vals.length ? vals.reduce((s, v) => s + v, 0) : 0
}

// A field is "header-level" if this group's header row carries a value for it,
// or if no line in the group carries one either (a group-wide fact that's
// simply not set yet). Otherwise it genuinely varies per line.
function classifyGroupField(col, header, lines) {
  if (!isBlank(header[col])) return { kind: 'header', value: header[col] }
  if (!lines.some(r => !isBlank(r[col]))) return { kind: 'header', value: null }
  return { kind: 'line' }
}

function buildGroups(rows, groupByCol, cols) {
  if (!groupByCol || !rows.length) return null
  const fieldCols = cols.filter(c => c !== groupByCol)
  const raw: any[] = []
  let current: any = null
  for (const row of rows) {
    if (!isBlank(row[groupByCol])) {
      current = { key: row[groupByCol], header: row, lines: [] }
      raw.push(current)
    } else if (current) {
      current.lines.push(row)
    } else {
      current = { key: null, header: row, lines: [] }
      raw.push(current)
    }
  }
  return raw.map(g => {
    const fieldKinds = {}
    fieldCols.forEach(c => { fieldKinds[c] = classifyGroupField(c, g.header, g.lines) })
    const headerCols = fieldCols.filter(c => fieldKinds[c].kind === 'header')
    const lineCols = fieldCols.filter(c => fieldKinds[c].kind === 'line')
    // Drop filler rows that carry no value in any line-level field (e.g. a
    // trailing blank row produced by the join that built this result set).
    const lines = g.lines.filter(r => lineCols.some(c => !isBlank(r[c])))
    return { ...g, headerCols, lineCols, fieldKinds, lines }
  })
}

// ─── Row highlight ────────────────────────────────────────────────────────────
const STATUS_COLS = ['status', 'record_status', 'approval_status', 'state']
function rowHighlight(row) {
  for (const col of STATUS_COLS) {
    if (row[col] !== undefined) {
      const v = String(row[col]).toUpperCase()
      if (v === 'REJECTED' || v === 'CANCELLED') return 'bg-red-50'
      if (v === 'APPROVED' || v === 'SANCTIONED') return 'bg-green-50/60'
      if (v === 'SUBMITTED' || v === 'PENDING') return 'bg-blue-50/40'
    }
  }
  return ''
}

// ─── Column panel (show/hide + label + format + align) ───────────────────────
const ALIGN_OPTIONS = [
  { value: 'left', label: '←', title: 'Align left' },
  { value: 'center', label: '↔', title: 'Align center' },
  { value: 'right', label: '→', title: 'Align right' },
]

function ColumnPanel({ columns, localCfg, onChange, onClose }) {
  return (
    <div className="absolute right-0 top-full mt-1 z-30 w-80 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
        <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">Column Settings</span>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition-colors">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Legend row */}
      <div className="grid gap-1.5 px-3 py-1.5 border-b border-slate-100 bg-slate-50/60"
        style={{ gridTemplateColumns: '1fr auto auto auto' }}>
        <span className="text-[10px] text-slate-400 font-semibold uppercase">Column</span>
        <span className="text-[10px] text-slate-400 font-semibold uppercase w-20">Format</span>
        <span className="text-[10px] text-slate-400 font-semibold uppercase w-16 text-center">Align</span>
        <span className="text-[10px] text-slate-400 font-semibold uppercase w-6 text-center">👁</span>
      </div>

      <div className="overflow-y-auto divide-y divide-slate-50" style={{ maxHeight: '60vh' }}>
        {columns.map(col => {
          const cfg = localCfg[col] || {}
          const hidden = cfg.visible === false
          const align = cfg.align || 'left'
          return (
            <div key={col} className={`px-3 py-2 transition-colors ${hidden ? 'bg-slate-50 opacity-60' : 'hover:bg-slate-50/50'}`}>
              {/* Label rename */}
              <input
                value={cfg.label || ''}
                onChange={e => onChange(col, 'label', e.target.value)}
                placeholder={col}
                title={`Rename: ${col}`}
                className={`w-full text-xs border border-slate-200 rounded px-2 py-1 mb-1.5 focus:outline-none focus:border-indigo-300 ${hidden ? 'bg-slate-100' : 'bg-white'}`}
              />
              <div className="flex items-center gap-1.5">
                {/* Format */}
                <select
                  value={cfg.format || 'text'}
                  onChange={e => onChange(col, 'format', e.target.value)}
                  disabled={hidden}
                  className="flex-1 text-xs border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:border-indigo-300 bg-white disabled:bg-slate-100 min-w-0"
                >
                  {FORMAT_OPTIONS.map(f => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>

                {/* Alignment buttons */}
                <div className="flex rounded border border-slate-200 overflow-hidden flex-shrink-0">
                  {ALIGN_OPTIONS.map(a => (
                    <button
                      key={a.value}
                      title={a.title}
                      disabled={hidden}
                      onClick={() => onChange(col, 'align', a.value)}
                      className={`px-2 py-1 text-xs transition-colors disabled:opacity-40 ${align === a.value
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-500 hover:bg-slate-100'
                        }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>

                {/* Visibility toggle */}
                <button
                  onClick={() => onChange(col, 'visible', !hidden)}
                  title={hidden ? 'Show column' : 'Hide column'}
                  className="flex-shrink-0 p-1 rounded transition-colors hover:bg-slate-100"
                >
                  {hidden
                    ? <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                    : <Eye className="h-3.5 w-3.5 text-indigo-500" />}
                </button>
              </div>
              {/* Merge duplicate rows toggle */}
              <label className="flex items-center gap-1.5 mt-1.5 cursor-pointer select-none group">
                <input
                  type="checkbox"
                  checked={!!cfg.merge}
                  disabled={hidden}
                  onChange={e => onChange(col, 'merge', e.target.checked)}
                  className="h-3 w-3 accent-indigo-600 disabled:opacity-40 cursor-pointer"
                />
                <span className={`text-[10px] transition-colors ${hidden ? 'text-slate-300' : cfg.merge ? 'text-indigo-600 font-medium' : 'text-slate-400 group-hover:text-slate-600'}`}>
                  Merge duplicate rows
                </span>
              </label>
            </div>
          )
        })}
      </div>

      <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 flex gap-2">
        <button
          onClick={() => columns.forEach(c => onChange(c, 'visible', true))}
          className="flex-1 text-xs py-1 rounded border border-slate-200 hover:bg-white transition-colors text-slate-600"
        >
          Show all
        </button>
        <button
          onClick={() => columns.forEach((c, i) => i > 0 && onChange(c, 'visible', false))}
          className="flex-1 text-xs py-1 rounded border border-slate-200 hover:bg-white transition-colors text-slate-600"
        >
          Hide all but first
        </button>
      </div>
    </div>
  )
}

// ─── InteractiveTable ─────────────────────────────────────────────────────────
export default function InteractiveTable({ result, colConfig = {}, reportName = 'report', reportId, isRunning, error, onColConfigChange = (_: any) => { }, isAdmin = true, allowExport = true }) {
  const [sort, setSort] = useState({ col: null, dir: 'asc' })
  const [filters, setFilters] = useState<any>({})
  const [showFilters, setShowFilters] = useState(false)
  const [showColPanel, setShowColPanel] = useState(false)
  const [localCfg, setLocalCfg] = useState<any>({})
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [groupByCol, setGroupByCol] = useState<any>(null)
  const colPanelRef = useRef<any>(null)

  // Small icon+label toolbar buttons (Filters, page size, exports): in the
  // user portal these pick up the shared "accent border on hover" look
  // (.toolbar-chip, driven by theme vars); the admin report editor keeps its
  // original raw Tailwind styling untouched.
  const chipClass = (active = false) => isAdmin
    ? `flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border transition-colors ${active
        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
        : 'border-slate-200 text-slate-600 hover:border-slate-300'
      }`
    : `flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border transition-colors toolbar-chip${active ? ' active' : ''}`


  const downloadExport = async (format: 'csv' | 'pdf' | 'docx' | 'xlsx') => {
    console.log('EXPORT DEBUG - reportId:', reportId)
    console.log('EXPORT DEBUG - format:', format)
    if (!reportId || reportId === 'new') {
      alert('Please save the report before downloading.')
      return
    }

    try {
      const response = await client.get(
        `/reports/${reportId}/export`,
        {
          params: { format },
          responseType: 'blob',
        }
      )

      const contentType =
        String(
          response.headers['content-type'] ||
          'application/octet-stream'
        )

      const blob = new Blob(
        [response.data],
        { type: contentType }
      )
      const url = window.URL.createObjectURL(blob)

      const link = document.createElement('a')

      link.href = url

      const extension =
        format === 'docx'
          ? 'docx'
          : format === 'xlsx'
            ? 'xlsx'
            : format

      link.download = `${reportName}.${extension}`

      document.body.appendChild(link)

      link.click()

      link.remove()

      window.URL.revokeObjectURL(url)

    } catch (error) {
      console.error('Export failed:', error)

      alert('Export failed. Please try again.')
    }
  }
  // Sync external colConfig into localCfg whenever the prop changes
  // (Runner owns the state; Editor passes its own state down)
  useEffect(() => { setLocalCfg(colConfig) }, [colConfig])

  // Close col panel on outside click
  useEffect(() => {
    if (!showColPanel) return
    const h = (e) => { if (!colPanelRef.current?.contains(e.target)) setShowColPanel(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [showColPanel])

  const handleColChange = (col, key, val) => {
    setLocalCfg(prev => {
      const next = { ...prev, [col]: { ...(prev[col] || {}), [key]: val } }
      onColConfigChange?.(next)
      return next
    })
  }

  // Reset when new result arrives
  useEffect(() => { setPage(1); setFilters({}); setSort({ col: null, dir: 'asc' }); setGroupByCol(null) }, [result])

  const visibleCols = useMemo<any>(() => {
    if (!result) return []
    return result.columns.filter(c => localCfg[c]?.visible !== false)
  }, [result, localCfg])

  const filtered = useMemo<any>(() => {
    if (!result) return []
    const activeFilters = Object.entries(filters).filter(([, v]) => v)
    if (!activeFilters.length) return result.rows
    return result.rows.filter(row =>
      activeFilters.every(([col, val]: [string, any]) =>
        String(row[col] ?? '').toLowerCase().includes(String(val).toLowerCase())
      )
    )
  }, [result, filters])

  const sorted = useMemo<any>(() => {
    if (!sort.col) return filtered
    return [...filtered].sort((a, b) => {
      const va = a[sort.col as any], vb = b[sort.col as any]
      if (va === null || va === undefined) return 1
      if (vb === null || vb === undefined) return -1
      const cmp = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb))
      return sort.dir === 'asc' ? cmp : -cmp
    })
  }, [filtered, sort])

  const groups = useMemo<any>(() => buildGroups(sorted, groupByCol, result?.columns || []), [sorted, groupByCol, result])

  const groupTotals = useMemo<any>(() => {
    if (!groups) return {}
    const allLines = groups.flatMap(g => g.lines)
    const allLineCols = Array.from(new Set(groups.flatMap(g => g.lineCols))) as any
    const totals: any = {}
    allLineCols.forEach((c: any) => { if (isNumericCol(c, allLines)) totals[c] = sumField(allLines, c) })
    return totals
  }, [groups])

  const totalPages = groupByCol
    ? Math.max(1, Math.ceil((groups?.length || 0) / pageSize))
    : Math.max(1, Math.ceil(sorted.length / pageSize))
  const pageData = groupByCol ? [] : sorted.slice((page - 1) * pageSize, page * pageSize)
  const pageGroups = groupByCol ? (groups || []).slice((page - 1) * pageSize, page * pageSize) : []

  const aggregates = useMemo<any>(() => {
    const agg: any = {}
    const isIdColumn = (c) => /(^id$|_id$)/i.test(c)
    visibleCols.forEach(c => {
      if (isIdColumn(c)) return
      if (filtered.length && filtered.every(r => r[c] === null || typeof r[c] === 'number')) {
        const sum = filtered.reduce((s, r) => s + (r[c] ?? 0), 0)
        if (sum !== 0) agg[c] = sum
      }
    })
    return agg
  }, [filtered, visibleCols])

  // Pre-compute rowspan groups for columns with merge=true (scoped to current page)
  const mergeSpans = useMemo<any>(() => {
    const spans = {}  // col → { rowIdx: spanCount }
    const skipSet: any = {}  // col → Set<rowIdx> (cells to omit — covered by rowspan above)
    visibleCols.forEach(c => {
      if (!localCfg[c]?.merge || !pageData.length) return
      spans[c] = {}
      skipSet[c] = new Set()
      let start = 0
      for (let i = 1; i <= pageData.length; i++) {
        if (i === pageData.length || pageData[i][c] !== pageData[start][c]) {
          spans[c][start] = i - start
          for (let j = start + 1; j < i; j++) skipSet[c].add(j)
          start = i
        }
      }
    })
    return { spans, skipSet }
  }, [pageData, visibleCols, localCfg])

  const toggleSort = (col) => {
    setPage(1)
    setSort(s => s.col === col
      ? { col, dir: s.dir === 'asc' ? 'desc' : 'asc' }
      : { col, dir: 'asc' })
  }

  const activeFilterCount = Object.values(filters).filter(Boolean).length

  // ── States ──
  if (isRunning) return (
    <div className="flex-1 flex items-center justify-center gap-2 text-slate-400">
      <Loader2 className="h-5 w-5 animate-spin" />
      <span className="text-sm">Running query…</span>
    </div>
  )

  if (error) return (
    <div className="flex-1 p-4">
      <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg">
        <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-red-700 mb-1">Query Error</p>
          <pre className="text-xs text-red-600 font-mono whitespace-pre-wrap">{error}</pre>
        </div>
      </div>
    </div>
  )

  if (!result) return (
    <div className="flex-1 flex flex-col items-center justify-center text-slate-300 gap-3">
      <Play className="h-10 w-10 opacity-40" />
      <div className="text-center">
        <p className="text-sm font-medium text-slate-400">Run query to see results</p>
        <p className="text-xs text-slate-300 mt-1">Ctrl+Enter to run</p>
      </div>
    </div>
  )

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Toolbar */}
      <div className="flex-shrink-0 px-3 py-2 bg-white flex items-center gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {activeFilterCount > 0 && (
            <button
              onClick={() => { setFilters({}); setPage(1) }}
              className="flex items-center gap-0.5 text-xs text-red-500 hover:text-red-700 transition-colors whitespace-nowrap"
            >
              <X className="h-3 w-3" /> Clear filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {/* Filters — available to all viewers */}
          <button
            onClick={() => setShowFilters(f => !f)}
            className={chipClass(showFilters)}
          >
            <Filter className="h-3 w-3" />
            Filters
            {activeFilterCount > 0 && (
              <span className="bg-indigo-600 text-white rounded-full text-[10px] w-4 h-4 flex items-center justify-center font-bold">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Group by — collapses a flattened batch/line-item result into
              header + line rows; available to all viewers like Filters */}
          <select
            value={groupByCol ?? ''}
            onChange={e => { setGroupByCol(e.target.value || null); setPage(1) }}
            className={isAdmin
              ? 'text-xs border border-slate-200 rounded px-2 py-1.5 text-slate-600 bg-white focus:outline-none'
              : 'text-xs rounded px-2 py-1.5 input'}
          >
            <option value="">Flat view</option>
            {result.columns.map(c => <option key={c} value={c}>Group by {localCfg[c]?.label || c}</option>)}
          </select>

          {/* Columns — admin preview only; end users get a pure viewer */}
          {isAdmin && (
            <div className="relative" ref={colPanelRef}>
              <button
                onClick={() => setShowColPanel(v => !v)}
                className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border transition-colors ${showColPanel
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
              >
                <SlidersHorizontal className="h-3 w-3" /> Columns
              </button>
              {showColPanel && (
                <ColumnPanel
                  columns={result.columns}
                  localCfg={localCfg}
                  onChange={handleColChange}
                  onClose={() => setShowColPanel(false)}
                />
              )}
            </div>
          )}

          {/* Page size, CSV, PDF — visible to all users */}
          <select
            value={pageSize}
            onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }}
            className={isAdmin
              ? 'text-xs border border-slate-200 rounded px-2 py-1.5 text-slate-600 bg-white focus:outline-none'
              : 'text-xs rounded px-2 py-1.5 input'}
          >
            {[25, 50, 100, 200, 500].map(n => <option key={n} value={n}>{n}/page</option>)}
          </select>

          {allowExport && (
            <>
              <button
                onClick={() => downloadExport('xlsx')}
                className={isAdmin
                  ? 'flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-600 hover:border-emerald-400 hover:text-emerald-700 hover:bg-emerald-50 transition-colors'
                  : chipClass()}
              >
                <Download className="h-3 w-3" /> Excel
              </button>
              <button
                onClick={() => downloadExport('csv')}
                className={isAdmin
                  ? 'flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-600 hover:border-green-400 hover:text-green-700 hover:bg-green-50 transition-colors'
                  : chipClass()}
              >
                <Download className="h-3 w-3" /> CSV
              </button>
              <button
                onClick={() => downloadExport('pdf')}
                className={isAdmin
                  ? 'flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-600 hover:border-red-400 hover:text-red-700 hover:bg-red-50 transition-colors'
                  : chipClass()}
              >
                <Download className="h-3 w-3" /> PDF
              </button>
              <button
                onClick={() => downloadExport('docx')}
                className={isAdmin
                  ? 'flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50 transition-colors'
                  : chipClass()}
              >
                <Download className="h-3 w-3" /> Word
              </button>
            </>
          )}
        </div>
      </div>

      {/* Table — keyed on the active view so switching Flat/Group-by/column
          replays the app's standard page-fade-in transition instead of an
          instant swap */}
      <div key={groupByCol || 'flat'} className="flex-1 overflow-auto page-fade-in m-3 rounded-2xl border border-slate-200 border-t-2 border-t-teal-500 shadow-sm bg-white">
        {result.rows.length === 0 ? (
          <div className="flex items-center justify-center p-10 text-slate-400 text-sm">
            No rows returned
          </div>
        ) : groupByCol ? (
          <div className="p-3 flex flex-col gap-3">
            {pageGroups.map((g, gi) => (
              <div key={gi} className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                {/* Batch header band */}
                <div className="flex items-center justify-between gap-4 px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex-wrap">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-mono text-sm font-bold text-slate-900">{String(g.key ?? '—')}</span>
                    {g.headerCols.map(c => (
                      isBlank(g.fieldKinds[c].value)
                        ? <span key={c} className="text-xs italic text-slate-300">{localCfg[c]?.label || c} not set</span>
                        : <span key={c} className="text-xs text-slate-500"><FormatCell col={c} value={g.fieldKinds[c].value} colConfig={localCfg} /></span>
                    ))}
                  </div>
                  <div className="flex items-center gap-5 flex-shrink-0">
                    {g.lineCols.filter(c => isNumericCol(c, g.lines)).map(c => {
                      const sum = sumField(g.lines, c)
                      const pending = g.lines.filter(r => isBlank(r[c])).length
                      return (
                        <div key={c} className="text-right">
                          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{localCfg[c]?.label || c}</div>
                          <div className="text-sm font-bold text-slate-900 font-mono">
                            {localCfg[c]?.format === 'currency' ? fmtCurrency(sum) : fmtNumber(sum)}
                          </div>
                          {pending > 0 && <div className="text-[10px] text-slate-400">{pending} pending</div>}
                        </div>
                      )
                    })}
                    <div className="text-right">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Lines</div>
                      <div className="text-xs font-semibold text-slate-500">{g.lines.length}</div>
                    </div>
                  </div>
                </div>
                {/* Line items */}
                {g.lines.length === 0 ? (
                  <div className="px-4 py-2.5 pl-11 text-xs italic text-slate-300">No lines</div>
                ) : g.lines.map((row, ri) => (
                  <div key={ri} className="flex items-center gap-4 px-4 py-2 pl-11 border-b border-slate-50 last:border-0 hover:bg-indigo-50/30 transition-colors">
                    {g.lineCols.map(c => (
                      <span
                        key={c}
                        className={`text-xs ${isBlank(row[c]) ? 'italic text-slate-300' : ''} ${
                          localCfg[c]?.format === 'currency' || localCfg[c]?.format === 'number' || isNumericCol(c, g.lines)
                            ? 'ml-auto font-mono' : ''
                        }`}
                      >
                        {isBlank(row[c]) ? 'not set' : <FormatCell col={c} value={row[c]} colConfig={localCfg} />}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ))}
            {/* Grand total across every group, not just the current page */}
            {groups && (
              <div className="flex items-center justify-between px-4 py-3 bg-white border border-slate-200 rounded-lg">
                <span className="text-xs text-slate-500">
                  <b className="text-slate-700">{groups.length}</b> groups · <b className="text-slate-700">{groups.reduce((s, gr) => s + gr.lines.length, 0)}</b> lines
                </span>
                <div className="flex items-center gap-5">
                  {Object.entries(groupTotals).map(([c, v]: any) => (
                    <span key={c} className="text-sm font-bold text-slate-900 font-mono">
                      {localCfg[c]?.label || c}: {localCfg[c]?.format === 'currency' ? fmtCurrency(v) : fmtNumber(v)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <table className="min-w-full text-xs">
            <thead className="sticky top-0 z-10">
              {/* Column headers */}
              <tr className="bg-slate-100 border-b border-slate-200">
                {visibleCols.map(c => (
                  <th
                    key={c}
                    onClick={() => toggleSort(c)}
                    className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap cursor-pointer hover:bg-teal-50 transition-colors select-none"
                    style={{ textAlign: localCfg[c]?.align || 'left' }}
                  >
                    <div className={`flex items-center gap-1 ${localCfg[c]?.align === 'right' ? 'justify-end' : localCfg[c]?.align === 'center' ? 'justify-center' : 'justify-between'}`}>
                      <span>{localCfg[c]?.label || c}</span>
                      <SortIcon col={c} sort={sort} />
                    </div>
                  </th>
                ))}
              </tr>
              {/* Filter row */}
              {showFilters && (
                <tr className="bg-white border-b border-slate-200">
                  {visibleCols.map(c => (
                    <th key={c} className="px-2 py-1">
                      <div className="relative">
                        <Search className="absolute left-1.5 top-1/2 -translate-y-1/2 h-2.5 w-2.5 text-slate-400 pointer-events-none" />
                        <input
                          value={filters[c] || ''}
                          onChange={e => {
                            setFilters(f => ({ ...f, [c]: e.target.value }))
                            setPage(1)
                          }}
                          className="w-full pl-5 pr-1.5 py-1 text-xs border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-indigo-300 min-w-[4rem]"
                          placeholder="filter…"
                        />
                      </div>
                    </th>
                  ))}
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageData.map((row, i) => (
                <tr
                  key={i}
                  className={`hover:bg-teal-50/50 transition-colors ${rowHighlight(row)}`}
                >
                  {visibleCols.map(c => {
                    // This cell is covered by a rowspan from a row above — skip it entirely
                    if (mergeSpans.skipSet[c]?.has(i)) return null
                    const span = mergeSpans.spans[c]?.[i] ?? 1
                    return (
                      <td
                        key={c}
                        rowSpan={span > 1 ? span : undefined}
                        className="px-3 py-2 whitespace-nowrap max-w-[16rem] truncate"
                        style={{
                          textAlign: localCfg[c]?.align || 'left',
                          verticalAlign: span > 1 ? 'middle' : undefined,
                          borderLeft: span > 1 ? '2px solid #e0e7ff' : undefined,
                          background: span > 1 ? 'rgba(238,242,255,0.45)' : undefined,
                        }}
                      >
                        <FormatCell col={c} value={row[c]} colConfig={localCfg} />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
            {/* Aggregates footer */}
            {Object.keys(aggregates).length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-300 font-semibold">
                  {visibleCols.map(c => (
                    <td
                      key={c}
                      className="px-3 py-2 whitespace-nowrap text-xs text-slate-700"
                      style={{ textAlign: 'right' }}
                      title={aggregates[c] !== undefined ? `Sum: ${aggregates[c]}` : ''}
                    >
                      {aggregates[c] !== undefined
                        ? localCfg[c]?.format === 'currency'
                          ? fmtCurrency(aggregates[c])
                          : fmtNumber(aggregates[c])
                        : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>

      {/* Pagination bar */}
      {totalPages > 1 && (
        <div className="flex-shrink-0 flex items-center justify-between px-4 py-2 border-t border-slate-200 bg-white">
          <span className="text-xs text-slate-500">
            {groupByCol
              ? <>Showing groups {((page - 1) * pageSize + 1).toLocaleString()}–{Math.min(page * pageSize, groups?.length || 0).toLocaleString()} of {(groups?.length || 0).toLocaleString()}</>
              : <>Showing {((page - 1) * pageSize + 1).toLocaleString()}–{Math.min(page * pageSize, sorted.length).toLocaleString()} of {sorted.length.toLocaleString()}</>}
          </span>
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        </div>
      )}
    </div>
  )
}
