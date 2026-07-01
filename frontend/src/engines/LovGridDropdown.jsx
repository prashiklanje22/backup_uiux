import React, { useState, useEffect, useRef, useCallback } from 'react'
import { ChevronDown, X, Search, Loader2 } from 'lucide-react'
import client from '../core/api/client'

function toLabel(col) {
  return col.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

/**
 * LovGridDropdown — Oracle LOV-style grid panel for LOOKUP fields.
 *
 * Shows a scrollable table with column headers instead of a plain list.
 * Each row is selectable; clicking fills the trigger and fires onSelectFull.
 *
 * Props:
 *   value          — currently selected id
 *   onChange       — called with selected id (or null on clear)
 *   fetchUrl       — lookup API endpoint
 *   displayFields  — ordered array of column names to show as grid columns
 *   onSelectFull   — optional; called with full item object on selection
 *   placeholder    — trigger placeholder text
 *   disabled
 *   limit          — max rows fetched
 */
export default function LovGridDropdown({
  value,
  onChange,
  fetchUrl,
  displayFields = [],
  onSelectFull,
  placeholder = 'Search…',
  disabled = false,
  limit = 100,
}) {
  const [open, setOpen]           = useState(false)
  const [query, setQuery]         = useState('')
  const [options, setOptions]     = useState([])
  const [loading, setLoading]     = useState(false)
  const [displayText, setDisplay] = useState('')
  const containerRef              = useRef(null)
  const inputRef                  = useRef(null)
  const debounceRef               = useRef(null)
  // Cache the last selected full item so ID resolution never hits the lookup endpoint
  // (lookup endpoint has no ?id= filtering unlike masters — it would return the wrong row)
  const selectedItemRef           = useRef(null)

  const buildDisplay = (item) =>
    displayFields.map(f => item[f]).filter(v => v != null && v !== '').join(' — ') || item.display || ''

  // Resolve display text for a stored ID
  useEffect(() => {
    if (!value) { setDisplay(''); return }
    // Prefer the cached item from the last user selection (avoids a broken API fallback)
    if (selectedItemRef.current && String(selectedItemRef.current.id) === String(value)) {
      setDisplay(buildDisplay(selectedItemRef.current)); return
    }
    const found = options.find(o => String(o.id) === String(value))
    if (found) { setDisplay(buildDisplay(found)); return }
    // On initial load with a stored value: fetch all rows and search for the matching one.
    // The lookup endpoint has no ?id= filter, so we fetch the first page and look for a match.
    client.get(`${fetchUrl}${fetchUrl.includes('?') ? '&' : '?'}limit=200`)
      .then(r => {
        const items = Array.isArray(r.data) ? r.data : []
        const match = items.find(i => String(i.id) === String(value))
        if (match) { selectedItemRef.current = match; setDisplay(buildDisplay(match)) }
        else if (items[0]) setDisplay(items[0].display || `#${value}`)
      })
      .catch(() => setDisplay(`#${value}`))
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  const fetchOptions = useCallback(async (q) => {
    setLoading(true)
    try {
      const sep = fetchUrl.includes('?') ? '&' : '?'
      const url = q
        ? `${fetchUrl}${sep}q=${encodeURIComponent(q)}&limit=${limit}`
        : `${fetchUrl}${sep}limit=${limit}`
      const res = await client.get(url)
      const raw = Array.isArray(res.data) ? res.data : res.data?.items || []
      setOptions(raw)
    } catch {
      setOptions([])
    } finally {
      setLoading(false)
    }
  }, [fetchUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) fetchOptions(query)
  }, [fetchUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpen = () => {
    if (disabled) return
    setOpen(true)
    setQuery('')
    fetchOptions('')
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const handleSearch = (e) => {
    const q = e.target.value
    setQuery(q)
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => fetchOptions(q), 250)
  }

  const handleSelect = (item) => {
    selectedItemRef.current = item
    onChange(item.id)
    setDisplay(buildDisplay(item))
    onSelectFull?.(item)
    setOpen(false)
    setQuery('')
  }

  const handleClear = (e) => {
    e.stopPropagation()
    onChange(null)
    setDisplay('')
  }

  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false)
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

      {/* Grid panel */}
      {open && (
        <div className="dropdown-panel absolute z-50 left-0 mt-1 rounded-xl shadow-xl overflow-hidden"
          style={{ minWidth: '100%', width: 'max-content', maxWidth: '90vw' }}>
          {/* Search row */}
          <div className="dropdown-search-box flex items-center gap-2 px-3 py-2 border-b">
            <Search className="dropdown-icon h-4 w-4 flex-shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={handleSearch}
              placeholder="Type to search…"
              className="dropdown-search flex-1 text-sm outline-none bg-transparent min-w-0"
            />
            {loading && <Loader2 className="h-4 w-4 text-indigo-500 animate-spin flex-shrink-0" />}
          </div>

          {/* Grid */}
          <div className="overflow-auto max-h-64">
            {options.length === 0 ? (
              <p className="dropdown-empty px-4 py-3 text-sm text-center">
                {loading ? 'Searching…' : 'No results found'}
              </p>
            ) : (
              <table className="w-full text-sm border-collapse">
                <thead className="sticky top-0 z-10 dropdown-panel">
                  <tr className="border-b border-slate-200">
                    {displayFields.map(f => (
                      <th key={f}
                        className="px-4 py-2 text-left text-xs font-semibold text-slate-500 whitespace-nowrap bg-slate-50 first:rounded-none">
                        {toLabel(f)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {options.map(opt => (
                    <tr
                      key={opt.id}
                      onClick={() => handleSelect(opt)}
                      className={`cursor-pointer transition-colors
                        ${String(opt.id) === String(value)
                          ? 'dropdown-option-selected font-medium'
                          : 'hover:bg-slate-50'}
                      `}
                    >
                      {displayFields.map(f => (
                        <td key={f} className="px-4 py-2.5 whitespace-nowrap text-slate-700">
                          {opt[f] ?? <span className="text-slate-300">—</span>}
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
