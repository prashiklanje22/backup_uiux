import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react'
import client from '../api/client'
import en, { MessageKey } from './messages/en'
import hi from './messages/hi'
import { formatNumber, formatCurrency, NumberFormat } from './numberFormat'
import { pickLabel as _pickLabel } from './pickLabel'

const CATALOGS: Record<string, Partial<typeof en>> = { en, hi }
const STORAGE_KEY = 'gfp_locale'

type Ctx = {
  locale: string
  availableLocales: string[]      // from /auth/config (SEARCH_LOCALES_ENABLED)
  numberFormat: NumberFormat
  setLocale: (loc: string) => void
  t: (key: MessageKey, params?: Record<string, string | number>) => string
  fmtNum: (v: number | null | undefined, opts?: Intl.NumberFormatOptions) => string
  fmtCurrency: (v: number | null | undefined, currency?: string) => string
  /** Read a form label that may be a plain string or a JSON translations dict. */
  pickLabel: (raw: unknown) => string
}

const I18nContext = createContext<Ctx | null>(null)

/**
 * Locale is chosen with this precedence:
 *   1. `localStorage[gfp_locale]` — sticky user pick, never touched by any
 *      server response. If present, it wins. This is the explicit contract:
 *      once the user changes the language, we never reset it until they
 *      change it again.
 *   2. `/auth/config` `default_locale` — used only on very first load when
 *      localStorage is empty.
 *   3. `'en'` as absolute fallback.
 *
 * The setter writes to localStorage first (sync) and best-effort persists to
 * the backend so any other device on the same account also learns the choice.
 */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const stored = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
  const [locale, setLocaleState] = useState<string>(stored || 'en')
  const [availableLocales, setAvailable] = useState<string[]>(['en', 'hi'])
  const [numberFormat, setNumberFormat] = useState<NumberFormat>('IND')

  // Bootstrap from /auth/config once. localStorage still wins.
  useEffect(() => {
    client.get('/auth/config').then(r => {
      const cfg = r.data || {}
      if (Array.isArray(cfg.locales_enabled) && cfg.locales_enabled.length) {
        setAvailable(cfg.locales_enabled)
      }
      if (cfg.number_format === 'INT' || cfg.number_format === 'IND') {
        setNumberFormat(cfg.number_format)
      }
      // Only adopt server default if user has never picked anything.
      if (!stored && cfg.default_locale) setLocaleState(cfg.default_locale)
    }).catch(() => { /* keep defaults on failure */ })
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  const setLocale = useCallback((loc: string) => {
    if (loc === locale) return
    setLocaleState(loc)
    try { localStorage.setItem(STORAGE_KEY, loc) } catch {}
    // Best-effort server persist so other sessions of the same user learn it too.
    // Ignore failures — localStorage is the source of truth for this browser.
    client.post('/auth/me/locale', { locale: loc }).catch(() => {})
    // Set on <html> so CSS can hook (`:lang(hi)`, RTL later).
    if (typeof document !== 'undefined') document.documentElement.lang = loc
  }, [locale])

  useEffect(() => {
    if (typeof document !== 'undefined') document.documentElement.lang = locale
  }, [locale])

  const t = useCallback((key: MessageKey, params?: Record<string, string | number>) => {
    const cat = CATALOGS[locale] || en
    let msg = (cat as any)[key] ?? (en as any)[key] ?? String(key)
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        msg = msg.replace(new RegExp('\\{' + k + '\\}', 'g'), String(v))
      }
    }
    return msg
  }, [locale])

  const fmtNum      = useCallback((v: any, opts?: Intl.NumberFormatOptions) => formatNumber(v, numberFormat, opts),   [numberFormat])
  const fmtCurrency = useCallback((v: any, currency = 'INR')               => formatCurrency(v, numberFormat, currency), [numberFormat])
  const pickLabel   = useCallback((raw: unknown) => _pickLabel(raw, locale), [locale])

  const value = useMemo<Ctx>(() => ({
    locale, availableLocales, numberFormat, setLocale, t, fmtNum, fmtCurrency, pickLabel,
  }), [locale, availableLocales, numberFormat, setLocale, t, fmtNum, fmtCurrency, pickLabel])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): Ctx {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>')
  return ctx
}
