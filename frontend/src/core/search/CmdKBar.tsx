import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, X, Loader2, FileText, CornerDownLeft, Layers, LayoutGrid } from 'lucide-react'
import client from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { buildMenuIndex, searchMenus, MenuEntry } from './menuIndex'

/**
 * Cmd+K / Ctrl+K global search bar.
 *
 * Two search paths run in parallel:
 *   • Menus  — client-side filter over GENERATED_ROUTES + fixed nav entries.
 *              Instant, works even when OpenSearch is off.
 *   • Records — /api/search (OpenSearch) for actual form-record hits, scoped
 *              server-side by tenant/entity/branch. Gracefully absent if the
 *              server returns 503 (SEARCH_ENABLED=false / cluster unreachable).
 *
 * Menus first, records after — the common ⌘K use-case in most apps is
 * "jump to a screen", and menu hits are always deterministic + local.
 */
type Hit = {
  form_code:      string
  record_id:      number
  record_number?: string
  status?:        string
  application_id?:number
  updated_at?:    string
  _score?:        number
  full_text?:     string
}

const KEBAB = (s: string) => s.replace(/_/g, '-')

export default function CmdKBar() {
  const { user } = (useAuth() || {}) as any
  const isAdmin = !!(user?.is_superuser || user?.user_type === 'DEVELOPER' || (user?.user_type || '').toUpperCase().endsWith('ADMIN'))

  const [open,    setOpen]    = useState(false)
  const [q,       setQ]       = useState('')
  const [items,   setItems]   = useState<Hit[]>([])
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)
  const [active,  setActive]  = useState(0)
  const [recordsEnabled, setRecordsEnabled] = useState(true)   // false = server 503 on /search
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const debounceRef = useRef<any>(null)

  // Menu index built once per open — cheap; entries are static per session.
  const menuIndex = useMemo(() => buildMenuIndex({ isAdmin }), [isAdmin])
  const menuHits: MenuEntry[] = useMemo(() => searchMenus(menuIndex, q, 12), [menuIndex, q])

  // Global open shortcuts: Cmd/Ctrl+K (canonical command bar) AND Cmd/Ctrl+F
  // (hijacked from the browser's find-in-page — users expect an in-app search
  // to open on this key combo, matching Notion/Linear/etc.).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = (e.key || '').toLowerCase()
      if (mod && (k === 'k' || k === 'f')) {
        e.preventDefault()
        setOpen(true)
      } else if (k === 'escape' && open) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 40)
    else { setQ(''); setItems([]); setError(null); setActive(0) }
  }, [open])

  // Debounced record search — menus filter locally without debounce.
  useEffect(() => {
    clearTimeout(debounceRef.current)
    if (!q.trim()) { setItems([]); setLoading(false); return }
    debounceRef.current = setTimeout(async () => {
      setLoading(true); setError(null)
      try {
        const r = await client.get('/search', { params: { q, size: 20 } })
        setItems(r.data?.items || [])
        setActive(0)
        setRecordsEnabled(true)
      } catch (e: any) {
        if (e?.response?.status === 503) { setRecordsEnabled(false); setItems([]) }
        else setError(e?.response?.data?.detail || 'Search failed')
      } finally { setLoading(false) }
    }, 250)
    return () => clearTimeout(debounceRef.current)
  }, [q])

  // Unified flat list for keyboard navigation: menus first, then records.
  type Row = { kind: 'menu'; m: MenuEntry } | { kind: 'record'; h: Hit }
  const flat: Row[] = useMemo(() => [
    ...menuHits.map(m => ({ kind: 'menu' as const, m })),
    ...items    .map(h => ({ kind: 'record' as const, h })),
  ], [menuHits, items])

  useEffect(() => { setActive(0) }, [q])

  const openRow = useCallback((r: Row) => {
    setOpen(false)
    if (r.kind === 'menu') navigate(r.m.path)
    else                   navigate(`/forms/${KEBAB(r.h.form_code)}/records/${r.h.record_id}`)
  }, [navigate])

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, flat.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && flat[active]) { e.preventDefault(); openRow(flat[active]) }
  }

  // Group records by form_code for cleaner visual chunking.
  const groupedRecords = items.reduce<Record<string, Hit[]>>((acc, h) => {
    (acc[h.form_code] = acc[h.form_code] || []).push(h); return acc
  }, {})

  // Absolute row index into `flat` for keyboard focus tracking.
  let rowIdx = -1
  const nextIdx = () => (++rowIdx)

  return (
    <>
      {/* Trigger button in the header */}
      <button
        onClick={() => setOpen(true)}
        title="Search menus & records (Ctrl+K or Ctrl+F)"
        aria-label="Search"
        className="flex items-center gap-1.5 px-2 py-2 rounded-xl transition-all"
        style={{ color: 'color-mix(in srgb, var(--strip-ink) 65%, transparent)', background: 'color-mix(in srgb, var(--strip-ink) 7%, transparent)' }}
        onMouseEnter={e => { e.currentTarget.style.background = 'color-mix(in srgb, var(--strip-ink) 14%, transparent)'; e.currentTarget.style.color = 'var(--strip-ink)' }}
        onMouseLeave={e => { e.currentTarget.style.background = 'color-mix(in srgb, var(--strip-ink) 7%, transparent)'; e.currentTarget.style.color = 'color-mix(in srgb, var(--strip-ink) 65%, transparent)' }}>
        <Search style={{ width: 15, height: 15 }} />
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-20 px-4"
          style={{ background: 'rgba(15,23,42,0.55)' }}
          onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false) }}
          onKeyDown={onListKey}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden">

            {/* Search input */}
            <div className="flex items-center gap-2 px-4 py-3 border-b">
              <Search className="h-4 w-4 text-slate-400 flex-shrink-0" />
              <input
                ref={inputRef}
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Search menus, forms, records…"
                className="flex-1 bg-transparent outline-none text-sm text-slate-800 placeholder:text-slate-400"
              />
              {loading && <Loader2 className="h-4 w-4 animate-spin text-indigo-500 flex-shrink-0" />}
              <span className="text-[10px] font-mono text-slate-400 bg-slate-100 rounded px-1.5 py-0.5 hidden sm:inline">ESC</span>
              <button onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="max-h-[60vh] overflow-y-auto">
              {!q ? (
                <div className="px-5 py-10 text-center text-slate-400 text-sm">
                  <p>Type to search menus, forms, and records.</p>
                  <p className="text-xs mt-2 text-slate-300">Press <span className="font-mono">↑ ↓</span> to navigate · <span className="font-mono">↵</span> to open</p>
                </div>
              ) : error ? (
                <div className="px-5 py-10 text-center text-red-500 text-sm">{error}</div>
              ) : flat.length === 0 && !loading ? (
                <div className="px-5 py-10 text-center text-slate-400 text-sm">No matches for "{q}"</div>
              ) : (
                <>
                  {/* ── Menus section ── */}
                  {menuHits.length > 0 && (
                    <div>
                      <div className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 bg-slate-50 border-y border-slate-100 flex items-center gap-1.5">
                        <LayoutGrid className="h-3 w-3" /> Menus
                      </div>
                      {menuHits.map(m => {
                        const idx = nextIdx()
                        const isActive = idx === active
                        return (
                          <button
                            key={m.key}
                            onMouseEnter={() => setActive(idx)}
                            onClick={() => openRow({ kind: 'menu', m })}
                            className={`w-full text-left px-4 py-2.5 flex items-center gap-3 transition-colors ${
                              isActive ? 'bg-indigo-50' : 'hover:bg-slate-50'
                            }`}>
                            <Layers className={`h-4 w-4 flex-shrink-0 ${isActive ? 'text-indigo-500' : 'text-slate-400'}`} />
                            <div className="flex-1 min-w-0">
                              <p className={`text-sm font-medium truncate ${isActive ? 'text-indigo-800' : 'text-slate-700'}`}>
                                {m.label}
                              </p>
                              {m.hint && (
                                <p className="text-[11px] text-slate-400 truncate mt-0.5 font-mono">{m.hint}</p>
                              )}
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 flex-shrink-0">
                              {m.group}
                            </span>
                            {isActive && <CornerDownLeft className="h-3.5 w-3.5 text-indigo-400 flex-shrink-0" />}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {/* ── Records section ── */}
                  {items.length > 0 && (
                    Object.entries(groupedRecords).map(([fc, group]) => (
                      <div key={fc}>
                        <div className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 bg-slate-50 border-y border-slate-100 flex items-center gap-1.5">
                          <FileText className="h-3 w-3" /> {fc.replace(/_/g, ' ')}
                        </div>
                        {group.map(h => {
                          const idx = nextIdx()
                          const isActive = idx === active
                          return (
                            <button
                              key={`${h.form_code}-${h.record_id}`}
                              onMouseEnter={() => setActive(idx)}
                              onClick={() => openRow({ kind: 'record', h })}
                              className={`w-full text-left px-4 py-2.5 flex items-center gap-3 transition-colors ${
                                isActive ? 'bg-indigo-50' : 'hover:bg-slate-50'
                              }`}>
                              <FileText className={`h-4 w-4 flex-shrink-0 ${isActive ? 'text-indigo-500' : 'text-slate-400'}`} />
                              <div className="flex-1 min-w-0">
                                <p className={`text-sm font-medium truncate ${isActive ? 'text-indigo-800' : 'text-slate-700'}`}>
                                  {h.record_number || `#${h.record_id}`}
                                </p>
                                {h.full_text && (
                                  <p className="text-[11px] text-slate-400 truncate mt-0.5">{h.full_text.slice(0, 120)}</p>
                                )}
                              </div>
                              {h.status && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 flex-shrink-0">
                                  {h.status}
                                </span>
                              )}
                              {isActive && <CornerDownLeft className="h-3.5 w-3.5 text-indigo-400 flex-shrink-0" />}
                            </button>
                          )
                        })}
                      </div>
                    ))
                  )}

                  {/* Soft notice when record search is off — menus still work */}
                  {!recordsEnabled && (
                    <div className="px-4 py-2.5 text-[11px] text-slate-400 border-t bg-slate-50/50">
                      Record search is disabled on this server — showing menu results only.
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
