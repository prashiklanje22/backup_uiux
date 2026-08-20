import React, { useEffect, useState } from 'react'
import { Sparkles, Loader2, Globe } from 'lucide-react'
import client from '../../core/api/client'

/**
 * Multi-locale label editor.
 *
 * Storage contract:
 *   • Single-locale value: stored as a plain string  →  "Vendor GSTIN"
 *   • Multi-locale value : stored as a JSON dict string
 *                          →  '{"en":"Vendor","hi":"विक्रेता"}'
 *
 * The frontend `pickLabel()` helper reads both shapes transparently, so
 * legacy VARCHAR labels keep working without any data migration — the
 * dict form is only produced by this component.
 *
 * When the admin fills only English, `onChange` fires the plain string —
 * the DB stays exactly as-is. As soon as a second locale is filled, the
 * value automatically upgrades to the dict form. Clearing the second
 * locale downgrades it back to a plain string. This keeps stored data
 * as clean as possible.
 *
 * The `Sparkles` button next to each non-source-language input calls
 * `/admin/ai/translate` to auto-fill from the source (default: English).
 */
type Props = {
  value:      string | null | undefined
  onChange:   (v: string) => void
  locales:    string[]                    // e.g. ['en', 'hi'] — from /auth/config
  fromLocale?: string                     // source for AI translate; default 'en'
  placeholder?: string
  rows?:      number                      // >1 renders as <textarea>
}

const LOCALE_LABEL: Record<string, string> = {
  en: 'English',
  hi: 'हिन्दी (Hindi)',
  mr: 'मराठी (Marathi)',
  ta: 'தமிழ் (Tamil)',
  te: 'తెలుగు (Telugu)',
  gu: 'ગુજરાતી (Gujarati)',
  bn: 'বাংলা (Bengali)',
}

function parseValue(raw: unknown, locales: string[]): Record<string, string> {
  const seed: Record<string, string> = {}
  for (const l of locales) seed[l] = ''
  if (raw == null || raw === '') return seed
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...seed, ...(raw as any) }
  }
  if (typeof raw === 'string') {
    const s = raw.trim()
    if (s.startsWith('{') && s.endsWith('}')) {
      try {
        const parsed = JSON.parse(s)
        if (parsed && typeof parsed === 'object') return { ...seed, ...parsed }
      } catch { /* fall through */ }
    }
    // Legacy plain string → treat as the source-locale value.
    return { ...seed, en: raw }
  }
  return seed
}

function serialize(map: Record<string, string>, locales: string[], src: string): string {
  const filled = locales.filter(l => (map[l] || '').trim())
  // Nothing at all: empty string
  if (filled.length === 0) return ''
  // Only the source locale filled → keep as plain string (backward compat)
  if (filled.length === 1 && filled[0] === src) return map[src].trim()
  // Otherwise a JSON dict, keys ordered by locales prop for stable diffs
  const out: Record<string, string> = {}
  for (const l of locales) if ((map[l] || '').trim()) out[l] = map[l].trim()
  return JSON.stringify(out)
}

export default function TranslationsInput({
  value, onChange, locales, fromLocale = 'en', placeholder, rows = 1,
}: Props) {
  const [map, setMap] = useState<Record<string, string>>(() => parseValue(value, locales))
  const [busy, setBusy] = useState<string | null>(null)  // locale currently AI-translating
  const [error, setError] = useState<string | null>(null)

  // If the outer value changes (e.g. row loaded from server), resync.
  useEffect(() => { setMap(parseValue(value, locales)) }, [value, locales.join(',')])   // eslint-disable-line react-hooks/exhaustive-deps

  // ── Reuse across the deployment ────────────────────────────────────────
  // When the source (English) text has a value and there's ≥ 1 target locale
  // still empty, ask the memory for a match. Any hit becomes the prefill —
  // deterministic + free (no LLM), and keeps phrasing consistent everywhere
  // the same source string appears.
  const [suggested, setSuggested] = useState<Set<string>>(new Set())   // locales whose value came from the memory
  useEffect(() => {
    const src = (map[fromLocale] || '').trim()
    const missing = locales.filter(l => l !== fromLocale && !(map[l] || '').trim())
    if (!src || missing.length === 0) return
    let cancelled = false
    const t = setTimeout(async () => {
      try {
        // We look up per-target-locale in one loop — each response is scoped to
        // one locale. Small batch (≤ ~5 enabled locales), so no need to batch.
        const next: Record<string, string> = { ...map }
        const flagged = new Set<string>(suggested)
        let changed = false
        for (const loc of missing) {
          const r = await client.post('/admin/i18n/lookup', { texts: [src], from: fromLocale, to: loc })
          const hit = r.data?.hits?.[src]?.target_text
          if (hit) { next[loc] = hit; flagged.add(loc); changed = true }
        }
        if (!cancelled && changed) {
          setMap(next); setSuggested(flagged)
          onChange(serialize(next, locales, fromLocale))
        }
      } catch { /* memory offline — feature degrades to manual */ }
    }, 300)   // small debounce so typing doesn't spam the endpoint
    return () => { cancelled = true; clearTimeout(t) }
  }, [map[fromLocale], locales.join(',')])   // eslint-disable-line react-hooks/exhaustive-deps

  const setLoc = (loc: string, v: string) => {
    const next = { ...map, [loc]: v }
    setMap(next)
    // Any manual edit un-flags the "suggested" hint (the value is now the
    // admin's, not a memory hit).
    if (suggested.has(loc)) {
      const s = new Set(suggested); s.delete(loc); setSuggested(s)
    }
    onChange(serialize(next, locales, fromLocale))
  }

  const aiTranslate = async (target: string) => {
    const src = (map[fromLocale] || '').trim()
    if (!src) { setError(`Fill ${LOCALE_LABEL[fromLocale] || fromLocale} first`); return }
    setBusy(target); setError(null)
    try {
      const r = await client.post('/admin/ai/translate', { text: src, from: fromLocale, to: target })
      setLoc(target, r.data?.translated || '')
      // Backend flags responses that came back in the wrong script (e.g.
      // "Svīkārit Mātrā" instead of proper Devanagari). Surface a soft
      // warning so the admin knows to review the AI output before saving.
      if (r.data?.script_ok === false) {
        setError(`AI produced non-native script for ${LOCALE_LABEL[target] || target} — please review.`)
      }
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Translate failed')
    } finally { setBusy(null) }
  }

  const InputEl = rows > 1 ? 'textarea' : 'input'

  return (
    <div className="space-y-1.5">
      {locales.map(loc => {
        const isSource = loc === fromLocale
        return (
          <div key={loc} className="flex items-start gap-1.5">
            <span title={LOCALE_LABEL[loc] || loc}
              className="flex-shrink-0 mt-2 w-8 text-[10px] font-mono font-bold uppercase text-slate-400">
              {loc}
            </span>
            <div className="flex-1 relative">
              <InputEl
                value={map[loc] || ''}
                onChange={(e: any) => setLoc(loc, e.target.value)}
                placeholder={placeholder}
                rows={rows > 1 ? rows : undefined}
                className={`input w-full pr-8 ${suggested.has(loc) ? 'border-indigo-200 bg-indigo-50/30' : ''}`}
              />
              {suggested.has(loc) && (
                <span title="Reused from another form's translation — edit to override"
                  className="absolute right-9 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-wider text-indigo-500 pointer-events-none">
                  reused
                </span>
              )}
              {!isSource && (
                <button type="button" onClick={() => aiTranslate(loc)} disabled={busy !== null || !(map[fromLocale] || '').trim()}
                  title={`AI-translate from ${LOCALE_LABEL[fromLocale] || fromLocale}`}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                  {busy === loc ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          </div>
        )
      })}
      {error && (
        <p className="text-[11px] text-red-500 pl-9">{error}</p>
      )}
      {locales.length > 1 && (
        <p className="text-[10px] text-slate-400 pl-9 flex items-center gap-1">
          <Globe className="h-3 w-3" /> Multi-language — users see the label in their selected UI locale.
        </p>
      )}
    </div>
  )
}
