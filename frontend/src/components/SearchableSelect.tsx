import React, { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Search, Check, X } from 'lucide-react'

/**
 * Searchable dropdown — drop-in replacement for a native <select>.
 * options: [{ value, label, hint? }]
 * The panel is portalled to <body> with fixed positioning so it is never clipped
 * by an ancestor's overflow (modal scroll areas, cards) and flips up near the
 * viewport bottom. `className` overrides the trigger button styling.
 */
export default function SearchableSelect({
  value, onChange, options = [], placeholder = '— Select —',
  disabled = false, searchable = true, className = 'input',
}: any) {
  const [open, setOpen] = useState(false)
  const [q, setQ]       = useState('')
  const [pos, setPos]   = useState<any>(null)   // { left, top?, bottom?, width }
  const triggerRef      = useRef<any>(null)
  const panelRef        = useRef<any>(null)

  const PANEL_MAX = 320
  const MIN_W = 224   // don't let a narrow trigger clip option labels

  const place = () => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const spaceBelow = window.innerHeight - r.bottom
    const openUp = spaceBelow < PANEL_MAX && r.top > spaceBelow
    // Panel is at least as wide as the trigger, but never narrower than MIN_W,
    // and always kept fully inside the viewport (so labels are never clipped).
    const width = Math.min(Math.max(r.width, MIN_W), window.innerWidth - 16)
    const left  = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    setPos({
      left,
      width,
      ...(openUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    })
  }

  const toggle = () => {
    if (disabled) return
    if (!open) { place(); setQ('') }
    setOpen(o => !o)
  }

  useEffect(() => {
    if (!open) return
    const onDown = e => {
      if (triggerRef.current?.contains(e.target)) return
      if (panelRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const reposition = () => place()
    document.addEventListener('mousedown', onDown)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open])

  const sel = options.find(o => String(o.value) === String(value))
  const ql  = q.trim().toLowerCase()
  const filtered = ql
    ? options.filter(o =>
        (o.label || '').toLowerCase().includes(ql) ||
        (o.hint  || '').toLowerCase().includes(ql) ||
        String(o.value).toLowerCase().includes(ql))
    : options

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={toggle}
        className={`${className} w-full flex items-center justify-between gap-2 text-left ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <span className={`truncate text-sm ${sel ? 'text-slate-800' : 'text-slate-400'}`}>
          {sel ? sel.label : placeholder}
        </span>
        <ChevronDown className={`h-4 w-4 flex-shrink-0 text-slate-400 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && pos && createPortal(
        <div
          ref={panelRef}
          style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, zIndex: 60 }}
          className="bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden dropdown-panel-anim"
        >
          {searchable && (
            <div className="p-2 border-b border-slate-100">
              <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5">
                <Search className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                <input
                  autoFocus
                  className="flex-1 bg-transparent text-sm outline-none text-slate-800 placeholder:text-slate-400"
                  placeholder="Search…"
                  value={q}
                  onChange={e => setQ(e.target.value)}
                />
                {q && <button type="button" onClick={() => setQ('')}><X className="h-3.5 w-3.5 text-slate-400 hover:text-slate-600" /></button>}
              </div>
            </div>
          )}
          <div className="max-h-60 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-3">No matches</p>
            ) : filtered.map(o => {
              const active = String(o.value) === String(value)
              return (
                <button
                  key={String(o.value)}
                  type="button"
                  onClick={() => { onChange(o.value); setOpen(false); setQ('') }}
                  className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 transition-colors ${active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'}`}
                >
                  <span className="truncate">{o.label}</span>
                  <span className="flex items-center gap-1.5 flex-shrink-0">
                    {o.hint && <span className="text-[10px] font-mono text-slate-400">{o.hint}</span>}
                    {active && <Check className="h-3.5 w-3.5 text-indigo-500" />}
                  </span>
                </button>
              )
            })}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
