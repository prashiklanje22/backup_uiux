import React, { useEffect, useRef, useState } from 'react'
import { Globe, Check } from 'lucide-react'
import { useI18n } from './index'

/**
 * Header language dropdown. Renders labels in each locale's own script
 * ("English" / "हिन्दी") so users can pick without having to already read
 * the current UI language.
 */
const LOCALE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'हिन्दी',
}

export default function LocaleSwitcher() {
  const { locale, availableLocales, setLocale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(v => !v)}
        title={t('header_language')}
        aria-label={t('header_language')}
        className="p-2 rounded-xl transition-all flex items-center gap-1.5"
        style={{ color: 'rgba(255,255,255,0.65)', background: 'rgba(255,255,255,0.07)' }}
        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.14)'; e.currentTarget.style.color = '#fff' }}
        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.07)'; e.currentTarget.style.color = 'rgba(255,255,255,0.65)' }}>
        <Globe style={{ width: 15, height: 15 }} />
        <span className="text-[11px] font-bold uppercase tracking-widest">{locale}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-40 bg-white rounded-xl shadow-2xl border border-slate-100 z-50 overflow-hidden">
          {availableLocales.map(loc => (
            <button
              key={loc}
              onClick={() => { setLocale(loc); setOpen(false) }}
              className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between transition-colors
                ${loc === locale ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'}`}>
              <span>{LOCALE_NAMES[loc] || loc.toUpperCase()}</span>
              {loc === locale && <Check className="h-3.5 w-3.5 text-indigo-500" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
