import React, { useState, useEffect, useRef, useCallback } from 'react'
import { ChevronDown, X, Search, Loader2 } from 'lucide-react'
import client from '../core/api/client'

function toLabel(col) {
  return col.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

// Accept string[] or {col,label}[] — normalise to [{col, label}]
function normCols(displayFields) {
  return (displayFields || []).map(f =>
    typeof f === 'string' ? { col: f, label: toLabel(f) } : f
  )
}

const PANEL_W  = 560  // desired panel width in px
const PANEL_MH = 360  // max panel height in px

/**
 * LovGridDropdown — Oracle LOV-style grid panel for LOOKUP fields.
 *
 * • Trigger text  → always shows item.display (the SQL AS alias)
 * • Grid columns  → driven by displayFields [{col, label}] or string[]
 * • Search        → client-side filter (lookup endpoint ignores ?q=)
 * • Panel         → position:fixed, opens to whichever side has more room
 *
 * Props:
 *   value          — currently selected id
 *   onChange       — called with id (or null on clear)
 *   fetchUrl       — lookup API endpoint
 *   displayFields  — string[] | {col,label}[] — columns to show in grid
 *   onSelectFull   — optional; called with full item on selection (LOV auto-fill)
 *   placeholder
 *   disabled
 *   limit          — rows fetched (default 200, all for client-side search)
 */
export default function LovGridDropdown({
  value,
  onChange,
  fetchUrl,
  displayFields = [],
  onSelectFull,
  placeholder = 'Search…',
  disabled = false,
  limit = 200,
}) {
  const [open, setOpen]             = useState(false)
  const [query, setQuery]           = useState('')
  const [options, setOptions]       = useState([])
  const [loading, setLoading]       = useState(false)
  const [displayText, setDisplay]   = useState('')
  const [panelStyle, setPanelStyle] = useState({})
  const containerRef                = useRef(null)
  const panelRef                    = useRef(null)
  const inputRef                    = useRef(null)
  // Cache the last-selected full item so trigger text survives re-renders
  // (lookup endpoint has no ?id= filtering unlike masters)
  const selectedItemRef             = useRef(null)

  const cols = normCols(displayFields)  // [{col, label}]

  // Trigger always shows the SQL AS display alias
  const getDisplay = (item) => item?.display || ''

  // Client-side search — lookup endpoint ignores ?q=, so filter locally
  const q = query.trim().toLowerCase()
  const visibleOptions = q
    ? options.filter(opt =>
        String(opt.display ?? '').toLowerCase().includes(q) ||
        cols.some(({ col }) => String(opt[col] ?? '').toLowerCase().includes(q))
      )
    : options

  // ── Resolve display text for a stored value ───────────────────────────────
  useEffect(() => {
    if (!value) { setDisplay(''); return }
    // 1. Check ref from last user selection
    if (selectedItemRef.current && String(selectedItemRef.current.id) === String(value)) {
      setDisplay(getDisplay(selectedItemRef.current)); return
    }
    // 2. Check already-loaded options
    const found = options.find(o => String(o.id) === String(value))
    if (found) { setDisplay(getDisplay(found)); return }
    // 3. Initial load: fetch all rows and locate the matching one
    //    (lookup endpoint has no ?id= filter param)
    client.get(`${fetchUrl}${fetchUrl.includes('?') ? '&' : '?'}limit=${limit}`)
      .then(r => {
        const items = Array.isArray(r.data) ? r.data : []
        const match = items.find(i => String(i.id) === String(value))
        if (match) { selectedItemRef.current = match; setDisplay(getDisplay(match)) }
        else if (items[0]) setDisplay(getDisplay(items[0]))
      })
      .catch(() => setDisplay(`#${value}`))
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Fetch all options (no search param — filtering is client-side) ─────────
  const fetchOptions = useCallback(async () => {
    setLoading(true)
    try {
      const sep = fetchUrl.includes('?') ? '&' : '?'
      const res = await client.get(`${fetchUrl}${sep}limit=${limit}`)
      const raw = Array.isArray(res.data) ? res.data : res.data?.items || []
      setOptions(raw)
    } catch {
      setOptions([])
    } finally {
      setLoading(false)
    }
  }, [fetchUrl, limit]) // eslint-disable-line react-hooks/exhaustive-deps

  // Re-fetch when fetchUrl changes (cascade params) if panel is open
  useEffect(() => {
    if (open) fetchOptions()
  }, [fetchUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Panel positioning — fixed, opens to whichever side has more room ──────
  const handleOpen = () => {
    if (disabled) return
    const rect = containerRef.current.getBoundingClientRect()
    const top  = Math.max(8, Math.min(rect.top, window.innerHeight - PANEL_MH - 8))
    let style
    if (rect.right + PANEL_W + 12 <= window.innerWidth) {
      // Enough space to the right
      style = { position: 'fixed', top, left: rect.right + 8, width: PANEL_W }
    } else if (rect.left - PANEL_W - 12 >= 0) {
      // Enough space to the left
      style = { position: 'fixed', top, left: rect.left - PANEL_W - 8, width: PANEL_W }
    } else {
      // Below fallback
      style = { position: 'fixed', top: rect.bottom + 4, left: rect.left,
                minWidth: rect.width, maxWidth: '90vw' }
    }
    setPanelStyle(style)
    setOpen(true)
    setQuery('')
    fetchOptions()
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const handleSelect = (item) => {
    selectedItemRef.current = item
    onChange(item.id)
    setDisplay(getDisplay(item))
    onSelectFull?.(item)
    setOpen(false)
    setQuery('')
  }

  const handleClear = (e) => {
    e.stopPropagation()
    selectedItemRef.current = null
    onChange(null)
    setDisplay('')
  }

  // Close on outside click — must check both trigger and floating panel
  useEffect(() => {
    const handler = (e) => {
      if (!containerRef.current?.contains(e.target) &&
          !panelRef.current?.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={containerRef} className="relative dropdown-wrap">
      {/* Trigger */}
      <button
        type="button"
        onClick={handleOpen}
        disabled={disabled}
        className={`dropdown-trigger w-full flex items-center justify-between border rounded-lg px-3 py-2 text-sm text-left transition-colors
          ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer focus:outline-none'}
          ${open ? 'ring-2' : ''}
        `}
      >
        <span className={`dropdown-trigger-text truncate ${displayText ? 'dropdown-has-value' : 'dropdown-placeholder'}`}>
          {displayText || placeholder}
        </span>
        <span className="flex items-center gap-1 flex-shrink-0 ml-2">
          {value && !disabled && (
            <span onClick={handleClear} className="dropdown-clear p-0.5 rounded">
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown className={`dropdown-chevron h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {/* Grid panel — position:fixed, opens to the side */}
      {open && (
        <div
          ref={panelRef}
          className="dropdown-panel rounded-xl shadow-2xl overflow-hidden z-[9999]"
          style={{ ...panelStyle, maxHeight: PANEL_MH }}
        >
          {/* Search row */}
          <div className="dropdown-search-box flex items-center gap-2 px-3 py-2 border-b">
            <Search className="dropdown-icon h-4 w-4 flex-shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Type to search…"
              className="dropdown-search flex-1 text-sm outline-none bg-transparent min-w-0"
            />
            {loading
              ? <Loader2 className="h-4 w-4 text-indigo-500 animate-spin flex-shrink-0" />
              : <span className="text-xs text-slate-400 flex-shrink-0">{visibleOptions.length} rows</span>
            }
          </div>

          {/* Grid */}
          <div style={{ overflowY: 'auto', maxHeight: PANEL_MH - 44 }}>
            {cols.length === 0 ? (
              <p className="dropdown-empty px-4 py-3 text-sm text-center text-slate-400">
                No display columns configured in admin
              </p>
            ) : visibleOptions.length === 0 ? (
              <p className="dropdown-empty px-4 py-3 text-sm text-center">
                {loading ? 'Loading…' : 'No results found'}
              </p>
            ) : (
              <table className="text-sm border-collapse" style={{ minWidth: '100%' }}>
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-slate-200 bg-slate-50">
                    {cols.map(({ col, label }) => (
                      <th key={col}
                        className="px-4 py-2 text-left text-xs font-semibold text-slate-500 whitespace-nowrap">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleOptions.map(opt => (
                    <tr
                      key={opt.id}
                      onClick={() => handleSelect(opt)}
                      className={`cursor-pointer border-b border-slate-50 transition-colors
                        ${String(opt.id) === String(value)
                          ? 'dropdown-option-selected font-medium'
                          : 'hover:bg-slate-50'}
                      `}
                    >
                      {cols.map(({ col }) => (
                        <td key={col} className="px-4 py-2.5 whitespace-nowrap text-slate-700">
                          {opt[col] ?? <span className="text-slate-300">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
