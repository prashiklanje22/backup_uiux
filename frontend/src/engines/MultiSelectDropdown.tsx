import React, { useState, useRef, useEffect } from 'react'
import { ChevronDown, Check, X, Search, Loader2 } from 'lucide-react'
import client from '../core/api/client'

/**
 * MultiSelectDropdown — dropdown that allows selecting multiple values.
 *
 * Props:
 *   value          string|null  — comma-separated stored value e.g. "CAPITAL,REVENUE"
 *   onChange       fn           — called with new comma-separated string (or null if empty)
 *   staticOptions  array?       — [{value, label}] for STATIC ref type
 *   fetchUrl       string?      — URL for MASTER/FORM/LOOKUP ref types
 *   normaliseItems fn?          — (rawItems) => [{id, display}] mapper
 *   placeholder    string?
 *   disabled       bool
 *   limit          number|null  — null = load all upfront; N = load first N, fall back to
 *                                 server search when local filter returns 0 results
 */
export interface MultiSelectDropdownProps {
  value?: any
  onChange?: (...args: any[]) => void
  staticOptions?: any[]
  fetchUrl?: string
  normaliseItems?: (rawItems: any) => any[]
  placeholder?: string
  disabled?: boolean
  limit?: number | null
}

export default function MultiSelectDropdown({
  value,
  onChange = () => {},
  staticOptions,
  fetchUrl = "",
  normaliseItems,
  placeholder,
  disabled = false,
  limit = null,
}: MultiSelectDropdownProps) {
  const [open, setOpen]           = useState(false)
  const [search, setSearch]       = useState('')
  const [baseOptions, setBase]    = useState<any[]>([])   // initially loaded options (never filtered)
  const [remoteOptions, setRemote]= useState<any>(null) // server search results; null = use baseOptions
  const [loading, setLoading]     = useState(false)
  const [searching, setSearching] = useState(false)
  const containerRef              = useRef<any>(null)
  const searchRef                 = useRef<any>(null)
  const debounceRef               = useRef<any>(null)

  const selected = value
    ? String(value).split(',').map(v => v.trim()).filter(Boolean)
    : []

  const toOptions = (raw) => {
    const items = Array.isArray(raw) ? raw : []
    const mapped = normaliseItems
      ? normaliseItems(items)
      : items.map(x => ({
          id:      String(x.id ?? x.value ?? ''),
          display: x.display ?? x.label ?? x.name ?? String(x.id ?? x.value ?? ''),
        }))
    // Enforce the component's contract: `opt.id` is ALWAYS a string. Selected
    // ids come from CSV.split(',') and are always strings — a caller that
    // hands us numeric ids (e.g. CODE_MASTER's code_mst_id) would otherwise
    // silently fail the `selected.includes(opt.id)` check and no checkboxes
    // would show as ticked even though "N selected" reads correctly.
    return mapped.map(o => ({ ...o, id: String(o.id ?? '') }))
  }

  // Static options — load once
  useEffect(() => {
    if (staticOptions) setBase(staticOptions.map(o => ({ id: String(o.value), display: o.label })))
  }, [staticOptions])

  // Fetch on open (skip static)
  useEffect(() => {
    if (!open || staticOptions || !fetchUrl) return
    setLoading(true)
    setRemote(null)
    setSearch('')
    const sep = fetchUrl.includes('?') ? '&' : '?'
    const url = limit ? `${fetchUrl}${sep}limit=${limit}` : fetchUrl
    client.get(url)
      .then(r => {
        const raw = r.data?.items || r.data?.records || r.data || []
        setBase(toOptions(raw))
      })
      .catch(() => setBase([]))
      .finally(() => setLoading(false))
  }, [open, fetchUrl, staticOptions]) // eslint-disable-line react-hooks/exhaustive-deps

  // Close on outside click
  useEffect(() => {
    const handler = e => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
        setSearch('')
        setRemote(null)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  // Focus search when panel opens
  useEffect(() => {
    if (open) setTimeout(() => searchRef.current?.focus(), 50)
  }, [open])

  const handleSearch = (term) => {
    setSearch(term)
    clearTimeout(debounceRef.current)

    if (!term) {
      setRemote(null)
      return
    }

    // Static options — client-side filter only
    if (staticOptions || !fetchUrl) return

    // Always hit server when user types so results aren't limited to the initial load.
    // Use configured limit for search, or 100 if none set.
    const searchLimit = limit || 100
    debounceRef.current = setTimeout(() => {
      setSearching(true)
      const sep = fetchUrl.includes('?') ? '&' : '?'
      client.get(`${fetchUrl}${sep}q=${encodeURIComponent(term)}&limit=${searchLimit}`)
        .then(r => {
          const raw = r.data?.items || r.data?.records || r.data || []
          setRemote(toOptions(raw))
        })
        .catch(() => setRemote([]))
        .finally(() => setSearching(false))
    }, 300)
  }

  // Display: server results (already filtered) OR client-filtered base list
  const displayOptions = remoteOptions !== null
    ? remoteOptions
    : baseOptions.filter(o => !search || o.display.toLowerCase().includes(search.toLowerCase()))

  const getLabel = (id) => baseOptions.find(o => o.id === String(id))?.display ?? id

  const toggle = (id) => {
    const sid = String(id)
    const next = selected.includes(sid)
      ? selected.filter(v => v !== sid)
      : [...selected, sid]
    onChange(next.length > 0 ? next.join(',') : null)
  }

  const clearAll = (e) => {
    e.stopPropagation()
    onChange(null)
  }

  const triggerText = () => {
    if (selected.length === 0) return null
    if (selected.length === 1) return getLabel(selected[0])
    return `${selected.length} selected`
  }

  return (
    <div ref={containerRef} className="relative dropdown-wrap">

      {/* ── Trigger button ── */}
      <button
        type="button"
        onClick={() => !disabled && setOpen(v => !v)}
        disabled={disabled}
        className={`dropdown-trigger input w-full text-left flex items-center justify-between gap-2 min-h-[38px] ${
          disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        <span className={`dropdown-trigger-text flex-1 truncate text-sm ${triggerText() ? 'dropdown-has-value' : 'dropdown-placeholder'}`}>
          {triggerText() || placeholder || `— Select —`}
        </span>
        <div className="flex items-center gap-1 flex-shrink-0">
          {selected.length > 0 && !disabled && (
            <span onClick={clearAll} className="dropdown-clear p-0.5 rounded transition-colors" title="Clear">
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown className={`dropdown-chevron h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {/* ── Dropdown panel ── */}
      {open && (
        <div className="dropdown-panel absolute z-50 mt-1 w-full min-w-[200px] rounded-lg shadow-lg overflow-hidden">

          {/* Search box */}
          <div className="dropdown-search-box p-2 border-b">
            <div className="relative">
              <Search className="dropdown-icon absolute left-2.5 top-2 h-3.5 w-3.5 pointer-events-none" />
              <input
                ref={searchRef}
                value={search}
                onChange={e => handleSearch(e.target.value)}
                placeholder="Search…"
                className="dropdown-search w-full pl-8 pr-8 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
              {searching && (
                <Loader2 className="absolute right-2.5 top-2 h-3.5 w-3.5 text-indigo-500 animate-spin pointer-events-none" />
              )}
            </div>
          </div>

          {/* Options */}
          <div className="max-h-56 overflow-y-auto py-1">
            {loading && <p className="dropdown-empty text-xs text-center py-4">Loading…</p>}
            {!loading && displayOptions.length === 0 && (
              <p className="dropdown-empty text-xs text-center py-4">
                {searching ? 'Searching…' : search ? `No results for "${search}"` : 'No options available'}
              </p>
            )}
            {!loading && displayOptions.map(opt => {
              const isSelected = selected.includes(opt.id)
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggle(opt.id)}
                  className={`dropdown-option w-full text-left flex items-center gap-2.5 px-3 py-2 text-sm transition-colors ${
                    isSelected ? 'dropdown-option-selected' : ''
                  }`}
                >
                  <span className={`w-4 h-4 flex-shrink-0 rounded border-2 flex items-center justify-center transition-all ${
                    isSelected ? 'bg-indigo-600 border-indigo-600' : 'dropdown-checkbox-empty'
                  }`}>
                    {isSelected && <Check className="h-2.5 w-2.5 text-white stroke-[3]" />}
                  </span>
                  <span className={isSelected ? 'text-indigo-700 font-medium' : 'dropdown-option-text'}>
                    {opt.display}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Footer */}
          {selected.length > 0 && (
            <div className="dropdown-footer flex items-center justify-between px-3 py-2 border-t">
              <span className="dropdown-footer-count text-xs font-medium">{selected.length} selected</span>
              <button type="button" onClick={() => onChange(null)} className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1 font-medium">
                <X className="h-3 w-3" /> Clear all
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
