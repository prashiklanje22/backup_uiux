import React, { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, X, Search, Loader2 } from 'lucide-react'
import client from '../core/api/client'

/**
 * Generic searchable dropdown.
 *
 * Props:
 *   value        — current selected ID (number | string | null)
 *   onChange     — called with the selected ID (or null on clear)
 *   fetchUrl     — API endpoint to call, appends ?q=<search>&limit=50
 *                  e.g. "/masters/financial_years/lookup"
 *                       "/forms/budget-allocation/lookup?status=APPROVED"
 *   resolveUrl   — optional dedicated single-id resolve endpoint (returns
 *                  {id, display} directly, not a list). Required for LOOKUP
 *                  fields whose fetchUrl carries cascade params (e.g. ?id1=…)
 *                  that a stored id may no longer match — appending &id=<v>
 *                  to fetchUrl in that case silently returns no match, so
 *                  the stored value's label goes blank even though the raw
 *                  value is present. Pass e.g. "/lookups/<code>/resolve".
 *   placeholder  — shown when nothing selected
 *   disabled     — makes field read-only
 *   required     — shows red asterisk in placeholder
 */
export interface SearchableDropdownProps {
  value?: any
  onChange?: (...args: any[]) => void
  fetchUrl?: string
  resolveUrl?: string
  placeholder?: string
  disabled?: boolean
  normaliseItems?: (rawItems: any) => any[]
  onSelectFull?: (...args: any[]) => void
  limit?: number | null
}

export default function SearchableDropdown({
  value,
  onChange = () => {},
  fetchUrl = "",
  resolveUrl,
  placeholder = 'Search…',
  disabled = false,
  normaliseItems,   // optional: (rawItems) => [{id, display}]
  onSelectFull,     // optional: called with the full item object on selection (for LOV auto-fill)
  limit = null,
}: SearchableDropdownProps) {
  const [open, setOpen]           = useState(false)
  const [query, setQuery]         = useState('')
  const [options, setOptions]     = useState<any[]>([])
  const [loading, setLoading]     = useState(false)
  const [displayText, setDisplay] = useState('')
  const containerRef              = useRef<any>(null)
  const triggerRef                = useRef<any>(null)
  const panelRef                  = useRef<any>(null)
  const inputRef                  = useRef<any>(null)
  const debounceRef               = useRef<any>(null)
  const allOptionsRef             = useRef<any[]>([])   // full unfiltered list cached after first open
  const hasFullListRef            = useRef(false) // true once we've fetched without a q param
  const [pos, setPos]             = useState<any>(null)  // { left, top?, bottom?, width } — fixed, viewport-clamped

  // Position the panel in the viewport (portalled to <body> so it's never clipped by an
  // ancestor with overflow:hidden, and never wider-than / off the screen).
  const place = () => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const PANEL_MAX = 300
    const spaceBelow = window.innerHeight - r.bottom
    const openUp = spaceBelow < PANEL_MAX && r.top > spaceBelow
    const width = Math.min(Math.max(r.width, 240), window.innerWidth - 16)
    const left  = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    setPos({ left, width, ...(openUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) })
  }

  // Resolve display text for a stored ID on mount / value change
  useEffect(() => {
    if (!value) { setDisplay(''); return }
    // Fast path: already in loaded options
    const found = options.find(o => String(o.id) === String(value))
    if (found) { setDisplay(found.display); return }
    // Dedicated single-id resolve endpoint (LOOKUP fields) — bypasses any
    // cascade filter (?id1=…) in fetchUrl that the stored value may no
    // longer satisfy (e.g. a dependent field changed after this was saved).
    if (resolveUrl) {
      client.get(`${resolveUrl}?id=${value}`)
        .then(r => setDisplay(r.data?.display ?? `#${value}`))
        .catch(() => setDisplay(`#${value}`))
      return
    }
    // Direct ID lookup — the lookup endpoint supports ?id=N to resolve a single item.
    // Strip any existing ?id= param from the url before appending, then add id=<value>.
    const baseUrl = fetchUrl.replace(/([?&])id=[^&]*/g, '$1').replace(/[?&]$/, '')
    const sep = baseUrl.includes('?') ? '&' : '?'
    client.get(`${baseUrl}${sep}id=${value}`)
      .then(r => {
        const raw = Array.isArray(r.data) ? r.data : []
        const items = normaliseItems ? normaliseItems(raw) : raw
        const matched = items.find(i => String(i.id) === String(value))
        if (matched) setDisplay(matched.display)
      })
      .catch(() => setDisplay(`#${value}`))
  }, [value, resolveUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch options when dropdown opens or query changes
  const fetchOptions = useCallback(async (q) => {
    // Local filter: if cached list has matches, use them without hitting the API.
    // If nothing matches locally, fall through to API search (handles limit < total).
    if (hasFullListRef.current && q) {
      const lower = q.toLowerCase()
      const matched = allOptionsRef.current.filter(o =>
        String(o.display ?? '').toLowerCase().includes(lower)
      )
      if (matched.length > 0) {
        setOptions(matched)
        return
      }
    }

    setLoading(true)
    try {
      const sep = fetchUrl.includes('?') ? '&' : '?'
      const limitParam = limit ? `&limit=${limit}` : ''
      const url = q ? `${fetchUrl}${sep}q=${encodeURIComponent(q)}${limitParam}` : `${fetchUrl}${sep}limit=${limit || 100}`
      const res = await client.get(url)
      const raw = Array.isArray(res.data) ? res.data : res.data?.items || []
      const items = normaliseItems ? normaliseItems(raw) : raw
      setOptions(items)
      // Cache only the initial full load (no q) as the source of truth for local filtering
      if (!q) {
        allOptionsRef.current = items
        hasFullListRef.current = true
      }
    } catch {
      setOptions([])
    } finally {
      setLoading(false)
    }
  }, [fetchUrl])

  // Re-fetch options when fetchUrl changes (e.g. a LOOKUP param value changed) if already open
  useEffect(() => {
    // fetchUrl changed — the cached list is stale, reset it
    allOptionsRef.current = []
    hasFullListRef.current = false
    if (open) fetchOptions(query)
  }, [fetchUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpen = () => {
    if (disabled) return
    place()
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
    onChange(item.id)
    setDisplay(item.display)
    onSelectFull?.(item)
    setOpen(false)
    setQuery('')
  }

  const handleClear = (e) => {
    e.stopPropagation()
    onChange(null)
    setDisplay('')
  }

  // Close on outside click (ignore the portalled panel), and keep the panel positioned
  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current?.contains(e.target)) return
      if (panelRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const reposition = () => { if (open) place() }
    document.addEventListener('mousedown', handler)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      document.removeEventListener('mousedown', handler)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative dropdown-wrap">
      {/* Trigger */}
      <button
        ref={triggerRef}
        type="button"
        onClick={handleOpen}
        disabled={disabled}
        className={`dropdown-trigger w-full flex items-center justify-between border rounded-lg px-3 py-2 text-sm text-left transition-colors
          ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer focus:outline-none'}
          ${open ? 'ring-2' : ''}
        `}
      >
        <span className={`dropdown-trigger-text ${displayText ? 'dropdown-has-value' : 'dropdown-placeholder'}`}>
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

      {/* Dropdown — portalled to <body>, fixed & viewport-clamped so it's never clipped */}
      {open && pos && createPortal(
        <div
          ref={panelRef}
          className="dropdown-panel rounded-xl shadow-xl overflow-hidden"
          style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, zIndex: 9999 }}
        >
          {/* Search input */}
          <div className="dropdown-search-box flex items-center gap-2 px-3 py-2 border-b">
            <Search className="dropdown-icon h-4 w-4 flex-shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={handleSearch}
              placeholder="Type to search…"
              className="dropdown-search flex-1 text-sm outline-none bg-transparent"
            />
            {loading && <Loader2 className="h-4 w-4 text-indigo-500 animate-spin flex-shrink-0" />}
          </div>

          {/* Options list */}
          <div className="max-h-52 overflow-y-auto">
            {options.length === 0 ? (
              <p className="dropdown-empty px-4 py-3 text-sm text-center">
                {loading ? 'Searching…' : 'No results found'}
              </p>
            ) : (
              options.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelect(opt)}
                  className={`dropdown-option w-full text-left px-4 py-2.5 text-sm transition-colors
                    ${String(opt.id) === String(value) ? 'dropdown-option-selected font-medium' : ''}
                  `}
                >
                  {opt.display}
                </button>
              ))
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
